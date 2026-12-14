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
    # name, height scale, shoulder factor, complexion, lips, hair, highlights, team trim
    ('mira', .947, .91, 'a86649', '854536', '171215', '352323', 'e03933'),
    ('theo', 1.033, 1.08, 'e5aa86', 'ae6658', '47281a', '895336', 'b78b40'),
    ('ava', .974, .94, '754532', '562827', '20191a', '39282a', 'f2a429'),
    ('max', 1.01, 1.02, 'd79c72', 'a15f50', '101015', '222328', '00a6a7'),
    ('nina', .942, .94, 'f0b794', 'a6544f', '532318', '8f4426', '3564ce'),
    ('jules', 1.018, 1.03, 'bd805b', '814738', '36201a', '603924', '9f78d6'),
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
                    tone = .93+.04*fold+.026*sy
                else:
                    crease = exp(-((z-1.103)/.106)**2)
                    # Keep front placket and badges sitting on the fabric.
                    fold = crease*sin(86*z+3*sy+1.8*sx)*abs(sx)
                    ridge = .022*fold+.017*cos(9*a+4*z)+.011*sin(5*a-4*z)
                    drape = .009*crease*sin(3*a+z*6)
                    tone = .94+.026*fold-.15*exp(-((z-1.37)/.18)**2)*abs(sx)**4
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
    fore.loft([(.854, wrist, -.104, .046, .052), (.865, wrist, -.098, .047, .054),
               (.887, wrist, -.094, .049, .054)], SEAM, 12)
    fore.loft([(.841, wrist, -.107, .037, .045), (.858, wrist, -.103, .043, .049)], CUFF, 10)
    palm = wrist*.98
    fore.loft([(.760, palm, -.132, .024, .043), (.783, palm, -.13, .028, .049),
               (.813, palm, -.12, .026, .045), (.84, wrist, -.107, .033, .038),
               (.862, wrist, -.10, .036, .042)], GLOVE, 10)
    # Three phalanges with a steeper curve on the ring finger and little finger.
    # Close the dominant hand around Ava's cup or Jules's vial.
    grip = side<0 and name in ('ava','jules')
    for j in range(4):
        y = -.164+j*.021
        z = .698+(.007, 0, .004, .014)[j]
        curl = (.052 if grip else .026) + j*.003
        fore.cord([(palm, y, .78), (palm, y-.005, .764),
                   (palm-side*.005, y-.007, .748), (palm-side*curl*.42, y-.01, z+.016),
                   (palm-side*curl*.86, y-.011, z+.005), (palm-side*curl, y-.01, z+.008)],
                  [.012, .011, .0106, .0101, .0084, .0034], GLOVE)
    fore.cord([(palm, -.15, .814), (palm-side*.017, -.174, .797),
               (palm-side*.029, -.182, .778), (palm-side*.036, -.182, .764),
               (palm-side*.039, -.179, .759)], [.015, .016, .013, .011, .006], GLOVE)
    fore.loft([(.843, wrist, -.107, .039, .046), (.848, wrist, -.104, .042, .049),
               (.853, wrist, -.104, .043, .05)], GLOVE, 12)
    fore.build(name+'_forearm'+suffix, upper, (elbow, .0, 1.12))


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
    body.loft([(1.448, 0, .0, .079, .080), (1.531, 0, -.004, .059, .061),
               (1.593, 0, -.019, .061, .06)], skin, 14)
    body.loft([(1.477, 0, 0, .101, .094), (1.509, 0, 0, .079, .078),
               (1.524, 0, -.001, .063, .064)], shirt_tint, 14)
    # Form a rolled stand collar and a dark curved placket underneath the lapels.
    shirt = [(1.492, .068, -.103), (1.469, .064, -.119), (1.443, .057, -.141),
             (1.413, .049, -.154), (1.364, .035, -.164), (1.324, .023, -.166),
             (1.296, .014, -.161), (1.265, .003, -.153)]
    for (z1, w1, y1), (z2, w2, y2) in zip(shirt, shirt[1:]):
        for side in (-1, 1):
            panel = [(0, y1-.003, z1), (0, y2-.003, z2), (side*w2, y2, z2), (side*w1, y1, z1)]
            body.face(panel if side>0 else panel[::-1], shirt_tint)
    body.cord([(0, y-.003, z) for z, _, y in shirt], .0025, '1e1a1b')
    body.cord([(0, -.182, .702), (0, -.155, .774), (0, -.131, .904), (0, -.128, 1.11),
               (0, -.134, 1.209), (0, -.146, 1.247)], .0027, SEAM)
    for side in (-1,1):
        body.cord([(side*.067,.015,1.519), (side*.068,-.044,1.514),
                   (side*.053,-.081,1.502), (side*.014,-.102,1.488),
                   (.004*side,-.118,1.47)], .0043, '20232b')
        body.cord([(side*.053,-.083,1.502), (side*.014,-.105,1.488),
                   (.004*side,-.121,1.47)], .0017, trim)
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

