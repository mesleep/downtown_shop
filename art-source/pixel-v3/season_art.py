"""season_art.py — TASK-010B 季节视觉素材（pixel-v3）。

程序化原创绘制：4 张 128×64 透明底季节地面/植被覆盖 patch + 7 枚小尺寸透明底粒子。
沿用 pixel-v1 的调色板（palette.py）与硬边像素风格：深青墨描边、暖色高光、无抗锯齿、无外部字体/图片/联网。
本模块只负责画，不读写 assets；由 generate_seasons.py 负责落盘 / 预览 / meta / manifest / 校验。
"""
from __future__ import annotations

import math
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ side effects in pixel-v1 / pixel-v3

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
V1 = HERE.parent / "pixel-v1"
if str(V1) not in sys.path:
    sys.path.insert(0, str(V1))

from palette import *  # noqa: F401,F403,E402
from pixelkit import outlined  # noqa: F401,E402


# ---------------------------------------------------------------------------
# 颜色 / 低层绘制基础
# ---------------------------------------------------------------------------

def C(h: str, a: int = 255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def _rgba(c, a):
    return (c[0], c[1], c[2], a)


# 季节小物描边色（与 pixel-v1 ink #263638 同族；植物/花瓣/雪堆略微偏色以融入暖色场景）
OUT_INK = C("#263638")
OUT_LEAF = C("#2A4536")
OUT_WARM = C("#3E2B22")
OUT_ROSE = C("#5E3D46")
OUT_COOL = C("#3A545C")
OUT_DRY = C("#4A3A2A")

# 常用派生色（仍在 pixel-v1 色系内）
LEAF_DEEP2 = C("#2F4A39")
LEAF_TIP = C("#E8F3C4")
SNOW_BASE = C("#FFF9EC")
SNOW_HI = C("#FFFFFF")
SNOW_SHADE = C("#DCEBE7")
SNOW_SHADE2 = C("#B4DADF")
SNOW_DEEP = C("#8CBFCA")
SNOW_OUT = C("#4B6B74")

PINK_PAL = dict(
    main=PINK_HI, light=C("#FFF3EE"), shade=PINK, deep=ROSE,
    center=GOLD_LIGHT, center_hi=GOLD_HI, center_dark=GOLD_MID, outline=OUT_ROSE,
)
GOLD_PAL = dict(
    main=GOLD_LIGHT, light=GOLD_HI, shade=GOLD, deep=GOLD_MID,
    center=ORANGE, center_hi=GOLD_HI, center_dark=BRICK_MID, outline=OUT_WARM,
)
WHITE_PAL = dict(
    main=CREAM, light=WHITE, shade=CREAM_MID, deep=CREAM_SHADOW,
    center=GOLD, center_hi=GOLD_HI, center_dark=GOLD_DARK, outline=C("#4E5A50"),
)


def new_rgba(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def fill_poly(img, pts, color):
    ImageDraw.Draw(img).polygon([(int(round(x)), int(round(y))) for x, y in pts], fill=color)


def fill_ellipse(img, cx, cy, rx, ry, color):
    ImageDraw.Draw(img).ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=color)


def put_px(img, x, y, color):
    x = int(round(x))
    y = int(round(y))
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), color)


def pLine(img, x0, y0, x1, y1, color, thick=1):
    """Bresenham 像素线；thick=2 画 2px 粗（左上对齐），用于叶脉/小枝。"""
    x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
    dx = abs(x1 - x0)
    sx = 1 if x0 < x1 else -1
    dy = -abs(y1 - y0)
    sy = 1 if y0 < y1 else -1
    err = dx + dy
    while True:
        for ox in range(thick):
            for oy in range(thick):
                put_px(img, x0 + ox, y0 + oy, color)
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0 += sx
        if e2 <= dx:
            err += dx
            y0 += sy


def poly_line(img, pts, color, thick=1):
    for (a, b) in zip(pts, pts[1:]):
        pLine(img, a[0], a[1], b[0], b[1], color, thick)


def soft_ellipse(img, cx, cy, rx, ry, color, alpha):
    """半透明软色斑（单个低 alpha 椭圆层）；用于地面湿影/暖光/薄雪。"""
    if rx <= 0 or ry <= 0:
        return
    lay = new_rgba(img.width, img.height)
    fill_ellipse(lay, cx, cy, rx, ry, _rgba(color, alpha))
    img.alpha_composite(lay)


def speckle(img, rng, cx, cy, rx, ry, color, alpha, n):
    """随机抖动微粒（地面碎屑/薄雪粉/暖光尘），直接写入半透明像素。"""
    for _ in range(n):
        a = rng.random() * math.tau
        r = math.sqrt(rng.random())
        x = int(round(cx + math.cos(a) * rx * r))
        y = int(round(cy + math.sin(a) * ry * r))
        if 1 <= x < img.width - 1 and 1 <= y < img.height - 1:
            cur = img.getpixel((x, y))
            if cur[3] < alpha:
                img.putpixel((x, y), _rgba(color, alpha))


def speckle_rect(img, rng, x0, y0, w, h, color, alpha, n, avoid_edges=2):
    for _ in range(n):
        x = rng.randint(x0 + avoid_edges, x0 + w - 1 - avoid_edges)
        y = rng.randint(y0 + avoid_edges, y0 + h - 1 - avoid_edges)
        cur = img.getpixel((x, y))
        if cur[3] < alpha:
            img.putpixel((x, y), _rgba(color, alpha))


def outline_paste(img, layer, color, t=1):
    """对 layer 的 alpha 轮廓外扩 t px 后整体叠到 img（保留 layer 自身与描边）。"""
    out = outlined(layer, color, t)
    img.alpha_composite(out)


def clear_border(img, t=1):
    """强制四周 t px 透明（确保无矩形硬边/可自然散点覆盖）。"""
    w, h = img.size
    for x in range(w):
        for y in range(t):
            img.putpixel((x, y), (0, 0, 0, 0))
            img.putpixel((x, h - 1 - y), (0, 0, 0, 0))
    for y in range(h):
        for x in range(t):
            img.putpixel((x, y), (0, 0, 0, 0))
            img.putpixel((w - 1 - x, y), (0, 0, 0, 0))


def zero_transparent_rgb(img):
    """透明像素 RGB 归零（避免某些管线预乘/缩放产生黑边）。"""
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                px[x, y] = (0, 0, 0, 0)
    return img


def byer_alpha_rect(img, x0, y0, w, h, color, alpha, density=0.5):
    """有序抖动半透明矩形（避免大面积平涂感）。"""
    for yy in range(max(0, y0), min(img.height, y0 + h)):
        for xx in range(max(0, x0), min(img.width, x0 + w)):
            # 4x4 bayer
            b = ((xx & 3) * 4 + (yy & 3) * 3) % 16
            if b / 16.0 < density:
                cur = img.getpixel((xx, yy))
                if cur[3] < alpha:
                    img.putpixel((xx, yy), _rgba(color, alpha))


# ---------------------------------------------------------------------------
# 草叶 / 三叶草 / 嫩芽 / 花 / 花瓣
# ---------------------------------------------------------------------------

def _blade_curve(x0, y0, x1, y1, bend):
    ctrlx = (x0 + x1) / 2.0 + bend
    ctrly = (y0 + y1) / 2.0

    def pt(t):
        return ((1 - t) ** 2 * x0 + 2 * (1 - t) * t * ctrlx + t * t * x1,
                (1 - t) ** 2 * y0 + 2 * (1 - t) * t * ctrly + t * t * y1)

    return pt


def blade_poly(x0, y0, x1, y1, bend, w0, t0=0.0, t1=1.0, steps=10, taper=0.92):
    pt = _blade_curve(x0, y0, x1, y1, bend)
    ts = [t0 + (t1 - t0) * i / steps for i in range(steps + 1)]
    left, right = [], []
    for t in ts:
        p = pt(t)
        a = pt(max(0.0, t - 0.04))
        b = pt(min(1.0, t + 0.04))
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / L, dx / L
        w = max(0.36, w0 * (1.0 - taper * min(1.0, t)))
        left.append((p[0] + nx * w, p[1] + ny * w))
        right.append((p[0] - nx * w, p[1] - ny * w))
    return left + right[::-1]


def grass_tuft(img, cx, base_y, h, n, rng, spread=11.0, cols=None, outline=OUT_LEAF,
               w0_range=(1.5, 2.4), shadow=True, blade_h_var=(0.55, 1.0)):
    """一丛草：叶片用渐变锥形多边形画在同一 layer，再统一 1px 墨线描边；尖端提亮。"""
    if cols is None:
        cols = [
            (LEAF_DARK, LEAF_MID, LEAF_LIGHT, LEAF_HI),
            (LEAF_DEEP, LEAF_DARK, LEAF, LEAF_LIGHT),
            (LEAF_MID, LEAF, LEAF_LIGHT, LEAF_TIP),
        ]
    if shadow:
        soft_ellipse(img, cx, base_y + 0.5, max(3.0, spread * 0.72), 2.4, LEAF_DEEP, 62)
    lay = new_rgba(img.width, img.height)
    blades = []
    for i in range(n):
        dx = rng.uniform(-spread, spread)
        bh = h * rng.uniform(*blade_h_var)
        x0 = cx + rng.uniform(-2.0, 2.0) + dx * 0.18
        y0 = base_y + rng.uniform(-1.5, 1.5)
        x1 = cx + dx + rng.uniform(-1.2, 1.2)
        y1 = base_y - bh
        bend = (dx * 0.42) + rng.uniform(-3.5, 3.5)
        w0 = rng.uniform(*w0_range) * (0.86 + bh / max(1.0, h) * 0.22)
        dark, mid, light, hi = rng.choice(cols)
        fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0), mid)
        fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, t0=0.0, t1=0.36), dark)
        fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, t0=0.64, t1=1.0), light)
        fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, t0=0.86, t1=1.0), hi)
        blades.append((x0, y0, x1, y1, bend, hi))
    outline_paste(img, lay, outline, 1)
    # 叶面高光 / 尖端亮点（少量，保持像素干净）
    for (x0, y0, x1, y1, bend, hi) in blades:
        pt = _blade_curve(x0, y0, x1, y1, bend)
        for t in (0.58, 0.74):
            p = pt(t)
            put_px(img, p[0] - 0.5, p[1], hi)
    return


