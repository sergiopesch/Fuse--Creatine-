"""Fit the neutral head in millimetres before building lips, teeth and morphs.

Adapted from Humanoit src/head/cheek-volume.js and src/head/jaw.js
(MIT, Avetis Zakharyan and Humanoit contributors, see
assets/vendor/humanoit-LICENSE.txt). FUSE landmarks have a different origin,
scale and axis order. These are artistic offsets to the six original scans.
"""
from math import cos, sin, tanh

# Lower cheek, malar support, upward transfer, boundary height, then
# maxilla, mandible and pitch. Positive pitch drops the chin.
SHAPE = {
    'mira':  (.18, .56, .41, .39, -.11,  .15, -.30),
    'theo':  (-.29, .43, .21, -.32, .19,  .51, -.17),
    'ava':   (.39, .68, .27, .25, .25, -.09, -.36),
    'max':   (.32, .48, -.18, -.08, -.29, -.19, -.39),
    'nina':  (-.15, .50, .31, -.23, -.15,  .27, -.13),
    'jules': (-.38, .62, .24, .13, .12,  .61, .18),
}
STEP, COLS, ROWS = 2.5, 41, 33


def ease(x):
    t = min(1, max(0, x))
    return t*t*(3-2*t)


def window(x, lo, hi, width):
    return ease((x-lo)/width)*ease((hi-x)/width)


def distribute(weights, volume, length):
    # Pressure over a springy sheet held still around the perimeter.
    # Normalize after relaxation to conserve the requested volume in mm³.
    h = weights.copy()
    k = (length/STEP)**2
    for _ in range(26):
        for y in range(1, ROWS-1):
            for i in range(y*COLS+1, (y+1)*COLS-1):
                neighbours = h[i-1]+h[i+1]+h[i-COLS]+h[i+COLS]
                h[i] = (weights[i]+k*neighbours)/(1+4*k)
    pressure = volume/(STEP**2*sum(h))
    return [x*pressure for x in h]


def cheek_field(buccal, malar, transfer, boundary):
    pockets = [[0.]*(COLS*ROWS) for _ in range(4)]
    for y in range(1, ROWS-1):
        v = STEP*y-85
        for x in range(1, COLS-1):
            u = STEP*x-35
            h = v+44-.34*u-7*boundary
            guard = window(v, -81, -8, 12)*window(u, -32, 63, 15)
            for layer, (dx, dy) in zip(pockets, (
                ((u-19)/41, (h+16)/27), ((u+1)/30, (h-12)/21),
                ((u-14)/32, (h-10)/19), ((u-6)/31, (h+16)/22)
            )):
                layer[x+y*COLS] = guard*max(0, 1-dx*dx-dy*dy)**2
    volumes = (7800*buccal, 1900*malar, 1400*transfer, -1400*transfer)
    layers = [distribute(*args) for args in zip(pockets, volumes, (4.1, 3.7, 3.5, 3.5))]
    return [sum(column) for column in zip(*layers)]


def cheek_at(field, x, y, z):
    u = .72*(x-49)-.694*(z-94)
    gate = ease((x-25)/12)*ease((z-40)/18)*window(y, -84, -7, 14)*window(u, -34, 63, 16)
    if not gate:
        return 0.
    a, b = (u+35)/STEP, (y+85)/STEP
    i = int(a)+int(b)*COLS
    s, t = a-int(a), b-int(b)
    lo = (1-s)*field[i]+s*field[i+1]
    hi = (1-s)*field[i+COLS]+s*field[i+COLS+1]
    return gate*((1-t)*lo+t*hi)


def fit_portrait(name, points):
    *cheeks, upper, lower, pitch = SHAPE[name]
    field = cheek_field(*cheeks)
    c, s = cos(.046*pitch)-1, sin(.046*pitch)
    relation = tanh(.55*(lower-upper))
    # The eye midpoint is 94 mm ahead of the neck pivot. Preserve the
    # asymmetry of the measured samples when sampling the shared field.
    for p in points[:468]:
        x, y, z = abs(p.x)*1000, (p.z-1.65)*1000, (-p.y-.02)*1000
        cheek = cheek_at(field, x, y, z)
        p.x += (.00053 if p.x>0 else -.00053)*cheek
        p.y -= .000848*cheek
        support = window(-y, 12, 143, 34)*ease((z-31)/50)*ease((77-x)/30)
        jaw = ease((-y-51)/26)
        mouth = ease((z-72)/37)*window(-y, 33, 105, 20)*ease((48-x)/21)
        advance = 1.65*(upper+lower)+(1.5*jaw-.75)*relation
        advance += 2.25*(1-mouth)*(jaw*lower+(1-jaw)*upper)
        p.z += .001*support*(c*(y+36)-s*(z-34))
        p.y -= .001*support*(advance+s*(y+36)+c*(z-34))


def socket_shade(points, triangles, palette):
    """Two-ring horizon occlusion from Humanoit's src/portrait/periocular.js.

    Bake at rest, before adding the moving cornea. Use triangle winding
    and the actual nasal bridge so each socket gets its own soft shadow.
    """
    neighbours = [set() for _ in palette]
    normals = [p*0 for p in points[:len(palette)]]
    for face in triangles:
        a, b, c = (points[i] for i in face)
        normal = (b-a).cross(c-a)
        for i in face:
            neighbours[i].update(face)
            normals[i] += normal
    for i, ring in enumerate(neighbours):
        p = points[i]
        radius = ((abs(p.x)-.038)/.027)**2+((p.z-1.65)/.020)**2
        mask = ease((1.1-radius)/.7)*ease((-p.y-.09)/.023)
        if not mask:
            continue
        samples = set().union(*(neighbours[j] for j in ring))-{i}
        normal = normals[i].normalized()
        horizon = sum(max(0, normal.dot((points[j]-p).normalized())-.035) for j in samples)
        shade = mask*min(1, 3.15*horizon/max(1, len(samples)))
        # The source portraits already have some studio lighting.
        palette[i] = (1-.17*shade, 1-.22*shade, 1-.21*shade, 1)
