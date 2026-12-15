import * as THREE from 'three';
import { loadBlock } from './models.js';
import { finishBlock, wettingFront } from './mineral.js';

// Seed grains throughout the rounded tablet. Each grain stays in tablet space
// until the liquid front in mineral.js reaches it, then follows a curling wake.
// This keeps the breakup reversible even when the visitor jumps chapters.
function crystals(compact) {
    const count = compact ? 7600 : 15400;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    // Upload by release order once. At any point on the scroll path a single
    // contiguous draw range includes the airborne dust and all released grains.
    const bins = new Uint8Array(count);
    const ends = new Uint16Array(64);
    let state = 7745;
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < count; i++) {
        const x = random() * 2 - 1,
            y = random() * 2 - 1,
            z = (random() - 0.5) * 0.89;
        const dx = Math.max(0, Math.abs(x) - 0.705),
            dy = Math.max(0, Math.abs(y) - 0.705),
            dz = Math.max(0, Math.abs(z) - 0.155);
        if (dx * dx + dy * dy + dz * dz > 0.295 * 0.295) {
            i--;
            continue;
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
    }
    let start = 0;
    for (let i = 0; i < ends.length; i++) {
        const length = ends[i];
        ends[i] = start;
        start += length;
    }
    const order = new Uint16Array(count);
    for (let i = 0; i < count; i++) order[ends[bins[i]]++] = i;
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(new THREE.BufferAttribute(order, 1));
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
    // The generated points always stay inside the square stage. Avoid
    // scanning the entire buffer for an initial frustum test.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
            clock: { value: 0 },
            spin: { value: new THREE.Matrix3() },
            travel: { value: 0 },
            dissolution: { value: 0 },
            resolution: { value: 1 },
        },
        vertexShader: `
            attribute vec3 seed;
            uniform mat3 spin;
            uniform float travel,dissolution,resolution,clock;
            varying float alpha, defocus;
            varying vec3 tone;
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
                gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
                vec2 clip=abs(gl_Position.xy/gl_Position.w);
                alpha*=1.-smoothstep(.78,.985,max(clip.x,clip.y));
                alpha*=1.-smoothstep(.82,1.,dissolution);
                defocus=smoothstep(.66,1.45,abs(p.z-.24));
                gl_PointSize=max(1.,resolution*(.0018+.012*weight*weight+.009*defocus));
                if(alpha<.003) gl_Position=vec4(3.,3.,3.,1.);
            }
        `,
        fragmentShader: `
            varying float alpha, defocus;
            varying vec3 tone;
            void main(){
                vec2 uv=gl_PointCoord*2.-1.;
                float d=length(uv);
                float edge=(1.-smoothstep(.44-.36*defocus,1.,d))*(1.-.78*defocus);
                gl_FragColor=vec4(tone*(.89-.33*uv.y-.10*uv.x),alpha*edge);
            }
        `,
    });
    return {
        points: new THREE.Points(geometry, material),
        select(dissolve) {
            const bin = Math.min(ends.length - 1, Math.floor(dissolve * ends.length));
            // The loose grains have vanished once the wet frontier takes
            // over. Beyond that we can also retire the oldest wake: t >= .78
            // is transparent even with all three waves at their latest.
            const expired = Math.floor((dissolve - (0.78 + 0.212 + 0.015) / 1.56) * ends.length);
            const start = dissolve < 0.44 ? 0 : ends[Math.max(0, expired - 1)];
            geometry.setDrawRange(start, ends[bin] - start);
        },
    };
}

// The small glossy beads live in world space so they can pass both in front of
// and behind the block. Shade each sphere analytically in the point sprite.
function droplets() {
    const points = new Float32Array(126 * 3);
    for (let i = 0; i < points.length; i++)
        points[i] = ((i + 5) * 0.75487766624669 + Math.sin(i * 7.8) * 0.38 + 1) % 1;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
            clock: { value: 0 },
            travel: { value: 0 },
            sink: { value: 0 },
            resolution: { value: 1 },
        },
        vertexShader: `
            uniform float travel,sink,resolution,clock;
            varying float opacity, focus;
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
                gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
                vec2 clip=abs(gl_Position.xy/gl_Position.w);
                opacity*=1.-smoothstep(.8,.95,max(clip.x,clip.y));
                focus=1.-smoothstep(.62,1.6,abs(p.z-.15));
                float size=fract(.7*depth+2.4*position.x+13.*position.z);
                gl_PointSize=max(2.,resolution*(.005+.049*pow(depth,5.))*(.4+.71*size));
            }
        `,
        fragmentShader: `
            varying float opacity, focus;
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
                gl_FragColor=vec4(coffee,opacity*(.29+.46*focus+.25*edge)*rim);
            }
        `,
    });
    return new THREE.Points(geom, material);
}

