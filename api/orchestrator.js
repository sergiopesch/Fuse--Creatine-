module.exports = (req, res) => {
    const route = req.query?.__fuseRoute;

    // Load only the requested handler. The public lab needs no agent loop.
    if (route === 'stream') return require('../lib/vercel/orchestrate-stream')(req, res);
    if (route === 'chat') return require('../lib/vercel/orchestrator-chat')(req, res);
    if (route === 'research-lab') return require('../lib/vercel/research-lab')(req, res);

    return res.status(404).json({ success: false, error: 'Unknown orchestrator endpoint' });
};