def blade_sprig(img, x, base_y, h, rng, cols=None, outline=OUT_LEAF, bend=0.0):
    """单支小草（散点填空用）。"""
    if cols is None:
        cols = (LEAF_DARK, LEAF_MID, LEAF_LIGHT, LEAF_HI)
    dark, mid, light, hi = cols
    lay = new_rgba(img.width, img.height)
    w0 = rng.uniform(1.3, 1.9)
    fill_poly(lay, blade_poly(x, base_y, x + bend, base_y - h, bend * 0.35 + rng.uniform(-1.5, 1.5), w0), mid)
    fill_poly(lay, blade_poly(x, base_y, x + bend, base_y - h, bend * 0.35, w0, t0=0.0, t1=0.4), dark)
    fill_poly(lay, blade_poly(x, base_y, x + bend, base_y - h, bend * 0.35, w0, t0=0.68, t1=1.0), light)
    outline_paste(img, lay, outline, 1)
    put_px(img, x + bend, base_y - h + 1, hi)


def sprout(img, x, y, s=3.2, rng=None, cols=None, outline=OUT_LEAF, flip=1):
    """一对圆嫩叶（新芽）。y 为叶心高度；根在 y+s*1.1。"""
    rng = rng or random.Random(0)
    cols = cols or (LEAF_DARK, LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI)
    dark, mid, light, hi = cols[0], cols[1], cols[2], cols[4]
    lay = new_rgba(img.width, img.height)
    # 茎
    pLine(lay, x, y + s * 0.55, x, y + s * 1.35, dark, 2)
    # 两片叶：一左上一右下（更自然）
    for sgn, dy, sc in ((-1, -0.25, 1.05), (1, 0.12, 0.92)):
        lx = x + sgn * s * 0.92 * flip
        ly = y + dy * s
        rx, ry = s * 1.02 * sc, s * 0.72 * sc
        fill_ellipse(lay, lx, ly + 0.5, rx, ry, LEAF_DARK)
        fill_ellipse(lay, lx - 0.3 * sgn, ly - 0.2, rx - 1.1, ry - 0.9, mid)
        fill_ellipse(lay, lx - 0.5 * sgn, ly - 0.6, rx - 2.1, ry - 1.5, light)
        fill_ellipse(lay, lx - 0.9 * sgn, ly - 1.1, max(1.0, rx - 2.9), max(0.8, ry - 2.0), hi)
    outline_paste(img, lay, outline, 1)
    # 叶脉
    for sgn, dy, sc in ((-1, -0.25, 1.05), (1, 0.12, 0.92)):
        lx = x + sgn * s * 0.92 * flip
        ly = y + dy * s
        pLine(img, lx - sgn * s * 0.2, ly + 1.4, lx - sgn * s * 0.55, ly - 0.5, LEAF_DEEP, 1)
    return


CLOVER_LEAFLET = [
    (-1.04, 0.00), (-0.66, -0.62), (-0.08, -0.92), (0.52, -0.90), (0.94, -0.64), (1.06, -0.36),
    (0.30, 0.00), (1.06, 0.36), (0.94, 0.64), (0.52, 0.90), (-0.08, 0.92), (-0.66, 0.62),
]


def clover(img, cx, cy, s=1.0, rng=None, outline=OUT_INK, tone="summer", four=False):
    """三叶草（four=True 幸运四叶）：心形小叶沿径向排开、叶尖朝外带 V 形缺口。
    每片叶独立画墨线轮廓 / 中绿主面 / 右下冷影 / 左上亮叶 / 主脉与侧脉 / 高光。"""
    rng = rng or random.Random(0)
    if tone == "spring":
        mid, light, hi, shade, vein = LEAF, LEAF_LIGHT, LEAF_HI, LEAF_DARK, C("#456A48")
    else:
        mid, light, hi, shade, vein = LEAF_MID, LEAF, LEAF_LIGHT, LEAF_DEEP, C("#DCEBAE")
    dirs = [(0.0, -1.0), (-0.87, 0.5), (0.87, 0.5)]
    if four:
        dirs.append((0.0, 1.0))
    lay = new_rgba(img.width, img.height)
    # 茎（向下方略弯；四叶时更长）
    top_y = cy + 2.0 * s
    bot_y = cy + (14.0 if four else 12.2) * s
    pLine(lay, cx, top_y, cx - 1.2 * s, cy + 8.0 * s, shade, 3)
    pLine(lay, cx - 1.2 * s, cy + 8.0 * s, cx - 2.4 * s, bot_y, shade, 2)
    k = 4.7 * s
    for (ux, uy) in dirs:
        ocx, ocy = cx + ux * 5.0 * s, cy + uy * 5.0 * s
        pxv, pyv = -uy, ux  # 垂直轴向

        def T(x, y):
            return (ocx + (ux * x + pxv * y) * k, ocy + (uy * x + pyv * y) * k)

        shape = [T(x, y) for (x, y) in CLOVER_LEAFLET]
        outer = [T(x * 1.115, y * 1.115) for (x, y) in CLOVER_LEAFLET]
        fill_poly(lay, outer, outline)
        fill_poly(lay, shape, mid)
        # 右下冷影（缩 0.62 + 世界方向右下偏移）
        sh = [T(x * 0.62, y * 0.62) for (x, y) in CLOVER_LEAFLET]
        sh = [(x + 0.15 * k, y + 0.20 * k) for (x, y) in sh]
        fill_poly(lay, sh, shade)
        # 左上亮叶
        lt = [T(x * 0.44, y * 0.44) for (x, y) in CLOVER_LEAFLET]
        lt = [(x - 0.25 * k, y - 0.30 * k) for (x, y) in lt]
        fill_poly(lay, lt, light)
    # 中心叶柄汇点
    fill_ellipse(lay, cx, cy, 2.3 * s, 2.0 * s, shade)
    outline_paste(img, lay, outline, 1)
    # 叶脉 / 高光（叠在轮廓内）
    for (ux, uy) in dirs:
        ocx, ocy = cx + ux * 5.0 * s, cy + uy * 5.0 * s
        pxv, pyv = -uy, ux

        def T(x, y):
            return (ocx + (ux * x + pxv * y) * k, ocy + (uy * x + pyv * y) * k)

        a = T(-0.90, 0.0)
        b = T(0.26, 0.0)
        pLine(img, a[0], a[1], b[0], b[1], vein, 1)
        for yy in (-0.36, 0.36):
            c = T(-0.12, yy * 0.45)
            d = T(0.48, yy)
            pLine(img, c[0], c[1], d[0], d[1], vein, 1)
        hp = T(-0.24, -0.40)
        put_px(img, hp[0], hp[1], hi)
        hp2 = T(0.30, -0.50)
        put_px(img, hp2[0], hp2[1], hi)
    put_px(img, cx - 1, cy, hi)
    put_px(img, cx - 2.4 * s, bot_y, hi)
    return


def broad_leaf(img, x0, y0, x1, y1, bend, w0, rng, outline=OUT_LEAF, cols=None, vein=True):
    """长椭圆阔叶（车前草/野草），带中脉与侧脉。"""
    cols = cols or (LEAF_DEEP, LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI)
    dark, mid, light, hi, veincol = cols
    lay = new_rgba(img.width, img.height)
    pt = _blade_curve(x0, y0, x1, y1, bend)
    fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, taper=1.0), mid)
    fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, t0=0.0, t1=0.2, taper=1.0), dark)
    fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, t0=0.58, t1=1.0, taper=1.0), light)
    outline_paste(img, lay, outline, 1)
    if vein:
        pLine(img, x0, y0, x1, y1, veincol, 1)
    return


def blossom(img, cx, cy, r=5.0, kind="pink", rng=None, rot=0.0):
    """五瓣小花（春粉 / 夏金 / 白）。outline 合成 + 花瓣高光/花心。"""
    rng = rng or random.Random(0)
    pal = {"pink": PINK_PAL, "gold": GOLD_PAL, "white": WHITE_PAL}[kind]
    lay = new_rgba(img.width, img.height)
    n = 5
    pr = max(1.35, r * 0.54)
    rot = rot + rng.uniform(-0.15, 0.15)
    centers = []
    for i in range(n):
        a = rot + i * math.tau / n - math.pi / 2
        pcx, pcy = cx + math.cos(a) * r * 0.58, cy + math.sin(a) * r * 0.58
        centers.append((pcx, pcy, a))
        fill_ellipse(lay, pcx, pcy, pr, pr, pal["main"])
    cr = max(1.15, r * 0.30)
    fill_ellipse(lay, cx, cy, cr, cr, pal["center"])
    outline_paste(img, lay, pal["outline"], 1)
    # 细节：只在足够大时画阴影/高光，避免小花糊成一团
    if r >= 3.6:
        for (pcx, pcy, a) in centers:
            ox = math.cos(a + 0.85) * pr * 0.36
            oy = math.sin(a + 0.85) * pr * 0.36
            if pr >= 2.6:
                fill_ellipse(img, pcx + ox, pcy + oy, pr * 0.42, pr * 0.42, pal["shade"])
            fill_ellipse(img, pcx - math.cos(a) * pr * 0.32, pcy - math.sin(a) * pr * 0.32 - 0.2,
                         max(0.8, pr * 0.36), max(0.8, pr * 0.32), pal["light"])
            put_px(img, pcx - 0.6, pcy - 0.8, pal["light"])
    fill_ellipse(img, cx, cy, max(0.8, cr * 0.62), max(0.8, cr * 0.62), pal["center_hi"])
    put_px(img, cx, cy + 0.5, pal["center_dark"])
    return


def bud(img, x, y, s=2.4, kind="pink", rng=None):
    rng = rng or random.Random(0)
    pal = {"pink": PINK_PAL, "gold": GOLD_PAL, "white": WHITE_PAL}[kind]
    lay = new_rgba(img.width, img.height)
    # 绿色花萼
    fill_ellipse(lay, x, y + s * 0.9, s * 0.95, s * 0.62, LEAF_DARK)
    fill_ellipse(lay, x - s * 0.25, y + s * 0.8, s * 0.55, s * 0.35, LEAF_MID)
    # 花苞
    fill_ellipse(lay, x, y, s * 0.92, s * 1.18, pal["main"])
    fill_ellipse(lay, x - s * 0.22, y - s * 0.32, s * 0.55, s * 0.72, pal["light"])
    outline_paste(img, lay, pal["outline"], 1)
    put_px(img, x + s * 0.35, y + s * 0.4, pal["shade"])
    put_px(img, x - s * 0.3, y - s * 0.4, WHITE)
    return


