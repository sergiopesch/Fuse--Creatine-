import * as THREE from 'three';

// Broken aggregate, board marks and shutter ties. Displace light across the
// concrete with the same relief as the albedo, at a fraction of a millimetre.
export function concrete(painted, random) {
    const map = painted(1024, 1024, (ctx, w, h) => {
        ctx.fillStyle = '#99928b';
        ctx.fillRect(0, 0, w, h);
        const slab = document.createElement('canvas');
        for (let n = 8; n <= 1024; n *= 2) {
            slab.width = slab.height = n;
            const grain = slab.getContext('2d');
            const pixels = grain.createImageData(n, n);
            const a = pixels.data;
            for (let i = 0; i < a.length; i += 4) {
                const value = 255 * random();
                a[i] = a[i + 1] = a[i + 2] = value;
                a[i + 3] = 255;
            }
            grain.putImageData(pixels, 0, 0);
            ctx.globalAlpha = n === 1024 ? 0.26 : 0.115;
            ctx.drawImage(slab, 0, 0, w, h);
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
        color: 0xbb0000,
        emissive: 0xd70000,
        emissiveIntensity: 0.45,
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
}

export function buildArchitecture(scene, parts) {
    const { at, box, part, ring, tube, glow, stage, random } = parts;
    const plaster = 0xc7c1c1,
        black = 0x251912,
        bronze = 0xe4cfbc,
        copper = 0xd89960,
        halo = 0xffebce;
    const pi = Math.PI;
    wallType(scene);
    for (let i = -3; i <= 3; i++) {
        box(2 * i, 2.1, -5.91, 2, 4.2, 0.32, plaster, 'cement');
        box(2 * i, 2.061, -5.744, 2, 0.009, 0.011, 0x322924, 'cement');
    }
    glow(0, 2.75, -5.71, 5.8, 2.27, 0xff1304, 0.285);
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

    stage('roof');
    function pendant(x, z, y, d) {
        // Closed, hollow brass channels. Light from the underside falls across
        // brushed edges, without a solid obstruction through the centre.
        part('band', x, y, z, d, 0.138, d, bronze, 'brass');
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
            Math.hypot(dx, dy, dz),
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
    tube(0, 1.648, 0, 0.093, 2.57, 0x59341d, 'matte');
    for (let k = 0; k < 14; k++) {
        const a = k * 2.414;
        const height = 1.88 + k * 0.067;
        stem(0, height - 0.29, 0, Math.sin(a) * 0.63, height + 0.318, Math.cos(a) * 0.63, 0.031);
        for (let j = 0; j < 26; j++) {
            const d = Math.sin(j * 2.41) * 0.29;
            const x = Math.sin(a) * 0.63 + d,
                z = Math.cos(a) * 0.63 + 0.27 * Math.cos(j * 2.41);
            const y = height + 0.32 + random() * 0.46;
            const s = 0.196 + random() * 0.171;
            stem(Math.sin(a) * 0.63, height + 0.318, Math.cos(a) * 0.63, x, y, z, 0.009);
            part(
                'blade',
                x,
                y,
                z,
                s * 0.54,
                s,
                s,
                random() > 0.51 ? 0x6a8e34 : 0x3a5b1d,
                'leaf',
                random() * 0.86 - 0.46,
                j * 2.41,
                random() * 0.7
            );
        }
    }
    at();
}
