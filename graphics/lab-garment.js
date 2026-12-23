import * as THREE from 'three';
import { fitLikeness } from './lab-likeness.js';

const { smoothstep, clamp } = THREE.MathUtils;

// Skin in the neutral, metre-scale frame before the first pose. Each sleeve shares
// the working arm pivots. A half-angle joint preserves the elbow's cross-section
// when a researcher folds a forearm over the bench or lifts a vial.
export function fitUniform(model, id, spine, joints) {
    // The clavicle translates with a reach, while the sleeve rotates
    // more than the fabric over the shoulder blade. Intermediate bones
    // let the cloth roll around both joints without changing hand IK.
    function roll(joint) {
        const pivot = new THREE.Bone();
        pivot.position.copy(joint.position);
        joint.parent.add(pivot);
        return pivot;
    }
    const bones = [];
    const bone = joint => bones.push(joint) - 1;
    const back = bone(spine);
    const neck = bone(joints.head);
    const pelvis = bone(model);
    function sleeve(upper, lower) {
        const shoulder = roll(upper);
        const elbow = roll(lower);
        return {
            arm: bone(upper),
            bend: bone(elbow),
            forearm: bone(lower),
            cap: bone(shoulder),
            width: Math.abs(upper.position.x) / 0.187,
            drape() {
                shoulder.position.copy(upper.position);
                shoulder.quaternion.identity().slerp(upper.quaternion, 0.31);
                elbow.quaternion.identity().slerp(lower.quaternion, 0.5);
            },
        };
    }
    const sleeves = [sleeve(joints.armL, joints.forearmL), sleeve(joints.armR, joints.forearmR)];
    const trousers = [
        { thigh: bone(joints.legL), shin: bone(joints.shinL) },
        { thigh: bone(joints.legR), shin: bone(joints.shinR) },
    ];
    const hem = [back, pelvis, trousers[0].thigh, trousers[1].thigh];
    const panels = ['coat', 'sleeveL', 'sleeveR', 'trouserL', 'trouserR'].map(key =>
        model.getObjectByName(id + '_' + key)
    );
    const bindings = [null, ...sleeves, ...trousers];
    const meshes = panels.map(part => part.getObjectByProperty('isMesh', true));
    const vertices = meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
    const indices = meshes.reduce((n, m) => n + m.geometry.index.count, 0);
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(3 * vertices);
    const normals = new Float32Array(3 * vertices);
    const colors = new Uint8Array(3 * vertices);
    const jointIndices = new Uint8Array(4 * vertices);
    const weights = new Float32Array(4 * vertices);
    const triangles = new Uint16Array(indices);
    // Position around each tube of cloth, height on the shared fold map and
    // how strongly it applies.
    const panels4 = new Float32Array(4 * vertices);
    function unwrap(i, panel, x, y, z, light) {
        const width = sleeves[0].width;
        const tube = bindings[panel];
        if (tube?.shin !== undefined) {
            // Trousers borrow the sleeve and stretch it from hip to ankle.
            const middle = Math.sign(x) * 0.1;
            panels4.set([x - middle, z, 0.02 + 0.45 * smoothstep(y, 0.08, 0.95), 0.55], i);
        } else if (tube) {
            const t = (y - 0.872) / 0.578;
            const side = Math.sign(x);
            const centre =
                0.264 - 0.024 * smoothstep(y, 0.9, 1.12) - 0.078 * smoothstep(y, 1.1, 1.46);
            const depth = 0.1 * (1 - smoothstep(y, 0.84, 1.13));
            // Gather less towards the cuff, where the glove holds the cloth.
            const strength = light * (0.58 + 0.42 * smoothstep(y, 1.08, 1.24));
            panels4.set(
                [side * x - centre * width, z - depth, 0.496 * clamp(t, 0.01, 1), strength],
                i
            );
        } else {
            const t = (y - 0.7) / 0.75;
            const front = smoothstep(z, 0, 0.07) * (1 - smoothstep(Math.abs(x), 0.05, 0.15));
            const strength = light * (1 - 0.5 * front) * (1 - smoothstep(y, 1.38, 1.45));
            panels4.set(
                [x / (0.156 * width), z / 0.112, 0.504 + 0.49 * clamp(t, 0, 1), strength],
                i
            );
        }
    }

    function bind(i, a, b, t) {
        jointIndices[i] = a;
        jointIndices[i + 1] = b;
        weights[i] = 1 - t;
        weights[i + 1] = t;
    }
    function fit(i, panel, x, y, z) {
        if (panel?.shin !== undefined) {
            // Distribute the bend through one continuous knee panel.
            bind(i, panel.shin, panel.thigh, smoothstep(y, 0.4, 0.55));
        } else if (panel) {
            const { arm, bend, forearm, cap, width } = panel;
            if (y < 1.225) {
                // Let the outside seam round the elbow. Fabric at the
                // inside of the bend folds into a narrower band.
                const span = 0.1 - 0.034 * smoothstep(z, -0.047, 0.054);
                if (y < 1.12) bind(i, forearm, bend, smoothstep(y, 1.12 - span, 1.12));
                else bind(i, bend, arm, smoothstep(y, 1.12, 1.12 + span));
            } else {
                const lateral = Math.abs(x) / width;
                const crest = smoothstep(y, 1.309, 1.447);
                const anchor = 1 - smoothstep(lateral, 0.111, 0.168);
                const turn = smoothstep(lateral, 0.19, 0.257);
                jointIndices[i] = arm;
                jointIndices[i + 1] = cap;
                jointIndices[i + 2] = back;
                const raised = crest * (1 - 0.65 * turn);
                weights[i] = 1 - raised;
                weights[i + 1] = raised * (1 - anchor);
                weights[i + 2] = raised * anchor;
            }
        } else if (y < 1.02) {
            // The waist follows the pelvis. Split the skirt's weight across
            // both thighs at the placket so a leading knee can lift the hem.
            const waist = smoothstep(y, 0.87, 1.02);
            const legs = 0.63 * (1 - smoothstep(y, 0.67, 0.91));
            const lateral = smoothstep(x, -0.065, 0.065);
            jointIndices.set(hem, i);
            weights[i] = waist;
            weights[i + 1] = 1 - waist - legs;
            weights[i + 2] = legs * lateral;
            weights[i + 3] = legs * (1 - lateral);
        } else if (y > 1.49) {
            const nape = (1 - smoothstep(z, -0.014, 0.016)) * smoothstep(y, 1.513, 1.582);
            bind(i, back, neck, (0.75 + 0.21 * nape) * smoothstep(y, 1.49, 1.56));
        } else {
            // A reaching shoulder draws the back yoke forward. Keep the
            // lapels and centre seam anchored around the top of the spine.
            const { cap, width } = sleeves[x > 0 ? 0 : 1];
            const shoulder =
                smoothstep(Math.abs(x) / width, 0.074, 0.174) *
                smoothstep(y, 1.21, 1.422) *
                (1 - smoothstep(y, 1.44, 1.49));
            const blade = 0.88 - 0.4 * smoothstep(z, 0.02, 0.12);
            bind(i, back, cap, shoulder * blade);
        }
    }

    // gltfpack stores vertex positions in quantized child meshes. Bake those
    // transforms once and submit all panels as one draw per uniform.
    model.updateWorldMatrix(true, true);
    const inverse = model.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    let offset = 0,
        index = 0;
    meshes.forEach((mesh, panel) => {
        const transform = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(transform);
        const a = mesh.geometry.attributes;
        for (let j = 0; j < a.position.count; j++) {
            const i = j + offset;
            v.fromBufferAttribute(a.position, j).applyMatrix4(transform);
            // Taper the nape. A wide one shows as a dark wing beside the jaw
            // when the head and the shoulders point in different directions.
            if (!panel && v.y > 1.47 && a.color.getY(j) < 0.3) {
                const nape = (1 - smoothstep(v.z, -0.014, 0.018)) * smoothstep(v.y, 1.47, 1.53);
                v.x *= 1 - 0.13 * nape;
            }
            v.toArray(positions, 3 * i);
            // Only cotton creases. Knitwear, skin and metal are darker.
            const cotton = panel > 2 ? 1 : smoothstep(a.color.getY(j), 0.3, 0.5);
            unwrap(4 * i, panel, v.x, v.y, v.z, cotton);
            fit(4 * i, bindings[panel], v.x, v.y, v.z);
            v.fromBufferAttribute(a.normal, j)
                .applyNormalMatrix(normalMatrix)
                .toArray(normals, 3 * i);
            v.fromBufferAttribute(a.color, j)
                .multiplyScalar(255)
                .round()
                .toArray(colors, 3 * i);
        }
        const src = mesh.geometry.index;
        for (let j = 0; j < src.count; j++) triangles[index++] = offset + src.getX(j);
        offset += a.position.count;
    });
    geometry.setAttribute('panel', new THREE.BufferAttribute(panels4, 4));
    geometry.setIndex(new THREE.BufferAttribute(triangles, 1));
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(jointIndices, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    const coat = new THREE.SkinnedMesh(geometry, meshes[0].material);
    coat.name = panels[0].name;
    panels.forEach(part => part.removeFromParent());
    model.add(coat);
    coat.bind(new THREE.Skeleton(bones), model.matrixWorld);
    coat.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.1);
    fitLikeness(model, id, coat, joints.head);
    return () => {
        sleeves[0].drape();
        sleeves[1].drape();
    };
}
