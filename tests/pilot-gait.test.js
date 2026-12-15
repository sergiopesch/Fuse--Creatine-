const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');

const { createGait, Object3D, Vector3 } = runInNewContext(
    buildSync({
        stdin: {
            contents: `export { Object3D, Vector3 } from 'three';
                export { createGait } from './graphics/lab-gait.js';`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        format: 'iife',
        globalName: 'walk',
        write: false,
    }).outputFiles[0].text + ';walk'
);

// Measure actual exported joint pivots, including each operator's height.
const glb = readFileSync('assets/lab/team.glb');
const { nodes } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
test.each(
    ['ava', 'jules', 'max', 'mira', 'nina', 'theo'].flatMap(id => [
        [id, 0],
        [id, 0.26],
    ])
)(
    '%s keeps a flat supporting shoe on a side step and its reverse from %f radians',
    (id, offset) => {
        const model = new Object3D();
        model.scale.fromArray(nodes.find(n => n.name === id).scale);
        const joints = {};
        for (const side of ['L', 'R']) {
            let parent = model;
            for (const part of ['leg', 'shin', 'foot']) {
                const joint = part + side;
                const node = nodes.find(n => n.name === id + '_' + joint);
                const partNode = new Object3D();
                partNode.position.fromArray(node.translation);
                parent.add(partNode);
                joints[joint] = partNode;
                parent = partNode;
            }
        }
        const gait = createGait(model, joints);
        let slip = 0,
            gap = 0,
            closest = Infinity,
            previous;
        for (let i = 0; i <= 240; i++) {
            const step = 1 - Math.abs(i / 120 - 1);
            model.position.set(step * 0.33, 0.003, 0);
            // Start angled toward a visitor. The first step must leave
            // the stance foot on the ground despite the initial heading.
            model.rotation.y = step * 0.6 + offset * (1 - step);
            gait(
                {
                    step,
                    steps: 1,
                    stride: 0.33,
                    course: Math.PI / 2,
                    walk: 1,
                    yaw: step * 0.6,
                    turn: 0.6,
                },
                { dt: 1 / 60 },
                i / 60
            );
            model.updateMatrixWorld();
            // The ankle is 105 mm above the sole and the room places
            // the cast 3 mm above the ground to clear the floor decals.
            const feet = [joints.footL, joints.footR];
            function at(z) {
                return feet.map(foot => new Vector3(0, -0.105, z).applyMatrix4(foot.matrixWorld));
            }
            for (const [left, right] of [at(-0.06), at(0.16)]) {
                gap = Math.max(gap, Math.abs(Math.min(left.y, right.y) - 0.003));
            }
            const soles = at(0.05);
            if (previous)
                slip = Math.max(
                    slip,
                    Math.min(...soles.map((foot, j) => foot.distanceTo(previous[j])))
                );
            closest = Math.min(closest, soles[0].distanceTo(soles[1]));
            previous = soles;
        }
        expect(gap).toBeLessThan(0.0001);
        expect(slip).toBeLessThan(0.0001);
        expect(closest).toBeGreaterThan(0.17);
    }
);
