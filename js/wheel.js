// Some mice send an entire 100–120px notch as one scroll sample.
// Spread only those discrete steps over a short, finite curve. Each
// step contributes its own distance so a burst doesn't restart easing.
export function attachWheel(main, schedule, signal) {
    const duration = 210;
    let range = Infinity;
    const steps = [];
    let expectedTop, origin, resume;
    function interruptWheel() {
        steps.length = 0;
    }
    function advance(now, limit) {
        range = limit;
        if (!steps.length) return;
        const top = Math.max(0, window.scrollY);
        // A scrollbar drag, history restoration or an anchor has priority.
        if (Math.abs(top - expectedTop) > 1) {
            interruptWheel();
            return;
        }
        let y = origin;
        for (const step of steps) {
            // A delayed frame must not consume an entire wheel tick.
            // Keep real-time motion through 30 Hz, then extend the curve.
            step.age += Math.max(0, Math.min(34, now - step.time));
            step.time = now;
            const u = Math.min(1, step.age / duration);
            y += step.delta * u * u * (3 - 2 * u);
        }
        while (steps.length && steps[0].age >= duration) origin += steps.shift().delta;
        if (steps.length) schedule();
        const target = Math.max(0, Math.min(y, range));
        if (target !== y) interruptWheel();
        if (Math.abs(target - top) >= 0.5) window.scrollTo({ top: target, behavior: 'instant' });
        expectedTop = target;
    }
    function watchWheel() {
        clearTimeout(resume);
        main.removeEventListener('wheel', wheel);
        window.removeEventListener('wheel', precision);
        main.addEventListener('wheel', wheel, { passive: false, signal });
    }
    function precision() {
        // Once fine input starts, keep the rest of the gesture entirely
        // on the browser's native path, including trackpad momentum.
        clearTimeout(resume);
        resume = setTimeout(watchWheel, 320);
    }
    function wheel(event) {
        // Read deltaMode first. Some engines expose different deltaY units
        // if the legacy wheel properties were read first.
        const units = event.deltaMode;
        const amount = Math.abs(event.deltaY);
        const notch =
            units === WheelEvent.DOM_DELTA_LINE
                ? Number.isInteger(amount) && amount >= 2 && amount <= 6
                : units === WheelEvent.DOM_DELTA_PIXEL &&
                  amount >= 48 &&
                  amount <= 360 &&
                  (amount % 40 === 0 || amount % 50 === 0 || amount === 53);
        if (!notch || event.deltaX) {
            interruptWheel();
            main.removeEventListener('wheel', wheel);
            window.addEventListener('wheel', precision, { passive: true, signal });
            precision();
            return;
        }
        if (
            !event.cancelable ||
            event.defaultPrevented ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            event.shiftKey ||
            event.target.closest('input,select,textarea,[contenteditable],dialog')
        ) {
            interruptWheel();
            return;
        }
        const delta = event.deltaY * (units === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
        const top = Math.max(0, window.scrollY);
        if (steps.length && (steps[0].delta * delta < 0 || Math.abs(top - expectedTop) > 1))
            interruptWheel();
        if (delta < 0 ? top <= 0 : top >= range) return;
        event.preventDefault();
        if (!steps.length) origin = expectedTop = top;
        // Use the display clock so the next frame always starts the step.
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
