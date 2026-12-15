import { cell, scale, specimenHeight } from './pilot-scale.js';
import { movement } from './pilot-cycle.js';
import * as THREE from 'three';
import { instruments } from './lab-instruments.js';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const { sin, cos, PI } = Math;

// Use one continuous, indexed surface for the wall, meniscus and vortex.
// The physical displacements and all the suspended particles sample this
// same waterline, including when the visitor scrubs backwards.
const waterline = `
    uniform float level, seconds, shear, impact, inlet, progress;
    float heightAt(vec2 p) {
        float r = length(p) / ${cell.radius};
        float jet = length(vec2(abs(p.x)-.021, p.y+.015));
        float wave = .00042*sin(10.*r - seconds*5. + p.x*115.)
                   + .00024*sin(p.y*480. + p.x*142. + seconds*6.);
        wave *= shear;
        wave += .00094*impact*sin(24.*r - progress*94.);
        wave += .0013*inlet*exp(-jet*125.)*sin(850.*jet-seconds*19.);
        float crest = r-.31-.28*progress;
        wave += impact*exp(-crest*290.*crest)*(.0042+.0018*sin(915.*p.x)*cos(790.*p.y));
        // Preserve the mean depth as the centre of the vortex sinks.
        float roll = .006*shear*(1./(1.+8.*r*r)-.275);
        return max(${cell.bottom}, level - roll + wave + .00116*smoothstep(.94,1.,r));
    }
`;

