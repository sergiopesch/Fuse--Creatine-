import * as THREE from 'three';

// Broken aggregate, board marks and shutter ties. Displace light across the
// concrete with the same relief as the albedo, at a fraction of a millimetre.
export function* concrete(painted, random) {
    const map = yield* painted(1024, 1024, function* (ctx, w, h) {
        ctx.fillStyle = '#99928b';
        ctx.fillRect(0, 0, w, h);
        const slab = document.createElement('canvas');
        for (let n = 8; n <= 1024; n *= 2) {
            slab.width = slab.height = n;
            const grain = slab.getContext('2d');
            const pixels = grain.createImageData(n, n);
            const a = pixels.data;
            for (let i = 0; i < a.length; i += 4) {
                if (i % 262144 === 0) yield;
                const value = 255 * random();
                a[i] = a[i + 1] = a[i + 2] = value;
                a[i + 3] = 255;
            }
            grain.putImageData(pixels, 0, 0);
            ctx.globalAlpha = n === 1024 ? 0.26 : 0.115;
            ctx.drawImage(slab, 0, 0, w, h);
            yield;
        }
        ctx.globalAlpha = 1;
        for (let i = 0; i < 390; i++) {
            ctx.fillStyle = random() > 0.55 ? '#422b1f15' : '#e4c5ae1c';
            ctx.fillRect(random() * w, random() * h, random() * 7, -random() * 190);
        }
        for (let i = 0; i < 3200; i++) {
            const x = random() * w,
                y = random() * h,
                r = random() ** 3 * 2.5 + 0.3;
            ctx.fillStyle = '#fff0e031';
            ctx.fillRect(x, y + 1, r, r);
            ctx.fillStyle = '#1c140e5b';
            ctx.fillRect(x, y, r, r);
        }
        for (let x = 0; x < w; x += 512) {
            ctx.fillStyle = '#34291ec7';
            ctx.fillRect(x, 0, 3, h);
            ctx.fillStyle = '#fff4dd55';
            ctx.fillRect(x + 3, 0, 2, h);
            for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 4; j++) {
                    const x1 = x + 72 + 368 * i,
                        y1 = 65 + j * 292;
                    const mark = ctx.createRadialGradient(x1, y1 - 2, 0, x1, y1, 12);
                    mark.addColorStop(0, '#19100b');
                    mark.addColorStop(0.6, '#473c32');
                    mark.addColorStop(0.71, '#c4bfb6');
                    mark.addColorStop(1, '#907a6800');
                    ctx.fillStyle = mark;
                    ctx.fillRect(x1 - 12, y1 - 12, 24, 24);
                }
            }
        }
        // Cast-in panels meet in shallow reveals. Bake the recesses into
        // the existing aggregate map instead of adding seams to the mesh.
        for (const [dx, dy] of [
            [w, 0],
            [0, h],
        ]) {
            const edge = ctx.createLinearGradient(0, 0, dx, dy);
            edge.addColorStop(0, '#24172777');
            edge.addColorStop(0.008, '#24172728');
            edge.addColorStop(0.042, '#24172700');
            edge.addColorStop(0.958, '#24172700');
            edge.addColorStop(0.992, '#24172728');
            edge.addColorStop(1, '#24172777');
            ctx.fillStyle = edge;
            ctx.fillRect(0, 0, w, h);
        }
        ctx.fillStyle = '#231913cc';
        ctx.fillRect(0, 0, w, 2);
    });
    return new THREE.MeshStandardMaterial({
        map,
        bumpMap: map,
        bumpScale: 0.0024,
        roughness: 0.88,
    });
}

// A small bent blade is shared by every leaf; random petioles, tilt and
// paired blades preserve a natural silhouette against the glazing.
export function blade() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
            [
                0, 0, 0, -0.39, 0.06, 0.24, 0, 0.16, 0.24, 0.39, 0.06, 0.24, -0.44, 0.04, 0.53, 0,
                0.19, 0.53, 0.44, 0.04, 0.53, 0, -0.12, 1,
            ],
            3
        )
    );
    geo.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 4, 7, 5, 5, 7, 6]);
    geo.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(
            [
                0.24, 0.35, 0.19, 0.8, 0.85, 0.67, 0.987, 1, 0.91, 0.53, 0.61, 0.45, 0.74, 0.75,
                0.68, 0.91, 0.99, 0.8, 0.58, 0.59, 0.46, 0.26, 0.44, 0.12,
            ],
            3
        )
    );
    geo.computeVertexNormals();
    return geo;
}

