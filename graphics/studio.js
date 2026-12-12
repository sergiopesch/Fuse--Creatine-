import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { finishBlock } from './mineral.js';

// A deterministic cloud of airborne crystals. Scrubbing back assembles the same grains.
function crystals() {
    const count = 3200;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    let state = 7745;
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2;
        const d = Math.sqrt(random()) * 1.32;
        positions.set([Math.cos(a) * d, Math.sin(a) * d, random() * 2.55 - 1], i * 3);
        seeds.set([random(), random(), random()], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { travel: { value: 0 }, dissolution: { value: 0 }, resolution: { value: 1 } },
        vertexShader: `
            attribute vec3 seed;
            uniform float travel,dissolution,resolution;
            varying float alpha;
            varying vec3 tone;
            void main() {
                vec3 p=position;
                float t=travel+1.45*dissolution;
                float theta=(seed.x-.5)*t*4.;
                p.xy=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*p.xy;
                p.xy*=1.+.48*dissolution;
                p.y+=(seed.z-.45)*dissolution*1.6;
                float edge=1.-smoothstep(1.35,1.65,length(p.xy));
                float activeCloud=mix(step(.62,seed.y),1.,smoothstep(.05,.41,dissolution));
                alpha=edge*activeCloud*(.29+.68*seed.z)*(1.-smoothstep(.58,1.,dissolution));
                tone=mix(vec3(.89,.43,.11),vec3(1.,.97,.81),seed.z);
                gl_PointSize=max(1.,resolution*(.001+pow(seed.x,9.)*.008));
                gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
            }
        `,
        fragmentShader: `
            varying float alpha;
            varying vec3 tone;
            void main(){
                float d=length(gl_PointCoord-.5);
                gl_FragColor=vec4(tone,alpha*(1.-smoothstep(.18,.50,d)));
            }
        `,
    });
    return new THREE.Points(geometry, material);
}

export async function createStudio(mount, onFailure) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
    });
    if (!context) throw new Error('WebGL 2 unavailable');
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    const camera = new THREE.OrthographicCamera(-1.7, 1.7, 1.7, -1.7, 0.1, 20);
    camera.position.z = 6;
    const scene = new THREE.Scene();
    const file = await new GLTFLoader().loadAsync('/assets/models/fuse.glb').catch(error => {
        renderer.dispose();
        throw error;
    });
    const block = file.scene;
    const light = finishBlock(block);
    const dust = crystals();
    scene.add(block, dust);
    let lost = false;
    const lose = () => {
        lost = true;
        canvas.remove();
        renderer.dispose();
        onFailure();
    };
    renderer.debug.onShaderError = lose;
    canvas.addEventListener('webglcontextlost', lose, { once: true });
    mount.append(canvas);
    let lastTurn, lastSink;
    function resize(size) {
        const edge = Math.round(Math.min(2048, size * Math.min(2, window.devicePixelRatio)));
        if (!edge || canvas.width === edge) return;
        renderer.setSize(edge, edge, false);
        dust.material.uniforms.resolution.value = edge;
        lastTurn = null;
    }
    function paint(turn, sink, dissolve) {
        if (lost) return false;
        if (turn === lastTurn && sink === lastSink) return true;
        lastTurn = turn;
        lastSink = sink;
        const spin = Math.sin(turn * Math.PI);
        block.rotation.set(
            0.13 + 0.18 * turn + 0.58 * spin - 0.73 * sink,
            0.32 + turn * (Math.PI * 2 - 0.58) - 1.4 * sink,
            0.34 - 0.07 * turn - 0.54 * spin - 0.83 * sink,
            'ZXY'
        );
        light(turn, dissolve);
        dust.material.uniforms.travel.value = turn;
        dust.material.uniforms.dissolution.value = dissolve;
        renderer.render(scene, camera);
        return !lost;
    }
    return { resize, paint };
}
