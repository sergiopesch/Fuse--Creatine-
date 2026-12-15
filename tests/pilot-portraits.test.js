const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { stations } = require('../graphics/pilot-run');
const { navigatorFor, PerspectiveCamera, Vector3 } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { PerspectiveCamera, Vector3 } from 'three';
                export { navigatorFor } from './graphics/pilot-nav.js';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'floor',
        write: false,
    }).outputFiles[0].text + ';floor'
);

// Each operator's visible face must be driven by the actor controller,
// using the same six images as the notebook and caption portraits.
test('the Blender export keeps every portrait and expression channel attached', () => {
    const file = readFileSync('assets/lab/team.glb');
    const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
    for (const { owner } of stations) {
        const id = owner.toLowerCase();
        const head = gltf.nodes.find(node => node.name === id + '_head');
        const mesh = gltf.meshes[head.mesh];
        expect(mesh.extras.targetNames).toEqual([
            'Jaw',
            'Brow',
            'GazeX',
            'GazeY',
            'Smile',
            'Purse',
            'Blink',
        ]);
        const face = mesh.primitives[0];
        const pbr = gltf.materials[face.material].pbrMetallicRoughness;
        const map = gltf.textures[pbr.baseColorTexture.index];
        const image = gltf.images[map.extensions.EXT_texture_webp.source];
        expect(image.uri).toBe('portraits/' + id + '.webp');
        const vertices = gltf.accessors[face.attributes.POSITION].count;
        expect(face.targets).toHaveLength(7);
        for (const shape of face.targets) {
            expect(gltf.accessors[shape.POSITION].count).toEqual(vertices);
        }
    }
});

// Eye positions in metres at the control posts. Keep them clear of the
// dashboard on the left and the dialogue strip at the top on phones.
test.each([
    ['grain', 4.35, 1.67, 2.04],
    ['blend', 2.82, 1.54, 2.03],
    ['press', -1.83, 1.69, 0.82],
    ['heat', 1.065, 1.6, -4.155],
    ['stir', -1.82, 1.55, -0.71],
    ['assay', 4.9, 1.66, -2.25],
])('a question at %s puts eyes in frame, then returns to the instrument', (id, x, y, z) => {
    const nav = navigatorFor([]);
    const step = () => nav.move(1 / 60, 0, 0, 0, false, false);
    nav.go(id, true);
    const station = { ...step() };
    nav.go(id, false, true);
    for (let i = 0; i < 70; i++) step();
    expect(nav.moving()).toBe(false);
    expect(step().portrait).toBe(1);
    for (const [width, height] of [
        [1440, 900],
        [390, 844],
    ]) {
        const camera = new PerspectiveCamera();
        nav.project(camera, width, height);
        const screen = new Vector3(x, y, z).project(camera);
        expect(Math.abs(screen.x)).toBeLessThan(0.42);
        expect(screen.y).toBeGreaterThan(0.04);
        expect(screen.y).toBeLessThan(0.52);
        expect(screen.z).toBeLessThan(1);
    }
    nav.go(id, false);
    for (let i = 0; i < 170; i++) step();
    expect(step()).toEqual(station);
    nav.go(id, true, true);
    expect(step().portrait).toBe(1);
    expect(nav.moving()).toBe(false);
});
