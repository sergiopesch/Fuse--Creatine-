// A chosen pin always refers to the machine in front of the visitor.
// Project markers only while walking. The station rail also works on stills.
import { stations } from './pilot-run.js';

export function createMarkers(stage, state, marks) {
    const backdrop = document.getElementById('skyline');
    const pins = Object.fromEntries(
        stations.map((s, i) => [s.id, { button: marks[i], id: s.id, score: Infinity }])
    );
    const all = Object.values(pins);
    let width, height, nearby, image;
    function resize() {
        width = stage.clientWidth;
        height = stage.clientHeight;
    }
    resize();
    function select() {
        const target = all.reduce((a, b) => (b.score < a.score ? b : a));
        const next = Number.isFinite(target.score) ? target : null;
        if (nearby === next) return;
        nearby?.button.classList.remove('p-reach');
        nearby = next;
        nearby?.button.classList.add('p-reach');
    }
    function project(id, x, y, visible, range = Infinity) {
        const pin = pins[id];
        if (!pin) return;
        const free = stage.classList.contains('p-free');
        const mark = pin.button;
        const safe =
            free &&
            !state.station &&
            visible &&
            x > 22 &&
            x < width - 22 &&
            y > 75 &&
            y < height - 85;
        if (mark.hidden === safe) mark.hidden = !safe;
        pin.score = Infinity;
        if (safe) {
            const dx = x / width - 0.5,
                dy = y / height - 0.5;
            const angle = Math.hypot(dx, dy);
            if (range < 3.45 && angle < (range < 2 ? 0.55 : 0.32))
                pin.score = angle + 0.035 * range;
            const projected = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
            if (pin.last !== projected) {
                mark.style.transform = pin.last = projected;
                mark.classList.toggle('pin-left', x > width - 182);
            }
        }
        if (id === all.at(-1).id) select();
    }
    function clear() {
        for (const pin of all) {
            pin.score = Infinity;
            pin.button.hidden = true;
        }
        select();
    }
    function flat() {
        // Match the inclusive max-aspect-ratio used by the opening poster.
        const tall = width / height <= 23 / 25;
        const station = stations.find(item => item.id === state.station);
        const answering =
            station &&
            state.call?.startsWith('ask') &&
            station.owner.toLowerCase() === state.talking;
        // Let the same decision place the instrument and select the still.
        // A station change during a reply must immediately reveal its tools.
        stage.classList.toggle('p-answering', Boolean(answering));
        const still = answering ? state.talking : state.station || 'home';
        const path = '/assets/lab/floor/' + still + (tall ? '-portrait' : '') + '.avif';
        if (path !== image) {
            image = path;
            backdrop.style.backgroundImage = 'url("' + image + '")';
        }
        clear();
    }
    return { project, clear, resize, flat, nearby: () => nearby?.id };
}
