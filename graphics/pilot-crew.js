// Work in metres. Each scientist can step between an instrument and a second
// working mark. A task calls them back to the controls, even halfway through
// the walk. Neither the job clock nor a change of view rewinds a person's stride.
import { MathUtils } from 'three';
import { cell, scale, specimenHeight } from './pilot-scale.js';
import { createTransfer, pickup, delivery, sampleTap } from './pilot-transfer.js';
import { angleDelta, envelope } from './lab-blocking.js';

const { clamp, smoothstep } = MathUtils;
const { atan2, hypot } = Math;

// [x, z, heading] at the controls and while checking a colleague's work.
// The last four numbers are switch x, y, z and the instant it bottoms out.
const posts = {
    jules: {
        station: 'grain',
        subject: [3.75, 1.23, 2.87],
        responseDelay: 1.51,
        work: [4.35, 2.04, -1.06],
        check: [4.03, 1.87, -1.43],
        key: [4.06, 1.144, 2.543, 0.21],
    },
    nina: {
        station: 'blend',
        subject: [2.23, 1.492, 2.716],
        responseDelay: 1.14,
        work: [2.82, 2.03, -1.02],
        check: [2.95, 1.87, 1.46],
        key: [2.54, 1.144, 2.543, 0.21],
    },
    theo: {
        station: 'press',
        subject: [0, cell.seat + scale.thickness / 2, 0],
        responseDelay: 1.86,
        work: [-1.83, 0.82, 1.66],
        check: [-1.99, 0.76, 2.9],
        key: [-1.22, 1.095, 0.62, 0.31],
    },
    ava: {
        station: 'heat',
        subject: [0, 1.35, -4.89],
        responseDelay: 0.95,
        work: [1.065, -4.155, 2.84],
        check: [-0.27, -4.13, -2.97],
        // Allow time to turn from a question before the pump opens at 21%.
        key: [0.82, 1.29, -4.78, 0.18],
    },
    mira: {
        station: 'stir',
        subject: [0, cell.surface, 0],
        responseDelay: 0.61,
        work: [-1.82, -0.71, 1.25],
        check: [-1.96, -0.41, 0.2],
    },
    max: {
        station: 'assay',
        subject: [5.75, 1.38, -2.78],
        responseDelay: 0.0,
        work: [4.9, -2.25, 1.55],
        check: [4.85, -1.29, 1.91],
        key: [5.51, 1.17, -2.54, 0.37],
    },
};

// Pipette follows a clear aisle east of the chamber. Adjacent destinations can
// be reached directly. A trip from the scales to the bar goes via the junction.
const junction = [2.85, -0.7];
const bay = [junction[0], pickup[1]];
const deliveries = [
    [4.17, 1.04, 'jules'],
    [2.84, 1.01, 'nina'],
    [1.93, 0.2, 'theo'],
    [0.67, -3.15, 'ava'],
    pickup,
    delivery,
];
const jobs = ['grain', 'blend', 'press', 'heat', 'stir', 'assay'];

function walk(actor, away, dt, visitor, starting = false) {
    const { work, check } = posts[actor.id];
    const { mark } = actor;
    const dx = check[0] - work[0];
    const dz = check[1] - work[1];
    const length = hypot(dx, dz);
    const course = atan2(dx, dz);
    // Jules can start a run from mid-conversation. Complete the short
    // sidestep and plant both feet before the first switch closes at 840 ms.
    const pace = dt / Math.max(starting ? 0.61 : 0.99, length / 0.74);
    // When reduced motion is enabled mid-stride, resume at the controls.
    const next = actor.snap ? 0 : clamp(actor.travel + (away ? pace : -pace), 0, 1);
    // Accelerate out of the planted stance, then keep an even cadence.
    // Easing the entire route would rush the middle two footfalls.
    const ramp = 0.13;
    const tail = Math.min(next, 1 - next);
    const distance = (tail < ramp ? (tail * tail) / (2 * ramp) : tail - ramp * 0.5) / (1 - ramp);
    const along = next < 0.5 ? distance : 1 - distance;
    const x = work[0] + dx * along;
    const z = work[1] + dz * along;
    // A visitor can stand in the way. Hold the current stride rather than
    // passing straight through them or resetting to the start of the walk.
    if (
        visitor &&
        hypot(x - visitor.x, z - visitor.z) < 0.6 &&
        hypot(x - visitor.x, z - visitor.z) < hypot(mark.x - visitor.x, mark.z - visitor.z)
    )
        return;
    actor.travel = next;
    mark.x = x;
    mark.z = z;
    mark.turn = angleDelta(check[2], work[2]);
    mark.yaw = work[2] + mark.turn * along;
    mark.facing = mark.yaw;
    mark.walk = envelope(next, 0, 0.22, 0.78, 1);
    mark.steps = Math.ceil(length / 0.36);
    mark.step = along * mark.steps;
    mark.stride = length / mark.steps;
    mark.course = course;
    // Keep the same leading foot through a turning sidestep.
    mark.leadLeft = Math.sin(course - work[2]) >= -0.2;
}

