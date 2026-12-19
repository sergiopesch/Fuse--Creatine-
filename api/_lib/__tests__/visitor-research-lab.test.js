const mockRedis = {
    get: jest.fn(),
    set: jest.fn(),
    eval: jest.fn(async () => [1, 60000]),
};
jest.mock('../redis-client', () => ({ createRedisClient: () => mockRedis }));

const handler = require('../../../lib/vercel/research-lab');
const adminLab = require('../research-lab-state');

async function request(req, instance = handler) {
    const headers = {};
    let status;
    const response = {
        setHeader(name, value) {
            headers[name] = value;
        },
        status(code) {
            status = code;
            return this;
        },
        json(payload) {
            return { ...payload, status, headers, cookie: headers['Set-Cookie']?.split(';')[0] };
        },
    };
    return instance(
        {
            ...req,
            headers: { host: 'localhost', ...req.headers },
            socket: { remoteAddress: '192.0.2.10' },
        },
        response
    );
}

async function visit(cookie, action, instance = handler, query = {}) {
    const result = await request(
        {
            headers: { cookie },
            query,
            method: action ? 'POST' : 'GET',
            body: action ? { action } : undefined,
        },
        instance
    );
    expect(result.status).toBe(200);
    return result;
}

afterEach(() => jest.restoreAllMocks());

test('the opening coffee run starts with Theo’s model time and a reply from Mira', async () => {
    const { data } = await visit();
    const [opening] = data.conversations;
    expect(opening).toMatchObject({
        from: 'theo',
        to: 'mira',
        createdTick: 0,
        lines: [
            {
                speakerId: 'theo',
                text: expect.stringContaining(`${data.batchResults[0].seconds} seconds`),
            },
            { speakerId: 'mira', text: expect.stringMatching(/press/i) },
        ],
    });
});

async function atStep(tick) {
    const { data } = await visit(`fuse_lab=${tick}.${Date.now()}`);
    return data;
}

test('the bench view matches the full experiment at every step and omits notebook data', async () => {
    for (let tick = 0; tick <= 42; tick++) {
        const { data, cookie } = await visit(`fuse_lab=${tick}.${Date.now()}`, undefined, handler, {
            view: 'bench',
        });
        const { data: full } = await visit(cookie);
        expect(data).toEqual({
            labClock: tick,
            complete: full.complete,
            currentExperiment: full.currentExperiment,
            batchResults: full.batchResults,
            recording: full.recording,
            conversations: [full.conversations[0]],
            agents: full.agents.map(({ id, name, role }) => ({ id, name, role })),
        });
        const bytes = value => Buffer.byteLength(JSON.stringify(value));
        expect(bytes(data)).toBeLessThan(bytes(full) / 4);
    }
});

test('the public rewrite shares progress between compact writes and full notebook reads', async () => {
    const route = require('../../orchestrator');
    const query = { __fuseRoute: 'research-lab', view: 'bench' };
    const first = await visit(undefined, 'tick', route, query);
    expect(first.data.labClock).toBe(1);
    expect(first.data).not.toHaveProperty('memories');
    const notebook = await visit(first.cookie, undefined, route, { __fuseRoute: 'research-lab' });
    expect(notebook.data.currentExperiment).toEqual(first.data.currentExperiment);
    expect(notebook.data.memories[0].createdTick).toBe(1);
    const reset = await visit(notebook.cookie, 'reset', route, query);
    expect(reset.data.labClock).toBe(0);
    expect(reset.data.agents[0]).not.toHaveProperty('intent');
    const unknown = await visit(reset.cookie, undefined, route, { ...query, view: 'other' });
    expect(unknown.data.labClock).toBe(0);
    expect(unknown.data).toHaveProperty('memories');
});

function seek(tick, overrides = {}) {
    return request({
        method: 'POST',
        query: { view: 'bench' },
        body: { action: 'seek', tick },
        ...overrides,
    });
}

