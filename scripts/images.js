// Generate only when artwork changes. Keep original sources and dimensions.
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');

// Use the same two ramps as .exposure in studio.css. Encode just the
// transparency once, keeping the original VP8 image bytes for all three
// photographs. This avoids another lossy WebP encode of fine powder and foam.
async function exposures() {
    const dir = path.resolve(__dirname, '../assets/science');
    const size = 720;
    const alpha = Buffer.alloc(size * size);
    const fade = (t, a, b) => Math.min(1, t / a, (1 - t) / (1 - b));
    for (let y = 0; y < size; y++) {
        const vertical = fade((y + 0.5) / size, 0.17, 0.84);
        for (let x = 0; x < size; x++) {
            alpha[y * size + x] = Math.round(255 * vertical * fade((x + 0.5) / size, 0.25, 0.87));
        }
    }
    const encoded = await sharp({
        create: { width: size, height: size, channels: 3, background: 'black' },
    })
        .joinChannel(alpha, { raw: { width: size, height: size, channels: 1 } })
        .webp({ effort: 6 })
        .toBuffer();
    // Extended WebP layout is RIFF, VP8X, ALPH, VP8. Include padding for
    // odd-sized chunks and reject other container layouts before combining.
    const tag = (bytes, offset) => bytes.toString('ascii', offset, offset + 4);
    const length = encoded.readUInt32LE(34);
    const end = 38 + length + (length % 2);
    if (tag(encoded, 12) !== 'VP8X' || tag(encoded, 30) !== 'ALPH' || tag(encoded, end) !== 'VP8 ')
        throw new Error('Expected a WebP alpha channel');
    for (const name of ['format', 'crema', 'temperature']) {
        const rgb = fs.readFileSync(path.join(dir, name + '-720.webp'));
        const { width, height } = await sharp(rgb).metadata();
        if (width !== size || height !== size || tag(rgb, 12) !== 'VP8 ')
            throw new Error('Expected a square VP8 photo: ' + name);
        const output = Buffer.concat([encoded.subarray(0, end), rgb.subarray(12)]);
        output.writeUInt32LE(output.length - 8, 4);
        fs.writeFileSync(path.join(dir, name + '-soft.webp'), output);
        console.log(name, output.length, 'bytes');
    }
}

// Bake the four existing depth-of-field settings once. A live blur on
// a rotating child makes the compositor filter it at every scroll sample.
async function beanSheet() {
    const dir = path.resolve(__dirname, '../assets/story');
    const sprite = sharp(path.join(dir, 'beans.webp'));
    const { height: side, width } = await sprite.metadata();
    if (width !== 3 * side) throw new Error('Expected three square bean tiles');
    const tiles = [];
    for (const [index, sigma] of [
        [0, 5],
        [1, 0],
        [2, 3],
        [1, 7],
    ]) {
        const tile = sprite
            .clone()
            .extract({ left: index * side, top: 0, width: side, height: side });
        if (sigma) tile.blur(sigma);
        tiles.push({ input: await tile.png().toBuffer(), left: tiles.length * side, top: 0 });
    }
    const sheet = sharp({
        create: { width: side * 4, height: side, channels: 4, background: '#0000' },
    }).composite(tiles);
    for (const format of ['avif', 'webp']) {
        const name = 'beans-focus.' + format;
        const { size } = await sheet
            .clone()
            .toFormat(format, { quality: format === 'avif' ? 56 : 84, effort: 6 })
            .toFile(path.join(dir, name));
        console.log(name, size, 'bytes');
    }
}

