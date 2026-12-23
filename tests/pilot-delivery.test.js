const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { stations } = require('../graphics/pilot-run');
const { createDelivery, stresses, stance, shifting, lines } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export * from './graphics/lab-prosody.js';
                export { lines } from './graphics/pilot-lines.js';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'delivery',
        write: false,
    }).outputFiles[0].text + ';delivery'
);
const crew = stations.map(({ owner }) => owner.toLowerCase());
const spoken = Object.values(lines).filter(line => line.phones);

test('every recorded line has several stressed words, spaced and within the voice', () => {
    for (const line of spoken) {
        const beats = stresses(line);
        expect(beats.length).toBeGreaterThan(1);
        expect(Math.max(...beats.map(beat => beat.weight))).toBe(1);
        beats.forEach((beat, i) => {
            expect(beat.at).toBeLessThan(beats.end);
            if (i) expect(beat.at - beats[i - 1].at).toBeGreaterThan(0.34);
        });
        expect(beats.end).toBeLessThanOrEqual(line.duration + 0.04);
    }
});

test('the head and hand follow a line smoothly and come to rest after it', () => {
    for (const line of spoken) {
        const index = crew.indexOf(line.speaker);
        const deliver = createDelivery(line.speaker, index);
        const beats = stresses(line);
        const at = seconds => ({ ...deliver(4 + seconds, { beats, seconds }, 1) });
        let previous = at(-0.5),
            turn = 0,
            raised = 0;
        expect(previous.raise).toBe(0);
        for (let i = -30; i < 60 * (line.duration + 0.6); i++) {
            const pose = at(i / 60);
            for (const axis of ['nod', 'yaw', 'roll']) {
                expect(Math.abs(pose[axis])).toBeLessThan(0.13);
                // No faster than 1.4 radians per second.
                expect(Math.abs(pose[axis] - previous[axis])).toBeLessThan(1.4 / 60);
            }
            turn = Math.max(turn, Math.hypot(pose.nod, pose.yaw, pose.roll));
            raised = Math.max(raised, pose.raise);
            previous = pose;
        }
        expect(turn).toBeGreaterThan(0.03);
        expect(raised).toBeGreaterThan(0.6);
        expect(previous.raise).toBe(0);
        expect(previous.nod).toBeCloseTo(0);
        // Seeking gives the same pose as playing.
        const middle = at(line.duration / 2);
        at(0.1);
        expect(at(line.duration / 2)).toEqual(middle);
    }
});

test('people stand on one leg, then the other, without floating', () => {
    let held = 0,
        left = 0,
        right = 0;
    for (let i = 1; i < 3600; i++) {
        const value = stance(i / 60);
        const step = Math.abs(value - stance((i - 1) / 60));
        expect(Math.abs(value)).toBeLessThanOrEqual(1);
        expect(step).toBeLessThan(0.04);
        if (step === 0) held++;
        if (value > 0.4) left++;
        if (value < -0.4) right++;
        expect(Math.abs(shifting(i / 60, 3, 3.3, 0.6))).toBeLessThanOrEqual(1);
    }
    expect(held).toBeGreaterThan(1800);
    expect(left).toBeGreaterThan(300);
    expect(right).toBeGreaterThan(300);
});
