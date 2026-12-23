import { developed } from './lab-sheet.js';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';

// Adapted from Humanoit src/portrait/{complexion,vermilion,iris,cornea,brows,periocular,head-material}.js
// (MIT, Avetis Zakharyan and Humanoit contributors, assets/vendor/humanoit-LICENSE.txt).
// The lab uses its own scan coordinates. Keep the material program shared,
// including the two researchers with glasses. No extra downloads or render pass.
//
// Linear iris pigment and pupil radius. Mouth measurements in millimetres
// from the eye plane (seam, half-width, upper and lower lip). The
// lens selector distinguishes the round and rectangular frames. The
// last column measures brow height, taper width, outer lift and eyelid
// crease above the eye plane in each of the existing portraits.
const portraits = {
    mira: [[0.044, 0.024, 0.012, 0.46], [77, 30, 9, 12], 0, [23, 4.6, 3.1, 10.9]],
    theo: [[0.071, 0.104, 0.135, 0.435], [77, 32, 5, 8], 0, [17, 4.0, 0.7, 9.1]],
    ava: [[0.052, 0.026, 0.011, 0.474], [75, 33, 10, 13], 0, [24, 4.3, 4.1, 9.7]],
    max: [[0.035, 0.018, 0.011, 0.51], [83, 29, 8, 11], 1, [22, 3.6, 2.1, 8.7]],
    nina: [[0.064, 0.107, 0.088, 0.425], [79, 30, 7, 10], 2, [19, 3.6, 3.2, 9.4]],
    jules: [[0.074, 0.045, 0.016, 0.48], [79, 32, 6, 10], 0, [17, 5.2, 2.9, 9.5]],
};

// Radius, vertical offset, upper lash density and iris rotation in degrees.
// The eye film is parameterized separately from the skin so changing
// iris size cannot move a crease, eyebrow or lens.
const eyes = {
    mira: [1.1, -0.028, 0.92, 35],
    theo: [1.085, -0.035, 0.46, 28],
    ava: [1.056, -0.022, 0.87, 31],
    max: [1.1, -0.009, 0.64, 26],
    nina: [1.079, -0.036, 0.72, 32],
    jules: [1.12, -0.043, 0.61, 29],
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

// Hand the shader the rest position on the head: millimetres, with the eyes at
// zero height. It must stay still while the face moves.
export function fitScalp(shader, node) {
    const { x, y, z } = node.position;
    shader.uniforms.headFrame = {
        value: /_(head|locks)$/.test(node.parent.name)
            ? [1000 * x, 1000 * y - 122, 1000 * z, 1000 * node.scale.x]
            : [0, -122, 0, 1000],
    };
    shader.vertexShader =
        'varying vec3 scalp, outward; uniform vec4 headFrame;\n' +
        shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nscalp = position * headFrame.w + headFrame.xyz; outward = normal;'
        );
    shader.fragmentShader = 'varying vec3 scalp, outward;\n' + shader.fragmentShader;
}

