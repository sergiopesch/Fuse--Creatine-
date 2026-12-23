import {
    BufferGeometry,
    Float32BufferAttribute,
    Mesh,
    MeshStandardMaterial,
    Vector3,
    MathUtils,
    DoubleSide,
} from 'three';

const { smoothstep } = MathUtils;
const bell = x => Math.exp(-x * x);

// The portable GLB uses three strips inside the oral cavity. Recover
// their placement from the decoded mesh. UVs and index order differ
// between exports, so follow connectivity in the mouth region.
function mouthFrame(mesh, point) {
    const g = mesh.geometry;
    const { position } = g.attributes;
    const links = new Map();
    for (let i = 0; i < position.count; i++) {
        const p = point(i);
        if (Math.abs(p.x) < 37 && p.y > 15 && p.y < 68 && p.z > 50) links.set(i, []);
    }
    const boundary = new Set();
    const index = g.index.array;
    for (let i = 0; i < index.length; i += 3) {
        for (let j = 0; j < 3; j++) {
            const a = index[i + j],
                b = index[i + ((j + 1) % 3)];
            if (links.has(a) && links.has(b)) {
                links.get(a).push(b);
                links.get(b).push(a);
            } else boundary.add(links.has(a) ? a : b);
        }
    }
    const remove = new Set();
    let upper;
    const visited = new Set();
    for (const i of links.keys()) {
        if (visited.has(i)) continue;
        const group = new Set([i]);
        let connected = false;
        for (const a of group) {
            visited.add(a);
            if (boundary.has(a)) connected = true;
            for (const j of links.get(a)) group.add(j);
        }
        if (connected || (group.size !== 52 && group.size !== 39)) continue;
        if (group.size === 52) upper = [...group].map(point);
        for (const a of group) remove.add(a);
    }
    if (!upper || remove.size !== 130) return;
    g.setIndex(Array.from(index).filter(i => !remove.has(i)));
    const left = Math.min(...upper.map(p => p.x)),
        right = Math.max(...upper.map(p => p.x));
    const width = (right - left) / 0.74;
    return {
        x: (left + right) * 0.5,
        y: Math.min(...upper.map(p => p.y)) + 0.024 * width,
        z: Math.max(...upper.map(p => p.z)),
        width,
    };
}

// Fit independent corrective poses in millimetres. Keep the original
// seven channels and all original position indices for attached hairs.
function controls(mesh, point, mm, mouth) {
    const { geometry: g } = mesh;
    const { position, socket } = g.attributes;
    const morphs = g.morphAttributes.position;
    function pose(name) {
        const attr = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
        attr.name = name;
        mesh.morphTargetDictionary[name] = morphs.length;
        mesh.morphTargetInfluences.push(0);
        morphs.push(attr);
        return (i, x, y, z) => attr.setXYZ(i, x / mm, y / mm, z / mm);
    }
    const squint = pose('CheekRaise'),
        bite = pose('LipBite'),
        lift = pose('LipLift'),
        slide = pose('JawShift'),
        press = pose('LipPress'),
        funnel = pose('LipFunnel');
    const lipUV = new Float32BufferAttribute(new Float32Array(2 * position.count), 2);
    g.setAttribute('lipUV', lipUV);
    for (let i = 0; i < position.count; i++) {
        const { x, y, z } = point(i);
        lipUV.setXY(i, (2 * (x - mouth.x)) / mouth.width, y - mouth.y);
        if (z < 26) continue;
        const side = Math.sign(x);
        const lateral = Math.abs(x);
        const cheek = bell((lateral - 48) / 23) * bell((y - 103) / 16) * smoothstep(z, 32, 71);
        const eye = bell((lateral - 37) / 15) * bell((y - 117) / 8) * smoothstep(z, 57, 81);
        // The lower lid moves farther than the upper lid. Interpolate
        // down the five intervening rows of cornea to keep them covered.
        const lid = socket.getW(i);
        const rim = morphs[6].getY(i) !== 0 || socket.getZ(i) !== 0;
        const tension = rim ? (1 - lid) * bell((lateral - 37) / 15) : eye;
        squint(
            i,
            side * 0.56 * cheek,
            1.78 * cheek + 1.49 * tension,
            0.93 * cheek + 0.27 * tension
        );
        const u = (2 * (x - mouth.x)) / mouth.width;
        const height = y - mouth.y - 1.6 * u * u;
        const front = smoothstep(z, 63, 101);
        const cushion = bell(u / 0.82) * front;
        const edge = cushion * bell(height / 9);
        // The sign of the jaw delta disambiguates the two edges where
        // they touch at rest. The lining follows the corresponding lip.
        const bottom = smoothstep(-morphs[0].getY(i) * mm, 0.4, 5.3);
        const lower = bottom * edge;
        const upper = (1 - bottom) * edge;
        bite(i, -u * lower, 2.45 * lower, -4.65 * lower);
        lift(i, 0.35 * u * upper, 2.25 * upper, 0.74 * upper);
        const travel = smoothstep(mouth.y - y, -5, 19) * smoothstep(z, 2, 89) * bell(u / 2.3);
        slide(i, 2.1 * travel, -0.31 * u * travel, -0.45 * travel);
        // Preserve lip contact on /p/, /b/ and /m/. Compress both
        // vermilion borders into the same midline.
        press(i, -1.12 * u * edge, -0.28 * height * edge, 1.48 * edge);
        // A rounded vowel keeps the centre open and seals the
        // lateral thirds. Scale by jaw excursion in the driver.
        const curl = bell(height / 12) * bell(u / 1.22) * front;
        // Follow an ellipse, or the lower lip hangs to a point.
        const round = Math.min(1, Math.abs(u) / 0.66);
        const close = (1.1 - Math.sqrt(1 - round * round)) * bell(height / 14) * front;
        const fall = -morphs[0].getY(i) * mm;
        funnel(i, -14 * u * curl, (fall - 2.46) * close, 3.4 * curl);
    }
}

