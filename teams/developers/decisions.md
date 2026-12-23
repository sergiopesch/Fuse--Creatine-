# Developers Team — Technical Decisions Log

## 2026-12-23 | Show the portrait itself from the front

Two rounds of better modelling still fell short of the reference portraits. Drape the photograph over the rigged figure instead, cut out with a soft matte, and let the live face move the same picture. The six portraits are generated and fictional, so animating them is acceptable. Never do this with a photograph of a real person. The likeness holds to about 35 degrees off axis. Beyond that the modelled sides and back take over, and they remain an estimate from one front view. The skull behind the ears is now rounded, and conversations blur the room on a graphics processor. The background removed from the atlases saves about 270 KB. A software renderer takes about 30% longer per frame than before the crew was reworked.

## 2026-12-22 | Let the portraits drive the whole likeness

Invented hairstyles and coloured zips made the crew look like different people from their portraits. Measure hair coverage and direction from each portrait offline, ship the result as a small grid and paint the hair with the photograph. Match collars, glasses and jewellery to the same picture. Frame conversations with a longer lens. The sides and back of each head are still inferred from one front view. Matching those needs portraits from more angles or scanned heads.

## 2026-12-22 | Comb the hair at load and simulate the coat once

Exported hair ribbons read as plastic shells, and sine-wave coat ripples read as noise. Grow about 7,000 instanced strands per head in the browser and drop the hair from the model, which takes the packed crew from 401,740 to 287,166 bytes. Bake one cloth simulation into a 14 KB map that all six coats share. A frame draws about 13% more triangles in the opening view. Check it on a low-end phone. The sleeve bands and coloured shoulder piping are gone. Collars, zips and pocket insignia still tell the team apart.

## 2026-12-21 | Give every homepage scene a rest

Chapters used to dissolve into each other without a pause, so a quarter of the desktop scroll had no readable copy and the block dissolved in about 240 px. Each chapter now rests, the dissolve has a screen of its own on desktop and phone, and one file sets the timing. The page is longer in exchange. The research questions move in different ways instead of sharing a crossfade. The page closes on the block, a cup and the sign-up. Keep the closing cup and the two-cup slider as illustrations. The slider says that both sides are the same photo.

## 2026-12-19 | Fit the mouth after decoding and align the recorded speech offline

Keep the existing mesh pair and recordings. Fit six extra poses from the decoded vertices so both exports share the same lip contacts. Give each speaker a single extra draw for the upper and lower teeth, tongue and rolled eyelid margins. This uses more geometry and morph memory at load time. The source mesh must preserve the three dental landmarks. Check both decoders and the 16-bit fibre limit on every cast rebuild.

Use PocketSphinx in the offline voice generator. The browser reads only the timed gestures, jaw and vowel tracks. Drive the speaker and the captions from one clock. Verify contact during playback, silent replies, interrupted lines and a seek. Keep Pipette’s voice response on the display.

## 2026-12-18 | Keep close-up pigment and motion on the existing rig

Store six generated iris and hair sample pairs on the existing face atlases. They add 368,078 bytes across six maps at the same resolution. Precompute local extension on the decoded jaw, brow and smile poses, then blend by live expression weights. Use extra fibre instances only where the camera can resolve them. This costs vertex memory and close-range fill time. Check both model encodings, spring motion, emitter placement and the transition between one and three instances. Preserve the voice tracks and the seven existing pose channels.

## 2026-12-18 | Match the forehead and the first row of hair

Use the spare lower area of each face atlas for the roots. Both the skin and the locks read the same per-person curve in millimetres. This adds 135,384 bytes across six WebPs without changing request count, texture dimensions or the model pair. Fit the cheek, jaw and chin on the decoded mesh before binding the facial hair. The extra contour subdivision costs CPU time and vertices at load. Keep a single face program and test both the compressed and fallback geometry. The uniform shader needs the renderer’s skinning flag because the fragment stage lacks Three’s vertex skinning define.

## 2026-12-18 | Separate the fitting plates from the close-up textures

Keep the original landmarks and 412 px plates in the Blender authoring folder. Bake new AI-generated close-up detail onto that UV layout so animation channels, voice tracks and the two glasses remain aligned. The texture transfer increased by 782,628 bytes across six faces. Keep the finer geometry in the browser, preserve the packed pair budget and check both model formats. Evaluate the extra strand and atlas cost on hardware with limited texture memory. Use the existing stills for Data Saver.

## 2026-12-18 | Bind close-up detail to the existing crew

Keep the seven face channels and the existing portrait files. The renderer samples the fitted mesh in head space after loading both the face and its guides, so reordering by the packer does not separate the attachments. Generate fine strands and lenses at load. The separate transparent draws cost memory and fill time in close views. Skip strand indices when the projected size fades to zero. Bake local occlusion into the coat and Pipette’s shell. The 10-bit UVs retain more than two steps per source texel and leave positions at 14 bits. Check both exports and the production download budget after further changes.

