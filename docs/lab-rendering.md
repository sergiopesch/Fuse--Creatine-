# Rendering coffee and the FUSE lab

Use this as a shot plan and profiling guide. Judge the wide shot by the room's natural light, the close-up by the instant the square meets the coffee, and a camera move by how quickly it follows the visitor's hand.

## Profile the homepage scroll

1. Compare the built homepage in the same browser, viewport and device pixel ratio. Start with motion enabled. After the block appears, scroll from the top to the lab heading and back over 7.2 seconds each way. Repeat with real wheel or touch input and reverse halfway through each crossfade. Check a cold start separately.
2. Record animation frame intervals, the longest interval and main-thread tasks of at least 50 ms. Separate hardware and software rendering results. In particular, Chromium with SwiftShader normally skips the secondary coffee surface. The browser suite loads it independently to verify that moving between shots never resets the drawing buffer.
3. Watch the coffee and block canvas dimensions. They should only change on a layout or display change. At the same pose a small wheel tick should keep the inspection grid. Sustained gestures and missed deadlines can select a smaller WebGL viewport with matching clipping. Full detail should return after the last scroll sample. When a GPU fence is pending, reuse the last pose while the outer transform follows the reader.
4. Check the type at entry, mid-chapter and exit with a product answer expanded. The CSS view timeline and the JavaScript fallback use the same stage height. On a phone also check portrait, landscape and toolbar changes. Toggle reduced motion at Product, Science and the lab heading. Each should keep its place even when the browser bars change the height available to the page.
5. Reverse across the last beaker reflection. The rim should meet the pendant and settle on the same crop as the opening lab frame. Check that the website and room share a versioned poster URL, including at 920 × 1000. An AVIF error should still reveal the studio fallback.

For a slow pass, include the footer and take 34 seconds each way. Check the header two pixels apart at 0.72 and 1.33 stage heights. On the second research photo, take ten one-pixel steps at 100 ms intervals and retrace them. The coffee should turn back immediately and finish at its starting angle. When measuring frame times, repeat without recording and use native touch and wheel input. Keep the browser in charge of scroll, momentum and keyboard navigation.

[The camera](../js/studio-loader.js) samples the same poses for native view timelines and the JavaScript fallback. Check the block, shadow, powder, copy and coffee together when reversing over an expanded answer. At the beaker, reverse around 40% of the last move. Watch for stationary frames between the two moving shots. Recheck with the research notes open. In landscape, compare the stage height to `100lvh` with at least 50 px of browser controls. The frame should cover the screen when they retract and the text should clear them when visible.

## Profile the pilot floor

Cold-load `/research-lab`. Check that you can adjust a setting before the team appears. Compare a stationary camera with a continuous walk, a station change and an enlarged instrument. The [floor renderer](../graphics/pilot-floor.js) targets up to 3840 × 2160 pixels on capable displays. Check the canvas drawing buffer as well as the screenshot dimensions. Sustained frame misses lower the rendering budget. The software path reuses the room's colour and depth at rest and limits resolution in motion. Reduced motion skips the travel animation and idles between jobs.

In a compact room view, **Auto-run** leaves the instrument off the floor until the visitor chooses **Enlarge instrument**. Its drawing buffer should stay idle while hidden. Verify this in portrait and landscape. Muted handoffs stay out of the way. An explicit question, the split measurement and the final verdict still show captions. Check the same route with sound enabled for the full dialogue. In Data Saver the background is static, so the animated instrument and captions stay visible.

Use **Auto-run** and inspect the drop in both views. The jaws release about 447 ms into Mixing. Contact follows at 625 ms, after a simulated 156 mm fall. Both views follow the same ballistic path and damped immersion curve. The instrument also samples the Rust wave field when available. Check zero rpm separately from the stirred sample. Only the enlarged instrument should draw while it fills the screen. Compare with the [model notes](pilot-science.md) when changing timing or the mass display.

Stay with the default run through the last seconds of Mixing. Watch the independent witness vial fill at the tap, travel with Pipette and rise into Max’s hand. As Max receives the vial, the reader takes a separate sample. Check that the camera frames both the vial and the illuminated intake before it follows Max’s lift. The optical sweep should begin only after the cell is full. The camera should stay clear of the courier and yield immediately to walking. Check the head turn before the grip and the settling hair on Nina, Ava and Mira. The [Astra study](astra-study.md) describes the reference material, camera sweep and startup measurements.

