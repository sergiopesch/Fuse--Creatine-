# Architecture — FUSE Creatine

## System overview

The repository has two independent paths for work.

~~~
fuse-ceo CLI  →  team markdown, JSON queue and reports on disk
Browser       →  static pages  →  /api handlers  →  configured services
~~~

The dashboard fetches API data. It does not read or mutate the local CLI queue. Its sample workforce cards are separate from synced agent totals. Teams record decisions in their team folders and keep their `context.md` current.

`scripts/public-files.js` controls the six public HTML routes, metadata and three asset directories. `npm run build` copies these to `dist/site`. Vercel runs the functions in `api/` separately. The loopback adapter in `scripts/dev.js` applies the same redirects and API rewrites as `vercel.json`.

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

- `index.html` — Marketing landing page
- `dashboard.html` — Company dashboard (biometric-protected)
- `research-lab.html` — Living research lab world with moving scientist agents, social conversations, formulation hypotheses, disputes, evidence gates, memory stream, and experiment queue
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
| Frontend       | HTML, CSS, JavaScript, native dialogs, local fonts and Chart.js                                                             |
| Backend        | Vercel Functions (Node.js 24)                                                           |
| Storage        | Upstash Redis, Vercel Blob                                                                |
| AI             | OpenAI or Anthropic for chat, OpenAI for optional internal synthesis |
| Auth           | WebAuthn passkeys                                                                         |
| Hosting        | Vercel                                                                                    |
| Source Control | GitHub                                                                                    |

## Research Lab World

The public lab follows 42 steps over two simulated weeks. An HttpOnly, SameSite=Strict session cookie (`fuse_lab`) holds only the step number and last activity time. Idle sessions expire after 30 minutes. Each instance can reconstruct any step from the deterministic simulation and cache it for reuse. The cookie can only select public steps. Advancing or resetting a visit cannot change the scheduled world.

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
