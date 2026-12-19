"""Generate the FUSE pilot's short, event-driven radio calls and captions.

Run from the project root with the same offline environment as lab-voices.py:
python3 scripts/pilot-voices.py /path/to/kokoro-model-directory
To derive only the lip tracks from the existing recordings with numpy, pocketsphinx==5.0.4 and ffmpeg:
python3 scripts/pilot-voices.py --lips-only
No voice model or synthesiser is shipped to visitors.
"""

from pathlib import Path
import re
import runpy
import subprocess
import sys

import numpy as np


# One call per event. Keep handoffs short so the user can move straight on.
CALLS = {
    'grain': ('jules', 'Scale’s at zero. Weighing the creatine.'),
    'grainDone': ('jules', 'Three grams. Nina, all yours.'),
    'blend': ('nina', 'Thanks, Jules. Tumbler’s running.'),
    'blendDone': ('nina', 'Last turn. Theo, the blend’s ready.'),
    'press': ('theo', 'Watch the powder bed drop.'),
    'pressDone': ('theo', 'One square. Ava, how’s the coffee?'),
    'heat': ('ava', 'Coming up. I’ve got the probe in.'),
    'heatDone': ('ava', 'At temperature. Over to you, Mira.'),
    'stir': ('mira', 'Timing from first contact.'),
    'stirDone': ('mira', 'Fifteen seconds. Max, take a look.'),
    'assay': ('max', 'Checking what’s left in the cup.'),
    'pass': ('max', 'Both in range. Let’s test this one on a real bench.'),
    'miss': ('max', 'It broke up in time. Too much residue, though.'),
    'slow': ('max', 'Residue’s in range. The square took too long.'),
    'both': ('max', 'Missed both targets. Let’s change one thing at a time.'),
    'askJules': ('jules', 'See that fine dust? Those grains can stick together.'),
    'askNina': ('nina', 'If I stop too soon, there can be dry pockets in the blend.'),
    'askTheo': ('theo', 'A tight press makes it harder for coffee to reach the centre.'),
    'askAva': ('ava', 'I check the coffee in the cup. It cools as I pour.'),
    'askMira': ('mira', 'Stirring brings fresh coffee up against the square.'),
    'askMax': ('max', 'The square can break apart and still leave clumps. I check both.'),
    'askJulesFine': ('jules', 'This cut is very fine. Watch for clumps in the cup.'),
    'askJulesCoarse': ('jules', 'These larger grains have less surface for the coffee to reach.'),
    'askNinaShort': ('nina', 'That’s a short blend. I’d give the drum a little longer.'),
    'askNinaLong': ('nina', 'That’s a long blend. Let’s see if it earns the extra time.'),
    'askTheoLoose': ('theo', 'Too loose, and the square can shed little clumps.'),
    'askTheoNext': ('theo', 'Let’s ease the pressure and see if the centre wets sooner.'),
    'askAvaCool': ('ava', 'This cup is cooler. Let’s check how much stays behind.'),
    'askAvaHot': ('ava', 'A hotter cup could help. We’d still have to check the flavour.'),
    'askMiraStill': ('mira', 'No stirring this time. Watch the edges of the square.'),
    'askMiraFast': ('mira', 'A strong swirl. Try less stirring on the next batch.'),
    'splitEarly': ('mira', 'It broke up in time. Max, check for clumps.'),
    'splitLate': ('mira', 'There it goes. We’re past the time limit.'),
    'sampleReady': ('pipette', 'Sample collected. On my way to analysis.'),
    'retry': ('jules', 'Fresh sample. Let’s compare it with the last one.'),
}


def vowel(frame):
    """Estimate lip shape from vowel resonances in one 40 ms window."""
    # Pre-emphasise and taper before fitting a 12-pole vocal tract envelope.
    # The positive-angle poles locate resonances without tracking harmonics.
    signal = np.diff(frame) + .04 * frame[:-1]
    signal *= np.hanning(len(signal))
    order = 12
    start = len(signal) - 1
    corr = np.correlate(signal, signal, 'full')[start:start + order + 1]
    if corr[0] < 1e-8:
        return 0
    corr[0] *= 1.0001  # regularise low-energy frames
    i = np.arange(order)
    coefficients = np.linalg.solve(corr[abs(i[:, None] - i)], -corr[1:])
    poles = np.roots(np.r_[1., coefficients])
    # Compare both sample rates in the same normalised frequency range.
    hz = np.angle(poles) * 10000 / (2 * np.pi)
    bandwidth = -np.log(abs(poles)) * 10000 / np.pi
    peaks = np.sort(hz[(hz > 170) & (bandwidth < 500)])
    if len(peaks) < 2 or peaks[0] > 950 or peaks[1] > 2700:
        return 0  # no reliable vowel pair
    # EE usually has high F2. Rounded vowels have low F2. Open vowels
    # (high F1) use mainly the separate jaw channel.
    f1, f2 = peaks[:2]
    return np.clip((1680 - f2) / 530, -1, 1) * np.clip((940 - f1) / 520, 0, 1)


