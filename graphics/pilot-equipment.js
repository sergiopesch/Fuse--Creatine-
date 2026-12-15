// Preparation line. Coordinates and dimensions are in metres. The collection
// vessel feeds the tumbler through a clear vacuum line over the work surface.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const { sin, cos, PI } = Math;
const { smoothstep, clamp } = THREE.MathUtils;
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
        const w = i >= 2 && i !== 3 ? 0.42 : 0.52;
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
    return ({ settings, completed, active, sample }) => {
        for (let i = 0; i < panels.length; i++) {
            const [key, caption, unit] = panels[i];
            const live = active === key;
            const ink = live ? '#ff5229' : i < completed ? '#9adcbe' : '#b99f87';
            const value =
                key === 'assay'
                    ? live || completed === 6
                        ? Math.round(sample.residue)
                        : '—'
                    : settings[key];
            const code = ink + value;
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
            ctx.fillText(value + ' ' + unit, 493, 51, 153);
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
                float level = -.999 + fill*.88 + wave;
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
    mesh.scale.setScalar(0.209);
    mesh.position.set(mixer, 1.492, 2.716);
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
    const count = 192;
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
            const [x, z, scale] = offsets[i];
            if (pouring) {
                const fall = ((dosing - 0.245) * 4 + (i * 0.192) / 192) % 0.192;
                const emitted = dosing - fall / 4;
                const y = 1.406 - 0.27 * fall - 4.905 * fall * fall;
                if (emitted < 0.245 || emitted > 0.8 || y < 1.177 + 0.117 * level) continue;
                const spread = 0.012 + 0.112 * fall;
                pos.set(hopper + x * spread, y, 2.87 + z * spread);
            } else {
                const distance = (filling - 0.232) * 5 - i / 280;
                if (distance < 0 || distance > 1) continue;
                path.getPointAt(distance, pos);
                pos.z += z * 0.019;
                pos.y += x * 0.017;
            }
            const radius = size * scale;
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
        soft(graphite, x, 1.059, 2.908, 1.085, 0.078, 0.748);
        soft(satin, x, 1.1, 2.908, 1.068, 0.019, 0.735, 'metal');
        // The servo drive and ports are visible from the entry.
        soft(graphite, x, 1.337, 3.14, 0.586, 0.46, 0.18);
        soft(0xb55734, x, 1.343, 3.229, 0.602, 0.447, 0.055, 'metal');
        for (let i = 0; i < 10; i++) box(black, x, 1.282 + i * 0.02, 3.259, 0.29, 0.006, 0.009);
        box(red, x, 1.163, 3.259, 0.444, 0.013, 0.012, 'lamp');
        for (const s of [-1, 1]) {
            cylinder(brass, x + s * 0.248, 1.523, 3.259, 0.024, 0.008, 'metal', half);
            cylinder(brass, x + s * 0.248, 1.15, 3.259, 0.024, 0.008, 'metal', half);
        }
        // Run switches at the reachable lip, aligned to the technician's hand.
        soft(graphite, x + 0.31, 1.071, 2.547, 0.165, 0.102, 0.115);
        cylinder(black, x + 0.31, 1.125, 2.543, 0.11, 0.017);
        cylinder(satin, x + 0.31, 1.136, 2.543, 0.1, 0.015);
        rim(warm, x + 0.31, 1.144, 2.543, 0.087, 'lamp', half);
    }
    const labels = plaques(scene, part);

    // Ceramic weighing pan, fluted dosing gate, split stainless hopper.
    const z = 2.87;
    cylinder(brass, hopper, 1.127, z, 0.365, 0.034);
    cylinder(graphite, hopper, 1.149, z, 0.313, 0.016);
    cylinder(satin, hopper, 1.167, z, 0.287, 0.024);
    cylinder(0xc4d4d8, hopper, 1.249, z, 0.271, 0.146, 'glass');
    rim(satin, hopper, 1.32, z, 0.27, 'metal', half);
    for (let n = 0; n <= 8; n++) {
        box(
            ivory,
            hopper - 0.083,
            1.193 + n * 0.014,
            2.761,
            n % 4 ? 0.012 : 0.024,
            0.0018,
            0.002,
            'lamp'
        );
    }
    for (const side of [-1, 1]) {
        const x = hopper + side * 0.231;
        cylinder(brass, x, 1.146, 2.966, 0.099, 0.08);
        cylinder(satin, x, 1.484, 2.966, 0.048, 0.638);
        cylinder(black, x, 1.718, 2.966, 0.059, 0.117);
        soft(ivory, x, 1.812, 2.914, 0.088, 0.086, 0.237);
    }
    cylinder(graphite, hopper, 1.416, z, 0.062, 0.021);
    cylinder(brass, hopper, 1.446, z, 0.094, 0.054);
    cylinder(black, hopper, 1.469, z, 0.118, 0.018);
    rim(warm, hopper, 1.431, z, 0.094, 'lamp', half);
    part('funnel', 'metal', satin, hopper, 1.558, z, 0.414, 0.169, 0.414);
    cylinder(graphite, hopper, 1.647, z, 0.434, 0.034);
    cylinder(0xe4ebee, hopper, 1.77, z, 0.405, 0.223, 'glass');
    rim(satin, hopper, 1.679, z, 0.406, 'metal', half);
    rim(brass, hopper, 1.853, z, 0.406, 'metal', half);
    cylinder(satin, hopper, 1.891, z, 0.44, 0.039);
    cylinder(graphite, hopper, 1.919, z, 0.239, 0.025);
    cylinder(brass, hopper, 1.949, z, 0.081, 0.048);
    for (let n = 0; n < 15; n++) {
        const angle = (n - 7) * 0.028;
        box(
            n % 7 ? ivory : red,
            hopper + sin(angle) * 0.207,
            1.76,
            z - cos(angle) * 0.207,
            0.002,
            n % 7 ? 0.024 : 0.045,
            0.003,
            'lamp'
        );
    }

    // Rotating drum with a transparent front guard and inspection lights.
    soft(graphite, mixer, 1.174, 2.906, 0.758, 0.122, 0.484);
    for (const s of [-1, 1]) {
        box(brass, mixer + s * 0.218, 1.288, 2.91, 0.061, 0.255, 0.299, 'metal', -s * 0.397);
        cylinder(black, mixer + s * 0.274, 1.42, z, 0.091, 0.062, 'metal', half);
        cylinder(satin, mixer + s * 0.274, 1.42, z - 0.035, 0.054, 0.028, 'metal', half);
    }
    const ax = (tint, depth, w, h, finish = 'metal') =>
        cylinder(tint, mixer, 1.492, depth, w, h, finish, half);
    ax(satin, 2.99, 0.517, 0.263);
    ax(graphite, 2.879, 0.492, 0.278);
    ax(0x8e7360, 2.785, 0.44, 0.11);
    ax(0x49342c, 2.743, 0.414, 0.018, 'coat');
    ax(0xd9eff5, 2.691, 0.434, 0.006, 'glass');
    ax(brass, 2.699, 0.072, 0.032);
    ax(graphite, 2.679, 0.041, 0.018);
    rim(brass, mixer, 1.492, 2.727, 0.506);
    rim(warm, mixer, 1.492, 2.705, 0.449, 'lamp');
    rim(satin, mixer, 1.492, 2.695, 0.475);
    for (let n = 0; n < 12; n++) {
        const theta = (n * PI) / 6;
        cylinder(
            graphite,
            mixer + 0.238 * cos(theta),
            1.492 + 0.238 * sin(theta),
            2.688,
            0.019,
            0.014,
            'metal',
            half
        );
    }
    cylinder(brass, mixer, 1.748, z, 0.11, 0.071);
    cylinder(graphite, mixer, 1.786, z, 0.14, 0.022);

    // The transfer line connects both units, with compression fittings at
    // each change of direction. Tracer positions follow arc length.
    const line = new THREE.CatmullRomCurve3(
        [
            [3.62, 1.207, z],
            [3.405, 1.207, z],
            [3.109, 1.284, z],
            [2.993, 1.54, z],
            [2.952, 1.76, z],
            [2.831, 1.852, z],
            [2.325, 1.859, z],
            [mixer, 1.79, z],
        ].map(v => new THREE.Vector3(...v))
    );
    const hose = new THREE.Mesh(new THREE.TubeGeometry(line, 60, 0.033, 10, false), finishes.glass);
    scene.add(hose);
    for (const distance of [0.011, 0.167, 0.44, 0.658, 0.9, 0.99]) {
        const pos = line.getPointAt(distance),
            dir = line.getTangentAt(distance);
        part(
            'tube',
            'metal',
            brass,
            pos.x,
            pos.y,
            pos.z,
            0.081,
            0.028,
            0.081,
            0,
            0,
            Math.atan2(-dir.x, dir.y)
        );
    }
    for (const x of [2.995, 3.429]) {
        cylinder(satin, x, 1.121, 2.944, 0.086, 0.194);
        cylinder(black, x, 1.205, 2.911, 0.091, 0.108, 'metal', half);
    }

    // Calibration standards and sealed reference cups.
    for (const [x, h] of [
        [4.357, 0.32],
        [4.221, 0.226],
        [1.754, 0.21],
        [1.62, 0.31],
    ]) {
        cylinder(0xb5dadd, x, 1.109 + h / 2, 3.007, 0.133, h, 'glass');
        cylinder(ivory, x, 1.109 + h * 0.27, 3.007, 0.123, h * 0.54, 'coat');
        cylinder(graphite, x, 1.112 + h, 3.007, 0.139, 0.033);
        rim(brass, x, 1.101 + h, 3.007, 0.14, 'metal', half);
        box(red, x, 1.151, 2.941, 0.045, 0.007, 0.005, 'lamp');
    }
    assemble();

    const response = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.037, 0.037, 0.005, 24),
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
            new THREE.CylinderGeometry(cone ? 0.001 : radius, radius, 1, 28),
            powder
        );
        mesh.position.set(x, 0, z);
        scene.add(mesh);
        return (bottom, depth) => {
            mesh.visible = depth > 0.0001;
            mesh.position.y = bottom + depth * 0.5;
            mesh.scale.y = Math.max(0.001, depth);
        };
    }
    const supply = contents(hopper, 0.193),
        pan = contents(hopper, 0.126),
        pile = contents(hopper, 0.123, true);
    const rotor = new THREE.Group();
    rotor.position.set(mixer, 1.492, 2.715);
    const vanes = new THREE.InstancedMesh(
        new RoundedBoxGeometry(1, 1, 1, 1, 0.08),
        finishes.metal,
        4
    );
    const partMatrix = new THREE.Object3D();
    for (let i = 0; i < 4; i++) {
        const theta = i * half;
        partMatrix.position.set(0.103 * cos(theta), 0.103 * sin(theta), 0);
        partMatrix.rotation.z = theta + 0.15;
        partMatrix.scale.set(0.184, 0.019, 0.021);
        partMatrix.updateMatrix();
        vanes.setMatrixAt(i, partMatrix.matrix);
        vanes.setColorAt(i, new THREE.Color(i === 0 ? red : satin));
    }
    rotor.add(vanes);
    scene.add(rotor);
    const grains = traces(scene, line),
        churn = bed(scene);
    const triggers = [
        [hopper + 0.31, 1.144, 2.543, 'grain', 0.21],
        [mixer + 0.31, 1.144, 2.543, 'blend', 0.21],
        [-1.22, 1.089, 0.62, 'press', 0.31],
    ];
    return {
        update(time, state) {
            if (!state) return;
            labels(state);
            const { active, phase, completed, settings } = state;
            triggers.forEach(([x, y, z, key, when], i) => {
                const on = active === key;
                const push = on ? 1 - smoothstep(Math.abs(phase - when), 0.012, 0.055) : 0;
                response.setMatrixAt(i, placement.makeTranslation(x, y - push * 0.004, z));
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
            const dose = smoothstep(dosing, 0.25, 0.825),
                charge = smoothstep(filling, 0.24, 0.416);
            const feed = smoothstep(filling, 0.43, 0.576);
            const mass = dose * (1 - charge);
            supply(1.662, 0.178 - 0.051 * dose);
            pan(1.177, 0.078 * mass);
            pile(1.177 + 0.078 * mass, 0.041 * mass);
            grains(dosing, filling, 0.0028 + 0.000018 * settings.grain, mass);
            const spin = clamp((filling - 0.485) / 0.489, 0, 1);
            const turns = 1.5 + 0.035 * settings.blend;
            const theta = 2 * PI * turns * smoothstep(spin, 0, 1);
            const speed = 4 * spin * (1 - spin);
            rotor.rotation.z = -theta;
            const transferred =
                active === 'press' ? smoothstep(phase, 0.017, 0.294) : completed >= 3 ? 1 : 0;
            churn(feed * (1 - transferred), theta, speed);
        },
    };
}
