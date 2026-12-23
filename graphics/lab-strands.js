// Strand hair for the six researchers. Every style is combed over the actual
// head at load time, so no hair mesh has to be downloaded. Distances are in
// millimetres in the unscaled head frame (+Y up, +Z towards the visitor).
import {
    BufferAttribute,
    BufferGeometry,
    DoubleSide,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    MathUtils,
    Mesh,
    ShaderMaterial,
    Sphere,
    UniformsLib,
    UniformsUtils,
    Vector3,
} from 'three';
import { angleDelta } from './lab-blocking.js';
import { guides, SIZE } from './hair-guides.js';

const { smoothstep, lerp, clamp } = MathUtils;
const { sin, cos, abs, asin, atan2, acos, floor, max, min, sqrt, PI } = Math;
const TAU = 2 * PI;

// Centre and radii of the cranium. The rear radius describes the occiput.
const centre = [0, 135, -6];
const POINTS = 6;

// length: longest strand in mm. crown: height of the hair above the top edge of
// the portrait. body: thickness over the scalp. nape: lowest hair at the back.
// rear: where the hair at the back runs to or from. swing: free ends.
const styles = {
    mira: {
        count: 7200,
        segments: 14,
        length: 78,
        crown: 16,
        body: 13,
        nape: 44,
        rear: [0, 236],
        curl: [0.9, 40],
    },
    theo: {
        count: 6900,
        segments: 10,
        length: 52,
        crown: 8,
        body: 11,
        nape: 30,
        rear: [6, 214],
        curl: [0.7, 40],
    },
    ava: {
        count: 7800,
        segments: 24,
        length: 44,
        crown: 52,
        body: 16,
        nape: 44,
        rear: [0, 262],
        curl: [2.6, 15],
    },
    max: {
        count: 6900,
        segments: 12,
        length: 66,
        crown: 10,
        body: 12,
        nape: 28,
        rear: [-8, 216],
        curl: [0.5, 60],
    },
    nina: {
        count: 7800,
        segments: 16,
        length: 96,
        crown: 8,
        body: 14,
        nape: -30,
        rear: [16, 224],
        curl: [1.1, 46],
        hang: 1,
    },
    jules: {
        count: 7500,
        segments: 16,
        length: 46,
        crown: 26,
        body: 20,
        nape: 30,
        rear: [0, 216],
        curl: [2.2, 24],
    },
};

// The outline, direction and coverage of the hair in the portrait, addressed in
// millimetres on the head.
function readGuide(id) {
    const { eye, axis, stretch, grid } = guides[id];
    const cells = Uint8Array.from(atob(grid), c => c.charCodeAt(0));
    const cell = 412 / SIZE;
    const k2 = axis[0] ** 2 + axis[1] ** 2;
    const at = (x, y) => {
        const u = x,
            v = (122 - y) / stretch;
        return [
            (eye[0] + (u * axis[0] - v * axis[1]) / k2) / cell - 0.5,
            (eye[1] + (u * axis[1] + v * axis[0]) / k2) / cell - 0.5,
        ];
    };
    const from = (i, j) => {
        const px = (i + 0.5) * cell - eye[0],
            py = (j + 0.5) * cell - eye[1];
        return [px * axis[0] + py * axis[1], 122 - (py * axis[0] - px * axis[1]) * stretch];
    };
    const read = (i, j) => (i < 0 || i >= SIZE || j >= SIZE ? 0 : cells[max(0, j) * SIZE + i]);
    function cover(x, y) {
        const [i, j] = at(x, y);
        const a = floor(i),
            b = floor(j),
            s = i - a,
            t = j - b;
        const c = (m, n) => (read(m, n) & 7) / 7;
        return lerp(lerp(c(a, b), c(a + 1, b), s), lerp(c(a, b + 1), c(a + 1, b + 1), s), t);
    }
    function angle(x, y) {
        const [i, j] = at(x, y);
        // Image rows run downwards.
        return -((read(Math.round(i), Math.round(j)) >> 3) * PI) / 32;
    }
    return { cover, angle, from, cells, top: from(SIZE / 2, 0)[1], bottom: from(0, SIZE - 1)[1] };
}

