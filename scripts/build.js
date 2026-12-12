// Build static output only. Vercel bundles api/ handlers independently.
const fs = require('node:fs');
const path = require('node:path');
const { pages, directories, files } = require('./public-files');

require('./graphics')();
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
console.log('Built ' + pages.length + ' pages and public assets in dist/site');
