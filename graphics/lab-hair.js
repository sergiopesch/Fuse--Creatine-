import { Float32BufferAttribute } from 'three';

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

export function lightHair({ material, geometry }) {
    // The untextured shared material for the earrings and wisps also
    // carries "hair" in its name. Only the portrait locks have a flow map.
    if (!material.map) return;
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
                float stubble = smoothstep(.15,.88,vColor.g-vColor.r);
                vec3 skin = vec3(.76,.40,.24)*smoothstep(.43,.93,vColor.g);
                diffuseColor.rgb *= vec3(vColor.rg, .5 + .5*vColor.g);
                diffuseColor.rgb += .43*stubble*skin;
                float lock = (vColor.b - .477)*1.91;
                // Fade fine fibres before they can flicker on a phone.
                float fibre = (1. - smoothstep(.018,.065,fwidth(lock)))*
                    (.56*sin(81.*lock)+.44*sin(122.*lock+.8));
                diffuseColor.rgb *= 1. + .26*fibre;`
                )
                .replace(
                    '#include <opaque_fragment>',
                    `// Two Kajiya–Kay highlights. The broad tinted reflection
                // sits under the fine glints of the surface cuticle.
                #if NUM_DIR_LIGHTS > 0
                    vec3 viewer = normalize(vViewPosition);
                    vec3 key = directionalLights[0].direction;
                    vec3 halfRay = normalize(key + viewer);
                    vec3 strand = vComb * inversesqrt(max(1.e-10,dot(vComb,vComb)));
                    float axisCos = dot(halfRay,strand);
                    float axisSin2 = saturate(1. - axisCos*axisCos);
                    float lobe = pow(axisSin2,7.);
                    float glint = lobe*lobe*lobe;
                    float sheen = saturate(.26 + dot(normal,key));
                    vec3 tint = sqrt(diffuseColor.rgb);
                    vec3 beam = directionalLights[0].color;
                    outgoingLight += sheen * (1.+.4*fibre) * (beam/(beam+1.))
                        * (.049*tint*lobe + .021*glint);
                #endif
                #include <opaque_fragment>`
                );
    };
}
