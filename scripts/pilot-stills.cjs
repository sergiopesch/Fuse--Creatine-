// Run npm run graphics first, then node scripts/pilot-stills.cjs.
// The real floor renderer runs in a private page with no overlays or network.
const capture = require('./cast-render.cjs');
const sharp = require('sharp');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createShift, stations } = require('../graphics/pilot-run');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'assets/lab/floor');
const views = [
    { width: 1792, height: 1120, suffix: '', budget: 145000 },
    { width: 760, height: 1440, suffix: '-portrait', budget: 90000 },
];
// Stay below the size where the software renderer drops the depth of field.
const density = 1.125;

async function encode(frame, { width, height, budget }) {
    const pixels = await sharp(frame).resize(width, height).removeAlpha().raw().toBuffer();
    const rgb = sharp(pixels, { raw: { width, height, channels: 3 } });
    const { channels } = await rgb.stats();
    if (channels[0].stdev < 15) throw new Error('Blank floor capture');
    for (const quality of [52, 46, 40, 34]) {
        const image = await rgb.clone().avif({ quality, effort: 4 }).toBuffer();
        if (image.length <= budget) return image;
    }
    throw new Error('Floor capture exceeded the asset budget');
}

async function mount(page) {
    await page.evaluate(async state => {
        // Use the full lighting pass even on a headless software renderer.
        const canvas = document.querySelector('canvas');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
        if (!gl) throw new Error('WebGL 2 is required to render the lab');
        const extension = gl.getExtension.bind(gl);
        gl.getExtension = name => (name === 'WEBGL_debug_renderer_info' ? null : extension(name));
        const { mountFloor } = await import('/js/generated/pilot-floor.js');
        window.shift = state;
        window.room = await mountFloor(canvas, { state });
        // Wait for the sides and backs of the crew, too.
        if (!(await window.room.ready)) throw new Error('The crew has no other side');
    }, createShift().state);
}

// The centre of the lower third in every phone answer is occupied by
// a light lab coat. A missing skinned draw still passes the scene-wide
// contrast check because the room and the head render independently.
async function checkCoat(frame, name) {
    const sample = await sharp(frame)
        .resize(64, 120, { fit: 'fill' })
        .extract({ left: 16, top: 76, width: 32, height: 44 })
        .greyscale()
        .raw()
        .toBuffer();
    if (sample.filter(value => value > 124).length < 0.24 * sample.length)
        throw new Error('Missing lab coat in ' + name);
}

async function render(page, verify) {
    // Finish every view before replacing any of the checked-in artwork.
    const images = new Map();
    for (const view of views) {
        const { width, height, suffix } = view;
        // Each orientation starts with a fresh camera and material cache.
        if (suffix) await page.reload();
        await page.setViewportSize({ width, height });
        await mount(page);
        const setups = [
            { id: null },
            ...stations.map(({ id }) => ({ id })),
            ...stations.map(({ id, owner }) => ({ id, owner })),
        ];
        for (const { id, owner } of setups) {
            const name = (owner?.toLowerCase() || id || 'home') + suffix + '.avif';
            await page.evaluate(
                async ({ station, owner }) => {
                    window.shift.station = station;
                    window.shift.call = owner ? 'ask' + owner : null;
                    window.shift.talking = owner?.toLowerCase() ?? null;
                    window.room.go(station);
                    if (owner) window.room.answer();
                    await new Promise(done =>
                        requestAnimationFrame(() => requestAnimationFrame(done))
                    );
                    const canvas = document.querySelector('canvas');
                    if (
                        canvas.width !== innerWidth * devicePixelRatio ||
                        canvas.height !== innerHeight * devicePixelRatio
                    )
                        throw new Error('Renderer did not reach the capture resolution');
                },
                { station: id, owner }
            );
            const frame = await page.screenshot();
            // An invalid sampler binding can skip the entire uniform
            // draw while the background still passes the contrast check.
            const error = await page.evaluate(() =>
                document.querySelector('canvas').getContext('webgl2').getError()
            );
            if (error) throw new Error('WebGL error ' + error + ' capturing ' + name);
            if (owner && suffix) await checkCoat(frame, name);
            if (!id && !suffix) {
                // Legacy landing image and non-AVIF fallback must show this crew too.
                const poster = await sharp(frame)
                    .resize(width, height)
                    .webp({ quality: 82, effort: 6 })
                    .toBuffer();
                images.set('../studio.webp', poster);
                images.set(
                    '../studio.avif',
                    await sharp(poster).avif({ quality: 54, effort: 6 }).toBuffer()
                );
            }
            const image = await encode(frame, view);
            verify();
            images.set(name, image);
            console.log(name, image.length, 'bytes');
        }
    }
    await fs.mkdir(output, { recursive: true });
    for (const [name, image] of images) await fs.writeFile(path.join(output, name), image);
}

capture(render, {
    viewport: { width: views[0].width, height: views[0].height },
    deviceScaleFactor: density,
    reducedMotion: 'reduce',
});