// Turn the outline into a volume: an ellipse at every height, as wide as the
// hair in the portrait and as deep as the skull with hair around it.
function readHull(guide, style) {
    const step = 4;
    const low = -64;
    // Close the volume where the photographed hair ends, or carry it on above
    // the top edge for the people whose hair is cropped by the picture.
    let peak = guide.top - 3;
    const across = [-60, -45, -30, -15, 0, 15, 30, 45, 60];
    while (peak > 170 && !across.some(x => guide.cover(x, peak) > 0.5)) peak -= 2;
    const cropped = peak > guide.top - 6;
    const high = cropped ? guide.top + style.crown : peak + 3;
    const rows = Math.ceil((high - low) / step) + 1;
    const left = new Float32Array(rows),
        right = new Float32Array(rows);
    for (let j = 0; j < rows; j++) {
        const y = low + step * j;
        // The head is about 150 mm wide above the ears and narrows to the nape.
        const bare =
            (73 - 21 * smoothstep(100 - y, 0, 60)) * sqrt(max(0, 1 - max(0, (y - 138) / 92) ** 2));
        let a = 0,
            b = 0;
        if (y < guide.top - 3) {
            for (let x = 0; x < 150; x += 2) {
                if (guide.cover(-x, y) > 0.5) a = x;
                if (guide.cover(x, y) > 0.5) b = x;
            }
        }
        left[j] = max(a, bare);
        right[j] = max(b, bare);
    }
    const edge = min(rows - 1, floor(((cropped ? guide.top - 5 : high) - low) / step));
    for (let j = edge + 1; j < rows; j++) {
        const t = min(1, (low + step * j - (low + step * edge)) / (high - (low + step * edge)));
        const round = (1 - t ** 1.7) ** 0.7;
        left[j] = left[edge] * round;
        right[j] = right[edge] * round;
    }
    // Keep a stray lock from widening a whole slice of the head.
    for (const side of [left, right])
        for (let pass = 0; pass < 3; pass++)
            for (let j = 1; j < edge; j++)
                side[j] = 0.25 * (side[j - 1] + 2 * side[j] + side[j + 1]);
    // One shared result: read it before asking for another slice.
    const span = [0, 0];
    const slice = y => {
        const u = clamp((y - low) / step, 0, rows - 1.001);
        const j = floor(u),
            t = u - j;
        const l = lerp(left[j], left[j + 1], t),
            r = lerp(right[j], right[j + 1], t);
        span[0] = (r - l) / 2;
        span[1] = max(0.5, (l + r) / 2);
        return span;
    };
    slice.high = high;
    return slice;
}

// Radius of the head in every direction. Read the forehead and temples off
// the exported face. A smooth cranium replaces the back of that mesh.
function* measure(face) {
    const packed = face.parent.name.endsWith('_head');
    const mm = 1000 * (packed ? face.scale.x : 1);
    const origin = packed ? face.position : new Vector3();
    const { position } = face.geometry.attributes;
    const { index } = face.geometry;
    const points = new Float32Array(3 * position.count);
    for (let i = 0; i < position.count; i++) {
        points[3 * i] = position.getX(i) * mm + 1000 * origin.x - centre[0];
        points[3 * i + 1] = position.getY(i) * mm + 1000 * origin.y - centre[1];
        points[3 * i + 2] = position.getZ(i) * mm + 1000 * origin.z - centre[2];
    }
    const wide = 48,
        high = 24;
    const radius = new Float32Array((wide + 1) * (high + 1));
    const ray = new Vector3();
    for (let j = 0; j <= high; j++)
        for (let i = 0; i <= wide; i++) {
            direction(ray, (i / wide) * TAU - PI, (j / high) * PI);
            const { x, y, z } = ray;
            const depth = z > 0 ? 105 : 110;
            radius[j * (wide + 1) + i] =
                (abs(x / 82) ** 2.15 + abs(y / 95) ** 2.15 + abs(z / depth) ** 2.15) ** (-1 / 2.15);
        }
    // Splat each front-facing triangle at a few points. This is cheaper than
    // a ray cast and errs outwards, which keeps roots clear of the skin.
    const a = new Vector3();
    for (let k = 0; k < index.count; k += 3) {
        if (k % 1536 === 0) yield;
        const u = 3 * index.getX(k),
            v = 3 * index.getX(k + 1),
            w = 3 * index.getX(k + 2);
        if (points[u + 2] < 4 || points[u + 1] < -70 || abs(points[u]) > 78) continue;
        for (let s = 0; s < 4; s++) {
            const f = s === 1 ? 0.7 : s ? 0.15 : 1 / 3,
                g = s === 2 ? 0.7 : s ? 0.15 : 1 / 3;
            a.set(
                points[u] * f + points[v] * g + points[w] * (1 - f - g),
                points[u + 1] * f + points[v + 1] * g + points[w + 1] * (1 - f - g),
                points[u + 2] * f + points[v + 2] * g + points[w + 2] * (1 - f - g)
            );
            const r = a.length();
            const i = Math.round(((atan2(a.x, a.z) + PI) / TAU) * wide);
            const j = Math.round((acos(a.y / r) / PI) * high);
            const cell = j * (wide + 1) + i;
            radius[cell] = max(radius[cell], r);
        }
    }
    return dir => {
        const i = ((atan2(dir.x, dir.z) + PI) / TAU) * wide,
            j = (acos(clamp(dir.y, -1, 1)) / PI) * high;
        const x = min(wide - 1, floor(i)),
            y = min(high - 1, floor(j));
        const s = i - x,
            t = j - y,
            at = y * (wide + 1) + x;
        return (
            (radius[at] * (1 - s) + radius[at + 1] * s) * (1 - t) +
            (radius[at + wide + 1] * (1 - s) + radius[at + wide + 2] * s) * t
        );
    };
}

