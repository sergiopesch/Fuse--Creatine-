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
from math import sin, cos, pi, sqrt, exp
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory
from struct import pack
import json
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from garment_fit import COLLARS, collar_stand, fit_garment
from portrait_fit import fit_portrait, socket_shade

DEST = Path(__file__).resolve().parents[2] / 'assets/lab/team.glb'
scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
WHITE, SEAM, EDGE, SNOW = 'e8edf2', 'bdc8d2', '92a3ae', 'fbfdff'
SHIRT, PANT, BOOT, RUBBER = '314055', '29313c', '161c24', '4b5562'
GLOVE, ALLOY = '83b7cf', 'a7b5be'
BLACK = '15151c'
OVAL_LIMIT = 1.49  # Leave a small cap to avoid zero-area triangles at each pole.
PEOPLE = [
    # name, height scale, shoulder factor, complexion, hair, highlights, team trim
    ('mira', .947, .91, 'a86649', '171215', '352323', 'e03933'),
    ('theo', 1.033, 1.08, 'e5aa86', '47281a', '895336', 'b78b40'),
    ('ava', .974, .94, '754532', '20191a', '39282a', 'f2a429'),
    ('max', 1.01, 1.02, 'd79c72', '101015', '222328', '00a6a7'),
    ('nina', .942, .94, 'f0b794', '532318', '8f4426', '3564ce'),
    ('jules', 1.018, 1.03, 'bd805b', '36201a', '603924', '9f78d6'),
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

    def tailoring(self, profile, n, sleeve=False):
        """Offset cotton panels along bias lines near elbows and waist seams."""
        rows, shades = [], []
        for z, x, y, rx, ry in profile:
            row = []
            for i in range(n):
                a = i*2*pi/n
                sx, sy = sin(a), cos(a)
                seam = 1 if x>=0 else -1
                if sleeve:
                    # Tension on the outside, compressed folds on the inside.
                    crease = exp(-((z-1.124)/.105)**2) + .67*exp(-((z-.914)/.043)**2)
                    fold = crease*sin(116*z+1.6*sy+seam*sx*1.4)
                    ridge = .046*fold + .017*sin(6*a-17*z)+.014*cos(5*a+4*z)
                    drape = .008*crease*sin(a*2+z*14)
                    # Ambient occlusion in the axilla and compressed fabric.
                    underarm = max(0, -seam*sx)**2 * exp(-((z-1.337)/.142)**2)
                    tone = .865+.068*fold+.033*sy-.17*underarm
                else:
                    crease = exp(-((z-1.103)/.106)**2)
                    # Keep front placket and badges sitting on the fabric.
                    fold = crease*sin(86*z+3*sy+1.8*sx)*abs(sx)
                    ridge = .022*fold+.017*cos(9*a+4*z)+.011*sin(5*a-4*z)
                    drape = .009*crease*sin(3*a+z*6)
                    tone = .875+.05*fold-.22*exp(-((z-1.37)/.19)**2)*abs(sx)**4
                    # Shadow cast by each raised lapel on the cotton below.
                    fold_edge = .024 + .47 * max(0, z-1.26)
                    tone -= .14*max(0,sy)*exp(-((abs(rx*sx)-fold_edge)/.029)**2
                                                -((z-1.37)/.115)**2)
                    sx, sy = (v*abs(v)**(-.14) if v else 0 for v in (sx,sy))
                row.append(Vector((x+rx*sx*(1+ridge), y-ry*sy*(1+ridge), z+drape)))
                shades.append((tone, tone+.016, tone+.026, 1))
            rows.append(row)
        start = len(self.colors)
        self.rings(rows, WHITE)
        self.colors[start:] = shades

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
               (.862, wrist, -.1, .034, .042)], GLOVE, 14, .015)
    # Sculpt the extensor tendons into the glove so they cannot intersect
    # its surface as fingers flex. Carry the arc over the knuckle line.
    for v in hand.verts[palm_start:]:
        if side*(v.x-palm)>.01:
            tendons = cos((v.y+.16)*2*pi/.0196)
            v.x += side*.0017*tendons*exp(-((v.z-.781)/.025)**2)
            v.z += .072*(v.y+.13)*exp(-((v.z-.77)/.019)**2)
    # Thenar eminence and thumb oppose the fingers, never travel in their plane.
    hand.oval((palm-side*.011,-.14,.792),(.016,.024,.031), GLOVE,
              (-.46,.15*side,0), n=9,m=6)
    press = .35 if hold or point else grip
    tip = Vector((palm-side*(.043+.011*press), -.186+.035*press, .75+.016*press))
    if hold:
        tip = Vector((elbow+(.066 if name=='ava' else .047), -.164, .803 if name=='ava' else .78))
    root = Vector((palm, -.142, .812))
    hand.cord([root.lerp(tip,t)+Vector((-side*.002,-.009,.004))*sin(t*pi)
               for t in (0,.25,.4,.56,.64,.77,.86,.95,1)],
              [.013,.015,.014,.012,.0125,.0105,.011,.009,.004], GLOVE, 8)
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
            hand.colors[first+i] = (.53*shade,.76*shade,.86*shade,1)
    # A rolled rib in the nitrile above a few compression folds.
    hand.loft([(.832, wrist,-.109,.031,.038),(.837,wrist,-.108,.035,.04),
               (.841,wrist,-.107,.033,.042),(.845,wrist,-.106,.038,.045),
               (.849,wrist,-.104,.036,.042),(.853,wrist,-.104,.037,.042)],
              GLOVE,14,.04)


