const { buildSync } = require('esbuild');
const { runInNewContext } = require('node:vm');
const { createShift, stations, contact } = require('../graphics/pilot-run');
const { controls, predict } = require('../graphics/pilot-model');
const { movement, sensorReading, actionTitle } = runInNewContext(
    buildSync({
        entryPoints: ['graphics/pilot-cycle.js'],
        bundle: true,
        format: 'iife',
        globalName: 'machines',
        write: false,
    }).outputFiles[0].text + ';machines'
);

test.each([20, 55, 90])('powder transfers once before the die reaches %i MPa', pressure => {
    const shift = createShift();
    shift.configure('press', pressure);
    shift.start(true);
    const { state } = shift;
    const maxima = { pan: 0, drum: 0, die: 0, pressure: 0, fill: 0 };
    let min = 1,
        max = 0,
        leak = 0;
    for (let frame = 0; frame <= 18 * 120; frame++) {
        const cycle = movement(state);
        for (const key of Object.keys(maxima)) {
            min = Math.min(min, cycle[key]);
            maxima[key] = Math.max(maxima[key], cycle[key]);
        }
        max = Math.max(max, cycle.pan + cycle.drum + cycle.die);
        if (cycle.pressure && cycle.die !== 1) leak++;
        if (state.completed < 3 && cycle.fill !== 0) leak++;
        shift.advance(1 / 120);
    }
    expect(min).toBe(0);
    expect(max).toBe(1);
    expect(maxima).toEqual({ pan: 1, drum: 1, die: 1, pressure: 1, fill: 1 });
    expect(leak).toBe(0);
    expect(sensorReading(state, stations[0], 1)).toContain('Transferred');
    expect(sensorReading(state, stations[2], 1)).toBe(pressure + ' MPa peak');
});

test('recommended settings are valid and give the stated comparison', () => {
    const recipe = Object.fromEntries(controls.map(c => [c.id, c.initial]));
    const { adjust, value } = predict(recipe);
    expect([adjust, value]).toEqual(['press', 45]);
    expect(predict({ ...recipe, [adjust]: value })).toMatchObject({
        seconds: 5.9,
        residue: 49,
        pass: true,
    });
});

test('the seated reader draws a separate sample before a single optical sweep', () => {
    const assay = stations.find(stop => stop.id === 'assay');
    const sample = phase => {
        const { state } = createShift({ completed: 5, active: 'assay', phase });
        return { ...movement(state), reading: sensorReading(state, assay, phase) };
    };
    expect(sample(0.59)).toMatchObject({ draws: 1, scan: 0, reading: 'Positioning probe' });
    const halfway = sample(0.679);
    expect(halfway).toMatchObject({ probe: 1, sweep: 1, scan: 0, reading: 'Drawing · 5.0 mL' });
    expect(halfway.draws).toBeCloseTo(1.5);
    expect(sample(0.758)).toMatchObject({ draws: 2, scan: 0, scanHeight: 0 });
    const scanning = sample(0.859);
    expect(scanning).toMatchObject({
        draws: 2,
        scan: 1,
        reading: expect.stringContaining('Scanning'),
    });
    expect(scanning.scanHeight).toBeCloseTo(0.5);
    expect(sample(0.97)).toMatchObject({
        draws: 2,
        scan: 0,
        scanHeight: 1,
        reading: 'Sample read',
    });
});

test('the story follows observed transfers and compares only after a split', () => {
    const shift = createShift();
    const { state } = shift;
    const title = () => actionTitle(state, movement(state));
    shift.start(true);
    expect(title()).toMatch(/weighing/i);
    shift.advance(4.85);
    expect(title()).toMatch(/moving/i);
    shift.advance(2.5);
    expect(title()).toMatch(/blending/i);
    shift.advance(18 + contact + 6.1 - 7.35);
    expect(title()).toBe('Still intact');
    shift.advance(0.4);
    expect(title()).toMatch(/clumps/i);
    shift.advance(6);
    expect(title()).toMatch(/vial/i);
    shift.advance(9);
    expect(state.history).toHaveLength(1);
    shift.repeat(state.history[0]);
    shift.configure('press', 45);
    shift.start(true);
    shift.advance(18 + contact + 5.8);
    expect(title()).toBe('The six-second test');
    shift.advance(0.2);
    expect(title()).toBe('0.5 s faster');
    shift.advance(9.5);
    expect(title()).toMatch(/inspecting/i);
    shift.advance(3);
    expect(title()).toMatch(/measuring/i);
});
