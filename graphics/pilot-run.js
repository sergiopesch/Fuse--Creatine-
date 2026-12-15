/* global module, require */
const { controls, predict, sample, targets } = require('./pilot-model');
const { scale } = require('./pilot-scale');

// First contact is 625 ms into the instrument shot. Only time in the coffee
// counts towards the 15-second screening window.
const contact = 0.625;
// The camera close-up and the full-size release rig share one drop.
const flightTime = Math.sqrt((2 * scale.clearance) / scale.gravity);
const release = contact - flightTime;
const stirDuration = contact + targets.window;
const historySize = 10;

const stations = [
    ['grain', 'Raw ingredients', 'Jules', 'Weigh 3 g', 4],
    ['blend', 'Blending', 'Nina', 'Blend powder', 5],
    ['press', 'Compaction', 'Theo', 'Press capsule', 5],
    ['heat', 'Temperature', 'Ava', 'Prepare coffee', 4],
    ['stir', 'Mixing', 'Mira', 'Drop capsule', stirDuration],
    ['assay', 'Analysis', 'Max', 'Scan sample', 5],
].map(([id, name, owner, action, duration], index) => ({
    id,
    name,
    owner,
    action,
    duration,
    index,
    control: controls.find(c => c.id === id),
}));
const stirIndex = stations.findIndex(station => station.id === 'stir');

function valid(control, value) {
    const { min, max, step } = control;
    return Number.isInteger(value) && value >= min && value <= max && (value - min) % step === 0;
}

// Predictions are always derived from the settings. Ignore any readings
// supplied by storage. Changing a setting creates a new immutable snapshot.
function batch(run, input) {
    const settings = Object.freeze(
        Object.fromEntries(
            controls.map(c => [c.id, valid(c, input?.[c.id]) ? input[c.id] : c.initial])
        )
    );
    return Object.freeze({ run, settings, result: Object.freeze(predict(settings)) });
}

function restoreHistory(saved) {
    const records = [];
    if (Array.isArray(saved)) {
        for (const entry of saved.slice(-historySize)) {
            if (
                !Number.isSafeInteger(entry?.run) ||
                entry.run <= (records.at(-1)?.run || 0) ||
                entry.run === Number.MAX_SAFE_INTEGER
            )
                continue;
            if (controls.every(c => valid(c, entry.settings?.[c.id])))
                records.push(batch(entry.run, entry.settings));
        }
    }
    return records;
}

function createShift(saved) {
    const history = restoreHistory(saved?.history);
    const last = history.at(-1);
    const finished = saved?.finished === true && !!last;
    const progress = saved?.completed;
    const validProgress = Number.isInteger(progress) && progress >= 0 && progress < stations.length;
    const completed = finished ? stations.length : validProgress ? progress : 0;
    const active =
        !finished && validProgress && saved.active === stations[completed].id ? saved.active : null;
    const phase =
        Number.isFinite(saved?.phase) && saved.phase >= 0 && saved.phase < 1 ? saved.phase : 0;
    const state = {
        ...(finished ? last : batch((last?.run || 0) + 1, saved?.settings)),
        completed,
        active,
        phase: active ? phase : Number(completed > 0),
        elapsed: 0,
        wet: 0,
        station: null,
        talking: null,
        vocal: 0,
        auto: !!active && saved.auto === true,
        history,
    };

    function refresh() {
        state.elapsed =
            state.completed > stirIndex
                ? stirDuration
                : state.active === 'stir'
                  ? stirDuration * state.phase
                  : 0;
        // One airborne interval for both cameras. The rig continues to
        // retract after contact, the close-up clamps to the waterline.
        state.fall = (state.elapsed - release) / flightTime;
        state.jaws = Math.min(1, state.elapsed / release);
        state.wet = Math.max(0, state.elapsed - contact);
        state.sample = sample(state.settings, state.wet);
    }
    refresh();

    function serialize() {
        const { completed, settings, phase, active, auto } = state;
        return JSON.stringify({
            completed,
            finished: completed === stations.length,
            settings,
            phase,
            active,
            auto,
            history: history.map(({ run, settings }) => ({ run, settings })),
        });
    }

    // Lock a setting as its operation starts. A future station may still be
    // configured while the sample is on a colleague's bench.
    function configure(id, value) {
        const station = stations.find(s => s.id === id);
        if (
            !station?.control ||
            state.completed > station.index ||
            state.active === id ||
            !valid(station.control, value)
        )
            return false;
        Object.assign(state, batch(state.run, { ...state.settings, [id]: value }));
        refresh();
        return true;
    }

    function start(auto = false) {
        if (state.active || state.completed === stations.length) return false;
        state.active = stations[state.completed].id;
        state.auto = auto;
        state.phase = 0;
        refresh();
        return true;
    }

    // A slow frame may span multiple handoffs under delegation. Retain any
    // overshoot and return the most recent handoff for the voice channel.
    function advance(seconds) {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        let handoff;
        while (state.active) {
            const current = stations[state.completed];
            const remaining = (1 - state.phase) * current.duration;
            if (seconds + 1e-8 < remaining) {
                state.phase += seconds / current.duration;
                refresh();
                break;
            }
            handoff = current.id;
            state.phase = 1;
            state.completed++;
            state.active = null;
            refresh();
            if (state.completed === stations.length) {
                const { run, settings, result } = state;
                history.push(Object.freeze({ run, settings, result }));
                if (history.length > historySize) history.shift();
                state.auto = false;
            } else if (state.auto) {
                seconds = Math.max(0, seconds - remaining);
                start(true);
            }
        }
        return handoff;
    }
    function repeat(record) {
        if (state.completed !== stations.length || !history.includes(record)) return false;
        Object.assign(state, {
            ...batch(history.at(-1).run + 1, record.settings),
            completed: 0,
            phase: 0,
            active: null,
            auto: false,
        });
        refresh();
        return true;
    }
    return { state, start, configure, advance, serialize, repeat };
}
module.exports = { stations, createShift, contact, flightTime, release };
