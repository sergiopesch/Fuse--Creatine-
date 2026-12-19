const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { stations, createShift } = require('../graphics/pilot-run');
const { cell, scale } = require('../graphics/pilot-scale');
const studio = {};
const { createCrew, Group, createRadio, lines, sampleTap, speechAt } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { Group } from 'three';
                export { createCrew } from './graphics/pilot-crew.js';
                export { sampleTap } from './graphics/pilot-transfer.js';
                export { createRadio } from './graphics/pilot-audio.js';
                export { speechAt } from './graphics/pilot-speech.js';
                export { lines } from './graphics/pilot-lines.js';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'floor',
        write: false,
    }).outputFiles[0].text + ';floor',
    studio
);

function lab(visitor = null) {
    const shift = createShift();
    const actors = {};
    const parent = new Group();
    const ids = [...stations.map(s => s.owner.toLowerCase()), 'pipette'];
    const update = createCrew(
        ids.map(id => ({
            id,
            model: { parent },
            pose(t, address, duty, attention, viewer, cue) {
                actors[id] = cue.floor;
            },
        }))
    );
    let time = 0;
    update(time, shift.state, visitor);
    function tick(n = 1) {
        for (let i = 0; i < n; i++) {
            shift.advance(1 / 60);
            time += 1 / 60;
            update(time, shift.state, visitor);
        }
    }
    return { actors, tick, still: () => update(0, shift.state, visitor), ...shift };
}

test('a run interrupts the conversation and brings each operator back to the right control in time', () => {
    const { actors, tick, state, start } = lab();
    tick(120);
    expect(actors.jules.travel).toBe(1);
    start(true);
    const contacts = new Set();
    const fixations = new Set();
    for (let i = 0; i < 2400 && state.active; i++) {
        tick();
        const station = stations.find(s => s.id === state.active);
        if (!station) continue;
        const actor = actors[station.owner.toLowerCase()];
        if (actor.switchLook > actor.tap + 0.25) fixations.add(station.id);
        if (actor.switch && Math.abs(state.phase - actor.switch[3]) < 0.004) {
            expect(actor.travel).toBe(0);
            expect(actor.tap).toBe(1);
            contacts.add(station.id);
        }
    }
    expect([...contacts]).toEqual(['grain', 'blend', 'press', 'heat', 'assay']);
    expect([...fixations]).toEqual([...contacts]);
    expect(state.completed).toBe(6);
    tick(30);
    expect(Math.abs(actors.max.reaction)).toBeGreaterThan(0.3);
    expect(actors.theo.reaction).toBe(0);
    tick(360);
    expect(Math.abs(actors.theo.reaction)).toBeLessThan(0.01);
});

test('Mira follows the specimen from the die to the coffee and then checks the readout', () => {
    const { actors, tick, state, start } = lab();
    state.completed = 4;
    start();
    tick(12);
    expect(actors.mira.focusAt[1]).toBeCloseTo(cell.seat + scale.thickness / 2, 5);
    tick(21);
    expect(actors.mira.focusAt[1]).toBeLessThan(cell.seat);
    expect(actors.mira.focusAt[1]).toBeGreaterThan(cell.surface);
    expect(actors.mira.inspect).toBe(0);
    tick(40);
    expect(actors.mira.focusAt[1]).toBeCloseTo(cell.surface, 2);
    tick(110);
    expect(actors.mira.inspect).toBe(1);
    tick(696);
    expect(actors.mira.focusAt).toEqual(sampleTap);
    expect(actors.mira.focusWeight).toBeGreaterThan(0.9);
    tick(60);
    expect(state.active).toBeNull();
    expect(actors.mira.focusAt).toEqual([0, cell.surface, 0]);
});

test('a reviewer follows the shared prop before pointing and returns to the speaker first', () => {
    const { actors, tick } = lab();
    tick(81);
    expect(actors.jules.inspect).toBeGreaterThan(0.95);
    expect(actors.nina.review).toBeGreaterThan(0.95);
    expect(actors.nina.point).toBe(0);
    tick(75);
    expect(actors.nina.point).toBeGreaterThan(0.99);
    expect(actors.nina.review).toBeGreaterThan(0.99);
    tick(62);
    expect(actors.nina.review).toBe(0);
    expect(actors.jules.inspect).toBeGreaterThan(0.25);
});

