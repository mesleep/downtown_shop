"""TASK-012 fixed neighbour buildings for the old-town block base map.
Logical coordinates: building rects exactly match screen/2 (output = nearest x2).
Every pixel stays inside its rect; original procedural pixel art (no external assets).
"""
from __future__ import annotations

import math
import random

from PIL import ImageDraw

from town_common import *  # noqa
from town_ground import brick_fill, plaster_fill, stone_fill, crate


# ---------------------------------------------------------------------------
# shared facade helpers
# ---------------------------------------------------------------------------
def tile_roof(d, x, y, w, h, cols, inset=9, seed=0, ornament=True, ridge_h=3):
    R = random.Random(seed)
    ink = cols.get("ink", P["ink"])
    poly(d, [(x + inset, y), (x + w - 1 - inset, y), (x + w - 1, y + h - 1), (x, y + h - 1)], ink)
    # ridge
    rect(d, x + inset - 1, y, max(2, w - 2 * inset + 2), ridge_h + 1, cols["ridge"])
    hline(d, x + inset, x + w - 2 - inset, y, cols["ridge_hi"])
    hline(d, x + inset - 1, x + w - 2 - inset + 1, y + ridge_h, cols["dark"])
    # tile rows
    start = y + ridge_h + 2
    for yy in range(start, y + h - 1):
        t = (yy - y) / max(1, h - 1)
        xl = int(round(x + inset * (1 - t))) + 1
        xr = int(round(x + w - 1 - inset * (1 - t))) - 1
        rowi = (yy - start) // 4
        phase = (yy - start) % 4
        for xx in range(xl, xr + 1):
            seam = ((xx - xl + rowi * 4) % 8) == 0
            c = cols["base"]
            if phase == 0:
                c = cols["hi"] if ((xx - xl + rowi * 2) % 6) < 2 else cols["base"]
            elif phase == 3:
                c = cols["lo"] if seam else cols["base"]
                if R.random() < 0.14:
                    c = cols["hi"]
            if seam:
                c = cols["dark"] if R.random() < 0.82 else cols["lo"]
            if R.random() < 0.05:
                c = cols["hi"] if R.random() < 0.5 else cols["lo"]
            px(d, xx, yy, c)
    # eaves
    rect(d, x, y + h - 2, w, 2, ink)
    hline(d, x + 1, x + w - 2, y + h - 2, cols["ridge"])
    hline(d, x + 1, x + w - 2, y + h - 3, cols["ridge_hi"])
    # ridge end ornaments (within rect)
    if ornament:
        for ex in (max(x, x + inset - 2), min(x + w - 4, x + w - 2 - inset)):
            rect(d, ex, y, 2, min(5, h - 2), ink)
            rect(d, ex, y + 1, 2, 3, cols["ridge"])
            px(d, ex, y, cols["ridge_hi"])


def flat_roof(d, x, y, w, h, cols, seed=0):
    """Parapet/cornice roof for flat-roofed shops."""
    R = random.Random(seed)
    rect(d, x, y, w, h, cols["ink"])
    rect(d, x, y + 1, w, 2, cols["ridge"])
    hline(d, x + 1, x + w - 2, y + 1, cols["ridge_hi"])
    rect(d, x, y + 3, w, h - 5, cols["base"])
    stone_fill(d, x + 3, y + 4, w - 6, h - 7, cols["base"], cols["hi"], cols["lo"], cols["dark"], bw=10, bh=4, seed=seed)
    rect(d, x, y + h - 2, w, 2, cols["ink"])
    hline(d, x + 1, x + w - 2, y + h - 2, cols["ridge"])
    for cx in (x + 3, x + w - 5):
        rect(d, cx, y - 1 if y > 0 else y, 2, 3, cols["ridge"])


