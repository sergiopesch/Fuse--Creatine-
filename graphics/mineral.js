import * as THREE from 'three';

// Tileable pressed-powder microrelief. Bake once locally, then use GPU mipmaps
// so a distant block reads as matte ivory, without sparkling as it rotates.
function grainTexture(side) {
    const height = new Float32Array(side * side);
    const pixels = new Uint8Array(side * side * 4);
    // Keep the two hot texel loops in integer arithmetic until the sample
    // is needed. They consume the same deterministic sequence as the pits.
    const next = state => (Math.imul(state, 1664525) + 1013904223) | 0;
    const unit = state => (state >>> 0) / 4294967296;
    let seed = 138;
    const mask = side - 1;
    const at = (x, y) => (y & mask) * side + (x & mask);

    for (let i = 0; i < height.length; i++) {
        const a = next(seed);
        seed = next(a);
        height[i] = (unit(a) + unit(seed) - 1) * 0.26;
    }
    // The raised lip around a compression pit catches grazing light.
    const pits = (2500 * side * side) / (512 * 512);
    for (let i = 0; i < pits; i++) {
        const a = next(seed),
            b = next(a),
            c = next(b);
        seed = next(c);
        const cx = unit(a) * side;
        const cy = unit(b) * side;
        const r2 = unit(c) ** 2;
        const radius = 0.65 + 4.4 * r2 * r2;
        const depth = radius * (0.25 + 0.24 * unit(seed));
        for (let y = Math.floor(cy - radius); y <= cy + radius; y++) {
            for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
                const d = ((x - cx) ** 2 + (y - cy) ** 2) / radius ** 2;
                if (d < 1) height[at(x, y)] += depth * (1 - d) ** 2 * (3.85 * d - 1);
            }
        }
    }
    const byte = x => Math.min(255, Math.max(0, x));
    for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
            const i = at(x, y);
            pixels[4 * i] = byte(128 + 81 * (height[at(x - 1, y)] - height[at(x + 1, y)]));
            pixels[4 * i + 1] = byte(128 + 81 * (height[at(x, y - 1)] - height[at(x, y + 1)]));
            const a = next(seed);
            seed = next(a);
            pixels[4 * i + 2] = byte(179 + 71 * height[i] + 26 * (unit(a) - 0.5));
            // The same sparse glints without a general power operation per texel.
            const g2 = unit(seed) ** 2;
            const g4 = g2 * g2;
            const g8 = g4 * g4;
            pixels[4 * i + 3] = g8 * g8 * g2 * 255;
        }
    }
    const texture = new THREE.DataTexture(pixels, side, side);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

const vertexShader = `
    uniform vec3 origin;
    varying vec3 surface;
    varying vec3 face;
    void main() {
        // The vermilion inlay is a separate mesh with a translated origin.
        // Sample the same liquid front as the tablet beneath it.
        surface = position + origin;
        face = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }
`;

// In the tablet's local frame the leading corner hits the coffee first.
// Keep the wetted surface and the point of release identical across shaders.
export const wettingFront = `
    float contactAge(vec3 p, float progress) {
        vec3 swell = p.x * vec3(4.3,11.3,26.7)
            + p.z * vec3(1.53,-4.1,6.7) + p.y * vec3(1.12,2.2,5.8);
        float height = .50 + .32*p.y + .06*p.x + dot(sin(swell),vec3(.057,.033,.016));
        return progress*1.56 - .55 - height;
    }
`;

