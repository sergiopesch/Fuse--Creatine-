"""Offline fitting for the six fictional FUSE uniforms, in metres.

The regularised displacement field is adapted from Anyone3D, scripts/fit.py
(Copyright 2026 CharlieDreemur, MIT, see assets/vendor/anyone3d-LICENSE.txt).
The stand, turned facings, section interpolation and sleeve tucks adapt Humanoit,
src/clothing/jacket-collar.js, jacket-body.js and jacket-sleeves.js (MIT, copyright 2026
Avetis Zakharyan and Humanoit contributors, see assets/vendor/humanoit-LICENSE.txt).
The controls here describe the pattern cut, not measurements of real people.
"""

from math import cos, exp, pi, sin
import numpy as np

# Shoulder drop, upper back, front ease, waist, seat, hem length (millimetres).
CUTS = {
    'mira': (10,  2,  7, -6,  9,  17),
    'theo': (-3, 11, 13, 12, -3,   7),
    'ava':  (5,   6, 11, -4, 14, -12),
    'max':  (7,   3,  2,  3,  0,  18),
    'nina': (12, -3,  4, -9,  8,  -6),
    'jules':(0,   8,  6, -7, -6, -18),
}

# Nape height, lapel width, notch depth, gorge height, opening and yoke rise
# in millimetres. Keep a common uniform block but fit the roll and break of
# each collar separately, including the reverse view over the instruments.
COLLARS = {
    'mira':  (37, 60, 24, 1413, 45, 36),
    'theo':  (32, 77, 18, 1394, 47, 21),
    'ava':   (40, 57,  9, 1421, 41, 31),
    'max':   (34, 52, 16, 1404, 40, 19),
    'nina':  (30, 71, 26, 1410, 49, 42),
    'jules': (36, 67, 21, 1399, 43, 28),
}


def embroidery():
    """Low-poly stitch paths from the die profiles in block.py, in em.

    Each station spans the two sides of the thread. Short independent
    strips allow the folds underneath to carry each stroke and counter.
    """
    def arc(x,y,a,b):
        steps = abs(b-a)//30
        for i in range(steps+1):
            t = (a+(b-a)*i/steps)*pi/180
            radii = (.12,.29) if b>a else (.29,.12)
            yield [(x+r*cos(t), y+r*sin(t)) for r in radii]

    # F and E
    for x in (0,3.4):
        yield [[(x,y),(x+.17,y)] for y in (0,.5,1)]
        for y in ([.415,.83] if x==0 else [0,.415,.83]):
            yield [[(u,y+.17),(u,y)] for u in (x+.17,x+1)]
    # U and S
    yield [[(1.30,1),(1.13,1)], *arc(1.42,.29,180,270),
           *arc(1.84,.29,270,360), [(1.96,1),(2.13,1)]]
    yield [[(3.26,.83),(3.26,1)], *arc(2.56,.71,90,270),
           *arc(2.98,.29,90,-90), [(2.28,0),(2.28,.17)]]


def sleeve_tucks(height, lateral, front):
    """Measure the folds along a hanging arm. Distances are in metres.

    Adapt the oppositely pitched tucks from Humanoit's T-pose to our
    lowered bind pose. Both folds gather on the inside of the elbow and
    relax over the point of the ulna. Keep the socket at the wrist fixed.
    """
    def tuck(d, width):
        t = d/width
        return exp(-t*t) - .52*exp(-((t+1.23)/.63)**2)

    e, l = 1.120-height, 1.428-height
    inside = min(1, max(0, (front+.48)/1.38))
    inside = inside*inside*(3-2*inside)
    bend = (.008*tuck(e+.021-.014*lateral-.006*front,.013)
          + .007*tuck(e-.014+.012*lateral-.004*front,.011)
          + .005*tuck(e+.059-.032*lateral,.018))
    drape = (.005*tuck(l-.126+.046*lateral+.02*front,.019)
           + .004*tuck(l-.082+.031*lateral,.021)*front
           + .0043*tuck(.916-height+.021*lateral+.006*front,.013)*inside)
    return bend*(.23+.77*inside)+drape


