import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;

// Skin in the neutral, metre-scale frame before the first pose. Each sleeve shares
// the working arm pivots. A half-angle joint preserves the elbow's cross-section
// when a researcher folds a forearm over the bench or lifts a vial.
export function fitUniform(model, id, spine, joints) {
    function elbow(arm, forearm) {
        const pivot = new THREE.Bone();
        pivot.position.copy(forearm.position);
        arm.add(pivot);
        return pivot;
    }
    const left = elbow(joints.armL, joints.forearmL);
    const right = elbow(joints.armR, joints.forearmR);
    const bones = [];
    const bone = joint => bones.push(joint) - 1;
    const back = bone(spine);
    const neck = bone(joints.head);
    const pelvis = bone(model);
    const sleeves = [
        { arm: bone(joints.armL), bend: bone(left), forearm: bone(joints.forearmL) },
        { arm: bone(joints.armR), bend: bone(right), forearm: bone(joints.forearmR) },
    ];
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

    function bind(i, a, b, t) {
        jointIndices[i] = a;
        jointIndices[i + 1] = b;
        weights[i] = 1 - t;
        weights[i + 1] = t;
    }
    function fit(i, panel, x, y) {
        if (panel?.shin !== undefined) {
            // Distribute the bend through one continuous knee panel.
            bind(i, panel.shin, panel.thigh, smoothstep(y, 0.4, 0.55));
        } else if (panel) {
            const { arm, bend, forearm } = panel;
            if (y < 1.12) bind(i, forearm, bend, smoothstep(y, 1.036, 1.12));
            else if (y < 1.21) bind(i, bend, arm, smoothstep(y, 1.12, 1.21));
            else
                bind(
                    i,
                    arm,
                    back,
                    smoothstep(y, 1.351, 1.474) * (1 - smoothstep(Math.abs(x), 0.13, 0.237))
                );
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
            bind(i, back, neck, 0.75 * smoothstep(y, 1.49, 1.56));
        } else {
            const shoulder =
                0.13 * smoothstep(Math.abs(x), 0.106, 0.191) * smoothstep(y, 1.266, 1.427);
            bind(i, back, sleeves[x > 0 ? 0 : 1].arm, shoulder * (1 - smoothstep(y, 1.427, 1.49)));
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
            v.fromBufferAttribute(a.position, j)
                .applyMatrix4(transform)
                .toArray(positions, 3 * i);
            fit(4 * i, bindings[panel], v.x, v.y);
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
    return () => {
        left.quaternion.identity().slerp(joints.forearmL.quaternion, 0.5);
        right.quaternion.identity().slerp(joints.forearmR.quaternion, 0.5);
    };
}
