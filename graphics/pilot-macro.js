// Local instrument cameras use one fixed optical frame, 660 × 400 units.
// Jobs supply absolute progress so visitors can change stations mid-transfer.
import { movement } from './pilot-cycle.js';
import { cell, scale, specimenHeight } from './pilot-scale.js';
import { contact, release } from './pilot-run.js';
import { loadTank } from './bench-physics.js';
import { createFluid } from './bench-fluid.js';
import { lamps, timer } from './pilot-timer.js';

const { min, max, cos, sin, sqrt, PI } = Math;
const tau = PI * 2;
const clamp = n => max(0, min(1, n));
const noise = n => (((sin(923.47 * n) * 1576.7) % 1) + 1) % 1;
function ramp(n, lo, hi) {
    const v = clamp((n - lo) / (hi - lo));
    return v * v * (3 - 2 * v);
}
function picture(path) {
    const image = new Image();
    image.decoding = 'async';
    image.src = path;
    return image;
}
function layer(w, h) {
    const surface = document.createElement('canvas');
    surface.width = w;
    surface.height = h;
    return surface.getContext('2d');
}
function gradient(path, colours) {
    colours.forEach((colour, i) => path.addColorStop(i / (colours.length - 1), colour));
    return path;
}
function stripe(ctx, x, w, ...colours) {
    return gradient(ctx.createLinearGradient(x, 0, x + w, 0), colours);
}
function oval(ctx, x, y, rx, ry, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, tau);
    ctx.fill();
}
function rect(ctx, x, y, w, h, fill, radius = 0) {
    ctx.fillStyle = fill;
    if (!radius) return ctx.fillRect(x, y, w, h);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
}
function glow(ctx, x, y, radius, colour) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, colour);
    g.addColorStop(1, colour.slice(0, 7) + '00');
    rect(ctx, x - radius, y - radius, 2 * radius, 2 * radius, g);
}

