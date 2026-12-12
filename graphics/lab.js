import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildRoom } from './lab-room.js';

// Walkable positions around the sample rail. The active pair meets at the
// experiment bench. Other agents move along the aisle towards their next task.
const stations = {
    encapsulation: [-4.28, -2.89],
    coffee: [0, -2.98],
    sensory: [4.36, -2.97],
    claims: [4.44, 0.43],
    pilot: [3.18, 2.7],
    'central-rail': [-0.22, 1.89],
    evidence: [-4.26, 0.52],
};
const { clamp, lerp } = THREE.MathUtils;
const pi = Math.PI;
const shortest = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const smooth = t => t * t * (3 - 2 * t);

function positions(data) {
    const { currentExperiment: current, agents } = data;
    const results = new Map();
    const pair = data.conversations[0];
    const lead = agents.find(a => a.id === current.leadAgentId);
    const support = agents.find(a => a.id === pair?.to && a !== lead);
    const desk = stations[current.stationId];
    [lead, support].forEach((agent, index) => {
        if (!agent) return;
        const offset = index ? 1 : -1;
        const x = desk[0] + offset * (desk[0] === 0 ? 1.48 : 1.03);
        const z = desk[1] + offset * (desk[1] > 0 && desk[1] < 1 ? 0.47 : 0.14);
        results.set(agent.id, [clamp(x, -5.65, 5.65), z, -offset * 0.95]);
    });
    for (const agent of agents) {
        if (results.has(agent.id)) continue;
        const [x, z] = stations[agent.stationId];
        const [tx, tz] = stations[agent.targetStationId] || [x, z];
        const step = (0.38 + 0.78 * agent.motion.phase) / Math.max(1, Math.hypot(tx - x, tz - z));
        let nextX = x + (tx - x) * step,
            nextZ = z + (tz - z) * step;
        if (agent.id === 'pipette') {
            nextX = -1.64 + 0.82 * agent.motion.phase;
            nextZ = 2.24;
        } else if (agent.stationId === 'coffee') {
            // Keep the instrument drum out of the sightline to the coffee bar.
            nextX = tx > 0 ? 1.48 : -1.48;
            nextZ = -2.74;
        } else if (agent.stationId === 'pilot') {
            nextX = clamp(nextX, 2.54, 3.1);
            nextZ = 2.57;
        } else if (agent.stationId === 'evidence') {
            nextX = clamp(nextX, -5.48, -4.03);
        } else if (agent.stationId === 'claims') {
            nextX = clamp(nextX, 4.9, 5.48);
        }
        results.set(agent.id, [nextX, nextZ, clamp(Math.atan2(tx - nextX, tz - nextZ), -1.1, 1.1)]);
    }
    return results;
}

