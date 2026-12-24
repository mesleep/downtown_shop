"""TASK-012 town base map ground: paving, lawns, roads, sidewalks, curbs, crosswalks,
empty lots, notice board and street props. Logical grid 1024x768 (output 2048x1536 = x2).
All original procedural pixel art, coarse 2px-block style.
"""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw

from town_common import *  # noqa

LW, LH = 1024, 768

# ---------------------------------------------------------------------------
# geometry (logical px; screen = x2) -- FINAL TASK-012 coords (v2, 2026-12-25)
# screen y-down = 1536 - worldY (from locations.json / TOWN_FACADE_SLOTS / lead v2 message)
ROADS = [
    ("main_ew", 0, 384, 1024, 448),        # screen x0..2048, y768..896
    ("main_ns", 480, 0, 544, 768),         # screen x960..1088, y0..1536
    ("north_lane", 128, 160, 768, 224),    # screen x256..1536, y320..448
    ("south_lane", 128, 592, 896, 656),    # screen x256..1792, y1184..1312
    ("west_lane", 160, 160, 256, 624),     # screen x320..512, y320..1248
]

SIDEWALKS = [
    # EW main north y368..384 / south y448..464
    (0, 368, 160, 384), (256, 368, 480, 384), (544, 368, 1024, 384),
    (0, 448, 160, 464), (256, 448, 480, 464), (544, 448, 896, 464), (896, 448, 1024, 464),
    # NS main west x464..480 / east x544..560
    (464, 0, 480, 160), (464, 224, 480, 384), (464, 448, 480, 592), (464, 656, 480, 768),
    (544, 0, 560, 160), (544, 224, 560, 384), (544, 448, 560, 592), (544, 656, 560, 768),
    # north lane north y144..160 / south y224..240
    (128, 144, 160, 160), (256, 144, 480, 160), (544, 144, 768, 160),
    (128, 224, 160, 240), (256, 224, 480, 240), (544, 224, 768, 240),
    # south lane north y576..592 / south y656..672
    (128, 576, 160, 592), (256, 576, 480, 592), (544, 576, 896, 592),
    (128, 656, 160, 672), (256, 656, 480, 672), (544, 656, 896, 672),
    # west lane west x144..160 / east x256..272 (between lanes only)
    (144, 224, 160, 384), (144, 448, 160, 592),
    (256, 224, 272, 384), (256, 448, 272, 592),
]

# curbs: (y_top, x0, x1, is_north_curb) horizontal rows y..y+1; (x_left, y0, y1, is_west_curb) vertical cols x..x+1
H_CURBS = [
    (382, 0, 160, True), (382, 256, 480, True), (382, 544, 1024, True),
    (448, 0, 160, False), (448, 256, 480, False), (448, 544, 1024, False),
    (158, 128, 160, True), (158, 256, 480, True), (158, 544, 768, True),
    (224, 128, 160, False), (224, 256, 480, False), (224, 544, 768, False),
    (590, 128, 160, True), (590, 256, 480, True), (590, 544, 896, True),
    (656, 128, 160, False), (656, 256, 480, False), (656, 544, 896, False),
]
V_CURBS = [
    (478, 0, 160, True), (478, 224, 384, True), (478, 448, 592, True), (478, 656, 768, True),
    (544, 0, 160, False), (544, 224, 384, False), (544, 448, 592, False), (544, 656, 768, False),
    (158, 224, 384, True), (158, 448, 592, True),
    (256, 224, 384, False), (256, 448, 592, False),
]
CURBS = [(x0, y, x1, y + 2) for (y, x0, x1, _n) in H_CURBS] + [(x, y0, x + 2, y1) for (x, y0, y1, _w) in V_CURBS]

# crosswalk bar entries: ("h", x0, x1, y0, y1) horizontal bars spanning x; ("v", x0, x1, y0, y1) vertical bars spanning y
CROSSWALKS = []


def _cw_h(x0, x1, ys):
    for yy in ys:
        CROSSWALKS.append(("h", x0, x1, yy, yy + 4))


def _cw_v(xs, y0, y1):
    for xx in xs:
        CROSSWALKS.append(("v", xx, xx + 4, y0, y1))


def _cw_ns(y_north_band, y_south_band):
    """Zebra across NS main (x482..542) on north & south approaches (each 16 logical band)."""
    _cw_h(482, 542, (y_north_band + 2, y_north_band + 7, y_north_band + 12))
    _cw_h(482, 542, (y_south_band + 2, y_south_band + 7, y_south_band + 12))


def _cw_ew(y0, y1):
    """Zebra across EW roads on west (x464..480) & east (x544..560) approaches."""
    _cw_v((466, 471, 476), y0, y1)
    _cw_v((546, 551, 556), y0, y1)


def _cw_branch(y_north_band, y_south_band):
    """Zebra across west lane (x162..254) north & south approaches."""
    _cw_h(162, 254, (y_north_band + 2, y_north_band + 7, y_north_band + 12))
    _cw_h(162, 254, (y_south_band + 2, y_south_band + 7, y_south_band + 12))


def _cw_lane_we(y0, y1):
    """Zebra across horizontal lane on west (x144..160) & east (x256..272) approaches of a branch crossing."""
    _cw_v((146, 151, 156), y0, y1)
    _cw_v((258, 263, 268), y0, y1)


# central crossroads (NS x480..544, EW y384..448): bands y368..384 / y448..464; x464..480 / x544..560
_cw_ns(368, 448); _cw_ew(386, 446)
# NS x north lane (y160..224): bands y144..160 / y224..240; lane bands y162..222
_cw_ns(144, 224); _cw_ew(162, 222)
# NS x south lane (y592..656): bands y576..592 / y656..672; lane bands y594..654
_cw_ns(576, 656); _cw_ew(594, 654)
# west lane x north lane: south approach y224..240; lane west/east approaches x144..160 / 256..272, y162..222
_cw_branch(224, 224); _cw_lane_we(162, 222)
# west lane x main EW: north approach y368..384; south approach y448..464; EW west/east approaches y386..446
_cw_branch(368, 448); _cw_lane_we(386, 446)
# west lane x south lane: north approach y576..592; south lane west/east approaches y594..654 (no south approach; lane ends y624)
_cw_branch(576, 576); _cw_lane_we(594, 654)

# lawns (x0, y0, x1, y1, seed)
LAWNS = [
    (2, 2, 126, 142, 11),        # NW pocket park
    (274, 2, 462, 54, 14),       # north-centre strip above post office
    (274, 62, 286, 144, 13),     # west flank of post office
    (416, 62, 462, 144, 12),     # east flank of post office
    (562, 2, 1022, 142, 15),     # NE park
    (772, 162, 1022, 240, 16),   # east belt below north lane (east of its end x768)
    (686, 246, 838, 366, 17),    # mid-east garden (barber / hardware)
    (968, 258, 1022, 366, 18),   # east strip by hardware
    (2, 466, 34, 546, 26),       # west strip beside breakfast shop
    (2, 674, 272, 754, 19),      # SW park
    (274, 674, 462, 754, 20),    # south-central park
    (562, 674, 588, 754, 23),    # small strip beside photo studio
    (786, 466, 838, 570, 24),    # garden gap between wholesale & tailor
    (954, 466, 1022, 570, 25),   # east strip beyond tailor
    (832, 674, 1022, 752, 22),   # SE garden east of resident B
]

