"""Render the fictional team's English dialogue at build-authoring time.

Requires kokoro-onnx 0.6.1, numpy, ffmpeg, pocketsphinx 5.0.4 and the Kokoro 1.0 English model and
voice pack. Run from the repo root with the model directory as argument 1.
No text-to-speech service or model is needed to build or visit the website.
"""
import json
from pathlib import Path
import re
import subprocess
import sys

import numpy as np
import onnxruntime as rt
from kokoro_onnx import Kokoro

# Mix two styles for each original character. Third field is their pace.
CAST = {
    'theo': ('bm_george', 'bm_fable', 1.01),
    'mira': ('bf_emma', 'bf_isabella', 1.025),
    'ava': ('af_heart', 'af_bella', 1.01),
    'max': ('bm_fable', 'bm_lewis', 1.025),
    'nina': ('bf_alice', 'bf_lily', 1.03),
    'jules': ('am_michael', 'am_echo', 1.04),
    'pipette': ('af_sky', 'af_alloy', 1.11),
}
RATE = 24000
OUTPUT = Path('assets/lab/voices')
MODEL = Path(sys.argv[1])
settings = rt.SessionOptions()
settings.intra_op_num_threads = 2
settings.inter_op_num_threads = 1
settings.enable_mem_pattern = False
settings.add_session_config_entry("session.disable_prepacking", "1")
session = rt.InferenceSession(str(MODEL/'kokoro-v1.0.onnx'), sess_options=settings,
                              providers=['CPUExecutionProvider'])
engine = Kokoro.from_session(session, str(MODEL/'voices-v1.0.bin'))


def render(person, line):
    a, b, speed = CAST[person]
    style = 0.71 * engine.get_voice_style(a) + 0.29 * engine.get_voice_style(b)
    text = re.sub(r'B-40([1-6])', r'bee four oh \1', line)
    text = text.replace('580', 'five eighty').replace('760', 'seven sixty')
    text = text.replace('kPa', 'kilopascals').replace('rpm', 'R P M')
    text = text.replace('’', "'").replace('Pipette', 'Pipet')
    text = re.sub(r'(\d)\.(\d)',r'\1 point \2',text)
    wave, rate = engine.create(text, voice=style, speed=speed, lang='en-gb' if a[0]=='b' else 'en-us')
    assert rate == RATE
    # Allow room for a breath and a reaction between each pair of lines.
    filters = ['highpass=f=82', 'lowpass=f=10000']
    if person == 'pipette':
        filters += ['asetrate=25920','aresample=24000','aecho=0.9:0.9:22:0.24']
    if len(wave)/rate > 3.91:
        filters.append(f'atempo={len(wave)/rate/3.91}')
    filters += ['acompressor=threshold=0.105:ratio=3.2:attack=4:release=95']
    filtered = subprocess.check_output([
        'ffmpeg','-loglevel','error','-f','f32le','-ar',str(rate),'-ac','1','-i','pipe:',
        '-af',','.join(filters),'-f','f32le','pipe:'
    ],input=wave.astype('<f4').tobytes())
    samples = np.frombuffer(filtered,dtype='<f4')
    assert 0.5 < len(samples)/RATE <= 4.03
    rms = np.sqrt(np.mean(samples**2))
    result = samples * min(.118/rms, .96 / np.max(np.abs(samples)))
    print(person, round(len(wave)/rate,2), round(len(samples)/rate,2), line,flush=True)
    return result


def record(tick, pair):
    samples = np.zeros(round(RATE * 8.5),dtype='<f4')
    for idx,line in enumerate(pair):
        sound = render(line['speakerId'],line['text'])
        first = round(RATE * (.15 + 4.25 * idx))
        samples[first:first + len(sound)] = sound
    # Follow vowel energy at 25 Hz. The animator interpolates between samples.
    padded = np.pad(samples,(0,480))
    rms = np.sqrt(np.mean(padded.reshape(-1,960)**2,axis=1))
    energy = np.convolve(np.clip((rms-.008)*5.7,0,1),[.15,.7,.15],mode='same')
    jaw = ''.join(format(round(float(v)*15),'x') for v in energy)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(RATE),'-ac','1',
                    '-i','pipe:','-c:a','libmp3lame','-b:a','64k',str(OUTPUT/f'{tick}.mp3')],
                   input=samples.tobytes(),check=True)
    from voice_alignment import dialogue
    text = '|'.join(line['text'] for line in pair)
    return dict(text=text, jaw=jaw, phones=dialogue(OUTPUT/f'{tick}.mp3', text))


if __name__ == '__main__':
    OUTPUT.mkdir(parents=True, exist_ok=True)
    # Use the exact speaker order and text the visitor API will send.
    dialogue = subprocess.check_output(['node', '-e', """
        const { simulateVisitorStep } = require('./api/_lib/research-lab-state');
        let step;
        const lines = [];
        do {
            step = simulateVisitorStep(step);
            lines.push(step.conversations[0].lines);
        } while (!step.complete);
        process.stdout.write(JSON.stringify(lines));
    """])
    lines = json.loads(dialogue)
    index = {i:record(i,pair) for i,pair in enumerate(lines)}
    Path('api/_lib/visitor-voice.json').write_text(json.dumps(index,ensure_ascii=False,indent=2)+'\n')
