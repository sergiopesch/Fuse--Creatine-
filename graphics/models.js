import { crewSteps } from './lab-portrait.js';
import { breathe, paced } from './pace.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshopt-js';
import { ImageLoader, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import { turnaroundSteps } from './lab-turnaround.js';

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
    const drape = picture('/assets/lab/drape.webp', pictures);
    drape.wrapS = RepeatWrapping;
    drape.anisotropy = 4;
    return drape;
}

function picture(url, pictures) {
    const texture = new Texture();
    pictures.push(
        new ImageLoader().loadAsync(url).then(image => {
            texture.image = image;
            texture.needsUpdate = true;
        })
    );
    return texture;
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
    const matte = picture('/assets/lab/portraits/mattes.webp', pictures);
    matte.flipY = false;
    const cast = await load('/assets/lab/team', pictures);
    cast.portraits = Promise.all(pictures);
    cast.portraits.catch(() => {});
    await breathe();
    await paced(crewSteps(cast.scene, drape, matte));
    return cast;
}

// The sides and backs of the crew. Resolves to a function that turns the right
// picture of everyone to the camera. The room works without them until then.
export async function loadTurnarounds(models) {
    const loading = [],
        pictures = {};
    for (const { name } of models) {
        if (name === 'pipette') continue;
        const map = picture('/assets/lab/turnarounds/' + name + '.webp', loading);
        map.flipY = false;
        map.colorSpace = SRGBColorSpace;
        map.anisotropy = 4;
        pictures[name] = map;
    }
    await Promise.all(loading);
    const turn = await paced(turnaroundSteps(models, pictures));
    turn.maps = Object.values(pictures);
    return turn;
}

export async function loadTeam() {
    const cast = await shapeTeam();
    await cast.portraits;
    return cast;
}
