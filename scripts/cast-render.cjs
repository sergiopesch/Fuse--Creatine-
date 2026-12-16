// Offline Three.js capture for the crew, floor and optical bench. Block
// network traffic and fail the render on a shader or texture error.
const { chromium } = require('@playwright/test');
const { buildSync } = require('esbuild');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

async function capture(render, options, imports) {
    const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
        args: ['--enable-unsafe-swiftshader'],
    });
    try {
        const page = await browser.newPage(options);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error') errors.push(message.text());
        });
        await page.route('**/*', route => {
            const { pathname, origin } = new URL(route.request().url());
            if (origin !== 'http://localhost') return route.abort();
            if (pathname === '/')
                return route.fulfill({
                    contentType: 'text/html',
                    body:
                        '<!doctype html><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><body>' +
                        (imports ? '' : '<canvas></canvas>'),
                });
            if (!/^\/(js\/generated|assets)\//.test(pathname)) return route.abort();
            return route.fulfill({ path: path.join(root, pathname) });
        });
        await page.goto('http://localhost/');
        if (imports) {
            const { outputFiles } = buildSync({
                stdin: { contents: imports, resolveDir: root },
                alias: {
                    'meshopt-js': path.join(
                        path.dirname(require.resolve('meshoptimizer/decoder')),
                        'meshopt_decoder_reference.js'
                    ),
                },
                bundle: true,
                write: false,
            });
            await page.addScriptTag({ content: outputFiles[0].text });
        }
        const verify = () => {
            if (errors.length) throw new Error(errors.join('\n'));
        };
        await render(page, verify);
        verify();
    } finally {
        await browser.close();
    }
}

module.exports = (...args) =>
    capture(...args).catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
