import { loadStudioModel } from './studio-model.js';
import { compile, geometry, rotate } from './studio-gl.js';
import {
    lightBlock,
    startupBatches,
    uploadRelief,
    tabletVertex,
    tabletFragment,
    wettingFront,
} from './mineral.js';

// Seed grains throughout the rounded tablet. Each grain stays in tablet space
// until the liquid front in mineral.js reaches it, then follows a curling wake.
// This keeps the breakup reversible even when the visitor jumps chapters.
async function crystals(gl, compact, batches) {
    const count = compact ? 7600 : 15400;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    // Upload by release order once. At any point on the scroll path a single
    // contiguous draw range includes the airborne dust and all released grains.
    const bins = new Uint8Array(count);
    const ends = new Uint16Array(64);
    let state = 7745;
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    await batches(count, 256, i => {
        let x, y, z;
        for (;;) {
            x = random() * 2 - 1;
            y = random() * 2 - 1;
            z = (random() - 0.5) * 0.89;
            const dx = Math.max(0, Math.abs(x) - 0.705),
                dy = Math.max(0, Math.abs(y) - 0.705),
                dz = Math.max(0, Math.abs(z) - 0.155);
            if (dx * dx + dy * dy + dz * dz <= 0.295 * 0.295) break;
        }
        const j = i * 3;
        positions[j] = x;
        positions[j + 1] = y;
        positions[j + 2] = z;
        seeds[j] = random();
        seeds[j + 1] = random();
        seeds[j + 2] = random();
        // First possible opacity, allowing .106 for all three waves of
        // contactAge() and .015 for the leading edge of the grain.
        const release = (1.05 - 0.106 - 0.015 + 0.32 * y + 0.06 * x - 0.28 * seeds[j + 2]) / 1.56;
        bins[i] = seeds[j] < 0.068 ? 0 : Math.floor(release * ends.length);
        ends[bins[i]]++;
    });
    let start = 0;
    for (let i = 0; i < ends.length; i++) {
        const length = ends[i];
        ends[i] = start;
        start += length;
    }
    const order = new Uint16Array(count);
    for (let i = 0; i < count; i++) order[ends[bins[i]]++] = i;
    const vao = geometry(gl, positions, seeds, order);
    return dissolve => {
        const bin = Math.min(ends.length - 1, Math.floor(dissolve * ends.length));
        // The loose grains have vanished once the wet frontier takes
        // over. Beyond that we can also retire the oldest wake: t >= .78
        // is transparent even with all three waves at their latest.
        const expired = Math.floor((dissolve - (0.78 + 0.212 + 0.015) / 1.56) * ends.length);
        const start = dissolve < 0.44 ? 0 : ends[Math.max(0, expired - 1)];
        gl.bindVertexArray(vao);
        gl.drawElements(gl.POINTS, ends[bin] - start, gl.UNSIGNED_SHORT, start * 2);
    };
}

const dustVertex = `
    layout(location = 1) in vec3 seed;
    uniform mat3 spin;
    uniform float travel,dissolution,resolution,clock;
    out float alpha, defocus;
    out vec3 tone;
    ${wettingFront}
    void main() {
        vec3 p=spin*position;
        float weight=seed.y*seed.y;
        weight*=weight;
        if(seed.x<.068){
            // Loose powder travels on the draught around the bevels.
            // An asymmetric plume catches the backlight during the turn.
            float f=travel*(1.5+1.8*seed.y)+seed.z*6.28318+clock*(.07+.2*weight);
            float drift=sin(f*3.+4.*seed.y);
            p.xy=vec2(cos(f),sin(f))*(1.03+.51*seed.y+.16*drift);
            p.z=(seed.x-.034)*38.+.18*drift;
            alpha=(.37+.6*seed.z)*smoothstep(.02,.41,travel)*(1.-smoothstep(.19,.44,dissolution));
            tone=mix(vec3(1.,.8,.48),vec3(1.,.99,.95),seed.z);
        }else{
            float age=contactAge(position,dissolution)+.28*seed.z;
            float t=max(0.,age);
            float a=seed.x*6.28318+.42*sin(clock*1.6+seed.y*5.)*t;
            float push=sqrt(t)*(.22+.92*seed.z);
            p+=vec3(cos(a),.67*sin(a),seed.z-.38)*push;
            // Two eddies carry the fines upwards while heavier pieces
            // trail the falling block. Scrubbing rewinds the same wake.
            float swirl=.4*sin(4.*p.y+3.*t)+.76*sin(2.*p.x-4.*t);
            p.x+=t*(.69+swirl);
            p.y+=t*(1.05-1.87*weight+cos(3.4*p.x+6.*t)*.6);
            p.z+=t*(seed.y-.25);
            alpha=smoothstep(-.015,.038,age)*(1.-smoothstep(.32,.78,t));
            tone=mix(vec3(1.,.57,.22),vec3(1.,.992,.952),seed.z);
            tone*=mix(vec3(1.),vec3(.91,.47,.16),smoothstep(.06,.6,t));
        }
        gl_Position=project(p);
        vec2 clip=abs(gl_Position.xy/gl_Position.w);
        alpha*=1.-smoothstep(.78,.985,max(clip.x,clip.y));
        alpha*=1.-smoothstep(.82,1.,dissolution);
        defocus=smoothstep(.66,1.45,abs(p.z-.24));
        gl_PointSize=max(1.,resolution*(.0018+.012*weight*weight+.009*defocus));
        if(alpha<.003) gl_Position=vec4(3.,3.,3.,1.);
    }
`;
const dustFragment = `
    in float alpha, defocus;
    in vec3 tone;
    void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        float d=length(uv);
        float edge=(1.-smoothstep(.44-.36*defocus,1.,d))*(1.-.78*defocus);
        pixel=vec4(tone*(.89-.33*uv.y-.10*uv.x),alpha*edge);
    }
`;

