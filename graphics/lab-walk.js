// World units are metres. Keep the eye clear of glass, worktops and the crew.
// Walk only while the visitor is applying input, including when the clock is paused.
export function createWalk(canvas, team, labels, invalidate, signal) {
    const { sin, cos, hypot, min, max } = Math;
    const keys = new Set();
    const stick = document.getElementById('walkStick');
    const instructions = document.getElementById('walkGuide');
    const options = { signal };
    const action = document.getElementById('walkAction');
    const title = action.querySelector('span');
    const speech = document.getElementById('dialogue');
    let aiming;
    action.addEventListener(
        'click',
        () => {
            if (!enabled() || !aiming) return;
            if (aiming === 'sample') canvas.dispatchEvent(new Event('labinspect'));
            else aiming.click();
        },
        options
    );

    // Test the centre ray against simple upright volumes, nearest first.
    // This avoids traversing thousands of triangles while the player is moving.
    function aim(camera, look) {
        const eye = camera.position;
        const dx = (look.x - eye.x) / 2.52,
            dy = (look.y - eye.y) / 2.52,
            dz = (look.z - eye.z) / 2.52;
        let nearest = 5.2,
            next;
        function test(target, px, pz, low, high, radius) {
            const along = ((px - x) * dx + (pz - z) * dz) / (dx * dx + dz * dz);
            if (along <= 0 || along >= nearest) return;
            const height = eye.y + along * dy;
            if (
                height < low ||
                height > high ||
                hypot(px - x - dx * along, pz - z - dz * along) > radius
            )
                return;
            next = target;
            nearest = along;
        }
        test('sample', 0, 0, 1, 2.06, 0.52);
        team.forEach(({ model, height }, i) => {
            test(labels[i], model.position.x, model.position.z, 0.22, height + 0.05, 0.32);
        });
        if (next === aiming) return;
        aiming = next;
        action.hidden = !next;
        if (next)
            title.textContent =
                next === 'sample'
                    ? 'Inspect batch'
                    : 'Meet ' + next.querySelector('.agent-name').textContent;
    }

    let x, z, yaw, pitch, stride, startX, startY, startYaw, startPitch;
    let joyX = 0,
        joyZ = 0,
        walking = false,
        speed = 0,
        strideCount = 0;
    const clamp = (v, lo, hi) => min(hi, max(lo, v));
    const enabled = () => walking && !document.querySelector('dialog[open]') && !document.hidden;

    function release() {
        joyX = joyZ = speed = 0;
        keys.clear();
        stick.style.removeProperty('--dx');
        stick.style.removeProperty('--dy');
        if (walking) invalidate();
    }
    function enter() {
        release();
        if (x === undefined) {
            x = 0.86;
            z = 3.96;
            yaw = 0.285;
            pitch = 0.082;
            stride = strideCount = 0;
        }
        walking = true;
        instructions.classList.remove('used');
    }
    function leave() {
        walking = false;
        aiming = undefined;
        action.hidden = true;
        release();
    }
    const movement = new Set([
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
    ]);
    document.addEventListener(
        'keydown',
        e => {
            if (!enabled() || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.code === 'KeyE' && !e.repeat && aiming) action.click();
            if (!movement.has(e.code)) return;
            e.preventDefault();
            keys.add(e.code);
            invalidate();
        },
        options
    );
    document.addEventListener('keyup', e => keys.delete(e.code), options);
    window.addEventListener('blur', release, options);
    document.addEventListener('visibilitychange', release, options);
    document.addEventListener(
        'focusin',
        e => {
            if (walking && e.target.closest('dialog')) release();
        },
        options
    );
    function joystick(event) {
        if (!stick.hasPointerCapture(event.pointerId)) return;
        const rect = stick.getBoundingClientRect();
        const dx = event.clientX - rect.left - rect.width / 2;
        const dy = event.clientY - rect.top - rect.height / 2;
        const radius = rect.width * 0.31;
        const extent = max(radius, hypot(dx, dy));
        joyX = dx / extent;
        joyZ = dy / extent;
        stick.style.setProperty('--dx', joyX * radius + 'px');
        stick.style.setProperty('--dy', joyZ * radius + 'px');
        invalidate();
    }
    stick.addEventListener(
        'pointerdown',
        e => {
            if (!enabled() || e.button !== 0) return;
            stick.setPointerCapture(e.pointerId);
            joystick(e);
        },
        options
    );
    stick.addEventListener('pointermove', joystick, options);
    stick.addEventListener('lostpointercapture', release, options);

    function begin(a) {
        startX = a.x;
        startY = a.y;
        startYaw = yaw;
        startPitch = pitch;
    }
    function lookAt(a) {
        yaw = startYaw + ((a.x - startX) * 2.52) / canvas.clientWidth;
        pitch = clamp(startPitch - ((a.y - startY) * 1.65) / canvas.clientHeight, -0.99, 1.17);
        invalidate();
    }
    function clear(px, pz) {
        if (px < -5.04 || px > 5.04 || pz < -4.29 || pz > 4.72) return false;
        if (px * px + pz * pz < 1.79 ** 2) return false;
        // Leave room for the planter and low branches beside the window.
        if (hypot(px + 4.913, pz - 1.393) < 0.69) return false;
        // The microscope counter sits across the window-side aisle.
        if (px > -3.85 && px < -1.08 && pz > 2.08 && pz < 3.82) return false;
        for (const agent of team) {
            const p = agent.model.position;
            const separation = hypot(px - p.x, pz - p.z);
            if (separation < 0.67 && separation < hypot(x - p.x, z - p.z)) return false;
        }
        return true;
    }

    function move(dt, reduced) {
        if (!enabled()) return false;
        const turn = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
        const forward =
            Number(keys.has('KeyW') || keys.has('ArrowUp')) -
            Number(keys.has('KeyS') || keys.has('ArrowDown')) -
            joyZ;
        const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + joyX;
        const force = hypot(side, forward);
        if (force || turn) instructions.classList.add('used');
        yaw -= turn * dt * 1.33;
        const distance = (min(1, force) * dt * 1.67) / max(force, 0.001);
        const nx = x + distance * (side * cos(yaw) - forward * sin(yaw));
        const nz = z - distance * (side * sin(yaw) + forward * cos(yaw));
        // Resolve axes independently to slide along an obstacle.
        const ox = x,
            oz = z;
        if (clear(nx, z)) x = nx;
        if (clear(x, nz)) z = nz;
        const advance = hypot(x - ox, z - oz);
        stride += (advance * Math.PI) / 0.72;
        if (stride > (strideCount + 0.35) * Math.PI) {
            canvas.dispatchEvent(new CustomEvent('labfootstep', { detail: strideCount++ % 2 }));
        }
        speed = reduced
            ? 0
            : speed + (min(advance / max(0.001, dt * 1.67), 1) - speed) * min(1, 14 * dt);
        if (speed < 0.015) speed = 0;
        return !!(turn || force || speed);
    }

    function project(camera, look, cue) {
        const radius = 2.52 * cos(pitch);
        camera.position.set(x, 1.595 + 0.016 * speed * sin(2 * stride), z);
        look.set(
            x - radius * sin(yaw),
            camera.position.y - 2.52 * sin(pitch),
            z - radius * cos(yaw)
        );
        camera.lookAt(look);
        camera.fov = clamp(84 - camera.aspect * 15, 50, 76);
        camera.zoom = 1;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        aim(camera, look);
        const close = team.some(
            ({ id, model }) =>
                (cue?.from === id || cue?.to === id) &&
                hypot(model.position.x - x, model.position.z - z) < 3.25
        );
        speech.classList.toggle('nearby', close);
    }
    return { enter, leave, begin, lookAt, project, move };
}
