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
import { developed } from './lab-likeness.js';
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
// burn: lowest hair in front of the ears. whorl: where the hair at the sides and back runs to or from.
const styles = {
    mira: {
        count: 5040,
        segments: 14,
        length: 78,
        crown: 16,
        body: 13,
        burn: 108,
        nape: 44,
        whorl: [0, 236, -96],
        curl: [0.9, 40],
    },
    theo: {
        count: 4830,
        segments: 10,
        length: 52,
        crown: 8,
        body: 11,
        burn: 84,
        nape: 30,
        whorl: [6, 222, -92],
        curl: [0.7, 40],
    },
    ava: {
        count: 5460,
        segments: 24,
        length: 44,
        crown: 52,
        body: 16,
        burn: 108,
        nape: 44,
        whorl: [0, 262, -80],
        curl: [2.6, 15],
    },
    max: {
        count: 4830,
        segments: 12,
        length: 66,
        crown: 10,
        body: 12,
        burn: 98,
        nape: 28,
        whorl: [-8, 222, -92],
        curl: [0.5, 60],
    },
    nina: {
        count: 5460,
        segments: 16,
        length: 96,
        crown: 8,
        body: 14,
        nape: -30,
        whorl: [14, 330, -10],
        curl: [1.1, 46],
        hang: 1,
    },
    jules: {
        count: 5250,
        segments: 16,
        length: 46,
        crown: 26,
        body: 20,
        burn: 84,
        nape: 30,
        whorl: [0, 222, -92],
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

// Radius of the head in every direction. Read it off
// the exported head, over a smooth cranium that closes any gaps.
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
    // Splat each triangle at a few points. This is cheaper than
    // a ray cast and errs outwards, which keeps roots clear of the skin.
    const a = new Vector3();
    for (let k = 0; k < index.count; k += 3) {
        if (k % 1536 === 0) yield;
        const u = 3 * index.getX(k),
            v = 3 * index.getX(k + 1),
            w = 3 * index.getX(k + 2);
        // Skip the ears and the underside of the skull.
        if (points[u + 1] < (points[u + 2] < 4 ? -40 : -70) || abs(points[u]) > 78) continue;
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
    // 1 on the photograph, 0 above its top edge, where it is mirrored.
    float pictured(vec3 p) {
        return smoothstep(-.01,.03,frame[1]+p.x*1000.*frame[3]+(122.-p.y*1000.)/frame[4]*frame[2]);
    }
    // One colour for the back, so that the light and the dark side of the
    // portrait meet there without patches.
    uniform vec4 plain;
    vec3 plainDye(sampler2D map) {
        vec3 c = .5*(textureLod(map,portraitUV(vec3(plain.xy,0.)),5.).rgb
            +textureLod(map,portraitUV(vec3(plain.zw,0.)),5.).rgb);
        // The key light of the portrait never reached the back.
        return c*mix(1.,.6,smoothstep(.02,.2,c.g));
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
            uniform vec3 sight;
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
                // The photograph has its own loose hairs.
                ink.a *= 1.-sight.x*smoothstep(-.03,.0,facing.z*.1)*pictured(rest);
                eye.xyz += width*position.x*drawn;
                vec3 source = mix(vec3(dye.xy*.001,0.)+(rest-p2)*.35,rest,max(0.,dye.z));
                vec3 pigment = textureLod(map,portraitUV(source),1.6).rgb;
                if (dye.z<0.) pigment = mix(pigment,plainDye(map),-dye.z);
                pigment *= loose.z;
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
        transparent: true,
        side: DoubleSide,
        vertexShader:
            lighting +
            portraitUV +
            `
            uniform sampler2D map;
            uniform vec3 whorl;
            attribute vec4 cover;
            varying vec4 rear;
            varying vec3 light, shine, spot;
            varying vec4 place;
            void main() {
                spot = position*1000.;
                vec4 eye = modelViewMatrix*vec4(position,1.);
                vec3 N = normalize(normalMatrix*normal);
                if (dot(N,eye.xyz)>0.) N = -N;
                vec3 along = spot-whorl;
                vec3 T = normalize(normalMatrix*normalize(along-dot(along,normal)*normal));
                light = hairLight(eye.xyz,T,N);
                shine = strandGlint(eye.xyz,T,N,vec3(.2,.13,.09),0.)*cover.y;
                place = vec4(portraitUV(vec3(cover.zw*.001,0.)),cover.x,min(1.,cover.y));
                rear = vec4(plainDye(map),max(0.,cover.y-1.));
                gl_Position = projectionMatrix*eye;
            }`,
        fragmentShader: `
            uniform sampler2D map, grain;
            uniform vec3 whorl;
            uniform vec2 lock;
            uniform vec3 sight;
            varying vec3 light, shine, spot;
            varying vec4 place, rear;
            ${developed}
            // Fine, middling and broad locks that run away from the whorl.
            vec3 locks(float texel) {
                vec3 q = spot-whorl;
                vec3 pole = normalize(whorl-vec3(0.,135.,-6.));
                vec3 e1 = normalize(cross(pole,vec3(1.,0.,0.)));
                float along = length(q);
                float turn = atan(dot(q,e1),dot(q,cross(pole,e1)))/6.28319;
                turn += .0025*lock.y*(sin(along*.11+turn*25.)+.6*sin(along*.23-turn*44.));
                float lod = log2(max(1.,texel/.9));
                return vec3(textureLod(grain,vec2(turn*10.,along/(64.*lock.x)),lod).a,
                    textureLod(grain,vec2(turn*3.,.37+along/(90.*lock.x)),max(0.,lod-1.7)).a,
                    textureLod(grain,vec2(turn,.71+along/(120.*lock.x)),0.).a)-.5;
            }
            void main() {
                float texel = length(fwidth(spot))*.7;
                vec3 streak = locks(texel);
                // Over the forehead and temples, stop short of the hairline. The
                // skin there already shows the roots and the finest hairs.
                float brow = smoothstep(82.,66.,abs(spot.x))*smoothstep(196.,176.,spot.y)
                    *smoothstep(96.,112.,spot.y)*(1.-place.w);
                // Elsewhere the edge breaks up into single locks.
                float ragged = (1.-brow)*(.55*streak.x+.45*streak.y);
                float alpha = smoothstep(-.17,.17,place.z-mix(.5,.84,brow)-ragged);
                if (alpha < .03) discard;
                // The photograph covers this side completely.
                if (sight.x>.96 && place.w<.4) discard;
                vec3 seen = textureLod(map,place.xy,1.5).rgb;
                if (place.w>0.) {
                    vec3 mean = mix(textureLod(map,place.xy,5.).rgb,rear.rgb,rear.a);
                    float tone = 1.+1.1*streak.x+.8*streak.y+.75*streak.z;
                    seen = mix(seen,mean*max(.25,tone),place.w);
                }
                vec3 lit = seen*.78*light+shine*(.45+2.4*seen)*(.7+1.6*streak.x+streak.y);
                // Seen from the front, carry the photograph on above its edge.
                float front = sight.x*(1.-place.w);
                if (front>0.) lit = mix(lit,developed(texture2D(map,place.xy).rgb),front);
                gl_FragColor = vec4(lit,alpha);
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
    // The hairline at the back runs from behind the ear down to the nape.
    function behind({ y, z }) {
        const edge = style.hang ? style.nape : lerp(style.nape, 68, smoothstep(z, -84, -24));
        return clamp((y - edge) / 24 + 0.15, 0, 1) * clear(y, z);
    }
    // Short and gathered hair stays off the ears.
    function clear(y, z) {
        if (style.hang || y > 126) return 1;
        const over = smoothstep(y, 112, 126);
        return max(over, 1 - smoothstep(z, -17, -9) * (1 - smoothstep(z, 17, 24)));
    }
    // Hair in front of the ears narrows to a sideburn. Anything well clear of
    // the head is a loose lock and keeps its full width.
    function ahead({ x, y, z }) {
        // Leave out the wisps that only float beside the neck.
        if (id === 'ava' && y < 78) return 0;
        const c = guide.cover(x, y);
        if (y > 182 || abs(x) < 58 || abs(x) > 90) return c;
        if (style.hang) {
            const limit = 46 + 78 * smoothstep(y, 142, 174);
            return c < 0.3 ? c : c * clamp((limit + 7 - z) / 14, 0, 1);
        }
        // The picture sees the temples edge-on. Draw the hairline there: down
        // from the forehead, then a sideburn in front of the ear.
        const line = 33 + 36 * smoothstep(y, 122, 172) + 60 * smoothstep(y, 170, 182);
        const temple =
            clamp((line + 7 - z) / 14, 0, 1) * smoothstep(y, style.burn - 8, style.burn + 14);
        return lerp(c, temple, smoothstep(abs(x), 58, 68)) * clear(y, z);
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
    // Turn its picture back on itself there, inside the hair of that row. The
    // result says how far round the head the borrowing has gone, in radians.
    const source = [0, 0];
    function paint(x, y, side, way) {
        const [mid, half] = hull(y);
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
        const past = borrow(row, way, inner, outer, around);
        // Never paint hair with a gap in it, where the picture shows skin.
        if (past > 0 && guide.cover(source[0], source[1]) < 0.75)
            borrow((source[1] = 178), way, ...band(178, way), around);
        return past;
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
        return around - from;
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

    const wander = 0.24 + 0.13 * style.curl[0];

    // One continuous surface around the head carries the shell and the combing.
    // Columns follow the turn from the back over one ear to the other. Rows run
    // up to the crown.
    const wide = 96;
    const low = min(style.nape - 6, style.hang ? guide.bottom : 20);
    const tall = Math.ceil((hull.high - low) / 4.5);
    const count = (wide + 1) * (tall + 1);
    const inner = new Float32Array(3 * count),
        outer = new Float32Array(3 * count),
        normals = new Float32Array(3 * count),
        cover = new Float32Array(count),
        // Direction of the hair in columns and rows per millimetre.
        flow = new Float32Array(2 * count),
        // Place on the portrait and how far that place is borrowed.
        origin = new Float32Array(3 * count);
    const point = new Vector3(),
        across = new Vector3(),
        upward = new Vector3(),
        normal = new Vector3(),
        fall = new Vector3(),
        photo = new Vector3();
    // Lines at the sides and back spread from the whorl or run into the knot.
    // Long hair falls from the parting instead.
    const whorl = new Vector3(...style.whorl);
    for (let j = 0, k = 0; j <= tall; j++) {
        yield;
        // Finer rows towards the crown, where the surface turns over.
        const t = j / tall;
        const y = lerp(low, hull.high - 0.6, t + 0.12 * sin(PI * t) * t);
        const [mid, half] = hull(y);
        for (let i = 0; i <= wide; i++, k++) {
            const turn = (i / wide) * TAU - PI;
            const side = cos(turn) >= 0 ? 1 : -1;
            const x = mid + half * sin(turn) * 0.985;
            lay(point, x, y, side, 0).toArray(inner, 3 * k);
            lay(point, x, y, side, 1).toArray(outer, 3 * k);
            point.fromArray(inner, 3 * k).lerp(across.fromArray(outer, 3 * k), 0.45);
            cover[k] = side > 0 ? ahead(point) : behind(point);
            // Leave no speck of hair alone on the cheek.
            if (i > 2 && y < 130 && side > 0 && cover[k] < 0.5 && cover[k - 3] < 0.5)
                cover[k - 1] = cover[k - 2] = 0;
            const turned = paint(point.x, y, side, 2 * i < wide ? -1 : 1);
            origin.set([...source, turned], 3 * k);
        }
    }
    yield;
    for (let j = 0, k = 0; j <= tall; j++) {
        if (j % 8 === 0) yield;
        for (let i = 0; i <= wide; i++, k++) {
            const a = 3 * (i ? k - 1 : k + wide - 1),
                b = 3 * (i < wide ? k + 1 : k - wide + 1),
                c = 3 * (j ? k - wide - 1 : k),
                d = 3 * (j < tall ? k + wide + 1 : k);
            across.fromArray(outer, b).sub(point.fromArray(outer, a)).multiplyScalar(0.5);
            upward.fromArray(outer, d).sub(point.fromArray(outer, c));
            if (j && j < tall) upward.multiplyScalar(0.5);
            normal.crossVectors(across, upward).normalize();
            normal.toArray(normals, 3 * k);
            point.fromArray(outer, 3 * k);
            fall.subVectors(point, whorl);
            fall.addScaledVector(normal, -fall.dot(normal)).normalize();
            const trust = 1 - smoothstep(origin[3 * k + 2], -0.15, 0.3);
            if (normal.z > 0 && trust > 0) {
                const angle = guide.angle(point.x, point.y);
                photo.set(cos(angle), sin(angle), 0);
                photo.addScaledVector(normal, -photo.dot(normal)).normalize();
                if (photo.dot(fall) < 0) photo.negate();
                fall.lerp(photo, trust);
            }
            // Locks wander instead of radiating like spokes.
            const { x, y, z } = point;
            const bend =
                wander * (1 - trust) * sin(0.075 * (x + z) + 2 * sin(0.045 * y) + 0.05 * y);
            fall.addScaledVector(photo.crossVectors(normal, fall), bend).normalize();
            const uu = across.lengthSq() + 0.01,
                vv = upward.lengthSq() + 0.01,
                uv = across.dot(upward),
                fu = fall.dot(across),
                fv = fall.dot(upward);
            const det = max(0.05 * uu * vv, uu * vv - uv * uv);
            flow[2 * k] = clamp((fu * vv - fv * uv) / det, -0.8, 0.8);
            flow[2 * k + 1] = clamp((fv * uu - fu * uv) / det, -0.8, 0.8);
        }
    }

    // Read any of the tables between its columns and rows.
    function read(table, size, u, v, n) {
        const i = floor(u),
            j = min(tall - 1, floor(v));
        const s = u - i,
            t = v - j;
        const k = size * (j * (wide + 1) + i) + n,
            up = size * (wide + 1);
        return (
            (table[k] * (1 - s) + table[k + size] * s) * (1 - t) +
            (table[k + up] * (1 - s) + table[k + up + size] * s) * t
        );
    }
    const around = u => ((u % wide) + wide) % wide;
    const path = Array.from({ length: POINTS }, () => new Vector3());
    const line = new Float32Array(2 * 64);
    // Follow the combing from one follicle, forwards or backwards. Columns
    // keep counting past the seam at the back.
    function trace(u, v, way, length, at) {
        const pace = 5;
        let n = 0;
        for (; n * pace < length && n < 30; n++) {
            const w = around(u);
            const du = read(flow, 2, w, v, 0),
                dv = read(flow, 2, w, v, 1);
            u += way * pace * du;
            v += way * pace * dv;
            if (v < 0 || v > tall - 1.5 || read(cover, 1, around(u), v, 0) < 0.3) break;
            line[2 * (at + n * way)] = u;
            line[2 * (at + n * way) + 1] = v;
        }
        return n;
    }
    function strand(u, v) {
        const length = style.length * (0.45 + 0.65 * random());
        const layer = sqrt(random());
        const middle = 31;
        line[2 * middle] = u;
        line[2 * middle + 1] = v;
        const share = random();
        const down = trace(u, v, 1, length * share, middle + 1);
        const up = trace(u, v, -1, length * (1 - share), middle - 1);
        const total = up + down;
        if (total < 3) return;
        const spread = 0.8 + 1.2 * random();
        for (let k = 0; k < POINTS; k++) {
            const f = middle - up + (total * k) / (POINTS - 1);
            const i = min(middle + down - 1, floor(f)),
                t = f - i;
            const pu = around(lerp(line[2 * i], line[2 * i + 2], t)),
                pv = lerp(line[2 * i + 1], line[2 * i + 3], t);
            // The outer strands lift a little towards their tips.
            const lift = min(1, layer + (0.12 * spread * k) / POINTS);
            for (let n = 0; n < 3; n++)
                path[k].setComponent(
                    n,
                    lerp(read(inner, 3, pu, pv, n), read(outer, 3, pu, pv, n), lift)
                );
        }
        // Drop the odd strand that folds up on itself.
        if (path.some((p, k) => k && p.distanceToSquared(path[k - 1]) < 0.01)) return;
        const i = order[used++];
        path.forEach((p, k) => rails[k].set([p.x * 0.001, p.y * 0.001, p.z * 0.001], 3 * i));
        const f = floor(middle - up + 0.4 * total);
        const mu = around(line[2 * f]),
            mv = line[2 * f + 1];
        for (let n = 0; n < 3; n++) facing[3 * i + n] = read(normals, 3, mu, mv, n);
        const { x: mx, y: my, z: mz } = path[2];
        const [curl, pitch] = style.curl;
        fibre.set(
            [
                0.0003 * (0.7 + 0.6 * random()),
                0.001 * curl * (0.6 + 0.8 * random()),
                ((TAU * 5 * total) / pitch) * (0.85 + 0.3 * random()),
                random() * TAU,
            ],
            4 * i
        );
        const lock = floor(mx / 4 + 2 * sin(my * 0.05)) * 12.99 + floor(mz / 5) * 3.7;
        // Neighbours in a lock share a place on the portrait, so that borrowed
        // hair keeps the light and dark locks of the photograph.
        const cell = 3 * (Math.round(mv) * (wide + 1) + Math.round(mu));
        const turned = origin[cell + 2] > 0;
        const wider = 4 + 7 * smoothstep(-mz, 10, 60);
        const jitter = turned ? wider * (sin(lock * 43.7) + random() - 0.5) : 0;
        const drop = turned ? wider * (sin(lock * 17.3) + random() - 0.5) : 0;
        const sx = turned ? origin[cell] : mx;
        dye.set(
            [
                sx + jitter * (sx > 0 ? -0.6 : 0.6),
                (turned ? origin[cell + 1] : my) + drop,
                turned ? -smoothstep(origin[cell + 2], 0.4, 1.2) : 1,
                layer,
            ],
            4 * i
        );
        const hanging = style.hang ? smoothstep(150 - my, 0, 90) : smoothstep(118 - my, 0, 60);
        const shade = turned ? 0.7 + 0.65 * random() : 0.82 + 0.36 * random();
        loose.set([hanging, channel, shade], 3 * i);
    }
    for (let tries = 0; used < room && tries < 12 * room; tries++) {
        if (tries % 96 === 0) yield;
        const u = random() * wide * 0.9999,
            v = random() * (tall - 1.5);
        if (read(cover, 1, u, v, 0) > 0.25 + 0.55 * random()) strand(u, v);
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
    const [a, b] = [-1, 1].map(way => {
        const [near, far] = band(172, way);
        return [0.001 * (hull(172)[0] + way * lerp(near, far, 0.5)), 0.172];
    });
    const atlas = {
        plain: { value: [...a, ...b] },
        map: { value: face.material.map },
        frame: { value: portraitFrame(id) },
        sight: face.material.sight,
    };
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
        // From the front only the hair above the photograph still shows.
        geometry.instanceCount = floor(room * share * (1 - 0.6 * face.material.sight.value.x));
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
        const position = new Float32Array(3 * count),
            place = new Float32Array(4 * count),
            faces = [];
        for (let j = 0, k = 0; j <= tall; j++) {
            if (j % 8 === 0) yield;
            for (let i = 0; i <= wide; i++, k++) {
                for (let n = 3 * k; n < 3 * k + 3; n++)
                    position[n] = 0.001 * lerp(inner[n], outer[n], 0.45);
                place.set(
                    [
                        cover[k],
                        smoothstep(origin[3 * k + 2], -0.12, 0.22) +
                            smoothstep(origin[3 * k + 2], 0.4, 1.2),
                        origin[3 * k],
                        origin[3 * k + 1],
                    ],
                    4 * k
                );
                if (i && j) {
                    const a = k,
                        b = k - wide - 1;
                    faces.push(b - 1, b, a - 1, a - 1, b, a);
                }
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(position, 3));
        geometry.setAttribute('normal', new BufferAttribute(normals, 3));
        geometry.setAttribute('cover', new BufferAttribute(place, 4));
        geometry.setIndex(faces);
        const material = shellMaterial();
        Object.assign(material.uniforms, atlas, {
            grain: { value: face.material.dermis },
            whorl: { value: whorl },
            // Length of a streak in mm and how much it winds.
            lock: { value: [style.curl[0] > 2 ? 9 : 46, style.curl[0]] },
        });
        const mesh = new Mesh(geometry, material);
        mesh.renderOrder = 0.5;
        return mesh;
    }
}

// From millimetres on the head to the coordinates of the portrait.
export function portraitFrame(id) {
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
