import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const { lerp, smoothstep } = THREE.MathUtils;
const { sin, cos, PI } = Math;

// Clearance around the island and between neighbouring stations is reserved
// for one person at a time. Far and near ends of a route share a work surface.
// x, z, orientation, head clearance, second work point, seconds between checks
const stations = {
    theo: [-1.62, 0.78, 1.22, 1.875],
    mira: [-1.82, -0.32, 0.55, 1.775],
    max: [-4.95, -0.65, -1.45, 1.83, -0.23, 15],
    jules: [-4.95, -2.05, -1.22, 1.84, -3.72, 12],
    nina: [1.07, -4.17, -2.89, 1.7, 0.18, 17],
    ava: [2.81, -4.15, -1.73, 1.92, 2.22, 13],
    pipette: [1.9, -0.61, -0.4, 1.05, -1.61, 9],
};

export const stationIds = Object.keys(stations);

// Retain the original rigs for animation and precise ray picking. Shared
// clothing, hair and ceramic finishes each render in one native multi-draw.
// Browsers without WEBGL_multi_draw render the individual joints as usual.
export function batchTeam(scene, models) {
    const surfaces = new Map();
    for (const model of models) {
        model.traverse(part => {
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

// Each forearm rotates in its upper arm's local frame. Reparenting just the
// upper body lets people lean in to look at a result without moving their feet.
export function createScientist(model, room, id, index) {
    const [x0, z0, facing, height, endpoint, period] = stations[id];
    const robot = id === 'pipette';
    const holding = id === 'mira' || robot;
    const pair = id === 'mira' || id === 'theo';
    const rear = id === 'ava' || id === 'nina';
    const shadow = room.shadow();
    const phase = 1.73 * index;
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

    function pose(time, speaking, active, attention, viewer) {
        const t = time + phase;
        const breath = sin(time * 1.53 + phase);
        const check = smoothstep(cos(t * 0.82), -0.12, 0.84);
        const listen = smoothstep(cos(time * 0.69 + 1.58), -0.25, 0.63);
        // Vary the interval across the team, closing more quickly than opening.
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
        const nod = Math.max(0, sin(t * 2.4)) ** 5 * (speaking ? 0.105 : 0.051);
        let x = x0,
            z = z0,
            angle = facing,
            walk = 0,
            swing = 0;
        if (!pair) {
            // Ease out from the counter, step along it, then turn back to work.
            const cycle = (time + (robot ? 1.2 : index * 0.88)) / period;
            const u = cycle % 1;
            const reverse = Math.floor(cycle) % 2 !== 0;
            const a = smoothstep(u, 0.56, 0.93);
            const base = rear ? x0 : z0;
            const distance = lerp(base, endpoint, reverse ? 1 - a : a);
            walk = smoothstep(u, 0.49, 0.66) * (1 - smoothstep(u, 0.85, 1));
            const step = (reverse ? -1 : 1) * Math.sign(endpoint - base);
            if (rear) {
                x = distance;
                z += 0.36 * walk;
            } else {
                z = distance;
                x += (robot ? 0.26 : 0.33) * walk;
            }
            const direction = rear ? (step * PI) / 2 : step > 0 ? 0 : -PI;
            angle += Math.atan2(sin(direction - angle), cos(direction - angle)) * walk;
            const path =
                0.32 * (1 - cos(PI * smoothstep(u, 0.49, 1))) + Math.abs(endpoint - base) * a;
            swing = sin((path * PI) / 0.55) * walk;
            if (robot) angle = facing - 0.38 * walk + 0.15 * sin(t * 0.46);
        }
        model.position.set(x, 0.004 + (robot ? 0 : 0.027 * swing * swing), z);
        shadow.position.set(x, 0.013, z + 0.016);
        const still = 1 - walk;
        model.rotation.y = angle + 0.026 * breath * still;
        spine.rotation.x = still * ((pair ? 0.055 : 0.052 * check) + breath * 0.009);
        spine.rotation.y = still * (0.048 * sin(t * 0.82) + (id === 'theo' ? 0.12 * listen : 0));
        spine.rotation.z = 0.018 * sin(t * 0.6);
        const focus = active ? 0.048 : 0;
        // Raise a sample for inspection while stationary and return it to
        // carrying height before walking. The gaze anticipates the hand.
        const lift = sampling ? still * smoothstep(check, 0.34, 0.96) * (1 - attention) : 0;
        const present = still * (active || speaking ? 0.82 : 0.36) * check;
        const headPitch = pair
            ? 0.345 - 0.255 * listen
            : robot
              ? 0.21 - 0.42 * check
              : 0.19 + 0.23 * check - 0.21 * lift;
        const turn =
            id === 'mira'
                ? -0.55 * listen
                : id === 'theo'
                  ? 0.53 * listen
                  : robot
                    ? 0.31 * cos(time * 0.74)
                    : lerp(0.36 * sin(0.74 * t), -0.21, lift);
        // When selected, the worker turns from the apparatus and acknowledges the viewer.
        // Bound neck twist, letting the hips take the remainder of the turn.
        const toward = Math.atan2(sin(viewer - angle), cos(viewer - angle));
        const glance = attention * still;
        model.rotation.y += glance * 0.54 * toward;
        joints.head.rotation.set(
            lerp(still * (headPitch + focus), 0.016, glance) + nod + 0.024 * breath,
            lerp(turn * still, THREE.MathUtils.clamp(0.384 * toward, -0.75, 0.75), glance),
            0.048 * sin(0.96 * t)
        );
        if (!robot) {
            joints.legL.rotation.x = 0.236 * swing;
            joints.legR.rotation.x = -0.236 * swing;
            joints.shinL.rotation.x = 0.27 * Math.max(0, -swing);
            joints.shinR.rotation.x = 0.27 * Math.max(0, swing);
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
            } else if (sampling && sign < 0) {
                shoulder = -0.28 - 0.19 * lift;
                elbow = -1.06 - 0.84 * lift;
                yaw = 0.24 + 0.35 * lift;
            } else if (id === 'theo') {
                // One hand marks a reading, the other relaxes between replies.
                const indicate = (sign > 0 ? 0.27 : 1) * (speaking ? 0.85 : 0.43 + 0.44 * work);
                shoulder = -0.13 - 0.34 * indicate;
                elbow = -0.56 - 0.64 * indicate + 0.07 * sin(t * 3.2);
                yaw = -0.23 * sign + 0.15 * listen;
            } else {
                // Operators make a short input, then rest while the
                // reading settles. Stagger left and right grips.
                const press = still * Math.max(0, sin(t * 2.1 + sign)) ** 8;
                shoulder = -0.24 - 0.36 * work - 0.045 * breath - 0.13 * press;
                elbow = -0.75 - 0.17 * check + 0.1 * sin(t * 2.64 + sign);
                yaw = -sign * (0.095 + 0.23 * work);
            }
            const relaxed = !holding && (!sampling || sign > 0);
            const blend = robot || (sampling && sign < 0) ? 0 : walk + (relaxed ? glance * 0.8 : 0);
            upper.rotation.x = lerp(shoulder, sign * 0.32 * swing, blend);
            lower.rotation.order = 'YXZ';
            lower.rotation.set(lerp(elbow, -0.18, blend), yaw * (1 - blend), 0);
        }
        if (vessel) {
            const grip = palmLocal.set(id === 'ava' ? 0.05 : 0.017, -0.353, 0.12);
            vessel.position.copy(model.worldToLocal(joints.forearmR.localToWorld(grip)));
            // Coffee stays level. The capped sample can turn in the light.
            if (id === 'jules') vessel.rotation.z = 0.31 * lift * sin(2.3 * t);
        }
        if (tablet) {
            // Centre the device between the actual moving hand joints.
            tablet.position.set(0, 0, 0);
            for (const arm of forearms) {
                palmLocal.set(0, robot ? -0.097 : -0.353, robot ? 0.105 : 0.142);
                tablet.position.add(model.worldToLocal(arm.localToWorld(palmLocal)));
            }
            tablet.position.multiplyScalar(0.5);
            tablet.rotation.set(
                -0.84 + 0.035 * breath + 0.34 * present,
                PI + spine.rotation.y,
                0,
                'YXZ'
            );
        }
    }
    return { id, model, height, pose };
}
