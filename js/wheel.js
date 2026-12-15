// A wheel step accelerates, cruises, then brakes. As one step slows, the
// next can take over at the same rate without restarting the camera.
const ramp = 95;
const duration = ramp * 3;
function travel(age) {
    const t = age / ramp;
    if (t < 1) return (t * t) / 4;
    if (t < 2) return (t - 0.5) / 2;
    return 1 - Math.max(0, 3 - t) ** 2 / 4;
}

export function attachWheel(schedule, signal) {
    let range = Infinity;
    const steps = [];
    let expectedTop, origin, resume;
    function interruptWheel() {
        steps.length = 0;
        origin = undefined;
    }
    function advance(now, limit) {
        range = limit;
        if (!steps.length) return;
        const top = window.scrollY;
        // Let a scrollbar drag, history restoration or anchor win immediately.
        if (top !== expectedTop) {
            interruptWheel();
            return;
        }
        let y = origin;
        for (const step of steps) {
            // Keep real time through 30 Hz. A stall cannot swallow a step.
            step.age += Math.max(0, Math.min(34, now - step.time));
            step.time = now;
            y += step.delta * travel(step.age);
        }
        while (steps.length && steps[0].age >= duration) origin += steps.shift().delta;
        const target = Math.max(0, Math.min(y, range));
        if (target !== y) interruptWheel();
        if (steps.length) schedule();
        if (target !== top) window.scrollTo({ top: target, behavior: 'instant' });
        // Page zoom may round an offset to a physical pixel. Compare the
        // browser's actual offset next frame, retaining the unrounded curve.
        expectedTop = window.scrollY;
    }
    function watchWheel() {
        window.removeEventListener('wheel', precision);
        document.body.addEventListener('wheel', wheel, { passive: false, signal });
    }
    function precision() {
        // Stay passive throughout a fine gesture, including its momentum.
        clearTimeout(resume);
        resume = setTimeout(watchWheel, 320);
    }
    function wheel(event) {
        if (
            !event.cancelable ||
            event.defaultPrevented ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            event.shiftKey ||
            !event.target.closest('body > main, body > .masthead, body > footer') ||
            event.target.closest('input,select,textarea,[contenteditable],dialog,.is-open')
        ) {
            interruptWheel();
            return;
        }
        // A physical notch can have a fractional pixel distance at browser
        // zoom. Treat a small or sideways first sample as precision input
        // instead of testing for a list of exact OS-specific step sizes.
        const units = event.deltaMode;
        const amount = Math.abs(event.deltaY);
        const notch =
            units === WheelEvent.DOM_DELTA_LINE
                ? Number.isInteger(amount) && amount >= 1
                : units === WheelEvent.DOM_DELTA_PIXEL && amount >= 32;
        if (!notch || event.deltaX) {
            interruptWheel();
            document.body.removeEventListener('wheel', wheel);
            window.addEventListener('wheel', precision, { passive: true, signal });
            precision();
            return;
        }
        const delta = event.deltaY * (units === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
        const top = window.scrollY;
        if (top !== expectedTop || (steps.length && steps[0].delta * delta < 0)) interruptWheel();
        if (delta < 0 ? top <= 0 : top >= range) return;
        event.preventDefault();
        // Keep the fractional endpoint between settled clicks. Rounding each
        // notch independently drifts by a physical pixel at some zoom levels.
        if (origin === undefined) origin = expectedTop = top;
        steps.push({ time: document.timeline.currentTime ?? performance.now(), age: 0, delta });
        schedule();
    }
    for (const type of ['pointerdown', 'keydown', 'focusin', 'pagehide', 'resize']) {
        window.addEventListener(type, interruptWheel, { passive: true, capture: true, signal });
    }
    document.addEventListener('visibilitychange', interruptWheel, { signal });
    signal.addEventListener('abort', () => clearTimeout(resume), { once: true });
    watchWheel();
    return advance;
}
