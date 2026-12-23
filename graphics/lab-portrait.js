import { fitArticulation } from './lab-articulation.js';
import { fitScalp, shadePortrait, skinTile } from './lab-complexion.js';
import { Float32BufferAttribute, Vector3, MathUtils } from 'three';
import { fitLenses, groom } from './lab-groom.js';
import { createSight } from './lab-likeness.js';
import { covered, developed } from './lab-sheet.js';
import { combHair, portraitFrame } from './lab-strands.js';
import { finish } from './pace.js';

// Malar projection, jaw taper, chin projection and left/right fullness
// in millimetres. Shape the soft tissue around the original landmarks,
// outside the expression seams. Every pose inherits the same rest fit.
const profile = {
    mira: [1.8, -1.75, 0.9, 0.68],
    ava: [2.3, -0.8, 1.15, -0.57],
    max: [1.1, 1.25, 1.7, -0.65],
    nina: [1.5, -1.47, 0.78, 0.56],
    jules: [1.22, 1.7, 1.95, 0.75],
    theo: [0.9, 0.63, 2.13, -0.8],
};

function shapeCheeks(node, id, scale, ox, oy) {
    const { position } = node.geometry.attributes;
    const [cheek, taper, chin, bias] = profile[id];
    const mm = 1000 * scale;
    const bell = x => Math.exp(-x * x);
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i) * mm + 1000 * ox;
        const y = 122 - position.getY(i) * mm - 1000 * oy;
        const z = position.getZ(i) * mm + (scale === 1 ? 0 : 1000 * node.position.z);
        if (y < 12 || z < 0) continue;
        const lateral = Math.abs(x);
        const front = MathUtils.smoothstep(z, 0, 59) * MathUtils.smoothstep(y, 12, 27);
        const apple = front * bell((y - 35) / 18) * bell((lateral - 56) / 21);
        const jaw = front * bell((y - 89) / 24) * bell((lateral - 65) / 16);
        const tip = front * bell(x / 33) * MathUtils.smoothstep(y, 92, 115);
        const volume = cheek + Math.sign(x) * bias;
        position.setXYZ(
            i,
            position.getX(i) + (Math.sign(x) * (0.54 * apple * volume + taper * jaw)) / mm,
            position.getY(i) + (0.66 * tip + 0.36 * jaw) / mm,
            position.getZ(i) + (apple * volume + chin * tip) / mm
        );
    }
}

