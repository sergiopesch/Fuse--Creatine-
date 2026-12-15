import { stations } from './pilot-run.js';
import { controls, sample, targets } from './pilot-model.js';
import { icon, num, portrait, who } from './pilot-ui.js';

const metrics = [
    { id: 'seconds', name: 'Break-up', digits: 1, unit: 's', better: 'faster', worse: 'slower' },
    { id: 'residue', name: 'Clumps at 15 s', digits: 0, unit: 'mg', better: 'less', worse: 'more' },
];
// Only the goal and the written advice are free text. createShift validates
// run numbers and settings and recomputes all readings from those inputs.
const escapeText = value =>
    String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// The latest result and all earlier readings are also available as text.
// Fit each line to its own range, keeping the target visible even if every
// batch is above or below it. Earlier batches always run left to right.
function trace(values, limit) {
    if (values.length < 3) return '';
    const low = Math.min(limit, ...values);
    const high = Math.max(limit, ...values);
    const y = value => (high === low ? 22 : 38 - (32 * (value - low)) / (high - low));
    const x = i => 6 + (148 * i) / (values.length - 1);
    const points = values.map((v, i) => x(i) + ',' + y(v));
    return `<svg class="log-trace" aria-hidden="true" viewBox="0 0 160 44">
        <path d="M1 ${y(limit)}H159" stroke-dasharray="3 5" />
        <polyline points="${points.join(' ')}"/>
        ${values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${i === values.length - 1 ? 4 : 2.5}"/>`).join('')}
    </svg>`;
}

function difference(metric, last, previous) {
    if (previous === undefined || last === previous) return '';
    const { digits, unit, better, worse } = metric;
    return `${Math.abs(last - previous).toFixed(digits)} ${unit} ${last < previous ? better : worse}`;
}

function changes(settings, previous) {
    return controls.filter(c => previous && settings[c.id] !== previous.settings[c.id]);
}

export function findings({ history, settings, result }) {
    const previous = history.at(-2);
    if (!previous) return result.reason + ' ' + result.advice;
    const changed = changes(settings, previous);
    if (!changed.length)
        return 'Same settings, same readings. Change one setting to test its effect.';
    let setup = `We changed ${changed.length} settings.`;
    if (changed.length === 1) {
        const { id, unit, label } = changed[0];
        const name = id === 'press' ? 'Pressure' : label;
        setup = `${name} went from ${previous.settings[id]} to ${settings[id]} ${unit}.`;
    }
    const [time, mass] = metrics.map(m => difference(m, result[m.id], previous.result[m.id]));
    const split = time ? `Break-up was ${time}.` : 'Break-up time held steady.';
    const clumps = mass ? `We saw ${mass} in clumps.` : 'Clump mass held steady.';
    return `${setup} ${split} ${clumps}`;
}

function reading(history, metric, reference) {
    const { id, name, unit, digits } = metric;
    const values = history.map(row => row.result[id]);
    const last = values.at(-1);
    const limit = targets[id];
    const previous = reference?.result[id];
    const delta = difference(metric, last, previous) || (previous !== undefined ? 'Unchanged' : '');
    return `<div>
        <span>${name}</span>
        <strong>${last.toFixed(digits)} <small>${unit}</small></strong>
        <span class="log-limit">${last > limit ? 'Above' : 'Within'} ${limit} ${unit}</span>
        ${trace(values, limit)}
        ${delta ? `<span class="log-delta">${delta}</span>` : ''}
    </div>`;
}

function recipe(row, previous, canRepeat) {
    const { settings, result, run } = row;
    const changed = changes(settings, previous);
    const adjustment = controls.find(c => c.id === result.adjust);
    const trial =
        adjustment && Number.isFinite(result.value)
            ? `<span class="log-trial">Set ${adjustment.label.toLowerCase()} to ${result.value} ${adjustment.unit}.</span>`
            : '';
    const fields = controls.map(c => {
        const difference = changed.includes(c)
            ? `<span class="log-change"><span class="p-read">From </span>${previous.settings[c.id]} <span aria-hidden="true">→ </span><span class="p-read">to </span></span>`
            : '';
        return `<div><dt>${c.label}</dt><dd>${difference}${settings[c.id]} ${c.unit}</dd></div>`;
    });
    return `${previous && !changed.length ? `<p>Same settings as batch ${num(previous.run)}.</p>` : ''}
        <dl class="log-settings">${fields.join('')}</dl>
        <p>${escapeText(result.advice)} ${trial}</p>
        ${canRepeat ? `<button class="p-reuse" data-run="${run}">Reuse batch ${num(run)} settings ${icon('arrow')}</button>` : ''}`;
}

// The replay is derived exclusively from completed settings. While a new
// batch runs, the book must never reveal its future measurements.
function comparison(history, rows, canRepeat) {
    const reference = rows.at(-2);
    const last = history.at(-1);

    const changed = changes(last.settings, reference);
    const control = changed.length === 1 ? changed[0] : null;
    const title = control
        ? control.label
        : reference
          ? changed.length
              ? `${changed.length} settings changed together`
              : 'Identical settings'
          : 'What stays together in the cup?';
    return `<div class="log-readings">${metrics.map(m => reading(history, m, reference)).join('')}</div>
        ${history.length >= 3 ? `<small>Batch ${num(history[0].run)} to ${num(last.run)} · Dashed lines mark the targets.</small>` : ''}
        <div class="log-replay">
        <div class="log-subject">${title}</div>
        <div class="log-pair">${rows
            .map(
                row => `
            <div class="log-sample">
                <div>${reference ? `Batch ${num(row.run)}` : ''}${control ? `<strong>${row.settings[control.id]} ${control.unit}</strong>` : ''}</div>
                <canvas aria-hidden="true" width="360" height="360"></canvas>
                <span></span><small></small>
            </div>`
            )
            .join('')}</div>
        <label for="log-seek">Time in coffee <span></span></label>
        <input type="range" min="0" max="${targets.window}" step="0.1" id="log-seek" aria-label="Time in coffee" />
        <div class="log-scale" aria-hidden="true"><span>0 s</span><span style="left:${(100 * targets.seconds) / targets.window}%">${targets.seconds} s target</span><span>${targets.window} s</span></div>
        </div>
        ${recipe(last, reference, canRepeat)}`;
}

export function inspectBatches(pages, state) {
    const { history } = state;
    const target = pages.querySelector('.log-results');
    if (!target) return;
    const last = history.at(-1);
    const pick = pages.querySelector('#log-reference');
    let time = targets.seconds;
    let paint, draw;
    function compare() {
        const reference = pick ? history[Number(pick.value)] : history.at(-2);
        const rows = reference ? [reference, last] : [last];
        target.innerHTML = comparison(history, rows, state.completed === stations.length);
        const slider = target.querySelector('#log-seek');
        const clock = target.querySelector('label span');
        const samples = target.querySelectorAll('.log-sample');
        slider.value = time;
        draw = () => {
            time = slider.valueAsNumber;
            clock.textContent = time.toFixed(1) + ' s';
            slider.style.setProperty('--p-fill', (100 * time) / targets.window + '%');
            const spoken = rows.map((row, i) => {
                const frame = sample(row.settings, time);
                const status = frame.broken
                    ? 'Clumps only'
                    : frame.solid === 1
                      ? 'Intact core'
                      : 'Core + clumps';
                const mass = frame.residue.toLocaleString('en-GB') + ' mg';
                const node = samples[i];
                node.querySelector('span').textContent = status;
                node.querySelector('small').textContent = mass;
                paint?.(node.querySelector('canvas'), row.settings, frame, time);
                return `Batch ${row.run}, ${status}, ${mass}`;
            });
            slider.setAttribute(
                'aria-valuetext',
                time.toFixed(1) + ' seconds. ' + spoken.join('. ')
            );
        };
        slider.oninput = draw;
        draw();
    }
    if (pick) pick.onchange = compare;
    compare();
    // Only a completed report needs the illustration. Text and keyboard
    // comparisons remain usable if this optional download fails.
    import('/js/generated/pilot-replay.js').then(
        module => {
            if (!target.isConnected) return;
            paint = module.paintSample;
            draw();
        },
        () => target.classList.add('log-text')
    );
}

function reports(state) {
    const { history } = state;
    const last = history.at(-1);
    const previous = history.at(-2);
    const canRepeat = state.completed === stations.length;
    const earlier = history.slice(0, -1);
    const reference =
        earlier.length > 1
            ? `<label class="log-picker">Compare with <select id="log-reference">${earlier
                  .map(
                      (row, i) =>
                          `<option value="${i}" ${row === previous ? 'selected' : ''}>Batch ${num(row.run)}</option>`
                  )
                  .reverse()
                  .join('')}</select></label>`
            : previous
              ? `<span>Compared with batch ${num(previous.run)}</span>`
              : '';
    const archive = earlier
        .map(
            (row, i) => `
        <details>
            <summary><span>Batch ${num(row.run)}</span><span><span class="p-read">Break-up </span>${row.result.seconds.toFixed(1)} s</span><span><span class="p-read">Clumps at 15 seconds </span>${row.result.residue} mg</span></summary>
            ${recipe(row, history[i - 1], canRepeat)}
        </details>`
        )
        .reverse();
    return `<section class="log-report">
        <div class="log-meta">Simulation · ${last.result.pass ? 'Targets met' : 'Revise settings'}</div>
        <h3>Batch ${num(last.run)}</h3>
        ${reference}
        <div class="log-results"></div>
    </section>
    ${archive.length ? `<section class="log-archive"><h3>Earlier batches</h3>${archive.join('')}</section>` : ''}`;
}

const team = [...stations, { owner: 'Pipette', name: 'Sample transfer' }];

export function bookPages(state, goal) {
    const roster = team.map(({ owner, name }) => {
        const id = owner.toLowerCase();
        const [person, role] = who[id];
        return `<button class="p-worker" data-person="${id}">
            <img alt="" src="${portrait(id)}" width="48" height="48">
            <span>${person}<small>${role} · ${name}</small></span>${icon('arrow')}
        </button>`;
    });
    return `
      ${
          state.history.length
              ? reports(state)
              : `<section class="log-report">
        <div class="log-meta">Simulation · 3 g sample</div>
        <h3>Your first batch</h3>
        <p>${escapeText(goal)}</p>
        <p>Follow one sample from the scales to the press, then into the cup. Max records the results here. Change one setting in the next batch to see what it does.</p>
      </section>`
      }
      <section class="log-team"><h3>On shift</h3>${roster.join('')}</section>
      <section class="log-notes">
        <details><summary>Moving around the lab</summary>
          <p>Drag to look around. Use WASD, the arrow keys or the thumbstick to walk. Select a researcher for advice or choose a station to go straight there. Esc returns to the floor.</p>
          <p>Choose Auto-run to follow the sample. Visit another bench to stay there, then select Follow to catch up. Take over pauses the team after the current step. Each setting locks when its step begins.</p>
        </details>
        <details><summary>About the model</summary>
          <p>The simulation tracks 3 g of creatine monohydrate as a solid square, loose clumps and dispersed material. A square can break apart and still leave clumps.</p>
          <p>The replay illustrates the core and loose clumps at the same point in each batch. The mass still together includes both. The specks illustrate the trend. They do not represent individual particles.</p>
          <p>Dry blending is accelerated. The ${targets.window} s clock runs in real time from first contact with coffee. We record when the square breaks up and how much mass remains together at the end.</p>
          <p>The targets and rates are illustrative. Identical settings give identical readings. A real trial would need repeated measurements. Dispersion alone cannot establish solubility, flavour or product performance.</p>
          <p>This tab keeps your ten most recent reports. The crew and voices are fictional.</p>
        </details>
        <a href="/research-lab?view=bench">Visit the original six-trial bench ${icon('arrow')}</a>
      </section>`;
}
