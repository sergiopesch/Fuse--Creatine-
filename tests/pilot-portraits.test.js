const packedModel = require('./packed-model');
const { gunzipSync } = require('node:zlib');
const { dirname, join } = require('node:path');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { stations } = require('../graphics/pilot-run');
const {
    Group,
    navigatorFor,
    GLTFLoader,
    MeshoptDecoder,
    createExpression,
    createHairMotion,
    fitUniform,
    lightCrew,
    MeshStandardMaterial,
    PerspectiveCamera,
    Vector3,
} = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { Group, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
                export { lightCrew } from './graphics/lab-portrait.js';
                export { createExpression } from './graphics/lab-performance.js';
                export { createHairMotion } from './graphics/lab-strands.js';
                export { fitUniform } from './graphics/lab-garment.js';
                export { MeshoptDecoder } from 'meshopt-js';
                export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
                export { navigatorFor } from './graphics/pilot-nav.js';`,
            resolveDir: process.cwd(),
        },
        alias: {
            'meshopt-js': join(
                dirname(require.resolve('meshoptimizer/decoder')),
                'meshopt_decoder_reference.js'
            ),
        },
        bundle: true,
        format: 'iife',
        globalName: 'floor',
        write: false,
    }).outputFiles[0].text + ';floor',
    { AbortController, ArrayBuffer, TextDecoder, atob }
);
const file = readFileSync('assets/lab/team.glb');

test('cast and published views belong to the same render (refresh with npm run lab:cast)', () => {
    const castRevision = require('../scripts/cast-revision.cjs');
    expect(castRevision()).toEqual(require('../graphics/cast-revision.json'));
});

// Each operator uses a high-resolution atlas in the original portrait layout.
// The notebook and speaker images are rendered from these faces.
test('the Blender export keeps every portrait and expression channel attached', () => {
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
        // A shape key left on in Blender would export a permanent grimace.
        expect((mesh.weights ?? []).every(weight => weight === 0)).toBe(true);
        for (const shape of face.targets) {
            expect(gltf.accessors[shape.POSITION].count).toEqual(vertices);
        }
    }
});

async function cast(packed) {
    const data = packed ? gunzipSync(packedModel('assets/lab/team')) : file;
    // Decode the real morph data without requesting portrait images.
    const { scene } = await new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .register(parser => ({
            name: 'GeometryOnly',
            loadMaterial: i =>
                Promise.resolve(
                    new MeshStandardMaterial({
                        name: parser.json.materials[i].name,
                        map: parser.json.materials[i].pbrMetallicRoughness?.baseColorTexture
                            ? {}
                            : null,
                    })
                ),
        }))
        .parseAsync(new Uint8Array(data).buffer, '');
    lightCrew(scene);
    return scene;
}

test.each(['glb', 'bin'])(
    'Max and Nina have two raised rims clear of the pupils in the .%s crew',
    async ext => {
        const scene = await cast(ext === 'bin');
        for (const id of ['max', 'nina']) {
            const head = scene.getObjectByName(id + '_head');
            const point = new Vector3();
            const rims = [[], []];
            // Measure in head space so the mesh compression transform and
            // each operator's height and pose cannot affect the fit.
            for (const part of head.getObjectsByProperty('isMesh', true)) {
                if (part.material.name !== 'Skin and hair') continue;
                const { position } = part.geometry.attributes;
                for (let i = 0; i < position.count; i++) {
                    point.fromBufferAttribute(position, i);
                    head.worldToLocal(part.localToWorld(point)).multiplyScalar(1000);
                    if (point.z > 99 && Math.abs(point.y - 122) < 35) {
                        rims[Number(point.x > 0)].push(point.clone());
                    }
                }
            }
            for (const rim of rims) {
                // Include the entire lens, leaving at least 12 mm of
                // radial clearance around each iris for gaze and blinking.
                const dy = rim.map(p => p.y - 122);
                const dx = rim.map(p => Math.abs(p.x) - 38);
                expect(Math.min(...dy)).toBeLessThan(-18);
                expect(Math.max(...dy)).toBeGreaterThan(13);
                expect(Math.min(...dx)).toBeLessThan(-20);
                expect(Math.max(...dx)).toBeGreaterThan(20);
                expect(Math.min(...dx.map((x, i) => Math.hypot(x, dy[i])))).toBeGreaterThan(12);
            }
        }
    }
);

function performer(id) {
    const head = new Group();
    const face = (head.morphTargetInfluences = Array(7).fill(0));
    const expression = createExpression(id, { head, forearmL: new Group(), forearmR: new Group() });
    return { head, face, expression };
}

test('a listener follows the animated face, glances down and avoids tracking through the skull', () => {
    const { head: speaker, expression: peer } = performer('mira');
    const { face, expression } = performer('theo');
    const target = new Vector3();
    function watch(mouth = 0) {
        expression.attend(peer.eyePosition(target), 1, true, mouth);
        expression.settle({ dt: 1 / 60 });
    }
    speaker.position.z = 1;
    watch();
    expect(face[3]).toBeCloseTo(0);
    watch(1);
    expect(face[3]).toBeLessThan(-0.2);
    speaker.position.y = 0.03;
    watch();
    expect(face[3]).toBeGreaterThan(0.1);
    for (const x of [-0.01, 0.01]) {
        speaker.position.set(x, 0, -1);
        watch();
        expect(face[2]).toBeCloseTo(0);
    }
});

test('a large social turn blinks once, with a subtle listening response and no residual motion', () => {
    const { face, expression } = performer('nina');
    const floor = {
        mark: { x: 0, z: 0, yaw: 0 },
        exchange: 1,
        exchangePeer: { x: 1, z: 0 },
        line: 0.49,
        dt: 1 / 60,
    };
    const blink = t => expression.blink(t, 0, false, floor, 0);
    expect(blink(0)).toBe(0);
    expect(blink(0.07)).toBe(1);
    expect(blink(0.24)).toBe(0);
    expect(blink(0.5)).toBe(0);
    const listen = lid => expression.speak(0, 0, 0, 1, lid, 0, 0, 0, 0, 0, floor);
    listen(0);
    const brow = face[1];
    expect(face[6]).toBeGreaterThan(0.05);
    expect(face[6]).toBeLessThan(0.12);
    expect(face[0]).toBe(0);
    listen(1);
    expect(face.slice(2, 4)).toEqual([0, 0]);
    expect(face[6]).toBe(1);
    floor.snap = true;
    listen(0);
    expression.settle(floor);
    expect(face[1]).toBeLessThan(brow);
    expect(face[6]).toBe(0);
});

test.each(['glb', 'bin'])(
    'loose hair on .%s lags a turn, with fixed roots and no drift',
    async ext => {
        const scene = await cast(ext === 'bin');
        for (const id of ['nina', 'ava', 'mira']) {
            const head = scene.getObjectByName(id + '_head');
            const { geometry, material } = head.getObjectByName(id + '_strands');
            const { loose } = geometry.attributes;
            const channel = id === 'ava' ? 2 : 0;
            let free = 0;
            for (let i = 0; i < loose.count; i++) {
                if (loose.getX(i) > 0) free++;
                expect(loose.getY(i)).toBe(channel / 2);
            }
            expect(free).toBeGreaterThan(40);
            // The bend starts from nothing at the root of every strand.
            expect(material.vertexShader).toMatch(/loose\.x/);
            const angles = material.uniforms.swing.value;
            if (id !== 'nina') {
                // The ear studs remain fixed in both exports.
                const studs = head
                    .getObjectByName(id + '_hair')
                    .getObjectByProperty('isMesh', true);
                const geo = studs.geometry;
                expect(geo.index.count).toBeGreaterThan(0);
                const depth = Array.from(
                    geo.index.array,
                    i => geo.attributes.position.getZ(i) * studs.scale.x + studs.position.z
                );
                expect(Math.max(...depth)).toBeLessThan(0.035);
            }
            const sway = createHairMotion(head, id);
            const other = 2 - channel;
            const neighbour = angles[other];
            let expected;
            for (const fps of [16, 24, 60, 120]) {
                const dt = 1 / fps;
                sway(3, 0, { snap: true, dt: 0 });
                expect(angles[channel]).toBe(0);
                // Cross the wrap seam at constant speed over a quarter second.
                for (let i = 1; i <= fps / 4; i++) {
                    sway(3 + 4 * i * dt - Math.PI * 2, 1.6 * i * dt, { dt });
                }
                expect(angles[other]).toBe(neighbour);
                expect(angles[channel]).toBeLessThan(-0.02);
                expect(angles[channel + 1]).toBeLessThan(-0.005);
                expected ??= angles[channel];
                expect(angles[channel]).toBeCloseTo(expected, 6);
                for (let i = 0; i < fps; i++) sway(4, 0.4, { dt });
                expect(angles[channel]).toBeCloseTo(0, 5);
                expect(angles[channel + 1]).toBeCloseTo(0, 5);
            }
            // A still or reduced-motion frame cancels a moving spring.
            sway(2, 0.6, { dt: 1 / 60 });
            expect(angles[channel]).toBeGreaterThan(0.01);
            sway(1, 0, { snap: true, dt: 0 });
            expect(angles[channel]).toBe(0);
            expect(angles[channel + 1]).toBe(0);
        }
    }
);

test.each(['glb', 'bin'])(
    'all six .%s portraits have paired corneas and continuous hair directions',
    async ext => {
        const scene = await cast(ext === 'bin');
        for (const { owner } of stations) {
            const parts = scene
                .getObjectByName(owner.toLowerCase() + '_head')
                .getObjectsByProperty('isMesh', true);
            const { socket } = parts.find(node => node.geometry.attributes.socket).geometry
                .attributes;
            const eyes = new Set();
            for (let i = 0; i < socket.count; ++i) eyes.add(socket.getZ(i));
            expect(eyes).toEqual(new Set([-1, 0, 1]));
            // Every strand needs a direction along its whole length, and the
            // mass of hair below it a surface to light.
            const strands = parts.find(node => node.geometry.attributes.p0).geometry.attributes;
            const shell = parts.find(node => node.geometry.attributes.cover).geometry.attributes;
            expect(shell.cover.count).toBe(shell.position.count);
            const a = new Vector3(),
                b = new Vector3();
            let missing = 0;
            for (let i = 0; i < shell.normal.count; ++i)
                if (!(a.fromBufferAttribute(shell.normal, i).length() > 0.9)) ++missing;
            for (let i = 0; i < strands.p0.count; ++i)
                for (let k = 1; k < 6; ++k) {
                    a.fromBufferAttribute(strands['p' + (k - 1)], i);
                    b.fromBufferAttribute(strands['p' + k], i);
                    if (!(a.distanceTo(b) > 1e-5)) ++missing;
                }
            expect({ owner, missing }).toEqual({ owner, missing: 0 });
        }
    }
);

test.each(['glb', 'bin'])(
    'the .%s eye film follows both lids and all six faces share one detail tile',
    async ext => {
        const scene = await cast(ext === 'bin');
        const tiles = new Set();
        const irises = new Set();
        const programs = new Set();
        for (const { owner } of stations) {
            const id = owner.toLowerCase();
            const face = scene
                .getObjectByName(id + '_head')
                .getObjectsByProperty('isMesh', true)
                .find(part => part.geometry.attributes.socket);
            const { socket, eyeSide } = face.geometry.attributes;
            expect(eyeSide.count).toBe(socket.count);
            const { stretch } = face.geometry.attributes;
            expect(stretch.count).toBe(socket.count);
            expect(stretch.array.every(x => Number.isFinite(x) && Math.abs(x) <= 1)).toBe(true);
            for (let k = 0; k < 3; k++) {
                const values = Array.from({ length: stretch.count }, (_, i) =>
                    stretch.getComponent(i, k)
                );
                expect(Math.min(...values)).toBeLessThan(-0.02);
                expect(Math.max(...values)).toBeGreaterThan(0.02);
            }
            for (const attr of face.geometry.morphAttributes.position)
                expect(attr.count).toBe(socket.count);
            const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
            face.material.onBeforeCompile(shader);
            const { irisPigment, dermis, lensShape, whiskers } = shader.uniforms;
            const head = scene.getObjectByName(id + '_head');
            // Skin detail is laid out in a rest frame in mm. A compressed
            // face has its own origin and unit scale.
            const { lidLead } = shader.uniforms;
            const [x, y, z, mm] = shader.uniforms.headFrame.value;
            const sample = new Vector3().fromBufferAttribute(face.geometry.attributes.position, 0);
            const expected = head
                .worldToLocal(face.localToWorld(sample.clone()))
                .multiplyScalar(1000);
            expected.y -= 122;
            const projected = sample.multiplyScalar(mm).add(new Vector3(x, y, z));
            expect(projected.distanceTo(expected)).toBeLessThan(0.001);
            const fibres = head.getObjectByName(id + '_fibres');
            expect(fibres.material.uniforms.lidLead.value).toBe(lidLead.value);
            expect(Math.abs(lidLead.value)).toBeGreaterThan(0);
            expect(Math.abs(lidLead.value)).toBeLessThan(0.16);
            programs.add(face.material.customProgramCacheKey());
            tiles.add(dermis.value);
            irises.add(irisPigment.value.join(','));
            expect(lensShape.value > 0).toBe(['max', 'nina'].includes(id));
            expect(whiskers.value > 0).toBe(['theo', 'jules'].includes(id));
            for (const side of [-1, 1]) {
                const rows = new Set();
                for (let i = 0; i < socket.count; i++) {
                    if (socket.getZ(i) !== side || Math.abs(socket.getX(i)) > 0.6) continue;
                    // The five interior cornea rows must span the whole
                    // aperture. Lose one and the tear line moves off the lid.
                    expect(eyeSide.getX(i)).toBe(side);
                    rows.add(Math.round(socket.getW(i) * 6));
                }
                expect({ id, side, rows }).toEqual({ id, side, rows: new Set([1, 2, 3, 4, 5]) });
            }
        }
        expect(irises.size).toBe(stations.length);
        expect(programs.size).toBe(1);
        expect(tiles.size).toBe(1);
        const [tile] = tiles;
        expect(tile.image.data.byteLength).toBeLessThanOrEqual(16384);
        expect(tile.generateMipmaps).toBe(true);
    }
);

test.each(['glb', 'bin'])(
    'speech and gaze keep facial triangles facing forwards in the .%s',
    async ext => {
        const scene = await cast(ext === 'bin');
        const failures = [];
        for (const { owner } of stations) {
            const mesh = scene
                .getObjectByName(owner.toLowerCase() + '_head')
                .getObjectsByProperty('isMesh', true)
                .find(obj => obj.morphTargetDictionary);
            expect(mesh.geometry.attributes.socket).toBeDefined();
            const { Jaw, Smile, Purse, Blink, GazeX, GazeY } = mesh.morphTargetDictionary;
            const { attributes, index } = mesh.geometry;
            const vertices = Array.from({ length: attributes.position.count }, (_, i) =>
                mesh.getVertexPosition(i, new Vector3())
            );
            const ab = new Vector3();
            const ac = new Vector3();
            function normal(i) {
                const a = vertices[index.getX(3 * i)];
                const b = vertices[index.getX(3 * i + 1)];
                const c = vertices[index.getX(3 * i + 2)];
                return ab.subVectors(b, a).cross(ac.subVectors(c, a));
            }
            const rest = Array.from({ length: index.count / 3 }, (_, i) => normal(i).clone());
            function check() {
                vertices.forEach((v, i) => mesh.getVertexPosition(i, v));
                const triangle = rest.findIndex((n, i) => !(n.dot(normal(i)) > 0));
                if (triangle !== -1)
                    failures.push({ owner, weights: mesh.morphTargetInfluences.slice(), triangle });
            }
            const pose = mesh.morphTargetInfluences;
            expect(mesh.morphTargetDictionary).toMatchObject({
                CheekRaise: 7,
                LipBite: 8,
                LipLift: 9,
                JawShift: 10,
                LipPress: 11,
                LipFunnel: 12,
            });
            // Upper and lower lips tuck together or approach the
            // incisors, even with a partial smile and a lateral jaw.
            for (const [jaw, smile, round, cheek, bite, lift, slide, press, funnel = 0] of [
                [0, 0.27, 0.11, 0.2, 0, 0, 0, 1],
                [0.24, 0.24, 0.04, 0.16, 1, 0.92, -0.19, 0],
                [0.84, 0.35, 0, 0.34, 0, 0.62, 0.65, 0],
                [0.39, 0.08, 0.72, 0.09, 0, 0.24, -0.34, 0, 0.39],
                [0.78, 0.07, 0.8, 0.08, 0, 0.12, 0.39, 0, 0.78],
                [0.04, 0.93, 0, 0.76, 0, 0.11, 0, 0],
            ]) {
                pose[Jaw] = jaw;
                pose[Smile] = smile;
                pose[Purse] = round;
                pose.splice(7, 6, cheek, bite, lift, slide, press, funnel);
                check();
            }
            pose.fill(0);
            for (pose[Jaw] of [0, 0.5, 1]) {
                for (pose[Smile] of [-1, 0, 1]) {
                    for (pose[Purse] of [0, 0.5, 1]) check();
                }
            }
            // The lash lines intentionally meet at 1. Catch quantisation folds
            // just before closure, while the cornea is still visible.
            pose.fill(0);
            for (const blink of [0, 0.8, 0.96]) {
                pose[Blink] = blink;
                for (const [x, y] of [
                    [0.85, 0],
                    [-0.85, 0],
                    [0, 0.8],
                    [0, -0.8],
                    [-0.6, 0.56],
                ]) {
                    pose[GazeX] = x * (1 - blink);
                    pose[GazeY] = y * (1 - blink);
                    check();
                }
            }
        }
        expect(failures).toEqual([]);
    }
);

test('all five uniform panels share one skin and follow the exported joints', async () => {
    const scene = await cast(true);
    for (const { owner } of stations) {
        const id = owner.toLowerCase();
        const model = scene.getObjectByName(id);
        const parts = ['coat', 'sleeveL', 'sleeveR', 'trouserL', 'trouserR'];
        const part = name => model.getObjectByName(id + '_' + name);
        const count = parts.reduce(
            (n, name) =>
                n +
                part(name).getObjectByProperty('isMesh', true).geometry.attributes.position.count,
            0
        );
        const joints = Object.fromEntries(
            ['head', 'armL', 'armR', 'forearmL', 'forearmR', 'legL', 'legR', 'shinL', 'shinR'].map(
                name => [name, part(name)]
            )
        );
        const spine = new Group();
        model.add(spine);
        spine.add(joints.head, joints.armL, joints.armR, part('coat'));
        const drape = fitUniform(model, id, spine, joints);
        const skin = part('coat');
        expect(skin.isSkinnedMesh).toBe(true);
        // The renderer reuses this material's last uniform table when
        // alternating between a coat and an unskinned hand.
        const samplers = [true, false].map(skinning => {
            const shader = { skinning, uniforms: {}, vertexShader: '', fragmentShader: '' };
            skin.material.onBeforeCompile(shader);
            return shader.uniforms.twillTile.value;
        });
        expect(samplers[0].isTexture).toBe(true);
        expect(samplers[1]).toBe(samplers[0]);
        const { position, skinWeight } = skin.geometry.attributes;
        expect(position.count).toBe(count);
        const v = new Vector3();
        let drift = 0;
        for (let i = 0; i < count; i++) {
            const sum =
                skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i);
            drift = Math.max(drift, Math.abs(sum - 1));
        }
        expect(drift).toBeLessThan(1e-6);
        // The free sleeve and the opposite knee must bend independently.
        joints.forearmL.rotation.x = -1.4;
        joints.shinR.rotation.x = 0.8;
        drape();
        scene.updateMatrixWorld(true);
        const moved = new Set();
        for (let i = 0; i < count; i++) {
            skin.getVertexPosition(i, v);
            if (Math.abs(v.z - position.getZ(i)) > 0.1)
                moved.add(
                    (position.getX(i) > 0 ? 'left' : 'right') +
                        (position.getY(i) > 0.8 ? ' arm' : ' leg')
                );
        }
        expect([...moved].sort()).toEqual(['left arm', 'right leg']);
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

test.each(['glb', 'bin'])(
    'the .%s cast keeps the display aligned and combs a full head of hair',
    async ext => {
        const scene = await cast(ext === 'bin');
        const eyes = scene.getObjectByName('pipette_eyes');
        const visor = scene.getObjectByName('pipette_visor').getObjectByProperty('isMesh', true);
        const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
        visor.material.onBeforeCompile(shader);
        expect(eyes.visible).toBe(false);
        const { display, screenFit } = shader.uniforms;
        const [x, y, scale] = screenFit.value;
        const point = new Vector3();
        const surface = visor.geometry.attributes.position;
        const bounds = [];
        for (let i = 0; i < surface.count; ++i) {
            point.fromBufferAttribute(surface, i);
            bounds.push(Math.hypot(point.x * scale + x, point.y * scale + y));
        }
        expect(Math.max(...bounds)).toBeCloseTo(0.228, 2);
        eyes.position.x = 0.013;
        eyes.position.y -= 0.016;
        eyes.scale.y = 0.13;
        eyes.userData.vocal = 0.71;
        visor.material.onBeforeRender();
        expect(display.value[0]).toBeCloseTo(0.013);
        expect(display.value[1]).toBeCloseTo(-0.017);
        expect(display.value[2]).toBeCloseTo(0.13);
        expect(display.value[3]).toBeCloseTo(0.71);

        for (const { owner } of stations) {
            const id = owner.toLowerCase();
            const hair = scene.getObjectByName(id + '_strands');
            const { attributes, instanceCount, boundingSphere } = hair.geometry;
            const count = attributes.p0.count;
            expect(count).toBeGreaterThan(4000);
            expect(instanceCount).toBe(count);
            for (const key of ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'facing', 'fibre', 'dye']) {
                expect(attributes[key].count).toBe(count);
                expect(attributes[key].array.every(Number.isFinite)).toBe(true);
            }
            // Keep the hair on the head: no strand crosses the eyes and all
            // of them stay inside the volume used for culling.
            let astray = 0,
                blind = 0;
            for (let i = 0; i < count; i++) {
                for (const key of ['p0', 'p1', 'p2', 'p3', 'p4', 'p5']) {
                    point.fromBufferAttribute(attributes[key], i);
                    if (point.distanceTo(boundingSphere.center) > boundingSphere.radius) astray++;
                    if (
                        point.z > 0.08 &&
                        Math.abs(point.x) < 0.055 &&
                        Math.abs(point.y - 0.122) < 0.012
                    )
                        blind++;
                }
            }
            expect({ id, astray, blind }).toEqual({ id, astray: 0, blind: 0 });
            // Fewer strands far away, and the full head again up close.
            const camera = new PerspectiveCamera(31, 1, 0.01, 100);
            const renderer = { getContext: () => ({ drawingBufferHeight: 900 }) };
            const drawn = [0.5, 6, 0.5].map(depth => {
                hair.modelViewMatrix.makeTranslation(0, 0, -depth);
                hair.material.onBeforeRender(renderer, scene, camera);
                return hair.geometry.instanceCount;
            });
            expect(drawn[0]).toBe(count);
            expect(drawn[1]).toBeLessThan(count / 2);
            expect(drawn[2]).toBe(count);
        }
    }
);

test.each(['glb', 'bin'])(
    'close views of the .%s crew keep fibres on moving faces and lenses inside the eyewires',
    async ext => {
        const scene = await cast(ext === 'bin');
        const camera = new PerspectiveCamera(31, 1, 0.01, 100);
        const renderer = { getContext: () => ({ drawingBufferHeight: 900 }) };
        for (const { owner } of stations) {
            const id = owner.toLowerCase();
            const head = scene.getObjectByName(id + '_head');
            const face = head
                .getObjectsByProperty('isMesh', true)
                .find(n => n.morphTargetInfluences);
            const fibres = head.getObjectByName(id + '_fibres');
            const details = head.getObjectByName(id + '_dentition');
            const { oral, rim0 } = details.geometry.attributes;
            const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
            details.material.onBeforeCompile(shader);
            expect(shader.uniforms.oralPose.value).toBe(face.morphTargetInfluences);
            expect(shader.uniforms.tonguePose.value).toBe(head.userData.tongue);
            const parts = new Set();
            for (let i = 0; i < oral.count; i++) parts.add(oral.getX(i));
            expect(parts).toEqual(new Set([1, 2, 3, 4, 5]));
            expect(rim0.array.some(x => x < -0.003)).toBe(true);
            expect(rim0.array.some(x => x > 0.0001)).toBe(true);
            for (const attr of Object.values(details.geometry.attributes)) {
                expect(attr.count).toBe(oral.count);
                expect(attr.array.every(Number.isFinite)).toBe(true);
            }
            const { geometry, material } = fibres;
            expect(geometry.attributes.deltaC.array.some(x => x !== 0)).toBe(true);
            const { position, kind, deltaA, deltaB } = geometry.attributes;
            expect(position.count).toBeLessThan(65535);
            expect(material.uniforms.pose.value).toBe(face.morphTargetInfluences);
            for (const attr of Object.values(geometry.attributes)) {
                expect(attr.count).toBe(position.count);
                expect(attr.array.every(Number.isFinite)).toBe(true);
            }
            const travel = new Float32Array(7);
            const closing = new Set();
            const shift = new Vector3();
            const rotation = new Vector3();
            for (let i = 0; i < kind.count; i += 2) {
                const type = kind.getX(i);
                const a = shift.fromBufferAttribute(deltaA, i).length();
                const b = rotation.fromBufferAttribute(deltaB, i).length();
                travel[type] = Math.max(travel[type], a);
                if (type === 3 && a > 0.0001) closing.add(Math.sign(shift.y));
                if (type === 1) travel[0] = Math.max(travel[0], b);
            }
            expect(closing).toEqual(new Set([-1, 1])); // Both lash lines.
            expect(travel[2]).toBeGreaterThan(0.001); // brow
            expect(travel[3]).toBeGreaterThan(0.003); // closing lashes
            const bearded = id === 'theo' || id === 'jules';
            expect(travel[1] > 0.004).toBe(bearded);
            expect(travel[0] > 0.002).toBe(bearded);
            // Crossing the cutoff in either direction must restore the same geometry.
            expect(geometry.isInstancedBufferGeometry).toBe(true);
            expect(geometry.attributes.family.normalized).toBe(true);
            for (const depth of [0.5, 1, 20, 0.5]) {
                fibres.modelViewMatrix.makeTranslation(0, 0, -depth);
                material.onBeforeRender(renderer, scene, camera);
                expect(geometry.drawRange.count).toBe(depth <= 1 ? geometry.index.count : 0);
                expect(geometry.instanceCount).toBe(depth < 1 ? 3 : 1);
            }
            const lens = head.getObjectByName(id + '_lenses');
            expect(!!lens).toBe(id === 'nina' || id === 'max');
            if (!lens) continue;
            const rim = lens.geometry.attributes.position;
            const lensIndex = lens.geometry.index;
            const sides = new Set();
            for (let i = 0; i < lensIndex.count; i += 3) {
                const side = Math.sign(rim.getX(lensIndex.getX(i)));
                sides.add(side);
                for (let j = i; j < i + 3; j++) {
                    const v = lensIndex.getX(j);
                    expect(side * rim.getX(v)).toBeGreaterThan(0.009);
                    expect(rim.getZ(v)).toBeGreaterThan(0.098);
                    expect(rim.getZ(v)).toBeLessThan(0.145);
                }
            }
            expect(sides).toEqual(new Set([-1, 1]));
        }
    }
);

test('the six detailed maps match the square layout of the original fitting plates', async () => {
    const sharp = require('sharp');
    for (const { owner } of stations) {
        const file = owner.toLowerCase() + '.webp';
        const plate = await sharp(join('graphics/blender/portraits', file)).metadata();
        const map = await sharp(join('assets/lab/portraits', file)).metadata();
        expect([plate.width, plate.height]).toEqual([412, 412]);
        expect([map.width, map.height]).toEqual([plate.width * 4, plate.height * 4]);
    }
});

test('the mattes keep the face and drop the background of every portrait', async () => {
    const sharp = require('sharp');
    const { data, info } = await sharp('assets/lab/portraits/mattes.webp')
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([1536, 1024]);
    // The same order as the sheet in lab-likeness.js.
    const order = ['mira', 'theo', 'ava', 'max', 'nina', 'jules'];
    expect(readFileSync('graphics/lab-likeness.js', 'utf8')).toContain(
        "const order = ['" + order.join("', '") + "'];"
    );
    order.forEach((id, i) => {
        const alpha = (x, y) =>
            data[info.channels * ((512 * Math.floor(i / 3) + y) * 1536 + 512 * (i % 3) + x)];
        for (const [x, y] of [
            [256, 200],
            [256, 300],
            [256, 480],
        ])
            expect({ id, x, y, alpha: alpha(x, y) > 250 }).toEqual({ id, x, y, alpha: true });
        for (const [x, y] of [
            [8, 200],
            [503, 200],
        ])
            expect({ id, x, y, alpha: alpha(x, y) < 8 }).toEqual({ id, x, y, alpha: true });
    });
});

test('each portrait carries a centred pupil and distinct iris and hair detail', async () => {
    const sharp = require('sharp');
    const irises = new Set();
    const swatches = new Set();
    for (const { owner } of stations) {
        const pixels = await sharp(join('assets/lab/portraits', owner.toLowerCase() + '.webp'))
            .removeAlpha()
            .raw()
            .toBuffer();
        // Probe in stored pixel coordinates, before the GPU converts to linear RGB.
        function samples(x, y, width) {
            const values = [];
            for (let row = y; row < y + width; row += 3) {
                for (let col = x; col < x + width; col += 3) {
                    values.push(pixels[3 * (row * 1648 + col)]);
                }
            }
            return values;
        }
        const pupil = samples(1489, 129, 30);
        const iris = samples(1560, 129, 30);
        const hair = samples(640, 8, 400);
        expect(Math.max(...pupil)).toBeLessThan(12);
        for (const island of [iris, hair]) {
            expect(Math.max(...island) - Math.min(...island)).toBeGreaterThan(25);
        }
        irises.add(iris.join(','));
        swatches.add(hair.slice(0, 120).join(','));
    }
    expect(irises.size).toBe(stations.length);
    expect(swatches.size).toBe(stations.length);
});
