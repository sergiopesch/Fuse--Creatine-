import * as THREE from 'three';
import { warmer } from './warm.js';

const { lerp, smoothstep, clamp, radToDeg } = THREE.MathUtils;
const { cos, atan, sin, PI } = Math;

// Shots begin at a fraction of their stage, alongside the actual pump, die,
// release switch, scanner and sip. Small lead-ins can vary between batches.
// No edit lands inside the fall, splash or the tasting gesture.
const sequence = {
    brief: [
        [0, 'arrival'],
        [0.49, 'partners'],
    ],
    brew: [
        [0, 'pump'],
        [0.235, 'extraction', 0.036],
        [0.635, 'inlet', 0.05],
    ],
    press: [
        [0, 'press'],
        [0.588, 'imprint', 0.026],
    ],
    release: [
        [0, 'switch'],
        [0.331, 'release', 0.007],
        [0.742, 'courier', 0.048],
    ],
    mix: [
        [0, 'vortex'],
        [0.491, 'dispersion', 0.061],
        [0.817, 'observers', 0.027],
    ],
    analyse: [
        [0, 'pad'],
        [0.407, 'reader', 0.012],
        [0.773, 'analysts', 0.037],
    ],
    taste: [
        [0, 'panel'],
        [0.524, 'sip', 0.042],
    ],
    decide: [
        [0, 'return'],
        [0.324, 'review', 0.027],
        [0.704, 'results', 0.036],
    ],
};
// Stay on the vortex for a slow trial. In quicker trials the observers
// have time to check the tablet before the next line.
const slowMix = sequence.mix.slice(0, 2);
const finale = [
    [0, 'return'],
    [0.273, 'review'],
    [0.56, 'results'],
    [0.823, 'arrival'],
];
const stages = Object.keys(sequence);
const start = ([mark, , latitude = 0], variation) => mark + latitude * variation;

// Height at the plane of focus and the minimum field width are in metres.
// Keeping enough room for both hands on phones matters more than preserving
// the desktop focal length. Perspective still comes from the physical dolly.
function frame(goal, aspect, height, minWidth) {
    goal.fov = radToDeg(2 * atan(Math.max(height, minWidth / aspect) / (2 * goal.distance)));
}

