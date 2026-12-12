const mockRedis = {
    get: jest.fn(),
    set: jest.fn(),
    eval: jest.fn(async () => [1, 60000]),
};
jest.mock('../redis-client', () => ({ createRedisClient: () => mockRedis }));

const handler = require('../../../lib/vercel/research-lab');
const adminLab = require('../research-lab-state');

async function visit(cookie, action, instance = handler) {
    const headers = {};
    const response = {
        setHeader(name, value) {
            headers[name] = value;
        },
        status(code) {
            expect(code).toBe(200);
            return this;
        },
        json({ data }) {
            return { data, cookie: headers['Set-Cookie']?.split(';')[0] || cookie };
        },
    };
    return instance(
        {
            headers: { host: 'localhost', cookie },
            method: action ? 'POST' : 'GET',
            body: action ? { action } : undefined,
            socket: { remoteAddress: '192.0.2.10' },
        },
        response
    );
}

afterEach(() => jest.restoreAllMocks());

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
