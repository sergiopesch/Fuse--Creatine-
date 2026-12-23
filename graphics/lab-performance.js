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
    // Seconds per fixation, idle glance width, resting features,
    // conversational emphasis and signed listening tilt in radians.
    // Max stays near the readout. Nina makes faster, wider checks.
    theo: { dwell: 2.31, scan: 0.75, brow: 0.13, smile: 0.22, accent: 0.8, tilt: -0.04 },
    mira: { dwell: 1.78, scan: 0.9, brow: -0.16, smile: 0.12, accent: 1.04, tilt: 0.04 },
    max: { dwell: 2.05, scan: 0.55, brow: -0.17, smile: 0.04, accent: 0.72, tilt: -0.02 },
    jules: { dwell: 1.83, scan: 0.67, brow: 0.02, smile: 0.19, accent: 0.91, tilt: 0.06 },
    nina: { dwell: 1.43, scan: 1, brow: 0.18, smile: 0.14, accent: 1.1, tilt: -0.06 },
    ava: { dwell: 1.96, scan: 0.85, brow: 0.09, smile: 0.28, accent: 1.15, tilt: 0.05 },
};

// Adapted from Humanoit portrait/eye-motion.js and portrait/surface.js
// (MIT). Index the independent gaze and eyelid streams by clock cycle.
// Seeking an archive or skipping frames never advances an actor's cues.
function eyeTrack(seed) {
    const samples = new Float32Array(256);
    for (let i = 0; i < samples.length; ++i) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[i] = seed / 4294967296;
    }
    return index => samples[index & 255];
}

function lidStroke(t, dt) {
    // Catch contact for one frame even if the renderer skipped the
    // entire closed interval. Release the final 9% more slowly.
    if (t > 0.131 && t - dt < 0.098) return 1;
    if (t <= 0 || t >= 0.39) return 0;
    return (
        smoothstep(t, 0, 0.098) *
        (1 - 0.91 * smoothstep(t, 0.131, 0.302) - 0.09 * smoothstep(t, 0.215, 0.39))
    );
}