# lots & fixed objects (logical; x2 = screen)
SHOP_LOT = (272, 224, 160, 96)        # screen [544,448,320,192]
SHOP_PLAZA = (256, 320, 192, 64)      # screen [512,640,384,128]
WHOLESALE_LOT = (592, 448, 192, 112)  # screen [1184,896,384,224]
NOTICE_BOARD = (446, 336, 22, 28)     # screen [892,672,44,56]

# ---------------------------------------------------------------------------
# textures
# ---------------------------------------------------------------------------
def brick_fill(d, x, y, w, h, base, hi, lo, mortar, bw=8, bh=4, seed=0, outline=None):
    R = random.Random(seed)
    rect(d, x, y, w, h, mortar)
    for row, yy in enumerate(range(y, y + h, bh)):
        off = (row % 2) * (bw // 2)
        for xx in range(x - off, x + w, bw):
            xa, xb = max(x, xx + 1), min(x + w, xx + bw)
            ya, yb = yy + 1, min(y + h, yy + bh)
            if xb <= xa or yb <= ya:
                continue
            r = R.random()
            col = base if r < 0.62 else (hi if r < 0.82 else lo)
            rect(d, xa, ya, xb - xa, yb - ya, col)
            if R.random() < 0.35:
                hline(d, xa, xb - 2, ya, hi)
            if R.random() < 0.28:
                hline(d, xa, xb - 2, yb - 1, lo)
    if outline:
        rect(d, x, y, w, h, None, outline)


def plaster_fill(d, x, y, w, h, base, hi, lo, seed=0):
    R = random.Random(seed)
    rect(d, x, y, w, h, base)
    for _ in range((w * h) // 12):
        xa, ya = R.randrange(x, x + w), R.randrange(y, y + h)
        px(d, xa, ya, hi if R.random() < 0.55 else lo)
    for _ in range(max(1, (w * h) // 420)):
        bw, bh = R.randint(4, 11), R.randint(2, 6)
        xa = R.randint(x, max(x, x + w - bw)); ya = R.randint(y, max(y, y + h - bh))
        rect(d, xa, ya, bw, bh, lo if R.random() < 0.55 else hi)
    hline(d, x, x + w - 1, y, hi)
    vline(d, x, y, y + h - 1, hi)
    hline(d, x, x + w - 1, y + h - 1, lo)
    vline(d, x + w - 1, y, y + h - 1, lo)


def stone_fill(d, x, y, w, h, base, hi, lo, joint, bw=10, bh=6, seed=0):
    R = random.Random(seed)
    rect(d, x, y, w, h, joint)
    for row, yy in enumerate(range(y, y + h, bh)):
        off = (row % 2) * (bw // 2)
        for xx in range(x - off, x + w, bw):
            xa, xb = max(x, xx + 1), min(x + w, xx + bw)
            ya, yb = yy + 1, min(y + h, yy + bh)
            if xb <= xa or yb <= ya:
                continue
            r = R.random()
            rect(d, xa, ya, xb - xa, yb - ya, base if r < 0.65 else (hi if r < 0.82 else lo))
            hline(d, xa, xb - 2, ya, hi)
            if R.random() < 0.35:
                hline(d, xa + 2, xb - 3, yb - 1, lo)


def brick_paving(d, x, y, w, h, base, hi, lo, mortar, bw=14, bh=6, seed=0):
    """brick-style sidewalk paving using global coordinates so overlapping strips match."""
    R = random.Random(seed)
    rect(d, x, y, w, h, mortar)
    gy = (y // bh) * bh
    while gy < y + h:
        gr = gy // bh
        off = (gr % 2) * (bw // 2)
        gx = ((x - off) // bw) * bw + off
        while gx < x + w:
            xa, xb = max(x, gx + 1), min(x + w, gx + bw)
            ya, yb = max(y, gy + 1), min(y + h, gy + bh)
            if xb > xa and yb > ya:
                r = random.Random(seed * 100003 + gx * 131 + gy * 17).random()
                col = base if r < 0.58 else (hi if r < 0.82 else lo)
                rect(d, xa, ya, xb - xa, yb - ya, col)
                if r < 0.30:
                    hline(d, xa + 1, min(xb - 2, xa + 5), ya, hi)
                if r > 0.88:
                    hline(d, xa + 1, xb - 2, yb - 1, lo)
            gx += bw
        gy += bh


# ---------------------------------------------------------------------------
# ground / lawns
# ---------------------------------------------------------------------------
def draw_base_ground(d):
    rect(d, 0, 0, LW, LH, P['walk_base'])
    brick_paving(d, 0, 0, LW, LH, P['walk_base'], P['walk_light'], P['walk_dark'], P['walk_joint'], bw=18, bh=8, seed=3)
    # subtle large-scale tone variation in block paving
    R = random.Random(4)
    for _ in range(130):
        xa, ya = R.randrange(0, LW - 12), R.randrange(0, LH - 8)
        col = P['walk_light'] if R.random() < 0.5 else P['walk_dark']
        rect(d, xa, ya, R.randint(3, 9), R.randint(1, 2), col)
    for _ in range(90):
        xa, ya = R.randrange(0, LW), R.randrange(0, LH)
        px(d, xa, ya, P['walk_dark'] if R.random() < 0.5 else P['walk_light'])


def lawn(d, x0, y0, x1, y1, seed):
    R = random.Random(seed)
    rect(d, x0, y0, x1 - x0, y1 - y0, P['leaf'])
    w = x1 - x0
    # irregular edge: darker rim + pebbles
    for yy in range(y0, y1):
        for xx in range(x0, x1):
            edge = min(xx - x0, x1 - 1 - xx, yy - y0, y1 - 1 - yy)
            n = R.random()
            if edge < 2:
                if n < 0.55:
                    px(d, xx, yy, P['leaf_dark'] if n < 0.3 else P['leaf_mid'])
            else:
                c = P['leaf']
                if n < 0.10:
                    c = P['leaf_light']
                elif n < 0.18:
                    c = P['leaf_mid']
                elif n < 0.215:
                    c = P['leaf_dark']
                elif n < 0.24:
                    c = P['leaf_hi']
                px(d, xx, yy, c)
    # dappled patches
    for _ in range(max(2, (w * (y1 - y0)) // 420)):
        cx = R.randint(x0 + 6, x1 - 6); cy = R.randint(y0 + 4, y1 - 4)
        rx, ry = R.randint(5, 12), R.randint(3, 6)
        col = P['leaf_dark'] if R.random() < 0.55 else P['leaf_light']
        ell(d, cx - rx, cy - ry, cx + rx, cy + ry, col)
        for _ in range(max(4, rx)):
            xx = R.randint(max(x0, cx - rx), min(x1 - 1, cx + rx)); yy = R.randint(max(y0, cy - ry), min(y1 - 1, cy + ry))
            px(d, xx, yy, P['leaf_hi'] if col == P['leaf_dark'] else P['leaf_mid'])
    # tiny lawn flowers
    for _ in range(max(2, (w * (y1 - y0)) // 900)):
        xx = R.randint(x0 + 4, x1 - 5); yy = R.randint(y0 + 3, y1 - 4)
        col = R.choice([P['pink_hi'], P['gold_light'], P['white'], P['brick_hi']])
        px(d, xx, yy, col); px(d, xx + 1, yy, col); px(d, xx, yy + 1, col)
    # border rim
    rect(d, x0, y0, x1 - x0, y1 - y0, None, P['leaf_deep'])


def draw_lawns(d):
    for (x0, y0, x1, y1, seed) in LAWNS:
        lawn(d, x0, y0, x1, y1, seed)


# ---------------------------------------------------------------------------
# roads / sidewalks / curbs / crosswalks
# ---------------------------------------------------------------------------
def road_rect(d, x0, y0, x1, y1, seed=1):
    sh, sw = 8, 20
    rect(d, x0, y0, x1 - x0, y1 - y0, P['road_joint'])
    gy = (y0 // sh) * sh
    while gy < y1:
        gr = gy // sh
        off = (gr % 2) * (sw // 2)
        gx = ((x0 - off) // sw) * sw + off
        while gx < x1:
            xa, xb = max(x0, gx + 1), min(x1, gx + sw)
            ya, yb = max(y0, gy + 1), min(y1, gy + sh)
            if xb > xa and yb > ya:
                R = random.Random(seed * 7919 + gx * 37 + gy * 13)
                r = R.random()
                col = P['road_base'] if r < 0.62 else (P['road_light'] if r < 0.80 else P['road_dark'])
                rect(d, xa, ya, xb - xa, yb - ya, col)
                # worn top-left highlight / bottom-right shade
                hline(d, xa + 1, xb - 2, ya, P['road_light'] if r < 0.6 else P['road_base'])
                if r < 0.35:
                    hline(d, xa + 2, xb - 3, yb - 1, P['road_dark'])
                for _ in range(R.randint(0, 3)):
                    px(d, R.randint(xa, xb - 1), R.randint(ya + 1, yb - 1), R.choice([P['road_dark'], P['road_speck'], P['road_light']]))
            gx += sw
        gy += sh


def sidewalk_rect(d, x0, y0, x1, y1):
    brick_paving(d, x0, y0, x1 - x0, y1 - y0, P['walk_base'], P['walk_light'], P['walk_dark'], P['walk_joint'], bw=14, bh=6, seed=5)
    # joint shadow at road-side edges is provided by curbs; add a random worn pebble/dot
    R = random.Random(x0 * 31 + y0 * 17 + x1 + y1)
    for _ in range(max(1, ((x1 - x0) * (y1 - y0)) // 90)):
        xa, ya = R.randint(x0, x1 - 1), R.randint(y0, y1 - 1)
        px(d, xa, ya, P['walk_dark'] if R.random() < 0.5 else P['walk_light'])


def draw_roads(d):
    for (_, x0, y0, x1, y1) in ROADS:
        road_rect(d, x0, y0, x1, y1)
    # subtle worn lighter centre bands (dithered) along main EW (y384..448) & NS (x480..544)
    R = random.Random(77)
    for x in range(0, LW):
        for y in range(398, 434):
            if R.random() < 0.10:
                px(d, x, y, P['road_light'] if R.random() < 0.5 else P['road_base'])
    for y in range(0, LH):
        for x in range(494, 530):
            if R.random() < 0.09:
                px(d, x, y, P['road_light'] if R.random() < 0.5 else P['road_base'])


def draw_sidewalks(d):
    for (x0, y0, x1, y1) in SIDEWALKS:
        sidewalk_rect(d, x0, y0, x1, y1)


def draw_curbs(d):
    for (y, x0, x1, is_north) in H_CURBS:
        if is_north:
            hline(d, x0, x1 - 1, y - 1, P['walk_joint'])
            hline(d, x0, x1 - 1, y, P['curb'])
            hline(d, x0, x1 - 1, y + 1, P['curb_side'])
        else:
            hline(d, x0, x1 - 1, y, P['curb'])
            hline(d, x0, x1 - 1, y + 1, P['curb_side'])
            hline(d, x0, x1 - 1, y + 2, P['walk_joint'])
        for xx in range(x0 + 12, x1 - 2, 17):
            px(d, xx, y + 1, P['walk_joint']); px(d, xx, y, P['curb'])
    for (x, y0, y1, is_west) in V_CURBS:
        if is_west:
            vline(d, x - 1, y0, y1 - 1, P['walk_joint'])
            vline(d, x, y0, y1 - 1, P['curb'])
            vline(d, x + 1, y0, y1 - 1, P['curb_side'])
        else:
            vline(d, x, y0, y1 - 1, P['curb'])
            vline(d, x + 1, y0, y1 - 1, P['curb_side'])
            vline(d, x + 2, y0, y1 - 1, P['walk_joint'])
        for yy in range(y0 + 10, y1 - 2, 15):
            px(d, x + 1, yy, P['walk_joint']); px(d, x, yy, P['curb'])


def draw_crosswalks(d):
    """Bold cream zebra bars on dark stone road; thick 4 logical px (8 screen px) bars with 2px gaps."""
    R = random.Random(909)
    C_BAR = P["cream"]; C_HI = P["white"]; C_MID = C("#EFE2C0"); C_SHADE = C("#D6C59C")
    for (kind, x0, x1, y0, y1) in CROSSWALKS:
        if kind == "h":
            hgt = y1 - y0
            for yy in range(y0, y1):
                row = yy - y0
                for xx in range(x0, x1):
                    r = R.random()
                    if r < 0.022:
                        continue
                    col = C_BAR
                    if row == 0:
                        col = C_HI
                    elif row == hgt - 1:
                        col = C_SHADE
                    elif r < 0.075:
                        col = C_MID
                    px(d, xx, yy, col)
            # short wear nicks on a couple of bars
            for _ in range(2):
                nx = R.randint(x0 + 3, x1 - 8); ny = R.randint(y0 + 1, y1 - 2)
                hline(d, nx, nx + R.randint(2, 4), ny, P["road_base"] if R.random() < 0.6 else P["road_dark"])
        else:
            wid = x1 - x0
            for yy in range(y0, y1):
                for xx in range(x0, x1):
                    r = R.random()
                    if r < 0.022:
                        continue
                    colw = xx - x0
                    col = C_BAR
                    if colw == 0:
                        col = C_HI
                    elif colw == wid - 1:
                        col = C_SHADE
                    elif r < 0.075:
                        col = C_MID
                    px(d, xx, yy, col)
            for _ in range(2):
                ny = R.randint(y0 + 3, y1 - 8); nx = R.randint(x0 + 1, x1 - 2)
                vline(d, nx, ny, ny + R.randint(2, 4), P["road_base"] if R.random() < 0.6 else P["road_dark"])


def manhole(d, cx, cy, r=6):
    dot_circle(d, cx, cy, r + 1, P['ink_soft'])
    dot_circle(d, cx, cy, r, P['stone_dark'])
    dot_circle(d, cx, cy, r - 1, P['stone_mid'])
    dot_circle(d, cx, cy, r - 3, P['stone'])
    for (dx, dy) in ((-2, -2), (2, -2), (-2, 2), (2, 2), (0, 0)):
        px(d, cx + dx, cy + dy, P['stone_dark'])
    px(d, cx - r + 2, cy - r + 2, P['stone_hi'])
    px(d, cx + r - 2, cy + r - 2, P['stone_deep'])


def drain_grate(d, x, y, horizontal=True):
    if horizontal:
        rect(d, x, y, 10, 3, P['ink_soft'])
        rect(d, x + 1, y + 1, 8, 1, P['stone_deep'])
        for k in range(1, 8, 2):
            px(d, x + k, y + 1, P['stone_dark'])
    else:
        rect(d, x, y, 3, 10, P['ink_soft'])
        rect(d, x + 1, y + 1, 1, 8, P['stone_deep'])
        for k in range(1, 8, 2):
            px(d, x + 1, y + k, P['stone_dark'])


def draw_road_details(d):
    # manholes (in road lanes / intersection centres, away from zebra bars)
    for (cx, cy) in ((512, 416), (208, 192), (512, 192), (208, 416), (512, 624), (208, 634),
                     (350, 416), (660, 416), (900, 430), (1008, 428),
                     (512, 80), (512, 280), (512, 504), (512, 704),
                     (720, 192), (336, 200), (700, 624), (360, 640), (208, 280), (208, 480), (208, 548)):
        manhole(d, cx, cy)
    # curb drains (horizontal grates just inside EW / lane road edges)
    for (x, y) in ((96, 386), (330, 386), (650, 386), (890, 386), (330, 444), (700, 444),
                   (300, 162), (660, 162), (660, 220), (330, 594), (700, 594), (330, 652), (700, 652)):
        drain_grate(d, x, y)
    # vertical grates along NS / west lane edges
    for (x, y) in ((483, 70), (483, 280), (483, 500), (483, 700), (539, 70), (539, 300), (539, 520), (539, 700),
                   (163, 280), (163, 480), (163, 548), (251, 280), (251, 480), (251, 548)):
        drain_grate(d, x, y, horizontal=False)
    # hairline cracks & small repair patches
    R = random.Random(31)
    for _ in range(12):
        x, y = R.choice([(60, 400), (340, 424), (650, 400), (880, 436), (512, 90), (498, 300), (528, 470), (504, 690),
                         (230, 200), (700, 202), (360, 630), (820, 620)])
        for k in range(R.randint(6, 14)):
            px(d, x + k, y + (k // 3) % 2, P['road_dark'])
    for (x, y, w, h) in ((60, 404, 16, 8), (330, 408, 14, 7), (650, 428, 16, 8), (900, 400, 14, 8),
                         (496, 80, 8, 14), (520, 275, 8, 14), (498, 480, 8, 12), (528, 680, 8, 12),
                         (300, 200, 14, 7), (700, 204, 14, 7), (350, 632, 14, 7), (720, 640, 14, 7),
                         (192, 300, 8, 14), (228, 500, 8, 14)):
        rect(d, x, y, w, h, P['road_dark'])
        rect(d, x + 1, y + 1, w - 2, h - 2, P['road_light'])
        hline(d, x + 1, x + w - 2, y + 1, P['road_base'])
        for k in range(1, w - 2, 4):
            px(d, x + k, y + h // 2, P['road_base'])


# ---------------------------------------------------------------------------
# lots & plaza & notice board
# ---------------------------------------------------------------------------
def draw_shop_lot_blank(d):
    """Empty light paved pad + low back foundation for the runtime shop facade (x272..432,y208..304)."""
    x, y, w, h = SHOP_LOT
    rect(d, x, y, w, h, P['stone_dark'])
    rect(d, x + 1, y + 1, w - 2, h - 2, P['stone_light'])
    brick_paving(d, x + 2, y + 2, w - 4, h - 4, P['stone_light'], P['stone_hi'], P['stone_mid'], P['stone_dark'], bw=16, bh=8, seed=41)
    # faint back shadow / foundation band near top where facade will sit
    hline(d, x + 3, x + w - 4, y + 3, P['stone_mid'])
    hline(d, x + 4, x + w - 5, y + 4, P['stone'])
    # low plinth strip along bottom edge (visible below/around facade base)
    rect(d, x + 2, y + h - 10, w - 4, 8, P['walk_dark'])
    hline(d, x + 3, x + w - 4, y + h - 10, P['walk_light'])
    hline(d, x + 3, x + w - 4, y + h - 5, P['stone_deep'])
    for k in range(x + 8, x + w - 6, 18):
        vline(d, k, y + h - 9, y + h - 6, P['walk_joint'])
    # pad border highlight
    hline(d, x + 1, x + w - 2, y, P['stone_deep'])
    vline(d, x + w - 1, y + 1, y + h - 2, P['stone_deep'])
    hline(d, x + 1, x + w - 2, y + h - 1, P['stone_deep'])


def draw_shop_plaza_clean(d):
    """Clean light inlaid plaza (x256..448,y304..368) with border only; no props (runtime deco sits here)."""
    x, y, w, h = SHOP_PLAZA
    rect(d, x, y, w, h, P['plaza_joint'])
    rect(d, x + 1, y + 1, w - 2, h - 2, P['plaza_base'])
    # large warm flagstones
    brick_paving(d, x + 2, y + 2, w - 4, h - 4, P['plaza_base'], P['plaza_light'], P['plaza_dark'], P['plaza_joint'], bw=16, bh=8, seed=52)
    # soft centre medallion (inlaid diamond tiles), intentionally low-key & clean
    cx, cy = x + w // 2, y + h // 2 - 2
    for r, col in ((26, P['plaza_accent']), (25, P['plaza_base']), (22, P['plaza_accent']), (21, P['plaza_light'])):
        pts = [(cx, cy - r), (cx + r * 2, cy), (cx, cy + r), (cx - r * 2, cy)]
        poly(d, pts, col)
    for r in (15, 9):
        pts = [(cx, cy - r), (cx + r * 2, cy), (cx, cy + r), (cx - r * 2, cy)]
        poly(d, pts, P['plaza_accent'] if r == 9 else P['plaza_dark'])
    dot_circle(d, cx, cy, 3, P['gold'])
    dot_circle(d, cx, cy, 1, P['gold_hi'])
    # border inlay line (gold/teal) inset 4px, leave break at south entrance x320..384
    for (bx, by, bw, bh) in ((x + 4, y + 4, w - 8, 1), (x + 4, y + 4, 1, h - 8), (x + w - 5, y + 4, 1, h - 8),
                              (x + 4, y + h - 5, 64 - 0, 1)):
        rect(d, bx, by, bw, bh, P['plaza_accent'])
    # south border with opening for the shop entrance path (x320..384)
    for seg in ((x + 4, 320), (384, x + w - 5)):
        hline(d, seg[0], seg[1], y + h - 5, P['plaza_accent'])
        hline(d, seg[0], seg[1], y + h - 4, P['plaza_dark'])
    # small corner diamond inlays
    for (ax, ay) in ((x + 16, y + 12), (x + w - 17, y + 12), (x + 16, y + h - 15), (x + w - 17, y + h - 15)):
        for r, col in ((5, P['plaza_accent']), (3, P['plaza_light']), (1, P['gold'])):
            poly(d, [(ax, ay - r), (ax + r * 2, ay), (ax, ay + r), (ax - r * 2, ay)], col)
    # crisp rim + soft shadow towards the street on south edge
    rect(d, x, y, w, h, None, P['stone_dark'])
    hline(d, x + 2, x + w - 3, y + 1, P['plaza_light'])
    hline(d, x + 2, x + w - 3, y + h - 2, P['plaza_dark'])
    # step-down shadow line on main-street sidewalk side, open at entrance
    for seg in ((x + 2, 320), (384, x + w - 2)):
        hline(d, seg[0], seg[1], y + h, P['stone_deep'])


def draw_wholesale_lot_blank(d):
    """Blank dark loading pad under runtime wholesale storefront (x592..784,y416..528)."""
    x, y, w, h = WHOLESALE_LOT
    rect(d, x, y, w, h, P['stone_deep'])
    rect(d, x + 1, y + 1, w - 2, h - 2, P['asphalt_dark'])
    # concrete/asphalt slabs
    stone_fill(d, x + 3, y + 3, w - 6, h - 8, P['asphalt'], P['asphalt_light'], P['asphalt_dark'], P['stone_deep'], bw=22, bh=10, seed=63)
    # inner darker recessed base area (where facade will sit; fallback dark)
    rect(d, x + 8, y + 8, w - 16, h - 18, P['asphalt_dark'])
    R = random.Random(64)
    for _ in range(180):
        xx, yy = R.randint(x + 9, x + w - 10), R.randint(y + 9, y + h - 12)
        px(d, xx, yy, P['asphalt'] if R.random() < 0.55 else P['stone_deep'])
    # subtle diagonal hatch (construction-pad hint)
    for k in range(-h, w, 10):
        for t in range(0, 10):
            xx, yy = x + 9 + k + t, y + 9 + t
            if x + 9 <= xx < x + w - 9 and y + 9 <= yy < y + h - 11 and (t + k) % 17 < 6:
                px(d, xx, yy, P['asphalt_light'])
    # border & hazard-ish edge strips (still blank, no props/text)
    rect(d, x, y, w, h, None, P['ink_soft'])
    hline(d, x + 2, x + w - 3, y + 1, P['asphalt_light'])
    rect(d, x + 4, y + h - 8, w - 8, 4, P['asphalt_dark'])
    hline(d, x + 6, x + w - 7, y + h - 8, P['stone_deep'])
    for k in range(x + 10, x + w - 10, 14):
        rect(d, k, y + h - 12, 7, 3, P['gold_dark'])
        rect(d, k, y + h - 12, 7, 1, P['gold_mid'])


def notice_board(d):
    """Wood-framed notice board (with tiny tiled cap + red lanterns) strictly inside NOTICE_BOARD rect:
    logical (446,336,22,28) -> screen [892,672,44,56] (world x892..936, y808..864)."""
    x, y, w, h = NOTICE_BOARD  # 22 x 28
    ink = P["ink"]
    # soft ground shadow inside rect bottom
    ell(d, x + 2, y + h - 4, x + w - 3, y + h - 1, P["stone_deep"])
    # twin posts
    for px_ in (x + 3, x + w - 6):
        rect(d, px_, y + h - 9, 3, 8, ink)
        rect(d, px_ + 1, y + h - 9, 1, 7, P["wood_mid"])
        px(d, px_, y + h - 2, P["stone_dark"])
    # board frame + parchment
    rect(d, x + 1, y + 7, w - 2, 14, ink)
    rect(d, x + 2, y + 8, w - 4, 12, P["wood_dark"])
    rect(d, x + 3, y + 9, w - 6, 10, P["wood_light"])
    rect(d, x + 4, y + 10, w - 8, 8, P["parchment"])
    hline(d, x + 5, x + w - 6, y + 10, P["white"])
    hline(d, x + 5, x + w - 6, y + 17, P["wood_mid"])
    # tiled cap (within rect top, y..y+8)
    poly(d, [(x, y + 8), (x + 3, y + 1), (x + w - 4, y + 1), (x + w - 1, y + 8)], ink)
    poly(d, [(x + 1, y + 8), (x + 3, y + 2), (x + w - 4, y + 2), (x + w - 2, y + 8)], P["brick"])
    hline(d, x + 4, x + w - 5, y + 2, P["brick_hi"])
    for k in range(x + 4, x + w - 4, 3):
        vline(d, k, y + 3, y + 6, P["brick_dark"])
    hline(d, x + 1, x + w - 2, y + 7, P["wood_deep"])
    hline(d, x, x + w - 1, y + 8, P["gold_mid"])
    # pinned papers on cork (inside x+4..x+w-5, y+10..y+17)
    papers = [(x + 4, y + 10, 6, 7, 0), (x + 11, y + 10, 7, 5, 1), (x + 11, y + 16, 7, 2, 2)]
    for (px_, py_, pw_, ph_, i) in papers:
        rect(d, px_, py_, pw_, ph_, P["ink"])
        rect(d, px_ + 1, py_ + 1, pw_ - 2, ph_ - 2, P["cream"] if i == 0 else P["white"])
        if i == 0:
            for ly in range(py_ + 3, py_ + ph_ - 1, 2):
                hline(d, px_ + 2, px_ + pw_ - 3, ly, P["wood_mid"])
            rect(d, px_ + 2, py_ + 1, 2, 1, P["brick"])
        elif i == 1:
            hline(d, px_ + 2, px_ + pw_ - 3, py_ + 2, P["stone_mid"]); hline(d, px_ + 2, px_ + pw_ - 4, py_ + 3, P["stone_mid"])
        else:
            hline(d, px_ + 2, px_ + pw_ - 3, py_ + 1, P["rose"])
        pin = (P["brick"], P["teal"], P["gold_mid"])[i]
        px(d, px_ + 1, py_ + 1, pin); px(d, px_ + 2, py_ + 1, P["ink_soft"])
    # small red lanterns at roof ends (inside rect)
    for lx in (x + 1, x + w - 4):
        rect(d, lx, y + 5, 3, 4, P["ink"]); rect(d, lx + 1, y + 5, 1, 3, P["lantern"]); px(d, lx + 1, y + 5, P["lantern_hi"]); px(d, lx + 1, y + 8, P["gold"])
    # bottom ledge
    hline(d, x + 2, x + w - 3, y + 20, P["wood_mid"])
    px(d, x + 2, y + 21, P["gold_dark"]); px(d, x + w - 3, y + 21, P["gold_dark"])


# ---------------------------------------------------------------------------
# props: trees, lamps, poles, benches, bikes, flowerbeds, hedges, walls, crates
# ---------------------------------------------------------------------------
def tree(d, cx, base_y, h=48, crown=16, seed=0, trunk_col=None, leaf_tone=0):
    """Rounded leafy canopies, 1px ink outline, coarse blocks; base_y is ground contact."""
    R = random.Random(seed)
    tr = trunk_col or P['wood_dark']
    # ground shadow (dithered, opaque on base map)
    for yy in range(base_y - 1, base_y + 4):
        for xx in range(cx - int(crown * 0.85), cx + int(crown * 0.85) + 1):
            t = ((xx - cx) / (crown * 0.95)) ** 2 + ((yy - (base_y + 1)) / 3.6) ** 2
            if t <= 1 and R.random() < 0.62:
                px(d, xx, yy, P['stone_dark'] if t > 0.45 else P['stone_deep'])
    # trunk
    tw = 4 if crown >= 15 else 3
    rect(d, cx - tw // 2 - 1, base_y - h + crown, tw + 2, h - crown + 1, P['ink'])
    rect(d, cx - tw // 2, base_y - h + crown, tw, h - crown, tr)
    vline(d, cx - tw // 2, base_y - h + crown + 1, base_y - 2, P['wood_mid'])
    vline(d, cx + tw // 2 - 1, base_y - h + crown + 2, base_y - 2, P['wood_deep'])
    # root flare
    rect(d, cx - tw // 2 - 2, base_y - 2, tw + 4, 3, P['ink'])
    hline(d, cx - tw // 2 - 1, cx + tw // 2, base_y - 2, P['wood_mid'])
    # branches into crown (dark)
    vline(d, cx, base_y - h + int(crown * 0.55), base_y - h + crown + 2, P['ink'], 2)
    # canopy blobs: outline pass then fill
    cy = base_y - h + crown - 1
    blobs = [(0, 0, crown), (-int(crown * 0.62), int(crown * 0.28), int(crown * 0.66)),
             (int(crown * 0.62), int(crown * 0.26), int(crown * 0.68)), (-int(crown * 0.30), -int(crown * 0.58), int(crown * 0.62)),
             (int(crown * 0.34), -int(crown * 0.52), int(crown * 0.60)), (0, int(crown * 0.55), int(crown * 0.62))]
    for (dx, dy, r) in blobs:
        dot_circle(d, cx + dx, cy + dy, r + 1, P['ink'])
    if leaf_tone == 0:
        c_base, c_mid, c_hi, c_light = P['leaf_mid'], P['leaf'], P['leaf_light'], P['leaf_hi']
    elif leaf_tone == 1:
        c_base, c_mid, c_hi, c_light = P['leaf_dark'], P['leaf_mid'], P['leaf'], P['leaf_light']
    else:
        c_base, c_mid, c_hi, c_light = P['leaf'], P['leaf_light'], P['leaf_hi'], P['white']
    for (dx, dy, r) in blobs:
        dot_circle(d, cx + dx, cy + dy, r, c_base)
    # upper-left lit lobes
    for (dx, dy, r) in ((-int(crown * 0.28), -int(crown * 0.34), int(crown * 0.62)), (-int(crown * 0.50), int(crown * 0.04), int(crown * 0.42))):
        dot_circle(d, cx + dx, cy + dy, max(2, r - 1), c_mid)
        dot_circle(d, cx + dx - 2, cy + dy - 2, max(1, r - 5), c_hi)
    # lit dabs on top-right small
    dot_circle(d, cx + int(crown * 0.28), cy - int(crown * 0.42), max(2, crown // 4), c_mid)
    dot_circle(d, cx + int(crown * 0.22), cy - int(crown * 0.46), max(1, crown // 6), c_hi)
    # shadow lower-right
    for _ in range(crown * 2):
        a = R.uniform(0.15, 1.55)
        rr = R.uniform(0.45, 0.95) * crown
        xx, yy = int(cx + math.cos(a) * rr), int(cy + math.sin(a) * rr * 0.9)
        px(d, xx, yy, P['leaf_dark'] if leaf_tone != 1 else P['leaf_deep'])
    # leaf texture / highlights / ink leaf dabs
    for _ in range(crown * 3):
        a = R.uniform(0, math.tau); rr = R.uniform(0.15, 0.95) * crown
        xx, yy = int(cx + math.cos(a) * rr), int(cy + math.sin(a) * rr * 0.85)
        r = R.random()
        if r < 0.42:
            px(d, xx, yy, c_hi); px(d, xx + 1, yy, c_light)
        elif r < 0.68:
            px(d, xx, yy, P['leaf_dark'] if leaf_tone != 1 else P['leaf_deep']); px(d, xx + 1, yy + 1, P['leaf_mid'])
        elif r < 0.80:
            rect(d, xx, yy, 2, 2, P['ink']) if r < 0.74 else px(d, xx, yy, c_light)
    # crisp top-left highlight crescent
    for k in range(-crown * 2 // 3, crown // 3, 2):
        yy = cy - int(crown * 0.55) + abs(k) // 5
        if R.random() < 0.7:
            px(d, cx + k, yy, c_light)
    return


def street_lamp(d, cx, base_y, h=44, double=False):
    """Warm lantern street lamp (base on sidewalk; height up to ~44 logical)."""
    # shadow
    for yy in range(base_y - 1, base_y + 3):
        for xx in range(cx - 7, cx + 8):
            if abs(xx - cx) + abs(yy - base_y) <= 7 and R_rand(xx, yy, 3) < 0.66:
                px(d, xx, yy, P['stone_dark'])
    # base + pole
    rect(d, cx - 3, base_y - 3, 7, 4, P['ink'])
    rect(d, cx - 2, base_y - 3, 5, 2, P['ink_soft'])
    rect(d, cx - 1, base_y - 3, 2, 2, P['slate_mid'])
    rect(d, cx - 2, base_y - h + 6, 4, h - 9, P['ink'])
    rect(d, cx - 1, base_y - h + 6, 2, h - 9, P['ink_soft'])
    vline(d, cx - 1, base_y - h + 8, base_y - 8, P['slate_dark'])
    # decorative collar
    rect(d, cx - 3, base_y - 14, 6, 2, P['ink'])
    rect(d, cx - 2, base_y - 14, 4, 1, P['gold_mid'])
    # arm / head
    rect(d, cx - 6, base_y - h, 13, 3, P['ink'])
    rect(d, cx - 5, base_y - h + 1, 11, 1, P['ink_soft'])
    rect(d, cx - 5, base_y - h - 2, 11, 3, P['ink'])
    rect(d, cx - 4, base_y - h - 2, 9, 2, P['gold_mid'])
    hline(d, cx - 3, cx + 3, base_y - h - 2, P['gold_hi'])
    # lantern body (warm glass, opaque, with highlight)
    rect(d, cx - 4, base_y - h + 3, 9, 7, P['ink'])
    rect(d, cx - 3, base_y - h + 3, 7, 7, P['gold_light'])
    rect(d, cx - 2, base_y - h + 4, 5, 5, P['gold_hi'])
    rect(d, cx - 2, base_y - h + 4, 2, 3, P['white'])
    vline(d, cx, base_y - h + 4, base_y - h + 8, P['gold_mid'])
    hline(d, cx - 3, cx + 3, base_y - h + 9, P['gold_dark'])
    rect(d, cx - 2, base_y - h + 10, 5, 2, P['ink'])
    # finial
    px(d, cx, base_y - h - 4, P['gold']); px(d, cx, base_y - h - 5, P['gold_light'])
    # tiny warm halo dither (opaque light pixels around lantern, only on dark ink/road)
    for (dx, dy) in ((-8, -4), (8, -4), (-9, 1), (9, 1), (-7, 5), (7, 5), (-6, -7), (6, -7)):
        xx, yy = cx + dx, base_y - h + dy
        px(d, xx, yy, P['gold_mid'])
    return


def R_rand(x, y, salt=0):
    return random.Random(x * 73856093 ^ y * 19349663 ^ salt * 83492791).random()


def utility_pole(d, cx, base_y, h=52, arms=True):
    for yy in range(base_y - 1, base_y + 3):
        for xx in range(cx - 5, cx + 6):
            if abs(xx - cx) + abs(yy - base_y) <= 5 and R_rand(xx, yy, 9) < 0.6:
                px(d, xx, yy, P['stone_dark'])
    rect(d, cx - 3, base_y - 3, 7, 4, P['ink'])
    rect(d, cx - 2, base_y - 3, 5, 2, P['ink_soft'])
    rect(d, cx - 2, base_y - h, 5, h - 2, P['ink'])
    rect(d, cx - 1, base_y - h + 1, 3, h - 4, P['wood_dark'])
    vline(d, cx - 1, base_y - h + 2, base_y - 6, P['wood_light'])
    vline(d, cx + 1, base_y - h + 4, base_y - 6, P['wood_shadow'])
    if arms:
        for (ay, aw) in ((base_y - h + 4, 11), (base_y - h + 11, 9)):
            rect(d, cx - aw, ay, aw * 2 + 1, 3, P['ink'])
            rect(d, cx - aw + 1, ay + 1, aw * 2 - 1, 1, P['wood_mid'])
            for dx in (-aw + 2, -3, 3, aw - 2):
                px(d, cx + dx, ay - 1, P['ink']); px(d, cx + dx, ay - 2, P['cream'] if dx % 2 else P['sky_light']); px(d, cx + dx, ay - 1, P['ink_soft'])
    # small white placard with red band
    rect(d, cx - 2, base_y - h + 20, 5, 7, P['ink'])
    rect(d, cx - 1, base_y - h + 21, 3, 5, P['cream'])
    hline(d, cx - 1, cx + 1, base_y - h + 22, P['brick'])
    px(d, cx - 2, base_y - 2, P['gold_mid'])


def bench(d, x, y, w=38):
    """Wood slat bench; (x,y) top-left; height 15 logical; base_y=y+15."""
    h = 15
    # legs / shadow
    for lx in (x + 4, x + w - 8):
        rect(d, lx - 1, y + 8, 4, 8, P['ink'])
        rect(d, lx, y + 8, 2, 7, P['ink_soft'])
        px(d, lx, y + 12, P['gold_mid'])
    for yy in range(y + h, y + h + 2):
        for xx in range(x + 1, x + w):
            if (xx + yy) % 3:
                px(d, xx, yy, P['stone_dark'])
    # backrest (two slats)
    for k in range(2):
        yy = y + k * 4
        rect(d, x + 2, yy - 1, w - 4, 4, P['ink'])
        rect(d, x + 3, yy, w - 6, 2, P['wood_mid'] if k == 0 else P['wood_light'])
        hline(d, x + 4, x + w - 5, yy, P['wood_hi'])
    # back supports
    for bx in (x + 4, x + w - 7):
        rect(d, bx, y, 3, 10, P['ink']); rect(d, bx + 1, y, 1, 9, P['ink_soft'])
    # seat (two slats)
    rect(d, x, y + 8, w, 3, P['ink'])
    rect(d, x + 1, y + 8, w - 2, 2, P['wood_light'])
    hline(d, x + 2, x + w - 3, y + 8, P['wood_hi'])
    rect(d, x + 1, y + 11, w - 2, 2, P['ink'])
    rect(d, x + 2, y + 11, w - 4, 1, P['wood_mid'])
    # armrest hints
    px(d, x + 1, y + 8, P['ink_soft']); px(d, x + w - 2, y + 8, P['ink_soft'])


def bike(d, x, y, flip=False, frame_col=None):
    """Parked bicycle, footprint ~30x18 logical ((x,y) top-left)."""
    fc = frame_col or P['teal']
    fh = P['teal_light']
    # wheels (r=6)
    for wx in (x + 6, x + 24):
        wy = y + 11
        dot_circle(d, wx, wy, 6, P['ink'])
        dot_circle(d, wx, wy, 5, P['stone_mid'])
        dot_circle(d, wx, wy, 4, P['walk_base'])
        for a in range(0, 360, 45):
            px(d, wx + int(round(math.cos(math.radians(a)) * 3.5)), wy + int(round(math.sin(math.radians(a)) * 3.5)), P['ink_soft'])
        px(d, wx, wy, P['ink_soft']); px(d, wx - 2, wy - 2, P['gold_mid'])
    # frame lines
    def seg(x0, y0, x1, y1, col, th=1):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(n + 1):
            t = i / n
            xx, yy = int(round(x0 + (x1 - x0) * t)), int(round(y0 + (y1 - y0) * t))
            if th == 1:
                px(d, xx, yy, col)
            else:
                rect(d, xx - 1, yy - 1, 2, 2, col)
    seg(x + 6, y + 11, x + 15, y + 3, P['ink'], 2); seg(x + 6, y + 11, x + 15, y + 3, fc, 1)
    seg(x + 15, y + 3, x + 21, y + 11, P['ink'], 2); seg(x + 15, y + 3, x + 21, y + 11, fc, 1)
    seg(x + 15, y + 3, x + 12, y + 11, P['ink'], 2); seg(x + 12, y + 11, x + 21, y + 11, P['ink'], 2)
    seg(x + 12, y + 11, x + 6, y + 11, P['ink'], 2); seg(x + 12, y + 11, x + 21, y + 11, fh, 1)
    seg(x + 21, y + 11, x + 25, y + 4, P['ink'], 2); seg(x + 21, y + 11, x + 25, y + 4, fc, 1)
    # seat + handlebar
    rect(d, x + 12, y + 1, 7, 3, P['ink']); rect(d, x + 13, y + 1, 5, 2, P['wood_dark']); hline(d, x + 14, x + 17, y + 1, P['wood_light'])
    rect(d, x + 23, y + 1, 2, 5, P['ink']); rect(d, x + 22, y + 1, 6, 2, P['ink']); px(d, x + 27, y + 1, P['gold_mid'])
    # basket
    rect(d, x + 24, y + 4, 6, 5, P['ink'])
    rect(d, x + 25, y + 5, 4, 3, P['wood_light'])
    px(d, x + 26, y + 4, P['wood_hi']); px(d, x + 28, y + 4, P['wood_hi'])
    # kickstand + pedal
    seg(x + 14, y + 13, x + 12, y + 17, P['ink_soft'])
    px(d, x + 16, y + 13, P['gold_mid']); px(d, x + 13, y + 10, P['ink'])
    if flip:
        pass


def flowerbed(d, x, y, w, h, seed=0, stone=True, circular=False):
    R = random.Random(seed)
    # ground shadow / border
    if circular:
        cx, cy = x + w // 2, y + h // 2
        for rr, col in ((min(w, h) // 2 + 1, P['stone_deep']), (min(w, h) // 2, P['stone_light']), (min(w, h) // 2 - 1, P['stone_hi']), (min(w, h) // 2 - 2, P['mud_dark'])):
            dot_circle(d, cx, cy, rr, col)
        ix0, iy0, iw, ih = cx - min(w, h) // 2 + 3, cy - min(h, w) // 2 + 3, min(w, h) - 6, min(w, h) - 6
        fx, fy, fw, fh = ix0, iy0, iw, ih
    else:
        rect(d, x, y, w, h, P['stone_deep'])
        rect(d, x + 1, y + 1, w - 2, h - 1, P['mud_dark'])
        rect(d, x, y, w, 2, P['stone_light'])
        hline(d, x + 1, x + w - 2, y, P['stone_hi'])
        hline(d, x + 1, x + w - 2, y + h - 1, P['stone_deep'])
        for k in range(x + 5, x + w - 3, 8):
            vline(d, k, y, y + 1, P['stone_dark'])
            px(d, k, y + h - 1, P['stone_dark'])
        fx, fy, fw, fh = x + 2, y + 2, w - 4, h - 3
    # foliage mounds
    for _ in range(max(3, fw // 3)):
        gx = R.randint(fx, fx + fw - 1); gy = R.randint(fy + 1, fy + fh - 2)
        rr = R.randint(2, 4)
        dot_circle(d, gx, gy, rr, P['leaf_deep'])
        dot_circle(d, gx - 1, gy - 1, max(1, rr - 1), P['leaf_dark'] if R.random() < 0.6 else P['leaf_mid'])
        dot_circle(d, gx - 1, gy - 1, max(1, rr - 2), P['leaf'] if R.random() < 0.6 else P['leaf_light'])
        px(d, gx - 2, gy - 2, P['leaf_hi'])
    # blossoms
    n = max(5, (fw * fh) // 8)
    for _ in range(n):
        gx = R.randint(fx + 1, fx + fw - 2); gy = R.randint(fy + 1, fy + fh - 2)
        col = R.choice([P['pink_hi'], P['brick_hi'], P['gold_light'], P['white'], P['rose'], P['orange_hi'], P['lilac']])
        ctr = P['gold_mid'] if col not in (P['gold_light'],) else P['orange_dark']
        px(d, gx, gy, ctr)
        for (dx, dy) in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            px(d, gx + dx, gy + dy, col)
        if R.random() < 0.4:
            px(d, gx - 1, gy - 1, P['white'])


def hedge(d, x, y, w, h=8, seed=0):
    R = random.Random(seed)
    rect(d, x, y + h - 2, w, 2, P['stone_deep'])
    for xx in range(x, x + w):
        bh = h - 2 + (R.randint(0, 1) if xx % 5 else R.randint(-1, 0))
        col = P['leaf_dark'] if (xx % 7 in (0, 1)) else P['leaf_mid']
        hline(d, xx, xx, y + h - 1 - bh, P['ink'])
        vline(d, xx, y + h - bh, y + h - 2, col)
        if R.random() < 0.45:
            px(d, xx, y + h - bh, P['leaf_light'])
        if R.random() < 0.30:
            px(d, xx, y + h - bh + 1, P['leaf'])
        if R.random() < 0.10:
            px(d, xx, y + h - bh - 1, P['leaf_hi'])
    return


def low_wall(d, x, y, w, h=8, seed=0):
    """Low stone wall with cap + ivy (garden boundary; decorative)."""
    R = random.Random(seed)
    stone_fill(d, x, y, w, h, P['stone'], P['stone_hi'], P['stone_dark'], P['stone_deep'], bw=12, bh=4, seed=seed)
    rect(d, x, y, w, 2, P['stone_hi']); hline(d, x, x + w - 1, y, P['white'])
    rect(d, x, y + h - 2, w, 2, P['stone_deep'])
    for _ in range(w // 9):
        gx = R.randint(x + 1, x + w - 3)
        hline(d, gx, gx + R.randint(1, 2), y, P['leaf_hi'])
        px(d, gx, y + 1, P['leaf_light']); px(d, gx + 1, y + 2, P['leaf_mid']); px(d, gx, y + 3, P['leaf'])
    rect(d, x, y, w, h, None, P['ink'])


def crate(d, x, y, s=8, col=None):
    col = col or P['wood_light']
    rect(d, x - 1, y - 1, s + 2, s + 2, P['ink'])
    rect(d, x, y, s, s, col)
    rect(d, x, y, s, 2, P['wood_hi'])
    rect(d, x, y + s - 2, s, 2, P['wood_mid'])
    vline(d, x + 2, y + 2, y + s - 2, P['wood_dark']); vline(d, x + s - 3, y + 2, y + s - 2, P['wood_dark'])
    hline(d, x + 2, x + s - 3, y + s // 2, P['wood_dark'])
    px(d, x + 1, y + 1, P['cream'])


def barrel(d, x, y, w=8, h=10, col=None, hoop=None):
    col = col or P['wood_mid']; hoop = hoop or P['slate_dark']
    rect(d, x - 1, y - 1, w + 2, h + 2, P['ink'])
    rect(d, x, y, w, h, col)
    rect(d, x + 1, y, max(1, w - 4), h, P['wood_light'])
    vline(d, x + 1, y + 1, y + h - 2, P['wood_hi'])
    for yy in (y + 1, y + h - 3):
        hline(d, x, x + w - 1, yy, hoop)
        px(d, x + 1, yy, P['slate_mid'])
    vline(d, x + w - 2, y + 1, y + h - 2, P['wood_dark'])
    rect(d, x - 1, y, w + 2, 1, P['ink'])


def trash_bin(d, x, y):
    rect(d, x - 1, y, 8, 11, P['ink'])
    rect(d, x, y + 1, 6, 9, P['teal_mid'])
    rect(d, x + 1, y + 2, 2, 6, P['teal_light'])
    rect(d, x - 1, y - 2, 8, 3, P['ink']); rect(d, x, y - 1, 6, 1, P['teal_light'])
    px(d, x + 3, y + 4, P['ink_soft']); px(d, x + 3, y + 6, P['ink_soft'])
    px(d, x, y + 10, P['stone_deep']); px(d, x + 5, y + 10, P['stone_deep'])


def cat_sleep(d, x, y):
    """Tiny curled cat on the pavement (original pixel-v1 flavour)."""
    ell(d, x, y + 1, x + 9, y + 5, P['ink'])
    ell(d, x + 1, y + 1, x + 8, y + 4, P['orange'])
    ell(d, x + 2, y + 1, x + 6, y + 3, P['orange_hi'])
    ell(d, x + 6, y, x + 10, y + 4, P['ink'])
    ell(d, x + 7, y + 1, x + 9, y + 3, P['orange'])
    px(d, x + 7, y, P['ink']); px(d, x + 9, y, P['ink']); px(d, x + 8, y, P['orange'])
    px(d, x + 7, y + 2, P['ink_soft']); px(d, x + 9, y + 2, P['ink_soft'])
    px(d, x + 2, y + 4, P['cream']); px(d, x + 1, y + 2, P['orange_dark'])
    for k in range(3):
        px(d, x + 3 + k, y + 2, P['orange_dark'])


def bench_shadow(d, x, y, w):
    for yy in range(y, y + 2):
        for xx in range(x + 2, x + w - 1):
            if (xx + yy) % 2 == 0:
                px(d, xx, yy, P['stone_dark'])