// Stamp stainless steel highlights, window reflections and machining marks
// once. The same finish is shared by the feeder, compression ram and brewer.
function workshop() {
    const steel = layer(600, 450);
    rect(
        steel,
        0,
        0,
        600,
        450,
        stripe(
            steel,
            0,
            600,
            '#251c1a',
            '#ffd7ae',
            '#ffffed',
            '#d4a577',
            '#59453a',
            '#68594f',
            '#45372f',
            '#2c211e',
            '#181517',
            '#1c1516',
            '#30201a',
            '#965444',
            '#5c3527',
            '#352824',
            '#e9baa0',
            '#36231c'
        )
    );
    const powder = layer(600, 300);
    rect(
        powder,
        0,
        0,
        600,
        300,
        stripe(powder, 0, 600, '#aa8261', '#f3d9aa', '#fffbe4', '#ffe5c1', '#baa080', '#6e5036')
    );
    for (let i = 0; i < 2600; i++) {
        const light = i % 2 ? '#f3e5ca0b' : '#06050c14';
        rect(steel, noise(i) * 600, noise(i + 1) * 450, 320 * noise(i + 2), 1, light);
        rect(powder, noise(i) * 600, noise(i + 1) * 300, 2, 1, i % 2 ? '#ffffff8a' : '#3018003a');
    }
    const mist = layer(64, 64);
    glow(mist, 32, 32, 32, '#fff7d59c');
    const room = layer(660, 400);
    rect(room, 0, 0, 660, 400, '#211610');
    glow(room, 90, 174, 248, '#b67337dc');
    const photo = picture('/assets/lab/bench/room-small.avif');
    photo.onload = () => {
        room.filter = 'blur(9px)';
        room.drawImage(photo, -310, -170, 1120, 630);
        room.filter = 'none';
        rect(room, 0, 0, 660, 400, '#160f0c78');
    };
    return { steel: steel.canvas, powder: powder.canvas, mist: mist.canvas, room: room.canvas };
}
function cylinder(ctx, lens, x, y, w, h) {
    ctx.drawImage(lens.steel, x - w / 2, y, w, h);
    rect(ctx, x - w / 2, y, w, 2, '#ffe4be7a');
    rect(ctx, x - w / 2, y + h - 3, w, 3, '#0c0707c0');
    rect(ctx, x - w / 2, y + h - 5, w, 1, '#fff9dc80');
}
function collar(ctx, x, y, w) {
    rect(
        ctx,
        x - w / 2,
        y,
        w,
        8,
        stripe(
            ctx,
            x - w / 2,
            w,
            '#8e190c',
            '#ff9062',
            '#ff330c',
            '#7a1004',
            '#2f0803',
            '#ff4f17',
            '#6e1809'
        )
    );
    rect(ctx, x - w / 2, y, w, 1, '#ffb2739a');
}
function support(ctx, lens) {
    for (const x of [-238, 238]) {
        cylinder(ctx, lens, x, -10, 46, 408);
        cylinder(ctx, lens, x, 292, 66, 108);
        cylinder(ctx, lens, x, 46, 62, 44);
        collar(ctx, x, 67, 62);
    }
    cylinder(ctx, lens, 0, 362, 640, 65);
    rect(ctx, -334, 348, 668, 26, '#362922', 5);
    rect(ctx, -334, 351, 668, 2, '#ffcf8675');
}
function grain(ctx, lens, p, state, t) {
    const size = state.settings.grain / 160;
    const valve = ramp(p, 0.22, 0.26) * (1 - ramp(p, 0.77, 0.805));
    const { pan: fill } = movement(state);
    const gate = 2 + valve * 22;
    // As the pan fills, the angle of repose stays approximately constant.
    // A cone's height and radius grow with the cube root of its volume.
    const radius = Math.cbrt(fill);
    // The 35 mm internal diameter and 24 mm wall set the image scale.
    const pixels = 302 / 0.035;
    const lip = 302 - 0.024 * pixels;
    const apex = 299 - radius * (96 + size * 6);
    // Borosilicate weigh boat on a balance pan.
    oval(ctx, 0, 368, 284, 21, '#0c0907b0');
    cylinder(ctx, lens, 0, 335, 425, 43);
    oval(ctx, 0, 335, 212, 26, '#d09b6e');
    oval(ctx, 0, 333, 211, 25, '#53423a');
    oval(ctx, 0, 330, 199, 22, '#170e08');
    oval(ctx, 0, 324, 163, 17, '#fbba72a0');
    rect(
        ctx,
        -169,
        lip,
        338,
        323 - lip,
        stripe(
            ctx,
            -169,
            338,
            '#ffbe807a',
            '#f7d89824',
            '#130b086d',
            '#12100ed2',
            '#bca28037',
            '#ab805b6d'
        ),
        11
    );
    oval(ctx, 0, lip, 169, 26, '#ffdebb80');
    oval(ctx, 0, lip, 165, 23, '#1b130fab');
    oval(ctx, 0, 304, 161, 23, '#e2c29e99');
    oval(ctx, 0, 302, 151, 19, '#432f24ab');
    // A conical mound flattens as it meets the walls. The projected top is
    // slightly elliptical and the coarser grade shows larger surface facets.
    if (fill > 0) {
        const edge = radius * 149;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-edge, 299);
        ctx.bezierCurveTo(-edge * 0.58, apex + 25, -24, apex, 0, apex);
        ctx.bezierCurveTo(24, apex, edge * 0.62, apex + 25, edge, 299);
        ctx.ellipse(0, 299, edge, 16 * radius, 0, 0, PI);
        ctx.clip();
        ctx.drawImage(lens.powder, -edge, apex, edge * 2, 320 - apex);
        const shade = ctx.createLinearGradient(0, apex, 0, 319);
        rect(
            ctx,
            -edge,
            apex,
            edge * 2,
            320 - apex,
            gradient(shade, ['#feedd260', '#d6b69200', '#65401a83'])
        );
        ctx.restore();
        for (let i = 0; i < 220; i++) {
            const u = noise(i);
            const r = sqrt(u) * edge;
            const a = noise(i + 1) * tau;
            const y = apex + (299 - apex) * u + sin(a) * r * 0.092;
            const s = (0.3 + 1.5 * size) * noise(i + 3);
            rect(ctx, cos(a) * r * 0.9, y, s, s, i % 3 ? '#fffbea9a' : '#503d2a76');
        }
    }
    if (p > 0.245 && p < 0.85) {
        for (let i = 0; i < 125; i++) {
            const age = (noise(i) * 0.06 + 4 * p) % 0.06;
            const y = (0.27 * age + 0.5 * scale.gravity * age * age) * pixels;
            if (53 + y > apex + 4) continue;
            const x = (noise(i + 2) - 0.5) * (gate * 1.8 + age * 580);
            const s = (0.6 + size * 2) * (0.5 + noise(i + 1));
            const active = p - age / 4;
            if (active < 0.245 || active > 0.8) continue;
            rect(ctx, x, 53 + y, s, s * (1 + 9 * age), i % 3 ? '#ffffeca9' : '#eecc9dc5');
        }
    }
    // Front refraction and etched graduations.
    for (const x of [-168, -161, -141, 136, 161, 167])
        rect(ctx, x, lip, x === -141 ? 9 : 2, 315 - lip, x === -141 ? '#ffe4c43e' : '#ffe4b9af');
    for (let i = 0; i < 21; i++)
        rect(ctx, 112, 298 - i * pixels * 0.001, i % 5 ? 10 : 23, 1.5, '#fffad5b9');
    oval(ctx, 0, lip, 169, 25, '#ffdbba14');
    ctx.beginPath();
    ctx.ellipse(0, lip, 169, 25, 0, 0, PI);
    ctx.strokeStyle = '#ffe1bd';
    ctx.lineWidth = 3;
    ctx.stroke();
    cylinder(ctx, lens, 0, -10, 130, 47);
    cylinder(ctx, lens, 0, 36, 72, 17);
    collar(ctx, 0, 18, 130);
    oval(ctx, 0, 53, 36, 6, '#986851');
    oval(ctx, 0, 53, gate, 5, '#120b08');
    glow(ctx, -88 + 5 * sin(t), 230, 170, '#f4b96f1a');
}