test('bench seeking moves both ways, persists the chosen step and allows normal playback', async () => {
    const end = await seek(42);
    expect(end.status).toBe(200);
    expect(end.data).toMatchObject({ labClock: 42, complete: true });
    expect(end.data).not.toHaveProperty('memories');
    const back = await seek(17, { headers: { cookie: end.cookie } });
    expect(back.data).toMatchObject({ labClock: 17, complete: false });
    expect(back.data.currentExperiment.trial.stage).toBe('release');
    const notebook = await visit(back.cookie);
    expect(notebook.data.currentExperiment).toEqual(back.data.currentExperiment);
    expect((await visit(back.cookie, 'tick')).data.labClock).toBe(18);
    expect((await seek(0, { headers: { cookie: back.cookie } })).data.labClock).toBe(0);
});

test.each([-1, 43, 1.5, '2', true, null, undefined, [3]])(
    'seek rejects invalid tick %j without updating the cookie',
    async tick => {
        const result = await seek(tick, { headers: { cookie: `fuse_lab=9.${Date.now()}` } });
        expect(result).toMatchObject({ status: 400, code: 'INVALID_TICK' });
        expect(result.headers).not.toHaveProperty('Set-Cookie');
    }
);

test('seek requires an explicit bench POST body and shares the write and origin checks', async () => {
    for (const overrides of [
        { query: {} },
        { query: { view: 'other' } },
        { method: 'GET', query: { view: 'bench', action: 'seek' } },
        { query: { view: 'bench', action: 'seek' }, body: { tick: 2 } },
    ]) {
        const result = await seek(2, overrides);
        expect(result).toMatchObject({ status: 400, code: 'INVALID_ACTION' });
        expect(result.cookie).toBeUndefined();
    }
    const foreign = await seek(2, { headers: { origin: 'https://outside.invalid' } });
    expect(foreign).toMatchObject({ status: 403, code: 'CORS_ERROR' });
    mockRedis.eval.mockResolvedValueOnce([41, 30000]);
    const limited = await seek(2);
    expect(limited).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    expect(limited.cookie).toBeUndefined();
});

test('each of six samples passes through seven stages without revealing later decisions', async () => {
    const roles = [
        ['brief', 'theo', 'mira'],
        ['brew', 'ava', 'theo'],
        ['press', 'mira', 'jules'],
        ['release', 'theo', 'pipette'],
        ['mix', 'mira', 'theo'],
        ['analyse', 'max', 'jules'],
        ['taste', 'ava', 'nina'],
        ['decide', 'nina', 'mira'],
    ];
    const spoken = new Set();
    const final = await atStep(42);
    const results = [...final.batchResults].reverse();
    expect(results).toHaveLength(7);
    for (let tick = 0; tick <= 42; tick++) {
        const data = await atStep(tick);
        const number = Math.ceil(tick / 7);
        const beat = tick ? ((tick - 1) % 7) + 1 : 0;
        const [stage, from, to] = roles[beat];
        const batchId = `B-${400 + number}`;
        const { trial, title } = data.currentExperiment;
        expect(data.currentExperiment).toMatchObject({
            batchId,
            leadAgentId: from,
            supportAgentId: to,
            hypothesisId: batchId,
            trial: { number, beat, stage, name: results[number].name },
        });
        const [exchange] = data.conversations;
        expect(exchange).toMatchObject({ createdTick: tick, topic: title, batchId, from, to });
        expect(exchange.lines.map(line => line.speakerId)).toEqual([from, to]);
        for (const { text } of exchange.lines) {
            expect(text.length).toBeLessThanOrEqual(70);
            expect(text).toMatch(/^\S[^\r\n]+\S$/);
            expect(text).not.toMatch(/memory stream|undefined|NaN/i);
            spoken.add(text);
        }
        const metric = { mix: 'seconds', analyse: 'grit', taste: 'taste' }[stage];
        if (metric) {
            const readings = exchange.lines.flatMap(
                line => line.text.match(/\d+(?:\.\d+)?/g) || []
            );
            expect(readings).toContain(String(results[number][metric]));
        }

        // The inspector gets the current replay and all previous batches,
        // but no upcoming batch, verdict or notebook entry.
        const reviewed = Math.floor(tick / 7);
        const expected = results
            .slice(0, number + 1)
            .reverse()
            .map((batch, index) =>
                index === 0 && number > reviewed ? { ...batch, decision: '' } : batch
            );
        expect(data.batchResults).toEqual(expected);
        expect(trial.decision).toBe(expected[0].decision);
        expect(trial.comparisonBatchId).toBe(expected[0].comparisonBatchId);
        expect(data.hypotheses).toHaveLength(reviewed + 1);
        const publicText = JSON.stringify(data);
        for (const future of results.slice(reviewed + 1)) {
            expect(publicText).not.toContain(future.decision);
        }
        for (const future of results.slice(number + 1)) {
            expect(publicText).not.toContain(future.batchId);
        }
        const { beats, activeBeatIndex } = data.discoveryReplay;
        expect(beats[activeBeatIndex]).toMatchObject({ agentId: from, stage });
        expect(data.memories[0]).toMatchObject({ createdTick: tick, agentId: from });
        expect(data.memories[0].summary).toContain(trial.observation);
        expect(data.disputes[0].title).toBe(trial.question);
        expect(data.experimentQueue[0].priority).toBe('next');
        if (beat > 0 && beat < 7) {
            expect(data.experimentQueue[0].owner).toBe(roles[beat + 1][1].toUpperCase());
        }
    }
    expect(spoken.size).toBe(86);
});

