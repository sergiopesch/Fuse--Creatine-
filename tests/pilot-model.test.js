const { controls, predict, sample, targets } = require('../graphics/pilot-model');
const defaults = Object.fromEntries(controls.map(({ id, initial }) => [id, initial]));

test('the screening goal needs both mechanical breakup and dispersion', () => {
    expect(predict(defaults)).toMatchObject({
        seconds: 6.4,
        residue: 56,
        pass: false,
        adjust: 'press',
    });
    expect(predict({ press: 45 })).toMatchObject({
        seconds: 5.9,
        residue: 49,
        pass: true,
        adjust: null,
    });
    expect(predict({ press: 20 })).toMatchObject({ seconds: 4.6, residue: 187, pass: false });
    const fast = sample({ press: 20 }, 5);
    expect(fast.broken).toBe(true);
    expect(fast.residue).toBeGreaterThan(targets.residue);
    const slow = predict({ press: 90, heat: 90, grain: 50 });
    expect(slow.seconds).toBeGreaterThan(targets.seconds);
    expect(slow.residue).toBeLessThan(targets.residue);
    expect(slow.pass).toBe(false);
    expect(predict({ grain: 20, blend: 80, press: 70, heat: 90, stir: 600 })).toMatchObject({
        seconds: 6,
        residue: 50,
        pass: true,
    });
});

test('a finer cut helps to a point and changes to the other stations have consequences', () => {
    expect(predict({ grain: 60 }).residue).toBeLessThan(predict({ grain: 160 }).residue);
    expect(predict({ grain: 20 }).residue).toBeGreaterThan(predict({ grain: 60 }).residue);
    for (const id of ['heat', 'stir', 'blend']) {
        const { min, max } = controls.find(control => control.id === id);
        const low = predict({ [id]: min });
        const high = predict({ [id]: max });
        expect(low.seconds).toBeGreaterThan(high.seconds);
        expect(low.residue).toBeGreaterThan(high.residue);
        expect(high.pass).toBe(true);
        expect(low.adjust).toBe(id);
    }
});

test('seeking reconstructs the same cup and preserves mass during release, cooling and settling', () => {
    const start = sample(defaults, 0);
    expect(start).toEqual({
        solid: 1,
        dispersed: 0,
        residue: 3000,
        broken: false,
        temperature: 72,
    });
    const end = sample(defaults, targets.window);
    let previous = start;
    for (let frame = 1; frame <= targets.window * 10; frame++) {
        const current = sample(defaults, frame / 10);
        expect(current.temperature).toBeLessThanOrEqual(previous.temperature);
        expect(current.temperature).toBeGreaterThan(21);
        expect(current.solid).toBeLessThanOrEqual(previous.solid);
        expect(current.residue).toBeLessThanOrEqual(previous.residue);
        expect(current.dispersed).toBeGreaterThanOrEqual(previous.dispersed);
        expect(current.solid + current.dispersed).toBeLessThanOrEqual(1);
        expect(Math.abs(current.residue - 3000 * (1 - current.dispersed))).toBeLessThan(1);
        previous = current;
    }
    expect(previous).toEqual(end);
    expect(end.residue).toBe(predict(defaults).residue);
});

test('all corners of the station ranges finish inside the test window', () => {
    for (let mask = 0; mask < 2 ** controls.length; mask++) {
        const settings = Object.fromEntries(
            controls.map(({ id, min, max }, i) => [id, mask & (1 << i) ? max : min])
        );
        const result = predict(settings);
        expect(result.seconds).toBeLessThan(targets.window);
        expect(sample(settings, result.seconds - 0.001).broken).toBe(false);
        expect(sample(settings, result.seconds)).toMatchObject({ broken: true, solid: 0 });
        expect(sample(settings, targets.window).residue).toBe(result.residue);
        expect(result.residue).toBeGreaterThan(0);
        if (!result.pass) {
            expect(controls.map(c => c.id)).toContain(result.adjust);
            expect(result.advice).toBeTruthy();
        }
    }
});

test('incomplete saves, malformed values and invalid times stay bounded', () => {
    expect(predict({ heat: Infinity, blend: NaN, stir: '350', press: null })).toEqual(
        predict(defaults)
    );
    expect(predict({ stir: -100, grain: 500 })).toEqual(predict({ stir: 0, grain: 160 }));
    expect(sample(null, -1)).toEqual(sample(defaults, 0));
    expect(sample({}, NaN)).toEqual(sample(defaults, 0));
});
