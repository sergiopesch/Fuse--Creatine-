import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';

// Adapted from Humanoit src/portrait/{complexion,vermilion,iris,cornea}.js
// (MIT, Avetis Zakharyan and Humanoit contributors, assets/vendor/humanoit-LICENSE.txt).
// The lab uses its own scan coordinates. Keep the material program shared,
// including the two researchers with glasses. No extra downloads or render pass.
//
// Linear iris pigment and pupil radius. Mouth measurements in millimetres
// from the eye plane (seam, half-width, upper and lower lip). The last
// column selects a round or rectangular lens over the photographed rims.
const portraits = {
    mira: [[0.071, 0.04, 0.021, 0.48], [77, 30, 9, 12], 0],
    theo: [[0.06, 0.081, 0.093, 0.46], [77, 32, 5, 8], 0],
    ava: [[0.069, 0.029, 0.012, 0.43], [75, 33, 10, 13], 0],
    max: [[0.051, 0.025, 0.016, 0.4], [83, 29, 8, 11], 1],
    nina: [[0.05, 0.074, 0.068, 0.45], [79, 30, 7, 10], 2],
    jules: [[0.061, 0.036, 0.023, 0.47], [79, 32, 6, 10], 0],
};

// A small, tileable version of the Humanoit complexion stamp atlas.
// Four scales of detail in one 16 KiB tile per crew. Mipmaps suppress
// high-frequency contrast during a walk or a camera pullback.
export function skinTile() {
    const n = 64;
    let seed = 79193;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const field = new Float32Array(n * n * 4);
    function layer(channel, count, lo, hi) {
        for (let i = 0; i < count; i++) {
            const x = random() * n,
                y = random() * n,
                r = lo + (hi - lo) * random();
            const amount = (0.42 + 0.58 * random()) * (channel === 1 && random() < 0.5 ? -1 : 1);
            for (let j = Math.floor(y - r); j <= y + r; j++) {
                for (let k = Math.floor(x - r); k <= x + r; k++) {
                    const d = ((j - y) ** 2 + (k - x) ** 2) / (r * r);
                    if (d >= 1) continue;
                    const index = ((j + n) % n) * n + ((k + n) % n);
                    field[4 * index + channel] += amount * (1 - d) ** 2;
                }
            }
        }
    }
    layer(0, 880, 1, 2); // pores
    layer(1, 57, 3, 12); // uneven circulation
    layer(2, 40, 1.4, 3.6); // pigment clusters
    const pixels = new Uint8ClampedArray(field.length);
    for (let i = 0; i < field.length; i += 4) {
        pixels[i] = 150 - 154 * field[i];
        pixels[i + 1] = 128 + 116 * field[i + 1];
        pixels[i + 2] = 255 * field[i + 2];
        pixels[i + 3] = 255 * random();
    }
    const tile = new DataTexture(new Uint8Array(pixels.buffer), n, n);
    tile.wrapS = tile.wrapT = RepeatWrapping;
    tile.minFilter = LinearMipmapLinearFilter;
    tile.magFilter = LinearFilter;
    tile.generateMipmaps = true;
    tile.needsUpdate = true;
    return tile;
}