function loadCrema(uniforms) {
    const texture = new THREE.TextureLoader().load(
        '/assets/science/crema-720.webp',
        () => (uniforms.loaded.value = 1)
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    uniforms.foam.value = texture;
}

function brew(uniforms) {
    const profile = [new THREE.Vector2(cell.radius, 0)];
    for (let i = 32; i >= 0; i--) profile.push(new THREE.Vector2((cell.radius * i) / 32, 1));
    const shape = new THREE.LatheGeometry(profile, 80);
    shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.27, 0), 0.074);
    uniforms.foam = { value: null };
    uniforms.loaded = { value: 0 };
    return new THREE.Mesh(
        shape,
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader:
                waterline +
                `
            varying vec3 pos;
            varying float depth;
            varying vec3 slope;
            void main() {
                float top = heightAt(position.xz);
                pos = vec3(position.x, mix(${cell.bottom},top,position.y), position.z);
                depth = (top-pos.y)*9.;
                slope = vec3(top-heightAt(position.xz+vec2(.0004,0.)),.0004,
                             top-heightAt(position.xz+vec2(0.,.0004)));
                gl_Position = projectionMatrix * modelViewMatrix * vec4(pos,1.);
            }`,
            fragmentShader: `
            uniform sampler2D foam;
            uniform float loaded, seconds, shear, progress, milk, size, turn, clearance;
            uniform mat4 tablet;
            varying vec3 pos;
            varying float depth;
            varying vec3 slope;
            void main() {
                vec2 local = pos.xz*(.449/${cell.radius});
                float r = length(local);
                // Advect the inner folds faster than the perimeter. A second
                // current folds crema back into the darker body at the rim.
                float angle = turn + shear*(.39*sin(seconds*1.8 - 14.*r)+(1.-r)*3.7);
                vec2 dir = vec2(sin(angle),cos(angle));
                vec2 uv = mat2(dir.y,dir.x,-dir.x,dir.y) * local;
                vec3 cream = mix(vec3(.45,.14,.036),texture2D(foam,vec2(.49,.53)+uv).rgb,loaded);
                float grains = texture2D(foam,uv*2.6 + depth + .06*seconds*shear).r;
                // The side wall sees the return current in cross section.
                // Feed a slower, descending layer into the faster surface.
                vec2 wall = vec2(atan(uv.x,uv.y)*.31831, depth*2.7);
                wall.y += .031*sin(16.*wall.x + seconds) - seconds*.142*shear;
                float streak = texture2D(foam,wall + .014*grains).r;
                float collar = .009+.015*streak+.01*grains;
                float froth = 1. - smoothstep(collar-.007,collar+.006,depth);
                float glow = exp(-depth*19.) + .89*exp(-max(0.,pos.y-${cell.bottom})*154.);
                vec3 body = vec3(.018,.004,.001)+vec3(.27,.047,.004)*glow*(.41+.8*streak);
                body += vec3(.18,.059,.014)*milk*(.36+.94*streak);
                body += vec3(.13,.066,.018)*smoothstep(.69,.97,streak)*glow;
                vec3 cap = cream*vec3(1.05,1.17,1.16)+vec3(.16,.08,.021)*grains;
                cap += (milk*.21 + .32*smoothstep(.388,.448,r)) * vec3(1.,.65,.25)*grains;
                // Light filaments freed at the centre stretch into curved wakes.
                float wake = sin(32.*r-turn*1.4+atan(uv.y,uv.x)*3.);
                float tracer = smoothstep(.4,1.,wake + .38*grains)*shear*milk;
                cap += vec3(.91,.68,.32)*tracer*(1.-smoothstep(.12,.42,r));
                // The soft contact shadow tightens on approach, then follows the core.
                vec2 d = pos.xz - tablet[3].xz;
                float penumbra = .009*size + .21*clearance + .0005;
                cap *= 1.-.57*size*exp(-dot(d,d)/(penumbra*penumbra)-clearance*29.);
                vec3 color = mix(body,cap,froth);
                // The reflections travel with the eye as it orbits the glass.
                vec3 n = normalize(mix(slope*110.,vec3(pos.x,0.,pos.z),smoothstep(0.,.002,depth)));
                vec3 ray = reflect(normalize(pos-cameraPosition),n);
                float strip = abs(fract(ray.x*1.65+ray.z*.94+grains*.07)-.5);
                float light = exp(-strip*51.) + .32*exp(-strip*16.);
                color += vec3(1.,.85,.59)*light*mix(.095,.46,froth);
                gl_FragColor = vec4(color,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
        })
    );
}

// The two tethers of espresso neck down as they accelerate. Disturbances
// born at each nozzle travel down with the liquid rather than the camera.
function streams(uniforms, bar) {
    const geometry = new THREE.InstancedBufferGeometry().copy(
        new THREE.CylinderGeometry(1, 1, 1, 10, 30, true)
    );
    geometry.instanceCount = bar ? 3 : 2;
    geometry.boundingSphere = bar
        ? new THREE.Sphere(new THREE.Vector3(0, 1.29, 0.23), 0.65)
        : new THREE.Sphere(new THREE.Vector3(0, 1.55, 0), 0.48);
    const jets = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader: `
            uniform float level,inlet,seconds;
            uniform vec3 pour, cup;
            varying vec3 pos;
            varying float flow;
            void main(){
                ${
                    bar
                        ? `
                float signX = float(gl_InstanceID)-1.;
                float inlet = pour[gl_InstanceID];
                `
                        : 'float signX = gl_InstanceID == 0 ? -1. : 1.;'
                }

                float drop = (.5-position.y)*smoothstep(0.,.46,inlet);
                float t = seconds*14. + signX*8. - 13.*sqrt(drop+.14);
                flow = .65*sin(3.*t) + .35*sin(4.7*t);
                vec2 axis = ${bar ? 'vec2(signX*.55,.23)' : 'vec2(signX*.021,-.015)'};
                axis += ${bar ? '.00066' : '.00028'}*drop*vec2(sin(t),cos(1.7*t));
                float radius = ${bar ? '.0032' : '.0022'}*inlet*(1.+.12*flow)/sqrt(1.+2.8*drop);
                vec2 xz = axis + position.xz*radius;
                pos = vec3(xz.x,mix(${bar ? '1.392,1.159+.057*cup[gl_InstanceID]' : '1.336,level-.003'},drop),xz.y);
                vec4 world = modelMatrix*vec4(pos,1.);
                pos = world.xyz;
                gl_Position=projectionMatrix*viewMatrix*world;
            }`,
            fragmentShader: `
            varying vec3 pos;
            varying float flow;
            void main() {
                vec3 n = normalize(cross(dFdx(pos),dFdy(pos)));
                vec3 ray = reflect(normalize(pos-cameraPosition),n);
                float gleam = exp(-19.*abs(ray.x-.6+flow*.21));
                vec3 color = vec3(.25,.053,.006)*(.73+flow*.32+ray.z*.29);
                gl_FragColor = vec4(color+gleam*vec3(.82,.56,.25),1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
        })
    );
    if (bar) jets.applyMatrix4(bar);
    return jets;
}

