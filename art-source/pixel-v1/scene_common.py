"""场景绘制共用：地面铺装、砖墙、瓦顶、窗、遮阳棚、灯笼、盆栽、木箱等硬边像素部件。"""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw

from palette import *  # noqa: F401,F403
from pixelkit import *  # noqa: F401,F403


def _m(c):
    """确保 RGBA 不透明。"""
    return (c[0], c[1], c[2], 255) if len(c) == 3 else c


def _c(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def wbox(wx, wy, w, h, world_h):
    """世界坐标（y 向上）→ 图像矩形 (x, y_img, w, h)。"""
    return (wx, world_h - (wy + h), w, h)


def overlay_glow(img, cx, cy, rx, ry, color, alpha, density=1.0):
    """半透明椭圆/抖动光晕（硬边）。"""
    if density >= 0.99:
        xor, yor = int(rx), int(ry)
        if xor <= 0 or yor <= 0:
            return
        tmp = Image.new("RGBA", (xor * 2 + 1, yor * 2 + 1), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).ellipse([0, 0, xor * 2, yor * 2], fill=(color[0], color[1], color[2], int(alpha)))
        img.alpha_composite(tmp, dest=(int(cx - xor), int(cy - yor)))
    else:
        dither_region(img, int(cx - rx), int(cy - ry), int(rx * 2), int(ry * 2), color, alpha_val=alpha, density=density, mode="bayer")


def shadow_ellipse(img, cx, cy, rx, ry, alpha=70):
    tmp = Image.new("RGBA", (int(rx * 2 + 1), int(ry * 2 + 1)), (0, 0, 0, 0))
    ImageDraw.Draw(tmp).ellipse([0, 0, int(rx * 2), int(ry * 2)], fill=(24, 34, 34, alpha))
    img.alpha_composite(tmp, dest=(int(cx - rx), int(cy - ry)))


# ---------------------------------------------------------------------------
# 地面
# ---------------------------------------------------------------------------

def wood_floor(img, x, y, w, h, seed=1, base=_m(_c("#D7A66E")), light=_m(_c("#F0C48B")), mid=_m(_c("#BF8653")),
               dark=_m(_c("#9A6A43")), deep=_m(_c("#6F4A31")), plank_h=18):
    """蜂蜜色实木地板：横向木板 + 错缝 + 木纹 + 高光/阴影。"""
    rect(img, x, y, w, h, base)
    rng = random.Random(seed)
    yy = y
    while yy < y + h:
        ph = min(plank_h, y + h - yy)
        xx = x - rng.randint(8, 70)
        while xx < x + w:
            pw = rng.randint(56, 110)
            x0, x1 = max(x, xx), min(x + w, xx + pw)
            if x1 - x0 > 2:
                tone = rng.choice([base, mix(base, light, 0.34), mix(base, light, 0.16), mix(base, mid, 0.24), mix(base, mid, 0.10)])
                rect(img, x0, yy, x1 - x0, ph, tone)
                # 上沿受光 / 下沿背光
                rect(img, x0, yy, x1 - x0, 1, mix(tone, light, 0.55))
                rect(img, x0, yy + 1, x1 - x0, 1, mix(tone, light, 0.22))
                rect(img, x0, yy + ph - 2, x1 - x0, 2, mix(tone, dark, 0.42))
                # 板端接缝
                vline(img, x0, yy, yy + ph - 1, mix(tone, deep, 0.62))
                vline(img, x0 + 1, yy + 1, yy + ph - 1, mix(tone, mid, 0.30))
                # 木纹
                for _ in range(rng.randint(1, 3)):
                    gx = rng.randint(x0 + 3, max(x0 + 4, x1 - 10))
                    gy = rng.randint(yy + 4, max(yy + 4, yy + ph - 5))
                    gl = rng.randint(5, 16)
                    hline(img, gx, min(x1 - 2, gx + gl), gy, mix(tone, mid, 0.42))
                    if rng.random() < 0.55:
                        hline(img, gx + 2, min(x1 - 2, gx + gl - 2), gy + 2, mix(tone, deep, 0.26))
                    if rng.random() < 0.4:
                        px(img, gx + gl // 2, gy - 1, mix(tone, light, 0.35))
            xx += pw
        if yy > y:
            hline(img, x, x + w - 1, yy, mix(base, deep, 0.55))
            hline(img, x, x + w - 1, yy + 1, mix(base, light, 0.28))
        yy += ph
    # 端部木钉（小点）
    for ny in range(y + 8, y + h, plank_h):
        for nx in range(x + 14, x + w, 58):
            px(img, nx, ny, deep)
            px(img, nx + 1, ny, mix(deep, light, 0.35))


def stone_slab_floor(img, x, y, w, h, cols, joint, seed=1, sw=56, sh=30, hi_mix=0.45, moss=None, moss_prob=0.0,
                     speckle_dark=None, speckle_light=None, offset_seed=True, joint_t=2):
    """大块石板铺地（青石/条石），带色差、倒角高光、接缝、颗粒与苔藓。"""
    base, light, dark = cols
    rect(img, x, y, w, h, joint)
    rng = random.Random(seed)
    row = 0
    yy = y
    while yy < y + h:
        rh = min(sh, y + h - yy)
        off = (rng.randint(0, sw // 2) if offset_seed else 0)
        xx = x - off
        while xx < x + w:
            rw = sw + rng.randint(-8, 10)
            x0, x1 = max(x, xx), min(x + w, xx + rw)
            if x1 - x0 > 2:
                tone = rng.choice([base, mix(base, light, 0.30), mix(base, dark, 0.16), mix(base, light, 0.12), mix(base, dark, 0.26)])
                rect(img, x0, yy, x1 - x0, rh, tone)
                # 左上受光倒角
                hline(img, x0, x1 - 1, yy, mix(tone, light, hi_mix))
                hline(img, x0, x1 - 1, yy + 1, mix(tone, light, hi_mix * 0.45))
                vline(img, x0, yy, yy + rh - 1, mix(tone, light, hi_mix * 0.55))
                # 右下背光 + 接缝
                hline(img, x0, x1 - 1, yy + rh - 1, mix(tone, dark, 0.52))
                hline(img, x0, x1 - 1, yy + rh - 2, mix(tone, dark, 0.24))
                vline(img, x1 - 1, yy, yy + rh - 1, mix(tone, dark, 0.45))
                # 颗粒
                sd = speckle_dark or [mix(tone, dark, 0.42), mix(tone, dark, 0.28)]
                sl = speckle_light or [mix(tone, light, 0.34)]
                speckle(img, x0 + 3, yy + 3, max(1, x1 - x0 - 6), max(1, rh - 6), sd, max(1, (x1 - x0) * rh // 340), seed=rng.randint(0, 99999), max_len=5)
                speckle(img, x0 + 3, yy + 3, max(1, x1 - x0 - 6), max(1, rh - 6), sl, max(1, (x1 - x0) * rh // 420), seed=rng.randint(0, 99999), max_len=4)
                # 偶尔的裂纹 / 缺角
                if rng.random() < 0.16 and x1 - x0 > 26 and rh > 14:
                    cx0 = rng.randint(x0 + 8, x1 - 14)
                    cy0 = rng.randint(yy + 5, yy + rh - 8)
                    pixel_line(img, cx0, cy0, cx0 + rng.randint(4, 10), cy0 + rng.randint(2, 6), mix(tone, dark, 0.55))
                    px(img, cx0 + 1, cy0 + 2, mix(tone, light, 0.4))
                # 苔藓 / 水渍
                if moss is not None and rng.random() < moss_prob:
                    mx = rng.randint(x0 + 2, max(x0 + 3, x1 - 12))
                    my = yy + rh - 4
                    for k in range(rng.randint(6, 16)):
                        px(img, mx + rng.randint(0, 8), my + rng.randint(-2, 2), rng.choice([moss, mix(moss, dark, 0.35), mix(moss, light, 0.3)]))
            xx += rw
        yy += sh
        row += 1


def brick_paving(img, x, y, w, h, seed=1, base=None, light=None, dark=None, mortar=None, bw=22, bh=11, row_off=11, moss=None):
    """老砖铺地（错缝顺砌），暖红棕/灰褐。"""
    base = base or _c("#BE9072")
    light = light or _c("#D9B08E")
    dark = dark or _c("#8C6550")
    mortar = mortar or _c("#6B5447")
    rect(img, x, y, w, h, mortar)
    rng = random.Random(seed)
    row = 0
    yy = y
    while yy < y + h:
        rh = min(bh, y + h - yy)
        off = (row % 2) * row_off
        xx = x - off
        while xx < x + w:
            rw = bw + rng.randint(-2, 3)
            x0, x1 = max(x, xx + 1), min(x + w, xx + rw - 1)
            if x1 - x0 > 1:
                tone = rng.choice([base, mix(base, light, 0.26), mix(base, dark, 0.16), mix(base, dark, 0.28), mix(base, light, 0.12)])
                rect(img, x0, yy, x1 - x0, rh - 1, tone)
                hline(img, x0, x1 - 1, yy, mix(tone, light, 0.45))
                hline(img, x0, x1 - 1, yy + rh - 2, mix(tone, dark, 0.4))
                if rng.random() < 0.3:
                    px(img, rng.randint(x0, x1 - 1), yy + 2, mix(tone, dark, 0.35))
                if moss is not None and rng.random() < 0.08:
                    for _ in range(rng.randint(2, 5)):
                        px(img, rng.randint(x0, max(x0, x1 - 1)), yy + rng.randint(0, max(0, rh - 2)), rng.choice([moss, mix(moss, dark, 0.4)]))
            xx += rw
        yy += bh
        row += 1


def dirt_ground(img, x, y, w, h, seed=1, base=_c("#C9AB7E"), light=_c("#E2C99C"), dark=_c("#A5855D"), deep=_c("#846848"), pebbles=True, moss=None):
    """夯土/砂土地面：大色块 + 颗粒 + 小石子 + 草苔。"""
    rect(img, x, y, w, h, base)
    rng = random.Random(seed)
    # 大块深浅斑
    for _ in range(max(6, (w * h) // 1800)):
        cx, cy = rng.randint(x, x + w - 1), rng.randint(y, y + h - 1)
        rx, ry = rng.randint(14, 46), rng.randint(7, 18)
        tone = rng.choice([light, dark, mix(base, light, 0.4), mix(base, dark, 0.2)])
        for yy in range(max(y, cy - ry), min(y + h, cy + ry)):
            span = int(rx * math.sqrt(max(0, 1 - ((yy - cy) / max(1, ry)) ** 2)))
            if span > 2:
                # 抖动边缘
                if rng.random() < 0.9:
                    dither_region(img, cx - span, yy, span * 2, 1, tone, alpha_val=90, density=0.38, mode="bayer")
    speckle(img, x, y, w, h, [light, dark, mix(base, light, 0.45)], max(20, w * h // 260), seed=rng.randint(0, 9999), max_len=5)
    if pebbles:
        for _ in range(max(8, w * h // 5200)):
            cx, cy = rng.randint(x + 2, x + w - 5), rng.randint(y + 2, y + h - 4)
            r = rng.randint(2, 4)
            ellipse(img, cx, cy, r, max(1, r - 1), mix(dark, deep, 0.4))
            ellipse(img, cx - 1, cy - 1, r - 1, max(1, r - 2), rng.choice([mix(light, PAVE := light, 0.4), _c("#EAD9B8"), _c("#B6A58B")]))
            px(img, cx - 1, cy - 1, light)
    if moss is not None:
        for _ in range(max(4, w * h // 9000)):
            cx, cy = rng.randint(x + 2, x + w - 10), rng.randint(y + 2, y + h - 6)
            for k in range(rng.randint(5, 16)):
                px(img, cx + rng.randint(0, 10), cy + rng.randint(0, 4), rng.choice([moss, mix(moss, dark, 0.35), mix(moss, light, 0.35)]))


# ---------------------------------------------------------------------------
# 墙面 / 砖墙 / 木板
# ---------------------------------------------------------------------------

def plaster_wall(img, x, y, w, h, base=_c("#F2D9AE"), light=_c("#FBE9C3"), shade=_c("#D9BB8B"), deep=_c("#BD9A6E"), seed=1, stain=True):
    """暖米黄灰泥墙：左上受光、右下偏暗，加细颗粒和旧渍。"""
    rng = random.Random(seed)
    rect(img, x, y, w, h, base)
    for yy in range(y, y + h):
        t = (yy - y) / max(1, h - 1)
        if t > 0.72:
            dither_region(img, x, yy, w, 1, shade, alpha_val=120, density=(t - 0.72) * 1.5)
    # 左侧受光
    dither_region(img, x, y, min(28, w // 3), h, light, alpha_val=110, density=0.5)
    speckle(img, x + 2, y + 2, max(1, w - 4), max(1, h - 4), [mix(base, shade, 0.5), mix(base, light, 0.5)], max(10, w * h // 900), seed=rng.randint(0, 9999), max_len=5)
    if stain:
        for _ in range(max(1, w // 140)):
            sx = rng.randint(x + 10, max(x + 12, x + w - 20))
            sy = rng.randint(y + 4, max(y + 6, y + h // 2))
            for k in range(rng.randint(4, 12)):
                px(img, sx + rng.randint(-2, 2), sy + k, mix(base, deep, 0.25))
        # 底部旧水渍
        for _ in range(max(2, w // 40)):
            sx = rng.randint(x, max(x, x + w - 8))
            hline(img, sx, min(x + w - 1, sx + rng.randint(4, 14)), y + h - rng.randint(1, 4), mix(base, deep, 0.36))


def brick_wall(img, x, y, w, h, seed=1, base=_c("#C17058"), light=_c("#DE8A6C"), dark=_c("#9E513F"), deep=_c("#7A3B32"),
               mortar=_c("#D9B79A"), bw=20, bh=9, row_off=10, weathered=True):
    """红砖 / 青砖墙（横向错缝），带受光边、阴影与做旧。"""
    rect(img, x, y, w, h, mortar)
    rng = random.Random(seed)
    row = 0
    yy = y
    while yy < y + h:
        rh = min(bh, y + h - yy)
        off = (row % 2) * row_off + rng.randint(0, 2)
        xx = x - off - bw
        while xx < x + w:
            rw = bw + rng.randint(-2, 3)
            x0, x1 = max(x, xx + 1), min(x + w, xx + rw - 1)
            if x1 - x0 > 1:
                tone = rng.choice([base, mix(base, light, 0.28), mix(base, dark, 0.18), mix(base, dark, 0.30), mix(base, light, 0.14), base])
                rect(img, x0, yy, x1 - x0, rh - 1, tone)
                hline(img, x0, x1 - 1, yy, mix(tone, light, 0.42))
                hline(img, x0, x1 - 1, yy + rh - 2, mix(tone, dark, 0.38))
                if rng.random() < 0.35:
                    px(img, rng.randint(x0, x1 - 1), yy + 2, mix(tone, deep, 0.35))
                if weathered and rng.random() < 0.10:
                    px(img, rng.randint(x0, max(x0, x1 - 1)), yy + rng.randint(0, max(0, rh - 2)), mix(tone, dark, 0.5))
            xx += rw
        yy += bh
        row += 1
    # 受光/背光整体
    dither_region(img, x, y, min(18, w // 4), h, light, alpha_val=42, density=0.3)
    dither_region(img, x + w - min(22, w // 4), y, min(22, w // 4), h, deep, alpha_val=58, density=0.34)


def stone_block_wall(img, x, y, w, h, seed=1, base=_c("#B8AD97"), light=_c("#D3C8B1"), dark=_c("#8F8675"), mortar=_c("#6F6A5E"),
                     bw=34, bh=16):
    """青条石墙（墙裙 / 台基）。"""
    rect(img, x, y, w, h, mortar)
    rng = random.Random(seed)
    row = 0
    yy = y
    while yy < y + h:
        rh = min(bh, y + h - yy)
        off = (row % 2) * (bw // 2)
        xx = x - off
        while xx < x + w:
            rw = bw + rng.randint(-3, 4)
            x0, x1 = max(x, xx + 1), min(x + w, xx + rw - 1)
            if x1 - x0 > 1:
                tone = rng.choice([base, mix(base, light, 0.25), mix(base, dark, 0.16), mix(base, dark, 0.25)])
                rect(img, x0, yy, x1 - x0, rh - 1, tone)
                hline(img, x0, x1 - 1, yy, mix(tone, light, 0.5))
                hline(img, x0, x1 - 1, yy + rh - 2, mix(tone, dark, 0.45))
                if rng.random() < 0.4:
                    speckle(img, x0 + 3, yy + 3, max(1, x1 - x0 - 6), max(1, rh - 5), [mix(tone, dark, 0.35), mix(tone, light, 0.3)], rng.randint(1, 3), seed=rng.randint(0, 9999), max_len=3)
            xx += rw
        yy += bh
        row += 1


def wood_panel(img, x, y, w, h, base=None, light=None, dark=None, deep=None, horizontal=True, plank=14, seed=1, grain=True):
    """木板墙/木门/木框：横向或竖向木纹板。"""
    base = base or _c("#B47E4D")
    light = light or _c("#D6A26A")
    dark = dark or _c("#8C5D36")
    deep = deep or _c("#5B3B28")
    rng = random.Random(seed)
    rect(img, x, y, w, h, base)
    if horizontal:
        yy = y
        idx = 0
        while yy < y + h:
            ph = min(plank, y + h - yy)
            tone = rng.choice([base, mix(base, light, 0.2), mix(base, dark, 0.18), mix(base, light, 0.1)])
            rect(img, x, yy, w, ph, tone)
            hline(img, x, x + w - 1, yy, mix(tone, light, 0.5))
            hline(img, x, x + w - 1, yy + ph - 1, mix(tone, deep, 0.55))
            if grain:
                for _ in range(max(1, w // 26)):
                    gx = rng.randint(x + 2, max(x + 3, x + w - 12))
                    gy = yy + rng.randint(2, max(2, ph - 3))
                    hline(img, gx, min(x + w - 2, gx + rng.randint(4, 14)), gy, mix(tone, dark, 0.45))
            yy += ph
            idx += 1
    else:
        xx = x
        while xx < x + w:
            pw = min(plank, x + w - xx)
            tone = rng.choice([base, mix(base, light, 0.2), mix(base, dark, 0.18), mix(base, light, 0.1)])
            rect(img, xx, y, pw, h, tone)
            vline(img, xx, y, y + h - 1, mix(tone, light, 0.5))
            vline(img, xx + pw - 1, y, y + h - 1, mix(tone, deep, 0.55))
            if grain:
                for _ in range(max(1, h // 26)):
                    gx = xx + rng.randint(2, max(2, pw - 4))
                    gy = rng.randint(y + 2, max(y + 3, y + h - 12))
                    vline(img, gx, gy, min(y + h - 2, gy + rng.randint(4, 14)), mix(tone, dark, 0.45))
            xx += pw


# ---------------------------------------------------------------------------
# 屋顶
# ---------------------------------------------------------------------------

def roof_tiles(img, x, y, w, h, cols=None, outline=INK, seed=1, upturn=True, eave_t=7, ridge=True, taper=8, collar=_c("#7A5A3E")):
    """瓦屋顶：梯形坡面 + 瓦垄 + 瓦当滴水 + 屋脊翘角。x,y,w,h 为屋顶外接框。"""
    cols = cols or dict(base=_c("#55636A"), light=_c("#7B8C92"), dark=_c("#3C4A52"), deep=_c("#2B363E"), ridge=_c("#8A9CA2"), warm=_c("#C79A6B"))
    rng = random.Random(seed)
    x0, x1 = x, x + w - 1
    # 外轮廓（含翘角）
    if upturn:
        poly(img, [(x0, y + h), (x0 - 5, y + h - eave_t - 2), (x0 + 4, y + h - eave_t), (x0 + taper, y), (x0 + taper + 3, y - 3),
                   (x1 - taper - 3, y - 3), (x1 - taper, y), (x1 - 4, y + h - eave_t), (x1 + 5, y + h - eave_t - 2), (x1, y + h)], outline)
    else:
        poly(img, [(x0 + 2, y + h), (x0 + taper, y), (x1 - taper, y), (x1 - 2, y + h)], outline)
    # 内面
    inner = [(x0 + 4, y + h - 2), (x0 + taper + 2, y + 1), (x1 - taper - 2, y + 1), (x1 - 4, y + h - 2)]
    poly(img, inner, cols["base"])
    # 瓦垄：竖向一排排“筒瓦”，顶行亮、底行暗
    rows = max(3, h // 8)
    span_w = w - 2 * taper - 4
    pitch = max(7, min(11, span_w // max(8, span_w // 10)))
    # 梯形的横向比例：越往下越宽
    for r in range(rows):
        ty = y + 2 + r * (h - 4) / rows
        by = min(y + h - 2, ty + (h - 4) / rows)
        inset = taper - int((taper - 3) * (r / max(1, rows - 1)))
        xs = x0 + inset + 3
        xe = x1 - inset - 3
        # 横向瓦沟线（深色）+ 上缘受光
        ly = int(by)
        hline(img, xs, xe, min(img.height - 1, int(y + h - 3)), cols["deep"])
        # 每垄
        start = xs + ((r % 2) * pitch) // 2
        for cx in range(start, xe - 2, pitch):
            # 瓦片：上亮下暗
            rect(img, cx, int(ty) + 1, max(3, pitch - 3), max(2, int(by - ty) - 2), cols["dark"])
            rect(img, cx + 1, int(ty) + 1, max(2, pitch - 5), max(1, int(by - ty) - 4), cols["base"])
            px(img, cx + 1, int(ty) + 1, cols["light"])
            px(img, cx + 2, int(ty) + 2, cols["light"])
            px(img, cx + max(2, pitch - 4), int(by) - 2, cols["deep"])
            px(img, cx + 2, int(by) - 2, cols["dark"])
        # 横向瓦沟阴影
        hline(img, xs, xe, int(by) - 1, cols["deep"])
        hline(img, xs + 2, xe - 2, int(ty) + 1, cols["light"])
    # 屋脊
    if ridge:
        hline(img, x0 + taper + 1, x1 - taper - 1, y, cols["ridge"])
        hline(img, x0 + taper + 2, x1 - taper - 2, y + 1, cols["light"])
        # 脊上小雕饰/暖光
        hline(img, x0 + taper + 8, x1 - taper - 8, y, cols["warm"])
        for px_ in range(x0 + taper + 14, x1 - taper - 6, 34):
            rrect(img, px_, y - 2, 10, 4, 2, cols["deep"])
            rect(img, px_ + 2, y - 2, 5, 1, cols["light"])
    # 檐口：瓦当圆头 + 滴水
    ye = y + h - eave_t
    rect(img, x0 + 1, ye, w - 2, eave_t - 1, cols["deep"])
    hline(img, x0 + 2, x1 - 2, ye, cols["light"])
    hline(img, x0 + 1, x1 - 1, y + h - 2, outline)
    pitch2 = max(9, (w - 12) // max(6, (w - 12) // 12))
    for cx in range(x0 + 8, x1 - 4, pitch2):
        ellipse(img, cx, ye + 3, 4, 4, cols["deep"])
        ellipse(img, cx, ye + 3, 3, 3, cols["ridge"])
        ellipse(img, cx, ye + 2, 2, 2, cols["light"])
        px(img, cx - 1, ye + 1, cols["warm"])
        px(img, cx, ye + 5, outline)
        # 滴水小三角
        poly(img, [(cx + 4, y + h - 4), (cx + 9, y + h - 4), (cx + 6, y + h + 1)], cols["deep"])
    # 整体左侧受光、右侧压暗
    dither_region(img, x0 + taper + 2, y + 2, max(4, w // 4), h - 6, cols["light"], alpha_val=40, density=0.22)
    dither_region(img, x1 - taper - max(10, w // 5), y + 2, max(8, w // 5), h - 8, cols["deep"], alpha_val=66, density=0.3)


def small_eave_roof(img, x, y, w, h=12, base=_c("#4B5E66"), light=_c("#748A90"), dark=_c("#33454C"), outline=INK, eave=True, seed=1, upturn=True):
    """小瓦檐 / 门头雨棚 / 墙头瓦（用于市场墙、店招、公告栏、门头）。"""
    rng = random.Random(seed)
    if upturn:
        poly(img, [(x - 4, y + h - 2), (x + 1, y), (x + w - 2, y), (x + w + 4, y + h - 2), (x + w - 2, y + h + eave), (x + 2, y + h + eave)], outline)
        poly(img, [(x - 2, y + h - 3), (x + 2, y + 1), (x + w - 3, y + 1), (x + w + 2, y + h - 3)], base)
    else:
        poly(img, [(x - 1, y + h - 2), (x + 1, y), (x + w - 2, y), (x + w + 1, y + h - 2), (x + w - 2, y + h + eave), (x + 2, y + h + eave)], outline)
        poly(img, [(x + 1, y + h - 3), (x + 2, y + 1), (x + w - 3, y + 1), (x + w - 1, y + h - 3)], base)
    hline(img, x + 3, x + w - 4, y + 2, light)
    hline(img, x + 2, x + w - 3, y + 3, mix(base, light, 0.4))
    # 瓦垄
    for cx in range(x + 5, x + w - 3, 9):
        vline(img, cx, y + 2, y + h - 3, dark)
        vline(img, cx + 1, y + 2, y + h - 3, mix(base, light, 0.35))
    # 瓦当
    if eave:
        rect(img, x + 1, y + h - 3, w - 2, 4, dark)
        hline(img, x + 2, x + w - 3, y + h - 3, light)
        for cx in range(x + 6, x + w - 4, 9):
            ellipse(img, cx, y + h, 3, 3, dark)
            ellipse(img, cx, y + h - 1, 2, 2, light)
            px(img, cx - 1, y + h - 2, mix(light, WHITE, 0.3))
            px(img, cx, y + h + 1, outline)


# ---------------------------------------------------------------------------
# 门窗 / 遮阳棚 / 招牌
# ---------------------------------------------------------------------------

def window(img, x, y, w, h, frame=WOOD_DARK, frame_hi=WOOD_LIGHT, glass=SKY_MID, lit=False, lit_cols=None,
           mull_cols=2, mull_rows=2, sill=True, sill_col=None, arch=False, outline=INK, curtain=None, flowerbox=False, ac=None, seed=1):
    """像素窗户：深描边 + 木框 + 玻璃（可亮灯）+ 窗棂 + 窗台。"""
    lit_cols = lit_cols or (_c("#FFE7AE"), _c("#F9C56D"), _c("#FFF5D2"))
    # 外描边
    if arch:
        rrect(img, x - 3, y - 3, w + 6, h + 6, min(w // 2, 14), outline)
        rrect(img, x, y, w, h, min(w // 2 - 3, 11), frame)
    else:
        rect(img, x - 3, y - 3, w + 6, h + 6, outline)
        rect(img, x, y, w, h, frame)
    # 框内高光
    rect(img, x, y, w, 2, frame_hi)
    rect(img, x, y, 2, h, frame_hi)
    rect(img, x + w - 2, y + 2, 2, h - 2, mix(frame, INK, 0.45))
    rect(img, x + 2, y + h - 2, w - 2, 2, mix(frame, INK, 0.45))
    # 玻璃
    gx0, gy0, gw, gh = x + 3, y + 3, w - 6, h - 6
    if lit:
        rect(img, gx0, gy0, gw, gh, lit_cols[1])
        for yy in range(gy0, gy0 + gh):
            t = (yy - gy0) / max(1, gh - 1)
            rect(img, gx0, yy, gw, 1, mix(lit_cols[0], lit_cols[1], t * 0.8))
        # 室内暖光渐层 / 窗帘 / 剪影
        dither_region(img, gx0, gy0, gw, max(2, gh // 2), lit_cols[2], alpha_val=120, density=0.35)
    else:
        rect(img, gx0, gy0, gw, gh, glass)
        for i in range(gh):
            t = i / max(1, gh - 1)
            dither_region(img, gx0, gy0 + i, gw, 1, mix(glass, _c("#F4E4C4"), 0.55), alpha_val=120, density=max(0.0, 0.5 - t * 0.6))
    # 玻璃反光斜条
    for k in range(0, min(gw, gh) + 8, 2):
        xx, yy = gx0 + 4 + k, gy0 + gh - 4 - k
        if gx0 <= xx < gx0 + gw and gy0 <= yy < gy0 + gh:
            px(img, xx, yy, lit_cols[2] if lit else _c("#E8F7F7"))
            if k % 4 == 0 and xx + 1 < gx0 + gw and yy - 1 >= gy0:
                px(img, xx + 1, yy, lit_cols[2] if lit else _c("#C9E7E9"))
    if curtain is not None:
        # 两侧布帘
        cw = max(4, gw // 4)
        for sx in (gx0, gx0 + gw - cw):
            poly(img, [(sx, gy0), (sx + cw, gy0), (sx + cw - 2, gy0 + gh // 2 + 4), (sx + (0 if sx == gx0 else 2), gy0 + gh // 2 + 4)], curtain)
            rect(img, sx + (1 if sx == gx0 else 0), gy0, 2, gh // 2 + 2, mix(curtain, WHITE, 0.36))
            hline(img, sx + 1, sx + cw - 2, gy0 + gh // 2 + 4, mix(curtain, INK, 0.35))
    # 窗棂
    mc = mull_cols
    mr = mull_rows
    for i in range(1, mc):
        xx = gx0 + gw * i // mc - 1
        rect(img, xx, gy0, 2, gh, frame)
        rect(img, xx, gy0, 1, gh, frame_hi)
    for j in range(1, mr):
        yy = gy0 + gh * j // mr - 1
        rect(img, gx0, yy, gw, 2, frame)
        rect(img, gx0, yy, gw, 1, frame_hi)
    # 窗台
    if sill:
        sc = sill_col or frame
        rect(img, x - 6, y + h + 2, w + 12, 6, outline)
        rect(img, x - 4, y + h + 3, w + 8, 4, sc)
        rect(img, x - 3, y + h + 3, w + 6, 1, mix(sc, WHITE, 0.4))
        rect(img, x - 3, y + h + 6, w + 6, 1, mix(sc, INK, 0.4))
    # 花箱
    if flowerbox:
        bx, by = x - 4, y + h + 6
        rect(img, bx - 2, by - 2, w + 8, 16, outline)
        rect(img, bx, by, w + 4, 11, _c("#8E5C3B"))
        rect(img, bx, by, w + 4, 2, _c("#D6A26A"))
        rect(img, bx + 3, by + 9, w - 2, 2, _c("#5B3B28"))
        rng = random.Random(seed + 11)
        for gx in range(bx + 4, bx + w - 2, 8):
            gy = by - 4 + rng.randint(-3, 2)
            ellipse(img, gx + 2, gy + 3, 5, 4, _c("#50744C"))
            ellipse(img, gx + 1, gy + 1, 4, 4, _c("#7FA665"))
            px(img, gx, gy, _c("#C9DD9A"))
            if rng.random() < 0.5:
                ellipse(img, gx + 3, gy - 2, 2, 2, rng.choice([_c("#F3C26B"), _c("#EE8A6E"), _c("#F7D9C2")]))
                px(img, gx + 2, gy - 3, _c("#FFF1C2"))
    if ac:
        # 空调外机（挂在窗下/侧）
        ax, ay = ac
        rect(img, ax - 2, ay - 2, 32, 22, outline)
        rect(img, ax, ay, 28, 18, _c("#D8D2BF"))
        rect(img, ax, ay, 28, 2, _c("#F0EBDA"))
        rect(img, ax, ay + 15, 28, 3, _c("#A9A390"))
        ellipse(img, ax + 11, ay + 9, 6, 6, _c("#8C9A93"))
        ellipse(img, ax + 11, ay + 9, 4, 4, _c("#5B6B67"))
        ellipse(img, ax + 11, ay + 9, 2, 2, _c("#B8C4BA"))
        for k in range(4):
            px(img, ax + 11 + int(math.cos(k * 1.57) * 5), ay + 9 + int(math.sin(k * 1.57) * 5), _c("#D8D2BF"))
        rect(img, ax + 20, ay + 4, 5, 2, _c("#8C9A93"))
        rect(img, ax + 20, ay + 8, 5, 2, _c("#8C9A93"))
        # 支架
        rect(img, ax + 2, ay + 18, 3, 5, outline)
        rect(img, ax + 23, ay + 18, 3, 5, outline)


def striped_awning(img, x, y, w, h, c1=None, c2=None, stripe=18, scallop=7, outline=INK, shadow=True, top_dark=None, valance=True):
    """条纹遮阳篷：上窄下宽的斜棚面 + 半圆垂边。y 为棚顶，h 含垂边。"""
    c1 = c1 or _c("#BE634C")
    c2 = c2 or _c("#F6E3BE")
    top_dark = top_dark or mix(c1, INK, 0.35)
    body_h = h - (scallop if valance else 0)
    # 整体外描边
    poly(img, [(x + 5, y - 2), (x + w - 6, y - 2), (x + w + 2, y + body_h + (scallop if valance else 0) + 2), (x - 2, y + body_h + (scallop if valance else 0) + 2)], outline)
    # 条纹面
    n = max(1, (w + stripe - 1) // stripe)
    for i in range(n):
        xa = x + i * stripe
        xb = min(x + w, xa + stripe)
        if xb <= xa:
            break
        col = c1 if i % 2 == 0 else c2
        # 斜边外扩 4px
        skew = 4
        poly(img, [(xa + 4, y), (xb + 4, y), (xb, y + body_h), (xa, y + body_h)], col)
        # 顶部受光条
        poly(img, [(xa + 4, y), (xb + 4, y), (xb + 3, y + 3), (xa + 3, y + 3)], mix(col, WHITE, 0.42))
        # 棚面竖向暗纹
        if xb - xa > 8:
            vline(img, xa + 2, y + 4, y + body_h - 2, mix(col, INK, 0.2))
            vline(img, xb - 3, y + 4, y + body_h - 2, mix(col, WHITE, 0.22))
        # 垂边（半圆）
        if valance:
            vx = xa + i * 0
            rrect(img, xa - 1, y + body_h - 1, (xb - xa) + 1, scallop + 2, 4, col)
            rect(img, xa + 1, y + body_h + 1, max(1, xb - xa - 4), 2, mix(col, WHITE, 0.3))
            rect(img, xa + 1, y + body_h + scallop - 1, max(1, xb - xa - 5), 2, mix(col, INK, 0.38))
    # 斜边描边（左右）
    pixel_line(img, x + 5, y - 1, x, y + body_h, outline, thick=2)
    pixel_line(img, x + w - 5, y - 1, x + w, y + body_h, outline, thick=2)
    # 底面投影
    if shadow:
        dither_region(img, x + 2, y + h + 2, w - 6, 8, _c("#2A3338"), alpha_val=60, density=0.55)
        rect(img, x + 2, y + h + 2, w - 6, 3, (30, 42, 44, 90))
    # 顶部固定横杆
    hline(img, x + 6, x + w - 7, y - 1, outline)
    hline(img, x + 8, x + w - 9, y - 2, top_dark)


def sign_board(img, x, y, w, h, base=_c("#F7D99A"), border=WOOD_DARK, outline=INK, accent=BRICK, seed=1):
    """木质招牌底：深青描边 + 木框 + 奶油/金黄底 + 高光暗边（不含文字/图形）。"""
    rrect(img, x - 2, y - 2, w + 4, h + 4, 5, outline)
    rrect(img, x, y, w, h, 4, border)
    rrect(img, x + 2, y + 2, w - 4, h - 4, 3, mix(border, WOOD_LIGHT, 0.5))
    rrect(img, x + 4, y + 4, w - 8, h - 8, 2, base)
    rect(img, x + 7, y + 5, w - 20, 2, mix(base, WHITE, 0.55))
    rect(img, x + 6, y + h - 8, w - 12, 3, mix(base, accent, 0.35))
    hline(img, x + 8, x + w - 9, y + h - 5, mix(base, INK, 0.25))
    # 四角铆钉
    for (rx, ry) in ((x + 5, y + 5), (x + w - 7, y + 5), (x + 5, y + h - 7), (x + w - 7, y + h - 7)):
        px(img, rx, ry, GOLD_MID)
        px(img, rx + 1, ry, GOLD_HI)
        px(img, rx, ry + 1, GOLD_DARK)


def hanging_tag(img, x, y, w=18, h=12, base=CREAM, accent=BRICK, string_col=INK):
    """小价签 / 吊牌（空白 + 小圆点，供代码或纯装饰）。"""
    if string_col is not None:
        vline(img, x + 3, y - 4, y - 1, string_col)
    rect(img, x - 1, y - 1, w + 2, h + 2, INK)
    rect(img, x, y, w, h, base)
    rect(img, x, y, w, 1, WHITE)
    rect(img, x, y + h - 1, w, 1, mix(base, WOOD_LIGHT, 0.5))
    px(img, x + 2, y + 3, accent)
    px(img, x + 3, y + 3, accent)
    hline(img, x + 5, x + w - 3, y + 3, mix(base, INK, 0.4))
    hline(img, x + 3, x + w - 5, y + 6, mix(base, INK, 0.28))
    if w > 14:
        hline(img, x + 3, x + w - 7, y + 8, mix(base, INK, 0.22))


# ---------------------------------------------------------------------------
# 植物 / 灯笼 / 小物
# ---------------------------------------------------------------------------

def potted_plant(img, cx, base_y, kind=0, scale=1.0, pot_col=_c("#B96245"), pot_hi=_c("#DF8A63"), outline=INK):
    """陶盆绿植：kind 0 圆叶灌木、1 长叶、2 小盆栽、3 花卉。cx 中心，base_y 盆底。"""
    s = scale
    pot_w = int(24 * s)
    pot_h = int(18 * s)
    # 先画大轮廓墨线层（简化：在图上直接画）
    rrect(img, cx - pot_w // 2 - 2, base_y - pot_h - 2, pot_w + 4, pot_h + 2, 3, outline)
    rrect(img, cx - pot_w // 2, base_y - pot_h, pot_w, pot_h - 1, 2, pot_col)
    rect(img, cx - pot_w // 2 + 2, base_y - pot_h + 1, max(2, pot_w // 4), pot_h - 5, pot_hi)
    rrect(img, cx - pot_w // 2 - 3, base_y - pot_h - 4, pot_w + 6, 6, 2, outline)
    rrect(img, cx - pot_w // 2 - 1, base_y - pot_h - 2, pot_w + 2, 3, 1, mix(pot_col, pot_hi, 0.45))
    rect(img, cx - pot_w // 2 + 1, base_y - pot_h - 2, max(3, pot_w // 3), 1, pot_hi)

    def E(dx, dy, r, col):
        ellipse(img, cx + int(dx * s), base_y - pot_h + int(dy * s), max(1, int(r * s)), max(1, int(r * s)), outline)

    def EF(dx, dy, r, col):
        ellipse(img, cx + int(dx * s), base_y - pot_h + int(dy * s), max(1, int((r - 1) * s)), max(1, int((r - 1) * s)), col)

    if kind == 0:
        blobs = [(-8, -10, 8), (8, -10, 8), (0, -18, 10), (-3, -8, 8), (11, -3, 5)]
        for (dx, dy, r) in blobs:
            E(dx, dy, r, None)
        for (dx, dy, r, col) in [(-8, -10, 7, _c("#50744C")), (8, -10, 7, _c("#4A6C49")), (0, -18, 9, _c("#6D925D")),
                                 (-4, -8, 7, _c("#6D925D")), (11, -3, 4, _c("#456A48"))]:
            EF(dx, dy, r, col)
        for (dx, dy) in ((-8, -22), (-2, -24), (4, -14), (-10, -10), (8, -16), (2, -10)):
            ellipse(img, cx + int(dx * s), base_y - pot_h + int(dy * s), max(2, int(3 * s)), max(2, int(2 * s)), _c("#A6C57F"))
            px(img, cx + int(dx * s) - 1, base_y - pot_h + int(dy * s) - 1, _c("#D5E6A8"))
        for (dx, dy, col) in ((-4, -28, _c("#FFE08A")), (9, -18, _c("#F6B09A")), (-11, -12, _c("#FFE08A")), (4, -22, _c("#FFF1C2"))):
            ellipse(img, cx + int(dx * s), base_y - pot_h + int(dy * s), max(2, int(3 * s)), max(2, int(2 * s)), col)
            px(img, cx + int(dx * s), base_y - pot_h + int(dy * s), _c("#B85A43"))
    elif kind == 1:
        leaves = [(-12, -22, -4, -2, _c("#6D925D")), (12, -26, 4, -2, _c("#50744C")), (-4, -30, 0, -2, _c("#8DB070")),
                  (5, -24, 2, -2, _c("#7FA665")), (-18, -14, -8, -1, _c("#5B7D52")), (18, -16, 8, -2, _c("#4A6C49"))]
        for (dx1, dy1, dx2, dy2, col) in leaves:
            for t in range(0, 12):
                fx = dx1 + (dx2 - dx1) * t / 11.0
                fy = dy1 + (dy2 - dy1) * t / 11.0
                px(img, cx + int(fx * s), base_y - pot_h + int(fy * s) - 1, outline)
                px(img, cx + int(fx * s) + 1, base_y - pot_h + int(fy * s), outline)
                px(img, cx + int(fx * s) + 2, base_y - pot_h + int(fy * s), outline)
        for (dx1, dy1, dx2, dy2, col) in leaves:
            for t in range(0, 11):
                fx = dx1 + (dx2 - dx1) * t / 11.0
                fy = dy1 + (dy2 - dy1) * t / 11.0
                px(img, cx + int(fx * s), base_y - pot_h + int(fy * s), col)
                px(img, cx + int(fx * s) + 1, base_y - pot_h + int(fy * s), col)
                if t % 3 == 0:
                    px(img, cx + int(fx * s), base_y - pot_h + int(fy * s) - 1, _c("#C9DD9A"))
            px(img, cx + int(dx1 * s), base_y - pot_h + int(dy1 * s), _c("#D5E6A8"))
    elif kind == 2:
        for (dx, dy, r) in ((-5, -9, 7), (6, -11, 8), (0, -18, 8), (9, -5, 5)):
            E(dx, dy, r, None)
        for (dx, dy, r, col) in ((-5, -9, 6, _c("#6D925D")), (6, -11, 7, _c("#7FA665")), (0, -18, 7, _c("#8DB070")), (9, -5, 4, _c("#50744C"))):
            EF(dx, dy, r, col)
        for (dx, dy) in ((-7, -15), (1, -21), (7, -13), (-2, -10), (11, -8)):
            ellipse(img, cx + int(dx * s), base_y - pot_h + int(dy * s), max(2, int(2 * s)), max(2, int(2 * s)), _c("#C9DD9A"))
        for (dx, dy, col) in ((-3, -23, _c("#F6B09A")), (8, -17, _c("#FFE08A"))):
            ellipse(img, cx + int(dx * s), base_y - pot_h + int(dy * s), max(2, int(3 * s)), max(2, int(2 * s)), col)
    elif kind == 3:
        # 小雏菊 / 花丛
        for (dx, dy, r, col) in ((-8, -10, 7, _c("#50744C")), (8, -11, 7, _c("#6D925D")), (0, -16, 8, _c("#7FA665")), (0, -7, 6, _c("#456A48"))):
            E(dx, dy, r, None)
            EF(dx, dy, r, col)
        stems = [(-9, -16), (-2, -24), (6, -20), (11, -12), (0, -11)]
        for i, (dx, dy) in enumerate(stems):
            vline(img, cx + int(dx * s), base_y - pot_h + int((dy + 4) * s), base_y - pot_h + int(dy * s), _c("#456A48"))
            col = [_c("#FFF1C2"), _c("#F6B09A"), _c("#FFE08A"), _c("#F7D9C2"), _c("#FFE08A")][i]
            ellipse(img, cx + int(dx * s), base_y - pot_h + int(dy * s), max(2, int(3 * s)), max(2, int(3 * s)), col)
            px(img, cx + int(dx * s), base_y - pot_h + int(dy * s), _c("#E98F3F") if col != _c("#F6B09A") else BRICK)
            px(img, cx + int(dx * s) - 1, base_y - pot_h + int(dy * s) - 1, WHITE)


def mini_lantern(img, cx, top_y, size=8, body=LANTERN, glow=True, cord=6, tassel=5, outline=INK):
    """小灯笼（悬挂）：top_y 为挂点，size 为半径。"""
    cy = top_y + cord + size + 2
    if glow:
        overlay_glow(img, cx, cy, int(size * 2.6), int(size * 2.4), _c("#FFB56A"), 38, density=0.55)
        overlay_glow(img, cx, cy, int(size * 1.7), int(size * 1.6), _c("#FFC57C"), 46, density=0.65)
    vline(img, cx, top_y, top_y + cord - 1, outline)
    # 上金帽
    rrect(img, cx - size // 2 - 1, cy - size - 3, size + 2, 4, 1, outline)
    rrect(img, cx - size // 2, cy - size - 2, size, 2, 1, GOLD)
    px(img, cx - size // 2 + 1, cy - size - 2, GOLD_HI)
    # 灯身
    ellipse(img, cx, cy, size + 2, size + 2, outline)
    ellipse(img, cx, cy, size, size + 1, LANTERN_DARK)
    ellipse(img, cx - 1, cy, size - 1, size, body)
    ellipse(img, cx - max(1, size // 3), cy - max(1, size // 3), max(2, size - 4), max(2, size - 3), mix(body, LANTERN_HI, 0.6))
    # 灯骨
    for dx in (-size // 2, 0, size // 2):
        if dx == 0:
            vline(img, cx + dx, cy - size + 1, cy + size - 1, mix(GOLD_LIGHT, LANTERN_HI, 0.5))
        else:
            vline(img, cx + dx, cy - size + 2, cy + size - 2, LANTERN_DARK)
    # 下金帽 + 流苏
    rrect(img, cx - size // 2 - 1, cy + size - 1, size + 2, 4, 1, outline)
    rrect(img, cx - size // 2, cy + size, size, 2, 1, GOLD_MID)
    if tassel > 0:
        rect(img, cx - 1, cy + size + 3, 3, max(1, tassel - 1), GOLD)
        rect(img, cx - 2, cy + size + tassel + 1, 5, 2, GOLD_MID)
        px(img, cx, cy + size + tassel + 3, GOLD_DARK)
        px(img, cx - 1, cy + size + 4, GOLD_HI)
    return cy


def pot_lantern(img, cx, base_y, height=130, lit=True, dual=False, outline=INK):
    """落地/柱式复古路灯：深色灯杆 + 暖光灯罩 + 光晕。"""
    top_y = base_y - height
    # 灯杆
    rect(img, cx - 3, top_y + 18, 6, height - 18, outline)
    rect(img, cx - 1, top_y + 20, 2, height - 22, _c("#5E716E"))
    rect(img, cx - 3, top_y + 26, 1, height - 30, _c("#405350"))
    # 底座
    rrect(img, cx - 9, base_y - 10, 18, 10, 3, outline)
    rrect(img, cx - 7, base_y - 9, 14, 6, 2, _c("#4B5E5C"))
    rect(img, cx - 5, base_y - 9, 6, 2, _c("#7D908C"))
    rrect(img, cx - 5, top_y + 14, 10, 6, 2, outline)
    rrect(img, cx - 3, top_y + 15, 6, 3, 1, _c("#5E716E"))
    # 灯罩
    rrect(img, cx - 10, top_y, 20, 18, 5, outline)
    rrect(img, cx - 8, top_y + 2, 16, 14, 4, _c("#FFE6A8") if lit else _c("#C9D3C8"))
    rrect(img, cx - 5, top_y + 4, 8, 9, 3, _c("#FFF7D8") if lit else _c("#E7EBDF"))
    rect(img, cx - 8, top_y + 2, 2, 12, _c("#FFF3C2") if lit else _c("#DDE4D8"))
    # 灯顶帽
    rrect(img, cx - 11, top_y - 6, 22, 8, 4, outline)
    rrect(img, cx - 8, top_y - 4, 16, 4, 2, _c("#556866"))
    rect(img, cx - 5, top_y - 4, 8, 1, _c("#8FA39E"))
    rrect(img, cx - 2, top_y - 10, 4, 5, 2, outline)
    # 灯柱横饰
    rect(img, cx - 7, top_y + 38, 14, 3, outline)
    rect(img, cx - 5, top_y + 39, 10, 1, _c("#7D908C"))
    if lit:
        overlay_glow(img, cx, top_y + 9, 34, 34, _c("#FFD58A"), 34, density=0.52)
        overlay_glow(img, cx, top_y + 9, 20, 20, _c("#FFE6A8"), 42, density=0.7)
        overlay_glow(img, cx, base_y + 2, 46, 12, _c("#FFD58A"), 42, density=0.55)
    return top_y


def crate(img, x, y, w, h, seed=1, goods=None, base=_c("#B78350"), light=_c("#E0AF78"), dark=_c("#8B5A38"), outline=INK):
    """木条箱；x,y 为左上角（含商品凸出时由调用方留空）。goods: None/'orange'/'green'/'apple'/'bottle'。"""
    if goods is not None:
        rng = random.Random(seed + 5)
        n = max(2, w // 10)
        for i in range(n):
            cx = x + 7 + i * (w - 12) // max(1, n - 1) + rng.randint(-1, 1)
            cy = y + 1 + (i % 2) * 2
            if goods == "orange":
                ellipse(img, cx, cy, 6, 5, outline); ellipse(img, cx, cy, 5, 4, _c("#EE983F")); px(img, cx - 2, cy - 2, _c("#FFD38A")); px(img, cx + 2, cy + 1, _c("#C6702F")); px(img, cx, cy - 4, _c("#5E8558"))
            elif goods == "green":
                ellipse(img, cx, cy, 6, 6, outline); ellipse(img, cx, cy, 5, 5, _c("#7FA665")); ellipse(img, cx - 1, cy - 1, 3, 3, _c("#B2CF8C")); px(img, cx + 2, cy + 2, _c("#456A48")); px(img, cx - 1, cy - 2, _c("#D5E6A8"))
            elif goods == "apple":
                ellipse(img, cx, cy, 6, 5, outline); ellipse(img, cx, cy, 5, 4, _c("#D85C49") if i % 2 else _c("#E6A04E")); px(img, cx - 2, cy - 2, _c("#FFB197") if i % 2 else _c("#FFE3A6")); px(img, cx + 2, cy + 1, _c("#A53E33")); px(img, cx, cy - 5, _c("#5E8558"))
            elif goods == "bottle":
                rrect(img, cx - 3, y - 6, 6, h + 6, 2, _c("#4F8E99")); rect(img, cx - 2, y - 3, 2, 8, _c("#A8D7DC")); rect(img, cx - 1, y - 9, 3, 4, _c("#B85A43"))
    rrect(img, x, y, w, h, 2, outline)
    rrect(img, x + 2, y + 2, w - 4, h - 4, 1, _c("#8B5A38") if goods else _c("#5B3B28"))
    if goods:
        # 只露箱沿 + 木条
        rect(img, x + 2, y + h - 9, w - 4, 5, base)
        rect(img, x + 2, y + h - 9, w - 4, 1, light)
        rect(img, x + 2, y + h - 5, w - 4, 1, dark)
        for sx in (x + 5, x + w - 9):
            rect(img, sx, y, 4, h - 1, base)
            rect(img, sx, y, 1, h - 1, light)
        rect(img, x + 2, y + 1, w - 4, 4, base)
        rect(img, x + 2, y + 1, w - 4, 1, light)
    else:
        for sy in (y + 4, y + 12, y + 20):
            if sy + 5 < y + h - 2:
                rect(img, x + 3, sy, w - 6, min(6, y + h - 4 - sy), base)
                rect(img, x + 3, sy, w - 6, 1, light)
                rect(img, x + 3, sy + min(5, y + h - 5 - sy), w - 6, 1, dark)
        for sx in (x + 5, x + w - 9):
            rect(img, sx, y + 3, 4, h - 6, _c("#9C673D"))
            rect(img, sx, y + 3, 1, h - 6, light)


def paper_sign(img, x, y, w, h, base=CREAM, accent=BRICK, outline=INK, lines=2, tab=True):
    """贴在墙上/摊位上的空白小告示/菜单签（像素横线 + 图形色点，无文字）。"""
    rect(img, x - 1, y - 1, w + 2, h + 2, outline)
    rect(img, x, y, w, h, base)
    rect(img, x, y, w, 1, WHITE)
    rect(img, x, y + h - 1, w, 1, mix(base, WOOD_LIGHT, 0.45))
    # 顶部图章色块
    rect(img, x + 3, y + 3, max(3, w // 3), 3, accent)
    px(img, x + 3, y + 3, mix(accent, WHITE, 0.5))
    for i in range(lines):
        yy = y + 9 + i * 4
        if yy < y + h - 2:
            hline(img, x + 3, x + w - 4 - (i % 2) * 3, yy, mix(base, INK, 0.32))
    if tab:
        rrect(img, x + w // 2 - 2, y - 4, 5, 5, 1, outline)
        rect(img, x + w // 2 - 1, y - 3, 3, 2, GOLD)
        px(img, x + w // 2 - 1, y - 3, GOLD_HI)


def ground_arrow(img, cx, cy, direction="up", size=8, color=_c("#E7C27A"), dark=_c("#8A6B48")):
    """地面嵌入的小箭头标记（暖金/深色），用于出口/方向提示（无文字）。"""
    pass


def tree(img, cx, base_y, height=200, crown=70, seed=1, leaf_cols=None, trunk_cols=None, shadow=True, planter=None):
    """阔叶小树：树干枝桠 + 团簇树冠（多层绿 + 受光高光 + 暗部），可带树池。"""
    leaf_cols = leaf_cols or dict(deep=_c("#2F5240"), dark=_c("#3F6A4A"), mid=_c("#5B8552"), light=_c("#7FA55E"), hi=_c("#A9C57A"), warm=_c("#D2C477"))
    trunk_cols = trunk_cols or dict(base=_c("#6E4B33"), mid=_c("#8C6242"), light=_c("#B18457"), deep=_c("#4A3125"))
    rng = random.Random(seed)
    top_y = base_y - height
    if shadow:
        shadow_ellipse(img, cx, base_y + 2, crown + 14, 12, 76)
    # 树干
    tw = max(10, int(height * 0.085))
    tw = min(tw, 18)
    trunk_h = int(height * 0.48)
    poly(img, [(cx - tw // 2 - 3, base_y), (cx - tw // 2 + 1, base_y - trunk_h), (cx + tw // 2 - 1, base_y - trunk_h), (cx + tw // 2 + 3, base_y)], INK)
    poly(img, [(cx - tw // 2, base_y - 2), (cx - tw // 2 + 3, base_y - trunk_h + 2), (cx + tw // 2 - 3, base_y - trunk_h + 2), (cx + tw // 2, base_y - 2)], trunk_cols["base"])
    rect(img, cx - tw // 2 + 1, base_y - trunk_h + 4, max(2, tw // 4), trunk_h - 10, trunk_cols["mid"])
    rect(img, cx - tw // 2 + 1, base_y - trunk_h + 8, 2, trunk_h - 18, trunk_cols["light"])
    rect(img, cx + tw // 2 - 3, base_y - trunk_h + 6, 2, trunk_h - 10, trunk_cols["deep"])
    for _ in range(max(2, trunk_h // 26)):
        gy = rng.randint(base_y - trunk_h + 8, base_y - 8)
        pixel_line(img, cx - 2, gy, cx + 1, gy + rng.randint(1, 3), trunk_cols["deep"])
    # 枝桠
    for (dx, dy, tx, ty) in ((-tw // 2, -trunk_h + 10, -crown * 0.45, -crown * 0.72), (tw // 2, -trunk_h + 14, crown * 0.42, -crown * 0.68),
                              (0, -trunk_h + 2, -crown * 0.12, -crown * 0.9)):
        pixel_line(img, cx + dx, base_y + dy, cx + tx, base_y + ty, INK, thick=3)
        pixel_line(img, cx + dx, base_y + dy, cx + tx, base_y + ty, trunk_cols["base"], thick=1)
    # 树冠（先墨轮廓，再分层填色）
    ccy = top_y + crown * 0.42 + 6
    blobs = [(-0.55, 0.05, 0.56), (0.52, 0.02, 0.54), (0.0, -0.28, 0.62), (-0.28, -0.2, 0.48), (0.34, -0.22, 0.46),
             (-0.62, 0.3, 0.38), (0.64, 0.3, 0.36), (0.05, 0.28, 0.46), (-0.1, -0.52, 0.4)]
    all_blobs = []
    for (ox, oy, rr) in blobs:
        bx = cx + int(ox * crown)
        by = int(ccy + oy * crown)
        r = int(rr * crown)
        all_blobs.append((bx, by, r, ox, oy, rr))
    # 墨轮廓
    for (bx, by, r, *_rest) in all_blobs:
        ellipse(img, bx, by, r + 3, int(r * 0.86) + 3, INK)
    # 底层深绿
    for (bx, by, r, *_rest) in all_blobs:
        ellipse(img, bx, by, r, int(r * 0.86), leaf_cols["dark"])
    # 各团簇上/左亮面
    for (bx, by, r, ox, oy, rr) in all_blobs:
        ix = bx - int(r * 0.16) - int(ox * crown * 0.06)
        iy = by - int(r * 0.2)
        ellipse(img, ix, iy, int(r * 0.74), int(r * 0.6), leaf_cols["mid"])
        ellipse(img, ix - int(r * 0.12), iy - int(r * 0.12), int(r * 0.48), int(r * 0.36), leaf_cols["light"])
        ellipse(img, ix - int(r * 0.22), iy - int(r * 0.2), int(r * 0.24), int(r * 0.17), leaf_cols["hi"])
    # 暗部团（右下）
    for (bx, by, r, ox, oy, rr) in all_blobs:
        if ox >= -0.2:
            ellipse(img, bx + int(r * 0.26), by + int(r * 0.3), int(r * 0.5), int(r * 0.32), leaf_cols["deep"])
    # 叶片点彩（打破圆形轮廓）
    for _ in range(int(crown * 2.4)):
        ang = rng.random() * math.tau
        rad = rng.random() ** 0.5
        lx = int(cx + math.cos(ang) * crown * 1.12 * rad)
        ly = int(ccy + math.sin(ang) * crown * 0.8 * rad)
        # 只画在已有树冠范围内（有墨/绿像素处）
        col = rng.choice([leaf_cols["light"], leaf_cols["hi"], leaf_cols["warm"], leaf_cols["dark"], leaf_cols["mid"]])
        if 0 <= lx < img.width and 0 <= ly < img.height:
            cur = img.getpixel((lx, ly))
            if cur[3] > 200 and cur[:3] in [leaf_cols[k][:3] for k in ("deep", "dark", "mid", "light", "hi", "warm")]:
                px(img, lx, ly, col)
                if rng.random() < 0.45:
                    px(img, lx + 1, ly, col)
        # 外缘小叶片
        if rng.random() < 0.45:
            px(img, lx, ly - 1, leaf_cols["light"])
    # 左上受光暖边（傍晚/日照感）
    dither_region(img, cx - int(crown * 1.05), int(ccy - crown * 0.78), int(crown * 0.7), int(crown * 0.6), leaf_cols["hi"], alpha_val=70, density=0.26)
    if planter:
        pw = planter if isinstance(planter, int) else int(crown * 0.85)
        py = base_y + 2
        rrect(img, cx - pw // 2 - 3, py - 12, pw + 6, 20, 5, INK)
        rrect(img, cx - pw // 2, py - 9, pw, 14, 3, _c("#8F8A7A"))
        rrect(img, cx - pw // 2 + 2, py - 8, pw - 4, 4, 2, _c("#B5AE99"))
        rrect(img, cx - pw // 2 + 3, py, pw - 6, 5, 2, _c("#6B6E64"))
        for k in range(5):
            px(img, cx - pw // 2 + 8 + k * (pw - 16) // 4, py - 5, _c("#C9C2AC"))


def cat_sleeper(img, cx, base_y, scale=1.0, body=_c("#E7A45C"), dark=_c("#B8753D"), light=_c("#F8CF96"), outline=INK):
    """店门口打盹的橘猫（面向右）。"""
    s = scale
    # 尾巴
    for t in range(0, 9):
        px(img, cx + int((-14 - t * 1.2) * s), base_y - int((4 + math.sin(t * 0.5) * 3) * s), outline)
    for t in range(0, 9):
        px(img, cx + int((-14 - t * 1.2) * s), base_y - int((5 + math.sin(t * 0.5) * 3) * s), dark)
        px(img, cx + int((-14 - t * 1.2) * s), base_y - int((6 + math.sin(t * 0.5) * 3) * s), body)
    # 身体
    ellipse(img, cx, base_y - int(6 * s), int(16 * s), int(9 * s), outline)
    ellipse(img, cx, base_y - int(7 * s), int(14 * s), int(7 * s), body)
    ellipse(img, cx - int(3 * s), base_y - int(10 * s), int(9 * s), int(4 * s), light)
    # 斑纹
    for dx in (-7, -2, 3):
        pixel_line(img, cx + int(dx * s), base_y - int(12 * s), cx + int((dx + 1) * s), base_y - int(8 * s), dark)
    # 头
    ellipse(img, cx + int(12 * s), base_y - int(10 * s), int(8 * s), int(7 * s), outline)
    ellipse(img, cx + int(12 * s), base_y - int(10 * s), int(6 * s), int(5 * s), body)
    # 耳
    poly(img, [(cx + int(6 * s), base_y - int(14 * s)), (cx + int(7 * s), base_y - int(20 * s)), (cx + int(11 * s), base_y - int(16 * s))], outline)
    poly(img, [(cx + int(8 * s), base_y - int(15 * s)), (cx + int(8 * s), base_y - int(18 * s)), (cx + int(10 * s), base_y - int(16 * s))], light)
    poly(img, [(cx + int(15 * s), base_y - int(15 * s)), (cx + int(18 * s), base_y - int(19 * s)), (cx + int(19 * s), base_y - int(13 * s))], outline)
    poly(img, [(cx + int(16 * s), base_y - int(15 * s)), (cx + int(18 * s), base_y - int(17 * s)), (cx + int(18 * s), base_y - int(14 * s))], light)
    # 闭眼 + 鼻 + 胡须
    hline(img, cx + int(10 * s), cx + int(12 * s), base_y - int(10 * s), outline)
    hline(img, cx + int(15 * s), cx + int(17 * s), base_y - int(10 * s), outline)
    px(img, cx + int(13 * s), base_y - int(8 * s), _c("#C96A5A"))
    px(img, cx + int(21 * s), base_y - int(8 * s), light)
    px(img, cx + int(22 * s), base_y - int(9 * s), light)
    # 前爪
    ellipse(img, cx + int(6 * s), base_y - int(2 * s), int(5 * s), int(2 * s), outline)
    ellipse(img, cx + int(6 * s), base_y - int(3 * s), int(4 * s), int(2 * s), light)


def bike(img, cx, base_y, scale=1.0, frame_col=_c("#3F7A78"), outline=INK, basket=True):
    """老式二八大杠/通勤自行车（侧面，朝右）。"""
    s = scale
    r = int(16 * s)
    wx1, wx2 = cx - int(22 * s), cx + int(24 * s)
    wy = base_y - r
    # 车轮（外胎墨线 + 内圈 + 辐条）
    for wx in (wx1, wx2):
        ellipse(img, wx, wy, r + 2, r + 2, outline)
        ellipse(img, wx, wy, r, r, _c("#3E4C4A"))
        ellipse(img, wx, wy, r - 3, r - 3, _c("#8A9790"))
        ellipse(img, wx, wy, r - 5, r - 5, _c("#46585A"))
        for k in range(8):
            a = k * math.pi / 4 + 0.2
            pixel_line(img, wx, wy, int(wx + math.cos(a) * (r - 6)), int(wy + math.sin(a) * (r - 6)), _c("#C9D2C4"))
        ellipse(img, wx, wy, 2, 2, outline)
        px(img, wx, wy, GOLD)
        px(img, wx - 1, wy - 1, GOLD_HI)
    # 车架（墨描边 + 彩色管）
    tubes = [
        ((wx1, wy), (cx - int(8 * s), base_y - int(38 * s))),
        ((cx - int(8 * s), base_y - int(38 * s)), (wx2 - int(6 * s), wy - int(2 * s))),
        ((wx1, wy), (cx - int(2 * s), wy + int(1 * s))),
        ((cx - int(2 * s), wy + int(1 * s)), (cx - int(8 * s), base_y - int(38 * s))),
        ((cx - int(8 * s), base_y - int(38 * s)), (cx + int(6 * s), base_y - int(44 * s))),
        ((wx2, wy), (cx + int(4 * s), base_y - int(46 * s))),
    ]
    for (a, b) in tubes:
        pixel_line(img, a[0], a[1], b[0], b[1], outline, thick=3)
    for (a, b) in tubes:
        pixel_line(img, a[0], a[1], b[0], b[1], frame_col, thick=1)
    # 车把
    pixel_line(img, cx + int(4 * s), base_y - int(46 * s), cx + int(10 * s), base_y - int(54 * s), outline, thick=3)
    pixel_line(img, cx + int(4 * s), base_y - int(46 * s), cx + int(10 * s), base_y - int(54 * s), _c("#8A9790"), thick=1)
    pixel_line(img, cx + int(10 * s), base_y - int(54 * s), cx + int(20 * s), base_y - int(53 * s), outline, thick=3)
    pixel_line(img, cx + int(10 * s), base_y - int(54 * s), cx + int(19 * s), base_y - int(53 * s), _c("#6E4B33"), thick=1)
    # 车座
    rrect(img, cx - int(18 * s), base_y - int(46 * s), int(16 * s), int(6 * s), 2, outline)
    rrect(img, cx - int(16 * s), base_y - int(45 * s), int(12 * s), int(3 * s), 1, _c("#7B4C31"))
    rect(img, cx - int(13 * s), base_y - int(45 * s), int(6 * s), 1, _c("#B47E4D"))
    # 链罩
    ellipse(img, cx - int(2 * s), wy + int(1 * s), int(10 * s), int(5 * s), outline)
    ellipse(img, cx - int(2 * s), wy + int(1 * s), int(8 * s), int(3 * s), _c("#5C9A93"))
    ellipse(img, cx - int(4 * s), wy, int(4 * s), int(1 * s), _c("#9AD6CB"))
    # 前车筐（藤编 + 青菜/花）
    if basket:
        bx, by = cx + int(12 * s), base_y - int(58 * s)
        rrect(img, bx, by, int(24 * s), int(15 * s), 3, outline)
        rrect(img, bx + 2, by + 2, int(20 * s), int(11 * s), 2, _c("#C9925A"))
        for k in range(3):
            hline(img, bx + 3, bx + int(20 * s), by + 4 + k * 3, _c("#8B5E39"))
            hline(img, bx + 4, bx + int(19 * s), by + 5 + k * 3, _c("#E4B57E"))
        ellipse(img, bx + int(8 * s), by - 2, int(5 * s), int(4 * s), _c("#7FA665"))
        ellipse(img, bx + int(15 * s), by - 3, int(5 * s), int(4 * s), _c("#6D925D"))
        px(img, bx + int(8 * s), by - 5, _c("#C9DD9A"))
        px(img, bx + int(16 * s), by - 6, _c("#FFE08A"))
        px(img, bx + int(17 * s), by - 6, _c("#F6B09A"))
    # 挡泥板/撑脚
    pixel_line(img, cx + int(10 * s), wy + int(8 * s), cx + int(15 * s), base_y - 2, outline, thick=2)
    return (wx1, wx2, wy)


def produce_basket(img, cx, base_y, kind="greens", scale=1.0, outline=INK):
    """竹筐/簸箕装农产品（市场摊位用）。kind: greens / tomatoes / carrots / eggplant / apples / oranges / bananas / grapes / pears / mushrooms / dates / peanuts / rice / millet / soy / corn / chilies / garlic / sauce / tofu / eggs / meat / sausages / fish / household 等。"""
    s = scale
    # 通用竹筐
    rw, rh = int(30 * s), int(14 * s)
    # 商品堆（先画，被筐沿遮住底部）
    if kind in ("greens", "cabbage", "radish"):
        cols = [_c("#7FA665"), _c("#A6C57F"), _c("#5E8558"), _c("#8DB070"), _c("#B2CF8C")]
        for i in range(7):
            gx = cx - int(22 * s) + i * int(7 * s)
            gy = base_y - int(15 * s) - (i % 2) * int(4 * s)
            ellipse(img, gx, gy, int(8 * s), int(7 * s), outline)
            ellipse(img, gx, gy, int(7 * s), int(6 * s), cols[i % len(cols)])
            ellipse(img, gx - int(2 * s), gy - int(2 * s), int(4 * s), int(3 * s), _c("#C9DD9A"))
            px(img, gx + int(2 * s), gy + int(2 * s), _c("#456A48"))
            pixel_line(img, gx, gy - int(4 * s), gx + int(2 * s), gy - int(9 * s), _c("#456A48"))
        if kind == "cabbage":
            for i in range(3):
                gx = cx - int(16 * s) + i * int(16 * s)
                ellipse(img, gx, base_y - int(16 * s), int(11 * s), int(9 * s), outline)
                ellipse(img, gx, base_y - int(16 * s), int(9 * s), int(8 * s), _c("#A6C57F"))
                ellipse(img, gx - int(2 * s), base_y - int(18 * s), int(5 * s), int(4 * s), _c("#D5E6A8"))
                px(img, gx + int(3 * s), base_y - int(12 * s), _c("#50744C"))
        if kind == "radish":
            for i in range(5):
                gx = cx - int(20 * s) + i * int(10 * s)
                ellipse(img, gx, base_y - int(14 * s), int(6 * s), int(5 * s), outline)
                ellipse(img, gx, base_y - int(14 * s), int(5 * s), int(4 * s), _c("#FFF1D6"))
                pixel_line(img, gx, base_y - int(17 * s), gx + int(2 * s), base_y - int(25 * s), _c("#5E8558"))
                px(img, gx + int(2 * s), base_y - int(25 * s), _c("#A6C57F"))
    elif kind == "tomatoes":
        for i in range(7):
            gx = cx - int(22 * s) + i * int(7 * s)
            gy = base_y - int(15 * s) - (i % 2) * int(4 * s)
            ellipse(img, gx, gy, int(7 * s), int(6 * s), outline)
            ellipse(img, gx, gy, int(6 * s), int(5 * s), _c("#E2634A") if i % 3 else _c("#F08B4A"))
            ellipse(img, gx - int(2 * s), gy - int(2 * s), int(3 * s), int(2 * s), _c("#FFB59A"))
            px(img, gx, gy - int(5 * s), _c("#50744C"))
    elif kind == "carrots":
        for i in range(6):
            gx = cx - int(22 * s) + i * int(8 * s)
            gy = base_y - int(13 * s)
            poly(img, [(gx - int(3 * s), gy - int(1 * s)), (gx + int(4 * s), gy - int(5 * s)), (gx + int(9 * s), gy - int(18 * s)), (gx + int(3 * s), gy - int(4 * s))], outline)
            poly(img, [(gx - int(1 * s), gy - int(2 * s)), (gx + int(4 * s), gy - int(5 * s)), (gx + int(8 * s), gy - int(17 * s)), (gx + int(3 * s), gy - int(5 * s))], _c("#EE8F3F"))
            px(img, gx + int(5 * s), gy - int(12 * s), _c("#FFC17A"))
            pixel_line(img, gx + int(7 * s), gy - int(17 * s), gx + int(10 * s), gy - int(23 * s), _c("#50744C"))
    elif kind == "eggplant":
        for i in range(5):
            gx = cx - int(20 * s) + i * int(9 * s)
            gy = base_y - int(15 * s) - (i % 2) * int(3 * s)
            ellipse(img, gx, gy, int(7 * s), int(8 * s), outline)
            ellipse(img, gx, gy, int(6 * s), int(7 * s), _c("#6B4C84"))
            ellipse(img, gx - int(2 * s), gy - int(2 * s), int(3 * s), int(4 * s), _c("#A587BC"))
            px(img, gx, gy - int(8 * s), _c("#50744C"))
            px(img, gx + int(2 * s), gy - int(9 * s), _c("#7FA665"))
    elif kind in ("apples", "pears", "oranges", "peaches", "persimmons"):
        cols = {
            "apples": (_c("#D85C49"), _c("#E8765D"), _c("#F2A04B")),
            "pears": (_c("#C9C86A"), _c("#E0D982"), _c("#A8B85A")),
            "oranges": (_c("#EE983F"), _c("#F6B255"), _c("#E27D32")),
            "peaches": (_c("#F2A28E"), _c("#F8BFA5"), _c("#E57F7E")),
            "persimmons": (_c("#E58A36"), _c("#F3AC52"), _c("#D06E2A")),
        }[kind]
        for i in range(8):
            gx = cx - int(23 * s) + i * int(7 * s)
            gy = base_y - int(15 * s) - (i % 2) * int(5 * s)
            c = cols[i % len(cols)]
            ellipse(img, gx, gy, int(7 * s), int(6 * s), outline)
            ellipse(img, gx, gy, int(6 * s), int(5 * s), c)
            ellipse(img, gx - int(2 * s), gy - int(2 * s), int(3 * s), int(2 * s), mix(c, WHITE, 0.45))
            px(img, gx + int(2 * s), gy + int(2 * s), mix(c, INK, 0.35))
            if kind != "oranges":
                px(img, gx + int(1 * s), gy - int(5 * s), _c("#50744C"))
                px(img, gx + int(2 * s), gy - int(6 * s), _c("#7FA665"))
    elif kind == "bananas":
        for k in range(4):
            off = k * int(3 * s)
            for i in range(14):
                a = i / 13.0
                gx = cx - int(24 * s) + i * int(3.6 * s)
                gy = base_y - int(22 * s) + int(math.sin(a * math.pi) * 8 * s) + off
                ellipse(img, gx, gy, int(3 * s) + 1, int(3 * s) + 1, outline)
                ellipse(img, gx, gy, int(3 * s), int(3 * s), _c("#F2CE5B") if k % 2 == 0 else _c("#E8B84A"))
                if a < 0.2:
                    px(img, gx, gy - 2, _c("#8B5E39"))
            ellipse(img, cx - int(26 * s), base_y - int(17 * s), int(4 * s), int(4 * s), outline)
            ellipse(img, cx - int(26 * s), base_y - int(17 * s), int(2 * s), int(2 * s), _c("#7A5A3E"))
    elif kind == "grapes":
        for row in range(3):
            for col in range(4 - row):
                gx = cx - int(16 * s) + col * int(8 * s) + row * int(4 * s)
                gy = base_y - int(20 * s) + row * int(7 * s)
                ellipse(img, gx, gy, int(5 * s), int(5 * s), outline)
                ellipse(img, gx, gy, int(4 * s), int(4 * s), _c("#7B5A9E") if (col + row) % 2 else _c("#9470B5"))
                px(img, gx - int(1 * s), gy - int(2 * s), _c("#CDB4E0"))
    elif kind in ("mushrooms", "dates", "peanuts", "wolfberry", "fungus"):
        cols = {
            "mushrooms": (_c("#B88A5A"), _c("#D8B085"), _c("#8B5E39")),
            "dates": (_c("#B54B3D"), _c("#D66A55"), _c("#8A352D")),
            "peanuts": (_c("#D9B98A"), _c("#F0D5AA"), _c("#B08C5E")),
            "wolfberry": (_c("#D85C49"), _c("#F08A6A"), _c("#A83D33")),
            "fungus": (_c("#4E4A48"), _c("#6E6864"), _c("#353231")),
        }[kind]
        rng = random.Random(len(kind) * 13)
        for i in range(18):
            gx = cx - int(22 * s) + rng.randint(0, int(44 * s))
            gy = base_y - int(12 * s) - rng.randint(0, int(15 * s))
            rw_ = {"mushrooms": 6, "dates": 4, "peanuts": 5, "wolfberry": 3, "fungus": 7}[kind]
            ellipse(img, gx, gy, int(rw_ * s) + 1, int(rw_ * 0.7 * s) + 1, outline)
            ellipse(img, gx, gy, int(rw_ * s), int(rw_ * 0.7 * s), cols[i % len(cols)])
            if kind == "mushrooms":
                ellipse(img, gx - int(1 * s), gy - int(1 * s), int(3 * s), int(2 * s), _c("#F0D5AA"))
                rect(img, gx, gy + int(2 * s), max(1, int(2 * s)), max(1, int(3 * s)), _c("#F2E3C4"))
            elif kind == "peanuts":
                px(img, gx - int(1 * s), gy - int(1 * s), _c("#FFF1D6"))
                px(img, gx + int(2 * s), gy, _c("#A0784E"))
            elif kind == "dates":
                px(img, gx - int(1 * s), gy - int(1 * s), _c("#F2A58A"))
    elif kind in ("rice", "millet", "soy", "flour", "cornmeal", "redbean"):
        # 敞口麻袋装粮食
        cols = {"rice": (_c("#FFF6E2"), _c("#EADCC0"), _c("#CDBB9A")),
                "millet": (_c("#F2C85B"), _c("#E0AE3F"), _c("#B88A2E")),
                "soy": (_c("#E6C56A"), _c("#CFA84A"), _c("#A8863A")),
                "flour": (_c("#FFF8EC"), _c("#F0E4CE"), _c("#D3C3A6")),
                "cornmeal": (_c("#F5D36B"), _c("#E5B94C"), _c("#C29A34")),
                "redbean": (_c("#B44A3B"), _c("#94382E"), _c("#742A24"))}[kind]
        # 袋身
        poly(img, [(cx - int(28 * s), base_y), (cx - int(24 * s), base_y - int(28 * s)), (cx + int(24 * s), base_y - int(28 * s)), (cx + int(28 * s), base_y)], outline)
        poly(img, [(cx - int(26 * s), base_y - 2), (cx - int(22 * s), base_y - int(26 * s)), (cx + int(22 * s), base_y - int(26 * s)), (cx + int(26 * s), base_y - 2)], _c("#E4D2AC"))
        rect(img, cx - int(22 * s), base_y - int(24 * s), int(12 * s), int(20 * s), _c("#F6E9CB"))
        rect(img, cx + int(11 * s), base_y - int(24 * s), int(9 * s), int(20 * s), _c("#C9B489"))
        # 袋口翻边 + 粮堆
        poly(img, [(cx - int(25 * s), base_y - int(26 * s)), (cx - int(22 * s), base_y - int(34 * s)), (cx + int(22 * s), base_y - int(34 * s)), (cx + int(25 * s), base_y - int(26 * s))], outline)
        poly(img, [(cx - int(22 * s), base_y - int(28 * s)), (cx - int(20 * s), base_y - int(33 * s)), (cx + int(20 * s), base_y - int(33 * s)), (cx + int(22 * s), base_y - int(28 * s))], _c("#C9AA7C"))
        ellipse(img, cx, base_y - int(30 * s), int(20 * s), int(8 * s), outline)
        ellipse(img, cx, base_y - int(30 * s), int(18 * s), int(6 * s), cols[0])
        ellipse(img, cx - int(4 * s), base_y - int(32 * s), int(10 * s), int(3 * s), cols[1])
        for i in range(10):
            px(img, cx - int(14 * s) + i * int(3 * s), base_y - int(31 * s) + (i * 7) % int(4 * s), cols[1])
            px(img, cx - int(12 * s) + i * int(3 * s), base_y - int(29 * s) + (i * 5) % int(3 * s), cols[2])
        # 袋上补丁 / 红印
        rrect(img, cx - int(8 * s), base_y - int(18 * s), int(16 * s), int(12 * s), 2, _c("#C9A879"))
        rect(img, cx - int(6 * s), base_y - int(16 * s), int(12 * s), int(2 * s), _c("#8B5E39"))
        rect(img, cx - int(3 * s), base_y - int(11 * s), int(6 * s), int(4 * s), BRICK)
        px(img, cx - int(2 * s), base_y - int(10 * s), CREAM)
    elif kind in ("corn", "chilies", "garlic"):
        if kind == "corn":
            for i in range(5):
                gx = cx - int(20 * s) + i * int(10 * s)
                gy = base_y - int(14 * s)
                linear = [(gx - int(3 * s), gy), (gx + int(3 * s), gy), (gx + int(4 * s), gy - int(18 * s)), (gx - int(2 * s), gy - int(18 * s))]
                poly(img, [(gx - int(4 * s), gy + 2), (gx + int(4 * s), gy + 2), (gx + int(5 * s), gy - int(18 * s)), (gx - int(2 * s), gy - int(18 * s))], outline)
                poly(img, [(gx - int(2 * s), gy + 1), (gx + int(3 * s), gy + 1), (gx + int(4 * s), gy - int(17 * s)), (gx - int(1 * s), gy - int(17 * s))], _c("#F2CE5B"))
                for k in range(3):
                    px(img, gx - int(1 * s) + k, gy - int(5 * s) - (i % 2) * 2, _c("#D9A83E"))
                    px(img, gx + k, gy - int(11 * s), _c("#D9A83E"))
                # 玉米叶
                pixel_line(img, gx - int(2 * s), gy - int(4 * s), gx - int(10 * s), gy - int(18 * s), _c("#A6C57F"))
                pixel_line(img, gx + int(2 * s), gy - int(4 * s), gx + int(9 * s), gy - int(15 * s), _c("#7FA665"))
                pixel_line(img, gx + int(2 * s), gy - int(13 * s), gx + int(8 * s), gy - int(23 * s), _c("#5E8558"))
        elif kind == "chilies":
            for i in range(12):
                gx = cx - int(22 * s) + i * int(4 * s)
                gy = base_y - int(16 * s) - (i % 3) * int(3 * s)
                pixel_line(img, gx, gy, gx + int(4 * s), gy + int(12 * s), outline, thick=3)
                pixel_line(img, gx, gy, gx + int(4 * s), gy + int(12 * s), _c("#D84B37") if i % 2 else _c("#E8674A"), thick=1)
                px(img, gx + int(1 * s), gy + int(3 * s), _c("#FF9A72"))
                px(img, gx, gy, _c("#50744C"))
                px(img, gx + 1, gy - 1, _c("#50744C"))
        else:
            # 蒜辫
            for i in range(7):
                gx = cx - int(20 * s) + i * int(7 * s)
                gy = base_y - int(15 * s) - (i % 2) * int(4 * s)
                ellipse(img, gx, gy, int(6 * s), int(6 * s), outline)
                ellipse(img, gx, gy, int(5 * s), int(5 * s), _c("#FFF2DC"))
                ellipse(img, gx - int(1 * s), gy - int(2 * s), int(2 * s), int(2 * s), WHITE)
                px(img, gx + int(2 * s), gy + int(2 * s), _c("#D3B482"))
                px(img, gx, gy - int(6 * s), _c("#B58A62"))
    elif kind in ("sauce", "oil", "vinegar", "soy_sauce"):
        # 一排玻璃瓶/陶罐（酱醋油）
        cols = {"sauce": (_c("#8E3F32"), _c("#C96A4E"), _c("#E7B27A")),
                "oil": (_c("#D9A03C"), _c("#F2C55E"), _c("#FFF0B5")),
                "vinegar": (_c("#4E3A32"), _c("#7A5542"), _c("#D9A86B")),
                "soy_sauce": (_c("#3A2D2A"), _c("#5E453A"), _c("#E0B36C"))}[kind]
        for i in range(6):
            gx = cx - int(21 * s) + i * int(9 * s)
            gy = base_y - int(8 * s)
            # 瓶身
            rrect(img, gx - int(4 * s), gy - int(17 * s), int(9 * s), int(19 * s), 3, outline)
            rrect(img, gx - int(3 * s), gy - int(16 * s), int(7 * s), int(17 * s), 2, cols[1])
            rect(img, gx - int(2 * s), gy - int(15 * s), int(2 * s), int(11 * s), cols[2])
            rect(img, gx - int(2 * s), gy - int(6 * s), int(6 * s), int(5 * s), CREAM)
            px(img, gx, gy - int(4 * s), cols[0])
            px(img, gx + 1, gy - int(3 * s), cols[0])
            # 瓶颈 + 盖
            rect(img, gx - int(2 * s), gy - int(21 * s), int(5 * s), int(5 * s), outline)
            rect(img, gx - int(1 * s), gy - int(21 * s), int(3 * s), int(4 * s), cols[0])
            rect(img, gx - int(2 * s), gy - int(23 * s), int(5 * s), int(3 * s), outline)
            rect(img, gx - int(1 * s), gy - int(22 * s), int(3 * s), int(1 * s), GOLD_LIGHT if i % 2 == 0 else BRICK_LIGHT)
        # 前面的小陶罐
        rrect(img, cx - int(12 * s), base_y - int(16 * s), int(22 * s), int(14 * s), 4, outline)
        rrect(img, cx - int(10 * s), base_y - int(14 * s), int(18 * s), int(11 * s), 3, _c("#A8653F"))
        rect(img, cx - int(8 * s), base_y - int(12 * s), int(5 * s), int(7 * s), _c("#D28C5C"))
        rrect(img, cx - int(13 * s), base_y - int(19 * s), int(24 * s), int(5 * s), 2, outline)
        rrect(img, cx - int(11 * s), base_y - int(18 * s), int(20 * s), int(3 * s), 1, _c("#C98B5E"))
    elif kind == "eggs":
        for i in range(8):
            gx = cx - int(20 * s) + i * int(6 * s)
            gy = base_y - int(16 * s) - (i % 2) * int(3 * s)
            ellipse(img, gx, gy, int(5 * s), int(6 * s), outline)
            ellipse(img, gx, gy, int(4 * s), int(5 * s), _c("#F8E7C8"))
            ellipse(img, gx - int(1 * s), gy - int(1 * s), int(2 * s), int(2 * s), WHITE)
            px(img, gx + int(2 * s), gy + int(3 * s), _c("#D3B482"))
    elif kind == "tofu":
        for row in range(2):
            for col in range(3):
                gx = cx - int(18 * s) + col * int(13 * s)
                gy = base_y - int(9 * s) - row * int(11 * s)
                rrect(img, gx - int(1 * s), gy - int(1 * s), int(12 * s), int(10 * s), 1, outline)
                rect(img, gx + int(1 * s), gy + int(1 * s), int(8 * s), int(6 * s), _c("#FFF8E4"))
                rect(img, gx + int(1 * s), gy + int(1 * s), int(8 * s), int(1 * s), WHITE)
                rect(img, gx + int(1 * s), gy + int(5 * s), int(8 * s), int(2 * s), _c("#E8D8B8"))
    elif kind in ("meat", "pork", "ribs"):
        # 案板上的鲜肉块 / 排骨
        rrect(img, cx - int(26 * s), base_y - int(14 * s), int(52 * s), int(14 * s), 4, outline)
        rrect(img, cx - int(24 * s), base_y - int(12 * s), int(48 * s), int(10 * s), 3, _c("#E4C08C"))
        rect(img, cx - int(21 * s), base_y - int(11 * s), int(30 * s), int(2 * s), _c("#F8DEB0"))
        # 肉块
        poly(img, [(cx - int(22 * s), base_y - int(12 * s)), (cx - int(16 * s), base_y - int(26 * s)), (cx + int(2 * s), base_y - int(28 * s)), (cx + int(10 * s), base_y - int(14 * s))], outline)
        poly(img, [(cx - int(19 * s), base_y - int(14 * s)), (cx - int(14 * s), base_y - int(24 * s)), (cx + int(1 * s), base_y - int(26 * s)), (cx + int(7 * s), base_y - int(14 * s))], _c("#D96A5A"))
        poly(img, [(cx - int(15 * s), base_y - int(16 * s)), (cx - int(11 * s), base_y - int(23 * s)), (cx - int(1 * s), base_y - int(24 * s)), (cx + int(2 * s), base_y - int(17 * s))], _c("#F2A996"))
        ellipse(img, cx - int(5 * s), base_y - int(20 * s), int(7 * s), int(4 * s), _c("#FBE0D0"))
        pixel_line(img, cx - int(10 * s), base_y - int(22 * s), cx - int(4 * s), base_y - int(20 * s), _c("#F7D2C0"), thick=2)
        # 第二块五花肉
        poly(img, [(cx + int(6 * s), base_y - int(12 * s)), (cx + int(10 * s), base_y - int(22 * s)), (cx + int(24 * s), base_y - int(20 * s)), (cx + int(22 * s), base_y - int(11 * s))], outline)
        poly(img, [(cx + int(8 * s), base_y - int(13 * s)), (cx + int(11 * s), base_y - int(20 * s)), (cx + int(22 * s), base_y - int(18 * s)), (cx + int(20 * s), base_y - int(12 * s))], _c("#E58670"))
        rect(img, cx + int(11 * s), base_y - int(18 * s), int(9 * s), int(2 * s), _c("#FBE0D0"))
        rect(img, cx + int(10 * s), base_y - int(15 * s), int(10 * s), int(2 * s), _c("#F6C7B5"))
        # 小葱/香叶点缀
        pixel_line(img, cx + int(18 * s), base_y - int(21 * s), cx + int(24 * s), base_y - int(27 * s), _c("#50744C"))
        px(img, cx + int(24 * s), base_y - int(28 * s), _c("#A6C57F"))
    elif kind in ("sausages", "cured_meat"):
        # 挂着的香肠/腊肉（由调用方先画挂钩）
        for i in range(4):
            gx = cx - int(18 * s) + i * int(11 * s)
            top = base_y - int(30 * s) + (i % 2) * int(4 * s)
            pixel_line(img, gx, top - int(8 * s), gx, top, _c("#8B5A38"), thick=1)
            for k in range(6):
                yy = top + k * int(4 * s)
                ellipse(img, gx, yy, int(4 * s) + 1, int(5 * s) + 1, outline)
                ellipse(img, gx, yy, int(3 * s), int(4 * s), _c("#B54B3D") if i % 2 == 0 else _c("#C9664A"))
                px(img, gx - int(1 * s), yy - int(2 * s), _c("#F09A7A"))
                px(img, gx + int(1 * s), yy + int(2 * s), _c("#7E322A"))
            px(img, gx, top + int(24 * s), _c("#E8C08A"))
    elif kind == "household":
        # 日杂：搪瓷盆 / 暖水瓶 / 扫把 / 竹篮
        for i, (bx, col, col2) in enumerate(((-20, _c("#D85C49"), _c("#F4A58C")), (-4, _c("#3F8F92"), _c("#8CD2C6")), (12, _c("#E8B654"), _c("#FFE7A8")))):
            gx = cx + int(bx * s)
            ellipse(img, gx, base_y - int(12 * s), int(10 * s), int(8 * s), outline)
            ellipse(img, gx, base_y - int(12 * s), int(8 * s), int(6 * s), col)
            ellipse(img, gx - int(2 * s), base_y - int(14 * s), int(5 * s), int(3 * s), col2)
            ellipse(img, gx, base_y - int(12 * s), int(5 * s), int(3 * s), _c("#F6E9CB"))
            px(img, gx - int(3 * s), base_y - int(14 * s), WHITE)
        # 暖水瓶
        tx = cx + int(26 * s)
        rrect(img, tx - int(6 * s), base_y - int(38 * s), int(14 * s), int(30 * s), 4, outline)
        rrect(img, tx - int(4 * s), base_y - int(36 * s), int(10 * s), int(26 * s), 3, _c("#C9664A"))
        rect(img, tx - int(2 * s), base_y - int(33 * s), int(3 * s), int(16 * s), _c("#F2A58C"))
        rect(img, tx - int(4 * s), base_y - int(26 * s), int(10 * s), int(4 * s), _c("#F6E3BE"))
        px(img, tx, base_y - int(25 * s), _c("#5E8558"))
        rrect(img, tx - int(5 * s), base_y - int(43 * s), int(12 * s), int(6 * s), 2, outline)
        rrect(img, tx - int(3 * s), base_y - int(42 * s), int(8 * s), int(4 * s), 1, _c("#D9C9A0"))
        rect(img, tx - int(1 * s), base_y - int(46 * s), int(4 * s), int(4 * s), outline)
        # 扫把
        bxx = cx - int(40 * s)
        pixel_line(img, bxx + int(4 * s), base_y - int(44 * s), bxx, base_y - int(4 * s), outline, thick=3)
        pixel_line(img, bxx + int(4 * s), base_y - int(44 * s), bxx, base_y - int(4 * s), _c("#C9925A"), thick=1)
        poly(img, [(bxx - int(4 * s), base_y - int(2 * s)), (bxx + int(6 * s), base_y - int(2 * s)), (bxx + int(2 * s), base_y - int(18 * s)), (bxx - int(1 * s), base_y - int(18 * s))], outline)
        poly(img, [(bxx - int(2 * s), base_y - int(4 * s)), (bxx + int(4 * s), base_y - int(4 * s)), (bxx + int(1 * s), base_y - int(17 * s)), (bxx, base_y - int(17 * s))], _c("#D9B36A"))
        for k in range(3):
            px(img, bxx - int(2 * s) + k * 2, base_y - int(7 * s), _c("#8B5E39"))
    else:
        # 默认：绿叶菜
        for i in range(6):
            gx = cx - int(18 * s) + i * int(7 * s)
            ellipse(img, gx, base_y - int(15 * s), int(7 * s), int(6 * s), outline)
            ellipse(img, gx, base_y - int(15 * s), int(6 * s), int(5 * s), _c("#7FA665"))
            px(img, gx - 2, base_y - int(17 * s), _c("#C9DD9A"))
    # 竹筐前壁
    rrect(img, cx - rw - 2, base_y - int(8 * s), rw * 2 + 4, rh + 8, 4, outline)
    rrect(img, cx - rw, base_y - int(7 * s), rw * 2, rh + 3, 3, _c("#B8834E"))
    rect(img, cx - rw + 3, base_y - int(6 * s), rw * 2 - 8, 3, _c("#E7B678"))
    for k in range(int(5 * s)):
        hline(img, cx - rw + 4 + k, cx + rw - 4 - k, base_y - int(1 * s) + k * 2, _c("#8B5C35"))
        hline(img, cx - rw + 5 + k, cx + rw - 5 - k, base_y + k * 2, _c("#D4A26A"))
    rrect(img, cx - rw - 2, base_y - int(3 * s), rw * 2 + 4, 7, 3, outline)
    rrect(img, cx - rw, base_y - int(1 * s), rw * 2, 3, 1, _c("#9C6B3D"))
    # 筐沿受光
    rect(img, cx - rw + 2, base_y - int(8 * s), rw * 2 - 4, 2, _c("#F2C991"))
    px(img, cx - rw + 3, base_y - int(8 * s), WHITE)
