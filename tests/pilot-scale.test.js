const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');
const { scale, cell, specimenHeight } = require('../graphics/pilot-scale');
const { createShift, release, flightTime, contact } = require('../graphics/pilot-run');
const { movement, navigatorFor, PerspectiveCamera, Vector3 } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { movement } from './graphics/pilot-cycle.js';
                export { navigatorFor } from './graphics/pilot-nav.js';
                export { PerspectiveCamera, Vector3 } from 'three';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'lab',
        write: false,
    }).outputFiles[0].text + ';lab'
);

test('the marked Blender face lies flat with the same footprint and depth as the die', () => {
    const file = readFileSync('assets/models/fuse.glb');
    const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
    const tablet = gltf.nodes.find(node => node.name === 'Tablet');
    const { POSITION } = gltf.meshes[tablet.mesh].primitives[0].attributes;
    const { min, max } = gltf.accessors[POSITION];
    const mm = max.map((v, i) => (v - min[i]) * scale.width * 500);
    expect(mm[0]).toBeCloseTo(19);
    expect(mm[1]).toBeCloseTo(19);
    expect(mm[2]).toBeCloseTo(scale.thickness * 1000, 5);
    expect(scale.width ** 2 * cell.loose * 1e6).toBeCloseTo(4.4, 1);
    expect(scale.width ** 2 * scale.thickness * 1e6).toBeCloseTo(3.09, 2);
});

test('the bottom face falls from the seat to the coffee before any wetting', () => {
    const lower = t => specimenHeight((t - release) / flightTime, 0, 1, 0) - scale.thickness / 2;
    expect(lower(0)).toBeCloseTo(cell.seat, 9);
    expect(lower(release)).toBeCloseTo(cell.seat, 9);
    expect(cell.seat - lower(release + flightTime / 2)).toBeCloseTo(0.039, 9);
    expect(lower(contact)).toBeCloseTo(cell.surface, 9);
    expect(flightTime).toBeCloseTo(0.17834, 4);
    const immersion = t => cell.surface - specimenHeight(1, t, 1, 0);
    expect(immersion(0.04)).toBeGreaterThan(0);
    expect(immersion(0.1)).toBeLessThan(0);
    expect(immersion(0.1)).toBeGreaterThan(-scale.thickness / 2);
    expect(immersion(0.21)).toBeLessThan(immersion(0.04));
    expect(immersion(0.5)).toBeCloseTo(immersion(1), 4);
});

test('a witness vial and a reader cell each withdraw ten millilitres, including after a reload', () => {
    const shift = createShift({ completed: 4 });
    shift.configure('stir', 0);
    shift.start(true);
    const area = Math.PI * cell.radius ** 2;
    const remaining = () => {
        const cycle = movement(shift.state);
        expect(cycle.turn).toBe(0);
        expect(movement(createShift(JSON.parse(shift.serialize())).state).draws).toBeCloseTo(
            cycle.draws,
            8
        );
        return area * (scale.depth * cycle.fill - cell.drawdown * cycle.draws) * 1e6;
    };
    expect(Math.PI * (scale.bore / 2) ** 2 * cell.readerDepth * 1e6).toBeCloseTo(10, 8);
    const full = remaining();
    expect(full).toBeCloseTo(248.5, 1);
    shift.advance(contact + 13.8);
    expect(remaining()).toBeCloseTo(full, 8);
    shift.advance(1.2);
    expect(remaining()).toBeCloseTo(full - 10, 8);
    shift.advance(5);
    expect(remaining()).toBeCloseTo(full - 20, 8);
});

test.each([20, 55, 90])('the punch reaches the charge before loading to %i MPa', press => {
    const shift = createShift({ completed: 2 });
    shift.configure('press', press);
    shift.start();
    for (let frame = 0; frame <= 600; frame++) {
        const cycle = movement(shift.state);
        if (cycle.pressure && cycle.pressure === cycle.squeeze) {
            expect(cycle.closed).toBe(1);
            expect(cycle.die).toBe(1);
        }
        if (!cycle.closed) expect(cycle.pressure).toBe(0);
        shift.advance(1 / 120);
    }
});

test.each([
    [1920, 1080],
    [1024, 768],
    [390, 844],
    [360, 740],
])('the press and drop stay between the captions and controls at %i × %i', (w, h) => {
    const camera = new PerspectiveCamera(40, w / h, 0.044, 100);
    const nav = navigatorFor([]);
    for (const id of ['press', 'stir']) {
        nav.go(id, true);
        nav.project(camera, w, h);
        const project = (x, y) => new Vector3(x, y, 0).project(camera);
        for (const y of id === 'press'
            ? [cell.seat, cell.punch]
            : [cell.seat + scale.thickness, cell.surface, cell.bottom]) {
            const p = project(0, y);
            const px = (1 + p.x) / 2,
                py = (1 - p.y) / 2;
            expect(px).toBeGreaterThan(0.38);
            expect(px).toBeLessThan(0.8);
            expect(py).toBeGreaterThan(w < h ? 0.19 : 0.1);
            expect(py).toBeLessThan(w < h ? 0.56 : 0.79);
        }
        const projectedWidth =
            ((project(scale.width / 2, cell.seat).x - project(-scale.width / 2, cell.seat).x) * w) /
            2;
        // The side angle of the stir shot foreshortens the X edge.
        const projectedDepth =
            new Vector3(0, cell.seat, scale.width / 2).project(camera).x -
            new Vector3(0, cell.seat, -scale.width / 2).project(camera).x;
        expect(Math.hypot(projectedWidth, (projectedDepth * w) / 2)).toBeGreaterThan(
            w < h ? 18 : 28
        );
    }
});
