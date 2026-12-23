# Developers Team — Current Context

**Last Updated**: 2026-12-19
**Team Code**: DEV
**Orchestration Mode**: manual

## Current State

The Humanoit v1.1 cast uses fitted facial planes, strand hair combed along each portrait at load, simulated coat folds and station-specific coat patterns. The close-up renderer binds lashes, brows and beards to expression offsets, adds two fitted pairs of lenses. From the front, a sheet over the figure shows the portrait itself. From the side and the back, the hair takes its outline, direction and colour from the portrait. The jaw, smile and brow drive local skin tension. Hair draws fewer, wider strands as the camera pulls back. The two lids close at slightly different rates and meet their lashes at full blink. Pipette’s display looks toward the tray, lifts at handoff and pulses with the voice. The packed crew and block total 313,562 bytes before the six face atlases (624,574 bytes). Use the 412 px fitting plates in graphics/blender/portraits for measurements. The 1648 px WebP files in assets/lab/portraits supply close-up detail. Run the [character checks](../../docs/lab-rendering.md#how-humanoit-fits-into-fuse) for both exports and rebuild every capture after changing a pose or material.

The local Node 24 build includes the research website, a public simulation and protected consoles. Run `npm ci`, `npm run dev`, `npm run ci` and `npm run test:browser` from the root. The public guide and simulation work without provider keys. Each visitor's simulation is separate from scheduled research. The CLI handles the file queue independently of the dashboard. See [setup and credentials](../../README.md).

Check [slow forward and reverse scrolling](../../docs/lab-rendering.md#profile-the-homepage-scroll) through the footer on desktop and mobile. The touch homepage keeps all text in document flow over a continuous camera move. A compact water surface follows the coffee from the opening to the crema on supported phones. Check the product drop and beaker transition in both directions. Profile a cold swipe as well, including the first two texture uploads. Test WebKit with a changing toolbar height and check the scripted fallback on browsers without view timelines. Include individual and overlapping wheel clicks at different display scales, scrolling over the header and footer, fine trackpad input, expanded answers, the mobile menu and landscape toolbar changes. The [input and asset notes](../../docs/architecture.md) cover optional wheel smoothing and the bean sprite sheet. In the compact 3D lab, open the instrument to see its close-up. Data Saver keeps the live instrument in view. The [rear and profile review](../../docs/lab-rendering.md#inspect-a-turn-from-behind) covers the six hairlines, ears, gaze, neck and shoulder fit.

The homepage menu contains sound and reduced motion controls. The lab heading links directly to Mira at the mixing bench. Check the handoff from the homepage image to the moving room on tall and wide screens. For changes to the fictional cast follow [the offline fitting and capture notes](../../docs/lab-rendering.md#fit-the-fictional-crew). Verify each operator’s face during **Ask** on mobile and desktop and the return to the instrument.

The [pilot lab](../../docs/pilot-science.md) tracks one simulated 3 g charge through six stations. A shared metre scale governs the compact, gravity, 78 mm glass and two sample draws. The close-up, free camera and Auto-run share that clock. A repeat records the change in both readings. See the [camera checks and Blender rebuild](../../docs/lab-rendering.md#keep-the-same-scale-from-the-die-to-the-reader) before changing props or optics.

The six operators use individually fitted heads and uniforms, joint-driven fabric, planted feet and distinct gaze and speech timing. [Humanoit integration](../../docs/lab-rendering.md#how-humanoit-fits-into-fuse) covers the offline fitting, runtime materials and licensing. Both model formats retain the seven exported facial controls. The [live fit](../../docs/lab-rendering.md#how-the-live-rig-uses-a-recorded-line) adds six corrective poses, articulated eyelid edges, 16 crowns and two tongue controls. All 34 human station lines and 43 archive conversations have sound timings. Run `python3 scripts/voice_alignment.py` to realign the archive. Regenerate the station timings with `python3 scripts/pilot-voices.py --lips-only` using NumPy, FFmpeg and `pocketsphinx==5.0.4`. [Body and voice notes](../../docs/lab-rendering.md#body-fitting-and-facial-motion) cover Blender, recorded lip tracks and the multi-view checks. Run the crew, gait, expression and portrait tests after changing an operator. Watch the scale handoff and all five physical switches. After a cast or room change use `npm run lab:cast` to refresh all 44 published images and their revision. Keep the original face textures in `portraits/` separate from the rendered UI images in `headshots/`. In Data Saver, check the speaker stays in focus during an answer and the instrument returns afterwards.

Scene lengths and fades live in [`js/pacing.js`](../../js/pacing.js). Change them there, then run the story coverage check in `e2e/site.spec.js`, which keeps readable copy on screen for at least 90% of the scroll.

The homepage follows one block from the espresso wave into coffee. This uses a standalone WebGL 2 module and the same Blender mesh as the room. The browser tests check the module size, research photo fallback, chapter alignment in both directions and reuse of one coffee drawing buffer. Follow [the homepage profiling steps](../../docs/lab-rendering.md#profile-the-homepage-scroll) when changing motion or image sizes. The beaker rim becomes the pendant over the same room still that opens the lab. Reuse the responsive asset and its crop in both places. Keep the 3D room and crew off the homepage so scene initialisation never interrupts scrolling. Keep the illustrated route available for reduced motion and browsers without WebGL 2.

**Enter the lab** opens the interactive floor at `/research-lab` or `?view=room`. The entry script requests the older layout and timeline only for the archive and bench. [The Astra study](../../docs/astra-study.md) covers startup and how the camera follows the sample to Max. Compare completed batches at the same instant from the Lab book. Confirm the numerical view works if the optional replay module is blocked. The batch controller, local close-ups and notebook work during Three.js loading and on context loss. Test the six stations manually and with Auto-run. Check that leaving a station preserves the operation, hides no controls and lets the visitor set up a future station. See [the screening model](../../docs/pilot-science.md) before changing the rates. Run `python3 scripts/pilot-voices.py <kokoro-directory>` in the offline voice environment when changing crew lines.

The station controls, live gauges and room equipment share `graphics/pilot-cycle.js`. After geometry changes, regenerate the station views and check the projected pins in free walk. **Follow batch** starts the guided run. **Manual** opens the scales. Verify the manual E shortcut, Auto-run handoffs, Follow after walking away, the camera framing Max’s vial and the station-view fallback with Data Saver. Check the two-run comparison in the Lab book and the history charts after a third run. Recording changes require rebuilding captions, jaw motion and lip shapes together.

The earlier bench at `?view=bench` keeps its compact API request. Its notebook links to the earlier 3D room, also available at `?view=archive`. **Bench** returns to the same scripted visit.

[The bench](../../graphics/bench.js) layers the Blender square over AI-generated room, glass and grip images. Mira frames the question, Max inspects residue and Ava compares flavour. The close-ups use still photography-style artwork. Animated characters run in the optional WebGL 2 room. Commit [bench.rs](../../graphics/physics/bench.rs) with its compiled physics.wasm after rebuilding. Check both wasm-120 and analytic modes on #benchStage. Check pointer ripples, timeline previews, the flavour sample and a paused round trip through the room. Keep the 2D map selectable while the room loads.

The reference and six trials share an 8.5-second clock per exchange across views. Keep readings, dialogue and decisions together in `api/_lib/visitor-research-script.js`. Update the [optional voices and jaw envelopes](../../docs/lab-direction.md) when lines change. Room geometry and route changes need collision checks in `graphics/lab-walk.js` and `graphics/lab-blocking.js`.

After editing `graphics/*.js`, run `npm run graphics` and refresh. See [asset regeneration](../../README.md#regenerating-the-models), [rendering guidance](../../docs/lab-rendering.md) and [visual checks](../../docs/architecture.md#visual-checks). Check both pages when changing versioned production asset paths.

The browser checks budget 380 kB for initial reduced-motion homepage resources, 30 kB for the packed block and 430 kB for both lab models combined. The bench checks allow 690 kB on desktop and 630 kB on a narrow viewport at 1× density. Regenerate indexed artwork with `npm run images` and follow the README for bench art.

On a 390 × 844 screen at 3× density, use the medium glass, grip and square. Keep the three under 205 kB combined. Rebuild them with `npm run images -- --bench`. Check the full textures at desktop width and 3× density as well.

CI tests the built site on port 3199. Reproduce with `npm run ci` followed by `FUSE_TEST_BUILD=1 npm run test:browser`. The default development server on port 3000 still serves source files with caching disabled.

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
- ✅ Lab crew look photographic from every side: eight pictures per person follow the head and the coat (`graphics/lab-turnaround.js`), and the gloved hands have real joints (`graphics/blender/hand.py`)
- ✅ Lab crew move with their voice: head, brows, shoulders and hands follow the stressed syllables (`graphics/lab-prosody.js`)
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
