import * as THREE from 'three';

const { lerp, smoothstep } = THREE.MathUtils;
const { sin, PI } = Math;

// Three 8.5 second experiments per take. The camera has its own playhead so
// a slow response, a pause or a manual step can never cut to another shot.
const TAKE = 25.5;
const angles = {
    theo: 0.62,
    mira: 0.77,
    max: 0.99,
    jules: 1.14,
    ava: -0.86,
    nina: -0.92,
    pipette: 0.33,
};

export function createDirector(team) {
    let time = 0,
        lead;
    const shot = { weight: 0, lead: null, wide: true };

    function advance(dt, experiment) {
        time = (time + dt) % TAKE;
        // Commit to the person in frame until the camera clears their bench.
        if (time - dt < 9 || !lead) {
            lead = team.find(agent => agent.id === experiment) ?? team[0];
        }
        shot.lead = lead;
        shot.weight = smoothstep(time, 9, 13.25) * (1 - smoothstep(time, 16, 20.75));
        shot.wide = time < 4.7 || time > 23;
    }

    function compose(goal, portrait, sample) {
        // Start and finish with the same velocity. Keep the whole room in
        // frame for the first three seconds, then dolly up to the glass.
        const phase = (time * 2 * PI) / TAKE;
        const close = smoothstep(time, 3.2, 7.9) * (1 - smoothstep(time, 18.2, 25.25));
        const focus = shot.weight;
        const robot = lead.id === 'pipette';
        const position = lead.model.position;
        const height = robot ? 0.71 : lead.height - 0.394;
        const swing = sin(phase);
        const arc = sin(phase - PI * 0.65);
        const crossing = sin(focus * PI);
        const right = lead.id === 'ava';
        const left = lead.id === 'nina';
        const west = lead.id === 'max' || lead.id === 'jules';

        // Interpolate the subject and lens independently. Arc past the side
        // of the chamber when the scientist is at the espresso machine, and
        // crane above the nearer researchers when crossing the west benches.
        goal.x =
            lerp(goal.x * (1 - close), position.x, focus) +
            (right ? 0.32 : left ? -0.79 : 0) * crossing;
        goal.y = lerp(lerp(goal.y, sample.position.y + 0.022, close), height, focus);
        goal.z = lerp(goal.z * (1 - close), position.z, focus) + (west ? 0.64 * crossing : 0);
        goal.distance =
            lerp(
                lerp(goal.distance + 0.17 * swing, lerp(1.92, 2.45, portrait), close),
                (robot ? 1.94 : 2.39) + portrait * 0.51 - 0.12 * arc,
                focus
            ) +
            0.39 * crossing;
        goal.yaw =
            lerp(
                lerp(goal.yaw - 0.13 * swing, 0.385 - 0.29 * arc, close),
                angles[lead.id] + 0.18 * swing,
                focus
            ) +
            (right ? 0.337 : left ? -0.21 : 0) * crossing;
        goal.pitch =
            lerp(
                lerp(goal.pitch + 0.038 * swing, 0.145 + 0.036 * arc, close),
                robot ? 0.24 : 0.094 + 0.044 * swing,
                focus
            ) +
            (west ? 0.44 : left ? 0.29 : 0.12) * crossing;
        goal.fov =
            lerp(lerp(goal.fov, lerp(30, 45, portrait), close), lerp(31, 46, portrait), focus) +
            9 * crossing;
        goal.offset =
            lerp(0.015 * close, lerp(0.035, -0.032, portrait), focus) -
            (left || west ? 0.121 : 0.048) * crossing;
    }

    return {
        shot,
        compose,
        advance,
        reset() {
            time = 0;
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
        render(scene, camera, distance) {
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
            const aperture = focal / 1.65;
            uniforms.lens.value.set(
                Math.min(0.03, (aperture * focal * distance) / (0.048 * (distance - focal))),
                1 / (distance - 0.06)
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