def collar_stand(width, height):
    """Draft one half of the collar, from the front opening to centre back.

    The two rails are independent. The foot sits on the shoulder while the
    rim leans back into the neck. A mirrored control past the last station
    keeps the tangents continuous where the two halves meet at the nape.
    """
    # Half-width, depth (+Y towards back), height above floor in mm.
    foot = [(66,-65,1457),(84,-57,1465),(93,-32,1475),(96,0,1481),
            (85,43,1480),(48,74,1476),(0,84,1474)]
    rim = [(54,-53,1489),(61,-42,1494),(67,-23,1499),(69,0,1504),
           (59,30,1507),(35,51,1509),(0,59,1510)]

    def rail(points, i):
        a, b = points[i:i+2]
        p = points[i-1] if i else a
        q = points[i+2] if i+2 < len(points) else (-a[0], *a[1:])
        # Cubic Hermite midpoint, with a one-sided opening tangent.
        return tuple((x+y)*.5 + ((y-u)/(2 if i else 1) - (v-x)*.5)*.125
                     for u,x,y,v in zip(p,a,b,q))

    for k in range(13):
        i = k//2
        a, b = (rail(r,i) if k%2 else r[i] for r in (foot,rim))
        top = b[2] + (height-36)*(.5+k/24)
        row = []
        for t, bulge in ((0,0),(.08,1.4),(.54,2.1),(.93,1),(1,0),(1,-4)):
            x = a[0] + (b[0]-a[0])*t
            y = a[1] + (b[1]-a[1])*t
            scale = .001*(1+bulge/(x*x+y*y)**.5)
            row.append((x*width*scale, y*scale, .001*(a[2]+(top-a[2])*t)))
        yield row


def fit_garment(name, width, vertices):
    """Move the fabric, stitching and trims together, pinning the neck and hips."""
    drop, back, ease, waist, seat, hem = CUTS[name]
    pins, radii, offsets = [], [], []

    def pin(x, y, z, radius, dx=0, dy=0, dz=0):
        pins.append((x * width, y, z))
        radii.append(radius)
        offsets.append((dx, dy, dz))

    for side in (-1, 1):
        pin(.185*side, 0, 1.431, .072, dz=-drop)
        pin(.088*side, -.119, 1.323, .089, dy=-ease)
        pin(.092*side, .110, 1.342, .100, dy=back)
        pin(.16*side, .005, 1.106, .102, dx=side*waist)
        pin(.185*side, .01, .874, .127, dx=side*seat)
        pin(.174*side, .009, .691, .108, dz=-hem)
    pin(0, -.11, 1.104, .124, dy=-waist)
    pin(0, .118, .885, .114, dy=seat)
    pin(0, .008, .691, .155, dz=-hem)
    pin(0, 0, 1.49, .073)
    pins = np.asarray(pins)
    radii = np.asarray(radii)[:, None] * np.array([1., 1.15, 1.])

    def kernel(points):
        u = (points[:, None] - pins) / radii
        return np.exp(-.5*np.einsum('ijk,ijk->ij', u, u))

    k = kernel(pins)
    delta = np.asarray(offsets) * .001
    weights = np.linalg.solve(k.T @ k + .003*np.eye(len(k)), k.T @ delta)
    displacement = kernel(np.asarray(vertices)) @ weights
    if not np.isfinite(displacement).all() or np.linalg.norm(displacement, axis=1).max() > .026:
        raise ValueError('Excess garment displacement for ' + name)
    for v, change in zip(vertices, displacement):
        # Lock the throat above the collar and leave all joint pivots intact.
        keep = min(1, max(0, (1.494-v.z)/.055))
        v.xyz = tuple(v[k] + keep*change[k] for k in range(3))

# High and low sleeve pattern rows for the station tape.
BANDS = {'mira':(18,17), 'ava':(17,16), 'nina':(19,18),
         'theo':(18,16), 'max':(17,16), 'jules':(19,17)}
