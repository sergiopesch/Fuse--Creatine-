// One sticky lens for all three questions. The articles and controls stay in
// the document flow. Their heights give us the length of each camera move.
window.createResearch = function createResearch(story, nativeCopy) {
    const room = document.createElement('div');
    room.className = 'room';
    const stage = story.querySelector('.optics');
    const articles = [...story.querySelectorAll('.questions article')];
    const lab = story.querySelector('.lab-entry');
    const chapters = [story.querySelector('#science'), ...articles, lab];
    const panels = articles
        .map(article => article.querySelector('.finding'))
        .concat(lab.querySelector('.wrap'));
    const notes = story.querySelector('.evidence');
    notes.addEventListener('focusin', e => {
        if (!tracking || !e.target.matches(':focus-visible')) return;
        if (e.target.tagName === 'SUMMARY')
            articles[2].scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    lab.addEventListener('focusin', e => {
        if (tracking && e.target.matches(':focus-visible'))
            lab.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    const sources = articles.concat(lab).map(section => section.querySelector('img'));
    const poster = sources[3];
    const portrait = matchMedia('(max-aspect-ratio: 23/25)');
    const photos = articles.map(() => {
        const plane = document.createElement('div');
        plane.className = 'exposure';
        return plane;
    });
    const halo = document.createElement('div');
    halo.className = 'halo';
    const air = document.createElement('canvas');
    air.className = 'air';
    const draw = createAtmosphere(air);
    stage.append(...photos, room, air, halo);
    // Each exposure spends most of the journey fully dark or fully lit.
    // Cross a visibility boundary only once, even on a long scroll.
    function fade(node, hide = false) {
        let opacity;
        return value => {
            if (value === opacity) return;
            node.style.opacity = value;
            if (hide && (opacity === undefined || (value === 0) !== (opacity === 0)))
                node.style.visibility = value ? 'visible' : 'hidden';
            opacity = value;
        };
    }
    const exposures = photos.map(photo => fade(photo, true));
    const stageFade = fade(stage);
    const roomFade = fade(room, true);
    const haloFade = fade(halo);
    const offsets = [],
        amounts = [];
    let tracking = false;
    let marks, width, height, phone, photoSize, photoZoom, pendant, previous;
    let airVisible = false;
    const labTracks = [];
    let visibleHeight;
    const mix = (a, b, t) => a + (b - a) * t;
    const clamp = t => Math.max(0, Math.min(1, t));
    function ease(a, b, x) {
        const t = clamp((x - a) / (b - a));
        return t * t * (3 - 2 * t);
    }
    function mode(enabled) {
        if (tracking === enabled) return;
        tracking = enabled;
        story.classList.toggle('tracking', enabled);
        if (enabled) {
            photos.forEach((el, j) => el.prepend(sources[j]));
            room.prepend(poster);
            panels[2].append(notes);
        } else {
            articles.concat(lab).forEach((el, j) => el.prepend(sources[j]));
            articles[0].parentNode.after(notes);
            stopLab();
            pendant = undefined;
            poster.removeAttribute('style');
            for (const pane of panels) pane.removeAttribute('style');
        }
    }
    function measure(w, h, landscape) {
        const compact = (w <= 820 || w <= h) && !landscape;
        if (width !== w || height !== h || compact !== phone) pendant = undefined;
        phone = compact;
        width = w;
        height = h;
        if (!tracking) return;
        const top = chapters[0].getBoundingClientRect().top;
        previous = undefined;
        offsets.length = amounts.length = 0;
        marks = chapters.map(c => c.getBoundingClientRect().top - top);
        const side = phone
            ? Math.max(width * 1.62, height * 0.83)
            : Math.max(width * 0.88, height * 1.18);
        // Cap the stills at their 720 px source width and magnify the
        // cached planes around the same crop. The live swirl needs its
        // full layout width to size its own WebGL drawing buffer.
        photoSize = Math.min(720, side);
        photoZoom = side / photoSize;
        photos[0].style.width = photos[2].style.width = photoSize + 'px';
        photos[1].style.width = side + 'px';
        draw.resize(width, height);
        viewport();
    }
    function viewport() {
        if (visibleHeight === innerHeight && pendant?.tall === portrait.matches) return;
        visibleHeight = innerHeight;
        previous = pendant = undefined;
    }
    function prepareLab() {
        // Keep the scroll distance on the large stage. Frame the room in
        // the same visible viewport as the lab, including browser toolbars.
        const w = width,
            h = visibleHeight;
        // Lamp centre and axes in the two exports from pilot-stills.cjs.
        // Project the whole frame, including the edges cropped by cover.
        // The final crop then matches the opening view even on tablets.
        const [iw, ih, cx, cy, major, minor] = portrait.matches
            ? [760, 1440, 611, 340, 438, 92]
            : [1792, 1120, 859, 239, 364, 71];
        const fit = Math.max(w / iw, h / ih);
        const diameter = major * fit;
        const rim = Math.max(w * (phone ? 1.14 : 0.64), diameter * 1.12);
        const zoom = rim / diameter;
        pendant = {
            tall: portrait.matches,
            cx: cx / iw,
            cy: cy / ih,
            diameter,
            rim,
            // The portrait ring extends beyond the right edge. Place the
            // rim far enough across to keep the whole opening covered.
            x: Math.max(w * 0.5, w - (iw - cx) * fit * zoom),
            y: Math.min(h * 0.44, cy * fit * zoom),
            left: (w - iw * fit) / 2 + cx * fit,
            top: (h - ih * fit) / 2 + cy * fit,
            ratio: minor / major,
        };
        poster.style.width = iw * fit + 'px';
        poster.style.height = ih * fit + 'px';
        halo.style.width = diameter + 'px';
        halo.style.height = minor * fit + 'px';
        animateLab();
    }
    function transform(x, y, zoom, rotation, cx, cy) {
        return `translate3d(${x}px,${y}px,0) rotate(${rotation}deg) scale(${zoom}) translate(${-cx * 100}%,${-cy * 100}%)`;
    }
    function beaker(p, x = 0, y = 0) {
        const match = ease(3.03, 3.39, p);
        return {
            rim: mix(width * (phone ? 1.33 : 0.83), pendant.rim, match),
            rx: mix(width * (phone ? 0.36 : 0.66) + x, pendant.x, match),
            ry: mix(height * (phone ? 0.26 : 0.36) + y, pendant.y, match),
            free: 1 - match,
        };
    }
    function pendantPose(p, { rx, ry, rim }) {
        // Beaker and lamp share one rim, including on reverse scroll.
        const pull = ease(3.43, 3.94, p);
        const scale = mix(rim / pendant.diameter, 1, pull);
        const lx = mix(rx, pendant.left, pull);
        const ly = mix(ry, pendant.top, pull);
        const sy = scale * mix(0.095 / pendant.ratio, 1, ease(3.25, 3.6, p));
        return {
            entry: ease(3.29, 3.59, p),
            glow: ease(3.19, 3.41, p) * (1 - ease(3.55, 3.89, p)),
            plate: transform(lx, ly, scale, 0, pendant.cx, pendant.cy),
            light: `translate3d(${lx}px,${ly}px,0) scale(${scale},${sy})`,
        };
    }
    function stopLab() {
        for (const animation of labTracks) animation.cancel();
        labTracks.length = 0;
    }
    function animateLab() {
        stopLab();
        if (!phone || !nativeCopy || !window.ViewTimeline) return;
        // Scroll and reverse the photographic pullback on the compositor.
        // Use the actual chapter edge so the notes can expand above it.
        try {
            const timeline = new ViewTimeline({
                subject: lab,
                inset: '0px calc(100% - ' + height + 'px)',
            });
            const exposure = [],
                still = [],
                ring = [];
            for (let i = 0; i <= 100; i += 2) {
                const offset = i / 100;
                const progress = 3 + offset;
                const { entry, glow, plate, light } = pendantPose(progress, beaker(progress));
                exposure.push({ offset, opacity: entry });
                still.push({ offset, transform: plate });
                ring.push({ offset, opacity: glow, transform: light });
            }
            for (const [node, frames] of [
                [room, exposure],
                [poster, still],
                [halo, ring],
            ]) {
                const track = node.animate(frames, {
                    timeline,
                    fill: 'both',
                    rangeStart: 'entry 0%',
                    rangeEnd: 'entry 100%',
                });
                labTracks.push(track);
                if (track.timeline !== timeline || !track.rangeEnd) return stopLab();
            }
            room.style.visibility = '';
        } catch {
            stopLab();
        }
    }
    function paint(distance, t, velocity, aimX, aimY, ambient) {
        if (!tracking) return 0;
        const w = width,
            h = height;
        // Pin the macro view if notes have expanded the final article.
        let p = 0;
        for (let i = 1; i < marks.length; i++) p += clamp(1 + (distance - marks[i]) / h);
        // Hold the final composition still, ready for the live room.
        if (p === previous && (!p || p === 4)) return p;
        // Prepare the lamp a chapter early, outside the hero's loading path.
        if (p > 2 && !pendant) prepareLab();
        // Progress holds at the article while expanded notes scroll.
        if (p !== previous) {
            for (let i = 0; i < exposures.length; i++) {
                const phase = p - i - 1;
                const enter = ease(-0.89, -0.16, phase);
                const exit = i === 2 ? ease(0.38, 0.69, phase) : ease(0.18, 0.83, phase);
                exposures[i](enter * (1 - exit));
            }
            stageFade(ease(0.09, 0.8, p));
            if (!labTracks.length && p <= 3.19) {
                roomFade(0);
                haloFade(0);
            }
            for (let i = 0; i < panels.length; i++) {
                const top = marks[i + 1] - distance;
                const ahead = clamp(top / h);
                const behind = i === 3 ? 0 : clamp(1 - (marks[i + 2] - distance) / h);
                const offset = behind - ahead;
                if (offset === offsets[i]) continue;
                offsets[i] = offset;
                const amount = 1 - ease(phone ? 0.26 : 0.16, 0.46, ahead + behind);
                const prior = amounts[i];
                if (!amount && prior === 0) continue;
                const style = panels[i].style;
                if (amount !== prior) style.opacity = amount;
                if (!nativeCopy) style.transform = 'translate3d(0,' + offset * h * 0.68 + 'px,0)';
                const disabled = amount < 0.12;
                const wasDisabled = prior < 0.12;
                if (prior === undefined || disabled !== wasDisabled)
                    style.pointerEvents = disabled ? 'none' : '';
                amounts[i] = amount;
            }
            previous = p;
            if ((!p || p > 3.68) && airVisible) {
                air.style.visibility = 'hidden';
                airVisible = false;
            }
        }
        if (!p) return p;
        const drift = Math.sin(t * 0.81);
        const offX = aimX * w * 0.013,
            offY = aimY * h * 0.013;
        const x = w * (phone ? 0.55 : 0.73) + offX;
        const y = h * (phone ? 0.29 : 0.47) + offY;
        if (p > 0.11 && p < 1.83) {
            const u = clamp(p / 2);
            photos[0].style.transform = transform(
                x + drift * 7,
                y,
                photoZoom * (1 + 0.37 * u + 0.014 * drift),
                -18 + 31 * u + velocity * 4,
                0.56,
                0.46
            );
        }
        if (p > 1.11 && p < 2.83) {
            const v = clamp((p - 1) / 2);
            photos[1].style.transform = transform(
                x,
                y,
                1.33 - 0.28 * v + 0.026 * drift,
                -58 + 119 * v + t * 2.8 + velocity * 9,
                0.49,
                0.48
            );
        }
        const rim = p > 2.11 && (!labTracks.length || p < 3.69) ? beaker(p, offX, offY) : null;
        if (rim && p < 3.69) {
            const free = rim.free;
            photos[2].style.transform = transform(
                rim.rx,
                rim.ry,
                (rim.rim / photoSize) * (1 + 0.018 * drift * free),
                (p - 3) * -8 * free,
                0.375,
                0.373
            );
        }
        if (rim && !labTracks.length && p > 3.19) {
            const { entry, glow, plate, light } = pendantPose(p, rim);
            roomFade(entry);
            haloFade(glow);
            if (entry) poster.style.transform = plate;
            if (glow) halo.style.transform = light;
        }
        if (p <= 3.68 && ambient) {
            if (!airVisible) {
                air.style.visibility = 'visible';
                airVisible = true;
            }
            draw.frame(p, t, velocity, x, y, rim?.rx, rim?.ry, rim?.rim);
        }
        return p;
    }
    return { mode, measure, viewport, paint, portrait, swirl: photos[1] };
};

// Programme particles in local camera space. Each grain has a different depth,
// flight time and specular glint. In the beaker a warm plume sheds small eddies.
function createAtmosphere(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return { resize() {}, frame() {} };
    let w, h;
    const tau = 2 * Math.PI;
    const random = i => (Math.sin(i * 73.71) * 1452.51 + 1600) % 1;
    const flecks = Array.from({ length: 134 }, (_, i) => [
        random(i + 1),
        random(i + 188),
        random(i + 310),
        random(i + 490),
    ]);
    const haze = document.createElement('canvas');
    haze.width = haze.height = 96;
    const brush = haze.getContext('2d');
    if (!brush) return { resize() {}, frame() {} };
    const glow = brush.createRadialGradient(48, 48, 0, 48, 48, 48);
    glow.addColorStop(0, '#ffe0bd');
    glow.addColorStop(0.54, '#ffaf8052');
    glow.addColorStop(1, '#ffae7500');
    brush.fillStyle = glow;
    brush.fillRect(0, 0, 96, 96);
    function resize(width, height) {
        if (w === width && h === height) return;
        const scale = Math.min(1, 896 / width, 640 / height);
        w = width;
        h = height;
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
    }
    function frame(p, t, velocity, x, y, rx, ry, rim) {
        ctx.clearRect(0, 0, w, h);
        const scale = Math.min(w, h) / 640;
        if (p < 2.7) {
            const vortex = Math.max(0, Math.min(1, (p - 1.28) * 2.6));
            const power = Math.min(1, p * 2, (2.7 - p) * 2.3);
            for (const [seed, depth, phase, z] of flecks) {
                const age = (seed + t * (0.065 + z * 0.1) + p * (0.44 + 0.17 * z)) % 1;
                const spin =
                    t * (0.21 + 0.49 * depth) + tau * (phase + 0.88 * p) + velocity * depth;
                const rad = (1 - age) * (0.1 + 0.5 * depth) * Math.min(w, h);
                const glint = 0.6 + 0.38 * Math.sin(t * 3 + phase * 18);
                const u = x + Math.cos(spin) * rad;
                const v = y + Math.sin(spin) * rad * 0.89;
                const px =
                    u * vortex +
                    (1 - vortex) *
                        (w * (0.18 + phase * 0.95) + Math.sin(seed * 18 + t) * w * 0.045);
                const py = v * vortex + (1 - vortex) * (h * (0.84 - age * 0.93));
                const r = (0.6 + 3 * z ** 5) * scale;
                ctx.globalAlpha = Math.sin(age * Math.PI) * power * glint;
                ctx.fillStyle = z > 0.7 ? '#ff7941' : '#ffdc9e';
                ctx.beginPath();
                ctx.arc(px, py, r, 0, tau);
                if (vortex > 0.55) {
                    ctx.lineWidth = 0.72 * scale;
                    ctx.strokeStyle = '#ffce89';
                    ctx.stroke();
                } else ctx.fill();
                if (z > 0.86) ctx.drawImage(haze, px - r * 5, py - r * 5, 10 * r, 10 * r);
            }
        }
        if (p > 2.3 && p < 3.68) {
            const power = Math.min(1, (p - 2.3) * 2, (3.68 - p) * 3);
            for (let i = 0; i < 76; i++) {
                const strand = i % 3;
                const age = (i / 76 + t * (0.24 + 0.037 * strand) + p * 0.61) % 1;
                const yaw = t * 1.7 - age * 6 + strand * 2.4;
                const px =
                    rx +
                    rim *
                        (0.08 * strand -
                            0.09 +
                            age *
                                (0.077 * Math.sin(yaw) +
                                    0.054 * Math.sin(age * 7 + t * 2 + strand) -
                                    velocity * 0.16));
                const py = ry - rim * (age * 0.39);
                const r = rim * (0.021 + 0.058 * age);
                ctx.globalAlpha = 0.087 * Math.sin(Math.PI * age) * power;
                ctx.drawImage(haze, px - r, py - 2 * r, 2 * r, 4 * r);
            }
            ctx.globalAlpha = power * 0.8;
            const a = t * 1.35 + p * 7;
            ctx.strokeStyle = '#ffbe79';
            ctx.lineWidth = 1.4 * scale;
            ctx.beginPath();
            ctx.ellipse(rx, ry, rim * 0.524, rim * 0.046, 0, a, a + 0.38);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }
    return { resize, frame };
}