test('each comparison isolates one setting until a fresh block repeats the middle press', async () => {
    const final = await atStep(42);
    const batches = [...final.batchResults].reverse();
    const [baseline, light, middle, fast, gentle, cool, repeat] = batches;
    expect(baseline).toMatchObject({ seconds: 7.6, comparisonBatchId: null });
    const settings = ['temperatureC', 'stirRateRpm', 'compressionKpa'];
    for (let number = 1; number <= 6; number++) {
        const batch = batches[number];
        const control = batches.find(row => row.batchId === batch.comparisonBatchId);
        const { trial } = (await atStep(number * 7)).currentExperiment;
        const changes = settings.filter(key => batch[key] !== control[key]);
        expect(changes).toEqual(number === 6 ? [] : [trial.variable]);
        expect(batch.decision.length).toBeGreaterThan(0);
    }
    expect(light.seconds).toBeLessThan(baseline.seconds);
    expect(light.grit).toBeGreaterThan(baseline.grit);
    expect(middle.grit).toBeLessThan(baseline.grit);
    expect(fast.seconds).toBeLessThan(middle.seconds);
    expect(fast.taste).toBeLessThan(middle.taste);
    expect(gentle.grit).toBeGreaterThan(middle.grit);
    expect(cool.seconds).toBeGreaterThan(middle.seconds);
    expect(repeat.comparisonBatchId).toBe(middle.batchId);
    expect(repeat.seconds).not.toEqual(middle.seconds);
    expect(final.currentExperiment.trial).toMatchObject({
        variable: 'repeat',
        nextStep: expect.stringMatching(/real cups.*residue.*blind/i),
    });
    expect(final.formulationBoard.leadingRoute.hypothesisId).toBe(middle.batchId);
    expect(final.formulationBoard.nextPhysicalTest.successCriteria).toBe(
        final.currentExperiment.trial.nextStep
    );
    for (const item of final.hypotheses) {
        const batch = batches.find(row => row.batchId === item.id);
        expect(item.scores).toEqual({
            dissolve: 100 - Math.round(batch.seconds * 10),
            mouthfeel: 100 - batch.grit,
            taste: batch.taste,
        });
    }
});

test('both halves of every recorded exchange end at the speaker handoff', () => {
    const { simulateVisitorStep } = require('../research-lab-state');
    let step;
    for (let tick = 0; tick <= 42; tick++) {
        step = simulateVisitorStep(step);
        expect(step.recording.id).toBe(tick);
        const { phones } = step.recording;
        expect(phones).toMatch(/^(?:[abefhjkrstux][1-9]\d*)+$/);
        const ends = [];
        let frames = 0;
        for (const length of phones.match(/\d+/g)) {
            frames += Number(length);
            ends.push(frames);
        }
        expect(ends).toContain(425);
        expect(frames).toBe(850);
    }
});

