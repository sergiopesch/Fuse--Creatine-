// Strand hair for the six researchers. Every style is combed over the actual
// head at load time, so no hair mesh has to be downloaded. Distances are in
// millimetres in the unscaled head frame (+Y up, +Z towards the visitor).
import {
    BufferAttribute,
    BufferGeometry,
    Color,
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
import { hairline } from './lab-roots.js';

const { smoothstep, lerp, clamp } = MathUtils;
const { sin, cos, abs, atan2, acos, floor, max, min, sqrt, exp, PI } = Math;
const TAU = 2 * PI;
const bell = x => exp(-x * x);

// Centre and radii of the cranium. The rear radius describes the occiput.
const centre = [0, 135, -6];
const POINTS = 6;

// Limit of hair growth away from the forehead. Angle in degrees from the
// nose to the occiput, then height. It drops into the sideburn, clears the
// ear and falls to the nape.
const margin = [
    [0, 176],
    [52, 164],
    [63, 146],
    [72, 124],
    [80, 122],
    [88, 146],
    [97, 143],
    [106, 112],
    [118, 78],
    [140, 58],
    [180, 50],
];
function growth(angle) {
    const a = abs(angle) * (180 / PI);
    for (let i = 1; i < margin.length; i++) {
        const [x1, y1] = margin[i];
        if (a > x1) continue;
        const [x0, y0] = margin[i - 1];
        return lerp(y0, y1, smoothstep(a, x0, x1));
    }
    return 50;
}

// tint: root, tip. count: strands per head. wave: radius and pitch of the
// curl in mm, and how tightly strands gather into locks towards the tip.
const styles = {
    max: {
        part: -13,
        tint: [0x0d0b0b, 0x3b302c],
        count: 8200,
        segments: 12,
        family: 15,
        wave: [0.9, 90],
        clump: 0.62,
        body: d =>
            6 +
            20 * smoothstep(d.y, 0.1, 0.8) +
            7 * smoothstep(d.z, 0.2, 0.8) +
            13 * smoothstep(d.y, 0.7, 1),
        length: (p, top) => lerp(26, 104, top),
        flow(out, p, root, t) {
            const side = root.x > -13 ? 1 : -1;
            const top = smoothstep(root.y, 160, 195);
            // Long layers fall from a soft part. The sides follow the head.
            out.x = side * (0.9 * top + 0.12);
            out.y = lerp(-1, 0.52 - 1.9 * t, top);
            out.z = lerp(-0.42, 0.42 * (1 - 1.7 * t), top) * (root.z > -30 ? 1 : 0.4);
            if (root.z < -30) out.z -= 0.34 * top;
        },
    },
    theo: {
        tint: [0x50341d, 0xa57c4d],
        count: 8200,
        segments: 12,
        family: 11,
        wave: [3.4, 52],
        clump: 0.74,
        body: d => 5 + 15 * smoothstep(d.y, 0.2, 0.85) + 8 * bell((d.z - 0.55) / 0.4) * max(0, d.y),
        length: (p, top) => lerp(24, 74, top),
        flow(out, p, root, t) {
            const top = smoothstep(root.y, 164, 198);
            out.x = lerp(0.16 * Math.sign(root.x), -0.52, top);
            out.y = lerp(-0.9, 0.8 - 1.5 * t, top);
            out.z = lerp(-0.62, -0.7, top);
        },
    },
    jules: {
        tint: [0x22150f, 0x7a553a],
        count: 7600,
        segments: 22,
        family: 14,
        wave: [7.4, 52],
        clump: 0.9,
        body: d => 14 + 30 * smoothstep(d.y, 0, 0.7) + 5 * abs(d.x),
        length: (p, top) => lerp(44, 92, top),
        flow(out, p, root, t, k) {
            const top = smoothstep(root.y, 150, 196);
            out.x = lerp(0.35 * Math.sign(root.x), 0.72 * sin(k * 2.4) + 0.014 * root.x, top);
            out.y = lerp(-0.7, 0.7 - 1.7 * t, top);
            out.z = lerp(-0.36, -0.3 + 0.75 * cos(k * 1.7) + 0.5 * smoothstep(root.z, 40, 80), top);
        },
    },
    nina: {
        part: 14,
        tint: [0x542611, 0xc47c44],
        count: 8600,
        segments: 24,
        family: 16,
        wave: [8, 84],
        clump: 0.8,
        body: d =>
            10 + 15 * smoothstep(d.y, 0.1, 0.8) + 5 * abs(d.x) + 14 * smoothstep(d.y, 0.7, 1),
        length: p => 62 + 0.93 * (p.y - 50),
        hang: 1,
        flow(out, p, root, t) {
            // A side part, a lifted fringe and a bob that rests on the jaw.
            const side = root.x > 14 ? 1 : -1;
            const top = smoothstep(p.y, 150, 214);
            const away = smoothstep(root.z, 20, 78) * (1 - smoothstep(t, 0.16, 0.42));
            out.x = side * (1.15 * top + 0.2 * away);
            out.y = -1 + 1.15 * top * (1 - smoothstep(t, 0.03, 0.3));
            out.z = -0.4 * top * smoothstep(-root.z, -70, 30) + 0.35 * away * top;
            // The ends turn under towards the jaw.
            out.x -= 0.55 * Math.sign(p.x) * smoothstep(62 - p.y, 0, 55);
            out.z -= 0.36 * smoothstep(root.z, 20, 60) * smoothstep(t, 0.1, 0.3) * (1 - t);
        },
    },
    mira: {
        tint: [0x130d0b, 0x4a3327],
        count: 8200,
        segments: 20,
        family: 14,
        wave: [4.4, 80],
        clump: 0.72,
        body: d => 8 + 22 * smoothstep(d.y, -0.1, 0.65),
        gather: { at: [6, 232, -78], radius: 45, wound: 0.21 },
        loose: 5,
    },
    ava: {
        tint: [0x120d0b, 0x443026],
        count: 7200,
        segments: 34,
        family: 13,
        wave: [1.6, 21],
        clump: 0.72,
        body: d => 4 + 5 * smoothstep(d.y, 0, 0.7),
        gather: { at: [4, 262, -26], radius: 88, coils: 0.66 },
        loose: 7,
    },
};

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
        if (points[u + 2] < 4 || points[u + 1] < -70 || abs(points[u]) > 88) continue;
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
    // One light on a translucent cylinder: a pale glint from the cuticle, a
    // wider tinted band behind it and light that passes through at the rim.
    vec3 strandLight(vec3 L, vec3 light, vec3 T, vec3 N, vec3 V, vec3 dye, float shift) {
        float facing = dot(N,L);
        float slope = dot(T,L);
        float spread = sqrt(max(0.,1.-slope*slope));
        float wrap = clamp((facing+.35)/1.35,0.,1.);
        vec3 H = normalize(L+V);
        float a = dot(T,H)+.07+shift, b = dot(T,H)-.11+shift;
        float cuticle = exp(-150.*a*a), pigment = exp(-26.*b*b);
        float lit = smoothstep(-.18,.5,facing);
        float through = pow(clamp(-dot(L,V),0.,1.),5.)*smoothstep(.6,.05,abs(dot(N,V)));
        return light*(dye*spread*wrap*.34 + lit*(vec3(.035)*cuticle+sqrt(dye)*.085*pigment)
            + sqrt(dye)*.16*through);
    }
    vec3 strandColour(vec3 eye, vec3 T, vec3 N, vec3 dye, float shift) {
        vec3 V = normalize(-eye);
        vec3 up = normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
        vec3 total = ambientLightColor*dye*.3;
        #if NUM_HEMI_LIGHTS > 0
            float sky = .5+.5*dot(N,hemisphereLights[0].direction);
            total += mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,sky)*dye*.3;
        #endif
        #if NUM_DIR_LIGHTS > 0
            for (int i=0;i<NUM_DIR_LIGHTS;i++) {
                vec3 c = directionalLights[i].color;
                total += strandLight(directionalLights[i].direction,c/(1.+.16*c),T,N,V,dye,shift);
            }
        #endif
        #if NUM_POINT_LIGHTS > 0
            for (int i=0;i<NUM_POINT_LIGHTS;i++) {
                vec3 ray = pointLights[i].position-eye;
                float d = length(ray);
                float reach = pointLights[i].distance;
                float fall = reach>0. ? clamp(1.-pow(d/reach,4.),0.,1.) : 1.;
                total += strandLight(ray/d,pointLights[i].color*fall*fall/max(.05,d*d),T,N,V,dye,shift);
            }
        #endif
        // Broad reflection of the room, strongest along the crown.
        float sheen = 1.-pow(abs(dot(T,normalize(up+V))),1.5);
        return total + sqrt(dye)*vec3(.021,.024,.029)*sheen*(.4+.6*max(0.,dot(N,up)));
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
            `
            uniform vec4 swing;
            uniform float pixel, thin;
            attribute vec3 p0, p1, p2, p3, p4, p5, facing;
            // Radius, curl radius, turns and phase.
            attribute vec4 fibre;
            // Pigment, then depth inside the hair (0 at the scalp).
            attribute vec4 dye;
            // How far the strand swings, and with which spring.
            attribute vec2 loose;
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
                ink.a = min(1.,radius/drawn*1.15)*smoothstep(0.,.045,t);
                eye.xyz += width*position.x*drawn;
                float depth = mix(.24,1.,dye.a)*mix(.5,1.,smoothstep(0.,.32,t));
                vec3 pigment = dye.rgb*(.8+.42*t);
                ink.rgb = strandColour(eye.xyz,tangent,N,pigment,.12*(fract(fibre.w*7.31)-.5))*depth;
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

// The dark mass behind the strands. It hides the skin without a texture.
function scalpMaterial() {
    return new ShaderMaterial({
        uniforms: UniformsUtils.clone(UniformsLib.lights),
        lights: true,
        side: DoubleSide,
        vertexShader:
            lighting +
            `
            attribute vec3 comb, dye;
            attribute float cover;
            varying vec3 ink, rest;
            varying float edge;
            void main() {
                vec4 eye = modelViewMatrix*vec4(position,1.);
                vec3 N = normalize(normalMatrix*normal);
                vec3 T = normalize(normalMatrix*comb);
                ink = strandColour(eye.xyz,T,N,dye,0.)*.3;
                rest = position*1000.;
                edge = cover;
                gl_Position = projectionMatrix*eye;
            }`,
        fragmentShader: `
            varying vec3 ink, rest;
            varying float edge;
            float grain(vec2 p) { return fract(sin(dot(floor(p),vec2(12.99,78.23)))*43758.5); }
            void main() {
                float a = atan(rest.x,rest.z+6.)*105.;
                float strands = grain(vec2(a*2.6+.8*sin(rest.y*.21),0.));
                if (edge < .06+.9*strands) discard;
                gl_FragColor = vec4(ink*(.62+.7*strands),1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
}

export function* combHair(face) {
    const swing = new Float32Array(4);
    const id = face.material.name.split(' ')[0];
    const style = styles[id];
    const line = hairline(id);
    const skull = yield* measure(face);
    let seed = style.tint[1] + 7919;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const jitter = () => random() + random() - 1;
    const [root, tip] = style.tint.map(hex => new Color(hex));
    const { gather } = style;
    const knot = gather && new Vector3(...gather.at);

    // Positive distance from the edge of the hair in mm.
    function inside(p) {
        const around = atan2(p.x, p.z - centre[2]);
        const side = p.y - growth(around);
        const front = 1 - smoothstep(abs(around), 0.62, 1.02);
        return front ? lerp(side, line(p), front) : side;
    }
    const dir = new Vector3();
    function lift(p, height) {
        dir.set(p.x - centre[0], p.y - centre[1], p.z - centre[2]).normalize();
        return p
            .copy(dir)
            .multiplyScalar(skull(dir) + height)
            .add(origin);
    }
    const origin = new Vector3(...centre);

    const room = style.count;
    const rails = Array.from({ length: POINTS }, () => new Float32Array(3 * room));
    const facing = new Float32Array(3 * room),
        fibre = new Float32Array(4 * room),
        dye = new Float32Array(4 * room),
        loose = new Float32Array(2 * room);
    const order = Uint16Array.from({ length: room }, (_, i) => i);
    // Any leading part of a shuffled list is an even, sparser head of hair.
    for (let i = room - 1; i > 0; i--) {
        const j = floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    let used = 0;
    const channel = Number(id === 'ava');
    const ink = new Color();
    function strand(path, normal, options) {
        if (used === room) return;
        // A stray curl may fall over the forehead, never across an eye.
        if (path.some(p => p.z > 75 && abs(p.x) < 60 && abs(p.y - 122) < 16)) return;
        const i = order[used++];
        path.forEach((p, k) => rails[k].set([p.x * 0.001, p.y * 0.001, p.z * 0.001], 3 * i));
        facing.set([normal.x, normal.y, normal.z], 3 * i);
        const { width = 0.27, curl, turns, phase, layer, free = 0, tone } = options;
        fibre.set([0.001 * width * (0.7 + 0.6 * random()), 0.001 * curl, turns, phase], 4 * i);
        ink.copy(root).lerp(tip, clamp(tone + 0.3 * jitter(), 0, 1));
        dye.set([ink.r, ink.g, ink.b, layer], 4 * i);
        loose.set([free, channel], 2 * i);
    }

    const flow = new Vector3(),
        out = new Vector3(),
        shift = new Vector3();
    const [curl, pitch] = style.wave;

    // Integrate one guide over the head, then grow a family of strands that
    // start at their own follicles and gather towards the end of the lock.
    function* lock(start, k) {
        const top = smoothstep(start.y, 156, 200);
        const length = gather ? 0 : style.length(start, top) * (0.78 + 0.44 * random());
        const layer = sqrt(random());
        const guide = [];
        const p = start.clone();
        out.subVectors(p, origin).normalize();
        const body =
            style.body(out) *
            (style.part === undefined
                ? 1
                : 0.68 + 0.32 * smoothstep(abs(start.x - style.part), 2, 34));
        const steps = 4 * (POINTS - 1);
        if (gather) {
            // Comb back to the knot along the shortest path over the skull.
            const end = knot.clone().sub(origin).normalize();
            const begin = out.clone();
            const angle = begin.angleTo(end);
            const reach = 1 - (gather.coils ? 0.25 : 0.3) / max(0.6, angle);
            for (let j = 0; j < POINTS; j++) {
                const t = (j / (POINTS - 1)) * reach;
                const v = begin
                    .clone()
                    .multiplyScalar(sin((1 - t) * angle))
                    .addScaledVector(end, sin(t * angle));
                v.normalize();
                const rise = smoothstep(t, 0, 0.24) * (0.25 + 0.75 * layer);
                v.multiplyScalar(skull(v) + 0.5 + rise * style.body(v)).add(origin);
                guide.push(v);
            }
        } else {
            const step = length / steps;
            for (let j = 0; j <= steps; j++) {
                const t = j / steps;
                if (j % 4 === 0) guide.push(p.clone());
                out.subVectors(p, origin).normalize();
                style.flow(flow, p, start, t, k);
                // Short hair lies on the head. The bob hangs once it has
                // passed the widest part of the head.
                const held = style.hang ? smoothstep(p.y, 112, 172) : 1;
                flow.addScaledVector(out, -flow.dot(out) * held);
                flow.normalize();
                p.addScaledVector(flow, step);
                out.subVectors(p, origin);
                const r = out.length();
                out.divideScalar(r);
                const rise = smoothstep(t, 0, 0.3) * (1 - 0.35 * t);
                const surface = skull(out) + 0.6 + body * (0.24 + 0.76 * layer) * rise;
                const target = r < surface ? surface : lerp(r, surface, held);
                p.copy(out).multiplyScalar(target).add(origin);
                // Long layers fall beside the face, outside the glasses.
                if (style.hang && p.z > 26 && p.y < 158) {
                    const open = 77 * smoothstep(158 - p.y, 0, 26);
                    if (abs(p.x) < open) p.x = open * Math.sign(p.x);
                }
            }
        }
        const phase = random() * TAU;
        const tone = random();
        const total = guide[0].distanceTo(guide[2]) + guide[2].distanceTo(guide[5]);
        const turns = (TAU * total) / (pitch * (0.8 + 0.4 * random()));
        const siblings = round(style.family * (0.6 + 0.8 * random()));
        for (let h = 0; h < siblings; h++) {
            const own = start.clone();
            own.x += 13 * jitter();
            own.y += 13 * jitter();
            own.z += 13 * jitter();
            lift(own, 0.2);
            const depth = inside(own);
            if (depth < 1.5 + 4 * random()) continue;
            shift.subVectors(own, guide[0]);
            const stray = random() < 0.05 ? 1 : 0;
            const cut = style.hang ? 1 : 0.82 + 0.18 * random();
            const path = guide.map((q, j) => {
                const t = j / (POINTS - 1);
                const v = q.clone().lerp(guide[max(0, j - 1)], (1 - cut) * t);
                v.addScaledVector(shift, 1 - style.clump * smoothstep(t, 0, 0.8));
                if (stray) v.addScaledVector(out, 5 * t * random());
                return v;
            });
            const normal = path[2].clone().sub(origin).normalize();
            strand(path, normal, {
                curl: curl * (0.7 + 0.5 * random()) * (0.5 + 0.5 * smoothstep(depth, 0, 30)),
                turns,
                phase: phase + 0.9 * jitter(),
                layer: clamp(layer + 0.16 * jitter() + 0.3 * stray, 0, 1),
                tone: 0.55 * tone,
                free: style.hang ? 1 : 0,
            });
        }
        yield;
    }
    const round = Math.round;

    // Even coverage of the scalp on a golden-angle spiral.
    const share = !gather ? 1 : gather.coils ? 0.42 : 0.7;
    const spiral = 1500;
    const seeds = [];
    for (let i = 0; i < spiral; i++) {
        const y = 1 - (2 * (i + 0.5)) / spiral;
        dir.set(sqrt(1 - y * y) * sin(i * 2.399963), y, sqrt(1 - y * y) * cos(i * 2.399963));
        const p = dir.clone().multiplyScalar(skull(dir)).add(origin);
        const depth = inside(p);
        if (depth < 2) continue;
        seeds.push(p);
        // The eye goes to the forehead and the part. Plant them more densely.
        if (depth < 24 && p.z > 20) seeds.push(p, p);
        if (style.part !== undefined && abs(p.x - style.part) < 13 && p.y > 170) seeds.push(p, p);
    }
    for (let i = seeds.length - 1; i > 0; i--) {
        const j = floor(random() * (i + 1));
        [seeds[i], seeds[j]] = [seeds[j], seeds[i]];
    }
    for (let i = 0; used < room * share && i < 4 * seeds.length; i++)
        yield* lock(seeds[i % seeds.length], i);

    if (gather) yield* tie();

    function* tie() {
        const { radius, coils } = gather;
        const budget = room - used;
        const falls = 26 * style.loose;
        const locks = Math.ceil((budget - falls) / style.family);
        for (let j = 0; j < locks; j++) {
            yield;
            const y = 1 - (2 * (j + 0.5)) / locks;
            const a = j * 2.399963;
            const n = new Vector3(sqrt(1 - y * y) * sin(a), y, sqrt(1 - y * y) * cos(a));
            const phase = random() * TAU;
            const tone = 0.7 * random();
            const guide = [];
            if (coils) {
                // Ringlets spring from the tie and roll over under gravity.
                const reach = radius * (0.62 + 0.52 * sqrt(random()));
                const drop = (12 + 34 * random()) * (1.1 - n.y);
                for (let k = 0; k < POINTS; k++) {
                    const t = k / (POINTS - 1);
                    const v = n.clone().multiplyScalar(reach * (0.42 + 0.58 * sin(1.35 * t)));
                    v.x *= 1.12;
                    v.y = v.y * 0.86 - drop * t * t;
                    guide.push(v.add(knot));
                }
            } else {
                // A loose knot is a handful of thick turns laid over each other.
                const tilt = 0.9 * jitter();
                const sweep = 2 + 1.7 * random();
                const from = random() * TAU;
                const size = radius * (0.76 + 0.3 * random());
                for (let k = 0; k < POINTS; k++) {
                    const t = k / (POINTS - 1);
                    const b = from + sweep * t;
                    const h = clamp(tilt + 0.34 * sin(b * 1.5 + phase), -0.95, 0.95);
                    const r = size * sqrt(1 - h * h);
                    // Wind around the axis that points out of the crown.
                    const v = new Vector3(r * cos(b), size * h * 0.82, r * sin(b));
                    v.applyAxisAngle(xAxis, -0.72);
                    guide.push(v.add(knot));
                }
            }
            for (let h = 0; h < style.family; h++) {
                const spread = coils ? 3.4 : 6.5;
                shift.set(jitter(), jitter(), jitter()).multiplyScalar(spread);
                const path = guide.map((q, k) =>
                    q.clone().addScaledVector(shift, coils ? 1 : 1 - 0.3 * sin((PI * k) / 5))
                );
                const middle = path[3].clone().sub(knot);
                const layer = smoothstep(middle.length() / radius, 0.55, 1.05);
                strand(path, middle.normalize(), {
                    curl: coils ? 5.2 + 1.6 * jitter() : 1.2,
                    turns: coils ? 17 + 7 * tone + 1.6 * jitter() : 5,
                    phase: phase + (coils ? 0.9 : 2) * jitter(),
                    layer,
                    tone,
                    free: coils ? 0.35 : 0,
                });
            }
        }
        // Loose pieces in front of the ears.
        for (let j = 0; j < style.loose; j++) {
            yield;
            const side = j % 2 ? 1 : -1;
            const back = 11 * (j >> 1);
            const start = lift(new Vector3(side * 74, 166 + 4 * jitter(), 34 - back), 1);
            const length = (coils ? 84 : 124) + 26 * jitter();
            const phase = random() * TAU;
            const guide = [];
            for (let k = 0; k < POINTS; k++) {
                const t = k / (POINTS - 1);
                const v = start.clone();
                const swell = sin(min(1, 1.5 * t) * PI * 0.5);
                v.x += side * (19 * swell - (coils ? 3 : 9) * t * t);
                v.y += 5 * sin(PI * min(1, 2 * t)) - length * t;
                v.z += 7 * swell - 5 * t;
                guide.push(v);
            }
            for (let h = 0; h < 26; h++) {
                shift.set(jitter(), jitter(), jitter()).multiplyScalar(coils ? 1.9 : 3.4);
                strand(
                    guide.map((q, k) => q.clone().addScaledVector(shift, 1 - 0.1 * k)),
                    new Vector3(side * 0.8, 0.1, 0.6),
                    {
                        width: 0.2,
                        curl: coils ? 5.4 : 5,
                        turns: coils ? 25 : 8.5,
                        phase: phase + 0.55 * jitter(),
                        layer: 0.85,
                        tone: 0.6 * random(),
                        free: 1,
                    }
                );
            }
        }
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
    geometry.setAttribute('loose', new InstancedBufferAttribute(loose, 2));
    geometry.instanceCount = room;
    geometry.boundingSphere = new Sphere(new Vector3(0, 0.14, 0), 0.32);
    const material = strandMaterial(swing, n);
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
        const share = clamp(0.00024 / max(size, 1e-6), 0.1, 1);
        geometry.instanceCount = floor(room * share);
        material.uniforms.pixel.value = pixel;
        material.uniforms.thin.value = min(2.6, share ** -0.62);
    };
    yield;
    const under = yield* scalp();
    under.name = id + '_locks';
    under.add(mesh);
    return under;

    function* scalp() {
        const wide = 72,
            high = 40;
        const points = [],
            normals = [],
            comb = [],
            colours = [],
            cover = [],
            faces = [];
        const shade = root.clone().lerp(tip, 0.16);
        function vertex(p, normal, along, amount) {
            points.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
            normals.push(normal.x, normal.y, normal.z);
            comb.push(along.x, along.y, along.z);
            colours.push(shade.r, shade.g, shade.b);
            cover.push(amount);
        }
        const normal = new Vector3();
        for (let j = 0; j <= high; j++) {
            yield;
            for (let i = 0; i <= wide; i++) {
                direction(normal, (i / wide) * TAU - PI, (j / high) * PI * 0.82);
                const p = normal.clone().multiplyScalar(skull(normal)).add(origin);
                const depth = inside(p);
                p.addScaledVector(
                    normal,
                    0.3 + 0.16 * style.body(normal) * smoothstep(depth, 4, 40)
                );
                if (gather) flow.subVectors(knot, p).normalize();
                else {
                    style.flow(flow, p, p, 0.2, 0);
                    flow.addScaledVector(normal, -flow.dot(normal)).normalize();
                }
                vertex(p, normal, flow, smoothstep(depth, 5, 30));
                if (i && j) {
                    const a = j * (wide + 1) + i;
                    if (max(cover[a], cover[a - 1], cover[a - wide - 1], cover[a - wide - 2]) > 0)
                        faces.push(a - wide - 2, a - 1, a - wide - 1, a - wide - 1, a - 1, a);
                }
            }
        }
        if (gather) {
            const base = points.length / 3;
            const size = gather.radius * (gather.coils ? 0.52 : 0.74);
            for (let j = 0; j <= 14; j++)
                for (let i = 0; i <= 24; i++) {
                    direction(normal, (i / 24) * TAU, (j / 14) * PI);
                    const bump = 1 + 0.06 * sin(5 * normal.x + 7 * normal.y) * cos(6 * normal.z);
                    const p = normal.clone().multiplyScalar(size * bump);
                    p.y *= 0.88;
                    flow.set(normal.z, 0.2, -normal.x).normalize();
                    vertex(p.add(knot), normal, flow, 1);
                    if (i && j) {
                        const a = base + j * 25 + i;
                        faces.push(a - 26, a - 1, a - 25, a - 25, a - 1, a);
                    }
                }
        }
        const geometry = new BufferGeometry();
        for (const [key, values, size] of [
            ['position', points, 3],
            ['normal', normals, 3],
            ['comb', comb, 3],
            ['dye', colours, 3],
            ['cover', cover, 1],
        ])
            geometry.setAttribute(key, new BufferAttribute(new Float32Array(values), size));
        geometry.setIndex(faces);
        return new Mesh(geometry, scalpMaterial());
    }
}
const xAxis = new Vector3(1, 0, 0);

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
