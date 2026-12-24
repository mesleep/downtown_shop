"""TASK-012 town art - shared palette, drawing helpers and tiny pixel-CJK glyphs.

Coarse-pixel (2px block) art: all masters are drawn at logical 1024x768 (base) /
half-size sprite grids with 1px logical = 2x2 output pixels (nearest x2).
Warm county-town palette continued from pixel-v1 (ink teal, wood, brick, gold, leaf, teal).
Original procedural drawing only; no external images/fonts.
"""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw


def C(h: str, a: int = 255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


# ---------------------------------------------------------------------------
# palette (pixel-v1 family + a few town mixes)
# ---------------------------------------------------------------------------
P = {
    "ink": C("#263638"), "ink_soft": C("#34494A"), "ink_light": C("#4C6461"),
    "white": C("#FFF9EC"), "cream": C("#FFF1D6"), "cream_mid": C("#F6E3BE"),
    "cream_dark": C("#E8CFA3"), "cream_shadow": C("#D3B482"), "parchment": C("#F9EBCF"),
    "wood_hi": C("#E4B57E"), "wood_light": C("#CF9A64"), "wood": C("#B57F4F"),
    "wood_mid": C("#96653E"), "wood_dark": C("#754D31"), "wood_deep": C("#533727"),
    "wood_shadow": C("#3E2B22"),
    "brick_hi": C("#E79676"), "brick_light": C("#D67D61"), "brick": C("#BE634C"),
    "brick_mid": C("#A24E3D"), "brick_dark": C("#833D33"), "brick_deep": C("#622E2A"),
    "lantern": C("#E96D40"), "lantern_hi": C("#FFAE63"), "lantern_dark": C("#B7472E"),
    "gold_hi": C("#FFEFB5"), "gold_light": C("#FAD986"), "gold": C("#EFBF60"),
    "gold_mid": C("#D49E44"), "gold_dark": C("#A97A36"), "amber": C("#E3913E"),
    "amber_dark": C("#B86D2D"),
    "leaf_hi": C("#D5E6A8"), "leaf_light": C("#B2CF8C"), "leaf": C("#8DB070"),
    "leaf_mid": C("#6D925D"), "leaf_dark": C("#50744E"), "leaf_deep": C("#375541"),
    "teal_hi": C("#9FD9CE"), "teal_light": C("#72C4B8"), "teal": C("#4FA79C"),
    "teal_mid": C("#3A8782"), "teal_dark": C("#2D6B6C"), "teal_deep": C("#225157"),
    "teal_ink": C("#1B4049"),
    "sky_hi": C("#E6F3F3"), "sky_light": C("#C9E7E9"), "sky": C("#A8D7DC"),
    "sky_mid": C("#80BEC9"), "sky_dark": C("#5E9DAC"), "blue": C("#45869E"),
    "blue_dark": C("#32667F"), "indigo": C("#4E5683"), "indigo_dark": C("#383F63"),
    "water": C("#74BBD1"), "water_hi": C("#B6E5EC"), "water_dark": C("#4D8FA8"),
    "stone_hi": C("#E5DBC7"), "stone_light": C("#D0C5AE"), "stone": C("#B8AD97"),
    "stone_mid": C("#9C9280"), "stone_dark": C("#7E786D"), "stone_deep": C("#5F615B"),
    "paver_hi": C("#DAC8AD"), "paver": C("#C1AC8B"), "paver_mid": C("#A69276"),
    "paver_dark": C("#887660"),
    "brickstone_hi": C("#E0BC9E"), "brickstone": C("#C59B7C"), "brickstone_mid": C("#A47C60"),
    "brickstone_dark": C("#83634F"),
    "slate_hi": C("#E0E4D6"), "slate_light": C("#C4CDC1"), "slate": C("#A6B2A9"),
    "slate_mid": C("#879791"), "slate_dark": C("#687A76"), "slate_deep": C("#4B5E5C"),
    "mud_hi": C("#DBC196"), "mud": C("#C2A67B"), "mud_mid": C("#A68A64"), "mud_dark": C("#866D51"),
    "moss": C("#7F9865"), "moss_dark": C("#5F7A4D"),
    "pink": C("#E8ACA3"), "pink_hi": C("#F8D3C8"), "rose": C("#D98285"),
    "lilac": C("#B8A8CB"), "lilac_dark": C("#897BA3"), "plum": C("#7E5A74"),
    "orange": C("#EB9350"), "orange_hi": C("#FABB7A"), "orange_dark": C("#C8703A"),
    "towel_blue": C("#82B9CC"), "denim": C("#5D7F9E"), "denim_dark": C("#43617C"),
    "sage": C("#A8BBA0"), "sage_mid": C("#839C82"), "sage_dark": C("#617C68"),
    "hair_dark": C("#332C30"), "hair_brown": C("#483430"), "hair_mid": C("#664838"),
    "skin": C("#F2C69A"), "skin_shade": C("#DFA97C"), "blush": C("#EE9A80"), "lip": C("#B86256"),
    # road / town mixes
    "road_base": C("#928C7C"), "road_light": C("#A49D8C"), "road_dark": C("#7C7668"),
    "road_joint": C("#5E5C52"), "road_speck": C("#BDB5A1"),
    "walk_base": C("#DCCBAA"), "walk_light": C("#EADDC0"), "walk_dark": C("#C6B38F"),
    "walk_joint": C("#A39172"), "curb": C("#F0E5CB"), "curb_side": C("#8B836E"),
    "asphalt": C("#8A8C82"), "asphalt_dark": C("#6F746C"), "asphalt_light": C("#9C9E92"),
    "plaza_base": C("#E9D9B8"), "plaza_light": C("#F4E8CC"), "plaza_dark": C("#D4C096"),
    "plaza_joint": C("#B7A47F"), "plaza_accent": C("#C99A5E"),
    "water_pud": C("#9CC7C6"),
}

ZZ = (0, 0, 0, 0)


def rng_for(seed):
    return random.Random(seed)


# ---------------------------------------------------------------------------
# low level drawing helpers (logical pixels)
# ---------------------------------------------------------------------------

def new_layer(w, h):
    return Image.new("RGBA", (w, h), ZZ)


def rect(d, x, y, w, h, fill, outline=None):
    if w <= 0 or h <= 0:
        return
    d.rectangle([int(x), int(y), int(x + w - 1), int(y + h - 1)], fill=fill, outline=outline)


def px(d, x, y, fill):
    d.point((int(x), int(y)), fill=fill)


def hline(d, x0, x1, y, fill, th=1):
    if x1 < x0:
        x0, x1 = x1, x0
    d.rectangle([int(x0), int(y), int(x1), int(y + th - 1)], fill=fill)


def vline(d, x, y0, y1, fill, th=1):
    if y1 < y0:
        y0, y1 = y1, y0
    d.rectangle([int(x), int(y0), int(x + th - 1), int(y1)], fill=fill)


def poly(d, pts, fill, outline=None):
    d.polygon([(int(round(x)), int(round(y))) for x, y in pts], fill=fill, outline=outline)


def ell(d, x0, y0, x1, y1, fill, outline=None):
    d.ellipse([int(x0), int(y0), int(x1), int(y1)], fill=fill, outline=outline)


def dot_circle(d, cx, cy, r, fill, outline=None):
    ell(d, cx - r, cy - r, cx + r, cy + r, fill, outline)


def up2(img):
    """Nearest-neighbour x2 (logical coarse pixel -> 2x2 output block)."""
    return img.resize((img.width * 2, img.height * 2), Image.Resampling.NEAREST)


def zero_transparent(img):
    """Force RGB=0 wherever alpha==0 (premultiplied-safe straight RGBA)."""
    a = img.getchannel("A")
    z = Image.new("RGBA", img.size, ZZ)
    z.paste(img, (0, 0), a)
    return z


# ---------------------------------------------------------------------------
# tiny 11x11 CJK pixel glyphs (hand-drawn; 1 logical px stroke -> 2px in output)
# ---------------------------------------------------------------------------
GLYPH_ROWS = {
    "小": [
        ".....#.....",
        ".....#.....",
        ".....#.....",
        "..#..#..#..",
        "..#..#..#..",
        ".#...#...#.",
        ".#...#...#.",
        "#....#....#",
        "#....#....#",
        ".....#.....",
        "....##.....",
    ],
    "店": [
        "....##.....",
        ".....#.....",
        "###########",
        ".#.........",
        ".#.........",
        ".#....#....",
        ".#....#....",
        ".#....#####",
        ".#....#...#",
        ".#....#...#",
        ".#....#####",
    ],
    "有": [
        "....#......",
        "....#......",
        "###########",
        "...#.......",
        "..#........",
        "..#..####..",
        ".#...#..#..",
        ".#...#..#..",
        "#....#..#..",
        ".....#..#..",
        ".....####..",
    ],
    "城": [
        "..#...#....",
        "..#...#..#.",
        "..#..######",
        "#####.#..#.",
        "..#...#..#.",
        "..#...#..#.",
        "..#...#..#.",
        "..#...#..#.",
        "..#....#.#.",
        "..#....#...",
        "#####.#....",
    ],
    "间": [
        "..#.....#..",
        ".#......#..",
        "###########",
        ".#......#..",
        ".#......#..",
        ".#..####...",
        ".#..#..#...",
        ".#..#..#...",
        ".#..####...",
        ".#......#..",
        ".#......#..",
    ],
    "杂": [
        "..#.....#..",
        "..#.....#..",
        "..#.....#..",
        "##########.",
        "..#.....#..",
        "###########",
        ".....#.....",
        ".....#.....",
        "..#..#..#..",
        ".#...#...#.",
        "#....#....#",
    ],
    "货": [
        "..#....#...",
        "..#....#...",
        "..#...#....",
        "..#..#.....",
        "..#..#.....",
        "..#...####.",
        "..######...",
        "....#..#...",
        "....#..#...",
        "...#....#..",
        "..#......#.",
    ],
    "批": [
        "..#..#..#..",
        "..#..#..#..",
        "..#..#..#..",
        "..#..#..#..",
        "#####..#..#",
        "..#..#..#.#",
        "..#..#..#..",
        "..#..#..#..",
        "..#..#..#..",
        "..#..#..#..",
        "..#..##..##",
    ],
    "发": [
        "...#.......",
        "...#.......",
        "##########.",
        "..#........",
        "..#........",
        "..########.",
        "..#.....#..",
        "...#...#...",
        "....#.#....",
        "...#..#....",
        "..#....#...",
    ],
    "部": [
        "....#..#...",
        "...###.#...",
        "##########.",
        "..#...#.#..",
        ".######..#.",
        "...#.....##",
        "..#####..#.",
        "..#...#..#.",
        "..#...#..#.",
        "..#####.##.",
        ".......#...",
    ],
}
GLYPH_W, GLYPH_H = 11, 11


def draw_glyph(d, ch, x, y, color, bg=None, scale=1):
    rows = GLYPH_ROWS[ch]
    for gy, row in enumerate(rows):
        assert len(row) == GLYPH_W, (ch, gy, len(row))
        for gx, c in enumerate(row):
            if c == "#":
                if scale == 1:
                    px(d, x + gx, y + gy, color)
                else:
                    d.rectangle([x + gx * scale, y + gy * scale, x + (gx + 1) * scale - 1, y + (gy + 1) * scale - 1], fill=color)


def text_width(text, gap=1):
    n = len(text)
    return n * GLYPH_W + max(0, n - 1) * gap


def draw_text(d, text, x, y, color, gap=1, shadow=None, highlight=None, bg=None, scale=1):
    """Draw 11px-high text; optional 1px drop shadow (dark) or highlight (light)."""
    if shadow is not None:
        cx = x
        for ch in text:
            draw_glyph(d, ch, cx + 1, y + 1, shadow, bg=bg, scale=scale)
            cx += (GLYPH_W + gap) * scale
    if highlight is not None:
        cx = x
        for ch in text:
            draw_glyph(d, ch, cx, y - 1, highlight, bg=bg, scale=scale)
            cx += (GLYPH_W + gap) * scale
    cx = x
    for ch in text:
        draw_glyph(d, ch, cx, y, color, bg=bg, scale=scale)
        cx += (GLYPH_W + gap) * scale
