const { dirname, join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { createShift, release, stations } = require('../graphics/pilot-run');
const {
    followPour,
    navigatorFor,
    createCrew,
    Group,
    PerspectiveCamera,
    Vector3,
    sampleTap,
    reader,
} = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { followPour } from './graphics/pilot-floor.js';
                export {Group, Vector3, PerspectiveCamera} from 'three';
                export {createCrew} from './graphics/pilot-crew.js';
                export {reader} from './graphics/pilot-cycle.js';
                export {sampleTap} from './graphics/pilot-transfer.js';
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
    {
        AbortController,
        ArrayBuffer,
        TextDecoder,
        Event,
        EventTarget,
        addEventListener() {},
        window: { addEventListener() {} },
        document: { documentElement: { classList: { toggle() {} } } },
        matchMedia: () => ({ matches: false, addEventListener() {} }),
    }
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
    const look = (wet, reduced = false) =>
        nav.move(1 / 30, 0, 0, 0, false, reduced, 0, { wet }).fov;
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

test.each([
    [390, 844, 60],
    [320, 686, 16],
    [844, 390, 24],
    [1440, 900, 120],
])('the courier docks and the sample stays in frame at %i × %i, %i fps', (width, height, fps) => {
    const shift = createShift();
    const s = shift.state;
    const parent = new Group();
    const sample = new Vector3();
    const crew = createCrew(
        [...stations.map(station => station.owner.toLowerCase()), 'pipette'].map(id => ({
            id,
            model: { parent },
            pose() {},
        })),
        sample
    );
    const nav = navigatorFor([], null, sample);
    const camera = new PerspectiveCamera();
    const pour = followPour(nav);
    const dt = 1 / fps;
    let inspection = 0,
        filling = 0,
        delivery = 0,
        drawing = 0;
    shift.start(true);
    s.station = 'grain';
    nav.go('grain', true);
    for (let frame = 1; frame <= 42 * fps && s.active; frame++) {
        const handoff = shift.advance(dt);
        if (handoff && s.active) {
            s.station = s.active;
            pour.go(s.active, false);
        }
        pour.update(s, true, false);
        nav.move(handoff ? 0 : dt, 0, 0, 0, false, false, inspection, s);
        nav.project(camera, width, height);
        inspection = crew(frame * dt, s, camera.position);
        if (s.active === 'stir' && s.wet >= 13.8) {
            filling++;
            expect(Math.hypot(sample.x - sampleTap[0], sample.z - sampleTap[2])).toBeLessThan(
                0.009
            );
            expect(sample.y).toBeGreaterThan(sampleTap[1]);
        } else if (s.active === 'assay') {
            delivery++;
            if (s.phase > reader.draw && s.phase < reader.full) {
                // Endpoints of the reader's intake, opposite the courier.
                drawing++;
                for (const y of [1.32, 1.75]) {
                    const inlet = new Vector3(5.935, y, -2.78).project(camera);
                    expect(Math.abs(inlet.x)).toBeLessThan(0.86);
                    expect(Math.abs(inlet.z)).toBeLessThan(1);
                    expect(inlet.y).toBeLessThan(0.78);
                    expect(inlet.y).toBeGreaterThan(-0.48);
                }
            }
        } else continue;
        // Keep the sample inside the viewport and above the bottom controls.
        const p = sample.clone().project(camera);
        expect(Math.abs(p.x)).toBeLessThan(0.86);
        expect(Math.abs(p.z)).toBeLessThan(1);
        expect(p.y).toBeLessThan(0.78);
        expect(p.y).toBeGreaterThan(width > height && height < 611 ? -0.48 : -0.56);
    }
    expect(filling).toBeGreaterThan(fps);
    expect(delivery).toBeGreaterThan(4 * fps);
    expect(drawing).toBeGreaterThan(0.7 * fps);
});

test('collection respects user control and never starts a late chase', () => {
    const nav = { go: jest.fn() };
    const pour = followPour(nav);
    const mix = { active: 'stir', station: 'stir', auto: true, wet: 12 };
    pour.update(mix, false, false);
    pour.update(mix, true, true);
    pour.update({ ...mix, wet: 13.6 }, true, false);
    expect(nav.go).not.toHaveBeenCalled();
    pour.update(mix, true, false);
    expect(nav.go).toHaveBeenLastCalledWith('collection', false);
    pour.update(mix, false, false);
    expect(nav.go).toHaveBeenLastCalledWith('stir', false);
    pour.update(mix, true, false);
    pour.go('stir', false, true);
    pour.go('assay', false);
    expect(nav.go).toHaveBeenLastCalledWith('assay', false, false);
});
