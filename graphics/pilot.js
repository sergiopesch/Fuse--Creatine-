import { createShift, stations } from './pilot-run.js';
import { targets, controls } from './pilot-model.js';
import { setup, icon, num, who, portrait, benchNote } from './pilot-ui.js';
import { createRadio, advice } from './pilot-audio.js';
import { createMarkers } from './pilot-markers.js';
import { bookPages, findings, inspectBatches } from './pilot-book.js';
import { actionTitle, movement, sensorReading } from './pilot-cycle.js';
import { drawMacro } from './pilot-macro.js';
import { still as reduced } from './motion-choice.js';

const $ = id => document.getElementById(id);
const key = 'fuse.shift.1';
/* global FLOOR_CODE -- the build lists the floor and its shared runtime */
const floorCode = FLOOR_CODE;
const names = Object.fromEntries(stations.map(s => [s.id, s]));
const focus = el => el.focus({ preventScroll: true });
const goal = `Let’s press 3 g of creatine. Can it break up in coffee within ${targets.seconds} s and leave at most ${targets.residue} mg in clumps at ${targets.window} s?`;
const text = (el, value) => {
    if (el.textContent !== value) el.textContent = value;
};

function report({ seconds, residue }) {
    return `<div data-met="${seconds <= targets.seconds}"><strong>${seconds.toFixed(1)} s</strong><span>Break-up · ≤ ${targets.seconds} s</span></div>
        <div data-met="${residue <= targets.residue}"><strong>${residue} mg</strong><span>Clumps at ${targets.window} s · ≤ ${targets.residue} mg</span></div>`;
}
function load() {
    try {
        return JSON.parse(sessionStorage.getItem(key));
    } catch {
        return null;
    }
}
export function mount() {
    setup();
    const shift = createShift(load());
    const { state: s } = shift;
    const save = () => {
        try {
            sessionStorage.setItem(key, shift.serialize());
        } catch {
            /* Private tab */
        }
    };
    const radio = createRadio(s);
    const stage = $('world-main'),
        log = $('p-log'),
        cam = $('p-camera'),
        description = $('p-description'),
        lens = $('p-macro'),
        slider = $('p-slider');
    // On a phone the instrument is a close-up the visitor opens. Keep the
    // simulation clock running while the preview canvas is out of sight.
    const compact = matchMedia('(max-width: 760px), (max-height: 610px)');
    compact.addEventListener('change', () => {
        drawn = 0;
    });
    const nav = Array.from(document.querySelectorAll('#p-floor-nav button'));
    const marks = Array.from(document.querySelectorAll('.p-pin'));
    const primary = $('p-primary'),
        delegate = $('p-delegate');
    let floor,
        free = false,
        zoomed = false,
        mode = 'starting',
        last = performance.now(),
        drawn = 0,
        lastSave = 0;
    let cameraMoved = false;
    const complete = () => s.completed === stations.length;
    const current = () => stations[s.completed];
    const selected = () => names[s.station];
    const notice = msg => text($('p-notice'), msg);

    const markers = createMarkers(stage, s, marks);
    const track = $('p-track');
    const follow = $('p-follow');
    let following = false;
    const flat = () => {
        if (mode !== 'room') markers.flat();
        else stage.classList.remove('p-answering');
    };
    const canFollow = () => s.auto && !!s.active;
    function followMode(value) {
        following = value && canFollow();
        follow.hidden = !canFollow();
        text(follow, following ? 'Following' : 'Follow');
        if (canFollow()) {
            track.setAttribute('aria-pressed', String(following));
            track.title = following
                ? 'Stay at this station'
                : 'Follow the sample through each station';
        } else {
            track.removeAttribute('aria-pressed');
            track.title = 'Visit the current station';
        }
    }
    function updateGuide() {
        text(
            $('p-guide'),
            mode === 'room'
                ? matchMedia('(pointer:coarse)').matches
                    ? 'Drag to look · Use the stick to walk'
                    : free
                      ? 'Look at a station and press E to inspect'
                      : 'W A S D to move   ·   Drag to look   ·   Select a researcher'
                : mode === 'flat'
                  ? 'Station view · Choose a workspace'
                  : 'Scroll through the stations, or choose one'
        );
    }
    function focusView() {
        stage.classList.toggle('p-zoomed', zoomed);
        const label = zoomed ? 'Reduce instrument' : 'Enlarge instrument';
        $('p-zoom').setAttribute('aria-label', label);
        $('p-zoom').title = label;
        $('p-zoom').innerHTML = icon(zoomed ? 'shrink' : 'expand');
        floor?.pause(zoomed || log.open || document.hidden);
        drawn = 0;
    }
    function go(id, manual = false, linked = false) {
        followMode(linked);
        markers.clear();
        s.station = id;
        free = manual;
        cameraMoved = true;
        zoomed = false;
        focusView();
        render();
        if (!manual) floor?.go(id);
        if (id) notice(names[id].name + ' with ' + names[id].owner);
        else notice('Lab floor');
    }
    function person(id) {
        if (!who[id]) return;
        if (id === 'pipette') {
            if (current()) go(current().id);
            else go('assay');
            return;
        }
        const station = stations.find(st => st.owner.toLowerCase() === id);
        if (station && s.station !== station.id) go(station.id);
        radio.say(advice(id, s.settings));
        floor?.answer();
        flat();
    }
    function render() {
        const stop = selected(),
            active = names[s.active],
            next = current(),
            done = complete();
        const i = stop?.index ?? -1;
        const reportOpen = done && (!stop || stop.id === 'assay');
        const previous = s.history.at(done ? -2 : -1);
        const c = stop?.control;
        const lock = i < s.completed || s.active === s.station;
        followMode(following);
        stage.dataset.station = s.station || 'floor';
        stage.dataset.job = s.active || 'idle';
        stage.dataset.completed = s.completed;
        stage.classList.toggle('p-free', free);
        stage.classList.toggle('p-running', !!active && stop === active);
        stage.classList.toggle('p-near', !!stop);
        stage.classList.toggle('p-finish', reportOpen);
        $('p-back').hidden = !stop;
        $('p-return').hidden = !free;
        $('p-panel').hidden = free;
        $('p-job').hidden = !active && !(free || (stop && i !== s.completed && !done));
        $('p-batch').textContent = 'Batch ' + num(s.run);
        $('p-section').textContent = reportOpen
            ? previous
                ? 'Simulation vs batch ' + num(previous.run)
                : 'Simulated report'
            : stop
              ? num(i + 1) + ' / 06'
              : 'Simulation';
        const ask = $('p-ask');
        ask.hidden = !stop || reportOpen;
        if (!ask.hidden) {
            const id = stop.owner.toLowerCase();
            ask.firstElementChild.src = portrait(id);
            text(ask.lastElementChild, 'Ask ' + stop.owner);
            ask.onclick = () => person(id);
        }
        const title = $('p-title');
        const start = !stop && !active && !s.completed;
        stage.classList.toggle('p-intro', start);
        if (start)
            title.innerHTML = previous ? 'Test a new <em>batch.</em>' : 'Six <em>seconds.</em>';
        else
            title.textContent = reportOpen
                ? s.result.pass
                    ? 'Targets met.'
                    : 'Adjust the batch.'
                : stop
                  ? stop.name
                  : active
                    ? active.name
                    : next.name;
        const brief = previous
            ? 'Change one setting and compare the two batches.'
            : 'Can a 3 g creatine block break up in hot coffee that fast?';
        text(description, reportOpen ? findings(s) : start ? brief : benchNote(s, stop || next));
        cam.hidden = !stop;
        $('p-setting').hidden = !c;
        if (c) {
            slider.min = c.min;
            slider.max = c.max;
            slider.step = c.step;
            slider.disabled = lock;
            slider.value = s.settings[c.id];
            value();
        }
        const readings = $('p-reading');
        readings.hidden = !reportOpen;
        if (reportOpen) readings.innerHTML = report(s.result);
        primary.disabled = false;
        let action;
        if (reportOpen) {
            const control = controls.find(c => c.id === s.result.adjust);
            action = control ? 'Try ' + s.result.value + ' ' + control.unit : 'Test another batch';
        } else if (done) action = 'See report';
        else if (start) action = 'Manual';
        else if (!stop || i !== s.completed)
            action = (active ? 'Watch ' : 'Go to ') + next.name.toLowerCase();
        else if (active) {
            action = 'Working';
            primary.disabled = true;
        } else action = stop.action;
        text(primary.firstElementChild, action);
        primary.title = start ? 'Start at the scales and run each step yourself' : '';
        delegate.hidden = done && !reportOpen;
        const actions = delegate.parentElement;
        if (start && actions.firstElementChild !== delegate) actions.prepend(delegate);
        if (!start && actions.firstElementChild !== primary) actions.prepend(primary);
        text(
            delegate.firstElementChild,
            start
                ? 'Follow batch'
                : reportOpen
                  ? previous
                      ? 'Compare batches'
                      : 'Review settings'
                  : s.auto
                    ? 'Take over'
                    : 'Auto-run'
        );
        delegate.title = reportOpen
            ? 'Review simulated batch reports'
            : s.auto
              ? 'Finish the current operation, then wait for my input'
              : 'Let the team run every remaining station with these settings';
        for (const st of stations) {
            const n = nav[st.index],
                mark = marks[st.index];
            n.classList.toggle('p-done', st.index < s.completed);
            n.classList.toggle('p-next', st === next);
            n.style.removeProperty('--p-progress');
            n.setAttribute('aria-pressed', String(st === stop));
            n.title = st.name + ' · ' + st.owner + (st.index < s.completed ? ' · Complete' : '');
            mark.classList.toggle('p-next', st === next);
            if (stop) mark.hidden = true;
        }
        tickUI();
        updateGuide();
        flat();
        floor?.set(s);
        drawn = 0;
    }
    function value() {
        const c = selected().control;
        const before = s.history.at(complete() ? -2 : -1)?.settings[c.id];
        const changed = before !== undefined && before !== s.settings[c.id];
        const name = c.id === 'press' && changed ? 'Pressure' : c.label;
        text($('p-label'), changed ? `${name} (was ${before} ${c.unit})` : name);
        const label = s.settings[c.id] + ' ' + c.unit;
        text($('p-value'), label);
        slider.setAttribute('aria-valuetext', label);
        slider.style.setProperty(
            '--p-fill',
            (100 * (s.settings[c.id] - c.min)) / (c.max - c.min) + '%'
        );
    }
    function tickUI() {
        const stop = selected(),
            job = current(),
            working = names[s.active];
        if (!$('p-job').hidden) {
            text(
                track.firstElementChild,
                complete() ? 'Batch report' : (working ? job.owner + ' · ' : 'Next · ') + job.name
            );
            text(
                track.querySelector('b'),
                working && !following
                    ? Math.floor(s.phase * 100) + '%'
                    : complete()
                      ? 'View'
                      : num(s.completed + 1) + '/06'
            );
            if (working) {
                nav[working.index].style.setProperty('--p-progress', s.phase.toFixed(4));
            }
        }
        if (working && (!stop || stop === working)) text(description, benchNote(s, working));
        if (!stop) return;
        const running = stop === working,
            p = running ? s.phase : Number(stop.index < s.completed);
        const cycle = movement(s);
        // A quick split can still leave clumps. Introduce the independent
        // limit with the reader and withhold the mass until the sweep ends.
        const signal = sensorReading(s, stop, p, cycle);
        const reading =
            running && stop.id === 'assay'
                ? signal + ' · Limit ' + targets.residue + ' mg'
                : signal;
        if (running) {
            text($('p-title'), actionTitle(s, cycle));
            text($('p-live'), reading);
        }
        text($('p-sensor'), reading);
    }
    function trackSample() {
        save();
        if (s.auto && s.station !== s.active) go(s.active, false, true);
        else {
            followMode(s.auto);
            render();
        }
    }
    function begin(auto) {
        if (!shift.start(auto)) return;
        radio.say(s.active === 'grain' && s.history.length ? 'retry' : s.active);
        last = performance.now();
        trackSample();
    }
    function finish(id) {
        const r = s.result;
        const verdict = r.pass
            ? 'pass'
            : r.seconds <= targets.seconds
              ? 'miss'
              : r.residue <= targets.residue
                ? 'slow'
                : 'both';
        radio.say(complete() ? verdict : id === 'stir' && s.auto ? 'sampleReady' : id + 'Done');
        save();
        if (following && !zoomed && (s.active || s.station !== 'assay'))
            go(s.active || 'assay', false, true);
        else render();
        if (complete() && log.open) refreshBook();
        notice(complete() ? r.reason : names[id].name + ' complete. Next, ' + current().name);
    }
    function repeat(record, suggested = false) {
        if (!shift.repeat(record)) return;
        const { adjust, value } = record.result;
        const changed = suggested && adjust && shift.configure(adjust, value);
        save();
        go(changed ? adjust : 'grain');
        notice(
            'Batch ' +
                s.run +
                ' uses batch ' +
                record.run +
                (changed ? ' with one new setting.' : ' settings.')
        );
        if (changed) focus(slider);
    }
    primary.onclick = () => {
        if (complete()) {
            if (!s.station || s.station === 'assay') repeat(s.history.at(-1), true);
            else go('assay');
        } else if (selected() !== current()) go(current().id);
        else begin(false);
    };
    delegate.onclick = () => {
        if (complete()) openLog();
        else if (s.active) {
            s.auto = !s.auto;
            trackSample();
        } else begin(true);
    };
    slider.oninput = () => {
        if (shift.configure(s.station, +slider.value)) {
            value();
            tickUI();
            drawn = 0;
            floor?.set(s);
        }
    };
    slider.onchange = save;
    for (const button of [...nav, ...marks]) button.onclick = () => go(button.dataset.stop);
    // One turn of the wheel or one swipe moves one station along the batch.
    // A trackpad keeps sending small deltas after the gesture, so wait for a
    // pause before the next step.
    const route = [null, ...stations.map(st => st.id)];
    function step(direction) {
        const next = route.indexOf(s.station ?? null) + direction;
        if (free || zoomed || log.open || mode === 'starting' || !(next in route)) return;
        go(route[next]);
    }
    let rolled = 0,
        rolledAt = -Infinity,
        steppedAt = -Infinity;
    stage.addEventListener(
        'wheel',
        e => {
            if (e.ctrlKey || e.metaKey || free || zoomed) return;
            e.preventDefault();
            const now = e.timeStamp;
            const paused = now - rolledAt > 140;
            rolledAt = now;
            if (paused || Math.sign(e.deltaY) !== Math.sign(rolled)) rolled = 0;
            const settling = now - steppedAt < (paused ? 260 : 900);
            if (settling || !e.deltaY) return;
            rolled += e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * 40;
            if (Math.abs(rolled) < 48) return;
            steppedAt = now;
            step(Math.sign(rolled));
            rolled = 0;
        },
        { passive: false }
    );
    // In the live room a drag looks around. Swipe the panel and the station
    // bar there, or anywhere on the still.
    let swipe;
    stage.addEventListener('pointerdown', e => {
        const held = e.target.closest('input,#p-stick,dialog');
        const looking = mode === 'room' && e.target.id === 'labScene';
        swipe = e.pointerType !== 'touch' || held || looking ? null : [e.clientX, e.clientY];
    });
    stage.addEventListener('pointerup', e => {
        if (!swipe) return;
        const dx = e.clientX - swipe[0];
        const dy = e.clientY - swipe[1];
        swipe = null;
        if (Math.abs(dx) > 44 && Math.abs(dx) > 1.6 * Math.abs(dy)) step(-Math.sign(dx));
    });
    track.onclick = () => {
        if (following) followMode(false);
        else go(current()?.id || 'assay', false, canFollow());
    };
    $('p-return').onclick = $('p-back').onclick = () => go(null);
    $('p-zoom').onclick = () => {
        zoomed = !zoomed;
        if (zoomed) followMode(false);
        focusView();
    };
    function refreshBook() {
        const previous = document.activeElement?.dataset.person;
        const pages = $('p-pages');
        pages.innerHTML = bookPages(s, goal);
        inspectBatches(pages, s);
        if (previous && who[previous]) {
            const personBtn = log.querySelector('[data-person="' + previous + '"]');
            personBtn.focus();
            personBtn.scrollIntoView({ block: 'nearest' });
        }
    }
    function openLog() {
        refreshBook();
        floor?.pause(true);
        log.showModal();
        log.scrollTop = 0;
    }
    $('openRecord').onclick = openLog;
    $('p-close').onclick = () => log.close();
    log.onclose = () => floor?.pause(document.hidden || zoomed);
    log.onclick = e => {
        const personBtn = e.target.closest('[data-person]'),
            reuse = e.target.closest('[data-run]');
        if (personBtn || reuse) {
            log.close();
            if (personBtn) person(personBtn.dataset.person);
            else repeat(s.history.find(h => h.run === Number(reuse.dataset.run)));
            focus(primary.disabled ? $('p-back') : primary);
        } else if (e.target === log && e.clientX < log.getBoundingClientRect().left) log.close();
    };
    document.addEventListener('keydown', e => {
        if (log.open || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (free && e.code === 'KeyE' && !e.repeat && markers.nearby()) {
            go(markers.nearby());
            focus(slider.disabled || $('p-setting').hidden ? $('p-back') : slider);
        }
        if (e.key === 'Escape') {
            if (zoomed) {
                zoomed = false;
                focusView();
            } else if (free || s.station) {
                go(null);
                focus(nav[0]);
            }
        }
        if (/^[1-6]$/.test(e.key) && e.target !== slider) go(stations[Number(e.key) - 1].id);
    });
    const wide = $('wideView');
    if (!document.fullscreenEnabled) wide.hidden = true;
    wide.onclick = async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
        } catch {
            notice('Full screen is unavailable in this window.');
        }
    };
    document.addEventListener('fullscreenchange', () => {
        wide.innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand');
        wide.setAttribute(
            'aria-label',
            (wide.title = document.fullscreenElement ? 'Exit full screen' : 'Full screen')
        );
    });
    const stick = $('p-stick');
    const steer = e => {
        if (!stick.hasPointerCapture(e.pointerId)) return;
        const r = stick.getBoundingClientRect();
        const dx = (e.clientX - r.left - r.width / 2) / (r.width * 0.32),
            dy = (e.clientY - r.top - r.height / 2) / (r.height * 0.32);
        const limit = Math.max(1, Math.hypot(dx, dy));
        stick.firstElementChild.style.transform =
            'translate(' + (dx / limit) * 78 + '%,' + (dy / limit) * 78 + '%)';
        floor?.move(dx / limit, -dy / limit);
    };
    stick.onpointerdown = e => {
        stick.setPointerCapture(e.pointerId);
        steer(e);
    };
    stick.onpointermove = steer;
    stick.onlostpointercapture = () => {
        stick.firstElementChild.style.transform = '';
        floor?.move(0, 0);
    };
    const observer = new ResizeObserver(() => {
        markers.resize();
        drawn = 0;
        flat();
        updateGuide();
    });
    observer.observe(stage);
    observer.observe(cam);
    function frame(now) {
        const dt = (now - last) / 1000;
        last = now;
        if (s.active && !document.hidden) {
            const finished = shift.advance(dt);
            if (finished) finish(finished);
            else {
                tickUI();
                if (now - lastSave > 1000) {
                    lastSave = now;
                    save();
                }
            }
        }
        const speaking = s.call;
        radio.update(now);
        // A reduced-motion floor draws on demand, including the return
        // from a conversation once the last caption clears.
        if (speaking && !s.call) {
            floor?.set(s);
            flat();
        }
        const steam = s.completed >= 4 && (s.station === 'heat' || s.station === 'stir');
        const interval = s.active
            ? reduced.matches
                ? 240
                : 32
            : steam && !reduced.matches
              ? 66
              : 450;
        const showInstrument =
            zoomed ||
            (!stage.classList.contains('p-finish') &&
                (mode === 'room'
                    ? !compact.matches && !stage.classList.contains('p-running')
                    : !compact.matches || !stage.classList.contains('p-answering')));
        if (showInstrument && !cam.hidden && !log.open && (!drawn || now - drawn >= interval)) {
            const w = Math.min(
                3840,
                Math.round(cam.clientWidth * Math.min(3, devicePixelRatio || 1))
            );
            const h = Math.round(w / 1.65);
            if (w > 0) {
                if (lens.width !== w) {
                    lens.width = w;
                    lens.height = h;
                }
                drawMacro(lens, s, reduced.matches ? 0 : now * 0.001);
                drawn = now;
            }
        }
        requestAnimationFrame(frame);
    }
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => {
        last = performance.now();
        if (document.hidden) save();
        else flat(); // Hiding the tab can end an answer between animation frames.
        floor?.pause(zoomed || log.open || document.hidden);
    });
    // A tab can opt out before Three.js, the GPU and the cast are requested.
    // Switching views preserves the open station, recipe and running clock.
    const preference = 'fuse.floor';
    const change = $('p-change-view');
    function quality() {
        const live = mode === 'room';
        $('p-graphics').hidden = mode === 'starting';
        text(
            $('p-quality'),
            live
                ? 'Walk freely in the live room. Station view uses less power and keeps every experiment available.'
                : 'Station view uses stills from the room with live instruments. Walking requires WebGL 2.'
        );
        text(change, live ? 'Use station view' : 'Enable walking');
    }
    function fallback() {
        mode = stage.dataset.view = 'flat';
        s.acoustics = null;
        free = false;
        floor?.dispose();
        floor = null;
        quality();
        render();
    }
    let modelsWarmed = false,
        portraitsWarmed = false;
    const asset = { rel: 'preload', as: 'fetch', crossOrigin: 'anonymous' };
    const hint = (href, options) =>
        document.head.append(Object.assign(document.createElement('link'), { href, ...options }));
    async function enter() {
        mode = 'starting';
        quality();
        const canvas = $('labScene');
        try {
            const gl = canvas.getContext('webgl2', {
                alpha: false,
                antialias: false,
                powerPreference: 'high-performance',
            });
            if (!gl || gl.isContextLost()) throw new Error('No available GPU');
            // Once walking is confirmed, overlap the two model transfers
            // with the renderer download. Fetch mode matches models.js.
            if (!modelsWarmed && typeof DecompressionStream !== 'undefined') {
                modelsWarmed = true;
                // Each file names the next one it needs, which costs a round
                // trip every time. Ask for the whole chain at once.
                for (const file of floorCode) hint(file, { rel: 'modulepreload' });
                for (const file of ['/assets/lab/team.bin', '/assets/models/fuse.bin'])
                    hint(file, asset);
                for (const file of ['drape', 'portraits/mattes'])
                    hint('/assets/lab/' + file + '.webp', { ...asset, as: 'image' });
            }
            const { mountFloor } = await import('/js/generated/pilot-floor.js');
            // The model names its portraits only once it is unpacked. Request
            // them now that the code has arrived, so they never delay it.
            // Browsers without canParse (Safari 16) load them as images and
            // would fetch each one twice.
            if (!portraitsWarmed && URL.canParse) {
                portraitsWarmed = true;
                for (const id of ['mira', 'theo', 'ava', 'max', 'nina', 'jules'])
                    hint('/assets/lab/portraits/' + id + '.webp', {
                        ...asset,
                        fetchPriority: 'low',
                    });
            }
            floor = await mountFloor(canvas, {
                state: s,
                following: () => following,
                project: markers.project,
                person,
                loss: fallback,
                free: () => go(null, true),
            });
            mode = stage.dataset.view = 'room';
            if (cameraMoved && !free) floor.go(s.station);
            if (s.call?.startsWith('ask') && s.talking === selected()?.owner.toLowerCase())
                floor.answer();
            floor.pause(document.hidden || zoomed || log.open);
            quality();
            render();
        } catch {
            fallback();
            text(
                $('p-quality'),
                'Walking is unavailable on this device. The instruments and experiments are still live.'
            );
            change.hidden = true;
        }
    }
    change.onclick = () => {
        const simplify = mode === 'room';
        try {
            sessionStorage.setItem(preference, simplify ? 'flat' : 'room');
        } catch {
            /* Private tab */
        }
        log.close();
        if (simplify) fallback();
        else enter();
    };
    let choice;
    try {
        choice = sessionStorage.getItem(preference);
    } catch {
        /* Private tab */
    }
    render();
    requestAnimationFrame(frame);
    if (choice === 'flat' || (!choice && navigator.connection?.saveData)) fallback();
    else enter();
}
