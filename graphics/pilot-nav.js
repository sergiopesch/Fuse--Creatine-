import { cell } from './pilot-scale.js';

// Stations share the room's metre coordinate system. The press and mixing
// vessel are two levels of the same island, approached from different aisles.
const { min, max, atan2, hypot, sin, cos } = Math;
const destinations = {
    // eye x, y, z · aim x, y, z · vertical field of view
    home: [-3.28, 2.01, 4.63, 0.29, 1.24, -0.04, 62],
    grain: [3.46, 1.65, 0.64, 4.24, 1.395, 2.84, 33],
    blend: [1.91, 1.62, 1.04, 2.34, 1.42, 2.84, 33],
    press: [0.55, 1.58, 1.92, 0, 1.44, 0, 9],
    heat: [0.36, 1.61, -2.58, 0.39, 1.445, -4.98, 34],
    stir: [1.82, 1.768, -0.43, 0, 1.347, 0, 12.2],
    witness: [3.91, 1.67, -3.75, 4.69, 1.48, -2.56, 36],
    assay: [3.68, 1.63, -3.67, 5.82, 1.46, -2.18, 39],
};
// Answer a direct question at the operator's eye level. At the wet
// stations step around the glass instead of looking through the tank.
// These are destinations on the same collision-checked walkable floor.
const conversations = {
    grain: [3.8, 1.675, 0.49, 4.35, 1.59, 2.04, 24],
    blend: [2.14, 1.585, 0.58, 2.82, 1.477, 2.03, 24],
    press: [-1.52, 1.705, 2.01, -1.83, 1.631, 0.82, 31],
    heat: [1.65, 1.607, -2.65, 1.065, 1.523, -4.155, 24],
    stir: [-1.58, 1.576, -2.12, -1.82, 1.481, -0.71, 27],
    assay: [4.72, 1.65, -3.78, 4.9, 1.59, -2.25, 25],
};

export const pins = {
    grain: [3.75, 1.55, 2.87],
    blend: [2.23, 1.56, 2.87],
    press: [0, 1.89, 0],
    heat: [0, 1.85, -4.89],
    stir: [0, 1.26, 0],
    assay: [5.75, 1.79, -2.78],
};

const clamp = (x, a, b) => min(b, max(a, x));
function ramp(value, start, end) {
    const t = clamp((value - start) / (end - start), 0, 1);
    return t * t * (3 - 2 * t);
}
const lerp = (a, b, f) => a + (b - a) * f;
const delta = (a, b) => atan2(sin(b - a), cos(b - a));
const distance = (p, q) => hypot(p.x - q.x, p.z - q.z);
const between = (p, q, t) => ({ x: lerp(p.x, q.x, t), z: lerp(p.z, q.z, t) });

// Dilate obstacles by the visitor's shoulder radius. Stairs and the foyer
// beyond the glass are scenery. The wet bench needs a wider sterile margin.
function open(x, z) {
    return (
        x > -5.04 &&
        x < 5.04 &&
        z > -4.29 &&
        z < 4.72 &&
        x * x + z * z > 1.76 ** 2 &&
        (x + 4.913) ** 2 + (z - 1.393) ** 2 > 0.69 ** 2 &&
        !(x > -3.85 && x < -1.08 && z > 2.08 && z < 3.82) &&
        !(x > 1.18 && x < 4.87 && z > 2.15 && z < 3.72)
    );
}

function sightline(a, b, clear) {
    const steps = Math.ceil(distance(a, b) / 0.024);
    for (let i = 1; i < steps; i++) {
        if (!clear(lerp(a.x, b.x, i / steps), lerp(a.z, b.z, i / steps))) return false;
    }
    return true;
}

