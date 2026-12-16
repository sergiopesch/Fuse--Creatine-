// All views sample the same machine clock. Each phase runs from 0 to 1,
// and the clock stops between operations when the visitor is in control.
import { targets } from './pilot-model.js';
import { scale } from './pilot-scale.js';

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

// In the five-second Analysis step the courier arrives as the probe docks.
// Hold the second draw for 790 ms, then read the full cell in one pass.
export const reader = { draw: 0.6, full: 0.758, end: 0.96 };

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
    const read = at('assay', 5);
    const aliquot = ease(read, reader.draw, reader.full);
    const scanHeight = ease(read, reader.full, reader.end);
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
        sweep: ease(read, 0.36, 0.5) * (1 - ease(read, 0.87, 0.99)),
        probe: ease(read, 0.51, reader.draw) * (1 - ease(read, reader.full, 0.86)),
        aliquot,
        scanHeight,
        scan: ease(scanHeight, 0, 0.05) * (1 - ease(scanHeight, 0.95, 1)),
        draws: witness(wet) + aliquot,
        turn: 0.002 * settings.stir * (turns(wet, 0.7) - turns(wet - 13.5, 1.5)),
        pressure: squeeze * (1 - ease(press, 0.63, 0.818)),
        fill,
        pour: ease(heat, 0.21, 0.26) * (1 - ease(heat, 0.89, 0.94)),
    };
}

// Stage directions describe the current mechanism. Do not use future
// results to name a split, even if we already have a model for it.
export function actionTitle(state, cycle) {
    const { active, wet, sample, settings } = state;
    switch (active) {
        case 'grain':
            return 'Weighing the dose';
        case 'blend':
            return cycle.spin ? 'Blending · sped up' : 'Moving the powder';
        case 'press':
            return cycle.die < 1 ? 'Filling the die' : 'Pressing the capsule';
        case 'heat':
            return 'Preparing the coffee';
        case 'stir':
            if (wet >= 12 && sample.broken) return 'Collecting a vial';
            if (sample.broken) {
                const previous = state.history.at(-1);
                const elapsed = state.result.seconds;
                if (previous && wet < elapsed + 3.5) {
                    const delta = elapsed - previous.result.seconds;
                    if (delta)
                        return (
                            Math.abs(delta).toFixed(1) + ' s ' + (delta > 0 ? 'slower' : 'faster')
                        );
                    return 'Same split time';
                }
                return settings.stir ? 'Dispersing clumps' : 'Checking for clumps';
            }
            if (wet >= targets.seconds) return 'Still intact';
            return 'The six-second test';
        case 'assay':
            return cycle.aliquot ? 'Measuring clumps' : 'Inspecting the vial';
    }
}

export function sensorReading(state, stop, p, cycle = movement(state)) {
    const { settings, sample, wet, result, completed } = state;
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
            if (state.active === 'assay') {
                if (cycle.aliquot === 0) return 'Positioning probe';
                if (!cycle.scanHeight)
                    return 'Drawing · ' + (scale.aliquot * 1e6 * cycle.aliquot).toFixed(1) + ' mL';
                if (cycle.scan > 0) return 'Scanning · ' + Math.floor(100 * cycle.scanHeight) + '%';
                return 'Sample read';
            }
            return completed === 5 ? 'Sample ready' : 'Awaiting sample';
    }
}
