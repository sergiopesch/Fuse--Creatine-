const mockRedis = {
    eval: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    getdel: jest.fn(),
};
jest.mock('../redis-client', () => ({ createRedisClient: () => mockRedis }));
jest.mock('@vercel/blob', () => ({ put: jest.fn(), get: jest.fn(), list: jest.fn() }));
jest.mock('../circuit-breaker', () => ({ resilientFetch: jest.fn() }));

const signup = {
    fullName: 'Test Person',
    email: 'Test@Example.org',
    mainInterest: 'Research',
    policyVersion: '1',
    consentToContact: true,
};
const question = { role: 'user', content: 'What is FUSE?' };
const originalEnv = process.env;

async function request(handler, body, headers = {}, query = {}) {
    const res = {
        headers: {},
        setHeader(key, value) {
            this.headers[key] = value;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(data) {
            this.data = data;
            return this;
        },
    };
    await handler(
        {
            method: body ? 'POST' : 'GET',
            query,
            headers: { host: 'fusecreatine.com', 'user-agent': 'test browser', ...headers },
            socket: { remoteAddress: '192.0.2.1' },
            body,
        },
        res
    );
    return res;
}

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockRedis.eval.mockResolvedValue([1, 60000]);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    process.env = {
        NODE_ENV: 'test',
        OPENAI_API_KEY: 'sk-example-chat',
        ENCRYPTION_KEY: 'x'.repeat(32),
        BLOB_READ_WRITE_TOKEN: 'test-storage',
    };
});

afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
});

describe('private research signups', () => {
    test.each([
        ['ENCRYPTION_KEY', ''],
        ['ENCRYPTION_KEY', 'too short'],
        ['BLOB_READ_WRITE_TOKEN', '   '],
    ])('reports degraded health and never writes when %s is unusable', async (key, value) => {
        process.env[key] = value;
        const health = await request(require('../../health'));
        expect(health.data).toMatchObject({
            status: 'degraded',
            signup: { configured: false },
            chat: { configured: true },
        });
        const res = await request(require('../../signup'), signup);
        expect(res.statusCode).toBe(503);
        expect(require('@vercel/blob').put).not.toHaveBeenCalled();
    });

    it('stores only an encrypted, private record readable by the admin decoder', async () => {
        const res = await request(require('../../signup'), signup);
        expect(res.statusCode).toBe(200);
        const [name, body, options] = require('@vercel/blob').put.mock.calls[0];
        expect(name).toMatch(/^signups\/[a-f0-9]{16}_\d+\.json$/);
        expect(options.access).toBe('private');
        expect(body).not.toContain(signup.fullName);
        expect(JSON.stringify(mockRedis.eval.mock.calls)).not.toMatch(/example\.org|192\.0\.2\.1/i);
        const { decrypt } = require('../crypto');
        const record = JSON.parse(body);
        expect(record.version).toBe(1);
        expect(JSON.parse(decrypt(record.payload, process.env.ENCRYPTION_KEY))).toMatchObject({
            ...signup,
            email: signup.email.toLowerCase(),
            consentTimestamp: record.storedAt,
        });
    });

    it.each([
        { fullName: '   ' },
        { mainInterest: '\u200b' },
        { policyVersion: ' ' },
        { consentToContact: false },
    ])('rejects invalid fields before sending data to Redis or storage', async patch => {
        const res = await request(require('../../signup'), { ...signup, ...patch });
        expect(res.statusCode).toBe(400);
        expect(mockRedis.eval).not.toHaveBeenCalled();
        expect(require('@vercel/blob').put).not.toHaveBeenCalled();
    });

    it('does not report success or log private diagnostics on a failed write', async () => {
        require('@vercel/blob').put.mockRejectedValueOnce(new Error(signup.email));
        const res = await request(require('../../signup'), signup);
        expect(res.statusCode).toBe(503);
        expect(JSON.stringify([res.data, console.error.mock.calls])).not.toContain(signup.email);
    });

    it('honours the shared limit and rounds the waiting time up to seconds', async () => {
        mockRedis.eval.mockResolvedValueOnce([9, 1100]);
        const res = await request(require('../../signup'), signup);
        expect(res.statusCode).toBe(429);
        expect(res.headers['Retry-After']).toBe(2);
        expect(require('@vercel/blob').put).not.toHaveBeenCalled();
    });

    it('enforces the email limit during a Redis outage and resets after the window', async () => {
        const handler = require('../../signup');
        const clock = jest.spyOn(Date, 'now').mockReturnValue(1);
        mockRedis.eval.mockRejectedValue(new Error('unavailable'));
        const { put } = require('@vercel/blob');
        for (let i = 0; i < 4; i++) expect((await request(handler, signup)).statusCode).toBe(200);
        const res = await request(handler, signup);
        expect(res.statusCode).toBe(429);
        expect(res.headers['Retry-After']).toBe(600);
        expect(put).toHaveBeenCalledTimes(4);
        clock.mockReturnValue(600001);
        expect((await request(handler, signup)).statusCode).toBe(200);
    });
});

