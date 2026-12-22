// Sixty lamps around the glass, one for every tenth of the six seconds. The
// room and the instrument light the same ring from the same batch clock.
import {
    BoxGeometry,
    Color,
    DynamicDrawUsage,
    InstancedMesh,
    MeshBasicMaterial,
    Object3D,
} from 'three';
import { lamps, timer } from './pilot-timer.js';

const tints = {
    off: new Color(0x3a1a10),
    run: new Color(0xff5a24),
    met: new Color(0xfff0cf),
    late: new Color(0xb01608),
};

export function createCountdown(scene, height = 1.2305, radius = 0.0625) {
    const ring = new InstancedMesh(
        new BoxGeometry(0.0021, 0.0016, 0.0085),
        new MeshBasicMaterial({ toneMapped: false }),
        lamps
    );
    ring.instanceColor = null;
    const place = new Object3D();
    for (let i = 0; i < lamps; i++) {
        const angle = Math.PI - ((i + 0.5) / lamps) * 2 * Math.PI;
        place.position.set(Math.sin(angle) * radius, height, Math.cos(angle) * radius);
        place.rotation.y = angle;
        place.scale.setScalar(i % 10 ? 1 : 1.35);
        place.updateMatrix();
        ring.setMatrixAt(i, place.matrix);
        ring.setColorAt(i, tints.off);
    }
    ring.instanceColor.setUsage(DynamicDrawUsage);
    ring.computeBoundingSphere();
    scene.add(ring);
    let shown = '0off';
    return state => {
        const { lit, tone } = timer(state);
        const key = lit + tone;
        if (key === shown) return;
        shown = key;
        for (let i = 0; i < lamps; i++) ring.setColorAt(i, i < lit ? tints[tone] : tints.off);
        ring.instanceColor.needsUpdate = true;
    };
}
