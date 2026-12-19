"""Turn finished recordings into timed speech gestures with PocketSphinx 5.0.4.

Run python3 scripts/voice_alignment.py to realign existing archive conversations.
The pilot generator imports phones() for the shorter station calls.
"""
import json
from pathlib import Path
import re
import subprocess


def samples(dest):
    return subprocess.check_output([
        'ffmpeg', '-loglevel', 'error', '-i', str(dest), '-ac', '1',
        '-ar', '16000', '-f', 's16le', 'pipe:'
    ])


def spoken(text):
    # Match the readings in lab-voices.py, including units and batch labels.
    numerals = 'zero one two three four five six seven eight nine'.split()
    small = numerals + 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
    tens = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split()

    def words(match):
        n = int(match[0])
        if n < 20:
            return small[n]
        return tens[n // 10] + (' ' + numerals[n % 10] if n % 10 else '')

    text = re.sub(r'B-40([1-6])', r'bee four oh \1', text)
    text = text.replace('580', 'five eighty').replace('760', 'seven sixty').replace('400', 'four hundred')
    text = text.replace('kPa', 'kilopascals').replace('rpm', 'R P M')
    text = re.sub(r'(\d)\.(\d)', r'\1 point \2', text)
    text = re.sub(r'\d+', words, text)
    return re.sub("[^a-z' ]", "", text.lower().replace('’', "'").replace("flavour", "flavor").replace("-", " "))


def align_take(pcm, text, lead):
    """Forced alignment on the final MP3, in 10 ms frames. Store only
    the visible gestures and durations. No decoder runs in the browser."""
    from pocketsphinx import Decoder
    decoder = Decoder(samprate=16000, loglevel='ERROR')
    for word, pronunciation in {
        'mira': 'M IH R AH', 'nina': 'N IY N AH', 'wets': 'W EH T S',
        'creatine': 'K R IY AH T IY N', 'centred': 'S EH N T ER D',
        'stirrer': 'S T ER ER', 'kilopascals': 'K IH L OW P AE S K AH L Z',
    }.items():
        if not decoder.lookup_word(word):
            decoder.add_word(word, pronunciation, True)
    script = spoken(text)
    for word in script.split():
        if decoder.lookup_word(word):
            continue
        root = decoder.lookup_word(word[:-2]) if word.endswith("'s") else None
        if not root:
            raise ValueError(f'Missing pronunciation for {word!r}')
        decoder.add_word(word, root + ' Z', True)
    pcm = bytes(32 * lead) + pcm

    def align():
        decoder.start_utt()
        decoder.process_raw(pcm, False, True)
        decoder.end_utt()

    decoder.set_align_text(script)
    align()
    decoder.set_alignment()
    align()
    sounds = [(phone.name, phone.duration) for word in decoder.get_alignment() for phone in word]
    name, length = sounds[0]
    sounds[0] = (name, length - round(lead / 10))

    # Adjacent sounds with the same mouth position share one hold.
    shapes = {
        'b': 'M B P', 'f': 'F V', 't': 'T D L N', 'h': 'TH DH',
        's': 'S Z', 'j': 'SH ZH JH CH', 'u': 'W UW UH OW', 'r': 'R ER',
        'a': 'AH AA AE AY AW AO OY', 'e': 'IY IH EH EY Y',
        'x': 'SIL <sil> +NSN+ +SPN+',
    }
    mapping = {phone: shape for shape, group in shapes.items() for phone in group.split()}
    track = []
    for phone, duration in sounds:
        shape = mapping.get(phone, 'k')
        if track and track[-1][0] == shape:
            track[-1][1] += duration
        else:
            track.append([shape, duration])
    return track


def encode(track):
    return ''.join(shape + str(length) for shape, length in track if length > 0)


def phones(dest, text):
    # Offset the analysis window for three short stops that fall across
    # frame boundaries. Compensate in the first duration of the track.
    lead = {'askTheo': 7, 'askMax': 11, 'askMiraFast': 3}.get(dest.stem, 0)
    return encode(align_take(samples(dest), text, lead))


def dialogue(dest, text):
    # Each participant owns 425 frames. Fit the two voices separately
    # and extend the silent tail up to the exact handoff.
    pcm = samples(dest)
    frames = 425
    span = 320 * frames
    if len(pcm) != 2 * span or text.count('|') != 1:
        raise ValueError(f'{dest} must have two 4.25-second readings')
    tracks = []
    for i, line in enumerate(text.split('|')):
        take = pcm[i*span:(i+1)*span]
        track = align_take(take, line, 0)
        residual = frames - sum(length for _, length in track)
        if track[-1][0] == 'x':
            track[-1][1] += residual
        elif residual > 0:
            track.append(['x', residual])
        if sum(length for _, length in track) != frames or track[-1][1] < 0:
            raise ValueError(f'Unexpected alignment length for {dest}, half {i+1}')
        tracks.extend(track)
    return encode(tracks)


if __name__ == '__main__':
    index = Path('api/_lib/visitor-voice.json')
    lines = json.loads(index.read_text(encoding='utf-8'))
    for key, line in lines.items():
        print(key, flush=True)
        line['phones'] = dialogue(Path('assets/lab/voices') / (key+'.mp3'), line['text'])
    index.write_text(json.dumps(lines, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
