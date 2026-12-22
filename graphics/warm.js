import { breathe, paced } from './pace.js';

function materials(root) {
    const found = new Set();
    root.traverse(node => {
        for (const material of [node.material ?? []].flat()) found.add(material);
    });
    return found;
}

// The first frame used to build every shader and send every texture to the
// GPU in a single task. Do both ahead of it, one short step at a time. The
// result depends on the surface being drawn to, so pass the same target.
export async function warm(renderer, scene, camera, target = null) {
    const gl = renderer.getContext();
    function* steps() {
        for (const child of scene.children.length ? scene.children : [scene]) {
            // Three collects the lights from the whole scene by itself.
            // A branch with its own lights would count them a second time.
            let lights = false;
            child.traverse(node => (lights ||= !!node.isLight));
            if (lights) continue;
            renderer.setRenderTarget(target);
            renderer.compile(child, camera, scene);
            renderer.setRenderTarget(null);
            yield;
        }
        const textures = new Set();
        for (const material of materials(scene)) {
            for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
            for (const { value } of Object.values(material.uniforms ?? {}))
                if (value?.isTexture) textures.add(value);
        }
        for (const texture of textures) {
            if (texture.isRenderTargetTexture || texture.isDepthTexture) continue;
            renderer.initTexture(texture);
            yield;
        }
    }
    await paced(steps());
    // Bounds decide what is on screen. The first frame needs all of them.
    function* bounds() {
        const meshes = scene.getObjectsByProperty('isMesh', true);
        for (const { geometry } of meshes) {
            if (geometry.boundingSphere) continue;
            geometry.computeBoundingSphere();
            yield;
        }
    }
    await paced(bounds());
    // Drivers link in the background. Asking for a result would block on it.
    while (!gl.isContextLost() && !renderer.info.programs.every(program => program.isReady()))
        await new Promise(resolve => setTimeout(resolve, 8));
    function* programs() {
        for (const program of renderer.info.programs) {
            program.getUniforms();
            program.getAttributes();
            yield;
        }
    }
    if (!gl.isContextLost()) await paced(programs());
    await breathe();
}
