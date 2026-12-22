# Architecture — FUSE Creatine

## System overview

The repository has two independent paths for work.

```
fuse-ceo CLI  →  team markdown, JSON queue and reports on disk
Browser       →  static pages  →  /api handlers  →  configured services
```

The dashboard fetches API data. It does not read or mutate the local CLI queue. Its sample workforce cards are separate from synced agent totals. Teams record decisions in their team folders and keep their `context.md` current.

`scripts/public-files.js` controls the six public HTML routes, metadata and three asset directories. `npm run build` copies these to `dist/site`. Vercel runs the functions in `api/` separately. The loopback adapter in `scripts/dev.js` applies the same redirects and API rewrites as `vercel.json`.

## Graphics

[The graphics build](../scripts/graphics.js) emits separate public modules in `js/generated/` for local development and production. `bench.js` uses Canvas 2D. The homepage tablet uses a single WebGL 2 module in `studio.js`. The lab renderers share a separate hashed Three.js runtime. Serve the entries, shared chunks and [licence notices](../assets/vendor/three-LICENSE.txt) together.

The build runs gltfpack on both GLBs with named meshes and materials retained, then gzips each packed model into a `.bin` file. The tablet keeps floating-point positions for the procedural mineral shader. Both [the lab loader](../graphics/models.js) and [the tablet reader](../graphics/studio-model.js) use `DecompressionStream` and the [MIT-licensed meshoptimizer decoder](../assets/vendor/meshoptimizer-LICENSE.md). If decoding fails or stream support is missing, they try the original GLB.

[The production build](../scripts/build.js) versions media and code separately in `/static/`. The code version includes the media version because styles and modules contain image and model URLs. Only these versioned paths use immutable caching. The page HTML, unversioned assets and API responses retain their own cache policies.

### Homepage

The site build minifies the public controllers and styles through esbuild. The development server serves the original files. Run the browser checks against the development server and check the generated files in `dist/site` after changes to the build.

[`js/pacing.js`](../js/pacing.js) holds the homepage timeline. A chapter arrives over one screen, rests for the length given in `rest`, then leaves over one screen. Rests pin the copy with sticky positioning while the picture keeps moving. The block dissolves during the science rest. Every fade is a `[start, end]` pair within a screen, and the native tracks and the scripted fallback both read it. **Page Down** and **Space** stop at the rests. Menu links more than 1.7 screens away dip through a dark curtain. Native tracks also carry the dissolve's push-in, the research fades and the cup seam. Do not set inline styles per frame on the full-screen photographs, because each change redraws the whole picture. `js/pacing.js` also stores the motion switch under `fuse_motion`, which [the lab](../graphics/motion-choice.js) reads too.

`js/studio-loader.js` keeps the scroll position authoritative. The opening coffee, block, illustration, shadow, powder and title fades share a native product view timeline where supported. That timeline also drives the dive into the liquid. The controller reuses the view timeline already resolved for each chapter’s text. WebKit can resolve the sticky stage inset in CSS while rejecting the same calculation in the JavaScript constructor. Touch devices also move the foreground beans on the product timeline. Fine pointers keep independent tilt. Late WebGL startup or context loss leaves the timeline attached. The scripted fallback samples the same poses. Only small surface effects and a limited bank on faster gestures use signed velocity. Header gradients crossfade with section position. The menu stays in the same containing block throughout. Chapter positions are measured on layout changes. As the user approaches the powder and coffee scenes, the controller starts decoding the AVIF backgrounds before the first frame of each fade. At rest, a lower-frequency clock animates the current scene without rewriting unchanged text and camera styles. Hiding the document stops this work. The header menu respects the system motion setting initially and can switch motion on or off without reloading. Sound remains opt-in. The homepage and lab opt in to cross-document transitions when the system allows motion. If editing the inline opt-in, update the matching homepage style hash.

With a coarse primary pointer at page load, all seven sections keep their headings, links and controls in normal flow. The imagery shares a sticky stage. The product travels with the text on departure, turns behind the paper and reappears in the rising coffee. The pressure wave follows the block’s position. The science heading sits below this action on portrait phones. The background turns from grains through crema to a beaker, then the rim becomes the lab light. Each layer reverses with scroll position. Only secondary effects such as spray and steam keep their own clocks. The room uses the stable stage height on touch devices so the address bar can move without rebuilding the transition.

