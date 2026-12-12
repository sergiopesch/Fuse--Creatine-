import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { finishBlock } from './mineral.js';

const byId = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = THREE.MathUtils.clamp;
const defaultPose = { yaw: 0.44, pitch: 0.24, roll: 0.045, zoom: 1, light: 0 };
const coffeePose = { yaw: 0.32, pitch: 0.115, roll: 0.245, zoom: 1, light: 0 };

export async function createStudio(onFailure) {
    const modal = byId('blockStudio');
    const stage = byId('studioStage');
    const hero = byId('hero');
    const photo = byId('campaign');
    const live = byId('liveShot');
    const mount = byId('liveMount');
    const spinButton = byId('playSpin');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
    });
    if (!context) throw new Error('WebGL 2 unavailable');
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.setClearColor(0, 0);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 30);
    camera.position.z = 8;
    const file = await new GLTFLoader().loadAsync('/assets/models/fuse.glb');
    const block = file.scene;
    const lightBlock = finishBlock(block);
    scene.add(block);

    let lost = false;
    renderer.debug.onShaderError = () => {
        lost = true;
        onFailure();
    };
    canvas.addEventListener('webglcontextlost', () => {
        lost = true;
        onFailure();
    });
    const current = { ...defaultPose };
    const target = { ...defaultPose };
    let spinning = false;
    let heroVisible = false;
    let inStudio = false;
    let frame = 0;
    let lastTime = 0;
    let drag = null;
    let viewSize = 1;
    let aspect = 1;

    function active() {
        return (
            !lost &&
            !document.hidden &&
            (inStudio || (heroVisible && live.classList.contains('ready') && !live.hidden))
        );
    }
    function schedule() {
        if (!frame && active()) frame = requestAnimationFrame(paint);
    }
    function paint(now) {
        frame = 0;
        if (!active()) return;
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        if (spinning) target.yaw += dt * 0.43;
        const alpha = reducedMotion.matches ? 1 : 1 - Math.exp(-dt * (drag ? 32 : 10));
        let keepDrawing = spinning;
        for (const name of Object.keys(target)) {
            const delta = target[name] - current[name];
            if (Math.abs(delta) > 0.0006) {
                current[name] += delta * alpha;
                keepDrawing = true;
            } else {
                current[name] = target[name];
            }
        }
        block.rotation.set(current.pitch, current.yaw, current.roll, 'ZXY');
        lightBlock(current.light);
        const half = viewSize / (2 * current.zoom);
        camera.left = -half * aspect;
        camera.right = half * aspect;
        camera.top = half;
        camera.bottom = -half;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        if (keepDrawing) schedule();
    }

    function resize() {
        // Follow object-fit: cover at each breakpoint, including the right-aligned phone crop.
        const { width: w, height: h } = photo.getBoundingClientRect();
        const width = Math.max(w, h * 1.5);
        const height = width / 1.5;
        const [left, top] = getComputedStyle(photo)
            .objectPosition.split(' ')
            .map(v => parseFloat(v) / 100);
        mount.style.left = width * 0.681 + (w - width) * left + 'px';
        mount.style.top = height * 0.264 + (h - height) * top + 'px';
        mount.style.width = height * 0.39 + 'px';
        if (lost) return;
        const dest = inStudio ? stage : mount;
        const { clientWidth: x, clientHeight: y } = dest;
        if (!x || !y) return;
        const dpr = Math.min(
            devicePixelRatio || 1,
            2.5,
            3840 / x,
            3840 / y,
            Math.sqrt((3840 * 2160) / (x * y))
        );
        const px = Math.round(x * dpr);
        const py = Math.round(y * dpr);
        if (canvas.width !== px || canvas.height !== py) renderer.setSize(px, py, false);
        aspect = x / y;
        viewSize = inStudio ? 3.23 / Math.min(1, aspect) : 3.92;
        schedule();
    }

    function spin(value) {
        spinning = value;
        spinButton.setAttribute('aria-pressed', String(value));
        spinButton.setAttribute('aria-label', value ? 'Pause rotation' : 'Start rotation');
        schedule();
    }
    function setLight(value) {
        target.light = value;
        modal.classList.toggle('day', value === 1);
        for (const button of modal.querySelectorAll('[data-light]')) {
            button.setAttribute('aria-pressed', String(+button.dataset.light === value));
        }
        schedule();
    }
    function zoom(value) {
        target.zoom = clamp(value, 0.85, 2.6);
        byId('zoomOut').disabled = target.zoom <= 0.85;
        byId('zoomIn').disabled = target.zoom >= 2.6;
        schedule();
    }
    function reset() {
        spin(false);
        current.yaw = Math.atan2(Math.sin(current.yaw), Math.cos(current.yaw));
        Object.assign(target, defaultPose);
        zoom(1);
        setLight(0);
    }
    function rotate(yaw, pitch = 0) {
        spin(false);
        target.yaw += yaw;
        target.pitch = clamp(target.pitch + pitch, -Math.PI / 2, Math.PI / 2);
        schedule();
    }

    byId('zoomIn').onclick = () => zoom(target.zoom * 1.25);
    byId('zoomOut').onclick = () => zoom(target.zoom / 1.25);
    byId('turnLeft').onclick = () => rotate(-Math.PI / 6);
    byId('turnRight').onclick = () => rotate(Math.PI / 6);
    byId('resetPose').onclick = reset;
    spinButton.onclick = () => spin(!spinning);
    for (const button of modal.querySelectorAll('[data-light]')) {
        button.onclick = () => setLight(+button.dataset.light);
    }
    modal.addEventListener('keydown', event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const actions = {
            ArrowLeft: () => rotate(-0.21),
            ArrowRight: () => rotate(0.21),
            ArrowUp: () => rotate(0, -0.18),
            ArrowDown: () => rotate(0, 0.18),
            '+': () => zoom(target.zoom * 1.25),
            '-': () => zoom(target.zoom / 1.25),
            Home: reset,
        };
        if (Object.hasOwn(actions, event.key)) {
            event.preventDefault();
            actions[event.key]();
        }
    });
    stage.addEventListener('pointerdown', event => {
        if (!inStudio || !event.isPrimary || event.button !== 0) return;
        stage.setPointerCapture(event.pointerId);
        spin(false);
        drag = { x: event.clientX, y: event.clientY };
    });
    stage.addEventListener('pointermove', event => {
        if (!drag || !stage.hasPointerCapture(event.pointerId)) return;
        const scale = 5 / Math.min(stage.clientHeight, stage.clientWidth);
        rotate((event.clientX - drag.x) * scale, (event.clientY - drag.y) * scale);
        drag = { x: event.clientX, y: event.clientY };
    });
    stage.addEventListener('lostpointercapture', () => {
        drag = null;
    });
    hero.addEventListener('pointermove', event => {
        if (inStudio || !active() || event.pointerType !== 'mouse' || reducedMotion.matches) return;
        const box = mount.getBoundingClientRect();
        target.yaw =
            coffeePose.yaw + clamp((event.clientX - box.x) / box.width - 0.5, -1, 1) * 0.21;
        target.pitch =
            coffeePose.pitch + clamp((event.clientY - box.y) / box.height - 0.5, -1, 1) * 0.14;
        schedule();
    });
    hero.addEventListener('pointerleave', () => {
        if (!inStudio) {
            Object.assign(target, coffeePose);
            schedule();
        }
    });

    const observer = new ResizeObserver(resize);
    observer.observe(photo);
    observer.observe(stage);
    new IntersectionObserver(([entry]) => {
        heroVisible = entry.isIntersecting;
        schedule();
    }).observe(hero);
    document.addEventListener('visibilitychange', schedule);
    reducedMotion.addEventListener('change', () => spin(false));
    window.addEventListener('resize', resize);

    function present(open) {
        inStudio = open;
        drag = null;
        reset();
        if (!open) Object.assign(target, coffeePose);
        Object.assign(current, target);
        (open ? stage : mount).append(canvas);
        resize();
    }
    return { present, resize };
}