export async function createStudio(mount, onFailure) {
    const canvas = document.createElement('canvas');
    // Sample the product once per drawing-buffer pixel. A modest oversample
    // on 1× displays avoids a multisample resolve on every transparent frame.
    const context = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        powerPreference: 'low-power',
    });
    if (!context) throw new Error('WebGL 2 unavailable');
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const hardware =
        !info ||
        !/swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
    const compact = !hardware || navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 4;
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true });
    // Preserve the width of the stage at the tablet's centre. A macro lens
    // now separates the near and far edges as the block turns towards us.
    const distance = 7.4;
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(1.7 / distance));
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 20);
    camera.position.z = distance;
    const scene = new THREE.Scene();
    const file = await loadBlock().catch(error => {
        renderer.dispose();
        throw error;
    });
    const block = file.scene;
    const light = finishBlock(block, compact);
    const { points: dust, select } = crystals(compact);
    const beads = droplets();
    scene.add(block, dust, beads);
    let lost = false;
    const lose = () => {
        lost = true;
        canvas.remove();
        renderer.dispose();
        onFailure();
    };
    renderer.debug.onShaderError = lose;
    canvas.addEventListener('webglcontextlost', lose, { once: true });
    if (renderer.extensions.has('KHR_parallel_shader_compile')) {
        await renderer.compileAsync(scene, camera);
    }
    if (lost) throw new Error('Product context lost during initialisation');
    mount.append(canvas);
    let lastTurn, lastSink, lastX, lastY, lastTime, lastVelocity, lastDissolve;
    let edge = 0;
    function resize(size, constrained = false) {
        // A single buffer covers both shots. No layout read or reallocation
        // while crossing the hero in either direction, including on phones
        // where the browser toolbar can make the viewport change with scroll.
        const ratio = Math.min(2, Math.max(1.25, window.devicePixelRatio));
        // The controller can drop the pixel budget after sustained misses
        // without changing programs or recompiling the mineral shader.
        const cap = !hardware ? 480 : constrained ? 640 : compact ? 896 : 2048;
        const next = Math.min(cap, Math.ceil((size * ratio) / 32) * 32);
        if (!next || (edge <= cap && Math.abs(edge - next) < edge * 0.1)) return;
        edge = next;
        lastTurn = null;
        renderer.setSize(edge, edge, false);
        dust.material.uniforms.resolution.value = edge;
        beads.material.uniforms.resolution.value = edge;
    }
    function paint(turn, sink, dissolve, aimX, aimY, time, velocity) {
        if (lost) return false;
        if (dissolve === 1 && sink === 1) {
            if (lastDissolve !== 1 || lastSink !== 1) renderer.clear();
            lastDissolve = lastSink = 1;
            return true;
        }
        if (
            lastDissolve === dissolve &&
            time === lastTime &&
            Math.abs(velocity - lastVelocity) < 2 / canvas.width &&
            turn === lastTurn &&
            sink === lastSink &&
            lastX === aimX &&
            lastY === aimY
        )
            return true;
        lastDissolve = dissolve;
        lastTime = time;
        lastVelocity = velocity;
        beads.material.uniforms.clock.value = time;
        dust.material.uniforms.clock.value = time;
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
        const inertia = velocity * (0.34 + 0.66 * (spin + plunge));
        block.rotation.set(
            -0.3 +
                0.59 * turn +
                0.49 * spin -
                0.64 * sink +
                0.17 * plunge +
                lean * (aimY * 0.23 + inertia * 0.09) +
                0.065 * Math.sin(time * 1.18),
            -0.39 +
                0.78 * turn -
                0.29 * bank -
                1.27 * sink +
                0.21 * plunge +
                lean * (aimX * 0.32 - inertia * 0.14) +
                0.108 * Math.sin(time * 0.86),
            0.27 - 0.49 * turn + 0.14 * bank + 1.08 * sink + 0.05 * Math.sin(time * 0.94),
            'ZXY'
        );
        light(turn, dissolve);
        // Once the dissolution front exceeds the upper corner, every tablet
        // fragment would be discarded. The last crystals still travel on.
        block.visible = dissolve < 0.985;
        dust.visible = turn > 0.02 && dissolve < 1;
        if (dust.visible) select(dissolve);
        beads.visible = turn < 0.42 || (sink > 0.23 && sink < 1);
        beads.material.uniforms.travel.value = turn;
        beads.material.uniforms.sink.value = sink;
        dust.material.uniforms.spin.value.setFromMatrix4(block.matrix);
        dust.material.uniforms.travel.value = turn;
        dust.material.uniforms.dissolution.value = dissolve;
        renderer.render(scene, camera);
        return !lost;
    }
    return { resize, paint, hardware, compact };
}
