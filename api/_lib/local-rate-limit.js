// Per-instance sliding window for endpoints that cannot rely on Redis.
// Each caller owns its map. Eviction keeps memory bounded even during bursts.
function createLocalRateLimit(maxKeys = 2000) {
    const windows = new Map();
    return (key, limit, windowMs) => {
        const now = Date.now();
        const recent = (windows.get(key) || []).filter(time => time > now - windowMs);
        windows.delete(key);
        if (windows.size >= maxKeys) windows.delete(windows.keys().next().value);
        windows.set(key, recent);
        const limited = recent.length >= limit;
        if (!limited) recent.push(now);
        const reset = recent[0] + windowMs;
        return {
            limited,
            retryAfterMs: limited ? reset - now : 0,
            remaining: Math.max(0, limit - recent.length),
            resetAt: new Date(reset).toISOString(),
        };
    };
}

module.exports = { createLocalRateLimit };