// The three extraction cups rise along the curved profile of the ceramic.
// The point of contact depresses the centre and sends ripples to the rim.
function cups(uniforms, bar) {
    const geometry = new THREE.InstancedBufferGeometry().copy(
        new THREE.RingGeometry(0.0001, 1, 40, 12).rotateX(-PI / 2)
    );
    geometry.instanceCount = 3;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.23, 0.23), 0.67);
    const surface = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader: `
            uniform vec3 pour,cup;
            uniform float seconds;
            varying vec3 samplePoint;
            varying vec2 coords;
            varying float current;
            void main(){
                int i=gl_InstanceID;
                float fill=cup[i];
                float r=length(position.xz);
                vec2 axis=vec2(float(i-1)*.55,.23);
                float radius=fill>0.? .028+.015*pow(fill,.44) : 0.;
                current=pour[i];
                float h=1.163+.056*fill+.002*smoothstep(.85,1.,r)
                    + current*(.0016*sin(r*21.-seconds*16.)-.009*exp(-r*13.));
                float a=fill*2.1+float(i)*2.12-r*current;
                coords=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xz;
                vec2 p=axis+position.xz*radius;
                samplePoint=(modelMatrix*vec4(p.x,h,p.y,1.)).xyz;
                gl_Position=projectionMatrix*viewMatrix*vec4(samplePoint,1.);
            }`,
            fragmentShader: `
            uniform sampler2D foam;
            varying vec2 coords;
            varying float current;
            varying vec3 samplePoint;
            void main(){
                vec3 cap=texture2D(foam,.49+coords*.47).rgb;
                float r=length(coords);
                vec3 n=normalize(cross(dFdx(samplePoint),dFdy(samplePoint)));
                vec3 view=reflect(normalize(samplePoint-cameraPosition),n);
                float glint=exp(-14.*abs(view.y-.42));
                vec3 color=vec3(.064,.011,.001)+cap*(.67+.4*smoothstep(.71,1.,r));
                color*=1.-current*.8*exp(-r*6.);
                color+=glint*vec3(.37,.29,.18);
                gl_FragColor=vec4(color,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
        })
    );
    surface.applyMatrix4(bar);
    return surface;
}

// One draw, with immutable particle seeds. Trajectories are evaluated from
// the playhead, never integrated from the previous frame.
function spray(uniforms, random, bar) {
    const geometry = new THREE.BufferGeometry();
    const seeds = new Float32Array(3 * 1310);
    for (let i = 0; i < seeds.length; i++) seeds[i] = random();
    geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 0.59);
    const spray = new THREE.Points(
        geometry,
        new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            vertexShader:
                waterline +
                `
            uniform float pixels, size, turn, residue, warmth, dose, fill, charge;
            uniform vec3 cup;
            varying float opacity, vapour;
            varying vec3 tint;
            void main() {
                float a = position.x*6.2832;
                float r = position.y;
                float z = position.z;
                float d, dy;
                vec2 p;
                opacity = 1.;
                vapour = 0.;
                tint = vec3(1.,.65,.21);
                if(position.x>1.) {
                    // Each cup releases steam after its own extraction.
                    float group = floor(position.x)-2.;
                    float age = fract(seconds*(.63+.21*r)+z);
                    float warm = cup[int(group)]*warmth;
                    a += sin(seconds*1.32+age*4.);
                    p = vec2((group-1.)*.55,.23) + (.012+.023*age)*vec2(cos(a),sin(a));
                    dy = 1.227 + .16*age;
                    d = .038+.059*age;
                    vapour = 1.;
                    tint = vec3(1.,.84,.69);
                    opacity = warm*.096*sin(age*3.1416);
                } else if(gl_VertexID < 570 && dose > 0.) {
                    float dt = fract(seconds*(4.1+z)+z+r);
                    p = vec2(cos(a),sin(a))*r*(.002+.005*dt);
                    dy = ${cell.punch}-(.046-charge)*dt*dt-heightAt(p);
                    d = .00008+.00022*z;
                    tint = vec3(1.42,1.18,.86);
                    opacity = dose;
                } else if(gl_VertexID < 570) {
                    // Granules spall off the tablet, kick up and entrain.
                    float age = (progress - .122 - z*.817)*5.7;
                    float dt = clamp(age,0.,.39);
                    float radius = .009*size + dt*(.026+.04*r);
                    a += 5.6*dt-turn;
                    p = radius * vec2(cos(a),sin(a));
                    dy = dt*(.142 + .21*r - 4.905*dt);
                    d = (.00018+.00036*r)*(.83+.43*residue);
                    opacity = step(.0,age)*(1.-smoothstep(.04,.09,age))*smoothstep(.13,.21,progress);
                    tint = vec3(1.45,1.04,.61);
                } else if(gl_VertexID < 850) {
                    // A ring of fine bubbles riding the outer circulation.
                    a -= seconds*.26*shear+turn;
                    p = (.038-.014*r*r) * vec2(cos(a),sin(a));
                    float age = fract(z + seconds*(.42+.25*r));
                    dy = .00014;
                    d = (.00021+.0011*z*z)*sin(age*3.1416);
                    tint = vec3(1.,.62,.18);
                    opacity = smoothstep(0.,.12,fill);
                } else if(gl_VertexID < 1170) {
                    // Short ballistic splashes at the two inlets.
                    float dt = fract(z + seconds*5.)*.104;
                    p = vec2((z<.5?-.021:.021),-.015) + (.001+.093*dt)*vec2(cos(a),sin(a));
                    dy = dt*(.19+.38*r-4.905*dt);
                    opacity = max(smoothstep(.44,.77,inlet),impact);
                    p = mix(p,vec2(cos(a),sin(a))*(.011+.142*dt),impact);
                    d = .00024+.00074*z;
                    tint = mix(vec3(.34,.075,.009),vec3(.99,.51,.16),z);
                } else {
                    float age = fract(z + seconds*(.45+.16*r));
                    // Narrow plumes unwind as they rise into the cool lid.
                    a = floor(a)*1.047-seconds*.39 - age + .26*sin(7.*age);
                    p = (.014+.014*r+.014*age*sin(a))*vec2(cos(a),sin(a));
                    dy = .147*age;
                    d = .014+.037*age;
                    opacity = warmth*fill*.113*sin(age*3.1416)*(1.-smoothstep(.6,1.,age));
                    tint = vec3(1.,.8,.56);
                    vapour = 1.;
                }
                float y = position.x>1. ? dy : heightAt(p)+dy;
                vec4 view = modelViewMatrix * vec4(p.x,y,p.y,1.);
                gl_Position = projectionMatrix * view;
                gl_PointSize = clamp(d*pixels*projectionMatrix[1][1]/(-2.*view.z),1.,128.);
                if(opacity<.001||dy<-.001) gl_Position = vec4(2.,2.,2.,1.);
            }`,
            fragmentShader: `
            varying float opacity, vapour;
            varying vec3 tint;
            void main() {
                vec2 p = gl_PointCoord*2.-1.;
                float r = dot(p,p);
                if(r>1.) discard;
                float rim = smoothstep(.38,.85,r);
                float spec = max(0.,1.-length(p+.31)*2.1);
                vec3 col = mix(tint*(.48+.51*rim)+spec,tint,vapour);
                float alpha = mix(1.-smoothstep(.66,1.,r),exp(-r*5.),vapour);
                gl_FragColor = vec4(col,opacity*alpha);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
        })
    );
    const steam = new THREE.Points(new THREE.BufferGeometry(), spray.material);
    const cups = seeds.slice(0, 3 * 132);
    for (let i = 0; i < 132; i++) cups[i * 3] += 2 + (i % 3);
    steam.geometry.setAttribute('position', new THREE.BufferAttribute(cups, 3));
    steam.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.38, 0.23), 0.69);
    steam.applyMatrix4(bar);
    return [spray, steam];
}

