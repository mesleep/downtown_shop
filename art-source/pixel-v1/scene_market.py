"""scene_market：农贸市场 1344×832（世界 y 向上 → 图像 y = 832 - (wy + h)）。
摊位/采购点严格对齐 locations.json：8 个 160×70 摊位 + 160×60 采购点；左中开口为市场出口。
"""
from __future__ import annotations

import math
import random

from palette import *  # noqa: F401,F403
from pixelkit import *  # noqa: F401,F403
from scene_common import *  # noqa: F401,F403

W, H = 1344, 832
STALL_TOP = [(220, 540), (500, 540), (780, 540), (1060, 540)]      # 图像上行（世界 y=540..610）
STALL_BOTTOM = [(220, 220), (500, 220), (780, 220), (1060, 220)]   # 图像下行（世界 y=220..290）
DESK = (590, 370, 160, 60)  # world x,y,w,h → image (590, 402, 160, 60)


def _c(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def _ib(wx, wy, ww, hh):
    return (wx, H - (wy + hh), ww, hh)


# ---------------------------------------------------------------------------
# 摊位
# ---------------------------------------------------------------------------

STALL_CFG = {
    "veg": dict(c1=_c("#6E9E6B"), c2=_c("#F6E6C4"), c1d=_c("#4F7E58"), backdrop=_c("#F4E6C8"), back_cols=(_c("#6E9E6B"), _c("#F4E6C8")),
                skirt=_c("#8A6A4A"), skirt_cols=(_c("#8A6A4A"), _c("#B08A5E")), emblem="veg", emblem_bg=_c("#E9F2D8"), emblem_fg=_c("#4F7E58")),
    "fruit": dict(c1=_c("#E39A45"), c2=_c("#FAEDCB"), c1d=_c("#BC7430"), backdrop=_c("#FBEBCB"), back_cols=(_c("#E39A45"), _c("#FBEBCB")),
                  skirt=_c("#8F6141"), skirt_cols=(_c("#8F6141"), _c("#C08A5B")), emblem="fruit", emblem_bg=_c("#FFF1D0"), emblem_fg=_c("#C25A3E")),
    "dry": dict(c1=_c("#A9754B"), c2=_c("#F3E3C0"), c1d=_c("#7C5435"), backdrop=_c("#F1DFBD"), back_cols=(_c("#A9754B"), _c("#F1DFBD")),
                skirt=_c("#7E5B40"), skirt_cols=(_c("#7E5B40"), _c("#A9825C")), emblem="dry", emblem_bg=_c("#F6E8C8"), emblem_fg=_c("#8B5A3A")),
    "grain": dict(c1=_c("#D8A744"), c2=_c("#FBF0CC"), c1d=_c("#AE7D2A"), backdrop=_c("#F6E7BE"), back_cols=(_c("#D8A744"), _c("#FBF0CC")),
                  skirt=_c("#7B5C3A"), skirt_cols=(_c("#7B5C3A"), _c("#A98152")), emblem="grain", emblem_bg=_c("#FFF2C8"), emblem_fg=_c("#B57B27")),
    "breakfast": dict(c1=_c("#C9654C"), c2=_c("#FBF0D2"), c1d=_c("#9A4734"), backdrop=_c("#FBEBCB"), back_cols=(_c("#C9654C"), _c("#FBEBCB")),
                      skirt=_c("#8C5D3D"), skirt_cols=(_c("#8C5D3D"), _c("#BD8A5E")), emblem="breakfast", emblem_bg=_c("#FFF1D4"), emblem_fg=_c("#C9654C")),
    "seasoning": dict(c1=_c("#87607E"), c2=_c("#F8E7D2"), c1d=_c("#634460"), backdrop=_c("#F3E4CE"), back_cols=(_c("#87607E"), _c("#F3E4CE")),
                      skirt=_c("#6E4A34"), skirt_cols=(_c("#6E4A34"), _c("#9E7150")), emblem="seasoning", emblem_bg=_c("#FFEED2"), emblem_fg=_c("#B5503B")),
    "meat": dict(c1=_c("#5A8A96"), c2=_c("#F4EFE2"), c1d=_c("#3E6B76"), backdrop=_c("#E9EEF0"), back_cols=(_c("#5A8A96"), _c("#E9EEF0")),
                 skirt=_c("#6B7A80"), skirt_cols=(_c("#6B7A80"), _c("#96A6AA")), emblem="meat", emblem_bg=_c("#F7EFE4"), emblem_fg=_c("#B5503B")),
    "household": dict(c1=_c("#4E7099"), c2=_c("#F6E9CB"), c1d=_c("#38557A"), backdrop=_c("#EBE9DD"), back_cols=(_c("#4E7099"), _c("#F1EAD6")),
                      skirt=_c("#82603F"), skirt_cols=(_c("#82603F"), _c("#B58D63")), emblem="household", emblem_bg=_c("#FFF0D2"), emblem_fg=_c("#3E6B76")),
}


def _stall_emblem(img, cx, cy, kind, bg, fg):
    """悬挂的摊位图形木牌（20×20 左右，无文字）。"""
    # 挂绳
    vline(img, cx - 5, cy - 1, cy + 3, INK)
    vline(img, cx + 5, cy - 1, cy + 3, INK)
    rrect(img, cx - 10, cy + 2, 20, 20, 5, INK)
    rrect(img, cx - 8, cy + 4, 16, 16, 4, WOOD_DARK)
    rrect(img, cx - 7, cy + 5, 14, 14, 3, bg)
    rect(img, cx - 5, cy + 5, 9, 1, WHITE)
    rect(img, cx - 5, cy + 17, 9, 1, mix(bg, fg, 0.28))
    # 图形
    if kind == "veg":
        ellipse(img, cx, cy + 12, 5, 4, fg)
        ellipse(img, cx - 1, cy + 11, 3, 2, _c("#B2CF8C"))
        pixel_line(img, cx, cy + 9, cx + 1, cy + 6, _c("#4F7E58"))
        px(img, cx + 2, cy + 6, _c("#7FA665")); px(img, cx - 2, cy + 7, _c("#7FA665"))
        px(img, cx + 2, cy + 13, _c("#F08B4A")); px(img, cx - 2, cy + 13, _c("#E2634A"))
    elif kind == "fruit":
        ellipse(img, cx, cy + 11, 5, 5, fg)
        ellipse(img, cx - 2, cy + 9, 2, 2, _c("#F6A58E"))
        px(img, cx + 1, cy + 6, _c("#6E452D")); px(img, cx + 2, cy + 5, _c("#7FA665")); px(img, cx + 3, cy + 4, _c("#A6C57F"))
        ellipse(img, cx - 4, cy + 14, 2, 2, _c("#F2C15A"))
    elif kind == "dry":
        ellipse(img, cx, cy + 10, 6, 4, fg)
        ellipse(img, cx - 2, cy + 9, 2, 1, _c("#F0D5AA"))
        rect(img, cx - 1, cy + 12, 3, 4, _c("#F2E3C4"))
        px(img, cx + 2, cy + 13, _c("#B88A5A")); px(img, cx - 3, cy + 13, _c("#B88A5A"))
        px(img, cx + 4, cy + 8, _c("#B54B3D")); px(img, cx - 4, cy + 8, _c("#B54B3D"))
    elif kind == "grain":
        # 麦穗
        pixel_line(img, cx, cy + 16, cx, cy + 7, fg, thick=2)
        for k in range(3):
            ellipse(img, cx - 3, cy + 8 + k * 3, 2, 1, fg)
            ellipse(img, cx + 3, cy + 8 + k * 3, 2, 1, fg)
            px(img, cx - 3, cy + 8 + k * 3, _c("#FFE08A")); px(img, cx + 3, cy + 8 + k * 3, _c("#FFE08A"))
        ellipse(img, cx, cy + 6, 2, 2, fg)
        px(img, cx, cy + 5, _c("#FFE08A"))
    elif kind == "breakfast":
        # 包子 + 热气
        ellipse(img, cx, cy + 12, 6, 4, fg)
        ellipse(img, cx, cy + 11, 5, 4, _c("#FFF4DC"))
        ellipse(img, cx - 1, cy + 10, 3, 2, WHITE)
        px(img, cx - 2, cy + 8, _c("#D9B98A")); px(img, cx, cy + 7, _c("#D9B98A")); px(img, cx + 2, cy + 8, _c("#D9B98A"))
        px(img, cx, cy + 9, _c("#C9A879"))
        px(img, cx - 2, cy + 14, _c("#D3B482")); px(img, cx + 2, cy + 14, _c("#D3B482"))
        px(img, cx - 3, cy + 6, _c("#C9B48C")); px(img, cx, cy + 5, _c("#C9B48C")); px(img, cx + 3, cy + 6, _c("#C9B48C"))
    elif kind == "seasoning":
        # 辣椒 + 蒜
        pixel_line(img, cx - 4, cy + 8, cx + 1, cy + 14, fg, thick=3)
        px(img, cx - 4, cy + 9, _c("#FF9A72")); px(img, cx - 4, cy + 8, _c("#50744C")); px(img, cx - 3, cy + 7, _c("#50744C"))
        ellipse(img, cx + 4, cy + 13, 3, 3, _c("#FFF2DC"))
        px(img, cx + 3, cy + 12, WHITE); px(img, cx + 5, cy + 14, _c("#D3B482"))
        px(img, cx + 4, cy + 9, _c("#B58A62"))
    elif kind == "meat":
        # 肉块 + 刀
        poly(img, [(cx - 6, cy + 14), (cx - 4, cy + 8), (cx + 5, cy + 8), (cx + 6, cy + 14)], fg)
        poly(img, [(cx - 4, cy + 12), (cx - 3, cy + 9), (cx + 3, cy + 9), (cx + 4, cy + 12)], _c("#F2A996"))
        px(img, cx - 2, cy + 10, _c("#FBE0D0")); px(img, cx + 1, cy + 11, _c("#FBE0D0"))
        pixel_line(img, cx + 3, cy + 7, cx + 7, cy + 4, _c("#98A7A6"), thick=2)
        px(img, cx - 5, cy + 15, _c("#7A3C30"))
    else:
        # 小桶 + 扫把
        poly(img, [(cx - 6, cy + 9), (cx + 2, cy + 9), (cx + 1, cy + 15), (cx - 5, cy + 15)], fg)
        rect(img, cx - 6, cy + 8, 9, 3, _c("#8FB7C9"))
        px(img, cx - 4, cy + 11, _c("#DCEEF2")); px(img, cx - 2, cy + 12, _c("#DCEEF2"))
        pixel_line(img, cx + 4, cy + 7, cx + 6, cy + 15, _c("#B78350"), thick=2)
        poly(img, [(cx + 3, cy + 14), (cx + 9, cy + 14), (cx + 8, cy + 17), (cx + 4, cy + 17)], _c("#D9B36A"))


def _goods_veg(img, x, y, w):
    by = y + 6
    produce_basket(img, x + 34, by, "greens", 0.74)
    produce_basket(img, x + 84, by, "tomatoes", 0.68)
    produce_basket(img, x + 126, by, "carrots", 0.66)


def _goods_fruit(img, x, y, w):
    by = y + 6
    produce_basket(img, x + 32, by, "apples", 0.7)
    produce_basket(img, x + 72, by, "oranges", 0.66)
    produce_basket(img, x + 110, by, "bananas", 0.66)
    produce_basket(img, x + 138, by, "grapes", 0.6)


def _goods_dry(img, x, y, w):
    by = y + 6
    produce_basket(img, x + 34, by, "mushrooms", 0.72)
    produce_basket(img, x + 76, by, "dates", 0.66)
    produce_basket(img, x + 112, by, "peanuts", 0.62)
    produce_basket(img, x + 140, by, "wolfberry", 0.56)
    # 挂着的干货串（木耳/红枣）
    for (gx, gy) in ((x + 50, y - 12), (x + 96, y - 10)):
        vline(img, gx, gy, gy + 6, _c("#8B5A38"))
        for k in range(3):
            ellipse(img, gx, gy + 8 + k * 4, 3, 3, INK)
            ellipse(img, gx, gy + 8 + k * 4, 2, 2, _c("#8B5A3A") if k % 2 == 0 else _c("#B54B3D"))
            px(img, gx - 1, gy + 7 + k * 4, _c("#E6BE8A"))


def _goods_grain(img, x, y, w):
    by = y + 6
    produce_basket(img, x + 26, by, "rice", 0.56)
    produce_basket(img, x + 66, by, "millet", 0.56)
    produce_basket(img, x + 105, by, "soy", 0.54)
    produce_basket(img, x + 140, by, "redbean", 0.5)
    # 油壶（两桶花生油）
    for (ox, col) in ((x + 152, _c("#F2C55E")), (x + 162, _c("#E6A93B"))):
        rrect(img, ox - 1, y - 10, 10, 16, 3, INK)
        rrect(img, ox + 1, y - 8, 6, 12, 2, col)
        rect(img, ox + 2, y - 7, 2, 7, _c("#FFF0B5"))
        rect(img, ox + 1, y - 1, 6, 4, CREAM)
        px(img, ox + 3, y + 1, _c("#B57B27")); px(img, ox + 4, y + 1, _c("#B57B27"))
        rect(img, ox + 2, y - 13, 4, 4, INK); rect(img, ox + 3, y - 12, 2, 2, _c("#D8452F"))


def _goods_breakfast(img, x, y, w):
    by = y + 8
    # 蒸笼堆（竹蒸笼，三层，冒热气）
    sx = x + 26
    for k in range(3):
        yy = by - 9 - k * 7
        rrect(img, sx - 15, yy - 1, 34, 8, 2, INK)
        rrect(img, sx - 13, yy, 30, 6, 2, _c("#C99A5A"))
        rect(img, sx - 11, yy, 26, 2, _c("#EFC789"))
        rect(img, sx - 11, yy + 4, 26, 1, _c("#8B6238"))
        for bx_ in range(sx - 10, sx + 14, 6):
            px(img, bx_, yy + 2, _c("#8B6238"))
        rrect(img, sx - 15, yy - 2, 34, 3, 1, INK)
        rect(img, sx - 12, yy - 1, 28, 1, _c("#E7BA7A"))
    # 蒸笼盖
    rrect(img, sx - 15, by - 34, 34, 6, 3, INK)
    rrect(img, sx - 12, by - 33, 28, 4, 2, _c("#D9B074"))
    rect(img, sx - 8, by - 34, 14, 2, _c("#F6D8A4"))
    rect(img, sx - 3, by - 38, 6, 4, INK); rect(img, sx - 2, by - 37, 4, 3, _c("#B9854E"))
    # 蒸汽（白/奶油，半透明抖动）
    for (wx, wy, segs) in ((sx - 8, by - 42, 12), (sx + 2, by - 46, 16), (sx + 11, by - 40, 11)):
        for k in range(segs):
            px(img, wx + int(math.sin(k * 0.7) * 3), wy - k, (255, 249, 236, 150 if k < segs - 4 else 90))
            px(img, wx + 1 + int(math.sin(k * 0.7 + 0.8) * 3), wy - k, (255, 243, 220, 110))
            if k % 4 == 0:
                px(img, wx + 2 + int(math.sin(k * 0.6) * 3), wy - k, (255, 250, 238, 80))
    # 油条盘（竹匾）
    tx = x + 78
    produce_basket(img, tx, by, "peanuts", 0.0) if False else None
    ellipse(img, tx, by - 4, 22, 8, INK)
    ellipse(img, tx, by - 5, 20, 7, _c("#E4BE80"))
    ellipse(img, tx, by - 6, 17, 5, _c("#F3D7A2"))
    for k in range(4):
        gx = tx - 14 + k * 8
        gy = by - 8 - (k % 2) * 2
        for t in range(13):
            px(img, gx + t, gy + int(math.sin(t * 0.5 + k) * 1.6), INK)
            px(img, gx + t, gy + 1 + int(math.sin(t * 0.5 + k) * 1.6), _c("#E7AE52"))
            px(img, gx + t, gy - 1 + int(math.sin(t * 0.5 + k) * 1.6) + 1, _c("#F8CF78"))
            if t % 4 == 0:
                px(img, gx + t, gy - 1 + int(math.sin(t * 0.5 + k) * 1.6), _c("#FFE3A0"))
    # 豆浆锅（带勺）+ 小碗
    dx = x + 118
    rrect(img, dx - 14, by - 18, 28, 15, 4, INK)
    rrect(img, dx - 12, by - 16, 24, 11, 3, _c("#9CA9A4"))
    rrect(img, dx - 10, by - 15, 20, 6, 3, _c("#F6E7C4"))
    ellipse(img, dx, by - 10, 9, 3, _c("#FFF4DA"))
    ellipse(img, dx - 2, by - 11, 4, 2, WHITE)
    pixel_line(img, dx + 7, by - 13, dx + 16, by - 19, _c("#6E4A32"), thick=2)
    px(img, dx + 16, by - 20, _c("#C9925A"))
    for k in range(2):
        ellipse(img, dx + 20 + k * 8, by - 5, 4, 3, INK)
        ellipse(img, dx + 20 + k * 8, by - 6, 3, 2, CREAM)
        px(img, dx + 19 + k * 8, by - 7, WHITE)
    # 热气小团（右侧）
    for k in range(5):
        px(img, dx + 2 + (k % 2) * 3, by - 22 - k * 2, (255, 249, 236, 130 - k * 16))


def _goods_seasoning(img, x, y, w):
    by = y + 6
    produce_basket(img, x + 26, by, "sauce", 0.72)
    produce_basket(img, x + 70, by, "oil", 0.68)
    produce_basket(img, x + 110, by, "chilies", 0.66)
    produce_basket(img, x + 142, by, "garlic", 0.5)
    # 挂着的辣椒串 & 香料袋
    for gx in (x + 44, x + 88):
        vline(img, gx, y - 12, y - 2, _c("#8B5A38"), 1)
        for k in range(4):
            px(img, gx - 3 + (k % 2) * 2, y - 2 + k * 3, _c("#D84B37"))
            px(img, gx - 2 + (k % 2) * 2, y - 2 + k * 3, _c("#F17A56"))
            px(img, gx - 1 + (k % 2) * 2, y - 1 + k * 3, _c("#A53A2C"))
            px(img, gx + 1 + (k % 2) * 2, y - 1 + k * 3, _c("#D84B37"))
        px(img, gx, y + 10, _c("#50744C")); px(img, gx + 1, y + 11, _c("#7FA665"))


def _goods_meat(img, x, y, w):
    by = y + 8
    # 横杆 + 挂着的香肠/腊肉
    rect(img, x + 8, y - 14, w - 16, 3, INK)
    rect(img, x + 10, y - 13, w - 20, 1, _c("#B8C4BE"))
    for sx in (x + 16, x + 60, x + 104, x + 146):
        vline(img, sx, y - 12, y - 1, _c("#8B5A38"), 1)
    produce_basket(img, x + 30, by, "sausages", 0.64)
    produce_basket(img, x + 78, by, "sausages", 0.64)
    produce_basket(img, x + 124, by, "meat", 0.68)
    # 电子秤/老秤（在右端）
    lx = x + 148
    rrect(img, lx - 5, y - 2, 12, 12, 2, INK)
    rrect(img, lx - 3, y, 8, 8, 1, CREAM)
    rect(img, lx - 1, y + 2, 4, 2, _c("#6E7A76"))
    px(img, lx + 1, y + 3, BRICK)
    rrect(img, lx - 7, y + 8, 16, 4, 1, INK)
    rect(img, lx - 5, y + 9, 12, 2, _c("#B8C4BE"))


def _goods_household(img, x, y, w):
    by = y + 6
    produce_basket(img, x + 28, by, "household", 0.72)
    # 叠放的塑料盆
    for k in range(3):
        c = [_c("#D85C49"), _c("#4E9C95"), _c("#E8B654")][k]
        ellipse(img, x + 86, by - 4 - k * 4, 18 - k * 1, 6, INK)
        ellipse(img, x + 86, by - 5 - k * 4, 16 - k, 5, c)
        ellipse(img, x + 84, by - 7 - k * 4, 8, 2, mix(c, WHITE, 0.45))
        ellipse(img, x + 86, by - 6 - k * 4, 10, 2, mix(c, INK, 0.18))
    # 竹扫把两把
    for k, ox in enumerate((x + 124, x + 140)):
        pixel_line(img, ox, y - 22, ox + 3, by - 2, INK, thick=3)
        pixel_line(img, ox, y - 22, ox + 3, by - 2, _c("#C9925A"), thick=1)
        poly(img, [(ox + 1, by - 2), (ox + 8, by - 2), (ox + 9, by + 8), (ox + 1, by + 8)], INK)
        poly(img, [(ox + 2, by), (ox + 7, by), (ox + 8, by + 6), (ox + 2, by + 6)], _c("#D9B36A"))
        for kk in range(3):
            vline(img, ox + 3 + kk * 2, by, by + 6, _c("#8B5E39"))
    # 保温杯/搪瓷杯挂一排
    for k in range(3):
        gx = x + 24 + k * 14
        rect(img, gx, y - 10, 8, 10, INK)
        rect(img, gx + 1, y - 9, 6, 8, [_c("#D85C49"), _c("#E8B654"), _c("#4E9C95")][k])
        rect(img, gx + 2, y - 8, 2, 4, WHITE)
        px(img, gx + 3, y - 4, CREAM); px(img, gx + 4, y - 4, CREAM)
        px(img, gx + 8, y - 6, INK); px(img, gx + 9, y - 6, INK); px(img, gx + 9, y - 5, INK)


STALL_GOODS = {"veg": _goods_veg, "fruit": _goods_fruit, "dry": _goods_dry, "grain": _goods_grain,
               "breakfast": _goods_breakfast, "seasoning": _goods_seasoning, "meat": _goods_meat, "household": _goods_household}


def _stall(img, x, y, w, h, kind, rng, lantern=True):
    """市场摊位（严格落在 x,y,w,h = 160×70 内）。"""
    cfg = STALL_CFG[kind]
    # 地面投影（摊前，略溢出 box 下沿 2px 属光影）
    shadow_ellipse(img, x + w // 2, y + h - 2, w // 2 + 2, 7, 62)
    dither_region(img, x + 6, y + h - 4, w - 12, 6, _c("#263336"), alpha_val=76, density=0.5)
    # 后立柱（先画，被棚遮住上端）
    for px_ in (x + 4, x + w - 10):
        rect(img, px_, y + 14, 6, h - 16, INK)
        rect(img, px_ + 1, y + 15, 4, h - 18, WOOD_DARK)
        rect(img, px_ + 1, y + 16, 1, h - 20, WOOD_LIGHT)
        rect(img, px_ + 3, y + 18, 1, h - 22, WOOD_DEEP)
    # 后帘布（条纹/纯色）
    bx0, bx1 = x + 9, x + w - 9
    by0, by1 = y + 20, y + 44
    rect(img, bx0 - 1, by0 - 1, bx1 - bx0 + 2, by1 - by0 + 2, INK)
    rect(img, bx0, by0, bx1 - bx0, by1 - by0, cfg["backdrop"])
    for k, gx in enumerate(range(bx0, bx1, 12)):
        rect(img, gx, by0, 6, by1 - by0, cfg["back_cols"][0] if k % 2 == 0 else cfg["back_cols"][1])
        rect(img, gx + 1, by0, 2, by1 - by0, mix(cfg["back_cols"][0], WHITE, 0.35) if k % 2 == 0 else WHITE)
        vline(img, gx + 8, by0, by1 - 1, mix(cfg["backdrop"], INK, 0.22))
    rect(img, bx0, by0, bx1 - bx0, 2, WHITE)
    rect(img, bx0, by1 - 3, bx1 - bx0, 3, mix(cfg["backdrop"], INK, 0.2))
    # 挂着的商品/装饰（后帘前）
    # 小价签/纸牌两张
    paper_sign(img, x + 104, y + 27, 16, 13, base=CREAM, accent=cfg["c1d"], lines=2, tab=False)
    paper_sign(img, x + 127, y + 30, 13, 11, base=CREAM, accent=cfg["c1d"], lines=1, tab=False)
    # 摊位商品（放在台面高度，须在台面/桌前绘制）
    table_y = y + 43
    # 木台面
    rect(img, x + 7, table_y - 2, w - 14, 8, INK)
    rect(img, x + 8, table_y - 1, w - 16, 5, WOOD_LIGHT)
    rect(img, x + 9, table_y - 1, w - 18, 2, WOOD_HI)
    rect(img, x + 9, table_y + 3, w - 18, 2, WOOD_DARK)
    # 前裙（布/木板）
    sk0, sk1 = y + 47, y + 68
    rect(img, x + 8, sk0, w - 16, sk1 - sk0, INK)
    rect(img, x + 10, sk0 + 1, w - 20, sk1 - sk0 - 2, cfg["skirt"])
    for gx in range(x + 10, x + w - 10, 16):
        rect(img, gx + 2, sk0 + 1, 8, sk1 - sk0 - 2, cfg["skirt_cols"][1] if ((gx - x) // 16) % 2 == 0 else cfg["skirt_cols"][0])
        rect(img, gx + 3, sk0 + 2, 2, sk1 - sk0 - 6, mix(cfg["skirt_cols"][1], WHITE, 0.3))
        vline(img, gx + 12, sk0 + 2, sk1 - 3, mix(cfg["skirt"], INK, 0.35))
    # 前裙上的菱形小纹样
    for k in range(3):
        cx = x + 32 + k * 48
        cy = y + 56
        poly(img, [(cx, cy - 5), (cx + 6, cy), (cx, cy + 5), (cx - 6, cy)], INK)
        poly(img, [(cx, cy - 3), (cx + 4, cy), (cx, cy + 3), (cx - 4, cy)], cfg["c2"])
        poly(img, [(cx, cy - 1), (cx + 1, cy), (cx, cy + 1), (cx - 1, cy)], cfg["c1d"])
    # 前裙下沿流苏/木条
    rect(img, x + 10, sk1 - 4, w - 20, 3, mix(cfg["skirt"], INK, 0.3))
    rect(img, x + 10, sk1 - 4, w - 20, 1, mix(cfg["skirt_cols"][1], WHITE, 0.2))
    for gx in range(x + 14, x + w - 12, 9):
        px(img, gx, sk1 - 1, INK)
        px(img, gx + 1, sk1, cfg["skirt_cols"][1])
    # 商品本体（在台面之上绘制，底部落在 table_y 附近）
    STALL_GOODS[kind](img, x + 4, y + 33, w - 8)
    # 前柱脚/桌腿
    for px_ in (x + 4, x + w - 10):
        rrect(img, px_ - 1, y + h - 12, 8, 11, 2, INK)
        rrect(img, px_, y + h - 11, 6, 8, 1, WOOD_DARK)
        rect(img, px_ + 1, y + h - 10, 2, 6, WOOD_MID)
    # 摊前小木牌价签（挂在台沿）
    for k, (tx, col) in enumerate(((x + 26, BRICK), (x + 74, _c("#3A8782")), (x + 118, BRICK))):
        hanging_tag(img, tx, table_y + 5, w=14, h=8, base=CREAM, accent=col, string_col=None)
    # 棚布（最上层）
    striped_awning(img, x + 6, y, w - 12, 24, cfg["c1"], cfg["c2"], stripe=19, scallop=6, shadow=True, top_dark=cfg["c1d"])
    # 棚顶小旗 / 编号圆牌
    px0 = x + w // 2
    vline(img, px0, y - 7, y + 1, INK, 2)
    poly(img, [(px0 + 1, y - 8), (px0 + 13, y - 4), (px0 + 1, y)], cfg["c1d"])
    px(img, px0 + 3, y - 5, cfg["c2"])
    # 悬挂的图形木牌（摊位识别）
    _stall_emblem(img, x + 26, y + 28, cfg["emblem"], cfg["emblem_bg"], cfg["emblem_fg"])
    # 小灯笼（挂棚角）
    if lantern:
        lx = x + w - 18
        rrect(img, lx - 4, y + 16, 8, 5, 1, INK)
        rect(img, lx - 3, y + 17, 6, 2, GOLD)
        mini_lantern(img, lx, y + 20, size=4, glow=True, cord=2, tassel=3)
    # 摊前地面：小凳 / 菜筐 / 小牌子
    if kind in ("breakfast", "seasoning", "household"):
        # 小木凳
        sx_, sy_ = x + w - 26, y + h + 6
        rrect(img, sx_ - 10, sy_ - 10, 20, 5, 2, INK)
        rrect(img, sx_ - 8, sy_ - 8, 16, 3, 1, WOOD_LIGHT)
        rect(img, sx_ - 7, sy_ - 5, 3, 10, INK)
        rect(img, sx_ + 5, sy_ - 5, 3, 10, INK)
        rect(img, sx_ - 6, sy_ - 4, 1, 8, WOOD_MID)
        rect(img, sx_ + 6, sy_ - 4, 1, 8, WOOD_MID)
    if kind in ("veg", "fruit", "grain"):
        # 摊前小竹筐
        bx_, by_ = x + 22, y + h + 12
        produce_basket(img, bx_ + 8, by_, "greens" if kind == "veg" else ("oranges" if kind == "fruit" else "corn"), 0.5)


# ---------------------------------------------------------------------------
# 采购点（160×60）：金色台布 + 木桌 + 秤/账本/算盘/钱箱/小旗
# ---------------------------------------------------------------------------

def _procurement_desk(img, x, y, w, h):
    # 投影
    shadow_ellipse(img, x + w // 2, y + h - 1, w // 2 + 4, 8, 64)
    # 顶部门楣小招牌（在 box 内 y..y+15）
    sx0, sy0, sw, sh = x + 32, y, 96, 16
    rrect(img, sx0, sy0, sw, sh, 4, INK)
    rrect(img, sx0 + 2, sy0 + 2, sw - 4, sh - 4, 3, WOOD_DARK)
    rrect(img, sx0 + 4, sy0 + 3, sw - 8, sh - 6, 2, _c("#F7D387"))
    rect(img, sx0 + 7, sy0 + 4, sw - 18, 1, _c("#FFF0BF"))
    # 天平图形（居中，金色 + 深色）
    cx = x + w // 2
    vline(img, cx, sy0 + 4, sy0 + 11, WOOD_DARK, 2)
    hline(img, cx - 10, cx + 10, sy0 + 5, WOOD_DARK, 2)
    for dx in (-10, 10):
        poly(img, [(cx + dx - 4, sy0 + 9), (cx + dx + 4, sy0 + 9), (cx + dx, sy0 + 12)], BRICK_MID)
        px(img, cx + dx, sy0 + 5, GOLD_DARK)
    ellipse(img, cx, sy0 + 4, 2, 2, BRICK)
    px(img, cx - 1, sy0 + 3, GOLD_HI)
    # 招牌两侧金币
    for dx in (-34, 34):
        ellipse(img, cx + dx, sy0 + 8, 4, 4, INK)
        ellipse(img, cx + dx, sy0 + 8, 3, 3, GOLD)
        px(img, cx + dx, sy0 + 8, BRICK_DARK)
        px(img, cx + dx - 2, sy0 + 6, GOLD_HI)
    # 立柱
    for px_ in (x + 4, x + w - 10):
        rect(img, px_, y + 12, 6, h - 14, INK)
        rect(img, px_ + 1, y + 13, 4, h - 16, WOOD_DARK)
        rect(img, px_ + 1, y + 14, 1, h - 18, WOOD_LIGHT)
    # 金色台布主体（桌面 + 垂布）
    top_y = y + 16
    # 桌后沿/桌面
    rect(img, x + 8, top_y, w - 16, 9, INK)
    rect(img, x + 10, top_y + 1, w - 20, 6, _c("#F2C55E"))
    rect(img, x + 11, top_y + 1, w - 22, 2, _c("#FFE7A0"))
    rect(img, x + 11, top_y + 6, w - 22, 2, GOLD_MID)
    # 垂布（金黄色 + 砖红滚边 + 折褶 + 中心徽记）
    cloth_y = top_y + 7
    cloth_h = y + h - 6 - cloth_y
    rect(img, x + 8, cloth_y, w - 16, cloth_h, INK)
    rect(img, x + 10, cloth_y + 1, w - 20, cloth_h - 2, _c("#E8B24D"))
    # 折褶受光
    for k, gx in enumerate(range(x + 12, x + w - 12, 13)):
        rect(img, gx, cloth_y + 2, 6, cloth_h - 4, _c("#F4CB6C") if k % 2 == 0 else _c("#D9A23E"))
        rect(img, gx + 1, cloth_y + 3, 2, cloth_h - 8, _c("#FBE09A"))
        vline(img, gx + 9, cloth_y + 3, cloth_y + cloth_h - 4, _c("#B98530"))
    # 底部流苏 + 砖红滚边
    rect(img, x + 10, cloth_y + cloth_h - 5, w - 20, 3, BRICK)
    rect(img, x + 10, cloth_y + cloth_h - 5, w - 20, 1, BRICK_LIGHT)
    for gx in range(x + 13, x + w - 12, 5):
        px(img, gx, cloth_y + cloth_h - 1, _c("#D9A23E"))
        px(img, gx, cloth_y + cloth_h, GOLD_MID)
        px(img, gx, cloth_y + cloth_h + 1, GOLD_DARK)
    # 中心徽记圆牌（金底 + 菜篮 + 铜钱）
    ccx, ccy = x + w // 2, cloth_y + 13
    ellipse(img, ccx, ccy, 12, 11, INK)
    ellipse(img, ccx, ccy, 10, 9, CREAM)
    ellipse(img, ccx, ccy, 8, 7, _c("#F7D387"))
    poly(img, [(ccx - 7, ccy - 1), (ccx + 7, ccy - 1), (ccx + 5, ccy + 5), (ccx - 5, ccy + 5)], WOOD_DARK)
    hline(img, ccx - 6, ccx + 6, ccy, _c("#E7B874"))
    hline(img, ccx - 5, ccx + 5, ccy + 2, _c("#B9854E"))
    ellipse(img, ccx - 3, ccy - 3, 3, 2, LEAF_MID); px(img, ccx - 4, ccy - 4, LEAF_HI)
    ellipse(img, ccx + 3, ccy - 3, 3, 2, BRICK); px(img, ccx + 2, ccy - 4, BRICK_HI)
    px(img, ccx, ccy - 5, GOLD_HI)
    # 左右小铜钱扣
    for dx in (-40, 40):
        ellipse(img, x + w // 2 + dx, cloth_y + 11, 5, 5, INK)
        ellipse(img, x + w // 2 + dx, cloth_y + 11, 4, 4, GOLD)
        rect(img, x + w // 2 + dx - 1, cloth_y + 10, 3, 3, _c("#B57B2A"))
        px(img, x + w // 2 + dx - 1, cloth_y + 9, GOLD_HI)
    # 桌脚
    for px_ in (x + 8, x + w - 16):
        rect(img, px_, y + h - 8, 8, 8, INK)
        rect(img, px_ + 1, y + h - 7, 6, 6, WOOD_DARK)
        rect(img, px_ + 1, y + h - 7, 2, 6, WOOD_MID)

    # ---- 台面道具（底部落在 top_y+1..top_y+7）----
    base_y = top_y + 8
    # 账本（翻开，奶油纸 + 红色封边 + 铅笔）
    lx = x + 20
    poly(img, [(lx, base_y - 1), (lx + 20, base_y - 4), (lx + 40, base_y - 1), (lx + 37, base_y + 4), (lx + 20, base_y + 2), (lx + 3, base_y + 4)], INK)
    poly(img, [(lx + 1, base_y - 1), (lx + 20, base_y - 3), (lx + 39, base_y - 1), (lx + 36, base_y + 2), (lx + 20, base_y + 1), (lx + 4, base_y + 2)], CREAM)
    poly(img, [(lx + 2, base_y - 1), (lx + 20, base_y - 2), (lx + 37, base_y - 1), (lx + 20, base_y - 1)], WHITE)
    hline(img, lx + 7, lx + 16, base_y, _c("#BFA57A")); hline(img, lx + 24, lx + 33, base_y, _c("#BFA57A"))
    hline(img, lx + 8, lx + 15, base_y + 1, _c("#BFA57A")); hline(img, lx + 25, lx + 32, base_y + 1, _c("#BFA57A"))
    pixel_line(img, lx + 31, base_y - 7, lx + 40, base_y - 11, INK, thick=3)
    pixel_line(img, lx + 31, base_y - 7, lx + 40, base_y - 11, GOLD, thick=1)
    # 算盘（木框 + 珠）
    ax, ay = x + 68, base_y - 16
    rrect(img, ax, ay, 32, 15, 2, INK)
    rrect(img, ax + 2, ay + 2, 28, 11, 1, _c("#B47E4D"))
    rect(img, ax + 4, ay + 4, 24, 7, _c("#5C3E2C"))
    hline(img, ax + 4, ax + 27, ay + 7, _c("#3F2A1E"))
    for k in range(7):
        gx = ax + 6 + k * 4
        vline(img, gx, ay + 4, ay + 11, _c("#D6A26A"))
        for by_ in (ay + 4, ay + 9) if k % 2 == 0 else (ay + 6, ay + 10):
            ellipse(img, gx, by_, 2, 2, _c("#F2C55E") if k % 2 == 0 else BRICK_LIGHT)
            px(img, gx - 1, by_ - 1, GOLD_HI)
    # 铜天平（立式）
    bx = x + 116
    # 底座
    rrect(img, bx - 10, base_y - 4, 20, 5, 2, INK)
    rrect(img, bx - 8, base_y - 3, 16, 3, 1, _c("#C98C4B"))
    vline(img, bx, base_y - 26, base_y - 4, INK, 3)
    vline(img, bx, base_y - 25, base_y - 5, GOLD, 1)
    # 横梁
    hline(img, bx - 18, bx + 18, base_y - 25, INK, 4)
    hline(img, bx - 17, bx + 17, base_y - 25, GOLD, 2)
    px(img, bx, base_y - 27, GOLD_HI)
    ellipse(img, bx, base_y - 28, 3, 3, INK); ellipse(img, bx, base_y - 28, 2, 2, GOLD_LIGHT)
    # 吊盘
    for dx in (-17, 17):
        pixel_line(img, bx + dx, base_y - 24, bx + dx - 6, base_y - 12, INK, thick=1)
        pixel_line(img, bx + dx, base_y - 24, bx + dx + 6, base_y - 12, INK, thick=1)
        ellipse(img, bx + dx, base_y - 11, 8, 3, INK)
        ellipse(img, bx + dx, base_y - 11, 6, 2, GOLD)
        ellipse(img, bx + dx, base_y - 12, 5, 1, GOLD_HI)
    # 盘上放的橙子/小番茄
    ellipse(img, bx - 19, base_y - 14, 4, 4, INK); ellipse(img, bx - 19, base_y - 14, 3, 3, _c("#EE8E4A")); px(img, bx - 21, base_y - 16, _c("#FFD38A"))
    ellipse(img, bx + 16, base_y - 14, 4, 4, INK); ellipse(img, bx + 16, base_y - 14, 3, 3, _c("#E2634A")); px(img, bx + 14, base_y - 16, _c("#FFB59A"))
    # 钱箱（右端，木 + 金扣）
    cx0 = x + w - 34
    rrect(img, cx0, base_y - 16, 22, 16, 3, INK)
    rrect(img, cx0 + 2, base_y - 14, 18, 13, 2, _c("#8C5D36"))
    rect(img, cx0 + 3, base_y - 14, 16, 2, _c("#C48E55"))
    rect(img, cx0 + 3, base_y - 8, 16, 2, _c("#5B3B28"))
    rect(img, cx0 + 9, base_y - 11, 5, 4, GOLD)
    px(img, cx0 + 10, base_y - 11, GOLD_HI)
    px(img, cx0 + 12, base_y - 9, GOLD_DARK)
    # 从钱箱露出的钞票/硬币
    poly(img, [(cx0 + 12, base_y - 16), (cx0 + 22, base_y - 20), (cx0 + 25, base_y - 16), (cx0 + 15, base_y - 13)], LEAF_MID)
    px(img, cx0 + 17, base_y - 18, LEAF_HI)
    ellipse(img, cx0 + 15, base_y - 17, 3, 2, GOLD_LIGHT)
    px(img, cx0 + 15, base_y - 17, GOLD_HI)
    # 小印章 & 印泥
    ellipse(img, x + 140, base_y - 4, 6, 4, INK); ellipse(img, x + 140, base_y - 5, 4, 3, BRICK); px(img, x + 139, base_y - 6, BRICK_HI)
    rrect(img, x + 146, base_y - 11, 7, 9, 2, INK); rrect(img, x + 147, base_y - 10, 5, 7, 1, _c("#C9925A"))


# ---------------------------------------------------------------------------
# 顶部围墙 / 侧墙 / 出口
# ---------------------------------------------------------------------------

def _top_wall(img):
    # 顶部 32px：瓦檐压顶 + 青红砖墙 + 底部石基座
    # 瓦檐（顶 0..9）
    roof_tiles(img, -10, 0, W + 20, 12, cols=dict(base=_c("#4F646C"), light=_c("#7B9098"), dark=_c("#35464F"), deep=_c("#26343D"), ridge=_c("#8FA3AA"), warm=_c("#D9A86B")),
               upturn=False, ridge=True, eave_t=5, taper=0)
    # 砖墙 10..27
    brick_wall(img, 0, 10, W, 17, seed=31, base=_c("#C1755C"), light=_c("#DE8F72"), dark=_c("#9E5745"), deep=_c("#7C4035"), mortar=_c("#E3C6A6"), bw=22, bh=8)
    # 墙顶落影 & 墙脚暗部
    dither_region(img, 0, 10, W, 5, _c("#3A2E2A"), alpha_val=86, density=0.45)
    rect(img, 0, 26, W, 2, _c("#5E4A40"))
    rect(img, 0, 27, W, 5, INK)
    rect(img, 0, 27, W, 2, _c("#7E6553"))
    # 墙柱（砖垛，每 280px）
    for px_ in (24, 300, 590, 880, 1170, 1316):
        rect(img, px_ - 2, 4, 22, 28, INK)
        rect(img, px_ + 1, 4, 16, 27, _c("#A9654E"))
        rect(img, px_ + 3, 5, 5, 24, _c("#D68A69"))
        rect(img, px_ + 12, 7, 4, 22, _c("#8A4A3C"))
        # 柱帽小瓦檐
        rect(img, px_ - 5, 4, 28, 5, INK)
        rect(img, px_ - 3, 4, 24, 3, _c("#7B9098"))
        rect(img, px_ - 2, 4, 20, 1, _c("#B0C0C3"))
        # 柱脚
        rect(img, px_ - 1, 27, 20, 5, _c("#6B6A60"))
        rect(img, px_ - 1, 27, 20, 1, _c("#B2A98F"))
    # 中央木匾：市场徽记（菜篮 + 叶子 + 太阳），无文字
    sx0, sy0, sw, sh = 594, 3, 156, 26
    rrect(img, sx0 - 2, sy0 - 2, sw + 4, sh + 4, 5, INK)
    rrect(img, sx0, sy0, sw, sh, 4, WOOD_DARK)
    rrect(img, sx0 + 3, sy0 + 3, sw - 6, sh - 6, 3, _c("#F7D99A"))
    rect(img, sx0 + 7, sy0 + 3, sw - 20, 2, _c("#FFF0C0"))
    rect(img, sx0 + 6, sy0 + sh - 7, sw - 12, 2, _c("#D9A863"))
    # 徽记：太阳光芒 + 菜篮
    cx = sx0 + sw // 2
    # 小太阳（顶部）
    ellipse(img, cx, sy0 + 9, 5, 5, INK)
    ellipse(img, cx, sy0 + 9, 4, 4, GOLD)
    ellipse(img, cx - 1, sy0 + 8, 2, 2, GOLD_HI)
    for k in range(8):
        a = k * math.pi / 4
        px(img, int(cx + math.cos(a) * 8), int(sy0 + 9 + math.sin(a) * 7), BRICK_MID)
    # 两侧小叶子
    for sgn in (-1, 1):
        for k in range(5):
            px(img, cx + sgn * (20 + k * 3), sy0 + 14 - k, LEAF_DARK)
            px(img, cx + sgn * (20 + k * 3), sy0 + 15 - k, LEAF_MID)
            px(img, cx + sgn * (20 + k * 3), sy0 + 16 - k, LEAF_LIGHT)
        ellipse(img, cx + sgn * 38, sy0 + 11, 5, 4, LEAF_MID)
        ellipse(img, cx + sgn * 36, sy0 + 10, 3, 2, LEAF_HI)
    # 菜篮
    poly(img, [(cx - 30, sy0 + 14), (cx + 30, sy0 + 14), (cx + 24, sy0 + 27), (cx - 24, sy0 + 27)], INK)
    poly(img, [(cx - 26, sy0 + 17), (cx + 26, sy0 + 17), (cx + 21, sy0 + 25), (cx - 21, sy0 + 25)], _c("#C98C4B"))
    for k in range(4):
        hline(img, cx - 23 + k * 2, cx + 23 - k * 2, sy0 + 19 + k * 2, _c("#8B5C31"))
        hline(img, cx - 22 + k * 2, cx + 22 - k * 2, sy0 + 20 + k * 2, _c("#E7B874"))
    # 篮中蔬果
    for (dx, dy, r, col, hi) in ((-16, 13, 7, _c("#7FA665"), _c("#C9DD9A")), (-4, 11, 8, _c("#E4794F"), _c("#FFB88C")),
                                 (9, 12, 7, _c("#EDBB5A"), _c("#FFE9A6")), (19, 14, 6, _c("#8DB070"), _c("#D5E6A8"))):
        ellipse(img, cx + dx, sy0 + dy, r + 2, r + 1, INK)
        ellipse(img, cx + dx, sy0 + dy, r, r - 1, col)
        ellipse(img, cx + dx - 2, sy0 + dy - 2, max(2, r - 4), max(2, r - 4), hi)
    # 两侧小铜钱点缀
    for dx in (-64, 64):
        ellipse(img, cx + dx, sy0 + 12, 5, 5, INK)
        ellipse(img, cx + dx, sy0 + 12, 4, 4, GOLD)
        rect(img, cx + dx - 1, sy0 + 11, 3, 3, _c("#B57B2A"))
        px(img, cx + dx - 2, sy0 + 9, GOLD_HI)
    # 墙面上挂灯笼串（从墙面垂到行 44..56 左右）
    for lx, top, sz in ((64, 30, 6), (140, 30, 5), (358, 30, 6), (446, 30, 5), (516, 30, 6), (824, 30, 6), (960, 30, 5), (1024, 30, 6), (1130, 30, 5), (1232, 30, 6), (1290, 30, 5)):
        mini_lantern(img, lx, top, size=sz, glow=True, cord=5, tassel=5)
    # 彩旗串：两条横跨顶部上空（位于摊位上方，不影响阅读）
    for (x0, x1, sag, cols) in ((36, 560, 16, (BRICK_LIGHT, GOLD_LIGHT, TEAL_LIGHT, CREAM, LEAF_LIGHT, ORANGE_HI)), (760, 1308, 16, (TEAL_LIGHT, GOLD_LIGHT, BRICK_LIGHT, LEAF_LIGHT, CREAM, ORANGE_HI))):
        n = 22
        for k in range(n + 1):
            t = k / n
            xx = int(x0 + (x1 - x0) * t)
            yy = 40 + int(math.sin(t * math.pi) * sag)
            px(img, xx, yy, INK)
            px(img, xx, yy + 1, _c("#6B5A44"))
            if k < n:
                mx_ = int(x0 + (x1 - x0) * (k + 0.5) / n)
                my_ = 40 + int(math.sin((k + 0.5) / n * math.pi) * sag)
                c = cols[k % len(cols)]
                poly(img, [(mx_ - 5, my_), (mx_ + 5, my_), (mx_, my_ + 9)], INK)
                poly(img, [(mx_ - 3, my_ + 1), (mx_ + 3, my_ + 1), (mx_, my_ + 7)], c)
                px(img, mx_ - 1, my_ + 2, mix(c, WHITE, 0.55))


def _side_walls_and_exit(img, rng):
    """左墙上/下段（x0..24，y 0..352 与 472..832）、右墙（x 1320..1344 全高）、底墙（y 808..832）；
       以及左侧 y 352..472 的出口开口（暖色街面 + 箭头徽记 + 门柱）。"""
    # 右侧墙：青石/砖基座 + 顶部压条
    rect(img, W - 24, 0, 24, H, INK)
    stone_block_wall(img, W - 24, 32, 24, H - 32, seed=41, base=_c("#B3A68E"), light=_c("#D2C5AC"), dark=_c("#8C806C"), mortar=_c("#6A6256"), bw=26, bh=18)
    rect(img, W - 24, 0, 24, 32, INK)
    _top_wall_side_cap(img, W - 24, 0, 24, 32)
    # 内沿高光/阴影
    vline(img, W - 24, 32, H - 24, _c("#E0D4BA"))
    vline(img, W - 25, 40, H - 24, INK)
    dither_region(img, W - 52, 40, 28, H - 60, _c("#263336"), alpha_val=72, density=0.45)
    for gy in (120, 300, 500, 690):
        rect(img, W - 21, gy, 16, 5, _c("#7E7462"))
        rect(img, W - 21, gy, 16, 1, _c("#E0D4BA"))
        px(img, W - 8, gy + 2, MOSS)
        px(img, W - 9, gy + 3, _c("#A6B57E"))

    # 左墙上段（行 0..352）与下段（行 472..832）
    for (y0, hh) in ((0, 352), (472, 360)):
        rect(img, 0, y0, 24, hh, INK)
        stone_block_wall(img, 2, y0 + 4, 20, hh - 8, seed=43 + y0, base=_c("#B3A68E"), light=_c("#D2C5AC"), dark=_c("#8C806C"), mortar=_c("#6A6256"), bw=22, bh=17)
        rect(img, 0, y0, 3, hh, _c("#3C4844"))
        vline(img, 21, y0 + 2, y0 + hh - 2, _c("#DED2B8"))
        vline(img, 22, y0, y0 + hh, INK)
        dither_region(img, 24, y0 + 10, 26, hh - 20, _c("#263336"), alpha_val=70, density=0.45)
        for gy in range(y0 + 60, y0 + hh - 30, 150):
            rect(img, 4, gy, 16, 4, _c("#7E7462"))
            rect(img, 4, gy, 16, 1, _c("#DED2B8"))
            px(img, 14, gy + 2, MOSS)
    _top_wall_side_cap(img, 0, 0, 24, 32)
    # 底部墙（y 808..832）：青石基座 + 顶压条 + 阴影
    rect(img, 0, H - 24, W, 24, INK)
    stone_block_wall(img, 24, H - 22, W - 48, 18, seed=47, base=_c("#B7AB94"), light=_c("#D6CAB1"), dark=_c("#908572"), mortar=_c("#6C6458"), bw=40, bh=14)
    rect(img, 24, H - 24, W - 48, 3, _c("#5A564C"))
    rect(img, 24, H - 24, W - 48, 2, _c("#E0D4BA"))
    rect(img, 0, H - 4, W, 4, _c("#3A3C36"))
    rect(img, 0, H - 24, 24, 24, _c("#8A7F6B"))
    rect(img, W - 24, H - 24, 24, 24, _c("#8A7F6B"))
    dither_region(img, 24, H - 46, W - 48, 22, _c("#263336"), alpha_val=74, density=0.45)
    # 底墙上的青苔与小草
    for _ in range(28):
        gx = rng.randint(28, W - 40)
        gy = rng.randint(H - 21, H - 7)
        col = rng.choice([MOSS, _c("#6E8A5C"), _c("#94A874"), _c("#56714E")])
        px(img, gx, gy, col); px(img, gx + 1, gy, col); px(img, gx, gy - 1, col)

    # ---- 出口开口（行 352..472，x 0..24）----
    # 门外街面（暖光石砖，比市场地面亮）
    rect(img, 0, 352, 24, 120, _c("#D9C39A"))
    stone_slab_floor(img, 0, 352, 24, 120, (_c("#E3CFA8"), _c("#F1E1BE"), _c("#C4AD84")), _c("#9E8762"), seed=53, sw=30, sh=22, hi_mix=0.5, joint_t=2)
    # 门口两侧木门柱（上下各一根，带顶帽）
    for gy in (344, 472):
        rect(img, 0, gy, 30, 16, INK)
        rrect(img, 4, gy + 2, 22, 14, 3, WOOD_DARK)
        rect(img, 6, gy + 3, 18, 2, WOOD_LIGHT)
        rect(img, 6, gy + 11, 18, 2, WOOD_DEEP)
    # 上柱小灯 / 下柱小盆栽
    ellipse(img, 16, 360, 5, 5, INK); ellipse(img, 16, 360, 3, 3, GOLD_LIGHT); px(img, 15, 359, WHITE)
    overlay_glow(img, 16, 360, 22, 20, _c("#FFD98C"), 46, density=0.6)
    potted_plant(img, 92, 470, kind=2, scale=0.8)
    # 地面方向引导：暖色圆圈 + 朝左箭头（嵌在入口内侧，x 30..96, rows 394..430）
    cx, cy = 58, 412
    ellipse(img, cx, cy, 26, 20, INK)
    ellipse(img, cx, cy, 24, 18, _c("#F2D9A4"))
    ellipse(img, cx, cy, 21, 15, _c("#E9C57A"))
    ellipse(img, cx, cy, 18, 12, _c("#F7E4B4"))
    # 左箭头图形
    poly(img, [(cx - 13, cy), (cx - 2, cy - 9), (cx - 2, cy - 4), (cx + 11, cy - 4), (cx + 11, cy + 4), (cx - 2, cy + 4), (cx - 2, cy + 9)], INK)
    poly(img, [(cx - 10, cy), (cx - 1, cy - 6), (cx - 1, cy - 2), (cx + 9, cy - 2), (cx + 9, cy + 2), (cx - 1, cy + 2), (cx - 1, cy + 6)], BRICK)
    px(img, cx - 4, cy - 1, BRICK_HI)
    # 小脚印/落叶点缀
    for _ in range(10):
        lx, ly = rng.randint(32, 110), rng.randint(370, 468)
        ellipse(img, lx, ly, 2, 2, rng.choice([_c("#E7A55F"), _c("#C77D48"), _c("#A6C57F"), _c("#D9B36A")]))
    # 开口两侧墙角小灯
    for (ly_, s_) in ((366, 1), (462, 1)):
        rect(img, 23, ly_ - 2, 5, 5, INK)
        rect(img, 24, ly_ - 1, 3, 3, GOLD_LIGHT)
        overlay_glow(img, 26, ly_, 16, 14, _c("#FFD98C"), 44, density=0.6)


def _top_wall_side_cap(img, x, y, w, h):
    """左右边墙顶部小瓦檐（与顶墙瓦檐衔接）。"""
    rect(img, x, y, w, h, INK)
    rect(img, x + 1, y + 6, w - 2, 22, _c("#B66D56"))
    rect(img, x + 2, y + 7, w - 4, 4, _c("#DE8F72"))
    rect(img, x + 2, y + 20, w - 4, 5, _c("#8A4A3C"))
    # 瓦
    rect(img, x - 0, y, w, 8, _c("#4F646C"))
    rect(img, x, y + 1, w, 3, _c("#7B9098"))
    for gx in range(x + 3, x + w - 2, 7):
        rect(img, gx, y + 3, 3, 4, _c("#35464F"))
        px(img, gx, y + 1, _c("#B0C0C3"))


# ---------------------------------------------------------------------------
# 地面 / 环境 / 市场细节
# ---------------------------------------------------------------------------

def _market_ground(img, rng):
    """整片地面：青石板主路 + 砂土摊位区 + 砖铺外圈 + 排水沟 + 水洼 + 阳光。"""
    # 基础：暖灰青石板（主通道）
    stone_slab_floor(img, 24, 32, W - 48, H - 56, (_c("#C4B08E"), _c("#D9C8A6"), _c("#A89272")), _c("#7E6C56"), seed=7, sw=62, sh=34, hi_mix=0.48,
                     moss=_c("#849866"), moss_prob=0.14, speckle_dark=[_c("#9E8A6C"), _c("#B09C7C")], speckle_light=[_c("#E6D7B8"), _c("#D4C3A0")])
    # 上部外圈（行 32..200）：砖铺地面（老红砖 / 青砖混铺）
    brick_paving(img, 24, 32, W - 48, 150, seed=9, base=_c("#B98E70"), light=_c("#D6B08E"), dark=_c("#8F6A54"), mortar=_c("#6E5848"), bw=26, bh=13, row_off=13, moss=_c("#87996A"))
    # 下部外圈（行 640..808）：砖铺地面
    brick_paving(img, 24, 640, W - 48, H - 664, seed=11, base=_c("#B98E70"), light=_c("#D6B08E"), dark=_c("#8F6A54"), mortar=_c("#6E5848"), bw=26, bh=13, row_off=13, moss=_c("#87996A"))
    # 与石板路之间的过渡带（不规则边，用抖动）
    for xx in range(24, W - 24, 4):
        dither_region(img, xx, 178, 4, 16, _c("#C9B491"), alpha_val=90, density=0.45)
        dither_region(img, xx, 634, 4, 16, _c("#C9B491"), alpha_val=90, density=0.45)

    # 摊位区砂土（上排摊位：行 204..310；下排摊位：行 528..634）
    for (ty0, ty1, seed) in ((200, 312, 21), (522, 636, 22)):
        # 用半透明叠色把石板替换成泥地：先铺土色矩形 + 抖动边缘
        for yy in range(ty0, ty1):
            t = (yy - ty0) / (ty1 - ty0)
            edge = 10 if (yy < ty0 + 12 or yy > ty1 - 12) else 0
            rect(img, 190 + edge, yy, 1100 - edge * 2, 1, _c("#C7AB7D"))
        dirt_ground(img, 202, ty0 + 8, 1076, ty1 - ty0 - 16, seed=seed, base=_c("#C7AB7D"), light=_c("#DFC798"), dark=_c("#A68A62"), deep=_c("#83694A"), pebbles=True, moss=_c("#8A9C68"))
        # 边缘抖动过渡
        for xx in range(190, 1292, 3):
            dither_region(img, xx, ty0, 3, 10, _c("#C7AB7D"), alpha_val=130, density=0.52)
            dither_region(img, xx, ty1 - 10, 3, 10, _c("#C7AB7D"), alpha_val=130, density=0.42)
        for yy in range(ty0 + 8, ty1 - 8, 3):
            dither_region(img, 190, yy, 14, 3, _c("#C7AB7D"), alpha_val=120, density=0.5)
            dither_region(img, 1276, yy, 14, 3, _c("#C7AB7D"), alpha_val=120, density=0.5)

    # 排水沟：上排摊位前（行 314..324）与下排摊位后（行 512..522），分段的石格栅
    for (gy, x0, x1) in ((314, 180, 1300), (514, 180, 1300)):
        # 沟槽
        rect(img, x0, gy, x1 - x0, 8, _c("#5A5448"))
        rect(img, x0, gy, x1 - x0, 2, _c("#3C3A33"))
        rect(img, x0, gy + 7, x1 - x0, 1, _c("#E0CDA8"))
        # 格栅段 + 石盖段交替
        for gx in range(x0, x1, 16):
            if ((gx - x0) // 16) % 6 == 3:
                # 石盖
                rect(img, gx, gy - 1, 16, 10, _c("#8E7B60"))
                rect(img, gx, gy - 1, 16, 2, _c("#C9B593"))
                rect(img, gx + 1, gy + 6, 14, 2, _c("#5E5140"))
            else:
                rect(img, gx + 2, gy + 2, 12, 4, _c("#2F3531"))
                rect(img, gx + 4, gy + 3, 8, 2, _c("#485752"))
                px(img, gx + 5, gy + 4, _c("#7FB7B5"))
                px(img, gx + 12, gy + 3, _c("#9AA7A0"))
        # 沟边苔藓
        for _ in range(18):
            mx_ = rng.randint(x0 + 10, x1 - 20)
            px(img, mx_, gy - 1, rng.choice([_c("#7F9865"), _c("#6B8558")]))
            px(img, mx_ + 1, gy - 1, _c("#93A874"))

    # 水洼（雨后/冲洗地面留下的浅水）：主通道与下排摊位前
    for (px_, py_, prx_, pry_) in ((330, 358, 34, 9), (1006, 372, 40, 10), (930, 668, 46, 11), (420, 690, 36, 9), (1230, 610, 28, 8), (640, 328, 24, 6)):
        ellipse(img, px_, py_, prx_ + 3, pry_ + 3, _c("#8A7D66"))
        ellipse(img, px_, py_, prx_, pry_, _c("#6D8C92"))
        ellipse(img, px_, py_, prx_ - 3, pry_ - 2, _c("#9AC0C4"))
        ellipse(img, px_ - prx_ // 3, py_ - 1, prx_ // 3, max(1, pry_ // 2), _c("#D3ECEC"))
        px(img, px_ + prx_ // 3, py_ + 1, _c("#ECF8F6"))
        # 倒影小亮线
        hline(img, px_ - prx_ // 2, px_ - prx_ // 4, py_ + 1, _c("#BFDDE0"))
        # 水洼边湿土
        for _ in range(14):
            a = rng.random() * math.tau
            ex, ey = int(px_ + math.cos(a) * (prx_ + 2)), int(py_ + math.sin(a) * (pry_ + 2))
            px(img, ex, ey, _c("#A99572"))

    # 落叶 / 菜叶 / 纸屑 / 谷粒（市场生活痕迹）
    for _ in range(120):
        lx, ly = rng.randint(40, W - 40), rng.randint(46, H - 46)
        if 350 < ly < 470 and lx < 140:
            continue
        col = rng.choice([_c("#E7A55F"), _c("#D8B45A"), _c("#C77D48"), _c("#8FAE6C"), _c("#A6C57F"), _c("#E9D3A2")])
        px(img, lx, ly, col)
        if rng.random() < 0.6:
            px(img, lx + 1, ly, mix(col, INK, 0.25))
        if rng.random() < 0.3:
            px(img, lx, ly + 1, mix(col, INK, 0.2))
    # 散落的小谷粒/豆子（粮油摊附近）
    for _ in range(36):
        gx, gy = rng.randint(200, 1240), rng.choice([rng.randint(538, 548), rng.randint(600, 634), rng.randint(214, 226), rng.randint(286, 302)])
        px(img, gx, gy, rng.choice([_c("#F2D27A"), _c("#E0C26A"), _c("#C6A24C")]))
        if rng.random() < 0.5:
            px(img, gx + 1, gy, _c("#FBF0C4"))

    # 晨光光斑（左上斜射到中央通道）
    for (cx, cy, rx_, ry_, a) in ((360, 400, 190, 46, 26), (820, 356, 150, 36, 22), (1080, 430, 150, 40, 22), (470, 470, 120, 26, 18)):
        overlay_glow(img, cx, cy, rx_, ry_, _c("#FFF1C8"), a, density=0.4)
    # 左侧入口光带（从出口照进来）
    for k in range(8):
        dither_region(img, 26 + k * 10, 356, 90, 112, _c("#FFF3D0"), alpha_val=16, density=0.34)


def _market_env(img, rng):
    """树木、杂物、推车、木牌、灯串等环境层次（全部画在摊位/采购点之后或之前由调用顺序决定）。"""
    # 顶部区域：大树（右上角）、堆放的空筐与木箱（左上角）
    # 右上角大树（带石砌树池）
    tree(img, 1266, 206, height=176, crown=58, seed=5, planter=66)
    # 大树下的木箱 & 竹筐
    crate(img, 1186, 168, 40, 30, seed=7, goods="green")
    crate(img, 1228, 182, 34, 26, seed=8, goods="orange")
    produce_basket(img, 1176, 212, "greens", 0.72)
    # 左上角空筐堆 + 小木箱 + 扫把
    crate(img, 52, 160, 44, 34, seed=11, goods=None)
    crate(img, 66, 138, 34, 28, seed=12, goods=None)
    produce_basket(img, 124, 192, "greens", 0.78)
    produce_basket(img, 162, 200, "tomatoes", 0.72)
    # 木箱上的小盆栽
    potted_plant(img, 100, 138, kind=2, scale=0.8)
    # 墙边扫把
    pixel_line(img, 210, 160, 222, 206, INK, thick=3)
    pixel_line(img, 210, 160, 222, 206, _c("#C9925A"), thick=1)
    poly(img, [(218, 200), (230, 204), (228, 212), (216, 208)], INK)
    poly(img, [(220, 202), (228, 204), (227, 210), (218, 207)], _c("#D9B36A"))
    # 顶部左侧竖牌（图形：菜篮 + 叶子）
    rrect(img, 330, 124, 52, 60, 4, INK)
    rrect(img, 333, 127, 46, 54, 3, WOOD_DARK)
    rrect(img, 337, 131, 38, 46, 2, _c("#F7D99A"))
    rect(img, 340, 133, 28, 2, _c("#FFF0C0"))
    rect(img, 340, 172, 30, 2, _c("#D9A863"))
    # 菜篮图标
    poly(img, [(347, 150), (367, 150), (363, 164), (351, 164)], INK)
    poly(img, [(349, 152), (365, 152), (362, 162), (352, 162)], _c("#C98C4B"))
    for k in range(3):
        hline(img, 351 + k, 363 - k, 154 + k * 2, _c("#8B5C31"))
    ellipse(img, 352, 148, 5, 4, _c("#7FA665")); ellipse(img, 351, 147, 2, 2, _c("#D5E6A8"))
    ellipse(img, 362, 148, 5, 4, _c("#E4794F")); ellipse(img, 361, 147, 2, 2, _c("#FFB88C"))
    ellipse(img, 357, 145, 5, 4, _c("#EDBB5A")); px(img, 356, 144, _c("#FFE9A6"))
    # 木牌挂绳 & 小铃铛
    pixel_line(img, 344, 118, 356, 124, INK, thick=2)
    pixel_line(img, 368, 118, 356, 124, INK, thick=2)
    ellipse(img, 356, 118, 3, 3, GOLD); px(img, 355, 117, GOLD_HI)

    # 右上角区域：木牌“采购/公平秤”图形 + 小木凳 + 水桶
    # 右侧靠墙长凳 & 水桶
    rrect(img, 1224, 330, 76, 10, 3, INK)
    rrect(img, 1226, 332, 72, 6, 2, WOOD_LIGHT)
    rect(img, 1228, 332, 52, 2, WOOD_HI)
    rect(img, 1232, 342, 5, 18, INK); rect(img, 1288, 342, 5, 18, INK)
    rect(img, 1233, 343, 3, 16, WOOD_DARK); rect(img, 1289, 343, 3, 16, WOOD_DARK)
    # 水桶（带水）
    bx, by = 1206, 366
    rrect(img, bx - 12, by - 22, 26, 24, 4, INK)
    rrect(img, bx - 10, by - 20, 22, 20, 3, _c("#6E8F9A"))
    rect(img, bx - 8, by - 18, 4, 14, _c("#9ABDC4"))
    ellipse(img, bx + 1, by - 19, 9, 3, _c("#3F6875"))
    ellipse(img, bx + 1, by - 19, 7, 2, _c("#8FC6CF"))
    ellipse(img, bx - 2, by - 20, 3, 1, _c("#D9F3F4"))
    for k in range(9):
        a = math.pi * k / 8
        px(img, bx + 1 - int(math.cos(a) * 12), by - 23 - int(math.sin(a) * 12), INK)
        px(img, bx + 1 - int(math.cos(a) * 12), by - 24 - int(math.sin(a) * 12), _c("#8A9A98"))

    # 底部区域：左侧树与树池、小板车、菜筐、竹匾、洒水壶
    tree(img, 102, 770, height=176, crown=56, seed=9, planter=62)
    # 树池旁的小花草
    for (fx, fy, col) in ((62, 778, _c("#F3C26B")), (146, 782, _c("#F6A88A")), (72, 796, _c("#FFE08A")), (178, 760, _c("#F6A88A"))):
        ellipse(img, fx, fy - 4, 3, 3, INK); ellipse(img, fx, fy - 4, 2, 2, col); px(img, fx, fy - 5, WHITE)
        vline(img, fx, fy - 1, fy + 5, _c("#5E8558")); px(img, fx - 2, fy + 3, _c("#7FA665")); px(img, fx + 2, fy + 4, _c("#50744C"))
    # 板车（木制平板 + 两个轮 + 上面的筐）
    cx0, cy0 = 1146, 756
    # 投影
    shadow_ellipse(img, cx0 + 44, cy0 + 16, 60, 10, 72)
    # 车板
    rrect(img, cx0 - 4, cy0 - 4, 96, 10, 3, INK)
    rrect(img, cx0 - 1, cy0 - 2, 90, 6, 2, WOOD_LIGHT)
    rect(img, cx0 + 2, cy0 - 2, 70, 2, WOOD_HI)
    rect(img, cx0 + 2, cy0 + 2, 82, 2, WOOD_DARK)
    # 车把（向右上斜）
    pixel_line(img, cx0 + 88, cy0 + 1, cx0 + 114, cy0 - 16, INK, thick=4)
    pixel_line(img, cx0 + 88, cy0 + 1, cx0 + 114, cy0 - 16, WOOD_MID, thick=2)
    px(img, cx0 + 113, cy0 - 18, WOOD_LIGHT); px(img, cx0 + 114, cy0 - 17, WOOD_LIGHT)
    # 车轮
    for wx in (cx0 + 14, cx0 + 70):
        ellipse(img, wx, cy0 + 12, 13, 13, INK)
        ellipse(img, wx, cy0 + 12, 11, 11, _c("#4A3A2E"))
        ellipse(img, wx, cy0 + 12, 8, 8, WOOD)
        ellipse(img, wx, cy0 + 12, 4, 4, _c("#D6A45E"))
        for k in range(6):
            a = k * math.pi / 3
            pixel_line(img, wx, cy0 + 12, int(wx + math.cos(a) * 10), int(cy0 + 12 + math.sin(a) * 10), _c("#C9A06A"))
        px(img, wx - 8, cy0 + 4, _c("#D9B98A"))
    # 板车支脚
    rect(img, cx0 + 40, cy0 + 2, 4, 14, INK); rect(img, cx0 + 41, cy0 + 3, 2, 12, WOOD_DARK)
    # 车上货：竹筐 + 麻袋
    produce_basket(img, cx0 + 22, cy0 - 2, "greens", 0.72)
    produce_basket(img, cx0 + 54, cy0 - 2, "oranges", 0.68)
    crate(img, cx0 + 68, cy0 - 20, 26, 20, seed=33, goods=None)
    # 右侧靠墙：叠放的空筐 + 小推车旁的洒水壶
    produce_basket(img, 1276, 770, "greens", 0.7)
    produce_basket(img, 1262, 802, "tomatoes", 0.6)
    # 洒水壶
    kx, ky = 1060, 790
    rrect(img, kx - 10, ky - 18, 22, 18, 4, INK)
    rrect(img, kx - 8, ky - 16, 18, 14, 3, _c("#4E9C95"))
    rect(img, kx - 6, ky - 14, 4, 8, _c("#8CD2C6"))
    pixel_line(img, kx + 10, ky - 10, kx + 24, ky - 22, INK, thick=4)
    pixel_line(img, kx + 10, ky - 10, kx + 24, ky - 22, _c("#4E9C95"), thick=2)
    ellipse(img, kx + 25, ky - 23, 4, 4, INK); ellipse(img, kx + 25, ky - 23, 2, 2, _c("#8CD2C6"))
    for k in range(8):
        a = math.pi * k / 8
        px(img, kx - int(math.cos(a) * 11), ky - 20 - int(math.sin(a) * 10), _c("#4E9C95"))
    # 右下角小地牌（箭头指向出口？图形化脚印/篮子）
    # 长在墙根的野花
    for _ in range(14):
        gx = rng.randint(40, W - 40)
        gy = rng.randint(H - 18, H - 10)
        px(img, gx, gy - 2, rng.choice([_c("#F3C26B"), _c("#F6A88A"), _c("#FFF1C2")]))
        px(img, gx, gy - 1, _c("#5E8558")); px(img, gx - 1, gy, _c("#7FA665"))
    # 中央通道的几张散落纸片/菜叶（更明显）
    for (lx, ly) in ((760, 380), (298, 430), (1112, 470), (520, 486), (870, 300)):
        ellipse(img, lx, ly, 5, 3, INK); ellipse(img, lx, ly, 4, 2, _c("#8DB070")); px(img, lx - 1, ly - 1, _c("#C9DD8C")); px(img, lx + 2, ly, _c("#50744C"))


def _overlay_ambient(img, rng):
    """氛围收尾：中央通道晨光、摊位暖灯、轻微暗角。"""
    # 顶部暖阳（左侧窗/屋檐漏光）
    for (x0, y0, ww, hh, a, d) in ((250, 330, 260, 60, 16, 0.32), (640, 350, 320, 70, 14, 0.3), (1000, 340, 180, 46, 14, 0.3)):
        dither_region(img, x0, y0, ww, hh, _c("#FFF0C4"), alpha_val=a, density=d)
    # 早餐摊蒸汽光晕（位置：上行第一摊 x≈220..380, y≈222..292）
    overlay_glow(img, 292, 268, 44, 34, _c("#FFE9B0"), 30, density=0.5)
    # 四周压暗（走道保持明亮）
    dither_region(img, 24, 32, W - 48, 10, _c("#2A302C"), alpha_val=60, density=0.4)
    dither_region(img, 24, H - 38, W - 48, 10, _c("#2A302C"), alpha_val=70, density=0.44)
    dither_region(img, W - 46, 44, 22, H - 78, _c("#2A302C"), alpha_val=60, density=0.4)
    dither_region(img, 26, 44, 20, 300, _c("#2A302C"), alpha_val=46, density=0.36)


# ---------------------------------------------------------------------------
# 组装
# ---------------------------------------------------------------------------

def build_scene_market():
    rng = random.Random(20261223)
    img = new(W, H, INK)

    # 1) 地面
    _market_ground(img, rng)

    # 2) 顶部墙面 + 彩旗灯笼
    _top_wall(img)

    # 3) 侧墙 / 底墙 / 出口
    _side_walls_and_exit(img, rng)

    # 4) 环境（树、杂物、板车等；部分在摊位后，部分在前）
    _market_env_back(img, rng)

    # 5) 采购点
    _procurement_desk(img, *DESK[:1], _ib(*DESK)[1], *DESK[2:])

    # 6) 摊位：上行（世界 y=540 → 图像 222..292）：breakfast, seasoning, meat, household
    top_kinds = ["breakfast", "seasoning", "meat", "household"]
    for (wx, wy), kind in zip(STALL_TOP, top_kinds):
        sx, sy, sw, sh = _ib(wx, wy, 160, 70)
        _stall(img, sx, sy, sw, sh, kind, rng)
    # 下行（世界 y=220 → 图像 542..612）：veg, fruit, dry, grain
    bot_kinds = ["veg", "fruit", "dry", "grain"]
    for (wx, wy), kind in zip(STALL_BOTTOM, bot_kinds):
        sx, sy, sw, sh = _ib(wx, wy, 160, 70)
        _stall(img, sx, sy, sw, sh, kind, rng)

    # 7) 环境前景与氛围
    _market_env_front(img, rng)
    _overlay_ambient(img, rng)
    return img


def _market_env_back(img, rng):
    """摊位后方的环境物（树、靠墙杂物）。"""
    # 右上角大树（带石砌树池）+ 筐箱
    tree(img, 1266, 208, height=176, crown=58, seed=5, planter=66)
    crate(img, 1186, 170, 40, 30, seed=7, goods="green")
    crate(img, 1228, 184, 34, 26, seed=8, goods="orange")
    produce_basket(img, 1176, 212, "greens", 0.72)
    # 左上角空筐堆 + 小木箱 + 扫把 + 盆栽
    crate(img, 52, 160, 44, 34, seed=11, goods=None)
    crate(img, 66, 138, 34, 28, seed=12, goods=None)
    produce_basket(img, 124, 192, "greens", 0.78)
    produce_basket(img, 162, 200, "tomatoes", 0.72)
    potted_plant(img, 100, 138, kind=2, scale=0.8)
    pixel_line(img, 210, 160, 222, 206, INK, thick=3)
    pixel_line(img, 210, 160, 222, 206, _c("#C9925A"), thick=1)
    poly(img, [(218, 200), (230, 204), (228, 212), (216, 208)], INK)
    poly(img, [(220, 202), (228, 204), (227, 210), (218, 207)], _c("#D9B36A"))
    # 顶部左侧竖牌（图形：菜篮 + 叶子）
    rrect(img, 330, 124, 52, 60, 4, INK)
    rrect(img, 333, 127, 46, 54, 3, WOOD_DARK)
    rrect(img, 337, 131, 38, 46, 2, _c("#F7D99A"))
    rect(img, 340, 133, 28, 2, _c("#FFF0C0"))
    rect(img, 340, 172, 30, 2, _c("#D9A863"))
    poly(img, [(347, 150), (367, 150), (363, 164), (351, 164)], INK)
    poly(img, [(349, 152), (365, 152), (362, 162), (352, 162)], _c("#C98C4B"))
    for k in range(3):
        hline(img, 351 + k, 363 - k, 154 + k * 2, _c("#8B5C31"))
    ellipse(img, 352, 148, 5, 4, _c("#7FA665")); ellipse(img, 351, 147, 2, 2, _c("#D5E6A8"))
    ellipse(img, 362, 148, 5, 4, _c("#E4794F")); ellipse(img, 361, 147, 2, 2, _c("#FFB88C"))
    ellipse(img, 357, 145, 5, 4, _c("#EDBB5A")); px(img, 356, 144, _c("#FFE9A6"))
    pixel_line(img, 344, 118, 356, 124, INK, thick=2)
    pixel_line(img, 368, 118, 356, 124, INK, thick=2)
    ellipse(img, 356, 118, 3, 3, GOLD); px(img, 355, 117, GOLD_HI)
    # 右侧靠墙长凳 & 水桶
    rrect(img, 1224, 330, 76, 10, 3, INK)
    rrect(img, 1226, 332, 72, 6, 2, WOOD_LIGHT)
    rect(img, 1228, 332, 52, 2, WOOD_HI)
    rect(img, 1232, 342, 5, 18, INK); rect(img, 1288, 342, 5, 18, INK)
    rect(img, 1233, 343, 3, 16, WOOD_DARK); rect(img, 1289, 343, 3, 16, WOOD_DARK)
    bx, by = 1206, 366
    rrect(img, bx - 12, by - 22, 26, 24, 4, INK)
    rrect(img, bx - 10, by - 20, 22, 20, 3, _c("#6E8F9A"))
    rect(img, bx - 8, by - 18, 4, 14, _c("#9ABDC4"))
    ellipse(img, bx + 1, by - 19, 9, 3, _c("#3F6875"))
    ellipse(img, bx + 1, by - 19, 7, 2, _c("#8FC6CF"))
    ellipse(img, bx - 2, by - 20, 3, 1, _c("#D9F3F4"))
    for k in range(9):
        a = math.pi * k / 8
        px(img, bx + 1 - int(math.cos(a) * 12), by - 23 - int(math.sin(a) * 12), INK)
        px(img, bx + 1 - int(math.cos(a) * 12), by - 24 - int(math.sin(a) * 12), _c("#8A9A98"))


def _market_env_front(img, rng):
    """摊位前方的环境物（左下树、板车、洒水壶、墙根小花）。"""
    tree(img, 102, 770, height=172, crown=54, seed=9, planter=62)
    for (fx, fy, col) in ((60, 778, _c("#F3C26B")), (146, 782, _c("#F6A88A")), (70, 796, _c("#FFE08A")), (178, 760, _c("#F6A88A"))):
        ellipse(img, fx, fy - 4, 3, 3, INK); ellipse(img, fx, fy - 4, 2, 2, col); px(img, fx, fy - 5, WHITE)
        vline(img, fx, fy - 1, fy + 5, _c("#5E8558")); px(img, fx - 2, fy + 3, _c("#7FA665")); px(img, fx + 2, fy + 4, _c("#50744C"))

    # 板车（右下）
    cx0, cy0 = 1146, 756
    shadow_ellipse(img, cx0 + 44, cy0 + 16, 60, 10, 72)
    for wx in (cx0 + 14, cx0 + 70):
        ellipse(img, wx, cy0 + 12, 13, 13, INK)
        ellipse(img, wx, cy0 + 12, 11, 11, _c("#4A3A2E"))
        ellipse(img, wx, cy0 + 12, 8, 8, WOOD)
        ellipse(img, wx, cy0 + 12, 4, 4, _c("#D6A45E"))
        for k in range(6):
            a = k * math.pi / 3
            pixel_line(img, wx, cy0 + 12, int(wx + math.cos(a) * 10), int(cy0 + 12 + math.sin(a) * 10), _c("#C9A06A"))
        px(img, wx - 8, cy0 + 4, _c("#D9B98A"))
    pixel_line(img, cx0 + 88, cy0 + 1, cx0 + 114, cy0 - 16, INK, thick=4)
    pixel_line(img, cx0 + 88, cy0 + 1, cx0 + 114, cy0 - 16, WOOD_MID, thick=2)
    px(img, cx0 + 113, cy0 - 18, WOOD_LIGHT); px(img, cx0 + 114, cy0 - 17, WOOD_LIGHT)
    rect(img, cx0 + 40, cy0 + 2, 4, 14, INK); rect(img, cx0 + 41, cy0 + 3, 2, 12, WOOD_DARK)
    rrect(img, cx0 - 4, cy0 - 4, 96, 10, 3, INK)
    rrect(img, cx0 - 1, cy0 - 2, 90, 6, 2, WOOD_LIGHT)
    rect(img, cx0 + 2, cy0 - 2, 70, 2, WOOD_HI)
    rect(img, cx0 + 2, cy0 + 2, 82, 2, WOOD_DARK)
    produce_basket(img, cx0 + 22, cy0 - 2, "greens", 0.72)
    produce_basket(img, cx0 + 54, cy0 - 2, "oranges", 0.68)
    crate(img, cx0 + 68, cy0 - 20, 26, 20, seed=33, goods=None)
    produce_basket(img, 1276, 770, "greens", 0.7)
    produce_basket(img, 1262, 802, "tomatoes", 0.6)
    # 洒水壶
    kx, ky = 1058, 790
    rrect(img, kx - 10, ky - 18, 22, 18, 4, INK)
    rrect(img, kx - 8, ky - 16, 18, 14, 3, _c("#4E9C95"))
    rect(img, kx - 6, ky - 14, 4, 8, _c("#8CD2C6"))
    pixel_line(img, kx + 10, ky - 10, kx + 24, ky - 22, INK, thick=4)
    pixel_line(img, kx + 10, ky - 10, kx + 24, ky - 22, _c("#4E9C95"), thick=2)
    ellipse(img, kx + 25, ky - 23, 4, 4, INK); ellipse(img, kx + 25, ky - 23, 2, 2, _c("#8CD2C6"))
    for k in range(8):
        a = math.pi * k / 8
        px(img, kx - int(math.cos(a) * 11), ky - 20 - int(math.sin(a) * 10), _c("#4E9C95"))
    # 中央通道散落菜叶
    for (lx, ly) in ((760, 380), (298, 430), (1112, 470), (520, 486), (870, 300), (456, 360)):
        ellipse(img, lx, ly, 5, 3, INK); ellipse(img, lx, ly, 4, 2, _c("#8DB070")); px(img, lx - 1, ly - 1, _c("#C9DD8C")); px(img, lx + 2, ly, _c("#50744C"))
    # 墙根小花
    for _ in range(14):
        gx = rng.randint(40, W - 40)
        gy = rng.randint(H - 18, H - 10)
        px(img, gx, gy - 2, rng.choice([_c("#F3C26B"), _c("#F6A88A"), _c("#FFF1C2")]))
        px(img, gx, gy - 1, _c("#5E8558")); px(img, gx - 1, gy, _c("#7FA665"))


if __name__ == "__main__":
    import os
    out = os.path.join(os.path.dirname(__file__), "preview")
    os.makedirs(out, exist_ok=True)
    im = build_scene_market()
    save_png(im, os.path.join(out, "_scene_market.png"))
    print("rendered scene_market", im.size)
