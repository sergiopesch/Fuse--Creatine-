/**
 * FUSE Magic Link Authentication API
 * Simple email-based authentication for dashboard access.
 *
 * Flow:
 * 1. User clicks "Send Magic Link" → server emails a one-time link
 * 2. User clicks link → dashboard loads with token in URL
 * 3. Dashboard verifies token → gets session token → access granted
 *
 * @version 2.0.0
 */

const crypto = require('crypto');
const {
    ALLOWED_ORIGINS,
    createSecuredHandler,
    addAuditEntry,
    getHeaderValue,
    getRequestHost,
} = require('./_lib/security');
const { createHeaderFingerprint } = require('./_lib/biometric-utils');
const { createRedisClient } = require('./_lib/redis-client');

// ============================================================================
// CONFIGURATION
// ============================================================================

const CEO_EMAIL = process.env.CEO_EMAIL?.trim();
const SESSION_SECRET = process.env.ENCRYPTION_KEY || null;
const RESEND_API_KEY = process.env.RESEND_API_KEY || null;

const CONFIG = {
    TOKEN_EXPIRY_SECONDS: 900, // 15 minutes
    TOKEN_LENGTH: 48, // bytes (96 hex chars)
    REDIS_PREFIX: 'magic:token:',
    SESSION_DURATION: 30 * 60 * 1000, // 30 minutes
    RATE_LIMIT: { limit: 5, windowMs: 300000 },
};

// Initialize Redis (required for magic links to work)
const redis = createRedisClient();

if (!redis) {
    console.warn('[MagicLink] Redis not configured — magic links will not work without Redis.');
}

// ============================================================================
// TOKEN HELPERS
// ============================================================================

/**
 * Generate a cryptographically secure token
 */
function generateToken() {
    return crypto.randomBytes(CONFIG.TOKEN_LENGTH).toString('hex');
}

/**
 * Store token in Redis with automatic expiry
 */
async function storeToken(token) {
    if (!redis) return false;
    try {
        await redis.setex(
            `${CONFIG.REDIS_PREFIX}${token}`,
            CONFIG.TOKEN_EXPIRY_SECONDS,
            JSON.stringify({ createdAt: Date.now() })
        );
        return true;
    } catch {
        console.error('[MagicLink] Failed to store token.');
        return false;
    }
}

async function deleteToken(token) {
    if (!redis || !token) return;
    try {
        await redis.del(`${CONFIG.REDIS_PREFIX}${token}`);
    } catch {
        console.error('[MagicLink] Failed to delete token.');
    }
}

/**
 * Verify and consume a token (one-time use)
 * Returns true if valid, false otherwise
 */
async function consumeToken(token) {
    // Atomic read-and-delete prevents concurrent requests consuming the same link.
    return Boolean(await redis.getdel(`${CONFIG.REDIS_PREFIX}${token}`));
}

// ============================================================================
// SESSION TOKEN
// ============================================================================

/**
 * Generate a signed session token
 */
function generateSessionToken(req) {
    const payload = {
        issuedAt: Date.now(),
        expiresAt: Date.now() + CONFIG.SESSION_DURATION,
        nonce: crypto.randomBytes(16).toString('hex'),
        authMethod: 'magic-link',
        deviceFingerprint: createHeaderFingerprint(req),
    };

    const data = JSON.stringify(payload);
    const hmac = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');

    return Buffer.from(data).toString('base64url') + '.' + hmac;
}

// ============================================================================
// EMAIL
// ============================================================================

/**
 * Send magic link email via Resend
 */