def petal_fleck(img, x, y, s=2.6, kind="pink", ang=25.0, rng=None):
    """落地小花瓣（斜放椭圆 + 深色描边 + 高光）。"""
    pal = {"pink": PINK_PAL, "gold": GOLD_PAL, "white": WHITE_PAL}[kind]
    lay = new_rgba(img.width, img.height)
    a = math.radians(ang)
    # 用两段圆叠加成豆状花瓣
    fill_ellipse(lay, x, y, s * 0.92, s * 0.56, pal["main"])
    fill_ellipse(lay, x + math.cos(a) * s * 0.55, y + math.sin(a) * s * 0.55, s * 0.68, s * 0.45, pal["main"])
    outline_paste(img, lay, pal["outline"], 1)
    put_px(img, x - s * 0.38, y - s * 0.3, pal["light"])
    if s >= 2.6:
        put_px(img, x + s * 0.6, y + s * 0.3, pal["shade"])
        put_px(img, x - s * 0.2, y + s * 0.45, pal["shade"])
    return


def leaf_fleck(img, x, y, s=2.2, ang=0.0, fill=None, hi=None, outline=OUT_WARM):
    """小叶片碎屑（落瓣/落叶单点）。"""
    fill = fill or AMBER_LEAF[0]
    hi = hi or AMBER_LEAF[1]
    lay = new_rgba(img.width, img.height)
    a = math.radians(ang)
    ux, uy = math.cos(a), math.sin(a)
    pts = [(x - ux * s, y - uy * s), (x - ux * s * 0.2 - uy * s * 0.55, y - uy * s * 0.2 + ux * s * 0.55),
           (x + ux * s, y + uy * s), (x - ux * s * 0.2 + uy * s * 0.55, y - uy * s * 0.2 - ux * s * 0.55)]
    fill_poly(lay, pts, fill)
    outline_paste(img, lay, outline, 1)
    put_px(img, x - s * 0.35, y - s * 0.3, hi)
    return


# ---------------------------------------------------------------------------
# 落叶（秋）
# ---------------------------------------------------------------------------

# 叶形（局部坐标：tip 朝 -y；单位半径 1）
LEAF_SHAPES = {
    "oval": [(0.0, -1.02), (0.34, -0.72), (0.60, -0.28), (0.58, 0.14), (0.34, 0.56), (0.05, 0.78),
             (-0.22, 0.68), (-0.50, 0.34), (-0.62, -0.08), (-0.48, -0.52), (-0.20, -0.84)],
    "maple": [(0.0, -1.08), (0.18, -0.58), (0.46, -0.86), (0.54, -0.40), (0.98, -0.34), (0.72, 0.02),
              (0.86, 0.44), (0.44, 0.36), (0.20, 0.72), (0.0, 0.56), (-0.20, 0.72), (-0.44, 0.36),
              (-0.86, 0.44), (-0.72, 0.02), (-0.98, -0.34), (-0.54, -0.40), (-0.46, -0.86), (-0.18, -0.58)],
    "ginkgo": [(0.0, 0.60), (-0.16, 0.32), (-0.46, 0.26), (-0.80, -0.12), (-0.74, -0.52), (-0.48, -0.82),
               (-0.20, -0.94), (-0.06, -0.62), (0.0, -0.42), (0.06, -0.62), (0.20, -0.94), (0.48, -0.82),
               (0.74, -0.52), (0.80, -0.12), (0.46, 0.26), (0.16, 0.32)],
}

# (fill, light, shade, hi, vein)
GOLD_LEAF = (C("#FAD986"), C("#FFEFB5"), C("#E3AE4E"), C("#FFF8DC"), C("#A97A36"))
AMBER_LEAF = (C("#F2B35C"), C("#FFD68A"), C("#D8923E"), C("#FFF0C0"), C("#9A652C"))
ORANGE_LEAF = (C("#EB9350"), C("#FABB7A"), C("#C8703A"), C("#FFE0B0"), C("#8E4A26"))
RUST_LEAF = (C("#D67D61"), C("#F2A58C"), C("#B65A43"), C("#FFD9C4"), C("#7E3A2C"))
BRICK_LEAF = (C("#BE634C"), C("#DE8B6B"), C("#9A4737"), C("#F3B59A"), C("#6E3028"))
BURNT_LEAF = (C("#A97A36"), C("#D4A45C"), C("#805A2A"), C("#EBC886"), C("#5E3D1E"))
BRIGHT_LEAVES = [GOLD_LEAF, AMBER_LEAF, ORANGE_LEAF, RUST_LEAF, AMBER_LEAF, GOLD_LEAF]
DARK_LEAVES = [BRICK_LEAF, BURNT_LEAF, RUST_LEAF, ORANGE_LEAF, BRICK_LEAF, BURNT_LEAF]


def _xf(pts, cx, cy, s, ang, flip=1):
    a = math.radians(ang)
    ca, sa = math.cos(a), math.sin(a)
    return [(cx + s * (x * flip * ca - y * sa), cy + s * (x * flip * sa + y * ca)) for x, y in pts]


def _xf_one(pt, cx, cy, s, ang, flip=1):
    a = math.radians(ang)
    ca, sa = math.cos(a), math.sin(a)
    x, y = pt
    return (cx + s * (x * flip * ca - y * sa), cy + s * (x * flip * sa + y * ca))


def stamp_leaf(img, kind, cx, cy, s, ang, cols, outline=OUT_WARM, flip=1, veins=True, shadow=False):
    """盖一片秋叶：外轮廓（1px 墨线）→ 主色 → 右下暗部 → 左上亮部 → 叶脉 / 叶柄。"""
    fill, light, shade, hi, vein = cols
    shape = LEAF_SHAPES[kind]
    if shadow:
        soft_ellipse(img, cx + s * 0.35, cy + s * 0.42, s * 0.95, s * 0.6, C("#2F241F"), 66)
    # 叶柄
    stem_pts = [(0.0, 0.50 if kind != "ginkgo" else 0.52), (0.05, 0.88), (-0.03, 1.12)]
    sp = [_xf_one(p, cx, cy, s, ang, flip) for p in stem_pts]
    poly_line(img, sp, outline, 2)
    poly_line(img, sp, shade, 1)
    put_px(img, sp[0][0] - 1, sp[0][1], hi)
    # 外轮廓（放大 1.16 倍）与主色
    fill_poly(img, _xf(shape, cx, cy, s * 1.15, ang, flip), outline)
    fill_poly(img, _xf(shape, cx, cy, s, ang, flip), fill)
    # 右下暗部（同形缩至 0.66 并平移，严格落在叶形内）
    shade_shape = [(x * 0.66 + 0.20, y * 0.66 + 0.22) for x, y in shape]
    fill_poly(img, _xf(shade_shape, cx, cy, s, ang, flip), shade)
    # 左上亮部
    hi_shape = [(x * 0.38 - 0.22, y * 0.38 - 0.26) for x, y in shape]
    fill_poly(img, _xf(hi_shape, cx, cy, s, ang, flip), light)
    # 高光点
    if s >= 6.5:
        hp = _xf_one((-0.30, -0.42), cx, cy, s, ang, flip)
        put_px(img, hp[0], hp[1], hi)
        hp2 = _xf_one((-0.12, -0.60), cx, cy, s, ang, flip)
        put_px(img, hp2[0], hp2[1], hi)
    if veins and s >= 5.0:
        # 主脉
        a = _xf_one((0.0, 0.42), cx, cy, s, ang, flip)
        b = _xf_one((0.0, -0.64 if kind != "ginkgo" else -0.36), cx, cy, s, ang, flip)
        pLine(img, a[0], a[1], b[0], b[1], vein, 1)
        if kind == "maple":
            for (tx, ty) in ((-0.62, -0.28), (0.62, -0.28), (-0.58, 0.28), (0.58, 0.28)):
                c = _xf_one((0.0, 0.0), cx, cy, s, ang, flip)
                d = _xf_one((tx, ty), cx, cy, s, ang, flip)
                pLine(img, c[0], c[1], d[0], d[1], vein, 1)
        elif kind == "ginkgo":
            for (tx, ty) in ((-0.48, -0.42), (-0.26, -0.66), (0.26, -0.66), (0.48, -0.42)):
                c = _xf_one((0.0, 0.44), cx, cy, s, ang, flip)
                d = _xf_one((tx, ty), cx, cy, s, ang, flip)
                pLine(img, c[0], c[1], d[0], d[1], vein, 1)
        else:
            for (tx, ty) in ((-0.44, -0.18), (0.44, -0.18), (-0.36, 0.20), (0.36, 0.20)):
                c = _xf_one((0.0, -0.02), cx, cy, s, ang, flip)
                d = _xf_one((tx, ty), cx, cy, s, ang, flip)
                pLine(img, c[0], c[1], d[0], d[1], vein, 1)
    return


def autumn_leaf_pile(img, cx, cy, rx, ry, n_back, n_front, rng, sizes=(6.0, 9.5), kinds=("oval", "maple", "ginkgo")):
    """落叶堆：后层大/暗，前层小/亮；叶形随机旋转，互相压叠。"""
    for i in range(n_back):
        a = rng.random() * math.tau
        rr = math.sqrt(rng.random()) * 0.95
        x = cx + math.cos(a) * rx * rr
        y = cy + math.sin(a) * ry * rr * 0.78 + rng.uniform(-1.5, 1.5)
        kind = kinds[(i + rng.randint(0, 2)) % len(kinds)]
        s = rng.uniform(sizes[0], sizes[1]) * 1.04
        ang = rng.uniform(-70, 70) + (180 if rng.random() < 0.16 else 0)
        stamp_leaf(img, kind, x, y, s, ang, DARK_LEAVES[(i + rng.randint(0, 4)) % len(DARK_LEAVES)],
                   flip=rng.choice([-1, 1]), veins=False, shadow=False)
    for i in range(n_front):
        a = rng.random() * math.tau
        rr = math.sqrt(rng.random()) * 0.72
        x = cx + math.cos(a) * rx * rr
        y = cy - 1.0 + math.sin(a) * ry * rr * 0.72
        kind = kinds[(i + 1 + rng.randint(0, 2)) % len(kinds)]
        s = rng.uniform(sizes[0], sizes[1]) * 0.82
        ang = rng.uniform(-80, 80) + (180 if rng.random() < 0.18 else 0)
        stamp_leaf(img, kind, x, y, s, ang, BRIGHT_LEAVES[(i + rng.randint(0, 4)) % len(BRIGHT_LEAVES)],
                   flip=rng.choice([-1, 1]), veins=True, shadow=False)


