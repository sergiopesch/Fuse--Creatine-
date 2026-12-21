const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { navigatorFor, benchLamp, PerspectiveCamera, Vector3 } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { navigatorFor } from './graphics/pilot-nav.js';
                export { benchLamp } from './graphics/lab-architecture.js';
                export { PerspectiveCamera, Vector3 } from 'three';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'lab',
        write: false,
    }).outputFiles[0].text + ';lab',
    { console, performance, TextDecoder, URL, setTimeout }
);

// The homepage beaker turns into this lamp. A new camera or lamp position
// must be copied into js/micro.js, or the light lands on empty wall.
test.each([
    ['LANDSCAPE_LAMP', 1792, 1120],
    ['PORTRAIT_LAMP', 760, 1440],
])('%s matches the lamp in the opening still', (name, width, height) => {
    const source = readFileSync('js/micro.js', 'utf8');
    const measured = JSON.parse(source.match(new RegExp(name + ' = (\\[[^\\]]+\\])'))[1]);
    const nav = navigatorFor([], () => {}, new Vector3());
    nav.go(null, true);
    const camera = new PerspectiveCamera(50, width / height, 0.044, 100);
    nav.project(camera, width, height);
    const [x, z, y, d] = benchLamp;
    const points = Array.from({ length: 360 }, (_, i) => {
        const a = (i * Math.PI) / 180;
        // The lit channel is inset from the brass band above it.
        const r = d * 0.4655;
        const p = new Vector3(x + Math.sin(a) * r, y - 0.094, z + Math.cos(a) * r);
        p.project(camera);
        return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height];
    });
    const [left, right, top, bottom] = [0, 0, 1, 1].map((axis, i) =>
        Math[i % 2 ? 'max' : 'min'](...points.map(p => p[axis]))
    );
    const expected = [
        width,
        height,
        (left + right) / 2,
        (top + bottom) / 2,
        right - left,
        bottom - top,
    ];
    expected.forEach((value, i) => expect(Math.abs(measured[i] - value)).toBeLessThan(1.5));
    // Keep the whole ring inside the picture, clear of the crop.
    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(width);
});
