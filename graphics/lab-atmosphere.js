import * as THREE from 'three';

const wallX = 6.5;
const sill = 0.22;
const lintel = 3.75;
const columnCount = 9;
const firstColumn = -5.71;
const view = { x: 8.774, z: 5.534, offset: 0.641, width: 0.364, horizon: 0.282, height: 0.258 };
const bay = (6.1 - firstColumn) / columnCount;

function paint(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

// The renderer prefilters this equirectangular map once. The studio lights,
// window bars and strips give curved metal and glass distinct highlight shapes.
function studio() {
    const env = paint(512, 256, (ctx, w, h) => {
        const bounce = ctx.createLinearGradient(0, 0, 0, h);
        for (const [t, color] of [
            [0, '#69594c'],
            [0.42, '#4e3629'],
            [0.53, '#1d1820'],
            [1, '#170c0a'],
        ]) {
            bounce.addColorStop(t, color);
        }
        ctx.fillStyle = bounce;
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 64) {
            ctx.fillStyle = x < 128 || x >= 384 ? '#fff1cf' : '#56392a';
            ctx.fillRect(x, 76, 46, 66);
            ctx.fillStyle = '#fff6e2';
            ctx.fillRect(x + 1, 40, 58, 14);
            ctx.fillRect(x + 14, 91, 5, 42);
            ctx.fillStyle = '#110c0c';
            ctx.fillRect(x + 1, 86, 6, 67);
            ctx.fillRect(x + 1, 127, 63, 6);
            ctx.fillStyle = '#ff331b';
            ctx.fillRect(x, 147, 64, 3);
        }
    });
    env.mapping = THREE.EquirectangularReflectionMapping;
    return env;
}

// Map the photo to vertical glazing with cylindrical perspective compensation
// from the entrance. The landmark proportions stay intact at the far end.
function glazing() {
    const geometry = new THREE.PlaneGeometry(columnCount * bay, lintel - sill, 80, 12);
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
        const z = firstColumn + (1 - uv.getX(i)) * columnCount * bay;
        const angle = Math.atan2(view.z - z, view.x) - view.offset;
        const distance =
            Math.hypot(view.x, view.z - z) + 3.7 * THREE.MathUtils.smoothstep(-angle, 0, 0.29);
        const u =
            angle < 0 ? 0.3333 + (0.637 + 0.26 * angle) * angle : (angle / view.width + 0.5) / 1.5;
        const v = view.horizon + position.getY(i) / (distance * view.height);
        uv.setXY(i, u, v);
    }
    return geometry;
}

// Extend the City to the left of the sunset, keeping both landmarks unique
// as the camera turns to face the window wall.
function panorama(image) {
    const { width, height } = image;
    return paint(width * 1.5, height, (ctx, w, h) => {
        ctx.drawImage(image, width * 0.5, 0);
        const feather = ctx.createLinearGradient(width * 0.5, 0, width * 0.565, 0);
        feather.addColorStop(0, 'transparent');
        feather.addColorStop(1, '#fff');
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = feather;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'destination-over';
        ctx.drawImage(image, width * 0.548, 0, width * 0.452, h, 0, 0, width * 0.566, h);
    });
}

function haze() {
    const map = paint(128, 128, (ctx, w, h) => {
        const sun = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
        sun.addColorStop(0, '#ffe6b6bb');
        sun.addColorStop(0.28, '#ffb86758');
        sun.addColorStop(1, '#ff723500');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, w, h);
    });
    const flare = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 2.65),
        new THREE.MeshBasicMaterial({
            map,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
        })
    );
    const dz = view.x * Math.tan(view.offset + 0.052 * view.width);
    flare.position.set(
        -wallX + 0.14,
        (lintel + sill) / 2 + (0.475 - view.horizon) * Math.hypot(view.x, dz) * view.height,
        view.z - dz + 0.116
    );
    flare.rotation.y = Math.PI / 2;
    return flare;
}