export function createDirector(team) {
    const cast = new Map(team.map(person => [person.id, person]));
    const position = id => cast.get(id).model.position;
    const shot = { lead: null, wide: false, weight: 0, focus: 0, stop: 2, gain: 1 };
    let clock = 0;
    let phase, mode, travel, variation, reverse, ending;

    function advance(dt, experiment, cue) {
        clock += dt;
        const tick = cue?.tick ?? Math.floor(clock / 8.5);
        const stage = cue?.trial?.stage ?? (tick ? stages[1 + ((tick - 1) % 7)] : 'brief');
        const number = cue?.trial?.number ?? Math.ceil(tick / 7);
        phase = clamp(cue?.phase ?? (clock / 8.5) % 1, 0, 1);
        variation = sin(2.4 * Math.max(0, number - 1));
        reverse = number > 0 && number % 2 === 0;
        ending = stage === 'decide' && number === 6;
        const stillMixing = stage === 'mix' && cue?.batch?.seconds > (cue?.duration ?? 8.5) * 0.79;
        const edit = ending ? finale : stillMixing ? slowMix : (sequence[stage] ?? sequence.brief);
        let i = 0;
        while (edit[i + 1] && phase >= start(edit[i + 1], variation)) i++;
        const inPoint = start(edit[i], variation);
        const outPoint = edit[i + 1] ? start(edit[i + 1], variation) : 1;
        const progress = (phase - inPoint) / (outPoint - inPoint);
        // Carry a little camera velocity across each cut.
        travel = lerp(smoothstep(progress, 0, 1), progress, 0.32);
        mode = edit[i][1];

        // The operators keep their attention on the controls. Bring up a
        // soft eye light only on reaction shots, never as a tool is touched.
        const id = cue?.speaker ?? experiment;
        shot.lead = cast.get(id) ?? team[0];
        const reaction = mode === 'partners' || mode === 'analysts' || mode === 'review';
        const glance = 0.14 * smoothstep(Math.abs(phase - 0.5), 0, 0.055);
        shot.weight = reaction
            ? glance * smoothstep(progress, 0, 0.26) * (1 - smoothstep(progress, 0.8, 1))
            : 0;
    }

    function compose(goal, portrait, sample, aspect = lerp(1.7, 0.46, portrait)) {
        const t = travel;
        const p = portrait;
        const u = reverse ? 1 - t : t;
        const v = variation;
        // Lock to the vessel rather than following the wobble of the
        // dissolving specimen. Only the die shot targets the block itself.
        goal.x = mode === 'imprint' ? sample.position.x : 0;
        goal.z = mode === 'imprint' ? sample.position.z : 0;
        goal.offset = lerp(0.04, 0.025, p);
        shot.focus = -0.067;
        shot.stop = 2.2;
        shot.gain = 1;
        switch (mode) {
            case 'arrival': {
                // Bookend the last decision on the opening view, pulling
                // clear of the island so the whole team comes back into view.
                // The short final pullback needs a shorter track on phones.
                const push = ending ? (1 - t) * lerp(1, 0.42, p) : lerp(t, t ** 1.22, p);
                goal.x = lerp(-0.968 - 0.108 * push, -0.59 - 0.961 * push, p);
                goal.y = 1.605 - 0.042 * push;
                goal.z = 0.188 * push * p;
                goal.distance = lerp(4.86 - 0.78 * push, 6.06 - 1.633 * push, p);
                goal.yaw = lerp(0.292 - 0.084 * push, -0.102 + 0.627 * push, p);
                goal.pitch = lerp(0.106 - 0.022 * push, 0.061 + 0.05 * push, p);
                goal.offset = lerp(0.006, 0.024, p);
                const height = lerp(2.98 - 0.55 * push, 5.15 - 1.48 * push, p);
                frame(goal, aspect, height, 2.22 - 0.63 * push);
                shot.stop = 3.2;
                break;
            }
            case 'partners': {
                const theo = position('theo');
                const mira = position('mira');
                const share = lerp(0.415 + 0.092 * t, 0.556 + 0.219 * t, p);
                goal.x = lerp(theo.x, mira.x, share);
                goal.z = lerp(theo.z, mira.z, share);
                goal.y = 1.492 + 0.032 * t;
                goal.distance = lerp(2.33 - 0.147 * t, 2.49 - 0.259 * t, p);
                goal.yaw = lerp(1.012 - 0.211 * t, 0.478 + 0.05 * t, p);
                goal.pitch = 0.136 - 0.065 * t;
                frame(goal, aspect, lerp(1.33 - 0.129 * t, 2.19 - 0.374 * t, p), 0.84);
                // Pull focus from Theo's shoulder to Mira's answer.
                shot.focus =
                    (theo.z - mira.z) * cos(goal.yaw) * (smoothstep(t, 0, 0.48) - share) - 0.08;
                shot.stop = 1.76;
                break;
            }
            case 'pump':
                goal.x = 0.795 + 0.072 * t;
                goal.y = 1.45 - 0.124 * t;
                goal.z = -4.684;
                goal.distance = 1.487 - 0.254 * t;
                goal.yaw = -0.82 - 0.302 * u;
                goal.pitch = 0.209 + 0.136 * t;
                frame(goal, aspect, lerp(1.318 - 0.514 * t, 1.862 - 0.39 * t, p), 0.69);
                break;
            case 'extraction':
                // Chase the pour down to the cup, then match to the streams
                // entering the mixing vessel at the same screen height.
                goal.x = -0.137 + 0.119 * t;
                goal.z = -4.981;
                goal.y = 1.411 - 0.14 * t;
                goal.distance = 1.256 - 0.38 * t;
                goal.yaw = -0.72 + 0.484 * u + v * 0.094;
                goal.pitch = 0.132 + 0.172 * t;
                frame(goal, aspect, lerp(0.766 - 0.385 * t, 1.22 - 0.55 * t, p), 0.302);
                shot.focus = -0.014;
                break;
            case 'inlet':
                goal.y = 1.322 - 0.037 * t;
                goal.distance = 1.778 - 0.304 * t;
                goal.yaw = -0.247 + 0.532 * u;
                goal.pitch = 0.128 + 0.123 * t;
                frame(goal, aspect, lerp(0.322 - 0.134 * t, 0.46 - 0.14 * t, p), 0.141);
                shot.focus = -0.012;
                break;
            case 'press':
                // Keep both tools inside the frame until the powder compacts.
                goal.y = 1.476 - 0.025 * t;
                goal.distance = 1.618 - 0.256 * t;
                goal.yaw = -0.226 + 0.41 * u + v * 0.104;
                goal.pitch = 0.141 - 0.119 * t;
                frame(goal, aspect, lerp(0.258 - 0.155 * t, 0.471 - 0.258 * t, p), 0.091);
                shot.focus = 0;
                shot.stop = 5;
                break;
            case 'imprint':
                goal.y = 1.447 + 0.003 * t;
                goal.distance = 1.49 - 0.164 * t;
                goal.yaw = 0.664 - 0.316 * t + v * 0.122;
                goal.pitch = 0.063 + 0.109 * u;
                frame(goal, aspect, lerp(0.11 - 0.038 * t, 0.293 - 0.114 * t, p), 0.071);
                shot.focus = 0;
                shot.stop = 2.85;
                shot.gain = 0.94;
                break;
            case 'switch':
                // The face gives way to the gloved finger at the trigger.
                goal.x = -1.551 + 0.302 * t;
                goal.y = 1.373 - 0.216 * t;
                goal.z = 0.684;
                goal.distance = 1.523 - 0.518 * t;
                goal.yaw = 0.463 - 0.304 * t + 0.072 * v;
                goal.pitch = 0.117 + 0.449 * t;
                frame(goal, aspect, lerp(1.165 - 0.675 * t, 1.9 - 0.924 * t, p), 0.437);
                shot.focus = -0.014;
                break;
            case 'release': {
                // Anticipate contact, then hold the plane of the meniscus
                // instead of shaking the lens with the moving specimen.
                const fall = smoothstep(phase, 0.322, 0.525);
                goal.y = 1.37 - 0.088 * fall;
                goal.distance = 1.49 - 0.145 * t;
                goal.yaw = 0.209 + 0.472 * u + 0.096 * v;
                goal.pitch = 0.079 + 0.21 * t;
                frame(goal, aspect, lerp(0.401 - 0.19 * t, 0.586 - 0.248 * t, p), 0.154);
                shot.focus = 0;
                shot.gain = 0.951;
                break;
            }
            case 'courier': {
                const robot = position('pipette');
                goal.x = robot.x - 0.09;
                goal.z = robot.z;
                goal.y = 0.589 + 0.122 * t;
                goal.distance = 1.729 - 0.165 * t;
                goal.yaw = -0.49 - 0.263 * u;
                goal.pitch = 0.436 - 0.145 * t;
                frame(goal, aspect, lerp(1.332 - 0.173 * t, 1.979 - 0.273 * t, p), 0.764);
                shot.focus = -0.172;
                break;
            }
            case 'vortex':
                goal.y = 1.278;
                goal.distance = 1.602 - 0.154 * t;
                goal.yaw = -0.18 + 0.644 * u + v * 0.13;
                goal.pitch = 0.202 + 0.283 * t;
                frame(goal, aspect, lerp(0.195 - 0.069 * t, 0.395 - 0.11 * t, p), 0.112);
                shot.focus = 0;
                shot.stop = 3.4;
                break;
            case 'dispersion':
                // Skim the vortex at a different elevation to see the last
                // pieces crossing the liquid surface under the viewing rim.
                goal.y = 1.282;
                goal.distance = 1.347 + 0.191 * t;
                goal.yaw = 0.907 - 0.389 * u;
                goal.pitch = 0.296 - 0.134 * t + v * 0.037;
                frame(goal, aspect, lerp(0.106 + 0.082 * t, 0.243 + 0.08 * t, p), 0.105);
                shot.focus = 0;
                shot.gain = 0.967;
                break;
            case 'observers':
                goal.x = -1.327 - 0.212 * t - 0.092 * p;
                goal.y = 1.456;
                goal.z = 0.11 - 0.095 * p;
                goal.distance = 2.756 - 0.221 * t;
                goal.yaw = 0.808 + 0.135 * u;
                goal.pitch = 0.126;
                frame(goal, aspect, lerp(1.651, 2.196, p), 0.968);
                shot.focus = lerp(-0.071, 0.494, smoothstep(t, 0.08, 0.74));
                shot.stop = 1.54;
                break;
            case 'pad':
                goal.x = 5.133 + 0.328 * t;
                goal.y = 1.399 - 0.172 * t;
                goal.z = -2.456 - 0.083 * t;
                goal.distance = 1.724 - 0.542 * t;
                goal.yaw = -2.462 - 0.24 * u;
                goal.pitch = 0.101 + 0.343 * t;
                frame(goal, aspect, lerp(1.306 - 0.715 * t, 1.959 - 0.785 * t, p), 0.528);
                shot.focus = 0;
                break;
            case 'reader':
                goal.x = 6.105;
                goal.z = -2.78;
                goal.y = 1.507 - 0.096 * t;
                goal.distance = 1.081 - 0.281 * t;
                goal.yaw = -PI / 2 - 0.178 + 0.279 * u;
                goal.pitch = 0.158 + 0.17 * t;
                frame(goal, aspect, lerp(0.932 - 0.476 * t, 1.725 - 0.698 * t, p), 0.469);
                shot.focus = -0.167;
                shot.stop = 2.99;
                shot.gain = 1.13;
                break;
            case 'analysts': {
                const max = position('max');
                const jules = position('jules');
                goal.x = lerp(max.x, jules.x, 0.5);
                goal.y = 1.46 - 0.051 * t;
                goal.z = lerp(max.z, jules.z, 0.51 + 0.075 * t);
                goal.distance = 2.413 - 0.239 * t;
                goal.yaw = lerp(-1.806 + 0.244 * u, -2.297 + 0.112 * u, p);
                goal.pitch = 0.094 + 0.087 * t;
                frame(goal, aspect, lerp(1.268, 2.432, p), 1.11);
                shot.gain = 1.091;
                break;
            }
            case 'panel': {
                const ava = position('ava');
                const nina = position('nina');
                goal.x = lerp(nina.x, ava.x, lerp(0.45 + 0.13 * t, 0.652 + 0.116 * t, p));
                goal.z = lerp(nina.z, ava.z, 0.5);
                goal.y = 1.454 + 0.048 * t;
                goal.distance = 2.516 - 0.281 * t;
                goal.yaw = lerp(-0.11 - 0.287 * u, -0.904 - 0.111 * u, p);
                goal.pitch = 0.126 - 0.061 * t;
                frame(goal, aspect, lerp(1.407 - 0.116 * t, 2.292 - 0.221 * t, p), 0.943);
                shot.focus = lerp(0.066, 0.214, p);
                break;
            }
            case 'sip': {
                const ava = position('ava');
                goal.x = ava.x - lerp(0.171, 0.095, p);
                goal.z = ava.z + 0.09;
                goal.y = 1.612 + 0.026 * sin(t * PI);
                goal.distance = 1.859 - 0.174 * t;
                goal.yaw = -0.433 - 0.298 * u;
                goal.pitch = 0.037 + 0.089 * t;
                frame(goal, aspect, lerp(0.944 - 0.096 * t, 1.527 - 0.142 * t, p), 0.674);
                shot.focus = -0.048;
                shot.gain = 1.128;
                break;
            }
            case 'return': {
                // Lead Nina back from the coffee station to the island.
                const nina = position('nina');
                goal.x = nina.x - 0.042;
                goal.z = nina.z + 0.159;
                goal.y = 1.323 + 0.035 * t;
                goal.distance = 2.44 - 0.242 * t;
                goal.yaw = -1.291 - 0.157 * u;
                goal.pitch = 0.129 - 0.064 * t;
                frame(goal, aspect, lerp(1.601, 2.197, p), 0.984);
                break;
            }
            case 'results':
                // Read the live display from the front of the actual vessel.
                goal.x = 0.225;
                goal.y = 1.124;
                goal.z = 0.64;
                goal.distance = 1.347 - 0.205 * t;
                goal.yaw = 0.291 + 0.142 * u;
                goal.pitch = 0.927 + 0.106 * t;
                frame(goal, aspect, lerp(0.516 - 0.112 * t, 1.153 - 0.149 * t, p), 0.462);
                shot.focus = 0;
                shot.stop = 4;
                break;
            case 'review': {
                const nina = position('nina');
                const mira = position('mira');
                const share = lerp(0.475 + 0.11 * t, 0.361 + 0.069 * t, p);
                goal.x = lerp(nina.x, mira.x, share);
                goal.y = 1.429;
                goal.z = lerp(nina.z, mira.z, share);
                goal.distance = 2.751 - 0.195 * t + 0.316 * p;
                goal.yaw = lerp(-3.008 - 0.158 * u, -3.603 - 0.066 * u, p);
                goal.pitch = 0.127 - 0.052 * t;
                frame(goal, aspect, lerp(1.934 - 0.137 * t, 2.576, p), 1.157);
                shot.focus = lerp(0.379 * t, lerp(-0.568, 0.88, smoothstep(t, 0.157, 0.594)), p);
                shot.gain = 1.08;
                break;
            }
        }
    }

    return {
        shot,
        compose,
        advance,
        reset() {
            clock = 0;
        },
    };
}

