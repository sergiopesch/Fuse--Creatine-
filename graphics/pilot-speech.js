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