def window(d, x, y, w, h, frame=None, frame_hi=None, ink=None,
           glass_top=None, glass_bot=None, panes=(2, 1), curtain=None,
           lit=False, flowerbox=False, sill=True, seed=0, bars=None):
    frame = frame or P["wood_dark"]
    frame_hi = frame_hi or P["wood_light"]
    ink = ink or P["ink"]
    rect(d, x - 1, y - 1, w + 2, h + 2, ink)
    rect(d, x, y, w, h, frame)
    hline(d, x, x + w - 1, y, frame_hi)
    vline(d, x, y, y + h - 1, frame_hi)
    ix, iy, iw, ih = x + 3, y + 3, w - 6, h - 6
    if iw <= 0 or ih <= 0:
        return
    gtop = glass_top or (P["gold_hi"] if lit else P["sky_hi"])
    gbot = glass_bot or (P["gold_light"] if lit else P["sky"])
    for yy in range(ih):
        t = yy / max(1, ih - 1)
        col = gtop if t < 0.5 else gbot
        hline(d, ix, ix + iw - 1, iy + yy, col)
    # curved sky/glass highlight
    if not lit:
        for k in range(min(3, iw // 4)):
            px(d, ix + 1 + k, iy + 1 + k, P["white"])
            px(d, ix + 2 + k, iy + 1 + k, P["sky_hi"])
    else:
        hline(d, ix + 1, ix + max(1, iw // 2), iy + 1, P["cream"])
    # curtains
    if curtain in ("lace", "side", "cream"):
        c = P["cream"] if curtain != "rose" else P["pink_hi"]
        cd = P["cream_shadow"] if curtain != "rose" else P["rose"]
        for yy in range(iy, iy + ih):
            px(d, ix, yy, c); px(d, ix + iw - 1, yy, c)
        for xx in range(ix + 1, ix + iw - 1):
            px(d, xx, iy, c)
            if (xx - ix) % 4 == 0:
                px(d, xx, iy + 1, cd)
        # side drapes
        half = max(2, iw // 4)
        for yy in range(iy + 2, iy + ih):
            t = (yy - iy) / max(1, ih - 1)
            ww = max(1, int(half * (1 - t * 0.55)))
            rect(d, ix, yy, ww, 1, c)
            rect(d, ix + iw - ww, yy, ww, 1, c)
            px(d, ix + ww - 1, yy, cd)
            px(d, ix + iw - ww, yy, cd)
        # tieback
        ty = iy + int(ih * 0.62)
        rect(d, ix, ty, 2, 2, P["rose"])
        rect(d, ix + iw - 2, ty, 2, 2, P["rose"])
    # mullions
    cols, rows = panes
    for c in range(1, cols):
        mx = ix + (iw * c) // cols - 1
        if ix < mx < ix + iw - 1:
            rect(d, mx, iy, 2, ih, frame)
            vline(d, mx, iy, iy + ih - 1, frame_hi)
    for r in range(1, rows):
        my = iy + (ih * r) // rows - 1
        if iy < my < iy + ih - 1:
            rect(d, ix, my, iw, 2, frame)
            hline(d, ix, ix + iw - 1, my, frame_hi)
    # occasional reflection pixel
    if iw > 8:
        px(d, ix + iw - 2, iy + 2, P["white"])
        px(d, ix + iw - 3, iy + 2, P["white"])
    if sill:
        rect(d, x - 2, y + h, w + 4, 2, ink)
        rect(d, x - 1, y + h, w + 2, 1, frame_hi)
        hline(d, x - 1, x + w, y + h + 1, frame)
    if flowerbox:
        fy = y + h + 3
        rect(d, x - 1, fy - 1, w + 2, 7, P["ink"])
        rect(d, x, fy, w, 5, P["wood_mid"])
        hline(d, x + 1, x + w - 2, fy, P["wood_hi"])
        R = random.Random(seed + 5)
        for xx in range(x + 1, x + w - 1):
            if R.random() < 0.82:
                col = R.choice([P["leaf"], P["leaf_mid"], P["leaf_light"], P["leaf_dark"]])
                px(d, xx, fy - 1, col); px(d, xx, fy - 2, P["leaf_hi"] if R.random() < 0.35 else col)
            if R.random() < 0.30:
                fl = R.choice([P["pink_hi"], P["brick_hi"], P["gold_light"], P["white"], P["rose"]])
                px(d, xx, fy - 3, fl); px(d, xx + 1, fy - 3, fl); px(d, xx, fy - 2, P["gold"] if fl != P["gold_light"] else P["orange_dark"])
        hline(d, x, x + w - 1, fy + 5, P["wood_dark"])
    if bars:
        for k in range(x + 4, x + w - 2, 4):
            vline(d, k, y + 2, y + h - 3, P["ink_soft"])


def door(d, x, y, w, h, leaf=None, leaf_hi=None, frame=None, frame_hi=None,
         glass_top=None, glass_bot=None, curtain=None, double=False, knob=True,
         transom=False, steps=None, seed=0, sign_charm=None):
    leaf = leaf or P["wood_mid"]; leaf_hi = leaf_hi or P["wood_light"]
    frame = frame or P["wood_dark"]; frame_hi = frame_hi or P["wood_light"]
    ink = P["ink"]
    rect(d, x - 2, y - 2, w + 4, h + 2, ink)
    rect(d, x, y, w, h, frame)
    hline(d, x, x + w - 1, y, frame_hi)
    vline(d, x, y, y + h - 1, frame_hi)
    vline(d, x + w - 1, y, y + h - 1, P["wood_shadow"])
    # split: transom glass + leaf area
    leaf_y = y + 2
    if transom:
        rect(d, x + 3, y + 3, w - 6, 8, frame)
        rect(d, x + 4, y + 4, w - 8, 6, glass_top or P["gold_hi"])
        hline(d, x + 4, x + w - 5, y + 4, P["cream"])
        hline(d, x + 4, x + w - 5, y + 9, glass_bot or P["gold_light"])
        leaf_y = y + 13
    lx, ly, lw, lh = x + 2, leaf_y, w - 4, h - (leaf_y - y) - 1
    rect(d, lx, ly, lw, lh, leaf)
    hline(d, lx, lx + lw - 1, ly, leaf_hi)
    vline(d, lx, ly, ly + lh - 1, leaf_hi)
    if double:
        vline(d, lx + lw // 2, ly, ly + lh - 1, P["ink"])
        vline(d, lx + lw // 2 + 1, ly, ly + lh - 1, leaf_hi)
    # glass pane in upper part
    gx, gy, gw, gh = lx + 3, ly + 3, lw - 6, max(5, lh // 2 - 3)
    if gw > 2:
        rect(d, gx - 1, gy - 1, gw + 2, gh + 2, P["ink"])
        for yy in range(gh):
            t = yy / max(1, gh - 1)
            col = (glass_top or P["gold_hi"]) if t < 0.5 else (glass_bot or P["gold_light"])
            hline(d, gx, gx + gw - 1, gy + yy, col)
        for k in range(min(3, gw // 4)):
            px(d, gx + 1 + k, gy + 1 + k, P["cream"])
        if double:
            vline(d, gx + gw // 2, gy, gy + gh - 1, frame)
        if curtain == "half":
            rect(d, gx, gy, gw, max(2, gh // 3), P["cream"])
            for xx in range(gx, gx + gw, 3):
                rect(d, xx, gy + max(2, gh // 3), 2, 1, P["cream_shadow"])
        elif curtain == "full":
            for yy in range(gy, gy + gh):
                t = (yy - gy) / max(1, gh - 1)
                ww = max(1, int((gw // 2) * (1 - t * 0.5)))
                rect(d, gx, yy, min(ww, 4), 1, P["cream"])
                rect(d, gx + gw - min(ww, 4), yy, min(ww, 4), 1, P["cream"])
                px(d, gx + min(ww, 4) - 1, yy, P["cream_shadow"])
                px(d, gx + gw - min(ww, 4), yy, P["cream_shadow"])
        # small open/closed tag
        if sign_charm:
            rect(d, gx + gw // 2 - 2, gy + gh // 2 - 1, 5, 4, P["cream"])
            px(d, gx + gw // 2, gy + gh // 2, P["rose"])
            px(d, gx + gw // 2 - 1, gy + gh // 2 + 1, P["rose"])
    # lower panels
    py = gy + gh + 4
    while py + 5 < ly + lh:
        rect(d, lx + 3, py, lw - 6, min(6, ly + lh - py - 2), P["wood_dark"] if leaf != P["wood_dark"] else P["wood_shadow"])
        rect(d, lx + 4, py + 1, lw - 8, min(4, ly + lh - py - 3), leaf_hi if leaf != P["wood_light"] else P["wood_hi"])
        px(d, lx + 4, py + 1, P["wood_hi"])
        py += 9
    # handles / hinge
    if knob:
        if double:
            px(d, lx + lw // 2 - 2, ly + lh // 2, P["gold_hi"])
            px(d, lx + lw // 2 + 2, ly + lh // 2, P["gold_hi"])
            px(d, lx + lw // 2 - 2, ly + lh // 2 + 1, P["gold_dark"])
            px(d, lx + lw // 2 + 2, ly + lh // 2 + 1, P["gold_dark"])
        else:
            hx = lx + lw - 5
            rect(d, hx, ly + lh // 2, 2, 3, P["gold_dark"])
            px(d, hx, ly + lh // 2, P["gold_hi"]); px(d, hx + 1, ly + lh // 2 + 2, P["gold_mid"])
    # steps
    if steps:
        sx0, sx1 = x - 4, x + w + 3
        for i, (dy, inset) in enumerate(steps):
            rect(d, sx0 + inset, y + h + dy, sx1 - sx0 - 2 * inset, 3, P["ink"])
            rect(d, sx0 + inset + 1, y + h + dy, sx1 - sx0 - 2 * inset - 2, 1, P["stone_hi"])
            hline(d, sx0 + inset + 1, sx1 - inset - 3, y + h + dy + 1, P["stone_light"])
            hline(d, sx0 + inset + 1, sx1 - inset - 3, y + h + dy + 2, P["stone_dark"])


def awning(d, x, y, w, h, c1, c2, hi1, hi2, dark, stripe=8, scallop=4):
    ink = P["ink"]
    rect(d, x, y, w, h, ink)
    # canopy body
    for xx in range(x + 1, x + w - 1):
        ci = ((xx - x - 1) // stripe) % 2
        col = c1 if ci == 0 else c2
        col_hi = hi1 if ci == 0 else hi2
        for yy in range(y + 1, y + h - scallop):
            cc = col
            if yy == y + 1:
                cc = col_hi
            elif yy == y + h - scallop - 1:
                cc = dark
            px(d, xx, yy, cc)
    # fold shadows at stripe boundaries
    for xx in range(x + stripe, x + w - 1, stripe):
        vline(d, xx, y + 2, y + h - scallop - 2, dark)
    # top rail
    hline(d, x + 1, x + w - 2, y, P["wood_mid"])
    hline(d, x + 2, x + w - 3, y + 1, P["wood_hi"])
    for xx in range(x + 3, x + w - 2, 12):
        px(d, xx, y, P["gold_mid"])
    # scalloped valance
    for seg in range((w - 1) // stripe):
        sx0 = x + 1 + seg * stripe
        sx1 = min(x + w - 1, sx0 + stripe)
        mid = (sx0 + sx1) / 2.0
        rr = (sx1 - sx0) / 2.0
        col = c1 if seg % 2 == 0 else c2
        hi = hi1 if seg % 2 == 0 else hi2
        for yy in range(scallop):
            if yy == 0:
                hline(d, sx0, sx1 - 1, y + h - scallop, col)
                continue
            half = rr * math.sqrt(max(0.0, 1 - ((yy + 0.2) / scallop) ** 2)) if yy < scallop - 1 else max(0.5, rr - 2)
            xa = int(round(mid - half)); xb = int(round(mid + half)) - 1
            for xx in range(max(sx0, xa), min(sx1 - 1, xb) + 1):
                if yy == scallop - 1:
                    px(d, xx, y + h - scallop + yy, dark)
                elif xx in (max(sx0, xa), min(sx1 - 1, xb)):
                    px(d, xx, y + h - scallop + yy, dark)
                elif yy == 1 and xx <= mid:
                    px(d, xx, y + h - scallop + yy, hi)
                else:
                    px(d, xx, y + h - scallop + yy, col)


def sign_panel(d, x, y, w, h, bg, border, trim, hi=None, rivets=True, inner_shadow=True):
    ink = P["ink"]
    rect(d, x - 1, y - 1, w + 2, h + 2, ink)
    rect(d, x, y, w, h, border)
    hline(d, x, x + w - 1, y, P["gold_hi"] if border in (P["gold_mid"], P["gold"]) else border)
    rect(d, x + 1, y + 1, w - 2, h - 2, trim)
    rect(d, x + 2, y + 2, w - 4, h - 4, bg)
    hline(d, x + 3, x + w - 4, y + 2, hi or bg)
    if inner_shadow:
        hline(d, x + 3, x + w - 4, y + h - 3, trim)
    if rivets:
        for (rx, ry) in ((x + 2, y + 2), (x + w - 3, y + 2), (x + 2, y + h - 3), (x + w - 3, y + h - 3)):
            px(d, rx, ry, P["gold_hi"]); px(d, rx, ry + 1, P["gold_dark"])


def lantern(d, cx, top_y, s=8, cord=3, col=None, hi=None, dark=None):
    col = col or P["lantern"]; hi = hi or P["lantern_hi"]; dark = dark or P["lantern_dark"]
    ink = P["ink"]
    vline(d, cx, top_y, top_y + cord - 1, ink)
    rect(d, cx - 1, top_y + cord, 3, 2, P["gold_mid"])
    px(d, cx - 1, top_y + cord, P["gold_hi"])
    cy = top_y + cord + 2
    w = s
    h = int(s * 0.9)
    for yy in range(h):
        t = (yy + 0.5) / h - 0.5
        half = (w / 2.0) * math.sqrt(max(0.05, 1 - (t * 2) ** 2 * 0.88))
        xa, xb = int(round(cx - half)), int(round(cx + half))
        for xx in range(xa, xb + 1):
            c = col
            if xx <= xa or xx >= xb or yy == 0 or yy == h - 1:
                c = dark if (xx <= xa or yy == h - 1) else col
            if xx <= cx - 1 and yy < h // 2 and xx > xa:
                c = hi
            px(d, xx, cy + yy, c)
    px(d, cx - 1, cy + 1, P["cream"])
    # ribs
    vline(d, cx, cy + 1, cy + h - 2, dark)
    rect(d, cx - 2, cy - 2, 5, 2, P["ink"])
    rect(d, cx - 1, cy - 2, 3, 1, P["gold_mid"])
    px(d, cx, cy - 1, P["gold_hi"])
    rect(d, cx - 1, cy + h, 3, 2, P["gold_dark"])
    px(d, cx, cy + h, P["gold_hi"])
    # tassel
    vline(d, cx, cy + h + 2, cy + h + 4, P["gold_mid"] if s >= 8 else dark)
    px(d, cx, cy + h + 5, P["lantern_hi"] if s >= 8 else dark)


# ---------------------------------------------------------------------------
# sign icons (tiny pixel glyphs)
# ---------------------------------------------------------------------------
def icon_star(d, cx, cy, r=5, col=None, hi=None, outline=True):
    col = col or P["gold"]; hi = hi or P["gold_hi"]
    pts = []
    for k in range(10):
        ang = -math.pi / 2 + k * math.pi / 5
        rr = r if k % 2 == 0 else r * 0.44
        pts.append((cx + math.cos(ang) * rr, cy + math.sin(ang) * rr))
    if outline:
        poly(d, [(cx + (x - cx) * 1.18, cy + (y - cy) * 1.18) for x, y in pts], P["ink"])
    poly(d, pts, col)
    if hi:
        px(d, int(cx - r * 0.25), int(cy - r * 0.35), hi); px(d, int(cx - r * 0.35), int(cy - r * 0.1), hi)


def icon_wheat(d, cx, cy, h=11, col=None, hi=None):
    col = col or P["gold_light"]; hi = hi or P["gold_hi"]
    vline(d, cx, cy - h // 2 + 2, cy + h // 2, col)
    for k in range(3):
        yy = cy - h // 2 + 2 + k * 2
        for sx in (-2, 2):
            px(d, cx + sx, yy, col); px(d, cx + sx, yy + 1, col); px(d, cx + sx + (1 if sx < 0 else -1), yy, hi)
            px(d, cx + sx + (1 if sx < 0 else -1), yy + 1, col)
    px(d, cx, cy - h // 2 + 1, hi); px(d, cx, cy - h // 2, col)


def icon_scissors(d, cx, cy, s=1, col=None, hi=None, ink=None):
    col = col or P["slate_light"]; hi = hi or P["white"]; ink = ink or P["ink"]
    # blades crossing at top, handles (rings) below
    for sign in (-1, 1):
        x0, y0 = cx + sign * 2, cy - 4
        x1, y1 = cx - sign * 3, cy + 1
        for k in range(6):
            xx = int(round(x0 + (x1 - x0) * k / 5)); yy = int(round(y0 + (y1 - y0) * k / 5))
            px(d, xx, yy, ink); px(d, xx + (1 if sign > 0 else 0), yy + 1, ink)
        for k in range(5):
            xx = int(round(x0 + (x1 - x0) * k / 4)); yy = int(round(y0 + (y1 - y0) * k / 4))
            if k < 4:
                px(d, xx + (1 if sign < 0 else 0), yy, col)
        # handle ring
        dot_circle(d, cx + sign * 4, cy + 4, 2, ink)
        px(d, cx + sign * 4, cy + 4, P["brick"]); px(d, cx + sign * 4, cy + 3, P["cream"])
    px(d, cx, cy - 4, ink)
    px(d, cx + 1, cy - 3, col); px(d, cx - 1, cy - 3, hi)


def icon_comb(d, cx, cy, w=11, col=None, hi=None, ink=None):
    col = col or P["gold_light"]; hi = hi or P["gold_hi"]; ink = ink or P["ink"]
    rect(d, cx - w // 2 - 1, cy - 1, w + 2, 4, ink)
    rect(d, cx - w // 2, cy, w, 2, col)
    hline(d, cx - w // 2 + 1, cx + w // 2 - 2, cy, hi)
    for k in range(0, w, 2):
        vline(d, cx - w // 2 + k, cy + 2, cy + 5, ink)
        px(d, cx - w // 2 + k, cy + 2, col)


def icon_bun(d, cx, cy, r=4, col=None, hi=None, ink=None):
    col = col or P["cream"]; hi = hi or P["white"]; ink = ink or P["ink"]
    dot_circle(d, cx, cy, r + 1, ink)
    dot_circle(d, cx, cy, r, col)
    ell(d, cx - r + 1, cy - r, cx + r - 1, cy - 1, hi)
    px(d, cx, cy - r, P["wood_mid"]); px(d, cx - 1, cy - r + 1, P["wood_mid"]); px(d, cx + 1, cy - r + 1, P["wood_mid"])
    px(d, cx - 2, cy, P["cream_shadow"]); px(d, cx + 2, cy, P["cream_shadow"])


def icon_steamer(d, cx, cy, col=None, hi=None, ink=None):
    col = col or P["wood_light"]; hi = hi or P["wood_hi"]; ink = ink or P["ink"]
    # two stacked bamboo steamers, buns on top
    for k in range(2):
        y = cy - 2 + k * 5
        rect(d, cx - 7, y, 14, 5, ink)
        rect(d, cx - 6, y + 1, 12, 3, col if k == 0 else P["wood_hi"])
        hline(d, cx - 5, cx + 4, y + 1, hi)
        for xx in range(cx - 5, cx + 5, 3):
            vline(d, xx, y + 1, y + 3, P["wood_mid"])
        hline(d, cx - 6, cx + 5, y + 4, P["wood_mid"])
        if k == 0:
            icon_bun(d, cx - 2, y - 3, 2, col=P["cream"], hi=hi, ink=ink)
            icon_bun(d, cx + 3, y - 3, 2, col=P["cream"], hi=hi, ink=ink)
    # steam curls
    for (sx, sy) in ((cx - 3, cy - 8), (cx + 2, cy - 9)):
        px(d, sx, sy, P["cream"]); px(d, sx + 1, sy - 1, P["white"]); px(d, sx - 1, sy - 2, P["cream"]); px(d, sx, sy - 3, P["white"])


def icon_envelope(d, cx, cy, w=13, h=9, col=None, ink=None):
    col = col or P["cream"]; ink = ink or P["ink"]
    rect(d, cx - w // 2 - 1, cy - h // 2 - 1, w + 2, h + 2, ink)
    rect(d, cx - w // 2, cy - h // 2, w, h, col)
    hline(d, cx - w // 2 + 1, cx + w // 2 - 2, cy - h // 2, P["white"])
    # flap
    for k in range(w // 2 - 1):
        px(d, cx - w // 2 + 1 + k, cy - h // 2 + 1 + k // 2, P["wood_mid"])
        px(d, cx + w // 2 - 2 - k, cy - h // 2 + 1 + k // 2, P["wood_mid"])
    px(d, cx, cy, P["brick"]); px(d, cx, cy + 1, P["brick"]); px(d, cx - 1, cy, P["brick"]); px(d, cx + 1, cy, P["brick"])


def icon_camera(d, cx, cy, body=None, ink=None, hi=None):
    body = body or P["wood_mid"]; ink = ink or P["ink"]; hi = hi or P["gold_hi"]
    # vintage bellows camera on small tripod
    rect(d, cx - 8, cy - 5, 16, 10, ink)
    rect(d, cx - 7, cy - 4, 14, 8, body)
    hline(d, cx - 6, cx + 5, cy - 4, P["wood_light"])
    rect(d, cx - 5, cy - 5, 5, 2, ink); rect(d, cx - 4, cy - 5, 3, 1, P["gold_mid"])
    # big lens
    dot_circle(d, cx + 2, cy, 4, ink)
    dot_circle(d, cx + 2, cy, 3, P["gold_mid"])
    dot_circle(d, cx + 2, cy, 2, P["teal_dark"])
    dot_circle(d, cx + 1, cy - 1, 1, P["teal_light"])
    px(d, cx - 4, cy - 1, hi); px(d, cx - 5, cy, hi)
    # flash
    rect(d, cx - 8, cy - 8, 4, 4, ink); rect(d, cx - 7, cy - 7, 2, 2, P["gold_light"])
    px(d, cx - 7, cy - 7, P["white"])
    # tripod legs
    for dx in (-5, 0, 5):
        x0 = cx + dx; y0 = cy + 6
        for k in range(4):
            px(d, x0 + (dx // 5 if k < 2 else dx // 2), y0 + k, ink)
    # side wheel
    px(d, cx - 6, cy + 2, P["gold_hi"]); px(d, cx - 6, cy + 3, P["gold_dark"])


def icon_tools(d, cx, cy, ink=None):
    ink = ink or P["ink"]
    # crossed wrench + hammer (steel heads, wood handle)
    for k in range(9):
        xx = cx - 5 + k; yy = cy + 4 - k
        px(d, xx, yy, ink); px(d, xx + 1, yy, P["slate_light"]); px(d, xx + 1, yy + 1, ink)
    # wrench head upper-left
    rect(d, cx - 8, cy - 6, 5, 4, ink); rect(d, cx - 7, cy - 5, 3, 2, P["slate_light"]); px(d, cx - 8, cy - 6, P["white"])
    # hammer: handle upper-right to lower-left
    for k in range(8):
        px(d, cx + 4 - k, cy - 4 + k, ink); px(d, cx + 4 - k, cy - 3 + k, P["wood_light"])
    rect(d, cx + 1, cy - 7, 7, 4, ink); rect(d, cx + 2, cy - 6, 5, 2, P["gold_mid"]); hline(d, cx + 3, cx + 5, cy - 6, P["gold_hi"])


def icon_spool(d, cx, cy, ink=None):
    ink = ink or P["ink"]
    # spool + needle + thread loop + button
    rect(d, cx - 7, cy - 3, 8, 7, ink)
    rect(d, cx - 6, cy - 2, 6, 5, P["rose"])
    hline(d, cx - 5, cx - 2, cy - 2, P["pink_hi"]); hline(d, cx - 5, cx - 2, cy, P["brick_mid"])
    rect(d, cx - 8, cy - 4, 10, 2, P["wood_light"]); rect(d, cx - 8, cy + 3, 10, 2, P["wood_mid"])
    hline(d, cx - 7, cx + 0, cy - 4, P["wood_hi"])
    # needle & thread
    for k in range(6):
        px(d, cx + 1 + k, cy + 2 - k // 2, P["slate_light"]); px(d, cx + 1 + k, cy + 3 - k // 2, ink)
    for k in range(4):
        px(d, cx + 6, cy - 1 - k, P["rose"]); px(d, cx + 5 - k // 2, cy - 4, P["rose"])
    dot_circle(d, cx + 6, cy - 4, 2, ink); px(d, cx + 6, cy - 4, P["gold_hi"]); px(d, cx + 5, cy - 4, P["gold_mid"])


def icon_dress(d, cx, cy, ink=None):
    """Tiny dress-form mannequin for tailor window."""
    ink = ink or P["ink"]
    # stand
    rect(d, cx - 1, cy + 5, 2, 7, ink); rect(d, cx - 4, cy + 11, 8, 2, ink); rect(d, cx - 3, cy + 11, 6, 1, P["wood_mid"])
    # bodice + skirt
    poly(d, [(cx - 4, cy - 6), (cx + 4, cy - 6), (cx + 3, cy - 1), (cx, cy + 1), (cx - 3, cy - 1)], ink)
    poly(d, [(cx - 3, cy - 5), (cx + 3, cy - 5), (cx + 2, cy - 1), (cx, cy + 0), (cx - 2, cy - 1)], P["rose"])
    hline(d, cx - 3, cx + 2, cy - 5, P["pink_hi"])
    poly(d, [(cx - 3, cy - 1), (cx + 3, cy - 1), (cx + 5, cy + 6), (cx - 5, cy + 6)], ink)
    poly(d, [(cx - 2, cy), (cx + 2, cy), (cx + 4, cy + 5), (cx - 4, cy + 5)], P["pink"])
    vline(d, cx, cy, cx + 4, P["rose"]); px(d, cx - 2, cy + 3, P["pink_hi"]); px(d, cx + 2, cy + 4, P["rose"])
    # waist ribbon
    rect(d, cx - 3, cy - 1, 7, 2, P["ink"]); hline(d, cx - 2, cx + 2, cy - 1, P["gold_light"])


# ---------------------------------------------------------------------------
# 1. 供销社 (x36..148, y240..352) red brick, wood windows, old supply co-op
# ---------------------------------------------------------------------------
def b_supply(d):
    x, y, w, h = 36, 240, 112, 112
    roof_cols = dict(base=C("#A85B45"), hi=C("#CE7C5F"), lo=C("#874638"), dark=C("#5C3028"), ridge=C("#D9A47E"), ridge_hi=C("#F2CCAA"), ink=P["ink"])
    tile_roof(d, x, y, w, 19, roof_cols, inset=10, seed=101)
    # wall / brick
    wall_y = y + 19
    rect(d, x, wall_y, w, 95, P["ink"])
    brick_fill(d, x + 1, wall_y + 1, w - 2, 91, C("#B8644B"), C("#D28466"), C("#9A4D3A"), C("#743A2F"), bw=7, bh=3, seed=102)
    # pale patched plaster remnants & stains (age)
    plaster_fill(d, x + 8, wall_y + 26, 24, 22, C("#D8B08E"), C("#EBCDA9"), C("#B98A6C"), seed=103)
    for (sx, sy, sw, sh) in ((x + 20, wall_y + 18, 3, 14), (x + 92, wall_y + 30, 2, 20), (x + 46, wall_y + 4, 2, 8)):
        rect(d, sx, sy, sw, sh, C("#8B5039"))
    for xx in range(x + 6, x + w - 8, 11):
        px(d, xx, wall_y + 12, P["moss"]); px(d, xx + 1, wall_y + 13, P["leaf_mid"])
    # eave shadow & timber beams
    rect(d, x + 1, wall_y, w - 2, 3, C("#4A2B25"))
    hline(d, x + 2, x + w - 3, wall_y + 2, C("#7D4034"))
    for px_ in (x, x + w - 5):
        rect(d, px_, wall_y, 5, 91, P["ink"]); rect(d, px_ + 1, wall_y + 1, 3, 89, P["wood_dark"]); vline(d, px_ + 1, wall_y + 2, wall_y + 88, P["wood_mid"])
    # base plinth
    stone_fill(d, x + 1, y + 97, w - 2, 13, P["stone"], P["stone_hi"], P["stone_dark"], P["stone_deep"], bw=14, bh=5, seed=104)
    hline(d, x + 1, x + w - 2, y + 97, P["stone_hi"]); hline(d, x + 1, x + w - 2, y + 98, P["stone_light"])
    for k in range(x + 10, x + w - 6, 15):
        vline(d, k, y + 98, y + 108, P["stone_dark"])
    hline(d, x + 1, x + w - 2, y + 109, P["stone_deep"])
    # sign board
    sign_panel(d, x + 18, y + 24, 76, 22, bg=C("#F7E7C6"), border=C("#6F3B2E"), trim=C("#C99A5B"), hi=C("#FFF7E2"))
    icon_star(d, x + 31, y + 35, 6, col=C("#C34E3C"), hi=C("#F08C6E"))
    icon_wheat(d, x + 44, y + 35, 12)
    icon_wheat(d, x + 51, y + 35, 12)
    # little engraved dash marks (abstract)
    for k, ww in enumerate((8, 5, 7)):
        rect(d, x + 59, y + 31 + k * 4, ww, 1, C("#8C5B3F"))
        px(d, x + 59 + ww, y + 31 + k * 4, C("#B98A5E"))
    icon_star(d, x + 83, y + 34, 3, col=P["gold"], hi=P["gold_hi"], outline=False)
    # windows with green shutters + wood frames (y 294..316)
    for (wx, sh_left) in ((x + 10, True), (x + 78, False)):
        window(d, wx, y + 55, 26, 23, frame=P["wood_dark"], frame_hi=P["wood_light"], glass_top=C("#FFEFC1"), glass_bot=C("#E8BE84"), panes=(2, 2), curtain="lace", lit=True, flowerbox=True, seed=105)
        if sh_left:
            rect(d, wx - 6, y + 54, 5, 25, P["ink"]); rect(d, wx - 5, y + 55, 3, 23, C("#3F6B57")); hline(d, wx - 5, wx - 3, y + 58, C("#6B9A82")); hline(d, wx - 5, wx - 3, y + 64, C("#6B9A82")); hline(d, wx - 5, wx - 3, y + 70, C("#6B9A82"))
        else:
            rect(d, wx + 27, y + 54, 5, 25, P["ink"]); rect(d, wx + 28, y + 55, 3, 23, C("#3F6B57")); hline(d, wx + 28, wx + 30, y + 58, C("#6B9A82")); hline(d, wx + 28, wx + 30, y + 64, C("#6B9A82")); hline(d, wx + 28, wx + 30, y + 70, C("#6B9A82"))
    # centre double door (rel x 46..70 -> abs 82..106)
    door(d, x + 46, y + 64, 24, 40, leaf=C("#8A5A3B"), leaf_hi=C("#B48256"), frame=P["wood_dark"], frame_hi=P["wood_light"], glass_top=C("#FFEFC1"), glass_bot=C("#D9AE78"), curtain="half", double=True, transom=True, steps=[(0, 3), (3, 6)], seed=106)
    # hanging lanterns from eaves
    lantern(d, x + 13, y + 19, 8, cord=2)
    lantern(d, x + 99, y + 19, 8, cord=2)
    # old bench / crates / broom touching base corners (inside rect)
    crate(d, x + 4, y + 85, 7, col=C("#B98555"))
    rect(d, x + 4, y + 84, 7, 1, P["ink"]); px(d, x + 7, y + 84, P["wood_hi"])
    # ivy climbing corner
    R = random.Random(107)
    for k in range(26):
        gx = x + 2 + R.randint(0, 8); gy = y + 36 + R.randint(0, 56)
        if R.random() < 0.6:
            px(d, gx, gy, P["leaf"]); px(d, gx + 1, gy + 1, P["leaf_dark"]); 
            if R.random() < 0.3:
                px(d, gx, gy - 1, P["leaf_hi"])
    # tiny wall notice left of door
    rect(d, x + 74, y + 82, 6, 7, P["ink"]); rect(d, x + 75, y + 83, 4, 5, P["cream"]); hline(d, x + 75, x + 78, y + 85, P["wood_mid"]); px(d, x + 77, y + 83, P["brick"])


# ---------------------------------------------------------------------------
# 2. 邮电所 (x288..412, y64..168) green post & telecom office
# ---------------------------------------------------------------------------
def b_post(d):
    x, y, w, h = 288, 64, 124, 104
    roof_cols = dict(base=C("#3E7B6E"), hi=C("#6DB3A0"), lo=C("#2E6058"), dark=C("#1E423E"), ridge=C("#A7CDB4"), ridge_hi=C("#D9EFD8"), ink=P["ink"])
    tile_roof(d, x, y, w, 17, roof_cols, inset=10, seed=201)
    wall_y = y + 17
    # wall ink + cream plaster
    rect(d, x, wall_y, w, 88, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 87, C("#F2E7C9"), C("#FFF8E2"), C("#DCCDA9"), seed=202)
    # green tile wainscot lower
    brick_fill(d, x + 5, y + 72, w - 10, 17, C("#3E7C6B"), C("#62A994"), C("#2F6255"), C("#22483F"), bw=6, bh=4, seed=203)
    hline(d, x + 5, x + w - 6, y + 72, P["gold_mid"]); hline(d, x + 5, x + w - 6, y + 73, C("#8DC1A9"))
    # corner green timber posts w/ gold caps
    for px_ in (x, x + w - 5):
        rect(d, px_, wall_y, 5, 88, P["ink"]); rect(d, px_ + 1, wall_y + 1, 3, 87, C("#2F6255")); vline(d, px_ + 1, wall_y + 2, y + 158, C("#4C8B79"))
        rect(d, px_, wall_y, 5, 3, P["gold_mid"]); hline(d, px_ + 1, px_ + 3, wall_y, P["gold_hi"])
    rect(d, x, wall_y, w, 3, C("#23483F")); hline(d, x + 1, x + w - 2, wall_y + 2, C("#3D7264"))
    # base
    stone_fill(d, x + 1, y + 89, w - 2, 11, P["stone"], P["stone_hi"], P["stone_dark"], P["stone_deep"], bw=14, bh=4, seed=204)
    hline(d, x + 1, x + w - 2, y + 89, P["stone_hi"]); hline(d, x + 1, x + w - 2, y + 99, P["stone_deep"])
    # sign: deep green + gold, envelope & signal rays + tiny stars
    sign_panel(d, x + 15, y + 23, 94, 20, bg=C("#1F564E"), border=C("#D6A54C"), trim=C("#8C6229"), hi=C("#3E8172"))
    icon_envelope(d, x + 31, y + 33, 14, 9)
    # postal horn / signal arcs
    for k, r in enumerate((4, 7, 10)):
        for a in range(-55, 56, 10):
            rad = math.radians(a - 90)
            xx = int(round(x + 46 + math.cos(rad) * r)); yy = int(round(y + 34 + math.sin(rad) * r))
            if 0 <= xx < 1024 and 0 <= yy < 768 and (k + a // 10) % 2 == 0:
                px(d, xx, yy, P["gold_light"] if k < 2 else P["gold_mid"])
    icon_star(d, x + 51, y + 29, 2.5, col=P["gold_light"], hi=P["gold_hi"], outline=False)
    # tiny abstract telegraph marks in cream/gold (three short dashes)
    for k, ww in enumerate((9, 6, 11)):
        rect(d, x + 58, y + 30 + k * 3, ww, 1, P["gold_light"] if k != 1 else P["cream"])
    # small gold wing emblem
    px(d, x + 92, y + 31, P["gold_hi"]); px(d, x + 93, y + 32, P["gold"]); px(d, x + 94, y + 33, P["gold_mid"]); px(d, x + 93, y + 34, P["gold"]); px(d, x + 92, y + 35, P["gold_mid"])
    # windows: left & right (green frames, lace)
    window(d, x + 14, y + 49, 24, 22, frame=C("#2F6255"), frame_hi=C("#5B9A86"), glass_top=C("#FFF1C6"), glass_bot=C("#EBC488"), panes=(2, 2), curtain="lace", lit=True, flowerbox=True, seed=205)
    window(d, x + 86, y + 49, 24, 22, frame=C("#2F6255"), frame_hi=C("#5B9A86"), glass_top=C("#FFF1C6"), glass_bot=C("#EBC488"), panes=(2, 2), curtain="lace", lit=True, flowerbox=True, seed=206)
    # double green door (x338..362, abs) with transom & steps
    door(d, x + 50, y + 53, 24, 41, leaf=C("#356F60"), leaf_hi=C("#5E9F8A"), frame=C("#23483F"), frame_hi=C("#4C8B79"), glass_top=C("#FFF1C6"), glass_bot=C("#E5B97C"), curtain="half", double=True, transom=True, steps=[(0, 4), (3, 7)], seed=207)
    # little wall clock between sign & door around x=326? place at left near window
    dot_circle(d, x + 72, y + 62, 5, P["ink"]); dot_circle(d, x + 72, y + 62, 4, P["cream"]); dot_circle(d, x + 72, y + 62, 3, P["parchment"])
    px(d, x + 72, y + 60, P["ink"]); px(d, x + 72, y + 61, P["ink"]); px(d, x + 72, y + 62, P["ink"]); px(d, x + 74, y + 62, P["ink"]); px(d, x + 71, y + 62, P["rose"])
    # pillar postbox (green) right front inside rect: x=394..406? wall right edge 412; place x=394..406,y=139..161
    bx, by = x + 104, y + 75
    rect(d, bx - 1, by, 13, 21, P["ink"])
    rect(d, bx, by + 1, 11, 19, C("#2F6D5E"))
    rect(d, bx + 1, by + 2, 4, 16, C("#4C8F7C"))
    ell(d, bx, by - 3, bx + 11, by + 4, P["ink"]); ell(d, bx + 1, by - 2, bx + 10, by + 3, C("#3E806E"))
    ell(d, bx + 3, by - 2, bx + 7, by + 1, C("#72B29E"))
    rect(d, bx + 2, by + 6, 7, 2, P["ink"]); px(d, bx + 3, by + 6, P["gold"]); px(d, bx + 4, by + 6, P["gold_light"])
    rect(d, bx + 3, by + 10, 6, 5, P["gold_mid"]); rect(d, bx + 4, by + 11, 4, 3, P["gold_light"]); px(d, bx + 5, by + 12, P["brick"]); px(d, bx + 6, by + 12, P["brick"]); px(d, bx + 5, by + 13, P["brick"])
    rect(d, bx, by + 18, 11, 2, P["ink"]); px(d, bx + 1, by + 20, P["stone_deep"]); px(d, bx + 9, by + 20, P["stone_deep"])
    # mail sack & letters near left of door
    ell(d, x + 35, y + 86, x + 47, y + 96, P["ink"]); ell(d, x + 36, y + 87, x + 46, y + 95, C("#C9B38C")); px(d, x + 39, y + 89, P["cream"]); px(d, x + 41, y + 90, P["cream"]); hline(d, x + 38, x + 43, y + 86, P["brown"] if "brown" in P else P["wood_mid"])
    rect(d, x + 36, y + 85, 6, 2, P["ink"]); hline(d, x + 37, x + 40, y + 85, P["cream"]); px(d, x + 39, y + 88, P["brick"])
    # small green hanging sign / notice
    rect(d, x + 8, y + 74, 9, 11, P["ink"]); rect(d, x + 9, y + 75, 7, 9, C("#F4E8C8")); hline(d, x + 10, x + 14, y + 77, C("#397565")); hline(d, x + 10, x + 13, y + 79, C("#397565")); hline(d, x + 10, x + 14, y + 81, C("#397565"))


# ---------------------------------------------------------------------------
# 3. 理发店 (x560..684, y244..360) red/white barber pole, striped awning
# ---------------------------------------------------------------------------
def b_barber(d):
    x, y, w, h = 560, 244, 124, 116
    roof_cols = dict(base=C("#4F6574"), hi=C("#7E98A8"), lo=C("#3E515F"), dark=C("#273742"), ridge=C("#C9D4CE"), ridge_hi=C("#EFF4EA"), ink=P["ink"])
    tile_roof(d, x, y, w, 18, roof_cols, inset=10, seed=301)
    wall_y = y + 18
    rect(d, x, wall_y, w, 98, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 96, C("#F4E2C2"), C("#FFF7E4"), C("#DDC6A0"), seed=302)
    # cream fascia with dentils
    rect(d, x + 1, wall_y, w - 2, 6, C("#F6E8CC")); rect(d, x + 1, wall_y, w - 2, 2, C("#FFFAEC"))
    for k in range(x + 4, x + w - 4, 6):
        rect(d, k, wall_y + 4, 3, 2, C("#C7AE86"))
    hline(d, x + 1, x + w - 2, wall_y + 6, P["wood_dark"])
    # teal wood corner posts & pilasters
    for px_ in (x, x + w - 6, x + 60):
        rect(d, px_, wall_y + 2, 6, 96, P["ink"]); rect(d, px_ + 1, wall_y + 3, 4, 94, P["teal_dark"]); vline(d, px_ + 1, wall_y + 4, y + 104, P["teal_mid"]); px(d, px_ + 1, wall_y + 8, P["teal_light"])
    # blue-grey brick plinth
    brick_fill(d, x + 1, y + 97, w - 2, 13, C("#6E8794"), C("#93AAB4"), C("#58717E"), C("#405560"), bw=10, bh=4, seed=303)
    hline(d, x + 1, x + w - 2, y + 97, C("#C9D6D8")); hline(d, x + 1, x + w - 2, y + 98, P["teal_light"])
    hline(d, x + 1, x + w - 2, y + 109, P["stone_deep"])
    # sign: deep teal w/ cream/gold, scissors+comb & red barber swirl emblem
    sign_panel(d, x + 14, y + 25, 96, 20, bg=C("#214A56"), border=C("#E3C37A"), trim=C("#8A6A33"), hi=C("#3E7482"))
    icon_scissors(d, x + 28, y + 35, col=P["slate_light"], hi=P["white"])
    icon_comb(d, x + 43, y + 34, 11, col=P["gold_light"], hi=P["gold_hi"])
    # tiny red-white-blue swirl
    for k in range(5):
        px(d, x + 57, y + 31 + k, P["brick"] if k % 2 == 0 else P["cream"])
        px(d, x + 58, y + 31 + k, P["cream"] if k % 2 == 0 else C("#4C8FB0"))
    for k, ww in enumerate((10, 7, 12)):
        rect(d, x + 64, y + 30 + k * 3, ww, 1, P["cream"] if k != 1 else P["gold_light"])
    icon_star(d, x + 96, y + 34, 3, col=P["gold_light"], hi=P["gold_hi"], outline=False)
    # big red/cream striped awning over shopfront (x562..682, y290..307)
    awning(d, x + 2, y + 46, w - 4, 17, C("#C85043"), C("#F5E6C7"), C("#E97B67"), C("#FFF8E6"), C("#8E372F"), stripe=8, scallop=4)
    # storefront: left display window (barber chair + mirror), centre glass door, right window
    wx, wy, ww, wh = x + 14, y + 66, 36, 31
    window(d, wx, wy, ww, wh, frame=P["teal_dark"], frame_hi=P["teal_light"], glass_top=C("#FFF0C3"), glass_bot=C("#E8C184"), panes=(1, 1), lit=True, sill=True, seed=304)
    # inside left: mirror (round), barber chair silhouette, bottles on shelf
    dot_circle(d, wx + 11, wy + 10, 6, P["ink"]); dot_circle(d, wx + 11, wy + 10, 5, C("#BFE0DD")); dot_circle(d, wx + 11, wy + 10, 4, C("#DDF0EA"))
    hline(d, wx + 8, wx + 14, wy + 7, P["white"]); px(d, wx + 9, wy + 8, P["white"])
    # chair: seat/back red, chrome arm/footrest
    rect(d, wx + 21, wy + 12, 8, 10, P["ink"]); rect(d, wx + 22, wy + 13, 6, 8, C("#B94A3E")); rect(d, wx + 22, wy + 13, 2, 7, C("#E07863")); hline(d, wx + 22, wx + 27, wy + 15, P["gold_light"])
    rect(d, wx + 19, wy + 19, 12, 3, P["ink"]); rect(d, wx + 20, wy + 20, 10, 1, P["slate_light"]); vline(d, wx + 26, wy + 21, wy + 25, P["slate_mid"]); rect(d, wx + 23, wy + 25, 7, 2, P["ink"]); hline(d, wx + 24, wx + 28, wy + 25, P["gold_mid"])
    for k in range(4):
        rect(d, wx + 2 + k * 3, wy + 22, 2, 5, P["ink"]); rect(d, wx + 2 + k * 3, wy + 23, 1, 3, [P["teal"], P["rose"], P["gold"], P["cream"]][k])
    # right window (wavy hair poster + product bottles)
    wx2, wy2, ww2, wh2 = x + 90, y + 66, 26, 31
    window(d, wx2, wy2, ww2, wh2, frame=P["teal_dark"], frame_hi=P["teal_light"], glass_top=C("#FFF0C3"), glass_bot=C("#E8C184"), panes=(1, 1), curtain="side", lit=True, flowerbox=True, seed=305)
    # poster inside: face+wave hair
    rect(d, wx2 + 7, wy2 + 7, 12, 13, P["ink"]); rect(d, wx2 + 8, wy2 + 8, 10, 11, P["pink_hi"]); dot_circle(d, wx2 + 13, wy2 + 11, 3, P["skin"]); px(d, wx2 + 12, wy2 + 11, P["ink"]); px(d, wx2 + 14, wy2 + 11, P["ink"])
    for k in range(4):
        px(d, wx2 + 9 + k, wy2 + 8 + (k % 2), P["ink"]); px(d, wx2 + 10 + k, wy2 + 7, P["ink"]); px(d, wx2 + 15, wy2 + 8 + k, P["ink"])
    px(d, wx2 + 13, wy2 + 13, P["rose"]); rect(d, wx2 + 10, wy2 + 16, 6, 3, P["rose"]); px(d, wx2 + 11, wy2 + 16, P["pink_hi"])
    # bottles on sill
    for k, col in enumerate((P["teal"], P["gold"], P["rose"])):
        rect(d, wx2 + 3 + k * 4, wy2 + 24, 2, 5, col); px(d, wx2 + 3 + k * 4, wy2 + 23, P["ink"])
    # glass door at x614..641 (w27), y308..350
    door(d, x + 54, y + 64, 27, 42, leaf=P["teal_dark"], leaf_hi=P["teal_light"], frame=C("#1D3E47"), frame_hi=P["teal_mid"], glass_top=C("#FFF0C3"), glass_bot=C("#E3B97D"), curtain="half", transom=True, steps=[(0, 3), (3, 6)], seed=306, sign_charm=True)
    # vertical barber pole at right edge x674..682, y302..342 (inside rect)
    bx = x + 114
    rect(d, bx - 1, y + 58, 9, 40, P["ink"])
    rect(d, bx, y + 60, 7, 36, C("#F5E9CE"))
    for k in range(36):
        yy = y + 60 + k
        for dx in range(7):
            if (dx + k) % 6 in (0, 1):
                px(d, bx + dx, yy, C("#C64D42"))
            elif (dx + k) % 6 in (3, 4):
                px(d, bx + dx, yy, C("#3D7FA6"))
        px(d, bx, yy, P["slate_dark"] if k % 2 else P["slate_light"])
        px(d, bx + 6, yy, P["slate_dark"])
    rect(d, bx - 2, y + 56, 11, 5, P["ink"]); rect(d, bx - 1, y + 57, 9, 3, P["gold_mid"]); hline(d, bx, bx + 7, y + 57, P["gold_hi"])
    rect(d, bx - 2, y + 95, 11, 5, P["ink"]); rect(d, bx - 1, y + 96, 9, 3, P["gold_mid"]); hline(d, bx, bx + 7, y + 96, P["gold_hi"]); px(d, bx + 3, y + 100, P["gold_dark"])
    px(d, bx + 3, y + 53, P["gold"]); px(d, bx + 3, y + 54, P["gold_hi"])
    # flower box under left window & potted plant by door
    for k in range(3):
        fl = [P["pink_hi"], P["gold_light"], P["white"]][k]
        px(d, x + 23 + k * 3, y + 100, fl); px(d, x + 24 + k * 3, y + 100, fl); px(d, x + 23 + k * 3, y + 99, P["leaf"]); px(d, x + 24 + k * 3, y + 101, P["leaf_mid"])
    rect(d, x + 62, y + 93, 10, 9, P["ink"]); rect(d, x + 63, y + 94, 8, 8, C("#B5614A")); hline(d, x + 63, x + 70, y + 94, C("#E0916F"))
    for (dx, dy) in ((2, 3), (5, 2), (4, 5), (7, 4), (3, 6)):
        px(d, x + 63 + dx, y + 94 + dy, P["leaf"]); px(d, x + 63 + dx, y + 94 + dy - 1, P["leaf_hi"])
    px(d, x + 66, y + 96, P["pink_hi"]); px(d, x + 68, y + 97, P["gold_light"])
    # small hanging bell by door
    px(d, x + 68, y + 62, P["gold_mid"]); px(d, x + 68, y + 63, P["gold_hi"]); px(d, x + 67, y + 64, P["gold_dark"]); px(d, x + 69, y + 64, P["gold_dark"])


# ---------------------------------------------------------------------------
# 4. 早点铺 (x36..144, y442..532) breakfast shop, steamers & warm curtain
# ---------------------------------------------------------------------------
def b_breakfast(d):
    x, y, w, h = 36, 442, 108, 90
    roof_cols = dict(base=C("#7E4C3D"), hi=C("#A96B52"), lo=C("#603A30"), dark=C("#3D2520"), ridge=C("#D1A17D"), ridge_hi=C("#F0C9A4"), ink=P["ink"])
    tile_roof(d, x, y, w, 15, roof_cols, inset=8, seed=401)
    wall_y = y + 15
    rect(d, x, wall_y, w, 75, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 72, C("#F3D58E"), C("#FFEDBB"), C("#DBBC77"), seed=402)
    # timber frame: posts & beams
    for px_ in (x, x + 8, x + w - 8, x + w - 4):
        rect(d, px_, wall_y, 4, 72, P["ink"]); rect(d, px_ + 1, wall_y + 1, 2, 70, C("#7E5138")); vline(d, px_ + 1, wall_y + 2, y + 84, C("#A96F4B"))
    rect(d, x, wall_y, w, 4, C("#5A3828")); hline(d, x + 1, x + w - 2, wall_y + 1, C("#8D5C3C"))
    rect(d, x + 1, y + 71, w - 2, 3, C("#7E5138")); hline(d, x + 2, x + w - 3, y + 71, C("#B07C54"))
    # lower warm wood panels / brick base
    brick_fill(d, x + 1, y + 78, w - 2, 10, C("#9B6244"), C("#C08560"), C("#7E4C35"), C("#573223"), bw=9, bh=4, seed=403)
    hline(d, x + 1, x + w - 2, y + 78, C("#E5B78B")); hline(d, x + 1, x + w - 2, y + 87, P["ink"])
    # sign: cream with red border, steamer + buns + steam, red accents
    sign_panel(d, x + 14, y + 20, 78, 19, bg=C("#FFF2D2"), border=C("#8E3F2C"), trim=C("#D59A58"), hi=C("#FFFBEA"))
    icon_steamer(d, x + 27, y + 29, col=C("#E2B36B"), hi=C("#FFE0A6"))
    icon_bun(d, x + 57, y + 32, 3)
    icon_bun(d, x + 64, y + 32, 3)
    for k, ww in enumerate((7, 5, 8)):
        rect(d, x + 70, y + 27 + k * 3, ww, 1, C("#B34A35") if k != 1 else P["wood_mid"])
    # red/cream little awning over door on right (x104..142, y483..496)
    awning(d, x + 68, y + 41, 39, 13, C("#BF4C3B"), C("#F7E6C4"), C("#DF725B"), C("#FFFAEB"), C("#873427"), stripe=6, scallop=3)
    # left open counter/window (x44..86, y=484..512) with steamers, youtiao tray, soy pot
    wx, wy, ww, wh = x + 8, y + 42, 44, 29
    rect(d, wx - 2, wy - 2, ww + 4, wh + 4, P["ink"])
    rect(d, wx, wy, ww, wh, C("#6B432B"))
    # warm dark interior
    for yy in range(wy + 2, wy + wh - 1):
        t = (yy - wy) / wh
        hline(d, wx + 2, wx + ww - 3, yy, C("#FFE6AD") if t < 0.35 else (C("#E8BC7A") if t < 0.7 else C("#B98253")))
    # red scalloped valance inside top
    for xx in range(wx + 2, wx + ww - 2):
        px(d, xx, wy + 2, C("#B84333")); px(d, xx, wy + 3, C("#B84333") if (xx - wx) % 4 < 2 else P["cream"]); px(d, xx, wy + 4, C("#D96D51") if (xx - wx) % 4 < 2 else C("#FFF2D2"))
    # steamers stack (left)
    sx, sy = wx + 4, wy + 13
    for k in range(3):
        yy = sy + 5 - k * 5
        rect(d, sx - 1, yy, 19, 6, P["ink"]); rect(d, sx, yy + 1, 17, 4, C("#E6BC78") if k != 1 else C("#F1CE90"))
        hline(d, sx + 1, sx + 15, yy + 1, C("#FFE2AC")); hline(d, sx + 1, sx + 15, yy + 4, C("#B5844D"))
        for tx in range(sx + 3, sx + 16, 4):
            vline(d, tx, yy + 2, yy + 3, C("#C6985E"))
    # buns in open top steamer
    icon_bun(d, sx + 4, sy - 4, 2.6); icon_bun(d, sx + 11, sy - 4, 2.6)
    # steam curls (cream pixels rising into glass)
    for (ax, ay) in ((sx + 5, sy - 9), (sx + 10, sy - 11), (sx + 7, sy - 4)):
        px(d, ax, ay, P["cream"]); px(d, ax + 1, ay - 1, P["white"]); px(d, ax, ay - 2, P["cream"]); px(d, ax - 1, ay - 3, P["white"]); px(d, ax, ay - 4, P["cream"])
    # tray of youtiao (golden sticks) right
    tx, ty = wx + 23, wy + 17
    rect(d, tx - 1, ty - 1, 17, 9, P["ink"]); rect(d, tx, ty, 15, 7, C("#D9C39A")); hline(d, tx, tx + 14, ty, P["FFF1D0"] if False else P["cream"])
    for k in range(3):
        rect(d, tx + 2, ty + 1 + k * 2, 11, 1, C("#D58B3A")); px(d, tx + 2, ty + 1 + k * 2, C("#F7BC6B")); px(d, tx + 12, ty + 1 + k * 2, C("#A9672B"))
    # soy milk pot right
    px(d, wx + 35, wy + 10, P["slate_light"]); rect(d, wx + 33, wy + 11, 7, 6, P["ink"]); rect(d, wx + 34, wy + 12, 5, 4, P["slate_light"]); px(d, wx + 35, wy + 12, P["white"]); rect(d, wx + 32, wy + 16, 9, 2, P["ink"])
    # counter plank in front
    rect(d, wx - 3, wy + wh, ww + 6, 4, P["ink"]); rect(d, wx - 2, wy + wh, ww + 4, 2, C("#DDAE72")); hline(d, wx - 1, wx + ww + 2, wy + wh, C("#FFE2AC"))
    rect(d, wx - 3, wy + wh + 4, ww + 6, 2, P["ink"]); rect(d, wx - 2, wy + wh + 4, ww + 4, 1, C("#8E5D3C"))
    # small menu tags hanging at left of window
    for k, col in enumerate((P["cream"], C("#F7D9A0"))):
        rect(d, wx - 9 + k * 5, wy + 3, 4, 8, P["ink"]); rect(d, wx - 8 + k * 5, wy + 4, 2, 6, col); px(d, wx - 7 + k * 5, wy + 6, C("#B34A35")); px(d, wx - 7 + k * 5, wy + 8, C("#B34A35"))
    # right glass door with warm half curtain & red/cream noren at top
    dx0, dy0, dw, dh = x + 70, y + 56, 24, 31
    door(d, dx0, dy0, dw, dh, leaf=C("#9A5B3B"), leaf_hi=C("#C68658"), frame=C("#5A3828"), frame_hi=C("#9A6A45"), glass_top=C("#FFF0C2"), glass_bot=C("#E9BD7F"), curtain="half", steps=[(0, 3), (3, 6)], seed=404, sign_charm=True)
    # noren stripes (cream/red cloth) hanging in upper glass
    for k in range(4):
        xx = dx0 + 3 + k * 5
        rect(d, xx, dy0 + 4, 4, 8, C("#B84333") if k % 2 == 0 else C("#FFF1D0"))
        rect(d, xx, dy0 + 11, 4, 2, P["cream"] if k % 2 == 0 else C("#B84333"))
        px(d, xx + 1, dy0 + 7, P["gold_hi"] if k % 2 == 0 else C("#B84333"))
    # red lanterns under eave
    lantern(d, x + 10, y + 15, 8, cord=2)
    lantern(d, x + 97, y + 15, 8, cord=2)
    # wooden stool & small sign A-frame left bottom inside rect (x40..56, y514..530)
    rect(d, x + 3, y + 82, 13, 3, P["ink"]); rect(d, x + 4, y + 82, 11, 1, C("#D29B61")); hline(d, x + 4, x + 14, y + 82, C("#FFD79B"))
    for lx in (x + 5, x + 12):
        rect(d, lx, y + 85, 2, 5, P["ink"]); rect(d, lx, y + 85, 1, 4, C("#9A643F"))
    # jar/pot at right front
    rect(d, x + 97, y + 82, 7, 6, P["ink"]); rect(d, x + 98, y + 83, 5, 5, C("#B5543B")); hline(d, x + 98, x + 102, y + 83, C("#EB8F6A")); px(d, x + 100, y + 85, C("#F8D6A0"))
    # tiled corner deco at base
    hline(d, x + 1, x + w - 2, y + 88, P["stone_deep"])


# ---------------------------------------------------------------------------
# 5. 老照相馆 (x590..704, y614..704) vintage photo studio
# ---------------------------------------------------------------------------
def b_photo(d):
    x, y, w, h = 590, 614, 114, 90
    roof_cols = dict(base=C("#4F5F5E"), hi=C("#7E918C"), lo=C("#3C4A4A"), dark=C("#263233"), ridge=C("#C9B78D"), ridge_hi=C("#EFE0B7"), ink=P["ink"])
    tile_roof(d, x, y, w, 15, roof_cols, inset=8, seed=501)
    wall_y = y + 15
    rect(d, x, wall_y, w, 75, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 72, C("#DDE2C6"), C("#F7F7E2"), C("#BEC7A6"), seed=502)
    # timber frame dark brown + top shadow
    for px_ in (x, x + w - 5):
        rect(d, px_, wall_y, 5, 72, P["ink"]); rect(d, px_ + 1, wall_y + 1, 3, 70, C("#54453A")); vline(d, px_ + 1, wall_y + 2, y + 84, C("#8A7057"))
    rect(d, x, wall_y, w, 4, C("#2E3A38")); hline(d, x + 1, x + w - 2, wall_y + 1, C("#5F6B62"))
    rect(d, x + 1, y + 68, w - 2, 4, C("#6B5140")); hline(d, x + 2, x + w - 3, y + 68, C("#A1835F"))
    # lower wood panels
    rect(d, x + 1, y + 72, w - 2, 12, C("#6F5842"))
    for k in range(x + 5, x + w - 6, 9):
        rect(d, k, y + 74, 6, 8, P["ink"]); rect(d, k + 1, y + 75, 4, 6, C("#8D6B4C")); hline(d, k + 1, k + 4, y + 75, C("#B69068"))
    hline(d, x + 1, x + w - 2, y + 85, P["stone_deep"])
    stone_fill(d, x + 1, y + 85, w - 2, 5, P["stone"], P["stone_hi"], P["stone_dark"], P["stone_deep"], bw=12, bh=3, seed=503)
    # sign: dark teal, gold frame, vintage camera + film stars
    sign_panel(d, x + 9, y + 22, 96, 22, bg=C("#233F41"), border=C("#D8B66B"), trim=C("#86642F"), hi=C("#3D6664"))
    icon_camera(d, x + 28, y + 33, body=C("#7A5A3E"))
    icon_star(d, x + 50, y + 29, 3, col=P["gold_light"], hi=P["gold_hi"], outline=False)
    icon_star(d, x + 57, y + 34, 2, col=P["gold_light"], hi=P["gold_hi"], outline=False)
    # small framed "photo" marks
    for k, ww in enumerate((14, 9, 12)):
        rect(d, x + 63, y + 29 + k * 4, ww, 1, P["cream"] if k != 1 else P["gold_light"])
        if k == 0:
            px(d, x + 63 + ww, y + 29, P["rose"])
    # tiny film strip icon on right side of sign: 3 holes
    rect(d, x + 88, y + 28, 9, 10, P["ink"]); rect(d, x + 89, y + 29, 7, 8, P["parchment"])
    for k in range(3):
        px(d, x + 91, y + 30 + k * 3, P["ink"]); px(d, x + 93, y + 30 + k * 3, P["ink"]); px(d, x + 92, y + 31 + k * 3, C("#4F5F5E"))
    # teal/cream awning (x592..702, y656..670)
    awning(d, x + 2, y + 42, w - 4, 15, C("#3F7F77"), C("#F4E8CA"), C("#66A79A"), C("#FFFAEA"), C("#2A5B56"), stripe=8, scallop=3)
    # left display window: 2 framed portraits + landscape + tiny camera
    wx, wy, ww, wh = x + 11, y + 59, 38, 26
    window(d, wx, wy, ww, wh, frame=C("#54453A"), frame_hi=C("#9A7D5B"), glass_top=C("#FFF0C5"), glass_bot=C("#E5BF85"), panes=(1, 1), lit=True, sill=True, seed=504)
    # framed photos inside
    for (fx, fy, fw_, fh_, kind) in ((wx + 3, wy + 4, 11, 14, 0), (wx + 17, wy + 3, 9, 11, 1), (wx + 17, wy + 15, 9, 7, 2)):
        rect(d, fx - 1, fy - 1, fw_ + 2, fh_ + 2, P["ink"])
        rect(d, fx, fy, fw_, fh_, P["gold_mid"] if kind != 1 else P["wood_light"])
        rect(d, fx + 1, fy + 1, fw_ - 2, fh_ - 2, P["cream"])
        if kind == 0:  # portrait silhouette
            dot_circle(d, fx + fw_ // 2, fy + 5, 2, C("#8C6B54")); rect(d, fx + 3, fy + 7, fw_ - 6, 4, C("#8C6B54")); px(d, fx + fw_ // 2, fy + 8, P["rose"])
        elif kind == 1:  # landscape
            hline(d, fx + 2, fx + fw_ - 3, fy + 5, P["sky"]); hline(d, fx + 2, fx + fw_ - 3, fy + 7, P["leaf"]); rect(d, fx + 5, fy + 3, 2, 2, P["gold_light"])
        else:  # tiny group
            for kx in range(3):
                dot_circle(d, fx + 2 + kx * 2, fy + 3, 1, C("#8C6B54")); px(d, fx + 2 + kx * 2, fy + 4, C("#8C6B54"))
    # little vintage camera on window sill left
    rect(d, wx + 2, wy + 17, 9, 6, P["ink"]); rect(d, wx + 3, wy + 18, 7, 4, C("#5D6B6A")); dot_circle(d, wx + 6, wy + 20, 2, P["ink"]); dot_circle(d, wx + 6, wy + 20, 1, P["teal_light"]); px(d, wx + 3, wy + 18, P["gold_hi"]); px(d, wx + 9, wy + 17, P["gold_mid"])
    # teal door right of window (x648..674, y668..698)
    door(d, x + 58, y + 54, 26, 30, leaf=C("#3B6E66"), leaf_hi=C("#6AA79A"), frame=C("#2B4B46"), frame_hi=C("#5C8A7E"), glass_top=C("#FFF0C3"), glass_bot=C("#DDB77D"), curtain="half", transom=True, steps=[(0, 3), (3, 6)], seed=505, sign_charm=True)
    # right small window with old camera silhouette
    window(d, x + 89, y + 60, 17, 19, frame=C("#54453A"), frame_hi=C("#9A7D5B"), glass_top=C("#FFF0C5"), glass_bot=C("#E5BF85"), panes=(1, 1), lit=True, sill=True, seed=506)
    rect(d, x + 92, y + 66, 10, 7, P["ink"]); rect(d, x + 93, y + 67, 8, 5, C("#66564A")); dot_circle(d, x + 97, y + 69, 2, P["ink"]); px(d, x + 97, y + 69, P["gold_light"]); rect(d, x + 94, y + 65, 4, 2, P["ink"]); px(d, x + 95, y + 65, P["gold"])
    # tripod with bellows camera standing at right front corner (x666..690,y=670..700), inside rect
    tx = x + 80
    for dx, dy in ((-5, 9), (0, 10), (5, 9)):
        for k in range(8):
            px(d, tx + dx + (dx // 5) * (k // 3), y + 61 + dy + k, P["ink"])
            if k < 6:
                px(d, tx + dx + (dx // 5) * (k // 3) - 1, y + 61 + dy + k, C("#8A6444"))
    rect(d, tx - 8, y + 66, 16, 9, P["ink"]); rect(d, tx - 7, y + 67, 14, 7, C("#7C5B3C")); hline(d, tx - 6, tx + 5, y + 67, C("#B58B5C"))
    dot_circle(d, tx + 3, y + 70, 4, P["ink"]); dot_circle(d, tx + 3, y + 70, 3, P["gold_mid"]); dot_circle(d, tx + 3, y + 70, 2, C("#3F4A4C")); px(d, tx + 2, y + 69, P["white"])
    rect(d, tx - 2, y + 64, 5, 2, P["ink"]); px(d, tx, y + 64, P["gold_hi"]); px(d, tx - 8, y + 65, P["ink"]); px(d, tx - 9, y + 65, P["gold_light"])
    # potted plant & old photo stand at far left inside
    rect(d, x + 3, y + 76, 7, 8, P["ink"]); rect(d, x + 4, y + 77, 5, 7, C("#B5614A")); hline(d, x + 4, x + 8, y + 77, C("#E0916F"))
    for (dx, dy) in ((2, 2), (5, 1), (3, 4), (6, 4), (4, 6)):
        px(d, x + 3 + dx, y + 76 + dy, P["leaf"]); px(d, x + 3 + dx, y + 75 + dy, P["leaf_hi"])
    # hanging small sign at left post
    rect(d, x + 6, y + 38, 8, 10, P["ink"]); rect(d, x + 7, y + 39, 6, 8, P["cream"]); hline(d, x + 8, x + 11, y + 41, P["brick"]); hline(d, x + 8, x + 11, y + 43, P["teal"])


# ---------------------------------------------------------------------------
# 6. 五金杂货铺 (x840..965, y260..352) hardware & general store
# ---------------------------------------------------------------------------
def b_hardware(d):
    x, y, w, h = 840, 260, 125, 92
    roof_cols = dict(base=C("#506677"), hi=C("#7F97A4"), lo=C("#3D5060"), dark=C("#26343F"), ridge=C("#D3CDBB"), ridge_hi=C("#F4EFDB"), ink=P["ink"])
    tile_roof(d, x, y, w, 16, roof_cols, inset=9, seed=601)
    wall_y = y + 16
    rect(d, x, wall_y, w, 76, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 74, C("#E8DCC1"), C("#FFF5DA"), C("#CFC19F"), seed=602)
    # exposed brick patch on left & lower
    brick_fill(d, x + 2, y + 54, 26, 26, C("#A9664D"), C("#CC8666"), C("#89523D"), C("#633B2F"), bw=8, bh=3, seed=603)
    brick_fill(d, x + 86, y + 68, 37, 14, C("#A9664D"), C("#CC8666"), C("#89523D"), C("#633B2F"), bw=8, bh=3, seed=604)
    # blue-teal timber beams
    for px_ in (x, x + w - 5):
        rect(d, px_, wall_y, 5, 74, P["ink"]); rect(d, px_ + 1, wall_y + 1, 3, 72, C("#2C5560")); vline(d, px_ + 1, wall_y + 2, y + 86, C("#4A7F8B"))
    rect(d, x, wall_y, w, 4, C("#1F3E47")); hline(d, x + 1, x + w - 2, wall_y + 1, C("#54757C"))
    rect(d, x + 1, y + 63, w - 2, 4, C("#2C5560")); hline(d, x + 2, x + w - 3, y + 63, C("#54838D"))
    # stone base
    stone_fill(d, x + 1, y + 80, w - 2, 11, P["stone"], P["stone_hi"], P["stone_dark"], P["stone_deep"], bw=14, bh=4, seed=605)
    hline(d, x + 1, x + w - 2, y + 80, P["stone_hi"]); hline(d, x + 1, x + w - 2, y + 90, P["stone_deep"])
    # sign: deep blue/teal + gold; crossed tools + gear + bolts
    sign_panel(d, x + 12, y + 21, 100, 20, bg=C("#1D414D"), border=C("#D8AE57"), trim=C("#85652E"), hi=C("#3B6B7B"))
    icon_tools(d, x + 28, y + 31)
    # gear icon
    dot_circle(d, x + 46, y + 31, 4, P["ink"]); dot_circle(d, x + 46, y + 31, 3, P["gold_mid"]); dot_circle(d, x + 46, y + 31, 1, P["ink"])
    for a in range(0, 360, 45):
        px(d, x + 46 + int(round(math.cos(math.radians(a)) * 4)), y + 31 + int(round(math.sin(math.radians(a)) * 4)), P["gold_hi"])
    for k, ww in enumerate((10, 7, 12)):
        rect(d, x + 56, y + 29 + k * 3, ww, 1, P["cream"] if k != 1 else P["gold_light"])
    icon_star(d, x + 91, y + 31, 3, col=P["gold_light"], hi=P["gold_hi"], outline=False)
    for k in range(3):
        px(d, x + 98 + k * 2, y + 28, P["gold_mid"]); px(d, x + 98 + k * 2, y + 32, P["gold_mid"])
    # blue/cream striped awning (x842..962, y=301..316)
    awning(d, x + 2, y + 42, w - 5, 15, C("#3A6B87"), C("#F0E4C6"), C("#5F93AE"), C("#FFF9E8"), C("#284B61"), stripe=8, scallop=3)
    # left open workshop bay x849..897, y=317..346
    bx, by, bw, bh = x + 9, y + 57, 48, 29
    rect(d, bx - 2, by - 2, bw + 4, bh + 4, P["ink"])
    rect(d, bx, by, bw, bh, C("#5B432F"))
    for yy in range(by + 2, by + bh - 1):
        t = (yy - by) / bh
        hline(d, bx + 2, bx + bw - 3, yy, C("#F7DFA7") if t < 0.3 else (C("#DFB576") if t < 0.65 else C("#9C7250")))
    # shelves
    for sy in (by + 8, by + 16, by + 23):
        rect(d, bx + 2, sy, bw - 4, 2, P["ink"]); hline(d, bx + 3, bx + bw - 4, sy, C("#C4905C"))
    # hanging tools: saw, wrench, hammer, coil, buckets
    # saw (left, hanging)
    rect(d, bx + 4, by + 4, 7, 3, P["ink"]); rect(d, bx + 5, by + 5, 6, 1, P["slate_light"]); px(d, bx + 4, by + 5, P["wood_light"]); px(d, bx + 11, by + 6, P["slate_mid"])
    for k in range(3):
        px(d, bx + 8 + k, by + 6, P["ink"])
    # hammer hanging middle
    vline(d, bx + 17, by + 4, by + 10, P["ink"]); vline(d, bx + 16, by + 4, by + 9, P["wood_light"]); rect(d, bx + 14, by + 3, 6, 3, P["ink"]); rect(d, bx + 15, by + 4, 4, 1, P["slate_light"])
    # wrench
    vline(d, bx + 24, by + 4, by + 12, P["ink"]); vline(d, bx + 23, by + 4, by + 12, P["slate_light"]); rect(d, bx + 22, by + 2, 4, 3, P["ink"]); px(d, bx + 22, by + 3, P["slate_light"]); rect(d, bx + 21, by + 11, 4, 3, P["ink"]); px(d, bx + 22, by + 12, P["slate_mid"])
    # coil of rope
    dot_circle(d, bx + 36, by + 5, 4, P["ink"]); dot_circle(d, bx + 36, by + 5, 3, C("#D6B47A")); dot_circle(d, bx + 36, by + 5, 2, P["ink"]); dot_circle(d, bx + 36, by + 5, 1, C("#9A7A4E"))
    # lower shelf items: paint cans colorful, bottles, boxes
    for k, col in enumerate((P["teal"], P["brick"], P["gold"], P["denim"], P["leaf_mid"])):
        rect(d, bx + 4 + k * 6, by + 11, 4, 5, P["ink"]); rect(d, bx + 5 + k * 6, by + 12, 2, 3, col); px(d, bx + 5 + k * 6, by + 12, P["white"])
    for k, col in enumerate((P["gold_mid"], P["stone_light"], P["orange"], P["sage"])):
        rect(d, bx + 34 + (k % 2) * 6, by + 18 + (k // 2) * 4, 5, 4, P["ink"]); rect(d, bx + 35 + (k % 2) * 6, by + 19 + (k // 2) * 4, 3, 2, col)
    for k in range(3):
        rect(d, bx + 4 + k * 7, by + 19, 6, 5, P["ink"]); rect(d, bx + 5 + k * 7, by + 20, 4, 4, C("#C69A67")); hline(d, bx + 5 + k * 7, bx + 8 + k * 7, by + 21, P["wood_hi"]); px(d, bx + 7 + k * 7, by + 23, P["wood_mid"])
    # paint buckets hanging under shelf
    for k, col in enumerate((P["teal_light"], P["brick_hi"])):
        rect(d, bx + 22 + k * 7, by + 24, 5, 4, P["ink"]); rect(d, bx + 23 + k * 7, by + 25, 3, 2, col); px(d, bx + 24 + k * 7, by + 25, P["white"])
    # shop window right x936..960, y=320..342 with paint cans & brushes
    wx, wy, ww, wh = x + 90, y + 59, 24, 22
    window(d, wx, wy, ww, wh, frame=C("#2C5560"), frame_hi=C("#5B8B95"), glass_top=C("#FFEFC3"), glass_bot=C("#E6BE82"), panes=(1, 1), lit=True, seed=606)
    for k, col in enumerate((P["brick"], P["teal"], P["gold"], P["cream"])):
        rect(d, wx + 3 + k * 4, wy + 11 + (k % 2) * 2, 3, 6, P["ink"]); rect(d, wx + 4 + k * 4, wy + 12 + (k % 2) * 2, 2, 4, col); px(d, wx + 4 + k * 4, wy + 12 + (k % 2) * 2, P["white"])
    # door x=903..927, y=320..346
    door(d, x + 63, y + 60, 24, 27, leaf=C("#2C5560"), leaf_hi=C("#5B8B95"), frame=C("#1F3E47"), frame_hi=C("#4A7F8B"), glass_top=C("#FFEFC3"), glass_bot=C("#E6BE82"), curtain="half", steps=[(0, 3), (3, 6)], seed=607, sign_charm=True)
    # bucket & crate at right front inside, broom left
    rect(d, x + 100, y + 78, 9, 10, P["ink"]); rect(d, x + 101, y + 79, 7, 9, C("#77909B")); hline(d, x + 101, x + 107, y + 79, P["slate_light"]); vline(d, x + 104, y + 80, y + 84, P["ink_soft"]); hline(d, x + 102, x + 106, y + 85, P["ink_soft"]); rect(d, x + 101, y + 87, 7, 1, P["stone_deep"])
    # broom leaning by left post
    for k in range(16):
        px(d, x + 5 + k // 5, y + 74 + k, P["ink"] if k % 3 else C("#B98652"))
    rect(d, x + 4, y + 82, 6, 3, P["ink"]); rect(d, x + 5, y + 82, 4, 2, C("#E2BD7C")); px(d, x + 5, y + 84, C("#A88150")); px(d, x + 8, y + 84, C("#A88150"))
    crate(d, x + 9, y + 82, 10, col=C("#C2945F")); rect(d, x + 8, y + 80, 12, 1, P["ink"])


# ---------------------------------------------------------------------------
# 7. 居民楼A (x292..412, y442..532) two-storey+ residential block, balconies, laundry
# ---------------------------------------------------------------------------
def _laundry_line(d, x0, x1, y, items, seed=0):
    """Tiny clothes line with shirts/towels; items = list of colours."""
    R = random.Random(seed)
    vline(d, x0, y, y + 3, P["ink"]); vline(d, x1, y, y + 3, P["ink"])
    hline(d, x0, x1, y, P["ink"]); hline(d, x0 + 1, x1 - 1, y, P["stone_light"])
    xx = x0 + 3
    for i, col in enumerate(items):
        ww = 5 if i % 3 else 6
        if xx + ww > x1 - 2:
            break
        hh = 7 if i % 2 == 0 else 9
        rect(d, xx, y + 1, ww, hh, P["ink"])
        rect(d, xx + 1, y + 2, ww - 2, hh - 1, col)
        hline(d, xx + 1, xx + ww - 2, y + 2, P["white"] if col != P["white"] else P["cream"])
        if i % 2 == 1:  # trousers: split legs
            rect(d, xx + ww // 2, y + 2 + hh - 3, 1, 4, P["ink"])
        else:
            px(d, xx + 1, y + 3, P["cream"]); px(d, xx + ww - 2, y + 3, P["cream"])
        for (cx_, cy_, cc) in ((0, 0, P["ink_soft"]),):
            px(d, xx, y + 1, cc)
        xx += ww + 2


def b_resident_a(d):
    x, y, w, h = 292, 442, 120, 90
    roof_cols = dict(base=C("#7C5B4C"), hi=C("#A98067"), lo=C("#61473B"), dark=C("#3E2C25"), ridge=C("#CDB38B"), ridge_hi=C("#F0DAB4"), ink=P["ink"])
    tile_roof(d, x, y, w, 13, roof_cols, inset=8, seed=701)
    # chimney inside rect (top right) replaced with small vent on ridge
    # facade
    wall_y = y + 13
    rect(d, x, wall_y, w, 79, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 76, C("#E5CBA0"), C("#FBEAC6"), C("#C9B086"), seed=702)
    # aged brick patches at lower corners
    brick_fill(d, x + 2, y + 58, 12, 22, C("#B27358"), C("#D69674"), C("#945A43"), C("#6B3F31"), bw=7, bh=3, seed=703)
    brick_fill(d, x + 102, y + 64, 16, 16, C("#B27358"), C("#D69674"), C("#945A43"), C("#6B3F31"), bw=7, bh=3, seed=704)
    # floor bands / timber
    for fy in (y + 36, y + 60):
        rect(d, x + 1, fy, w - 2, 3, C("#6B5140")); hline(d, x + 2, x + w - 3, fy, C("#A88460")); hline(d, x + 2, x + w - 3, fy + 2, P["wood_shadow"])
    # roof shadow
    rect(d, x + 1, wall_y, w - 2, 3, C("#4C382D")); hline(d, x + 2, x + w - 3, wall_y + 2, C("#7B5A45"))
    # corner posts & downpipe
    for px_ in (x, x + w - 4):
        rect(d, px_, wall_y, 4, 79, P["ink"]); rect(d, px_ + 1, wall_y + 1, 2, 77, C("#8A6F55")); vline(d, px_ + 1, wall_y + 2, y + 86, C("#B59772"))
    rect(d, x + 110, wall_y + 2, 3, 76, P["ink"]); rect(d, x + 111, wall_y + 3, 1, 73, C("#5F6E66")); px(d, x + 111, wall_y + 12, P["slate_light"]); px(d, x + 111, y + 68, P["slate_dark"])
    # base
    stone_fill(d, x + 1, y + 82, w - 2, 9, P["stone"], P["stone_hi"], P["stone_dark"], P["stone_deep"], bw=12, bh=4, seed=705)
    hline(d, x + 1, x + w - 2, y + 82, P["stone_hi"]); hline(d, x + 1, x + w - 2, y + 90, P["stone_deep"])
    # ---------------- top floor y=456..478: 4 windows + AC
    for i, wx in enumerate((x + 9, x + 35, x + 61, x + 86)):
        window(d, wx, y + 17, 15, 15, frame=C("#6B5140"), frame_hi=C("#B08D68"), glass_top=C("#FFEFC2"), glass_bot=C("#E7C088"), panes=(2, 1), curtain=("lace" if i in (0, 2) else None), lit=(i in (0, 2)), sill=True, seed=706 + i)
        if i == 1:
            # flower pot on sill
            rect(d, wx + 2, y + 34, 5, 4, C("#B5614A")); px(d, wx + 3, y + 33, P["leaf"]); px(d, wx + 4, y + 33, P["leaf_dark"]); px(d, wx + 5, y + 32, P["pink_hi"])
    # AC unit top right
    rect(d, x + 103, y + 35, 12, 8, P["ink"]); rect(d, x + 104, y + 36, 10, 6, P["sage"]); hline(d, x + 104, x + 113, y + 36, P["cream"])
    for k in range(3): hline(d, x + 106, x + 112, y + 38 + k, P["sage_dark"]); px(d, x + 104, y + 40, P["stone_dark"])
    # ---------------- middle floor y=479..502: balcony left + windows/AC right
    bx0, bx1 = x + 5, x + 48
    # balcony recess
    rect(d, bx0, y + 36, bx1 - bx0, 22, P["ink"]); rect(d, bx0 + 1, y + 37, bx1 - bx0 - 2, 20, C("#5F4A3B"))
    # balcony back window/door
    window(d, bx0 + 8, y + 39, 13, 14, frame=C("#6B5140"), frame_hi=C("#B08D68"), glass_top=C("#FFF0C5"), glass_bot=C("#E6C087"), panes=(2, 1), curtain="lace", lit=True, sill=False, seed=711)
    rect(d, bx0 + 26, y + 39, 11, 17, P["ink"]); rect(d, bx0 + 27, y + 40, 9, 16, C("#7E5B43")); hline(d, bx0 + 28, bx0 + 34, y + 42, C("#B58D62")); rect(d, bx0 + 28, y + 45, 7, 8, C("#5A4233")); px(d, bx0 + 34, y + 48, P["gold_hi"])
    # potted plants on balcony floor
    for k in range(3):
        px(d, bx0 + 4 + k * 3, y + 54, P["leaf"]); px(d, bx0 + 4 + k * 3, y + 53, P["leaf_hi"]); px(d, bx0 + 6 + k * 3, y + 54, P["leaf_mid"]); px(d, bx0 + 5 + k * 3, y + 55, P["brick"])
    # balcony railing (iron)
    rect(d, bx0, y + 49, bx1 - bx0, 8, P["ink"])
    for ry in range(y + 50, y + 55):
        for rx in range(bx0 + 2, bx1 - 2, 4):
            vline(d, rx, ry, ry + 1, P["slate_mid"] if rx % 8 else P["ink_soft"])
    hline(d, bx0 + 1, bx1 - 2, y + 50, P["ink"]); hline(d, bx0 + 2, bx1 - 3, y + 50, P["slate_light"]); hline(d, bx0 + 1, bx1 - 2, y + 56, P["ink_soft"])
    for rx in range(bx0 + 1, bx1 - 1, 5):
        vline(d, rx, y + 50, y + 56, P["ink_soft"] if rx % 2 else P["slate_dark"])
    # laundry line across balcony above railing (y ~ y+35..43) - hangs over railing front
    _laundry_line(d, bx0 + 3, bx1 - 3, y + 39, [C("#E9E2CF"), P["rose"], C("#7FB1C4"), P["gold_light"], C("#EAD9B8")], seed=712)
    # clothes items extend down to ~49; drawn before rail? ok overlay rail slightly; draw after rail for visibility
    # middle floor right windows x=58..? abs x+58..; two windows + AC
    for i, wx in enumerate((x + 54, x + 74)):
        window(d, wx, y + 40, 14, 15, frame=C("#6B5140"), frame_hi=C("#B08D68"), glass_top=C("#FFEFC2"), glass_bot=C("#E7C088"), panes=(2, 1), curtain=("side" if i == 0 else None), lit=(i == 0), sill=True, seed=715 + i)
        if i == 0:
            rect(d, wx + 1, y + 56, 6, 4, C("#B5614A")); px(d, wx + 2, y + 55, P["leaf_hi"]); px(d, wx + 4, y + 55, P["leaf"]); px(d, wx + 3, y + 54, P["pink_hi"]); px(d, wx + 5, y + 54, P["pink_hi"])
    # AC on middle floor right
    rect(d, x + 92, y + 44, 12, 9, P["ink"]); rect(d, x + 93, y + 45, 10, 7, P["sage"]); hline(d, x + 93, x + 102, y + 45, P["cream"])
    for k in range(3): hline(d, x + 95, x + 101, y + 47 + k, P["sage_dark"]); px(d, x + 94, y + 50, P["stone_dark"]); vline(d, x + 96, y + 53, y + 56, P["stone_dark"])
    # small hanging birdcage / wind chime at x+100? skip; add window box on small right window
    # ---------------- ground floor: entrance left-centre, windows, notice board
    # door: x=305..325 (rel 13..33), y=504..526; green double wooden door w/ transom
    door(d, x + 13, y + 62, 22, 24, leaf=C("#4F7D63"), leaf_hi=C("#7EAD8D"), frame=C("#3C4E3E"), frame_hi=C("#87A07A"), glass_top=C("#FFEFC2"), glass_bot=C("#E5BC82"), curtain="half", double=True, transom=True, steps=[(0, 3), (3, 5)], seed=720)
    # house number plate & mailboxes right of door
    rect(d, x + 37, y + 66, 7, 5, P["ink"]); rect(d, x + 38, y + 67, 5, 3, C("#E8D9B8")); px(d, x + 40, y + 68, P["brick"]); px(d, x + 41, y + 68, P["teal"])
    for k in range(3):
        rect(d, x + 38, y + 72 + k * 4, 9, 4, P["ink"]); rect(d, x + 39, y + 73 + k * 4, 7, 2, P["slate_mid"] if k != 1 else P["gold_mid"]); px(d, x + 42, y + 74 + k * 4, P["ink"])
    # ground windows x=342..358 and 366..382, y=509..523
    for i, wx in enumerate((x + 50, x + 74)):
        window(d, wx, y + 67, 16, 14, frame=C("#6B5140"), frame_hi=C("#B08D68"), glass_top=C("#FFEFC2"), glass_bot=C("#E7C088"), panes=(2, 1), curtain=("lace" if i == 0 else "side"), lit=(i == 0), flowerbox=True, seed=722 + i)
    # utility meter box & notice paper
    rect(d, x + 60, y + 60, 8, 6, P["ink"]); rect(d, x + 61, y + 61, 6, 4, P["slate_mid"]); px(d, x + 63, y + 62, P["white"]); px(d, x + 64, y + 63, P["ink"])
    rect(d, x + 94, y + 68, 8, 11, P["ink"]); rect(d, x + 95, y + 69, 6, 9, P["cream"]); hline(d, x + 96, x + 99, y + 71, P["wood_mid"]); hline(d, x + 96, x + 100, y + 73, P["wood_mid"]); px(d, x + 98, y + 69, P["brick"]); hline(d, x + 96, x + 99, y + 75, P["brick"])
    # small potted tree right bottom inside
    rect(d, x + 105, y + 75, 9, 7, P["ink"]); rect(d, x + 106, y + 76, 7, 6, C("#A96045")); hline(d, x + 106, x + 112, y + 77, P["brick_hi"])
    for (dx, dy, col) in ((4, 71, P["leaf"]), (3, 70, P["leaf_hi"]), (6, 70, P["leaf"]), (5, 68, P["leaf_light"]), (7, 72, P["leaf_dark"]), (3, 73, P["leaf_mid"]), (5, 73, P["leaf"])):
        px(d, x + dx, y + dy, col)
    # drainpipe + cable along top
    for k in range(x + 6, x + w - 8, 6):
        px(d, k, wall_y + 1, P["ink_soft"]); px(d, k + 1, wall_y + 2, P["ink_soft"])


# ---------------------------------------------------------------------------
# 8. 裁缝铺 (x840..952, y442..532) tailor shop, fabric window, mannequin
# ---------------------------------------------------------------------------
def b_tailor(d):
    x, y, w, h = 840, 442, 112, 90
    roof_cols = dict(base=C("#8A5B47"), hi=C("#B98465"), lo=C("#6B4535"), dark=C("#452C25"), ridge=C("#D8B68D"), ridge_hi=C("#F6DDB8"), ink=P["ink"])
    tile_roof(d, x, y, w, 15, roof_cols, inset=8, seed=801)
    wall_y = y + 15
    rect(d, x, wall_y, w, 75, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 72, C("#F0D9C1"), C("#FFF1DF"), C("#D7B99D"), seed=802)
    # timber rose-brown beams
    for px_ in (x, x + w - 5):
        rect(d, px_, wall_y, 5, 72, P["ink"]); rect(d, px_ + 1, wall_y + 1, 3, 70, C("#7A4B3E")); vline(d, px_ + 1, wall_y + 2, y + 84, C("#B07A62"))
    rect(d, x, wall_y, w, 4, C("#4D2F28")); hline(d, x + 1, x + w - 2, wall_y + 1, C("#94624E"))
    rect(d, x + 1, y + 68, w - 2, 4, C("#7A4B3E")); hline(d, x + 2, x + w - 3, y + 68, C("#C08D70"))
    # lower brick base
    brick_fill(d, x + 1, y + 80, w - 2, 11, C("#9B6250"), C("#C08B71"), C("#7E4C3D"), C("#573226"), bw=9, bh=4, seed=803)
    hline(d, x + 1, x + w - 2, y + 80, C("#E4B79A")); hline(d, x + 1, x + w - 2, y + 90, P["ink"])
    # sign: cream bg, rose border, scissors + spool + buttons
    sign_panel(d, x + 11, y + 21, 90, 19, bg=C("#FBF0DA"), border=C("#8A414A"), trim=C("#D0A05E"), hi=C("#FFFCF0"))
    icon_spool(d, x + 25, y + 30)
    icon_scissors(d, x + 43, y + 30, col=P["gold_light"], hi=P["gold_hi"], ink=P["wood_shadow"])
    # buttons
    for k, col in enumerate((P["rose"], P["teal"], P["gold_light"])):
        dot_circle(d, x + 56 + k * 5, y + 31, 2, P["ink"]); dot_circle(d, x + 56 + k * 5, y + 31, 1, col); px(d, x + 56 + k * 5, y + 31, P["ink"])
    # tiny stitched wave line
    for k in range(13):
        rect(d, x + 72 + k, y + 31 + (k % 2), 1, 1, C("#C25850") if k % 3 else P["wood_mid"])
    for k, ww in enumerate((7, 5, 9)):
        rect(d, x + 72, y + 27 + k * 4, ww, 1, C("#9B6A4A") if k != 1 else P["rose"])
    # rose/cream striped awning
    awning(d, x + 2, y + 42, w - 4, 15, C("#C05A52"), C("#F6E7CC"), C("#E28275"), C("#FFF9E9"), C("#8A3A35"), stripe=7, scallop=3)
    # left display window (x848..890, y=498..522): mannequin dress + fabric rolls
    wx, wy, ww, wh = x + 8, y + 56, 42, 25
    window(d, wx, wy, ww, wh, frame=C("#7A4B3E"), frame_hi=C("#BE8C6B"), glass_top=C("#FFF1C9"), glass_bot=C("#EBC58D"), panes=(1, 1), lit=True, sill=True, seed=804)
    icon_dress(d, wx + 12, wy + 10)
    # fabric rolls in window (right side)
    for k, col in enumerate((P["teal"], P["gold_light"], P["rose"], P["lilac"])):
        rx = wx + 24 + k * 4
        rect(d, rx, wy + 9, 3, 14, P["ink"]); rect(d, rx + 1, wy + 10, 2, 12, col); px(d, rx + 1, wy + 10, P["white"]); px(d, rx + 2, wy + 12, P["cream"])
        px(d, rx + 1, wy + 8, P["ink"]); px(d, rx + 2, wy + 7, col)
    # little shelf above fabrics
    rect(d, wx + 23, wy + 7, 17, 2, P["ink"]); hline(d, wx + 24, wx + 38, wy + 7, P["wood_mid"])
    # glass door x896..920, y=485..527
    door(d, x + 56, y + 46, 24, 41, leaf=C("#9A5E48"), leaf_hi=C("#CD8E6E"), frame=C("#5A352B"), frame_hi=C("#A06C52"), glass_top=C("#FFF1C9"), glass_bot=C("#E7BD84"), curtain="half", transom=True, steps=[(0, 3), (3, 6)], seed=805, sign_charm=True)
    # small right window x926..946, y=500..520: folded fabrics & spool
    wx2, wy2, ww2, wh2 = x + 86, y + 58, 20, 20
    window(d, wx2, wy2, ww2, wh2, frame=C("#7A4B3E"), frame_hi=C("#BE8C6B"), glass_top=C("#FFF1C9"), glass_bot=C("#EBC58D"), panes=(1, 1), lit=True, sill=True, seed=806)
    for k, col in enumerate((P["rose"], P["teal_light"], P["gold_light"], P["lilac"])):
        rect(d, wx2 + 3, wy2 + 15 - k * 3, 13, 3, P["ink"]); rect(d, wx2 + 4, wy2 + 16 - k * 3, 11, 1, col); px(d, wx2 + 5, wy2 + 16 - k * 3, P["white"])
    rect(d, wx2 + 12, wy2 + 4, 4, 5, P["ink"]); rect(d, wx2 + 13, wy2 + 5, 2, 3, P["brick_hi"])
    # hanging spool & measuring tape by door (inside rect)
    for k in range(8):
        px(d, x + 46, y + 50 + k, P["gold_light"] if k % 2 else P["cream"]); px(d, x + 47, y + 50 + k, P["gold_mid"])
    rect(d, x + 44, y + 48, 5, 3, P["ink"]); px(d, x + 46, y + 49, P["gold_hi"])
    # fabric bolt leaning at left front corner
    rect(d, x + 2, y + 70, 5, 18, P["ink"]); rect(d, x + 3, y + 71, 3, 16, P["teal"]); vline(d, x + 3, y + 72, y + 85, P["teal_light"]); px(d, x + 4, y + 70, P["ink"]); px(d, x + 4, y + 70, P["gold_light"]); hline(d, x + 3, x + 5, y + 73, P["gold_light"])
    # potted flower right of door bottom
    rect(d, x + 98, y + 76, 8, 8, P["ink"]); rect(d, x + 99, y + 77, 6, 7, C("#B5614A")); hline(d, x + 99, x + 104, y + 77, C("#E0916F"))
    for (dx, dy, col) in ((2, 3, P["leaf"]), (4, 2, P["leaf_hi"]), (1, 1, P["leaf_light"]), (3, 4, P["leaf_dark"]), (5, 4, P["leaf"])):
        px(d, x + 97 + dx, y + 75 + dy, col)
    px(d, x + 100, y + 74, P["rose"]); px(d, x + 101, y + 74, P["pink_hi"]); px(d, x + 103, y + 73, P["gold_light"]); px(d, x + 104, y + 73, P["white"])
    # hanging clothes hanger silhouette on wall left of window? small hook & sign
    rect(d, x + 4, y + 47, 8, 8, P["ink"]); rect(d, x + 5, y + 48, 6, 6, C("#EAD2B8")); px(d, x + 8, y + 50, P["rose"]); px(d, x + 7, y + 52, P["rose"]); px(d, x + 9, y + 52, P["rose"]); px(d, x + 8, y + 51, P["wood_mid"])


# ---------------------------------------------------------------------------
# 9. 居民楼B (x715..820, y614..700) small two-storey house with yard gate
# ---------------------------------------------------------------------------
def b_resident_b(d):
    x, y, w, h = 715, 614, 105, 86
    roof_cols = dict(base=C("#4E5F6C"), hi=C("#7C8F9B"), lo=C("#3C4B57"), dark=C("#26333C"), ridge=C("#CED2C8"), ridge_hi=C("#F1F3EA"), ink=P["ink"])
    tile_roof(d, x, y, w, 14, roof_cols, inset=8, seed=901)
    # chimney within roof top
    rect(d, x + 76, y, 8, 7, P["ink"]); rect(d, x + 77, y + 1, 6, 6, C("#9A5D4A")); hline(d, x + 77, x + 82, y + 1, P["brick_hi"]); hline(d, x + 77, x + 82, y + 4, C("#7C4538")); rect(d, x + 75, y, 10, 2, P["ink"]); hline(d, x + 76, x + 83, y, P["stone_hi"])
    wall_y = y + 14
    rect(d, x, wall_y, w, 73, P["ink"])
    plaster_fill(d, x + 1, wall_y, w - 2, 70, C("#E4D6B0"), C("#FAEDCD"), C("#C8BA94"), seed=902)
    # aged brick lower right/left
    brick_fill(d, x + 2, y + 56, 20, 14, C("#B07259"), C("#D39574"), C("#925A43"), C("#693E31"), bw=7, bh=3, seed=903)
    brick_fill(d, x + 80, y + 50, 23, 20, C("#B07259"), C("#D39574"), C("#925A43"), C("#693E31"), bw=7, bh=3, seed=904)
    # timber beams & floor band
    for px_ in (x, x + w - 5):
        rect(d, px_, wall_y, 5, 73, P["ink"]); rect(d, px_ + 1, wall_y + 1, 3, 71, C("#5E4E3D")); vline(d, px_ + 1, wall_y + 2, y + 83, C("#947B5B"))
    rect(d, x, wall_y, w, 3, C("#2F342D")); hline(d, x + 1, x + w - 2, wall_y + 1, C("#616957"))
    rect(d, x + 1, y + 36, w - 2, 3, C("#5E4E3D")); hline(d, x + 2, x + w - 3, y + 36, C("#9C8362"))
    # stone base
    stone_fill(d, x + 1, y + 79, w - 2, 8, P["stone"], P["stone_hi"], P["stone_dark"], P["stone_deep"], bw=12, bh=4, seed=905)
    hline(d, x + 1, x + w - 2, y + 79, P["stone_hi"]); hline(d, x + 1, x + w - 2, y + 86, P["stone_deep"])
    # ---------------- upper floor y=628..652
    # balcony x=720..762, y=638..654 w/ railing + laundry
    bx0, bx1 = x + 6, x + 46
    rect(d, bx0, y + 23, bx1 - bx0, 20, P["ink"]); rect(d, bx0 + 1, y + 24, bx1 - bx0 - 2, 18, C("#5B4A3B"))
    window(d, bx0 + 6, y + 26, 13, 14, frame=C("#5E4E3D"), frame_hi=C("#A38A65"), glass_top=C("#FFF1C6"), glass_bot=C("#E6C087"), panes=(2, 1), curtain="lace", lit=True, sill=False, seed=906)
    rect(d, bx0 + 25, y + 26, 11, 16, P["ink"]); rect(d, bx0 + 26, y + 27, 9, 15, C("#7C5A43")); hline(d, bx0 + 27, bx0 + 33, y + 29, C("#B58D62")); rect(d, bx0 + 27, y + 32, 7, 7, C("#533D31")); px(d, bx0 + 33, y + 35, P["gold_hi"])
    for k in range(2):
        rect(d, bx0 + 3 + k * 5, y + 42, 4, 4, C("#A96045")); px(d, bx0 + 4 + k * 5, y + 41, P["leaf"]); px(d, bx0 + 5 + k * 5, y + 41, P["leaf_hi"]); px(d, bx0 + 4 + k * 5, y + 40, P["pink_hi"])
    # railing
    rect(d, bx0, y + 46, bx1 - bx0, 8, P["ink"])
    hline(d, bx0 + 1, bx1 - 2, y + 46, P["ink"]); hline(d, bx0 + 2, bx1 - 3, y + 46, P["slate_light"])
    for rx in range(bx0 + 2, bx1 - 2, 4):
        vline(d, rx, y + 47, y + 53, P["slate_mid"] if rx % 8 else P["ink_soft"])
    hline(d, bx0 + 1, bx1 - 2, y + 53, P["ink_soft"])
    _laundry_line(d, bx0 + 3, bx1 - 3, y + 37, [C("#F2E8D0"), C("#8FB8C8"), P["rose"], C("#EAD6AF")], seed=907)
    # right upper windows
    window(d, x + 54, y + 25, 14, 15, frame=C("#5E4E3D"), frame_hi=C("#A38A65"), glass_top=C("#FFF1C6"), glass_bot=C("#E6C087"), panes=(2, 1), curtain="side", lit=True, sill=True, seed=908)
    window(d, x + 76, y + 25, 13, 15, frame=C("#5E4E3D"), frame_hi=C("#A38A65"), glass_top=C("#FFEFC2"), glass_bot=C("#E7C088"), panes=(2, 1), lit=False, sill=True, flowerbox=True, seed=909)
    # small AC under upper right window? place at x+76,y+43
    rect(d, x + 76, y + 43, 11, 7, P["ink"]); rect(d, x + 77, y + 44, 9, 5, P["sage"]); hline(d, x + 77, x + 85, y + 44, P["cream"])
    for k in range(2): hline(d, x + 79, x + 84, y + 46 + k, P["sage_dark"])
    # ---------------- ground floor: arched courtyard gate left + windows right
    # porch eave over gate (small teal tile roof) inside rect: x=718..754, y=653..660
    tile_roof(d, x + 2, y + 43, 38, 8, dict(base=C("#4E5F6C"), hi=C("#7C8F9B"), lo=C("#3C4B57"), dark=C("#26333C"), ridge=C("#CED2C8"), ridge_hi=C("#F1F3EA"), ink=P["ink"]), inset=4, ornament=False, ridge_h=2)
    # gate frame / arch
    gx, gy, gw, gh = x + 8, y + 52, 24, 29
    rect(d, gx - 2, gy - 2, gw + 4, gh + 2, P["ink"])
    rect(d, gx, gy, gw, gh, C("#3E4B3D"))
    # arch top (round)
    for yy in range(gy + 1, gy + 8):
        inset = max(0, (gy + 6 - yy) // 2)
        rect(d, gx + inset, yy, gw - 2 * inset, 1, P["ink"] if inset >= 3 else C("#4F7D63"))
    rect(d, gx + 2, gy + 7, gw - 4, gh - 8, P["ink"])
    # double green wooden gate with iron studs & rings
    rect(d, gx + 2, gy + 8, gw // 2 - 3, gh - 9, C("#4F7D63")); rect(d, gx + gw // 2 + 1, gy + 8, gw // 2 - 3, gh - 9, C("#4F7D63"))
    for (gxx, gww) in ((gx + 2, gw // 2 - 3), (gx + gw // 2 + 1, gw // 2 - 3)):
        rect(d, gxx + 1, gy + 9, gww - 2, 1, C("#8CB89B")); vline(d, gxx + 1, gy + 10, gy + 10 + gh - 12, C("#7DAA8D"))
        for k in range(3):
            px(d, gxx + 3, gy + 15 + k * 4, P["gold_mid"]); px(d, gxx + 4, gy + 15 + k * 4, P["gold_hi"]); px(d, gxx + gww - 4, gy + 15 + k * 4, P["gold_mid"])
    vline(d, gx + gw // 2 - 1, gy + 8, gy + gh - 2, P["ink"]); vline(d, gx + gw // 2, gy + 8, gy + gh - 2, P["ink"])
    # rings
    px(d, gx + gw // 2 - 3, gy + 19, P["gold"]); px(d, gx + gw // 2 + 3, gy + 19, P["gold"]); px(d, gx + gw // 2 - 2, gy + 20, P["gold_hi"]); px(d, gx + gw // 2 + 2, gy + 20, P["gold_hi"])
    # red paper couplets / 福 square on gate
    rect(d, gx + 4, gy + 10, 5, 7, P["brick"]); rect(d, gx + 5, gy + 11, 3, 5, P["gold_light"]); px(d, gx + 6, gy + 13, P["brick"]); px(d, gx + 5, gy + 14, P["brick"]); px(d, gx + 7, gy + 14, P["brick"])
    # gate steps
    rect(d, gx - 3, y + 80, gw + 6, 3, P["ink"]); rect(d, gx - 2, y + 80, gw + 4, 1, P["stone_hi"]); rect(d, gx - 2, y + 81, gw + 4, 1, P["stone_light"]); hline(d, gx - 2, gx + gw + 1, y + 82, P["stone_dark"])
    # ground windows
    for i, wx in enumerate((x + 39, x + 62)):
        window(d, wx, y + 54, 15, 14, frame=C("#5E4E3D"), frame_hi=C("#A38A65"), glass_top=C("#FFF1C6"), glass_bot=C("#E6C087"), panes=(2, 1), curtain=("lace" if i == 0 else "side"), lit=(i == 1), flowerbox=(i == 0), sill=True, seed=910 + i)
    # green mailbox on right wall
    rect(d, x + 84, y + 56, 8, 10, P["ink"]); rect(d, x + 85, y + 57, 6, 8, C("#3F7A65")); hline(d, x + 85, x + 90, y + 57, C("#76B29B")); rect(d, x + 86, y + 60, 4, 1, P["ink"]); px(d, x + 88, y + 63, P["gold_hi"]); px(d, x + 85, y + 65, P["stone_deep"])
    # small potted plant right bottom inside + hanging lantern by gate
    rect(d, x + 93, y + 73, 8, 7, P["ink"]); rect(d, x + 94, y + 74, 6, 6, C("#A96045")); hline(d, x + 94, x + 99, y + 74, P["brick_hi"])
    for (dx, dy, col) in ((2, 1, P["leaf_hi"]), (4, 0, P["leaf"]), (5, 2, P["leaf_dark"]), (3, 3, P["leaf"]), (1, 3, P["leaf_mid"]), (6, 4, P["leaf_light"])):
        px(d, x + 94 + dx, y + 73 + dy, col)
    px(d, x + 96, y + 69, P["pink_hi"]); px(d, x + 97, y + 69, P["gold_light"]); px(d, x + 98, y + 69, P["rose"])
    lantern(d, x + 33, y + 43, 7, cord=2)


BUILDINGS = [
    ("neighbor_supply_coop", "供销社", (36, 240, 112, 112), b_supply),
    ("neighbor_post_office", "北街邮电所", (288, 64, 124, 104), b_post),
    ("neighbor_barber", "老街理发店", (560, 244, 124, 116), b_barber),
    ("neighbor_breakfast", "早点铺", (36, 442, 108, 90), b_breakfast),
    ("neighbor_photo_studio", "老照相馆", (590, 614, 114, 90), b_photo),
    ("neighbor_hardware", "五金杂货铺", (840, 260, 125, 92), b_hardware),
    ("neighbor_resident_a", "居民楼A", (292, 442, 120, 90), b_resident_a),
    ("neighbor_tailor", "裁缝铺", (840, 442, 112, 90), b_tailor),
    ("neighbor_resident_b", "居民楼B", (715, 614, 105, 86), b_resident_b),
]


def draw_buildings(d):
    for (_, _, _, fn) in BUILDINGS:
        fn(d)
