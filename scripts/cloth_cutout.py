"""Garment-only product photos from catalog shots (removes model, background, logos and text).

Pipeline per image:
  1. crop (collages) and blank inset photos/swatches
  2. find the main person with a quick matte and crop tightly around them
  3. 4x Real-ESRGAN upscale (sharpens WhatsApp-compressed photos, removes JPEG blocking)
  4. BiRefNet matte = everything that is the subject (crisp edges, keeps dupattas and sleeves)
  5. SegFormer clothes parser removes only body parts (skin, hair, face, shoes, bags) from that matte,
     with the cut snapped to real image edges by a guided filter
  6. fill small holes fully enclosed by fabric, compose on the studio backdrop

Usage: python -I scripts/cloth_cutout.py --manifest <src_dir> <out_dir> <manifest.json> [name-filter]
       --model-manifest (same args) writes <name>-model.webp: the girl wearing the outfit, background removed
Models (downloaded once): Real-ESRGAN x4plus ONNX (Qualcomm AI Hub release) in ~/.cache/clothmodels,
BiRefNet via rembg, mattmdjaga/segformer_b2_clothes via huggingface_hub.
"""

import glob, json, os, sys
import cv2, numpy as np, onnxruntime as ort
from PIL import Image, ImageDraw, ImageFilter
from huggingface_hub import hf_hub_download
from rembg import new_session, remove

# GPU via DirectML when onnxruntime-directml is installed, else CPU
PROVIDERS = [
    p
    for p in ("DmlExecutionProvider", "CPUExecutionProvider")
    if p in ort.get_available_providers()
]
CLOTH = [4, 5, 6, 7, 8, 17]  # upper, skirt, pants, dress, belt, scarf/dupatta
BODY = [
    1,
    2,
    3,
    9,
    10,
    11,
    12,
    13,
    14,
    15,
    16,
]  # hat, hair, sunglasses, shoes, face, legs, arms, bag
W, H, BG = 1200, 1500, (244, 241, 236)
_s = {}


def sess(name):
    if name not in _s:
        if name == "parse":
            _s[name] = ort.InferenceSession(
                hf_hub_download("mattmdjaga/segformer_b2_clothes", "onnx/model.onnx"),
                providers=PROVIDERS,
            )
        elif name == "lama":
            _s[name] = ort.InferenceSession(
                hf_hub_download("Carve/LaMa-ONNX", "lama_fp32.onnx"),
                providers=["CPUExecutionProvider"],  # its FFT ops fail on DirectML
            )
        elif name == "esrgan":
            f = glob.glob(
                os.path.expanduser(
                    "~/.cache/clothmodels/esrgan/**/real_esrgan_x4plus.onnx"
                ),
                recursive=True,
            )[0]
            _s[name] = ort.InferenceSession(f, providers=PROVIDERS)
        else:
            _s[name] = new_session(
                name, providers=["CPUExecutionProvider"]
            )  # 4 GB GPUs run out of memory on these
    return _s[name]


def upscale(img, tile=128, pad=12):
    """Real-ESRGAN x4 with overlapping 128px tiles (model input is fixed at 128x128)."""
    a = np.asarray(img, np.float32) / 255
    h, w = a.shape[:2]
    step = tile - 2 * pad
    ph, pw = -(-h // step) * step, -(-w // step) * step
    src = np.pad(a, ((pad, ph - h + pad), (pad, pw - w + pad), (0, 0)), mode="reflect")
    out = np.zeros((ph * 4, pw * 4, 3), np.float32)
    s = sess("esrgan")
    name = s.get_inputs()[0].name
    for y in range(0, ph, step):
        for x in range(0, pw, step):
            t = src[y : y + tile, x : x + tile].transpose(2, 0, 1)[None]
            r = s.run(None, {name: t})[0][0].transpose(1, 2, 0)
            out[y * 4 : (y + step) * 4, x * 4 : (x + step) * 4] = r[
                pad * 4 : (pad + step) * 4, pad * 4 : (pad + step) * 4
            ]
    return Image.fromarray(
        (np.clip(out[: h * 4, : w * 4], 0, 1) * 255).round().astype(np.uint8)
    )


def parse_probs(img):
    x = np.asarray(img.resize((512, 512), Image.BILINEAR), np.float32) / 255
    x = (
        ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225])
        .transpose(2, 0, 1)[None]
        .astype(np.float32)
    )
    lg = sess("parse").run(None, {sess("parse").get_inputs()[0].name: x})[0][0]
    # softmax at <=1024px (18 full-size float maps of a 4x-upscaled photo do not fit in RAM), then upscale per request
    s = min(1.0, 1024 / max(img.size))
    small = (max(1, round(img.width * s)), max(1, round(img.height * s)))
    up = np.stack([cv2.resize(l, small, interpolation=cv2.INTER_CUBIC) for l in lg])
    e = np.exp(up - up.max(0))
    pr = e / e.sum(0)
    return lambda classes: cv2.resize(pr[classes].sum(0), img.size, interpolation=cv2.INTER_CUBIC)


