const { put } = require('@vercel/blob');
const crypto = require('crypto');
const { encrypt } = require('./_lib/crypto');
const { createSecuredHandler, checkRateLimit } = require('./_lib/security');
const { signupReadiness } = require('./_lib/public-config');
const MAX_NAME_LENGTH = 120;
const MAX_EMAIL_LENGTH = 254;
const MAX_INTEREST_LENGTH = 1000;
const MAX_POLICY_VERSION_LENGTH = 32;
const MAX_HONEYPOT_LENGTH = 120;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_IP_MAX = 8;
const RATE_LIMIT_EMAIL_MAX = 4;

function hashIdentifier(value) {
    return crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
}

const validationSchema = {
    fullName: { required: true, type: 'string', maxLength: MAX_NAME_LENGTH },
    email: { required: true, type: 'string', maxLength: MAX_EMAIL_LENGTH },
    mainInterest: { required: true, type: 'string', maxLength: MAX_INTEREST_LENGTH },
    policyVersion: { required: true, type: 'string', maxLength: MAX_POLICY_VERSION_LENGTH },
    consentToContact: { required: true, type: 'boolean' },
    company: { required: false, type: 'string', maxLength: MAX_HONEYPOT_LENGTH },
};

const signupHandler = async (req, res, { clientIp, validatedBody }) => {
    // Honeypot check
    if (validatedBody.company) {
        return res.status(400).json({ error: 'Unable to process request' });
    }

    const email = validatedBody.email.toLowerCase();

    // Email format validation
    if (!EMAIL_REGEX.test(email)) {
        return res.status(400).json({ error: 'Valid email is required' });
    }

    if (!validatedBody.fullName || !validatedBody.mainInterest || !validatedBody.policyVersion) {
        return res
            .status(400)
            .json({ error: 'Name, interest and privacy policy version are required.' });
    }
    if (!validatedBody.consentToContact) {
        return res.status(400).json({ error: 'Consent is required' });
    }

    if (!signupReadiness().configured) return signupUnavailable(res);

    const safeId = hashIdentifier(email);
    const ipLimit = await checkRateLimit(
        `signup:ip:${clientIp}`,
        RATE_LIMIT_IP_MAX,
        RATE_LIMIT_WINDOW_MS
    );
    if (ipLimit.limited) {
        res.setHeader('Retry-After', Math.ceil(ipLimit.retryAfterMs / 1000));
        return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }

    const emailLimit = await checkRateLimit(
        `signup:email:${safeId}`,
        RATE_LIMIT_EMAIL_MAX,
        RATE_LIMIT_WINDOW_MS
    );
    if (emailLimit.limited) {
        res.setHeader('Retry-After', Math.ceil(emailLimit.retryAfterMs / 1000));
        return res
            .status(429)
            .json({ error: 'Too many requests for this email. Please try again later.' });
    }

    const timestamp = new Date().toISOString();
    const signupData = {
        email,
        fullName: validatedBody.fullName,
        mainInterest: validatedBody.mainInterest,
        consentToContact: validatedBody.consentToContact,
        policyVersion: validatedBody.policyVersion,
        consentTimestamp: timestamp,
        signupDate: timestamp,
    };

    try {
        const filename = `signups/${safeId}_${Date.now()}.json`;
        const dataToStore = {
            payload: encrypt(JSON.stringify(signupData), process.env.ENCRYPTION_KEY),
            version: 1,
            storedAt: timestamp,
        };

        await put(filename, JSON.stringify(dataToStore), {
            access: 'private',
            addRandomSuffix: true,
            contentType: 'application/json',
        });

        return res.status(200).json({
            message: 'Successfully registered for FUSE research updates',
        });
    } catch {
        console.error('[Signup] Unable to store encrypted signup.');
        return signupUnavailable(res);
    }
};

function signupUnavailable(res) {
    return res.status(503).json({
        error: 'Research updates signup is temporarily unavailable. Please try again later.',
        code: 'SERVICE_UNAVAILABLE',
    });
}

module.exports = createSecuredHandler(
    {
        requireAuth: false,
        allowedMethods: ['POST'],
        validationSchema,
        // Disable the generic rate limiter in createSecuredHandler, as we use
        // more specific IP and email-based rate limiting inside the handler.
        rateLimit: null,
    },
    signupHandler
);
