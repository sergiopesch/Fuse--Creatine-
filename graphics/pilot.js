import { createShift, stations } from './pilot-run.js';
import { targets, controls } from './pilot-model.js';
import { setup, icon, num, portrait, who } from './pilot-ui.js';
import { createRadio } from './pilot-audio.js';
import { drawMacro } from './pilot-macro.js';

const $ = id => document.getElementById(id);
const key = 'fuse.shift.1';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const names = Object.fromEntries(stations.map(s => [s.id, s]));
const focus = el => el.focus({ preventScroll: true });
const goal =
    'Break up in 6 seconds or less. Leave at most 50 mg of clumps after 15 seconds in coffee.';
const text = (el, value) => {
    if (el.textContent !== value) el.textContent = value;
};
const caps = s => s[0].toUpperCase() + s.slice(1);
function report({ seconds, residue }) {
    return (
        '<div><strong>' +
        seconds.toFixed(1) +
        ' s</strong><span>Break-up · ≤ 6 s</span></div><div><strong>' +
        residue +
        ' mg</strong><span>Clumps · ≤ 50 mg</span></div>'
    );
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
        lens = $('p-macro'),
        slider = $('p-slider');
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

    // The photographic view remains usable before the first GPU frame and on
    // devices that cannot create a WebGL context.
    const pins = [
        [0.22, 0.65],
        [0.294, 0.53],
        [0.568, 0.434],
        [0.69, 0.364],
        [0.62, 0.6],
        [0.91, 0.49],
    ];
    function project(id, x, y, visible) {
        const stop = names[id];
        if (!stop) return;
        const mark = marks[stop.index];
        const w = stage.clientWidth,
            h = stage.clientHeight;
        const safe =
            visible &&
            x > 22 &&
            x < w - 22 &&
            y > 75 &&
            y < h - 85 &&
            !(x < Math.min(w * 0.45, 515) && y > h - 348 && !free);
        mark.hidden = !safe || !!s.station;
        if (!mark.hidden) {
            mark.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
            mark.classList.toggle('pin-left', x > w - 170);
        }
    }
    function flat() {
        if (mode === 'room') return;
        const w = stage.clientWidth,
            h = stage.clientHeight,
            unit = Math.max(w / 1.778, h);
        const stop = selected();
        const x = stop ? pins[stop.index][0] : 0.5;
        const offset = Math.min(0, Math.max(w - unit * 1.778, w * 0.56 - x * unit * 1.778));
        // Percentage positioning stays inside the photograph throughout
        // a portrait-to-landscape resize, including during the transition.
        const overflow = unit * 1.778 - w;
        $('skyline').style.backgroundPositionX =
            (overflow > 1 ? (-100 * offset) / overflow : 50) + '%';
        $('skyline').style.transformOrigin = x * 100 + '% 50%';
        for (const st of stations) {
            const [a, b] = pins[st.index];
            project(
                st.id,
                a * unit * 1.778 + offset,
                (b - 0.5) * unit + h / 2,
                w >= 700 || st.index === 2 || st.index === 3
            );
        }
    }
    function updateGuide() {
        text(
            $('p-guide'),
            mode === 'room'
                ? matchMedia('(pointer:coarse)').matches
                    ? 'Drag to look · Use the stick to walk'
                    : 'W A S D to move   ·   Drag to look   ·   Select a researcher'
                : mode === 'flat'
                  ? 'Station view · Choose a workspace'
                  : 'Choose a workstation'
        );
    }
    function focusView() {
        stage.classList.toggle('p-zoomed', zoomed);
        const label = zoomed ? 'Reduce instrument' : 'Enlarge instrument';
        $('p-zoom').setAttribute('aria-label', label);
        $('p-zoom').title = label;
        $('p-zoom').innerHTML = icon(zoomed ? 'shrink' : 'expand');
        floor?.pause(zoomed || document.hidden);
        drawn = 0;
    }
    function go(id, manual = false) {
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
        radio.say('ask' + caps(id));
    }
    function render() {
        const stop = selected(),
            active = names[s.active],
            next = current(),
            done = complete();
        const i = stop?.index ?? -1;
        const reportOpen = done && (!stop || stop.id === 'assay');
        const c = stop?.control;
        const lock = i < s.completed || s.active === s.station;
        stage.dataset.station = s.station || 'floor';
        stage.dataset.job = s.active || 'idle';
        stage.dataset.completed = s.completed;
        stage.classList.toggle('p-free', free);
        stage.classList.toggle('p-near', !!stop);
        stage.classList.toggle('p-finish', reportOpen);
        $('p-back').hidden = !stop;
        $('p-return').hidden = !free;
        $('p-panel').hidden = free;
        $('p-job').hidden = !active && !(free || (stop && i !== s.completed && !done));
        $('p-batch').textContent = 'Batch ' + num(s.run);
        $('p-section').textContent = reportOpen
            ? 'Simulated report'
            : stop
              ? 'Station ' + num(i + 1) + ' / 06'
              : 'Simulation';
        $('p-title').textContent = reportOpen
            ? s.result.pass
                ? 'Targets met.'
                : 'Refine the capsule.'
            : stop
              ? stop.name
              : s.completed || active
                ? 'On the lab floor.'
                : 'Build a FUSE capsule.';
        let copy = goal;
        if (reportOpen) copy = s.result.reason + ' ' + s.result.advice;
        else if (stop)
            copy =
                c?.help ||
                'Max measures break-up time and the mass still clumped after 15 seconds.';
        else if (s.completed || active)
            copy = active
                ? active.owner +
                  ' is working on ' +
                  active.name.toLowerCase() +
                  '. Visit any station to check the batch.'
                : next.owner + ' is ready at ' + next.name.toLowerCase() + '. ' + goal;
        text($('p-description'), copy);
        cam.hidden = !stop;
        $('p-setting').hidden = !c;
        if (c) {
            slider.min = c.min;
            slider.max = c.max;
            slider.step = c.step;
            slider.disabled = lock;
            $('p-label').textContent = c.label + (lock ? ' · Set' : '');
            slider.value = s.settings[c.id];
            value();
        }
        const readings = $('p-reading');
        readings.hidden = !reportOpen;
        if (reportOpen) readings.innerHTML = report(s.result);
        primary.disabled = false;
        let action;
        if (reportOpen) action = s.result.pass ? 'Test another batch' : 'Try another batch';
        else if (done) action = 'See report';
        else if (!stop || i !== s.completed)
            action = (active ? 'Watch ' : 'Go to ') + next.name.toLowerCase();
        else if (active) {
            action = 'Working';
            primary.disabled = true;
        } else action = stop.action;
        text(primary.firstElementChild, action);
        delegate.hidden = done && !reportOpen;
        text(delegate, reportOpen ? 'Compare batches' : s.auto ? 'Take over' : 'Auto-run');
        delegate.title = reportOpen
            ? 'Compare simulated batch reports'
            : s.auto
              ? 'Finish the current operation, then wait for my input'
              : 'Let the team run every remaining station with these settings';
        for (const st of stations) {
            const n = nav[st.index],
                mark = marks[st.index];
            n.classList.toggle('p-done', st.index < s.completed);
            n.classList.toggle('p-next', st === next);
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
            working = names[s.active],
            track = $('p-track');
        if (!$('p-job').hidden) {
            text(
                track.firstElementChild,
                complete() ? 'Batch report' : (working ? job.owner + ' · ' : 'Next · ') + job.name
            );
            text(
                track.querySelector('b'),
                working
                    ? Math.floor(s.phase * 100) + '%'
                    : complete()
                      ? 'View'
                      : num(s.completed + 1) + '/06'
            );
            track.style.setProperty('--p-pct', (working ? s.phase : 0) * 100 + '%');
        }
        if (!stop) return;
        const running = stop === working,
            p = running ? s.phase : Number(stop.index < s.completed);
        if (running)
            text(primary.firstElementChild, stop.action + ' · ' + Math.floor(p * 100) + '%');
        primary.style.setProperty('--p-pct', (running ? p * 100 : 0) + '%');
        const cfg = s.settings;
        const readings = {
            grain: (3 * Math.min(1, p * 1.14)).toFixed(2) + ' g',
            blend: Math.round(cfg.blend * p) + ' s · ' + cfg.blend / 5 + '×',
            press:
                p === 1
                    ? cfg.press + ' MPa peak'
                    : (running
                          ? Math.round(
                                cfg.press *
                                    Math.min(
                                        1,
                                        Math.max(0, Math.min((p - 0.18) * 4, (0.88 - p) * 5))
                                    )
                            )
                          : 0) + ' MPa',
            heat:
                p === 1
                    ? s.sample.temperature.toFixed(1) + ' °C'
                    : Math.round(21 + (cfg.heat - 21) * Math.min(1, p * 1.1)) + ' °C',
            stir:
                s.wet.toFixed(1) +
                ' s · ' +
                (s.sample.broken
                    ? 'Split at ' + s.result.seconds.toFixed(1) + ' s'
                    : s.wet
                      ? 'Intact'
                      : 'Ready'),
            assay: complete()
                ? s.result.residue + ' mg'
                : running
                  ? 'Scanning · ' + Math.floor(100 * p) + '%'
                  : s.completed === 5
                    ? 'Sample ready'
                    : 'Awaiting sample',
        };
        text($('p-sensor'), readings[stop.id]);
    }
    function begin(auto) {
        if (!shift.start(auto)) return;
        radio.say(s.active);
        last = performance.now();
        save();
        render();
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
        radio.say(complete() ? verdict : id + 'Done');
        save();
        render();
        notice(complete() ? r.reason : names[id].name + ' complete. Next, ' + current().name);
    }
    function repeat(record) {
        if (!shift.repeat(record)) return;
        save();
        go(record.result.adjust || 'grain');
        notice(
            'Batch ' + s.run + ' copies batch ' + record.run + '. Change a setting before starting.'
        );
    }
    primary.onclick = () => {
        if (complete()) {
            if (!s.station || s.station === 'assay') repeat(s.history.at(-1));
            else go('assay');
        } else if (selected() !== current()) go(current().id);
        else begin(false);
    };
    delegate.onclick = () => {
        if (complete()) openLog();
        else if (s.active) {
            s.auto = !s.auto;
            save();
            render();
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
    $('p-track').onclick = () => go(current()?.id || 'assay');
    $('p-return').onclick = $('p-back').onclick = () => go(null);
    $('p-zoom').onclick = () => {
        zoomed = !zoomed;
        focusView();
    };
    function openLog() {
        const rows = s.history
            .slice()
            .reverse()
            .map(r => {
                const { settings, run, result } = r;
                const previous = s.history.find(h => h.run === run - 1);
                return `<section><div class="p-row"><h3>Batch ${num(run)}</h3><b>${result.pass ? 'Targets met' : 'Revise'}</b></div>
      <div class="p-results">${report(result)}</div>
      <p>${controls.map(c => `<span class="${previous && previous.settings[c.id] !== settings[c.id] ? 'diff' : ''}">${c.label} ${settings[c.id]} ${c.unit}</span>`).join(' · ')}</p>
      <p>${result.advice}</p>
      ${complete() ? '<button class="p-reuse" data-run="' + run + '">Use these settings ' + icon('arrow') + '</button>' : ''}</section>`;
            })
            .join('');
        $('p-pages').innerHTML = `
      <section><h3>Screen a prototype</h3><p>${goal}</p>
      <p>Set up any station in advance. Each operation locks its setting. Run one step yourself or let the team handle the remaining steps while you explore.</p>
      <p>Drag to look and use WASD, the arrow keys or the thumbstick to move. Select a researcher to hear their advice. Esc returns to the floor.</p></section>
      <section><h3>On shift</h3>${[
          ...stations,
          { id: 'pipette', owner: 'Pipette', name: 'Sample transfer' },
      ]
          .map(st => {
              const id = st.owner.toLowerCase();
              return `<button class="p-worker" data-person="${id}"><img alt="" src="${portrait(id)}"><span>${who[id][0]}<small>${who[id][1]} · ${st.name}</small></span>${icon('arrow')}</button>`;
          })
          .join('')}</section>
      ${rows || '<section><h3>Batch history</h3><p>Complete a scan to save your first readings here.</p></section>'}
      <section><h3>About the model</h3><p>This is a simulation. The sample is 3 g of creatine monohydrate. The model tracks material in the square, loose clumps and the dispersed fraction. The square can break apart and still leave clumps.</p>
      <p>The test clock starts on contact. Dry blending is accelerated. The targets and rates are illustrative. Dispersal alone cannot establish solubility, flavour or product performance.</p>
      <p>Up to ten reports are kept in this tab. Orange values changed from the previous run. The crew and voices are fictional.</p>
      <a href="/research-lab?view=bench">Visit the original six-trial bench ↗</a></section>`;
        log.showModal();
        log.scrollTop = 0;
    }
    $('openRecord').onclick = openLog;
    $('p-close').onclick = () => log.close();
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
        radio.update(now);
        if (
            !cam.hidden &&
            (!drawn || now - drawn >= (reduced.matches ? 240 : s.active ? 32 : 66))
        ) {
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
        floor?.pause(zoomed || document.hidden);
    });
    function fallback() {
        mode = stage.dataset.view = 'flat';
        s.acoustics = null;
        free = false;
        floor?.dispose();
        floor = null;
        render();
    }
    render();
    requestAnimationFrame(frame);
    import('/js/generated/pilot-floor.js')
        .then(async ({ mountFloor }) => {
            floor = await mountFloor($('labScene'), {
                state: s,
                project,
                person,
                loss: fallback,
                free: () => go(null, true),
            });
            mode = stage.dataset.view = 'room';
            if (cameraMoved && !free) floor.go(s.station);
            floor.pause(document.hidden || zoomed);
            render();
        })
        .catch(fallback);
}
