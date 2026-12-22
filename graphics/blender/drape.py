"""Simulate the lab coat once and bake its folds for the whole crew.

    blender -b --factory-startup --python graphics/blender/drape.py

A cotton tube hangs from the shoulders of a plain torso and is taken in by
the half belt at the back. A second tube is pushed up a slightly bent arm to
bunch above the cuff. Broad folds go to drape.json, where team.py shapes the
mesh with them. Fine folds go to assets/lab/drape.webp, which every coat
shares: slope around the body (red), slope along it (green) and exposure to
the light (blue). The torso fills the upper half and the sleeve the lower.
Coordinates follow team.py: metres, -Y forward, +Z up.
"""
import json
from math import pi, sin
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
WIDE, HIGH = 512, 256
COARSE = (48, 40)

# Height, axis x, axis y, half-width and half-depth of the body inside.
SLEEVE = dict(
    body=[(.84, .263, -.105, .030, .030), (.90, .261, -.085, .032, .032),
          (1.0, .254, -.047, .040, .040), (1.12, .241, .001, .043, .043),
          (1.25, .216, .005, .050, .050), (1.36, .188, .005, .056, .056),
          (1.44, .165, -.002, .054, .054), (1.47, .15, -.004, .045, .045)],
    size=(64, 84), top=1.45, bottom=.872, slack=1.10, ease=1.33, bend=9)
TORSO = dict(
    body=[(.62, 0, 0, .165, .125), (.88, 0, .009, .170, .120),
          (.98, 0, .008, .155, .112), (1.08, 0, .004, .138, .10),
          (1.2, 0, 0, .145, .108), (1.33, 0, -.008, .156, .115),
          (1.42, 0, -.006, .150, .100), (1.47, 0, 0, .12, .08)],
    size=(120, 84), top=1.45, bottom=.70, slack=1.04, ease=1.15, bend=5)


def axis(cut, z):
    table = np.array(cut['body'])
    return [np.interp(z, table[:, 0], table[:, k]) for k in range(1, 5)]


