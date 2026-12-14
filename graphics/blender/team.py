"""Build FUSE lab staff: blender -b -t 3 --factory-startup --python graphics/blender/team.py
Pass -- --preview to render the lineup or -- --preview --overhead to inspect the
moving joints in a raised camera view. Uses Blender's bundled glTF exporter.

All design coordinates are in metres, -Y forward, +Z up. Each rigid segment
has a neutral local transform with its origin at its joint. The glTF exporter
converts the assembly to +Z forward, +Y up for the lab's animation controller.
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

DEST = Path(__file__).resolve().parents[2] / 'assets/lab/team.glb'
scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
WHITE, SEAM, EDGE, SNOW = 'e8edf2', 'bdc8d2', '92a3ae', 'fbfdff'
SHIRT, PANT, BOOT, RUBBER = '314055', '29313c', '161c24', '4b5562'
GLOVE, CUFF, ALLOY = '83b7cf', '4c7f9f', 'a7b5be'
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


def lower_body(root, name, side, suffix, trim):
    thigh = Part()
    x = side*.098
    thigh.loft([(.455, x, -.013, .058, .061), (.483, x, -.016, .068, .077),
                (.497, x, -.014, .069, .07), (.515, x, -.01, .064, .076),
                (.55, x, -.012, .066, .071), (.651, x, .0, .071, .081), (.685, side*.091, .0, .067, .074),
                (.725, side*.085, .003, .063, .069), (.815, side*.078, .0, .05, .06)],
               PANT, 12, .025)
    leg = thigh.build(name+'_leg'+suffix, root, (side*.086, 0, .875))
    sh = Part()
    sh.loft([(.088, x, .018, .056, .059), (.112, x, .020, .060, .068),
             (.127, x, .016, .056, .063), (.15, x, .011, .06, .059), (.171, x, .012, .053, .061),
             (.283, x, .012, .057, .07), (.38, x, .014, .064, .079),
             (.435, x, -.004, .06, .064), (.451, x, -.009, .067, .070),
             (.472, x, -.018, .062, .068), (.494, x, -.014, .057, .061)],
            PANT, 12, .035)
    # Shoes with rolled toes, contrast soles, lace bars and back tabs.
    sh.loft([(0, x, -.037, .054, .127), (.012, x, -.041, .061, .138), (.029, x, -.041, .062, .137),
             (.037, x, -.04, .062, .134)], RUBBER, 14, power=.72)
    sh.loft([(.027, x, -.041, .061, .135), (.053, x, -.037, .06, .131),
             (.072, x, -.029, .059, .117), (.081, x, -.001, .055, .09),
             (.116, x, .018, .052, .064), (.131, x, .017, .05, .053)], BOOT, 14, power=.73)
    for j in range(3):
        sh.cord([(x+i*.027, -.105+j*.015, .078+j*.006) for i in (-1, 1)], .0027, RUBBER, 4)
    sh.cord([(x, .086, .064), (x, .078, .105)], .007, trim, 5)
    sh.build(name+'_shin'+suffix, leg, (x, -.014, .475))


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
            v.x += side*.0014*tendons*exp(-((v.z-.781)/.025)**2)
            v.z += .072*(v.y+.13)*exp(-((v.z-.77)/.019)**2)
    # Thenar eminence and thumb oppose the fingers, never travel in their plane.
    hand.oval((palm-side*.011,-.14,.792),(.016,.024,.031), GLOVE,
              (-.46,.15*side,0), n=9,m=6)
    press = .35 if hold or point else grip
    tip = Vector((palm-side*(.046+.01*press), -.186+.038*press, .763+.01*press))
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
        radius = (.0102,.0104,.0097,.0086)[j]
        base = Vector((palm,-.16+.0196*j,.772+.002*j))
        curl = (.10+j*.038)+grip*.70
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
        hand.cord(chain,[radius*w for w in (1.07,1.23,1,.95,1.04,.97,.86,.93,.84,.78,.57,.25)],
                  GLOVE, 7)
    # A rolled rib in the nitrile above a few compression folds.
    hand.loft([(.832, wrist,-.109,.031,.038),(.837,wrist,-.108,.035,.04),
               (.841,wrist,-.107,.033,.042),(.845,wrist,-.106,.038,.045),
               (.849,wrist,-.104,.035,.042),(.853,wrist,-.104,.034,.041)],
              GLOVE,14,.04)


def arm(root, name, side, suffix, width, trim):
    sleeve = Part()
    shoulder = side*.187*width
    elbow = side*(.247*width)
    wrist = side*.263*width
    sleeve.tailoring([(1.058, elbow, .003, .022, .025),
                 (1.068, elbow, .002, .039, .042), (1.092, elbow, .002, .055, .061),
                 (1.111, elbow, .001, .060, .066),
                 (1.146, elbow, .008, .066, .07), (1.166, elbow, .008, .061, .068),
                 (1.20, elbow, .006, .061, .072), (1.243, shoulder*1.24, .004, .062, .073),
                 (1.298, shoulder*1.16, .0, .065, .078),
                 (1.38, shoulder*1.10, -.008, .073, .084), (1.438, shoulder, -.009, .073, .082),
                 (1.477, shoulder*.98, -.009, .054, .064),
                 (1.495, shoulder*.91, -.008, .024, .032)], 16, sleeve=True)
    # Band of colour on a small woven seam label.
    if side == 1:
        sleeve.cord([(shoulder*1.1+.071, -.029, 1.395),
                     (shoulder*1.1+.075, -.006, 1.396),
                     (shoulder*1.1+.071, .018, 1.397)], .006, trim, 6)
    upper = sleeve.build(name+'_arm'+suffix, root, (shoulder, -.01, 1.428))
    fore = Part()
    fore.tailoring([(.864, wrist, -.099, .046, .053), (.883, wrist, -.09, .049, .054),
               (.915, wrist, -.079, .051, .053), (.93, wrist, -.072, .057, .06),
               (.95, wrist, -.062, .053, .057), (1.001, wrist, -.048, .058, .061),
               (1.031, wrist, -.031, .061, .068),
               (1.079, elbow, -.013, .057, .063), (1.101, elbow, -.003, .063, .074),
               (1.114, elbow, -.004, .062, .066), (1.142, elbow, -.004, .052, .056),
               (1.158, elbow, .001, .028, .031)], 16, sleeve=True)
    fore.loft([(.854, wrist, -.104, .048, .055), (.865, wrist, -.098, .049, .056),
               (.885, wrist, -.092, .053, .059), (.887, wrist, -.092, .047, .055)], SEAM, 16)
    fore.loft([(.841, wrist, -.107, .041, .048), (.858, wrist, -.103, .044, .051)], CUFF, 10)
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
    body = Part()
    shirt_tint = {'mira':'303c46', 'ava':'4b3e39', 'max':'224450',
                  'nina':'2c436f', 'jules':'3b3958'}.get(name, SHIRT)
    # Pattern pieces are fitted to the chest and waist of each character.
    profile = [(.695, .221, .183, .002), (.708, .222, .181, .002),
               (.774, .217, .16, .007), (.905, .207, .139, .012), (.980, .195, .136, .008),
               (1.044, .18, .128, .005), (1.089, .175, .124, .005), (1.11, .181, .128, .006),
               (1.15, .176, .124, .007), (1.211, .182, .126, .0),
               (1.324, .198, .146, -.01), (1.37, .209, .143, -.011), (1.43, .224, .119, -.006),
               (1.471, .211, .09, .0), (1.493, .162, .076, .0), (1.513, .078, .07, .0)]
    def ease(z):
        tailor = max(0, 1 - abs(1.09-z) / .23)
        return 1 - (.058 if width < 1 else .017)*tailor
    profile += [(1.018,.184,.131,.006), (1.069,.179,.128,.006),
                (1.129,.178,.126,.004), (1.181,.178,.125,.003)]
    body.tailoring([(z, 0, y, w*width*ease(z), d) for z,w,d,y in sorted(profile)], 28)
    # Topstitched rear belt and vent.
    body.cord([(0, .187, .699), (0, .17, .775), (0, .151, .888), (0, .141, .987), (0, .13, 1.092),
               (0, .126, 1.206), (0, .138, 1.342), (0, .114, 1.42), (0, .079, 1.488)], .0022, SEAM)
    body.cord([(.13*width*sin(j*pi/12), .137-.043*(sin(j*pi/12)**2), 1.079)
               for j in range(-5, 6)], .012, WHITE, 8)
    for side in (-1, 1):
        body.oval((side*.116*width, .12, 1.079), (.007, .005, .007), ALLOY, n=7, m=4)
    # A shadowed neck narrows at the shirt and blends into the jaw.
    neck = {'mira':'81462e', 'theo':'b67652', 'ava':'542e23',
            'max':'b47450', 'nina':'c1815d', 'jules':'925536'}[name]
    body.loft([(1.448,0,.0,.079,.080), (1.52,0,-.003,.058*width,.061),
               (1.545,0,-.009,.055*width,.059), (1.59,0,-.019,.061,.06)], neck, 18)
    body.loft([(1.477,0,0,.105,.1), (1.502,0,0,.092,.091),
               (1.517,0,-.001,.081,.079), (1.524,0,-.001,.069,.067)], shirt_tint, 20)
    # Roll the placket under both lapels to keep it continuous during a lean.
    shirt = [(1.512,.066,-.087), (1.491,.062,-.102), (1.469,.058,-.119),
             (1.443,.053,-.140), (1.413,.047,-.157), (1.364,.032,-.166),
             (1.324,.020,-.168), (1.296,.013,-.161), (1.265,.004,-.153)]
    for (z1, w1, y1), (z2, w2, y2) in zip(shirt, shirt[1:]):
        for side in (-1, 1):
            panel = [(0,y1-.003,z1),(0,y2-.003,z2),
                     (side*w2*width,y2+w2*.20,z2),(side*w1*width,y1+w1*.20,z1)]
            body.face(panel if side>0 else panel[::-1], shirt_tint)
    body.cord([(0, y-.003, z) for z, _, y in shirt], .0025, '1e1a1b')
    body.cord([(0, -.182, .702), (0, -.155, .774), (0, -.131, .904), (0, -.128, 1.11),
               (0, -.134, 1.209), (0, -.146, 1.247)], .0027, SEAM)
    for side in (-1,1):
        body.cord([(side*.067,.015,1.519), (side*.068,-.044,1.514),
                   (side*.053,-.082,1.502), (side*.014,-.111,1.488),
                   (.004*side,-.125,1.47)], .0043, '20232b')
        body.cord([(side*.053,-.086,1.502), (side*.014,-.115,1.488),
                   (.004*side,-.129,1.47)], .0017, trim)
    body.oval((0,-.143,1.445), (.004,.003,.011), ALLOY, n=7, m=5)
    for z, y in [(.82, -.146), (.934, -.134), (1.043, -.128), (1.16, -.124), (1.266, -.16)]:
        body.oval((.011, y, z), (.007, .004, .007), ALLOY, n=7, m=4)
    for side in (-1, 1):
        x = side*width
        # Raised collar and double notched lapel.
        body.cord([(x*.045, .055, 1.511), (x*.074, .008, 1.522), (x*.077, -.063, 1.5),
                   (x*.081, -.087, 1.476)], [.016, .015, .014, .012], SNOW)
        def panel(points, tint):
            body.face([(x*u, v, w) for u, v, w in (points if side>0 else reversed(points))], tint)
        panel([(.069, -.068, 1.522), (.048, -.155, 1.413),
               (.127, -.115, 1.421), (.116, -.09, 1.469)], SNOW)
        panel([(.048, -.155, 1.413), (.021, -.169, 1.324),
               (.128, -.142, 1.39), (.074, -.146, 1.414)], SNOW)
        panel([(.021, -.169, 1.324), (.002, -.149, 1.25), (.071, -.158, 1.313),
               (.128, -.142, 1.39)], SNOW)
        body.cord([(x*.068, -.073, 1.52), (x*.116, -.091, 1.469),
                   (x*.127, -.115, 1.421), (x*.073, -.145, 1.414),
                   (x*.128, -.142, 1.39), (x*.071, -.158, 1.313),
                   (x*.002, -.149, 1.25)], .0035, SEAM, 5)
        body.cord([(x*.069, -.068, 1.52), (x*.048, -.155, 1.413),
                   (x*.021, -.169, 1.324), (x*.002, -.149, 1.25)], .005, SNOW)
        # Angled pockets on each hip.
        pts = [(x*.067, -.126, .987), (x*.126, -.108, .98), (x*.178, -.069, .963)]
        body.cord(pts, .005, SEAM, 6)
        body.cord([(a, b-.001, c+.007) for a, b, c in pts], .006, SNOW, 6)
    # Fitted breast pocket, stitched border and differently coloured pens.
    for z, c in ((1.255, SEAM), (1.261, SNOW)):
        body.cord([(-.16*width,-.106,z),(-.124*width,-.132,z+.006),
                   (-.083*width,-.148,z+.008)], .004, c, 5)
    body.face([(-.16*width,-.106,1.255),(-.146*width,-.103,1.183),
               (-.119*width,-.115,1.17), (-.084*width,-.126,1.18),(-.083*width,-.148,1.26)], WHITE)
    # ID badge, clip and a two-tone print with visible photo and barcode.
    def badge(x1, x2, z1, z2, c, offset=0):
        body.face([(x*width, -.185+.30*x-offset, z) for x, z in
                   ((x1, z1), (x2, z1), (x2, z2), (x1, z2))], c)
    badge(.066, .152, 1.229, 1.323, EDGE)
    badge(.07, .148, 1.233, 1.32, SNOW, .002)
    badge(.07, .148, 1.291, 1.32, trim, .004)
    badge(.098, .119, 1.316, 1.337, ALLOY, .006)
    badge(.103, .114, 1.321, 1.328, SHIRT, .007)
    badge(.077, .103, 1.249, 1.281, SEAM, .004)
    badge(.08, .1, 1.249, 1.261, SHIRT, .005)
    badge(.084, .096, 1.26, 1.274, skin, .006)
    badge(.083, .097, 1.272, 1.277, '352423', .007)
    for j in range(9):
        badge(.078+j*.006, .08+j*.006+(j%3)*.001, 1.238, 1.244, SHIRT, .006)
    # The angular FUSE wordmark is cut directly into the printed band.
    for left, right in ((.078,.09),(.094,.107),(.111,.123),(.127,.139)):
        badge(left, left+.003, 1.299, 1.311, SNOW,.006)
        badge(left, right, 1.31, 1.313, SNOW,.006)
        badge(left, right-.002, 1.304, 1.307, SNOW,.006)
    badge(.094, .107, 1.304, 1.313, trim, .007)
    badge(.094,.107,1.298,1.302,SNOW,.008)
    badge(.094,.097,1.3,1.313,SNOW,.008)
    badge(.104,.107,1.3,1.313,SNOW,.008)
    badge(.111,.115,1.299,1.304,trim,.007)
    badge(.12,.123,1.3,1.306,SNOW,.008)
    badge(.111,.123,1.298,1.301,SNOW,.008)
    badge(.127,.139,1.298,1.301,SNOW,.008)
    for j in range(3):
        badge(.109, .141-j*.005, 1.272-.009*j, 1.276-.009*j, EDGE, .005)
    for j in range(2):
        x = -(.108+.017*j)*width
        body.cord([(x,-.138,1.263),(x,-.146,1.309),(x,-.145,1.322)], .0055, trim if j else SHIRT)
        body.cord([(x,-.151,1.295),(x,-.152,1.317),(x,-.145,1.32)], .002, ALLOY, 4)
    body.build(name+'_coat', root, (0, 0, 0))


# Rectangles on our own portraits. Each swept ribbon follows the highlights
# in its source swatch, from a dark root to a lighter outer curve.
HAIR_UV = {
    'mira': (154, 242, 25, 58), 'theo': (163, 239, 9, 35),
    'ava': (153, 275, 10, 50), 'max': (122, 191, 3, 29),
    'nina': (111, 181, 34, 70), 'jules': (125, 225, 10, 43)
}


def hairstyle(skull, name):
    """Swept locks and curl clusters; separate from deforming facial skin."""
    rng = Random(name)
    surface, uv = Part(), []
    left, right, top, bottom = HAIR_UV[name]

    def swatch(u, v):
        return ((left+u*(right-left))/412,1-(top+v*(bottom-top))/412)

    volume = {'ava':.006,'mira':.002,'theo':.003,'max':.005,'nina':.012,'jules':.012}[name]
    fringe = {'ava':0,'mira':-.015,'theo':-.062,'max':-.09,'nina':.11,'jules':.10}[name]
    sweep = {'ava':.28,'mira':-.22,'theo':.67,'max':.49,'nina':.42,'jules':.4}[name]

    def scalp(a, t, offset=0):
        # Sweep upwards from individually shaped hairlines, around the ear
        # cartilage and over the occiput. Tuck the ends beneath the skin.
        front = max(0,cos(a))
        angle = abs((a+pi)%(2*pi)-pi)
        edge = interpolate(angle,[(0,.94),(.4,.98),(.77,1.11),(.98,1.4),
                                  (1.22,1.68),(1.48,1.49),(1.85,1.67),
                                  (2.11,2.15),(2.55,2.46),(pi,2.56)])
        part = exp(-((sin(a)-.24)/.16)**2)*front
        edge += fringe*front-.069*part+.026*sin(11*a+.7)
        b = (1-t)*edge+t*.025
        a += sweep*sin(pi*t)*(.52+.46*front)
        ripple = .0011*sin(13*a-5*t)+.0006*cos(21*a+3*t)
        d = offset + ripple + volume*(1+.42*sin(9*a-8*t))
        width = .098+d+front*.002-.005*(1-t)**8
        depth = .133+d
        height = .135+d
        return Vector((width*sin(b)*sin(a),-.008-depth*sin(b)*cos(a),
                       1.651+height*cos(b)+.004*front*sin(t*pi)))

    # Underlying mass. The first ring is tucked into the skin and a close
    # second ring softens the transition right at the hairline.
    rows = []
    n = 36
    for t in (0,.023,.075,.18,.32,.48,.64,.8,.94,1):
        row = []
        for i in range(n):
            a = 2*pi*i/n
            row.append(scalp(a, t, -.023 if t==0 else 0))
            uv.append(swatch(.5+.48*sin(3*a+t*.7),.15+.68*t))
        rows.append(row)
    surface.rings(rows,'ded9d6')

    def lock(points, width, height, taper=.98):
        """A three-sided convex section follows each path without twisting."""
        rows = []
        u = rng.uniform(.17,.83)
        v = rng.uniform(.3,.86)
        for j,p in enumerate(points):
            t = j/(len(points)-1)
            axis = (points[min(j+1,len(points)-1)]-points[max(j-1,0)]).normalized()
            radial = p-Vector((0,-.007,1.65))
            across = axis.cross(radial).normalized()
            out = across.cross(axis)
            w = width*(1-taper*(2*t-1)**2)
            h = height*(1-taper*(2*t-1)**4)
            rows.append([p-w*across, p+out*h, p+w*across])
            uv.extend(swatch(u+du,.15+t*v*.96) for du in (-.16,0,.16))
        surface.rings(rows,'e5dfd9')

    # Comb from each temple towards the part. On tied hair the roots all
    # gather behind the crown, while shorter styles turn across the forehead.
    count = 29 if name!='nina' else 17
    for k in range(count):
        a = k*2*pi/count + rng.uniform(-.045,.045)
        length = rng.uniform(.58,.99)
        width = rng.uniform(.004,.011)
        pts = []
        for i in range(8):
            t = i/7
            drift = .15*sin(t*pi+.3*k)*t
            h = .0006*sin(t*pi)-.005*(1-t)**7-.01*t**5
            pts.append(scalp(a+drift, t*length, h))
        lock(pts,width,.0019+volume*.18)

    if name in ('mira','ava'):
        # Coil the hair around a small chignon or a free, high puff.
        puff = name=='ava'
        center = Vector((-.009,.045,1.804) if puff else (.013,.089,1.762))
        radii = Vector((.088,.081,.08) if puff else (.067,.068,.061))
        rows = []
        for j in range(10):
            b = (j/9-.5)*2.95
            row = []
            for i in range(20):
                a = 2*pi*i/20
                r = 1+.074*sin(8*a+b*4)+.064*cos(7*b-5*a)+.038*sin(9*b+13*a)
                row.append(center+r*radii*Vector((sin(a)*cos(b),-cos(a)*cos(b),sin(b))))
                uv.append(swatch(.5+.47*sin(4*a+b),.05+.1*j))
            rows.append(row)
        surface.rings(rows,'ded8d8')
        for j in range(20 if puff else 12):
            a = j*2.4
            pts=[]
            for k in range(11):
                t = k/10
                if puff:
                    b = (j/28-.5)*2.5+.3*cos(t*8)
                    theta = a+.38*sin(t*8)
                    r = 1+.091*sin(t*7+a)
                else:
                    b = (t-.5)*3.3
                    theta = a+t*1.6
                    r = 1.04
                pts.append(center+r*radii*Vector((sin(theta)*cos(b),-cos(theta)*cos(b),sin(b))))
            lock(pts,.002 if puff else .009,.003)
    if name in ('theo','jules','max','nina'):
        # Short overlapping waves, parted just off centre. A few tips emerge
        # below the hairline and arc up and across the temple.
        curly = name=='jules'
        for j in range(17 if curly else 12):
            a = -.95+1.9*j/(16 if curly else 11)
            direct = -1 if a>.26 else 1
            drop = rng.uniform(-.076,.025)
            pts=[]
            for i in range(12):
                t = i/11
                k = (.17*sin(t*7+j) if curly else direct*.57*t)
                h = .003*sin(t*pi)-.009*(2*t-1)**6
                v = t*.48 - (drop if not curly else .066*sin(7*t+j))
                pts.append(scalp(a+k,v,h))
            lock(pts,.005 if curly else .004,.002 if not curly else .003)
    if name=='nina':
        # Layered asymmetric bob, with an inward wave at the jaw.
        for i in range(28):
            a = .74+i*(2*pi-1.48)/27
            end = 1.49+.014*sin(8*a)+.048*abs(sin(a))**5
            pts=[]
            for j in range(10):
                t=j/9
                theta = a+.065*sin(5*t+a*7)-.35*(1-t)**4
                z = 1.773+(end-1.773)*t
                r = 1-.38*(1-t)**5-.12*t**7+.026*sin(t*13+5*a)
                pts.append(Vector((.112*sin(theta)*r,-.006-.14*cos(theta)*r,z)))
            lock(pts,.017,.004,.66)
    # Fine irregular flyaways bridge the hairline, especially at the
    # sideburns where a regular cut reads too sharply in profile.
    for d in (-1,1):
        for k in range(8):
            a = .1+k*.162+rng.uniform(-.064,.064)
            length = rng.uniform(.25,.41)
            pts=[]
            for i in range(7):
                t=i/6
                q = -.064+length*t
                angle = d*(a-.3*t+.053*sin(t*5+k))
                if k>=6:
                    angle = d*(1.19+.046*(k-6)-.082*t)
                    q += .043
                pts.append(scalp(angle,q,.001+.002*sin(7*t+k)))
            lock(pts,.0011,.001)
    mat = skull.data.materials[0].copy()
    mat.name = name+' hair'
    mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .87
    obj = surface.build(name+'_locks',skull,(0,-.02,1.528),mat)
    layer = obj.data.uv_layers.new(name='Strands')
    for loop in obj.data.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]


def tendrils(head, name, hair_tint, shine):
    """Tapered sideburns and the loose coils by the ears."""
    if name in ('ava','mira'):
        for side in (-1,1):
            for j in range(5 if name=='ava' else 2):
                points=[]
                for k in range(17):
                    t=k/16
                    r=min(1,2.7*t)
                    a=j*1.9+(17 if name=='ava' else 4)*t
                    points.append((side*(.068+.009*sin(a)+.023*r+.002*j),
                                   -.068-.013*r+.009*cos(a),
                                   1.724-t*(.092+.016*j)))
                head.cord(points,[.0022*(1-.91*i/16) for i in range(17)],
                          shine if j==1 else hair_tint,4)
    elif name in ('theo','max','jules'):
        for side in (-1,1):
            head.cord([(side*.082,-.069,1.702),(side*.087,-.055,1.678),
                       (side*.09,-.048,1.658),(side*.09,-.044,1.644)],
                      [.002,.003,.002,.0005],hair_tint,6)


# Landmarks measured on our fictional portraits. Centreline at the eyes, eye
# separation, eye line, nostrils, lip seam, chin, hair line and head roll.
# Pixels are design coordinates for the UV unwrap only, independent of anatomy.
LANDMARKS = {
    'mira':  (222, 82, 167, 226, 252, 305, 82, -.01),
    'theo':  (214, 82, 148, 198, 232, 308, 49, -.04),
    'ava':   (210, 84, 166, 215, 245, 305, 76, -.01),
    'max':   (213, 82, 130, 189, 222, 282, 31, -.06),
    'nina':  (210, 84, 142, 198, 229, 289, 43, -.06),
    'jules': (217, 80, 135, 189, 218, 285, 50, -.06)
}


def interpolate(key, anchors):
    for (a, v), (b, w) in zip(anchors, anchors[1:]):
        if key <= b:
            return v+(w-v)*max(0, (key-a)/(b-a))
    return anchors[-1][1]


def facial_details(surface,coords,rows,movements,cx,eye,nose):
    """Use the same portrait for eyelid reflections, helix and ear cartilage."""
    # The catchlights and fragmentary meniscus share the motion at their
    # attachment point on the curved socket, including lid closure.
    width = len(rows[0])

    def glint(center, size, bright, shape, anchor):
        index = len(surface.verts)
        surface.oval(center,size,bright,(0,0,shape),n=6,m=4)
        for vertex in surface.verts[index:]:
            coords.append((.105, .074))  # diffused white of a lab coat
            for key,deltas in movements.items():
                if key=='Blink':
                    deltas.append(Vector((0,.002,(1.648-vertex.z))))
                else:
                    deltas.append(deltas[anchor])

    for d in (-1,1):
        for x,z,tint,scale in [
            (d*.038-.0017, 1.6517,'ffffff',(.00114,.00093,.0011)),
            (d*.038+.0036, 1.6451,'c6b5a9',(.0024,.00039,.00034))
        ]:
            row = min(range(len(rows)),key=lambda j: abs(rows[j][0].z-z))
            column = min(range(width), key=lambda i:
                         abs(rows[row][i].x-x)+max(0,rows[row][i].y+.09))
            anchor = row*width+column
            pos = rows[row][column]
            center = (x,pos.y-.00048+.40*d*(x-pos.x),z)
            glint(center,scale,tint,d*.42,anchor)

        # Build the outer rim, concha and ear canal from a common set of
        # nested contours. Sample cheek skin away from any portrait glare.
        cartilage = [(1.02,.085,'ae8987'),(.99,.097,'dbb9a6'),(.9,.103,'fff5eb'),
                     (.78,.103,'f8e3d4'),(.66,.099,'b5998e'),(.52,.101,'fff0e3'),
                     (.39,.099,'ddb9ac'),(.21,.094,'955d4f'),(.12,.093,'6e4138')]
        ear = []
        tints = []
        for radius,x0,tint in cartilage:
            ring = []
            for j in range(16):
                a = d*j*pi/8
                z = sin(a)*radius
                y = cos(a)*radius*(1+.19*z)
                if radius<.77:
                    y += .15*max(0,-cos(a))*(1-abs(z))
                x = x0+.004*y+.003*z-.008*z*z
                ring.append(Vector((d*x,-.023+.018*y+.006*z,1.628+.030*z)))
                coords.append(((cx+d*(54+7*y))/412,1-((eye+nose)*.5-8*z)/412))
                tints.append(color(tint))
            ear.append(ring)
        start = len(surface.colors)
        surface.rings(ear,'ffffff')
        surface.colors[start:] = tints
        for values in movements.values():
            values.extend([Vector()] * len(tints))


def sculpt_face(root, name):
    """Contiguous portrait mesh, with extra rings at the orbital and lip margins."""
    # Mandibular width, cheek projection, nasal bridge, alar width, lip volume.
    jaw, cheek, bridge, alar, lips_full = {
        'mira': (.91,.008,.017,1.04,1.03), 'theo': (1.04,.007,.021,.92,.75),
        'ava': (.92,.010,.015,1.21,1.14), 'max': (.97,.009,.016,1,.88),
        'nina': (.89,.008,.018,.89,.83), 'jules': (1,.007,.022,.97,1)
    }[name]
    # Height, half-width, sagittal centre and depth. A shallow submental
    # plane continues behind the chin into the neck and then up to the ear.
    sections = [
        (1.518,.016,-.093,.018), (1.521,.029,-.082,.037),
        (1.527,.043,-.064,.057), (1.536,.056*jaw,-.044,.079),
        (1.544,.065*jaw,-.033,.09), (1.555,.074*jaw,-.024,.099),
        (1.562,.078*jaw,-.022,.100), (1.578,.082*jaw,-.018,.106),
        (1.60,.084*jaw,-.012,.111), (1.615,.087,-.009,.115),
        (1.63,.091,-.008,.115), (1.645,.092,-.007,.115),
        (1.655,.092,-.006,.116), (1.671,.092,-.007,.118),
        (1.69,.091,-.008,.116), (1.71,.087,-.007,.112),
        (1.73,.081,-.006,.104), (1.75,.07,-.005,.089),
        (1.77,.046,-.004,.059), (1.779,.021,-.004,.028)
    ]
    heights = [z for z,*_ in sections] + [
        1.568,1.573,1.5775,1.5785,1.582,1.586,1.594,
        1.604,1.607,1.612,1.618,1.623,1.635,1.64,1.643,
        1.647,1.65,1.652,1.6555,1.658,1.662,1.666,1.676,1.68
    ]
    cx, gap, eye, nose, lips, chin, hairline, slope = LANDMARKS[name]
    rows, coords, tint = [], [], []
    movements = {key:[] for key in ('Jaw','Brow','GazeX','GazeY','Smile','Purse','Blink')}
    # Retain resolution over the irises and bridge; use wider spans towards
    # the temples and nape where the silhouette is the only moving feature.
    angles = [i*.036 for i in range(21)] + [.78,.85,.93,1.03,1.16,1.31,1.46,pi/2]
    angles = [-a for a in reversed(angles[1:])] + angles + [pi/2+i*pi/12 for i in range(1,12)]
    for z in sorted(heights):
        width, mid, depth = (interpolate(z, [(s[0], s[k]) for s in sections])
                              for k in range(1,4))
        v = interpolate(z, [(1.518,chin-2),(1.578,lips),(1.606,nose),
                            (1.65,eye),(1.735,hairline),(1.78,6)])
        row = []
        for a in angles:
            x = width*sin(a)
            y = mid - depth*cos(a)
            front = abs(a)<pi/2
            if not front:
                # Leave space beneath the occipital bone for the nape.
                rear = interpolate(z,[(1.518,.025),(1.562,.048),(1.58,.068),
                                      (1.60,.091),(1.65,.106),(1.78,.04)])
                y = mid-min(depth,rear-mid)*cos(a)
            side = 1 if 0<a<pi else -1
            def bulge(height, centre, w, h):
                if not front:
                    return 0
                return exp(-((z-height)/h)**2-((abs(x)-centre)/w)**2)

            # Flatten the anterior plane between the cheekbones. Round the
            # malar prominence out below each eye and hollow the temples.
            y -= (cheek*bulge(1.629,.051,.029,.021)
                  +.005*bulge(1.652,.062,.025,.047)
                  +.005*bulge(1.589,.027,.02,.022)
                  +.005*bulge(1.68,.042,.048,.03)
                  -.002*bulge(1.675,.079,.011,.017))
            # Brow, socket, cornea and lash margins. Keep the iris on the
            # same continuous curved surface as the surrounding portrait.
            y -= (-.008*bulge(1.654,.037,.023,.016)
                  +.007*bulge(1.650,.038,.015,.009)
                  +.0012*bulge(1.657,.038,.015,.0024)
                  +.0011*bulge(1.644,.038,.016,.0028)
                  +.006*bulge(1.671,.033,.031,.011))
            # Nasal root, bridge, tip, alae and columella.
            y -= (bridge*bulge(1.633,0,.012,.027)
                  +.018*bulge(1.614,0,.013*alar,.011)
                  +.013*bulge(1.612,.016*alar,.007,.006)
                  +.005*bulge(1.606,0,.005,.005)
                  +.003*bulge(1.594,.006,.004,.009))
            # Cupid's bow, lower vermilion, groove and chin.
            y -= lips_full*(.004*bulge(1.582,.006,.018,.004)
                            +.005*bulge(1.573,0,.022,.005))
            y -= (.005*bulge(1.544,0,.026,.012)
                  -.002*bulge(1.58,.033,.007,.011))
            mouth = exp(-(x/.028)**4) if front else 0
            corner = min(1,abs(x)/.032)**2*exp(-((z-1.578)/.012)**2)*mouth
            row.append(Vector((x,y+(.002*mouth if z==1.578 else 0),z+.005*corner)))
            dark = .22*max(0,1-(z-1.518)/.03)
            # Ambient shadow under each cheekbone and along the jawline.
            dark += .14*bulge(1.588,.075,.016,.024)
            dark += .10*bulge(1.646,.072,.013,.033)
            if z == 1.578:
                dark += .88*mouth
            else:
                dark += .35*bulge(1.607,.011,.005,.003)
            dark += .10*bulge(1.66,.037,.026,.003)
            # Plane change at the lower orbital rim, beneath the nose
            # and along the fold running from the nostril to the jaw.
            dark += .076*bulge(1.64,.041,.026,.004)
            dark += .12*bulge(1.605,0,.018,.005)
            dark += .06*bulge(1.592,.023+.38*(1.60-z),.006,.016)
            tint.append((1-dark,1-dark,1-dark,1))

            # These weights drive the expressions in lab-performance.js.
            # The taper keeps both canthi pinned as the pupils track a target.
            chin_drop = max(0,cos(a))**2*min(1,max(0,(1.582-z)/.042))
            opening = mouth*min(1,max(0,(1.5785-z)/.001))*min(1,max(0,(z-1.551)/.014))
            brow = bulge(1.67,.035,.032,.011)
            iris = bulge(1.65,.038,.011,.006)
            smile = bulge(1.579,.03,.016,.017)
            pucker = bulge(1.578,.009,.028,.014)
            lid = bulge(1.65,.038,.017,.011)
            # Roll the jaw about the condyle. The lower lip follows the
            # mandible and the corners travel a fraction of the distance.
            opening *= (1-chin_drop)*(1-.36*corner)
            movements['Jaw'].append(Vector((.0008*chin_drop, .002*chin_drop,
                                            -.007*chin_drop-.009*opening)))
            movements['Brow'].append(Vector((.0006*side,-.0008,.0048+.0011*side))*brow)
            movements['GazeX'].append(Vector((.0045,.0018*side,0))*iris)
            movements['GazeY'].append(Vector((0,0,.003))*iris)
            lift = Vector((.003*side,.002,.005+.0006*side))*smile
            lift += Vector((0,-.001,.002))*bulge(1.62,.052,.027,.025)
            movements['Smile'].append(lift)
            movements['Purse'].append(Vector((-x*.31,-.005,0))*pucker)
            movements['Blink'].append(Vector((0,-.0008,1.647-z))*min(1,lid*1.21))

            # Sample the temple from just outside the eye, then ease back
            # to cheek colour at the ear. Avoid stretching an iris to the edge.
            weight = min(1,max(0,(abs(a)-.68)/.87))
            edge = interpolate(z,[(1.518,24),(1.55,52),(1.619,61),(1.68,70),(1.78,65)])
            if not front:
                # Mirror the cheek over the surfaces concealed by the ear
                # and hair. This keeps the nape free of horizontal streaks.
                edge -= 19*abs(cos(a))
            du = (1-weight)*x*gap/.076+weight*side*edge
            # Scatter UVs under the ear instead of repeating a single
            # coloured column right across the temple.
            du += side*weight*2.4*sin(15*a+237*z)
            vv = v+((nose+eye)/2-v)*weight**2*.83
            if not front:
                vv += abs(cos(a))*18
            u = cx+du-slope*(vv-eye)
            coords.append((u/412,1-(vv+du*slope)/412))
        rows.append(row)
    surface = Part()
    surface.rings(rows,'ffffff')
    surface.colors = tint
    facial_details(surface,coords,rows,movements,cx,eye,nose)
    mat = bpy.data.materials.new(name+' complexion')
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .66
    texture = tree.nodes.new('ShaderNodeTexImage')
    texture.image = bpy.data.images.load(str(DEST.parent / 'portraits' / (name+'.webp')))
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
            head.oval((d*.097, -.038, 1.606), (.005, .005, .005), trim, n=7, m=5)
        # A wire rim follows the existing lens in the portrait, with solid
        # temples that keep the frame visible in profile. The two operators
        # working nearest the sample station wear wraparound lab frames.
        if name in ('max', 'nina', 'mira', 'jules'):
            wrap = name in ('mira', 'jules')
            metal = '50565b' if wrap else '292322'
            a = .079 if wrap else .071
            head.cord([(d*a, -.112, 1.659), (d*.088, -.083, 1.659),
                       (d*.096, -.031, 1.654), (d*.095,-.014,1.644)],
                      [.0021,.003,.002,.0017], metal, 5)
            head.cord([(d*.08,-.105,1.66),(d*.088,-.081,1.66)], .0015, trim, 4)
            if wrap:
                head.cord([(0,-.144,1.66),(d*.015,-.144,1.666),(d*.044,-.141,1.668),
                           (d*.066,-.134,1.666),(d*.079,-.113,1.66)],
                          [.0016,.002,.002,.002,.003], metal,5)
                head.cord([(d*.012,-.142,1.664),(d*.014,-.141,1.652),(d*.016,-.14,1.643),
                           (d*.022,-.138,1.638),(d*.031,-.135,1.635),(d*.05,-.13,1.635),
                           (d*.061,-.126,1.637),
                           (d*.069,-.122,1.642),(d*.075,-.118,1.65),(d*.079,-.113,1.66)],
                          .0011, 'a6b0b1', 4)
            else:
                rim = []
                for i in range(17):
                    theta = i*pi/8
                    r = .038 + .029*cos(theta)
                    rim.append((d*r, -.144 + .25*r, 1.648 + .022*sin(theta)))
                head.cord(rim, .0011, metal, 4)
                head.cord([(0,-.15,1.656),(d*.011,-.142,1.655)],.0012,metal,4)
    tendrils(head, name, hair_tint, shine)
    head.build(name+'_hair', skull, (0, -.02, 1.528), SATIN)
    # Adjustable lids sit on the eye sockets and close from the upper lash line.
    lids = Part()
    # Account for the shadow beneath the orbital ridge under task lights.
    lid_tint = {'theo':'995f46', 'ava':'4b2822', 'mira':'743c2b',
                'max':'8e5a42', 'jules':'784731', 'nina':'a6664f'}[name]
    for d in (-1, 1):
        lids.oval((d*.038, -.113, 1.648), (.017, .003, .002), lid_tint, (0,0,d*.41), n=12, m=6)
        lids.cord([(d*.021, -.125, 1.648), (d*.038, -.119, 1.645),
                   (d*.055, -.111, 1.649)], [.0004,.001,.0004], hair_tint, 5)
    lid = lids.build(name+'_lids', skull, (0, -.11, 1.658), SATIN)
    # In the bind pose, tuck the lash line under the brow. At runtime it
    # advances and opens out over the eye for the duration of the blink.
    lid.scale.z = .001
    lid.location.y += .018
    # The scaled eye separation is approximately 67 mm before height variation.
    skull.scale = (.887, .903, .941)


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
