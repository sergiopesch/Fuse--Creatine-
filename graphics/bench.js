// The optical bench is a layered renderer. Only the moving sample, liquid
// and tooling share a drawing surface. The browser composites the rest.
import { loadTank } from './bench-physics.js';
import { createFluid } from './bench-fluid.js';

const { sin, cos, min, max, exp, sqrt, PI } = Math;
const clamp = x => min(1, max(0, x));
function smooth(x, a = 0, b = 1) {
    const u = clamp((x - a) / (b - a));
    return u * u * (3 - 2 * u);
}
const pulse = (x, a, b, c, d) => smooth(x, a, b) * (1 - smooth(x, c, d));

function load(src, invalidate) {
    const image = new Image();
    image.decoding = 'async';
    image.onload = invalidate;
    image.src = src;
    return image;
}

// In units of a glass diameter, put the origin at the centre of the coffee.
// Before release the jaw is driven by a servo. Once let go, the sample falls
// under gravity, with time dilated at the point of contact. Below the surface
// a damped spring approximates the displacement and drag on the wet square.
function advance(run, cue, phase, reduce) {
    const {
        batch,
        trial: { stage },
        tick,
        duration,
    } = cue;
    const p = reduce
        ? {
              brief: 0.54,
              brew: 0.44,
              press: 0.61,
              release: 0.49,
              mix: 0.38,
              analyse: 0.68,
              taste: 0.5,
              decide: 0.45,
          }[stage]
        : phase;
    const brew = stage === 'brew',
        press = stage === 'press',
        release = stage === 'release',
        mix = stage === 'mix';
    const start = stage === 'brief';
    const seconds = p * duration;
    const progress = mix ? clamp(seconds / batch.seconds) : trialDone(stage) ? 1 : 0;
    const inlet = brew ? pulse(p, 0.14, 0.22, 0.74, 0.83) : 0;
    const rpm = batch.stirRateRpm / 580;
    const time = (tick + p) * duration;
    let y = -1.58;
    const dropFrom = -0.425;
    if (start) y = -0.752 + 0.23 * smooth(p, -0.08, 0.53) - 1.058 * smooth(p, 0.73, 1);
    if (press) y = -1.58 + 1.068 * smooth(p, 0, 0.42) + 0.067 * pulse(p, 0.38, 0.55, 0.58, 0.88);
    if (release) y = -0.512 + 0.087 * smooth(p, 0, 0.315);
    const cube = 0.309;
    const height = -dropFrom - cube / 2;
    const fallTime = sqrt((2 * height * 0.078) / 9.81);
    const slow = 9.4;
    const impact = release
        ? (p - 0.48) * duration
        : mix
          ? seconds + 0.52 * duration
          : progress
            ? 20
            : -10;
    const flight = clamp(1 + impact / (fallTime * slow));
    const open = release ? smooth(impact, -fallTime * slow - 0.11, -fallTime * slow + 0.08) : 0;
    const sink = max(0, impact);
    const dissolution = smooth(progress);
    if (flight > 0) y = dropFrom + height * flight * flight;
    const surfaceSpeed = (9.81 * fallTime) / (0.078 * slow);
    const amplitude = 0.154;
    const wet = sin(sink * 8.3);
    if (impact >= 0) {
        const drag = 3.75;
        const response =
            exp(-drag * sink) *
            (-amplitude * cos(sink * 8.3) + ((surfaceSpeed - drag * amplitude) * wet) / 8.3);
        y = response + 0.007 * sin(sink * 4.34) + 0.037 * dissolution;
    }
    const stir = pulse(progress, 0, 0.16, 0.71, 1);
    const cam = press
        ? 0.24 * pulse(p, 0.01, 0.46, 0.55, 1)
        : release
          ? 0.44 * smooth(p, 0.05, 0.52)
          : mix
            ? 0.44 + 0.26 * pulse(p, 0, 0.35, 0.62, 0.99)
            : stage === 'analyse'
              ? 0.44 * (1 - smooth(p, 0.29, 1))
              : brew
                ? 0.16 * pulse(p, 0, 0.31, 0.74, 1)
                : 0;
    run.time = time;
    run.stage = stage;
    run.phase = p;
    run.batch = batch;
    run.reduced = reduce;
    run.inlet = inlet;
    run.impact = impact;
    run.stir = stir;
    run.dissolve = progress;
    run.heat = batch.temperatureC / 78;
    run.press = press ? pulse(p, 0.38, 0.56, 0.59, 0.67) : 0;
    run.scan = stage === 'analyse' ? pulse(p, 0.07, 0.17, 0.81, 0.98) : 0;
    run.lowering = brew ? pulse(p, 0, 0.14, 0.84, 1) : 0;
    run.x =
        (0.074 * sin(sink * 3.23 * rpm) + 0.12 * stir * sin(11.6 * progress * rpm)) *
        smooth(sink, 0, 1.4);
    run.y = y;
    run.flight = flight;
    run.spin = 0.105 * flight * flight + 0.125 * sin(sink * 3.1) + dissolution * 1.47;
    run.tilt = clamp(0.24 * flight * flight + 0.36 * smooth(sink, 0, 0.47) + 0.4 * dissolution);
    run.cube = cube * sqrt(1 - dissolution);
    run.jaw = release
        ? dropFrom - 1.155 * smooth(impact, -0.13, 1.08) - 0.087 * (1 - smooth(p, 0, 0.315))
        : y;
    run.open = open;
    run.tool = start || press || release;
    run.showSample = run.tool || mix;
    run.sample = stage === 'taste' ? pulse(p, 0, 0.33, 0.61, 0.99) : 0;
    run.zoom = reduce ? 0 : cam + (stage === 'taste' ? 0.31 * pulse(p, 0, 0.36, 0.62, 1) : 0);
}
function trialDone(stage) {
    return ['analyse', 'taste', 'decide'].includes(stage);
}