def arm(root, name, side, suffix, width, trim):
    # Keep the shoulder, elbow and wrist in the IK solver's bind pose.
    # The sleeve cap rolls in towards the clavicle as it rises, overlapping
    # the coat even when the arm swings up to receive the vial.
    sleeve = Part()
    shoulder = side*.187*width
    elbow = side*.247*width
    wrist = side*.263*width
    fit = {'mira':.912, 'ava':.952, 'nina':.868, 'max':.96, 'theo':1.06, 'jules':.989}[name]

    def cloth(part, pattern, count):
        part.tailoring([(z, side*x*width, y, w*fit, d*fit) for z,x,y,w,d in pattern],
                       count, sleeve=True)
        # Set short oblique creases into the inside of the elbow. Let the
        # outside seam run smoothly over the rounded tip of the ulna.
        for i, v in enumerate(part.verts):
            t = (v.z-1.151)*81 + side*v.x*36 + v.y*32
            roll = exp(-((v.z-1.158)/.093)**2)*max(0, -v.y/.066)
            v.y += .004*sin(t)*roll
            # The sleeve hangs from the shoulder seam. Fabric bunches up
            # over the cuff and draws into the underarm on the diagonal.
            height = exp(-((v.z-1.327)/.061)**2) + exp(-((v.z-.919)/.058)**2)
            bias = height*sin(96*v.z+36*v.x*side+14*v.y)
            v.z += .007*bias
            v.x += side*.0023*bias
            # The cutting line tucks under the deltoid. The deepest
            # part of this compressed fold faces the chest.
            x = side*v.x / width
            pinch = v.z-1.32 - .63*(x-.18) + .30*v.y
            fold = exp(-(pinch/.021)**2) - .64*exp(-((pinch-.029)/.023)**2)
            fold *= min(1, max(0, (.251-x)/.058)) * min(1, abs(v.y)/.044)
            # Cotton draws back from the bend to the biceps at an angle.
            tension = v.z - 1.204 - .51 * v.y - .56 * (x-.223)
            twist = exp(-(tension/.023)**2) - .7*exp(-((tension+.026)/.02)**2)
            twist *= min(1,max(0,(x-.170)/.085))
            v.y -= (.009*fold + .004*twist)*(1 if v.y>0 else -1)
            v.x -= side*(.003*fold + .003*twist)
            # The deltoid drops away from the neck along the outside
            # of the shoulder. Seat the sleeve under the yoke at this seam.
            slope = min(1, max(0, (v.z-1.372)/.086))
            v.z -= .010*slope*min(1, max(0, (x-.13)/.076))
            shadow = exp(-((v.z-1.368)/.085)**2-((x-.153)/.025)**2)
            occlusion = 1 - .17*roll*(1+sin(t)) + .052*bias - .15*fold - .19*shadow - .09*twist
            shade = round(part.colors[i][0]*occlusion*18)/18
            part.colors[i] = (shade, shade+.016, shade+.026,1)

    # The cuff to sleeve cap is one uninterrupted surface. In the browser
    # the centre rows rotate around a half-angle joint inside the elbow.
    cloth(sleeve, [
        (.866,.263,-.099,.037,.041), (.878,.263,-.094,.044,.048),
        (.890,.261,-.088,.047,.051), (.906,.261,-.081,.045,.050),
        (.923,.259,-.077,.050,.053), (.949,.258,-.068,.048,.051),
        (.998,.254,-.048,.051,.056), (1.036,.250,-.032,.053,.059),
        (1.067,.247,-.018,.054,.058), (1.09,.245,-.010,.055,.061),
        (1.105,.243,-.003,.053,.060), (1.12,.241,.001,.055,.063),
        (1.136,.236,.002,.056,.062), (1.153,.232,.002,.054,.061),
        (1.178,.226,.002,.055,.060), (1.207,.223,.002,.056,.064),
        (1.246,.217,.005,.058,.068), (1.275,.209,.006,.057,.069),
        (1.304,.201,.007,.056,.067), (1.345,.191,.006,.059,.069),
        (1.373,.185,.004,.061,.070), (1.399,.178,.002,.062,.071),
        (1.418,.171,.000,.063,.069), (1.435,.164,-.002,.059,.064),
        (1.449,.157,-.003,.053,.056), (1.46,.146,-.005,.043,.046),
        (1.468,.126,-.006,.026,.034)], 16)
    # Flat-felled seam. A turn under the back of the arm catches rim light.
    edge = [sleeve.verts[i*16 + (6 if side>0 else 10)] for i in range(1,26)]
    sleeve.cord(edge,.0017,SEAM,3)
    # Preserve the wrist socket. The sleeve must hit the cuff in every pose.
    fit_garment(name, width, [v for v in sleeve.verts if v.z>1.23])
    upper = node(name+'_arm'+suffix, root, (shoulder, -.01, 1.428))
    sleeve.build(name+'_sleeve'+suffix, upper, (shoulder, -.01, 1.428))
    fore = Part()
    # Rib-knit cuffs hold the fabric in, with the nitrile drawn over the hem.
    fore.loft([(.846,wrist,-.105,.034,.040),(.858,wrist,-.102,.036,.043),
               (.877,wrist,-.095,.039,.044)],SEAM,14)
    # Keep the trim clear of the gathered hem even on the largest sleeve.
    fore.loft([(.854,wrist,-.103,.037,.044), (.858,wrist,-.102,.038,.045)],trim,14)
    start = len(fore.verts)
    glove(fore, name, side, wrist, elbow, 0)
    lower = fore.build(name+'_forearm'+suffix, upper, (elbow, .0, 1.12))
    if name != 'mira' and (side>0 or name not in ('ava','jules')):
        lower.shape_key_add(name='Basis')
        for label, point in (('Curl',False),('Point',True)):
            hand = Part()
            glove(hand, name, side, wrist, elbow, 1, point)
            assert len(hand.verts) == len(fore.verts)-start
            pose = lower.shape_key_add(name=label)
            for i, vertex in enumerate(hand.verts, start):
                pose.data[i].co += vertex-fore.verts[i]


