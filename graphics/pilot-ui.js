import { reader } from './pilot-cycle.js';
import { stations } from './pilot-run.js';
import { targets } from './pilot-model.js';

// These notes follow the material, even when the visitor looks away or
// returns to a finished bench. Never reveal a prediction as an observation.
const handoffs = {
    grain: 'Jules weighed 3 g of creatine for Nina’s drum.',
    blend: 'Nina finished the dry blend for Theo’s press.',
    press: 'Theo pressed the full 3 g into one square for the cup test.',
    heat: 'Ava prepared the coffee for Mira’s drop test.',
    stir: `Mira recorded the split. The reader will check for clumps in a second sample.`,
};
const inProgress = {
    grain: 'Jules is weighing one capsule’s worth of creatine.',
    blend: 'Nina draws in all 3 g. The dry blend runs in fast motion.',
    press: 'Theo is pressing the blend into a single square.',
    heat: 'Ava checks the reference cup as coffee fills the test glass.',
    stir: `Watch the centre. Our target is break-up within ${targets.seconds} s of contact.`,
    assay: `Max inspects the vial. A separate line feeds the optical reader.`,
};

export function benchNote(state, stop) {
    const { id, control, index } = stop;
    if (index < state.completed) return handoffs[id];
    if (state.active === id) {
        if (id === 'press' && state.phase >= 0.63)
            return 'The punch lifts. The square rests on the split gate above the glass.';
        if (id === 'assay' && state.phase >= reader.draw)
            return `The reader checks for clumps in the ${targets.window} s sample. Our limit is ${targets.residue} mg.`;
        if (id === 'stir' && state.wet >= 12)
            return 'Pipette collects a vial for Max to inspect by hand.';
        if (id === 'stir' && state.sample.broken)
            return `The square split. We’ll track loose clumps until ${targets.window} s.`;
        return inProgress[id];
    }
    const last = state.history.at(-1);
    if (last?.result.adjust === id) return last.result.advice;
    // A visitor can inspect or change a later setting while another bench runs.
    if (index > state.completed && control) return control.help;
    switch (id) {
        case 'grain':
            return 'Choose a grind for our 3 g sample. Fine grains can stick together.';
        case 'blend':
            return 'How long should Nina tumble the powder to break up dry pockets?';
        case 'press':
            return 'A firm square holds together, but coffee takes longer to reach the core.';
        case 'heat':
            return 'Choose the starting temperature. The coffee cools during the test.';
        case 'stir':
            return `Set the stirrer. Our ${targets.window} s test starts when the square hits coffee.`;
        default:
            return `Even after the square splits, clumps can remain. Our limit is ${targets.residue} mg.`;
    }
}

const paths = {
    book: 'M3 5q4-2 9 0 5-2 9 0v15q-4-2-9 0-5-2-9 0zm9 0v15',
    expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
    shrink: 'M3 9h6V3m6 0v6h6m0 6h-6v6M9 21v-6H3',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    check: 'm4 12 5 5 11-11',
    close: 'M5 5l14 14M19 5 5 19',
    home: 'm3 10 9-7 9 7v10h-7v-6h-4v6H3z',
    person: 'M7 8a5 5 0 1 0 10 0A5 5 0 1 0 7 8M3 21q0-6 9-6t9 6',
    focus: 'M9 4H4v5m11-5h5v5m0 6v5h-5M9 20H4v-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    walk: 'M12 4a1.6 1.6 0 1 0 3.2 0A1.6 1.6 0 1 0 12 4M5 13l2-4 5-2 4 5 4 1M12 7l-2 7 5 3 1 5M10 14l-2 5-4 3',
    grain: 'M5 4h14M8 4v6l-5 9q-.4 1.5 1 1.5h16q1.4 0 1-1.5l-5-9V4M6 14h12m-8 3h.2m3 1h.2',
    blend: 'M3 4h6l3 5 3-5h6l-6 12h-6zM10 16v4h4v-4M4 11H2v9m18-9h2v9',
    press: 'M3 4h18M3 20h18M5 5v14M19 5v14M10 4v5H8v3h8V9h-2V4M9 17h6',
    heat: 'M10 13V5a2.5 2.5 0 1 1 5 0v8a4.5 4.5 0 1 1-5 0M12.5 11v6m5-11h3m-3 4h2',
    stir: 'M3 5h6m7 0h5M5 5v14q0 2 2 2h10q2 0 2-2V5M5 12q3-2 7 0t7 0M15 2 9 17',
    assay: 'M3 3v17h18M6 14h2l3-8 4 10 2-5h4',
};
export const icon = id =>
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[id] + '"/></svg>';
export const num = n => String(n).padStart(2, '0');
export const portrait = id => '/assets/lab/headshots/' + id + '.webp';
export const who = {
    jules: ['Jules', 'Process engineer'],
    nina: ['Dr Nina', 'Formulation scientist'],
    theo: ['Dr Theo', 'Materials scientist'],
    ava: ['Dr Ava', 'Coffee chemist'],
    mira: ['Dr Mira', 'Encapsulation scientist'],
    max: ['Dr Max', 'Analytical scientist'],
    pipette: ['Pipette', 'Sample courier'],
};
const button = (id, label, symbol, extra = '') =>
    '<button type="button" class="p-disc" aria-label="' +
    label +
    '" title="' +
    label +
    '" id="' +
    id +
    '" ' +
    extra +
    '>' +
    icon(symbol) +
    '</button>';

