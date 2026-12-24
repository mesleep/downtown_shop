"""TASK-012 runtime town sprites (21 transparent RGBA, coarse 2px blocks).

Each function draws at logical half-size (output = nearest x2). All alpha is binary
(0/255) and RGB under alpha=0 is zeroed by the builder -> premultiplied-safe,
no semi-transparent fringe, no black/white halo. Original procedural pixel art.
"""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw

from town_common import *  # noqa
from town_ground import brick_fill, plaster_fill, stone_fill, bench as bench_prop, bike as bike_prop
from town_buildings import (awning, tile_roof, flat_roof, icon_bun, icon_camera, icon_comb,
                            icon_envelope, icon_scissors, icon_spool, icon_star, icon_steamer,
                            icon_tools, icon_wheat,
                            lantern, sign_panel)


# ===========================================================================
# A. self-shop storefront parts
# ===========================================================================
def sp_shop_base(d):
    """160x96 logical = 320x192. Blank warm timber/cream facade aligned to TOWN_FACADE_SLOTS (v2 final):
      blank sign board  : rel logical x48..112, y16..32  (screen rel 96..224, 32..64; abs 640,480)
      blank window left : rel logical x8..40,  y44..76   (screen rel 16..80, 88..152; abs 560,536)
      blank window right: rel logical x120..152,y44..76  (screen rel 240..304,88..152; abs 784,536)
      door opening      : rel logical x68..92, y56..96   (screen rel 136..184,112..192; abs 680,560)
      (awning overlay spans rel logical x40..120, y44..76; door lamp at x52..68, y60..76)
    No text / no sign art / no door leaf / no awning / no lamp / no goods / no shadow bg.
    """
    ink = P["ink"]
    rect(d, 0, 0, 160, 96, ink)
    # eave / roof trim (y1..6) + shadow
    rect(d, 1, 1, 158, 6, P["teal_dark"])
    hline(d, 2, 157, 1, P["wood_mid"])
    hline(d, 2, 157, 2, P["wood_hi"])
    for xx in range(3, 157, 6):
        rect(d, xx, 3, 4, 3, P["teal_mid"])
        hline(d, xx + 1, xx + 2, 3, P["teal_light"])
        px(d, xx + 2, 5, P["teal_dark"])
    hline(d, 2, 157, 6, P["teal_ink"])
    hline(d, 2, 157, 7, P["wood_shadow"])
    # main warm wall (aged cream plaster over soft brick hint)
    brick_fill(d, 8, 8, 144, 84, C("#F1E0BF"), C("#FFF3D9"), C("#DDC8A2"), C("#CDB58C"), bw=12, bh=6, seed=810)
    plaster_fill(d, 10, 10, 140, 79, C("#F3E3C4"), C("#FFF6DE"), C("#E2CEAA"), seed=811)
    # lower wainscot band (behind windows/doors; visible below windows & in gaps)
    rect(d, 8, 78, 144, 12, C("#E7D2AC"))
    for xx in range(10, 152, 8):
        vline(d, xx, 79, 89, C("#D3BC94")); px(d, xx + 1, 80, C("#F7E8C8"))
    hline(d, 9, 150, 78, C("#C5A87C")); hline(d, 9, 150, 79, C("#FBF0D4"))
    # corner pilasters (deep teal timber, gold caps)
    for px_ in (2, 153):
        rect(d, px_, 8, 5, 86, ink)
        rect(d, px_ + 1, 9, 3, 84, P["teal_dark"])
        vline(d, px_ + 1, 10, 91, P["teal_mid"])
        vline(d, px_ + 2, 11, 90, P["teal_light"])
        rect(d, px_, 11, 5, 3, P["gold_mid"]); px(d, px_ + 2, 12, P["gold_hi"])
        rect(d, px_, 82, 5, 3, P["gold_dark"]); hline(d, px_ + 1, px_ + 3, 82, P["gold_mid"])
        for yy in range(24, 78, 14):
            px(d, px_ + 3, yy, P["gold_mid"]); px(d, px_ + 3, yy + 1, P["gold_dark"])
    # blank sign board frame (overlay 128x32 at rel logical 48..112 x 16..32)
    rect(d, 45, 13, 70, 22, ink)
    rect(d, 46, 14, 68, 20, P["wood_dark"])
    rect(d, 47, 15, 66, 18, P["wood_mid"])
    rect(d, 48, 16, 64, 16, C("#F6E6C2"))
    for yy in (19, 23, 27, 30):
        hline(d, 49, 110, yy, C("#ECD9B2"))
    # blank board edge, corner brackets & rivets (visible around overlay)
    rect(d, 48, 16, 64, 16, None, C("#B8965F"))
    hline(d, 46, 113, 14, P["gold_mid"]); hline(d, 46, 113, 33, P["gold_dark"])
    for (cx, cy) in ((46, 14), (113, 14), (46, 33), (113, 33)):
        px(d, cx, cy, P["gold_hi"]); px(d, cx, cy + 1, P["gold_dark"])
    # little carved brackets under board & mounting beam for awning (beam y42..44, above awning overlay)
    for bx in (44, 114):
        rect(d, bx, 34, 3, 3, ink); px(d, bx + 1, 35, P["gold_mid"]); px(d, bx + 1, 36, P["gold_dark"])
    rect(d, 38, 42, 84, 3, ink)
    rect(d, 39, 42, 82, 1, P["teal_light"]); hline(d, 39, 120, 43, P["teal_dark"]); hline(d, 39, 120, 44, P["wood_shadow"])
    for hx in (42, 118):
        rect(d, hx, 39, 3, 5, ink); px(d, hx + 1, 40, P["gold_hi"]); px(d, hx + 1, 41, P["gold_mid"])
    # blank window wells (overlays 64x64 at logical 8..40 / 120..152, y44..76)
    for wx in (8, 120):
        rect(d, wx - 1, 43, 34, 34, ink)
        rect(d, wx, 44, 32, 32, P["teal_dark"])
        rect(d, wx + 1, 45, 30, 30, C("#3F5F58"))
        # blank warm glass + sheer curtain hints (fully covered by window overlay)
        for yy in range(30):
            t = yy / 29
            col = C("#FFF2CB") if t < 0.45 else C("#EFCB92") if t < 0.8 else C("#D8AC72")
            hline(d, wx + 2, wx + 29, 45 + yy, col)
        for yy in range(0, 28):
            px(d, wx + 3, 46 + yy, P["cream"]); px(d, wx + 28, 46 + yy, P["cream"])
            if yy < 7:
                px(d, wx + 4 + yy // 2, 46 + yy, C("#F7E9CC")); px(d, wx + 27 - yy // 2, 46 + yy, C("#F7E9CC"))
        for xx in range(wx + 3, wx + 28, 5):
            px(d, xx, 46, P["white"]); px(d, xx + 1, 47, P["cream_shadow"])
        hline(d, wx + 2, wx + 29, 56, C("#C9A26B"))
        # bottom rail of window (just below overlay? overlay covers y44..76; base sill at y77..78)
        rect(d, wx - 2, 77, 36, 2, ink); hline(d, wx - 1, wx + 32, 77, P["teal_light"]); hline(d, wx - 1, wx + 32, 78, P["wood_mid"])
    # decorative wall trims between windows and door (x40..68 & x92..120)
    for (gx0, gx1) in ((40, 64), (96, 120)):
        rect(d, gx0, 46, 2, 28, P["wood_mid"]) if gx0 in (40,) else rect(d, gx1 - 2, 46, 2, 28, P["wood_mid"])
        hline(d, gx0 + 2, gx0 + 7, 52, P["wood_hi"]) if gx0 == 40 else hline(d, gx1 - 8, gx1 - 3, 52, P["wood_hi"])
        hline(d, gx0 + 2, gx0 + 7, 53, P["wood_mid"]) if gx0 == 40 else hline(d, gx1 - 8, gx1 - 3, 53, P["wood_mid"])
    # small brass wall plates / hooks in the gaps (for paired door lamp overlays)
    for hx in (62, 100):
        rect(d, hx, 64, 3, 4, ink); rect(d, hx + 1, 65, 1, 2, P["gold_mid"]); px(d, hx + 1, 65, P["gold_hi"])
    # central doorway frame + dark recessed opening (logical opening x68..92, y56..96; door overlay covers exactly)
    rect(d, 64, 52, 32, 44, ink)
    rect(d, 65, 53, 30, 43, P["teal_dark"])
    hline(d, 66, 93, 53, P["teal_light"]); vline(d, 65, 54, 94, P["teal_mid"]); vline(d, 94, 54, 94, P["teal_ink"])
    # arch / fanlight hint above opening top (behind door overlay top)
    for xx in range(68, 92):
        t = (xx - 80) / 12.0
        top = 56 - int((1 - t * t) * 4)
        for yy in range(top, 56):
            px(d, xx, yy, C("#FFE9B8") if abs(t) < 0.72 else C("#D9AF77"))
    rect(d, 68, 56, 24, 40, C("#2B211E"))
    for yy in range(58, 94):
        t = (yy - 56) / 40
        hline(d, 69, 90, yy, C("#3C2C24") if t > 0.3 else C("#5B3F2D"))
    for (sx, sy, ww) in ((71, 72, 6), (81, 68, 5), (72, 84, 9), (83, 82, 5)):
        rect(d, sx, sy, ww, 2, C("#8A5D3A")); px(d, sx + 1, sy - 2, C("#C9935D")); px(d, sx + 2, sy - 3, C("#D6A36B"))
    # threshold / step shadow under door (door overlay bottom at y96; mat overlay sits below at abs y640..656)
    # stone plinth / base trim (y90..95)
    rect(d, 2, 90, 156, 5, ink)
    stone_fill(d, 3, 90, 154, 4, C("#B7A68A"), C("#D8C8AC"), C("#8F806A"), C("#6F6554"), bw=14, bh=4, seed=812)
    hline(d, 3, 156, 90, C("#F1E4C8")); hline(d, 3, 156, 93, C("#5F5748"))
    # subtle contact shadows under window sills / board (no ground shadow, no props)
    hline(d, 6, 43, 79, C("#B79B74")); hline(d, 118, 155, 79, C("#B79B74"))
    hline(d, 45, 114, 35, C("#BFA477")); hline(d, 45, 114, 36, C("#F4E6C8"))
    # tiny carved stars in wall field corners (outside overlay zones)
    for (sx, sy) in ((10, 38), (149, 38), (10, 84), (149, 84)):
        px(d, sx, sy, P["gold_mid"]); px(d, sx, sy + 1, P["gold_dark"]); px(d, sx - 1, sy, P["gold_hi"])
    # crisp outer edge highlight & bottom ink
    hline(d, 1, 158, 1, P["wood_hi"]); vline(d, 1, 8, 91, P["wood_dark"])
    rect(d, 0, 95, 160, 1, ink)


def sp_shop_door(d):
    """24x40 logical = 48x80 glass wooden door with frame (aligns to door opening x68..92,y56..96 base)."""
    ink = P["ink"]
    rect(d, 0, 0, 24, 40, ink)
    # teal frame
    rect(d, 1, 1, 22, 38, P["teal_dark"])
    hline(d, 2, 21, 1, P["teal_light"]); vline(d, 1, 2, 38, P["teal_mid"])
    # transom glass
    rect(d, 3, 3, 18, 7, ink); rect(d, 4, 4, 16, 5, C("#FFEBB8"))
    hline(d, 4, 19, 4, P["cream"]); hline(d, 5, 18, 7, C("#E8BC7D")); px(d, 6, 5, P["white"]); px(d, 7, 5, P["white"]); px(d, 7, 6, P["white"])
    vline(d, 11, 4, 8, P["teal_dark"]); vline(d, 12, 4, 8, P["teal_dark"])
    # wooden door leaf
    rect(d, 3, 11, 18, 27, P["teal_dark"])
    rect(d, 4, 12, 16, 25, C("#8A5A3B"))
    rect(d, 4, 12, 16, 1, C("#B98556")); vline(d, 4, 12, 36, C("#B98556")); vline(d, 19, 12, 36, C("#5F3A25"))
    # glass pane
    rect(d, 6, 14, 12, 13, ink)
    for yy in range(13):
        t = yy / 12
        hline(d, 7, 16, 15 + yy, C("#FFF0C4") if t < 0.45 else C("#EBC488") if t < 0.85 else C("#D4A66B"))
    # curtains sides
    for yy in range(13):
        px(d, 7, 15 + yy, P["cream"]); px(d, 16, 15 + yy, P["cream"])
    for (dx, dy) in ((2, 2), (3, 3), (2, 4)):
        px(d, 7 + dx, 15 + dy, P["white"]); px(d, 16 - dx, 15 + dy, P["white"])
    # mullion + bottom glass rail
    rect(d, 11, 15, 2, 13, P["teal_dark"]); hline(d, 12, 12, 15, P["teal_light"])
    hline(d, 7, 16, 27, P["cream_shadow"])
    # lower wood panels
    rect(d, 6, 29, 12, 6, ink); rect(d, 7, 30, 10, 4, C("#A9744B")); hline(d, 8, 15, 30, C("#D6A574")); px(d, 11, 32, C("#C59060")); px(d, 15, 32, C("#C59060"))
    # kick plate + brass handle
    rect(d, 4, 35, 16, 2, P["gold_mid"]); hline(d, 5, 18, 35, P["gold_hi"]); hline(d, 5, 18, 36, P["gold_dark"])
    rect(d, 16, 23, 2, 5, ink); px(d, 16, 23, P["gold_hi"]); px(d, 16, 24, P["gold"]); px(d, 16, 26, P["gold_dark"]); px(d, 17, 25, P["gold_mid"])
    # small open sign tag
    rect(d, 7, 20, 4, 4, P["cream"]); px(d, 8, 21, P["rose"]); px(d, 9, 22, P["rose"])
    rect(d, 0, 39, 24, 1, ink)
    # outer glow edge
    hline(d, 1, 22, 0, P["wood_shadow"]) if False else None


def _sign_base(d, bg, border, trim, hi):
    ink = P["ink"]
    rect(d, 0, 0, 64, 16, ink)
    rect(d, 1, 1, 62, 14, border)
    hline(d, 2, 61, 1, P["gold_hi"]) if border in (P["gold"], P["gold_mid"], C("#D8A652"), C("#E0B45B")) else hline(d, 2, 61, 1, hi)
    rect(d, 2, 2, 60, 12, trim) if False else None
    rect(d, 2, 2, 60, 12, bg)
    hline(d, 3, 60, 2, hi)
    hline(d, 3, 60, 13, trim)
    # rivets
    for (rx, ry) in ((2, 2), (61, 2), (2, 13), (61, 13)):
        px(d, rx, ry, P["gold_hi"] if border in (P["gold_mid"], P["gold"], C("#D8A652")) else P["gold_mid"])


def sp_sign_warm(d):
    """64x16 -> 128x32 warm wood + gold/cream '小城杂货'."""
    _sign_base(d, C("#7E4C2E"), C("#D8A652"), P["gold_dark"], C("#9C663E"))
    # tiny shop icon (gold) at x 4..12
    rect(d, 3, 7, 10, 6, P["ink"]); rect(d, 4, 8, 8, 4, P["gold_mid"]); hline(d, 4, 11, 8, P["gold_hi"])
    poly(d, [(3, 7), (8, 3), (13, 7)], P["ink"]); poly(d, [(4, 7), (8, 4), (12, 7)], P["gold_light"]); hline(d, 8, 10, 4, P["white"])
    rect(d, 5, 10, 2, 2, P["brick"]); rect(d, 8, 10, 2, 2, C("#FFF1D0")) ; px(d, 8, 10, P["wood_dark"]); px(d, 9, 10, P["wood_dark"])
    # text
    draw_text(d, "小城杂货", 15, 2, C("#FFF1D0"), gap=1, shadow=C("#3F2A1B"))
    px(d, 60, 3, P["gold_hi"]); px(d, 60, 4, P["gold_mid"]); px(d, 60, 5, P["gold_hi"])


def sp_sign_lightbox(d):
    """64x16 -> 128x32 deep teal lightbox + gold edge + '小城有间店'."""
    _sign_base(d, C("#173F47"), C("#E0B45B"), C("#8A642D"), C("#2A5A62"))
    # inner glow frame
    rect(d, 3, 3, 58, 10, None, C("#255A63")) if False else None
    # top highlight strip
    hline(d, 4, 59, 3, C("#3A7076"))
    draw_text(d, "小城有间店", 2, 2, C("#FFE9AE"), gap=1, shadow=C("#0B252A"))
    # corner glow diamonds
    for (cx, cy) in ((2, 2), (61, 2), (2, 13), (61, 13)):
        px(d, cx, cy, P["gold_hi"])
    hline(d, 3, 60, 12, C("#0E2E34"))


def sp_sign_cloth(d):
    """64x16 -> 128x32 cream cloth banner, red seal + '杂货小店'."""
    ink = P["ink"]
    rect(d, 0, 0, 64, 16, ink)
    rect(d, 1, 1, 62, 14, C("#8A5A36"))
    hline(d, 2, 61, 1, P["wood_hi"])
    rect(d, 2, 2, 60, 12, C("#F5E7CB"))
    hline(d, 3, 60, 2, P["white"]); hline(d, 3, 60, 13, C("#D8C39E"))
    # cloth weave dots
    for xx in range(4, 60, 4):
        for yy in range(3, 13, 3):
            if (xx + yy) % 8 == 0:
                px(d, xx, yy, C("#EADABD"))
    # stitch border
    for xx in range(3, 60, 3):
        px(d, xx, 3, C("#C9A46C")); px(d, xx + 1, 12, C("#C9A46C"))
    # red seal stamp right
    rect(d, 51, 3, 9, 9, C("#B64336")); rect(d, 52, 4, 7, 7, C("#D45A49")); rect(d, 53, 5, 5, 5, C("#F4E0BE"))
    rect(d, 54, 6, 3, 3, C("#B64336")); px(d, 55, 7, C("#F4E0BE"))
    # text teal ink + rose shadow underline
    draw_text(d, "杂货小店", 3, 2, C("#263638"), gap=1, shadow=C("#D8C39E"))
    hline(d, 4, 49, 12, C("#C25850")) if False else None
    # little hanging rod ends / rivets at top corners (cloth tied)
    for rx in (2, 61):
        rect(d, rx, 1, 1, 3, P["gold_mid"]); px(d, rx, 2, P["gold_hi"])


def _awning_sprite(d, c1, c2, hi1, hi2, dark, stripe=10):
    ink = P["ink"]
    # support rod + hooks above canopy
    hline(d, 2, 77, 1, ink); hline(d, 3, 76, 2, P["wood_mid"]); hline(d, 4, 75, 1, P["wood_light"])
    for hx in (6, 72):
        rect(d, hx, 0, 3, 4, ink); rect(d, hx + 1, 1, 1, 3, P["gold_mid"]); px(d, hx + 1, 1, P["gold_hi"])
    awning(d, 1, 3, 78, 29, c1, c2, hi1, hi2, dark, stripe=stripe, scallop=8)
    # front rail shadow at valance roots
    for xx in range(4, 76, stripe):
        px(d, xx, 23, dark); px(d, xx + 1, 23, hi1 if ((xx - 1) // stripe) % 2 == 0 else hi2)


def sp_awning_red(d):
    """80x32 logical = 160x64 brick-red/cream striped scalloped awning."""
    _awning_sprite(d, C("#BE4B3D"), C("#F6E7C8"), C("#E57A65"), C("#FFFAEC"), C("#87372E"))


def sp_awning_cream(d):
    """80x32 logical = 160x64 deep-green/cream striped scalloped awning."""
    _awning_sprite(d, C("#356F5B"), C("#F5E7C6"), C("#67A38C"), C("#FFF9E9"), C("#234F41"))


def sp_lamp_lantern(d):
    """16x16 -> 32x32 warm red/gold hanging lantern (transparent corners)."""
    ink = P["ink"]
    # cord & bracket
    vline(d, 7, 0, 2, ink); px(d, 7, 0, P["gold_mid"]); vline(d, 8, 0, 2, P["gold_dark"])
    rect(d, 5, 2, 6, 2, ink); rect(d, 6, 2, 4, 1, P["gold_mid"]); px(d, 6, 2, P["gold_hi"])
    # body (rows 5..13) with rounded shape & ink outline
    for yy in range(4, 14):
        t = (yy - 8.5) / 4.8
        half = 4.9 * math.sqrt(max(0.1, 1 - t * t))
        xa, xb = int(round(7.5 - half)), int(round(7.5 + half))
        for xx in range(xa, xb + 1):
            c = P["lantern"]
            if xx == xa or xx == xb or yy in (4, 13):
                c = ink
            elif xx <= xa + 1 or yy >= 12:
                c = P["lantern_dark"]
            elif xx <= 6 and yy <= 9:
                c = P["lantern_hi"]
            if xx == xa + 2 and yy <= 8 and xx >= 4:
                c = P["gold_hi"] if yy <= 7 else P["lantern_hi"]
            px(d, xx, yy, c)
    # ribs
    vline(d, 7, 5, 12, P["lantern_dark"]); px(d, 7, 8, P["gold_dark"])
    # top/bottom caps
    rect(d, 5, 3, 6, 2, ink); rect(d, 6, 3, 4, 1, P["gold_mid"]); px(d, 6, 3, P["gold_hi"])
    rect(d, 5, 14, 6, 2, ink); rect(d, 6, 14, 4, 1, P["gold_mid"]); px(d, 7, 14, P["gold_hi"])
    hline(d, 6, 9, 15, ink); px(d, 7, 15, P["gold_mid"]); px(d, 8, 15, P["gold_dark"])


def sp_lamp_sconce(d):
    """16x16 -> 32x32 brass wall lamp with warm hurricane glass & tiny pixel glow."""
    ink = P["ink"]
    # back plate (right/bottom) & curved arm
    rect(d, 10, 9, 4, 6, ink); rect(d, 11, 10, 2, 4, P["gold_mid"]); hline(d, 11, 12, 10, P["gold_hi"]); px(d, 12, 12, P["gold_dark"])
    # arm
    for k in range(4):
        px(d, 9 - k, 9 - k // 2, ink); px(d, 9 - k, 8 - k // 2, P["gold_mid"]); px(d, 9 - k, 9 - k // 2, P["gold_dark"])
    # lamp cap & glass shade (bell shape)
    rect(d, 3, 4, 6, 2, ink); rect(d, 4, 4, 4, 1, P["gold_mid"]); px(d, 5, 4, P["gold_hi"])
    for yy in range(6, 13):
        half = 3 + (yy - 6) // 3
        xa, xb = 5 - half, 6 + half
        for xx in range(xa, xb + 1):
            c = P["gold_light"] if yy < 11 else P["amber"]
            if xx == xa or xx == xb or yy == 12:
                c = ink
            elif xx <= xa + 1:
                c = P["amber"] if yy > 8 else P["amber_dark"]
            elif xx <= 5 and yy <= 10:
                c = P["gold_hi"]
            if xx == 4 and yy in (8, 9):
                c = P["white"]; px(d, 4, 8, P["white"]); px(d, 4, 9, P["cream"])
            px(d, xx, yy, c)
    # bottom finial
    rect(d, 5, 13, 4, 2, ink); rect(d, 6, 13, 2, 1, P["gold_mid"]); px(d, 7, 15, P["gold_dark"])
    # tiny glow sparks
    for (gx, gy, c) in ((1, 8, P["gold_light"]), (13, 6, P["gold_light"]), (2, 12, P["gold_mid"]), (12, 3, P["gold_hi"]), (9, 2, P["gold_mid"])):
        px(d, gx, gy, c)


def _window_frame(d, frame, frame_hi, ink=P["ink"]):
    rect(d, 0, 0, 32, 32, ink)
    rect(d, 1, 1, 30, 30, frame)
    hline(d, 2, 29, 1, frame_hi); vline(d, 1, 2, 29, frame_hi)
    vline(d, 30, 2, 29, P["wood_shadow"]); hline(d, 2, 29, 30, P["wood_shadow"])
    # glass well
    rect(d, 3, 3, 26, 26, P["ink"])
    for yy in range(26):
        t = yy / 25
        col = C("#FFF1C8") if t < 0.4 else C("#F0CC93") if t < 0.78 else C("#D8AA70")
        hline(d, 4, 27, 4 + yy, col)
    # inner frame shadow / highlight
    hline(d, 4, 27, 4, C("#FFF9E4")); hline(d, 4, 27, 28, C("#A8794A")); vline(d, 4, 5, 28, C("#FFF4D8")); vline(d, 27, 5, 28, C("#B98D5A"))
    return (4, 4, 24, 24)


def sp_window_goods(d):
    """32x32 -> 64x64 full window display: jars, tins, bottles on wooden shelves."""
    fx, fy, fw, fh = _window_frame(d, P["teal_dark"], P["teal_light"])
    # top valance (red/cream scallops)
    for xx in range(fx, fx + fw):
        col = C("#B6473A") if ((xx - fx) // 4) % 2 == 0 else C("#F6E7C8")
        rect(d, xx, fy, 1, 3, col)
        if (xx - fx) % 4 in (1, 2):
            px(d, xx, fy + 3, col)
    # tiny hanging price tags / star lights
    for k in range(3):
        px(d, fx + 4 + k * 8, fy + 2, P["gold_hi"])
    # shelves
    for sy in (fy + 11, fy + 19):
        rect(d, fx, sy, fw, 2, P["ink"]); hline(d, fx + 1, fx + fw - 2, sy, P["wood_light"]); hline(d, fx + 1, fx + fw - 2, sy + 1, P["wood_mid"])
    # ---- top shelf items (jars & tins) y = fy+4..11
    items = [
        (fx + 1, fy + 3, 4, 8, C("#7FB7B0"), C("#D7EEE8"), C("#B6473A"), "jar"),
        (fx + 6, fy + 4, 4, 7, C("#E9B85D"), C("#FBE2A6"), C("#7C4C2C"), "tin"),
        (fx + 11, fy + 3, 4, 8, C("#D98C7A"), C("#FBD3C3"), C("#F6E7C8"), "jar"),
        (fx + 16, fy + 4, 4, 7, C("#6F9F86"), C("#B9D8BC"), C("#F2D38E"), "tin"),
        (fx + 21, fy + 3, 3, 8, C("#EADFC6"), C("#FFF7E0"), C("#B6473A"), "bottle"),
    ]
    for (ix, iy, iw, ih, col, hi, cap, kind) in items:
        rect(d, ix - 1, iy - 1, iw + 2, ih + 2, P["ink"])
        rect(d, ix, iy, iw, ih, col); hline(d, ix + 1, ix + iw - 2, iy, hi); vline(d, ix, iy + 1, iy + ih - 2, hi)
        rect(d, ix, iy - 1, iw, 2, cap); px(d, ix, iy - 1, P["white"] if kind != "tin" else P["gold_hi"])
        # label band
        rect(d, ix + 1, iy + 3, iw - 2, 3, P["cream"] if kind != "tin" else P["wood_mid"])
        px(d, ix + 1 + (iw - 2) // 2, iy + 4, P["brick"] if kind != "tin" else P["gold_light"])
    # ---- middle shelf items (boxes, bottles, cans) y = fy+12..19
    mids = [
        (fx + 1, fy + 13, 5, 6, C("#D9A65C"), C("#F6D69C"), C("#8A5A36")),
        (fx + 7, fy + 12, 4, 7, C("#7FAFC2"), C("#C6E1EB"), C("#3E6F88")),
        (fx + 12, fy + 13, 5, 6, C("#C77F67"), C("#F0BBA7"), C("#F6E7C8")),
        (fx + 18, fy + 12, 4, 7, C("#A8B36B"), C("#DDE5A7"), C("#61743C")),
        (fx + 23, fy + 13, 1, 6, C("#F3E7CB") if False else C("#E9B85D"), C("#FBE2A6"), P["ink"]),
    ]
    for (ix, iy, iw, ih, col, hi, lab) in mids:
        if iw <= 1:
            # bottle
            rect(d, ix - 1, iy - 2, 4, ih + 3, P["ink"]); rect(d, ix, iy - 2, 2, ih + 1, C("#D9A65C")); rect(d, ix, iy + 1, 2, 2, P["cream"]); px(d, ix, iy - 1, P["orange"]); px(d, ix, iy - 2, P["ink"])
            continue
        rect(d, ix - 1, iy - 1, iw + 2, ih + 2, P["ink"])
        rect(d, ix, iy, iw, ih, col); hline(d, ix + 1, ix + iw - 2, iy, hi)
        rect(d, ix + 1, iy + 2, iw - 2, 2, lab); px(d, ix + iw // 2, iy + 2, P["ink"] if lab == P["cream"] else P["cream"])
    # ---- bottom shelf items (bottles, jars) y = fy+20..27
    for k, (col, hi, cap) in enumerate(((C("#D9A65C"), C("#FBE2A6"), P["brick"]), (C("#7FB7B0"), C("#D7EEE8"), P["gold_mid"]), (C("#B56B4D"), C("#E3A58A"), P["cream"]), (C("#6F9F86"), C("#B9D8BC"), P["gold_mid"]), (C("#D98C7A"), C("#FBD3C3"), P["brick"]))):
        bx = fx + 2 + k * 4 if k < 4 else fx + 20
        if k == 4:
            bx = fx + 22
        bh = 6 if k % 2 == 0 else 5
        iy = fy + 25 - bh
        rect(d, bx - 1, iy - 1, 4, bh + 2, P["ink"]); rect(d, bx, iy, 2, bh, col); px(d, bx, iy + 1, hi); rect(d, bx, iy - 2, 2, 2, cap); px(d, bx, iy - 2, P["white"] if k % 2 else P["gold_hi"]); hline(d, bx, bx + 1, iy + 3, P["cream"])
    # foreground price tags (small cream cards with red mark) hanging from shelf edge
    for (tx, ty) in ((fx + 2, fy + 18), (fx + 14, fy + 18), (fx + 21, fy + 12)):
        rect(d, tx, ty, 3, 3, P["ink"]); rect(d, tx + 1, ty, 1, 2, P["cream"]); px(d, tx + 1, ty, P["brick"])
    # glass reflection strokes top-left & right
    for k in range(4):
        px(d, fx + 5 + k, fy + 5 + k, P["white"]); px(d, fx + 6 + k, fy + 5 + k, P["cream"])
    for k in range(3):
        px(d, fx + 20 + k, fy + 22 - k, P["white"])
    # bottom sill
    rect(d, 2, 29, 28, 2, P["wood_mid"]); hline(d, 3, 28, 29, P["wood_hi"])
    # frame corner pins
    for (px_, py_) in ((2, 2), (29, 2), (2, 29), (29, 29)):
        px(d, px_, py_, P["gold_hi"])


def _flower(d, x, y, col, hi=None, center=None, r=2):
    for (dx, dy) in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        px(d, x + dx, y + dy, col)
    if r >= 2:
        for (dx, dy) in ((-2, 0), (2, 0), (0, -2), (0, 2), (-2, -2), (2, -2), (-2, 2), (2, 2)):
            px(d, x + dx, y + dy, hi or col)
    px(d, x, y, center or P["gold"])


def sp_window_flowers(d):
    """32x32 -> 64x64 flower shop window: bouquets, potted plants, small plants on sill."""
    fx, fy, fw, fh = _window_frame(d, C("#5B4131"), C("#B48C63"))
    # backdrop: soft mint/cream interior with sheer curtain + hanging plant
    for yy in range(fh):
        col = C("#F3EFD7") if yy < 10 else C("#E4E7CF") if yy < 17 else C("#CCD8BA")
        hline(d, fx, fx + fw - 1, fy + yy, col)
    # sheer curtain on left and right
    for yy in range(0, 23):
        ww = max(1, 4 - yy // 7)
        rect(d, fx, fy + yy, ww, 1, C("#FFF9E6")); rect(d, fx + fw - ww, fy + yy, ww, 1, C("#FFF9E6"))
        if yy % 3 == 0:
            px(d, fx + ww, fy + yy, C("#D8D2B8")); px(d, fx + fw - ww - 1, fy + yy, C("#D8D2B8"))
    # hanging plant top-left
    vline(d, fx + 6, fy, fy + 2, P["ink"]); rect(d, fx + 4, fy + 2, 5, 3, P["ink"]); rect(d, fx + 5, fy + 3, 3, 2, P["wood_mid"])
    for (dx, dy, c) in ((-2, 4, P["leaf"]), (1, 4, P["leaf_mid"]), (-3, 6, P["leaf_dark"]), (2, 7, P["leaf_light"]), (-1, 8, P["leaf"]), (3, 9, P["leaf_mid"])):
        px(d, fx + 6 + dx, fy + dy, c)
    # shelf/table at y=fy+17..18
    rect(d, fx, fy + 17, fw, 3, P["ink"]); hline(d, fx + 1, fx + fw - 2, fy + 17, P["wood_light"]); hline(d, fx + 1, fx + fw - 2, fy + 18, P["wood_mid"])
    # ---- bouquets: 3 vases of flowers on top shelf/table
    # vase 1 left: blue ceramic with pink/white bouquet
    vx, vy = fx + 4, fy + 11
    rect(d, vx - 1, vy, 7, 8, P["ink"]); rect(d, vx, vy + 1, 5, 6, C("#5F9FB0")); rect(d, vx + 1, vy + 1, 3, 5, C("#8FC6D1")); hline(d, vx, vx + 4, vy + 1, C("#D6EEF0")); px(d, vx + 1, vy, P["ink"]); px(d, vx + 5, vy, P["ink"])
    for (dx, dy, c, h) in ((-2, -2, P["pink_hi"], P["white"]), (1, -4, P["rose"], P["pink_hi"]), (3, -2, P["white"], P["cream"]), (5, -1, P["pink_hi"], P["white"]), (1, -1, P["pink"], P["pink_hi"])):
        _flower(d, vx + 2 + dx, vy + dy, c, h)
    for (dx, dy) in ((-3, 3), (2, 2), (6, 4), (-1, 5), (7, 1)):
        px(d, vx + dx, vy + dy, P["leaf"]); px(d, vx + dx + 1, vy + dy, P["leaf_mid"])
    # center tall vase: white/cream vase with yellow sunflowers + greenery
    cx = fx + 14
    rect(d, cx - 2, fy + 12, 6, 8, P["ink"]); rect(d, cx - 1, fy + 13, 4, 6, C("#EDE2C8")); rect(d, cx, fy + 13, 2, 5, C("#FFF8E4")); hline(d, cx - 1, cx + 2, fy + 14, P["gold_light"]); px(d, cx - 1, fy + 12, P["ink"])
    for (dx, dy, c, h) in ((-3, -3, P["gold_light"], P["gold"]), (0, -5, P["gold"], P["orange_dark"]), (3, -3, P["gold_hi"], P["amber"]), (4, 0, P["orange_hi"], P["gold_mid"]), (-1, 0, P["cream"], P["gold"])):
        _flower(d, cx + 1 + dx, fy + 10 + dy, c, h)
    for (dx, dy) in ((-4, -1), (2, -2), (5, 2), (-2, 2), (1, 2), (7, -2)):
        px(d, cx + 1 + dx, fy + 12 + dy, P["leaf"] if dx % 2 else P["leaf_mid"]); px(d, cx + 1 + dx, fy + 11 + dy, P["leaf_light"])
    # right small pot: red/white flowers in terracotta pot
    rx = fx + 22
    rect(d, rx - 1, fy + 15, 6, 5, P["ink"]); rect(d, rx, fy + 15, 4, 4, C("#B9694C")); hline(d, rx, rx + 3, fy + 15, C("#E09A77")); rect(d, rx, fy + 14, 5, 1, P["ink"]); px(d, rx + 1, fy + 14, C("#E09A77"))
    for (dx, dy, c, h) in ((-1, -2, P["brick_hi"], P["pink_hi"]), (2, -3, P["rose"], P["pink_hi"]), (4, -2, P["brick_hi"], P["cream"]), (1, -1, P["white"], P["gold_light"])):
        _flower(d, rx + 1 + dx, fy + 13 + dy, c, h, r=1)
    for (dx, dy) in ((-2, 0), (1, -1), (3, 1), (-1, 2), (6, 0)):
        px(d, rx + 1 + dx, fy + 15 + dy, P["leaf"]); px(d, rx + 1 + dx, fy + 14 + dy, P["leaf_hi"])
    # ---- lower level (below table): potted plants / watering can / seedling trays
    # big monstera in pot left lower
    px0, py0 = fx + 3, fy + 19
    for (dx, dy, c) in ((2, 2, P["leaf_dark"]), (1, 1, P["leaf"]), (4, 1, P["leaf_mid"]), (5, 2, P["leaf_dark"]), (3, 3, P["leaf_light"]), (6, 4, P["leaf"]), (0, 3, P["leaf_mid"]), (4, 5, P["leaf_mid"]), (2, 5, P["leaf"]), (1, 4, P["leaf_dark"]), (6, 1, P["leaf_light"])):
        px(d, px0 + dx, py0 + dy, c); px(d, px0 + dx + 1, py0 + dy, P["leaf_dark"] if c != P["leaf_dark"] else P["leaf_deep"])
    # pot
    rect(d, px0 + 1, py0 + 6, 6, 4, P["ink"]); rect(d, px0 + 2, py0 + 6, 4, 3, C("#B9694C")); hline(d, px0 + 2, px0 + 5, py0 + 6, C("#E09A77")); px(d, px0 + 3, py0 + 8, C("#8F4F36"))
    # center: small succulent tray / watering can
    cx2 = fx + 12
    rect(d, cx2 - 1, fy + 21, 9, 5, P["ink"]); rect(d, cx2, fy + 22, 7, 3, C("#5F9FB0")); hline(d, cx2 + 1, cx2 + 5, fy + 22, C("#A9D8DF")); rect(d, cx2 + 7, fy + 22, 2, 2, P["ink"]); px(d, cx2 + 8, fy + 22, C("#5F9FB0")); px(d, cx2 + 2, fy + 20, P["ink"]); px(d, cx2 + 4, fy + 20, P["ink"]); px(d, cx2 + 3, fy + 21, P["ink"]); px(d, cx2 + 3, fy + 20, P["gold_mid"])
    # right: small cactus pot & seed packets
    rx2 = fx + 20
    rect(d, rx2 - 1, fy + 21, 6, 5, P["ink"]); rect(d, rx2, fy + 21, 4, 4, C("#D4A66B")); hline(d, rx2, rx2 + 3, fy + 21, C("#F0CC93")); 
    for (dx, dy) in ((1, 0), (2, 0), (1, 1), (2, 1), (3, 1), (2, 2), (1, 2)):
        px(d, rx2 + dx, fy + 19 + dy, P["leaf_mid"] if dx != 2 else P["leaf"]); 
    px(d, rx2 + 3, fy + 19, P["pink_hi"]); px(d, rx2 + 2, fy + 18, P["pink_hi"]); px(d, rx2 + 2, fy + 18, P["rose"])
    # bottom sill / pots overlapping frame base
    rect(d, 3, 26, 26, 3, P["ink"])
    for k in range(3):
        rect(d, 5 + k * 8, 26, 6, 3, P["ink"]); rect(d, 6 + k * 8, 27, 4, 2, C("#B9694C")); hline(d, 6 + k * 8, 9 + k * 8, 27, C("#E09A77")); px(d, 8 + k * 8, 27, P["leaf"])
    # glass highlights
    for k in range(3):
        px(d, fx + 2 + k, fy + 5 + k, P["white"]); px(d, fx + 3 + k, fy + 5 + k, P["white"])
    px(d, fx + 20, fy + 20, P["white"]); px(d, fx + 21, fy + 21, P["cream"])
    # frame pins
    for (px_, py_) in ((2, 2), (29, 2), (2, 29), (29, 29)):
        px(d, px_, py_, P["gold_hi"])


def sp_door_mat(d):
    """24x8 -> 48x16 deep-teal + gold geometric welcome mat (no text needed)."""
    ink = P["ink"]
    rect(d, 1, 0, 22, 8, ink)
    rect(d, 1, 1, 22, 6, P["teal_dark"])
    hline(d, 2, 21, 1, P["teal_light"]); hline(d, 2, 21, 6, P["teal_ink"])
    # gold border
    hline(d, 2, 21, 2, P["gold_mid"]); hline(d, 2, 21, 5, P["gold_dark"])
    # diamonds
    for k in range(3):
        cx = 5 + k * 6
        for (dx, dy, c) in ((0, 0, P["gold_hi"]), (-1, 0, P["gold"]), (1, 0, P["gold"]), (0, -1, P["gold_light"]), (0, 1, P["gold_mid"])):
            px(d, cx + dx, 4 - 1 + dy + 1 - 1, c)
    # tiny teal center accents & fringe on both ends
    for k in range(2):
        px(d, 2 + k * 18, 3, P["teal"]); px(d, 22 - k * 18, 3, P["teal"])
    for yy in (2, 3, 4, 5):
        px(d, 0, yy, P["gold_mid"]); px(d, 23, yy, P["gold_mid"]); px(d, 0, yy + 0, P["gold_hi"]) if False else None
    # faint dotted weave
    for xx in range(3, 21, 3):
        px(d, xx, 4, P["teal_mid"])


# ===========================================================================
# B. wholesale storefront
# ===========================================================================
def sp_wholesale(d):
    """192x112 logical = 384x224. Brick/cement warehouse store, roll-up shutter door at rel x64..96 bottom."""
    ink = P["ink"]
    rect(d, 0, 0, 192, 112, ink)
    # ---- industrial roof / parapet (y1..14)
    rect(d, 1, 1, 190, 13, C("#3E505C"))
    # corrugated metal strips
    for xx in range(2, 191, 4):
        rect(d, xx, 2, 2, 8, C("#516673")); hline(d, xx, xx + 1, 2, C("#7C9099")); px(d, xx + 1, 4, C("#33434E"))
    hline(d, 1, 190, 1, ink); hline(d, 2, 189, 2, C("#8A9CA3"))
    # roof vent boxes
    for vx in (30, 144):
        rect(d, vx, 2, 14, 5, ink); rect(d, vx + 1, 3, 12, 3, C("#6D7C82")); hline(d, vx + 2, vx + 11, 3, C("#B0BCBB")); px(d, vx + 3, 4, ink); px(d, vx + 6, 4, ink); px(d, vx + 9, 4, ink)
    # eave band & shadow
    rect(d, 1, 13, 190, 4, ink); rect(d, 2, 14, 188, 2, C("#26343C")); hline(d, 2, 189, 13, C("#6C7C82"))
    # ---- brick wall (y16..99)
    brick_fill(d, 2, 16, 188, 84, C("#A65E48"), C("#C97E60"), C("#8A4A38"), C("#65382D"), bw=8, bh=3, seed=820)
    # cement patches & soot/stains
    plaster_fill(d, 24, 68, 30, 18, C("#9D9788"), C("#BDB6A4"), C("#807B6E"), seed=821)
    plaster_fill(d, 128, 78, 44, 16, C("#A8A293"), C("#C7C0AE"), C("#888375"), seed=822)
    for (sx, sy, sw, sh) in ((18, 46, 3, 30), (84, 34, 2, 26), (120, 28, 3, 20), (168, 42, 2, 28)):
        rect(d, sx, sy, sw, sh, C("#7C4435")); vline(d, sx, sy, sy + sh - 1, C("#5E3329"))
    # damp moss at base
    R = random.Random(823)
    for _ in range(38):
        mx, my = R.randint(6, 186), R.randint(90, 99)
        px(d, mx, my, P["moss"] if R.random() < 0.55 else P["leaf_deep"])
    # steel corner columns & horizontal girder
    for px_ in (2, 182):
        rect(d, px_, 16, 8, 84, ink); rect(d, px_ + 1, 17, 6, 82, C("#5C6D73")); vline(d, px_ + 1, 18, 98, C("#86979A")); vline(d, px_ + 6, 18, 98, C("#3B4B52"))
        for ry in (26, 46, 66, 86):
            px(d, px_ + 3, ry, P["ink"]); px(d, px_ + 3, ry + 1, P["slate_hi"]); px(d, px_ + 4, ry, P["slate_dark"])
    # upper steel lintel beam
    rect(d, 8, 44, 176, 4, ink); rect(d, 9, 45, 174, 2, C("#5A6B70")); hline(d, 10, 181, 45, C("#93A3A4"))
    for rx in range(20, 180, 24):
        px(d, rx, 45, P["ink"]); px(d, rx + 1, 45, P["slate_hi"])
    # patch on beam / rivets
    # ---- big sign board (x=20..172, y=19..42) deep green + gold/cream '小城批发部'
    sign_panel(d, 20, 18, 152, 24, bg=C("#1D4540"), border=C("#D6A64E"), trim=C("#7E5C29"), hi=C("#366A61"), rivets=True)
    # crate icon left (x=29..43, y=24..36)
    cx, cy = 36, 30
    rect(d, cx - 7, cy - 5, 14, 11, ink); rect(d, cx - 6, cy - 4, 12, 9, C("#C99A5C")); hline(d, cx - 5, cx + 4, cy - 4, C("#F2D29A")); hline(d, cx - 5, cx + 4, cy + 4, C("#8A5F35"))
    vline(d, cx - 4, cy - 3, cy + 3, P["wood_dark"]); vline(d, cx + 3, cy - 3, cy + 3, P["wood_dark"])
    hline(d, cx - 4, cx + 3, cy, P["wood_dark"]); px(d, cx - 2, cy - 2, P["gold_hi"]); px(d, cx + 1, cy + 1, P["gold"]); rect(d, cx - 1, cy + 2, 3, 2, C("#F2E4C4")); px(d, cx, cy + 2, P["brick"])
    # small star sparks
    icon_star(d, cx + 12, cy - 10, 5, col=P["gold"], hi=P["gold_hi"], outline=False)
    # text 小城批发部 (5 glyphs 11px = 59 wide) at x=58..116, y=23
    draw_text(d, "小城批发部", 58, 23, C("#FFF1CF"), gap=1, shadow=C("#0C2D2A"))
    # right side: abstract wholesale stripes & freight arrows in gold
    for k in range(3):
        y0 = 26 + k * 4
        hline(d, 126, 148 - k * 4, y0, P["gold_light"] if k != 1 else P["cream"])
        px(d, 124 + k * 2, y0, P["gold"])
    rect(d, 152, 25, 10, 10, ink); rect(d, 153, 26, 8, 8, P["gold_mid"]); rect(d, 154, 27, 6, 6, C("#1D4540")); rect(d, 156, 29, 2, 2, P["gold_hi"]); px(d, 155, 28, P["gold_light"]); px(d, 158, 30, P["gold_light"])
    # ---- roll-up shutter door: rel x=64..96, y=70..112 (bottom flush)
    dx0, dx1, dy0, dy1 = 64, 96, 70, 112
    # door frame / lintel & tracks
    rect(d, dx0 - 4, dy0 - 6, (dx1 - dx0) + 8, 6, ink)
    rect(d, dx0 - 3, dy0 - 5, (dx1 - dx0) + 6, 4, C("#4B5F63")); hline(d, dx0 - 2, dx1 + 1, dy0 - 5, C("#93A3A4")); hline(d, dx0 - 2, dx1 + 1, dy0 - 2, P["ink"])
    # roller drum hint
    for k in range(3):
        px(d, dx0 + 2 + k * 10, dy0 - 3, P["slate_light"]); px(d, dx0 + 3 + k * 10, dy0 - 3, P["ink"])
    # side tracks with hazard/steel
    for tx in (dx0 - 4, dx1):
        rect(d, tx, dy0, 4, dy1 - dy0, ink); rect(d, tx + 1, dy0, 2, dy1 - dy0 - 1, C("#5A6D72")); vline(d, tx + 1, dy0, dy1 - 2, C("#8FA1A4"))
        for ry in range(dy0 + 4, dy1 - 3, 8):
            px(d, tx + 2, ry, P["ink"]); px(d, tx + 2, ry + 1, P["slate_hi"])
    # shutter slats (steel teal-grey, rust hints, warm light under bottom)
    for yy in range(dy0, dy1):
        row = (yy - dy0) // 3
        ph = (yy - dy0) % 3
        base = C("#5C7478") if row % 2 == 0 else C("#50686C")
        for xx in range(dx0, dx1):
            c = base
            if ph == 0:
                c = C("#9BB0AD") if xx % 7 not in (0, 1) else C("#819795")
            elif ph == 2:
                c = C("#31474C") if row % 2 == 0 else C("#384F54")
            if row in (5, 9, 12) and R.random() < 0.10:
                c = C("#9A6548")
            if row == 13 and ph == 0:
                c = C("#2A3B3F")
            px(d, xx, yy, c)
    # centre seam & pull handle / lock
    vline(d, dx0 + 15, dy0, dy1 - 1, P["ink"]); vline(d, dx0 + 16, dy0, dy1 - 1, C("#3C5358")) if False else None
    rect(d, dx0 + 11, dy0 + 26, 10, 4, ink); rect(d, dx0 + 12, dy0 + 26, 8, 2, P["gold_mid"]); hline(d, dx0 + 13, dx0 + 18, dy0 + 27, P["gold_hi"])
    rect(d, dx0 + 14, dy0 + 24, 4, 4, ink); rect(d, dx0 + 15, dy0 + 24, 2, 3, P["gold"]); px(d, dx0 + 15, dy0 + 24, P["gold_hi"])
    # bottom rubber seal + warm light leak slit
    rect(d, dx0, dy1 - 5, dx1 - dx0, 3, ink); hline(d, dx0 + 2, dx1 - 3, dy1 - 5, P["gold_light"]); hline(d, dx0 + 2, dx1 - 3, dy1 - 4, C("#F2B65C")); hline(d, dx0 + 4, dx1 - 5, dy1 - 4, P["cream"])
    rect(d, dx0, dy1 - 2, dx1 - dx0, 2, ink); hline(d, dx0 + 1, dx1 - 2, dy1 - 2, C("#6E604C"))
    # hazard chevrons on threshold (y108..111)
    for xx in range(dx0, dx1):
        col = P["gold"] if ((xx - dx0) // 4) % 2 == 0 else P["ink_soft"]
        rect(d, xx, 109, 1, 2, col)
    # ---- warehouse lamp above shutter: steel gooseneck with warm bulb (x=76..84, y=55..68)
    lx, ly = 80, 58
    rect(d, lx - 5, ly - 3, 10, 4, ink); rect(d, lx - 4, ly - 2, 8, 2, C("#4F6468")); hline(d, lx - 3, lx + 2, ly - 2, C("#9AACAC"))
    rect(d, lx - 6, ly + 1, 12, 2, ink); rect(d, lx - 5, ly + 1, 10, 1, P["gold_mid"])
    for yy in range(ly + 2, ly + 9):
        half = 2 + (yy - ly - 2) // 2
        for xx in range(lx - half, lx + half + 1):
            c = P["gold_light"]
            if xx in (lx - half, lx + half) or yy == ly + 8:
                c = ink
            elif yy < ly + 5 and xx <= lx:
                c = P["gold_hi"]
            elif yy >= ly + 6:
                c = P["gold_hi"] if xx == lx else P["amber"]
            px(d, xx, yy, c)
    # warm glow dither on wall under lamp
    for (gx, gy, c) in ((lx - 9, ly + 8, P["gold_mid"]), (lx + 9, ly + 8, P["gold_mid"]), (lx - 7, ly + 12, P["gold_mid"]), (lx + 8, ly + 12, P["gold_mid"]), (lx - 10, ly + 5, P["gold_dark"]), (lx + 10, ly + 5, P["gold_dark"]), (lx - 3, ly + 11, P["gold_light"]), (lx + 4, ly + 11, P["gold_light"])):
        if 0 <= gx < 192 and 0 <= gy < 112:
            px(d, gx, gy, c)
    # ---- left of shutter: price board + small barred window + crates/barrel
    # price board x=10..40,y=50..68
    rect(d, 10, 50, 30, 20, ink); rect(d, 11, 51, 28, 18, C("#5B4634")); rect(d, 12, 52, 26, 16, C("#D9C8A6"))
    hline(d, 12, 37, 52, P["cream"]); hline(d, 13, 36, 53, P["cream_shadow"])
    # pinned price sheets with colored marks (no readable text needed)
    for k, (px_, py_, pw_, ph_, tag) in enumerate(((14, 54, 9, 6, P["brick"]), (25, 54, 10, 6, P["teal_mid"]), (14, 61, 10, 5, P["gold_mid"]), (26, 61, 9, 5, P["rose"]))):
        rect(d, px_, py_, pw_, ph_, P["ink"]); rect(d, px_ + 1, py_ + 1, pw_ - 2, ph_ - 2, P["cream"] if k % 2 == 0 else P["parchment"])
        hline(d, px_ + 2, px_ + pw_ - 3, py_ + 2, P["wood_mid"]); hline(d, px_ + 2, px_ + pw_ - 4, py_ + 4, P["stone_mid"])
        rect(d, px_ + 2, py_ + 1, 2, 1, tag); px(d, px_ + 1, py_ + 1, P["brick"])
    # small window x=42..58,y=52..68 with warm light & iron bars
    rect(d, 41, 51, 19, 19, ink); rect(d, 42, 52, 17, 17, C("#5A6D72")); hline(d, 43, 57, 52, C("#93A3A4"))
    for yy in range(54, 67):
        t = (yy - 54) / 12
        hline(d, 44, 57, yy, C("#FFEFC0") if t < 0.4 else C("#EBC080") if t < 0.8 else C("#C8965D"))
    for k in range(2):
        rect(d, 44 + k * 7, 53, 2, 15, ink); hline(d, 45 + k * 7, 45 + k * 7, 53, C("#4F6468"))
    rect(d, 43, 59, 15, 2, ink); hline(d, 44, 57, 60, C("#4F6468")) if False else None
    rect(d, 42, 68, 17, 2, C("#9A9586")); hline(d, 43, 57, 68, P["cream"]); px(d, 46, 55, P["white"]); px(d, 47, 55, P["white"])
    # crates/barrels left-bottom (x=8..60,y=76..104)
    for (bx, by, bw, bh, col, hi) in ((10, 84, 12, 11, C("#C7945B"), C("#EBC888")), (24, 86, 11, 9, C("#B98550"), C("#DDB276")), (38, 88, 10, 8, C("#C89A62"), C("#EDCE93"))):
        rect(d, bx - 1, by - 1, bw + 2, bh + 2, ink); rect(d, bx, by, bw, bh, col); hline(d, bx + 1, bx + bw - 2, by, hi); rect(d, bx, by + 2, 2, bh - 3, C("#8A5A36")); rect(d, bx + bw - 3, by + 2, 2, bh - 3, C("#8A5A36")); hline(d, bx + 2, bx + bw - 4, by + bh // 2, C("#7E4F32")); px(d, bx + 3, by + 3, P["gold_hi"]); px(d, bx + bw - 4, by + bh - 3, P["wood_dark"])
    # top crate + rolled tarp
    rect(d, 23, 77, 11, 8, ink); rect(d, 24, 78, 9, 6, C("#D3A46B")); hline(d, 25, 31, 78, C("#F3D9A2")); vline(d, 28, 79, 83, C("#8A5A36")); vline(d, 30, 79, 83, C("#8A5A36")); rect(d, 23, 77, 11, 1, ink)
    # blue oil drum
    rect(d, 9, 71, 13, 15, ink); rect(d, 10, 72, 11, 13, C("#4E7880")); rect(d, 11, 73, 3, 11, C("#7FA7AA")); vline(d, 20, 73, 84, C("#34565D")); hline(d, 10, 20, 75, ink); hline(d, 10, 20, 81, ink); hline(d, 11, 19, 76, P["slate_hi"])
    # sack leaning right of crates
    ell(d, 28, 94, 49, 103, ink); ell(d, 29, 95, 48, 102, C("#D7BF8E")); hline(d, 32, 44, 97, C("#F2E1B8")); px(d, 31, 98, C("#B69662")); px(d, 45, 100, C("#B69662")); rect(d, 37, 94, 3, 2, ink); px(d, 38, 94, P["brick"])
    # small pot / broom near left column
    for k in range(10):
        px(d, 60 + k // 4, 88 + k, P["ink"] if k % 3 else C("#8A5A36"))
    rect(d, 58, 96, 5, 2, ink); rect(d, 59, 96, 3, 1, P["gold_mid"]);
    # ---- right of shutter: price board (bigger), barred window, crates, barrels
    # notice / wholesale price board x=104..140, y=48..68
    rect(d, 104, 48, 40, 21, ink); rect(d, 105, 49, 38, 19, C("#564130")); rect(d, 106, 50, 36, 17, C("#E9DABA"))
    hline(d, 106, 141, 50, P["cream"]); hline(d, 107, 140, 51, P["cream_shadow"])
    # header band red
    rect(d, 107, 51, 34, 4, C("#A64E3A")); hline(d, 108, 139, 51, C("#D5795C"))
    for xx in range(109, 140, 4): px(d, xx, 53, P["gold_light"])
    for k in range(3):
        y0 = 57 + k * 3
        hline(d, 108, 122, y0, P["wood_mid"]); hline(d, 125, 138, y0, P["wood_mid"]); px(d, 139, y0, P["brick"])
        for xx in range(111, 122, 4): px(d, xx, y0, P["brick"] if k == 0 else P["stone_dark"])
    for (tx, ty, c) in ((110, 66, P["teal_mid"]), (118, 66, P["gold_mid"]), (128, 66, P["brick"]), (135, 66, P["leaf_mid"])):
        rect(d, tx, ty, 4, 2, c)
    px(d, 107, 49, P["brick"]); px(d, 142, 49, P["brick"])
    # barred window x=146..176, y=48..66: 2 panes, warm light
    rect(d, 144, 46, 34, 23, ink); rect(d, 145, 47, 32, 21, C("#4F6468")); hline(d, 146, 175, 47, C("#93A3A4")); hline(d, 146, 175, 48, P["gold_mid"])
    for yy in range(50, 66):
        t = (yy - 50) / 15
        hline(d, 148, 173, yy, C("#FFF0C2") if t < 0.4 else C("#EBC182") if t < 0.8 else C("#C9975E"))
    # mullion + bars
    rect(d, 160, 49, 2, 18, ink); hline(d, 161, 161, 49, C("#5A6D72"))
    for k in range(3):
        rect(d, 151 + k * 7, 49, 2, 18, C("#384B50")); px(d, 151 + k * 7, 49, C("#9BB0AD"))
    # reflection
    for (dx, dy) in ((150, 52), (151, 53), (152, 54), (169, 60), (168, 61)):
        px(d, dx, dy, P["white"])
    # sill & small crate on sill
    rect(d, 144, 68, 34, 3, ink); hline(d, 145, 176, 68, C("#A8A293")); hline(d, 145, 176, 69, C("#6E6B5F"))
    rect(d, 166, 62, 8, 6, ink); rect(d, 167, 63, 6, 4, C("#C99A5C")); hline(d, 168, 172, 63, C("#F0CB93")); px(d, 169, 65, P["brick"]); px(d, 171, 64, P["gold_hi"])
    # goods stack right: crates & cartons (x=112..176,y=74..104)
    stacks = [
        (112, 86, 16, 14, C("#C08D58"), C("#EAC68C"), "crate"),
        (130, 86, 16, 14, C("#B58250"), C("#E0B67C"), "crate"),
        (148, 86, 18, 14, C("#C99A5C"), C("#F2D29A"), "crate"),
        (116, 76, 14, 11, C("#D4A66E"), C("#F5D9A5"), "box"),
        (132, 76, 14, 11, C("#C7955E"), C("#EAC68C"), "box"),
        (164, 76, 12, 12, C("#BE8A54"), C("#E8C086"), "crate"),
    ]
    for (bx, by, bw, bh, col, hi, kind) in stacks:
        rect(d, bx - 1, by - 1, bw + 2, bh + 2, ink)
        rect(d, bx, by, bw, bh, col)
        hline(d, bx + 1, bx + bw - 2, by, hi)
        vline(d, bx, by + 1, by + bh - 2, hi)
        vline(d, bx + bw - 1, by + 1, by + bh - 2, C("#7A4E32"))
        if kind == "crate":
            hline(d, bx + 1, bx + bw - 2, by + bh // 2, P["wood_dark"])
            vline(d, bx + 2, by + 2, by + bh - 3, C("#8A5A36")); vline(d, bx + bw - 4, by + 2, by + bh - 3, C("#8A5A36"))
            hline(d, bx + 4, bx + bw - 5, by + 3, C("#8A5A36"))
            # label paper/tape
            rect(d, bx + bw // 2 - 3, by + bh // 2 - 3, 6, 5, C("#F2E4C4")); px(d, bx + bw // 2 - 2, by + bh // 2 - 2, P["brick"]); hline(d, bx + bw // 2 - 2, bx + bw // 2 + 1, by + bh // 2, P["wood_mid"]); px(d, bx + bw // 2 - 1, by + bh // 2 - 1, P["brick"])
            px(d, bx + 2, by + 2, P["gold_hi"]); px(d, bx + bw - 3, by + 2, P["gold_hi"])
        else:
            rect(d, bx + bw // 2 - 1, by, 2, bh, C("#EAD39A")) if False else None
            vline(d, bx + bw // 2, by, by + bh - 1, C("#8A5A36"))
            rect(d, bx + 2, by + bh - 4, 4, 2, C("#F2E4C4")); px(d, bx + 3, by + bh - 4, P["brick"])
            # hand-truck / red up-arrow mark
            px(d, bx + bw - 4, by + 3, P["brick"]); rect(d, bx + bw - 4, by + 4, 1, 3, P["brick"]); px(d, bx + bw - 5, by + 4, P["brick"]); px(d, bx + bw - 3, by + 4, P["brick"])
    # red stamp on top right crate
    dot_circle(d, 172, 80, 3, C("#A64E3A")); px(d, 172, 80, C("#E6B87A")); hline(d, 171, 173, 81, P["cream"]) if False else None
    # small barrel/soap box in front
    rect(d, 104, 96, 10, 10, ink); rect(d, 105, 97, 8, 8, C("#5C7F83")); hline(d, 106, 111, 98, C("#9BBDBB")); hline(d, 105, 112, 100, P["ink_soft"]); hline(d, 105, 112, 104, P["ink_soft"]); px(d, 106, 98, P["white"])
    # hand truck leaning against right column: x=176..188
    for k in range(15):
        px(d, 180 + k // 6, 76 + k, P["ink"]); px(d, 181 + k // 6, 76 + k, C("#5E7F86"))
    rect(d, 176, 82, 5, 8, ink); rect(d, 177, 83, 3, 6, C("#4F6F76")); px(d, 178, 84, P["slate_light"])
    rect(d, 180, 90, 6, 4, ink); rect(d, 181, 91, 4, 2, C("#5E7F86"))
    # ---- loading apron / base strip y=99..112
    brick_fill(d, 2, 99, 188, 12, C("#8C8372"), C("#AEA490"), C("#736B5C"), C("#575246"), bw=18, bh=6, seed=824)
    hline(d, 2, 189, 99, C("#C9BFA8")); hline(d, 2, 189, 100, C("#9F957F")); hline(d, 2, 189, 110, P["ink"])
    # threshold step under shutter + side low steps
    rect(d, 58, 104, 44, 8, ink); rect(d, 59, 104, 42, 3, C("#B5AA91")); hline(d, 60, 99, 104, C("#E5D9BD")); hline(d, 60, 99, 106, C("#8B8372")); rect(d, 59, 107, 42, 4, C("#8F8674")); hline(d, 60, 99, 110, P["ink"])
    # yellow-black hazard on step edges
    for xx in range(60, 100, 4):
        rect(d, xx, 108, 2, 2, P["gold"] if ((xx - 60) // 4) % 2 == 0 else P["ink_soft"])
    # right side low step/pallet under crates
    rect(d, 108, 102, 72, 7, ink); rect(d, 109, 102, 70, 2, C("#B5AA91")); hline(d, 110, 177, 102, C("#E5D9BD")); rect(d, 109, 104, 70, 4, C("#8F8674")); hline(d, 110, 177, 107, P["ink"])
    # left small pallet for crates
    rect(d, 5, 100, 54, 6, ink); rect(d, 6, 100, 52, 2, C("#B5AA91")); rect(d, 6, 102, 52, 3, C("#8F8674")); hline(d, 7, 56, 104, C("#A99F89"))
    # soft ground shadow at building foot (just 2px dark line, no wide background shadow)
    hline(d, 1, 190, 111, ink)
    # outer border & top highlight
    rect(d, 0, 0, 192, 112, None, ink)
    hline(d, 2, 189, 1, C("#8A9CA3"))


# ===========================================================================
# C. interior->street return door overlays
# ===========================================================================
def sp_door_return_shop(d):
    """32x40 logical = 64x80: viewed from inside: wooden/glass return door, daylight & awning glimpse."""
    ink = P["ink"]
    rect(d, 0, 0, 32, 40, ink)
    # outer wood frame (warm oak)
    rect(d, 1, 1, 30, 38, C("#6B4630")); hline(d, 2, 29, 1, C("#B8875B")); vline(d, 1, 2, 38, C("#9A6D47")); vline(d, 30, 2, 38, C("#4A2E20"))
    rect(d, 2, 2, 28, 36, C("#3E2A1E"))
    # transom with green/teal glass
    rect(d, 4, 3, 24, 7, ink)
    for yy in range(5):
        hline(d, 5, 26, 4 + yy, C("#9DD1C8") if yy < 2 else C("#6FB1A6"))
    px(d, 7, 5, P["white"]); px(d, 8, 4, P["white"]); px(d, 9, 5, P["white"]); hline(d, 5, 26, 8, C("#3E6E66"))
    vline(d, 15, 4, 8, C("#3E2A1E")); vline(d, 16, 4, 8, C("#3E2A1E"))
    # door leaf: warm wood, big glass showing bright street
    rect(d, 4, 11, 24, 26, ink)
    rect(d, 5, 12, 22, 24, C("#8A5A3C")); hline(d, 6, 25, 12, C("#C18D5D")); vline(d, 5, 13, 35, C("#B07C50")); vline(d, 26, 13, 35, C("#5C3A26"))
    # glass
    rect(d, 7, 14, 18, 15, ink)
    for yy in range(13):
        t = yy / 12
        hline(d, 8, 23, 15 + yy, C("#CDEBE4") if t < 0.35 else C("#F7EFC8") if t < 0.72 else C("#EFD092"))
    # outdoor glimpse: sky/teal top, warm shop sign & red awning scallop & paving strip
    rect(d, 8, 15, 16, 3, C("#8FC8C0")); hline(d, 9, 22, 16, P["white"]); px(d, 10, 17, P["white"]); px(d, 11, 17, P["white"])
    rect(d, 9, 19, 14, 2, C("#B64638")); px(d, 10, 19, C("#F0B58E")); px(d, 13, 19, P["gold_hi"])
    for xx in range(9, 23, 3):
        rect(d, xx, 21, 2, 1, C("#F6E7C8")); px(d, xx + 1, 22, C("#D8B98B"))
    rect(d, 8, 24, 16, 3, C("#E8D5B0")); hline(d, 9, 22, 24, C("#F8EED4")); hline(d, 10, 21, 26, C("#C7AE86"))
    # outside planter hint (green pixels bottom-left of glass)
    for (dx, dy, c) in ((1, 8, P["leaf"]), (2, 8, P["leaf_mid"]), (1, 7, P["leaf_hi"]), (3, 9, P["leaf_dark"]), (18, 9, P["leaf"]), (19, 8, P["leaf_hi"])):
        px(d, 8 + dx, 15 + dy, c)
    # glass reflection streaks
    for k in range(4):
        px(d, 10 + k, 17 + k, P["white"]); px(d, 11 + k, 17 + k, P["cream"])
    hline(d, 8, 23, 27, C("#B88956")); hline(d, 8, 23, 28, C("#7D5435"))
    # mullion & lower wood panel
    rect(d, 15, 14, 2, 15, ink); vline(d, 15, 14, 28, C("#3E2A1E"))
    rect(d, 8, 30, 16, 5, ink); rect(d, 9, 30, 14, 4, C("#A9744C")); hline(d, 10, 21, 30, C("#D6A574")); px(d, 15, 32, C("#C59060")); px(d, 19, 32, C("#C59060"))
    # brass handle + lock + kick plate
    rect(d, 22, 24, 2, 5, ink); px(d, 22, 24, P["gold_hi"]); px(d, 22, 25, P["gold"]); px(d, 23, 27, P["gold_dark"])
    rect(d, 5, 34, 22, 2, P["gold_mid"]); hline(d, 6, 25, 34, P["gold_hi"]); hline(d, 6, 25, 35, P["gold_dark"])
    # hanging bell & small open sign at top right
    px(d, 24, 11, P["gold_mid"]); px(d, 24, 12, P["gold_hi"]); px(d, 23, 13, P["gold_dark"]); px(d, 25, 13, P["gold_dark"])
    rect(d, 9, 11, 6, 4, ink); rect(d, 10, 12, 4, 2, P["cream"]); px(d, 11, 12, P["brick"]); px(d, 12, 12, P["brick"])
    # outer border
    rect(d, 0, 0, 32, 40, None, ink); hline(d, 1, 30, 0, P["wood_dark"]) if False else None


def sp_door_return_market(d):
    """32x40 logical = 64x80: viewed from inside warehouse: steel roll-up / iron door with daylight gap."""
    ink = P["ink"]
    rect(d, 0, 0, 32, 40, ink)
    # heavy steel frame (grey-teal)
    rect(d, 1, 1, 30, 38, C("#4E6165")); hline(d, 2, 29, 1, C("#9FB0AE")); vline(d, 1, 2, 38, C("#879A9A")); vline(d, 30, 2, 38, C("#2F4146")); hline(d, 2, 29, 38, C("#2A3A3E"))
    rect(d, 3, 3, 26, 34, ink)
    # hazard header strip
    for xx in range(4, 28):
        col = P["gold"] if ((xx - 4) // 3) % 2 == 0 else P["ink_soft"]
        rect(d, xx, 4, 1, 2, col)
    hline(d, 4, 27, 6, P["ink"]); hline(d, 4, 27, 7, C("#7A8A88"))
    # corrugated roll-up curtain (rows from y8..34), cool steel with rust hints
    R = random.Random(861)
    for yy in range(8, 35):
        row = (yy - 8) // 3
        ph = (yy - 8) % 3
        for xx in range(4, 28):
            base = C("#6C8082") if row % 2 == 0 else C("#5F7477")
            c = base
            if ph == 0:
                c = C("#AFC0BC") if (xx + row * 2) % 9 not in (0, 1, 2) else C("#8FA3A1")
            elif ph == 2:
                c = C("#394D51")
            if row in (2, 6, 7) and R.random() < 0.10:
                c = C("#9A6A4C")
            if xx == 4 or xx == 27:
                c = C("#3A4D50")
            px(d, xx, yy, c)
    # center seam + handle + lock
    vline(d, 15, 8, 34, P["ink"]); vline(d, 16, 8, 34, C("#4A5F62"))
    rect(d, 11, 23, 10, 4, ink); rect(d, 12, 24, 8, 2, P["gold_mid"]); hline(d, 13, 18, 24, P["gold_hi"]); rect(d, 14, 21, 4, 4, ink); rect(d, 15, 21, 2, 3, P["gold"]); px(d, 15, 21, P["gold_hi"])
    # daylight leak at bottom under shutter (street outside)
    rect(d, 4, 34, 24, 3, ink)
    for xx in range(5, 27):
        rect(d, xx, 34, 1, 2, C("#F7EDC9") if (xx + 1) % 5 else C("#EFCF92"))
    hline(d, 5, 26, 36, C("#BFA778"))
    rect(d, 4, 37, 24, 2, C("#3B4B4B")); hline(d, 5, 26, 37, C("#6E7D7A"))
    # side tracks & bolts
    for tx in (2, 28):
        rect(d, tx, 8, 2, 28, ink); rect(d, tx, 9, 1, 26, C("#7F9392"))
        for ry in range(11, 34, 6):
            px(d, tx, ry, P["ink"]); px(d, tx + 1, ry, P["slate_hi"])
    # green EXIT sign at top with arrow (no text)
    rect(d, 5, 2, 9, 2, C("#1F5B4B")); rect(d, 6, 2, 7, 1, C("#4C9E82")); px(d, 9, 2, P["gold_hi"]); px(d, 10, 2, P["gold_hi"])
    # small hanging lamp inside? warm indicator light by frame
    dot_circle(d, 26, 10, 2, ink); dot_circle(d, 26, 10, 1, P["gold_light"]); px(d, 26, 10, P["white"])
    # outer border
    rect(d, 0, 0, 32, 40, None, ink)


# ===========================================================================
# D. exterior decorations (bottom-center anchor, 16px grid aligned)
# ===========================================================================
def sp_deco_pot_plant(d):
    """16x24 -> 32x48 big leafy potted plant (terracotta pot)."""
    ink = P["ink"]
    # pot at bottom: y17..23
    rect(d, 3, 17, 10, 7, ink); rect(d, 4, 18, 8, 5, C("#B76448")); hline(d, 4, 11, 18, C("#E39A79")); hline(d, 5, 10, 22, C("#8D4A35")); px(d, 5, 19, C("#F3B99A"))
    rect(d, 2, 16, 12, 2, ink); rect(d, 3, 16, 10, 1, C("#D98763")); hline(d, 4, 11, 16, C("#F4BFA0"))
    # soil
    rect(d, 4, 17, 8, 1, C("#4F3A2A"))
    # stems
    for (sx, sy, ex, ey) in ((8, 17, 8, 10), (8, 14, 4, 8), (8, 13, 12, 7), (8, 16, 11, 12), (8, 15, 5, 13)):
        n = max(abs(ex - sx), abs(ey - sy), 1)
        for i in range(n + 1):
            t = i / n
            px(d, int(round(sx + (ex - sx) * t)), int(round(sy + (ey - sy) * t)), P["leaf_dark"])
    # big leaves (ink outline silhouette then fill)
    blobs = [(8, 8, 5, 4, P["leaf"]), (4, 6, 4, 5, P["leaf_mid"]), (12, 5, 4, 5, P["leaf_mid"]), (2, 11, 3, 4, P["leaf"]), (13, 11, 3, 4, P["leaf_dark"]), (6, 13, 3, 3, P["leaf_light"]), (10, 14, 3, 3, P["leaf"]), (8, 4, 3, 3, P["leaf_hi"]), (5, 4, 3, 3, P["leaf"]), (11, 3, 3, 3, P["leaf"])]
    for (cx, cy, rx, ry, _) in blobs:
        ell(d, cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, ink)
    for (cx, cy, rx, ry, col) in blobs:
        ell(d, cx - rx, cy - ry, cx + rx, cy + ry, col)
    # leaf highlights & veins
    for (cx, cy, rx, ry, col) in blobs:
        if rx >= 3:
            ell(d, cx - rx + 1, cy - ry + 1, cx - 1, cy - 1, P["leaf_light"] if col != P["leaf_hi"] else P["leaf_hi"])
            px(d, cx - rx + 2, cy - ry + 2, P["white"] if col == P["leaf_hi"] else P["leaf_hi"])
            vline(d, cx, cy - ry + 1, cy + ry - 1, P["leaf_dark"] if col != P["leaf_dark"] else P["leaf_deep"])
            px(d, cx - 1, cy - 1, P["leaf_hi"]); px(d, cx + 1, cy + 1, P["leaf_dark"])
    # leaf tips / veins strokes
    for (ax, ay, bx, by, c) in ((8, 8, 2, 3, P["leaf_mid"]), (8, 8, 14, 4, P["leaf"]), (7, 10, 3, 15, P["leaf_dark"]), (9, 10, 13, 16, P["leaf_mid"]), (8, 6, 8, 14, P["leaf_dark"])):
        n = max(abs(bx - ax), abs(by - ay), 1)
        for i in range(n + 1):
            t = i / n
            px(d, int(round(ax + (bx - ax) * t)), int(round(ay + (by - ay) * t)), c)
    # tiny new sprout & bright dots
    px(d, 7, 11, P["leaf_hi"]); px(d, 10, 10, P["leaf_hi"]); px(d, 12, 8, P["leaf_light"]); px(d, 4, 8, P["leaf_hi"]); px(d, 9, 5, P["white"]) if False else px(d, 8, 4, P["leaf_hi"])


def sp_deco_pot_flower(d):
    """16x24 -> 32x48 flowering potted plant (glazed teal/cream pot)."""
    ink = P["ink"]
    # pot (cream-glazed with teal band)
    rect(d, 3, 17, 10, 7, ink); rect(d, 4, 18, 8, 5, C("#EDE0C4")); hline(d, 4, 11, 18, C("#FFF8E6")); hline(d, 4, 11, 21, C("#4E8F86")); hline(d, 5, 10, 22, C("#367068")); px(d, 5, 19, C("#FFFFFF")); px(d, 10, 19, C("#D2C2A2"))
    rect(d, 2, 16, 12, 2, ink); rect(d, 3, 16, 10, 1, C("#FFF4DA")); hline(d, 4, 11, 16, C("#FFFCF0"))
    rect(d, 4, 17, 8, 1, C("#4F3A2A"))
    # foliage
    blobs = [(8, 12, 4, 3, P["leaf"]), (4, 11, 3, 3, P["leaf_mid"]), (12, 11, 3, 3, P["leaf_mid"]), (6, 8, 3, 3, P["leaf_dark"]), (10, 7, 3, 3, P["leaf"]), (8, 5, 3, 3, P["leaf_mid"]), (3, 14, 2, 2, P["leaf_light"]), (13, 14, 2, 2, P["leaf"]), (10, 14, 3, 2, P["leaf_light"])]
    for (cx, cy, rx, ry, _) in blobs:
        ell(d, cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, ink)
    for (cx, cy, rx, ry, col) in blobs:
        ell(d, cx - rx, cy - ry, cx + rx, cy + ry, col)
        px(d, cx - rx + 1, cy - ry + 1, P["leaf_hi"]); px(d, cx, cy + 1, P["leaf_dark"])
    # stems
    for (ax, ay, bx, by) in ((8, 17, 8, 6), (8, 12, 4, 6), (8, 11, 12, 5), (8, 10, 3, 10), (8, 9, 13, 9)):
        n = max(abs(bx - ax), abs(by - ay), 1)
        for i in range(n + 1):
            t = i / n
            px(d, int(round(ax + (bx - ax) * t)), int(round(ay + (by - ay) * t)), P["leaf_dark"])
    # blossoms (multi-colour pink/red/cream/gold)
    for (fx, fy, col, hi, ctr, r) in ((4, 5, P["pink_hi"], P["white"], P["gold"], 2), (9, 3, P["rose"], P["pink_hi"], P["gold_hi"], 2), (13, 7, P["brick_hi"], P["pink_hi"], P["gold"], 2), (7, 9, P["white"], P["cream"], P["gold_mid"], 2), (11, 10, P["pink_hi"], P["white"], P["gold"], 1), (2, 9, P["gold_light"], P["gold_hi"], P["orange_dark"], 1)):
        for (dx, dy) in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            px(d, fx + dx, fy + dy, col); px(d, fx + dx * 2, fy + dy * 2, hi) if r >= 2 else None
        for (dx, dy) in ((-2, -1), (2, -1), (-1, -2), (1, -2), (-2, 1), (2, 1), (-1, 2), (1, 2)):
            if r >= 2:
                px(d, fx + dx, fy + dy, hi)
        px(d, fx, fy, ctr)
    # leaves atop
    for (dx, dy, c) in ((3, 8, P["leaf_hi"]), (12, 4, P["leaf_hi"]), (10, 12, P["leaf_light"]), (5, 13, P["leaf"])):
        px(d, dx, dy, c)
    # tiny butterfly/sparkle
    px(d, 14, 3, P["gold_hi"]); px(d, 15, 2, P["gold_light"]); px(d, 14, 2, P["cream"])


def sp_deco_bench(d):
    """32x16 -> 64x32 wooden bench (front view, bottom at y15)."""
    ink = P["ink"]
    # backrest posts
    for bx in (4, 27):
        rect(d, bx - 1, 2, 4, 11, ink); rect(d, bx, 3, 2, 8, P["wood_mid"]); px(d, bx, 3, P["wood_hi"])
    # curved top rail
    rect(d, 3, 2, 26, 4, ink); rect(d, 4, 2, 24, 3, P["wood"]); hline(d, 5, 26, 2, P["wood_hi"]); hline(d, 5, 26, 4, P["wood_dark"])
    for xx in range(6, 27, 4):
        px(d, xx, 3, P["wood_light"])
    # backrest slats
    for (yy, col, hi) in ((7, P["wood_light"], P["wood_hi"]), (10, P["wood"], P["wood_light"])):
        rect(d, 3, yy, 26, 3, ink); rect(d, 4, yy, 24, 2, col); hline(d, 5, 26, yy, hi); hline(d, 5, 26, yy + 1, P["wood_mid"])
    # seat
    rect(d, 1, 13, 30, 3, ink); rect(d, 2, 13, 28, 2, P["wood_light"]); hline(d, 3, 28, 13, P["wood_hi"]); hline(d, 3, 28, 14, P["wood_mid"])
    # armrests & legs / iron frame
    for (ax, side) in ((1, 0), (28, 1)):
        rect(d, ax, 10, 3, 6, ink); rect(d, ax + (1 if side == 0 else 0), 11, 2, 4, P["wood_mid"]); px(d, ax + (1 if side == 0 else 0), 11, P["wood_hi"])
    for lx in (4, 25):
        rect(d, lx, 14, 4, 2, ink); rect(d, lx + 1, 15, 2, 1, C("#4F6468")); px(d, lx + 1, 14, P["slate_light"])
    rect(d, 6, 15, 20, 1, ink); hline(d, 7, 24, 15, C("#4F6468")); px(d, 9, 15, P["slate_hi"]); px(d, 22, 15, P["slate_dark"])
    # carved heart/leaf detail in top rail
    px(d, 15, 3, P["wood_dark"]); px(d, 16, 3, P["wood_dark"]); px(d, 15, 4, P["wood_hi"]); px(d, 16, 4, P["wood_hi"])
    # highlight edge
    px(d, 2, 13, P["gold_light"]); px(d, 29, 13, P["gold_mid"])


def sp_deco_bike(d):
    """32x24 -> 64x48 vintage bicycle, side view, basket in front (left)."""
    ink = P["ink"]
    # wheels: centers (8,16) & (24,16), radius 6
    for wx in (8, 24):
        wy = 16
        dot_circle(d, wx, wy, 6, ink)
        dot_circle(d, wx, wy, 5, C("#8B8D7D"))
        dot_circle(d, wx, wy, 4, C("#E9DDC0"))
        # spokes
        for a in range(0, 360, 45):
            ang = math.radians(a)
            for rr in (1, 2, 3):
                px(d, wx + int(round(math.cos(ang) * rr)), wy + int(round(math.sin(ang) * rr)), P["slate_dark"] if rr != 2 else C("#B8AD97"))
        px(d, wx, wy, ink)
        px(d, wx, wy, P["gold_mid"]); px(d, wx - 1, wy - 1, P["gold_hi"])
        # fender arc hint
        for a in range(200, 341, 20):
            ang = math.radians(a)
            px(d, wx + int(round(math.cos(ang) * 6)), wy + int(round(math.sin(ang) * 6)), C("#3C6D68"))
    # frame (vintage teal, rust highlights)
    def seg(x0, y0, x1, y1, col, th=1):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(n + 1):
            t = i / n
            xx, yy = int(round(x0 + (x1 - x0) * t)), int(round(y0 + (y1 - y0) * t))
            if th == 1:
                px(d, xx, yy, col)
            else:
                rect(d, xx - 1, yy - 1, 2, 2, col)
    # main triangle: rear hub (24,16), crank (16,16), seat tube top (14,7), head tube (8,6)
    seg(24, 16, 16, 16, ink, 2); seg(24, 16, 16, 16, C("#3F7A74"))
    seg(24, 16, 14, 8, ink, 2); seg(24, 16, 14, 8, C("#3F7A74"))
    seg(16, 16, 14, 8, ink, 2); seg(16, 16, 14, 8, C("#3F7A74"))
    seg(14, 8, 8, 7, ink, 2); seg(14, 8, 8, 7, C("#4E8F86"))
    seg(7, 6, 8, 7, ink, 2) if False else None
    seg(8, 6, 8, 13, ink, 2); seg(8, 6, 8, 13, C("#4E8F86"))
    seg(8, 13, 16, 16, ink, 2); seg(8, 13, 16, 16, C("#3F7A74"))
    # forks to front hub
    seg(8, 13, 8, 16, ink, 2); seg(8, 13, 8, 16, C("#4E8F86"))
    seg(6, 8, 8, 16, ink, 2); seg(6, 8, 8, 16, C("#4E8F86"))
    # highlights on frame
    px(d, 10, 8, C("#8CC7BC")); px(d, 12, 11, C("#8CC7BC")); px(d, 18, 12, C("#76B5AC"))
    # seat (brown leather) at 12..17,y5..7
    rect(d, 12, 5, 6, 3, ink); rect(d, 13, 5, 4, 2, C("#7A4E32")); px(d, 13, 5, P["wood_hi"]); px(d, 15, 6, P["wood_dark"])
    # handlebars (chrome curve) around (6..10, y4..7)
    seg(10, 5, 7, 4, ink, 2); seg(10, 5, 7, 4, P["slate_light"]); seg(7, 4, 5, 5, ink, 2); seg(7, 4, 5, 5, P["slate_light"])
    rect(d, 3, 5, 3, 2, ink); rect(d, 4, 5, 2, 1, C("#7E4E33")); px(d, 4, 5, P["wood_highlight"] if "wood_highlight" in P else P["wood_hi"])
    px(d, 7, 3, P["gold_mid"]); px(d, 8, 3, P["gold_hi"])
    # front basket (left) at x1..8,y8..13
    rect(d, 0, 8, 8, 7, ink); rect(d, 1, 9, 6, 5, C("#C99A5C")); hline(d, 2, 6, 9, C("#F2D29A")); hline(d, 2, 6, 13, C("#8A5F35"))
    vline(d, 3, 10, 12, C("#8A5F35")); vline(d, 5, 10, 12, C("#8A5F35")); hline(d, 2, 6, 11, C("#8A5F35"))
    # flowers/veggies in basket
    rect(d, 2, 7, 2, 2, C("#C9896B")); px(d, 2, 7, P["gold_hi"]); px(d, 5, 7, P["leaf_hi"]); px(d, 6, 7, P["leaf"]); px(d, 6, 6, P["pink_hi"]); px(d, 4, 7, P["gold_light"])
    # crank & pedals & chain
    dot_circle(d, 16, 16, 2, ink); dot_circle(d, 16, 16, 1, P["slate_light"])
    seg(16, 16, 18, 19, ink, 2); rect(d, 17, 19, 4, 2, ink); hline(d, 18, 19, 19, P["gold_mid"])
    seg(16, 16, 15, 13, P["slate_dark"]); rect(d, 14, 12, 3, 2, ink); hline(d, 14, 16, 12, C("#5A6D72"))
    # chain ring & chain line to rear hub
    dot_circle(d, 24, 16, 2, ink); dot_circle(d, 24, 16, 1, P["slate_mid"])
    hline(d, 17, 23, 18, P["slate_dark"]); hline(d, 17, 23, 17, P["slate_mid"])
    # rear rack / fender & mudguard
    seg(22, 10, 28, 11, ink, 2); seg(22, 10, 28, 11, P["slate_mid"]); rect(d, 28, 11, 2, 2, ink); px(d, 28, 11, P["gold_mid"])
    # seat spring & reflector
    px(d, 25, 12, P["brick"]); px(d, 24, 12, P["pink_hi"]); px(d, 9, 17, P["gold_hi"])
    # ground contact pixels (no separate ground shadow)
    px(d, 8, 22, ink); px(d, 24, 22, ink)


def sp_deco_menu_board(d):
    """16x24 -> 32x48 A-frame chalkboard menu with chalk doodles & small cup/bun icons."""
    ink = P["ink"]
    # A-frame legs (wood) bottom
    for lx in (3, 12):
        rect(d, lx, 15, 2, 9, ink); rect(d, lx, 15, 1, 8, C("#7E5138")); px(d, lx, 22, C("#4A2E20")); px(d, lx + 1, 22, C("#4A2E20"))
    rect(d, 4, 20, 8, 2, ink); hline(d, 5, 10, 20, C("#9A6B45"))
    # chalkboard frame (wood) y2..17
    rect(d, 1, 2, 14, 16, ink); rect(d, 2, 3, 12, 14, C("#9A6B45")); hline(d, 3, 12, 3, C("#D2A06B")); vline(d, 2, 4, 15, C("#C08D5C"))
    rect(d, 4, 5, 8, 10, C("#2E3E3B")); hline(d, 5, 10, 5, C("#3F5350")); vline(d, 4, 6, 13, C("#3F5350"))
    # chalk doodles: little bowl/bun + steam + menu lines + heart
    # bun
    ell(d, 6, 6, 10, 9, P["cream"]); hline(d, 7, 9, 6, P["white"]); px(d, 7, 9, P["cream_shadow"]); px(d, 9, 9, P["cream_shadow"]); px(d, 8, 6, P["gold_mid"])
    # steam
    px(d, 7, 5, P["cream_shadow"]); px(d, 8, 4, P["cream"]); px(d, 9, 5, P["cream_shadow"])
    # menu squiggle lines
    hline(d, 6, 10, 11, P["gold_light"]); px(d, 6, 11, P["gold"]); px(d, 10, 11, P["gold"])
    hline(d, 6, 9, 13, P["cream"]); px(d, 10, 13, P["brick_hi"]); px(d, 10, 12, P["brick_hi"])
    # chalk stars
    px(d, 11, 6, P["gold_hi"]); px(d, 11, 7, P["gold_light"]); px(d, 12, 6, P["gold_light"]); px(d, 5, 12, P["pink_hi"])
    # top clip & little eraser/chalk on ledge
    rect(d, 6, 1, 4, 3, ink); rect(d, 7, 1, 2, 2, P["gold_mid"]); px(d, 7, 1, P["gold_hi"])
    rect(d, 5, 16, 6, 2, ink); hline(d, 6, 9, 16, C("#B98556")); px(d, 6, 16, P["pink_hi"]); px(d, 9, 16, P["teal_light"])
    # small flower pot at base left
    px(d, 2, 20, P["leaf"]); px(d, 3, 19, P["leaf_hi"]); px(d, 3, 20, P["leaf_mid"]); px(d, 2, 21, P["brick"]); px(d, 2, 22, P["brick_dark"])


def sp_deco_drink_barrel(d):
    """16x24 -> 32x48 soda barrel + crate with orange/cream soda bottles & straws."""
    ink = P["ink"]
    # wooden/blue barrel: bottom y10..23, x3..13
    for yy in range(9, 24):
        t = (yy - 16) / 8.0
        half = 5.6 - 1.0 * t * t
        xa, xb = int(round(8 - half)), int(round(7 + half))
        for xx in range(xa, xb + 1):
            c = C("#4E7C86")
            if xx == xa or xx == xb:
                c = ink
            elif xx <= xa + 2:
                c = C("#7CA9B0") if yy < 16 else C("#5C8C96")
            elif xx >= xb - 1:
                c = C("#355A63")
            if yy == 9 or yy == 23:
                c = C("#D6B37A") if xx != xa and xx != xb else ink
            px(d, xx, yy, c)
    # barrel top (wood/cap): y8..10
    rect(d, 2, 8, 12, 2, ink); rect(d, 3, 8, 10, 1, C("#E2C28A")); hline(d, 4, 11, 8, P["cream"]); px(d, 4, 9, C("#9A6E3E")); px(d, 8, 9, C("#9A6E3E")); px(d, 11, 9, C("#9A6E3E"))
    # hoops
    for yy in (12, 19):
        rect(d, 2, yy, 12, 2, ink); hline(d, 3, 12, yy, C("#B9A27A")); px(d, 4, yy, P["gold_hi"]); px(d, 11, yy, C("#7A6A4A")); px(d, 3, yy + 1, C("#8B7C5D")); px(d, 12, yy + 1, C("#5E5440"))
    # front label plate: cream with orange soda icon
    rect(d, 6, 14, 5, 4, ink); rect(d, 7, 14, 3, 3, P["cream"]); px(d, 8, 15, C("#E9833B")); px(d, 8, 16, C("#F6B05E")); px(d, 8, 14, P["brick"])
    # crate/box in front bottom: x1..15, y17..23
    rect(d, 0, 18, 16, 6, ink); rect(d, 1, 18, 14, 5, C("#C0915A")); hline(d, 2, 13, 18, C("#EFCC91")); hline(d, 2, 13, 22, C("#8A5C36")); vline(d, 2, 19, 22, C("#8A5C36")); vline(d, 13, 19, 22, C("#8A5C36")); hline(d, 4, 11, 20, C("#8A5C36")); px(d, 5, 19, P["gold_hi"]); px(d, 12, 21, P["wood_dark"])
    # bottles in crate/rising above: 3 soda bottles behind barrel top sides
    bottles = [(2, 11, 2, 7, C("#E9833B"), C("#F8B66C"), C("#B64336")), (7, 9, 2, 8, C("#F0B24E"), C("#FFE0A6"), C("#7E4E2E")), (12, 11, 2, 7, C("#E9833B"), C("#F8B66C"), C("#3F7F7F"))]
    for (bx, by, bw, bh, col, hi, cap) in bottles:
        rect(d, bx - 1, by - 1, bw + 2, bh + 2, ink)
        rect(d, bx, by + 2, bw, bh - 2, col); vline(d, bx, by + 3, by + bh - 1, hi); rect(d, bx, by, bw, 2, C("#F7EFD9")); rect(d, bx, by - 2, bw, 2, cap); px(d, bx, by - 2, P["white"] if cap != P["brick"] else P["gold_hi"])
        # label band
        rect(d, bx, by + 4, bw, 2, P["cream"]); px(d, bx, by + 4, P["brick"] if col == C("#E9833B") else P["gold_mid"])
    # straw / bottle opener & ice sparkle
    for k in range(4):
        px(d, 4 + k, 9 - k // 2, P["brick"] if k % 2 else P["cream"])
    px(d, 14, 13, P["white"]); px(d, 15, 12, P["sky_hi"]); px(d, 1, 16, P["white"]); px(d, 14, 5, P["gold_hi"]); px(d, 15, 4, P["gold_light"])


# ---------------------------------------------------------------------------
# registry: key -> (logical_w, logical_h, draw_fn, group, anchor, runtime_path)
# ---------------------------------------------------------------------------
RUNTIME_TOWN_PREFIX = "art/coarse/town/"
SPRITES = [
    ("shop_base", 160, 96, sp_shop_base, "shop", "bottom-left (screen 544,416; facade bottom y=608)", "320x192"),
    ("shop_door", 24, 40, sp_shop_door, "shop", "bottom-center at facade door opening (screen 704,608)", "48x80"),
    ("shop_sign_warm", 64, 16, sp_sign_warm, "shop_sign", "top-left overlay at screen 640,432 (rel 96,16)", "128x32"),
    ("shop_sign_lightbox", 64, 16, sp_sign_lightbox, "shop_sign", "top-left overlay at screen 640,432 (rel 96,16)", "128x32"),
    ("shop_sign_cloth", 64, 16, sp_sign_cloth, "shop_sign", "top-left overlay at screen 640,432 (rel 96,16)", "128x32"),
    ("shop_awning_red", 80, 32, sp_awning_red, "shop_awning", "top-left overlay at screen 624,464 (rel 80,48)", "160x64"),
    ("shop_awning_cream", 80, 32, sp_awning_cream, "shop_awning", "top-left overlay at screen 624,464 (rel 80,48)", "160x64"),
    ("shop_lamp_lantern", 16, 16, sp_lamp_lantern, "shop_lamp", "top-center hang (32x32; e.g. 608,448 / 768,448)", "32x32"),
    ("shop_lamp_sconce", 16, 16, sp_lamp_sconce, "shop_lamp", "wall mount 32x32 (e.g. 638,532 / 740,532)", "32x32"),
    ("shop_window_goods", 32, 32, sp_window_goods, "shop_window", "top-left overlay on left/right window well (568,520 / 776,520)", "64x64"),
    ("shop_window_flowers", 32, 32, sp_window_flowers, "shop_window", "top-left overlay on left/right window well (568,520 / 776,520)", "64x64"),
    ("shop_door_mat", 24, 8, sp_door_mat, "shop_mat", "top-left in front of door (screen 680,608)", "48x16"),
    ("wholesale_storefront", 192, 112, sp_wholesale, "wholesale", "bottom-left at lot (screen 1184,832; bottom y=1056; shutter rel x64..96)", "384x224"),
    ("door_return_shop", 32, 40, sp_door_return_shop, "return_door", "bottom-center interior door (64x80 overlay)", "64x80"),
    ("door_return_market", 32, 40, sp_door_return_market, "return_door", "bottom-center interior door (64x80 overlay)", "64x80"),
    ("deco_pot_plant", 16, 24, sp_deco_pot_plant, "deco", "bottom-center; 16px grid aligned", "32x48"),
    ("deco_pot_flower", 16, 24, sp_deco_pot_flower, "deco", "bottom-center; 16px grid aligned", "32x48"),
    ("deco_bench", 32, 16, sp_deco_bench, "deco", "bottom-center; 16px grid aligned", "64x32"),
    ("deco_bike", 32, 24, sp_deco_bike, "deco", "bottom-center; 16px grid aligned", "64x48"),
    ("deco_menu_board", 16, 24, sp_deco_menu_board, "deco", "bottom-center; 16px grid aligned", "32x48"),
    ("deco_drink_barrel", 16, 24, sp_deco_drink_barrel, "deco", "bottom-center; 16px grid aligned", "32x48"),
]

SPRITE_BY_KEY = {s[0]: s for s in SPRITES}
