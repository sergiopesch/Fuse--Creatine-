import { useCompactLighting, createBackdrop } from './lab-lighting.js';
import { createWalk } from './lab-walk.js';
import * as THREE from 'three';
import { loadBlock, loadTeam } from './models.js';
import { createDirector, createLens } from './lab-director.js';
import { buildRoom } from './lab-room.js';
import { batchTeam, createScientist, stationIds } from './lab-motion.js';

const { clamp, lerp, smoothstep, radToDeg } = THREE.MathUtils;
const { sin, cos } = Math;
// An oblique, eye-level establishing shot with the island in the foreground.
const HOME_YAW = 0.452;
const HOME_PITCH = 0.081;
const focusYaw = {
    theo: 0.46,
    mira: 0.67,
    pipette: 0.34,
    ava: -0.72,
    nina: -0.98,
    jules: -0.78,
    max: -0.52,
};

// A warm terminator around cheekbones, ears and the jaw. Approximate diffuse
// wrap from the window in the existing material pass. Keep eye glints,
// hair and lab coats on their own, unmodified BRDFs.
function lightFaces(root) {
    root.traverse(node => {
        const material = node.material;
        if (!material?.isMeshStandardMaterial || !material.name.endsWith(' complexion')) return;
        // The source portraits already carry studio contrast. Soften the
        // baked shadows in linear space before applying the moving key.
        material.customProgramCacheKey = () => 'fuse-complexion-2';
        material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader
                .replace(
                    '#include <map_fragment>',
                    `
                #include <map_fragment>
                diffuseColor.rgb = pow(max(diffuseColor.rgb,vec3(0.0001)),vec3(.86));
                `
                )
                .replace(
                    '#include <opaque_fragment>',
                    `#if NUM_DIR_LIGHTS > 0
                    float sun = dot(normal, directionalLights[0].direction);
                    float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
                    float wrap = 1.0 - smoothstep(0.0, 0.65, abs(sun + 0.07));
                    vec3 bounce = diffuseColor.rgb * vec3(0.85, 0.36, 0.24);
                    vec3 fill = vec3(.145,.133,.122) * diffuseColor.rgb;
                    outgoingLight += fill + bounce * (0.05 + 0.21 * wrap + 0.14 * edge * edge);
                #endif
                #include <opaque_fragment>`
                );
        };
    });
}

