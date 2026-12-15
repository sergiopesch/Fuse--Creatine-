// Preparation line. Coordinates and dimensions are in metres. The collection
// vessel feeds the tumbler through a clear vacuum line over the work surface.
import { scale } from './pilot-scale.js';
import { movement } from './pilot-cycle.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const { sin, cos, PI } = Math;
const { smoothstep } = THREE.MathUtils;
const graphite = 0x292422,
    black = 0x130f0c,
    brass = 0xba855c,
    satin = 0xdbd7ce;
const red = 0xff4012,
    warm = 0xffdfad,
    ivory = 0xefe6d9;
const hopper = 3.75,
    mixer = 2.23;
const half = PI / 2;
// Display geometry for one virtual 3 g charge. The loose dose fills 4.4 mL.
// A low bed supports a small conical heap in the 35 mm weighing cup.
const doseVolume = 4.4e-6;
const floor = 1.215;
const panRadius = 0.0175;
const coneHeight = 0.0084;
const bedHeight = doseVolume / (PI * panRadius ** 2) - coneHeight / 3;
const outlet = 1.292;
const cellRadius = 0.019;
const cellFace = 2.716;
const axis = 1.492;

// Share static solids across both devices. Keeping them in the room's
// depth-aware still pass lets compact devices redraw only the moving parts.
function hardware(scene) {
    const shapes = {
        box: new THREE.BoxGeometry(),
        soft: new RoundedBoxGeometry(1, 1, 1, 1, 0.06),
        tube: new THREE.CylinderGeometry(0.5, 0.5, 1, 32),
        hoop: new THREE.TorusGeometry(0.5, 0.014, 5, 48),
        funnel: new THREE.CylinderGeometry(0.5, 0.12, 1, 32),
    };
    const finishes = {
        metal: new THREE.MeshStandardMaterial({ metalness: 0.72, roughness: 0.24 }),
        coat: new THREE.MeshStandardMaterial({ metalness: 0.26, roughness: 0.37 }),
        lamp: new THREE.MeshBasicMaterial({ toneMapped: false }),
        glass: new THREE.MeshStandardMaterial({
            metalness: 0.58,
            roughness: 0.11,
            transparent: true,
            depthWrite: false,
            opacity: 0.29,
            envMapIntensity: 1.7,
        }),
    };
    const batches = new Map();
    const transform = new THREE.Object3D();
    function part(shape, finish, tint, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
        const key = shape + finish;
        if (!batches.has(key)) batches.set(key, { shape, finish, instances: [] });
        transform.position.set(x, y, z);
        transform.rotation.set(rx, ry, rz, 'YXZ');
        transform.scale.set(w, h, d);
        transform.updateMatrix();
        batches.get(key).instances.push([transform.matrix.clone(), new THREE.Color(tint)]);
    }
    function assemble() {
        for (const { shape, finish, instances } of batches.values()) {
            const mesh = new THREE.InstancedMesh(shapes[shape], finishes[finish], instances.length);
            instances.forEach(([matrix, color], i) => {
                mesh.setMatrixAt(i, matrix);
                mesh.setColorAt(i, color);
            });
            mesh.castShadow = mesh.receiveShadow = finish === 'metal' || finish === 'coat';
            mesh.userData.backdrop = finish !== 'glass';
            mesh.matrixAutoUpdate = false;
            scene.add(mesh);
        }
    }
    return { part, assemble, finishes };
}