// Larger chips lift off the wetted edges, tumble and slow as the vortex
// carries them towards the rim. A batch's grit changes both their size and
// how many remain at the end of the simulated dissolution time.
function fragments(uniforms) {
    const shape = new THREE.InstancedBufferGeometry().copy(new THREE.IcosahedronGeometry(0.5, 0));
    shape.instanceCount = 148;
    shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.42, 0), 0.5);
    return new THREE.Mesh(
        shape,
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader:
                waterline +
                `
            uniform mat4 tablet;
            uniform float turn,residue;
            varying float light;
            varying vec3 pos;
            mat2 spin(float a) {
                float s=sin(a),c=cos(a);
                return mat2(c,s,-s,c);
            }
            void main(){
                float id = float(gl_InstanceID);
                vec3 seed=fract((id+.43)*vec3(.381966,.75488,.56984));
                float birth=.139+.746*seed.x;
                float age=max(0.,progress-birth);
                float spread=smoothstep(.0,.18,age);
                float theta=6.28318*seed.y + 1.5*age - turn - .24*shear*age;
                vec2 dir=vec2(cos(theta),sin(theta));
                vec3 start=(tablet*vec4(${scale.width / 2}*sign(dir.x),.007*seed.z-.0035,${scale.width / 2}*dir.y,1.)).xyz;
                float radius=.01+(.009+.017*seed.z)*smoothstep(0.,.44,age);
                vec2 p=mix(start.xz,dir*radius,spread);
                float y=heightAt(p);
                float bounce=.0025*seed.y*sin(spread*3.14159);
                float lift=mix(start.y,y,smoothstep(0.,.105,age))+bounce;
                float fleck=step(fract(id*.41649),residue*.44);
                float shrink=mix(1.,.38*fleck,smoothstep(.12,.285,age));
                float scale=(.00067+.00151*seed.z)*smoothstep(.0,.016,age)*shrink;
                vec3 chip=position*vec3(.79,1.19,.6);
                chip.xy=spin(7.*seed.x + 12.*age)*chip.xy;
                chip.yz=spin(theta)*chip.yz;
                pos=vec3(p.x,lift,p.y)+chip*scale;
                light=.62+.37*seed.y;
                gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
                if(scale<.00009) gl_Position=vec4(2.,2.,2.,1.);
            }
        `,
            fragmentShader: `
            varying float light;
            varying vec3 pos;
            void main(){
                vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
                float key=.68+.46*dot(n,vec3(-.48,.71,.54));
                gl_FragColor=vec4(vec3(1.36,1.04,.65)*key*light,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
        })
    );
}

export function createApparatus(scene, sample, screen, parts) {
    const { bar, random } = parts;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const uniforms = {};
    for (const key of [
        'level',
        'clearance',
        'seconds',
        'shear',
        'impact',
        'inlet',
        'progress',
        'pixels',
        'turn',
        'warmth',
        'dose',
        'fill',
        'charge',
        'residue',
        'size',
        'milk',
    ]) {
        uniforms[key] = { value: 0 };
    }
    const run = { cup: new Float32Array(3), pour: new Float32Array(3), pump: new Float32Array(3) };
    uniforms.cup = { value: run.cup };
    uniforms.pour = { value: run.pour };
    uniforms.tablet = { value: sample.matrix };
    const chips = fragments(uniforms);
    scene.add(chips);
    const jets = streams(uniforms),
        spouts = streams(uniforms, bar);
    const liquid = brew(uniforms);
    scene.add(liquid, ...spray(uniforms, random, bar), jets, spouts, cups(uniforms, bar));
    const drive = instruments(scene, parts);
    let history = [],
        experiment,
        replay = null,
        selected,
        lastScreen;
    function setExperiment(data) {
        experiment = data.currentExperiment;
        history = data.batchResults || [];

        lastScreen = null;
    }
    function inspect(fraction, batch) {
        replay = fraction;
        selected = fraction === null ? null : batch;
    }
    // A wet, porous edge advances through the actual mesh. Keep the grain
    // fixed to the specimen even as the piece turns over in the vortex.
    function bindSample(node) {
        node.traverse(mesh => {
            if (!mesh.isMesh) return;
            mesh.material.onBeforeCompile = shader => {
                shader.uniforms.brewLevel = uniforms.level;
                shader.uniforms.dissolution = uniforms.progress;
                shader.vertexShader =
                    'varying vec3 chip; varying float elevation;\n' +
                    shader.vertexShader.replace(
                        '#include <project_vertex>',
                        `
                    chip = transformed * ${mesh === node ? 2 / scale.width : '1.0'};
                    elevation = (modelMatrix * vec4(transformed,1.)).y;
                    #include <project_vertex>`
                    );
                shader.fragmentShader =
                    'varying vec3 chip; varying float elevation; uniform float brewLevel,dissolution;\n' +
                    shader.fragmentShader.replace(
                        '#include <color_fragment>',
                        `
                    #include <color_fragment>
                    float grit = .5+.5*sin(34.*chip.y+sin(63.*chip.x))*sin(79.*chip.x + 39.*chip.z);
                    float pores = .5+.5*sin(178.*chip.x + 39.*chip.z+sin(193.*chip.y))*cos(117.*chip.y);
                    // Suppress high frequencies below one pixel on a distant sample.
                    float footprint = length(fwidth(chip));
                    pores = mix(pores,.5,smoothstep(.009,.029,footprint));
                    grit = mix(grit,.5,smoothstep(.03,.08,footprint));
                    float wetness = smoothstep(.11,.56,dissolution);
                    diffuseColor.rgb *= (1.+(pores-.5)*.41)*mix(vec3(1.),vec3(.9,.66,.38),wetness*grit);
                    float wet = elevation - brewLevel - .0013*grit;
                    float edge = wet + .0074 - wetness*(.0034*grit+.0019*pores);
                    if(edge<0.) discard;
                    diffuseColor.rgb *= mix(vec3(.46,.17,.04),vec3(1.),smoothstep(-.0045,.0038,wet+.0012*pores));
                    `
                    );
            };
        });
    }
    // Every channel is a pure function of the run clock. Entering halfway
    // through a trial, reversing a replay, or pausing has the same result.
    const sound = { inlet: 0, stir: 0, impact: 0, manual: false, press: 0, scan: 0, x: 0, z: 0 };
    // Reduced motion shows a representative still for each stage, including
    // the finished readout. Explicitly scrubbing a replay remains available.
    const still = { press: 0.88, release: 0.49, mix: 0.28, analyse: 0.69 };
    function update(time, renderer, cue) {
        const pilot = cue?.pilot;
        const cycle = pilot && movement(pilot);
        const manual = replay !== null;
        const batch = selected || (cue?.batch?.batchId ? cue.batch : history[0]);
        const trial = cue?.trial || experiment?.trial;
        const stage = manual ? 'replay' : trial?.stage || 'brief';
        // Warm the shared cup and vessel texture during compaction. Before
        // then the live floor is dry. The archive can open on any frame.
        if (!uniforms.foam.value && (!pilot || pilot.active === 'press' || pilot.completed >= 3)) {
            loadCrema(uniforms);
        }
        const frozen = motion.matches && !manual && !pilot;
        const phase = clamp(
            manual ? replay : frozen ? (still[stage] ?? 0.56) : (cue?.phase ?? 0),
            0,
            1
        );
        const temperature = batch?.temperatureC ?? 78;
        const rpm = batch?.stirRateRpm ?? 580;
        const load = batch?.compressionKpa ?? 22;
        const duration = batch?.seconds ?? 7.6;
        const s = manual
            ? phase * duration
            : frozen
              ? (cue?.tick ?? 0) * (cue?.duration ?? 8.5)
              : time;
        const reference = stage === 'brief';
        // The pilot can walk away between operations. Retain the compressed
        // block while coffee is drawn and leave the reader full after testing.
        const brewTime = stage === 'brew' ? phase : pilot && pilot.completed < 4 ? 0 : 1;
        const prepare = stage === 'press' ? phase : !pilot && stage === 'brew' ? 0 : 1;
        const drop = manual
            ? clamp(phase / 0.18, 0, 1)
            : stage === 'release'
              ? phase
              : stage === 'mix' || stage === 'analyse' || stage === 'taste' || stage === 'decide'
                ? 1
                : 0;
        // The pilot clock starts on contact, even while the jaws retract.
        // The original slider and timeline keep their own playback rates.
        const dissolve = manual
            ? clamp((phase - 0.18) / 0.82, 0, 1)
            : pilot
              ? clamp(pilot.wet / duration, 0, 1)
              : stage === 'mix'
                ? clamp((phase * (cue?.duration || 8.5)) / duration, 0, 1)
                : stage === 'analyse' || stage === 'taste' || stage === 'decide'
                  ? 1
                  : 0;
        const read = stage === 'analyse' ? phase : stage === 'taste' || stage === 'decide' ? 1 : 0;
        const p = 0.128 * smoothstep(drop, pilot ? 0.48 : 0.41, 1) + 0.872 * dissolve;
        const impact = pilot
            ? pulse(pilot.wet, 0, 0.034, 0.105, 0.32)
            : pulse(drop, 0.412, 0.47, 0.5, 0.65);
        const stir = pilot
            ? rpm > 0
                ? pulse(pilot.wet, 0, 0.7, 13.5, 15)
                : 0
            : pulse(dissolve, 0, 0.16, 0.71, 1);
        const inlet =
            cycle?.pour ?? (!cue && !manual ? 0.68 : pulse(brewTime, 0.24, 0.29, 0.89, 0.94));
        const fill = cycle?.fill ?? smoothstep(brewTime, 0.21, 0.928);
        liquid.visible = !pilot || fill > 0;
        const aliquot = cycle?.aliquot ?? smoothstep(read, 0.39, 0.548);
        const level = cell.bottom + scale.depth * fill - cell.drawdown * (cycle?.draws ?? aliquot);
        const solid = pilot && drop >= 0.48 ? pilot.sample?.solid : undefined;
        const erosion = solid == null ? smoothstep(dissolve, 0, 1) : 1 - solid;
        // The model reports a mass fraction. At constant bulk density the
        // linear dimension follows its cube root, including at zero rpm.
        const size = Math.max(0.001, solid == null ? Math.sqrt(1 - erosion) : Math.cbrt(solid));

        run.pilot = !!pilot;
        run.stage = stage;
        run.phase = phase;
        run.time = s;
        // The ram returns before the side cheeks move out. The two
        // support leaves stay in contact until the release interval.
        run.release = 1 - smoothstep(prepare, 0.01, 0.095) + smoothstep(drop, 0.31, 0.354);
        run.open = 1 - pulse(prepare, 0.015, 0.11, 0.82, 0.96);
        run.feed = cycle?.die ?? smoothstep(prepare, 0.095, 0.368);
        run.press = cycle?.squeeze ?? smoothstep(prepare, 0.391, 0.605 - 0.006 * (load - 20));
        run.powderDepth = run.feed * lerp(cell.loose, scale.thickness, run.press);
        const squeeze = cycle?.pressure ?? run.press * (1 - smoothstep(prepare, 0.63, 0.818));
        const close = cycle?.closed ?? pulse(prepare, 0.37, 0.391, 0.63, 0.818);
        run.ram =
            lerp(cell.punch, cell.seat + cell.loose, close) +
            (scale.thickness - cell.loose) * squeeze;
        run.sweep =
            cycle?.sweep ?? smoothstep(read, 0.035, 0.327) * (1 - smoothstep(read, 0.893, 0.989));
        run.probe = cycle?.probe ?? pulse(read, 0.31, 0.39, 0.54, 0.68);
        run.aliquot = aliquot;
        run.scan = cycle?.scan ?? pulse(read, 0.375, 0.43, 0.832, 0.87);
        run.scanHeight =
            cycle?.scanHeight ?? 0.5 - 0.5 * cos(4 * PI * smoothstep(read, 0.39, 0.842));
        for (let i = 0; i < 3; i++) {
            const side = Math.abs(i - 1);
            // The pilot extracts a single reference cup. The archive
            // still prepares all three cups for its tasting flight.
            if (pilot && side) {
                run.pump[i] = run.pour[i] = run.cup[i] = 0;
                continue;
            }
            const a = 0.106 + 0.066 * side,
                b = 0.851 - 0.158 * side;
            run.pump[i] = pulse(brewTime, a - 0.051, a + 0.026, b, b + 0.088);
            run.pour[i] = pulse(brewTime, a, a + 0.043, b - 0.03, b);
            run.cup[i] = smoothstep(brewTime, a, b);
        }

        // The split leaves separate before the sample falls. Gravity carries
        // it into the crema, followed by a damped rebound and a rolling orbit.
        const flight = clamp((drop - 0.354) / 0.126, 0, 1);
        const wet = pilot ? pilot.wet : dissolve * duration;
        const released = smoothstep(wet, 0, 0.15);
        const spin = rpm / 580;
        const orbit = pilot ? wet * rpm * 0.004 : dissolve * spin * 7.2;
        const current = stir * Math.min(1, spin);
        const offset = 0.012 * current;
        sample.position.set(
            offset * sin(orbit),
            specimenHeight(flight, wet, size, current),
            offset * cos(orbit)
        );
        sample.scale.setScalar(size);
        sample.visible = run.press >= 0.997 && size > 0.012;
        sample.rotation.set(
            -0.075 * released - 0.23 * current,
            cell.angle + 0.097 * released + erosion * spin * 3.87,
            0.038 * released + 0.19 * current * cos(orbit * 1.45)
        );
        sample.updateMatrix();
        chips.visible = p > 0.139;
        uniforms.level.value = level;
        uniforms.clearance.value = Math.max(
            0,
            sample.position.y - (scale.thickness * size) / 2 - level
        );
        uniforms.fill.value = fill;
        uniforms.warmth.value = clamp((temperature - 49) / 29, 0.25, 1.2);
        uniforms.dose.value = pulse(
            prepare,
            pilot ? 0.174 : 0.093,
            pilot ? 0.19 : 0.113,
            0.329,
            0.37
        );
        uniforms.charge.value = run.powderDepth;
        uniforms.residue.value = pilot
            ? clamp((pilot.sample?.residue ?? 0) / 420, 0, 1)
            : clamp((batch?.grit ?? 30) / 60, 0, 1);
        uniforms.progress.value = p;
        uniforms.size.value = sample.visible ? size : 0;
        uniforms.seconds.value = s;
        uniforms.turn.value = cycle?.turn ?? spin * 9.1 * erosion;
        uniforms.shear.value = 0.18 * inlet + 0.11 * impact + 0.8 * current;
        uniforms.impact.value = impact;
        uniforms.inlet.value = inlet;
        jets.visible = inlet > 0.01;
        spouts.visible = run.pour[1] > 0.001;
        uniforms.milk.value = 0.4 * erosion;
        uniforms.pixels.value = renderer.domElement.height;
        drive(run);

        sound.inlet = Math.max(inlet, run.pour[1]);
        sound.stir = clamp(stir * spin, 0, 1);
        sound.impact = impact;
        sound.press = pulse(prepare, 0.33, 0.45, 0.59, 0.667);
        sound.scan = run.scan;
        sound.manual = manual;
        const barWeight = stage === 'brew' ? 1 - smoothstep(phase, 0.47, 0.68) : 0;
        sound.x = stage === 'analyse' ? 5.93 : 0;
        sound.z = stage === 'analyse' ? -2.78 : -4.99 * barWeight;
        if (frozen) sound.inlet = sound.stir = sound.impact = sound.press = sound.scan = 0;

        if (pilot) {
            // Reading changes are quantised to keep texture uploads below
            // instrument refresh rate, independent of the display refresh.
            const readerStatus = !pilot.active
                ? 'READY'
                : !cycle.aliquot
                  ? 'ALIGNING'
                  : !cycle.scanHeight
                    ? 'SAMPLING'
                    : cycle.scan
                      ? 'SCANNING'
                      : 'READ';
            const key = [
                readerStatus,
                pilot.run,
                pilot.active,
                pilot.completed,
                Math.floor(pilot.phase * 20),
                pilot.settings.grain,
                pilot.settings.blend,
                pilot.settings.press,
                pilot.settings.heat,
                pilot.settings.stir,
            ].join('/');
            if (lastScreen !== key) {
                lastScreen = key;
                pilotDisplay(screen, pilot, readerStatus);
            }
            return;
        }
        const step = frozen ? 8 : Math.floor(phase * 8);
        const key = stage + step + batch?.batchId;
        if (lastScreen !== key) {
            // Scrubbing the current cup cannot reveal later measurements.
            const reviewed =
                reference || batch?.decision || (manual && batch?.batchId !== history[0]?.batchId);
            const measured = reviewed ? 7 : (trial?.beat ?? stages.indexOf(trial?.stage));
            display(screen, batch, stage, step, measured, history);
            lastScreen = key;
        }
    }
    return { update, inspect, setExperiment, bindSample, sound };
}

