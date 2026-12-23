"""scene_shop：杂货店内景 960×704。严格按 locations.json 世界坐标（y 向上）绘制：
   image_y = 704 - (world_y + height)。所有货架/收银台/库存区/墙体均落在对应矩形内。
"""
from __future__ import annotations

import math
import random

from palette import *  # noqa: F401,F403
from pixelkit import *  # noqa: F401,F403
from scene_common import *  # noqa: F401,F403

def _c(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


W, H = 960, 704
# 来自 assets/resources/configs/locations.json（scene_shop）
WALL_TOP = (0, 680, 960, 24)
WALL_LEFT = (0, 0, 24, 704)
WALL_RIGHT = (936, 0, 24, 704)
WALL_BOTTOM_L = (0, 0, 400, 24)
WALL_BOTTOM_R = (560, 0, 400, 24)
SHELF_SNACKS = (140, 420, 220, 60)
SHELF_DAILY = (480, 420, 220, 60)
SHELF_STATIONERY = (760, 420, 150, 60)
COUNTER = (640, 110, 230, 70)
STORAGE = (120, 120, 180, 130)


def _ib(wx, wy, ww, hh):
    return (wx, H - (wy + hh), ww, hh)


def _goods_snack(img, x, y, w, h, rng):
    """零食货架两层商品：薯片袋、辣条、糖果罐、饼干盒、棒棒糖、饮料瓶、方便面杯。"""
    cols = [(BRICK, BRICK_HI, BRICK_DARK, GOLD_LIGHT), (GOLD, GOLD_HI, GOLD_DARK, BRICK),
            (TEAL, TEAL_HI, TEAL_DARK, CREAM), (ORANGE, ORANGE_HI, ORANGE_DARK, CREAM),
            (PLUM, MAUVE, _c("#5A3E56"), GOLD_LIGHT), (LEAF_MID, LEAF_LIGHT, LEAF_DARK, GOLD_LIGHT)]
    items = ["chips", "chips", "candyjar", "box", "bottle", "chips", "lolli", "cup", "box", "chips", "candyjar", "lolli", "bottle", "box", "cup"]
    rng2 = random.Random(rng.randint(0, 9999))
    n = max(3, (w + 4) // 17)
    for i in range(n):
        kind = items[(i + rng2.randint(0, 2)) % len(items)]
        cx = x + 8 + i * (w - 12) // max(1, n - 1) + rng2.randint(-1, 1)
        c, hi, dk, ac = cols[(i + rng2.randint(0, 1)) % len(cols)]
        base_y = y + h - 1
        if kind == "chips":
            bh = rng2.randint(15, 19); bw = 11
            rrect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, 2, INK)
            rrect(img, cx - bw // 2, base_y - bh, bw, bh, 1, c)
            rect(img, cx - bw // 2, base_y - bh, bw, 2, mix(c, GOLD_HI, 0.6))
            rect(img, cx + bw // 2 - 4, base_y - bh + 3, 3, bh - 5, dk)
            rect(img, cx - bw // 2 + 1, base_y - bh + 3, 2, bh - 7, hi)
            # 薯片/辣椒小图案
            ellipse(img, cx, base_y - bh // 2 - 1, 3, 2, ac)
            px(img, cx - 1, base_y - bh // 2 - 2, WHITE)
            px(img, cx + 2, base_y - bh // 2 + 1, dk)
            # 锯齿封口
            for k in range(3):
                px(img, cx - 4 + k * 4, base_y - bh - 1, GOLD_LIGHT)
        elif kind == "candyjar":
            jw, jh = 12, 14
            rrect(img, cx - jw // 2 - 1, base_y - jh - 1, jw + 2, jh + 2, 3, INK)
            rrect(img, cx - jw // 2, base_y - jh, jw, jh, 2, SKY_LIGHT)
            rect(img, cx - jw // 2 + 1, base_y - jh + 2, 2, jh - 5, WHITE)
            # 糖果
            for k, (dx, dy, cc) in enumerate(((-3, -4, BRICK), (2, -5, GOLD), (-1, -8, TEAL), (3, -9, BRICK_LIGHT), (-4, -10, LEAF_LIGHT))):
                ellipse(img, cx + dx, base_y + dy, 2, 2, cc)
            rrect(img, cx - 5, base_y - jh - 4, 10, 4, 1, INK)
            rect(img, cx - 4, base_y - jh - 3, 8, 2, GOLD_MID)
            px(img, cx - 3, base_y - jh - 3, GOLD_HI)
        elif kind == "box":
            bw, bh = 13, rng2.randint(13, 17)
            rect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, INK)
            rect(img, cx - bw // 2, base_y - bh, bw, bh, c)
            rect(img, cx - bw // 2, base_y - bh, bw, 2, hi)
            rect(img, cx + bw // 2 - 3, base_y - bh + 2, 3, bh - 3, dk)
            rrect(img, cx - 3, base_y - bh // 2 - 2, 6, 6, 1, CREAM)
            px(img, cx - 1, base_y - bh // 2, ac)
            px(img, cx, base_y - bh // 2 + 1, ac)
            hline(img, cx - bw // 2 + 1, cx + bw // 2 - 2, base_y - 3, dk)
        elif kind == "bottle":
            bh = rng2.randint(16, 20)
            rrect(img, cx - 4, base_y - bh, 8, bh, 2, INK)
            rrect(img, cx - 3, base_y - bh + 1, 6, bh - 1, 2, c)
            rect(img, cx - 2, base_y - bh + 3, 2, bh - 9, hi)
            rect(img, cx - 3, base_y - bh // 2 - 1, 6, 5, ac)
            px(img, cx, base_y - bh // 2 + 1, dk)
            rect(img, cx - 2, base_y - bh - 3, 4, 4, INK)
            rect(img, cx - 1, base_y - bh - 2, 2, 2, GOLD_LIGHT)
        elif kind == "lolli":
            # 小罐里的棒棒糖
            rrect(img, cx - 6, base_y - 10, 12, 11, 2, INK)
            rrect(img, cx - 5, base_y - 9, 10, 9, 1, TEAL_LIGHT)
            rect(img, cx - 4, base_y - 8, 2, 5, TEAL_HI)
            for k, (dx, col) in enumerate(((-2, BRICK), (2, GOLD), (0, PLUM))):
                vline(img, cx + dx, base_y - 15, base_y - 7, CREAM_MID, 1)
                ellipse(img, cx + dx, base_y - 17, 3, 3, INK)
                ellipse(img, cx + dx, base_y - 17, 2, 2, col)
                px(img, cx + dx - 1, base_y - 18, WHITE)
        elif kind == "cup":
            bh = rng2.randint(13, 15); bw = 11
            poly(img, [(cx - bw // 2 - 1, base_y - bh), (cx + bw // 2 + 1, base_y - bh), (cx + bw // 2 - 2, base_y), (cx - bw // 2 + 2, base_y)], INK)
            poly(img, [(cx - bw // 2, base_y - bh + 1), (cx + bw // 2, base_y - bh + 1), (cx + bw // 2 - 2, base_y - 1), (cx - bw // 2 + 2, base_y - 1)], c)
            rect(img, cx - bw // 2 + 1, base_y - bh + 2, 2, bh - 4, hi)
            ellipse(img, cx, base_y - 9, 4, 4, CREAM)
            ellipse(img, cx, base_y - 9, 2, 2, ac)
            rrect(img, cx - bw // 2, base_y - bh - 2, bw, 3, 1, INK)
            hline(img, cx - bw // 2 + 1, cx + bw // 2 - 1, base_y - bh - 1, GOLD_LIGHT)


def _goods_daily(img, x, y, w, h, rng):
    """日用品：洗发水/洗衣液瓶、卷纸、香皂盒、牙膏、毛巾、喷雾瓶、小桶。"""
    rng2 = random.Random(rng.randint(0, 99999))
    kinds = ["pump", "tissue", "soap", "toothpaste", "towel", "spray", "jar", "box", "bucket", "pump"]
    n = max(3, (w + 4) // 17)
    for i in range(n):
        kind = kinds[(i + rng2.randint(0, 2)) % len(kinds)]
        cx = x + 8 + i * (w - 12) // max(1, n - 1) + rng2.randint(-1, 1)
        base_y = y + h - 1
        if kind == "pump":
            c, hi, dk = rng2.choice([(TEAL, TEAL_HI, TEAL_DARK), (SKY_MID, SKY_LIGHT, BLUE), (LEAF_MID, LEAF_LIGHT, LEAF_DARK), (BRICK_LIGHT, PINK_HI, BRICK_MID)])
            bh = rng2.randint(15, 18)
            rrect(img, cx - 5, base_y - bh, 10, bh, 3, INK)
            rrect(img, cx - 4, base_y - bh + 1, 8, bh - 1, 3, c)
            rect(img, cx - 3, base_y - bh + 3, 2, bh - 7, hi)
            rect(img, cx + 2, base_y - bh + 4, 2, bh - 7, dk)
            rect(img, cx - 4, base_y - bh // 2 - 1, 8, 5, CREAM)
            px(img, cx - 1, base_y - bh // 2 + 1, dk)
            px(img, cx, base_y - bh // 2 + 2, dk)
            # 按压头
            rect(img, cx - 1, base_y - bh - 4, 3, 5, INK)
            rect(img, cx - 1, base_y - bh - 4, 1, 3, CREAM)
            rect(img, cx - 1, base_y - bh - 6, 5, 2, INK)
            rect(img, cx, base_y - bh - 5, 3, 1, CREAM)
        elif kind == "tissue":
            bw, bh = 13, rng2.randint(12, 15)
            rrect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, 3, INK)
            rrect(img, cx - bw // 2, base_y - bh, bw, bh, 2, CREAM)
            rect(img, cx - bw // 2 + 1, base_y - bh + 1, 4, bh - 3, WHITE)
            rect(img, cx + bw // 2 - 4, base_y - bh + 2, 4, bh - 4, CREAM_DARK)
            ellipse(img, cx, base_y - bh // 2, 4, 3, TEAL_LIGHT)
            px(img, cx - 2, base_y - bh // 2 - 1, TEAL_HI)
            px(img, cx, base_y - bh // 2, CREAM)
            # 顶部露出的纸巾
            poly(img, [(cx - 2, base_y - bh + 1), (cx - 4, base_y - bh - 5), (cx + 3, base_y - bh - 4), (cx + 4, base_y - bh + 1)], CREAM)
            px(img, cx - 1, base_y - bh - 2, WHITE)
        elif kind == "soap":
            c = rng2.choice([(PINK, PINK_HI, ROSE), (GOLD_LIGHT, CREAM, GOLD_MID), (TEAL_LIGHT, TEAL_HI, TEAL), (LILAC, PINK_HI, LILAC_DARK)])
            bw, bh = 13, rng2.randint(11, 14)
            rect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, INK)
            rect(img, cx - bw // 2, base_y - bh, bw, bh, c[0])
            rect(img, cx - bw // 2, base_y - bh, bw, 2, c[1])
            rect(img, cx + bw // 2 - 3, base_y - bh + 1, 3, bh - 2, c[2])
            ellipse(img, cx, base_y - bh // 2, 4, 3, CREAM)
            px(img, cx, base_y - bh // 2, c[2])
            hline(img, cx - bw // 2 + 1, cx + bw // 2 - 2, base_y - 3, c[2])
        elif kind == "toothpaste":
            # 立着的牙膏盒 + 小牙刷杯
            bw, bh = 8, rng2.randint(15, 18)
            c = rng2.choice([(TEAL_LIGHT, WHITE, TEAL), (SKY, WHITE, BLUE), (BRICK_LIGHT, CREAM, BRICK)])
            rect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, INK)
            rect(img, cx - bw // 2, base_y - bh, bw, bh, c[0])
            rect(img, cx - bw // 2 + 1, base_y - bh + 2, 2, bh - 4, c[1])
            rect(img, cx + bw // 2 - 3, base_y - bh + 3, 2, bh - 5, c[2])
            ellipse(img, cx, base_y - bh // 2 - 1, 2, 3, WHITE)
            px(img, cx, base_y - bh // 2 - 1, c[2])
            # 旁边小杯
            rrect(img, cx + 6, base_y - 9, 8, 10, 2, INK)
            rrect(img, cx + 7, base_y - 8, 6, 8, 1, CREAM)
            rect(img, cx + 8, base_y - 8, 2, 5, WHITE)
            pixel_line(img, cx + 9, base_y - 9, cx + 13, base_y - 17, BRICK, thick=2)
            px(img, cx + 14, base_y - 18, CREAM)
        elif kind == "towel":
            c = rng2.choice([(PINK, PINK_HI, ROSE), (TEAL_LIGHT, TEAL_HI, TEAL), (GOLD_LIGHT, CREAM, GOLD), (LILAC, PINK_HI, LILAC_DARK)])
            bh = rng2.randint(13, 16); bw = 15
            rrect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, 3, INK)
            rrect(img, cx - bw // 2, base_y - bh, bw, bh, 2, c[0])
            rect(img, cx - bw // 2, base_y - bh, bw, 3, c[1])
            rect(img, cx - bw // 2, base_y - bh + 5, bw, 2, c[2])
            rect(img, cx - bw // 2, base_y - 4, bw, 2, c[2])
            rect(img, cx + bw // 2 - 3, base_y - bh + 3, 3, bh - 5, c[2])
            px(img, cx - bw // 2 + 2, base_y - bh + 1, WHITE)
            px(img, cx - bw // 2 + 4, base_y - bh + 1, WHITE)
        elif kind == "spray":
            c = rng2.choice([(LEAF, LEAF_LIGHT, LEAF_DARK), (SKY_MID, SKY_LIGHT, BLUE)])
            bh = 16
            rrect(img, cx - 4, base_y - bh, 8, bh, 2, INK)
            rrect(img, cx - 3, base_y - bh + 1, 6, bh - 1, 2, c[0])
            rect(img, cx - 2, base_y - bh + 3, 2, bh - 8, c[1])
            rect(img, cx - 3, base_y - bh // 2, 6, 5, CREAM)
            rect(img, cx - 1, base_y - bh - 3, 3, 4, INK)
            rect(img, cx + 1, base_y - bh - 5, 6, 3, INK)
            rect(img, cx + 2, base_y - bh - 4, 4, 1, GOLD_LIGHT)
            px(img, cx + 6, base_y - bh - 3, BRICK_LIGHT)
        elif kind == "jar":
            c = rng2.choice([(BRICK_LIGHT, PINK_HI, BRICK_MID), (GOLD, GOLD_HI, GOLD_DARK), (TEAL, TEAL_HI, TEAL_DARK)])
            bh = rng2.randint(12, 15)
            rrect(img, cx - 6, base_y - bh, 12, bh, 3, INK)
            rrect(img, cx - 5, base_y - bh + 1, 10, bh - 1, 2, c[0])
            rect(img, cx - 4, base_y - bh + 3, 2, bh - 6, c[1])
            rect(img, cx + 2, base_y - bh + 3, 2, bh - 6, c[2])
            rrect(img, cx - 5, base_y - bh - 3, 10, 5, 2, INK)
            rect(img, cx - 4, base_y - bh - 2, 8, 2, CREAM)
            ellipse(img, cx, base_y - bh // 2, 3, 3, CREAM)
            px(img, cx, base_y - bh // 2, c[2])
        elif kind == "box":
            c = rng2.choice([(CREAM, WHITE, CREAM_DARK), (SKY, SKY_LIGHT, BLUE), (SAGE, SAGE_HI, SAGE_DARK)])
            bw, bh = 13, rng2.randint(13, 17)
            rect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, INK)
            rect(img, cx - bw // 2, base_y - bh, bw, bh, c[0])
            rect(img, cx - bw // 2, base_y - bh, bw, 2, c[1])
            rect(img, cx + bw // 2 - 3, base_y - bh + 1, 3, bh - 2, c[2])
            rrect(img, cx - 4, base_y - bh // 2 - 2, 7, 6, 1, c[1])
            px(img, cx - 1, base_y - bh // 2, c[2])
            px(img, cx, base_y - bh // 2 + 1, c[2])
        elif kind == "bucket":
            c = rng2.choice([(BRICK_LIGHT, PINK_HI, BRICK), (TEAL_LIGHT, TEAL_HI, TEAL_DARK), (GOLD, GOLD_LIGHT, GOLD_DARK)])
            bh = rng2.randint(14, 17)
            poly(img, [(cx - 8, base_y - bh), (cx + 8, base_y - bh), (cx + 6, base_y), (cx - 6, base_y)], INK)
            poly(img, [(cx - 7, base_y - bh + 1), (cx + 7, base_y - bh + 1), (cx + 5, base_y - 1), (cx - 5, base_y - 1)], c[0])
            rect(img, cx - 5, base_y - bh + 2, 2, bh - 5, c[1])
            rect(img, cx + 3, base_y - bh + 3, 2, bh - 5, c[2])
            rrect(img, cx - 9, base_y - bh - 2, 18, 5, 2, INK)
            rect(img, cx - 7, base_y - bh - 1, 14, 2, c[1])
            px(img, cx - 6, base_y - bh - 1, WHITE)
            # 提手弧
            for k in range(9):
                a = math.pi * k / 8
                px(img, cx - int(math.cos(a) * 8), base_y - bh - 3 - int(math.sin(a) * 7), INK)
                px(img, cx - int(math.cos(a) * 8), base_y - bh - 2 - int(math.sin(a) * 7), c[2])


def _goods_stationery(img, x, y, w, h, rng):
    """文具：笔记本叠、笔筒、橡皮、尺子、彩笔盒、笔袋。"""
    rng2 = random.Random(rng.randint(0, 99999))
    kinds = ["notebook", "pencup", "eraser", "ruler", "pencase", "pencup", "notebook", "crayon"]
    n = max(3, (w + 4) // 20)
    for i in range(n):
        kind = kinds[(i + rng2.randint(0, 2)) % len(kinds)]
        cx = x + 11 + i * (w - 18) // max(1, n - 1) + rng2.randint(-1, 1)
        base_y = y + h - 1
        if kind == "notebook":
            c = rng2.choice([(LEAF_MID, LEAF_LIGHT, LEAF_DARK), (SKY, SKY_HI, BLUE), (BRICK_LIGHT, BRICK_HI, BRICK_MID), (GOLD, GOLD_HI, GOLD_DARK), (LILAC, PINK_HI, LILAC_DARK)])
            bw, bh = 13, rng2.randint(16, 20)
            for k in range(2):
                off = k * 2
                rrect(img, cx - bw // 2 - 1 + off, base_y - bh - 1 - off, bw + 2, bh + 2, 1, INK)
                rrect(img, cx - bw // 2 + off, base_y - bh - off, bw, bh, 1, c[0] if k == 0 else mix(c[0], GOLD_LIGHT, 0.35))
                rect(img, cx - bw // 2 + off, base_y - bh - off, 3, bh, c[2])
                rect(img, cx - bw // 2 + 1 + off, base_y - bh - off, 1, bh, c[1])
                rrect(img, cx - 2 + off, base_y - bh // 2 - 2 - off, 6, 6, 1, CREAM)
                px(img, cx + off, base_y - bh // 2 - off, c[2])
                px(img, cx + 1 + off, base_y - bh // 2 + 1 - off, c[2])
        elif kind == "pencup":
            # 笔筒 + 彩笔
            rrect(img, cx - 6, base_y - 11, 12, 12, 2, INK)
            rrect(img, cx - 5, base_y - 10, 10, 10, 1, rng2.choice([TEAL_LIGHT, GOLD_LIGHT, BRICK_LIGHT]))
            rect(img, cx - 4, base_y - 9, 2, 6, CREAM)
            hline(img, cx - 5, cx + 4, base_y - 4, CREAM_MID)
            for k, (dx, col, hh) in enumerate(((-3, BRICK, 19), (-1, GOLD, 22), (1, TEAL, 17), (3, PLUM, 20), (4, LEAF, 15))):
                vline(img, cx + dx, base_y - hh, base_y - 9, INK, 3)
                vline(img, cx + dx, base_y - hh, base_y - 9, col, 1)
                px(img, cx + dx, base_y - hh - 1, INK)
                px(img, cx + dx - 1, base_y - hh - 1, INK)
                px(img, cx + dx + 1, base_y - hh - 1, INK)
                px(img, cx + dx, base_y - hh - 2, col)
                px(img, cx + dx, base_y - hh, CREAM_MID)
        elif kind == "eraser":
            c = rng2.choice([(SKY, WHITE, BLUE), (PINK, PINK_HI, ROSE), (GOLD_LIGHT, CREAM, GOLD_MID)])
            bw, bh = 15, 10
            rrect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, 2, INK)
            rect(img, cx - bw // 2, base_y - bh, bw // 2, bh, c[0])
            rect(img, cx, base_y - bh, bw // 2, bh, c[1])
            rect(img, cx - bw // 2, base_y - bh, bw, 2, c[1])
            rect(img, cx - bw // 2, base_y - 3, bw, 2, c[2])
            hline(img, cx - 2, cx + 2, base_y - bh // 2, c[2])
            # 包装纸边
            vline(img, cx, base_y - bh, base_y - 1, c[2])
        elif kind == "ruler":
            c = rng2.choice([(GOLD_LIGHT, GOLD_HI, GOLD_DARK), (TEAL_LIGHT, TEAL_HI, TEAL_DARK), (PINK_HI, WHITE, PINK)])
            bh = 20
            rrect(img, cx - 4, base_y - bh - 1, 8, bh + 2, 1, INK)
            rect(img, cx - 3, base_y - bh, 6, bh, c[0])
            rect(img, cx - 3, base_y - bh, 2, bh, c[1])
            rect(img, cx + 2, base_y - bh + 1, 1, bh - 1, c[2])
            for k in range(4):
                hline(img, cx - 3, cx - 1, base_y - bh + 3 + k * 4, c[2])
                px(img, cx, base_y - bh + 3 + k * 4, c[2])
            # 叠一把横尺
            hline(img, cx - 8, cx + 8, base_y - 3, INK, 4)
            hline(img, cx - 7, cx + 7, base_y - 2, c[0], 1)
            for k in range(3):
                px(img, cx - 5 + k * 4, base_y - 3, c[2])
        elif kind == "pencase":
            c = rng2.choice([(BRICK, BRICK_LIGHT, BRICK_DARK), (TEAL, TEAL_LIGHT, TEAL_DARK), (PLUM, MAUVE, _c("#5A3E56")), (LEAF_MID, LEAF_LIGHT, LEAF_DARK)])
            bw, bh = 17, 10
            rrect(img, cx - bw // 2 - 1, base_y - bh - 1, bw + 2, bh + 2, 3, INK)
            rrect(img, cx - bw // 2, base_y - bh, bw, bh, 2, c[0])
            rect(img, cx - bw // 2 + 2, base_y - bh + 2, bw - 8, 2, c[1])
            rect(img, cx + bw // 2 - 4, base_y - bh + 2, 3, bh - 3, c[2])
            rect(img, cx - bw // 2 + 2, base_y - 3, bw - 4, 2, c[2])
            # 拉链头
            ellipse(img, cx - bw // 2 - 1, base_y - bh // 2, 2, 2, INK)
            px(img, cx - bw // 2 - 1, base_y - bh // 2, GOLD_LIGHT)
            ellipse(img, cx, base_y - bh // 2, 3, 3, CREAM)
            px(img, cx, base_y - bh // 2, c[2])
        elif kind == "crayon":
            for k, col in enumerate((BRICK, ORANGE, GOLD, LEAF_MID, TEAL, BLUE, PLUM)):
                bx = cx - 9 + k * 3
                vline(img, bx, base_y - 14, base_y - 1, INK, 3)
                vline(img, bx, base_y - 14, base_y - 3, col, 1)
                px(img, bx, base_y - 15, col)
                rect(img, bx, base_y - 9, 1, 3, CREAM)


def _shelf(img, x, y, w, h, kind, rng, icon="snack"):
    """3/4 视角木货架：顶楣(招牌小图标) + 两层商品 + 层板 + 踢脚。全部落在 x..x+w / y..y+h 内。"""
    header = 13
    base_h = 7
    body_top = y + header
    body_bot = y + h - base_h
    inner_h = body_bot - body_top
    # 外轮廓 & 木框
    rrect(img, x, y, w, h, 4, INK)
    # 侧立柱
    rect(img, x + 2, y + header - 1, 7, h - header - 2, WOOD_DARK)
    rect(img, x + 2, y + header - 1, 2, h - header - 4, WOOD_LIGHT)
    rect(img, x + w - 8, y + header - 1, 7, h - header - 2, WOOD_DARK)
    rect(img, x + w - 8, y + header - 1, 2, h - header - 4, WOOD_MID)
    rect(img, x + w - 5, y + header + 1, 2, h - header - 6, WOOD_DEEP)
    # 顶楣
    rrect(img, x + 2, y + 2, w - 4, header - 1, 3, WOOD_MID)
    rect(img, x + 4, y + 2, w - 8, 2, WOOD_LIGHT)
    rect(img, x + 4, y + header - 2, w - 8, 2, WOOD_DARK)
    # 楣板奶油招牌 + 商品类别图形
    pw, ph = 56, 10
    px0 = x + (w - pw) // 2
    rrect(img, px0 - 1, y + 1, pw + 2, ph + 2, 2, INK)
    rrect(img, px0, y + 2, pw, ph, 1, CREAM)
    rect(img, px0 + 1, y + 2, pw - 2, 1, WHITE)
    rect(img, px0 + 1, y + ph + 1, pw - 2, 1, CREAM_DARK)
    icx, icy = x + w // 2, y + 7
    if icon == "snack":
        # 薯片袋 + 棒棒糖
        rrect(img, icx - 15, icy - 4, 8, 9, 1, BRICK)
        rect(img, icx - 14, icy - 3, 2, 5, BRICK_HI)
        rect(img, icx - 15, icy - 4, 8, 2, GOLD_LIGHT)
        px(img, icx - 12, icy, GOLD_LIGHT)
        px(img, icx - 11, icy + 1, GOLD_LIGHT)
        vline(img, icx + 1, icy, icy + 5, CREAM_SHADOW)
        ellipse(img, icx + 1, icy - 2, 3, 3, INK)
        ellipse(img, icx + 1, icy - 2, 2, 2, BRICK_LIGHT)
        px(img, icx, icy - 3, WHITE)
        vline(img, icx + 9, icy - 1, icy + 5, CREAM_SHADOW)
        ellipse(img, icx + 9, icy - 3, 3, 3, INK)
        ellipse(img, icx + 9, icy - 3, 2, 2, GOLD)
        px(img, icx + 8, icy - 4, WHITE)
    elif icon == "daily":
        # 洗护瓶 + 卷纸
        rrect(img, icx - 16, icy - 4, 8, 9, 2, TEAL)
        rect(img, icx - 15, icy - 3, 2, 5, TEAL_HI)
        rect(img, icx - 16, icy - 1, 8, 3, CREAM)
        rect(img, icx - 13, icy - 6, 3, 3, INK)
        rect(img, icx - 13, icy - 6, 2, 2, CREAM_MID)
        ellipse(img, icx + 2, icy, 5, 5, INK)
        ellipse(img, icx + 2, icy, 4, 4, CREAM)
        ellipse(img, icx + 2, icy, 2, 2, CREAM_SHADOW)
        px(img, icx + 1, icy - 2, WHITE)
        rect(img, icx + 10, icy - 5, 6, 10, INK)
        rect(img, icx + 11, icy - 4, 4, 8, SKY_LIGHT)
        rect(img, icx + 12, icy - 2, 2, 4, BLUE)
    else:
        # 铅笔 + 作业本
        rrect(img, icx - 17, icy - 5, 10, 11, 1, LEAF_MID)
        rect(img, icx - 17, icy - 5, 3, 11, LEAF_DARK)
        rrect(img, icx - 13, icy - 2, 5, 5, 1, CREAM)
        px(img, icx - 11, icy, BRICK)
        px(img, icx - 10, icy + 1, BRICK)
        pixel_line(img, icx - 3, icy + 5, icx + 9, icy - 5, INK, thick=3)
        pixel_line(img, icx - 3, icy + 5, icx + 9, icy - 5, GOLD, thick=1)
        poly(img, [(icx + 9, icy - 6), (icx + 12, icy - 6), (icx + 11, icy - 3)], CREAM)
        px(img, icx + 12, icy - 7, INK)
        px(img, icx - 3, icy + 6, PINK)
        # 本子叠加
        rrect(img, icx + 10, icy - 5, 10, 10, 1, INK)
        rrect(img, icx + 11, icy - 4, 8, 8, 1, BRICK_LIGHT)
        rect(img, icx + 12, icy - 3, 2, 6, CREAM)
        rect(img, icx + 15, icy - 2, 3, 1, CREAM_MID)
        rect(img, icx + 15, icy, 3, 1, CREAM_MID)
    # 货架内腔（暖深色背板）
    rect(img, x + 8, body_top, w - 16, inner_h, _c("#4A3227"))
    rect(img, x + 9, body_top + 1, w - 18, inner_h - 2, _c("#5C3F2F"))
    # 背板竖向木纹
    for gx in range(x + 14, x + w - 12, 16):
        vline(img, gx, body_top + 2, body_bot - 2, _c("#4F3528"))
        vline(img, gx + 1, body_top + 2, body_bot - 2, _c("#684836"))
    # 层板与商品（两层）
    tier_h = (inner_h - 5) // 2
    ty0 = body_top + 1
    ty1 = ty0 + tier_h + 2
    # 上层商品
    _draw_tier(img, x + 10, ty0, w - 20, tier_h - 2, kind, rng)
    # 中间层板
    rect(img, x + 7, ty0 + tier_h, w - 14, 2, INK)
    rect(img, x + 8, ty0 + tier_h + 2, w - 16, 3, WOOD_LIGHT)
    rect(img, x + 8, ty0 + tier_h + 2, w - 16, 1, WOOD_HI)
    rect(img, x + 8, ty0 + tier_h + 5, w - 16, 2, WOOD_DARK)
    # 下层商品
    _draw_tier(img, x + 10, ty1 + 3, w - 20, tier_h - 2, kind, rng)
    # 下层板/底部
    rect(img, x + 7, body_bot - 3, w - 14, 2, INK)
    rect(img, x + 8, body_bot - 1, w - 16, 2, WOOD_MID)
    # 底部踢脚
    rect(img, x + 4, y + h - base_h + 1, w - 8, base_h - 2, WOOD_DARK)
    rect(img, x + 5, y + h - base_h + 1, w - 10, 1, WOOD_LIGHT)
    for gx in range(x + 16, x + w - 12, 28):
        rect(img, gx, y + h - base_h + 2, 2, base_h - 4, WOOD_DEEP)
    # 层板边缘价签（奶油小签 + 红点）
    for k in range(max(2, w // 62)):
        tx = x + 20 + k * ((w - 44) // max(1, max(2, w // 62) - 1)) + rng.randint(-3, 3)
        hanging_tag(img, tx, ty0 + tier_h + 3, w=11, h=8, base=CREAM, accent=BRICK, string_col=None)
    # 货架脚投影
    dither_region(img, x + 2, y + h, w - 4, 5, _c("#2B3338"), alpha_val=90, density=0.5)
    rect(img, x + 4, y + h, w - 8, 1, (28, 38, 40, 120))


def _draw_tier(img, x, y, w, h, kind, rng):
    """在指定层内绘制商品（商品底部对齐 y+h）。"""
    draw = {"snack": _goods_snack, "daily": _goods_daily, "stationery": _goods_stationery}[kind]
    draw(img, x, y, w, h, rng)


# ---------------------------------------------------------------------------
# 收银台
# ---------------------------------------------------------------------------

def _register(img, x, base_y, w=58, h=40):
    """复古收银机（青绿机身 + 奶油键 + 琥珀显示 + 小票）。x 为左侧，base_y 为底部。"""
    top = base_y - h
    # 底座钱箱
    rrect(img, x, base_y - 13, w, 13, 3, INK)
    rrect(img, x + 2, base_y - 11, w - 4, 9, 2, WOOD)
    rect(img, x + 3, base_y - 11, w - 6, 2, WOOD_LIGHT)
    rect(img, x + 3, base_y - 4, w - 6, 2, WOOD_DARK)
    rrect(img, x + w // 2 - 9, base_y - 8, 18, 4, 1, GOLD)
    px(img, x + w // 2 - 8, base_y - 8, GOLD_HI)
    rect(img, x + w // 2 - 9, base_y - 5, 18, 1, GOLD_DARK)
    # 机身
    xb = x + 5
    rrect(img, xb, top + 12, w - 10, h - 22, 3, INK)
    rrect(img, xb + 2, top + 14, w - 14, h - 27, 2, TEAL_MID)
    rect(img, xb + 3, top + 14, w - 16, 2, TEAL_LIGHT)
    rect(img, xb + 2, top + 20, w - 14, 2, TEAL_DARK)
    rect(img, xb + 2, top + 25, w - 14, 3, TEAL_DARK)
    # 键盘（3×3 奶油键 + 砖红/金色功能键）
    for ky in range(3):
        for kx in range(5):
            kxp = xb + 6 + kx * 7
            kyp = top + 22 + ky * 4
            if ky == 2 and kx >= 3:
                c = BRICK_LIGHT if kx == 4 else GOLD
            elif ky == 0 and kx == 4:
                c = BRICK_LIGHT
            else:
                c = CREAM
            rect(img, kxp, kyp, 5, 3, INK if ky == 2 and kx == 4 else TEAL_DEEP)
            rect(img, kxp, kyp, 4, 2, c)
            px(img, kxp, kyp, WHITE if c == CREAM else mix(c, WHITE, 0.5))
    # 上方显示屏
    rrect(img, x + 10, top, w - 20, 17, 3, INK)
    rrect(img, x + 12, top + 2, w - 24, 13, 2, TEAL_DARK)
    rrect(img, x + 15, top + 4, w - 30, 9, 1, TEAL_INK)
    # 琥珀色“数字段”（抽象方块，非文字）
    segs = [0, 1, 2, 3, 0, 1, 2]
    for k, s in enumerate(segs):
        sx = x + 18 + k * 4
        if s == 0:
            rect(img, sx, top + 6, 2, 2, GOLD_LIGHT)
        elif s == 1:
            rect(img, sx, top + 7, 2, 3, GOLD)
        else:
            rect(img, sx, top + 8, 2, 2, GOLD_LIGHT)
    px(img, x + 17, top + 5, GOLD_HI)
    # 顶部小招牌灯/凸起
    rrect(img, x + w // 2 - 8, top - 4, 16, 6, 2, INK)
    rrect(img, x + w // 2 - 6, top - 3, 12, 3, 1, TEAL)
    px(img, x + w // 2 - 4, top - 3, TEAL_HI)
    # 小票纸（右侧探出）
    rrect(img, x + w - 8, top + 8, 9, 24, 2, INK)
    rrect(img, x + w - 6, top + 9, 5, 21, 1, CREAM)
    rect(img, x + w - 5, top + 12, 3, 1, CREAM_SHADOW)
    rect(img, x + w - 5, top + 15, 3, 1, CREAM_SHADOW)
    rect(img, x + w - 5, top + 18, 2, 1, CREAM_SHADOW)
    px(img, x + w - 5, top + 10, WHITE)
    # 高光
    px(img, x + 10, top + 5, TEAL_HI)
    px(img, x + 11, top + 13, TEAL_HI)


def _scanner(img, x, base_y):
    """扫码枪 + 底座（x 为左侧，base_y 为底部）。"""
    # 底座
    rrect(img, x + 8, base_y - 6, 24, 6, 2, INK)
    rrect(img, x + 10, base_y - 5, 20, 3, 1, _c("#5A6E70"))
    rect(img, x + 11, base_y - 5, 8, 1, _c("#8FA3A4"))
    # 支架
    rrect(img, x + 18, base_y - 18, 5, 13, 1, INK)
    rect(img, x + 19, base_y - 17, 2, 11, _c("#8FA3A4"))
    # 枪身（朝左上倾斜）
    poly(img, [(x + 4, base_y - 32), (x + 25, base_y - 30), (x + 34, base_y - 22), (x + 30, base_y - 15), (x + 18, base_y - 20), (x + 6, base_y - 24)], INK)
    poly(img, [(x + 7, base_y - 30), (x + 23, base_y - 29), (x + 30, base_y - 23), (x + 28, base_y - 19), (x + 18, base_y - 22), (x + 8, base_y - 25)], _c("#3F585D"))
    poly(img, [(x + 8, base_y - 30), (x + 22, base_y - 29), (x + 26, base_y - 26), (x + 10, base_y - 27)], _c("#6D8A8C"))
    # 扫描口红灯
    rect(img, x + 3, base_y - 31, 4, 6, INK)
    rect(img, x + 4, base_y - 30, 2, 4, BRICK)
    px(img, x + 4, base_y - 29, _c("#FF9A7A"))
    overlay_glow(img, x + 4, base_y - 28, 6, 6, _c("#FF7A5A"), 48, density=0.6)
    # 握把
    poly(img, [(x + 20, base_y - 24), (x + 30, base_y - 21), (x + 25, base_y - 12), (x + 18, base_y - 14)], INK)
    poly(img, [(x + 21, base_y - 22), (x + 28, base_y - 20), (x + 24, base_y - 13), (x + 19, base_y - 15)], _c("#3F585D"))
    px(img, x + 23, base_y - 20, _c("#8FA3A4"))
    # 弹簧线
    for k in range(12):
        px(img, x + 34 + k // 2 + (k % 2) * 2, base_y - 20 + k, INK)
        px(img, x + 34 + k // 2 + (k % 2) * 2 + 1, base_y - 20 + k, _c("#8FA3A4"))


def _counter(img):
    x, y, w, h = _ib(*COUNTER)  # x=640, y=524, w=230, h=70
    # 投影
    shadow_ellipse(img, x + w // 2, y + h + 1, w // 2 + 2, 8, 64)
    dither_region(img, x - 4, y + h - 2, w + 8, 10, _c("#2B3338"), alpha_val=90, density=0.5)
    # 外轮廓
    rrect(img, x, y, w, h, 5, INK)
    # 台面（顶面，浅木色，受光）
    rrect(img, x + 2, y + 2, w - 4, 20, 4, WOOD_LIGHT)
    rect(img, x + 5, y + 2, w - 12, 2, WOOD_HI)
    rect(img, x + 4, y + 3, w - 8, 1, _c("#F7D6A4"))
    rect(img, x + 4, y + 16, w - 8, 4, WOOD)
    rect(img, x + 4, y + 19, w - 8, 2, WOOD_MID)
    # 台面木纹
    for gx in range(x + 16, x + w - 14, 26):
        hline(img, gx, gx + 12 + (gx % 7), y + 9, WOOD)
        hline(img, gx + 3, gx + 8, y + 12, WOOD_HI)
    # 台面前沿（厚木边）
    rect(img, x + 2, y + 21, w - 4, 4, WOOD_DARK)
    rect(img, x + 3, y + 21, w - 6, 1, WOOD_LIGHT)
    rect(img, x + 3, y + 23, w - 6, 2, WOOD_DEEP)
    # 柜台正面（暖木竖板 + 砖红/青绿嵌板）
    body_y = y + 25
    body_h = h - 25 - 4
    rect(img, x + 3, body_y, w - 6, body_h, WOOD)
    # 竖条木板
    for gx in range(x + 4, x + w - 4, 18):
        vline(img, gx, body_y, body_y + body_h - 1, WOOD_MID)
        vline(img, gx + 1, body_y, body_y + body_h - 1, WOOD_LIGHT)
        vline(img, gx + 15, body_y, body_y + body_h - 1, WOOD_DARK)
    # 左右嵌板（奶油底 + 小图形）
    for (px_, pw_) in ((x + 12, 54), (x + w - 66, 54)):
        rrect(img, px_, body_y + 7, pw_, body_h - 16, 3, INK)
        rrect(img, px_ + 2, body_y + 9, pw_ - 4, body_h - 20, 2, CREAM)
        rect(img, px_ + 4, body_y + 10, pw_ - 8, 2, WHITE)
        rect(img, px_ + 4, body_y + body_h - 15, pw_ - 8, 3, CREAM_DARK)
        # 小徽记：青绿店铺/叶子
        icx = px_ + pw_ // 2
        icy = body_y + (body_h - 2) // 2 + 1
        ellipse(img, icx, icy, 7, 7, INK)
        ellipse(img, icx, icy, 5, 5, TEAL)
        ellipse(img, icx - 1, icy - 1, 3, 3, TEAL_HI)
        px(img, icx - 2, icy - 3, WHITE)
        px(img, icx + 1, icy + 2, TEAL_DARK)
        # 小叶子
        px(img, icx + 1, icy, LEAF_LIGHT)
        px(img, icx + 2, icy - 1, LEAF_HI)
    # 中央嵌板（青绿条纹布 + 木框 + 铜钱标志）
    cx0 = x + 74
    cw = w - 148
    rrect(img, cx0, body_y + 5, cw, body_h - 12, 3, INK)
    rrect(img, cx0 + 2, body_y + 7, cw - 4, body_h - 16, 2, TEAL_MID)
    for k in range(6):
        rect(img, cx0 + 5 + k * 13, body_y + 8, 6, body_h - 18, TEAL)
        rect(img, cx0 + 6 + k * 13, body_y + 8, 2, body_h - 18, TEAL_LIGHT)
    # 中央奶油圆牌（铜钱/爱心图形）
    ellipse(img, x + w // 2, body_y + (body_h - 2) // 2 + 1, 13, 13, INK)
    ellipse(img, x + w // 2, body_y + (body_h - 2) // 2 + 1, 10, 10, CREAM)
    ellipse(img, x + w // 2, body_y + (body_h - 2) // 2 + 1, 8, 8, CREAM_MID)
    _ccy = body_y + (body_h - 2) // 2 + 1
    ellipse(img, x + w // 2, _ccy, 6, 6, GOLD)
    ellipse(img, x + w // 2, _ccy, 4, 4, GOLD_LIGHT)
    rect(img, x + w // 2 - 2, _ccy - 2, 4, 4, BRICK_DARK)
    px(img, x + w // 2 - 1, _ccy - 1, BRICK)
    px(img, x + w // 2 - 4, _ccy - 3, GOLD_HI)
    # 底部踢脚
    rect(img, x + 3, y + h - 8, w - 6, 5, WOOD_DEEP)
    rect(img, x + 4, y + h - 8, w - 8, 1, WOOD_DARK)
    rect(img, x + 4, y + h - 4, w - 8, 2, INK)
    # 两侧防撞角
    for (ax, ay) in ((x + 1, body_y), (x + w - 8, body_y)):
        rect(img, ax, ay + 2, 6, 6, GOLD_DARK)
        rect(img, ax + 1, ay + 2, 4, 2, GOLD)
        px(img, ax + 1, ay + 2, GOLD_HI)

    # ---- 台面道具（底部落在台面 y+6..y+19 内，允许向上伸出台面）----
    _register(img, x + 92, y + 16, w=58, h=42)
    _scanner(img, x + 158, y + 17)
    # 棒棒糖玻璃罐
    jx, jy = x + 52, y + 16
    rrect(img, jx - 10, jy - 22, 20, 23, 4, INK)
    rrect(img, jx - 8, jy - 20, 16, 19, 3, SKY_LIGHT)
    rect(img, jx - 6, jy - 18, 3, 12, WHITE)
    rect(img, jx + 4, jy - 16, 3, 13, SKY_MID)
    for k, (dx, col, top_) in enumerate(((-4, BRICK, -27), (1, GOLD, -29), (5, TEAL, -26), (-1, PLUM, -24))):
        vline(img, jx + dx, jy - 24, jy - 10, CREAM, 1)
        ellipse(img, jx + dx, jy + top_ + 1, 3, 3, INK)
        ellipse(img, jx + dx, jy + top_ + 1, 2, 2, col)
        px(img, jx + dx - 1, jy + top_, WHITE)
    rrect(img, jx - 8, jy - 26, 16, 5, 2, INK)
    rect(img, jx - 6, jy - 25, 12, 2, GOLD_MID)
    px(img, jx - 5, jy - 25, GOLD_HI)
    # 纸袋/包装纸堆
    bx, by = x + 18, y + 16
    for k in range(3):
        rrect(img, bx + k * 2, by - 16 - k * 2, 20, 16, 2, INK)
        rrect(img, bx + 1 + k * 2, by - 15 - k * 2, 18, 13, 1, CREAM)
        rect(img, bx + 2 + k * 2, by - 15 - k * 2, 16, 2, WHITE)
        rect(img, bx + 2 + k * 2, by - 6 - k * 2, 16, 2, CREAM_DARK)
        ellipse(img, bx + 10 + k * 2, by - 10 - k * 2, 4, 3, BRICK)
        px(img, bx + 8 + k * 2, by - 11 - k * 2, BRICK_HI)
    # 台面右侧：小多肉盆栽 + 零钱碟
    potted_plant(img, x + w - 18, y + 15, kind=2, scale=0.72)
    # 笔筒（柜台登记用）
    rrect(img, x + 84, y - 8, 11, 12, 2, INK)
    rrect(img, x + 85, y - 7, 9, 10, 1, TEAL_MID)
    rect(img, x + 86, y - 6, 2, 6, TEAL_LIGHT)
    pixel_line(img, x + 88, y - 8, x + 87, y - 17, INK, thick=3)
    pixel_line(img, x + 88, y - 8, x + 87, y - 17, GOLD, thick=1)
    pixel_line(img, x + 91, y - 8, x + 93, y - 15, INK, thick=3)
    pixel_line(img, x + 91, y - 8, x + 93, y - 15, BRICK, thick=1)
    px(img, x + 93, y - 16, CREAM_MID)


# ---------------------------------------------------------------------------
# 库存区
# ---------------------------------------------------------------------------

def _cardboard_box(img, x, y, w, h, seed=1, label="star", tape=True, tone=0):
    """牛皮纸箱：胶带、标签图形、折痕、高光。x,y 为左上。"""
    rng = random.Random(seed)
    bases = [(_c("#D9A66C"), _c("#F0C48B"), _c("#B17E4C"), _c("#8A5F39")),
             (_c("#CFA070"), _c("#EBC18E"), _c("#A87A4D"), _c("#805A3A")),
             (_c("#E0B37A"), _c("#F6D29E"), _c("#BD8B58"), _c("#946A43"))]
    base, hi, dk, dp = bases[tone % 3]
    rrect(img, x, y, w, h, 3, INK)
    rrect(img, x + 1, y + 1, w - 2, h - 2, 2, base)
    # 受光/背光
    rect(img, x + 2, y + 1, w - 5, 2, hi)
    rect(img, x + 2, y + 1, 2, h - 5, hi)
    rect(img, x + 3, y + h - 4, w - 6, 3, dk)
    rect(img, x + w - 4, y + 3, 3, h - 6, dk)
    # 纸箱折缝
    if h > 26:
        hline(img, x + 3, x + w - 5, y + 8, dk)
        hline(img, x + 3, x + w - 5, y + 9, hi)
    # 胶带（竖向中带）
    if tape and w > 34:
        rect(img, x + w // 2 - 4, y + 1, 9, h - 2, mix(CREAM, hi, 0.35))
        rect(img, x + w // 2 - 4, y + 1, 2, h - 2, CREAM)
        rect(img, x + w // 2 + 3, y + 2, 2, h - 4, CREAM_SHADOW)
        # 封口高光
        rect(img, x + w // 2 - 4, y + 1, 9, 2, WHITE)
    # 标签（奶油纸 + 图形）
    if label:
        lw, lh = min(24, w - 16), min(18, h - 12)
        if lw >= 12 and lh >= 9:
            lx = x + 7
            ly = y + h - lh - 5 if w <= 44 else y + h - lh - 6
            rect(img, lx - 1, ly - 1, lw + 2, lh + 2, INK)
            rect(img, lx, ly, lw, lh, CREAM)
            rect(img, lx, ly, lw, 1, WHITE)
            if label == "star":
                cx, cy = lx + lw // 2, ly + lh // 2
                px(img, cx, cy - 2, BRICK); px(img, cx - 1, cy, BRICK); px(img, cx, cy, BRICK); px(img, cx + 1, cy, BRICK); px(img, cx, cy + 2, BRICK)
                px(img, cx - 2, cy - 1, BRICK_LIGHT); px(img, cx + 2, cy - 1, BRICK_LIGHT)
                px(img, cx, cy, GOLD_LIGHT)
            elif label == "apple":
                ellipse(img, lx + lw // 2, ly + lh // 2 + 1, 4, 4, BRICK)
                px(img, lx + lw // 2 - 2, ly + lh // 2 - 1, BRICK_HI)
                px(img, lx + lw // 2, ly + lh // 2 - 4, LEAF_DARK)
                px(img, lx + lw // 2 + 1, ly + lh // 2 - 3, LEAF_LIGHT)
            elif label == "box":
                cx, cy = lx + lw // 2, ly + lh // 2
                rect(img, cx - 4, cy - 2, 8, 6, WOOD)
                rect(img, cx - 4, cy - 2, 8, 2, WOOD_LIGHT)
                hline(img, cx - 4, cx + 3, cy, WOOD_DARK)
                px(img, cx, cy - 2, CREAM)
            elif label == "leaf":
                ellipse(img, lx + lw // 2, ly + lh // 2, 5, 4, LEAF_MID)
                px(img, lx + lw // 2 - 2, ly + lh // 2 - 1, LEAF_HI)
                px(img, lx + lw // 2 + 2, ly + lh // 2 + 1, LEAF_DARK)
                pixel_line(img, lx + lw // 2 - 3, ly + lh // 2 + 2, lx + lw // 2 + 4, ly + lh // 2 - 2, LEAF_DARK)
            else:
                hline(img, lx + 3, lx + lw - 5, ly + lh // 2 - 2, CREAM_SHADOW)
                hline(img, lx + 3, lx + lw - 7, ly + lh // 2 + 1, CREAM_SHADOW)
    # 标记箭头（易碎/朝上）
    if w > 46 and label != "arrow":
        ax, ay = x + w - 15, y + 8
        vline(img, ax, ay, ay + 8, dp, 1)
        px(img, ax - 2, ay + 2, dp); px(img, ax - 1, ay + 1, dp); px(img, ax + 1, ay + 1, dp); px(img, ax + 2, ay + 2, dp)
        hline(img, ax - 2, ax + 2, ay + 9, dp)


def _storage(img):
    x, y, w, h = _ib(*STORAGE)  # x=120, y=454, w=180, h=130
    # 地面区域：深青/陶土色防滑地垫（库存标记区），带斜纹边与四角标记
    dither_region(img, x - 2, y + 6, w + 4, h - 6, _c("#2B3338"), alpha_val=95, density=0.5)
    rrect(img, x + 3, y + 34, w - 6, h - 38, 4, INK)
    rrect(img, x + 5, y + 36, w - 10, h - 42, 3, _c("#6E6254"))
    rrect(img, x + 6, y + 37, w - 12, h - 44, 2, _c("#857764"))
    # 地垫编织纹
    for yy in range(y + 42, y + h - 9, 6):
        hline(img, x + 11, x + w - 12, yy, _c("#746654"))
        hline(img, x + 12, x + w - 13, yy + 1, _c("#978874"))
        for xx in range(x + 14 + (yy // 6 % 2) * 5, x + w - 14, 14):
            vline(img, xx, yy, yy + 2, _c("#6E6254"))
    # 四角库存标记（奶油/金色 L 形角标）
    for (cx, cy, sx, sy) in ((x + 8, y + 39, 1, 1), (x + w - 11, y + 39, -1, 1), (x + 8, y + h - 11, 1, -1), (x + w - 11, y + h - 11, -1, -1)):
        for k in range(6):
            px(img, cx + sx * k, cy, GOLD_LIGHT)
            px(img, cx, cy + sy * k, GOLD_LIGHT)
        px(img, cx, cy, WHITE)

    # ---------- 后排仓储货架（x+8..x+92）----------
    rx, ry, rw, rh = x + 6, y + 2, 86, 112
    # 立柱
    for px_ in (rx, rx + rw - 6):
        rect(img, px_, ry, 6, rh, INK)
        rect(img, px_ + 1, ry + 1, 4, rh - 2, _c("#6B4A33"))
        rect(img, px_ + 1, ry + 2, 1, rh - 4, _c("#A87950"))
    # 横梁 / 层板（三层）
    for ly in (ry + 2, ry + 38, ry + 74, ry + rh - 6):
        rect(img, rx, ly, rw, 6, INK)
        rect(img, rx + 1, ly + 1, rw - 2, 4, _c("#8E6040"))
        rect(img, rx + 2, ly + 1, rw - 4, 1, _c("#CF9A64"))
        rect(img, rx + 2, ly + 4, rw - 4, 1, _c("#5B3B28"))
    # 背板（深色）
    rect(img, rx + 6, ry + 8, rw - 12, rh - 16, _c("#3F2E26"))
    for gx in range(rx + 12, rx + rw - 8, 10):
        vline(img, gx, ry + 9, ry + rh - 9, _c("#4B372C"))
    # 顶层：小纸箱 + 罐子
    _cardboard_box(img, rx + 8, ry + 10, 30, 26, seed=3, label="star", tone=2)
    _cardboard_box(img, rx + 41, ry + 13, 28, 23, seed=4, label=None, tone=1)
    # 中层：收纳筐（蓝灰塑料筐）+ 卷纸/纸包
    bx, by = rx + 8, ry + 44
    rrect(img, bx, by + 3, 40, 24, 3, INK)
    rrect(img, bx + 2, by + 5, 36, 20, 2, _c("#4E7E82"))
    rect(img, bx + 3, by + 6, 34, 2, _c("#78B0AD"))
    for k in range(4):
        rect(img, bx + 7 + k * 8, by + 11, 4, 9, _c("#356066"))
        rect(img, bx + 7 + k * 8, by + 11, 2, 9, _c("#2A4C52"))
    rect(img, bx + 12, by + 2, 14, 4, INK)
    rect(img, bx + 13, by + 3, 12, 2, _c("#78B0AD"))
    # 筐里露出的瓶罐/布卷
    for k, (dx, col) in enumerate(((6, BRICK), (15, GOLD), (24, TEAL_LIGHT), (31, CREAM))):
        rrect(img, bx + dx, by - 6, 6, 12, 2, INK)
        rrect(img, bx + dx + 1, by - 5, 4, 10, 1, col)
        px(img, bx + dx + 1, by - 4, mix(col, WHITE, 0.5))
    _cardboard_box(img, rx + 52, ry + 44, 26, 24, seed=5, label="box", tone=0)
    # 底层：大纸箱 + 拖把桶
    _cardboard_box(img, rx + 8, ry + 78, 44, 28, seed=6, label="apple", tone=1)
    _cardboard_box(img, rx + 54, ry + 82, 25, 24, seed=7, label="leaf", tone=2)
    # 挂在货架右侧的库存记录夹板（无文字：图形勾选 + 夹子）
    cx0, cy0 = rx + rw - 2, ry + 40
    rrect(img, cx0 - 1, cy0 - 1, 15, 22, 2, INK)
    rrect(img, cx0, cy0, 13, 20, 1, _c("#EAD8B0"))
    rect(img, cx0 + 1, cy0 + 1, 11, 2, WHITE)
    rect(img, cx0 + 3, cy0, 7, 4, INK)
    rect(img, cx0 + 4, cy0 + 1, 5, 2, _c("#A6B0A8"))
    for k in range(3):
        yy = cy0 + 6 + k * 4
        hline(img, cx0 + 2, cx0 + 4, yy, _c("#E08A6A") if k == 0 else _c("#83938D"))
        hline(img, cx0 + 6, cx0 + 10, yy, _c("#6B7A72"))
        if k == 0:
            px(img, cx0 + 3, yy + 1, LEAF_DARK); px(img, cx0 + 4, yy + 2, LEAF_DARK)
    # 倚靠的扫把
    sx = x + 4
    pixel_line(img, sx + 4, y + 34, sx - 2, y + 108, INK, thick=3)
    pixel_line(img, sx + 4, y + 34, sx - 2, y + 108, _c("#C9925A"), thick=1)
    poly(img, [(sx - 8, y + 116), (sx + 6, y + 118), (sx + 2, y + 98), (sx - 4, y + 98)], INK)
    poly(img, [(sx - 6, y + 114), (sx + 4, y + 115), (sx + 1, y + 100), (sx - 3, y + 100)], _c("#D9B36A"))
    for k in range(3):
        pixel_line(img, sx - 4 + k * 3, y + 114, sx - 2 + k * 2, y + 104, _c("#8B5E39"))

    # ---------- 前景纸箱堆（右下）----------
    # 大箱
    _cardboard_box(img, x + 94, y + 72, 60, 46, seed=11, label="star", tape=True, tone=0)
    # 箱上小箱
    _cardboard_box(img, x + 104, y + 40, 42, 34, seed=12, label="apple", tape=True, tone=2)
    # 叠在最上面的小纸盒（略斜，用两段错位）
    _cardboard_box(img, x + 112, y + 20, 26, 21, seed=13, label=None, tape=False, tone=1)
    # 胶带卷 / 马克笔 / 小裁纸刀放在大箱上沿
    tx, ty = x + 132, y + 72
    rrect(img, tx - 1, ty - 7, 16, 9, 2, INK)
    rrect(img, tx, ty - 6, 14, 7, 2, _c("#E7CFA0"))
    ellipse(img, tx + 7, ty - 3, 4, 3, _c("#6E4A32"))
    ellipse(img, tx + 7, ty - 3, 2, 2, _c("#3F2E26"))
    px(img, tx + 2, ty - 5, WHITE)
    # 前方地面：小箱子 + 泡沫/纸卷
    _cardboard_box(img, x + 60, y + 96, 34, 28, seed=15, label="box", tape=True, tone=1)
    # 打勾库存标牌（插在最前大箱上）
    px0, py0 = x + 100, y + 84
    rect(img, px0 - 1, py0 - 1, 26, 20, INK)
    rect(img, px0, py0, 24, 18, CREAM)
    rect(img, px0, py0, 24, 2, WHITE)
    for k in range(3):
        yy = py0 + 5 + k * 4
        rect(img, px0 + 3, yy, 3, 3, _c("#D3B482"))
        px(img, px0 + 3, yy + 1, LEAF_DARK); px(img, px0 + 4, yy + 2, LEAF_DARK); px(img, px0 + 5, yy, LEAF_DARK)
        hline(img, px0 + 8, px0 + 19, yy + 1, _c("#83938D") if k else _c("#C9925A"))
    # 库存区域小招牌：“箱子图标 + 3 格库存条”立在货架前
    sx0, sy0 = x + 40, y + 4
    vline(img, sx0 + 8, sy0 + 14, sy0 + 30, INK, 2)
    rrect(img, sx0 - 1, sy0 - 1, 22, 17, 3, INK)
    rrect(img, sx0, sy0, 20, 15, 2, GOLD_LIGHT)
    rect(img, sx0 + 1, sy0 + 1, 18, 2, CREAM)
    rect(img, sx0 + 1, sy0 + 12, 18, 2, GOLD_MID)
    # 箱形图标
    rect(img, sx0 + 5, sy0 + 4, 10, 8, BRICK_DARK)
    rect(img, sx0 + 6, sy0 + 4, 8, 3, BRICK)
    rect(img, sx0 + 6, sy0 + 8, 8, 3, BRICK_MID)
    px(img, sx0 + 10, sy0 + 6, CREAM)
    px(img, sx0 + 9, sy0 + 6, CREAM_MID)


# ---------------------------------------------------------------------------
# 吊灯 / 出口 / 墙面装饰
# ---------------------------------------------------------------------------

def _pendant_lamp(img, cx, top_y=24, drop=38, r=17):
    """暖光搪瓷吊灯（从顶墙垂下）：灯罩 + 灯泡 + 光晕。"""
    # 光晕（先画在背景上）
    overlay_glow(img, cx, top_y + drop + 14, 72, 54, _c("#FFE0A0"), 26, density=0.45)
    overlay_glow(img, cx, top_y + drop + 12, 40, 30, _c("#FFEAC0"), 34, density=0.55)
    # 吸顶座
    rrect(img, cx - 8, top_y, 16, 7, 2, INK)
    rrect(img, cx - 6, top_y + 1, 12, 4, 1, _c("#8E6040"))
    rect(img, cx - 4, top_y + 1, 5, 1, _c("#D6A26A"))
    # 吊线
    rect(img, cx - 1, top_y + 7, 2, drop - 7, INK)
    rect(img, cx, top_y + 7, 1, drop - 7, _c("#9C7852"))
    # 灯罩（搪瓷：青绿外壁 + 奶油内沿）
    sy = top_y + drop
    poly(img, [(cx - 5, sy), (cx + 5, sy), (cx + r, sy + 16), (cx + r + 3, sy + 19), (cx - r - 3, sy + 19), (cx - r, sy + 16)], INK)
    poly(img, [(cx - 4, sy + 2), (cx + 4, sy + 2), (cx + r - 2, sy + 15), (cx + r, sy + 17), (cx - r, sy + 17), (cx - r + 2, sy + 15)], TEAL_MID)
    poly(img, [(cx - 4, sy + 2), (cx - 1, sy + 2), (cx - r + 4, sy + 15), (cx - r + 2, sy + 15)], TEAL_LIGHT)
    poly(img, [(cx + 1, sy + 2), (cx + 4, sy + 2), (cx + r - 2, sy + 15), (cx + r - 5, sy + 15)], TEAL_DARK)
    rect(img, cx - 3, sy + 3, 2, 5, TEAL_HI)
    # 灯口内侧暖黄
    ellipse(img, cx, sy + 18, r, 4, INK)
    ellipse(img, cx, sy + 17, r - 2, 3, _c("#FFF0B8"))
    ellipse(img, cx, sy + 17, r - 7, 2, _c("#FFE08A"))
    # 灯泡
    ellipse(img, cx, sy + 22, 5, 6, INK)
    ellipse(img, cx, sy + 22, 4, 5, _c("#FFE9A8"))
    ellipse(img, cx - 1, sy + 21, 2, 3, WHITE)
    # 光晕核心
    overlay_glow(img, cx, sy + 22, 18, 16, _c("#FFF1C8"), 56, density=0.7)


def _top_wall(img):
    """顶部墙面（0..24 行）：奶油灰泥 + 深木梁 + 窗 + 店铺徽记招牌 + 小彩旗。"""
    # 墙底
    rect(img, 0, 0, W, 24, CREAM_MID)
    rect(img, 0, 4, W, 15, WALL_LIGHT)
    # 灰泥颗粒
    speckle(img, 0, 4, W, 15, [CREAM, WALL, CREAM_DARK, mix(WALL, WHITE, 0.3)], 220, seed=3, max_len=7)
    speckle(img, 0, 11, W, 8, [CREAM_DARK, WALL_MID, mix(WALL, WHITE, 0.4)], 100, seed=4, max_len=5)
    # 顶部深木檐梁
    rect(img, 0, 0, W, 4, WOOD_DARK)
    rect(img, 0, 0, W, 1, WOOD_DEEP)
    rect(img, 0, 1, W, 1, WOOD)
    rect(img, 0, 3, W, 1, WOOD_DEEP)
    for gx in range(20, W, 46):
        rect(img, gx, 1, 2, 2, WOOD_MID)
    # 底部木踢脚
    rect(img, 0, 19, W, 5, WOOD_DARK)
    rect(img, 0, 19, W, 1, WOOD_LIGHT)
    rect(img, 0, 20, W, 1, WOOD_MID)
    rect(img, 0, 23, W, 1, INK)
    for gx in range(0, W, 128):
        vline(img, gx, 19, 23, WOOD_DEEP)
    # 深色木柱（把墙面分段）
    for px_ in (24, 182, 340, 618, 776, 934):
        rect(img, px_, 0, 8, 24, INK)
        rect(img, px_ + 1, 0, 6, 24, WOOD_DARK)
        rect(img, px_ + 2, 1, 2, 22, WOOD_MID)
        rect(img, px_ + 5, 2, 2, 21, WOOD_DEEP)
        rect(img, px_ + 1, 18, 6, 2, WOOD_LIGHT)
        rect(img, px_ + 1, 20, 6, 2, WOOD_DEEP)
        px(img, px_ + 4, 11, GOLD_MID)
        px(img, px_ + 4, 12, GOLD_DARK)
    # 两扇小横窗（左：x 58..156；右：x 796..894）
    for wx in (56, 794):
        ww, wh = 102, 15
        wy = 4
        rect(img, wx - 2, wy - 1, ww + 4, wh + 2, INK)
        rect(img, wx, wy, ww, wh, WOOD_DARK)
        rect(img, wx + 2, wy + 2, ww - 4, wh - 4, SKY_MID)
        # 晚霞/暖光玻璃渐变
        for k in range(wh - 4):
            col = mix(SKY, SKY_LIGHT, k / max(1, wh - 5))
            rect(img, wx + 2, wy + 2 + k, ww - 4, 1, col)
        # 玻璃反光
        for k in range(0, 22):
            px(img, wx + 6 + k, wy + 4 + k, SKY_HI)
            px(img, wx + 7 + k, wy + 4 + k, SKY_HI)
        # 窗棂
        for mx in (wx + ww // 3, wx + ww * 2 // 3):
            rect(img, mx - 1, wy + 2, 3, wh - 4, WOOD_DARK)
            rect(img, mx - 1, wy + 2, 1, wh - 4, WOOD_MID)
        rect(img, wx + 2, wy + wh // 2 - 1, ww - 4, 2, WOOD_DARK)
        # 小窗帘
        poly(img, [(wx + 2, wy + 2), (wx + 16, wy + 2), (wx + 10, wy + 12), (wx + 2, wy + 13)], BRICK_LIGHT)
        poly(img, [(wx + ww - 2, wy + 2), (wx + ww - 16, wy + 2), (wx + ww - 10, wy + 12), (wx + ww - 2, wy + 13)], BRICK_LIGHT)
        rect(img, wx + 3, wy + 2, 2, 9, BRICK_HI)
        rect(img, wx + ww - 5, wy + 2, 2, 9, BRICK_HI)
        # 窗台小盆栽
        rrect(img, wx + ww - 18, 18, 12, 5, 1, INK)
        rect(img, wx + ww - 17, 18, 10, 2, _c("#C97A52"))
        ellipse(img, wx + ww - 12, 16, 5, 4, LEAF_MID)
        px(img, wx + ww - 14, 15, LEAF_HI)
        px(img, wx + ww - 10, 14, _c("#F6B09A"))

    # 中央木招牌（店铺徽记：小遮阳棚 + 菜篮 + 叶子，无文字）
    sx0, sw = 392, 180
    rrect(img, sx0 - 2, 1, sw + 4, 22, 4, INK)
    rrect(img, sx0, 3, sw, 18, 3, WOOD_DARK)
    rrect(img, sx0 + 3, 5, sw - 6, 14, 2, _c("#F7D99A"))
    rect(img, sx0 + 6, 6, sw - 14, 2, _c("#FFEBB7"))
    rect(img, sx0 + 6, 16, sw - 12, 2, _c("#DBAE68"))
    # 左侧图形：小店铺
    ex, ey = sx0 + 16, 8
    poly(img, [(ex, ey + 9), (ex + 5, ey), (ex + 33, ey), (ex + 38, ey + 9)], INK)
    for i in range(4):
        col = BRICK if i % 2 == 0 else CREAM
        poly(img, [(ex + 2 + i * 8, ey + 8), (ex + 5 + i * 8, ey + 2), (ex + 11 + i * 8, ey + 2), (ex + 9 + i * 8, ey + 8)], col)
    rect(img, ex + 6, ey + 9, 26, 6, INK)
    rect(img, ex + 8, ey + 10, 22, 4, _c("#C96A4E"))
    rect(img, ex + 10, ey + 11, 6, 3, _c("#FFE6B0"))
    rect(img, ex + 22, ey + 10, 5, 5, WOOD_DARK)
    # 中间小圆点分隔
    for k in range(3):
        px(img, sx0 + 82 + k * 4, 12, BRICK_MID)
    # 右侧图形：菜篮 + 蔬果 + 叶子
    bx, by = sx0 + 112, 7
    poly(img, [(bx, by + 7), (bx + 34, by + 7), (bx + 29, by + 13), (bx + 5, by + 13)], INK)
    poly(img, [(bx + 2, by + 8), (bx + 32, by + 8), (bx + 28, by + 12), (bx + 6, by + 12)], _c("#C98C4B"))
    for k in range(3):
        hline(img, bx + 6 + k, bx + 28 - k, by + 9 + k * 1, _c("#8B5C31"))
    ellipse(img, bx + 9, by + 5, 6, 5, LEAF_DARK)
    ellipse(img, bx + 9, by + 5, 5, 4, _c("#7FA665"))
    ellipse(img, bx + 8, by + 4, 2, 2, LEAF_HI)
    ellipse(img, bx + 22, by + 5, 6, 5, INK)
    ellipse(img, bx + 22, by + 5, 5, 4, _c("#EE8E4A"))
    ellipse(img, bx + 21, by + 4, 2, 2, _c("#FFD38A"))
    ellipse(img, bx + 15, by + 3, 5, 4, INK)
    ellipse(img, bx + 15, by + 3, 4, 3, _c("#EDBB5A"))
    px(img, bx + 14, by + 2, _c("#FFF0B5"))
    rect(img, bx + 15, by - 1, 2, 4, _c("#6E452D"))
    # 招牌两侧小灯泡
    for lx in (sx0 + 4, sx0 + sw - 5):
        ellipse(img, lx, 12, 3, 3, INK)
        ellipse(img, lx, 12, 2, 2, GOLD_LIGHT)
        px(img, lx, 11, WHITE)
    overlay_glow(img, sx0 + sw // 2, 24, 110, 20, _c("#FFD98C"), 30, density=0.4)

    # 小彩旗串（左、右各一串，位于墙与地面交界处，垂到 y≈34）
    for (x0, x1, cols) in ((200, 334, (BRICK_LIGHT, GOLD_LIGHT, TEAL_LIGHT, CREAM, LEAF_LIGHT, ORANGE_HI)), (630, 764, (TEAL_LIGHT, GOLD_LIGHT, BRICK_LIGHT, LEAF_LIGHT, CREAM, ORANGE_HI))):
        n = 8
        for k in range(n + 1):
            t = k / n
            xx = int(x0 + (x1 - x0) * t)
            yy = 21 + int(math.sin(t * math.pi) * 7)
            px(img, xx, yy, INK)
            if k < n:
                nx = int(x0 + (x1 - x0) * (k + 0.5) / n)
                ny = 21 + int(math.sin((k + 0.5) / n * math.pi) * 7)
                c = cols[k % len(cols)]
                poly(img, [(nx - 6, ny), (nx + 6, ny), (nx, ny + 11)], INK)
                poly(img, [(nx - 4, ny + 1), (nx + 4, ny + 1), (nx, ny + 8)], c)
                px(img, nx - 1, ny + 2, mix(c, WHITE, 0.5))
                px(img, nx, ny + 6, mix(c, INK, 0.25))


def _side_walls(img):
    """左右墙边（24px 厚）：深木护墙板 + 高光 + 内侧踢脚/压条。"""
    for (x0, inner_left) in ((0, True), (W - 24, False)):
        rect(img, x0, 0, 24, H, WOOD_DARK)
        # 竖向木板
        for gx in range(x0, x0 + 24, 6):
            vline(img, gx, 24, H - 24, WOOD_DEEP)
            vline(img, gx + 1, 24, H - 24, WOOD)
        # 外沿暗边
        if inner_left:
            rect(img, 0, 0, 3, H, WOOD_DEEP)
            rect(img, 3, 0, 2, H, WOOD)
            vline(img, 21, 24, H - 24, WOOD_MID)
            vline(img, 22, 24, H - 24, WOOD_LIGHT)
            vline(img, 23, 0, H, INK)
        else:
            rect(img, W - 24, 0, 4, H, WOOD)
            rect(img, W - 20, 0, 2, H, WOOD_MID)
            rect(img, W - 6, 0, 3, H, WOOD_DEEP)
            rect(img, W - 3, 0, 3, H, INK)
            vline(img, W - 25, 24, H - 24, INK)
            vline(img, W - 24, 24, H - 24, WOOD_LIGHT)
        # 护墙板腰线
        for gy in (150, 340, 520):
            rect(img, x0 + 2, gy, 20, 4, WOOD_DEEP)
            rect(img, x0 + 3, gy, 18, 1, WOOD_LIGHT)
            rect(img, x0 + 3, gy + 3, 18, 1, WOOD_SHADOW)
        # 高光钉
        for gy in (70, 240, 430, 610):
            rect(img, x0 + 10, gy, 4, 4, GOLD_DARK)
            px(img, x0 + 10, gy, GOLD_HI)
            px(img, x0 + 11, gy + 1, GOLD_MID)
    # 两侧墙与地面交接阴影
    dither_region(img, 24, 24, 14, 656, _c("#2B3338"), alpha_val=85, density=0.5)
    dither_region(img, 922, 24, 14, 656, _c("#2B3338"), alpha_val=85, density=0.5)
    dither_region(img, 24, 24, 912, 12, _c("#2B3338"), alpha_val=75, density=0.5)


def _bottom_wall_and_exit(img):
    """底部墙边（24px）与中央出口（x 400..560 缺口）。"""
    # 左右底墙：深木/砖台基 + 顶部压条
    for (x0, ww) in ((0, 400), (560, 400)):
        rect(img, x0, H - 24, ww, 24, INK)
        rect(img, x0, H - 24, ww, 3, _c("#4A3123"))
        rect(img, x0, H - 24, ww, 1, WOOD_MID)
        rect(img, x0, H - 21, ww, 15, WOOD_DARK)
        rect(img, x0, H - 21, ww, 2, WOOD)
        for gx in range(x0 + 8, x0 + ww, 46):
            vline(img, gx, H - 19, H - 8, WOOD_DEEP)
            vline(img, gx + 1, H - 19, H - 8, WOOD)
        rect(img, x0, H - 8, ww, 8, WOOD_DEEP)
        rect(img, x0, H - 8, ww, 2, WOOD_DARK)
        rect(img, x0, H - 3, ww, 3, INK)
    # 出口缺口：地面继续延伸成暖色老砖门槛 + 一小段街面
    gx0, gx1 = 400, 560
    rect(img, gx0, H - 24, gx1 - gx0, 24, _c("#8B6B55"))
    brick_paving(img, gx0, H - 20, gx1 - gx0, 20, seed=9, base=_c("#C29878"), light=_c("#DDB89A"), dark=_c("#9C765C"), mortar=_c("#6B5447"), bw=20, bh=10)
    # 门槛木条
    rect(img, gx0 - 2, H - 28, gx1 - gx0 + 4, 8, INK)
    rect(img, gx0 - 1, H - 27, gx1 - gx0 + 2, 6, WOOD)
    rect(img, gx0, H - 27, gx1 - gx0, 2, WOOD_HI)
    rect(img, gx0, H - 23, gx1 - gx0, 2, WOOD_DARK)
    for gx in range(gx0 + 20, gx1, 32):
        vline(img, gx, H - 26, H - 22, WOOD_DEEP)
    # 门槛两侧防撞护角
    for ax in (gx0 - 5, gx1 - 6):
        rrect(img, ax, H - 31, 11, 11, 2, INK)
        rrect(img, ax + 1, H - 30, 9, 8, 2, GOLD_MID)
        rect(img, ax + 2, H - 30, 6, 2, GOLD_LIGHT)
        px(img, ax + 2, H - 29, GOLD_HI)
    # 门口两侧小盆栽（暖陶盆 + 绿植；摆在底墙前，略压地面）
    potted_plant(img, 372, H - 12, kind=0, scale=0.9)
    potted_plant(img, 588, H - 12, kind=1, scale=0.85)
    # 门边小地灯
    for lx in (388, 572):
        ellipse(img, lx, H - 34, 5, 5, INK)
        ellipse(img, lx, H - 34, 3, 3, GOLD_LIGHT)
        ellipse(img, lx, H - 34, 1, 1, WHITE)
        overlay_glow(img, lx, H - 34, 20, 18, _c("#FFD98C"), 46, density=0.6)
    # 出口方向小箭头（地面暖色嵌条，两个小箭头朝下）
    for k in range(2):
        yy = H - 62 - k * 12
        cx = 480
        col = GOLD_LIGHT if k == 0 else GOLD_MID
        for i in range(8):
            hline(img, cx - i * 2, cx + i * 2, yy + (7 - i) // 1, (0, 0, 0, 0)) if False else None
        poly(img, [(cx - 10, yy), (cx + 10, yy), (cx, yy + 8)], (40, 48, 46, 115))
        poly(img, [(cx - 7, yy), (cx + 7, yy), (cx, yy + 5)], col)


def _decor(img, rng):
    """入口地垫、收银台前小毯、边角绿植、地面暖光与落尘氛围。"""
    # ---- 入口迎宾地垫（砖红/奶油/青绿几何纹 + 流苏）----
    mx, my, mw, mh = 418, 634, 124, 44
    shadow_ellipse(img, mx + mw // 2, my + mh // 2 + 3, mw // 2 + 3, 10, 46)
    rect(img, mx - 2, my - 2, mw + 4, mh + 4, INK)
    rect(img, mx, my, mw, mh, BRICK_MID)
    rect(img, mx + 2, my + 2, mw - 4, 3, BRICK_LIGHT)
    rect(img, mx + 4, my + 6, mw - 8, mh - 12, CREAM_MID)
    rect(img, mx + 7, my + 9, mw - 14, mh - 18, BRICK)
    rect(img, mx + 7, my + 9, mw - 14, 2, BRICK_HI)
    # 菱形与条纹
    for k in range(5):
        cx = mx + 22 + k * 20
        cy = my + mh // 2
        poly(img, [(cx, cy - 8), (cx + 8, cy), (cx, cy + 8), (cx - 8, cy)], INK)
        poly(img, [(cx, cy - 6), (cx + 6, cy), (cx, cy + 6), (cx - 6, cy)], GOLD_LIGHT if k % 2 == 0 else TEAL_LIGHT)
        poly(img, [(cx, cy - 3), (cx + 3, cy), (cx, cy + 3), (cx - 3, cy)], CREAM)
        px(img, cx, cy, BRICK_MID)
    for yy in (my + 5, my + mh - 6):
        for xx in range(mx + 8, mx + mw - 6, 8):
            px(img, xx, yy, CREAM)
    # 流苏
    for xx in range(mx + 4, mx + mw - 2, 4):
        vline(img, xx, my + mh + 2, my + mh + 5, CREAM_MID)
        px(img, xx, my + mh + 6, CREAM_DARK)
    # 左下小角标（小叶子图案，无文字）
    overlay_glow(img, 480, 674, 74, 26, _c("#FFD98C"), 36, density=0.55)

    # ---- 收银台前小毯（青绿/奶油，几何边）----
    rx, ry, rw_, rh_ = 672, 598, 150, 26
    shadow_ellipse(img, rx + rw_ // 2, ry + rh_ // 2 + 2, rw_ // 2 + 2, 8, 44)
    rrect(img, rx - 2, ry - 2, rw_ + 4, rh_ + 4, 4, INK)
    rrect(img, rx, ry, rw_, rh_, 3, TEAL_MID)
    rrect(img, rx + 3, ry + 2, rw_ - 6, 3, 1, TEAL_LIGHT)
    for k in range(0, rw_ - 16, 14):
        poly(img, [(rx + 12 + k, ry + 7), (rx + 18 + k, ry + 7), (rx + 15 + k, ry + 12), (rx + 9 + k, ry + 12)], CREAM_MID)
        px(img, rx + 14 + k, ry + 17, GOLD_LIGHT)
        px(img, rx + 12 + k, ry + 20, TEAL_HI)
        px(img, rx + 16 + k, ry + 20, TEAL_HI)
    # 地毯流苏
    for xx in range(rx + 6, rx + rw_ - 4, 5):
        px(img, xx, ry + rh_ + 2, CREAM_MID)
        px(img, xx, ry + rh_ + 3, CREAM_DARK)

    # ---- 角落与墙边小盆栽 / 装饰 ----
    potted_plant(img, 48, 74, kind=2, scale=1.05)           # 左上角
    potted_plant(img, 912, 676, kind=0, scale=1.0)          # 右下角
    potted_plant(img, 64, 672, kind=3, scale=0.9)           # 左下角小花
    # 墙边小木凳（收银台旁）
    sx, sy = 888, 600
    rrect(img, sx - 24, sy - 10, 44, 8, 3, INK)
    rrect(img, sx - 22, sy - 8, 40, 5, 2, WOOD_LIGHT)
    rect(img, sx - 20, sy - 8, 30, 1, WOOD_HI)
    rect(img, sx - 20, sy, 4, 16, INK)
    rect(img, sx + 14, sy, 4, 16, INK)
    rect(img, sx - 19, sy + 1, 2, 14, WOOD_MID)
    rect(img, sx + 15, sy + 1, 2, 14, WOOD_MID)
    rect(img, sx - 16, sy + 5, 30, 3, WOOD_DARK)
    rect(img, sx - 16, sy + 5, 30, 1, WOOD_LIGHT)
    # 凳子上的小篮子
    bx, by = sx - 14, sy - 10
    ellipse(img, bx + 8, by - 6, 10, 8, INK)
    ellipse(img, bx + 8, by - 6, 8, 6, _c("#C9925A"))
    for k in range(3):
        hline(img, bx + 2 + k, bx + 13 - k, by - 9 + k * 2, _c("#8B5E39"))
        hline(img, bx + 3 + k, bx + 12 - k, by - 8 + k * 2, _c("#E4B57E"))
    ellipse(img, bx + 5, by - 9, 4, 4, BRICK_LIGHT)
    ellipse(img, bx + 11, by - 8, 4, 4, GOLD_LIGHT)
    px(img, bx + 4, by - 11, BRICK_HI)

    # ---- 地面暖光（吊灯下光池 + 左侧窗光斜照）----
    for (cx, cy, rx_, ry_) in ((118, 340, 116, 46), (482, 360, 130, 48), (836, 350, 112, 42)):
        overlay_glow(img, cx, cy, rx_, ry_, _c("#FFE2A8"), 30, density=0.42)
        overlay_glow(img, cx, cy, int(rx_ * 0.55), int(ry_ * 0.55), _c("#FFEAC0"), 30, density=0.55)
    # 左侧窗光斜照到地板上的光带
    for k in range(5):
        x0 = 60 + k * 20
        dither_region(img, x0, 110, 14, 190, _c("#FFF0C8"), alpha_val=24, density=0.34)
    # 右侧暖光
    dither_region(img, 780, 110, 120, 180, _c("#FFE9C0"), alpha_val=20, density=0.3)

    # 地面小细节：几片落叶/星点纸屑、小钱币
    for (lx, ly, col) in ((332, 618, _c("#E7A55F")), (338, 624, _c("#C77D48")), (606, 628, _c("#D9B36A")), (612, 632, _c("#A6C57F")), (856, 648, _c("#F3C26B")), (300, 590, _c("#D9B36A"))):
        ellipse(img, lx, ly, 3, 2, col)
        px(img, lx, ly, mix(col, WHITE, 0.5))
        px(img, lx + 1, ly + 1, mix(col, INK, 0.35))
    # 金币一枚（微光）
    ellipse(img, 622, 610, 4, 3, INK)
    ellipse(img, 622, 610, 3, 2, GOLD)
    px(img, 621, 609, GOLD_HI)
    overlay_glow(img, 622, 610, 10, 7, _c("#FFE08A"), 44, density=0.6)


def build_scene_shop():
    rng = random.Random(706)
    img = new(W, H, INK)
    # ---- 地板 ----
    wood_floor(img, 24, 24, 912, 656, seed=14, plank_h=19)
    # 地板边缘略压暗，突出中央暖光
    dither_region(img, 24, 24, 912, 24, _c("#3A2A25"), alpha_val=54, density=0.42)
    dither_region(img, 840, 24, 96, 656, _c("#3A2A25"), alpha_val=40, density=0.32)
    # 左上大窗斜光（暖色光带，落在地板与货架上方）
    for k in range(8):
        x0 = 50 + k * 26
        for yy in range(96, 300, 2):
            if rng.random() < 0.75:
                px(img, x0 + (yy - 96) // 4, yy, _c("#FFE3A8"))
                if rng.random() < 0.5:
                    px(img, x0 + 1 + (yy - 96) // 4, yy, _c("#FFEDC2"))
    # 左侧墙边阴影
    dither_region(img, 24, 24, 26, 656, _c("#3A2A25"), alpha_val=70, density=0.45)

    # ---- 墙体 ----
    _top_wall(img)
    _side_walls(img)

    # ---- 货架三组（先画，吊灯光晕后叠）----
    for (box, kind, icon) in ((SHELF_SNACKS, "snack", "snack"), (SHELF_DAILY, "daily", "daily"), (SHELF_STATIONERY, "stationery", "stationery")):
        sx, sy, sw, sh = _ib(*box)
        # 货架后方的地板阴影
        shadow_ellipse(img, sx + sw // 2, sy + sh + 2, sw // 2 + 6, 8, 54)
        _shelf(img, sx, sy, sw, sh, kind, rng, icon=icon)

    # ---- 库存区 ----
    _storage(img)

    # ---- 收银台 ----
    _counter(img)

    # ---- 吊灯（在货架上方、顶部墙面下）----
    for lx, drop in ((118, 32), (482, 30), (836, 34)):
        _pendant_lamp(img, lx, 24, drop=drop, r=17)

    # ---- 底墙 + 出口 ----
    _bottom_wall_and_exit(img)

    # ---- 入口地垫、收银台前小毯、绿植、光池等 ----
    _decor(img, rng)

    # ---- 全局轻微暖色暗角（增加层次，不改动对齐区域）----
    return img


if __name__ == "__main__":
    import os
    out = os.path.join(os.path.dirname(__file__), "preview")
    os.makedirs(out, exist_ok=True)
    im = build_scene_shop()
    save_png(im, os.path.join(out, "_scene_shop.png"))
    print("rendered scene_shop", im.size)
