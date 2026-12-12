import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// All dimensions are metres, with Y up. Static parts share geometry and a draw
// call per shape/finish, even across separate workstations.
const charcoal = 0x182027,
    nickel = 0xa9bac0,
    slate = 0x39464e,
    black = 0x0b1117;
const white = 0xd8e0e1,
    teal = 0x78f7ef,
    gold = 0xffc180,
    red = 0xff4230;
const pi = Math.PI;

function painted(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

function pool(ctx, x, y, rx, ry, colour) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
}

// A baked floor keeps reflections, seams and contact shadows visible even on
// devices which cannot afford multiple shadow-map passes.
function floorMap() {
    return painted(2048, 2048, (ctx, w, h) => {
        let seed = 3129;
        const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        ctx.fillStyle = '#1e282e';
        ctx.fillRect(0, 0, w, h);
        for (let u = 0; u < 16; u++)
            for (let v = 0; v < 16; v++) {
                const t = 49 + Math.floor(rand() * 8);
                ctx.fillStyle = 'rgb(' + t + ',' + (t + 9) + ',' + (t + 15) + ')';
                ctx.fillRect(u * 128 + 1, v * 128 + 1, 126, 126);
            }
        for (let n = 0; n < 90000; n++) {
            ctx.fillStyle = rand() > 0.5 ? '#ffffff09' : '#0002';
            ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 4, 1);
        }
        ctx.translate(w / 2, h / 2);
        ctx.scale(128, 128);
        for (const x of [-6.3, 0, 6.3]) {
            const tint = x ? '#72f6ff77' : '#ffb06466';
            pool(ctx, x, -3, 3, 5, tint);
            pool(ctx, x, -3, 0.38, 3, tint);
            pool(ctx, x, 0.6, 2.4, 3, '#6dddffd9');
            pool(ctx, x, 0.6, 0.22, 2.6, '#c5fbffa0');
            pool(ctx, x, -4.6, 4, 1.05, '#000f');
        }
        pool(ctx, 0, 2.3, 5, 4, '#9addec4f');
        for (const x of [-4.55, 4.55]) {
            pool(ctx, x, 4.2, 3.9, 1.65, '#000f');
            pool(ctx, x, 4.2, 2.7, 1, '#000c');
            pool(ctx, x, 3.56, 2.9, 0.4, '#96e9ff66');
            pool(ctx, x, 3.53, 2.3, 0.08, '#b2e5ff55');
        }
        pool(ctx, 0, 0, 2.55, 2.55, '#000e');
        pool(ctx, 0, 0, 1.9, 1.9, '#000f');
        for (const r of [1.7, 1.83, 2.25]) {
            ctx.lineWidth = 0.016;
            ctx.strokeStyle = r === 2.25 ? '#ffffff40' : '#b3f3ff91';
            ctx.setLineDash(r === 1.83 ? [0.02, 0.115] : []);
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, 2 * pi);
            ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.strokeStyle = '#e9fcff50';
        ctx.lineWidth = 0.017;
        for (const x of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(1.6 * x, 1.6);
            ctx.lineTo(3 * x, 3);
            ctx.lineTo(6 * x, 3);
            ctx.lineTo(6 * x, -3.6);
            ctx.stroke();
        }
        ctx.fillStyle = '#ffffffaa';
        ctx.font = 'bold .175px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('F U S E    /    S A M P L E    A R R A Y', 0, 3.25);
    });
}

function displayMap() {
    return painted(512, 290, (ctx, w, h) => {
        ctx.fillStyle = '#0a212a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#d7fdff';
        ctx.font = 'bold 24px monospace';
        ctx.fillText('SIM  /  SAMPLE', 18, 35);
        for (let y = 60; y < h; y += 36) {
            ctx.fillStyle = '#5fa6ba45';
            ctx.fillRect(20, y, w - 40, 1);
        }
        ctx.lineWidth = 4;
        for (let i = 0; i < 2; i++) {
            ctx.strokeStyle = i ? '#ffbc6a' : '#7dfefa';
            ctx.beginPath();
            for (let x = 0; x < 314; x++) {
                ctx.lineTo(
                    x + 18,
                    211 -
                        35 * Math.sin(x / 39 + i) -
                        92 * Math.exp(-Math.pow((x - 174 - 22 * i) / 29, 2)) +
                        i * 19
                );
            }
            ctx.stroke();
        }
        for (let i = 0; i < 8; i++) {
            ctx.fillStyle = i === 4 ? '#ffc38c' : '#76e0ee';
            ctx.fillRect(365, 70 + i * 24, 90 + 30 * Math.cos(i), 10);
        }
    });
}