The optional [wheel handler](../js/wheel.js) loads with motion enabled on devices with a fine pointer and hover. Browsers report wheel distances in different units and do not reliably identify the input device. The handler treats whole line steps and vertical pixel steps of at least 32 px as wheel clicks, including fractional distances from display scaling. A smaller or sideways first sample leaves the rest of the gesture and its momentum to the browser until 320 ms of inactivity.

Across the masthead, story and footer, each click accelerates for 95 ms, cruises for 95 ms and brakes for 95 ms. Overlapping clicks add their distances. A frame can advance each step by at most 34 ms. The controller preserves fractional distances between clicks and checks the actual browser offset for external movement. Reversing cancels unfinished travel immediately. Touch, keyboard, browser zoom, open menus, dialogs, form controls and reduced motion retain native scrolling. The camera always reads the real document position.

The opening zoom pans the photograph without rotating its full-screen texture. The foreground beans still rotate. Run `npm run images -- --beans` to regenerate the four focus settings from `assets/story/beans.webp`. The fourth tile reuses the second bean at a different focal depth. Keep the AVIF and WebP exports in sync with the four CSS positions.

`js/espresso.js` loads once the block confirms hardware rendering. One WebGL 2 canvas moves between the opening splash, dissolved coffee and crema. On touch devices the drawing buffer targets at most 360,000 pixels, with 80 droplets. Water draws are spaced at least 32 ms apart during a steady swipe, increasing to 48 ms during faster swipes. Data Saver skips both 3D renderers. A subdivided mesh and refracted point sprites suggest waves and suspended droplets on a photographic texture. The controller checks frame intervals during continuous scroll. During faster swipes the extra water pass shares GPU time with the block at roughly half the usual update rate. The surface clock advances by at most 50 ms per successful draw, preventing a jump after a stall. After sustained misses the controller fades out this extra surface and uses a smaller block viewport while scrolling. Software rendering starts with the animated photographs and a 480-pixel 3D block. The photo transitions work independently of both WebGL contexts.

`js/micro.js` positions the three research exposures using the measured article heights. Where available, the grain and crema each use their article’s view timeline for both rotation and opacity. Expanded content adds a hold between arrival and departure. The steam has an independent clock. Each image decodes near its chapter. Run `npm run images -- --science` after editing the 720 px research photographs or their edge gradients. The script preserves each VP8 colour stream and adds a WebP alpha channel. Keep the matching CSS masks for the live coffee swirl, data saver and fallback images. The calculator can expand without advancing the camera. Measure the beaker against the pendant in both lab stills. Use the same image centre for the CSS cover crop and the camera transform. On desktop, frame the final still to the visible viewport even when the scroll stage is taller. With reduced motion, the images live in the articles and use the standard document layout.

Each question has its own move: a push into the grain, a sliding seam between two views of one cup, and a glass that loses its colour and steam as it cools. The beaker rim then lands on the pendant lamp in the lab still. `tests/pilot-lamp.test.js` projects that lamp through the lab camera, so move `benchLamp` in `graphics/lab-architecture.js` and the two constants in `js/micro.js` together. Run `npm run images -- --transitions` to rebuild the powder cloud, cooled glass and closing cup.

On desktop, scroll position drives one block through three scenes. It moves from an espresso wave into a close-up over cream-coloured powder, then beneath the surface of the amber coffee. The illustrated sequence keeps the story readable with reduced motion or without WebGL 2. The **Enter the lab** heading and the **Research lab** navigation link open `/research-lab`. The guide is next to the FAQ and the signup is available from the FAQ or footer.

[Blender](../graphics/blender/block.py) exports `assets/models/fuse.glb` before applying Cycles materials to render transparent WebP stills. The 3840 × 3840 image is a source asset. The live scene loads dynamically and adapts its rendering resolution to the device. `scripts/opening-still.cjs` photographs that scene in its opening pose. The page shows this still first, so rebuild it after changing the block, its material or the opening pose.

The tablet mesh is shared with the chamber. The homepage reads just the Blender export’s translation, indices, positions, normals and three named materials. When changing the model, compare both formats against the Three.js loader with `npm test -- --runInBand tests/studio-model.test.js`. Keep the standalone renderer under 30 kB of decoded JavaScript. [The WebGL helpers](../graphics/studio-gl.js) project the opaque block, airborne grains and droplets with one fixed camera. The die depth in the Blender source and the stamp occlusion range in `graphics/mineral.js` must match. In `graphics/studio.js`, 15,400 grains (7,600 on constrained devices) use deterministic seeds and a moving dissolution front. Both zoom levels share one drawing buffer. Scroll position drives the block, background and text on the same frame, including when direction changes. Filtering is confined to decorative tilt and drift.

