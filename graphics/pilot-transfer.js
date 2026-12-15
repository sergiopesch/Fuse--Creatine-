// The assay line feeds the optical cells automatically. Pipette collects
// a separate witness vial so Max can look at the same batch by hand.
import {
    CylinderGeometry,
    InstancedMesh,
    MeshStandardMaterial,
    Matrix4,
    Vector3,
    Quaternion,
    Color,
    MathUtils,
    DynamicDrawUsage,
} from 'three';
import { envelope, angleDelta } from './lab-blocking.js';

const { smoothstep, lerp } = MathUtils;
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

export function createTransfer(scene) {
    // One draw call for the spindle, travel rails, port and graduated vial.
    const kit = new InstancedMesh(
        new CylinderGeometry(0.5, 0.5, 1, 20),
        new MeshStandardMaterial({ metalness: 0.33, roughness: 0.36 }),
        48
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

    // A take-off from the chamber base runs above the stone counter. The
    // needle moves only when the septum is aligned beneath the tap.
    stem(0.862, 1.119, deep, 0.035, 0, chrome, 0.858);
    stem(1.126, 1.22, deep, 0.067, 0.36, chrome);
    stem(1.126, 1.085, deep, 0.156, 0.09, rubber);
    stem(1.126, 1.128, deep, 0.163, 0.012, copper);
    stem(1.126, 1.297, deep, 0.086, 0.068, rubber);
    stem(1.126, 1.306, deep, 0.093, 0.009, red);
    stem((nozzle + 1.126) / 2, 1.374, deep, 0.047, 0, chrome, nozzle - 1.126);
    stem(nozzle, 1.351, deep, 0.063, 0.094, copper);
    stem(nozzle, 1.319, deep, 0.068, 0.012, rubber);
    const base = n;
    let raised = 0;
    let docked = 0,
        fill = 0,
        inspection = 0,
        run;
    return (state, robot, max, dt, snap) => {
        const { mark } = robot;
        if (run !== state.run) {
            run = state.run;
            fill = inspection = docked = 0;
        }
        const x = mark.x - cos(mark.yaw) * offset;
        const z = mark.z + sin(mark.yaw) * offset;
        const ready = hypot(x - nozzle, z - deep) < 0.009 && state.active === 'stir';
        docked = snap ? Number(ready) : MathUtils.damp(docked, Number(ready), 9, dt);
        const wet = state.wet;
        if (ready) fill = Math.max(fill, smoothstep(wet, 13.8, 14.84));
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
        const low = 0.992 + 0.117 * Math.max(docked, raised);
        vial.set(lerp(x, 4.553, lift), low + 0.074 + 0.31 * lift, lerp(z, -2.578, lift));
        max.witness = vial;
        max.present = turn;
        max.hold = reach;
        max.lift = lift;
        // Small clearances between the mast stages remain visible at full
        // extension. The rotating base and the vial keep a common centre.
        n = base;
        stem(nozzle, 1.29 - inject * 0.026, deep, 0.013, 0.044 + inject * 0.052, chrome);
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
        stem(x, 0.147, z, 0.123, 0.082, copper);
        stem(x, 0.378, z, 0.093, 0.455, ceramic);
        stem(x, 0.59, z, 0.109, 0.039, rubber);
        stem(x, 0.581, z, 0.113, 0.008, copper);
        stem(x, (0.599 + low) / 2, z, 0.057, low - 0.599, chrome);
        stem(x, low - 0.072, z, 0.078, 0.12, rubber);
        stem(x, low - 0.087, z, 0.082, 0.012, fill > 0.99 ? red : copper);
        stem(x, low - 0.018, z, 0.144, 0.032, ceramic);
        stem(x, low - 0.002, z, 0.128, 0.009, copper);
        const { x: a, y: b, z: c } = vial;
        const foot = b - 0.074;
        stem(a, foot + 0.01, c, 0.09, 0.019, chrome);
        stem(a, foot + 0.067, c, 0.078, 0.11, 0x8f8373);
        const fluid = 0.003 + 0.089 * fill;
        stem(a, foot + 0.017 + fluid * 0.5, c, 0.08, fluid, 0x693214);
        stem(a, foot + 0.017 + fluid, c, 0.081, 0.005, 0xe7aa68);
        stem(a, foot + 0.122, c, 0.087, 0.027, ceramic);
        stem(a, foot + 0.145, c, 0.095, 0.022, red);
        stem(a, foot + 0.158, c, 0.06, 0.007, rubber);
        for (let i = 0; i < 4; i++) stem(a, foot + 0.031 + i * 0.017, c, 0.081, 0.0015, copper);
        kit.count = n;
        kit.instanceMatrix.needsUpdate = kit.instanceColor.needsUpdate = true;
    };
}
