// Re-bake the optical bench after generating the cast. Run npm run graphics,
// then node scripts/bench-cast.cjs [output-directory]. The page still uses
// the same AVIF/WebP plates without loading Three.js or a second actor rig.
const capture = require('./cast-render.cjs');
const sharp = require('sharp');
const path = require('node:path');
const fs = require('node:fs/promises');
const root = path.resolve(__dirname, '..');
const output = process.argv[2] || path.join(root, 'assets/lab/bench');

async function shoot(width) {
    const {
        THREE,
        loadTeam,
        loadTurnarounds,
        buildRoom,
        createScientist,
        stationIds,
        createTransfer,
        delivery,
    } = window.lab;
    // Keep the skyline, room and lab fixtures continuous across every cut.
    // Defocus each depth separately so the background never bleeds into a face.
    const height = Math.round((width * 9) / 16);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const frame = canvas.getContext('2d', { willReadFrequently: true });
    const renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        alpha: true,
    });
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.78;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const camera = new THREE.PerspectiveCamera(56, width / height, 0.025, 85);
    const space = new THREE.Scene();
    const room = buildRoom(space, false, stationIds.length);
    const [{ scene: models }] = await Promise.all([loadTeam(), space.userData.skylineReady]);
    camera.position.set(-2.2, 1.2, 2.4);
    camera.lookAt(-4.0, 0.81, -5.68);
    camera.updateMatrixWorld();
    room.update(3, camera, renderer);
    renderer.render(space, camera);
    function layer(blur) {
        frame.filter = 'blur(' + (width * blur) / 1000 + 'px)';
        frame.drawImage(renderer.domElement, 0, 0);
        frame.filter = 'none';
    }
    frame.fillStyle = '#271a12';
    frame.fillRect(0, 0, width, height);
    layer(1.8);
    const bg = frame.getImageData(0, 0, width, height);
    // Window light, a warm rim and the bounce from the polished worktop.
    const studio = new THREE.Scene();
    studio.environment = space.environment;
    renderer.toneMappingExposure = 0.95;
    studio.environmentIntensity = 0.35;
    studio.add(new THREE.HemisphereLight(0xffebde, 0x9d6646, 0.79));
    function light(position, color, intensity) {
        const key = new THREE.DirectionalLight(color, intensity);
        key.position.set(...position);
        key.target.position.set(-0.2, 1.5, 0);
        key.castShadow = true;
        key.shadow.mapSize.setScalar(1024);
        Object.assign(key.shadow.camera, {
            left: -0.65,
            right: 0.65,
            top: 0.65,
            bottom: -0.65,
            near: 0.1,
            far: 8,
        });
        key.shadow.normalBias = 0.001;
        key.shadow.radius = 3;
        studio.add(key, key.target);
    }
    light([-2, 2.95, -2.9], 0xffae58, 11);
    light([0.9, 2.45, 1.3], 0xffead1, 1.78);
    const apparatus = new THREE.Group();
    const transfer = createTransfer(apparatus);
    studio.add(apparatus);
    const cast = {};
    for (const [i, id] of stationIds.entries()) {
        if (id === 'pipette') continue;
        const actor = models.getObjectByName(id);
        actor.traverse(part => {
            if (part.isMesh) part.castShadow = true;
        });
        actor.visible = false;
        studio.add(actor);
        cast[id] = createScientist(actor, { shadow: () => () => {} }, id, i);
    }
    const turn = await loadTurnarounds(stationIds.map(id => cast[id]?.model).filter(Boolean));
    let phone = false;
    function character(id, x, y, yaw, span, focus, blur = 0) {
        // The phone sees the centre 26% of the plate, aligned at 31% in
        // the opening and 27% thereafter. Keep eyes above the beaker rim.
        if (phone) {
            x = blur ? (id === 'theo' ? 0.423 : 0.399) : id === 'mira' ? 0.303 : 0.278;
            y = blur ? 0.247 : 0.273;
            span *= blur ? 1.2 : 1.33;
        }

        const rig = cast[id];
        const mark = { x: 0, z: 0, facing: yaw, yaw, walk: 0, meeting: 0 };
        const floor = {
            snap: true,
            dt: 0,
            line: 0.37,
            tap: 0,
            mark,
            neighbour: mark,
            courier: mark,
            cup: 5.5,
            focusAt: focus,
            focusWeight: 1,
            inspect: 0,
            voice: 0,
            listen: 0,
            reaction: 0,
            point: 0,
        };
        apparatus.visible = id === 'max';
        if (id === 'max') {
            // Freeze the real transfer at the top of the inspection lift.
            // Offset the spindle as a unit and seat the vial against the pads.
            const [x, z, , yaw] = delivery;
            transfer(
                { run: phone ? 2 : 1, completed: 6, wet: 20 },
                { mark: { x, z, yaw } },
                floor,
                1.8,
                false
            );
            apparatus.position.set(0.201, 1.547, 0.3).sub(floor.witness);
            floor.witness.add(apparatus.position);
            apparatus.position.x += 0.01;
            apparatus.position.z += 0.006;
        }
        const cue = {
            floor,
            phase: 0.615,
            trial: { stage: id === 'ava' ? 'taste' : id === 'max' ? 'analyse' : 'brief' },
            batch: { batchId: 'B-402' },
            reading: '55 MPa',
            title: 'FUSE',
            progress: 0.5,
            vocal: 0,
        };
        rig.model.visible = true;
        rig.pose(3, false, false, 0, 0, cue, null);
        // Settle Ava's gaze and close the same eyelids used by the live rig.
        if (id === 'ava')
            rig.model.getObjectByName('ava_head').traverse(part => {
                const face = part.morphTargetInfluences;
                if (face?.length >= 7) {
                    face[2] = face[3] = 0;
                    face[6] = 1;
                    if (face.length > 7) face[7] = 0;
                }
            });
        // Frame from the rig's actual eye line. span is the vertical field
        // in metres at the eyes. x and y are fractions of the finished plate.
        const eye = rig.eyePosition(new THREE.Vector3());
        const distance = 1.45;
        camera.position.set(
            eye.x + ((0.5 - x) * span * width) / height,
            eye.y + (y - 0.5) * span,
            distance + eye.z
        );
        camera.rotation.set(0, 0, 0);
        camera.fov = (2 * Math.atan(span / (2 * distance)) * 180) / Math.PI;
        camera.updateProjectionMatrix();
        studio.updateMatrixWorld();
        camera.updateMatrixWorld();
        turn(camera);
        renderer.render(studio, camera);
        layer(blur);
        rig.model.visible = false;
    }
    // The moving glass, contact shadow and hand are supplied by bench.js.
    // The rear edge of the surface stays at 70% in desktop and phone crops.
    function counter() {
        const y = Math.round(height * 0.7);
        const gradient = frame.createLinearGradient(0, y, 0, height);
        for (const [t, c] of [
            [0, '#867767'],
            [0.02, '#534231'],
            [0.24, '#392a20'],
            [1, '#1e1712'],
        ])
            gradient.addColorStop(t, c);
        frame.fillStyle = gradient;
        frame.fillRect(0, y, width, height - y);
        frame.save();
        frame.translate(0, 1.55 * y);
        frame.scale(1, -0.55);
        frame.filter = 'blur(' + width * 0.012 + 'px)';
        frame.globalAlpha = 0.29;
        frame.drawImage(canvas, 0, 0, width, y, 0, 0, width, y);
        frame.restore();
        // Seeded directional grain breaks up the reflection on the brushed surface.
        const surface = frame.getImageData(0, y, width, height - y);
        let state = 23;
        const noise = () => (state = Math.imul(16807, state) >>> 0) / 4294967296 - 0.5;
        const pixels = surface.data;
        for (let v = 0; v < surface.height; v++) {
            let patina = 0;
            for (let u = 0; u < width; u++) {
                const p = (v * width + u) * 4;
                patina = patina * 0.87 + noise() * 5;
                const texture = ((patina + noise() * 15) * (1 - v / height) * pixels[p]) / 90;
                for (let c = 0; c < 3; c++) pixels[p + c] += texture;
            }
        }
        frame.putImageData(surface, 0, y);
    }
    window.paint = ([id, small]) => {
        phone = small;

        frame.putImageData(bg, 0, 0);
        if (id === 'mira') {
            character('theo', 0.443, 0.43, 0.15, 0.94, [0.4, 1.1, 0.7], 2);
            character('mira', 0.25, 0.36, 0.36, 0.57, [0.42, 1.3, 0.75]);
        } else if (id === 'max') {
            character('jules', 0.47, 0.387, -0.1, 0.87, [-0.3, 1.39, 0.5], 1.5);
            character('max', 0.246, 0.322, 0.15, 0.59, [0.2, 1.5, 0.4]);
        } else if (id === 'ava') {
            character('nina', 0.443, 0.4, -0.3, 0.88, [-0.3, 1.38, 0.5], 1.8);
            character('ava', 0.247, 0.342, 0.16, 0.646, [0.38, 1.44, 0.55]);
        }
        counter();
        const flare = frame.createRadialGradient(
            width * 0.084,
            height * 0.215,
            width * 0.025,
            width * 0.084,
            height * 0.215,
            width * 0.34
        );
        flare.addColorStop(0, 'rgba(255,224,144,.93)');
        flare.addColorStop(0.17, 'rgba(255,158,79,.30)');
        flare.addColorStop(0.4, 'rgba(248,137,72,.11)');
        flare.addColorStop(1, 'rgba(246,114,68,0)');
        frame.globalCompositeOperation = 'screen';
        frame.fillStyle = flare;
        frame.fillRect(0, 0, width, height);
        frame.globalCompositeOperation = 'source-over';
        const vignette = frame.createRadialGradient(
            width * 0.34,
            height * 0.33,
            0,
            width * 0.34,
            height * 0.33,
            width * 0.7
        );
        vignette.addColorStop(0, 'rgba(20,9,4,0)');
        vignette.addColorStop(1, 'rgba(22,10,5,.41)');
        frame.fillStyle = vignette;
        frame.fillRect(0, 0, width, height);
        return canvas.toDataURL().split(',')[1];
    };
}

