import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { cell, scale } from './pilot-scale.js';
import { createApparatus } from './lab-apparatus.js';
import { buildAtmosphere } from './lab-atmosphere.js';
import { buildArchitecture, blade, concrete } from './lab-architecture.js';
import { finish } from './pace.js';

// All dimensions are metres, with Y up. Static parts share geometry and a draw
// call per shape/finish, even across separate workstations.
const charcoal = 0x352a20,
    nickel = 0xe2e1e0,
    slate = 0x5a463a,
    black = 0x151111;
const white = 0xd8e0e1,
    bronze = 0xd0ad8f,
    gold = 0xffc180,
    red = 0xff3918;
const pi = Math.PI;

function painted(width, height, draw) {
    return finish(
        paintedSteps(width, height, function* (...page) {
            draw(...page);
            yield;
        })
    );
}

function* paintedSteps(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    yield* draw(canvas.getContext('2d'), width, height);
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

// The racks and foliage in each InstancedMesh occupy several workstations.
// Keep one draw per finish but send only the visible instances to the GPU.
// The first frame uses every instance to bake the complete room shadow map.
function visibilityBatch(mesh, instances, thinRim) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const bounds = instances.map(([matrix]) =>
        mesh.geometry.boundingSphere.clone().applyMatrix4(matrix)
    );
    const slots = instances.slice();
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.computeBoundingSphere();
    return (frustum, eye, focal) => {
        let changed = false;
        let count = 0;
        for (let i = 0; i < instances.length; i++) {
            const sphere = bounds[i];
            if (!frustum.intersectsSphere(sphere)) continue;
            // A lip is 2.2% of its vessel's diameter. Once thinner than
            // a third of a pixel it only contributes shimmering fragments.
            if (
                thinRim &&
                eye.distanceToSquared(sphere.center) > ((sphere.radius * focal) / 8) ** 2
            )
                continue;
            const item = instances[i];
            if (slots[count] !== item) {
                slots[count] = item;
                mesh.setMatrixAt(count, item[0]);
                mesh.setColorAt(count, item[1]);
                changed = true;
            }
            count++;
        }
        mesh.count = count;
        mesh.visible = count > 0;
        if (changed) {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
        }
    };
}

export const buildRoom = (...options) => finish(roomSteps(...options));

