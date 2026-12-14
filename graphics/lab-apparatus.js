import * as THREE from 'three';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const { sin, cos, PI } = Math;

// Use one continuous, indexed surface for the wall, meniscus and vortex.
// The physical displacements and all the suspended particles sample this
// same waterline, including when the visitor scrubs backwards.
const waterline = `
    uniform float level, seconds, shear, impact, inlet, progress;
    float heightAt(vec2 p) {
        float r = length(p);
        float jet = length(vec2(abs(p.x)-.31, p.y+.09));
        float wave = .004*sin(24.*r - seconds*5. + p.x*9.)
                   + .0025*sin(p.y*42. + p.x*11. + seconds*6.);
        wave += .011*impact*sin(52.*r - progress*94.);
        wave += .012*inlet*exp(-jet*10.)*sin(94.*jet-seconds*19.);
        float roll = .081*shear/(1. + 82.*r*r);
        return level - roll + wave + .013*smoothstep(.43,.449,r);
    }
`;

function brew(uniforms) {
    const profile = [new THREE.Vector2(0.449, 0)];
    for (let i = 32; i >= 0; i--) profile.push(new THREE.Vector2((0.449 * i) / 32, 1));
    const shape = new THREE.LatheGeometry(profile, 80);
    shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.36, 0), 0.54);
    const texture = new THREE.TextureLoader().load(
        '/assets/science/crema-720.webp',
        () => (uniforms.loaded.value = 1)
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    uniforms.foam = { value: texture };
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
                pos = vec3(position.x, mix(1.195,top,position.y), position.z);
                depth = top-pos.y;
                slope = vec3(top-heightAt(position.xz+vec2(.004,0.)),.004,
                             top-heightAt(position.xz+vec2(0.,.004)));
                gl_Position = projectionMatrix * modelViewMatrix * vec4(pos,1.);
            }`,
            fragmentShader: `
            uniform sampler2D foam;
            uniform float loaded, seconds, shear, progress, milk, size;
            varying vec3 pos;
            varying float depth;
            varying vec3 slope;
            void main() {
                float r = length(pos.xz);
                // Advect the inner folds faster than the perimeter. A second
                // current folds crema back into the darker body at the rim.
                float angle = .63*seconds + .39*sin(seconds*1.8 - 14.*r)
                             + shear*(1.-r)*3.7;
                vec2 dir = vec2(sin(angle),cos(angle));
                vec2 uv = mat2(dir.y,dir.x,-dir.x,dir.y) * pos.xz;
                vec3 cream = mix(vec3(.45,.14,.036),texture2D(foam,vec2(.49,.53)+uv).rgb,loaded);
                float grains = texture2D(foam,uv*2.6 + depth + .06*seconds).r;
                // The side wall sees the return current in cross section.
                // Feed a slower, descending layer into the faster surface.
                vec2 wall = vec2(atan(uv.x,uv.y)*.31831, depth*2.7);
                wall.y += .031*sin(16.*wall.x + seconds) - seconds*.142;
                float streak = texture2D(foam,wall + .014*grains).r;
                float collar = .009+.015*streak+.01*grains;
                float froth = 1. - smoothstep(collar-.007,collar+.006,depth);
                float glow = exp(-depth*19.) + .89*exp(-max(0.,pos.y-1.195)*34.);
                vec3 body = vec3(.018,.004,.001)+vec3(.27,.047,.004)*glow*(.41+.8*streak);
                body += vec3(.18,.059,.014)*milk*(.36+.94*streak);
                body += vec3(.13,.066,.018)*smoothstep(.69,.97,streak)*glow;
                vec3 cap = cream*vec3(1.05,1.17,1.16)+vec3(.16,.08,.021)*grains;
                cap += (milk*.21 + .32*smoothstep(.388,.448,r)) * vec3(1.,.65,.25)*grains;
                cap *= 1.-.57*size*exp(-44.*r*r);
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
function streams(uniforms) {
    const geometry = new THREE.InstancedBufferGeometry().copy(
        new THREE.CylinderGeometry(1, 1, 1, 10, 30, true)
    );
    geometry.instanceCount = 2;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.55, 0), 0.48);
    return new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader: `
            uniform float level,inlet,seconds;
            varying vec3 pos;
            varying float flow;
            void main(){
                float signX = gl_InstanceID == 0 ? -1. : 1.;
                float drop = (.5-position.y)*smoothstep(0.,.46,inlet);
                float t = seconds*14. + signX*8. - 13.*sqrt(drop+.14);
                flow = .65*sin(3.*t) + .35*sin(4.7*t);
                vec2 axis = vec2(signX*.31,-.09);
                axis += .0035*drop*vec2(sin(t),cos(1.7*t));
                float radius = .016*inlet*(1.+.12*flow)/sqrt(1.+2.8*drop);
                vec2 xz = axis + position.xz*radius;
                pos = vec3(xz.x,mix(1.747,level-.035,drop),xz.y);
                gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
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
            uniform float pixels, size, phase, residue;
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
                    float pressure = fract(phase+.73+.24*group);
                    float warm = smoothstep(.11,.31,pressure)*(1.-smoothstep(.62,1.,pressure));
                    a += sin(seconds*1.32+age*4.);
                    p = vec2((group-1.)*.55,.23) + (.018+.036*age)*vec2(cos(a),sin(a));
                    dy = 1.28 + .186*age;
                    d = .038+.059*age;
                    vapour = 1.;
                    tint = vec3(1.,.84,.69);
                    opacity = warm*.096*sin(age*3.1416);
                } else if(gl_VertexID < 570) {
                    // Granules spall off the tablet, kick up and entrain.
                    float age = (progress - .084 - z*.784)*5.7;
                    float dt = clamp(age,0.,.39);
                    float radius = .098*size + dt*(.42+.54*r);
                    a += 5.6*dt;
                    p = radius * vec2(cos(a),sin(a));
                    dy = dt*(.86 + .93*r - 4.905*dt);
                    d = (.0035+.008*r)*(.83+.43*residue);
                    opacity = step(.0,age)*(1.-smoothstep(.25,.39,age));
                    tint = vec3(1.45,1.04,.61);
                } else if(gl_VertexID < 850) {
                    // A ring of fine bubbles riding the outer circulation.
                    a -= seconds*.66;
                    p = (.45-.19*r*r-.005) * vec2(cos(a),sin(a));
                    float age = fract(z + seconds*(.42+.25*r));
                    dy = .002;
                    d = (.003+.016*z*z)*sin(age*3.1416);
                    tint = vec3(1.,.62,.18);
                } else if(gl_VertexID < 1170) {
                    // Short ballistic splashes at the two inlets.
                    float dt = fract(z + seconds*3.2)*.31;
                    p = vec2((z<.5?-.31:.31),-.09) + (.012+.39*dt)*vec2(cos(a),sin(a));
                    dy = dt*(.78+1.07*r-4.905*dt);
                    opacity = smoothstep(.44,.77,inlet);
                    d = .002+.007*z;
                    tint = mix(vec3(.34,.075,.009),vec3(.99,.51,.16),z);
                } else {
                    float age = fract(z + seconds*(.45+.16*r));
                    // Narrow plumes unwind as they rise into the cool lid.
                    a = floor(a)*1.047-seconds*.39 - age + .26*sin(7.*age);
                    p = (.21+.083*r+.056*age*sin(a))*vec2(cos(a),sin(a));
                    dy = .33*age;
                    d = .044+.128*age;
                    opacity = .113*sin(age*3.1416)*(1.-smoothstep(.6,1.,age));
                    tint = vec3(1.,.8,.56);
                    vapour = 1.;
                }
                float y = position.x>1. ? dy : heightAt(p)+dy;
                vec4 view = modelViewMatrix * vec4(p.x,y,p.y,1.);
                gl_Position = projectionMatrix * view;
                gl_PointSize = clamp(d*pixels*projectionMatrix[1][1]/(-2.*view.z),1.,128.);
                if(opacity<.001||dy<-.02) gl_Position = vec4(2.,2.,2.,1.);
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

// The chamber, pressure gauges, feed lines and two sampling heads share
// a single moving batch. Matrices are in each instrument's own coordinates.
function controls(scene, bar, scanners) {
    const rods = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
        new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.24 }),
        32
    );
    const part = new THREE.Object3D();
    const color = new THREE.Color();
    rods.frustumCulled = false;
    rods.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(rods);
    let count,
        first = true;
    function shaft(base, tint, x, y, z, width, height, angle = 0, axis = 0) {
        part.position.set(x, y, z);
        part.rotation.set(0, axis, angle, 'YXZ');
        part.scale.set(width, height, width);
        part.updateMatrix();
        if (base) part.matrix.premultiply(base);
        if (first) rods.setColorAt(count, color.setHex(tint));
        rods.setMatrixAt(count++, part.matrix);
    }
    return (s, phase, grip, tick, lead) => {
        count = 0;
        const chrome = 0xe7d7cd,
            copper = 0xd49960;
        shaft(null, chrome, 0, (1.806 + grip) / 2, 0, 0.032, 1.806 - grip);
        shaft(null, copper, 0, grip, 0, 0.084, 0.021);
        shaft(null, 0x231815, 0, grip - 0.013, 0, 0.065, 0.01);
        // Pressure leads each pour; alternate the group heads.
        for (let j = 0; j < 3; j++) {
            const x = (j - 1) * 0.55;
            const p = (phase + 0.73 + j * 0.24) % 1;
            const pressure = smoothstep(p, 0.025, 0.13) * (1 - smoothstep(p, 0.55, 0.69));
            const pour = smoothstep(p, 0.1, 0.16) * (1 - smoothstep(p, 0.52, 0.59));
            const theta = 1.91 - pressure * (3.17 + 0.04 * sin(s * 14));
            shaft(
                bar,
                0xe12b11,
                x - 0.027 * sin(theta),
                1.779 + 0.027 * cos(theta),
                0.46,
                0.009,
                0.065,
                theta
            );
            shaft(
                bar,
                0xae5015,
                x,
                1.396 - 0.064 * pour,
                0.23,
                0.001 + 0.01 * pour,
                0.001 + 0.128 * pour
            );
        }
        // Index one vial at a time. The probe must clear the caps before
        // the arm rotates. The receiver takes its sample half a beat later.
        scanners.forEach((basis, i) => {
            const cycle = (phase + 0.42 * i + (lead === 'mira' ? 0.14 : 0)) * 4;
            const p = cycle % 1;
            const angle = PI * 0.25 * (Math.floor(cycle) + tick * 4 + smoothstep(p, 0.03, 0.46));
            const reach = 0.084 * smoothstep(p, 0.47, 0.67) * (1 - smoothstep(p, 0.81, 0.97));
            const x = cos(angle) * 0.17,
                z = -sin(angle) * 0.17;
            shaft(basis, copper, 0, 0.557, 0, 0.102, 0.043);
            shaft(basis, chrome, x / 2, 0.56, z / 2, 0.036, 0.17, PI / 2, angle);
            shaft(basis, 0x2d2421, x, 0.55, z, 0.065, 0.084);
            shaft(basis, copper, x, 0.512 - reach / 2, z, 0.028, 0.025 + reach);
            shaft(basis, chrome, x, 0.489 - reach * 0.65, z, 0.012, 0.031);
        });
        rods.count = count;
        rods.instanceMatrix.needsUpdate = true;
        first = false;
    };
}

// Local graphics on the equipment are simulator readouts only. All monitors
// use this one texture; upload it only on a handoff or a stage/batch change.
function display(texture, batch, history, stage, source, destination) {
    const ctx = texture.image.getContext('2d');
    const amber = '#ffb465',
        white = '#fff4dc',
        orange = '#ff4722';
    function text(value, x, y, pt, color = white, max = 480) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + pt + 'px monospace';
        ctx.fillText(value, x, y, max);
    }
    ctx.fillStyle = '#141419';
    ctx.fillRect(0, 0, 512, 290);
    text('FUSE  /  SIM', 20, 42, 30, orange);
    text(batch?.batchId || 'LAB', 395, 42, 30);
    text(stage, 20, 101, 46);
    text(source + '  →  ' + destination, 20, 141, 24, amber);
    for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#352b2a';
        ctx.fillRect(20, 169 + i * 38, 238, 2);
    }
    // Most recent six simulated dissolution times, oldest at left.
    ctx.beginPath();
    history.forEach(({ seconds }, i) => {
        const x = 236 - i * 41,
            y = 251 - seconds * 8;
        ctx.fillStyle = amber;
        ctx.fillRect(x - 5, y - 5, 10, 10);
        ctx.lineTo(x, y);
    });
    ctx.lineWidth = 4;
    ctx.strokeStyle = orange;
    ctx.stroke();
    if (batch) {
        text(batch.seconds + ' s', 311, 191, 38, white, 184);
        text('GRIT  ' + batch.grit, 311, 226, 23, amber);
        text('TASTE ' + batch.taste, 311, 258, 23, amber);
    }
    ctx.fillStyle = orange;
    ctx.fillRect(20, 272, 472, 5);
    texture.needsUpdate = true;
}

export function createApparatus(scene, sample, screen, { bar, scanners, random }) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const uniforms = {};
    for (const key of [
        'level',
        'seconds',
        'shear',
        'impact',
        'inlet',
        'progress',
        'pixels',
        'phase',
        'residue',
        'size',
        'milk',
    ]) {
        uniforms[key] = { value: 0 };
    }
    const jets = streams(uniforms);
    scene.add(brew(uniforms), ...spray(uniforms, random, bar), jets);
    const drive = controls(scene, bar, scanners);
    let history = [],
        experiment,
        replay = null,
        selected,
        lastScreen,
        step = 0;
    function setExperiment(data) {
        experiment = data.currentExperiment;
        history = data.batchResults || [];
        step = data.labClock;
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
                    chip = position;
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
                    float wet = elevation - brewLevel - .013*grit;
                    float edge = wet + .058 - .027*grit*smoothstep(.24,.75,dissolution);
                    if(edge<0.) discard;
                    diffuseColor.rgb *= mix(vec3(.46,.17,.04),vec3(1.),smoothstep(-.012,.036,wet));
                    `
                    );
            };
        });
    }
    // Share the actual valve and vortex envelopes with the optional spatial audio.
    const sound = { inlet: 0, stir: 0, impact: 0, manual: false };
    function update(time, renderer, cue) {
        const manual = replay !== null;
        const live = cue && !manual && !motion.matches;
        const batch = selected || history[0];
        const phase = live ? clamp(cue.phase, 0, 1) : 0;
        const p = manual ? clamp(replay, 0, 1) : clamp((phase - 0.2) / 0.665, 0, 1);
        const s = manual ? p * (batch?.seconds || 7) : time;
        const restore = smoothstep(phase, 0.86, 0.99);
        const mix = smoothstep(p, 0.07, 0.94);
        const impact = smoothstep(p, 0.068, 0.11) * (1 - smoothstep(p, 0.14, 0.34));
        const stir = smoothstep(p, 0.05, 0.46) * (1 - smoothstep(p, 0.62, 1));
        const inlet = live
            ? smoothstep(phase, 0, 0.046) * (1 - smoothstep(phase, 0.23, 0.3))
            : manual
              ? 1 - smoothstep(p, 0, 0.128)
              : 0.65;
        sound.inlet = inlet;
        sound.stir = stir;
        sound.impact = impact;
        sound.manual = manual;
        const fill = live ? smoothstep(phase, 0, 0.24) * (1 - smoothstep(phase, 0.78, 0.98)) : 1;
        const level = 1.344 + 0.079 * fill;
        const size = Math.max(0.001, Math.sqrt(1 - mix), restore);
        const held = 1.623;
        const lowered = smoothstep(p, 0.02, 0.111);
        const released = smoothstep(p, 0.065, 0.15);
        sample.position.y =
            lerp(held, level + 0.069 - 0.167 * mix, lowered * (1 - restore)) +
            0.009 * sin(23 * p) * stir;
        sample.scale.setScalar(size);
        sample.visible = size > 0.012;
        sample.rotation.set(
            -0.1 * released - 0.57 * stir,
            0.38 + 0.16 * sin(s * 1.23) + mix * mix * PI * 1.6,
            0.34 * stir * cos(p * 14)
        );
        if (phase > 0.86) {
            sample.position.y = lerp(1.772, held, restore);
            sample.rotation.set(0, 0.38 + 0.16 * sin(s * 1.23), 0);
        }
        const grip = Math.min(
            1.786,
            lerp(sample.position.y + 0.127 * size, 1.786, phase > 0.86 ? 0 : released)
        );
        uniforms.level.value = level;
        uniforms.phase.value = manual ? p : phase;
        uniforms.residue.value = clamp((batch?.grit ?? 30) / 60, 0, 1);
        uniforms.progress.value = p;
        uniforms.size.value = size;
        uniforms.seconds.value = s;
        uniforms.shear.value = 0.26 + 0.72 * stir;
        uniforms.impact.value = impact;
        uniforms.inlet.value = inlet;
        jets.visible = inlet > 0.01;
        uniforms.milk.value =
            (experiment?.stationId === 'sensory' && !manual ? 0.76 : 0) + 0.4 * mix * (1 - restore);
        uniforms.pixels.value = renderer.domElement.height;
        const lead = cue?.lead || experiment?.leadAgentId;
        drive(s, manual ? p : phase, grip, cue?.tick ?? step, lead);
        const stage =
            p >= 0.94 ? 'SETTLE' : p >= 0.15 ? 'DISPERSE' : p >= 0.02 ? 'RELEASE' : 'EXTRACT';
        const from = manual ? 'BATCH' : (cue?.speaker || lead || 'COFFEE').toUpperCase();
        const to = manual ? 'REPLAY' : (cue?.listener || cue?.to || 'CHAMBER').toUpperCase();
        const key = stage + from + to + batch?.batchId;
        if (lastScreen !== key) {
            display(screen, batch, history, stage, from, to);
            lastScreen = key;
        }
    }
    return { update, inspect, setExperiment, bindSample, sound };
}