function drive(robot, destination, receiver, visitor, dt) {
    const { mark } = robot;
    // Enter the sampling bay square to the tap. Cutting the corner from
    // the junction took the courier through the observer at the glass.
    const approach = destination === pickup && mark.z < pickup[1] - 0.04;
    const via =
        (destination[1] - junction[1]) * (mark.z - junction[1]) < 0 &&
        hypot(mark.x - junction[0], mark.z - junction[1]) > 0.12;
    const stop = via ? junction : approach ? bay : destination;
    const dx = stop[0] - mark.x;
    const dz = stop[1] - mark.z;
    const range = hypot(dx, dz);
    const speed = Math.min(1.68, Math.sqrt(4.9 * range));
    robot.speed += clamp(speed - robot.speed, -2.55 * dt, 2.55 * dt);
    const fraction = Math.min(1, (robot.speed * dt) / Math.max(0.0001, range));
    const x = mark.x + dx * fraction;
    const z = mark.z + dz * fraction;
    if (
        visitor &&
        hypot(x - visitor.x, z - visitor.z) < 0.55 &&
        hypot(x - visitor.x, z - visitor.z) < hypot(mark.x - visitor.x, mark.z - visitor.z)
    ) {
        robot.speed = 0;
    } else {
        mark.x = x;
        mark.z = z;
    }
    const heading = range > 0.18 ? atan2(dx, dz) : atan2(receiver.x - x, receiver.z - z);
    const docking =
        destination[3] !== undefined && !via && !approach ? 1 - smoothstep(range, 0.28, 1.14) : 0;
    const bearing = docking ? heading + docking * angleDelta(destination[3], heading) : heading;
    mark.yaw += clamp(angleDelta(bearing, mark.yaw), -3.1 * dt, 3.1 * dt);
    mark.facing = mark.yaw;
    mark.walk = clamp(robot.speed, 0, 1);
    // Acknowledge a new arrival once. A docked cart should not hold the
    // operator's gaze for the rest of the experiment.
    const near = !via && !approach && range < 0.65 && mark.partner === destination[2];
    robot.dwell = near ? robot.dwell + dt : 0;
    mark.partner = destination[2];
    mark.meeting = near
        ? (1 - smoothstep(range, 0.08, 0.65)) *
          (1 - mark.walk) *
          (1 - smoothstep(robot.dwell, 0.96, 1.73))
        : 0;
}

// While one person raises the sample or tablet, their neighbour can point at
// it. Pose the holder first so the aim is the actual prop, even while breathing.
function confer(holder, reviewer, t, dt, busy) {
    const start = busy ? 0 : envelope(t, 0, 0.84, 6.13, 7.02);
    holder.discuss = MathUtils.damp(holder.discuss, start, 5.2, dt);
    const turn = Math.min(holder.travel, reviewer.travel) * holder.discuss;
    const speaking = t < 3.43 ? holder : reviewer;
    const listening = t < 3.43 ? reviewer : holder;
    speaking.voice = turn;
    listening.listen = turn;
    // The reviewer sees the vial or tablet rise before reaching for it,
    // then looks back at its owner first to check their response.
    reviewer.review = turn * envelope(t, 2.12, 2.84, 4.93, 5.42);
    reviewer.point = turn * envelope(t, 3.3, 4.21, 4.87, 5.29);
    holder.inspect = turn * envelope(t, 1.62, 2.5, 4.99, 5.78);
    for (const actor of [holder, reviewer]) {
        actor.mark.meeting = turn;
        actor.line = (t % 3.43) / 3.43;
    }
}

