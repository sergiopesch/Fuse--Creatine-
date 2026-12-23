"""Build FUSE lab staff: blender -b -t 3 --factory-startup --python graphics/blender/team.py
Pass -- --preview to render the lineup or -- --preview --overhead to inspect the
moving joints in a raised camera view. Uses Blender's bundled glTF exporter.

All design coordinates are in metres, -Y forward, +Z up. Each rigid segment
has a neutral local transform with its origin at its joint. The glTF exporter
converts the assembly to +Z forward, +Y up for the lab's animation controller.
Garment fitting and oral geometry adapt ideas from CharlieDreemur/Anyone3D
(df4a4f1, MIT, see assets/vendor/anyone3d-LICENSE.txt).
"""
import bpy
from mathutils import Vector, Euler
from math import sin, cos, pi, sqrt, exp, hypot, asin
from pathlib import Path
from tempfile import TemporaryDirectory
from struct import pack
import json
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from garment_fit import COLLARS, collar_stand, fit_garment
from portrait_fit import (FEATURES, NECK, band, brow_lift, fit_neck, fit_orbits,
                          fit_portrait, refine_planes, lip_relief, smile_fold, socket_shade)
from eyewear import spectacles

DEST = Path(__file__).resolve().parents[2] / 'assets/lab/team.glb'
scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
WHITE, SEAM, EDGE, SNOW = 'e8edf2', 'bdc8d2', '92a3ae', 'fbfdff'
SHIRT, PANT, BOOT, RUBBER = '314055', '29313c', '161c24', '4b5562'
GLOVE, ALLOY = '83b7cf', 'a7b5be'
BLACK = '15151c'
COTTON = 'd3d8dd'
DRAPE = json.loads((Path(__file__).resolve().parent/'drape.json').read_text())
OVAL_LIMIT = 1.49  # Leave a small cap to avoid zero-area triangles at each pole.
# Neck width against the common block, measured from the portraits.
NECK_GIRTH = {'mira':1.02, 'theo':1.17, 'ava':1.05, 'max':1.12, 'nina':1.08, 'jules':1.18}
PEOPLE = [
    # name, height scale, shoulder factor, complexion, team trim
    ('mira', .947, .91, 'a86649', 'e03933'),
    ('theo', 1.033, 1.08, 'e5aa86', 'b78b40'),
    ('ava', .974, .94, '754532', 'f2a429'),
    ('max', 1.01, 1.02, 'd79c72', '00a6a7'),
    ('nina', .942, .94, 'f0b794', '3564ce'),
    ('jules', 1.018, 1.03, 'bd805b', '9f78d6'),
]


def color(hexcode):
    return tuple(int(hexcode[i:i+2], 16) / 255 for i in (0, 2, 4)) + (1,)


