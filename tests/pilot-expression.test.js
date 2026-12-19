const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { stations } = require('../graphics/pilot-run');
const { Group, Vector3, createExpression } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { Group, Vector3 } from 'three';
                export { createExpression } from './graphics/lab-performance.js';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'actors',
        write: false,
    }).outputFiles[0].text + ';actors'
);
const crew = stations.map(({ owner }) => owner.toLowerCase());

function performer(id) {
    const head = new Group();
    const face = (head.morphTargetInfluences = Array(7).fill(0));
    const expression = createExpression(id, { head, forearmL: new Group(), forearmR: new Group() });
    return { face, expression };
}

function contacts(expression, fps) {
    const floor = { dt: 1 / fps };
    const closed = [];
    let previous = 0;
    for (let step = 0; step <= 30 * fps; step++) {
        const lid = expression.blink(step / fps, 0, false, floor, 0);
        if (lid === 1 && previous < 1) closed.push(step / fps);
        previous = lid;
    }
    return closed;
}

test('each researcher has a distinct, reversible sequence of blinks and glances', () => {
    const blinks = new Set();
    const glances = new Set();
    for (const id of crew) {
        const { expression, face } = performer(id);
        function sample(t) {
            const lid = expression.blink(t, 0, false);
            expression.speak(t, 0, 0, 0, lid, 0, 0, 0, 0, 0);
            return face.slice();
        }
        const times = [0.32, 0.78, 1.08, 1.51, 3.26, 6.15, 11.13, 40.01];
        const forward = times.map(sample);
        expect(times.reverse().map(sample)).toEqual(forward.reverse());
        glances.add(forward.map(pose => pose[2].toFixed(2)).join(','));
        // At 10 fps the instant of complete lid contact often falls
        // between frames. Keep a fully closed sample on screen.
        const closed = contacts(expression, 10);
        const reference = contacts(expression, 120);
        expect(closed.length).toBeGreaterThan(3);
        expect(closed).toHaveLength(reference.length);
        closed.forEach((at, i) => expect(Math.abs(reference[i] - at)).toBeLessThan(0.1));
        blinks.add(closed.join(','));
    }
    expect(blinks.size).toBe(crew.length);
    expect(glances.size).toBe(crew.length);
});

test('each listening tilt settles after the nod and reverses slightly on a reply', () => {
    const tilts = new Set();
    for (const id of crew) {
        const { expression } = performer(id);
        const hear = expression.incline(0, 0, 0.35, 1, 0);
        const answer = expression.incline(0, 0, 0.35, 0, 1);
        expect(hear * answer).toBeLessThan(0);
        expect(Math.abs(answer)).toBeLessThan(Math.abs(hear));
        expect(Math.abs(hear)).toBeLessThan(0.07);
        expect(expression.incline(0, 0, 0.8, 1, 0)).toBe(0);
        tilts.add(hear);
    }
    expect(tilts.size).toBe(crew.length);
});

test('eye contact has small shifts while work targets and still frames stay locked', () => {
    const { face, expression } = performer('nina');
    const target = expression.eyePosition(new Vector3());
    target.z += 1;
    const floor = { dt: 1 / 30 };
    function watch(t, social) {
        expression.speak(t, 0, 0, 0, 0, 0, 0, 0, 0, 0, floor);
        expression.attend(target, 1, social);
        expression.settle(floor);
        return Math.hypot(face[2], face[3]);
    }
    let extent = 0;
    for (let i = 0; i < 100; i++) {
        const time = i * floor.dt;
        extent = Math.max(extent, watch(time, true));
        expect(watch(time, false)).toBeCloseTo(0);
    }
    expect(extent).toBeGreaterThan(0.05);
    expect(extent).toBeLessThan(0.11);
    floor.snap = true;
    expect(watch(1.1, true)).toBeCloseTo(0);
});

test('direct replies stay on the single camera lens through each change of fixation', () => {
    for (const id of crew) {
        const { face, expression } = performer(id);
        const target = expression.eyePosition(new Vector3());
        target.z += 1.25;
        const floor = { dt: 1 / 30, line: 0.48 };
        let extent = 0;
        for (let i = 0; i < 180; ++i) {
            expression.speak(i * floor.dt, 1, 0, 0, 0, 0, 0, 0, 1, 0, floor);
            expression.attend(target, 1, true);
            expression.settle(floor);
            // Project the horizontal gaze angle onto the lens plane.
            extent = Math.max(extent, Math.abs(Math.tan(face[2] * 0.37) * 1.25));
        }
        expect(extent).toBeGreaterThan(0.001);
        expect(extent).toBeLessThan(0.011);
    }
});

