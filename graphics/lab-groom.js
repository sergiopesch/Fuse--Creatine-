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

const { abs } = Math;
const { smoothstep } = MathUtils;
const hair = {
    mira: [0x241711, 0x543727],
    ava: [0x1b1210, 0x462c20],
    nina: [0x542615, 0xa7552d],
    max: [0x171313, 0x3a241f],
    theo: [0x5c341b, 0xbc793f],
    jules: [0x291b16, 0x66462f],
};

function frame(mesh) {
    const packed = /_(hair|head)$/.test(mesh.parent.name);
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
function fibreMaterial(pose, lead) {
    const material = new ShaderMaterial({
        uniforms: {
            ...UniformsUtils.clone(UniformsLib.lights),
            pose: { value: pose },
            lidLead: { value: lead },
            pixel: { value: 0 },
        },
        lights: true,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        vertexShader: `
            uniform float pose[13], pixel, lidLead;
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
                // their own offsets.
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
                // At portrait distances, split each guide into a small
                // family. Keep the original root on the lid through blinks.
                float sibling = float(gl_InstanceID);
                float phase = family.y*6.283+2.4*sibling;
                float t = family.x;
                float spread = kind==3. ? .00029*t : kind==2. ? .00068 : .00139;
                float twist = phase + sin(phase*3.)*t*1.5;
                vec3 drift = vec3(sin(twist),cos(phase*4.+2.*t),cos(twist));
                if (sibling>0.) p += drift*spread*(.49+.48*t);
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
                        (.27*dye+.04*sqrt(dye)*exp(-53.*glint*glint));
                #endif
                ink = vec4(colour*(1.+.26*sin(phase)),coverage*fade);
                gl_Position = projectionMatrix*eye;
            }`,
        fragmentShader: `
            uniform vec3 sight;
            varying vec4 ink;
            varying float side;
            void main() {
                gl_FragColor = vec4(ink.rgb, ink.a*(1.-.92*sight.z)*(1.-smoothstep(.0,1.,abs(side))));
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    material.forceSinglePass = true;
    return material;
}

export function* groom(face) {
    const id = face.material.name.split(' ')[0];
    const [base, tip] = hair[id];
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
    function fibre(path, radius, pigment, type, a = zero, b = zero, c = zero) {
        const tangent = new Vector3();
        const seed = (used * 3 * 0.381966) % 1;
        for (let k = 0; k < path.length; k++) {
            const i = used;
            const p = path[k];
            const t = k / (path.length - 1);
            tangent
                .subVectors(path[Math.min(k + 1, path.length - 1)], path[Math.max(0, k - 1)])
                .normalize();
            const r = 0.001 * radius * (1 - 0.94 * t * t);
            const colour = 0.63 + 0.52 * t;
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
                offset(deltaA, at3, a.x * 0.001, a.y * 0.001, a.z * 0.001);
                offset(deltaB, at3, b.x * 0.001, b.y * 0.001, b.z * 0.001);
            }
            if (k) index.push(i - 2, i - 1, i, i, i - 1, i + 1);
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
    const material = fibreMaterial(face.morphTargetInfluences, face.material.lidLead);
    material.uniforms.sight = face.material.sight;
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
