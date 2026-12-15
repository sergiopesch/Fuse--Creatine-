// The camera sees an inclined circular surface. Work in units of its radius
// and project only the horizontal plane. A falling drop keeps its full height.
const { sin, cos, exp, sqrt, PI, abs, min, max } = Math;
const tau = PI * 2;
const pitch = 0.28;
const jetX = -0.62;
// The instrument passes its sample centre in bench coordinates.
const vesselRadius = 0.454;
const verticalScale = vesselRadius * 0.48;
const radialSteps = 512;

function clamp(x) {
    return max(0, min(1, x));
}

function ease(x) {
    const u = clamp(x);
    return u * u * (3 - 2 * u);
}

function canvas(width, height) {
    const image = document.createElement('canvas');
    image.width = width;
    image.height = height;
    return image;
}

// The photograph contains real foam, bubbles and caramel folds. Keep its
// original texels in a single contiguous table, without a repeating UV seam.
function readSource(image) {
    const length = image.naturalWidth;
    const sheet = canvas(length, length);
    const ctx = sheet.getContext('2d', { willReadFrequently: true });
    // Integrate four neighbouring source texels once so specular specks
    // don't flicker as the sub-pixel current crosses the screen.
    ctx.drawImage(image, -0.5, -0.5);
    const pixels = ctx.getImageData(0, 0, length, length).data;
    // Let dark channels reveal the vessel's original window reflections.
    // The lighter crema remains opaque enough to pick out every bubble.
    for (let i = 0; i < pixels.length; i += 4) {
        const brightness = pixels[i] / 255;
        pixels[i] *= 0.54 + 0.54 * brightness;
        pixels[i + 1] *= 0.85 + 0.23 * brightness;
        pixels[i + 3] = 122 + 133 * brightness;
    }
    sheet.width = sheet.height = 1;
    return { pixels: new Uint32Array(pixels.buffer), length };
}