def twig(img, pts, rng, cols=None, thick=2, leaves=None, berries=False):
    """小枯枝：深棕 2px 墨线 + 暖棕填充 + 高光点；可在节点上点小芽/浆果。"""
    cols = cols or (OUT_WARM, WOOD_MID, WOOD_LIGHT)
    dark, mid, hi = cols
    for (a, b) in zip(pts, pts[1:]):
        pLine(img, a[0], a[1], b[0], b[1], dark, thick + 1)
    for (a, b) in zip(pts, pts[1:]):
        pLine(img, a[0], a[1], b[0], b[1], mid, thick)
    for (a, b) in zip(pts, pts[1:]):
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        put_px(img, mx, my - 0.5, hi)
    # 小分叉
    for (a, b) in zip(pts, pts[1:]):
        if rng.random() < 0.75:
            mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            ex, ey = mx + rng.uniform(-6, 6), my - rng.uniform(4, 8)
            pLine(img, mx, my, ex, ey, dark, 2)
            pLine(img, mx, my, ex, ey, mid, 1)
    if leaves:
        for (lx, ly, kind, s, ang, cols_) in leaves:
            stamp_leaf(img, kind, lx, ly, s, ang, cols_, veins=True)
    return


def acorn(img, x, y, s=1.0):
    """小橡子（暖棕帽 + 奶油果身 + 高光）。"""
    lay = new_rgba(img.width, img.height)
    # 果身
    fill_ellipse(lay, x, y + 1.5 * s, 3.2 * s, 4.0 * s, C("#D9B074"))
    fill_ellipse(lay, x - 0.8 * s, y + 0.5 * s, 1.9 * s, 2.5 * s, C("#F2D59C"))
    # 帽
    fill_ellipse(lay, x, y - 2.2 * s, 4.1 * s, 2.6 * s, C("#8A5C34"))
    fill_ellipse(lay, x - 0.8 * s, y - 2.8 * s, 2.6 * s, 1.4 * s, C("#B47F4C"))
    # 梗
    pLine(lay, x, y - 4.2 * s, x + 1.5 * s, y - 6.2 * s, C("#6E4A2C"), 2)
    outline_paste(img, lay, OUT_WARM, 1)
    # 帽纹 / 高光
    for k in range(-2, 3):
        put_px(img, x + k * 1.6 * s, y - 2.0 * s, C("#5E3D24"))
    put_px(img, x - 1.8 * s, y - 2.6 * s, C("#E3B77C"))
    put_px(img, x - 1.4 * s, y + 1.6 * s, C("#FFF0C6"))


def berry_cluster(img, x, y, rng, n=3, s=2.6, cols=None):
    cols = cols or (BRICK_LIGHT, BRICK, C("#FFD9C4"), OUT_WARM)
    base, dark, hi, out = cols
    # 小枝
    pLine(img, x, y + 9, x, y - 2, out, 2)
    pLine(img, x, y + 9, x, y - 2, WOOD_MID, 1)
    pos = [(x - 3.2, y + 1.5), (x + 3.0, y), (x - 0.2, y - 3.2), (x + 0.5, y + 5.5)]
    for i in range(min(n, len(pos))):
        bx, by = pos[i]
        lay = new_rgba(img.width, img.height)
        fill_ellipse(lay, bx, by, s, s, base)
        outline_paste(img, lay, out, 1)
        fill_ellipse(img, bx + 0.6, by + 0.8, s * 0.48, s * 0.48, dark)
        put_px(img, bx - s * 0.45, by - s * 0.45, hi)
        put_px(img, bx - s * 0.1, by - s * 0.7, WHITE)


def ladybug(img, x, y, s=1.0):
    """夏日小瓢虫（5–6px 红色小点缀，不抢主体）。"""
    lay = new_rgba(img.width, img.height)
    fill_ellipse(lay, x, y, 3.0 * s, 2.6 * s, BRICK)
    fill_ellipse(lay, x - 0.2 * s, y - 0.9 * s, 2.2 * s, 1.0 * s, C("#E79676"))
    fill_ellipse(lay, x - 2.6 * s, y - 0.2 * s, 1.4 * s, 1.4 * s, INK)
    outline_paste(img, lay, OUT_WARM, 1)
    put_px(img, x - 2.4 * s, y - 0.8 * s, INK)
    put_px(img, x + 1.2 * s, y - 0.3 * s, INK)
    put_px(img, x + 0.8 * s, y + 1.2 * s, INK)
    put_px(img, x - 0.6 * s, y + 0.6 * s, INK)
    put_px(img, x - 1.0 * s, y - 0.9 * s, GOLD_HI)
    pLine(img, x - 3.0 * s, y - 1.4 * s, x - 4.2 * s, y - 2.4 * s, OUT_WARM, 1)
    pLine(img, x + 2.8 * s, y - 1.2 * s, x + 3.8 * s, y - 2.2 * s, OUT_WARM, 1)


# ---------------------------------------------------------------------------
# 雪 / 冬日干草 / 常绿枝
# ---------------------------------------------------------------------------

def snow_mound(img, cx, base_y, w, h, rng, outlines=True, shadow=True):
    """雪堆：圆润多雪团并集 → 冷青细描边 → 奶白高光/蓝青薄影/亮星。"""
    if shadow:
        soft_ellipse(img, cx + w * 0.03, base_y + 1.0, w * 0.56, h * 0.24, C("#263638"), 72)
        speckle(img, rng, cx + w * 0.03, base_y + 0.5, w * 0.60, h * 0.32, C("#37555C"), 110, 16)
    lay = new_rgba(img.width, img.height)
    lobes = [
        (cx - w * 0.27, base_y - h * 0.33, w * 0.26, h * 0.37),
        (cx + w * 0.27, base_y - h * 0.30, w * 0.26, h * 0.36),
        (cx + w * 0.02, base_y - h * 0.44, w * 0.33, h * 0.52),
        (cx - w * 0.12, base_y - h * 0.73, w * 0.23, h * 0.38),
        (cx + w * 0.16, base_y - h * 0.64, w * 0.18, h * 0.30),
        (cx - w * 0.43, base_y - h * 0.12, w * 0.14, h * 0.20),
        (cx + w * 0.42, base_y - h * 0.11, w * 0.15, h * 0.19),
        (cx + w * 0.01, base_y - h * 0.20, w * 0.30, h * 0.24),
    ]
    for (lx, ly, rx, ry) in lobes:
        fill_ellipse(lay, lx, ly, rx, ry, SNOW_BASE)
    # 蓝青冷影：每个雪团右下侧
    for (lx, ly, rx, ry) in lobes:
        fill_ellipse(lay, lx + rx * 0.22, ly + ry * 0.40, rx * 0.72, ry * 0.46, SNOW_SHADE)
    # 底部薄冷影带
    fill_ellipse(lay, cx + w * 0.04, base_y - h * 0.09, w * 0.42, h * 0.15, SNOW_SHADE)
    fill_ellipse(lay, cx + w * 0.16, base_y - h * 0.07, w * 0.24, h * 0.10, SNOW_SHADE2)
    # 暖白受光面 / 顶面高光
    for (lx, ly, rx, ry) in lobes:
        fill_ellipse(lay, lx - rx * 0.18, ly - ry * 0.25, rx * 0.68, ry * 0.54, C("#FFFBEF"))
    fill_ellipse(lay, cx - w * 0.13, base_y - h * 0.80, w * 0.16, h * 0.17, WHITE)
    fill_ellipse(lay, cx - w * 0.30, base_y - h * 0.52, w * 0.12, h * 0.13, C("#FFFDF4"))
    fill_ellipse(lay, cx + w * 0.09, base_y - h * 0.90, w * 0.11, h * 0.11, C("#FFFDF4"))
    fill_ellipse(lay, cx + w * 0.31, base_y - h * 0.45, w * 0.10, h * 0.12, C("#FFFBEF"))
    if outlines:
        outline_paste(img, lay, SNOW_OUT, 1)
    else:
        img.alpha_composite(lay)
    # 雪面细粒 / 冷影颗粒 / 亮星
    for _ in range(max(4, int(w * 0.34))):
        sx = cx + rng.uniform(-0.42, 0.42) * w
        sy = base_y - rng.uniform(0.18, 0.82) * h
        put_px(img, sx, sy, rng.choice([SNOW_HI, C("#F1F8F2"), C("#FFFDF4")]))
    for _ in range(max(2, int(w / 10))):
        sx = cx + rng.uniform(-0.34, 0.42) * w
        sy = base_y - rng.uniform(0.09, 0.30) * h
        put_px(img, sx, sy, rng.choice([SNOW_SHADE2, SNOW_DEEP, C("#7EB2BD")]))
    for _ in range(2 if w < 36 else 3):
        sx = int(cx + rng.uniform(-0.30, 0.32) * w)
        sy = int(base_y - rng.uniform(0.50, 0.82) * h)
        put_px(img, sx, sy, WHITE)
        for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            put_px(img, sx + ox, sy + oy, C("#EAF6F4"))
    return


def snow_drift(img, cx, cy, w, h, rng, alpha=150):
    """薄雪/雪粉带：低对比、边缘破碎、无描边。"""
    soft_ellipse(img, cx, cy, w * 0.46, h * 0.42, C("#F8FBEF"), alpha)
    soft_ellipse(img, cx - w * 0.12, cy - h * 0.10, w * 0.28, h * 0.24, WHITE, min(235, alpha + 60))
    speckle(img, rng, cx, cy, w * 0.54, h * 0.7, C("#FFFFFF"), 205, max(8, int(w * 0.55)))
    speckle(img, rng, cx + w * 0.05, cy + h * 0.25, w * 0.42, h * 0.4, C("#D6E9E6"), 150, max(4, int(w * 0.28)))
    for _ in range(2):
        sx = cx + rng.uniform(-w * 0.28, w * 0.16)
        sy = cy + rng.uniform(-h * 0.12, h * 0.12)
        ln = rng.randint(4, 9)
        for k in range(ln):
            put_px(img, sx + k, sy, C("#FFFDF4"))
            if k % 2 == 0:
                put_px(img, sx + k, sy + 1, C("#D5E8E4"))
    return


