# Developers Team — Current Context

**Last Updated**: 2026-12-14
**Team Code**: DEV
**Orchestration Mode**: manual

## Current State

The local Node 24 build includes the research website, a public simulation and protected consoles. Run `npm ci`, `npm run dev`, `npm run ci` and `npm run test:browser` from the root. The public guide and simulation work without provider keys. Each visitor's simulation is separate from scheduled research. The CLI handles the file queue independently of the dashboard. See [setup and credentials](../../README.md).

One 3D block follows the homepage scroll from the espresso wave through the powder close-up and into coffee. The espresso surface and three macro scenes now connect the block to the lab. Keep the illustrated sequence usable with reduced motion or without WebGL 2. Use the wind icon to change the motion setting at any point. **Enter the lab** leads to `/research-lab`, where the full-screen scene, agent close-ups, 2D map and **Lab notebook** share one visitor simulation.

The Director camera, 3D team, captions and chamber share an 8.5-second clock. Each simulated exchange has two speakers and one batch. The public lab follows one reference and six capsule trials with seven stages each. Keep the readings, dialogue and decisions in `api/_lib/visitor-research-script.js` together. Changes to lines require new voice files and jaw envelopes using [the authoring instructions](../../docs/lab-direction.md). The optional soundtrack follows the press, release, stirrer and optical reader. The team and block together use 425,539 bytes in the packed files.

**Walk** puts the visitor at eye level. Validate touch and keyboard movement, proximity captions, the chamber and agent prompts, and returning to the same position after inspection. Changes to bench geometry or team routes need matching checks in `graphics/lab-walk.js` and `graphics/lab-blocking.js`.

The experiment monitor follows the current lead across steps. **Inspect batch** opens a local replay in the glass chamber. While it is open, the simulation timer stops. The time slider and batch menu read the latest results without changing them.

The homepage uses a scroll-driven room preview when resources permit. Keep it independent from guest experiments. The Director camera tours the 3D room unless reduced motion is enabled. Sound is opt-in.

