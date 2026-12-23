"""Cut the painted views out and pack one sheet of eight per person.

    python graphics/blender/turnaround/cut.py models views guides [names]

`models` holds selfie_multiclass_256x256.tflite and face_landmarker.task, both
published by Google for MediaPipe. `views` holds the pictures from paint.py,
named mira_90.png and so on, and `guides` those from scripts/turnaround-guides.cjs. The features of
each face are moved onto the features of its guide, because the live eyes and
lips are drawn over them. Skin,
hair and cloth are brought to the colours of the reference portrait, so nobody
changes complexion while turning. Same tools as ../matte_portraits.py.
"""

import sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision
from PIL import Image
from pymatting import estimate_alpha_cf, estimate_foreground_ml

ROOT = Path(__file__).resolve().parents[3]
NAMES = ['mira', 'theo', 'ava', 'max', 'nina', 'jules']
WORK, CELL = 512, 448
HAIR, NECK, FACE, CLOTH = 1, 2, 3, 4


def load(path):
    return np.array(Image.open(path).convert('RGB').resize((WORK, WORK), Image.LANCZOS))


def segment(segmenter, picture):
    result = segmenter.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=picture))
    masks = np.stack([np.squeeze(m.numpy_view()) for m in result.confidence_masks])
    # Spectacles and earrings count as the figure but have no colour to match.
    return masks


def lab(picture):
    return cv2.cvtColor(picture.astype(np.float32) / 255, cv2.COLOR_RGB2LAB)


def tone(colour, mask):
    solid = cv2.erode((mask > 0.85).astype(np.uint8), np.ones((5, 5))) == 1
    if solid.sum() < 400:
        return None
    return np.median(colour[solid], axis=0)


def backdrop(picture, masks):
    """A smooth estimate of the plain studio wall behind the figure."""
    wall = cv2.erode((masks[0] > 0.97).astype(np.uint8), np.ones((25, 25))) == 1
    y, x = np.mgrid[0:WORK, 0:WORK] / WORK - 0.5
    terms = np.stack([np.ones_like(x), x, y, x * x, y * y, x * y], -1)
    fit, *_ = np.linalg.lstsq(terms[wall], picture[wall].astype(np.float64), rcond=None)
    return terms @ fit


def cut(picture, masks):
    """Alpha and unmixed colour. The wall is plain, so anything unlike it counts."""
    apart = np.abs(picture - backdrop(picture, masks)).max(-1)
    figure = 1 - masks[0]
    ellipse = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
    near = lambda mask, n: cv2.dilate(mask.astype(np.uint8), ellipse(n)) == 1
    inside = lambda mask, n: cv2.erode(mask.astype(np.uint8), ellipse(n)) == 1
    loose = near(masks[HAIR] > 0.3, 41)
    trimap = np.full((WORK, WORK), 0.5)
    trimap[~np.where(loose, near(figure > 0.3, 41), near(figure > 0.3, 9))] = 0
    trimap[(apart < 5) & ~inside(figure > 0.6, 9)] = 0
    trimap[np.where(loose, inside(figure > 0.95, 17), inside(figure > 0.9, 7))] = 1
    colour = picture / 255.0
    alpha = estimate_alpha_cf(colour, trimap)
    return alpha.astype(np.float32), estimate_foreground_ml(colour, alpha).astype(np.float32)


def crown(alpha):
    """Round off hair that is piled up beyond the top of the picture."""
    if alpha[:3].max() < 0.4:
        return alpha
    across = np.nonzero(alpha[44] > 0.5)[0]
    y, x = np.mgrid[0:WORK, 0:WORK].astype(np.float32)
    u = (x - across.mean()) / (np.ptp(across) / 2 + 6)
    curls = 2.2 * np.sin(x / 3.1) + 1.8 * np.sin(x / 7.3 + 1) + 1.2 * np.sin(x / 1.7 + 2)
    edge = 9 + 46 * (1 - np.sqrt(np.clip(1 - u * u, 0, 1))) + curls
    soft = np.clip((y - edge) / 7, 0, 1)
    return alpha * np.where(y < 60, soft, 1).astype(np.float32)


def smear(colour, weight):
    """Carry the colour of the figure outwards, so that mipmaps stay clean."""
    total, done = np.zeros_like(colour), np.zeros((WORK, WORK, 1), np.float32)
    for sigma in (1.5, 5, 18, 60):
        share = cv2.GaussianBlur(weight, (0, 0), sigma)[..., None]
        add = np.clip(share * 20, 0, 1) * (1 - done)
        total += add * cv2.GaussianBlur(colour * weight[..., None], (0, 0), sigma) / np.maximum(share, 1e-4)
        done += add
    return total / np.maximum(done, 1e-3)


def features(landmarker, picture):
    found = landmarker.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=picture))
    if not found.face_landmarks:
        return None
    return np.array([[p.x, p.y] for p in found.face_landmarks[0]]) * WORK


