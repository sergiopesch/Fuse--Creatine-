import { fitRoots } from './lab-roots.js';
import { Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import { groom } from './lab-groom.js';
import { angleDelta } from './lab-blocking.js';

// A ribbon has two rails with constant, different blue coordinates. The
// scalp, bun and bob have at least three. Trace those rails in either
// index order so meshopt can reorder the triangles freely. Subdivide the
// guides only once at load time, retaining one indexed draw per hairstyle.
function refineLocks(geometry) {
    const { color, position, uv, normal } = geometry.attributes;
    const index = geometry.index;
    const neighbours = Array.from({ length: position.count }, () => new Set());
    for (let i = 0; i < index.count; i += 3) {
        for (let j = 0; j < 3; j++) {
            const a = index.getX(i + j);
            const b = index.getX(i + ((j + 1) % 3));
            neighbours[a].add(b);
            neighbours[b].add(a);
        }
    }
    const seen = new Set();
    const strips = [];
    let extra = 0;
    for (let start = 0; start < position.count; start++) {
        if (seen.has(start)) continue;
        const group = new Set([start]);
        for (const i of group) {
            seen.add(i);
            for (const j of neighbours[i]) group.add(j);
        }
        if (group.size < 12 || group.size > 32 || group.size % 2) continue;
        const corners = [...group].filter(i => neighbours[i].size === 2);
        if (corners.length !== 2) continue;
        function rail(first) {
            const row = [first];
            for (const i of row) {
                for (const j of neighbours[i]) {
                    if (color.getZ(i) === color.getZ(j) && !row.includes(j)) row.push(j);
                }
            }
            return row;
        }
        const a = rail(corners[0]);
        const b = rail(corners[1]).reverse();
        if (a.length !== b.length || a.length * 2 !== group.size || a[0] === b[0]) continue;
        if (!a.every((v, i) => neighbours[v].has(b[i]))) continue;
        const steps = a.length >= 10 ? 3 : 2;
        strips.push({ a, b, steps });
        extra += 2 * (steps - 1) * (a.length - 1);
    }

    const count = position.count + extra;
    const ribbon = new Float32BufferAttribute(new Float32Array(count * 2), 2);
    const attributes = [position, normal, uv, color].map(source => {
        const array = new Float32Array(count * source.itemSize);
        for (let i = 0; i < source.count; ++i)
            for (let k = 0; k < source.itemSize; k++)
                array[i * source.itemSize + k] = source.getComponent(i, k);
        return new Float32BufferAttribute(array, source.itemSize);
    });

    // Cubic interpolation on both edges preserves the ribbon twist.
    // Keep the colour and UV linear so an embedded root cannot overshoot.
    let next = position.count;
    function between(rail, i, t) {
        const id = next++;
        for (const dst of attributes) {
            const size = dst.itemSize;
            const data = dst.array;
            for (let d = 0; d < size; d++) {
                const p = data[rail[Math.max(0, i - 1)] * size + d];
                const a = data[rail[i] * size + d];
                const b = data[rail[i + 1] * size + d];
                const q = data[rail[Math.min(i + 2, rail.length - 1)] * size + d];
                const bend = (1 - t) * (2 * a - p - b) + t * (2 * b - a - q);
                data[id * size + d] =
                    a + (b - a) * t + (dst === attributes[0] ? 0.5 * t * (1 - t) * bend : 0);
            }
        }
        return id;
    }
    const guides = [];
    const triangles = [];
    for (const { a, b, steps } of strips) {
        let left = a[0],
            right = b[0];
        const rows = [[left, right]];
        guides.push(rows);
        ribbon.setXY(left, -1, 1);
        ribbon.setXY(right, 1, 1);
        for (let i = 0; i < a.length - 1; i++) {
            for (let k = 1; k <= steps; k++) {
                const l = k === steps ? a[i + 1] : between(a, i, k / steps);
                const r = k === steps ? b[i + 1] : between(b, i, k / steps);
                ribbon.setXY(l, -1, 1);
                ribbon.setXY(r, 1, 1);
                rows.push([l, r]);
                triangles.push(left, right, r, r, l, left);
                left = l;
                right = r;
            }
        }
    }
    for (let i = 0; i < index.count; i += 3) {
        const v = index.getX(i);
        if (!ribbon.getY(v)) triangles.push(v, index.getX(i + 1), index.getX(i + 2));
    }
    ['position', 'normal', 'uv', 'color'].forEach((key, i) =>
        geometry.setAttribute(key, attributes[i])
    );
    geometry.setAttribute('ribbon', ribbon);
    geometry.setIndex(triangles);
    return guides;
}

// Give every curve its own slice of the pigment swatch. Measure in
// head space so a short curl and a long lock have the same fibre scale.
function fitSwatch(node, guides) {
    const { geometry, material } = node;
    const { position, ribbon } = geometry.attributes;
    const mm = /_(head|locks)$/.test(node.parent.name) ? 1000 * node.scale.x : 1000;
    const swatch = new Float32BufferAttribute(new Float32Array(position.count * 2), 2);
    const previous = new Vector3(),
        centre = new Vector3(),
        right = new Vector3();
    // Carry the cap, the guide curves and their roots over the base
    // of the skull as a unit. Fit to the neck in the neutral head frame.
    const [fall, depth, sweep] = {
        mira: [9, 10, 0.7],
        ava: [13, 11, -0.31],
        nina: [1, 3, 0.14],
        jules: [4, 12, 0.36],
        max: [16, 11, -0.45],
        theo: [15, 11, 0.57],
    }[material.name.split(' ')[0]];
    const origin = mm === 1000 ? new Vector3() : node.position.clone().multiplyScalar(1000);
    const { smoothstep } = MathUtils;
    for (let i = 0; i < position.count; i++) {
        const p = centre.fromBufferAttribute(position, i).multiplyScalar(mm).add(origin);
        const rear =
            (1 - smoothstep(p.z, -39, -2)) *
            (1 - smoothstep(p.y, 46, 115)) *
            (1 - smoothstep(Math.abs(p.x), 49, 77));
        if (!rear) continue;
        const wave = Math.sin(0.142 * p.x + sweep) + 0.54 * Math.sin(0.32 * p.x - 0.042 * p.y);
        const edge = smoothstep(Math.abs(p.x), 21, 46);
        const spread = 0.174 * p.x + 2 * sweep + wave;
        position.setXYZ(
            i,
            position.getX(i) + (spread * rear) / mm,
            position.getY(i) - ((fall + 2.24 * wave + 8 * edge) * rear) / mm,
            position.getZ(i) - ((depth + 1.45 * wave + 4.5 * edge) * rear) / mm
        );
    }
    // Stagger the ends of Nina's layers. The interior mass turns up
    // before the outer locks, so it doesn't leave a straight cut line.
    if (material.name === 'nina hair') {
        const offset = mm === 1000 ? new Vector3() : node.position.clone().multiplyScalar(1000);
        for (let i = 0; i < position.count; i++) {
            if (ribbon.getY(i)) continue;
            const p = centre.fromBufferAttribute(position, i).multiplyScalar(mm).add(offset);
            const tip = 1 - MathUtils.smoothstep(p.y, -4, 63);
            position.setY(i, position.getY(i) + (tip * (13 + 4 * Math.sin(0.067 * p.z))) / mm);
        }
        // Move a whole end together. Extend the inner rail farther
        // on alternating locks, retaining the order of adjacent rows.
        guides.forEach((rows, k) => {
            const sweep = 7 * Math.sin(5.1 * k);
            for (const [a, b] of rows) {
                centre.fromBufferAttribute(position, a).multiplyScalar(mm).add(offset);
                right.fromBufferAttribute(position, b).multiplyScalar(mm).add(offset);
                const tip = 1 - MathUtils.smoothstep((centre.y + right.y) / 2, -4, 73);
                if (!tip) continue;
                for (const i of [a, b]) {
                    const slant = (i === a ? 1 : -1) * 2.1 * Math.cos(k);
                    position.setY(i, position.getY(i) + (tip * (sweep + slant)) / mm);
                    position.setX(
                        i,
                        position.getX(i) + (tip * (0.43 * sweep - 0.03 * centre.x)) / mm
                    );
                }
            }
        });
    }
    guides.forEach((rows, i) => {
        const start = 0.16 + 0.68 * ((0.618034 * i) % 1);
        let length = (i * 0.41421) % 1;
        for (const [a, b] of rows) {
            centre.fromBufferAttribute(position, a);
            right.fromBufferAttribute(position, b);
            const span = Math.min(0.158, (centre.distanceTo(right) * mm) / 164);
            centre.lerp(right, 0.5);
            if (a !== rows[0][0]) length += (centre.distanceTo(previous) * mm) / 94;
            swatch.setXY(a, start - span, length);
            swatch.setXY(b, start + span, length);
            previous.copy(centre);
        }
    });
    geometry.setAttribute('swatch', swatch);
}

// Palette.b runs across the lock, so the edge with the same blue value
// at both ends runs from root to tip. Smooth the direction over adjacent
// triangles once, after decoding. A derivative per fragment would create
// a separate highlight on every facet of the winding and the crown.
function combDirection(geometry) {
    const { color, position, uv } = geometry.attributes;
    const index = geometry.index;
    const axes = new Float32Array(position.count * 3);
    for (let k = 0; k < index.count; k += 3) {
        const a = index.getX(k);
        const b = index.getX(k + 1);
        const c = index.getX(k + 2);
        const i = color.getZ(b) === color.getZ(c) ? b : a;
        const j = color.getZ(a) === color.getZ(b) ? b : c;
        if (i === j || color.getZ(i) !== color.getZ(j)) continue;
        const x = position.getX(i) - position.getX(j);
        const y = position.getY(i) - position.getY(j);
        const z = position.getZ(i) - position.getZ(j);
        // The portrait swatches run lengthwise in both exports. Resolve
        // the sign before averaging so mirrored locks never cancel out.
        const scale = (uv.getY(i) < uv.getY(j) ? 1 : -1) / (Math.sqrt(x * x + y * y + z * z) || 1);
        for (let q = k; q < k + 3; q++) {
            const n = 3 * index.getX(q);
            axes[n] += x * scale;
            axes[n + 1] += y * scale;
            axes[n + 2] += z * scale;
        }
    }
    geometry.setAttribute('comb', new Float32BufferAttribute(axes, 3));
}

// Nina's bob bends with the textured locks. The free tendrils on
// Mira and Ava use the same spring in the fibre material.
// Give each corner a rest-space lever arm, so bending never writes back
// into the mesh or changes how many calls draw the crew.
const motion = new WeakMap();
function fitTips(node) {
    const { geometry, material } = node;
    const position = geometry.attributes.position;
    const packed = /_(locks|hair)$/.test(node.parent.name);
    const name = packed ? node.parent.name : node.name;
    const bob = name === 'nina_locks';
    const curls = name === 'mira_hair' || name === 'ava_hair';

    // On the two bearded heads this accessory contains only the
    // sideburn cores. Seat them beneath the new temple fibres.
    if (name === 'theo_hair' || name === 'jules_hair') {
        const scale = packed ? node.scale.x : 1;
        for (let i = 0; i < position.count; i++) {
            const x = position.getX(i);
            const side = Math.sign(x * scale + node.position.x);
            position.setX(i, x - (side * 0.007) / scale);
        }
    }
    if (curls) {
        // Keep the studs. Replace the exported four-sided wires with
        // tapered strands that follow the same spring as the cut.
        const scale = packed ? node.scale.x : 1;
        const triangles = geometry.index;
        const studs = [];
        for (let i = 0; i < triangles.count; i += 3) {
            const a = triangles.getX(i);
            if (position.getZ(a) * scale + node.position.z < 0.035)
                studs.push(a, triangles.getX(i + 1), triangles.getX(i + 2));
        }
        geometry.setIndex(studs);
    }
    if (!bob) return;
    if (motion.has(material)) return;
    const swings = new Float32Array(4);
    motion.set(material, swings);
    const prepare = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + '-flex';
    material.onBeforeCompile = (shader, renderer) => {
        prepare.call(material, shader, renderer);
        shader.uniforms.hairSwing = { value: swings };
        shader.vertexShader =
            'attribute vec3 flex; uniform vec4 hairSwing;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vec2 bend = hairSwing.xy;
                transformed += cross(vec3(bend.y,bend.x,0.), flex.xyz);`
            );
    };
}

// The bob is anchored at the temples. Weight each final vertex by
// its own height after subdivision. Interpolating two bend weights
// across that boundary lets the inserted midpoints drift off the scalp.
export function bindHairBend(node) {
    const { geometry, material } = node;
    if (material.name !== 'nina hair') return;
    const { position } = geometry.attributes;
    const packed = node.parent.name.endsWith('_locks');
    const flex = new Float32Array(position.count * 3);
    const scale = packed ? node.scale.x : 1;
    const anchor = 0.144;
    for (let i = 0; i < position.count; i++) {
        // Coordinates relative to the head pivot.
        const x = position.getX(i) * scale + node.position.x;
        const y = position.getY(i) * scale + node.position.y;
        const z = position.getZ(i) * scale + node.position.z;
        const weight = MathUtils.smoothstep(anchor - y, 0, 0.18) / scale;
        flex[i * 3] = x * weight;
        flex[i * 3 + 1] = (y - anchor) * weight;
        flex[i * 3 + 2] = (z + 0.014) * weight;
    }
    geometry.setAttribute('flex', new Float32BufferAttribute(flex, 3));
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
    const part = head.getObjectByName(id + '_locks');
    const swings = motion.get(part?.material ?? part?.children[0]?.material);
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

export function lightHair(node) {
    const { material, geometry } = node;
    // The untextured shared material for the earrings and wisps also
    // carries "hair" in its name. Only the portrait locks have a flow map.
    if (!material.map) {
        if (material.name === 'Skin and hair') fitTips(node);
        return;
    }
    const guides = refineLocks(geometry);
    fitSwatch(node, guides);
    combDirection(geometry);
    material.roughness = 0.83;
    material.customProgramCacheKey = () => 'fuse-hair';
    material.onBeforeCompile = shader => {
        fitRoots(shader, node);
        const flow = 'varying vec3 vComb; varying vec2 vRibbon, vSwatch;\n';
        shader.vertexShader =
            flow +
            'attribute vec3 comb; attribute vec2 ribbon, swatch;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
            vComb = normalMatrix * comb; vRibbon = ribbon; vSwatch = swatch;`
            );
        shader.fragmentShader =
            flow +
            shader.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    `// Preserve the warm spill correction on the forehead.
                float h = rootHeight();
                float band = rootBand(h);
                float stubble = smoothstep(.29,.97,1. - vColor.r/max(.1,vColor.g));
                // Carry the same tissue colour through sparse hair at
                // the hairline and nape. Sample broad patches on the
                // same portrait as the face, away from the glasses.
                vec3 skin = .5*(textureLod(map,vec2(.398,.517),5.8).rgb +
                                textureLod(map,vec2(.660,.517),5.8).rgb);
                // Compress the warm rim already photographed in some swatches.
                diffuseColor.rgb /= .92 + 2.14*diffuseColor.r;
                diffuseColor.rgb *= vec3(vColor.rg, .5 + .5*vColor.g);

                // Interpolate across each ribbon at full precision, even at
                // the narrow tips where the packed tint has only a few steps.
                float lock = mix((vColor.b - .477)*1.91, .5+.5*vRibbon.x,vRibbon.y);
                float silk = fwidth(lock);
                // Cylindrical undercoat with a separate crown projection.
                // A mirrored repeat preserves colour at the swatch borders.
                vec2 arc = vec2(atan(scalp.x,scalp.z+11.)*1.27324, -.011*scalp.y+.004*scalp.z);
                arc.x += .044*sin(.045*scalp.y+.018*scalp.z)+.002*scalp.y;
                float back = 1.-smoothstep(-54.,-16.,scalp.z);
                float nape = (1.-smoothstep(-32.,9.,scalp.z))*(1.-smoothstep(-55.,10.,scalp.y));
                float growth=scalp.x-.115*scalp.y+1.74*sin(.076*scalp.y+.049*scalp.x)
                    +.55*sin(.25*scalp.x+.092*scalp.y);
                // Cross the cylindrical seam with a continuous projection
                // flowing from the crown towards the nape.
                vec2 rearUV = vec2(.018*growth+.3,-.011*scalp.y+.002*scalp.x);
                vec2 crown = .011*scalp.xz;
                float pole = 1.-smoothstep(19.,51.,length(scalp.xz));
                vec2 fibreUV = mix(arc,vSwatch,vRibbon.y);
                vec2 tileUV = abs(mod(fibreUV,2.)-1.);
                vec2 crownUV = abs(mod(crown,2.)-1.);
                vec3 ink = texture2D(map,(vec2(1226.,1162.)+396.*tileUV)/1648.).rgb;
                vec3 rearInk = texture2D(map,(vec2(1226.,1162.)+396.*abs(mod(rearUV,2.)-1.))/1648.).rgb;
                ink=mix(ink,rearInk,back*(1.-vRibbon.y));
                vec3 top = texture2D(map,(vec2(1226.,1162.)+396.*crownUV)/1648.).rgb;
                ink = mix(ink,top,pole*(1.-vRibbon.y));
                ink /= .76+1.25*ink.r;
                float fibreLight = sqrt(max(0.,ink.g));
                float edgeCut = smoothstep(.0,.21,fibreLight);
                float falloff = smoothstep(7.,30.,h)*(1.-pole);
                diffuseColor.rgb = mix(diffuseColor.rgb,ink, .70+.17*falloff);
                // Vary strand phase along each lock so edge thinning and
                // reflected light break up at different points on the curl.
                float whorl = sin(14.*vMapUv.y+4.8*lock) + .52*sin(37.*vMapUv.y);
                float wisps = sin(33.*lock+2.8*vMapUv.y+whorl)+.43*sin(61.*lock-.75*whorl);
                float taper = abs(vRibbon.x) + (.18*wisps+.162-.134*edgeCut)*(1.-smoothstep(.035,.18,silk));
                // Feather the last row of the temple and the bob.
                float fringe = smoothstep(69.,91.,abs(scalp.x))*
                    (1.-smoothstep(-27.,22.,scalp.y))*smoothstep(-14.,25.,scalp.z);
                taper += fringe*(.086+.18*wisps);
                // Fray the underlying bob as well as its outer ribbons.
                float hem = scalp.y+107.+9.*sin(.086*scalp.z+.043*scalp.x);
                float tuft = sin(92.*fibreUV.x+.63*sin(28.*fibreUV.x));
                if (hem < -6.+6.*tuft-16.*vRibbon.y+6.*wisps) discard;
                float tips = (1.-smoothstep(-117.,-76.,scalp.y))*vRibbon.y;
                taper += tips*(.34+.28*wisps-.15*edgeCut);
                if(taper>1.) discard;
                // Fade fine fibres before they can flicker on a phone.
                // Feather the roots into the actual forehead below the cap.
                float sideRoots = smoothstep(40.,67.,abs(scalp.x))*smoothstep(9.,46.,scalp.z)
                    *smoothstep(7.,35.,scalp.y);
                stubble *= 1.-.79*sideRoots;
                float trailing = (sin(4.13*growth)+.61*sin(2.24*growth))*
                    (1.-smoothstep(.28,1.1,fwidth(growth)));
                stubble=mix(stubble,smoothstep(.49,1.09,stubble+.14*trailing),nape);
                if (stubble>.865+.063*wisps) discard;
                // Let sparse baby hairs reveal the skin between bundles.
                // Retain the side-swept locks outside the forehead.
                if (h < -1.+wisps && band>.31 && scalp.z<104. && vRibbon.y>.5) discard;
                float footprint = silk;
                float fibre = (1. - smoothstep(.017,.048,footprint))*
                    (.56*sin(81.*lock+whorl)+.44*sin(122.*lock+.8-1.2*whorl));
                // A broader lock is still resolved when fine strands are
                // too narrow to sample. Neither band survives minification.
                float bundle = (1. - smoothstep(.054,.162,footprint))*sin(18.85*lock+.44);
                // Two longer fibres are visible on narrow curls even
                // after the high-frequency strand detail has filtered out.
                float fold = (1.-smoothstep(.12,.32,footprint))*sin(11.*lock+vMapUv.y*4.);
                float grouping = .89+.16*fold+.11*bundle+.93*fibreLight;
                // Directional strands thin out into short, diffuse roots.
                // Split the scalp transition along the comb before tinting it.
                float roots = stubble*(1.-stubble);
                stubble = saturate(stubble+roots*(.78*fibre+.45*bundle));
                diffuseColor.rgb = mix(diffuseColor.rgb,skin,stubble*(.58+.093*fibre-.36*nape));
                diffuseColor.rgb *= 1. + (.29*fibre+.16*bundle+.08*wisps*(1.-smoothstep(.04,.10,footprint)))*(1. - .85*stubble);
                diffuseColor.rgb *= 1.+nape*(.17*trailing+.083*sin(.7*growth));
                vec3 rootColour = texture2D(map,rootUV(h)).rgb;
                diffuseColor.rgb = mix(diffuseColor.rgb,rootColour,band*(.98-.12*vRibbon.y));`
                )
                .replace(
                    '#include <normal_fragment_begin>',
                    `#include <normal_fragment_begin>
                    // The Blender normals already point out from the scalp,
                    // even where a card turns its back to the camera.
                    #ifdef DOUBLE_SIDED
                        normal *= faceDirection;
                    #endif`
                )
                .replace(
                    '#include <opaque_fragment>',
                    `// Humanoit strand-detail.js (MIT). Resolve surface,
                // transmitted and internal light along the comb tangent.
                // Reuse the portrait and room lighting instead of a
                // separate volume or a second pass for fine strands.
                #if NUM_DIR_LIGHTS > 0
                    vec3 viewer = normalize(vViewPosition);
                    vec3 key = directionalLights[0].direction;
                    vec3 strand = vComb * inversesqrt(max(1.e-10,dot(vComb,vComb)));
                    vec2 slopes = vec2(dot(strand,key), dot(strand,viewer));
                    vec2 span = sqrt(max(vec2(0.),1. - slopes*slopes));
                    float axial = slopes.x*slopes.y;
                    float width = span.x*span.y;
                    float phi = (dot(key,viewer)-axial)/max(.065,width);
                    float front = saturate(.5 + .5*phi);
                    float halfSlope = (slopes.x+slopes.y) *
                        inversesqrt(max(.08,2.*(1.+axial+width)));
                    vec3 angles = (halfSlope + vec3(.078,-.039,-.117)+.046*fibre+.023*bundle)
                        * vec3(6.8,9.31,3.68);
                    vec3 lobes = exp2(-.72135*angles*angles);
                    vec3 pigment = sqrt(diffuseColor.rgb);
                    vec3 reflected = vec3((.012+.136*fibreLight)*lobes.x)*(.28+.72*front);
                    vec3 through = pigment*.31*lobes.y*pow2(1.-front);
                    vec3 inner = pigment*.097*lobes.z*(.26+.74*front);
                    float sheen = span.x*saturate(.44 + .63*dot(normal,key))*(1. - .88*stubble);
                    // Give grazing cards the same dark body as the lock beneath
                    // them. Reduce the isotropic film before adding the
                    // broad internal lobe, especially on dark curls.
                    outgoingLight -= (1.-stubble)*.48*
                        (reflectedLight.directSpecular+reflectedLight.indirectSpecular);
                    vec3 beam = directionalLights[0].color;
                    // The inside of the bob and folded curls catch little direct light.
                    float innerFace = 1.-smoothstep(-.28,.16,dot(normal,viewer));
                    outgoingLight *= (1.-.46*innerFace)*mix(1.,grouping,vRibbon.y);
                    outgoingLight += sheen * grouping * (1.+.42*fibre+.23*bundle) * (beam/(beam+1.))
                        * (reflected+through+inner);
                #endif
                outgoingLight *= 1.-.43*sideRoots*(1.-smoothstep(6.,25.,h));
                #include <opaque_fragment>`
                );
    };
    if (material.name === 'nina hair') fitTips(node);
    if (material.name === 'ava hair' || material.name === 'mira hair')
        motion.set(material, new Float32Array(4));
    const head = node.parent.name.endsWith('_locks') ? node.parent.parent : node.parent;
    const face = head.getObjectsByProperty('isMesh', true).find(n => n.morphTargetInfluences);
    return function* () {
        head.add(yield* groom(face, node, guides, motion.get(material) ?? new Float32Array(4)));
    };
}
