// The reference portrait, worn by the 3D figure. A sheet follows the front of
// the head, the hair, the neck and the coat, moves with the same bones and
// shows the photograph itself, loose hairs included. It fades as the figure
// turns away and the modelled hair, skin and cloth take over.
import {
    BufferAttribute,
    BufferGeometry,
    Matrix4,
    ShaderMaterial,
    SkinnedMesh,
    Sphere,
    Vector2,
    Vector3,
} from 'three';
import { guides } from './hair-guides.js';

const { abs, atan2, floor, hypot, max, min, ceil } = Math;
const N = 64;
const around = [
    [-5, 0],
    [5, 0],
    [0, -5],
    [0, 5],
    [-3, -3],
    [3, -3],
    [-3, 3],
    [3, 3],
];
const order = ['mira', 'theo', 'ava', 'max', 'nina', 'jules'];

// Undo the film curve, so that the picture reaches the screen as it was taken.
export const developed = /* glsl */ `
    vec3 developed(vec3 c) {
        c = min(c,vec3(.93));
        c = mat3(.64304,.05927,.00596,.31119,.93144,.06393,.04578,.00929,.93012)*c;
        vec3 a = 1.-.983729*c, b = .0245786-.432951*c, d = -.000090537-.238081*c;
        c = (sqrt(b*b-4.*a*d)-b)/(2.*a);
        c = mat3(1.76474,-.14703,-.03634,-.67578,1.16025,-.16244,-.08896,-.01322,1.19877)*c;
        return max(c,vec3(0.))*.5263;
    }
`;

// How squarely the viewer faces the head and the chest, and a wider reading
// for the face alone. Every material of one person shares them.
export function createSight() {
    return { value: new Vector3() };
}

const eye = new Vector3(),
    inverse = new Matrix4();
function facing(matrixWorld, camera, narrow, wide, y) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    eye.applyMatrix4(inverse.copy(matrixWorld).invert());
    const turn = abs(atan2(eye.x, eye.z)),
        tilt = abs(atan2(eye.y - y, hypot(eye.x, eye.z)));
    const t = min(1, max(0, (wide - hypot(turn, 1.15 * tilt)) / (wide - narrow)));
    return t * t * (3 - 2 * t);
}

// Millimetres on the head for a point of the portrait, and back.
function projection(id) {
    const { eye: centre, axis, stretch } = guides[id];
    const k2 = axis[0] ** 2 + axis[1] ** 2;
    return {
        from(u, v) {
            const px = u * 412 - centre[0],
                py = v * 412 - centre[1];
            return [px * axis[0] + py * axis[1], 122 - (py * axis[0] - px * axis[1]) * stretch];
        },
        at(x, y) {
            const v = (122 - y) / stretch;
            return [
                (centre[0] + (x * axis[0] - v * axis[1]) / k2) / 412,
                (centre[1] + (x * axis[1] + v * axis[0]) / k2) / 412,
            ];
        },
    };
}

