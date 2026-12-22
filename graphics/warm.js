import { breathe, paced } from './pace.js';

function materials(root) {
    const found = new Set();
    root.traverse(node => {
        for (const material of [node.material ?? []].flat()) found.add(material);
    });
    return found;
}

// The first frame used to build every shader and send every texture to the
// GPU in a single task. Do both ahead of it, one short step at a time.

// Drivers build shaders in the background, so start each part of the scene as
// soon as it exists. The lights must be final. The result also depends on the
// surface being drawn to, so pass the same target.
export function warmer(renderer, scene, camera, target = null) {
    const gl = renderer.getContext();
    const started = new Set();
    const found = new Set();
    const sent = new Set();
    function* shaders() {
        for (const child of scene.children.length ? [...scene.children] : [scene]) {
            if (started.has(child)) continue;
            // Three collects the lights from the whole scene by itself.
            // A branch with its own lights would count them a second time.
            let lights = false;
            child.traverse(node => (lights ||= !!node.isLight));
            if (lights) continue;
            started.add(child);
            renderer.setRenderTarget(target);
            renderer.compile(child, camera, scene);
            renderer.setRenderTarget(null);
            yield;
        }
    }
    // Bounds decide what is on screen. The first frame needs all of them.
    function* bounds() {
        for (const { geometry } of scene.getObjectsByProperty('isMesh', true)) {
            if (geometry.boundingSphere) continue;
            geometry.computeBoundingSphere();
            yield;
        }
    }
    function* textures() {
        for (const material of materials(scene)) {
            for (const value of Object.values(material)) if (value?.isTexture) found.add(value);
            for (const { value } of Object.values(material.uniforms ?? {}))
                if (value?.isTexture) found.add(value);
        }
        for (const texture of found) {
            if (texture.isRenderTargetTexture || texture.isDepthTexture) continue;
            // A photograph may still be downloading. Take it on the next pass.
            if (sent.has(texture) || !texture.image) continue;
            sent.add(texture);
            renderer.initTexture(texture);
            yield;
        }
    }
    function* programs() {
        for (const program of renderer.info.programs) {
            program.getUniforms();
            program.getAttributes();
            yield;
        }
    }
    return {
        start: () => paced(shaders()),
        // `pictures` settles when the last image has arrived.
        async finish(pictures) {
            await paced(shaders());
            await paced(bounds());
            // Asking for a result early would block on the driver.
            while (
                !gl.isContextLost() &&
                !renderer.info.programs.every(program => program.isReady())
            )
                await new Promise(resolve => setTimeout(resolve, 8));
            if (gl.isContextLost()) return;
            await paced(programs());
            await paced(textures());
            await pictures;
            if (gl.isContextLost()) return;
            await paced(textures());
            await breathe();
        },
    };
}