async function render(page, verify) {
    await page.evaluate(shoot, 2508);
    const plates = [];
    const expose = async (id, small = false) =>
        Buffer.from(await page.evaluate(args => window.paint(args), [id, small]), 'base64');
    for (const id of ['room', 'mira', 'ava', 'max']) {
        const image = await expose(id);
        verify();
        const { channels } = await sharp(image).stats();
        if (channels[0].stdev < 15) throw new Error('Blank capture of ' + id);
        plates.push([id + '.avif', await encode(image, 1672, 941, 85000)]);
        const mobile = id === 'room' ? image : await expose(id, true);
        plates.push([id + '-small.avif', await encode(mobile, 1120, 630, 36000)]);
        if (id === 'room') plates.push(['room.webp', await encode(image, 1672, 941, 145000, true)]);
    }
    // Replace plates only after the entire series renders within budget.
    await fs.mkdir(output, { recursive: true });
    for (const [file, image] of plates) {
        await fs.writeFile(path.join(output, file), image);
        console.log(file, image.length);
    }
}

async function encode(frame, width, height, budget, webp = false) {
    const image = sharp(frame).removeAlpha().resize(width, height);
    for (const quality of webp ? [87, 82, 76] : [62, 54, 46, 38]) {
        const bytes = await image
            .clone()
            .toFormat(webp ? 'webp' : 'avif', { quality, effort: 4 })
            .toBuffer();
        if (bytes.length <= budget) return bytes;
    }
    throw new Error('Bench plate exceeded its asset budget');
}

const imports = `
        import * as THREE from 'three';
        import {createTransfer,delivery} from './graphics/pilot-transfer.js';
        import {loadTeam,loadTurnarounds} from './graphics/models.js';
        import {buildRoom} from './graphics/lab-room.js';
        import {stationIds,createScientist} from './graphics/lab-motion.js';
        window.lab={THREE,loadTeam,loadTurnarounds,buildRoom,createScientist,stationIds,createTransfer,delivery};`;
capture(render, {}, imports);
