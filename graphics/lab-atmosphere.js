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
            [0, '#5a6271'],
            [0.42, '#42414a'],
            [0.53, '#191a23'],
            [1, '#16151a'],
        ]) {
            bounce.addColorStop(t, color);
        }
        ctx.fillStyle = bounce;
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 64) {
            ctx.fillStyle = x < 128 || x >= 384 ? '#ffedcf' : '#7189a2';
            ctx.fillRect(x, 76, 46, 66);
            ctx.fillStyle = '#e7f4ff';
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
        // As the facade recedes into the wide end of the cylindrical map,
        // narrow the skyline in the atlas to keep the towers upright in a
        // side-on view. Fade the joins over the low roofs between towers.
        for (const [left, span, start, crop] of [
            [0.286, 0.258, 0.549, 0.451],
            [0.098, 0.211, 0.321, 0.183],
            [0, 0.131, 0.556, 0.257],
        ]) {
            const end = (left + span) * width;
            const feather = ctx.createLinearGradient(end - 0.031 * width, 0, end, 0);
            feather.addColorStop(0, 'transparent');
            feather.addColorStop(1, '#fff');
            ctx.globalCompositeOperation = 'destination-in';
            ctx.fillStyle = feather;
            ctx.fillRect(0, 0, w, h);
            ctx.globalCompositeOperation = 'destination-over';
            ctx.drawImage(
                image,
                width * start,
                0,
                width * crop,
                h,
                left * width,
                0,
                span * width,
                h
            );
        }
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

// Trace the overhead lights against each pane in room coordinates. The
// smoked partition also reflects the far curtain wall, using its true height,
// mullion pitch and the same skyline texture. No second scene render.
function glazingMaterial(west, skyline, clock) {
    return new THREE.ShaderMaterial({
        defines: west ? { WEST_GLASS: 1 } : {},
        uniforms: { skyline, clock },
        toneMapped: false,
        vertexShader: /* glsl */ `
            varying vec3 pane;
            varying vec2 panoramaUV;
            void main() {
                pane=(modelMatrix * vec4(position,1.)).xyz;
                panoramaUV=uv;
                gl_Position=projectionMatrix*viewMatrix*vec4(pane,1.);
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 pane;
            varying vec2 panoramaUV;
            uniform sampler2D skyline;
            uniform float clock;
            void main(){
                vec3 ray = normalize(pane-cameraPosition);
                ray.x = -ray.x;
                float grazing = pow(max(0.,1.-abs(ray.x)),3.);
                vec3 warm = vec3(1.,.64,.35);
                #ifdef WEST_GLASS
                    // A slow high cloud layer, anchored below the spires.
                    vec2 uv = panoramaUV;
                    uv.x += smoothstep(.647,.922,uv.y)*.031*sin(clock*.087);
                    vec3 radiance=texture2D(skyline,uv).rgb;
                    float bare = smoothstep(.135,.31,uv.y);
                    radiance *= (.86 + .14*bare) * (1.-.16*grazing);
                    float gloss=.118+.194*grazing;
                #else
                    // The cooler eastern sky sits behind reflections of
                    // the sunset opposite. Project from the moving eye so
                    // distant buildings do not follow the mullions.
                    vec2 east=vec2(.201,.317)+vec2(.122,.34)*ray.zy;
                    vec3 town=texture2D(skyline,east).rgb;
                    float dusk=dot(town,vec3(.24,.62,.14));
                    vec3 radiance=vec3(.006,.011,.021)+vec3(.23,.36,.55)*dusk;
                    radiance*=1.-.64*grazing;
                    float gloss=.34+.47*grazing;
                    vec2 wall=pane.zy+ray.zy*(13./max(.01,-ray.x));
                    float edge = max(abs(wall.x-.195)-5.58,abs(wall.y-1.985)-1.678);
                    if(edge < .21){
                        vec2 uv=vec2(.43-.093*wall.x,.282+(wall.y-1.985)*.32);
                        float bars=abs(fract((wall.x+5.71)/1.3122)-.5);
                        float fade=(1.-smoothstep(.33,.51,bars))*(1.-smoothstep(-.07,.21,edge));
                        radiance+=gloss*fade*(.01+.33*texture2D(skyline,uv,2.).rgb);
                    }
                    radiance+=vec3(.6,.027,.005)*exp(-12.*abs(wall.y-3.77))*(1.-smoothstep(5.8,6.1,abs(wall.x)));
                #endif
                // Dark gaskets and red spill just below the physical cove.
                #ifdef WEST_GLASS
                    float column=(pane.z+5.71)/1.3122;
                #else
                    float column=pane.z+4.5;
                #endif
                float border=.5-abs(fract(column)-.5);
                radiance*=.73+.27*smoothstep(.015,.078,border);
                radiance+=vec3(.23,.012,.003)*exp(-6.6*abs(3.755-pane.y));
                // Area lights broaden where the pane turns away from the eye.
                if(ray.y>.003){
                    vec2 point=pane.xz+ray.xz*((3.12-pane.y)/ray.y);
                    float dist=min(abs(length(point)-1.027),abs(length(vec2(abs(point.x),point.y)-vec2(4.44,-2.43))-.507));
                    float blur=.073+.35*grazing;
                    radiance+=gloss*warm*(.78*(1.-smoothstep(.02,blur,dist))+.21*exp(-5.*dist));
                }
                gl_FragColor=vec4(radiance,1.);
                #include <colorspace_fragment>
            }`,
    });
}

// Distant swifts bank across the Thames. Bird silhouettes and wing folds
// share a single draw, clipped to the skyline behind the window framing.
function swifts(clock) {
    const points = [],
        phases = [];
    for (let i = 0; i < 7; i++) {
        for (const side of [-1, 1]) {
            const wing = [
                [0, 0],
                [0.22 * side, 0.12],
                [0.51 * side, 0.02],
                [0.24 * side, -0.035],
                [0, -0.076],
            ];
            for (const j of [0, 1, 3, 1, 2, 3, 0, 3, 4]) {
                points.push(wing[j][0], wing[j][1], 0);
                phases.push(i);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('bird', new THREE.Float32BufferAttribute(phases, 1));
    const flock = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
            uniforms: { clock },
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false,
            forceSinglePass: true,
            vertexShader: /* glsl */ `
            attribute float bird;
            varying float fade;
            uniform float clock;
            void main(){
                float phase=bird*2.417;
                float size=.091+.021*sin(phase);
                float z=6.-mod(5.8+clock*.642-bird*.286+.132*sin(phase+clock),16.);
                float y=3.151+.142*sin(phase)+.081*cos(.91*clock+bird)+.109*sin(z*.73);
                float beat=sin(15.*clock+phase)*smoothstep(-.53,.45,cos(2.1*clock+phase));
                float lift=abs(position.x)*(.49*beat+.152)+sin(clock+phase)*position.x*.237;
                vec3 pos=vec3(-6.507,y+size*(position.y+lift),z+size*position.x);
                fade=.61*smoothstep(-5.61,-5.,z)*(1.-smoothstep(5.1,5.9,z));
                gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
            }`,
            fragmentShader: /* glsl */ `
            varying float fade;
            void main(){
                gl_FragColor=vec4(.047,.023,.019,fade);
                #include <colorspace_fragment>
            }`,
        })
    );
    flock.frustumCulled = false;
    return flock;
}

function windows(scene, side, skyline, clock) {
    const group = new THREE.Group();
    group.name = side < 0 ? 'Thames panorama' : 'Smoked partitions';
    scene.add(group);
    const height = lintel - sill;
    const y = (sill + lintel) / 2;
    const centre = firstColumn + (columnCount * bay) / 2;
    const west = side < 0;
    const screen = new THREE.Mesh(
        west ? glazing() : new THREE.PlaneGeometry(9, height),
        glazingMaterial(west, skyline, clock)
    );
    screen.rotation.y = (-side * Math.PI) / 2;
    screen.position.set(side * (wallX + 0.015), y, west ? centre : 0);
    screen.renderOrder = 10;
    group.add(screen);
    if (west) group.add(haze(), swifts(clock));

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
    bars.userData.backdrop = true;
    group.add(bars);
    return group;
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
    diffuseColor.rgb *= (.65 + .35 * panel) * (1. + grain.z * 1.17);
    diffuseColor.rgb *= .21 + .79 * smoothstep(1.15,1.91,radius);
    // Distance fields continue right under the furniture. Keep reflected
    // window light and the diffuse term out of the contact creases.
    vec2 bench = abs(mat2(.996,.087,-.087,.996)*(p-vec2(-2.46,2.943))) - vec2(.985,.418);
    float gap = min(length(max(bench,vec2(0.))),length(p-vec2(-4.913,1.393))-.312);
    gap = min(gap,min(min(5.42-abs(p.x),p.y+4.722),5.815-p.y));
    float contact = .16 + .54 * smoothstep(.0,.165,gap) + .30 * smoothstep(.0,.71,gap);
    diffuseColor.rgb *= contact;
    roughnessFactor = clamp(.42 + .48 * grain.w, .29, .58);
    vec3 ray = floorPosition-cameraPosition;
    ray.y = abs(ray.y);
    ray = normalize(ray);
    ray += grain.xyz*vec3(.037,.057,.037);
    ray.y = max(.01,ray.y);
    vec2 limits = vec2(ray.x < 0. ? -6.5 : 6.5, ray.z < 0. ? -5.75 : 6.25);
    vec2 travel = abs(limits - p) / max(vec2(.0001),abs(ray.xz));
    vec3 hit = floorPosition + ray*min(travel.x,travel.y);
    vec3 amber = vec3(1.,.48,.23);
    vec3 crimson = vec3(1.,.032,.007);
    vec3 spill = vec3(0.);
    float stripe = 1. - smoothstep(.03,.22,abs(hit.y-1.16));
    if(travel.x < travel.y){
        float column = ray.x < 0. ? (hit.z + 5.71)/1.3122 : hit.z + 4.5;
        float grid = abs(fract(column)-.5);
        float mullion = 1. - smoothstep(.37,.495,grid);
        if(ray.x < 0.){
            float angle = atan((${view.z}-hit.z)/${view.x})-${view.offset};
            float u = angle < 0. ? .3333+(.637+.26*angle)*angle : (angle/${view.width}+.5)/1.5;
            vec2 uv = vec2(u, ${view.horizon}+(hit.y-1.985)*.324);
            spill += (.025 + .81 * texture2D(skyline,uv,2.0).rgb) * mullion
                * smoothstep(1.,1.55,hit.y) * (1.-smoothstep(3.48,4.,hit.y));
        } else {
            spill += vec3(.32,.45,.65) * (.03 + .19*pow(mullion,9.)) * smoothstep(.9,1.7,hit.y);
        }
        spill += crimson * stripe * .21;
    } else if(ray.z < 0.){
        float falloff = abs(fract((hit.x + .4)*.68)-.5);
        spill += amber * (.038 + .23*exp(-11.*falloff)) * smoothstep(.62,1.48,hit.y);
        spill += amber * stripe * .27;
        spill += crimson * .35 * exp(-2.7 * abs(hit.y-2.75)) * (1.-smoothstep(1.32,1.95,abs(hit.x)));
    } else {
        spill += crimson * .25 * exp(-5. * abs(hit.y-3.28));
        spill += amber * (.045 + .2 * exp(-7. * abs(abs(hit.x)-2.12)));
    }

    // Highlights from the circular overhead fitting and the instrument's
    // stainless skirt. The radius limits let the island mask light behind it.
    vec2 ceiling = p + ray.xz * 3.12 / ray.y;
    float halo = min(abs(length(ceiling)-1.025),abs(length(vec2(abs(ceiling.x),ceiling.y)-vec2(4.44,-2.43))-.51));
    spill += amber * .82 * exp(-10. * halo);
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
    totalEmissiveRadiance += contact * spill * (.32+.36*panel) * (.72 + grain.x * .84) * (1.-.72*ray.y);
`;

function polishedFloor(scene, skyline) {
    const grit = mineralNoise();
    const material = new THREE.MeshStandardMaterial({
        color: 0x3d3a3c,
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
    floor.userData.backdrop = true;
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
                    diameter = .007 + .006 * glint;
                    tint = vec4(1.,.67,.35,light * (.084 + .38 * glint));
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
    const skyline = { value: sky };
    const left = windows(scene, -1, skyline, drift.clock);
    const right = windows(scene, 1, skyline, drift.clock);
    polishedFloor(scene, skyline);
    scene.userData.skylineReady = new THREE.ImageLoader()
        .loadAsync('/assets/lab/london.avif')
        .catch(() => new THREE.ImageLoader().loadAsync('/assets/lab/london.webp'))
        .then(image => {
            const texture = panorama(image);
            texture.wrapT = THREE.MirroredRepeatWrapping;
            texture.anisotropy = 4;
            skyline.value = texture;
            sky.dispose();
        })
        .catch(() => {
            /* The warm fallback sky is already visible. */
        });
    return {
        update(time, camera, renderer) {
            sun.opacity = 0.107 + 0.018 * Math.sin(time * 0.19);
            drift.clock.value = time;
            drift.pixels.value = renderer.domElement.height;
            left.visible = camera.position.x > -6.2;
            right.visible = camera.position.x < 6.2;
        },
    };
}
