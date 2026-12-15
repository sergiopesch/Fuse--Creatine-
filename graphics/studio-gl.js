// The campaign has one lens and three fixed passes. The room's scene graph,
// textures and animation system only need to be loaded inside the lab.
const vertexHeader = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 position;
    // Square perspective camera at z = 7.4. The focal plane spans 3.4 units
    // and the near and far clipping planes are at 0.1 and 20.
    vec4 project(vec3 p) {
        float d = 7.4 - p.z;
        return vec4(p.xy * (7.4 / 1.7), (20.1 * d - 4.) / 19.9, d);
    }
`;
const fragmentHeader = `#version 300 es
    precision highp float;
    out vec4 pixel;
`;

// Submit the shaders together. Let model transfer and decoding
// overlap compilation. Query link status only when the driver is ready.
export async function compile(gl, vertex, fragment, names) {
    const program = gl.createProgram();
    const compiler = gl.getExtension('KHR_parallel_shader_compile');
    function attach(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER, vertexHeader + vertex);
    attach(gl.FRAGMENT_SHADER, fragmentHeader + fragment);
    gl.linkProgram(program);
    if (compiler) {
        while (
            !gl.isContextLost() &&
            !gl.getProgramParameter(program, compiler.COMPLETION_STATUS_KHR)
        )
            await new Promise(resolve => requestAnimationFrame(resolve));
    }
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const message = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(message || 'Could not compile product shaders');
    }
    const u = {};
    for (const name of names) u[name] = gl.getUniformLocation(program, name);
    return { program, u };
}

// Position, normal and particle seed attributes are all float triples.
export function geometry(gl, positions, secondary, indices) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    function attribute(location, array) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
    }
    attribute(0, positions);
    if (secondary) attribute(1, secondary);
    if (indices) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    return vao;
}

// Z-X-Y camera-relative rotation, column-major. The body, engraving,
// mineral normals and loose grains all use the same transform.
export function rotate(m, x, y, z) {
    const cx = Math.cos(x),
        sx = Math.sin(x);
    const cy = Math.cos(y),
        sy = Math.sin(y);
    const cz = Math.cos(z),
        sz = Math.sin(z);
    m[0] = cy * cz - sy * sz * sx;
    m[1] = cy * sz + sy * cz * sx;
    m[2] = -cx * sy;
    m[3] = -cx * sz;
    m[4] = cx * cz;
    m[5] = sx;
    m[6] = sy * cz + cy * sz * sx;
    m[7] = sy * sz - cy * cz * sx;
    m[8] = cx * cy;
}
