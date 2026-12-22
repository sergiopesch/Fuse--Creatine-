// Fine grooming for close views. All lengths are in millimetres in the
// unscaled head frame. Build roots from the actual decoded surface, so the
// light and fallback models share the same fit without shipping a hair mesh.
import {
    BufferAttribute,
    BufferGeometry,
    InstancedBufferGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Mesh,
    ShaderMaterial,
    UniformsLib,
    UniformsUtils,
    Vector3,
    Color,
    MathUtils,
} from 'three';

const { sin, abs, PI } = Math;
const { smoothstep } = MathUtils;
const hair = {
    mira: [0x241711, 0x543727, 0.46],
    ava: [0x1b1210, 0x462c20, 1],
    nina: [0x542615, 0xa7552d, 0.65],
    max: [0x171313, 0x3a241f, 0.34],
    theo: [0x5c341b, 0xbc793f, 0.43],
    jules: [0x291b16, 0x66462f, 0.87],
};

function frame(mesh) {
    const packed = /_(locks|hair|head)$/.test(mesh.parent.name);
    const scale = packed ? mesh.scale.x * 1000 : 1000;
    const origin = packed ? mesh.position.clone().multiplyScalar(1000) : new Vector3();
    const attrs = mesh.geometry.attributes;
    const read = (attr, i) => new Vector3().fromBufferAttribute(attr, i);
    return {
        point: i => read(attrs.position, i).multiplyScalar(scale).add(origin),
        normal: i => read(attrs.normal, i).normalize(),
        shift: (i, k) => read(mesh.geometry.morphAttributes.position[k], i).multiplyScalar(scale),
    };
}

