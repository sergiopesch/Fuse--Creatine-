// How a person moves while talking. The head, brows, trunk and free hand all
// answer to the same stressed syllables, slightly ahead of the voice. Every
// value depends on the clock alone, so a line can be paused or sought.
const { exp, floor, max, min, sin } = Math;

function ramp(value, start, end) {
    const t = min(1, max(0, (value - start) / (end - start)));
    return t * t * (3 - 2 * t);
}

function random(seed) {
    const x = sin(seed * 127.1 + 11.7) * 43758.5453;
    return x - floor(x);
}

const bell = x => exp(-x * x);

// Hold a pose, then move to the next one. People settle between small
// adjustments. A continuous wave reads as floating.
export function shifting(time, seed, hold, travel) {
    const k = floor(time / hold);
    const onset = 1 - travel / hold - 0.3 * random(k + seed * 5.3);
    const u = ramp(time / hold - k, onset, onset + travel / hold);
    const from = 2 * random(k + seed) - 1,
        to = 2 * random(k + 1 + seed) - 1;
    return from + (to - from) * u;
}

// Which foot carries the weight, from -1 to 1. Change sides every few seconds.
export function stance(time) {
    const hold = 6.1;
    const k = floor(time / hold);
    const side = i => (i % 2 ? 1 : -1) * (0.5 + 0.5 * random(i + 3.1));
    const onset = 0.32 + 0.4 * random(k);
    return side(k) + (side(k + 1) - side(k)) * ramp(time / hold - k, onset, onset + 0.24);
}

// The stressed syllables of a recorded line: long vowels said with an open
// mouth, no closer together than a head can comfortably follow.
const cache = new WeakMap();
export function stresses(line) {
    let beats = cache.get(line);
    if (beats) return beats;
    beats = [];
    let time = 0;
    const vowels = [];
    for (const [, shape, length] of (line.phones ?? '').matchAll(/([a-z])(\d+)/g)) {
        const duration = Number(length) * 0.01;
        if ('aeur'.includes(shape)) {
            let level = 0,
                count = 0;
            for (let i = floor(time * 25); i <= (time + duration) * 25; i++, count++)
                level += parseInt(line.jaw[i] ?? '0', 16) / 15;
            vowels.push({
                at: time + 0.35 * duration,
                weight: (level / count) * min(duration, 0.2),
            });
        }
        time += duration;
    }
    vowels.sort((a, b) => b.weight - a.weight);
    for (const vowel of vowels)
        if (beats.every(beat => Math.abs(beat.at - vowel.at) > 0.34)) beats.push(vowel);
    const peak = beats[0]?.weight || 1;
    beats = beats
        .map(({ at, weight }) => ({ at, weight: weight / peak }))
        .filter(beat => beat.weight > 0.3)
        .sort((a, b) => a.at - b.at);
    // The voice stops before the recording does.
    beats.end = line.jaw.replace(/0+$/, '').length / 25;
    cache.set(line, beats);
    return beats;
}

const manner = {
    // Nodding, turning, tilting, brows, and the share of the second hand.
    theo: [0.85, 0.8, 0.7, 0.8, 0.55],
    mira: [0.95, 0.9, 1.1, 1.05, 0],
    max: [0.8, 0.65, 0.75, 0.75, 0.4],
    jules: [1.05, 1.1, 1, 0.95, 0],
    nina: [1.1, 1.15, 1.15, 1.15, 0.5],
    ava: [1, 1.05, 1.2, 1.1, 0],
};

export function createDelivery(id, index) {
    const [nodding, turning, tilting, brows, second] = manner[id] ?? [1, 1, 1, 1, 0];
    const seed = 17 * index + 2;
    const motion = {
        second,
        voice: 0,
        nod: 0,
        yaw: 0,
        roll: 0,
        brow: 0,
        raise: 0,
        stroke: 0,
    };
    // Talk between colleagues has no recording. Give it an uneven rhythm.
    const murmur = { at: 0, weight: 0 };
    return (time, actor, reply) => {
        const beats = actor?.beats;
        const now = beats ? actor.seconds : time;
        let voice = reply,
            nod = 0,
            stroke = 0,
            brow = 0,
            posture = 0,
            tilt = 0,
            size = 0;
        function follow({ at, weight }, i, next) {
            const d = now - at;
            // Lift a little, drop on the vowel, and rebound.
            const drop = bell((d - 0.03) / 0.11);
            // Only the strong ones carry the head and the hand along.
            const force = weight ** 1.7;
            nod += force * (drop - 0.42 * bell((d + 0.19) / 0.1) - 0.2 * bell((d - 0.3) / 0.14));
            stroke += force * (bell((d - 0.02) / 0.1) - 0.7 * bell((d + 0.2) / 0.12));
            brow += weight * ramp(d, -0.2, -0.02) * (1 - ramp(d, 0.12, 0.5));
            // A new stress brings a new posture, held until the next one.
            const share = ramp(d, -0.24, 0.16) * (1 - ramp(now - next, -0.24, 0.16));
            const side = i % 2 ? 1 : -1;
            posture += share * side * (0.35 + 0.65 * random(i + seed)) * weight;
            tilt += share * (2 * random(i + seed + 40) - 1);
            size += share * (0.72 + 0.28 * random(i + seed + 80));
        }
        if (beats) {
            const first = beats[0]?.at ?? 0;
            voice =
                ramp(now, first - 0.42, first) * (1 - ramp(now, beats.end - 0.1, beats.end + 0.45));
            for (let i = 0; i < beats.length; i++) follow(beats[i], i, beats[i + 1]?.at ?? 1e3);
        } else if (reply > 0) {
            const step = 0.72;
            const at = k => step * (k + 0.45 * random(k + seed));
            for (let k = floor(now / step) - 2; k <= now / step + 1; k++) {
                murmur.at = at(k);
                murmur.weight = 0.4 + 0.6 * random(k + seed + 9);
                follow(murmur, k, at(k + 1));
            }
        }
        motion.voice = voice;
        motion.nod = 0.062 * nodding * nod * voice;
        motion.yaw = 0.085 * turning * posture * voice;
        motion.roll = 0.052 * tilting * tilt * voice;
        motion.brow = brows * min(1, brow) * voice;
        motion.stroke = stroke * voice;
        motion.raise = voice * max(0, size);
        return motion;
    };
}
