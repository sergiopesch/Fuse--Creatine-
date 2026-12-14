# Architecture — FUSE Creatine

## System overview

The repository has two independent paths for work.

~~~
fuse-ceo CLI  →  team markdown, JSON queue and reports on disk
Browser       →  static pages  →  /api handlers  →  configured services
~~~

The dashboard fetches API data. It does not read or mutate the local CLI queue. Its sample workforce cards are separate from synced agent totals. Teams record decisions in their team folders and keep their `context.md` current.

`scripts/public-files.js` controls the six public HTML routes, metadata and three asset directories. `npm run build` copies these to `dist/site`. Vercel runs the functions in `api/` separately. The loopback adapter in `scripts/dev.js` applies the same redirects and API rewrites as `vercel.json`.

## Graphics

[The graphics build](../scripts/graphics.js) uses esbuild to bundle `graphics/studio.js` and `graphics/lab.js` as ES modules with a shared, hashed Three.js chunk. Both local startup and the static build generate `js/generated/`. Serve the entries, shared chunk and licence notices together. Three.js and its glTF loader are [MIT licensed](../assets/vendor/three-LICENSE.txt). WebGL 2 is the browser rendering API.

The build runs gltfpack on both GLBs with named meshes and materials retained, then gzips each packed model into a `.bin` file. The tablet keeps floating-point positions for the procedural mineral shader. [The loader](../graphics/models.js) uses `DecompressionStream`, the [MIT-licensed meshoptimizer decoder](../assets/vendor/meshoptimizer-LICENSE.md) and a relative texture base. If decoding fails or the browser lacks stream support, it tries the original GLB.

[The production build](../scripts/build.js) versions media and code separately in `/static/`. The code version includes the media version because styles and modules contain image and model URLs. Only these versioned paths use immutable caching. The page HTML, unversioned assets and API responses retain their own cache policies.

### Homepage

The site build minifies the public controllers and styles through esbuild. The development server serves the original files. Run the browser checks against the development server and check the generated files in `dist/site` after changes to the build.

`js/studio-loader.js` keeps the scroll position authoritative. It uses a filtered, signed velocity to vary the tilt, spray and highlights. Chapter positions are measured on layout changes. At rest, a lower-frequency clock animates the current scene without rewriting unchanged text and camera styles. Hiding the document stops this work. The wind control respects the system setting initially and can switch motion on or off without reloading.

`js/espresso.js` is deferred until after load or the first scroll. A single WebGL 2 canvas moves between the opening splash, dissolved coffee and crema. A subdivided mesh and refracted point sprites suggest waves and suspended droplets on a photographic texture. This effect illustrates motion without modelling real product behaviour. If the context is lost, the still remains visible.

`js/micro.js` positions the three research exposures using the measured article heights. The calculator can expand without advancing the camera. Keep the ellipse of the beaker aligned with the lab pendant during the move from 0.29 to 0.43 in the preview. With reduced motion, the images live in the articles and use the standard document layout.

Scroll position drives one block through three scenes. It moves from an espresso wave into a close-up over cream-coloured powder, then beneath the surface of the amber coffee. The illustrated sequence keeps the story readable with reduced motion or without WebGL 2. The **Enter the lab** button in the lab preview links to `/research-lab`.

[Blender](../graphics/blender/block.py) exports `assets/models/fuse.glb` before applying Cycles materials to render transparent WebP stills. The 3840 × 3840 image is a source asset. The live scene loads dynamically and adapts its rendering resolution to the device.

The tablet mesh is shared with the chamber. The die depth in the Blender source and the stamp occlusion range in `graphics/mineral.js` must match. In `graphics/studio.js`, 15,400 grains use deterministic seeds and a moving dissolution front. Wheel movement is smoothed for 46 ms without intercepting native scroll. Larger jumps, including navigation links, immediately synchronise to the page.

The **Inside the lab** section requests the room as the visitor approaches it. The label-free mount in `graphics/lab.js` receives its camera position and character animation time from the page. It creates no guest session and sends no simulation requests. It uses the existing image when saving data, using software graphics, missing WebGL 2, preferring reduced motion, reporting under 4 GB of device memory or losing the rendering context.

`js/sound.js` synthesises sound locally after opt-in. The choice is scoped to the tab and the browser may require another gesture after navigation. Hiding the tab suspends playback.

### Research lab

`graphics/lab-room.js` combines the architecture and atmosphere modules to build a full-viewport room overlooking London at sunset. `graphics/lab.js` animates the seven fictional agents from [the team export](../graphics/blender/team.py). Keep model IDs aligned with the API and the separate AI portraits in `assets/lab/portraits/`.

The Blender export embeds the fictional face textures, seven facial shapes per person and two finger poses per free hand. Keep the separate portraits for the roster. The complexion shader in `graphics/lab.js` adds a warm diffuse wrap near the light boundary on the face. The hair, eyes and clothes use separate materials. `graphics/lab-blocking.js` defines paths in world metres for the scientists and Pipette. `graphics/lab-motion.js` uses those paths to turn, lean, gesture and react to a partner. The arm solver and expression controls in `graphics/lab-performance.js` use the shared pose and the instrument locations. The active speaker's jaw follows speech energy. Listeners glance at their partner and the working area.

