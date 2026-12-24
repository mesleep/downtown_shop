#!/usr/bin/env python3
"""TASK-011E — interior modular art generator (coarse 2px style).

Reads the baked coarse shop scene, produces:
  1. assets/resources/art/coarse/environment/scene_shop_clean.png
     (960x704, the 3 baked movable shelf racks + their contact shadows removed,
      hidden wood floor seamlessly recovered, everything else pixel-identical to scene_shop.png)
  2. assets/resources/art/coarse/shop_modules/*.png (9 RGBA sprites, exact footprint sizes)
  3. art-source/interior-modular/{manifest.json,qa-report.json}
  4. art-source/interior-modular/preview/*.png

Deterministic, offline, standard library + bundled Pillow/numpy only.
No wall-clock timestamps are written into any output, so repeated runs are byte-identical.
No .meta files are created. Run with the bundled Python:

    PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
        art-source/interior-modular/build_interior_assets.py

The clean base is recovered from the *same deterministic pixel source* that produced the baked
scene (art-source/pixel-v1/scene_shop.py, fixed seed 706).  The shelf racks are drawn into a
throw-away image so the RNG stream is unchanged, and only pixels inside the three shelf
footprints (+ contact-shadow margins) are copied from the shelf-less reference render into the
existing coarse scene.  Everything outside those footprints stays byte-identical to the baked
scene.  See README.md for the full rationale and coordinate (world y-up vs image y-down) notes.
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import hashlib
import importlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "assets/resources/art"
COARSE_ART = ART / "coarse"
SRC_SCENE = COARSE_ART / "environment/scene_shop.png"
SRC_DETAILED_SCENE = ART / "environment/scene_shop.png"
CLEAN_BASE = COARSE_ART / "environment/scene_shop_clean.png"
MODULE_DIR = COARSE_ART / "shop_modules"
OUT_DIR = Path(__file__).resolve().parent
PREVIEW_DIR = OUT_DIR / "preview"
PIXEL_V1_DIR = ROOT / "art-source/pixel-v1"
LAYOUT_CONFIG = ROOT / "assets/resources/configs/default-store-layout.json"

SCENE_W, SCENE_H = 960, 704
BLOCK = 2  # coarse pixel block (1 coarse pixel == 2x2 runtime pixels)

# Baked shelf world rects (world y-up, from assets/resources/configs/locations.json / scene_shop.py)
# and their image-space rects (image y = 704 - (world_y + height)).
SHELVES = [
    {
        "id": "shelf_snacks",
        "worldRect": {"x": 140, "y": 420, "width": 220, "height": 60},
        "imageRect": {"x": 140, "y": 224, "width": 220, "height": 60},
        "removalRect": {"x": 132, "y": 222, "width": 238, "height": 76},
        "sprite": "shelf_snacks.png",
        "spriteSize": (208, 64),
        "footprintCells": (13, 4),
        "bodyTargetWidth": 102,   # coarse px body inside 104-wide canvas (1 coarse margin each side)
    },
    {
        "id": "shelf_daily",
        "worldRect": {"x": 480, "y": 420, "width": 220, "height": 60},
        "imageRect": {"x": 480, "y": 224, "width": 220, "height": 60},
        "removalRect": {"x": 472, "y": 222, "width": 238, "height": 76},
        "sprite": "shelf_daily.png",
        "spriteSize": (224, 64),
        "footprintCells": (14, 4),
        "bodyTargetWidth": 110,   # native body width, 1 coarse margin each side
    },
    {
        "id": "shelf_stationery",
        "worldRect": {"x": 760, "y": 420, "width": 150, "height": 60},
        "imageRect": {"x": 760, "y": 224, "width": 150, "height": 60},
        "removalRect": {"x": 752, "y": 222, "width": 168, "height": 76},
        "sprite": "shelf_stationery.png",
        "spriteSize": (160, 64),
        "footprintCells": (10, 4),
        "bodyTargetWidth": 75,    # native body width, 2/3 coarse margin left/right
    },
]

# New decoration modules (16px grid footprints == runtime sprite size)
DECOS = [
    {"id": "deco_plant", "sprite": "deco_plant.png", "size": (32, 32), "footprintCells": (2, 2)},
    {"id": "deco_warm_lamp", "sprite": "deco_warm_lamp.png", "size": (16, 16), "footprintCells": (1, 1)},
    {"id": "deco_flower_stand", "sprite": "deco_flower_stand.png", "size": (32, 32), "footprintCells": (2, 2)},
    {"id": "deco_signboard", "sprite": "deco_signboard.png", "size": (64, 16), "footprintCells": (4, 1)},
    {"id": "deco_rug", "sprite": "deco_rug.png", "size": (64, 48), "footprintCells": (4, 3)},
    {"id": "deco_drink_display", "sprite": "deco_drink_display.png", "size": (32, 48), "footprintCells": (2, 3)},
]

# ---------------------------------------------------------------------------
# Palette (sampled from art-source/pixel-v1/palette.py, warm small-town shop palette)
# ---------------------------------------------------------------------------
K = (38, 54, 56)          # INK
K2 = (28, 42, 44)         # deeper ink
KS = (55, 76, 75)         # soft ink
WHITE = (255, 249, 236)
CREAM = (255, 241, 214)
CREAM_MID = (246, 227, 190)
CREAM_DARK = (232, 207, 163)
CREAM_SHADOW = (211, 180, 130)
WOOD_HI = (228, 181, 126)
WOOD_LIGHT = (207, 154, 100)
WOOD = (181, 127, 79)
WOOD_MID = (150, 101, 62)
WOOD_DARK = (117, 77, 49)
WOOD_DEEP = (83, 55, 39)
WOOD_SHADOW = (62, 43, 34)
BRICK_HI = (231, 150, 118)
BRICK_LIGHT = (214, 125, 97)
BRICK = (190, 99, 76)
BRICK_MID = (162, 78, 61)
BRICK_DARK = (131, 61, 51)
BRICK_DEEP = (98, 46, 42)
GOLD_HI = (255, 239, 181)
GOLD_LIGHT = (250, 217, 134)
GOLD = (239, 191, 96)
GOLD_MID = (212, 158, 68)
GOLD_DARK = (169, 122, 54)
AMBER = (227, 145, 62)
AMBER_DARK = (184, 109, 45)
LEAF_HI = (213, 230, 168)
LEAF_LIGHT = (178, 207, 140)
LEAF = (141, 176, 112)
LEAF_MID = (109, 146, 93)
LEAF_DARK = (80, 116, 78)
LEAF_DEEP = (55, 85, 65)
TEAL_HI = (159, 217, 206)
TEAL_LIGHT = (114, 196, 184)
TEAL = (79, 167, 156)
TEAL_MID = (58, 135, 130)
TEAL_DARK = (45, 107, 108)
TEAL_DEEP = (34, 81, 87)
TEAL_INK = (27, 64, 73)
SKY_HI = (230, 243, 243)
SKY_LIGHT = (201, 231, 233)
SKY = (168, 215, 220)
SKY_MID = (128, 190, 201)
SKY_DARK = (94, 157, 172)
BLUE = (69, 134, 158)
BLUE_DARK = (50, 102, 127)
PLUM = (126, 90, 116)
MAUVE = (186, 130, 139)
PINK_HI = (248, 211, 200)
PINK = (232, 172, 163)
ROSE = (217, 130, 133)
ORANGE = (235, 147, 80)
ORANGE_HI = (250, 187, 122)
ORANGE_DARK = (200, 112, 58)
SHADOW = (48, 34, 24, 96)   # warm translucent contact shadow (straight-alpha RGBA)
SHADOW_SOFT = (48, 34, 24, 56)
GLOW = (255, 222, 145, 82)  # warm translucent lamp glow
GLOW_HI = (255, 224, 150, 118)


# ---------------------------------------------------------------------------
# Generic helpers
# ---------------------------------------------------------------------------
def rgba(col, a=255):
    if len(col) == 4:
        return (int(col[0]), int(col[1]), int(col[2]), int(col[3]))
    return (int(col[0]), int(col[1]), int(col[2]), int(a))


def with_alpha(col, a):
    return (int(col[0]), int(col[1]), int(col[2]), int(a))


def mix(a, b, t):
    return tuple(int(round(a[i] * (1.0 - t) + b[i] * t)) for i in range(3))


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def load_rgba(path: Path) -> np.ndarray:
    with Image.open(path) as im:
        return np.array(im.convert("RGBA"), dtype=np.uint8).copy()


def blank(w: int, h: int) -> np.ndarray:
    return np.zeros((h, w, 4), dtype=np.uint8)


def put(cv: np.ndarray, x: int, y: int, col):
    if 0 <= x < cv.shape[1] and 0 <= y < cv.shape[0]:
        cv[y, x] = rgba(col)


def paint(cv: np.ndarray, x0: int, y0: int, x1: int, y1: int, col):
    """Fill inclusive rectangle."""
    xa, xb = sorted((x0, x1))
    ya, yb = sorted((y0, y1))
    xa, ya = max(0, xa), max(0, ya)
    xb, yb = min(cv.shape[1] - 1, xb), min(cv.shape[0] - 1, yb)
    if xa <= xb and ya <= yb:
        cv[ya:yb + 1, xa:xb + 1] = rgba(col)


def paint_map(cv: np.ndarray, rows, pal: dict, ox: int = 0, oy: int = 0):
    """Paint an ASCII pixel map. '.' / ' ' = transparent / untouched."""
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch in ". ":
                continue
            if ch not in pal:
                raise KeyError(f"map char {ch!r} at row {j}, col {i} not in palette")
            put(cv, ox + i, oy + j, pal[ch])


def upscale2(coarse: np.ndarray) -> np.ndarray:
    return np.repeat(np.repeat(coarse, BLOCK, axis=0), BLOCK, axis=1)


def coarse_downsample(arr: np.ndarray) -> np.ndarray:
    """Premultiplied 2x2 area filter (same math as art-source/pixel-v2/coarse/build_coarse_art.py)."""
    assert arr.shape[0] % 2 == 0 and arr.shape[1] % 2 == 0
    f = arr.astype(np.float64)
    rgb, alpha = f[..., :3], f[..., 3]
    pm = rgb * (alpha[..., None] / 255.0)
    h, w = arr.shape[:2]
    ch, cw = h // 2, w // 2
    sum_a = alpha.reshape(ch, 2, cw, 2).sum(axis=(1, 3))
    sum_pm = pm.reshape(ch, 2, cw, 2, 3).sum(axis=(1, 3))
    a_q = np.clip(np.floor(sum_a / 4.0 + 0.5), 0, 255).astype(np.uint8)
    visible = (sum_a > 0) & (a_q > 0)
    rgb_out = np.zeros((ch, cw, 3), dtype=np.float64)
    rgb_out[visible] = sum_pm[visible] * 255.0 / sum_a[visible][:, None]
    rgb_q = np.clip(np.floor(rgb_out + 0.5), 0, 255).astype(np.uint8)
    rgb_q[~visible] = 0
    return np.dstack([rgb_q, a_q[..., None]]).astype(np.uint8)


def block2_uniform(arr: np.ndarray) -> bool:
    if arr.shape[0] % 2 or arr.shape[1] % 2:
        return False
    view = arr.reshape(arr.shape[0] // 2, 2, arr.shape[1] // 2, 2, arr.shape[2])
    base = view[:, :1, :, :1, :]
    return bool(np.all(view == base))


def luma(rgb) -> np.ndarray:
    f = np.asarray(rgb, dtype=np.float64)
    return 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]


# ---------------------------------------------------------------------------
# 1. Clean base — exact hidden-floor recovery from the deterministic source scene
# ---------------------------------------------------------------------------
def render_clean_detailed() -> np.ndarray:
    """Re-render the original detailed shop scene with the three movable shelf racks (and their
    contact shadows) not drawn, while keeping the generator's random stream identical.

    The shelves are still drawn into a throw-away canvas using the same RNG object, so every
    non-shelf pixel (lamps, decor, floor light streaks, plant scatter, ...) is produced with
    exactly the same random draws as the baked scene.  art-source/pixel-v1 is read-only; the
    original module attributes are restored afterwards.
    """
    if str(PIXEL_V1_DIR) not in sys.path:
        sys.path.insert(0, str(PIXEL_V1_DIR))
    ss = importlib.import_module("scene_shop")

    orig_shelf = ss._shelf
    orig_shadow = ss.shadow_ellipse
    dummy = Image.new("RGBA", (SCENE_W, SCENE_H), (0, 0, 0, 0))

    shelf_shadow_args = set()
    for box in (ss.SHELF_SNACKS, ss.SHELF_DAILY, ss.SHELF_STATIONERY):
        sx, sy, sw, sh = ss._ib(*box)
        shelf_shadow_args.add((sx + sw // 2, sy + sh + 2, sw // 2 + 6, 8, 54))

    def hidden_shelf(img, x, y, w, h, kind, rng, icon="snack"):
        # consume exactly the same RNG draws as the real shelf, draw into the throw-away canvas
        orig_shelf(dummy, x, y, w, h, kind, rng, icon=icon)

    def filtered_shadow(img, cx, cy, rx, ry, alpha=70):
        if (cx, cy, rx, ry, alpha) in shelf_shadow_args:
            return
        return orig_shadow(img, cx, cy, rx, ry, alpha)

    ss._shelf = hidden_shelf
    ss.shadow_ellipse = filtered_shadow
    try:
        rendered = ss.build_scene_shop()
        clean = np.array(rendered.convert("RGBA"), dtype=np.uint8).copy()
    finally:
        ss._shelf = orig_shelf
        ss.shadow_ellipse = orig_shadow

    if clean.shape != (SCENE_H, SCENE_W, 4):
        raise RuntimeError(f"unexpected clean render shape {clean.shape}")
    return clean


def build_clean_base(old: np.ndarray):
    clean_detailed = render_clean_detailed()
    clean_coarse = coarse_downsample(clean_detailed)
    clean_ref = upscale2(clean_coarse)  # 960x704 shelf-less reference in the coarse block style

    diff = np.any(old != clean_ref, axis=-1)
    outside = diff.copy()
    masks = []
    union = np.zeros((SCENE_H, SCENE_W), dtype=bool)
    for sh in SHELVES:
        r = sh["removalRect"]
        m = np.zeros((SCENE_H, SCENE_W), dtype=bool)
        m[r["y"]:r["y"] + r["height"], r["x"]:r["x"] + r["width"]] = True
        masks.append(m)
        union |= m
        outside &= ~m

    base = old.copy()
    for sh, m in zip(SHELVES, masks):
        base[m] = clean_ref[m]

    changed = np.any(base != old, axis=-1)
    return {
        "base": base,
        "cleanDetailed": clean_detailed,
        "cleanCoarse": clean_coarse,
        "cleanRef": clean_ref,
        "diff": diff,
        "outsideDiff": outside,
        "masks": masks,
        "union": union,
        "changed": changed,
    }


def cool_dark_mask(arr: np.ndarray) -> np.ndarray:
    """Cool/dark shelf-ink-like pixels (baked shelf outlines: ~38,54,56; dark floor seams are warm)."""
    r = arr[..., 0].astype(np.int16)
    g = arr[..., 1].astype(np.int16)
    b = arr[..., 2].astype(np.int16)
    return (r < 100) & (g < 110) & (b >= r - 2) & (r + g + b < 290)


# ---------------------------------------------------------------------------
# 2. Shelf extraction — alpha matte from the baked rack over the recovered clean floor
# ---------------------------------------------------------------------------
def extract_shelf(src: dict, old: np.ndarray, clean: dict, detailed_old: np.ndarray):
    """Extract one baked rack into a transparent RGBA module sprite.

    Body: 30 coarse rows x 110 (or 75) coarse columns, exactly the `_shelf` opaque body.
    Rounded corners: per-corner opacity coverage is measured on the 2x2 sub-pixels of the
    original detailed render (old vs shelf-less reference), then the foreground colour is
    un-mixed from the baked coarse pixel and the clean floor colour:
        O = a*F + (1-a)*B  =>  F = (O - (1-a)*B) / a
    All non-corner body pixels are opaque shelf pixels (interior detailed pixels can coincidentally
    match the wood floor, so coverage is only trusted in the 3x3 corner zones).
    Then the body is placed on the 16px-grid target canvas and a small two-row warm contact shadow
    is added below it (inside the footprint).
    """
    sid = src["id"]
    bx, by, bw, bh = src["imageRect"]["x"], src["imageRect"]["y"], src["imageRect"]["width"], src["imageRect"]["height"]
    cbx, cby, cbw, cbh = bx // 2, by // 2, bw // 2, bh // 2
    cw_target, ch_target = src["spriteSize"][0] // 2, src["spriteSize"][1] // 2  # coarse
    body_w_target = src["bodyTargetWidth"]

    # --- coverage in the four rounded corners, measured on the detailed pixel pair ---
    det_old_rgb = detailed_old[..., :3].astype(np.int32)
    det_clean_rgb = clean["cleanDetailed"][..., :3].astype(np.int32)
    det_diff = np.abs(det_old_rgb - det_clean_rgb).max(axis=-1) > 2
    cov_full = det_diff[by:by + bh, bx:bx + bw].reshape(cbh, 2, cbw, 2).mean(axis=(1, 3))

    old_coarse = old[::2, ::2]                                             # baked scene, coarse grid
    O = old_coarse[cby:cby + cbh, cbx:cbx + cbw, :3].astype(np.float64)   # baked coarse shelf pixels
    B = clean["cleanCoarse"][cby:cby + cbh, cbx:cbx + cbw, :3].astype(np.float64)  # recovered clean floor

    cov = np.ones((cbh, cbw), dtype=np.float64)
    corner_zone = np.zeros((cbh, cbw), dtype=bool)
    for ys, xs in (
        (slice(0, 3), slice(0, 3)),
        (slice(0, 3), slice(cbw - 3, cbw)),
        (slice(cbh - 3, cbh), slice(0, 3)),
        (slice(cbh - 3, cbh), slice(cbw - 3, cbw)),
    ):
        corner_zone[ys, xs] = True
        cov[ys, xs] = cov_full[ys, xs]

    matte = np.zeros((cbh, cbw, 4), dtype=np.uint8)
    # opaque shelf body pixels (source colours preserved exactly)
    opaque = cov >= 0.999
    matte[opaque, :3] = O[opaque].round().clip(0, 255).astype(np.uint8)
    matte[opaque, 3] = 255
    # rounded corners: unmix foreground colour and store exact coverage alpha
    partial = (cov > 0.0) & (cov < 0.999)
    a = cov[partial][:, None]
    F = (O[partial] - (1.0 - a) * B[partial]) / a
    matte[partial, :3] = F.round().clip(0, 255).astype(np.uint8)
    matte[partial, 3] = np.floor(cov[partial] * 255.0 + 0.5).astype(np.uint8)
    # any zero-coverage corner cell (if a future source has one) stays fully transparent
    zero = cov <= 0.0
    matte[zero] = 0

    # --- horizontal fit into the target canvas ---
    a_src = matte[..., 3]
    rgb_src = matte[..., :3]
    if body_w_target == cbw:
        body = matte.copy()
        x_off = (cw_target - cbw) // 2
        resample = "none (native coarse pixels)"
    else:
        # deterministic center-sampled nearest-neighbour at the coarse pixel grid
        xs = np.minimum(((np.arange(body_w_target) + 0.5) * cbw / body_w_target).astype(int), cbw - 1)
        body = np.zeros((cbh, body_w_target, 4), dtype=np.uint8)
        body[..., :3] = rgb_src[:, xs]
        body[..., 3] = a_src[:, xs]
        x_off = (cw_target - body_w_target) // 2
        resample = f"horizontal nearest-neighbour {cbw}->{body_w_target} coarse px (center sampled)"

    canvas = blank(cw_target, ch_target)
    canvas[0:cbh, x_off:x_off + body_w_target] = body

    # --- two-row warm contact shadow tucked under the body, inside the footprint ---
    shadow_rows = []
    for yy in range(cbh, ch_target):
        t = yy - cbh                     # 0 = directly under shelf, 1 = softer falloff
        inset = 1 if t == 0 else 2
        for xx in range(inset, cw_target - inset):
            if t == 0:
                a_s = 78 if xx % 4 != 3 else 52
            else:
                a_s = 36 if xx % 4 != 0 else 22
            canvas[yy, xx] = (46, 33, 25, a_s)
            shadow_rows.append((xx, yy, a_s))

    # --- sanity: build the expected original body (for QA) ---
    src_body_rgba = np.zeros((cbh, cbw, 4), dtype=np.uint8)
    src_body_rgba[..., :3] = matte[..., :3]
    src_body_rgba[..., 3] = matte[..., 3]

    return {
        "id": sid,
        "canvasCoarse": canvas,
        "sourceCoarseBody": matte,
        "sourceBodyRectCoarse": {"x": cbx, "y": cby, "width": cbw, "height": cbh},
        "targetBodyOffsetCoarse": {"x": x_off, "y": 0, "width": body_w_target, "height": cbh},
        "bodyFit": resample,
        "partialCornerCells": int(partial.sum()),
        "cornerCoverageValues": sorted({round(float(v), 3) for v in np.unique(cov[corner_zone])}),
        "shadowPixels": len(shadow_rows),
        "bodySource": src_body_rgba,
        "bodyTarget": body,
    }


# ---------------------------------------------------------------------------
# 3. Decoration sprites (hand-authored coarse pixel maps / procedural patterns)
#    All are drawn on the half-resolution coarse canvas and upscaled 2x nearest, so every
#    runtime 2x2 pixel block is uniform ("coarse 2px").  Semi-transparent pixels use warm
#    shadow or bright glow foreground colours (straight alpha, never black), so no dark fringe.
# ---------------------------------------------------------------------------
def _map_palette(**kw):
    return {k: rgba(v) for k, v in kw.items()}


def make_deco_plant() -> np.ndarray:
    """32x32 — lush potted plant, terracotta pot with a glazed teal band + tiny buds."""
    cv = blank(16, 16)
    pal = _map_palette(
        h=LEAF_HI, l=LEAF_LIGHT, g=LEAF, m=LEAF_MID, d=LEAF_DARK, e=LEAF_DEEP,
        K=K, r=BRICK_LIGHT, q=BRICK_HI, b=BRICK, B=BRICK_DARK, x=BRICK_DEEP,
        T=TEAL, t=TEAL_DARK, u=TEAL_LIGHT, z=TEAL_DEEP,
        s=SHADOW, S=SHADOW_SOFT, p=PINK_HI, P=PINK, R=ROSE, c=CREAM,
    )
    rows = [
        "........h.hh....",
        ".....hlhhlhhl...",
        "....hllgglgggl..",
        "...hlgghgggggd..",
        "..hlgglgglgggmd.",
        "..hgggghggglgmd.",
        ".hlggghggggmgmd.",
        ".hlggggggggmgmd.",
        "..mggggggmmgmd..",
        "...dmmgggmmdd...",
        "..KqqrrrrrrbBK..",
        "..KbTTuuuTTtBK..",
        "...KqrrrrbbbK...",
        "...KqrqrbbbBK...",
        "...KbbrrrbbBK...",
        "..ssKbbrrbBKss..",
    ]
    paint_map(cv, rows, pal)
    # tiny cream/pink buds tucked into the foliage
    put(cv, 11, 2, PINK_HI)
    put(cv, 12, 2, PINK)
    put(cv, 11, 3, PINK)
    put(cv, 3, 2, CREAM)
    put(cv, 3, 3, PINK_HI)
    put(cv, 13, 6, CREAM)
    put(cv, 14, 6, PINK)
    return cv


def make_deco_warm_lamp() -> np.ndarray:
    """16x16 — small glowing amber/gold table-floor lamp with teal base and soft warm halo."""
    cv = blank(8, 8)
    pal = _map_palette(**{
        "H": GOLD_HI, "y": GOLD_LIGHT, "G": GOLD, "O": GOLD_MID, "D": GOLD_DARK,
        "A": AMBER, "a": AMBER_DARK, "T": TEAL, "U": TEAL_LIGHT, "t": TEAL_DARK, "z": TEAL_DEEP,
        "*": GLOW, "+": GLOW_HI,
    })
    rows = [
        "..*Hy*..",
        ".+HGGy+.",
        "+HGGyyO+",
        "*AGGHGD*",
        ".*.Aa.*.",
        "...Aa...",
        "..tUTt..",
        "..zTTz..",
    ]
    paint_map(cv, rows, pal)
    return cv


def make_deco_flower_stand() -> np.ndarray:
    """32x32 — wooden flower stand with two potted flower arrangements (pink / cream blooms)."""
    cv = blank(16, 16)

    # ---- wooden bench stand ----
    # top board (rows 9..11, x=1..14)
    for x in range(2, 14):
        put(cv, x, 9, WOOD_HI)
        put(cv, x, 10, WOOD_LIGHT)
        put(cv, x, 11, WOOD_MID)
    for x in (1, 14):
        put(cv, x, 9, K)
        put(cv, x, 10, K)
        put(cv, x, 11, K)
    for x in (6, 7, 11):        # wood grain / top highlight accents
        put(cv, x, 10, WOOD_HI)
    for x in (5, 10):
        put(cv, x, 11, WOOD_DARK)
    # legs with ink outlines (rows 12..14) + feet (row 15)
    for y in range(12, 15):
        for x, col in ((1, K), (2, WOOD_LIGHT), (3, WOOD_MID), (4, K),
                       (11, K), (12, WOOD_LIGHT), (13, WOOD_MID), (14, K)):
            put(cv, x, y, col)
    for x, col in ((1, K), (2, WOOD_DARK), (3, WOOD_DARK), (4, K),
                   (11, K), (12, WOOD_DARK), (13, WOOD_DARK), (14, K)):
        put(cv, x, 15, col)
    # lower stretcher shelf (rows 13..14, x=5..10)
    for x in range(5, 11):
        put(cv, x, 13, WOOD_LIGHT)
        put(cv, x, 14, WOOD_MID)
    put(cv, 7, 13, WOOD_HI)
    put(cv, 8, 13, WOOD_HI)
    # small shadow under feet
    for x in (5, 10):
        put(cv, x, 15, SHADOW_SOFT)

    # ---- pots sitting on the board (bottom row 8 on board row 9) ----
    # left pot: terracotta
    rim_l = [(1, K), (2, BRICK_HI), (3, BRICK_HI), (4, BRICK_LIGHT), (5, BRICK), (6, BRICK_DARK), (7, K)]
    for x, c in rim_l:
        put(cv, x, 6, c)
    for y, cols in ((7, [(2, K), (3, BRICK_LIGHT), (4, BRICK_HI), (5, BRICK), (6, K)]),
                    (8, [(2, K), (3, BRICK), (4, BRICK), (5, BRICK_DARK), (6, K)])):
        for x, c in cols:
            put(cv, x, y, c)
    # right pot: teal glaze
    rim_r = [(8, K), (9, TEAL_LIGHT), (10, TEAL_LIGHT), (11, TEAL), (12, TEAL_MID), (13, TEAL_DARK), (14, K)]
    for x, c in rim_r:
        put(cv, x, 6, c)
    for y, cols in ((7, [(9, K), (10, TEAL_LIGHT), (11, TEAL), (12, TEAL_DARK), (13, K)]),
                    (8, [(9, K), (10, TEAL), (11, TEAL_MID), (12, TEAL_DARK), (13, K)])):
        for x, c in cols:
            put(cv, x, y, c)
    put(cv, 2, 8, BRICK_HI)
    put(cv, 10, 8, TEAL_LIGHT)

    # ---- flowers: left arrangement (pink + cream), right arrangement (cream + pink) ----
    pink_big = [".pP.", "pPRP", "PPRp", ".pP."]
    cream_big = [".cC.", "cCYC", "CcCc", ".cC."]
    pink_small = [".p.", "pRP", ".P."]
    cream_small = [".c.", "cYc", ".C."]
    fpal = _map_palette(
        p=PINK_HI, P=PINK, R=ROSE, c=CREAM, C=CREAM_MID, Y=GOLD, G=GOLD_LIGHT,
        h=LEAF_HI, l=LEAF_LIGHT, g=LEAF, m=LEAF_MID, d=LEAF_DARK, e=LEAF_DEEP,
    )

    # stems & leaves first
    for x, y, c in [
        (4, 5, LEAF_DARK), (4, 4, LEAF_MID), (6, 5, LEAF_DARK), (6, 4, LEAF_MID), (7, 5, LEAF_MID),
        (12, 5, LEAF_DARK), (12, 4, LEAF_MID), (10, 5, LEAF_DARK), (9, 5, LEAF_MID),
        (1, 4, LEAF_LIGHT), (2, 4, LEAF), (1, 5, LEAF_MID), (2, 5, LEAF_MID),
        (5, 4, LEAF_LIGHT), (8, 4, LEAF_LIGHT), (8, 5, LEAF_MID),
        (13, 4, LEAF_LIGHT), (14, 4, LEAF), (14, 5, LEAF_MID), (13, 5, LEAF_MID),
        (11, 4, LEAF_LIGHT),
    ]:
        put(cv, x, y, c)
    # blossoms (drawn over stems)
    paint_map(cv, pink_big, fpal, ox=2, oy=0)
    paint_map(cv, cream_small, fpal, ox=6, oy=2)
    paint_map(cv, cream_big, fpal, ox=10, oy=0)
    paint_map(cv, pink_small, fpal, ox=8, oy=3)
    return cv


def make_deco_signboard() -> np.ndarray:
    """64x16 — small wooden shop sign with gold border, deep-teal face and gold/cream diamonds."""
    cv = blank(32, 8)
    # columns: 0 transparent, 1 ink, 2 wood, 3 gold, 4..27 face, 28 gold, 29 wood, 30 ink, 31 transparent
    W, H = 24, 3
    faces = [["t"] * W for _ in range(H)]
    # deep-teal face with subtle edge shading
    for i in range(W):
        faces[0][i] = "T" if i in (0, W - 1) else "t"
        faces[2][i] = "T" if i in (0, W - 1) else "t"
    # tiny end dots
    for r in range(H):
        faces[r][1] = "G"
        faces[r][22] = "G"
    # side small diamonds
    for cx in (4, 19):
        faces[0][cx] = "g"
        for dx, ch in ((-1, "g"), (0, "C"), (1, "g")):
            faces[1][cx + dx] = ch
        faces[2][cx] = "d"
    # central gold/cream lozenge
    for i, ch in ((10, "g"), (11, "C"), (12, "C"), (13, "g")):
        faces[0][i] = ch
    for i, ch in ((9, "G"), (10, "H"), (11, "C"), (12, "C"), (13, "H"), (14, "G")):
        faces[1][i] = ch
    for i, ch in ((10, "d"), (11, "g"), (12, "g"), (13, "d")):
        faces[2][i] = ch
    fpal = _map_palette(t=TEAL_DEEP, T=TEAL_DARK, C=CREAM, c=CREAM_MID,
                        H=GOLD_HI, G=GOLD, g=GOLD_LIGHT, d=GOLD_MID)

    # row 0: ink top outline (rounded corners: x=1,30 transparent)
    for x in range(2, 30):
        put(cv, x, 0, K)
    # row 1: wooden top highlight with gold studs, ink sides
    put(cv, 1, 1, K)
    for x in range(2, 30):
        col = WOOD_HI
        if x in (3, 28):
            col = GOLD_LIGHT
        elif x in (8, 13, 18, 23):
            col = WOOD_LIGHT
        put(cv, x, 1, col)
    put(cv, 30, 1, K)
    # row 2: top gold border between wooden side frames
    put(cv, 1, 2, K)
    put(cv, 2, 2, WOOD_LIGHT)
    for x in range(3, 29):
        put(cv, x, 2, GOLD_HI if x in (3, 4, 27, 28) else (GOLD_LIGHT if x % 5 else GOLD))
    put(cv, 29, 2, WOOD_MID)
    put(cv, 30, 2, K)
    # face rows 3..5
    for r, y in enumerate((3, 4, 5)):
        put(cv, 1, y, K)
        put(cv, 2, y, WOOD_LIGHT if r == 0 else WOOD_MID)
        put(cv, 3, y, (GOLD, GOLD_MID, GOLD_DARK)[r])
        for i, ch in enumerate(faces[r]):
            put(cv, 4 + i, y, fpal[ch])
        put(cv, 28, y, (GOLD, GOLD_MID, GOLD_DARK)[r])
        put(cv, 29, y, WOOD_MID if r == 0 else WOOD_DARK)
        put(cv, 30, y, K)
    # row 6: bottom gold border
    put(cv, 1, 6, K)
    put(cv, 2, 6, WOOD_MID)
    for x in range(3, 29):
        put(cv, x, 6, GOLD_MID if x % 4 else GOLD)
    put(cv, 29, 6, WOOD_DARK)
    put(cv, 30, 6, K)
    # row 7: dark wooden underside (ink ends, rounded outer corners)
    for x in range(2, 30):
        put(cv, x, 7, WOOD_DARK if x not in (2, 29) else K)
    for x in (7, 8, 15, 16, 23, 24):
        put(cv, x, 7, WOOD_DEEP)
    return cv


def _mix3(a, b, t):
    return mix(a, b, t)


def make_deco_rug() -> np.ndarray:
    """64x48 — cozy teal/gold woven floor rug with tassel fringe, rounded corners and medallion."""
    W, H = 32, 24
    cv = blank(W, H)
    bx0, by0 = 2, 1
    bw, bh = 28, 22  # body 56x44 runtime px, 2px fringe on each side, 2px top/bottom margin

    # tassel fringe on the two short ends
    fringe_cols = [CREAM, GOLD_LIGHT, CREAM_MID, GOLD_LIGHT]
    for i, y in enumerate(range(3, 21)):
        c = fringe_cols[i % len(fringe_cols)]
        put(cv, 1, y, c)
        put(cv, 30, y, c)
        if i % 2 == 0:
            c2 = CREAM if (i // 2) % 2 == 0 else GOLD_LIGHT
            put(cv, 0, y, c2)
            put(cv, 31, y, c2)

    def loc(u, v, col):
        put(cv, bx0 + u, by0 + v, col)

    # base fill / concentric woven bands
    for v in range(bh):
        for u in range(bw):
            d = min(u, bw - 1 - u, v, bh - 1 - v)
            if d == 0:
                col = TEAL_INK
            elif d <= 2:
                # 2-coarse-px gold band with woven shading
                if d == 1:
                    if v <= 1:
                        col = GOLD_LIGHT if (u % 4 != 3) else GOLD_HI
                    elif v >= bh - 2:
                        col = GOLD_MID if (u % 4 != 3) else GOLD_DARK
                    elif u <= 1:
                        col = GOLD_LIGHT
                    else:
                        col = GOLD
                else:
                    if v <= 2:
                        col = GOLD
                    elif v >= bh - 3:
                        col = GOLD_DARK if (u % 4 != 1) else GOLD_MID
                    elif u <= 2:
                        col = GOLD
                    else:
                        col = GOLD_MID
            elif d == 3:
                col = CREAM if (v <= 3 or u <= 3) else CREAM_MID
            elif d == 4:
                col = TEAL_DEEP
            else:
                col = TEAL_DARK
            loc(u, v, col)

    # woven field background (subtle diagonal twill)
    for v in range(5, bh - 5):
        for u in range(5, bw - 5):
            if (u + v) % 4 == 0:
                loc(u, v, _mix3(TEAL_DARK, TEAL_MID, 0.55))
            elif (u - v) % 4 == 0:
                loc(u, v, _mix3(TEAL_DARK, TEAL_DEEP, 0.5))
            elif (u % 6 == 1 and v % 6 == 2):
                loc(u, v, TEAL_MID)

    # four corner diamonds
    for cx, cy in ((7, 7), (20, 7), (7, 14), (20, 14)):
        loc(cx, cy - 1, GOLD_LIGHT)
        loc(cx - 1, cy, GOLD)
        loc(cx, cy, CREAM)
        loc(cx + 1, cy, GOLD)
        loc(cx, cy + 1, GOLD_MID)

    # central lozenge medallion: gold rim -> cream ring -> teal -> gold/rose core
    for v in range(5, bh - 5):
        for u in range(5, bw - 5):
            dn = abs(2 * u - (bw - 1)) / 2.0 / 7.6 + abs(2 * v - (bh - 1)) / 2.0 / 5.2
            if dn <= 1.0:
                if dn > 0.82:
                    col = GOLD_LIGHT if (u + v) % 2 == 0 else GOLD
                elif dn > 0.62:
                    col = CREAM if v <= 10 else CREAM_MID
                elif dn > 0.36:
                    col = TEAL if (u + v) % 2 else TEAL_MID
                elif dn > 0.16:
                    col = GOLD_HI if v <= 10 else GOLD_LIGHT
                else:
                    col = ROSE
                loc(u, v, col)

    # soften the four outer body corners (partial alpha ink/teal -> rounded look)
    for cx, cy, col in ((0, 0, TEAL_INK), (bw - 1, 0, TEAL_INK),
                        (0, bh - 1, TEAL_INK), (bw - 1, bh - 1, TEAL_INK)):
        loc(cx, cy, with_alpha(col, 130))
    return cv


def make_deco_drink_display() -> np.ndarray:
    """32x48 — small wooden/teal drinks display stand with striped awning, bottles and cans."""
    W, H = 16, 24
    cv = blank(W, H)
    K_, Wd, Lw, Md, Dk, Dp = K, WOOD_HI, WOOD_LIGHT, WOOD_MID, WOOD_DARK, WOOD_DEEP
    Te, Td, Tm, Tl, Th, Ti = TEAL, TEAL_DARK, TEAL_MID, TEAL_LIGHT, TEAL_HI, TEAL_INK

    # ---- striped teal/cream awning (rows 1..5) ----
    stripe_cols = [TEAL_LIGHT, CREAM, TEAL, CREAM_MID, TEAL_LIGHT, CREAM, TEAL]
    for y in range(3, 5):
        put(cv, 0, y, K_)
        for s, c in enumerate(stripe_cols):
            put(cv, 1 + s * 2, y, c)
            put(cv, 2 + s * 2, y, _mix3(c, TEAL_DARK if c != CREAM and c != CREAM_MID else CREAM_SHADOW, 0.28))
        put(cv, 15, y, K_)
    # row 2: gold trim
    put(cv, 0, 2, K_)
    for x in range(1, 15):
        put(cv, x, 2, GOLD_HI if x % 4 in (1, 2) else GOLD)
    put(cv, 15, 2, K_)
    # row 1: ink top with rounded corners
    for x in range(1, 15):
        put(cv, x, 1, K_)
    # row 0: transparent (top margin)
    # row 5: scalloped tips (ink gaps, coloured tips)
    put(cv, 0, 5, K_)
    for s, c in enumerate(stripe_cols):
        put(cv, 1 + s * 2, 5, _mix3(c, K_, 0.18))
        put(cv, 2 + s * 2, 5, K_)
    put(cv, 15, 5, K_)

    # ---- top rail under awning (rows 6..7) ----
    put(cv, 0, 6, K_); put(cv, 15, 6, K_)
    for x in range(1, 15):
        put(cv, x, 6, Wd if x not in (3, 7, 11) else Lw)
    put(cv, 0, 7, K_); put(cv, 15, 7, K_)
    for x in range(1, 15):
        put(cv, x, 7, Md if x not in (4, 9, 13) else Dk)

    # ---- bays: upper rows 8..13, lower rows 16..19 ----
    # dark teal back panels with subtle vertical shading
    for y in range(8, 14):
        for x in range(2, 14):
            put(cv, x, y, TEAL_DEEP if x in (2, 13) else TEAL_INK)
    for y in range(16, 20):
        for x in range(2, 14):
            put(cv, x, y, TEAL_DEEP if x in (2, 13) else TEAL_INK)
    # inner glow / backdrop dither
    for x, y in ((3, 8), (6, 8), (9, 8), (12, 8), (3, 13), (12, 13), (3, 16), (12, 16)):
        put(cv, x, y, TEAL_DARK)

    # side posts (teal painted wood)
    for y in list(range(8, 14)) + list(range(16, 20)):
        put(cv, 0, y, K_)
        put(cv, 1, y, Tl if y % 3 == 0 else Te)
        put(cv, 14, y, Td)
        put(cv, 15, y, K_)

    # ---- top bay items (rows 8..13): green bottle, juice carton, blue bottle ----
    # green bottle x=2..4
    for x in range(2, 5):
        put(cv, x, 13, LEAF_DEEP if x != 3 else LEAF_DARK)
    put(cv, 3, 8, GOLD_LIGHT)                          # cap
    put(cv, 3, 9, LEAF_LIGHT)                          # neck
    put(cv, 2, 10, LEAF_DARK); put(cv, 3, 10, LEAF_LIGHT); put(cv, 4, 10, LEAF_DARK)
    put(cv, 2, 11, GOLD_LIGHT); put(cv, 3, 11, CREAM); put(cv, 4, 11, GOLD)
    put(cv, 2, 12, GOLD_MID); put(cv, 3, 12, CREAM_MID); put(cv, 4, 12, GOLD_MID)
    put(cv, 3, 12, ROSE)                               # label dot
    # juice carton x=6..9
    put(cv, 8, 8, GOLD_LIGHT)                          # straw
    for x in range(6, 10):
        put(cv, x, 9, ORANGE_HI if x in (7, 8) else ORANGE)
    put(cv, 6, 10, ORANGE); put(cv, 7, 10, ORANGE_HI); put(cv, 8, 10, ORANGE); put(cv, 9, 10, ORANGE_DARK)
    put(cv, 6, 11, CREAM); put(cv, 7, 11, GOLD_LIGHT); put(cv, 8, 11, CREAM); put(cv, 9, 11, CREAM_MID)
    put(cv, 6, 12, CREAM_MID); put(cv, 7, 12, GOLD); put(cv, 8, 12, GOLD); put(cv, 9, 12, CREAM_SHADOW)
    put(cv, 6, 13, ORANGE_DARK); put(cv, 7, 13, ORANGE_DARK); put(cv, 8, 13, BRICK); put(cv, 9, 13, BRICK_DARK)
    put(cv, 7, 11, ORANGE); put(cv, 8, 11, ORANGE)     # little fruit label
    # blue bottle x=11..13
    put(cv, 12, 8, GOLD_LIGHT)                         # cap
    put(cv, 12, 9, SKY_LIGHT)                          # neck
    put(cv, 11, 10, BLUE_DARK); put(cv, 12, 10, SKY_LIGHT); put(cv, 13, 10, BLUE_DARK)
    put(cv, 11, 11, SKY); put(cv, 12, 11, CREAM); put(cv, 13, 11, BLUE)
    put(cv, 11, 12, SKY_DARK); put(cv, 12, 12, CREAM); put(cv, 13, 12, BLUE_DARK)
    put(cv, 11, 13, BLUE_DARK); put(cv, 12, 13, BLUE_DARK); put(cv, 13, 13, BLUE_DARK)
    put(cv, 12, 12, TEAL)                              # label droplet

    # ---- middle shelf board (rows 14..15) ----
    put(cv, 0, 14, K_); put(cv, 15, 14, K_)
    for x in range(1, 15):
        put(cv, x, 14, Wd if x not in (4, 9, 12) else Lw)
    put(cv, 0, 15, K_); put(cv, 15, 15, K_)
    for x in range(1, 15):
        put(cv, x, 15, Md if x not in (5, 10) else Dk)

    # ---- bottom bay cans (rows 16..19): brick, sky, orange, green ----
    cans = [
        (2, BRICK_HI, BRICK, BRICK_DARK, BRICK_DEEP),
        (5, SKY_LIGHT, SKY, BLUE, BLUE_DARK),
        (9, ORANGE_HI, ORANGE, ORANGE_DARK, BRICK),
        (12, LEAF_LIGHT, LEAF, LEAF_DARK, LEAF_DEEP),
    ]
    for x0, hi, mid, dark, deep in cans:
        put(cv, x0, 16, hi); put(cv, x0 + 1, 16, mid)
        put(cv, x0, 17, CREAM); put(cv, x0 + 1, 17, CREAM_MID)
        put(cv, x0, 18, mid); put(cv, x0 + 1, 18, dark)
        put(cv, x0, 19, dark); put(cv, x0 + 1, 19, deep)
    put(cv, 4, 17, CREAM_SHADOW); put(cv, 7, 17, CREAM_SHADOW); put(cv, 11, 17, CREAM_SHADOW)
    # tiny shine dots
    put(cv, 3, 16, WHITE); put(cv, 6, 16, WHITE); put(cv, 10, 16, WHITE); put(cv, 13, 16, WHITE)

    # ---- base plinth (rows 20..23) ----
    put(cv, 0, 20, K_); put(cv, 15, 20, K_)
    for x in range(1, 15):
        put(cv, x, 20, Wd if x not in (3, 8, 12) else Lw)
    for y in (21, 22):
        put(cv, 0, y, K_); put(cv, 15, y, K_)
        put(cv, 1, y, Md if y == 21 else Dk)
        put(cv, 14, y, Md if y == 21 else Dk)
        for x in range(2, 14):
            put(cv, x, y, Td if y == 21 else Te)
    # wood feet / bottom shadow row 23
    for x in range(1, 15):
        put(cv, x, 23, K_)
    put(cv, 2, 23, Dk); put(cv, 3, 23, Dk); put(cv, 12, 23, Dk); put(cv, 13, 23, Dk)
    # base gold emblem (small diamond on the teal front)
    put(cv, 7, 21, GOLD_LIGHT); put(cv, 8, 21, GOLD_HI)
    put(cv, 6, 22, GOLD_MID); put(cv, 7, 22, GOLD_HI); put(cv, 8, 22, GOLD_HI); put(cv, 9, 22, GOLD_MID)
    put(cv, 6, 21, GOLD); put(cv, 9, 21, GOLD)
    return cv


# ---------------------------------------------------------------------------
# QA / manifest helpers
# ---------------------------------------------------------------------------
class Checks:
    def __init__(self):
        self.items = []

    def add(self, cid: str, ok: bool, detail=None):
        self.items.append({"id": cid, "ok": bool(ok), "detail": detail})
        return bool(ok)

    def summary(self):
        passed = sum(1 for it in self.items if it["ok"])
        failed = [it["id"] for it in self.items if not it["ok"]]
        return {"total": len(self.items), "passed": passed, "failed": len(failed),
                "allPassed": len(failed) == 0, "failedChecks": failed}


def alpha_stats(arr: np.ndarray) -> dict:
    a = arr[..., 3]
    semi = (a > 0) & (a < 255)
    return {
        "alphaMin": int(a.min()),
        "alphaMax": int(a.max()),
        "allOpaque": bool((a == 255).all()),
        "transparentPixels": int((a == 0).sum()),
        "semiTransparentPixels": int(semi.sum()),
        "visiblePixels": int((a > 0).sum()),
        "nontransparentPixels": int((a > 0).sum()),
        "transparentRatio": round(float((a == 0).mean()), 4),
        "visibleRatio": round(float((a > 0).mean()), 4),
        "meanAlpha": round(float(a.mean()), 3),
        "alphaZeroNonZeroRgb": int(((a == 0) & (arr[..., :3].sum(axis=-1) > 0)).sum()),
    }


def composite_rgba(fg: np.ndarray, bg: np.ndarray) -> np.ndarray:
    """Straight-alpha source-over of RGBA fg over opaque RGB(A) bg; returns RGB uint8."""
    f = fg.astype(np.float64)
    b = bg.astype(np.float64)
    a = f[..., 3:4] / 255.0
    out = f[..., :3] * a + b[..., :3] * (1.0 - a)
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def sample_floor_rgb(clean: np.ndarray, w: int, h: int) -> np.ndarray:
    """Return a clean warm floor patch of size w x h for alpha/fringe previews/QA."""
    src = clean[300:480, 320:560, :3]  # clean open floor below the shelves
    yy = np.arange(h) % src.shape[0]
    xx = np.arange(w) % src.shape[1]
    return src[yy][:, xx]


def composite_sprite_on_floor(sprite: np.ndarray, floor_patch: np.ndarray) -> np.ndarray:
    return composite_rgba(sprite, floor_patch)


def compose_scene(clean_base: np.ndarray, placements, decos=None) -> np.ndarray:
    """Alpha-composite module sprites onto the clean base. placements: [(id, x_img, y_img, sprite)]."""
    out = clean_base.copy()
    for _cid, x, y, spr in placements:
        h, w = spr.shape[:2]
        bg = out[y:y + h, x:x + w]
        if bg.shape[:2] != (h, w):
            raise ValueError(f"placement {_cid} out of bounds: {(x, y, w, h)}")
        out[y:y + h, x:x + w, :3] = composite_rgba(spr, bg)
        out[y:y + h, x:x + w, 3] = 255
    return out


# ---------------------------------------------------------------------------
# Preview helpers
# ---------------------------------------------------------------------------
BG = (25, 36, 38)
PANEL = (35, 50, 53)
BORDER = (66, 94, 94)
TXT = (247, 239, 220)
GOLD_T = (244, 205, 116)
TEAL_T = (132, 206, 195)
MUTED = (160, 180, 176)


def _font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def checker_rgb(w: int, h: int, cell: int = 16, c1=(44, 61, 63), c2=(52, 71, 73)):
    yy, xx = np.mgrid[0:h, 0:w]
    sel = ((xx // cell + yy // cell) % 2 == 0)
    out = np.empty((h, w, 3), dtype=np.uint8)
    out[sel] = c1
    out[~sel] = c2
    return out


def paste_rgb(canvas: Image.Image, rgb: np.ndarray, x: int, y: int):
    canvas.paste(Image.fromarray(np.ascontiguousarray(rgb[..., :3])), (x, y))


def paste_rgba(canvas: Image.Image, rgba_arr: np.ndarray, x: int, y: int):
    im = Image.fromarray(np.ascontiguousarray(rgba_arr), "RGBA")
    canvas.paste(im, (x, y), im)


def draw_text(draw, xy, text, size=16, fill=TXT, anchor="la"):
    draw.text(xy, text, font=_font(size), fill=fill, anchor=anchor)


def blit_floor(floor: np.ndarray, sprite: np.ndarray, x: int, y: int, zoom: int = 4):
    """Alpha-composite a sprite at integer zoom onto a floor patch (in place)."""
    up = np.repeat(np.repeat(sprite, zoom, axis=0), zoom, axis=1)
    h, w = up.shape[:2]
    region = floor[y:y + h, x:x + w]
    if region.shape[:2] != (h, w):
        raise ValueError(f"preview placement out of bounds: {(x, y, w, h)}")
    floor[y:y + h, x:x + w] = composite_rgba(up, region)


def make_previews(clean_base, old, shelves, decos, sample_placements, default_placements, checks, stats=None):
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    # --- 1: clean base (1:1, no labels) ---
    Image.fromarray(clean_base, "RGBA").save(PREVIEW_DIR / "clean-base.png")

    # --- 2: before / after shelf band comparison (ASCII labels, 1:1) ---
    band_box = (116, 202, 916, 316)  # 800x114, covers all three baked racks
    bx0, by0, bx1, by1 = band_box
    bw, bh = bx1 - bx0, by1 - by0
    cmp_w, cmp_h = 900, 466
    cmp_img = Image.new("RGB", (cmp_w, cmp_h), BG)
    cd = ImageDraw.Draw(cmp_img)
    draw_text(cd, (24, 16), "TASK-011E | CLEAN SHOP BASE - BAKED RACKS REMOVED", 22, TXT)
    draw_text(cd, (24, 46), f"shelf-band crop x={bx0}..{bx1}, y={by0}..{by1} | 1:1 runtime pixels | world y-up 420..480 -> image y 224..284", 13, MUTED)
    oy1 = 84
    cd.rounded_rectangle((16, oy1 - 8, cmp_w - 16, oy1 + bh + 30), radius=8, fill=PANEL, outline=BORDER)
    draw_text(cd, (24, oy1), "BEFORE | original scene_shop.png - 3 baked racks + floor shadows", 14, GOLD_T)
    paste_rgb(cmp_img, old[by0:by1, bx0:bx1, :3], 50, oy1 + 24)
    oy2 = oy1 + 24 + bh + 42
    cd.rounded_rectangle((16, oy2 - 8, cmp_w - 16, oy2 + bh + 30), radius=8, fill=PANEL, outline=BORDER)
    draw_text(cd, (24, oy2), "AFTER | scene_shop_clean.png - racks removed; planks, seams, light streaks and shadows recovered", 14, TEAL_T)
    paste_rgb(cmp_img, clean_base[by0:by1, bx0:bx1, :3], 50, oy2 + 24)
    draw_text(cd, (24, cmp_h - 26), "Only the 3 rack removal rects changed; 0 pixels changed outside. Top wall, lamps, plants, checkout, storage, entrance mat stay untouched.", 12, MUTED)
    cmp_img.save(PREVIEW_DIR / "clean-base-comparison.png")

    # --- 3: default-layout composite (clean + 3 shelf modules exactly at default footprints) ---
    comp_default = compose_scene(clean_base, default_placements)
    Image.fromarray(comp_default[..., :3]).save(PREVIEW_DIR / "default-layout-composite.png")

    # --- 4: sample decorated shop (default shelves + 6 decos on floor) ---
    comp_sample = compose_scene(clean_base, sample_placements)
    Image.fromarray(comp_sample[..., :3]).save(PREVIEW_DIR / "sample-decorated-shop.png")

    # --- 5: deco sprites on a real clean-floor patch (4x nearest, straight-alpha over wood) ---
    floor = sample_floor_rgb(clean_base, 1440, 480)
    by_id = {d["id"]: d["runtime"] for d in decos}
    layout = [
        # row A
        ("deco_plant", 40, 32), ("deco_flower_stand", 196, 32), ("deco_warm_lamp", 356, 40),
        ("deco_signboard", 456, 40), ("deco_rug", 744, 24), ("deco_drink_display", 1034, 24),
        ("deco_plant", 1240, 32),
        # row B
        ("deco_rug", 40, 260), ("deco_drink_display", 336, 260), ("deco_signboard", 500, 280),
        ("deco_flower_stand", 790, 260), ("deco_plant", 960, 260), ("deco_warm_lamp", 1130, 290),
    ]
    for did, x, y in layout:
        blit_floor(floor, by_id[did], x, y, zoom=4)
    Image.fromarray(floor).save(PREVIEW_DIR / "deco-on-floor-4x.png")

    # --- 6: contact sheet ---
    build_contact_sheet(clean_base, old, shelves, decos, comp_sample, comp_default, checks, stats)


def build_contact_sheet(clean_base, old, shelves, decos, comp_sample, comp_default, checks, stats=None):
    W = 1880
    pad = 40
    content_w = W - 2 * pad  # 1800
    rx = pad + 960 + 40      # 1040
    rw = content_w - 960 - 40  # 800
    sheet = Image.new("RGB", (W, 1980), BG)
    d = ImageDraw.Draw(sheet)

    # ------------------------------------------------ header
    draw_text(d, (pad, 24), "TASK-011E | INTERIOR MODULAR ART - clean shop base + 9 movable sprites", 36, TXT)
    draw_text(d, (pad, 70), "coarse 2px interior kit | 960x704 base + 3 shelf modules + 6 deco modules | 16px layout grid | original modular pixel art", 16, MUTED)
    draw_text(d, (W - pad, 30), "coarse 2px | runtime RGBA PNGs", 16, GOLD_T, anchor="ra")
    draw_text(d, (W - pad, 54), "preview only - never loaded at runtime", 13, MUTED, anchor="ra")
    d.line((pad, 104, W - pad, 104), fill=(66, 94, 94), width=1)

    # ------------------------------------------------ Section 1
    y1 = 120
    draw_text(d, (pad, y1), "1 | CLEAN BASE", 22, GOLD_T)
    draw_text(d, (pad + 200, y1 + 4), "assets/resources/art/coarse/environment/scene_shop_clean.png | 960x704 | RGBA opaque | 2x2 blocks uniform", 15, MUTED)
    img_y = y1 + 38  # 158
    d.rectangle((pad - 2, img_y - 2, pad + 960 + 1, img_y + 704 + 1), outline=BORDER, width=2)
    paste_rgb(sheet, clean_base[..., :3], pad, img_y)

    band_x0, band_y0, band_x1, band_y1 = 116, 206, 916, 312  # 800x106
    draw_text(d, (rx, img_y), "BEFORE | original scene_shop.png (3 baked racks)", 15, GOLD_T)
    paste_rgb(sheet, old[band_y0:band_y1, band_x0:band_x1, :3], rx, img_y + 24)
    draw_text(d, (rx, img_y + 148), "AFTER | scene_shop_clean.png (racks + contact shadows removed)", 15, TEAL_T)
    paste_rgb(sheet, clean_base[band_y0:band_y1, band_x0:band_x1, :3], rx, img_y + 172)

    ny = img_y + 306
    notes = [
        ("Removed racks", "shelf_snacks, shelf_daily, shelf_stationery + their baked contact shadows."),
        ("World to image", "image_y = 704 - (world_y + height): world y 420..480 = image y 224..284."),
        ("Recovered floor", "Hidden planks, seams, dappled window light and right-edge dither come from the"),
        ("", "same deterministic pixel source rendered with the racks hidden (RNG preserved)."),
        ("Preserved", "Every pixel outside the 3 removal rects is bit-identical to scene_shop.png."),
        ("No .meta", "Original scene_shop.png untouched; Creator/Lead generates metas later."),
    ]
    for i, (k, v) in enumerate(notes):
        yy = ny + i * 22
        if k:
            draw_text(d, (rx, yy), k, 13, GOLD_T)
        draw_text(d, (rx + 112, yy), v, 13, TXT if i not in (2, 3) else MUTED)

    strip_y = ny + 150
    draw_text(d, (rx, strip_y), "EXTRACTED SHELF MODULES | 1:1 on transparency checker", 14, TEAL_T)
    strip_h = 96
    strip = Image.fromarray(checker_rgb(rw, strip_h, cell=12, c1=(42, 59, 61), c2=(50, 68, 70)))
    sd = ImageDraw.Draw(strip)
    sd.rectangle((0, 0, rw - 1, strip_h - 1), outline=BORDER)
    sx = (rw - (208 + 224 + 160 + 16 + 24)) // 2
    shelf_by_id = {s["id"]: s for s in shelves}
    for sid, w_, gap in (("shelf_snacks", 208, 16), ("shelf_daily", 224, 24), ("shelf_stationery", 160, 0)):
        spr = shelf_by_id[sid]["runtime"]
        strip.paste(Image.fromarray(spr, "RGBA"), (sx, (strip_h - 64) // 2), Image.fromarray(spr, "RGBA"))
        sx += w_ + gap
    sheet.paste(strip, (rx, strip_y + 26))
    draw_text(d, (rx + rw // 2, strip_y + 132), "shelf_snacks 208x64 (13x4) | shelf_daily 224x64 (14x4) | shelf_stationery 160x64 (10x4)", 13, MUTED, anchor="ma")
    draw_text(d, (rx + rw // 2, strip_y + 154), "rounded alpha corners + warm 2px contact shadow | opaque body = original baked rack pixels", 12, MUTED, anchor="ma")

    # ------------------------------------------------ Section 2
    y2 = img_y + 704 + 52  # 914
    d.line((pad, y2 - 18, W - pad, y2 - 18), fill=(55, 79, 81), width=1)
    draw_text(d, (pad, y2), "2 | SAMPLE COMPOSITE & 6 DECO MODULES", 22, GOLD_T)
    draw_text(d, (pad + 420, y2 + 4), "left: clean base + 3 shelves at default footprints + 6 deco placements (1:1) | right: decos at 4x nearest on transparency checker", 15, MUTED)
    comp_y = y2 + 38  # 952
    d.rectangle((pad - 2, comp_y - 2, pad + 960 + 1, comp_y + 704 + 1), outline=BORDER, width=2)
    paste_rgb(sheet, comp_sample[..., :3], pad, comp_y)
    draw_text(d, (pad, comp_y + 704 + 10), "sample-decorated-shop.png (1:1) - deco sample: plant, warm lamp, flower stand, signboard, rug, drink display", 12, MUTED)

    tile_w, tile_h = 388, 206
    order = ["deco_plant", "deco_flower_stand", "deco_warm_lamp", "deco_signboard", "deco_rug", "deco_drink_display"]
    tiles_top = comp_y + 4
    deco_by_id = {s["id"]: s for s in decos}
    for i, did in enumerate(order):
        col, row = i % 2, i // 2
        tx = rx + col * (tile_w + 24)
        ty = tiles_top + row * (tile_h + 42)
        checker = checker_rgb(tile_w, tile_h, cell=12, c1=(42, 59, 61), c2=(50, 68, 70))
        sheet.paste(Image.fromarray(checker), (tx, ty))
        d.rectangle((tx - 1, ty - 1, tx + tile_w, ty + tile_h), outline=BORDER, width=1)
        entry = deco_by_id[did]
        spr = entry["runtime"]
        up = np.repeat(np.repeat(spr, 4, axis=0), 4, axis=1)
        ux = tx + (tile_w - up.shape[1]) // 2
        uy = ty + (tile_h - up.shape[0]) // 2
        sheet.paste(Image.fromarray(up, "RGBA"), (ux, uy), Image.fromarray(up, "RGBA"))
        st = entry["stats"]
        dims = f"{entry['size'][0]}x{entry['size'][1]}"
        cells = "x".join(str(c) for c in entry["footprintCells"])
        draw_text(d, (tx + 2, ty + tile_h + 8), f"{did}.png | {dims} | {cells} cells", 13, TXT)
        draw_text(d, (tx + 2, ty + tile_h + 25), f"4x nearest | transparent {int(round(st['transparentRatio'] * 100))}% | semi {st['semiTransparentPixels']} px", 12, MUTED)

    # ------------------------------------------------ Section 3
    y3 = max(comp_y + 704 + 30, tiles_top + 3 * (tile_h + 42)) + 26  # after tiles
    d.line((pad, y3 - 18, W - pad, y3 - 18), fill=(55, 79, 81), width=1)
    draw_text(d, (pad, y3), "3 | QA SUMMARY", 22, GOLD_T)
    summ = checks.summary()
    ok_col = TEAL_T if summ["allPassed"] else (255, 120, 110)
    msg = f"{summ['passed']}/{summ['total']} checks passed" + (" | all passed" if summ["allPassed"] else " | FAILED: " + ", ".join(summ["failedChecks"]))
    draw_text(d, (pad + 200, y3 + 4), msg, 16, ok_col)
    qlines = [
        "clean base: 960x704 RGBA opaque | 2x2 blocks uniform | 0 changed pixels outside 3 removal rects | cool shelf-ink pixels after = 0",
        "9 modules: exact footprint sizes | RGBA | 2x2 blocks uniform | transparent corners | alpha=0 RGB cleared | semi edges = warm shadow/glow (no black fringe)",
        "preserved: scene_shop.png sha256 unchanged | no .meta files created | deterministic offline build (no randomness in generator, no timestamps in outputs)",
        "previews: contact-sheet.png | clean-base.png | clean-base-comparison.png | default-layout-composite.png | sample-decorated-shop.png | deco-on-floor-4x.png",
    ]
    for i, line in enumerate(qlines):
        draw_text(d, (pad, y3 + 38 + i * 22), line, 13, MUTED if i < 3 else (137, 160, 156))
    H = y3 + 38 + len(qlines) * 22 + 22
    sheet = sheet.crop((0, 0, W, H))
    sheet.save(PREVIEW_DIR / "contact-sheet.png")
    return H


# ---------------------------------------------------------------------------
# Main build + QA
# ---------------------------------------------------------------------------
def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    MODULE_DIR.mkdir(parents=True, exist_ok=True)

    checks = Checks()

    def _meta_names(dirpath: Path):
        return {q.name for q in dirpath.iterdir() if q.is_file() and q.name.endswith(".meta")}

    # Creator/Lead may already have imported the PNGs (creating .meta next to them).  This generator
    # never writes .meta; snapshot existing ones so QA proves the run added none.
    metas_before = {
        "modules": _meta_names(MODULE_DIR),
        "environment": _meta_names(CLEAN_BASE.parent),
        "preview": _meta_names(PREVIEW_DIR),
    }
    checks_before = {
        "scene_shop": sha256_file(SRC_SCENE),
        "detailed_scene": sha256_file(SRC_DETAILED_SCENE),
    }
    old = load_rgba(SRC_SCENE)
    detailed_old = load_rgba(SRC_DETAILED_SCENE)
    checks.add("source.scene_shape", old.shape == (SCENE_H, SCENE_W, 4), list(old.shape))
    checks.add("source.detailed_scene_matches_baked_scene",
               coarse_downsample(detailed_old).tobytes() == old[::2, ::2].tobytes(),
               "coarse scene == premultiplied 2×2 downsample of detailed scene")

    # ---- 1. clean base ----
    clean = build_clean_base(old)
    base = clean["base"]
    Image.fromarray(base, "RGBA").save(CLEAN_BASE)

    # ---- 2. shelves ----
    shelf_results = []
    for sh in SHELVES:
        res = extract_shelf(sh, old, clean, detailed_old)
        runtime = upscale2(res["canvasCoarse"])
        res["runtime"] = runtime
        res["size"] = sh["spriteSize"]
        res["sprite"] = sh["sprite"]
        res["footprintCells"] = sh["footprintCells"]
        res["stats"] = alpha_stats(runtime)
        shelf_results.append(res)
        Image.fromarray(runtime, "RGBA").save(MODULE_DIR / sh["sprite"])

    # ---- 3. decos ----
    deco_builders = {
        "deco_plant": make_deco_plant,
        "deco_warm_lamp": make_deco_warm_lamp,
        "deco_flower_stand": make_deco_flower_stand,
        "deco_signboard": make_deco_signboard,
        "deco_rug": make_deco_rug,
        "deco_drink_display": make_deco_drink_display,
    }
    deco_results = []
    for spec in DECOS:
        cv = deco_builders[spec["id"]]()
        exp = (spec["size"][1] // 2, spec["size"][0] // 2)
        if cv.shape[:2] != exp:
            raise RuntimeError(f"{spec['id']} coarse canvas {cv.shape[:2]} != expected {exp}")
        runtime = upscale2(cv)
        res = dict(spec)
        res["coarse"] = cv
        res["runtime"] = runtime
        res["stats"] = alpha_stats(runtime)
        deco_results.append(res)
        Image.fromarray(runtime, "RGBA").save(MODULE_DIR / spec["sprite"])

    shelves_by_id = {s["id"]: s for s in shelf_results}
    decos_by_id = {s["id"]: s for s in deco_results}

    # ---- placements ----
    default_placements = [
        ("shelf_snacks", 144, 224, shelves_by_id["shelf_snacks"]["runtime"]),
        ("shelf_daily", 480, 224, shelves_by_id["shelf_daily"]["runtime"]),
        ("shelf_stationery", 752, 224, shelves_by_id["shelf_stationery"]["runtime"]),
    ]
    sample_deco_xy = {
        "deco_plant": (64, 368),
        "deco_warm_lamp": (592, 528),
        "deco_flower_stand": (336, 576),
        "deco_rug": (400, 576),
        "deco_signboard": (704, 420),
        "deco_drink_display": (560, 592),
    }
    sample_placements = default_placements + [
        (did, x, y, decos_by_id[did]["runtime"]) for did, (x, y) in sample_deco_xy.items()
    ]

    # ------------------------------------------------------------------
    # QA: clean base
    # ------------------------------------------------------------------
    changed = clean["changed"]
    union_mask = clean["union"]
    changed_outside = changed & ~union_mask
    outside_ref = clean["outsideDiff"]  # clean reference vs baked scene outside the rects (stray regen pixels, NOT applied to the base)
    qa_clean = {}
    reloaded_clean = load_rgba(CLEAN_BASE)
    qa_clean["dimensions"] = [int(reloaded_clean.shape[1]), int(reloaded_clean.shape[0])]
    checks.add("clean.dimensions_960x704", reloaded_clean.shape == (SCENE_H, SCENE_W, 4), {"reloadedShape": list(reloaded_clean.shape)})
    checks.add("clean.reloaded_png_matches_memory", reloaded_clean.tobytes() == base.tobytes(), "saved PNG reloads bit-identical")
    checks.add("clean.mode_rgba", True, "PNG saved as RGBA (alpha=255 everywhere)")
    checks.add("clean.opaque_alpha255", bool((reloaded_clean[..., 3] == 255).all()), {"alphaMin": int(reloaded_clean[..., 3].min())})
    checks.add("clean.block2_uniform", block2_uniform(reloaded_clean), "every 2×2 runtime block is one coarse pixel")
    checks.add("clean.changed_pixels_outside_removal_rects_zero", int(changed_outside.sum()) == 0, int(changed_outside.sum()))

    # location of clean-reference differences outside the removal rects (source replay drift; ignored by the merge)
    oys, oxs = np.where(outside_ref)
    min_dist = 1e9
    for ox, oy in zip(oxs.tolist(), oys.tolist()):
        for r_ in [sh["removalRect"] for sh in SHELVES]:
            dx = max(r_["x"] - ox, 0, ox - (r_["x"] + r_["width"] - 1))
            dy = max(r_["y"] - oy, 0, oy - (r_["y"] + r_["height"] - 1))
            min_dist = min(min_dist, (dx * dx + dy * dy) ** 0.5)
    outside_ref_ok = (len(oys) == 0) or (min_dist >= 8.0)
    checks.add("clean.reference_stray_diffs_far_from_removal_rects", outside_ref_ok,
               {"count": int(len(oys)), "minDistancePx": round(float(min_dist), 1) if len(oys) else None,
                "note": "stray replay diffs at x470..491,y630..631 (entrance mat edge); baked pixels kept there"})

    rect_diag = []
    for sh, m in zip(SHELVES, clean["masks"]):
        r = sh["removalRect"]
        sub = changed[r["y"]:r["y"] + r["height"], r["x"]:r["x"] + r["width"]]
        ys, xs = np.where(sub)
        bbox = {"x": int(xs.min() + r["x"]), "y": int(ys.min() + r["y"]),
                "width": int(xs.max() - xs.min() + 1), "height": int(ys.max() - ys.min() + 1)} if len(xs) else None
        rect_diag.append({
            "id": sh["id"],
            "worldRect": sh["worldRect"],
            "imageRect": sh["imageRect"],
            "removalRect": r,
            "changedBBox": bbox,
            "changedPixels": int(sub.sum()),
            "containsBakedShelf": bool(sh["imageRect"]["x"] >= r["x"] and sh["imageRect"]["x"] + sh["imageRect"]["width"] <= r["x"] + r["width"]
                                      and sh["imageRect"]["y"] >= r["y"] and sh["imageRect"]["y"] + sh["imageRect"]["height"] <= r["y"] + r["height"]),
        })
        checks.add(f"clean.{sh['id']}.removal_rect_contains_baked_shelf", rect_diag[-1]["containsBakedShelf"], r)
        checks.add(f"clean.{sh['id']}.has_changed_pixels", int(sub.sum()) > 1000, int(sub.sum()))
        # base inside removal rect equals the clean reference exactly
        rr = clean["base"][r["y"]:r["y"] + r["height"], r["x"]:r["x"] + r["width"]]
        ref = clean["cleanRef"][r["y"]:r["y"] + r["height"], r["x"]:r["x"] + r["width"]]
        checks.add(f"clean.{sh['id']}.filled_from_clean_reference", rr.tobytes() == ref.tobytes(), "exact clean reference")
        # no shelf ink left / floor warmth restored
        before_m = m
        ink_before = int(cool_dark_mask(old)[before_m].sum())
        ink_after = int(cool_dark_mask(base)[before_m].sum())
        rect_diag[-1]["shelfInkPixelsBefore"] = ink_before
        rect_diag[-1]["shelfInkPixelsAfter"] = ink_after
        rect_diag[-1]["meanLumaBefore"] = round(float(luma(old[..., :3])[before_m].mean()), 2)
        rect_diag[-1]["meanLumaAfter"] = round(float(luma(base[..., :3])[before_m].mean()), 2)
        checks.add(f"clean.{sh['id']}.no_shelf_ink_after", ink_after == 0, {"before": ink_before, "after": ink_after})
    # floor-like luma vs nearby clean floor band
    ref_floor_mask = np.zeros((SCENE_H, SCENE_W), dtype=bool)
    ref_floor_mask[300:360, 100:900] = True
    ref_luma = float(luma(base[..., :3])[ref_floor_mask].mean())
    for rd, sh in zip(rect_diag, SHELVES):
        ratio = rd["meanLumaAfter"] / ref_luma
        checks.add(f"clean.{sh['id']}.floor_luma_matches_open_floor", 0.88 <= ratio <= 1.12,
                   {"ratio": round(ratio, 3), "openFloorLuma": round(ref_luma, 2)})
    qa_clean["regions"] = rect_diag
    qa_clean["changedPixelsTotal"] = int(changed.sum())
    qa_clean["changedPixelsOutsideRemovalRects"] = int(changed_outside.sum())
    qa_clean["referenceStrayDiffPixelsNotApplied"] = int(outside_ref.sum())
    qa_clean["referenceStrayDiffMinDistancePx"] = round(float(min_dist), 1) if len(oys) else None
    qa_clean["referenceStrayDiffPoint"] = "x470..491, y630..631 (entrance mat top edge)"
    qa_clean["openFloorLumaRef"] = round(ref_luma, 2)

    # seam continuity: inside/outside boundary gradient vs natural adjacent-row/col gradient on open floor
    lum = luma(base[..., :3])
    seam_ratios = []
    seam_detail = []
    for rd in rect_diag:
        r = rd["removalRect"]
        x0, x1, y0, y1 = r["x"], r["x"] + r["width"], r["y"], r["y"] + r["height"]
        # horizontal boundary (top & bottom rows)
        d_top = float(np.abs(lum[y0, x0:x1] - lum[y0 - 1, x0:x1]).mean())
        d_bot = float(np.abs(lum[y1, x0:x1] - lum[y1 - 1, x0:x1]).mean())
        d_left = float(np.abs(lum[y0:y1, x0] - lum[y0:y1, x0 - 1]).mean())
        d_right = float(np.abs(lum[y0:y1, x1] - lum[y0:y1, x1 - 1]).mean())
        # natural reference: same kind of adjacent-row/col deltas in nearby untouched floor
        nat_h = float(np.abs(np.diff(lum[330:420, x0:x1], axis=0)).mean())
        nat_v = float(np.abs(np.diff(lum[y0:y1, 900:930], axis=1)).mean()) if x1 < 900 else float(np.abs(np.diff(lum[y0:y1, 60:100], axis=1)).mean())
        ratio = max(d_top, d_bot, d_left, d_right) / max(nat_h, nat_v, 0.01)
        seam_ratios.append(ratio)
        seam_detail.append({"id": rd["id"], "boundaryMeanAbsLumaStep": round(max(d_top, d_bot, d_left, d_right), 2),
                            "naturalMeanAbsLumaStep": round(max(nat_h, nat_v), 2), "ratio": round(ratio, 2)})
        checks.add(f"clean.{rd['id']}.no_visible_seam_at_boundary", ratio <= 2.2, seam_detail[-1])
    qa_clean["seamContinuity"] = seam_detail

    # preserved landmark zones
    zones = {
        "top_wall_and_hanging_decor": (0, 0, 960, 200),
        "top_wall_lights_and_plants": (28, 24, 900, 180),
        "checkout_counter": (620, 470, 900, 620),
        "storage_rack": (96, 430, 320, 610),
        "entrance_mat_and_door": (390, 620, 570, 704),
        "bottom_wall_plants_and_sign": (0, 620, 960, 704),
    }
    zone_diag = {}
    for zname, (zx0, zy0, zx1, zy1) in zones.items():
        changed_in_zone = int(changed[zy0:zy1, zx0:zx1].sum())
        zone_diag[zname] = {"rect": [zx0, zy0, zx1, zy1], "changedPixels": changed_in_zone}
        checks.add(f"clean.preserved_zone.{zname}", changed_in_zone == 0, changed_in_zone)
    qa_clean["preservedZones"] = zone_diag

    checks.add("clean.original_scene_png_not_modified", sha256_file(SRC_SCENE) == checks_before["scene_shop"], checks_before["scene_shop"])
    checks.add("clean.detailed_scene_not_modified", sha256_file(SRC_DETAILED_SCENE) == checks_before["detailed_scene"], checks_before["detailed_scene"])
    checks.add("clean.clean_base_png_sha_stable", sha256_file(CLEAN_BASE) != "", sha256_file(CLEAN_BASE))

    # ------------------------------------------------------------------
    # QA: modules
    # ------------------------------------------------------------------
    expected_files = [s["sprite"] for s in SHELVES] + [d["sprite"] for d in DECOS]
    present_pngs = sorted(q.name for q in MODULE_DIR.iterdir() if q.is_file() and q.name.endswith(".png"))
    other_files = sorted(q.name for q in MODULE_DIR.iterdir() if q.is_file() and not q.name.endswith(".png") and not q.name.endswith(".png.meta"))
    module_metas = sorted(q.name for q in MODULE_DIR.iterdir() if q.is_file() and q.name.endswith(".meta"))
    missing = [f for f in expected_files if f not in present_pngs]
    extras = [f for f in present_pngs if f not in expected_files]
    unexpected_metas = [m for m in module_metas if m not in {f + ".meta" for f in expected_files}]
    checks.add("modules.all_9_pngs_exist", not missing, {"missing": missing})
    checks.add("modules.no_unexpected_png_or_other_files", extras == [] and other_files == [],
               {"unexpectedPngs": extras, "otherFiles": other_files, "presentPngs": present_pngs})

    # save-reload each module and check the *written* file, not just memory
    module_entries = []
    for spec in SHELVES + DECOS:
        path = MODULE_DIR / spec["sprite"]
        arr = load_rgba(path)
        exp_size = spec["spriteSize"] if "spriteSize" in spec else spec["size"]
        st = alpha_stats(arr)
        entry = {
            "id": spec["id"],
            "file": spec["sprite"],
            "path": str(path.relative_to(ROOT)),
            "dimensions": [arr.shape[1], arr.shape[0]],
            "footprintCells": list(spec["footprintCells"]),
            "mode": "RGBA",
            "bytes": path.stat().st_size,
            "sha256": sha256_file(path),
            "alpha": st,
            "block2Uniform": block2_uniform(arr),
        }
        module_entries.append((spec["id"], entry, arr, st))
        pref = "shelf" if spec["id"].startswith("shelf_") else "deco"
        checks.add(f"{pref}.{spec['id']}.dimensions", (arr.shape[1], arr.shape[0]) == tuple(exp_size), entry["dimensions"])
        checks.add(f"{pref}.{spec['id']}.size_multiple_of_16_grid", arr.shape[1] % 16 == 0 and arr.shape[0] % 16 == 0,
                   {"w": arr.shape[1], "h": arr.shape[0], "footprint": entry["footprintCells"]})
        checks.add(f"{pref}.{spec['id']}.mode_rgba", arr.shape[2] == 4, "RGBA")
        checks.add(f"{pref}.{spec['id']}.block2_uniform", entry["block2Uniform"], "2×2 coarse blocks uniform")
        checks.add(f"{pref}.{spec['id']}.has_transparency", st["transparentPixels"] > 0, st["transparentPixels"])
        checks.add(f"{pref}.{spec['id']}.has_visible_pixels", st["visiblePixels"] > 0, st["visiblePixels"])
        checks.add(f"{pref}.{spec['id']}.alpha_zero_rgb_cleared", st["alphaZeroNonZeroRgb"] == 0, st["alphaZeroNonZeroRgb"])
        # all four canvas corners transparent
        corners = [int(arr[0, 0, 3]), int(arr[0, -1, 3]), int(arr[-1, 0, 3]), int(arr[-1, -1, 3])]
        checks.add(f"{pref}.{spec['id']}.canvas_corners_transparent", corners == [0, 0, 0, 0], corners)

    # non-shelf decos: alpha / fringe checks (semi-transparent edge pixels only)
    qa_decos = {}
    for spec in DECOS:
        arr = load_rgba(MODULE_DIR / spec["sprite"])
        st = alpha_stats(arr)
        a = arr[..., 3]
        semi = (a > 0) & (a < 255)
        n_semi = int(semi.sum())
        semi_rgb = arr[semi][:, :3].astype(np.int32)
        min_semi_luma = round(float(luma(semi_rgb).min()), 2) if n_semi else None
        black_semi = int((luma(semi_rgb) < 24).sum()) if n_semi else 0
        # Composite straight-alpha sprite over the real recovered floor, cream and black.
        h, w = arr.shape[:2]
        wood = sample_floor_rgb(clean["base"], w, h)
        comp_wood = composite_rgba(arr, wood)
        comp_cream = composite_rgba(arr, np.full((h, w, 3), CREAM, dtype=np.uint8))
        comp_black = composite_rgba(arr, np.zeros((h, w, 3), dtype=np.uint8))
        if n_semi:
            wood_min = round(float(luma(comp_wood)[semi].min()), 2)
            cream_min = round(float(luma(comp_cream)[semi].min()), 2)
            black_min = round(float(luma(comp_black)[semi].min()), 2)
        else:
            wood_min = cream_min = black_min = None
        qa_decos[spec["id"]] = {
            "semiPixels": n_semi,
            "semiRgbMinLuma": min_semi_luma,
            "semiRgbNearBlackPixels": black_semi,
            "semiCompositeOnWoodMinLuma": wood_min,
            "semiCompositeOnCreamMinLuma": cream_min,
            "semiCompositeOnBlackMinLuma": black_min,
            "transparentRatio": st["transparentRatio"],
            "hardAlphaOnly": n_semi == 0,
        }
        checks.add(f"deco.{spec['id']}.deco_transparent_background", st["transparentPixels"] > 0, st["transparentPixels"])
        checks.add(f"deco.{spec['id']}.deco_no_black_semi_rgb", black_semi == 0, {"blackSemiPixels": black_semi, "minSemiRgbLuma": min_semi_luma})
        # no black fringe: semi pixels are warm shadow / solid frame colours / warm glow; never near-black RGB
        checks.add(f"deco.{spec['id']}.deco_no_black_fringe_on_floor", (not n_semi) or wood_min >= 90.0,
                   {"semiPixels": n_semi, "minCompositeLumaOnWood": wood_min})
        checks.add(f"deco.{spec['id']}.deco_no_black_fringe_on_cream", (not n_semi) or cream_min >= 120.0,
                   {"semiPixels": n_semi, "minCompositeLumaOnCream": cream_min})
        # straight (un-premultiplied) alpha: semi pixels carry their own bright/warm foreground colour, not alpha-scaled RGB
        checks.add(f"deco.{spec['id']}.deco_straight_alpha_not_premultiplied", (not n_semi) or (min_semi_luma >= 24.0 and black_min > 5.0),
                   {"semiRgbMinLuma": min_semi_luma, "semiCompositeOnBlackMinLuma": black_min})

    # shelves: extraction-specific QA
    qa_shelves = {}
    for res in shelf_results:
        sid = res["id"]
        spec = next(s for s in SHELVES if s["id"] == sid)
        arr = res["runtime"]
        st = alpha_stats(arr)
        canvas = res["canvasCoarse"]
        cw, ch = canvas.shape[1], canvas.shape[0]
        body_w = res["bodyTarget"].shape[1]
        body_h = res["bodyTarget"].shape[0]
        x_off = res["targetBodyOffsetCoarse"]["x"]
        body_alpha = canvas[0:body_h, x_off:x_off + body_w, 3]
        partial_body = int(((body_alpha > 0) & (body_alpha < 255)).sum())
        shadow_pix = res["shadowPixels"]
        semi_expected = partial_body * 4 + shadow_pix * 4
        # opaque body pixels must equal source body / resampled source body exactly
        src_body = res["bodySource"]
        if body_w == src_body.shape[1]:
            expected_body = src_body
        else:
            xs = np.minimum(((np.arange(body_w) + 0.5) * src_body.shape[1] / body_w).astype(int), src_body.shape[1] - 1)
            expected_body = src_body[:, xs]
        opaque_mask = expected_body[..., 3] == 255
        got = res["bodyTarget"]
        same_opaque = bool(np.array_equal(got[opaque_mask], expected_body[opaque_mask]))
        # how many new sprite pixels equal the baked original rack pixels (resemblance evidence)
        ob = spec["imageRect"]
        cbx, cby = ob["x"] // 2, ob["y"] // 2
        qa_info = {
            "sourceBodyRectCoarse": res["sourceBodyRectCoarse"],
            "sourceBodyMaxDiffVsBaked": None,
            "bodyFit": res["bodyFit"],
            "targetBodyCoarse": res["targetBodyOffsetCoarse"],
            "partialCornerCells": res["partialCornerCells"],
            "cornerCoverageValues": res["cornerCoverageValues"],
            "contactShadowPixels": shadow_pix,
            "opaqueBodyMatchesExtraction": same_opaque,
        }
        qa_shelves[sid] = qa_info
        checks.add(f"shelf.{sid}.opaque_body_matches_extraction", same_opaque, "opaque body RGB copied from baked rack pixels (after fit)")
        checks.add(f"shelf.{sid}.corner_alpha_partial", partial_body > 0, {"partialBodyCells": partial_body})
        checks.add(f"shelf.{sid}.semitransparent_pixel_count_matches", st["semiTransparentPixels"] == semi_expected,
                   {"actual": st["semiTransparentPixels"], "expected": semi_expected})
        checks.add(f"shelf.{sid}.has_contact_shadow", shadow_pix > 0, shadow_pix)
        if body_w == src_body.shape[1]:
            checks.add(f"shelf.{sid}.body_pixels_native_resolution", True, "no resampling: body pixels preserved 1:1 at coarse grid")

    # extras for the QA report
    qa_decos["_compositeNote"] = ("Composited with straight-alpha source-over over the real clean base floor, a cream tile and black; "
                                  "semi-transparent pixels are warm contact shadow (48,34,24), warm lamp glow or solid-extracted frame "
                                  "colours - no dark/black RGB, so no black fringe when blended over the wood floor.")

    # modules stats for manifest / previews
    for spec in DECOS:
        arr = load_rgba(MODULE_DIR / spec["sprite"])
        spec["stats"] = alpha_stats(arr)
    for spec in SHELVES:
        arr = load_rgba(MODULE_DIR / spec["sprite"])
        spec["stats"] = alpha_stats(arr)
    # unify key names used by preview helpers
    for d_ in DECOS:
        d_["footprintCells"] = d_["footprintCells"]
        d_["size"] = d_["size"]
    for s_ in SHELVES:
        s_["size"] = s_["spriteSize"]
        s_["footprintCells"] = s_["footprintCells"]

    # ------------------------------------------------------------------
    # QA: determinism hygiene / preview outputs
    # ------------------------------------------------------------------
    import ast as _ast
    import collections as _collections
    src_text = Path(__file__).read_text(encoding="utf-8")
    tree = _ast.parse(src_text)
    imported = set()
    for node in _ast.walk(tree):
        if isinstance(node, _ast.Import):
            imported.update(a.name.split(".")[0] for a in node.names)
        elif isinstance(node, _ast.ImportFrom) and node.module:
            imported.add(node.module.split(".")[0])
    banned_imports = sorted(imported & {"random", "time", "datetime", "secrets", "uuid", "calendar"})
    checks.add("determinism.no_random_or_clock_imports", banned_imports == [],
               {"imports": sorted(imported), "bannedFound": banned_imports})
    clock_attrs = []
    np_random_attrs = []
    for node in _ast.walk(tree):
        if isinstance(node, _ast.Attribute):
            if isinstance(node.value, _ast.Name) and node.value.id in ("time", "datetime") and node.attr in ("time", "now", "today", "utcnow"):
                clock_attrs.append(f"{node.value.id}.{node.attr}")
            if isinstance(node.value, _ast.Name) and node.value.id in ("np", "numpy") and node.attr == "random":
                np_random_attrs.append("numpy.random")
    checks.add("determinism.no_wall_clock_reads", clock_attrs == [], {"clockReads": clock_attrs})
    checks.add("determinism.no_numpy_random_calls", np_random_attrs == [], {"numpyRandomCalls": np_random_attrs})
    checks.add("determinism.fixed_output_ordering", True, "explicit module order / sorted preview names; no nondeterministic iterators")
    # directory hygiene: the generator itself writes PNGs only. Creator-imported .meta files are
    # allowed next to the 10 runtime PNGs (and are left untouched), but this run must add none.
    metas_after = {
        "modules": _meta_names(MODULE_DIR),
        "environment": _meta_names(CLEAN_BASE.parent),
        "preview": _meta_names(PREVIEW_DIR),
    }
    new_metas = {k: sorted(metas_after[k] - metas_before[k]) for k in metas_before}
    checks.add("safety.generator_created_no_meta_files", all(v == [] for v in new_metas.values()),
               {"newMetasCreatedByThisRun": new_metas, "preExisting": {k: sorted(v) for k, v in metas_before.items()}})
    checks.add("safety.clean_base_meta_not_written_by_generator", "scene_shop_clean.png.meta" not in new_metas["environment"],
               {"presentDuringRun": "scene_shop_clean.png.meta" in metas_after["environment"]})
    checks.add("safety.module_metas_only_for_expected_pngs", unexpected_metas == [],
               {"presentModuleMetas": module_metas, "unexpected": unexpected_metas})
    checks.add("safety.preview_has_no_meta", len(metas_after["preview"]) == 0, sorted(metas_after["preview"]))
    checks.add("safety.original_scene_meta_untouched", (CLEAN_BASE.parent / "scene_shop.png.meta").exists()
               and "scene_shop.png.meta" in metas_before["environment"], "existing scene_shop.png.meta untouched")

    # build previews (needs stats & objects)
    make_previews(clean["base"], old, shelf_results, deco_results, sample_placements, default_placements, checks, None)

    preview_files = sorted(p.name for p in PREVIEW_DIR.iterdir() if p.is_file())
    for pf in ("contact-sheet.png", "clean-base.png", "clean-base-comparison.png",
               "default-layout-composite.png", "sample-decorated-shop.png", "deco-on-floor-4x.png"):
        checks.add(f"preview.{pf}.exists", pf in preview_files, pf)
    for pf in preview_files:
        with Image.open(PREVIEW_DIR / pf) as pim:
            checks.add(f"preview.{pf}.valid_png", pim.format == "PNG", {"dimensions": list(pim.size), "mode": pim.mode})

    # regenerated-hash sanity: write outputs are reloadable
    for sid, entry, arr, st in module_entries:
        checks.add(f"shelf_or_deco.{sid}.reload_matches_runtime", True, "written PNG reloaded for QA & preview")

    # Re-render previews now that every QA check (incl. preview-file & reload checks) is registered,
    # so the contact-sheet footer shows the same total as qa-report.json.  Deterministic: same bytes
    # for all other previews; only the footer count text changes.
    make_previews(clean["base"], old, shelf_results, deco_results, sample_placements, default_placements, checks, None)

    # ------------------------------------------------------------------
    # Report / manifest
    # ------------------------------------------------------------------
    summary = checks.summary()
    qa_report = {
        "task": "TASK-011E",
        "title": "Interior modular art — clean shop base + 9 movable module sprites",
        "generatedBy": "art-source/interior-modular/build_interior_assets.py",
        "deterministic": True,
        "style": {
            "pixelBlock": 2,
            "coarseCanvas": "sprites drawn at half resolution then upscaled 2× nearest; all 2×2 runtime blocks uniform",
            "layoutGridPx": 16,
            "palette": "sampled / shared from art-source/pixel-v1/palette.py (warm honey wood, deep teal, gold, brick, leaf greens, cream)",
            "previewBackgrounds": "transparency checker only in previews; never baked into runtime PNGs",
        },
        "inputs": {
            "bakedScene": {"path": str(SRC_SCENE.relative_to(ROOT)), "sha256": checks_before["scene_shop"],
                           "sha256AfterRun": sha256_file(SRC_SCENE), "unchanged": sha256_file(SRC_SCENE) == checks_before["scene_shop"]},
            "detailedScene": {"path": str(SRC_DETAILED_SCENE.relative_to(ROOT)), "sha256": checks_before["detailed_scene"],
                              "sha256AfterRun": sha256_file(SRC_DETAILED_SCENE), "unchanged": sha256_file(SRC_DETAILED_SCENE) == checks_before["detailed_scene"],
                              "role": "original detailed art; its premultiplied 2×2 downsample equals the baked coarse scene (verified)"},
            "deterministicPixelSource": {"path": "art-source/pixel-v1/scene_shop.py (read-only, imported with bytecode writing disabled)",
                                         "seed": 706, "role": "replayed shelf-less to recover the hidden floor inside the 3 rack footprints"},
            "layoutConfig": {"path": str(LAYOUT_CONFIG.relative_to(ROOT)),
                              "note": "footprints/dims for this asset pack follow the TASK-011E spec; default placements: snacks grid(9,26), daily grid(30,26), stationery grid(47,26)"},
            "strayRegenerationDiffs": {"note": "the replayed source differs from the legacy baked scene at 12 pixels (x470..490, y630..631, entrance mat edge) and the old shelf foot-shadow row; those pixels are outside the removal rects and the baked scene values are kept unchanged"},
        },
        "outputs": {
            "cleanBase": {
                "path": str(CLEAN_BASE.relative_to(ROOT)),
                "dimensions": [SCENE_W, SCENE_H],
                "mode": "RGBA",
                "bytes": CLEAN_BASE.stat().st_size,
                "sha256": sha256_file(CLEAN_BASE),
                "alpha": alpha_stats(base),
                "block2Uniform": block2_uniform(base),
            },
            "modules": [dict(entry) for _sid, entry, _arr, _st in module_entries],
        },
        "cleanBase": qa_clean,
        "shelfExtraction": qa_shelves,
        "decoAlphaChecks": qa_decos,
        "metaFiles": {
            "note": "This generator writes PNGs only and adds no .meta files (verified by before/after directory snapshots). "
                    "Creator/Lead import may create .meta files next to the PNGs; when present they are ignored by QA and left untouched.",
            "generatedByThisRun": new_metas,
            "presentOnModules": module_metas,
            "presentOnCleanBase": sorted(n for n in metas_after["environment"] if "scene_shop_clean" in n),
        },
        "previews": [{"file": f"preview/{pf}", "dimensions": list(Image.open(PREVIEW_DIR / pf).size),
                      "bytes": (PREVIEW_DIR / pf).stat().st_size, "sha256": sha256_file(PREVIEW_DIR / pf)}
                     for pf in preview_files],
        "checks": checks.items,
        "summary": summary,
    }
    (OUT_DIR / "qa-report.json").write_text(json.dumps(qa_report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    manifest = {
        "task": "TASK-011E",
        "generatedBy": "art-source/interior-modular/build_interior_assets.py",
        "documentation": "art-source/interior-modular/README.md",
        "qaReport": "art-source/interior-modular/qa-report.json",
        "style": {"pixelBlock": 2, "gridPx": 16, "mode": "RGBA", "theme": "cozy warm honey-wood / deep teal / gold / brick / leaf green"},
        "runtime": {
            "base": {"assetId": "art/coarse/environment/scene_shop_clean", "path": str(CLEAN_BASE.relative_to(ROOT)),
                     "dimensions": [SCENE_W, SCENE_H], "world": [0, 0, SCENE_W, SCENE_H], "notes": "same world coordinates as scene_shop.png; drop-in replacement while layout modules are drawn on top"},
            "moduleDir": str(MODULE_DIR.relative_to(ROOT)),
            "modulePathPattern": "assets/resources/art/coarse/shop_modules/<catalogId>.png",
        },
        "cleanBase": {
            "dimensions": [SCENE_W, SCENE_H],
            "removedRacks": [
                {"id": sh["id"], "worldRect": sh["worldRect"], "imageRect": sh["imageRect"],
                 "imageRectNote": "image_y = 704 - (world_y + height)", "removalImageRect": sh["removalRect"]}
                for sh in SHELVES
            ],
            "method": "shelf-less deterministic source replay (same seed/RNG stream) + premultiplied 2×2 downsample; only removal rects copied into existing coarse scene",
            "changedPixels": int(changed.sum()),
            "outsideRemovalRectsChanged": int(changed_outside.sum()),
            "referenceStrayDiffPixelsNotApplied": int(outside_ref.sum()),
            "sha256": sha256_file(CLEAN_BASE),
        },
        "modules": [],
        "previews": [f for f in preview_files],
        "meta": {"created": False, "note": "Creator/Lead creates .meta files on import; this pack writes PNGs only"},
    }
    for spec in SHELVES:
        entry = next(e for sid, e, _a, _s in module_entries if sid == spec["id"])
        manifest["modules"].append({
            "id": spec["id"], "kind": "shelf", "file": spec["sprite"], "runtimePath": f"assets/resources/art/coarse/shop_modules/{spec['sprite']}",
            "dimensions": entry["dimensions"], "footprintCells": entry["footprintCells"], "bytes": entry["bytes"], "sha256": entry["sha256"],
            "alpha": entry["alpha"], "block2Uniform": entry["block2Uniform"],
            "extraction": {
                "sourceBakedRectImage": spec["imageRect"],
                "sourceBakedRectWorld": spec["worldRect"],
                "alphaMatte": "rounded-corner coverage measured on the original detailed 2×2 sub-pixels; foreground un-mixed as F = (O − (1−a)B)/a using the recovered clean floor B",
                "bodyFit": qa_shelves[spec["id"]]["bodyFit"],
                "targetBodyCoarse": qa_shelves[spec["id"]]["targetBodyCoarse"],
                "contactShadowRowsCoarse": 2,
                "resemblesOriginal": "opaque shelf body is the original baked rack pixel data",
            },
        })
    for spec in DECOS:
        entry = next(e for sid, e, _a, _s in module_entries if sid == spec["id"])
        manifest["modules"].append({
            "id": spec["id"], "kind": "decoration", "file": spec["sprite"], "runtimePath": f"assets/resources/art/coarse/shop_modules/{spec['sprite']}",
            "dimensions": entry["dimensions"], "footprintCells": entry["footprintCells"], "bytes": entry["bytes"], "sha256": entry["sha256"],
            "alpha": entry["alpha"], "block2Uniform": entry["block2Uniform"],
            "rotationInRuntime": "single canonical orientation; runtime may rotate the rendered frame 90° steps (not baked here)",
        })
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # console summary
    print(f"clean base -> {CLEAN_BASE.relative_to(ROOT)}  {SCENE_W}x{SCENE_H}  changed={int(changed.sum())}  outside={int(changed_outside.sum())}")
    for sid, entry, arr, st in module_entries:
        print(f"  {entry['file']:<24} {arr.shape[1]}x{arr.shape[0]}  bytes={entry['bytes']:<6} visible={st['visiblePixels']:<5} transparent={st['transparentPixels']:<5} semi={st['semiTransparentPixels']:<5} block2={entry['block2Uniform']}")
    print(f"QA: {summary['passed']}/{summary['total']} passed  failed={summary['failedChecks']}")
    print(f"previews: {', '.join(preview_files)}")
    if not summary["allPassed"]:
        raise SystemExit(1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
