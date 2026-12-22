import { MeshoptDecoder } from 'meshopt-js';
import { breathe } from './pace.js';

function check(ok) {
    if (!ok) throw new Error('Unsupported FUSE block');
}

// Only the Blender tablet and its gltfpack -vpf equivalent. Both are GLB 2
// with one embedded BIN chunk and two translation-only root nodes.
async function unpack(file) {
    const header = new DataView(file);
    const word = offset => header.getUint32(offset, true);
    check(word(0) === 0x46546c67 && word(4) === 2 && word(8) === file.byteLength);
    const jsonLength = word(12);
    const binary = 28 + jsonLength;
    check(word(16) === 0x4e4f534a && word(binary - 4) === 0x004e4942);
    check(binary + word(binary - 8) === file.byteLength);
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, jsonLength)));
    const views = new Map();

    function data(id, stride, mode, filter) {
        const view = doc.bufferViews[id];
        const packed = view.extensions?.EXT_meshopt_compression;
        const source = packed || view;
        const { byteOffset = 0, byteLength } = source;
        check(source.buffer === 0 && (view.byteStride ?? stride) === stride);
        check(Number.isInteger(byteOffset) && byteOffset >= 0);
        check(Number.isInteger(byteLength) && byteLength > 0);
        const bytes = new Uint8Array(file, binary + byteOffset, byteLength);
        if (!packed) return bytes;
        check(packed.mode === mode && packed.filter === filter && packed.byteStride === stride);
        check(Number.isInteger(packed.count) && packed.count > 0 && packed.count <= 65536);
        check(packed.count * stride === view.byteLength);
        // All three materials share each compressed view. Decode it once,
        // then expose only the accessor's range to the WebGL upload.
        if (!views.has(id)) {
            const result = new Uint8Array(view.byteLength);
            MeshoptDecoder.decodeGltfBuffer(result, packed.count, stride, bytes, mode, filter);
            views.set(id, result);
        }
        return views.get(id);
    }

    function read(id, field) {
        const a = doc.accessors[id];
        const { count, componentType, byteOffset = 0 } = a;
        const indices = field === 'indices';
        const signed = field === 'normal' && componentType === 5120;
        check(!a.sparse && a.type === (indices ? 'SCALAR' : 'VEC3'));
        check((a.normalized ?? false) === signed);
        check(
            Number.isInteger(count) && count > 0 && Number.isInteger(byteOffset) && byteOffset >= 0
        );
        let Type = Float32Array;
        if (indices) {
            check(componentType === 5123 || componentType === 5125);
            Type = componentType === 5123 ? Uint16Array : Uint32Array;
        } else if (signed) Type = Int8Array;
        else check(componentType === 5126);
        const width = indices ? 1 : signed ? 4 : 3;
        const stride = Type.BYTES_PER_ELEMENT * width;
        const mode = indices ? 'TRIANGLES' : 'ATTRIBUTES';
        const filter = indices ? undefined : signed ? 'OCTAHEDRAL' : 'EXPONENTIAL';
        const bytes = data(a.bufferView, stride, mode, filter);
        check(byteOffset + count * stride <= bytes.byteLength);
        const values = new Type(bytes.buffer, bytes.byteOffset + byteOffset, count * width);
        if (!signed) return values;
        // Meshopt reconstructs xyz in a padded four-byte slot. Match WebGL's
        // signed-normalized attribute conversion, including the -128 endpoint.
        const normals = new Float32Array(count * 3);
        for (let i = 0, j = 0; i < values.length; i += 4) {
            normals[j++] = Math.max(-1, values[i] / 127);
            normals[j++] = Math.max(-1, values[i + 1] / 127);
            normals[j++] = Math.max(-1, values[i + 2] / 127);
        }
        return normals;
    }

    const parts = [];
    const materials = new Set(['Powder', 'Recess', 'Vermilion']);
    for (const id of doc.scenes[doc.scene].nodes) {
        const node = doc.nodes[id];
        check(
            !node.children &&
                !node.matrix &&
                !node.rotation &&
                !node.scale &&
                node.skin === undefined
        );
        const origin = node.translation ?? [0, 0, 0];
        check(origin.length === 3 && origin.every(Number.isFinite));
        for (const part of doc.meshes[node.mesh].primitives) {
            const name = doc.materials[part.material].name;
            check(materials.delete(name) && (part.mode ?? 4) === 4 && !part.targets);
            // The page may already be scrolling. Unpack one buffer per task.
            const positions = read(part.attributes.POSITION, 'position');
            await breathe();
            const normals = read(part.attributes.NORMAL, 'normal');
            await breathe();
            const indices = read(part.indices, 'indices');
            await breathe();
            check(positions.length === normals.length && indices.length % 3 === 0);
            check(positions.every(Number.isFinite) && normals.every(Number.isFinite));
            check(indices.every(index => index * 3 < positions.length));
            parts.push({ name, positions, normals, indices, origin });
        }
    }
    check(materials.size === 0);
    return parts;
}

export async function loadStudioModel() {
    if (typeof DecompressionStream !== 'undefined') {
        try {
            const response = await fetch('/assets/models/fuse.bin');
            check(response.ok);
            const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
            return await unpack(await new Response(stream).arrayBuffer());
        } catch {
            // A missing, damaged or incompatible packed model can use the original.
        }
    }
    const source = await fetch('/assets/models/fuse.glb');
    check(source.ok);
    return unpack(await source.arrayBuffer());
}