// A route is calculated only when a visitor chooses a new bench. Flood the
// 20 cm navigation grid, pull the route taut, then round each safe turn.
// Never interpolate the camera along a chord through a table.
function path(start, end, clear) {
    if (sightline(start, end, clear)) return [start, end];
    const grid = new Set();
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
        const p = queue[i];
        if (distance(p, end) < 0.32 && sightline(p, end, clear)) {
            const pivots = [end];
            let goal = end;
            for (let v = p; v && v !== start; v = v.parent) {
                if (!sightline(v.parent, goal, clear)) {
                    pivots.push(v);
                    goal = v;
                }
            }
            pivots.push(start);
            pivots.reverse();
            const route = [start];
            for (let j = 1; j < pivots.length - 1; j++) {
                const a = pivots[j - 1],
                    b = pivots[j],
                    c = pivots[j + 1];
                const enter = between(b, a, min(0.43, 0.32 / distance(a, b)));
                const leave = between(b, c, min(0.43, 0.32 / distance(c, b)));
                const curve = [enter];
                for (let k = 1; k <= 5; k++) {
                    const t = k / 5;
                    curve.push(between(between(enter, b, t), between(b, leave, t), t));
                }
                if (
                    curve.every(
                        (v, i) => clear(v.x, v.z) && (!i || sightline(curve[i - 1], v, clear))
                    )
                )
                    route.push(...curve);
                else route.push(b);
            }
            return route.concat(end);
        }
        const gx = Math.round(5 * p.x),
            gz = Math.round(5 * p.z);
        for (let z = gz - 1; z <= gz + 1; z++)
            for (let x = gx - 1; x <= gx + 1; x++) {
                const key = z * 64 + x;
                if (grid.has(key)) continue;
                const spot = { x: x / 5, z: z / 5, parent: p };
                if (!clear(spot.x, spot.z) || !sightline(p, spot, clear)) continue;
                grid.add(key);
                queue.push(spot);
            }
    }
    return null;
}

function frame(id, speaking = false) {
    const [x, y, z, tx, ty, tz, fov] = speaking ? conversations[id] : destinations[id ?? 'home'];
    const range = hypot(x - tx, z - tz);
    return {
        x,
        y,
        z,
        fov,
        yaw: atan2(x - tx, z - tz),
        pitch: atan2(y - ty, range),
        focus: hypot(range, y - ty),
        offset: id ? 1 : 0,
        portrait: speaking ? 1 : 0,
        fixture: !speaking && (id === 'press' || id === 'stir') ? 1 : 0,
    };
}