// Rising bend, inlet and temperature readout in pilot-equipment.
const bend = [3.04, 1.4, 2.87];
const inlet = [2.23, 1.645, 2.815];
const temperature = [0, 1.069, -4.692];

// Follow the batch in room coordinates, even in an instrument close-up.
// Recompute from the physical station on each frame so a new run cannot
// inherit the previous sample's elevation or a look at the outlet.
function watchBatch(actor, state) {
    const { id, focusAt } = actor;
    const { active, phase } = state;
    const subject = posts[id].subject;
    let height = subject[1];
    let destination = subject;
    let weight = 0;
    if (active === 'blend') {
        // Jules follows the draw from the pan to the first bend. Nina
        // picks up the stream at the high coupling, then checks the drum.
        if (id === 'jules') {
            destination = bend;
            weight = smoothstep(phase, 0.23, 0.41);
        } else if (id === 'nina') {
            destination = inlet;
            weight = envelope(phase, 0.24, 0.35, 0.43, 0.57);
        }
    } else if (id === 'mira' && active === 'stir') {
        height = specimenHeight(state.fall, state.wet, 1, 0);
        // Check the withdrawal port just before the separate witness draw.
        destination = sampleTap;
        weight = smoothstep(state.wet, 13.34, 13.87);
    } else if (id === 'mira' && active === 'heat') {
        destination = posts.theo.subject;
        weight = 1;
    } else if (id === 'ava' && active === 'heat') {
        destination = temperature;
        weight = smoothstep(phase, 0.71, 0.94);
    }
    focusAt[0] = MathUtils.lerp(subject[0], destination[0], weight);
    focusAt[1] = MathUtils.lerp(height, destination[1], weight);
    focusAt[2] = MathUtils.lerp(subject[2], destination[2], weight);
}

// Jules raises the vial at final mass. Mira rechecks the tablet when
// the square actually splits. Ava's cup follows its own grip path.
function inspectSample(id, state) {
    const { phase } = state;
    if (id === 'jules') return envelope(phase, 0.67, 0.82, 0.92, 1);
    if (id === 'ava') return 0;
    if (id === 'mira') {
        const start = envelope(phase, 0.14, 0.18, 0.24, 0.29);
        const split = state.sample.broken
            ? envelope(state.wet - state.result.seconds, 0.15, 0.62, 1.52, 2.12)
            : 0;
        return Math.max(start, split);
    }
    return 0.48 * envelope(phase, 0.38, 0.52, 0.71, 0.91);
}

