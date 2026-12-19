const trials = require('./visitor-research-script');
const voices = require('./visitor-voice.json');

function stage(stage, title, stationId, leadAgentId, supportAgentId, action) {
    return { stage, title, stationId, leadAgentId, supportAgentId, action };
}

const brief = stage(
    'brief',
    'Reference cup',
    'coffee',
    'theo',
    'mira',
    'Set the reference for the square FUSE creatine capsule.'
);
const stages = [
    stage(
        'brew',
        'Brew the coffee',
        'coffee',
        'ava',
        'theo',
        'Check the temperature and set the stirrer.'
    ),
    stage(
        'press',
        'Press the block',
        'encapsulation',
        'mira',
        'jules',
        'Press one square with the original creatine fill.'
    ),
    stage(
        'release',
        'Release the block',
        'central-rail',
        'theo',
        'pipette',
        'Centre the drop and start timing on contact.'
    ),
    stage(
        'mix',
        'Follow the swirl',
        'pilot',
        'mira',
        'theo',
        'Time the disappearance of the outline.'
    ),
    stage(
        'analyse',
        'Check for grit',
        'evidence',
        'max',
        'jules',
        'Check the fragments against the comparison cup.'
    ),
    stage(
        'taste',
        'Compare flavour',
        'sensory',
        'ava',
        'nina',
        'Check the modelled taste score separately from grit.'
    ),
    stage(
        'decide',
        'Review the cup',
        'claims',
        'nina',
        'mira',
        'Weigh the three readings and choose the next test.'
    ),
];

// Public replay settings are available from brew onwards. Keep the script,
// future notes and trial decisions out of the replay records.
const batches = trials.map((trial, number) => ({
    batchId: `B-${400 + number}`,
    name: trial.name,
    comparisonBatchId: trial.comparisonBatchId,
    temperatureC: trial.temperatureC,
    stirRateRpm: trial.stirRateRpm,
    compressionKpa: trial.compressionKpa,
    seconds: trial.seconds,
    grit: trial.grit,
    taste: trial.taste,
}));

const scenes = trials.flatMap((trial, number) =>
    trial.scenes.map(([opening, reply, observation], index) => ({
        ...(number ? stages[index] : brief),
        number,
        beat: number ? index + 1 : 0,
        batchId: batches[number].batchId,
        opening,
        reply,
        observation,
    }))
);

const LAST_TICK = scenes.length - 1;
const evidenceLevel = 'Simulation';

function conversation(scene, tick) {
    const { batchId, leadAgentId: from, supportAgentId: to, title, opening, reply } = scene;
    return {
        id: `conv-${tick}-${from}-${to}`,
        createdTick: tick,
        timestamp: new Date().toISOString(),
        from,
        to,
        batchId,
        hypothesisId: batchId,
        topic: title,
        lines: [
            { speakerId: from, text: opening },
            { speakerId: to, text: reply },
        ],
    };
}

function note(scene, tick) {
    const decision = scene.stage === 'decide';
    return {
        id: `note-${tick}`,
        createdTick: tick,
        agentId: scene.leadAgentId,
        hypothesisId: scene.batchId,
        evidenceLevel,
        type: decision ? 'reflection' : 'observation',
        importance: decision ? 90 : 60,
        summary: `${scene.batchId} · ${scene.observation}`,
    };
}

// Build the visitor history from the script alone. No scheduled observations,
// generated reviews or other visitor's activity can enter the notebook.
const notes = scenes.map(note);
const exchanges = scenes.map(conversation);

const roles = {
    ava: [
        'Sensory scientist',
        'Compare flavour and texture separately.',
        'Could a blind panel tell the cups apart?',
    ],
    theo: [
        'Coffee chemist',
        'Match the brew and watch the surface.',
        'A disappearing outline can still leave grains.',
    ],
    mira: [
        'Formulation scientist',
        'Follow the coffee into the square block.',
        'Watch the centre as closely as the edges.',
    ],
    jules: [
        'Manufacturing engineer',
        'Keep the amount and square mould fixed.',
        'Check the press setting before comparing cups.',
    ],
    pipette: [
        'Lab assistant',
        'Line up the sample and log first contact.',
        'The clock starts when the block touches coffee.',
    ],
    max: [
        'Evidence lead',
        'Check the residue against the comparison cup.',
        'A time alone cannot tell us what remains.',
    ],
    nina: [
        'Research reviewer',
        'Separate the model’s clues from physical evidence.',
        'A simulated taste score still needs a blind tasting.',
    ],
};

