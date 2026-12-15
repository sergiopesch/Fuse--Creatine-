"""Offline fitting for the six fictional FUSE uniforms, in metres.

The regularised displacement field is adapted from Anyone3D, scripts/fit.py
(Copyright 2026 CharlieDreemur, MIT, see assets/vendor/anyone3d-LICENSE.txt).
The controls here describe the pattern cut, not measurements of real people.
"""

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
