#!/usr/bin/env python3
"""TASK-010B seasonal art pack generator (pixel-v3).

用法（仓库根或任意目录均可）：
    /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
        art-source/pixel-v3/generate_seasons.py

产出（全部为本次任务写作用域内）：
  1) assets/resources/art/environment/seasons/ : 4 patches + 7 particles (RGBA PNG)
     + 每个 PNG 的健康 Cocos .meta（image importer + texture/sprite-frame subMeta, nearest）
     + assets/resources/art/environment/seasons.meta（directory）
  2) art-source/pixel-v3/preview/ :
       season_patches_x4.png, season_patches_on_floors.png,
       particles_x4.png, particles_x6.png,
       overlay_shop_spring.png, overlay_market_summer.png,
       overlay_old_street_autumn.png, overlay_shop_winter.png,
       overlay_scenes_seasons.png, qa-report.json
  3) art-source/pixel-v3/manifest.json（资产/尺寸/sha256/用途/映射/校验）
  4) docs/evidence/TASK-010B/art/README.md（报告与接入说明；与生成无关，单独维护）

约束：离线、确定、纯程序化（bundled Python + Pillow/numpy，复用 pixel-v1 调色板/风格）；
不修改任何已有场景 PNG / .meta / TS / 设置；不联网、不装包、不 git 操作；不启动 Creator。
"""
from __future__ import annotations

import sys
sys.dont_write_bytecode = True  # keep pixel-v1 & pixel-v3 free of __pycache__ side effects

import hashlib
import json
import math
import os
import shutil
import sys
import time
import uuid
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ART_ENV = ROOT / "assets" / "resources" / "art" / "environment"
ART_SEASONS = ART_ENV / "seasons"
PREVIEW = HERE / "preview"
DOC_DIR = ROOT / "docs" / "evidence" / "TASK-010B" / "art"
MANIFEST_PATH = HERE / "manifest.json"

sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "pixel-v1"))

import season_art as SA  # noqa: E402
from palette import palette_hex_groups  # noqa: E402

# ---------------------------------------------------------------------------
# 通用常量 / 预览色
# ---------------------------------------------------------------------------

SEASON_IDS = ["spring", "summer", "autumn", "winter"]
PATCH_ID = {s: f"season_{s}_patch" for s in SEASON_IDS}
PATCH_FILE = {s: f"season_{s}_patch.png" for s in SEASON_IDS}
PARTICLE_FILES = {p: f"{p}.png" for p in SA.PARTICLE_IDS}

SEASON_PATCH_LABEL = {
    "spring": "new grass tufts | pink blossoms | fallen petals | mossy green wash",
    "summer": "clover + lucky 4-leaf | sun-gold flowers | broad leaves | deep leaf shadow",
    "autumn": "maple / ginkgo / oval leaf piles | twigs | acorn | red berries",
    "winter": "snow mounds | frost dusting | dry grass stalks | pine sprigs | red berries",
}
SEASON_SHORT = {"spring": "SPRING", "summer": "SUMMER", "autumn": "AUTUMN", "winter": "WINTER"}

PARTICLE_INFO = {
    "particle_spring_petal": dict(label="spring petal", season="spring", w=12, h=12, usage="春季飘落花瓣（单瓣）", motion="drift down-left with sine sway; optionally flipX/two-axis slow rotation via scaleX crossing 0; 1-2 fps wobble / position at 60fps", optional=False),
    "particle_summer_pollen": dict(label="summer pollen", season="summer", w=16, h=16, usage="夏季阳光尘 / 花粉萤点（四芒星 + 柔光）", motion="slow upward/diagonal float + alpha pulse 0.55..1.0 + slight sway; sparse", optional=False),
    "particle_summer_leaf": dict(label="summer leaf", season="summer", w=16, h=16, usage="夏季偶发鲜绿落叶（补充）", motion="occasional gust leaf: drift + sway + occasional flip", optional=True),
    "particle_autumn_leaf": dict(label="autumn leaf", season="autumn", w=16, h=16, usage="秋季金橙枫叶（主粒子）", motion="falling leaf: vertical drop + horizontal sine sway, 2-3 tilt phases (e.g. scaleX 1 / 0.2 / -1) or slow rotation; 6-10 px/s down", optional=False),
    "particle_winter_snow": dict(label="winter snow", season="winter", w=16, h=16, usage="冬季六角雪花 / 雪晶", motion="snowfall: fall + gentle horizontal sine sway; 1x at mid distance, optional 0.75x via integer-safe 1x/2x only", optional=False),
    "particle_rain_drop": dict(label="rain drop", season="weather", w=4, h=12, usage="雨滴（light_rain / heavy_rain；可选）", motion="fast fall streak (300-520 px/s), slight 8-12deg slant via node angle; alpha 0.7-0.95", optional=True),
    "particle_heat_shimmer": dict(label="heat shimmer", season="weather", w=16, h=16, usage="高温热浪 / 上升热气（high_heat；可选）", motion="loop upward with low alpha 0.55-0.9 and slight X sway; best over hot floors/灶台/路面, 1x-2x", optional=True),
}

BG = (30, 43, 45, 255)
BG_HEAD = (24, 36, 38, 255)
BG_PANEL = (25, 38, 40, 255)
PAPER = (251, 242, 221, 255)
DIM = (182, 195, 182, 255)
ACCENT = (238, 168, 96, 255)
GOLD_TXT = (255, 230, 174, 255)
LINE = (67, 92, 94, 255)
NOTE = (140, 160, 151, 255)

SCENES = {
    "scene_shop": ART_ENV / "scene_shop.png",
    "scene_market": ART_ENV / "scene_market.png",
    "scene_old_street": ART_ENV / "scene_old_street.png",
}


def font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def t(draw, xy, s, size=13, fill=DIM, anchor="la"):
    draw.text(xy, s, font=font(size), fill=fill, anchor=anchor)