function wallType(scene) {
    // Hand-shaped racing lettering with bevelled returns and a subtle red halo.
    const outlines = [
        [
            [0, 0],
            [0.26, 0],
            [0.26, 0.38],
            [0.73, 0.38],
            [0.73, 0.6],
            [0.26, 0.6],
            [0.26, 0.75],
            [0.79, 0.75],
            [0.79, 1],
            [0.14, 1],
            [0, 0.87],
        ],
        [
            [0, 1],
            [0.25, 1],
            [0.25, 0.25],
            [0.54, 0.25],
            [0.54, 1],
            [0.8, 1],
            [0.8, 0.14],
            [0.66, 0],
            [0.14, 0],
            [0, 0.14],
        ],
        [
            [0, 0],
            [0.66, 0],
            [0.8, 0.14],
            [0.8, 0.48],
            [0.68, 0.6],
            [0.25, 0.6],
            [0.25, 0.75],
            [0.8, 0.75],
            [0.8, 1],
            [0.14, 1],
            [0, 0.86],
            [0, 0.49],
            [0.12, 0.37],
            [0.54, 0.37],
            [0.54, 0.24],
            [0, 0.24],
        ],
        [
            [0, 0.14],
            [0.14, 0],
            [0.8, 0],
            [0.8, 0.24],
            [0.25, 0.24],
            [0.25, 0.39],
            [0.72, 0.39],
            [0.72, 0.6],
            [0.25, 0.6],
            [0.25, 0.75],
            [0.8, 0.75],
            [0.8, 1],
            [0.14, 1],
            [0, 0.86],
        ],
    ];
    const letters = outlines.map(
        (outline, i) =>
            new THREE.Shape(
                outline.map(([x, y]) => new THREE.Vector2(x + i * 0.907 + y * 0.42 - 1.973, y))
            )
    );
    const geometry = new THREE.ExtrudeGeometry(letters, {
        depth: 0.093,
        bevelSegments: 2,
        bevelSize: 0.012,
        bevelThickness: 0.012,
    });
    const face = new THREE.MeshStandardMaterial({
        color: 0xed1805,
        emissive: 0xff2207,
        emissiveIntensity: 0.35,
        roughness: 0.57,
        metalness: 0.31,
    });
    const mesh = new THREE.Mesh(geometry, face);
    geometry.clearGroups();
    // The return and face share one continuous bevelled enamel finish.

    mesh.position.set(0, 2.37, -5.68);
    mesh.scale.set(0.842, 0.772, 1);
    mesh.castShadow = true;
    scene.add(mesh);

    // Bake the bounce of the individual channel letters, including the
    // narrow bright fringe where their light meets the rough concrete.
    const plate = document.createElement('canvas');
    plate.width = 768;
    plate.height = 288;
    const ctx = plate.getContext('2d');
    ctx.translate(384, 144);
    ctx.scale(160 * mesh.scale.x, -160 * mesh.scale.y);
    ctx.translate(0, -0.5);
    ctx.beginPath();
    for (const letter of letters) {
        const points = letter.getPoints();
        ctx.moveTo(points[0].x, points[0].y);
        for (const p of points) ctx.lineTo(p.x, p.y);
        ctx.closePath();
    }
    ctx.fillStyle = '#ff2c08';
    ctx.shadowColor = '#ff2c08';
    for (const blur of [62, 24, 7]) {
        ctx.shadowBlur = blur;
        ctx.fill();
    }
    const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(4.8, 1.8),
        new THREE.MeshBasicMaterial({
            map: new THREE.CanvasTexture(plate),
            color: 0xff3315,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            opacity: 0.61,
            toneMapped: false,
        })
    );
    halo.position.set(0, 2.756, -5.743);
    scene.add(halo);
    return mesh;
}

// x, z, height and diameter of the lamp in the opening shot, in metres.
export const benchLamp = [-3.3, 2.9, 2.18, 0.98];