export function navigatorFor(team, footstep) {
    let pose = frame(null),
        ride;
    const drop = frame('stir');
    const surface = frame('stir');
    const reach = hypot(surface.x, surface.z);
    surface.pitch = atan2(surface.y - cell.surface + 0.008, reach);
    surface.focus = hypot(reach, surface.y - cell.surface);
    surface.fov = 5.4;
    let atGlass = false;
    const scanner = frame('assay'),
        witness = frame('witness');
    let atScanner = false,
        weight = 0;
    let stride = 0,
        footfall = 0,
        amplitude = 0;
    function clear(x, z) {
        if (!open(x, z)) return false;
        for (const { model } of team) {
            const p = model.position;
            if (
                (x - p.x) ** 2 + (z - p.z) ** 2 < 0.54 ** 2 &&
                distance(p, pose) > hypot(x - p.x, z - p.z)
            )
                return false;
        }
        return true;
    }
    function go(id, instant, speaking = false) {
        const end = frame(id, speaking);
        atGlass = id === 'stir' && !speaking;
        atScanner = id === 'assay' && !speaking;
        weight = 0;
        if (instant) {
            ride = null;
            pose = end;
            return;
        }
        const start = { ...pose };
        // People can temporarily occupy a doorway. In this case plan around
        // the fixed furniture and let the moving cast clear the aisle.
        const points = path(start, end, clear) || path(start, end, open);
        if (!points) return;
        let length = 0;
        const lengths = points.map((p, i) => (length += i ? distance(points[i - 1], p) : 0));
        // Leave time for eye contact even on the shortest spoken line.
        const duration = speaking
            ? clamp(0.36 + length * 0.16, 0.48, 1.06)
            : clamp(0.52 + length * 0.195, 0.6, 2.65);
        ride = { start, end, length, lengths, points, duration, time: 0 };
        amplitude = 0;
    }
    function steer(yaw, pitch) {
        ride = null;
        pose.yaw += yaw;
        pose.pitch = clamp(pose.pitch + pitch, -1.1, 1.21);
    }
    function move(dt, side, forward, turn, free, reduced, inspection = 0, wet = 0) {
        if (ride) {
            const r = ride;
            r.time += dt;
            const progress = min(1, r.time / r.duration);
            const t = progress * progress * (3 - 2 * progress);
            const travelled = t * r.length;
            let i = 1;
            while (i < r.points.length - 1 && travelled > r.lengths[i]) i++;
            const p = between(
                r.points[i - 1],
                r.points[i],
                (travelled - r.lengths[i - 1]) / max(0.0001, r.lengths[i] - r.lengths[i - 1])
            );
            pose.x = p.x;
            pose.z = p.z;
            pose.yaw = r.start.yaw + t * delta(r.start.yaw, r.end.yaw);
            for (const key of ['y', 'pitch', 'fov', 'focus', 'offset', 'portrait', 'fixture'])
                pose[key] = lerp(r.start[key], r.end[key], t);
            // Ease the lens wide in transit to retain peripheral landmarks.
            pose.fov += max(0, 60 - pose.fov) * sin(t * Math.PI) * min(1, r.length * 0.48);
            if (progress === 1) {
                pose = r.end;
                ride = null;
            }
        } else if (atGlass && !free && !reduced && (wet || weight)) {
            // Hold through impact. Move the focus down to the fragments,
            // then reveal the sampling line before the witness vial leaves.
            // A late visitor eases in from the normal station composition.
            const target = ramp(wet, 0.25, 3.6) * (1 - ramp(wet, 10.75, 13.8));
            weight = clamp(target, weight - dt * 0.66, weight + dt * 0.66);
            for (const key of ['pitch', 'focus', 'fov'])
                pose[key] = lerp(drop[key], surface[key], weight);
        } else if (atScanner && !free && !reduced && (inspection || weight)) {
            // Shift attention to the actual vial only while Max lifts it.
            // A visitor moving the camera takes control immediately.
            weight = lerp(weight, inspection, 1 - Math.exp(-5 * dt));
            if (weight < 0.001 && !inspection) weight = 0;
            for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'focus', 'fov'])
                pose[key] = lerp(scanner[key], witness[key], weight);
        } else if (free) {
            const { x, z } = pose;
            // Keep the same walking speed through frame drops. Resolve each
            // axis in short steps to slide along a bench instead of tunnelling.
            const d = min(0.19, dt);
            const steps = max(1, Math.ceil(d / 0.075));
            const step = (d * 1.83) / (steps * max(1, hypot(side, forward)));
            const mix = reduced ? 1 : 1 - Math.exp(-10 * d);
            // Settle to an exact pose, so still frames can reuse room depth.
            const settle = Math.abs(pose.fov - 59) < 0.02 && pose.offset < 0.001 ? 1 : mix;
            pose.y = lerp(pose.y, 1.608, settle);
            pose.focus = lerp(pose.focus, 2.7, settle);
            pose.fov = lerp(pose.fov, 59, settle);
            pose.offset = lerp(pose.offset, 0, settle);
            pose.fixture = lerp(pose.fixture, 0, settle);
            pose.portrait = lerp(pose.portrait, 0, settle);
            pose.yaw -= turn * d * 1.48;
            const dx = step * (side * cos(pose.yaw) - forward * sin(pose.yaw));
            const dz = -step * (side * sin(pose.yaw) + forward * cos(pose.yaw));
            for (let i = 0; i < steps && (dx || dz); i++) {
                if (clear(pose.x + dx, pose.z)) pose.x += dx;
                if (clear(pose.x, pose.z + dz)) pose.z += dz;
            }
            const travelled = distance(pose, { x, z });
            stride += (travelled * Math.PI) / 0.78;
            // Only actual travel makes a sound. Turning in place and walking
            // into a bench leave the visitor's feet planted.
            if (stride >= (footfall + 0.5) * Math.PI) {
                footstep?.(footfall % 2);
                footfall++;
            }
            amplitude =
                reduced || (!travelled && amplitude < 0.006)
                    ? 0
                    : lerp(amplitude, min(1, travelled / max(0.001, d * 1.83)), mix);
        }
        return pose;
    }
    function project(camera, width, height) {
        const p = pose;
        camera.position.set(p.x, p.y + 0.014 * amplitude * sin(2 * stride), p.z);
        camera.rotation.set(-p.pitch, p.yaw, 0, 'YXZ');
        const portrait = clamp((1.24 - width / height) * 1.6, 0, 1);
        camera.fov = lerp(
            p.fov,
            min(84, p.fov + lerp(36, 14, p.portrait) - 28 * p.fixture),
            portrait
        );
        const x = lerp(0.11, 0, portrait) * p.offset;
        const y =
            lerp(0.05, lerp(0.17, 0.095, p.portrait) - 0.036 * p.fixture, portrait) * p.offset;
        camera.setViewOffset(width, height, -x * width, y * height, width, height);
        camera.updateMatrixWorld();
    }
    return { go, steer, move, project, moving: () => !!ride };
}
