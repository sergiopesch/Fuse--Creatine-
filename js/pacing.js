// The whole homepage timeline in one place. Distances are in screens of
// scroll. A chapter arrives over one screen, rests, then leaves over one
// screen while the next arrives. Fades are [start, end] within that screen.
window.fusePacing = {
    // Extra scroll with the chapter settled and its words at full strength.
    // Phones move the words with the finger, so only the dissolve is held.
    rest: {
        mouse: { hero: 0.1, product: 0.3, science: 1, articles: [0.25, 0.35, 0.3], lab: 0.1 },
        touch: { hero: 0, product: 0, science: 0.9, articles: [0, 0, 0], lab: 0 },
    },
    // How far words lag behind the page. Two headlines need about half a
    // screen between them to pass without touching.
    lag: 0.3,
    hero: { leave: [0.24, 0.6] },
    // The powder bursts out from the block and covers the coffee.
    burst: { appear: [0.16, 0.3], grow: [0.14, 0.66], clear: [0.6, 0.86], plate: [0.46, 0.58] },
    product: {
        wide: { arrive: [0.4, 0.66], leave: [0.2, 0.54] },
        stacked: { arrive: [0.5, 0.76], leave: [0.16, 0.52] },
        touch: { arrive: [0.46, 0.61] },
        touchWide: { arrive: [0.8, 0.95] },
    },
    // Coffee rises over the paper and is level before the block dissolves.
    coffee: { rise: [0.04, 0.88], riseTouch: [0.04, 0.9] },
    science: { arrive: [0.38, 0.66] },
    // Share of the science rest spent dissolving, after a beat of stillness.
    melt: [0.04, 0.95],
    // Combined distance from rest at which a research panel fades.
    panel: [0.36, 0.66],
};

// A visitor's own choice outlives the page. Both pages read the same key.
window.fuseMotion = {
    key: 'fuse_motion',
    read() {
        try {
            const value = localStorage.getItem(this.key);
            return value === 'reduce' || value === 'full' ? value : null;
        } catch {
            return null;
        }
    },
    save(reduced) {
        try {
            localStorage.setItem(this.key, reduced ? 'reduce' : 'full');
        } catch {
            /* Private browsing keeps the choice for this page only. */
        }
    },
};