def coat(root, name, width, skin, trim):
    stand, lapel, notch, gorge, opening, rise = COLLARS[name]
    body = Part()
    shirt_tint = {'mira':'27252a', 'ava':'382e2d', 'max':'29363a',
                  'nina':'293750', 'jules':'2c2937'}.get(name, SHIRT)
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
        return (z,0,y,w*width*(1-fit*waist),depth)

    n = 24
    body.tailoring([panel(*row) for row in profile], n)
    for i,v in enumerate(body.verts):
        x,y,z = v
        cotton = body.colors[i][0]
        # Bias folds below the armpit and diagonally across the waist.
        dart = abs(x)-.47*(z-1.29)
        pull = (sin(96*dart) * exp(-((dart-.115)/.057)**2-((z-1.27)/.089)**2)
                + sin(103*z+29*x)*exp(-((z-1.106)/.099)**2))
        v.y += .0045*pull*min(1, abs(x)/.088)
        tone = 1+.059*pull-.20*exp(-((abs(x)-.154)/.028)**2-((z-1.34)/.117)**2)
        if y<0:
            # Cast shade of the lapels, placket and inset pocket rims.
            tone -= .15*exp(-((abs(x)-(.041+.36*(z-1.308)))/.021)**2-((z-1.378)/.098)**2)
            tone -= .109*exp(-((abs(x)-.101)/.044)**2-((z-1.252)/.061)**2)
        elif y>0:
            # The coat bridges two shoulder blades. Leave a shallow
            # channel at the spine and carry the cloth diagonally down
            # from each armhole towards the lower ribs.
            u = abs(x)/width
            scapula = exp(-((u-.094)/.047)**2-((z-1.356)/.094)**2)
            channel = exp(-(u/.037)**2-((z-1.33)/.179)**2)
            tension = z-1.28-.9*(u-.109)
            wrinkle = (exp(-(tension/.022)**2)-.78*exp(-((tension-.036)/.03)**2))
            wrinkle *= exp(-((u-.115)/.047)**2)
            collar = exp(-((z-1.472+.42*u)/.019)**2-(u/.088)**4)
            v.y += min(1,y/.059)*(.011*scapula-.006*channel-.007*wrinkle-.003*collar)
            tone += .036*scapula-.066*channel-.105*wrinkle-.21*collar
        shade = round(cotton*tone*24)/24
        body.colors[i] = (shade,shade+.016,shade+.026,1)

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

    hem = [row[0] for row in profile if row[0]<1.29]
    strip([[surface(x,z,h) for x,h in [(-.016,.002),(.011,.004),(.014,.005),(.016,.001)]]
           for z in hem], (WHITE,WHITE,SEAM,EDGE))
    # End the centre seam under a curved back yoke. A turned hem
    # follows the actual fitted cotton instead of floating over it.
    back_seam = [z for z, *_ in profile if z<1.363] + [1.354]
    strip([[surface(x,z,.002,True) for x in (-.0015,.0015)] for z in back_seam],
          (EDGE,WHITE),True)
    yoke = [(u,1.363+.001*rise*(u/.158)**2) for u in
            (-.158,-.148,-.135,-.115,-.09,-.063,-.032,0,.032,.063,.09,.115,.135,.148,.158)]
    shadow = len(body.verts)
    strip([[surface(u,z+dz,h,True) for u,z in yoke] for dz,h in
           [(-.002,.003),(.000,.005),(.006,.003)]],WHITE,True)
    body.colors[shadow:shadow+len(yoke)] = [color(EDGE)]*len(yoke)
    # A small folded station tab caught in the back seam. The same colour
    # on the chest patch identifies a researcher from either side.
    strip([[surface(u,1.363+dz,h,True) for u in (-.016,0,.016)]
           for dz,h in [(-.011,.003),(-.009,.005),(.001,.004)]],trim,True)
    for z in (.89,.998,1.115,1.198):
        body.cord([surface(.002,z,h) for h in (.003,.006,.008)],
                  [.005,.0055,.004],ALLOY,6)

    # The throat passes behind the jaw while the splenius muscles fan
    # outward to the mastoid, just below each ear. Continue the nape
    # *inside* the occiput so head turns never expose a flat end cap.
    neck_start = len(body.verts)
    body.loft([(1.420,0,-.010,.075*width,.072), (1.469,0,-.006,.058*width,.060),
               (1.485,0,-.005,.055*width,.057), (1.496,0,-.005,.052*width,.055),
               (1.505,0,-.005,.051*width,.054), (1.515,0,-.005,.050*width,.053),
               (1.525,0,-.006,.050*width,.053), (1.535,0,-.007,.050*width,.053),
               (1.545,0,-.008,.051*width,.054), (1.557,0,-.009,.052*width,.056),
               (1.568,0,-.011,.053*width,.057), (1.583,0,-.015,.052*width,.055),
               (1.602,0,-.019,.043*width,.045), (1.618,0,-.020,.026*width,.030)],
               skin, 24)
    neck_end = len(body.verts)
    photo = bpy.data.images.load(str(DEST.parent/'portraits'/(name+'.webp')),check_existing=True)
    pixels = photo.pixels[:]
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
        # Roll into the mastoid behind the jaw, keeping the centre of
        # the throat narrower than the sternocleidomastoid on each side.
        flank = max(0,1-abs(y+.013)/.043)
        v.x *= 1 + flank*(.092*exp(-((z-1.578)/.028)**2)-.051*exp(-((z-1.532)/.030)**2))
        height = min(1,max(0,(1.527-z)/.058))
        px = round(cx+span*x/(.059*width))
        py = round(top+4+height*span-6*abs(x)/.059)
        samples = [(412*(411-py+dy)+px+dx)*4 for dx,dy in ((2,-2),(-2,-2),(0,0),(2,2),(-2,2))]
        rgb = [sum(pixels[j+k] for j in samples)/len(samples) for k in range(3)]
        shade = .885 + .10*front + .017*muscle - .035*rear*exp(-(x/.009)**2)
        shade += front*(.085*tendon-.20*exp(-((z-1.534)/.022)**2))
        shade -= .18*exp(-((z-1.496-.011*rear+.024*front)/.010)**2)
        # Soft occlusion from the mandible and the hair above the nape.
        shade -= (.13+.092*rear)*min(1,max(0,(z-1.531)/.04))
        body.colors[i] = tuple(min(1, (c+(f-c)*front)*shade) for c,f in zip(complexion,rgb))+(1,)

    # Standing shirt collar rolled inside a white, softly pressed lapel.
    shirt = len(body.verts)
    rib = 20
    body.loft([(1.469,0,-.005,.081*width,.084), (1.489,0,-.005,.073*width,.076),
               (1.491,0,-.005,.072*width,.075), (1.493,0,-.005,.071*width,.074),
               (1.495,0,-.006,.069*width,.072), (1.500,0,-.006,.058*width,.061)],shirt_tint,rib)
    # A knitted stripe sits in the collar ribbing. The shared vertices
    # soften its edges and let it flex with the neck during a turn.
    body.colors[shirt+2*rib:shirt+4*rib] = [color(trim)]*(2*rib)
    # Tuck the shirt under the stand at the back. The tighter radius
    # prevents the dark lower layer breaking through a raised collar.
    for v in body.verts[shirt:]:
        rear = min(1,max(0,(v.y+.031)/.047))
        v.y -= rear * .015
        v.x *= 1-.117*rear
    # Draft the gorge, break and leading edge in mm. Cut the undershirt
    # from this same opening with 4 mm of overlap behind the lapel roll.
    pattern = [(1247,2,6),(1290,.31*opening,.45*lapel),
               (1323,.54*opening,.73*lapel),(1363,.78*opening,.92*lapel),
               (gorge-11,opening-1,lapel),(gorge,opening,lapel-notch),
               (gorge+8,opening+1,lapel-6),(1438,opening+3,46),(1456,opening*.6+25,35),
               (1471,54,24),(1483,55,16),(1496,57,5)]
    # Recess the quarter-zip between two strips of tape. Sample at each
    # cloth break so the fastener never vanishes inside a fold.
    strip([[surface(.001*x,.001*z,.001*h) for x,h in
            ((-w-4,5),(-w*.55,6),(-4,7),(0,5),(4,7),(w*.55,6),(w+4,5))]
           for z,w,_ in pattern[1:]], (shirt_tint,shirt_tint,shirt_tint,'12131b',
                                        shirt_tint,shirt_tint,shirt_tint))
    strip([[surface(x,z,.005) for x in (-w,0,w)]
           for z,w in ((1.247,.006),(1.290,.001*(.31*opening+4)))],shirt_tint)
    pull = .001*(gorge+19)
    track = [.001*z for z,_,_ in pattern if z*.001<pull] + [pull]
    strip([[surface(x,z,.008) for x in (-.0015,.0015)] for z in track], '646977')
    body.cord([surface(x,pull+z,h) for x,z,h in
               ((.002,-.016,.013),(.002,-.013,.013),(0,-.004,.011),(0,0,.009))],
              [.002,.003,.0018,.003],ALLOY,5)

    # One continuous stand, with a rolled rim and a turned inner facing.
    # Following Humanoit, the thickness is part of the cut. No separate
    # piping mesh can float off the edge as the character turns their neck.
    half = list(collar_stand(width, stand))
    collar = half + [[(-x,y,z) for x,y,z in row] for row in half[-2::-1]]
    strip(collar,(EDGE,WHITE,SNOW,WHITE,SNOW,SEAM),True)
    for side in (-1,1):
        def front(x,z,h):
            return surface(side*x,z,h)
        # Turn both edges under the facing and press a small crease along
        # the inside of the fold. Taper the roll at the join to the placket.
        edges = []
        for z,w,span in pattern:
            roll = min(1,span/40)
            edges.append([front(.001*(w+span*t),.001*z,.001*h)
                          for t,h in ((.04,3),(0,7+4*roll),(.06,8+6*roll),
                                      (.28,8+7*roll),(.9,7),(.94,6),(.98,7),(1,6),(1,1))])
        strip(edges,(EDGE,WHITE,SNOW,WHITE,SNOW,SEAM,SNOW,SEAM,EDGE), side<0)

        # From nape to underarm, follow the grain over each shoulder
        # blade. These short darts anchor the shoulder panel to the yoke.
        strip([[surface(side*(x+dx),z,h,True) for dx,h in
                ((-.002,.003),(0,.004),(.003,.003))]
               for x,z in ((.148,1.367+.001*rise*(.148/.158)**2),(.138,1.419),
                           (.119,1.441),(.096,1.46),(.067,1.481))],
              (WHITE,SEAM,WHITE), side>0)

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

    # The slanted FUSE wordmark is stitched into a dark woven chest patch.
    def embroidery(u1,u2,v1,v2):
        strip([[surface(x+.29*(z-1.271),z,.009) for x in (u1,u2)]
               for z in (v1,v2)], SNOW)
    strip([[surface(x,z,.005) for x in (.06,.075,.09,.108,.127,.14)]
           for z in (1.254,1.266,1.294)], '20232b')
    strip([[surface(x,z,.008) for x in (.06,.075,.09,.108,.127,.14)]
           for z in (1.254,1.259)],trim)
    for left in (.067,.116):
        embroidery(left,left+.004,1.267,1.285)
        embroidery(left,left+.014,1.281,1.285)
        embroidery(left,left+.013,1.274,1.278)
    embroidery(.116,.130,1.267,1.271)
    embroidery(.083,.087,1.267,1.285)
    embroidery(.093,.097,1.267,1.285)
    embroidery(.087,.093,1.267,1.271)
    embroidery(.099,.114,1.281,1.285)
    embroidery(.099,.103,1.277,1.281)
    embroidery(.099,.114,1.274,1.278)
    embroidery(.110,.114,1.271,1.275)
    embroidery(.099,.114,1.267,1.271)

    # Carry the dip of the neckline through all layers of fabric together.
    for i, v in enumerate(body.verts):
        if v.z>1.396 and v.y<0 and not neck_start<=i<neck_end:
            v.z -= .296*(v.z-1.396)*min(1,-v.y/.061)*exp(-((v.x/.066)**2))
    fit_garment(name, width, body.verts)
    body.build(name+'_coat', root, (0, 0, 0))