function blend(ctx, lens, p, state, t) {
    const { angle, speed: turn, spin, drum } = movement(state);
    const mixed = ramp(spin * state.settings.blend, 0, 70);
    // A glass-fronted rotating drum. Grains ride the lifters up the
    // advancing wall, then cascade under gravity at the free surface.
    ctx.save();
    ctx.translate(0, 200);
    ctx.scale(0.824, 0.824);
    const rim = ctx.createConicGradient(-0.52, 0, 0);
    gradient(rim, [
        '#e0b287',
        '#4b392d',
        '#ffcb8a',
        '#291a18',
        '#96785e',
        '#2e211c',
        '#fdcd97',
        '#413129',
        '#fbe2bd',
        '#947865',
        '#372b23',
        '#e0b287',
    ]);
    for (const [r, shade] of [
        [231, '#120e0f'],
        [228, rim],
        [211, '#130e0c'],
        [206, rim],
        [196, '#201612'],
        [190, '#0c0a08'],
        [186, '#a97646'],
        [185, '#231814'],
    ])
        oval(ctx, 0, 0, r, r, shade);
    for (let i = 0; i < 16; i++) {
        const x = 220 * cos((i * tau) / 16),
            y = 220 * sin((i * tau) / 16);
        oval(ctx, x, y, 5, 5, '#1b1511');
        oval(ctx, x + 1, y + 1, 3, 3, '#9e7856');
    }
    ctx.beginPath();
    ctx.arc(0, 0, 185, 0, tau);
    ctx.clip();
    glow(ctx, -67, -49, 208, '#fa9c422c');
    for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(-angle - PI / 2 + (i * tau) / 4);
        rect(ctx, -9, -174, 18, 170, '#0a0908', 4);
        cylinder(ctx, lens, 0, -172, 15, 160);
        if (!i) rect(ctx, -7, -171, 14, 159, '#f44117bc', 3);
        ctx.restore();
    }
    if (drum > 0) {
        const level = 185 - 151 * drum;
        const yAt = x =>
            level -
            x * (0.42 * turn) +
            turn * (7 * sin(x * 0.04 + angle * 2) + 8 * cos(angle * 0.9 + x * 0.02));
        ctx.save();
        ctx.beginPath();
        for (let x = -191; x <= 191; x += 3) ctx.lineTo(x, yAt(x));
        ctx.lineTo(191, 190);
        ctx.lineTo(-191, 190);
        ctx.clip();
        ctx.drawImage(lens.powder, -194, -100, 388, 310);
        rect(
            ctx,
            -190,
            -110,
            380,
            330,
            gradient(ctx.createLinearGradient(0, -45, 0, 180), [
                '#fffadb48',
                '#caa47c42',
                '#372214e8',
            ])
        );
        ctx.globalAlpha = 0.67 * (1 - mixed);
        glow(ctx, -100 + 130 * sin(angle), 74, 92, '#784129df');
        glow(ctx, 70 + 70 * cos(angle), 72, 86, '#fffdf3db');
        ctx.restore();
        for (let i = 0; i < 420 * drum; i++) {
            const r = noise(i);
            const u = (noise(i + 2) + angle * 0.17) % 1;
            const x = 175 - 350 * u;
            const z = noise(i + 3);
            const y = yAt(x) + 8 + z * (r * 52 - 9) - sin(u * PI) * turn * 65 * noise(i + 6) ** 8;
            const s = 0.6 + 2.2 * r;
            rect(ctx, x, y, s, s, i % 4 ? '#fffdfa99' : '#70452082');
        }
    }
    // A stream enters at twelve o'clock after crossing the feed line.
    if (p > 0.425 && p < 0.579) {
        for (let i = 0; i < 170; i++) {
            const age = (noise(i) + 20 * p) % 1;
            const start = p - age * 0.042;
            if (start < 0.425 || start > 0.536) continue;
            const x = (noise(i + 79) - 0.5) * (17 + 42 * age);
            rect(
                ctx,
                x,
                -185 + age * age * (370 - 151 * drum),
                1 + noise(i + 23),
                2 + 4 * age,
                '#fff4cfd9'
            );
        }
    }
    oval(ctx, 0, 0, 29, 29, rim);
    oval(ctx, 0, 0, 19, 19, '#160d0a');
    oval(ctx, -3, -4, 13, 12, '#423127');
    glow(ctx, 0, 90, 200, '#ffcf6318');
    ctx.rotate(-0.43);
    rect(ctx, -102 + sin(t * 0.56), -220, 19, 440, '#ffe8c421');
    rect(ctx, -80 + sin(t * 0.56), -220, 4, 440, '#ffe8c44e');
    ctx.restore();
}

