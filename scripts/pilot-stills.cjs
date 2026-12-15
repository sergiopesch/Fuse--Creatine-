// Run npm run graphics first, then node scripts/pilot-stills.cjs.
// The real floor renderer runs in a private page with no overlays or network.
const { chromium } = require('@playwright/test');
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
const density = 1.5;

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

async function render(browser) {
    const page = await browser.newPage({
        viewport: { width: views[0].width, height: views[0].height },
        deviceScaleFactor: density,
        reducedMotion: 'reduce',
    });
    await page.route('**/*', route => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/')
            return route.fulfill({
                contentType: 'text/html',
                body: '<style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>',
            });
        if (!/^\/(js\/generated|assets)\//.test(pathname)) return route.abort();
        return route.fulfill({ path: path.join(root, pathname) });
    });
    await page.goto('http://localhost/');
    await page.evaluate(async state => {
        // Use the full lighting pass even on a headless software renderer.
        const canvas = document.querySelector('canvas');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
        if (!gl) throw new Error('WebGL 2 is required to render the lab');
        const extension = gl.getExtension.bind(gl);
        gl.getExtension = name => (name === 'WEBGL_debug_renderer_info' ? null : extension(name));
        const { mountFloor } = await import('/js/generated/pilot-floor.js');
        window.pins = {};
        window.shift = state;
        window.room = await mountFloor(canvas, {
            state,
            project(id, x, y) {
                window.pins[id] = [x / canvas.clientWidth, y / canvas.clientHeight].map(v =>
                    Number(v.toFixed(5))
                );
            },
        });
    }, createShift().state);

    // Finish every view before replacing any of the checked-in artwork.
    const images = new Map();
    for (const view of views) {
        const { width, height, suffix } = view;
        await page.setViewportSize({ width, height });
        const setups = [
            { id: null },
            ...stations.map(({ id }) => ({ id })),
            ...stations.map(({ id, owner }) => ({ id, owner })),
        ];
        for (const { id, owner } of setups) {
            const name = (owner?.toLowerCase() || id || 'home') + suffix + '.avif';
            const pins = await page.evaluate(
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
                    return window.pins;
                },
                { station: id, owner }
            );
            if (!id) console.log(name, 'normalised pin positions', JSON.stringify(pins));
            const image = await encode(await page.screenshot(), view);
            images.set(name, image);
            console.log(name, image.length, 'bytes');
        }
    }
    await fs.mkdir(output, { recursive: true });
    for (const [name, image] of images) await fs.writeFile(path.join(output, name), image);
}

async function main() {
    const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
        args: ['--enable-unsafe-swiftshader'],
    });
    try {
        await render(browser);
    } finally {
        await browser.close();
    }
}
main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