test('Nina listens through the automatic handoff but watches the control and incoming charge', () => {
    const { actors, state, start, tick } = lab();
    Object.assign(state, { completed: 1, call: 'grainDone', talking: 'jules', speechPhase: 0.5 });
    start(true);
    tick(63);
    expect(actors.nina.tap).toBe(1);
    expect(actors.nina.listen).toBe(1);
    expect(actors.nina.exchange).toBeLessThan(0.05);
    Object.assign(state, { talking: null, call: null });
    tick(60);
    expect(actors.jules.focusAt).toEqual([3.04, 1.4, 2.87]);
    expect(actors.jules.focusWeight).toBeGreaterThan(0.82);
    expect(actors.nina.focusAt).toEqual([2.23, 1.645, 2.815]);
    tick(87);
    expect(actors.nina.focusAt).toEqual([2.23, 1.492, 2.716]);
    expect(actors.jules.focusWeight).toBeLessThan(0.05);
});

test('a verdict interrupts side conversations before the operators turn to Max', () => {
    const { actors, tick, state } = lab();
    tick(120);
    expect(actors.jules.mark.meeting).toBeGreaterThan(0.9);
    Object.assign(state, { completed: 6, call: 'pass', talking: 'max' });
    tick(143);
    expect(actors.jules.mark.meeting).toBeLessThan(0.01);
    expect(actors.jules.exchangePeer).toBe(actors.max.mark);
    expect(actors.jules.listen).toBe(1);
    expect(actors.jules.voice).toBeLessThan(0.01);
});

test('a handoff follows speech and releases the listener and docked courier', () => {
    const { actors, tick, state } = lab();
    Object.assign(state, { completed: 1, call: 'grainDone', talking: 'jules', speechPhase: 0.5 });
    tick(60);
    expect(actors.nina.exchangePeer).toBe(actors.jules.mark);
    expect(actors.nina.listen).toBe(1);
    expect(actors.jules.line).toBe(0.5);
    state.speechPhase = 1;
    tick(240);
    expect(actors.nina.listen).toBe(0);
    expect(actors.nina.exchange).toBeLessThan(0.01);
    expect(actors.pipette.mark.meeting).toBe(0);
});

test('an operator greets once per visit and looks up again for a direct question', () => {
    const { actors, tick, state } = lab({ x: -0.75, z: -2.4 });
    state.station = 'heat';
    tick(60);
    expect(actors.ava.attention).toBeGreaterThan(0.95);
    tick(420);
    expect(actors.ava.attention).toBeLessThan(0.01);
    Object.assign(state, { talking: 'ava', call: 'askAva', speechPhase: 0.4 });
    tick(60);
    expect(actors.ava.attention).toBeGreaterThan(0.95);
    expect(actors.ava.voice).toBe(1);
    Object.assign(state, { talking: null, call: null, speechPhase: 0 });
    tick(60);
    expect(actors.ava.attention).toBeLessThan(0.01);
    expect(actors.ava.voice).toBe(0);
});

test('enabling reduced motion mid-conversation keeps the controls and direct questions responsive', () => {
    const { actors, tick, still, state, start } = lab({ x: 3.15, z: 3.4 });
    tick(40);
    expect(actors.jules.mark.walk).toBeGreaterThan(0);
    Object.assign(state, { station: 'grain', talking: 'jules', call: 'askJules' });
    still();
    expect(actors.jules.mark.walk).toBe(0);
    expect(actors.jules.attention).toBe(1);
    Object.assign(state, { talking: null, call: null });
    start(true);
    state.phase = actors.jules.switch[3];
    still();
    expect(actors.jules.attention).toBe(0);
    expect(actors.jules.tap).toBe(1);
});

test('repainting a still assay does not turn Max away from the scan control', () => {
    const { actors, still, state } = lab();
    Object.assign(state, { station: 'assay', completed: 5, active: 'assay', phase: 0 });
    still();
    expect(actors.pipette.mark.meeting).toBe(0);
    still();
    expect(actors.pipette.mark.meeting).toBe(0);
});