def checker(w, h, cell=16, c1=(41, 57, 59, 255), c2=(46, 63, 64, 255)):
    im = Image.new("RGBA", (w, h), c1)
    d = ImageDraw.Draw(im)
    for yy in range(0, h, cell):
        for xx in range(0, w, cell):
            if (xx // cell + yy // cell) % 2:
                d.rectangle([xx, yy, xx + cell - 1, yy + cell - 1], fill=c2)
    return im


def scale_nearest(im, k):
    return im.resize((im.width * k, im.height * k), Image.Resampling.NEAREST)


def flatten(im, bg=BG):
    if im.mode != "RGBA":
        im = im.convert("RGBA")
    out = Image.new("RGBA", im.size, bg)
    out.alpha_composite(im)
    return out


def _pixels(im):
    """Pillow 12: getdata deprecation-free flattened values."""
    try:
        return list(im.get_flattened_data())
    except AttributeError:
        return list(im.getdata())


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def crop_flat(scene_key, box):
    """只读裁切 scene（不改原图），压平到不透明预览底（old_street 自带少量半透明暗角）。"""
    p = SCENES[scene_key]
    im = Image.open(p)
    c = im.crop((box[0], box[1], box[0] + box[2], box[1] + box[3]))
    return flatten(c, (35, 48, 50, 255))


def tile_into(canvas, scene_key, box, x, y, w, h):
    """把 scene 小裁片平铺填充预览区域（仅用于背景参考条）；严格裁剪到 w x h，不溢出。"""
    tile = crop_flat(scene_key, box)
    tw, th = tile.size
    region = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for yy in range(0, h, th):
        for xx in range(0, w, tw):
            part = tile.crop((0, 0, min(tw, w - xx), min(th, h - yy)))
            region.paste(part, (xx, yy))
    canvas.alpha_composite(region, (x, y))
    return


def put_patch(base, assets, pid, x, y, flip=False):
    p = assets[pid]
    if flip:
        p = p.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    base.alpha_composite(p, (x, y))


def put_particle(base, assets, pid, x, y, scale=1):
    p = assets[pid]
    if scale != 1:
        p = scale_nearest(p, scale)
    base.alpha_composite(p, (x, y))


# ---------------------------------------------------------------------------
# Preview 1 · season_patches_x4.png
# ---------------------------------------------------------------------------

def build_patches_x4(assets):
    cw, ch = 512, 256
    M, gap, lab = 28, 20, 28
    Wc = M * 2 + cw * 2 + gap
    header_h = 72
    desc_h = 26
    row_h = lab + ch + desc_h + 16
    first_y = header_h + 4
    footer_h = 42
    Hc = first_y + row_h * 2 + footer_h
    c = checker(Wc, Hc)
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, Wc, header_h], fill=BG_HEAD)
    d.rectangle([0, header_h - 2, Wc, header_h], fill=ACCENT)
    t(d, (M, 13), "SEASONAL PATCHES  /  pixel-v3", 26, GOLD_TXT)
    t(d, (M, 46), "4 reusable RGBA ground & foliage overlays  -  128x64  -  shown 4x nearest  -  transparent bg, 3px clear border  -  pixel-v1 palette", 12, DIM)
    t(d, (Wc - M, 20), "season_patches_x4.png", 16, ACCENT, "ra")
    t(d, (Wc - M, 43), "preview only  -  game assets are 1x", 11, DIM, "ra")
    for i, s in enumerate(SEASON_IDS):
        col, row = i % 2, i // 2
        x = M + col * (cw + gap)
        y = first_y + row * row_h
        pid = PATCH_ID[s]
        t(d, (x, y), f"{SEASON_SHORT[s]}  |  {PATCH_FILE[s]}", 16, GOLD_TXT)
        r = ImageDraw.Draw(c)
        r.rounded_rectangle([x - 6, y + lab - 6, x + cw + 6, y + lab + ch + 6], radius=8, fill=BG_PANEL, outline=LINE, width=1)
        c.alpha_composite(scale_nearest(assets[pid], 4), (x, y + lab))
        t(d, (x + 4, y + lab + ch + 10), SEASON_PATCH_LABEL[s], 11, NOTE)
    y_foot = first_y + 2 * row_h + 2
    t(d, (M, y_foot), "Style: 1px deep-ink outlines (ink #263638; plants #2A4536; warm #3E2B22; snow #4B6B74), hard edges, no AA, no baked text.", 12, DIM)
    t(d, (M, y_foot + 18), "Alpha is baked in the texture: washes 30-70a, ground shadows 40-72a, leaves / blossoms / snow 200-255a. Flip X for variety; no rotation or non-integer scaling.", 12, DIM)
    out = PREVIEW / "season_patches_x4.png"
    c.convert("RGB").save(out)
    return out, c.size


# ---------------------------------------------------------------------------
# Preview 2 · particles_x4.png / particles_x6.png
# ---------------------------------------------------------------------------

