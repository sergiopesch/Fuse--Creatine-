import * as THREE from 'three';
import { fitUniform } from './lab-garment.js';
import { createHairMotion } from './lab-strands.js';
import { createGait } from './lab-gait.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createExpression, createContacts, pressing, reactionTo } from './lab-performance.js';
import { createDelivery, shifting, stance } from './lab-prosody.js';
import { angleDelta, cycleTime, envelope, positionAt } from './lab-blocking.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const { sin, cos, PI } = Math;

// Top of each fitted model in metres. Labels and the camera use the same heights.
const heights = {
    theo: 1.875,
    mira: 1.775,
    max: 1.83,
    jules: 1.84,
    nina: 1.7,
    ava: 1.92,
    pipette: 1.05,
};
export const stationIds = Object.keys(heights);

// Resting elbow and gesture arc for the free hand. Jules presents the
// vial, Nina traces a short circle, Theo closes a grip, Ava opens hers
// and Max sweeps the sample toward the scanner. Mira holds the tablet.
// Values are arm side, rest flexion, lift, inward sweep, finger closure.
const gestures = {
    jules: [1, 0.49, 0.98, 0.51, 0.14],
    nina: [-1, 0.52, 0.79, 0.29, 0.18],
    theo: [1, 0.56, 1.13, 0.26, 0.65],
    ava: [1, 0.64, 0.76, -0.11, 0.07],
    max: [-1, 0.48, 0.89, 0.08, 0.21],
};

// Retain the original rigs for animation and precise ray picking. Shared
// rigid finishes render in native multi-draw. Fabrics use a skeleton per person.
// Browsers without WEBGL_multi_draw render the individual joints as usual.
export function batchTeam(scene, models) {
    const surfaces = new Map();
    for (const model of models) {
        model.traverse(part => {
            // Keep independent morph weights and bone palettes.
            if (part.isSkinnedMesh || part.morphTargetInfluences?.length) return;
            if (!part.isMesh || part.isInstancedMesh || !part.geometry.index || !part.receiveShadow)
                return;
            // Quantized meshes may use distinct layouts for the same material.
            const layout = Object.entries(part.geometry.attributes).map(([key, a]) =>
                [key, a.itemSize, a.normalized, a.array.constructor.name].join(':')
            );
            const key = part.material.id + ' ' + layout.join(' ');
            if (!surfaces.has(key)) surfaces.set(key, []);
            surfaces.get(key).push(part);
        });
    }
    const joints = [];
    for (const parts of surfaces.values()) {
        if (parts.length < 5) continue;
        let vertices = 0,
            indices = 0;
        for (const part of parts) {
            vertices += part.geometry.attributes.position.count;
            indices += part.geometry.index.count;
        }
        const batch = new THREE.BatchedMesh(parts.length, vertices, indices, parts[0].material);
        batch.receiveShadow = true;
        batch.frustumCulled = false; // Batch bounds move. Use per-part frustum culling.
        batch.sortObjects = false;
        scene.add(batch);
        for (const part of parts) {
            const id = batch.addInstance(batch.addGeometry(part.geometry));
            part.layers.set(1);
            joints.push({ batch, id, part });
        }
    }
    // Three updates the full rig hierarchy immediately before this hook.
    scene.onBeforeRender = () => {
        for (const { batch, id, part } of joints) {
            // A moving joint (including eyelids) can be a mesh or a group.
            let node = part;
            while (node && node.visible) node = node.parent;
            batch.setVisibleAt(id, !node);
            if (!node) batch.setMatrixAt(id, part.matrixWorld);
        }
    };
}

function makeSample(coffee) {
    const vessel = new THREE.Group();
    function layer(top, base, height, y, color) {
        const m = new THREE.Mesh(
            new THREE.CylinderGeometry(top, base, height, 20),
            new THREE.MeshStandardMaterial({ color, roughness: 0.4 })
        );
        m.position.y = y;
        vessel.add(m);
    }
    if (coffee) {
        // Hollow porcelain lip with headroom above the reference coffee.
        const porcelain = new THREE.MeshStandardMaterial({ color: 0xf3efdd, roughness: 0.25 });
        const profile = [
            [0, -0.035],
            [0.029, -0.035],
            [0.032, -0.032],
            [0.044, 0.035],
            [0.043, 0.037],
            [0.041, 0.037],
            [0.039, 0.026],
            [0, 0.026],
        ].map(([x, y]) => new THREE.Vector2(x, y));
        vessel.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 32), porcelain));
        layer(0.0395, 0.039, 0.0015, 0.027, 0xb66f38);
        layer(0.037, 0.037, 0.001, 0.028, 0x482111);
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.004, 6, 16), porcelain);
        handle.position.set(-0.044, 0.003, 0);
        vessel.add(handle);
    } else {
        // A 40 × 110 mm stock vial. The knuckles wrap around the middle,
        // leaving the screw cap and the batch stripe above the index finger.
        layer(0.0195, 0.0195, 0.098, -0.005, 0x9d521e);
        layer(0.0198, 0.0198, 0.045, 0.007, 0xf7e5c3);
        layer(0.02, 0.02, 0.003, 0.026, 0xe65a35);
        layer(0.021, 0.021, 0.013, 0.049, 0x33251c);
    }
    return vessel;
}