// The two axes share the aperture between the lids. Respect it even
// during a diagonal glance combined with a partial blink.
function eyeRange(x, y, blink) {
    return (1 - blink) / Math.max(1, Math.hypot(x / 0.85, y / 0.8));
}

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
    const tongue = joints.head.userData?.tongue;
    // Preferred side of articulation and jaw travel for this speaker.
    const [bias, excursion] = {
        mira: [0.67, 0.91],
        ava: [-0.47, 0.98],
        max: [-0.73, 0.85],
        nina: [0.62, 0.94],
        theo: [-0.56, 1.03],
        jules: [0.78, 1.07],
    }[id] ?? [0, 1];
    const left = shapes(joints.forearmL),
        right = shapes(joints.forearmR);
    const { dwell, scan, brow, smile, accent, tilt } = character[id] ?? character.theo;
    // Each actor keeps the same timeline regardless of loading order.
    let seed = 0;
    for (let i = 0; i < id.length; ++i) seed = Math.imul(seed, 31) + id.charCodeAt(i);
    const aim = eyeTrack(seed);
    const lids = eyeTrack(seed ^ 0xa45ce7);
    const interval = dwell + 1.65;
    const inflection = eyeTrack(seed ^ 0x4f106);
    const eyeLine = new Vector3(0, 0.122, 0.094);
    let emphasis = 0,
        cheek = 0,
        squint = 0,
        fixation = 0,
        microX = 0,
        microY = 0,
        gazeX = 0,
        gazeY = 0;
    let engaging = false,
        turnAt = -Infinity;
    const direction = new Vector3();
    // Mira's reference eyes are taller at rest. The upper lid should just
    // overlap the iris. Use the same aperture for gaze travel and closure.
    const restingLid = id === 'mira' ? 0.145 : 0;
    function look(t, turn, inspect, sip, glance, blink, floor) {
        // A brief look away and back. Travel time grows with the size
        // of the saccade. Return to centre before the next cycle.
        const period = dwell + 0.9;
        const cycle = Math.floor(t / period);
        const i = 5 * cycle;
        const elapsed = t - cycle * period - 0.37 - 0.5 * aim(i);
        const side = aim(i + 1) < 0.5 ? -1 : 1;
        const x = side * (0.135 + 0.245 * aim(i + 2)) * scan;
        const y = (0.3 * aim(i + 3) - 0.19) * scan;
        const travel = 0.061 + 0.123 * Math.sqrt(Math.hypot(x, y));
        const back = 0.48 + 0.79 * aim(i + 4);
        const away = floor?.snap ? 0 : envelope(elapsed, 0, travel, back, back + travel);
        // A colleague has two eye targets. A visitor is a single lens.
        // Keep small corrections when addressing the visitor, without
        // looking 30 mm past the camera at every change of fixation.
        fixation = side * away * (1 - 0.9 * glance);

        // Tiny corrective movements also occur during eye contact.
        // Fade to rest at both ends, including on reduced-motion stills.
        const step = dwell / 3;
        const k = Math.floor(t / step);
        const age = t - k * step;
        const decay = floor?.snap
            ? 0
            : Math.exp(-2.6 * age) * envelope(age, 0, 0.04, step - 0.09, step);
        microX = (aim(2 * k + 81) - 0.5) * 0.031 * decay;
        microY = (aim(2 * k + 82) - 0.5) * 0.024 * decay;
        const idle = away * (1 - Math.max(inspect, sip));
        // A small, rapidly decaying correction at the end of the
        // saccade. No frame history is required for the archive.
        const landing = Math.max(0, elapsed - travel);
        const correction = 0.064 * Math.sin(58 * landing) * Math.exp(-21 * landing);
        const u = 0.16 * turn + x * idle * (1 + correction) + microX;
        const v = y * idle + microY - 0.55 * inspect - 0.19 * sip - 0.055 * blink;
        const weight = eyeRange(u, v, blink) * (floor ? 1 : 1 - glance);
        face[2] = weight ? u * weight : 0;
        face[3] = weight ? v * weight : 0;
    }
    return {
        eyePosition(target) {
            return joints.head.localToWorld(target.copy(eyeLine));
        },
        // Lean in to hear the line, straighten into the nod, then
        // counter-tilt briefly at the start of a reply.
        incline(t, breath, line, listen, reply) {
            const hear = listen * envelope(line, 0.09, 0.32, 0.45, 0.68);
            const answer = reply * envelope(line, 0.08, 0.24, 0.38, 0.63);
            return 0.014 * breath + 0.008 * sin(t / dwell) + tilt * (hear - 0.46 * answer);
        },
        blink(t, phase, member, floor, viewer) {
            const cycle = Math.floor(t / interval);
            const i = 5 * cycle;
            const elapsed = t - cycle * interval - 0.74 - 1.15 * lids(i);
            const speed = 0.88 + 0.25 * lids(i + 1);
            const depth = lids(i + 2) < 0.13 ? 0.56 + 0.24 * lids(i + 3) : 1;
            const dt = floor?.dt ?? 0;
            const resting = depth * lidStroke(elapsed / speed, dt / speed);
            const follow = lids(i + 4) < 0.11 ? 0.72 * lidStroke(elapsed - 0.52, dt) : 0;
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
                const turn = t - turnAt;
                const close =
                    turn > 0.085 && turn - dt < 0.058 ? 1 : envelope(turn, 0, 0.058, 0.085, 0.205);
                return Math.max(resting, follow, close);
            }
            const handoff = member ? envelope(phase, 0.468, 0.477, 0.48, 0.496) : 0;
            return Math.max(resting, follow, handoff);
        },
        speak(
            t,
            replying,
            vocal,
            listening,
            blink,
            turn,
            inspect,
            sip,
            glance,
            reaction,
            floor,
            phones = floor?.articulation,
            stressed = 0
        ) {
            if (!face) return;
            // Recorded lines supply an envelope. Preview and legacy data
            // retain short procedural vowels, closing on intervening stops.
            const vowel = 0.43 + 0.32 * sin(23 * t) + 0.16 * cos(36 * t) + 0.09 * sin(t * 13);
            const level = vocal ?? replying * vowel * smoothstep(sin(8.9 * t), -1.05, -0.48);
            // A peak in the recording rarely needs full jaw extension.
            // Each actor shares the same recording scale but a different
            // excursion. Keep zero samples closed for stops and pauses.
            let open = level * (1 - (0.21 - 0.09 * accent) * level);
            const {
                b = 0,
                f = 0,
                t: ridge = 0,
                h = 0,
                s = 0,
                j = 0,
                u = 0,
                r = 0,
                a = 0,
                e = 0,
            } = phones ?? {};
            const hiss = Math.max(s, j);
            if (phones) {
                // Peaks of unvoiced frication can be louder than vowels.
                // Constrain the aperture before smoothing the jaw.
                const voiced = Math.max(a, e, u);
                const width = Math.min(1, 0.12 * voiced + 0.86 * open + 0.107 * a);
                const teeth = Math.max(0.78 * hiss, 0.64 * f, 0.59 * h, 0.33 * ridge, 0.31 * u);
                open =
                    (width * (1 - teeth) + 0.129 * hiss + 0.165 * f + 0.22 * h + 0.085 * ridge) *
                    excursion;
                // Carry the jaw further on the open vowels than on the rest.
                open = clamp(open * (1 + 0.42 * a + 0.12 * e), 0, 1.32);
            }
            // Ease the 25 Hz sampled jaw over the next display frames. A
            // static view and the reversible archive read the sample directly.
            face[0] =
                floor && !floor.snap
                    ? MathUtils.damp(face[0], open, open < face[0] ? 62 : 46, floor.dt)
                    : open;
            face[0] *= (1 - b) * (1 - sip);
            if (face.length < 7) return;
            const articulation = clamp(face[0], 0, 1);
            // A small brow lift precedes the listening nod. Soften the
            // lids at its peak, preserving full closure during a blink.
            const line = floor?.line ?? 0;
            const response =
                !floor?.snap && listening ? listening * envelope(line, 0.36, 0.46, 0.52, 0.67) : 0;
            // On a direct reply the eyebrows acknowledge the question
            // first. Humanoit's smile cue recruits the cheeks as well as
            // the mouth corners. Let the lids soften on that final smile.
            const direct = floor?.snap ? 0 : glance;
            const animated = floor && !floor.snap;
            const beat = animated ? (t / dwell) % 1 : 0;
            const pulse = animated ? envelope(beat, 0.15, 0.25, 0.33, 0.68) : 0;
            const lift = (0.064 + 0.096 * inflection(Math.floor(t / dwell))) * pulse;
            // Eyes return to the listener just before a reply. A brief
            // downward refixation at a phrase boundary gives way to
            // renewed eye contact before the closing smile.
            const pause = animated
                ? direct *
                  replying *
                  (1 - articulation) *
                  envelope(line, 0.39 + tilt, 0.43 + tilt, 0.47 + tilt, 0.52 + tilt)
                : 0;
            const greet = direct * replying * envelope(line, 0.04, 0.13, 0.18, 0.31);
            const ending = replying * envelope(line, 0.62, 0.78, 0.83, 0.97);
            const warmth = direct * ending * (1 + Math.min(0, reaction));
            blink += (1 - blink) * restingLid;
            blink += (1 - blink) * accent * (0.083 * response + 0.064 * warmth);
            look(t, turn, inspect, sip, glance, blink, floor);

            microY -= 0.039 * pause * scan;
            // Carry stressed vowels into the eyebrows with a longer
            // release than the jaw. Lift the cheeks as the line ends.
            const stress = replying * smoothstep(articulation, 0.12, 0.73);
            emphasis =
                floor && !floor.snap
                    ? MathUtils.damp(emphasis, stress, stress > emphasis ? 14 : 8, floor.dt)
                    : stress;
            // The cheek takes longer to release than the lips. Delay
            // this secondary response to a voiced smile, never a stop
            // consonant or a scrub of the recorded trial.
            const intent = Math.max(0, replying * (0.55 * warmth + 0.45 * stress)) * (1 - sip);
            cheek =
                animated && reaction > -0.75
                    ? MathUtils.damp(cheek, intent, intent > cheek ? 11 : 5.4, floor.dt)
                    : 0;
            // The lower lid follows the cheek with a second delay.
            // Release the brow as the listener settles into the smile.
            // Clear both on a seek, a sip or a negative response.
            const settle = Math.max(cheek, 0.53 * response, 0.76 * warmth);
            squint =
                animated && reaction > -0.75 && !sip
                    ? MathUtils.damp(squint, settle, settle > squint ? 14 + 3 * scan : 6, floor.dt)
                    : 0;
            face[1] =
                brow +
                accent *
                    (0.34 * Math.max(emphasis, 1.25 * stressed) +
                        0.21 * listening +
                        0.18 * response +
                        0.24 * greet -
                        0.14 * squint -
                        0.086 * pause +
                        lift * (emphasis + 0.48 * listening)) -
                0.27 * inspect -
                0.18 * sip +
                0.16 * reaction;
            // Combine the recorded vowel shape with the actor's expression.
            // Following Charbaby's control_composition.py, an independent
            // closure (drinking, blinking) always wins over a weaker cue.
            const lips = floor?.lips;
            const round = phones
                ? Math.max(0.86 * u, 0.63 * j, 0.44 * r, 0.53 * (lips ?? 0)) *
                  (1 - 0.87 * Math.max(e, s, f))
                : Math.max(0, lips ?? 0);
            const spread = phones
                ? Math.max(0.79 * e, 0.52 * s, -0.6 * (lips ?? 0)) * (1 - round)
                : Math.max(0, -(lips ?? 0));
            const expression =
                (smile +
                    accent *
                        (0.16 * response +
                            0.11 * ending +
                            0.12 * warmth +
                            0.2 * cheek +
                            0.084 * squint) +
                    0.22 * glance -
                    0.19 * inspect +
                    0.37 * reaction) *
                (1 - 0.42 * articulation) *
                (1 - sip);
            face[4] = clamp(
                spread
                    ? Math.max(expression, (0.24 + 0.22 * accent) * spread * (1 - sip))
                    : expression * (1 - round),
                -1,
                1
            );
            face[5] = Math.max(
                sip,
                lips === undefined && !phones
                    ? 0.61 * articulation * Math.max(0, sin(11 * t)) ** 3
                    : round * (0.52 + 0.31 * accent)
            );
            if (face.length >= 13) {
                const speaking = 1 - sip;
                const bite = f * (1 - b) * speaking;
                face[8] = bite;
                face[9] =
                    Math.max(0.4 * e, 0.5 * hiss, 0.92 * f, 0.3 * a, 0.16 * articulation) *
                    (1 - b) *
                    speaking;
                face[10] = bias * (articulation + 0.26 * ridge - 0.32 * u) * speaking;
                face[11] = b * speaking;
                face[12] =
                    articulation *
                    Math.max(u, 0.64 * j, 0.39 * r) *
                    (1 - Math.max(f, b, e, s)) *
                    speaking;
                face[5] *= 1 - 0.76 * Math.max(b, bite);
                if (tongue) {
                    tongue[0] = Math.max(0.93 * ridge, 0.6 * h, 0.24 * s) * (1 - b) * speaking;
                    tongue[1] = h * (1 - b) * speaking;
                }
            }
            // A little lower-lid compression on stressed syllables.
            // Full closure and reduced-motion poses stay exact.
            face[6] = animated
                ? blink +
                  (1 - blink) *
                      (emphasis * (0.032 + 0.031 * accent) + 0.051 * cheek + 0.119 * squint)
                : blink;
            // A separate lower-lid and cheek lift. Taper it off as
            // the blink takes control of the closing seam.
            if (face.length >= 13) {
                face[7] =
                    (1 - face[6]) * clamp(0.63 * face[4] + 0.38 * squint + 0.09 * emphasis, 0, 1);
            }
        },
        // Resolve eye contact from the animated sockets. The pupils
        // compensate for the actual neck rotation, including a nod or
        // a raised shoulder. A small saccade shifts between the two eyes.
        attend(target, weight, social = 0, mouth = 0) {
            if (!face || face.length < 7) return;
            joints.head.worldToLocal(direction.copy(target)).sub(eyeLine);
            const dx = social * fixation * 0.03 * (1 - mouth);
            const x = Math.atan2(direction.x + dx, direction.z);
            const y = Math.atan2(direction.y - 0.062 * mouth, Math.hypot(direction.x, direction.z));
            // 4.5 mm of lateral travel on an approximately 12 mm radius.
            const u = x / 0.37 + social * microX;
            const v = y / 0.25 + social * microY;
            // Wait for the head on a large turn. A visitor crossing behind
            // the operator must not snap the pupils between opposite limits.
            const visible = 1 - smoothstep(Math.abs(x), 1.5, 2.33);
            const travel = eyeRange(u, v, face[6]) * visible;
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