// Angle from the nose around the vertical axis, then from the crown.
function direction(out, around, down) {
    return out.set(sin(down) * sin(around), cos(down), sin(down) * cos(around));
}

// Lighting shared by the strands and the scalp under them.
const lighting = /* glsl */ `
    uniform vec3 ambientLightColor;
    #if NUM_DIR_LIGHTS > 0
        struct DirectionalLight { vec3 direction; vec3 color; };
        uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
    #endif
    #if NUM_POINT_LIGHTS > 0
        struct PointLight { vec3 position; vec3 color; float distance; float decay; };
        uniform PointLight pointLights[NUM_POINT_LIGHTS];
    #endif
    #if NUM_HEMI_LIGHTS > 0
        struct HemisphereLight { vec3 direction; vec3 skyColor; vec3 groundColor; };
        uniform HemisphereLight hemisphereLights[NUM_HEMI_LIGHTS];
    #endif
    // The portrait already holds the locks, their shine and their shadows. Only
    // add the direction and the colour of the light in the room.
    float wrapped(vec3 N, vec3 L, vec3 T) {
        float slope = dot(T,L);
        return clamp((dot(N,L)+.45)/1.45,0.,1.)*mix(1.,sqrt(max(0.,1.-slope*slope)),.5);
    }
    vec3 hairLight(vec3 eye, vec3 T, vec3 N) {
        vec3 total = ambientLightColor*.32;
        #if NUM_HEMI_LIGHTS > 0
            float sky = .5+.5*dot(N,hemisphereLights[0].direction);
            total += mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,sky)*.34;
        #endif
        #if NUM_DIR_LIGHTS > 0
            for (int i=0;i<NUM_DIR_LIGHTS;i++) {
                vec3 c = directionalLights[i].color;
                total += c/(1.+.2*c)*wrapped(N,directionalLights[i].direction,T)*.42;
            }
        #endif
        #if NUM_POINT_LIGHTS > 0
            for (int i=0;i<NUM_POINT_LIGHTS;i++) {
                vec3 ray = pointLights[i].position-eye;
                float d = length(ray);
                float reach = pointLights[i].distance;
                float fall = reach>0. ? clamp(1.-pow(d/reach,4.),0.,1.) : 1.;
                total += pointLights[i].color*fall*fall/max(.05,d*d)*wrapped(N,ray/d,T)*.42;
            }
        #endif
        return total;
    }
    // A narrow reflection that travels along the locks as the head turns.
    vec3 strandGlint(vec3 eye, vec3 T, vec3 N, vec3 dye, float shift) {
        vec3 V = normalize(-eye);
        vec3 total = vec3(0.);
        #if NUM_DIR_LIGHTS > 0
            for (int i=0;i<NUM_DIR_LIGHTS;i++) {
                vec3 L = directionalLights[i].direction;
                vec3 c = directionalLights[i].color;
                vec3 H = normalize(L+V);
                float a = dot(T,H)+.07+shift, b = dot(T,H)-.11+shift;
                float lit = smoothstep(-.18,.5,dot(N,L));
                float through = pow(clamp(-dot(L,V),0.,1.),5.)*smoothstep(.6,.05,abs(dot(N,V)));
                total += c/(1.+.2*c)*(lit*(vec3(.026)*exp(-150.*a*a)+sqrt(dye)*.03*exp(-26.*b*b))
                    + sqrt(dye)*.14*through);
            }
        #endif
        return total;
    }
`;

const portraitUV = /* glsl */ `
    uniform float frame[5];
    vec2 portraitUV(vec3 p) {
        float x = p.x*1000., v = (122.-p.y*1000.)/frame[4];
        return vec2(frame[0]+x*frame[2]-v*frame[3],abs(frame[1]+x*frame[3]+v*frame[2]));
    }
`;