// The glass texture includes its original meniscus and clear heel. Only the
// short section above the meniscus needs to be redrawn as the coffee rises.
function fillGlass(ctx, glass, level) {
    const x = -612 / 894,
        w = 1254 / 894;
    const source = glass.naturalWidth / 1254;
    const scale = 0.87 / 894;
    const slice = (from, to, y, h) =>
        ctx.drawImage(glass, 0, from * source, 1254 * source, (to - from) * source, x, y, w, h);
    slice(0, 222, -367 * scale, 222 * scale);
    slice(222, 264, -145 * scale, 42 * scale + level);
    slice(264, 460, -103 * scale + level, 196 * scale);
    slice(460, 1030, 93 * scale + level, 570 * scale - level);
    slice(1030, 1254, 663 * scale, 224 * scale);
}
function makeMetal(ctx) {
    const metal = ctx.createLinearGradient(-0.052, 0, 0.052, 0);
    for (const [p, color] of [
        [0, '#4e3321'],
        [0.05, '#fcb568'],
        [0.13, '#fff5dd'],
        [0.27, '#a07657'],
        [0.42, '#302521'],
        [0.77, '#110e0d'],
        [0.86, '#492a22'],
        [0.98, '#d2956c'],
        [1, '#231a16'],
    ])
        metal.addColorStop(p, color);
    return metal;
}
function nozzle(ctx, run, metal) {
    const y = -0.362 - 1.17 * (1 - run.lowering);
    ctx.save();
    ctx.translate(-0.281, y);
    ctx.fillStyle = metal;
    ctx.fillRect(-0.041, -1, 0.082, 0.955);
    ctx.fillRect(-0.052, -0.102, 0.104, 0.058);
    ctx.fillRect(-0.032, -0.044, 0.064, 0.044);
    ctx.fillStyle = '#251407';
    ctx.fillRect(-0.051, -0.082, 0.102, 0.004);
    ctx.fillStyle = '#e5ae7b';
    ctx.fillRect(-0.032, -0.005, 0.064, 0.004);
    ctx.restore();
}