function character(model, room, id, index) {
    const joints = {};
    for (const joint of [
        'head',
        'armL',
        'armR',
        'legL',
        'legR',
        'shinL',
        'shinR',
        'forearmL',
        'forearmR',
    ]) {
        const node = model.getObjectByName(id + '_' + joint);
        if (node) joints[joint] = { node, rest: node.rotation.clone() };
    }
    const shadow = room.shadow();
    const phase = index * 1.724;
    let stride = phase;
    let from, destination, travel, elapsed, via;
    function move(next, snap) {
        const p = model.position;
        destination = next;
        from = [p.x, p.z, model.rotation.y];
        // If a direct walk crosses the central island route via a side aisle.
        const dx = next[0] - p.x,
            dz = next[1] - p.z;
        const t = clamp(-(p.x * dx + p.z * dz) / (dx * dx + dz * dz || 1), 0, 1);
        via = Math.hypot(p.x + t * dx, p.z + t * dz) < 1.8;
        travel = clamp((Math.hypot(dx, dz) + (via ? 2 : 0)) * 0.72, 1.1, 6.8);
        elapsed = snap ? travel : 0;
    }
    function pose(dt, time) {
        elapsed = Math.min(travel, elapsed + dt);
        const progress = elapsed / travel;
        const t = smooth(progress);

        const [x0, z0, angle0] = from;
        const [x1, z1, angle1] = destination;
        let x = lerp(x0, x1, t),
            z = lerp(z0, z1, t);
        const metres = Math.hypot(x1 - x0, z1 - z0);
        const walking = Math.min(1, progress * 6, (1 - progress) * 6, metres / 0.73);
        let heading = metres > 0.42 ? Math.atan2(x1 - x0, z1 - z0) : angle0;
        if (via) {
            const start = Math.atan2(z0, x0);
            const arc = shortest(start, Math.atan2(z1, x1));
            const a = start + t * arc;
            // Shrink to the marked circular aisle, then head out to the bench.
            const r = lerp(Math.hypot(x0, z0), Math.hypot(x1, z1), t);
            const radius = lerp(r, 2.39, Math.sin(t * pi));
            x = radius * Math.cos(a);
            z = radius * Math.sin(a);
            const dr =
                (Math.hypot(x1, z1) - Math.hypot(x0, z0)) * (1 - Math.sin(t * pi)) +
                (2.39 - r) * pi * Math.cos(t * pi);
            heading = Math.atan2(
                dr * Math.cos(a) - radius * arc * Math.sin(a),
                dr * Math.sin(a) + radius * arc * Math.cos(a)
            );
        }
        const turn = angle0 + shortest(angle0, heading) * smooth(Math.min(progress * 6, 1));
        model.rotation.y =
            turn + shortest(turn, angle1) * smooth(clamp((progress - 0.8) * 5, 0, 1));
        // Derive each stride from actual distance so feet slow with the walk.
        if (walking) stride += (Math.hypot(x - model.position.x, z - model.position.z) * pi) / 0.59;
        const swing = Math.sin(stride);
        const walk = swing * walking,
            breathe = Math.sin(time * 1.5 + phase);
        model.position.set(x, 0.004 + 0.038 * Math.abs(walk) + 0.004 * (1 + breathe), z);
        shadow.position.set(x, 0.013, z + 0.016);
        const rot = (key, pitch, yaw = 0) => {
            const joint = joints[key];
            if (!joint) return;
            joint.node.rotation.x = joint.rest.x + pitch;
            joint.node.rotation.y = joint.rest.y + yaw;
        };
        rot('head', 0.072 * Math.sin(time * 0.8 + phase), 0.24 * breathe);
        rot('armL', -0.34 * walk + 0.034 * breathe);
        rot('armR', 0.34 * walk - 0.042 * breathe);
        rot('forearmR', -(0.3 + 0.24 * Math.sin(time * 1.1 + phase)) * (1 - walking));
        rot('forearmL', -0.14 * (1 - walking));
        rot('legL', 0.33 * walk);
        rot('legR', -0.33 * walk);
        rot('shinL', 0.36 * Math.max(0, -walk));
        rot('shinR', 0.36 * Math.max(0, walk));
    }
    return { id, model, move, pose };
}

