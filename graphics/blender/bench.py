"""Render the lab's gripper insert and sixteen-frame capsule tumble.

    blender -b -t 4 --factory-startup --python-exit-code 1 -P graphics/blender/bench.py

Pass -- --poster-only to rebuild just the 640px still. Requires the project's
Node dependencies for WebP encoding. Scratch renders stay in a temporary folder.
"""
import argparse
from math import radians
from pathlib import Path
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory

import bpy
from mathutils import Quaternion

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / 'assets/lab/bench'
FRAMES = 16
WIDTH = .70


def setup(scratch):
    # Run the canonical die, bevels and pressed-grain shaders. Redirect the
    # author's normal mesh and preview outputs away from the production assets.
    argv = sys.argv
    try:
        sys.argv = [argv[0], '--', '--output', str(scratch), '--size', '16', '--samples', '1']
        model = runpy.run_path(str(ROOT / 'graphics/blender/block.py'))
    finally:
        sys.argv = argv

    scene = model['scene']
    for light in list(bpy.data.lights):
        bpy.data.lights.remove(light, do_unlink=True)
    # A raking window picks out the recessed letters. Keep the room side
    # dark, with just the low terracotta practical reflected around the rim.
    area = model['area']
    area('West window', (-4.8, -4.4, 5.1), 1520, 2.5, (1, .79, .55))
    area('Warm edge', (2.4, 2.5, 2.2), 310, 1.85, (1, .265, .073))
    area('Sky', (-1.0, -.4, 4.5), 230, 2.7, (.76, .83, 1))
    for material, strength in [('powder', .295), ('recess', .115)]:
        shader = model[material].node_tree.nodes['Principled BSDF']
        shader.inputs['Emission Strength'].default_value = strength
    model['red_shader'].inputs['Emission Strength'].default_value = .44

    camera = scene.camera
    camera.location = (0, -8, 0)
    camera.rotation_quaternion = Quaternion((1, 0, 0), radians(90))
    camera.data.ortho_scale = 2 / WIDTH
    pivot = bpy.data.objects.new('Tablet centre', None)
    scene.collection.objects.link(pivot)
    pivot.rotation_mode = 'QUATERNION'
    model['block'].parent = model['stripe'].parent = pivot
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    scene.render.use_persistent_data = True
    return scene, pivot


def render(scene, pivot, scratch, index):
    # Both parts rotate about the tablet's centre. Keep camera, window and
    # lights fixed so the highlights move naturally over the curved edges.
    t = index / (FRAMES - 1)
    pitch = Quaternion((1, 0, 0), radians(7 + 33*t))
    yaw = Quaternion((0, 0, 1), radians(3 + 22*t))
    pivot.rotation_quaternion = yaw @ pitch
    # Supersample every cell before scaling down. Pores and the engraved
    # strokes stay stable between frames without a softening denoiser.
    scene.cycles.samples = 16 if index == 0 else 5
    scene.render.resolution_x = scene.render.resolution_y = 640
    scene.render.filepath = str(scratch / f'{index}.png')
    bpy.ops.render.render(write_still=True)


def encode(scratch, mode):
    # Derive the first cell from the poster to avoid a lighting jump on
    # release. Each cell includes its own transparent sampling margin.
    program = r"""
const sharp = require('sharp');
const path = require('node:path');
const fs = require('node:fs');
const [src, dest, mode] = process.argv.slice(1);
const frame = i => sharp(path.join(src, i + '.png'));
async function encode() {
    if (mode === 'poster') {
        await frame(0).webp({ quality: 92, effort: 6, smartSubsample: true })
            .toFile(path.join(dest, 'square.webp'));
        return;
    }
    const cells = [];
    for (let i = 0; i < 16; i++) {
        cells.push({
            input: await frame(i).resize(320, 320).png().toBuffer(),
            left: (i % 4) * 320, top: Math.floor(i / 4) * 320,
        });
    }
    const posterBytes = fs.statSync(path.join(dest, 'square.webp')).size;
    const sheet = sharp({ create: { width: 1280, height: 1280, channels: 4, background: '#00000000' } })
        .composite(cells);
    for (const quality of [84, 81, 78, 75]) {
        const data = await sheet.clone().webp({ quality, effort: 6, smartSubsample: true }).toBuffer();
        if (posterBytes + data.length <= 200000 || quality === 75) {
            fs.writeFileSync(path.join(dest, 'tumble.webp'), data);
            return;
        }
    }
}
encode().catch(error => { console.error(error); process.exitCode = 1; });
"""
    subprocess.run(['node', '-e', program, str(scratch), str(DEST), mode], check=True, cwd=ROOT)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--poster-only', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    DEST.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix='fuse-tumble-') as temp:
        folder = Path(temp)
        studio, product = setup(folder)
        render(studio, product, folder, 0)
        encode(folder, 'poster')
        if not args.poster_only:
            for frame in range(1, FRAMES):
                render(studio, product, folder, frame)
            encode(folder, 'sheet')
