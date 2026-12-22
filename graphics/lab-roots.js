// Height above the eye plane every 10 mm, from temple to temple.
// The strip at (504,1508) on each atlas follows that subject's part.
// Both surfaces must address the same point through the scalp feather.
const contours = {
    mira: [3, 21, 40, 52, 59, 62, 63, 62, 62, 64, 65, 62, 56, 48, 36, 20, 2],
    ava: [6, 26, 44, 52, 57, 60, 62, 64, 65, 64, 62, 60, 54, 46, 35, 20, 2],
    jules: [0, 19, 33, 39, 45, 51, 55, 56, 56, 58, 61, 64, 65, 58, 46, 27, 7],
    theo: [6, 33, 52, 62, 67, 69, 69, 67, 66, 67, 69, 71, 72, 67, 54, 33, 6],
    nina: [0, 14, 28, 34, 39, 43, 49, 51, 52, 54, 58, 61, 61, 54, 41, 23, 4],
    max: [0, 22, 43, 56, 62, 66, 67, 66, 64, 61, 59, 55, 48, 39, 28, 15, 1],
};

// The same distance from the forehead towards the crown, for combing hair.
export function hairline(id) {
    const line = contours[id];
    return p => {
        const x = Math.min(15.9999, Math.max(0, 0.1 * p.x + 8));
        const i = Math.floor(x);
        const height = line[i] + (line[i + 1] - line[i]) * (x - i);
        const lateral = Math.min(1, Math.max(0, (Math.abs(p.x) - 37) / 38));
        const temple = lateral * lateral * (3 - 2 * lateral) * (7 + 0.32 * (65 - p.z));
        return p.y - 128 + temple - height;
    };
}

export function fitRoots(shader, node) {
    const packed = /_(head|locks)$/.test(node.parent.name);
    const { x, y, z } = node.position;
    shader.uniforms.hairlineY = { value: contours[node.material.name.split(' ')[0]] };
    shader.uniforms.hairFrame = {
        value: packed
            ? [1000 * x, 1000 * y - 122, 1000 * z, 1000 * node.scale.x]
            : [0, -122, 0, 1000],
    };
    shader.vertexShader =
        'varying vec3 scalp; uniform vec4 hairFrame;\n' +
        shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nscalp = position * hairFrame.w + hairFrame.xyz;'
        );
    shader.fragmentShader = roots + shader.fragmentShader;
}

const roots = /* glsl */ `
    varying vec3 scalp;
    uniform float hairlineY[17];
    // Positive distance runs towards the crown. Cubic interpolation
    // avoids kinks where a curl crosses one of the measurement columns.
    float rootHeight() {
        float x = clamp(.1*scalp.x+8.,0.,15.9999);
        int i = int(x);
        float t = fract(x);
        float a = hairlineY[max(i-1,0)], b = hairlineY[i];
        float c = hairlineY[i+1], d = hairlineY[min(i+2,16)];
        float turn = smoothstep(37.,75.,abs(scalp.x));
        float temple = turn*(7.+.32*(65.-scalp.z));
        return scalp.y+temple-6.-mix(b,c,t)-.5*t*(1.-t)*mix(2.*b-a-c,2.*c-b-d,t);
    }
    float rootBand(float h) {
        return smoothstep(-24.,-6.,h)*(1.-smoothstep(13.,33.,h))
            *smoothstep(9.,34.,scalp.z)*(1.-smoothstep(74.,83.,abs(scalp.x)))
            *smoothstep(6.,22.,scalp.y);
    }
    vec2 rootUV(float h) {
        return (vec2(824.,1508.)+4.*vec2(scalp.x,-clamp(h,-25.,24.)))/1648.;
    }
`;