export async function mountLab(canvas, labels, onLoss) {
    const context = canvas.getContext('webgl2', {
        antialias: true,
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
    const camera = new THREE.PerspectiveCamera(38, 1, 0.12, 80);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let gltf;
    try {
        gltf = await new GLTFLoader().loadAsync('/assets/lab/team.glb');
    } catch (error) {
        renderer.dispose();
        throw error;
    }
    const models = labels.map(label => gltf.scene.getObjectByName(label.dataset.agent));
    if (models.some(node => !node)) {
        renderer.dispose();
        throw new Error('Incomplete lab team');
    }
    const room = buildRoom(scene);
    const team = models.map((node, i) => {
        scene.add(node);
        return character(node, room, labels[i].dataset.agent, i);
    });
    const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.43, 0.47, 56),
        new THREE.MeshBasicMaterial({ color: 0xff624e, toneMapped: false })
    );
    halo.rotation.x = -pi / 2;
    scene.add(halo);

    let yaw = -0.075,
        pitch = 0.607,
        zoom = 1;
    let running = false,
        visible = true,
        active = true,
        selected = team[0],
        lastTick = -1;
    let frame = 0,
        previous = 0,
        time = 0,
        dirty = true;
    const look = new THREE.Vector3();
    const point = new THREE.Vector3();

    function draw(now) {
        frame = 0;
        if (!active || !visible || document.hidden) return;
        const animate = running && !motion.matches;
        if (animate) frame = requestAnimationFrame(draw);
        if (!dirty && now - previous < 1000 / 30 - 1) return;
        const dt = animate && previous ? Math.min(0.8, (now - previous) / 1000) : 0;
        previous = now;
        time += dt;
        dirty = false;
        room.sample.rotation.y = 0.28 + time * 0.45;
        room.sample.position.y = 1.685 + 0.035 * Math.sin(time * 1.35);
        team.forEach(agent => agent.pose(dt, time));
        const pos = selected.model.position;
        halo.position.set(pos.x, 0.018, pos.z);
        const closeness = clamp((zoom - 1) * 0.7, 0, 1);
        const distance = (17.04 * Math.max(1, 1.295 / camera.aspect)) / zoom;
        look.set(pos.x * closeness, 1.03, pos.z * closeness);
        const elevation = clamp(pitch - 0.16 * closeness, 0.265, 1.16);
        const horizontal = distance * Math.cos(elevation);
        camera.position
            .set(
                horizontal * Math.sin(yaw),
                distance * Math.sin(elevation),
                horizontal * Math.cos(yaw)
            )
            .add(look);
        camera.lookAt(look);
        renderer.render(scene, camera);
        team.forEach(({ id, model }, i) => {
            const label = labels[i];
            point.copy(model.position);
            point.y += id === 'pipette' ? 1.2 : 2.03;
            point.project(camera);
            const x = (0.5 + point.x / 2) * 100,
                y = (0.5 - point.y / 2) * 100;
            label.hidden = x < 1 || x > 99 || y < 2 || y > 96;
            label.style.setProperty('--scene-x', clamp(x, 6, 94) + '%');
            label.style.setProperty('--scene-y', clamp(y, 7, 94) + '%');
        });
    }
    function invalidate() {
        dirty = true;
        if (!frame && active && visible && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function resize() {
        const w = canvas.clientWidth,
            h = canvas.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2, 3840 / w, 2160 / h);
        if (
            canvas.width === Math.round(w * dpr) &&
            canvas.height === Math.round(h * dpr) &&
            camera.aspect === w / h
        )
            return;
        renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        invalidate();
    }
    function view(action) {
        switch (action) {
            case 'left':
                yaw = clamp(yaw - 0.22, -0.95, 0.95);
                break;
            case 'right':
                yaw = clamp(yaw + 0.22, -0.95, 0.95);
                break;
            case 'plus':
                zoom = Math.min(4.4, zoom * 1.42);
                break;
            case 'minus':
                zoom = Math.max(1, zoom / 1.42);
                break;
            case 'home':
                yaw = -0.075;
                pitch = 0.607;
                zoom = 1;
                break;
        }
        invalidate();
    }
    const events = new AbortController();
    const options = { signal: events.signal };
    let start;
    canvas.addEventListener(
        'pointerdown',
        event => {
            if (!event.isPrimary || event.button !== 0) return;
            canvas.setPointerCapture(event.pointerId);
            start = { x: event.clientX, y: event.clientY, yaw, pitch };
        },
        options
    );
    canvas.addEventListener(
        'pointermove',
        event => {
            if (!start || !canvas.hasPointerCapture(event.pointerId)) return;
            yaw = clamp(
                start.yaw - (2 * (event.clientX - start.x)) / canvas.clientWidth,
                -0.95,
                0.95
            );
            if (event.pointerType !== 'touch')
                pitch = clamp(
                    start.pitch + (event.clientY - start.y) / canvas.clientHeight,
                    0.29,
                    1.16
                );
            invalidate();
        },
        options
    );
    canvas.addEventListener(
        'pointerup',
        event => {
            if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
            const rect = canvas.getBoundingClientRect();
            let nearest = -1,
                best = Infinity;
            team.forEach(({ id, model }, i) => {
                point.copy(model.position);
                point.y += id === 'pipette' ? 0.61 : 1.02;
                point.project(camera);
                const d = Math.hypot(
                    event.clientX - rect.left - (0.5 + point.x / 2) * rect.width,
                    (event.clientY - rect.top - (0.5 - point.y / 2) * rect.height) * 0.58
                );
                if (d < best && d < Math.max(20, rect.height * 0.056 * zoom)) {
                    best = d;
                    nearest = i;
                }
            });
            if (nearest !== -1) labels[nearest].click();
        },
        options
    );
    canvas.addEventListener(
        'lostpointercapture',
        () => {
            start = null;
        },
        options
    );

    const resizeObserver = new ResizeObserver(resize);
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
    motion.addEventListener('change', invalidate, options);
    canvas.addEventListener(
        'webglcontextlost',
        () => {
            active = false;
            cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            observer.disconnect();
            events.abort();
            renderer.dispose();
            onLoss();
        },
        options
    );

    return {
        update(data, agentId, playing) {
            const initial = lastTick < 0;
            if (lastTick === data.labClock && running === playing && agentId === selected.id)
                return;
            const reset = initial || data.labClock === 0;
            if (lastTick !== data.labClock) {
                const points = positions(data);
                for (const agent of team)
                    agent.move(
                        points.get(agent.id),
                        reset || !active || !playing || motion.matches
                    );
                lastTick = data.labClock;
            }
            selected = team.find(agent => agent.id === agentId) || team[0];
            halo.material.color.set(
                data.agents.find(agent => agent.id === agentId)?.color || 0xff674f
            );
            if (running !== playing) previous = 0;
            running = playing;
            if (initial && active) {
                resize();
                cancelAnimationFrame(frame);
                draw(performance.now());
            } else invalidate();
        },
        setActive(value) {
            if (active === value) return;
            active = value;
            previous = 0;
            if (active) {
                resize();
                invalidate();
            } else {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        },
        view,
    };
}