const fragmentShader = `
    uniform sampler2D mineral;
    uniform mat3 turn;
    uniform vec3 lamp, edge, gold, fill, specular;
    uniform float dissolution;
    varying vec3 surface;
    varying vec3 face;
    ${wettingFront}

    // Three planar projections keep consistent grain across the bevel and stamp.
    vec4 sampleFace(vec2 coord) {
        vec4 s = texture2D(mineral, coord, -.45);
        #ifdef COMPACT
        return vec4((s.rg - .502) * 1.55, s.ba);
        #else
        vec4 pores = texture2D(mineral, coord * .46 + .24, -.28);
        return vec4((s.rg - .502) * 1.65 + (pores.rg - .502) * .64,
            s.b + (pores.b - .70) * .63, s.a);
        #endif
    }

    void main() {
        float wet=0., film=0.;
        if (dissolution > 0.) {
            // Capillary action darkens the powder ahead of the dissolving edge.
            // Small cavities flood earlier, leaving a ragged boundary.
            vec2 uv=surface.xy+surface.z*vec2(.56,.39);
            float scatter=texture2D(mineral,uv*.07).a+texture2D(mineral,uv*.39).a;
            float age=contactAge(surface,dissolution);
            if (age+scatter*.22 > 0.) discard;
            float front=age+.17+.087*scatter;
            wet=smoothstep(-.105,.06,front);
            film=smoothstep(-.02,.13,front);
        }
        vec3 unitNormal = normalize(face);
        vec3 N = turn * unitNormal;
        vec3 base = vec3(.86, .737, .58);
        float metallicGlint = 0.;
        float ao = 1.;
        #ifdef STRIPE
            base = vec3(.88,.028,.004);
        #else
            vec3 w = unitNormal * unitNormal;
            w = w*w*w;
            w /= w.x + w.y + w.z;
            // Repeat the smaller relief more often to keep the pores fine.
            #ifdef COMPACT
                vec3 p = surface * .81;
            #else
                vec3 p = surface * .53;
            #endif
            vec4 x = sampleFace(p.zy);
            vec4 y = sampleFace(p.xz);
            vec4 z = sampleFace(p.xy);
            vec3 grain = vec3(0., x.y, x.x) * w.x +
                vec3(y.x, 0., y.y) * w.y + vec3(z.xy, 0.) * w.z;
            vec2 flecks = x.ba * w.x + y.ba * w.y + z.ba * w.z;
            #ifdef COMPACT
                // At sub-megapixel resolution the micrograin is smaller than
                // one sample. Keep the three continuous bevel projections.
                N = normalize(N + turn * (grain * 1.32));
                base *= clamp(1. + (flecks.x - .70) * 2.25, .28, 1.48);
            #else
                vec4 fine = sampleFace((p.xy + p.z * vec2(.56,.48)) * 3.37);
                N = normalize(N + turn * (grain * 1.69 + vec3(fine.xy,0.) * .89));
                base *= clamp(1. + (flecks.x - .70) * 2.56 + (fine.b - .70) * 1.26, .28, 1.48);
            #endif
            metallicGlint = flecks.y * flecks.y;
            #ifdef STAMP
                // The die recess is 0.034 model units deep. The bottom and
                // inner walls receive less fill than the top of the bevel.
                ao = mix(.28, 1., smoothstep(.414, .45, surface.z));
                base *= vec3(.74,.64,.49);
            #endif
        #endif


        vec3 diffuse = fill * (.87 + .33 * N.y)
            + vec3(1.12,1.055,.96) * max(0., dot(N,lamp) * .85 + .15)
            + gold * 1.06 * pow(max(0.,dot(N,edge)), 3.)
            + gold * .15 * max(0.,-N.y);
        float spec = max(dot(N,specular),0.);
        float edgeLight = pow(1.-clamp(N.z,0.,1.), 3.);
        float sparkle = pow(spec,16.) * (.055 + 1.4 * metallicGlint);
        // A long, warm strip reflected by the curved edge faces the splash.
        vec3 reflection = reflect(vec3(0.,0.,-1.), N);
        float strip = pow(max(0.,1.-abs(reflection.x-.68)),8.) * max(0.,N.x);
        vec3 rim = edgeLight * (.14 + gold * .39) + gold * strip * .54;
        vec3 colour = ao * (base * diffuse + sparkle + rim);
        if (wet>0.) {
            // Coffee soaks into the outer grains. A thinner specular film
            // advances behind the stain, breaking into warm flecks at the lip.
            colour *= mix(vec3(1.), vec3(.51,.225,.092), wet);
            vec3 sheen=vec3(1.,.86,.69)*(strip + 2.3*pow(spec,60.));
            colour += film*(sheen+vec3(.98,.39,.075)*(.5*edgeLight+metallicGlint));
        }
        // A soft shoulder preserves the surface detail on the lit upper edge.
        vec3 over = max(colour - .68, vec3(0.));
        colour = min(colour,vec3(.68)) + .32 * (vec3(1.) - exp(-over/.32));
        gl_FragColor = vec4(colour, 1.);
        #include <colorspace_fragment>
    }
`;

export function finishBlock(root, compact) {
    const turn = new THREE.Matrix3();
    const lighting = {
        lamp: { value: new THREE.Vector3() },
        edge: { value: new THREE.Vector3() },
        gold: { value: new THREE.Vector3() },
        fill: { value: new THREE.Vector3() },
        specular: { value: new THREE.Vector3() },
    };
    const dissolution = { value: 0 };
    const mineral = grainTexture(compact ? 256 : 512);
    root.traverse(mesh => {
        if (!mesh.isMesh) return;
        const name = mesh.material.name;
        const defines =
            name === 'Recess' ? { STAMP: 1 } : name === 'Vermilion' ? { STRIPE: 1 } : {};
        if (compact) defines.COMPACT = 1;
        mesh.material.dispose();
        mesh.material = new THREE.ShaderMaterial({
            name,
            defines,
            vertexShader,
            fragmentShader,
            uniforms: {
                mineral: { value: mineral },
                origin: { value: mesh.position },
                ...lighting,
                dissolution,
                turn: { value: turn },
            },
        });
    });
    let last;
    return (light, amount) => {
        root.updateMatrix();
        turn.setFromMatrix4(root.matrix);
        if (last !== light) {
            last = light;
            const { lamp, edge, gold, fill, specular } = lighting;
            lamp.value
                .set(-0.58 + 1.4 * light, 0.93 - 0.14 * light, 0.61 - 0.19 * light)
                .normalize();
            edge.value
                .set(0.92 - 1.9 * light, 0.52 + 0.08 * light, -0.24 - 0.08 * light)
                .normalize();
            gold.value.set(1, 0.17 + 0.49 * light, 0.053 + 0.287 * light);
            fill.value.set(0.28 + 0.03 * light, 0.119 + 0.099 * light, 0.091 + 0.047 * light);
            specular.value.copy(lamp.value);
            specular.value.z += 1;
            specular.value.normalize();
        }
        dissolution.value = amount;
    };
}