def matte(img, model="isnet-general-use"):
    return (
        np.asarray(remove(img, session=sess(model), only_mask=True), np.float32) / 255
    )


def main_component(mask, min_frac=0.12):
    """Keep the subject: the largest blob plus big pieces, dropping neighbours cut by the crop edge."""
    m = (mask > 0.5).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    if n <= 1:
        return m
    big = st[1:, cv2.CC_STAT_AREA].max()
    keep = []
    for i in range(1, n):
        a, x, w = (
            st[i, cv2.CC_STAT_AREA],
            st[i, cv2.CC_STAT_LEFT],
            st[i, cv2.CC_STAT_WIDTH],
        )
        edge = x <= 1 or x + w >= m.shape[1] - 1
        if a == big or (a > min_frac * big and not edge) or a > 0.5 * big:
            keep.append(i)
    return np.isin(lab, keep).astype(np.uint8)


def garment(img, model=False):
    """model=False: garment only. model=True: the girl wearing it (only background and handbag removed)."""
    # 1) tight crop around the person, then upscale
    p0 = parse_probs(
        img
    )  # the parser also sees light clothes the matte misses (cream plazo on a cream floor)
    m0 = main_component(
        np.maximum(matte(img, "isnet-general-use"), p0(CLOTH + BODY))
    )
    ys, xs = np.where(m0)
    mx, my = int(0.04 * img.width), int(0.03 * img.height)
    box = (
        max(0, xs.min() - mx),
        max(0, ys.min() - my),
        min(img.width, xs.max() + mx),
        min(img.height, ys.max() + my),
    )
    crop = img.crop(box)
    if crop.height < 1400:
        crop = upscale(crop)
    # 2) subject matte, minus body parts
    a = matte(crop)
    a = a * main_component(a)
    p = parse_probs(crop)
    # light fabric on a light floor can fool the matte: add back what the parser is sure is cloth
    a = np.maximum(a, np.clip((p(CLOTH) - 0.6) / 0.3, 0, 1))
    keep = (p([16] if model else BODY) < 0.35).astype(np.float32)
    # only the person: drops labels, props and plants the matte picked up (dilated so missed cloth survives)
    person = (p(CLOTH + BODY) > 0.3).astype(np.uint8)
    d = max(15, int(crop.height * 0.025)) | 1
    a = a * cv2.dilate(person, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (d, d)))
    guide = cv2.cvtColor(np.asarray(crop), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    r = max(4, crop.height // 300)
    keep = np.clip(cv2.ximgproc.guidedFilter(guide, keep, r, 1e-3), 0, 1)
    # snap the subject edge (computed at 1024px) to the full-resolution photo
    a = np.clip(cv2.ximgproc.guidedFilter(guide, a.astype(np.float32), r, 1e-4), 0, 1)
    alpha = a * keep
    alpha[alpha < 0.08] = 0
    # drop specks left after removing the body (stray hair strands, bits of bag strap)
    alpha *= main_component(alpha, 0.03)
    if model:
        # gaps fully enclosed by the girl/outfit (floor seen through a dupatta fold) look like holes: keep the photo there
        solid = (alpha > 0.5).astype(np.uint8)
        ff = 1 - solid
        cv2.floodFill(
            ff, np.zeros((ff.shape[0] + 2, ff.shape[1] + 2), np.uint8), (0, 0), 0
        )
        n, lab, st, _ = cv2.connectedComponentsWithStats(ff, 8)
        small = [
            i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] < 0.015 * solid.sum()
        ]
        alpha = np.maximum(
            alpha, cv2.GaussianBlur(np.isin(lab, small).astype(np.float32), (0, 0), 1.5)
        )
        return Image.fromarray(
            np.dstack([np.asarray(crop), (alpha * 255).astype(np.uint8)]), "RGBA"
        )
    # 3) hands/forearms/hair lying over the outfit: repaint as fabric with LaMa instead of leaving a hole
    solid = (alpha > 0.5).astype(np.uint8)
    k = max(31, int(crop.height * 0.06)) | 1
    hull = cv2.morphologyEx(
        solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    )
    over = (p([2, 14, 15]) > 0.4) & (a > 0.5)
    fill = ((hull > 0) & (solid == 0) & over).astype(np.uint8)
    fill = cv2.dilate(fill, np.ones((9, 9), np.uint8)) & hull
    rgb = np.asarray(crop).copy()
    n, lab, st, _ = cv2.connectedComponentsWithStats(fill, 8)
    for i in range(1, n):
        x, y, w, h, area = st[i]
        if area < 40:
            continue
        side = int(max(w, h) * 2.2) + 32
        cx, cy = x + w // 2, y + h // 2
        x0, y0 = max(0, cx - side // 2), max(0, cy - side // 2)
        x1, y1 = min(rgb.shape[1], x0 + side), min(rgb.shape[0], y0 + side)
        m = (lab[y0:y1, x0:x1] == i).astype(np.uint8)
        rgb[y0:y1, x0:x1] = np.where(
            m[..., None] > 0, lama(rgb[y0:y1, x0:x1], m), rgb[y0:y1, x0:x1]
        )
    if n > 1:
        alpha = np.maximum(
            alpha, cv2.GaussianBlur((fill > 0).astype(np.float32), (0, 0), 1.5) * a
        )
    return Image.fromarray(np.dstack([rgb, (alpha * 255).astype(np.uint8)]), "RGBA")


def lama(patch, mask):
    """LaMa inpainting on one patch (model is fixed at 512x512); returns the patch at its own size."""
    h, w = mask.shape
    im = (
        cv2.resize(patch, (512, 512), interpolation=cv2.INTER_AREA).astype(np.float32)
        / 255
    )
    mk = (cv2.resize(mask, (512, 512), interpolation=cv2.INTER_NEAREST) > 0).astype(
        np.float32
    )
    s = sess("lama")
    out = s.run(None, {"image": im.transpose(2, 0, 1)[None], "mask": mk[None, None]})[
        0
    ][0].transpose(1, 2, 0)
    if out.max() <= 1.5:
        out = out * 255
    return cv2.resize(
        np.clip(out, 0, 255).astype(np.uint8), (w, h), interpolation=cv2.INTER_CUBIC
    )


def compose(g):
    # drop small detached pieces (a neighbour's sleeve, a bag strap) — real garment parts are big
    al = np.asarray(g.split()[3]).copy()
    n, lab, st, _ = cv2.connectedComponentsWithStats((al > 128).astype(np.uint8), 8)
    if n > 2:
        big = st[1:, cv2.CC_STAT_AREA].max()
        small = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] < 0.08 * big]
        al[
            cv2.dilate(np.isin(lab, small).astype(np.uint8), np.ones((9, 9), np.uint8))
            > 0
        ] = 0
        g.putalpha(Image.fromarray(al))
    bb = g.split()[3].point(lambda v: 255 if v > 10 else 0).getbbox()
    g = g.crop(bb)
    # centre on the body (mass of the upper 55%: head and torso), not the bounding box a long dupatta drags sideways
    al = np.asarray(g.split()[3]).astype(np.float32)
    top = al[: int(al.shape[0] * 0.55)]
    cx = float((top.sum(0) * np.arange(top.shape[1])).sum() / max(top.sum(), 1))
    half = max(cx, g.width - cx)  # widest side from the body centre must still fit inside the frame
    s = min(W * 0.46 / half, H * 0.9 / g.height)
    g = g.resize((round(g.width * s), round(g.height * s)), Image.LANCZOS)
    canvas = Image.new("RGB", (W, H), BG)
    ox, oy = round(W / 2 - cx * s), (H - g.height) // 2
    sh = Image.new("L", (W, H), 0)
    sh.paste(g.split()[3].point(lambda v: v * 0.18), (ox + 8, oy + 16))
    canvas.paste((140, 130, 120), (0, 0), sh.filter(ImageFilter.GaussianBlur(22)))
    canvas.paste(g, (ox, oy), g)
    return canvas.filter(ImageFilter.UnsharpMask(radius=1.2, percent=40, threshold=2))