// Radius and the horizontal waterline never change for a given resolution.
// Only 513 ray transforms are solved each frame, independent of screen size.
function surface(width) {
    const height = 2 * Math.ceil((width * pitch * 0.78) / 2);
    const sheet = canvas(width, height);
    const ctx = sheet.getContext('2d', { willReadFrequently: true });
    const frame = ctx.createImageData(width, height);
    const pixels = new Uint32Array(frame.data.buffer);
    const radii = new Uint16Array(width * height);
    const eddy = new Uint8Array(width * height);
    const inset = new Uint16Array(height);
    const stepX = 2 / width,
        stepY = 2 / height;
    for (let y = 0; y < height; y++) {
        const z = (y + 0.5) * stepY - 1;
        const margin = Math.ceil((1 - sqrt(1 - z * z)) / stepX - 0.5);
        inset[y] = margin;
        for (let x = margin; x < width - margin; x++) {
            const u = (x + 0.5) * stepX - 1;
            const a = u - jetX,
                local = a * a + z * z;
            if (local < 0.24) eddy[y * width + x] = 255 * sqrt(local / 0.24);
            radii[y * width + x] = Math.round(sqrt(u * u + z * z) * radialSteps);
        }
    }
    const cosines = new Float32Array(radialSteps + 1);
    const sines = new Float32Array(radialSteps + 1);
    const du = new Float32Array(radialSteps + 1);
    const dv = new Float32Array(radialSteps + 1);
    const light = new Uint16Array(radialSteps + 1);
    const density = new Uint16Array(radialSteps + 1);
    const curl = new Float32Array(256);
    const swellAtJet = new Float32Array(256);

    function render(source, t, turn, stir, inlet, impact, rings) {
        const { pixels: photo, length: n } = source;
        const densityScale = 172 + min(1, stir + inlet * 0.94) * 83;
        if (inlet > 0)
            for (let i = 1; i < 256; i++) {
                const r = i / 255,
                    angle = r * 22 - t * 8;
                const power = inlet * (1 - r) * (1 - r);
                curl[i] = n * power * (0.019 * sin(angle) + 0.048);
                swellAtJet[i] = n * power * (0.046 * cos(angle) + 0.012 * sin(3 * angle));
            }
        const decay = impact >= 0 && impact < 2 ? exp(-2.35 * impact) : 0;
        for (let i = 0; i <= radialSteps; i++) {
            const r = i / radialSteps;
            const edge = 1 - r;
            // A vortex rotates faster in the core. The lower the centre,
            // the more of the back wall the camera sees in the reflection.
            const core = 1 / (1 + 13 * r * r);
            const theta =
                turn +
                core * (stir * 1.96 + 0.31 * sin(t * 1.24 - 4 * r)) +
                0.084 * sin(6 * r - t * 0.94) +
                0.052 * sin(11 * r + t * 1.3);
            const wake = decay > 0 ? r - impact * 2.15 : 0;
            const wave = decay > 0 ? decay * exp(-23 * wake * wake) : 0;
            // Interpolate the simulated wave and its gradient across the
            // reflection. A returning wave reverses the side catching light.
            const cell = r * 63;
            const j = min(62, Math.floor(cell));
            const delta = rings ? rings[j + 1] - rings[j] : 0;
            const displacement = rings ? rings[j] + delta * (cell - j) : 0;
            const slope = wave * cos(wake * 42) + delta * 96;
            const swell = 0.007 * sin(15 * r - 2 * t) + 0.004 * sin(33 * r - t * 4.1);
            const ring =
                displacement +
                swell +
                0.028 * wave * sin(wake * 42) +
                0.008 * inlet * sin(27 * r - 8 * t);
            const zoom = 0.436 * n * (1 + edge * (ring * 3 + 0.22 * stir * core) + 0.034 * slope);
            const a = cos(theta) * zoom,
                b = sin(theta) * zoom;
            const depression = 0.2 * stir * core + 0.053 * core + 0.052 * wave;
            const x = 0.016 * edge * sin(12 * r + 1.54 * t);
            const y = edge * (depression + ring);
            cosines[i] = a;
            sines[i] = b;
            du[i] = 0.475 * n + a * x - b * y;
            dv[i] = 0.469 * n + a * y + b * x;
            // Multiplying packed red/blue and green channels separately
            // avoids repeated conversion between CSS and linear colour.
            light[i] = max(
                48,
                min(256, 226 - 44 * core * stir + 61 * slope + 1480 * swell - 42 * r ** 8)
            );
            density[i] = densityScale * (1 - ease((r - 0.63) / 0.342));
        }
        for (let y = 0; y < height; y++) {
            const z = (y + 0.5) * stepY - 1;
            const margin = inset[y];
            let x = (margin + 0.5) * stepX - 1;
            const end = (y + 1) * width - margin;
            for (let index = y * width + margin; index < end; index++, x += stepX) {
                const ring = radii[index];
                const a = cosines[ring],
                    b = sines[ring];
                let u = du[ring] + a * x + b * z;
                let v = dv[ring] + a * z - b * x;
                if (inlet > 0) {
                    const local = eddy[index];
                    u += curl[local];
                    v += swellAtJet[local];
                }
                const col = u | 0,
                    row = v | 0;
                const k = col + row * n;
                const color = photo[k];
                const l = light[ring];
                pixels[index] =
                    ((((color >>> 24) * density[ring]) >>> 8) << 24) |
                    ((((color & 0xff00ff) * l) >>> 8) & 0xff00ff) |
                    ((((color & 0xff00) * l) >>> 8) & 0xff00);
            }
        }
        ctx.putImageData(frame, 0, 0);
    }
    return { sheet, render };
}

function randomTable(size) {
    let state = 736132;
    const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    return Array.from({ length: size }, () => ({
        a: rand(),
        b: rand(),
        c: rand(),
        d: rand(),
        e: rand(),
    }));
}

