import { Euler, MathUtils, Quaternion } from 'three';
import { angleDelta } from './lab-blocking.js';
import { stance } from './lab-prosody.js';

const { cos, sin, sqrt, atan2, PI } = Math;
const { clamp, smoothstep, lerp } = MathUtils;

// Lengths and resting angles come from the exported pivots. Both shins
// point back a little at rest, so zero knee rotation is already a slight bend.
function limb(hip, knee, ankle) {
    const thigh = knee.position.length();
    const calf = ankle.position.length();
    return {
        hip,
        knee,
        ankle,
        thigh,
        calf,
        thighAngle: atan2(-knee.position.z, -knee.position.y),
        calfAngle: atan2(-ankle.position.z, -ankle.position.y),
        radius: hip.position.x,
        // Wider stances naturally open the toes a little farther.
        splay: Math.sign(hip.position.x) * (0.085 + (Math.abs(hip.position.x) - 0.094) * 6),
        height: hip.position.y + knee.position.y + ankle.position.y,
        back: knee.position.z + ankle.position.z,
    };
}

const orientation = new Quaternion();
const angles = new Euler();

// Aim the knee in the direction of the shoe. Roll the bend plane to meet
// the sideways offset, then solve the triangle in that plane.
function pose(leg, pelvis, rootYaw) {
    const { hip, knee, ankle, thigh, calf, x, z, yaw, lift } = leg;
    const down = hip.position.y + pelvis - leg.height - lift;
    const length2 = down * down + x * x + z * z;
    const flex = Math.acos(
        clamp((length2 - thigh * thigh - calf * calf) / (2 * thigh * calf), -1, 1)
    );
    const aim = -atan2(z, Math.hypot(x, down));
    const bend = atan2(calf * sin(flex), thigh + calf * cos(flex));
    hip.rotation.set(aim - bend - leg.thighAngle, yaw - rootYaw, atan2(x, down), 'YZX');
    knee.rotation.x = flex + leg.thighAngle - leg.calfAngle;
    // Undo the entire chain at the ankle. Both heel and toe stay down
    // during support, including the sideways weight shift at the bench.
    orientation.setFromEuler(angles.set(leg.pitch, yaw - rootYaw + leg.splay, 0, 'YXZ'));
    ankle.quaternion.copy(hip.quaternion).multiply(knee.quaternion).invert().multiply(orientation);
}

function reach(leg, facing, sway) {
    const { radius, yaw, back, distance, course } = leg;
    const turn = facing - yaw;
    leg.x = distance * sin(course - yaw) + radius - (radius + sway) * cos(turn);
    leg.z = distance * cos(course - yaw) + back + (radius + sway) * sin(turn);
    // Lower the pelvis before either leg reaches full extension.
    const span = leg.thigh + leg.calf - 0.001;
    return (
        sqrt(Math.max(0, span * span - leg.x * leg.x - leg.z * leg.z)) +
        leg.height +
        leg.lift -
        leg.hip.position.y
    );
}

