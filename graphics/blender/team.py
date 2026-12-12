"""Build FUSE lab staff: blender -b -t 3 --factory-startup --python graphics/blender/team.py
Pass -- --preview to render the lineup or -- --preview --overhead to inspect the
moving joints in a raised camera view. Uses Blender's bundled glTF exporter.

All design coordinates are in metres, -Y forward, +Z up. Each rigid segment
has a neutral local transform with its origin at its joint. The glTF exporter
converts the assembly to +Z forward, +Y up for the lab's animation controller.
"""
import bpy
from mathutils import Vector, Euler
from math import sin, cos, pi, sqrt
from pathlib import Path
from random import Random
import sys

DEST = Path(__file__).resolve().parents[2] / 'assets/lab/team.glb'
scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
WHITE, SEAM, EDGE, SNOW = 'e8edf2', 'bdc8d2', '92a3ae', 'fbfdff'
SHIRT, PANT, BOOT, RUBBER = '314055', '29313c', '161c24', '4b5562'
GLOVE, CUFF, ALLOY = '88bad4', '6697b9', 'a7b5be'
BLACK, EYE = '15151c', '352322'
OVAL_LIMIT = 1.49  # Leave a small cap to avoid zero-area triangles at each pole.
PEOPLE = [
    # name, height scale, shoulder factor, complexion, lips, hair, highlights, team trim
    ('mira', .947, .91, 'a86649', '854536', '26191a', '48302b', 'e03933'),
    ('theo', 1.033, 1.08, 'e5aa86', 'ae6658', '97643b', 'c99660', 'b78b40'),
    ('ava', .974, .94, '754532', '562827', '20191a', '39282a', 'f2a429'),
    ('max', 1.01, 1.02, 'd79c72', 'a15f50', '16181b', '34353c', '00a6a7'),
    ('nina', .942, .94, 'f0b794', 'a6544f', '7d3729', 'af5638', '3564ce'),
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
LED = material('Pipette lights', .35, glow=1.6)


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
    sleeve.loft([(1.077, elbow, -.003, .052, .061), (1.111, elbow, .001, .060, .069),
                 (1.146, elbow, .008, .066, .07), (1.166, elbow, .008, .061, .068),
                 (1.20, elbow, .006, .061, .072), (1.298, shoulder*1.16, .0, .065, .078),
                 (1.38, shoulder*1.10, -.008, .073, .084), (1.438, shoulder, -.009, .073, .082),
                 (1.477, shoulder*.98, -.009, .054, .064),
                 (1.495, shoulder*.91, -.008, .024, .032)], WHITE, 12, .025)
    # Band of colour on a small woven seam label.
    if side == 1:
        sleeve.cord([(shoulder*1.1+.071, -.029, 1.395),
                     (shoulder*1.1+.075, -.006, 1.396),
                     (shoulder*1.1+.071, .018, 1.397)], .006, trim, 6)
    upper = sleeve.build(name+'_arm'+suffix, root, (shoulder, -.01, 1.428))
    fore = Part()
    fore.loft([(.864, wrist, -.099, .046, .053), (.883, wrist, -.09, .049, .054),
               (.915, wrist, -.079, .051, .053), (.93, wrist, -.072, .057, .06),
               (.95, wrist, -.062, .053, .057), (1.031, wrist, -.031, .061, .068),
               (1.079, elbow, -.013, .057, .063), (1.101, elbow, -.003, .063, .074),
               (1.114, elbow, -.009, .059, .064), (1.142, elbow, -.009, .047, .059)],
              WHITE, 12, .031)
    fore.loft([(.854, wrist, -.104, .046, .052), (.865, wrist, -.098, .047, .054),
               (.887, wrist, -.094, .049, .054)], SEAM, 12)
    fore.loft([(.841, wrist, -.107, .037, .045), (.858, wrist, -.103, .043, .049)], CUFF, 10)
    palm = wrist*.98
    fore.loft([(.760, palm, -.132, .024, .043), (.783, palm, -.13, .028, .049),
               (.813, palm, -.12, .026, .045), (.84, wrist, -.107, .033, .038),
               (.862, wrist, -.10, .036, .042)], GLOVE, 10)
    for j in range(4):
        y = -.164+j*.021
        z = .698+(.007, 0, .004, .014)[j]
        fore.cord([(palm, y, .778), (palm-side*.005, y-.009, .738),
                   (palm-side*.022, y-.012, z+.005), (palm-side*.027, y-.014, z)],
                  [.012, .011, .009, .004], GLOVE)
    fore.cord([(palm, -.15, .814), (palm-side*.017, -.179, .791),
               (palm-side*.029, -.185, .759), (palm-side*.030, -.185, .754)],
              [.014, .016, .011, .005], GLOVE)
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
    body.loft([(z, 0, y, w*width*ease(z), d) for z, w, d, y in profile], WHITE, 24, .023, power=.86)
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
    shirt = [(1.489, .065, -.094), (1.443, .055, -.129), (1.413, .049, -.151),
             (1.364, .035, -.162), (1.324, .023, -.165), (1.265, .003, -.153)]
    for (z1, w1, y1), (z2, w2, y2) in zip(shirt, shirt[1:]):
        body.face([(-w1, y1, z1), (-w2, y2, z2), (w2, y2, z2), (w1, y1, z1)], shirt_tint)
    body.cord([(0, -.182, .702), (0, -.155, .774), (0, -.131, .904), (0, -.128, 1.11),
               (0, -.134, 1.209), (0, -.164, 1.31)], .0027, SEAM)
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
    # ID badge and lanyard clip, with coloured band and small simulated print.
    def badge(x1, x2, z1, z2, c, offset=0):
        body.face([(x*width, -.185+.30*x-offset, z) for x, z in
                   ((x1, z1), (x2, z1), (x2, z2), (x1, z2))], c)
    badge(.066, .152, 1.229, 1.323, EDGE)
    badge(.07, .148, 1.233, 1.32, SNOW, .002)
    badge(.07, .148, 1.291, 1.32, trim, .004)
    badge(.098, .119, 1.31, 1.337, ALLOY, .006)
    badge(.077, .103, 1.249, 1.281, SHIRT, .004)
    for j in range(3):
        badge(.109, .141-j*.005, 1.272-.009*j, 1.276-.009*j, EDGE, .005)
    for j in range(2):
        body.cord([(-(.108+.017*j)*width, -.127, 1.267), (-(.108+.017*j)*width, -.141, 1.322)],
                  .0055, trim if j else SHIRT)
    body.build(name+'_coat', root, (0, 0, 0))

def hair(head, name, hair_tint, shine):
    rng = Random(name)
    # Scalp arcs vary in height at the forehead, temples, ears and nape.
    crown = []
    for j in range(10):
        row = []
        for i in range(20):
            a = 2*pi*i/20
            brow = max(0, cos(a))**1.3
            limit = 1.968 - 1.023*brow + .56*max(0, -cos(a))
            angle = .09 + (limit-.09)*(9-j)/9
            r = sin(angle)
            row.append(Vector((.106*r*sin(a), -.018-.129*r*cos(a), 1.66+.139*cos(angle))))
        crown.append(row)
    head.rings(crown, hair_tint)

    if name == 'ava':
        # Sculpted curl clusters narrowing at the hair tie.
        head.oval((0, .052, 1.796), (.095, .095, .069), hair_tint, n=12, m=7)
        head.oval((0, .074, 1.852), (.109, .106, .092), hair_tint, n=13, m=7)
        for j in range(54):
            a = 2*pi*j/1.618034
            z = j/27 - 1
            r = sqrt(1-z*z)
            center = (.102*r*cos(a), .078+.104*r*sin(a), 1.85+.09*z)
            radius = rng.uniform(.021, .037)
            head.oval(center, (radius, radius*.93, radius), rng.choice([shine, hair_tint, hair_tint, '2e2220']),
                      (a, z, 0), n=7, m=5)
        for j in range(11):
            a = (j-5)*.19
            head.cord([(.087*sin(a), -.102*cos(a), 1.74-.056*a*a),
                       (.097*sin(a), -.061*cos(a), 1.782-.032*a*a),
                       (.065*sin(a), .024, 1.799-.02*a*a)],
                      [.003, .008, .002], shine if j%3 else hair_tint, 5)
    elif name == 'mira':
        # Combed hair from a centre part to a twisted high bun.
        head.oval((0, .076, 1.756), (.079, .064, .021), '9f2f29', (-.34, 0, 0))
        head.oval((0, .096, 1.795), (.085, .085, .08), hair_tint, n=16, m=9)
        for i in range(9):
            a = i*.69
            head.oval((.055*cos(a), .096+.054*sin(a), 1.797), (.029, .028, .068),
                      hair_tint if i%3 else '382521', (.13, .27, a), n=7, m=6)
        for d in (-1, 1):
            for j in range(7):
                b = j/6
                head.cord([(d*.009, -.112+.123*b, 1.742+.05*sin(b*1.9)),
                           (d*(.062+.026*b), -.091+.083*b, 1.739+.025*b),
                           (d*(.097-.04*b), -.025+.08*b, 1.71+.046*b),
                           (d*.068, .053, 1.732), (d*.027, .096, 1.772)],
                          [.002, .009, .011, .01, .004], shine if j%4==1 else hair_tint, 6)
            head.cord([(d*.083, -.068, 1.706), (d*.087, -.066, 1.672),
                       (d*.083, -.064, 1.632)], [.008, .004, .001], hair_tint)
    elif name == 'nina':
        # Rounded side-part bob with curved tips following the jaw.
        for j in range(18):
            a = 1.02+(2*pi-2.04)*j/17
            p = sin(a)
            q = -cos(a)
            h = 1.519 + .044*abs(p) + rng.uniform(-.01, .01)
            head.cord([(-.037, .0, 1.775), (.088*p, -.02+.095*q, 1.738),
                       (.099*p, -.01+.113*q, 1.648), (.096*p, .003+.106*q, h+.027),
                       (.087*p, -.002+.094*q, h)],
                      [.03, .03, .026, .023, .011], shine if j%4==0 else hair_tint, 8)
        for i in range(6):
            t = i/5
            head.cord([(-.057, -.051, 1.766), (-.021, -.092+.074*t, 1.754+.026*t),
                       (.059, -.1+.066*t, 1.736+.034*t), (.098, -.066+.051*t, 1.68+.028*t),
                       (.101, -.052+.03*t, 1.601)], [.005, .019, .024, .019, .003],
                      shine if i in (1, 5) else hair_tint, 7)
    elif name == 'jules':
        for i in range(23):
            a=i*2.4
            r=sqrt((i+.5)/23)
            head.oval((.083*cos(a)*r, -.039+.09*sin(a)*r, 1.783-.061*r*r),
                      (.029, .041, .027), hair_tint if i%3 else shine,
                      (.18*cos(a), .29*sin(a), a*.35), n=8, m=6)
        for i in range(5):
            x=(i-2)*.026
            head.cord([(x, -.092, 1.76), (x+.009, -.119, 1.744),
                       (x+.015, -.122, 1.712+abs(x)*.38)],
                      [.019, .014, .001], hair_tint if i%2 else shine)
    else:
        # Sculpt a side part and bend individual locks from the temple to the crown.
        def comb(a, b, lift):
            return (.105*sin(a)*cos(b)-.004, -.018+.124*sin(b),
                    1.657+.132*cos(a)*cos(b)+lift)
        for j in range(15):
            t = j/14
            b=-.98+1.7*t
            h=.011+.002*sin(t*pi)
            stripe = shine if j%4==2 and name=='theo' else hair_tint
            head.cord([comb(-1.05, b+.22, .0), comb(-.62, b+.06, h*.42),
                       comb(-.25, b, h*.8), comb(.16, b-.012, h),
                       comb(.61, b+.026, h*.67), comb(1.04, b+.11, .004),
                       comb(1.41, b+.22, 0)], [.005, .012, .014, .015, .014, .01, .002], stripe, 7)
        for j in range(5):
            t=j/5
            head.cord([(-.064, -.089, 1.719), (-.042, -.123+.036*t, 1.738+.031*t),
                       (-.006, -.132+.031*t, 1.734+.032*t), (.046, -.118+.026*t, 1.717+.031*t),
                       (.077, -.093, 1.687+.015*t)], [.005, .012, .013, .01, .002],
                      shine if j==3 and name=='theo' else hair_tint, 8)


def face(root, name, skin, lip, hair_tint, shine, trim):
    head = Part()
    male = name in ('max', 'jules', 'theo')
    jaw = 1 if male else .9
    # Jaw, cheekbones, recessed eye sockets, forehead, skull.
    head.loft([(1.52, 0, -.076, .022, .029), (1.532, 0, -.054, .047*jaw, .060),
               (1.554, 0, -.037, .072*jaw, .082), (1.584, 0, -.032, .082, .091),
               (1.617, 0, -.027, .091, .101), (1.635, 0, -.026, .094, .104),
               (1.654, 0, -.023, .093, .102), (1.674, 0, -.024, .093, .107),
               (1.706, 0, -.021, .090, .101), (1.732, 0, -.017, .077, .089),
               (1.76, 0, -.02, .049, .064), (1.781, 0, -.02, .02, .022)], skin, 20, power=.88)
    head.loft([(1.603, 0, -.127, .010, .005), (1.61, 0, -.138, .016, .015),
               (1.618, 0, -.14, .014, .016), (1.639, 0, -.13, .009, .011),
               (1.668, 0, -.121, .011, .008)], skin, 9)
    for side in (-1, 1):
        d=side
        head.oval((d*.092, -.023, 1.629), (.014, .021, .033), skin, n=8, m=6)
        head.oval((d*.102, -.028, 1.632), (.005, .01, .018), lip, n=7, m=5)
        if not male:
            head.oval((d*.097, -.038, 1.606), (.005, .005, .005), trim, n=6, m=4)
        head.oval((d*.012, -.134, 1.611), (.008, .01, .006), skin, n=7, m=4)
        head.oval((d*.01, -.143, 1.607), (.004, .003, .0017), lip, n=6, m=4)
        eye_x = d*.038
        head.oval((eye_x, -.1205, 1.65), (.016, .0048, .0056), 'ecded3', (0, -d*.065, d*.34))
        head.oval((eye_x, -.125, 1.65), (.0065, .0025, .0056),
                  '536273' if name in ('nina', 'theo') else EYE, (0, 0, d*.32), n=7, m=5)
        head.oval((eye_x, -.127, 1.65), (.0038, .0015, .0039), BLACK, (0, 0, d*.32), n=6, m=4)
        head.oval((eye_x-.002, -.128, 1.652), (.001, .001, .001), SNOW, n=5, m=4)
        head.cord([(d*.02, -.126, 1.649), (d*.032, -.126, 1.656), (d*.043, -.123, 1.657),
                   (d*.057, -.116, 1.652)], [.001, .002, .002, .001], hair_tint, 5)
        head.cord([(d*.013, -.132, 1.673), (d*.032, -.129, 1.675),
                   (d*.048, -.123, 1.676), (d*.065, -.11, 1.669)],
                  [.002, .0047 if male else .0035, .0038, .0009], hair_tint, 5)
    smile = .005 if name in ('mira', 'max', 'ava', 'jules') else .002
    head.cord([(-.026, -.118, 1.581+smile), (-.011, -.125, 1.578),
               (0, -.126, 1.578), (.011, -.125, 1.578), (.026, -.118, 1.582+smile)],
              [.001, .004, .0045, .004, .001], lip, 6)
    for d in (-1, 1):
        head.cord([(0, -.125, 1.583), (d*.009, -.125, 1.584), (d*.024, -.119, 1.582+smile)],
                  [.002, .003, .001], lip, 6)
    if name in ('theo', 'jules'):
        beard = '885534' if name=='theo' else '714734'
        for d in (-1, 1):
            head.cord([(d*.088, -.048, 1.654), (d*.081, -.056, 1.59),
                       (d*.064, -.081, 1.561), (d*.039, -.103, 1.545), (0, -.107, 1.538)],
                      [.006, .013, .019, .021, .024] if name=='theo' else [.005, .009, .011, .014, .015],
                      beard, 8)
            head.cord([(d*.001, -.124, 1.594), (d*.018, -.122, 1.593), (d*.032, -.114, 1.584),
                       (d*.04, -.104, 1.559)], [.003, .006, .005, .002], beard, 6)
    hair(head, name, hair_tint, shine)
    if name in ('max', 'nina'):
        frame = '182128' if name=='max' else '244b91'
        for d in (-1, 1):
            rim=[]
            for j in range(17):
                a = 2*pi*j/16
                x = .04 + .033*sin(a)
                rim.append((d*x, -.144+.164*x, 1.65+.023*cos(a)))
            head.cord(rim, .003, frame, 6)
            head.cord([(d*.071, -.131, 1.65), (d*.095, -.084, 1.65), (d*.098, -.016, 1.652)],
                      .0035, frame, 5)
        head.cord([(-.01, -.144, 1.656), (0, -.147, 1.659), (.01, -.144, 1.656)], .0028, frame)
    head.build(name+'_head', root, (0, -.02, 1.528), SATIN)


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
    # Flush removable access panel around the charging indicator
    body.oval((0, -.151, .474), (.066, .018, .066), SEAM, n=14, m=8)
    body.oval((0, -.16, .474), (.057, .012, .057), SHIRT, n=14, m=8)
    body.oval((0, -.167, .474), (.041, .012, .041), BOOT, n=14, m=8)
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
        joint=upper.build('pipette_arm'+label, root, (d*.182, 0, .51), CASE)
        hand=Part()
        hand.oval((d*.23, -.016, .31), (.041, .045, .042), BOOT)
        hand.cord([(d*.23, -.016, .31), (d*.232, -.102, .238)], .032, SHIRT, 10)
        hand.cord([(d*.23, -.031, .287), (d*.232, -.043, .276),
                   (d*.234, -.086, .243), (d*.232, -.10, .234)],
                  [.041, .048, .044, .032], WHITE, 12)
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
    head = brain.build('pipette_head', root, (0, 0, .666), CASE)
    vis = Part()
    vis.loft([(z, 0, -.118, w, h) for z, w, h in [
        (.721, .132, .06), (.738, .177, .085), (.768, .213, .099), (.802, .225, .104),
        (.918, .225, .104), (.942, .215, .102), (.968, .199, .092),
        (.981, .162, .077), (.988, .111, .063)]], '0e1927', 24, power=.86)
    vis.build('pipette_visor', head, (0, 0, .86), VISOR)
    lights = Part()
    for d in (-1, 1):
        lights.oval((d*.079, -.217, .849), (.021, .012, .039), 'beff51', (0, 0, d*.146), n=12, m=8)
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


for person_data in PEOPLE:
    person(person_data)
robot()
DEST.parent.mkdir(exist_ok=True, parents=True)
bpy.ops.export_scene.gltf(filepath=str(DEST), export_format='GLB', export_animations=False,
                          export_texcoords=False, export_extras=False, export_yup=True,
                          export_vertex_color='ACTIVE')
if '--preview' in sys.argv:
    preview()
