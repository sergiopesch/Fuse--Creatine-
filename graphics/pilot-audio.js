import { contact } from './pilot-run.js';
import { movement } from './pilot-cycle.js';
import { lines } from './pilot-lines.js';
import { portrait, who } from './pilot-ui.js';

export function advice(id, recipe) {
    // The team only talks about settings the visitor can already see.
    const { grain, blend, press, heat, stir } = recipe;
    switch (id) {
        case 'jules':
            return grain < 50 ? 'askJulesFine' : grain >= 120 ? 'askJulesCoarse' : 'askJules';
        case 'nina':
            return blend < 30 ? 'askNinaShort' : blend >= 80 ? 'askNinaLong' : 'askNina';
        case 'theo':
            return press < 40 ? 'askTheoLoose' : press === 45 ? 'askTheoNext' : 'askTheo';
        case 'ava':
            return heat <= 60 ? 'askAvaCool' : heat >= 84 ? 'askAvaHot' : 'askAva';
        case 'mira':
            return !stir ? 'askMiraStill' : stir >= 600 ? 'askMiraFast' : 'askMira';
        default:
            return 'askMax';
    }
}

// Each hex sample spans 40 ms. Seven is neutral, zero spreads the lips
// and fourteen rounds them. Blend around window centres for 60+ Hz views.
function lipShape(track, frame) {
    if (!track || frame < 0 || frame >= track.length) return undefined;
    const i = Math.floor(frame - 0.5);
    const a = parseInt(track[i] ?? '7', 16);
    const b = parseInt(track[i + 1] ?? '7', 16);
    return (a + (b - a) * (frame - 0.5 - i) - 7) / 7;
}

export function createRadio(state) {
    const $ = id => document.getElementById(id);
    const button = $('sound');
    const channel = new Audio();
    channel.volume = 0.82;
    const on = () => button.getAttribute('aria-pressed') === 'true';
    let start = 0,
        line,
        expiry = 0,
        last = 0;
    const caption = $('p-speech');
    function stop() {
        channel.pause();
        state.vocal = undefined;
        state.lips = undefined;
        state.speechPhase = 0;
        state.call = null;
        state.talking = null;
        line = null;
        caption.hidden = true;
    }
    function say(key) {
        stop();
        line = lines[key];
        if (!line) return;
        state.call = key;
        state.talking = line.speaker;
        $('p-face').src = portrait(line.speaker);
        $('p-speaker').textContent = who[line.speaker][0];
        $('p-line').textContent = line.text;
        // Routine handoffs are audible and captioned with sound on.
        // In a silent phone view let the work speak for itself. Keep
        // requested answers, the measured split and verdict available.
        caption.classList.toggle(
            'p-handoff',
            !key.startsWith('ask') &&
                !['splitEarly', 'splitLate', 'pass', 'miss', 'slow', 'both'].includes(key)
        );
        caption.hidden = false;
        start = performance.now();
        expiry = start + 1000 * Math.max(line.duration + 0.4, 3.2);
        if (on() && !document.hidden) {
            channel.src = line.file;
            channel.play().catch(() => {});
        }
    }
    new MutationObserver(() => {
        if (!on()) channel.pause();
    }).observe(button, { attributes: true, attributeFilter: ['aria-pressed'] });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop();
    });
    let notedRun;
    function update(now) {
        if (line) {
            const elapsed = channel.paused ? (now - start) / 1000 : channel.currentTime;
            // The head, hands and jaw share the same line clock, including
            // silent playback, interrupted replies and slow rendering.
            state.speechPhase = Math.min(1, Math.max(0, elapsed / line.duration));
            const frame = 25 * elapsed;
            state.vocal = parseInt(line.jaw[Math.floor(frame)] || '0', 16) / 15;
            state.lips = lipShape(line.lips, frame);
            if (now >= expiry && (channel.paused || now > expiry + 2000)) stop();
        }
        // No prediction is announced. Speak once on the observed split,
        // never interrupt a question or replay it after a late reload.
        if (state.active === 'stir' && state.sample.broken && notedRun !== state.run) {
            notedRun = state.run;
            if (!line && state.wet - state.result.seconds < 0.65 && state.wet < 11.5)
                say(state.result.seconds <= 6 ? 'splitEarly' : 'splitLate');
        }
        if (!on() || !state.active || now - last < 72) return;
        last = now;
        const { phase: p, active: id } = state;
        const live = state.station === id;
        const source = state.acoustics?.id === id ? state.acoustics : null;
        const cycle = movement(state);
        const body = Math.sin(Math.PI * p);
        $('labScene').dispatchEvent(
            new CustomEvent('labmix', {
                detail: {
                    pan: source?.pan ?? 0,
                    voicePan: 0,
                    presence: 1,
                    level: source?.level ?? (live ? 1 : 0.58),
                    inlet:
                        id === 'heat'
                            ? cycle.pour
                            : id === 'grain'
                              ? 1.8 * cycle.dose * (1 - cycle.dose)
                              : 0,
                    impact: id === 'stir' && state.elapsed >= contact && state.elapsed < 1 ? 1 : 0,
                    stir:
                        id === 'stir'
                            ? (state.settings.stir / 650) *
                              Math.min(1, state.wet / 0.7, (15 - state.wet) / 1.5)
                            : id === 'blend'
                              ? 0.52 * cycle.speed
                              : 0,
                    press: cycle.pressure,
                    scan: id === 'assay' ? body : 0,
                },
            })
        );
    }
    return { say, update };
}