export function shadePortrait(shader, id, tile) {
    const [iris, mouth, glasses] = portraits[id];
    shader.uniforms.irisPigment = { value: iris };
    shader.uniforms.lipShape = { value: mouth };
    shader.uniforms.lensShape = { value: glasses };
    shader.uniforms.dermis = { value: tile };
    shader.uniforms.whiskers = { value: id === 'theo' ? 0.7 : id === 'jules' ? 1 : 0 };
    const portrait =
        'varying vec4 vSocket; varying vec3 headRight, headUp; varying float planeDepth; varying vec2 expression;\n';
    shader.vertexShader =
        portrait +
        'attribute vec4 socket; uniform vec2 facialRange;\n' +
        shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vSocket = socket;
            // Hold the wrinkle field on the rest face while the mesh moves.
            expression = vec2(morphTargetInfluences[1],morphTargetInfluences[4]);
            headRight = normalize(modelViewMatrix[0].xyz);
            headUp = normalize(modelViewMatrix[1].xyz);
            planeDepth = (facialRange.x - position.z) * facialRange.y;`
        );
    shader.fragmentShader =
        portrait +
        surface +
        shader.fragmentShader
            .replace('#include <map_fragment>', pigment)
            .replace('#include <roughnessmap_fragment>', finish)
            .replace('#include <opaque_fragment>', light);
}

const surface = /* glsl */ `
    uniform vec4 irisPigment, lipShape;
    uniform float lensShape, whiskers;
    uniform sampler2D dermis;
    float bell(float x) { return exp(-x*x); }

    // A recessed iris behind a convex tear film. Subtract the axial ray
    // to retain the photographed diameter when looking straight ahead.
    vec2 throughCornea(vec2 q, vec3 localView) {
        vec2 dome = q / 1.39;
        vec3 cap = normalize(vec3(dome, sqrt(max(.01, 1.-dot(dome,dome)))));
        vec3 ray = refract(-localView, cap, 1./1.336);
        vec3 axial = refract(vec3(0.,0.,-1.), cap, 1./1.336);
        return q + (ray.xy/max(.32,-ray.z)-axial.xy/max(.32,-axial.z))
            * (.34*max(0.,1.-dot(q,q)));
    }

    // A low-frequency collarette and darker radial clefts. Keep fine
    // fibres periodic across the angle seam and fade before undersampling.
    vec3 stroma(vec2 q, float footprint) {
        float r = length(q);
        float a = atan(q.y, q.x + .00001);
        float t = (r-irisPigment.w)/(1.-irisPigment.w);
        float collar = t-.285-.084*sin(9.*a)-.046*sin(17.*a);
        float phase = 19.*a + .58*sin(7.*a+4.*t);
        float cleft = smoothstep(.09,.76,sin(phase)) * (.25+.75*bell(collar/.21));
        float bundles = .18*sin(phase*2.+t)+.16*sin(11.*a-2.*t);
        float detail = 1.-smoothstep(.06,.31,footprint);
        float relief = .95+detail*(.27*bell(collar/.12)+bundles-.42*cleft);
        vec3 pigment = irisPigment.rgb*mix(vec3(1.48,1.12,.78),vec3(1.),smoothstep(0.,.54,t));
        float limbus = smoothstep(.72,1.,r);
        float pupil = smoothstep(irisPigment.w-.06,irisPigment.w+.06,r);
        return mix(vec3(.004,.0035,.0045), pigment*relief*(1.-.74*limbus),pupil);
    }
`;

const pigment = /* glsl */ `
    #include <map_fragment>
    // The reference photographs already contain eyewires. Reconstruct
    // the narrow band beneath the raised 3D rim from adjacent pigment.
    // These measurements are in the original 412 px portrait coordinates.
    if (lensShape>0.) {
        vec2 px = vMapUv*412.;
        bool roundRim = lensShape<1.5;
        vec2 centre = px.x<213.
            ? (roundRim ? vec2(170.,139.) : vec2(166.,155.))
            : (roundRim ? vec2(256.,133.) : vec2(256.,150.));
        vec2 size = roundRim ? vec2(31.,28.) : vec2(32.,21.5);
        vec2 uv = (px-centre)/size;
        float ring = roundRim ? length(uv) : pow(dot(abs(uv)*uv,uv),1./3.);
        float saddle = (roundRim?122.:141.)-.066*(px.x-213.);
        float arms = (roundRim?125.:138.)-.066*(px.x-213.);
        float bars = min(abs(px.y-saddle)+max(0.,abs(px.x-213.)-17.),
                         abs(px.y-arms)+max(0.,69.-abs(px.x-213.)));
        float rim = abs(ring-1.)*size.y;
        float mask = (1.-smoothstep(2.1,5.4,min(bars,rim))) *
                     (1.-smoothstep(86.,105.,abs(px.x-213.)));
        if(mask>0.) {
            vec2 gradient = bars<rim ? vec2(0.,1.) : uv;
            vec2 shift = gradient*(5.4/412.);
            vec3 bare = .5*(textureLod(map,vMapUv+shift,1.5).rgb +
                             textureLod(map,vMapUv-shift,1.5).rgb);
            diffuseColor.rgb = mix(diffuseColor.rgb,bare,mask);
        }
    }
    vec2 face = vSocket.xy*vec2(6.8,6.5) + vec2(38.,0.);
    vec3 viewDir = normalize(vViewPosition);
    vec3 forward = cross(headRight,headUp);
    vec3 localView = vec3(dot(headRight,viewDir),dot(headUp,viewDir),dot(forward,viewDir));

    // Taper the reference into the side of the head without dragging a
    // moustache, eyebrow or spectacle arm across the unobserved surface.
    float temple = smoothstep(.16,.315,planeDepth);
    // Unwrap along the cheekbone. Use the undeformed position so detail
    // travels with the jaw, independent of camera movement and expression.
    vec2 skinUV = vec2(face.x+212.*planeDepth,face.y+.21*face.x);
    vec4 grain = texture2D(dermis,skinUV/35.7);
    float beard = whiskers*smoothstep(56.,83.,-face.y+49.*planeDepth)
        *smoothstep(.10,.26,planeDepth)*(1.-smoothstep(.34,.48,planeDepth));
    vec3 tissue = .5 * (textureLod(map,vec2(.398,.517),4.).rgb +
        textureLod(map,vec2(.660,.517),4.).rgb);
    float pinna = smoothstep(6.25,8.3,vSocket.x)*temple;
    vec3 ear = mix(vec3(1.),vColor.rgb,.52*pinna);
    diffuseColor.rgb = mix(diffuseColor.rgb,tissue*ear,temple);
    diffuseColor.rgb = pow(max(diffuseColor.rgb,vec3(.0001)),vec3(.91,.89,.875));

    // In rest space these bands widen with speech and stay in register
    // with the smile. Exclude the separately tinted oral lining and teeth.
    float across = face.x/lipShape.y;
    float rise = face.y+lipShape.x - 2.3*across*across;
    float band = rise/(rise>0.?lipShape.z:lipShape.w);
    float outer = smoothstep(.91,.99,vColor.g)*(1.-temple);
    float lip = outer*(1.-smoothstep(.6,1.13,abs(band)+.7*across*across));
    float seal = lip*bell(rise/1.65);
    float flush = bell((face.x-53.)/24.)*bell((face.y+37.)/19.)*(1.-temple);
    diffuseColor.rgb *= vec3(1.) + vec3(.07,-.039,-.024)*flush
        + vec3(.034,-.06,-.026)*lip - .24*seal;

    float skin = (1.-abs(vSocket.z)) * smoothstep(.65,.99,vColor.g);
    diffuseColor.rgb *= 1.+skin*(.11*(grain.r-.5)+.06*(grain.a-.5)
        +vec3(.06,-.051,-.048)*(grain.g-.5) - .17*grain.b
        - beard*(.32+.47*(grain.a-.5)));
    // The orbicular fold and the cheek compress together on a smile.
    // Keep the folds below a relaxed eye soft, even in hard task light.
    float smile = max(0.,expression.y);
    float orbital = bell((face.x-39.)/20.)*bell((face.y+10.)/8.)*skin;
    float hollow = bell((face.y+14.+.006*(face.x-40.)*(face.x-40.))/2.5);
    diffuseColor.rgb += tissue*orbital*vec3(.079,.066,.068);
    diffuseColor.rgb *= 1.-.22*orbital*smile*hollow;
    // Two shallow compression creases above the lifting arch.
    float arch = face.y-39.+.003*(face.x-21.)*(face.x-21.);
    float folds = bell(arch/1.15)+.65*bell((arch-6.)/1.35);
    diffuseColor.rgb *= 1.-.21*skin*max(0.,expression.x)*folds*bell(face.x/44.);
    float cornea = smoothstep(.03,.74,abs(vSocket.z));
    vec2 offset = vec2(sign(vSocket.z)*vSocket.x,vSocket.y);
    float footprint = max(fwidth(vSocket.x),fwidth(vSocket.y));
    float iris = 0.;
    float lid = vSocket.w;
    if (cornea>0.) {
        vec2 q = throughCornea(offset, localView);
        iris = cornea*(1.-smoothstep(.89,1.065,length(q)));
        float contact = (.74+.26*smoothstep(0.,.32,lid))*(1.-.61*smoothstep(.42,1.,lid));
        diffuseColor.rgb = mix(diffuseColor.rgb,stroma(q,footprint),.74*iris);
        float lash = smoothstep(.68,.96,lid);
        diffuseColor.rgb *= mix(1.,contact*(1.-.49*lash),cornea);
        // Lift the shaded sclera under the lid without whitening the iris.
        diffuseColor.rgb += (cornea-iris)*contact*vec3(.063,.058,.056);
    }
`;

const finish = /* glsl */ `
    #include <roughnessmap_fragment>
    float centre = 1.-smoothstep(12.,38.,face.x);
    roughnessFactor += .18*skin*(.5-grain.r)-.106*centre*(1.-temple);
    roughnessFactor = mix(roughnessFactor,.49+.08*abs(band),lip);
    roughnessFactor = mix(roughnessFactor,.36,cornea);
`;

const light = /* glsl */ `
    #if NUM_DIR_LIGHTS > 0
    vec3 key = directionalLights[0].direction;
    float sun = dot(normal,key);
    float edge = 1.-saturate(dot(normal,viewDir));
    vec3 halfRay = normalize(viewDir+key);
    vec2 source = vec2(dot(headRight,halfRay),dot(headUp,halfRay));
    if (cornea>0.) {
        outgoingLight -= .72*cornea*(reflectedLight.directSpecular+reflectedLight.indirectSpecular);
        // Rectangular diffuser mirrored in both eyes. The small highlight
        // tracks the source while the tear line hugs each actual lower lid.
        float aa = min(.29,.42*footprint);
        vec2 panel = abs(offset-1.36*source)-vec2(.114,.069);
        float glint = 1.-smoothstep(.012,.047+aa,length(max(panel,0.)));
        float arc = smoothstep(.06,.45,-dot(offset,source))*bell((length(offset)-.68)/.24);
        float visible = 1.-smoothstep(.21,1.,footprint);
        // Soft return from the ceiling diffuser. The hard reflection
        // above it is deliberately narrower and moves with the lamp.
        float sky = bell((offset.y-.32)/.27)*bell((offset.x+source.x)/.78);
        outgoingLight += visible*iris*sky*vec3(.019,.026,.036);
        float meniscus = bell((lid-.099)/(.057+aa*.24));
        outgoingLight += visible*cornea*(saturate(sun+.18)*glint*vec3(.85,.93,1.)
            + .46*iris*arc*irisPigment.rgb + vec3(.076,.093,.104)*meniscus*(.56+edge));
    }
    if (lensShape>0.) {
        // A cool reflection inside the eyewire, including a stronger
        // grazing reflection. No second full-screen transmission pass.
        vec2 lens = (face-vec2(39.,-5.))/(lensShape<1.5 ? vec2(28.,24.) : vec2(28.,19.));
        float shape = lensShape<1.5 ? length(lens) : sqrt(length(lens*lens));
        float glass = (1.-smoothstep(.84,.98,shape))*(1.-temple);
        float strip = bell((localView.y+.15-.21*lens.y-.04*lens.x)/.049);
        outgoingLight += glass*(.004+.037*strip+.035*edge*edge)*vec3(.48,.78,1.);
    }
    // Thin, warm grazing highlights on the lips, peach fuzz and temples.
    float down = max(0., dot(normal,halfRay));
    float sheen = down*down;
    sheen *= sheen;
    float lipGloss = sheen*sheen*sheen*sheen;
    outgoingLight += lip*(1.-seal)*lipGloss*lipGloss*vec3(.042,.025,.020);
    outgoingLight += skin*edge*edge*edge*saturate(.34+sun)*vec3(.051,.036,.024);
    float wrap = 1.-smoothstep(0.,.65,abs(sun+.07));
    vec3 fill = vec3(.16,.17,.19)*diffuseColor.rgb;
    vec3 bounce = diffuseColor.rgb*vec3(.74,.36,.25);
    outgoingLight /= 1.+.32*max(0.,dot(outgoingLight,vec3(.21,.72,.07))-.46);
    outgoingLight += pinna*saturate(-sun)*(.15+.85*edge)*vec3(.092,.021,.009);
    outgoingLight += fill+bounce*(.035+.16*wrap+.17*edge*edge);
    #endif
    #include <opaque_fragment>
`;
