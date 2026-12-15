/* global module */
// Illustrative screening model. All rates and thresholds are game parameters.
// See docs/pilot-science.md for the mass balance and assumptions.
const controls = [
    {
        id: 'grain',
        label: 'Particle size',
        min: 20,
        max: 160,
        step: 10,
        unit: 'µm',
        initial: 90,
        help: 'Small grains expose more surface. Very fine powder can stick together.',
    },
    {
        id: 'blend',
        label: 'Dry blend',
        min: 10,
        max: 120,
        step: 10,
        unit: 's',
        initial: 40,
        help: 'Longer mixing breaks up dry pockets. The gain tails off as the blend evens out.',
    },
    {
        id: 'press',
        label: 'Compaction pressure',
        min: 20,
        max: 90,
        step: 5,
        unit: 'MPa',
        initial: 55,
        help: 'A tight square wets slowly. A fragile one can shed stubborn clumps.',
    },
    {
        id: 'heat',
        label: 'Coffee temperature',
        min: 50,
        max: 90,
        step: 2,
        unit: '°C',
        initial: 72,
        help: 'Warmer coffee speeds wetting in the model. The cup cools during the test.',
    },
    {
        id: 'stir',
        label: 'Stirring speed',
        min: 0,
        max: 800,
        step: 50,
        unit: 'rpm',
        initial: 350,
        help: 'Moving coffee renews liquid at the surface. Doubling the speed gives a smaller gain.',
    },
];
const targets = { seconds: 6, residue: 50, window: 15 };
const initialMass = 3000; // mg of simulated sample
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
function read(settings, control) {
    const { id, min, max, initial } = control;
    const value = settings?.[id];
    return Number.isFinite(value) ? clamp(value, min, max) : initial;
}

function kinetics(settings) {
    const grain = read(settings, controls[0]);
    const blend = read(settings, controls[1]);
    const press = read(settings, controls[2]);
    const heat = read(settings, controls[3]);
    const stir = read(settings, controls[4]);

    // Smooth penalties for cohesive fines and early shedding from a weak block.
    const fines = (Math.max(0, 50 - grain) / 30) ** 2;
    const fragile = (Math.max(0, 40 - press) / 20) ** 2;
    const pockets = Math.exp((40 - blend) / 40) - 1;
    const current = Math.sqrt(stir / 350);

    // Resolve the breakup event on the same tenth of a second as the display.
    const seconds =
        Math.round(
            (64 *
                (1 + 0.008 * (press - 55)) *
                (1 + 0.16 * pockets + 0.1 * fines) *
                (1 - 0.006 * (heat - 72))) /
                (0.8 + 0.2 * current)
        ) / 10;
    const rate =
        0.37 *
        Math.cbrt(90 / grain) *
        (1 - 0.6 * fines) *
        (1 - 0.38 * fragile) *
        (1 - 0.19 * pockets) *
        (1 + 0.01 * (heat - 72)) *
        (0.52 + 0.48 * current);
    return { seconds, rate, heat };
}

function observe({ seconds, rate, heat }, t) {
    // After a wetting lag the square sheds material uniformly until breakup.
    // Integrate the first-order decay of all released portions exactly. A seek
    // or a missed frame has no effect on the balance of solid + clumps + dispersed.
    const lag = seconds * 0.2;
    const duration = seconds - lag;
    const releasedFor = clamp(t - lag, 0, duration);
    const solid = 1 - releasedFor / duration;
    const clumps =
        (-Math.expm1(-rate * releasedFor) / (duration * rate)) *
        Math.exp(-rate * Math.max(0, t - seconds));
    const remainder = clamp(solid + clumps, 0, 1);
    return {
        temperature: Math.round(10 * (21 + (heat - 21) * Math.exp(-t / 520))) / 10,
        solid,
        // Use the upper milligram so trace amounts never display as zero.
        residue: Math.ceil(initialMass * remainder),
        dispersed: 1 - remainder,
        broken: t >= seconds,
    };
}

function sample(settings, elapsedSeconds = 0) {
    return observe(
        kinetics(settings),
        Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
    );
}

function score({ seconds, residue }) {
    return (
        Math.max(0, seconds / targets.seconds - 1) +
        Math.log(Math.max(1, residue / targets.residue))
    );
}

// Try one change at a time against the actual batch. Keep the other four
// controls fixed, including for difficult cases that need several passes.
function suggestion(settings) {
    let best = Infinity;
    let choice;
    for (const [adjust, direction, value, advice] of [
        ['press', -1, 45, 'Ease the press so coffee can reach the core sooner.'],
        ['press', 1, 40, 'Firm up the square to limit loose clumps.'],
        ['grain', -1, 60, 'Try a finer cut to expose more surface.'],
        ['grain', 1, 50, 'Try a coarser cut to separate the fines.'],
        ['blend', 1, 120, 'Give the dry mixer more time to even out the blend.'],
        ['stir', 1, 800, 'Increase the stirring speed to sweep away loose grains.'],
        ['heat', 1, 90, 'Compare a warmer cup at the same stirring speed.'],
    ]) {
        const control = controls.find(item => item.id === adjust);
        const current = read(settings, control);
        if (Math.sign(value - current) !== direction) continue;
        const trial = kinetics({ ...settings, [adjust]: value });
        const { residue } = observe(trial, targets.window);
        const loss = score({ seconds: trial.seconds, residue });
        if (loss < best) {
            best = loss;
            choice = { adjust, value, advice };
            if (!loss) break;
        }
    }
    return choice;
}

function predict(settings = {}) {
    const model = kinetics(settings);
    const { seconds } = model;
    const { residue } = observe(model, targets.window);
    const slow = seconds > targets.seconds;
    const grainy = residue > targets.residue;
    const pass = !slow && !grainy;
    const reason = slow
        ? grainy
            ? 'The core held too long and clumps remained.'
            : 'The grains dispersed, but the core held too long.'
        : grainy
          ? 'The core broke up in time. Clumps remained.'
          : 'Both readings met the simulation targets.';
    const next = pass
        ? { adjust: null, advice: 'A physical comparison would need to check residue and flavour.' }
        : suggestion(settings);
    return { seconds, residue, pass, reason, ...next };
}

module.exports = { controls, targets, sample, predict };