function pulse(t, a, b, c, d) {
    return smoothstep(t, a, b) * (1 - smoothstep(t, c, d));
}

// The instrument network shares one screen texture. Eight discrete states
// per beat avoid per-frame GPU uploads. Results appear in measurement order.
const stages = ['brief', 'brew', 'press', 'release', 'mix', 'analyse', 'taste', 'decide'];
function display(texture, batch, stage, step, measured, history) {
    const ctx = texture.image.getContext('2d');
    const idx = stages.indexOf(stage);
    const hot = '#ff4b22',
        apricot = '#ffb675',
        white = '#fff7ec';
    function text(value, x, y, size, tint = white, width = 470) {
        ctx.fillStyle = tint;
        ctx.font = 'bold ' + size + 'px monospace';
        ctx.fillText(value, x, y, width);
    }
    const ready = measured === 7 || stage === 'replay' || step >= 6;
    const { temperatureC, compressionKpa, stirRateRpm, seconds, grit, taste } = batch || {};
    const pressure = compressionKpa ? compressionKpa + ' kPa' : 'PRESS';
    const temperature = temperatureC ? temperatureC + ' °C' : 'BREW';
    const rpm = stirRateRpm ? stirRateRpm + ' rpm' : 'STIR';
    const title = {
        brief: 'REFERENCE',
        brew: 'EXTRACTION',
        press: 'COMPRESSION',
        release: 'RELEASE',
        mix: 'DISPERSION',
        analyse: 'OPTICAL SCAN',
        taste: 'SENSORY',
        decide: 'RESULT',
        replay: 'REPLAY',
    };
    const number = {
        brief: temperature,
        brew: temperature,
        press: pressure,
        release: step >= 4 ? 'IN CUP' : 'HOLD',
        mix: rpm,
        analyse: ready ? grit + ' / 100' : 'SCANNING',
        taste: ready ? taste + ' / 100' : 'TASTING',
        decide: (batch?.name || 'RESULT').toUpperCase(),
        replay: measured >= 4 ? seconds + ' s' : 'PREVIEW',
    };
    ctx.fillStyle = '#101013';
    ctx.fillRect(0, 0, 512, 290);
    text('FUSE  /  SIM', 19, 37, 26, hot);
    text(batch?.batchId || 'LAB', 395, 37, 26);
    for (let i = 1; i <= 7; i++) {
        ctx.fillStyle = i === idx ? hot : i < idx ? apricot : '#423735';
        ctx.fillRect(19 + 68 * (i - 1), 55, 62, 5);
    }
    text(title[stage], 19, 100, 27, apricot);
    const compare =
        stage === 'decide' && history.find(entry => entry.batchId === batch?.comparisonBatchId);
    if (compare) {
        text('vs ' + compare.batchId, 344, 100, 25, white, 149);
    }
    text(number[stage], 17, 170, stage === 'decide' ? 52 : 70);
    const metrics = [
        ['TIME', seconds + ' s'],
        ['GRIT', grit],
        ['TASTE', taste],
    ];
    metrics.forEach(([name, n], i) => {
        const x = 19 + i * 163;
        text(name, x, 213, 21, apricot);
        if (compare) {
            const key = ['seconds', 'grit', 'taste'][i];
            const delta = Math.round((batch[key] - compare[key]) * 10) / 10;
            text((delta > 0 ? '+' : '') + delta, x + 82, 213, 20, white, 70);
        }
        const shown = batch && (measured > 4 + i || (measured === 4 + i && ready));
        text(shown ? n : '—', x, 253, 34);
    });
    ctx.fillStyle = hot;
    ctx.fillRect(19, 274, (474 * (step + 1)) / 9, 4);
    texture.needsUpdate = true;
}

