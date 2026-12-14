import { MathUtils } from 'three';

const { clamp, lerp, smoothstep } = MathUtils;
const { atan2, sin, cos } = Math;

export const angleDelta = (to, from) => atan2(sin(to - from), cos(to - from));

export function envelope(t, start, rise, fall, end) {
    return smoothstep(t, start, rise) * (1 - smoothstep(t, fall, end));
}

// One brief, then a continuous seven-stage run. Each route entry specifies
// departure and arrival in stage units, x, z, yaw and readiness for a partner.
// Reserve the eastern aisle for Pipette. No route crosses the central island.
const theo = [-1.99, 0.84, 2.45, 1];
const mira = [-1.95, -0.37, 0.55, 1];
const max = [4.74, -2.25, -0.49, 1];
const jules = [4.71, -1.2, -2.63, 1];
const nina = [-1.77, -4.03, -2.72, 0];
const pump = [1.065, -4.155, 3.11, 0];
const dock = [1.94, 0.44, -1.71, 0];
const routes = {
    theo: [
        [0, 0, ...theo],
        [1.63, 1.96, -1.85, 0.83, 1.63, 0],
        [2.6, 2.95, ...theo],
    ],
    mira: [
        [0, 0, ...mira],
        [0.51, 0.92, -1.84, -0.7, 1.22, 0],
        [2.44, 2.9, ...mira],
        [5.52, 5.98, -1.84, -0.62, 2.28, 0],
        [6.79, 7.13, ...mira],
    ],
    max: [
        [0, 0, ...max],
        [1.18, 1.6, 4.74, -3.6, 1.51, 0],
        [3.34, 3.89, 4.89, -2.25, 1.57, 0],
        [4.43, 4.65, ...max],
    ],
    jules: [
        [0, 0, ...jules],
        [2.08, 2.71, 4.82, 0.28, 1.67, 0],
        [3.2, 3.84, ...jules],
    ],
    nina: [
        [0, 0, ...nina],
        [4.09, 4.98, 0.38, -3.93, 1.04, 1],
        [5.91, 6.39, -0.58, -1.95, -1.02, 0],
        [6.79, 7.3, ...nina],
    ],
    ava: [
        [0, 0, ...pump],
        [0.41, 0.95, 2.39, -4.04, -2.68, 0],
        [4.02, 4.6, ...pump],
        [4.76, 4.99, 1.66, -3.91, -1.08, 1],
        [6.05, 6.39, ...pump],
    ],
    pipette: [
        [0, 0, ...dock],
        [0.04, 0.72, 1.92, -2.96, -2.6, 1],
        [1.15, 1.94, ...dock],
        [3.24, 3.91, 3.78, -0.64, 1.98, 1],
        [5.12, 5.8, ...dock],
    ],
};
const partners = {
    theo: 'mira',
    mira: 'theo',
    ava: 'nina',
    nina: 'ava',
    max: 'jules',
    jules: 'max',
};

export function cycleTime(time) {
    return Math.max(0, time / 8.5 - 1) % 7;
}

// Evaluate the blocking analytically. Pause, step, visiting another bench
// and scrolling a preview backwards all give the same floor positions.
export function positionAt(id, time, out) {
    const path = routes[id];
    let t = cycleTime(time);
    // Nina and Mira settle back during the next extraction, after the decision.
    if (time >= 8 * 8.5 && t + 7 < path[path.length - 1][1]) t += 7;
    let i = 1;
    while (i < path.length - 1 && path[i][1] < t) i++;
    const [, , x, z, yaw, before] = path[i - 1];
    const [start, end, ex, ez, final, after] = path[i];
    const distance = Math.hypot(ex - x, ez - z);
    const robot = id === 'pipette';
    const turn = Math.min(0.108, (end - start) * 0.28);
    const p = clamp((t - start - turn) / (end - start - 2 * turn), 0, 1);
    // Ease the first and last footfall without speeding up the middle steps.
    const eased = p < 0.2 ? (p * p) / 0.32 : p > 0.8 ? 1 - (1 - p) ** 2 / 0.32 : (p - 0.1) / 0.8;
    const facing = distance < 0.7 ? yaw : atan2(ex - x, ez - z);
    const into = smoothstep(t, start, start + turn);
    const away = smoothstep(t, end - turn, end);
    out.x = lerp(x, ex, eased);
    out.z = lerp(z, ez, eased);
    out.yaw = yaw + angleDelta(facing, yaw) * into + angleDelta(final, facing) * away;
    out.facing = eased < 0.5 ? yaw : final;
    out.walk = into - away;
    out.steps = Math.ceil(distance / 0.39);
    out.step = eased * out.steps;
    out.stride = distance / out.steps;
    out.course = atan2(ex - x, ez - z);
    out.partner = robot ? (t < 3 ? 'ava' : 'jules') : partners[id];
    out.meeting = (1 - into) * before + away * after;
    return out;
}