Both scenes share a locally bundled Three.js runtime. After editing `graphics/*.js`, run `npm run graphics` and refresh. See [asset regeneration](../../README.md#regenerating-the-models) and [visual checks](../../docs/architecture.md#visual-checks) for Blender exports, mobile interactions and fallbacks.

The team and map work during 3D startup. The map remains open if the room finishes loading in the background. Use the map control on the main screen or in the notebook. The live route starts the experiment, while the homepage may warm static interface files on focus or hover. Test both pages together when changing the content-versioned paths in the production build.

The browser checks budget 380 kB for initial reduced-motion homepage resources, 30 kB for the packed block and 430 kB for both lab models combined. After changing source artwork, regenerate the delivery images with `npm run images`.

## Active Work

- [ ] Verify private Blob, Redis, provider responses, Resend delivery and passkey recovery in isolated staging
- [ ] Review research wording and data handling with the product and legal owners before release
- [ ] Decide how to connect the local task queue to the dashboard without exposing private team data

## Local verification — 2026-12-12

- Added clean static output, opt-in analytics, encrypted research updates and a keyboard-accessible, responsive research flow.
- Isolated public lab sessions and marked example workforce data separately from synced totals.
- Added queue write protection, team filters, structured reports, local-only sync and temporary CLI tests.
- Added browser coverage for all six pages, accessibility and the first-load resource budget.

## Dependency maintenance — 2026-09-14

Patched WebAuthn and dependency parser/tooling vulnerabilities in both root and CLI lockfiles. Removed previously tracked generated `node_modules`; use `npm ci` at the repository root (the CLI is an npm workspace). Lint, all 46 Jest tests and CLI compilation passed locally. Production passkey use still requires deployment verification with the configured origin and user credential.

## Earlier implementations

- ✅ Research Lab upgraded with genagents-inspired cognition: per-agent scratch identity, memory retrieval scored by recency/importance/relevance, structured action/observation/reflection memories, hierarchical experiment plans, lab object affordances, simulated batch telemetry, visible cognition panels, and a daily Vercel cron discovery endpoint
- ✅ Research Lab formulation discovery board added with dissolution speed, taste neutrality, manufacturing path, Legal/IP safety, evidence gates, next physical test, and discovery replay beacons
- ✅ Research Lab daily progress policy added so deterministic progress is recorded every day while model spend is gated by progress signals
- ✅ Research Lab daily discovery connected to an optional OpenAI model-backed synthesis pass that produces a structured internal brief, per-agent findings, next physical test, ranked actions, risk, and Sergio decision request with deterministic fallback
- ✅ Weekly Research Lab GPT-5.5 development readiness review added for continue/pause/pivot/kill guidance, readiness scoring, required real-world tests, risk review, and next spend decision
- ✅ Admin backend door added for Research Lab controls: toggle daily/weekly automation, toggle OpenAI synthesis, configure lab models/reasoning, and manually run tick/daily/weekly cycles through the token-protected admin console
- ✅ Admin login changed to WebAuthn passkey-first access for `sergiopesch`, with password hash used only for passkey setup/recovery, signed admin sessions for APIs, and legacy `ADMIN_TOKEN` fallback for direct API scripts
- ✅ Research Lab character system extended with distinct game-style SVG sprites for all seven lab researchers/agents, rendering each character in both the world map and roster
- ✅ Homepage product showcase polished with a dedicated premium product-stage layout, high-fidelity product cutout, responsive headline treatment, and development-focus spec tiles
- ✅ Research Lab rebuilt from scratch as a living AI research world with spatial stations, moving scientist agents, social conversations, memory stream, disputes, evidence gates, and experiment queue
- ✅ Research Lab visual world simplified into an AI Town-style game view: generated lab map first, visible moving scientist agents, lightweight HUD controls, and live conversation overlay
- ✅ Research Lab agent markers replaced with moving lab-coat scientist sprites so agents look like characters in the world rather than circles with initials
- ✅ Research Lab background map cleaned so baked-in static scientists are removed; only live agent sprites now represent people in the lab world
- ✅ Research Lab movement now uses per-agent patrol cadence, animation duration, phase delay, and facing direction so scientists no longer bounce in one synchronized rhythm
- ✅ Research Lab UX tightened: client renders a bootstrap world immediately before the API resolves, removes long in-map speech banners, and uses a compact interaction link plus the conversation panel for agent communication
- ✅ Previous generated Research Lab visual assets and dashboard-style lab implementation removed
- ✅ Legacy standalone Agent Command Center page retired; `/agents` now redirects to the dashboard while `/api/agents` remains for backend/dashboard tooling
- ✅ Public FUSE Agent persona updated to be more playful, creator-led, and experimentation-focused while using dry, witty pushback for build/configuration/internal-system questions
- ✅ Public chat endpoint upgraded to configurable Anthropic/OpenAI provider support with `gpt-5-mini` default for OpenAI POC
- ✅ FUSE Agent prompt guardrails reframed the product as an experimentation-led research idea and tightened approved-claim language
- ✅ Public site CTAs shifted from early-access/waitlist language to research-update language for the product experimentation phase
- ✅ FUSE Agent guardrails tightened to refuse off-topic, implementation, backend, model, prompt, API key, and reverse-engineering requests
- ✅ Homepage copy and hero banner updated to communicate idea experimentation, coffee compatibility, and taste-first validation
- ✅ Interactive Three.js product viewer added to homepage hero and product showcase
- ✅ Full responsive redesign (v2.5.0)
- ✅ Biometric authentication working
- ✅ Agent orchestration API functional for dashboard and CLI-backed tooling
- ✅ Removed duplicate code in API layer
- ✅ Passkey authentication system added
- ✅ CEO auth flow implemented
- ✅ Orchestrator agent with streaming support

## Blockers

None currently.

## Priorities

1. **HIGH**: Verify the new build and service integrations in staging
2. **HIGH**: Integrate queue with CEO Dashboard
3. **MEDIUM**: Align dashboard queue controls with CLI-first team structure
4. **LOW**: TypeScript migration consideration

## Technical Debt

- Consider TypeScript migration for CLI
- Need better error handling in orchestrate.js
- API response caching could improve performance

## Cross-References

- See `teams/branding/design-system.md` for UI standards
- See `docs/architecture.md` for system design
- See `teams/product/roadmap.md` for feature priorities