// Round long edges of the jaw, cheeks and cranium in the decoded mesh.
// Project the half-edge onto the two tangent planes (cubic PN edge).
// A single midpoint is shared by adjacent triangles and all seven poses.
// Keep the mobile eyelids, mouth opening and their closing seams intact.
function* refineContour(node, scale, ox, oy, fine) {
    const { geometry } = node;
    const { position, normal } = geometry.attributes;
    const count = position.count;
    const split = new Map();
    const pairs = [];
    const offsets = [];
    const a = new Vector3(),
        b = new Vector3(),
        edge = new Vector3();
    function middle(i, j) {
        const key = Math.min(i, j) * count + Math.max(i, j);
        if (split.has(key)) return split.get(key);
        const x = Math.abs(ox + 0.5 * scale * (position.getX(i) + position.getX(j)));
        const y = oy + 0.5 * scale * (position.getY(i) + position.getY(j));
        if (x < 0.061 && y > 0.019 && y < 0.161) return -1;
        edge.subVectors(a.fromBufferAttribute(position, j), b.fromBufferAttribute(position, i));
        const length = edge.length() * scale;
        if (fine && y > 0.055 && x < 0.069) return -1;
        if (length < (fine ? 0.004 : 0.006)) return -1;
        a.fromBufferAttribute(normal, i).normalize();
        b.fromBufferAttribute(normal, j).normalize();
        if (a.dot(b) < 0.32) return -1;
        const offset = a
            .multiplyScalar(-0.125 * edge.dot(a))
            .addScaledVector(b, 0.125 * edge.dot(b));
        offset.clampLength(0, Math.min(0.0018, 0.082 * length) / scale);
        const mid = count + pairs.length;
        split.set(key, mid);
        pairs.push([i, j]);
        offsets.push(offset.x, offset.y, offset.z);
        return mid;
    }
    const index = geometry.index,
        faces = [];
    for (let k = 0; k < index.count; k += 3) {
        if (k % 1536 === 0) yield;
        const i = index.getX(k),
            j = index.getX(k + 1),
            l = index.getX(k + 2);
        const p = middle(i, j),
            q = middle(j, l),
            r = middle(l, i);
        if (p >= 0 && q >= 0 && r >= 0) faces.push(i, p, r, p, j, q, r, q, l, p, q, r);
        else if (p >= 0 && q >= 0) faces.push(i, p, l, p, j, q, p, q, l);
        else if (q >= 0 && r >= 0) faces.push(j, q, i, q, l, r, q, r, i);
        else if (r >= 0 && p >= 0) faces.push(l, r, j, r, i, p, r, p, j);
        else if (p >= 0) faces.push(i, p, l, p, j, l);
        else if (q >= 0) faces.push(j, q, i, q, l, i);
        else if (r >= 0) faces.push(l, r, j, r, i, j);
        else faces.push(i, j, l);
    }
    function extend(attr) {
        const size = attr.itemSize;
        const values = new Float32Array((count + pairs.length) * size);
        for (let i = 0; i < count; i++)
            for (let k = 0; k < size; k++) values[i * size + k] = attr.getComponent(i, k);
        for (let m = 0; m < pairs.length; m++) {
            const [i, j] = pairs[m];
            for (let k = 0; k < size; k++)
                values[(count + m) * size + k] =
                    0.5 * (values[i * size + k] + values[j * size + k]) +
                    (attr === position ? offsets[m * 3 + k] : 0);
        }
        const result = new Float32BufferAttribute(values, size);
        result.name = attr.name;
        return result;
    }
    for (const [name, attr] of Object.entries(geometry.attributes)) {
        geometry.setAttribute(name, extend(attr));
        yield;
    }
    for (const attrs of Object.values(geometry.morphAttributes)) {
        for (let i = 0; i < attrs.length; i++) {
            attrs[i] = extend(attrs[i]);
            yield;
        }
    }
    geometry.setIndex(faces);
}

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
function* fitEyes(node) {
    const geometry = node.geometry;
    const position = geometry.attributes.position;
    const gaze = geometry.morphAttributes.position[2];
    const packed = node.parent.name.endsWith('_head');
    const lids = fitLids(geometry, packed);
    yield;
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
    const side = new Float32Array(position.count);
    for (let i = 0; i < position.count; ++i) {
        // The GazeX deltas identify the corneas, excluding lids and glasses.
        const x = position.getX(i) * scale + ox;
        side[i] = Math.sign(x);
        socket[4 * i] = (Math.abs(x) - pupil) / radius;
        socket[4 * i + 1] = (position.getY(i) * scale + oy - 0.122) / 0.0065;
        socket[4 * i + 2] = gaze.getX(i) ? Math.sign(x) : 0;
        socket[4 * i + 3] = lids[i];
    }
    geometry.setAttribute('socket', new Float32BufferAttribute(socket, 4));
    geometry.setAttribute('eyeSide', new Float32BufferAttribute(side, 1));
    shapeCheeks(node, id, scale, ox, oy);
    yield* refineContour(node, scale, ox, oy, false);
    yield* refineContour(node, scale, ox, oy, true);
    // One brow and lip corner pull slightly more strongly. Apply this
    // before grooming so attached eyebrow hairs and whiskers follow.
    const bias = profile[id][3];
    const rest = geometry.attributes.position;
    for (const k of [1, 4]) {
        const delta = geometry.morphAttributes.position[k];
        for (let i = 0; i < rest.count; i++) {
            const x = rest.getX(i) * scale + ox;
            const pull = 1 + bias * (k === 1 ? 0.42 : 0.26) * Math.tanh(x / 0.024);
            delta.setXYZ(i, delta.getX(i) * pull, delta.getY(i) * pull, delta.getZ(i) * pull);
        }
    }
    yield* fitTension(geometry);
    node.material.lidLead = 0.185 * bias;
}

