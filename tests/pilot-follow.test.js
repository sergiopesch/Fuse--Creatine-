const { dirname, join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { createShift, release } = require('../graphics/pilot-run');
const { followPour, navigatorFor } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { followPour } from './graphics/pilot-floor.js';
                export { navigatorFor } from './graphics/pilot-nav.js';`,
            resolveDir: process.cwd(),
        },
        alias: {
            'meshopt-js': join(
                dirname(require.resolve('meshoptimizer/decoder')),
                'meshopt_decoder_reference.js'
            ),
        },
        bundle: true,
        format: 'iife',
        globalName: 'floor',
        write: false,
    }).outputFiles[0].text + ';floor',
    { AbortController, ArrayBuffer, TextDecoder }
);

test.each([16, 24, 60, 120])('following settles on the die before release at %i fps', fps => {
    const { state, advance } = createShift({
        completed: 3,
        active: 'heat',
        phase: 0.7,
        auto: true,
    });
    state.station = 'heat';
    const nav = navigatorFor([]);
    nav.go('heat', true);
    const pour = followPour(nav);
    const dt = 1 / fps;
    let pose;
    for (let i = 0; i < 2 * fps && state.elapsed + dt < release; i++) {
        const handoff = advance(dt) === 'heat';
        if (handoff) {
            state.station = 'stir';
            pour.go('stir', false);
        }
        pour.update(state, true, false);
        // Selecting the next station resets the floor's frame timestamp.
        pose = nav.move(handoff ? 0 : dt, 0, 0, 0, false, false);
    }
    expect(state.active).toBe('stir');
    expect(state.elapsed).toBeLessThan(release);
    expect(nav.moving()).toBe(false);
    const reference = navigatorFor([]);
    reference.go('stir', true);
    expect(pose).toEqual(reference.move(0, 0, 0, 0, false, false));
});

test('the camera yields to manual viewing, motion preferences and operator conversations', () => {
    const nav = { go: jest.fn() };
    const pour = followPour(nav);
    const heat = { station: 'heat', active: 'heat', auto: true, phase: 0.9 };
    pour.update(heat, false, false);
    pour.update(heat, true, true);
    pour.update({ ...heat, auto: false }, true, false);
    pour.update({ ...heat, station: 'press' }, true, false);
    expect(nav.go).not.toHaveBeenCalled();
    pour.update(heat, true, false);
    pour.update(heat, true, false);
    expect(nav.go).toHaveBeenCalledTimes(1);
    expect(nav.go).toHaveBeenLastCalledWith('stir', false);
    pour.update(heat, false, false);
    expect(nav.go).toHaveBeenLastCalledWith('heat', false);
    pour.update(heat, true, false);
    pour.go('heat', false, true);
    expect(nav.go).toHaveBeenLastCalledWith('heat', false, true);
    pour.update(heat, true, false);
    pour.cancel();
    nav.go.mockClear();
    pour.update(heat, false, false);
    expect(nav.go).not.toHaveBeenCalled();
});

test('the lens holds through impact, follows the core and opens before collection', () => {
    const nav = navigatorFor([]);
    nav.go('stir', true);
    const look = (wet, reduced = false) => nav.move(1 / 30, 0, 0, 0, false, reduced, 0, wet).fov;
    const initial = look(0);
    expect(look(0.24)).toBe(initial);
    let previous = initial,
        tight;
    for (let i = 8; i <= 420; i++) {
        const fov = look(i / 30);
        expect(Math.abs(fov - previous)).toBeLessThan(0.16);
        if (i === 150) tight = fov;
        previous = fov;
    }
    expect(tight).toBeLessThan(initial * 0.5);
    expect(previous).toBe(initial);
    nav.go('stir', true);
    expect(look(6, true)).toBe(initial);
    nav.go('stir', true, true);
    expect(look(6)).toBe(look(0));
});