// Loft each crown separately around the dental arch. The outer edges
// recede into the cheek, the incisors broaden towards their cutting edge
// and the narrower canines terminate in a shallow cusp.
function teeth(add, join, cap, mouth, style) {
    const { x, y, z, width } = mouth;
    const [size, overbite, cant, tone] = style;
    const scale = width / 61;
    for (const lower of [false, true]) {
        const sign = lower ? -1 : 1;
        for (const side of [-1, 1]) {
            let start = 0.03;
            const widths = lower ? [5.8, 6.4, 7.2, 6.9] : [8.6, 6.7, 7.5, 6.8];
            widths.forEach((span, k) => {
                const w = span * scale * size * (1 + side * 0.018 * Math.cos(k + cant));
                const centre = start + w * 0.5;
                start += w;
                const slope = side * centre * 0.038;
                const edge =
                    y +
                    (lower ? -3.1 : -overbite) +
                    0.002 * centre * centre +
                    (k === 1 ? 0.61 : 0) +
                    side * 0.19 * Math.sin(cant + k);
                const pigment = tone * (lower ? 0.4 : 0.9) * (1 - 0.17 * k);
                let previous;
                for (const [height, wide, depth, back, light] of [
                    [0, 0.79, 0.14, 1.33, 0.65],
                    [0.47, 0.96, 0.25, 0.69, 0.92],
                    [1.7, 1, 0.57, 0.22, 1],
                    [4.9, 0.96, 0.94, 0.15, 0.66],
                    [7.5, 0.85, 1, 0.72, 0.33],
                    [9, 0.7, 0.83, 1.27, 0.24],
                ]) {
                    const row = [];
                    for (let j = 0; j < 16; j++) {
                        const theta = (2 * Math.PI * j) / 16;
                        const c = Math.cos(theta),
                            s = Math.sin(theta);
                        const across = Math.sign(c) * Math.pow(Math.abs(c), 0.64);
                        const forward = Math.sign(s) * Math.pow(Math.abs(s), 0.63);
                        const dx = across * w * 0.495 * wide;
                        const dz = (forward - 1) * depth * 2.68;
                        const cusp = k === 2 ? 1.13 : 0.33;
                        const v =
                            height + cusp * across * across * (1 - height / 10) + cant * 0.037 * dx;
                        const p = new Vector3(
                            x + side * centre + dx + slope * dz,
                            edge + sign * v * (lower ? 0.84 : 1),
                            z +
                                (lower ? -3.18 : 0.82) -
                                0.019 * centre * centre -
                                slope * dx -
                                back +
                                dz
                        );
                        const pearl =
                            pigment *
                            light *
                            (0.42 + 0.58 * Math.max(0, forward)) *
                            (1 - 0.19 * Math.abs(across));
                        row.push(
                            add(p, lower ? 2 : 1, [
                                pearl,
                                pearl * (0.91 + 0.042 * light),
                                pearl * (0.74 + 0.11 * light),
                            ])
                        );
                    }
                    if (previous) join(previous, row);
                    else cap(row, true);
                    previous = row;
                }
                cap(previous, false);
            });
        }
    }
}