export function setup() {
    const get = id => document.getElementById(id);
    const canvas = get('labScene');
    const main = get('world-main');
    const header = document.querySelector('.world-header');
    // Preserve the shared audio bus and brand mark. The archive is a separate visit.
    const sound = get('sound');
    const logo = header.querySelector('.world-logo');
    header.replaceChildren(logo, header.querySelector('h1'), sound);
    header.className = 'p-head';
    sound.className = 'p-disc';
    header.insertAdjacentHTML(
        'beforeend',
        button('wideView', 'Full screen', 'expand') +
            '<button class="p-book" id="openRecord" aria-label="Lab book" aria-haspopup="dialog">' +
            icon('book') +
            '<span>Lab book</span></button>'
    );
    main.className = 'p-main';
    main.innerHTML = `
 <div id="skyline" aria-hidden="true"></div>
 <div id="p-marks">${stations.map(s => `<button class="p-pin" data-stop="${s.id}" aria-label="Visit ${s.name.toLowerCase()}" tabindex="-1"><i></i><span>${s.name}</span></button>`).join('')}</div>
 <div class="p-shading" aria-hidden="true"></div>
 <div id="p-guide" class="p-guide"></div>
 <div class="p-dock">
 <div class="p-dashboard" id="p-panel">
    <div id="p-eyebrow"><i></i> <span id="p-batch"></span> <span id="p-section"></span><button id="p-ask" hidden><img alt=""><span></span></button></div>
    <div class="p-row"><h2 id="p-title"></h2>${button('p-back', 'Return to lab floor', 'close')}</div>
    <div id="p-description"></div>
    <div id="p-camera" hidden>
     <canvas id="p-macro" aria-hidden="true"></canvas>
     <span id="p-sensor"></span>
     ${button('p-zoom', 'Enlarge instrument', 'expand')}
    </div>
    <div id="p-setting" hidden>
      <label for="p-slider" id="p-label"></label><output id="p-value" for="p-slider"></output>
      <input id="p-slider" type="range" aria-describedby="p-description">
    </div>
    <div id="p-reading" hidden></div>
    <div class="p-actions">
      <button id="p-primary"><span></span>${icon('arrow')}</button>
      <button id="p-delegate"><span></span>${icon('arrow')}</button>
    </div>
 </div>
 <div id="p-live"></div>
 <div id="p-speech" role="status" hidden>
    <img alt="" id="p-face"><div><b id="p-speaker"></b><span id="p-line"></span></div>
 </div>
 </div>
 <div id="p-stick" aria-hidden="true"><i></i></div>
 <button id="p-return" hidden>${icon('home')} Lab floor</button>
 <div id="p-floor-nav">
    <nav aria-label="Workstations">${stations.map(s => `<button data-stop="${s.id}" aria-label="${s.name}"><i>${icon(s.id)}</i><small aria-hidden="true" data-step="${num(s.index + 1)}"></small><span>${s.id === 'grain' ? 'Raw<span> ingredients</span>' : s.name}</span></button>`).join('')}</nav>
 </div>
 <div class="p-job" id="p-job" hidden>
   <button id="p-track"><span></span><b></b><small id="p-follow" hidden></small></button>
 </div>
 <div id="p-notice" role="status" class="p-read"></div>
 <dialog id="p-log" aria-labelledby="p-log-title">
    <div class="p-row"><h2 id="p-log-title">Lab book</h2>${button('p-close', 'Close lab book', 'close')}</div>
    <div id="p-pages"></div>
    <section id="p-graphics" hidden>
      <h3>Room graphics</h3>
      <p id="p-quality"></p>
      <button class="p-reuse" id="p-change-view"></button>
    </section>
 </dialog>
 `;
    main.insertBefore(canvas, get('skyline').nextSibling);
}
