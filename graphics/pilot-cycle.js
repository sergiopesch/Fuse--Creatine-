// All views sample the same machine clock. Each phase runs from 0 to 1,
// and the clock stops between operations when the visitor is in control.
const clamp = n => Math.max(0, Math.min(1, n));
function ease(x, a, b) {
    return smooth(clamp((x - a) / (b - a)));
}
function smooth(f) {
    return f * f * (3 - 2 * f);
}

// Pipette takes a witness vial during the last seconds of mixing.
// The reader takes a second aliquot at the assay bench.
export function sampleProgress(wet) {
    return clamp((wet - 13.8) / (14.84 - 13.8));
}
export function witness(wet) {
    return smooth(sampleProgress(wet));
}

// Integral of a smooth speed ramp. The wet clock controls rotation even
// when the camera changes. At zero rpm only waves and inlet flow remain.
function turns(time, span) {
    const x = clamp(time / span);
    return span * x ** 3 * (1 - 0.5 * x) + Math.max(0, time - span);
}

export function movement({ completed, phase, active, settings, wet = 0 }) {
    const at = (key, index) => (active === key ? phase : Number(completed > index));
    const grain = at('grain', 0);
    const blend = at('blend', 1);
    const press = at('press', 2);
    const heat = at('heat', 3);

    // The measured powder travels through a hose for one second before
    // arriving at the drum. Neither station owns the mass still in transit.
    const dose = ease(grain, 0.25, 0.825);
    const drawn = ease(blend, 0.232, 0.369);
    const received = ease(blend, 0.432, 0.569);
    const spin = clamp((blend - 0.485) / 0.489);
    const force = (settings.press - 20) / 70;
    const squeeze = ease(press, 0.391, 0.54 + 0.065 * force);
    const drained = ease(press, 0.017, 0.163);
    const die = ease(press, 0.185, 0.368);
    const fill = ease(heat, 0.24, 0.928);
    const aliquot = ease(at('assay', 5), 0.39, 0.548);
    return {
        dose,
        pan: dose - drawn,
        drum: received - drained,
        die,
        spin,
        angle: 2 * Math.PI * (1.5 + 0.035 * settings.blend) * ease(spin, 0, 1),
        speed: 4 * spin * (1 - spin),
        force,
        squeeze,
        closed: ease(press, 0.37, 0.391) * (1 - ease(press, 0.63, 0.818)),
        aliquot,
        draws: witness(wet) + aliquot,
        turn: 0.002 * settings.stir * (turns(wet, 0.7) - turns(wet - 13.5, 1.5)),
        pressure: squeeze * (1 - ease(press, 0.63, 0.818)),
        fill,
        pour: ease(heat, 0.21, 0.26) * (1 - ease(heat, 0.89, 0.94)),
    };
}

export function sensorReading(state, stop, p) {
    const { settings, sample, wet, result, completed } = state;
    const cycle = movement(state);
    switch (stop.id) {
        case 'grain':
            return (
                (3 * cycle.pan).toFixed(2) +
                ' g' +
                (completed && !cycle.pan ? ' · Transferred' : '')
            );
        case 'blend':
            if (state.active === 'blend' && !cycle.spin)
                return cycle.drum ? 'Filling drum' : 'Drawing powder';
            return Math.round(settings.blend * cycle.spin) + ' / ' + settings.blend + ' s';
        case 'press':
            return p >= 0.818
                ? settings.press + ' MPa peak'
                : Math.round(settings.press * cycle.pressure) + ' MPa';
        case 'heat':
            return p === 1
                ? sample.temperature.toFixed(1) + ' °C'
                : Math.round(21 + (settings.heat - 21) * cycle.fill) + ' °C';
        case 'stir':
            if (!cycle.fill) return 'Awaiting coffee';
            if (completed < 4) return 'Filling';
            return (
                wet.toFixed(1) +
                ' s · ' +
                (sample.broken
                    ? 'Split at ' + result.seconds.toFixed(1) + ' s'
                    : wet
                      ? 'Intact'
                      : state.fall > 0
                        ? 'Falling'
                        : 'Ready')
            );
        case 'assay':
            if (completed === 6) return result.residue + ' mg';
            if (state.active === 'assay') return 'Scanning · ' + Math.floor(100 * p) + '%';
            return completed === 5 ? 'Sample ready' : 'Awaiting sample';
    }
}