async function sendEmail(magicLinkUrl) {
    try {
        const fromEmail = process.env.RESEND_FROM_EMAIL || 'FUSE <onboarding@resend.dev>';
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            signal: AbortSignal.timeout(8000),
            headers: {
                Authorization: `Bearer ${RESEND_API_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from: fromEmail,
                to: [CEO_EMAIL],
                subject: 'FUSE Dashboard — Your Magic Link',
                html: `
                    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 24px;">
                        <div style="text-align: center; margin-bottom: 32px;">
                            <h1 style="font-size: 28px; font-weight: 700; color: #000; letter-spacing: 0.1em; margin: 0;">FUSE</h1>
                            <p style="color: #666; font-size: 14px; margin-top: 4px;">Command Center Access</p>
                        </div>
                        <div style="background: #f9f9f9; border-radius: 16px; padding: 32px 24px; text-align: center;">
                            <p style="color: #333; font-size: 16px; margin: 0 0 24px;">Click below to access your dashboard.</p>
                            <a href="${magicLinkUrl}" style="display: inline-block; background: #ff3b30; color: #fff; text-decoration: none; padding: 14px 40px; border-radius: 980px; font-weight: 600; font-size: 15px;">Access Dashboard</a>
                            <p style="color: #999; font-size: 12px; margin: 24px 0 0;">Expires in 15 minutes. One-time use.</p>
                        </div>
                        <p style="color: #999; font-size: 11px; text-align: center; margin-top: 24px;">If you didn't request this, ignore this email.</p>
                    </div>
                `,
            }),
        });

        if (!response.ok) {
            console.error('[MagicLink] Email provider returned status', response.status);
        }
        return { sent: response.ok };
    } catch {
        console.error('[MagicLink] Email request failed.');
        return { sent: false };
    }
}

// ============================================================================
// URL HELPER
// ============================================================================

function normalizeConfiguredOrigin(value) {
    if (!value) return null;
    try {
        const url = new URL(value.startsWith('http') ? value : `https://${value}`);
        if (
            url.protocol === 'https:' ||
            (process.env.NODE_ENV !== 'production' &&
                url.protocol === 'http:' &&
                ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
        ) {
            return url.origin;
        }
        return null;
    } catch {
        return null;
    }
}

function resolveOrigin(req) {
    const configuredOrigin = normalizeConfiguredOrigin(
        process.env.FUSE_PUBLIC_URL ||
            process.env.PUBLIC_APP_URL ||
            process.env.SITE_URL ||
            process.env.VERCEL_URL
    );
    if (configuredOrigin) return configuredOrigin;

    // Only explicitly trusted destinations may receive a sign-in token.
    const proto = (getHeaderValue(req.headers['x-forwarded-proto']) || 'https')
        .split(',')[0]
        .trim();
    const origin = normalizeConfiguredOrigin(
        req.headers.origin || `${proto}://${getRequestHost(req)}`
    );
    if (
        origin &&
        (ALLOWED_ORIGINS.includes(origin) ||
            (process.env.NODE_ENV !== 'production' && origin === 'http://127.0.0.1:3000'))
    ) {
        return origin;
    }
    throw new Error('Unable to resolve a trusted magic link origin');
}

// ============================================================================
// HANDLER
// ============================================================================

const magicLinkHandler = async (req, res, { clientIp, validatedBody }) => {
    const body = validatedBody && typeof validatedBody === 'object' ? validatedBody : {};
    const { action } = body;

    if (!action || !['send', 'verify'].includes(action)) {
        return res
            .status(400)
            .json({ success: false, error: 'Invalid action. Use "send" or "verify".' });
    }

    if (
        !redis ||
        (SESSION_SECRET?.trim().length || 0) < 32 ||
        (action === 'send' && (!RESEND_API_KEY?.trim() || !CEO_EMAIL))
    ) {
        return res
            .status(503)
            .json({ success: false, error: 'Magic links are temporarily unavailable.' });
    }

    if (action === 'send') {
        const token = generateToken();
        const stored = await storeToken(token);
        if (!stored) {
            return res.status(500).json({ success: false, error: 'Failed to create magic link.' });
        }

        // Build the return URL
        const page = 'dashboard';
        let origin;
        try {
            origin = resolveOrigin(req).replace(/\/$/, '');
        } catch (error) {
            await deleteToken(token);
            console.error('[MagicLink] Origin resolution failed:', error.message);
            return res.status(400).json({
                success: false,
                error: 'Unable to create magic link for this request origin.',
            });
        }
        const magicLinkUrl = `${origin}/${page}?magic_token=${encodeURIComponent(token)}`;

        const emailResult = await sendEmail(magicLinkUrl);

        addAuditEntry({
            action: 'MAGIC_LINK_SENT',
            ip: clientIp,
            success: emailResult.sent,
            endpoint: '/api/magic-link',
        });

        if (!emailResult.sent) {
            await deleteToken(token);
            addAuditEntry({
                action: 'MAGIC_LINK_DELIVERY_FAILED',
                ip: clientIp,
                success: false,
                endpoint: '/api/magic-link',
            });
            return res.status(503).json({
                success: false,
                error: 'Magic link email is temporarily unavailable. Please try again later.',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Magic link sent! Check your email inbox.',
            expiresIn: CONFIG.TOKEN_EXPIRY_SECONDS,
        });
    }

    // ── VERIFY ──────────────────────────────────────────────────────────
    if (action === 'verify') {
        const token = typeof body.token === 'string' ? body.token.trim() : '';

        if (token.length !== CONFIG.TOKEN_LENGTH * 2 || !/^[0-9a-f]+$/.test(token)) {
            return res.status(400).json({ success: false, error: 'Invalid token.' });
        }

        let valid;
        try {
            valid = await consumeToken(token);
        } catch {
            return res
                .status(503)
                .json({ success: false, error: 'Verification temporarily unavailable.' });
        }

        if (!valid) {
            addAuditEntry({
                action: 'MAGIC_LINK_INVALID',
                ip: clientIp,
                success: false,
                endpoint: '/api/magic-link',
            });
            return res.status(401).json({
                success: false,
                error: 'Invalid or expired magic link. Please request a new one.',
            });
        }

        // Token is valid — generate session
        const sessionToken = generateSessionToken(req);

        addAuditEntry({
            action: 'MAGIC_LINK_VERIFIED',
            ip: clientIp,
            success: true,
            endpoint: '/api/magic-link',
            authMethod: 'magic-link',
        });

        return res.status(200).json({
            success: true,
            verified: true,
            message: 'Magic link verified. Welcome!',
            sessionToken,
            expiresIn: Math.floor(CONFIG.SESSION_DURATION / 1000),
        });
    }

    return res.status(400).json({ success: false, error: 'Invalid action.' });
};

// ============================================================================
// EXPORT
// ============================================================================

module.exports = createSecuredHandler(
    {
        requireAuth: false,
        allowedMethods: ['POST', 'OPTIONS'],
        validationSchema: {
            action: { required: true, type: 'string', enum: ['send', 'verify'] },
            page: { type: 'string' },
            token: { type: 'string' },
        },
        rateLimit: {
            limit: CONFIG.RATE_LIMIT.limit,
            windowMs: CONFIG.RATE_LIMIT.windowMs,
            keyPrefix: 'magic-link',
        },
    },
    magicLinkHandler
);
