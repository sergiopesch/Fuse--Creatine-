// Photograph the live block in its opening pose. The page shows this still
// until WebGL is ready, so the hand-over has nothing to change on screen.
// Run after editing the model, its material or the opening pose:
//   npm run graphics && node scripts/opening-still.cjs
const { chromium } = require('@playwright/test');
const express = require('express');
const path = require('node:path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const size = 640;

(async () => {
    const app = express();
    app.get('/', (_, res) => res.send('<!doctype html><title>Still</title>'));
    app.use(express.static(root));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
        args: ['--enable-unsafe-swiftshader'],
    });
    try {
        const page = await browser.newPage({ deviceScaleFactor: 2 });
        await page.addInitScript(() => {
            // Take the same path as a phone with a real GPU.
            const { getParameter } = WebGL2RenderingContext.prototype;
            WebGL2RenderingContext.prototype.getParameter = function (name) {
                return name === 37446 ? 'GPU' : getParameter.call(this, name);
            };
            Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 });
        });
        await page.goto('http://127.0.0.1:' + server.address().port);
        const url = await page.evaluate(async edge => {
            const { createStudio } = await import('/js/generated/studio.js');
            const mount = document.createElement('div');
            document.body.append(mount);
            const view = await createStudio(mount, console.error, () => {});
            view.resize(edge / 2);
            view.paint(0, 0, 0, 0, 0, 0.05, 0, false, false, false);
            return mount.querySelector('canvas').toDataURL('image/png');
        }, size);
        const { size: bytes, width } = await sharp(Buffer.from(url.split(',')[1], 'base64'))
            .webp({ quality: 72, alphaQuality: 80, effort: 6 })
            .toFile(path.join(root, 'assets/models/block-opening.webp'));
        console.log('block-opening.webp', width + ' px', bytes, 'bytes');
    } finally {
        await browser.close();
        server.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
