// Generate only when artwork changes. Keep original sources and dimensions.
const sharp = require('sharp');
const path = require('node:path');

async function encode() {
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
    for (const source of [
        'story/coffee.webp',
        'story/beans.webp',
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