// Engraved plates and readouts share one atlas. Update only when the reported
// setting or status changes, never at the renderer's frame rate.
function plaques(scene, part) {
    const atlas = document.createElement('canvas');
    atlas.width = 512;
    atlas.height = 6 * 80;
    const ctx = atlas.getContext('2d');
    const texture = new THREE.CanvasTexture(atlas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const panels = [
        ['grain', 'Raw ingredients', 'µm', hopper, 1.064, 2.481, PI],
        ['blend', 'Blending', 's', mixer, 1.064, 2.481, PI],
        ['press', 'Compaction', 'MPa', 0.23, 1.084, 1.226, 0.23],
        ['heat', 'Temperature', '°C', 0, 1.069, -4.692, 0],
        ['stir', 'Mixing', 'rpm', 1.04, 1.084, -0.62, 2.11],
        ['assay', 'Analysis', 'mg', 5.45, 1.07, -2.927, -half],
    ];
    const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
    const mesh = new THREE.InstancedMesh(
        geo,
        new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
        panels.length
    );
    // Each individual sign uses its own strip of the atlas.
    mesh.material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace(
            '#include <uv_vertex>',
            `
            #include <uv_vertex>
            vMapUv.y = (vMapUv.y*.94 + .03 + 5. - float(gl_InstanceID)) / 6.;
        `
        );
    };
    const obj = new THREE.Object3D();
    panels.forEach(([, , , x, y, z, angle], i) => {
        const w = i >= 2 && i !== 3 ? 0.315 : 0.35;
        const tilt = -0.36;
        part('soft', 'metal', graphite, x, y, z, w + 0.018, w * 0.156 + 0.015, 0.048, tilt, angle);
        obj.position.set(x, y, z);
        obj.rotation.set(tilt, angle, 0, 'YXZ');
        obj.translateZ(0.025);
        obj.scale.set(w, w * 0.156, 1);
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
    });
    scene.add(mesh);
    const last = [];
    return ({ settings, completed, active, sample }, cycle) => {
        for (let i = 0; i < panels.length; i++) {
            const [key, caption, unit] = panels[i];
            const live = active === key;
            const ink = live ? '#ff5229' : i < completed ? '#9adcbe' : '#b99f87';
            const value =
                key === 'assay'
                    ? completed === 6
                        ? Math.round(sample.residue)
                        : '—'
                    : settings[key];
            const reading =
                key === 'grain' && (live || completed)
                    ? (cycle.pan * 3).toFixed(2) + ' g'
                    : key === 'blend' && live
                      ? Math.round(settings.blend * cycle.spin) + ' s'
                      : value + ' ' + unit;
            const code = ink + reading;
            if (last[i] === code) continue;
            last[i] = code;
            ctx.save();
            ctx.translate(0, i * 80);
            ctx.fillStyle = '#181614';
            ctx.fillRect(0, 0, 512, 80);
            ctx.fillStyle = ink;
            ctx.fillRect(9, 14, 5, 52);
            ctx.font = '600 31px monospace';
            ctx.fillText('0' + (i + 1), 28, 51);
            ctx.fillStyle = '#fbf3ea';
            ctx.font = '600 31px sans-serif';
            ctx.fillText(caption, 84, 51, 238);
            ctx.textAlign = 'right';
            ctx.fillStyle = ink;
            ctx.font = '600 33px monospace';
            ctx.fillText(reading, 493, 51, 153);
            ctx.restore();
            texture.needsUpdate = true;
        }
    };
}