## Keep the same scale from the die to the reader

The dimensions in [pilot-scale.js](../graphics/pilot-scale.js) are in metres. Change them first when a drawing or a physical sample becomes available. The [instrument](../graphics/pilot-macro.js), [floor](../graphics/lab-apparatus.js) and release clock share the same seat, liquid surface and gravity. A change of viewpoint must leave the mass, remaining time and stir angle intact.

- The [glTF coordinate system](https://github.com/KhronosGroup/glTF/blob/main/specification/2.0/Specification.adoc#coordinate-system-and-units) puts +Y up and +Z forward. The supplied Blender tablet is two design units across. In the laboratory its marked face points up after a quarter turn about X. The scale factor is 0.0095 metres per design unit. The fallback uses physical dimensions directly.
- Blender’s [armature deformation](https://github.com/blender/blender/blob/main/source/blender/blenkernel/intern/armature_deform.cc) combines bone influences in the rest frame. The [glTF skinning tutorial](https://github.com/KhronosGroup/glTF-Tutorials/blob/main/gltfTutorial/gltfTutorial_020_Skins.md) shows how inverse bind matrices remove that frame. The lab uses jointed meshes and a fitted uniform. Keep the exported ankle pivots and compensate for the whole parent chain when planting a foot. The two shoe shadows read the final world transforms and lift with the shoes. They share the existing instanced draw for all body shadows.
- Use the [Three.js perspective projection](https://github.com/mrdoob/three.js/blob/r187/src/cameras/PerspectiveCamera.js) to set the field of view. A vertical gate at distance d spans 2d tan(fov / 2). The press and glass have different gates. Check both with the real off-axis projection and the caption area on a phone. The one-second camera lead is specific to following the automatic pour. Manual travel and conversations keep priority.
- [Blender focus distance](https://github.com/blender/blender/blob/main/source/blender/blenkernel/intern/camera.cc) and [Three.js bokeh](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/shaders/BokehShader.js) informed the focus on the work plane. The camera focuses on the specimen at close range. A soft shadow in the liquid tightens with decreasing clearance. The room’s shadow map stays static.
- Following [MDN’s WebGL recommendations](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), batch repeating geometry, avoid framebuffer churn, and profile the drawing buffer. The floor holds the movement resolution for 150 ms over short gaps in a swipe. Reduced motion bypasses that delay.

To regenerate the instrument profile alone, run `blender -b -t 4 -P graphics/blender/block.py -- --lab-profile --output assets/lab/bench`. The camera sits 9° above the side of the compact. The image includes transparent padding around the face. Run `npm test -- --runInBand tests/pilot-scale.test.js tests/pilot-follow.test.js` after camera or tooling changes. Regenerate both orientations with `npm run graphics && node scripts/pilot-stills.cjs`. Compare the logged overview pins with [pilot-markers.js](../graphics/pilot-markers.js).

## Fit the fictional crew

The same six fictional portraits provide the notebook photos, caption avatars, facial textures, hair colours and neck shading. The original meshes projected these images onto similar heads. The new Blender export builds a separate jaw, brow, cheek and nose from each portrait. The eyes and mouth are open loops with separate surfaces. A blink brings the two eyelid edges together and an open jaw exposes a recessed mouth. Hair roots are fitted to the head by ray casting during export.

- [MediaPipe Face Mesh](https://github.com/google-ai-edge/mediapipe/blob/v0.10.21/docs/solutions/face_mesh.md) describes the weak-perspective landmarks and the attention model. Run this once on each source portrait. Use the two iris centres for the local horizontal axis and scale. Roll and pitch belong to the actor controller. The depth of a profile from one image is an estimate. The back of the skull, ears and hair volume are modelled in Blender.
- The [MediaPipe tessellation](https://github.com/google-ai-edge/mediapipe/blob/v0.10.21/mediapipe/python/solutions/face_mesh_connections.py) supplies 852 triangles. The outer 36 vertices form the join with the cranium. Keep [the modified topology notice and Apache licence](../assets/vendor/mediapipe-LICENSE.txt) with the exported models.
- The [glTF morph target specification](https://github.com/KhronosGroup/glTF/blob/main/specification/2.0/Specification.adoc#morph-targets-overview) and [Three.js face example](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_morphtargets_face.html) describe how expression weights compose. Preserve the seven target names and order in [the regression test](../tests/pilot-portraits.test.js). The [Three.js shader](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/morphtarget_vertex.glsl.js) adds weighted offsets to the neutral surface. Check the most open vowel, a blink and a gaze change together.
- [Crew lighting](../graphics/lab-portrait.js) softens the portrait shadows and rolls off strong light from the coffee bar. The temple uses filtered colour from the same portrait to limit stretching in profile. Both the software and full room apply it. This approximates the appearance of skin under the lab lights.

### Inspect a turn from behind

Use the same neutral light and camera distance from behind, three-quarter rear, profile, three-quarter front and straight on. Repeat in the working light while a researcher turns and reaches. Inspect the silhouette against the wall and the collar against the darker back of the neck.

- **Skull and neck.** [OpenStax on the lateral skull](https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46355/index.cnxml) and [neck muscles](https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46484/index.cnxml) locate the mastoid behind the ear. Taper the jaw underneath it and fan the neck muscles toward that point. Use the centre of the throat for the beard shadow and cheek samples for the nape. The [MakeHuman base](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj) was a scale reference for the pinna. Each ear has a rolled rim, a forked inner ridge, a recessed bowl and a lobe, with dimensions and cant varying by person.
- **Eyes.** [OpenStax on sensory anatomy](https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46577/index.cnxml) and the [HDRP eye material](https://github.com/Unity-Technologies/Graphics/blob/master/Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Eye/Eye.hlsl) distinguish corneal reflection from the iris underneath. [The portrait shader](../graphics/lab-portrait.js) projects the lamp and view directions onto the turning head. Both eyes must reflect the light on the same side. The highlight fades at distances where it would flicker.
- **Hair.** Compare the strand lighting in [HDRP Hair](https://github.com/Unity-Technologies/Graphics/blob/master/Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Hair/Hair.hlsl) and [TressFX](https://github.com/GPUOpen-Effects/TressFX/blob/master/src/Shaders/TressFXRendering.hlsl). [Blender](../graphics/blender/team.py) fits the undercoat to the skull and shapes fine ribbons over it. The blue channel stores position across a lock. [Three.js](../graphics/lab-hair.js) recovers a root-to-tip direction from those edges once per load. A broad tinted reflection and a finer glint follow the lock. Fade subpixel fibres and check for light leaking through the nape.

The crew uses Meshopt's KHR colour filtering. The standalone block decoder still expects EXT. Exercise the raw and packed paths after changing either. The 2026-12-15 build transferred 396,853 bytes for the crew and 27,567 for the block before separate portrait requests. Keep the combined pair below 430,000 bytes.

### Body fitting and facial motion

[Anyone3D](https://github.com/CharlieDreemur/Anyone3D/tree/df4a4f13410584deb6c6c06ad25b70471f830c8f) fits heads to portraits. We adapted its Gaussian displacement field to [fit the coats](../graphics/blender/garment_fit.py) from sixteen pattern controls. Adjust the shoulder drop, waist, chest, back, seat and hem in millimetres. The measurements are art direction for fictional characters. The collar, placket, pockets and stitching move with the pattern. The lower teeth and tongue follow the jaw while the upper incisors stay fixed. The [Anyone3D licence](../assets/vendor/anyone3d-LICENSE.txt) covers the adapted code.

[Charbaby](https://github.com/directed-games/charbaby/tree/f9e3888c232875715fc14357ba4c1a1d5b37bc47) separates facial expression, speech, gaze and material layers. The lab adapts its [control composition](https://github.com/directed-games/charbaby/blob/f9e3888c232875715fc14357ba4c1a1d5b37bc47/src/charbaby/rig/control_composition.py) and [eye shading](https://github.com/directed-games/charbaby/blob/f9e3888c232875715fc14357ba4c1a1d5b37bc47/web/charbaby-materials-webgpu.js) to seven controls and a single WebGL 2 portrait material. The lids follow vertical gaze. The shader darkens the iris rim and upper lid, adds a wet lower edge and varies skin roughness. [Charbaby’s licence](../assets/vendor/charbaby-LICENSE.txt) ships alongside the site. The build uses the existing FUSE portraits and meshes. It needs no third-party model weights, hosted reconstruction service or GPU training.

1. Rebuild the team with Blender and run `npm run graphics`. [The uniform](../graphics/lab-garment.js) binds five panels in the neutral pose before the first frame. Keep the named arm, forearm, hip, shin and ankle pivots intact. Sleeve bends follow intermediate elbow joints. Each researcher has one skinned clothing draw. Keep it out of rigid multi-draw batches.
2. Run `python3 scripts/pilot-voices.py --lips-only` with NumPy and FFmpeg to analyse the existing recordings. Mouth width and rounding are estimates from the two low vowel resonances in each 40 ms window. They share playback time with the jaw and gestures. A muted reply uses the same tracks. Regenerate the recordings too after editing the words.
3. Run `npm test -- --runInBand tests/pilot-portraits.test.js tests/pilot-gait.test.js tests/pilot-crew.test.js`. The tests compare triangle orientation under speech and gaze on the raw and packed models, bend an elbow and the opposite knee, and measure sole contact during a turning sidestep and its reverse. Small offsets round independently during packing. Check the lash line just before a blink closes.
4. Watch Jules hand the batch to Nina, then check the console contact, Mira’s tablet, Ava’s cup and Max receiving the vial. Ask for help during a job, interrupt by walking and try reduced motion. A colleague should look at the speaker before looking down at the sample. Regenerate the station views below after visual changes.

Only refit when replacing a fictional 412 × 412 portrait. Use a separate Python 3.12 environment with `mediapipe==0.10.21`. Run `python graphics/blender/fit_portraits.py` and inspect the source crop, neck and hair swatches before [rebuilding with Blender](../README.md#regenerating-the-models). The browser never loads MediaPipe, uses a webcam or processes a visitor image.

At each numbered station select **Ask**. Check that the eyes and mouth stay clear of controls and captions on a phone. The camera should clear the central glass, the conversation should finish at the instrument and walking should interrupt the move. Repeat with reduced motion and with Data Saver. Keep the live controls and batch clock available while a reply is playing.

## Regenerate the station views

The opening view, the six workstations and six conversations come from the same simulated floor with separate portrait and landscape cameras. Run the commands below from the repository root with Chromium installed for Playwright. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` if using a system binary.

```sh
npm run graphics
node scripts/pilot-stills.cjs
```

The [capture script](../scripts/pilot-stills.cjs) runs the full lighting path in an isolated local page and encodes 26 AVIFs. Verify the normalised home coordinates against [the pin placement](../graphics/pilot-markers.js) after changing the camera or equipment. The fallback uses one crop at a time. Select **Lab book → Room graphics** to switch renderers mid-batch. Data Saver and browsers without WebGL 2 use the matched stills without downloading the 3D cast. Only the live instrument inset represents the batch on a static background.

The original scripted shot sequence is available under `?view=bench`. Its directed room is at `?view=archive`.

## Start with a Blender reference

Render three Cycles stills of the same cup. Look across the rim, straight down and through the vessel wall. Match the browser camera, scale and exposure. Use a broad window as the key light, a dark card opposite it to shape the reflection, and a narrow warm pendant to trace the curved edge of the liquid. Keep the richest reds on the FUSE mark and let them appear as small reflections on nearby metal.

Use [Principled BSDF](https://github.com/blender/blender/blob/main/source/blender/nodes/shader/nodes/node_shader_bsdf_principled.cc) to tune roughness and refraction separately. Inspect the exported GLB. The [Blender glTF exporter](https://github.com/KhronosGroup/glTF-Blender-IO/blob/main/addons/io_scene_gltf2/blender/exp/material/extensions/ior.py) skips a linked index of refraction (IOR) input and only exports the extension alongside transmission, volume or specular. Set critical values explicitly in the browser when needed.

## Give the surface depth and motion

| Cue    | Practical treatment                                                                                                                                                                                                                                                                                                                                            |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gloss  | Start with water as an optical approximation. [Khronos lists an index of refraction of 1.33](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_ior/README.md), giving about 2% reflection straight on in air. Increase reflection at grazing angles. Broaden the highlight over crema and keep breaks of dark liquid glossy. |
| Depth  | Darken long paths through coffee and leave a thin amber edge against the glass. Approximate transmission per colour channel with `exp(-absorption * distance)` in linear light. [Volume attenuation](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_volume/README.md) accounts for absorption. Model foam separately.     |
| Impact | Use one contact time for the depression, outward ripple, droplets and sound. Let the ripple decay while the larger swirl persists. Deform the silhouette with vertices and derive the reflection normal from the displaced surface.                                                                                                                            |
| Flow   | Follow the [Three.js Water2 example](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/objects/Water2.js) for two normal samples half a cycle apart. Crossfade as each wraps. Vary angular speed with radius so flecks stretch into arcs. For a small cup, test a cached environment in place of Water2's extra reflection and refraction renders.     |

Filter the environment once with [PMREM](https://github.com/mrdoob/three.js/blob/r187/src/extras/PMREMGenerator.js) so rough steel and smooth coffee reflect the same room at different sharpness. Keep lighting calculations linear. Use `SRGBColorSpace` for ordinary colour photographs and `NoColorSpace` for roughness and normal maps. Apply tone mapping and display conversion once at [final output](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/postprocessing/OutputPass.js).

## Get the first useful frame on screen

1. Show a still matched to the opening pose and keep controls usable. For below-fold scenes, use an [intersection observer](https://github.com/mdn/content/blob/main/files/en-us/web/api/intersection_observer_api/index.md) with a positive margin to start loading before entry. Prioritise the visible shot over distant props.
2. Overlap model loading and image decoding. Set the lighting and environment before calling [`renderer.compileAsync`](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js). [Parallel shader compilation](https://github.com/KhronosGroup/WebGL/blob/main/extensions/KHR_parallel_shader_compile/extension.xml) permits non-blocking status checks where supported. Texture uploads are separate. Use `renderer.initTexture` for first-shot maps if profiling shows a hitch.
3. Render the current scroll position behind the still before revealing the canvas. Keep a still and controls available if WebGL fails. On [context restoration](https://github.com/mdn/content/blob/main/files/en-us/web/api/htmlcanvaselement/webglcontextrestored_event/index.md), rebuild invalid resources and redraw the same pose.

## Spend the frame budget where it shows

- **Repeated props.** Group identical jars, lids and leaves by geometry and material with [InstancedMesh](https://github.com/mrdoob/three.js/blob/r187/src/objects/InstancedMesh.js). Split groups by bench so off-camera shelves can disappear together. Recompute bounds after moving instances. For different geometries sharing a material, benchmark `BatchedMesh` on devices with and without `WEBGL_multi_draw`. Three.js falls back to separate draws without it.
- **Light and glass.** Cache [static shadows](https://github.com/mrdoob/three.js/blob/r187/src/lights/LightShadow.js) until the light or casters change. Give hands and vessels small moving contact shadows. Reserve [physical transmission](https://github.com/mrdoob/three.js/blob/r187/src/materials/MeshPhysicalMaterial.js) for the nearest glass. Test the cost of overlapping transparent surfaces and full-screen blur independently.
- **Input.** Store the latest pointer or scroll position. Sample it once per [animation frame](https://github.com/mdn/content/blob/main/files/en-us/web/api/window/requestanimationframe/index.md). Derive the main pose from progress so reversing retraces the shot. Use elapsed time for steam and other ambient movement. Pause hidden scenes and honour reduced motion with a steady composition.
- **Pixels.** Keep the CSS size fixed. Cap the drawing buffer during movement. For a pixel budget of `P`, limit the device pixel ratio to `sqrt(P / (cssWidth * cssHeight))`. Restore detail after settling. Halving both dimensions shades one quarter as many pixels per full-screen pass. For [Canvas 2D](https://github.com/mdn/content/blob/main/files/en-us/web/api/canvas_api/tutorial/optimizing_canvas/index.md), cache dial markings offscreen and redraw changing values only when they change.

## Compare before and after

Record a cold load, a fast reverse scroll, a walk past the benches and a close-up of the drop on a phone and a laptop. Log time to first visible 3D frame, input-to-visible response, median and 95th-percentile frame intervals, draw calls and triangles. At 60 Hz the browser has about 16.7 ms per frame.

Set `renderer.info.autoReset = false`, read counters after all passes and call `renderer.info.reset()` once per frame. Follow [MDN's WebGL guidance](https://github.com/mdn/content/blob/main/files/en-us/web/api/webgl_api/webgl_best_practices/index.md) and avoid synchronous pixel reads in the render loop. Change one variable per run. If reducing resolution helps more than removing distant props, investigate pixel shading and overdraw first.

## Character acting and the 120 Hz bench

The reference cup establishes what counts as a good result. Keep the glass in the same screen position as the view cuts from Mira and Theo to the press, then to Max inspecting flecks and Ava comparing flavour. The wides and close-ups use still artwork so a visitor can start without loading the room. A short break-up time can still leave residue. The repeat trial asks whether the middle setting holds up and the last shot calls for a real taste panel.

### Directing the room

- [MediaPipe’s facial channels](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/cc/vision/face_landmarker/face_blendshapes_graph.cc) separate lids, gaze, jaw and mouth shapes. In [lab-performance.js](../graphics/lab-performance.js) let the eyes settle on a partner, ease through a blink on a handoff and blend mouth poses across sound changes. These are authored cues. No camera or face tracking is involved.
- [Khronos on skinning](https://github.com/KhronosGroup/glTF-Tutorials/blob/main/gltfTutorial/gltfTutorial_020_Skins.md) and the [Three.js IK solver](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/animation/CCDIKSolver.js) explain joint transforms and reach limits. Here the Blender parts pivot locally. Check for shoulder lift before the hand moves, a steady grip on the cup and a neck that compensates for the torso. Inspect all six people from the roster as well as the moving camera.
- The [Three.js scattering example](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/shaders/SubsurfaceScatteringShader.js) informed the warm light along thin facial edges. The room approximates that cue with a shader and portrait fill. Following [WebGL performance guidance](https://github.com/mdn/content/blob/main/files/en-us/web/api/webgl_api/webgl_best_practices/index.md), keep the buffer budget adaptive and check the combined packed models against the browser test.

### Timing the impact

The [Rust Wasm target](https://github.com/rust-lang/rust/blob/master/src/doc/rustc/src/platform-support/wasm32-unknown-unknown.md) supports a small standalone module. [Rapier’s integration parameters](https://github.com/dimforge/rapier/blob/master/src/dynamics/integration_parameters.rs) illustrate the link between timestep and numerical behaviour. This scene needs a single falling object and a radial wave, so it uses a dedicated solver with no engine dependency.

The browser supplies an absolute tick. Each tick lasts 1/120 of a presentation second. Gravity uses a 78 mm glass diameter and 9.4× slow motion. Contact splits one step into dry and wet intervals. A damped spring approximates buoyancy. A wave travels through 64 samples from centre to wall, with taps and drags supplying impulses. JavaScript reads the same slice of Wasm memory on every draw. The display can draw fewer frames without changing the trajectory.

Run [the solver tests](../tests/bench-physics.test.js) after rebuilding. Compare the same tick at 30, 60 and 120 draws per second, seek backwards and check contact, decay and pause. Block physics.wasm in a fresh browser context and check that the analytic fallback still plays. Neither solver predicts dissolution, residue or taste.

## Historical measurements of the first bench release

The earlier landing view at `78ae61a` waited for a Three.js room. The new entry point puts the animated coffee and capsule on screen first. The room and animated researchers load when requested. A lighting cache also helps the room on software renderers.

These are median cold starts across three fresh browser sessions per version. Each run used a local production build and a warm API in Chromium 156 on Linux with SwiftShader. The phone column uses emulation. Times measure the first visible drawing of the animated subject with the pause control enabled. One desktop room run still had no moving subject at the 18-second cutoff. That run ranks last. The timings precede the final CSS compositing and caption refinements.

| Measure                   | Earlier room | New bench |
| ------------------------- | -----------: | --------: |
| Desktop at 1440 × 900, 1× |      15.50 s |    0.61 s |
| Phone at 390 × 844, 3×    |      10.85 s |    0.75 s |
| Desktop initial resources |      1.96 MB |   0.54 MB |
| Phone initial resources   |      1.96 MB |   0.73 MB |

Initial resources count HTTP body bytes for requests started in the first five seconds, with identity encoding. To repeat, use a fresh browser context for each run with motion enabled and sound off. Capture navigation and resource timing, then observe the first animation frame after `bench-ready` with the canvas and controls visible. For the earlier room, observe the first WebGL draw visible through the cover.

There is a trade-off on software rendering. The moving scene kept the CPU busy throughout the sample. The earlier version spent much of the same window waiting for a frame. Separate time to first motion from steady-state energy use. Check performance again on physical devices and mobile networks before making device-specific claims.

The desktop composition supports a 3840 × 2160 viewport. Its room source is 1672 × 941 and the glass and instrument are separate images. The foreground canvas uses a per-frame cost limit so it can give up pixels during sustained slow frames. The trial script controls the reported outcomes. Gravity, drag, displaced liquid and ripples are visual approximations.
