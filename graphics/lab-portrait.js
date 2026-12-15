// The same lighting must survive both the walkable room and the lighter
// software path. Apply it before compact lighting wraps onBeforeCompile.
// Work on head meshes only. No additional scene passes or skin textures.
export function lightCrew(root) {
    root.traverse(({ material, geometry }) => {
        if (!material?.isMeshStandardMaterial) return;
        if (material.name === 'Cotton and knit') {
            material.roughness = 0.91;
            material.customProgramCacheKey = () => 'fuse-twill';
            material.onBeforeCompile = shader => {
                shader.fragmentShader = shader.fragmentShader.replace(
                    '#include <opaque_fragment>',
                    `
                    float weave = dot(diffuseColor.rgb,vec3(.22,.67,.11));
                    float nap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.);
                    outgoingLight += diffuseColor.rgb * (vec3(.07,.075,.083) + nap * .1);
                    // Reflect a cool fill on white cotton, preserving the
                    // darker uniform trim, nitrile gloves and skin tones.
                    outgoingLight *= mix(vec3(1.),vec3(.938,.981,1.03),smoothstep(.39,.7,weave));
                    #include <opaque_fragment>`
                );
            };
            return;
        }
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
        material.roughness = 0.72;
        material.customProgramCacheKey = () => 'fuse-portrait';
        material.onBeforeCompile = shader => {
            shader.uniforms.facialRange = { value: [front, 1 / (front - back)] };
            shader.vertexShader =
                'varying float planeDepth; uniform vec2 facialRange;\n' +
                shader.vertexShader.replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>
                planeDepth = (facialRange.x - position.z) * facialRange.y;`
                );
            shader.fragmentShader =
                'varying float planeDepth;\n' +
                shader.fragmentShader
                    .replace(
                        '#include <map_fragment>',
                        `#include <map_fragment>
                    // Let the portrait carry the fine frontal features.
                    // Filter out stretched fibres towards the unobserved ear.
                    float temple = smoothstep(.17, .295, planeDepth);
                    // The six face crops share one scale and a clean patch of
                    // cheek below the left eye, outside the optical frames.
                    vec3 tissue = textureLod(map, vec2(.414,.50), 4.).rgb;
                    tissue = mix(tissue * vec3(1.14,1.16,1.17), textureLod(map, vMapUv, 4.).rgb, .22);
                    diffuseColor.rgb = mix(diffuseColor.rgb, tissue, .9*temple);
                    diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(.0001)),vec3(.91,.89,.875));
                    `
                    )
                    .replace(
                        '#include <opaque_fragment>',
                        `#if NUM_DIR_LIGHTS > 0
                    float sun = dot(normal, directionalLights[0].direction);
                    float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
                    float wrap = 1.0 - smoothstep(0.0, 0.65, abs(sun + 0.07));
                    vec3 fill = vec3(.16,.17,.19) * diffuseColor.rgb;
                    vec3 bounce = diffuseColor.rgb * vec3(0.74, 0.36, 0.25);
                    // Shoulder the brightest task lights at the coffee bar.
                    outgoingLight /= 1. + .32 * max(0., dot(outgoingLight,vec3(.21,.72,.07)) - .46);
                    outgoingLight += fill + bounce * (.035 + .16*wrap + .17*edge*edge);
                    #endif
                    #include <opaque_fragment>`
                    );
        };
    });
}