def tube(name, cut, heights, count, ease=1):
    a = np.arange(count)*2*pi/count
    points = []
    for z in heights:
        x, y, rx, ry = axis(cut, z)
        points.append(np.stack([x+rx*ease*np.sin(a), y-ry*ease*np.cos(a), np.full(count, z)], 1))
    faces = [(j*count+i, j*count+(i+1) % count, (j+1)*count+(i+1) % count, (j+1)*count+i)
             for j in range(len(heights)-1) for i in range(count)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.concatenate(points).tolist(), [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def simulate(cut, sleeve):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    n, m = cut['size']
    top, bottom = cut['top'], cut['bottom']
    body = tube('body', cut, np.linspace(cut['body'][0][0], cut['body'][-1][0], 60), 48)
    body.modifiers.new('solid', 'COLLISION')
    body.collision.thickness_outer = .004
    body.collision.cloth_friction = 12

    cloth = tube('cloth', cut, np.linspace(top, bottom, m), n, cut['ease'])
    length = (top-bottom)*cut['slack']
    fall = top-np.linspace(0, 1, m)*length
    rng = np.random.default_rng(4)
    for i, v in enumerate(cloth.data.vertices):
        v.co.z = fall[i//n]
        v.co += type(v.co)(rng.normal(0, .0007, 3))
    pins = cloth.vertex_groups.new(name='pin')
    cloth.shape_key_add(name='rest')
    fitted = cloth.shape_key_add(name='fitted')
    if sleeve:
        pins.add(list(range(3*n))+list(range((m-3)*n, m*n)), 1, 'REPLACE')
        for i, p in enumerate(fitted.data):
            p.co.z += (length-top+bottom)*(i//n)/(m-1)
    else:
        # Held along the shoulders, free below the throat and the nape.
        pins.add([j*n+i for j in range(4) for i in range(n)
                  if abs(sin(2*pi*i/n)) > .55], 1, 'REPLACE')
        belt = [i for i, p in enumerate(fitted.data)
                if abs(p.co.z-1.075) < .012 and p.co.y > .02]
        for i in belt:
            fitted.data[i].co.x *= .86
            fitted.data[i].co.y *= .92
        pins.add(belt, .9, 'REPLACE')
    fitted.value = 0
    fitted.keyframe_insert('value', frame=1)
    fitted.value = 1
    fitted.keyframe_insert('value', frame=24)

    solver = cloth.modifiers.new('cotton', 'CLOTH')
    s = solver.settings
    s.quality, s.mass, s.air_damping = 5, .22, 2.5
    s.tension_stiffness = s.compression_stiffness = 22
    s.shear_stiffness, s.bending_stiffness = 6, cut['bend']
    s.tension_damping = s.compression_damping = 12
    s.vertex_group_mass = 'pin'
    solver.collision_settings.distance_min = .003
    cloth.modifiers.new('smooth', 'SUBSURF').render_levels = 1
    cloth.modifiers['smooth'].levels = 1
    solver.point_cache.frame_end = 42
    for frame in range(1, 43):
        scene.frame_set(frame)
    result = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    points = np.empty(3*len(result.vertices))
    result.vertices.foreach_get('co', points)
    return points.reshape(-1, 3)


def blur(field, sigma):
    """Gaussian filter, periodic around the body and clamped along it."""
    pad = field.shape[0]//2
    padded = np.pad(field, ((pad, pad), (0, 0)), 'edge')
    fy = np.fft.fftfreq(padded.shape[0])[:, None]
    fx = np.fft.fftfreq(padded.shape[1])[None]
    gain = np.exp(-2*pi*pi*((fy*sigma[0])**2+(fx*sigma[1])**2))
    return np.fft.ifft2(np.fft.fft2(padded)*gain).real[pad:-pad]


def unwrap(cut, points):
    """Distance from the axis on a regular grid of angle and height."""
    x, y, rx, ry = axis(cut, points[:, 2])
    u, v = points[:, 0]-x, y-points[:, 1]
    angle = np.arctan2(u/rx, v/ry)/(2*pi) % 1
    ratio = np.hypot(u/rx, v/ry)
    rise = (points[:, 2]-cut['bottom'])/(cut['top']-cut['bottom'])
    # Splat in both directions, then fill any gap from a wider footprint.
    total, weight = np.zeros((HIGH, WIDE)), np.zeros((HIGH, WIDE))
    gx, gy = angle*WIDE, rise*(HIGH-1)
    for dy in range(-3, 4):
        for dx in range(-7, 8):
            i, j = np.floor(gx).astype(int)+dx, np.floor(gy).astype(int)+dy
            w = np.exp(-((i-gx)/2.6)**2-((j-gy)/1.25)**2)
            ok = (j >= 0) & (j < HIGH)
            np.add.at(total, (j[ok], i[ok] % WIDE), (w*ratio)[ok])
            np.add.at(weight, (j[ok], i[ok] % WIDE), w[ok])
    wide = blur(total, (6, 8))/np.maximum(blur(weight, (6, 8)), 1e-9)
    return np.where(weight > .02, total/np.maximum(weight, 1e-9), wide)


def bake(cut, sleeve):
    ratio = unwrap(cut, simulate(cut, sleeve))
    # The mesh carries folds wider than its own spacing, the map the rest.
    broad = blur(ratio, (4.5, 7))
    heights = np.linspace(cut['bottom'], cut['top'], HIGH)
    _, _, rx, ry = axis(cut, heights)
    radius = ((rx+ry)/2)[:, None]
    fine = (blur(ratio, (.8, 1.2))-broad)*radius
    around = (np.roll(fine, -1, 1)-np.roll(fine, 1, 1))/(4*pi*radius*broad/WIDE)
    along = np.gradient(fine, axis=0)/((cut['top']-cut['bottom'])/(HIGH-1))
    relief = blur(ratio*radius, (1, 1.5))
    hollow = relief-blur(relief, (9, 16))
    exposure = np.clip(.72+hollow*52, .2, 1)
    print('fold depth mm', round(1000*np.ptp(relief-blur(relief, (20, 30))), 1),
          'slope', np.percentile(np.abs(around), 98).round(2), np.percentile(np.abs(along), 98).round(2))
    image = np.stack([.5+around/2.4, .5+along/2.4, exposure], 2)
    rows = np.linspace(0, HIGH-1, COARSE[1]).round().astype(int)
    columns = np.arange(COARSE[0])*WIDE//COARSE[0]
    mean = broad.mean(1, keepdims=True)
    table = (broad/mean)[rows][:, columns]
    return image, dict(bottom=cut['bottom'], top=cut['top'], folds=table.round(3).tolist())


if __name__ == '__main__':
    from PIL import Image
    torso, body = bake(TORSO, False)
    arm, sleeve = bake(SLEEVE, True)
    # Rows run from the hem upwards, so flip once for the image file.
    sheet = np.concatenate([arm, torso])[::-1]
    pixels = (np.clip(sheet, 0, 1)*255).round().astype('uint8')
    Image.fromarray(pixels).save(ROOT/'assets/lab/drape.webp', quality=80, method=6)
    (ROOT/'graphics/blender/drape.json').write_text(
        json.dumps(dict(torso=body, sleeve=sleeve), separators=(',', ':'))+'\n')
