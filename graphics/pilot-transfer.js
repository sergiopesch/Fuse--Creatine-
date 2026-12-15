// The assay line feeds the optical cells automatically. Pipette collects
// a separate witness vial so Max can look at the same batch by hand.
import {
    CylinderGeometry,
    InstancedMesh,
    MeshStandardMaterial,
    Matrix4,
    Mesh,
    Vector3,
    Quaternion,
    Color,
    MathUtils,
    DynamicDrawUsage,
} from 'three';
import { scale as dimensions } from './pilot-scale.js';
import { sampleProgress, witness } from './pilot-cycle.js';
import { envelope, angleDelta } from './lab-blocking.js';

const { lerp } = MathUtils;
const { sin, cos, hypot, PI } = Math;
const chrome = 0xa89c8b;
const copper = 0xc07943;
const rubber = 0x201c1a;
const ceramic = 0xf5ecda;
const red = 0xff4925;

// Right-side column parked under the chamber tap, then beside the reader.
// Last coordinate is the bearing of the base, independent of its eye unit.
export const pickup = [1.94, 0.23, 'mira', 0];
export const delivery = [4.225, -2.785, 'max', PI];
const offset = 0.391;
const nozzle = pickup[0] - offset;
const deep = pickup[1];
// A sealed vial in a shock sleeve. The 40 mm outside diameter includes
// the rubber grip rings. The narrower glass bore determines fill height.
const grip = 0.054;
const bore = 0.028;
const charge = dimensions.aliquot / (PI * (bore / 2) ** 2);
const rest = 0.992;
const travel = 0.117;
const top = rest + travel + 0.11;
// Aim just below the grip so the fill line stays in view.
export const sampleTap = [nozzle, rest + travel + 0.041, deep];