// A rounded tongue with a shallow median groove. Independent tip curl
// touches the alveolar ridge and protrusion reaches the incisors for TH.
function tongue(add, join, mouth) {
    let prev;
    for (let i = 0; i <= 16; i++) {
        const u = i / 16;
        const row = [];
        for (let k = 0; k < 28; k++) {
            const a = (2 * Math.PI * k) / 28;
            const radius = Math.sqrt(1 - u * u * 0.999999);
            const x = Math.cos(a) * radius * 19.8;
            const y = Math.sin(a) * radius * 3.8;
            const colour = 0.33 + 0.27 * Math.sin(a) + 0.2 * u;
            const p = new Vector3(
                mouth.x + x,
                mouth.y - 6.42 + y + 1.82 * u - 0.82 * bell(x / 2.2) * (1 - u),
                mouth.z - 23 + 16.62 * u
            );
            row.push(add(p, 3, [colour * 0.48, colour * 0.104, colour * 0.118], u));
        }
        if (prev) join(prev, row);
        prev = row;
    }
}

// A narrow, rolled waterline follows the actual eyelid margins.
// Keep its animation in the same draw as the other small features.
function margins(mesh, point, mm, add, join) {
    const { geometry: g } = mesh;
    const { socket } = g.attributes;
    const shapes = g.morphAttributes.position;
    const delta = (i, k) =>
        new Vector3().fromBufferAttribute(shapes[k], i).multiplyScalar(mm * 0.001);
    for (const side of [-1, 1])
        for (const top of [false, true]) {
            const rail = [];
            for (let i = 0; i < socket.count; i++) {
                if (socket.getZ(i) || Math.sign(point(i).x) !== side) continue;
                if (top ? socket.getW(i) > 0.999 : shapes[6].getY(i) * mm > 0.01) rail.push(i);
            }
            rail.sort((a, b) => point(a).x - point(b).x);
            let previous;
            for (const i of rail) {
                const p = point(i);
                const flow = [delta(i, 6), delta(i, 3), delta(i, 7)];
                const row = [];
                const r = (top ? 0.38 : 0.34) * (0.36 + 0.64 * bell((Math.abs(p.x) - 37) / 12));
                for (let k = 0; k < 8; k++) {
                    const a = (Math.PI * k) / 4;
                    const q = p.clone();
                    q.y += r * Math.cos(a);
                    q.z += 0.12 + r * Math.sin(a);
                    const tint = top ? [0.047, 0.021, 0.014] : [0.28, 0.121, 0.098];
                    row.push(add(q, top ? 4 : 5, tint, Math.sin(a), flow));
                }
                if (previous) join(previous, row);
                previous = row;
            }
        }
}

// Width, overbite, tilt and enamel shade.
const enamel = {
    mira: [0.98, 1.86, 0.58, 0.88],
    ava: [0.95, 1.57, -0.39, 0.96],
    theo: [1.02, 2.02, 0.88, 0.82],
    nina: [1, 1.67, -0.85, 0.91],
    max: [1.04, 1.93, 0.44, 0.86],
    jules: [0.98, 1.72, -0.69, 0.84],
};

