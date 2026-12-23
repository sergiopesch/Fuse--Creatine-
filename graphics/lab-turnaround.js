// The rest of the person. Seven more pictures show each figure from the sides
// and the back, made from the reference portrait with the 3D figure as a guide
// (see graphics/blender/turnaround). Each is draped over the figure like the
// portrait itself. Whichever is nearest to the viewer shows, for the head and
// the coat apart, so a glance over the shoulder works too.
import { MathUtils, Matrix4, Vector3 } from 'three';
import { castOnto, covered, drape, emptyGrid, FACE, HEAD, sew } from './lab-sheet.js';

const { abs, atan2, cos, floor, max, min, PI, sin } = Math;
const { smoothstep } = MathUtils;
const VIEWS = 8;
const STEP = PI / 4;
// Each picture covers 420 mm around an axis 20 mm in front of the ears, from
// 130 mm below the origin of the head. Cells are laid out in four columns.
const WIDTH = 420,
    TOP = 290,
    AXIS = 20;
// Keep a view until the next one is clearly closer, then change over.
const STICK = 0.09,
    FADE = 0.13;

// The part of the face that moves. Seen at 45 degrees it reaches round the far
// cheek, so its own outline is the one that shows.
const inside = (x, y, z, side) =>
    x * side < -10
        ? x * side > -90 && y > 12 && y < 172 && z > 30
        : abs(x) < 52 && y > 30 && y < 140 && z > 70;

function* fit(model, id, view, map) {
    const { face, locks, coat, head, toModel, toHead, onHead } = model.userData.anatomy;
    const c = cos(view * STEP),
        s = sin(view * STEP);
    const side = view === 1 ? 1 : view === VIEWS - 1 ? -1 : 0;
    const grid = emptyGrid();
    const { depth, source } = grid;
    const project = p => {
        const x = p.x * c - (p.z - AXIS) * s,
            z = p.x * s + (p.z - AXIS) * c;
        return p.set(x / WIDTH + 0.5, (TOP - p.y) / WIDTH, z);
    };
    const { position } = face.geometry.attributes;
    const p = new Vector3();
    const front = i => {
        p.fromBufferAttribute(position, i).applyMatrix4(onHead[0]);
        return inside(p.x, p.y, p.z, side) ? FACE : HEAD;
    };
    castOnto(grid, face, onHead[0], project, front);
    yield;
    const { cover } = locks.geometry.attributes;
    castOnto(
        grid,
        locks,
        onHead[1],
        project,
        () => HEAD,
        i => cover.getX(i) > 0.4
    );
    yield;
    castOnto(grid, coat, toHead, project, i => i);
    yield;
    const solid = drape(grid);
    yield;
    const near = i => [i, i - 1, i + 1].some(j => solid[j] >= 0);
    const share = { value: new Vector3() };
    const nearer = { value: 0 };
    const sheets = sew({
        model,
        id,
        name: '_' + view * 45,
        coat,
        head,
        grid,
        solid,
        ragged: true,
        order: view ? 0.5 : -2,
        uniforms: { map, share, nearer, cell: { value: view } },
        place(i, u, v) {
            const x = (u - 0.5) * WIDTH,
                y = TOP - v * WIDTH,
                z = depth[i] + (source[i] >= HEAD ? 3 : 5);
            p.set(x * c + z * s, y, AXIS - x * s + z * c);
            const open = side && source[i] === FACE;
            const ahead = source[i] === HEAD ? min(1, max(0, (52 - y) / 20)) : 0;
            // Below the chin a stray corner of the collar would float in the air.
            const bare = source[i] >= HEAD && y < 12 && !near(i);
            return { point: p.applyMatrix4(toModel), open, ahead, bare };
        },
        picture: `
            uniform sampler2D map;
            uniform float cell;
            vec4 picture(vec2 place, float onHead) {
                vec2 q = clamp(place,.003,.997);
                vec4 c = texture2D(map,(q+vec2(mod(cell,4.),floor(cell/4.)))/vec2(4.,2.));
                // The portrait is cropped above the forehead. Add the crown.
                if (cell<.5) c.a *= onHead*smoothstep(.29,.24,place.y);
                // Hand over to the woven coat above the name on the back.
                float rear = step(2.5,cell)*step(cell,5.5);
                c.a *= smoothstep(mix(.98,.875,rear),mix(.86,.80,rear),place.y);
                c.a *= smoothstep(0.,.03,min(place.x,1.-place.x));
                return c;
            }`,
    });
    return { sheets, share, nearer };
}

const eye = new Vector3(),
    inverse = new Matrix4();
function bearing(matrixWorld, camera) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    eye.applyMatrix4(inverse.copy(matrixWorld).invert());
    return atan2(eye.x, eye.z);
}

