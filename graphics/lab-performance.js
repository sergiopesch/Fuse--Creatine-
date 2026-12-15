// Character performance and hand contacts. All targets use the neutral
// Blender forearm sockets so this also works with the uncompressed models.
import { MathUtils, Vector3, Quaternion } from 'three';
import { envelope } from './lab-blocking.js';

const { clamp, smoothstep } = MathUtils;
const { sin, cos } = Math;

function shapes(node) {
    let weights;
    node.traverse(part => {
        if (part.morphTargetInfluences?.length) weights = part.morphTargetInfluences;
    });
    return weights;
}

const character = {
    // Preferred gaze dwell, eyebrow tension, and resting smile.
    theo: [2.31, 0.13, 0.22],
    mira: [1.78, -0.16, 0.12],
    max: [2.05, -0.17, 0.04],
    jules: [1.83, 0.02, 0.19],
    nina: [1.43, 0.18, 0.14],
    ava: [1.96, 0.09, 0.28],
};

// Each response comes after the relevant measurement, relative to
// reference B-400 (39 grit and 78 taste). Leave the decision to the script.
export function reactionTo(cue) {
    const { batch, phase, trial } = cue;
    if (!batch || !trial) return 0;
    const texture = clamp((39 - (batch.grit ?? 39)) / 8, -1, 1);
    const flavour = clamp(((batch.taste ?? 78) - 78) / 8, -1, 1);
    switch (trial.stage) {
        case 'analyse':
            return texture * envelope(phase, 0.67, 0.79, 0.9, 1);
        case 'taste':
            return flavour * envelope(phase, 0.8, 0.9, 0.945, 1);
        case 'decide':
            return clamp(texture + flavour, -1, 1) * envelope(phase, 0.48, 0.6, 0.72, 0.82);
        default:
            return 0;
    }
}

export function createExpression(id, joints) {
    const face = shapes(joints.head);
    const left = shapes(joints.forearmL),
        right = shapes(joints.forearmR);
    const [dwell, brow, smile] = character[id] ?? [1, 0, 0];
    // Each actor has a different fixation interval. The eyes move first,
    // hold the new target, then settle as the neck catches up. All envelopes
    // are evaluated against the voice clock so a seek needs no warm-up.
    const interval = dwell + 1.26;
    return {
        blink(t, phase, member) {
            const cycle = (t + 0.16 * sin(t * 1.7)) / interval;
            const elapsed = (cycle % 1) * interval;
            const resting = envelope(elapsed, 0.32, 0.386, 0.407, 0.526);
            const follow =
                Math.floor(cycle) % 4 === 1 ? 0.7 * envelope(elapsed, 0.64, 0.695, 0.71, 0.82) : 0;
            const handoff = member ? envelope(phase, 0.468, 0.477, 0.48, 0.496) : 0;
            return Math.max(resting, follow, handoff);
        },
        speak(t, replying, vocal, listening, blink, turn, inspect, sip, glance, reaction) {
            if (!face) return;
            // Recorded lines supply an envelope. Preview and legacy data
            // retain short procedural vowels, closing on intervening stops.
            const vowel = 0.43 + 0.32 * sin(23 * t) + 0.16 * cos(36 * t) + 0.09 * sin(t * 13);
            face[0] = vocal ?? replying * vowel * smoothstep(sin(8.9 * t), -1.05, -0.48);
            if (face.length < 7) return;
            const emphasis = Math.max(0, cos(5.1 * t)) ** 4;
            const eyeTime = t / dwell;
            const index = Math.floor(eyeTime);
            const shift = MathUtils.lerp(
                sin(index * 2.21),
                sin((index + 1) * 2.21),
                smoothstep(eyeTime % 1, 0, 0.046)
            );
            const refocus = envelope(eyeTime % 1, 0, 0.035, 0.105, 0.24);
            const articulation = clamp(face[0], 0, 1);
            face[1] =
                brow +
                0.42 * emphasis * replying +
                0.24 * listening -
                0.27 * inspect -
                0.18 * sip +
                0.16 * reaction;
            face[2] =
                (1 - blink) *
                (1 - glance) *
                clamp(0.4 * turn + shift * (0.09 + 0.2 * refocus), -1, 1);
            face[3] =
                (1 - blink) *
                (1 - glance) *
                (0.044 * cos(2 * t) - 0.13 * refocus - 0.66 * inspect - 0.19 * sip);
            face[4] =
                (smile +
                    0.34 * listening * emphasis +
                    0.22 * glance -
                    0.19 * inspect +
                    0.37 * reaction) *
                (1 - 0.42 * articulation) *
                (1 - sip);
            face[5] = Math.max(sip, 0.61 * articulation * Math.max(0, sin(11 * t)) ** 3);
            face[6] = blink;
        },
        grip(sign, point, amount) {
            const hand = sign === 1 ? left : right;
            if (!hand) return;
            hand[0] = amount * (1 - point);
            hand[1] = point;
        },
    };
}