function makeTablet(robot) {
    const group = new THREE.Group();
    const width = robot ? 0.38 : 0.29;
    const height = robot ? 0.195 : 0.184;
    // Front and back share a single shell. A small strip graph reads from
    // the opposite side of the bench when the camera orbits behind the team.
    const shell = new THREE.Mesh(
        new RoundedBoxGeometry(width, height, 0.019, 2, 0.009),
        new THREE.MeshStandardMaterial({ color: 0x403d3a, metalness: 0.42, roughness: 0.38 })
    );
    group.add(shell);
    // The outward-facing case doubles as an engraved equipment tag.
    const plate = document.createElement('canvas');
    plate.width = 384;
    plate.height = 128;
    const ctx = plate.getContext('2d');
    ctx.fillStyle = '#322f2d';
    ctx.fillRect(0, 0, 384, 128);
    ctx.fillStyle = '#ff4829';
    ctx.textAlign = 'center';
    ctx.font = 'italic 900 80px sans-serif';
    ctx.fillText('FUSE', 192, 79);
    ctx.fillStyle = '#f3e4d4';
    ctx.font = 'bold 23px monospace';
    ctx.fillText(robot ? 'SAMPLE RAIL' : 'FORMULATION', 192, 110);
    const mark = new THREE.CanvasTexture(plate);
    mark.colorSpace = THREE.SRGBColorSpace;
    const badge = new THREE.Mesh(
        new THREE.PlaneGeometry(0.161, 0.054),
        new THREE.MeshBasicMaterial({ map: mark })
    );
    badge.position.z = -0.0096;
    badge.rotation.y = PI;
    group.add(badge);
    // Draw the actual procedure and batch settings on the instrument. Only
    // the playhead moves between steps, keeping texture uploads off the loop.
    const panel = document.createElement('canvas');
    panel.width = 448;
    panel.height = 240;
    const readout = panel.getContext('2d');
    const texture = new THREE.CanvasTexture(panel);
    texture.colorSpace = THREE.SRGBColorSpace;
    const display = new THREE.Mesh(
        new THREE.PlaneGeometry(width - 0.025, height - 0.025),
        new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
    );
    display.position.z = 0.0103;
    group.add(display);
    const progress = new THREE.Mesh(
        new THREE.PlaneGeometry(width - 0.07, 0.008),
        new THREE.MeshBasicMaterial({ color: 0xff6541, toneMapped: false })
    );
    progress.position.set(0, -height * 0.34, 0.0109);
    group.add(progress);
    let previous;
    group.userData.update = cue => {
        const stage = cue?.title ?? cue?.trial?.stage ?? 'brief';
        const batch = cue?.batch;
        const value = batch?.batchId ?? 'FUSE';
        const key = value + stage + (cue?.reading ?? '');
        const amount = cue?.progress ?? cue?.phase ?? 0;
        progress.scale.x = Math.max(0.001, amount);
        progress.position.x = ((width - 0.07) * (amount - 1)) / 2;
        if (key === previous) return;
        previous = key;
        readout.fillStyle = '#15171b';
        readout.fillRect(0, 0, 448, 240);
        readout.fillStyle = '#ff7548';
        readout.font = 'bold 28px monospace';
        readout.fillText(value + '   /   ' + (robot ? 'RAIL' : 'FORMULATION'), 32, 52);
        readout.fillStyle = '#fff9ea';
        readout.font = 'bold 67px sans-serif';
        readout.fillText(stage.toUpperCase(), 30, 127);
        readout.font = 'bold 25px monospace';
        readout.fillStyle = '#bba79a';
        const label =
            batch?.grit !== undefined && (stage === 'brief' || stage === 'decide')
                ? `${batch.seconds} s   GRIT ${batch.grit}   TASTE ${batch.taste}`
                : batch?.temperatureC !== undefined
                  ? batch.temperatureC +
                    '°C   ' +
                    batch.stirRateRpm +
                    ' RPM   ' +
                    batch.compressionKpa +
                    ' kPa'
                  : 'SIMULATION';
        readout.fillText(cue?.reading ?? label, 32, 176, 380);
        texture.needsUpdate = true;
    };
    group.userData.update();
    return group;
}

// The direction to a speaker behind a bench crosses ±π. Keep the eyes ahead
// there instead of making the whole upper body spin through an instant turn.
function lookOffset(angle, yaw) {
    const delta = angleDelta(angle, yaw);
    return delta * (1 - smoothstep(Math.abs(delta), 2.18, PI));
}

// Limit turns in radians per second. A handoff can change the goal by
// half a turn between two frames, even when the simulation runs at 60 Hz.
function followAngle(current, goal, speed, response, actor) {
    if (!actor || actor.snap) return goal;
    const step = speed * actor.dt;
    const delta = angleDelta(goal, current) * (1 - Math.exp(-response * actor.dt));
    return current + clamp(delta, -step, step);
}

