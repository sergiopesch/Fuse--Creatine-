"""Turn the guides from scripts/turnaround-guides.cjs into photographs of the same person.

    python graphics/blender/turnaround/paint.py FLUX.2-klein-4B guides views [names]

Uses the open FLUX.2 [klein] 4B model of Black Forest Labs (Apache 2.0) with
diffusers. The guide sets the pose and the framing, and the reference portrait
the person. The portraits show fictional people made by an image model. Never
run this on a photograph of a real person. Everything runs on this machine: a
picture takes about 80 seconds on four CPU cores. Follow with cut.py.
"""

import sys
from pathlib import Path

import torch
from diffusers import Flux2KleinPipeline
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
PEOPLE = {'mira':('woman','black hair gathered up into a loose low bun at the back of the head, a few loose wavy strands by the ears, gold hoop earrings, black collar with red piping under the coat'),
'theo':('man','short tousled dark sandy blond hair, golden brown rather than yellow, with a natural crown and a tapered neckline, full ginger beard'),
'ava':('woman','black tightly curled hair pinned up high on the crown of the head, neck bare, a few loose curls by the ears, gold stud earrings'),
'max':('man','medium-short straight black hair, layered, with a natural tapered neckline, thin round gold wire glasses, clean shaven'),
'nina':('woman','wavy copper red bob, parted on one side and covering the ears, that ends just above the collar, thin blue rectangular glasses'),
'jules':('man','thick dark brown wavy curly hair of medium length covering the nape, short dark stubble beard and moustache')}
VIEWS = {0:'seen straight from the front',
    45:'seen from the front left, turned 45 degrees, face pointing to the left of the picture',
    90:'in exact profile, facing the left edge of the picture',
    135:'seen from behind and to the side, turned 135 degrees away, only the ear and the edge of the cheek visible at the left',
    180:'seen from directly behind, back of the head, face not visible',
    225:'seen from behind and to the side, turned 135 degrees away, only the ear and the edge of the cheek visible at the right',
    270:'in exact profile, facing the right edge of the picture',
    315:'seen from the front right, turned 45 degrees, face pointing to the right of the picture'}


def prompt(name, yaw):
    who, hair = PEOPLE[name]
    return (
        f'Turn the 3D render in image 1 into a real photograph of the {who} in image 2, {VIEWS[yaw]}. '
        f'Keep the exact head position, head size, viewing angle and shoulders of image 1. '
        f'The {who} has {hair}. Replace the artificial hair with real natural hair, real skin with pores, '
        f'a real ear and a real white cotton lab coat. No text or logo on the coat. Neutral expression, mouth closed. '
        f'Plain dark grey background, soft warm studio light, sharp photorealistic photograph.')


if __name__ == '__main__':
    model, guides, views = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    views.mkdir(parents=True, exist_ok=True)
    pipe = Flux2KleinPipeline.from_pretrained(model, torch_dtype=torch.bfloat16)
    for name in sys.argv[4:] or PEOPLE:
        portrait = Image.open(ROOT / f'graphics/blender/portraits/{name}.webp').convert('RGB')
        portrait = portrait.resize((400, 400), Image.LANCZOS)
        for yaw in VIEWS:
            guide = Image.open(guides / f'{name}_{yaw}.png').convert('RGB')
            picture = pipe(
                image=[guide, portrait], prompt=prompt(name, yaw), height=512, width=512,
                guidance_scale=1.0, num_inference_steps=4,
                generator=torch.Generator().manual_seed(3)).images[0]
            picture.save(views / f'{name}_{yaw}.png')
            print(name, yaw, flush=True)