def run_manifest(src_dir, out_dir, manifest, only="", model=False):
    os.makedirs(out_dir, exist_ok=True)
    for out, src, crop, blanks, *model_crop in json.load(open(manifest)):
        if only and only not in out:
            continue
        img = Image.open(os.path.join(src_dir, src)).convert("RGB")
        if blanks:  # inset photos, swatches, labels, bags: paint over them with the surrounding background
            mk = np.zeros((img.height, img.width), np.uint8)
            for b in blanks:
                mk[b[1] : b[3], b[0] : b[2]] = 255
            img = Image.fromarray(
                cv2.inpaint(
                    np.asarray(img)[:, :, ::-1].copy(), mk, 15, cv2.INPAINT_TELEA
                )[:, :, ::-1]
            )
        if model and model_crop and model_crop[0]:  # model photos need the head, which garment crops may skip
            crop = model_crop[0]
        if crop:
            img = img.crop(tuple(crop))
        if model:
            out = out.replace(".webp", "-model.webp")
        compose(garment(img, model)).save(
            os.path.join(out_dir, out), quality=90, method=6
        )
        print(out, flush=True)


if __name__ == "__main__":
    if sys.argv[1] not in ("--manifest", "--model-manifest"):
        raise SystemExit(__doc__)
    run_manifest(
        *sys.argv[2:5],
        (sys.argv[5:6] or [""])[0],
        model=sys.argv[1] == "--model-manifest",
    )
