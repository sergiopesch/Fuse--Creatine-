import { scale, cell } from './pilot-scale.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const { smoothstep } = THREE.MathUtils;
const { sin, cos, PI } = Math;
const black = 0x211d1c,
    chrome = 0xe3e6e9,
    copper = 0xc68b5a,
    red = 0xff350b;
const steel = () => new THREE.MeshStandardMaterial({ metalness: 0.52, roughness: 0.25 });

// Each batch uses fixed slots. Only the matrices move, including in reverse.
function batch(scene, geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const part = new THREE.Object3D(),
        color = new THREE.Color();
    let i = 0,
        first = true;
    function put(base, tint, x, y, z, w, h, d, rz = 0, ry = 0, rx = 0) {
        part.position.set(x, y, z);
        part.rotation.set(rx, ry, rz, 'YXZ');
        part.scale.set(w, h, d);
        part.updateMatrix();
        if (base) part.matrix.premultiply(base);
        mesh.setMatrixAt(i, part.matrix);
        if (first) mesh.setColorAt(i, color.setHex(tint));
        i++;
    }
    function commit() {
        mesh.count = i;
        mesh.instanceMatrix.needsUpdate = true;
        i = 0;
        first = false;
    }
    return { put, commit, mesh };
}

// Split over a metered charge. The anvil halves support the underside at
// cell.seat until release. The ram bottoms against the top of the compact.
function die(scene, sampleMap) {
    const tooling = batch(scene, new RoundedBoxGeometry(1, 1, 1, 1, 0.07), steel(), 32);
    tooling.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, cell.seat, 0), 0.135);
    tooling.mesh.frustumCulled = true;
    const basis = new THREE.Matrix4().makeRotationY(cell.angle);
    // Clear insert above the front ledge retains loose powder while
    // leaving a sightline through the mould until its two halves part.
    const insert = batch(
        scene,
        new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial({
            transparent: true,
            opacity: 0.19,
            roughness: 0.15,
            depthWrite: false,
        }),
        2
    );
    insert.mesh.boundingSphere = tooling.mesh.boundingSphere;
    insert.mesh.frustumCulled = true;
    const half = scale.width / 2;
    const powder = new THREE.Mesh(
        new RoundedBoxGeometry(scale.width, 1, scale.width, 2, 0.001),
        new THREE.MeshStandardMaterial({
            map: sampleMap,
            bumpMap: sampleMap,
            bumpScale: 0.000045,
            roughness: 0.85,
        })
    );
    const mound = new THREE.Mesh(
        new THREE.PlaneGeometry(scale.width, scale.width, 14, 14).rotateX(-PI / 2),
        powder.material
    );
    const vertices = mound.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i) / half,
            z = vertices.getZ(i) / half;
        vertices.setY(i, (1 + 0.06 * sin(x * 27 + z * 59)) * (1 - x * x) * (1 - z * z));
    }
    mound.geometry.computeVertexNormals();
    powder.rotation.y = mound.rotation.y = cell.angle;
    scene.add(powder, mound);
    return (run, shaft) => {
        const { ram, feed, press, open, release, powderDepth } = run;
        const block = tooling.put;
        const base = cell.seat;
        const slide = 0.014 * release;
        for (const side of [-1, 1]) {
            const x = side * 0.048;
            // Guide rods sit behind the aperture, outside the fall path.
            shaft(
                basis,
                chrome,
                x,
                (cell.guide + base) / 2,
                -0.034,
                0.007,
                cell.guide - base + 0.014
            );
            shaft(basis, copper, x, base + 0.005, -0.034, 0.015, 0.028);
            block(basis, black, x, base - 0.005, -0.01, 0.014, 0.012, 0.065);
            block(basis, chrome, x, base - 0.005, 0.023, 0.013, 0.009, 0.002);
            block(basis, red, x, base - 0.005, 0.024, 0.009, 0.0015, 0.001);
            // Each ledge retracts into its own carriage.
            block(basis, copper, side * (0.017 + slide), base - 0.002, 0, 0.034, 0.004, 0.029);
            for (const z of [-0.017, 0.017])
                block(basis, chrome, side * 0.032, base - 0.003, z, 0.047, 0.005, 0.005);
            const wall = side * (half + 0.0022 + 0.019 * open);
            block(basis, chrome, wall, base + 0.007, 0, 0.004, 0.014, 0.021);
            block(basis, black, wall, base + 0.007, 0.011, 0.004, 0.013, 0.001);
            block(basis, copper, wall, base + 0.011, 0.012, 0.003, 0.004, 0.001);
            // A transverse guide connects each sliding cheek to its column.
            shaft(
                basis,
                chrome,
                (x + wall) / 2,
                base + 0.006,
                -0.007,
                0.003,
                Math.abs(x - wall),
                PI / 2
            );
            block(basis, black, x, base + 0.002, -0.009, 0.009, 0.011, 0.01);
            insert.put(
                basis,
                0xdaedf6,
                side * (half / 2 + 0.019 * open),
                base + 0.009,
                half + 0.0012,
                half,
                0.01,
                0.002
            );
            // Back and front halves form a four-sided cavity until ejection.
            block(
                basis,
                chrome,
                side * (half / 2 + 0.019 * open),
                base + 0.007,
                -half - 0.0012,
                half,
                0.014,
                0.002
            );
            block(
                basis,
                chrome,
                side * (half / 2 + 0.019 * open),
                base + 0.002,
                half + 0.0012,
                half,
                0.004,
                0.002
            );
        }
        block(basis, chrome, 0, ram + 0.004, 0, scale.width, 0.008, scale.width);
        block(basis, black, 0, ram + 0.011, 0, 0.026, 0.006, 0.026);
        block(basis, copper, 0, ram + 0.016, 0, 0.029, 0.004, 0.029);
        block(basis, red, 0, ram + 0.011, 0.0131, 0.015, 0.0014, 0.0005);
        shaft(basis, black, 0, ram - 0.00015, 0, 0.005, 0.0003);
        shaft(basis, chrome, 0, (cell.guide + ram + 0.018) / 2, 0, 0.017, cell.guide - ram - 0.018);
        shaft(basis, copper, 0, ram + 0.023, 0, 0.024, 0.008);
        insert.commit();
        tooling.commit();
        powder.visible = feed > 0.002 && press < 0.997;
        powder.position.y = base + powderDepth * 0.5;
        powder.scale.y = Math.max(0.00001, powderDepth);
        mound.position.y = base + powderDepth;
        mound.visible = powder.visible && feed < 0.99;
        mound.scale.y =
            0.0028 * smoothstep(feed, 0.001, 0.067) * (1 - smoothstep(feed, 0.65, 0.99));
    };
}