function team(agents, current) {
    return agents.map(agent => {
        const [role, intent, reminder] = roles[agent.id];
        const active = [current.leadAgentId, current.supportAgentId].includes(agent.id);
        const assignment = active ? current.action : intent;
        return {
            ...agent,
            role,
            intent: assignment,
            reflection: active ? current.observation : trials[current.number].question,
            scratch: { specialty: agent.scratch.specialty, directive: reminder },
            activePlan: {
                generatedBy: agent.id,
                steps: [
                    { level: 1, label: trials[current.number].question, status: 'Question' },
                    { level: 2, label: assignment, status: active ? 'Active' : 'Supporting' },
                ],
            },
        };
    });
}

function hypothesis(batch) {
    return {
        id: batch.batchId,
        name: batch.name,
        summary: batch.decision,
        evidenceLevel,
        scores: {
            dissolve: Math.max(0, 100 - Math.round(batch.seconds * 10)),
            mouthfeel: 100 - batch.grit,
            taste: batch.taste,
        },
    };
}

function board(hypotheses, results, complete) {
    const total = ({ scores }) => scores.dissolve + scores.mouthfeel + scores.taste;
    const lead = hypotheses.reduce((best, item) => (total(item) > total(best) ? item : best));
    const cup = results.find(batch => batch.batchId === lead.id);
    return {
        status: 'Simulation',
        leadingRoute: {
            hypothesisId: lead.id,
            routeName: lead.name,
            reasonForMovement: `The model gives this cup ${cup.seconds} seconds, ${cup.grit} for grit and ${cup.taste} for taste.`,
            evidenceGap:
                'Only reviewed cups are ranked. All three model scores carry equal weight.',
        },
        scorecard: [
            {
                key: 'dissolve',
                label: 'Break-up time',
                rationale: 'Each second costs ten points on a ten-second scale.',
            },
            { key: 'mouthfeel', label: 'Texture', rationale: 'Subtract the grit score from 100.' },
            {
                key: 'taste',
                label: 'Flavour',
                rationale: 'Higher scores predict less change to the coffee.',
            },
        ].map(row => ({ ...row, status: 'model', score: lead.scores[row.key], target: lead.id })),
        gates: [
            'Physical timing and residue checks',
            'Blind tasting against plain coffee',
            'Dose and packaging checks',
        ].map(label => ({ label, status: 'pending' })),
        nextPhysicalTest: {
            title: complete
                ? 'Test the middle press against the reference'
                : 'Compare the block with plain coffee',
            successCriteria: complete
                ? trials.at(-1).nextStep
                : 'Time repeated drops in real cups, check the residue and serve coded samples to a blind panel.',
        },
    };
}

function queue(current, source) {
    const upcoming = stages.slice(current.beat);
    if (!upcoming.length) {
        return [
            {
                id: `next-${current.batchId}`,
                owner: 'MIRA',
                title:
                    current.number === trials.length - 1
                        ? 'Plan a physical comparison'
                        : 'Prepare the next cup',
                reason: source.nextStep,
                hypothesisId: current.batchId,
                priority: 'next',
            },
        ];
    }
    return upcoming.map((step, i) => ({
        id: `queue-${current.batchId}-${step.stage}`,
        title: step.title,
        owner: step.leadAgentId.toUpperCase(),
        reason: step.action,
        hypothesisId: current.batchId,
        priority: i ? 'planned' : 'next',
    }));
}

