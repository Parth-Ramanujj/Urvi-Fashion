"""Remove the semi-transparent "S.N" oval watermark from S.N catalog photos.

The watermark is the same graphic as the small solid "S.N" logo printed at the top of each photo, only scaled, rotated
and blended at low opacity. So:
  1. stencil  = dark strokes of the small logo (ring + letters), from a clean logo box
  2. fit the big watermark oval inside a rough box (RANSAC ellipse on thin dark strokes)
  3. warp the stencil onto that oval -> exact watermark mask
  4. un-blend: observed = k*original + c per channel (grey overlay); k, c fitted from stroke pixels vs their
     surroundings, then original = (observed - c) / k. Fabric under the watermark is recovered, not repainted.
  5. LaMa touches up the thin antialiased stroke edges that un-blending leaves.

Usage: python -I scripts/remove_watermark.py <src_dir> <out_dir>   (copies all photos, with the JOBS ones cleaned)
"""

import os, sys
import cv2, numpy as np
from PIL import Image

# file index in sorted(src_dir) -> rough box around the big watermark oval (x0, y0, x1, y1)
JOBS = {21: (400, 250, 960, 760), 
    18: (520, 380, 1030, 740),
    22: (640, 340, 1110, 760),
    23: (780, 480, 1600, 1000),
    25: (790, 440, 1600, 980),
    28: (760, 480, 1580, 1030),
    29: (510, 250, 1000, 680),
    30: (900, 400, 1600, 1000),
}
# approximate oval (centre, (major, minor), angle) read off the stroke maps; fit_oval refines it locally
INIT = {21: ((680, 500), (470, 220), -27), 22: ((875, 520), (425, 215), -27), 23: ((1211, 740), (814, 354), -19), 25: ((1206, 680), (773, 349), -18),
        28: ((1150, 750), (727, 390), -14), 29: ((762, 480), (445, 190), -27), 30: ((1260, 711), (690, 360), -21)}
STENCIL = 18  # the cleanest watermark (dark on a light floor): its ring + letters are the stencil for the others


def blackhat(gray, k=25):
    return cv2.morphologyEx(
        gray, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    )


def fit_oval(bh, box, iters=4000, seed=1, init=None):
    """RANSAC ellipse on thin-stroke pixels in box; the watermark ring is the dominant large smooth curve."""
    x0, y0, x1, y1 = box
    sub = bh[y0:y1, x0:x1]
    ys, xs = np.where(sub > np.percentile(sub, 96))
    pts = np.stack([xs + x0, ys + y0], 1).astype(np.float32)
    if init:  # keep only stroke pixels near the expected ring
        (cx, cy), (W0, H0), T0 = init
        t = np.deg2rad(T0); dx, dy = pts[:, 0] - cx, pts[:, 1] - cy
        r = np.hypot((dx * np.cos(t) + dy * np.sin(t)) / (W0 / 2), (-dx * np.sin(t) + dy * np.cos(t)) / (H0 / 2))
        pts = pts[np.abs(r - 1) < 0.15]
    rng = np.random.default_rng(seed)
    best, best_n = None, 0
    bw, bhh = x1 - x0, y1 - y0
    for _ in range(iters):
        s = pts[rng.choice(len(pts), 6, replace=False)]
        try:
            (cx, cy), (w, h), ang = cv2.fitEllipse(s)
        except cv2.error:
            continue
        (_, (W_, H_), T_) = norm(((cx, cy), (w, h), ang))
        # every S.N watermark is a ~2:1 oval rising to the right by 5-45 degrees, filling most of its box
        if not (0.5 * bw < W_ < 1.2 * bw and 0.38 < H_ / W_ < 0.65 and -50 < T_ < -3):
            continue
        if init and not (abs(W_ - init[1][0]) < 0.15 * init[1][0] and abs(T_ - init[2]) < 8 and np.hypot(cx - init[0][0], cy - init[0][1]) < 0.08 * init[1][0]):
            continue
        t = np.deg2rad(ang)
        dx, dy = pts[:, 0] - cx, pts[:, 1] - cy
        u = (dx * np.cos(t) + dy * np.sin(t)) / (w / 2)
        v = (-dx * np.sin(t) + dy * np.cos(t)) / (h / 2)
        n = int((np.abs(np.sqrt(u * u + v * v) - 1) < 0.025).sum())
        if n > best_n:
            best, best_n = ((cx, cy), (w, h), ang), n
    return best


def norm(e):
    """Major axis first, angle in (-90, 90]: makes the logo-to-watermark mapping unique (no mirrored/upside-down letters)."""
    (c, (w, h), t) = e
    if w < h:
        w, h, t = h, w, t + 90
    t = (t + 90) % 180 - 90
    return (c, (w, h), t)