def build_particles_x4(assets):
    names = SA.PARTICLE_IDS
    cols = len(names)
    left = 118
    cellw = 92
    rowh = 92
    header_h, label_h = 60, 30
    cols_w = cols * cellw
    Wc = left + cols_w + 22
    footer_h = 68
    Hc = header_h + label_h + rowh * 3 + 12 + footer_h
    c = Image.new("RGBA", (Wc, Hc), BG)
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, Wc, header_h], fill=BG_HEAD)
    d.rectangle([0, header_h - 2, Wc, header_h], fill=ACCENT)
    t(d, (22, 12), "SEASONAL PARTICLES  /  pixel-v3", 23, GOLD_TXT)
    t(d, (22, 40), "7 transparent sprites, shown 4x nearest on three backdrops  -  source pixels 4x12 to 16x16", 11, DIM)
    t(d, (Wc - 18, 18), "particles_x4.png", 15, ACCENT, "ra")
    d.rectangle([0, header_h, left - 4, Hc - footer_h], fill=(26, 38, 40, 255))
    # column labels
    for i, pid in enumerate(names):
        cx = left + i * cellw + cellw // 2
        label = pid.replace("particle_", "")
        t(d, (cx, header_h + 5), label, 11, PAPER, "ma")
        t(d, (cx, header_h + 18), f"{PARTICLE_INFO[pid]['w']}x{PARTICLE_INFO[pid]['h']}", 9, NOTE, "ma")
    # rows backdrops
    row_labels = [("ON DARK", "transparent check"), ("ON WOOD", "scene_shop floor"), ("ON STONE", "old_street road")]
    for r in range(3):
        y = header_h + label_h + r * rowh
        x = left
        if r == 0:
            d.rectangle([left, y, left + cols_w, y + rowh - 8], fill=(34, 49, 51, 255))
        elif r == 1:
            tile_into(c, "scene_shop", (360, 360, 96, 92), left, y, cols_w, rowh - 8)
        else:
            tile_into(c, "scene_old_street", (760, 400, 96, 92), left, y, cols_w, rowh - 8)
        t(d, (16, y + 28), row_labels[r][0], 12, GOLD_TXT)
        t(d, (16, y + 45), row_labels[r][1], 10, DIM)
        # particles
        for i, pid in enumerate(names):
            p = assets[pid]
            big = scale_nearest(p, 4)
            cx = left + i * cellw + cellw // 2
            cy = y + (rowh - 8) // 2
            c.alpha_composite(big, (cx - big.width // 2, cy - big.height // 2))
        # subtle row separator
        d.line([(0, y + rowh - 8), (Wc, y + rowh - 8)], fill=(46, 62, 64, 255), width=1)
    y0 = header_h + label_h + 3 * rowh + 8
    t(d, (22, y0), "Season map: spring -> spring_petal | summer -> summer_pollen + summer_leaf | autumn -> autumn_leaf | winter -> winter_snow", 10, PAPER)
    t(d, (22, y0 + 16), "Weather hints: light_rain / heavy_rain -> rain_drop | high_heat -> heat_shimmer | sunny -> summer_pollen.  Runtime 1x (1x-2x integer).", 10, DIM)
    t(d, (22, y0 + 32), "Source alpha is baked; preview shown 4x nearest-neighbour on 3 backdrops. Single-frame sprites: animate position / sway / flip in runtime.", 10, NOTE)
    out = PREVIEW / "particles_x4.png"
    c.convert("RGB").save(out)
    return out, c.size


def build_particles_x6(assets):
    items = [
        ("particle_spring_petal", "spring petal", "12x12"),
        ("particle_summer_pollen", "summer pollen", "16x16"),
        ("particle_autumn_leaf", "autumn leaf", "16x16"),
        ("particle_winter_snow", "winter snow", "16x16"),
    ]
    left = 86
    cellw = 112
    rowh = 106
    header_h, label_h = 56, 28
    cols_w = len(items) * cellw
    Wc = left + cols_w + 22
    footer_h = 44
    Hc = header_h + label_h + rowh * 2 + 10 + footer_h
    c = Image.new("RGBA", (Wc, Hc), BG)
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, Wc, header_h], fill=BG_HEAD)
    d.rectangle([0, header_h - 2, Wc, header_h], fill=ACCENT)
    t(d, (20, 10), "CORE SEASON PARTICLES  /  x6", 21, GOLD_TXT)
    t(d, (20, 36), "single-frame sprites - animate in runtime (fall / sway / float)", 11, DIM)
    t(d, (Wc - 16, 18), "particles_x6.png", 14, ACCENT, "ra")
    d.rectangle([0, header_h, left - 4, Hc - footer_h], fill=(26, 38, 40, 255))
    for i, (pid, lab, dims) in enumerate(items):
        cx = left + i * cellw + cellw // 2
        t(d, (cx, header_h + 4), lab, 12, PAPER, "ma")
        t(d, (cx, header_h + 18), dims, 9, NOTE, "ma")
    for r in range(2):
        y = header_h + label_h + r * rowh
        if r == 0:
            d.rectangle([left, y, left + cols_w, y + rowh - 8], fill=(36, 51, 53, 255))
        else:
            tile_into(c, "scene_shop", (360, 360, 96, 96), left, y, cols_w, rowh - 8)
        t(d, (14, y + 34), "DARK" if r == 0 else "WOOD", 12, GOLD_TXT)
        t(d, (14, y + 51), "teal bg" if r == 0 else "shop floor", 10, DIM)
        for i, (pid, lab, dims) in enumerate(items):
            big = scale_nearest(assets[pid], 6)
            cx = left + i * cellw + cellw // 2
            cy = y + (rowh - 8) // 2
            c.alpha_composite(big, (cx - big.width // 2, cy - big.height // 2))
    y0 = header_h + label_h + 2 * rowh + 6
    t(d, (20, y0), "All 7 particles + on-stone readability: see particles_x4.png.", 10, PAPER)
    t(d, (20, y0 + 15), "Source pixels 1:1; preview 6x nearest; transparent bg; no blur. Single-frame - animate in runtime.", 10, DIM)
    out = PREVIEW / "particles_x6.png"
    c.convert("RGB").save(out)
    return out, c.size


# ---------------------------------------------------------------------------
# Preview 3 · season_patches_on_floors.png
# ---------------------------------------------------------------------------

FLOOR_SWATCHES = [
    ("scene_shop", (360, 360, 176, 80), "scene_shop.png / wood floor"),
    ("scene_market", (850, 420, 176, 80), "scene_market.png / stone aisle"),
    ("scene_old_street", (760, 400, 176, 80), "scene_old_street.png / old flagstone"),
]
FLOOR_PARTICLES = {
    "spring": ["particle_spring_petal"],
    "summer": ["particle_summer_pollen"],
    "autumn": ["particle_autumn_leaf"],
    "winter": ["particle_winter_snow"],
}


def build_floors(assets):
    left = 196
    cellw, cellh = 352, 160
    colgap = 14
    header_h = 66
    label_h = 26
    rowgap = 22
    footer_h = 40
    Wc = 24 + left + 3 * cellw + 2 * colgap + 24
    Hc = header_h + label_h + 4 * (cellh + rowgap) + footer_h
    c = checker(Wc, Hc)
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, Wc, header_h], fill=BG_HEAD)
    d.rectangle([0, header_h - 2, Wc, header_h], fill=ACCENT)
    t(d, (24, 11), "PATCHES ON SCENE FLOORS  /  compatibility preview", 23, GOLD_TXT)
    t(d, (24, 41), "1x patch in a 176x80 crop of each real scene, cell shown 2x nearest  -  scene PNGs are NOT modified", 12, DIM)
    t(d, (Wc - 22, 20), "season_patches_on_floors.png", 14, ACCENT, "ra")
    # column headers
    for ci, (scene, box, label) in enumerate(FLOOR_SWATCHES):
        x = 24 + left + ci * (cellw + colgap)
        t(d, (x + cellw // 2, header_h + 5), label, 12, PAPER, "ma")
    t(d, (24, header_h + 5), "SEASON / patch", 11, NOTE)
    for ri, s in enumerate(SEASON_IDS):
        y = header_h + label_h + ri * (cellh + rowgap)
        t(d, (24, y + 26), SEASON_SHORT[s], 18, GOLD_TXT)
        t(d, (24, y + 51), PATCH_FILE[s], 10, DIM)
        for k, word in enumerate(SEASON_PATCH_LABEL[s].split(" | ")[:2]):
            t(d, (24, y + 68 + k * 14), "- " + word, 9, NOTE)
        for ci, (scene, box, label) in enumerate(FLOOR_SWATCHES):
            x = 24 + left + ci * (cellw + colgap)
            cell = crop_flat(scene, box)
            put_patch(cell, assets, PATCH_ID[s], 24, 5)
            # one tiny particle accent per cell (1x)
            pname = FLOOR_PARTICLES[s][0]
            ppos = [(118, 14), (54, 76), (138, 54)][ci]
            put_particle(cell, assets, pname, ppos[0], ppos[1], 1 if s != "spring" else 1)
            big = scale_nearest(cell, 2)
            c.alpha_composite(big, (x, y))
            dd = ImageDraw.Draw(c)
            dd.rectangle([x - 1, y - 1, x + cellw, y + cellh], outline=(96, 124, 124, 255), width=1)
    fy = header_h + label_h + 4 * (cellh + rowgap) + 4
    t(d, (24, fy), "Swatch crops (scene px): shop (360,360,176,80)  |  market (850,420,176,80)  |  old_street (760,400,176,80).  Patch alpha is baked; composited with normal alpha blend.", 11, DIM)
    t(d, (24, fy + 16), "The patch content floats ~3-4 px inside its 128x64 rect so it can be scattered or repeated without visible hard edges.", 11, NOTE)
    out = PREVIEW / "season_patches_on_floors.png"
    c.convert("RGB").save(out)
    return out, c.size


# ---------------------------------------------------------------------------
# Preview 4 · scene overlays
# ---------------------------------------------------------------------------

OVERLAY_SPECS = [
    dict(
        key="overlay_shop_spring", scene="scene_shop", crop=(40, 356, 640, 334), season="spring",
        placements=[(0, 18, False), (296, 6, True), (470, 92, False), (300, 158, True), (52, 234, False), (452, 198, True)],
        particles=[("particle_spring_petal", x, y, sc) for (x, y, sc) in [
            (24, 96, 1), (144, 22, 2), (214, 50, 1), (360, 30, 2), (420, 128, 1), (530, 46, 1), (588, 150, 1),
            (330, 240, 1), (200, 286, 2), (120, 188, 1), (608, 262, 1), (392, 180, 1), (540, 290, 1), (350, 300, 1),
            (266, 112, 1), (588, 318, 1), (64, 150, 1), (560, 318, 1),
        ]],
    ),
    dict(
        key="overlay_market_summer", scene="scene_market", crop=(120, 300, 780, 400), season="summer",
        placements=[(60, 22, False), (250, 30, True), (470, 12, False), (650, 36, True), (10, 150, False), (300, 170, True), (540, 166, False)],
        particles=[
            ("particle_summer_pollen", 90, 80, 1), ("particle_summer_pollen", 180, 120, 1), ("particle_summer_pollen", 330, 60, 1),
            ("particle_summer_pollen", 410, 110, 1), ("particle_summer_pollen", 520, 40, 1), ("particle_summer_pollen", 610, 130, 1),
            ("particle_summer_pollen", 700, 80, 1), ("particle_summer_pollen", 160, 220, 1), ("particle_summer_pollen", 420, 210, 1),
            ("particle_summer_pollen", 590, 250, 1), ("particle_summer_pollen", 720, 180, 1), ("particle_summer_pollen", 270, 310, 1),
            ("particle_summer_pollen", 680, 330, 1), ("particle_summer_pollen", 95, 330, 1), ("particle_summer_pollen", 360, 120, 2),
            ("particle_summer_pollen", 565, 90, 2), ("particle_summer_pollen", 220, 200, 2), ("particle_summer_leaf", 320, 120, 1),
            ("particle_summer_leaf", 650, 200, 1),
        ],
    ),
    dict(
        key="overlay_old_street_autumn", scene="scene_old_street", crop=(640, 300, 910, 420), season="autumn",
        placements=[(10, 34, False), (186, 12, True), (420, 24, False), (640, 16, True), (780, 40, False),
                    (150, 152, True), (530, 140, False), (740, 140, True), (30, 300, False), (560, 292, True)],
        particles=[
            ("particle_autumn_leaf", 70, 120, 1), ("particle_autumn_leaf", 260, 90, 1), ("particle_autumn_leaf", 340, 140, 1),
            ("particle_autumn_leaf", 470, 190, 1), ("particle_autumn_leaf", 600, 70, 1), ("particle_autumn_leaf", 700, 110, 1),
            ("particle_autumn_leaf", 860, 180, 1), ("particle_autumn_leaf", 560, 230, 1), ("particle_autumn_leaf", 300, 250, 1),
            ("particle_autumn_leaf", 110, 250, 1), ("particle_autumn_leaf", 680, 260, 1), ("particle_autumn_leaf", 800, 300, 1),
            ("particle_autumn_leaf", 380, 300, 1), ("particle_autumn_leaf", 240, 190, 1), ("particle_autumn_leaf", 40, 200, 1),
            ("particle_autumn_leaf", 880, 60, 1), ("particle_autumn_leaf", 750, 60, 1), ("particle_autumn_leaf", 520, 60, 1),
            ("particle_autumn_leaf", 320, 80, 2), ("particle_autumn_leaf", 620, 120, 2), ("particle_autumn_leaf", 460, 270, 2),
            ("particle_autumn_leaf", 840, 230, 2),
        ],
    ),
    dict(
        key="overlay_shop_winter", scene="scene_shop", crop=(40, 356, 640, 334), season="winter",
        placements=[(0, 18, False), (300, 8, True), (470, 94, False), (300, 160, True), (55, 236, False), (455, 200, True)],
        particles=[
            ("particle_winter_snow", 34, 70, 1), ("particle_winter_snow", 96, 40, 2), ("particle_winter_snow", 180, 130, 1),
            ("particle_winter_snow", 260, 46, 1), ("particle_winter_snow", 330, 120, 1), ("particle_winter_snow", 402, 60, 2),
            ("particle_winter_snow", 520, 44, 1), ("particle_winter_snow", 570, 124, 1), ("particle_winter_snow", 604, 150, 1),
            ("particle_winter_snow", 310, 222, 1), ("particle_winter_snow", 210, 258, 2), ("particle_winter_snow", 70, 196, 1),
            ("particle_winter_snow", 566, 252, 1), ("particle_winter_snow", 350, 286, 1), ("particle_winter_snow", 560, 306, 1),
        ],
    ),
]

HEAD_H = 46


def compose_overlay(assets, spec):
    scene, crop = spec["scene"], spec["crop"]
    x0, y0, w, h = crop
    base = crop_flat(scene, crop)
    for (px, py, flip) in spec["placements"]:
        put_patch(base, assets, PATCH_ID[spec["season"]], px, py, flip)
    for (pid, px, py, sc) in spec["particles"]:
        put_particle(base, assets, pid, px, py, sc)
    Wc, Hc = w + 24, HEAD_H + h + 12
    c = Image.new("RGBA", (Wc, Hc), BG)
    c.alpha_composite(base, (12, HEAD_H))
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, Wc, HEAD_H], fill=BG_HEAD)
    d.rectangle([0, HEAD_H - 2, Wc, HEAD_H], fill=ACCENT)
    fname = spec["key"] + ".png"
    t(d, (12, 7), fname, 15, GOLD_TXT)
    t(d, (Wc - 12, 9), "preview only  -  base scene PNG untouched", 10, DIM, "ra")
    t(d, (12, 25), f"{scene}.png crop x{x0}..{x0+w}, y{y0}..{y0+h}  |  {len(spec['placements'])} x {PATCH_FILE[spec['season']]} (1x, some flipX) + {len(spec['particles'])} particles (1x / 2x)", 10, DIM)
    out = PREVIEW / fname
    c.convert("RGB").save(out)
    return out, c.size