// The aspirator takes a small aliquot up through a graduated glass tube.
// Draw the liquid column behind the narrow streaks of reflected window light.
function pipette(ctx, run, metal) {
    const tip = 1.39 * (run.sample - 1);
    const fill = smooth(run.phase, 0.34, 0.6);
    ctx.save();
    ctx.translate(0.098, tip);
    ctx.rotate(0.1);
    ctx.scale(0.84, 1);
    ctx.fillStyle = metal;
    ctx.fillRect(-0.041, -1.5, 0.082, 1);
    ctx.fillRect(-0.052, -0.58, 0.104, 0.08);
    ctx.fillStyle = '#f75829';
    ctx.fillRect(-0.052, -0.522, 0.104, 0.008);
    ctx.beginPath();
    ctx.moveTo(-0.034, -0.5);
    ctx.lineTo(0.034, -0.5);
    ctx.lineTo(0.034, -0.096);
    ctx.lineTo(0.011, 0);
    ctx.lineTo(-0.011, 0);
    ctx.lineTo(-0.034, -0.096);
    ctx.closePath();
    ctx.clip();
    const amber = ctx.createLinearGradient(-0.033, 0, 0.033, 0);
    amber.addColorStop(0, '#975026');
    amber.addColorStop(0.24, '#632104');
    amber.addColorStop(0.58, '#170703');
    amber.addColorStop(0.88, '#350c01');
    amber.addColorStop(1, '#bd5010');
    ctx.fillStyle = amber;
    ctx.fillRect(-0.035, -0.407 * fill, 0.07, 0.407 * fill);
    if (fill > 0) {
        ctx.fillStyle = '#d58c43';
        ctx.fillRect(-0.035, -0.407 * fill, 0.07, 0.003);
    }
    ctx.globalAlpha = 0.23;
    ctx.fillStyle = metal;
    ctx.fillRect(-0.034, -0.5, 0.068, 0.5);
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 0.006;
    ctx.strokeStyle = '#fdf2d8';
    ctx.stroke();
    ctx.fillStyle = '#fffde6';
    ctx.fillRect(-0.024, -0.5, 0.003, 0.44);
    for (let i = 0; i < 20; i++) {
        ctx.fillRect(0.009, -0.47 + i * 0.019, i % 5 ? 0.011 : 0.023, 0.002);
    }
    ctx.restore();
}

// A sample passing behind the near lip must disappear under its refracted edge.
function frontRim(ctx, glass) {
    if (!glass.naturalWidth) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-0.38, -0.211);
    ctx.quadraticCurveTo(0, -0.159, 0.38, -0.211);
    ctx.lineTo(0.38, -0.174);
    ctx.quadraticCurveTo(0, -0.122, -0.38, -0.174);
    ctx.clip();
    ctx.drawImage(glass, -0.6847, -0.3574, 1.4027, 1.2204);
    ctx.restore();
}

// The two gripper arms rotate around their individual hinge pins. The pads
// meet the 70.6%-wide projected front of the Blender render.
function grip(ctx, image, run) {
    if (!image?.naturalWidth || !run.tool || run.jaw < -1.42) return;
    ctx.save();
    ctx.translate(0, run.jaw);
    const px = 0.309 / 338;
    ctx.scale(px, px);
    const k = image.naturalWidth / 887;
    const top = -1703 + 394;
    const strip = (x, y, w, h, to) =>
        ctx.drawImage(image, x * k, y * k, w * k, h * k, x - 443.5, to, w, h);
    strip(0, 0, 887, 1030, top);
    for (const dir of [-1, 1]) {
        ctx.save();
        const left = dir < 0 ? 0 : 520;
        const pivot = dir * 205;
        ctx.translate(pivot, top + 1012);
        ctx.rotate(-dir * 0.38 * run.open);
        ctx.translate(-pivot, -top - 1012);
        strip(left, 1010, 367, 225, top + 1010);
        strip(left, 1627, 367, 147, top + 1233);
        ctx.restore();
    }
    ctx.restore();
}

