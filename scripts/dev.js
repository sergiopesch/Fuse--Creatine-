/** Local HTTP adapter for FUSE's static pages and CommonJS Vercel handlers. */
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../vercel.json');
const { pages, directories, files } = require('./public-files');

const built = process.argv.includes('--built');
const project = path.resolve(__dirname, '..');
const root = built ? path.join(project, config.outputDirectory) : project;
if (built) {
    if (!fs.existsSync(path.join(root, 'static'))) throw new Error('Run npm run build first');
} else {
    require('./graphics')();
}
const app = express();
const port = Number(process.env.PORT || 3000);
app.disable('x-powered-by');
app.enable('case sensitive routing');
const rules = config.headers.map(({ source, headers }) => ({
    match: new RegExp('^' + source + '$'),
    headers,
}));
app.use((req, res, next) => {
    for (const rule of rules) {
        if (rule.match.test(req.path)) {
            for (const { key, value } of rule.headers) res.set(key, value);
        }
    }
    if (!built) res.set('Cache-Control', 'no-store');
    next();
});

for (const { source, destination, permanent } of config.redirects) {
    app.get(source, (req, res) => res.redirect(permanent ? 308 : 307, destination));
}

// Only serve public resources. The project root also contains team and queue data.
for (const page of pages) {
    app.get(page === 'index' ? '/' : '/' + page, (req, res) => {
        res.sendFile(page + '.html', { root });
    });
}
for (const dir of built ? [...directories, 'static'] : directories) {
    app.use('/' + dir, express.static(path.join(root, dir), { index: false, redirect: false }));
}
for (const file of files) {
    app.get('/' + file, (req, res) => res.sendFile(file, { root }));
}

app.use('/api', express.json({ limit: '1mb' }), express.urlencoded({ extended: false }));
const handlers = new Map(
    fs
        .readdirSync(path.join(project, 'api'))
        .filter(file => /^[a-z0-9-]+\.js$/.test(file))
        .map(file => ['/api/' + file.slice(0, -3), path.join(project, 'api', file)])
);
const routes = new Map([...handlers.keys()].map(url => [url, url]));
for (const { source, destination } of config.rewrites) routes.set(source, destination);
for (const [source, destination] of routes) {
    const target = new URL(destination, 'http://localhost');
    const file = handlers.get(target.pathname);
    if (!file) throw new Error('Unknown handler for ' + source);
    app.all(source, (req, res) => {
        // Express 5 uses a getter. Vercel exposes a writable query with route overrides.
        const query = { ...req.query, ...Object.fromEntries(target.searchParams) };
        Object.defineProperty(req, 'query', { value: query, writable: true });
        return require(file)(req, res);
    });
}
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    console.error(req.method, req.path, err.name, err.code);
    res.status(err.status || 500).json({ success: false, error: 'Local request failed' });
});
app.listen(port, '127.0.0.1', err => {
    if (err) throw err;
    console.log('FUSE development server listening on port ' + port);
});
