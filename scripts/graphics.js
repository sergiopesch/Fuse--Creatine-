const esbuild = require('esbuild');
const path = require('node:path');
const fs = require('node:fs');

// Browser-native ESM entries share one local, tree-shaken Three.js runtime.
const root = path.resolve(__dirname, '..');
const outdir = path.join(root, 'js', 'generated');

function buildGraphics() {
    const { outputFiles } = esbuild.buildSync({
        absWorkingDir: root,
        entryPoints: ['graphics/studio.js', 'graphics/lab.js'],
        target: 'es2022',
        format: 'esm',
        bundle: true,
        splitting: true,
        chunkNames: 'shared-[hash]',
        minify: true,
        legalComments: 'linked',
        outdir,
        write: false,
    });
    fs.mkdirSync(outdir, { recursive: true });
    for (const file of outputFiles) fs.writeFileSync(file.path, file.contents);
    const current = new Set(outputFiles.map(file => path.basename(file.path)));
    for (const previous of fs.readdirSync(outdir)) {
        if (!current.has(previous) && /^shared-[\w-]+\.js(?:\.LEGAL\.txt)?$/.test(previous)) {
            fs.unlinkSync(path.join(outdir, previous));
        }
    }
}

if (require.main === module) buildGraphics();
module.exports = buildGraphics;