export function fitArticulation(mesh, id) {
    const packed = mesh.parent.name.endsWith('_head');
    const head = packed ? mesh.parent : mesh;
    const mm = packed ? mesh.scale.x * 1000 : 1000;
    const origin = packed ? mesh.position.clone().multiplyScalar(1000) : new Vector3();
    const pos = mesh.geometry.attributes.position;
    const point = i => new Vector3().fromBufferAttribute(pos, i).multiplyScalar(mm).add(origin);
    const mouth = mouthFrame(mesh, point);
    if (!mouth) throw new Error('Dental anchors missing on ' + id);
    controls(mesh, point, mm, mouth);
    const tip = (head.userData.tongue = new Float32Array(2));
    const positions = [],
        tints = [],
        types = [],
        index = [];
    const motion = [[], [], []];
    function add(p, type, rgb, u = 0, flow) {
        for (let k = 0; k < 3; k++) {
            if (flow) flow[k].toArray(motion[k], motion[k].length);
            else motion[k].push(0, 0, 0);
        }
        positions.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
        types.push(type, u);
        tints.push(...rgb);
        return positions.length / 3 - 1;
    }
    function join(a, b) {
        for (let i = 0; i < a.length; i++) {
            const j = (i + 1) % a.length;
            index.push(a[i], a[j], b[j], b[j], b[i], a[i]);
        }
    }
    function cap(row, reverse) {
        for (let j = 2; j < row.length; j++) {
            if (reverse) index.push(row[0], row[j], row[j - 1]);
            else index.push(row[0], row[j - 1], row[j]);
        }
    }
    teeth(add, join, cap, mouth, enamel[id]);
    tongue(add, join, mouth);
    margins(mesh, point, mm, add, join);
    const g = new BufferGeometry();
    motion.forEach((values, k) => g.setAttribute('rim' + k, new Float32BufferAttribute(values, 3)));
    g.setAttribute('position', new Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new Float32BufferAttribute(tints, 3));
    g.setAttribute('oral', new Float32BufferAttribute(types, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.47, side: DoubleSide });
    mat.customProgramCacheKey = () => 'fuse-dental';
    mat.onBeforeCompile = shader => {
        shader.uniforms.oralPose = { value: mesh.morphTargetInfluences };
        shader.uniforms.tonguePose = { value: tip };
        shader.uniforms.lidLead = { value: mesh.material.lidLead };
        const data = 'varying vec3 oralState; varying vec2 vDetail; varying float rounded;\n';
        shader.vertexShader =
            data +
            'attribute vec3 rim0,rim1,rim2; uniform float lidLead; attribute vec2 oral; uniform vec2 tonguePose; uniform float oralPose[13];\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
            #include <begin_vertex>
            float jaw = oralPose[0];
            vDetail = oral;
            float soft = step(2.5,oral.x);
            if(oral.x>3.5){
                float blink=oralPose[6];
                blink+=sign(position.x)*lidLead*blink*(1.-blink);
                transformed+=rim0*blink+rim1*oralPose[3]+rim2*oralPose[7];
            }else{
                float hinge = step(1.5,oral.x);
                float tip = oral.y*oral.y;
                // Rounded lips close in front of the teeth.
                transformed.z -= (1.-soft)*.004*oralPose[12];
                transformed.y -= hinge*(1.-soft)*.0045*oralPose[12];
                transformed += hinge*vec3(.00197*oralPose[10],-.00595*jaw,-.00194*jaw);
                transformed += soft*tip*vec3(0.,.009*tonguePose.x+.0027*jaw-.00365*tonguePose.y,
                    .0126*tonguePose.y-.002*tonguePose.x);
                transformed.y += soft*jaw*.0051;
            }
            rounded = oralPose[12];
            oralState = vec3(soft,jaw,oralPose[9]+soft*(.5*tonguePose.x+1.4*tonguePose.y));`
            );
        shader.fragmentShader =
            data +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
            if(vDetail.x>3.5){
                float wet = smoothstep(.7,1.,vDetail.y)*step(4.5,vDetail.x);
                outgoingLight = outgoingLight*.56+.24*diffuseColor.rgb + vec3(.043,.039,.038)*wet;
            }else{
                float reveal = smoothstep(.04,.92,oralState.y+.42*oralState.z);
                float soft = oralState.x;
                float rim = 1.-abs(dot(normal,normalize(vViewPosition)));
                vec3 ivory = diffuseColor.rgb;
                outgoingLight *= (.16+.38*reveal)*(1.-.62*rim);
                outgoingLight += ivory*(.03+.11*reveal)*(1.+soft);
                outgoingLight *= 1.-(1.-soft)*.72*min(1.,rounded);
                outgoingLight *= 1.-.52*soft;
                outgoingLight += soft*vec3(.014,.002,.003)*reveal;
            }
            #include <opaque_fragment>`
            );
    };
    const arch = new Mesh(g, mat);
    arch.name = id + '_dentition';
    arch.raycast = () => {};
    return () => head.add(arch);
}