function reader(scene, scanners) {
    // Wrap a thin, scattered line around the near wall of each cell.
    const power = { value: 0 };
    const intake = { value: 0 };
    const light = new THREE.ShaderMaterial({
        uniforms: { power, intake },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
            varying vec2 cell;
            uniform float intake;
            void main(){
                vec4 part = instanceMatrix * vec4(position,1.);
                cell=uv;
                if (intake>0.) cell.y=.5+(part.y-intake)/.215;
                gl_Position=projectionMatrix*modelViewMatrix*part;
            }
        `,
        fragmentShader: `
            uniform float power;
            varying vec2 cell;
            void main(){
                float d=abs(cell.y-.5);
                float core=1.-smoothstep(.012,.048,d);
                float halo=exp(-10.*d);
                float flare=pow(abs(cell.x-.5)*2.,4.);
                vec3 color=vec3(1.,.062,.003)*halo+vec3(1.,.66,.27)*core;
                gl_FragColor=vec4(color*(1.+flare),power);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    });
    const beam = batch(
        scene,
        new THREE.CylinderGeometry(0.5, 0.5, 1, 42, 1, true, -PI * 0.5, PI),
        light,
        6
    );
    return (run, shaft) => {
        const { probe, sweep, scan, aliquot } = run;
        // Reuse the scan arcs for a travelling light along the sample
        // inlet only. Its position follows the volume delivered to the cell.
        const feeding = run.pilot && aliquot > 0 && aliquot < 1;
        power.value = feeding
            ? smoothstep(aliquot, 0, 0.03) * (1 - smoothstep(aliquot, 0.97, 1))
            : scan;
        beam.mesh.visible = power.value > 0.002;
        intake.value = 0;
        for (let i = 0; i < scanners.length; i++) {
            const basis = scanners[i];
            const angle = -PI * 0.5 + (1 - sweep) * (i ? 1 : -1) * PI * 0.75;
            const x = cos(angle) * 0.17,
                z = -sin(angle) * 0.17;
            // The arm couples to an overhead feed when the probe docks.
            // The second reader has a separate reference supply.
            if (run.pilot) {
                shaft(basis, black, 0, 0.68, 0.17, 0.024, 0.14);
                shaft(basis, copper, 0, 0.739, 0.17, 0.044, 0.021);
                shaft(basis, chrome, 0, 0.617 - 0.012 * probe, 0.17, 0.034, 0.026);
            }
            shaft(basis, copper, 0, 0.557, 0, 0.102, 0.043);
            shaft(basis, chrome, x / 2, 0.56, z / 2, 0.036, 0.17, PI / 2, angle);
            shaft(basis, black, x, 0.55, z, 0.065, 0.084);
            shaft(basis, copper, x, 0.505 - 0.046 * probe, z, 0.022, 0.029 + 0.092 * probe);
            shaft(basis, chrome, x, 0.462 - 0.092 * probe, z, 0.005, 0.061);
            // The paired cells receive the sample and the reference.
            const h = cell.readerDepth * aliquot;
            shaft(
                basis,
                i ? 0x7c3513 : 0x56230a,
                0,
                0.278 + h * 0.5,
                0.17,
                scale.bore,
                Math.max(0.00001, h)
            );
            shaft(basis, 0xe6a86a, 0, 0.278 + h, 0.17, scale.bore, 0.0005);
            const y = 0.284 + 0.037 * run.scanHeight;
            if (!feeding) beam.put(basis, 0xffffff, 0, y, 0.17, 0.021, 0.013, 0.021);
            else if (i === 0) {
                // Each arc hugs one fitting from the upper feed to the cap.
                intake.value = basis.elements[13] + 0.73 - 0.394 * aliquot;
                beam.put(basis, 0xffffff, 0, 0.673, 0.17, 0.025, 0.11, 0.025);
                beam.put(basis, 0xffffff, 0, 0.605, 0.17, 0.035, 0.026, 0.035);
                beam.put(basis, 0xffffff, x, 0.55, z, 0.066, 0.084, 0.066);
                beam.put(basis, 0xffffff, x, 0.453, z, 0.023, 0.109, 0.023);
                beam.put(basis, 0xffffff, x, 0.372, z, 0.006, 0.053, 0.006);
                beam.put(basis, 0xffffff, 0, 0.341, 0.17, 0.026, 0.01, 0.026);
            }
            for (const side of [-1, 1]) {
                shaft(basis, chrome, side * 0.036, y, 0.17, 0.014, 0.014);
                shaft(basis, red, side * 0.023, y, 0.17, 0.006, 0.018, PI / 2);
            }
        }
        beam.commit();
    };
}

export function instruments(scene, { bar, scanners, sampleMap }) {
    const press = die(scene, sampleMap);
    const analyse = reader(scene, scanners);
    const rods = batch(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 16), steel(), 48);
    function shaft(base, color, x, y, z, width, height, rz = 0, ry = 0, rx = 0) {
        rods.put(base, color, x, y, z, width, height, width, rz, ry, rx);
    }
    let previousStage, previousPhase;
    return run => {
        const { phase, stage, time } = run;
        // During stirring and review all moving hardware is parked. Leave
        // its instance buffers untouched while the liquid continues to move.
        const parked =
            stage === 'brief' || stage === 'mix' || stage === 'taste' || stage === 'decide';
        if (previousStage === stage && (parked || previousPhase === phase)) return;
        previousStage = stage;
        previousPhase = phase;
        press(run, shaft);
        analyse(run, shaft);
        for (let j = 0; j < 3; j++) {
            // The central group serves the batch, the two outer cups are
            // for the sensory comparison. Each gauge moves before its valve.
            const x = (j - 1) * 0.55;
            const pressure = run.pump[j];
            const theta = 1.91 - pressure * (3.17 + 0.05 * sin(time * 14));
            shaft(
                bar,
                red,
                x - 0.027 * sin(theta),
                1.779 + 0.027 * cos(theta),
                0.46,
                0.009,
                0.065,
                theta
            );
        }
        function push(name, t) {
            return stage === name
                ? 0.006 *
                      smoothstep(phase, t - 0.05, t) *
                      (1 - smoothstep(phase, t + 0.01, t + 0.07))
                : 0;
        }
        if (!run.pilot) shaft(null, red, -1.22, 1.09 - push('release', 0.31), 0.62, 0.052, 0.01);
        shaft(null, red, 5.51, 1.165 - push('analyse', 0.37), -2.54, 0.052, 0.01);
        shaft(
            null,
            red,
            0.82,
            1.29,
            -4.785 - push('brew', run.pilot ? 0.18 : 0.07),
            0.052,
            0.01,
            0,
            0,
            PI / 2
        );
        rods.commit();
    };
}
