// The reference portrait, worn by the 3D figure. A sheet follows the front of
// the head, the hair, the neck and the coat, moves with the same bones and
// shows the photograph itself, loose hairs included. It fades as the figure
// turns away and the modelled hair, skin and cloth take over.
import { Matrix4, Vector2, Vector3 } from 'three';
import { guides } from './hair-guides.js';
import { castOnto, drape, emptyGrid, FACE, HEAD, sew } from './lab-sheet.js';

const { abs, atan2, floor, hypot, max, min } = Math;
const order = ['mira', 'theo', 'ava', 'max', 'nina', 'jules'];

// How squarely the viewer faces the head and the chest, and a wider reading
// for the face alone. Every material of one person shares them.
export function createSight() {
    return { value: new Vector3() };
}

const eye = new Vector3(),
    inverse = new Matrix4();
function facing(matrixWorld, camera, narrow, wide, y) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    eye.applyMatrix4(inverse.copy(matrixWorld).invert());
    const turn = abs(atan2(eye.x, eye.z)),
        tilt = abs(atan2(eye.y - y, hypot(eye.x, eye.z)));
    const t = min(1, max(0, (wide - hypot(turn, 1.15 * tilt)) / (wide - narrow)));
    return t * t * (3 - 2 * t);
}

// Millimetres on the head for a point of the portrait, and back.
function projection(id) {
    const { eye: centre, axis, stretch } = guides[id];
    const k2 = axis[0] ** 2 + axis[1] ** 2;
    return {
        from(u, v) {
            const px = u * 412 - centre[0],
                py = v * 412 - centre[1];
            return [px * axis[0] + py * axis[1], 122 - (py * axis[0] - px * axis[1]) * stretch];
        },
        at(x, y) {
            const v = (122 - y) / stretch;
            return [
                (centre[0] + (x * axis[0] - v * axis[1]) / k2) / 412,
                (centre[1] + (x * axis[1] + v * axis[0]) / k2) / 412,
            ];
        },
    };
}

function within(node, group) {
    while (node && node !== group) node = node.parent;
    return !!node;
}

export function fitLikeness(model, id, coat, head) {
    const face = head.getObjectsByProperty('isMesh', true).find(m => m.material.sight);
    const locks = head.getObjectByName(id + '_locks');
    if (!face || !locks) return;
    const { sight, matte, map } = face.material;
    const { from, at } = projection(id);
    // From the neutral figure to millimetres on the head.
    model.updateWorldMatrix(true, true);
    const toModel = inverse.copy(model.matrixWorld).invert().multiply(head.matrixWorld).clone();
    toModel.scale(new Vector3(0.001, 0.001, 0.001));
    const toHead = toModel.clone().invert();
    const frame = new Matrix4();
    const grid = emptyGrid();
    const { depth, source } = grid;
    const upright = p => {
        const [u, v] = at(p.x, p.y);
        return p.set(u, v, p.z);
    };
    const cast = (mesh, matrix, mark, use) => castOnto(grid, mesh, matrix, upright, mark, use);
    const rest = inverse.copy(head.matrixWorld).invert().clone();
    const local = mesh =>
        frame.makeScale(1000, 1000, 1000).multiply(rest).multiply(mesh.matrixWorld);
    cast(face, local(face), (_, z) => (z > 62 ? FACE : HEAD));
    const { cover } = locks.geometry.attributes;
    cast(
        locks,
        local(locks),
        () => HEAD,
        i => cover.getX(i) > 0.4
    );
    cast(coat, toHead, i => i);

    // The other views are draped later, when this figure is no longer at rest.
    model.userData.anatomy = {
        face,
        locks,
        coat,
        head,
        toModel,
        toHead,
        onHead: [local(face).clone(), local(locks).clone()],
        sight,
        // Glasses, jewellery, lashes and brows, which the side views include.
        extras: head
            .getObjectsByProperty('isMesh', true)
            .filter(m => m !== face && !within(m, locks) && !m.name.endsWith('_dentition')),
    };
    const solid = drape(grid);
    const p = new Vector3();
    function place(i, u, v) {
        const [x, y] = from(u, v);
        const from1 = source[i];
        // The live face, with its own copy of the picture, lies on top.
        // Tuck the sheet under the jaw, or a flap of it shows beside the beard.
        const open = from1 === FACE && depth[i] > 80 && abs(x) < 52 && y > 30 && y < 140;
        const ahead = from1 === HEAD ? min(1, max(0, (52 - y) / 20)) : 0;
        const under = min(1, max(0, (34 - y) / 30));
        const middle = min(1, max(0, ((id === 'nina' ? 44 : 56) - abs(x)) / 14));
        // Cover the temples and the sides of the jaw, which do not move.
        // Ava's curls stand well clear of them.
        const curls = id === 'ava' ? 9 * min(1, max(0, (abs(x) - 48) / 12)) : 0;
        const lift = 4 + (id === 'nina' ? 8 * under : 0) + (y > 125 ? curls : 0);
        const offset =
            from1 === FACE
                ? lift +
                  (-5 - 45 * under - lift) * max(middle, min(1, max(0, (depth[i] - 74) / 14)))
                : from1 === HEAD
                  ? lift
                  : 5;
        p.set(x, y, depth[i] + offset).applyMatrix4(toModel);
        // Past the corner of the jaw a bit of the neck would hang in the air.
        const bare = from1 === FACE && y < 36 && ![i, i - 1, i + 1].some(j => solid[j] >= 0);
        return { point: p, open, ahead, bare };
    }
    const slot = order.indexOf(id);
    const nearer = { value: 0 };
    const [sheet, wisps] = sew({
        model,
        id,
        coat,
        head,
        grid,
        solid,
        place,
        uniforms: {
            map: { value: map },
            matte: { value: matte },
            slot: { value: new Vector2(slot % 3, floor(slot / 3)) },
            share: sight,
            nearer,
        },
        picture: `
            uniform sampler2D map, matte;
            uniform vec2 slot;
            vec4 picture(vec2 place, float onHead) {
                vec2 inside = clamp(place,.002,.998);
                float a = texture2D(matte,(slot+inside)/vec2(3.,2.)).r;
                // Leave the edges of the picture to the figure behind it.
                a *= smoothstep(1.,.93,place.y)*smoothstep(0.,.03,place.y);
                a *= smoothstep(0.,.07,min(place.x,1.-place.x));
                ${
                    id === 'ava'
                        ? `// Her curls run out of the top of the picture. Round them off.
                vec2 pile = vec2((place.x-.525)/(.34+1.2*max(0.,place.y-.16)),max(0.,.2-place.y)/.215);
                float curl = .03*sin(place.x*95.)+.02*sin(place.x*41.+place.y*60.);
                a *= smoothstep(1.03,.93,length(pile)+curl*smoothstep(.24,.16,place.y));`
                        : ''
                }
                return vec4(texture2D(map,place).rgb,a);
            }`,
    });
    model.userData.anatomy.portrait = { sheets: [sheet, wisps], nearer };
    // The first of these to be drawn sets the view for the others.
    function watch(renderer, scene, camera) {
        if (sight.turned) return;
        sight.value.set(
            facing(head.matrixWorld, camera, 0.58, 0.76, 0.12),
            facing(coat.matrixWorld, camera, 0.58, 0.76, 1.4),
            facing(head.matrixWorld, camera, 0.7, 1.2, 0.12)
        );
    }
    for (const mesh of [face, locks, coat, sheet, wisps, locks.children[0]])
        mesh.onBeforeRender = watch;
}
