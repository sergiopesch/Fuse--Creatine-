const { get, list } = require('@vercel/blob');
const crypto = require('crypto');
const { decrypt } = require('../../api/_lib/crypto');
const { authenticateAdminRequest } = require('../../api/_lib/admin-auth');

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const READ_BATCH_SIZE = 8;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeString(value) {
    if (typeof value !== 'string') return '';
    return value.trim();
}

function normalizeEmail(value) {
    return normalizeString(value).toLowerCase();
}

function isValidEmail(email) {
    return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && EMAIL_REGEX.test(email);
}

function hashEmail(email) {
    return crypto.createHash('sha256').update(email).digest('hex').slice(0, 16);
}

async function fetchSignup(blob) {
    // Private blobs require an authenticated SDK read, even when list() returns a URL.
    const result = await get(blob.pathname, { access: 'private', useCache: false });
    if (!result?.stream) throw new Error('Signup record unavailable');

    const record = await new Response(result.stream).json();
    // Preserve legacy private records, but never treat an unknown envelope as a signup.
    let data = record;
    if (record?.payload !== undefined) {
        if (record.version !== 1) throw new Error('Unknown signup format');
        data = JSON.parse(decrypt(record.payload, process.env.ENCRYPTION_KEY));
    }
    if (!isValidEmail(normalizeEmail(data?.email))) throw new Error('Invalid signup record');

    return {
        id: blob.pathname,
        fullName: data.fullName || '',
        email: data.email || '',
        mainInterest: data.mainInterest || '',
        consentToContact: data.consentToContact === true,
        consentTimestamp: data.consentTimestamp || '',
        policyVersion: data.policyVersion || '',
        signupDate: data.signupDate || blob.uploadedAt.toISOString(),
        storedAt: blob.uploadedAt.toISOString(),
    };
}

module.exports = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const auth = authenticateAdminRequest(req);
    if (!auth.authenticated) {
        return res.status(auth.error.includes('configured') ? 500 : 401).json({
            error: auth.error || 'Unauthorized',
        });
    }

    const limitParam = parseInt(req.query && req.query.limit ? req.query.limit : '', 10);
    const limit = Number.isFinite(limitParam)
        ? Math.min(Math.max(limitParam, 1), MAX_LIMIT)
        : DEFAULT_LIMIT;
    const cursor = req.query && req.query.cursor ? String(req.query.cursor) : undefined;
    const emailFilter = normalizeEmail(req.query?.email);

    if (req.query?.email !== undefined && !isValidEmail(emailFilter)) {
        return res.status(400).json({ error: 'Valid email filter is required' });
    }

    try {
        const {
            blobs,
            cursor: nextCursor,
            hasMore,
        } = await list({
            prefix: emailFilter ? `signups/${hashEmail(emailFilter)}_` : 'signups/',
            limit,
            cursor,
        });

        // A partial page would silently undercount the analytics and corrupt exports.
        const signups = [];
        for (let i = 0; i < blobs.length; i += READ_BATCH_SIZE) {
            const batch = await Promise.all(blobs.slice(i, i + READ_BATCH_SIZE).map(fetchSignup));
            for (const signup of batch) {
                if (!emailFilter || normalizeEmail(signup.email) === emailFilter)
                    signups.push(signup);
            }
        }
        signups.sort((a, b) => new Date(b.signupDate) - new Date(a.signupDate));

        return res.status(200).json({
            signups,
            cursor: nextCursor || null,
            hasMore: Boolean(hasMore),
        });
    } catch {
        console.error('[Admin] Could not read the complete signup page.');
        return res.status(503).json({ error: 'Unable to load signups' });
    }
};