The desktop **Enter the lab** section pulls back to the same responsive still that opens the interactive lab. The glass rim, light, room and poster share the lab entrance timeline. Toolbar changes update the crop in place. JavaScript samples the same path on browsers without view timelines. The homepage never starts the archived room or fetches the crew. Hovering or focusing the link may warm the static interface. The interactive room starts on `/research-lab`. Check both directions, rapid reversals, focus, context loss and reduced motion with `npm run test:browser -- e2e/site.spec.js`.

`js/sound.js` synthesises sound locally after opt-in. The choice is scoped to the tab and the browser may require another gesture after navigation. Hiding the tab suspends playback.

### Research lab

The default `/research-lab` and `?view=room` start [the interactive pilot](../graphics/pilot.js). [The shift controller](../graphics/pilot-run.js) advances on visible elapsed time, independent of the camera. It accepts new settings for unstarted stations. Entering a station never starts a machine. Auto-run carries time across handoffs. The tab stores operation progress, validated settings and the last ten recipes under `fuse.shift.1`. The [model](pilot-science.md) recalculates every report when the tab reloads. This route works without a visitor cookie or simulation API call.

The [entry point](../js/lab-entry.js) preloads the selected controller while CSS downloads, then waits for the sound bus and document before mounting. The older timeline and layout load only on the archive and bench routes. The interface and [instrument views](../graphics/pilot-macro.js) load before the [Three.js floor](../graphics/pilot-floor.js). The same controller drives both views. A missing or lost WebGL 2 context leaves the stations and reports usable. [Navigation](../graphics/pilot-nav.js) resolves walking and station routes. [Crew motion](../graphics/pilot-crew.js) and [equipment](../graphics/pilot-equipment.js) follow the active operation. [Audio](../graphics/pilot-audio.js) plays local dialogue only after opt-in. Rebuild the captions, recordings and jaw envelopes together with [the offline voice script](../scripts/pilot-voices.py).

A wheel turn moves one station along the batch. On touch, swipe the panel, or anywhere on the still in station view. During mixing, sixty lamps around the glass count the six-second limit in tenths. [The timer](../graphics/pilot-timer.js) lights the room and the instrument from the same batch clock.

[Machine timing](../graphics/pilot-cycle.js) drives the scale, transfer hoses, tumbler, die pressure and liquid fill in the room and close-ups. The optical assay follows the timed cup model. Pipette's [witness vial](../graphics/pilot-transfer.js) gives Max an independent visual check of that batch. Visiting a machine, asking the operator, switching renderers or blocking the courier cannot change the calculated assay.

**Follow batch** starts at the scales. **Auto-run** at a station follows the next handoff. The heading, instrument reading, light over the equipment and camera move all follow the same operation clock. The first deliberate navigation ends following while the clock keeps running. [The Lab book](../graphics/pilot-book.js) compares the latest completed batch with any earlier stored reference. A shared time slider samples both saved recipes without advancing the shift. The optional [sample illustration](../graphics/pilot-replay.js) loads on demand. Numeric comparisons survive a failed download. An explicit retry from a failed report changes just the one suggested setting. Reusing a recipe from the book copies the stored settings unchanged. The new run always starts at weighing.

#### Earlier visits

`/research-lab?view=bench` opens at the coffee bench. [The page controller](../js/research-lab.js) shares one visitor clock across the bench, notebook, optional Three.js room and 2D map. Each exchange lasts 8.5 seconds. The speaker changes halfway through and the next step requires an API request. The clock stops when paused, while the tab is hidden, during requests and during chamber replays. At the bench, scrubbing or opening the notebook also suspends playback.

#### Bench and timeline

[The bench](../graphics/bench.js) composites a live Canvas 2D layer with AI-generated room, glass and grip imagery from `assets/lab/bench/`. The reference, grit and flavour shots bring the relevant researchers into view with separate stills. The bench decodes upcoming shots in the background. [Blender](../graphics/blender/bench.py) renders the square and its rotation frames from the homepage block design. The [physics bridge](../graphics/bench-physics.js) samples [Rust simulation state](../graphics/physics/bench.rs) at 120 steps per presentation second. It carries momentum across release and mixing and reconstructs state on rewind. Only the lab’s CSP opts into WebAssembly compilation. A failed module request falls back to analytic motion. [The fluid renderer](../graphics/bench-fluid.js) moves the crema texture around the glass and adds ripples and droplets. The flavour stage draws a pipette taking a sample. These simplified effects illustrate the script. Tapping the coffee cannot change a score.