# ---------------------------------------------------------------------------
# Preview 5 · overlay_scenes_seasons.png  (4 seasons x 3 scenes)
# ---------------------------------------------------------------------------

MATRIX_COLS = [
    ("scene_shop", (40, 330, 400, 180), "scene_shop.png  /  wood floor"),
    ("scene_market", (180, 300, 400, 180), "scene_market.png  /  aisle + stalls"),
    ("scene_old_street", (720, 360, 400, 180), "scene_old_street.png  /  old flagstones"),
]
MATRIX_PLACEMENTS = {
    "scene_shop": [(0, 14, False), (204, 8, True), (44, 56, False), (270, 94, True)],
    "scene_market": [(10, 32, False), (150, 24, True), (254, 76, False), (56, 108, True), (268, 112, False)],
    "scene_old_street": [(8, 22, False), (150, 28, True), (264, 62, False), (40, 102, True), (270, 112, False)],
}
MATRIX_PARTICLES = {
    "scene_shop": [(60, 100), (150, 150), (230, 58), (322, 130), (366, 42), (112, 52), (250, 150)],
    "scene_market": [(90, 92), (228, 120), (330, 58), (370, 128), (62, 70), (292, 150), (188, 142)],
    "scene_old_street": [(80, 120), (220, 80), (330, 128), (362, 48), (120, 158), (300, 40), (210, 148)],
}
MATRIX_PARTICLES_BY_SEASON = {
    "spring": ["particle_spring_petal"],
    "summer": ["particle_summer_pollen", "particle_summer_leaf"],
    "autumn": ["particle_autumn_leaf"],
    "winter": ["particle_winter_snow"],
}


