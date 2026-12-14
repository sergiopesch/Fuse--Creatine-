import * as THREE from 'three';

// Tileable pressed-powder microrelief. Bake once locally, then use GPU mipmaps
// so a distant block reads as matte ivory, without sparkling as it rotates.
function grainTexture() {
    const side = 512;
    const height = new Float32Array(side * side);
    const pixels = new Uint8Array(side * side * 4);
    let seed = 138;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const at = (x, y) => (y & 511) * side + (x & 511);

    for (let i = 0; i < height.length; i++) {
        height[i] = (random() + random() - 1) * 0.26;
    }
    // The raised lip around a compression pit catches grazing light.
    for (let i = 0; i < 2500; i++) {
        const cx = random() * side;
        const cy = random() * side;
        const radius = 0.65 + 4.4 * random() ** 4;
        const depth = radius * (0.25 + 0.24 * random());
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
            pixels[4 * i + 2] = byte(179 + 71 * height[i] + 26 * (random() - 0.5));
            pixels[4 * i + 3] = byte(random() ** 18 * 255);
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
    varying vec3 surface;
    varying vec3 face;
    void main() {
        surface = position;
        face = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }
`;

const fragmentShader = `
    uniform sampler2D mineral;
    uniform mat3 turn;
    uniform float daylight;
    uniform float dissolution;
    varying vec3 surface;
    varying vec3 face;

    // Three planar projections keep consistent grain across the bevel and stamp.
    vec4 sampleFace(vec2 coord) {
        vec4 s = texture2D(mineral, coord, -.45);
        vec4 pores = texture2D(mineral, coord * .46 + .24, -.28);
        return vec4((s.rg - .502) * 1.65 + (pores.rg - .502) * .64,
            s.b + (pores.b - .70) * .63, s.a);
    }

    void main() {
        if (dissolution > 0.) {
            // The coffee reaches the underside first, breaking apart the surface
            // at different depths instead of fading the whole model uniformly.
            vec2 uv=surface.xy+surface.z*vec2(.56,.39);
            float scatter=texture2D(mineral,uv*.07).a+texture2D(mineral,uv*.39).a;
            float height=.5+.32*surface.y+.06*surface.x;
            if (height - scatter*.24 < dissolution*1.5-.55) discard;
        }
        vec3 unitNormal = normalize(face);
        vec3 N = normalize(turn * unitNormal);
        vec3 base = vec3(.86, .737, .58);
        float metallicGlint = 0.;
        float ao = 1.;
        #ifdef STRIPE
            base = vec3(.88,.028,.004);
        #else
            vec3 w = pow(abs(unitNormal), vec3(6.));
            w /= w.x + w.y + w.z;
            vec3 p = surface * .53;
            vec4 x = sampleFace(p.zy);
            vec4 y = sampleFace(p.xz);
            vec4 z = sampleFace(p.xy);
            vec3 grain = vec3(0., x.y, x.x) * w.x +
                vec3(y.x, 0., y.y) * w.y + vec3(z.xy, 0.) * w.z;
            vec2 flecks = x.ba * w.x + y.ba * w.y + z.ba * w.z;
            vec4 fine = sampleFace((p.xy + p.z * vec2(.56,.48)) * 3.37);
            N = normalize(N + turn * (grain * 1.69 + vec3(fine.xy,0.) * .89));
            base *= clamp(1. + (flecks.x - .70) * 2.56 + (fine.b - .70) * 1.26, .28, 1.48);
            metallicGlint = flecks.y * flecks.y;
            #ifdef STAMP
                // The die recess is 0.034 model units deep. The bottom and
                // inner walls receive less fill than the top of the bevel.
                ao = mix(.28, 1., smoothstep(.414, .45, surface.z));
                base *= vec3(.74,.64,.49);
            #endif
        #endif

        vec3 lamp = normalize(mix(vec3(-.58,.93,.61),vec3(.82,.79,.42),daylight));
        vec3 edge = normalize(mix(vec3(.92,.52,-.24),vec3(-.98,.6,-.32),daylight));
        vec3 gold = mix(vec3(1.,.22,.086),vec3(1.,.66,.34),daylight);
        vec3 fill = mix(vec3(.28,.119,.091),vec3(.31,.218,.138),daylight);
        vec3 diffuse = fill * (.87 + .33 * N.y)
            + vec3(1.12,1.055,.96) * max(0., dot(N,lamp) * .85 + .15)
            + gold * 1.06 * pow(max(0.,dot(N,edge)), 3.)
            + gold * .15 * max(0.,-N.y);
        float spec = max(dot(N,normalize(lamp + vec3(0.,0.,1.))),0.);
        float edgeLight = pow(1.-clamp(N.z,0.,1.), 3.);
        float sparkle = pow(spec,16.) * (.055 + 1.4 * metallicGlint);
        vec3 colour = ao * (base * diffuse + sparkle + edgeLight * (.14 + gold * .39));
        // A soft shoulder preserves the surface detail on the lit upper edge.
        vec3 over = max(colour - .68, vec3(0.));
        colour = min(colour,vec3(.68)) + .32 * (vec3(1.) - exp(-over/.32));
        gl_FragColor = vec4(colour, 1.);
        #include <colorspace_fragment>
    }
`;

export function finishBlock(root) {
    const turn = new THREE.Matrix3();
    const daylight = { value: 0 };
    const dissolution = { value: 0 };
    const mineral = grainTexture();
    root.traverse(mesh => {
        if (!mesh.isMesh) return;
        const name = mesh.material.name;
        const defines =
            name === 'Recess' ? { STAMP: 1 } : name === 'Vermilion' ? { STRIPE: 1 } : {};
        mesh.material.dispose();
        mesh.material = new THREE.ShaderMaterial({
            name,
            defines,
            vertexShader,
            fragmentShader,
            uniforms: { mineral: { value: mineral }, daylight, dissolution, turn: { value: turn } },
        });
    });
    return (light, amount) => {
        root.updateMatrix();
        turn.setFromMatrix4(root.matrix);
        daylight.value = light;
        dissolution.value = amount;
    };
}