// Measure relative extension of the edges around each vertex for
// jaw, brow and smile. Average by rest length to ignore short edges at
// seams. Reuse these three coefficients for every frame of speech.
function* fitTension(geometry) {
    const rest = geometry.attributes.position;
    const poses = [0, 1, 4].map(i => geometry.morphAttributes.position[i]);
    const strain = new Float32Array(3 * rest.count);
    const lengths = new Float32Array(rest.count);
    const edge = new Vector3(),
        delta = new Vector3(),
        point = new Vector3();
    const index = geometry.index;
    for (let i = 0; i < index.count; i++) {
        if (i % 1536 === 0) yield;
        const a = index.getX(i),
            b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
        edge.fromBufferAttribute(rest, a).sub(point.fromBufferAttribute(rest, b));
        const length = edge.length();
        lengths[a] += length;
        lengths[b] += length;
        for (let k = 0; k < 3; k++) {
            delta.fromBufferAttribute(poses[k], a).sub(point.fromBufferAttribute(poses[k], b));
            const extension = delta.add(edge).length() - length;
            strain[3 * a + k] += extension;
            strain[3 * b + k] += extension;
        }
    }
    for (let i = 0; i < strain.length; i++) {
        strain[i] = Math.tanh((6 * strain[i]) / Math.max(1e-7, lengths[Math.floor(i / 3)]));
    }
    geometry.setAttribute('stretch', new Float32BufferAttribute(strain, 3));
}

// Analytic reflections of the high windows and instrument rails. Use the
// same light cards in the faceplate and clear coat so both move together.
const studio = /* glsl */ `
    vec3 studioLights(vec3 ray, float blur) {
        vec2 q = vec2(ray.x,ray.y-.14*ray.x);
        float a = blur+.006;
        vec2 uv = abs(q-vec2(-.37,.36))-vec2(.29,.117);
        float panel = 1.-smoothstep(-a,a,max(uv.x,uv.y));
        panel *= (.23+.77*smoothstep(.006,.006+a,abs(q.x+.46)));
        float slit = 1.-smoothstep(.013,.013+a,abs(q.x+.724));
        float warm = slit*smoothstep(-.45,-.22,q.y)*(1.-smoothstep(.48,.67,q.y));
        float rail = 1.-smoothstep(.012,.012+a,abs(q.y-.62));
        float sky = smoothstep(.14,.95,q.y)*.157;
        float shelf = smoothstep(.36,.8,q.x)*(1.-smoothstep(.02,.02+a,abs(q.y+.12)));
        return (vec3(.73,.86,1.)*(panel+.55*rail+sky) +
            vec3(1.,.605,.31)*(.36*warm+.14*shelf)) * smoothstep(-.35,.23,ray.z);
    }
`;

function clearCoat(material) {
    material.roughness = 0.32;
    material.customProgramCacheKey = () => 'fuse-ceramic';
    material.onBeforeCompile = shader => {
        shader.fragmentShader =
            studio +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
            vec3 gaze = normalize(vViewPosition);
            vec3 card = studioLights(reflect(-gaze, normal),.048);
            float fresnelCoat = pow(1.-saturate(dot(gaze,normal)),3.);
            float copper = smoothstep(.08,.27,diffuseColor.r-diffuseColor.g);
            float porcelain = smoothstep(.24,.61,diffuseColor.g);
            outgoingLight *= mix(vec3(.8,.87,.96),vec3(.97,.984,1.),porcelain);
            outgoingLight += card*(.21+.54*copper+.41*fresnelCoat)*mix(vec3(1.),vec3(1.,.61,.23),copper);
            outgoingLight += .071*fresnelCoat;
            #include <opaque_fragment>`
            );
    };
}

