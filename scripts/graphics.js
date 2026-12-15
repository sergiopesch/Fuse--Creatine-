const esbuild = require('esbuild');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { gzipSync } = require('node:zlib');

// Browser-native ESM entries share one local, tree-shaken Three.js runtime.
const root = path.resolve(__dirname, '..');
const outdir = path.join(root, 'js', 'generated');

// Preserve the joints that the lab animates and the named tablet materials.
// The tablet shader reads position directly, so it needs floating-point positions.
function packModels() {
    const cli = path.join(path.dirname(require.resolve('gltfpack')), 'cli.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuse-models-'));
    const packed = path.join(dir, 'packed.glb');
    try {
        for (const [name, flags] of [
            ['lab/team', []],
            ['models/fuse', ['-vpf']],
        ]) {
            const source = path.join(root, 'assets', name);
            execFileSync(process.execPath, [
                cli,
                '-i',
                source + '.glb',
                '-o',
                packed,
                '-kn',
                '-km',
                '-tr',
                '-cc',
                ...flags,
            ]);
            const binary = gzipSync(fs.readFileSync(packed), { level: 9 });
            fs.writeFileSync(source + '.bin', binary);
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function buildGraphics() {
    packModels();
    const { outputFiles } = esbuild.buildSync({
        absWorkingDir: root,
        // The small JS implementation avoids both WASM startup and a weaker
        // script policy. Only these two locally built models need decoding.
        alias: {
            'meshopt-js': path.join(
                path.dirname(require.resolve('meshoptimizer/decoder')),
                'meshopt_decoder_reference.js'
            ),
        },
        entryPoints: [
            'graphics/studio.js',
            'graphics/lab.js',
            'graphics/bench.js',
            'graphics/pilot-floor.js',
        ],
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
    // Keep the lightweight visitor controls independent of WebGL and
    // of the optional archived bench renderer.
    {
        const pilot = esbuild.buildSync({
            absWorkingDir: root,
            entryPoints: ['graphics/pilot.js'],
            external: ['/js/generated/pilot-floor.js'],
            target: 'es2022',
            format: 'esm',
            bundle: true,
            minify: true,
            outdir,
            write: false,
        });
        outputFiles.push(...pilot.outputFiles);
    }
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
