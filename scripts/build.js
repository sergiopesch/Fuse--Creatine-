// Build static output only. Vercel bundles api/ handlers independently.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { pages, directories, files } = require('./public-files');

require('./graphics')();
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist', 'site');
const entries = [...pages.map(page => page + '.html'), ...directories, ...files];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const entry of entries) {
    fs.cpSync(path.join(root, entry), path.join(output, entry), {
        recursive: true,
        filter(source) {
            if (fs.lstatSync(source).isSymbolicLink()) {
                throw new Error('Unexpected symbolic link in public assets: ' + source);
            }
            return !path.basename(source).startsWith('.');
        },
    });
}

// Keep readable sources and local development intact. Compress the public
// journey and lab controllers without rebundling the deferred GPU modules.
const publicCode = [
    'fonts.css',
    'style.css',
    'chat.css',
    'consent.css',
    'studio.css',
    'lab-shell.css',
    'research-lab.css',
    'pilot.css',
    'pilot-book.css',
    'main.js',
    'analytics.js',
    'consent-manager.js',
    'sound.js',
    'chat.js',
    'lab-entry.js',
    'research-lab.js',
    'studio-loader.js',
    'wheel.js',
    'espresso.js',
    'micro.js',
    'pacing.js',
];
for (const name of publicCode) {
    const loader = path.extname(name).slice(1);
    const file = path.join(output, loader, name);
    const { code } = esbuild.transformSync(fs.readFileSync(file, 'utf8'), {
        loader,
        minify: true,
        target: 'es2022',
        legalComments: 'inline',
    });
    fs.writeFileSync(file, code);
}
// The two pages share type, models and imagery. A versioned tree keeps
// relative module imports and glTF portrait URLs intact. Leave unversioned
// files available to other pages with their existing cache policy.
const generated = fs.readdirSync(path.join(output, 'js/generated'));
const code = [
    ...publicCode.map(name => path.extname(name).slice(1) + '/' + name),
    ...generated.map(name => 'js/generated/' + name),
];
const assets = fs
    .readdirSync(path.join(output, 'assets'), { recursive: true })
    .filter(name =>
        /^(?:story|science|lab|models|fonts)\/|^favicon\.svg$|^apple-touch-icon\.png$/.test(name)
    )
    .filter(name => fs.statSync(path.join(output, 'assets', name)).isFile())
    .map(name => 'assets/' + name);

function version(paths) {
    const hash = createHash('sha256');
    for (const file of paths.sort()) {
        hash.update(file);
        hash.update(fs.readFileSync(path.join(output, file)));
    }
    return '/static/' + hash.digest('hex').slice(0, 20) + '/';
}
function publish(file, prefix, contents) {
    const dest = path.join(output, prefix, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (contents === undefined) fs.copyFileSync(path.join(output, file), dest);
    else fs.writeFileSync(dest, contents);
}
const mediaRoot = version(assets);
for (const file of assets) publish(file, mediaRoot);
// Changes to a controller need not invalidate the models or the photos.
const codeRoot = version([...assets, ...code]);
function rewrite(file) {
    return fs
        .readFileSync(path.join(output, file), 'utf8')
        .replace(/(["'(\s])(?:\.\.\/|\/)?assets\//g, '$1' + mediaRoot + 'assets/')
        .replace(/(["'(])\/?(css|js)\//g, '$1' + codeRoot + '$2/');
}
for (const file of code) publish(file, codeRoot, rewrite(file));
for (const page of ['index.html', 'research-lab.html']) {
    fs.writeFileSync(path.join(output, page), rewrite(page));
}
console.log('Built ' + pages.length + ' pages and public assets in dist/site');