def pine_sprig(img, x, base_y, h, rng):
    """雪里探出的矮松/常绿小枝。"""
    lay = new_rgba(img.width, img.height)
    pLine(lay, x, base_y, x + rng.uniform(-2, 2), base_y - h, LEAF_DEEP, 2)
    for i in range(int(h // 3)):
        t = (i + 1) / max(2, h // 3)
        y = base_y - h * t
        ln = max(2.0, (1 - t * 0.7) * 5.0)
        for sgn in (-1, 1):
            fill_poly(lay, blade_poly(x, y, x + sgn * ln, y - 1.5, sgn * 1.5, 1.25), LEAF_DARK if i % 2 else LEAF_MID)
            fill_poly(lay, blade_poly(x, y, x + sgn * ln * 0.8, y - 1.2, sgn * 1.2, 0.7), LEAF)
    outline_paste(img, lay, OUT_LEAF, 1)
    for i in range(3):
        put_px(img, x - 1 + i, base_y - h + i * 2, LEAF_LIGHT)


def dry_grass(img, cx, base_y, h, n, rng, spread=8.0):
    """冬日枯草：暖灰褐枯叶 + 深棕描边 + 白霜尖（色彩比夏日更灰暖）。"""
    cols = [
        (C("#5A4632"), C("#8A6E4C"), C("#C2A374"), C("#EFDCA8")),
        (C("#4C3C2C"), C("#77603F"), C("#B59667"), C("#EDD7A6")),
        (C("#66503A"), C("#9A7E56"), C("#D0B282"), C("#F6E6BC")),
    ]
    lay = new_rgba(img.width, img.height)
    blades = []
    for i in range(n):
        dx = rng.uniform(-spread, spread)
        bh = h * rng.uniform(0.55, 1.0)
        x0 = cx + rng.uniform(-1.8, 1.8) + dx * 0.18
        y0 = base_y + rng.uniform(-1.0, 1.0)
        x1 = cx + dx + rng.uniform(-1.0, 1.0)
        y1 = base_y - bh
        bend = dx * 0.36 + rng.uniform(-2.8, 2.8)
        w0 = rng.uniform(1.2, 1.8)
        dark, mid, light, hi = rng.choice(cols)
        fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0), mid)
        fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, t0=0.0, t1=0.42), dark)
        fill_poly(lay, blade_poly(x0, y0, x1, y1, bend, w0, t0=0.66, t1=1.0), light)
        blades.append((x0, y0, x1, y1, bend, hi, x1, y1))
    outline_paste(img, lay, OUT_DRY, 1)
    # 白霜尖 / 干草穗
    for (x0, y0, x1, y1, bend, hi, tx, ty) in blades:
        if rng.random() < 0.55:
            put_px(img, tx, ty, hi)
            put_px(img, tx - 1, ty + 1, hi)
        if rng.random() < 0.35:
            # 小穗（2–3px 椭圆感）
            put_px(img, tx, ty - 1, C("#F2E4C4"))
            put_px(img, tx + 1, ty - 2, C("#F2E4C4"))
            put_px(img, tx - 1, ty - 1, C("#FFF9EC"))


# ---------------------------------------------------------------------------
# Patch 1 · 春
# ---------------------------------------------------------------------------

def build_spring_patch(W=128, H=64):
    rng = random.Random(20260321)
    img = new_rgba(W, H)

    # 1) 新绿苔藓/草色薄染（不规则椭圆 + 抖动尘埃）
    for (cx, cy, rx, ry, col, a) in [
        (28, 44, 28, 11, LEAF_LIGHT, 46), (66, 44, 30, 12, LEAF, 44), (100, 48, 24, 10, LEAF_LIGHT, 42),
        (48, 32, 18, 8, LEAF_LIGHT, 34), (86, 28, 18, 7, LEAF, 30), (14, 34, 12, 6, LEAF_LIGHT, 30),
    ]:
        soft_ellipse(img, cx, cy, rx, ry, col, a)
    speckle(img, rng, 42, 46, 36, 14, LEAF_LIGHT, 105, 70)
    speckle(img, rng, 96, 46, 24, 12, LEAF, 90, 36)

    # 2) 小土壤/枯叶底色，让草丛"落地"
    for (x, y) in [(19, 48), (27, 49), (44, 59), (52, 58), (62, 55), (95, 56), (103, 55), (112, 46), (8, 52)]:
        fill_ellipse(img, x, y, 4.0, 1.6, C("#8B6A45", 170))
        put_px(img, x - 2, y - 1, C("#B68A5E", 180))
        put_px(img, x + 2, y, C("#6B5036", 180))

    # 3) 后排草丛（高、鲜亮）
    grass_tuft(img, 24, 49, 23, 7, rng, spread=11, cols=[
        (LEAF_DARK, LEAF, LEAF_LIGHT, LEAF_HI),
        (LEAF_MID, LEAF, LEAF_HI, LEAF_TIP),
        (LEAF_DEEP, LEAF_MID, LEAF_LIGHT, LEAF_HI),
    ], w0_range=(1.5, 2.3))
    grass_tuft(img, 100, 57, 17, 6, rng, spread=9, cols=[
        (LEAF_DARK, LEAF, LEAF_LIGHT, LEAF_HI),
        (LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI),
    ], w0_range=(1.3, 2.0))
    grass_tuft(img, 49, 60, 12, 5, rng, spread=7, cols=[
        (LEAF_DARK, LEAF_MID, LEAF, LEAF_LIGHT),
        (LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI),
    ], w0_range=(1.2, 1.8))

    # 4) 三叶新叶 / 嫩芽
    sprout(img, 38, 50, 3.4, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, None, LEAF_HI))
    sprout(img, 78, 55, 3.0, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, None, LEAF_HI), flip=-1)
    sprout(img, 94, 46, 2.7, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, None, LEAF_HI))
    sprout(img, 11, 51, 2.6, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, None, LEAF_HI), flip=-1)
    sprout(img, 60, 42, 2.5, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, None, LEAF_HI))

    # 5) 粉花（主视觉）：几朵五瓣樱花 + 花苞
    blossom(img, 67, 33, 5.2, "pink", rng, rot=0.25)
    blossom(img, 82, 42, 4.5, "pink", rng, rot=-0.2)
    blossom(img, 58, 43, 3.8, "pink", rng, rot=0.1)
    blossom(img, 108, 43, 3.8, "pink", rng, rot=-0.15)
    blossom(img, 92, 33, 2.9, "pink", rng, rot=0.3)
    bud(img, 76, 25, 2.4, "pink", rng)
    bud(img, 102, 35, 2.1, "pink", rng)
    bud(img, 50, 35, 2.0, "pink", rng)

    # 6) 小花下的两片绿叶
    broad_leaf(img, 63, 40, 55, 47, -2.0, 2.4, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI))
    broad_leaf(img, 78, 46, 86, 50, 1.5, 2.2, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI))
    broad_leaf(img, 106, 46, 114, 49, 1.0, 2.0, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI))

    # 7) 散落花瓣（地面 & 空中）
    for (x, y, s, ang) in [(43, 29, 2.4, 30), (38, 54, 2.6, 140), (72, 58, 2.3, 15), (90, 58, 2.6, 160),
                           (116, 28, 2.2, 70), (17, 37, 2.0, 110), (56, 54, 2.0, 200), (99, 28, 2.2, 45),
                           (30, 27, 1.9, 95), (64, 21, 1.8, 60)]:
        petal_fleck(img, x, y, s, "pink", ang, rng)

    # 8) 零星小白花 / 露珠 / 新芽点点（填空、保持边缘透明）
    blossom(img, 42, 37, 2.5, "white", rng)
    blossom(img, 88, 51, 2.4, "white", rng)
    blender = [(32, 36), (74, 48), (96, 40), (20, 38), (118, 50), (46, 45), (68, 52), (108, 58), (14, 28), (84, 24)]
    for (x, y) in blender:
        if rng.random() < 0.7:
            blade_sprig(img, x, y + 2, rng.uniform(4.0, 7.0), rng,
                        cols=(LEAF_MID, LEAF, LEAF_LIGHT, LEAF_HI), bend=rng.uniform(-2, 2))
        else:
            put_px(img, x, y, LEAF_LIGHT)
            put_px(img, x + 1, y - 1, LEAF_HI)
    for (x, y) in [(62, 38), (84, 29), (104, 40), (35, 44)]:
        put_px(img, x, y, WHITE)
        put_px(img, x + 1, y, LEAF_HI)
        put_px(img, x, y - 1, C("#FFFFFF"))

    clear_border(img, 1)
    return zero_transparent_rgb(img)


# ---------------------------------------------------------------------------
# Patch 2 · 夏
# ---------------------------------------------------------------------------

