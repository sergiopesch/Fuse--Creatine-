"""Fit the neutral head in millimetres before building lips, teeth and morphs.

Adapted from Humanoit src/head/cheek-volume.js and src/head/jaw.js
with the section bands from src/survey/neck.js and the lateral neck
taper from src/head/anatomy.js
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


def band(y, centre, radius):
    """Cubic section influence with continuous slope at both boundaries."""
    t = abs(y-centre)/radius
    if t>=2:
        return 0
    return (1-1.5*t*t+.75*t*t*t) if t<1 else .25*(2-t)**3


# Upper nape inset, lower neck ease and trapezius lift, in millimetres.
NECK = {'mira': (4,1,4), 'ava': (6,0,5), 'nina': (6,1,4),
        'theo': (9,3,8), 'max': (8,1,6), 'jules': (7,2,7)}


def fit_neck(name,v):
    """Keep the nape underneath the turning skull, clear of the ear roots."""
    upper,lower,_ = NECK[name]
    x,y,z = abs(v.x)*1000, v.y*1000, v.z*1000
    rear = ease((y+30)/52)
    side = ease((x-12)/30)*ease((87-x)/20)*ease((y+43)/24)*ease((60-y)/40)
    # The throat meets the jaw below the occiput. Tighten the upper
    # sides independently from the throat and leave the collar pinned.
    v.x *= 1+side*(.04*band(z,1502,20)-.052*band(z,1571,35))
    v.y -= .001*rear*(upper*band(z,1578,42)+3*band(z,1543,32)-lower*band(z,1505,23))
    v.y -= .002*band(z,1575,39)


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


# Humanoit src/head/{ocular,lip-shape,smile}.js, adapted to our two
# measured lash curves and mouth seam. Positive y points up, z forward.
# Lid opening, hood, crease, lower pad, upper / lower lip, smile bias.
FEATURES = {
    'mira':  (-.62, .18, .67, .36, .36, .45,  .14),
    'theo':  ( .29, .56, .29, .67, .18, .26, -.22),
    'ava':   (-.16, .24, .63, .34, .48, .38, -.08),
    'max':   ( .29, .61, .15, .44, .29, .27,  .08),
    'nina':  (-.14, .37, .43, .53, .18, .32, -.13),
    'jules': ( .21, .26, .64, .47, .28, .34,  .22),
}


def fit_orbits(name, points, lashes, interpolate):
    from math import exp
    aperture, hood, crease, pad = FEATURES[name][:4]
    for upper, lower in lashes:
        top, bottom = [[(points[k].x, points[k].z) for k in ids] for ids in (upper, lower)]
        for p in points[:468]:
            u, y = 1000*(p.x-points[upper[4]].x), 1000*(p.z-1.65)
            if abs(u)>22 or abs(y)>24 or p.y>-.095:
                continue
            # Keep the canthi fixed. Measure the opposing rims separately
            # so one eye can be more hooded than the other.
            above = 1000*(p.z-interpolate(p.x, top))
            below = 1000*(interpolate(p.x, bottom)-p.z)
            span = ease((17-abs(u))/8)*ease((-p.y-.095)/.014)
            fold = exp(-((above-4)/1.6)**2)
            cover = exp(-((above-5.8)/2.8)**2)
            roll = exp(-((below-2.15)/2.12)**2)
            up = exp(-(max(0, above)/3.4)**2)*ease(y/3)
            down = exp(-(max(0, below)/3.5)**2)*ease(-y/3)
            lift = 1.65*aperture*(up-.43*down)
            relief = -.85*fold*crease+.96*cover*hood+1.05*roll*pad
            p.z += .001*span*(lift-.86*cover*hood)
            p.y -= .001*span*(relief-lift*y/13)


def pad(t):
    a = 2*abs(t)
    if a>=2:
        return 0.
    return .25*(2-a)**3 if a>=1 else 1-1.5*a*a+.75*a**3


def lip_relief(name, x, rise, top, bottom):
    # The centre of the upper lip and the paired lower lobes flow into
    # one another at the seam. Distance in mm from the closed mouth.
    upper, lower = FEATURES[name][4:6]
    u, v = rise/top, -rise/bottom
    centre = 1.9*pad(x/10)*pad((u-.45)/1.09)
    wing = 1.75*pad((x-11)/13)*pad((u-.55)/1.18)
    pair = 2.1*pad((x-7.5)/12)*pad((v-.56)/1.01)
    return .001*(upper*(centre+wing)+lower*pair)


def smile_fold(x, y, z):
    from math import exp
    # From the nostril toward the mouth corner. A raised pad on the
    # outside compresses into the fold as the corner pulls back.
    t = max(0, min(1, (-y-40)/36))
    d = x-(20+21*t-4*t*t)
    skin = exp(-((z-110+6*t)/13)**2)
    fold = skin*exp(-(d/(3.1+1.2*t))**2-((y+60)/14)**2)
    cheek = skin*exp(-((d-7)/8)**2-((y+52)/16)**2)
    return cheek, .98*cheek-1.27*fold


def brow_lift(name, x, height, depth, side):
    # Reduce Humanoit head/brow-muscles.js medial and lateral frontalis
    # actions to one weighted Brow key. Outer fibres fall away at the
    # temples. Preserve a slight difference between left and right arches.
    from math import exp
    inner, outer, lead = {
        'mira':  (3.7, 2.8,  .16), 'theo': (3.3, 3.9, -.13),
        'ava':   (4.2, 2.4, -.08), 'max':  (3.4, 3.2,  .10),
        'nina':  (3.7, 3.5, -.18), 'jules':(3.5, 4.0,  .15)
    }[name]
    arch = 26-.011*(x-36)**2
    mask = exp(-((height-arch)/13)**2)*ease((depth-80)/22)*ease((height-6)/11)
    lift = inner*exp(-((x-24)/19)**2)
    sweep = outer*exp(-((x-47)/17)**2)*(1+side*lead)
    return (side*(.22*sweep-.05*lift), -.15*(lift+sweep), lift+sweep), .001*mask


# Humanoit v1.1 src/head/smoothing.js, adapted to the much sparser
# MediaPipe triangulation. Work in millimetres in a local tangent frame.
# Sculpt in the same pass, after sampling the untouched landmark field.
# Forehead, malar and chin smoothing, jaw breadth, chin projection, brow rise.
SCULPT = {
    'mira':  (.94,.63,.61, -2.2, 1.3,  1.0),
    'ava':   (.87,.44,.60,  1.2, 0.8,  2.0),
    'nina':  (.72,.38,.44, -1.1, 1.9,  1.1),
    'theo':  (.56,.42,.45,  3.6, 3.2, -0.6),
    'max':   (.89,.61,.66,  1.8, 1.6,  0.8),
    'jules': (.76,.40,.53,  3.0, 2.6, -0.7),
}


def refine_planes(name, points, triangles):
    import numpy as np
    forehead, cheek, chin, jaw, projection, lift = SCULPT[name]
    p = np.array(points[:468])*1000
    a,b,c = np.asarray(triangles).T
    faces = np.cross(p[b]-p[a],p[c]-p[a])
    normals = np.zeros_like(p)
    area = np.zeros(len(p))
    for ids in (a,b,c):
        np.add.at(normals,ids,faces)
        np.add.at(area,ids,np.linalg.norm(faces,axis=1))
    normals /= np.maximum(1.e-9,np.linalg.norm(normals,axis=1))[:,None]
    for i, point in enumerate(points[:468]):
        x,depth,y = abs(p[i,0]),-p[i,1],p[i,2]-1650
        # Pin both openings, the bridge and the join to the skull.
        guard = ease((depth-65)/26)
        arch = window(y,10,44,12)*band(x,39,19)*guard
        point.z += .001*lift*arch
        plane = window(-y,56,129,26)*ease((x-31)/27)*ease((depth-34)/23)
        point.x += (.001 if point.x>0 else -.001)*jaw*plane
        point.y -= .001*projection*window(-y,99,149,19)*ease((44-x)/22)*guard
        mask = max(forehead*window(y,30,102,17)*ease((78-x)/25),
                   cheek*window(x,29,77,16)*window(-y,10,109,18),
                   chin*window(-y,96,134,14)*ease((49-x)/16))
        if mask*guard == 0:
            continue
        n = normals[i]
        tangent = np.cross(n,[0,0,1])
        tangent /= max(1.e-9,np.linalg.norm(tangent))
        d = (p-p[i])/14
        u,v = d@tangent,d@np.cross(n,tangent)
        basis = np.stack((np.ones_like(u),u,v,u*u,u*v,v*v))
        align = np.clip((normals@n-.35)/.45,0,1)
        weights = area*np.exp(-.5*np.sum(d*d,axis=1))*align**2*(3-2*align)
        weighted = basis*weights
        height = np.linalg.solve(weighted@basis.T+1.e-6*np.eye(6),weighted@(14*d@n))[0]
        point.xyz = tuple(point[j]+.0013*n[j]*mask*guard*tanh(height/1.3) for j in range(3))