test('every recorded human line has a matching lip track and rests during silence', () => {
    for (const { speaker, jaw, lips } of Object.values(lines)) {
        if (speaker === 'pipette') {
            expect(lips).toBeUndefined();
            continue;
        }
        expect(lips).toHaveLength(jaw.length);
        expect(lips).toMatch(/^[0-9a-e]+$/);
        expect([...jaw].every((level, i) => level !== '0' || lips[i] === '7')).toBe(true);
    }
});

test.each([true, false])(
    'the speaking operator follows the recorded vowels with audio enabled = %s',
    enabled => {
        const { actors, state, still } = lab();
        const sound = { getAttribute: () => String(enabled) };
        let channel;
        studio.Audio = class {
            constructor() {
                channel = this;
            }
            play() {
                this.paused = false;
                return Promise.resolve();
            }
            pause() {
                this.paused = true;
            }
        };
        const caption = { classList: { toggle: jest.fn() } };
        studio.document = {
            getElementById: id => (id === 'sound' ? sound : id === 'p-speech' ? caption : {}),
            addEventListener() {},
        };
        studio.MutationObserver = class {
            observe() {}
        };
        studio.performance = { now: () => 350 };
        const { say, update } = createRadio(state);
        function seek(ms) {
            channel.currentTime = enabled ? ms / 1000 : 0;
            update(350 + (enabled ? 0 : ms));
            still();
        }
        for (const key of ['askJules', 'splitEarly', 'pass']) {
            say(key);
            expect(caption.classList.toggle).toHaveBeenLastCalledWith('p-handoff', false);
        }
        say('grainDone');
        expect(caption.classList.toggle).toHaveBeenLastCalledWith('p-handoff', true);
        seek(260); // "three"
        expect(actors.jules.lips).toBeLessThan(-0.5);
        expect(actors.jules.articulation).toBeDefined();
        expect(actors.nina.articulation).toBeUndefined();
        expect(actors.nina.lips).toBeUndefined();
        seek(1800); // "yours"
        expect(actors.jules.lips).toBeGreaterThan(0.5);
        say('sampleReady');
        seek(260);
        expect(actors.jules.lips).toBeUndefined();
        expect(actors.pipette.lips).toBeUndefined();
        expect(actors.jules.articulation).toBeUndefined();
    }
);

test('speech interpolates jaw centres, anticipates lip shape and releases on silence', () => {
    const state = {};
    const line = { jaw: '0f0', lips: '7e7' };
    speechAt(line, 0.02, state);
    expect(state.vocal).toBe(0);
    expect(state.lips).toBeCloseTo(0.32);
    speechAt(line, 0.04, state);
    expect(state.vocal).toBeCloseTo(0.5);
    expect(state.lips).toBeCloseTo(0.82);
    speechAt(line, 0.06, state);
    expect(state.vocal).toBe(1);
    speechAt(line, 0.13, state);
    expect(state.vocal).toBe(0);
    expect(state.lips).toBeUndefined();
    speechAt({ jaw: '0f0' }, 0.04, state);
    expect(state.vocal).toBeCloseTo(0.5);
    expect(state.lips).toBeUndefined();
});

test('the recorded gestures fit each human line and seek to the same lip contacts', () => {
    const state = {};
    let stops = 0;
    for (const line of Object.values(lines)) {
        if (line.speaker === 'pipette') {
            expect(line.phones).toBeUndefined();
            continue;
        }
        expect(line.phones).toMatch(/^(?:[abefhjkrstux][1-9]\d*)+$/);
        let frame = 0;
        for (const [, shape, duration] of line.phones.matchAll(/([a-z])(\d+)/g)) {
            const middle = (frame + Number(duration) / 2) / 100;
            if (shape === 'b' && Number(duration) >= 4) {
                speechAt(line, middle, state);
                expect(state.articulation.b).toBeCloseTo(1);
                const first = state.articulation;
                speechAt(line, 0, state);
                speechAt(line, middle, state);
                expect(state.articulation).toEqual(first);
                stops++;
            }
            frame += Number(duration);
        }
        expect(Math.abs(frame / 100 - line.duration)).toBeLessThan(0.021);
        speechAt(line, line.duration, state);
        expect(state.articulation).toBeUndefined();
    }
    expect(stops).toBeGreaterThan(20);
});
