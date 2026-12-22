import { crewSteps } from './lab-portrait.js';
import { breathe, paced } from './pace.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshopt-js';
import { ImageLoader, RepeatWrapping, Texture } from 'three';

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

// The hair, eyes and mouth are fitted to the mesh alone. Hand the parser an
// empty texture so that work need not wait for the photographs to arrive.
function later(pictures) {
    return parser => {
        const images = parser.textureLoader;
        parser.textureLoader = {
            load(url, done) {
                const texture = new Texture();
                pictures.push(
                    new Promise((resolve, reject) => {
                        const fill = result => {
                            texture.image = result.isTexture ? result.image : result;
                            texture.needsUpdate = true;
                            resolve();
                        };
                        images.load(url, fill, undefined, reject);
                    })
                );
                done(texture);
            },
        };
        return { name: 'FUSE_later' };
    };
}

// Folds of the lab coats, simulated by graphics/blender/drape.py.
function foldMap(pictures) {
    const drape = new Texture();
    drape.wrapS = RepeatWrapping;
    drape.anisotropy = 4;
    pictures.push(
        new ImageLoader().loadAsync('/assets/lab/drape.webp').then(image => {
            drape.image = image;
            drape.needsUpdate = true;
        })
    );
    return drape;
}

// The packed files are opaque binary data, independent of CDN compression.
// Keep Blender's exports usable on older browsers and during rolling deploys.
async function load(path, pictures) {
    const loader = new GLTFLoader().setMeshoptDecoder(decoder);
    if (pictures) loader.register(later(pictures));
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
// Resolves once the crew is shaped. Await `portraits` before drawing them.
export async function shapeTeam() {
    const pictures = [];
    const drape = foldMap(pictures);
    const cast = await load('/assets/lab/team', pictures);
    cast.portraits = Promise.all(pictures);
    cast.portraits.catch(() => {});
    await breathe();
    await paced(crewSteps(cast.scene, drape));
    return cast;
}

export async function loadTeam() {
    const cast = await shapeTeam();
    await cast.portraits;
    return cast;
}
