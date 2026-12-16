import { Float32BufferAttribute, MathUtils } from 'three';
import { angleDelta } from './lab-blocking.js';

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

// The bob is part of Nina's textured hair. The curls on Mira and Ava
// share a batched material with rigid earrings, sideburns and glasses.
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
    const flex = new Float32Array(position.count * 4);
    if (bob || curls) {
        const scale = packed ? node.scale.x : 1;
        const anchor = bob ? 0.144 : 0.18;
        for (let i = 0; i < position.count; i++) {
            // Coordinates relative to the head pivot. The ear studs sit
            // behind the tendrils, the glasses on a separate mesh.
            const x = position.getX(i) * scale + node.position.x;
            const y = position.getY(i) * scale + node.position.y;
            const z = position.getZ(i) * scale + node.position.z;
            if (curls && z < 0.035) continue;
            const weight = MathUtils.smoothstep(anchor - y, 0, bob ? 0.18 : 0.125) / scale;
            flex[i * 4] = x * weight;
            flex[i * 4 + 1] = (y - anchor) * weight;
            flex[i * 4 + 2] = (z + 0.014) * weight;
            flex[i * 4 + 3] = Number(name === 'ava_hair');
        }
    }
    geometry.setAttribute('flex', new Float32BufferAttribute(flex, 4));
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
            'attribute vec4 flex; uniform vec4 hairSwing;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vec2 bend = mix(hairSwing.xy,hairSwing.zw,flex.w);
                transformed += cross(vec3(bend.y,bend.x,0.), flex.xyz);`
            );
    };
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
    const part = head.getObjectByName(id + (id === 'nina' ? '_locks' : '_hair'));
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
    combDirection(geometry);
    material.roughness = 0.83;
    material.customProgramCacheKey = () => 'fuse-hair';
    material.onBeforeCompile = shader => {
        const flow = 'varying vec3 vComb;\n';
        shader.vertexShader =
            flow +
            'attribute vec3 comb;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
            vComb = normalMatrix * comb;`
            );
        shader.fragmentShader =
            flow +
            shader.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    `// Preserve the warm spill correction on the forehead.
                float stubble = smoothstep(.29,.97,1. - vColor.r/max(.1,vColor.g));
                // Carry the same tissue colour through sparse hair at
                // the hairline and nape. Sample broad patches on the
                // same portrait as the face, away from the glasses.
                vec3 skin = .5*(textureLod(map,vec2(.398,.517),4.).rgb +
                                textureLod(map,vec2(.660,.517),4.).rgb);
                // Compress the warm rim already photographed in some swatches.
                diffuseColor.rgb /= .88 + 1.85*diffuseColor.r;
                diffuseColor.rgb *= vec3(vColor.rg, .5 + .5*vColor.g);

                float lock = (vColor.b - .477)*1.91;
                // Fade fine fibres before they can flicker on a phone.
                float footprint = fwidth(lock);
                float fibre = (1. - smoothstep(.017,.048,footprint))*
                    (.56*sin(81.*lock)+.44*sin(122.*lock+.8));
                // A broader lock is still resolved when fine strands are
                // too narrow to sample. Neither band survives minification.
                float bundle = (1. - smoothstep(.054,.162,footprint))*sin(18.85*lock+.44);
                // Directional strands thin out into short, diffuse roots.
                // Split the scalp transition along the comb before tinting it.
                float roots = stubble*(1.-stubble);
                stubble = saturate(stubble+roots*(.78*fibre+.45*bundle));
                diffuseColor.rgb = mix(diffuseColor.rgb,skin,stubble*(.83+.083*fibre));
                diffuseColor.rgb *= 1. + (.36*fibre+.17*bundle)*(1. - .85*stubble);`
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
                    vec3 angles = (halfSlope + vec3(.078,-.039,-.117))
                        * vec3(6.8,9.31,3.68);
                    vec3 lobes = exp2(-.72135*angles*angles);
                    vec3 pigment = sqrt(diffuseColor.rgb);
                    vec3 reflected = vec3(.062*lobes.x)*(.28+.72*front);
                    vec3 through = pigment*.31*lobes.y*pow2(1.-front);
                    vec3 inner = pigment*.138*lobes.z*(.26+.74*front);
                    float sheen = span.x*saturate(.44 + .63*dot(normal,key))*(1. - .88*stubble);
                    // Give grazing cards the same dark body as the lock beneath
                    // them. Reduce the isotropic film before adding the
                    // broad internal lobe, especially on dark curls.
                    outgoingLight -= (1.-stubble)*.48*
                        (reflectedLight.directSpecular+reflectedLight.indirectSpecular);
                    vec3 beam = directionalLights[0].color;
                    outgoingLight += sheen * (1.+.42*fibre+.23*bundle) * (beam/(beam+1.))
                        * (reflected+through+inner);
                #endif
                #include <opaque_fragment>`
                );
    };
    if (material.name === 'nina hair') fitTips(node);
}