# Rectangles on our own portraits. Each pair of edges follows the direction
# of the hair, so the highlights run down the length of each curved ribbon.
# Two swatches per person give a dark root layer and a sunlit outer layer.
HAIR_UV = {
    'mira': (((164,60),(205,57),(200,25),(244,23)),
             ((267,77),(305,112),(219,21),(265,26))),
    'theo': (((150,50),(166,46),(175,26),(199,29)),
             ((163,45),(170,40),(183,10),(203,16))),
    'ava': (((153,62),(234,52),(164,12),(268,6)),
            ((290,118),(337,120),(237,11),(293,15))),
    'max': (((106,78),(113,71),(126,44),(157,23)),
            ((296,76),(311,60),(238,9),(275,16))),
    'nina': (((327,261),(354,236),(308,111),(321,119)),
             ((118,119),(136,103),(175,37),(191,31))),
    'jules': (((126,81),(154,60),(151,23),(212,18)),
              ((121,78),(143,85),(150,32),(179,25)))
}


# Nine landmarks from the left temple to the right. The second pair is a
# point higher in the hair. Keep portrait detail across the full forehead.
HAIRLINE = {
    'mira': [(137,156,117,130),(144,116,139,90),(155,90,149,65),
             (185,74,176,32),(219,63,207,12),(251,68,243,20),
             (278,89,281,48),(303,119,304,73),(315,156,325,117)],
    'theo': [(121,137,114,109),(124,94,122,83),(135,67,141,61),
             (164,47,149,33),(194,38,180,10),(228,37,214,6),
             (268,43,253,12),(297,74,292,46),(313,125,311,84)],
    'ava': [(130,143,104,100),(137,107,117,62),(157,82,153,36),
            (182,65,175,13),(217,60,211,12),(253,70,251,16),
            (276,86,285,35),(296,116,312,74),(304,156,330,116)],
    'max': [(109,126,102,85),(117,84,117,57),(138,56,134,35),
            (165,39,158,22),(195,27,184,8),(231,22,216,4),
            (259,43,255,7),(288,73,284,25),(311,116,312,76)],
    'nina': [(91,162,74,125),(110,125,99,102),(151,87,121,70),
             (177,55,164,33),(207,40,185,6),(249,31,222,6),
             (285,41,265,9),(306,74,302,41),(313,122,331,84)],
    'jules': [(119,141,93,116),(130,111,103,83),(141,81,118,65),
              (168,67,155,31),(210,52,177,9),(247,42,223,7),
              (273,49,265,18),(301,75,301,35),(312,126,331,85)],
}


