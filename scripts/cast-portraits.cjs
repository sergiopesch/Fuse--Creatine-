// Rebuild the Lab Book and speaker photos from the same shaded meshes as
// the floor. assets/lab/portraits contains model textures, never UI images.
const capture = require('./cast-render.cjs');
const sharp = require('sharp');
const path = require('node:path');
const fs = require('node:fs/promises');
const { stations } = require('../graphics/pilot-run');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'assets/lab/headshots');
const subjects = [...stations.map(({ owner }) => owner.toLowerCase()), 'pipette'];

async function studio({ THREE, loadTeam, loadTurnarounds, fitUniform }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(896, 896);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.015;
    document.body.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(19, 1, 0.1, 5);
    const scene = new THREE.Scene();
    // Warm key on grey paper. Keep the head silhouette distinct at
    // the small sizes used for captions and station controls.
    const paper = document.createElement('canvas');
    paper.width = paper.height = 256;
    const ctx = paper.getContext('2d');
    const wash = ctx.createRadialGradient(82, 132, 12, 92, 132, 188);
    wash.addColorStop(0, '#a58d7d');
    wash.addColorStop(0.54, '#66544b');
    wash.addColorStop(1, '#292227');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 256, 256);
    scene.background = new THREE.CanvasTexture(paper);
    scene.background.colorSpace = THREE.SRGBColorSpace;
    function light(x, y, z, color, intensity) {
        const source = new THREE.DirectionalLight(color, intensity);
        source.position.set(x, y, z);
        scene.add(source);
    }
    light(-2.4, 2.1, 2.4, 0xffede1, 2.12);
    light(1.95, 1.5, -2.1, 0xffc48b, 6.45);
    light(2.2, 1.3, 2, 0xdceaff, 0.71);
    scene.add(new THREE.HemisphereLight(0xfff4ee, 0x95765c, 1.69));
    const { scene: crew } = await loadTeam();
    // Dress them as on the floor, which also fits the photographic layer.
    for (const id of ['mira', 'theo', 'ava', 'max', 'nina', 'jules']) {
        const actor = crew.getObjectByName(id);
        const joints = Object.fromEntries(
            'head armL armR forearmL forearmR legL legR shinL shinR'
                .split(' ')
                .map(key => [key, actor.getObjectByName(id + '_' + key)])
        );
        const spine = new THREE.Group();
        spine.position.y = 0.95;
        actor.add(spine);
        const { armL, armR, head } = joints;
        for (const part of [armL, armR, head, actor.getObjectByName(id + '_coat')]) {
            part.position.y -= 0.95;
            spine.add(part);
        }
        fitUniform(actor, id, spine, joints)();
    }
    const surround = await loadTurnarounds(crew.children);
    // Shoulder angle, counter-turn, tilt, brow, smile and relaxed lid.
    const turns = {
        jules: [0.46, -0.32, -0.05, 0.12, 0.61, 0.115],
        nina: [-0.4, 0.29, 0.072, 0.21, 0.58, 0.08],
        theo: [-0.5, 0.34, -0.036, 0.13, 0.47, 0.098],
        ava: [0.38, -0.28, 0.064, 0.16, 0.75, 0.069],
        mira: [-0.34, 0.26, -0.052, -0.05, 0.61, 0.183],
        max: [0.32, -0.23, 0.037, -0.09, 0.49, 0.076],
        pipette: [-0.29, 0.12, -0.09],
    };
    window.sit = id => {
        const robot = id === 'pipette';
        const actor = crew.getObjectByName(id);
        const [yaw, turn, tilt, brow, smile, lid] = turns[id];
        actor.scale.setScalar(1);
        actor.rotation.y = yaw;
        const head = actor.getObjectByName(id + '_head');
        head.rotation.set(0, turn, tilt, 'YXZ');
        if (!robot) {
            const mesh = head
                .getObjectsByProperty('isMesh', true)
                .find(m => m.morphTargetInfluences);
            mesh.morphTargetInfluences.splice(
                0,
                7,
                0,
                brow,
                (-(yaw + turn) * (1 - lid)) / 0.37,
                0.05,
                smile,
                0,
                lid
            );
            mesh.morphTargetInfluences[7] = 0.63 * smile * (1 - lid);
        }
        const centre = robot ? 0.822 : id === 'ava' ? 1.654 : 1.626;
        camera.position.set(0, centre + 0.028, robot ? 2.18 : 1.2);
        camera.lookAt(0, centre, 0);
        scene.add(actor);
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        surround(camera);
        renderer.render(scene, camera);
        crew.add(actor);
    };
}

async function render(page, verify) {
    await page.evaluate(() => window.ready);
    const images = new Map();
    for (const id of subjects) {
        await page.evaluate(name => window.sit(name), id);
        const image = await sharp(await page.screenshot())
            .resize(224)
            .webp({ quality: 88, effort: 6 })
            .toBuffer();
        verify();
        if (image.length < 1000 || image.length > 15000)
            throw new Error('Unexpected portrait size for ' + id);
        images.set(id, image);
        console.log(id, image.length, 'bytes');
    }
    await fs.mkdir(output, { recursive: true });
    for (const [id, image] of images) await fs.writeFile(path.join(output, id + '.webp'), image);
}

capture(
    render,
    { viewport: { width: 896, height: 896 } },
    `import * as THREE from 'three';
                import { loadTeam, loadTurnarounds } from './graphics/models.js';
                import { fitUniform } from './graphics/lab-garment.js';
                window.ready = (${studio})({ THREE, loadTeam, loadTurnarounds, fitUniform });`
);