def build_summer_patch(W=128, H=64):
    rng = random.Random(20260621)
    img = new_rgba(W, H)

    # 1) 浓荫 / 叶影 + 暖阳晒斑（低 alpha 层叠，硬边抖动颗粒收边）
    for (cx, cy, rx, ry, col, a) in [
        (28, 44, 26, 11, LEAF_DEEP2, 62), (65, 45, 30, 12, LEAF_DEEP, 56), (98, 40, 22, 10, LEAF_DEEP2, 56),
        (44, 27, 17, 7, C("#375541"), 40), (86, 26, 16, 7, LEAF_DEEP, 38),
    ]:
        soft_ellipse(img, cx, cy, rx, ry, col, a)
    speckle(img, rng, 36, 46, 32, 12, LEAF_DEEP, 116, 48)
    speckle(img, rng, 92, 43, 24, 11, LEAF_DEEP2, 105, 34)
    for (cx, cy, rx, ry, a) in [(46, 31, 18, 7, 34), (80, 42, 18, 7, 30), (109, 29, 12, 6, 28)]:
        soft_ellipse(img, cx, cy, rx, ry, GOLD_LIGHT, a)
    speckle(img, rng, 58, 34, 22, 9, GOLD_LIGHT, 66, 22)

    # 2) 后排深草（高、深绿；略向两侧舒展）
    for (gx, gy, gh, n, sp, variant) in [(19, 56, 23, 6, 9, 0), (56, 59, 16, 5, 8, 1), (96, 58, 18, 5, 9, 0), (114, 50, 14, 4, 6, 1)]:
        cols = [
            (LEAF_DEEP2, LEAF_DARK, LEAF_MID, LEAF),
            (LEAF_DEEP, LEAF_DARK, LEAF, LEAF_LIGHT),
        ] if variant == 0 else [(LEAF_DEEP2, LEAF_DARK, LEAF_MID, LEAF), (LEAF_DEEP, LEAF_MID, LEAF, LEAF_LIGHT)]
        grass_tuft(img, gx, gy, gh, n, rng, spread=sp, cols=cols, w0_range=(1.4, 2.3))

    # 3) 大阔叶（车前草/野草，横向舒展）
    broad_leaf(img, 41, 57, 33, 42, -5.0, 3.9, rng, cols=(LEAF_DEEP, LEAF_DARK, LEAF_MID, LEAF, LEAF_HI))
    broad_leaf(img, 46, 58, 53, 45, 4.0, 3.5, rng, cols=(LEAF_DEEP, LEAF_DARK, LEAF_MID, LEAF, LEAF_HI))
    broad_leaf(img, 86, 58, 79, 45, -3.0, 3.2, rng, cols=(LEAF_DEEP, LEAF_DARK, LEAF_MID, LEAF, LEAF_HI))
    broad_leaf(img, 111, 50, 100, 37, -3.5, 3.0, rng, cols=(LEAF_DEEP, LEAF_DARK, LEAF_MID, LEAF, LEAF_HI))

    # 4) 三叶草 / 幸运四叶草（核心：留出间隙，三片圆叶 + 墨线可辨）
    clovers = [
        (30, 40, 1.36, False), (66, 41, 1.22, True), (97, 36, 1.30, False),
        (13, 49, 0.84, False), (51, 28, 0.82, False), (82, 51, 0.80, False),
        (113, 48, 0.82, False), (117, 35, 0.64, False),
    ]
    for (cx, cy, s, four) in clovers:
        clover(img, cx, cy, s, rng, outline=OUT_INK, four=four)

    # 5) 暖阳金花 + 花苞 / 小白花（每丛附近点缀，不遮住三叶）
    blossom(img, 48, 35, 4.7, "gold", rng, rot=0.2)
    blossom(img, 85, 43, 4.3, "gold", rng, rot=-0.15)
    blossom(img, 111, 29, 3.8, "gold", rng, rot=0.25)
    blossom(img, 70, 27, 3.2, "gold", rng, rot=0.1)
    blossom(img, 24, 29, 3.1, "gold", rng, rot=-0.2)
    bud(img, 57, 33, 2.1, "gold", rng)
    bud(img, 102, 41, 1.9, "gold", rng)
    blossom(img, 40, 47, 2.4, "white", rng)
    blossom(img, 102, 48, 2.2, "white", rng)

    # 6) 小花下的绿叶
    broad_leaf(img, 48, 40, 40, 44, -1.5, 2.0, rng, cols=(LEAF_DEEP, LEAF_DARK, LEAF_MID, LEAF, LEAF_HI))
    broad_leaf(img, 85, 48, 77, 51, -1.0, 1.9, rng, cols=(LEAF_DEEP, LEAF_DARK, LEAF_MID, LEAF, LEAF_HI))
    broad_leaf(img, 24, 33, 17, 37, -1.2, 1.8, rng, cols=(LEAF_DEEP, LEAF_DARK, LEAF_MID, LEAF, LEAF_HI))

    # 7) 小瓢虫（坐最大三叶草叶片边）+ 露珠 / 暖阳尘点
    ladybug(img, 38, 34, 0.95)
    for (x, y) in [(35, 35), (68, 39), (91, 40), (58, 46), (23, 44), (104, 28), (99, 30), (77, 47), (45, 52)]:
        put_px(img, x, y, WHITE)
        put_px(img, x + 1, y + 1, C("#D5E8E4"))
    for (x, y) in [(27, 27), (61, 23), (84, 22), (116, 24), (43, 35), (74, 38), (103, 34), (58, 52), (89, 49), (16, 35)]:
        put_px(img, x, y, GOLD_HI)
        if rng.random() < 0.6:
            put_px(img, x + 1, y, GOLD_LIGHT)
            put_px(img, x, y - 1, C("#FFF6D4"))

    # 8) 边缘零星草芽（过渡，不硬）
    for (x, y, h) in [(9, 40, 8), (24, 58, 8), (69, 60, 9), (120, 42, 9), (36, 59, 7), (88, 60, 7), (105, 58, 8)]:
        blade_sprig(img, x, y, h, rng, cols=(LEAF_DARK, LEAF_MID, LEAF, LEAF_LIGHT), bend=rng.uniform(-3, 3))

    clear_border(img, 1)
    return zero_transparent_rgb(img)


# ---------------------------------------------------------------------------
# Patch 3 · 秋
# ---------------------------------------------------------------------------

def build_autumn_patch(W=128, H=64):
    rng = random.Random(20260923)
    img = new_rgba(W, H)

    # 1) 暖褐/冷灰薄影与干燥地面色斑
    for (cx, cy, rx, ry, col, a) in [
        (32, 45, 29, 12, C("#3A2A22"), 64), (72, 50, 27, 12, C("#3A2A22"), 58), (105, 39, 22, 10, C("#3A2A22"), 54),
        (52, 31, 17, 8, C("#4A3528"), 36), (92, 49, 18, 8, C("#4A3528"), 34),
    ]:
        soft_ellipse(img, cx, cy, rx, ry, col, a)
    speckle(img, rng, 36, 46, 30, 13, C("#4A3528"), 120, 55)
    speckle(img, rng, 80, 47, 30, 12, C("#6B4A2F"), 100, 46)
    speckle(img, rng, 104, 40, 18, 10, C("#8B6A3C"), 80, 24)

    # 2) 后方枯枝（从落叶堆里探出）
    twig(img, [(8, 48), (16, 44), (24, 43), (31, 38)], rng, leaves=[
        (29, 37, "maple", 6.8, -42, ORANGE_LEAF), (20, 43, "oval", 6.0, 26, GOLD_LEAF)])
    twig(img, [(80, 60), (89, 56), (97, 52), (107, 50)], rng, leaves=[
        (98, 50, "ginkgo", 6.6, 48, GOLD_LEAF), (103, 52, "oval", 5.4, 115, RUST_LEAF)])
    twig(img, [(60, 34), (65, 31), (69, 28)], rng)

    # 3) 三堆落叶（后暗大、前亮小），错落成簇
    autumn_leaf_pile(img, 33, 45, 24, 11, 12, 10, rng, sizes=(6.0, 9.2), kinds=("oval", "maple", "ginkgo", "oval"))
    autumn_leaf_pile(img, 74, 50, 22, 10, 11, 9, rng, sizes=(5.6, 8.6), kinds=("maple", "oval", "ginkgo", "oval"))
    autumn_leaf_pile(img, 105, 40, 17, 9, 7, 7, rng, sizes=(5.2, 7.8), kinds=("ginkgo", "oval", "maple"))

    # 4) 前景单叶 / 飘落 / 碎叶
    singles = [
        (12, 36, "oval", 6.8, 40, GOLD_LEAF), (19, 31, "ginkgo", 6.0, -30, AMBER_LEAF),
        (49, 26, "maple", 7.0, 22, ORANGE_LEAF), (60, 34, "oval", 5.4, -55, GOLD_LEAF),
        (56, 57, "ginkgo", 5.0, 60, GOLD_LEAF), (88, 29, "oval", 6.0, 75, RUST_LEAF),
        (95, 25, "maple", 5.4, -28, AMBER_LEAF), (118, 46, "oval", 5.8, -70, ORANGE_LEAF),
        (111, 56, "ginkgo", 5.0, 35, GOLD_LEAF), (69, 29, "ginkgo", 5.0, -45, GOLD_LEAF),
        (39, 28, "oval", 4.8, 105, AMBER_LEAF), (24, 58, "maple", 4.8, 55, RUST_LEAF),
        (117, 27, "ginkgo", 4.6, -15, ORANGE_LEAF), (82, 20, "oval", 4.2, 30, GOLD_LEAF),
    ]
    for (x, y, kind, s, ang, cols) in singles:
        stamp_leaf(img, kind, x, y, s, ang, cols, flip=rng.choice([-1, 1]), veins=True, shadow=False)

    # 5) 前景小枝 + 橡子 + 小红果
    twig(img, [(88, 56), (92, 60), (98, 63)], rng, thick=1) if False else None
    acorn(img, 62, 47, 0.95)
    acorn(img, 96, 59, 0.8)
    berry_cluster(img, 117, 35, rng, n=3, s=2.4)

    # 6) 零碎叶片 / 叶屑 / 干草点（半透明、低存在感，帮助边缘过渡）
    for (x, y, s, ang, cols_) in [(16, 55, 2.6, 30, RUST_LEAF), (43, 35, 2.3, 80, GOLD_LEAF), (58, 26, 2.2, 120, AMBER_LEAF),
                                  (86, 60, 2.2, 20, BURNT_LEAF), (104, 30, 2.4, 60, ORANGE_LEAF), (122, 41, 2.0, 100, GOLD_LEAF),
                                  (7, 42, 2.2, 150, AMBER_LEAF), (78, 37, 2.0, 10, GOLD_LEAF), (34, 57, 2.4, 70, BRICK_LEAF),
                                  (68, 58, 2.0, 130, AMBER_LEAF), (94, 45, 2.2, 45, RUST_LEAF), (50, 52, 2.0, 5, GOLD_LEAF)]:
        leaf_fleck(img, x, y, s, ang, cols_[0], cols_[1], OUT_WARM)
    for _ in range(18):
        x = rng.randint(6, W - 7)
        y = rng.randint(16, H - 5)
        put_px(img, x, y, rng.choice([GOLD_LIGHT, AMBER_LEAF[0], ORANGE_LEAF[0], BURNT_LEAF[0], C("#8A5E38")]))
    # 小蘑菇？不加；用两颗小干果/叶芽作点缀
    for (x, y) in [(50, 54), (110, 50)]:
        put_px(img, x, y + 1, OUT_WARM)
        put_px(img, x, y, C("#C99A5A"))
        put_px(img, x + 1, y - 1, C("#E3BE7E"))

    clear_border(img, 1)
    return zero_transparent_rgb(img)


# ---------------------------------------------------------------------------
# Patch 4 · 冬
# ---------------------------------------------------------------------------