function solid(ctx, run, poster, sheet) {
    if (!run.showSample || run.cube < 0.002 || !poster?.naturalWidth) return;
    const { x, y, tilt, spin } = run;
    const size = run.cube / 0.706;
    const frame = sheet?.naturalWidth ? Math.round(tilt * 15) : 0;
    function shape() {
        ctx.translate(x, y);
        ctx.rotate(spin);
        ctx.scale(
            size,
            size *
                (1 +
                    0.075 *
                        (1 - run.press) *
                        (run.stage === 'press' ? 1 - smooth(run.phase, 0.37, 0.55) : 0))
        );
        if (frame)
            ctx.drawImage(
                sheet,
                (frame % 4) * 320,
                Math.floor(frame / 4) * 320,
                320,
                320,
                -0.5,
                -0.5,
                1,
                1
            );
        else ctx.drawImage(poster, -0.5, -0.5, 1, 1);
    }
    if (y > -0.74 && run.impact < 0) {
        // Mirror the underside within the inclined surface.
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.446, 0.063, 0, 0, PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.16 * smooth(y, -0.74, -0.18);
        ctx.scale(1, -0.102);
        shape();
        ctx.restore();
    }
    ctx.save();
    if (run.impact >= 0) {
        const line = 0.009 + 0.002 * sin(16 * run.impact);
        ctx.beginPath();
        ctx.rect(-0.6, -1.5, 1.2, 1.5 + line);
        ctx.clip();
    }
    shape();
    ctx.restore();
    if (run.impact >= 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-0.48, 0.009, 0.96, 0.47);
        ctx.clip();
        ctx.globalAlpha = 0.17 * exp(-run.impact * 0.5);
        ctx.scale(1, 0.7);
        shape();
        ctx.restore();
    }
}

// Soft thermals rising with the drink. Stamp a precomputed, translucent
// density kernel along streamlines to avoid shadows or full-screen blur.
function thermal() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 80;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(40, 40, 0, 40, 40, 40);
    g.addColorStop(0, '#fff4dfaa');
    g.addColorStop(0.4, '#fbe0bc55');
    g.addColorStop(1, '#ffe8c700');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 80, 80);
    return canvas;
}
function steam(ctx, run, mist) {
    const t = run.time;
    ctx.save();
    for (let i = 0; i < 5; i++) {
        const base = 0.169 * (i - 2);
        for (let j = 0; j < 23; j++) {
            const u = ((j + 0.41 * t * 23 + i * 1.36) % 23) / 23;
            const r = 0.028 + 0.081 * u;
            const x =
                base +
                0.028 * sin(u * 9 + t * 1.67 + i * 2) +
                u * (0.053 * sin(u * 8 - t * 1.45) + 0.09 * sin(t * 0.6 + i * 5));
            const y = -0.043 - u * (0.52 + 0.12 * sin(i * 4)) + 0.017 * cos(i);
            ctx.globalAlpha =
                0.053 * run.heat * pulse(u, 0, 0.13, 0.19, 1) * (0.7 + 0.27 * sin(u * 8 + t + i));
            ctx.drawImage(mist, x - r, y - r * 1.85, r * 2, r * 3.7);
        }
    }
    ctx.restore();
}