# Hair-only texture windows on the existing portraits. Mapping them onto the
# crown reuses the colour, part and specular streaks of each person's own hair.
HAIR_UV = {
    'mira': (157, 275, 21, 66), 'theo': (157, 262, 11, 39),
    'ava': (149, 278, 8, 61), 'max': (149, 255, 4, 25),
    'nina': (126, 231, 16, 53), 'jules': (155, 271, 7, 40),
}


def hairstyle(surface, uv, name):
    """Sculpt hair in the head mesh to share the existing draw call and albedo."""
    rng = Random(name)
    x1, x2, y1, y2 = HAIR_UV[name]
    wave = {'theo': .008, 'max': .007, 'nina': .012, 'jules': .014}.get(name, .006)
    curl = name in ('ava', 'jules')
    swept = name in ('max','nina','theo')
    # Rings turn around the head from hairline to crown. Offset the part
    # and roll the temple curls forward as they approach the cheek.
    rows = []
    shades = []
    count = 36
    for j in range(12):
        row = []
        t = j/11
        for i in range(count):
            a = 2*pi*i/count
            front = max(0, cos(a))
            back = max(0, -cos(a))
            part = exp(-((sin(a)-.29)/.18)**2) * front
            limit = (1.815 - .90*front**.72 + .88*back**.74
                     - .11*abs(sin(a)) - .11*part + .045*sin(7*a+.6))
            if name=='nina':
                limit += .15*front -.12*sin(a)*front
            if name=='max':
                limit -= .1*front
            b = (1-t)*limit + t*.041
            r = sin(b)
            # Vary the transition from root to crown and taper towards the neck.
            s = a + (.51 if swept else .3) * t
            flow = sin(s*12 + t*4) + .56*cos(s*21-t*2)
            body = (.61 + .22*flow + (.6*sin(t*16+a*4) if curl else 0))
            height = (.123 if name == "theo" else .131) + wave*body
            depth = .125 + wave*body
            width = .100 + wave*body
            z = 1.657 + height*cos(b) + wave*front*sin(t*pi)*.8
            x = width*r*sin(a)
            y = -.017 - depth*r*cos(a)
            if j == 0:
                # Feather each root into the forehead and temple.
                x *= .967
                y += .008*front
                z -= .004
            row.append(Vector((x,y,z)))
            # Drape colour left-to-right across the part and back down to
            # the nape. Vary root brightness for natural depth in shadow.
            u = .5 + .44*r*sin(a+t*.42) + .04*flow*r
            v = .5 + .45*r*cos(a+t*.42)
            uv.append(((x1+u*(x2-x1))/412, 1-(y1+v*(y2-y1))/412))
            shade = min(1, .68+.18*front+.14*body+.09*sin(11*s))
            shades.append((shade, shade, shade, 1))
        rows.append(row)
    base = len(surface.colors)
    surface.rings(rows,'ffffff')
    surface.colors[base:] = shades

    def lock(center, radii, roll):
        # Small curly clusters use the same texture window, wrapped about a
        # local centre. Each cluster occupies just a few rings at this scale.
        start = len(surface.verts)
        x, y, z = center
        rx, ry, rz = radii
        surface.oval(center, radii, 'ffffff', roll, n=7, m=5)
        for p in surface.verts[start:]:
            u = .5+.42*(p.x-x)/max(radii)
            v = .5+.42*(p.z-z)/max(radii)
            uv.append(((x1+u*(x2-x1))/412, 1-(y1+v*(y2-y1))/412))

    # Narrow overlapping curls carry the colour from a shared source patch
    # over the hairline. Keep the edges irregular at portrait distances.
    if name in ('max','nina','theo'):
        d = -1 if name=='nina' else 1
        for i in range(7):
            a = -.65+i*.18
            lock((d*.084*sin(a), -.097+.066*(1-cos(a))+.01*i/10,
                  1.751-.044*a*a+rng.uniform(-.003,.003)),
                 (.031, .016, .012), (.21,-d*.26+a*.93, .43*d))
    if name=='ava':
        for i in range(29):
            a=i*2.4
            z=i/14-1
            r=sqrt(max(0,1-z*z))
            size=rng.uniform(.029,.042)
            lock((.079*r*cos(a), .047+.076*r*sin(a), 1.816+.077*z),
                 (size,size,size), (a,z,0))
    elif name=='mira':
        for i in range(9):
            a=i*2*pi/9
            lock((.038*cos(a), .087+.037*sin(a), 1.763+.014*cos(a)),
                 (.037,.032,.051), (.32,.29,a))
    elif name=='jules':
        for i in range(21):
            a=i*2.4
            r=sqrt((i+.4)/21)
            lock((.086*cos(a)*r, -.023+.108*sin(a)*r, 1.781-.056*r*r),
                 (.022,.033,.023),(.18*cos(a),.29*sin(a),a*.35))
    elif name=='nina':
        # Rounded bob with an asymmetric crest and a soft inward turn.
        bob = []
        for j in range(9):
            row = []
            t = j/8
            for k in range(24):
                a = .92+(2*pi-1.84)*k/23
                p,q = sin(a), -cos(a)
                hem = 1.493+.04*abs(p) + .012*sin(10*a)
                z = hem + (1.775-hem)*t
                r = 1 + .05*sin(11*a+t*3) - .73*t**4 - .09*(1-t)**4
                row.append(Vector((.119*p*r, -.013+.128*q*r, z)))
                uv.append(((86+27*(.5+.45*sin(a*4+t)))/412, 1-(246-124*t)/412))
            bob.append(row)
        # Keep the face clear by omitting the closing edge on this open panel.
        start = len(surface.verts)
        surface.verts.extend(v for row in bob for v in row)
        surface.colors.extend([color('d5cfc9')]*(9*24))
        for j in range(8):
            for k in range(23):
                a = start+24*j+k
                surface.faces.append((a, a+1, a+25, a+24))