## 2026-12-18 | Refine all seven lab characters with Humanoit v1.1

Keep the fictional portrait inputs and seven facial controls stable. Fit the facial planes and station uniforms in Blender. Subdivide curved hair guides at load so the cast keeps the same material count and stays within the browser transfer budget. Store the packing settings in one place for the site and fresh-checkout tests. Include the portrait camera and poses in the capture revision. [Character notes](../../docs/lab-rendering.md#how-humanoit-fits-into-fuse) cover the matching views and station colours.

## 2026-12-16 | Follow the sample from the mixing bench

Open beside Dr Mira with one question about the simulated six-second limit. Give the visitor a guided run and a manual route. The first four camera moves sample the mechanism clock. Manual steering takes over the current bearing, including the opening phone tilt. A reduced-motion visit stays at each fixed station. Show walking markers only when the visitor is on foot. The station rail remains available to everyone.

Keep a live reading in the guided room and draw the second instrument camera only on demand. Keep the animated instrument in station view because the room there is a still. During a repeat, compare break-up times only after the new split. Report the clump reading separately after the optical sweep. See [render checks](../../docs/lab-rendering.md#profile-the-pilot-floor).

## 2026-12-16 | Render every lab view from one cast

The live lab already served the current model, while the Lab Book and captions used source portraits and the bench used an older cast. Render the headshots, station stills, homepage fallback and bench together from the current packed team. Verify their revision in CI. Keep the original portraits as the GLB texture inputs. In station view the same condition that selects the speaker image clears the blur and moves the instrument out of the way. The [capture notes](../../docs/lab-rendering.md#regenerate-the-station-views) cover the rebuild and checks.

The new Humanoit pass fits lids, brows, lips, glasses, hair and coats per operator. Direct responses turn toward the camera. The packed cast and product total 425,072 bytes against a 430,000-byte limit. Reserve extra software-renderer samples for static replies under reduced motion. Movement and active instruments keep their existing budgets.

## 2026-12-16 | Fit Humanoit techniques to the existing cast

Preserve the same six fictional people across the lab book, captions, 3D room and illustrated fallback. Adapt [Humanoit’s MIT code](../../docs/lab-rendering.md#how-humanoit-fits-into-fuse) in Blender for cheek support, jaw fit, eye sockets, hair guides and collars. Keep iris reflections, skin detail and timing in Three.js so they respond to camera angle and conversation. The cast shares one small skin tile and uses the existing portrait requests. The packed team fell from 396,853 to 389,065 bytes. The camera and lab clock still work during loading.

## 2026-12-15 | Prepare the next coffee texture before uploading it

Tracing a cold touch scroll showed a stall inside the first crema upload. On phones, prepare a temporary ImageBitmap after decoding each upcoming image. Close it after upload or if the context disappears. Keep the existing image path when this API is unavailable or conversion fails. The same drawing buffer still serves all three shots.

## 2026-12-15 | Restore the liquid sequence behind native touch scrolling

Removing the shared camera made the research section feel static. Keep text, tap targets and focus in the document and use the same camera for the opening, immersion, research and lab light. Delay the drop until the product answers have cleared the shot. Share one small water buffer across the three coffee scenes, skip decorative frames under load and keep transforms reversible without WebGL. Use a stable phone stage during toolbar changes. WebKitGTK reported an 843.984375 px chapter against an 844 px stage, which reversed two midpoint offsets and invalidated the entire macro animation. Bound the chapter length by the stage height and cover the fractional case in the browser suite.

## 2026-12-15 | Let mobile text follow the swipe

A 100 px scroll moved the science heading up only 4 px and the product description down 24 px. Sharing timelines had preserved the unwanted movement. Give coarse pointers a separate layout with a short sticky opening. Keep the 3D block, let the text move with the document and use local photo motion for the remaining sections. This also avoids a second mobile WebGL pass and rebuilding the lab crop during Safari toolbar changes. See the [touch checks](../../docs/lab-rendering.md#profile-the-homepage-scroll).

## 2026-12-15 | Share the text and camera timelines on touch screens

WebKitGTK 2.52 resolved the chapter inset in CSS but threw a TypeError when the camera supplied the same calculation to the ViewTimeline constructor. Reuse the CSS timeline so a delayed script frame cannot separate the text and photographs. Move the beans with the opening on touch screens and retain mouse parallax on fine pointers. Leave touch input and momentum to the browser. See the [scroll checks](../../docs/lab-rendering.md#profile-the-homepage-scroll).

## 2026-12-15 | Keep mouse wheel travel consistent across the homepage

The exact pixel allowlist missed nine of fourteen tested step sizes in Chromium. An unrecognized click could also drop unfinished travel from the preceding click. Accept scaled vertical steps across the masthead, main content and footer. Use overlapping acceleration and braking so repeated clicks carry through. Keep fine gestures native after the first small or sideways sample. See the [wheel checks](../../docs/lab-rendering.md#profile-the-homepage-scroll).

## 2026-12-15 | Smooth discrete wheel steps and reduce opening compositing work

One 120 px mouse step moved the block 129 px sideways in a single frame at 1440 × 900. Ease recognized steps in the main content while retaining native fine input, touch and keyboard navigation. Avoid rotating the entire coffee layer and bake depth of field into the foreground sprite sheet. The camera reads the actual document offset throughout. See the [scroll checks](../../docs/lab-rendering.md#profile-the-homepage-scroll).

## 2026-12-15 | Keep homepage framing tied to document position

Keep browser scrolling native. Give the opening layers one camera path before and after the model loads. Hold the block’s detail through slow inputs and reduce it during sustained motion or missed frames. Retracing a gesture returns the research photographs to the same angle. Keep steam and fine surface motion on separate clocks. Update the room crop in place as phone toolbars move. Use the [scroll checks](../../docs/lab-rendering.md#profile-the-homepage-scroll) for future changes.

## 2026-12-15 | Compare completed batches at a shared point in time

Drive the Lab book from validated completed recipes. Use the same clock and sampling model for both readings. Defer the illustration until a completed record is opened. The optical feed, enlarged scan, sound and sensor reading follow the same phase thresholds. The camera holds both samples in view before moving in on Max. On the homepage use the visible viewport for the final room crop and avoid idle renders after the handoff. See [the integrated checks](../../docs/astra-study.md#implementation-results).

## 2026-12-15 | Follow the sample from the website into the lab

Use the floor’s existing portrait and landscape stills for the homepage transition. Defer the archived interface until requested. During guided mixing, clear the sampling bay before the draw, then aim at the witness vial carried by Pipette. Keep the optical feed separate, give manual control priority and leave simulation time independent of the camera. Use the existing contact targets to lead hand movements with gaze and keep the roots of loose hair fixed. See [the reference study and measurements](../../docs/astra-study.md).

## 2026-12-15 | Keep a clear view of the working bench on phones

Keep a single live view in the compact lab. Auto-run follows the transfer to the mixing vessel. Visitors can open the instrument, ask a question or take over. Subtitles follow sound, requested answers and results. The static fallback needs the visible instrument for feedback. Match the portrait and landscape stills to the same cameras as the room.

Fit the rear hairline and neck together. Recover each lock’s direction from the exported mesh and resolve eye reflections in the portrait shader. The existing crew decoder supports Meshopt colour filtering, leaving room for the extra contours without changing the model transfer budget. Confirm the raw and packed exports both blink, speak, reach and keep contact with the controls.

## 2026-12-15 | Keep text in step with native scrolling

Use the browser’s view timelines for chapter text where available. Keep the same translation curves in JavaScript for older browsers. Render the moving block into a smaller viewport inside a fixed buffer. Move the coffee canvas across shots without reallocating its colour buffer. Sample actual animation frames to manage quality, since a slow wheel can also produce widely spaced events.

## 2026-12-15 | Use one physical scale on the pilot floor

Frame a 19 mm concept square by changing the lens. Keep the die, cup, tooling, hands and sample line in the same metre system. Derive release time from the measured distance in the virtual rig and share the movement curve between views. Treat the nominal dimensions as provisional until R&D supplies measured ones. Keep the comparison between runs in the report so visitors can see what changing one setting did.

## 2026-12-15 | Fit one moving uniform per operator

Apply the Anyone3D displacement method to clothing in Blender. Bind sleeves and trouser panels to the same joints that reach for the equipment and plant each foot. Adapt Charbaby’s gaze, speech and eye shading to the existing fictional portraits. Keep the fit and recording analysis offline. Reuse the seven face controls and the WebGL 2 lighting paths so the lab fits its existing download budget. Check both model encodings because mesh compression rounds eyelid and lip motion separately from the resting surface.

## 2026-12-15 | Load only the graphics the opening shot uses

Keep the homepage tablet, particles and droplets in one WebGL 2 module. Validate the compact model reader against the room’s Three.js loader for both source formats. Keep the CSS illustration until the first frame is ready. Generate the soft edges of the rotating photographs offline, preserving each original colour stream. The static articles and live swirl reuse the original photos. Keep CSS masks as a fallback.

## 2026-12-15 | Keep scrolling independent of room setup

Use one native scroll sample for the block, text and exposure changes. Keep the product drawing buffer stable during zooms. When frames repeatedly run long, fade the secondary coffee surface and reduce the pixel budget while preserving the 3D block. Transform the cached studio image around the pendant on the homepage and defer the full scene to the lab route. Exercise rapid reversals and check the network for unexpected room assets in the browser suite.

## 2026-12-15 | Fit the crew offline and let the visitor lead the conversation

Measure the six fictional portraits offline and ship their fitted Blender geometry with the existing textures. Drive expression weights with the same dialogue, gaze and task state on both rendering paths. On a direct question, move the camera to the operator and return to the instrument afterwards. Use the same views for low bandwidth mode. Keep the homepage focused on the block and reserve sound and motion settings for the header menu.

## 2026-12-15 | Follow a physical sample and keep the lab usable without a GPU

Calculate the machine state once from batch progress for both views. Allow manual navigation to release the camera without stopping the team. The courier carries a witness vial for inspection while the automated line measures residue. Keep the model deterministic across visits and frame rates. Use captured room stills for the first frame and the lighter station view, with the full instrument feed available in both modes.

## 2026-12-15 | Let visitors direct one batch across six stations

Keep the experiment independent of camera travel, rendering speed and crew dialogue. A single local clock drives machine motion, the instrument view and the two simulated readings. Visitors can inspect another station, change future settings and take over between operations. Preserve up to ten runs in session storage and recompute reports on restore. Keep the full controls available without a GPU. The scripted bench and its room retain their original API and visitor cookie under explicit view parameters.

## 2026-12-14 | Check the production site before release

Run browser checks against the six pages built in the verification step. Load static files from the configured Vercel output directory and keep API handlers in the repository. Assert versioned script URLs and immutable cache headers, and check that private team files stay outside the public routes. Cancel superseded CI runs on the same ref and limit the job to 15 minutes.

## 2026-12-14 | Size the bench for high-density phones

A 390 px wide screen at 3× density projects the glass across about 970 physical pixels. Use an intermediate 976 px glass, a matching grip and a 384 px Blender square. These three downloads fall from 427 kB to 195 kB. At 2× density and above, skip the extra 22% supersampling on each canvas axis. Keep the desktop originals for larger projected sizes.

## 2026-12-14 | Give each trial a human question

Follow the reference cup through six attempts to remove grit without changing flavour. Show the people inspecting the sample and close with what still needs physical testing. Keep the photographed look on the bench with responsive stills and reserve the articulated Blender cast for the optional room.

Use [a small Rust solver](../../graphics/physics/bench.rs) with 120 fixed steps per second for gravity, contact, stir and waves. Sample it from the visitor clock, including during a seek. Keep the analytic fallback for blocked WebAssembly. The lab policy permits Wasm compilation without allowing JavaScript eval. See [acting and physics notes](../../docs/lab-rendering.md#character-acting-and-the-120-hz-bench).

## 2026-12-14 | Open at the coffee bench

Start `/research-lab` at the sample so visitors can follow the trial without waiting for the 3D room. Canvas 2D animates the Blender square and coffee over AI-generated imagery of the room, stationary researchers, glass and grip. Simplified motion and interactive ripples illustrate scripted trials. Only the trial script supplies results.

Use a compact bench response until notebook details are needed. Keep one visitor timeline. Preview slider movement locally and save the step on a committed jump. Offer the animated Three.js team through **Lab notebook → Overview → Explore the lab floor** and `/research-lab?view=room`. Returning to the bench preserves progress. See [rendering guidance](../../docs/lab-rendering.md).

## 2026-12-14 | Follow the capsule through six trials

The public lab starts with a reference and changes one variable per comparison before repeating the middle press. Display the settings until the corresponding readings arrive. Keep the chamber replay available as a preview. The final choice is a question for a physical test. The scripted visitor timeline and results stay separate from scheduled research.

Seven facial controls per researcher and two per free glove increased the packed model total from 254,063 to 425,539 bytes. The browser test now caps both models at 430 kB. Cast dialogue is opt-in. The visitor downloads only the current and next exchange as audio. The recording envelope runs the mouth even without sound. Render the voices offline and review the generated files with the script. See [direction and sources](../../docs/lab-direction.md).

## 2026-12-14 | Synchronise the team, camera and apparatus

Keep one clock per visitor and read its phase once per rendered frame. One server step still takes 8.5 seconds of active viewing. A local half-step changes speakers without writing progress. Pausing, inspecting a batch, hiding the tab or waiting for an update holds the clock. Derive actor routes, gestures, Director shots and the live chamber from that phase so they remain aligned when the rendering rate drops.

Use the same room and controls for first-person exploration. Test the centre ray against simple volumes for the walk prompt and use the original rigs for pointer selection. The visitor can walk while paused. Keep dialogue scripted and expose the full text in the notebook. Sound remains optional and uses Web Audio without external requests.

## 2026-12-14 | Make the lab usable while the room loads

Request the simulation and Three.js concurrently. Let visitors use the team, floor plan and notebook immediately after the simulation responds. Completing a model download must preserve their selected view. Build only the current notebook tab and keep the same controls and agent buttons between ticks so keyboard focus survives updates.

Pack the rig and block in the graphics build, preserve all named joints and materials, and keep original GLBs as fallbacks. The JS decoder works under the existing script policy. Cache only content-versioned static files for a year. A visitor arriving from the preview can reuse the room without caching any simulation state.

## 2026-12-14 | Carry the camera through the research questions

Use a single WebGL surface for the splash, wave and whirlpool. Let ordinary scroll distance control the camera, with a separate idle clock for the moving coffee and steam. Preserve real HTML for the research, calculator and links. The motion control switches to the illustrated version and moves the photographs back into their articles. The preference is local to this page.

Keep the room preview independent of the lab simulation. Align the beaker rim with the pendant while the camera pulls back, including when the preview uses the lighter still image. Minify public scripts and styles in the production output.

## Decision Format

Each decision follows: **Date | Decision | Rationale | Impact**

---

## 2026-12-14 | Share the lab geometry across two camera paths

The homepage uses a scroll-driven approach to the room. Loading it must never claim or advance an experiment. The full simulation has its own clock and a guided camera that visitors can take over at any moment. Preserve the image, 2D map and notebook fallbacks, and test manual control alongside the guided path.

## 2026-12-12 | Separate replays from simulation steps

Visitors can follow the scientist leading each experiment or inspect a recorded batch. Wait for the room or fallback map before starting the clock. Suspend automatic steps during inspection and preserve the previous playback setting on exit. The replay uses the batch time to animate the same block seen on the homepage. It never submits results.

## 2026-12-12 | Let the page scroll drive the block

Use one moving block to connect the splash, powder close-up and view inside the coffee. Ordinary scrolling lets visitors reverse the sequence or move straight to the research. Keep the same content and lab link available in an illustrated layout for reduced motion and devices without WebGL 2.

Give the simulated lab the full viewport so visitors can follow the agents at work. Let them select an agent for a close-up and open the **Lab notebook** drawer for controls and results. Camera changes, selection and notebook navigation must leave the visitor’s experiment intact.

---

## 2026-12-14 | Share the lab geometry across two camera paths

The homepage uses a scroll-driven approach to the room. Loading it must never claim or advance an experiment. The full simulation has its own clock and a guided camera that visitors can take over at any moment. Preserve the image, 2D map and notebook fallbacks, and test manual control alongside the guided path.

## 2026-12-12 | Separate Blender exports and live rendering

Keep Blender exports in the repository so a normal Node build needs no rendering tools. Keep the 3840 px Cycles still for high-resolution artwork and use smaller images on the page. Load the shared Three.js code through dynamic imports and scale the canvas to the device. A missing model should leave the illustrated homepage and 2D lab usable.

---

## 2026-12-12 | Public build, visitor isolation and service readiness

Build a dedicated static directory from the same file list used in development. Keep private team files, local tasks and API source outside that directory. Use self-hosted fonts and imagery, and defer optional analytics until consent. Check the initial resource budget and all six page layouts in desktop and mobile Chromium.

Visitors can experiment with their own temporary lab without changing operator settings or consuming AI credits. Browser progress carries across instances with a step and timestamp cookie. All 42 steps can be reconstructed without a visitor database. Research signups require private storage, encryption and consent. Email login requires an explicit recipient and a single-use Redis token.

Use Node 24 with the root workspace lockfile. Dependency overrides keep the Vercel and Jest dependency trees on patched versions. Recheck those overrides when updating the parent packages. Queue mutations stage writes and block concurrent writers. The CLI can now commit locally with `sync --no-push`.

---

## 2026-05-23 | Research Lab Formulation Discovery Board

**Decision**: Extend the daily Research Lab discovery loop with a formulation board and visual replay layer.

**Rationale**: Sergio wants one daily model-backed call to advance formulation progress while the world visualizes the finding through moving characters. The daily call now has to produce formulation-route ranking, four scorecards, and replay beats; deterministic state enrichment keeps the UI useful even when OpenAI is disabled.

**Impact**: `api/_lib/research-lab-brain.js` now requests `leadingRoute`, `scorecard`, and `simulationReplay` from the daily schema. `api/_lib/research-lab-state.js` derives `formulationBoard` and `discoveryReplay` from hypotheses, batch telemetry, daily synthesis, and evidence gates. `/research-lab` renders scorecards for dissolution speed, taste neutrality, manufacturing path, Legal/IP safety, next physical test, evidence gates, a discovery replay panel, and animated station beacons.

---

## 2026-05-23 | Progress-Governed Daily Lab Consumption

**Decision**: Add a progress assessment layer before the daily model-backed synthesis.

**Rationale**: The lab should show daily movement without spending model credits blindly. Deterministic ticks always advance the world and record evidence signals; the model synthesis is recommended only when score movement, batch telemetry, blocked gates, next-test clarity, or Sergio decision signals cross the configured threshold.

**Impact**: `runDailyDiscovery` now records `progressAssessment`, `modelCallUsed`, and `modelCallSkippedReason`. `labControls` now includes `progressDrivenSynthesis` and `progressSignalThreshold`. `/research-lab` surfaces the progress policy inside the daily synthesis panel so Sergio can see why model spend was used or gated.

---

## 2026-05-22 | Research Lab Generative Agent Runtime

**Decision**: Port StanfordHCI `genagents` concepts into the existing FUSE Research Lab World using the current Node/Vercel stack.

**Rationale**: Sergio wants the lab to become a real daily discovery system rather than a mock view. The Stanford repo's useful production concepts are scratch identity, memory stream, retrieval, reflection, and interaction; a full Python/FastAPI/Godot rewrite would not match the current lightweight deployment path.

**Impact**: `api/_lib/research-lab-state.js` now gives each lab scientist a scratch identity, memory retrieval scored by recency/importance/relevance, structured action/observation/reflection memories, hierarchical experiment plans, lab object affordances, and simulated batch telemetry. `/research-lab` exposes a visible cognition area with selected-agent memory retrieval and plans. `/api/research-lab-daily` and `vercel.json` add a protected daily cron that advances three autonomous discovery ticks and stores a daily digest. New focused Jest coverage validates initialization, batch telemetry, retrieval, and daily discovery.

---

## 2026-05-22 | Research Lab OpenAI Daily Brain

**Decision**: Add an optional OpenAI Responses API synthesis pass to the Research Lab daily cron while keeping browser ticks deterministic.

**Rationale**: The lab needs to create useful daily research value without runaway cost. A model call on every browser auto-tick would be wasteful, but one daily structured synthesis can turn simulated memories, batches, hypotheses, and disputes into an actionable R&D brief.

**Impact**: `api/_lib/research-lab-brain.js` calls OpenAI when `OPENAI_API_KEY` is configured and `FUSE_LAB_AI_ENABLED` is not `false`, using `FUSE_LAB_AI_MODEL` or `gpt-5-mini` by default. The daily brief includes headline, top insight, per-agent findings, next physical test, ranked actions, risk, and Sergio decision needed, then writes that output back as an internal reflection memory. The lab UI now surfaces the daily AI synthesis panel. If OpenAI fails or is disabled, the daily run writes a deterministic fallback so discovery never stops.

---

## 2026-05-22 | Research Lab Weekly GPT-5.5 Review

**Decision**: Add a weekly GPT-5.5 Development Readiness Review alongside the daily mini-model synthesis.

**Rationale**: The daily model call should stay cheap and operational, while the weekly call should answer Sergio's strategic question: whether FUSE should continue, pause, pivot, or kill the current development direction before spending on real prototypes, supplier work, IP review, or manufacturing.

**Impact**: `/api/research-lab-weekly` exposes a protected weekly cron endpoint scheduled for Mondays at 08:00 UTC. `api/_lib/research-lab-brain.js` now defaults the weekly model to `gpt-5.5` with high reasoning and returns a strict readiness schema: recommendation, confidence, readiness score, evidence for/against, required real-world tests, legal/manufacturing risks, next spend decision, and Sergio decision needed. The lab UI shows the weekly review panel, and the weekly output is saved back into the memory stream as an internal development review.

---

## 2026-05-22 | Research Lab Admin Backend Door

**Decision**: Add a token-protected admin control plane for Research Lab cycles.

**Rationale**: Sergio needs operational control over AI spend and cadence without redeploying environment variables. Scheduled jobs should be pausable, and manual lab cycles should be available for ad hoc reviews.

**Impact**: `/api/research-lab-admin` exposes signed-session or `ADMIN_TOKEN`-protected controls for reading lab status, updating daily/weekly/model toggles, running one world tick, running daily discovery, and running the weekly GPT-5.5 review manually. `admin.html`, `js/admin.js`, and `css/admin.css` add an AI Lab Control tab with automation switches, model fields, manual run buttons, and status cards. `api/_lib/research-lab-state.js` persists lab controls in the research lab state and scheduled cron handlers respect disabled daily/weekly flags while manual admin runs force execution.

---

## 2026-05-22 | Admin Username Password Login

**Decision**: Replace the admin page's raw token entry with username/password login using `ADMIN_USERNAME=sergiopesch`.

**Rationale**: The admin token should stay as a backend/API fallback, not be the primary credential pasted into the browser. A username/password exchange lets the site issue a short-lived signed session while keeping the password hash and session secret in Vercel environment variables.

**Impact**: `/api/admin-login` verifies `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH`, then returns an eight-hour signed admin session. `api/_lib/admin-auth.js` centralizes scrypt password verification, session signing, and admin request authentication. `admin.html` and `js/admin.js` now use username/password login. `/api/admin-signups` and `/api/research-lab-admin` accept signed sessions while retaining `ADMIN_TOKEN` as a direct API fallback. `scripts/generate-admin-password-hash.js` generates the Vercel `ADMIN_PASSWORD_HASH` value.

---

## 2026-05-22 | Admin Passkey Login

**Decision**: Replace browser password login with WebAuthn passkey login for `sergiopesch`.

**Rationale**: Passkeys give Sergio a smoother iPhone Face ID / QR-code-capable login while keeping private biometric verification inside the device ecosystem. The site only receives a signed WebAuthn assertion and then issues the same short-lived admin session used by protected admin APIs.

**Impact**: `/api/admin-passkey` now handles admin passkey status, setup challenge, setup verification, sign-in challenge, and sign-in verification. `api/_lib/admin-passkey-store.js` stores admin passkey credentials and one-time WebAuthn challenges using Upstash Redis with local memory fallback. `admin.html`, `js/admin.js`, and `css/admin.css` make the admin page passkey-first and keep the admin password only for setup/recovery. `/api/admin-login` no longer issues password sessions. `ADMIN_TOKEN` remains as a direct API fallback for scripts and emergencies.

---

## 2026-05-20 | Product Showcase Visual Polish

**Decision**: Rework the homepage product section into a stronger product-stage view using the high-fidelity product cutout, tighter headline composition, and development-focus spec tiles.

**Rationale**: The previous product view leaned on the Three.js render in a large showcase context, where the material appeared too blank and visually weak. The dedicated rendered asset better communicates the physical product texture while preserving a premium dark FUSE layout.

**Impact**: `index.html` now uses the static product cutout for both hero and product showcase, removes the old interactive product viewer from the page, and adds compact product-focus metadata. `css/style.css` adds the new product-stage composition, responsive title treatment, and spec tile styling. `js/product-viewer.js` was removed because the weaker generated product render is no longer used.

---

## 2026-05-20 | Research Lab Generated World Art

**Decision**: Replace the abstract grid lab stage with Sergio's preferred generated premium lab-world map, then simplify the surface into an AI Town-style game view.

**Rationale**: The grid-style world still felt like the old implementation. Sergio wants the new Research Lab World to match the generated control-room/lab image that made the concept feel alive.

**Impact**: `/research-lab` now uses `assets/lab/research-lab-world-map-clean.png` as the central stage, with moving lab-coat scientist sprites and live speech bubbles layered over the image. The map art has been cleaned so baked-in static scientists are removed and only live sprites represent people in the world. Station cards, mission sidebars, hypothesis walls, dense control-room panels, and initials-in-circle markers were removed from the primary view so the lab reads as a game world first. Station coordinates in `api/_lib/research-lab-state.js` were realigned to the generated map zones, and agent motion now uses per-agent patrol cadence, animation speed, phase delay, and facing direction inspired by AI Town's independent character simulation model.

**UX follow-up**: The page now renders a local bootstrap world before the research-lab API resolves, preloads the lab map image, removes long in-world speech banners that overlapped agents and station labels, and replaces them with a compact interaction link while the full dialogue remains in the live conversation panel.

---

## 2026-05-20 | Research Lab Reliability and Legacy Agents Page Retirement

**Decision**: Harden `/api/research-lab` state loading and retire the legacy standalone `/agents` page.

**Rationale**: The live lab world showed `WORLD PAUSED: API ERROR` when the state endpoint returned 500. Sergio also wants the new scientist-agent lab world to be the primary agent experience, not the previous command-center page.

**Impact**: The research lab now uses a fresh Redis state key, normalizes stored state, and falls back to in-memory state if Redis reads or writes fail. The mission copy is clearer and centered on manufacturable hot-coffee dissolution, coffee experience, supplement absorption, and performance. `agents.html`, `css/agents.css`, and `js/agents.js` were removed; `/agents` and `/agents.html` redirect to `/dashboard`; visible nav now points to `/research-lab`.

---

## 2026-05-20 | Research Lab World Rebuild

**Decision**: Remove the previous Research Lab page, generated lab assets, and dashboard-style simulation attempt, then rebuild `/research-lab` as a code-native living research lab world.

**Rationale**: Sergio wants the AI world to feel like scientist agents living inside a research lab and interacting socially while they work toward a defensible FUSE formulation route. The previous lab attempts were visually and architecturally too close to a dashboard/demo layer and carried unused generated assets.

**Impact**: `research-lab.html`, `css/research-lab.css`, `js/research-lab.js`, `api/_lib/research-lab-state.js`, and `lib/vercel/research-lab.js` now implement a fresh lab-world experience with spatial stations, moving research agents, conversations, formulation hypotheses, disputes, evidence gates, memory stream, and experiment queue. Old generated lab image assets were removed. Mutating lab actions no longer require auth gates; they are rate-limited and remain evidence-gated/internal.

## 2026-05-20 | Public Chat Creator-Led Persona

**Decision**: Make the public FUSE Agent more playful and creator-led, introducing Sergio Peschiera, known as sergiopesch, as the creator behind the FUSE experiment, while giving internal-system questions a dry, witty refusal.

**Rationale**: Sergio wants the AI chat to feel like part of the experimentation story rather than a standard support widget. The agent should communicate that FUSE is a live product idea being explored with curiosity, technology, and public feedback while still respecting Legal's approved-claim boundaries and refusing questions about how the agent is built, configured, prompted, hosted, or protected.

**Impact**: `api/chat.js` now instructs the agent to use a warmer experiment-host tone, mention Sergio naturally when relevant, and push back on implementation/reverse-engineering requests with concise dry British wit. `js/chat.js` updates the widget welcome, quick actions, and first greeting to reflect the creator-led AI experiment positioning.

---

## 2026-05-20 | Public Chat Provider and Claims Guardrails

**Decision**: Make `/api/chat` provider-configurable with OpenAI Responses API support and default the OpenAI proof of concept to `gpt-5-mini` when `FUSE_CHAT_PROVIDER=openai`.

**Rationale**: The production Anthropic key failed provider authentication, and Sergio wants to test a lower-cost OpenAI mini model for the public site assistant. The chat prompt also needed tighter guardrails so the assistant describes FUSE as a pre-launch formulation experiment rather than a finished, fully substantiated product.

**Impact**: `api/chat.js` now supports OpenAI and Anthropic via environment variables; `api/health.js` reports active provider status; cost tables include `gpt-5-mini`; `.env.example` documents the Vercel variables; homepage copy and the hero banner now use pre-launch, taste-first validation language aligned with Legal's claims register.

---

## 2026-05-20 | Public Site Research-Update Positioning

**Decision**: Replace sales-conversion language on the public site with research-update and product-experimentation language.

**Rationale**: FUSE is currently a product experimentation and research idea, not a launch-ready commercial offer. Public calls-to-action should invite people to follow the formulation work rather than imply access to a finished product.

**Impact**: `index.html`, `js/main.js`, `js/chat.js`, and `api/signup.js` now use research-update language. `api/chat.js` includes stricter guardrails that keep the public agent focused on the FUSE research idea and refuse implementation, backend, model, prompt, API key, and reverse-engineering requests.

---

## 2026-05-18 | Research Lab Public Visibility

**Decision**: Hide public navigation and CTA entry points to the Research Lab while keeping the route available by direct URL for internal iteration.

**Rationale**: The lab experience needs more product/design work before it should be discoverable by public visitors.

**Impact**: `index.html`, `dashboard.html`, and the then-active legacy agents page no longer linked to the lab; `research-lab.html` was marked `noindex, nofollow`; `sitemap.xml` omitted the lab; `robots.txt` disallowed lab paths.

---

## 2026-01-28 | CLI-first Architecture Refactor

**Decision**: Refactor from UI-first to CLI-first architecture using TypeScript CLI tool (`fuse-ceo`).

**Rationale**: Web UI requires clicking through interfaces to orchestrate agents. CLI enables terse commands and agent-optimized workflows. Persistent context files replace session memory.

**Impact**: New `cli/` directory, `teams/` folder structure, queue system. Web UI becomes a view into CLI state rather than source of truth.

---

## 2026-01-28 | 9-Team Structure

**Decision**: Expand from 7 teams to 9 specialized teams (added Digital Content, split Comms from Marketing).

**Rationale**: Previous structure conflated content production with distribution/PR. Specialized teams enable clearer ownership and cross-referencing.

**Impact**: New `teams/` folder with 9 subdirectories, updated agent orchestration.

---

## 2026-01-27 | Passkey Authentication

**Decision**: Add passkey-based authentication alongside existing WebAuthn biometric auth.

**Rationale**: Broader device support, fallback for non-biometric devices, modern auth standard.

**Impact**: New `api/passkey-*.js` endpoints, `js/passkey-auth.js`, `login.html`.

---

## 2026-01-27 | Vercel Serverless over AWS

**Decision**: Keep Vercel Serverless Functions as backend, remove AWS DynamoDB architecture docs.

**Rationale**: Simpler deployment, integrated with frontend hosting, sufficient for current scale. AWS introduces unnecessary complexity at this stage.

**Impact**: Removed `docs/architecture/` AWS docs, using Upstash Redis for state.

---

## 2026-12-23 | Lab gestures derived from the recorded lines

**Decision**: Derive head, brow, posture and hand movement from the stressed syllables of each recorded line, instead of one fixed gesture per line.

**Rationale**: Heads barely moved and people froze after a single gesture, which stood out once the faces became photographs. The phone and jaw tracks already contain the timing, so no new data is needed.

**Impact**: New `graphics/lab-prosody.js`. `speechAt` also supplies `beats` and `seconds`.

---

## 2026-12-23 | Generated pictures for the sides and backs of the lab crew

**Decision**: Give each fictional researcher eight pictures, one every 45 degrees, generated offline from their portrait and the modelled figure, and drape them over the live rig. Keep the modelled hair as the stand-in while they load.

**Rationale**: The one portrait covers about 30 degrees either way. Four rounds of modelling showed that hand-built hair and ears never match a photograph beside them.

**Impact**: New `graphics/lab-turnaround.js`, `graphics/lab-sheet.js`, `graphics/blender/turnaround/` and six images fetched after the room opens. The method is for fictional people only.