export function createCrew(team, samplePosition) {
    const members = {};
    for (const rig of team) {
        const { id } = rig;
        const work = posts[id]?.work ?? [2.86, 0.02, 0.32];
        const mark = { x: work[0], z: work[1], yaw: work[2], walk: 0, meeting: 0 };
        mark.eyeHeight = 1.64 * (rig.model.scale?.y ?? 1);
        mark.eyePosition = rig.eyePosition;
        const actor = {
            id,
            rig,
            mark,
            speed: 0,
            dwell: 0,
            focusAt: posts[id]?.subject.slice(),
            focusWeight: 0,
            travel: 0,
            discuss: 0,
            attention: 0,
            greeting: 0,
            reaction: 0,
            switch: posts[id]?.key,
            cue: { batch: {} },
        };
        members[id] = actor;
    }
    const { mira, theo, jules, nina, ava, max, pipette } = members;
    const transfer = createTransfer(pipette.rig.model.parent);
    const order = [mira, theo, jules, nina, ava, max, pipette];
    const partners = [theo, mira, nina, jules, pipette, pipette, null];
    for (const [i, actor] of order.entries()) {
        actor.mark.partner = partners[i]?.id;
        actor.neighbour = partners[i]?.mark;
        actor.courier = pipette.mark;
    }
    theo.prop = mira.rig.prop;
    nina.prop = jules.rig.prop;
    let previous;
    let verdictAge = Infinity;

    return function update(time, state, visitor) {
        const snap = previous === undefined || time === 0;
        const dt = previous === undefined ? 0 : clamp(time - previous, 0, 0.18);
        previous = time;
        const { talking, active, station, phase, settings, result, completed } = state;
        const target = active ? jobs.indexOf(active) : Math.min(5, completed);
        const destination = deliveries[target];
        const receiver = members[destination[2]];
        const powders = (time + 1.81) % 18.2;
        const formula = (time + 11.34) % 21.6;
        const bar = (time + 7.52) % 23.7;
        const scan = (time + 14.61) % 20.3;
        const handoff =
            completed < 6 &&
            (state.call === jobs[target - 1] + 'Done' || state.call === 'sampleReady');
        const sender = handoff && members[talking];
        const split = state.call === 'splitEarly' || state.call === 'splitLate';
        const speech = state.speechPhase ?? 0;
        verdictAge = completed === 6 ? verdictAge + dt : 0;
        for (const actor of order) {
            actor.dt = dt;
            actor.snap = snap;
            actor.roaming = !station && !active;
            actor.voice = actor.listen = actor.point = actor.review = actor.inspect = actor.tap = 0;
            actor.switchLook = 0;
            actor.line = (time % 3.5) / 3.5;
            actor.cup = 0;
        }

        // The next operator leaves the side bench during the current
        // measurement. Keep both speakers in place for a manual handoff.
        let next = completed && !active ? jobs[target] : null;
        if (active && phase >= 0.47) next = jobs[target + 1];
        const reporting = completed === 6 && talking === 'max' && !state.call?.startsWith('ask');
        function available(actor) {
            const owner = posts[actor.id].station;
            return (
                !reporting &&
                owner !== active &&
                owner !== station &&
                owner !== next &&
                actor !== sender &&
                talking !== actor.id
            );
        }
        const pairAtScale = powders < 7.5 && available(jules) && available(nina);
        const pairAtPress = formula < 7.5 && available(mira) && available(theo);
        walk(jules, pairAtScale, dt, visitor, active === 'grain');
        walk(nina, pairAtScale && powders > 0.32, dt, visitor);
        walk(theo, pairAtPress && formula > 0.41, dt, visitor);
        walk(mira, pairAtPress, dt, visitor);
        walk(ava, available(ava) && bar < 6.3, dt, visitor);
        walk(max, available(max) && scan < 8.5 && state.wet < 12 && !split, dt, visitor);
        // A restored batch and a reduced-motion frame enter at the correct
        // station even when the original trip happened off screen.
        if (snap && target >= 4) {
            pipette.mark.x = destination[0];
            pipette.mark.z = destination[1];
            pipette.mark.yaw = destination[3];
        }
        drive(pipette, destination, receiver.mark, visitor, dt);
        pipette.neighbour = receiver.mark;
        transfer(state, pipette, max, dt, snap);
        samplePosition?.copy(max.witness);
        // Turn from the scan control to the arriving sample. Keep the reach
        // in front of the body and delay the gaze until the cart has stopped.
        max.mark.facing = max.mark.yaw += max.present * 1.74;
        // In reduced motion a parked courier has no arrival animation.
        // Holding a glance here would pivot Max on the next static frame.
        pipette.mark.meeting *= snap ? 0 : 1 - max.present;
        confer(jules, nina, powders, dt, !pairAtScale);
        confer(mira, theo, formula, dt, !pairAtPress);

        // A colleague hears their name, turns, then nods. During mixing
        // Max listens for the split before the courier collects a vial.
        // Stagger the team's glances back to Max after he reads the assay.
        const from = split ? mira : sender;
        const to = split ? max : receiver;
        for (const actor of order) {
            const observer = reporting && actor !== max && actor !== pipette;
            const peer = observer ? max : actor === to ? from : actor === from ? to : null;
            const listening = observer || actor === to;
            const progress = observer
                ? (verdictAge - posts[actor.id].responseDelay) / 1.85
                : speech;
            // On an automatic handoff the receiver is already at work.
            // Keep listening, but release the turn before the control closes.
            const working = listening && active && posts[actor.id]?.station === active;
            const turn =
                peer && !actor.mark.walk && actor.mark.meeting < 0.05
                    ? envelope(
                          progress,
                          listening ? 0.16 : 0.03,
                          listening ? 0.35 : 0.21,
                          0.71,
                          0.96
                      )
                    : 0;
            if (turn) actor.exchangePeer = peer.mark;
            const look = working ? turn * (1 - smoothstep(phase, 0.013, 0.12)) : turn;
            actor.exchange = snap ? 0 : MathUtils.damp(actor.exchange ?? 0, look, 9, dt);
            if (listening && turn) {
                actor.listen = turn;
                actor.line = progress;
            }
        }
        // Ava checks the reference between jobs. Skip the pickup while
        // answering a question and always finish a lift already in progress.
        if (bar < 9 || bar >= 16.3) ava.tasting = false;
        else if (bar < 10.3) ava.tasting = !ava.travel && available(ava) && ava.attention < 0.05;
        if (ava.tasting && !snap) {
            ava.cup = 4.45 + 2.35 * smoothstep(bar, 10.3, 16.3);
            // Lift once to inspect the comparison cup and lower it before
            // setting it back down. The visitor can interrupt with a question.
            ava.inspect = envelope(bar, 11.1, 12.3, 14.1, 15.1);
        }

        for (const actor of order) {
            const { id, rig, mark, cue } = actor;
            const owner = posts[id]?.station;
            const onDuty = owner === active;
            const address = talking === id;
            if (onDuty && actor.switch) {
                const hit = actor.switch[3];
                const reach = 1 - smoothstep(actor.travel, 0.025, 0.21);
                // Fixate on the control about a quarter second ahead of
                // the fingers. Return to the work as the hand withdraws.
                actor.switchLook =
                    reach *
                    envelope(phase, Math.max(0, hit - 0.22), hit - 0.065, hit + 0.018, hit + 0.14);
                actor.tap =
                    reach *
                    envelope(phase, Math.max(0, hit - 0.17), hit - 0.01, hit + 0.018, hit + 0.14);
            }
            if (onDuty) actor.inspect = Math.max(actor.inspect, inspectSample(id, state));
            if (owner) watchBatch(actor, state);
            const dx = visitor ? visitor.x - mark.x : 0;
            const dz = visitor ? visitor.z - mark.z : 0;
            // Greet a visitor once they reach the bench. Settle back into
            // work instead of watching them indefinitely. Give a direct
            // question priority once both hands are free of a transfer.
            const asking = address && state.call?.startsWith('ask');
            const arrived = owner === station && !active && !handoff && hypot(dx, dz) < 3.85;
            actor.greeting = arrived ? actor.greeting + dt : 0;
            let welcome = arrived ? 1 - smoothstep(actor.greeting, 4.6, 6.1) : 0;
            if (asking) welcome = 1;
            if (!visitor || actor.present || actor.exchange >= 0.1) welcome = 0;
            actor.attention = snap ? welcome : MathUtils.damp(actor.attention, welcome, 6, dt);
            const draw =
                id === 'jules' && active === 'blend'
                    ? 0.88 * envelope(phase, 0.04, 0.19, 0.44, 0.62)
                    : 0;
            const watching = onDuty ? 0.95 : owner === next && active ? 0.54 : draw;
            const lock = owner && !asking ? watching * (1 - actor.exchange) * (1 - mark.walk) : 0;
            actor.focusWeight = snap ? lock : MathUtils.damp(actor.focusWeight, lock, 9, dt);
            if (address) {
                actor.voice = envelope(speech, 0, 0.09, 0.86, 1);
                actor.line = speech;
            }
            const response =
                actor !== pipette && completed === 6 && result
                    ? (result.pass ? 1 : -0.8) *
                      envelope(verdictAge - posts[id].responseDelay, 0, 0.52, 1.94, 3.55)
                    : 0;
            actor.reaction = snap ? 0 : MathUtils.damp(actor.reaction, response, 6, dt);
            cue.floor = actor;
            cue.phase = actor.line;
            cue.speaker = actor.voice > 0 || address ? id : null;
            cue.vocal = address ? state.vocal : undefined;
            actor.articulation = address ? state.articulation : undefined;
            actor.lips = address ? state.lips : undefined;
            actor.beats = address ? state.beats : undefined;
            actor.seconds = state.seconds;
            cue.batch.batchId = 'B-' + state.run;
            cue.title = (active || jobs[target]).toUpperCase();
            cue.reading =
                completed === 6
                    ? result.pass
                        ? 'PASS'
                        : 'RETEST'
                    : settings.press + ' MPa   ' + settings.heat + '°C   ' + settings.stir + ' RPM';
            cue.progress = active ? phase : completed / 6;
            rig.pose(time, address, onDuty, actor.attention, atan2(dx, dz), cue, visitor);
        }
        return max.present;
    };
}