def hair(head, name, hair_tint, shine):
    """Loose tapered curls and strands that interrupt the silhouette."""
    rng=Random(name)
    if name in ('ava','mira'):
        for side in (-1,1):
            for j in range(3 if name == 'ava' else 2):
                points=[]
                for k in range(18):
                    t=k/17
                    r=min(1, 2.8*t)
                    a=j*1.9 + (14 if name=='ava' else 3.9)*t
                    points.append((side*(.068+.007*sin(a)+.023*r+.002*j),
                                   -.068-.015*r+.008*cos(a),
                                   1.723-t*(.103+.016*j)))
                head.cord(points,[.003*(1-.89*i/17) for i in range(18)],
                          shine if j==1 else hair_tint,4)
    if name in ('theo', 'max'):
        # Taper the sideburns just ahead of each ear.
        for side in (-1, 1):
            for i in range(4):
                t = i/3
                head.cord([(side*.079,-.079+.019*t,1.716),
                           (side*.094,-.064+.017*t,1.689),
                           (side*.095,-.05+.012*t,1.664),
                           (side*.094,-.043+.008*t,1.649+.007*sin(i*4))],
                          [.003,.005,.003,.0004],shine if i==0 else hair_tint,4)
    if name in ('theo','max','nina'):
        side = -1 if name=='nina' else 1
        for j in range(4):
            a = rng.uniform(.003, .013)
            t = j/4
            points = []
            for i in range(12):
                u=i/11
                x=(-.068+.164*u)*side
                h=1.720+a+.022*sin(3.6*u)-.047*u**3+.013*t
                if name=='max' and j%4==1:
                    h-=.031*u
                points.append((x,-.071-.038*sin(u*3.4)+.018*u**3+.002*t,h))
            head.cord(points,[.0019*(1-.95*(i/11)**3) for i in range(12)],
                      shine if j%4==0 else hair_tint,4)
    if name=='jules':
        for i in range(6):
            x=(i-2.5)*.025
            head.cord([(x, -.081, 1.758), (x+.009, -.115, 1.742),
                       (x+.011, -.124, 1.723+abs(x)*.27)],
                      [.008, .009, .001],hair_tint,6)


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