// Draw a wet lens once per size class. The dark side refracts the roast
// underneath and the narrow edge catches the warm strip light overhead.
function droplet(fragment = false) {
    const image = canvas(48, 48);
    const ctx = image.getContext('2d');
    if (fragment) {
        ctx.beginPath();
        ctx.moveTo(5, 12);
        ctx.lineTo(29, 4);
        ctx.lineTo(44, 23);
        ctx.lineTo(30, 41);
        ctx.lineTo(8, 38);
        ctx.closePath();
    } else {
        ctx.beginPath();
        ctx.arc(24, 24, 22, 0, tau);
    }
    const gradient = ctx.createRadialGradient(30, 17, 1, 25, 24, 23);
    gradient.addColorStop(0, fragment ? '#fff9db' : '#6b2106');
    gradient.addColorStop(0.58, fragment ? '#ffe3b1' : '#411103');
    gradient.addColorStop(0.83, fragment ? '#daa86b' : '#ea801c');
    gradient.addColorStop(1, fragment ? '#773409' : '#692206');
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.fillStyle = '#fffce5';
    ctx.beginPath();
    ctx.ellipse(15, 11, 7, 3.5, -0.6, 0, tau);
    ctx.fill();
    ctx.fillStyle = '#ffe0a3';
    ctx.beginPath();
    ctx.arc(33, 35, 3, 0, tau);
    ctx.fill();
    return image;
}

// A cross section of the pour has a dark, optically thick core and two
// narrow reflected windows. Its highlight travels as the stream twists.
// The one-dimensional optical response is shared by all 352 scan lines.
function makeStream() {
    const width = 48,
        height = 352;
    const strand = canvas(width, height);
    const ctx = strand.getContext('2d', { willReadFrequently: true });
    const frame = ctx.createImageData(width, height);
    const pixels = new Uint32Array(frame.data.buffer);
    const palette = new Uint32Array(512);
    function lobe(d, spread) {
        return exp((-d * d) / (spread * spread));
    }
    for (let i = 0; i <= 511; i++) {
        const u = i / 255.5 - 1;
        const lens = lobe(u - 0.44, 0.36);
        const rim = lobe(abs(u) - 0.86, 0.15);
        const flash = lobe(u + 0.77, 0.046) + lobe(u - 0.55, 0.095) * 0.54;
        const red = min(255, 45 + 120 * lens + 125 * rim + 201 * flash);
        const green = min(255, 10 + 49 * lens + 57 * rim + 207 * flash);
        const blue = min(255, 1 + 4 * lens + 12 * rim + 173 * flash);
        palette[i] = 0xff000000 | (blue << 16) | (green << 8) | red;
    }
    return (target, t, flow, rise) => {
        // The cup fills beneath a stationary nozzle. The extra length is
        // measured in the same units as the moving glass in the parent view.
        const heightToNozzle = rise == null ? 1.65 : (0.365 + rise) / verticalScale;
        const depth = heightToNozzle * ease(flow * 2.7);
        pixels.fill(0);
        for (let y = 0; y < height; y++) {
            const z = y / height;
            const f = 14 * t - 19 * sqrt(0.19 + z);
            const current = sin(1.61 * f),
                glint = sin(f * 3.85);
            const wave = 0.086 * current + 0.047 * glint + 0.019 * sin(f * 7.41);
            const center = 24 + z * (2.7 * sin(f) + 1.13 * cos(f * 1.9));
            const radius = (15 * (1 + wave)) / sqrt(1 + 2.8 * z);
            const shift = 0.107 * current + 0.032 * sin(5.8 * f);
            const light = (219 + 26 * glint + 9 * sin(8.9 * f)) | 0;
            const start = Math.ceil(center - radius),
                end = center + radius;
            for (let x = start; x < end; x++) {
                const distance = (x - center) / radius;
                const index = ((distance + shift * (1 - distance * distance) + 1) * 255.5) | 0;
                const color = palette[index];
                const coverage = 255 * clamp(radius * 0.98 - abs(x - center) + 0.52);
                pixels[y * width + x] =
                    (coverage << 24) |
                    ((((color & 0xff00ff) * light) >>> 8) & 0xff00ff) |
                    ((((color & 0xff00) * light) >>> 8) & 0xff00);
            }
        }
        ctx.putImageData(frame, 0, 0);
        const w = 0.136 * sqrt(flow);
        target.drawImage(strand, jetX - w / 2, -heightToNozzle, w, depth);
    };
}

