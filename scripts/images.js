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

async function encode() {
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
