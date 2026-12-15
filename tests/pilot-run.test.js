const { createShift, stations, release, flightTime, contact } = require('../graphics/pilot-run');
const { predict, sample } = require('../graphics/pilot-model');

const resume = shift => createShift(JSON.parse(shift.serialize()));

test('moving between stations and waiting never starts a job', () => {
    const shift = createShift();
    for (const station of stations) {
        shift.state.station = station.id;
        expect(shift.advance(999)).toBeUndefined();
    }
    expect(shift.state.completed).toBe(0);
    for (const [i, station] of stations.entries()) {
        expect(shift.start()).toBe(true);
        expect(shift.start()).toBe(false);
        expect(shift.state.active).toBe(station.id);
        expect(shift.advance(999)).toBe(station.id);
        expect(shift.state.completed).toBe(i + 1);
        expect(shift.state.active).toBeNull();
        expect(resume(shift).state).toMatchObject({ completed: i + 1, active: null, phase: 1 });
    }
    expect(shift.start()).toBe(false);
    expect(shift.state.history).toHaveLength(1);
});

test('future settings can change mid-operation while active and completed settings stay locked', () => {
    const shift = createShift();
    shift.start(true);
    expect(shift.configure('grain', 40)).toBe(false);
    expect(shift.configure('press', 45)).toBe(true);
    expect(shift.advance(13)).toBe('blend');
    expect(shift.state.active).toBe('press');
    expect(shift.configure('grain', 70)).toBe(false);
    expect(shift.configure('press', 70)).toBe(false);
    const restored = resume(shift);
    expect(restored.state.phase).toBeCloseTo(0.8);
    expect(restored.state).toMatchObject({
        active: 'press',
        auto: true,
        settings: { grain: 90, press: 45 },
    });
    restored.advance(5);
    expect(restored.state.active).toBe('stir');
    restored.advance(0.625);
    expect(restored.state.elapsed).toBeCloseTo(0.625);
    expect(restored.state.wet).toBeCloseTo(0);
    restored.advance(15);
    expect(restored.state.active).toBe('assay');
    expect(restored.state.wet).toBeCloseTo(15);
    expect(restored.state.elapsed).toBeCloseTo(15.625);
    expect(restored.state.sample.residue).toBe(restored.state.result.residue);
    restored.advance(5);
    expect(restored.state.result.pass).toBe(true);
    expect(restored.state.history[0].settings.press).toBe(45);
});

test('wetting, breakup and assay share the clock from contact even after a reload', () => {
    const shift = createShift();
    shift.start(true);
    shift.advance(18.5);
    expect(shift.state.elapsed).toBeCloseTo(0.5);
    expect(shift.state.wet).toBe(0);
    expect(shift.state.sample).toEqual(sample(shift.state.settings, 0));
    shift.advance(0.125 + shift.state.result.seconds - 0.01);
    expect(shift.state.sample.broken).toBe(false);
    const restored = resume(shift);
    expect(restored.state.sample).toEqual(shift.state.sample);
    restored.advance(0.02);
    expect(restored.state.sample.broken).toBe(true);
    expect(restored.state.wet).toBeCloseTo(restored.state.result.seconds + 0.01);
    restored.advance(20);
    expect(restored.state.sample).toEqual(sample(restored.state.settings, 15));
    expect(resume(restored).state.sample).toEqual(restored.state.sample);
});

test('taking control permits the current job to finish without running the next', () => {
    const shift = createShift();
    shift.start(true);
    shift.advance(4.5);
    shift.state.auto = false;
    const restored = resume(shift);
    expect(restored.advance(99)).toBe('blend');
    expect(restored.state).toMatchObject({ completed: 2, active: null, auto: false });
    expect(restored.start(true)).toBe(true);
    expect(restored.advance(99)).toBe('assay');
    expect(restored.state.completed).toBe(6);
});