// Bring a body round with weight behind it: build up speed, then settle.
// The head and eyes are quicker, so they arrive first.
function pivotTo(current, goal, momentum, response, actor) {
    if (!actor || actor.snap) {
        momentum.speed = 0;
        return goal;
    }
    const { dt } = actor;
    const delta = angleDelta(goal, current);
    const decay = Math.exp(-response * dt);
    const pull = (momentum.speed - response * delta) * dt;
    const next = delta - (delta + pull) * decay;
    momentum.speed = clamp((momentum.speed + response * response * delta * dt) * decay, -3.1, 3.1);
    return current + clamp(next, -3.1 * dt, 3.1 * dt);
}

function gazeAt(to, from) {
    return lookOffset(Math.atan2(to.x - from.x, to.z - from.z), from.facing);
}

// Each forearm rotates in its upper arm's local frame. Reparenting just the
// upper body lets people lean in to look at a result without moving their feet.
export function createScientist(model, room, id, index) {
    const height = heights[id];
    const robot = id === 'pipette';
    const holding = id === 'mira' || robot;
    const pair = id === 'mira' || id === 'theo';
    const phase = 1.73 * index;
    const inspectionOffset = pair ? 0 : id === 'jules' || id === 'max' ? 1.7 : 3.5;
    const joints = {};
    for (const joint of [
        'head',
        'armL',
        'armR',
        'forearmL',
        'forearmR',
        'legL',
        'legR',
        'shinL',
        'shinR',
        'footL',
        'footR',
    ]) {
        joints[joint] = model.getObjectByName(id + '_' + joint);
    }
    const shadow = room.shadow(joints.footL, joints.footR);
    const gait = robot ? null : createGait(model, joints);
    const lids = model.getObjectByName(id + (robot ? '_eyes' : '_lids'));
    const displayHeight = robot ? lids.position.y : 0;
    const spine = new THREE.Group();
    spine.position.y = robot ? 0 : 0.95;
    model.add(spine);
    if (!robot) {
        for (const part of [
            joints.armL,
            joints.armR,
            joints.head,
            model.getObjectByName(id + '_coat'),
        ]) {
            part.position.y -= spine.position.y;
            spine.add(part);
        }
    }
    const drape = robot ? null : fitUniform(model, id, spine, joints);
    const expression = createExpression(id, joints);
    const sway = createHairMotion(joints.head, id);
    const deliver = createDelivery(id, index);
    let apart = 0;
    const momentum = { speed: 0 };
    const carried = new THREE.Vector3(-0.28, 0, 0);
    model.traverse(part => {
        if (part.isMesh) part.receiveShadow = true;
    });
    const sampling = id === 'ava' || id === 'jules';
    const vessel = sampling ? makeSample(id === 'ava') : null;
    if (vessel) model.add(vessel);
    const tablet = holding ? makeTablet(robot) : null;
    if (tablet) model.add(tablet);
    const contacts = createContacts(model, id, spine, joints, vessel);
    const palmLocal = new THREE.Vector3();
    const palmRight = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const align = new THREE.Quaternion();
    // Store the unassisted arm pose separately from the reach solver.
    const armPoses = [{}, {}];
    const [side, flex, arc, sweep, curlAmount] = gestures[id] || [];
    const target = new THREE.Vector3();

    const mark = {},
        neighbour = {},
        courier = {};
    function pose(time, speaking, active, attention, viewer, cue, visitor) {
        const t = time + phase;
        const breath = sin(time * (1.32 + 0.053 * index) + phase);
        const floor = cue?.floor;
        const cycle = floor?.cup ?? cycleTime(time);
        const stage = cue?.trial?.stage;
        const beatTime = cue?.phase ?? 0;
        const trigger = floor?.tap ?? pressing(id, stage, beatTime);
        const taste = stage === 'taste';
        const sip = taste && id === 'ava' ? envelope(beatTime, 0.51, 0.675, 0.774, 0.935) : 0;
        const collect =
            id === 'ava'
                ? envelope(cycle, 4.5, 4.6, 4.74, 4.87) + envelope(cycle, 6.27, 6.4, 6.54, 6.67)
                : 0;
        const examining =
            stage === 'analyse' && (id === 'max' || id === 'jules')
                ? envelope(beatTime, 0.51, 0.64, 0.86, 0.98)
                : 0;
        const delivering =
            floor?.present ||
            ((stage === 'release' || stage === 'mix') && robot
                ? envelope(beatTime, 0.05, 0.21, 0.67, 0.94)
                : 0);
        const deciding =
            stage === 'decide' && (id === 'mira' || id === 'nina')
                ? envelope(beatTime, 0.27, 0.4, 0.715, 0.8)
                : 0;
        const operating = Math.max(trigger, collect, sip, examining, delivering, deciding);

        const location = floor?.mark ?? positionAt(id, time, mark);
        const { x, z, yaw, partner, walk, meeting } = location;
        model.position.set(x, 0.003, z);
        const still = 1 - walk;

        // A turn is a question and reply. Gesture and lip envelopes close
        // between lines, leaving the listener time to nod before answering.
        const part = cue ? cue.phase * 2 : time / 4.25;
        const line = floor?.line ?? part % 1;
        const sentence = envelope(line, 0, 0.12, 0.81, 0.98);
        const inPair = floor ? meeting > 0.1 : cue && (cue.from === id || cue.to === id);
        const speaker = cue ? cue.speaker === id : speaking;
        const reply = (floor?.voice ?? Number(speaker)) * sentence;
        const listen = (floor?.listen ?? Number(cue?.listener === id)) * sentence;
        const conversation = floor ? meeting : inPair ? envelope(cue.phase, 0, 0.1, 0.88, 1) : 0;
        const other = !floor && inPair ? (cue.from === id ? cue.to : cue.from) : partner;
        const remote = other !== partner ? conversation : 0;
        // Shared rhythms belong to a work surface, so the observer can see
        // the object rise before the second worker points to the reading.
        const sampleTime = time + inspectionOffset;
        const show = smoothstep(cos(0.98 * sampleTime - 1.06), -0.59, 0.8);
        const reading =
            id === 'mira' && (stage === 'mix' || stage === 'press')
                ? envelope(beatTime, 0, 0.19, 0.56, 0.83)
                : 0;
        const live = floor && !floor.snap && !robot;
        // With nothing to run, look down at the work every few seconds, but
        // stay turned towards the visitor.
        const lull =
            live && floor.roaming && !meeting && !floor.exchange
                ? still * envelope((t + 1.4 * index) % 10.3, 5.3, 6.1, 8.7, 9.6)
                : 0;
        const inspect = Math.max(
            floor?.inspect ?? meeting * (1 - remote) * show * (1 - operating),
            examining,
            reading,
            deciding
        );

        // In the room the job supplies each check. Keep the vial and
        // tablet at rest between readings, with only breathing motion.
        const check = live
            ? 0.24 + 0.08 * breath + 0.64 * Math.max(inspect, 0.8 * lull)
            : smoothstep(cos(t * 0.82), -0.12, 0.84);
        const gesture = envelope(line, 0.08, 0.25, 0.46, 0.73);
        // In the room the whole upper body keeps time with the voice.
        const told = live ? deliver(t, floor, reply) : null;
        const explaining = told ? told.raise * (1 - operating) : reply * gesture;
        const stroke = told ? told.stroke : 0;
        const present =
            still *
            (0.25 * check +
                0.4 * reply +
                0.35 * inspect +
                0.55 * delivering +
                (active ? 0.06 * sentence : 0));
        const glance = attention * still * (1 - operating);
        const lift = sampling
            ? still *
              Math.max(0.88 * inspect, 0.76 * reply, 0.52 * check, examining, taste ? 0.68 : 0) *
              (1 - 0.66 * glance)
            : 0;
        const beat = (t + 0.31 * sin(0.6 * t)) % (3.8 + index * 0.13);
        const blink = floor?.snap
            ? 0
            : robot
              ? smoothstep(beat, 1, 1.07) * (1 - smoothstep(beat, 1.1, 1.23))
              : expression.blink(t, beatTime, !floor && inPair, floor, viewer);
        if (!robot && lids) {
            lids.visible = blink > 0.02;
            lids.scale.y = Math.max(0.001, blink);
            lids.position.z = 0.09 + 0.004 * (1 - blink);
        }

        // At the bench follow a colleague's eyes, then the sample. When
        // Pipette arrives, the nearest worker looks down at its display.
        const peer = floor?.neighbour ?? positionAt(partner, time, neighbour);
        let focus = meeting;
        let turn = gazeAt(peer, location) * meeting;
        if (remote > 0) {
            positionAt(other, time, courier);
            turn = lerp(turn, gazeAt(courier, mark), remote);
            focus = Math.max(focus, remote);
        }
        let delivery = 0;
        if (!robot) {
            const runner = floor?.courier ?? positionAt('pipette', time, courier);
            if (runner.partner === id) {
                delivery = runner.meeting * (1 - conversation) * 0.83;
                turn = lerp(turn, gazeAt(runner, location), delivery);
                focus = Math.max(focus, delivery);
            }
        }
        if (floor?.exchangePeer && floor.exchange > 0.01) {
            const exchange = floor.exchange * (1 - operating);
            // Turn far enough to meet a named colleague, even across the
            // scales where the two working headings face away from each other.
            const colleague = floor.exchangePeer;
            const bearing = Math.atan2(colleague.x - x, colleague.z - z);
            turn = lerp(turn, angleDelta(bearing, location.facing), exchange);
            focus = Math.max(focus, exchange);
        }
        // Acknowledge a visitor in front of the bench between tasks. Taper
        // attention at the edge of the field of view to avoid abrupt turns.
        if (visitor && !inPair && !operating && (!floor || floor.roaming)) {
            const range = Math.hypot(visitor.x - x, visitor.z - z);
            const angle = angleDelta(Math.atan2(visitor.x - x, visitor.z - z), location.facing);
            const notice =
                (1 - smoothstep(range, 1.15, 2.65)) *
                (1 - smoothstep(Math.abs(angle), 1.18, 2.12)) *
                (1 - delivery) *
                (1 - (floor?.exchange ?? 0)) *
                still;
            turn = lerp(turn, angle, notice);
            focus = Math.max(focus, notice);
        }
        const orient =
            still *
            (1 - 0.86 * inspect * (1 - delivery)) *
            (1 - glance) *
            (1 - Math.max(trigger, collect, delivering));
        // Keep the eyes on the speaker between short looks at the equipment.
        const vocal = cue?.vocal === undefined ? undefined : speaker ? cue.vocal : 0;
        expression.speak(
            t,
            reply,
            vocal,
            listen,
            blink,
            turn,
            Math.max(inspect, trigger, collect),
            sip,
            glance,
            floor?.reaction ?? (inPair ? reactionTo(cue) : 0),
            floor,
            speaker ? cue?.articulation : undefined,
            told?.brow
        );
        const pivot = clamp(turn * (robot ? 0.26 : 0.64), -1.52, 1.52) * orient;
        // A selected operator can turn away from the back wall to answer.
        // Let the feet carry a large turn and keep the neck within its range.
        const toward = floor
            ? angleDelta(viewer, yaw)
            : lookOffset(viewer, location.facing + pivot);
        if (robot) {
            // Pipette checks the tray on approach and looks up at the
            // recipient on handoff. Keep the LEDs on the curved visor.
            const tray = Math.max(inspect, delivering * (1 - focus));
            const aim = lerp(turn, toward, glance);
            lids.position.x = 0.015 * Math.tanh(1.45 * aim) * still * (1 - tray);
            const confirm = floor?.snap ? 0 : listen * envelope(line, 0.32, 0.42, 0.48, 0.65);
            lids.userData.vocal = floor?.snap ? 0 : (vocal ?? 0);
            const pulse = 0.09 * lids.userData.vocal;
            lids.position.y = displayHeight + 0.011 * focus - 0.016 * tray + 0.004 * confirm;
            lids.scale.y =
                (1 - 0.87 * blink) * (1 - 0.16 * tray + 0.07 * listen - 0.21 * confirm + pulse);
        }
        const shoulderTurn = floor ? toward - clamp(toward * 0.36, -0.48, 0.48) : 0.58 * toward;
        const previousYawRoot = model.rotation.y;
        const previousBody = previousYawRoot + spine.rotation.y;
        const desired = yaw + pivot + shoulderTurn * glance + 0.016 * breath * still;
        model.rotation.y = live
            ? pivotTo(model.rotation.y, desired, momentum, 7.5 + 4.5 * walk, floor)
            : followAngle(model.rotation.y, desired, 3.75, 11, floor);
        const swing = robot ? 0 : gait(location, floor, t);
        shadow(model.position.x, model.position.z);
        // Follow a reading with the shoulders once the eyes have found
        // it. Stay square during a physical reach or an exchange.
        const tracking = live
            ? floor.focusWeight * still * (1 - Math.max(operating, glance, focus, floor.switchLook))
            : 0;
        const follow = tracking
            ? lookOffset(Math.atan2(floor.focusAt[0] - x, floor.focusAt[2] - z), yaw)
            : 0;
        const review = floor?.review ?? 0;
        const lean = review * (1 - (floor?.point ?? 0));
        spine.rotation.x = followAngle(
            spine.rotation.x,
            still *
                (0.033 +
                    0.102 * inspect +
                    0.05 * delivery +
                    0.045 * lean +
                    0.009 * breath +
                    (told ? 0.024 * told.voice + 0.3 * told.nod : 0) +
                    0.11 * trigger +
                    0.166 * collect -
                    0.037 * sip),
            1.25,
            16,
            floor
        );
        spine.rotation.y = followAngle(
            spine.rotation.y,
            turn * 0.105 * orient +
                (told ? 0.75 * told.yaw : 0) +
                tracking * clamp(0.33 * follow, -0.38, 0.38) +
                0.036 * sin(t * 0.82) * still +
                0.22 * swing +
                0.047 * listen * envelope(line, 0.18, 0.46, 0.55, 0.94),
            1.6,
            14,
            floor
        );
        spine.rotation.z = followAngle(
            spine.rotation.z,
            (live ? still * (0.034 * stance(t) + 0.55 * told.roll) : 0.016 * sin(t * 0.6)) +
                still * (0.022 * reply + 0.05 * sip - 0.04 * trigger),
            0.7,
            16,
            floor
        );
        const working = Math.max(trigger, collect, delivering);
        // Anticipation and rebound: a listener acknowledges a phrase
        // just after its stress, without making the other actors bob along.
        // A failed read brings the chin down to recheck the sample.
        // A successful one gets a small lift and a return to eye contact.
        const reaction = floor?.reaction ?? 0;
        // The person giving the handoff accents the first clause.
        // Let the receiver nod after it instead of mirroring the speaker.
        const answer = live ? reply : 0;
        const nod =
            -0.082 * reaction * (1 - glance) +
            (listen * (0.096 + index * 0.007) + 0.058 * (reply - answer)) *
                (envelope(line, 0.47, 0.607, 0.628, 0.755) -
                    0.36 * envelope(line, 0.695, 0.795, 0.82, 0.941));
        if (!robot) {
            const inhale = still * (breath * (live ? 0.0042 : 0.0028) + reply * 0.002);
            spine.position.y = 0.95 + inhale;
            for (const arm of [joints.armL, joints.armR]) {
                const rest = (arm.userData.clavicle ??= arm.position.clone());
                const leading = side
                    ? (side === 1) === (arm === joints.armL)
                    : (index % 2 === 0) === (arm === joints.armR);
                // The collarbone leads a reach, then settles as the elbow
                // straightens. Move the socket before solving hand contact.
                const explain = explaining * (1 - operating);
                const reach =
                    arm === joints.armL
                        ? Math.max(trigger, floor?.point ?? 0, floor?.hold ?? 0)
                        : collect;
                const forward = (leading ? 0.014 : -0.004) * explain + 0.022 * reach;
                arm.position.set(
                    rest.x * (1 - 0.028 * reach),
                    rest.y +
                        inhale * (live ? 1.1 : 0.65) +
                        0.004 * stroke +
                        (leading ? 0.012 : 0.004) * explain +
                        0.006 * reach,
                    rest.z + forward
                );
            }
        }
        const tilt = robot
            ? -0.27 * focus + 0.18 * check
            : lerp(0.21 + 0.17 * check, 0.03, focus) +
              (floor ? 0.17 : pair ? 0.48 : 0.34) * inspect +
              (floor ? 0.32 : 0.5) * delivery;
        const head = clamp(turn * 0.42 + 0.15 * sin(0.74 * t) * (1 - focus), -0.84, 0.84);
        const neck = joints.head.rotation;
        const previousPitch = neck.x,
            previousYaw = neck.y;
        neck.set(
            lerp(
                lerp(still * tilt, robot ? -0.19 : 0.36 - 0.18 * (floor?.lift ?? 0), working),
                -0.11,
                sip
            ) *
                (1 - glance) +
                0.02 * glance +
                (1 - sip) * (nod + 0.018 * breath),
            lerp(
                lerp(still * head * (1 - 0.72 * inspect), 0.078, working) * (1 - 0.9 * sip),
                clamp(0.37 * toward, -0.75, 0.75),
                glance
            ),
            robot
                ? 0.035 * sin(0.96 * t) + 0.032 * listen
                : expression.incline(t, breath, line, listen, reply) * (1 - operating)
        );
        const released = holding && told ? smoothstep(explaining, 0.1, 0.7) : 0;
        for (let sign = -1; sign <= 1; sign += 2) {
            const upper = sign === 1 ? joints.armL : joints.armR;
            const lower = sign === 1 ? joints.forearmL : joints.forearmR;
            const work = live ? check : smoothstep(sin(t * 1.58 + sign), -0.84, 0.8);
            let shoulder, elbow, yaw;
            if (holding) {
                shoulder = (robot ? -0.58 : -0.29) + 0.035 * breath - 0.13 * present;
                elbow = (robot ? -0.63 : -1.1) + 0.044 * sin(0.61 * t) - 0.21 * present;
                yaw = -sign * (robot ? 0.22 : 0.264);
                if (told && sign < 0) {
                    // Let go with one hand to explain. The other keeps the tablet.
                    shoulder = lerp(shoulder, -0.2, released);
                    elbow = lerp(elbow, -1.72 + 0.17 * stroke, released);
                    yaw = lerp(yaw, -0.12 + 1.6 * told.yaw, released);
                }
            } else if (id === 'jules' && sign < 0) {
                shoulder = -0.28 - 0.19 * lift;
                elbow = -1.06 - 0.84 * lift;
                yaw = 0.24 + 0.35 * lift;
            } else {
                const discuss = Math.max(meeting, conversation);
                // The live switch path below owns the entire tap, including
                // the approach. Never mime a second press between jobs.
                const tap = live ? 0 : still * Math.max(0, sin(t * 2.1 + sign)) ** 8;
                const explain = explaining * (sign > 0 ? 0.52 : 1 - 0.81 * inspect);
                const indicating =
                    sign > 0 && !sampling
                        ? inspect *
                          smoothstep(sin(sampleTime * 1.65 - 0.48), -0.25, 0.74) *
                          (1 - glance)
                        : 0;
                const point = Math.max(indicating, sign === 1 ? (floor?.point ?? deciding) : 0);
                const direct = floor && sign === side ? glance : 0;
                const extend = lerp(0.6 * explain, id === 'jules' ? 0.75 * explaining : 0, direct);
                const curl = lerp(
                    0.26 + 0.21 * work + 0.19 * walk,
                    lerp(0.23, curlAmount + 0.16 * stroke, explaining),
                    direct
                );
                expression.grip(sign, Math.max(point, sign === 1 ? trigger : 0, extend), curl);
                shoulder = lerp(-0.24 - 0.36 * work - 0.13 * tap, -0.063 - 0.39 * explain, discuss);
                elbow = lerp(
                    -0.77 - 0.22 * check + (live ? 0.018 * breath : 0.1 * sin(t * 2.64 + sign)),
                    -0.34 - 0.91 * explain,
                    discuss
                );
                yaw = -sign * (0.095 + 0.21 * work);
                // Keep the pointing hand on the near side of the tablet
                // between briefings. Only the cue below crosses that gap.
                shoulder = lerp(shoulder, pair ? -0.52 : -0.64, point);
                elbow = lerp(elbow, pair ? -0.96 : -1.05, point);
                yaw = lerp(yaw, -0.13 + 0.064 * sin(sampleTime * 4.2), point);
                // Tuck the opposite arm while lifting the cup.
                if (id === 'ava' && sign > 0) {
                    const clear =
                        envelope(cycle, 4.42, 4.59, 4.77, 4.87) +
                        envelope(cycle, 6.28, 6.39, 6.64, 6.83);
                    shoulder = lerp(shoulder, -0.12, clear);
                    elbow = lerp(elbow, -0.67, clear);
                }
                if (id === 'ava' && sign < 0) {
                    shoulder = -0.086 + 0.042 * breath;
                    elbow = -0.27 - 1.07 * envelope(cycle, 4.45, 4.56, 6.66, 6.76);
                    yaw = 0.13;
                }
            }
            const free = !holding && (!sampling || sign > 0);
            let roll = holding && told && sign < 0 ? 0.62 * released : 0;
            if (floor && free) {
                // Alternate between a single poised hand and a relaxed
                // elbow. Let the explanation come from the free hand.
                const lead = sign === side;
                const speaking = explaining * (lead ? 1 : told ? told.second : 0.12);
                const idle = (1 - meeting) * (1 - (lead ? 0.7 : 0.2) * inspect) * (1 - trigger);
                const relaxed = lead ? 0.38 : 0.86;
                const rest = idle * lerp(relaxed, 1, glance);
                shoulder = lerp(shoulder, -0.07 - 0.018 * breath - 0.22 * speaking, rest);
                // The hand rises for the phrase and falls on each stressed word.
                const lift = arc - (told ? 0.17 * stroke : 0);
                const trace = told ? 2.6 * told.yaw * (lead ? 1 : -1) : 0;
                elbow = lerp(elbow, -(lead ? flex : 0.32) - lift * speaking, rest);
                yaw = lerp(yaw, -sign * (0.08 + (sweep + trace) * speaking), rest);
                // Supinate the free hand as it opens for an explanation.
                // Return to neutral before the fingertip meets the control.
                const offer = speaking * rest * (1 - walk);
                roll = -sign * offer * (id === 'ava' ? 0.88 : 0.54);
                elbow -= 0.24 * offer;
                shoulder -= 0.13 * offer;
            }
            const blend = free ? walk + (floor ? 0 : glance * 0.45) : 0;
            shoulder = lerp(shoulder, sign * 0.74 * swing, blend);
            elbow = lerp(elbow, -0.18, blend);
            yaw *= 1 - blend;
            if (floor && !robot) {
                const arm = armPoses[sign > 0 ? 1 : 0];
                shoulder = arm.shoulder = followAngle(arm.shoulder, shoulder, 3, 15, floor);
                elbow = arm.elbow = followAngle(arm.elbow, elbow, 4, 15, floor);
                yaw = arm.yaw = followAngle(arm.yaw, yaw, 4, 15, floor);
                roll = arm.roll = followAngle(arm.roll, roll, 4.6, 18, floor);
            }
            // Hands at a bench are always busy with something small.
            if (live && !holding) {
                const idle = 0.3 + 0.7 * lull;
                shoulder += 0.07 * idle * still * shifting(t, 31 + sign, 1.9, 0.45);
                elbow += 0.13 * idle * still * shifting(t, 41 + sign, 1.5, 0.4);
                yaw += 0.15 * idle * still * shifting(t, 51 + sign, 2.3, 0.5);
            }
            // Solve contact from the neutral roll, even after a reverse seek.
            upper.rotation.set(shoulder, 0, 0);
            lower.rotation.set(elbow, yaw, roll, 'YXZ');
            if (floor && free && !robot) contacts.clearance(upper, lower, sign);
        }
        if (floor) {
            contacts.instrument(floor.switch, trigger);
            contacts.review(floor.prop, floor.point);
            if (floor.hold) {
                expression.grip(1, 0, floor.hold);
                contacts.witness(floor.witness, floor.hold, floor.lift);
            }
        } else contacts.trigger(trigger, beatTime);
        if (id === 'theo' && stage === 'brief') {
            contacts.indicate(
                beatTime,
                envelope(beatTime, 0.045, 0.114, 0.195, 0.262) * (1 - glance)
            );
        }
        if (id === 'ava') contacts.cup(cycle, sip, lift);
        if (id === 'jules') {
            const grip = palmLocal.set(0.017, -0.353, 0.13);
            vessel.position.copy(model.worldToLocal(joints.forearmR.localToWorld(grip)));
            vessel.rotation.z = lift * (live ? 0.13 + 0.04 * breath : 0.31 * sin(2.3 * t));
        }
        if (tablet) {
            tablet.userData.update(cue);
            // Centre the device between the moving hand joints.
            palmLocal.set(0, robot ? -0.097 : -0.353, robot ? 0.105 : 0.142);
            palmRight.copy(palmLocal);
            model.worldToLocal(joints.forearmL.localToWorld(palmLocal));
            model.worldToLocal(joints.forearmR.localToWorld(palmRight));
            if (!robot) {
                // Where the second palm would be while that hand explains.
                // Let the arm come all the way back before it takes hold again.
                apart = Math.max(released, told ? apart * Math.exp(-5 * floor.dt) : 0);
                if (apart < 0.02) carried.subVectors(palmRight, palmLocal);
                palmRight.lerp(target.addVectors(palmLocal, carried), smoothstep(apart, 0.02, 0.2));
            }
            tablet.position.addVectors(palmLocal, palmRight).multiplyScalar(0.5);
            tablet.rotation.set(
                -0.84 + 0.035 * breath - 0.48 * inspect + 0.27 * reply,
                PI + spine.rotation.y,
                0,
                'YXZ'
            );
            // Carry the device between both palm sockets during a lean.
            // Matching only the average position lets one edge leave the grip.
            axis.set(-1, 0, 0).applyQuaternion(tablet.quaternion);
            align.setFromUnitVectors(axis, palmLocal.sub(palmRight).normalize());
            tablet.quaternion.premultiply(align);
        }
        if (floor && !robot) {
            // Follow the actual object after the hands have moved. Aim
            // from the neck in torso space, then let the pupils finish
            // the motion in head space. A nod does not break eye contact.
            const direct = visitor && glance > 0.01;
            let colleague = false;
            let weight = 0;
            if (direct) {
                target.copy(visitor);
                weight = glance;
            } else if (floor.present || floor.hold) {
                // The vial catches Max's eye on arrival, before the
                // hand extends. Keep watching until it is seated again.
                target.copy(floor.witness);
                weight = Math.max(floor.present ?? 0, floor.hold ?? 0);
            } else if (floor.switchLook || trigger) {
                target.fromArray(floor.switch);
                weight = Math.max(floor.switchLook ?? 0, trigger);
            } else if (floor.exchange > 0.01 || meeting > 0.01) {
                const speaker = floor.exchange > 0.01 ? floor.exchangePeer : floor.neighbour;
                // A speaker leans over the bench and nods. Follow the actual
                // eye line, reserving the nominal mark for a restored still.
                colleague = !!speaker.eyePosition && !floor.snap;
                if (colleague) speaker.eyePosition(target);
                else target.set(speaker.x, speaker.eyeHeight, speaker.z);
                weight = Math.max(floor.exchange, meeting);
            }
            // Stay in contact through the handoff. Crossfade between the
            // moving speaker and the actual prop, never via a neutral pose.
            let social = colleague ? 1 : 0;
            if (!direct && !floor.present && !floor.hold && !floor.switchLook && !trigger) {
                const shared = Math.max(review, floor.point);
                const prop = shared ? floor.prop : tablet || vessel;
                const study = shared || Math.max(inspect, lull);
                if (prop && study) {
                    const retained = weight * (1 - study);
                    weight = retained + study;
                    target.lerp(prop.getWorldPosition(palmLocal), study / weight);
                    social *= retained / weight;
                }
            }
            // Ease from the working surface onto a hand or a rising
            // sample. Full contact and direct eye contact take priority.
            if (!direct && floor.focusWeight > 0.01 && weight < 1) {
                const focus = floor.focusWeight * (1 - weight);
                target.lerp(palmLocal.fromArray(floor.focusAt), focus / (weight + focus));
                social *= weight / (weight + focus);
                weight += focus;
            }
            if (weight) {
                const goal = spine.worldToLocal(palmLocal.copy(target)).sub(joints.head.position);
                const pitch = Math.atan2(0.11 - goal.y, Math.hypot(goal.x, goal.z));
                const yaw = Math.atan2(goal.x, goal.z);
                neck.x = lerp(
                    neck.x,
                    clamp(pitch * (direct ? 1 : 0.78 - 0.5 * lull), -0.36, 0.52) +
                        nod +
                        0.015 * breath,
                    weight
                );
                // Share a reach between head and eyes at the bench. For
                // a direct answer, centre the face on the camera so the
                // eyes do not hold a sideways correction for the line.
                neck.y = lerp(
                    neck.y,
                    clamp(direct ? yaw : (0.92 - 0.3 * lull) * yaw, -0.84, 0.84),
                    weight
                );
            }
            // The head is never still: it settles into small postures at rest
            // and marks the stressed words of a line. The pupils stay put.
            if (told) {
                const calm = still * (1 - operating) * (1 - (floor.hold ?? 0));
                const ease = calm * (1 - 0.6 * told.voice);
                neck.x += calm * told.nod + 0.021 * ease * shifting(t, 3, 3.3, 0.6);
                neck.y += calm * told.yaw + 0.045 * ease * shifting(t, 11, 4.1, 0.7);
                neck.z += calm * told.roll + 0.03 * ease * shifting(t, 23, 5.3, 0.9);
            }
            // Let the shoulders catch up under the head during a pivot.
            const bodyDelta = angleDelta(model.rotation.y + spine.rotation.y, previousBody);
            neck.x = followAngle(previousPitch, neck.x, 2.85, 17, floor);
            neck.y = clamp(followAngle(previousYaw - bodyDelta, neck.y, 4.4, 21, floor), -0.9, 0.9);
            if (weight) {
                // A listener briefly reads the lips, returning to the eyes
                // before the nod. Only the pupils make this short excursion.
                const mouth = social * listen * envelope(line, 0.24, 0.29, 0.4, 0.44);
                expression.attend(target, weight, direct ? 1 : social, mouth);
            }
            expression.settle(floor);
            sway?.(model.rotation.y + spine.rotation.y + neck.y, spine.rotation.x + neck.x, floor);
        }
        drape?.();
    }
    return {
        id,
        model,
        height,
        pose,
        eyePosition: robot ? null : expression.eyePosition,
        prop: tablet ?? vessel,
    };
}
