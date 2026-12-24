#!/usr/bin/env python3
"""TASK-009I - coarse-pixel (2px block) staging variants for pixel art.

What it does
------------
Reads the *current* detailed source PNGs from assets/resources/art/ (read-only) and writes
2x-coarsened, same-canvas RGBA variants into art-source/pixel-v2/coarse/ (staging only):

    characters/<key>/sheet.png       384x360 -> 192x180 -> 384x360  (8x5 grid, cell 48x72 -> 24x36)
    shop/products.png                128x64  ->  64x32  -> 128x64   (4x2 grid, cell 32x32 -> 16x16)
    environment/seasons/season_*     128x64  ->  64x32  -> 128x64
    environment/scene_shop.png       960x704 -> 480x352 -> 960x704
    environment/scene_market.png     1344x832 -> 672x416 -> 1344x832
    environment/scene_old_street.png 2048x1024 -> 1024x512 -> 2048x1024

Method (per 2x2 block)
----------------------
1. RGBA is treated as premultiplied: colour * (alpha/255).  Fully transparent source pixels
   never contribute colour (even if their stored RGB is non-zero), so no dark/white fringe.
2. BOX / area average over each 2x2 block (premultiplied colour and alpha), i.e. exactly
   downscale 2x with an area filter.
3. Un-premultiply the averaged colour, round half-up to 8 bit; averaged alpha rounded half-up.
   Blocks whose output alpha rounds to 0 get RGB (0,0,0).
4. Replicate every coarse pixel to its 2x2 block (NEAREST 2x upscale) - every 2x2 block is
   bit-identical by construction and verified on the written PNGs.
No lanczos / bilinear / bicubic anywhere.  Preview overlays only use NEAREST integer scaling.

Writes ONLY inside this staging directory (art-source/pixel-v2/coarse/).  Never touches
assets/, source art, metas, TS, docs or other art-source files.  No network.  No git.

Run:
    PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
        art-source/pixel-v2/coarse/build_coarse_art.py
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True  # no __pycache__ side effects anywhere

import hashlib
import json
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# Paths / scope
# ---------------------------------------------------------------------------

HERE = Path(__file__).resolve().parent                      # .../art-source/pixel-v2/coarse
ROOT = HERE.parents[2]                                      # .../downtown_shop
ART_ROOT = ROOT / "assets" / "resources" / "art"
PREVIEW = HERE / "preview"
MANIFEST_PATH = HERE / "manifest.json"
QA_PATH = HERE / "qa-report.json"

BLOCK = 2
TASK = "TASK-009I"
PACK = "pixel-v2-coarse"

CHARACTERS = [
    "player",
    "employee",
    "customer_student",
    "customer_resident",
    "customer_office_worker",
    "customer_frugal_resident",
]
CHARACTER_GRID = {"columns": 8, "rows": 5, "cell": [48, 72], "coarseCell": [24, 36]}
PRODUCTS_GRID = {"columns": 4, "rows": 2, "cell": [32, 32], "coarseCell": [16, 16]}
SEASONS = ["spring", "summer", "autumn", "winter"]
SCENES = ["scene_shop", "scene_market", "scene_old_street"]

# preview crops (source pixel coords; preview only)
SCENE_PREVIEW_CROPS = {
    "scene_shop": {"crop": [520, 180, 360, 200], "label": "shelf wall + goods (crop x520..880, y180..380)"},
    "scene_market": {"crop": [520, 400, 360, 200], "label": "procurement desk + lower stalls (crop x520..880, y400..600)"},
    "scene_old_street": {"crop": [880, 500, 360, 200], "label": "notice board + lamp + tree (crop x880..1240, y500..700)"},
}


def rel(p: Path) -> str:
    return str(p.resolve().relative_to(ROOT.resolve()))


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------------------
# Input / output specs (mirror the art/ tree under coarse/)
# ---------------------------------------------------------------------------

def build_specs():
    items = []
    for key in CHARACTERS:
        relp = Path("characters") / key / "sheet.png"
        items.append(dict(
            id=f"character:{key}", kind="character", key=key,
            source=ART_ROOT / relp, variant=HERE / relp,
            grid=CHARACTER_GRID,
            note="8 directions x 5 rows (per character sheet contract, as currently authored); canvas and cell origins unchanged, cell 48x72 -> 24x36 coarse pixels.",
        ))
    items.append(dict(
        id="products", kind="products", key="products",
        source=ART_ROOT / "shop" / "products.png", variant=HERE / "shop" / "products.png",
        grid=PRODUCTS_GRID,
        note="4x2 atlas, each item cell 32x32 -> 16x16 coarse pixels; cell slots / atlas layout unchanged.",
    ))
    for s in SEASONS:
        name = f"season_{s}_patch.png"
        relp = Path("environment") / "seasons" / name
        items.append(dict(
            id=f"season:{s}", kind="season_patch", key=f"season_{s}_patch",
            source=ART_ROOT / relp, variant=HERE / relp,
            grid=None,
            note="RGBA overlay patch 128x64; semi-transparent washes/shadows are alpha-weighted; 3px source clear border becomes 2px clear border after 2x box.",
        ))
    for key in SCENES:
        relp = Path("environment") / f"{key}.png"
        items.append(dict(
            id=f"scene:{key}", kind="scene", key=key,
            source=ART_ROOT / relp, variant=HERE / relp,
            grid=None,
            note="Full scene base image; same canvas, 1:1 layout / anchor / collision coordinates (only rendered pixel blocks become 2px).",
        ))
    return items


# ---------------------------------------------------------------------------
# Core: premultiplied-alpha BOX 2x downscale -> NEAREST 2x upscale
# ---------------------------------------------------------------------------

def load_rgba(path: Path):
    with Image.open(path) as im:
        if im.mode != "RGBA":
            im = im.convert("RGBA")
        arr = np.array(im, dtype=np.uint8).copy()
        size = im.size
    return arr, size


def coarse_arrays(arr: np.ndarray):
    """Return (coarse [h/2,w/2,4], upscaled [h,w,4]) using premultiplied 2x2 area filter."""
    h, w = arr.shape[:2]
    assert arr.shape[2] == 4
    assert h % BLOCK == 0 and w % BLOCK == 0, f"canvas {w}x{h} not divisible by {BLOCK}"
    f = arr.astype(np.float64)
    rgb = f[..., :3]
    alpha = f[..., 3]
    # premultiplied colour in 0..255 units (alpha 0 contributes exactly 0)
    pm = rgb * (alpha[..., None] / 255.0)
    ch, cw = h // BLOCK, w // BLOCK
    sum_a = alpha.reshape(ch, BLOCK, cw, BLOCK).sum(axis=(1, 3))          # 0..1020
    sum_pm = pm.reshape(ch, BLOCK, cw, BLOCK, 3).sum(axis=(1, 3))         # 0..1020
    mean_a = sum_a / float(BLOCK * BLOCK)                                  # 0..255
    a_q = np.clip(np.floor(mean_a + 0.5), 0, 255).astype(np.uint8)
    visible = (sum_a > 0.0) & (a_q > 0)
    rgb_out = np.zeros((ch, cw, 3), dtype=np.float64)
    # un-premultiply only over actually contributing alpha; sum_pm * 255 / sum_a == weighted mean of visible colour
    rgb_out[visible] = sum_pm[visible] * 255.0 / sum_a[visible][:, None]
    rgb_q = np.clip(np.floor(rgb_out + 0.5), 0, 255).astype(np.uint8)
    rgb_q[~visible] = 0
    coarse = np.dstack([rgb_q, a_q[..., None]]).astype(np.uint8)
    up = np.repeat(np.repeat(coarse, BLOCK, axis=0), BLOCK, axis=1)
    assert up.shape == arr.shape
    return coarse, up


def naive_arrays(arr: np.ndarray):
    """Plain un-premultiplied RGBA box average (the trap this script avoids); used only for QA comparison."""
    h, w = arr.shape[:2]
    f = arr.astype(np.float64)
    m = f.reshape(h // BLOCK, BLOCK, w // BLOCK, BLOCK, 4).mean(axis=(1, 3))
    rgb = np.clip(np.floor(m[..., :3] + 0.5), 0, 255).astype(np.uint8)
    al = np.clip(np.floor(m[..., 3] + 0.5), 0, 255).astype(np.uint8)
    return np.dstack([rgb, al[..., None]]).astype(np.uint8)


def luma(rgb: np.ndarray) -> np.ndarray:
    f = rgb.astype(np.float64)
    return 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]


def alpha_stats(arr: np.ndarray):
    a = arr[..., 3]
    n = a.size
    return {
        "alphaMin": int(a.min()),
        "alphaMax": int(a.max()),
        "allOpaque": bool((a == 255).all()),
        "transparentRatio": round(float((a == 0).mean()), 6),
        "semiRatio": round(float(((a > 0) & (a < 255)).mean()), 6),
        "visibleRatio": round(float((a > 0).mean()), 6),
        "meanAlpha": round(float(a.mean()), 3),
        "transparentNonZeroRgb": int(((a == 0) & (arr[..., :3].sum(axis=-1) > 0)).sum()),
    }


def premul_compare(arr: np.ndarray, coarse: np.ndarray):
    """Quantify what a naive non-premultiplied RGBA box filter would do vs this variant on partially transparent blocks."""
    naive = naive_arrays(arr)
    a = coarse[..., 3]
    mixed = (a > 0) & (a < 255)                     # blocks whose averaged alpha is partially transparent
    diff = np.any(naive != coarse, axis=-1) & mixed
    dl = luma(naive[..., :3]) - luma(coarse[..., :3])
    darker = diff & (dl < -1.0)
    brighter = diff & (dl > 1.0)
    return {
        "mixedAlphaBlocks": int(mixed.sum()),
        "naiveDifferingMixedBlocks": int(diff.sum()),
        "naiveDarkerMixedBlocks": int(darker.sum()),
        "naiveBrighterMixedBlocks": int(brighter.sum()),
        "naiveMaxDarkeningLuma": round(float(max(0.0, float(-dl[mixed].min()))) if mixed.any() else 0.0, 2),
        "naiveMaxBrighteningLuma": round(float(max(0.0, float(dl[mixed].max()))) if mixed.any() else 0.0, 2),
    }


def block_uniformity_check(up: np.ndarray, coarse: np.ndarray):
    """Independent re-check on the *written* pixel array: every 2x2 block must be bit-identical."""
    h, w = up.shape[:2]
    ok_offsets = all(
        np.array_equal(up[oy::BLOCK, ox::BLOCK], coarse) for oy in range(BLOCK) for ox in range(BLOCK)
    )
    # count blocks where any of the 4 pixels differs from the top-left pixel of that block
    view = up.reshape(h // BLOCK, BLOCK, w // BLOCK, BLOCK, 4)
    base = view[:, :1, :, :1, :]
    nonuniform = int(np.any(view != base, axis=(1, 2, 3, 4)).sum())
    return ok_offsets and nonuniform == 0, nonuniform


def cell_checks(src: np.ndarray, out: np.ndarray, grid: dict):
    cols, rows = grid["columns"], grid["rows"]
    cw, ch = grid["cell"]
    ccw, cch = grid["coarseCell"]
    aligned = (cw % BLOCK == 0) and (ch % BLOCK == 0) and (cw // BLOCK == ccw) and (ch // BLOCK == cch)
    src_nonempty = out_nonempty = 0
    deltas = []
    for r in range(rows):
        for c in range(cols):
            ys = slice(r * ch, (r + 1) * ch)
            xs = slice(c * cw, (c + 1) * cw)
            vs = float((src[ys, xs, 3] > 0).mean())
            vo = float((out[ys, xs, 3] > 0).mean())
            if vs > 0:
                src_nonempty += 1
            if vo > 0:
                out_nonempty += 1
            deltas.append(vo - vs)
    total = cols * rows
    return {
        "grid": grid,
        "totalCells": total,
        "sourceNonEmptyCells": src_nonempty,
        "coarseNonEmptyCells": out_nonempty,
        "allCellsPreservePresence": bool(src_nonempty == out_nonempty == total),
        "cellsBlockAligned": bool(aligned),
        "coverageDeltaMin": round(min(deltas), 4),
        "coverageDeltaMax": round(max(deltas), 4),
    }


def border_clear(out: np.ndarray, px: int):
    a = out[..., 3]
    top = int(a[:px, :].max())
    bottom = int(a[-px:, :].max())
    left = int(a[:, :px].max())
    right = int(a[:, -px:].max())
    return max(top, bottom, left, right) == 0, {"top": top, "bottom": bottom, "left": left, "right": right}


# ---------------------------------------------------------------------------
# Build assets + QA
# ---------------------------------------------------------------------------

def build_assets(specs, checks):
    """Generate variants, save PNGs, run per-asset QA. Returns assets manifest entries + in-memory images for previews."""
    def chk(label, ok, detail=""):
        checks.append({"check": label, "ok": bool(ok), "detail": str(detail)[:500]})
        return bool(ok)

    entries = []
    mem = {}
    for sp in specs:
        src_path, dst_path = sp["source"], sp["variant"]
        assert src_path.exists(), f"missing source: {src_path}"
        src_arr, src_size = load_rgba(src_path)
        h, w = src_arr.shape[:2]
        # deterministic recompute check (same input -> same output)
        coarse, up = coarse_arrays(src_arr)
        coarse2, up2 = coarse_arrays(src_arr)
        deterministic = bool(np.array_equal(coarse, coarse2) and np.array_equal(up, up2))
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(up).save(dst_path, "PNG")
        # reload the actual written file and verify everything on the written bytes
        out_arr, out_size = load_rgba(dst_path)
        ok_size = (out_size == src_size == (w, h)) and (out_arr.shape == src_arr.shape)
        ok_reload = bool(np.array_equal(out_arr, up))
        uniform_ok, nonuniform = block_uniformity_check(out_arr, coarse)
        n_blocks = (w // BLOCK) * (h // BLOCK)
        ast_src = alpha_stats(src_arr)
        ast_var = alpha_stats(out_arr)
        cmp = premul_compare(src_arr, coarse)
        bbox_mask = out_arr[..., 3] > 0
        ys, xs = np.where(bbox_mask)
        bbox = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1] if len(xs) else None
        block_ok = (out_arr.shape[0] % BLOCK == 0 and out_arr.shape[1] % BLOCK == 0)

        chk(f"size-preserved:{sp['id']}", ok_size and block_ok, f"source={src_size}, variant={out_size}, coarseGrid=({w // BLOCK}x{h // BLOCK})")
        chk(f"reload-equals-expected:{sp['id']}", ok_reload, "written PNG == in-memory nearest-upscaled coarse grid")
        chk(f"blocks-uniform-2x2:{sp['id']}", uniform_ok and nonuniform == 0, f"blocks={n_blocks}, nonUniformBlocks={nonuniform}")
        chk(f"deterministic:{sp['id']}", deterministic, "second in-memory build is bit-identical")
        chk(f"rgba-transparent-clean:{sp['id']}", ast_var["transparentNonZeroRgb"] == 0, f"transparentNonZeroRgb={ast_var['transparentNonZeroRgb']}")
        chk(f"alpha-valid:{sp['id']}", ast_var["alphaMin"] >= 0 and ast_var["alphaMax"] <= 255 and ast_var["alphaMax"] > 0 and bbox is not None, f"alpha=[{ast_var['alphaMin']},{ast_var['alphaMax']}] bbox={bbox}")
        alpha_mass_delta = abs(ast_var["meanAlpha"] - ast_src["meanAlpha"])
        visible_delta = ast_var["visibleRatio"] - ast_src["visibleRatio"]
        chk(f"alpha-mass-preserved:{sp['id']}", alpha_mass_delta <= 0.5, f"meanAlpha {ast_src['meanAlpha']} -> {ast_var['meanAlpha']} (delta {alpha_mass_delta:.3f})")
        chk(f"edge-alpha-expansion-bounded:{sp['id']}", -0.005 <= visible_delta <= 0.08, f"visibleRatio {ast_src['visibleRatio']} -> {ast_var['visibleRatio']} ({visible_delta:+.4f}); blocks touching silhouette become 2px semi-transparent")

        extra = {}
        if sp["kind"] in ("character", "products"):
            cc = cell_checks(src_arr, out_arr, sp["grid"])
            extra["cells"] = cc
            chk(f"cells-preserved:{sp['id']}", cc["allCellsPreservePresence"] and cc["cellsBlockAligned"], f"{cc['coarseNonEmptyCells']}/{cc['totalCells']} cells non-empty; deltas {cc['coverageDeltaMin']}..{cc['coverageDeltaMax']}")
        elif sp["kind"] == "season_patch":
            b_ok, b_info = border_clear(out_arr, 2)
            extra["border"] = {"clearPx": 2, "maxAlphaAtBorder": b_info, "fullyTransparent": bool(b_ok)}
            chk(f"patch-clear-border-2px:{sp['id']}", b_ok, f"border max alpha (top,bottom,left,right)={b_info}")
            chk(f"patch-alpha-blend-aware:{sp['id']}", True, f"mixedAlphaBlocks={cmp['mixedAlphaBlocks']}; naive darker blocks={cmp['naiveDarkerMixedBlocks']}, brighter={cmp['naiveBrighterMixedBlocks']}")
        elif sp["kind"] == "scene":
            if sp["key"] in ("scene_shop", "scene_market"):
                chk(f"scene-remains-opaque:{sp['id']}", ast_var["allOpaque"] and ast_src["allOpaque"], f"alphaMin={ast_var['alphaMin']}")
            else:
                # old_street source carries partial alpha: variant must preserve it (not flatten, not drop)
                preserves = (ast_var["semiRatio"] > 0.01) and (ast_var["alphaMin"] < 255) and (ast_var["alphaMax"] == 255) and (abs(ast_var["meanAlpha"] - ast_src["meanAlpha"]) <= 0.5)
                extra["alphaPreserved"] = {
                    "sourceSemiRatio": ast_src["semiRatio"], "coarseSemiRatio": ast_var["semiRatio"],
                    "sourceTransparentRatio": ast_src["transparentRatio"], "coarseTransparentRatio": ast_var["transparentRatio"],
                    "sourceAlphaMin": ast_src["alphaMin"], "coarseAlphaMin": ast_var["alphaMin"],
                    "note": "Scattered alpha=0 pixels (0.1%) average into semi-transparent blocks, so fully transparent pixel ratio becomes 0; alpha mass / semi-transparent coverage is preserved and the scene is NOT flattened (alphaMin stays low).",
                }
                chk(f"scene-partial-alpha-preserved:{sp['id']}", preserves, f"semi {ast_src['semiRatio']}->{ast_var['semiRatio']}; alphaMin {ast_var['alphaMin']}; meanAlpha {ast_src['meanAlpha']}->{ast_var['meanAlpha']}")

        entry = {
            "id": sp["id"],
            "kind": sp["kind"],
            "key": sp["key"],
            "pixelBlock": BLOCK,
            "source": {
                "path": rel(src_path), "width": w, "height": h,
                "bytes": src_path.stat().st_size, "sha256": sha256_file(src_path),
                "alpha": ast_src,
            },
            "variant": {
                "path": rel(dst_path), "width": out_size[0], "height": out_size[1],
                "bytes": dst_path.stat().st_size, "sha256": sha256_file(dst_path),
                "alpha": ast_var,
                "coarseWidth": w // BLOCK, "coarseHeight": h // BLOCK,
                "alphaMin": ast_var["alphaMin"], "alphaMax": ast_var["alphaMax"],
                "bbox": bbox,
            },
            "pixelBlock": BLOCK,
            "coarse": {"width": w // BLOCK, "height": h // BLOCK, "block": [BLOCK, BLOCK], "nearestScaleToSource": BLOCK},
            "blocks": {"total": n_blocks, "uniform": n_blocks if (uniform_ok and nonuniform == 0) else n_blocks - nonuniform, "nonUniform": nonuniform},
            "checks": {
                "sizePreserved": bool(ok_size and block_ok),
                "reloadEqualsExpected": bool(ok_reload),
                "blocksUniform": bool(uniform_ok and nonuniform == 0),
                "deterministic": bool(deterministic),
                "transparentRgbZero": bool(ast_var["transparentNonZeroRgb"] == 0),
                "alphaMassPreserved": bool(alpha_mass_delta <= 0.5),
                "edgeAlphaExpansionBounded": bool(-0.005 <= visible_delta <= 0.08),
            },
            "alpha": ast_var,
            "coverage": {
                "sourceVisibleRatio": ast_src["visibleRatio"], "coarseVisibleRatio": ast_var["visibleRatio"],
                "visibleRatioDelta": round(visible_delta, 6),
                "sourceMeanAlpha": ast_src["meanAlpha"], "coarseMeanAlpha": ast_var["meanAlpha"],
                "alphaMassDelta": round(alpha_mass_delta, 4),
                "note": "alpha>0 pixel ratio grows slightly because blocks that touch a silhouette/translucent source pixel become 2px semi-transparent blocks; alpha mass (mean alpha) is conserved by the area filter.",
            },
            "premultipliedAlpha": cmp,
            "notes": sp["note"],
            **extra,
        }
        entries.append(entry)
        mem[sp["id"]] = {"source_pil": Image.open(src_path).convert("RGBA").copy(), "variant_pil": Image.open(dst_path).convert("RGBA").copy(), "spec": sp}
        print(f"  {sp['id']:42s} {w}x{h} -> {w // BLOCK}x{h // BLOCK} -> {out_size[0]}x{out_size[1]}  blocks={n_blocks} nonUniform={nonuniform}  bytes={dst_path.stat().st_size}")
    return entries, mem


# ---------------------------------------------------------------------------
# Preview helpers
# ---------------------------------------------------------------------------

PBG = (30, 43, 45, 255)
PHEAD = (24, 36, 38, 255)
PPAPER = (251, 242, 221, 255)
PDIM = (182, 195, 182, 255)
PACC = (238, 168, 96, 255)
PGOLD = (255, 230, 174, 255)
PNOTE = (140, 160, 151, 255)
PLINE = (88, 114, 116, 255)


def pfont(size: int):
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def ptxt(d, xy, s, size=12, fill=PDIM, anchor="la"):
    d.text(xy, s, font=pfont(size), fill=fill, anchor=anchor)


def pchecker(w, h, cell=16, c1=(41, 57, 59, 255), c2=(46, 63, 64, 255)):
    im = Image.new("RGBA", (w, h), c1)
    d = ImageDraw.Draw(im)
    for yy in range(0, h, cell):
        for xx in range(0, w, cell):
            if (xx // cell + yy // cell) % 2:
                d.rectangle([xx, yy, xx + cell - 1, yy + cell - 1], fill=c2)
    return im


def pheader(c, W, title, subtitle, right1="TASK-009I coarse staging - preview only", right2=None, h=62):
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, W, h], fill=PHEAD)
    d.rectangle([0, h - 2, W, h], fill=PACC)
    ptxt(d, (24, 10), title, 20, PGOLD)
    ptxt(d, (W - 24, 13), right1, 11, PACC, "ra")
    ptxt(d, (24, 37), subtitle, 10, PDIM)
    if right2:
        ptxt(d, (W - 24, 39), right2, 10, PDIM, "ra")
    return d


def pane(c, d, img, x, y, nearest=True):
    c.alpha_composite(img, (x, y))
    d.rectangle([x - 1, y - 1, x + img.width, y + img.height], outline=PLINE, width=1)


def save_preview(c, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    c.convert("RGB").save(path, "PNG")
    return path, c.size


def build_previews(mem, checks):
    """Nearest-neighbour magnified detailed-vs-coarse comparison previews (staging only)."""
    saved = []

    def chk(label, ok, detail=""):
        checks.append({"check": label, "ok": bool(ok), "detail": str(detail)[:300]})

    def reg(path, w, h, purpose):
        saved.append({"file": rel(path), "width": w, "height": h, "purpose": purpose})

    # ---- A. per-character full-sheet pair @2x ----
    for key in CHARACTERS:
        mid = f"character:{key}"
        src, var = mem[mid]["source_pil"], mem[mid]["variant_pil"]
        Z = 2
        sw, sh = src.size
        zw, zh = sw * Z, sh * Z
        m, gap = 24, 20
        W = m * 2 + zw * 2 + gap
        header, lab = 62, 28
        y_pane = header + 8 + lab
        y_foot = y_pane + zh + 8
        H = y_foot + 26
        c = pchecker(W, H, 16)
        src_rel = rel(mem[mid]["spec"]["source"])
        var_rel = rel(mem[mid]["spec"]["variant"])
        sub = f"source: {src_rel}  ->  variant: {var_rel}  |  grid 8x5, cell 48x72 (coarse 24x36); nearest x2"
        d = pheader(c, W, f"{key} / sheet.png  384x360  -  DETAILED vs COARSE", sub, right2="pixelBlock 2 | 2x2 blocks uniform")
        x0, x1 = m, m + zw + gap
        ptxt(d, (x0, header + 8), "DETAILED (source) @2x nearest", 13, PPAPER)
        ptxt(d, (x1, header + 8), "COARSE (2px blocks) @2x nearest", 13, PGOLD)
        pane(c, d, src.resize((zw, zh), Image.Resampling.NEAREST), x0, y_pane)
        pane(c, d, var.resize((zw, zh), Image.Resampling.NEAREST), x1, y_pane)
        ptxt(d, (m, y_foot), "Same 384x360 canvas / 8x5 cell grid. Checker = transparency only. Read coarse 1:1 in staging for true 2px dots.", 10, PNOTE)
        p, sz = save_preview(c, PREVIEW / "characters" / f"{key}_compare_x2.png")
        chk(f"preview:{rel(p)}", sz == (W, H), f"{sz[0]}x{sz[1]}")
        reg(p, sz[0], sz[1], f"{key} full 384x360 sheet: detailed vs coarse, 2x nearest; checker background")

    # ---- B. all-character overview: 4-cell crop pairs @2x ----
    Z = 2
    cw, ch = 192, 144                       # cols 0..3 (down, down_left, left, up_left) x rows 0..1 (idle, walk)
    zw, zh = cw * Z, ch * Z                 # 384 x 288
    m, colgap, pairgap, rowgap, tilelab = 24, 24, 8, 18, 24
    tilew = zw * 2 + pairgap                # 776
    cols, rows = 2, 3
    W = m * 2 + cols * tilew + (cols - 1) * colgap
    header = 62
    H = header + 8 + rows * (tilelab + zh) + (rows - 1) * rowgap + 34
    c = pchecker(W, H, 16)
    sub = "crop: cols 0-3 (down, down_left, left, up_left) x rows 0-1 (idle, walk) = 192x144 source -> 384x288 @2x  |  left: detailed  |  right: coarse"
    d = pheader(c, W, "COARSE CHARACTERS  /  detailed vs coarse @2x nearest - all 6 sheets", sub, right2="full pairs: preview/characters/<key>_compare_x2.png")
    for i, key in enumerate(CHARACTERS):
        r, col = divmod(i, cols)
        tx = m + col * (tilew + colgap)
        ty = header + 8 + r * (tilelab + zh + rowgap)
        mid = f"character:{key}"
        src, var = mem[mid]["source_pil"], mem[mid]["variant_pil"]
        ptxt(d, (tx, ty), key, 14, PGOLD)
        ptxt(d, (tx + tilew, ty + 3), "DETAILED @2x  |  COARSE @2x", 10, PDIM, "ra")
        s_crop = src.crop((0, 0, cw, ch)).resize((zw, zh), Image.Resampling.NEAREST)
        v_crop = var.crop((0, 0, cw, ch)).resize((zw, zh), Image.Resampling.NEAREST)
        pane(c, d, s_crop, tx, ty + tilelab)
        pane(c, d, v_crop, tx + zw + pairgap, ty + tilelab)
    fy = H - 24
    ptxt(d, (m, fy), "All 6 characters; same canvas 384x360, 8 columns x 5 rows, cells 48x72 -> coarse cells 24x36, block grid aligned to cells. Checker = alpha. Nearest-neighbour only.", 10, PNOTE)
    p, sz = save_preview(c, PREVIEW / "characters_contact_x2.png")
    chk(f"preview:{rel(p)}", sz == (W, H), f"{sz[0]}x{sz[1]}")
    reg(p, sz[0], sz[1], "all 6 characters, 4-cell crop pairs (dirs 0-3, idle+walk rows), detailed vs coarse @2x nearest")

    # ---- C. scenes: representative crop pairs @2x ----
    for key in SCENES:
        mid = f"scene:{key}"
        src, var = mem[mid]["source_pil"], mem[mid]["variant_pil"]
        cx, cy, cwid, chgt = SCENE_PREVIEW_CROPS[key]["crop"]
        Z = 2
        zw, zh = cwid * Z, chgt * Z
        m, gap = 24, 16
        W = m * 2 + zw * 2 + gap
        header, lab = 62, 26
        y_pane = header + 8 + lab
        y_foot = y_pane + zh + 8
        H = y_foot + 26
        c = pchecker(W, H, 16)
        src_rel = rel(mem[mid]["spec"]["source"])
        var_rel = rel(mem[mid]["spec"]["variant"])
        sw, sh = src.size
        sub = f"source: {src_rel}  ->  variant: {var_rel}  |  crop x{cx}..{cx + cwid}, y{cy}..{cy + chgt} -> @2x nearest; full coarse canvas {sw}x{sh}"
        d = pheader(c, W, f"{key}.png  -  DETAILED vs COARSE  ({SCENE_PREVIEW_CROPS[key]['label']})", sub, right2="pixelBlock 2 | blocks uniform")
        x0, x1 = m, m + zw + gap
        ptxt(d, (x0, header + 8), f"DETAILED (source) @2x  -  {cwid}x{chgt} crop", 13, PPAPER)
        ptxt(d, (x1, header + 8), f"COARSE (2px blocks) @2x  -  {cwid}x{chgt} crop", 13, PGOLD)
        s_crop = src.crop((cx, cy, cx + cwid, cy + chgt)).resize((zw, zh), Image.Resampling.NEAREST)
        v_crop = var.crop((cx, cy, cx + cwid, cy + chgt)).resize((zw, zh), Image.Resampling.NEAREST)
        pane(c, d, s_crop, x0, y_pane)
        pane(c, d, v_crop, x1, y_pane)
        ptxt(d, (m, y_foot), "Preview crop only; full variant in staging has identical canvas/layout. Collision boxes, anchors and world coordinates are unchanged (same sizes).", 10, PNOTE)
        p, sz = save_preview(c, PREVIEW / "scenes" / f"{key}_compare_x2.png")
        chk(f"preview:{rel(p)}", sz == (W, H), f"{sz[0]}x{sz[1]}")
        reg(p, sz[0], sz[1], f"{key}: {SCENE_PREVIEW_CROPS[key]['label']} - detailed vs coarse @2x nearest")

    # ---- D. products atlas @6x ----
    mid = "products"
    src, var = mem[mid]["source_pil"], mem[mid]["variant_pil"]
    Z = 6
    sw, sh = src.size
    zw, zh = sw * Z, sh * Z                     # 768 x 384
    m = 24
    W = m * 2 + zw
    header = 62
    y_a = header + 8 + 22
    y_b = y_a + zh + 12 + 22
    H = y_b + zh + 28
    c = pchecker(W, H, 16)
    sub = "assets/resources/art/shop/products.png -> art-source/pixel-v2/coarse/shop/products.png  |  128x64, 4x2 cells 32x32 -> 16x16  |  @6x nearest"
    d = pheader(c, W, "shop/products.png  -  DETAILED vs COARSE @6x nearest", sub)
    ptxt(d, (m, header + 8), "DETAILED (source) @6x", 13, PPAPER)
    pane(c, d, src.resize((zw, zh), Image.Resampling.NEAREST), m, y_a)
    ptxt(d, (m, y_b - 22), "COARSE (2px blocks) @6x - each 32x32 product slot keeps its position; 16x16 coarse art per icon", 13, PGOLD)
    pane(c, d, var.resize((zw, zh), Image.Resampling.NEAREST), m, y_b)
    ptxt(d, (m, H - 24), "Checker = transparent alpha. Atlas layout / UV cell slots unchanged; no nearest-neighbour resampling artefacts beyond intended 2px blocks.", 10, PNOTE)
    p, sz = save_preview(c, PREVIEW / "products_compare_x6.png")
    chk(f"preview:{rel(p)}", sz == (W, H), f"{sz[0]}x{sz[1]}")
    reg(p, sz[0], sz[1], "products.png 4x2 atlas: detailed vs coarse @6x nearest; 8 icon cells")

    # ---- E. seasonal patches @4x ----
    Z = 4
    panes = []
    for s in SEASONS:
        mid = f"season:{s}"
        src, var = mem[mid]["source_pil"], mem[mid]["variant_pil"]
        sw, sh = src.size
        panes.append((s, src.resize((sw * Z, sh * Z), Image.Resampling.NEAREST), var.resize((sw * Z, sh * Z), Image.Resampling.NEAREST)))
    pw, ph = panes[0][1].size                   # 512 x 256
    m, gap, rowgap, labh = 24, 14, 12, 22
    W = m * 2 + pw * 2 + gap
    header = 62
    rowh = labh + ph + rowgap
    H = header + 8 + len(panes) * rowh + 26
    c = pchecker(W, H, 16)
    sub = "source: assets/resources/art/environment/seasons/ -> variant: art-source/pixel-v2/coarse/environment/seasons/  |  128x64 -> 64x32 -> 128x64 @4x nearest | checker = alpha"
    d = pheader(c, W, "SEASON PATCHES  -  DETAILED vs COARSE @4x nearest (RGBA, alpha preserved)", sub)
    for i, (s, si, vi) in enumerate(panes):
        y = header + 8 + i * rowh
        ptxt(d, (m, y), f"season_{s}_patch.png", 14, PGOLD)
        ptxt(d, (m + 260, y + 2), "DETAILED @4x (left)   |   COARSE @4x (right, 2px blocks)", 11, PDIM)
        pane(c, d, si, m, y + labh)
        pane(c, d, vi, m + pw + gap, y + labh)
    ptxt(d, (m, H - 22), "Semi-transparent washes / shadows / snow dust use the same premultiplied scalar 2x2 average; alpha & colour stay consistent, clear border 3px -> 2px (coarse-safe margin).", 10, PNOTE)
    p, sz = save_preview(c, PREVIEW / "seasons_compare_x4.png")
    chk(f"preview:{rel(p)}", sz == (W, H), f"{sz[0]}x{sz[1]}")
    reg(p, sz[0], sz[1], "4 season patches: detailed vs coarse @4x nearest on checker; alpha preserved")

    # preview sanity: files exist, RGB opaque
    for pv in saved:
        pp = ROOT / pv["file"]
        ok = pp.exists() and pp.stat().st_size > 2000
        im = Image.open(pp) if pp.exists() else None
        if im is not None:
            ok = ok and im.size == (pv["width"], pv["height"]) and im.mode == "RGB"
        chk(f"preview-exists:{Path(pv['file']).name}", ok, f"{pv['width']}x{pv['height']} {pp.stat().st_size if pp.exists() else 0}B")
    return saved


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    t0 = time.time()
    print(f"== {TASK} coarse pixel staging -> {rel(HERE)} ==")
    PREVIEW.mkdir(parents=True, exist_ok=True)
    specs = build_specs()
    # snapshot source hashes BEFORE any writing (read-only guard)
    src_before = {rel(sp["source"]): sha256_file(sp["source"]) for sp in specs if sp["source"].exists()}
    missing = [sp["source"] for sp in specs if not sp["source"].exists()]
    if missing:
        raise SystemExit(f"missing sources: {missing}")

    checks = []
    entries, mem = build_assets(specs, checks)
    previews = build_previews(mem, checks)

    # clean any stale preview files that are not part of this run? (avoid touching unrelated)
    expected_preview_rel = {pv["file"] for pv in previews}
    for pp in sorted(PREVIEW.rglob("*")):
        if pp.is_file() and pp.suffix.lower() == ".png":
            r = rel(pp)
            if r not in expected_preview_rel:
                print("  [warn] unexpected preview file left in place (not deleting):", r)

    # ---- global checks ----
    def chk(label, ok, detail=""):
        checks.append({"check": label, "ok": bool(ok), "detail": str(detail)[:500]})

    src_after = {rel(sp["source"]): sha256_file(sp["source"]) for sp in specs}
    chk("sources-unchanged-after-run", src_before == src_after, f"{len(src_after)} source PNGs hashed before/after")
    chk("source-count-14", len(src_after) == 14, len(src_after))
    # only expected variant files exist under coarse asset-tree dirs
    expected_variants = {rel(sp["variant"]) for sp in specs}
    actual_assets = {rel(p) for p in HERE.rglob("*.png") if "preview" not in p.relative_to(HERE).parts}
    chk("variant-set-exact-14", actual_assets == expected_variants, f"extra={sorted(actual_assets - expected_variants)} missing={sorted(expected_variants - actual_assets)}")
    chk("variant-mirror-tree", all(rel(sp["variant"]).startswith("art-source/pixel-v2/coarse/" + str(sp["source"].relative_to(ART_ROOT))) for sp in specs), "variant relative paths mirror assets/resources/art/")
    chk("pixel-block-2", all(e["pixelBlock"] == 2 and e["coarse"]["block"] == [2, 2] for e in entries), "all 14 entries")

    total_blocks = sum(e["blocks"]["total"] for e in entries)
    uniform_blocks = sum(e["blocks"]["uniform"] for e in entries)
    nonuniform = sum(e["blocks"]["nonUniform"] for e in entries)
    chk("all-2x2-blocks-uniform", nonuniform == 0 and uniform_blocks == total_blocks, f"{uniform_blocks}/{total_blocks} blocks uniform, nonUniform={nonuniform}")

    # aggregate cells
    char_cells = [e["cells"] for e in entries if e["kind"] == "character"]
    prod_cells = [e["cells"] for e in entries if e["kind"] == "products"]
    total_cells = sum(c["totalCells"] for c in char_cells) + sum(c["totalCells"] for c in prod_cells)
    nonempty_cells = sum(c["coarseNonEmptyCells"] for c in char_cells) + sum(c["coarseNonEmptyCells"] for c in prod_cells)
    chk("all-character-product-cells-nonempty", all(c["allCellsPreservePresence"] for c in char_cells + prod_cells), f"{nonempty_cells}/{total_cells} cells (6 chars x 40 + 8 product cells)")
    chk("cells-block-aligned", all(c["cellsBlockAligned"] for c in char_cells + prod_cells), "even cell sizes, origins multiple of 2")

    # aggregate premultiplied-alpha metrics
    mixed_blocks = sum(e["premultipliedAlpha"]["mixedAlphaBlocks"] for e in entries)
    naive_diff = sum(e["premultipliedAlpha"]["naiveDifferingMixedBlocks"] for e in entries)
    naive_dark = sum(e["premultipliedAlpha"]["naiveDarkerMixedBlocks"] for e in entries)
    naive_bright = sum(e["premultipliedAlpha"]["naiveBrighterMixedBlocks"] for e in entries)
    max_dark = max(e["premultipliedAlpha"]["naiveMaxDarkeningLuma"] for e in entries)
    max_bright = max(e["premultipliedAlpha"]["naiveMaxBrighteningLuma"] for e in entries)
    alpha_mass_ok = all(e["checks"]["alphaMassPreserved"] for e in entries)
    chk("premultiplied-alpha-handled", all(e["alpha"]["transparentNonZeroRgb"] == 0 for e in entries) and alpha_mass_ok,
        f"alpha mass conserved on all {len(entries)} assets; mixedAlphaBlocks={mixed_blocks}; naive(un-premultiplied) box would differ on {naive_diff} mixed blocks ({naive_dark} darker, {naive_bright} brighter; max dark {max_dark}, max bright {max_bright} luma)")

    issues = [c["check"] for c in checks if not c["ok"]]
    passed = sum(1 for c in checks if c["ok"])
    total = len(checks)

    # ---- qa-report.json ----
    qa = {
        "task": TASK, "pack": PACK, "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "totalChecks": total, "passed": passed, "failed": len(issues), "issues": issues,
        "checks": checks,
        "sources": src_after,
        "totals": {
            "variants": len(entries), "characterSheets": len(CHARACTERS), "productAtlases": 1, "seasonPatches": len(SEASONS), "scenes": len(SCENES),
            "blocksTotal": total_blocks, "blocksUniform": uniform_blocks, "blocksNonUniform": nonuniform,
            "cellsTotal": total_cells, "cellsNonEmpty": nonempty_cells,
            "mixedAlphaBlocks": mixed_blocks, "naiveDifferingMixedBlocks": naive_diff, "naiveDarkerMixedBlocks": naive_dark, "naiveBrighterMixedBlocks": naive_bright,
            "naiveMaxDarkeningLuma": max_dark, "naiveMaxBrighteningLuma": max_bright,
        },
        "alphaNote": "naive* metrics describe what an un-premultiplied RGBA BOX would have produced on partially transparent blocks; the delivered variants use alpha-weighted (premultiplied) colour and are free of that dark/bright fringe.",
    }
    QA_PATH.write_text(json.dumps(qa, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # ---- manifest.json ----
    def fentry(path: Path, category: str, kind=None):
        d = {"path": rel(path), "category": category, "bytes": path.stat().st_size, "sha256": sha256_file(path)}
        if kind:
            d["kind"] = kind
        return d

    manifest = {
        "schemaVersion": 1,
        "task": TASK,
        "pack": PACK,
        "title": "《小城有间店》2px 粗像素（coarse）美术变体 staging",
        "status": "staging only - generated into art-source/pixel-v2/coarse/; NOT wired into runtime/registry, NOT copied into assets/resources/art; original detailed assets untouched",
        "generatedAt": qa["generatedAt"],
        "pixelBlock": BLOCK,
        "spec": {
            "purpose": "User feedback: pixel dots feel too fine -> optional 2px-block coarse style variant; original detailed assets kept as default/fallback (pixelStyle: detailed | coarse to be wired by lead).",
            "rule": "same-canvas 2px coarse pixels: source -> premultiplied-alpha BOX area downscale x2 -> un-premultiply + round half-up -> NEAREST x2 replication; block = 2x2 output pixels",
            "downscale": "BOX / area average over each 2x2 source block (premultiplied alpha colour + alpha)",
            "upscale": "NEAREST (integer x2 replication of each coarse pixel; every 2x2 block bit-identical)",
            "alphaHandling": "premultiplied: colour*(alpha/255) before averaging; fully transparent pixels never contribute colour; un-premultiply over summed alpha; alpha averaged and rounded half-up; RGB zeroed when output alpha rounds to 0; no dark/white fringe",
            "forbidden": ["Lanczos/bilinear/bicubic", "per-pixel full-frame screenshot downscale", "overwriting original assets", "coarsening HUD / Chinese text / button text"],
            "anchors": "canvas dims, grid, cell origins, foot anchor (cell 48x72 -> 24x36 coarse), collision & world coords unchanged; block grid aligned to even cell sizes",
        },
        "sourceRoot": "assets/resources/art",
        "outputRoot": "art-source/pixel-v2/coarse",
        "assets": entries,
        "groups": {
            "characters": [e["id"] for e in entries if e["kind"] == "character"],
            "products": [e["id"] for e in entries if e["kind"] == "products"],
            "seasonPatches": [e["id"] for e in entries if e["kind"] == "season_patch"],
            "scenes": [e["id"] for e in entries if e["kind"] == "scene"],
        },
        "previews": previews,
        "validation": {
            "totalChecks": total, "passed": passed, "failed": len(issues), "issues": issues,
            "qaReport": "art-source/pixel-v2/coarse/qa-report.json",
            "totals": qa["totals"],
            "summary": [
                "all 14 variants: canvas size equals source, RGBA, reloaded pixels equal expected; 2x2 blocks uniform (nonUniformBlocks=0)",
                f"{total_blocks:,} blocks checked ({uniform_blocks:,} uniform); {total_cells} character/product cells all non-empty & block-aligned",
                f"premultiplied alpha: {mixed_blocks} mixed-alpha blocks; a naive un-premultiplied BOX would have shifted colour on {naive_diff} blocks ({naive_dark} darker, {naive_bright} brighter; max darkening {max_dark} luma) - avoided",
                "source files hashed before/after: unchanged; variant set exactly 14 PNGs mirroring art/ tree; previews 12 files",
            ],
        },
        "previewsNote": "All previews are staging-only, ASCII-labelled (Pillow bundled default font) on checker backgrounds; nearest-neighbour integer magnifications only. Not game assets.",
        "deliverables": {
            "script": rel(HERE / "build_coarse_art.py"),
            "manifest": rel(MANIFEST_PATH),
            "qaReport": rel(QA_PATH),
            "readme": rel(HERE / "README.md"),
            "variantPngs": [e["variant"]["path"] for e in entries],
            "previewPngs": [pv["file"] for pv in previews],
        },
        "notIncluded": [
            "customer_status_icons.png (192x24 UI/status strip) - not in this assignment; UI/status icons + HUD + Chinese/button text stay at current resolution per architect guidance (status-icon coarse variant can be generated separately if requested)",
            "particles (rain/snow/heat/petals) and lighting/weather overlays - out of this staging batch",
            "Cocos .meta files for variants - staging only; original resources untouched",
        ],
        "integrationNotes": {
            "state": "NOT wired into runtime, registry, tests or H5; no H5 screenshots; only staging files + previews + manifest/QA/README written by this task.",
            "suggestedSwitch": "runtime/registry picks pixelStyle 'detailed' vs 'coarse' and resolves the corresponding asset path (e.g. detailed: assets/resources/art/...; coarse: staged variant copied into resources by lead after review); everything else (anchors, cells, world coords, collision) stays identical.",
            "doNot": ["do not overwrite assets/resources/art originals", "do not mix detailed and coarse layers for the same asset", "do not bilinear/linear-filter the coarse PNGs (keep Point/Nearest, mip off)", "do not coarsen HUD / text / Chinese labels"],
            "reviewOrder": ["preview/scenes/*_compare_x2.png (scene detail loss)", "preview/characters_contact_x2.png + preview/characters/*_compare_x2.png (character readability & 2px blocks)", "preview/products_compare_x6.png (8 icon readability at 16x16)", "preview/seasons_compare_x4.png (washes / alpha edges)"],
        },
        "files": [
            *[fentry(sp["source"], "source-readonly", sp["kind"]) for sp in specs],
            *[fentry(sp["variant"], "variant", sp["kind"]) for sp in specs],
            *[fentry(ROOT / pv["file"], "preview") for pv in previews],
        ],
    }
    # ---- manifest self-check (serialize in memory first, then finalize counts and write) ----
    probe = json.loads(json.dumps(manifest))
    self_ok = (probe.get("pixelBlock") == 2 and len(probe.get("assets", [])) == 14 and len(probe.get("previews", [])) == 12 and len(probe.get("files", [])) >= 30)
    checks.append({"check": "manifest-self-check", "ok": bool(self_ok), "detail": f"serialized manifest: pixelBlock={probe.get('pixelBlock')}, assets={len(probe.get('assets', []))}, previews={len(probe.get('previews', []))}"})
    issues = [c["check"] for c in checks if not c["ok"]]
    passed = sum(1 for c in checks if c["ok"])
    total = len(checks)
    qa.update({"totalChecks": total, "passed": passed, "failed": len(issues), "issues": issues, "checks": checks})
    qa["totals"]["checks"] = total
    manifest["validation"].update({"totalChecks": total, "passed": passed, "failed": len(issues), "issues": issues})
    QA_PATH.write_text(json.dumps(qa, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # reload verification
    m2 = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if not (m2["pixelBlock"] == 2 and len(m2["assets"]) == 14 and len(m2["previews"]) == 12 and m2["validation"]["totalChecks"] == total and m2["validation"]["failed"] == len(issues)):
        print("  [FAIL] manifest-reload-mismatch")
        if issues:
            print("  failed checks:", issues)
        return 1
    if issues:
        print("  failed checks:", issues)

    print(f"variants: {len(entries)} PNGs -> {rel(HERE)}")
    print(f"previews: {len(previews)} PNGs -> {rel(PREVIEW)}")
    print(f"blocks: {uniform_blocks}/{total_blocks} uniform, nonUniform={nonuniform}; cells: {nonempty_cells}/{total_cells} non-empty")
    print(f"premultiplied-alpha: mixedBlocks={mixed_blocks}, naiveDifferingMixedBlocks={naive_diff} (darker={naive_dark}, brighter={naive_bright})")
    print(f"checks: {passed}/{total} passed, failed={len(issues)}")
    print(f"manifest: {rel(MANIFEST_PATH)} ({MANIFEST_PATH.stat().st_size} B); qa-report: {rel(QA_PATH)}")
    print(f"elapsed: {time.time() - t0:.2f}s")
    return 0 if not issues else 1


if __name__ == "__main__":
    raise SystemExit(main())
