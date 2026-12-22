const esbuild = require('esbuild');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { gzipSync } = require('node:zlib');

// The room renderers share one tree-shaken Three.js runtime.
const root = path.resolve(__dirname, '..');
const outdir = path.join(root, 'js', 'generated');

// Leave positions and morphs at 14 bits. The 1648 px face atlases
// retain sub-texel UV accuracy (at most 0.81 px per axis). Seven-bit normals and tints leave room for
// the sleeve inlays, station embroidery and rounded visor.
const teamFlags = ['-cz', '-vt', '10', '-vn', '7', '-vc', '7'];

// Preserve the joints that the lab animates and the named tablet materials.
// The tablet shader reads position directly, so it needs floating-point positions.
function packModels() {
    const cli = path.join(path.dirname(require.resolve('gltfpack')), 'cli.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuse-models-'));
    const packed = path.join(dir, 'packed.glb');
    try {
        for (const [name, flags] of [
            // Three.js supports KHR_meshopt_compression and its colour filter.
            // The standalone tablet loader reads EXT_meshopt_compression only.
            ['lab/team', teamFlags],
            ['models/fuse', ['-cc', '-vpf']],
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
    const options = {
        absWorkingDir: root,
        // The JS decoder works with the strict script policy on the homepage.
        alias: {
            'meshopt-js': path.join(
                path.dirname(require.resolve('meshoptimizer/decoder')),
                'meshopt_decoder_reference.js'
            ),
        },
        target: 'es2022',
        format: 'esm',
        bundle: true,
        minify: true,
        legalComments: 'linked',
        outdir,
        write: false,
    };
    const { outputFiles, metafile } = esbuild.buildSync({
        ...options,
        entryPoints: ['graphics/lab.js', 'graphics/pilot-floor.js'],
        splitting: true,
        metafile: true,
        chunkNames: 'shared-[hash]',
    });
    // Name every file behind the walkable room, so that the page can request
    // them together. The shared runtime's name changes with its contents.
    const floor = 'js/generated/pilot-floor.js';
    const floorCode = [
        floor,
        ...metafile.outputs[floor].imports
            .filter(({ kind }) => kind === 'import-statement')
            .map(({ path: file }) => file),
    ].map(file => '/' + file);
    // Keep the 2D bench in the standalone build too. Otherwise esbuild can
    // make it request the 3D bundle's interop helpers before the first draw.
    const standalone = esbuild.buildSync({
        ...options,
        entryPoints: [
            'graphics/bench.js',
            'graphics/studio.js',
            'graphics/pilot.js',
            'graphics/pilot-replay.js',
        ],
        define: { FLOOR_CODE: JSON.stringify(floorCode) },
        external: ['/js/generated/pilot-floor.js', '/js/generated/pilot-replay.js'],
    });
    outputFiles.push(...standalone.outputFiles);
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
module.exports.teamFlags = teamFlags;