def tip(segmenter, picture, yaw):
    """The tip of the nose in profile."""
    masks = segment(segmenter, picture)
    skin = masks[FACE] > 0.5
    rows, columns = np.nonzero(skin[150:270])
    at = np.argmin(columns if yaw == 90 else -columns)
    return np.array([[columns[at], rows[at] + 150]], np.float64)


def align(picture, guide, yaw, segmenter, landmarker):
    if yaw in (0, 45, 315):
        here, there = features(landmarker, picture), features(landmarker, guide)
    elif yaw in (90, 270):
        here, there = (tip(segmenter, p, yaw) for p in (picture, guide))
    else:
        return picture
    if here is None or there is None:
        print('no face at', yaw)
        return picture
    step = 4
    y, x = np.mgrid[0:WORK:step, 0:WORK:step].astype(np.float64)
    apart = np.hypot(x[..., None] - there[:, 0], y[..., None] - there[:, 1])
    weight = np.exp(-((apart - apart.min(-1, keepdims=True)) * (apart + 4) / 400))
    move = (weight @ (here - there)) / weight.sum(-1, keepdims=True)
    # Let go over a hand's width, before the ear and the collar.
    reach = 150 if len(here) == 1 else 95
    hold = np.clip(1 - apart.min(-1) / reach, 0, 1)
    move *= (hold * hold * (3 - 2 * hold))[..., None]
    print('moved', yaw, np.abs(here - there).mean(0).round(1), flush=True)
    move = cv2.GaussianBlur(cv2.resize(move.astype(np.float32), (WORK, WORK)), (0, 0), 5)
    v, u = np.mgrid[0:WORK, 0:WORK].astype(np.float32)
    return cv2.remap(picture, u + move[..., 0], v + move[..., 1], cv2.INTER_CUBIC,
                     borderMode=cv2.BORDER_REPLICATE)


def bake(name, yaw, segmenter, landmarker, wanted, views, guides):
    picture = load(views / f'{name}_{yaw}.png')
    picture = align(picture, load(guides / f'{name}_{yaw}.png'), yaw, segmenter, landmarker)
    masks = segment(segmenter, picture)
    alpha, colour = cut(picture, masks)
    alpha = crown(alpha)
    before = lab(colour * 255)
    shift = np.zeros_like(before)
    for part, light, tint in ((HAIR, 0.6, 0.6), (NECK, 0.2, 0.5), (FACE, 0.55, 0.6), (CLOTH, 0.75, 0.8)):
        goal = wanted[FACE if part == NECK else part]
        mask = masks[part] * (alpha > 0.5)
        if goal is None or mask.sum() < 400:
            continue
        # Compare broad areas, so the light evens out and the texture stays.
        broad = lambda image: cv2.GaussianBlur(image, (0, 0), 34)
        local = broad(before * mask[..., None]) / np.maximum(broad(mask), 1e-3)[..., None]
        move = np.clip(goal - local, -18, 18) * (light, tint, tint)
        shift += cv2.GaussianBlur(masks[part], (0, 0), 3)[..., None] * move
    colour = cv2.cvtColor((before + shift).astype(np.float32), cv2.COLOR_LAB2RGB).clip(0, 1)
    shown = np.clip((alpha - 0.03) / 0.25, 0, 1)[..., None]
    colour = colour * shown + smear(colour, (alpha > 0.5).astype(np.float32)) * (1 - shown)
    # Drop the faint haze that the matting leaves on the wall.
    tidy = np.clip((alpha - 0.1) / 0.84, 0, 1)
    out = np.dstack([colour, tidy]).clip(0, 1) * 255
    return cv2.resize(out, (CELL, CELL), interpolation=cv2.INTER_AREA)


if __name__ == '__main__':
    models, views, guides = (Path(p) for p in sys.argv[1:4])
    options = vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=str(models / 'selfie_multiclass_256x256.tflite')),
        output_confidence_masks=True)
    faces = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(models / 'face_landmarker.task')),
        min_face_detection_confidence=0.2, min_face_presence_confidence=0.2)
    with vision.ImageSegmenter.create_from_options(options) as segmenter, \
            vision.FaceLandmarker.create_from_options(faces) as landmarker:
        for name in sys.argv[4:] or NAMES:
            portrait = load(ROOT / f'assets/lab/portraits/{name}.webp')
            masks = segment(segmenter, portrait)
            wanted = {part: tone(lab(portrait), masks[part]) for part in (HAIR, FACE, CLOTH)}
            cells = [bake(name, yaw, segmenter, landmarker, wanted, views, guides)
                     for yaw in range(0, 360, 45)]
            sheet = np.vstack([np.hstack(cells[:4]), np.hstack(cells[4:])])
            out = ROOT / f'assets/lab/turnarounds/{name}.webp'
            Image.fromarray(sheet.round().astype(np.uint8), 'RGBA').save(
                out, quality=82, alpha_quality=80, method=6, exact=True)
            print(out.name, out.stat().st_size)
