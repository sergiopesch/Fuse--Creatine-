# FUSE Creatine

FUSE is exploring a creatine monohydrate block for coffee. The website explains the idea, the questions behind it and how to follow the research. The product images are concept renders. The lab simulates experiments. Product performance still needs physical testing.

## Run locally

Use Node.js 24 and npm from the repository root. The CLI is an npm workspace.

```sh
npm ci
npm run dev
```

Open [the website](http://127.0.0.1:3000/). Change the port with `PORT=3100 npm run dev`. The server listens on loopback, reloads server code on edits and serves static files directly. Refresh the page after editing HTML, CSS or browser scripts.

Scroll in either direction to follow the block through coffee, study the three research questions and approach the lab. The header menu contains motion and sound settings. Sound starts muted. The lab chapter heading opens the simulation. You can explore the concept, the amount calculator, the built-in guide and the lab without accounts or keys. [Health](http://127.0.0.1:3000/api/health) reports `degraded` when custom chat or signup storage is unavailable. It checks configuration without contacting providers.

| Path | What to expect |
| --- | --- |
| `/` | Scroll through the product concept, explore the research, ask the guide a question or sign up for updates |
| `/research-lab` | Walk the pilot lab, run a batch with the team and compare simulated results |
| `/privacy` and `/terms` | Data use, cookie settings and project terms |
| `/admin` | Passkey sign-in, research signups, analytics and scheduled lab controls |
| `/dashboard` | Owner sign-in, service status, synced agent totals and labelled sample data |

## Explore the block and lab

Scroll down the homepage to follow a single 3D block from a red-lit espresso wave to a close-up over cream-coloured powder, then into amber coffee. Scroll back up to retrace its path. The illustrated version keeps the same sequence when reduced motion is enabled or WebGL 2 is unavailable.

[Enter the lab](http://127.0.0.1:3000/research-lab) to test a 3 g square in coffee. Try to break it up within six seconds and leave at most 50 mg in clumps after 15 seconds. Both targets are fictional. See [how the model works](docs/pilot-science.md) for the assumptions and limitations.

- Drag to look. Walk with WASD, the arrow keys or the phone stick. Select a researcher or use **Ask** at a station for advice on your settings. The camera returns to the experiment when they finish. Walking away or choosing a station gives you immediate control. Press **E** near a highlighted machine, use the bottom bar or press 1–6 to visit a station. Escape backs out of a close-up or returns to the floor.
- Choose the grain size, blending time, compaction pressure, coffee temperature and stirring speed. Each operation locks its own setting. You can set up the next machine while the team works. Select the instrument's expand icon for a close-up.
- Choose **Follow batch** to go from the scales to the scanner, or **Manual** to set up each station. **Auto-run** at a station hands the remaining work to the team. Walk away or choose another station at any time. **Follow** rejoins the sample. **Take over** lets the current operation finish and hands control back to you.
- Check the report after analysis. Try the recommended change or copy a previous recipe. The **Lab book** keeps up to ten reports in this tab. It compares the last two runs and shows trends from the third batch onwards.
- Sound is optional. Captions work while muted. For a lighter experience, choose **Lab book → Room graphics → Use station view**. The live instruments and batch still run. Station view starts automatically with Data Saver or without WebGL 2. Room images in this mode show each station before use.

### Earlier trials

The [coffee bench](http://127.0.0.1:3000/research-lab?view=bench) preserves the reference cup, six scripted trials, timeline, dialogue and notebook. Tap the coffee for ripples or drag across it to stir. The [original 3D room](http://127.0.0.1:3000/research-lab?view=archive) shares progress with that bench. The new lab has its own per-tab batch history.

See [directing the lab](docs/lab-direction.md) for voice and animation references and [rendering the lab](docs/lab-rendering.md) for lighting, coffee and profiling guidance.

### Working on the graphics

`npm run dev` and `npm run build` bundle the graphics automatically. After editing the source modules in [graphics/](graphics/), run `npm run graphics` to regenerate `js/generated/` and refresh the page.

### Regenerating the models

The site uses the included Blender models and locally encoded artwork. The graphics build automatically generates compressed `.bin` files beside the original GLBs. Run `npm run images` after editing artwork listed in [the image script](scripts/images.js). The runtime uses the checked-in images in `assets/lab/bench/`.

After changing the team or room, run `npm run lab:cast` with Playwright Chromium installed. This updates the Lab Book photos, station views, poster, legacy bench and their revision together. See [the capture notes](docs/lab-rendering.md).

Only asset authors need Blender 4.3+ with its glTF exporter. Run these commands from the repository root to regenerate the product and team, then rebuild the site.

```sh
blender -b -t 4 --factory-startup --python-exit-code 1 -P graphics/blender/block.py
blender -b -t 3 --factory-startup --python-exit-code 1 -P graphics/blender/team.py
blender -b -t 4 --factory-startup --python-exit-code 1 -P graphics/blender/bench.py
npm run lab:cast
npm run build
```

`block.py` exports the product mesh and Cycles stills. `drape.py` simulates the coat cloth and `team.py` rebuilds the team from the fictional portraits and the measurements committed alongside it. See [fitting the crew](docs/lab-rendering.md#fit-the-fictional-crew) before replacing a portrait. `bench.py` reuses the block design to render `square.webp` and the rotation frames in `tumble.webp`. Append `-- --poster-only` to its command to regenerate only the bench still. See [graphics architecture and visual checks](docs/architecture.md#graphics).

### Rebuild the bench physics

The compiled module ships with the site. Only changes to [bench.rs](graphics/physics/bench.rs) need Rust. With rustup installed, run these commands from the project root.

```sh
rustup target add wasm32-unknown-unknown
sh graphics/physics/build.sh
npm test -- --runInBand tests/bench-physics.test.js
npm run build
```

## Configure services

The dev server inherits its environment. To load a private local file explicitly, copy [.env.example](.env.example) to `.env`, fill in only the services you need, then run `node --watch --env-file=.env scripts/dev.js`. Use separate credentials and isolated storage for development. Keep secrets out of Git and browser code.

| Feature | Configuration |
| --- | --- |
| Research signups | A private Vercel Blob store, `BLOB_READ_WRITE_TOKEN` and a stable `ENCRYPTION_KEY` of at least 32 characters. Consent is required. Keep the key safe to read existing records. |
| Custom chat | Select `openai` or `anthropic` with `FUSE_CHAT_PROVIDER`. Supply the matching API key and optionally `FUSE_CHAT_MODEL`. |
| Persistent admin passkeys and shared limits | Set both `UPSTASH_REDIS_KV_REST_API_URL` and `UPSTASH_REDIS_KV_REST_API_TOKEN`. Local rate limits only cover one process. |
| Admin recovery and sessions | Set `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET`. See [admin authentication](docs/architecture.md#admin-authentication). |
| Dashboard email links | Set `CEO_EMAIL`, `RESEND_API_KEY`, a verified `RESEND_FROM_EMAIL`, a trusted `FUSE_PUBLIC_URL`, Redis and `ENCRYPTION_KEY`. Links expire in 15 minutes and can be used once. |
| Scheduled lab work | Set `CRON_SECRET` in production. AI synthesis is optional and uses OpenAI. See the [lab architecture](docs/architecture.md#research-lab-world) for spend controls. |

Optional analytics and saved dashboard preferences start off. Visitors can change them in Cookie settings. The homepage loads Vercel analytics only on approved production hosts after opt-in.

## Check a change

```sh
npm run ci
npx playwright install chromium
FUSE_TEST_BUILD=1 npm run test:browser
```

- `npm run ci` lints JavaScript, builds the six-page site, runs Jest, compiles TypeScript and tests CLI operations in temporary workspaces.
- Browser checks start a separate server on port 3199. With `FUSE_TEST_BUILD=1` they serve the current `dist/site` from the build above, including versioned URLs and cache headers. Run `npm run test:browser` without that setting to check development files. They cover desktop and mobile Chromium, keyboard interactions, signup retry, consent, lab state, sign-in gates, page width and automated axe checks. To reuse installed Chromium, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`. CI uses one worker to avoid concurrent software rendering and annotates failed assertions on GitHub.
- `npm run test:integration` writes a persistent synthetic signup. Run it only against an isolated test store with `RUN_SIGNUP_INTEGRATION=1` and a matching test `ADMIN_TOKEN` of at least 32 characters. The default target is loopback on port 3000. Remote staging requires an HTTPS `BASE_URL` and explicit `--allow-remote`.

## Team CLI

```sh
npm run fuse -- status DEV --json
npm run fuse -- queue list --team DEV --json
npm run fuse -- research coffee stability
```

After `npm run fuse:build`, use `node cli/dist/index.js --help` for all commands. Team contexts live in [teams/](teams/). The CLI manages files in [queue/](queue/) separately from the dashboard APIs. Queue writes use a lock directory and staged files. If a crash leaves `queue/.write-lock`, confirm that no writer is active and inspect all three queue files before clearing the lock.

Review `git status` before syncing. `sync --no-push` stages and commits all changes locally. Plain `sync` also pushes.

## Build and hosting

`npm run build` recreates `dist/site` from [the public file list](scripts/public-files.js). The same list controls local static serving. Team documents, task data, local environment files and server code stay outside this directory. Vercel bundles [API handlers](api/) separately and applies [routing, headers and schedules](vercel.json). The local Express adapter does not run scheduled jobs or reproduce serverless instance lifetimes.

The homepage and lab share versioned graphics, fonts and controllers under `/static/`. Deploy the full build output together. Only these content-addressed URLs receive a year of browser caching. Use `node scripts/dev.js --built` after building to inspect the generated pages with the local API adapter. The production browser checks verify asset URLs and caching for the homepage and lab.

The opening exchange and 42 steps cover six trials of seven stages each. A session cookie remembers the step across instances. Progress resets after 30 idle minutes or when the cookie is cleared. Visitor actions have no access to the scheduled research state. See [architecture](docs/architecture.md) for storage boundaries and [technical decisions](teams/developers/decisions.md) for the rationale.