def hairstyle(skull, name):
    """Continuous undercoat and overlapping, tapered cards in one draw."""
    rng = Random(name)
    surface, uv = Part(), []
    puff, tied = name=='ava', name in ('ava','mira')
    wave, long = name=='jules', name=='nina'
    # Part angle, sweep, lift, fringe and texture frequency.
    part, sweep, volume, fringe, freq = {
        'mira': (.08,-.16,.009,.047,0),
        'ava': (-.24,.18,.013,.049,12),
        'theo': (.35,.27,.008,.008,4),
        'max': (-.20,.26,.009,.024,0),
        'nina': (.30,.26,.012,.087,5),
        'jules': (.37,.15,.014,.092,10),
    }[name]

    def swatch(u, v, lit=0):
        a,b,c,d = HAIR_UV[name][lit]
        x,y = ((1-v)*(a[k]*(1-u)+b[k]*u)+v*(c[k]*(1-u)+d[k]*u) for k in (0,1))
        return (x/412, 1-y/412)

    def root_map(a, t):
        p = max(0,min(8,(a+1.10)/.275))
        k = min(7,int(p))
        v = min(1,t/.48)
        x,y,c,d = (i+(j-i)*(p-k) for i,j in zip(HAIRLINE[name][k],HAIRLINE[name][k+1]))
        # Place the very first few millimetres of hair at the skin/hair
        # transition itself. This keeps the baby hairs in the portrait.
        feather = max(0,1-t/.12)
        x += (205-x)*.10*feather
        y += 14*feather
        return ((x+(c-x)*v)/412, 1-(y+(d-y)*v)/412)

    # Anchor the hairline to the individual head. The angular profile
    # defines the cut. Raycasting the actual skull keeps the roots flush
    # at the forehead even as the six foreheads curve away differently.
    from mathutils.bvhtree import BVHTree
    pivot = Vector(skull['pivot'])
    cranium = Vector((0,-.007,1.65))
    hull = BVHTree.FromPolygons([v.co+pivot for v in skull.data.vertices],
                                [p.vertices[:] for p in skull.data.polygons])

    # Inclination in radians, measured down from the vertex of the skull.
    # Clear the upper ear, then vary the cut across the mastoid and nape.
    # The close crops follow the skull further up than the two updos.
    nape, temple, taper, pull, taper_volume = {
        'theo':  (2.51, 1.85, .59, 0, .20),
        'max':   (2.45, 1.76, .56, 0, .14),
        'jules': (2.60, 1.82, .28, 0, .76),
        'nina':  (2.47, 1.75, .31, 0, .46),
        'mira':  (2.48, 1.78, .45, .82, .32),
        'ava':   (2.42, 1.85, .43, .67, .43),
    }[name]

    # Width, depth and height follow the neck into the occiput. The
    # cranium alone turns under the jaw above the real hairline.
    _,_,neck,skin,*_ = next(row for row in PEOPLE if row[0]==name)
    line = [(1.70,.081,.006,1.636),(1.89,.078,.016,1.605),
            (2.13,.064,.019,1.590),(2.40,.049,.030,1.576),
            (2.72,.031,.042,1.564),(pi,.0,.047,1.565)]

    def scalp(a, t, offset=0):
        front = max(0,cos(a))
        rear = max(0,-cos(a))
        angle = abs((a+pi)%(2*pi)-pi)
        edge = interpolate(angle,[(0,.94),(.42,.97),(.78,1.074),(.98,1.28),
                                  (1.10,1.52),(1.20,temple-.11),(1.32,1.64),
                                  (1.51,1.59),(1.71,1.70),(1.88,1.91),
                                  (2.23,nape-.24),(2.68,nape),(pi,nape-.035)])
        fall = sin(a)-sin(part)
        ridge = exp(-(fall/.16)**2)*front
        edge += fringe*front-.038*ridge+.017*sin(10*a+.7)+.012*cos(13*a+part)
        if tied:
            edge += .068*front*exp(-(a%(2*pi)-.68)**2/.09)
        if name=='theo':
            edge -= .050*front*exp(-((abs(fall)-.67)/.23)**2)
        edge += rear*(.029*cos(17*a+freq)+.016*sin(25*a+part))
        if long or wave:
            edge += .14*front*exp(-((fall+.76)/.47)**2)
        if name=='max':
            edge += .29*front*exp(-((fall-.97)/.32)**2)
        b = (1-t)*edge + t*.035
        a += (sweep-.4*fall)*sin(pi*t)*(.22+.43*front)
        turn = (.051*sin(5*a+7*t)+.035*cos(11*a-9*t))*sin(t*pi)
        a += turn*(.28 if tied else .53)
        curl = .35*sin(12*a+freq*t)+.21*cos(7*a-1.6*freq*t)+.12*cos(21*a-9*t)
        w = .14 if not freq else .24 if name=='theo' else .42
        # Collapse the ridges into a smooth crown as meridians meet.
        crown = min(1, max(0,(1-t)*3.1))
        d = volume*(1-.67*max(0,1-t)**7) + crown*(
            volume*(w*curl-.32*ridge)+.0012*sin(a*15-t*8))
        bulk = .006*front*exp(-((fall+.6)/.88)**2)*sin(pi*t)
        if tied:
            bulk *= .36
        # Taper up the side of the head before lofting over the parietal
        # ridge. A sudden change in root clearance here made a sharp ledge.
        side_fit = sin(a)**2 * exp(-((t-.18)/.29)**2)
        width = .098 + d + .004*sin(a)**2 - (.008 if wave else .011)*side_fit
        depth = .108 + d + .016*front + bulk
        height = .127 + d + bulk
        if name=='theo':
            width += .002
            height += .003
            width += .009*front*exp(-((t-.49)/.31)**2)
            height += .004*front*crown*exp(-((fall+.42)/.91)**2)
        if name=='max':
            height += .010*front*crown*exp(-((fall-.72)/.53)**2)
        if wave:
            dimple = .005*cos(10*a+freq*t)*sin(t*pi)
            width += dimple+.011
            height += dimple+.009
        # Tilt the meridians towards the actual gathering point so the
        # comb flows backwards over the crown and up into the band.
        tilt = pull*t*(.62+.38*t)
        y,z = -sin(b)*cos(a), cos(b)
        v = Vector((width*sin(b)*sin(a), depth*(y*cos(tilt)+z*sin(tilt)),
                    height*(z*cos(tilt)-y*sin(tilt))+.002*front*sin(t*pi)))
        direction = v.normalized()
        _, _, _, dist = hull.ray_cast(cranium,direction)
        if dist is not None:
            # Taper against the occiput. Keep flyaway ends close to
            # the roots, especially behind the ears.
            span = max(.002, v.length-dist)
            rear_fit = max(0,min(1,(angle-1.63)*2.3))
            reach = min(1,max(0,t/(.20+rear_fit*(taper-.20))))
            reach = reach*reach*(3-2*reach)
            clip = rear_fit*(1-taper_volume)*(1-min(1,max(0,t/.38))**2)
            v = direction*(dist+.0017+span*reach*(1-clip))
            if rear_fit and t<.38 and not long:
                x,y,z = (interpolate(angle, [(q[0],q[i]) for q in line]) for i in (1,2,3))
                x *= 1 if sin(a)>0 else -1
                x *= 1+(neck-1)*.67
                z += .0032*sin(a*7+part)+.0012*sin(a*24)+.08*(2.46-nape)
                z += (.011 if tied else .008)*(1-rear)
                if name=='theo':
                    z += .006*rear
                if tied:
                    z += .004+.004*rear
                    x *= .96
                if wave:
                    z -= .004*cos(4*a+1)
                if name=='max':
                    z += .006*rear-.002
                # Extend the short fibres down the nape. The upper edge
                # rolls back over the mastoid before it clears the ear.
                base = Vector((x,y,z))-cranium
                goal = Vector((x*1.28,y*1.74+.008,1.626 if tied else 1.656))-cranium
                u = t/.38
                arc = base.lerp(goal,u)
                arc.y += (.006 if tied else .005)*sin(pi*u)
                v = v.lerp(arc,rear_fit*(1-u*u*(3-2*u)))
            if rear_fit and not long:
                # Tether short locks to a continuous arc between the
                # nape and the widest point of the head in profile.
                y_max = .051+.57*max(0,v.z+.095)-4.6*v.x*v.x
                v.y -= rear_fit*max(0,v.y-y_max)
            if t>0:
                # The last few millimetres of curvature around the crown
                # and between the ears can cut a coarse chord into skin.
                ray = v.normalized()
                _,_,_,depth = hull.ray_cast(cranium,ray)
                clearance = .0008+min(.0045,t*.025)
                if depth is not None and v.length<depth+clearance:
                    v = ray*(depth+clearance)
            offset *= .55+.45*reach
        return cranium+v+direction*offset

    # Store a mirrored cross-lock coordinate in the blue tint. At load
    # time lab-hair.js recovers the growth direction from these edges.
    # This avoids a second UV set and a separate flow texture per person.
    comb = []
    def comb_rows(count, columns):
        for _ in range(count):
            for i in range(columns):
                comb.append(abs((i%4)-2)*.5)

    def patch(rows, tint):
        # Open ribbons share normals across their length. Running the strip
        # in a single plane avoids the black facets of cylindrical bundles.
        n = len(rows[0])
        for j,row in enumerate(rows):
            start = len(surface.verts)
            surface.verts.extend(row)
            surface.colors.extend([color(tint)]*n)
            if j:
                for i in range(start,start+n-1):
                    surface.faces.append((i-n,i+1-n,i+1,i))

    # Humanoit (MIT) locks/frames.js and root-pigment.js, adapted for
    # Blender. Transport the width axis by the shortest arc and blend
    # optical density by rest length in metres.
    # Bake the attributes once, without adding bones or runtime textures.
    def card(points, width, lit=0, base=.09, center=None, root_at_end=True, taper_nape=False):
        u = rng.uniform(.2,.8)
        half = min(.17,width*18)
        end = rng.uniform(.65,1)
        rows, arc = [], [0.]
        chords = []
        for p,q in zip(points,points[1:]):
            chord = q-p
            arc.append(arc[-1]+chord.length)
            chords.append(chord.normalized())
        assert arc[-1]>0, f"Empty hair guide on {name}"
        for j,p in enumerate(points):
            # Bisect unit chords so unequal knot spacing doesn't pull a
            # corner over. A per-point cross product can flip at a bend.
            outgoing = chords[min(j,len(chords)-1)]
            axis = (chords[max(0,j-1)]+outgoing).normalized()
            if not axis.length_squared:
                axis = outgoing
            if j==0:
                radial = p-(center or cranium)
                if center is None:
                    radial.z = max(-.032,radial.z)
                across = axis.cross(radial).normalized()
                if not across.length_squared:
                    across = axis.orthogonal().normalized()
            else:
                d = 1+previous.dot(axis)
                if d>1e-6:
                    across -= (previous+axis)*(across.dot(axis)/d)
                across = (across-axis*across.dot(axis)).normalized()
            assert across.length_squared>.99, f"Degenerate hair frame on {name}"
            previous = axis
            t = arc[j]/arc[-1]
            strip = across*(width*(base+(1-base)*sin(pi*t)**.72))
            rows.append([p-strip,p+strip])
            uv.extend(swatch(u+x*half,t*end,lit) for x in (-1,1))
        index = len(surface.verts)
        patch(rows, 'f5f3f1')
        # Offset the growth band per guide. Quantize the feather to keep
        # repeated colour values across the two edges of each card.
        start = .013*(.845+.32*((index*.618034)%1))
        for j,x in enumerate(arc):
            dist = arc[-1]-x if root_at_end else x
            v = max(0,min(1,(dist-start)/.036))
            t = round(4*v*v*(3-2*v))/4
            # Apply geometric interpolation in linear light. Both
            # endpoints use the power-law segment of the sRGB curve.
            density = (.65+.055)**(1-t)*(.98+.055)**t-.055
            tint = (density,.98*density,1,1)
            if taper_nape:
                tint = (tone*(.39+.61*j/(len(arc)-1)),tone,1,1)
            surface.colors[index+2*j:index+2*j+2] = [tint]*2
        side = min(.49,width*47)
        comb.extend([.5-side,.5+side]*len(rows))

    n = 52
    front_uv = {}
    rows = []
    for t in (0,.023,.06,.108,.20,.28,.36,.45,.57,.73,.86,.96,1):
        row = []
        for i in range(n):
            a = 2*pi*i/n
            if t <= .57 and abs((a+pi)%(2*pi)-pi) < 1.10:
                front_uv[len(uv)] = root_map((a+pi)%(2*pi)-pi,t)
            row.append(scalp(a,t,-.007 if t==0 else 0))
            uv.append(swatch(.5+.49*sin(5*a+.25),t))
        rows.append(row)
    surface.rings(rows,'f7f5ef')
    comb_rows(len(rows),n)
    # The jaw and the neck are the underside of this volume. Never
    # triangulate a flat cap across the temples or behind an ear.
    surface.faces.pop(-2)
    # Reduce the amber key baked into the portraits at the left temple.
    # The room lights will pick it up again as the subject turns.
    for i in front_uv:
        a = (i%n)*2*pi/n
        spill = exp(-((sin(a)+.65)/.55)**2)
        if long:
            spill = .6+.4*spill
        r = 1-.46*spill
        # Continue the same coverage field over the forehead. Vary
        # the depth of the short roots along the hairline, keeping
        # their tips opaque for the depth pass.
        row = i//n
        if row<=2:
            r *= (.25,.53,.87)[row] + .09*sin(13*a+freq)
        surface.colors[i] = (r,1-.34*spill,1-.18*spill,1)
    # On the cropped styles, extend the stubble higher towards the
    # occiput. Red tracks coverage, green carries the skin value.
    tone = .68+.31*int(skin[:2],16)/255
    for j in range(7):
        for i in range(n):
            a = i*2*pi/n
            coverage = max(0,min(1,(-cos(a)+.23)*3.9))
            if coverage:
                depth = (5.1 if name in ('max','theo') else 3.5) + .32*sin(9*a)
                amount = max(0,1-(j/depth)**.91)
                # Corrugation along the edge prevents a uniform fade.
                amount *= .94+.048*cos(14*a+freq)
                r = tone*(1-.9*coverage*amount)
                surface.colors[j*n+i] = (r,tone,.9,1)
    # Project onto the nearest segment for a continuous, soft contact
    # shadow between roots, even on the sparsely sampled forehead.
    root = [v-pivot for v in rows[1]]
    segments = [(root[i-1], v-root[i-1]) for i,v in enumerate(root)]
    colors = skull.data.color_attributes['Palette'].data
    for i,v in enumerate(skull.data.vertices):
        if v.co.z < -.002:
            continue
        d2 = .0016
        for pt,axis in segments:
            delta = v.co-pt
            u = min(1,max(0,delta.dot(axis)/axis.length_squared))
            d2 = min(d2,(delta-u*axis).length_squared)
        scale = 1-.58*exp(-d2/.00038)
        r,g,b,a = colors[i].color
        colors[i].color = (r*scale,g*scale,b*scale,a)

    # Offset the ends below the scalp so neighbouring cards emerge at
    # different heights. Give the individual hairs a longer free tip.
    for k in range(24):
        a = k*2*pi/24 + rng.uniform(-.063,.063)
        length = rng.uniform(.46,.91)
        width = rng.uniform(.0023,.0052)
        pts = []
        for i in range(9):
            t = i/8
            drift = (.074*sin(t*6+.93*k)+.079*t)*sin(pi*t)
            h = .0017*sin(t*pi)-.005*(2*t-1)**6
            if cos(a)<-.19:
                h -= .0039*sin(t*pi)**2*(1 if k%3 else .64)
            if wave:
                h -= .0024*sin(t*pi)
            q = t*length
            if cos(a)<-.23 and not long:
                q += (.22 if tied or wave else .245)*(1-t)
            pts.append(scalp(a+drift,q,h))
        card(pts,width*(.57 if cos(a)>.51 else 1),lit=(k%3==0))

    # Nape wisps soften the outline behind the ears. Their taper is
    # geometric, so they write depth like the rest of the undercoat.
    if not long:
        wisps = 26 if name in ('max','theo') else 22
        for j in range(wisps):
            a = 1.82+(2*pi-3.64)*(j+rng.random())/wisps
            drift = rng.uniform(-.12,.12)+.12*sin(5*a+part)-.090*sin(a)
            low = rng.uniform(-.018,.047)
            pts = []
            for u in (0,.28,.68,1):
                q = low+(.177-low)*u
                h = -.001 if u==0 else .0022*sin(pi*u)
                pts.append(scalp(a+drift*(1-u),q,h))
            card(pts,rng.uniform(.00027,.00068),base=.03,taper_nape=True)
    bun_ranges = []
    if tied:
        # Gather the swept hair behind the occiput. The chignon sits low
        # enough to expose Mira's crown. Ava's curls lift clear of the band.
        bun_start = len(surface.verts)
        center = Vector((-.007,.073,1.775) if puff else (.004,.106,1.735))
        radii = Vector((.092,.078,.078) if puff else (.060,.049,.048))
        def coil(a, b, r):
            # The pinched centre of the chignon exposes its winding.
            # Tighter coils push unevenly against the puff silhouette.
            a += (.2 if puff else .53)*sin(1.37*b)
            size = 1+cos(b)*(.049*sin(8*a+b*4)+.038*sin(7*b-5*a)+.022*sin(9*b+13*a))
            if puff:
                size += (.048*sin(3*a+2*b)+.024*cos(10*a+5*b))*cos(b)
            else:
                size -= .39*max(0,-cos(a)*cos(b))**16
            return center+r*size*radii*Vector((sin(a)*cos(b),-cos(a)*cos(b),sin(b)))
        rows = []
        for j in range(10):
            b = (j/9-.5)*2.95
            row = []
            for i in range(28):
                a = 2*pi*i/28
                row.append(coil(a,b,1))
                uv.append(swatch(.5+.47*sin(4*a+b),.04+.101*j))
            rows.append(row)
        surface.rings(rows,'ece9e4')
        comb_rows(len(rows),28)
        for j in range(29 if puff else 18):
            a = j*2.4
            pts = []
            for k in range(10):
                t = k/9
                if puff:
                    b = (j/29-.5)*2.66+.19*cos(t*9)
                    theta = a+.20*sin(t*9)
                    r = .93+.094*sin(pi*t)+.020*sin(t*7+a)
                else:
                    b = (t-.5)*3.1
                    theta = a+t*1.77
                    r = .94+.096*sin(pi*t)
                pts.append(coil(theta,b,r))
            card(pts,.00185 if puff else .005,lit=j%2,center=center)
        bun_ranges.append(range(bun_start,len(surface.verts)))
    else:
        # Overlapping waves around the part. Make the free edge of the
        # fringe irregular with shorter locks breaking up the silhouette.
        for j in range(14):
            a = -1.21+2.42*(j+rng.random())/14
            drift = (part-a)*(.72 if not wave else .35)
            drop = rng.uniform(-.065,.014) if wave else rng.uniform(-.031,.047)
            pts = []
            for i in range(9):
                t = i/8
                k = drift*t+.055*sin(6*t+.63*j)
                if wave:
                    k += .091*sin(8*t+j*.62)
                h = (.002 if wave else .004)*sin(t*pi)-.005*(2*t-1)**6
                pts.append(scalp(a+k,drop+t*.58,h))
            card(pts,.0028 if wave else .003,lit=(j%3==0 and not long))
        # Long side-swept forelocks, curled up from the part and turned
        # out towards the temple. Let adjacent wisps separate at the tip.
        side = 1 if name=='max' else -1
        for j in range(9 if name=='max' else 6):
            end = side*rng.uniform(.63,1.14)
            pts = []
            for k in range(9):
                t = k/8
                a = end+(part-end)*t+.036*sin(6*t+j)
                lift = .009 if name=='theo' else .006 if not wave else .007
                q = -.037+.015*j+.156*t+.096*t*t
                h = lift*sin(t*pi)-.006*(2*t-1)**4
                if name=='max':
                    q -= .206*(1-t)**2
                    a += .12*(1-t)
                    h += .004*(1-t)
                elif name=='theo':
                    q += .046*sin(6*t-.62)
                elif wave or long:
                    q -= .072*cos(5*t-.84)
                pts.append(scalp(a,q,h))
            card(pts,.005 if j%3 else .0014,lit=j%2)
    if long:
        # A layered bob forms the silhouette. Its left half sweeps out
        # from the temple and both sides turn under just below the jaw.
        def bob(a, t):
            slope = .123*sin(8*t+3*a)-.16*(1-t)**4-.075*sin(pi*t)
            theta = a+slope
            end = 1.525+.006*sin(7*a)+.005*cos(3*a)+.019*abs(sin(a))**5
            z = 1.788+(end-1.788)*t
            r = 1-.66*(1-t)**5-.118*t**7+.049*sin(t*10+3*a)
            return Vector((.126*sin(theta)*r,-.006-.143*cos(theta)*r,z))
        rows = []
        for i in range(13):
            t = i/12
            row = []
            for j in range(22):
                a = .95+(21-j)*(2*pi-1.90)/21
                row.append(bob(a,t))
                uv.append(swatch(.5+.48*sin(5*a),1-t))
            rows.append(row)
        patch(rows,'ffffff')
        comb_rows(len(rows),22)
        for i in range(27):
            a = .95+i*(2*pi-1.9)/26
            pts = []
            for j in range(12):
                t = j/11
                p = bob(a+.038*sin(9*t+i),t)
                p.z -= t**7*(.003+.007*sin(i*3.4))
                p += Vector((sin(a),-cos(a),0))*.006*sin(t*pi)
                pts.append(p)
            card(pts,.0085 if i>1 else .004,base=.035,root_at_end=False)
    for d in (-1,1):
        for k in range(5):
            a = .115+k*.26+rng.uniform(-.054,.054)
            length = rng.uniform(.22,.39)
            pts = []
            for i in range(7):
                t = i/6
                q = -.022+length*t
                angle = d*(a-.3*t+.053*sin(t*5+k))
                if k>=4:
                    angle = d*(1.17-.074*t)
                    q += .043
                pts.append(scalp(angle,q,.001+.002*sin(7*t+k)))
            card(pts,.0008,lit=k%2)
    # Fine hairs break the hard contour around the hairline, emerging
    # just under the skin and flattening against the undercoat.
    strands = 19 if tied else 14
    fuzz = Random(name+'line')
    for j in range(strands):
        a = -1.1+2.2*(j+fuzz.random())/strands
        tilt = -.055 if a>part else .055
        drift = fuzz.uniform(-.078,.078)+1.3*tilt
        start_q = fuzz.uniform(-.036,-.007)
        pts = []
        for u in (0,.22,.47,.74,1):
            h = -.002*(1-u)**3+.0012*sin(u*pi)
            pts.append(scalp(a+drift*u,start_q+.16*u,h))
        card(pts,fuzz.uniform(.00021,.00044),base=.04)
    # Fine temple wisps change direction at the helix. The boundary
    # recedes further above the ears on short sides than on an updo.
    if not long:
        for side in (-1,1):
            for j in range(6):
                a = side*(1.084+.037*j)
                pts = []
                for i in range(6):
                    t = i/5
                    q = -.029+.25*t+.028*sin(1.77*j)
                    pts.append(scalp(a+side*t*.154,q,.0025*sin(pi*t)-.00075))
                card(pts,.0015 if j%2 else .00068)
    if puff or wave:
        # Coil wisps over the larger wavy clusters, especially near the
        # silhouette where the curls float clear of the undercoat.
        coil_start = len(surface.verts)
        for j in range(19):
            a = (j/19-.5)*pi*(2 if puff else .76)
            path = []
            for i in range(11):
                u = i/10
                q = u*9 + 3*j
                if puff:
                    path.append(coil(a+.16*sin(q),.24+.84*u+.16*cos(q),.93+.113*sin(u*pi)))
                else:
                    path.append(scalp(a+.115*sin(q),.13+.26*u+.10*cos(q),.0019*sin(u*pi)-.004*(2*u-1)**4))
            card(path,.00105 if puff else .002,lit=True,center=center if puff else None)
        if puff:
            bun_ranges.append(range(coil_start,len(surface.verts)))
    assert len(comb)==len(surface.verts)
    for i,u in enumerate(comb):
        r,g,_,a = surface.colors[i]
        surface.colors[i] = (r,g,.72+.28*u,a)
    mat = skull.data.materials[0].copy()
    mat.name = name+' hair'
    mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .91
    obj = surface.build(name+'_locks',skull,(0,-.02,1.528),mat)
    normals = []
    # Blend each strand normal towards its host volume. This keeps the
    # room lights travelling across a whole lock as the head turns.
    for i,p in enumerate(surface.verts):
        radial = p-(center if any(i in span for span in bun_ranges) else cranium)
        radial.x *= 1.37
        normal = obj.data.vertices[i].normal
        normals.append(radial.normalized().lerp(normal,.20).normalized())
    obj.data.normals_split_custom_set_from_vertices(normals)
    layer = obj.data.uv_layers.new(name='Strands')
    # Switch maps at a polygon boundary. Interpolating across this UV
    # seam would draw the forehead texture into the hair at the sides.
    for polygon in obj.data.polygons:
        source = front_uv if all(i in front_uv for i in polygon.vertices) else uv
        for idx in polygon.loop_indices:
            layer.data[idx].uv = source[obj.data.loops[idx].vertex_index]