// The same depth attachment used for occlusion drives a virtual 24 mm-high
// film gate. Collect light in linear colour before the display tone curve.
// A far pixel cannot pull a sharp foreground silhouette into the blur.
export function createLens(renderer) {
    const buffer = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        depthTexture: new THREE.DepthTexture(1, 1),
        // Wide bokeh reads smaller copies of the frame between its few taps.
        minFilter: THREE.LinearMipmapLinearFilter,
        generateMipmaps: true,
    });
    const uniforms = {
        image: { value: buffer.texture },
        depth: { value: buffer.depthTexture },
        aspect: { value: 1 },
        grade: { value: new THREE.Vector2() },
        clip: { value: new THREE.Vector2() },
        lens: { value: new THREE.Vector2() },
        portrait: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: /* glsl */ `
            varying vec2 coord;
            void main(){
                coord = uv;
                gl_Position = vec4(position.xy,0.0,1.0);
            }`,
        fragmentShader: /* glsl */ `
            uniform sampler2D image, depth;
            uniform vec2 clip, lens, grade;
            uniform float aspect, portrait;
            varying vec2 coord;
            float diopters(vec2 uv) {
                return mix(clip.x, clip.y, texture2D(depth, uv).x);
            }
            void main() {
                float d = diopters(coord);
                float defocus = lens.x * (lens.y - d);
                float radius = min(abs(defocus) - .00065, defocus < 0. ? .005 : mix(.009,.0165,portrait));
                vec3 light = textureLod(image, coord, 0.).rgb;
                if (radius > .0006) {
                    vec2 stepSize = vec2(radius / aspect, radius);
                    vec2 ray = vec2(1., 0.);
                    float weight = 1.;
                    // Small circles of confusion span only a few real texels.
                    // Reserve the full spiral for the wide bokeh of close-ups.
                    float pixels = radius * float(textureSize(image, 0).y);
                    int taps = pixels < 1.5 ? 5 : (pixels < 3. ? 9 : (pixels < 11. ? 16 : 34));
                    float lod = portrait > 0. ? clamp(log2(pixels / 4.5), 0., 2.5) : 0.;
                    for (int i = 0; i < 34; i++) {
                        if (i == taps) break;
                        ray = mat2(-.73737, .67549, -.67549, -.73737) * ray;
                        vec2 uv = coord + stepSize * ray * sqrt((float(i)+1.) / float(taps));
                        float keep = 1. - smoothstep(.04,.15,diopters(uv) - d);
                        light += textureLod(image, uv, lod).rgb * keep;
                        weight += keep;
                    }
                    light /= weight;
                    // A portrait keeps its light on the person.
                    if (defocus > 0.) light *= 1. - .36 * portrait * smoothstep(.002, .012, radius);
                }
                // Neutralise the red cast in low light while retaining the
                // warm window reflections. Work before the display transform.
                float luminance = dot(light, vec3(.2126, .7152, .0722));
                vec3 balance = mix(vec3(.969,1.015,1.083), vec3(1.013,1.,.976),
                                   smoothstep(.035,.58,luminance));
                light *= mix(vec3(1.), balance * grade.x, grade.y);
                vec2 center = coord - .5;
                gl_FragColor = vec4(light * (1. - .42 * dot(center,center)), 1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    return {
        warmer: (scene, camera) => warmer(renderer, scene, camera, buffer),
        prepare: () => warmer(renderer, quad, ortho).finish(),
        render(scene, camera, distance, shot, walking, portrait = 0) {
            const { width, height } = renderer.domElement;
            // Supersampling the half-float surface would allocate hundreds
            // of MB at 4K. High-density displays already have finer pixels.
            const pixels = width * height;
            if (pixels > 3000000 && renderer.capabilities.maxTextureSize < 16384) {
                renderer.render(scene, camera);
                return;
            }
            buffer.samples = pixels <= 1500000 ? 2 : 0;
            // A new size needs its full set of levels, used or not.
            buffer.texture.generateMipmaps =
                portrait > 0 || buffer.width !== width || buffer.height !== height;
            buffer.setSize(width, height);
            const halfGate = shot
                ? lerp(0.012, 0.016, smoothstep(1 - camera.aspect, 0, 0.56))
                : 0.012;
            const focal =
                halfGate / Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2);
            // Keep the aisle and the next instrument in focus when walking.
            // A deeper focal range also skips the bokeh kernel on most pixels.
            // On the working floor the operator and the controls often sit
            // on different planes. Reserve the shallow stop for directed shots.
            // A conversation opens the lens up, as for a studio portrait.
            const stop = walking ? 8 : shot ? (shot.stop ?? 1.65) : 4;
            const aperture = focal / lerp(stop, 0.7, portrait);
            uniforms.portrait.value = portrait;
            const focus = distance + (shot?.focus ?? (camera.fov < 20 ? 0 : -0.06));
            uniforms.lens.value.set(
                Math.min(
                    lerp(0.03, 0.07, portrait),
                    (aperture * focal * distance) / (0.048 * (distance - focal))
                ),
                1 / focus
            );
            uniforms.clip.value.set(1 / camera.near, 1 / camera.far);
            uniforms.grade.value.set(shot?.gain ?? 1, shot ? 1 : 0);
            uniforms.aspect.value = camera.aspect;
            renderer.setRenderTarget(buffer);
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
            renderer.render(quad, ortho);
        },
        dispose() {
            buffer.dispose();
            quad.geometry.dispose();
            material.dispose();
        },
    };
}
