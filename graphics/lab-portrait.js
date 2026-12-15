import { Float32BufferAttribute } from 'three';
import { lightHair } from './lab-hair.js';

// Meshopt rounds each rest point and each morph offset separately. A closed
// eyelid should land on one lash line. Reunite each column within two grid
// units (~0.26 mm), or a paper-thin sliver of iris survives a blink.
function alignLids(geometry) {
    const position = geometry.attributes.position;
    const blink = geometry.morphAttributes.position[6];
    const columns = [];
    for (let i = 0; i < blink.count; i++) {
        const dx = blink.getX(i),
            dy = blink.getY(i),
            dz = blink.getZ(i);
        if (!(dx || dy || dz)) continue;
        const x = position.getX(i) + dx,
            y = position.getY(i) + dy,
            z = position.getZ(i) + dz;
        const near = columns.find(
            p => Math.abs(x - p.x) <= 2 && Math.abs(y - p.y) <= 2 && Math.abs(z - p.z) <= 2
        );
        if (near)
            blink.setXYZ(
                i,
                near.x - position.getX(i),
                near.y - position.getY(i),
                near.z - position.getZ(i)
            );
        else columns.push({ x, y, z });
    }
}

// The same lighting must survive both the walkable room and the lighter
// software path. Apply it before compact lighting wraps onBeforeCompile.
// Adapted from directed-games/charbaby, web/charbaby-materials-webgpu.js
// (MIT, assets/vendor/charbaby-LICENSE.txt). Collapse iris, corneal film,
// lid shadow and tearline into the moving eye patch on each portrait.
function fitEyes(node) {
    const geometry = node.geometry;
    const position = geometry.attributes.position;
    const gaze = geometry.morphAttributes.position[2];
    const packed = node.parent.name.endsWith('_head');
    if (packed) alignLids(geometry);
    const scale = packed ? node.scale.x : 1;
    const ox = packed ? node.position.x : 0;
    const oy = packed ? node.position.y : 0;
    const socket = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; ++i) {
        // Each projection is calibrated to the same inter-pupil distance.
        // The GazeX deltas identify the corneas, excluding lids and glasses.
        const x = position.getX(i) * scale + ox;
        socket[3 * i] = (Math.abs(x) - 0.038) / 0.0068;
        socket[3 * i + 1] = (position.getY(i) * scale + oy - 0.122) / 0.0065;
        socket[3 * i + 2] = gaze.getX(i) ? Math.sign(x) : 0;
    }
    geometry.setAttribute('socket', new Float32BufferAttribute(socket, 3));
}

