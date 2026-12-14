const {
    checkRateLimit,
    setSecurityHeaders,
    getCorsOrigin,
    getClientIp,
    getRequestHost,
} = require('../../api/_lib/security');

const { visitorSnapshot } = require('../../api/_lib/research-lab-state');
const { LAST_TICK } = require('../../api/_lib/visitor-research-lab');

const CONFIG = {
    READ_LIMIT: 120,
    WRITE_LIMIT: 40,
    WINDOW_MS: 60 * 1000,
};

// The public simulation follows the same six scripted trials for everyone.
// Only cache the generated steps. Visitor progress belongs to their own browser,
// so another serverless instance can resume it without a database or identifier.
const IDLE_MS = 30 * 60 * 1000;
const timeline = [];
const benchTimeline = [];

function visitorState(req, res, action) {
    const now = Date.now();
    const cookie = /(?:^|;\s*)fuse_lab=(\d{1,2})\.(\d{13})(?:;|$)/.exec(req.headers.cookie || '');
    const age = cookie ? now - Number(cookie[2]) : Infinity;
    const previous = cookie ? Number(cookie[1]) : 0;
    const valid = age >= 0 && age < IDLE_MS && previous <= LAST_TICK;
    let tick = valid && action !== 'reset' ? previous : 0;
    if (action === 'tick') tick = Math.min(tick + 1, LAST_TICK);
    if (action === 'seek') tick = req.body.tick;

    // A script step can be read directly, even on a fresh server. Keep the
    // compact response separate so opening the notebook never loses fields.
    const bench = req.query?.view === 'bench';
    const cache = bench ? benchTimeline : timeline;
    cache[tick] ??= visitorSnapshot(tick, bench);
    const secure =
        process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader(
        'Set-Cookie',
        `fuse_lab=${tick}.${now}; Path=/api/research-lab; HttpOnly; SameSite=Strict` +
            (secure ? '; Secure' : '')
    );
    return cache[tick];
}

function getAction(req) {
    if (typeof req.query?.action === 'string') return req.query.action;
    if (req.body && typeof req.body.action === 'string') return req.body.action;
    return req.method === 'GET' ? 'state' : 'tick';
}

module.exports = async (req, res) => {
    const clientIp = getClientIp(req);
    const origin = getCorsOrigin(req.headers.origin, getRequestHost(req));
    setSecurityHeaders(res, origin, 'GET, POST, OPTIONS');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.headers.origin && !origin) {
        return res.status(403).json({
            success: false,
            error: 'Origin not allowed',
            code: 'CORS_ERROR',
        });
    }

    if (!['GET', 'POST'].includes(req.method)) {
        return res.status(405).json({
            success: false,
            error: 'Method not allowed',
            code: 'METHOD_NOT_ALLOWED',
        });
    }

    const limit = req.method === 'GET' ? CONFIG.READ_LIMIT : CONFIG.WRITE_LIMIT;
    const rateLimit = await checkRateLimit(
        `research-world:${req.method}:${clientIp}`,
        limit,
        CONFIG.WINDOW_MS
    );

    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', rateLimit.remaining);

    if (rateLimit.limited) {
        res.setHeader('Retry-After', Math.ceil(rateLimit.retryAfterMs / 1000));
        return res.status(429).json({
            success: false,
            error: 'Too many research world requests',
            code: 'RATE_LIMITED',
            retryAfter: Math.ceil(rateLimit.retryAfterMs / 1000),
        });
    }

    try {
        const action = getAction(req);

        const availableActions = req.method === 'GET' ? ['state'] : ['tick', 'reset'];
        if (req.method === 'POST' && req.query?.view === 'bench') availableActions.push('seek');
        if (
            !availableActions.includes(action) ||
            (action === 'seek' && req.body?.action !== 'seek')
        ) {
            return res.status(400).json({
                success: false,
                error: 'Unknown action',
                code: 'INVALID_ACTION',
                availableActions,
            });
        }
        if (action === 'seek') {
            const { tick } = req.body;
            if (!Number.isInteger(tick) || tick < 0 || tick > LAST_TICK) {
                return res.status(400).json({
                    success: false,
                    error: `Select a whole step from 0 to ${LAST_TICK}.`,
                    code: 'INVALID_TICK',
                });
            }
        }

        return res.status(200).json({
            success: true,
            data: visitorState(req, res, action),
        });
    } catch (error) {
        console.error('[ResearchWorld] API error:', error);
        return res.status(500).json({
            success: false,
            error: 'Research lab world failed',
            code: 'INTERNAL_ERROR',
        });
    }
};
