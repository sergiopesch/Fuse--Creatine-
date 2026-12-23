import { stresses } from './lab-prosody.js';

// Each hex sample describes a 40 ms window of a recorded reply. Playback
// and scrubbing use the same time origin, including at low frame rates.
function sample(track, frame, neutral) {
    const i = Math.floor(frame);
    const a = parseInt(track[i] ?? neutral, 16);
    const b = parseInt(track[i + 1] ?? neutral, 16);
    const t = frame - i;
    return a + (b - a) * t;
}

export function speechAt(line, seconds, state) {
    state.articulation = articulate(line, seconds);
    // The rest of the body follows the stressed syllables of the same line.
    state.beats = line.phones ? stresses(line) : undefined;
    state.seconds = seconds;
    const centre = seconds * 25 - 0.5;
    state.vocal = sample(line.jaw, centre, '0') / 15;
    // The lips anticipate the vowel slightly before the jaw reaches
    // full excursion. Ease back to neutral at the end of the recording.
    const track = line.lips;
    state.lips =
        track && seconds >= 0 && seconds * 25 < track.length
            ? (sample(track, centre + 0.32, '7') - 7) / 7
            : undefined;
}

// The lead time for a rounded vowel is longer than the release of a
// stop. Evaluate adjacent gestures at the audio clock so seeking and
// silent playback produce the same contacts as live sound.
const timelines = new WeakMap();
function articulate(line, seconds) {
    if (!line.phones || seconds < 0 || seconds >= line.duration) return;
    let events = timelines.get(line);
    if (!events) {
        let time = 0;
        events = Array.from(line.phones.matchAll(/([a-z])(\d+)/g), ([, shape, length]) => {
            const start = time;
            time += Number(length) * 0.01;
            return { shape, start, end: time };
        });
        timelines.set(line, events);
    }
    const mix = {};
    for (const { shape, start, end } of events) {
        if (start > seconds + 0.12) break;
        if (end < seconds - 0.11 || shape === 'x' || shape === 'k') continue;
        // Close before the plosive burst. The following vowel can
        // already shape the cheeks while the lips are in contact.
        const stop = shape === 'b';
        const inTime = shape === 'u' ? 0.115 : stop ? 0.055 : 0.082;
        const outTime = stop ? 0.038 : 0.096;
        const t = Math.max(
            0,
            Math.min(
                1,
                1 + (seconds - start) / inTime,
                1 + (end - seconds - (stop ? 0.018 : 0)) / outTime
            )
        );
        // The tongue and lips never quite arrive in a short, unstressed sound.
        const reached = stop ? 1 : Math.min(1, 0.46 + 5.4 * (end - start));
        mix[shape] = Math.max(mix[shape] ?? 0, reached * t * t * (3 - 2 * t));
    }
    return mix;
}
