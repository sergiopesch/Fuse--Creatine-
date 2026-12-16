# FUSE study of the Astra catalogue

15 December 2026 · [Flowith snapshot 1dd424d](https://github.com/flowith-ai/awesome-gpt-6.3-astra/tree/1dd424d66cb6e52defe51ad000e5717389ca0492) · FUSE baseline `f434eda`

The [implementation results](#implementation-results) below cover the second pass after the original study.

**Follow the material through the room.** A visitor should be able to explain what happened with the sound and captions off. The old guided view looked into the mixing glass while the courier tried to collect a separate sample. It then showed the reader. The missing step made the two stations feel disconnected. The most useful discovery was that the camera could also physically block the courier.

## What the repository contains

The maintainers generate case pages and machine-readable indexes from a shared project file. Their [validation rules](https://github.com/flowith-ai/awesome-gpt-6.3-astra/blob/1dd424d66cb6e52defe51ad000e5717389ca0492/scripts/lint.mjs) distinguish stable IDs, ranking, attribution, claims, links and editorial recipes. That distinction matters more here than the order of posts. The [catalogue’s own statistics](https://github.com/flowith-ai/awesome-gpt-6.3-astra/blob/1dd424d66cb6e52defe51ad000e5717389ca0492/INSIGHTS.md) show the top 1% of works received 55% of views. Views give little information about touch responsiveness or whether a rig works from behind.

I counted the records in `data/cases.jsonl` and `data/resources.jsonl` at this revision. There are 2,896 distinct posts by 1,761 handles and 46 resources. Of the cases, 557 are in 3D and 343 in games. The shortlist uses titles, descriptions, creator notes and tool tags, then checks linked source or documentation where available. This was a catalogue analysis and targeted source review. I did not view every video, run third-party projects, install their skills, or reproduce their performance claims.

| Catalogue slice | Cases | With prompt, demo, code or recipe | Code link |
| --- | ---: | ---: | ---: |
| All | 2,896 | 364 | 25 |
| Blender | 300 | 32 | 4 |
| Three.js | 191 | 35 | 1 |
| GPU | 59 | 13 | 3 |
| Native | 65 | 9 | 1 |

The groups overlap. Count each case once per tag, testing whether `shares` contains any of `prompt`, `demo`, `code` or `recipe`. Across the whole index those labels occur 224, 106, 25 and 25 times respectively. A project may link only to the tools its creator used. Conversely, case 295 contains a Three.js example without a Three.js tag. A search restricted to that tag would miss the best camera reference.

## Five linked projects worth opening

| Original post and primary material | What carries over to FUSE |
| --- | --- |
| 295 · [@DerekNee](https://x.com/DerekNee/status/2131346725185175783) · [OpenShanshui browser source](https://github.com/flowith-ai/OpenShanshui/blob/a468ff02c67ef5e705d9072b2dd2dfb31346e6f4/examples/web/index.html#L158-L185) | The source interpolates Blender orientation and lens, then reads yaw and pitch from the current camera when entering free flight. Our guide aims at the actual moving vial. Walking or looking cancels the guide. The batch keeps its own time. |
| 91 · [@OdinLovis](https://x.com/OdinLovis/status/2131825651758125216) · [Cloud Lab engine notes](https://github.com/lovisdotio/cloud-lab/blob/ca81df11147cdfc32b9a65cac83fc8c7dc6e5ba3/engine/README.md#L70-L76) | State, camera, time and quality are independent inputs. Use an offline still for the website. Keep the lab’s batch available during renderer startup. Reserve accumulation for stills so moving fingers and fluid cannot leave trails. |
| 121 · [@dotey](https://x.com/dotey/status/2131909617349480880) · [Peach Blossom Spring](https://github.com/JimLiu/taohuayuan/blob/0b37c5fa3cb97775948970a3a89b3dd708b39c0b/README.md) | The same story has distinct visual treatments. A useful test is to render one recorded batch under two lighting setups, keeping the events aligned. A four-way runtime style switch would add downloads and controls. |
| 277 · [@petergostev](https://x.com/petergostev/status/2131482853779349679) · [C++ 3D Styles](https://github.com/petergpt/cpp-3d-styles/blob/839fc738a85513fc7bd14fb36076029e3d6ac89f/README.md) | Short examples isolate decisions about lighting and materials. Compare the same few seconds of glass, moving hair and a hand against the bright bar before making a room-wide adjustment. |
| 456 · [@misakagogogo](https://x.com/misakagogogo/status/2131961229275197692) · [Live2D Studio](https://github.com/Misakago/langcore-live2d-studio/blob/eb433788158fd100ab014bb8f872af3085455424/README.md) | Separate controls make facial motion easier to inspect. Retain the 3D heads and test eye, jaw and hair motion independently. A portrait rig alone cannot cover the rear views visitors see while walking. |

## Eight more references and the limits of their evidence

- **Match space across the page boundary.** Garden House opens a plan into the same house. The [case 13 post by @adrianabelarde](https://x.com/adrianabelarde/status/2131606865507414464) has an editorial recipe. FUSE uses its own room and crop. The beaker becomes the pendant, then the lab opens on that pendant. [Case 2210 by @beingsalluu](https://x.com/beingsalluu/status/2132126915951821162) shows a product scroll concept. It gives no frame timing evidence for replacing native scrolling.
- **Let an event move the material.** The manufacturing tour in [case 1712 by @0interestrates](https://x.com/0interestrates/status/2131570192144908325) suggested following the handoff between stations. [Case 1828 by @maymunakli](https://x.com/maymunakli/status/2131852518036488561) describes powder reacting to a throw. The equivalent here is a liquid stream that tapers with flow and stops when the fill ends. The stream uses the existing instanced fittings.
- **Time a gesture around contact.** [Case 689 by @SKCATSTUDIO](https://x.com/SKCATSTUDIO/status/2131749247288832020) describes layered facial and hair movement. [Case 879 by @thegreatest_sv](https://x.com/thegreatest_sv/status/2132093428347404408) starts with hand motion. Preserve fingertip contacts and lead them with gaze. The [tool links on case 1732 by @0xKense1](https://x.com/0xKense1/status/2132115812248916282) supply no compatible tested rig. Replacing the whole cast would put grip, feet and six portrait identities at risk.
- **Keep the comparison fair.** [Case 464 by @manxlab](https://x.com/manxlab/status/2131690517624971515) compares two versions of a coffee brief. We locked the FUSE batch, aspect and clock for the camera comparisons. The results below are our measurements.

## What changed and how to verify it

1. Scroll through the final research chapter in both directions. The homepage now reuses the lab’s opening AVIF at the matching aspect ratio. Portrait drops from 155,572 to 64,790 bytes (58% smaller), desktop to 116,158 (25% smaller). The old studio art remains available as fallback. Rotate, try reduced motion and test 920 × 1000 with Data Saver. The exact breakpoint should request only one room image.
2. Open the lab directly. The live route now uses a small shell and entry script. Only the bench and archive request the old timeline and layout. Block the entry script and verify that keyboard-accessible reload and return links appear after three seconds. Test a stylesheet failure on the archive route too.
3. Run one default guided batch. The courier approaches square to the sampling tap. The camera clears the bay, focuses on the actual vial, follows the courier and opens onto Max. Look away mid-transfer, ask an operator and try reduced motion. In each case the visitor takes priority. The glass has an angle-dependent edge and the stream follows the same smooth fill curve as the liquid. The model still has separate visual and optical samples.
4. Watch the five station switches and Max’s reach in slow motion. The head starts turning before the fingers arrive. Nina, Ava and Mira have damped movement at the ends of loose hair with fixed roots. The shader uses existing meshes. This approximates inertia without strand collisions.

### Bench checks

| Local measure | Baseline | Study |
| --- | ---: | ---: |
| Minified entry CSS and JS pair on the live route | 95,871 B | 2,905 B |
| Primary control in the DOM, median | 999 ms | 798 ms |
| Correctly docked at 60 Hz during collection | 0/72 | 72/72 |
| Vial centre in the working part of the frame at 60 Hz during collection | 0/72 | 72/72 |
| Max’s head angle to the vial just before reaching | 89.9° | 53.6° |

The entry pair is the old `research-lab.css` and `research-lab.js` versus `lab-shell.css` and `lab-entry.js`. Other lab scripts and styles still load. The comparison uses the versioned production files before transport compression. The pair saves 92,966 bytes. The timing uses six cold visits per build, alternating order in local Chromium at 390 × 844, 2× density, 4 Mbps down and 95 ms latency. The six paired times in milliseconds were 1005/800, 1016/809, 990/797, 979/791, 1006/799 and 993/791. The first control can appear while WebGL is still loading. This does not measure first 3D frame, scrolling FPS or field performance.

The camera sweep used the shift, crew routes, vial and projection code with lightweight actor stand-ins. During mixing from 13.8 to 15 seconds the new path passed 19/19, 28/28, 72/72 and 144/144 steps at 16, 24, 60 and 120 Hz respectively at each of 320 × 686, 390 × 844, 844 × 390 and 1440 × 900. Projection checks do not establish visibility through other objects. Separate paired Three.js captures at matching simulation times in Chromium with SwiftShader show the scene without the controls. The independent 30 Hz crew run completed all six stages with standard and compact rigs. Estimated maximum hair-tip travel was 8.9 mm for Nina, 6.1 mm for Ava and 3.9 mm for Mira.

Run `npm run ci` and `FUSE_TEST_BUILD=1 npm run test:browser` with Chromium installed. [Camera tests](../tests/pilot-follow.test.js) cover representative screen and clock pairs. [Portrait tests](../tests/pilot-portraits.test.js) check the rig. Follow [the rendering guide](lab-rendering.md) for device checks.

## Experiments proposed during the study

1. **Test comprehension first.** Run the handoff silently for five new viewers. Ask where the vial went and what the reader measured. If fewer than four distinguish the two paths, prototype a travelling highlight along the separate optical feed during its draw. Keep it off outside that event.
2. **Compare one variable.** In the existing notebook, align the same instant of two simulated trials with one changed setting. Test whether people can identify both the changed input and the result. Keep the model assumptions visible. This simulation cannot substantiate product efficacy.
3. **Measure real devices before adding effects.** Compare reverse scroll, phone rotation, first usable control and first live frame on iOS Safari and mid-range Android. Record long frames separately from download time. A hardware GPU and a physical phone remain untested here.

All FUSE imagery and motion in this study come from the project. The index metadata is [CC0](https://github.com/flowith-ai/awesome-gpt-6.3-astra/blob/1dd424d66cb6e52defe51ad000e5717389ca0492/LICENSE). The creators retain their media. The application imports no Astra code, assets or new runtime dependencies.

## Implementation results

The second pass builds on prototype `9d38ae0`. Both the reader cue and the interactive comparison are implemented for evaluation. The proposed five-person comprehension study and physical iOS and Android checks remain open.

### Inspect a run

1. At the end of the homepage, reverse over the beaker and check that the pendant stays in register with the room. On a short landscape phone the block and product text share a row. Supported portrait phones attach the poster, halo and room opacity to one native scroll timeline. The fallback samples the same transforms in JavaScript.
2. Choose **Follow batch** in the lab. Watch Pipette carry the sealed witness vial. During the five-second Analysis step, the reader draws a second 10 mL portion between 3.00 and 3.79 seconds. The red light travels with the intake. The full cell is scanned by 4.80 seconds. The sensor, sound and enlarged instrument follow the same [machine clock](../graphics/pilot-cycle.js). Max can lift the witness vial independently of the optical scan.
3. Run the default batch and choose **Try 45 MPa**. Keep the other four settings and use **Auto-run** again. Choose **Compare batches**. At 6.0 seconds the first square still has a core, while the second has broken apart. At 15 seconds the model shows 56 mg and 49 mg respectively in clumps. The two samples use the same time, scale and deterministic pattern. The labelled readings come directly from the [screening model](../graphics/pilot-model.js).
4. Choose an earlier reference after a third batch. The reference, input differences and result deltas change together. The time stays put. Try the range control with arrows, Home and End. The comparison uses only completed runs and cannot alter an experiment. Blocking the optional [illustration](../graphics/pilot-replay.js) should leave all numerical readings and navigation available.

### Measurements against the previous release

The five pairs below compare `f434eda` with a local integration build on 15 December 2026. This run included the new notebook and loading changes, before final refinements to the instrument and audio timing. Chromium ran at 390 × 844 and 2× density, with touch emulation, motion enabled, a cold cache, software WebGL, 95 ms latency, 4 Mbps downstream and 2 Mbps upstream. The local server served uncompressed production files in alternating build order. The times are medians.

| Milestone | Previous release | Integration build |
| --- | ---: | ---: |
| First enabled primary control | 1,077 ms | 711 ms |
| Start of crew model request | 3,133 ms | 710 ms |
| First 3D room draw | 5,946 ms | 5,212 ms |
| Initial styles and scripts through first control | 199 kB | 111 kB |
| Subresource bodies through room check | 2,033 kB | 1,846 kB |

The route-specific controller downloads alongside the styles. Models start only after the 3D path has a working context. The coffee surface texture waits until compaction. The notebook illustration loads only when a completed report is opened. Lab controls and the first rendered room are separate milestones. Production CDN compression, GPU speed and phone thermals will affect the times.

Compared with `9d38ae0`, an instrumented forward and reverse sweep on the final chapter reduced inline style changes across the three tracked layers from 228 to zero. In a separate 1.3-second idle observation, the homepage render callback count fell from 22 to zero. Device frame rate requires a separate measurement.

The second draw passed 696 projection checks across four screens and four clock rates. Both ends of the intake and the vial were in the usable view. Separate rendered captures covered portrait, landscape and desktop. A 56-second rig exercise compared 255 listening frames with the prototype. Median angular error to the speaking character’s moving eye midpoint fell from 2.55° to 1.18°. The mouth target is an approximation. Direct questions and reduced motion were checked separately.