// The depression underneath the stream, with an asymmetric foamy lip.
// Its profile is baked once, then displaced with the pressure fluctuations.
function hollow() {
    const image = canvas(128, 128);
    const ctx = image.getContext('2d');
    const depth = ctx.createRadialGradient(66, 65, 1, 64, 64, 63);
    depth.addColorStop(0, '#1e0903');
    depth.addColorStop(0.27, '#2c0805ee');
    depth.addColorStop(0.41, '#c66a1ab6');
    depth.addColorStop(0.54, '#fac77d5c');
    depth.addColorStop(0.78, '#4216046b');
    depth.addColorStop(1, '#1e070000');
    ctx.fillStyle = depth;
    ctx.fillRect(0, 0, 128, 128);
    return image;
}

function ripples(ctx, x, t, radius, alpha) {
    for (let i = 0; i < 4; i++) {
        const age = (t + i * 0.257) % 1;
        const r = (0.21 + 0.79 * age) * radius;
        const a = i * 2.67 + 0.54 * sin(t);
        ctx.globalAlpha = alpha * (1 - age) * 0.64;
        ctx.lineWidth = 0.004 + 0.01 * (1 - age);
        ctx.strokeStyle = '#451607';
        ctx.beginPath();
        ctx.ellipse(x, 0, r, r * pitch, 0, a, a + 3.98);
        ctx.stroke();
        ctx.strokeStyle = '#ffdf9b';
        ctx.lineWidth = 0.0015 + 0.006 * (1 - age);
        ctx.beginPath();
        ctx.ellipse(x, -0.007, r, r * pitch, 0, a + 0.48, a + 3.43);
        ctx.stroke();
    }
    ctx.globalAlpha = alpha;
}

// Follow the rim of a breaking sheet. The outer folds travel the furthest;
// the shallow centre in front of the tablet rolls over almost immediately.
function crown(ctx, t, near, alpha, image, drop, crest) {
    if (t < 0 || t > 0.625) return;
    const envelope = alpha * ease(t * 24) * (1 - ease((t - 0.31) / 0.29));
    const distance = 0.23 + 0.64 * t;
    const side = near ? 1 : -1;
    const n = crest.length / 2 - 1;
    const span = distance + 0.176 * t + 0.061 * ease(t * 8) * (1 - ease((t - 0.24) / 0.27));
    for (let i = 0; i <= n; i++) {
        const u = (i * 2) / n - 1;
        const shoulder = sin(2.07 * u + 0.08 * side);
        const height = near ? 0.089 + 0.6 * shoulder ** 2 : 0.71 + 0.29 * shoulder ** 2;
        const wave =
            0.35 +
            0.17 * cos(21 * u + side) +
            0.11 * sin(41 * u - 2 * side) +
            0.07 * cos(85 * u - 4 * t);
        const peak = 0.59 + wave * wave * 2.19;
        const rise = max(0, t * (3.01 - 6.75 * t)) * peak * height;
        const z = sqrt(max(0, 1 - u * u));
        crest[i * 2] = u * span;
        crest[i * 2 + 1] = side * distance * pitch * z - rise * ease((1 - abs(u)) / 0.234);
    }
    ctx.save();
    ctx.globalAlpha = envelope;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
        ctx.lineTo(crest[2 * i], crest[2 * i + 1]);
    }
    ctx.strokeStyle = '#ffce83';
    ctx.lineWidth = 0.007;
    ctx.lineJoin = 'round';
    ctx.stroke();
    for (let i = n; i >= 0; i--) {
        const u = (i * 2) / n - 1;
        ctx.lineTo(u * span, side * distance * pitch * sqrt(max(0, 1 - u * u)));
    }
    ctx.closePath();
    const glaze = ctx.createLinearGradient(0, -0.41, 0, 0.132);
    glaze.addColorStop(0, '#ec7d13');
    glaze.addColorStop(0.43, '#9d3a05');
    glaze.addColorStop(0.8, '#340e03');
    glaze.addColorStop(1, '#341103ae');
    ctx.fillStyle = glaze;
    ctx.fill();
    if (image) {
        ctx.clip();
        ctx.globalAlpha = 0.53 * envelope;
        ctx.drawImage(
            image,
            94 + 110 * t,
            near ? 121 : 294,
            482,
            164,
            -span,
            -0.62 + t * 0.13,
            2 * span,
            0.87
        );
        // Fresnel glints on the folds, stretching radially as the sheet opens.
        const fade = ctx.createLinearGradient(0, -0.29, 0, 0.085);
        fade.addColorStop(0, '#fff4c9');
        fade.addColorStop(0.48, '#ffcb7a99');
        fade.addColorStop(1, '#f3871700');
        ctx.fillStyle = fade;
        ctx.beginPath();
        for (let i = 3; i < n - 1; i += 2) {
            const x = crest[2 * i],
                y = crest[2 * i + 1];
            const slope = abs(y - crest[2 * i - 3]);
            if (slope < 0.033) continue;
            const dx = x * 0.22;
            ctx.moveTo(x, y);
            ctx.lineTo(x - 0.012, y + 0.043);
            ctx.lineTo(x - dx, y + 0.21);
            ctx.closePath();
        }
        ctx.fill();
    }
    ctx.restore();
    // Beads pinch off at local maxima of the rim.
    for (let i = 2; i < n - 2; i++) {
        const y = crest[2 * i + 1];
        if (y >= crest[2 * i - 1] || y >= crest[2 * i + 3]) continue;
        const x = crest[2 * i];
        const width = 0.012 + 0.014 * sin(5 * i) ** 2;
        ctx.globalAlpha = envelope;
        ctx.drawImage(drop, x - width / 2, y - width * 0.83, width, width * 1.85);
    }
    ctx.globalAlpha = alpha;
}