test('repeat attempts preserve the original report and create a new experiment', () => {
    const shift = createShift();
    shift.start(true);
    shift.advance(100);
    expect(shift.state.result.pass).toBe(false);
    const clone = resume(shift);
    expect(clone.state.completed).toBe(6);
    const first = clone.state.history[0];
    expect(Object.isFrozen(first.settings)).toBe(true);
    expect(Object.isFrozen(first.result)).toBe(true);
    expect(clone.repeat({ ...first })).toBe(false);
    expect(clone.repeat(first)).toBe(true);
    expect(clone.state.run).toBe(2);
    expect(clone.configure('press', 45)).toBe(true);
    clone.start(true);
    expect(clone.repeat(first)).toBe(false);
    clone.advance(100);
    expect(clone.state.history.map(h => h.result.pass)).toEqual([false, true]);
    expect(clone.state.history.map(h => h.settings.press)).toEqual([55, 45]);
    expect(clone.repeat(first)).toBe(true);
    expect(clone.state).toMatchObject({
        run: 3,
        settings: { press: 55 },
        completed: 0,
        wet: 0,
        elapsed: 0,
    });
});

test('only the ten latest runs survive reload and the next batch remains unique', () => {
    let shift = createShift();
    for (let run = 1; run <= 13; run++) {
        if (run > 1) shift.repeat(shift.state.history.at(-1));
        shift.start(true);
        shift.advance(39);
        shift = resume(shift);
        expect(shift.state.run).toBe(run);
    }
    expect(shift.state.history.map(h => h.run)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
});

test('invalid saves and off-grid settings never contribute invented measurements', () => {
    const shift = createShift({
        settings: { press: 42, stir: 0 },
        completed: 100,
        phase: 1.1,
        active: 'grain',
        auto: true,
        history: [null, { run: 0 }, { run: 1, settings: { grain: 35 } }, { run: 2, settings: {} }],
        finished: true,
    });
    expect(shift.state).toMatchObject({
        run: 1,
        active: null,
        auto: false,
        phase: 0,
        completed: 0,
        settings: { press: 55, stir: 0 },
    });
    expect(shift.state.history).toEqual([]);
    for (const value of [17, 32, 55.5, 91, '50', NaN])
        expect(shift.configure('press', value)).toBe(false);
    for (const id of ['imaginary', 'assay', '__proto__'])
        expect(shift.configure(id, 50)).toBe(false);
    shift.start(true);
    for (const delta of [0, -4, NaN, Infinity]) expect(shift.advance(delta)).toBeUndefined();
    expect(shift.state.phase).toBe(0);
    shift.advance(100);
    const data = JSON.parse(shift.serialize());
    data.history[0].result = { pass: true, seconds: 0, residue: 0 };
    const restored = createShift(data);
    expect(restored.state.result).toEqual(predict(shift.state.settings));
    expect(restored.state.result.pass).toBe(false);
});

test('delegated final state is identical at 30, 60 and 120 Hz and in a single long frame', () => {
    const single = createShift();
    single.start(true);
    single.advance(38.625);
    expect(single.state.history).toHaveLength(1);
    for (const fps of [30, 60, 120]) {
        const shift = createShift();
        shift.start(true);
        for (let i = 0; i < Math.ceil(38.625 * fps); i++) shift.advance(1 / fps);
        expect(shift.state).toEqual(single.state);
    }
});

test('the jaws release before a 156 mm drop shared by the rig and close-up', () => {
    expect(0.5 * 9.81 * flightTime ** 2).toBeCloseTo(0.156, 6);
    expect(release + flightTime).toBeCloseTo(contact, 6);
    const shift = createShift({ completed: 4 });
    shift.start();
    shift.advance(release);
    expect(shift.state.jaws).toBeCloseTo(1);
    expect(shift.state.fall).toBeCloseTo(0);
    shift.advance(flightTime / 2);
    const restored = resume(shift);
    expect(restored.state.fall ** 2).toBeCloseTo(0.25);
    expect(restored.state.wet).toBe(0);
    restored.advance(flightTime / 2);
    expect(restored.state.fall).toBeCloseTo(1);
    expect(restored.state.wet).toBeCloseTo(0);
    restored.advance(0.1);
    expect(restored.state.wet).toBeCloseTo(0.1);
});
