// Build static output only. Vercel bundles api/ handlers independently.
const fs = require('node:fs');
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
for (const name of [
    'fonts.css',
    'style.css',
    'chat.css',
    'consent.css',
    'studio.css',
    'research-lab.css',
    'main.js',
    'analytics.js',
    'consent-manager.js',
    'sound.js',
    'chat.js',
    'research-lab.js',
    'studio-loader.js',
    'espresso.js',
    'micro.js',
]) {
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
console.log('Built ' + pages.length + ' pages and public assets in dist/site');
