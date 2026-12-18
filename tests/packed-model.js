const { execFileSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { gzipSync } = require('node:zlib');

module.exports = function packedModel(path, ...flags) {
    // CI tests the built asset. A fresh checkout can run Jest before the build.
    if (existsSync(path + '.bin')) return readFileSync(path + '.bin');
    const dir = mkdtempSync(join(tmpdir(), 'fuse-test-'));
    const output = join(dir, 'model.glb');
    try {
        execFileSync(process.execPath, [
            join(dirname(require.resolve('gltfpack')), 'cli.js'),
            '-i',
            path + '.glb',
            '-o',
            output,
            '-kn',
            '-km',
            '-tr',
            ...(path === 'assets/lab/team' ? require('../scripts/graphics').teamFlags : ['-cc']),
            ...flags,
        ]);
        return gzipSync(readFileSync(output));
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
};