function windows(scene, side, sky) {
    const group = new THREE.Group();
    group.name = side < 0 ? 'Thames panorama' : 'Smoked partitions';
    scene.add(group);
    const height = lintel - sill;
    const y = (sill + lintel) / 2;
    const centre = firstColumn + (columnCount * bay) / 2;
    const west = side < 0;
    const screen = new THREE.Mesh(
        west ? glazing() : new THREE.PlaneGeometry(9, height),
        west
            ? new THREE.MeshBasicMaterial({ map: sky, toneMapped: false, fog: false })
            : new THREE.MeshStandardMaterial({ color: 0x594438, roughness: 0.14, metalness: 0.82 })
    );
    screen.rotation.y = (-side * Math.PI) / 2;
    screen.position.set(side * (wallX + 0.015), y, west ? centre : 0);
    screen.renderOrder = 10;
    group.add(screen);
    if (west) group.add(haze());

    const bars = new THREE.InstancedMesh(
        new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial({ color: 0x34241f, metalness: 0.64, roughness: 0.34 }),
        columnCount + 3
    );
    const matrix = new THREE.Matrix4();
    const x = side * (wallX - 0.045);
    const width = west ? columnCount * bay : 9;
    const start = west ? firstColumn : -4.5;
    for (let i = 0; i <= columnCount; i++) {
        bars.setMatrixAt(
            i,
            matrix
                .makeScale(0.133, height, 0.068)
                .setPosition(x, y, start + (i * width) / columnCount)
        );
    }
    bars.setMatrixAt(
        columnCount + 1,
        matrix.makeScale(0.17, 0.08, width).setPosition(x, sill, start + width / 2)
    );
    bars.setMatrixAt(
        columnCount + 2,
        matrix.makeScale(0.17, 0.08, width).setPosition(x, lintel, start + width / 2)
    );
    bars.castShadow = bars.receiveShadow = true;
    group.add(bars);
    return { group, screen };
}

// One packed noise tile is reused at several scales, from concrete aggregate
// down to fine streaks in the polished finish. No downloaded surface maps.
function mineralNoise() {
    const pixels = new Uint8Array(256 * 256 * 4);
    let state = 121;
    for (let i = 0; i < pixels.length; i++) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        pixels[i] = state >>> 24;
    }
    const map = new THREE.DataTexture(pixels, 256, 256);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = map.needsUpdate = true;
    return map;
}

// Reflect the light sources against proxy planes rather than drawing every
// person, vessel and pane twice. Rays move with the camera, even in plan view.
const polish = /* glsl */ `
    vec2 p = floorPosition.xz;
    vec4 grain = texture2D(grit, p * .021) * .33
               + texture2D(grit, p * .071) * .30
               + texture2D(grit, p * .205) * .23
               + texture2D(grit, p * .817) * .14 - .5;
    float radius = length(p);
    float seam = min(abs(fract(p.x / 2.6) - .5), abs(fract((p.y-.25) / 2.) - .5));
    float panel = smoothstep(.0003,.0015 + .5 * fwidth(seam),seam);
    diffuseColor.rgb *= (.65 + .35 * panel) * (1. + grain.z * 1.75);
    diffuseColor.rgb *= .21 + .79 * smoothstep(1.15,1.91,radius);
    float wallEdge = min(5.52-abs(p.x), p.y+4.85);
    diffuseColor.rgb *= .32 + .68 * smoothstep(.0,.65,wallEdge);
    roughnessFactor = clamp(.395 + .52 * grain.w, .27, .58);
    vec3 ray = floorPosition-cameraPosition;
    ray.y = abs(ray.y);
    ray = normalize(ray);
    ray += grain.xyz*vec3(.068,.135,.068);
    ray.y = max(.01,ray.y);
    vec2 limits = vec2(ray.x < 0. ? -6.5 : 6.5, ray.z < 0. ? -5.75 : 6.25);
    vec2 travel = abs(limits - p) / max(vec2(.0001),abs(ray.xz));
    vec3 hit = floorPosition + ray*min(travel.x,travel.y);
    vec3 amber = vec3(1.,.375,.121);
    vec3 crimson = vec3(1.,.044,.004);
    vec3 spill = vec3(0.);
    float stripe = 1. - smoothstep(.03,.22,abs(hit.y-1.16));
    if(travel.x < travel.y){
        float grid = abs(fract((hit.z + 5.71)/1.3122)-.5);
        float mullion = 1. - smoothstep(.37,.495,grid);
        if(ray.x < 0.){
            float angle = atan((${view.z}-hit.z)/${view.x})-${view.offset};
            float u = angle < 0. ? .3333+(.637+.26*angle)*angle : (angle/${view.width}+.5)/1.5;
            vec2 uv = vec2(u, ${view.horizon}+(hit.y-1.985)*.324);
            spill += (.025 + .81 * texture2D(skyline,uv,2.0).rgb) * mullion
                * smoothstep(1.,1.55,hit.y) * (1.-smoothstep(3.48,4.,hit.y));
        } else {
            spill += amber * (.06 + .27*pow(mullion,16.)) * smoothstep(.9,1.7,hit.y);
        }
        spill += crimson * stripe * .21;
    } else if(ray.z < 0.){
        float falloff = abs(fract((hit.x + .4)*.68)-.5);
        spill += amber * (.06 + .5*exp(-14.*falloff)) * smoothstep(.62,1.48,hit.y);
        spill += amber * stripe * .27;
    }

    // Highlights from the circular overhead fitting and the instrument's
    // stainless skirt. The radius limits let the island mask light behind it.
    vec2 ceiling = p + ray.xz * 3.18 / ray.y;
    spill += amber * .8 * exp(-9. * abs(length(ceiling)-1.23));
    vec2 axis = normalize(ray.xz + vec2(.000001));
    float proj = dot(p,axis);
    float disc = proj*proj - dot(p,p) + 1.43*1.43;
    if (disc > 0. && proj < 0.) {
        float cylinderY = (-proj - sqrt(disc)) * ray.y / max(.001, length(ray.xz));
        vec3 steel = amber * .058 + crimson * .7 * exp(-16.*abs(cylinderY-.89));
        spill = mix(spill,steel,smoothstep(0.,.52,disc)*(1.-smoothstep(.99,1.1,cylinderY)));
    }
    spill += crimson * .46 * exp(-10.*abs(radius-1.42));
    spill += crimson * .27 * exp(-6.*abs(5.44 - abs(p.x)));
    totalEmissiveRadiance += spill * (.44+.45*panel) * (.73 + grain.x * 1.36) * (1.-.72*ray.y);
`;

