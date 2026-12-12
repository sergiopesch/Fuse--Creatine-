// Read at request time so the public readiness report and both handlers agree.
function resolveChatConfig() {
    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    const provider =
        process.env.FUSE_CHAT_PROVIDER?.trim().toLowerCase() ||
        (openaiKey ? 'openai' : 'anthropic');
    const model =
        process.env.FUSE_CHAT_MODEL?.trim() ||
        (provider === 'openai' ? 'gpt-5-mini' : 'claude-3-5-haiku-latest');
    const apiKey = provider === 'openai' ? openaiKey : process.env.ANTHROPIC_API_KEY?.trim();
    const configured = isChatKeyValid(provider, apiKey);
    return { provider, model, apiKey, configured };
}

function isChatKeyValid(provider, key) {
    if (!key || /\s/.test(key)) return false;
    if (provider === 'openai')
        return key.length > 3 && key.startsWith('sk-') && !key.startsWith('sk-ant-');
    if (provider === 'anthropic') return key.length > 7 && key.startsWith('sk-ant-');
    return false;
}

function signupReadiness() {
    const storage = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
    const encryption = (process.env.ENCRYPTION_KEY?.trim().length || 0) >= 32;
    return { storage, encryption, configured: storage && encryption };
}

module.exports = { resolveChatConfig, isChatKeyValid, signupReadiness };