function spray(ctx, seeds, drop, t, near, alpha, flow) {
    if (t < 0 || (!flow && t > 0.99)) return;
    const count = flow ? 60 : seeds.length;
    for (let i = 0; i < count; i++) {
        const { a, b, c, d, e } = seeds[i];
        const angle = tau * a;
        const z = sin(angle);
        if (near ? z <= 0 : z > 0) continue;
        const age = flow ? (t * (0.73 + 0.31 * e) + d) % 0.42 : t - d * 0.178;
        if (age < 0) continue;
        const speed = flow ? 1.13 + 1.81 * c : 2.06 + 2.44 * c;
        const h = age * (speed - age * 7.62);
        if (h <= 0) continue;
        const r = flow ? 0.026 + (0.25 + 0.58 * b) * age : 0.275 + (0.38 + 0.66 * b) * age;
        const x = (flow ? jetX : 0) + cos(angle) * r;
        const size = (0.004 + 0.028 * e ** 3) * (flow ? 0.74 : 1);
        ctx.globalAlpha = alpha * clamp(h * 17) * (0.66 + 0.34 * d);
        ctx.drawImage(drop, x - size * 0.5, z * r * pitch - h - size * 0.68, size, size * 1.36);
    }
    ctx.globalAlpha = alpha;
}

function crumbs(ctx, grains, chip, state, near) {
    const { t, turn, dissolve, grit, impact, alpha, pressure } = state;
    if (impact < 0) return;
    for (let i = 0; i < grains.length; i++) {
        const { a, b, c, d, e } = grains[i];
        const fresh = i < 18;
        const age = fresh ? impact - 0.28 * b : (dissolve - b * 0.91) * state.duration;
        if (age < 0 || age > 2.15) continue;
        const survival = !fresh && b > 0.79 && a < grit * 0.55;
        const fade = survival ? 0.55 : 1 - ease(age / (0.53 + 0.8 * c + 0.64 * grit));
        if (fade <= 0) continue;
        const release = 0.295 * sqrt(1 - b * 0.91);
        const adrift = 1 - exp(-age * 1.48);
        const r = release + (0.25 + 0.43 * e) * adrift;
        const angle = tau * d + turn - adrift * (1.05 + pressure * 0.51);
        const y = sin(angle) * r;
        if (near ? y <= 0 : y > 0) continue;
        const kick = max(0, age * ((0.66 + 0.91 * c) * (fresh ? 1.7 : 1) - 6.3 * age));
        const x = cos(angle) * r + state.x * (1 - adrift);
        const z = y * pitch - kick - 0.006 * sin(t * 5 + angle * 7);
        const w = (0.008 + 0.046 * a ** 4) * (0.66 + 0.71 * grit) * (0.43 + fade * 0.69);
        ctx.globalAlpha = alpha * fade * clamp(age * 24) * (0.58 + 0.42 * e);
        ctx.drawImage(chip, x - w * 0.5, z - w * 0.47, w, w * (0.52 + 0.73 * d));
    }
    ctx.globalAlpha = alpha;
}

