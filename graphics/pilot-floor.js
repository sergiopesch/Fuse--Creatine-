import * as THREE from 'three';
import { loadBlock, loadTurnarounds, shapeTeam } from './models.js';
import { createBackdrop, useCompactLighting } from './lab-lighting.js';
import { createLens } from './lab-director.js';
import { roomSteps } from './lab-room.js';
import { breathe, paced } from './pace.js';
import { warmer } from './warm.js';
import { batchTeam, createScientist, stationIds } from './lab-motion.js';
import { createEquipment } from './pilot-equipment.js';
import { createCrew } from './pilot-crew.js';
import { navigatorFor, pins } from './pilot-nav.js';
import { createCountdown } from './pilot-countdown.js';
import { still as motion } from './motion-choice.js';

const { min, max, hypot } = Math;
const { clamp } = THREE.MathUtils;
const walkKeys = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
]);

// The tablet leaves the jaws less than half a second into mixing. Start
// crossing the aisle during the last second of the pour, keeping the
// instrument and batch clock at the coffee station until the handoff.
export function followPour(nav) {
    let leading = false,
        collecting = false,
        delivering = false;
    return {
        update(state, following, reduced) {
            const guided = !!following && !reduced && state.auto;
            if (delivering && !guided) {
                delivering = false;
                if (state.active === 'assay') nav.go(state.station, reduced);
            }
            const lead =
                guided &&
                state.station === 'heat' &&
                state.active === 'heat' &&
                state.phase >= 0.75;
            const collect =
                guided &&
                state.station === 'stir' &&
                state.active === 'stir' &&
                state.wet >= 11.1 &&
                (collecting || state.wet < 12.65);
            if (lead === leading && collecting === collect) return;
            leading = lead;
            collecting = collect;
            nav.go(lead ? 'stir' : collect ? 'collection' : state.station, reduced);
        },
        go(id, reduced, speaking = false) {
            // Preserve the easing and arrival time if we're already on our way.
            const continuing = leading && id === 'stir' && !speaking && !reduced;
            delivering = collecting && id === 'assay' && !speaking && !reduced;
            leading = collecting = false;
            if (delivering) nav.go(id, reduced, speaking, { followVial: true });
            else if (!continuing) nav.go(id, reduced, speaking);
        },
        cancel() {
            leading = collecting = delivering = false;
        },
    };
}

// Adapter for the physical rig shared with the site's close-up timeline.
// No station change advances a job. Only the batch model commands a motor.
function instrumentFrame(cue, state) {
    const { active, completed, settings, result, sample } = state;
    let stage = 'press',
        phase,
        duration = 5;
    if (active === 'assay' || completed >= 5) {
        stage = 'analyse';
        phase = active === 'assay' ? state.phase : Number(completed === 6);
    } else if (active === 'stir') {
        // The rig's release track opens the jaws at .354 and hits the
        // surface at .480. Map its quadratic descent to 156 mm of free fall.
        const drop = 0.354 * state.jaws + 0.126 * max(0, state.fall);
        if (drop < 1) {
            stage = 'release';
            phase = drop;
        } else {
            stage = 'mix';
            duration = 15;
            phase = state.wet / duration;
        }
    } else if (active === 'heat' || completed >= 4) {
        stage = 'brew';
        phase = active === 'heat' ? state.phase : 1;
    } else phase = active === 'press' ? state.phase : Number(completed === 3);
    cue.pilot = state;
    cue.phase = phase;
    cue.duration = duration;
    cue.trial.stage = stage;
    cue.batch.batchId = String(state.run);
    cue.batch.temperatureC = sample?.temperature ?? settings.heat;
    cue.batch.stirRateRpm = settings.stir;
    cue.batch.seconds = result?.seconds ?? 6;
    return cue;
}

function disposeScene(scene) {
    const materials = new Set(),
        maps = new Set(),
        geometries = new Set();
    scene.traverse(node => {
        if (node.geometry) geometries.add(node.geometry);
        if (node.material) materials.add(node.material);
        if (node.isInstancedMesh || node.isBatchedMesh) node.dispose();
        node.skeleton?.dispose();
        node.shadow?.dispose();
    });
    for (const m of materials) {
        for (const value of Object.values(m)) if (value?.isTexture) maps.add(value);
        for (const uniform of Object.values(m.uniforms || {}))
            if (uniform.value?.isTexture) maps.add(uniform.value);
        m.dispose();
    }
    for (const geo of geometries) geo.dispose();
    for (const map of maps) map.dispose();
}