def sculpt_face(root, name):
    """Continuous chin-to-crown surface. Concentrate rings at the lips and nose."""
    male = name in ('max', 'jules', 'theo')
    jaw = 1 if male else .92
    # Height, half-width, sagittal centre and radius.
    sections = [
        (1.518, .017, -.085, .020), (1.524, .035, -.074, .045),
        (1.536, .055*jaw, -.049, .075), (1.55, .07*jaw, -.039, .088),
        (1.562, .076*jaw, -.034, .090), (1.578, .082*jaw, -.030, .096),
        (1.60, .083*jaw, -.028, .097), (1.615, .086, -.026, .100),
        (1.63, .09, -.023, .102), (1.645, .091, -.022, .103),
        (1.655, .091, -.021, .103), (1.671, .091, -.019, .108),
        (1.69, .091, -.018, .106), (1.715, .087, -.015, .101),
        (1.74, .078, -.012, .088), (1.763, .057, -.01, .066),
        (1.78, .026, -.01, .027)
    ]
    heights = [z for z, *_ in sections] + [
        1.543, 1.569, 1.573, 1.5775, 1.5785, 1.582, 1.586, 1.592, 1.604, 1.608,
        1.612, 1.619, 1.624, 1.636, 1.641, 1.65, 1.659, 1.665, 1.68, 1.701
    ]
    cx, gap, eye, nose, lips, chin, hairline, slope = LANDMARKS[name]
    rows, coords, mandible, tint = [], [], [], []
    for z in sorted(heights):
        width, mid, depth = (interpolate(z, [(s[0], s[k]) for s in sections])
                              for k in range(1, 4))
        v = interpolate(z, [(1.518, chin-2), (1.578, lips), (1.606, nose),
                            (1.65, eye), (1.735, hairline), (1.78, 6)])
        row = []
        # The back of the skull needs fewer vertices than the nasal bridge.
        for i in range(56):
            a = (i-22)*pi/44 if i<=44 else pi/2+(i-44)*pi/12
            x = width*sin(a)
            y = mid - depth*cos(a)
            # Build a thin recessed line at the lip seam. Its connected edges
            # follow the cheeks and chin when the speech shape key opens.
            mouth = exp(-(x/.026)**4) if i<=44 else 0
            if i<=44:
                def bulge(height, centre, w, h):
                    return exp(-((z-height)/h)**2 - ((abs(x)-centre)/w)**2)
                # Malar and orbital structure, eyelids, brow ridges.
                y -= (.008*bulge(1.629,.05,.027,.019)
                      -.008*bulge(1.654,.037,.024,.015)
                      +.006*bulge(1.65,.037,.016,.008)
                      +.005*bulge(1.671,.033,.031,.011)
                      +.003*bulge(1.65,.064,.015,.021)
                      +.003*bulge(1.687,.013,.04,.02))
                # Bridge, tip, alae and the transition to the philtrum.
                alar = 1.16 if name in ('ava','mira') else 1
                y -= (.016*bulge(1.633,0,.012,.027)
                      +.020*bulge(1.614,0,.014*alar,.011)
                      +.012*bulge(1.612,.016*alar,.007,.007)
                      +.004*bulge(1.592,.006,.004,.009))
                y -= (.004*bulge(1.582,.006,.020,.004)
                      +.005*bulge(1.573,0,.022,.005)
                      +.005*bulge(1.544,0,.025,.012)
                      -.003*bulge(1.58,.033,.007,.01))
            corner = min(1, abs(x)/.032)**2 * exp(-((z-1.578)/.012)**2) * mouth
            row.append(Vector((x, y + (.0015*mouth if z == 1.578 else 0), z+.005*corner)))
            # Fold darkens inside the mouth, beside the nostrils and under the jaw.
            dark = .22*max(0, 1-(z-1.518)/.03)
            if z == 1.578:
                dark += .87*mouth
            elif i<=44:
                dark += .28*bulge(1.606,.012,.006,.004)
            tint.append((1-dark, 1-dark, 1-dark, 1))
            jaw = max(0, cos(a))**2 * min(1, max(0, (1.582-z)/.042))
            opening = mouth * min(1, max(0, (1.5785-z)/.001))
            mandible.append(Vector((0, .002*jaw, -.004*jaw-.008*opening*(1-jaw))))
            # Seam goes behind the ears, under the hair. Keep the shading on
            # the jaw independent of bright background pixels around each neck.
            # Angle the seam towards the ear. Spend the side's UV space
            # on the cheek rather than stretching the silhouette out to
            # the edge of the frame. Behind the ears the seam meets at the nape.
            q = min(1, abs(a)*2/pi)
            side = (1 if i<50 and a>0 else -1)
            weight = min(1, max(0, (q-.44)/.56))
            cheek = interpolate(z, [(1.518, 25), (1.55, 54), (1.619, 71), (1.78, 68)])
            du = (1-weight)*x*gap/.076 + weight*side*cheek
            vv = v + ((nose+eye)/2-v)*weight**2*.81
            u = cx + du - slope*(vv-eye)
            coords.append((u/412, 1-(vv+du*slope)/412))
        rows.append(row)
    surface = Part()
    surface.rings(rows, 'ffffff')
    surface.colors = tint
    hairstyle(surface, coords, name)
    mat = bpy.data.materials.new(name+' complexion')
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .66
    texture = tree.nodes.new('ShaderNodeTexImage')
    texture.image = bpy.data.images.load(str(DEST.parent / 'portraits' / (name+'.webp')))
    tree.links.new(texture.outputs['Color'], bsdf.inputs['Base Color'])
    skull = surface.build(name+'_head', root, (0, -.02, 1.528), mat)
    skull.shape_key_add(name='Basis')
    syllable = skull.shape_key_add(name='Jaw')
    for point, movement in zip(syllable.data, mandible):
        point.co += movement
    mesh = skull.data
    uv = mesh.uv_layers.new(name='Portrait')
    for loop in mesh.loops:
        uv.data[loop.index].uv = coords[loop.vertex_index]
    return skull


