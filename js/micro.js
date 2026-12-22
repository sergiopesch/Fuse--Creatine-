// Image size, then the centre and axes of the lit bench lamp, in pixels.
// tests/pilot-lamp.test.js projects the real lamp through the lab camera.
const LANDSCAPE_LAMP = [1792, 1120, 974, 229, 258, 29];
const PORTRAIT_LAMP = [760, 1440, 141, 280, 273, 31];

// One sticky lens for all three questions. The articles and controls stay in
// the document flow. Their heights give us the length of each camera move.
window.createResearch = function createResearch(
    story,
    nativeCopy,
    chapterTimeline,
    portrait,
    touch
) {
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
        if (touch || !tracking || !e.target.matches(':focus-visible')) return;
        if (e.target.tagName === 'SUMMARY')
            articles[2].scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    lab.addEventListener('focusin', e => {
        if (!touch && tracking && e.target.matches(':focus-visible'))
            lab.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    const sources = articles.concat(lab).map(section => section.querySelector('img'));
    const poster = sources[3];
    const photos = articles.map(() => {
        const plane = document.createElement('div');
        plane.className = 'exposure';
        return plane;
    });
    // A second cup shares the turning shot. The seam between them is a moving
    // window, so the browser only ever slides two finished layers.
    const second = document.createElement('div');
    second.className = 'second-cup';
    const twin = document.createElement('div');
    twin.className = 'exposure';
    const twinPhoto = new Image();
    twinPhoto.alt = '';
    twinPhoto.decoding = 'async';
    const twinWater = document.createElement('canvas');
    const pour = twinWater.getContext('2d');
    twin.append(twinPhoto, twinWater);
    second.append(twin);
    const compare = story.querySelector('.compare');
    const seam = compare.querySelector('input');
    let chosen = false,
        compared = 0;
    seam.addEventListener('input', () => {
        if (!chosen) {
            // From here the visitor holds the seam, not the scroll position.
            chosen = true;
            stopMacro();
            animateMacro();
        }
        placeSeam();
    });
    // The glass cools on a second grade of the same photograph.
    const cooled = new Image();
    cooled.className = 'cooled';
    cooled.alt = '';
    cooled.decoding = 'async';
    const halo = document.createElement('div');
    halo.className = 'halo';
    const air = document.createElement('canvas');
    air.className = 'air';
    const draw = createAtmosphere(air);
    photos[2].append(cooled);
    stage.append(photos[0], photos[1], second, photos[2], room, air, halo);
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
    const secondFade = fade(second, true);
    let secondShown;
    // With a native fade, script only keeps the unused window out of the way.
    function showSecond(visible) {
        if (!macroTracks.length) return secondFade(visible);
        if (secondShown === visible > 0) return;
        secondShown = visible > 0;
        second.style.visibility = secondShown ? 'visible' : 'hidden';
    }
    const cooledFade = fade(cooled);
    let secondShift,
        counter = 0;
    const offsets = [],
        amounts = [];
    let tracking = false;
    let marks, width, height, phone, photoSize, photoZoom, pendant, previous;
    let airVisible = false;
    const labTracks = [];
    const macroTracks = [];
    // The photographs that also follow the pointer.
    const macroPlanes = [photos[0], photos[1], twin];
    let visibleHeight, trackHeight, lastX, lastY, lastDistance;
    let cold = 0;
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
            stopMacro();
            pendant = undefined;
            poster.removeAttribute('style');
            for (const pane of panels) pane.removeAttribute('style');
        }
    }
    function measure(w, h, landscape) {
        const compact = (w <= 820 || w <= h) && !landscape;
        if (width !== w || height !== h || compact !== phone) {
            pendant = undefined;
            stopMacro();
        }
        phone = compact;
        width = w;
        height = h;
        if (!tracking) return;
        const top = chapters[0].getBoundingClientRect().top;
        previous = undefined;
        offsets.length = amounts.length = 0;
        const next = chapters.map(c => c.getBoundingClientRect().top - top);
        if (marks && [1, 2, 3].some(i => next[i + 1] - next[i] !== marks[i + 1] - marks[i]))
            stopMacro();
        marks = next;
        const side = phone
            ? Math.max(width * 1.62, height * 0.83)
            : Math.max(width * 0.88, height * 1.18);
        // Cap the stills at their 720 px source width and magnify the
        // cached planes around the same crop. The live swirl needs its
        // full layout width to size its own WebGL drawing buffer.
        photoSize = Math.min(720, side);
        photoZoom = side / photoSize;
        photos[0].style.width = photos[2].style.width = photoSize + 'px';
        photos[1].style.width = twin.style.width = side + 'px';
        secondShift = undefined;
        animateMacro();
        draw.resize(width, height);
        viewport();
    }
    function viewport() {
        // The phone's address bar moves independently from the scene. Its
        // frame-by-frame height changes must not rebuild the glass-to-lab move.
        const frame = touch ? height : innerHeight;
        if (visibleHeight === frame && pendant?.tall === portrait.matches) return;
        visibleHeight = frame;
        previous = pendant = undefined;
    }
    function prepareLab() {
        // Keep the scroll distance on the large stage. Frame the room in
        // the same visible viewport as the lab, including browser toolbars.
        const w = width,
            h = visibleHeight;
        // Project the whole frame, including the edges cropped by cover.
        // The final crop then matches the opening view even on tablets.
        const [iw, ih, cx, cy, major, minor] = portrait.matches ? PORTRAIT_LAMP : LANDSCAPE_LAMP;
        const fit = Math.max(w / iw, h / ih);
        const diameter = major * fit;
        const rim = Math.max(w * (phone ? 1 : 0.46), diameter * 1.12);
        const zoom = rim / diameter;
        pendant = {
            tall: portrait.matches,
            cx: cx / iw,
            cy: cy / ih,
            diameter,
            rim,
            // Hold the rim clear of the copy, while the enlarged photo still
            // covers both edges.
            x: Math.min(
                cx * fit * zoom,
                Math.max(w * (phone ? 0.5 : 0.68), w - (iw - cx) * fit * zoom)
            ),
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
    // The powder is a push into the grain. Only the coffee turns.
    function closeup(index, t, x, y) {
        const arrive = Math.min(0, t),
            hold = clamp(t),
            leave = Math.max(0, t - 1);
        if (index === 0) {
            const zoom = 1.04 + 0.5 * arrive + 0.24 * hold + 0.95 * leave * leave;
            return transform(x, y, photoZoom * zoom, -7 + 4 * (t + 1), 0.56, 0.46);
        }
        return transform(x, y, 1.3 - 0.08 * (t + 1), -58 + 46 * (t + 1), 0.49, 0.48);
    }
    // The same cup, half a turn round.
    const opposite = pose =>
        pose.replace(/rotate\(([-\d.]+)deg\)/, (_, angle) => `rotate(${Number(angle) + 180}deg)`);
    function exposure(index, phase) {
        const enter = ease(-0.89, -0.3, phase);
        const exit = index === 2 ? ease(0.38, 0.69, phase) : ease(0.18, 0.76, phase);
        return enter * (1 - exit);
    }
    // One value per article: -1 to 0 arriving, 0 to 1 at rest, 1 to 2 leaving.
    // With little or no rest, as on phones, the same change is spread evenly
    // over the whole visit. A jump from 0 to 1 would snap the photograph.
    const resting = rest => rest > height * 0.2;
    function visit(travel, rest) {
        if (!resting(rest)) return 3 * clamp(travel / (2 * height + rest)) - 1;
        if (travel <= height) return Math.max(-1, travel / height - 1);
        if (travel < height + rest) return (travel - height) / rest;
        return Math.min(2, (travel - rest) / height);
    }
    const restOf = index => Math.max(0, marks[index + 2] - marks[index + 1] - height);
    const moment = (index, distance) => visit(distance - marks[index + 1] + height, restOf(index));
    function progressAt(index, distance) {
        const t = moment(index, distance);
        return resting(restOf(index)) ? t : (t + 1) / 3;
    }
    // The visitor's drag wins. Until then the seam slides in with the shot.
    const seamAt = visible => mix(1, 0.5, ease(0.35, 1, visible));
    function seamShift(share) {
        const start = phone ? 0 : width * 0.42;
        return Math.round(mix(start, width, share));
    }
    function placeSeam() {
        const share = chosen ? Number(seam.value) / 100 : seamAt(compared);
        const shift = seamShift(share);
        if (shift === secondShift) return;
        secondShift = shift;
        if (!chosen) seam.value = share * 100;
        // The browser already carries both halves of the untouched seam.
        if (macroTracks.length && !chosen) return;
        second.style.transform = `translate3d(${shift}px,0,0)`;
        counter = -shift;
        twin.style.translate = counter + 'px';
        lastX = lastY = undefined;
    }
    function mirror(source) {
        if (!pour || !compared) return;
        if (twinWater.width !== source.width || twinWater.height !== source.height) {
            twinWater.width = source.width;
            twinWater.height = source.height;
        }
        pour.drawImage(source, 0, 0);
        twinWater.style.visibility = 'visible';
    }
    function stopMacro() {
        for (const track of macroTracks) track.cancel();
        macroTracks.length = 0;
        lastX = lastY = lastDistance = undefined;
        secondShift = undefined;
        counter = 0;
        for (const node of photos.concat(twin)) node.style.translate = '';
    }
    // Opacity follows the same smoothstep as ease(). `spans` lists the start
    // and end of each fade in pixels of the chapter's own journey.
    function fadeFrames(total, spans) {
        const easing = 'cubic-bezier(0.333333,0,0.666667,1)';
        const frames = [{ offset: 0, opacity: spans[0][2] }];
        for (const [from, to, a, b] of spans)
            frames.push(
                { offset: from / total, opacity: a, easing },
                { offset: to / total, opacity: b }
            );
        frames.push({ offset: 1, opacity: spans[spans.length - 1][3] });
        return frames;
    }
    // The grain and crema each turn across two adjacent chapters. Give
    // each its own timeline so even a late JS frame cannot stall the turn.
    function animateMacro() {
        if (macroTracks.length || !nativeCopy || !window.ViewTimeline) return;
        const x = width * (phone ? 0.55 : 0.73);
        const y = height * (phone ? 0.29 : 0.47);
        const run = (node, frames, timeline, options) => {
            const track = node.animate(frames, { timeline, fill: 'both', ...options });
            macroTracks.push(track);
            if (track.timeline !== timeline) throw new Error('Unsupported timeline');
        };
        try {
            for (const i of [0, 1, 2]) {
                // WebKit can report two adjacent chapter origins 1/64 px
                // closer than clientHeight. A reversed pair of offsets at
                // the midpoint would invalidate the entire native animation.
                const length = Math.max(height, marks[i + 2] - marks[i + 1]);
                const total = height + length;
                const timeline = chapterTimeline(articles[i], panels[i], height);
                if (i === 0)
                    run(stage, fadeFrames(total, [[0.09 * height, 0.8 * height, 0, 1]]), timeline);
                if (i === 2) {
                    const { rim, rx, ry } = approach();
                    const from = glassPose(2, { rim, rx, ry, free: 1 });
                    const to = glassPose(3, { rim, rx, ry, free: 1 });
                    // The pullback to the lab takes over from this resting pose.
                    photos[2].style.transform = to;
                    run(photos[2], [{ transform: from }, { transform: to }], timeline, {
                        fill: 'backwards',
                        rangeStart: 'entry 0%',
                        rangeEnd: 'entry 100%',
                    });
                    if (!macroTracks.at(-1).rangeEnd) throw new Error('Unsupported range');
                    run(
                        photos[2],
                        fadeFrames(total, [
                            [0.11 * height, 0.7 * height, 0, 1],
                            [length + 0.38 * height, length + 0.69 * height, 1, 0],
                        ]),
                        timeline
                    );
                    const rest = length - height;
                    const cool = resting(rest)
                        ? [height + 0.12 * rest, height + 0.96 * rest]
                        : [0.12 * total, 0.96 * total];
                    run(cooled, fadeFrames(total, [[...cool, 0, 1]]), timeline);
                    photos[2].style.visibility = '';
                    continue;
                }
                const frames = [],
                    turned = [],
                    veil = [],
                    slide = [];
                const add = (distance, phase) => {
                    const offset = distance / total;
                    const t = visit(distance, length - height);
                    const pose = closeup(i, t, x, y);
                    const opacity = exposure(i, phase);
                    frames.push({ offset, opacity, transform: pose });
                    if (!i) return;
                    // The window slides one way and its picture the other.
                    const shift = chosen ? 0 : seamShift(seamAt(opacity));
                    turned.push({ offset, transform: opposite(closeup(i, t, x - shift, y)) });
                    veil.push({ offset, opacity });
                    slide.push({ offset, transform: `translate3d(${shift}px,0,0)` });
                };
                for (let j = 0; j <= 32; j++) add((j / 32) * height, j / 32 - 1);
                if (length > height)
                    for (let j = 1; j < 16; j++) add(mix(height, length, j / 16), 0);
                for (let j = 0; j <= 32; j++) add(length + (j / 32) * height, j / 32);
                run(photos[i], frames, timeline);
                if (i) {
                    run(twin, turned, timeline);
                    run(second, veil, timeline);
                    if (!chosen) run(second, slide, timeline);
                }
                photos[i].style.visibility = '';
            }
        } catch {
            stopMacro();
        }
    }
    // The beaker before it meets the lamp.
    function approach(x = 0, y = 0) {
        return {
            rim: width * (phone ? 1.33 : 0.83),
            rx: width * (phone ? 0.36 : 0.66) + x,
            ry: height * (phone ? 0.26 : 0.36) + y,
        };
    }
    function beaker(p, x = 0, y = 0) {
        // Overlap the pullback with the last part of the approach. The two
        // shots must travel together while both reflections are visible.
        const match = ease(3.03, 3.39, p);
        const pull = ease(3.3, 3.94, p);
        const from = approach(x, y);
        const rim = mix(from.rim, pendant.rim, match);
        const rx = mix(from.rx, pendant.x, match);
        const ry = mix(from.ry, pendant.y, match);
        return {
            rim: mix(rim, pendant.diameter, pull),
            rx: mix(rx, pendant.left, pull),
            ry: mix(ry, pendant.top, pull),
            free: 1 - match,
        };
    }
    function glassPose(p, { rx, ry, rim, free }) {
        return transform(rx, ry, rim / photoSize, (p - 3) * -8 * free, 0.375, 0.373);
    }
    function pendantPose(p, { rx, ry, rim }) {
        const scale = rim / pendant.diameter;
        const sy = scale * mix(0.095 / pendant.ratio, 1, ease(3.25, 3.6, p));
        return {
            entry: ease(3.29, 3.59, p),
            glow: ease(3.19, 3.41, p) * (1 - ease(3.78, 3.985, p)),
            plate: transform(rx, ry, scale, 0, pendant.cx, pendant.cy),
            light: `translate3d(${rx}px,${ry}px,0) scale(${scale},${sy})`,
        };
    }
    function stopLab() {
        for (const animation of labTracks) animation.cancel();
        labTracks.length = 0;
    }
    function animateLab() {
        if (!nativeCopy || !window.ViewTimeline) return stopLab();
        if (height !== trackHeight) stopLab();
        trackHeight = height;
        // Scroll and reverse the photographic pullback on the compositor.
        // Use the actual chapter edge so the notes can expand above it.
        try {
            const timeline = labTracks[0]?.timeline ?? chapterTimeline(lab, panels[3], height);
            const exposure = [],
                still = [],
                ring = [],
                glass = [];
            for (let i = 0; i <= 100; i += 2) {
                const offset = i / 100;
                const progress = 3 + offset;
                const rim = beaker(progress);
                const { entry, glow, plate, light } = pendantPose(progress, rim);
                glass.push({ offset, transform: glassPose(progress, rim) });
                exposure.push({ offset, opacity: entry });
                still.push({ offset, transform: plate });
                ring.push({ offset, opacity: glow, transform: light });
            }
            for (const [node, frames] of [
                [room, exposure],
                [poster, still],
                [halo, ring],
                [photos[2], glass],
            ]) {
                // A toolbar resize changes the crop during the gesture.
                // Keep the timeline attached and update its poses in place.
                const active = labTracks.find(track => track.effect.target === node);
                if (active) {
                    if (node !== room) active.effect.setKeyframes(frames);
                    continue;
                }
                const track = node.animate(frames, {
                    timeline,
                    // The beaker has a separate approach in the heat chapter.
                    fill: node === photos[2] ? 'forwards' : 'both',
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
    function positionPanels(distance) {
        const h = height;
        for (let i = 0; i < panels.length; i++) {
            const top = marks[i + 1] - distance;
            const ahead = clamp(top / h);
            const behind = i === 3 ? 0 : clamp(1 - (marks[i + 2] - distance) / h);
            const offset = behind - ahead;
            if (offset === offsets[i]) continue;
            offsets[i] = offset;
            const amount = 1 - ease(...window.fusePacing.panel, ahead + behind);
            const prior = amounts[i];
            if (!amount && prior === 0) continue;
            const style = panels[i].style;
            if (amount !== prior) style.opacity = amount;
            if (!nativeCopy)
                style.transform = 'translate3d(0,' + offset * h * window.fusePacing.lag + 'px,0)';
            const disabled = amount < 0.12;
            const wasDisabled = prior < 0.12;
            if (prior === undefined || disabled !== wasDisabled)
                style.pointerEvents = disabled ? 'none' : '';
            amounts[i] = amount;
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
        if (p === previous && distance === lastDistance && (!p || p === 4)) return p;
        // Prepare the lamp a chapter early, outside the hero's loading path.
        if (p > 2 && !pendant) prepareLab();
        if (p > 1 && !twinPhoto.src) {
            twinPhoto.src = story.querySelector('.compare').dataset.cup;
            cooled.src = story.querySelector('.compare').dataset.cooled;
        }
        // Progress holds at the article while expanded notes scroll.
        const moving = distance !== lastDistance || (!phone && (aimX !== lastX || aimY !== lastY));
        if (p !== previous) {
            if (!macroTracks.length) {
                exposures.forEach((show, i) => show(exposure(i, p - i - 1)));
                stageFade(ease(0.09, 0.8, p));
            }
            if (!labTracks.length && p <= 3.19) {
                roomFade(0);
                haloFade(0);
            }
            if (!touch) positionPanels(distance);
            previous = p;
            if ((!p || p > 3.68) && airVisible) {
                air.style.visibility = 'hidden';
                airVisible = false;
            }
        }
        if (!p) return p;
        if (distance !== lastDistance) {
            lastDistance = distance;
            if (p > 1) {
                compared = exposure(1, p - 2);
                showSecond(p < 2.9 ? compared : 0);
                // Clear water left from an earlier visit until the next draw.
                if (!compared) twinWater.style.visibility = 'hidden';
                placeSeam();
            } else showSecond(0);
            // Colour drains from the glass before the lamp takes over.
            cold = p > 2 ? ease(0.12, 0.96, progressAt(2, distance)) : 0;
            if (!macroTracks.length) cooledFade(cold);
        }
        // The photographs follow the document exactly. An idle tick or
        // a reversal can animate the steam, never rotate the coffee back.
        const offX = phone ? 0 : aimX * w * 0.013,
            offY = phone ? 0 : aimY * h * 0.013;
        const x = w * (phone ? 0.55 : 0.73) + offX;
        const y = h * (phone ? 0.29 : 0.47) + offY;
        // Ease pointer parallax out before the glass meets the fixed lamp.
        const drift = 1 - ease(2.65, 3, p);
        if (macroTracks.length) {
            if (!phone && (lastX !== aimX || lastY !== aimY)) {
                for (const node of macroPlanes)
                    node.style.translate =
                        offX + (node === twin ? counter : 0) + 'px ' + offY + 'px';
            }
            if (!phone && moving) {
                const shift = offX * drift + 'px ' + offY * drift + 'px';
                if (photos[2].style.translate !== shift) photos[2].style.translate = shift;
            }
        } else if (moving) {
            for (let i = 0; i < 2; i++) {
                if (p <= i + 0.11 || p >= i + 1.83) continue;
                const pose = closeup(i, moment(i, distance), x, y);
                photos[i].style.transform = pose;
                if (i) twin.style.transform = opposite(pose);
            }
        }
        lastX = aimX;
        lastY = aimY;
        const rim =
            p > 2.11 && (!labTracks.length || p < 3.69)
                ? beaker(p, offX * drift, offY * drift)
                : null;
        if (moving && rim && p < 3.69 && (p <= 3 ? !macroTracks.length : !labTracks.length))
            photos[2].style.transform = glassPose(p, rim);
        if (moving && rim && !labTracks.length && p > 3.19) {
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
            draw.frame(p, t, velocity, x, y, rim?.rx, rim?.ry, rim?.rim, cold);
        }
        return p;
    }
    return { mode, measure, viewport, paint, mirror, swirl: photos[1] };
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
    function frame(p, t, velocity, x, y, rx, ry, rim, cold) {
        ctx.clearRect(0, 0, w, h);
        const scale = Math.min(w, h) / 640;
        if (p < 1.6) {
            // The last grains leave the dissolved block and fly past the lens.
            const power = Math.min(1, p * 4, (1.6 - p) * 2.4);
            for (const [seed, depth, phase, z] of flecks) {
                const age = (seed + p * (0.5 + 0.35 * z) + t * 0.018) % 1;
                const near = 0.1 / (1.06 - age);
                const reach = (0.12 + 0.75 * depth) * near * Math.max(w, h);
                const angle = tau * phase + 0.16 * Math.sin(t * 0.4 + seed * 9);
                const r = (0.5 + 1.5 * z) * scale * (0.6 + 1.9 * near);
                ctx.globalAlpha = Math.min(1, age * 3) * (1 - age ** 6) * power * 0.85;
                ctx.fillStyle = z > 0.7 ? '#fff5e2' : '#e9cfa6';
                ctx.beginPath();
                ctx.arc(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, r, 0, tau);
                ctx.fill();
            }
        }
        if (p > 1.2 && p < 2.7) {
            const vortex = Math.max(0, Math.min(1, (p - 1.28) * 2.6));
            const power = Math.min(1, (p - 1.2) * 2, (2.7 - p) * 2.3);
            for (const [seed, depth, phase, z] of flecks) {
                const age = (seed + t * (0.065 + z * 0.1) + p * (0.44 + 0.17 * z)) % 1;
                const spin =
                    t * (0.12 + 0.28 * depth) + tau * (phase + 0.77 * p) + velocity * depth * 0.08;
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
            const power = Math.min(1, (p - 2.3) * 2, (3.68 - p) * 3) * (1 - 0.82 * cold);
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
                                    velocity * 0.028));
                const py = ry - rim * (age * 0.39);
                const r = rim * (0.021 + 0.058 * age);
                ctx.globalAlpha = 0.087 * Math.sin(Math.PI * age) * power;
                ctx.drawImage(haze, px - r, py - 2 * r, 2 * r, 4 * r);
            }
            // Swing the glint along the near rim, inside the photograph's
            // visible edge. A full lap left it floating beside the headline.
            const a = Math.PI * (0.32 + 0.2 * Math.sin(t * 0.32 + p * 3));
            ctx.globalAlpha = power * 0.8;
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
