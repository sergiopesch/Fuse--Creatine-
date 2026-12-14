# Directing the FUSE lab

**Can a visitor follow the experiment with the sound off?** In the light-press trial, the square breaks up sooner but leaves more flecks. Hold on the swirl long enough to see them. Follow the researcher's glance to the reading, then let their colleague question the trade-off. The [script](../api/_lib/visitor-research-script.js) gives each shot a reason to exist.

The six researchers and Pipette are fictional. Keep the simulation label visible with every result. The readings illustrate a design question and provide no evidence of product performance.

## One clock for the room

Each 8.5-second exchange has two lines. Use the same stage and elapsed time for the researchers, instruments, captions, camera and sound. A visitor who changes view halfway through a reply should arrive at the same moment in the same batch.

The cloud network blocked Rockstar, Take-Two and GDC Vault during this review. We could not verify GTA VI's production pipeline. [Cfx.re's community documentation](https://github.com/citizenfx/natives) describes controls available in GTA V. The following are FUSE directing choices drawn from those references.

- **Frame the action.** GTA V exposes a [shared scene phase](https://github.com/citizenfx/natives/blob/master/NETWORK/NetworkCreateSynchronisedScene.md) and [synchronised camera tracks](https://github.com/citizenfx/natives/blob/master/CAM/PlaySynchronizedCamAnim.md). Settle the Director camera on the cup just before the square touches coffee. Keep the contact point clear of captions in portrait and landscape.
- **Make contact believable.** [Limb targets](https://github.com/citizenfx/natives/blob/master/PED/SetIkTarget.md) can follow an object with a timed blend. Starke and colleagues' [Neural State Machine](https://github.com/sebastianstarke/AI4Animation) learns interactions from motion and scene geometry. FUSE uses a simpler [two-link arm calculation](../graphics/lab-performance.js). Aim the fingertip at the switch, follow its travel, then release before withdrawing.
- **Direct the listener.** GTA V separates [timed gaze](https://github.com/citizenfx/natives/blob/master/TASK/TaskLookAtEntity.md) from [facial moods](https://github.com/citizenfx/natives/blob/master/PED/SetFacialClipsetOverride.md). Give the listener time to inspect the cup before meeting the speaker's eyes. Let a brow change carry the reaction.

[Frogames Formación’s independent GTA VI study](https://github.com/joanby/gta-vi-por-dentro) separates the cost of pedestrian skeletons and sightlines from the cost of drawing the world. Its teaching examples use synthetic scenes. For FUSE, keep separate morph weights for each performer, share draws for rigid surfaces when the browser supports multi-draw and reduce moving resolution on struggling devices. Check visual quality again while paused.

## Faces, light and voice

[ICT FaceKit](https://github.com/ICT-VGL/ICT-FaceKit) separates identity from expression. [Epic's DNA calibration tools](https://github.com/EpicGames/MetaHuman-DNA-Calibration) expose neutral joint positions and individual expression shapes. Start each FUSE character with a distinctive resting face. Check the jaw, blink and smile separately, then together. The [Three.js face example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_morphtargets_face.html) shows how to inspect individual shape weights. [VRM's expression rules](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/expressions.md#procedural-override) explain why a blink should soften a sideways glance.

[Unity's digital human team](https://github.com/Unity-Technologies/com.unity.demoteam.digital-human) describes how brows and lashes follow moving skin and how the lids shade the eyes. Check those edges in close-up. Keep warm window light on faces and reserve the strongest vermilion for the FUSE sign and working controls.

An [independent analysis of Red Dead Redemption 2](https://github.com/imgeself/imgeself.github.io/blob/master/posts/2020-06-19-graphics-study-rdr2/index.html) found that many fixed lights reuse stored shadows. The [FUSE room](../graphics/lab-room.js) keeps the sun direction fixed, caches the furniture shadows and moves soft contact shadows with the team. Check that feet stay grounded on turns.

The [voice script](../scripts/lab-voices.py) blends two [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) styles per character and renders dialogue offline. Sound is opt-in. The jaw follows speech energy sampled 25 times a second. This captures rhythm and pauses. Matching individual phonemes would require additional mouth shapes and timing data.

## Rebuild the dialogue

Only voice authors need the synthesis tools. Use Node 24, Python 3.12, FFmpeg with libmp3lame, and a virtual environment with `kokoro-onnx==0.6.1`. Download `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [model files release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) into a directory outside the repository. See the [Kokoro-82M model card](https://huggingface.co/hexgrad/Kokoro-82M) for its licence and origins.

From the repository root run `python scripts/lab-voices.py /path/to/model-directory`. The script reads all 43 exchanges from the visitor projection, synthesises each line separately and joins each pair into a single 8.5-second file. Commit the updated MP3s and `api/_lib/visitor-voice.json` together. A missing recording leaves captions available. Production runs no speech model. The 43 files total 2,957,540 bytes. Two adjacent exchanges cost 137,560 bytes before request overhead.

## Review before release

1. Replay a batch from the Director camera and on foot. Watch for drifting fingers, floating cups and a timer that starts before contact.
2. Mute, pause and resume during a reply. Check the active speaker, captions, jaw and notebook against the same batch.
3. Repeat on a phone with reduced motion, then on the 2D map. Check that the question, changed variable and simulated result remain clear.