// A Cycles orthographic view of the same bevelled model used in the room.
// The transparent 528 × 300 frame includes a 24 px gutter at either end.
// Keeping that inset separate from the sample width preserves magnification.
function compact(ctx, lens, x, y, width) {
    if (lens.profile.naturalWidth) {
        ctx.drawImage(
            lens.profile,
            x - width * 0.55,
            y - width * 0.3125,
            width * 1.1,
            width * 0.625
        );
    } else {
        const height = (width * scale.thickness) / scale.width;
        rect(ctx, x - width / 2, y - height / 2, width, height, '#e8d5b8', width * 0.1);
    }
}

function press(ctx, lens, p, state) {
    const { die, squeeze, pressure, closed } = movement(state);
    const pixels = 182 / scale.width;
    const loose = pixels * cell.loose;
    const stroke = loose - pixels * scale.thickness;
    const plunge = 91 + (305 - loose - 91) * closed + stroke * pressure;
    const fill = 305 - die * (loose - stroke * squeeze);
    support(ctx, lens);
    cylinder(ctx, lens, 0, 304, 362, 52);
    oval(ctx, 0, 306, 181, 22, '#d8b595');
    oval(ctx, 0, 306, 176, 19, '#534238');
    oval(ctx, 0, 305, 132, 16, '#140c08');
    // The split seat holds the compact in place while the punch retracts.
    // Looking back from mixing shows the empty bore left by its fall.
    const released = state.completed > 4 || (state.active === 'stir' && state.elapsed >= release);
    if (p > 0.174 && p < 0.37) {
        for (let i = 0; i < 180; i++) {
            const age = (noise(i) + p * 24) % 1;
            const birth = p - age * 0.04;
            if (birth < 0.174 || birth > 0.33) continue;
            const x = (noise(i + 23) - 0.5) * (25 + age * 105);
            rect(ctx, x, 91 + age * age * (fill - 91), 1 + noise(i + 43), 2 + age * 3, '#fff4c9bf');
        }
    }
    if (die > 0 && !released) {
        oval(ctx, 0, 305, 101, 15, '#140905e0');
        if (squeeze < 1) {
            ctx.drawImage(lens.powder, -91, fill, 182, 305 - fill);
            oval(ctx, 0, fill, 91, 7, '#f6e6c7');
        }
        if (squeeze) {
            ctx.save();
            ctx.globalAlpha = squeeze;
            compact(ctx, lens, 0, (fill + 305) / 2, 182);
            ctx.restore();
        }
    }
    const open = 46 * (1 - ramp(p, 0.015, 0.11) + ramp(p, 0.82, 0.96));
    for (const sign of [-1, 1]) {
        cylinder(ctx, lens, sign * (110 + open), 175, 38, 135);
        rect(ctx, sign * (91 + open) - 2, 175, 4, 133, '#debb8acc');
    }
    for (let i = 0; i < 14; i++)
        rect(ctx, 94 + open, 305 - i * pixels * 0.001, i % 5 ? 6 : 16, 1, '#110805');
    const shade = ctx.createLinearGradient(0, plunge, 0, plunge + 40);
    if (die && !released && plunge + 40 > fill)
        rect(ctx, -91, max(fill, plunge), 182, 39, gradient(shade, ['#180c08c2', '#180c0800']));
    cylinder(ctx, lens, 0, -150, 169, plunge + 80);
    cylinder(ctx, lens, 0, plunge - 83, 312, 33);
    cylinder(ctx, lens, 0, plunge - 50, 178, 52);
    collar(ctx, 0, plunge - 76, 312);
    for (let i = 0; i < 5; i++) rect(ctx, -89, plunge - 29 + i * 5, 178, 1, '#22171483');
    glow(ctx, -87, plunge - 80, 34, '#ffe3b439');
}

