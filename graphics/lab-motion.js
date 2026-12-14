import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { angleDelta, envelope, positionAt } from './lab-blocking.js';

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
    const display = new THREE.Mesh(
        new THREE.PlaneGeometry(width - 0.025, height - 0.025),
        new THREE.MeshBasicMaterial({ color: 0x28405a })
    );
    display.position.z = 0.0103;
    group.add(display);
    const bars = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.016, 1, 0.002),
        new THREE.MeshBasicMaterial({ color: 0x82e2dd }),
        9
    );
    const m = new THREE.Matrix4();
    for (let i = 0; i < 9; i++) {
        const h = 0.022 + 0.048 * sin(i * 0.7) ** 2 + i * 0.005;
        bars.setMatrixAt(
            i,
            m.makeScale(1, h, 1).setPosition((i - 4) * 0.028, -0.062 + h / 2, 0.012)
        );
    }
    group.add(bars);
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
    let jaw;
    joints.head.traverse(part => {
        if (part.morphTargetInfluences?.length) jaw = part.morphTargetInfluences;
    });
    model.traverse(part => {
        if (part.isMesh) part.receiveShadow = true;
    });
    const sampling = id === 'ava' || id === 'jules';
    const vessel = sampling ? makeSample(id === 'ava') : null;
    if (vessel) model.add(vessel);
    const tablet = holding ? makeTablet(robot) : null;
    if (tablet) model.add(tablet);
    const palmLocal = new THREE.Vector3();
    const forearms = [joints.forearmL, joints.forearmR];

    const mark = {},
        neighbour = {},
        courier = {};
    function pose(time, speaking, active, attention, viewer, cue, visitor) {
        const t = time + phase;
        const breath = sin(time * 1.53 + phase);
        const { x, z, yaw, partner, walk, meeting } = positionAt(id, time, mark);
        model.position.set(x, 0.003, z);
        const swing = robot ? 0 : setStride(model, joints, mark);
        const still = 1 - walk;
        shadow.position.set(model.position.x, 0.013, model.position.z + 0.016);

        // A turn is a question and reply. Gesture and lip envelopes close
        // between lines, leaving the listener time to nod before answering.
        const part = cue ? cue.phase * 2 : time / 4.25;
        const line = part % 1;
        const sentence = envelope(line, 0, 0.12, 0.81, 0.98);
        const inPair = cue && (cue.from === id || cue.to === id);
        const speaker = cue ? cue.speaker === id : speaking;
        const reply = speaker ? sentence : 0;
        const listen = cue?.listener === id ? sentence : 0;
        const conversation = inPair ? envelope(cue.phase, 0, 0.1, 0.88, 1) : 0;
        const other = inPair ? (cue.from === id ? cue.to : cue.from) : partner;
        const remote = other !== partner ? conversation : 0;
        // Shared rhythms belong to a work surface, so the observer can see
        // the object rise before the second worker points to the reading.
        const sampleTime = time + inspectionOffset;
        const show = smoothstep(cos(0.98 * sampleTime - 1.06), -0.59, 0.8);
        const inspect = meeting * (1 - remote) * show;
        const check = smoothstep(cos(t * 0.82), -0.12, 0.84);
        const gesture = envelope(line, 0.08, 0.25, 0.46, 0.73);
        const present =
            still * (0.25 * check + 0.4 * reply + 0.35 * inspect + (active ? 0.06 * sentence : 0));
        const glance = attention * still;
        const lift = sampling
            ? still * Math.max(0.88 * inspect, 0.76 * reply, 0.52 * check) * (1 - 0.66 * glance)
            : 0;
        if (jaw) {
            // A few short open vowels with intervening closed consonants.
            const vowels =
                0.4 + 0.32 * sin(23 * t) + 0.16 * cos(36 * t + phase) + 0.11 * sin(t * 13);
            jaw[0] = reply * clamp(vowels, 0, 1) * smoothstep(sin(8.9 * t), -1.05, -0.48);
        }
        const beat = (t + 0.31 * sin(0.6 * t)) % (3.8 + index * 0.13);
        const blink = smoothstep(beat, 1, 1.07) * (1 - smoothstep(beat, 1.1, 1.23));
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
        positionAt(partner, time, neighbour);
        let focus = meeting;
        let turn = gazeAt(neighbour, mark) * meeting;
        if (remote > 0) {
            positionAt(other, time, courier);
            turn = lerp(turn, gazeAt(courier, mark), remote);
            focus = Math.max(focus, remote);
        }
        let delivery = 0;
        if (!robot) {
            positionAt('pipette', time, courier);
            if (courier.partner === id) {
                delivery = courier.meeting * (1 - conversation) * 0.83;
                turn = lerp(turn, gazeAt(courier, mark), delivery);
                focus = Math.max(focus, delivery);
            }
        }
        // Acknowledge a visitor in front of the bench between tasks. Taper
        // attention at the edge of the field of view to avoid abrupt turns.
        if (visitor && !inPair) {
            const range = Math.hypot(visitor.x - x, visitor.z - z);
            const angle = angleDelta(Math.atan2(visitor.x - x, visitor.z - z), mark.facing);
            const notice =
                (1 - smoothstep(range, 1.15, 2.65)) *
                (1 - smoothstep(Math.abs(angle), 1.18, 2.12)) *
                (1 - delivery) *
                still;
            turn = lerp(turn, angle, notice);
            focus = Math.max(focus, notice);
        }
        const orient = still * (1 - 0.86 * inspect * (1 - delivery)) * (1 - glance);
        const pivot = clamp(turn * (robot ? 0.26 : 0.64), -1.52, 1.52) * orient;
        const toward = lookOffset(viewer, mark.facing + pivot);
        model.rotation.y = yaw + pivot + 0.58 * toward * glance + 0.016 * breath * still;
        spine.rotation.x = still * (0.033 + 0.102 * inspect + 0.05 * delivery + 0.009 * breath);
        spine.rotation.y = turn * 0.105 * orient + 0.042 * sin(t * 0.82) * still + 0.22 * swing;
        spine.rotation.z = 0.016 * sin(t * 0.6) + still * 0.022 * reply;
        const nod =
            Math.max(0, sin(t * 2.76)) ** 5 * (0.025 + 0.058 * reply) +
            listen * 0.14 * envelope(line, 0.55, 0.65, 0.675, 0.805);
        const tilt = robot
            ? -0.27 * focus + 0.18 * check
            : lerp(0.21 + 0.17 * check, 0.03, focus) +
              (pair ? 0.48 : 0.34) * inspect +
              0.5 * delivery;
        const head = clamp(turn * 0.42 + 0.15 * sin(0.74 * t) * (1 - focus), -0.84, 0.84);
        joints.head.rotation.set(
            lerp(still * tilt, 0.02, glance) + nod + 0.018 * breath,
            lerp(still * head * (1 - 0.72 * inspect), clamp(0.37 * toward, -0.75, 0.75), glance),
            0.035 * sin(0.96 * t) + 0.032 * listen
        );
        for (let sign = -1; sign <= 1; sign += 2) {
            const upper = sign === 1 ? joints.armL : joints.armR;
            const lower = sign === 1 ? joints.forearmL : joints.forearmR;
            const work = smoothstep(sin(t * 1.58 + sign), -0.84, 0.8);
            let shoulder, elbow, yaw;
            if (holding) {
                shoulder = (robot ? -0.58 : -0.29) + 0.035 * breath - 0.13 * present;
                elbow = (robot ? -0.63 : -1.1) + 0.044 * sin(0.61 * t) - 0.21 * present;
                yaw = -sign * (robot ? 0.22 : 0.186);
            } else if (sampling && sign < 0) {
                shoulder = -0.28 - 0.19 * lift;
                elbow = -1.06 - 0.84 * lift;
                yaw = 0.24 + 0.35 * lift;
            } else {
                const discuss = Math.max(meeting, conversation);
                const tap = still * Math.max(0, sin(t * 2.1 + sign)) ** 8;
                const explain = reply * gesture * (sign > 0 ? 0.52 : 1);
                const point =
                    sign > 0 && !sampling
                        ? inspect *
                          smoothstep(sin(sampleTime * 1.65 - 0.48), -0.25, 0.74) *
                          (1 - glance)
                        : 0;
                shoulder = lerp(-0.24 - 0.36 * work - 0.13 * tap, -0.063 - 0.39 * explain, discuss);
                elbow = lerp(
                    -0.77 - 0.22 * check + 0.1 * sin(t * 2.64 + sign),
                    -0.34 - 0.91 * explain,
                    discuss
                );
                yaw = -sign * (0.095 + 0.21 * work);
                shoulder = lerp(shoulder, pair ? -0.87 : -0.64, point);
                elbow = lerp(elbow, pair ? -0.65 : -1.05, point);
                yaw = lerp(yaw, -0.13 + 0.064 * sin(sampleTime * 4.2), point);
            }
            const free = !holding && (!sampling || sign > 0);
            const blend = free ? walk + glance * 0.45 : 0;
            upper.rotation.x = lerp(shoulder, sign * 0.74 * swing, blend);
            lower.rotation.order = 'YXZ';
            lower.rotation.set(lerp(elbow, -0.18, blend), yaw * (1 - blend), 0);
        }
        if (vessel) {
            const grip = palmLocal.set(id === 'ava' ? 0.05 : 0.017, -0.353, 0.12);
            vessel.position.copy(model.worldToLocal(joints.forearmR.localToWorld(grip)));
            if (id === 'jules') vessel.rotation.z = 0.31 * lift * sin(2.3 * t);
        }
        if (tablet) {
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
    return { id, model, height, pose };
}
