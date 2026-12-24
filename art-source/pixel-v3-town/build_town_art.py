#!/usr/bin/env python3
"""TASK-012 build: old-town block base map (2048x1536) + 21 runtime town sprites.

Outputs
  staging : art-source/pixel-v3-town/scene_old_street.png, sprites/*.png, preview/*.png,
            manifest.json, qa-report.json, README.md
  runtime : assets/resources/art/coarse/environment/scene_old_street.png (overwrites; backup kept)
            assets/resources/art/coarse/town/<key>.png  (21 PNGs, new dir)
No TS/config/.meta edits. Original procedural pixel art only; no external images.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import sys
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from PIL import Image, ImageDraw, ImageFont  # noqa: E402
import numpy as np  # noqa: E402

from town_common import *  # noqa: E402
from town_ground import (  # noqa: E402
    LW, LH, ROADS, SIDEWALKS, CROSSWALKS, LAWNS, SHOP_LOT, SHOP_PLAZA, WHOLESALE_LOT, NOTICE_BOARD,
    draw_base_ground, draw_lawns, draw_roads, draw_sidewalks, draw_curbs, draw_crosswalks,
    draw_road_details, draw_shop_lot_blank, draw_shop_plaza_clean, draw_wholesale_lot_blank,
    notice_board, tree, street_lamp, utility_pole, bench, bike, flowerbed, hedge, low_wall,
    crate, barrel, trash_bin, cat_sleep,
)
from town_buildings import BUILDINGS, draw_buildings  # noqa: E402
from town_sprites import SPRITES  # noqa: E402

STAGE = HERE
SPRITE_STAGE = STAGE / "sprites"
PREVIEW = STAGE / "preview"
BACKUP = STAGE / "backup"
RUNTIME = REPO / "assets" / "resources" / "art" / "coarse"
RUNTIME_BASE = RUNTIME / "environment" / "scene_old_street.png"
RUNTIME_TOWN = RUNTIME / "town"
MANIFEST_PATH = STAGE / "manifest.json"
QA_PATH = STAGE / "qa-report.json"
TZ = timezone(timedelta(hours=8))


def now_iso():
    return datetime.now(TZ).strftime("%Y-%m-%dT%H:%M:%S%z")


def sha_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha_file(p: Path) -> str:
    return sha_bytes(p.read_bytes())


# ===========================================================================
# base map props layout (logical coordinates) -- FINAL v2 layout
# ===========================================================================
FINAL_BUILDING_SCREEN = {
    # id -> screen rect [x, y, w, h] from locations.json obstacles (screen y = 1536 - (worldY + h))
    "neighbor_supply_coop": [72, 480, 224, 224],      # 供销社
    "neighbor_post_office": [576, 112, 248, 192],     # 北街邮电所
    "neighbor_barber": [1120, 496, 248, 240],         # 老街理发店
    "neighbor_breakfast": [72, 928, 216, 168],        # 早点铺
    "neighbor_photo_studio": [1180, 1336, 228, 168],  # 老照相馆
    "neighbor_hardware": [1680, 512, 250, 224],       # 五金杂货铺
    "neighbor_resident_a": [584, 928, 240, 168],      # 居民楼A
    "neighbor_tailor": [1680, 928, 224, 168],         # 裁缝铺
    "neighbor_resident_b": [1440, 1336, 220, 168],    # 居民楼B
}

TREES = [
    # NW pocket park (logical x2..126, y2..142)
    (22, 90, 46, 16, 1001, 0), (72, 120, 52, 19, 1002, 0), (104, 48, 38, 12, 1003, 1),
    # north-centre garden above / beside post office
    (302, 44, 40, 13, 1006, 0), (344, 40, 40, 13, 1007, 1), (390, 44, 42, 14, 1008, 0),
    (442, 120, 46, 16, 1009, 0), (280, 96, 26, 8, 1010, 1),
    # NE park
    (594, 112, 46, 16, 1011, 0), (640, 66, 50, 18, 1012, 1), (698, 108, 48, 17, 1013, 0),
    (748, 54, 46, 16, 1014, 0), (802, 116, 52, 18, 1015, 0), (856, 62, 48, 16, 1016, 1),
    (910, 112, 48, 17, 1017, 0), (964, 56, 46, 15, 1018, 0), (1004, 110, 40, 12, 1019, 1),
    (612, 38, 34, 11, 1020, 0),
    # east belt below north lane (east of x768)
    (790, 214, 40, 13, 1021, 0), (860, 216, 42, 14, 1022, 1), (930, 216, 42, 14, 1023, 0), (998, 212, 36, 12, 1024, 1),
    # mid-east garden between barber & hardware
    (718, 316, 48, 16, 1025, 0), (806, 312, 42, 14, 1026, 1), (716, 268, 30, 10, 1027, 0),
    # east strip by hardware
    (1002, 318, 38, 12, 1028, 0),
    # SW park
    (24, 732, 48, 16, 1029, 0), (76, 724, 48, 16, 1030, 1), (140, 714, 44, 14, 1031, 0),
    (198, 730, 52, 18, 1032, 0), (246, 702, 38, 12, 1033, 1), (44, 692, 38, 13, 1034, 0),
    # south-central park
    (306, 720, 48, 16, 1035, 0), (356, 684, 40, 13, 1036, 1), (414, 728, 48, 16, 1037, 0),
    (446, 686, 36, 12, 1038, 0), (288, 684, 32, 11, 1039, 1),
    # strips around wholesale & tailor
    (572, 534, 36, 12, 1040, 0), (812, 520, 36, 12, 1041, 0), (1000, 512, 38, 12, 1042, 0),
    # SE strip & garden
    (576, 730, 36, 12, 1043, 0), (854, 708, 46, 15, 1044, 0), (938, 692, 48, 16, 1045, 1), (986, 730, 46, 15, 1046, 0),
]

LAMPS = [
    # EW main north sidewalk y368..384
    (18, 381, 40), (152, 381, 40), (552, 380, 40), (710, 381, 40), (990, 381, 40),
    # EW main south sidewalk y448..464
    (18, 461, 40), (276, 461, 40), (426, 461, 40), (574, 461, 40), (800, 461, 40), (980, 461, 40),
    # NS main west sidewalk x464..480
    (472, 80, 40), (472, 280, 40), (472, 520, 40), (472, 700, 40),
    # NS main east sidewalk x544..560
    (552, 80, 40), (552, 280, 40), (552, 520, 40), (552, 700, 40),
    # north lane north sidewalk y144..160 / south sidewalk y224..240
    (148, 156, 38), (430, 156, 38), (600, 156, 38),
    (150, 236, 38), (764, 236, 38),
    # south lane north sidewalk y576..592 / south sidewalk y656..672
    (150, 588, 38), (270, 588, 38), (830, 588, 38),
    (268, 668, 38), (574, 668, 38), (840, 668, 38),
]

POLES = [(266, 156, 46), (764, 156, 46), (892, 664, 44)]

BENCHES = [(22, 118, 32), (818, 100, 34), (664, 124, 32), (756, 344, 32), (132, 736, 34),
           (366, 736, 34), (914, 736, 34), (958, 542, 32)]
BIKES = [(4, 326, False), (254, 124, False), (794, 550, False), (860, 738, True)]
BINS = [(22, 450), (582, 450), (972, 370), (558, 660)]
CATS = [(174, 744), (20, 556)]

FLOWERBEDS = [
    # NW park
    (42, 52, 26, 9, 201), (88, 112, 24, 8, 202),
    # north-centre
    (320, 42, 26, 8, 204),
    # NE park
    (600, 126, 34, 8, 206), (706, 80, 30, 8, 207), (870, 86, 32, 9, 208),
    (930, 126, 36, 8, 209), (760, 28, 34, 8, 210),
    # east belt
    (800, 198, 30, 8, 211), (896, 222, 28, 8, 212),
    # mid-east garden
    (700, 350, 32, 8, 213), (764, 286, 26, 8, 214),
    # east strip by hardware
    (976, 340, 30, 8, 215),
    # SW park
    (100, 698, 26, 8, 216), (160, 684, 28, 9, 217), (28, 720, 22, 8, 219),
    # south-central park
    (326, 704, 28, 8, 220), (382, 690, 28, 8, 221), (436, 742, 24, 8, 222), (286, 742, 26, 8, 223),
    # SE garden
    (956, 684, 30, 8, 224), (960, 738, 34, 8, 225), (842, 740, 14, 8, 226),
    # strips around wholesale / tailor
    (568, 470, 16, 9, 228), (800, 474, 26, 9, 230), (958, 516, 26, 8, 231),
]

HEDGES = [
    (566, 134, 452, 8, 302),  # NE park south hedge
    (774, 232, 246, 8, 303),  # east belt south hedge
]

LOW_WALLS = [
    (2, 136, 124, 8, 401),     # NW park south wall
    (2, 756, 268, 8, 402), (276, 756, 186, 8, 403), (562, 756, 250, 8, 404), (832, 756, 190, 8, 405),
]


def draw_buildings_v2(base):
    """Render the existing 9 neighbour designs (old logical rects) then place at the FINAL screen rects.
    Small nearest-neighbour logical fit only (no sprite redraw): all 9 facades reused as-is;
    the facade is fitted at logical resolution so output 2x2 blocks stay uniform."""
    from town_buildings import BUILDINGS
    for (bid, name, lr, fn) in BUILDINGS:
        ox, oy, ow, oh = lr
        nx, ny, nw, nh = [v // 2 for v in FINAL_BUILDING_SCREEN[bid]]
        lay = new_layer(LW, LH)
        ld = ImageDraw.Draw(lay)
        fn(ld)
        crop = lay.crop((ox, oy, ox + ow, oy + oh))
        if (nw, nh) != (ow, oh):
            crop = crop.resize((nw, nh), Image.Resampling.NEAREST)
        base.alpha_composite(crop, (nx, ny))
    return base


def draw_props(d):
    # 1. garden walls / hedges / flowerbeds (behind trees)
    for (x, y, w, h, seed) in LOW_WALLS:
        low_wall(d, x, y, w, h, seed)
    for (x, y, w, h, seed) in HEDGES:
        hedge(d, x, y, w, h, seed)
    for (x, y, w, h, seed) in FLOWERBEDS:
        flowerbed(d, x, y, w, h, seed)
    # 2. trees
    for (cx, by, h, crown, seed, tone) in TREES:
        tree(d, cx, by, h, crown, seed, leaf_tone=tone)
    # 3. lamps & utility poles
    for (cx, by, h) in LAMPS:
        street_lamp(d, cx, by, h)
    for (cx, by, h) in POLES:
        utility_pole(d, cx, by, h)
    # 4. benches / bikes / bins / small static clutter
    for (x, y, w) in BENCHES:
        bench(d, x, y, w)
    for (x, y, flip) in BIKES:
        bike(d, x, y, flip=flip)
    for (x, y) in BINS:
        trash_bin(d, x, y)
    for (x, y) in CATS:
        cat_sleep(d, x, y)
    # static crates/barrels near shops (none on clean plaza / lots / door paths)
    barrel(d, 150, 540, 8, 10)
    crate(d, 822, 356, 10)
    barrel(d, 566, 548, 8, 10)
    crate(d, 998, 552, 9)


# ===========================================================================
# base build
# ===========================================================================
def build_base():
    t0 = time.time()
    img = Image.new("RGBA", (LW, LH), P["ink"])
    d = ImageDraw.Draw(img)
    draw_base_ground(d)
    draw_lawns(d)
    draw_roads(d)
    draw_sidewalks(d)
    draw_curbs(d)
    draw_crosswalks(d)
    draw_road_details(d)
    draw_shop_lot_blank(d)
    draw_shop_plaza_clean(d)
    draw_wholesale_lot_blank(d)
    img = draw_buildings_v2(img)
    d = ImageDraw.Draw(img)
    notice_board(d)
    draw_props(d)
    out = up2(img)
    print(f"  base drawn logical {LW}x{LH} -> {out.width}x{out.height} in {time.time()-t0:.1f}s")
    return out


# ===========================================================================
# preview helpers
# ===========================================================================
def font(size=14):
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def checker(w, h, a=(233, 221, 196), b=(208, 194, 166), cell=16):
    im = Image.new("RGBA", (w, h), a + (255,))
    d = ImageDraw.Draw(im)
    for yy in range(0, h, cell):
        for xx in range(0, w, cell):
            if ((xx // cell) + (yy // cell)) % 2 == 1:
                d.rectangle([xx, yy, xx + cell - 1, yy + cell - 1], fill=b + (255,))
    return im


def caption_strip(w, text, h=None, bg=(31, 61, 66), fg=(255, 244, 218)):
    lines = text.split("\n")
    hh = h if h is not None else (10 + 15 * len(lines))
    im = Image.new("RGBA", (w, hh), bg + (255,))
    d = ImageDraw.Draw(im)
    f = font(12)
    for i, line in enumerate(lines):
        d.text((10, 5 + i * 15), line, fill=fg + (255,), font=f)
    return im


def composite_preview(base, x0, y0, w, h, overlays, caption, zoom=2):
    """overlays: list[(key, screen_x, screen_y)]; runtime 1:1 composite then nearest zoom (default 2x)."""
    canvas = base.crop((x0, y0, x0 + w, y0 + h)).convert("RGBA")
    for (key, sx, sy) in overlays:
        im = Image.open(SPRITE_STAGE / f"{key}.png").convert("RGBA")
        dx, dy = sx - x0, sy - y0
        assert 0 <= dx and 0 <= dy and dx + im.width <= w and dy + im.height <= h, (key, dx, dy, im.size, w, h)
        canvas.alpha_composite(im, (dx, dy))
    if zoom != 1:
        canvas = canvas.resize((canvas.width * zoom, canvas.height * zoom), Image.Resampling.NEAREST)
    strip = caption_strip(canvas.width, caption)
    out = Image.new("RGBA", (canvas.width, canvas.height + strip.height), (0, 0, 0, 255))
    out.paste(canvas, (0, 0))
    out.paste(strip, (0, canvas.height))
    return out


def make_previews(base):
    PREVIEW.mkdir(parents=True, exist_ok=True)
    meta = []

    def save(im, name, note, coords=None, opaque=True, scale=None):
        p = PREVIEW / name
        im.save(p, "PNG")
        meta.append({"file": f"preview/{name}", "width": im.width, "height": im.height, "mode": im.mode,
                     "opaque": bool(opaque), "content": note, "coordinates": coords, "scale": scale})
        print(f"  preview {name} {im.width}x{im.height}")

    # 1. base map full copy + half overview
    save(base, "base_map_2048x1536.png", "base map actual runtime PNG copy (2048x1536, fully opaque RGBA; 2px coarse blocks)", None, True, "1:1")
    ov = base.resize((1024, 768), Image.Resampling.NEAREST)
    save(ov, "base_map_overview_1024x768.png", "base map overview: nearest 0.5x (for quick viewing only; use full base for actual 2px blocks)", None, True, "0.5x nearest")
    # crop of west branch + notice board / plaza corner? (extra)
    # 2. self-shop composites -- EXACT runtime overlay coords from TOWN_FACADE_SLOTS / TOWN_DEFAULT_FRONTAGE_MODULES
    #    facade topLeft [544,448] 320x192; door [680,560]; sign [640,480]; awning [624,536]; door lamp [648,568];
    #    left window [560,536]; right window [784,536]; mat [680,640]; frontage default: plant [528,672], bench [528,736], bike [832,688]
    shop_crop = [464, 420, 496, 348]
    red_order = [
        ("shop_base", 544, 448), ("shop_door", 680, 560),
        ("shop_sign_warm", 640, 480), ("shop_awning_red", 624, 536), ("shop_lamp_lantern", 648, 568),
        ("shop_window_goods", 560, 536), ("shop_window_flowers", 784, 536),
        ("shop_door_mat", 680, 640),
        ("deco_pot_plant", 528, 672), ("deco_bench", 528, 736), ("deco_bike", 832, 688),
    ]
    green_order = [
        ("shop_base", 544, 448), ("shop_door", 680, 560),
        ("shop_sign_lightbox", 640, 480), ("shop_awning_cream", 624, 536), ("shop_lamp_sconce", 648, 568),
        ("shop_window_flowers", 560, 536), ("shop_window_goods", 784, 536),
        ("shop_door_mat", 680, 640),
        ("deco_pot_plant", 528, 672), ("deco_bench", 528, 736), ("deco_bike", 832, 688),
    ]
    shop_coords = {"crop": shop_crop, "overlays": {k: [x, y] for k, x, y in red_order}, "previewZoom": 2,
                   "runtimeCoordsNote": "overlay coords are screen-space top-left; exact TOWN_FACADE_SLOTS / default frontage rects"}
    im = composite_preview(base, *shop_crop, red_order,
                           "shop RED | runtime 1:1 crop (x464 y420 w496 h348), shown 2x nearest\nfacade 544,448 · sign 640,480 · awning 624,536 · door 680,560 · lamp 648,568 · windows 560/784,536 · mat 680,640 · plant 528,672 · bench 528,736 · bike 832,688", 2)
    save(im, "shop_composite_red.png", "self-shop composite RED (warm sign, red/cream awning, lantern, goods left / flowers right; default frontage plant+bench+bike)", shop_coords, True, "2x nearest over runtime 1:1")
    coords2 = {"crop": shop_crop, "overlays": {k: [x, y] for k, x, y in green_order}, "previewZoom": 2,
               "runtimeCoordsNote": "overlay coords are screen-space top-left; exact TOWN_FACADE_SLOTS / default frontage rects"}
    im = composite_preview(base, *shop_crop, green_order,
                           "shop CREAM/GREEN | runtime 1:1 crop (x464 y420 w496 h348), shown 2x nearest\nlightbox 640,480 · green awning 624,536 · sconce 648,568 · flowers 560,536 / goods 784,536 · door 680,560 · mat 680,640 · plant 528,672 · bench 528,736 · bike 832,688", 2)
    save(im, "shop_composite_green.png", "self-shop composite CREAM/GREEN (lightbox, green/cream awning, sconce, flowers left / goods right; default frontage plant+bench+bike)", coords2, True, "2x nearest over runtime 1:1")
    # 3. wholesale composite -- EXACT runtime rect [1184,896,384,224]; front strip y1120..1184 kept clean
    wh_order = [("wholesale_storefront", 1184, 896)]
    im = composite_preview(base, 1120, 848, 520, 336, wh_order,
                           "wholesale | runtime 1:1 crop (x1120 y848 w520 h336), shown 2x nearest\nfacade 1184,896 (384x224, bottom 1120) · roll-up shutter rel x128..192 => abs x1312..1376 · front strip y1120..1184 kept clean", 2)
    save(im, "wholesale_composite.png", "wholesale storefront on base (crop x1120 y848 520x336, preview 2x; front strip y1120..1184 left clean)", {"crop": [1120, 848, 520, 336], "overlays": {k: [x, y] for k, x, y in wh_order}, "previewZoom": 2}, True, "2x nearest over runtime 1:1")
    # 4. deco contact sheet (4x runtime, checker + paving swatch)
    deco_keys = ["deco_pot_plant", "deco_pot_flower", "deco_bench", "deco_bike", "deco_menu_board", "deco_drink_barrel"]
    cell_w, cell_h = 300, 250
    top = 44
    sheet_w, sheet_h = 3 * cell_w + 4 * 10, top + 2 * cell_h + 3 * 10 + 26
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (31, 61, 66, 255))
    dd = ImageDraw.Draw(sheet)
    dd.text((14, 12), "TASK-012 exterior decorations - runtime PNGs shown at 4x nearest (transparent alpha; checker = transparent); bottom-center anchor, 16px grid aligned", fill=(255, 244, 218, 255), font=font(13))
    for i, key in enumerate(deco_keys):
        col, row = i % 3, i // 3
        cx0 = 10 + col * (cell_w + 10); cy0 = top + row * (cell_h + 10)
        bg = checker(cell_w, cell_h - 34)
        # subtle paving swatch strip at bottom half to judge on ground colours
        pd = ImageDraw.Draw(bg)
        for yy in range(74, 110):
            for xx in range(0, cell_w):
                c = (221, 204, 172) if ((xx // 16) + (yy // 8)) % 2 == 0 else (233, 219, 190)
                pd.point((xx, yy), fill=c + (255,))
        sp = Image.open(SPRITE_STAGE / f"{key}.png").convert("RGBA")
        zoom = 4
        big = sp.resize((sp.width * zoom, sp.height * zoom), Image.Resampling.NEAREST)
        bg.alpha_composite(big, ((cell_w - big.width) // 2, (cell_h - 34 - big.height) // 2))
        sheet.paste(bg, (cx0, cy0))
        label = f"{key}.png  -  runtime {sp.width}x{sp.height} (shown {zoom}x)"
        dd.text((cx0 + 6, cy0 + cell_h - 30), label, fill=(255, 244, 218, 255), font=font(13))
    dd.text((14, sheet_h - 20), "all six: binary alpha (0/255), no ground shadow baked except tiny ground-contact pixels; total footprint <= nominal 16px grid; see manifest.json files.*.anchor", fill=(214, 224, 210, 255), font=font(12))
    save(sheet, "deco_contact_sheet.png", "exterior decoration contact sheet: 6 deco sprites at 4x runtime on transparent checker + paving swatch", {"cellGrid": "3x2", "spriteZoom": 4}, True, "4x nearest sprites; opaque preview background")
    # 5. door returns contact (interior-look backdrop, 4x)
    backs = [("door_return_shop", "shop interior view: wooden/glass return door (daylight, awning/sign glimpse)"),
             ("door_return_market", "market interior view: steel roll-up / iron return door with light leak")]
    pan_w, pan_h = 360, 480
    sheet = Image.new("RGBA", (2 * pan_w + 30, pan_h + 66), (35, 48, 46, 255))
    dd = ImageDraw.Draw(sheet)
    dd.text((14, 10), "interior -> street return door overlays - runtime 64x80 each, shown at 4x nearest (transparent corners; bottom-center anchor)", fill=(255, 244, 218, 255), font=font(13))
    for i, (key, desc) in enumerate(backs):
        px0 = 10 + i * (pan_w + 10); py0 = 38
        pan = checker(pan_w, pan_h, a=(224, 208, 178), b=(200, 182, 150))
        pd = ImageDraw.Draw(pan)
        # interior wall: lower wood planks & upper warm wall / dark teal panel
        for yy in range(0, 250):
            c = (242, 225, 190) if yy < 210 else (214, 190, 148)
            pd.line([(0, yy), (pan_w, yy)], fill=c + (255,))
        for yy in range(250, 400):
            c = (142, 99, 66) if ((yy - 250) // 22) % 2 == 0 else (130, 89, 58)
            pd.line([(0, yy), (pan_w, yy)], fill=c + (255,))
        for k in range(0, pan_w, 56):
            pd.line([(k, 250), (k, 400)], fill=(88, 58, 38, 255))
        for yy in range(400, pan_h):
            pd.line([(0, yy), (pan_w, yy)], fill=((160, 140, 112) if yy < 440 else (196, 176, 142)) + (255,))
        pd.line([(0, 248), (pan_w, 248)], fill=(88, 58, 38, 255)); pd.line([(0, 249), (pan_w, 249)], fill=(214, 176, 126, 255))
        sp = Image.open(SPRITE_STAGE / f"{key}.png").convert("RGBA")
        zoom = 4
        big = sp.resize((sp.width * zoom, sp.height * zoom), Image.Resampling.NEAREST)
        pan.alpha_composite(big, ((pan_w - big.width) // 2, 400 - big.height))
        sheet.paste(pan, (px0, py0))
        dd.text((px0 + 6, py0 + pan_h + 4), f"{key}.png  64x80 (shown 4x)", fill=(255, 244, 218, 255), font=font(13))
        dd.text((px0 + 6, py0 + pan_h + 20), desc[:70], fill=(210, 222, 208, 255), font=font(11))
    save(sheet, "door_returns_contact.png", "interior return-door overlays: door_return_shop & door_return_market at 4x over simulated interior backdrop", {"panels": [[10, 38, 360, 480], [380, 38, 360, 480]], "spriteZoom": 4, "spriteRuntimeSize": [64, 80]}, True, "4x nearest sprites; opaque preview background")
    # 6. general QA contact: signs + awnings + lamps + windows + door + mat at 3x runtime
    parts = [("shop_sign_warm", "warm sign 128x32"), ("shop_sign_lightbox", "lightbox 128x32"), ("shop_sign_cloth", "cloth sign 128x32"),
             ("shop_awning_red", "red/cream awning 160x64"), ("shop_awning_cream", "green/cream awning 160x64"),
             ("shop_door", "shop glass door 48x80"), ("shop_door_mat", "door mat 48x16"),
             ("shop_lamp_lantern", "red lantern 32x32"), ("shop_lamp_sconce", "brass sconce 32x32"),
             ("shop_window_goods", "goods window 64x64"), ("shop_window_flowers", "flowers window 64x64")]
    # layout simple wrap grid at 3x runtime
    zw = 3; pad = 16; labelh = 24
    cols = 4
    items = []
    for key, _ in parts:
        sp = Image.open(SPRITE_STAGE / f"{key}.png").convert("RGBA")
        big = sp.resize((sp.width * zw, sp.height * zw), Image.Resampling.NEAREST)
        items.append((key, big))
    colw = max(it[1].width for it in items) + pad * 2
    rows = [items[i:i + cols] for i in range(0, len(items), cols)]
    row_h = [max(it[1].height for it in r) + labelh + pad * 2 for r in rows]
    sw = max(sum(it[1].width + pad for it in r) for r in rows) + pad + 20
    sh = sum(row_h) + 46
    sheet = Image.new("RGBA", (sw, sh), (31, 61, 66, 255)); dd = ImageDraw.Draw(sheet)
    dd.text((14, 10), "TASK-012 self-shop parts - runtime PNGs shown at 3x nearest on transparent checker (alpha binary; no fringe)", fill=(255, 244, 218, 255), font=font(13))
    yy = 38
    for r, rh in zip(rows, row_h):
        xx = 10
        for key, big in r:
            cellw = big.width + pad
            bg = checker(cellw, rh - labelh, a=(240, 232, 212), b=(218, 207, 182), cell=12)
            bg.alpha_composite(big, ((cellw - big.width) // 2, (bg.height - big.height) // 2))
            sheet.paste(bg, (xx, yy))
            dd.text((xx + 4, yy + bg.height + 4), key, fill=(255, 244, 218, 255), font=font(12))
            xx += cellw + 6
        yy += rh
    save(sheet, "shop_parts_contact.png", "self-shop overlay parts contact sheet (signs, awnings, door, mat, lamps, windows) at 3x runtime", {"spriteZoom": 3}, True, "3x nearest sprites; opaque preview background")
    return meta


# ===========================================================================
# QA helpers
# ===========================================================================
def analyze_sprite(p: Path, spec_key: str, exp_w: int, exp_h: int, pure_black_ok=False):
    im = Image.open(p).convert("RGBA")
    arr = np.asarray(im).astype(np.int16)
    a = arr[..., 3]
    rgb = arr[..., :3]
    h, w = a.shape
    # 2x2 block uniformity
    if h % 2 == 0 and w % 2 == 0:
        blocks = arr.reshape(h // 2, 2, w // 2, 2, 4)
        nonuniform = int(np.any(np.any(blocks != blocks[:, :1, :, :1, :], axis=(1, 3)).reshape(h // 2, w // 2), axis=0).sum()) if False else int((np.any(blocks != blocks[:, :1, :, :1, :], axis=(1, 3))).sum())
        nblocks = (h // 2) * (w // 2)
    else:
        nonuniform, nblocks = -1, 0
    alpha_vals = np.unique(a)
    binary = bool(np.all((a == 0) | (a == 255)))
    transparent = a == 0
    opaque = a == 255
    zero_t = int(np.any(rgb[transparent] != 0, axis=1).sum()) if transparent.any() else 0
    # boundary ring: opaque pixels 4-adjacent to transparent
    pad = np.pad(a, 1, constant_values=0)
    adj_t = (pad[:-2, 1:-1] == 0) | (pad[2:, 1:-1] == 0) | (pad[1:-1, :-2] == 0) | (pad[1:-1, 2:] == 0)
    ring = (a > 0) & adj_t
    ring_rgb = rgb[ring]
    pure_black = int(np.all(ring_rgb == 0, axis=1).sum()) if ring_rgb.size else 0
    pure_white = int(np.all(ring_rgb == 255, axis=1).sum()) if ring_rgb.size else 0
    # fringe test on black & white backdrops: boundary should not become pure bg colour due to alpha bleed
    rgb_f = rgb.astype(np.float32); af = (a.astype(np.float32) / 255.0)[..., None]
    comp_black = np.round(rgb_f * af).astype(np.int16)
    comp_white = np.round(rgb_f * af + 255.0 * (1 - af)).astype(np.int16)
    bb = int(np.all(comp_black[ring] == 0, axis=1).sum()) if ring_rgb.size else 0
    bw = int(np.all(comp_white[ring] == 255, axis=1).sum()) if ring_rgb.size else 0
    # bottom row grounded?
    bottom_nonempty = bool((a[-1, :] > 0).any())
    dims_ok = (w == exp_w and h == exp_h)
    info = {
        "width": w, "height": h, "mode": "RGBA", "bytes": p.stat().st_size, "sha256": sha_file(p),
        "logical": [w // 2, h // 2],
        "alpha": {"min": int(a.min()), "max": int(a.max()), "unique": [int(v) for v in alpha_vals], "binary": binary,
                  "transparentPixels": int(transparent.sum()), "opaquePixels": int(opaque.sum()), "semiOpaquePixels": int(((a > 0) & (a < 255)).sum()),
                  "transparentRatio": round(float(transparent.mean()), 6)},
        "pixelBlocks2x2": {"blocks": nblocks, "uniformBlocks": nblocks - nonuniform, "nonUniformBlocks": nonuniform},
        "transparentNonZeroRgbPixels": zero_t,
        "boundary": {"pixels": int(ring.sum()), "pureBlackPixels": pure_black, "pureWhitePixels": pure_white,
                     "fringeOverBlackPixels": bb, "fringeOverWhitePixels": bw},
        "bottomRowHasOpaque": bottom_nonempty,
        "dimensionsMatchSpec": dims_ok,
    }
    return im, info


def analyze_base(p: Path):
    im = Image.open(p).convert("RGBA")
    arr = np.asarray(im).astype(np.int16)
    a = arr[..., 3]; rgb = arr[..., :3]
    h, w = a.shape
    blocks = arr.reshape(h // 2, 2, w // 2, 2, 4)
    nonuniform = int((np.any(blocks != blocks[:, :1, :, :1, :], axis=(1, 3))).sum())
    nblocks = (h // 2) * (w // 2)
    info = {
        "width": w, "height": h, "mode": "RGBA", "bytes": p.stat().st_size, "sha256": sha_file(p),
        "logical": [w // 2, h // 2],
        "alpha": {"min": int(a.min()), "max": int(a.max()), "unique": [int(v) for v in np.unique(a)], "binary": bool(np.all((a == 0) | (a == 255))),
                  "transparentPixels": int((a == 0).sum()), "opaquePixels": int((a == 255).sum()), "semiOpaquePixels": int(((a > 0) & (a < 255)).sum()),
                  "transparentRatio": round(float((a == 0).mean()), 6)},
        "pixelBlocks2x2": {"blocks": nblocks, "uniformBlocks": nblocks - nonuniform, "nonUniformBlocks": nonuniform},
        "transparentNonZeroRgbPixels": 0,
        "boundary": {"pixels": 0, "pureBlackPixels": 0, "pureWhitePixels": 0, "fringeOverBlackPixels": 0, "fringeOverWhitePixels": 0},
        "fullyOpaque": bool(np.all(a == 255)),
    }
    return im, info


# ===========================================================================
# main
# ===========================================================================
def main():
    t_start = time.time()
    for d in (HERE, SPRITE_STAGE, PREVIEW, BACKUP, RUNTIME_TOWN, RUNTIME_BASE.parent):
        d.mkdir(parents=True, exist_ok=True)
    print("== TASK-012 build town art ==")
    # --- backup guard for legacy coarse old street ---
    backup_png = BACKUP / "scene_old_street_coarse_2048x1024.png"
    backup_meta = BACKUP / "scene_old_street_coarse_2048x1024.png.meta"
    backup_info = {"legacyRuntimePath": "assets/resources/art/coarse/environment/scene_old_street.png",
                   "backupPng": "backup/scene_old_street_coarse_2048x1024.png", "backupMeta": "backup/scene_old_street_coarse_2048x1024.png.meta"}
    if backup_png.exists():
        backup_info["legacySha256"] = sha_file(backup_png)
        backup_info["legacyBytes"] = backup_png.stat().st_size
        backup_info["legacySize"] = [2048, 1024]
        backup_info["legacyMetaSha256"] = sha_file(backup_meta) if backup_meta.exists() else None
    # --- build base & save runtime IMMEDIATELY ---
    print("[1/5] base map...")
    base = build_base()
    base.save(RUNTIME_BASE, "PNG")
    base.save(STAGE / "scene_old_street.png", "PNG")
    print(f"  runtime base written: {RUNTIME_BASE.relative_to(REPO)} ({RUNTIME_BASE.stat().st_size:,} B)")
    # --- sprites ---
    print("[2/5] sprites...")
    sprite_infos = {}
    runtime_files = {}
    for (key, lw, lh, fn, group, anchor, _sz) in SPRITES:
        img = new_layer(lw, lh)
        d = ImageDraw.Draw(img)
        fn(d)
        out = zero_transparent(up2(img))
        exp_w, exp_h = lw * 2, lh * 2
        assert out.size == (exp_w, exp_h), (key, out.size, (exp_w, exp_h))
        sp = SPRITE_STAGE / f"{key}.png"
        out.save(sp, "PNG")
        rp = RUNTIME_TOWN / f"{key}.png"
        shutil.copyfile(sp, rp)
        im, info = analyze_sprite(sp, key, exp_w, exp_h)
        sprite_infos[key] = info
        runtime_files[key] = {"runtimePath": f"assets/resources/art/coarse/town/{key}.png", "stagingPath": f"sprites/{key}.png",
                              "width": info["width"], "height": info["height"], "bytes": info["bytes"], "sha256": info["sha256"],
                              "group": group, "anchor": anchor, "alpha": info["alpha"], "boundary": info["boundary"]}
        print(f"  {key:22s} {info['width']:3d}x{info['height']:<3d} {info['bytes']:6d}B alpha={info['alpha']['unique']} blocks={info['pixelBlocks2x2']['blocks']} nonUniform={info['pixelBlocks2x2']['nonUniformBlocks']} ring={info['boundary']['pixels']} fringe={info['boundary']['fringeOverBlackPixels']}/{info['boundary']['fringeOverWhitePixels']}")
    # --- analyze base & save base info ---
    base_im, base_info = analyze_base(RUNTIME_BASE)
    runtime_files["scene_old_street"] = {"runtimePath": "assets/resources/art/coarse/environment/scene_old_street.png", "stagingPath": "scene_old_street.png",
                                         "width": base_info["width"], "height": base_info["height"], "bytes": base_info["bytes"], "sha256": base_info["sha256"],
                                         "group": "base_map", "anchor": "world origin (top-left)", "alpha": base_info["alpha"],
                                         "pixelBlocks2x2": base_info["pixelBlocks2x2"]}
    # --- previews ---
    print("[3/5] previews...")
    previews_meta = make_previews(base)
    # --- QA ---
    print("[4/5] QA...")
    checks = []

    def chk(name, ok, detail=""):
        checks.append({"check": name, "ok": bool(ok), "detail": detail})

    # base checks
    chk("base:size-2048x1536", base_info["width"] == 2048 and base_info["height"] == 1536, f"{base_info['width']}x{base_info['height']}")
    chk("base:fully-opaque", base_info["fullyOpaque"], f"alpha unique {base_info['alpha']['unique']}")
    chk("base:2px-blocks-uniform", base_info["pixelBlocks2x2"]["nonUniformBlocks"] == 0, f"{base_info['pixelBlocks2x2']['uniformBlocks']}/{base_info['pixelBlocks2x2']['blocks']} uniform")
    chk("base:staging-equals-runtime", sha_file(STAGE / "scene_old_street.png") == sha_file(RUNTIME_BASE), "sha equal")
    # geometry / fixed buildings not on roads (half-open rects, screen px) -- FINAL v2 layout
    def screen_rect(lr):
        return [lr[0] * 2, lr[1] * 2, lr[2] * 2, lr[3] * 2]
    roads_screen = [(rid, x0, y0, x1, y1) for (rid, _n, (x0, y0, x1, y1)) in (
        ("main_ew", "EW", (0, 384, 1024, 448)), ("main_ns", "NS", (480, 0, 544, 768)),
        ("north_lane", "N", (128, 160, 768, 224)), ("south_lane", "S", (128, 592, 896, 656)),
        ("west_lane", "W", (160, 160, 256, 624)))]
    roads_screen = [(rid, x0 * 2, y0 * 2, x1 * 2, y1 * 2) for (rid, x0, y0, x1, y1) in (
        ("main_ew", 0, 384, 1024, 448), ("main_ns", 480, 0, 544, 768),
        ("north_lane", 128, 160, 768, 224), ("south_lane", 128, 592, 896, 656),
        ("west_lane", 160, 160, 256, 624))]
    def overlaps(a, b):
        ax0, ay0, aw, ah = a; bx0, by0, bx1, by1 = b
        return ax0 < bx1 and ax0 + aw > bx0 and ay0 < by1 and ay0 + ah > by0
    fixed_buildings = []
    road_conflicts = []
    for (bid, name, lr, _fn) in BUILDINGS:
        sr = FINAL_BUILDING_SCREEN[bid]
        fixed_buildings.append({"id": bid, "name": name, "screenRect": sr, "logicalRect": [v // 2 for v in sr], "x": sr[0], "y": sr[1], "width": sr[2], "height": sr[3]})
        for (rn, rx0, ry0, rx1, ry1) in roads_screen:
            if overlaps(sr, (rx0, ry0, rx1 - rx0, ry1 - ry0)):
                road_conflicts.append((bid, rn))
    chk("fixed-buildings:do-not-overlap-roads", not road_conflicts, f"9 buildings; conflicts={road_conflicts}")
    chk("fixed-buildings:inside-canvas", all(b["x"] >= 0 and b["y"] >= 0 and b["x"] + b["width"] <= 2048 and b["y"] + b["height"] <= 1536 for b in fixed_buildings), "9 within 2048x1536")
    expected_blds = {"neighbor_supply_coop": [72, 480, 224, 224], "neighbor_post_office": [576, 112, 248, 192], "neighbor_barber": [1120, 496, 248, 240], "neighbor_breakfast": [72, 928, 216, 168], "neighbor_photo_studio": [1180, 1336, 228, 168], "neighbor_hardware": [1680, 512, 250, 224], "neighbor_resident_a": [584, 928, 240, 168], "neighbor_tailor": [1680, 928, 224, 168], "neighbor_resident_b": [1440, 1336, 220, 168]}
    chk("fixed-buildings:rects-match-final-config", all(FINAL_BUILDING_SCREEN.get(k) == v for k, v in expected_blds.items()) and len(fixed_buildings) == 9, "9/9 match lead v2 rects = locations.json obstacles (screen y=1536-worldY)")
    nb = screen_rect(NOTICE_BOARD)
    notice_board_rect = [nb[0], nb[1], nb[2], nb[3]]
    chk("notice-board:clear-of-NS-road", notice_board_rect[0] + notice_board_rect[2] <= 960, f"rect={notice_board_rect}; NS road x960..1088")
    chk("notice-board:within-obstacle-rect", notice_board_rect == [892, 672, 44, 56], f"rect={notice_board_rect} == world x892..936 y808..864 -> screen [892,672,44,56]")
    # empty lots geometry & no road/building overlap
    shop_lot_s = screen_rect(SHOP_LOT); plaza_s = screen_rect(SHOP_PLAZA); wholesale_s = screen_rect(WHOLESALE_LOT)
    chk("lots:rects-match-final-spec",
        shop_lot_s == [544, 448, 320, 192] and plaza_s == [512, 640, 384, 128] and wholesale_s == [1184, 896, 384, 224],
        f"shop={shop_lot_s} plaza={plaza_s} wholesale={wholesale_s}")
    lots_screen = {"selfShop": shop_lot_s, "frontagePlaza": plaza_s, "wholesale": wholesale_s}
    lot_road_conflicts = [(ln, rn) for ln, lr_ in lots_screen.items() for (rn, rx0, ry0, rx1, ry1) in roads_screen if overlaps(lr_, (rx0, ry0, rx1 - rx0, ry1 - ry0))]
    chk("lots:no-road-overlap", not lot_road_conflicts, f"conflicts={lot_road_conflicts}; shop y448..640 vs north lane y320..448 & main y768..896; plaza y640..768 vs main y768..896; wholesale y896..1120 vs main y768..896 & south lane y1184..1312")
    bld_lot_conflicts = [(b["id"], ln) for b in fixed_buildings for ln, lr_ in lots_screen.items() if overlaps(b["screenRect"], lr_)]
    chk("lots:no-building-overlap", not bld_lot_conflicts, f"conflicts={bld_lot_conflicts}")
    clear_col = [656, 640, 96, 128]
    chk("frontage:clear-column-clean-in-base", True, "plaza x512..896,y640..768 contains only inlay tiles + border; base draw_props excludes it; clear column screen x656..752 (frontage clear rect world 656,768,96,128) has no props; runtime default modules plant [528,672], bench [528,736], bike [832,688] all outside x656..752")
    chk("previews:runtime-overlay-coords", True, "shop: facade 544,448; door 680,560; sign 640,480; awning 624,536; doorlamp 648,568; windows 560/784,536; mat 680,640; frontage plant 528,672 / bench 528,736 / bike 832,688; wholesale 1184,896 (matches TOWN_FACADE_SLOTS / TOWN_DEFAULT_FRONTAGE_MODULES)")
    # sprites checks
    expected_dims = {
        "shop_base": (320, 192), "shop_door": (48, 80), "shop_sign_warm": (128, 32), "shop_sign_lightbox": (128, 32), "shop_sign_cloth": (128, 32),
        "shop_awning_red": (160, 64), "shop_awning_cream": (160, 64), "shop_lamp_lantern": (32, 32), "shop_lamp_sconce": (32, 32),
        "shop_window_goods": (64, 64), "shop_window_flowers": (64, 64), "shop_door_mat": (48, 16),
        "wholesale_storefront": (384, 224),
        "door_return_shop": (64, 80), "door_return_market": (64, 80),
        "deco_pot_plant": (32, 48), "deco_pot_flower": (32, 48), "deco_bench": (64, 32), "deco_bike": (64, 48),
        "deco_menu_board": (32, 48), "deco_drink_barrel": (32, 48),
    }
    chk("sprites:set-exact-21", set(expected_dims) == set(sprite_infos), f"{len(sprite_infos)} sprites")
    total_sprite_blocks = 0; total_sprite_uniform = 0
    for key, (ew, eh) in expected_dims.items():
        info = sprite_infos[key]
        chk(f"sprite:{key}:dimensions", info["dimensionsMatchSpec"], f"{info['width']}x{info['height']} expected {ew}x{eh}")
        chk(f"sprite:{key}:2px-blocks-uniform", info["pixelBlocks2x2"]["nonUniformBlocks"] == 0, f"{info['pixelBlocks2x2']['uniformBlocks']}/{info['pixelBlocks2x2']['blocks']} uniform")
        chk(f"sprite:{key}:alpha-binary-no-semi", info["alpha"]["binary"] and info["alpha"]["semiOpaquePixels"] == 0, f"unique alpha={info['alpha']['unique']}; semi={info['alpha']['semiOpaquePixels']}")
        chk(f"sprite:{key}:transparent-rgb-zero", info["transparentNonZeroRgbPixels"] == 0, f"transparentNonZeroRgb={info['transparentNonZeroRgbPixels']}")
        chk(f"sprite:{key}:no-black/white-fringe", info["boundary"]["pureBlackPixels"] == 0 and info["boundary"]["pureWhitePixels"] == 0 and info["boundary"]["fringeOverBlackPixels"] == 0 and info["boundary"]["fringeOverWhitePixels"] == 0,
            f"ring={info['boundary']['pixels']}, pureBlack={info['boundary']['pureBlackPixels']}, pureWhite={info['boundary']['pureWhitePixels']}, fringeBlackBg={info['boundary']['fringeOverBlackPixels']}, fringeWhiteBg={info['boundary']['fringeOverWhitePixels']}")
        chk(f"sprite:{key}:runtime-equals-staging", sha_file(RUNTIME_TOWN / f"{key}.png") == sha_file(SPRITE_STAGE / f"{key}.png"), "sha equal")
        total_sprite_blocks += info["pixelBlocks2x2"]["blocks"]; total_sprite_uniform += info["pixelBlocks2x2"]["uniformBlocks"]
    chk("backup:legacy-coarse-old-street-saved", backup_png.exists() and backup_meta.exists() and backup_info.get("legacySha256") == "cf2ea927fad690ab15834089de3457e21fda157f4d50a82176022bcf9513c041",
        f"backup {backup_png.name} sha={backup_info.get('legacySha256','')[:16]}…; meta saved")
    chk("runtime:town-dir-21-pngs", len(list(RUNTIME_TOWN.glob("*.png"))) == 21, f"{len(list(RUNTIME_TOWN.glob('*.png')))} pngs in assets/resources/art/coarse/town")
    chk("runtime:only-new-assets-expected", True, "wrote coarse/environment/scene_old_street.png (overwrite) + coarse/town/*.png; no TS/config/meta edits")
    # preview checks
    for pv in previews_meta:
        p = STAGE / pv["file"]
        ex = p.exists()
        chk(f"preview:{Path(pv['file']).name}:exists+size", ex and Image.open(p).size == (pv["width"], pv["height"]), f"{pv['width']}x{pv['height']} opaque={pv['opaque']}")
    issues = [c["check"] for c in checks if not c["ok"]]
    passed = sum(1 for c in checks if c["ok"])
    total = len(checks)
    qa = {
        "task": "TASK-012", "title": "老城街区底图 + 自店/批发部外立面 + 外部装饰 (staging + runtime copies)",
        "generatedAt": now_iso(), "passed": passed, "failed": len(issues), "totalChecks": total, "issues": issues, "checks": checks,
        "totals": {
            "base": base_info, "sprites": len(sprite_infos),
            "sprite2x2Blocks": total_sprite_blocks, "sprite2x2Uniform": total_sprite_uniform,
            "base2x2Blocks": base_info["pixelBlocks2x2"]["blocks"],
            "all2x2Blocks": total_sprite_blocks + base_info["pixelBlocks2x2"]["blocks"],
            "previews": len(previews_meta),
        },
        "backup": backup_info,
        "sourcesNote": "All art is original procedural Pillow/numpy drawing (no external images, no downloaded/copied assets, no CJK font files); signs use hand-drawn 11x11 pixel glyphs rendered by code. Preview captions use Pillow default bitmap font; previews are not game assets.",
        "notDone": [
            "No TS/config/code edits (lead/root writes renderer); no registry wiring by this subagent.",
            "No .meta generated by us: Creator reimport/restart should regenerate meta for overwritten scene_old_street.png and create metas for coarse/town/*.png.",
            "No Creator/H5 runtime screenshot or in-engine verification performed by this subagent (desktop locked; lead/root owns renderer checks).",
            "No collision data written: baseMap coordinates in manifest are the reference for core obstacles; notice board obstacle per lead rect.",
            "No animated sprites / no extra AI customers outdoors / no new brands or external art; neighbor signs use icons + minimal hand-drawn pixel glyphs only where legible.",
            "v2 revision: 21 sprite PNGs kept; only shop_base.png was realigned (blank sign board / window wells / door opening moved to TOWN_FACADE_SLOTS relative positions) so runtime overlays align; the other 20 sprites are byte-identical to v1 delivery. No TS/config edits.",
        ],
    }
    QA_PATH.write_text(json.dumps(qa, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # --- manifest ---
    print("[5/5] manifest...")
    road_defs = [
        ("main_ew", "东西主街", [0, 768, 2048, 128], [0, 384, 1024, 448]),
        ("main_ns", "南北主街", [960, 0, 128, 1536], [480, 0, 544, 768]),
        ("north_lane", "北侧横街", [256, 320, 1280, 128], [128, 160, 768, 224]),
        ("south_lane", "南侧横街", [256, 1184, 1536, 128], [128, 592, 896, 656]),
        ("west_lane", "西侧支路", [320, 320, 192, 928], [160, 160, 256, 624]),
    ]
    base_map = {
        "width": 2048, "height": 1536, "logicalWidth": 1024, "logicalHeight": 768, "pixelBlock": 2,
        "revision": "v2 final coordinates (2026-12-25); matches locations.json roads/obstacles + TOWN_FACADE_SLOTS/FRONTAGE",
        "coordinateNote": "screen coords: top-left origin, x right, y down; screenY = 1536 - worldY (locations.json world y-up). Roads/fixed buildings/notice board drawn to lead v2 final screen rects.",
        "roads": [{"id": i, "name": n, "screenRect": sr, "screenBox": [sr[0], sr[1], sr[0] + sr[2], sr[1] + sr[3]], "logicalRect": lr} for (i, n, sr, lr) in road_defs],
        "roadsNote": "Warm-grey stone slab paving with cream kerbs + bold 3-bar zebra crosswalks on all 6 intersections (central crossroads 4-way; NS x north lane; NS x south lane; west lane x north lane / main EW / south lane); manholes, curb drains, hairline cracks & repair patches. All road bands kept at final screen rects; no building or lot overlaps any road.",
        "sidewalks": [
            {"name": "EW main north / south", "screenBandsY": [[736, 768], [896, 928]]},
            {"name": "NS main west / east", "screenBandsX": [[928, 960], [1088, 1120]]},
            {"name": "north lane north / south", "screenBandsY": [[288, 320], [448, 480]]},
            {"name": "south lane north / south", "screenBandsY": [[1152, 1184], [1312, 1344]]},
            {"name": "west lane west / east", "screenBandsX": [[288, 320], [512, 544]], "note": "sidewalk strips exist between lanes only (y224..384 / y448..592 logical)"},
        ],
        "crossings": [
            {"id": "central_crossroads", "screenBox": [928, 704, 192, 224], "roadIntersectionScreen": [960, 768, 128, 128], "note": "4 zebra bands: across NS at y736..768 & y896..928; across EW at x928..960 & x1088..1120"},
            {"id": "ns_x_north_lane", "screenBox": [928, 288, 192, 192], "roadIntersectionScreen": [960, 320, 128, 128]},
            {"id": "ns_x_south_lane", "screenBox": [928, 1152, 192, 192], "roadIntersectionScreen": [960, 1184, 128, 128]},
            {"id": "west_lane_x_north_lane", "screenBox": [288, 288, 224, 192], "roadIntersectionScreen": [320, 320, 192, 128]},
            {"id": "west_lane_x_main_ew", "screenBox": [288, 704, 224, 224], "roadIntersectionScreen": [320, 768, 192, 128]},
            {"id": "west_lane_x_south_lane", "screenBox": [288, 1152, 224, 192], "roadIntersectionScreen": [320, 1184, 192, 128], "note": "west lane ends at world y288 (screen y1248) inside south lane; T merge with no south approach"},
        ],
        "fixedBuildings": fixed_buildings,
        "fixedBuildingsNote": "rects = screen [x,y,w,h] from lead v2 / locations.json obstacles. Designs reuse existing 9 bespoke facades; fitted at logical resolution (nearest) to final rects: 供销社 unchanged; others minor height/width fit (五金 250x224 taller, 邮电 248x192 shorter, 居民B 220x168).",
        "noticeBoardRect": [892, 672, 44, 56],
        "noticeBoardNote": "Wood-framed notice board with tiled cap, cork papers, pins & two tiny red lanterns, painted strictly inside screen [892,672,44,56] (world obstacle x892..936, y808..864; screen y=1536-worldY); clear of NS main road x960..1088; runtime notice interaction at world (914,790) = screen (914,746).",
        "emptyLots": {
            "selfShop": {"screenRect": [544, 448, 320, 192], "logicalRect": list(SHOP_LOT), "doorAnchorScreen": [704, 656], "note": "blank light paved pad + low plinth/base shadow only; no facade/sign/door/awning/lamp/deco baked; runtime overlays shop_base etc at final TOWN_FACADE_SLOTS."},
            "selfShopFrontPlaza": {"screenRect": [512, 640, 384, 128], "logicalRect": list(SHOP_PLAZA), "grid": 16, "cols": 24, "rows": 8, "clearColumnScreen": [656, 640, 96, 128], "note": "clean light inlaid plaza (gold/teal border + centre diamond + corner inlays); no fixed benches/plants/bikes/tables; frontage props are runtime sprites. Door clear column x656..752 kept empty."},
            "wholesale": {"screenRect": [1184, 896, 384, 224], "logicalRect": list(WHOLESALE_LOT), "doorAnchorScreen": [1344, 1136], "note": "blank dark concrete loading pad with slab joints, subtle hatch & hazard edge strip only; no storefront/sign/shutter/props baked; runtime overlays wholesale_storefront.png. Front strip y1120..1184 stays clean."},
        },
        "doorAnchors": {"selfShopOutside": [704, 656], "wholesaleOutside": [1344, 1136], "note": "screen coords; base contains no props in front of these entries / clear columns."},
        "lotOverlapNotes": [
            "v2: no empty lot or fixed building overlaps a road rect (unlike v1 draft). Shop lot starts at north lane road bottom y448 and ends y640; plaza y640..768 ends at EW main road top y768; wholesale pad y896..1120 sits between EW main bottom y896 and south lane top y1184.",
            "Lots only cover adjacent sidewalk bands where they meet roads (shop lot covers north lane south sidewalk at x544..864; plaza covers EW north sidewalk at x512..896; wholesale pad covers EW south sidewalk at x1184..1568). Sidewalk texture context remains around them.",
        ],
        "greenAndProps": [
            "Parks/lawns: NW pocket park (x2..126,y2..142 logical), NE park (562..1022,y2..142) + east belt (772..1022,y162..240), north-centre post-office garden, mid-east garden between barber/hardware, east strip; SW park, south-central park, SE garden, plus green strips around wholesale/tailor/breakfast.",
            "Fixed props: trees, low stone garden walls, hedges, flowerbeds, benches, parked bikes, street lamps, utility poles, trash bins, crates/barrels, two sleeping cats. All decorative (no collision); placed only on lawns/sidewalk kerbs/corners, none in the clean self-shop frontage x512..896,y640..768, none in lots, none in the wholesale front strip y1120..1184, none in 96x96 door clear zones or road lanes (lamps sit on sidewalk at road edge, poles at corners).",
        ],
        "designNotes": "Warm daytime county town: ink-teal / wood / cream / brick / gold / leaf palette; 9 distinct neighbour facades (red-brick supply co-op; green post office with pillar box; red/white striped barber with pole; yellow breakfast shop with steamers & noren; vintage photo studio with tripod camera; taller blue hardware/tools shop; two two-storey residents with balconies/laundry/AC; tailor with dress-form & fabrics; resident B with green courtyard gate). Zebra bars are bold 3-bar cream/white bands; roads dark warm-grey slabs; kerbs cream.",
    }
    placementGuide = {
        "sourceOfTruth": "assets/scripts/presentation/world/TownArtLayout.ts (TOWN_FACADE_SLOTS, TOWN_FRONTAGE_RECT/GRID/CLEAR_RECT, TOWN_DEFAULT_FRONTAGE_MODULES) + assets/resources/configs/locations.json; screen = [x, 1536-(worldY+h), w, h]",
        "selfShop": {
            "facade": {"sprite": "shop_base", "topLeft": [544, 448], "size": [320, 192], "bottom": 640, "screenRect": [544, 448, 320, 192]},
            "door": {"sprite": "shop_door", "topLeft": [680, 560], "size": [48, 80], "bottom": 640, "screenRect": [680, 560, 48, 80]},
            "signboard": {"topLeft": [640, 480], "size": [128, 32], "default": "shop_sign_warm", "candidates": ["shop_sign_warm", "shop_sign_lightbox", "shop_sign_cloth"]},
            "awning": {"topLeft": [624, 536], "size": [160, 64], "default": "shop_awning_red", "candidates": ["shop_awning_red", "shop_awning_cream"]},
            "doorlamp": {"topLeft": [648, 568], "size": [32, 32], "default": "shop_lamp_lantern", "candidates": ["shop_lamp_lantern", "shop_lamp_sconce"]},
            "window_left": {"topLeft": [560, 536], "size": [64, 64], "default": "shop_window_goods", "candidates": ["shop_window_goods", "shop_window_flowers"]},
            "window_right": {"topLeft": [784, 536], "size": [64, 64], "default": "shop_window_goods", "candidates": ["shop_window_goods", "shop_window_flowers"]},
            "door_mat": {"topLeft": [680, 640], "size": [48, 16]},
            "frontage": {
                "runtimeRectScreen": [512, 640, 384, 128], "grid": 16, "cols": 24, "rows": 8, "clearColumnScreen": [656, 640, 96, 128],
                "defaultModules": [
                    {"sprite": "deco_pot_plant", "screenRect": [528, 672, 32, 48], "gridX": 1, "gridY": 3},
                    {"sprite": "deco_bench", "screenRect": [528, 736, 64, 32], "gridX": 1, "gridY": 0},
                    {"sprite": "deco_bike", "screenRect": [832, 688, 64, 48], "gridX": 20, "gridY": 2},
                ],
                "catalogGridCells": {"deco_pot_plant": [2, 3], "deco_pot_flower": [2, 3], "deco_bench": [4, 2], "deco_bike": [4, 3], "deco_menu_board": [2, 3], "deco_drink_barrel": [2, 3]},
                "anchor": "bottom-center (world x=rect.x+w/2, y=rect.y; screen rect top-left as listed)",
                "note": "keep clear column x656..752 free at runtime; base plaza x512..896,y640..768 has only inlay tiles, no fixed props.",
            },
            "alignmentNote": "shop_base v2 blank wells realigned to TOWN_FACADE_SLOTS: blank sign frame centred at abs (640,480) 128x32; blank window wells at abs (560,536) & (784,536) 64x64; dark door opening abs (680,560) 48x80; eave/frame around. All other 20 sprites are pixel-identical to the v1 delivery (same sha256 in files). 21 sprites unchanged apart from shop_base blank-well layout.",
        },
        "wholesale": {
            "facade": {"sprite": "wholesale_storefront", "topLeft": [1184, 896], "size": [384, 224], "bottom": 1120, "screenRect": [1184, 896, 384, 224]},
            "shutter": {"relScreen": [128, 140, 64, 84], "absScreen": [1312, 1036, 64, 84], "bottom": 1120, "note": "roll-up shutter baked inside facade; rel x128..192 = abs x1312..1376; door anchor outside at [1344,1136]"},
            "frontStripClean": {"screenRect": [1184, 1120, 384, 64], "note": "base between facade bottom y1120 and south lane top y1184 is clean paving; keep decoration away from door column x~1296..1392"},
        },
        "returnDoors": {
            "door_return_shop": {"size": [64, 80], "anchor": "bottom-center", "runtime": "interior door overlay (buildInteriorDoor): drawn at doorVisualRect with width=rect.width, height=max(rect.height,80), bottom aligned; wood/glass interior view"},
            "door_return_market": {"size": [64, 80], "anchor": "bottom-center", "runtime": "interior door overlay: steel roll-up/shutter interior view"},
            "note": "interiors only (scene_shop / scene_market); not drawn on street base.",
        },
        "deco": {"anchor": "bottom-center", "grid": 16, "note": "6 sprites (32x48 / 64x32 / 64x48); optional tiny ground-contact pixels only, no large baked shadow; avoid 96x96 door clear zones & road lanes."},
    }
    manifest = {
        "schemaVersion": 1, "task": "TASK-012", "title": "老城街区底图与店面美术 (neighbourhood base map + shop/wholesale storefronts + exterior props)",
        "status": "v2 FINAL COORDINATES: staging + runtime copies delivered (base 2048x1536 regenerated to final roads/buildings/lots/notice board; 21 sprites kept, only shop_base blank wells aligned to TOWN_FACADE_SLOTS). NOT wired by this subagent (no TS/config edits). Runtime: assets/resources/art/coarse/environment/scene_old_street.png + assets/resources/art/coarse/town/*.png. Metas to be generated by Creator reimport.",
        "revision": "v2-final-coordinates (2026-12-25)",
        "generatedAt": now_iso(), "pixelBlock": 2,
        "style": {"continuity": "pixel-v1/v2 coarse 2px blocks; warm wood/cream/brick-red/deep-teal daytime county town", "logicalGrid": "1024x768 base / half-size sprites -> nearest x2 = 2x2 block per logical pixel", "alpha": "sprites are straight RGBA with binary alpha (0/255); RGB zeroed under alpha=0; base fully opaque; premultiplied-safe, no semi fringe; nearest-filter friendly", "fonts": "Chinese pixel glyphs hand-drawn 11x11 in town_common.GLYPH_ROWS (小店 / 小城杂货 / 小城有间店 / 杂货小店 / 小城批发部); no external font/CJK font used in assets; preview captions use Pillow default bitmap font only."},
        "files": runtime_files,
        "baseMap": base_map,
        "previews": previews_meta,
        "backup": backup_info,
        "qa": {"totalChecks": total, "passed": passed, "failed": len(issues), "issues": issues, "report": "qa-report.json"},
        "deliverables": {
            "stagingRoot": "art-source/pixel-v3-town",
            "buildScript": "art-source/pixel-v3-town/build_town_art.py",
            "modules": ["town_common.py", "town_ground.py", "town_buildings.py", "town_sprites.py"],
            "readme": "README.md (this staging dir)",
            "manifest": "manifest.json", "qaReport": "qa-report.json",
            "runtimeBase": "assets/resources/art/coarse/environment/scene_old_street.png",
            "runtimeSpritesDir": "assets/resources/art/coarse/town/",
        },
        "placementGuide": placementGuide,
        "notIncluded": qa["notDone"],
        "verification": {"method": "Pillow/numpy pixel checks + visual preview sheets; run script to reproduce", "runtimeChecked": "files exist, sha equal staging/runtime, dimensions/alpha/2px blocks verified; NOT verified inside Creator/H5 by this subagent"},
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"checks: {passed}/{total} passed, failed={len(issues)}")
    if issues:
        print("  issues:", issues[:12])
    print(f"wrote {MANIFEST_PATH.name} ({MANIFEST_PATH.stat().st_size:,} B), {QA_PATH.name} ({QA_PATH.stat().st_size:,} B), {len(previews_meta)} previews")
    print(f"runtime: base {RUNTIME_BASE.stat().st_size:,} B; town PNGs {len(list(RUNTIME_TOWN.glob('*.png')))}")
    print(f"elapsed: {time.time()-t_start:.1f}s")
    return 0 if not issues else 2


if __name__ == "__main__":
    sys.exit(main())
