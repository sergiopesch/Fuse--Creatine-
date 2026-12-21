/* global module, require */
const { targets } = require('./pilot-model');

const lamps = 60;

// The ring fills until the block splits, then holds that reading. A block
// that outlasts the limit turns the full ring red.
function timer({ active, completed, wet = 0, result }) {
    if (!wet || (active !== 'stir' && completed < 5)) return { lit: 0, tone: 'off' };
    const split = result.seconds;
    const time = Math.min(wet, split);
    const lit = Math.min(lamps, Math.floor((time / targets.seconds) * lamps + 1e-6));
    const late = time > targets.seconds;
    return { lit, tone: late ? 'late' : wet >= split ? 'met' : 'run' };
}
module.exports = { lamps, timer };