export async function mountFloor(canvas, options) {
    const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('This browser has no WebGL 2 context');
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const software =
        !!info &&
        /swiftshader|software|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.shadowMap.type = software ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.044, 100);
    const actors = shapeTeam();
    // The room is built in steps. Report a failed download when it is awaited.
    actors.catch(() => {});
    const block = loadBlock().catch(() => null);
    // The buttons and the notebook work while the room is being built.
    const room = await paced(roomSteps(scene, software, stationIds.length));
    const environment = scene.environment;
    await breathe();
    const equipment = createEquipment(scene);
    const countdown = createCountdown(scene);
    await breathe();
    const fill = new THREE.PointLight(0xffefe3, 1.69, 4.1, 2);
    scene.add(fill);
    const float = gl.getExtension('EXT_color_buffer_float');
    const lens = !software && float ? createLens(renderer) : null;
    const surface = lens?.warmer(scene, camera) ?? warmer(renderer, scene, camera);
    let team, cast, models, turn;
    try {
        const product = await block;
        if (gl.isContextLost()) throw new Error('WebGL context lost during startup');
        if (product) room.setBlock(product.scene);
        // Every light is in place. Build the room's shaders while the crew,
        // the largest download, is still on its way.
        if (!software) await surface.start();
        cast = await actors;
        models = stationIds.map(id => cast.scene.getObjectByName(id));
        team = [];
        for (const [i, model] of models.entries()) {
            scene.add(model);
            team.push(createScientist(model, room, stationIds[i], i));
            await breathe();
        }
        // SwiftShader turns each multi-draw into a sequence of software
        // draws plus a texture lookup per vertex for the joint transforms.
        if (!software && renderer.extensions.has('WEBGL_multi_draw')) batchTeam(scene, models);
    } catch (error) {
        lens?.dispose();
        disposeScene(scene);
        environment?.dispose();
        renderer.dispose();
        throw error;
    }
    const samplePosition = new THREE.Vector3();
    const updateCrew = createCrew(team, samplePosition);
    if (software) useCompactLighting(scene);
    const backdrop = software ? createBackdrop(renderer, scene, true) : null;
    const nav = navigatorFor(
        team,
        side => canvas.dispatchEvent(new CustomEvent('labfootstep', { detail: side })),
        samplePosition
    );
    // The photograph stays up until the room can move without a hitch.
    const pictures = Promise.all([cast.portraits, scene.userData.skylineReady]);
    try {
        if (software) await pictures;
        else await Promise.all([surface.finish(pictures), lens?.prepare()]);
        if (gl.isContextLost()) throw new Error('WebGL context lost during startup');
    } catch (error) {
        backdrop?.dispose();
        lens?.dispose();
        disposeScene(scene);
        environment?.dispose();
        renderer.dispose();
        throw error;
    }
    const pour = followPour(nav);
    const cue = { trial: {}, batch: {} };
    const ray = new THREE.Raycaster();
    // The original rigs remain pickable on layer 1 when multi-draw is active.
    ray.layers.enable(1);
    const hotspots = Object.entries(pins);
    const point = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const keys = new Set();
    // A quick tap may start and finish between two frames on a slow GPU.
    const taps = new Set();
    const down = code => keys.has(code) || taps.has(code);
    const events = new AbortController();
    const { signal } = events;
    const listen = (target, event, handler) => target.addEventListener(event, handler, { signal });
    const ceiling = software ? 480000 : 3840 * 2160;
    let fence,
        inspection = 0;
    let budget = ceiling,
        restoreAt = 0,
        slow = 0,
        quick = 0;
    let stickX = 0,
        stickZ = 0,
        frame = 0,
        last = 0,
        time = 0;
    let conversation = false,
        closeness = 0;
    let state = options.state,
        free = false,
        paused = false,
        disposed = false,
        drag = null;
    nav.go(state.station, true);

    function queue() {
        if (!frame && !paused && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function draw(now) {
        frame = 0;
        if (disposed || document.hidden || paused) return;
        const w = canvas.clientWidth,
            h = canvas.clientHeight;
        if (!w || !h) return;
        if (conversation && !state.call?.startsWith('ask')) {
            conversation = false;
            nav.go(state.station, motion.matches);
        }
        if (!free && !conversation) pour.update(state, options.following?.(), motion.matches);
        const manual = keys.size || taps.size || stickX || stickZ;
        const moving = manual || nav.moving() || drag?.look;
        const delta = last ? max(0, (now - last) * 0.001) : 0;
        const hz = software ? (moving ? 24 : 16) : moving || state.active ? 60 : 30;
        // Reduced motion keeps the readings current while a motor runs.
        const interval = motion.matches ? (state.active && !moving ? 0.125 : 0) : 1 / hz;
        if (delta > 0 && delta < interval - 0.001) {
            queue();
            return;
        }
        // Never let a slow CPU renderer queue frames in front of the next
        // input. Poll its last fence without blocking the UI or lab clock.
        if (fence) {
            if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
                queue();
                return;
            }
            gl.deleteSync(fence);
            fence = null;
        }
        last = now;
        const dt = min(0.35, delta);
        if (!motion.matches) time += dt;
        // Avoid reallocating colour and depth buffers between short swipes.
        // Static views and reduced motion use the full budget immediately.
        if (moving && !motion.matches) restoreAt = now + 150;
        const inTransit = !motion.matches && now < restoreAt;
        // Full UHD on capable GPUs. Reduce fill cost only after sustained
        // missed frames. Ignore a cold compile or an idle tab wake-up.
        if (delta > 0 && delta < 0.5 && !motion.matches && !(software && inTransit)) {
            const late = delta > (software ? 0.13 : moving || state.active ? 0.036 : 0.055);
            slow = max(0, slow + (late ? 1 : -1));
            // The idle renderer deliberately runs at a lower cadence.
            quick = delta <= interval * 1.25 ? quick + 1 : 0;
            if (slow >= 5) {
                budget = min(
                    budget,
                    max(software ? 285000 : 780000, Math.floor(canvas.width * canvas.height * 0.72))
                );
                slow = 0;
            } else if (quick >= 90) {
                // Recover detail gradually after a spell of GPU contention.
                budget = min(ceiling, Math.floor(budget * 1.18));
                quick = 0;
            }
        }
        const pixels = inTransit ? min(software ? 162000 : 2560 * 1440, budget) : budget;
        // The CPU renderer has no multisample pass. A reduced-motion
        // answer or entry draws once, so resolve thin rims and strands with extra
        // samples only while the camera and apparatus are both still.
        const portrait =
            software &&
            motion.matches &&
            (conversation || (!state.station && !free)) &&
            !moving &&
            !state.active;
        const density = portrait
            ? min(1.65, Math.sqrt(1240000 / (w * h)))
            : min(devicePixelRatio || 1, 3, Math.sqrt(pixels / (w * h)));
        if (canvas.width !== Math.round(w * density) || canvas.height !== Math.round(h * density))
            renderer.setSize(Math.round(w * density), Math.round(h * density), false);
        const pose = nav.move(
            manual ? max(dt, 1 / 60) : dt,
            stickX + Number(down('KeyD')) - Number(down('KeyA')),
            stickZ +
                Number(down('KeyW') || down('ArrowUp')) -
                Number(down('KeyS') || down('ArrowDown')),
            Number(down('ArrowRight')) - Number(down('ArrowLeft')),
            free,
            motion.matches,
            inspection,
            state
        );
        taps.clear();
        nav.project(camera, w, h);
        camera.getWorldDirection(direction);
        // Place the working machine at its true bearing. The direction is
        // in listener space so panning follows the visitor's head.
        if (state.active) {
            point.fromArray(pins[state.active]).applyMatrix4(camera.matrixWorldInverse);
            const distance = point.length();
            state.acoustics = {
                id: state.active,
                pan: clamp(point.x / max(distance, 0.5), -0.97, 0.97),
                level: 1 / (1 + 0.21 * max(0, distance - 2)),
            };
        }
        fill.position.copy(camera.position).addScaledVector(direction, 0.35);
        fill.position.y += 0.48;
        inspection = updateCrew(motion.matches ? 0 : time, state, camera.position);
        equipment.update(time, state);
        countdown(state);
        turn?.(camera, motion.matches ? undefined : time);
        room.update(time, camera, renderer, instrumentFrame(cue, state));
        // Rack the focus over about half a second.
        closeness = motion.matches
            ? Number(conversation)
            : clamp(closeness + (conversation ? 2 : -3) * dt, 0, 1);
        if (lens)
            lens.render(
                scene,
                camera,
                pose.focus,
                null,
                !!moving || free,
                THREE.MathUtils.smoothstep(closeness, 0, 1)
            );
        else if (backdrop) backdrop.render(camera);
        else renderer.render(scene, camera);
        if (software) fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        for (const [id, anchor] of hotspots) {
            point.fromArray(anchor);
            const range = point.distanceTo(camera.position);
            point.project(camera);
            const visible =
                point.z >= -1 && point.z <= 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1;
            options.project?.(id, ((1 + point.x) * w) / 2, ((1 - point.y) * h) / 2, visible, range);
        }
        if (!motion.matches || moving || state.active) queue();
    }
    function takeControl() {
        if (!free) {
            conversation = false;
            free = true;
            pour.cancel();
            nav.steer(0, 0);
            options.free?.();
        }
        queue();
    }
    function available() {
        return !paused && !disposed && !document.hidden && !document.querySelector('dialog[open]');
    }
    function release() {
        taps.clear();
        keys.clear();
        stickX = stickZ = 0;
        drag = null;
    }
    function move(x, z) {
        if (!available()) return;
        stickX = clamp(x, -1, 1);
        stickZ = clamp(z, -1, 1);
        if (x || z) takeControl();
    }
    function pick(event) {
        const b = canvas.getBoundingClientRect();
        ray.setFromCamera(
            {
                x: (2 * (event.clientX - b.left)) / b.width - 1,
                y: 1 - (2 * (event.clientY - b.top)) / b.height,
            },
            camera
        );
        let nearest = Infinity,
            id;
        for (const member of team) {
            const hit = ray.intersectObject(member.model, true)[0];
            if (hit && hit.distance < nearest) {
                nearest = hit.distance;
                id = member.id;
            }
        }
        if (id) options.person?.(id);
    }
    listen(document, 'keydown', e => {
        if (
            !walkKeys.has(e.code) ||
            !available() ||
            e.ctrlKey ||
            e.metaKey ||
            e.altKey ||
            e.target.closest?.('input,textarea,select,[contenteditable="true"],[role="slider"]')
        )
            return;
        e.preventDefault();
        keys.add(e.code);
        if (!e.repeat) taps.add(e.code);
        takeControl();
    });
    listen(document, 'keyup', e => keys.delete(e.code));
    listen(window, 'blur', release);
    listen(document, 'visibilitychange', () => {
        release();
        last = 0;
        queue();
    });
    listen(motion, 'change', () => {
        last = 0;
        queue();
    });
    listen(canvas, 'pointerdown', e => {
        if (!available() || e.button !== 0 || drag) return;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, look: false };
        canvas.setPointerCapture(e.pointerId);
    });
    listen(canvas, 'pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x,
            dy = e.clientY - drag.y;
        if (!drag.look && hypot(dx, dy) < 5) return;
        takeControl();
        drag.look = true;
        nav.steer((dx * 2.84) / max(480, canvas.clientWidth), (-dy * 1.91) / canvas.clientHeight);
        drag.x = e.clientX;
        drag.y = e.clientY;
    });
    listen(canvas, 'pointerup', e => {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.look && available()) pick(e);
        drag = null;
    });
    listen(canvas, 'lostpointercapture', () => {
        drag = null;
    });
    const observer = new ResizeObserver(queue);
    observer.observe(canvas);
    function dispose() {
        if (disposed) return;
        disposed = true;
        cancelAnimationFrame(frame);
        observer.disconnect();
        events.abort();
        if (fence) gl.deleteSync(fence);
        backdrop?.dispose();
        lens?.dispose();
        disposeScene(scene);
        environment?.dispose();
        renderer.dispose();
    }
    listen(canvas, 'webglcontextlost', () => {
        dispose();
        options.loss?.();
    });
    // The room opens with the crew facing forward. Fetch their other sides
    // after that, and build the shaders before the first picture shows.
    async function lookAround() {
        const arriving = await loadTurnarounds(models);
        if (!disposed)
            await (lens?.warmer(scene, camera) ?? warmer(renderer, scene, camera)).finish();
        if (disposed) {
            for (const map of arriving.maps) map.dispose();
            return;
        }
        turn = arriving;
        last = 0;
        queue();
        return true;
    }
    draw(performance.now());
    return {
        // Without the pictures the modelled hair and coats stay in view.
        ready: lookAround().catch(() => {}),
        move,
        answer() {
            if (free || !state.station || conversation) return;
            conversation = true;
            pour.go(state.station, motion.matches, true);
            queue();
        },
        go(id) {
            conversation = false;
            release();
            free = false;
            pour.go(id, motion.matches);
            queue();
        },
        set(next) {
            state = next;
            queue();
        },
        pause(value) {
            paused = value;
            last = 0;
            if (paused) {
                release();
                cancelAnimationFrame(frame);
                frame = 0;
            } else queue();
        },
        dispose,
    };
}