def build_winter_patch(W=128, H=64):
    rng = random.Random(20261221)
    img = new_rgba(W, H)

    # 1) 冷调薄影 + 雪粉雾（低 alpha，边缘用颗粒化开）
    for (cx, cy, rx, ry, col, a) in [
        (31, 49, 25, 9, C("#2A3C44"), 46), (74, 53, 23, 9, C("#2A3C44"), 44), (105, 43, 18, 8, C("#2A3C44"), 40),
    ]:
        soft_ellipse(img, cx, cy, rx, ry, col, a)
    for (cx, cy, rx, ry, a) in [(34, 45, 28, 11, 30), (76, 50, 24, 10, 28), (106, 40, 19, 9, 26)]:
        soft_ellipse(img, cx, cy, rx, ry, C("#DCEBE7"), a)
    speckle(img, rng, 34, 53, 36, 10, C("#DCEBE7"), 120, 40)
    speckle(img, rng, 84, 55, 30, 9, C("#DCEBE7"), 105, 26)

    # 2) 后排枯草（先画，根部随后被雪埋住）
    dry_grass(img, 21, 47, 18, 6, rng, spread=7)
    dry_grass(img, 58, 52, 14, 5, rng, spread=6)
    dry_grass(img, 99, 43, 17, 6, rng, spread=7)

    # 3) 雪堆（主视觉：蓬松圆顶雪团）
    snow_mound(img, 33, 51, 48, 20, rng)
    snow_mound(img, 75, 56, 41, 18, rng)
    snow_mound(img, 106, 45, 32, 15, rng)

    # 4) 小雪团 / 薄雪带（过渡，不抢主雪堆）
    snow_mound(img, 12, 57, 18, 8, rng, outlines=True, shadow=False)
    snow_mound(img, 52, 29, 17, 7, rng, outlines=True, shadow=False)
    snow_drift(img, 46, 58, 28, 6, rng, alpha=130)
    snow_drift(img, 95, 59, 26, 7, rng, alpha=120)
    snow_drift(img, 86, 29, 24, 6, rng, alpha=110)
    snow_drift(img, 20, 35, 22, 6, rng, alpha=105)

    # 5) 前景枯草（从雪里探出，根被雪压住）
    dry_grass(img, 15, 52, 12, 4, rng, spread=5)
    dry_grass(img, 45, 54, 11, 4, rng, spread=5)
    dry_grass(img, 86, 48, 12, 4, rng, spread=5)
    dry_grass(img, 118, 52, 10, 4, rng, spread=4)
    for (x, y) in [(15, 52), (45, 54), (86, 48), (118, 52)]:
        for dx in (-2, 0, 2):
            put_px(img, x + dx, y + 1, SNOW_HI if dx == 0 else SNOW_SHADE)

    # 6) 常绿小枝 + 红果（冬日暖色点缀）
    pine_sprig(img, 62, 60, 12, rng)
    pine_sprig(img, 111, 55, 10, rng)
    berry_cluster(img, 91, 51, rng, n=3, s=2.2)

    # 7) 飘雪亮点 / 雪晶 / 雪面细节（边缘保留粉雪过渡）
    for _ in range(22):
        x = rng.randint(7, W - 8)
        y = rng.randint(20, H - 5)
        cur = img.getpixel((x, y))
        if cur[3] == 0:
            put_px(img, x, y, rng.choice([WHITE, C("#F2F8F2"), C("#DCEBE7")]))
    for (x, y) in [(29, 36), (70, 41), (102, 34), (49, 44), (86, 49)]:
        put_px(img, x, y, WHITE)
        for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            put_px(img, x + ox, y + oy, C("#EAF6F4"))
    for (x, y, ln) in [(26, 50, 6), (70, 55, 5), (101, 43, 4), (40, 58, 5)]:
        for k in range(ln):
            put_px(img, x + k, y, C("#BFE1E1"))
    speckle(img, rng, 33, 48, 20, 6, C("#C9E4E0"), 120, 18)
    speckle(img, rng, 76, 53, 16, 5, C("#C9E4E0"), 100, 12)

    clear_border(img, 1)
    return zero_transparent_rgb(img)


# ---------------------------------------------------------------------------
# 粒子（全部透明底，1× 清晰，可 2× 整数放大；动画由运行时驱动）
# ---------------------------------------------------------------------------

def frame_patch(img, margin=3, content_bottom=60):
    """裁掉四周透明余量：内容过底时整体上移，再强制四周 margin px 全透明（保留完整底部内容）。
    保证 patch 可相邻/多次散点覆盖而不出现矩形硬边或底边裁切。"""
    bbox = img.getchannel("A").getbbox()
    if bbox is None:
        return img
    out = new_rgba(img.width, img.height)
    shift_up = max(0, bbox[3] - content_bottom)
    if shift_up:
        out.paste(img.crop((0, shift_up, img.width, img.height)), (0, 0))
    else:
        out.paste(img, (0, 0))
    clear_border(out, margin)
    return zero_transparent_rgb(out)


def build_particle_spring_petal(W=12, H=12):
    """粉色花瓣粒子 12×12：斜向豆状花瓣 + 深玫褐描边 + 高光。"""
    img = new_rgba(W, H)
    lay = new_rgba(W, H)
    # 主瓣（斜向上）
    fill_ellipse(lay, 6.2, 6.4, 3.1, 4.3, PINK_HI)
    fill_ellipse(lay, 7.4, 4.4, 2.2, 2.8, PINK_HI)
    # 尖端小尾
    fill_poly(lay, [(7.0, 2.2), (9.2, 2.8), (9.0, 5.0)], PINK_HI)
    outline_paste(img, lay, OUT_ROSE, 1)
    # 内部颜色：亮面 / 暗面 / 高光
    fill_ellipse(img, 5.4, 5.0, 1.6, 2.6, C("#FFF3EE"))
    fill_ellipse(img, 7.2, 8.3, 1.5, 1.8, PINK)
    put_px(img, 8, 7, ROSE)
    put_px(img, 8, 8, ROSE)
    put_px(img, 7, 9, ROSE)
    put_px(img, 4, 4, WHITE)
    put_px(img, 5, 3, WHITE)
    put_px(img, 4, 7, PINK)
    # 花脉一小笔
    put_px(img, 6, 5, C("#F0B8B8"))
    put_px(img, 6, 6, C("#F0B8B8"))
    put_px(img, 7, 7, C("#E39A9A"))
    return zero_transparent_rgb(img)


def build_particle_summer_pollen(W=16, H=16):
    """夏日阳光尘/花粉粒子 16×16：四芒星 + 斜向短芒 + 柔光 + 小光尘。"""
    img = new_rgba(W, H)
    soft_ellipse(img, 8, 8, 6.2, 6.2, GOLD_LIGHT, 42)
    soft_ellipse(img, 8, 8, 4.2, 4.2, GOLD, 62)
    # 斜向短芒（45° 四个小花芒）
    lay_d = new_rgba(W, H)
    for (dx, dy) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        tip = (8 + dx * 2.9, 8 + dy * 2.9)
        mid1 = (8 + dx * 1.2, 8 + dy * 0.55)
        mid2 = (8 + dx * 0.55, 8 + dy * 1.2)
        fill_poly(lay_d, [(8, 8), mid1, tip, mid2], GOLD_LIGHT)
    outline_paste(img, lay_d, C("#A86A28"), 1)
    # 主四芒星
    lay = new_rgba(W, H)
    star = [(8, 1.4), (9.2, 6.6), (14.6, 8), (9.2, 9.4), (8, 14.6), (6.8, 9.4), (1.4, 8), (6.8, 6.6)]
    fill_poly(lay, star, GOLD_HI)
    outline_paste(img, lay, C("#B37A2C"), 1)
    # 内层亮部
    fill_poly(img, [(8, 3.6), (9.2, 7.2), (12.4, 8), (9.2, 8.8), (8, 12.4), (6.8, 8.8), (3.6, 8), (6.8, 7.2)], GOLD_LIGHT)
    fill_poly(img, [(8, 5.0), (8.9, 7.6), (10.8, 8), (8.9, 8.4), (8, 11.0), (7.1, 8.4), (5.2, 8), (7.1, 7.6)], CREAM)
    fill_ellipse(img, 8, 8, 1.7, 1.7, WHITE)
    put_px(img, 8, 8, GOLD_HI)
    put_px(img, 7, 8, WHITE)
    # 小光尘（无描边 1–2px，透明度略变化）
    for (x, y, col, a) in [(3, 4, GOLD_HI, 235), (13, 4, GOLD_LIGHT, 210), (4, 12, GOLD_LIGHT, 220),
                           (12, 12, GOLD_HI, 230), (8, 2, CREAM, 170), (8, 14, CREAM, 150),
                           (2, 8, GOLD_LIGHT, 160), (14, 8, GOLD_LIGHT, 160)]:
        put_px(img, x, y, _rgba(col, a))
    return zero_transparent_rgb(img)


def build_particle_summer_leaf(W=16, H=16):
    """夏日鲜绿叶片 16×16：斜向亮叶 + 深青墨描边 + 叶脉 + 露珠。"""
    img = new_rgba(W, H)
    # 叶柄
    pLine(img, 2, 14, 4, 12, OUT_LEAF, 2)
    pLine(img, 2, 14, 4, 12, LEAF_MID, 1)
    shape = [(3.6, 9.6), (4.6, 5.8), (7.2, 3.2), (10.8, 2.4), (13.2, 4.0), (13.4, 6.6), (11.6, 9.4), (8.4, 11.4), (5.4, 11.2)]
    lay = new_rgba(W, H)
    fill_poly(lay, shape, LEAF_MID)
    outline_paste(img, lay, OUT_LEAF, 1)
    # 叶面分区：左上亮绿、右下深绿
    fill_poly(img, [(4.6, 8.4), (5.4, 5.8), (7.6, 3.8), (10.6, 3.1), (9.8, 5.4), (7.4, 7.8), (5.6, 9.6)], LEAF)
    fill_poly(img, [(5.0, 7.4), (5.8, 5.4), (7.6, 3.9), (9.6, 3.5), (7.8, 5.6), (5.8, 7.6)], LEAF_LIGHT)
    fill_poly(img, [(11.8, 7.0), (11.4, 9.0), (9.0, 10.8), (6.4, 11.2), (9.8, 9.8), (11.2, 7.8)], LEAF_DARK)
    # 叶脉
    pLine(img, 4.4, 10.6, 12.2, 3.4, LEAF_HI, 1)
    for (ax, ay, bx, by) in [(7.6, 7.0, 8.8, 3.6), (6.6, 8.2, 5.0, 6.4), (8.8, 6.6, 11.8, 5.2), (7.8, 8.8, 8.2, 11.0)]:
        put_px(img, int(ax), int(ay), LEAF_HI)
        put_px(img, int(bx), int(by), LEAF_LIGHT)
    # 高光 & 露珠
    put_px(img, 6, 5, LEAF_HI)
    put_px(img, 6, 4, LEAF_TIP)
    put_px(img, 11, 8, WHITE)
    put_px(img, 10, 9, C("#D5E8E4"))
    return zero_transparent_rgb(img)