// Draw the glass with the original lip and heel fixed. The two straight
// segments around the meniscus trade height as espresso enters the vessel.
function glass(ctx, image, rise, fill) {
    if (!image.naturalWidth) {
        const top = unit * (cell.surface - cell.rim);
        const bottom = unit * scale.depth;
        rect(
            ctx,
            -0.48,
            top,
            0.96,
            bottom - top + 0.032,
            stripe(
                ctx,
                -0.48,
                0.96,
                '#fff4be88',
                '#fff4be22',
                '#fff4be44',
                '#fff4be18',
                '#fff4be88'
            ),
            0.035
        );
        oval(ctx, 0, top, 0.48, 0.062, '#fff9d877');
        if (fill) rect(ctx, -0.454, rise, 0.908, bottom - rise, '#351704');
        return;
    }
    const k = image.naturalWidth / 1254;
    // Artwork anchors at rows 367 (250 mL line) and 1030 (heel).
    const s = (unit * scale.depth) / 663;
    const band = (from, to, y, h) =>
        ctx.drawImage(
            image,
            0,
            k * from,
            image.naturalWidth,
            k * (to - from),
            -612 / 894,
            s * y,
            1254 / 894,
            s * h
        );
    const shift = rise / s;
    const lip = ((cell.rim - cell.surface) * unit) / s;
    const neck = (lip - 145) / 99;
    band(0, 222, -145 - 222 * neck, 222 * neck);
    const wet = ramp(fill, 0, 0.035);
    // The heel is below the first meniscus. Extend the empty wall to
    // that heel while the initial film of espresso forms over the bottom.
    band(222, 264, -145, 42 + shift + (1 - wet) * 129);
    if (fill < 1) {
        // Carry the etched graduation marks across the exposed glass as
        // the coffee climbs the wall. Keep the lamp reflections stationary.
        ctx.save();
        ctx.globalAlpha = 1 - fill;
        oval(ctx, 0, scale.depth * unit, 0.484, 0.066, '#fef7e087');
        oval(ctx, 0, scale.depth * unit, 0.474, 0.059, '#23150ecf');
        oval(ctx, 0, scale.depth * unit, 0.463, 0.054, '#ffdbaf50');
        oval(ctx, 0, scale.depth * unit, 0.456, 0.05, '#38281c61');
        for (let i = 0; i <= 20; i++)
            rect(ctx, 0.33, 0.069 + i * 0.027, i % 5 ? 0.017 : 0.036, 0.0024, '#ffeed8cc');
        ctx.restore();
    }
    if (fill > 0) {
        ctx.save();
        ctx.globalAlpha = wet;
        band(1030, 1254, 663, 224);
        // Crop the wet sidewall instead of squeezing the graduations
        // into the remaining depth when only part of the cup is full.
        if (shift < 610) band(420 + shift, 1030, 53 + shift, 610 - shift);
        // The camera plate includes "250 mL" at the right of the foam.
        // Keep that corner on the wall as the moving centre passes it.
        ctx.beginPath();
        ctx.rect(-0.7, -1, 1.4, 1 + s * (53 + shift));
        ctx.rect(-0.7, s * (53 + shift), 1.02, 0.05);
        ctx.clip();
        band(264, 460, -103 + shift, 196);
        ctx.restore();
    }
}