// The pilot measures disappearance of the core and residue after fifteen
// seconds. Neither taste scores nor forecasts belong on a live instrument.
function pilotDisplay(texture, state, readerStatus) {
    const ctx = texture.image.getContext('2d');
    const { active, completed, run, phase, settings, sample, result } = state;
    const stage = ['grain', 'blend', 'press', 'heat', 'stir', 'assay'][completed];
    const tested = completed === 6;
    const caption = {
        grain: ['PARTICLE SIZE', settings.grain + ' µm'],
        blend: ['DRY BLEND', settings.blend + ' s'],
        press: ['COMPRESSION', settings.press + ' MPa'],
        heat: ['TEMPERATURE', settings.heat + ' °C'],
        stir: ['STIRRER', settings.stir + ' rpm'],
        assay: ['RESIDUE', readerStatus],
    }[stage] ?? ['RESIDUE', result?.residue + ' mg'];
    const text = (value, x, y, size, tint = '#fff6e6') => {
        ctx.fillStyle = tint;
        ctx.font = 'bold ' + size + 'px monospace';
        ctx.fillText(value, x, y, 470);
    };
    ctx.fillStyle = '#110f0f';
    ctx.fillRect(0, 0, 512, 290);
    text('FUSE  /  SIM', 19, 38, 26, '#ff4b22');
    text('B' + String(run).padStart(3, '0'), 400, 38, 26);
    text(caption[0], 19, 94, 27, '#ffb675');
    text(caption[1], 18, 166, 68);
    text(tested ? 'BREAKUP' : 'BATCH', 19, 213, 21, '#ffb675');
    text(tested ? result?.seconds + ' s' : Math.min(6, completed + 1) + ' / 6', 19, 250, 33);
    text('CUP', 300, 213, 21, '#ffb675');
    text(completed >= 4 && sample ? sample.temperature + ' °C' : '—', 300, 250, 33);
    ctx.fillStyle = '#ff4b22';
    ctx.fillRect(19, 272, (474 * (completed + (active ? phase : 0))) / 6, 4);
    texture.needsUpdate = true;
}