function strandMaterial(swing, segments) {
    const material = new ShaderMaterial({
        uniforms: {
            ...UniformsUtils.clone(UniformsLib.lights),
            swing: { value: swing },
            pixel: { value: 0 },
            thin: { value: 1 },
        },
        defines: { SEGMENTS: segments },
        lights: true,
        transparent: true,
        side: DoubleSide,
        vertexShader:
            lighting +
            portraitUV +
            `
            uniform sampler2D map;
            uniform vec4 swing;
            uniform float pixel, thin;
            attribute vec3 p0, p1, p2, p3, p4, p5, facing;
            // Radius, curl radius, turns and phase.
            attribute vec4 fibre;
            // Borrowed place on the portrait or, with 1 in z, its own. Then the
            // depth inside the hair (0 at the scalp).
            attribute vec4 dye;
            // How far the strand swings, with which spring, and its shade.
            attribute vec3 loose;
            varying vec4 ink;
            varying float edge;
            vec3 rail(float t, out vec3 slope) {
                vec3 c[8] = vec3[8](2.*p0-p1,p0,p1,p2,p3,p4,p5,2.*p5-p4);
                float x = min(t,.9999)*5.;
                int i = int(x);
                float u = x-float(i);
                vec3 a=c[i], b=c[i+1], d=c[i+2], e=c[i+3];
                vec3 k1=.5*(d-a), k2=a-2.5*b+2.*d-.5*e, k3=.5*(e-a)+1.5*(b-d);
                slope = k1+u*(2.*k2+3.*u*k3);
                return b+u*(k1+u*(k2+u*k3));
            }
            void main() {
                float t = position.y;
                vec3 T;
                vec3 p = rail(t,T);
                T = normalize(T);
                vec3 rest = p;
                vec3 across = normalize(cross(T,facing)+1.e-5);
                vec3 out3 = cross(across,T);
                float turn = fibre.z*t+fibre.w;
                float grow = smoothstep(0.,.24,t)*fibre.y;
                p += grow*(across*sin(turn)+out3*cos(turn));
                // Follow the slope of the curl, so each loop catches the light.
                float pitch = fibre.z*fibre.y/max(.001,length(p5-p0));
                T = normalize(T+.8*min(1.6,pitch)*(across*cos(turn)-out3*sin(turn)));
                float free = loose.x*t*t;
                vec2 bend = mix(swing.xy,swing.zw,loose.y)*free;
                p += cross(vec3(bend.y,bend.x,0.),p-vec3(0.,.15,-.014));
                vec4 eye = modelViewMatrix*vec4(p,1.);
                mat3 turnHead = mat3(modelViewMatrix);
                vec3 tangent = normalize(turnHead*T);
                vec3 N = normalize(turnHead*normalize(facing+.45*(out3*cos(turn)+across*sin(turn))*min(1.,fibre.y*400.)));
                vec3 width = cross(tangent,normalize(-eye.xyz));
                width /= max(.001,length(width));
                float scale = length(modelViewMatrix[0].xyz);
                float radius = fibre.x*scale*thin*(1.-.82*t*t);
                float halfPixel = -eye.z*pixel;
                // Trade width for coverage once a strand is under a pixel.
                float drawn = max(radius,.75*halfPixel);
                ink.a = min(1.,radius/drawn*1.15)*smoothstep(0.,.06,t)*(1.-smoothstep(.9,1.,t));
                eye.xyz += width*position.x*drawn;
                vec3 source = mix(vec3(dye.xy*.001,0.)+(rest-p2)*.35,rest,dye.z);
                vec3 pigment = textureLod(map,portraitUV(source),1.6).rgb*loose.z;
                float depth = mix(.6,1.1,dye.a);
                ink.rgb = pigment*depth*hairLight(eye.xyz,tangent,N)
                    + strandGlint(eye.xyz,tangent,N,pigment,.12*(fract(fibre.w*7.31)-.5))*dye.a;
                edge = position.x;
                gl_Position = projectionMatrix*eye;
            }`,
        fragmentShader: `
            varying vec4 ink;
            varying float edge;
            void main() {
                float round = 1.-edge*edge;
                gl_FragColor = vec4(ink.rgb*(.7+.42*round),ink.a*smoothstep(0.,.5,round));
                if (gl_FragColor.a < .04) discard;
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    material.forceSinglePass = true;
    return material;
}

// The mass of hair behind the strands, painted by the portrait.
function shellMaterial() {
    const material = new ShaderMaterial({
        uniforms: UniformsUtils.clone(UniformsLib.lights),
        lights: true,
        side: DoubleSide,
        vertexShader:
            lighting +
            portraitUV +
            `
            attribute vec4 cover;
            varying vec3 light;
            varying vec4 place;
            varying vec2 spot;
            void main() {
                spot = position.xy*1000.;
                vec4 eye = modelViewMatrix*vec4(position,1.);
                vec3 N = normalize(normalMatrix*normal);
                if (dot(N,eye.xyz)>0.) N = -N;
                light = hairLight(eye.xyz,normalize(normalMatrix*vec3(.1,-1.,.1)),N);
                place = vec4(portraitUV(vec3(cover.zw*.001,0.)),cover.xy);
                gl_Position = projectionMatrix*eye;
            }`,
        fragmentShader: `
            uniform sampler2D map;
            varying vec2 spot;
            varying vec3 light;
            varying vec4 place;
            void main() {
                // Over the forehead and temples, stop short of the hairline. The
                // skin there already shows the roots and the finest hairs.
                float brow = smoothstep(82.,66.,abs(spot.x))*smoothstep(196.,176.,spot.y)
                    *smoothstep(96.,112.,spot.y)*step(0.,place.w);
                if (place.z < mix(.5,.84,brow)) discard;
                gl_FragColor = vec4(textureLod(map,place.xy,1.5).rgb*.78*light,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    return material;
}

export function* combHair(face) {
    const swing = new Float32Array(4);
    const id = face.material.name.split(' ')[0];
    const style = styles[id];
    const skull = yield* measure(face);
    const guide = readGuide(id);
    const hull = readHull(guide, style);
    yield;
    let seed = style.count + 7919;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const dir = new Vector3();

    // Depth of the scalp or the face in front of or behind the ears.
    function scalpDepth(x, y, side) {
        const dx = x - centre[0],
            dy = y - centre[1];
        let z = side * 70;
        for (let i = 0; i < 4; i++) {
            const r = skull(dir.set(dx, dy, z).normalize());
            z = side * sqrt(max(0, r * r - dx * dx - dy * dy));
        }
        return z;
    }
    const table = new Map();
    // Forward and rear limits of the hair on the centre line of a slice.
    function reach(y) {
        const key = Math.round(y / 4) * 4;
        if (!table.has(key)) {
            const h = min(key, 165);
            const [mid] = hull(h);
            // Round the top over from front to back.
            const rise = clamp((key - 165) / (hull.high - 165), 0, 1);
            const dome = (1 - rise ** 2.3) ** (1 / 2.3);
            const face = scalpDepth(clamp(mid, -20, 20), h, 1) + style.body;
            // Beside the cheeks the hair hangs further back than the nose.
            const front = lerp(58, face, smoothstep(key, 138, 172)) * dome;
            // Below the occiput, follow the neck and thin out to the nape.
            const root = min(scalpDepth(0, max(h, 50), -1), style.hang ? -84 : -72);
            const thick = style.hang ? 1 : smoothstep(key, style.nape - 10, style.nape + 75);
            table.set(key, [front, (root - style.body * 0.9 * thick) * dome]);
        }
        return table.get(key);
    }
    // Place a point of the portrait on the hair. Layer 0 is the scalp.
    function lay(out, x, y, side, layer) {
        const [mid, half] = hull(y);
        const u = clamp((x - mid) / half, -1, 1);
        const dome = sqrt(1 - u * u);
        const limit = reach(y);
        const rim = -8;
        let z = rim + ((side > 0 ? limit[0] : limit[1]) - centre[2] - rim) * dome;
        // Inner layers sit closer to the head all the way round.
        const inset = (1 - layer) * style.body * 0.7;
        z -= side * inset * dome;
        x -= inset * u * abs(u) * min(1, half / 60);
        // Push anything inside the head straight out from its axis, so the flat
        // temples are covered as evenly as the forehead.
        const dy = y - centre[1];
        for (let i = 0; i < 2; i++) {
            const flat = x * x + z * z;
            const r = skull(dir.set(x, dy, z).normalize()) + 0.8 + 3 * layer;
            const grow = sqrt(max(0, r * r - dy * dy) / max(1, flat));
            if (grow > 1) {
                x *= grow;
                z *= grow;
            }
        }
        return out.set(x, y, z + centre[2]);
    }
    const nape = x => style.nape + (style.hang ? 0 : 0.006 * x * x);
    function behind(x, y) {
        const [mid, half] = hull(y);
        return abs(x - mid) < half ? clamp((y - nape(x)) / 24, 0, 1) : 0;
    }
    // Hair in front of the ears narrows to a sideburn. Anything well clear of
    // the head is a loose lock and keeps its full width.
    const spot = new Vector3();
    function ahead(x, y, z) {
        // Leave out the wisps that only float beside the neck.
        if (id === 'ava' && y < 78) return 0;
        const c = guide.cover(x, y);
        if (y > 182 || c < 0.3 || abs(x) > 90) return c;
        const depth = z ?? lay(spot, x, y, 1, 0.45).z;
        const limit =
            (style.hang ? 46 : 24 + 20 * smoothstep(y, 88, 134)) + 90 * smoothstep(y, 142, 174);
        return c * clamp((limit + 7 - depth) / 14, 0, 1);
    }
    // The same, remembered on a 3 mm grid for the combing.
    const wide = 128,
        tall = 160;
    const known = new Float32Array(wide * tall).fill(-1);
    function near(x, y) {
        const i = Math.round(x / 3) + wide / 2,
            j = Math.round(y / 3) + 32;
        if (i < 0 || i >= wide || j < 0 || j >= tall) return 0;
        const k = j * wide + i;
        if (known[k] < 0) known[k] = ahead(3 * (i - wide / 2), 3 * (j - 32));
        return known[k];
    }

    // How far the hair reaches inwards from the outline of one row.
    const bands = new Map();
    function band(y, way) {
        const row = floor(y / 6);
        const [a, b] = edges(6 * row, way),
            [c, d] = edges(6 * row + 6, way);
        const t = y / 6 - row;
        return [lerp(a, c, t), lerp(b, d, t)];
    }
    function edges(y, way) {
        const key = way * (y + 1000);
        if (!bands.has(key)) {
            const [mid, half] = hull(y);
            let outer = half - 3;
            while (outer > 0 && guide.cover(mid + way * outer, y) < 0.8) outer -= 2;
            let inner = outer;
            while (inner > -0.4 * half && guide.cover(mid + way * inner, y) > 0.8) inner -= 2;
            bands.set(key, [inner + 2, outer]);
        }
        return bands.get(key);
    }
    // The portrait sees the sides of the hair edge-on and the back not at all.
    // Turn its picture back on itself there, inside the hair of that row.
    const source = [0, 0];
    function paint(x, y, side, blend = 0, flank = 0) {
        const [mid, half] = hull(y);
        // Mix the two sides of the picture where they meet at the back.
        const way = flank || (x + (side < 0 ? 150 * blend : 0) < mid ? -1 : 1);
        const u = min(1, abs(x - mid) / half);
        const around = side > 0 ? asin(u) : PI - asin(u);
        // Rows with a wide band of hair stand in for the rows below the ears.
        const back = style.hang ? 0 : smoothstep(around, 1.3, 1.9);
        let row = lerp(y, y < 165 ? 165 + 0.3 * (165 - y) : y, back);
        row = min(row, guide.top - 4);
        let [inner, outer] = band(row, way);
        if (outer - inner < 6) [inner, outer] = band((row = 178), way);
        source[1] = row;
        source[0] = x;
        const turned = borrow(row, way, inner, outer, around);
        // Never paint hair with a gap in it, where the picture shows skin.
        if (turned && guide.cover(source[0], source[1]) < 0.75)
            borrow((source[1] = 178), way, ...band(178, way), around);
        return turned;
    }
    function borrow(row, way, inner, outer, around) {
        const [m2, h2] = hull(row);
        const start = clamp(max(0.8 * h2, inner + 5), 1, max(2, min(outer, 0.96 * h2)));
        const from = asin(min(1, start / h2));
        if (around > from) {
            const width = max(5, start - inner);
            const run = ((around - from) * 92) % (2 * width);
            source[0] = m2 + way * (start - (run < width ? run : 2 * width - run));
        }
        return around > from;
    }

    const room = style.count;
    const rails = Array.from({ length: POINTS }, () => new Float32Array(3 * room));
    const facing = new Float32Array(3 * room),
        fibre = new Float32Array(4 * room),
        dye = new Float32Array(4 * room),
        loose = new Float32Array(3 * room);
    const order = Uint16Array.from({ length: room }, (_, i) => i);
    // Any leading part of a shuffled list is an even, sparser head of hair.
    for (let i = room - 1; i > 0; i--) {
        const j = floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    let used = 0;
    const channel = Number(id === 'ava');
    const point = new Vector3(),
        path = Array.from({ length: POINTS }, () => new Vector3()),
        normal = new Vector3();
    const line = new Float32Array(2 * 96);
    const wander = 0.12 + 0.13 * style.curl[0];
    // Follow the combing from one follicle, forwards or backwards.
    function trace(x, y, side, way, length, at) {
        const pace = 6;
        let n = 0,
            travelled = 0,
            ax = 0,
            ay = 0;
        while (travelled < length && n < 30) {
            const [mid, half] = hull(y);
            let dx, dy;
            if (side > 0) {
                const a = guide.angle(x, y);
                dx = cos(a);
                dy = sin(a);
                if (n ? dx * ax + dy * ay < 0 : dy * way < 0) {
                    dx = -dx;
                    dy = -dy;
                }
                // Ignore a reading across the lock.
                if (n) {
                    dx = lerp(ax, dx, 0.7);
                    dy = lerp(ay, dy, 0.7);
                }
            } else {
                dx = way * (style.rear[0] - x);
                dy = way * (style.rear[1] + 12 - y);
                // Locks at the back wander instead of radiating like spokes.
                const bend = wander * sin(0.075 * x + 2 * sin(0.045 * y) + 0.05 * y);
                const straight = dx;
                dx -= bend * dy;
                dy += bend * straight;
            }
            const l = sqrt(dx * dx + dy * dy) || 1;
            if (side < 0 && way > 0 && l < 8) break;
            ax = dx / l;
            ay = dy / l;
            const u = (x - mid) / half;
            const dome = max(0.3, sqrt(max(0, 1 - u * u)));
            x += ax * pace * lerp(1, dome, abs(ax));
            y += ay * pace;
            if (y > hull.high - 3 || half < 9) break;
            if ((side > 0 ? near(x, y) : behind(x, y)) < 0.3) break;
            const k = 2 * (at + n * way);
            line[k] = x;
            line[k + 1] = y;
            n++;
            travelled += pace;
        }
        return n;
    }
    function strand(x, y, side) {
        const length = style.length * (0.45 + 0.65 * random());
        const layer = sqrt(random());
        const middle = 47;
        line[2 * middle] = x;
        line[2 * middle + 1] = y;
        const share = random();
        const up = trace(x, y, side, 1, length * share, middle + 1);
        const down = trace(x, y, side, -1, length * (1 - share), middle - 1);
        const total = up + down;
        if (total < 3) return;
        const spread = 0.8 + 1.2 * random();
        for (let k = 0; k < POINTS; k++) {
            const f = middle + up - (total * k) / (POINTS - 1);
            const i = floor(f),
                t = f - i;
            const px = lerp(line[2 * i], line[2 * i + 2], t),
                py = lerp(line[2 * i + 1], line[2 * i + 3], t);
            // The outer strands lift a little towards their tips.
            lay(path[k], px, py, side, min(1, layer + (0.12 * spread * k) / POINTS));
        }
        // Drop the odd strand that folds up on itself.
        if (path.some((p, k) => k && p.distanceToSquared(path[k - 1]) < 0.01)) return;
        const i = order[used++];
        path.forEach((p, k) => rails[k].set([p.x * 0.001, p.y * 0.001, p.z * 0.001], 3 * i));
        const { x: mx, y: my, z: mz } = path[2];
        const [, half] = hull(my);
        const limit = reach(my);
        normal
            .set(mx / half ** 2, 0, (mz + 14) / (side > 0 ? limit[0] : limit[1]) ** 2)
            .normalize();
        normal.y = clamp((my - 150) / 70, -0.2, 1.4);
        normal.normalize();
        facing.set([normal.x, normal.y, normal.z], 3 * i);
        const [curl, pitch] = style.curl;
        fibre.set(
            [
                0.00025 * (0.7 + 0.6 * random()),
                0.001 * curl * (0.6 + 0.8 * random()),
                ((TAU * 4 * total) / pitch) * (0.85 + 0.3 * random()),
                random() * TAU,
            ],
            4 * i
        );
        // Seen from the front, a strand keeps the colour of the portrait where
        // it lies. Beside and behind the head it borrows a lock.
        const turned = paint(mx, my, side, random() - 0.5);
        // Neighbouring strands share a lock. Locks differ along the head.
        const lock = floor(mx / 4 + 2 * sin(my * 0.05)) * 12.99;
        const wide = side > 0 ? 3 : 13;
        const jitter = turned ? wide * (sin(lock * 43.7) + random() - 0.5) : 0;
        const drop = turned ? wide * (sin(lock * 17.3) + random() - 0.5) : 0;
        dye.set(
            [
                source[0] + jitter * (source[0] > 0 ? -0.6 : 0.6),
                source[1] + drop,
                turned ? 0 : 1,
                layer,
            ],
            4 * i
        );
        const hanging = style.hang ? smoothstep(150 - y, 0, 90) : smoothstep(118 - y, 0, 60);
        loose.set([hanging, channel, 0.82 + 0.36 * random()], 3 * i);
    }
    for (let tries = 0; used < room && tries < 12 * room; tries++) {
        if (tries % 96 === 0) yield;
        const y = lerp(guide.bottom, hull.high, random());
        // Spread follicles around the head, not across the picture of it.
        const turn = random() * TAU;
        const side = cos(turn) >= 0 ? 1 : -1;
        const [mid, half] = hull(y);
        const x = mid + half * sin(turn) * 0.995;
        if ((side > 0 ? near(x, y) : behind(x, y)) > 0.25 + 0.55 * random()) strand(x, y, side);
    }

    // One tapered strip, repeated for every strand.
    const n = style.segments;
    const strip = new Float32Array((n + 1) * 6);
    const index = [];
    for (let k = 0; k <= n; k++) {
        strip.set([-1, k / n, 0, 1, k / n, 0], 6 * k);
        if (k) index.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
    }
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(strip, 3));
    geometry.setIndex(index);
    rails.forEach((data, k) =>
        geometry.setAttribute('p' + k, new InstancedBufferAttribute(data, 3))
    );
    geometry.setAttribute('facing', new InstancedBufferAttribute(facing, 3));
    geometry.setAttribute('fibre', new InstancedBufferAttribute(fibre, 4));
    geometry.setAttribute('dye', new InstancedBufferAttribute(dye, 4));
    geometry.setAttribute('loose', new InstancedBufferAttribute(loose, 3));
    geometry.instanceCount = used;
    geometry.boundingSphere = new Sphere(new Vector3(0, 0.14, 0), 0.32);
    const atlas = { map: { value: face.material.map }, frame: { value: portraitFrame(id) } };
    const material = strandMaterial(swing, n);
    Object.assign(material.uniforms, atlas);
    const mesh = new Mesh(geometry, material);
    mesh.name = id + '_strands';
    mesh.renderOrder = 1;
    mesh.raycast = () => {};
    const axis = new Vector3();
    material.onBeforeRender = (renderer, scene, camera) => {
        const pixel =
            1 / (renderer.getContext().drawingBufferHeight * camera.projectionMatrix.elements[5]);
        const scale = axis.setFromMatrixColumn(mesh.modelViewMatrix, 0).length();
        const size = (-mesh.modelViewMatrix.elements[14] * pixel) / scale;
        // Draw fewer, thicker strands as the head gets smaller on screen.
        // The painted layer below carries the look from further away.
        const share = clamp((0.00024 / max(size, 1e-6)) ** 1.5, 0.05, 1);
        geometry.instanceCount = floor(room * share);
        material.uniforms.pixel.value = pixel;
        material.uniforms.thin.value = min(2.6, share ** -0.62);
    };
    yield;
    const under = yield* shell();
    under.name = id + '_locks';
    under.add(mesh);
    return under;

    // An opaque layer below the strands carries the locks of the portrait.
    function* shell() {
        const wide = 96;
        const low = min(style.nape - 6, style.hang ? guide.bottom : 20);
        const high = hull.high;
        const tall = Math.ceil((high - low) / 4.5);
        const count = (wide + 1) * (tall + 1);
        const position = new Float32Array(3 * count),
            cover = new Float32Array(4 * count),
            faces = [];
        for (let j = 0, k = 0; j <= tall; j++) {
            yield;
            // Finer rows towards the crown, where the surface turns over.
            const t = j / tall;
            const y = lerp(low, high - 0.6, t + 0.12 * sin(PI * t) * t);
            const [mid, half] = hull(y);
            for (let i = 0; i <= wide; i++, k++) {
                const turn = (i / wide) * TAU - PI;
                const side = cos(turn) >= 0 ? 1 : -1;
                const x = mid + half * sin(turn) * 0.985;
                lay(point, x, y, side, 0.45);
                position.set([point.x * 0.001, point.y * 0.001, point.z * 0.001], 3 * k);
                const c = side > 0 ? ahead(point.x, y, point.z) : behind(x, y);
                paint(point.x, y, side, 0, 2 * i < wide ? -1 : 1);
                cover.set([c, side, ...source], 4 * k);
                // Leave no speck of hair alone on the cheek.
                if (i > 2 && y < 130 && cover[4 * k + 1] > 0) {
                    const c0 = 4 * (k - 3);
                    if (c < 0.5 && cover[c0] < 0.5) cover[c0 + 4] = cover[c0 + 8] = 0;
                }
                if (i && j) {
                    const a = k,
                        b = k - wide - 1;
                    faces.push(b - 1, b, a - 1, a - 1, b, a);
                }
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(position, 3));
        geometry.setAttribute('cover', new BufferAttribute(cover, 4));
        geometry.setIndex(faces);
        geometry.computeVertexNormals();
        const material = shellMaterial();
        Object.assign(material.uniforms, atlas);
        return new Mesh(geometry, material);
    }
}

// From millimetres on the head to the coordinates of the portrait.
function portraitFrame(id) {
    const { eye, axis, stretch } = guides[id];
    const k2 = 412 * (axis[0] ** 2 + axis[1] ** 2);
    return [eye[0] / 412, eye[1] / 412, axis[0] / k2, axis[1] / k2, stretch];
}

// Exact response of a critically damped spring following a root that
// turns at constant speed within each frame. Integrate relative to that
// root, keeping absolute tip velocity across frames and the ±π seam.
function lag(frequency) {
    let last,
        offset = 0,
        velocity = 0;
    return (angle, dt, reset) => {
        if (reset || last === undefined) {
            last = angle;
            offset = velocity = 0;
        } else if (dt > 0) {
            const rate = angleDelta(angle, last) / dt;
            const decay = Math.exp(-frequency * dt);
            const drift = (2 * rate) / frequency;
            const slope = velocity + rate + frequency * offset;
            offset = (offset + drift + slope * dt) * decay - drift;
            velocity = rate + (velocity - rate - frequency * dt * slope) * decay;
            last = angle;
        }
        return offset;
    };
}

export function createHairMotion(head, id) {
    if (!['nina', 'mira', 'ava'].includes(id)) return;
    const swings = head.getObjectByName(id + '_strands')?.material.uniforms.swing.value;
    if (!swings) return;
    const i = id === 'ava' ? 2 : 0;
    const frequency = id === 'nina' ? 15 : id === 'mira' ? 21 : 18;
    const yaw = lag(frequency),
        pitch = lag(frequency);
    return (heading, tilt, { dt, snap }) => {
        // Limit the loosest ends to a few degrees over a rapid turn.
        swings[i] = 0.078 * Math.tanh(2.25 * yaw(heading, dt, snap));
        swings[i + 1] = 0.046 * Math.tanh(2.75 * pitch(tilt, dt, snap));
    };
}
