# FUSE Creatine

FUSE is exploring a creatine monohydrate block for coffee. The website explains the idea, the questions behind it and how to follow the research. The product images are concept renders. The lab simulates experiments. Product performance still needs physical testing.

## Run locally

Use Node.js 24 and npm from the repository root. The CLI is an npm workspace.

```sh
npm ci
npm run dev
```

Open [the website](http://127.0.0.1:3000/). Change the port with `PORT=3100 npm run dev`. The server listens on loopback, reloads server code on edits and serves static files directly. Refresh the page after editing HTML, CSS or browser scripts.

Scroll in either direction to follow the block through coffee, study the three research questions and approach the lab. The wind button switches to a stationary layout. Sound is optional. You can explore the concept, the amount calculator, the built-in guide and the lab without accounts or keys. [Health](http://127.0.0.1:3000/api/health) reports `degraded` when custom chat or signup storage is unavailable. It checks configuration without contacting providers.

| Path | What to expect |
| --- | --- |
| `/` | Scroll through the product concept, explore the research, ask the guide a question or sign up for updates |
| `/research-lab` | Explore a simulated London lab, select one of seven fictional agents and read the lab notebook |
| `/privacy` and `/terms` | Data use, cookie settings and project terms |
| `/admin` | Passkey sign-in, research signups, analytics and scheduled lab controls |
| `/dashboard` | Owner sign-in, service status, synced agent totals and labelled sample data |

## Explore the block and lab

Scroll down the homepage to follow a single 3D block from a red-lit espresso wave to a close-up over cream-coloured powder, then into amber coffee. Scroll back up to retrace its path. The illustrated version keeps the same sequence when reduced motion is enabled or WebGL 2 is unavailable.

Choose [Enter the lab](http://127.0.0.1:3000/research-lab) in the lab section. On capable devices the scroll already moves the camera through the room. The room fills the screen, with London at sunset beyond the windows. The **Director** camera follows the conversation from the team to the equipment they discuss. The two speakers’ names in the captions are shortcuts to their close-ups. Drag or zoom to take over the camera. Select **Sound off** to hear the team, the press, the stirrer and footsteps for this tab. Uncheck **Character voices** under **Lab notebook → Overview** to keep the room sounds alone.

The team is trying to make a square creatine capsule break up quickly without leaving grit in coffee. Start with the reference cup, then follow six trials. In the first, easing the press makes the square break up sooner. Watch what the reader finds in the swirl and how that changes the next square. The measurements and characters are fictional.

Select **Walk** to explore at eye level. Use WASD or the on-screen stick to move, then drag to look around. The arrow keys also move and turn. Centre the dot on a researcher or the sample chamber and press **E** or tap the prompt. **Escape** returns to your spot on the floor, then exits Walk. You can explore while the simulation is paused.

Use **Follow** to stay with the experiment lead through a handover. **Inspect batch** lets you replay a simulated result or scrub through the release and dispersion. Open **Lab notebook → Results** and choose a batch to compare it to the cup the team tested it against. After the last exchange choose **Start over** to return to the reference cup. See [directing the lab](docs/lab-direction.md) for the animation references, voice process and review checklist.

Use **2D map** to pick a researcher while the room loads. Switch back with **3D lab**. With a camera control focused, the left and right arrows orbit, up and down zoom, and Home recentres the view.

### Working on the graphics

`npm run dev` and `npm run build` bundle the graphics automatically. After editing the source modules in [graphics/](graphics/), run `npm run graphics` to regenerate `js/generated/` and refresh the page.

### Regenerating the models

The site uses the included Blender models and locally encoded artwork. The graphics build automatically generates compressed `.bin` files beside the original GLBs. After changing the source coffee or lab images, run `npm run images` and commit the generated AVIFs alongside their sources. Normal builds use the checked-in images.

Only asset authors need Blender 4.3+ with its glTF exporter. Run these commands from the repository root to replace the product model, stills and lab character models, then rebuild the site.

```sh
blender -b -t 4 --factory-startup --python-exit-code 1 -P graphics/blender/block.py
blender -b -t 3 --factory-startup --python-exit-code 1 -P graphics/blender/team.py
npm run build
```

The first command renders square Cycles stills at 3840, 800 and 480 px. The second rebuilds the team, which references the portrait textures in the adjacent folder. Live rendering adapts to the screen. Scene artwork and fictional portraits are separate assets. See [graphics architecture and visual checks](docs/architecture.md#graphics) for loading behaviour, licences and QA.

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
npm run test:browser
```

- `npm run ci` lints JavaScript, builds the six-page site, runs Jest, compiles TypeScript and tests CLI operations in temporary workspaces.
- Browser checks start a separate server on port 3199. They cover desktop and mobile Chromium, keyboard interactions, signup retry, consent, lab state, sign-in gates, page width and automated axe checks. To reuse installed Chromium, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`. CI uses one worker to avoid concurrent software rendering and annotates failed assertions on GitHub.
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

The homepage and lab share versioned graphics, fonts and controllers under `/static/`. Deploy the full build output together. Only these content-addressed URLs receive a year of browser caching. Verify the generated pages on a static server as well as the development server when editing URL handling.

The opening exchange and 42 steps cover six trials of seven stages each. A session cookie remembers the step across instances. Progress resets after 30 idle minutes or when the cookie is cleared. Visitor actions have no access to the scheduled research state. See [architecture](docs/architecture.md) for storage boundaries and [technical decisions](teams/developers/decisions.md) for the rationale.