def lips(dest, speaker, jaw):
    # Fit the analysis bandwidth to this cast's different vocal tract lengths.
    rate = 11000 if speaker in ('ava', 'mira', 'nina') else 10000
    decoded = subprocess.check_output([
        'ffmpeg', '-loglevel', 'error', '-i', str(dest), '-ac', '1', '-ar', str(rate),
        '-f', 'f32le', 'pipe:'
    ])
    samples = np.frombuffer(decoded, dtype='<f4')
    block = rate // 25
    frames = np.pad(samples, (0, -len(samples) % block)).reshape(-1, block)
    if len(frames) != len(jaw):
        raise ValueError(f'Jaw track does not match recording: {dest}')
    # A little anticipation lets the lips start preparing the next vowel.
    values = np.convolve([vowel(frame) for frame in frames], [.28, .54, .18], mode='same')
    activity = np.array([min(1, int(v, 16) / 6) for v in jaw])
    return ''.join(format(round(7 + 7 * v), 'x') for v in values * activity)


def render(studio, speaker, text, dest):
    rate = studio['RATE']
    # Preserve the first-syllable stress in creatine for the phonemizer.
    spoken = text.replace('creatine', 'creeotine')
    samples = studio['render'](speaker, spoken).astype('<f4')
    subprocess.run([
        'ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(rate),
        '-ac', '1', '-i', 'pipe:', '-c:a', 'libmp3lame', '-b:a', '56k', str(dest)
    ], input=samples.tobytes(), check=True)

    # MP3 gapless playback trims encoder padding. Sample energy before
    # encoding in the same 40 ms windows used by the other lab cast.
    block = rate // 25
    frames = np.pad(samples, (0, -len(samples) % block)).reshape(-1, block)
    rms = np.sqrt(np.mean(frames**2, axis=1))
    energy = np.convolve(np.clip((rms - .008) * 5.7, 0, 1), [.15, .7, .15], mode='same')
    jaw = ''.join(format(round(float(v) * 15), 'x') for v in energy)
    return round(len(samples) / rate, 3), jaw


def main():
    from voice_alignment import phones
    output = Path('assets/lab/pilot-voices')
    target = Path('graphics/pilot-lines.js')
    if sys.argv[1:] == ['--lips-only']:
        # Reuse the original pre-encoding jaw envelopes and exact durations.
        previous = {key: (duration, jaw) for key, duration, jaw in re.findall(
            r"    (\w+): \{[^}]*duration: ([\d.]+),\s+jaw: '([0-9a-f]+)'",
            target.read_text(encoding='utf-8')
        )}
        studio = None
    else:
        studio = runpy.run_path(str(Path(__file__).with_name('lab-voices.py')))
        output.mkdir(parents=True, exist_ok=True)

    entries = ['// Generated by scripts/pilot-voices.py from the offline FUSE cast.',
               'export const lines = {']
    for key, (speaker, text) in CALLS.items():
        dest = output / (key + '.mp3')
        duration, jaw = previous[key] if studio is None else render(studio, speaker, text, dest)
        entries.extend([
            f'    {key}: {{',
            f"        speaker: '{speaker}',",
            f'        text: {text!r},',
            f"        file: '/{dest.as_posix()}',",
            f'        duration: {duration},',
            f"        jaw: '{jaw}',",
        ])
        if speaker != 'pipette':
            entries.append(f"        lips: '{lips(dest, speaker, jaw)}',")
            entries.append(f"        phones: '{phones(dest, text)}',")
        entries.append('    },')
    target.write_text('\n'.join(entries + ['};', '']), encoding='utf-8')


if __name__ == '__main__':
    main()
