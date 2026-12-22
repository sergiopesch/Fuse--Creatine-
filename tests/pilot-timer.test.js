const { lamps, timer } = require('../graphics/pilot-timer');
const { targets } = require('../graphics/pilot-model');

const at = (wet, seconds, rest = {}) =>
    timer({ active: 'stir', completed: 4, wet, result: { seconds }, ...rest });

test('the ring fills one lamp for every tenth of a second', () => {
    expect(lamps).toBe(targets.seconds * 10);
    expect(at(0, 5)).toEqual({ lit: 0, tone: 'off' });
    expect(at(1, 5)).toEqual({ lit: 10, tone: 'run' });
    expect(at(4.95, 5)).toEqual({ lit: 49, tone: 'run' });
});

test('a split inside the limit holds its time, and a late block turns the ring red', () => {
    expect(at(5, 5)).toEqual({ lit: 50, tone: 'met' });
    expect(at(14, 5)).toEqual({ lit: 50, tone: 'met' });
    expect(at(6, 6)).toEqual({ lit: 60, tone: 'met' });
    expect(at(6, 6.4)).toEqual({ lit: 60, tone: 'run' });
    expect(at(6.2, 6.4)).toEqual({ lit: 60, tone: 'late' });
    expect(at(15, 6.4)).toEqual({ lit: 60, tone: 'late' });
});

test('the ring stays on through analysis and clears for the next batch', () => {
    const done = { active: 'assay', completed: 5 };
    expect(at(15, 5, done)).toEqual({ lit: 50, tone: 'met' });
    expect(at(0, 5, { active: 'grain', completed: 0 })).toEqual({ lit: 0, tone: 'off' });
});
