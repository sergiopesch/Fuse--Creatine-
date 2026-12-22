// Long preparation work, written as generators that pause wherever it is
// safe to stop. Give the page a chance to scroll, paint and take input
// between slices instead of freezing it until the whole job is done.
const slice = 7;

// Timers are clamped to 4 ms after a few turns, and to a second in a hidden tab.
export function breathe() {
    const { scheduler } = globalThis;
    if (scheduler?.yield) return scheduler.yield();
    if (typeof MessageChannel === 'undefined') return Promise.resolve();
    return new Promise(resolve => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
            port1.close();
            resolve();
        };
        port2.postMessage(0);
    });
}

export async function paced(steps) {
    let started = performance.now();
    for (;;) {
        const { done, value } = steps.next();
        if (done) return value;
        if (performance.now() - started < slice) continue;
        await breathe();
        started = performance.now();
    }
}

// The same work in one go, for tools and tests.
export function finish(steps) {
    for (;;) {
        const { done, value } = steps.next();
        if (done) return value;
    }
}