The page requests `/api/research-lab?action=state&view=bench` for the current experiment, batches so far, one exchange, recording metadata and a short roster. Opening the notebook fetches full visitor data if needed. [The API handler](../lib/vercel/research-lab.js) caches the compact and full responses separately by step. Both derive from [one script](../api/_lib/visitor-research-script.js) through [the visitor views](../api/_lib/visitor-research-lab.js).

Dragging previews the pose locally using available batch settings. Releasing on a different step requests its exact readings. For example, a jump to step 7 posts `{"action":"seek","tick":7}` to `/api/research-lab?view=bench`. The handler accepts whole steps from 0 through 42. The browser keeps the offset within the selected exchange. The cookie saves only the step and last activity. With reduced motion the bench starts paused and shows a representative pose per stage.

#### Optional room

**Lab notebook → Overview → Explore the lab floor** loads the room. `/research-lab?view=archive` opens it directly. **Bench** suspends the room and returns to the experiment. Visitors can use the map during 3D loading or without WebGL 2. A late load leaves the chosen view intact.

`graphics/lab-room.js` builds the London room. `graphics/lab.js` animates the six researchers and Pipette from [the Blender team export](../graphics/blender/team.py). Keep model IDs aligned with the API and the AI portraits in `assets/lab/portraits/`. The blocking and motion modules coordinate routes and gestures. `graphics/lab-performance.js` handles facial expressions and hand contact. The renderer culls off-camera props, batches compatible geometry and adapts resolution to the device. See [rendering guidance](lab-rendering.md).

**Director** frames the speakers and instruments. Manual input takes over and reduced motion disables the tour. **Walk** uses `graphics/lab-walk.js` for movement, collisions and nearby prompts. **Follow** selects the current lead. **Inspect batch** uses `graphics/lab-apparatus.js` to replay the chamber locally. Scrubbing this replay sends no requests and leaves the visitor step intact.

#### Trials and sound

B-400 is the reference. B-401 and B-402 change the press. B-403 and B-404 vary stirring relative to B-402. B-405 changes temperature and B-406 repeats B-402. Each trial covers brewing, pressing, release, mixing, analysis, tasting and review. **Lab notebook → Results** compares each batch with its assigned reference.

Each exchange has a local MP3 and a text-checked entry in `api/_lib/visitor-voice.json`. A mismatch suppresses the recording. Web Audio decodes the exchange after opt-in and prepares its successor. Playback resumes at the caption time. In the room, speech energy drives the speaker's jaw. See [direction and offline voice production](lab-direction.md).

### Visual checks

