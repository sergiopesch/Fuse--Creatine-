// Animation frames sample an absolute 120 Hz clock. One Wasm call per frame,
// independent of the number of substeps. The largest seek is two shots.
export async function loadTank() {
    const response = await fetch('/assets/lab/bench/physics.wasm');
    if (!response.ok) throw new Error('Missing bench physics');
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
    const sim = instance.exports;
    let key = -1;
    const state = new Float32Array(sim.memory.buffer, sim.advance(0, false, 0), 68);
    const rings = state.subarray(4);
    return {
        stir: sim.stir,
        sample(run, cue) {
            const mixed = run.stage === 'mix';
            const falling = mixed || run.stage === 'release';
            // Mixing continues the drop. Seek and replay rebuild that same
            // path, including the last fraction of time before impact.
            const origin = cue.tick - Number(mixed);
            if (origin !== key) {
                key = origin;
                sim.reset();
            }
            const tick = Math.floor((run.phase + Number(mixed)) * cue.duration * 120);
            sim.advance(tick, falling, run.batch.compressionKpa);
            if (falling && run.flight > 0) {
                run.y =
                    state[0] +
                    0.037 * run.dissolve +
                    0.007 * Math.sin(4.34 * Math.max(0, run.impact));
                run.spin += state[1] * 0.28;
                run.x += Math.sin(state[1]) * 0.049;
            }
            run.twist = state[1];
            run.speed = state[2];
            run.wave = state[3];
            run.rings = rings;
        },
    };
}