export async function mountLab(canvas, labels, onLoss) {
    // A label-free mount is the homepage establishing shot. It never starts a
    // simulation, captures input or runs a timer. The page supplies both clocks.
    const preview = !labels;
    let approach = 0;
    const context = canvas.getContext('webgl2', {
        // The cinematic target supplies its own multisampling. The final
        // fullscreen composite never benefits from another MSAA resolve.
        antialias: preview,
        alpha: false,
        powerPreference: 'low-power',
    });
    if (!context) throw new Error('WebGL2 unavailable');
    const renderer = new THREE.WebGLRenderer({ canvas, context });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.055, 100);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const software =
        !!info &&
        /swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
    if (preview && software) {
        renderer.dispose();
        return null;
    }
    // Begin both network reads before the procedural room is assembled.
    const actors = loadTeam();
    const mineral = loadBlock().catch(() => null);
    const room = buildRoom(scene, software, preview ? stationIds.length : labels.length);
    let gltf, block;
    try {
        [gltf, block] = await Promise.all([actors, mineral, scene.userData.skylineReady]);
    } catch (error) {
        renderer.dispose();
        throw error;
    }
    if (block) room.setBlock(block.scene);
    lightFaces(gltf.scene);
    const ids = preview ? stationIds : labels.map(label => label.dataset.agent);
    const models = ids.map(id => gltf.scene.getObjectByName(id));
    if (models.some(node => !node)) {
        renderer.dispose();
        throw new Error('Incomplete lab team');
    }
    const team = models.map((model, i) => {
        scene.add(model);
        return createScientist(model, room, ids[i], i);
    });
    if (renderer.extensions.has('WEBGL_multi_draw')) batchTeam(scene, models);
    if (software) {
        renderer.shadowMap.type = THREE.BasicShadowMap;
        useCompactLighting(scene);
    }
    const backdrop =
        software && context.getExtension('EXT_color_buffer_float')
            ? createBackdrop(renderer, scene)
            : null;
    const composition = preview
        ? []
        : team.map((agent, i) => ({
              agent,
              label: labels[i],
              point: new THREE.Vector3(),
          }));
    const occupied = [];
    const director = createDirector(team);
    const lens =
        !software && !preview && context.getExtension('EXT_color_buffer_float')
            ? createLens(renderer)
            : null;
    const soundButton = preview ? null : document.getElementById('sound');
    const source = new THREE.Vector3();
    let lastMix = -1000;
    function mix(now) {
        if (now - lastMix < 75 || soundButton?.getAttribute('aria-pressed') !== 'true') return;
        lastMix = now;
        source
            .set(room.sound.x ?? 0, 1.42, room.sound.z ?? 0)
            .applyMatrix4(camera.matrixWorldInverse);
        const distance = Math.max(0.01, source.length());
        const pan = clamp(source.x / distance, -0.92, 0.92);
        const level =
            room.sound.manual || (running && !motion.matches) ? Math.min(1, 1.86 / distance) : 0;
        // Keep speech prominent in cuts. In Walk, attenuate and turn with the speaker.
        const talker = team.find(agent => agent.id === frameCue?.speaker);
        let voicePan = 0,
            presence = 1;
        if (talker) {
            source.copy(talker.model.position);
            source.y += talker.height - 0.14;
            source.applyMatrix4(camera.matrixWorldInverse);
            const d = Math.max(0.01, source.length());
            voicePan = clamp(source.x / d, -0.93, 0.93) * (mode === 'walk' ? 0.8 : 0.28);
            if (mode === 'walk') presence = clamp(2.25 / d, 0.22, 1);
        }
        canvas.dispatchEvent(
            new CustomEvent('labmix', { detail: { pan, level, voicePan, presence, ...room.sound } })
        );
    }
    let captured = null;
    const look = new THREE.Vector3();
    let active = true,
        visible = true,
        running = false,
        lost = false;
    let frame = 0,
        previous = 0,
        time = 0,
        dirty = true,
        lastTick = -1;
    let experiment,
        cue = null,
        selected = team[0],
        target;
    let frameCue = null;
    let yaw = HOME_YAW,
        pitch = HOME_PITCH,
        zoom = 1,
        mode = 'home';
    let moving,
        travel,
        drifting = false;
    // Give high-density displays the full 4K frame. If a GPU struggles during
    // continuous motion, reduce its pixel budget until the simulation pauses.
    const uhd = 3840 * 2160;
    let motionBudget = preview ? 1650000 : software ? 418000 : uhd;
    let slowFrames = 0;
    let renderedTime;
    const pose = { x: 0, y: 0, z: 0, distance: 0, yaw, pitch, offset: 0, fov: 0 };
    const goal = { ...pose };
    let started = false;
    const attention = new Map();
    // Soft portrait bounce follows a selected scientist into the shadow of a shelf.
    const bounce = new THREE.PointLight(0xffeee0, 0, 3.9, 2);
    scene.add(bounce);

    function schedule() {
        if (!frame && active && !lost && visible && !document.hidden)
            frame = requestAnimationFrame(draw);
    }
    function invalidate() {
        dirty = true;
        if (!preview) schedule();
    }
    function destination() {
        const aspect = camera.aspect;
        const portrait = smoothstep(1.35 - aspect, 0, 0.82);
        if (captured) {
            // Continue a manual orbit from the exact frame the visitor grabbed.
            Object.assign(goal, captured, { yaw, pitch });
            return;
        }
        const high = smoothstep(pitch, 0.28, 1.26);
        const horizon = clamp(2 * Math.atan(0.635 / aspect), 0.525, 0.815);
        const centered = target?.model.position;
        const isBot = target?.id === 'pipette';
        const distance = lerp(6.23, Math.max(13.6, 11.8 / aspect), high);
        const detailSize = lerp(isBot ? 1.81 : 2.76, isBot ? 2.88 : 3.8, portrait);
        const close = smoothstep(zoom, 1, 2.12);
        goal.x = centered ? centered.x : lerp(-0.21 - 0.77 * portrait, 0, high);
        goal.z = centered ? centered.z : lerp(-0.15, -0.74, high);
        goal.y = centered
            ? lerp(isBot ? 0.68 : 1.32, isBot ? 0.825 : target.height - 0.168, close)
            : lerp(1.62, 0.68, high);
        // Keep the lens on the aisle side of the worktop. At higher angles,
        // allow a wider sweep once the lens has cleared the instruments.
        const span = target ? 1.49 : lerp(0.918, 1.49, high);
        const nearWall = lerp(0.08, span, high);
        goal.yaw = clamp(
            yaw,
            centered?.x < -3.6 ? -nearWall : -span,
            centered?.x > 3.6 ? nearWall : span
        );
        goal.pitch = pitch;
        goal.distance = centered ? detailSize : distance;
        goal.offset = centered ? lerp(0.079, 0.1, portrait) * (1 - 0.47 * close) : 0;
        const normalFov = lerp(horizon, 0.91, portrait);
        goal.fov = radToDeg(lerp(normalFov, centered ? normalFov : 0.82, high));
        if (preview) {
            // Start under the brass ring. The matching shot is centred at
            // (50%, 16%) at 43% scroll, with an outer diameter of 48vh or
            // 75vw on phones. Then peel away into the aisle, moving the bench
            // clear of the copy on the left. No elapsed time affects framing.
            const reveal = smoothstep(approach, 0, 0.29);
            const pull = smoothstep(approach, 0.29, 0.43);
            const aisle = smoothstep(approach, 0.43, 1);
            const distanceToLamp = lerp(3.72, 6.23, pull);
            // Dolly zoom. Hold the projected width of the 2.166 m ring
            // through the beaker dissolve while the room recedes behind it.
            const radius = 1.083;
            const pitchAtMatch = lerp(-0.047, -0.218, pull);
            const tangentDistance = Math.sqrt(
                distanceToLamp ** 2 - (radius * cos(pitchAtMatch)) ** 2
            );
            const match = 2 * Math.atan(radius / (tangentDistance * Math.min(0.48, 0.75 * aspect)));
            goal.x = lerp(-0.64, -0.88, portrait) * smoothstep(approach, 0.43, 0.68);
            goal.z = -0.21 * aisle;
            goal.y = 3.15 - 0.23 * aisle;
            goal.distance = lerp(1.58, distanceToLamp, reveal) - 0.42 * aisle;
            // On narrow screens reveal the wall sign through the gap between
            // the ring and the island before panning to the bench on the left.
            goal.yaw =
                lerp(-0.31, HOME_YAW * (1 - portrait) - 0.31 * (1 - pull), reveal) +
                lerp(0.22, 0.55, portrait) * aisle;
            goal.pitch = lerp(-0.79, pitchAtMatch, reveal) + 0.032 * aisle;
            goal.offset = lerp(0.341, 0.338, pull) * reveal + lerp(0.02, 0.05, portrait) * aisle;
            goal.fov = lerp(lerp(47, 64, portrait), radToDeg(match), reveal) - 3 * aisle;
        }
        if (mode === 'tour') director.compose(goal, portrait, room.sample, camera.aspect);
        if (mode === 'sample') {
            Object.assign(goal, {
                x: 0,
                y: 1.505,
                z: 0,
                pitch: 0.213,
                yaw: 0.35,
                distance: lerp(2.05, 2.72, portrait),
                fov: radToDeg(lerp(0.66, 0.96, portrait)),
                offset: lerp(0.135, 0.11, portrait),
            });
        }
        if (mode === 'close') goal.fov *= 0.74;
        if (mode === 'home' && running && !motion.matches) {
            // Very slow lateral dolly instead of continuous automatic rotation.
            goal.yaw += sin(time * 0.125) * 0.034;
            goal.pitch += sin(time * 0.17) * 0.008;
        }
    }
    function stageCamera(now) {
        destination();
        if (!started || motion.matches) moving = null;
        const t = moving ? smoothstep(now - moving.start, 0, moving.duration) : 1;
        for (const key in goal)
            pose[key] = moving ? lerp(moving.from[key], goal[key], t) : goal[key];
        if (t === 1) {
            moving = null;
            if (canvas.dataset.moving) delete canvas.dataset.moving;
        }
        started = true;
        const elevation = pose.pitch;
        const forward = pose.distance * cos(elevation);
        look.set(pose.x, pose.y, pose.z);
        camera.position
            .set(forward * sin(pose.yaw), pose.distance * sin(elevation), forward * cos(pose.yaw))
            .add(look);
        if (target && !moving && elevation < 0.55) {
            // Keep a close orbit in the room, including along the work surfaces.
            camera.position.x = clamp(camera.position.x, -5.31, 5.31);
            camera.position.z = Math.max(-4.54, camera.position.z);
        }
        // Pass over the crystal housing when crossing from one aisle to another.
        const clearance =
            1 - smoothstep(Math.hypot(camera.position.x, camera.position.z), 0.67, 1.65);
        camera.position.y = Math.max(camera.position.y, 2.22 * clearance);
        camera.lookAt(look);
        camera.fov = pose.fov;
        camera.zoom = lerp(travel ?? zoom, zoom, t);
        if (!moving) travel = null;
        camera.updateProjectionMatrix();
        camera.projectionMatrix.elements[9] = -2 * pose.offset;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        camera.updateMatrixWorld();
    }
    function positionLabels(width, height) {
        if (target || mode === 'sample' || mode === 'tour' || mode === 'walk') {
            for (const { label } of composition) {
                if (!label.hidden) label.hidden = true;
            }
            return;
        }
        for (const slot of composition) {
            const { agent, point } = slot;
            point.copy(agent.model.position);
            point.y += agent.height + 0.084;
            point.project(camera);
        }
        // On shallow angles a bench can appear behind another worker. Prefer
        // the nearer label instead of covering a face with a second button.
        composition.sort((a, b) => a.point.z - b.point.z);
        occupied.length = 0;
        for (const { label, point } of composition) {
            const x = 0.5 + 0.5 * point.x;
            const y = 0.5 - 0.5 * point.y;
            const hidden =
                point.z < 0 ||
                point.z > 1 ||
                x < 0.024 ||
                x > 0.976 ||
                y < 0.03 ||
                y > 0.89 ||
                occupied.some(
                    p =>
                        Math.abs(p.x - point.x) * width < 104 &&
                        Math.abs(p.y - point.y) * height < 56
                );
            if (label.hidden !== hidden) label.hidden = hidden;
            if (hidden) continue;
            occupied.push(point);
            label.style.setProperty('--scene-x', clamp(100 * x, 4, 96).toFixed(2) + '%');
            label.style.setProperty('--scene-y', clamp(100 * y, 5, 94).toFixed(2) + '%');
        }
    }
    function draw(now, travelling = false) {
        frame = 0;
        if (!active || lost || !visible || document.hidden) return;
        const walking = mode === 'walk';
        const animate = running && !motion.matches;
        const fps = software ? (moving || walking ? 22 : 15) : moving || walking ? 60 : 32;
        if (!dirty && now - previous < 1000 / fps - 1) {
            schedule();
            return;
        }
        const width = canvas.clientWidth,
            height = canvas.clientHeight;
        if (!width || !height) return;
        const elapsed = previous ? (now - previous) * 0.001 : 0;
        const dt = animate ? clamp(elapsed, 0, 0.38) : 0;
        const transitioning = moving && !motion.matches && now - moving.start < moving.duration;
        // Never count an idle interval as a slow frame. A struggling GPU
        // should recover during the opening shot, before the first dolly.
        const minimum = preview ? 512000 : software ? 225000 : 960000;
        const pixels = canvas.width * canvas.height;
        if (
            elapsed > 0 &&
            (animate || ((walking || travelling || transitioning || drifting) && elapsed < 0.32)) &&
            pixels > 1.06 * minimum
        ) {
            const late = elapsed > (software ? 0.12 : 0.053);
            slowFrames = Math.max(0, slowFrames + (late ? 1 : -1));
            if (slowFrames >= (software || walking ? 3 : 6)) {
                motionBudget = Math.max(minimum, Math.floor(pixels * 0.62));
                slowFrames = 0;
            }
        }
        // Commit one resize for the latest viewport and input state. Pausing
        // or releasing an orbit restores a full-resolution still in place.
        resize(width, height, preview || animate || transitioning || drifting || walking);
        previous = now;
        // Take one reading for the entire frame. A late network response holds
        // the final pose and never desynchronises the trolley from the camera.
        if (cue) {
            const phase = cue.phase;
            frameCue.phase = phase;
            if (cue.jaw) {
                // The voice envelope is sampled at 25 Hz. Read it on the same
                // clock as the shot, even on mute and when frames are dropped.
                const pos = Math.min(cue.jaw.length - 1, phase * cue.duration * 25);
                const i = Math.floor(pos);
                frameCue.vocal =
                    lerp(parseInt(cue.jaw[i], 16), parseInt(cue.jaw[i + 1] || '0', 16), pos - i) /
                    15;
            }
            frameCue.speaker = phase < 0.5 ? cue.from : cue.to;
            frameCue.listener = phase < 0.5 ? cue.to : cue.from;
            time = (cue.tick + (motion.matches ? 0 : phase)) * cue.duration;
        }
        const guiding = mode === 'tour';
        if (guiding) director.advance(dt, experiment, frameCue);
        dirty = false;
        const progress =
            moving && !motion.matches ? smoothstep(now - moving.start, 0, moving.duration) : 1;
        let fill = 0;
        for (const agent of team) {
            const weight = lerp(
                moving?.attention.get(agent) ?? 0,
                agent === target
                    ? 1
                    : guiding && director.shot.lead === agent
                      ? director.shot.weight
                      : 0,
                progress
            );
            fill += weight;
            if (renderedTime === time && weight === attention.get(agent) && !guiding) continue;
            attention.set(agent, weight);
            agent.pose(
                time,
                frameCue?.speaker === agent.id,
                agent.id === experiment,
                weight,
                guiding ? pose.yaw : focusYaw[agent.id],
                frameCue,
                walking && animate ? camera.position : null
            );
        }
        renderedTime = time;
        let takingStep = false;
        if (walking) {
            takingStep = walk.move(Math.min(elapsed || 1 / 60, 0.1), motion.matches);
            walk.project(camera, look, frameCue);
        } else stageCamera(now);
        bounce.intensity = fill * 3.4;
        bounce.position.copy(camera.position).lerp(look, 0.34);
        bounce.position.y += 0.34;
        room.update?.(time, camera, renderer, frameCue);
        if (lens)
            lens.render(
                scene,
                camera,
                look.distanceTo(camera.position),
                guiding ? director.shot : null,
                walking
            );
        else if (backdrop) backdrop.render(camera);
        else renderer.render(scene, camera);
        if (!preview) {
            positionLabels(width, height);
            mix(now);
        }
        if (animate || moving || takingStep) schedule();
    }
    function resize(w, h, dynamic) {
        // Keep a sharper still when paused, but avoid allocating 4K colour,
        // depth and multisample buffers for the first step on high-DPI phones.
        const pixels = dynamic
            ? Math.min(motionBudget, mode === 'walk' ? 2350000 : uhd)
            : software
              ? 1570000
              : uhd;
        const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(pixels / (w * h)));
        if (
            canvas.width === Math.round(w * dpr) &&
            canvas.height === Math.round(h * dpr) &&
            camera.aspect === w / h
        )
            return;
        renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
        camera.aspect = w / h;
    }
    function publish() {
        if (canvas.dataset.camera !== mode) {
            canvas.dataset.camera = mode;
            canvas.dispatchEvent(new CustomEvent('labcamera', { detail: { mode } }));
        }
        canvas.dataset.zoom = zoom.toFixed(2);
        if (target) canvas.dataset.focusAgent = target.id;
        else delete canvas.dataset.focusAgent;
        invalidate();
    }
    function reset() {
        target = null;
        yaw = HOME_YAW;
        pitch = HOME_PITCH;
        zoom = 1;
    }
    function takeControl() {
        if (!started) return;
        captured = { ...pose };
        yaw = pose.yaw;
        pitch = pose.pitch;
        zoom = camera.zoom;
        mode = target ? 'focus' : 'orbit';
    }
    function view(action, agentId, factor) {
        if (action === 'tour' && motion.matches) return;
        const leavingWalk = mode === 'walk';
        if (leavingWalk) {
            if (['left', 'right', 'minus', 'plus'].includes(action)) return;
            walk.leave();
        }
        const zooming = action === 'plus' || action === 'minus';
        if (zooming || action === 'left' || action === 'right') {
            if (mode === 'tour') takeControl();
        } else captured = null;
        switch (action) {
            case 'walk':
                reset();
                moving = travel = null;
                delete canvas.dataset.moving;
                mode = 'walk';
                walk.enter();
                publish();
                return;
            case 'tour':
                reset();
                director.reset();
                mode = 'tour';
                break;
            case 'focus':
                target = team.find(agent => agent.id === agentId) || selected;
                mode = 'focus';
                yaw = focusYaw[target.id];
                pitch = target.id === 'pipette' ? 0.215 : 0.13;
                zoom = camera.aspect < 1 ? 1.81 : 1.72;
                break;
            case 'overhead':
                reset();
                mode = 'overhead';
                yaw = 0.015;
                pitch = 1.376;
                break;
            case 'sample':
            case 'close':
            case 'home':
                reset();
                mode = action;
                break;
            case 'left':
            case 'right':
                if (!target) mode = 'orbit';
                yaw += (action === 'left' ? -1 : 1) * 0.22;
                if (!captured) yaw = clamp(yaw, -1.49, 1.49);
                break;
            case 'plus':
            case 'minus':
                zoom = clamp(zoom * (factor ?? (action === 'plus' ? 1.28 : 1 / 1.28)), 0.71, 2.6);
                break;
            default:
                return;
        }
        if (!motion.matches && started && !leavingWalk) {
            moving = {
                from: { ...pose },
                attention: new Map(attention),
                start: performance.now(),
                duration: factor ? 140 : zooming ? 325 : 890,
            };
            travel = camera.zoom;
            canvas.dataset.moving = 'true';
        }
        publish();
    }
    const events = new AbortController();
    const options = { signal: events.signal };
    if (preview) {
        canvas.addEventListener(
            'webglcontextlost',
            () => {
                lost = true;
                cancelAnimationFrame(frame);
                renderer.dispose();
                onLoss();
            },
            { once: true }
        );
        // Start shader compilation as the section approaches the viewport.
        // The photo remains visible until the first seek supplies a frame.
        if (context.getExtension('KHR_parallel_shader_compile')) {
            await renderer.compileAsync(scene, camera);
            if (lost) return null;
        }
        return {
            seek(position, elapsedSeconds) {
                // The homepage owns the preference, including its explicit
                // motion override. It never seeks a reduced-motion preview.
                if (lost || document.hidden) return;
                const now = performance.now();
                const next = clamp(position, 0, 1);
                // A single page RAF owns the scroll and idle timing. Draw
                // immediately during travel, cap idle movement to 20 fps.
                const travelling = next !== approach;
                if (started && !travelling && now - previous < 50) return;
                approach = next;
                time = elapsedSeconds ?? 9 * approach;
                dirty = true;
                draw(now, travelling);
            },
        };
    }
    const walk = createWalk(canvas, team, labels, invalidate, events.signal);
    const pointers = new Map();
    let drag;
    function gesture() {
        const [a, b] = pointers.values();
        if (!a) return;
        if (mode === 'walk') walk.begin(a);
        drag = {
            x: a.x,
            y: a.y,
            yaw,
            pitch,
            zoom,
            gap: b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0,
        };
    }
    canvas.addEventListener(
        'pointerdown',
        event => {
            if (event.button !== 0 || pointers.size > 1) return;
            canvas.setPointerCapture(event.pointerId);
            pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            drifting = pointers.size > 1;
            gesture();
        },
        options
    );
    canvas.addEventListener(
        'pointermove',
        event => {
            const point = pointers.get(event.pointerId);
            if (!point) return;
            point.x = event.clientX;
            point.y = event.clientY;
            const [a, b] = pointers.values();
            const dx = a.x - drag.x,
                dy = a.y - drag.y;
            if (!drifting && Math.hypot(dx, dy) < 5) return;
            drifting = true;
            if (mode === 'walk') return walk.lookAt(a);
            if (mode === 'tour' || moving) {
                takeControl();
                drag.yaw = yaw;
                drag.pitch = pitch;
                drag.zoom = zoom;
            }
            moving = null;
            travel = null;
            if (b) {
                zoom = clamp((drag.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / drag.gap, 0.71, 2.6);
            } else {
                mode = target ? 'focus' : 'orbit';
                yaw = drag.yaw - (2.6 * dx) / canvas.clientWidth;
                if (!captured) yaw = clamp(yaw, -1.49, 1.49);
                pitch = clamp(
                    drag.pitch + (1.66 * dy) / canvas.clientHeight,
                    captured ? -0.34 : 0.046,
                    1.445
                );
            }
            publish();
        },
        options
    );
    const raycaster = new THREE.Raycaster();
    raycaster.layers.enable(1); // Original joints of multi-draw rigs.
    const pointer = new THREE.Vector2();
    const chamber = new THREE.Box3(
        new THREE.Vector3(-0.49, 1.04, -0.49),
        new THREE.Vector3(0.49, 2.05, 0.49)
    );
    const hitPoint = new THREE.Vector3();
    canvas.addEventListener(
        'pointerup',
        event => {
            if (!pointers.has(event.pointerId) || drifting || pointers.size !== 1) return;
            const rect = canvas.getBoundingClientRect();
            pointer.set(
                ((event.clientX - rect.left) * 2) / rect.width - 1,
                1 - ((event.clientY - rect.top) * 2) / rect.height
            );
            raycaster.setFromCamera(pointer, camera);
            const hit = raycaster.intersectObjects(models, true)[0];
            if (
                raycaster.ray.intersectBox(chamber, hitPoint) &&
                (!hit || hit.distance > hitPoint.distanceTo(camera.position))
            ) {
                canvas.dispatchEvent(new Event('labinspect'));
                return;
            }
            if (!hit) return;
            let root = hit.object;
            while (root.parent !== scene && root.parent) root = root.parent;
            labels[models.indexOf(root)]?.click();
        },
        options
    );
    canvas.addEventListener(
        'lostpointercapture',
        event => {
            pointers.delete(event.pointerId);
            if (!pointers.size && drifting) {
                drifting = false;
                invalidate();
            }
            gesture();
        },
        options
    );
    canvas.addEventListener(
        'wheel',
        event => {
            if (mode === 'walk' || event.ctrlKey || event.metaKey || !event.deltaY) return;
            event.preventDefault();
            // Trackpads can emit dozens of fractional pixel deltas. Match
            // wheel detents to the button zoom without magnifying each tick.
            const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 100 : 1;
            const steps = clamp((-event.deltaY * unit) / 100, -1, 1);
            if ((zoom >= 2.6 && steps > 0) || (zoom <= 0.71 && steps < 0)) return;
            view(steps > 0 ? 'plus' : 'minus', undefined, 1.28 ** steps);
        },
        { ...options, passive: false }
    );
    const resizeObserver = new ResizeObserver(invalidate);
    resizeObserver.observe(canvas);
    const observer = new IntersectionObserver(([entry]) => {
        if (visible === entry.isIntersecting) return;
        visible = entry.isIntersecting;
        if (visible) {
            previous = 0;
            invalidate();
        }
    });
    observer.observe(canvas);
    document.addEventListener(
        'visibilitychange',
        () => {
            previous = 0;
            invalidate();
        },
        options
    );
    motion.addEventListener(
        'change',
        () => {
            previous = 0;
            if (motion.matches && mode === 'tour') view('home');
            invalidate();
        },
        options
    );
    canvas.addEventListener(
        'webglcontextlost',
        () => {
            lost = true;
            cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            observer.disconnect();
            events.abort();
            lens?.dispose();
            backdrop?.dispose();
            renderer.dispose();
            onLoss();
        },
        options
    );
    return {
        update(data, agentId, playing, currentCue) {
            if (currentCue !== cue) {
                cue = currentCue;
                frameCue = cue ? { ...cue } : null;
            }
            const initial = lastTick < 0;
            if (lastTick === data.labClock && running === playing && agentId === selected.id)
                return;
            if (lastTick !== data.labClock || running !== playing) {
                room.setExperiment?.(data, !initial && playing && !motion.matches);
            }
            if (lastTick !== data.labClock) {
                renderedTime = undefined;
                lastTick = data.labClock;
                experiment = data.currentExperiment?.leadAgentId;
            }
            selected = team.find(agent => agent.id === agentId) || team[0];
            if (running !== playing) {
                previous = 0;
                running = playing;
            }
            if (initial && active) {
                publish();
                cancelAnimationFrame(frame);
                draw(performance.now());
            } else invalidate();
        },
        setActive(value) {
            if (active === value) return;
            active = value;
            previous = 0;
            if (active) {
                invalidate();
            } else {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        },
        sampleAt(fraction, batch) {
            room.inspect(fraction, batch);
            invalidate();
        },
        view,
    };
}
