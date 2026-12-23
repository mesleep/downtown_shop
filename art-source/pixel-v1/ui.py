"""原创 UI 资产：面板九宫格、按钮 ×4、顶部 HUD 条幅、1280×720 标题/菜单插画。

全部 32 位 RGBA、硬边像素、无文字；文字由 Cocos Label 叠加。
"""
from __future__ import annotations

import math
import random

import numpy as np
from PIL import Image

from palette import *  # noqa: F401,F403
from pixelkit import *  # noqa: F401,F403

# ---------------------------------------------------------------------------
# 九宫格：暖布/木面板（128×128，建议 slice=24）
# ---------------------------------------------------------------------------

def build_panel_bg():
    W = H = 128
    img = new(W, H)
    # 外轮廓（圆角 12）+ 木框 + 奶油布面
    rrect(img, 0, 0, W, H, 13, INK)
    rrect(img, 2, 2, W - 4, H - 4, 11, WOOD_DARK)
    # 木框受光
    rrect(img, 4, 3, W - 16, 3, 2, WOOD_MID)
    rrect(img, 3, 4, 3, H - 18, 2, WOOD_MID)
    rrect(img, 5, H - 9, W - 20, 3, 2, WOOD_DEEP)
    rrect(img, W - 9, 6, 3, H - 18, 2, WOOD_DEEP)
    # 金色细线 + 内凹槽
    rrect(img, 6, 6, W - 12, H - 12, 8, WOOD_DEEP)
    rrect(img, 8, 8, W - 16, H - 16, 7, GOLD_MID)
    rrect(img, 9, 9, W - 18, H - 18, 6, CREAM_SHADOW)
    # 奶油 / 羊皮纸布面
    rrect(img, 10, 10, W - 20, H - 20, 6, CREAM_MID)
    rrect(img, 11, 11, W - 22, H - 22, 5, CREAM)
    rrect(img, 12, 12, W - 24, H - 24, 5, PARCHMENT)
    # 布面纹理：细亚麻格 + 边缘压暗
    for yy in range(18, H - 18, 4):
        for xx in range(18, W - 18, 4):
            if (xx // 4 + yy // 4) % 2 == 0:
                px(img, xx, yy, CREAM_DARK)
            else:
                px(img, xx + 2, yy + 2, CREAM)
    # 顶部/左侧高光内描，底部暗边
    hline(img, 22, W - 23, 13, WHITE)
    hline(img, 14, W - 15, H - 15, CREAM_SHADOW)
    hline(img, 16, W - 17, H - 14, CREAM_DARK)
    vline(img, 14, 24, H - 25, WHITE)
    vline(img, W - 15, 22, H - 25, CREAM_SHADOW)
    # 四角木饰 + 砖红三角 + 黄铜钉
    for (cx, cy, sx, sy) in ((3, 3, 1, 1), (W - 4, 3, -1, 1), (3, H - 4, 1, -1), (W - 4, H - 4, -1, -1)):
        # 木角块
        rrect(img, cx - (8 if sx == 1 else 5) + (0 if sx == 1 else 3), cy - (8 if sy == 1 else 5) + (0 if sy == 1 else 3), 13, 13, 4, WOOD_DARK)
        rrect(img, cx - (7 if sx == 1 else 4) + (0 if sx == 1 else 3), cy - (7 if sy == 1 else 4) + (0 if sy == 1 else 3), 10, 10, 3, WOOD)
        # 砖红角饰
        bx = cx + (sx * 2 if sx == 1 else sx * 2 - 6)
        by = cy + (sy * 2 if sy == 1 else sy * 2 - 6)
        rrect(img, min(cx + sx * 1, cx + sx * 9), min(cy + sy * 1, cy + sy * 9), 8, 8, 3, INK)
        rrect(img, min(cx + sx * 2, cx + sx * 8), min(cy + sy * 2, cy + sy * 8), 6, 6, 2, BRICK)
        px(img, min(cx + sx * 2, cx + sx * 8) + (1 if sx == 1 else 0), min(cy + sy * 2, cy + sy * 8) + (1 if sy == 1 else 0), BRICK_HI)
        # 黄铜钉
        gx = cx + (sx * 11 if sx == 1 else sx * 11)
        gy = cy + (sy * 11 if sy == 1 else sy * 11)
        rect(img, gx - 1, gy - 1, 3, 3, GOLD_DARK)
        px(img, gx, gy, GOLD_HI)
        px(img, gx, gy + 2, GOLD_DARK)
    # 侧边小回纹（九宫格拉伸区保持简单，仅角落附近）
    for i in range(2):
        bx = 24 + i * 6
        rect(img, bx, 4, 3, 2, BRICK_MID)
        rect(img, W - 27 - i * 6, H - 6, 3, 2, BRICK_MID)
    # 四边中点小铆钉
    for (rx, ry) in ((W // 2 - 1, 3), (W // 2 - 1, H - 5), (3, H // 2 - 1), (W - 5, H // 2 - 1)):
        rect(img, rx, ry, 3, 3, GOLD_MID)
        px(img, rx, ry, GOLD_HI)
        px(img, rx + 2, ry + 2, GOLD_DARK)
    return img


# ---------------------------------------------------------------------------
# 按钮 96×40（九宫格 slice: 左右 18 / 上下 16）
# ---------------------------------------------------------------------------

def _button_base(palette, dst=None):
    """palette: dict(top, hi, mid, lo, edge, ink, inner_hi, inner_lo, stud)。"""
    W, H = 96, 40
    img = new(W, H)
    # 外轮廓 + 底部投影（向下 2px 的厚底，形成可按压感）
    rrect(img, 0, 0, W, H, 11, INK)
    rrect(img, 2, 2, W - 4, H - 6, 9, palette["edge"])
    # 主体
    rrect(img, 2, 2, W - 4, H - 8, 9, palette["lo"])
    rrect(img, 3, 3, W - 6, H - 11, 8, palette["mid"])
    rrect(img, 4, 4, W - 8, H - 15, 7, palette["top"])
    # 顶部高光（左上）
    rrect(img, 7, 4, W - 24, 3, 2, palette["hi"])
    rrect(img, 5, 6, 3, 10, 2, palette["hi"])
    # 下部内阴影
    rrect(img, 8, H - 12, W - 16, 3, 2, palette["lo"])
    # 内细描边
    hline(img, 14, W - 15, 5, palette["inner_hi"])
    hline(img, 16, W - 17, H - 11, palette["inner_lo"])
    # 左右端黄铜小钉 / 角标
    for sx in (10, W - 12):
        rect(img, sx, H // 2 - 3, 2, 2, palette["stud"])
        px(img, sx, H // 2 - 3, WHITE)
        px(img, sx + 1, H // 2 - 2, palette["lo"])
    # 中段装饰短纹（九宫格拉伸区中心保持简洁）
    hline(img, 14, 22, H - 15, palette["lo"])
    hline(img, W - 23, W - 15, H - 15, palette["lo"])
    return img


def _c_hex(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


_c = _c_hex

BUTTON_PALETTES = {
    "button_normal": dict(top=_c("#4B7C7E"), mid=_c("#3E6D70"), lo=_c("#30595D"), edge=_c("#213F45"),
                          hi=_c("#6FA4A2"), inner_hi=_c("#7FB3AF"), inner_lo=_c("#284C51"), stud=GOLD_MID),
    "button_primary": dict(top=_c("#D06A51"), mid=_c("#BE5A44"), lo=_c("#9C4436"), edge=_c("#6E2F29"),
                           hi=_c("#EF9576"), inner_hi=_c("#F4A789"), inner_lo=_c("#84382E"), stud=GOLD_LIGHT),
    "button_warn": dict(top=_c("#C9892F"), mid=_c("#B57525"), lo=_c("#945B1D"), edge=_c("#684018"),
                        hi=_c("#F0BC61"), inner_hi=_c("#F7CA75"), inner_lo=_c("#7E4C18"), stud=_c("#FFE9A6")),
    "button_disabled": dict(top=_c("#7E8A85"), mid=_c("#727E79"), lo=_c("#5F6B66"), edge=_c("#48524F"),
                            hi=_c("#96A09A"), inner_hi=_c("#A3ADA6"), inner_lo=_c("#55615C"), stud=_c("#8B9691")),
}


def build_button(kind):
    pal = BUTTON_PALETTES[kind]
    img = _button_base(pal)
    if kind == "button_warn":
        # 警示斜纹：在底部内沿加一排小斜纹（保持文字区干净）
        for x in range(14, 82, 6):
            px(img, x, 32, INK_SOFT)
            px(img, x + 1, 31, INK_SOFT)
            px(img, x + 2, 30, GOLD_LIGHT)
        # 顶部左侧小三角感叹标识（图形化，非文字）
        poly(img, [(13, 12), (16, 12), (15, 16), (14, 16)], _c("#FFE9A6"))
    elif kind == "button_primary":
        # 中央小菱形纹（很淡，不干扰文字）
        px(img, 48, 8, GOLD_HI)
        px(img, 48, 30, GOLD_LIGHT)
    elif kind == "button_normal":
        px(img, 48, 8, _c("#9CCBC5"))
    elif kind == "button_disabled":
        rrect(img, 2, 2, 92, 32, 9, _c("#7E8A85"))
        rrect(img, 4, 4, 88, 26, 7, _c("#8B9691"))
        rrect(img, 7, 4, 72, 3, 2, _c("#A2ACA6"))
        rrect(img, 8, 27, 80, 3, 2, _c("#6F7B76"))
        hline(img, 14, 81, 6, _c("#B2BBB5"))
    return img


# ---------------------------------------------------------------------------
# 顶部 HUD 条幅 1280×64
# ---------------------------------------------------------------------------

def build_hud_bg():
    W, H = 1280, 64
    img = new(W, H)
    # 底：深青木条（信息区保持低对比、可读）
    rect(img, 0, 0, W, H, INK)
    # 主色带
    rect(img, 0, 6, W, H - 12, _c("#213B40"))
    # 竖向木纹/漆面渐变
    for y in range(8, 52, 2):
        shade = mix(_c("#29474C"), _c("#1E373C"), (y - 8) / 44.0)
        rect(img, 2, y, W - 4, 2, shade)
    # 细微横向纹理（低对比）
    rng = random.Random(77)
    for _ in range(120):
        x = rng.randint(24, W - 80)
        y = rng.randint(12, 50)
        ln = rng.randint(6, 22)
        hline(img, x, x + ln, y, _c("#2D4D52") if rng.random() < 0.5 else _c("#1C3338"))
    # 顶部瓦檐：木梁 + 瓦当圆头
    rect(img, 0, 0, W, 8, INK)
    rect(img, 0, 2, W, 4, _c("#5A3E2B"))
    rect(img, 0, 2, W, 1, _c("#8A603F"))
    rect(img, 0, 5, W, 2, _c("#3C2A21"))
    for x in range(8, W - 8, 24):
        # 瓦当（小圆瓦头）
        ellipse(img, x + 8, 4, 6, 5, _c("#3B2A23"))
        ellipse(img, x + 8, 4, 4, 4, _c("#7A5538"))
        ellipse(img, x + 8, 3, 2, 2, _c("#A77A4F"))
        px(img, x + 7, 2, GOLD_MID)
        px(img, x + 7, 5, _c("#3A2922"))
    # 底部金线 + 木边 + 投影
    rect(img, 0, H - 10, W, 3, _c("#1A2C30"))
    rect(img, 0, H - 8, W, 2, GOLD_MID)
    rect(img, 0, H - 7, W, 1, GOLD_LIGHT)
    rect(img, 0, H - 6, W, 6, _c("#3C2A22"))
    rect(img, 0, H - 6, W, 2, _c("#6F4C33"))
    rect(img, 0, H - 2, W, 2, INK)
    hline(img, 0, W - 1, H - 1, (0, 0, 0, 160))
    # 左右两端小灯笼（不侵入信息区：x<60 / x>1220）
    for cx in (28, W - 29):
        _lantern(img, cx, 14, small=True)
    # 左右木端柱
    for x0 in (0, W - 8):
        rect(img, x0, 6, 8, H - 14, _c("#3C2A22"))
        rect(img, x0 + (1 if x0 == 0 else 2), 8, 2, H - 20, _c("#6E4C33"))
        rect(img, x0 + (2 if x0 == 0 else 1), 48, 4, 4, GOLD_DARK)
        px(img, x0 + 3, 49, GOLD_LIGHT)
    # 装饰回纹：两端附近各一组，中心信息区不加
    for bx in (78, W - 98):
        for i in range(4):
            rect(img, bx + i * 5, 14, 3, 2, _c("#C99A56"))
            rect(img, bx + i * 5, 14, 2, 6, _c("#C99A56"))
    # 中央淡淡小菱形点缀（顶部）
    px(img, W // 2, 10, GOLD_MID)
    px(img, W // 2 - 2, 11, GOLD_DARK)
    px(img, W // 2 + 2, 11, GOLD_DARK)
    # 中央上沿小挂饰（铜钱）
    ellipse(img, W // 2, 12, 4, 4, INK)
    ellipse(img, W // 2, 12, 3, 3, GOLD_MID)
    px(img, W // 2, 11, BRICK)
    rect(img, W // 2 - 1, 11, 2, 2, BRICK_DARK)
    return img


def _lantern(img, cx, cy, small=False, scale=1.0):
    """暖红灯笼（无文字）：金帽 + 红身 + 金穗；绘制到 img。"""
    r = 6 if small else 9
    # 挂绳
    vline(img, cx, max(0, cy - r - 4), cy - r - 1, INK)
    # 光晕
    lay = new_img_alpha(img)
    ellipse(lay, cx, cy, r + 5, r + 5, (255, 170, 90, 36))
    ellipse(lay, cx, cy, r + 2, r + 2, (255, 190, 110, 40))
    img.alpha_composite(lay)
    # 金帽
    rrect(img, cx - (4 if small else 5), cy - r - 2, 9 if small else 11, 4, 1, INK)
    rrect(img, cx - (3 if small else 4), cy - r - 1, 7 if small else 9, 2, 1, GOLD)
    px(img, cx - 2, cy - r - 1, GOLD_HI)
    # 灯身
    ellipse(img, cx, cy, r + 2, r + 2, INK)
    ellipse(img, cx, cy, r, r + 1, LANTERN_DARK)
    ellipse(img, cx - 1, cy, r - 1, r, LANTERN)
    ellipse(img, cx - 2, cy - 1, r - 4, r - 3, LANTERN_HI)
    # 灯骨纵纹
    for dx in (-3, 0, 3):
        if small:
            vline(img, cx + dx, cy - r + 2, cy + r - 2, LANTERN_DARK if dx != 0 else GOLD_LIGHT)
        else:
            vline(img, cx + dx, cy - r + 2, cy + r - 2, LANTERN_DARK if dx != 0 else GOLD_LIGHT)
    # 下金帽 + 流苏
    rrect(img, cx - (4 if small else 5), cy + r - 1, 9 if small else 11, 4, 1, INK)
    rrect(img, cx - (3 if small else 4), cy + r, 7 if small else 9, 2, 1, GOLD_MID)
    if not small:
        rect(img, cx - 1, cy + r + 3, 3, 4, GOLD)
        rect(img, cx - 2, cy + r + 7, 5, 3, GOLD_MID)
        px(img, cx, cy + r + 9, GOLD_DARK)
    else:
        rect(img, cx - 1, cy + r + 2, 3, 3, GOLD)
        px(img, cx, cy + r + 5, GOLD_DARK)


def new_img_alpha(img):
    return Image.new("RGBA", img.size, (0, 0, 0, 0))


# ---------------------------------------------------------------------------
# 标题/开始菜单插画 1280×720（傍晚暖光小城街角：右侧亮店门 + 树 + 路边摊；左侧暗部留给 UI）
# ---------------------------------------------------------------------------

def build_title_bg():
    W, H = 1280, 720
    img = new(W, H, _c("#2E3554"))
    rng = random.Random(20261223)

    # ---- 天空：暮色渐变（分段色带 + 抖动过渡，无模糊） ----
    sky_stops = [
        (0, _c("#252C4C")), (70, _c("#313A5E")), (140, _c("#454A70")),
        (205, _c("#5E547E")), (260, _c("#825F84")), (305, _c("#A86C80")),
        (340, _c("#CA7F79")), (372, _c("#E89A77")), (404, _c("#F5B77F")),
        (440, _c("#F9CD92")),
    ]
    for y in range(0, 452):
        # 找到色带
        c = sky_stops[-1][1]
        for i in range(len(sky_stops) - 1):
            y0, c0 = sky_stops[i]
            y1, c1 = sky_stops[i + 1]
            if y0 <= y < y1:
                t = (y - y0) / max(1, (y1 - y0))
                c = mix(c0, c1, t)
                break
        rect(img, 0, y, W, 1, c)

    # 星星（上半部）
    for _ in range(95):
        sx, sy = rng.randint(0, W - 1), rng.randint(0, 190)
        if sy < 60 and rng.random() < 0.5:
            continue
        a = rng.choice([120, 160, 200, 235])
        col_ = rng.choice([(255, 244, 214), (230, 232, 255), (255, 225, 190)])
        lay = Image.new("RGBA", (2, 2), (col_[0], col_[1], col_[2], a))
        img.alpha_composite(lay, dest=(sx, sy))
        if rng.random() < 0.18:
            px(img, sx - 1, sy, (col_[0], col_[1], col_[2], 100))
            px(img, sx + 1, sy, (col_[0], col_[1], col_[2], 100))
            px(img, sx, sy - 1, (col_[0], col_[1], col_[2], 100))
            px(img, sx, sy + 1, (col_[0], col_[1], col_[2], 100))

    # ---- 云：横向像素云团，底部被夕阳染暖 ----
    clouds = [
        (95, 120, 150, 16, "#65587E", "#B9788A", "#F1A98A"),
        (430, 168, 180, 14, "#6C5C82", "#C0828B", "#F6B18C"),
        (730, 92, 150, 14, "#5B5178", "#A8758A", "#EA9F86"),
        (980, 150, 170, 16, "#6E5A80", "#C4848B", "#F7B28A"),
        (1160, 70, 130, 12, "#5A5178", "#A8758A", "#EFA486"),
    ]
    for (cx, cy, cw, ch, dark, mid, lit) in clouds:
        lay = new(W, H)
        # 云体
        rx = cw // 2
        ellipse(lay, cx, cy, rx, ch, _c(dark))
        ellipse(lay, cx - rx // 3, cy - 6, rx // 2, ch // 2 + 2, _c(dark))
        ellipse(lay, cx + rx // 3, cy - 4, rx // 2 - 4, ch // 2 + 2, _c(dark))
        ellipse(lay, cx + 10, cy + 2, rx - 6, ch // 2, _c(mid))
        ellipse(lay, cx - rx // 4, cy + 5, rx // 2, ch // 3, _c(mid))
        # 底部夕阳勾边
        for xx in range(cx - rx + 8, cx + rx - 8):
            dy = int(math.sqrt(max(0, 1 - ((xx - cx) / rx) ** 2)) * (ch - 2))
            px(lay, xx, cy + dy - 2, _c(lit))
            if rng.random() < 0.5:
                px(lay, xx, cy + dy - 4, _c(lit))
        img.alpha_composite(lay)

    # ---- 落日与光晕（在远处屋顶后） ----
    sunx, suny = 545, 398
    glow = new(W, H)
    for r, a in ((150, 16), (110, 22), (78, 30), (55, 40)):
        ellipse(glow, sunx, suny, r, int(r * 0.8), (255, 214, 140, a))
    img.alpha_composite(glow)
    ellipse(img, sunx, suny, 34, 34, _c("#FFE3A6"))
    ellipse(img, sunx, suny, 26, 26, _c("#FFF1C4"))
    ellipse(img, sunx - 6, suny - 6, 14, 14, _c("#FFF9E0"))

    # ---- 远山 / 远城剪影 ----
    hills = new(W, H)
    # 远山（紫灰）
    pts = [(0, 452), (0, 404), (60, 388), (140, 372), (220, 386), (300, 378), (380, 392), (460, 390),
           (540, 404), (620, 396), (710, 382), (800, 394), (900, 380), (1000, 392), (1100, 384),
           (1200, 396), (1280, 388), (1280, 452)]
    poly(hills, pts, _c("#5C5578"))
    # 近山（深紫青）
    pts2 = [(0, 460), (0, 430), (110, 416), (230, 432), (360, 422), (500, 440), (650, 426), (800, 440),
            (960, 424), (1120, 436), (1280, 424), (1280, 470), (0, 470)]
    poly(hills, pts2, _c("#43486A"))
    img.alpha_composite(hills)

    # 远处屋顶 / 楼房剪影（地平线 y≈420..470）
    town = new(W, H)
    # 远处水塔、烟囱、楼房
    rect(town, 60, 392, 30, 60, _c("#3B4162"))
    rect(town, 65, 378, 20, 16, _c("#3B4162"))
    rect(town, 70, 370, 10, 10, _c("#3B4162"))
    poly(town, [(56, 392), (94, 392), (88, 380), (62, 380)], _c("#343B5B"))
    for (tx, tw, th) in ((240, 46, 36), (300, 34, 50), (345, 60, 30), (420, 38, 44), (930, 50, 36),
                          (990, 44, 54), (1040, 60, 32), (1180, 44, 42), (1230, 52, 34)):
        rect(town, tx, 452 - th, tw, th + 20, _c("#393F60"))
        poly(town, [(tx - 4, 452 - th), (tx + tw + 4, 452 - th), (tx + tw - 6, 452 - th - 12), (tx + 6, 452 - th - 12)], _c("#303656"))
        # 远处小窗暖灯
        for wy in range(452 - th + 8, 452 - 6, 12):
            for wx in range(tx + 6, tx + tw - 6, 12):
                if rng.random() < 0.32:
                    rect(town, wx, wy, 5, 6, _c("#F6C477"))
                    px(town, wx + 1, wy + 1, _c("#FFF1BF"))
    # 左侧近处暗屋剪影（给 UI 留暗区）
    poly(town, [(0, 560), (0, 356), (40, 344), (96, 350), (150, 330), (214, 342), (286, 338), (336, 352),
                (392, 360), (430, 384), (438, 470), (410, 560)], _c("#252F45"))
    poly(town, [(0, 380), (60, 350), (160, 344), (250, 352), (330, 360), (360, 384), (250, 396), (140, 388), (0, 404)], _c("#1F293D"))
    img.alpha_composite(town)

    # 中景左侧：暗色老街铺面（低对比，留作文字背景）
    left_block = new(W, H)
    # 一排暗屋
    poly(left_block, [(0, 560), (0, 420), (36, 408), (120, 416), (122, 560)], _c("#2B3549"))
    poly(left_block, [(0, 420), (36, 396), (120, 404), (120, 418), (36, 410), (0, 424)], _c("#232C3F"))
    poly(left_block, [(126, 560), (126, 438), (206, 424), (292, 438), (292, 560)], _c("#303B50"))
    poly(left_block, [(120, 438), (206, 410), (300, 436), (292, 446), (206, 426), (126, 446)], _c("#252F43"))
    # 暗铺面的暖窗（少量、低亮度）
    for (wx, wy, ww, wh) in ((152, 462, 28, 26), (204, 458, 24, 30), (44, 446, 28, 24)):
        rect(left_block, wx - 3, wy - 3, ww + 6, wh + 6, _c("#1E2839"))
        rect(left_block, wx, wy, ww, wh, _c("#B77B4F"))
        rect(left_block, wx + 2, wy + 2, ww - 4, wh - 6, _c("#E9AE66"))
        rect(left_block, wx + ww // 2 - 1, wy, 2, wh, _c("#3A3026"))
        rect(left_block, wx, wy + wh // 2 - 1, ww, 2, _c("#3A3026"))
    # 小棚檐
    for (ax, ay, aw) in ((136, 448, 74), (30, 432, 54)):
        rect(left_block, ax, ay, aw, 7, _c("#4C3B3B"))
        for sx in range(ax, ax + aw, 10):
            rect(left_block, sx, ay, 5, 7, _c("#6B4640"))
        rect(left_block, ax, ay + 7, aw, 3, _c("#2A2533"))
    img.alpha_composite(left_block)

    # 中景电线杆与路灯
    _pole_and_wires(img, rng)

    # ---- 地面：暮色石板街（有透视的暖色光池） ----
    ground_top = 520
    rect(img, 0, ground_top, W, H - ground_top, _c("#4A4A58"))
    # 地面渐变（近处更暗 / 远处被夕阳照亮）
    for y in range(ground_top, H):
        t = (y - ground_top) / (H - ground_top)
        c = mix(_c("#8A6A70"), _c("#34384C"), t ** 0.75)
        rect(img, 0, y, W, 1, c)
    # 石板缝：横向透视行 + 错位竖缝
    slab_rows = [(520, 10), (530, 14), (544, 18), (562, 22), (584, 28), (612, 34), (646, 40), (686, 40)]
    for ri in range(len(slab_rows) - 1):
        y, hh = slab_rows[ri]
        next_y = slab_rows[ri + 1][0]
        step = 46 + ri * 12
        offset = (ri * 37) % step
        for xx in range(-offset, W + step, step):
            hline(img, xx, min(W - 1, xx + step - 2), y, _c("#2B2C3C"))
        # 石块高光边
        for xx in range(-offset, W + step, step):
            hline(img, xx, min(W - 1, xx + step - 2), y + 1, mix(_c("#B08280"), _c("#4A4D60"), ri / 7.0))
            vline(img, xx, y + 1, next_y - 2, _c("#352F40"))
    hline(img, 0, W - 1, ground_top, _c("#2A2A3A"))
    # 街沿石 / 路缘
    rect(img, 0, 514, W, 8, _c("#3A3B4A"))
    rect(img, 0, 514, W, 2, _c("#7E6675"))
    for xx in range(0, W, 64):
        vline(img, xx + 20, 516, 521, _c("#262838"))
    # 地面局部小石子 & 落叶
    for _ in range(80):
        gx, gy = rng.randint(0, W - 1), rng.randint(ground_top + 18, H - 4)
        if gx < 560 and gy < 640:
            continue
        px(img, gx, gy, rng.choice([_c("#5A4A5B"), _c("#39384A"), _c("#8B6A6A")]))
    for _ in range(18):
        lx, ly = rng.randint(640, 1260), rng.randint(560, 700)
        px(img, lx, ly, _c("#E7A55F"))
        px(img, lx + 1, ly, _c("#C77D48"))
        px(img, lx, ly + 1, _c("#B86B3E"))

    # 左侧暗角 + 底部暗角（供标题/按钮叠放）
    vign = new(W, H)
    for i in range(0, 16):
        xx = i * 22
        a = int(150 * (1 - i / 16.0) ** 1.4)
        rect(vign, xx, 0, 22, H, (14, 20, 32, a))
    for i in range(0, 10):
        yy = H - i * 16
        a = int(120 * (1 - i / 10.0) ** 1.3)
        rect(vign, 0, yy - 1, W, 1, (10, 14, 24, a))
        rect(vign, 0, yy - 2, W, 1, (10, 14, 24, a // 2))
    img.alpha_composite(vign)

    # ---- 右侧：温暖的小杂货店（主体） ----
    _title_store(img, rng)

    # ---- 大树（右侧框景 / 左上暗部树冠） ----
    _title_trees(img, rng)

    # ---- 路边小摊（右下前方，暖光） ----
    _title_stall(img, rng)

    # ---- 前景：暖光光池（店门、灯笼、路灯） ----
    _title_light_pools(img)

    # ---- 前景暗色剪影：左下草丛、右下植物 ----
    _title_foreground(img, rng)

    return img


def _pole_and_wires(img, rng):
    # 电线杆（中景偏左，深色剪影）
    px0, py0, py1 = 578, 300, 548
    rect(img, px0, py0, 8, py1 - py0, _c("#252C3E"))
    rect(img, px0 + 1, py0, 2, py1 - py0, _c("#3B4258"))
    rect(img, px0 - 22, py0 + 12, 52, 5, _c("#252C3E"))
    rect(img, px0 - 16, py0 + 28, 40, 4, _c("#252C3E"))
    for dx in (-18, -8, 8, 20):
        rect(img, px0 + dx, py0 + 8, 3, 6, _c("#1D2434"))
    # 电线（细 1px，连接左右）
    wires = [
        ((px0 - 18, py0 + 10), (450, 330), (360, 354)),
        ((px0 - 8, py0 + 10), (470, 312), (348, 352)),
        ((px0 + 18, py0 + 10), (700, 310), (880, 330)),
        ((px0 + 8, py0 + 10), (690, 284), (930, 316)),
        ((px0 - 8, py0 + 30), (430, 352), (360, 368)),
        ((px0 + 20, py0 + 30), (720, 330), (940, 350)),
    ]
    for w in wires:
        for i in range(len(w) - 1):
            pixel_line(img, w[i][0], w[i][1], w[i + 1][0], w[i + 1][1], _c("#1D2434"))
            px(img, (w[i][0] + w[i + 1][0]) // 2, (w[i][1] + w[i + 1][1]) // 2 + 1, _c("#1D2434"))
            px(img, (w[i][0] + w[i + 1][0]) // 2, (w[i][1] + w[i + 1][1]) // 2 + 2, _c("#1D2434"))


def _title_store(img, rng):
    # 店铺位置：x 668..1132，地面基线 y=560，檐口 y=250，屋脊 y=180
    x0, x1 = 668, 1132
    base_y = 566
    # 侧墙/主体墙面
    rect(img, x0, 260, x1 - x0, base_y - 260, _c("#8B5F55"))       # 暗砖基色
    # 暖光打的墙：上暖黄、下偏砖色
    for y in range(262, base_y):
        t = (y - 262) / (base_y - 262)
        c = mix(_c("#E9B98B"), _c("#C98A6B"), t)
        rect(img, x0 + 6, y, x1 - x0 - 12, 1, c)
    # 墙面横向木板/砖缝
    for y in range(300, base_y, 22):
        hline(img, x0 + 8, x1 - 9, y, _c("#B57F68"))
        hline(img, x0 + 8, x1 - 9, y + 1, _c("#F0C795"))
    # 左右木柱
    for px_ in (x0, x1 - 18):
        rect(img, px_, 268, 18, base_y - 268, INK)
        rect(img, px_ + 2, 270, 14, base_y - 272, _c("#5C3B2C"))
        rect(img, px_ + 3, 272, 4, base_y - 280, _c("#8E5C3B"))
        rect(img, px_ + 12, 274, 3, base_y - 284, _c("#3D281F"))
    # 二层：两扇暖光木窗 + 小阳台栏杆
    for wx in (716, 944):
        rect(img, wx - 8, 300, 96, 78, INK)
        rect(img, wx - 5, 303, 90, 72, _c("#4A3026"))
        rect(img, wx, 308, 80, 62, _c("#F4C172"))
        rect(img, wx + 4, 312, 72, 28, _c("#FFD98C"))
        # 窗格
        rect(img, wx + 38, 308, 4, 62, _c("#4A3026"))
        rect(img, wx, 336, 80, 4, _c("#4A3026"))
        # 窗帘
        poly(img, [(wx, 308), (wx + 22, 308), (wx + 12, 334), (wx, 334)], _c("#E38A62"))
        poly(img, [(wx + 80, 308), (wx + 60, 308), (wx + 68, 334), (wx + 80, 334)], _c("#E38A62"))
        # 窗台花箱
        rect(img, wx - 6, 372, 92, 8, _c("#2B3A3C"))
        rect(img, wx - 4, 370, 88, 8, _c("#805438"))
        for i, fx in enumerate(range(wx + 2, wx + 82, 12)):
            ellipse(img, fx + 4, 366, 5, 5, _c("#4E714C"))
            ellipse(img, fx + 3, 364, 3, 3, _c("#7FA665"))
            if i % 2 == 0:
                px(img, fx + 4, 362, _c("#F3C26B"))
                px(img, fx + 3, 361, _c("#FFE3A6"))
            else:
                px(img, fx + 5, 361, _c("#E5735A"))
                px(img, fx + 4, 360, _c("#FFB199"))
        # 窗上小瓦檐
        rect(img, wx - 16, 292, 112, 6, INK)
        poly(img, [(wx - 22, 294), (wx - 8, 284), (wx + 108, 284), (wx + 122, 294)], _c("#3B4A55"))
        poly(img, [(wx - 18, 292), (wx - 6, 286), (wx + 104, 286), (wx + 116, 292)], _c("#596B78"))
        for tx in range(wx - 12, wx + 110, 14):
            px(img, tx, 290, _c("#7C8E99"))
    # 屋顶：大瓦顶（深青灰 + 暖边）
    roof_pts = [(x0 - 42, 272), (x0 + 20, 210), (x0 + 150, 170), (x1 - 150, 170), (x1 - 20, 210), (x1 + 42, 272), (x1 + 30, 282), (x0 - 30, 282)]
    poly(img, roof_pts, INK)
    poly(img, [(x0 - 34, 272), (x0 + 26, 214), (x0 + 154, 176), (x1 - 154, 176), (x1 - 26, 214), (x1 + 34, 272), (x1 + 26, 276), (x0 - 26, 276)], _c("#374751"))
    # 瓦垄（斜向高光/暗线）
    for i in range(0, 34):
        xx = x0 - 22 + i * 14
        if xx < x0 + 30:
            y_start = 272 - int((xx - (x0 - 26)) * 0.9)
        elif xx > x1 - 28:
            y_start = 272 - int(((x1 + 26) - xx) * 0.9)
        else:
            y_start = 176
        for yy in range(max(178, y_start), 276, 6):
            px(img, xx, yy, _c("#526671"))
            px(img, xx + 1, yy + 1, _c("#26333D"))
            px(img, xx + 2, yy + 2, _c("#2E3D47"))
        # 瓦当圆头
        ellipse(img, xx, 274, 4, 4, _c("#2B3842"))
        ellipse(img, xx, 273, 2, 2, _c("#667B86"))
        px(img, xx - 1, 272, _c("#93A6AC"))
    # 屋脊暖光
    hline(img, x0 + 150, x1 - 150, 170, _c("#FFCA85"))
    hline(img, x0 + 150, x1 - 150, 171, _c("#D99B63"))
    # 屋脊两端小翘角
    for (rx, sy) in ((x0 + 146, 1), (x1 - 152, -1)):
        poly(img, [(rx, 172), (rx + sy * 14, 160), (rx + sy * 22, 160), (rx + sy * 12, 174)], INK)
        poly(img, [(rx + sy * 2, 171), (rx + sy * 14, 161), (rx + sy * 17, 162), (rx + sy * 9, 171)], _c("#4C606C"))
    # 小烟囱
    rect(img, x1 - 110, 152, 22, 36, INK)
    rect(img, x1 - 107, 154, 16, 30, _c("#5D4A48"))
    rect(img, x1 - 107, 154, 5, 30, _c("#87655A"))
    rect(img, x1 - 113, 148, 28, 7, INK)
    rect(img, x1 - 110, 150, 22, 4, _c("#6E5851"))

    # 招牌：木框 + 暖黄底 + 图形徽记（小店铺 + 篮子；无文字）
    sx0, sy0, sw, sh = 730, 278, 340, 66
    rrect(img, sx0, sy0, sw, sh, 8, INK)
    rrect(img, sx0 + 3, sy0 + 3, sw - 6, sh - 6, 6, WOOD_DARK)
    rrect(img, sx0 + 6, sy0 + 6, sw - 12, sh - 12, 4, _c("#F7D99A"))
    rrect(img, sx0 + 9, sy0 + 9, sw - 18, 10, 2, _c("#FFEBB7"))
    rrect(img, sx0 + 9, sy0 + sh - 17, sw - 18, 8, 2, _c("#E0B36C"))
    # 仓库招牌图形：左侧小房子/遮阳棚 + 右侧菜篮/叶子
    # 遮阳棚小铺
    e0x, e0y = sx0 + 28, sy0 + 22
    poly(img, [(e0x, e0y + 12), (e0x + 6, e0y), (e0x + 44, e0y), (e0x + 50, e0y + 12)], INK)
    for i in range(5):
        col = BRICK if i % 2 == 0 else CREAM
        poly(img, [(e0x + 2 + i * 9, e0y + 12), (e0x + 5 + i * 8, e0y + 3), (e0x + 13 + i * 8, e0y + 3), (e0x + 10 + i * 9, e0y + 12)], col)
    rect(img, e0x + 8, e0y + 13, 34, 18, INK)
    rect(img, e0x + 10, e0y + 15, 30, 14, _c("#B95B44"))
    rect(img, e0x + 13, e0y + 18, 10, 11, _c("#FFD98C"))
    rect(img, e0x + 27, e0y + 17, 10, 14, _c("#6E452D"))
    ellipse(img, e0x + 40, e0y + 6, 4, 4, LEAF_MID)
    px(img, e0x + 38, e0y + 4, LEAF_LIGHT)
    # 徽记：菜篮 + 叶子
    bx, by = sx0 + 196, sy0 + 26
    poly(img, [(bx, by + 14), (bx + 42, by + 14), (bx + 36, by + 32), (bx + 6, by + 32)], INK)
    poly(img, [(bx + 3, by + 17), (bx + 39, by + 17), (bx + 34, by + 30), (bx + 8, by + 30)], _c("#C98C4B"))
    for i in range(5):
        hline(img, bx + 7 + i, bx + 35 - i, by + 20 + i * 2, _c("#8B5C31"))
        hline(img, bx + 8 + i, bx + 34 - i, by + 21 + i * 2, _c("#E4B26C"))
    # 篮中蔬果
    ellipse(img, bx + 12, by + 12, 8, 7, _c("#7FA665"))
    ellipse(img, bx + 10, by + 10, 4, 3, _c("#C9DD9A"))
    ellipse(img, bx + 27, by + 12, 7, 7, _c("#E4794F"))
    ellipse(img, bx + 25, by + 10, 3, 3, _c("#FFB88C"))
    ellipse(img, bx + 20, by + 8, 6, 5, _c("#EDBB5A"))
    px(img, bx + 18, by + 6, _c("#FFE9A6"))
    rect(img, bx + 19, by + 2, 3, 6, _c("#6E452D"))
    # 两侧小星点缀
    for (dx, dyy) in ((sx0 + 112, sy0 + 18), (sx0 + 116, sy0 + 42), (sx0 + 254, sy0 + 16), (sx0 + 262, sy0 + 44), (sx0 + 284, sy0 + 28)):
        px(img, dx, dyy, BRICK_LIGHT)
        px(img, dx - 1, dyy, _c("#FFE9A6"))
        px(img, dx + 1, dyy, _c("#FFE9A6"))
        px(img, dx, dyy - 1, _c("#FFE9A6"))
        px(img, dx, dyy + 1, _c("#FFE9A6"))
    # 招牌两侧小灯
    for lx in (sx0 - 2, sx0 + sw + 2):
        ellipse(img, lx, sy0 + sh // 2, 6, 6, INK)
        ellipse(img, lx, sy0 + sh // 2, 4, 4, GOLD)
        ellipse(img, lx - 1, sy0 + sh // 2 - 1, 2, 2, _c("#FFF6D8"))

    # 一层：遮阳棚（砖红 / 奶油条纹）横跨店面
    ax0, ax1, ay0 = x0 + 4, x1 - 4, 352
    for i in range(0, ax1 - ax0, 22):
        col = BRICK if (i // 22) % 2 == 0 else CREAM
        col_d = BRICK_MID if (i // 22) % 2 == 0 else CREAM_MID
        # 斜棚面
        poly(img, [(ax0 + i, ay0), (ax0 + i + 22, ay0), (ax0 + i + 26, ay0 + 28), (ax0 + i + 6, ay0 + 28)], col)
        poly(img, [(ax0 + i, ay0), (ax0 + i + 22, ay0), (ax0 + i + 22, ay0 + 4), (ax0 + i, ay0 + 4)], _c("#FFE6B8") if col == BRICK else WHITE)
        # 垂边
        rrect(img, ax0 + i + 3, ay0 + 26, 22, 12, 5, col)
        rect(img, ax0 + i + 6, ay0 + 27, 12, 2, col_d)
    # 遮阳棚墨线
    hline(img, ax0, ax1, ay0, INK)
    hline(img, ax0 + 4, ax1 + 2, ay0 + 28, INK)
    for i in range(0, ax1 - ax0, 22):
        pixel_line(img, ax0 + i, ay0, ax0 + i + 4, ay0 + 28, INK)
        rect(img, ax0 + i + 2, ay0 + 36, 26, 3, INK)
        rect(img, ax0 + i + 4, ay0 + 36, 20, 2, _c("#5B3B31"))

    # 一层左侧：大展示窗（暖光透出，看见货架与商品剪影）
    wx0, wy0, ww, wh = x0 + 26, 408, 196, 128
    rect(img, wx0 - 8, wy0 - 8, ww + 16, wh + 16, INK)
    rect(img, wx0 - 4, wy0 - 4, ww + 8, wh + 8, _c("#5C3B2C"))
    rect(img, wx0, wy0, ww, wh, _c("#FFD688"))
    # 室内暖光层次
    for yy in range(wy0, wy0 + wh):
        t = (yy - wy0) / wh
        rect(img, wx0, yy, ww, 1, mix(_c("#FFF0B8"), _c("#F2AE58"), t))
    # 货架（三层）
    for sy in (wy0 + 44, wy0 + 82, wy0 + 118):
        rect(img, wx0 + 6, sy, ww - 12, 6, _c("#8C5836"))
        rect(img, wx0 + 6, sy, ww - 12, 2, _c("#C98E58"))
    # 商品剪影（用暖色块：瓶子、盒子、罐子、水果）
    goods = [
        (wy0 + 18, _c("#B85A43"), 18, 26), (wy0 + 24, _c("#D69E44"), 12, 20), (wy0 + 16, _c("#3D8580"), 14, 28),
        (wy0 + 22, _c("#E9B95B"), 16, 22), (wy0 + 18, _c("#C26F45"), 12, 26), (wy0 + 24, _c("#6D925D"), 14, 20),
        (wy0 + 56, _c("#A84A39"), 20, 24), (wy0 + 60, _c("#EDBB5A"), 12, 20), (wy0 + 54, _c("#4F8E99"), 16, 28),
        (wy0 + 58, _c("#E2A85B"), 14, 24), (wy0 + 62, _c("#9B4A3B"), 12, 20), (wy0 + 56, _c("#7B9A6A"), 18, 26),
        (wy0 + 94, _c("#C97845"), 16, 24), (wy0 + 90, _c("#E9C06C"), 14, 28), (wy0 + 96, _c("#A8503E"), 18, 22),
        (wy0 + 92, _c("#5A8E93"), 14, 26), (wy0 + 94, _c("#E5B05B"), 16, 22),
    ]
    gx = wx0 + 14
    for i, (gy, gcol, gw, gh) in enumerate(goods):
        if gx + gw > wx0 + ww - 8:
            break
        rrect(img, gx, gy, gw, gh, 3, gcol)
        rect(img, gx + 2, gy + 2, max(2, gw // 3), gh - 8, mix(gcol, WHITE, 0.32))
        if i % 3 == 0:
            rect(img, gx + gw // 2 - 2, gy - 4, 4, 5, _c("#6C452D"))
        gx += gw + 6
    # 玻璃反光斜条
    for i, sx in enumerate((wx0 + 26, wx0 + 62, wx0 + 132)):
        for k in range(0, 54, 2):
            px(img, sx + k, wy0 + 6 + k, (255, 255, 255, 70 if i != 1 else 45))
            px(img, sx + k + 1, wy0 + 6 + k, (255, 255, 255, 55 if i != 1 else 35))
    # 窗框竖格
    rect(img, wx0 + ww // 2 - 3, wy0, 6, wh, _c("#5C3B2C"))
    rect(img, wx0 + ww // 2 - 3, wy0, 2, wh, _c("#8E5C3B"))
    # 窗台木沿
    rect(img, wx0 - 14, wy0 + wh + 8, ww + 28, 10, INK)
    rect(img, wx0 - 11, wy0 + wh + 10, ww + 22, 6, _c("#7D5235"))
    rect(img, wx0 - 11, wy0 + wh + 10, ww + 22, 2, _c("#B88558"))
    # 窗内节日小灯串（沿窗上沿）
    for k in range(6):
        lx = wx0 + 14 + k * 33
        ellipse(img, lx, wy0 + 8, 3, 3, _c("#FFF1C2"))
        px(img, lx, wy0 + 8, _c("#FFFFFF"))
        px(img, lx - 1, wy0 + 7, _c("#FFD98C"))
    # 窗下花箱/盆栽
    for i, fx in enumerate((wx0 + 12, wx0 + 44, wx0 + 150, wx0 + 178)):
        _potted_plant(img, fx, wy0 + wh + 34, i % 2, scale=1.0)

    # 一层右侧：店门（敞开，暖光溢出）+ 玻璃门扇
    dx0, dy0, dw, dh = x0 + 272, 404, 118, 150
    rect(img, dx0 - 10, dy0 - 10, dw + 20, dh + 20, INK)
    rect(img, dx0 - 6, dy0 - 6, dw + 12, dh + 12, _c("#5C3B2C"))
    rect(img, dx0 - 3, dy0 - 3, dw + 6, dh + 6, _c("#8E5C3B"))
    rect(img, dx0, dy0, dw, dh, _c("#FFE3A0"))
    for yy in range(dy0, dy0 + dh):
        t = (yy - dy0) / dh
        rect(img, dx0, yy, dw, 1, mix(_c("#FFF4C8"), _c("#F5B665"), t))
    # 门内货架剪影与暖帘
    rect(img, dx0 + 8, dy0 + 26, dw - 16, 4, _c("#9B6A3F"))
    for i, (gx_, gc, gw_, gh_) in enumerate(((dx0 + 12, _c("#B65B43"), 16, 32), (dx0 + 34, _c("#E3AB55"), 14, 28),
                                              (dx0 + 56, _c("#4C8986"), 18, 34), (dx0 + 82, _c("#D28B45"), 14, 30))):
        rrect(img, gx_, dy0 + 60 - gh_ // 2, gw_, gh_ + 30, 3, gc)
    # 半帘（砖红/奶油格）
    for i in range(0, dw, 14):
        col = BRICK if (i // 14) % 2 == 0 else CREAM
        rrect(img, dx0 + i + 1, dy0, 13, 30, 3, col)
    rect(img, dx0, dy0, dw, 5, INK)
    # 门框竖条 + 门扇（右半扇向外开）
    rect(img, dx0 + dw // 2 - 3, dy0, 6, dh, _c("#5C3B2C"))
    rect(img, dx0 + dw // 2 - 3, dy0, 2, dh, _c("#8E5C3B"))
    # 玻璃门扇（向外侧倾斜）
    poly(img, [(dx0 + dw, dy0 + 4), (dx0 + dw + 30, dy0 + 20), (dx0 + dw + 30, dy0 + dh - 6), (dx0 + dw, dy0 + dh)], INK)
    poly(img, [(dx0 + dw + 3, dy0 + 10), (dx0 + dw + 26, dy0 + 23), (dx0 + dw + 26, dy0 + dh - 14), (dx0 + dw + 3, dy0 + dh - 6)], _c("#7C5037"))
    poly(img, [(dx0 + dw + 7, dy0 + 20), (dx0 + dw + 22, dy0 + 29), (dx0 + dw + 22, dy0 + dh - 24), (dx0 + dw + 7, dy0 + dh - 16)], _c("#FFE2A0"))
    for k in range(0, 34, 3):
        px(img, dx0 + dw + 12 + k // 2, dy0 + 34 + k, (255, 255, 255, 110))
    rect(img, dx0 + dw + 22, dy0 + 82, 3, 18, GOLD)
    # 门槛石阶
    rrect(img, dx0 - 22, dy0 + dh + 2, dw + 52, 14, 3, INK)
    rrect(img, dx0 - 19, dy0 + dh + 4, dw + 46, 9, 2, _c("#B58C70"))
    rect(img, dx0 - 15, dy0 + dh + 4, dw + 38, 2, _c("#E2BE99"))
    rect(img, dx0 - 15, dy0 + dh + 10, dw + 38, 2, _c("#8A6550"))
    rrect(img, dx0 - 30, dy0 + dh + 12, dw + 66, 10, 3, INK)
    rrect(img, dx0 - 27, dy0 + dh + 13, dw + 60, 6, 2, _c("#9C7862"))
    rect(img, dx0 - 22, dy0 + dh + 13, dw + 50, 1, _c("#C9A483"))

    # 灯笼：门两侧（大）+ 屋檐下两串小灯
    _lantern(img, dx0 - 18, 410, small=False)
    _lantern(img, dx0 + dw + 34, 404, small=False)
    _lantern(img, x0 + 22, 392, small=True)
    _lantern(img, x1 - 26, 392, small=True)
    # 屋檐灯串（暖黄小灯）
    for k in range(14):
        lx = x0 + 40 + k * 29
        ly = 370 + int(6 * math.sin(k * 0.9))
        px(img, lx, ly, _c("#FFF6CF"))
        px(img, lx, ly - 1, _c("#FFD98C"))
        px(img, lx - 1, ly - 2, _c("#D99E5A"))
    # 门边小黑板（图形：一碗面/包子 + 菜篮；无字）
    bx0, by0, bw, bh = x0 + 30, 540, 58, 46
    poly(img, [(bx0 + 6, by0), (bx0 + bw - 2, by0), (bx0 + bw + 2, by0 + bh), (bx0, by0 + bh)], INK)
    poly(img, [(bx0 + 8, by0 + 4), (bx0 + bw - 5, by0 + 4), (bx0 + bw - 3, by0 + bh - 4), (bx0 + 4, by0 + bh - 4)], _c("#3B4C4D"))
    poly(img, [(bx0 + 12, by0 + 8), (bx0 + bw - 9, by0 + 8), (bx0 + bw - 9, by0 + 22), (bx0 + 12, by0 + 22)], _c("#516566"))
    # 粉笔画：小碗 + 热气
    rect(img, bx0 + 20, by0 + 22, 16, 3, CREAM)
    rect(img, bx0 + 22, by0 + 25, 12, 4, CREAM_MID)
    rect(img, bx0 + 25, by0 + 29, 6, 2, CREAM_DARK)
    for k in (24, 28, 32):
        pixel_line(img, bx0 + k, by0 + 19, bx0 + k + 1, by0 + 15, _c("#E8D6AF"))
    # 小粉笔星
    px(img, bx0 + 43, by0 + 14, _c("#F5D58A"))
    px(img, bx0 + 42, by0 + 15, _c("#F5D58A"))
    px(img, bx0 + 44, by0 + 15, _c("#F5D58A"))
    px(img, bx0 + 43, by0 + 16, _c("#F5D58A"))

    # 店门左侧长凳 + 菜筐 + 南瓜/西瓜（暖光下的小摊生活）
    _bench(img, x0 + 236, 560, 70)
    # 门口大花盆（右侧）
    for (fx, scale, kind) in ((x1 - 44, 1.25, 0), (x1 - 84, 1.0, 1), (x0 + 250, 0.95, 0)):
        _potted_plant(img, fx, 574, kind, scale=scale)
    # 门口木箱蔬果
    _crate_goods(img, x0 + 122, 560, 2)
    _crate_goods(img, x0 + 196, 566, 1)


def _bench(img, cx, base_y, w):
    x0 = cx - w // 2
    rect(img, x0 + 4, base_y - 14, 5, 16, INK)
    rect(img, x0 + w - 9, base_y - 14, 5, 16, INK)
    rrect(img, x0 - 2, base_y - 30, w + 4, 8, 2, INK)
    rrect(img, x0, base_y - 28, w, 5, 2, _c("#9A6541"))
    rect(img, x0 + 2, base_y - 28, w - 10, 2, _c("#CC9560"))
    rrect(img, x0 - 2, base_y - 16, w + 4, 7, 2, INK)
    rrect(img, x0, base_y - 14, w, 4, 2, _c("#B37A4B"))
    rect(img, x0 + 2, base_y - 14, w - 8, 1, _c("#E6B77B"))
    # 靠背
    rect(img, x0 - 2, base_y - 36, w + 4, 6, INK)
    rrect(img, x0, base_y - 35, w, 4, 1, _c("#8E5C3B"))


def _potted_plant(img, cx, base_y, kind=0, scale=1.0):
    """暖色陶盆 + 绿植（kind 0 圆叶灌木 / 1 长叶 / 2 小盆栽）；base_y 为盆底。"""
    s = scale
    pot_w = int(24 * s)
    pot_h = int(18 * s)
    lay = new_img_alpha(img)
    # 盆
    rrect(lay, cx - pot_w // 2 - 2, base_y - pot_h - 2, pot_w + 4, pot_h + 2, 3, INK)
    rrect(lay, cx - pot_w // 2, base_y - pot_h, pot_w, pot_h - 1, 2, _c("#B96245"))
    rect(lay, cx - pot_w // 2 + 2, base_y - pot_h + 1, max(2, pot_w // 4), pot_h - 5, _c("#DF8A63"))
    rrect(lay, cx - pot_w // 2 - 3, base_y - pot_h - 4, pot_w + 6, 6, 2, INK)
    rrect(lay, cx - pot_w // 2 - 1, base_y - pot_h - 2, pot_w + 2, 3, 1, _c("#D07A55"))
    rect(lay, cx - pot_w // 2 + 1, base_y - pot_h - 2, max(3, pot_w // 3), 1, _c("#F0A57C"))
    # 植物
    if kind == 0:
        for (dx, dy, r) in ((-8, -pot_h - 10, 8), (8, -pot_h - 10, 8), (0, -pot_h - 18, 10), (-3, -pot_h - 8, 8)):
            ellipse(lay, cx + int(dx * s), base_y + int(dy * s), int(r * s), int(r * s), INK)
        for (dx, dy, r, col) in ((-8, -pot_h - 10, 6, _c("#50744C")), (8, -pot_h - 10, 6, _c("#4A6C49")),
                                 (0, -pot_h - 18, 8, _c("#6D925D")), (-4, -pot_h - 8, 6, _c("#6D925D"))):
            ellipse(lay, cx + int(dx * s), base_y + int(dy * s), int(r * s), int(r * s), col)
        for (dx, dy) in ((-8, -pot_h - 22), (-2, -pot_h - 24), (4, -pot_h - 14), (-10, -pot_h - 10), (8, -pot_h - 16)):
            ellipse(lay, cx + int(dx * s), base_y + int(dy * s), max(2, int(3 * s)), max(2, int(3 * s)), _c("#A6C57F"))
            px(lay, cx + int(dx * s) - 1, base_y + int(dy * s) - 1, _c("#D5E6A8"))
        for (dx, dy, col) in ((-4, -pot_h - 28, _c("#FFE08A")), (9, -pot_h - 18, _c("#F6B09A")), (-11, -pot_h - 12, _c("#FFE08A"))):
            ellipse(lay, cx + int(dx * s), base_y + int(dy * s), max(2, int(3 * s)), max(2, int(3 * s)), col)
            px(lay, cx + int(dx * s), base_y + int(dy * s), _c("#B85A43"))
    elif kind == 1:
        # 长叶（虎尾兰/吊兰）
        for (dx1, dy1, dx2, dy2) in ((-12, -pot_h - 22, -4, -pot_h - 2), (12, -pot_h - 26, 4, -pot_h - 2),
                                     (-4, -pot_h - 30, 0, -pot_h - 2), (5, -pot_h - 24, 2, -pot_h - 2),
                                     (-18, -pot_h - 14, -8, -pot_h - 1)):
            for t in range(0, 11):
                fx = dx1 + (dx2 - dx1) * t / 10.0
                fy = dy1 + (dy2 - dy1) * t / 10.0
                px(lay, cx + int(fx * s), base_y + int(fy * s), INK)
                px(lay, cx + int(fx * s) + 1, base_y + int(fy * s), INK)
        for (dx1, dy1, dx2, dy2, col) in ((-12, -pot_h - 22, -4, -pot_h - 2, _c("#6D925D")), (12, -pot_h - 26, 4, -pot_h - 2, _c("#50744C")),
                                           (-4, -pot_h - 30, 0, -pot_h - 2, _c("#8DB070")), (5, -pot_h - 24, 2, -pot_h - 2, _c("#7FA665")),
                                           (-18, -pot_h - 14, -8, -pot_h - 1, _c("#5B7D52"))):
            for t in range(0, 10):
                fx = dx1 + (dx2 - dx1) * t / 10.0
                fy = dy1 + (dy2 - dy1) * t / 10.0
                px(lay, cx + int(fx * s) - 1, base_y + int(fy * s), col)
                if t % 3 == 0:
                    px(lay, cx + int(fx * s) - 1, base_y + int(fy * s) - 1, _c("#C9DD9A"))
            px(lay, cx + int(dx1 * s) - 1, base_y + int(dy1 * s), _c("#C9DD9A"))
    else:
        for (dx, dy, r, col) in ((-5, -pot_h - 8, 6, _c("#6D925D")), (6, -pot_h - 10, 7, _c("#7FA665")), (0, -pot_h - 16, 7, _c("#8DB070"))):
            ellipse(lay, cx + int(dx * s), base_y + int(dy * s), int(r * s), int(r * s), col)
        for (dx, dy) in ((-7, -pot_h - 15), (1, -pot_h - 20), (7, -pot_h - 13), (-2, -pot_h - 10)):
            ellipse(lay, cx + int(dx * s), base_y + int(dy * s), max(2, int(2 * s)), max(2, int(2 * s)), _c("#C9DD9A"))
    img.alpha_composite(lay)


def _crate_goods(img, x0, base_y, kind=0):
    """木条箱装蔬果（kind 0 橙子/番茄，1 青菜，2 苹果）。"""
    w, h = 46, 28
    y0 = base_y - h
    # 蔬果先露出顶部
    if kind == 0:
        for i, gx in enumerate(range(x0 + 6, x0 + w - 4, 9)):
            for j, gy in enumerate((y0 - 6, y0 - 1)):
                ellipse(img, gx + (j % 2) * 2, gy + 2, 5, 4, INK)
                ellipse(img, gx + (j % 2) * 2, gy + 1, 4, 3, _c("#EE8E4A"))
                px(img, gx - 1 + (j % 2) * 2, gy, _c("#FFC47E"))
                px(img, gx + 2 + (j % 2) * 2, gy + 3, _c("#C96C37"))
    elif kind == 1:
        for i, gx in enumerate(range(x0 + 6, x0 + w - 4, 8)):
            for j in range(2):
                ellipse(img, gx + j * 2, y0 - 4 + j * 3, 6, 5, INK)
                ellipse(img, gx + j * 2, y0 - 4 + j * 3, 5, 4, _c("#7FA665") if i % 2 == 0 else _c("#6D925D"))
                px(img, gx - 1 + j * 2, y0 - 6 + j * 3, _c("#C9DD9A"))
                px(img, gx + 2, y0 - 2 + j * 3, _c("#456A48"))
    else:
        for i, gx in enumerate(range(x0 + 6, x0 + w - 4, 9)):
            for j, gy in enumerate((y0 - 5, y0)):
                ellipse(img, gx + (j % 2) * 2, gy + 1, 5, 4, INK)
                ellipse(img, gx + (j % 2) * 2, gy, 4, 3, _c("#D85C49") if i % 2 == 0 else _c("#E6A04E"))
                px(img, gx - 1 + (j % 2) * 2, gy - 1, _c("#FFB197") if i % 2 == 0 else _c("#FFE3A6"))
    # 木箱
    rrect(img, x0, y0, w, h, 2, INK)
    rrect(img, x0 + 2, y0 + 2, w - 4, h - 4, 1, _c("#8B5A38"))
    for sy in (y0 + 4, y0 + 12, y0 + 20):
        rect(img, x0 + 3, sy, w - 6, 6, _c("#B78350"))
        rect(img, x0 + 3, sy, w - 6, 1, _c("#E0AF78"))
        rect(img, x0 + 3, sy + 5, w - 6, 1, _c("#7C4E31"))
    for sx in (x0 + 5, x0 + w - 9):
        rect(img, sx, y0 + 3, 4, h - 6, _c("#9C673D"))
        rect(img, sx, y0 + 3, 1, h - 6, _c("#D4A16B"))
    # 小牌价签（空白奶油签 + 红点，不含字）
    rect(img, x0 + w - 14, y0 + 11, 8, 6, CREAM)
    px(img, x0 + w - 12, y0 + 13, BRICK)
    px(img, x0 + w - 11, y0 + 13, BRICK_MID)


def _title_trees(img, rng):
    # 左上角暗色树冠（前景框景，低对比留给文字）
    lay = new_img_alpha(img)
    clusters = [(40, 50, 70), (130, 30, 62), (230, 66, 58), (320, 40, 48), (20, 130, 52), (95, 120, 44), (300, 110, 36)]
    for (cx, cy, r) in clusters:
        ellipse(lay, cx, cy, r, int(r * 0.72), INK)
    for (cx, cy, r, col) in [(40, 50, 64, _c("#172B2C")), (130, 30, 56, _c("#1B3030")), (230, 66, 52, _c("#172B2C")),
                             (320, 40, 42, _c("#1B3030")), (20, 130, 46, _c("#142627")), (95, 120, 38, _c("#1A2E2D")),
                             (300, 110, 30, _c("#1A2E2D"))]:
        ellipse(lay, cx, cy, r, int(r * 0.72), col)
    # 受夕阳/灯光边缘的叶片高光
    for _ in range(95):
        cx = rng.choice([40, 130, 230, 320, 20, 95, 300]) + rng.randint(-46, 46)
        cy = rng.choice([50, 30, 66, 40, 130, 120, 110]) + rng.randint(-26, 30)
        col = rng.choice([_c("#284440"), _c("#345244"), _c("#3F5A44"), _c("#2A3F45")])
        for k in range(rng.randint(2, 5)):
            px(lay, cx + k, cy + (k % 2), col)
        if rng.random() < 0.16:
            px(lay, cx + 2, cy - 1, _c("#9C9A5C"))
    img.alpha_composite(lay)
    # 树干/枝（在左侧暗屋前）
    for (pts, wd, col) in [
        ([(8, 150), (14, 230), (2, 320)], 9, _c("#1A2628")),
        ([(70, 96), (90, 140), (120, 150)], 5, _c("#1A2628")),
    ]:
        for i in range(len(pts) - 1):
            pixel_line(img, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], col, thick=wd // 3 + 1)
            pixel_line(img, pts[i][0] + 2, pts[i][1], pts[i + 1][0] + 2, pts[i + 1][1], col, thick=wd // 3 + 1)

    # 右侧大树：店旁的老槐树（暗绿 + 暖边）
    tx, ty = 1190, 300
    # 树干
    poly(img, [(1176, 566), (1182, 420), (1188, 360), (1196, 330), (1212, 330), (1220, 370), (1223, 430), (1232, 566)], INK)
    poly(img, [(1181, 560), (1186, 420), (1192, 362), (1197, 340), (1206, 340), (1212, 372), (1216, 432), (1224, 560)], _c("#4A352B"))
    poly(img, [(1185, 550), (1188, 430), (1193, 370), (1197, 348)], _c("#76513B"))
    for (bx0, by0, bx1, by1) in ((1202, 360, 1160, 300), (1208, 350, 1246, 286), (1200, 396, 1140, 360), (1212, 400, 1262, 356)):
        pixel_line(img, bx0, by0, bx1, by1, _c("#3E2E27"), thick=2)
    # 树冠（多层绿 + 暮色暖边）
    canopy = [(1196, 206, 48), (1148, 250, 46), (1246, 244, 44), (1170, 160, 46), (1226, 156, 48), (1268, 200, 36), (1120, 196, 34), (1200, 286, 42), (1152, 300, 30), (1252, 300, 32)]
    lay = new_img_alpha(img)
    for (cx, cy, r) in canopy:
        ellipse(lay, cx, cy, r + 4, int((r + 4) * 0.82), INK)
    for (cx, cy, r) in canopy:
        ellipse(lay, cx, cy, r, int(r * 0.82), _c("#254438"))
    for (cx, cy, r, col) in [(1170, 160, 38, _c("#2F5541")), (1226, 156, 38, _c("#2B4F3D")), (1196, 206, 40, _c("#315A44")),
                             (1148, 250, 36, _c("#2A4C3D")), (1246, 244, 34, _c("#26483A")), (1268, 200, 28, _c("#2A4C3D")),
                             (1200, 286, 30, _c("#223F36")), (1120, 196, 26, _c("#254438"))]:
        ellipse(lay, cx, cy, r, int(r * 0.82), col)
    # 叶片亮面与暖光边
    for _ in range(420):
        ang = rng.random() * math.tau
        rr = rng.random() ** 0.5
        px_ = int(1196 + math.cos(ang) * 152 * rr)
        py_ = int(222 + math.sin(ang) * 100 * rr)
        col = rng.choice([_c("#3F6A4E"), _c("#4E7752"), _c("#6D925D"), _c("#2A4A3A"), _c("#7FA665")])
        if px_ > 1090:
            px(lay, px_, py_, col)
            if rng.random() < 0.4:
                px(lay, px_ + 1, py_, col)
    # 受灯光映照的下缘/左缘叶簇
    for _ in range(150):
        ang = rng.random() * math.pi
        rr = 0.55 + rng.random() * 0.45
        px_ = int(1196 - math.cos(ang) * 155 * rr)
        py_ = int(268 + math.sin(ang) * 62 * rr + rng.randint(-24, 24))
        if 1100 < px_ < 1280 and 190 < py_ < 360:
            col = rng.choice([_c("#7A945C"), _c("#A3A868"), _c("#C0A86A"), _c("#8E9F62")])
            px(lay, px_, py_, col)
            px(lay, px_ + 1, py_, col)
    img.alpha_composite(lay)
    # 树根/树池
    rrect(img, 1168, 556, 68, 14, 5, INK)
    rrect(img, 1172, 558, 60, 8, 3, _c("#6E5648"))
    rect(img, 1176, 559, 48, 2, _c("#9C7E65"))
    # 树下小花
    for (fx, fy, col) in ((1156, 584, _c("#F3C26B")), (1252, 592, _c("#F6A88A")), (1270, 576, _c("#FFE08A"))):
        ellipse(img, fx, fy - 2, 3, 3, col)
        px(img, fx, fy - 2, _c("#FFF6DA"))
        vline(img, fx, fy + 1, fy + 5, _c("#5E8558"))
        px(img, fx - 2, fy + 3, _c("#6D925D"))
        px(img, fx + 2, fy + 4, _c("#50744C"))


def _title_stall(img, rng):
    """右下角路边小摊：小推车 + 暖黄小棚 + 一篮橘子/地瓜 + 小灯 + 摊主剪影。"""
    x0, base_y = 566, 650
    # 地面投影
    lay = new_img_alpha(img)
    ellipse(lay, x0 + 110, base_y + 4, 118, 14, (16, 18, 28, 110))
    img.alpha_composite(lay)
    # 摊棚后立柱
    for px_ in (x0 + 12, x0 + 200, x0 + 140):
        rect(img, px_, base_y - 150, 7, 150, INK)
        rect(img, px_ + 1, base_y - 148, 4, 146, _c("#6E4A32"))
        rect(img, px_ + 1, base_y - 148, 1, 140, _c("#9B6E49"))
    # 棚布（奶油/砖红条，斜面）
    for i in range(0, 224, 26):
        col = _c("#E9C98F") if (i // 26) % 2 == 0 else _c("#B9573F")
        col_d = _c("#C6A26A") if (i // 26) % 2 == 0 else _c("#8E3D31")
        poly(img, [(x0 - 12 + i, base_y - 190), (x0 + 14 + i, base_y - 190), (x0 + 40 + i, base_y - 148), (x0 + 0 + i, base_y - 148)], INK)
        poly(img, [(x0 - 7 + i, base_y - 186), (x0 + 11 + i, base_y - 186), (x0 + 35 + i, base_y - 152), (x0 + 4 + i, base_y - 152)], col)
        poly(img, [(x0 - 7 + i, base_y - 186), (x0 + 11 + i, base_y - 186), (x0 + 13 + i, base_y - 178), (x0 - 4 + i, base_y - 178)], _c("#FFF2CC") if col != _c("#B9573F") else _c("#E88B67"))
        # 垂边
        rrect(img, x0 - 3 + i, base_y - 153, 22, 13, 4, col)
        rect(img, x0 + 2 + i, base_y - 151, 11, 2, col_d)
        rect(img, x0 + 2 + i, base_y - 141, 16, 2, INK)
    # 棚顶小旗
    pixel_line(img, x0 + 112, base_y - 190, x0 + 112, base_y - 220, INK, thick=2)
    poly(img, [(x0 + 114, base_y - 218), (x0 + 136, base_y - 211), (x0 + 114, base_y - 204)], _c("#E8B654"))
    px(img, x0 + 117, base_y - 213, _c("#FFF3C8"))
    # 暖光灯泡（棚下）
    for bx in (x0 + 56, x0 + 156):
        vline(img, bx, base_y - 148, base_y - 128, INK)
        lay = new_img_alpha(img)
        ellipse(lay, bx, base_y - 122, 22, 22, (255, 205, 120, 34))
        ellipse(lay, bx, base_y - 122, 13, 13, (255, 215, 135, 46))
        img.alpha_composite(lay)
        ellipse(img, bx, base_y - 122, 8, 8, INK)
        ellipse(img, bx, base_y - 122, 6, 6, _c("#FFE08A"))
        ellipse(img, bx - 1, base_y - 123, 3, 3, _c("#FFFBE0"))
    # 摊主剪影（站在棚后，暖光勾边）
    sx0 = x0 + 96
    rrect(img, sx0, base_y - 68, 36, 56, 12, INK)
    rrect(img, sx0 + 3, base_y - 65, 30, 52, 10, _c("#4E3A38"))
    rrect(img, sx0 + 5, base_y - 63, 8, 30, 4, _c("#7B5842"))
    ellipse(img, sx0 + 18, base_y - 78, 15, 16, INK)
    ellipse(img, sx0 + 18, base_y - 78, 12, 13, _c("#D8A374"))
    ellipse(img, sx0 + 15, base_y - 81, 5, 6, _c("#F2C69A"))
    # 摊主围裙/毛巾
    rect(img, sx0 + 8, base_y - 52, 20, 30, _c("#A85B43"))
    rect(img, sx0 + 8, base_y - 52, 5, 26, _c("#D67D61"))
    # 头巾
    rrect(img, sx0 + 4, base_y - 96, 28, 12, 5, INK)
    rrect(img, sx0 + 6, base_y - 94, 24, 8, 4, _c("#C88E4E"))
    rect(img, sx0 + 9, base_y - 94, 12, 2, _c("#F0C27B"))
    # 笑脸暖光边
    px(img, sx0 + 15, base_y - 77, INK)
    px(img, sx0 + 23, base_y - 77, INK)
    px(img, sx0 + 19, base_y - 72, _c("#9B5A45"))
    # 摊车台面
    rrect(img, x0 + 12, base_y - 64, 202, 38, 4, INK)
    rrect(img, x0 + 16, base_y - 61, 194, 14, 3, _c("#B98255"))
    rect(img, x0 + 18, base_y - 60, 186, 3, _c("#EDC38D"))
    rrect(img, x0 + 18, base_y - 48, 190, 19, 2, _c("#8E5C3B"))
    for bx in range(x0 + 26, x0 + 200, 26):
        rect(img, bx, base_y - 47, 3, 16, _c("#6A422C"))
        rect(img, bx + 1, base_y - 47, 1, 15, _c("#A67149"))
    # 布帘（砖红 + 奶油格，遮住车体上半）
    for i in range(0, 190, 20):
        col = _c("#B95843") if (i // 20) % 2 == 0 else _c("#EAD2A2")
        rrect(img, x0 + 20 + i, base_y - 42, 18, 16, 3, col)
        rect(img, x0 + 23 + i, base_y - 38, 10, 2, _c("#9C4534") if col == _c("#B95843") else _c("#C8B083"))
    # 车体下部
    rect(img, x0 + 24, base_y - 28, 180, 16, INK)
    rect(img, x0 + 28, base_y - 26, 172, 12, _c("#6B4A33"))
    rect(img, x0 + 28, base_y - 26, 172, 2, _c("#9C6F49"))
    # 车轮
    for wx in (x0 + 62, x0 + 166):
        ellipse(img, wx, base_y + 2, 17, 17, INK)
        ellipse(img, wx, base_y + 2, 13, 13, _c("#3A2A24"))
        ellipse(img, wx, base_y + 2, 9, 9, _c("#8A5D3C"))
        ellipse(img, wx, base_y + 2, 4, 4, _c("#D6A45E"))
        for a in range(0, 360, 45):
            px(img, int(wx + math.cos(math.radians(a)) * 11), int(base_y + 2 + math.sin(math.radians(a)) * 11), _c("#C8A06C"))
    # 台面上的货：竹篮橘子、烤红薯/玉米、纸袋、小南瓜
    _basket_oranges(img, x0 + 54, base_y - 62, 1.0)
    _basket_oranges(img, x0 + 116, base_y - 62, 0.85)
    # 烤红薯/玉米堆（右侧小铁盘）
    rrect(img, x0 + 146, base_y - 68, 60, 8, 2, INK)
    rrect(img, x0 + 148, base_y - 67, 56, 5, 2, _c("#707875"))
    rrect(img, x0 + 150, base_y - 66, 52, 3, 1, _c("#9BA6A2"))
    for i, gx in enumerate(range(x0 + 154, x0 + 198, 10)):
        ellipse(img, gx, base_y - 74 - (i % 2) * 2, 7, 5, INK)
        ellipse(img, gx, base_y - 74 - (i % 2) * 2, 5, 4, _c("#A85A3A") if i % 2 == 0 else _c("#D58C45"))
        px(img, gx - 2, base_y - 76 - (i % 2) * 2, _c("#F0B36B"))
        px(img, gx + 2, base_y - 72 - (i % 2) * 2, _c("#7F3F2C"))
        # 热气
        if i % 2 == 0:
            for k in range(3):
                px(img, gx + 1 + (k % 2), base_y - 82 - k * 3, (255, 236, 200, 110))
    # 价签小木牌（空白 + 红点）
    for (px_, py_) in ((x0 + 76, base_y - 72), (x0 + 130, base_y - 70)):
        rect(img, px_, py_, 9, 7, INK)
        rect(img, px_ + 1, py_ + 1, 7, 5, CREAM)
        px(img, px_ + 4, py_ + 3, BRICK)
    # 小木凳
    rrect(img, x0 + 228, base_y - 24, 22, 6, 2, INK)
    rrect(img, x0 + 230, base_y - 22, 18, 4, 1, _c("#B78350"))
    rect(img, x0 + 232, base_y - 18, 3, 18, INK)
    rect(img, x0 + 244, base_y - 18, 3, 18, INK)
    rect(img, x0 + 233, base_y - 17, 1, 16, _c("#8E5C3B"))
    rect(img, x0 + 245, base_y - 17, 1, 16, _c("#8E5C3B"))
    # 摊边地面小南瓜/菜筐
    ellipse(img, x0 + 18, base_y - 2, 12, 9, INK)
    ellipse(img, x0 + 18, base_y - 2, 9, 7, _c("#D8873F"))
    ellipse(img, x0 + 16, base_y - 4, 4, 4, _c("#F8B974"))
    rect(img, x0 + 17, base_y - 11, 4, 4, _c("#5E8558"))
    px(img, x0 + 14, base_y + 1, _c("#B86A34"))
    px(img, x0 + 22, base_y + 1, _c("#B86A34"))


def _basket_oranges(img, cx, base_y, scale=1.0):
    s = scale
    rw, rh = int(28 * s), int(12 * s)
    # 橘子堆（3 层）
    for (dx, dy, r, col) in [(-14, -8, 7, _c("#E68E3C")), (-4, -12, 8, _c("#F2A24C")), (7, -12, 8, _c("#E98F3F")),
                             (15, -8, 6, _c("#D97F36")), (-9, -3, 7, _c("#F0A04A")), (2, -4, 8, _c("#EE983F")),
                             (11, -3, 6, _c("#E68A39"))]:
        ellipse(img, cx + int(dx * s), base_y + int(dy * s), int((r + 1) * s), int((r + 1) * s), INK)
    for (dx, dy, r, col) in [(-14, -8, 6, _c("#E68E3C")), (-4, -12, 7, _c("#F2A24C")), (7, -12, 7, _c("#E98F3F")),
                             (15, -8, 5, _c("#D97F36")), (-9, -3, 6, _c("#F0A04A")), (2, -4, 7, _c("#EE983F")),
                             (11, -3, 5, _c("#E68A39"))]:
        ellipse(img, cx + int(dx * s), base_y + int(dy * s), int(r * s), int(r * s), col)
        px(img, cx + int(dx * s) - int(2 * s), base_y + int(dy * s) - int(2 * s), _c("#FFD38A"))
        px(img, cx + int(dx * s) + int(2 * s), base_y + int(dy * s) + int(2 * s), _c("#B9652C"))
    # 竹篮
    rrect(img, cx - rw - 2, base_y - int(6 * s), rw * 2 + 4, rh + 10, 4, INK)
    rrect(img, cx - rw, base_y - int(4 * s), rw * 2, rh + 4, 3, _c("#B8834E"))
    rect(img, cx - rw + 3, base_y - int(3 * s), rw * 2 - 8, 3, _c("#E7B678"))
    for k in range(int(5 * s)):
        hline(img, cx - rw + 4 + k, cx + rw - 4 - k, base_y + 2 + k * 2, _c("#8B5C35"))
        hline(img, cx - rw + 5 + k, cx + rw - 5 - k, base_y + 3 + k * 2, _c("#D4A26A"))
    rrect(img, cx - rw - 2, base_y - int(2 * s), rw * 2 + 4, 6, 2, INK)
    rrect(img, cx - rw, base_y, rw * 2, 3, 1, _c("#9C6B3D"))


def _title_light_pools(img):
    """店门/橱窗/灯笼/路灯在地面上的暖光池（有序抖动 + 半透明，无模糊）。"""
    # 店门与橱窗前的暖光（椭圆光池）
    for (cx, cy, rx, ry, col, a1, a2, dens) in [
        (950, 596, 170, 42, (255, 196, 108), 54, 34, 0.55),
        (740, 590, 150, 34, (255, 198, 116), 46, 28, 0.5),
        (770, 612, 90, 24, (255, 220, 150), 52, 30, 0.5),
        (612, 654, 176, 30, (255, 190, 106), 62, 38, 0.5),
        (600, 676, 110, 16, (255, 214, 140), 60, 34, 0.55),
        (1034, 612, 52, 30, (255, 170, 100), 46, 0, 0.5),
    ]:
        for i, (k, a) in enumerate(((1.0, a1), (0.62, a2))):
            if a <= 0:
                continue
            ex, ey = int(rx * k), int(ry * k)
            tmp = Image.new("RGBA", (ex * 2 + 1, ey * 2 + 1), (0, 0, 0, 0))
            ImageDraw.Draw(tmp).ellipse([0, 0, ex * 2, ey * 2], fill=(col[0], col[1], col[2], a))
            img.alpha_composite(tmp, dest=(int(cx - ex), int(cy - ey)))
        # 抖动边缘，让光斑有像素颗粒感
        dither_region(img, cx - rx, cy - ry, rx * 2, ry * 2, col, alpha_val=40, density=0.35, mode="bayer")
    # 橱窗/门在地面上的小亮斑（竖向光带）
    for (x, w, y0, y1, a) in ((742, 60, 594, 648, 36), (792, 40, 596, 640, 30), (952, 74, 600, 664, 44), (982, 34, 602, 660, 34)):
        lay = Image.new("RGBA", (w, y1 - y0), (255, 208, 130, a))
        img.alpha_composite(lay, dest=(x, y0))
        dither_region(img, x - 6, y0 + 8, w + 12, y1 - y0 - 8, (255, 216, 148), alpha_val=26, density=0.4, mode="bayer")
    # 街灯暖光（左侧，x≈180）
    for (rx, ry, a) in ((90, 90, 28), (58, 58, 38), (30, 30, 48)):
        tmp = Image.new("RGBA", (rx * 2 + 1, ry * 2 + 1), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).ellipse([0, 0, rx * 2, ry * 2], fill=(255, 206, 130, a))
        img.alpha_composite(tmp, dest=(182 - rx, 300 - ry))
    for (rx, ry, a) in ((110, 34, 44), (66, 20, 36)):
        tmp = Image.new("RGBA", (rx * 2 + 1, ry * 2 + 1), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).ellipse([0, 0, rx * 2, ry * 2], fill=(255, 200, 120, a))
        img.alpha_composite(tmp, dest=(176 - rx, 584 - ry))
    dither_region(img, 70, 548, 220, 80, (255, 206, 130), alpha_val=34, density=0.42, mode="bayer")
    # 月亮/落日余晖在街面上的反光（中间偏左，拉出长条）
    for i in range(20):
        w = 130 - i * 4
        x = 500 - w // 2 + (i % 3) * 4
        dither_region(img, x, 530 + i * 6, w, 6, (255, 204, 142), alpha_val=22, density=0.34, mode="bayer")


def _title_foreground(img, rng):
    # 左下角暗色草丛/花坛剪影
    lay = new_img_alpha(img)
    poly(lay, [(0, 720), (0, 632), (36, 610), (80, 624), (120, 606), (168, 630), (214, 624), (262, 648), (300, 690), (300, 720)], INK)
    poly(lay, [(0, 720), (0, 644), (40, 624), (86, 638), (130, 620), (176, 644), (220, 640), (262, 662), (290, 700), (290, 720)], _c("#1B2D2B"))
    for _ in range(70):
        gx = rng.randint(2, 286)
        gy = rng.randint(628, 712)
        col = rng.choice([_c("#28423A"), _c("#345244"), _c("#1F3733"), _c("#3E5A45")])
        for k in range(rng.randint(2, 5)):
            px(lay, gx + k, gy - (k % 2), col)
    # 几朵小花
    for (fx, fy, col) in ((54, 656, _c("#E9B55B")), (96, 672, _c("#E88A72")), (142, 660, _c("#F5D58A")), (216, 680, _c("#E9B55B"))):
        ellipse(lay, fx, fy, 3, 3, col)
        px(lay, fx, fy, _c("#FFF6DA"))
        px(lay, fx - 2, fy + 2, _c("#3F5A44"))
        px(lay, fx + 2, fy + 3, _c("#3F5A44"))
    img.alpha_composite(lay)
    # 右下角暗色草叶
    lay = new_img_alpha(img)
    poly(lay, [(1280, 720), (1280, 664), (1252, 648), (1224, 670), (1196, 660), (1168, 688), (1130, 696), (1108, 720)], INK)
    poly(lay, [(1280, 720), (1280, 674), (1254, 660), (1228, 680), (1200, 670), (1174, 696), (1144, 704), (1128, 720)], _c("#1B2D2B"))
    for _ in range(40):
        gx = rng.randint(1118, 1278)
        gy = rng.randint(668, 714)
        col = rng.choice([_c("#28423A"), _c("#345244"), _c("#1F3733")])
        for k in range(rng.randint(2, 4)):
            px(lay, gx + k, gy - (k % 2), col)
    img.alpha_composite(lay)
    # 左侧路灯（暖光 + 灯杆剪影），位于暗部但仍可辨识
    px0, py0 = 176, 286
    lay = new_img_alpha(lay=None) if False else None
    # 光晕（叠加在图上）
    for (rx, ry, a) in ((76, 76, 22), (48, 48, 30), (26, 26, 44)):
        tmp = Image.new("RGBA", (rx * 2 + 1, ry * 2 + 1), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).ellipse([0, 0, rx * 2, ry * 2], fill=(255, 208, 132, a))
        img.alpha_composite(tmp, dest=(px0 - rx, py0 - ry))
    # 灯杆
    rect(img, px0 - 3, py0 + 20, 6, 300, _c("#151F2A"))
    rect(img, px0 - 2, py0 + 24, 2, 286, _c("#2A3742"))
    rect(img, px0 - 12, py0 + 250, 24, 8, _c("#141D27"))
    # 灯臂与灯罩
    rect(img, px0 - 2, py0 + 12, 4, 22, _c("#18222E"))
    poly(img, [(px0 - 18, py0 + 8), (px0 + 18, py0 + 8), (px0 + 12, py0 - 6), (px0 - 12, py0 - 6)], _c("#18222E"))
    rect(img, px0 - 14, py0 + 4, 28, 5, _c("#1B2733"))
    rrect(img, px0 - 10, py0 - 2, 20, 10, 4, _c("#FFE6A8"))
    rect(img, px0 - 7, py0, 14, 4, _c("#FFF7D8"))
    rect(img, px0 - 4, py0 + 1, 8, 2, _c("#FFFFFF"))
    # 灯杆上小告示牌（图形：小房子）
    rrect(img, px0 - 16, py0 + 66, 32, 26, 3, _c("#1A2531"))
    rrect(img, px0 - 14, py0 + 68, 28, 22, 2, _c("#31404A"))
    poly(img, [(px0 - 8, py0 + 79), (px0, py0 + 72), (px0 + 8, py0 + 79)], _c("#EDC078"))
    rect(img, px0 - 6, py0 + 79, 12, 8, _c("#EDC078"))
    rect(img, px0 - 2, py0 + 82, 4, 5, _c("#31404A"))
    # 路灯下的小花盆剪影
    rrect(img, px0 - 24, 596, 30, 28, 5, _c("#121C26"))
    ellipse(img, px0 - 10, 590, 16, 13, _c("#16262B"))
    px(img, px0 - 16, 584, _c("#5E684A"))
    px(img, px0 - 6, 582, _c("#5E684A"))


# ---------------------------------------------------------------------------
# 汇总
# ---------------------------------------------------------------------------

def build_ui():
    return {
        "panel_bg": build_panel_bg(),
        "button_normal": build_button("button_normal"),
        "button_primary": build_button("button_primary"),
        "button_warn": build_button("button_warn"),
        "button_disabled": build_button("button_disabled"),
        "hud_bg": build_hud_bg(),
        "title_bg": build_title_bg(),
    }


if __name__ == "__main__":
    import os
    out = os.path.join(os.path.dirname(__file__), "preview")
    os.makedirs(out, exist_ok=True)
    ui = build_ui()
    for name, im in ui.items():
        save_png(im, os.path.join(out, f"_ui_{name}.png"))
    print("rendered UI previews")