export function mountBench(stage, onTime) {
    const canvas = stage.querySelector('#bench');
    const photo = stage.querySelector('#benchPhoto');
    const rack = stage.querySelector('#apparatus');
    const glass = stage.querySelector('#benchGlass');
    const scan = stage.querySelector('.bench-scan');
    const sound = document.getElementById('sound');
    const cueBus = document.getElementById('labScene');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const ctx = canvas.getContext('2d', { alpha: true });
    const mist = thermal();
    const fluid = createFluid();
    let tank;
    loadTank()
        .then(engine => {
            tank = engine;
            stage.dataset.physics = 'wasm-120';
            invalidate();
        })
        .catch(() => {
            // Embedded browsers can prohibit WebAssembly. Retain the closed-form motion.
            stage.dataset.physics = 'analytic';
        });
    const run = { twist: 0, speed: 0, wave: 0 };
    let dragging = false,
        lastTouch = 0;
    let frame = 0,
        playing = false,
        active = true,
        cue,
        dirty = true,
        mark = false,
        loaded = -1;
    let w = 0,
        h = 0,
        diameter = 0,
        scale = 0,
        overhead = 0,
        last = 0,
        slow = 0,
        budget = 1,
        lastMix = 0;
    let aimX = 0,
        aimY = 0,
        x = 0,
        y = 0,
        tilt = 0;
    let tongs, tumble, metal, poster;
    // Decode the next angle before the cut. A direct seek can still land
    // on any image, so keep the current plate until the next one is ready.
    const plates = {
        brief: 'mira',
        brew: 'room',
        press: 'mira',
        release: 'room',
        mix: 'room',
        analyse: 'max',
        taste: 'ava',
        decide: 'mira',
    };
    const nextShot = {
        brief: 'brew',
        brew: 'press',
        press: 'release',
        release: 'mix',
        mix: 'analyse',
        analyse: 'taste',
        taste: 'decide',
        decide: 'brew',
    };
    let prepared;
    function prepare(shot) {
        const url = '/assets/lab/bench/' + plates[shot] + (w <= 540 ? '-small' : '') + '.avif';
        if (prepared?.url !== url) {
            const image = new Image();
            image.src = url;
            prepared = { url, image, ready: image.decode().catch(() => {}) };
        }
        return prepared.ready;
    }
    glass.onload = invalidate;
    fluid.ready.then(invalidate);
    function measure() {
        w = stage.clientWidth;
        h = stage.clientHeight;
        diameter = rack.offsetWidth;
        if (!diameter) return;
        // Match the glass to its projected width. A 390px phone at 3×
        // needs about 970 texels. Keep higher detail after a rotation.
        const pixels = diameter * devicePixelRatio;
        const tier = pixels > 756 ? 2 : pixels > 550 ? 1 : 0;
        if (tier > loaded) {
            const suffix = ['-small.webp', '-medium.webp', '.webp'][tier];
            const base = '/assets/lab/bench/';
            glass.src = base + 'glass' + suffix;
            tongs = load(base + 'grip' + suffix, invalidate);
            if (!poster || tier === 2)
                poster = load(
                    base + (tier === 2 ? 'square.webp' : 'square-medium.webp'),
                    invalidate
                );
            loaded = tier;
        }
        invalidate();
    }
    function queue() {
        // Let the compositor show the glass during the API read. Drawing a
        // provisional scene here doubles the upload work on a cold start.
        if (!frame && active && cue && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function invalidate() {
        dirty = true;
        queue();
    }
    function soundAt(now) {
        if (!playing || now - lastMix < 78 || sound.getAttribute('aria-pressed') !== 'true') return;
        lastMix = now;
        cueBus.dispatchEvent(
            new CustomEvent('labmix', {
                detail: {
                    level: 1,
                    pan: 0,
                    inlet: run.inlet,
                    stir: run.stir,
                    press: run.press,
                    scan: run.scan,
                    impact: pulse(run.impact, 0, 0.083, 0.22, 0.67),
                    presence: 1,
                    voicePan: 0,
                },
            })
        );
    }
    function draw(now) {
        frame = 0;
        if (!active || !diameter || document.hidden) return;
        const still = reduced.matches;
        const interval = still ? 250 : 1000 / 60;
        if (!dirty && now - last < interval - 1) {
            queue();
            return;
        }
        const gap = last ? now - last : 0;
        if (!dirty && playing && !still && gap < 220) {
            slow = max(0, slow + (gap > 42 ? 1 : -1));
            if (slow >= 6 && budget > 0.52) {
                budget *= 0.8;
                slow = 0;
            }
        }
        last = now;
        dirty = false;
        const phase = cue.phase;
        onTime(phase);
        advance(run, cue, phase, still);
        if (
            playing &&
            !still &&
            phase > 0.73 &&
            cue.tick < 42 &&
            !navigator.connection?.saveData &&
            plates[run.stage] !== plates[nextShot[run.stage]]
        )
            prepare(nextShot[run.stage]);
        if (tank && !still) tank.sample(run, cue);
        else {
            run.rings = null;
            const dt = playing && !still ? min(0.1, gap / 1000) : 0;
            run.twist += run.speed * dt;
            run.speed *= exp(-2.7 * dt);
            run.wave *= exp(-2 * dt);
        }
        // Render up to the display's physical pixel density at UHD. Canvas
        // allocation is stable across shots; the compositor handles dolly.
        const pixelRatio = min(devicePixelRatio || 1, 3840 / max(w, h), 3);
        // Dense displays already resolve the fine ripples without supersampling.
        const density = pixelRatio >= 2 ? pixelRatio : pixelRatio * 1.22;
        const target = Math.round(min(1650, diameter * density) * (playing ? budget : 1));
        // Keep the top of the piston outside even a tall phone viewport.
        const top = max(1.35, Math.ceil((4 * h * 0.42) / diameter) / 4);
        if (target !== scale || top !== overhead) {
            overhead = top;
            canvas.style.top = -100 * top + '%';
            canvas.style.height = 100 * (top + 0.9) + '%';
            scale = target;
            canvas.width = Math.ceil(scale * 1.8);
            canvas.height = Math.ceil(scale * (top + 0.9));
            ctx.imageSmoothingQuality = 'low';
            metal = makeMetal(ctx);
        }
        run.width = scale;
        const a = still ? 0 : run.time;
        const follow = 1 - exp(-min(gap, 70) * 0.0055);
        x += (aimX - x) * follow;
        y += (aimY - y) * follow;

        const sway = still ? 0 : sin(0.49 * a) * 0.022 + x * 0.051;
        // Hold the vessel clear of the copy as the camera moves in.
        const portrait = w < 621 || w / h <= 0.8;
        const proof = run.stage === 'analyse' || run.stage === 'taste';
        const zoom =
            1 +
            (portrait && proof ? 0.28 * run.zoom : run.zoom) +
            (still ? 0 : 0.024 * sin(0.52 * a));
        const track = portrait ? (proof ? 0.23 : 0) : run.zoom * 0.15;
        const lift = still ? 0 : cos(0.8 * a) * 0.005 + y * 0.022;
        const shift =
            run.stage === 'press'
                ? 0.34 * run.zoom
                : run.stage === 'analyse'
                  ? -0.18 * run.zoom * smooth(run.phase, 0, 0.31)
                  : 0;
        rack.style.transform =
            'translate(' +
            ((sway + track + 0.01) * diameter).toFixed(2) +
            'px,' +
            ((lift + shift - (portrait ? run.zoom * 0.21 : 0)) * diameter).toFixed(2) +
            'px) scale(' +
            zoom.toFixed(5) +
            ')';
        photo.style.transform =
            'translate(' +
            (-sway * 0.22 * diameter).toFixed(2) +
            'px,' +
            (-lift * 0.3 * diameter).toFixed(2) +
            'px) scale(' +
            (
                1 +
                run.zoom * 0.05 +
                0.016 * sin(a * 0.53) +
                (still ? 0 : 0.058 * smooth(run.phase))
            ).toFixed(5) +
            ')';
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(scale, 0, 0, scale, 0.9 * scale, top * scale);
        const rise = run.stage === 'brew' ? 0.169 * (1 - smooth(run.phase, 0.15, 0.83)) : 0;
        if (rise > 0 && glass.naturalWidth) {
            glass.style.visibility = 'hidden';
            fillGlass(ctx, glass, rise);
        } else if (glass.style.visibility) glass.style.visibility = '';
        const depth = run.stage === 'mix' ? 0.485 : 0.48;
        ctx.save();
        ctx.translate(0, rise);
        ctx.scale(0.454, 0.454 * depth);
        run.rise = rise;
        fluid.draw(ctx, run);
        ctx.restore();
        if (run.lowering > 0) nozzle(ctx, run, metal);
        if (!tumble && (run.stage === 'release' || run.stage === 'mix' || run.stage === 'press'))
            tumble = load('/assets/lab/bench/tumble.webp', invalidate);
        solid(ctx, run, poster, tumble);
        grip(ctx, tongs, run);
        if (run.sample) pipette(ctx, run, metal);
        if (run.sample || (run.showSample && run.y > -0.39 && run.cube > 0.12))
            frontRim(ctx, glass);
        ctx.save();
        ctx.translate(0, rise);
        ctx.scale(0.454, 0.454 * depth);
        fluid.drawFront(ctx, run);
        ctx.restore();
        steam(ctx, run, mist);
        if (run.scan || tilt) {
            tilt = run.scan;
            scan.style.opacity = tilt.toFixed(3);
            scan.style.transform =
                'translateY(' + (diameter * (0.23 * sin(run.phase * 10) + 0.1)).toFixed(2) + 'px)';
        }
        soundAt(now);
        if (!mark && glass.naturalWidth && poster.naturalWidth && tongs?.naturalWidth) {
            performance.mark('bench-ready');
            mark = true;
        }
        if (playing || (!still && Math.abs(x - aimX) + Math.abs(y - aimY) > 0.002)) queue();
    }
    const resize = new ResizeObserver(measure);
    resize.observe(stage);
    measure();
    // Pointer impulses impart angular momentum to the surface only. The
    // scripted measurements stay comparable when a trial is replayed.
    stage.addEventListener('pointerdown', event => {
        if (
            !playing ||
            reduced.matches ||
            event.button ||
            event.target.closest('.bench-timeline,button')
        )
            return;
        const rect = rack.getBoundingClientRect();
        const dx = (event.clientX - rect.left) / rect.width - 0.5;
        const dy = (event.clientY - rect.top) / rect.width - (run.rise || 0);
        if (Math.abs(dx) > 0.52 || dy < -0.29 || dy > 0.82) return;
        dragging = true;
        lastTouch = event.clientX;
        run.wave = 1;
        run.speed = dx < 0 ? 2.8 : -2.8;
        tank?.stir(run.speed, Math.abs(dx) * 2);
    });
    stage.addEventListener('pointermove', event => {
        if (reduced.matches || event.target.closest('.bench-timeline')) return;
        if (dragging && event.buttons) {
            const delta = (event.clientX - lastTouch) / diameter;
            lastTouch = event.clientX;
            run.speed = max(-8, min(8, run.speed + delta * 26));
            run.wave = 1;
            tank?.stir(run.speed, 0.42);
        }
        aimX = event.clientX / w - 0.5;
        aimY = event.clientY / h - 0.5;
        queue();
    });
    for (const name of ['pointerup', 'pointercancel', 'pointerleave'])
        stage.addEventListener(name, () => {
            dragging = false;
        });
    stage.addEventListener('pointerleave', () => {
        aimX = aimY = 0;
        queue();
    });
    reduced.addEventListener('change', invalidate);
    return {
        update(next, animate) {
            if (!active) measure();
            if (!playing || !active) last = 0;
            active = true;
            playing = animate;
            if (cue?.tick !== next.tick || reduced.matches) run.wave = run.twist = run.speed = 0;
            const shot = next.trial.stage;
            if (cue?.trial.stage !== shot) {
                if (plates[shot] === (plates[photo.dataset.shot] || 'mira'))
                    photo.dataset.shot = shot;
                else
                    prepare(shot).then(() => {
                        if (cue.trial.stage === shot) photo.dataset.shot = shot;
                    });
            }
            cue = next;
            invalidate();
        },
        suspend() {
            active = playing = false;
            cancelAnimationFrame(frame);
            frame = 0;
        },
    };
}