def tendrils(head, name, hair_tint, shine):
    """Tapered sideburns and the loose coils by the ears."""
    if name in ('ava','mira'):
        curl = name=='ava'
        for side in (-1,1):
            for j in range(4 if curl else 2):
                points, radius = [], []
                # Stagger lengths and pitch across the ear. Tighter coils
                # open a little towards the free tip under their own weight.
                length = (.09 if curl else .099)+.011*j+.009*side
                phase = 2.12*j+side*.64
                pitch = (23-1.2*j if curl else 6.9-j)+.71*side
                for k in range(21):
                    t = k/20
                    a = phase+pitch*t*(1.17-.17*t)
                    ease = min(1,t*2.9)
                    reach = ease*(2-ease)
                    amp = (.0074 if curl else .008)*(.69+.31*t)
                    points.append((side*(.067+amp*sin(a)+.027*reach+.0016*j),
                                   -.067-.011*reach+amp*cos(a),
                                   1.724-t*length))
                    radius.append((.00168 if j else .002)*(.06+.94*(1-t)**.84))
                head.cord(points,radius,shine if j==1 else hair_tint,4)
    elif name in ('theo','max','jules'):
        for side in (-1,1):
            head.cord([(side*.082,-.069,1.702),(side*.087,-.055,1.678),
                       (side*.09,-.048,1.658),(side*.09,-.044,1.644)],
                      [.002,.003,.002,.0005],hair_tint,6)


