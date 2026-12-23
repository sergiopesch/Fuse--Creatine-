// A photograph draped over a figure: a sheet of 64 x 64 points that follows
// the front of everything the camera saw and moves with the same bones.
import {
    BufferAttribute,
    BufferGeometry,
    ShaderMaterial,
    SkinnedMesh,
    Sphere,
    Vector3,
} from 'three';

const { abs, floor, max, min, ceil } = Math;
export const N = 64;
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

// Set once the photographs cover the neck from every side.
export const covered = { value: 0 };

export const HEAD = 1 << 20,
    FACE = HEAD + 1;

export function emptyGrid() {
    return {
        depth: new Float32Array(N * N).fill(-1e3),
        source: new Int32Array(N * N).fill(-1),
    };
}

// Draw one part into a small depth map, as the photographer saw it. `project`
// turns a point into picture coordinates from 0 to 1 and a depth in mm.
export function castOnto({ depth, source }, mesh, matrix, project, mark, use) {
    const p = new Vector3();
    const { position } = mesh.geometry.attributes;
    const { index } = mesh.geometry;
    const s = new Float32Array(3 * position.count);
    for (let i = 0; i < position.count; i++) {
        project(p.fromBufferAttribute(position, i).applyMatrix4(matrix));
        s[3 * i] = p.x * (N - 1);
        s[3 * i + 1] = p.y * (N - 1);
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

// Turn the depth map into a sheet that clears every part and reaches a little
// past the outline.
export function drape({ depth, source }) {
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
    return solid;
}

// `place` puts a point of the picture on the figure, says whether to leave a
// hole there and how far it lies in front of its neighbours. `picture` is GLSL
// that returns the colour and coverage, and `share` in the uniforms how much of
// it shows on the head and on the coat. A `ragged` picture can have loose hair
// anywhere, not only along the outline of the figure.
export function sew({
    model,
    id,
    name = '',
    coat,
    head,
    grid,
    solid,
    place,
    picture,
    uniforms,
    order = 0,
    ragged = false,
}) {
    const { source } = grid;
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
        const spot = place(i, u, v);
        open[i] = spot.open;
        ahead[i] = spot.ahead;
        // Cloth ends a cell inside the outline of the coat.
        backed[i] = 1;
        if (from1 < HEAD)
            for (const j of [i, i - 1, i + 1, i - N, i + N])
                if (j >= 0 && j < N * N && solid[j] < 0) backed[i] = 0;
        if (spot.bare) backed[i] = 0;
        spot.point.toArray(position, 3 * i);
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
            if (ragged || rim(a)) edges.push(a, c, b, b, c, d);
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
    // Draw the solid part and the loose hair around it one after the other.
    return [false, true].map(loose => {
        const material = new ShaderMaterial({
            transparent: true,
            depthWrite: !loose,
            uniforms: {
                nearer: { value: 0 },
                ...uniforms,
                neck: { value: neck },
                loose: { value: loose },
            },
            vertexShader: `
                #include <skinning_pars_vertex>
                uniform float neck, nearer;
                uniform vec3 share;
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
                    // Not in use from this side.
                    if (max(share.x,share.y)<.01) {
                        gl_Position = vec4(2.,2.,2.,1.);
                        return;
                    }
                    vec4 eye = modelViewMatrix*vec4(transformed,1.);
                    gl_Position = projectionMatrix*eye;
                    // Long hair wins from the neck it hangs over, however the
                    // head turns, without moving on the screen.
                    vec4 closer = projectionMatrix*(eye+vec4(0.,0.,ahead*.035+nearer,0.));
                    gl_Position.z = closer.z/closer.w*gl_Position.w;
                }`,
            fragmentShader: `
                uniform bool loose;
                uniform vec3 share;
                varying vec2 place;
                varying float onHead, cloth;
                ${developed}
                ${picture}
                void main() {
                    vec4 taken = picture(place,onHead);
                    float a = taken.a*smoothstep(.15,.95,cloth);
                    // Loose hair must not count as solid for the depth of field.
                    if ((a<.6)!=loose) discard;
                    a *= mix(share.y,share.x,onHead);
                    if (a<.01) discard;
                    gl_FragColor = vec4(developed(taken.rgb),a);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        });
        const mesh = new SkinnedMesh(loose ? fringe : geometry, material);
        mesh.name = id + (loose ? '_wisps' : '_likeness') + name;
        mesh.renderOrder = (loose ? 3 : 2) + order;
        mesh.raycast = () => {};
        model.add(mesh);
        mesh.bind(coat.skeleton, coat.bindMatrix);
        mesh.boundingSphere = new Sphere(new Vector3(0, 1.5, 0), 0.6);
        return mesh;
    });
}
