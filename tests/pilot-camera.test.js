const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { stations } = require('../graphics/pilot-run');
const { navigatorFor, PerspectiveCamera, Vector3 } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { navigatorFor } from './graphics/pilot-nav.js';
                export { PerspectiveCamera, Vector3 } from 'three';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'lab',
        write: false,
    }).outputFiles[0].text + ';lab'
);

const subjects = [
    ['grain', 0.62, [3.75, 1.23, 2.87]],
    ['blend', 0.69, [2.23, 1.492, 2.716]],
    ['press', 0.31, [-1.22, 1.095, 0.62], [-1.83, 1.63, 0.82]],
    ['press', 0.58, [0, 1.44, 0]],
    ['heat', 0.63, [0, 1.35, -4.89]],
];

function tick(nav, id, phase, reduced = false) {
    return nav.move(1 / 60, 0, 0, 0, false, reduced, 0, { active: id, station: id, phase });
}

test.each([
    [320, 568],
    [390, 844],
    [360, 780],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [1920, 1080],
    [3840, 2160],
])('the action stays framed at %i × %i', (width, height) => {
    const nav = navigatorFor([]);
    const camera = new PerspectiveCamera(50, width / height, 0.044, 100);
    for (const [id, phase, ...points] of subjects) {
        nav.go(id, true);
        tick(nav, id, phase);
        nav.project(camera, width, height);
        for (const point of points) {
            const p = new Vector3(...point).project(camera);
            expect(Math.abs(p.x)).toBeLessThan(0.77);
            expect(Math.abs(p.y)).toBeLessThan(0.75);
            expect(p.z).toBeLessThan(1);
        }
    }
});

test.each(stations.slice(0, 4))(
    '$id follows the batch clock without leaving its safe footing',
    ({ id, duration }) => {
        const nav = navigatorFor([]);
        nav.go(id, true);
        const start = { ...tick(nav, id, 0) };
        let last = start;
        let moved = false;
        for (let i = 1; i <= 60 * duration; i++) {
            const phase = i / (60 * duration);
            const pose = { ...tick(nav, id, phase) };
            moved ||= Math.abs(pose.fov - start.fov) > 10;
            expect(Math.abs(pose.yaw - last.yaw)).toBeLessThan(0.025);
            expect(Math.abs(Math.log(pose.tall / last.tall))).toBeLessThan(0.045);
            expect([pose.x, pose.z]).toEqual([start.x, start.z]);
            last = pose;
        }
        expect(moved).toBe(true);
        expect(last).toEqual(start);
    }
);

test('the phase camera yields to reduced motion, conversation and free look', () => {
    const nav = navigatorFor([]);
    nav.go('grain', true);
    const base = { ...tick(nav, 'grain', 0) };
    expect(tick(nav, 'grain', 0.64, true)).toEqual(base);
    expect(tick(nav, 'blend', 0.64)).toEqual(base);
    nav.go('grain', true, true);
    const portrait = { ...tick(nav, 'grain', 0) };
    expect(tick(nav, 'grain', 0.64)).toEqual(portrait);
    nav.go('grain', true);
    tick(nav, 'grain', 0.64);
    nav.steer(0.1, 0);
    const manual = { ...tick(nav, 'grain', 0.64) };
    expect(tick(nav, 'grain', 1)).toEqual(manual);
});

test('walking in during a pour settles on the same shot as watching from the start', () => {
    const nav = navigatorFor([]);
    const reference = navigatorFor([]);
    reference.go('heat', true);
    const watching = { ...tick(reference, 'heat', 0.63) };
    nav.go('heat', false);
    let arrival;
    for (let i = 0; i < 180 && nav.moving(); i++) arrival = tick(nav, 'heat', 0.63);
    expect(nav.moving()).toBe(false);
    expect(arrival).toEqual(watching);
    expect(tick(nav, 'heat', 0.63)).toEqual(watching);
});
