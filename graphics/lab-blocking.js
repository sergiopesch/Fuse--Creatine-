import { MathUtils } from 'three';

const { clamp, lerp, smoothstep } = MathUtils;
const { atan2, sin, cos, PI } = Math;

// Each pair leaves a separate strip of the floor clear for the sample trolley.
// A mark is [x, z, facing in radians]. The next two numbers are the times to
// leave the bench and to return. Routes never depend on the current speaker.
const routes = {
    theo: {
        bench: [-1.77, 1.08, 1.95],
        meet: [-1.99, 0.84, 2.45],
        start: 22.5,
        end: 16.8,
        partner: 'mira',
    },
    mira: {
        bench: [-1.76, -0.55, 1.17],
        meet: [-1.95, -0.37, 0.55],
        start: 22,
        end: 17.4,
        partner: 'theo',
    },
    max: {
        bench: [-4.815, -0.08, -1.64],
        meet: [-4.67, -0.94, 2.73],
        start: 3.6,
        end: 18.8,
        partner: 'jules',
    },
    jules: {
        bench: [-4.85, -3.36, -1.37],
        meet: [-4.68, -2.11, 0.48],
        start: 2.7,
        end: 19.4,
        partner: 'max',
    },
    nina: {
        bench: [0.12, -4.08, 3.02],
        meet: [1.28, -3.93, 1.04],
        start: 7,
        end: 21.45,
        partner: 'ava',
    },
    ava: {
        bench: [3.46, -4.075, -2.93],
        meet: [2.45, -3.91, -1.08],
        start: 6.3,
        end: 21.6,
        partner: 'nina',
    },
};
export const angleDelta = (to, from) => atan2(sin(to - from), cos(to - from));

export function envelope(t, start, rise, fall, end) {
    return smoothstep(t, start, rise) * (1 - smoothstep(t, fall, end));
}

// Pipette takes the open aisle at the east end, stops next to Theo, then
// visits the espresso bar and microscopy bench on the far side of the glass.
// Each leg has a short turn-in-place at both ends. Tracing the path in
// reverse only changes the nose direction while stationary.
const aisle = [
    [-1, 1.96, -2.48],
    [0.77, 1.98],
    [1.89, 1.12],
    [2.15, 0.12],
    [2.16, -1.9],
    [1.9, -2.94, PI],
    [-0.76, -2.91],
    [-3.73, -2.7, -1.02],
];
// [time leaving, time arriving, first point, last point]
const runs = [
    [0, 8.9, 5, 0],
    [14.7, 23.6, 0, 5],
    [25.5, 32.4, 5, 7],
    [37.5, 44.4, 7, 5],
];
function robot(time, out) {
    const t = (time + 4.4) % 51;
    let [start, end, a, b] = runs[0];
    for (const run of runs) {
        if (run[0] > t) break;
        [start, end, a, b] = run;
    }
    const direction = Math.sign(b - a);
    const progress = smoothstep(t, start + 0.88, end - 0.88);
    const steps = Math.abs(b - a);
    const u = progress * steps;
    const i = a + direction * Math.min(steps - 1, Math.floor(u));
    const j = i + direction;
    const [x, z] = aisle[i];
    const [ex, ez] = aisle[j];
    const f = u - Math.abs(i - a);
    const course = atan2(ex - x, ez - z);
    let yaw = course;
    if (i !== a) {
        const [px, pz] = aisle[i - direction];
        yaw += angleDelta(atan2(x - px, z - pz), course) * 0.5 * (1 - smoothstep(f, 0, 0.45));
    }
    if (j !== b) {
        const [nx, nz] = aisle[j + direction];
        yaw += angleDelta(atan2(nx - ex, nz - ez), course) * 0.5 * smoothstep(f, 0.55, 1);
    }
    out.x = lerp(x, ex, f);
    out.z = lerp(z, ez, f);
    out.yaw =
        yaw +
        angleDelta(aisle[a][2], yaw) * (1 - smoothstep(t, start, start + 0.88)) +
        angleDelta(aisle[b][2], yaw) * smoothstep(t, end - 0.88, end);
    out.walk = envelope(t, start, start + 0.91, end - 0.91, end);
    const dock = progress < 0.5 ? a : b;
    out.facing = aisle[dock][2];
    out.partner = dock === 0 ? 'theo' : dock === 5 ? 'nina' : 'jules';
    out.meeting = 1 - out.walk;
}

function walk(time, route, out) {
    const { bench, meet, start, end, partner } = route;
    // The island pair are already sharing the screen when the first
    // conversation begins, so their meeting spans the end of the loop.
    const t = (time + 25.5 - start) % 25.5;
    const durationToReturn = (end + 25.5 - start) % 25.5;
    const island = partner === 'mira' || partner === 'theo';
    const outbound = t < durationToReturn;
    const u = outbound ? t : t - durationToReturn;
    const [x, z, yaw] = outbound ? bench : meet;
    const [ex, ez, final] = outbound ? meet : bench;
    const distance = Math.hypot(ex - x, ez - z);
    const strideCount = Math.ceil(distance / 0.39);
    const duration = (strideCount + 1) * 0.42;
    const turn = island ? 0.47 : 0.94;
    const p = clamp((u - turn) / duration, 0, 1);
    // Ease the first and last footfall without speeding up the middle steps.
    const eased = p < 0.2 ? (p * p) / 0.32 : p > 0.8 ? 1 - (1 - p) ** 2 / 0.32 : (p - 0.1) / 0.8;
    const facing = island ? yaw : atan2(ex - x, ez - z);
    const arrive = turn + duration;
    const into = smoothstep(u, 0, turn);
    const away = smoothstep(u, arrive, arrive + turn);
    out.x = lerp(x, ex, eased);
    out.z = lerp(z, ez, eased);
    out.yaw = yaw + angleDelta(facing, yaw) * into + angleDelta(final, facing) * away;
    out.facing = eased < 0.5 ? yaw : final;
    out.walk = into - away;
    out.step = eased * strideCount;
    out.steps = strideCount;
    out.stride = distance / strideCount;
    out.course = atan2(ex - x, ez - z);
    out.partner = partner;
    out.meeting = outbound ? away : 1 - into;
}

// Query all marks on the same clock, so a listener can look at a person
// whose pose hasn't been rendered yet. Seekable in either direction.
export function positionAt(id, time, out) {
    if (id === 'pipette') robot(time, out);
    else walk(time, routes[id], out);
    return out;
}
