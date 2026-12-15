import { contact } from './pilot-run.js';
import { lines } from './pilot-lines.js';
import { portrait, who } from './pilot-ui.js';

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
        state.talking = null;
        line = null;
        caption.hidden = true;
    }
    function say(key) {
        stop();
        line = lines[key];
        if (!line) return;
        state.talking = line.speaker;
        $('p-face').src = portrait(line.speaker);
        $('p-speaker').textContent = who[line.speaker][0];
        $('p-line').textContent = line.text;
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
    function update(now) {
        if (line) {
            const elapsed = channel.paused ? (now - start) / 1000 : channel.currentTime;
            state.vocal = parseInt(line.jaw[Math.floor(25 * elapsed)] || '0', 16) / 15;
            if (now >= expiry && (channel.paused || now > expiry + 2000)) stop();
        }
        if (!on() || !state.active || now - last < 72) return;
        last = now;
        const { phase: p, active: id } = state;
        const live = state.station === id;
        const source = state.acoustics?.id === id ? state.acoustics : null;
        const body = Math.sin(Math.PI * p);
        $('labScene').dispatchEvent(
            new CustomEvent('labmix', {
                detail: {
                    pan: source?.pan ?? 0,
                    voicePan: 0,
                    presence: 1,
                    level: source?.level ?? (live ? 1 : 0.58),
                    inlet: id === 'heat' ? body : id === 'grain' ? 0.45 * body : 0,
                    impact: id === 'stir' && state.elapsed >= contact && state.elapsed < 1 ? 1 : 0,
                    stir:
                        id === 'stir'
                            ? (state.settings.stir / 650) *
                              Math.min(1, state.wet / 0.7, (15 - state.wet) / 1.5)
                            : id === 'blend'
                              ? 0.52 * body
                              : 0,
                    press: id === 'press' ? body : 0,
                    scan: id === 'assay' ? body : 0,
                },
            })
        );
    }
    return { say, update };
}