def build_matrix(assets):
    tile_w, tile_h = 400, 180
    left = 132
    gap = 12
    header_h = 62
    colhead_h = 28
    rowgap = 18
    footer_h = 34
    Wc = 24 + left + 3 * tile_w + 2 * gap + 24
    Hc = header_h + colhead_h + 4 * (tile_h + rowgap) + footer_h
    c = checker(Wc, Hc)
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, Wc, header_h], fill=BG_HEAD)
    d.rectangle([0, header_h - 2, Wc, header_h], fill=ACCENT)
    t(d, (24, 10), "SEASON OVERLAY MATRIX  /  4 seasons x 3 scenes", 23, GOLD_TXT)
    t(d, (24, 39), "each tile: 400x180 crop of the real scene + 4-5 patches (1x, flipX) + particles (1x)  -  scene PNGs untouched  -  preview only", 11, DIM)
    t(d, (Wc - 22, 19), "overlay_scenes_seasons.png", 14, ACCENT, "ra")
    for ci, (scene, box, label) in enumerate(MATRIX_COLS):
        x = 24 + left + ci * (tile_w + gap)
        t(d, (x + tile_w // 2, header_h + 6), label, 12, PAPER, "ma")
    for ri, s in enumerate(SEASON_IDS):
        y = header_h + colhead_h + ri * (tile_h + rowgap)
        t(d, (24, y + 44), SEASON_SHORT[s], 18, GOLD_TXT)
        t(d, (24, y + 70), PATCH_FILE[s], 10, DIM)
        plabel = {"spring": "particle: petal", "summer": "pollen + leaf", "autumn": "particle: autumn leaf", "winter": "particle: snow"}[s]
        t(d, (24, y + 86), plabel, 9, NOTE)
        for ci, (scene, box, label) in enumerate(MATRIX_COLS):
            x = 24 + left + ci * (tile_w + gap)
            base = crop_flat(scene, box)
            for (px, py, flip) in MATRIX_PLACEMENTS[scene]:
                put_patch(base, assets, PATCH_ID[s], px, py, flip)
            pids = MATRIX_PARTICLES_BY_SEASON[s]
            positions = MATRIX_PARTICLES[scene]
            for k, (px, py) in enumerate(positions):
                pid = pids[0] if (k < 4 or len(pids) == 1) else pids[k % len(pids)]
                put_particle(base, assets, pid, px, py, 1)
            c.alpha_composite(base, (x, y))
            dd = ImageDraw.Draw(c)
            dd.rectangle([x - 1, y - 1, x + tile_w, y + tile_h], outline=(96, 124, 124, 255), width=1)
    fy = header_h + colhead_h + 4 * (tile_h + rowgap) + 2
    t(d, (24, fy), "Larger 1:1 crops: overlay_shop_spring.png / overlay_market_summer.png / overlay_old_street_autumn.png / overlay_shop_winter.png  |  render seed: deterministic.", 11, DIM)
    out = PREVIEW / "overlay_scenes_seasons.png"
    c.convert("RGB").save(out)
    return out, c.size


# ---------------------------------------------------------------------------
# Cocos Creator .meta (image importer + texture / sprite-frame subMetas)
# 从现有 assets/resources/art 下的 image .meta 模板复制结构；uuid 为 uuid5（确定性），
# filter nearest；不产生 importer "*"。
# ---------------------------------------------------------------------------

META_NS = uuid.UUID("8b6f3d1a-6c2e-5f4b-9d7a-2e1c0b9a8f70")


def meta_uuid(name):
    return str(uuid.uuid5(META_NS, f"seasons/{name}"))


def make_image_meta(name, w, h):
    uid = meta_uuid(name)
    tex_uid = uid + "@6c48a"
    sf_uid = uid + "@f9941"
    hw, hh = w / 2.0, h / 2.0
    return {
        "ver": "1.0.27",
        "importer": "image",
        "imported": True,
        "uuid": uid,
        "files": [".json", ".png"],
        "subMetas": {
            "6c48a": {
                "importer": "texture",
                "uuid": tex_uid,
                "displayName": name,
                "id": "6c48a",
                "name": "texture",
                "userData": {
                    "wrapModeS": "clamp-to-edge",
                    "wrapModeT": "clamp-to-edge",
                    "imageUuidOrDatabaseUri": uid,
                    "isUuid": True,
                    "visible": False,
                    "minfilter": "nearest",
                    "magfilter": "nearest",
                    "mipfilter": "none",
                    "anisotropy": 0,
                },
                "ver": "1.0.22",
                "imported": True,
                "files": [".json"],
                "subMetas": {},
            },
            "f9941": {
                "importer": "sprite-frame",
                "uuid": sf_uid,
                "displayName": name,
                "id": "f9941",
                "name": "spriteFrame",
                "userData": {
                    "trimThreshold": 1,
                    "rotated": False,
                    "offsetX": 0,
                    "offsetY": 0,
                    "trimX": 0,
                    "trimY": 0,
                    "width": w,
                    "height": h,
                    "rawWidth": w,
                    "rawHeight": h,
                    "borderTop": 0,
                    "borderBottom": 0,
                    "borderLeft": 0,
                    "borderRight": 0,
                    "packable": True,
                    "pixelsToUnit": 100,
                    "pivotX": 0.5,
                    "pivotY": 0.5,
                    "meshType": 0,
                    "vertices": {
                        "rawPosition": [-hw, -hh, 0, hw, -hh, 0, -hw, hh, 0, hw, hh, 0],
                        "indexes": [0, 1, 2, 2, 1, 3],
                        "uv": [0, h, w, h, 0, 0, w, 0],
                        "nuv": [0, 0, 1, 0, 0, 1, 1, 1],
                        "minPos": [-hw, -hh, 0],
                        "maxPos": [hw, hh, 0],
                    },
                    "isUuid": True,
                    "imageUuidOrDatabaseUri": tex_uid,
                    "atlasUuid": "",
                    "trimType": "auto",
                },
                "ver": "1.0.12",
                "imported": True,
                "files": [".json"],
                "subMetas": {},
            },
        },
        "userData": {
            "type": "sprite-frame",
            "fixAlphaTransparencyArtifacts": False,
            "hasAlpha": True,
            "redirect": tex_uid,
        },
    }


def make_dir_meta(name="seasons"):
    return {
        "ver": "1.2.0",
        "importer": "directory",
        "imported": True,
        "uuid": meta_uuid(name),
        "files": [],
        "subMetas": {},
        "userData": {},
    }


def write_metas(assets):
    """写健康 meta：已存在且有效则保留（避免重复运行刷 uuid）；否则生成确定性 uuid5 meta。"""
    info = {"folder": {}, "images": {}}
    folder_path = ART_ENV / "seasons.meta"
    folder_meta = make_dir_meta("seasons")
    if not folder_path.exists():
        folder_path.write_text(json.dumps(folder_meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    fdata = json.loads(folder_path.read_text(encoding="utf-8"))
    info["folder"] = {"path": str(folder_path.relative_to(ROOT)), "uuid": fdata.get("uuid"), "exists": True}
    for name in list(SA.PATCH_IDS) + list(SA.PARTICLE_IDS):
        w, h = assets[name].size
        mp = ART_SEASONS / f"{name}.png.meta"
        if not mp.exists():
            mp.write_text(json.dumps(make_image_meta(name, w, h), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        data = json.loads(mp.read_text(encoding="utf-8"))
        info["images"][name] = {
            "path": str(mp.relative_to(ROOT)),
            "uuid": data.get("uuid"),
            "textureUuid": data.get("subMetas", {}).get("6c48a", {}).get("uuid"),
            "spriteFrameUuid": data.get("subMetas", {}).get("f9941", {}).get("uuid"),
        }
    return info


def validate_meta(name, w, h, meta_path, folder_meta_path, checks, issues):
    def chk(label, ok, detail=""):
        checks.append({"check": label, "ok": bool(ok), "detail": str(detail)})
        if not ok:
            issues.append(f"{label}: {detail}")

    if not meta_path.exists():
        chk(f"meta-exists:{name}", False, str(meta_path))
        return
    try:
        data = json.loads(meta_path.read_text(encoding="utf-8"))
    except Exception as e:
        chk(f"meta-json:{name}", False, repr(e))
        return
    text = meta_path.read_text(encoding="utf-8")
    chk(f"meta-importer-image:{name}", data.get("importer") == "image", data.get("importer"))
    chk(f"meta-no-star-importer:{name}", '\"importer\": \"*\"' not in text and data.get("importer") != "*", "")
    chk(f"meta-imported:{name}", data.get("imported") is True, data.get("imported"))
    chk(f"meta-ver:{name}", data.get("ver") == "1.0.27", data.get("ver"))
    chk(f"meta-uuid-shape:{name}", bool(data.get("uuid")) and len(str(data.get("uuid"))) == 36, data.get("uuid"))
    chk(f"meta-files:{name}", data.get("files") == [".json", ".png"], data.get("files"))
    uid = data.get("uuid")
    subs = data.get("subMetas", {})
    tex = subs.get("6c48a", {})
    sf = subs.get("f9941", {})
    tu = tex.get("userData", {})
    chk(f"meta-texture-importer:{name}", tex.get("importer") == "texture" and tex.get("name") == "texture", tex.get("importer"))
    chk(f"meta-texture-uuid:{name}", tex.get("uuid") == f"{uid}@6c48a", tex.get("uuid"))
    chk(f"meta-texture-filter:{name}", tu.get("minfilter") == "nearest" and tu.get("magfilter") == "nearest" and tu.get("mipfilter") == "none", f"{tu.get('minfilter')}/{tu.get('magfilter')}/{tu.get('mipfilter')}")
    chk(f"meta-texture-wrap:{name}", tu.get("wrapModeS") == "clamp-to-edge" and tu.get("wrapModeT") == "clamp-to-edge", f"{tu.get('wrapModeS')}/{tu.get('wrapModeT')}")
    chk(f"meta-texture-image-uri:{name}", tu.get("imageUuidOrDatabaseUri") == uid and tu.get("isUuid") is True, tu.get("imageUuidOrDatabaseUri"))
    chk(f"meta-texture-imported:{name}", tex.get("imported") is True and tex.get("ver") == "1.0.22", f"{tex.get('imported')}/{tex.get('ver')}")
    su = sf.get("userData", {})
    chk(f"meta-sf-importer:{name}", sf.get("importer") == "sprite-frame" and sf.get("name") == "spriteFrame", sf.get("importer"))
    chk(f"meta-sf-uuid:{name}", sf.get("uuid") == f"{uid}@f9941", sf.get("uuid"))
    chk(f"meta-sf-size:{name}", su.get("width") == w and su.get("height") == h and su.get("rawWidth") == w and su.get("rawHeight") == h, f"{su.get('width')}x{su.get('height')}")
    chk(f"meta-sf-borders:{name}", all(su.get(k, 1) == 0 for k in ("borderTop", "borderBottom", "borderLeft", "borderRight")), "")
    chk(f"meta-sf-pivot:{name}", su.get("pivotX") == 0.5 and su.get("pivotY") == 0.5 and su.get("pixelsToUnit") == 100, f"{su.get('pivotX')},{su.get('pivotY')}")
    chk(f"meta-sf-image-uri:{name}", su.get("imageUuidOrDatabaseUri") == f"{uid}@6c48a" and su.get("isUuid") is True, su.get("imageUuidOrDatabaseUri"))
    verts = su.get("vertices", {})
    rp = verts.get("rawPosition", [])
    uv = verts.get("uv", [])
    chk(f"meta-sf-vertices:{name}", len(rp) == 12 and len(uv) == 8 and verts.get("indexes") == [0, 1, 2, 2, 1, 3], f"rawPos={len(rp)} uv={len(uv)}")
    chk(f"meta-sf-uv:{name}", uv[:4] == [0, h, w, h], uv[:4])
    chk(f"meta-sf-imported:{name}", sf.get("imported") is True and sf.get("ver") == "1.0.12", f"{sf.get('imported')}/{sf.get('ver')}")
    top = data.get("userData", {})
    chk(f"meta-top-type:{name}", top.get("type") == "sprite-frame" and top.get("hasAlpha") is True, f"{top.get('type')}/{top.get('hasAlpha')}")
    chk(f"meta-top-redirect:{name}", top.get("redirect") == f"{uid}@6c48a", top.get("redirect"))
    # folder meta validated once outside
    return True


def validate_folder_meta(checks, issues):
    p = ART_ENV / "seasons.meta"
    checks.append({"check": "meta-folder-exists", "ok": p.exists(), "detail": str(p)})
    if not p.exists():
        issues.append("meta-folder-exists: missing")
        return
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:
        checks.append({"check": "meta-folder-json", "ok": False, "detail": repr(e)})
        issues.append("meta-folder-json")
        return
    ok = d.get("importer") == "directory" and d.get("imported") is True and d.get("ver") == "1.2.0" and len(str(d.get("uuid", ""))) == 36 and d.get("files") == []
    checks.append({"check": "meta-folder-healthy", "ok": bool(ok), "detail": f"importer={d.get('importer')} uuid={d.get('uuid')}"})
    if not ok:
        issues.append("meta-folder-healthy: bad folder meta")


# ---------------------------------------------------------------------------
# 校验
# ---------------------------------------------------------------------------

def validate_all(assets, scene_hashes_before, meta_info):
    checks, issues = [], []

    def chk(label, ok, detail=""):
        checks.append({"check": label, "ok": bool(ok), "detail": str(detail)[:400]})
        if not ok:
            issues.append(f"{label}: {detail}")

    # 1) assets: RGBA / sizes / alpha / bbox / coverage / hashes / meta
    for name, im in assets.items():
        exp = SA.EXPECTED_SIZE[name]
        p = ART_SEASONS / f"{name}.png"
        chk(f"asset-exists:{name}", p.exists(), str(p))
        disk = Image.open(p) if p.exists() else None
        chk(f"asset-mode-rgba:{name}", disk is not None and disk.mode == "RGBA", None if disk is None else disk.mode)
        chk(f"asset-size:{name}", disk is not None and disk.size == exp, None if disk is None else disk.size)
        arr = im.getchannel("A")
        ex = arr.getextrema()
        chk(f"asset-alpha-range:{name}", ex[0] == 0 and ex[1] == 255, ex)
        bbox = arr.getbbox()
        chk(f"asset-bbox-nonempty:{name}", bbox is not None and (bbox[2] - bbox[0]) >= min(6, exp[0]) and (bbox[3] - bbox[1]) >= min(6, exp[1]), bbox)
        a = _pixels(arr)
        n = len(a)
        transp = sum(1 for v in a if v == 0)
        solid = sum(1 for v in a if v >= 200)
        chk(f"asset-transparent-margin:{name}", transp / n >= 0.10, f"transp_ratio={transp / n:.3f}")
        colors = im.getcolors(maxcolors=1 << 20) or []
        chk(f"asset-color-variety:{name}", len(colors) >= 6, f"unique_colors={len(colors)}")
        # determinism: rebuild should equal bytes
        again = SA.build_all()[name]
        same = again.size == im.size and again.tobytes() == im.tobytes()
        chk(f"asset-deterministic:{name}", same, "rebuilt in memory")
        # meta checks
        validate_meta(name, exp[0], exp[1], ART_SEASONS / f"{name}.png.meta", ART_ENV / "seasons.meta", checks, issues)

    # patch-specific checks
    for s in SEASON_IDS:
        name = PATCH_ID[s]
        im = assets[name]
        al = im.getchannel("A")
        w, h = im.size
        arr = al.load()
        border_ok = True
        m = 3
        for x in range(w):
            for y in list(range(m)) + list(range(h - m, h)):
                if arr[x, y] != 0:
                    border_ok = False
        for y in range(h):
            for x in list(range(m)) + list(range(w - m, w)):
                if arr[x, y] != 0:
                    border_ok = False
        chk(f"patch-clear-border3:{name}", border_ok, "3px fully transparent perimeter")
        bbox = al.getbbox()
        chk(f"patch-bbox-inside-margin:{name}", bbox is not None and bbox[0] >= m and bbox[1] >= m and bbox[2] <= w - m and bbox[3] <= h - m, bbox)
        data = _pixels(al)
        cov = sum(1 for v in data if v > 0) / len(data)
        opaque = sum(1 for v in data if v >= 200) / len(data)
        chk(f"patch-coverage:{name}", 0.35 <= cov <= 0.62, f"alpha>0={cov:.3f}")
        chk(f"patch-solid-ratio:{name}", 0.30 <= opaque <= 0.55, f"alpha>=200={opaque:.3f}")
        chk(f"patch-soft-alpha:{name}", 0 < sum(1 for v in data if 0 < v < 200) < len(data) * 0.35, "low-alpha washes/shadows present")
        chk(f"patch-tall-enough:{name}", bbox is not None and (bbox[3] - bbox[1]) >= 30, None if bbox is None else bbox[3] - bbox[1])
        chk(f"patch-wide-enough:{name}", bbox is not None and (bbox[2] - bbox[0]) >= 100, None if bbox is None else bbox[2] - bbox[0])

    # particle-specific checks
    for pid in SA.PARTICLE_IDS:
        im = assets[pid]
        w, h = im.size
        al = im.getchannel("A")
        data = _pixels(al)
        tr = sum(1 for v in data if v == 0) / len(data)
        chk(f"particle-transparent-bg:{pid}", tr >= 0.10, f"transparent_ratio={tr:.3f}")
        # 四角透明（雨滴也满足）
        corners = [al.getpixel((0, 0)), al.getpixel((w - 1, 0)), al.getpixel((0, h - 1)), al.getpixel((w - 1, h - 1))]
        chk(f"particle-corners-transparent:{pid}", all(v == 0 for v in corners), corners)
        chk(f"particle_tiny_size:{pid}", w <= 16 and h <= 16, f"{w}x{h}")

    # 2) meta folder + count
    validate_folder_meta(checks, issues)
    pngs = sorted(ART_SEASONS.glob("*.png"))
    chk("assets-png-count", len(pngs) == 11, [p.name for p in pngs])
    metas = sorted(ART_SEASONS.glob("*.png.meta"))
    chk("assets-meta-count", len(metas) == 11, [p.name for p in metas])
    chk("assets-folder-meta", (ART_ENV / "seasons.meta").exists(), str(ART_ENV / "seasons.meta"))

    # 3) source scenes untouched (hash before vs now and vs expected)
    for sk, p in SCENES.items():
        if p.exists():
            now = sha256_file(p)
            chk(f"scene-untouched:{sk}", now == scene_hashes_before.get(sk), f"{now[:12]} vs {scene_hashes_before.get(sk, '')[:12]}")
        else:
            chk(f"scene-present:{sk}", False, str(p))

    # 4) preview checks (files recorded after build; expect function sets required)
    return checks, issues


# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------

def main():
    print("== TASK-010B seasonal art pack / pixel-v3 ==")
    t0 = time.time()
    ART_SEASONS.mkdir(parents=True, exist_ok=True)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    DOC_DIR.mkdir(parents=True, exist_ok=True)

    scene_hashes_before = {k: sha256_file(v) for k, v in SCENES.items() if v.exists()}
    if len(scene_hashes_before) != 3:
        print("  [WARN] some base scene images missing; preview overlays may fail:", scene_hashes_before.keys())

    assets = SA.build_all()

    # 1) write assets (RGBA PNG)
    for name, im in assets.items():
        im.save(ART_SEASONS / f"{name}.png", "PNG")

    # 2) previews
    previews = []
    p, sz = build_patches_x4(assets); previews.append(dict(file=f"preview/{p.name}", width=sz[0], height=sz[1], purpose="4 patches at 4x on checker (inspection)"))
    p, sz = build_particles_x4(assets); previews.append(dict(file=f"preview/{p.name}", width=sz[0], height=sz[1], purpose="7 particles at 4x on dark / shop wood / old_street stone"))
    p, sz = build_particles_x6(assets); previews.append(dict(file=f"preview/{p.name}", width=sz[0], height=sz[1], purpose="core 4 season particles at 6x on dark / wood"))
    p, sz = build_floors(assets); previews.append(dict(file=f"preview/{p.name}", width=sz[0], height=sz[1], purpose="4x3 compatibility: each patch on real scene floor swatches at 2x"))
    for spec in OVERLAY_SPECS:
        p, sz = compose_overlay(assets, spec)
        previews.append(dict(file=f"preview/{p.name}", width=sz[0], height=sz[1], purpose="scene overlay preview (source scene untouched)", scene=spec["scene"], crop=list(spec["crop"]), season=spec["season"]))
    p, sz = build_matrix(assets); previews.append(dict(file=f"preview/{p.name}", width=sz[0], height=sz[1], purpose="4 seasons x 3 scene overlay matrix at 1x"))

    # 3) metas
    meta_info = write_metas(assets)

    # 4) validate
    checks, issues = validate_all(assets, scene_hashes_before, meta_info)
    # preview checks
    for pv in previews:
        p = HERE / pv["file"]
        ok = p.exists() and p.stat().st_size > 1000
        checks.append({"check": f"preview-exists:{Path(pv['file']).name}", "ok": bool(ok), "detail": f"{pv['width']}x{pv['height']} {p.stat().st_size if p.exists() else 0}B"})
        if ok:
            im = Image.open(p)
            checks.append({"check": f"preview-size:{Path(pv['file']).name}", "ok": im.size == (pv["width"], pv["height"]), "detail": str(im.size)})
        else:
            issues.append(f"preview-exists:{pv['file']}")
    required_previews = {"season_patches_x4.png", "season_patches_on_floors.png", "particles_x4.png", "particles_x6.png", "overlay_shop_spring.png", "overlay_market_summer.png", "overlay_old_street_autumn.png", "overlay_shop_winter.png", "overlay_scenes_seasons.png"}
    got = {Path(pv["file"]).name for pv in previews}
    checks.append({"check": "previews-required-set", "ok": required_previews.issubset(got), "detail": sorted(required_previews - got)})
    if not required_previews.issubset(got):
        issues.append("previews-required-set missing")

    # 5) build manifest
    files_sha = {}
    for name, im in assets.items():
        files_sha[name] = sha256_file(ART_SEASONS / f"{name}.png")

    patches_m = []
    for s in SEASON_IDS:
        name = PATCH_ID[s]
        im = assets[name]
        al = im.getchannel("A")
        data = _pixels(al)
        patches_m.append({
            "id": name,
            "season": s,
            "file": f"assets/resources/art/environment/seasons/{name}.png",
            "preview": f"art-source/pixel-v3/preview/season_patches_x4.png",
            "width": im.width, "height": im.height,
            "bytes": (ART_SEASONS / f"{name}.png").stat().st_size,
            "sha256": files_sha[name],
            "meta": f"assets/resources/art/environment/seasons/{name}.png.meta",
            "metaUuid": meta_info["images"][name]["uuid"],
            "usage": "可复用透明底季节地面/植被覆盖 patch；单张 128x64，可多次散点、叠放于 shop 木地板 / market 砖石 / old_street 青石板；alpha 已烘焙，无需运行时透明度。",
            "content": SEASON_PATCH_LABEL[s],
            "alphaCoverage": round(sum(1 for v in data if v > 0) / len(data), 4),
            "solidCoverage": round(sum(1 for v in data if v >= 200) / len(data), 4),
            "bbox": list(al.getbbox()),
            "borderClearPx": 3,
            "suggestedPlacement": {
                "scale": 1, "flipXAllowed": True, "rotationAllowed": False,
                "avoid": ["non-integer scaling", "rotation (pixel grid)", "covering interactive markers / UI"],
                "perSceneCountHint": {"scene_shop": "2-4 near walls / window / entrance edges (interior; keep center walkway clear)", "scene_market": "4-6 on aisle margins / near stalls / dirt band", "scene_old_street": "5-8 on sidewalks / road edges / around trees"},
                "drawOrder": "above scene base sprite, below characters / interactive highlights / HUD",
            },
        })
    particles_m = []
    for pid in SA.PARTICLE_IDS:
        im = assets[pid]
        info = PARTICLE_INFO[pid]
        al = im.getchannel("A")
        data = _pixels(al)
        particles_m.append({
            "id": pid,
            "label": info["label"],
            "season": info["season"],
            "file": f"assets/resources/art/environment/seasons/{pid}.png",
            "preview": "art-source/pixel-v3/preview/particles_x4.png",
            "width": im.width, "height": im.height,
            "bytes": (ART_SEASONS / f"{pid}.png").stat().st_size,
            "sha256": files_sha[pid],
            "meta": f"assets/resources/art/environment/seasons/{pid}.png.meta",
            "metaUuid": meta_info["images"][pid]["uuid"],
            "usage": info["usage"],
            "motionHint": info["motion"],
            "optional": info["optional"],
            "transparentRatio": round(sum(1 for v in data if v == 0) / len(data), 4),
            "suggestedScale": [1, 2],
            "singleFrame": True,
        })

    previews_public = [{"file": "art-source/pixel-v3/" + pv["file"], **{k: v for k, v in pv.items() if k != "file"}} for pv in previews]
    overlay_spec_m = [{
        "preview": f"art-source/pixel-v3/preview/{sp['key']}.png",
        "sceneSource": f"assets/resources/art/environment/{sp['scene']}.png",
        "cropBoxPx": list(sp["crop"]),
        "season": sp["season"],
        "patch": PATCH_FILE[sp["season"]],
        "patchPlacements": [{"x": x, "y": y, "flipX": bool(f)} for (x, y, f) in sp["placements"]],
        "particlePlacements": [{"id": pid, "x": x, "y": y, "scale": sc} for (pid, x, y, sc) in sp["particles"]],
    } for sp in OVERLAY_SPECS]
    matrix_m = {
        "preview": "art-source/pixel-v3/preview/overlay_scenes_seasons.png",
        "tileSize": [400, 180],
        "scenes": [{"scene": s, "cropBoxPx": list(b), "label": lb, "placements": [{"x": x, "y": y, "flipX": bool(f)} for (x, y, f) in MATRIX_PLACEMENTS[s]], "particlePositions": [list(pt) for pt in MATRIX_PARTICLES[s]]} for (s, b, lb) in MATRIX_COLS],
        "seasons": [{"season": s, "patch": PATCH_FILE[s], "particles": MATRIX_PARTICLES_BY_SEASON[s]} for s in SEASON_IDS],
        "particleScales": 1,
    }

    palette_groups = palette_hex_groups()
    manifest = {
        "schemaVersion": 1,
        "pack": "pixel-v3-seasonal",
        "task": "TASK-010B",
        "title": "《小城有间店》季节视觉素材包（pixel-v3 seasonal pack）",
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "generator": {
            "entry": "art-source/pixel-v3/generate_seasons.py",
            "artModule": "art-source/pixel-v3/season_art.py",
            "runtime": "bundled Python 3.12 + Pillow 12.3 + numpy (offline, no downloads)",
            "deterministic": True,
            "seeds": {"spring": 20260321, "summer": 20260621, "autumn": 20260923, "winter": 20261221},
            "reuses": {"palette": "art-source/pixel-v1/palette.py", "outline": "art-source/pixel-v1/pixelkit.py (outlined helper)"},
            "writesOnly": ["art-source/pixel-v3/", "assets/resources/art/environment/seasons/", "assets/resources/art/environment/seasons.meta"],
            "doesNotTouch": ["existing scene PNGs", "existing .meta", "assets/scripts/**", "settings/**", "library/**", "docs/evidence/TASK-010B/art/README.md (hand-written)"],
        },
        "style": {
            "source": "pixel-v1 warm county-town palette, hard-edge pixel art, no anti-aliasing, no external assets/fonts/AI images",
            "outline": {"ink": "#263638", "plants": "#2A4536", "warm": "#3E2B22", "rose": "#5E3D46", "snow": "#4B6B74"},
            "paletteHexGroups": palette_groups,
            "keyColors": {
                "leaves": ["#D5E6A8", "#B2CF8C", "#8DB070", "#6D925D", "#50744E", "#375541"],
                "pink_blossom": ["#F8D3C8", "#E8ACA3", "#E8ACA3", "#D98285", "#FFF3EE"],
                "gold_orange": ["#EFBF60", "#FAD986", "#FFEFB5", "#E3913E", "#EB9350", "#FABB7A"],
                "brick_red": ["#BE634C", "#D67D61", "#A24E3D"],
                "snow": ["#FFF9EC", "#FFFBEF", "#FFFFFF", "#DCEBE7", "#B4DADF", "#8CBFCA"],
                "rain_teal": ["#EAF8FA", "#9AD8E2", "#5AA6BF", "#32667F"],
            },
            "alphaPolicy": "RGBA; background and >=3px patch border fully transparent (alpha 0, RGB zeroed). Patches bake soft washes (30-70a), ground shadows (40-72a), solid leaves/flowers/snow (200-255a). Snow is brightest. Particles fully transparent background; no premultiplied alpha.",
            "bakedText": False,
            "sizes": {"patch": [128, 64], "particles": {p: list(SA.EXPECTED_SIZE[p]) for p in SA.PARTICLE_IDS}},
        },
        "assets": {
            "root": "assets/resources/art/environment/seasons",
            "patches": patches_m,
            "particles": particles_m,
            "counts": {"patches": 4, "particles": 7, "pngs": 11, "metas": 11},
        },
        "seasonMapping": {
            "spring": {"patch": "season_spring_patch.png", "particles": ["particle_spring_petal.png"], "mood": "fresh light green, pink blossom, fallen petals, airy"},
            "summer": {"patch": "season_summer_patch.png", "particles": ["particle_summer_pollen.png", "particle_summer_leaf.png"], "mood": "lush deep green clover, sun-gold flowers, warm dapples, ladybug"},
            "autumn": {"patch": "season_autumn_patch.png", "particles": ["particle_autumn_leaf.png"], "mood": "gold / amber / rust leaf piles, twigs, acorns, berries"},
            "winter": {"patch": "season_winter_patch.png", "particles": ["particle_winter_snow.png"], "mood": "cream snow mounds with cool blue shadows, frost dusting, dry grass, pine, berries"},
            "weatherHints": {"sunny": ["particle_summer_pollen.png"], "cloudy": [], "light_rain": ["particle_rain_drop.png"], "heavy_rain": ["particle_rain_drop.png"], "high_heat": ["particle_heat_shimmer.png"], "snow": ["particle_winter_snow.png"]},
            "weatherHintsNote": "Hints only; weather/season runtime integration is NOT part of TASK-010B art scope. Names match TASK-010A weather ids where applicable (light_rain, heavy_rain, high_heat, snow, sunny, cloudy).",
        },
        "previews": previews_public,
        "overlayCompositions": overlay_spec_m,
        "overlayMatrix": matrix_m,
        "metas": {
            "folder": meta_info["folder"],
            "images": meta_info["images"],
            "template": "copied structure from existing assets/resources/art image .meta (image importer + texture subMeta 6c48a + sprite-frame subMeta f9941); uuid = uuid5 deterministic; filters nearest/nearest, mipmap none, wrap clamp-to-edge",
            "note": "Creator may re-import/refresh .meta on next editor open; runtime should load by resource path rather than hard-coded UUIDs. These metas were hand-written because desktop is locked and Creator GUI must not be used.",
        },
        "validation": {
            "totalChecks": len(checks),
            "failed": len(issues),
            "issues": issues,
            "qaReport": "art-source/pixel-v3/preview/qa-report.json",
            "checks": checks,
        },
        "integration": {
            "status": "assets + metas + previews + manifest only; NOT wired into TS/GameRuntime/H5 (main agent / later task)",
            "suggestedLoad": "resources.load('art/environment/seasons/<name>/spriteFrame', SpriteFrame) (path relative to assets/resources, no extension) or load PNG texture; Cocos Sprite with SpriteFrame keeps alpha.",
            "suggestedUsage": [
                "Create a season overlay node under the world layer, above environment sprite, below characters / labels / HUD.",
                "Scatter 2-8 patches per scene using a seeded deterministic placement table; allow horizontal flip only; keep full 128x64 sprites at 1x (do not rotate or scale non-integer).",
                "Particles: pooled Sprite nodes animated in runtime (drift / fall / sway / pulse); source is single-frame; set filter Point/Nearest, no mipmap; use 1x-2x integer size.",
                "On scene/season change: swap overlay sprite set; avoid allocating per-frame. Remove/hide when season changes; reset seeds per day/time as needed.",
                "Do not modify base scene PNGs; this pack is additive. Existing screen/camera transform applies equally to overlay layer.",
                "Shop is an interior: for spring on wood floor prefer sparse edge placement or petals only; previews use 6 patches to exercise alpha compatibility, not a prescribed density.",
            ],
            "notDone": ["runtime TS integration / weather coupling", "H5 screenshots or Creator editor import validation (session desktop locked; not run)", "animated particle sheets (single-frame only)", "multiple patch variants per season (single 128x64 per season; use flipX / scatter)", "palette consistency inside Cocos editor after import (unverified)"],
        },
        "files": [
            *[{"path": f"assets/resources/art/environment/seasons/{n}.png", "category": "asset-png", "width": assets[n].width, "height": assets[n].height, "bytes": (ART_SEASONS / f"{n}.png").stat().st_size, "sha256": files_sha[n]} for n in list(SA.PATCH_IDS) + list(SA.PARTICLE_IDS)],
            *[{"path": f"assets/resources/art/environment/seasons/{n}.png.meta", "category": "asset-meta", "bytes": (ART_SEASONS / f"{n}.png.meta").stat().st_size} for n in list(SA.PATCH_IDS) + list(SA.PARTICLE_IDS)],
            {"path": "assets/resources/art/environment/seasons.meta", "category": "asset-meta", "bytes": (ART_ENV / "seasons.meta").stat().st_size},
            *[{"path": HERE.name + "/" + pv["file"], "category": "preview", "width": pv["width"], "height": pv["height"], "bytes": (HERE / pv["file"]).stat().st_size} for pv in previews],
        ],
    }

    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # qa report
    qa = {
        "task": "TASK-010B", "pack": "pixel-v3-seasonal", "generatedAt": manifest["generatedAt"],
        "totalChecks": len(checks), "failed": len(issues), "issues": issues,
        "checks": checks,
        "assets": {n: {"sha256": files_sha[n], "size": list(assets[n].size)} for n in assets},
        "scenesUntouched": {k: {"before": scene_hashes_before.get(k), "after": sha256_file(v) if v.exists() else None} for k, v in SCENES.items()},
    }
    (PREVIEW / "qa-report.json").write_text(json.dumps(qa, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # manifest self-check
    reloaded = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    ok_manifest = reloaded["validation"]["totalChecks"] == len(checks) and reloaded["validation"]["failed"] == len(issues) and len(reloaded["assets"]["patches"]) == 4 and len(reloaded["assets"]["particles"]) == 7
    if not ok_manifest:
        issues.append("manifest-self-check failed")

    # clean debug leftovers
    shutil.rmtree(PREVIEW / "_debug", ignore_errors=True)

    print(f"assets: 11 PNG -> {ART_SEASONS.relative_to(ROOT)} (+ metas)")
    print(f"previews: {len(previews)} -> {PREVIEW.relative_to(ROOT)}")
    print(f"metas: 11 image .meta + seasons.meta")
    print(f"checks: {len(checks)} passed={sum(1 for c in checks if c['ok'])} failed={len(issues)}")
    for it in issues:
        print("  [FAIL]", it)
    print(f"manifest: {MANIFEST_PATH.relative_to(ROOT)}  ({MANIFEST_PATH.stat().st_size} B)")
    print(f"elapsed: {time.time() - t0:.2f}s")
    return 0 if not issues else 1


if __name__ == "__main__":
    raise SystemExit(main())
