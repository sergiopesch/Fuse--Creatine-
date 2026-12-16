import * as THREE from 'three';

// The CPU fallback renders the same set, lights, actors and instrument
// shaders. Avoid prefiltering a cube map and evaluating a full GGX lobe for
// six small bulbs at every pixel. The studio dome already contains a mip
// chain, so use roughness to select the width of each reflected strip.
const lighting = /* glsl */ `
    vec3 eye = normalize(vViewPosition);
    vec3 reflectedRay = reflect(-eye, normal);
    vec3 dome = inverseTransformDirection(reflectedRay, viewMatrix);
    float gloss = 1. - roughnessFactor;
    vec3 reflection = textureLod(studio, equirectUv(dome), 1. + 6.*roughnessFactor).rgb;
    float fresnel = pow(1.-saturate(dot(eye,normal)),4.);
    vec3 coat = mix(vec3(.04),diffuseColor.rgb,metalnessFactor);
    vec3 indirect = mix(coat,vec3(.94),fresnel*gloss) * reflection * (1. - .62*roughnessFactor);
    vec3 diffuseLight = getHemisphereLightIrradiance(hemisphereLights[0], normal) + vec3(.14,.15,.19);
    vec3 highlight = vec3(0.);
    float exponent = 2. + 144.*gloss*gloss*gloss;
    float intensity = .125*(exponent+2.);
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
        {
            vec3 L = directionalLights[i].direction;
            vec3 light = directionalLights[i].color * max(dot(normal,L),0.);
            #if UNROLLED_LOOP_INDEX == 0
                light *= getShadowMask();
            #endif
            diffuseLight += light;
            highlight += light * pow(max(.0,dot(reflectedRay,L)),exponent);
        }
    }
    #pragma unroll_loop_end
    for (int bulb=0; bulb<NUM_POINT_LIGHTS; ++bulb) {
        vec3 v = pointLights[bulb].position + vViewPosition;
        float r2 = dot(v,v);
        float cutoff = pointLights[bulb].distance;
        if(r2 < cutoff*cutoff){
            vec3 L = v*inversesqrt(max(.0001,r2));
            float falloff = 1.-pow2(r2/(cutoff*cutoff));
            vec3 light = pointLights[bulb].color * (falloff*falloff*max(dot(normal,L),0.)/max(.01,r2));
            diffuseLight += light;
            highlight += light * pow(max(.0,dot(reflectedRay,L)),exponent);
        }
    }
    reflectedLight.directDiffuse = RECIPROCAL_PI*diffuseColor.rgb*(1.-metalnessFactor)*diffuseLight;
    reflectedLight.directSpecular = indirect + RECIPROCAL_PI*coat*highlight*intensity;
`;

export function useCompactLighting(scene) {
    const dome = scene.environment;
    dome.mapping = THREE.UVMapping;
    scene.environment = null;
    const materials = new Set();
    scene.traverse(node => {
        const material = node.material;
        if (!material?.isMeshStandardMaterial || materials.has(material)) return;
        materials.add(material);
        const key = material.customProgramCacheKey();
        const prepare = material.onBeforeCompile;
        material.envMap = null;
        material.customProgramCacheKey = () => 'lab-compact:' + key;
        material.onBeforeCompile = (shader, renderer) => {
            prepare.call(material, shader, renderer);
            shader.uniforms.studio = { value: dome };
            shader.fragmentShader =
                'uniform sampler2D studio;\n' +
                shader.fragmentShader
                    .replace('#include <lights_physical_pars_fragment>', '')
                    .replace(
                        '#include <shadowmap_pars_fragment>',
                        '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>'
                    )
                    .replace(
                        /#include <lights_physical_fragment>[\s\S]*?#include <lights_fragment_end>/,
                        lighting
                    );
        };
    });
}

// Reuse room pixels only when their projection is unchanged. Keep glass,
// labels, liquids and people in the live pass. The depth attachment lets a
// scientist walk behind furniture and a sample disappear under the counter.
export function createBackdrop(renderer, scene, displayReady = false) {
    const buffer = new THREE.WebGLRenderTarget(1, 1, {
        depthTexture: new THREE.DepthTexture(1, 1),
        type: displayReady ? THREE.UnsignedByteType : THREE.HalfFloatType,
    });
    const material = new THREE.ShaderMaterial({
        uniforms: { still: { value: buffer.texture }, depth: { value: buffer.depthTexture } },
        vertexShader: `
            varying vec2 pixels;
            void main() {
                pixels = uv;
                gl_Position = vec4(position.xy,0.,1.);
            }`,
        fragmentShader: `
            varying vec2 pixels;
            uniform sampler2D still, depth;
            void main() {
                gl_FragDepth = texture2D(depth,pixels).r;
                gl_FragColor = texture2D(still,pixels);
                ${displayReady ? '' : '#include <tonemapping_fragment>\n#include <colorspace_fragment>'}
            }`,
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    plate.renderOrder = -100;
    plate.frustumCulled = false;
    scene.add(plate);
    const projection = new THREE.Matrix4();
    const previous = new THREE.Matrix4();
    // Keep the default camera and picking layers intact on the regular
    // hardware path. Only the compact renderer separates these objects.
    const fixed = 3;
    const cached = new Set();
    scene.traverse(node => {
        // Never bake a passing inspection light into the static backdrop.
        if (node.isLight && !node.userData.liveLight) node.layers.enable(fixed);
        const m = node.material;
        if (displayReady && m?.map) m.map.anisotropy = 1;
        if (!node.userData.backdrop) return;
        node.layers.set(fixed);
        if (!displayReady || cached.has(m)) return;
        cached.add(m);
        // This opaque pass only needs colour and depth to occlude the crew.
        // Store the final sRGB value once in RGBA8, avoiding a half-float
        // bandwidth penalty and full-screen filmic conversion on each frame.
        const prepare = m.onBeforeCompile;
        const key = m.customProgramCacheKey();
        m.customProgramCacheKey = () => key + ':display';
        m.onBeforeCompile = (shader, gpu) => {
            prepare.call(m, shader, gpu);
            const aces = m.toneMapped
                ? '#ifndef TONE_MAPPING\n#include <tonemapping_pars_fragment>\n#endif\n'
                : '';
            shader.fragmentShader =
                aces +
                shader.fragmentShader
                    .replace(
                        '#include <tonemapping_fragment>',
                        m.toneMapped
                            ? 'gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);'
                            : ''
                    )
                    .replace(
                        '#include <colorspace_fragment>',
                        'gl_FragColor = sRGBTransferOETF(gl_FragColor);'
                    );
        };
    });
    return {
        render(camera) {
            projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            const { width, height } = renderer.domElement;
            if (
                !projection.equals(previous) ||
                width !== buffer.width ||
                height !== buffer.height
            ) {
                previous.copy(projection);
                buffer.setSize(width, height);
                camera.layers.set(fixed);
                renderer.setRenderTarget(buffer);
                renderer.render(scene, camera);
                renderer.setRenderTarget(null);
                camera.layers.set(0);
            }
            renderer.render(scene, camera);
        },
        dispose() {
            buffer.dispose();
            plate.geometry.dispose();
            material.dispose();
        },
    };
}