export function buildArchitecture(scene, parts) {
    const { at, box, part, ring, tube, glow, stage, random } = parts;
    const plaster = 0xc7c1c1,
        black = 0x251912,
        bronze = 0xe4cfbc,
        copper = 0xd89960,
        halo = 0xffebce;
    const pi = Math.PI;
    const logo = wallType(scene);
    for (let i = -3; i <= 3; i++) {
        box(2 * i, 2.1, -5.91, 2, 4.2, 0.32, plaster, 'cement');
        box(2 * i, 2.061, -5.744, 2, 0.009, 0.011, 0x322924, 'cement');
    }

    box(0, 3.875, -5.51, 13.4, 0.65, 0.49, 0x9f9898, 'cement');
    box(0, 3.57, -5.365, 12.46, 0.025, 0.065, 0xff2f12, 'lit');
    glow(0, 3.51, -5.297, 13, 0.59, 0xff2c0f, 0.32);

    stage('roof');
    for (let x = -2; x <= 2; x++) {
        for (let z = -1; z <= 1; z++)
            box(2.85 * x, 4.31, 1 + 4.7 * z, 2.85, 0.23, 4.7, 0xb0abad, 'cement');
    }
    for (let z = -4; z <= 7; z += 3.25) {
        for (let j = -5; j <= 5; j++) {
            box(j * 1.17, 3.964, z + 0.217, 0.07, 0.163, 0.015, 0x574139, 'brass');
            box(j * 1.17, 3.97, z + 0.263, 0.018, 0.021, 0.139, 0x332923, 'steel');
        }
        box(0, 3.984, z, 13.25, 0.43, 0.42, plaster, 'cement');
        for (let k = -1; k <= 1; k += 2) {
            tube(0, 3.902, z + 0.308 * k, 0.047, 12.9, black, 'steel', 0, pi / 2);
        }
    }
    for (const side of [-1, 1]) {
        stage(side < 0 ? 'west' : 'east');
        at(6.5 * side, 0, (-side * pi) / 2);
        if (side === 1) {
            for (let i = -2; i <= 2; i++)
                box(i * 3.05, 2.1, -0.27, 3.05, 4.2, 0.3, 0x594134, 'cement');
        }
        box(0, 0.098, 0.05, 15, 0.21, 0.44, black, 'cement');
        box(0, 3.965, 0.05, 15, 0.535, 0.71, plaster, 'cement');
        box(0, 3.767, 0.435, 14, 0.023, 0.052, 0xff321c, 'lit');
        part('strip', 0, 3.768, 0.462, 14, 0.37, 1, 0xff2c08, 'glow');
        for (const z of [-5.48, 5.62]) {
            box(z * side, 1.89, 0.116, 0.4, 3.82, 0.4, plaster, 'cement');
            box(
                (z - 0.545 * Math.sign(z)) * side,
                3.5,
                0.114,
                1.53,
                0.245,
                0.402,
                plaster,
                'cement',
                0,
                0,
                side * Math.sign(z) * -0.51
            );
        }
        at();
    }

    // Glazed double doors and a recessed reception gallery behind the
    // entrance camera. Slats and door hardware share the room's batches.
    const foyer = stage('entry');
    const red = 0xff341d;
    const charcoal = 0x302925;
    const wood = 0xb17a58;
    const strip = (x, y, z, w, h, color) => part('strip', x, y, z, w, h, 1, color, 'glow');
    at(0, 6.05, pi);
    box(0, 3.76, 0, 13.1, 1.02, 0.52, plaster, 'cement');
    box(0, 3.24, 0, 13.1, 0.125, 0.48, black, 'steel');
    box(0, 3.28, 0.273, 13, 0.031, 0.035, red, 'lit');
    strip(0, 3.28, 0.3, 13, 0.45, red);
    box(0, 0.018, 0, 6.22, 0.036, 0.22, bronze, 'steel');
    for (const side of [-1, 1]) {
        const sx = x => side * x;
        box(sx(4.85), 1.58, 0, 3.55, 3.2, 0.35, charcoal);
        for (let i = 0; i < 24; i++) {
            box(sx(3.14 + i * 0.133), 1.641, 0.21, 0.071, 3.075, 0.08, wood);
        }
        box(sx(3.08), 1.58, 0.19, 0.086, 3.18, 0.2, bronze, 'steel');
        box(sx(4.74), 0.106, 0.258, 3.19, 0.025, 0.021, red, 'lit');
        strip(sx(4.74), 0.106, 0.274, 3.17, 0.23, red);
        // Full-height sidelights, overlight, pull bars and hinge plates.
        for (const x of [0.017, 0.95, 2.01, 3]) {
            box(sx(x), 1.59, 0, 0.033, 3.18, 0.09, black, 'steel');
        }
        box(sx(1.5), 2.45, 0, 3, 0.047, 0.071, bronze, 'steel');
        part('strip', sx(1.5), 1.605, 0, 3, 3.17, 1, 0xdbe6eb, 'glass');
        tube(sx(0.154), 1.21, 0.118, 0.038, 0.92, bronze);
        for (const y of [0.85, 1.57]) {
            tube(sx(0.154), y, 0.06, 0.034, 0.114, bronze, 'steel', pi / 2);
            box(sx(0.89), y + 0.55 * (y > 1 ? 1 : -1), 0.01, 0.145, 0.059, 0.066, bronze, 'steel');
        }
        for (const y of [1.008, 1.87]) box(sx(1.995), y, 0.002, 2.04, 0.016, 0.006, 0xe4d4c4);
        // Backlit reveal beneath the fluted treatment continues into the hall.
        box(sx(3.23), 1.7, -1.81, 0.3, 3.4, 3.6, plaster, 'cement');
        box(sx(3.01), 0.106, -1.8, 0.05, 0.042, 3.52, red, 'lit');
        box(sx(2.51), 3.22, -1.77, 0.115, 0.043, 3.46, halo, 'lit');
        box(sx(2.59), 1.66, -3.41, 0.94, 3.32, 0.23, charcoal);
        for (let i = 0; i < 7; i++) {
            box(sx(2.19 + i * 0.135), 1.65, -3.28, 0.077, 3.3, 0.095, wood);
        }
        box(sx(2.076), 1.65, -3.23, 0.032, 3.3, 0.03, halo, 'lit');
        box(sx(1.49), 0.46, -2.87, 0.094, 0.92, 0.6, bronze, 'steel');
    }
    box(0, -0.071, -1.8, 6.3, 0.14, 3.63, 0xa89583, 'cement');
    box(0, 3.364, -1.78, 6.3, 0.24, 3.56, charcoal);
    box(0, 1.65, -3.54, 4.29, 3.32, 0.3, plaster, 'cement');
    box(0, 0.904, -2.87, 3.26, 0.077, 0.69, plaster, 'cement');
    box(0, 0.484, -2.847, 2.96, 0.829, 0.482, wood);
    box(0, 0.84, -2.592, 2.96, 0.022, 0.021, halo, 'lit');
    strip(0, 0.84, -2.57, 3.1, 0.46, 0xffac6b);
    // Sign-in tablet, floor planters and a backlit reader on the right jamb.
    box(0.612, 0.962, -2.806, 0.312, 0.038, 0.18, charcoal, 'steel');
    box(0.612, 1.032, -2.806, 0.055, 0.117, 0.045, bronze, 'steel');
    box(0.612, 1.163, -2.806, 0.442, 0.24, 0.022, black, 'steel', -0.18);
    box(0.612, 1.163, -2.788, 0.415, 0.213, 0.014, 0x1d272a, 'lit', -0.18);
    box(0.612, 1.179, -2.777, 0.178, 0.012, 0.008, red, 'lit');
    for (const side of [-1, 1]) {
        const px = side * 2.119;
        box(px, 0.356, -1.995, 0.574, 0.712, 0.574, black, 'steel');
        box(px, 0.692, -1.995, 0.595, 0.042, 0.595, bronze, 'steel');
        box(px, 0.714, -1.995, 0.568, 0.004, 0.568, 0x352518);
        for (let k = 0; k < 39; k++) {
            const a = k * 2.4;
            const size = 0.541 + 0.394 * (0.5 + 0.5 * Math.sin(3.25 * k));
            const tilt = 0.21 + (0.69 * (k % 7)) / 6;
            part(
                'blade',
                px + 0.148 * Math.cos(a),
                0.681,
                -1.995 + 0.148 * Math.sin(a),
                size * 0.197,
                size,
                size,
                k % 2 ? 0x729037 : 0x426022,
                'leaf',
                -pi / 2 + tilt * Math.sin(a),
                tilt * Math.cos(a),
                a
            );
        }
        part('strip', px, 0.001, -1.995, 1.43, 1.49, 1, 0x1b1007, 'shade', -pi / 2);
    }
    box(1.017, 1.29, 0.074, 0.144, 0.264, 0.09, black, 'steel');
    box(1.017, 1.374, 0.125, 0.104, 0.014, 0.015, red, 'lit');
    const wordmark = logo.clone();
    wordmark.scale.multiplyScalar(0.69);
    wordmark.rotation.y = pi;
    wordmark.position.set(0, 1.76, 9.358);
    foyer.add(wordmark);
    glow(0, 2.03, 9.386, 4.15, 1.59, red, 0.38);
    at();

    stage('roof');
    // x, z, height and diameter in metres.
    function pendant(x, z, y, d) {
        // Closed, hollow brass channels. Light from the underside falls across
        // brushed edges, without a solid obstruction through the centre.
        part('band', x, y, z, d, 0.138, d, bronze, 'brass');
        part('ribbon', x, y + 0.041, z, d + 0.003, 0.01, d + 0.003, black, 'matte');
        part('ribbon', x, y - 0.045, z, d + 0.003, 0.009, d + 0.003, copper, 'steel');
        part('band', x, y - 0.082, z, d * 0.976, 0.024, d * 0.976, halo, 'lit');
        ring(x, y - 0.094, z, d * 0.931, 0xffb87b, 'lit');
        for (let i = 0; i < 4; i++) {
            const a = (i * pi) / 2 + 0.47;
            const dx = x + Math.sin(a) * d * 0.463,
                dz = z + Math.cos(a) * d * 0.463;
            tube(dx, (4.18 + y) / 2, dz, 0.009, 4.18 - y, black, 'matte');
            tube(dx, y + 0.124, dz, 0.044, 0.124, copper);
            tube(dx, 4.153, dz, 0.096, 0.078, black);
        }
        glow(x, y - 0.162, z, d * 1.5, 0.38, 0xff9137, 0.246);
    }
    pendant(0, 0, 3.21, 2.166);
    for (const side of [-1, 1]) pendant(4.44 * side, -2.43, 3.19, 1.06);
    // The opening shot frames this low lamp over the microscope. The beaker
    // on the homepage pulls back into it, and tests/pilot-lamp.test.js
    // checks its measurements whenever the lamp or the home camera moves.
    pendant(...benchLamp);

    stage('room');
    // Cascading pothos around the storage wall. Each cluster uses a single
    // instanced blade draw and casts a broken shadow on the concrete.
    function stem(x0, y0, z0, x, y, z, diameter = 0.011) {
        const dx = x - x0,
            dy = y - y0,
            dz = z - z0;
        const pitch = Math.atan2(Math.hypot(dx, dz), dy),
            yaw = Math.atan2(dx, dz);
        part(
            'stem',
            (x + x0) / 2,
            (y + y0) / 2,
            (z + z0) / 2,
            diameter,
            Math.hypot(dx, dy, dz) + diameter * 0.46,
            diameter,
            0x4a4822,
            'matte',
            pitch,
            yaw
        );
    }
    function foliage(x, y, z, size) {
        tube(x, y + 0.106 * size, z, 0.263 * size, 0.21 * size, black);
        tube(x, y + 0.207 * size, z, 0.278 * size, 0.023 * size, bronze);
        for (let k = 0; k < 12; k++) {
            const a = k * 2.414;
            const dx = Math.cos(a) * size,
                dz = Math.sin(a) * size;
            const length = y < 2 ? 5 : k % 3 === 1 && dz > 0 ? 19 : 6;
            let x0 = x,
                y0 = y + 0.2 * size,
                z0 = z;
            for (let i = 0; i < length; i++) {
                const px = x + dx * Math.min(0.393, i * 0.088),
                    pz = z + dz * Math.min(0.411, i * 0.099);
                const py =
                    y +
                    size *
                        (0.22 +
                            0.124 * Math.sin(Math.min(i * 0.53, pi)) -
                            0.077 * Math.max(0, i - 3));
                stem(x0, y0, z0, px, py, pz);
                x0 = px;
                y0 = py;
                z0 = pz;
                const len = size * (0.156 + 0.126 * random());
                part(
                    'blade',
                    px,
                    py,
                    pz,
                    len * 0.62,
                    len,
                    len,
                    random() > 0.52 ? 0x739327 : 0x315019,
                    'leaf',
                    random() * 1.44 - 0.32,
                    a + i * 2.1,
                    random() * 0.75
                );
            }
        }
    }
    for (const side of [-1, 1]) {
        foliage(side * 4.56, 2.853, -5.298, 1.19);
        foliage(side * 3.015, 2.853, -5.315, 0.975);
        foliage(side * 5.964, 1.02, -4.024, 0.883);
        foliage(side * 3.28, 1.02, -5.512, 0.59);
    }
    // Ficus by the window.
    at(-4.913, 1.393);
    tube(0, 0.33, 0, 0.64, 0.66, 0x72523a);
    ring(0, 0.659, 0, 0.64, bronze);
    tube(0, 0.662, 0, 0.605, 0.014, 0x291810, 'matte');
    tube(0, 0.048, 0, 0.65, 0.025, bronze, 'brass');
    for (let k = 1; k < 36; k++) {
        const a = k * 2.4,
            r = 0.06 + (0.231 * ((k * 7) % 36)) / 36;
        part(
            'stem',
            r * Math.cos(a),
            0.668,
            r * Math.sin(a),
            0.04,
            0.026,
            0.036,
            k % 2 ? 0x533629 : 0x784d35,
            'matte',
            a,
            a * 2
        );
    }
    // Split the crown into branchlets, with the oldest limbs starting
    // low on the tapering trunk and reaching furthest towards the window.
    const trunk = t => [
        0.098 * Math.sin(6 * t) - 0.079 * t,
        0.62 + 2.24 * t,
        0.05 * Math.sin(7 * t),
    ];
    for (let i = 0; i < 10; i++) {
        stem(...trunk(i / 10), ...trunk((i + 1) / 10), 0.134 - 0.0106 * i);
    }
    for (let k = 0; k < 14; k++) {
        const a = k * 2.414;
        const [x0, y0, z0] = trunk(0.291 + 0.049 * k);
        const reach = 0.731 + 0.15 * Math.sin(1.39 * k) - 0.016 * k;
        const bx = x0 + reach * 0.42 * Math.sin(a + 0.19),
            bz = z0 + reach * 0.42 * Math.cos(a + 0.19);
        const by = y0 + 0.28 + 0.083 * Math.sin(k * 3.69);
        const cx = x0 + reach * Math.sin(a),
            cz = z0 + reach * Math.cos(a);
        const cy = y0 + 0.64 - 0.008 * k + 0.166 * Math.cos(k * 1.27);
        stem(x0, y0, z0, bx, by, bz, 0.054 - 0.0018 * k);
        stem(bx, by, bz, cx, cy, cz, 0.032 - 0.0009 * k);
        let tx, ty, tz;
        for (let j = 0; j < 26; j++) {
            if (j % 5 === 0) {
                const t = 0.62 + 0.36 * Math.sin(j + a);
                tx = cx + 0.21 * Math.sin(j * 1.69);
                ty = cy + 0.19 * Math.cos(j * 3.07 + k);
                tz = cz + 0.21 * Math.cos(j * 1.69);
                stem(bx + t * (cx - bx), by + t * (cy - by), bz + t * (cz - bz), tx, ty, tz, 0.015);
            }
            const x = tx + 0.147 * Math.sin(j * 2.41),
                z = tz + 0.148 * Math.cos(j * 2.41);
            const y = ty + 0.013 + 0.328 * random();
            const s = 0.183 + random() * 0.184;
            stem(tx, ty, tz, x, y, z, 0.007);
            part(
                'blade',
                x,
                y,
                z,
                s * 0.54,
                s,
                s,
                random() > 0.51 ? 0x82a03e : 0x415d26,
                'leaf',
                random() * 1.31 - 0.58,
                j * 2.41,
                random() * 0.7
            );
        }
    }
    at();
}