// A powder bed viewed through the rotating sight glass. Tilt is the free
// surface's angle of repose. The wall carries a thin layer up the side,
// while grains at the surface slip back towards the low edge.
function bed(scene) {
    const uniforms = { fill: { value: 0 }, angle: { value: 0 }, speed: { value: 0 } };
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `
            varying vec2 p;
            void main(){
                p = position.xy;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
            }`,
        fragmentShader: `
            varying vec2 p;
            uniform float fill, angle, speed;
            float fleck(vec2 uv){
                vec2 cell = floor(uv);
                return fract(sin(dot(cell,vec2(45.52,76.3)))*523.2);
            }
            void main(){
                float r = length(p);
                float rise = .40*speed;
                float slope = rise + .03*sin(angle*4.)*speed;
                vec2 q = mat2(cos(slope),-sin(slope),sin(slope),cos(slope))*p;
                float wave = .034*speed*sin(11.*q.x + angle*3.);
                // 38 mm bore, 10 mm deep. The final chord subtends
                // 39% of the cell. Interpolate area as powder arrives.
                float level = -1. + pow(fill,.696)*.824 + wave;
                float depth = level - q.y;
                float carried = smoothstep(.84,.99,r) * speed * smoothstep(.2,.93,p.x);
                if(depth < -carried*.6) discard;
                float a = -angle*(1.-.8*exp(-4.*abs(depth)));
                vec2 grain = mat2(cos(a),-sin(a),sin(a),cos(a))*p;
                float v = fleck(grain*101.);
                float lit = (.68+.29*v+.13*exp(-10.*abs(depth)))*(1.-.31*r*r);
                vec3 color = vec3(1.,.844,.63) * lit;
                gl_FragColor = vec4(color,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 48), material);
    mesh.scale.setScalar(cellRadius);
    mesh.position.set(mixer, axis, cellFace);
    mesh.rotation.y = PI;
    scene.add(mesh);
    return (level, angle, speed) => {
        mesh.visible = level > 0.001;
        uniforms.fill.value = level;
        uniforms.angle.value = angle;
        uniforms.speed.value = speed;
    };
}

// Grains are tracers, enlarged for visibility. Use a fixed, repeatable
// distribution and solve the free fall in the weighing vessel analytically.
function traces(scene, path) {
    const count = 112;
    const mesh = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1, 0),
        new THREE.MeshBasicMaterial(),
        count
    );
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(3, 1.5, 2.87), 1.12);
    const offsets = [];
    for (let i = 0; i < count; i++) {
        const r = Math.sqrt((i * 0.618033) % 1);
        offsets.push([r * cos(i * 2.4), r * sin(i * 2.4), 0.75 + 0.46 * ((i * 0.373) % 1)]);
        mesh.setColorAt(i, new THREE.Color(i % 4 ? 0xffeee0 : 0xe8c397));
    }
    scene.add(mesh);
    const pos = new THREE.Vector3(),
        matrix = new THREE.Matrix4();
    return (dosing, filling, size, level) => {
        const pouring = dosing > 0.245 && dosing < 0.84;
        mesh.visible = pouring || (filling > 0.232 && filling < 0.58);
        if (!mesh.visible) return;
        let n = 0;
        for (let i = 0; i < count; i++) {
            const [x, z, scatter] = offsets[i];
            if (pouring) {
                const fall = ((dosing - 0.245) * 4 + (i * 0.125) / count) % 0.125;
                const emitted = dosing - fall / 4;
                const y = outlet - 0.08 * fall - (scale.gravity * fall * fall) / 2;
                if (
                    emitted < 0.245 ||
                    emitted > 0.8 ||
                    y < floor + (bedHeight + coneHeight) * level
                )
                    continue;
                const spread = 0.0014 + 0.023 * fall;
                pos.set(hopper + x * spread, y, 2.87 + z * spread);
            } else {
                const distance = (filling - 0.232) * 5 - (i / count) * 0.685;
                if (distance < 0 || distance > 1) continue;
                path.getPointAt(distance, pos);
                pos.z += z * 0.0023;
                pos.y += x * 0.002;
            }
            const radius = size * scatter;
            matrix.makeScale(radius, radius, radius).setPosition(pos);
            mesh.setMatrixAt(n++, matrix);
        }
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
    };
}

export function createEquipment(scene) {
    const { part, assemble, finishes } = hardware(scene);
    const box = (tint, x, y, z, w, h, d, finish = 'metal', rz = 0) =>
        part('box', finish, tint, x, y, z, w, h, d, 0, 0, rz);
    const soft = (tint, x, y, z, w, h, d, finish = 'coat') =>
        part('soft', finish, tint, x, y, z, w, h, d);
    const cylinder = (tint, x, y, z, diameter, height, finish = 'metal', angle = 0) =>
        part('tube', finish, tint, x, y, z, diameter, height, diameter, angle);
    const rim = (tint, x, y, z, diameter, finish = 'metal', angle = 0) =>
        part('hoop', finish, tint, x, y, z, diameter, diameter, diameter, angle);
    // Twin-sided cabinetry. The aisle side is the operator's side (-Z).
    box(black, 3.025, 0.516, 2.94, 2.96, 0.974, 0.803);
    box(0xaa927d, 3.025, 0.972, 2.94, 3.05, 0.094, 0.92);
    box(satin, 3.025, 1.016, 2.94, 3.05, 0.008, 0.924);
    for (const side of [-1, 1]) {
        for (const y of [0.089, 0.911])
            box(red, 3.025, y, 2.94 + side * 0.407, 2.98, 0.016, 0.018, 'lamp');
        for (let n = 0; n < 4; n++) {
            const x = 1.906 + n * 0.746;
            box(n % 2 ? 0xb19a86 : 0xa28b79, x, 0.496, 2.94 + side * 0.413, 0.737, 0.762, 0.045);
            box(graphite, x, 0.802, 2.94 + side * 0.438, 0.282, 0.049, 0.015);
            box(satin, x, 0.814, 2.94 + side * 0.448, 0.28, 0.014, 0.022);
        }
    }
    for (const x of [hopper, mixer]) {
        soft(graphite, x, 1.059, 2.908, 0.795, 0.078, 0.698);
        soft(satin, x, 1.1, 2.908, 0.788, 0.019, 0.692, 'metal');
        // The servo drive and ports are visible from the entry.
        soft(graphite, x, 1.327, 3.116, 0.37, 0.435, 0.18);
        soft(0xb55734, x, 1.327, 3.206, 0.365, 0.415, 0.019, 'metal');
        for (let i = 0; i < 10; i++) box(black, x, 1.282 + i * 0.02, 3.217, 0.203, 0.005, 0.007);
        box(red, x, 1.163, 3.217, 0.27, 0.005, 0.006, 'lamp');
        for (const s of [-1, 1]) {
            cylinder(brass, x + s * 0.156, 1.51, 3.217, 0.012, 0.008, 'metal', half);
            cylinder(brass, x + s * 0.156, 1.15, 3.217, 0.012, 0.008, 'metal', half);
        }
        // Run switches at the reachable lip, aligned to the technician's hand.
        soft(graphite, x + 0.31, 1.071, 2.547, 0.097, 0.102, 0.138);
        cylinder(black, x + 0.31, 1.125, 2.543, 0.064, 0.017);
        cylinder(satin, x + 0.31, 1.136, 2.543, 0.051, 0.015);
        rim(warm, x + 0.31, 1.144, 2.543, 0.046, 'lamp', half);
    }
    const labels = plaques(scene, part);

    // Differential balance on a decoupled base. A clear draft shield
    // surrounds the feed nozzle, cup, and the vacuum pickup at the rim.
    const z = 2.87;
    cylinder(black, hopper, 1.117, z, 0.256, 0.015);
    cylinder(satin, hopper, 1.148, z, 0.235, 0.049);
    cylinder(graphite, hopper, 1.174, z, 0.223, 0.012);
    rim(warm, hopper, 1.18, z, 0.183, 'lamp', half);
    cylinder(brass, hopper, 1.19, z, 0.077, 0.02);
    cylinder(graphite, hopper, 1.203, z, 0.066, 0.008);
    cylinder(satin, hopper, floor - 0.004, z, 0.054, 0.008);
    cylinder(0xc4d4d8, hopper, floor + 0.012, z, 0.037, 0.024, 'glass');
    rim(satin, hopper, floor + 0.024, z, 0.037, 'metal', half);
    cylinder(0xd6eaff, hopper, 1.27, z, 0.166, 0.18, 'glass');
    rim(satin, hopper, 1.36, z, 0.166, 'metal', half);
    for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        const x = hopper + side * 0.147;
        cylinder(graphite, x, 1.127, z, 0.047, 0.035);
        cylinder(brass, x, 1.147, z, 0.033, 0.007);
        cylinder(satin, x, 1.324, z, 0.022, 0.355);
        cylinder(black, x, 1.51, z, 0.038, 0.077);
        cylinder(brass, x, 1.553, z, 0.039, 0.009);
        cylinder(graphite, x, 1.573, z, 0.028, 0.032);
        soft(satin, x, 1.506, z, 0.046, 0.048, 0.131);
        cylinder(brass, x, 1.506, z - 0.068, 0.019, 0.007, 'metal', half);
    }
    soft(satin, hopper, 1.488, z, 0.309, 0.028, 0.086);
    soft(graphite, hopper, 1.472, z + 0.115, 0.128, 0.094, 0.137);
    cylinder(graphite, hopper, outlet + 0.017, z, 0.012, 0.034);
    cylinder(brass, hopper, 1.338, z, 0.037, 0.033);
    cylinder(black, hopper, 1.365, z, 0.063, 0.028);
    rim(warm, hopper, 1.351, z, 0.052, 'lamp', half);
    part('funnel', 'metal', satin, hopper, 1.426, z, 0.207, 0.094, 0.207);
    cylinder(graphite, hopper, 1.488, z, 0.217, 0.03);
    cylinder(0xe4ebee, hopper, 1.571, z, 0.192, 0.14, 'glass');
    rim(satin, hopper, 1.517, z, 0.193, 'metal', half);
    cylinder(brass, hopper, 1.639, z, 0.203, 0.012);
    cylinder(satin, hopper, 1.65, z, 0.21, 0.016);
    cylinder(graphite, hopper, 1.665, z, 0.09, 0.014);
    cylinder(brass, hopper, 1.685, z, 0.034, 0.027);
    for (let n = 0; n < 11; n++) {
        box(
            n % 5 ? ivory : red,
            hopper - 0.031,
            1.518 + n * 0.01,
            z - 0.092,
            n % 5 ? 0.008 : 0.015,
            0.001,
            0.003,
            'lamp'
        );
    }

    // The guarded drive surrounds a shallow removable sample cartridge.
    // Only the bore holds powder. The outer annulus indexes each revolution.
    soft(graphite, mixer, 1.152, 2.92, 0.465, 0.086, 0.397);
    soft(satin, mixer, 1.33, 2.945, 0.267, 0.292, 0.166);
    for (const side of [-1, 1]) {
        box(brass, mixer + side * 0.154, 1.321, 2.919, 0.034, 0.275, 0.131, 'metal', -side * 0.29);
        cylinder(graphite, mixer + side * 0.195, 1.2, 2.781, 0.036, 0.013, 'metal', half);
    }
    const ax = (tint, depth, w, h, finish = 'metal') =>
        cylinder(tint, mixer, axis, depth, w, h, finish, half);
    ax(graphite, 2.93, 0.238, 0.235);
    ax(satin, 2.803, 0.262, 0.081);
    ax(0x49342c, 2.754, 0.229, 0.03, 'coat');
    ax(black, 2.737, 0.132, 0.012);
    ax(brass, 2.729, 0.071, 0.008);
    ax(black, 2.723, 0.045, 0.007);
    ax(0xd9eff5, cellFace - 0.006, 0.046, 0.002, 'glass');
    ax(brass, cellFace - 0.002, 0.005, 0.01);
    ax(0xd9eff5, 2.686, 0.246, 0.004, 'glass');
    rim(brass, mixer, axis, 2.742, 0.253);
    rim(warm, mixer, axis, 2.728, 0.149, 'lamp');
    rim(satin, mixer, axis, 2.707, 0.045);
    rim(satin, mixer, axis, 2.684, 0.247);
    for (let n = 0; n < 36; n++) {
        const theta = (n * PI) / 18;
        const x = mixer + 0.092 * cos(theta),
            y = axis + 0.092 * sin(theta);
        box(n % 9 ? satin : red, x, y, 2.738, n % 3 ? 0.006 : 0.014, 0.0018, 0.002, 'metal', theta);
        if (n % 6 === 0)
            cylinder(
                brass,
                mixer + 0.109 * cos(theta),
                axis + 0.109 * sin(theta),
                2.715,
                0.009,
                0.061,
                'metal',
                half
            );
    }
    cylinder(brass, mixer, 1.615, 2.815, 0.043, 0.038);
    cylinder(graphite, mixer, 1.638, 2.815, 0.037, 0.012);

    // Compression fittings follow the three-dimensional tangent. A second
    // outlet below the motor routes the blended charge under the bench.
    const line = new THREE.CatmullRomCurve3(
        [
            [hopper - panRadius, floor + 0.004, z],
            [3.42, floor + 0.004, z],
            [3.17, 1.249, z],
            [3.04, 1.4, z],
            [2.957, 1.636, z],
            [2.811, 1.71, z],
            [2.34, 1.712, 2.815],
            [mixer, 1.645, 2.815],
        ].map(v => new THREE.Vector3(...v))
    );
    const hose = new THREE.Mesh(new THREE.TubeGeometry(line, 60, 0.005, 8, false), finishes.glass);
    scene.add(hose);
    const up = new THREE.Vector3(0, 1, 0);
    for (const distance of [0.006, 0.036, 0.167, 0.41, 0.582, 0.766, 0.916, 0.992]) {
        const pos = line.getPointAt(distance),
            dir = line.getTangentAt(distance);
        const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
        const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
        part('tube', 'metal', brass, pos.x, pos.y, pos.z, 0.019, 0.016, 0.019, e.x, e.y, e.z);
    }
    for (const distance of [0.17, 0.43]) {
        const pos = line.getPointAt(distance);
        const base = pos.x > 3.352 ? 1.1095 : 1.02;
        cylinder(graphite, pos.x, base + 0.006, z, 0.062, 0.012);
        cylinder(satin, pos.x, (base + pos.y) / 2, z, 0.012, pos.y - base);
        cylinder(black, pos.x, pos.y, z, 0.023, 0.026, 'metal', half);
    }
    cylinder(satin, mixer, 1.267, 2.809, 0.014, 0.218);
    cylinder(brass, mixer, 1.218, 2.809, 0.025, 0.035);
    cylinder(graphite, mixer, 1.202, 2.809, 0.032, 0.017);

    // Reference standards sit in fitted rails on the work surface.
    for (const x of [4.339, 1.733]) {
        soft(graphite, x, 1.036, 3.033, 0.201, 0.032, 0.114);
        for (const s of [-1, 1]) {
            const cx = x + s * 0.044,
                h = s < 0 ? 0.109 : 0.138;
            cylinder(0xcce1ea, cx, 1.052 + h / 2, 3.033, 0.064, h, 'glass');
            cylinder(ivory, cx, 1.052 + h * 0.27, 3.033, 0.059, h * 0.54, 'coat');
            cylinder(graphite, cx, 1.052 + h, 3.033, 0.067, 0.014);
            rim(brass, cx, 1.045 + h, 3.033, 0.067, 'metal', half);
            box(red, cx, 1.084, 3.002, 0.03, 0.004, 0.002, 'lamp');
        }
    }
    assemble();

    const response = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.5, 0.5, 0.005, 24),
        new THREE.MeshBasicMaterial({ toneMapped: false }),
        3
    );
    const placement = new THREE.Matrix4(),
        status = new THREE.Color();
    response.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(response);
    const powder = new THREE.MeshStandardMaterial({ roughness: 0.98, color: ivory });
    function contents(x, radius, cone = false) {
        const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(cone ? 0 : radius, radius, 1, 28),
            powder
        );
        mesh.position.set(x, 0, z);
        scene.add(mesh);
        return (bottom, depth) => {
            mesh.visible = depth > 0.0001;
            mesh.position.y = bottom + depth * 0.5;
            mesh.scale.y = depth;
        };
    }
    const supply = contents(hopper, 0.089),
        pan = contents(hopper, panRadius),
        pile = contents(hopper, panRadius, true);
    const rotor = new THREE.Group();
    rotor.position.set(mixer, axis, cellFace);
    const vanes = new THREE.InstancedMesh(
        new RoundedBoxGeometry(1, 1, 1, 1, 0.08),
        finishes.metal,
        8
    );
    const partMatrix = new THREE.Object3D();
    for (let i = 0; i < 8; i++) {
        const theta = i * half;
        const blade = i < 4;
        const r = blade ? 0.01 : 0.048;
        partMatrix.position.set(r * cos(theta), r * sin(theta), blade ? 0 : -0.003);
        partMatrix.rotation.z = theta + (blade ? 0.15 : 0);
        if (blade) partMatrix.scale.set(0.017, 0.0014, 0.007);
        else partMatrix.scale.set(0.034, 0.009, 0.006);
        partMatrix.updateMatrix();
        vanes.setMatrixAt(i, partMatrix.matrix);
        vanes.setColorAt(i, new THREE.Color(i % 4 === 0 ? red : satin));
    }
    rotor.add(vanes);
    scene.add(rotor);
    const grains = traces(scene, line),
        churn = bed(scene);
    const triggers = [
        [hopper + 0.31, 1.144, 2.543, 'grain', 0.21],
        [mixer + 0.31, 1.144, 2.543, 'blend', 0.21],
        [-1.22, 1.095, 0.62, 'press', 0.31],
    ];
    return {
        update(time, state) {
            if (!state) return;
            const cycle = movement(state);
            labels(state, cycle);
            const { active, phase, completed, settings } = state;
            triggers.forEach(([x, y, z, key, when], i) => {
                const on = active === key;
                const push = on ? 1 - smoothstep(Math.abs(phase - when), 0.012, 0.055) : 0;
                const diameter = i === 2 ? 0.052 : 0.042;
                response.setMatrixAt(
                    i,
                    placement
                        .makeScale(diameter, 1, diameter)
                        .setPosition(x, y - 0.0025 + 0.004 * (1 - push), z)
                );
                response.setColorAt(
                    i,
                    status.setHex(
                        on && phase >= when - 0.013 ? red : i < completed ? 0x95d9bc : graphite
                    )
                );
            });
            response.instanceMatrix.needsUpdate = response.instanceColor.needsUpdate = true;
            const dosing = active === 'grain' ? phase : completed >= 1 ? 1 : 0;
            const filling = active === 'blend' ? phase : completed >= 2 ? 1 : 0;
            const { dose, pan: mass, drum, angle, speed } = cycle;
            supply(1.503, 0.078 - (doseVolume * dose) / (PI * 0.089 ** 2));
            pan(floor, bedHeight * mass);
            pile(floor + bedHeight * mass, coneHeight * mass);
            grains(dosing, filling, 0.00038 + 0.00000125 * settings.grain, mass);
            rotor.rotation.z = -angle;
            churn(drum, angle, speed);
        },
    };
}