def material(name, roughness, metal=0, glow=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metal
    if glow:
        bsdf.inputs['Emission Color'].default_value = (.40, 1, .045, 1)
        bsdf.inputs['Emission Strength'].default_value = glow
    col = nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Palette'
    mat.node_tree.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


CLOTH = material('Cotton and knit', .78)
SATIN = material('Skin and hair', .51)
CASE = material('Ceramic shell', .29, .15)
VISOR = material('Visor', .15, .38)
LED = material('Pipette lights', .35, glow=.95)


def node(name, parent=None, pivot=(0, 0, 0), mesh=None):
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = Vector(pivot) - (Vector(parent['pivot']) if parent else Vector())
    obj['pivot'] = tuple(pivot)
    return obj


def drape_at(cut, turn, z):
    """Relative distance from the axis of the simulated cloth (see drape.py)."""
    folds = cut['folds']
    v = min(1, max(0, (z-cut['bottom'])/(cut['top']-cut['bottom'])))*(len(folds)-1)
    u = turn % 1*len(folds[0])
    j, i = min(int(v), len(folds)-2), int(u)
    s, t = u-i, v-j
    a, b = (row[i % len(row)]*(1-s)+row[(i+1) % len(row)]*s for row in folds[j:j+2])
    return a*(1-t)+b*t


def densify(rows, step):
    """Insert straight-line rows until neighbours are at most one step apart."""
    dense = [rows[0]]
    for a, b in zip(rows, rows[1:]):
        count = max(1, round(abs(b[0]-a[0])/step))
        dense += [tuple(p+(q-p)*k/count for p, q in zip(a, b)) for k in range(1, count+1)]
    return dense


class Part:
    """One draw call per articulated segment, with vertex colours for small details."""
    def __init__(self):
        self.verts, self.faces, self.colors = [], [], []

    def face(self, points, tint):
        first = len(self.verts)
        self.verts.extend(Vector(v) for v in points)
        self.colors.extend([color(tint)] * len(points))
        self.faces.append(tuple(range(first, first + len(points))))

    def rings(self, rows, tint):
        n = len(rows[0])
        base = len(self.verts)
        for j, row in enumerate(rows):
            offset = len(self.verts)
            self.verts.extend(row)
            self.colors.extend([color(tint)] * n)
            if j:
                for i in range(n):
                    a, b = offset + i, offset + (i+1) % n
                    self.faces.append((a-n, b-n, b, a))
        self.faces.append(tuple(reversed(range(base, base+n))))
        self.faces.append(tuple(range(offset, offset+n)))

    def loft(self, profile, tint, n=14, fold=0, power=1):
        rows = []
        def convex(x):
            return (1 if x >= 0 else -1) * abs(x)**power
        for z, x, y, rx, ry in profile:
            row = []
            for i in range(n):
                a = 2*pi*i/n
                w = 1 + fold*(.6*sin(a*5 + z*3) + .4*sin(a*8 - z*7))
                row.append(Vector((x + rx*convex(sin(a))*w, y - ry*convex(cos(a))*w, z)))
            rows.append(row)
        self.rings(rows, tint)

    def tailoring(self, profile, n, side=0):
        """A cotton tube shaped by the simulated folds, front seam first.

        A left sleeve (side 1) uses the bunched arm and a right sleeve its
        mirror image. The front of the torso stays calmer, so the placket,
        the pocket and the lettering lie flat.
        """
        cut = DRAPE['sleeve' if side else 'torso']
        rows = []
        for z, x, y, rx, ry in profile:
            row = []
            for i in range(n):
                a = 2*pi*i/n
                fold = drape_at(cut, (-a if side<0 else a)/(2*pi), z)-1
                if not side:
                    fold *= .45+.55*min(1, max(0, .62-cos(a)))
                sx, sy = sin(a), cos(a)
                if not side:
                    sx, sy = (v*abs(v)**(-.14) if v else 0 for v in (sx, sy))
                row.append(Vector((x+rx*sx*(1+fold), y-ry*sy*(1+fold), z)))
            rows.append(row)
        self.rings(rows, COTTON)

    def oval(self, pos, radii, tint, tilt=(0, 0, 0), n=9, m=6):
        c, rot = Vector(pos), Euler(tilt).to_matrix()
        rx, ry, rz = radii
        rows = []
        for j in range(m):
            a = OVAL_LIMIT * (2*j/(m-1)-1)
            rows.append([c + rot @ Vector((rx*cos(a)*sin(2*pi*i/n),
                                         -ry*cos(a)*cos(2*pi*i/n), rz*sin(a))) for i in range(n)])
        self.rings(rows, tint)

    def cord(self, coords, radius, tint, n=6):
        pts = [Vector(v) for v in coords]
        rows = []
        u = None
        for i, pos in enumerate(pts):
            t = (pts[min(i+1, len(pts)-1)] - pts[max(0, i-1)]).normalized()
            u = t.orthogonal().normalized() if u is None else (u - t*u.dot(t)).normalized()
            v = t.cross(u)
            r = radius[i] if isinstance(radius, list) else radius
            rows.append([pos + r*(u*cos(a*2*pi/n) + v*sin(a*2*pi/n)) for a in range(n)])
        self.rings(rows, tint)

    def build(self, name, parent, pivot, paint=CLOTH):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([v-Vector(pivot) for v in self.verts], [], self.faces)
        mesh.materials.append(paint)
        for poly in mesh.polygons:
            poly.use_smooth = True
        palette = mesh.color_attributes.new(name='Palette', type='BYTE_COLOR', domain='POINT')
        for dst, col in zip(palette.data, self.colors):
            dst.color_srgb = col
        mesh.update()
        return node(name, parent, pivot, mesh)


def lower_body(root, name, side, suffix, _trim):
    # Half-stance and trouser ease. Share a single pattern across sizes.
    stance, ease = {'mira': (.096, .96), 'theo': (.109, 1.09), 'ava': (.101, 1.01),
                    'max': (.104, 1.05), 'nina': (.094, .94), 'jules': (.099, 1)}[name]
    x = side*stance
    leg = node(name+'_leg'+suffix, root, (x, 0, .875))
    shin = node(name+'_shin'+suffix, leg, (x, -.014, .475))
    # One continuous panel per leg. Trace the calf behind the shin,
    # then the patella ahead of the knee and the quad under the coat.
    rows, shades = [], []
    for z, y, rx, ry in [
            (.099, .013, .058, .065), (.102, .013, .059, .067),
            (.108, .012, .059, .067), (.121, .013, .056, .062),
            (.135, .014, .056, .063), (.152, .014, .057, .064),
            (.173, .015, .055, .062), (.208, .016, .054, .061),
            (.263, .018, .056, .066), (.312, .019, .060, .071),
            (.352, .015, .062, .073), (.377, .009, .062, .072),
            (.400, .002, .061, .069), (.423, -.005, .060, .066),
            (.442, -.010, .060, .065), (.459, -.013, .061, .067),
            (.475, -.014, .062, .069), (.490, -.013, .062, .070),
            (.508, -.011, .063, .072), (.531, -.008, .065, .074),
            (.56, -.004, .066, .078), (.61, .001, .069, .084),
            (.68, .004, .073, .087), (.75, .005, .074, .085),
            (.84, 0, .07, .079)]:
        row = []
        for i in range(14):
            a = i*2*pi/14
            sx, sy = sin(a), cos(a)
            # Compress cotton across the back of the knee and let it
            # stack on the shoe. Diagonal ridges relax into long folds.
            knee = exp(-((z-.472)/.075)**2)*(.69-.31*sy)
            cuff = exp(-((z-.138)/.048)**2)
            fold = knee*sin(112*z+2*sx-sy) + cuff*sin(135*z+sx-2*sy)
            drape = .023*cos(6*a+3*z) + .013*sin(5*a-14*z)
            w = 1 + drape + .063*fold
            h = .008*knee*sin(2*a+z*7) + .006*cuff*cos(2*a-z*9)
            row.append(Vector((rx*sx*w, y-ry*sy*w, z+h)))
            shade = 1 + .17*fold + 2.4*drape - .29*exp(-((z-.717)/.1)**2)
            shades.append((.203*shade, .239*shade, .288*shade, 1))
        rows.append(row)
    pants = Part()
    pants.rings(rows, PANT)
    pants.colors = shades
    panel = pants.build(name+'_trouser'+suffix, leg, (0, 0, .875))
    panel.location.x = 0
    panel.scale = (ease, ease, 1)
    # A separate shoe rotates about the ankle under the cuff. Tuck
    # the collar inside even the smallest size at full toe-out.
    shoe = Part()
    shoe.loft([(0, 0, -.028, .055, .119), (.006, 0, -.034, .060, .130),
               (.014, 0, -.040, .063, .137), (.025, 0, -.041, .063, .138),
               (.032, 0, -.041, .062, .136)], RUBBER, 16, power=.77)
    shoe.loft([(.029, 0, -.041, .061, .135), (.045, 0, -.042, .061, .134),
               (.061, 0, -.037, .059, .125), (.067, 0, -.026, .057, .111),
               (.074, 0, -.013, .053, .094), (.089, 0, .002, .049, .068),
               (.106, 0, .013, .044, .05), (.128, 0, .016, .041, .042)], BOOT, 16, power=.78)
    for j in range(4):
        shoe.cord([(i*.016, -.120+j*.018, .073+j*.0065-.003*i*i)
                   for i in range(-2, 3)], .0028, RUBBER, 5)
    shoe.cord([(0, .091, .056), (0, .071, .088)], .005, SEAM, 5)
    foot = shoe.build(name+'_foot'+suffix, shin, (0, .014, .105))
    foot.location.x = 0


def glove(hand, name, side, wrist, elbow, grip, point=False):
    """Scaphoid to fingertip, in wrist space. Keep knuckles in a descending arc."""
    rubber = '68a1bf'
    palm = wrist*.98
    hold = side<0 and name in ('ava', 'jules')
    palm_start = len(hand.verts)
    hand.loft([(.758, palm, -.131, .012, .032),
               (.766, palm, -.13, .020, .039),
               (.776, palm, -.126, .022, .042),
               (.794, palm, -.122, .022, .039),
               (.813, palm, -.117, .022, .037),
               (.826, wrist, -.111, .025, .035),
               (.834, wrist, -.11, .029, .037),
               (.842, wrist, -.107, .031, .038),
               (.862, wrist, -.1, .034, .042)], rubber, 14, .015)
    # Sculpt the extensor tendons into the glove so they cannot intersect
    # its surface as fingers flex. Carry the arc over the knuckle line.
    for v in hand.verts[palm_start:]:
        if side*(v.x-palm)>.01:
            tendons = cos((v.y+.16)*2*pi/.0196)
            v.x += side*.0017*tendons*exp(-((v.z-.781)/.025)**2)
            v.z += .072*(v.y+.13)*exp(-((v.z-.77)/.019)**2)
    # Thenar eminence and thumb oppose the fingers, never travel in their plane.
    hand.oval((palm-side*.011,-.14,.792),(.016,.024,.031), rubber,
              (-.46,.15*side,0), n=8,m=5)
    press = .35 if hold or point else grip
    tip = Vector((palm-side*(.043+.011*press), -.186+.035*press, .75+.016*press))
    if hold:
        tip = Vector((elbow+(.066 if name=='ava' else .047), -.164, .803 if name=='ava' else .78))
    root = Vector((palm, -.142, .812))
    hand.cord([root.lerp(tip,t)+Vector((-side*.002,-.009,.004))*sin(t*pi)
               for t in (0,.25,.4,.56,.64,.77,.86,.95,1)],
              [.013,.015,.014,.012,.0125,.0105,.011,.009,.004], rubber, 8)
    # FK at MCP, PIP and DIP joints. Eased transitions at each joint keep
    # fingertips rounded. Ring and fifth finger turn toward the scaphoid first.
    for j in range(4):
        length = (.075,.083,.078,.061)[j]
        radius = (.0099,.0102,.0094,.0082)[j]
        base = Vector((palm,-.16+.0196*j,.772+.002*j))
        curl = (.08+j*.026)+grip*(.60+.033*j)
        if point:
            curl = -.014 if j==0 else .78
        if name=='mira':
            curl = .28 + j*.072
        opening = .045*(j-1.6)*(1-curl)
        angles = (curl*1.24, curl*2.80, curl*3.85)
        def direction(angle):
            return Vector((-side*sin(angle), opening-.098, -cos(angle))).normalized()
        a, b, c = [direction(x) for x in angles]
        pip = base + a*length*.465
        dip = pip + b*length*.303
        tip = dip + c*length*.232
        if hold:
            # Wrap the fingers around the different radii of a vial or cup.
            vessel = Vector((elbow+(.05 if name=='ava' else .017),base.y,.767))
            radius_at = (.055-.003*j if name=='ava' else .03)
            def around(u):
                theta = length*u/radius_at
                return vessel+Vector((-cos(theta)*radius_at,-.004*u,-sin(theta)*radius_at))
            base,pip,dip,tip = [around(t) for t in (0,.45,.77,1)]
        chain = [base+Vector((0,.004,.014)),base,base.lerp(pip,.46),
                 base.lerp(pip,.83),pip,pip.lerp(dip,.28),pip.lerp(dip,.65),dip,
                 dip.lerp(tip,.45),dip.lerp(tip,.75),dip.lerp(tip,.92),tip]
        # Glove compression at the joints, with shadow in the spaces between the fingers.
        first = len(hand.colors)
        hand.cord(chain,[radius*w for w in (1.07,1.23,1,.95,1.04,.97,.86,.93,.84,.78,.57,.25)],
                  GLOVE, 7)
        for i, v in enumerate(hand.verts[first:]):
            segment = i//7
            shade = (.77,.91,.9,.83,.99,.93,.89,.95,1,1.01,1,.94)[segment]
            shade *= .91 if abs(v.y-chain[segment].y)>.007 else 1
            hand.colors[first+i] = (.425*shade,.65*shade,.77*shade,1)
    # A rolled rib in the nitrile above a few compression folds.
    hand.loft([(.832, wrist,-.109,.031,.038),(.837,wrist,-.108,.035,.04),
               (.841,wrist,-.107,.033,.042),(.845,wrist,-.106,.038,.045),
               (.849,wrist,-.104,.036,.042),(.853,wrist,-.104,.037,.042)],
              rubber,12,.04)


def arm(root, name, side, suffix, width, trim):
    # Keep the shoulder, elbow and wrist in the IK solver's bind pose.
    # The sleeve cap rolls in towards the clavicle as it rises, overlapping
    # the coat even when the arm swings up to receive the vial.
    sleeve = Part()
    shoulder = side*.187*width
    elbow = side*.247*width
    wrist = side*.263*width
    fit = {'mira':.912, 'ava':.952, 'nina':.868, 'max':.96, 'theo':1.06, 'jules':.989}[name]

    # A set-in sleeve. Its head sits inside the shoulder of the coat, so the
    # two surfaces meet along the armhole seam however the arm is raised.
    pattern = densify([
        (.866,.263,-.099,.034,.038), (.878,.263,-.094,.040,.044),
        (.890,.261,-.088,.042,.046), (.923,.259,-.077,.043,.047),
        (.998,.254,-.048,.046,.051), (1.067,.247,-.018,.049,.055),
        (1.12,.241,.001,.050,.058), (1.178,.227,.002,.050,.058),
        (1.246,.214,.005,.051,.061), (1.304,.201,.006,.051,.062),
        (1.345,.192,.005,.050,.061), (1.373,.186,.003,.047,.058),
        (1.399,.180,.001,.044,.054), (1.418,.174,.000,.041,.049),
        (1.434,.168,-.001,.036,.041), (1.445,.163,-.002,.028,.031),
        (1.452,.158,-.002,.018,.020), (1.456,.154,-.002,.007,.008)], .017)
    sleeve.tailoring([(z, side*x*width, y, w*fit, d*fit) for z,x,y,w,d in pattern],
                     24, side)
    # Preserve the wrist socket. The sleeve must hit the cuff in every pose.
    fit_garment(name, width, [v for v in sleeve.verts if v.z>1.23])
    upper = node(name+'_arm'+suffix, root, (shoulder, -.01, 1.428))
    sleeve.build(name+'_sleeve'+suffix, upper, (shoulder, -.01, 1.428))
    fore = Part()
    # A turned cuff rolls under the gathered sleeve. Weave the stripe into
    # its profile so it cannot separate from the wrist while pouring.
    fore.loft([(.846,wrist,-.105,.034,.040),(.854,wrist,-.103,.037,.044),
               (.858,wrist,-.102,.038,.045),(.861,wrist,-.101,.038,.045),
               (.877,wrist,-.095,.039,.044)],EDGE,12)
    fore.colors[12:36] = [color(trim)]*24
    start = len(fore.verts)
    glove(fore, name, side, wrist, elbow, 0)
    lower = fore.build(name+'_forearm'+suffix, upper, (elbow, .0, 1.12))
    if name != 'mira' and (side>0 or name not in ('ava','jules')):
        lower.shape_key_add(name='Basis', from_mix=False)
        for label, point in (('Curl',False),('Point',True)):
            hand = Part()
            glove(hand, name, side, wrist, elbow, 1, point)
            assert len(hand.verts) == len(fore.verts)-start
            pose = lower.shape_key_add(name=label, from_mix=False)
            pose.value = 0
            for i, vertex in enumerate(hand.verts, start):
                pose.data[i].co += vertex-fore.verts[i]


def coat(root, name, width, skin, trim):
    stand, lapel, notch, gorge, opening, rise = COLLARS[name]
    body = Part()
    # A black crew neck under a plain white coat, as in the six portraits.
    # Mira's neckline has a fine red edge. The others keep their colour for
    # the pocket badge, the pen and the cuffs.
    shirt_tint, facing, binding = '101014', 'e3e6ea', 'c6cad0'
    neckline = '17171c'
    # Finished garment, with a shaped back and room at the hem for a stride.
    # Cut the armholes inwards. The outside of the shoulder belongs to the
    # moving sleeve cap. Let the collar frame the neck below the jaw.
    profile = [
        (.691,.211,.163,.008), (.701,.210,.161,.008), (.787,.208,.146,.01),
        (.890,.199,.135,.009), (.951,.194,.129,.008), (.998,.185,.125,.007),
        (1.029,.174,.119,.006), (1.063,.169,.118,.004), (1.090,.167,.115,.003),
        (1.115,.170,.120,.003), (1.133,.167,.116,.002), (1.162,.171,.121,.002),
        (1.198,.172,.124,.000), (1.247,.174,.126,-.003),
        (1.290,.173,.130,-.007), (1.323,.170,.131,-.009),
        (1.363,.164,.129,-.009), (1.403,.165,.118,-.006),
        (1.438,.164,.104,-.003), (1.456,.154,.093,.000),
        (1.471,.131,.081,.001), (1.483,.100,.071,.002),
        (1.496,.067,.058,.002)]
    fit = {'mira':.089, 'ava':.055, 'nina':.076, 'max':.038,
           'theo':.012, 'jules':.023}[name]

    def panel(z, w, d, y):
        waist = exp(-((z-1.113)/.116)**2)
        depth = d*(1-fit*waist)*(1+.37*(width-1))
        # Ease the yoke above the armhole and take the side seams in at
        # the waist. Keep room at the hem to release the walking stride.
        chest = exp(-((z-1.333)/.091)**2)
        cut = w*width*(1-(fit+.02)*waist) + (.007+.04*(width-1))*chest
        return (z,0,y,cut,depth)

    n = 40
    profile = densify(profile, .024)
    body.tailoring([panel(*row) for row in profile], n)
    torso = len(body.verts)
    for i, v in enumerate(body.verts):
        x, y, z = v
        if y > 0:
            # The coat bridges two shoulder blades over a shallow spine.
            u = abs(x)/width
            scapula = exp(-((u-.094)/.047)**2-((z-1.356)/.094)**2)
            channel = exp(-(u/.037)**2-((z-1.33)/.179)**2)
            v.y += min(1,y/.059)*(.010*scapula-.007*channel)
        else:
            # Cast shade of the lapels on the cotton below.
            tone = 1-.17*exp(-((abs(x)-(.041+.36*(z-1.308)))/.021)**2-((z-1.378)/.098)**2)
            body.colors[i] = tuple(c*tone for c in body.colors[i][:3])+(1,)

    # Interpolate on the actual cotton surface, including the folds. All
    # seams, pockets, buttons and piping follow the individual pattern.
    # Build the front and back cross sections left-to-right.
    def cross_sections(rear):
        angles = range(-n//4,n//4+1)
        columns = [(n//2-i if rear else i%n) for i in angles]
        return [[(row[i].x,row[i].y) for i in columns]
                for row in (body.verts[j:j+n] for j in range(0,len(body.verts),n))]

    front_panels, back_panels = cross_sections(False), cross_sections(True)

    def surface(u,z,raise_by=.002,rear=False):
        x = u*width
        panels = back_panels if rear else front_panels
        for j in range(1,len(profile)):
            a,b = profile[j-1][0],profile[j][0]
            if z<=b:
                y1 = interpolate(x,panels[j-1])
                y2 = interpolate(x,panels[j])
                y = (y1*(b-z)+y2*(z-a))/(b-a)
                return (x,y+(raise_by if rear else -raise_by),z)
        raise ValueError(f'Garment detail above neckline at {z}')

    def strip(rows, tint, reverse=False):
        # Share the crease vertices, including their baked seam shadows.
        count = len(rows[0])
        tones = [color(c) for c in tint] if isinstance(tint, tuple) else [color(tint)]*count
        assert len(tones) == count
        start = len(body.verts)
        for j,row in enumerate(rows):
            body.verts.extend(Vector(p) for p in row)
            body.colors.extend(tones)
            if j:
                for k in range(count-1):
                    a = start+(j-1)*count+k
                    face = (a,a+1,a+count+1,a+count)
                    body.faces.append(face[::-1] if reverse else face)

    hem = [row[0] for row in profile if row[0]<=1.29]+[1.303]
    strip([[surface(x,z,h) for x,h in [(-.016,.002),(.011,.004),(.014,.005),(.016,.001)]]
           for z in hem], (WHITE,WHITE,SEAM,EDGE))
    # End the centre seam under a curved back yoke. A turned hem
    # follows the actual fitted cotton instead of floating over it.
    back_seam = [z for z, *_ in profile if z<1.363] + [1.362]
    strip([[surface(x,z,.002,True) for x in (-.0015,.0015)] for z in back_seam],
          (EDGE,WHITE),True)
    yoke = [(u,1.363+.001*rise*(u/.158)**2) for u in
            (-.149,-.135,-.115,-.09,-.063,-.032,0,.032,.063,.09,.115,.135,.149)]
    strip([[surface(u,z+dz,h,True) for dz,h in
            ((-.004,.002),(-.002,.004),(.002,.005),(.007,.003))]
           for u,z in yoke],('71808e',SEAM,SNOW,WHITE))
    # A sewn half belt takes up the excess at the waist. Its lower edge
    # casts a narrow shadow and the two press studs secure it at the darts.
    strip([[surface(x,z,h,True) for z,h in
            ((1.061,.003),(1.065,.007),(1.091,.006))]
           for x in (-.119,-.104,-.086,-.048,0,.048,.086,.104,.119)],
          (EDGE,WHITE,SNOW))
    for x in (-.104,.104):
        body.cord([surface(x,1.076,h,True) for h in (.006,.011)],
                  [.0055,.004],ALLOY,6)
    for z in (.89,.998,1.103,1.195,1.277):
        body.cord([surface(.002,z,h) for h in (.003,.007)],
                  [.0055,.004],ALLOY,6)

    # The throat passes behind the jaw while the splenius muscles fan
    # outward to the mastoid, just below each ear. Continue the nape
    # *inside* the occiput so head turns never expose a flat end cap.
    # What shows between the lapels is the shirt.
    for i,v in enumerate(body.verts[:torso]):
        if v.z>1.36 and v.y<-.03 and abs(v.x)<(.052 if v.z<1.425 else .06 if v.z<1.45 else .072):
            body.colors[i] = color(shirt_tint)
    neck_start = len(body.verts)
    wide = width*NECK_GIRTH[name]
    body.loft([(1.420,0,-.010,.075*wide,.072), (1.469,0,-.006,.058*wide,.060),
               (1.485,0,-.005,.055*wide,.057), (1.496,0,-.005,.052*wide,.055),
               (1.505,0,-.005,.051*wide,.054), (1.515,0,-.005,.050*wide,.053),
               (1.525,0,-.006,.050*wide,.053), (1.535,0,-.007,.050*wide,.053),
               (1.545,0,-.008,.051*wide,.054), (1.557,0,-.009,.052*wide,.056),
               (1.568,0,-.011,.053*wide,.057), (1.583,0,-.015,.052*wide,.055),
               (1.602,0,-.019,.043*width,.045), (1.618,0,-.020,.026*width,.030)],
               skin, 24)
    neck_end = len(body.verts)
    # The neck colours use the original reference plate. The larger
    # face atlas shares its UV layout, but carries different lighting.
    photo = bpy.data.images.load(str(PORTRAITS/(name+'.webp')),check_existing=False)
    pixels = photo.pixels[:]
    bpy.data.images.remove(photo)
    cx,top,span = {'jules':(226,286,61), 'mira':(225,305,37),
                   'ava':(218,305,49), 'nina':(224,290,46),
                   'theo':(223,307,54), 'max':(222,287,52)}[name]

    # The photograph shows the beard and the shadow under the chin.
    # Keep those at the throat only. The back uses the same samples
    # as the temple shader, drawn from both sides to remove key lighting.
    patches = [4*(412*(411-y)+x) for y in range(191,208)
               for centre in (164,272) for x in range(centre-8,centre+9)]
    complexion = [(sum(pixels[j+k]**2.2 for j in patches)/len(patches))**(.91/2.2)
                  for k in range(3)]
    for i in range(neck_start,neck_end):
        v = body.verts[i]
        x,y,z = v
        front = min(1,max(0,(-y-.011)/.047))
        front = front*front*(3-2*front)
        rear = min(1,max(0,(y+.009)/.049))
        tendon = front*exp(-((abs(x)-.011-.38*(z-1.467))/.011)**2)
        muscle = rear*exp(-((abs(x)-.015-.16*(z-1.50))/.016)**2)
        v.y += .0035*muscle - .003*tendon
        fit_neck(name,v)
        # Roll into the mastoid behind the jaw, keeping the centre of
        # the throat narrower than the sternocleidomastoid on each side.
        flank = max(0,1-abs(y+.013)/.043)
        v.x *= 1 + flank*(.026*exp(-((z-1.578)/.028)**2)-.042*exp(-((z-1.532)/.030)**2))
        # Trace the clavicular head of the sternocleidomastoid up to the
        # ear root. A second plane rolls away into the posterior triangle.
        ridge = flank*band(y,.57*(z-1.56)-.013,.017)*band(z,1.534,.048)
        v.x += (.0026 if x>0 else -.0026)*ridge
        height = min(1,max(0,(1.527-z)/.058))
        px = round(cx+span*x/(.059*wide))
        py = round(top+4+height*span-6*abs(x)/.059)
        samples = [(412*(411-py+dy)+px+dx)*4 for dx,dy in ((2,-2),(-2,-2),(0,0),(2,2),(-2,2))]
        rgb = [sum(pixels[j+k] for j in samples)/len(samples) for k in range(3)]
        # Keep the warm lamps of the photograph from staining the throat.
        rgb = [.45*a+.55*b for a,b in zip(rgb,complexion)]
        shade = .885 + .10*front + .017*muscle - .035*rear*exp(-(x/.009)**2)
        shade += front*(.085*tendon-.20*exp(-((z-1.534)/.022)**2))
        shade -= .18*exp(-((z-1.496-.011*rear+.024*front)/.010)**2)
        # Soft occlusion from the mandible and the hair above the nape.
        shade += .046*ridge + .086*flank*band(z,1.556,.027)
        shade -= (.115+.028*rear)*min(1,max(0,(z-1.532)/.029))
        shade -= .03*rear*band(z,1.566,.018)
        pigment = (1,1-.021*(1-front),1-.054*(1-front))
        body.colors[i] = tuple(min(1,(c+(f-c)*front)*shade*k)
                               for c,f,k in zip(complexion,rgb,pigment))+(1,)

    # Standing shirt collar rolled inside a white, softly pressed lapel.
    shirt = len(body.verts)
    rib = 32
    girth = width*NECK_GIRTH[name]
    body.loft([(1.438,0,-.004,.096*girth,.086), (1.460,0,-.005,.0745*girth,.0735),
               (1.464,0,-.005,.0735*girth,.0730), (1.472,0,-.006,.0690*girth,.0690),
               (1.476,0,-.006,.0670*girth,.0675), (1.475,0,-.006,.054*girth,.055)],shirt_tint,rib)
    body.colors[shirt+2*rib:shirt+3*rib] = [color(neckline)]*rib
    if name=='mira':
        # A short mandarin collar, open at the throat and piped in red.
        turns = [.42+(2*pi-.84)*i/28 for i in range(29)]
        band_rows = []
        for a in turns:
            front = exp(-(min(a,2*pi-a)-.42)**2/.16)
            top = 1.502-.012*front
            band_rows.append([(-sin(a)*r*girth, -.006-cos(a)*(r+.002), z) for r,z in
                              ((.0668,1.468),(.0625,top-.003),(.0621,top),(.0608,top+.0006),(.0600,top-.002),(.0600,1.480))])
        strip([list(q) for q in zip(*band_rows)],shirt_tint)
        for d in (-1,1):
            body.cord([(-d*sin(a)*.0618*girth, -.006-cos(a)*.0640, 1.5022-.012*exp(-(a-.42)**2/.16))
                       for a in (.42+(pi-.42)*i/12 for i in range(13))],.0011,trim,5)
            # Carry the piping down the placket in one run.
            edge = surface(-d*.0205,1.44,.010)
            start = Vector((-d*sin(.42)*.0618*girth,-.006-cos(.42)*.064,1.490))
            body.cord([start,start.lerp(Vector(edge),.5)+Vector((0,-.004,0)),edge,
                       *[surface(-d*x,z,.0095) for x,z in ((.0195,1.42),(.019,1.40),(.0185,1.38),(.018,1.36),(.0175,1.345))]],
                      .0011,trim,5)
    # Tuck the shirt under the stand at the back. The tighter radius
    # prevents the dark lower layer breaking through a raised collar.
    for v in body.verts[shirt:]:
        rear = min(1,max(0,(v.y+.031)/.047))
        v.y -= rear * .008
    # Draft the gorge, break and leading edge in mm. Cut the undershirt
    # from this same opening with 4 mm of overlap behind the lapel roll.
    pattern = [(1303,2,6),(1320,.24*opening,.42*lapel),
               (1343,.48*opening,.70*lapel),(1363,.72*opening,.92*lapel),
               (gorge-11,opening-1,lapel),(gorge,opening,lapel-notch),
               (gorge+8,opening+1,lapel-6),(1438,opening+3,46),(1456,opening*.6+25,35),
               (1471,54,24),(1483,55,16),(1496,57,5)]
    # The shirt ends under the ribbing. Above it the neck is bare.
    strip([[surface(.001*x,.001*z,.001*h) for x,h in
            ((-w-4,5),(-w*.55,6),(-w*.2,6.4),(w*.2,6.4),(w*.55,6),(w+4,5))]
           for z,w,_ in densify(pattern[1:], 20) if z<1457], shirt_tint)
    strip([[surface(x,z,.005) for x in (-w,0,w)]
           for z,w in ((1.303,.006),(1.320,.001*(.24*opening+4)))],shirt_tint)

    # One continuous stand, with a rolled rim and a turned inner facing.
    # Following Humanoit, the thickness is part of the cut. No separate
    # piping mesh can float off the edge as the character turns their neck.
    half = list(collar_stand(width, stand))
    collar = half + [[(-x,y,z) for x,y,z in row] for row in half[-2::-1]]
    strip(collar,(EDGE,facing,facing,WHITE,facing,EDGE),True)
    for side in (-1,1):
        def front(x,z,h):
            return surface(side*x,z,h)
        # Turn both edges under the facing and press a small crease along
        # the inside of the fold. Taper the roll at the join to the placket.
        edges = []
        for z,w,span in densify(pattern, 14):
            roll = min(1,span/40)
            edges.append([front(.001*(w+span*t),.001*z,.001*h)
                          for t,h in ((.04,3),(0,7+4*roll),(.075,8+6*roll),
                                      (.12,8+7*roll),(.9,7),(.94,6),(.98,7),(1,6),(1,1))])
        strip(edges,(shirt_tint,binding,facing,facing,facing,EDGE,facing,SEAM,EDGE),side<0)

        # Angled welt pockets.
        rim = [(x,.998-.23*(x-.055)) for x in (.055,.082,.108,.134,.153)]
        strip([[front(x,z+dz,h) for dz,h in
                [(-.009,.002),(.002,.005),(.005,.005),(.007,.002)]]
               for x,z in rim],(WHITE,WHITE,SEAM,EDGE),side>0)

    # Turned breast welt. Clip the marker over the lip, with the barrel
    # tucked into the pocket. The operators at the press and thermal bench
    # wear closed pockets, keeping loose equipment away from the machinery.
    sealed = name in ('theo','ava')
    strip([[surface(x,z,h) for x in (-.139,-.135,-.116,-.093,-.074,-.07)]
           for z,h in [(1.184,.003),(1.198,.005),(1.247,.009),(1.264,.010)]],
          (SEAM,WHITE,WHITE,WHITE,WHITE,SEAM))
    strip([[surface(x,z,h) for x in (-.141,-.116,-.093,-.068)] for z,h in
           ((1.244 if sealed else 1.258,.014),(1.263,.014),(1.268,.010))],WHITE)
    if sealed:
        body.oval(surface(-.104,1.253,.014),(.004,.002,.004),ALLOY,n=6,m=3)
    pens = {'mira': [(-.106,1.308,.005)], 'max': [(-.119,1.303,.006),(-.104,1.310,.005)],
            'jules': [(-.103,1.299,.007)], 'nina': [(-.113,1.312,.005),(-.100,1.302,.005)]}
    for i,(x,top,r) in enumerate(pens.get(name,[])):
        cap = SHIRT if i else trim
        body.cord([surface(x,z,.006) for z in (1.259,top-.018,top-.012,top-.003,top)],
                  [r,r,r*1.08,r*1.08,r*.76], SHIRT,6)
        body.cord([surface(x,z,.006) for z in (top-.012,top-.009,top-.004)],
                  r*1.14, cap,6)
        body.cord([surface(x,z,h) for z,h in ((1.254,.015),(1.259,.016),
                   (top-.009,.016),(top-.006,.011))],.0017,ALLOY,4)

    # Station insignia stitched into the pocket. The symbols mirror
    # the instrument silhouettes on the walkable floor.
    icons = {
        'jules': [[(-10,6),(0,10),(10,6)],[(0,9),(0,-9)],[(-6,-9),(6,-9)],
                  [(-12,1),(-9,-3),(-6,1)],[(6,1),(9,-3),(12,1)]],
        'nina': [[(-11,6),(-5,6),(5,-6),(11,-6)], [(-11,-6),(-5,-6),(5,6),(11,6)]],
        'theo': [[(-10,9),(10,9)],[(0,8),(0,-3)],[(-8,-3),(8,-3)],[(-10,-9),(10,-9)]],
        'ava': [[(i+2*sin(t*pi/2),t*4-8) for t in range(5)] for i in (-8,0,8)],
        'mira': [[(0,11),(-7,0),(-7,-6),(0,-10),(7,-6),(7,0),(0,11)]],
        'max': [[(-11,-3),(-6,-3),(-2,9),(3,-9),(7,3),(11,3)]],
    }
    strip([[surface(-.104+x,1.219+z,.011) for x in (-.022,-.018,.018,.022)]
           for z in (-.016,.016)],(trim,shirt_tint,shirt_tint,trim))
    for line in icons[name]:
        body.cord([surface(-.104+.001*x,1.219+.001*z,.013) for x,z in line],
                  .00135,SNOW,4)

    # The two badges use the same curved letterforms as the pressed
    # block. Direct embroidery lets the white lab cotton show through.
    # Reverse the lateral axis on the back so the name reads correctly.
    from garment_fit import embroidery
    for rear, cx, base, size, thread in [(False,.098,1.272,.017,'2c303c'),
                                         (True,0,1.397,.026,'dd372c')]:
        sign = -1 if rear else 1
        def stitch(u,v):
            x = cx + sign*size*(u-2.2+.22*(v-.5))
            return surface(x,base+size*v,.004,rear)
        for path in embroidery():
            strip([[stitch(u,v) for u,v in row] for row in path],thread)
        strip([[stitch(x,v) for x in (1,2.2,3.4)] for v in (-.46,-.29)],
              trim if rear else 'e93629')

    # Carry the dip of the neckline through all layers of fabric together.
    for i, v in enumerate(body.verts):
        if not neck_start<=i<neck_end:
            crest = band(abs(v.x),.103,.047)*band(v.z,1.451,.036)*band(v.y,.012,.066)
            v.z += .001*NECK[name][2]*crest
        if v.z>1.396 and v.y<0 and not neck_start<=i<neck_end:
            v.z -= .296*(v.z-1.396)*min(1,-v.y/.061)*exp(-((v.x/.066)**2))
    # Sink the closed neck of the torso behind the open collar.
    for v in body.verts[:torso]:
        if v.z>1.452 and v.y<.02:
            v.y += min(.075,2.6*(v.z-1.452))*min(1,(.02-v.y)/.03)*(1-smooth(abs(v.x),.045,.07))
    fit_garment(name, width, body.verts)
    panel = body.build(name+'_coat', root, (0, 0, 0))
    return panel,range(neck_start,neck_end)


PORTRAITS = Path(__file__).resolve().parent / 'portraits'
TRIANGLES = json.loads((PORTRAITS / 'triangles.json').read_text())
OVAL = [10,109,67,103,54,21,162,127,234,93,132,58,172,136,150,149,176,148,
        152,377,400,378,379,365,397,288,361,323,454,356,389,251,284,332,297,338]
LASHES = [
    ([33,246,161,160,159,158,157,173,133], [33,7,163,144,145,153,154,155,133]),
    ([362,398,384,385,386,387,388,466,263], [362,382,381,380,374,373,390,249,263])
]
UPPER = [78,191,80,81,82,13,312,311,310,415,308]
LOWER = [78,95,88,178,87,14,317,402,318,324,308]


def interpolate(key, anchors):
    for (a, v), (b, w) in zip(anchors, anchors[1:]):
        if key <= b:
            return v+(w-v)*max(0, (key-a)/(b-a))
    return anchors[-1][1]


def smooth(x, lo, hi):
    t = min(1,max(0,(x-lo)/(hi-lo)))
    return t*t*(3-2*t)


def portrait_frame(samples):
    """Neutralise the camera pose. Keep individual asymmetry and proportions."""
    left, right = samples[468], samples[473]
    centre = (left+right)*.5
    horizontal = (right-left).normalized()
    forward = horizontal.cross(samples[10]-samples[152]).normalized()
    vertical = forward.cross(horizontal)
    spacing = .076 / (right-left).length
    height = (centre-samples[152]).dot(vertical)*spacing

    def project(point):
        v = (point-centre)*spacing
        x, y, depth = v.dot(horizontal), v.dot(vertical), v.dot(forward)
        # The single-view estimate tends to over-project the lips and nose.
        # Anchor the eye plane and leave 93 mm from brow to ear cartilage.
        y *= .5+.5*.131/height
        depth *= .76 if depth>0 else 1.13
        return Vector((x, -.114-depth, 1.65+y))
    return [project(p) for p in samples]


def sculpt_face(root, name):
    raw = json.loads((PORTRAITS / (name+'.json')).read_text())
    points = portrait_frame([Vector((x,-y,-z)) for x,y,z in raw])
    fit_portrait(name, points)
    refine_planes(name, points, TRIANGLES)
    fit_orbits(name, points, LASHES, interpolate)
    coords = [Vector((x/412,1-y/412)) for x,y,_ in raw[:468]]
    surface = Part()
    surface.verts = points[:468]
    surface.faces = list(TRIANGLES)
    surface.colors = [color('ffffff')]*468
    socket_shade(points, TRIANGLES, surface.colors)
    movements = {key:[Vector() for _ in surface.verts]
                 for key in ('Jaw','Brow','GazeX','GazeY','Smile','Purse','Blink')}

    def vertex(position, uv, tint='ffffff', **deltas):
        surface.verts.append(position)
        coords.append(uv)
        surface.colors.append(color(tint))
        for key, offsets in movements.items():
            offsets.append(deltas.get(key, Vector()))
        return len(coords)-1

    # The front of the head is the portrait, up to and into the hair. Continue
    # the same projection from the outermost landmarks onto the first rings.
    cheeks = [coords[205], coords[425]]
    import numpy as np
    grid = np.array([(p.x,p.z,1) for p in points[:468]])
    lens = np.linalg.lstsq(grid, np.array([tuple(c) for c in coords]), rcond=None)[0]

    def project(p):
        u,v = np.array((p.x,p.z,1)) @ lens
        return Vector((min(.98,max(.02,u)),min(.985,max(.02,v))))

    for p in points[:468]:
        x, y, z = p
        if y>-.075 and z<1.615:
            p.z -= .005*min(1,(y+.075)*28)*min(1,(1.615-z)*34)

    # Build the occiput in nested contours. Each starts on the actual
    # silhouette and folds underneath the chin and behind both ears.
    ring = OVAL
    for step in range(1, 9):
        t = step/8
        current = []
        for j,index in enumerate(OVAL):
            a = j*2*pi/len(OVAL)
            p = points[index]
            cheek = cheeks[int(j>18)]
            crown = max(0, cos(a))
            lower = max(0, -cos(a))
            radius = cos(t*1.53)
            w = p.x*(1+.04*sin(pi*t))*radius
            target = Vector((w, .096*sin(t*1.53)-.032*lower,
                             1.648+(.123-.014*lower)*radius*cos(a)))
            v = p.lerp(target,1-(1-t)**5)
            v.y = p.y+(target.y-p.y)*(1-(1-t)**(1.27+2.1*lower))
            v.y -= .009*crown**2*sin(2*pi*t)*max(0,1-2*t)
            # Round the skull out above the ears. Hair and hairline follow it.
            dome = min(1,max(0,(cos(a)+.42)/.6))
            dome = dome*dome*(3-2*dome)
            across, up = p.x, p.z-1.650
            start = hypot(across,up)
            widest = 1/hypot(across/start/.083,up/start/.096)
            lowest = asin(max(-1,min(0,(p.y-.004)/.112)))
            # Leave the last ring a few millimetres wide for the cap.
            turn = lowest+(pi/2-lowest)*.97*t
            radius = widest*cos(turn)+(start-widest*cos(lowest))*(1-t)**2
            skull = Vector((across/start*radius,
                            .004+(.112 if turn<0 else .094)*sin(turn),
                            1.650+up/start*radius))
            v = v.lerp(skull,dome)
            # Lift the angle of the jaw toward the ear and hollow the
            # underside behind it, leaving room for the neck at the nape.
            hollow = lower**2 * sin(pi*t)
            v.x *= 1 - .25*hollow
            v.z += .002*hollow - .008*lower*sin(t*4)
            v.y -= .005*hollow
            # Roll the first two rings under the jaw. The original
            # 40 mm span from chin to throat made a sharp cutout from
            # the side. Preserve the occiput and the hair seam.
            if step<=2:
                weight = lower**1.5
                v = v.lerp(p, (.68 if step==1 else .37)*weight)
                v.z -= (.0055 if step==1 else .0065)*weight
                v.x *= 1-(.052 if step==1 else .065)*weight
            uv = cheek + Vector((.023*cos(4*a+10*t), .022*sin(6*a-11*t)))
            if crown>0:
                uv = project(v)
            elif lower>.32 and name in ('theo','jules'):
                uv = coords[172 if j<18 else 397]+Vector((.009*sin(6*a),.022*sin(6*a-11*t)))
            elif step==1:
                uv = coords[index].lerp(uv,.55)
            current.append(vertex(v,uv,'f7eeea' if lower>.45 else 'fff6f2'))
        for j in range(len(OVAL)):
            surface.faces.append((ring[j-1],current[j-1],current[j],ring[j]))
        ring = current
    # Fan the last skull ring towards its centre. Ear-clipping this shallow
    # arc leaves slivers that collapse under position quantization.
    centre = sum((surface.verts[i] for i in ring),Vector())/len(ring)
    cap = vertex(centre, coords[9], 'fff6f2')
    for j, index in enumerate(ring):
        surface.faces.append((cap, index, ring[j-1]))

    # Adapted from Anyone3D's lip opening and oral lining (oral.py,
    # CharlieDreemur, MIT). The landmark mesh already has separate lip
    # edges. Close the scan's submillimetre gaps before making either key.
    seam = []
    for a, b in zip(UPPER, LOWER):
        centre = points[a].lerp(points[b], .5)
        points[a][:] = points[b][:] = centre
        seam.append((centre.x, centre.z))
    # Roll the crease forward and lift the two rows of the upper lip.
    # This keeps the fine corner folds open at 14-bit position precision.
    for corner, mid, outer in ((62,183,184), (292,407,408)):
        points[corner].y -= .00022
        points[mid].z += .0009
        points[outer].z += .001
    lip = points[13]
    width = seam[-1][0]-seam[0][0]
    gap = width*.195
    top = 1000*(points[0].z-lip.z)
    bottom = 1000*(lip.z-points[17].z)
    for p in points[:468]:
        if p.y<-.109 and abs(p.z-lip.z)<.024:
            rise = 1000*(p.z-interpolate(p.x,seam))
            p.y -= lip_relief(name,1000*abs(p.x-lip.x),rise,top,bottom)

    def ramp(lo, hi, x):
        t = min(1, max(0, (x-lo)/(hi-lo)))
        return t*t*(3-2*t)

    # Hinge and lip roll in units of each speaker's own mouth width.
    # Let the lower lip move WITH the chin, tapering to the fixed skull
    # behind the ear. An isolated inner edge would invert the lip triangles.
    for i,p in enumerate(points[:468]):
        x, y, z = p
        side = 1 if x>0 else -1
        u = (2*x-seam[0][0]-seam[-1][0])/width
        h = (z-interpolate(x, seam))/width
        depth = (y-lip.y)/width
        front = ramp(1.53, .42, depth)*ramp(2.74, 1, abs(u))
        inside = max(0, 1-u*u)
        aperture = inside*(1.05/(.05+inside))**.21
        roll = exp(-(h/.29)**2 - (max(abs(u)-.88, 0)/.48)**2)
        hinge = ramp(.01,-.42,h)
        lower = i in LOWER[1:-1] or (i not in UPPER and h<0)
        dz = -.76*(hinge+(1-hinge)*aperture) if lower else .24*ramp(.32,.016,h)*aperture
        dz -= .18*roll*(1-inside)
        movements['Jaw'][i] = Vector((-.16*u*roll,-.18*dz+.08*hinge,dz))*(gap*front)
        # Lift the cheek together with the commissure while leaving nostrils
        # and eye corners in place. The two banks share one closed smile.
        corner = exp(-((abs(u)-1)/.58)**2-(h/.30)**2)
        cheek = exp(-((abs(u)-1.39)/.69)**2-((h-.4)/.39)**2)
        smile = Vector((.047*side,.019,.073+.004*side))*corner
        smile += Vector((0,-.034,.048))*cheek
        pad, roll_out = smile_fold(1000*abs(x),1000*(z-1.65),1000*(-y-.02))
        smile *= width*front*ramp(.94,.65,h)
        smile += Vector((side*.32*pad, -roll_out, .93*pad))*.001
        movements['Smile'][i] = smile*(1+FEATURES[name][-1]*max(-1,min(1,u)))
        movements['Purse'][i] = Vector((-.092*u,-.070,0))*(width*front*exp(-u**4-(h/.3)**2))
        pull, weight = brow_lift(name,1000*abs(x),1000*(z-1.65),-1000*y,side)
        movements['Brow'][i] = Vector(pull)*weight

    # A rolled rim grows into the recessed cavity. Carry the mouth corners
    # and the smile down the lining so the wet line remains attached.
    white = (.105,.074)
    loop = UPPER + LOWER[-2:0:-1]
    previous = loop
    for depth, rise, tint in ((.046,.012,'753935'),(.205,.165,'3f191c'),(.48,.21,'261216')):
        row = []
        for j, index in enumerate(loop):
            side = 1 if j < len(UPPER) else -1
            p = points[index]
            arch = sqrt(max(0,1-((2*p.x-seam[0][0]-seam[-1][0])/width)**2))
            inset = Vector((0,width*depth,width*rise*side*arch))
            row.append(vertex(p+inset,white,tint,
                              Jaw=movements['Jaw'][index],
                              Smile=movements['Smile'][index],
                              Purse=movements['Purse'][index]))
        for j in range(len(row)):
            surface.faces.append((previous[j], previous[j-1], row[j-1], row[j]))
        previous = row
    surface.faces.append(previous[::-1])

    # Scalloped incisors, gums and tongue share the face material and draw
    # call. Upper teeth remain on the skull. The lower arch glides back.
    def dental(section, travel):
        previous = []
        for setback, height, scallop, tint in section:
            row = []
            for j in range(-6,7):
                u = j/6
                x = lip.x+u*width*.37
                y = lip.y+width*(setback+.18*u*u)
                z = lip.z+width*(height+scallop*(1-j%2)+.017*u*u)
                row.append(vertex(Vector((x,y,z)),white,tint,Jaw=Vector((0,.14,-1))*(gap*travel)))
            if previous:
                for j in range(1,len(row)):
                    surface.faces.append((previous[j-1],previous[j],row[j],row[j-1]))
            previous = row

    dental([(.158,-.024,.006,'a18f83'),(.136,.005,.002,'e9dacd'),
            (.164,.073,.006,'c9b5a6'),(.171,.093,.002,'783b40')],0)
    dental([(.241,-.112,.0,'62252d'),(.211,-.047,.004,'b19c95'),
            (.222,-.033,-.008,'9b847f')],.69)
    dental([(.316,-.153,0,'37121c'),(.30,-.074,0,'873c47'),
            (.437,-.040,0,'4c232e')],.55)

    # Fit a convex corneal patch to each eyelid. The gaze displaces the iris
    # but not the corners. A blink brings the two actual lash lines together.
    for side,(upper,lower) in enumerate(LASHES):
        rows = [lower]
        pupil = points[468+side*5]
        for j,(hi,lo) in enumerate(zip(upper,lower)):
            end = points[lo].lerp(points[hi],.28)
            end.y -= .0017*sin(pi*j/8)
            for k in (hi,lo):
                movements['Blink'][k] = end-points[k]
            # Charbaby's gaze-follow control, baked into GazeY. The globe
            # carries the upper lid farther than the lower one, with the
            # canthi held in place. The controller closes gaze during blinks.
            follow = sin(pi*j/8)
            movements['GazeY'][hi] = Vector((0,0,.00145*follow))
            movements['GazeY'][lo] = Vector((0,0,.00062*follow))
        for k in range(1,6):
            row = [lower[0]]
            v = k/6
            for j in range(1,8):
                hi,lo = upper[j],lower[j]
                p = points[lo].lerp(points[hi],v)
                dome = sin(pi*v)*sin(pi*j/8)
                p.y -= .002*dome
                uv = coords[lo].lerp(coords[hi],v)
                # Ava's source pupils sit ~1.4 mm temporal to the centre
                # of each opening. Re-centre pigment inside the lash lines
                # without changing the blink columns or shared gaze keys.
                if name == 'ava':
                    uv.x += (side*2-1)*.00335*min(1,1.7*dome)
                end = points[lo]+movements['Blink'][lo]
                iris = exp(-((p.x-pupil.x)/.009)**4)
                lid = movements['GazeY'][lo].lerp(movements['GazeY'][hi],v)
                row.append(vertex(p,uv,
                    Blink=end-p, GazeX=Vector((.0044,.0009*(side*2-1),0))*iris,
                    GazeY=lid+Vector((0,0,.00196))*dome))
            rows.append(row+[lower[-1]])
        rows.append(upper)
        for bottom,top in zip(rows,rows[1:]):
            for j in range(1,len(top)):
                quad = (bottom[j-1],bottom[j],top[j],top[j-1])
                surface.faces.append(tuple(dict.fromkeys(quad)))

    # A rolled helix, branching antihelix and soft lobule. Each row
    # traces a different anatomical contour, in mm in the ear plane.
    # A shallow root behind the rim closes the silhouette from behind.
    ear_size, cant, lobe = {
        'mira': (.98,.19,1), 'theo': (1.13,.26,3), 'nina': (1.02,.22,2),
        'jules': (1.12,.18,0), 'ava': (1.02,.24,2), 'max': (1.14,.20,1)
    }[name]
    # Distance from the skull and drop below the shared root, from the portraits.
    flare, drop = {'mira': (2,4), 'theo': (8,7), 'nina': (3,4),
                   'jules': (8,3), 'ava': (3,5), 'max': (9,2)}[name]
    outline = [(17,4),(17,13),(15,22),(10,28),(2,31),(-6,30),(-12,26),
               (-15,20),(-15,12),(-13,6),(-14,0),(-12,-7),(-10,-14),
               (-8,-22),(-5,-28-lobe),(1,-29-lobe),(6,-26),(10,-19),
               (13,-11),(16,-4)]
    bowl = [(6,1),(7,7),(5,12),(2,15),(-1,16),(-4,14),(-6,12),
            (-8,9),(-9,6),(-7,4),(-8,1),(-9,-3),(-8,-7),(-5,-10),
            (-4,-12),(-1,-13),(2,-12),(4,-8),(5,-5),(6,-2)]
    for side in (-1,1):
        def cartilage(d, y, z, tint):
            # Lie closer to the mastoid at the back than a flat plate would.
            outward = d-7+flare*smooth(d,60,92)-.42*y+.05*z-.003*z*z
            p = Vector((side*outward*.001, -.021+(y+cant*z)*ear_size*.001,
                        1.627+(z*ear_size-drop)*.001))
            uv = cheeks[int(side>0)]+Vector((.0004*y,.0004*z))
            # Tint towards the skin of the cheek. Cartilage is only a little redder.
            soft = ''.join('%02x' % round(int(tint[k:k+2],16)*.45+c*.55)
                           for k,c in ((0,250),(2,240),(4,234)))
            return vertex(p,uv,soft)

        previous = []
        for step,(r,depth,tint) in enumerate([
            (.68,60,'c49a8a'), (.96,83,'dbac9b'), (1,92,'ebc0af'),
            (.88,97,'ffefe4'), (.69,96,'f1cbbd'), (.57,91,'ba8577'),
            (.30,93,'e3ae9e'), (.11,95,'ffddcf'), (0,91,'c08b7a'),
            (-.32,84,'995848')]):
            row = []
            for j,((u,v),(a,b)) in enumerate(zip(outline,bowl)):
                # The rim tapers away on the lobe and sweeps inward
                # above the canal. Keep a notch above the antitragus.
                y, z = a+(u-a)*r, b+(v-b)*r
                flesh = max(0, min(1,(-v-11)/13))
                d = depth - (3 if step in (3,4,5) else 0)*flesh
                if step<=2:
                    # Curve the posterior surface into the mastoid, with
                    # a shallow sulcus inside the outer ridge of the ear.
                    d -= (3,6,2)[step]*band(y,11,11)
                    y += (4,-1,0)[step]*band(z,1,27)
                if step in (5,6,7):
                    d += 3.4*flesh - (3 if j in (8,9,12,13) else 0)
                if step == 9:
                    d += 2.8 if j in (6,7,8) else 0
                row.append(cartilage(d,y,z,'f1c7b7' if step in (4,5,6) and flesh>.5 else tint))
            if previous:
                for j in range(len(row)):
                    tile = (previous[j-1],previous[j],row[j],row[j-1])
                    surface.faces.append(tile if side>0 else tile[::-1])
            else:
                surface.faces.append(row[::-1] if side>0 else row)
            previous = row
        canal = cartilage(81,-4,-3,'642e26')
        for j in range(len(row)):
            tri = (row[j-1],row[j],canal)
            surface.faces.append(tri if side>0 else tri[::-1])

        # Ridges terminate inside the shell, so no loose edge can be
        # seen through the pinna when the camera circles an operator.
        for axis, fold in enumerate((
            [(88,-13,4,2),(93,-10,-1,3.7),(93,-9,-5,3.3),(86,-10,-9,2)],
            [(91,7,7,2),(94,2,9,2.2),(95,-4,10,2),(91,-9,12,1.6)],
            [(91,4,9,2),(94,2,14,2.2),(93,1,19,1.6),(89,-1,22,1)])):
            prev = []
            for d,y,z,r in fold:
                row = [cartilage(d+r*cos(a),y+(r*sin(a) if axis!=1 else 0),
                                 z+(r*sin(a) if axis==1 else 0),'f5cabd')
                       for a in (i*pi/3 for i in range(6))]
                if prev:
                    for j in range(6):
                        tile = (prev[j-1],prev[j],row[j],row[j-1])
                        surface.faces.append(tile if side*(fold[-1][2]-fold[0][2])>0 else tile[::-1])
                prev = row
    mat = bpy.data.materials.new(name+' complexion')
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .66
    texture = tree.nodes.new('ShaderNodeTexImage')
    texture.image = bpy.data.images.load(str(DEST.parent/'portraits'/(name+'.webp')),check_existing=True)
    tree.links.new(texture.outputs['Color'], bsdf.inputs['Base Color'])
    skull = surface.build(name+'_head', root, (0, -.02, 1.528), mat)
    # Keep the exported morph order stable across the six head meshes.
    assert all(len(values) == len(surface.verts) for values in movements.values())
    skull.shape_key_add(name='Basis', from_mix=False)
    for control, offsets in movements.items():
        expression = skull.shape_key_add(name=control, from_mix=False)
        expression.value = 0
        if control in ('GazeX','GazeY','Brow','Smile'):
            expression.slider_min = -1
        for point, movement in zip(expression.data, offsets):
            point.co += movement
    mesh = skull.data
    uv = mesh.uv_layers.new(name='Portrait')
    for loop in mesh.loops:
        uv.data[loop.index].uv = coords[loop.vertex_index]
    return skull


def face(root, name, trim):
    skull = sculpt_face(root, name)
    head = Part()
    for d in (-1, 1):
        # Gold, as in the portraits: Mira's hoops and Ava's round studs.
        if name=='mira':
            head.cord([(d*(.090+.0045*sin(a)), -.026-.006*sin(a), 1.588-.0085*cos(a))
                       for a in (i*pi/5 for i in range(11))], .0011, 'c8953a', 5)
        elif name=='ava':
            head.oval((d*.091, -.027, 1.592), (.0058, .0058, .0058), 'c18a35', n=9, m=6)
    if name in ('max','nina'):
        spectacles(head, name, skull)
    if head.verts:
        head.build(name+'_hair', skull, (0, -.02, 1.528), SATIN)
    # A 66 mm eye separation before each actor's height correction.
    skull.scale = (.87, .92, .87)
    # Settle the chin between the collars, as in the portraits.
    skull.location.z -= .010
    return skull


def neck_join(skull, coat_mesh, throat):
    """Give the separately animated surfaces a common tangent at the nape.

    Solve in the same metre frame after scaling the head. Fade the shared
    normal towards the jaw and hair, leaving both silhouettes independent.
    """
    def smooth(mesh, indices, scale, origin):
        normals = [Vector() for _ in mesh.vertices]
        for i in indices:
            x,y,z = scale*mesh.vertices[i].co + origin
            if z<1.51 or z>1.608 or y<-.058:
                continue
            q = Vector((x,y+.016,-.004))
            weight = band(z,1.566,.038)*band(q.length,.047,.029)
            if weight>.01:
                normal = mesh.vertices[i].normal
                guide = (scale*q).normalized()
                normals[i] = normal.lerp(guide,.52*weight).normalized()
        mesh.normals_split_custom_set_from_vertices(normals)
    smooth(coat_mesh.data,throat,Vector((1,1,1)),Vector())
    smooth(skull.data,range(468,468+8*len(OVAL)),skull.scale,skull.location)


def contact_shade(root):
    """Bake short-range occlusion into the existing garment and case palette.

    Cast a cosine-weighted hemisphere at each surface point. Limit the
    radius to local seams so rotating a shoulder or wrist cannot leave an
    imprint on the torso. Sample in rest metres, before posing the joints.
    """
    from mathutils.bvhtree import BVHTree
    samples = []
    for k in range(28):
        theta = 2.399963*k
        r = sqrt((k+.5)/28)
        samples.append(Vector((r*cos(theta),r*sin(theta),sqrt(1-r*r))))
    for obj in root.children_recursive:
        if obj.type != 'MESH' or obj.data.materials[0] not in (CLOTH,CASE):
            continue
        mesh = obj.data
        if root.name != 'pipette' and not obj.name.endswith(('_coat','_sleeveL','_sleeveR')):
            continue
        tree = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                                    [f.vertices[:] for f in mesh.polygons])
        palette = mesh.color_attributes['Palette'].data
        radius = .038 if root.name=='pipette' else .045
        for v in mesh.vertices:
            if v.co.z+obj['pivot'][2]<1.02 and root.name!='pipette':
                continue
            n = v.normal
            if n.length_squared < .5:
                continue
            rot = n.to_track_quat('Z','Y')
            origin = v.co + n*.00045
            blocked = 0
            for direction in samples:
                _,_,_,d = tree.ray_cast(origin,rot@direction,radius)
                if d is not None:
                    blocked += (1-d/radius)**2
            level = min(1,1.7*blocked/len(samples))
            if level>.02:
                c = palette[v.index]
                value = 1-.6*level
                c.color = tuple(x*value for x in c.color[:3])+(1,)


def person(data):
    name, scale, width, skin, trim = data
    root = node(name)
    root.scale = (scale,)*3
    panel, throat = coat(root, name, width, skin, trim)
    skull = face(root, name, trim)
    neck_join(skull, panel, throat)
    for side, suffix in [(1, 'L'), (-1, 'R')]:
        lower_body(root, name, side, suffix, trim)
        arm(root, name, side, suffix, width, trim)
    contact_shade(root)
    return root


def robot():
    root = node('pipette')
    body = Part()
    def shell(part, profile, tint, segments=24):
        part.loft([(z, 0, 0, rx, ry) for z, rx, ry in profile], tint, segments, power=.78)
    shell(body, [(.032, .153, .148), (.048, .19, .18), (.108, .186, .178)], BOOT)
    shell(body, [(.062, .185, .185), (.09, .204, .198), (.11, .205, .199),
                (.117, .198, .194), (.152, .194, .187), (.187, .146, .145)], WHITE)
    shell(body, [(.094, .206, .201), (.11, .206, .201)], ALLOY)
    shell(body, [(.164, .155, .135), (.204, .141, .128), (.235, .14, .132)], SHIRT)
    shell(body, [(.213, .129, .124), (.233, .153, .137), (.274, .161, .141), (.51, .181, .16),
                (.557, .18, .16), (.591, .16, .145), (.615, .113, .115)], SNOW)
    shell(body, [(.257, .162, .14), (.267, .163, .142)], ALLOY)
    shell(body, [(.579, .11, .106), (.699, .116, .101)], BOOT)
    shell(body, [(.637, .114, .106), (.648, .116, .106)], ALLOY)
    for d in (-1, 1):
        body.oval((d*.133, 0, .077*sin(OVAL_LIMIT)), (.058, .077, .077), BLACK, n=12, m=8)
        for k in range(4):
            body.cord([(d*.163, .018*k-.022, z) for z in (.304, .347)], .004, EDGE)
    # Machine-polished copper rim on the drive fairing.
    shell(body, [(.111, .207, .201), (.116, .204, .2)], 'cf7441')
    for j in range(5):
        x = (j-2)*.011
        body.cord([(x,-.159,.532),(x,-.157,.552)],.0029,EDGE,5)
    # Flush removable access panel around the charging indicator
    body.oval((0, -.151, .474), (.066, .018, .066), SEAM, n=14, m=8)
    body.oval((0, -.16, .474), (.057, .012, .057), SHIRT, n=14, m=8)
    body.oval((0, -.167, .474), (.041, .012, .041), BOOT, n=14, m=8)
    for i in range(8):
        a = i*pi/4
        body.oval((.051*sin(a), -.172, .474+.051*cos(a)), (.003,.002,.003),
                  'c49e81', n=5, m=4)
    for d in (-1,1):
        body.cord([(d*.084, -.126, .296), (d*.105, -.128, .423),
                   (d*.106, -.13, .532), (d*.103, -.107, .574)], .0026, SEAM)
    body.build('pipette_body', root, (0, 0, 0), CASE)
    light = Part()
    light.oval((0, -.176, .474), (.019, .006, .019), 'b9ff62')
    light.build('pipette_power', root, (0, 0, .474), LED)
    for d, label in ((1, 'L'), (-1, 'R')):
        upper = Part()
        upper.oval((d*.183, 0, .513), (.06, .071, .071), SHIRT, n=12, m=8)
        upper.loft([(.314, d*.23, -.018, .039, .042), (.348, d*.232, -.012, .048, .053),
                    (.482, d*.224, -.006, .055, .062), (.533, d*.212, -.002, .052, .056),
                    (.567, d*.21, 0, .026, .032)], WHITE)
        upper.loft([(.359,d*.232,-.011,.05,.055),(.373,d*.23,-.01,.051,.056)],'b37047')
        upper.loft([(.34,d*.232,-.011,.05,.055),(.352,d*.232,-.011,.05,.055)],'47515c')
        joint=upper.build('pipette_arm'+label, root, (d*.182, 0, .51), CASE)
        hand=Part()
        hand.oval((d*.23, -.016, .31), (.041, .045, .042), BOOT)
        hand.cord([(d*.23, -.016, .31), (d*.232, -.102, .238)], .032, SHIRT, 10)
        hand.cord([(d*.23, -.031, .287), (d*.232, -.043, .276),
                   (d*.234, -.086, .243), (d*.232, -.10, .234)],
                  [.041, .048, .044, .032], WHITE, 12)
        hand.oval((d*.264,-.016,.31),(.013,.029,.029),ALLOY,n=10,m=6)
        hand.oval((d*.273,-.016,.31),(.008,.017,.017),SHIRT,n=10,m=6)
        for k in (-1, 1):
            hand.cord([(d*.232, -.10, .236), (d*.231+k*.027, -.122, .219),
                       (d*.224+k*.02, -.147, .207)], [.013, .012, .009], SHIRT)
        hand.build('pipette_forearm'+label, joint, (d*.23, -.016, .31), CASE)
    brain = Part()
    # A porcelain shell, with the visor seated on a single
    # continuous rounded gasket instead of two intersecting half-lofts.
    shell(brain, [(.656,.098,.093),(.660,.128,.112),(.668,.156,.131),(.692,.201,.156),
                  (.713,.222,.167),(.736,.237,.174),(.763,.247,.179),(.793,.253,.182),(.866,.256,.182),
                  (.921,.246,.179),(.971,.222,.167),(.993,.202,.159),(1.010,.181,.150),
                  (1.028,.155,.129),
                  (1.044,.119,.100),(1.058,.060,.052),(1.061,.014,.014)], 'fff8ed',32)
    for d in (-1, 1):
        brain.oval((d*.246, 0, .848), (.027, .081, .081), SHIRT, n=12, m=9)
        brain.oval((d*.255, 0, .848), (.023, .072, .072), ALLOY, n=12, m=9)
        brain.oval((d*.266, 0, .848), (.018, .061, .061), WHITE, n=12, m=9)
        brain.oval((d*.281, 0, .848), (.006, .043, .043), 'c27445', n=14, m=8)
        brain.oval((d*.285, 0, .848), (.005, .038, .038), WHITE, n=14, m=8)
        for a in (-1, 0, 1):
            brain.oval((d*.289, .012*a, .848), (.003,.004,.004), SHIRT, n=7, m=4)
        # Threaded retainers on the serviceable speaker surround.
        for i in range(6):
            a = i*pi/3+pi/6
            brain.oval((d*.278,.051*cos(a),.848+.051*sin(a)),
                       (.0024,.0028,.0028),BOOT,n=5,m=3)
    shell(brain,[(.666,.154,.131),(.672,.168,.140)], 'bf6c38')
    # Rear intake and vertical status strip on the service door.
    for d in (-1,1):
        for j in range(3):
            z = .801+.018*j
            brain.cord([(d*x,y,z) for x,y in ((.054,.181),(.102,.174),(.142,.163))],
                       .004,SHIRT,5)
    brain.cord([(0,.182,.792),(0,.183,.904)],.008,'d07d47',6)

    def lens(part, rings, tones):
        rows = []
        for scale,depth in rings:
            row = []
            for i in range(40):
                a = 2*pi*i/40
                x = sin(a)*abs(sin(a))**(-.26) if sin(a) else 0
                z = cos(a)*abs(cos(a))**(-.26) if cos(a) else 0
                # Recede toward the hinges at the sides and rise toward
                # the brow. Positive depth faces the operator.
                row.append(Vector((.228*x*scale, -.227+depth+.089*(x*scale)**2,
                                   .851+.154*z*scale)))
            rows.append(row)
        start = len(part.verts)
        part.rings(rows,SHIRT)
        part.faces.pop(-2)
        for i,tone in enumerate(tones):
            part.colors[start+40*i:start+40*(i+1)] = [color(tone)]*40

    lens(brain,[(1.06,.083),(1.055,.047),(1.042,.033),(1.021,.026),
                (1.017,.022),(1.009,.019),(.991,.018),(.975,.022)],
               ['f7f2ec','fffcf8','a05832','efaa68','ffd696','603e30','1b2025','111619'])
    brain.faces.pop()
    head = brain.build('pipette_head',root,(0,0,.666),CASE)
    vis = Part()
    lens(vis,[(1,.023),(.982,.015),(.949,.011),(.83,.006),(.6,.002),(.32,0),(.06,0)],
         ['14181e','162430','111c28','0b1522','08121b','08121b','07121e'])
    vis.build('pipette_visor',head,(0,0,.851),VISOR)
    lights = Part()
    for d in (-1,1):
        lights.loft([(.812,d*.078,-.2188,.005,.005),(.815,d*.078,-.2188,.013,.009),
                     (.826,d*.078,-.2188,.016,.009),(.874,d*.078,-.2188,.016,.009),
                     (.885,d*.078,-.2188,.013,.009),(.888,d*.078,-.2188,.005,.005)],
                    'bcff62',12)
    lights.build('pipette_eyes',head,(0,-.2,.850),LED)
    contact_shade(root)
    return root


def preview():
    # Preview the round-tripped file including exported normals and vertex colours.
    names = [row[0] for row in PEOPLE] + ['pipette']
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    bpy.ops.import_scene.gltf(filepath=str(DEST))
    for segment in scene.objects:
        segment.rotation_mode = 'XYZ'
    for i, name in enumerate(names):
        obj = bpy.data.objects[name]
        obj.location.x = (i-3)*.78
        obj.rotation_euler.z = (.25, -.23, .13, -.05, .46, .15, -.3)[i]
        if '--overhead' in sys.argv:
            obj.rotation_euler.z = (.3, 1, -.38, .1, -1, 2.8, -.6)[i]
            for j, side in enumerate('LR'):
                bpy.data.objects[name+'_arm'+side].rotation_euler.x = (-.2, .36)[j]
                bpy.data.objects[name+'_forearm'+side].rotation_euler.x = (-.98, -.29)[j] if i!=6 else 0
                if name != 'pipette':
                    bpy.data.objects[name+'_leg'+side].rotation_euler.x = (.174, -.224)[j]
                    bpy.data.objects[name+'_shin'+side].rotation_euler.x = (.148, .03)[j]
    bpy.ops.mesh.primitive_plane_add(size=100)
    floor = bpy.data.materials.new('Backdrop')
    floor.diffuse_color = (.30, .34, .38, 1)
    bpy.context.object.data.materials.append(floor)
    for pos, watts, size in [((-3, -4, 5), 490, 5), ((2, 3, 4), 560, 3), ((4, -3, 3), 210, 3)]:
        bpy.ops.object.light_add(type='AREA', location=pos)
        light = bpy.context.object
        light.data.energy, light.data.size = watts, size
        light.rotation_euler = (Vector((0, 0, 1)) - light.location).to_track_quat('-Z', 'Y').to_euler()
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.35, .4, .48, 1)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 6
    scene.cycles.use_denoising = False
    scene.render.resolution_percentage = 100
    bpy.ops.object.camera_add(location=(0, -8, 3.6))
    camera = scene.camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 5.65
    scene.render.resolution_x, scene.render.resolution_y = 1650, 695
    camera.rotation_euler = (Vector((0, 0, .94))-camera.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = '/tmp/fuse-team.png'
    if '--overhead' in sys.argv:
        camera.location = (0, -7, 9.8)
        camera.rotation_euler = (Vector((0, 0, .97))-camera.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = '/tmp/fuse-team-overhead.png'
    bpy.ops.render.render(write_still=True)


def export_team():
    # Reuse the six existing portraits from the lab's own origin. Embedded
    # GLB images make GLTFLoader fetch blob URLs, blocked by the site's CSP.
    # Package geometry into a GLB and retain the exporter's relative WebP URIs.
    with TemporaryDirectory(dir=DEST.parent) as folder:
        path = Path(folder) / 'team.gltf'
        bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLTF_SEPARATE',
                                  export_animations=False, export_extras=False,
                                  export_morph=True, export_morph_normal=False,
                                  export_image_format='WEBP', export_vertex_color='ACTIVE',
                                  export_all_vertex_colors=False)
        metadata = json.loads(path.read_text())
        for image in metadata['images']:
            filename = 'portraits/' + image['name'] + '.webp'
            assert (DEST.parent / filename).is_file()
            image['uri'] = filename
        payload = (path.parent / metadata['buffers'][0].pop('uri')).read_bytes()
        manifest = json.dumps(metadata, separators=(',', ':')).encode()
        manifest += b' ' * (-len(manifest) % 4)
        payload += b'\0' * (-len(payload) % 4)
        total = 28 + len(manifest) + len(payload)
        data = pack('<4sIII4s', b'glTF', 2, total, len(manifest), b'JSON') + manifest
        data += pack('<I4s', len(payload), b'BIN\0') + payload
        (path.parent / DEST.name).write_bytes(data)
        (path.parent / DEST.name).replace(DEST)


for person_data in PEOPLE:
    person(person_data)
robot()
DEST.parent.mkdir(exist_ok=True, parents=True)
export_team()
if '--preview' in sys.argv:
    preview()