export function createTransfer(scene) {
    // Batch the spindle, travel rails, port and vial fittings in one draw.
    const kit = new InstancedMesh(
        new CylinderGeometry(0.5, 0.5, 1, 20),
        new MeshStandardMaterial({ metalness: 0.33, roughness: 0.36 }),
        56
    );
    kit.instanceMatrix.setUsage(DynamicDrawUsage);
    kit.frustumCulled = false;
    kit.receiveShadow = true;
    scene.add(kit);
    const basis = new Matrix4();
    const colour = new Color();
    const up = new Vector3(0, 1, 0),
        position = new Vector3(),
        scale = new Vector3();
    const rotation = new Quaternion(),
        direction = new Vector3();
    const vial = new Vector3();
    const wall = new Mesh(
        new CylinderGeometry(0.016, 0.016, 0.084, 24, 1, true),
        new MeshStandardMaterial({
            color: 0xd9f2ff,
            metalness: 0.45,
            roughness: 0.14,
            transparent: true,
            opacity: 0.33,
            depthWrite: false,
        })
    );
    // Clear glass at normal incidence, deeper reflections at the edge.
    // One transparent surface avoids a second scene transmission pass.
    wall.material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `float grazing = 1. - saturate(dot(normal, normalize(vViewPosition)));
             float rim = grazing * grazing;
             diffuseColor.a = .085 + .7 * rim;
             outgoingLight += vec3(.58,.71,.79) * rim;
             #include <opaque_fragment>`
        );
    };
    wall.material.customProgramCacheKey = () => 'witness-glass';
    scene.add(wall);
    let n = 0;
    function stem(x, y, z, diameter, height, tint, dx = 0, dz = 0) {
        direction.set(dx, height, dz);
        const length = direction.length();
        position.set(x, y, z);
        scale.set(diameter, length, diameter);
        rotation.setFromUnitVectors(up, direction.normalize());
        kit.setMatrixAt(n, basis.compose(position, rotation, scale));
        kit.setColorAt(n++, colour.setHex(tint));
    }

    // Route the sample tube down the guard, under the bench, and up
    // inside the dispenser. The column returns to rest between transfers.
    stem(0.105, 1.254, 0.025, 0.01, 0.012, copper);
    stem(0.215, 1.254, 0.025, 0.005, 0, chrome, 0.22);
    stem(0.241, 1.254, 0.025, 0.019, 0, rubber, 0.018);
    stem(0.325, 1.254, 0.025, 0.013, 0.012, copper);
    stem(0.325, 1.145, 0.025, 0.007, 0.218, chrome);
    stem(0.325, 1.046, 0.025, 0.032, 0.015, rubber);
    stem(1.126, 1.17, deep, 0.041, 0.262, chrome);
    stem(1.126, 1.063, deep, 0.114, 0.048, rubber);
    stem(1.126, 1.089, deep, 0.119, 0.008, copper);
    stem(1.126, 1.261, deep, 0.061, 0.046, rubber);
    stem(1.126, 1.269, deep, 0.063, 0.004, red);
    stem((nozzle + 1.126) / 2, 1.296, deep, 0.023, 0, chrome, nozzle - 1.126);
    stem(nozzle, 1.278, deep, 0.034, 0.065, copper);
    stem(nozzle, 1.251, deep, 0.038, 0.009, rubber);
    stem(nozzle, 1.241, deep, 0.019, 0.012, chrome);
    // The meniscus banks opposite the courier's acceleration. Shear
    // the surface and liquid together, with the bottom hidden by the boot.
    let lastX,
        lastZ,
        vx = 0,
        vz = 0,
        tiltX = 0,
        tiltZ = 0;
    function meniscus(dt, reset) {
        if (reset || lastX === undefined) {
            vx = vz = tiltX = tiltZ = 0;
        } else if (dt > 0) {
            const dx = (vial.x - lastX) / dt,
                dz = (vial.z - lastZ) / dt;
            const magnitude = Math.max(
                dimensions.gravity * dt,
                Math.hypot(dx - vx, dz - vz) / 0.23
            );
            tiltX = MathUtils.damp(tiltX, (vx - dx) / magnitude, 13, dt);
            tiltZ = MathUtils.damp(tiltZ, (vz - dz) / magnitude, 13, dt);
            vx = dx;
            vz = dz;
        }
        lastX = vial.x;
        lastZ = vial.z;
    }
    function liquid(y, diameter, h, tint) {
        basis.makeScale(diameter, h, diameter);
        basis.elements[1] = tiltX * diameter * fill;
        basis.elements[9] = tiltZ * diameter * fill;
        kit.setMatrixAt(n, basis.setPosition(vial.x, y, vial.z));
        kit.setColorAt(n++, colour.setHex(tint));
    }
    const base = n;
    let raised = 0;
    let docked = 0,
        fill = 0,
        inspection = 0,
        run;
    return (state, robot, max, dt, snap) => {
        const { mark } = robot;
        const changed = run !== state.run;
        if (changed) {
            run = state.run;
            fill = inspection = docked = raised = 0;
        }
        const x = mark.x - cos(mark.yaw) * offset;
        const z = mark.z + sin(mark.yaw) * offset;
        const ready = hypot(x - nozzle, z - deep) < 0.009 && state.active === 'stir';
        docked = snap ? Number(ready) : MathUtils.damp(docked, Number(ready), 9, dt);
        const wet = state.wet;
        if (ready) fill = Math.max(fill, witness(wet));
        if (state.completed >= 5) fill = 1;
        const inject = docked * envelope(wet, 13.3, 13.74, 14.83, 15);
        const arrived =
            state.completed >= 5 &&
            Math.abs(angleDelta(mark.yaw, PI)) < 0.05 &&
            hypot(mark.x - delivery[0], mark.z - delivery[1]) < 0.035 &&
            !max.travel;
        // Finish the scan button press before reaching across to the vial.
        const checking =
            arrived && (state.completed === 6 || (state.active === 'assay' && state.phase > 0.54));
        if (checking && !snap) inspection += dt;
        else inspection = 0;
        const turn = envelope(inspection, 0, 0.7, 3.1, 3.95);
        const reach = envelope(inspection, 0.42, 0.94, 2.88, 3.24);
        const lift = envelope(inspection, 0.96, 1.58, 2.23, 2.86);
        raised = snap ? Number(arrived) : MathUtils.damp(raised, Number(arrived), 10, dt);
        const low = rest + travel * Math.max(docked, raised);
        vial.set(lerp(x, 4.553, lift), low + grip + 0.32 * lift, lerp(z, -2.578, lift));
        meniscus(dt, snap || changed);
        max.witness = vial;
        max.present = turn;
        max.hold = reach;
        max.lift = lift;
        // Small clearances between the mast stages remain visible at full
        // extension. The rotating base and the vial keep a common centre.
        n = base;
        const tip = top + 0.009 - 0.016 * inject;
        stem(nozzle, (1.235 + tip) / 2, deep, 0.0026, 1.235 - tip, chrome);
        stem(
            (x + mark.x) * 0.5,
            0.126,
            (z + mark.z) * 0.5,
            0.069,
            0,
            rubber,
            x - mark.x,
            z - mark.z
        );
        stem(x, 0.147, z, 0.091, 0.082, copper);
        stem(x, 0.378, z, 0.065, 0.455, ceramic);
        stem(x, 0.59, z, 0.072, 0.039, rubber);
        stem(x, 0.581, z, 0.075, 0.005, copper);
        stem(x, (0.599 + low) / 2, z, 0.037, low - 0.599, chrome);
        stem(x, low - 0.043, z, 0.05, 0.073, rubber);
        stem(x, low - 0.058, z, 0.052, 0.006, fill > 0.99 ? red : copper);
        stem(x, low - 0.012, z, 0.081, 0.018, ceramic);
        stem(x, low - 0.002, z, 0.065, 0.004, copper);
        const { x: a, y: b, z: c } = vial;
        const foot = b - grip;
        wall.position.set(a, foot + 0.048, c);
        stem(a, foot + 0.005, c, 0.038, 0.01, chrome);
        stem(a, foot + 0.011, c, 0.04, 0.006, rubber);
        if (fill > 0) {
            const height = charge * fill;
            // Bury three millimetres of the column in the opaque boot.
            const surface = foot + 0.014 + height;
            liquid(foot + 0.0125 + height / 2, bore, height + 0.003, 0x743310);
            liquid(surface, bore, 0.0008 * fill, 0xc98845);
            // Fill from the underside of the septum. The rate is the
            // derivative of the same smoothstep that drains the glass.
            if (ready && fill < 1) {
                const u = sampleProgress(wet);
                const flow = Math.sqrt(4 * u * (1 - u));
                const stream = foot + 0.072 - surface;
                stem(a, surface + stream * 0.5, c, 0.0026 * flow, stream, 0x914312);
                liquid(surface + 0.0004, 0.011 * flow, 0.0011 * flow, 0xf0b260);
            }
        }
        stem(a, foot + 0.075, c, 0.04, 0.008, rubber);
        stem(a, foot + 0.087, c, 0.036, 0.01, ceramic);
        stem(a, foot + 0.099, c, 0.037, 0.016, red);
        stem(a, foot + 0.108, c, 0.023, 0.004, rubber);
        // Etched rings at 5 mL intervals.
        for (let i = 1; i <= 6; i++) {
            const length = i % 2 ? 0.004 : 0.008;
            stem(a, foot + 0.014 + i * charge * 0.5, c - 0.016, 0.00048, 0, ceramic, length);
        }
        kit.count = n;
        kit.instanceMatrix.needsUpdate = kit.instanceColor.needsUpdate = true;
    };
}