// Two rigid links with an outward elbow pole. The neutral pose supplies
// the wrist roll. The law of cosines locks the fingertip or the contact
// inside a grip to a model-space point, even during a torso lean.
function createReach(spine) {
    const line = new Vector3(),
        pole = new Vector3(),
        elbow = new Vector3();
    const from = new Vector3(),
        to = new Vector3();
    const rotation = new Quaternion(),
        inverse = new Quaternion();
    return (upper, lower, side, tip, target, amount) => {
        if (amount <= 0) return;
        inverse.copy(spine.quaternion).invert();
        line.copy(target).sub(spine.position).applyQuaternion(inverse).sub(upper.position);
        const a = lower.position.length(),
            b = tip.length();
        const d = clamp(line.length(), Math.abs(a - b) + 0.002, a + b - 0.002);
        line.normalize();
        pole.set(side * 0.47, -1, -0.23);
        pole.addScaledVector(line, -pole.dot(line)).normalize();
        const along = (a * a + d * d - b * b) / (2 * d);
        elbow
            .copy(line)
            .multiplyScalar(along)
            .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
        from.copy(lower.position).applyQuaternion(upper.quaternion).normalize();
        to.copy(elbow).normalize();
        rotation.setFromUnitVectors(from, to).multiply(upper.quaternion);
        inverse.copy(rotation).invert();
        upper.quaternion.slerp(rotation, amount);
        from.copy(tip).applyQuaternion(lower.quaternion).normalize();
        to.copy(line).multiplyScalar(d).sub(elbow).applyQuaternion(inverse).normalize();
        rotation.setFromUnitVectors(from, to).multiply(lower.quaternion);
        lower.quaternion.slerp(rotation, amount);
    };
}

// Console face centres in world metres. Cross the last centimetre with
// the switch travel, then lift the finger before withdrawing the arm.
const controls = {
    ava: ['brew', 0.07, 0.82, 1.29, -4.78],
    theo: ['release', 0.31, -1.22, 1.095, 0.62],
    max: ['analyse', 0.37, 5.51, 1.17, -2.54],
};

export function pressing(id, stage, phase) {
    const c = controls[id];
    if (!c || c[0] !== stage) return 0;
    const offset = phase - c[1];
    return envelope(offset, Math.max(-c[1], -0.23), -0.012, 0.018, 0.115);
}

export function createContacts(model, id, spine, joints, vessel) {
    const reach = createReach(spine);
    const fingertip = new Vector3(0.015, -0.421, 0.173);
    const grip = new Vector3(0.05, -0.353, 0.13);
    const witnessGrip = new Vector3(-0.041, -0.353, 0.13);
    const target = new Vector3(),
        lip = new Vector3(),
        carry = new Vector3();
    return {
        instrument(key, amount) {
            if (!amount) return;
            const [x, y, z] = key;
            target.set(x, y + 0.12 * (1 - amount), z);
            model.worldToLocal(target);
            reach(joints.armL, joints.forearmL, 1, fingertip, target, amount);
        },
        witness(sample, amount) {
            target.copy(sample);
            target.y += (1 - amount) * 0.12;
            model.worldToLocal(target);
            reach(joints.armL, joints.forearmL, 1, witnessGrip, target, amount);
        },
        review(prop, amount) {
            if (!amount || !prop) return;
            prop.getWorldPosition(target);
            target.y += (id === 'theo' ? 0.115 : 0.08) + 0.05 * (1 - amount);
            model.worldToLocal(target);
            target.z -= 0.08;
            reach(joints.armL, joints.forearmL, 1, fingertip, target, amount);
        },
        trigger(amount, phase) {
            if (!amount) return;
            const [, hit, x, y, z] = controls[id];
            const height =
                0.024 * smoothstep(Math.abs(phase - hit), 0, 0.034) + 0.22 * (1 - amount);
            target.set(x, y + height, z);
            model.worldToLocal(target);
            reach(joints.armL, joints.forearmL, 1, fingertip, target, amount);
        },
        // Trace the control row above Mira's display, clearing its edge
        // on the return. Its surface still moves with Mira's breathing.
        indicate(phase, amount) {
            if (!amount) return;
            target.set(-1.805, 1.173, 0.121);
            target.x -= 0.137 * smoothstep(phase, 0.186, 0.245);
            target.y += 0.069 * (1 - amount);
            model.worldToLocal(target);
            reach(joints.armL, joints.forearmL, 1, fingertip, target, amount);
        },
        // At rest the cup belongs to the counter. Only the grip moves on
        // approach. During a sip hold the near rim on the moving lower lip
        // instead of rotating the cup through the face.
        cup(t, sip, lift) {
            const contact = envelope(t, 4.56, 4.65, 6.52, 6.66);
            const held = envelope(t, 4.65, 4.75, 6.4, 6.52);
            vessel.position.set(1.3, 1.078, -4.8);
            model.worldToLocal(vessel.position);
            vessel.rotation.set(
                -0.42 * smoothstep(sip, 0.69, 1),
                (Math.PI - model.rotation.y) * (1 - held),
                0,
                'YXZ'
            );
            if (!contact) return;
            carry.set(-0.147, 1.233 + 0.156 * lift, 0.482 - 0.044 * lift);
            lip.set(0, 0.053, 0.111);
            model.worldToLocal(joints.head.localToWorld(lip));
            lip.sub(target.set(0, 0.046, -0.048).applyQuaternion(vessel.quaternion));
            carry.lerp(lip, sip);
            vessel.position.lerp(carry, held);
            // Reach over the counter lip before settling the fingers on the cup.
            target.copy(vessel.position);
            target.y += 0.19 * smoothstep(1 - contact, 0, 0.49);
            target.z -= 0.16 * (1 - contact);
            reach(joints.armR, joints.forearmR, -1, grip, target, contact);
        },
    };
}
