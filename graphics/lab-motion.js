import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createExpression, createContacts, pressing, reactionTo } from './lab-performance.js';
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

// Retain the original rigs for animation and precise ray picking. Shared
// clothing, hair and ceramic finishes each render in one native multi-draw.
// Browsers without WEBGL_multi_draw render the individual joints as usual.
export function batchTeam(scene, models) {
    const surfaces = new Map();
    for (const model of models) {
        model.traverse(part => {
            // Each person's speaking jaw has different morph weights.
            if (part.morphTargetInfluences?.length) return;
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
        layer(0.049, 0.035, 0.084, 0.003, 0xf3efdd);
        layer(0.046, 0.045, 0.004, 0.045, 0xce955c);
        layer(0.042, 0.041, 0.002, 0.047, 0x653312);
        const handle = new THREE.Mesh(
            new THREE.TorusGeometry(0.022, 0.005, 6, 16),
            vessel.children[0].material
        );
        handle.position.set(-0.047, 0.009, 0);
        vessel.add(handle);
    } else {
        layer(0.021, 0.021, 0.149, 0.025, 0xcd7337);
        layer(0.022, 0.022, 0.052, 0.039, 0xf7d698);
        layer(0.023, 0.023, 0.014, 0.101, 0x33251c);
    }
    return vessel;
}

function makeTablet(robot) {
    const group = new THREE.Group();
    const width = robot ? 0.38 : 0.34;
    const height = robot ? 0.195 : 0.219;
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

// A stride moves the hip while one foot stays planted. First and last steps
// are half length. Each shin includes a rigid boot, so use its heel or toe
// (whichever is lower) to keep the supporting sole level with the floor.
function setLeg(upper, lower, reach, side, lift) {
    const flex = 0.97 * lift;
    const hip = -Math.asin(reach / 0.875) - 0.545 * flex;
    const shin = hip + flex;
    const roll = Math.asin(side / 0.875);
    upper.rotation.set(hip, 0, roll, 'ZXY');
    lower.rotation.x = flex;
    // Support distance for the oval sole, including its offset from the shin.
    const sole = Math.hypot(0.054 * sin(roll), 0.127 * sin(shin) * cos(roll));
    const drop = 0.4 * cos(hip) - 0.014 * sin(hip) + 0.475 * cos(shin) + 0.023 * sin(shin);
    return drop * cos(roll) - lower.position.x * sin(roll) + sole;
}

function setStride(model, joints, mark) {
    const { step, steps, course, yaw, walk, stride } = mark;
    const leg = step < 0.5 ? 0 : step > steps - 0.5 ? steps : Math.floor(step + 0.5);
    const start = Math.max(0, leg - 0.5);
    const stop = Math.min(steps, leg + 0.5);
    const progress = (step - start) / (stop - start);
    const lift = sin(PI * progress) ** 2;
    // Lead with the outside foot on a sidestep, so the boots never cross.
    const leadLeft = sin(course - yaw) >= -0.2;
    const left = leg % 2 === 0 ? leadLeft : !leadLeft;
    const moving =
        (lerp(Math.max(0, leg - 1), Math.min(steps, leg + 1), smoothstep(progress, 0, 1)) - step) *
        stride;
    const planted = (leg - step) * stride;
    const leftFoot = left ? moving : planted;
    const rightFoot = left ? planted : moving;
    const forward = cos(course - yaw) / model.scale.y;
    const lateral = sin(course - yaw) / model.scale.y;
    const sway = (left ? -1 : 1) * lift * 0.03;
    const near = setLeg(
        joints.legL,
        joints.shinL,
        leftFoot * forward,
        leftFoot * lateral - sway,
        left ? lift : 0
    );
    const far = setLeg(
        joints.legR,
        joints.shinR,
        rightFoot * forward,
        rightFoot * lateral - sway,
        left ? 0 : lift
    );
    model.position.y += model.scale.y * (Math.max(near, far) - 0.875) + 0.004 * walk;
    model.position.x += sway * cos(yaw);
    model.position.z -= sway * sin(yaw);
    return (leftFoot - rightFoot) * forward * walk;
}

// The direction to a speaker behind a bench crosses ±π. Keep the eyes ahead
// there instead of making the whole upper body spin through an instant turn.
function lookOffset(angle, yaw) {
    const delta = angleDelta(angle, yaw);
    return delta * (1 - smoothstep(Math.abs(delta), 2.18, PI));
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
    const shadow = room.shadow();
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
    ]) {
        joints[joint] = model.getObjectByName(id + '_' + joint);
    }
    const lids = model.getObjectByName(id + (robot ? '_eyes' : '_lids'));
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
    const expression = createExpression(id, joints);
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
    const forearms = [joints.forearmL, joints.forearmR];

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
                ? envelope(cycle, 4.52, 4.61, 4.72, 4.76) + envelope(cycle, 6.39, 6.46, 6.54, 6.65)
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
        const swing = robot ? 0 : setStride(model, joints, location);
        const still = 1 - walk;
        shadow(model.position.x, model.position.z);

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
        const inspect = Math.max(
            floor?.inspect ?? meeting * (1 - remote) * show * (1 - operating),
            examining,
            reading,
            deciding
        );

        const check = smoothstep(cos(t * 0.82), -0.12, 0.84);
        const gesture = envelope(line, 0.08, 0.25, 0.46, 0.73);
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
        const blink = robot
            ? smoothstep(beat, 1, 1.07) * (1 - smoothstep(beat, 1.1, 1.23))
            : expression.blink(t, beatTime, inPair);
        if (robot) {
            lids.scale.y = 1 - 0.87 * blink;
            lids.position.x = 0.011 * Math.tanh(3 * sin(t * 1.13));
        } else if (lids) {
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
            turn = lerp(turn, gazeAt(floor.exchangePeer, location), exchange);
            focus = Math.max(focus, exchange);
        }
        // Acknowledge a visitor in front of the bench between tasks. Taper
        // attention at the edge of the field of view to avoid abrupt turns.
        if (visitor && !inPair && !operating) {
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
            floor?.reaction ?? (inPair ? reactionTo(cue) : 0)
        );
        const pivot = clamp(turn * (robot ? 0.26 : 0.64), -1.52, 1.52) * orient;
        const toward = lookOffset(viewer, location.facing + pivot);
        model.rotation.y = yaw + pivot + 0.58 * toward * glance + 0.016 * breath * still;
        spine.rotation.x =
            still *
            (0.033 +
                0.102 * inspect +
                0.05 * delivery +
                0.009 * breath +
                0.11 * trigger +
                0.086 * collect -
                0.037 * sip);
        spine.rotation.y = turn * 0.105 * orient + 0.042 * sin(t * 0.82) * still + 0.22 * swing;
        spine.rotation.z =
            0.016 * sin(t * 0.6) + still * (0.022 * reply + 0.05 * sip - 0.04 * trigger);
        const working = Math.max(trigger, collect, delivering);
        // Anticipation and rebound: a listener acknowledges a phrase
        // just after its stress, without making the other actors bob along.
        const nod =
            (listen * (0.096 + index * 0.007) + 0.058 * reply) *
            (envelope(line, 0.47, 0.607, 0.628, 0.755) -
                0.36 * envelope(line, 0.695, 0.795, 0.82, 0.941));
        if (!robot) {
            const inhale = still * (breath * 0.0028 + reply * 0.002);
            spine.position.y = 0.95 + inhale;
            spine.rotation.y += 0.047 * listen * envelope(line, 0.18, 0.46, 0.55, 0.94);
            for (const arm of [joints.armL, joints.armR]) {
                arm.userData.restHeight ??= arm.position.y;
                const leading = (index % 2 === 0) === (arm === joints.armR);
                arm.position.y =
                    arm.userData.restHeight +
                    inhale * 0.65 +
                    (leading ? 0.012 : 0.004) * reply * gesture * (1 - operating);
            }
        }
        const tilt = robot
            ? -0.27 * focus + 0.18 * check
            : lerp(0.21 + 0.17 * check, 0.03, focus) +
              (pair ? 0.48 : 0.34) * inspect +
              0.5 * delivery;
        const head = clamp(turn * 0.42 + 0.15 * sin(0.74 * t) * (1 - focus), -0.84, 0.84);
        joints.head.rotation.set(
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
            0.035 * sin(0.96 * t) + 0.032 * listen
        );
        // Trace the moving meniscus as Max lifts the vial to eye level.
        // Resolve in local space so the head follows his turn at the scanner.
        if (floor?.hold) {
            const local = model.worldToLocal(palmLocal.copy(floor.witness));
            const neck = joints.head.rotation;
            const yaw = clamp(Math.atan2(local.x, local.z), -0.79, 0.79);
            neck.y = lerp(neck.y, yaw - spine.rotation.y, floor.hold);
            const pitch = Math.atan2(
                (height - 0.126) / model.scale.y - local.y,
                Math.hypot(local.x, local.z)
            );
            neck.x = lerp(neck.x, clamp(pitch - spine.rotation.x, -0.12, 0.61), floor.hold);
        }
        for (let sign = -1; sign <= 1; sign += 2) {
            const upper = sign === 1 ? joints.armL : joints.armR;
            const lower = sign === 1 ? joints.forearmL : joints.forearmR;
            const work = smoothstep(sin(t * 1.58 + sign), -0.84, 0.8);
            let shoulder, elbow, yaw;
            if (holding) {
                shoulder = (robot ? -0.58 : -0.29) + 0.035 * breath - 0.13 * present;
                elbow = (robot ? -0.63 : -1.1) + 0.044 * sin(0.61 * t) - 0.21 * present;
                yaw = -sign * (robot ? 0.22 : 0.186);
            } else if (id === 'jules' && sign < 0) {
                shoulder = -0.28 - 0.19 * lift;
                elbow = -1.06 - 0.84 * lift;
                yaw = 0.24 + 0.35 * lift;
            } else {
                const discuss = Math.max(meeting, conversation);
                const tap = still * Math.max(0, sin(t * 2.1 + sign)) ** 8;
                const explain = reply * gesture * (sign > 0 ? 0.52 : 1 - 0.81 * inspect);
                const indicating =
                    sign > 0 && !sampling
                        ? inspect *
                          smoothstep(sin(sampleTime * 1.65 - 0.48), -0.25, 0.74) *
                          (1 - glance)
                        : 0;
                const point = Math.max(indicating, sign === 1 ? (floor?.point ?? deciding) : 0);
                expression.grip(
                    sign,
                    Math.max(point, sign === 1 ? trigger : 0, 0.6 * explain),
                    0.26 + 0.21 * work + 0.19 * walk
                );
                shoulder = lerp(-0.24 - 0.36 * work - 0.13 * tap, -0.063 - 0.39 * explain, discuss);
                elbow = lerp(
                    -0.77 - 0.22 * check + 0.1 * sin(t * 2.64 + sign),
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
            const blend = free ? walk + glance * 0.45 : 0;
            // Solve contact from the neutral roll, even after a reverse seek.
            upper.rotation.set(lerp(shoulder, sign * 0.74 * swing, blend), 0, 0);
            lower.rotation.set(lerp(elbow, -0.18, blend), yaw * (1 - blend), 0, 'YXZ');
        }
        if (floor) {
            contacts.instrument(floor.switch, trigger);
            contacts.review(floor.prop, floor.point);
            if (floor.hold) {
                expression.grip(1, 0, floor.hold);
                contacts.witness(floor.witness, floor.hold);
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
            vessel.rotation.z = 0.31 * lift * sin(2.3 * t);
        }
        if (tablet) {
            tablet.userData.update(cue);
            // Centre the device between the moving hand joints.
            tablet.position.set(0, 0, 0);
            for (const arm of forearms) {
                palmLocal.set(0, robot ? -0.097 : -0.353, robot ? 0.105 : 0.142);
                tablet.position.add(model.worldToLocal(arm.localToWorld(palmLocal)));
            }
            tablet.position.multiplyScalar(0.5);
            tablet.rotation.set(
                -0.84 + 0.035 * breath - 0.48 * inspect + 0.27 * reply,
                PI + spine.rotation.y,
                0,
                'YXZ'
            );
        }
    }
    return { id, model, height, pose, prop: tablet ?? vessel };
}
