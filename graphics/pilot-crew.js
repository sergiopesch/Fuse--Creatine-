// Work in metres. Each scientist can step between an instrument and a second
// working mark. A task calls them back to the controls, even halfway through
// the walk. Neither the job clock nor a change of view rewinds a person's stride.
import { MathUtils } from 'three';
import { createTransfer, pickup, delivery } from './pilot-transfer.js';
import { angleDelta, envelope } from './lab-blocking.js';

const { clamp, smoothstep } = MathUtils;
const { atan2, hypot } = Math;

// [x, z, heading] at the controls and while checking a colleague's work.
// The last four numbers are switch x, y, z and the instant it bottoms out.
const posts = {
    jules: {
        station: 'grain',
        work: [4.35, 2.04, -1.06],
        check: [4.03, 1.87, -1.43],
        key: [4.06, 1.144, 2.543, 0.21],
    },
    nina: {
        station: 'blend',
        work: [2.82, 2.03, -1.02],
        check: [2.95, 1.87, 1.46],
        key: [2.54, 1.144, 2.543, 0.21],
    },
    theo: {
        station: 'press',
        work: [-1.83, 0.82, 1.66],
        check: [-1.99, 0.76, 2.9],
        key: [-1.22, 1.095, 0.62, 0.31],
    },
    ava: {
        station: 'heat',
        work: [1.065, -4.155, 2.84],
        check: [-0.27, -4.13, -2.97],
        // Allow time to turn from a question before the pump opens at 21%.
        key: [0.82, 1.29, -4.78, 0.18],
    },
    mira: {
        station: 'stir',
        work: [-1.82, -0.71, 1.25],
        check: [-1.96, -0.41, 0.2],
    },
    max: {
        station: 'assay',
        work: [4.9, -2.25, 1.55],
        check: [4.85, -1.29, 1.91],
        key: [5.51, 1.17, -2.54, 0.37],
    },
};

// Pipette follows a clear aisle east of the chamber. Adjacent destinations can
// be reached directly. A trip from the scales to the bar goes via the junction.
const junction = [2.85, -0.7];
const deliveries = [
    [4.17, 1.04, 'jules'],
    [2.84, 1.01, 'nina'],
    [1.93, 0.2, 'theo'],
    [0.67, -3.15, 'ava'],
    pickup,
    delivery,
];
const jobs = ['grain', 'blend', 'press', 'heat', 'stir', 'assay'];

function walk(actor, away, dt, visitor) {
    const { work, check } = posts[actor.id];
    const { mark } = actor;
    const dx = check[0] - work[0];
    const dz = check[1] - work[1];
    const length = hypot(dx, dz);
    const course = atan2(dx, dz);
    const pace = dt / Math.max(0.99, length / 0.91);
    const next = clamp(actor.travel + (away ? pace : -pace), 0, 1);
    const along = smoothstep(next, 0, 1);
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
    mark.yaw = work[2] + angleDelta(check[2], work[2]) * along;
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
    const via =
        (destination[1] - junction[1]) * (mark.z - junction[1]) < 0 &&
        hypot(mark.x - junction[0], mark.z - junction[1]) > 0.12;
    const stop = via ? junction : destination;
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
    const docking = destination[3] !== undefined && !via ? 1 - smoothstep(range, 0.28, 1.14) : 0;
    const bearing = docking ? heading + docking * angleDelta(destination[3], heading) : heading;
    mark.yaw += clamp(angleDelta(bearing, mark.yaw), -3.1 * dt, 3.1 * dt);
    mark.facing = mark.yaw;
    mark.walk = clamp(robot.speed, 0, 1);
    mark.partner = destination[2];
    mark.meeting = (via ? 0 : 1 - smoothstep(range, 0.08, 0.65)) * (1 - mark.walk);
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
    reviewer.point = turn * envelope(t, 3.3, 4.21, 4.87, 5.29);
    holder.inspect = turn * envelope(t, 1.62, 2.5, 4.99, 5.78);
    for (const actor of [holder, reviewer]) {
        actor.mark.meeting = turn;
        actor.line = (t % 3.43) / 3.43;
    }
}