export function shadePortrait(shader, id, tile) {
    const [iris, mouth, glasses, arch] = portraits[id];
    shader.uniforms.eyeFit = { value: eyes[id] };
    shader.uniforms.browShape = { value: arch };
    shader.uniforms.irisPigment = { value: iris };
    shader.uniforms.lipShape = { value: mouth };
    shader.uniforms.lensShape = { value: glasses };
    shader.uniforms.dermis = { value: tile };
    shader.uniforms.whiskers = { value: id === 'theo' ? 0.7 : id === 'jules' ? 1 : 0 };
    const portrait =
        'varying vec4 vSocket; varying vec2 vDisc, gaze; varying vec3 headRight, headUp; varying float planeDepth, strain; varying vec4 lips; varying vec4 expression;\n';
    shader.vertexShader =
        portrait +
        'attribute vec2 lipUV; attribute vec3 stretch; attribute vec4 socket; attribute float eyeSide; uniform vec2 facialRange; uniform float headUnits, lidLead;\n' +
        shader.vertexShader
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
            vSocket = socket;
            lips=vec4(lipUV,morphTargetInfluences[11],morphTargetInfluences[9]);
            strain = dot(stretch,vec3(morphTargetInfluences[0],morphTargetInfluences[1],morphTargetInfluences[4]));
            // Hold the wrinkle field on the rest face while the mesh moves.
            expression = vec4(morphTargetInfluences[1],morphTargetInfluences[4],
                1.-smoothstep(.08,.98,morphTargetInfluences[6]),morphTargetInfluences[0]);
            headRight = normalize(modelViewMatrix[0].xyz);
            headUp = normalize(modelViewMatrix[1].xyz);
            planeDepth = (facialRange.x - position.z) * facialRange.y;`
            )
            .replace(
                '#include <morphtarget_vertex>',
                `#include <morphtarget_vertex>
            // The leading lid moves a few milliseconds sooner. Keep
            // the same contact point at full closure on both sides.
            float blink = morphTargetInfluences[6];
            float lag = lidLead*eyeSide*blink*(1.-blink);
            transformed += getMorph(gl_VertexID,6,0).xyz*lag;
            expression.z = 1.-smoothstep(.08,.98,blink+lag);
            // Follow the translating patch in head space. The eyelids
            // occlude a disc of constant diameter as the aperture closes.
            vec2 travel = vec2(morphTargetInfluences[2],morphTargetInfluences[3]);
            gaze = travel;
            vec2 shift = (transformed.xy-position.xy)*headUnits;
            vec2 centre = vec2(4.38,2.92)*travel;
            vDisc = vec2(eyeSide*socket.x,socket.y) +
                (shift-centre)/vec2(6.8,6.5);`
            );
    shader.fragmentShader =
        portrait +
        developed +
        surface +
        shader.fragmentShader
            .replace('#include <map_fragment>', pigment)
            .replace('#include <roughnessmap_fragment>', finish)
            .replace('#include <normal_fragment_maps>', relief)
            .replace('#include <opaque_fragment>', light);
}

const surface = /* glsl */ `
    uniform vec3 sight, turned;
    uniform float cloak;
    uniform sampler2D aroundMap;
    // Place on the picture taken 45 degrees from the front (lab-turnaround.js).
    vec2 sideUV(vec3 q) {
        float x = .70710678*(q.x-turned.y*(q.z-20.));
        vec2 cell = vec2(mod(turned.z,4.),floor(turned.z/4.));
        return (clamp(vec2(x/420.+.5,(168.-q.y)/420.),.003,.997)+cell)/vec2(4.,2.);
    }
    uniform float frame[5];
    uniform vec3 neckTint;
    uniform vec4 irisPigment, lipShape, browShape, eyeFit;
    uniform float lensShape, whiskers;
    uniform sampler2D dermis;
    float bell(float x) { return exp(-x*x); }

    // A recessed iris behind a convex tear film. Subtract the axial ray
    // to retain the photographed diameter when looking straight ahead.
    vec2 throughCornea(vec2 q, vec3 localView, out vec3 cap) {
        vec2 dome = q / 1.39;
        cap = normalize(vec3(dome, sqrt(max(.01, 1.-dot(dome,dome)))));
        vec3 ray = refract(-localView, cap, 1./1.336);
        vec3 axial = refract(vec3(0.,0.,-1.), cap, 1./1.336);
        return q + (ray.xy/max(.32,-ray.z)-axial.xy/max(.32,-axial.z))
            * (.34*max(0.,1.-dot(q,q)));
    }

    // Map the moving pupil back to the pigment island in the atlas.
    // The inner tissue compresses faster than the fixed outer limbus.
    vec3 stroma(sampler2D atlas, vec2 q, float footprint, float aperture) {
        float r = length(q);
        float t = clamp((r-aperture)/(1.-aperture),0.,1.);
        float angle = radians(eyeFit.w)*sign(vSocket.z);
        vec2 axis = mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q/max(.001,r);
        float radius = mix(.315,.974,t) + .38*(.38-aperture)*t*(1.-t);
        vec2 uv = (vec2(1504.,144.)+125.*axis*radius)/1648.;
        float level = clamp(log2(max(1.,118.*footprint)),0.,4.);
        vec3 pigment = textureLod(atlas,uv,level).rgb;
        // Retain the subject's colour in the coarse mips, where a
        // single sample can include both the black pupil and the iris.
        float shadow = .99-.28*q.y;
        pigment = mix(pigment,vec3(dot(pigment,vec3(.26,.66,.08))),.2);
        pigment = mix(pigment*1.25,irisPigment.rgb*.9,.12+.69*smoothstep(.09,.44,footprint));
        float limbus = smoothstep(.791,.985,r);
        float soft = min(.21,.015+.42*footprint);
        float pupil = smoothstep(aperture-soft,aperture+soft,r);
        return mix(vec3(.0021,.0017,.0025),pigment*shadow*(1.-.55*limbus),pupil);
    }
`;

const pigment = /* glsl */ `
    // Seen from the side only the moving part of the face is drawn here, and
    // from behind nothing at all.
    float far = -scalp.x*turned.y;
    if (cloak>1.5 || cloak>.5 && (far>6.
        ? far>96. || scalp.y<-122. || scalp.y>60. || scalp.z<16.
        : abs(scalp.x)>64. || abs(scalp.y+37.)>70. || scalp.z<56.)) discard;
    // From that side the outline is the one in the picture. Whatever turns
    // away from its camera would show a second cheek beside it.
    if (cloak>.5 && (far>24. && dot(outward,vec3(turned.y,0.,1.))<.14 ||
        far>6. && texture2D(aroundMap,sideUV(scalp)).a<.45)) discard;
    #include <map_fragment>
    // Recover fine pigment contrast from the next mip. Keep the residual
    // bounded around lashes, nostrils and other very dark edges.
    float texel = max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*1648.;
    vec3 coarse = textureLod(map,vMapUv,1.16).rgb;
    vec3 contrast = clamp(diffuseColor.rgb-coarse,-.066,.066);
    diffuseColor.rgb += .24*contrast*(1.-smoothstep(.48,1.7,texel));
    vec2 face = vSocket.xy*vec2(6.8,6.5) + vec2(38.,0.);
    vec3 viewDir = normalize(vViewPosition);
    vec3 forward = cross(headRight,headUp);
    vec3 localView = vec3(dot(headRight,viewDir),dot(headUp,viewDir),dot(forward,viewDir));

    // Taper the reference into the side of the head without dragging a
    // moustache, eyebrow or spectacle arm across the unobserved surface.
    // Unwrap along the cheekbone. Use the undeformed position so detail
    // travels with the jaw, independent of camera movement and expression.
    vec2 skinUV = vec2(face.x+212.*planeDepth,face.y+.21*face.x);
    vec4 grain = texture2D(dermis,skinUV/35.7);
    // The front of the face, up to the ears and into the hair, is the
    // portrait itself.
    float temple = smoothstep(.21,.40,planeDepth-.13*smoothstep(-4.,16.,face.y));
    float sideFace = smoothstep(64.,82.,face.x)*smoothstep(.07,.19,planeDepth);
    temple = max(temple,sideFace*(1.-smoothstep(20.,50.,face.y)));
    // The camera saw the temples edge-on. Leave them to the sideburns, or a
    // sliver of dark hair is drawn out towards the ear.
    temple = max(temple,smoothstep(65.,72.,face.x)*(1.-smoothstep(50.,66.,scalp.z))
        *(1.-smoothstep(38.,58.,face.y))*smoothstep(-34.,-14.,face.y));
    float beard = whiskers*smoothstep(56.,83.,-face.y+49.*planeDepth)
        *smoothstep(.10,.26,planeDepth)*(1.-smoothstep(.34,.48,planeDepth));
    vec3 tissue = .5 * (textureLod(map,vec2(.398,.517),5.8).rgb +
        textureLod(map,vec2(.660,.517),5.8).rgb);
    float pinna = smoothstep(6.25,8.3,vSocket.x)*temple;
    vec3 ear = mix(vec3(1.),vColor.rgb,.17*pinna);
    // Soften the baked amber key near the end of the photographed
    // brow. Keep the brow itself, which is darker than its surroundings.
    float flare = smoothstep(1.4,2.55,diffuseColor.r/max(.03,tissue.r))
        *smoothstep(46.,63.,face.x);
    flare *= smoothstep(-19.,7.,face.y);
    float jaw = smoothstep(64.,111.,-face.y)*smoothstep(.10,.29,planeDepth);
    float fringe = smoothstep(37.,79.,face.y+.32*face.x);
    fringe *= .93+.21*grain.r;
    float roll = smoothstep(.24,.44,planeDepth);
    vec3 sideColour = tissue*ear*mix(vec3(.99,.95,.93),vec3(.86,.82,.80),roll);
    // Wrap residual cheek pigment around the ears and jaw. Reject
    // low frequencies to avoid repeating the lighting in the reference.
    vec2 cheekUV = skinUV*vec2(.0057,.0049)+.048*grain.gb;
    vec2 sampleUV = vec2(.398,.511)+.052*(abs(mod(cheekUV,2.)-1.)-.5);
    vec3 local = texture2D(map,sampleUV).rgb;
    vec3 mean = textureLod(map,sampleUV,3.45).rgb;
    vec3 flecks = clamp((local-mean)/max(mean,vec3(.055)),-.32,.29);
    float resolvedSkin = 1.-smoothstep(.54,2.14,texel);
    sideColour *= (1.+.8*flecks*resolvedSkin)*(1.-.2*smoothstep(0.,40.,face.y));
    diffuseColor.rgb = mix(diffuseColor.rgb,sideColour,max(temple,flare));
    // Follow the shadow where hair turns under at the forehead.
    diffuseColor.rgb *= 1.-.08*fringe*fringe-.12*jaw;
    diffuseColor.rgb *= 1.-.23*whiskers*jaw*(1.-roll);
    diffuseColor.rgb = pow(max(diffuseColor.rgb,vec3(.0001)),vec3(1.03,.985,1.01));

    // In rest space these bands widen with speech and stay in register
    // with the smile. Exclude the separately tinted oral lining and teeth.
    float across = abs(lips.x);
    float rise = lips.y - 1.8*across*across;
    float band = rise/(rise>0.?lipShape.z:lipShape.w);
    float outer = smoothstep(.91,.99,vColor.g)*(1.-temple);
    float lip = outer*(1.-smoothstep(.6,1.13,abs(band)+.7*across*across));
    float seal = lip*bell(rise/(1.14+.84*lips.z))*(1.-.79*expression.w);
    float bow = bell((across-.26)/.19);
    float vermilion = lip*bell((band-.61-.18*bow)/.3);
    diffuseColor.rgb *= 1.+vermilion*vec3(.092,.044,.046);
    // Follow the seam outwards onto each lip, with a narrow highlight
    // beside each groove. Fade detail once the lips occupy a few pixels.
    float trace = face.x*.49+.34*band*across+.12*sin(1.36*face.x)+.085*grain.r;
    float grooves = lip*(1.-smoothstep(.19,.48,fwidth(trace)))*sin(6.283*trace);
    diffuseColor.rgb *= 1.+(.053+.033*lips.w)*grooves;
    float flush = bell((face.x-53.)/24.)*bell((face.y+37.)/19.)*(1.-temple);
    diffuseColor.rgb *= vec3(1.) + vec3(.07,-.039,-.024)*flush
        + vec3(.034,-.06,-.026)*lip - .24*seal;

    // The lining and dental arches share a white swatch, separate
    // from the skin on the imported portrait. Let light enter through
    // the centre of the lips as the jaw drops (Humanoit head-material).
    float oral = 1.-smoothstep(.008,.065,distance(vMapUv,vec2(.105,.926)));
    float skin = (1.-abs(vSocket.z)) * smoothstep(.65,.99,vColor.g)*(1.-oral);
    float footprint = max(fwidth(vSocket.x),fwidth(vSocket.y));
    float closeDetail = 1.-smoothstep(.12,.45,footprint);
    vec4 mottling = texture2D(dermis,vec2(skinUV.y,-skinUV.x)/61.3);
    float pigment = skin*(1.-lip)*(.46+.54*flush);
    diffuseColor.rgb *= 1.+pigment*(vec3(.088,-.031,-.034)*(mottling.g-.5)
        - vec3(.113,.159,.138)*smoothstep(.21,.86,mottling.b));
    diffuseColor.rgb *= 1.+skin*(.066*(grain.r-.5)+.029*(grain.a-.5)
        +vec3(.055,-.041,-.036)*(grain.g-.5) - .068*grain.b
        - beard*(.32+.47*(grain.a-.5)));
    // Humanoit browTint in the scan's neutral coordinates. A tapered
    // envelope strengthens the photographed hairs, leaving gaps near the
    // bridge. This mask follows both the brow and the raised eyelid.
    float browT = saturate((face.x-12.)/52.);
    float browLift = browShape.z*browT - 17.*pow2(browT-.57);
    float height = face.y-browShape.x-browLift;
    float taper = 1.12-.56*browT;
    float brow = skin*(1.-temple)*smoothstep(.0,.19,browT)
        *(1.-smoothstep(.66,1.,browT))*bell(height/(browShape.y*taper));
    float darkness = 1.-smoothstep(.25,.95,diffuseColor.r/max(.03,tissue.r));
    float slope = .45+1.53*browT;
    float stroke = .49*(face.x-height*slope)+.19*grain.a;
    float strokes = 1.-smoothstep(.2,.475,fwidth(stroke));
    float strands = (grain.a-.48)*closeDetail;
    if (strokes>0. && brow>.001) strands += .36*sin(6.283*stroke)*strokes;
    brow *= .46+.54*darkness;
    diffuseColor.rgb *= 1.-brow*(.17+.48*strands);
    // Humanoit periocular.js. A narrow shadow marks the fixed fold
    // above the moving lid. It unrolls as the eye closes.
    float lidSpan = skin*bell((face.x-39.)/19.)*(1.-temple);
    float crease = face.y-browShape.w+.022*pow2(face.x-39.)+.23*strands;
    float rim = bell(crease/1.24)+.31*bell((crease-1.6)/1.77);
    diffuseColor.rgb *= 1.-vec3(.15,.194,.17)*lidSpan*rim*expression.z*closeDetail;
    // As the upper lid unfolds the narrow strip above the lashes
    // covers the cornea. Soften stretched pigment, retaining skin grain.
    float closed = (1.-expression.z)*lidSpan*bell((face.y-6.)/5.8);
    vec3 eyelid = tissue*vec3(.62,.49,.48)*(1.+.116*(grain.r-.5)+.38*flecks);
    diffuseColor.rgb = mix(diffuseColor.rgb,eyelid,.67*closed);
    // The orbicular fold and the cheek compress together on a smile.
    // Keep the folds below a relaxed eye soft, even in hard task light.
    float smile = max(0.,expression.y);
    float orbital = lidSpan*bell((face.y+10.)/8.);
    float hollow = bell((face.y+14.+.006*(face.x-40.)*(face.x-40.))/2.5);
    diffuseColor.rgb += tissue*orbital*vec3(.124,.104,.097);
    diffuseColor.rgb *= 1.-.22*orbital*smile*hollow;
    // A smile compresses the outer canthus into a small fan. A lip
    // stretch pulls the nasolabial furrow from the alar base to the chin.
    vec2 lateral = face-vec2(55.,-2.);
    float fanout = lateral.y+.26*lateral.x+.23*grain.a;
    float fanLines = bell(fanout/.68)+.68*bell((fanout+.31*lateral.x-1.)/.86);
    float fanMask = smoothstep(1.,6.,lateral.x)*(1.-smoothstep(8.,20.,lateral.x));
    float foldX = face.x-20.+.46*(face.y+51.)+.004*pow2(face.y+61.);
    float fold = bell((face.y+70.)/22.)*bell(foldX/1.53);
    diffuseColor.rgb *= 1.-skin*smile*closeDetail*(.24*fanMask*fanLines+.21*fold);
    // Two shallow compression creases above the lifting arch.
    float arch = face.y-39.+.003*(face.x-21.)*(face.x-21.);
    float folds = bell(arch/1.15)+.65*bell((arch-6.)/1.35);
    diffuseColor.rgb *= 1.-.21*skin*max(0.,expression.x)*folds*bell(face.x/44.)*closeDetail;
    float cornea = smoothstep(.0,.64,abs(vSocket.z));
    vec2 offset = (vDisc-vec2(0.,eyeFit.y))/eyeFit.x;
    float iris = 0.;
    float lid = vSocket.w;
    vec3 wetNormal = forward;
    vec2 irisUV = offset;
    float corners = 1.-smoothstep(1.06,2.57,abs(offset.x));
    if (cornea>0.) {
        vec3 cap;
        irisUV = throughCornea(offset, localView, cap);
        wetNormal = mat3(headRight,headUp,forward)*vec3(cap.xy,cap.z*.86);
        float soft = min(.27,.059+.49*footprint);
        iris = cornea*(1.-smoothstep(.982-soft,.982+soft,length(irisUV)));
        float contact = (.57+.43*smoothstep(.0,.21,lid))*(1.-.78*smoothstep(.33,1.,lid));
        // The upper lid casts a broader shadow at either canthus.
        float hood = smoothstep(.61,1.,lid+.06*offset.x*offset.x);
        contact *= (.63+.37*corners)*(1.-.31*hood);
        // Soft salmon near the canthi. Tiny vessels branch in from the
        // corners. The moving limbus masks them on the centre of the globe.
        float side = sign(vSocket.z);
        float nasal = smoothstep(1.47,2.38,-vSocket.x);
        float vessel = offset.y + .16*sin(offset.x*3.3+side)+.056*sin(11.*offset.x);
        float capillary = bell((vessel+.22)/.032)+.56*bell((vessel-.21)/.022);
        float vascular = (1.-smoothstep(.032,.117,footprint))*capillary*
            smoothstep(1.25,2.34,abs(offset.x));
        vec3 sclera = mix(vec3(.17,.075,.062),vec3(.235,.212,.196),corners);
        sclera *= vec3(1.,1.-.28*vascular,1.-.21*vascular);
        sclera *= 1.-.21*bell((length(irisUV)-1.)/.147);
        sclera = mix(sclera,vec3(.19,.066,.052),nasal);
        // Constrict under a brighter frontal key. The pigment bands move
        // outwards with the pupil while the outer rim stays fixed.
        float aperture = irisPigment.w-.047+.039*expression.x-.021*expression.y;
        #if NUM_DIR_LIGHTS > 0
            float illuminance = dot(directionalLights[0].color,vec3(.21,.72,.07));
            float alignment = dot(cross(headRight,headUp),directionalLights[0].direction);
            aperture += .047-.081*smoothstep(.11,2.1,illuminance*alignment);
        #endif
        vec3 globe = mix(sclera,stroma(map,irisUV,footprint,aperture),iris);
        diffuseColor.rgb = mix(diffuseColor.rgb,globe*contact,cornea);
    }
    // The upper edge of each blink column closes on the same point as
    // its lower edge. Place lash coverage on that moving seam, including
    // the first strip of skin above it. Keep the tear duct clear.
    float lashBand = smoothstep(.70,1.,lid)*lidSpan*smoothstep(18.,29.,face.x);
    float strandPhase = .45*face.x+.31*face.y + .12*grain.a;
    float fan = (1.-smoothstep(.19,.49,fwidth(strandPhase)))*sin(6.283*strandPhase);
    float lashes = lashBand*eyeFit.z*(.79+.16*fan);
    diffuseColor.rgb *= 1.-lashes;
`;

const finish = /* glsl */ `
    #include <roughnessmap_fragment>
    float centre = 1.-smoothstep(12.,38.,face.x);
    roughnessFactor += .18*skin*(.5-grain.r)-.106*centre*(1.-temple);
    roughnessFactor = mix(roughnessFactor,.46+.08*abs(band)+.074*grooves,lip);
    roughnessFactor = mix(roughnessFactor,.36,cornea);
    roughnessFactor = min(1.,roughnessFactor+.16*brow);
`;

// The iris is recessed. Light its diffuse pigment with the shallow
// stromal normal and reflect the room from the convex wet surface.
const relief = /* glsl */ `
    #include <normal_fragment_maps>
    // Estimate small-scale relief from the facial scan. Clip the residual
    // to keep pigment spots and whiskers from becoming raised bumps.
    float ridges = clamp(dot(contrast,vec3(.25,.62,.13)),-.031,.031);
    float compression = clamp(-strain,-.68,1.);
    diffuseColor.rgb *= 1.+skin*compression*vec3(.051,-.056,-.047);
    float heightField = mix(ridges,.047*flecks.g,temple)
        + (.025+.014*compression)*(grain.r-.5) + .007*grooves;
    heightField -= closeDetail*smile*(.027*fold+.019*fanMask*fanLines);
    // Approximate curvature in inverse mm on the smooth surface,
    // before perturbing it with microrelief. Exclude seams and tiny
    // projected triangles where a derivative becomes unreliable.
    vec3 broad = normal;
    float span = max(.11,length(fwidth(scalp)));
    float curvature = smoothstep(.008,.093,length(fwidth(broad))/span);
    vec2 pores = vec2(dFdx(heightField),dFdy(heightField));
    float fine = 1.-smoothstep(.085,.27,footprint);
    normal.xy -= pores*skin*(1.-.69*brow)*fine*1.44;
    // The specular film breaks up over pores. A softer response around
    // the cheeks keeps the photographed light from becoming a hard patch.
    normal = normalize(normal);
    vec3 irisNormal = forward-.049*(headRight*irisUV.x+headUp*irisUV.y);
    normal = normalize(mix(normal,irisNormal,iris));
`;

const light = /* glsl */ `
    #if NUM_DIR_LIGHTS > 0
    vec3 key = directionalLights[0].direction;
    float sun = dot(normal,key);
    float edge = 1.-saturate(dot(normal,viewDir));
    vec3 halfRay = normalize(viewDir+key);
    outgoingLight -= .97*cornea*(reflectedLight.directSpecular+reflectedLight.indirectSpecular);
    if (cornea>0. && footprint<.78 && expression.z>0.) {
        // Sample one lab panel in its own frame, including the long
        // softbox edge. Use the derivative of the undeformed socket,
        // which is defined outside this branch even on the eyelid.
        vec3 capNormal = normalize(mix(normal,wetNormal,iris));
        vec3 ray = reflect(-viewDir,capNormal);
        vec3 up = viewMatrix[1].xyz;
        vec3 acrossKey = normalize(cross(up,key)+vec3(.00001));
        vec2 panel = vec2(dot(ray,acrossKey),dot(ray,cross(key,acrossKey)));
        float aa = clamp(.59*footprint,.021,.235);
        float facing = smoothstep(.42,.925,dot(ray,key));
        panel.y += .127;
        vec2 box = abs(panel)-vec2(.139,.091);
        float glint = 1.-smoothstep(.024-aa,.067+aa,length(max(box,0.)));
        glint *= .32+.68*smoothstep(.003,.017+aa,abs(panel.x-.028));
        float rail = bell((panel.x+.232)/(.023+aa))*bell(panel.y/.114);
        float visibility = (1.-smoothstep(.24,.78,footprint))*corners*sqrt(expression.z);
        visibility *= smoothstep(.0,.09,lid)*(1.-smoothstep(.849,1.,lid));
        float fresnel = .022+.978*pow(1.-saturate(dot(capNormal,viewDir)),5.);
        float sky = smoothstep(-.12,.55,dot(up,ray));
        vec3 beam = directionalLights[0].color;
        vec3 lamp = 3.1*beam/(1.+beam)*facing;
        vec3 wet = lamp*(17.*glint+5.*rail+1.71*bell(length(panel)*3.4));
        // The blue skylight crosses the pupil under the brighter
        // key. Its sill bends with the cornea, even in profile.
        float pane = bell((dot(up,ray)-.24)/.172);
        wet += vec3(.36,.47,.58)*(sky+.86*pane);
        wet += vec3(.84,1.,1.24)*2.*bell(length(panel-vec2(.245,.05))/(.048+aa*.44))*facing;
        #if NUM_DIR_LIGHTS > 1
            // The cool return still catches the eye when the warm
            // window is behind the face. Clamp its angular footprint.
            vec3 fillRay = directionalLights[1].direction;
            float distanceToFill = length(ray-fillRay);
            float diffuser = 1.-smoothstep(.075-aa,.179+aa,distanceToFill);
            vec3 secondary = directionalLights[1].color;
            wet += secondary/(.62+secondary)*(9.*diffuser+.8*bell(distanceToFill/.24));
        #endif
        vec2 source = vec2(dot(headRight,key),dot(headUp,key));
        float arc = smoothstep(.08,.51,-dot(irisUV,source))*bell((length(irisUV)-.68)/.213);
        float meniscus = bell((lid-.107)/(.038+aa*.29));
        outgoingLight += visibility*(iris*(.3*arc*irisPigment.rgb+min(.04,fresnel)*wet)
            + cornea*meniscus*vec3(.05,.057,.062)*(.68+edge)*(.69+.29*sin(face.x*1.53)));
    }
    if (lensShape>0.) {
        // A soft shadow from the upper wire. Reflection lives on the
        // separate clear lens, in front of this moving surface.
        vec2 lens = (face-vec2(39.,-5.))/(lensShape<1.5 ? vec2(28.,24.) : vec2(28.,19.));
        float shape = lensShape<1.5 ? length(lens) : sqrt(length(lens*lens));
        float shade = bell((shape-.87)/.124)*smoothstep(-.6,.48,lens.y);
        outgoingLight *= 1.-shade*.21*skin;
    }
    // Thin, warm grazing highlights on the lips, peach fuzz and temples.
    float down = max(0., dot(normal,halfRay));
    float sheen = down*down;
    sheen *= sheen;
    float lipGloss = sheen*sheen*sheen*sheen;
    outgoingLight += lip*(1.-seal)*lipGloss*lipGloss*vec3(.042,.025,.020);
    outgoingLight += skin*edge*edge*edge*saturate(.34+sun)*vec3(.051,.036,.024);
    // Return warm light across the terminator without flooding the
    // lash line, nostrils or oral cavity with indirect light.
    float wrap = 1.-smoothstep(.0,.61,abs(sun+.086));
    vec3 fill = vec3(.143,.155,.182)*diffuseColor.rgb;
    vec3 bounce = diffuseColor.rgb*vec3(.74,.36,.25);
    outgoingLight /= 1.+.32*max(0.,dot(outgoingLight,vec3(.21,.72,.07))-.46);
    outgoingLight += pinna*saturate(-sun)*(.15+.85*edge)*vec3(.046,.014,.008);
    // Two normal scales for diffuse transport. Short wavelengths
    // retain pore shadows, red light reaches farther around a curve.
    float softSun = dot(broad,key);
    vec3 scatter = vec3(.31,.144,.087)*(.33+.67*curvature);
    vec3 blurred = .5*(softSun+sqrt(softSun*softSun+scatter*scatter));
    vec3 change = (blurred-max(0.,sun))*vec3(.87,.51,.29);
    outgoingLight += skin*(1.-brow)*(1.-lashes)*diffuseColor.rgb*
        directionalLights[0].color*change*.31831;
    outgoingLight += fill+bounce*(.034+.13*wrap+.135*edge*edge);
    // Shape an indirectly lit face with the tall windows, as on the coat.
    vec3 daylight = normalize(mat3(viewMatrix)*vec3(-.45,.72,.34));
    vec3 beside = normalize(cross(vec3(0.,1.,0.),viewDir));
    float modelling = .5+.5*dot(broad,normalize(daylight-.42*beside));
    outgoingLight *= mix(1.,mix(.55,1.08,modelling),1.-cornea);
    float softShade = skin*(1.-lashes)*(1.-brow)*(1.-seal)*(1.-smoothstep(.11,.54,sun));
    outgoingLight += softShade*tissue*vec3(.084,.054,.063)*(.46+.54*wrap);
    // Return a little of the cheek's indirect light into a deep eye
    // socket when the subject turns away from the key.
    float socketShade = lidSpan*(1.-brow)*(1.-lashes)*bell((face.y-1.)/15.);
    outgoingLight += tissue*socketShade*(1.-.8*smoothstep(.07,.47,sun))*vec3(.15,.15,.159);
    // Break up the baked-in beard near the jaw with a soft transition
    // to stubble rather than stretching the chin texture behind the ear.
    float jawline = smoothstep(44.,71.,face.x)*smoothstep(37.,82.,-face.y);
    outgoingLight *= 1.-.23*whiskers*jawline*skin*(.73+.54*grain.b);
    // A shallow shadow under the mandible and along the beard.
    // Warm cartilage picks up transmitted light. Blend the lobe
    // into the cheek without applying the beard mask to the ear.
    vec3 helix = tissue*vec3(1.0,.93,.91)*(.36+.33*saturate(sun)+.23*edge);
    outgoingLight = mix(outgoingLight,helix*(1.+flecks*resolvedSkin),.33*pinna);
    float under = smoothstep(103.,132.,-face.y)*smoothstep(.023,.153,planeDepth);
    float nape = (1.-smoothstep(-24.,7.,scalp.z))*smoothstep(-107.,-54.,scalp.y);
    outgoingLight *= 1.-.47*under-.37*lashes;
    outgoingLight *= mix(vec3(1.),vec3(.35,.39,.41)*(1.+.36*flecks),nape);
    float luma = dot(outgoingLight,vec3(.24,.68,.08));
    outgoingLight = mix(outgoingLight,vec3(luma),.105*skin);
    outgoingLight *= 1.-.078*skin;
    float join = (1.-smoothstep(48.,78.,abs(scalp.x)))*
        (1.-smoothstep(7.,42.,scalp.z))*(1.-smoothstep(-75.,-48.,scalp.y));
    vec3 jawBounce = neckTint*vec3(.433,.373,.345)*(1.-.46*nape);
    outgoingLight = mix(outgoingLight,jawBounce*(1.+.26*flecks),.89*join);
    float opening = smoothstep(.04,.87,expression.w+.3*lips.w)*(1.-smoothstep(.22,.88,abs(across)));
    // The recessed lining picks up bounce light from the tongue.
    outgoingLight *= 1.-oral*(.75-.42*opening);
    outgoingLight += oral*opening*vec3(.022,.0037,.0048);
    float wetEdge = lip*bell((abs(rise)-1.26)/.97)*(1.-seal);
    outgoingLight += vec3(.055,.039,.042)*wetEdge*(.46+.54*grooves)*sheen;
    #endif
    // Facing the viewer, show the photograph with its own light. Lids, folds
    // and the open mouth still come from the moving surface.
    float shown = sight.z*(1.-smoothstep(mix(.19,.3,sight.x),mix(.33,.42,sight.x),planeDepth));
    shown = max(shown,step(.001,turned.x));
    if (shown>0.) {
        vec3 taken = texture2D(map,vMapUv).rgb;
        if (cornea>0.) {
            // Slide the photographed iris with the gaze.
            vec2 move = vec2(4.38,2.92)*gaze;
            vec2 shift = vec2(move.x*frame[2]+move.y/frame[4]*frame[3],
                move.x*frame[3]-move.y/frame[4]*frame[2]);
            float disc = 1.-smoothstep(.86,1.06,length(offset));
            float far = smoothstep(.18,.5,length(gaze*vec2(.6,1.2)));
            vec3 follow = mix(texture2D(map,vMapUv-shift).rgb,diffuseColor.rgb*1.15,far);
            float was = 1.-smoothstep(.95,1.2,length(offset+move/vec2(6.8,6.5)/eyeFit.x));
            taken = mix(taken,diffuseColor.rgb*1.15,was*smoothstep(.03,.1,length(gaze))*cornea);
            taken = mix(taken,follow,disc*cornea);
        }
        if (turned.x>0.) {
            vec3 slide = cornea>0. ? vec3(4.38,2.92,0.)*vec3(gaze,0.)
                *(1.-smoothstep(.86,1.06,length(offset))) : vec3(0.);
            taken = mix(taken,textureLod(aroundMap,sideUV(scalp-slide),
                max(0.,log2(length(fwidth(scalp))*.9))).rgb,turned.x);
        }
        taken = mix(taken,eyelid*1.25,.8*closed);
        taken *= 1.-skin*smile*(.2*fanMask*fanLines+.16*fold);
        outgoingLight = mix(outgoingLight,developed(taken),shown*(1.-oral));
        // A rim light under the chin would draw a bright line on the neck.
        outgoingLight *= 1.-.72*sight.z*(1.-shown)*smoothstep(-74.,-86.,scalp.y);
    }
    #include <opaque_fragment>
`;
