"""Cut the portraits out of their backgrounds for the photographic layer.

    python graphics/blender/matte_portraits.py selfie_multiclass_256x256.tflite

Needs mediapipe, pymatting and opencv. The model is Google's public selfie
segmenter. Run it on the full 1648 px portraits: it writes the alpha of all six
to assets/lab/portraits/mattes.webp and, in the portraits themselves, replaces
the background around loose hair with the colour of the hair.
"""

import sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision
from PIL import Image
from pymatting import estimate_alpha_cf, estimate_foreground_ml

ROOT = Path(__file__).resolve().parents[2]
# Order of the 3 x 2 sheet. Keep it in step with lab-likeness.js.
NAMES = ['mira', 'theo', 'ava', 'max', 'nina', 'jules']
SIZE = 1648
WORK = 824
# The iris of each eye colour lives in the top right corner of the picture.
IRIS = np.s_[16:272, 1376:1632]


def portrait(name):
    return np.array(Image.open(ROOT / f'assets/lab/portraits/{name}.webp').convert('RGB'))


def without_iris(name, picture):
    plate = Image.open(ROOT / f'graphics/blender/portraits/{name}.webp').convert('RGB')
    plate = np.array(plate.resize((SIZE, SIZE), Image.BICUBIC))
    mask = np.zeros((SIZE, SIZE), np.float32)
    mask[IRIS] = 1
    mask = cv2.dilate(mask, np.ones((17, 17)))
    mask = cv2.GaussianBlur(mask, (0, 0), 5)[..., None]
    return (picture * (1 - mask) + plate * mask).clip(0, 255).astype(np.uint8)


def cut(segmenter, picture):
    small = cv2.resize(picture, (WORK, WORK), interpolation=cv2.INTER_AREA)
    result = segmenter.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=small))
    background, hair = (np.squeeze(m.numpy_view()) for m in result.confidence_masks[:2])
    figure = 1 - background
    ellipse = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61))
    near = lambda mask, size: cv2.dilate(mask.astype(np.uint8), np.ones((size, size)))
    inside = lambda mask, size: cv2.erode(mask.astype(np.uint8), np.ones((size, size)))
    # Leave a wide unknown band around hair and a narrow one around cloth.
    loose = near(hair > 0.3, 61) == 1
    outer = np.where(loose, cv2.dilate((figure > 0.3).astype(np.uint8), ellipse),
                     near(figure > 0.3, 9))
    inner = np.where(loose, inside(figure > 0.95, 25), inside(figure > 0.9, 9))
    trimap = np.full((WORK, WORK), 0.5)
    trimap[outer == 0] = 0
    trimap[inner == 1] = 1
    colour = small / 255.0
    alpha = estimate_alpha_cf(colour, trimap)
    return alpha.astype(np.float32), estimate_foreground_ml(colour, alpha).astype(np.float32)


def smear(colour, weight):
    """Carry the colour of the figure outwards over the background."""
    half = lambda image: cv2.resize(image, (412, 412), interpolation=cv2.INTER_AREA)
    full = lambda image: cv2.resize(image, (SIZE, SIZE))
    total = np.zeros_like(colour)
    done = np.zeros((SIZE, SIZE, 1), np.float32)
    for sigma in (1.5, 5, 17.5):
        near = full(cv2.GaussianBlur(half(colour * weight[..., None]), (0, 0), sigma))
        share = full(cv2.GaussianBlur(half(weight), (0, 0), sigma))[..., None]
        add = np.clip(share * 20, 0, 1) * (1 - done)
        total += add * near / np.maximum(share, 1e-4)
        done += add
    return total / np.maximum(done, 1e-3)


def bake(name, segmenter):
    picture = portrait(name)
    clean = without_iris(name, picture)
    alpha, figure = cut(segmenter, clean)
    large = lambda image: cv2.resize(image, (SIZE, SIZE), interpolation=cv2.INTER_CUBIC)
    a = large(alpha).clip(0, 1)
    colour = large(figure * 255)
    solid = np.clip((a - 0.9) / 0.09, 0, 1)[..., None]
    shown = np.clip((a - 0.02) / 0.2, 0, 1)[..., None]
    out = clean * solid + colour * (1 - solid)
    out = out * shown + smear(colour, (a > 0.35).astype(np.float32)) * (1 - shown)
    out[IRIS] = picture[IRIS]
    Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(
        ROOT / f'assets/lab/portraits/{name}.webp', quality=82, method=6)
    return sheet_cell(alpha)


def sheet_cell(alpha):
    # Drop the faint haze that the matting leaves in the background.
    tidy = np.clip((alpha - 0.12) / 0.84, 0, 1)
    return cv2.resize(tidy, (512, 512), interpolation=cv2.INTER_AREA) * 255


def save_sheet(cells):
    sheet = np.vstack([np.hstack(cells[:3]), np.hstack(cells[3:])])
    Image.fromarray(sheet.clip(0, 255).astype(np.uint8)).save(
        ROOT / 'assets/lab/portraits/mattes.webp', quality=92, method=6)


if __name__ == '__main__':
    options = vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=sys.argv[1]), output_confidence_masks=True)
    with vision.ImageSegmenter.create_from_options(options) as segmenter:
        save_sheet([bake(name, segmenter) for name in NAMES])