// The small glossy beads live in world space so they can pass both in front of
// and behind the block. Shade each sphere analytically in the point sprite.
function droplets(gl) {
    const points = new Float32Array(126 * 3);
    for (let i = 0; i < points.length; i++)
        points[i] = ((i + 5) * 0.75487766624669 + Math.sin(i * 7.8) * 0.38 + 1) % 1;
    const vao = geometry(gl, points);
    return () => {
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.POINTS, 0, points.length / 3);
    };
}

const beadVertex = `
    uniform float travel,sink,resolution,clock;
    out float opacity, focus;
    void main() {
        float depth=position.y;
        float a=position.x*6.28318;
        vec3 p;
        if(travel<.42){
            float angle=a+travel*(depth-.48)*5.+clock*(.06+depth*.21);
            float r=1.11+.48*position.z;
            p=vec3(cos(angle)*r,sin(angle)*r,(depth-.5)*3.);
            p.y-=2.2*travel;
            p.x+=.15*depth*sin(6.*travel);
            opacity=1.-smoothstep(.07,.42,travel);
        }else{
            // Air dragged under by the leading corner separates and
            // climbs past the edges. Large bubbles accelerate first.
            float age=clamp((sink-.23-.31*position.z)*1.7,0.,1.);
            float rise=age*(.59+age*(1.77+depth));
            float side=sin(a);
            float start=fract(17.3*position.x+.7*position.z);
            p=vec3(sign(side)*(.65+.51*abs(side)+.35*age),
                   -1.22+.67*start+.26*depth+rise,(depth-.5)*2.54);
            p.x+=.15*age*sin(clock*1.3+9.*age+a*1.8);
            opacity=smoothstep(.0,.16,age)*(1.-smoothstep(.72,1.,sink));
        }
        gl_Position=project(p);
        vec2 clip=abs(gl_Position.xy/gl_Position.w);
        opacity*=1.-smoothstep(.8,.95,max(clip.x,clip.y));
        if(opacity<.003) gl_Position=vec4(3.,3.,3.,1.);
        focus=1.-smoothstep(.62,1.6,abs(p.z-.15));
        float size=fract(.7*depth+2.4*position.x+13.*position.z);
        gl_PointSize=max(2.,resolution*(.005+.049*pow(depth,5.))*(.4+.71*size));
    }
`;
const beadFragment = `
    in float opacity, focus;
    void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float r=length(p);
        if(r>=1.)discard;
        vec3 n=vec3(p,sqrt(1.-r*r));
        vec3 sun=normalize(vec3(.45,-.62,.6));
        float edge=pow(r,4.);
        float glint=pow(max(0.,dot(n,sun)),17.)+pow(max(0.,dot(n,vec3(-.84,.21,.5))),44.);
        float caustic=smoothstep(.42,.91,dot(n,vec3(-.4,.87,.2)));
        vec3 coffee=vec3(.15,.023,.003)+vec3(.95,.375,.057)*(caustic+.65*edge);
        coffee+=vec3(2.,1.78,1.5)*glint*(.55+.45*focus);
        float rim=1.-smoothstep(.15+.66*focus,1.,r);
        pixel=vec4(coffee,opacity*(.29+.46*focus+.25*edge)*rim);
    }
`;

