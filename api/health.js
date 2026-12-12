const { getCorsOrigin, getRequestHost, setSecurityHeaders } = require('./_lib/security');
const { resolveChatConfig, isChatKeyValid, signupReadiness } = require('./_lib/public-config');

function keyStatus(provider, value) {
    return {
        exists: value !== undefined,
        hasTrimmedValue: Boolean(value?.trim()),
        validFormat: isChatKeyValid(provider, value?.trim()),
    };
}

// This is a local configuration check. It never sends probes to paid services.
module.exports = async (req, res) => {
    const origin = getCorsOrigin(req.headers.origin, getRequestHost(req));
    setSecurityHeaders(res, origin, 'GET, OPTIONS');
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
    }

    const { provider, model, configured } = resolveChatConfig();
    const signup = signupReadiness();
    const issues = [];
    if (!configured) issues.push('Chat provider configuration is missing or invalid.');
    if (!signup.storage) issues.push('Private signup storage is not configured.');
    if (!signup.encryption) issues.push('Signup encryption is missing or invalid.');

    return res.status(200).json({
        status: issues.length ? 'degraded' : 'ok',
        ...(issues.length && { issues }),
        timestamp: new Date().toISOString(),
        environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
        service: { name: 'FUSE Chat Agent', version: '1.0.0', provider, model },
        chat: { configured },
        signup: { configured: signup.configured },
        apiKeys: {
            activeProviderConfigured: configured,
            anthropic: keyStatus('anthropic', process.env.ANTHROPIC_API_KEY),
            openai: keyStatus('openai', process.env.OPENAI_API_KEY),
        },
        blobStorage: { configured: signup.storage },
        encryption: { configured: signup.encryption },
        runtime: { nodeVersion: process.version, platform: process.platform },
    });
};