// The cold grade of the beaker, the powder cloud and the closing cup.
async function transitions() {
    const science = path.resolve(__dirname, '../assets/science');
    const story = path.resolve(__dirname, '../assets/story');
    const save = async (image, file) => {
        const { size } = await image.toFile(file);
        console.log(path.basename(file), size, 'bytes');
    };
    const size = 720;
    const warm = await sharp(path.join(science, 'temperature-soft.webp'))
        .ensureAlpha()
        .raw()
        .toBuffer();
    for (let i = 0; i < size * size; i++) {
        const [r, g, b] = warm.subarray(4 * i, 4 * i + 3);
        const luma = 0.3 * r + 0.59 * g + 0.11 * b;
        // Still air above the rim. Bright metal keeps its highlight.
        const y = Math.floor(i / size) / size;
        const steam = Math.max(0, 1 - y / 0.33) * (luma > 118 ? 0.1 : 0.85);
        const level = luma * (1 - steam);
        warm[4 * i] = 0.24 * r * (1 - steam) + 0.42 * level;
        warm[4 * i + 1] = 0.22 * g * (1 - steam) + 0.62 * level;
        warm[4 * i + 2] = Math.min(255, 0.2 * b * (1 - steam) + 0.9 * level + 5);
    }
    await save(
        sharp(warm, { raw: { width: size, height: size, channels: 4 } }).webp({
            quality: 80,
            effort: 6,
        }),
        path.join(science, 'temperature-cool.webp')
    );

    // Tear the edge of a powder photograph into billows with a few octaves
    // of smooth value noise. The core stays opaque.
    const side = 640;
    const powder = await sharp(path.join(story, 'powder.webp'))
        .extract({ left: 0, top: 0, width: 941, height: 941 })
        .resize(side)
        .modulate({ brightness: 1.32, saturation: 0.62 })
        .removeAlpha()
        .raw()
        .toBuffer();
    const hash = (x, y) => {
        const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
        return v - Math.floor(v);
    };
    const noise = (x, y) => {
        const [ix, iy] = [Math.floor(x), Math.floor(y)];
        const [fx, fy] = [x - ix, y - iy].map(t => t * t * (3 - 2 * t));
        const row = j => hash(ix, iy + j) * (1 - fx) + hash(ix + 1, iy + j) * fx;
        return row(0) * (1 - fy) + row(1) * fy;
    };
    const cloud = Buffer.alloc(side * side * 4);
    for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
            const [u, v] = [(2 * x) / side - 1, (2 * y) / side - 1];
            let billow = 0;
            for (let octave = 0, weight = 0.5; octave < 4; octave++, weight /= 2)
                billow += weight * noise((u + 3) * 3.2 * 2 ** octave, (v + 3) * 3.2 * 2 ** octave);
            const edge = 0.62 + 0.36 * billow - Math.hypot(u, v);
            const alpha = Math.min(1, Math.max(0, edge / 0.16));
            const i = y * side + x;
            // Lift the shadows towards the paper so the cloud hands over to it.
            [248, 224, 200].forEach((paper, c) => {
                cloud[4 * i + c] = 0.45 * powder[3 * i + c] + 0.55 * paper;
            });
            cloud[4 * i + 3] = 255 * alpha * alpha * (3 - 2 * alpha);
        }
    }
    await save(
        sharp(cloud, { raw: { width: side, height: side, channels: 4 } }).webp({
            quality: 58,
            effort: 6,
        }),
        path.join(story, 'burst.webp')
    );
    const models = path.resolve(__dirname, '../assets/models');
    await save(
        sharp(path.join(models, 'coffee-studio.webp')).avif({ quality: 52, effort: 6 }),
        path.join(story, 'cup.avif')
    );
    await save(
        sharp(path.join(models, 'block-800.webp')).resize(560).webp({ quality: 80, effort: 6 }),
        path.join(story, 'block.webp')
    );
}

async function encode() {
    if (process.argv.includes('--transitions')) return transitions();
    if (process.argv.includes('--beans')) return beanSheet();
    if (!process.argv.includes('--bench')) await exposures();
    if (process.argv.includes('--science')) return;
    const bench = path.resolve(__dirname, '../assets/lab/bench');
    for (const [name, width] of [
        ['glass', 976],
        ['grip', 612],
        ['square', 384],
    ]) {
        const { size } = await sharp(path.join(bench, name + '.webp'))
            .resize(width)
            .webp({ quality: 86, effort: 6 })
            .toFile(path.join(bench, name + '-medium.webp'));
        console.log(name, width, size, 'bytes');
    }
    if (process.argv.includes('--bench')) return;
    await beanSheet();
    await transitions();
    for (const source of [
        'story/coffee.webp',
        'story/powder.webp',
        'story/crema.webp',
        'lab/london.webp',
        'lab/studio.webp',
        'lab/research-lab-world-map-clean.png',
    ]) {
        const input = path.resolve(__dirname, '../assets', source);
        const { size } = await sharp(input)
            .avif({ quality: source === 'story/coffee.webp' ? 59 : 54, effort: 6 })
            .toFile(input.replace(/\.(png|webp)$/, '.avif'));
        console.log(source, size, 'bytes');
    }
}
encode().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