export function lightCrew(root) {
    root.traverse(node => {
        const { material, geometry } = node;
        if (!material?.isMeshStandardMaterial) return;
        if (material.name === 'Cotton and knit') {
            material.roughness = 0.91;
            material.customProgramCacheKey = () => 'fuse-twill';
            material.onBeforeCompile = shader => {
                const fabric = '#ifdef USE_SKINNING\nvarying vec3 pattern;\n#endif\n';
                shader.vertexShader =
                    fabric +
                    shader.vertexShader.replace(
                        '#include <begin_vertex>',
                        `#include <begin_vertex>
                    #ifdef USE_SKINNING
                        pattern = position;
                    #endif`
                    );
                shader.fragmentShader =
                    fabric +
                    shader.fragmentShader.replace(
                        '#include <opaque_fragment>',
                        `
                    float weave = dot(diffuseColor.rgb,vec3(.22,.67,.11));
                    float nap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.);
                    outgoingLight += diffuseColor.rgb * (vec3(.07,.075,.083) + nap * .1);
                    // Reflect a cool fill on white cotton, preserving the
                    // darker uniform trim, nitrile gloves and skin tones.
                    outgoingLight *= mix(vec3(1.),vec3(.938,.981,1.03),smoothstep(.39,.7,weave));
                    #ifdef USE_SKINNING
                        // Thread spacing in the rest pattern, so the diagonal
                        // weave follows a folding sleeve. Fade below two pixels.
                        float twill = dot(pattern,vec3(426.,-286.,333.));
                        float resolved = 1. - smoothstep(.17,.48,fwidth(twill));
                        float ridge = sin(6.2831853*twill);
                        float cotton = smoothstep(.31,.62,weave);
                        outgoingLight *= 1. + cotton * .054 * resolved * ridge;
                        // Contact shadow under the chin, behind the lapels
                        // and in the two folds between ribs and arms.
                        float chin = length((pattern-vec3(0.,1.542,.068))/vec3(.092,.066,.095));
                        float seam = length((vec2(abs(pattern.x),pattern.y)-vec2(.17,1.262))/vec2(.063,.162));
                        outgoingLight *= 1. - .44*(1.-smoothstep(.32,1.18,chin))*(1.-smoothstep(1.47,1.52,pattern.y))
                            - .23*(1.-smoothstep(.13,1.,seam));
                    #endif
                    #include <opaque_fragment>`
                    );
            };
            return;
        }
        if (material.name.endsWith(' hair')) return lightHair(node);
        if (!material.name.endsWith(' complexion')) return;

        // Measure each exported head once in its own coordinates. Meshopt
        // uses quantized integers while the fallback GLB uses metres.
        const positions = geometry.attributes.position;
        let front = -Infinity,
            back = Infinity;
        for (let i = 0; i < positions.count; ++i) {
            const depth = positions.getZ(i);
            front = Math.max(front, depth);
            back = Math.min(back, depth);
        }
        fitEyes(node);
        material.roughness = 0.72;
        material.customProgramCacheKey = () => 'fuse-portrait';
        material.onBeforeCompile = shader => {
            shader.uniforms.facialRange = { value: [front, 1 / (front - back)] };
            const portrait = 'varying vec3 vSocket, headRight, headUp; varying float planeDepth;\n';
            shader.vertexShader =
                portrait +
                'attribute vec3 socket; uniform vec2 facialRange;\n' +
                shader.vertexShader.replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>
                vSocket = socket;
                headRight = normalize(modelViewMatrix[0].xyz);
                headUp = normalize(modelViewMatrix[1].xyz);
                planeDepth = (facialRange.x - position.z) * facialRange.y;`
                );
            shader.fragmentShader =
                portrait +
                shader.fragmentShader
                    .replace(
                        '#include <map_fragment>',
                        `#include <map_fragment>
                    float cornea = smoothstep(.05,.72,abs(vSocket.z));
                    float radius = length(vSocket.xy);
                    float iris = cornea * (1. - smoothstep(.84,1.08,radius));
                    // Let the portrait carry the fine frontal features.
                    // Filter out stretched fibres towards the unobserved ear.
                    float temple = smoothstep(.145, .33, planeDepth);
                    // The six face crops share one scale and two cheek samples
                    // with the nape. Avoid the rims of the glasses.
                    vec3 tissue = .5 * (textureLod(map, vec2(.398,.517), 4.).rgb +
                        textureLod(map, vec2(.660,.517), 4.).rgb);
                    // Keep the warmth and recessed folds of the ear when
                    // replacing the stretched texture along the side plane.
                    float pinna = smoothstep(6.25,8.3,vSocket.x)*temple;
                    diffuseColor.rgb = mix(diffuseColor.rgb, tissue*mix(vec3(1.),vColor.rgb,.65*pinna), .965*temple);
                    diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(.0001)),vec3(.91,.89,.875));
                    float limbus = 1. - smoothstep(.0,.2,abs(radius-.955));
                    float upperLid = smoothstep(.02,.9,vSocket.y);
                    float pupil = 1. - smoothstep(.29,.47,radius);
                    diffuseColor.rgb *= 1. - .20*cornea*upperLid - iris*(.26*limbus+.45*pupil);
                    `
                    )
                    .replace(
                        '#include <roughnessmap_fragment>',
                        `#include <roughnessmap_fragment>
                    // Less oil towards the cheek, with a soft highlight on
                    // the forehead and bridge. Keep lashes and frames matte.
                    float centre = 1.-smoothstep(1.9,5.9,vSocket.x+5.59);
                    roughnessFactor -= .125 * centre * (1. - temple);
                    roughnessFactor = mix(roughnessFactor,.395,cornea);`
                    )
                    .replace(
                        '#include <opaque_fragment>',
                        `#if NUM_DIR_LIGHTS > 0
                    // Bound the broad studio reflection over the pupils.
                    outgoingLight -= .48 * cornea * (reflectedLight.directSpecular + reflectedLight.indirectSpecular);
                    vec3 viewDir = normalize(vViewPosition);
                    vec3 key = directionalLights[0].direction;
                    float sun = dot(normal, key);
                    float edge = 1.0 - saturate(dot(normal, viewDir));
                    // Resolve a wet corneal reflection above a darker pupil.
                    // Both eyes reflect the same lamp. Use the signed patch
                    // to keep the reflection on the same side as heads turn.
                    vec3 halfRay = normalize(viewDir + key);
                    vec2 reflected = vec2(dot(headRight,halfRay),dot(headUp,halfRay));
                    vec2 offset = vec2(sign(vSocket.z)*vSocket.x,vSocket.y);
                    float footprint = max(fwidth(vSocket.x),fwidth(vSocket.y));
                    float spot = length(offset - .86*reflected);
                    float glint = 1. - smoothstep(.055,.145+.32*footprint,spot);
                    float crescent = saturate(.38 - dot(offset,reflected));
                    outgoingLight += iris * ((1.-pupil)*crescent*vec3(.045,.027,.011)
                        + glint*(1.-smoothstep(.1,.8,footprint))*saturate(sun+.18)*vec3(.91,.96,1.));
                    float meniscus = 1.-smoothstep(.01,.17,abs(vSocket.y+.58));
                    outgoingLight += vec3(.08,.095,.11)*cornea*meniscus
                        * (1.-smoothstep(.5,2.,abs(vSocket.x))) * (.55 + edge);
                    float wrap = 1.0 - smoothstep(0.0, 0.65, abs(sun + 0.07));
                    vec3 fill = vec3(.16,.17,.19) * diffuseColor.rgb;
                    vec3 bounce = diffuseColor.rgb * vec3(0.74, 0.36, 0.25);
                    // Shoulder the brightest task lights at the coffee bar.
                    outgoingLight /= 1. + .32 * max(0., dot(outgoingLight,vec3(.21,.72,.07)) - .46);
                    // Warm transmission through the thin edge of a backlit ear.
                    outgoingLight += pinna * saturate(-sun) * (.15+.85*edge) * vec3(.092,.021,.009);
                    outgoingLight += fill + bounce * (.035 + .16*wrap + .17*edge*edge);
                    #endif
                    #include <opaque_fragment>`
                    );
        };
    });
}
