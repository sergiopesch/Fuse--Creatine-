const { execFileSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { gzipSync, gunzipSync } = require('node:zlib');
const { buildSync } = require('esbuild');

const original = readFileSync('assets/models/fuse.glb');
function packedModel() {
    // CI tests the built asset. A fresh checkout can run Jest before the build.
    if (existsSync('assets/models/fuse.bin')) return readFileSync('assets/models/fuse.bin');
    const dir = mkdtempSync(join(tmpdir(), 'fuse-test-'));
    const output = join(dir, 'model.glb');
    try {
        execFileSync(process.execPath, [
            join(dirname(require.resolve('gltfpack')), 'cli.js'),
            '-i',
            'assets/models/fuse.glb',
            '-o',
            output,
            '-kn',
            '-km',
            '-tr',
            '-cc',
            '-vpf',
        ]);
        return gzipSync(readFileSync(output));
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

const code = buildSync({
    stdin: {
        contents: `export { loadStudioModel } from './graphics/studio-model.js';
            export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
            export { MeshoptDecoder } from 'meshopt-js';`,
        resolveDir: process.cwd(),
    },
    alias: {
        'meshopt-js': join(
            dirname(require.resolve('meshoptimizer/decoder')),
            'meshopt_decoder_reference.js'
        ),
    },
    bundle: true,
    format: 'iife',
    globalName: 'model',
    write: false,
}).outputFiles[0].text;

function runtime(fetch, decompress = true) {
    return runInNewContext(code + ';model', {
        fetch,
        Response,
        ArrayBuffer,
        TextDecoder,
        AbortController,
        DecompressionStream: decompress ? DecompressionStream : undefined,
    });
}

test.each(['bin', 'glb'])(
    'the .%s product matches the Three.js geometry and placement',
    async ext => {
        const packed = ext === 'bin';
        const source = packed ? packedModel() : original;
        const fetch = jest.fn(() => new Response(source));
        const { loadStudioModel, GLTFLoader, MeshoptDecoder } = runtime(fetch, packed);
        const parts = await loadStudioModel();
        expect(fetch.mock.calls).toEqual([['/assets/models/fuse.' + ext]]);
        expect(parts.map(p => p.name)).toEqual(['Powder', 'Recess', 'Vermilion']);

        const data = new Uint8Array(packed ? gunzipSync(source) : source).buffer;
        const { scene } = await new GLTFLoader()
            .setMeshoptDecoder(MeshoptDecoder)
            .parseAsync(data, '');
        scene.updateMatrixWorld();
        scene.traverse(mesh => {
            if (!mesh.isMesh) return;
            const part = parts.find(p => p.name === mesh.material.name);
            expect(part.origin).toEqual(mesh.matrixWorld.elements.slice(12, 15));
            const { attributes, index } = mesh.geometry;
            for (const [values, attr] of [
                [part.positions, attributes.position],
                [part.normals, attributes.normal],
                [part.indices, index],
            ]) {
                const width = attr.itemSize;
                expect(values.length).toBe(attr.count * width);
                expect(
                    values.every(
                        (v, i) =>
                            v === Math.fround(attr.getComponent(Math.floor(i / width), i % width))
                    )
                ).toBe(true);
            }
        });
    }
);

test('a broken packed model falls back once and a broken original rejects', async () => {
    const fetch = jest
        .fn()
        .mockReturnValueOnce(new Response(gzipSync(original.subarray(0, 100))))
        .mockReturnValueOnce(new Response(original));
    await expect(runtime(fetch).loadStudioModel()).resolves.toHaveLength(3);
    expect(fetch.mock.calls).toEqual([['/assets/models/fuse.bin'], ['/assets/models/fuse.glb']]);
    const truncated = () => new Response(original.subarray(0, 100));
    await expect(runtime(truncated, false).loadStudioModel()).rejects.toThrow();
});
