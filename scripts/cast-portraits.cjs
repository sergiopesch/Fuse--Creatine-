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

async function studio({ THREE, loadTeam }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(560, 560);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.07;
    document.body.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(19, 1, 0.1, 5);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x534943);
    function light(x, y, z, color, intensity) {
        const source = new THREE.DirectionalLight(color, intensity);
        source.position.set(x, y, z);
        scene.add(source);
    }
    light(-2, 2.5, 2, 0xffeee1, 2.1);
    light(2, 1.3, -2, 0xffd6b8, 4.4);
    light(2, 1.5, 2, 0xf2f7ff, 0.65);
    scene.add(new THREE.HemisphereLight(0xfff4ee, 0x95765c, 1.94));
    const { scene: crew } = await loadTeam();
    const turns = {
        jules: 0.13,
        nina: -0.09,
        theo: -0.14,
        ava: 0.08,
        mira: -0.1,
        max: 0.1,
        pipette: -0.21,
    };
    window.sit = id => {
        const robot = id === 'pipette';
        const actor = crew.getObjectByName(id);
        actor.scale.setScalar(1);
        actor.rotation.y = turns[id];
        const centre = robot ? 0.822 : id === 'ava' ? 1.66 : 1.637;
        camera.position.set(0, centre + 0.028, robot ? 2.18 : 1.13);
        camera.lookAt(0, centre, 0);
        scene.add(actor);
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
    { viewport: { width: 560, height: 560 } },
    `import * as THREE from 'three';
                import { loadTeam } from './graphics/models.js';
                window.ready = (${studio})({ THREE, loadTeam });`
);