describe('public chat', () => {
    it('removes a duplicated current turn and opts out of provider response storage', async () => {
        process.env.FUSE_CHAT_PROVIDER = ' OpenAI ';
        const { resilientFetch } = require('../circuit-breaker');
        resilientFetch.mockResolvedValueOnce(
            Response.json({
                output: [
                    {
                        type: 'message',
                        content: [{ type: 'output_text', text: 'A coffee experiment.' }],
                    },
                ],
            })
        );
        const res = await request(require('../../chat'), {
            messages: [question],
            conversationHistory: [question],
        });
        expect(res.data).toEqual({ role: 'assistant', message: 'A coffee experiment.' });
        expect(JSON.parse(resilientFetch.mock.calls[0][1].body)).toMatchObject({
            input: [question],
            store: false,
        });
        expect((await request(require('../../health'))).data.status).toBe('ok');
    });

    it('reports missing chat config separately from signups without calling the provider', async () => {
        process.env.OPENAI_API_KEY = ' ';
        const health = await request(require('../../health'));
        expect(health.data).toMatchObject({
            status: 'degraded',
            chat: { configured: false },
            signup: { configured: true },
        });
        expect((await request(require('../../chat'), { messages: [question] })).statusCode).toBe(
            503
        );
        expect(require('../circuit-breaker').resilientFetch).not.toHaveBeenCalled();
    });

    it('preserves the provider cooldown without retrying an upstream quota error', async () => {
        const { resilientFetch } = require('../circuit-breaker');
        resilientFetch.mockResolvedValueOnce(
            new Response('', { status: 429, headers: { 'Retry-After': '30' } })
        );
        const res = await request(require('../../chat'), { messages: [question] });
        expect(res.statusCode).toBe(429);
        expect(res.headers['Retry-After']).toBe('30');
        expect(res.data.code).toBe('API_RATE_LIMITED');
    });

    it('ignores a blank provider override and supports multipart Anthropic replies', async () => {
        process.env.FUSE_CHAT_PROVIDER = '  ';
        process.env.OPENAI_API_KEY = ' ';
        process.env.ANTHROPIC_API_KEY = 'sk-ant-example';
        const { resilientFetch } = require('../circuit-breaker');
        resilientFetch.mockResolvedValueOnce(
            Response.json({
                content: [
                    { type: 'thinking' },
                    { type: 'text', text: 'Coffee.' },
                    { type: 'text', text: 'Creatine.' },
                ],
            })
        );
        const res = await request(require('../../chat'), { messages: [question] });
        expect((await request(require('../../health'))).data.service.provider).toBe('anthropic');
        expect(res.data.message).toBe('Coffee.\nCreatine.');
    });

    it('returns a safe error for malformed JSON from the provider', async () => {
        require('../circuit-breaker').resilientFetch.mockResolvedValueOnce(
            new Response('unexpected data')
        );
        const res = await request(require('../../chat'), { messages: [question] });
        expect(res.statusCode).toBe(503);
        expect(res.data.code).toBe('INVALID_RESPONSE');
    });

    it('does not leak credential prefixes or provider errors into diagnostics', async () => {
        require('../circuit-breaker').resilientFetch.mockResolvedValueOnce(
            new Response(signup.email, { status: 401 })
        );
        const res = await request(require('../../chat'), { messages: [question] });
        expect(res.statusCode).toBe(503);
        const diagnostics = JSON.stringify([console.error.mock.calls, res.data]);
        expect(diagnostics).not.toContain(signup.email);
        expect(diagnostics).not.toContain(process.env.OPENAI_API_KEY.slice(0, 10));
    });
});

describe('dashboard magic links', () => {
    const link = { action: 'verify', token: 'a'.repeat(96) };

    it('refuses to send until the owner sets an explicit recipient', async () => {
        process.env.RESEND_API_KEY = 'test-email';
        delete process.env.CEO_EMAIL;
        const result = await request(require('../../magic-link'), { action: 'send' });
        expect(result.statusCode).toBe(503);
        expect(mockRedis.setex).not.toHaveBeenCalled();
    });

    it('only sends the link to the configured destination and never logs or returns it', async () => {
        process.env.RESEND_API_KEY = 'test-email';
        process.env.CEO_EMAIL = 'owner@example.org';
        process.env.FUSE_PUBLIC_URL = 'https://fusecreatine.com';
        const mail = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: true });
        const result = await request(require('../../magic-link'), { action: 'send' });
        expect(result.statusCode).toBe(200);
        const key = mockRedis.setex.mock.calls[0][0];
        const token = key.split(':').at(-1);
        const message = JSON.parse(mail.mock.calls[0][1].body);
        expect(message.to).toEqual(['owner@example.org']);
        expect(message.html).toContain('https://fusecreatine.com/dashboard?magic_token=' + token);
        expect(JSON.stringify([result.data, console.log.mock.calls])).not.toContain(token);
    });

    it('issues a one-use, browser-bound session compatible with dashboard verification', async () => {
        mockRedis.getdel
            .mockResolvedValueOnce({ createdAt: Date.now() })
            .mockResolvedValueOnce(null);
        const handler = require('../../magic-link');
        const auth = require('../../../lib/vercel/biometric-authenticate');
        const verified = await request(handler, link);
        expect(verified.statusCode).toBe(200);
        const session = {
            action: 'verify-session',
            sessionToken: verified.data.sessionToken,
            deviceId: 'test-device-123456',
        };
        expect((await request(auth, session)).data.verified).toBe(true);
        expect((await request(auth, session, { 'user-agent': 'other' })).statusCode).toBe(401);
        expect((await request(handler, link)).statusCode).toBe(401);
    });

    it('leaves a link unconsumed when sessions cannot be signed', async () => {
        delete process.env.ENCRYPTION_KEY;
        const res = await request(require('../../magic-link'), link);
        expect(res.statusCode).toBe(503);
        expect(mockRedis.getdel).not.toHaveBeenCalled();
    });
});

