// A single context follows the coffee through the story. The photograph is
// the surface colour. The water mesh, light and suspended drops move separately.
(() => {
    const phone = matchMedia('(max-width: 820px)');
    const stacked = matchMedia('(max-width: 820px) and (orientation: portrait)');
    const cols = phone.matches ? 72 : 96;
    const rows = phone.matches ? 48 : 64;
    const surface = `#version 300 es
        precision highp float;
        uniform vec4 crop;          // top left and visible fraction of the source
        uniform vec4 motion;        // seconds, scroll position, signed momentum, waking
        uniform vec2 screen, tablet;
        uniform int scene;
        uniform vec3 pixels;        // source width, horizontal and vertical point correction
        uniform bool spray;
        out vec2 uv;
        out vec3 light;
        const vec2 centre=vec2(.705,.455);
        const vec2 axis=vec2(.49,.47);

        mat2 spin(float a){
            float c=cos(a),s=sin(a);
            return mat2(c,s,-s,c);
        }
        float random(float seed){
            vec3 p=fract(vec3(seed)*vec3(.1031,.103,.0973));
            p+=dot(p,p.yzx+33.33);
            return fract((p.x+p.y)*p.z);
        }
        vec4 project(vec2 p,float depth){
            // Distant spray follows the current more slowly than the front rim.
            vec2 v=(p-crop.xy)/crop.zw;
            return vec4((v-.5)*vec2(2.,-2.),0.,1.-depth);
        }

        void main(){
            float t=motion.x,scroll=motion.y,kick=motion.z;
            float phase=t*.64+scroll*3.2;
            if(spray){
                float seed=float(gl_VertexID)+1.;
                float a=random(seed),b=random(seed+430.),c=random(seed+173.);
                float age=fract(b+t*(.095+.245*c)+scroll*(.72+a));
                float size=pow(c,5.);
                vec2 p;
                if(scene==0){
                    // Launch tangentially from the crest. Gravity wins as drops fall.
                    vec2 n=spin(1.1+4.15*a+scroll*.4)*vec2(1,0);
                    vec2 jet=vec2(-n.y,n.x)*(.21+.46*c)+n*(b-.38)*.32;
                    vec2 origin=n*(.282+.136*b);
                    p=centre+(origin+jet*age+vec2(0.,.38*age*(age-.86)))/vec2(1.32,1.);
                }else if(scene==1){
                    // Buoyant bubbles on the wave face. Faster rise for larger bubbles.
                    p=vec2(.26+.66*a,1.-a*.29);
                    p.y-=age*(.59+.32*c);
                    p.x+=.031*sin(8.*age+6.*b)+.124*age;
                }else{
                    // Foam spirals inwards, accelerating as the radius contracts.
                    float r=.57*(1.-age*.89);
                    p=axis+spin(6.283*a-1.08*log(r)+scroll*1.9+t*.4)*vec2(r,0.);
                }
                float z=(c-.5)*.24+.06*sin(6.283*age);
                gl_Position=project(p+vec2(kick*size*.025,-kick*.064*c),z);
                gl_PointSize=clamp(pixels.x*(.0016+.016*size)*(.7+.44*b),1.4,50.);
                light=vec3(motion.w*smoothstep(.0,.18,age)*(1.-smoothstep(.62,1.,age)),c,b);
                uv=p;
                return;
            }
            vec2 grid=vec2(gl_VertexID%(${cols}+1),gl_VertexID/(${cols}+1))/vec2(${cols},${rows});
            uv=crop.xy+grid*crop.zw;
            vec2 p=uv;
            float z=0.,slope=0.,crest=0.;
            if(scene==0){
                vec2 q=(uv-centre)*vec2(1.32,1.);
                float r=max(length(q),.001);
                float theta=atan(q.y,q.x);
                float mass=smoothstep(.075,.29,r)*(1.-smoothstep(.47,.65,r));
                // Three travelling waves run along the splash. The shorter
                // capillary waves propagate faster and catch the key light.
                vec3 wave=theta*vec3(3.,6.,12.)-phase*vec3(1.12,1.76,3.84)+r*vec3(4.,-8.,14.);
                vec3 swell=sin(wave),chop=cos(wave);
                float lift=dot(swell,vec3(.016,.006,.002));
                float current=dot(chop,vec3(.019,.007,.002))+.068*scroll+.022*kick;
                p=centre+spin(current*mass/r)*q*(1.+lift*mass/r)/vec2(1.32,1.);
                z=mass*(.038*swell.x+.013*chop.y+.036*kick);
                slope=mass*dot(chop,vec3(.13,.065,.043));
                crest=mass*swell.z;
            }else if(scene==1){
                vec3 wave=uv.x*vec3(11.,23.,49.)+uv.y*vec3(5.,-8.,28.)-phase*vec3(1.62,2.62,4.04);
                vec3 swell=sin(wave),chop=cos(wave);
                float mass=smoothstep(.29,.83,uv.y+uv.x*.81);
                p+=mass*vec2(dot(chop,vec3(.014,.005,.0015)),dot(swell,vec3(.019,.007,.0025)));
                p+=vec2(.031,-.047)*(scroll-1.+kick*.45);
                z=mass*(.042*swell.x+.023*chop.y+.04*kick);
                slope=mass*dot(chop,vec3(.125,.073,.036));
                crest=mass*swell.z;

                // Convert the actual tablet position back through the push-in
                // on the liquid layer. The wake follows a reversed scroll too.
                float impact=smoothstep(.29,.52,scroll)*(1.-smoothstep(.64,.94,scroll));
                vec2 pivot=vec2(.7,.5);
                float zoom=1.2-.2*smoothstep(.03,.99,scroll);
                vec2 source=pivot+(tablet-pivot)/zoom;
                vec2 aspect=screen/min(screen.x,screen.y);
                vec2 offset=(grid-source)*aspect;
                offset.y=(offset.y-.085)*1.28;
                offset.x+=.13*offset.y;
                // A pressure wave travels away from the leading edge. The
                // trough darkens the liquid and the crest bends the key light.
                float r=max(.004,length(offset));
                float front=r-.105-.67*(scroll-.31);
                float pulse=impact*(1.-smoothstep(.055,.275,abs(front)));
                float ring=front*32.+.62*sin(t*1.4+offset.x*18.+offset.y*7.);
                float ridge=pulse*cos(ring);
                p+=crop.zw/aspect*(offset/r)*(.014*pulse*sin(ring));
                z+=.035*ridge;
                slope+=.23*ridge;
                crest+=.65*ridge;
            }else{
                vec2 q=uv-axis;
                float r=length(q);
                float angle=atan(q.y,q.x);
                float well=1.-smoothstep(.0,.54,r);
                float spiral=angle*3.-13.*r-phase*1.3;
                float ripple=sin(spiral);
                // The broad spiral reverses with the photograph. Keep the
                // foam alive without driving the entire cup against a gesture.
                float turn=(.12*sin(3.*scroll-4.*r)+1.12*(scroll-.5)+.1*kick)*well;
                p=axis+spin(turn+.012*ripple)*q*(1.+.014*cos(spiral));
                z=well*(-.17+.07*ripple)+.02*sin(2.*spiral);
                slope=.1*cos(spiral)+.07*sin(angle*5.-r*34.-phase*1.8);
                crest=sin(spiral*2.);
            }
            // Pin the outside of the mesh to avoid exposing the image boundary.
            vec2 edge=min(grid,1.-grid)*crop.zw;
            float edgeEase=max(0.,1.-3.*min(edge.x,edge.y));
            // At rest the mesh is the photograph itself. It wakes from there.
            float weight=(1.-edgeEase*edgeEase)*motion.w;
            gl_Position=project(mix(uv,p,weight),z*weight);
            light=vec3(slope,crest,abs(kick))*weight;
        }`;
    const lighting = `#version 300 es
        precision highp float;
        in vec2 uv;
        in vec3 light;
        uniform sampler2D coffee;
        uniform bool spray;
        uniform int shade;
        uniform vec2 screen;
        uniform vec3 pixels;
        out vec4 colour;
        void main(){
            if(spray){
                // The curved drop magnifies a small, inverted patch of its surroundings.
                vec2 p=(gl_PointCoord*2.-1.)*pixels.yz;
                float r=dot(p,p);
                if(r>1.) discard;
                vec3 n=vec3(p,sqrt(1.-r));
                vec3 refracted=texture(coffee,uv-p*.018*(1.+n.z)).rgb;
                float glint=pow(max(0.,dot(n,vec3(.24,-.69,.68))),24.);
                float rim=r*r;
                float gold=smoothstep(.15,.88,n.y-.26*n.x);
                vec3 amber=vec3(.92,.417,.044)*(rim*.74+gold*.81);
                vec3 value=refracted*vec3(.71,.55,.29)+amber+glint*vec3(2.,1.91,1.5);
                colour=vec4(value,light.x*(.5+.47*light.y)*(1.-smoothstep(.68,1.,r)));
            }else{
                vec3 base=texture(coffee,uv).rgb;
                // Broad caustics, moving specular ridges and an orange backlight.
                float foam=smoothstep(.28,.94,base.g+.23*base.b);
                float spec=foam*smoothstep(.55,1.,light.y)*.19;
                vec3 back=vec3(.14,.029,.006)*base.r*light.z;
                colour=vec4(base*(1.+light.x)+spec*vec3(1.,.85,.65)+back,1.);
            }
            if(shade!=0){
                vec2 v=gl_FragCoord.xy/screen;
                if(shade==1){
                    colour.rgb=mix(vec3(.062,.035,.035),colour.rgb,min(1.,v.y/.16));
                    float dusk=mix(.71,.50,min(v.x/.36,1.))*(1.-clamp((v.x-.36)/.32,0.,1.));
                    colour.rgb=mix(colour.rgb,vec3(.071,.012,.012),dusk);
                }else{
                    colour.rgb=mix(vec3(.062,.035,.035),colour.rgb,min(1.,v.y/.12));
                    float dusk=.86*clamp((v.y-.42)/.28,0.,1.)+.14*clamp((v.y-.70)/.30,0.,1.);
                    colour.rgb=mix(colour.rgb,vec3(.034,.004,.001),dusk);
                }
            }
        }`;

    // A strip per row reuses both adjacent vertices. The all-ones index is
    // the fixed restart marker in WebGL 2, so all rows fit one draw.
    const stripLength = rows * (2 * (cols + 1) + 1);
    function strips() {
        const indices = new Uint16Array(stripLength);
        for (let y = 0, i = 0; y < rows; y++) {
            for (let x = 0; x <= cols; x++) {
                const a = y * (cols + 1) + x;
                indices[i++] = a;
                indices[i++] = a + cols + 1;
            }
            indices[i++] = 0xffff;
        }
        return indices;
    }

    window.createEspresso = async (canvas, compactGPU, touch = false) => {
        const gl = canvas.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            powerPreference: 'low-power',
        });
        canvas.style.opacity = 0;

        if (!gl) return null;
        const program = gl.createProgram();
        for (const [type, src] of [
            [gl.VERTEX_SHADER, surface],
            [gl.FRAGMENT_SHADER, lighting],
        ]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, src);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        const compiler = gl.getExtension('KHR_parallel_shader_compile');
        gl.linkProgram(program);
        if (compiler) {
            while (
                !gl.isContextLost() &&
                !gl.getProgramParameter(program, compiler.COMPLETION_STATUS_KHR)
            )
                await new Promise(resolve => requestAnimationFrame(resolve));
        }
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            return null;
        }
        gl.useProgram(program);
        const u = {};
        for (const name of [
            'scene',
            'crop',
            'motion',
            'pixels',
            'shade',
            'screen',
            'spray',
            'tablet',
        ]) {
            u[name] = gl.getUniformLocation(program, name);
        }
        const indices = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, strips(), gl.STATIC_DRAW);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        const textures = new Map();
        const campaign = document.getElementById('campaign');
        const views = { swirl: { aspect: 1, x: 0.5, y: 0.5 } };
        let current,
            fence,
            width,
            height,
            resized = true,
            disposed = false,
            awake = 0,
            lastSeconds = 0;
        // Measure the stationary source boxes after layout. Moving the canvas
        // between them must never force layout or resize its drawing buffer.
        const observer = new ResizeObserver(entries => {
            for (const { target, contentRect: box } of entries) {
                if (!box.width || !box.height) continue;
                const cup = target === campaign;
                const style = getComputedStyle(target);
                const placement = cup
                    ? style.objectPosition
                    : style.backgroundPosition.split(',').pop().trim();
                const [x, y] = placement.split(' ').map(parseFloat);
                views[cup ? 'cup' : 'liquid'] = {
                    aspect: box.width / box.height,
                    x: x / 100,
                    y: y / 100,
                    mask: cup ? style.maskImage : 'none',
                };
                if (cup) continue;
                // A phone gets one small surface shared by the three shots.
                // Keep its buffer fixed even as a square exposure turns.
                const limit = touch ? 360000 : compactGPU || phone.matches ? 640000 : 1152000;
                const scale = Math.min(
                    devicePixelRatio,
                    2,
                    Math.sqrt(limit / (box.width * box.height))
                );
                width = Math.round(box.width * scale);
                height = Math.round(box.height * scale);
            }
            resized = true;
        });
        observer.observe(campaign);
        observer.observe(document.querySelector('#journey .liquid'));
        function texture(scene) {
            if (textures.has(scene)) return textures.get(scene);
            const img = scene === 'cup' ? campaign : new Image();
            const entry = { img, map: null };
            textures.set(scene, entry);
            if (scene !== 'cup') {
                img.src =
                    scene === 'liquid'
                        ? '/assets/story/crema.avif'
                        : '/assets/science/crema-720.webp';
            }
            img.decode()
                .then(async () => {
                    if (disposed) return;
                    // Prepare the next image off the draw path. Direct AVIF
                    // conversion in texImage2D can stall a phone mid-swipe.
                    const bitmap =
                        touch && scene !== 'cup' && window.createImageBitmap
                            ? await createImageBitmap(img).catch(() => null)
                            : null;
                    try {
                        if (disposed) return;
                        entry.map = gl.createTexture();
                        gl.bindTexture(gl.TEXTURE_2D, entry.map);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                        gl.texImage2D(
                            gl.TEXTURE_2D,
                            0,
                            gl.RGBA,
                            gl.RGBA,
                            gl.UNSIGNED_BYTE,
                            bitmap ?? img
                        );
                    } finally {
                        bitmap?.close();
                    }
                })
                .catch(() => {}); // The still image underneath remains usable.
            return entry;
        }
        function hide() {
            canvas.style.transition = 'none';
            canvas.style.opacity = 0;
        }
        function dispose() {
            if (disposed) return;
            disposed = true;
            hide();
            observer.disconnect();
            canvas.removeEventListener('webglcontextlost', dispose);
            if (fence) gl.deleteSync(fence);
            gl.deleteProgram(program);
            gl.deleteBuffer(indices);
            for (const { map } of textures.values()) gl.deleteTexture(map);
            textures.clear();
        }
        canvas.addEventListener('webglcontextlost', dispose, { once: true });
        function paint(scene, seconds, position, velocity, tablet) {
            if (disposed) return false;
            if (current !== scene) {
                current = scene;
                awake = 0;
                lastSeconds = seconds;
                hide();
                resized = true;
            }
            const { img, map } = texture(scene);
            // Decode the next exposure during the turn, while the current
            // splash is already fading. A first visit at rest still loads
            // only the opening image.
            if (scene === 'cup' && position > 0.26) texture('liquid');
            if (!map || !width || !height || !views[scene]) return false;
            // Leave the previous exposure on screen if the GPU is busy.
            // The next tick supplies the latest position, even on reversal.
            if (fence) {
                if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
                gl.deleteSync(fence);
                fence = null;
            }
            if (resized) {
                resized = false;
                if (canvas.width !== width) canvas.width = width;
                if (canvas.height !== height) canvas.height = height;
                gl.viewport(0, 0, width, height);
                // Fit the source to the CSS box. Correct the point sprites
                // separately so stretching the buffer keeps droplets round.
                const { aspect, x, y, mask } = views[scene];
                const fit = (aspect * img.naturalHeight) / img.naturalWidth;
                const sx = Math.min(1, fit),
                    sy = Math.min(1, 1 / fit);
                const dx = Math.max(1, (aspect * height) / width);
                const dy = Math.max(1, width / (aspect * height));
                gl.uniform4f(u.crop, (1 - sx) * x, (1 - sy) * y, sx, sy);
                gl.uniform3f(u.pixels, (width * dx) / sx, dx, dy);
                gl.uniform2f(u.screen, width, height);
                gl.uniform1i(u.scene, scene === 'cup' ? 0 : scene === 'liquid' ? 1 : 2);
                // The phone title crosses the foam with its own moving gradient.
                const grade = scene === 'liquid' && !(touch && stacked.matches);
                gl.uniform1i(u.shade, grade ? (phone.matches ? 2 : 1) : 0);
                canvas.style.maskImage = mask ?? 'none';
                canvas.style.transition = 'opacity .22s ease';
                canvas.style.opacity = 1;
            }
            gl.bindTexture(gl.TEXTURE_2D, map);
            // Swell up from the still over about a second at the opening.
            awake = Math.min(1, awake + (seconds - lastSeconds) / (scene === 'cup' ? 1.2 : 0.5));
            lastSeconds = seconds;
            const wake = awake * awake * (3 - 2 * awake);
            gl.uniform4f(u.motion, seconds, position, velocity, wake);
            if (scene === 'liquid' && tablet) gl.uniform2fv(u.tablet, tablet);
            gl.uniform1i(u.spray, 0);
            gl.disable(gl.BLEND);
            gl.drawElements(gl.TRIANGLE_STRIP, stripLength, gl.UNSIGNED_SHORT, 0);
            gl.enable(gl.BLEND);
            gl.uniform1i(u.spray, 1);
            gl.drawArrays(gl.POINTS, 0, touch ? 80 : compactGPU ? 110 : 220);
            fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            return true;
        }
        return { paint, dispose };
    };
})();