// Screen-facing strips taper at the tips. Once a fibre is narrower than
// a pixel, trade coverage for width to avoid sparkling during a dolly.
function fibreMaterial(pose, swing, lead) {
    const material = new ShaderMaterial({
        uniforms: {
            ...UniformsUtils.clone(UniformsLib.lights),
            pose: { value: pose },
            lidLead: { value: lead },
            swing: { value: swing },
            pixel: { value: 0 },
        },
        lights: true,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        vertexShader: `
            uniform float pose[13], pixel, lidLead;
            uniform vec4 swing;
            attribute vec4 axis;
            attribute vec3 dye, deltaA, deltaB, deltaC;
            attribute float kind;
            attribute vec2 family;
            varying vec4 ink;
            varying float side;
            #if NUM_DIR_LIGHTS > 0
                struct DirectionalLight { vec3 direction; vec3 color; };
                uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
            #endif
            void main() {
                vec3 p = position;
                // The beard follows jaw and cheek motion. Brows and lashes have
                // their own offsets. The fourth type shares the bob spring.
                if (kind==1.) {
                    p += deltaA*pose[0] + deltaB*pose[4] + deltaC*pose[9];
                    float upper = exp(-pow((abs(p.y-.047))/.012,2.));
                    p.x-=pose[12]*.46*p.x*upper*exp(-pow(abs(p.x)/.037,2.));
                    p.x+=.0021*pose[10]*(1.-smoothstep(.023,.052,p.y));
                }
                if (kind==2.) p += deltaA*pose[1];
                if (kind==3.) {
                    float lid = pose[6]+lidLead*sign(p.x)*pose[6]*(1.-pose[6]);
                    p += deltaA*lid + deltaB*pose[3]+deltaC*pose[7];
                    // The tips roll down with the upper lid at contact.
                    float fold = smoothstep(0.,.006,-deltaA.y)*lid*family.x;
                    p.y -= .0051*fold;
                    p.z += .00076*fold*(1.-family.x);
                }
                if (kind==4.) p += cross(vec3(swing.y,swing.x,0.),deltaA);
                // At portrait distances, split each guide into a small
                // family. Keep the original root on the lid through blinks.
                float sibling = float(gl_InstanceID);
                float phase = family.y*6.283+2.4*sibling;
                float t = family.x;
                float spread = kind==3. ? .00029*t : kind==2. ? .00068 :
                    kind==1. ? .00139 : kind>=5. ? .00105 : .00266;
                float twist = phase + sin(phase*3.)*t*(kind==0. || kind==4. ? 5. : 1.5);
                vec3 drift = vec3(sin(twist),cos(phase*4.+2.*t),cos(twist));
                if (sibling>0.) p += drift*spread*(.49+.48*t);
                if (kind==6.) {
                    vec2 turn = mix(swing.xy,swing.zw,deltaB.x);
                    p += cross(vec3(turn.y,turn.x,0.),deltaA);
                }
                vec4 eye = modelViewMatrix*vec4(p,1.);
                vec3 tangent = normalize(mat3(modelViewMatrix)*axis.xyz);
                vec3 view = normalize(-eye.xyz);
                vec3 width = cross(tangent,view);
                width /= max(.001,length(width));
                side = sign(axis.w);
                float scale = length(modelViewMatrix[0].xyz);
                float radius = abs(axis.w)*scale;
                float halfPixel = max(.000001,-eye.z*pixel);
                float proximity = halfPixel/scale;
                float layer = 1.-smoothstep(.00014,.00029,proximity);
                radius *= sibling>0. ? .53 : 1.-.22*layer;
                float coverage = min(.84,.45*radius/halfPixel);
                if (sibling>0.) coverage *= layer*(kind==3. ? .43 : .85);
                eye.xyz += width*side*max(2.1*halfPixel,radius);
                float fade = 1.-smoothstep(.00057,.0017,halfPixel/scale);
                vec3 colour = dye*.54;
                #if NUM_DIR_LIGHTS > 0
                    vec3 L = directionalLights[0].direction;
                    vec3 N = normalize(mat3(modelViewMatrix)*(position-vec3(0.,.122,-.018)));
                    float glint = dot(tangent,normalize(view+L))+.095;
                    float key = clamp(.52+.55*dot(N,L),.04,1.);
                    colour += key*directionalLights[0].color*
                        (.41*dye+.114*sqrt(dye)*exp(-53.*glint*glint));
                #endif
                ink = vec4(colour*(1.+.26*sin(phase)),coverage*fade);
                gl_Position = projectionMatrix*eye;
            }`,
        fragmentShader: `
            varying vec4 ink;
            varying float side;
            void main() {
                gl_FragColor = vec4(ink.rgb, ink.a*(1.-smoothstep(.0,1.,abs(side))));
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    material.forceSinglePass = true;
    return material;
}

export function* groom(face, locks, guides, swing) {
    const id = face.material.name.split(' ')[0];
    const [base, tip, curl] = hair[id];
    let seed = base;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const jitter = () => random() * 2 - 1;
    const root = new Color(base),
        highlight = new Color(tip);
    const tint = () =>
        root
            .clone()
            .lerp(highlight, random() ** 2)
            .multiplyScalar(0.44 + random() * 0.8);
    // A head uses nearly the whole 16-bit vertex range. Write straight into
    // the final types instead of growing and converting a dozen lists.
    const room = 65536;
    const points = new Float32Array(room * 3),
        axis = new Float32Array(room * 4),
        dye = new Float32Array(room * 3),
        kind = new Uint8Array(room),
        family = new Uint8Array(room * 2),
        deltaA = new Int16Array(room * 3),
        deltaB = new Int16Array(room * 3),
        deltaC = new Int16Array(room * 3),
        index = [];
    let used = 0;
    // Hair motion is measured in fractions of a metre. Normalized
    // signed shorts preserve 31 micron precision across both exports.
    function offset(array, i, x, y, z) {
        array[i] = Math.round(x * 32767);
        array[i + 1] = Math.round(y * 32767);
        array[i + 2] = Math.round(z * 32767);
    }
    const zero = new Vector3();
    function fibre(path, radius, pigment, type = 0, a = zero, b = zero, c = zero) {
        const tangent = new Vector3();
        const seed = (used * 3 * 0.381966) % 1;
        for (let k = 0; k < path.length; k++) {
            const i = used;
            const p = path[k];
            const t = k / (path.length - 1);
            tangent
                .subVectors(path[Math.min(k + 1, path.length - 1)], path[Math.max(0, k - 1)])
                .normalize();
            const r =
                0.001 * radius * (1 - 0.94 * t * t) * (type === 5 ? smoothstep(t, 0, 0.58) : 1);
            const colour = 0.63 + 0.52 * t;
            const bend = type === 4 ? smoothstep(144 - p.y, 0, 180) * 0.001 : 0;
            for (const sign of [-1, 1]) {
                const at = used++;
                const at3 = at * 3;
                points[at3] = p.x * 0.001;
                points[at3 + 1] = p.y * 0.001;
                points[at3 + 2] = p.z * 0.001;
                axis[at * 4] = tangent.x;
                axis[at * 4 + 1] = tangent.y;
                axis[at * 4 + 2] = tangent.z;
                axis[at * 4 + 3] = sign * r;
                dye[at3] = pigment.r * colour;
                dye[at3 + 1] = pigment.g * colour;
                dye[at3 + 2] = pigment.b * colour;
                kind[at] = type;
                family[at * 2] = Math.round(255 * t);
                family[at * 2 + 1] = Math.round(255 * seed);
                offset(deltaC, at3, c.x * 0.001, c.y * 0.001, c.z * 0.001);
                if (type === 6) {
                    const leverage = 0.001 * smoothstep(187 - p.y, 0, 122);
                    offset(
                        deltaA,
                        at3,
                        p.x * leverage,
                        (p.y - 187) * leverage,
                        (p.z + 14) * leverage
                    );
                    offset(deltaB, at3, Number(id === 'ava'), 0, 0);
                    continue;
                }
                if (type === 4) offset(deltaA, at3, p.x * bend, p.y * bend, (p.z + 14) * bend);
                else offset(deltaA, at3, a.x * 0.001, a.y * 0.001, a.z * 0.001);
                offset(deltaB, at3, b.x * 0.001, b.y * 0.001, b.z * 0.001);
            }
            if (k) index.push(i - 2, i - 1, i, i, i - 1, i + 1);
        }
    }

    // Comb independent fibres along the two edges of the refined guides.
    // Vary the lift and arc within each bundle. Only a few break away.
    const cap = frame(locks);
    for (const rails of guides) {
        yield;
        const edges = rails.map(([i, j]) => [cap.point(i), cap.point(j), cap.normal(i)]);
        const bob = id === 'nina' && edges.some(([p]) => p.y < 88);
        const count = bob ? 21 : { jules: 5, ava: 7, mira: 12, max: 12, theo: 9, nina: 8 }[id];
        for (let h = 0; h < count; h++) {
            const spread = jitter() * 0.89;
            const phase = random() * PI * 2;
            const lift = h === 0 ? 3.5 + random() * 5 : 0.65 + 3.5 * random();
            const path = [];
            // Long guides already have three cubic samples per span.
            const step = edges.length > 22 && h !== 0 ? 2 : 1;
            const sweep = jitter(),
                tail = random();
            for (let i = 0; i < edges.length + step - 1; i += step) {
                const [a, b, n] = edges[Math.min(i, edges.length - 1)];
                const t = Math.min(1, i / (edges.length - 1));
                const envelope = sin(PI * t);
                const ripple = sin(phase + t * (5 + 9 * curl));
                const p = a.clone().lerp(b, 0.5 + spread + 0.23 * curl * ripple);
                p.addScaledVector(n, -1.4 + (lift + 2.3 + 1.2 * curl * ripple) * envelope);
                if (bob) {
                    const f = smoothstep(159 - p.y, 0, 145);
                    const r = sin(phase + 16 * t);
                    p.x += f * (sweep * 11 + r * 4);
                    p.z += f * (sweep * 6 + r * 3);
                    p.y -= f * f * (tail * 24 - 10);
                    p.addScaledVector(n, (3 + 5 * tail) * smoothstep(t, 0, 0.24));
                }
                path.push(p);
            }
            fibre(path, (bob ? 0.125 : 0.099) + 0.178 * random(), tint(), id === 'nina' ? 4 : 0);
        }
    }

    // Read the exposed first row of the scalp feather. The lowest
    // density samples lie just under the skin at the temples. Interpolate
    // between neighbours so the fade does not follow polygon boundaries.
    const { color, ribbon } = locks.geometry.attributes;
    const line = [];
    for (let i = 0; i < color.count; i++) {
        if (ribbon.getY(i) || color.getX(i) > 0.065 * color.getY(i)) continue;
        const p = cap.point(i);
        if (p.z > 39 && p.y > 150) line.push(p);
    }
    line.sort((a, b) => a.x - b.x);
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
            b = line[i];
        if (b.x - a.x < 0.02 || b.distanceTo(a) > 35) continue;
        yield;
        const count = Math.ceil(a.distanceTo(b) * (id === 'jules' ? 2.62 : 3.68));
        for (let j = 0; j < count; j++) {
            const p = a.clone().lerp(b, (j + random()) / count);
            const length = 20 + 22 * random();
            const bend = jitter() * 3 + sin(p.x * 0.26) * 3;
            // Small temple groups have shallower roots and shorter baby hairs.
            const temple = smoothstep(abs(p.x), 33, 70);
            const tuft = sin(0.22 * p.x + 0.75 * sin(0.61 * p.x));
            const start = jitter() * 3.7 - 2.3 + 1.98 * tuft - 1.9 * temple;
            const fine = random() < 0.26;
            const wisp = fine ? 3 + 4 * random() : 1;
            const normal = new Vector3(p.x * 1.42, 0, p.z).normalize();
            const path = [];
            const flow =
                id === 'max'
                    ? -27
                    : id === 'theo'
                      ? 31
                      : id === 'nina'
                        ? 32
                        : id === 'jules'
                          ? 26
                          : p.x * 0.17 + 6;
            for (let k = 0; k <= 8; k++) {
                const t = k / 8;
                const u = length * t + start + (fine ? 4.7 * t : 0);
                const sweep =
                    3.5 * tuft * (1 - t) +
                    flow * (0.44 + 0.56 * t) * t +
                    wisp * sin(t * 4.6) * temple +
                    bend * sin(t * 3.4) +
                    3 * sin(t * 4 + p.x * 0.07);
                const exposure = -1.2 + 1.8 * tuft + (fine ? 7 : 6) * sin(PI * t) - 0.01 * u * u;
                const v = p.clone().addScaledVector(normal, exposure);
                v.y += u;
                v.x += normal.z * sweep;
                v.z -= normal.x * sweep;
                path.push(v);
            }
            fibre(path, (fine ? 0.062 : 0.096) + 0.122 * random(), tint(), 5);
        }
    }
    // Ava's gathered curls and Jules' broken waves have loose outer loops.
    // Carry the loop off the guide and back into the underlying volume.
    if (id === 'ava' || id === 'jules') {
        const puff = id === 'ava';
        for (let j = 0; j < (puff ? 139 : 65); j++) {
            yield;
            const angle = random() * PI * 2;
            const phase = random() * PI * 2;
            const arc = 5 + 6 * random();
            const width = 3 + random() * (puff ? 9 : 6);
            const path = [];
            const x = sin(angle),
                z = Math.cos(angle);
            const origin = puff ? new Vector3(-16, 248, -62) : new Vector3(0, 183, 0);
            const height = jitter();
            for (let k = 0; k <= 16; k++) {
                const t = k / 16;
                const u = phase + t * arc;
                const r = (puff ? 102 : 108) + width * sin(u) - 16 * (2 * t - 1) ** 4;
                const h = (puff ? 67 : 61) * height + width * Math.cos(u) + 29 * (t - 0.5);
                const round = Math.sqrt(Math.max(0.16, 1 - (h / (puff ? 93 : 85)) ** 2));
                const v = angle + 0.52 * (t - 0.5) + 0.064 * sin(0.91 * u);
                const p = new Vector3(r * sin(v) * round, h, r * Math.cos(v) * round);
                if (!puff) p.y += 12 + 9 * z;
                path.push(p.add(origin));
            }
            for (let w = 0; w < 2; w++) {
                const offset = new Vector3(x * jitter(), jitter(), z * jitter()).multiplyScalar(
                    1.61
                );
                fibre(
                    path.map(p => p.clone().add(offset)),
                    0.11 + random() * 0.21,
                    tint()
                );
            }
        }
    }
    const skull = frame(face);
    const {
        attributes: { socket },
        index: triangles,
    } = face.geometry;
    const lashes = [],
        lower = [];
    for (let i = 0; i < socket.count; i++) {
        if (socket.getZ(i)) continue;
        if (socket.getW(i) > 0.999) lashes.push(i);
        else if (skull.shift(i, 6).y > 0.01) lower.push(i);
    }
    lashes.sort((a, b) => skull.point(a).x - skull.point(b).x);
    for (let j = 1; j < lashes.length; j++) {
        yield;
        const a = lashes[j - 1],
            b = lashes[j];
        const start = skull.point(a),
            end = skull.point(b);
        if (start.x * end.x < 0) continue;
        for (let i = 0; i < 9; i++) {
            const t = (i + random()) / 9;
            const p = start.clone().lerp(end, t);
            const x = abs(p.x);
            const arc = smoothstep(x, 18, 38) * (1 - 0.26 * smoothstep(x, 48, 57));
            const length = (4 + random() * 3.3) * arc;
            const lean = (p.x - Math.sign(p.x) * 25) * 0.018 + jitter() * 0.2;
            const bend = skull.shift(a, 6).lerp(skull.shift(b, 6), t);
            const gaze = skull.shift(a, 3).lerp(skull.shift(b, 3), t);
            const path = [0, 0.4, 0.75, 1].map(
                u =>
                    new Vector3(
                        p.x + lean * length * u,
                        p.y + length * u * (0.93 * u - 0.45),
                        p.z + length * u * (1 - 0.21 * u)
                    )
            );
            fibre(
                path,
                0.112 + 0.12 * random(),
                root.clone().multiplyScalar(0.36),
                3,
                bend,
                gaze,
                skull.shift(a, 7).lerp(skull.shift(b, 7), t)
            );
        }
    }
    // Lower lashes curl away from the tear line. Bind each root to its
    // own pair of vertices, including the lower lid lift during a blink.
    lower.sort((a, b) => skull.point(a).x - skull.point(b).x);
    for (let j = 1; j < lower.length; j++) {
        yield;
        const a = lower[j - 1],
            b = lower[j];
        const start = skull.point(a),
            end = skull.point(b);
        if (start.x * end.x < 0 || start.distanceTo(end) > 10) continue;
        for (let k = 0; k < 6; k++) {
            const t = (k + random()) / 6;
            const rootPoint = start.clone().lerp(end, t);
            const fan = smoothstep(abs(rootPoint.x), 20, 39);
            const length = (1.63 + random() * 2.37) * fan;
            if (length < 0.8) continue;
            rootPoint.y -= 0.42;
            const lean = Math.sign(rootPoint.x) * (0.16 + 0.55 * fan) + 0.47 * jitter();
            const path = [0, 0.36, 0.72, 1].map(
                u =>
                    new Vector3(
                        rootPoint.x + lean * length * u,
                        rootPoint.y - length * u * (0.42 + 0.47 * u),
                        rootPoint.z + 0.17 + length * u * (0.93 - 0.21 * u)
                    )
            );
            const offset = k => skull.shift(a, k).lerp(skull.shift(b, k), t);
            fibre(
                path,
                0.053 + 0.048 * random(),
                root.clone().multiplyScalar(0.54),
                3,
                offset(6),
                offset(3),
                offset(7)
            );
        }
    }
    // Sample the actual cheek, lip and brow triangles by area. The same
    // barycentric weights transfer the animated offsets to each root.
    const beard = id === 'theo' || id === 'jules';
    const arch = { mira: 22, ava: 24, nina: 18, max: 21, jules: 17, theo: 17 }[id];
    const seam = { jules: 79, theo: 77 }[id];
    for (let i = 0; i < triangles.count; i += 3) {
        if (i % 384 === 0) yield;
        const ids = [0, 1, 2].map(k => triangles.getX(i + k));
        const [a, b, c] = ids.map(skull.point);
        if (Math.max(a.z, b.z, c.z) < 28 || Math.min(a.y, b.y, c.y) > 160) continue;
        const upper = a.y > 122;
        if (!upper && (!beard || a.y > 104)) continue;
        const area = b.clone().sub(a).cross(c.clone().sub(a)).length() * 0.5;
        const n = Math.floor(area * (upper ? 0.21 : 0.135) + random());
        for (let j = 0; j < n; j++) {
            const u = Math.sqrt(random()),
                v = random() * u;
            const mix = ([p, q, r]) =>
                p
                    .multiplyScalar(1 - u)
                    .addScaledVector(q, u - v)
                    .addScaledVector(r, v);
            const p = mix([a.clone(), b, c]);
            const x = abs(p.x),
                side = Math.sign(p.x),
                y = 122 - p.y;
            if (p.z < 30 || x > 85) continue;
            const shift = k => mix(ids.map(id => skull.shift(id, k)));
            const normal = mix(ids.map(skull.normal)).normalize();
            if (upper) {
                const t = (x - 16) / 43;
                if (t < 0 || t > 1 || p.z < 51) continue;
                const height = arch + 2.0 * t - 21 * (t - 0.52) ** 2;
                if (abs(-y - height) > (3.4 - 2.6 * t) * (1 + 0.21 * jitter())) continue;
                const dir = new Vector3(
                    side * (1.6 + 4 * t + jitter()),
                    4 - 8 * t + jitter(),
                    -2 * t
                );
                fibre(
                    [
                        p,
                        p.clone().addScaledVector(dir, 0.52).addScaledVector(normal, 1.2),
                        p.clone().add(dir).addScaledVector(normal, 1.1),
                    ],
                    0.14 + random() * 0.14,
                    tint(),
                    2,
                    shift(1)
                );
                continue;
            }
            const lip = y - seam;
            const moustache = lip < -4 && lip > -20 + 4 * (x / 33) ** 2 && x < 34 && p.z > 85;
            if (moustache) {
                if (lip > -8 + (3 * x) / 33 || (x < 3 && random() < 0.76)) continue;
            } else {
                const jaw = 95 - 49 * (x / 80) ** 2;
                if (y < jaw + 13 * jitter() && !(x < 14 && lip > 13)) continue;
                if (x < 34 && lip < 13 - 6 * (x / 34) ** 2) continue;
                if (p.z < 40 && y > 101) continue;
            }
            const length =
                (moustache ? 5.5 : 5.8) * (id === 'theo' ? 1.19 : 0.76) * (0.46 + random());
            const dir = new Vector3(
                side * (moustache ? 0.95 : -0.18) + 0.39 * jitter(),
                -0.92,
                0.2 * jitter() - 0.32 * smoothstep(x, 30, 70)
            ).normalize();
            const path = [0, 0.33, 0.7, 1].map(t =>
                p
                    .clone()
                    .addScaledVector(dir, t * length)
                    .addScaledVector(normal, -0.12 + length * t * (1.08 - 0.73 * t))
                    .add(new Vector3(jitter() * 0.84 * t, jitter() * 0.26 * t, jitter() * 0.38 * t))
            );
            const shade = tint();
            if (random() < 0.063) shade.lerp(new Color(0xb49a80), 0.48);
            fibre(path, 0.105 + 0.148 * random(), shade, 1, shift(0), shift(4), shift(9));
        }
    }
    // Comb a short layer over the temple, rooted on the forehead
    // triangles. The part turns toward the ear in a shallow S.
    for (const side of [-1, 1]) {
        const seeds = [];
        for (let i = 0; i < socket.count; i++) {
            if (socket.getX(i) < 3.5 || socket.getY(i) < 2) continue;
            const p = skull.point(i);
            if (p.x * side > 62 && p.x * side < 84 && p.y < 186 && p.z > 43 && p.z < 75)
                seeds.push(i);
        }
        for (let j = 0; j < 56 && seeds.length; j++) {
            yield;
            const i = seeds[Math.floor(random() * seeds.length)];
            const start = skull.point(i);
            const normal = skull.normal(i);
            const length = 8 + 16 * random();
            const arc = 1.4 + random() * curl * 3;
            start.y += jitter() * 2.5;
            start.z += jitter() * 1.7;
            const path = [0, 0.16, 0.34, 0.56, 0.81, 1].map(t => {
                const v = start.clone().addScaledVector(normal, -0.4 + arc * sin(PI * t));
                v.x += side * length * t * (0.38 - 0.22 * t);
                v.y -= length * t;
                v.z -= length * t * (0.32 + 0.27 * t);
                return v;
            });
            fibre(path, 0.093 + 0.095 * random(), tint(), 5);
        }
    }
    // Loose coils fan out from embedded roots. Follow the cut in
    // blender/team.py, adding variation in pitch, length and radius.
    if (id === 'ava' || id === 'mira') {
        const coil = id === 'ava';
        for (const side of [-1, 1]) {
            for (let j = 0; j < (coil ? 3 : 2); j++) {
                for (let h = 0; h < (coil ? 9 : 12); h++) {
                    yield;
                    const count = coil ? 33 : 22;
                    const length = (coil ? 94 : 119) + 12 * j + 11 * side + 11 * jitter();
                    const pitch = (coil ? 20 - 1.2 * j : 8.2 - j) + 0.71 * side + 0.66 * jitter();
                    const phase = 2.12 * j + side * 0.64 + 0.23 * jitter();
                    const path = [];
                    const width = 1.7 * jitter();
                    for (let k = 0; k <= count; k++) {
                        const t = k / count;
                        const a = phase + pitch * t * (1.17 - 0.17 * t);
                        const reach = 1 - (1 - Math.min(1, t * 2.9)) ** 2;
                        const r = (coil ? 6.9 : 5.8) * (0.69 + 0.31 * t) + width;
                        const x = 53 + r * sin(a) + 39 * reach + 2.1 * j - 13 * t * t;
                        const z = 24 + 30 * reach + r * Math.cos(a) + 4 * j * reach;
                        path.push(new Vector3(side * x, 200 - t * length, z));
                    }
                    fibre(path, 0.087 + 0.115 * random(), tint(), 6);
                }
            }
        }
    }
    // Interpolate between the lowest scalp vertices behind each ear.
    // Short, tapered growth continues past the hairline. Leave room
    // for all of the longer guides in the 16-bit vertex buffer.
    const edge = [];
    for (let i = 0; i < ribbon.count; i++) {
        if (ribbon.getY(i) || color.getX(i) >= 0.05 * color.getY(i)) continue;
        const p = cap.point(i);
        if (p.z < -22 && p.y < 98) edge.push(p);
    }
    edge.sort((a, b) => a.x - b.x);
    const budget = Math.min(570, Math.floor((65200 - used) / 10));
    for (let i = 0; i < budget && edge.length >= 2; i++) {
        if (i % 16 === 0) yield;
        const u = ((i + random()) * (edge.length - 1)) / budget;
        const j = Math.floor(u);
        const p = edge[j].clone().lerp(edge[j + 1], u - j);
        const phase = random() * 2 * PI;
        const length = 15 + random() * 16;
        const sweep = 2 * jitter() + 2.3 * sin(0.16 * p.x) - p.x * 0.09;
        const start = 13 + random() * 8;
        const lift = 1 + random() * 3;
        const path = [];
        for (let k = 0; k <= 4; k++) {
            const t = k * 0.25;
            const y = start - length * t;
            const wave = curl * (sin(6 * t + phase) + 0.61 * sin(11 * t + phase));
            path.push(
                new Vector3(
                    p.x + t * sweep + wave,
                    p.y + y,
                    p.z - 0.48 * y - lift * sin(t * PI) + wave * 0.72
                )
            );
        }
        fibre(path, 0.076 + 0.104 * random(), tint());
    }
    const geometry = new InstancedBufferGeometry();
    geometry.instanceCount = 1;
    for (const [key, array, size] of [
        ['family', family, 2],
        ['position', points, 3],
        ['axis', axis, 4],
        ['dye', dye, 3],
        ['kind', kind, 1],
        ['deltaA', deltaA, 3],
        ['deltaB', deltaB, 3],
        ['deltaC', deltaC, 3],
    ]) {
        const normalized = key === 'family' || key.startsWith('delta');
        geometry.setAttribute(
            key,
            new BufferAttribute(array.slice(0, used * size), size, normalized)
        );
        yield;
    }
    geometry.setIndex(index);
    const material = fibreMaterial(face.morphTargetInfluences, swing, face.material.lidLead);
    const mesh = new Mesh(geometry, material);
    mesh.name = id + '_fibres';
    mesh.raycast = () => {};
    const count = index.length;
    const modelAxis = new Vector3();
    material.onBeforeRender = (renderer, scene, camera) => {
        const pixel =
            1 / (renderer.getContext().drawingBufferHeight * camera.projectionMatrix.elements[5]);
        material.uniforms.pixel.value = pixel;
        const depth = -mesh.modelViewMatrix.elements[14];
        const scale = modelAxis.setFromMatrixColumn(mesh.modelViewMatrix, 0).length();
        geometry.instanceCount = depth * pixel < 0.00029 * scale ? 3 : 1;
        geometry.setDrawRange(0, depth * pixel > 0.0018 ? 0 : count);
    };
    return mesh;
}

// Form a shallow lens in each eyewire using the outer convex hull of its
// bevel. The 1 mm inset seats the edge inside the channel. Deriving depth
// from the actual frame keeps the glint in place in profile and on a blink.
export function fitLenses(mesh, id) {
    const frameSpace = frame(mesh);
    const positions = [],
        normals = [],
        indices = [];
    for (const side of [-1, 1]) {
        const points = [];
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
            const p = frameSpace.point(i);
            if (p.z > 99 && p.x * side > 10 && p.x * side < 70.7 && abs(p.y - 118) < 32)
                points.push(p);
        }
        points.sort((a, b) => a.x - b.x || a.y - b.y);
        function hull(points) {
            const arc = [];
            for (const p of points) {
                while (arc.length >= 2) {
                    const a = arc[arc.length - 2],
                        b = arc[arc.length - 1];
                    if ((b.x - a.x) * (p.y - a.y) > (p.x - a.x) * (b.y - a.y)) break;
                    arc.pop();
                }
                arc.push(p);
            }
            arc.pop();
            return arc;
        }
        const rim = hull(points).concat(hull(points.reverse()));
        const origin = new Vector3(side * 39, id === 'max' ? 118 : 117, 0);
        origin.z = rim.reduce((sum, p) => sum + p.z, 0) / rim.length + 2.05;
        const start = positions.length / 3;
        positions.push(...origin.clone().multiplyScalar(0.001).toArray());
        normals.push(side * 0.112, -0.165, 1);
        for (const [i, p] of rim.entries()) {
            const edge = p.clone().lerp(origin, 0.046);
            positions.push(...edge.multiplyScalar(0.001).toArray());
            normals.push(
                side * 0.112 + (p.x - origin.x) * 0.005,
                -0.165 + (p.y - origin.y) * 0.006,
                1
            );
            indices.push(start, start + 1 + i, start + 1 + ((i + 1) % rim.length));
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    const material = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        vertexShader: `
            varying vec3 surface,view;
            void main(){
                vec4 p=modelViewMatrix*vec4(position,1.);
                surface=normalMatrix*normal;
                view=-p.xyz;
                gl_Position=projectionMatrix*p;
            }`,
        fragmentShader: `
            varying vec3 surface,view;
            void main(){
                vec3 n=normalize(surface),v=normalize(view);
                vec3 r=reflect(-v,n);
                float fresnel=pow(1.-abs(dot(n,v)),4.);
                float h=r.y-.17*r.x;
                float softbox=smoothstep(-.27,-.21,h)*(1.-smoothstep(-.13,-.09,h));
                softbox*=smoothstep(.012,.031,abs(r.x+.22));
                float edge=smoothstep(.35,.81,abs(r.x));
                vec3 hue=mix(vec3(.16,.25,.29),vec3(.52,.71,.94),softbox);
                gl_FragColor=vec4(hue,.045+.113*softbox+.041*edge+.25*fresnel);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    material.forceSinglePass = true;
    const pane = new Mesh(geometry, material);
    pane.name = id + '_lenses';
    return pane;
}