export function createCrew(team) {
    const members = {};
    for (const rig of team) {
        const { id } = rig;
        const work = posts[id]?.work ?? [2.86, 0.02, 0.32];
        const mark = { x: work[0], z: work[1], yaw: work[2], walk: 0, meeting: 0 };
        const actor = {
            id,
            rig,
            mark,
            speed: 0,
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
    let lastCall;
    let speakingSince = 0;

    return function update(time, state, visitor) {
        const snap = previous === undefined || time === 0;
        const dt = previous === undefined ? 0 : clamp(time - previous, 0, 0.18);
        previous = time;
        const { talking, active, station, phase, settings, result, completed } = state;
        if (lastCall !== state.call) {
            lastCall = state.call;
            speakingSince = time;
        }
        const target = active ? jobs.indexOf(active) : Math.min(5, completed);
        const destination = deliveries[target];
        const receiver = members[destination[2]];
        const powders = (time + 1.81) % 18.2;
        const formula = (time + 11.34) % 21.6;
        const bar = (time + 7.52) % 23.7;
        const scan = (time + 14.61) % 20.3;
        const reading = active === 'assay' || completed === 6;
        for (const actor of order) {
            actor.dt = dt;
            actor.snap = snap;
            actor.roaming = !station && !active;
            actor.voice = actor.listen = actor.point = actor.inspect = actor.tap = 0;
            actor.line = (time % 3.5) / 3.5;
            actor.cup = 0;
        }

        const mixing =
            active === 'grain' || active === 'blend' || talking === 'nina' || talking === 'jules';
        const pressing =
            active === 'press' || active === 'stir' || talking === 'theo' || talking === 'mira';
        const focus = active || station;
        const pairAtScale = !mixing && powders < 7.5 && focus !== 'grain' && focus !== 'blend';
        const pairAtPress = !pressing && formula < 7.5 && focus !== 'press' && focus !== 'stir';
        walk(jules, pairAtScale, dt, visitor);
        walk(nina, pairAtScale, dt, visitor);
        walk(theo, pairAtPress, dt, visitor);
        walk(mira, pairAtPress, dt, visitor);
        walk(ava, focus !== 'heat' && talking !== 'ava' && bar < 6.3, dt, visitor);
        walk(
            max,
            focus !== 'assay' && talking !== 'max' && scan < 8.5 && state.wet < 12,
            dt,
            visitor
        );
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
        // Turn from the scan control to the arriving sample. Keep the reach
        // in front of the body and delay the gaze until the cart has stopped.
        max.mark.facing = max.mark.yaw += max.present * 1.74;
        pipette.mark.meeting *= 1 - max.present;
        confer(jules, nina, powders, dt, !pairAtScale);
        confer(mira, theo, formula, dt, !pairAtPress);

        // During a spoken handoff both operators look along the same line.
        // A direct question at another station still goes to the visitor.
        const sender =
            state.call === 'sampleReady' ? pipette : members[deliveries[target - 1]?.[2]];
        const handoff =
            sender &&
            completed < 6 &&
            (state.call === jobs[target - 1] + 'Done' || state.call === 'sampleReady');
        for (const actor of order) {
            const peer = actor === receiver ? sender : actor === sender ? receiver : null;
            const exchanging = Boolean(handoff && peer && time - speakingSince < 2.3);
            if (exchanging) actor.exchangePeer = peer.mark;
            actor.exchange = MathUtils.damp(actor.exchange ?? 0, exchanging ? 1 : 0, 7, dt);
            if (actor === receiver && exchanging) {
                actor.listen = actor.exchange;
                actor.line = Math.min(1, (time - speakingSince) / 2.2);
            }
        }
        // Ava checks the reference between jobs. Skip the pickup while
        // answering a question and always finish a lift already in progress.
        if (bar < 9 || bar >= 16.3) ava.tasting = false;
        else if (bar < 10.3) ava.tasting = !ava.travel && focus !== 'heat' && ava.attention < 0.05;
        if (ava.tasting) ava.cup = 4.45 + 2.35 * smoothstep(bar, 10.3, 16.3);

        for (const actor of order) {
            const { id, rig, mark, cue } = actor;
            const owner = posts[id]?.station;
            const onDuty = owner === active;
            const address = talking === id;
            const inspect = onDuty ? envelope(phase, 0.18, 0.33, 0.66, 0.94) : 0;
            if (onDuty && actor.switch) {
                const hit = actor.switch[3];
                const reach = 1 - smoothstep(actor.travel, 0.025, 0.21);
                actor.tap =
                    reach *
                    envelope(phase, Math.max(0, hit - 0.17), hit - 0.01, hit + 0.018, hit + 0.14);
            }
            actor.inspect = Math.max(
                actor.inspect,
                inspect * (id === 'mira' || id === 'jules' ? 1 : 0.54)
            );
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
            if (address) {
                const elapsed = time - speakingSince;
                actor.voice = envelope(elapsed, 0, 0.24, 3.55, 4.02);
                actor.line = Math.min(elapsed / 3.25, 1);
            }
            // Nobody knows the verdict until the assay has finished.
            const verdict = reading && completed === 6 && result ? (result.pass ? 1 : -0.8) : 0;
            actor.reaction = MathUtils.damp(actor.reaction, verdict, 4.1, dt);
            cue.floor = actor;
            cue.phase = actor.line;
            cue.speaker = actor.voice > 0 || address ? id : null;
            cue.vocal = address ? state.vocal : undefined;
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
