// Photograph the modelled crew from eight sides as guides for graphics/blender/turnaround/paint.py:
//     node scripts/turnaround-guides.cjs guides [mira,theo] [0,45,...]
// Each picture covers 420 mm, with the axis 20 mm in front of the ears. Keep
// the framing in step with graphics/lab-turnaround.js.
const path = require('node:path');
const fs = require('node:fs');
const capture = require('./cast-render.cjs');

const [, , output, names, angles] = process.argv;
const crew = names?.split(',') ?? ['mira', 'theo', 'ava', 'max', 'nina', 'jules'];
const yaws = angles?.split(',').map(Number) ?? [0, 45, 90, 135, 180, 225, 270, 315];
const size = 512;

async function studio({ THREE, loadTeam, fitUniform }, size) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(size, size);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    document.body.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x4a4a4c);
    // The lamps turn with the camera.
    const rig = new THREE.Group();
    scene.add(rig, new THREE.HemisphereLight(0xfff4ee, 0x95765c, 1.7));
    for (const [x, y, z, color, intensity] of [
        [-2.4, 2.1, 2.4, 0xffede1, 2.3],
        [1.95, 1.5, -2.1, 0xffc48b, 2.4],
        [2.2, 1.3, 2, 0xdceaff, 0.9],
    ]) {
        const light = new THREE.DirectionalLight(color, intensity);
        light.position.set(x, y, z);
        rig.add(light);
    }
    const { scene: team } = await loadTeam();
    for (const id of ['mira', 'theo', 'ava', 'max', 'nina', 'jules']) {
        const actor = team.getObjectByName(id);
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
    const camera = new THREE.OrthographicCamera(-0.21, 0.21, 0.21, -0.21, 0.1, 10);
    window.sit = (id, degrees) => {
        const actor = team.getObjectByName(id);
        const yaw = THREE.MathUtils.degToRad(degrees);
        actor.scale.setScalar(1);
        actor.position.set(0, 0, 0);
        actor.rotation.y = 0;
        scene.add(actor);
        actor.updateMatrixWorld(true);
        const centre = actor
            .getObjectByName(id + '_head')
            .localToWorld(new THREE.Vector3(0, 0.08, 0.02));
        rig.rotation.y = yaw;
        camera.position.set(3 * Math.sin(yaw), 0, 3 * Math.cos(yaw)).add(centre);
        camera.lookAt(centre);
        renderer.render(scene, camera);
        team.add(actor);
    };
}

capture(
    async (page, verify) => {
        await page.evaluate(() => window.ready);
        fs.mkdirSync(output, { recursive: true });
        for (const id of crew)
            for (const yaw of yaws) {
                await page.evaluate(view => window.sit(...view), [id, yaw]);
                verify();
                await page.screenshot({ path: path.join(output, `${id}_${yaw}.png`) });
            }
    },
    { viewport: { width: size, height: size } },
    `import * as THREE from 'three';
     import { loadTeam } from './graphics/models.js';
     import { fitUniform } from './graphics/lab-garment.js';
     window.ready = (${studio})({ THREE, loadTeam, fitUniform }, ${size});`
);
