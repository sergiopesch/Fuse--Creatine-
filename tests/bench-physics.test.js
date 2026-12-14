const fs = require('node:fs');
const path = require('node:path');
const moduleBytes = fs.readFileSync(path.join(__dirname, '../assets/lab/bench/physics.wasm'));
const sim = new WebAssembly.Instance(new WebAssembly.Module(moduleBytes)).exports;
const at = tick => Array.from(new Float32Array(sim.memory.buffer, sim.advance(tick, true, 20), 68));
beforeEach(() => sim.reset());
test('the dry square falls 21.1 mm, then displaces coffee on the contact tick', () => {
    expect(at(410)[0]).toBeCloseTo(-0.425, 4);
    expect(at(489)[0]).toBeLessThan(-0.1545);
    expect(
        at(489)
            .slice(4)
            .every(v => v === 0)
    ).toBe(true);
    expect(at(490)[0]).toBeGreaterThan(-0.1545);
    expect(at(490)[4]).toBeLessThan(0);
    expect(
        at(540)
            .slice(4)
            .some(v => Math.abs(v) > 0.001)
    ).toBe(true);
    expect(at(1020)[0]).toBeCloseTo(0, 4);
});
test('30, 60 and 120 Hz presentation and a reverse seek produce the same state', () => {
    const expected = at(554);
    for (const stride of [1, 2, 4]) {
        sim.reset();
        for (let tick = 0; tick < 554; tick += stride) at(tick);
        expect(at(554)).toEqual(expected);
    }
    at(1860);
    expect(at(554)).toEqual(expected);
});
test('pointer momentum and ripples settle and cannot advance while paused', () => {
    at(540);
    sim.stir(5, 0.4);
    const start = at(560);
    expect(start[1]).toBeGreaterThan(0);
    expect(at(560)).toEqual(start);
    const settled = at(2040);
    expect(settled[2]).toBeCloseTo(0, 4);
    expect(settled.slice(4).every(h => Math.abs(h) < 0.0001)).toBe(true);
});