// A narrow meniscus moves across the leading edge of the sample.
// It retracts with the shrinking block and lets the actual glass show through.
function meniscus(ctx, state, bead) {
    const { impact, dissolve, t, alpha } = state;
    if (impact < 0 || dissolve > 0.98) return;
    const width = state.radius;
    if (width < 0.004) return;
    ctx.save();
    ctx.translate(state.x, 0);
    const depth = (0.009 + 0.002 * sin(impact * 16)) / verticalScale;
    const amount = ease(impact * 18) * (1 - ease((dissolve - 0.66) / 0.32));
    ctx.globalAlpha = alpha * amount;
    const grad = ctx.createLinearGradient(0, depth - 0.029, 0, depth + 0.042);
    grad.addColorStop(0, '#ffcb76ba');
    grad.addColorStop(0.35, '#6f2d0bfa');
    grad.addColorStop(0.6, '#340e05');
    grad.addColorStop(1, '#260e0200');
    ctx.beginPath();
    ctx.moveTo(-width, depth - 0.018);
    for (let i = 0; i <= 27; i++) {
        const u = (i * 2) / 27 - 1;
        const z = depth - 0.021 * u * u + 0.006 * sin(8 * u + t * 4) + 0.004 * sin(25 * u - t * 7);
        ctx.lineTo(u * width, z);
        if (i % 3 === 0) ctx.drawImage(bead, u * width - 0.009, z - 0.01, 0.018, 0.022);
    }
    ctx.lineWidth = 0.005;
    ctx.strokeStyle = '#f7b457cc';
    ctx.stroke();
    ctx.lineTo(width * 1.21, depth + 0.043);
    ctx.lineTo(-width * 1.21, depth + 0.043);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
}

