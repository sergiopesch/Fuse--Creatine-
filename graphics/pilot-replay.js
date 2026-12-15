// Top-down illustration of the mixing glass. The two exposures use the
// same seed and clock, even when comparing a batch with an older one.
import { scale } from './pilot-scale.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const turn = 2 * Math.PI;
const seeds = Array.from({ length: 220 }, (_, i) => {
    const random = key => (((Math.sin(163.7 * (i + key)) * 1651.4) % 1) + 1) % 1;
    return {
        angle: turn * random(10),
        radius: Math.sqrt(random(39)),
        size: random(121),
        depth: random(91),
    };
});

export function paintSample(canvas, settings, frame, time) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 180, 180);
    ctx.clearRect(-180, -180, 360, 360);
    const disc = (x, y, r, colour) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, turn);
        ctx.fillStyle = colour;
        ctx.fill();
    };
    const reflection = (radius, start, length, width, stroke) => {
        ctx.beginPath();
        ctx.arc(0, 0, radius, start, start + length);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.stroke();
    };
    const glass = ctx.createRadialGradient(-43, -51, 5, 0, 0, 158);
    ['#f09330', '#bf5816', '#80310b', '#581c04', '#2f1007', '#be6121'].forEach((v, i) =>
        glass.addColorStop(i / 5, v)
    );
    disc(0, 0, 165, '#0c0603');
    disc(0, 0, 158, glass);
    reflection(165, 0, turn, 3, '#966957');
    reflection(162, 2.8, 1.94, 5, '#ffe7cd');
    reflection(159, -0.32, 1.35, 3, '#ffb67f');
    reflection(152, 0.89, 0.65, 2, '#fff8dfb0');
    for (let i = 0; i < 60; i++) {
        const a = (i * turn) / 60;
        reflection(i % 5 ? 174 : 173, a, 0.009, i % 5 ? 4 : 10, i % 5 ? '#936755' : '#ffc098');
    }
    // Once shed, the clumps decay separately from the remaining solid.
    // Only free clumps appear in the field around the shrinking core.
    const loose = Math.max(0, 1 - frame.dispersed - frame.solid);
    const spin = reduced.matches ? 0 : time * settings.stir * 0.004;
    const side = ((316 * scale.width) / scale.diameter) * Math.cbrt(frame.solid);
    for (const { angle, radius, size, depth } of seeds) {
        const a = angle + spin * (0.3 + 0.26 * radius);
        const r = radius * 144;
        const x = r * Math.cos(a),
            y = r * Math.sin(a);
        const w = 0.5 + size ** 4 * 3.4;
        disc(x, y, w, '#4a13054f');
        disc(x - 0.6, y - 0.7, w * 0.68, '#ffde803f');
        // Uniformly thin the same set on each seek. Reported masses come
        // straight from the model, independently of this visual density.
        const amount = Math.min(1, Math.max(0, (Math.sqrt(loose) - depth) * 40));
        if (!amount) continue;
        const g = amount * (1 + size * 2.3) * Math.cbrt(settings.grain / 90);
        disc(x + 1, y + 2, g * 1.6, '#31100480');
        disc(x, y, g * 1.35, '#f4be76');
        disc(x - g * 0.65, y - g * 0.35, g, '#fff3c9');
        disc(x + g * 0.9, y - g * 0.8, g * 0.7, '#ffe3ab');
    }
    if (side > 0) {
        ctx.save();
        ctx.rotate(-0.24 + spin * 0.23);
        for (const [offset, colour] of [
            [4, '#4d1a07a1'],
            [1.8, '#c18754'],
            [0, '#fff0cf'],
        ]) {
            ctx.beginPath();
            ctx.roundRect(-side / 2, offset - side / 2, side, side, 0.13 * side);
            ctx.fillStyle = colour;
            ctx.fill();
        }
        ctx.clip();
        for (const { radius, angle, size } of seeds) {
            disc(
                side * radius * Math.cos(angle) * 0.7,
                side * radius * Math.sin(angle) * 0.7,
                size * 2,
                '#8f4e1b3f'
            );
        }
        ctx.restore();
    }
}