# Portrait landmarks are measured once offline by fit_portraits.py.
# Face connectivity adapted from MediaPipe, Copyright 2021 The MediaPipe
# Authors. Apache 2.0, see assets/vendor/mediapipe-LICENSE.txt.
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

    # Angle the projection inwards on the side planes so the rim light,
    # hair and edges of the glasses don't smear across the jaw in profile.
    cheeks = [coords[205], coords[425]]
    for i, p in enumerate(points[:468]):
        x, y, z = p
        side = int(x>0)
        depth = min(1,max(0,(y+.096)/.061))
        u, v = coords[i]
        if z>1.675:
            # Extend the middle forehead rather than sampling over the part.
            u += (coords[10].x-u)*min(.48,depth*.48 + .09)
        elif z<1.635:
            # Fold the lateral projection into the cheek beyond the zygoma.
            # Unlike a planar projection this retains the texture's scale
            # along the jaw instead of smearing a single hair across it.
            du = .008+depth*.068
            u += du if side==0 else -du
            v += min(.045,max(0,(1.59-z)*.7))*depth
        else:
            u += (.028 if not side else -.028)*depth
        if y>-.072 and 1.621<z<1.678:
            u = cheeks[side].x + (y+.05)*1.55
            v = cheeks[side].y + (z-1.65)*1.24
        coords[i] = Vector((u,v))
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
            w = p.x*(1+.10*sin(pi*t))*radius
            target = Vector((w, .096*sin(t*1.53)-.032*lower,
                             1.648+(.123-.014*lower)*radius*cos(a)))
            v = p.lerp(target,1-(1-t)**5)
            v.y = p.y+(target.y-p.y)*(1-(1-t)**(1.27+2.1*lower))
            v.y -= .009*crown**2*sin(2*pi*t)*max(0,1-2*t)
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
            if crown>.6:
                uv = coords[10].lerp(coords[9],.55+.3*sin(a+t*5))
            elif lower>.32 and name in ('theo','jules'):
                uv = coords[172 if j<18 else 397]+Vector((.009*sin(6*a),.022*sin(6*a-11*t)))
            if step==1:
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
        movements['Smile'][i] = smile * (width*front*ramp(.94,.65,h))
        movements['Purse'][i] = Vector((-.092*u,-.070,0))*(width*front*exp(-u**4-(h/.3)**2))
        brow = exp(-((abs(x)-.037)/.034)**2-((z-1.675)/.012)**2)
        movements['Brow'][i] = Vector((.0006*side,-.0007,.004+.0007*side))*brow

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
        'mira': (.94,.19,1), 'theo': (1.04,.26,3), 'nina': (1,.22,2),
        'jules': (.97,.18,0), 'ava': (.94,.24,2), 'max': (1.02,.20,1)
    }[name]
    outline = [(17,4),(17,13),(15,22),(10,28),(2,31),(-6,30),(-12,26),
               (-15,20),(-15,12),(-13,6),(-14,0),(-12,-7),(-10,-14),
               (-8,-22),(-5,-28-lobe),(1,-29-lobe),(6,-26),(10,-19),
               (13,-11),(16,-4)]
    bowl = [(6,1),(7,7),(5,12),(2,15),(-1,16),(-4,14),(-6,12),
            (-8,9),(-9,6),(-7,4),(-8,1),(-9,-3),(-8,-7),(-5,-10),
            (-4,-12),(-1,-13),(2,-12),(4,-8),(5,-5),(6,-2)]
    for side in (-1,1):
        def cartilage(d, y, z, tint):
            outward = d+.25*y+.074*z-.005*z*z
            p = Vector((side*outward*.001, -.021+(y+cant*z)*ear_size*.001,
                        1.627+z*ear_size*.001))
            uv = cheeks[int(side>0)]+Vector((.0004*y,.0004*z))
            return vertex(p,uv,tint)

        previous = []
        for step,(r,depth,tint) in enumerate([
            (.70,70,'af8275'), (1,84,'ca9587'), (1,92,'ebc0af'),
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
    skull.shape_key_add(name='Basis')
    for control, offsets in movements.items():
        expression = skull.shape_key_add(name=control)
        if control in ('GazeX','GazeY','Brow','Smile'):
            expression.slider_min = -1
        for point, movement in zip(expression.data, offsets):
            point.co += movement
    mesh = skull.data
    uv = mesh.uv_layers.new(name='Portrait')
    for loop in mesh.loops:
        uv.data[loop.index].uv = coords[loop.vertex_index]
    return skull


def face(root, name, hair_tint, shine, trim):
    skull = sculpt_face(root, name)
    hairstyle(skull, name)
    head = Part()
    for d in (-1, 1):
        if name in ('mira', 'ava', 'nina'):
            head.oval((d*.091, -.036, 1.606), (.003, .003, .003), trim, n=7, m=5)
        # The original portraits already include the optical rims. Add
        # temples behind the hinges and keep their fronts free of double rims.
        if name in ('max', 'nina'):
            head.cord([(d*.069,-.102,1.653),(d*.082,-.077,1.653),
                       (d*.089,-.03,1.654),(d*.088,-.014,1.643)],
                      [.0012,.0017,.0016,.0013], '332623', 6)
            head.cord([(d*.069,-.102,1.653),(d*.075,-.093,1.653)], .0015, '846945', 5)
    tendrils(head, name, hair_tint, shine)
    if head.verts:
        head.build(name+'_hair', skull, (0, -.02, 1.528), SATIN)
    # A 66 mm eye separation before each actor's height correction.
    skull.scale = (.87, .92, .91)


def person(data):
    name, scale, width, skin, hair_tint, shine, trim = data
    root = node(name)
    root.scale = (scale,)*3
    coat(root, name, width, skin, trim)
    face(root, name, hair_tint, shine, trim)
    for side, suffix in [(1, 'L'), (-1, 'R')]:
        lower_body(root, name, side, suffix, trim)
        arm(root, name, side, suffix, width, trim)
    return root


def robot():
    root = node('pipette')
    body = Part()
    def shell(part, profile, tint):
        part.loft([(z, 0, 0, rx, ry) for z, rx, ry in profile], tint, 24, power=.78)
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
    shell(brain, [(.664, .153, .132), (.672, .195, .138), (.7, .228, .164),
                 (.766, .251, .178), (.957, .25, .18), (1.0, .221, .169),
                 (1.029, .176, .144), (1.045, .113, .103), (1.05, .048, .039)], SNOW)
    for d in (-1, 1):
        brain.oval((d*.246, 0, .848), (.027, .081, .081), SHIRT, n=12, m=9)
        brain.oval((d*.255, 0, .848), (.023, .072, .072), ALLOY, n=12, m=9)
        brain.oval((d*.266, 0, .848), (.018, .061, .061), WHITE, n=12, m=9)
        brain.oval((d*.281, 0, .848), (.006, .043, .043), 'c27445', n=14, m=8)
        brain.oval((d*.285, 0, .848), (.005, .038, .038), WHITE, n=14, m=8)
        for a in (-1, 0, 1):
            brain.oval((d*.289, .012*a, .848), (.003,.004,.004), SHIRT, n=7, m=4)
    # Stereo camera apertures, a service seam and a brushed copper collar.
    # All belong to the shell, so they turn with the display.
    for side in (-1,1):
        x = side*.029
        brain.oval((x,-.171,1.003), (.012,.009,.012), SHIRT, n=10, m=5)
        brain.oval((x,-.179,1.003), (.007,.004,.007), '253f55', n=8, m=6)
        brain.oval((x-.002,-.182,1.005), (.002,.001,.002), SNOW, n=5, m=4)
    shell(brain, [(.681,.209,.154),(.686,.215,.159)],'aa623b')
    shell(brain, [(.974,.244,.18),(.977,.243,.18)],'89969d')
    # Soft rubber gasket follows the edge of the convex visor.
    brain.loft([(z, 0, -.11, w, h) for z, w, h in [
        (.713, .132, .06), (.728, .177, .085), (.758, .213, .099), (.795, .231, .104),
        (.925, .231, .104), (.949, .219, .102), (.975, .205, .092),
        (.988, .168, .077), (.995, .111, .063)]], SHIRT, 28, power=.86)
    head = brain.build('pipette_head', root, (0, 0, .666), CASE)
    vis = Part()
    vis.loft([(z, 0, -.118, w, h) for z, w, h in [
        (.721, .132, .06), (.738, .177, .085), (.768, .213, .099), (.802, .225, .104),
        (.918, .225, .104), (.942, .215, .102), (.968, .199, .092),
        (.981, .162, .077), (.988, .111, .063)]], '0e1927', 32, power=.86)
    vis.build('pipette_visor', head, (0, 0, .86), VISOR)
    lights = Part()
    for d in (-1, 1):
        lights.oval((d*.079, -.217, .849), (.015, .012, .036), '9ada3d', (0, 0, d*.146), n=12, m=8)
    lights.build('pipette_eyes', head, (0, -.2, .845), LED)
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
                                  export_image_format='WEBP', export_vertex_color='ACTIVE')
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
