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

// Two clear mould faces close ahead of the dosing stroke. The engraved
// graduations ride with the facing instead of floating on the camera.
function dieFaces(scene, basis) {
    const opening = { value: 0 };
    const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(0.119, 0.26));
    geometry.instanceCount = 2;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.62, 0.056), 0.4);
    const faces = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
            uniforms: { opening },
            transparent: true,
            depthWrite: false,
            vertexShader: `
            uniform float opening;
            varying vec2 lens;
            void main(){
                float side=gl_InstanceID==0?1.:-1.;
                lens=vec2(side*position.x/.119+.5,uv.y);
                vec3 p=position+vec3(side*(.0598+.133*opening),1.63,.056);
                gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
            }`,
            fragmentShader: `
            varying vec2 lens;
            void main(){
                float edge=min(lens.x,1.-lens.x);
                float mark=abs(fract(lens.y*24.)-.5);
                float ruler=(1.-smoothstep(.04,.079,mark))*step(.82,lens.x);
                float reflection=.32*exp(-abs(lens.x+.16*lens.y-.29)*33.);
                float bevel=1.-smoothstep(.004,.017,edge);
                float alpha=.048+ruler*.56+reflection+.33*bevel;
                gl_FragColor=vec4(mix(vec3(.81,.95,1.),vec3(.046,.02,.002),ruler),alpha);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
        })
    );
    faces.applyMatrix4(basis);
    scene.add(faces);
    return progress => {
        opening.value = progress;
        faces.visible = progress < 0.999;
    };
}

// A split die supports the charge until the two lower leaves part. The die
// opens laterally; the plunger keeps the finished block registered until then.
function die(scene, sampleMap) {
    const tooling = batch(scene, new RoundedBoxGeometry(1, 1, 1, 1, 0.045), steel(), 32);
    tooling.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.639, 0), 0.39);
    tooling.mesh.frustumCulled = true;
    const basis = new THREE.Matrix4().makeRotationY(0.34);
    const faces = dieFaces(scene, basis);
    const powder = new THREE.Mesh(
        new RoundedBoxGeometry(0.231, 1, 0.106, 2, 0.007),
        new THREE.MeshStandardMaterial({
            map: sampleMap,
            bumpMap: sampleMap,
            bumpScale: 0.0015,
            roughness: 0.81,
        })
    );
    powder.rotation.y = 0.34;
    // Powder accumulates in a cone until the ram compresses it level.
    const mound = new THREE.Mesh(
        new THREE.PlaneGeometry(0.23, 0.105, 18, 10).rotateX(-PI / 2),
        powder.material
    );
    const vertices = mound.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i) / 0.115,
            z = vertices.getZ(i) / 0.0525;
        const grain = 1 + 0.092 * sin(x * 27 + z * 59);
        vertices.setY(i, grain * (1 - x * x) * (1 - z * z));
    }
    mound.geometry.computeVertexNormals();
    mound.rotation.y = 0.34;
    scene.add(powder, mound);
    return (run, shaft) => {
        const { ram, feed, press, open, release, fold, powderDepth } = run;
        // Keep the free end clear of the coffee, even with the jaws extended.
        const base = 1.5 + 0.246 * fold;
        faces(open);
        const x = 0.127 + 0.058 * open;
        const gap = 0.125 * release;
        const block = tooling.put;
        for (const side of [-1, 1]) {
            // The fixed bushings in the lid carry two telescoping columns.
            shaft(
                basis,
                chrome,
                side * 0.181,
                (1.782 + base) / 2,
                -0.112,
                0.024,
                1.782 - base + 0.028
            );
            shaft(basis, copper, side * 0.181, base + 0.014, -0.112, 0.041, 0.051);
            block(basis, black, side * 0.181, base - 0.01, -0.022, 0.042, 0.029, 0.219);
            block(basis, copper, side * 0.181, base - 0.003, 0.084, 0.049, 0.019, 0.021);
            block(basis, chrome, side * (0.065 + gap), base - 0.006, 0, 0.129, 0.012, 0.134);
            block(basis, black, side * (0.065 + gap), base - 0.015, 0.065, 0.122, 0.01, 0.012);
            block(basis, red, side * (0.065 + gap), base - 0.014, 0.072, 0.084, 0.004, 0.002);

            // Precision slides run beneath the two halves of the bed.
            block(basis, copper, side * 0.165, base - 0.012, -0.058, 0.115, 0.014, 0.017);
            block(basis, chrome, side * 0.165, base - 0.012, 0.051, 0.115, 0.014, 0.017);
            const wall = 0.255 * (1 - fold) + 0.002;
            block(basis, chrome, side * x, base + wall / 2, 0, 0.017, wall, 0.142);
            block(basis, black, side * x, base + wall / 2, 0.073, 0.014, wall, 0.006);
            block(basis, copper, side * x, base + wall * 0.81, 0.077, 0.018, 0.028, 0.004);
            block(basis, red, side * x, base + wall * 0.81, 0.08, 0.007, 0.019, 0.004);
        }
        // The block emerges with the logo facing the operator.
        block(basis, chrome, 0, ram + 0.007, 0, 0.235, 0.014, 0.112);
        block(basis, black, 0, ram + 0.018, 0, 0.254, 0.009, 0.136);
        block(basis, copper, 0, ram + 0.026, 0, 0.216, 0.008, 0.095);
        block(basis, red, 0, ram + 0.017, 0.069, 0.132, 0.004, 0.002);
        // A dark dosing port under the retracting ram.
        shaft(basis, black, 0, ram - 0.0005, 0, 0.056, 0.002);
        tooling.commit();
        powder.visible = feed > 0.002 && press < 0.97;
        powder.position.y = 1.5 + powderDepth * 0.5;
        powder.scale.y = Math.max(0.001, powderDepth);
        mound.position.y = 1.5 + powderDepth;
        mound.visible = powder.visible && feed < 0.977;
        mound.scale.y = 0.023 * smoothstep(feed, 0.001, 0.067) * (1 - smoothstep(feed, 0.65, 0.98));
    };
}

function reader(scene, scanners) {
    // Wrap a thin, scattered line around the near wall of each cell.
    const power = { value: 0 };
    const light = new THREE.ShaderMaterial({
        uniforms: { power },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
            varying vec2 cell;
            void main(){
                cell=uv;
                gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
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
        2
    );
    return (run, shaft) => {
        const { probe, sweep, scan, aliquot } = run;
        beam.mesh.visible = scan > 0.002;
        power.value = scan;
        for (let i = 0; i < scanners.length; i++) {
            const basis = scanners[i];
            const angle = -PI * 0.5 + (1 - sweep) * (i ? 1 : -1) * PI * 0.75;
            const x = cos(angle) * 0.17,
                z = -sin(angle) * 0.17;
            shaft(basis, copper, 0, 0.557, 0, 0.102, 0.043);
            shaft(basis, chrome, x / 2, 0.56, z / 2, 0.036, 0.17, PI / 2, angle);
            shaft(basis, black, x, 0.55, z, 0.065, 0.084);
            shaft(basis, copper, x, 0.512 - 0.039 * probe, z, 0.028, 0.025 + 0.078 * probe);
            shaft(basis, chrome, x, 0.489 - 0.051 * probe, z, 0.012, 0.031);
            // The paired cells receive the sample and the reference.
            const h = 0.002 + aliquot * 0.122;
            shaft(basis, i ? 0x7c3513 : 0x56230a, 0, 0.278 + h * 0.5, 0.17, 0.081, h);
            shaft(basis, 0xe6a86a, 0, 0.278 + h, 0.17, 0.082, 0.003);
            const y = 0.292 + 0.106 * run.scanHeight;
            beam.put(basis, 0xffffff, 0, y, 0.17, 0.093, 0.033, 0.093);
            for (const side of [-1, 1]) {
                shaft(basis, chrome, side * 0.085, y, 0.17, 0.026, 0.032);
                shaft(basis, red, side * 0.068, y, 0.17, 0.015, 0.04, PI / 2);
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
        const { ram, phase, stage, time } = run;
        // During stirring and review all moving hardware is parked. Leave
        // its instance buffers untouched while the liquid continues to move.
        const parked =
            stage === 'brief' || stage === 'mix' || stage === 'taste' || stage === 'decide';
        if (previousStage === stage && (parked || previousPhase === phase)) return;
        previousStage = stage;
        previousPhase = phase;
        press(run, shaft);
        shaft(null, chrome, 0, (1.815 + ram + 0.03) / 2, 0, 0.073, 1.815 - ram - 0.03);
        shaft(null, copper, 0, ram + 0.031, 0, 0.096, 0.011);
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
        shaft(null, red, -1.22, 1.09 - push('release', 0.31), 0.62, 0.079, 0.01);
        shaft(null, red, 5.51, 1.165 - push('analyse', 0.37), -2.54, 0.079, 0.01);
        shaft(null, red, 0.82, 1.29, -4.785 - push('brew', 0.07), 0.071, 0.01, 0, 0, PI / 2);
        rods.commit();
    };
}