describe('signup retrieval and integration command', () => {
    const admin = () => require('../../../lib/vercel/admin-signups');
    const run = (...args) => require('../../../scripts/test-signup-integration').run(...args);
    const token = 'test-admin-token'.repeat(3);
    const headers = { authorization: `Bearer ${token}` };

    beforeEach(() => {
        process.env.ADMIN_TOKEN = token;
        process.env.MAX_ATTEMPTS = '1';
    });

    it('requires explicit writes, separately opts into remote targets, and forbids remote HTTP', async () => {
        const fetch = jest
            .spyOn(global, 'fetch')
            .mockRejectedValue(new Error('Unexpected request'));
        await expect(run()).rejects.toThrow('RUN_SIGNUP_INTEGRATION');
        process.env.RUN_SIGNUP_INTEGRATION = '1';
        process.env.BASE_URL = 'https://staging.example.org';
        await expect(run()).rejects.toThrow('--allow-remote');
        process.env.BASE_URL = 'http://staging.example.org';
        await expect(run(['--allow-remote'])).rejects.toThrow('HTTPS');
        expect(fetch).not.toHaveBeenCalled();
    });

    it('checks admin access without submitting a signup when denied', async () => {
        process.env.RUN_SIGNUP_INTEGRATION = '1';
        const fetch = jest
            .spyOn(global, 'fetch')
            .mockResolvedValue(new Response(null, { status: 401 }));
        await expect(run()).rejects.toThrow('401');
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch.mock.calls[0][0].pathname).toBe('/api/admin-signups');
        expect(fetch.mock.calls[0][1].redirect).toBe('error');
    });

    it('round trips an encrypted signup through the actual handlers using only mocked storage', async () => {
        process.env.RUN_SIGNUP_INTEGRATION = '1';
        const { put, list, get } = require('@vercel/blob');
        const records = new Map();
        put.mockImplementation(async (name, body) => records.set(name, body));
        list.mockImplementation(async ({ prefix }) => ({
            blobs: [...records.keys()]
                .filter(name => name.startsWith(prefix))
                .map(pathname => ({ pathname, uploadedAt: new Date() })),
            hasMore: false,
        }));
        get.mockImplementation(async pathname => ({
            stream: new Response(records.get(pathname)).body,
        }));
        jest.spyOn(global, 'fetch').mockImplementation(async (url, options) => {
            const res =
                url.pathname === '/api/signup'
                    ? await request(require('../../signup'), JSON.parse(options.body))
                    : await request(
                          admin(),
                          null,
                          { authorization: options.headers.Authorization },
                          Object.fromEntries(url.searchParams)
                      );
            return Response.json(res.data, { status: res.statusCode });
        });
        await run();
        expect(records.size).toBe(1);
        expect(get).toHaveBeenCalledWith([...records.keys()][0], {
            access: 'private',
            useCache: false,
        });
        expect(list.mock.calls[1][0].prefix).toMatch(/^signups\/[a-f0-9]{16}_$/);
        expect(JSON.stringify(console.log.mock.calls)).not.toContain('@example.invalid');
    });

    it('rejects ambiguous email filters without listing the full store', async () => {
        const result = await request(admin(), null, headers, {
            email: [signup.email, signup.email],
        });
        expect(result.statusCode).toBe(400);
        expect(require('@vercel/blob').list).not.toHaveBeenCalled();
    });

    it('returns legacy records and cursors, but never a misleading partial page', async () => {
        const { list, get } = require('@vercel/blob');
        const blob = { pathname: 'signups/legacy.json', uploadedAt: new Date() };
        list.mockResolvedValueOnce({
            blobs: [blob],
            hasMore: true,
            cursor: 'page2',
        }).mockResolvedValueOnce({
            blobs: [blob, { ...blob, pathname: 'signups/missing.json' }],
            hasMore: false,
        });
        get.mockImplementation(async pathname =>
            pathname === blob.pathname ? { stream: Response.json(signup).body } : null
        );
        const first = await request(admin(), null, headers);
        expect(first.data).toMatchObject({ signups: [signup], cursor: 'page2', hasMore: true });
        const second = await request(admin(), null, headers, { cursor: 'page2' });
        expect(second.statusCode).toBe(503);
        expect(second.data.signups).toBeUndefined();
    });
});