Each public step has two lines from `api/_lib/visitor-research-script.js`. The visitor projection in `api/_lib/visitor-research-lab.js` reconstructs the team, batch log, experiment and next decision for the selected step. The reference is B-400. B-401 and B-402 change the press. The next two trials change the stirrer relative to B-402, then B-405 changes temperature. The repeat B-406 uses all three settings from B-402.

The apparatus follows the same sample across brewing, pressing, release, mixing, analysis, tasting and review. `graphics/lab-instruments.js` draws the scanner and sample hardware. On the monitor, time, grit and taste replace the procedure settings as they become available. The **Results** comparison uses the trial’s explicit comparison batch. Visitors can still preview motion before a result is reviewed.

Each dubbed exchange has a local MP3 and a text-checked entry in `api/_lib/visitor-voice.json`. A mismatch suppresses the recording. Web Audio decodes the current exchange after opt-in and prepares its successor. On resume the source starts at the current caption time. See [direction and offline voice production](lab-direction.md).

Each exchange lasts 8.5 seconds. The API supplies the simulated readings and speaker IDs. The page advances the exchange at 4.25 seconds, then requests the next step at 8.5 seconds. The clock stops while the tab is hidden, during inspection, while paused and while awaiting a request. The **Director** camera in `graphics/lab-director.js` composes two-person shots, reactions and equipment close-ups using this clock. Manual camera input exits the tour. Reduced motion disables it. A depth texture drives lens blur on compatible GPUs. Software devices bypass that pass.

**Walk** uses a separate first-person camera pose in `graphics/lab-walk.js`. It handles joystick and keyboard input, bench and actor collision checks, proximity captions and the centre prompt. Closing a person or batch view returns to that pose. The camera can move while simulation time is frozen. The Web Audio mix reads chamber position in camera space and follows the same fluid animation as the visible apparatus.

The renderer checks groups of lab props against the camera view and skips individual objects outside it. Devices supporting WebGL multi-draw can render joints with the same material together while retaining the individual rigs for animation and picking. The room renders up to 3840 × 2160 pixels on hardware graphics. Sustained frame rates under 20 fps reduce the pixel budget during playback. Pausing restores the full budget for inspection. Software rendering uses lower limits throughout.

`js/research-lab.js` connects the scene, 2D map and **Lab notebook** drawer to the same visitor simulation. The module request runs alongside the initial data request. A visitor can choose the map before 3D is ready. The map image loads on demand and the room stays inactive until the visitor selects it again. Only the visible notebook tab is populated on each update. Selecting an agent in the room or from the portrait strip brings them into focus. The notebook groups controls under **Overview**, agent details under **Team**, the event history under **Activity** and simulated data under **Results**.

**Follow** selects the lead specified by the simulation on each handover. **Inspect batch** uses the same Blender block as the homepage in a close-up of the chamber. The replay reads the selected batch duration, divides elapsed time by that duration and passes the fraction to `sampleAt`. The apparatus in `graphics/lab-apparatus.js` uses that fraction to replay the chamber release, fluid surface, particles and screens. The animation illustrates a simulated result. Only the simulation supplies results, and scrubbing sends no requests. The map and notebook remain available without WebGL 2.

### Visual checks

Run [the browser suite](../README.md#check-a-change), then check these interactions on a phone and with a keyboard.

1. Scroll both ways through the splash, powder and coffee. Watch for jumps or obscured text at the transitions. Follow **Enter the lab**.
2. Pause the simulation, focus an agent and open the notebook. Move between tabs, close with Escape and check that focus returns to the opener. Check that the selected agent and paused step survive switching views.
3. Follow a lead through a handover. Inspect a batch, scrub the timeline in both directions and switch batches. Press Escape and check the step count and playback setting.
4. Let the Director camera settle on a researcher. Drag or zoom to take control and re-enable Director. Check sound on both pages and confirm that it stops in a hidden tab.
5. Delay the lab module, open the map and follow a researcher, then let the module finish. The view and selection should hold. Verify the network log for one packed block and one team model on a fresh 3D visit. Confirm the original GLBs work with stream decompression disabled.
6. Enter Walk. Test the joystick and WASD, turn towards the chamber and inspect it with E. Return to Walk, approach a pair and select a researcher. Check that closing their detail view restores the previous position.
7. Repeat with reduced motion, then with WebGL 2 disabled or the generated modules blocked. Check the illustrated story, lab link, 2D map, agent selection and notebook controls.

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
- `research-lab.html` — Interactive research simulation with agent close-ups and a lab notebook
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
| Backend        | Vercel Functions (Node.js 24)                                                           |
| Storage        | Upstash Redis, Vercel Blob                                                                |
| AI             | OpenAI or Anthropic for chat, OpenAI for optional internal synthesis |
| Auth           | WebAuthn passkeys                                                                         |
| Hosting        | Vercel                                                                                    |
| Source Control | GitHub                                                                                    |

## Research Lab World

The public lab has a reference exchange and 42 steps, seven per trial. An HttpOnly, SameSite=Strict session cookie (`fuse_lab`) holds only the step number and last activity time. Idle sessions expire after 30 minutes. Each instance can reconstruct any step from the deterministic simulation and cache it for reuse. The cookie can only select public steps. Advancing or resetting a visit cannot change the scheduled world.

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