// Pipette's smoked display follows the actual LEDs, including their
// blink scale. Work in visor coordinates for both mesh encodings.
function lightVisor(node, eyes) {
    const material = node.material;
    const packed = node.parent.name === 'pipette_visor';
    const display = new Float32Array(4);
    const origin = eyes.position.y;
    // The exported lights still drive the pose. Draw their emitters
    // beneath the curved glass instead of floating above the surface.
    eyes.visible = false;
    material.roughness = 0.23;
    material.customProgramCacheKey = () => 'fuse-visor';
    material.onBeforeRender = () => {
        display[0] = eyes.position.x;
        display[1] = eyes.position.y - origin - 0.001;
        display[2] = eyes.scale.y;
        display[3] = eyes.userData.vocal ?? 0;
    };
    material.onBeforeCompile = shader => {
        shader.uniforms.display = { value: display };
        shader.uniforms.screenFit = {
            value: packed ? [node.position.x, node.position.y, node.scale.x] : [0, 0, 1],
        };
        shader.vertexShader =
            'varying vec2 panelUV; varying vec3 panelX,panelY; uniform vec3 screenFit;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\npanelUV = position.xy*screenFit.z+screenFit.xy; panelX=normalize(modelViewMatrix[0].xyz); panelY=normalize(modelViewMatrix[1].xyz);'
            );
        shader.fragmentShader =
            studio +
            'varying vec2 panelUV; varying vec3 panelX,panelY; uniform vec4 display;\n' +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
            vec2 d = abs(panelUV - display.xy);
            float radius = length(vec2(d.x-.078,max(0.,d.y-.022*display.z)));
            float halo = exp(-pow2(radius/.032))*(.35+.65*display.z);
            // Use the gradient of the continuous visor, avoiding a kink
            // in the lamp reflection at each ring of the exported lens.
            vec2 q = panelUV/vec2(.228,.154);
            vec2 slope = q*(vec2(.78,.105)+vec2(.13,.28)*q*q);
            vec3 curved = normalize(cross(panelX,panelY)+panelX*slope.x+panelY*slope.y);
            vec3 reflected = reflect(-normalize(vViewPosition),curved);
            vec3 window = studioLights(reflected,.011);
            float edge = 1.-saturate(dot(normal, normalize(vViewPosition)));
            // The inner face of the glass catches a weaker, shifted reflection.
            vec3 inner = studioLights(reflected+panelX*.019-panelY*.013,.021);
            vec3 rim = vec3(.067,.102,.153)*edge*edge;
            outgoingLight += window*(.133+.29*edge) + inner*vec3(.027,.054,.047) + rim;
            float arc = smoothstep(.019,.58,reflected.y)*(1.-smoothstep(.68,.95,reflected.y));
            outgoingLight += vec3(.008,.016,.026)*arc;
            // Edge seal and a fine black matrix under the smoked glass.
            vec2 cell = panelUV*440.;
            float resolved = 1.-smoothstep(.23,.56,max(fwidth(cell.x),fwidth(cell.y)));
            halo *= 1.+.145*resolved*(cos(cell.x*6.283)+cos(cell.y*6.283));
            // Offset the RGB fringe of the inner seal from the face
            // reflection. Resolve individual emitters only at close range.
            vec2 diode = fract(cell+.5)-.5;
            float lattice = 1.-smoothstep(.27,.48,length(diode));
            halo *= 1.+.29*resolved*(lattice-.44);
            vec3 prism = studioLights(reflected+panelX*.026,.014);
            outgoingLight += vec3(prism.r,window.g,inner.b)*(.013+.11*edge);
            float opening = max(.09,display.z);
            vec2 diodePos = vec2(d.x-.078,d.y/opening);
            float lamp = length(vec2(diodePos.x,max(0.,diodePos.y-.022)))-.0158;
            float softness = max(.00048,.56*fwidth(lamp));
            float led = 1.-smoothstep(-softness,softness,lamp);
            float phosphor = 1.-resolved*(.38-.38*lattice);
            outgoingLight += vec3(.79,1.82,.166)*led*phosphor;
            outgoingLight += vec3(.11,.31,.033)*exp(-pow2(max(0.,lamp)/.0045));
            float gasket = length(pow(abs(panelUV/vec2(.229,.163)),vec2(1.57)));
            outgoingLight *= 1.-.69*smoothstep(.907,.976,gasket);
            outgoingLight += vec3(.055,.158,.009)*halo;
            // A short, upturned status line moves with the display.
            vec2 p = panelUV - .55*display.xy;
            float lift = smoothstep(-.013,.01,display.y);
            float width = .022+.009*lift+.004*(1.-display.z);
            float centre = p.y+.051-(3.+11.*lift+3.*(1.-display.z))*pow2(clamp(p.x,-width,width));
            float aperture = display.w*.011*(1.-smoothstep(0.,width,abs(p.x)));
            float smile = length(vec2(max(0.,abs(p.x)-width),abs(centre+.4*aperture)-aperture));
            // The LEDs reflect off the underside of the visor as they move.
            vec2 ghost = panelUV-display.xy+vec2(.002,.012);
            float spill = length(vec2(abs(ghost.x)-.078,max(0.,abs(ghost.y)-.024*display.z)));
            outgoingLight += vec3(.062,.12,.011)*exp(-pow2(spill/.037))*display.z;
            float aa = min(.01,fwidth(smile));
            outgoingLight += vec3(.47,.98,.074)*(1.-smoothstep(.002,.004+aa,smile))*.004/(.004+aa);
            #include <opaque_fragment>`
            );
    };
}