export async function createStudio(mount, onFailure, retry) {
    const canvas = document.createElement('canvas');
    // Sample the product once per drawing-buffer pixel. A modest oversample
    // on 1× displays avoids a multisample resolve on every transparent frame.
    const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        powerPreference: 'low-power',
    });
    if (!gl) throw new Error('WebGL 2 unavailable');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const hardware =
        !info ||
        !/swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    const compact = !hardware || navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 4;
    const [parts, body, dust, beads] = await Promise.all([
        loadStudioModel(),
        compile(gl, tabletVertex, (compact ? '#define COMPACT\n' : '') + tabletFragment, [
            'turn',
            'origin',
            'material',
            'lamp',
            'edge',
            'gold',
            'fill',
            'specular',
            'dissolution',
        ]),
        compile(gl, dustVertex, dustFragment, [
            'clock',
            'travel',
            'resolution',
            'spin',
            'dissolution',
        ]),
        compile(gl, beadVertex, beadFragment, ['clock', 'travel', 'resolution', 'sink']),
    ]);
    if (gl.isContextLost()) throw new Error('Product context lost during initialisation');
    const block = parts.map(({ name, positions, normals, indices, origin }) => ({
        vao: geometry(gl, positions, normals, indices),
        type: indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
        count: indices.length,
        material: name === 'Recess' ? 1 : name === 'Vermilion' ? 2 : 0,
        origin,
    }));
    const batches = startupBatches(gl);
    await uploadRelief(gl, compact ? 256 : 512, batches);
    const drawGrains = await crystals(gl, compact, batches);
    const drawBeads = droplets(gl);
    const rotation = new Float32Array(9);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const viewport = document.createElement('div');
    viewport.className = 'product-viewport';
    viewport.append(canvas);
    let lost = false,
        fence;
    canvas.addEventListener(
        'webglcontextlost',
        () => {
            lost = true;
            viewport.remove();
            onFailure();
        },
        { once: true }
    );
    mount.append(viewport);
    let lastTurn, lastSink, lastX, lastY, lastTime, lastVelocity, lastDissolve, lastLight;
    let edge = 0,
        region = 0,
        motionEdge = 0,
        preview = 0,
        lastMotion = -Infinity;
    function resize(size) {
        // A single buffer covers both shots. No layout read or reallocation
        // while crossing the hero in either direction, including on phones
        // where the browser toolbar can make the viewport change with scroll.
        // A 390 px close-up only needs a 544 px movement pass. Keep the
        // full backing store for inspection after the gesture ends.
        motionEdge = Math.min(736, Math.ceil((size * 1.375) / 32) * 32);
        const ratio = Math.min(2, Math.max(1.25, window.devicePixelRatio));
        const cap = !hardware ? 480 : compact ? 896 : 2048;
        const next = Math.min(cap, Math.ceil((size * ratio) / 32) * 32);
        if (!next || Math.abs(edge - next) < edge * 0.1) return;
        edge = next;
        region = preview = 0;
        lastTurn = null;
        canvas.width = canvas.height = edge;
    }

    // Render a smaller square into the same backing store while moving.
    // The compositor magnifies only that region. Neither crossing a chapter
    // nor reversing direction reallocates the colour and depth attachments.
    function setRegion(size) {
        region = size;
        const y = edge - size;
        if (y) {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(0, y, size, size);
        } else gl.disable(gl.SCISSOR_TEST);
        gl.viewport(0, y, size, size);
        canvas.style.transform = y ? 'scale(' + edge / size + ')' : '';
        for (const pass of [dust, beads]) {
            gl.useProgram(pass.program);
            gl.uniform1f(pass.u.resolution, size);
        }
    }
    function particles(pass, time, turn) {
        gl.useProgram(pass.program);
        gl.uniform1f(pass.u.clock, time);
        gl.uniform1f(pass.u.travel, turn);
    }
    function paint(turn, sink, dissolve, aimX, aimY, time, velocity, moving, busy, eased) {
        if (lost) return false;
        if (dissolve === 1 && sink === 1) {
            if (lastDissolve !== 1 || lastSink !== 1) gl.clear(gl.COLOR_BUFFER_BIT);
            lastDissolve = lastSink = 1;
            return true;
        }
        // Slow wheel steps should keep the same pixel grid and mip levels
        // as the resting image. Latch a smaller viewport only once motion
        // is appreciable, or the compositor reports a missed deadline.
        // Phones stay sharp until a frame is late, so nothing pops on release.
        if (!moving) {
            preview = 0;
            lastMotion = -Infinity;
        } else if (busy) {
            preview = Math.min(preview || edge, hardware ? 384 : 352);
        } else if (!preview && lastTurn != null && !(eased && hardware)) {
            const delta = Math.max(
                Math.abs(turn - lastTurn),
                Math.abs(sink - lastSink),
                Math.abs(dissolve - lastDissolve)
            );
            const now = performance.now();
            const continuous = now - lastMotion < 84;
            if (delta) lastMotion = now;
            if (delta > (continuous ? 0.006 : 0.035) || Math.abs(velocity) > 0.32) {
                preview = Math.min(edge, hardware ? motionEdge : 352);
            }
        }
        // Bridge large jumps back to the inspection size. The geometric
        // mean limits the change of detail on high-density displays.
        let size = preview || edge;
        if (!preview && region && edge > region * 1.6) {
            size = Math.min(edge, Math.ceil(Math.sqrt(region * edge) / 32) * 32);
        }
        // Accumulate subpixel changes against the last submitted pose.
        // Flat ends of the easing curves need no repeat full-body draw.
        if (size === region && lastTurn != null && time === lastTime) {
            const drift =
                3.4 * Math.abs(turn - lastTurn) +
                2.5 * Math.abs(sink - lastSink) +
                5 * Math.abs(dissolve - lastDissolve) +
                0.12 * Math.abs(velocity - lastVelocity) +
                0.32 * Math.abs(aimX - lastX) +
                0.23 * Math.abs(aimY - lastY);
            if (drift * size < 0.5) return true;
        }
        // Preserve the last completed pose while the GPU is busy. The
        // outer transform still follows this frame's exact scroll position.
        if (fence) {
            if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
                retry();
                return false;
            }
            gl.deleteSync(fence);
        }
        if (region !== size) setRegion(size);
        lastDissolve = dissolve;
        lastTime = time;
        lastVelocity = velocity;
        lastX = aimX;
        lastY = aimY;
        lastTurn = turn;
        lastSink = sink;
        const spin = Math.sin(turn * Math.PI);
        const bank = Math.sin(turn * Math.PI * 2);
        const plunge = Math.sin(sink * Math.PI);
        // Limit pointer and wheel tilt at the bank's apex so the engraved
        // face stays readable even with the cursor at a screen corner.
        const lean = (1 - 0.5 * spin) * (1 - 0.7 * dissolve);
        // Keep the lettering steady on small wheel reversals, with a
        // stronger bank on fast swipes.
        const inertia = velocity * Math.abs(velocity) * (0.11 + 0.21 * (spin + plunge));
        // Let the opening float settle into a repeatable inspection angle
        // before the bank. The loose powder retains its independent clock.
        const lift = Math.max(0, 1 - turn / 0.3);
        const sway = lift * lift * (3 - 2 * lift);
        rotate(
            rotation,
            -0.3 +
                0.59 * turn +
                0.49 * spin -
                0.5 * sink +
                0.17 * plunge +
                lean * (aimY * 0.23 + inertia * 0.09) +
                sway * 0.016 * Math.sin(time * 1.18),
            -0.39 +
                0.78 * turn -
                0.29 * bank -
                0.72 * sink -
                0.34 * dissolve +
                0.21 * plunge +
                lean * (aimX * 0.32 - inertia * 0.14) +
                sway * 0.027 * Math.sin(time * 0.86),
            0.27 -
                0.49 * turn +
                0.14 * bank +
                0.42 * sink +
                0.16 * dissolve +
                sway * 0.012 * Math.sin(time * 0.94)
        );
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        // Draw the opaque surfaces first. The last grains outlive the body.
        if (dissolve < 0.985) {
            gl.useProgram(body.program);
            const u = body.u;
            gl.uniformMatrix3fv(u.turn, false, rotation);
            gl.uniform1f(u.dissolution, dissolve);
            // Dissolving, pointer tilt and dust motion leave the lamps fixed.
            if (lastLight !== turn) {
                lightBlock(gl, u, turn);
                lastLight = turn;
            }
            for (const part of block) {
                gl.bindVertexArray(part.vao);
                gl.uniform1i(u.material, part.material);
                gl.uniform3fv(u.origin, part.origin);
                gl.drawElements(gl.TRIANGLES, part.count, part.type, 0);
            }
        }
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        if (turn > 0.02 && dissolve < 1) {
            particles(dust, time, turn);
            gl.uniformMatrix3fv(dust.u.spin, false, rotation);
            gl.uniform1f(dust.u.dissolution, dissolve);
            drawGrains(dissolve);
        }
        // Bubbles rise from the plunge until the last grains have gone.
        const fizz = 0.62 * sink + 0.38 * dissolve;
        if (turn < 0.42 || (fizz > 0.23 && fizz < 1)) {
            particles(beads, time, turn);
            gl.uniform1f(beads.u.sink, fizz);
            drawBeads();
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!preview && size < edge) retry();
        return !lost;
    }
    return { resize, paint, hardware, compact };
}