// The glass texture's 894-unit frame includes the walls. The liquid
// occupies 90.8% of it. Everything else is projected from metres, including
// the flight distance, the split gate and the interval between rail marks.
const unit = 0.908 / scale.diameter;
function releaseRig(ctx, lens, elapsed) {
    const mm = unit / 1000;
    const seat = -scale.clearance * unit;
    const open = ramp(elapsed, (release * 0.31) / 0.354, release);
    ctx.save();
    ctx.scale(mm, mm);
    const y = seat / mm;
    cylinder(ctx, lens, 0, 78, 420, 40);
    oval(ctx, 0, 78, 210, 10, '#b59a79');
    oval(ctx, 0, 78, 207, 9, '#524137');
    for (const side of [-1, 1]) {
        const rail = side * 151;
        cylinder(ctx, lens, rail, -230, 19, 310);
        cylinder(ctx, lens, rail, y - 39, 33, 22);
        collar(ctx, rail, y - 33, 33);
        cylinder(ctx, lens, rail, 56, 33, 23);
        for (let i = 0; i <= 31; i++)
            rect(ctx, rail - 6, -5 * i, i % 2 ? 4 : 10, 0.52, '#130a05cc');
        const jaw = side * (scale.width * 500 + 14 * open);
        const lip = jaw - side * 8;
        cylinder(ctx, lens, side * (48 + 14 * open), -260, 19, 261 + y);
        rect(ctx, lip, y, side * 54, 5, '#816d5f');
        rect(ctx, lip, y, side * 54, 0.8, '#f9e5b7');
        cylinder(ctx, lens, jaw + side * 6, y - 14, 12, 15);
    }
    cylinder(ctx, lens, 0, 55, 183, 23);
    oval(ctx, 0, 55, 91.5, 12, '#ccb599');
    oval(ctx, 0, 55, 85, 10, '#fff8e5');
    oval(ctx, 0, 55, 49, 8, '#663c2ec2');
    ctx.restore();
}

// The same sixty lamps as the room, set in the plate under the glass. Draw
// the far half behind the glass and the near half in front of it.
function countdown(ctx, state, near) {
    const { lit, tone } = timer(state);
    const tint = { run: '#ff6a30', met: '#fff0cf', late: '#d3200c' }[tone];
    const y = scale.depth * unit + 0.024;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < lamps; i++) {
        const angle = ((i + 0.5) / lamps) * tau - PI / 2;
        const c = cos(angle),
            s = sin(angle);
        if (s >= 0 !== near) continue;
        const long = i % 10 ? 1.05 : 1.075;
        ctx.beginPath();
        ctx.moveTo(c * 0.625, y + s * 0.125);
        ctx.lineTo(c * 0.625 * long, y + s * 0.125 * long);
        const on = i < lit;
        if (on) {
            ctx.strokeStyle = tint + '38';
            ctx.lineWidth = 0.036;
            ctx.stroke();
        }
        ctx.strokeStyle = on ? tint : '#6b4231';
        ctx.lineWidth = 0.011;
        ctx.stroke();
    }
    ctx.restore();
}

