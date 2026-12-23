const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const sharp = require('sharp');
const { stations } = require('../graphics/pilot-run');
const { selector } = runInNewContext(
    buildSync({
        entryPoints: ['graphics/lab-turnaround.js'],
        bundle: true,
        format: 'iife',
        globalName: 'turnaround',
        write: false,
    }).outputFiles[0].text + ';turnaround'
);
const crew = stations.map(({ owner }) => owner.toLowerCase());
const views = [0, 1, 2, 3, 4, 5, 6, 7];
const degrees = angle => (angle * Math.PI) / 180;

test('one picture always covers the figure while someone turns all the way round', () => {
    const choose = selector();
    let changes = 0,
        shown;
    for (let frame = 0; frame <= 720; frame++) {
        const share = choose(degrees(((frame / 2 + 180) % 360) - 180), 1 / 60);
        const weights = views.map(share);
        expect(weights.some(weight => weight === 1)).toBe(true);
        expect(weights.filter(weight => weight > 0).length).toBeLessThanOrEqual(2);
        const full = weights.indexOf(1);
        if (full !== shown) changes++;
        shown = full;
    }
    expect(changes).toBe(9);
});

test('a glance near the border of two pictures does not flicker', () => {
    const choose = selector();
    choose(degrees(20), 0);
    let share;
    for (let frame = 0; frame < 120; frame++)
        share = choose(degrees(31 + 3 * Math.sin(frame)), 1 / 60);
    expect(share(0)).toBe(1);
    // A cut to another camera changes at once.
    share = choose(degrees(180), 1 / 60);
    expect(share(4)).toBe(1);
    expect(share(0)).toBe(0);
});

test('everyone has eight cut-out views at the size the shader expects', async () => {
    for (const id of crew) {
        const { data, info } = await sharp('assets/lab/turnarounds/' + id + '.webp')
            .raw()
            .toBuffer({ resolveWithObject: true });
        expect([info.width, info.height, info.channels]).toEqual([1792, 896, 4]);
        for (const view of views) {
            const left = (view % 4) * 448,
                top = view > 3 ? 448 : 0;
            const alpha = (x, y) => data[4 * ((top + y) * info.width + left + x) + 3];
            // The head is solid and the corners of the picture are clear.
            expect(alpha(224, 200)).toBeGreaterThan(240);
            for (const x of [6, 441]) expect(alpha(x, 6)).toBeLessThan(10);
        }
    }
});