export const lightCrew = root => finish(crewSteps(root));

// Preparing six portraits takes over a second on a phone. Pause between
// strands, triangles and faces so the page stays usable meanwhile.
export function* crewSteps(root, drape, matte) {
    const tile = skinTile();
    const styles = [];
    // Sampled from the neck vertices in the neutral garment. Carry the
    // same warm bounce across the two surfaces below each ear.
    const neck = {
        mira: [82, 39, 23],
        ava: [79, 34, 17],
        nina: [81, 36, 21],
        theo: [85, 42, 26],
        max: [61, 28, 15],
        jules: [58, 28, 15],
    };
    function* prepare(node) {
        const { material, geometry } = node;
        if (!material?.isMeshStandardMaterial) return;
        if (material.name === 'Ceramic shell') return clearCoat(material);
        if (material.name === 'Visor')
            return lightVisor(node, root.getObjectByName('pipette_eyes'));
        if (material.name === 'Cotton and knit') {
            material.roughness = 0.91;
            material.customProgramCacheKey = () => 'fuse-twill';
            material.onBeforeCompile = shader => {
                // Three shares the last compiled uniforms between the
                // rigid and skinned variants of this material. Keep the
                // sampler bound even if an accessory compiles last.
                shader.uniforms.twillTile = { value: tile };
                shader.uniforms.drape = { value: drape };
                shader.uniforms.covered = covered;
                // USE_SKINNING is only defined in the vertex stage.
                if (!shader.skinning) return;
                const fabric = 'varying vec3 pattern; varying vec4 vPanel;\n';
                shader.vertexShader =
                    fabric +
                    'attribute vec4 panel; uniform float covered;\n' +
                    shader.vertexShader.replace(
                        '#include <begin_vertex>',
                        `#include <begin_vertex>
                        pattern = position; vPanel = panel;
                        #ifdef USE_COLOR
                        // The photographs have their own, slimmer neck. Keep
                        // this one inside it, to close the gaps at the edges.
                        float slim = covered*.17*smoothstep(1.475,1.51,position.y)
                            *smoothstep(.03,.06,vColor.r-vColor.b);
                        transformed.xz -= slim*(position.xz+vec2(0.,.005));
                        #endif`
                    );
                shader.fragmentShader =
                    fabric +
                    'uniform sampler2D twillTile, drape; uniform float covered;\n' +
                    developed +
                    shader.fragmentShader
                        .replace(
                            '#include <normal_fragment_maps>',
                            `
                        #include <normal_fragment_maps>
                        // Folds simulated in Blender (graphics/blender/drape.py):
                        // slope around and along the cloth, then exposure.
                        float sideX = abs(pattern.x);
                        float turn = atan(vPanel.x,vPanel.y)*.1591549;
                        // Read across the seam of the unwrapped angle without
                        // selecting its smallest mip.
                        float shifted = fract(turn);
                        vec2 weft = vec2(fwidth(turn)<=fwidth(shifted) ? turn : shifted, vPanel.z);
                        vec3 folds = texture2D(drape,weft).rgb;
                        float fabric = vPanel.w;
                        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
                        vec2 ux = dFdx(weft), uy = dFdy(weft);
                        vec3 east = cross(py,normal)*ux.x+cross(normal,px)*uy.x;
                        vec3 north = cross(py,normal)*ux.y+cross(normal,px)*uy.y;
                        vec2 slope = (folds.xy-.502)*3.7*fabric;
                        normal = normalize(normal-slope.x*normalize(east+1.e-9)*faceDirection
                            -slope.y*normalize(north+1.e-9)*faceDirection);
                        float shade = mix(1.,min(1.08,pow(folds.z*1.32,1.6)),fabric);`
                        )
                        .replace(
                            '#include <opaque_fragment>',
                            `
                    float weave = dot(diffuseColor.rgb,vec3(.22,.67,.11));
                    float nap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.);
                    outgoingLight += diffuseColor.rgb * nap * .06;
                    // The tall windows and the pendant are soft and to one
                    // side. Shape the cloth with them, so an indirectly lit
                    // coat keeps its folds and the turn of the body.
                    vec3 daylight = normalize(mat3(viewMatrix)*vec3(-.45,.72,.34));
                    vec3 side = normalize(cross(vec3(0.,1.,0.),normalize(vViewPosition)));
                    float modelling = .5+.5*dot(normal,normalize(daylight-.42*side));
                    outgoingLight *= mix(.57,1.13,modelling);
                    // Reflect a cool fill on white cotton, preserving the
                    // darker uniform trim, nitrile gloves and skin tones.
                    outgoingLight *= mix(vec3(1.),vec3(.938,.981,1.03),smoothstep(.39,.7,weave));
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
                    float y = pattern.y;
                    float throat = smoothstep(1.47,1.494,y)*smoothstep(.012,.054,diffuseColor.r-diffuseColor.b);
                    outgoingLight *= shade;
                    if (throat > 0.) {
                    float tendon = exp(-pow2((sideX-.025-.37*(y-1.50))/.009));
                    float underJaw = smoothstep(1.468,1.536,y-.44*sideX);
                    // Keep the throat within the face's colour range. The
                    // side tendons emerge from the collar below each ear.
                    vec2 neckUV = vec2(pattern.x+1.2*pattern.z,y+.16*sideX);
                    vec4 throatGrain = texture2D(twillTile,neckUV*27.);
                    float crease = exp(-pow2((y-1.489+.003*sin(74.*pattern.x))/.0014));
                    float textureGain = dot(throatGrain-.5,vec4(.16,.13,-.12,.054));
                    vec3 tone = vec3(1.06,1.02,1.04)*(.89-.34*underJaw+.112*tendon-.086*crease);
                    float lateral = smoothstep(.022,.061,sideX);
                    vec3 reflected = vec3(.067,.036,.025)*lateral*(1.-.48*underJaw);
                    vec3 neckColour = (outgoingLight*tone+reflected)*(1.+textureGain);
                    float nape = (1.-smoothstep(-.021,.008,pattern.z))*
                        smoothstep(1.518,1.582,y-.28*sideX+.004*textureGain);
                    neckColour *= 1.-.57*nape;
                    // Transfer lighting gradually before the two surfaces
                    // intersect. Resolve in the same rest frame as the head.
                    vec3 hinge = (pattern-vec3(0.,1.528,.02))/vec3(.87,.87,.92);
                    float join = smoothstep(-.022,.022,hinge.y+.21*hinge.z);
                    float value = dot(neckColour,vec3(.24,.68,.08));
                    neckColour = mix(neckColour,vec3(value),.19);
                    vec3 bounce = vColor.rgb*vec3(.433,.373,.345);
                    bounce *= (1.-.46*nape)*(1.+.27*textureGain);
                    vec3 underChin = mix(neckColour,bounce,.87*join);
                    // Beside the photographs it shows where the head turns.
                    // Give it their light instead of the lamps of the room.
                    float towards = saturate(dot(normal,normalize(vViewPosition)));
                    vec3 taken = vColor.rgb*(.3+.42*towards)*(1.-.35*underJaw*smoothstep(-.01,.03,pattern.z));
                    underChin = mix(underChin,developed(taken*(1.+textureGain)),covered);
                    outgoingLight = mix(outgoingLight,underChin,throat);
                    }
                    // Stitches down the placket, plus a thin return shadow
                    // inside the edge of the breast pocket.
                    float gauge = fwidth(y);
                    if (pattern.z > .016 && cotton > 0.) {
                    float stitches = 1.-smoothstep(.18,.54,gauge*202.);
                    stitches *= .5+.5*sin(1270.*y);
                    float welt = exp(-pow2((sideX-.011)/.0015))*(1.-smoothstep(1.272,1.305,y));
                    vec2 box = abs(pattern.xy-vec2(-.104,1.227))-vec2(.035,.042);
                    float slit = max(box.x,box.y);
                    float pocket = exp(-pow2((slit-.001)/.004));
                    outgoingLight *= 1.-smoothstep(.016,.072,pattern.z)*cotton*
                        (.33*pocket+.21*welt*(1.-.78*stitches));
                    }
                    // Contact shadow under the chin, behind the lapels
                    // and in the two folds between ribs and arms.
                    float chin = length((pattern-vec3(0.,1.542,.068))/vec3(.092,.066,.095));
                    float seam = length((vec2(abs(pattern.x),pattern.y)-vec2(.17,1.262))/vec2(.063,.162));
                    outgoingLight *= 1. - .56*(1.-smoothstep(.27,1.31,chin))*(1.-smoothstep(1.48,1.52,pattern.y))
                        - .23*(1.-smoothstep(.13,1.,seam));
                    #include <opaque_fragment>`
                        );
            };
            return;
        }
        if (material.name === 'Skin and hair') {
            const frame = node.parent.name.endsWith('_hair') ? node.parent : node;
            const id = frame.name.split('_')[0];
            if (id === 'max' || id === 'nina')
                styles.push(function* () {
                    frame.add(fitLenses(node, id));
                    yield;
                });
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
        yield* fitEyes(node);
        const attach = fitArticulation(node, material.name.split(' ')[0]);
        styles.push(function* () {
            attach();
            const head = node.parent.name.endsWith('_head') ? node.parent : node;
            head.add(yield* groom(node));
            head.add(yield* combHair(node));
            yield;
        });
        material.dermis = tile;
        material.sight = createSight();
        // The view from either side of the front, once it has arrived.
        material.around = {
            map: { value: null },
            turned: { value: new Vector3() },
            cloak: { value: 0 },
        };
        material.matte = matte;
        material.roughness = 0.72;
        material.customProgramCacheKey = () => 'fuse-portrait';
        material.onBeforeCompile = shader => {
            shader.uniforms.neckTint = {
                value: neck[material.name.split(' ')[0]].map(x => x / 255),
            };
            shader.uniforms.headUnits = {
                value: node.parent.name.endsWith('_head') ? 1000 * node.scale.x : 1000,
            };
            shader.uniforms.facialRange = { value: [front, 1 / (front - back)] };
            shader.uniforms.sight = material.sight;
            shader.uniforms.aroundMap = material.around.map;
            shader.uniforms.turned = material.around.turned;
            shader.uniforms.cloak = material.around.cloak;
            shader.uniforms.frame = { value: portraitFrame(material.name.split(' ')[0]) };
            shader.uniforms.lidLead = { value: material.lidLead };
            fitScalp(shader, node);
            shadePortrait(shader, material.name.split(' ')[0], material.dermis);
        };
    }
    function* visit(node) {
        yield* prepare(node);
        yield;
        // Parts added to a parent on the way are already finished.
        const { children } = node;
        for (let i = 0, end = children.length; i < end; i++) yield* visit(children[i]);
    }
    yield* visit(root);
    // Quantization can reorder a face and its locks. Wait for both fits.
    for (const style of styles) {
        yield* style();
        yield;
    }
}