// Two footfalls for each sideways displacement. The outside foot steps
// away and the inside foot follows to the same mark, never crossing it.
// Longer forward walks pass the support foot with each step instead.
function walk(legs, mark, scale) {
    const { course, step, steps, stride, yaw, turn = 0 } = mark;
    const fraction = step / steps;
    const facing = yaw - turn * fraction;
    const side = sin(course - facing - turn * 0.5);
    const gather = Math.abs(side) > 0.3 || Math.abs(turn) > 0.6;
    const count = gather
        ? Math.ceil(Math.max((steps * stride) / 0.39, Math.abs(turn) / 1.4))
        : steps;
    const t = fraction * count;
    const beat = gather ? Math.min(2 * count - 1, Math.floor(t * 2)) : Math.round(t);
    const start = gather ? beat / 2 : Math.max(0, beat - 0.5);
    const end = gather ? start + 0.5 : Math.min(count, beat + 0.5);
    // Short double support around each exchange avoids a sliding toe
    // when the controller samples either side of a footfall.
    const phase = clamp(((t - start) / (end - start) - 0.06) / 0.88, 0, 1);
    const lift = sin(PI * phase) ** 2;
    const leading = gather ? side >= 0 : (mark.leadLeft ?? side >= -0.2);
    const swingLeft = beat % 2 === 0 ? leading : !leading;
    const from = gather ? Math.floor(start) : Math.max(0, beat - 1);
    const to = gather ? from + 1 : Math.min(count, beat + 1);
    const moving = lerp(from, to, smoothstep(phase, 0, 1));
    const planted = gather ? Math.ceil(start) : beat;
    for (const leg of legs) {
        const swing = (leg === legs[0]) === swingLeft;
        const goal = (swing ? moving : planted) / count;
        leg.distance = ((goal - fraction) * steps * stride) / scale;
        leg.course = course;
        // A worker may leave the bench halfway through a conversation.
        // Keep each planted toe at its last heading until that foot swings.
        if (!leg.travelling) {
            leg.travelling = true;
            leg.start = fraction < 0.5 ? 0 : 1;
            const heading = facing + leg.start * turn;
            leg.offset = angleDelta(leg.yaw ?? heading, heading);
        }
        const plantedWeight = 1 - smoothstep(Math.abs(goal - leg.start) * count, 0, 1);
        leg.yaw = facing + goal * turn + leg.offset * plantedWeight;
        leg.lift = swing ? lift * (gather ? 0.034 : 0.059) : 0;
        leg.pitch = leg.lift * cos(PI * phase) * cos(course - yaw) * 2.2;
    }
    return (swingLeft ? -1 : 1) * lift * 0.024;
}

export function createGait(model, joints) {
    const left = limb(joints.legL, joints.shinL, joints.footL);
    const right = limb(joints.legR, joints.shinR, joints.footR);
    const legs = [left, right];
    let pivot;
    return (mark, actor, time) => {
        const facing = model.rotation.y;
        // Rest on one leg and change over, as people do on their feet all day.
        let sway = 0.019 * stance(time) * (1 - mark.walk);
        if (mark.step > 0 && mark.step < mark.steps) {
            pivot = null;
            sway += walk(legs, mark, model.scale.y);
        } else {
            if (!actor || actor.snap || left.yaw === undefined) {
                left.yaw = right.yaw = facing;
                pivot = null;
            }
            for (const leg of legs) {
                leg.travelling = false;
                leg.distance = leg.lift = leg.pitch = leg.course = 0;
            }
            // Let the torso move independently for small looks. Take a
            // short step for a larger pivot, keeping the other shoe fixed.
            const a = angleDelta(facing, left.yaw);
            const b = angleDelta(facing, right.yaw);
            if (!pivot && Math.max(Math.abs(a), Math.abs(b)) > 0.31) {
                const leg = Math.abs(a) > Math.abs(b) ? left : right;
                pivot = { leg, start: leg.yaw, progress: 0 };
            }
            if (pivot) {
                const { leg, start } = pivot;
                const u = (pivot.progress = Math.min(1, pivot.progress + actor.dt / 0.18));
                leg.yaw = start + angleDelta(facing, start) * smoothstep(u, 0, 1);
                leg.lift = 0.025 * sin(PI * u) ** 2;
                if (u === 1) pivot = null;
            }
        }
        const pelvis = Math.min(0, reach(left, facing, sway), reach(right, facing, sway));
        pose(left, pelvis, facing);
        pose(right, pelvis, facing);
        const scale = model.scale.y;
        model.position.y += pelvis * scale;
        model.position.x += sway * scale * cos(facing);
        model.position.z -= sway * scale * sin(facing);
        return (left.distance - right.distance) * cos(left.course - facing) * mark.walk;
    };
}
