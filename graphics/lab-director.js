import * as THREE from 'three';

const { lerp, smoothstep, clamp, radToDeg } = THREE.MathUtils;
const { cos, atan, sin, PI } = Math;

// Each exchange has two lines. Cut on a change of speaker. Keep rolling on
// the same axis during each line, including when a result takes time to arrive.
// The inserts are motivated by the experiment being discussed.
function coverage(from, to, reply, tick) {
    if (!tick && !reply) return 'arrival';
    if (from === 'theo' && to === 'mira') {
        if (reply) return 'island';
        return tick % 2 ? 'block' : 'portrait';
    }
    if (from === 'ava' && to === 'theo') return reply ? 'espresso' : 'tasting';
    if (from === 'mira' && !reply) return tick % 2 ? 'portrait' : 'block';
    if (from === 'max' && reply) return 'scanner';
    if (reply && to === 'pipette') return 'trolley';
    if (from === 'nina' && to === 'ava' && !reply && !(tick % 2)) return 'espresso';
    return 'portrait';
}

export function createDirector(team) {
    const people = new Map(team.map(person => [person.id, person]));
    const shot = { lead: null, wide: false, weight: 0, focus: 0, stop: 1.8 };
    let clock = 0;
    let travel, mode, reverse, reply;

    function advance(dt, experiment, cue) {
        clock += dt;
        const tick = cue?.tick ?? Math.floor(clock / 8.5);
        const phase = cue?.phase ?? (clock / 8.5) % 1;
        reply = phase >= 0.5;
        const from = cue?.from ?? cue?.lead ?? experiment;
        const to = cue?.to ?? from;
        const id = cue?.speaker ?? (reply ? to : from);
        const progress = clamp(2 * phase - Number(reply), 0, 1);
        travel = 0.28 * progress + 0.72 * smoothstep(progress, 0, 1);
        reverse = tick % 2;
        mode = coverage(from, to, reply, tick);
        shot.lead = people.get(id) ?? people.get(experiment) ?? team[0];
        // Ease the subject's acknowledgement down before a cut. Keep most
        // of their attention on the person or instrument across from them.
        const glance =
            mode === 'portrait' ? 0.3 : mode === 'tasting' || mode === 'island' ? 0.19 : 0;
        shot.weight = glance * smoothstep(progress, 0, 0.19) * (1 - smoothstep(progress, 0.76, 1));
    }

    function compose(goal, portrait, sample, aspect = lerp(1.7, 0.46, portrait)) {
        const t = travel;
        const p = portrait;
        const u = reverse ? 1 - t : t;
        const who = shot.lead;
        const mark = who.model.position;
        // Specify the height of the frame at the subject's plane, in metres.
        // On a phone give hands, props and shoulders enough horizontal room.
        let height, width;
        goal.x = mark.x;
        goal.z = mark.z;
        goal.offset = lerp(0.022, 0.058, p);
        shot.focus = -0.076;
        shot.stop = 1.8;
        switch (mode) {
            case 'arrival':
                // Enter between the brass rim and the people sharing a tablet.
                // On phones pan from the sign and glass to Theo's outstretched hand.
                goal.x = lerp(-0.58 - 0.105 * t, -0.59 - 0.914 * t, p);
                goal.y = 1.605 - 0.042 * t;
                goal.z = 0.188 * t * p;
                goal.distance = lerp(4.86 - 0.78 * t, 6.06 - 1.633 * t, p);
                goal.yaw = lerp(0.354 - 0.082 * t, -0.102 + 0.627 * t, p);
                goal.pitch = lerp(0.106 - 0.022 * t, 0.061 + 0.05 * t, p);
                goal.offset = lerp(0.014, 0.039, p);
                height = lerp(2.98 - 0.55 * t, 5.15 - 1.48 * t, p);
                width = 2.22 - 0.63 * t;
                shot.stop = 3.2;
                break;
            case 'island': {
                const theo = people.get('theo').model.position;
                const mira = people.get('mira').model.position;
                // Start with both people. Transfer focus across the table to
                // Mira as she answers, retaining Theo's shoulder in the near field.
                const share = lerp(0.495 + 0.093 * t, 0.556 + 0.219 * t, p);
                goal.x = lerp(theo.x, mira.x, share);
                goal.z = lerp(theo.z, mira.z, share);
                goal.y = 1.476 + 0.032 * t;
                goal.distance = lerp(2.33 - 0.147 * t, 2.49 - 0.259 * t, p);
                goal.yaw = lerp(1.046 - 0.226 * t, 0.478 + 0.05 * t, p);
                goal.pitch = 0.136 - 0.065 * t;
                height = lerp(1.33 - 0.129 * t, 2.19 - 0.374 * t, p);
                width = 0.84;
                const focalPoint = smoothstep(t, 0, 0.48);
                shot.focus = (theo.z - mira.z) * cos(goal.yaw) * (focalPoint - share) - 0.08;
                break;
            }
            case 'tasting':
                // A two-shot across the tasting counter that moves in for
                // the cup. On narrow screens frame the rim beside her face.
                goal.x -= lerp(0.554 - 0.233 * t, 0.079, p);
                goal.y = 1.445 + 0.068 * t;
                goal.distance = 2.347 - 0.316 * t;
                goal.yaw = lerp(-0.214 - 0.364 * t, -0.603 - 0.22 * t, p);
                goal.pitch = 0.109 + 0.027 * t;
                height = lerp(1.381 - 0.248 * t, 1.951 - 0.221 * t, p);
                width = 0.79;
                shot.focus = lerp(0.035, -0.07, p);
                break;
            case 'block':
                // Follow the embossed face through the inspection light.
                goal.x = sample.position.x;
                goal.z = sample.position.z;
                // Anticipate the release rather than shaking with the liquid.
                goal.y = 1.594 - 0.127 * smoothstep(t, 0.3, 0.67);
                goal.distance = 1.47 - 0.19 * t;
                goal.yaw = 0.355 + 0.413 * u;
                goal.pitch = 0.105 + 0.114 * u;
                height = lerp(0.61 - 0.18 * t, 0.98 - 0.19 * t, p);
                width = 0.36;
                shot.focus = -0.092;
                shot.stop = 2.45;
                break;
            case 'espresso':
                // Stay to the west of the barista as the shot splits into cups.
                goal.x = reply ? -0.35 - 0.17 * u : -0.15 + 0.131 * u;
                goal.z = -4.983;
                goal.y = 1.469 - 0.137 * u;
                goal.distance = 1.36 - 0.37 * u;
                goal.yaw = -0.76 + 0.42 * u;
                goal.pitch = 0.05 + 0.216 * u;
                height = lerp(0.91 - 0.483 * u, 1.34 - 0.625 * u, p);
                width = 0.32;
                shot.focus = -0.024;
                break;
            case 'scanner':
                // The optical reader on the east wall. Descend from its live
                // graph to the bank of rotating vials below the sampling head.
                goal.x = 6.105;
                goal.z = -2.78;
                goal.y = 1.641 - 0.212 * t;
                goal.distance = 1.73 - 0.59 * t;
                goal.yaw = -PI / 2 + (0.5 - t) * 0.53;
                goal.pitch = 0.123 + 0.21 * t;
                height = lerp(1.043 - 0.485 * t, 1.89 - 0.86 * t, p);
                width = 0.48;
                shot.focus = -0.16;
                break;
            case 'trolley':
                // Track Pipette at eye level from the clear side of the aisle.
                goal.y = 0.596 + 0.091 * t;
                goal.distance = 1.83 - 0.19 * t;
                goal.yaw = 0.81 + 0.366 * u;
                goal.pitch = 0.34 - 0.18 * t;
                height = lerp(1.35 - 0.24 * t, 1.93 - 0.28 * t, p);
                width = 0.77;
                break;
            default: {
                const west = who.id === 'max' || who.id === 'jules';
                const north = who.id === 'nina' || who.id === 'ava';
                // Reverse angles from within the same aisle preserve screen
                // direction. Stay just clear of the other person's shoulder.
                const side = who.id === 'max' || who.id === 'nina' ? 1 : -1;
                const sweep = 0.66 + 0.256 * u;
                if (west) goal.yaw = PI / 2 + side * sweep;
                else if (north) goal.yaw = side * sweep;
                else goal.yaw = who.id === 'mira' ? 0.51 + 0.19 * u : 1.26 - 0.24 * u;
                goal.y = who.height - 0.391 + 0.062 * t;
                goal.distance = 2.15 - 0.232 * t;
                goal.pitch = 0.087 + 0.061 * sin(t * PI);
                // Leave space in the direction of the glance.
                const lead = lerp(0.164, 0.045, p) * (1 - 0.32 * t);
                const sign = west ? side : north ? -1 : who.id === 'mira' ? -1 : 1;
                goal.x += lead * sign * cos(goal.yaw);
                goal.z -= lead * sign * sin(goal.yaw);
                height = lerp(1.222 - 0.282 * t, 1.916 - 0.362 * t, p);
                width = 0.716;
                break;
            }
        }
        goal.fov = radToDeg(2 * atan(Math.max(height, width / aspect) / (2 * goal.distance)));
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
    });
    const uniforms = {
        image: { value: buffer.texture },
        depth: { value: buffer.depthTexture },
        aspect: { value: 1 },
        clip: { value: new THREE.Vector2() },
        lens: { value: new THREE.Vector2() },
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
            uniform vec2 clip, lens;
            uniform float aspect;
            varying vec2 coord;
            float diopters(vec2 uv) {
                return mix(clip.x, clip.y, texture2D(depth, uv).x);
            }
            void main() {
                float d = diopters(coord);
                float defocus = lens.x * (lens.y - d);
                float radius = min(abs(defocus) - .00065, defocus < 0. ? .005 : .009);
                vec3 light = texture2D(image, coord).rgb;
                if (radius > .0006) {
                    vec2 stepSize = vec2(radius / aspect, radius);
                    vec2 ray = vec2(1., 0.);
                    float weight = 1.;
                    // Small circles of confusion span only a few real texels.
                    // Reserve the full spiral for the wide bokeh of close-ups.
                    float pixels = radius * float(textureSize(image, 0).y);
                    int taps = pixels < 1.5 ? 5 : (pixels < 3. ? 9 : 16);
                    for (int i = 0; i < 16; i++) {
                        if (i == taps) break;
                        ray = mat2(-.73737, .67549, -.67549, -.73737) * ray;
                        vec2 uv = coord + stepSize * ray * sqrt((float(i)+1.) / float(taps));
                        float keep = 1. - smoothstep(.04,.15,diopters(uv) - d);
                        light += texture2D(image, uv).rgb * keep;
                        weight += keep;
                    }
                    light /= weight;
                }
                vec2 center = coord - .5;
                gl_FragColor = vec4(light * (1. - .42 * dot(center,center)), 1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    return {
        render(scene, camera, distance, shot) {
            const { width, height } = renderer.domElement;
            // Supersampling the half-float surface would allocate hundreds
            // of MB at 4K. High-density displays already have finer pixels.
            const pixels = width * height;
            if (pixels > 3000000 && renderer.capabilities.maxTextureSize < 16384) {
                renderer.render(scene, camera);
                return;
            }
            buffer.samples = pixels <= 1500000 ? 2 : 0;
            buffer.setSize(width, height);
            const focal = 0.012 / Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2);
            const aperture = focal / (shot?.stop ?? 1.65);
            const focus = distance + (shot?.focus ?? -0.06);
            uniforms.lens.value.set(
                Math.min(0.03, (aperture * focal * distance) / (0.048 * (distance - focal))),
                1 / focus
            );
            uniforms.clip.value.set(1 / camera.near, 1 / camera.far);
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