Run [the browser suite](../README.md#check-a-change), then check these interactions on a phone and with a keyboard.

1. Scroll both ways through the splash, powder and coffee. Watch for jumps or obscured text at the transitions. Follow **Enter the lab**. Walk and select a researcher, start weighing, set pressure to 45 MPa and delegate. Visit a different station, inspect the mixing view and check for 5.9 s and 49 mg with other settings at their defaults. Repeat at 55 MPa and compare both runs after reloading.
2. At `?view=bench`, check that the room module and models stay unloaded. Tap the coffee, drag through the drop and flavour sample, and try Home and End on the timeline. Check that a gesture saves at most one step.
3. Pause the bench. Open **Lab notebook → Overview → Explore the lab floor**, return with **Bench** and check the step and pause state. Try the room link directly. Check notebook tabs and focus after Escape.
4. Follow a lead through a handover. Inspect a batch, scrub the timeline in both directions and switch batches. Press Escape and check the step count and playback setting.
5. Let the Director camera settle on a researcher. Drag or zoom to take control and re-enable Director. Check sound on both pages and confirm that it stops in a hidden tab.
6. Delay the lab module, open the map and follow a researcher, then let the module finish. The view and selection should hold. Verify the network log for one packed block and one team model on a fresh 3D visit. Confirm the original GLBs work with stream decompression disabled.
7. Enter Walk. Test the joystick and WASD, turn towards the chamber and inspect it with E. Return to Walk, approach a pair and select a researcher. Check that closing their detail view restores the previous position.
8. Repeat with reduced motion, then with WebGL 2 disabled or the generated modules blocked. Check the illustrated story, lab link, 2D map, agent selection and notebook controls.

## Data boundaries

- The built-in guide runs in the browser. Custom questions use the selected provider through `/api/chat`. Health reports readiness based on configuration.
- `/api/signup` validates explicit consent and stores the signup and policy version in a private, AES-256-GCM encrypted Blob record. The admin endpoint reads private records with the Blob SDK and fails the page if a required record is unreadable.
- Shared limits use Redis with a bounded process-local fallback. Local fallback cannot coordinate requests across instances.
- Analytics and optional dashboard layout storage start off. The consent manager remembers explicit choices locally. The production homepage loads analytics on opt-in.
- Public simulations use a temporary session. Scheduled lab work and operator controls have separate storage and access rules.

## Components

### CLI (`cli/`)

TypeScript-based CLI tool (`fuse-ceo`) with commands:

- `status` — Team status overview
- `report` — Daily/weekly reports
- `task` — Add tasks to queue
- `queue` — Manage task queue
- `brief` — Full team context dump
- `sync` — Git commit and push by default, local commit with `--no-push`
- `research` — Search research documents

### Teams (`teams/`)

9 specialized team directories, each containing:

- `TEAM.md` — Team identity, capabilities, dependencies
- `context.md` — Current state, priorities, blockers
- Additional team-specific documents

### Queue (`queue/`)

JSON-based task queue:

- `pending.json` — Tasks waiting to be started
- `active.json` — Tasks currently in progress
- `completed.json` — Completed tasks with outcomes

### API (`api/` and `lib/vercel/`)

Vercel Serverless Functions:

- `orchestrate.js` — Claude-powered agent orchestration
- `chat.js` — FUSE Agent chat interface
- `agents.js` — Agent management
- Supporting libraries in `api/_lib/`

### Web UI

- `index.html` — Scrolling product concept, research sources, guide and signup
- `dashboard.html` — Company dashboard (biometric-protected)
- `research-lab.html` — Interactive pilot lab, reports and earlier trial views
- `admin.html` — Admin analytics
- `terms.html` and `privacy.html` — Project terms, data use and consent controls

### Research (`research/`)

Scientific and market research:

- `science/` — Creatine stability, bioavailability, encapsulation
- `content/` — Content strategy
- `testing/` — Lab validation
- `validation/` — Market validation, patent landscape

## Data Flow

### Task Lifecycle

```
CEO adds task → queue/pending.json
Agent picks up → queue/active.json
Work completed → queue/completed.json
Context updated → teams/<team>/context.md
Changes pushed → git commit + push
```

### Cross-Team Communication

Teams communicate via shared markdown files:

- Legal's `claims-register.md` is read by Marketing, Digital Content, Comms
- R&D's `formulation.md` is read by Product, Sales
- Comms' `messaging.md` is read by Digital Content, Branding

## Technology Stack

| Layer          | Technology                                                                                |
| -------------- | ----------------------------------------------------------------------------------------- |
| CLI            | TypeScript, Commander.js, chalk                                                           |
| Frontend       | HTML, CSS, JavaScript, native dialogs, local fonts, Chart.js and optional Three.js scenes |
| Backend        | Vercel Functions (Node.js 24)                                                             |
| Storage        | Upstash Redis, Vercel Blob                                                                |
| AI             | OpenAI or Anthropic for chat, OpenAI for optional internal synthesis                      |
| Auth           | WebAuthn passkeys                                                                         |
| Hosting        | Vercel                                                                                    |
| Source Control | GitHub                                                                                    |

## Research Lab World

The archived bench has a reference exchange and 42 steps, seven per trial. An HttpOnly, SameSite=Strict session cookie (`fuse_lab`) holds only the step number and last activity time. Idle sessions expire after 30 minutes. Each instance can reconstruct any step from the deterministic simulation and cache it for reuse. The cookie can only select public steps. Advancing or resetting a visit cannot change the scheduled world.

The public route returns a limited view of the simulation. Admin settings and daily or weekly reviews stay in the internal world. All scores and laboratory results are simulated hypotheses until validated by physical experiments and claims review.

The frontend is `research-lab.html`, `css/research-lab.css`, and `js/research-lab.js`. The `/api/research-lab` route is routed through the consolidated orchestrator endpoint and backed by `api/_lib/research-lab-state.js`.

Each tick updates:

- scientist agent positions, current intent, selected-agent needs, and reflections
- formulation hypothesis scores across dissolution, taste, mouthfeel, dose, heat, manufacturability, and claims safety
- social conversations between relevant agents
- active formulation disputes and evidence gate status
- memory stream entries with importance scores
- next experiment queue

The lab now ports the useful parts of StanfordHCI's `genagents` model into the current Node/Vercel stack rather than adding a separate Python/Godot service. Each scientist has a scratch identity, retrieves memory nodes using a recency/importance/relevance score, writes structured action and observation memories, forms deterministic reflection memories when recent importance crosses threshold, and compiles a short hierarchical plan before acting. Lab objects expose explicit affordances such as chamber temperature/RPM and analysis-console readouts, and each tick produces internal batch telemetry for dissolution seconds, grit score, dose uniformity, taste cleanliness, and a non-public bioavailability index.

Daily discovery is handled by `/api/research-lab-daily`, protected by `CRON_SECRET` in production and scheduled in `vercel.json` at `0 7 * * *`. The cron advances the lab through three autonomous discovery ticks, then runs a single OpenAI Responses API synthesis pass when `OPENAI_API_KEY` is present and `FUSE_LAB_AI_ENABLED` is not `false`. The default lab model is `FUSE_LAB_AI_MODEL`, falling back to `FUSE_CHAT_MODEL`, then `gpt-5-mini`. Browser auto-ticks remain deterministic so the page cannot accidentally create runaway model spend. If OpenAI is unavailable, the daily endpoint writes a deterministic fallback discovery instead.

The model-backed daily synthesis returns a structured JSON brief: headline, top insight, per-agent findings, next physical test, ranked actions, risk, Sergio decision needed, leading route, four formulation scorecards, and simulation replay beats. The brief is written back into the memory stream as an internal reflection.

The formulation board compresses hypotheses, batch telemetry, Legal/IP blockers, and the latest synthesis into four scorecards: dissolution speed, taste neutrality, manufacturing path, and Legal/IP safety. The internal review includes a station-by-station replay. The public lab generates its own replay from the visitor’s simulated state.

Before spending a daily model call, the lab calculates a progress assessment from formulation score movement, batch telemetry, blocked evidence gates, Sergio decision signals, and next-test clarity. `labControls.progressDrivenSynthesis` and `labControls.progressSignalThreshold` determine whether the model call is recommended. If signals are below threshold, the daily cycle still advances deterministic ticks and records a progress digest without model spend.

Weekly development readiness is handled by `/api/research-lab-weekly`, scheduled at `0 8 * * 1`. It uses `FUSE_LAB_WEEKLY_MODEL`, defaulting to `gpt-5.5`, with `FUSE_LAB_WEEKLY_REASONING=high` by default. This weekly pass is the expensive strategic review: continue, pause, pivot, or kill; readiness score; evidence for/against; required real-world tests; legal/manufacturing risk; next spend decision; and Sergio decision needed. It also writes back to the memory stream as an internal development review. These outputs remain internal simulation hypotheses until R&D wet-lab work and Legal claims review upgrade them.

Admin control is exposed through `/api/research-lab-admin`, protected by signed admin sessions or the legacy `ADMIN_TOKEN`, and surfaced in the admin console's AI Lab Control tab. The backend door can enable or disable scheduled daily/weekly cycles, enable or disable OpenAI synthesis, set daily/weekly model names and weekly reasoning effort, run one deterministic world tick, run the daily cycle manually, or run the weekly GPT-5.5 review manually. Manual runs use `force: true`, so Sergio can run a cycle even when scheduled automation is paused.

## Admin authentication

Admin login is passkey-first through `/api/admin-passkey`. The admin page signs in with a WebAuthn passkey and receives an eight-hour signed bearer session accepted by admin APIs. `ADMIN_USERNAME=sergiopesch`, `ADMIN_PASSWORD_HASH`, and `ADMIN_SESSION_SECRET` remain Vercel environment variables; the password hash is only used to create or recover an admin passkey. Password hashes use the local helper `node scripts/generate-admin-password-hash.js "<password>"`. Admin passkey credentials persist in Upstash Redis through `UPSTASH_REDIS_KV_REST_API_URL` and `UPSTASH_REDIS_KV_REST_API_TOKEN`, with in-memory fallback for local development. `/api/admin-login` no longer issues password sessions. `ADMIN_TOKEN` remains as a legacy direct-API fallback for scripts and emergency access.

The dashboard's email sign-in needs an explicitly configured `CEO_EMAIL`, Resend, Redis and an encryption key. Set `FUSE_PUBLIC_URL` to the trusted site origin. Tokens expire in 15 minutes. Redis consumes each token atomically, and verification issues a browser-bound session valid for 30 minutes.