function coffee(ctx, lens, p, state, t) {
    if (!lens.fluid) {
        lens.fluid = createFluid();
        const width = navigator.connection?.saveData ? 0 : ctx.canvas.width;
        const suffix = width > 1800 ? '' : width > 1070 ? '-medium' : '-small';
        lens.glass = picture('/assets/lab/bench/glass' + suffix + '.webp');
        loadTank()
            .then(tank => {
                lens.tank = tank;
            })
            .catch(() => {
                // The waterline has analytic ripples if the wave solver is unavailable.
            });
    }
    const heat = state.station === 'heat';
    const { fill, pour: brew, draws, turn } = movement(state);
    const { elapsed, wet, sample: liquid } = state;
    const speed = state.settings.stir;
    const stir = speed > 0 ? ramp(wet, 0, 0.7) * (1 - ramp(wet, 13.5, 15)) : 0;
    const impact = elapsed - contact;
    const flight = clamp(state.fall);
    const size = Math.cbrt(liquid.solid);
    const rise = unit * (scale.depth * (1 - fill) + draws * cell.drawdown);
    // Follow the same release all the way to impact. On reduced motion the
    // instrument cuts directly to the waterline after first contact.
    const close = heat || state.completed < 4 ? 1 : t ? ramp(impact, 0, 0.82) : Number(impact >= 0);
    const zoom = 128 + 193 * close;
    const base = 275 - 137 * close;
    const run = {
        stage: 'release',
        time: t,
        phase: (4.08 + impact) / 8.5,
        width: (ctx.canvas.width * zoom) / 660,
        heat: state.settings.heat / 78,
        impact,
        flight,
        inlet: brew,
        paired: true,
        rise,
        stir,
        dissolve: 1 - liquid.solid,
        batch: {
            compressionKpa: 12 + state.settings.press * 0.16,
            stirRateRpm: max(0.01, speed),
            seconds: state.result.seconds,
            grit: min(52, state.result.residue * 0.64),
        },
        cube: state.completed < 4 ? 0 : unit * scale.width * size,
        x: 0,
        spin: 0,
        speed: 0,
        twist: 0,
    };
    // Use the bench solver's wave field, not its upright sample trajectory.
    if (impact >= 0 && lens.tank) lens.tank.sample(run, { tick: state.run, duration: 8.5 });
    const current = stir * min(1, speed / 580);
    const orbit = wet * speed * 0.004;
    run.x = unit * 0.012 * current * sin(orbit);
    run.y = unit * (cell.surface - specimenHeight(flight, wet, size, current));
    run.spin = -0.038 * ramp(wet, 0, 0.15) - 0.19 * current * cos(orbit * 1.45);
    run.turn = turn;
    ctx.save();
    ctx.translate(0, base);
    ctx.scale(zoom, zoom);
    releaseRig(ctx, lens, elapsed);
    if (state.station === 'stir') countdown(ctx, state, false);
    glass(ctx, lens.glass, rise, fill);
    if (state.station === 'stir') countdown(ctx, state, true);
    ctx.translate(0, rise);
    ctx.save();
    ctx.scale(0.454, 0.218);
    if (fill || brew) lens.fluid.draw(ctx, run);
    ctx.restore();
    if (run.cube > 0.002 && lens.profile) {
        ctx.save();
        if (impact >= 0) {
            ctx.beginPath();
            ctx.rect(-0.5, -1, 1, 1.011);
            ctx.clip();
            ctx.globalAlpha = 1 - 0.32 * ramp(wet, 0, 2.5);
        }
        ctx.translate(run.x, run.y);
        ctx.rotate(run.spin);
        compact(ctx, lens, 0, 0, run.cube);
        ctx.restore();
    }
    ctx.save();
    ctx.scale(0.454, 0.218);
    if (fill || brew) lens.fluid.drawFront(ctx);
    ctx.restore();
    ctx.restore();
    if (heat || brew) {
        for (const side of [-1, 1]) {
            const x = side * 0.281 * zoom;
            const tip = base - 0.365 * zoom;
            cylinder(ctx, lens, x, -64, 48, tip + 50);
            cylinder(ctx, lens, x, tip - 20, 27, 22);
        }
        // Probe tip follows the fill, clearing the wall and both feed tubes.
        ctx.save();
        ctx.translate(45, -30);
        ctx.rotate(0.096);
        cylinder(ctx, lens, 0, 0, 8, base + 45 + zoom * rise);
        cylinder(ctx, lens, 0, -40, 27, 75);
        collar(ctx, 0, 16, 27);
        ctx.restore();
    }
    if (!fill) return;
    const warmth = (fill * (liquid.temperature - 35)) / 55;
    for (let i = 0; i < 54; i++) {
        const u = (noise(i) + t * 0.34) % 1;
        const r = 18 + u * 44;
        const x = zoom * ((noise(i + 1) - 0.5) * 0.68 + 0.08 * u * sin(t + i + 6 * u));
        const y = base + rise * zoom - u * 218;
        ctx.globalAlpha = 0.21 * warmth * sin(u * PI);
        ctx.drawImage(lens.mist, x - r, y - r * 1.5, r * 2, r * 3);
    }
    ctx.globalAlpha = 1;
}

