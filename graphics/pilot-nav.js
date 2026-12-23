import { reader } from './pilot-cycle.js';
import { sampleTap } from './pilot-transfer.js';
import { cell } from './pilot-scale.js';

// Stations share the room's metre coordinate system. The press and mixing
// vessel are two levels of the same island, approached from different aisles.
const { min, max, atan2, hypot, sin, cos } = Math;
const destinations = {
    // Eye xyz, subject xyz and vertical gates for desktop, a reference
    // phone held upright (390 × 844), and a phone held sideways. Keep the
    // working hand and face on opposite sides of the same sightline.
    home: [-0.95, 1.5, -1.84, -1.62, 1.31, -0.29, 42, 58, 43],
    grain: [3.05, 1.58, 0.16, 3.94, 1.412, 2.08, 31, 67, 37],
    blend: [1.79, 1.56, 0.89, 2.67, 1.38, 2.56, 37, 84, 44],
    press: [0.55, 1.58, 1.92, 0, 1.44, 0, 9, 13, 9],
    heat: [2.99, 1.56, -3.71, 1.04, 1.425, -4.37, 30, 53, 34],
    stir: [1.82, 1.768, -0.43, 0, 1.347, 0, 12.2, 19.8, 14],
    collection: [1.735, 1.38, -0.79, ...sampleTap, 13, 19, 15],
    witness: [3.91, 1.54, -3.75, 4.69, 1.39, -2.56, 41, 56, 43],
    assay: [3.38, 1.6, -3.94, 4.98, 1.42, -2.71, 32, 69, 37],
};
// Answer a direct question at the operator's eye level. At the wet
// stations step around the glass instead of looking through the tank.
// These are destinations on the same collision-checked walkable floor. Stand
// about two metres back and zoom in, as a portrait photographer would: any
// closer and the lens enlarges the nose and shrinks the ears.
const conversations = {
    grain: [3.635, 1.689, 0.025, 4.35, 1.59, 2.04, 18.6, 26.5, 20.1],
    blend: [1.936, 1.603, 0.145, 2.82, 1.477, 2.03, 18.6, 26.5, 20.1],
    press: [-1.52, 1.705, 2.01, -1.83, 1.631, 0.82, 31],
    heat: [1.825, 1.621, -2.198, 1.065, 1.523, -4.155, 18.6, 26.5, 20.1],
    stir: [-1.472, 1.605, -2.755, -1.82, 1.481, -0.71, 18.8, 26, 20.2],
    assay: [4.67, 1.659, -4.208, 4.9, 1.59, -2.25, 19.7, 27.7, 21.2],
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

// A single motivated move at each dry bench. Time is the machine's
// phase, so pausing the batch holds the shot and late arrivals see the
// same action. The eye positions stay on the same side of the bench.
// The scale fills, powder reaches the rotating cell, Theo closes the
// switch, then Ava draws the shot. The wet end has its own tracking rig.
const details = {
    grain: {
        phase: [0.24, 0.57, 0.71, 0.99],
        view: [3.05, 1.47, 0.16, 3.75, 1.215, 2.87, 12, 21, 13],
    },
    blend: {
        phase: [0.31, 0.62, 0.78, 1],
        view: [1.79, 1.54, 0.89, 2.23, 1.469, 2.716, 14, 23, 15],
    },
    press: {
        phase: [0, 0.21, 0.3, 0.56],
        view: [0.55, 1.59, 1.92, -1.42, 1.4, 0.62, 35, 61, 40],
    },
    heat: {
        phase: [0.21, 0.56, 0.75, 1],
        view: [2.99, 1.49, -3.71, 0, 1.35, -4.89, 13, 21, 16],
    },
};

function frame(id, speaking = false, detail) {
    const [x, y, z, tx, ty, tz, fov, tall = fov + 10, short = fov + 2] = speaking
        ? conversations[id]
        : (detail ?? destinations[id ?? 'home']);
    const range = hypot(x - tx, z - tz);
    return {
        x,
        y,
        z,
        fov,
        tall,
        short,
        home: id ? 0 : 1,
        drop: !speaking && id === 'stir' ? 1 : 0,
        yaw: atan2(x - tx, z - tz),
        pitch: atan2(y - ty, range),
        focus: hypot(range, y - ty),
        offset: id && id !== 'collection' ? 1 : 0,
        portrait: speaking ? 1 : 0,
    };
}

export function navigatorFor(team, footstep, samplePosition) {
    let pose = frame(null),
        openingTurn = 0,
        openingTilt = 0,
        ride;
    let shot;
    const drop = frame('stir');
    const surface = frame('stir');
    const reach = hypot(surface.x, surface.z);
    // Rise a little on the way in, to see the block break the surface.
    surface.y += 0.2;
    surface.pitch = atan2(surface.y - cell.surface + 0.008, reach);
    surface.focus = hypot(reach, surface.y - cell.surface);
    surface.fov = 4.5;
    surface.tall = 7.8;
    surface.short = 5.3;
    surface.drop = 0;
    let atGlass = false;
    const scanner = frame('assay'),
        witness = frame('witness');
    let escort = 0,
        atScanner = false,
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
    function go(id, instant, speaking = false, { followVial = false } = {}) {
        const end = frame(id, speaking);
        const detail = !speaking && details[id];
        shot = detail && {
            id,
            phase: detail.phase,
            last: 0,
            wide: { ...end },
            close: frame(id, false, detail.view),
        };
        atGlass = id === 'stir' && !speaking;
        atScanner = id === 'assay' && !speaking;
        escort = 0;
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
        // Open out over the sampling line, then travel at the courier's
        // pace. Ordinary station changes and questions keep their timing.
        const collect = id === 'collection';
        ride = {
            start,
            end,
            length,
            lengths,
            points,
            duration: collect ? 2.12 : followVial ? 2.92 : duration,
            time: 0,
            collect,
            followVial,
        };
        amplitude = 0;
    }
    function steer(yaw, pitch) {
        ride = null;
        shot = null;
        escort = 0;
        // Adopt the framed bearing on the first swipe, so taking the wheel
        // never pans the scene away from the subject the visitor chose.
        // Instant navigation and a movement key can share a paint.
        // Use this pose's framing weight even if the last paint was home.
        pose.yaw += yaw + openingTurn * pose.home;
        pose.pitch += openingTilt * pose.home;
        pose.home = 0;
        openingTurn = 0;
        pose.pitch = clamp(pose.pitch + pitch, -1.1, 1.21);
    }
    function followWork(state, reduced) {
        const [enter, hold, leave, exit] = shot.phase;
        const live = !reduced && state?.active === shot.id && state.station === shot.id;
        const phase = live ? (state.phase ?? 0) : 0;
        const t = ramp(phase, enter, hold) * (1 - ramp(phase, leave, exit));
        if (shot.last === t) return;
        shot.last = t;
        const { wide, close } = shot;
        const target = ride ? ride.end : pose;
        // Lead the zoom with the pan. At the press, reverse that order:
        // open the lens before looking across the island at Theo.
        const opening = shot.id === 'press';
        const pan = opening ? t * t : t * (2 - t);
        const zoom = opening ? t + 0.44 * t * (1 - t) : t;
        target.yaw = wide.yaw + delta(wide.yaw, close.yaw) * pan;
        for (const key of ['y', 'pitch', 'focus']) target[key] = lerp(wide[key], close[key], pan);
        target.offset = opening ? 1 - pan * 0.5 : 1;
        for (const key of ['fov', 'tall', 'short'])
            target[key] = wide[key] * (close[key] / wide[key]) ** zoom;
    }
    function move(dt, side, forward, turn, free, reduced, inspection = 0, state) {
        const wet = state?.wet || 0;
        if (shot && !free) followWork(state, reduced);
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
            for (const key of [
                'y',
                'pitch',
                'fov',
                'tall',
                'short',
                'focus',
                'offset',
                'portrait',
                'home',
                'drop',
            ])
                pose[key] = lerp(r.start[key], r.end[key], t);
            // Ease the lens wide in transit to retain peripheral landmarks.
            const travel = sin(t * Math.PI) * (r.collect ? 0.75 : min(1, r.length * 0.48));
            pose.fov += max(0, 60 - pose.fov) * travel;
            pose.short += max(0, 57 - pose.short) * travel;
            pose.tall += max(0, 75 - pose.tall) * travel;
            // Open to the fixed reader and the courier together on approach.
            if (r.followVial) escort = min(ramp(progress, 0, 0.055), 0.37 + (1 - progress) * 2.5);
            if (progress === 1) {
                pose = r.end;
                ride = null;
            }
        } else if (atGlass && !free && !reduced && (wet || weight)) {
            // Hold through impact, then push in at once so the block fills
            // the shot while it breaks up. Pull back in time to reveal the
            // sampling line before the witness vial leaves.
            // A late visitor eases in from the normal station composition.
            const target = ramp(wet, 0.24, 2.8) * (1 - ramp(wet, 10.75, 13.8));
            weight = clamp(target, weight - dt * 0.66, weight + dt * 0.66);
            for (const key of ['y', 'pitch', 'focus', 'fov', 'tall', 'short', 'drop'])
                pose[key] = lerp(drop[key], surface[key], weight);
        } else if (atScanner && !free && !reduced && (inspection || weight || escort)) {
            // Let both samples stay in view until the cell is full. Then
            // follow the lift. Walking or looking takes over immediately.
            const reveal = state?.active === 'assay' ? ramp(state.phase, reader.full, 0.87) : 1;
            weight = lerp(weight, inspection * reveal, 1 - Math.exp(-5 * dt));
            if (weight < 0.001 && !inspection) weight = 0;
            for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'focus', 'fov', 'tall', 'short'])
                pose[key] = lerp(scanner[key], witness[key], weight);
            pose.offset = scanner.offset;
            escort = max(0, escort - dt * 0.95);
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
            pose.short = lerp(pose.short, 59, settle);
            pose.tall = lerp(pose.tall, 76, settle);
            pose.home = lerp(pose.home, 0, settle);
            pose.drop = lerp(pose.drop, 0, settle);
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
        if (escort && !free && !reduced && samplePosition) {
            // Track the real vial, including the turn of its offset spindle.
            // Finish the pan first. Keep the sightline low until the
            // courier's mast has lifted the bottle clear of the controls.
            const dx = pose.x - samplePosition.x;
            const dz = pose.z - samplePosition.z;
            const dy = pose.y - samplePosition.y;
            const k = ramp(escort, 0.37, 1);
            pose.yaw += k * delta(pose.yaw, atan2(dx, dz));
            pose.pitch = lerp(pose.pitch, atan2(dy, hypot(dx, dz)), ramp(escort, 0, 1));
            pose.focus = lerp(pose.focus, hypot(dx, dy, dz), k);
            pose.offset *= 1 - k;
        }
        return pose;
    }
    function project(camera, width, height) {
        const p = pose;
        camera.position.set(p.x, p.y + 0.014 * amplitude * sin(2 * stride), p.z);
        const aspect = width / height;
        const portrait = 1 - ramp(aspect, 0.58, 1.26);
        const sideways = (1 - portrait) * (1 - ramp(height, 420, 620));
        // Preserve hand-to-instrument separation across tall aspect ratios.
        // Convert the reference gate through the horizontal angle of view.
        // On tablets, keep enough vertical space for heads and the worktop.
        const radians = Math.PI / 360;
        const gate = 390 / 844 / clamp(aspect, 0.39, 0.68);
        const tall = min(84, Math.atan(Math.tan(p.tall * radians) * gate) / radians);
        camera.fov = lerp(p.fov, max(p.fov, tall), portrait) + sideways * (p.short - p.fov);
        // Hold Mira and her tablet in frame as the opening narrows.
        openingTurn = -0.205 * portrait;
        openingTilt = 0.064 * portrait;
        camera.rotation.set(
            -p.pitch - openingTilt * p.home,
            p.yaw + openingTurn * p.home,
            0,
            'YXZ'
        );
        const x = 0.11 * (1 - portrait - sideways) * p.offset;
        const y =
            (0.05 - 0.025 * sideways + portrait * (0.07 * p.drop + 0.01 * p.portrait)) * p.offset;
        camera.setViewOffset(width, height, -x * width, y * height, width, height);
        camera.updateMatrixWorld();
    }
    return { go, steer, move, project, moving: () => !!ride };
}