def face(root, name, skin, lip, hair_tint, shine, trim):
    skull = sculpt_face(root, name)
    head = Part()
    for d in (-1, 1):
        # Catchlights just in front of the two corneas. Keep them behind
        # the moving upper lids so blinks conceal the highlight.
        head.oval((d*.038-.002, -.116-d*.0008, 1.6515),
                  (.0013,.0014,.0013), 'ffead3', n=5, m=4)
        head.oval((d*.091, -.023, 1.629), (.013, .018, .032), skin, n=10, m=7)
        head.oval((d*.102, -.028, 1.632), (.003, .01, .018), lip, n=8, m=5)
        head.cord([(d*.102, -.034, 1.619), (d*.105, -.023, 1.629),
                   (d*.102, -.025, 1.646), (d*.098, -.039, 1.642)], .0027, skin)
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
                head.cord([(d*.012,-.142,1.664),(d*.016,-.14,1.643),
                           (d*.026,-.135,1.635),(d*.055,-.129,1.636),
                           (d*.071,-.124,1.643),(d*.079,-.113,1.66)],
                          .0011, 'a6b0b1', 4)
            else:
                rim = []
                for i in range(17):
                    theta = i*pi/8
                    r = .038 + .029*cos(theta)
                    rim.append((d*r, -.144 + .25*r, 1.648 + .022*sin(theta)))
                head.cord(rim, .0011, metal, 4)
                head.cord([(0,-.15,1.656),(d*.011,-.142,1.655)],.0012,metal,4)
    hair(head, name, hair_tint, shine)
    head.build(name+'_hair', skull, (0, -.02, 1.528), SATIN)
    # Adjustable lids sit on the eye sockets and close from the upper lash line.
    lids = Part()
    # Account for the shadow beneath the orbital ridge under task lights.
    lid_tint = {'theo':'995f46', 'ava':'4b2822', 'mira':'743c2b',
                'max':'8e5a42', 'jules':'784731', 'nina':'a6664f'}[name]
    for d in (-1, 1):
        lids.oval((d*.038, -.114, 1.65), (.020, .0055, .0082), lid_tint, (0,0,d*.41), n=12, m=6)
        lids.cord([(d*.021, -.125, 1.648), (d*.038, -.119, 1.645),
                   (d*.055, -.111, 1.649)], [.0004,.001,.0004], hair_tint, 5)
    lid = lids.build(name+'_lids', skull, (0, -.11, 1.658), SATIN)
    # In the bind pose, tuck the lash line under the brow. At runtime it
    # advances and opens out over the eye for the duration of the blink.
    lid.scale.z = .001
    lid.location.y += .018
    # A subtle reduction brings the head to an adult seven-and-a-half-head ratio.
    skull.scale = (.922, .93, .957)


def person(data):
    name, scale, width, skin, lip, hair_tint, shine, trim = data
    root = node(name)
    root.scale = (scale,)*3
    coat(root, name, width, skin, trim)
    face(root, name, skin, lip, hair_tint, shine, trim)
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