def lama_tiles(rgb, mask, tile=512, step=352):
    """LaMa over the mask at native resolution (tiles), so repainted areas stay as sharp as the photo."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from cloth_cutout import lama
    out = rgb.copy()
    ys, xs = np.where(mask)
    if not len(xs):
        return out
    H, W = mask.shape
    for y in range(max(0, ys.min() - 64), ys.max() + 1, step):
        for x in range(max(0, xs.min() - 64), xs.max() + 1, step):
            y0, x0 = min(y, max(0, H - tile)), min(x, max(0, W - tile))
            m = mask[y0:y0 + tile, x0:x0 + tile]
            if m.any():
                patch = out[y0:y0 + tile, x0:x0 + tile]
                out[y0:y0 + tile, x0:x0 + tile] = np.where(m[..., None] > 0, lama(patch, m.astype(np.uint8)), patch)
    return out


def frame(e):
    """Affine (2x3) taking the unit circle onto ellipse e."""
    c, (W_, H_), T_ = norm(e)
    r = np.deg2rad(T_)
    A = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]]) @ np.diag([W_ / 2, H_ / 2])
    return A, np.array(c)


def letters(rgb, e):
    """Letter strokes ("S", ".", "N") inside a clean watermark: big thin-dark components inside the ring."""
    c, (W_, H_), T_ = norm(e)
    inner = np.zeros(rgb.shape[:2], np.uint8)
    cv2.ellipse(inner, (c, (W_ * 0.86, H_ * 0.8), T_), 1, -1)
    bh = blackhat(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), max(15, int(W_ * 0.06)) | 1)
    strokes = ((bh > 18) & (inner > 0)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(strokes, 8)
    keep = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > W_ * 0.15]
    return np.isin(lab, keep).astype(np.uint8)


def watermark_mask(shape, e, stencil, dilate=7):
    """Ring drawn from the fitted oval + the stencil's letters warped onto it."""
    c, (W_, H_), T_ = norm(e)
    mask = np.zeros(shape[:2], np.uint8)
    cv2.ellipse(mask, (c, (W_, H_), T_), 1, max(5, int(W_ * 0.028)))
    (st_mask, st_e) = stencil
    A0, b0 = frame(st_e)
    A1, b1 = frame(e)
    A = A1 @ np.linalg.inv(A0)
    M = np.hstack([A, (b1 - A @ b0)[:, None]])
    warped = cv2.warpAffine(st_mask.astype(np.float32), M, (shape[1], shape[0]), flags=cv2.INTER_LINEAR) > 0.3
    mask |= warped.astype(np.uint8)
    return cv2.dilate(mask, np.ones((dilate, dilate), np.uint8))


def match_shape(bh, e, stencil, rounds=4, n=300, seed=2):
    """Refine oval e by sliding the full watermark shape (ring + letters) to where the thin grey strokes are strongest."""
    rng = np.random.default_rng(seed)
    sc = 0.5  # search on a half-size map for speed
    small = cv2.GaussianBlur(cv2.resize(bh, None, fx=sc, fy=sc).astype(np.float32), (0, 0), 1.5)
    def score(p):
        (cx, cy), (W_, H_), T_ = p
        m = watermark_mask(small.shape, ((cx * sc, cy * sc), (W_ * sc, H_ * sc), T_), stencil, dilate=1) > 0
        return small[m].mean() - small[cv2.dilate(m.astype(np.uint8), np.ones((9, 9), np.uint8)) > m].mean() if m.any() else -1
    (cx, cy), (W_, H_), T_ = norm(e)
    best = ((cx, cy), (W_, H_), T_); best_s = score(best)
    span = np.array([0.12 * W_, 0.12 * W_, 0.2, 0.2, 10.0])  # centre x/y (px), major/minor scale, angle (deg)
    for _ in range(rounds):
        (bx, by), (bW, bH), bT = best
        for _ in range(n):
            d = rng.uniform(-1, 1, 5) * span
            cand = ((bx + d[0], by + d[1]), (bW * (1 + d[2]), bH * (1 + d[3])), bT + d[4])
            if not 0.38 < cand[1][1] / cand[1][0] < 0.65:
                continue
            s_ = score(cand)
            if s_ > best_s:
                best, best_s = cand, s_
        span *= 0.45
    return best


def clean(rgb, box, stencil, init=None):
    bh = blackhat(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY))
    e = fit_oval(bh, box, init=init) or init
    if e is None:
        return rgb, None, None
    e = match_shape(bh, e, stencil)
    mask = watermark_mask(rgb.shape, e, stencil)
    return lama_tiles(rgb, mask), mask, e


def load_stencil(src, fs):
    rgb = np.asarray(Image.open(os.path.join(src, fs[STENCIL])).convert("RGB"))
    e = fit_oval(blackhat(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)), JOBS[STENCIL])
    return letters(rgb, e), e


if __name__ == "__main__":
    src, dst = sys.argv[1:3]
    os.makedirs(dst, exist_ok=True)
    fs = sorted(os.listdir(src))
    stencil = load_stencil(src, fs)
    import shutil
    for f in fs:
        shutil.copy(os.path.join(src, f), os.path.join(dst, f))
    for i, box in JOBS.items():
        rgb = np.asarray(Image.open(os.path.join(src, fs[i])).convert("RGB"))
        out, mask, e1 = clean(rgb, box, stencil, INIT.get(i))
        Image.fromarray(out).save(os.path.join(dst, fs[i]), quality=97)
        print(i, fs[i], "ellipse", e1, flush=True)
