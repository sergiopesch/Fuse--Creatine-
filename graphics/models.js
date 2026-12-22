import { crewSteps } from './lab-portrait.js';
import { breathe, paced } from './pace.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshopt-js';

// Every buffer used to unpack in one long task. Give each its own.
let queue = Promise.resolve();
const decoder = {
    supported: true,
    ready: MeshoptDecoder.ready,
    decodeGltfBufferAsync(...packed) {
        const turn = queue.then(breathe);
        const buffer = turn.then(() => MeshoptDecoder.decodeGltfBufferAsync(...packed));
        queue = buffer.catch(() => {});
        return buffer;
    },
};

// The packed files are opaque binary data, independent of CDN compression.
// Keep Blender's exports usable on older browsers and during rolling deploys.
async function load(path) {
    const loader = new GLTFLoader().setMeshoptDecoder(decoder);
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
    await breathe();
    await paced(crewSteps(cast.scene));
    return cast;
}
