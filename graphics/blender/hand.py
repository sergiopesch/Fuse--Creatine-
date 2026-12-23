"""A gloved hand with one continuous surface.

The mesh and its joints are the generic hand of the WebXR input profiles (MIT,
see assets/vendor/webxr-hands-LICENSE.txt), stored in hand.json. Turn each
finger to the directions the lab poses ask for and blend the skin between the
joints, so knuckles and the web between the fingers stay whole.
"""
import json
from math import exp
from pathlib import Path
from mathutils import Matrix, Vector

HAND = json.loads(Path(__file__).with_name('hand.json').read_text())
FINGERS = ('index', 'middle', 'ring', 'pinky')
SCALE = .97


def place(point, side, palm):
    """From the source (fingers down -Y, palm to +X) to the wrist of the crew."""
    x, y, z = (v*1e-5 for v in point)
    rise = max(0, min(1, (y+.033)/.075))
    # The forearm slopes back into the sleeve, so bend the wrist to meet it.
    back = .057*rise*rise*(3-2*rise)
    return Vector((palm-side*(x+.0325)*SCALE, z*SCALE-.157+back, y*SCALE+.807))


def pose(side, palm, directions, thumb):
    """Vertices for three directions per finger and a target for the thumb tip."""
    rest = {name: place(p, side, palm) for name, p in HAND['joints'].items()}
    moves = {name: Matrix.Identity(4) for name in rest}

    def turn(names, wanted):
        at = rest[names[0]].copy()
        for name, following, way in zip(names, names[1:], wanted):
            bone = rest[following]-rest[name]
            spin = bone.rotation_difference(way).to_matrix().to_4x4()
            moves[name] = Matrix.Translation(at) @ spin @ Matrix.Translation(-rest[name])
            at = at + spin.to_3x3() @ bone
            moves[following] = Matrix.Translation(at) @ spin @ Matrix.Translation(-rest[following])

    for finger, wanted in zip(FINGERS, directions):
        turn([f'{finger}-finger-{part}' for part in (
            'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip')], wanted)
    names = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']
    # Share the reach between the three joints. The base moves the least.
    swing = (rest['thumb-tip']-rest[names[0]]).rotation_difference(thumb-rest[names[0]])
    still = swing.copy()
    still.identity()
    ways, total = [], still
    for name, following, amount in zip(names, names[1:], (.62, 1.05, 1.35)):
        total = still.slerp(swing, min(1, amount)) if amount <= 1 else swing @ still.slerp(swing, amount-1)
        ways.append(total @ (rest[following]-rest[name]))
    turn(names, ways)

    order = HAND['order']
    out = []
    for point, weights in zip(HAND['vertices'], HAND['weights']):
        p = place(point, side, palm)
        total = sum(w for _, w in weights)
        out.append(sum((moves[order[j]] @ p*(w/total) for j, w in weights), Vector()))
    return out


def faces(side, first):
    for a, b, c in HAND['faces']:
        yield (a+first, b+first, c+first) if side > 0 else (a+first, c+first, b+first)


def shade(tint):
    """Nitrile darkens where it creases: inside the joints and between fingers."""
    joints = [Vector(HAND['joints'][f'{f}-finger-phalanx-{part}'])*1e-5
              for f in FINGERS for part in ('proximal', 'intermediate', 'distal')]
    out = []
    for point in HAND['vertices']:
        p = Vector(point)*1e-5
        crease = max(exp(-((p.y-j.y)/.0022)**2-((p.z-j.z)/.011)**2) for j in joints)
        palm = max(0, min(1, (p.x+.026)/.012))
        tone = 1-.2*crease*palm-.07*crease
        out.append((tint[0]*tone, tint[1]*tone, tint[2]*tone, 1))
    return out