test('an optional recording follows both speakers and falls silent for stale or missing lines', async () => {
    const opening = await atStep(0);
    const text = opening.conversations[0].lines.map(line => line.text).join('|');
    const jaw = [0, 0.6, 0];
    try {
        jest.isolateModules(() => {
            jest.doMock('../visitor-voice.json', () => ({ 0: { text, jaw }, 1: { text, jaw } }));
            const { simulateVisitorStep } = require('../research-lab-state');
            const first = simulateVisitorStep();
            const second = simulateVisitorStep(first);
            expect(first.recording).toEqual({ id: 0, jaw });
            expect(second.recording).toBeNull();
            expect(simulateVisitorStep(second).recording).toBeNull();
        });
    } finally {
        jest.dontMock('../visitor-voice.json');
    }
});

test('visitors on the same IP can advance and reset independently without reading or changing scheduled research', async () => {
    await adminLab.resetState();
    await adminLab.updateLabControls({ dailyEnabled: false });
    await adminLab.advanceLabState('private-operator');
    const before = await adminLab.getLabAdminState();
    mockRedis.get.mockClear();
    mockRedis.set.mockClear();

    const first = await visit();
    const second = await visit();
    expect(first.cookie).toBeTruthy();
    expect(first.cookie).toMatch(/^fuse_lab=0\.\d+$/);
    expect(first.data.labClock).toBe(0);
    expect(first.data.agents).toHaveLength(7);
    const stepped = await visit(first.cookie, 'tick');
    expect(stepped.data.labClock).toBe(1);
    expect(stepped.data.batchResults).toHaveLength(2);
    expect((await visit(second.cookie)).data.labClock).toBe(0);
    const next = await visit(stepped.cookie, 'tick');
    expect(next.data.labClock).toBe(2);
    const other = await visit(second.cookie, 'tick');
    const reset = await visit(next.cookie, 'reset');
    expect(reset.data.labClock).toBe(0);
    expect((await visit(other.cookie)).data.labClock).toBe(1);
    for (const { data } of [first, second, stepped, reset]) {
        expect(data).not.toHaveProperty('labControls');
        expect(data).not.toHaveProperty('dailyDiscovery');
        expect(data).not.toHaveProperty('weeklyReview');
        expect(JSON.stringify(data)).not.toContain('private-operator');
    }
    expect(mockRedis.get).not.toHaveBeenCalled();
    expect(mockRedis.set).not.toHaveBeenCalled();
    expect(await adminLab.getLabAdminState()).toEqual(before);
});

test('an expired visit receives a fresh session instead of resuming stale progress', async () => {
    const now = Date.now();
    const time = jest.spyOn(Date, 'now').mockReturnValue(now);
    const first = await visit(undefined, 'tick');
    expect(first.data.labClock).toBe(1);
    time.mockReturnValue(now + 31 * 60 * 1000);
    const fresh = await visit(first.cookie);
    expect(fresh.data.labClock).toBe(0);
    expect(fresh.cookie).not.toBe(first.cookie);
});

test('a fresh instance resumes the simulation without a shared visitor store', async () => {
    const first = await visit(undefined, 'tick');
    let fresh;
    jest.isolateModules(() => {
        fresh = require('../../../lib/vercel/research-lab');
    });
    const second = await visit(first.cookie, 'tick', fresh);
    expect(second.data.labClock).toBe(2);
    expect(second.data.conversations[1].lines).toEqual(first.data.conversations[0].lines);
    expect(second.data.complete).toBe(false);
    expect((await visit(second.cookie)).data.labClock).toBe(2);
});

test('a run ends after two simulated weeks, allows reset and ignores invalid positions', async () => {
    const end = await visit('fuse_lab=41.' + Date.now(), 'tick');
    expect(end.data).toMatchObject({ labClock: 42, complete: true });
    expect((await visit(end.cookie, 'tick')).data.labClock).toBe(42);
    expect((await visit(end.cookie, 'reset')).data.labClock).toBe(0);
    expect((await visit('fuse_lab=99.' + Date.now())).data.labClock).toBe(0);
    expect((await visit('fuse_lab=4.' + (Date.now() + 10000))).data.labClock).toBe(0);
});