export function fitLikeness(model, id, coat, head) {
    const face = head.getObjectsByProperty('isMesh', true).find(m => m.material.sight);
    const locks = head.getObjectByName(id + '_locks');
    if (!face || !locks) return;
    const { sight, matte, map } = face.material;
    const { from, at } = projection(id);
    // From the neutral figure to millimetres on the head.
    model.updateWorldMatrix(true, true);
    const toModel = inverse.copy(model.matrixWorld).invert().multiply(head.matrixWorld).clone();
    toModel.scale(new Vector3(0.001, 0.001, 0.001));
    const toHead = toModel.clone().invert();
    const frame = new Matrix4();
    const depth = new Float32Array(N * N).fill(-1e3),
        source = new Int32Array(N * N).fill(-1);
    const p = new Vector3();

    // Draw the parts into a small depth map, as the photographer saw them.
    function cast(mesh, matrix, mark, use) {
        const { position } = mesh.geometry.attributes;
        const { index } = mesh.geometry;
        const s = new Float32Array(3 * position.count);
        for (let i = 0; i < position.count; i++) {
            p.fromBufferAttribute(position, i).applyMatrix4(matrix);
            const [u, v] = at(p.x, p.y);
            s[3 * i] = u * (N - 1);
            s[3 * i + 1] = v * (N - 1);
            s[3 * i + 2] = p.z;
        }
        for (let k = 0; k < index.count; k += 3) {
            const a = index.getX(k),
                b = index.getX(k + 1),
                c = index.getX(k + 2);
            if (use && !(use(a) && use(b) && use(c))) continue;
            const ax = s[3 * a],
                ay = s[3 * a + 1],
                bx = s[3 * b] - ax,
                by = s[3 * b + 1] - ay,
                cx = s[3 * c] - ax,
                cy = s[3 * c + 1] - ay;
            const area = bx * cy - cx * by;
            if (abs(area) < 1e-9) continue;
            const x1 = min(N - 1, floor(ax + max(0, bx, cx))),
                y1 = min(N - 1, floor(ay + max(0, by, cy)));
            for (let y = max(0, ceil(ay + min(0, by, cy))); y <= y1; y++)
                for (let x = max(0, ceil(ax + min(0, bx, cx))); x <= x1; x++) {
                    const f = ((x - ax) * cy - cx * (y - ay)) / area,
                        g = (bx * (y - ay) - (x - ax) * by) / area;
                    if (f < 0 || g < 0 || f + g > 1) continue;
                    const z = s[3 * a + 2] * (1 - f - g) + s[3 * b + 2] * f + s[3 * c + 2] * g;
                    const cell = y * N + x;
                    if (z <= depth[cell]) continue;
                    depth[cell] = z;
                    source[cell] = mark(f + g < 0.5 ? a : f > g ? b : c, z);
                }
        }
    }
    const HEAD = 1 << 20,
        FACE = HEAD + 1;
    const rest = inverse.copy(head.matrixWorld).invert().clone();
    const local = mesh =>
        frame.makeScale(1000, 1000, 1000).multiply(rest).multiply(mesh.matrixWorld);
    cast(face, local(face), (_, z) => (z > 62 ? FACE : HEAD));
    const { cover } = locks.geometry.attributes;
    cast(
        locks,
        local(locks),
        () => HEAD,
        i => cover.getX(i) > 0.4
    );
    cast(coat, toHead, i => i);

    // Clear the raised edges of the collar and lapels.
    const cells = depth.slice();
    for (let y = 2; y < N - 2; y++)
        for (let x = 2; x < N - 2; x++) {
            const i = y * N + x;
            if (source[i] < 0 || source[i] >= HEAD) continue;
            for (let dy = -2; dy <= 2; dy++)
                for (let dx = -2; dx <= 2; dx++) {
                    const j = i + dx + dy * N;
                    if (source[j] >= 0 && source[j] < HEAD && cells[j] - cells[i] < 40)
                        depth[i] = max(depth[i], cells[j]);
                }
        }
    const solid = source.slice();
    // Carry the surface a little past its outline, for loose hair and cloth.
    for (let pass = 0; pass < 12; pass++) {
        const known = source.slice();
        for (let y = 0; y < N; y++)
            for (let x = 0; x < N; x++) {
                const i = y * N + x;
                if (known[i] >= 0) continue;
                let sum = 0,
                    count = 0;
                for (const [dx, dy] of [
                    [-1, 0],
                    [1, 0],
                    [0, 1],
                    [0, -1],
                ]) {
                    const j = i + dx + N * dy;
                    if (x + dx < 0 || x + dx >= N || y + dy < 0 || y + dy >= N || known[j] < 0)
                        continue;
                    sum += depth[j];
                    count++;
                    source[i] = known[j];
                }
                if (count) depth[i] = sum / count - 1.5;
            }
    }

    // Round off the steps between the hair and the face.
    function soften() {
        const before = depth.slice();
        for (let y = 1; y < N - 1; y++)
            for (let x = 1; x < N - 1; x++) {
                const i = y * N + x;
                const same = j =>
                    source[j] >= HEAD === source[i] >= HEAD && source[j] >= 0
                        ? before[j]
                        : before[i];
                if (source[i] >= 0)
                    depth[i] =
                        (4 * before[i] + same(i - 1) + same(i + 1) + same(i - N) + same(i + N)) / 8;
            }
    }
    for (let pass = 0; pass < 3; pass++) soften();
    // Keep it in front of the temples and the jaw, between two cells as well.
    for (let y = 1; y < N - 1; y++)
        for (let x = 1; x < N - 1; x++) {
            const i = y * N + x;
            if (source[i] < HEAD) continue;
            for (const j of [i, i - 1, i + 1, i - N, i + N])
                if (solid[j] >= HEAD && cells[j] - cells[i] < 12)
                    depth[i] = max(depth[i], cells[j]);
        }
    for (let pass = 0; pass < 2; pass++) {
        soften();
        for (let i = 0; i < N * N; i++) if (solid[i] >= HEAD) depth[i] = max(depth[i], cells[i]);
    }

    const position = new Float32Array(3 * N * N),
        open = new Uint8Array(N * N),
        ahead = new Float32Array(N * N),
        backed = new Float32Array(N * N),
        uv = new Float32Array(2 * N * N),
        weight = new Float32Array(4 * N * N),
        joint = new Uint8Array(4 * N * N);
    const { skinIndex, skinWeight } = coat.geometry.attributes;
    const neck = coat.skeleton.bones.indexOf(head);
    for (let i = 0; i < N * N; i++) {
        const u = (i % N) / (N - 1),
            v = floor(i / N) / (N - 1);
        uv.set([u, v], 2 * i);
        const from1 = source[i];
        if (from1 < 0) continue;
        const [x, y] = from(u, v);
        // The live face, with its own copy of the picture, lies on top.
        // Tuck the sheet under the jaw, or a flap of it shows beside the beard.
        open[i] = from1 === FACE && depth[i] > 80 && abs(x) < 52 && y > 30 && y < 140 ? 1 : 0;
        ahead[i] = from1 === HEAD ? min(1, max(0, (52 - y) / 20)) : 0;
        const under = min(1, max(0, (34 - y) / 30));
        const middle = min(1, max(0, ((id === 'nina' ? 44 : 56) - abs(x)) / 14));
        // Cover the temples and the sides of the jaw, which do not move.
        const lift = 4 + (id === 'nina' ? 8 * under : 0);
        const offset =
            from1 === FACE
                ? lift +
                  (-5 - 45 * under - lift) * max(middle, min(1, max(0, (depth[i] - 74) / 14)))
                : from1 === HEAD
                  ? lift
                  : 5;
        p.set(x, y, depth[i] + offset).applyMatrix4(toModel);
        // Cloth ends a cell inside the outline of the coat.
        backed[i] = 1;
        if (from1 < HEAD)
            for (const j of [i, i - 1, i + 1, i - N, i + N])
                if (j >= 0 && j < N * N && solid[j] < 0) backed[i] = 0;
        p.toArray(position, 3 * i);
        if (from1 >= HEAD) {
            joint[4 * i] = neck;
            weight[4 * i] = 1;
        } else
            for (let k = 0; k < 4; k++) {
                joint[4 * i + k] = skinIndex.getComponent(from1, k);
                weight[4 * i + k] = skinWeight.getComponent(from1, k);
            }
    }
    // Fade over a few cells, or the outline shows the grid.
    for (let pass = 0; pass < 2; pass++) {
        const hard = backed.slice();
        for (let i = N + 1; i < N * N - N - 1; i++)
            if (hard[i])
                backed[i] =
                    (4 * hard[i] + hard[i - 1] + hard[i + 1] + hard[i - N] + hard[i + N]) / 8;
    }
    // Only the rim of the figure can hold loose hair or fading cloth.
    const rim = i => {
        const x = i % N,
            y = floor(i / N);
        if (min(x, y, N - 1 - x) < 5 || y > N - 9) return true;
        for (const [dx, dy] of around) if (solid[i + dx + dy * N] < 0) return true;
        // Where the head meets the coat, and at the edge of the cloth.
        const cloth = j => source[j] < HEAD;
        return cloth(i) !== cloth(i - 3 * N) || backed[i] < 1;
    };
    const faces = [],
        edges = [];
    for (let y = 0; y < N - 1; y++)
        for (let x = 0; x < N - 1; x++) {
            const a = y * N + x,
                b = a + 1,
                c = a + N,
                d = c + 1;
            if (min(source[a], source[b], source[c], source[d]) < 0) continue;
            // Leave the middle of the face open, or closed lips and eyes show
            // behind the moving ones.
            if (open[a] && open[b] && open[c] && open[d]) continue;
            faces.push(a, c, b, b, c, d);
            if (rim(a)) edges.push(a, c, b, b, c, d);
        }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('ahead', new BufferAttribute(ahead, 1));
    geometry.setAttribute('backed', new BufferAttribute(backed, 1));
    geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4));
    geometry.setAttribute('skinIndex', new BufferAttribute(joint, 4));
    geometry.setIndex(faces);
    const fringe = new BufferGeometry();
    fringe.setIndex(edges);
    for (const name in geometry.attributes) fringe.setAttribute(name, geometry.attributes[name]);
    const slot = order.indexOf(id);
    const uniforms = {
        map: { value: map },
        matte: { value: matte },
        slot: { value: new Vector2(slot % 3, floor(slot / 3)) },
        sight,
        neck: { value: neck },
    };
    // Draw the solid part and the loose hair around it one after the other.
    const [sheet, wisps] = [false, true].map(loose => {
        const material = new ShaderMaterial({
            transparent: true,
            depthWrite: !loose,
            uniforms: { ...uniforms, loose: { value: loose } },
            vertexShader: `
                #include <skinning_pars_vertex>
                uniform float neck;
                attribute float backed, ahead;
                varying float cloth;
                varying vec2 place;
                varying float onHead;
                void main() {
                    place = uv;
                    cloth = backed;
                    onHead = dot(skinWeight,vec4(equal(skinIndex,vec4(neck))));
                    #include <skinbase_vertex>
                    #include <begin_vertex>
                    #include <skinning_vertex>
                    vec4 eye = modelViewMatrix*vec4(transformed,1.);
                    gl_Position = projectionMatrix*eye;
                    // Long hair wins from the neck it hangs over, however the
                    // head turns, without moving on the screen.
                    vec4 closer = projectionMatrix*(eye+vec4(0.,0.,.035*ahead,0.));
                    gl_Position.z = closer.z/closer.w*gl_Position.w;
                }`,
            fragmentShader: `
                uniform sampler2D map, matte;
                uniform vec2 slot;
                uniform bool loose;
                uniform vec3 sight;
                varying vec2 place;
                varying float onHead, cloth;
                ${developed}
                void main() {
                    vec2 inside = clamp(place,.002,.998);
                    float a = texture2D(matte,(slot+inside)/vec2(3.,2.)).r;
                    // Leave the edges of the picture to the figure behind it.
                    a *= smoothstep(1.,.93,place.y)*smoothstep(0.,.03,place.y);
                    float edge = min(place.x,1.-place.x);
                    a *= smoothstep(0.,.07,edge)*mix(smoothstep(.15,.95,cloth),1.,onHead);
                    // Loose hair must not count as solid for the depth of field.
                    if ((a<.6)!=loose) discard;
                    a *= mix(sight.y,sight.x,onHead);
                    if (a<.01) discard;
                    gl_FragColor = vec4(developed(texture2D(map,place).rgb),a);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        });
        const mesh = new SkinnedMesh(loose ? fringe : geometry, material);
        mesh.name = id + (loose ? '_wisps' : '_likeness');
        mesh.renderOrder = loose ? 3 : 2;
        mesh.raycast = () => {};
        model.add(mesh);
        mesh.bind(coat.skeleton, coat.bindMatrix);
        mesh.boundingSphere = new Sphere(new Vector3(0, 1.5, 0), 0.6);
        return mesh;
    });
    // The first of these to be drawn sets the view for the others.
    function watch(renderer, scene, camera) {
        sight.value.set(
            facing(head.matrixWorld, camera, 0.58, 0.76, 0.12),
            facing(coat.matrixWorld, camera, 0.58, 0.76, 1.4),
            facing(head.matrixWorld, camera, 0.7, 1.2, 0.12)
        );
    }
    for (const mesh of [face, locks, coat, sheet, wisps, locks.children[0]])
        mesh.onBeforeRender = watch;
}
