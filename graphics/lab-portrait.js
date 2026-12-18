import { shadePortrait, skinTile } from './lab-complexion.js';
import { Float32BufferAttribute } from 'three';
import { lightHair } from './lab-hair.js';

// Meshopt rounds each rest point and each morph offset separately. A closed
// eyelid should land on one lash line. Reunite each column within two grid
// units (~0.26 mm), or a paper-thin sliver of iris survives a blink.
function fitLids(geometry, packed) {
    const position = geometry.attributes.position;
    const blink = geometry.morphAttributes.position[6];
    const columns = [];
    const tolerance = packed ? 2 : 1e-6;
    for (let i = 0; i < blink.count; i++) {
        const dx = blink.getX(i),
            dy = blink.getY(i),
            dz = blink.getZ(i);
        if (!(dx || dy || dz)) continue;
        const x = position.getX(i) + dx,
            y = position.getY(i) + dy,
            z = position.getZ(i) + dz;
        const near = columns.find(
            p =>
                Math.abs(x - p.x) <= tolerance &&
                Math.abs(y - p.y) <= tolerance &&
                Math.abs(z - p.z) <= tolerance
        );
        if (packed && near)
            blink.setXYZ(
                i,
                near.x - position.getX(i),
                near.y - position.getY(i),
                near.z - position.getZ(i)
            );
        const column = near ?? { x, y, z, min: Infinity, max: -Infinity, vertices: [] };
        if (!near) columns.push(column);
        const height = position.getY(i);
        column.min = Math.min(column.min, height);
        column.max = Math.max(column.max, height);
        column.vertices.push(i);
    }
    // Each lash column shares one closing point. Follow its real aperture
    // across the five intervening rows, including on asymmetric eyelids.
    const lids = new Float32Array(position.count);
    for (const { min, max, vertices } of columns) {
        if (max === min) continue;
        for (const i of vertices) lids[i] = (position.getY(i) - min) / (max - min);
    }
    return lids;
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
    const lids = fitLids(geometry, packed);
    const scale = packed ? node.scale.x : 1;
    const ox = packed ? node.position.x : 0;
    const oy = packed ? node.position.y : 0;
    // Aperture centres in the fitted head. Preserve a hint of convergence
    // for a visitor within talking distance. Actual gaze uses the morphs.
    const id = node.material.name.split(' ')[0];
    const pupil = {
        mira: 0.03655,
        ava: 0.0366,
        max: 0.0372,
        nina: 0.03765,
        jules: 0.03735,
        theo: 0.0376,
    }[id];
    const radius = 0.0068;
    const socket = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; ++i) {
        // The GazeX deltas identify the corneas, excluding lids and glasses.
        const x = position.getX(i) * scale + ox;
        socket[4 * i] = (Math.abs(x) - pupil) / radius;
        socket[4 * i + 1] = (position.getY(i) * scale + oy - 0.122) / 0.0065;
        socket[4 * i + 2] = gaze.getX(i) ? Math.sign(x) : 0;
        socket[4 * i + 3] = lids[i];
    }
    geometry.setAttribute('socket', new Float32BufferAttribute(socket, 4));
}

// Pipette's smoked display follows the actual LEDs, including their
// blink scale. Work in visor coordinates for both mesh encodings.
function lightVisor(node, eyes) {
    const material = node.material;
    const packed = node.parent.name === 'pipette_visor';
    const display = new Float32Array(3);
    const origin = eyes.position.y;
    material.roughness = 0.23;
    material.customProgramCacheKey = () => 'fuse-visor';
    material.onBeforeRender = () => {
        display[0] = eyes.position.x;
        display[1] = eyes.position.y - origin - 0.001;
        display[2] = eyes.scale.y;
    };
    material.onBeforeCompile = shader => {
        shader.uniforms.display = { value: display };
        shader.uniforms.screenFit = {
            value: packed ? [node.position.x, node.position.y, node.scale.x] : [0, 0, 1],
        };
        shader.vertexShader =
            'varying vec2 panelUV; uniform vec3 screenFit;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\npanelUV = position.xy*screenFit.z+screenFit.xy;'
            );
        shader.fragmentShader =
            'varying vec2 panelUV; uniform vec3 display;\n' +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
            vec2 d = abs(panelUV - display.xy);
            float radius = length(vec2(d.x-.078,max(0.,d.y-.022*display.z)));
            float halo = exp(-pow2(radius/.032))*(.35+.65*display.z);
            vec3 reflected = reflect(-normalize(vViewPosition),normal);
            float window = smoothstep(.34,.44,reflected.y)*(1.-smoothstep(.72,.80,reflected.y));
            float edge = 1.-saturate(dot(normal, normalize(vViewPosition)));
            outgoingLight += vec3(.097,.152,.206)*(window*(.35+.65*abs(reflected.x))+edge*edge);
            outgoingLight += vec3(.055,.158,.009)*halo;
            // A short, upturned status line moves with the display.
            vec2 p = panelUV - .55*display.xy;
            float smile = length(vec2(max(0.,abs(p.x)-.029),p.y+.051-8.*pow2(clamp(p.x,-.029,.029))));
            float aa = min(.01,fwidth(smile));
            outgoingLight += vec3(.47,.98,.074)*(1.-smoothstep(.002,.004+aa,smile))*.004/(.004+aa);
            #include <opaque_fragment>`
            );
    };
}

export function lightCrew(root) {
    const tile = skinTile();
    root.traverse(node => {
        const { material, geometry } = node;
        if (!material?.isMeshStandardMaterial) return;
        if (material.name === 'Visor')
            return lightVisor(node, root.getObjectByName('pipette_eyes'));
        if (material.name === 'Cotton and knit') {
            material.roughness = 0.91;
            material.customProgramCacheKey = () => 'fuse-twill';
            material.onBeforeCompile = shader => {
                shader.uniforms.twillTile = { value: tile };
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
                    'uniform sampler2D twillTile;\n' +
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
                        // Humanoit v1.1 shader-twill.js, analytic 2/2 twill.
                        // Keep dye variation after the threads become subpixel.
                        vec2 yarn = vec2(pattern.x+.53*pattern.z,pattern.y-.31*pattern.z)*865.;
                        vec2 dye = texture2D(twillTile,yarn/108.).ga-.5;
                        float resolved = 1. - smoothstep(.21,.58,max(fwidth(yarn.x),fwidth(yarn.y)));
                        float crossings = sin(1.570796*(yarn.x-yarn.y+.5));
                        vec2 twist = cos(6.2831853*(yarn+dye*.091));
                        float thread = mix(twist.x,twist.y,smoothstep(-.22,.22,crossings));
                        float cotton = smoothstep(.31,.62,weave);
                        outgoingLight *= 1. + cotton*(.041*dye.x+.027*dye.y+
                            .124*resolved*(.55*thread+.45*crossings));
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
        material.dermis = tile;
        material.roughness = 0.72;
        material.customProgramCacheKey = () => 'fuse-portrait';
        material.onBeforeCompile = shader => {
            shader.uniforms.facialRange = { value: [front, 1 / (front - back)] };
            shadePortrait(shader, material.name.split(' ')[0], material.dermis);
        };
    });
}