function replay(current, agents, stations) {
    const sequence = current.number ? stages : [brief];
    return {
        title: `${current.batchId} · ${trials[current.number].name}`,
        subtitle: current.number ? 'Follow one block through all seven stages.' : brief.action,
        evidenceLevel,
        activeBeatIndex: Math.max(0, current.beat - 1),
        beats: sequence.map((step, index) => {
            const station = stations.find(item => item.id === step.stationId);
            const actor = agents.find(item => item.id === step.leadAgentId);
            return {
                order: index + 1,
                stage: step.stage,
                stationId: station.id,
                stationName: station.name,
                agentId: actor.id,
                agentName: actor.name,
                action: step.action,
                x: station.x + station.w / 2,
                y: station.y + station.h / 2,
            };
        }),
    };
}

// Both views use the same replay, decision visibility and voice checks.
// The bench can stop here without building memories, team plans or rankings.
function activeExperiment(tick) {
    const current = scenes[tick];
    const {
        number,
        beat,
        stage,
        observation,
        batchId,
        leadAgentId,
        supportAgentId,
        title,
        stationId,
    } = current;
    const source = trials[number];
    const reviewed = stage === 'brief' || stage === 'decide';
    const batchResults = batches
        .slice(0, number + 1)
        .map((batch, i) => ({
            ...batch,
            decision: i < number || reviewed ? trials[i].decision : '',
        }))
        .reverse();
    const currentExperiment = {
        title,
        stationId,
        leadAgentId,
        supportAgentId,
        batchId,
        progress: number ? Math.round((100 * beat) / stages.length) : 0,
        evidenceLevel,
        hypothesisId: batchId,
        trial: {
            stage,
            number,
            beat,
            name: source.name,
            question: source.question,
            observation,
            decision: batchResults[0].decision,
            comparisonBatchId: source.comparisonBatchId,
            variable: source.variable,
            nextStep: reviewed ? source.nextStep : stages[beat].action,
        },
    };
    const voice = voices[tick];
    const script = exchanges[tick].lines.map(line => line.text).join('|');
    return {
        currentExperiment,
        batchResults,
        recording:
            voice?.text === script ? { id: tick, jaw: voice.jaw, phones: voice.phones } : null,
    };
}

function benchView(tick, roster) {
    return {
        labClock: tick,
        complete: tick === LAST_TICK,
        ...activeExperiment(tick),
        conversations: [exchanges[tick]],
        agents: roster.map(({ id, name }) => ({ id, name, role: roles[id][0] })),
    };
}

function visitorView(tick, createAgents, stations) {
    const current = scenes[tick];
    const source = trials[current.number];
    const { currentExperiment, batchResults, recording } = activeExperiment(tick);
    const hypotheses = batchResults.filter(batch => batch.decision).map(hypothesis);
    const experimentQueue = queue(current, source);
    const memories = notes.slice(0, tick + 1).reverse();
    // Both participants recall their shared observation. The existing memory
    // scorer already shares reflections with the entire team.
    const history = memories.slice(1).flatMap(entry => {
        if (entry.type === 'reflection') return [entry];
        const partner = scenes[entry.createdTick].supportAgentId;
        return [entry, { ...entry, id: entry.id + '-reply', agentId: partner }];
    });
    const agents = team(createAgents(tick, currentExperiment, history), current);
    const conversations = exchanges.slice(Math.max(0, tick - 4), tick + 1).reverse();
    return {
        labClock: tick,
        labDay: 47 + Math.floor(tick / 3),
        complete: tick === LAST_TICK,
        mission:
            'Explore a square creatine capsule for coffee. Change one setting at a time and check the trade-offs.',
        guardrail:
            'This fictional simulation suggests questions for physical testing. It cannot establish product performance.',
        stations,
        agents,
        hypotheses,
        currentExperiment,
        batchResults,
        conversations,
        recording,
        disputes: [{ title: source.question }],
        memories: memories.slice(0, 8),
        experimentQueue,
        formulationBoard: board(hypotheses, batchResults, tick === LAST_TICK),
        discoveryReplay: replay(current, agents, stations),
    };
}

module.exports = { LAST_TICK, visitorView, benchView };
