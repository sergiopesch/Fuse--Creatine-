const {
    checkRateLimit,
    setSecurityHeaders,
    getCorsOrigin,
    getClientIp,
    getRequestHost,
} = require('../../api/_lib/security');

const { simulateVisitorStep } = require('../../api/_lib/research-lab-state');

const CONFIG = {
    READ_LIMIT: 120,
    WRITE_LIMIT: 40,
    WINDOW_MS: 60 * 1000,
};

// The public simulation follows the same deterministic two-week run for everyone.
// Only cache the generated steps. Visitor progress belongs to their own browser,
// so another serverless instance can resume it without a database or identifier.
const LAST_TICK = 14 * 3;
const IDLE_MS = 30 * 60 * 1000;
const timeline = [];

function visitorState(req, res, action) {
    const now = Date.now();
    const cookie = /(?:^|;\s*)fuse_lab=(\d{1,2})\.(\d{13})(?:;|$)/.exec(req.headers.cookie || '');
    const age = cookie ? now - Number(cookie[2]) : Infinity;
    const previous = cookie ? Number(cookie[1]) : 0;
    const valid = age >= 0 && age < IDLE_MS && previous <= LAST_TICK;
    let tick = valid && action !== 'reset' ? previous : 0;
    if (action === 'tick') tick = Math.min(tick + 1, LAST_TICK);

    // A modified cookie can only select one of the public steps.
    while (timeline.length <= tick) timeline.push(simulateVisitorStep(timeline.at(-1)));
    const secure =
        process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader(
        'Set-Cookie',
        `fuse_lab=${tick}.${now}; Path=/api/research-lab; HttpOnly; SameSite=Strict` +
            (secure ? '; Secure' : '')
    );
    return timeline[tick];
}

// Send only what the public view consumes. Never include admin controls or scheduled reports.
function publicView(state) {
    const { currentExperiment, formulationBoard, discoveryReplay } = state;
    const { status, leadingRoute, scorecard, gates, nextPhysicalTest } = formulationBoard;
    const { title, stationId, hypothesisId, leadAgentId, progress, evidenceLevel } =
        currentExperiment;
    return {
        labClock: state.labClock,
        complete: state.labClock === LAST_TICK,
        labDay: state.labDay,
        mission: state.mission,
        guardrail: state.guardrail,
        stations: state.stations,
        agents: state.agents,
        hypotheses: state.hypotheses,
        currentExperiment: {
            title,
            stationId,
            hypothesisId,
            leadAgentId,
            progress,
            evidenceLevel,
            batchId: currentExperiment.batchResult.batchId,
        },
        batchResults: state.batchResults.slice(0, 6).map(({ batchId, metrics }) => ({
            batchId,
            seconds: metrics.dissolutionSeconds,
            grit: metrics.gritScore,
            taste: metrics.tasteCleanliness,
        })),
        conversations: state.conversations.slice(0, 5).map((conversation, index) => ({
            ...conversation,
            createdTick: state.labClock - index,
        })),
        disputes: state.disputes.slice(0, 1).map(({ title }) => ({ title })),
        memories: state.memories
            .slice(0, 8)
            .map(({ agentId, type, createdTick, evidenceLevel, importance, summary }) => ({
                agentId,
                type,
                createdTick,
                evidenceLevel,
                importance,
                summary,
            })),
        experimentQueue: state.experimentQueue,
        formulationBoard: { status, leadingRoute, scorecard, gates, nextPhysicalTest },
        discoveryReplay: {
            title,
            subtitle: 'Follow the simulated sample through the lab.',
            evidenceLevel: 'Simulation',
            beats: discoveryReplay.beats,
            activeBeatIndex: discoveryReplay.activeBeatIndex,
        },
    };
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
        if (!availableActions.includes(action)) {
            return res.status(400).json({
                success: false,
                error: 'Unknown action',
                code: 'INVALID_ACTION',
                availableActions,
            });
        }

        return res.status(200).json({
            success: true,
            data: publicView(visitorState(req, res, action)),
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