function polishedFloor(scene, skyline) {
    const grit = mineralNoise();
    const material = new THREE.MeshStandardMaterial({
        color: 0x594c47,
        roughness: 0.36,
        metalness: 0.26,
    });
    material.onBeforeCompile = shader => {
        shader.uniforms.grit = { value: grit };
        shader.uniforms.skyline = skyline;
        shader.vertexShader =
            'varying vec3 floorPosition;\n' +
            shader.vertexShader.replace(
                '#include <project_vertex>',
                '#include <project_vertex>\nfloorPosition = (modelMatrix * vec4(position,1.)).xyz;'
            );
        shader.fragmentShader =
            'varying vec3 floorPosition; uniform sampler2D grit,skyline;\n' +
            shader.fragmentShader.replace(
                '#include <roughnessmap_fragment>',
                '#include <roughnessmap_fragment>\n' + polish
            );
    };
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(13, 12), material);
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 0.25;
    // Most of the floor is obscured by the benches, island and team.
    floor.renderOrder = 11;
    floor.receiveShadow = true;
    scene.add(floor);
}

// Glancing sunlight at the west panes. The six shafts share a single draw
// and follow the same 8:3:2 direction as the room's shadow-casting light.
// Fade along each beam so that it dissipates before reaching the aisle.
function windowLight(scene) {
    const falloff = paint(192, 128, (ctx, w, h) => {
        const pixel = ctx.createImageData(w, h);
        for (let i = 0; i < w * h; i++) {
            const u = (i % w) / w;
            const v = (Math.floor(i / w) / h - 0.5) / (0.17 + 0.34 * u);
            const shaft = Math.exp(-3.6 * v * v) + 0.26 * Math.exp(-110 * (v - 0.24) ** 2);
            const density = shaft * (1 - u) ** 2 * Math.min(1, 6 * u);
            pixel.data.set([255, 255, 255, 255 * density], i * 4);
        }
        ctx.putImageData(pixel, 0, 0);
    });
    const material = new THREE.MeshBasicMaterial({
        color: 0xff9a42,
        map: falloff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        forceSinglePass: true,
    });
    const rays = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, 6);
    const m = new THREE.Matrix4();
    for (let i = 0; i < rays.count; i++) {
        const y = 2.91 + 0.24 * Math.sin(i * 4.52);
        const z = firstColumn + bay * (1.5 + i);
        m.set(8, 0, 0, 4 - wallX, -3, 1.47, 0, y - 1.5, 2, 0, 1, z + 1, 0, 0, 0, 1);
        rays.setMatrixAt(i, m);
    }
    scene.add(rays);
    return material;
}