export function createFluid() {
    const image = new Image();
    let source,
        waterline,
        disposed = false;
    const ready = new Promise(resolve => {
        image.onload = () => {
            if (disposed) return resolve(false);
            try {
                source = readSource(image);
                resolve(true);
            } catch {
                // Keep the underlying photograph if a browser blocks readback.
                resolve(false);
            }
        };
        image.onerror = () => resolve(false);
    });
    image.decoding = 'async';
    image.src =
        window.innerWidth * devicePixelRatio > 1640
            ? '/assets/science/crema-720.webp'
            : '/assets/science/crema-384.webp';
    const seeds = randomTable(164);
    const drop = droplet(),
        chip = droplet(true),
        dent = hollow();
    const stream = makeStream();
    const crest = new Float32Array(314);
    const state = {};
    let renderedAt = -Infinity,
        renderedTurn,
        renderedImpact,
        renderedFlow,
        renderedInlet;
    function draw(ctx, run) {
        if (disposed) return;
        const { batch, reduced } = run;
        const t = reduced ? 1.3 : run.time;
        const dissolve = clamp(run.dissolve);
        const inlet = clamp(run.inlet);
        const impact = run.impact;
        const flow = clamp(run.stir);
        const rpm = (batch?.stirRateRpm || 580) / 580;
        const shear = flow * rpm + Math.abs(run.speed) * 0.084;
        const turn =
            run.turn ?? run.twist + 0.177 * t + 4.27 * rpm * ease(dissolve) + 0.203 * sin(0.74 * t);
        state.alpha = ctx.globalAlpha;
        state.t = t;
        state.turn = turn;
        state.dissolve = dissolve;
        state.x = (run.x || 0) / vesselRadius;
        state.radius =
            run.cube == null ? 0.34 * sqrt(1 - dissolve) : (0.5 * run.cube) / vesselRadius;
        state.grit = clamp((batch?.grit ?? 38) / 52);
        state.duration = batch?.seconds || 7;
        state.pressure = clamp((batch?.compressionKpa ?? 20) / 24);
        state.impact = impact;
        state.inlet = inlet;

        ctx.save();
        if (source) {
            const w = run.width <= 440 ? 416 : run.width <= 675 ? 608 : 800;
            if (
                !waterline ||
                waterline.sheet.width < w ||
                (run.width < 335 && waterline.sheet.width > 608)
            ) {
                waterline = surface(w);
                renderedAt = -Infinity;
            }
            if (
                t !== renderedAt ||
                renderedTurn !== turn ||
                renderedImpact !== impact ||
                renderedFlow !== shear ||
                renderedInlet !== inlet
            ) {
                waterline.render(source, t, turn, shear, inlet, impact, run.rings);
                renderedAt = t;
                renderedTurn = turn;
                renderedImpact = impact;
                renderedFlow = shear;
                renderedInlet = inlet;
            }
            ctx.drawImage(waterline.sheet, -1, -pitch, 2, pitch * 2);
        }
        if (inlet > 0.01) {
            // Only the pilot rig has twin feeds. Offset the second jet's
            // turbulence while sharing the same pump and water level.
            for (let jet = 0; jet < (run.paired ? 2 : 1); jet++) {
                if (jet) ctx.scale(-1, 1);
                const clock = t + jet * 0.31;
                if (inlet > 0.38) {
                    const width = 0.33 + 0.019 * sin(clock * 15);
                    ctx.globalAlpha = state.alpha * inlet;
                    ctx.drawImage(
                        dent,
                        jetX - width * 0.5,
                        -width * pitch * 0.5,
                        width,
                        width * pitch
                    );
                    ripples(ctx, jetX, clock * 1.69, 0.34, state.alpha * inlet);
                    spray(ctx, seeds, drop, clock, false, state.alpha * inlet, true);
                }
                ctx.globalAlpha = state.alpha;
                stream(ctx, clock, inlet, run.rise);
                if (jet) ctx.scale(-1, 1);
            }
        }
        if (run.wave > 0.01 || run.sample > 0.97) {
            if (run.wave > 0.01) ripples(ctx, 0, t * 1.26, 0.94, state.alpha * run.wave);
            if (run.sample > 0.97)
                ripples(ctx, 0.215, t, 0.43, state.alpha * (run.sample - 0.97) * 20);
            ctx.globalAlpha = state.alpha;
        }
        if (impact > 0 && impact < 1.4)
            ripples(ctx, 0, impact * 0.83, 0.94, state.alpha * (1 - impact / 1.4));
        crown(ctx, impact, false, state.alpha, source && image, drop, crest);
        spray(ctx, seeds, drop, impact, false, state.alpha, false);
        crumbs(ctx, seeds, chip, state, false);
        ctx.restore();
    }
    function drawFront(ctx) {
        if (disposed || state.t === undefined || (state.impact < 0 && state.inlet <= 0.38)) return;
        ctx.save();
        const { inlet, t, impact } = state;
        state.alpha = ctx.globalAlpha;
        if (inlet > 0.38) spray(ctx, seeds, drop, t, true, state.alpha * inlet, true);
        meniscus(ctx, state, drop);
        crown(ctx, impact, true, state.alpha, source && image, drop, crest);
        spray(ctx, seeds, drop, impact, true, state.alpha, false);
        crumbs(ctx, seeds, chip, state, true);
        ctx.restore();
    }
    function destroy() {
        disposed = true;
        if (waterline) waterline.sheet.width = 1;
        waterline = source = null;
    }
    return { draw, drawFront, ready, destroy };
}