// The microscope shows a representative aliquot, not a count of molecules.
// Stable seed positions let visitors compare residue across successive runs.
function assay(ctx, lens, p, state, t) {
    const { aliquot: sample, scan, scanHeight } = movement(state);
    const amount = sample * state.result.residue;
    rect(ctx, -330, 0, 660, 400, '#0c0503');
    glow(ctx, 0, 200, 310, '#ad4e08');
    const y = 200;
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(-0.18);
    for (const h of [-148, 148]) {
        rect(ctx, -415, h - 3, 830, 6, '#eea772ae');
        rect(ctx, -415, h - 1, 830, 1, '#fff2a9');
    }
    const shade = gradient(ctx.createLinearGradient(0, -148, 0, 148), [
        '#f29a4328',
        '#ffe8cf46',
        '#e78c3920',
    ]);
    rect(ctx, -414, -146, 828, 292, shade);
    const x = -26 + 26 * ramp(p, 0, 0.23);
    ctx.translate(x, 0);
    const lensRadius = 135;
    oval(ctx, 0, 0, lensRadius + 3, lensRadius, '#2b1009');
    const amber = ctx.createRadialGradient(40, 33, 3, 0, 0, 137);
    oval(
        ctx,
        0,
        0,
        lensRadius,
        lensRadius,
        gradient(amber, ['#635448', '#443428', '#3c2a1e', '#241712', '#34201d', '#cc915f'])
    );
    if (sample > 0) {
        const aliquot = ctx.createRadialGradient(40, 33, 3, 0, 0, 137);
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 135, 0, tau);
        ctx.clip();
        ctx.beginPath();
        // Wall wetting draws the leading edge ahead on either side.
        const meniscus = -151 + 304 * sample;
        ctx.moveTo(-174, -140);
        ctx.lineTo(meniscus + 18, -140);
        ctx.quadraticCurveTo(meniscus - 26, 0, meniscus + 18, 140);
        ctx.lineTo(-174, 140);
        ctx.strokeStyle = '#fff2c290';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.clip();
        oval(
            ctx,
            0,
            0,
            135,
            135,
            gradient(aliquot, ['#ffb432', '#ec6913', '#ad4305', '#6e2107', '#391606', '#ffbe30'])
        );
        const count = min(180, Math.round(sqrt(amount) * 5));
        for (let i = 0; i < 160; i++) {
            const a = tau * noise(i) + 0.24 * sample;
            const r = sqrt(noise(i + 181)) * 126;
            const cx = r * cos(a) + sin(t + i) * 0.7,
                cy = r * sin(a);
            const s = 1 + noise(i + 71) ** 5 * 4;
            oval(ctx, cx, cy, s, s, '#2a0e035b');
            oval(ctx, cx, cy - 1, s * 0.64, s * 0.64, '#ffdb303b');
        }
        for (let i = 0; i < count; i++) {
            const a = tau * noise(i + 13) + 0.24 * sample;
            const r = sqrt(noise(i + 216)) * 111;
            const s = (1 + state.settings.grain * 0.026) * (0.6 + noise(i + 163) * 2);
            ctx.save();
            ctx.translate(r * cos(a) + 0.5 * sin(a + t), r * sin(a) + 0.5 * cos(i + 2 * t));
            ctx.rotate(a + sin(i));
            for (let j = 0; j < 5; j++) {
                ctx.rotate(i + j);
                rect(ctx, -s, -0.46 * s, s * 2, s * 0.87, '#50230380', s * 0.23);
                rect(
                    ctx,
                    -s,
                    -0.74 * s,
                    s * 1.56,
                    s * 0.76,
                    j % 2 ? '#fec778dd' : '#fff2bdea',
                    s * 0.15
                );
            }
            ctx.restore();
        }
        ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 128, PI, 1.47 * PI);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffe5b896';
    ctx.stroke();
    ctx.restore();
    if (scan > 0) {
        const x = -228 + 456 * scanHeight;
        ctx.save();
        ctx.globalAlpha = scan;
        rect(
            ctx,
            x - 50,
            0,
            100,
            400,
            stripe(ctx, x - 50, 100, '#ff270000', '#ff31046e', '#ff270000')
        );
        rect(ctx, x - 1, 0, 2, 400, '#ff9b62');
        ctx.restore();
    }
    for (const x of [-267, 267]) {
        cylinder(ctx, lens, x, -10, 54, 420);
        cylinder(ctx, lens, x, 123, 78, 136);
        collar(ctx, x, 133, 78);
    }
    rect(ctx, -234, 348, 120, 2, '#ecdfb8cc');
    for (let i = 0; i < 21; i++) rect(ctx, -234 + i * 6, 348, 1, i % 5 ? 7 : 15, '#ecdfb8cc');
}

const shots = { grain, blend, press, heat: coffee, stir: coffee, assay };
const sequence = Object.keys(shots);
const tools = new WeakMap();

export function drawMacro(canvas, state, timeSeconds) {
    const shot = shots[state.station];
    if (!shot || !canvas.width || !canvas.height) return;
    let lens = tools.get(canvas);
    if (!lens) {
        lens = workshop();
        tools.set(canvas, lens);
    }
    if (!lens.profile && ['stir', 'press', 'heat'].includes(state.station))
        lens.profile = picture('/assets/lab/bench/tablet-profile.webp');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p =
        state.active === state.station
            ? clamp(state.phase)
            : Number(sequence.indexOf(state.station) < state.completed);
    ctx.save();
    ctx.setTransform(canvas.width / 660, 0, 0, canvas.height / 400, canvas.width / 2, 0);
    ctx.drawImage(lens.room, -330, 0);
    shot(ctx, lens, p, state, timeSeconds);
    const vignette = ctx.createRadialGradient(0, 185, 73, 0, 185, 387);
    rect(ctx, -330, 0, 660, 400, gradient(vignette, ['#15080400', '#0b050419', '#090204cf']));
    ctx.restore();
}
