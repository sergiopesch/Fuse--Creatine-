// Character performance and hand contacts. All targets use the neutral
// Blender forearm sockets so this also works with the uncompressed models.
import { MathUtils, Vector3, Quaternion } from 'three';
import { envelope } from './lab-blocking.js';

const { clamp, smoothstep, lerp } = MathUtils;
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
    // hold the new target, then settle as the neck catches up. Archive
    // cues read the voice clock directly so a seek needs no warm-up.
    const interval = dwell + 1.65;
    const eyeLine = new Vector3(0, 0.122, 0.094);
    let fixation = 0,
        gazeX = 0,
        gazeY = 0;
    let engaging = false,
        turnAt = -Infinity;
    const direction = new Vector3();
    return {
        eyePosition(target) {
            return joints.head.localToWorld(target.copy(eyeLine));
        },
        blink(t, phase, member, floor, viewer) {
            // Shift the onset inside each interval. A rapid closure is
            // followed by a slower reopening, occasionally a smaller echo.
            const cycle = Math.floor(t / interval);
            const elapsed = (t % interval) - 0.95 - 0.73 * sin(2.41 * cycle + dwell);
            const resting = envelope(elapsed, 0, 0.069, 0.089, 0.215);
            const follow = cycle % 5 === 3 ? 0.64 * envelope(elapsed, 0.32, 0.388, 0.41, 0.534) : 0;
            if (floor) {
                // Mask the initial saccade on a large change of speaker.
                // Do not repeat while holding the look or crowd a normal blink.
                const { exchange, exchangePeer, mark, attention } = floor;
                const peer = exchange > 0.12 && exchangePeer;
                const engaged = !!peer || attention > 0.12;
                if (engaged && !engaging && t - turnAt > 1.3 && (elapsed < -0.6 || elapsed > 1)) {
                    const yaw = peer ? Math.atan2(peer.x - mark.x, peer.z - mark.z) : viewer;
                    if (cos(yaw - mark.yaw) < 0.78) turnAt = t;
                }
                engaging = engaged;
                return Math.max(resting, follow, envelope(t - turnAt, 0, 0.058, 0.085, 0.205));
            }
            const handoff = member ? envelope(phase, 0.468, 0.477, 0.48, 0.496) : 0;
            return Math.max(resting, follow, handoff);
        },
        speak(t, replying, vocal, listening, blink, turn, inspect, sip, glance, reaction, floor) {
            if (!face) return;
            // Recorded lines supply an envelope. Preview and legacy data
            // retain short procedural vowels, closing on intervening stops.
            const vowel = 0.43 + 0.32 * sin(23 * t) + 0.16 * cos(36 * t) + 0.09 * sin(t * 13);
            const open = vocal ?? replying * vowel * smoothstep(sin(8.9 * t), -1.05, -0.48);
            // Ease the 25 Hz sampled jaw over the next display frames. A
            // static view and the reversible archive read the sample directly.
            face[0] = floor && !floor.snap ? MathUtils.damp(face[0], open, 41, floor.dt) : open;
            if (face.length < 7) return;
            const emphasis = Math.max(0, cos(5.1 * t)) ** 4;
            const eyeTime = t / dwell;
            const index = Math.floor(eyeTime);
            fixation = lerp(
                sin(index * 2.21),
                sin((index + 1) * 2.21),
                smoothstep(eyeTime % 1, 0, 0.046)
            );
            const refocus = envelope(eyeTime % 1, 0, 0.035, 0.105, 0.24);
            const articulation = clamp(face[0], 0, 1);
            // A small brow lift precedes the listening nod. Soften the
            // lids at its peak, preserving full closure during a blink.
            const response =
                floor && !floor.snap && listening
                    ? listening * envelope(floor.line, 0.36, 0.46, 0.52, 0.67)
                    : 0;
            blink += (1 - blink) * response * 0.083;
            face[1] =
                brow +
                0.26 * emphasis * replying +
                0.11 * articulation +
                0.24 * listening +
                0.18 * response -
                0.27 * inspect -
                0.18 * sip +
                0.16 * reaction;
            const glanceWeight = (1 - blink) * (floor ? 1 : 1 - glance);
            face[2] = glanceWeight * clamp(0.16 * turn + fixation * (0.08 + 0.12 * refocus), -1, 1);
            face[3] =
                glanceWeight * (0.032 * cos(2 * t) - 0.11 * refocus - 0.55 * inspect - 0.19 * sip);
            // Combine the recorded vowel shape with the actor's expression.
            // Following Charbaby's control_composition.py, an independent
            // closure (drinking, blinking) always wins over a weaker cue.
            const lips = floor?.lips;
            const round = Math.max(0, lips ?? 0);
            const spread = Math.max(0, -(lips ?? 0));
            const expression =
                (smile +
                    0.2 * listening * emphasis +
                    0.22 * glance -
                    0.19 * inspect +
                    0.37 * reaction) *
                (1 - 0.42 * articulation) *
                (1 - sip);
            face[4] = spread
                ? Math.max(expression, 0.46 * spread * (1 - sip))
                : expression * (1 - round);
            face[5] = Math.max(
                sip,
                lips === undefined
                    ? 0.61 * articulation * Math.max(0, sin(11 * t)) ** 3
                    : round * 0.83
            );
            face[6] = blink;
        },
        // Resolve eye contact from the animated sockets. The pupils
        // compensate for the actual neck rotation, including a nod or
        // a raised shoulder. A small saccade shifts between the two eyes.
        attend(target, weight, social, mouth = 0) {
            if (!face || face.length < 7) return;
            joints.head.worldToLocal(direction.copy(target)).sub(eyeLine);
            const dx = social ? fixation * 0.03 * (1 - mouth) : 0;
            const x = Math.atan2(direction.x + dx, direction.z);
            const y = Math.atan2(direction.y - 0.062 * mouth, Math.hypot(direction.x, direction.z));
            // 4.5 mm of lateral travel on an approximately 12 mm radius.
            // The two axes share one range of motion. At the diagonal the
            // lid would otherwise fold over the outside corner of the iris.
            const u = x / 0.37;
            const v = y / 0.25;
            // Wait for the head on a large turn. A visitor crossing behind
            // the operator must not snap the pupils between opposite limits.
            const visible = 1 - smoothstep(Math.abs(x), 1.5, 2.33);
            const travel = ((1 - face[6]) * visible) / Math.max(1, Math.hypot(u / 0.85, v / 0.8));
            face[2] = lerp(face[2], u * travel, weight);
            face[3] = lerp(face[3], v * travel, weight);
        },
        // Let the eyes lead a turn over several display frames. Blink
        // closure itself must stay immediate, even with a slow renderer.
        settle(floor) {
            if (!face || face.length < 7) return;
            if (floor.snap) {
                engaging = floor.attention > 0.12;
                turnAt = -Infinity;
            }
            const lid = 1 - face[6];
            if (lid <= 0.001) return;
            const dx = face[2] / lid - gazeX,
                dy = face[3] / lid - gazeY;
            const move = floor.snap
                ? 1
                : Math.min(1, (24 * floor.dt) / Math.max(0.001, Math.hypot(dx, dy)));
            gazeX += dx * move;
            gazeY += dy * move;
            face[2] = gazeX * lid;
            face[3] = gazeY * lid;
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
    // The 40 mm witness vial sits between the thumb and curled fingers.
    const witnessGrip = new Vector3();
    const freeHand = new Vector3(0, -0.399, 0.147);
    const target = new Vector3(),
        lip = new Vector3(),
        carry = new Vector3();
    return {
        // Keep relaxed fingers on the aisle side of a benchtop. Fade out
        // the constraint as the hand rises. Deliberate reaches are solved
        // afterwards, so the relevant switch or target still wins.
        clearance(upper, lower, side) {
            lower.localToWorld(target.copy(freeHand));
            const low = 1 - smoothstep(target.y, 1.065, 1.2);
            if (!low) return;
            let gap;
            if (id === 'nina' || id === 'jules') {
                gap = 2.416 - target.z;
                target.z = Math.min(target.z, 2.416);
            } else if (id === 'ava') {
                gap = target.z + 4.64;
                target.z = Math.max(target.z, -4.64);
            } else if (id === 'max') {
                gap = 5.37 - target.x;
                target.x = Math.min(target.x, 5.37);
            } else {
                const r = Math.hypot(target.x, target.z);
                gap = r - 1.455;
                if (gap < 0) {
                    target.x *= 1.455 / r;
                    target.z *= 1.455 / r;
                }
            }
            if (gap >= 0) return;
            model.worldToLocal(target);
            reach(upper, lower, side, freeHand, target, low);
        },
        instrument(key, amount) {
            if (!amount) return;
            const [x, y, z] = key;
            // At the powder bench the switch is behind the counter lip.
            // Lift in the aisle first, then extend the hand over the edge.
            const powder = id === 'nina' || id === 'jules';
            const arc = 1 - amount;
            target.set(x, y + (powder ? 0.24 : 0.12) * arc, z - (powder ? 0.37 : 0) * arc);
            model.worldToLocal(target);
            reach(joints.armL, joints.forearmL, 1, fingertip, target, amount);
        },
        witness(sample, amount, lift) {
            // The elbow swings underneath the vial on the way up.
            // Roll the contact across the finger pads as the forearm tilts.
            witnessGrip.set(-0.045 + 0.004 * lift, -0.4 + 0.019 * lift, 0.137 - 0.011 * lift);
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
            vessel.position.set(1.3, 1.071, -4.8);
            model.worldToLocal(vessel.position);
            vessel.rotation.set(
                -0.42 * smoothstep(sip, 0.69, 1),
                (Math.PI - model.rotation.y) * (1 - held),
                0,
                'YXZ'
            );
            if (!contact) return;
            carry.set(-0.147, 1.233 + 0.156 * lift, 0.482 - 0.044 * lift);
            lip.set(0, 0.047, 0.111);
            model.worldToLocal(joints.head.localToWorld(lip));
            lip.sub(target.set(0, 0.037, -0.043).applyQuaternion(vessel.quaternion));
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