// A single static buffer. The GPU moves dust through the sunset and carries
// three curls of vapour away from the warm cups on the espresso bar.
function air(scene) {
    const seeds = [];
    for (let i = 0; i < 620; i++) {
        seeds.push((i * 0.381966) % 1, (i * 0.271828) % 1, (i * 0.414214) % 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(seeds, 3));
    const uniforms = { clock: { value: 0 }, pixels: { value: 1 } };
    const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        vertexShader: /* glsl */ `
            uniform float clock, pixels;
            varying vec4 tint;
            void main() {
                float index = float(gl_VertexID);
                float phase = 6.283185 * position.y;
                vec3 p;
                float diameter;
                if (index < 126.) {
                    float age = fract(position.x + clock * (.35 + .11 * position.y));
                    float x = mod(index, 3.) - 1.;
                    p = vec3(x * .55, 1.27 + age * .57, -4.95);
                    p.x += age * (.065 * sin(9. * age - 1.6 * clock + x) + .075 * age);
                    p.z += age * (.052 + .061 * cos(6. * age + clock + phase));
                    diameter = .044 + .155 * age;
                    tint = vec4(1.,.86,.71,.059 * sin(3.14159 * age));
                } else {
                    p = position * vec3(8.8, 3.08, 7.35) - vec3(6.16, -.35, 4.57);
                    p.x += .22 * sin(.47 * clock + phase);
                    p.y += .14 * sin(.79 * clock + index) + .16 * cos(.38 * clock + phase);
                    p.z += .17 * cos(.52 * clock + phase);
                    float light = smoothstep(1., 2.8, p.y + .375 * (p.x + 6.5));
                    float glint = pow(.5 + .5 * sin(clock * 1.49 + index * 8.), 3.);
                    diameter = .009 + .008 * glint;
                    tint = vec4(1.,.67,.35,light * (.13 + .55 * glint));
                }
                vec4 eye = modelViewMatrix * vec4(p, 1.);
                tint.a *= smoothstep(.35, 1.35, -eye.z);
                gl_PointSize = clamp(diameter * pixels * projectionMatrix[1][1] / max(.01,-2. * eye.z),1.,72.);
                gl_Position = projectionMatrix * eye;
            }`,
        fragmentShader: /* glsl */ `
            varying vec4 tint;
            void main() {
                vec2 p = gl_PointCoord * 2. - 1.;
                float opacity = max(0., 1. - dot(p,p));
                gl_FragColor = vec4(tint.rgb, tint.a * opacity * opacity);
                #include <colorspace_fragment>
            }`,
    });
    const flecks = new THREE.Points(geometry, material);
    flecks.frustumCulled = false;
    scene.add(flecks);
    return uniforms;
}

export function buildAtmosphere(scene) {
    const sun = windowLight(scene);
    const drift = air(scene);
    scene.environment = studio();
    scene.environmentIntensity = 0.58;
    const sky = paint(512, 256, (ctx, w, h) => {
        const sunset = ctx.createLinearGradient(0, 0, 0, h);
        sunset.addColorStop(0, '#bb6665');
        sunset.addColorStop(0.55, '#ffcf93');
        sunset.addColorStop(1, '#493327');
        ctx.fillStyle = sunset;
        ctx.fillRect(0, 0, w, h);
    });
    const left = windows(scene, -1, sky);
    const right = windows(scene, 1);
    const skyline = { value: sky };
    polishedFloor(scene, skyline);
    scene.userData.skylineReady = new THREE.ImageLoader()
        .loadAsync('/assets/lab/london.avif')
        .catch(() => new THREE.ImageLoader().loadAsync('/assets/lab/london.webp'))
        .then(image => {
            const texture = panorama(image);
            texture.wrapT = THREE.MirroredRepeatWrapping;
            texture.anisotropy = 4;
            left.screen.material.map = skyline.value = texture;
            sky.dispose();
        })
        .catch(() => {
            /* The warm fallback sky is already visible. */
        });
    return {
        update(time, camera, renderer) {
            sun.opacity = 0.21 + 0.035 * Math.sin(time * 0.55);
            drift.clock.value = time;
            drift.pixels.value = renderer.domElement.height;
            left.group.visible = camera.position.x > -6.2;
            right.group.visible = camera.position.x < 6.2;
        },
    };
}