// Where a direction lies between the pictures. The portrait is the likeness and
// the live face turns with it, so it holds a little longer.
// Loose hair beside the cheek only fits the portrait from close to the front.
const hold = id => (id === 'nina' || id === 'ava' ? 28 : 31) / 45;
function station(angle, front) {
    const at = abs(angle / STEP);
    const moved =
        at < front ? (0.5 * at) / front : at < 1.5 ? 0.5 + (at - front) / (1.5 - front) : at;
    return angle < 0 ? -moved : moved;
}

// Choose a view and move to the next one over a few frames.
export function selector(front = hold()) {
    let view,
        previous,
        last = 0,
        since = 1;
    return (angle, dt) => {
        // A cut to another camera is not a turn.
        const cut = cos(angle - last) < 0.7;
        last = angle;
        const at = station(angle, front);
        const nearest = (Math.round(at) + VIEWS) % VIEWS;
        const away = abs(((at - view + 1.5 * VIEWS) % VIEWS) - VIEWS / 2);
        if (view === undefined || !dt || cut) {
            view = previous = nearest;
            since = 1;
        } else if (nearest !== view && since >= 1 && away > 0.5 + STICK) {
            previous = view;
            view = nearest;
            since = 0;
        }
        since = min(1, since + dt / FADE);
        // The new picture closes over the old one before that one leaves, or
        // the room would shine through both.
        const amount = k =>
            k === view
                ? view === previous
                    ? 1
                    : smoothstep(since, 0, 0.6)
                : k === previous
                  ? 1 - smoothstep(since, 0.6, 1)
                  : 0;
        // Which picture is on its way in, and whether it is solid yet.
        amount.arriving = since < 1 && view !== previous ? view : -1;
        amount.solid = since >= 0.6;
        return amount;
    };
}

// Both pictures hide what is behind them, so while they change the solid one has
// to be drawn first, or the room shows through the other. The arriving picture
// lies in front throughout. Returns by how much.
function stack(k, sheets, { arriving, solid }) {
    const lead = k === arriving;
    for (const sheet of sheets) {
        sheet.userData.order ??= sheet.renderOrder;
        const late = arriving >= 0 && lead !== solid;
        sheet.renderOrder = late ? floor(sheet.userData.order) + 0.8 : sheet.userData.order;
    }
    return lead ? 0.05 : 0;
}

// Resolve to a function that points the pictures of everyone at the camera.
export function* turnaroundSteps(models, pictures) {
    const people = [];
    for (const model of models) {
        const id = model.name;
        const map = pictures[id];
        if (!map || !model.userData.anatomy) continue;
        const views = [];
        for (let view = 0; view < VIEWS; view++) {
            views.push(yield* fit(model, id, view, { value: map }));
            for (const sheet of views[view].sheets) sheet.visible = false;
            yield;
        }
        people.push({ model, views, head: selector(hold(id)), chest: selector(hold(id)), map });
    }
    // The first turn swaps the modelled hair and neck for the pictures.
    function reveal() {
        for (const { model, map } of people) {
            const { sight, face, locks } = model.userData.anatomy;
            sight.turned = true;
            face.material.around.map.value = map;
            locks.visible = false;
        }
        covered.value = 1;
    }
    let last;
    return (camera, time) => {
        if (last === undefined) reveal();
        const dt = last === undefined || time === undefined ? 0 : max(0, time - last);
        last = time ?? 0;
        for (const { model, views, head, chest } of people) {
            const { sight, face: skin, coat, head: skull, portrait } = model.userData.anatomy;
            // Read this frame's pose. The renderer updates the joints later.
            skull.updateWorldMatrix(true, false);
            coat.updateWorldMatrix(true, false);
            const face = bearing(skull.matrixWorld, camera),
                body = bearing(coat.matrixWorld, camera);
            const onHead = head(face, dt),
                // Change both at once unless the head is clearly turned.
                onChest = chest(cos(face - body) > 0.97 ? face : body, dt);
            for (const [k, { sheets, share, nearer }] of views.entries()) {
                share.value.set(onHead(k), onChest(k), 0);
                const lead = stack(k, sheets, onHead.arriving < 0 ? onChest : onHead);
                // The portrait lies on top from the front.
                nearer.value = lead - (k ? 0 : 0.06);
                for (const sheet of sheets) sheet.visible = max(share.value.x, share.value.y) > 0;
            }
            portrait.nearer.value = stack(0, portrait.sheets, onHead);
            const left = onHead(1),
                right = onHead(VIEWS - 1);
            const front = onHead(0);
            sight.value.set(front, onChest(0), max(front, left, right));
            const side = left > right ? 1 : -1;
            const { turned, cloak } = skin.material.around;
            turned.value.set(max(left, right), side, side > 0 ? 1 : VIEWS - 1);
            cloak.value = front >= 0.5 ? 0 : max(left, right) > 0 ? 1 : 2;
            // Ava's portrait already shows her studs. Do not draw a second pair.
            const worn = front > 0.5 && model.name !== 'ava';
            for (const part of model.userData.anatomy.extras) part.visible = worn;
        }
    };
}