export function buildRoom(scene) {
    const brushed = painted(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#fafafa';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2450; i++) {
            ctx.fillStyle = i % 2 ? '#a6cff813' : '#110a020b';
            ctx.fillRect(Math.sin(i * 3.8) * w, i % h, 50 + (i % 83), 1);
        }
    });
    const materials = {
        matte: new THREE.MeshStandardMaterial({ roughness: 0.64, metalness: 0.15 }),
        steel: new THREE.MeshStandardMaterial({ roughness: 0.315, metalness: 0.73, map: brushed }),
        gloss: new THREE.MeshStandardMaterial({ roughness: 0.19, metalness: 0.45 }),
        lit: new THREE.MeshBasicMaterial({ toneMapped: false }),
        glass: new THREE.MeshStandardMaterial({
            roughness: 0.07,
            metalness: 0.24,
            transparent: true,
            opacity: 0.26,
            depthWrite: false,
        }),
    };
    const shapes = {
        box: new THREE.BoxGeometry(),
        soft: new RoundedBoxGeometry(1, 1, 1, 1, 0.056),
        tube: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
        rim: new THREE.TorusGeometry(0.5, 0.021, 6, 40),
        ball: new THREE.SphereGeometry(0.5, 12, 8),
    };
    const batches = new Map();
    const transform = new THREE.Object3D();
    const basis = new THREE.Matrix4();
    const at = (x = 0, z = 0, angle = 0, y = 0) => basis.makeRotationY(angle).setPosition(x, y, z);
    function part(shape, x, y, z, w, h, d, colour, finish = 'matte', rx = 0, ry = 0, rz = 0) {
        const key = shape + finish;
        if (!batches.has(key))
            batches.set(key, {
                geometry: shapes[shape],
                material: materials[finish],
                instances: [],
            });
        transform.position.set(x, y, z);
        transform.rotation.set(rx, ry, rz);
        transform.scale.set(w, h, d);
        transform.updateMatrix();
        batches
            .get(key)
            .instances.push([transform.matrix.clone().premultiply(basis), new THREE.Color(colour)]);
    }
    const box = (...args) => part('box', ...args);
    const soft = (...args) => part('soft', ...args);
    const tube = (x, y, z, w, h, colour, finish = 'steel', rx = 0, rz = 0) =>
        part('tube', x, y, z, w, h, w, colour, finish, rx, 0, rz);
    const ring = (x, y, z, w, colour, finish = 'steel', rx = pi / 2) =>
        part('rim', x, y, z, w, w, w, colour, finish, rx);

    const plane = new THREE.PlaneGeometry();
    const signs = new Map();
    function panel(texture, x, y, z, w, h, rx = 0, material) {
        if (!signs.has(texture))
            signs.set(
                texture,
                material || new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
            );
        const mesh = new THREE.Mesh(plane, signs.get(texture));
        mesh.position.set(x, y, z);
        mesh.rotation.x = rx;
        mesh.scale.set(w, h, 1);
        mesh.applyMatrix4(basis);
        scene.add(mesh);
    }
    const floor = floorMap();
    panel(
        floor,
        0,
        0,
        0,
        16,
        16,
        -pi / 2,
        new THREE.MeshStandardMaterial({ map: floor, roughness: 0.46, metalness: 0.14 })
    );
    box(0, -0.16, 0, 48, 0.3, 48, charcoal);

    const screen = displayMap();
    function monitor(x, y, z, w = 0.72) {
        box(x, y + 0.12, z - 0.05, 0.07, 0.25, 0.06, nickel, 'steel');
        soft(x, y + 0.018, z, 0.32, 0.036, 0.2, black, 'gloss');
        soft(x, y + 0.35, z, w, 0.58 * w + 0.04, 0.06, black, 'gloss', -0.16);
        panel(screen, x, y + 0.353, z + 0.032, w - 0.036, 0.56 * w, -0.16);
        box(x, y + 0.014, z + 0.26, 0.47, 0.028, 0.15, black);
        for (let i = 0; i < 5; i++)
            box(x, y + 0.029, z + 0.205 + i * 0.026, 0.42, 0.005, 0.013, slate);
    }
    function vial(x, y, z, height = 0.21, colour = teal) {
        tube(x, y + height * 0.42, z, 0.088, height * 0.84, colour, 'gloss');
        tube(x, y + height * 0.5, z, 0.09, height * 0.36, white, 'matte');
        tube(x, y + height * 0.94, z, 0.074, height * 0.13, black);
    }
    function rack(x, y, z, tint = teal) {
        box(x, y + 0.046, z, 0.98, 0.092, 0.31, slate, 'steel');
        for (let i = 0; i < 8; i++) {
            vial(
                x - 0.42 + i * 0.12,
                y + 0.062,
                z - 0.075,
                0.22 + 0.035 * (i % 3),
                i % 3 ? tint : nickel
            );
            vial(x - 0.42 + i * 0.12, y + 0.062, z + 0.075, 0.17, i % 2 ? tint : gold);
        }
    }
    function flask(x, y, z, h, colour) {
        const d = h * 0.55;
        tube(x, y + h * 0.32, z, d, h * 0.64, 0x90ccd8, 'glass');
        tube(x, y + h * 0.19, z, d * 0.94, h * 0.36, colour, 'gloss');
        tube(x, y + h * 0.78, z, d * 0.31, h * 0.36, 0x9ee9ff, 'glass');
        part('ball', x, y + h * 0.63, z, d, h * 0.38, d, 0xbdfbff, 'glass');
        ring(x, y + h * 0.94, z, d * 0.31, nickel);
        ring(x, y + h * 0.04, z, d, nickel);
    }
    function bench(length, depth = 1.15) {
        const count = Math.round(length / 0.93),
            width = length / count;
        box(0, 0.45, 0, length - 0.12, 0.89, depth - 0.16, black);
        box(0, 0.94, 0, length, 0.1, depth, nickel, 'steel');
        box(0, 1, 0, length, 0.04, depth, 0x283338, 'gloss');
        for (const sign of [-1, 1]) {
            box(0, 0.874, sign * (depth / 2 - 0.028), length - 0.13, 0.027, 0.025, teal, 'lit');
            for (let i = 0; i < count; i++) {
                const x = -length / 2 + (i + 0.5) * width;
                for (let j = 0; j < 2; j++) {
                    const y = 0.31 + 0.36 * j;
                    soft(
                        x,
                        y,
                        sign * (depth / 2 - 0.07),
                        width - 0.023,
                        0.345,
                        0.06,
                        slate,
                        'steel'
                    );
                    box(
                        x,
                        y + 0.108,
                        sign * (depth / 2 - 0.025),
                        width * 0.41,
                        0.023,
                        0.05,
                        nickel,
                        'steel'
                    );
                }
            }
        }
    }
    function grinder(x, y, z) {
        tube(x, y + 0.055, z, 0.39, 0.11, black);
        tube(x, y + 0.32, z, 0.23, 0.52, nickel);
        tube(x, y + 0.62, z, 0.37, 0.14, charcoal);
        tube(x, y + 0.85, z, 0.39, 0.34, 0xb7e6ed, 'glass');
        tube(x, y + 0.78, z, 0.36, 0.2, 0x4f2c1d, 'matte');
        tube(x, y + 1.03, z, 0.41, 0.04, black);
    }
    function espresso() {
        soft(0, 1.08, 0, 1.94, 0.12, 0.71, nickel, 'steel');
        soft(0, 1.44, -0.21, 1.93, 0.72, 0.32, black, 'gloss');
        soft(0, 1.78, 0, 1.97, 0.49, 0.78, 0x8c6351, 'steel');
        box(0, 1.561, 0.355, 1.84, 0.03, 0.02, 0xffffbe, 'lit');
        for (let i = -1; i < 2; i++) {
            const x = i * 0.55;
            tube(x, 1.779, 0.41, 0.189, 0.069, nickel, 'steel', pi / 2);
            tube(x, 1.779, 0.45, 0.142, 0.01, white, 'lit', pi / 2);
            box(x, 1.779, 0.46, 0.008, 0.11, 0.01, red, 'lit', 0, 0, 0.48);
            tube(x, 1.495, 0.18, 0.15, 0.17, nickel);
            tube(x + 0.12, 1.435, 0.27, 0.05, 0.4, black, 'gloss', pi / 2, -0.83);
            tube(x, 1.205, 0.23, 0.161, 0.128, white, 'matte');
            tube(x, 1.271, 0.23, 0.125, 0.006, 0x613621, 'matte');
            ring(x + 0.085, 1.21, 0.23, 0.079, white, 'matte', 0);
            for (let k = 0; k < 3; k++)
                tube(x, 2.052 + k * 0.082, 0.06, 0.17, 0.082, white, 'matte');
        }
        for (let i = -16; i <= 16; i++) box(i * 0.05, 1.143, 0.15, 0.021, 0.01, 0.36, black);
        grinder(-1.42, 1.02, 0);
        grinder(1.42, 1.02, 0);
    }

    function instrument(x, y, z, size, tint) {
        soft(x, y + 0.36 * size, z, size, 0.72 * size, size * 0.7, 0xc5cacf, 'steel');
        soft(
            x,
            y + 0.39 * size,
            z + size * 0.35,
            0.88 * size,
            0.51 * size,
            0.04,
            charcoal,
            'gloss'
        );
        for (let i = 0; i < 6; i++)
            box(
                x - size * 0.23,
                y + (0.23 + i * 0.058) * size,
                z + size * 0.373,
                0.3 * size,
                0.016,
                0.02,
                black
            );
        panel(screen, x + size * 0.17, y + 0.433 * size, z + 0.38 * size, size * 0.37, size * 0.22);
        box(x + size * 0.26, y + size * 0.23, z + 0.38 * size, 0.13, 0.018, 0.025, tint, 'lit');
        tube(x, y + 0.757 * size, z, size * 0.61, 0.09, charcoal);
        ring(x, y + 0.81 * size, z, 0.54 * size, nickel);
        tube(x, y + 0.82 * size, z, size * 0.45, 0.015, 0x364f50, 'gloss');
    }

    // Rear bays: glass sample storage, a walnut espresso bar, and sensory instruments.
    box(0, 2.95, -6.19, 23, 5.91, 0.69, black);
    // Louvered extraction plenum runs above the glass storage bays.
    for (let i = -6; i <= 6; i++) {
        const x = i * 1.72;
        box(x, 4.32, -5.71, 1.7, 1.22, 0.27, slate, 'steel');
        for (let j = 0; j < 9; j++)
            box(x, 3.98 + j * 0.09, -5.53, 1.47, 0.066, 0.14, black, 'gloss', -0.33);
        box(x, 4.97, -5.4, 1.64, 0.063, 0.13, 0xb3dcf0, 'lit');
    }
    box(0, 3.75, -5.49, 22.3, 0.125, 0.92, nickel, 'steel');
    box(0, 3.86, -5.12, 22.3, 0.06, 0.065, charcoal);
    for (let i = 0; i < 3; i++) {
        tube(0, 5.27 + i * 0.21, -5.55, 0.18, 22, nickel, 'steel', 0, pi / 2);
        for (let j = -4; j <= 4; j++)
            tube(j * 2.3, 5.27 + i * 0.21, -5.55, 0.211, 0.067, black, 'steel', 0, pi / 2);
    }
    for (let bay = -1; bay <= 1; bay++) {
        at(bay * 5.17, -5.76);
        const accent = bay === 0 ? gold : teal;
        box(0, 2.26, 0.08, 5.06, 2.52, 0.1, bay ? slate : 0x744934, 'matte');
        if (!bay) {
            for (let i = -22; i <= 22; i++)
                box(i * 0.113, 2.285, 0.166, 0.062, 2.37, 0.089, 0x925532);
        } else {
            for (let i = -2; i < 3; i++) {
                box(i * 0.98, 2.11, 0.22, 0.925, 1.84, 0.19, black, 'gloss');
                box(i * 0.98, 2.12, 0.578, 0.9, 1.73, 0.026, 0x8ac5dc, 'glass');
                box(i * 0.98 + 0.38, 2.16, 0.57, 0.024, 0.86, 0.06, nickel, 'steel');
                for (let j = 0; j < 3; j++) {
                    box(i * 0.98, 1.48 + j * 0.5, 0.452, 0.92, 0.026, 0.27, nickel, 'steel');
                    box(i * 0.98, 1.495 + j * 0.5, 0.554, 0.88, 0.014, 0.032, 0x5cbcc7, 'lit');
                    for (let k = -2; k <= 2; k++) {
                        vial(
                            i * 0.98 + k * 0.135,
                            1.5 + j * 0.5,
                            0.449,
                            0.295 - 0.035 * ((k + 3 * j + 3) % 3),
                            k % 2 ? accent : gold
                        );
                    }
                }
            }
        }
        const name = ['01   /   ENCAPSULATION', 'F U S E    /    COFFEE BAR', '02   /   SENSORY'][
            bay + 1
        ];
        const sign = painted(1024, 100, (ctx, w, h) => {
            ctx.fillStyle = bay ? '#13232a' : '#221a17';
            ctx.fillRect(0, 0, w, h);
            ctx.font = 'bold 51px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = bay ? '#adf3fc' : '#ffe9cc';
            ctx.fillText(name, w / 2, 69);
        });
        panel(sign, 0, 3.23, 0.55, 4.82, 0.47);
        box(0, 3.55, 0.25, 5.08, 0.18, 0.77, slate, 'steel');
        box(0, 3.46, 0.63, 4.8, 0.036, 0.037, accent, 'lit');
        for (const side of [-1, 1]) {
            box(side * 2.52, 1.82, 0.29, 0.09, 3.68, 0.69, nickel, 'steel');
            box(side * 2.52, 2.12, 0.65, 0.027, 2.63, 0.03, accent, 'lit');
        }
        at(bay * 5.17, -4.53);
        bench(5.16);
        if (!bay) espresso();
        else {
            instrument(-1.52, 1.02, 0, 0.87, accent);
            rack(-0.25, 1.02, 0.2, accent);
            monitor(1.48, 1.02, -0.16, 0.95);
            for (let i = 0; i < 4; i++)
                flask(0.26 + i * 0.163, 1.02, -0.07, 0.34 + 0.13 * (i % 2), i % 2 ? teal : gold);
        }
    }

    // Side wings repeat the back-wall finish, with a naturally lit corridor beyond glass.
    for (const side of [-1, 1]) {
        const turn = (-side * pi) / 2;
        at(8.2 * side, 0, turn);
        box(0, 1.9, -2.7, 20, 4, 0.12, charcoal);
        box(0, 0.01, -1, 18, 0.02, 2.74, slate, 'steel');
        for (let col = -2; col <= 3; col++) {
            const x = col * 2.32;
            box(x, 1.71, 0, 2.29, 3.42, 0.03, 0xb1efff, 'glass');
            box(x + 1.14, 1.8, 0, 0.09, 3.6, 0.14, slate, 'steel');
            box(x, 1.11, 0, 2.26, 0.11, 0.05, 0x89abb0, 'glass');
            box(x, 3.46, 0, 2.32, 0.11, 0.2, nickel, 'steel');
            box(x, 2.74, -2.55, 2, 0.1, 0.2, teal, 'lit');
            box(x, 0.45, -2.55, 1.87, 0.9, 0.48, slate, 'steel');
            if (col % 2) {
                box(x, 1.7, -1.9, 0.34, 3.4, 0.25, slate);
                box(x, 1.7, -1.76, 0.044, 3, 0.04, white, 'lit');
            }
        }
        at(7.02 * side, -0.63, turn);
        bench(6.7, 1.34);
        for (let i = -1; i <= 1; i++) {
            const x = i * 2.23;
            if (i === 0) {
                monitor(x - 0.5, 1.02, -0.15, 1.02);
                monitor(x + 0.58, 1.02, -0.15, 0.98);
            } else {
                instrument(x - 0.2, 1.02, -0.05, 1, teal);
                rack(x + 0.35, 1.02, 0.43, i === side ? teal : gold);
                flask(x + 0.64, 1.02, -0.3, 0.66, teal);
            }
        }
        // Polished ducts & service drops.
        for (const h of [2.57, 2.78, 2.94])
            tube(0, h, -0.8, h === 2.57 ? 0.19 : 0.085, 8, nickel, 'steel', 0, pi / 2);
        for (const x of [-2.95, -1.26, 1.26, 2.95]) {
            tube(x, 2.16, -0.7, 0.064, 2.32, nickel);
            tube(x, 2.16, -0.56, 0.038, 2.1, 0xb4724c);
            box(x, 2.19, -0.73, 0.13, 0.1, 0.08, red, 'lit');
        }
        box(0, 2.1, -0.61, 6.8, 0.082, 0.32, slate, 'steel');
        box(0, 2.04, -0.437, 6.67, 0.036, 0.052, teal, 'lit');
        at(side * 4.55, 4.55, pi);
        bench(4.14, 1.27);
        if (side === 1) {
            // Pilot mixer with concentric steel vessels.
            for (const x of [-1.12, 0.13]) {
                tube(x, 1.48, 0, 0.74, 0.9, nickel);
                tube(x, 1.48, 0, 0.78, 0.48, slate);
                for (const y of [1.1, 1.86, 1.66]) ring(x, y, 0, 0.747, white);
                part('ball', x, 1.92, 0, 0.73, 0.3, 0.73, nickel, 'steel');
                tube(x, 2.12, 0, 0.21, 0.24, charcoal);
                tube(x, 2.23, 0, 0.26, 0.046, teal, 'lit');
                box(x, 1.52, -0.4, 0.31, 0.2, 0.07, black, 'gloss');
                panel(screen, x, 1.52, -0.445, 0.26, 0.16);
            }
            tube(-0.49, 2.16, 0, 0.076, 1.23, nickel, 'steel', 0, pi / 2);
            monitor(1.37, 1.02, -0.05, 0.87);
        } else {
            monitor(-0.94, 1.02, -0.23, 0.98);
            monitor(0.12, 1.02, -0.23, 0.98);
            rack(1.18, 1.02, 0.21);
            for (let i = 0; i < 4; i++) {
                flask(0.85 + i * 0.247, 1.02, -0.28, 0.39 + 0.23 * (i % 2), i === 2 ? gold : teal);
            }
            box(-0.4, 1.055, 0.42, 1.3, 0.068, 0.055, nickel, 'steel');
        }
    }

    // A transparent instrument drum captures the current specimen.
    at();
    const drum = [
        [0, 0.19, 2.67, black],
        [0.19, 0.035, 2.66, teal, 'lit'],
        [0.225, 0.65, 2.58, slate],
        [0.875, 0.084, 2.77, nickel],
        [0.959, 0.074, 2.79, black],
        [1.033, 0.03, 2.73, white, 'lit'],
        [1.063, 0.043, 2.68, nickel],
        [1.106, 0.052, 1.74, charcoal],
        [1.158, 0.04, 1.58, teal, 'lit'],
        [1.198, 0.09, 1.46, nickel],
        [1.288, 0.812, 1.34, 0x7debed, 'glass'],
        [2.1, 0.026, 1.31, 0x72eeee, 'glass'],
    ];
    for (const [y, h, d, c, f = 'steel'] of drum) tube(0, y + h / 2, 0, d, h, c, f);
    ring(0, 2.097, 0, 1.349, white, 'lit');
    ring(0, 2.124, 0, 1.358, nickel);
    ring(0, 2.153, 0, 1.336, slate);
    for (let i = 0; i < 16; i++) {
        const a = (2 * pi * i) / 16;
        at(0, 0, a);
        box(0, 0.54, 1.263, 0.41, 0.53, 0.088, charcoal, 'gloss');
        box(0, 0.71, 1.316, 0.23, 0.047, 0.008, i % 4 === 0 ? gold : teal, 'lit');
        if (i % 4 === 0) {
            tube(0, 1.694, 0.672, 0.035, 0.812, nickel);
            tube(0, 2.131, 0.672, 0.089, 0.128, nickel);
        } else if (i % 2 === 1) {
            vial(0, 1.115, 1.044, 0.34, i === 1 || i === 9 ? gold : teal);
            tube(0, 1.135, 1.046, 0.21, 0.054, black);
        }
    }
    at();
    const sample = new THREE.Mesh(
        new RoundedBoxGeometry(0.43, 0.43, 0.43, 3, 0.064),
        new THREE.MeshStandardMaterial({ color: 0xf2eadd, roughness: 0.47 })
    );
    sample.position.y = 1.685;
    sample.rotation.set(0.55, 0.8, 0.42);
    scene.add(sample);
    ring(0, 1.3, 0, 0.94, white, 'lit');
    const brand = painted(512, 224, (ctx, w, h) => {
        ctx.fillStyle = '#faf0da';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#e63726';
        ctx.font = '900 185px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('FUSE', w / 2, 178, 420);
    });
    const logo = new THREE.Mesh(
        plane,
        new THREE.MeshStandardMaterial({ map: brand, roughness: 0.45 })
    );
    logo.position.z = 0.216;
    logo.scale.set(0.303, 0.136, 1);
    sample.add(logo);

    // Permanent task lighting. Bake the static geometry into instanced batches.
    for (const { geometry, material, instances } of batches.values()) {
        const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
        instances.forEach(([matrix, colour], i) => {
            mesh.setMatrixAt(i, matrix);
            mesh.setColorAt(i, colour);
        });
        mesh.receiveShadow = true;
        mesh.castShadow = material !== materials.glass && material !== materials.lit;
        scene.add(mesh);
    }

    const haloMap = painted(256, 256, ctx => pool(ctx, 128, 128, 128, 128, 'white'));
    function glow(x, y, z, w, h, color, opacity) {
        const light = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: haloMap,
                color,
                opacity,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                toneMapped: false,
            })
        );
        light.position.set(x, y, z);
        light.scale.set(w, h, 1);
        scene.add(light);
    }
    for (let i = -1; i <= 1; i++) {
        glow(i * 5.17, 3.47, -4.99, 6, 0.67, i ? teal : gold, 0.39);
        glow(i * 5.17, 4.98, -5.15, 7, 1.05, 0xa9dcff, 0.32);
        glow(i * 5.17, 2.33, -4.94, 6, 2.4, i ? teal : gold, 0.13);
    }
    for (const side of [-1, 1]) {
        glow(side * 7.11, 2.09, -0.46, 1.34, 4, teal, 0.19);
        glow(side * 5.51, 0.45, 0.41, 4, 2.2, teal, 0.09);
    }
    glow(0, 1.31, 0.7, 2.9, 1.1, teal, 0.36);
    glow(0, 2.11, 0.69, 2.2, 0.27, teal, 0.19);

    // Procedural studio reflection dome. The few bright panels give steel and
    // glass edges their shape without downloading an external HDRI.
    const env = painted(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#273440';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#13191d';
        ctx.fillRect(0, h * 0.52, w, h * 0.48);
        for (let i = 0; i < 8; i++) {
            ctx.fillStyle = i % 3 ? '#bbecff' : '#ffe6b4';
            ctx.fillRect(64 * i + 8, 48, 51, 29);
            ctx.fillRect(64 * i + 23, 95, 9, 34);
        }
    });
    env.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = env;
    scene.environmentIntensity = 1.22;
    scene.background = new THREE.Color(0x121a21);
    scene.add(new THREE.HemisphereLight(0xdeefff, 0x493935, 0.98));
    const sun = new THREE.DirectionalLight(0xfff2df, 2.26);
    sun.position.set(4, 11, 5);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
        left: -11,
        right: 11,
        top: 11,
        bottom: -11,
        near: 0.1,
        far: 28,
    });
    sun.shadow.bias = -0.00032;
    sun.shadow.normalBias = 0.026;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);
    for (const [x, y, z, color, power, reach] of [
        [0, 3.06, -3.34, 0xffa555, 34, 6.3],
        [-5.2, 3.18, -2.8, 0x68dfff, 29, 6.9],
        [5.2, 3.18, -2.8, 0x71e6ff, 29, 6.9],
        [0, 1.93, 0.3, 0x7cfbff, 6, 4],
    ]) {
        const light = new THREE.PointLight(color, power, reach);
        light.position.set(x, y, z);
        scene.add(light);
    }

    // Dynamic character shadows are soft decals, so the directional shadow map
    // only has to be generated once for the furniture.
    const shade = painted(128, 128, ctx => {
        pool(ctx, 64, 64, 62, 57, '#000c');
        pool(ctx, 64, 64, 32, 40, '#000d');
        pool(ctx, 48, 41, 31, 46, '#0005');
    });
    const contact = new THREE.MeshBasicMaterial({
        map: shade,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
    });
    function shadow() {
        const mesh = new THREE.Mesh(plane, contact);
        mesh.rotation.x = -pi / 2;
        mesh.scale.set(1.43, 0.91, 1);
        scene.add(mesh);
        return mesh;
    }
    return { sample, shadow };
}