test('a direct reply opens with the brows and finishes with a smile that reaches the eyes', () => {
    const { expression, face } = performer('ava');
    const floor = { dt: 1 / 30 };
    function reply(line, reaction = 0, blink = 0) {
        floor.line = line;
        expression.speak(0, 1, 0, 0, blink, 0, 0, 0, 1, reaction, floor);
        return face.slice();
    }
    const start = reply(0.15);
    const middle = reply(0.46);
    const end = reply(0.8);
    expect(start[1]).toBeGreaterThan(middle[1]);
    expect(end[4]).toBeGreaterThan(middle[4]);
    expect(end[6]).toBeGreaterThan(middle[6]);
    expect(reply(0.8, -1)[6]).toBe(0);
    expect(reply(0.8, 0, 1)[6]).toBe(1);
    floor.snap = true;
    expect(reply(0.8)[6]).toBe(0);
});

test.each(crew)('%s responds to voiced emphasis and retains the recorded lip shapes', id => {
    const { face, expression } = performer(id);
    const floor = { dt: 1 / 30, line: 0.4, lips: 0 };
    const say = (vocal, sip = 0) => expression.speak(1.36, 1, vocal, 0, 0, 0, 0, sip, 0, 0, floor);
    say(0);
    const rest = face[1];
    floor.lips = 1;
    for (let frame = 0; frame < 5; ++frame) say(1);
    expect(face[1]).toBeGreaterThan(rest + 0.15);
    expect(face[5]).toBeGreaterThan(0.7);
    expect(face[4]).toBe(0);
    floor.lips = -1;
    say(0.3);
    expect(face[4]).toBeGreaterThan(0.35);
    expect(face[5]).toBe(0);
    floor.snap = true;
    say(0, 1);
    expect(face[0]).toBe(0);
    expect(face[4]).toBe(0);
    expect(face[5]).toBe(1);
    say(0);
    expect(face[1]).toBeCloseTo(rest);
});

test.each(crew)('%s refocuses during a speech pause and releases the cheeks after the jaw', id => {
    const { expression, face } = performer(id);
    const target = expression.eyePosition(new Vector3());
    target.z += 1.1;
    const floor = { dt: 1 / 60, lips: 0 };
    function reply(line, voice) {
        floor.line = line;
        expression.speak(0, 1, voice, 0, 0, 0, 0, 0, 1, 0, floor);
        expression.attend(target, 1, 1);
        return face.slice();
    }
    const neutral = reply(0.31, 0);
    const scan = Math.min(...[0.38, 0.42, 0.46, 0.5, 0.54].map(t => reply(t, 0)[3]));
    expect(scan).toBeLessThan(-0.014);
    expect(scan).toBeGreaterThan(-0.041);
    expect(reply(0.61, 0)[3]).toBeCloseTo(neutral[3]);
    for (let step = 0; step < 16; step++) reply(0.33, 1);
    let release;
    for (let step = 0; step < 7; step++) release = reply(0.34, 0);
    expect(release[0]).toBeLessThan(0.002);
    expect(release[4]).toBeGreaterThan(neutral[4] + 0.012);
    floor.snap = true;
    expect(reply(0.46, 0)[3]).toBe(0);
    expect(reply(0.46, 0)[4]).toBeLessThan(release[4]);
});

test.each(crew)('%s forms distinct lip and tongue contacts and releases them', id => {
    const head = new Group();
    const face = (head.morphTargetInfluences = Array(13).fill(0));
    const tongue = (head.userData.tongue = new Float32Array(2));
    const actor = createExpression(id, { head, forearmL: new Group(), forearmR: new Group() });
    function say(articulation, blink = 0, sip = 0) {
        actor.speak(1, 1, 0.64, 0, blink, 0, 0, sip, 0, 0, {
            snap: true,
            dt: 0.04,
            line: 0.4,
            lips: 0,
            articulation,
        });
        expect(face.every(Number.isFinite)).toBe(true);
    }
    say({ a: 1 });
    expect(face[0]).toBeGreaterThan(0.5);
    expect(Math.abs(face[10])).toBeGreaterThan(0.1);
    say({ b: 1, a: 0.5 });
    expect(face[0]).toBe(0);
    expect(face[11]).toBe(1);
    expect(face[9]).toBe(0);
    say({ f: 1 });
    expect(face[8]).toBe(1);
    expect(face[9]).toBeGreaterThan(0.8);
    say({ t: 1 });
    expect(tongue[0]).toBeGreaterThan(0.9);
    expect(tongue[1]).toBe(0);
    say({ h: 1 });
    expect(tongue[1]).toBe(1);
    expect(face[8]).toBe(0);
    say({ u: 1 }, 1);
    expect(face[5]).toBeGreaterThan(0.5);
    expect(face[12]).toBeGreaterThan(0.2);
    expect(face[7]).toBe(0);
    expect([...tongue]).toEqual([0, 0]);
    say({ h: 1, f: 0.3 }, 0, 1);
    expect(face[5]).toBe(1);
    expect(face.slice(8).every(x => x === 0)).toBe(true);
    expect([...tongue]).toEqual([0, 0]);
});