export function* roomSteps(scene, compact = false, crewSize = 7) {
    const atmosphere = buildAtmosphere(scene);
    yield;
    const groups = {};
    let section = 'room',
        seed = 31982;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    function stage(name) {
        section = name;
        if (!groups[name]) {
            groups[name] = new THREE.Group();
            scene.add(groups[name]);
        }
        return groups[name];
    }
    stage('room');

    const brushed = painted(512, 512, (ctx, w, h) => {
        ctx.fillStyle = '#f7f4f2';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 13568; i++) {
            ctx.fillStyle = random() > 0.49 ? '#7460561a' : '#fff4eb13';
            ctx.fillRect(random() * w, random() * h, random() * 94 - 47, 1);
        }
    });
    const bloom = painted(8, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        for (const [t, a] of [
            [0, 0],
            [0.29, 0.14],
            [0.45, 0.47],
            [0.488, 0.95],
            [0.512, 0.95],
            [0.55, 0.47],
            [0.71, 0.14],
            [1, 0],
        ])
            g.addColorStop(t, 'rgba(255,255,255,' + a + ')');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
    });
    const materials = {
        cement: yield* concrete(paintedSteps, random),
        matte: new THREE.MeshStandardMaterial({ roughness: 0.67, metalness: 0.11 }),
        steel: new THREE.MeshStandardMaterial({
            roughness: 0.219,
            metalness: 0.85,
            map: brushed,
            envMap: scene.environment,
            envMapIntensity: 1.13,
        }),
        brass: new THREE.MeshStandardMaterial({
            roughness: 0.142,
            metalness: 0.94,
            map: brushed,
            envMap: scene.environment,
            envMapIntensity: 1.13,
        }),
        gloss: new THREE.MeshStandardMaterial({
            roughness: 0.111,
            metalness: 0.41,
            envMap: scene.environment,
            envMapIntensity: 1.51,
        }),
        lit: new THREE.MeshBasicMaterial({ toneMapped: false }),
        glow: new THREE.MeshBasicMaterial({
            map: bloom,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
        }),
        glass: new THREE.MeshStandardMaterial({
            roughness: 0.092,
            metalness: 0.79,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
            envMap: scene.environment,
            envMapIntensity: 2.91,
        }),
        leaf: new THREE.MeshStandardMaterial({
            roughness: 0.52,
            side: THREE.DoubleSide,
            vertexColors: true,
        }),
    };
    // Grazing, narrow reflections from windows and luminaires. The prefiltered
    // dome supplies broad lighting; these sharper highlights follow the view.
    const brushedResponse = shader => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
            vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition), normal),viewMatrix);
            float panel=abs(fract(reflected.x * 2.27 + reflected.z * .84 + .25)-.5);
            float trim=abs(fract(reflected.x * 3.28 - reflected.z * .52 + .47)-.5);
            float vertical=1.-smoothstep(.44,.85,abs(reflected.y));
            vec3 sideLight=mix(vec3(1.,.74,.5),vec3(.42,.66,1.),smoothstep(-.12,.27,reflected.x));
            vec3 gleam=sideLight*.58*exp(-panel*27.)+vec3(1.,.9,.82)*.43*exp(-trim*65.);
            outgoingLight*=.45+.47*smoothstep(.08,.42,trim);
            outgoingLight+=diffuseColor.rgb*gleam*vertical;
            #include <opaque_fragment>
        `
        );
    };
    // Bend the tips of the instance-shared leaves without moving the petioles.
    const breeze = { value: 0 };
    materials.leaf.onBeforeCompile = shader => {
        shader.uniforms.breeze = breeze;
        shader.vertexShader =
            'uniform float breeze;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
            vec3 transformed = position;
            vec3 stem = instanceMatrix[3].xyz;
            float phase = breeze * .92 + dot(stem, vec3(.92, 1.75, .68));
            transformed.y += position.z * position.z * (.069 * sin(phase) + .025 * sin(phase * 2.28));
            transformed.x += position.z * .053 * cos(phase * 1.45);
            `
            );
    };
    materials.brass.onBeforeCompile = brushedResponse;
    materials.steel.onBeforeCompile = brushedResponse;
    const profile = [
        [0.452, 0.5],
        [0.496, 0.5],
        [0.5, 0.472],
        [0.5, -0.472],
        [0.496, -0.5],
        [0.452, -0.5],
        [0.448, -0.468],
        [0.448, 0.47],
        [0.452, 0.5],
    ].reverse();
    // Keep full detail on the chamber. Smaller vessels need fewer
    // radial segments at the lower resolution of a software renderer.
    const shapes = {
        box: new THREE.BoxGeometry(),
        soft: new RoundedBoxGeometry(1, 1, 1, 1, 0.06),
        tube: new THREE.CylinderGeometry(0.5, 0.5, 1, compact ? 16 : 24),
        vial: new THREE.CylinderGeometry(0.5, 0.5, 1, compact ? 8 : 12),
        cup: new THREE.LatheGeometry(
            [
                [0, 0],
                [0.047, 0],
                [0.049, 0.006],
                [0.047, 0.011],
                [0.058, 0.016],
                [0.065, 0.026],
                [0.071, 0.045],
                [0.076, 0.075],
                [0.081, 0.126],
                [0.08, 0.129],
                [0.075, 0.129],
                [0.073, 0.125],
                [0.069, 0.078],
                [0.062, 0.04],
                [0.056, 0.029],
                [0.045, 0.023],
                [0, 0.023],
            ].map(([x, y]) => new THREE.Vector2(x, y)),
            compact ? 18 : 32
        ),
        handle: new THREE.TorusGeometry(0.032, 0.007, 8, 20),
        lip: new THREE.TorusGeometry(0.5, 0.011, compact ? 3 : 4, compact ? 10 : 18),
        hopper: new THREE.CylinderGeometry(0.5, 0.192, 1, 28),
        drum: new THREE.CylinderGeometry(0.5, 0.5, 1, compact ? 64 : 96),
        rim: new THREE.TorusGeometry(0.5, 0.011, 6, compact ? 40 : 64),
        band: new THREE.LatheGeometry(
            profile.map(([x, y]) => new THREE.Vector2(x, y)),
            compact ? 64 : 96
        ),
        ball: new THREE.SphereGeometry(0.5, compact ? 9 : 16, compact ? 5 : 9),
        blade: blade(),
        stem: new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, true),
        ribbon: new THREE.CylinderGeometry(0.5, 0.5, 1, 96, 1, true),
        strip: new THREE.PlaneGeometry(),
    };

    const batches = new Map();
    const transform = new THREE.Object3D();
    const basis = new THREE.Matrix4();
    const at = (x = 0, z = 0, angle = 0, y = 0) => basis.makeRotationY(angle).setPosition(x, y, z);
    function part(shape, x, y, z, w, h, d, colour, finish = 'matte', rx = 0, ry = 0, rz = 0) {
        // Reserve full radial detail for the luminaires and chamber. Most
        // vessel lips are barely a tenth of a metre across.
        if (shape === 'rim' && w < 0.35 && finish !== 'glass') shape = 'lip';
        if (shape === 'tube' && w < 0.17) shape = 'vial';
        const key = section + shape + finish;
        if (!batches.has(key))
            batches.set(key, {
                geometry: shapes[shape],
                group: groups[section],
                material: materials[finish],
                instances: [],
            });
        transform.position.set(x, y, z);
        transform.rotation.set(rx, ry, rz, shape === 'stem' ? 'YXZ' : 'XYZ');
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
    const screen = painted(512, 290, ctx => ctx.fillRect(0, 0, 512, 290));
    materials.display = new THREE.MeshBasicMaterial({ map: screen, toneMapped: false });
    function panel(texture, x, y, z, w, h, rx = 0, material) {
        if (texture === screen) {
            part('strip', x, y, z, w, h, 1, 0xffffff, 'display', rx);
            return;
        }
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

    const haloMap = painted(256, 256, ctx => pool(ctx, 128, 128, 128, 128, 'white'));
    materials.shade = new THREE.MeshBasicMaterial({
        map: haloMap,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        toneMapped: false,
    });
    function stamp(x, y, z, w, d) {
        part('strip', x, y + 0.002, z, w, d, 1, 0x100906, 'shade', -pi / 2);
    }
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
        groups[section].add(light);
    }
    yield;
    buildArchitecture(scene, { stage, at, part, box, tube, ring, random, glow });
    const scanners = [];
    function monitor(x, y, z, w = 0.72) {
        stamp(x, y, z, 0.825, 0.511);
        box(x, y + 0.12, z - 0.05, 0.07, 0.25, 0.06, nickel, 'steel');
        soft(x, y + 0.018, z, 0.32, 0.036, 0.2, black, 'gloss');
        soft(x, y + 0.35, z, w, 0.58 * w + 0.04, 0.06, black, 'gloss', -0.16);
        panel(screen, x, y + 0.353, z + 0.032, w - 0.036, 0.56 * w, -0.16);
        box(x, y + 0.014, z + 0.26, 0.47, 0.028, 0.15, black);
        for (let i = 0; i < 5; i++)
            box(x, y + 0.029, z + 0.205 + i * 0.026, 0.42, 0.005, 0.013, slate);
    }

    function flask(x, y, z, h, colour) {
        const d = h * 0.55;
        stamp(x, y, z, 2.34 * d, 2.8 * d);
        tube(x, y + h * 0.32, z, d, h * 0.64, 0xedd7c9, 'glass');
        tube(x, y + h * 0.19, z, d * 0.94, h * 0.36, colour, 'gloss');
        tube(x, y + h * 0.78, z, d * 0.31, h * 0.36, 0xf9eae1, 'glass');
        part('ball', x, y + h * 0.63, z, d, h * 0.38, d, 0xecd5c5, 'glass');
        ring(x, y + h * 0.94, z, d * 0.31, nickel);
        ring(x, y + h * 0.04, z, d, nickel);
    }

    function grinder(x, y, z) {
        tube(x, y + 0.055, z, 0.39, 0.11, black);
        tube(x, y + 0.32, z, 0.23, 0.52, nickel);
        tube(x, y + 0.62, z, 0.37, 0.14, charcoal);
        box(x, y + 0.408, z + 0.112, 0.209, 0.236, 0.074, black, 'gloss');
        panel(screen, x, y + 0.444, z + 0.152, 0.142, 0.079);
        tube(x, y + 0.331, z + 0.148, 0.044, 0.035, bronze, 'brass', pi / 2);
        part('hopper', x, y + 0.808, z, 0.41, 0.316, 0.41, 0xcfc1a2, 'glass');
        part('hopper', x, y + 0.757, z, 0.321, 0.22, 0.321, 0x471c0a, 'gloss');
        tube(x, y + 0.992, z, 0.39, 0.096, 0xf7d8ba, 'glass');
        ring(x, y + 0.677, z, 0.334, nickel);
        tube(x, y + 1.03, z, 0.41, 0.04, black);
    }
    function legend(name, x, y, z, w, tilt = 0) {
        const text = painted(256, 64, ctx => {
            ctx.fillStyle = '#1f1b19';
            ctx.fillRect(0, 0, 256, 64);
            ctx.font = 'bold 46px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fff2df';
            ctx.fillText(name, 128, 49, 230);
        });
        panel(text, x, y, z, w, w * 0.25, tilt);
    }
    function espresso() {
        soft(0, 1.08, 0, 1.94, 0.12, 0.71, nickel, 'steel');
        soft(0, 1.44, -0.21, 1.93, 0.72, 0.32, nickel, 'brass');
        soft(0, 1.766, 0, 1.97, 0.321, 0.78, 0xa0331e, 'brass');
        soft(0, 1.766, 0.394, 1.892, 0.262, 0.032, bronze, 'brass');
        for (const side of [-1, 1]) {
            soft(side * 0.932, 1.396, 0.018, 0.15, 0.687, 0.564, 0xa63924, 'brass');
            tube(side * 0.893, 1.428, 0.334, 0.043, 0.595, nickel, 'brass');
            tube(side * 0.748, 1.777, 0.437, 0.092, 0.102, black, 'gloss', pi / 2);
        }
        for (let i = 0; i < 2; i++) {
            box(0, 1.935 + i * 0.034, 0.05, 1.737, 0.019, 0.483, nickel, 'steel');
            panel(screen, (i - 0.5) * 0.58, 1.778, 0.413, 0.197, 0.069);
        }
        // Pump control under the right group, aimed towards the barista.
        soft(0.82, 1.29, 0.352, 0.124, 0.143, 0.133, black, 'gloss');
        tube(0.82, 1.29, 0.421, 0.07, 0.028, nickel, 'steel', pi / 2);
        ring(0.82, 1.29, 0.436, 0.057, gold, 'lit', 0);
        legend('BREW', 0.82, 1.238, 0.419, 0.092);
        box(0, 1.601, 0.355, 1.84, 0.018, 0.02, 0xffffbe, 'lit');
        for (let i = -1; i < 2; i++) {
            const x = i * 0.55;
            tube(x, 1.779, 0.41, 0.189, 0.069, nickel, 'steel', pi / 2);
            tube(x, 1.779, 0.45, 0.142, 0.01, white, 'lit', pi / 2);
            for (let k = -6; k <= 6; k++) {
                const theta = k * 0.34;
                box(
                    x - 0.055 * Math.sin(theta),
                    1.779 + 0.055 * Math.cos(theta),
                    0.456,
                    0.003,
                    k % 2 ? 0.009 : 0.017,
                    0.002,
                    k < -4 ? red : black,
                    'matte',
                    0,
                    0,
                    theta
                );
            }
            tube(x, 1.779, 0.46, 0.023, 0.012, black, 'gloss', pi / 2);
            tube(x, 1.411, 0.23, 0.05, 0.042, bronze, 'brass');
            tube(x, 1.514, 0.18, 0.163, 0.198, nickel);
            tube(x + 0.12, 1.431, 0.27, 0.05, 0.4, black, 'gloss', pi / 2, -0.83);
            part('cup', x, 1.148, 0.23, 0.58, 0.61, 0.58, white, 'gloss');
            part('handle', x + 0.049, 1.191, 0.23, 0.65, 0.7, 0.65, white, 'gloss');

            for (let k = 0; k < 3; k++) {
                const u = x + 0.191 * (k - 1);
                // Invert the clean cups on the warming rack.
                part('cup', u, 2.107, 0.04, 0.58, 0.61, 0.58, white, 'gloss', pi);
                part('handle', u + 0.049, 2.064, 0.04, 0.65, 0.7, 0.65, white, 'gloss');
            }
        }
        for (let i = -16; i <= 16; i++) box(i * 0.05, 1.143, 0.15, 0.021, 0.01, 0.36, black);
        grinder(-1.42, 1.02, 0);
        grinder(2.04, 1.02, 0);
        // Ava lifts the tasting cup from this exact point on the counter.
        stamp(1.3, 1.02, 0.421, 0.238, 0.224);
        part('tube', 1.3, 1.024, 0.421, 0.096, 0.008, 0.096, white, 'gloss');
        part('tube', 1.3, 1.032, 0.421, 0.143, 0.008, 0.143, white, 'gloss');
        part('rim', 1.3, 1.037, 0.421, 0.139, 0.139, 0.329, white, 'gloss', pi / 2);
        ring(1.3, 1.04, 0.421, 0.14, bronze, 'brass');
    }

    function bench(length, depth = 1.03) {
        const count = Math.round(length / 0.76),
            width = length / count;
        box(0, 0.46, 0, length - 0.07, 0.9, depth - 0.16, black);
        box(0, 0.975, 0, length, 0.09, depth, bronze, 'brass');
        box(0, 1.014, 0, length, 0.013, depth + 0.002, 0x8d8482, 'steel');
        for (const sign of [-1, 1]) {
            for (const y of [0.078, 0.901]) {
                box(0, y, sign * (depth / 2 - 0.042), length - 0.09, 0.022, 0.027, red, 'lit');
                if (sign > 0)
                    part('strip', 0, y, depth / 2 + 0.001, length - 0.072, 0.248, 1, red, 'glow');
            }
            for (let i = 0; i < count; i++) {
                const x = -length / 2 + (i + 0.5) * width;
                const tint = i % 2 ? 0x756966 : 0x736765;
                box(
                    x,
                    0.487,
                    sign * (depth / 2 - 0.065),
                    width - 0.009,
                    0.787,
                    0.07,
                    tint,
                    'steel'
                );
                box(
                    x + width * 0.36,
                    0.71,
                    sign * (depth / 2 - 0.018),
                    0.014,
                    0.19,
                    0.014,
                    0x634231,
                    'brass'
                );
            }
        }
    }

    function rack(x, y, z, width = 0.58) {
        const scale = width / 0.58;
        stamp(x, y, z, width * 1.62, 0.39);
        box(x, y + 0.019, z, width, 0.038, 0.154, nickel, 'brass');
        for (const offset of [-1, 1])
            box(
                x + offset * (width / 2 - 0.009),
                y + 0.083,
                z,
                0.017,
                0.149,
                0.136,
                bronze,
                'steel'
            );
        box(x, y + 0.135, z, width, 0.013, 0.152, bronze, 'brass');
        for (let i = 0; i < 7; i++) {
            const u = x + ((i - 3) * width) / 7.5;
            const h = scale * (0.246 + 0.017 * (i % 2));
            tube(u, y + 0.03 + h * 0.5, z, 0.054 * scale, h, 0xe2e6ed, 'glass');
            tube(
                u,
                y + 0.033 + h * 0.29,
                z,
                0.046 * scale,
                h * 0.58,
                i % 3 ? 0x613018 : 0xbf6734,
                'gloss'
            );
            ring(u, y + 0.026 + h, z, 0.058 * scale, white);
            tube(u, y + 0.026 + h, z, 0.058 * scale, 0.012, 0xefc497, 'brass');
        }
    }

    function jar(x, y, z, h = 0.27, d = 0.135) {
        stamp(x, y, z, d * 2.5, d * 2.5);
        tube(x, y + 0.48 * h, z, d, h * 0.96, 0xefdcd5, 'glass');
        const fill = 0.11 + 0.61 * random();
        tube(
            x,
            y + 0.5 * h * fill,
            z,
            d * 0.93,
            h * fill,
            random() > 0.42 ? 0x462118 : 0xbe793e,
            'gloss'
        );
        tube(x, y + 0.964 * h, z, d * 1.03, 0.085 * h, random() > 0.45 ? bronze : black, 'steel');
        ring(x, y + 0.024, z, d, nickel);
    }

    function storage(side) {
        at(side * 3.88, -5.431);
        for (const x of [-1.29, 1.29]) {
            for (const z of [-0.228, 0.221]) {
                tube(x, 2.76, z, 0.019, 2.724, black);
                tube(x, 2.808, z, 0.036, 0.13, bronze);
            }
        }
        for (let j = 0; j < 3; j++) {
            const y = 1.61 + 0.61 * j;
            box(0, y, 0, 2.84, 0.046, 0.516, 0x623b26, 'steel');
            box(0, y - 0.028, 0.187, 2.7, 0.015, 0.023, 0xffc16e, 'lit');
            box(0, y + 0.022, 0.259, 2.79, 0.011, 0.018, 0xe5b989, 'brass');
            part('strip', 0, y - 0.088, -0.279, 2.875, 0.711, 1, 0xff983e, 'glow');
            if (j < 2) {
                for (let k = 0; k < 15; k++) {
                    const x = (k - 7) * 0.164;
                    if (random() > 0.083) {
                        if (k % 5 === 1) flask(x, y + 0.027, 0, 0.212 + random() * 0.083, gold);
                        else
                            jar(
                                x,
                                y + 0.027,
                                0,
                                0.197 + random() * 0.197,
                                0.102 + random() * 0.048
                            );
                    }
                }
            } else {
                for (let k = 0; k < 3; k++)
                    jar((k - 1) * 0.145, y + 0.027, 0.02, 0.2 + 0.041 * k, 0.126);
            }
        }
        for (let j = 0; j < 6; j++) {
            jar(-1.09 + j * 0.155, 1.02, 0.08, 0.192 + 0.14 * random(), 0.126);
        }
        rack(0.28, 1.02, 0.389);
        flask(0.89, 1.02, 0.26, 0.272, 0x81411b);
    }

    function microscope(x, y, z) {
        stamp(x, y, z, 0.68, 0.868);
        soft(x, y + 0.032, z, 0.33, 0.064, 0.446, white, 'matte');
        box(x, y + 0.076, z - 0.168, 0.223, 0.046, 0.147, black);
        soft(x, y + 0.228, z - 0.151, 0.099, 0.365, 0.098, white, 'matte', -0.126);
        soft(x, y + 0.417, z - 0.054, 0.159, 0.093, 0.273, white, 'matte', -0.058);
        tube(x, y + 0.336, z + 0.053, 0.135, 0.062, black);
        for (const sign of [-1, 1]) {
            tube(
                x + sign * 0.036,
                y + 0.283,
                z + 0.05,
                0.03,
                0.092,
                nickel,
                'steel',
                0,
                sign * 0.37
            );
            tube(x + sign * 0.045, y + 0.486, z + 0.055, 0.05, 0.127, black, 'steel', 0.52);
            tube(x + sign * 0.048, y + 0.544, z + 0.093, 0.061, 0.041, black, 'matte', 0.52);
        }
        box(x, y + 0.206, z + 0.036, 0.302, 0.019, 0.218, black);
        tube(x, y + 0.21, z + 0.043, 0.087, 0.016, 0xffebc4, 'lit');
        tube(x, y + 0.267, z - 0.125, 0.09, 0.18, black, 'matte', 0, pi / 2);
        tube(x, y + 0.097, z + 0.072, 0.12, 0.064, nickel);
    }

    yield;
    const vialMarkings = painted(256, 128, ctx => {
        ctx.fillStyle = '#eee3d1';
        ctx.fillRect(0, 0, 256, 128);
        ctx.fillStyle = '#332a27';
        ctx.font = 'bold 55px monospace';
        ctx.fillText('FUSE', 17, 56);
        for (let k = 0; k < 38; k++) ctx.fillRect(18 + k * 5.7, 67, 1 + ((k * 47) % 4), 39);
        ctx.fillStyle = '#fd3c12';
        ctx.fillRect(171, 22, 57, 31);
    });
    function scanner(x, y, z) {
        soft(x, y + 0.059, z, 1.17, 0.118, 0.67, nickel, 'steel');
        soft(x, y + 0.866, z, 1.148, 0.236, 0.648, white);
        box(x, y + 0.45, z - 0.238, 1.097, 0.819, 0.104, black);
        for (const side of [-1, 1]) {
            soft(x + side * 0.502, y + 0.45, z, 0.143, 0.82, 0.643, white, 'matte');
            box(x + side * 0.42, y + 0.492, z + 0.232, 0.024, 0.5, 0.021, 0xffd491, 'lit');
        }
        tube(x, y + 0.198, z, 0.493, 0.124, bronze);
        for (let i = 0; i < 8; i++) {
            const a = (pi * i) / 4;
            const cx = x + Math.cos(a) * 0.17,
                cz = z + Math.sin(a) * 0.17;
            if (i === 2) {
                // A clear optical cell directly between the collimator and
                // receiver. A narrow aperture keeps the beam off adjacent jars.
                tube(cx, y + 0.268, cz, 0.118, 0.02, black);
                tube(cx, y + 0.308, cz, 0.02, 0.062, 0xe4fbfb, 'glass');
                tube(cx, y + 0.34, cz, 0.025, 0.006, nickel, 'steel');
                tube(cx, y + 0.344, cz, 0.016, 0.004, black);
                for (const side of [-1, 1]) {
                    const sx = cx + 0.052 * side;
                    soft(sx, y + 0.304, cz, 0.038, 0.077, 0.038, black, 'gloss');
                    box(sx - side * 0.02, y + 0.304, cz, 0.01, 0.058, 0.018, nickel, 'steel');
                    box(sx - side * 0.027, y + 0.304, cz, 0.003, 0.046, 0.006, red, 'lit');
                }
                for (let k = 0; k < 12; k++) {
                    const w = k % 3 ? 0.009 : 0.017;
                    box(
                        cx - 0.057 + w * 0.5,
                        y + 0.281 + k * 0.004,
                        cz + 0.019,
                        w,
                        0.0014,
                        0.002,
                        0xe9c5a8,
                        'lit'
                    );
                }
                for (const side of [-1, 1]) {
                    tube(cx + 0.052 * side, y + 0.345, cz, 0.04, 0.008, bronze, 'brass');
                    tube(cx + 0.052 * side, y + 0.269, cz, 0.045, 0.012, nickel, 'steel');
                }
                continue;
            }
            jar(cx, y + 0.266, cz, 0.163, 0.078);
            tube(cx, y + 0.265, cz, 0.096, 0.012, black);
            tube(cx, y + 0.375, cz, 0.079, 0.058, white, 'matte');
            tube(cx, y + 0.354, cz, 0.08, 0.006, i % 2 ? red : gold, 'lit');
            tube(cx, y + 0.41, cz, 0.08, 0.012, bronze, 'brass');
            if (i === 1 || i === 3) panel(vialMarkings, cx, y + 0.384, cz + 0.04, 0.052, 0.025);
        }
        tube(x, y + 0.666, z, 0.11, 0.197, nickel);
        if (!scanners.length) {
            // Cantilevered reader control above the front lip of the bench.
            soft(x + 0.24, y + 0.093, z + 0.446, 0.174, 0.086, 0.338, charcoal, 'gloss');
            tube(x + 0.24, y + 0.137, z + 0.595, 0.074, 0.013, bronze, 'brass');
            ring(x + 0.24, y + 0.144, z + 0.595, 0.058, white, 'lit');
            legend('SCAN', x + 0.24, y + 0.09, z + 0.616, 0.122);
        }
        scanners.push(basis.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)));
        panel(screen, x - 0.212, y + 0.85, z + 0.331, 0.31, 0.151);
        box(x + 0.234, y + 0.847, z + 0.327, 0.189, 0.014, 0.024, red, 'lit');
    }

    yield;
    // Espresso bar with warm-lit storage, dark stone grinders and chrome rail.
    at(0, -5.221);
    bench(12.772);
    const bar = basis.clone();
    espresso();
    for (const side of [-1, 1]) {
        storage(side);
        at(side * 5.958, -0.29, (-side * pi) / 2);
        bench(8.774);
        if (side === -1) {
            monitor(2.979, 1.021, -0.173, 0.89);
            microscope(0.761, 1.02, 0.237);
            monitor(0.164, 1.02, -0.216, 0.698);
            rack(1.928, 1.02, 0.291);
            rack(-0.737, 1.02, 0.319);
            microscope(-1.857, 1.02, 0.078);
            monitor(-2.784, 1.02, -0.089, 0.812);
        } else {
            scanner(-2.49, 1.02, -0.147);
            monitor(-1.338, 1.02, 0.025, 0.713);
            rack(0.388, 1.02, 0.218);
            scanner(1.68, 1.02, -0.04);
            microscope(3.538, 1.02, 0.024);
        }
        for (let n = 0; n < 7; n++) {
            const x = -3.97 + n * 1.13;
            for (let j = 0; j < 2; j++) {
                flask(x + 0.18 * j, 1.02, -0.25, 0.197 + 0.033 * j, j ? 0x571b13 : 0xa9763c);
            }
        }
    }
    at();

    yield;
    // The foreground bench frames the experiment without blocking the aisle.
    at(-2.46, 2.943, 0.087);
    bench(2.047, 0.912);
    rack(0.551, 1.02, -0.198, 0.69);
    jar(0.192, 1.02, 0.161, 0.308, 0.168);
    jar(0.462, 1.02, 0.223, 0.344, 0.174);
    jar(0.73, 1.02, 0.116, 0.278, 0.148);
    flask(-0.157, 1.02, 0.127, 0.244, 0x721b11);
    microscope(-0.726, 1.02, -0.04);
    at();

    // Brushed bronze island. Narrow emissive bands sit under real metal lips,
    // with a soft halo on a separate, unlit cylindrical sleeve.
    const drum = (y, h, d, c, f = 'steel') => part('drum', 0, y + h / 2, 0, d, h, d, c, f);
    const ribbon = (y, h, d, c) => part('ribbon', 0, y, 0, d, h, d, c, 'glow');
    const metal = 0xa69e99;
    drum(0, 0.089, 2.695, black);
    drum(0.025, 0.02, 2.699, red, 'lit');
    drum(0.089, 0.748, 2.747, metal);
    drum(0.837, 0.031, 2.76, black);
    drum(0.868, 0.022, 2.78, red, 'lit');
    drum(0.89, 0.06, 2.76, bronze, 'brass');
    drum(0.95, 0.084, 2.859, metal, 'brass');
    drum(1.034, 0.005, 2.851, 0x978373, 'brass');
    stamp(0, 1.039, 0, 0.84, 0.84);
    ribbon(0.055, 0.278, 2.751, red);
    ribbon(0.88, 0.136, 2.794, 0xfe160c);
    drum(0.877, 0.006, 2.799, 0xffd4b7, 'lit');

    // A benchtop press with an enclosed preparation area. The outer
    // cylinder is the guard. Only the small graduated beaker holds coffee.
    drum(1.039, 0.021, 0.594, charcoal);
    drum(1.06, 0.069, 0.57, bronze, 'brass');
    drum(1.129, 0.007, 0.563, red, 'lit');
    drum(1.136, 0.038, 0.554, black);
    drum(1.174, 0.009, 0.518, nickel, 'brass');
    drum(1.183, 0.004, 0.477, 0xffe3bf, 'lit');
    drum(1.187, 0.003, 0.455, metal);
    // Isolated magnetic stirring platform with a white ceramic contact face.
    drum(1.19, 0.023, 0.183, black, 'gloss');
    drum(1.213, 0.007, 0.176, nickel);
    drum(1.22, 0.004, 0.166, 0xffd498, 'lit');
    drum(1.224, 0.005, 0.152, white);
    drum(1.229, 0.004, 0.084, 0xb6d8dc, 'glass');
    const mid = (cell.bottom + cell.rim) / 2;
    const outer = cell.radius / 0.448; // Inner radius of the lathed band profile.
    part('band', 0, mid, 0, outer, cell.rim - cell.bottom, outer, 0xdaf4ff, 'glass');
    ring(0, cell.rim, 0, outer - 0.002, 0xf2feff, 'glass');
    ring(0, cell.bottom, 0, outer - 0.002, 0xc6ebff, 'glass');
    // Reading marks every 25 mL. Cylinder area fixes each mark's height.
    const graduation = 0.000025 / (pi * cell.radius ** 2);
    for (const angle of [0.63, 2.38]) {
        at(0, 0, angle);
        for (let i = 1; i <= 12; i++) {
            const w = i % 4 === 0 ? 0.012 : i % 2 === 0 ? 0.008 : 0.004;
            box(
                0.009 - w / 2,
                cell.bottom + graduation * i,
                outer / 2,
                w,
                0.00053,
                0.00043,
                0xfff3d3
            );
        }
    }
    at();
    // The aspirator reaches over the rim into the sample. A paired inlet
    // directs two thin streams down the other side, clear of the release path.
    const nozzle = nickel;
    tube(0.023, 1.284, 0.021, 0.003, 0.071, nozzle);
    tube(0.023, 1.318, 0.021, 0.006, 0.006, black);
    tube(0.064, 1.318, 0.023, 0.004, 0.082, nozzle, 'steel', 0, pi / 2);
    tube(0.105, 1.286, 0.025, 0.005, 0.068, nozzle);
    tube(0.105, 1.317, 0.025, 0.008, 0.008, bronze);
    for (const side of [-1, 1]) {
        const x = 0.021 * side;
        tube(x, 1.362, -0.0895, 0.009, 0.151, bronze, 'brass', pi / 2);
        tube(x, 1.362, -0.014, 0.007, 0.024, nozzle, 'steel', pi / 2);
        tube(x, 1.35, -0.015, 0.006, 0.027, nozzle);
        tube(x, 1.337, -0.015, 0.006, 0.003, black);
        tube(x, 1.408, -0.164, 0.012, 0.438, nickel);
        tube(x, 1.362, -0.164, 0.021, 0.021, bronze);
        tube(x, 1.195, -0.164, 0.02, 0.01, black);
    }
    // Fixed bushings hold the two die rails and the retracting punch.
    at(0, 0, cell.angle);
    for (const side of [-1, 1]) {
        tube(side * 0.048, 1.609, -0.034, 0.026, 0.034, bronze, 'brass');
        tube(side * 0.048, 1.593, -0.034, 0.019, 0.004, black);
        tube(side * 0.151, 1.404, -0.147, 0.019, 0.43, nickel);
        for (const y of [1.201, 1.604]) tube(side * 0.151, y, -0.147, 0.033, 0.022, black);
    }
    at();
    drum(cell.guide - 0.014, 0.042, 0.051, black, 'gloss');
    drum(cell.guide - 0.014, 0.008, 0.053, bronze, 'brass');
    drum(1.621, 0.006, 0.457, 0xfff1d8, 'lit');
    drum(1.627, 0.018, 0.516, nickel);
    drum(1.645, 0.034, 0.52, metal, 'brass');
    drum(1.679, 0.009, 0.5, black);
    drum(1.688, 0.012, 0.444, bronze);
    drum(1.7, 0.052, 0.16, black);
    drum(1.752, 0.007, 0.157, nickel);
    ribbon(1.132, 0.072, 0.598, 0xff672d);
    ribbon(1.626, 0.049, 0.49, 0xffd5ad);

    // Reflections in the glass include the bright mullions, a fine seam and
    // a scattering of tiny airborne flecks. Alpha preserves the actual cube.
    yield;
    const crystal = painted(1024, 512, (ctx, w, h) => {
        ctx.fillStyle = '#fff3df0f';
        ctx.fillRect(0, 0, w, h);
        for (const [x, strength] of [
            [0.025, 0.32],
            [0.069, 0.12],
            [0.163, 0.9],
            [0.172, 0.35],
            [0.255, 0.44],
            [0.734, 0.3],
            [0.812, 0.27],
            [0.897, 0.36],
            [0.918, 0.21],
        ]) {
            const pos = x * w;
            const g = ctx.createLinearGradient(pos - 13, 0, pos + 13, 0);
            g.addColorStop(0, '#fff7e300');
            g.addColorStop(0.56, '#fff7e3a8');
            g.addColorStop(1, '#fff7e300');
            ctx.fillStyle = g;
            ctx.globalAlpha = strength;
            ctx.fillRect(pos - 13, 0, 26, h);
            ctx.fillStyle = '#ffead2bb';
            ctx.fillRect(pos - 1, 0, 2, h);
        }
        // Keep the protective housing clear of the volume marks on the cup.
        ctx.globalAlpha = 0.4;
        for (let i = 0; i < 1764; i++) {
            const r = random() ** 3 * 2 + 0.39;
            ctx.globalAlpha = 0.068 + random() * 0.35;
            ctx.fillStyle = '#fff2db';
            ctx.fillRect(random() * w, random() * h, r, r);
        }
    });
    const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.242, 0.242, 0.446, 96, 1, true),
        new THREE.MeshBasicMaterial({
            map: crystal,
            opacity: 0.39,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
        })
    );
    glass.position.y = 1.404;
    scene.add(glass);
    yield;
    const sampleMap = painted(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#dfd2bb';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 12119; i++) {
            const r = random() ** 3 * 3 + 1;
            ctx.fillStyle = i % 3 ? '#fff5d36b' : '#825d374b';
            ctx.fillRect(random() * w, random() * h, r, r);
        }
    });
    const prototype = new THREE.Mesh(
        new RoundedBoxGeometry(scale.width, scale.thickness, scale.width, 3, 0.0025),
        new THREE.MeshStandardMaterial({
            map: sampleMap,
            bumpMap: sampleMap,
            bumpScale: 0.000049,
            roughness: 0.74,
        })
    );
    const sample = new THREE.Group();
    sample.add(prototype);
    function setBlock(model) {
        sample.remove(prototype);
        prototype.geometry.dispose();
        prototype.material.dispose();
        // glTF front is +Z. Lay the marked face up on the die and scale
        // its two design units to the same width as the fallback.
        model.rotation.x = -pi / 2;
        model.scale.setScalar(scale.width / 2);
        model.traverse(mesh => {
            if (!mesh.isMesh) return;
            if (mesh.material.name === 'Recess') mesh.material.color.setHex(0x87674f);
            if (mesh.material.name === 'Powder') {
                mesh.material.bumpMap = sampleMap;
                mesh.material.bumpScale = 0.000065;
            }
        });
        indicator.bindSample(model);
        sample.add(model);
    }
    sample.position.y = cell.seat + scale.thickness / 2;
    sample.rotation.y = cell.angle;
    scene.add(sample);
    yield;
    const indicator = createApparatus(scene, sample, screen, { bar, scanners, random, sampleMap });
    indicator.bindSample(prototype);

    // Release pad on the operator side of the island.
    tube(-1.22, 1.061, 0.62, 0.086, 0.044, black, 'gloss');
    tube(-1.22, 1.082, 0.62, 0.077, 0.012, nickel, 'steel');
    ring(-1.22, 1.089, 0.62, 0.06, gold, 'lit');
    legend('PRESS', -1.049, 1.041, 0.62, 0.157, -pi / 2);

    // Recessed operator display at the foot of the mixing vessel.
    at(0, 0, 0.34);
    soft(0, 1.098, 0.666, 0.421, 0.236, 0.041, black, 'gloss', -1.154);
    panel(screen, 0, 1.12, 0.676, 0.38, 0.215, -1.154);
    // Objects visitors see closest to the camera.
    at(0, 0, 0.34);
    rack(-0.844, 1.039, 0.31, 0.477);
    jar(-0.784, 1.039, 0.622, 0.24, 0.138);
    jar(-0.614, 1.039, 0.582, 0.197, 0.127);
    flask(-0.892, 1.039, 0.034, 0.216, 0x855033);
    flask(0.678, 1.039, 0.287, 0.226, 0x7c2d08);
    flask(0.924, 1.039, 0.162, 0.165, 0x462018);
    flask(0.924, 1.039, 0.453, 0.18, 0xad591b);
    stamp(0.792, 1.039, 0.718, 0.68, 0.496);
    soft(0.792, 1.076, 0.718, 0.378, 0.073, 0.288, nickel, 'brass');
    tube(0.792, 1.127, 0.718, 0.254, 0.035, nickel, 'steel');
    // Reference specimens on the island balance.
    for (const offset of [-0.016, 0.016]) {
        soft(
            0.792 + offset,
            1.1445 + scale.thickness / 2,
            0.718,
            scale.width,
            scale.thickness,
            scale.width,
            white
        );
        box(0.792 + offset, 1.1445 + scale.thickness, 0.721, 0.0073, 0.00027, 0.00056, red);
    }
    box(0.796, 1.081, 0.868, 0.192, 0.032, 0.007, 0x120e0c);
    box(0.864, 1.081, 0.874, 0.034, 0.013, 0.004, 0xffad57, 'lit');
    at(-0.062, 1.087, 0.023);
    stamp(0, 1.039, 0, 0.761, 0.576);
    soft(0, 1.063, 0, 0.47, 0.046, 0.307, 0x261e18, 'matte');
    box(0.003, 1.064, 0.005, 0.451, 0.026, 0.302, 0xb79d7e);
    yield;
    const bookTitle = painted(256, 92, (ctx, w, h) => {
        ctx.fillStyle = '#1e1814';
        ctx.fillRect(0, 0, w, h);
        ctx.font = 'italic 900 72px sans-serif';
        ctx.fillStyle = '#ea2718';
        ctx.textAlign = 'center';
        ctx.fillText('FUSE', 128, 69);
    });
    panel(bookTitle, 0, 1.087, 0, 0.183, 0.075, -pi / 2);
    tube(0.309, 1.051, 0.004, 0.018, 0.28, black, 'brass', pi / 2);
    at();

    // Permanent task lighting. Bake the static geometry into instanced batches.
    const culls = [];
    const frustum = new THREE.Frustum();
    const foyer = new THREE.Box3(
        new THREE.Vector3(-6.6, -0.14, 5.735),
        new THREE.Vector3(6.6, 4.3, 9.75)
    );
    const projection = new THREE.Matrix4();
    for (const { geometry, material, instances, group } of batches.values()) {
        yield;
        const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
        instances.forEach(([matrix, colour], i) => {
            mesh.setMatrixAt(i, matrix);
            mesh.setColorAt(i, colour);
        });
        mesh.receiveShadow = true;
        mesh.castShadow = ![
            materials.glass,
            materials.lit,
            materials.glow,
            materials.shade,
            materials.display,
        ].includes(material);
        mesh.matrixAutoUpdate = false;
        mesh.userData.backdrop =
            material.isMeshStandardMaterial && !material.transparent && material !== materials.leaf;
        // Fill the depth buffer with hardware and team silhouettes before
        // shading the broad concrete surfaces behind them.
        if (material === materials.cement) mesh.renderOrder = 10;
        if (geometry === shapes.lip) mesh.castShadow = false;
        if (instances.length > 8)
            culls.push(visibilityBatch(mesh, instances, geometry === shapes.lip));
        group.add(mesh);
    }

    // The skyline faces west. Real directional shadows from the glazing,
    // instruments and benches extend away from the sunset.
    scene.background = new THREE.Color(0x30211c);
    scene.add(new THREE.HemisphereLight(0xe7eeff, 0xb88179, 0.645));
    const sun = new THREE.DirectionalLight(0xffbd83, 4.42);
    sun.position.set(-8, 3, -2);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
        left: -8,
        right: 8,
        top: 6,
        bottom: -5,
        near: 0.1,
        far: 23,
    });
    sun.shadow.bias = -0.00036;
    sun.shadow.normalBias = 0.009;
    const shadowSize = compact
        ? 896
        : window.matchMedia('(max-width: 640px)').matches
          ? 1024
          : 1536;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    scene.add(sun);
    const bounce = new THREE.DirectionalLight(0xadcfff, 0.675);
    bounce.position.set(4.8, 2.35, 1.65);
    scene.add(bounce);
    const pendant = new THREE.PointLight(0xfff1df, 9.25, 5.24, 2);
    pendant.position.set(0, 2.94, 0.35);
    // Share one local light between the machines. Positions are in metres,
    // just in front of the working tool so its silhouette catches the light.
    const taskLights = {
        grain: [3.71, 1.38, 2.59, 0.24],
        blend: [2.21, 1.69, 2.5, 0.31],
        press: [0.09, 1.56, 0.13, 0.085],
        heat: [0, 1.55, -4.66, 0.36],
        stir: [0.1, 1.45, 0.15, 0.089],
        assay: [5.5, 1.49, -2.81, 0.24],
    };
    const scannerLight = new THREE.PointLight(0xffa761, 0, 1.56, 2);
    scannerLight.userData.liveLight = true;
    scene.add(pendant, scannerLight);
    for (const [x, y, z, color, power, reach] of [
        [-3.85, 2.336, -4.526, 0xffb475, 5.34, 4.65],
        [3.85, 2.336, -4.526, 0xffb475, 5.34, 4.65],
        [0, 2.33, -4.335, 0xff3e25, 2.1, 3.02],
    ]) {
        const light = new THREE.PointLight(color, power, reach);
        light.position.set(x, y, z);
        scene.add(light);
    }
    for (const side of [-1, 1]) {
        for (const y of [1.56, 2.17, 2.78]) {
            glow(side * 3.88, y, -5.122, 4.2, 0.375, 0xff8d32, 0.259);
        }
        glow(side * 3.81, 0.865, -4.64, 5.7, 0.165, 0xff3323, 0.193);
    }
    glow(0, 1.133, 0.272, 0.85, 0.086, 0xff652a, 0.16);
    glow(0, 1.622, 0.228, 0.65, 0.074, 0xffc99c, 0.18);

    const priorView = new THREE.Matrix4();
    let priorHeight = 0;
    function update(time, camera, renderer, cue) {
        if (!renderer.shadowMap.needsUpdate) {
            projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            // The static rack instances only change when the eye moves.
            const height = renderer.domElement.height;
            if (!priorView.equals(projection) || height !== priorHeight) {
                priorHeight = height;
                priorView.copy(projection);
                frustum.setFromProjectionMatrix(projection);
                const focal = (height * camera.projectionMatrix.elements[5]) / 2;
                for (const cull of culls) cull(frustum, camera.position, focal);
            }
        }
        breeze.value = time;
        indicator.update(time, renderer, cue);
        if (cue?.pilot) {
            // Follow the batch clock, even if the camera stays put. Each
            // lamp fades to zero before the next machine takes over.
            const { active, phase } = cue.pilot;
            const lamp = taskLights[active];
            scannerLight.intensity = 0;
            if (lamp) {
                scannerLight.position.fromArray(lamp);
                scannerLight.intensity =
                    lamp[3] * THREE.MathUtils.smoothstep(Math.min(phase, 1 - phase), 0, 0.1);
            }
        } else {
            // The close-up timeline has its own scanning head.
            const phase = time * 1.15;
            const wave = Math.sin(phase);
            scannerLight.position.set(
                0.147 * wave,
                sample.position.y + 0.034 * wave + 0.065,
                0.163 * Math.cos(phase)
            );
            scannerLight.intensity = 0.067 + 0.014 * wave;
        }
        sun.intensity = 4.42 + 0.22 * Math.sin(0.19 * time);
        if (groups.entry)
            groups.entry.visible =
                camera.position.z < 5.735 &&
                (renderer.shadowMap.needsUpdate || frustum.intersectsBox(foyer));
        groups.roof.visible = camera.position.y < 3.75;
        groups.east.visible = camera.position.x < 6.2;
        groups.west.visible = camera.position.x > -6.2;
        atmosphere.update(time, camera, renderer);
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
    // One draw for the soft pool under each body and both shoe contacts.
    const decals = new THREE.InstancedMesh(plane, contact, crewSize * 3);
    decals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    decals.frustumCulled = false;
    decals.count = 0;
    scene.add(decals);
    const poolShape = new THREE.Matrix4()
        .makeRotationX(-pi / 2)
        .scale(new THREE.Vector3(0.91, 0.65, 1));
    const foot = new THREE.Matrix4();
    function shoe(slot, joint) {
        joint.updateWorldMatrix(true, false);
        // Blender places the ankle 105 mm above the floor and 55 mm
        // behind the centre of the sole. Lose contact as the leg lifts.
        const m = joint.matrixWorld.elements;
        const contact = 1 - THREE.MathUtils.smoothstep(m[13], 0.11, 0.169);
        const a = contact * 0.246,
            b = contact * 0.402;
        foot.set(
            a * m[10],
            -b * m[8],
            0,
            m[12] + 0.055 * m[8],
            0,
            0,
            1,
            0.014,
            -a * m[8],
            -b * m[10],
            0,
            m[14] + 0.055 * m[10],
            0,
            0,
            0,
            1
        );
        decals.setMatrixAt(slot, foot);
    }
    function shadow(left, right) {
        const slot = decals.count;
        decals.count += left && right ? 3 : 1;
        return (x, z) => {
            decals.setMatrixAt(slot, poolShape.setPosition(x, 0.013, z + 0.016));
            if (left && right) {
                shoe(slot + 1, left);
                shoe(slot + 2, right);
            }
            decals.instanceMatrix.needsUpdate = true;
        };
    }
    return {
        sample,
        setBlock,
        inspect: indicator.inspect,
        sound: indicator.sound,
        shadow,
        update,
        setExperiment: indicator.setExperiment,
    };
}