def build_particle_autumn_leaf(W=16, H=16):
    """秋日金橙 Maple 叶粒子 16×16：五裂叶 + 深暖褐描边 + 金黄高光 + 叶脉。"""
    img = new_rgba(W, H)
    # 叶柄（底部）
    pLine(img, 8, 13, 8, 15, OUT_WARM, 2)
    pLine(img, 8, 13, 8, 15, WOOD_MID, 1)
    # 枫叶轮廓（局部坐标，中心 ≈ (8,7.5)）
    shape = [(0.0, -1.08), (0.20, -0.52), (0.56, -0.92), (0.60, -0.42), (1.04, -0.40), (0.74, 0.04),
             (0.94, 0.48), (0.50, 0.40), (0.24, 0.76), (0.0, 0.58), (-0.24, 0.76), (-0.50, 0.40),
             (-0.94, 0.48), (-0.74, 0.04), (-1.04, -0.40), (-0.60, -0.42), (-0.56, -0.92), (-0.20, -0.52)]
    cx, cy, s = 7.6, 7.0, 6.3
    pts = [(cx + x * s, cy + y * s) for x, y in shape]
    m = 1.15
    outer = [(cx + x * s * m, cy + y * s * m) for x, y in shape]
    fill_poly(img, outer, OUT_WARM)
    fill_poly(img, pts, AMBER_LEAF[0])
    # 暗部（右下）
    shade = [(cx + (x * 0.62 + 0.20) * s, cy + (y * 0.62 + 0.22) * s) for x, y in shape]
    fill_poly(img, shade, ORANGE_LEAF[0])
    shade2 = [(cx + (x * 0.40 + 0.34) * s, cy + (y * 0.40 + 0.36) * s) for x, y in shape]
    fill_poly(img, shade2, RUST_LEAF[0] if False else C("#C8703A"))
    # 亮部（左上）
    hi = [(cx + (x * 0.40 - 0.24) * s, cy + (y * 0.40 - 0.28) * s) for x, y in shape]
    fill_poly(img, hi, GOLD_LEAF[0])
    hi2 = [(cx + (x * 0.22 - 0.30) * s, cy + (y * 0.22 - 0.36) * s) for x, y in shape]
    fill_poly(img, hi2, GOLD_LEAF[1])
    # 叶脉
    for (tx, ty) in [(0, -0.74), (-0.72, -0.32), (0.72, -0.32), (-0.58, 0.32), (0.58, 0.32)]:
        ax, ay = cx, cy + 0.36 * s
        bx, by = cx + tx * s * 0.82, cy + ty * s * 0.82
        pLine(img, ax, ay, bx, by, ORANGE_LEAF[4], 1)
    pLine(img, cx, cy + 0.42 * s, cx, cy - 0.62 * s, ORANGE_LEAF[4], 1)
    # 高光点
    put_px(img, cx - 2.2, cy - 3.2, GOLD_LEAF[3])
    put_px(img, cx - 1.2, cy - 3.8, GOLD_LEAF[3])
    put_px(img, cx + 1.2, cy + 2.0, ORANGE_LEAF[3])
    return zero_transparent_rgb(img)


def build_particle_winter_snow(W=16, H=16):
    """冬日六角雪花粒子 16×16：六臂 + 分枝 + 青蓝描边 + 白芯亮星。"""
    img = new_rgba(W, H)
    cx = cy = 7.5
    lay = new_rgba(W, H)

    def arm(angle_deg, length=6.6, branch=True):
        a = math.radians(angle_deg)
        ux, uy = math.cos(a), math.sin(a)
        x1, y1 = cx + ux * length, cy + uy * length
        # 主臂（2px 粗核心：双线）
        pLine(lay, cx, cy, x1, y1, SNOW_BASE, 2)
        pLine(lay, cx, cy, x1, y1, SNOW_HI, 1)
        if branch:
            # 2 组分枝（在 0.62 与 0.82 长度处）
            for frac, blen in ((0.56, 2.3), (0.80, 1.6)):
                bx, by = cx + ux * length * frac, cy + uy * length * frac
                for sgn in (-1, 1):
                    ba = a + sgn * math.radians(55)
                    ex, ey = bx + math.cos(ba) * blen, by + math.sin(ba) * blen
                    pLine(lay, bx, by, ex, ey, SNOW_BASE, 2)
                    pLine(lay, bx, by, ex, ey, SNOW_HI, 1)

    for ang in (0, 60, 120):
        arm(ang)
        arm(ang + 180)
    # 中心六边形 + 亮星
    fill_ellipse(lay, cx, cy, 2.4, 2.4, SNOW_BASE)
    outline_paste(img, lay, C("#4E7B8C"), 1)
    # 中心亮芯 + 六个端点小晶点
    fill_ellipse(img, cx, cy, 1.5, 1.5, SNOW_HI)
    put_px(img, cx, cy, WHITE)
    for ang in range(0, 360, 60):
        a = math.radians(ang)
        ex, ey = cx + math.cos(a) * 6.4, cy + math.sin(a) * 6.4
        put_px(img, ex, ey, WHITE)
        put_px(img, ex - 1, ey, SNOW_SHADE)
    # 冷蓝小点（点缀）
    put_px(img, 3, 8, SNOW_SHADE2)
    put_px(img, 12, 8, SNOW_SHADE2)
    put_px(img, 8, 2, SNOW_SHADE)
    put_px(img, 8, 13, SNOW_SHADE)
    # 中心暖白十字高光
    put_px(img, 7, 7, WHITE)
    put_px(img, 8, 7, WHITE)
    put_px(img, 7, 8, WHITE)
    put_px(img, 8, 8, WHITE)
    return zero_transparent_rgb(img)


def build_particle_rain_drop(W=4, H=12):
    """雨滴粒子 4×12：2–3px 宽青色雨滴 + 深蓝描边 + 左侧白高光（透明底，四角透明）。"""
    img = new_rgba(W, H)
    D = C("#32667F")   # 深蓝描边
    H_ = C("#EAF8FA")  # 亮面
    M_ = C("#9AD8E2")  # 中间
    B_ = C("#5AA6BF")  # 暗面
    W_ = C("#FFFFFF")
    rows = [
        "..D.",
        ".DHD",
        ".DMD",
        ".DMD",
        ".DHD",
        "DHMD",
        "DWMD",
        "DHMD",
        "DHMD",
        ".DMD",
        ".DBD",
        "..D.",
    ]
    for y, row in enumerate(rows):
        assert len(row) == 4, row
        for x, ch in enumerate(row):
            if ch == ".":
                continue
            col = {"D": D, "H": H_, "M": M_, "B": B_, "W": W_}[ch]
            put_px(img, x, y, col)
    return zero_transparent_rgb(img)


def build_particle_heat_shimmer(W=16, H=16):
    """高温热浪/上升热气 16×16：三条竖向 S 形亮波 + 暖芯 + 轻光晕（半透明，可叠热地面/灶台/路面）。"""
    img = new_rgba(W, H)
    lay = new_rgba(W, H)
    waves = [(3.6, 2, 13, 1.8, 0.2), (8.0, 1, 14, 1.7, 1.9), (12.0, 3, 13, 1.4, 3.5)]
    for wi, (xi, y0, y1, amp, phase) in enumerate(waves):
        for yy in range(y0, y1 + 1):
            t = (yy - y0) / max(1, (y1 - y0))
            env = 0.30 + 0.70 * (math.sin(t * math.pi) ** 0.7)
            a_mid = int((215 if wi == 1 else 180) * env)
            xx = xi + math.sin(t * math.pi * 2.4 + phase) * amp
            cx_i = int(round(xx))
            for (ox, col, ak) in [(-1, ORANGE_HI, 0.38), (0, GOLD_HI, 0.8), (1, GOLD_LIGHT, 1.0)]:
                xx2 = cx_i + ox
                if 0 < xx2 < W - 1 and 0 < yy < H - 1:
                    put_px(lay, xx2, yy, _rgba(col, min(255, int(a_mid * ak))))
            if wi == 1 and 0.28 <= t <= 0.72:
                put_px(lay, cx_i, yy, _rgba(CREAM, min(255, int(a_mid * 1.15))))
        put_px(lay, int(xi), y1, _rgba(ORANGE_HI, 150))
        put_px(lay, int(xi + math.sin(phase) * amp), y0, _rgba(WHITE, 180))
    img.alpha_composite(lay)
    # 轻量横向热纹 / 顶部小热汽
    for (x, y, c, a) in [(4, 14, WHITE, 180), (7, 14, GOLD_HI, 200), (10, 14, GOLD_LIGHT, 160),
                         (5, 1, GOLD_HI, 160), (9, 1, WHITE, 150), (12, 2, GOLD_LIGHT, 130)]:
        put_px(img, x, y, _rgba(c, a))
    soft_ellipse(img, 8, 8, 5.5, 5.5, GOLD_LIGHT, 28)
    # 一处全白亮芯（保证 alpha 到 255；其余保持半透明热气感）
    put_px(img, 8, 8, (255, 255, 255, 255))
    put_px(img, 7, 8, (255, 255, 255, 255))
    put_px(img, 8, 7, (255, 246, 224, 255))
    return zero_transparent_rgb(img)


# ---------------------------------------------------------------------------
# 统一构建
# ---------------------------------------------------------------------------

PATCH_BUILDERS = {
    "season_spring_patch": build_spring_patch,
    "season_summer_patch": build_summer_patch,
    "season_autumn_patch": build_autumn_patch,
    "season_winter_patch": build_winter_patch,
}
PATCH_IDS = ["season_spring_patch", "season_summer_patch", "season_autumn_patch", "season_winter_patch"]

PARTICLE_IDS = [
    "particle_spring_petal",
    "particle_summer_pollen",
    "particle_summer_leaf",
    "particle_autumn_leaf",
    "particle_winter_snow",
    "particle_rain_drop",
    "particle_heat_shimmer",
]
PARTICLE_BUILDERS = {
    "particle_spring_petal": build_particle_spring_petal,
    "particle_summer_pollen": build_particle_summer_pollen,
    "particle_summer_leaf": build_particle_summer_leaf,
    "particle_autumn_leaf": build_particle_autumn_leaf,
    "particle_winter_snow": build_particle_winter_snow,
    "particle_rain_drop": build_particle_rain_drop,
    "particle_heat_shimmer": build_particle_heat_shimmer,
}
EXPECTED_SIZE = {
    "season_spring_patch": (128, 64), "season_summer_patch": (128, 64),
    "season_autumn_patch": (128, 64), "season_winter_patch": (128, 64),
    "particle_spring_petal": (12, 12), "particle_summer_pollen": (16, 16),
    "particle_summer_leaf": (16, 16), "particle_autumn_leaf": (16, 16),
    "particle_winter_snow": (16, 16), "particle_rain_drop": (4, 12),
    "particle_heat_shimmer": (16, 16),
}


def build_all():
    """返回 (assets, layers)；assets[name] = RGBA Image。"""
    assets = {}
    for name in PATCH_IDS:
        im = PATCH_BUILDERS[name]()
        assert im.size == EXPECTED_SIZE[name], (name, im.size)
        assets[name] = frame_patch(im)
    for name in PARTICLE_IDS:
        im = PARTICLE_BUILDERS[name]()
        assert im.size == EXPECTED_SIZE[name], (name, im.size)
        assets[name] = im
    return assets


if __name__ == "__main__":
    out = HERE / "preview" / "_debug"
    out.mkdir(parents=True, exist_ok=True)
    assets = build_all()
    for n, im in assets.items():
        im.save(out / f"{n}.png")
    print("built", len(assets), "items ->", out)
