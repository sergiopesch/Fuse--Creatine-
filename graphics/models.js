import { lightCrew } from './lab-portrait.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshopt-js';

// The packed files are opaque binary data, independent of CDN compression.
// Keep Blender's exports usable on older browsers and during rolling deploys.
async function load(path) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    if (typeof DecompressionStream !== 'undefined') {
        try {
            const response = await fetch(path + '.bin');
            if (!response.ok) throw new Error('Model unavailable');
            const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
            const data = await new Response(stream).arrayBuffer();
            return await loader.parseAsync(data, path.slice(0, path.lastIndexOf('/') + 1));
        } catch {
            // A damaged or unsupported model should not disable the experience.
        }
    }
    return loader.loadAsync(path + '.glb');
}

export const loadBlock = () => load('/assets/models/fuse');
export async function loadTeam() {
    const cast = await load('/assets/lab/team');
    lightCrew(cast.scene);
    return cast;
}
