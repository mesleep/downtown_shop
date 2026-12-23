"""原创像素绘制工具箱：硬边、无抗锯齿的 Pillow 原语与纹理辅助。

约定：
- 坐标/尺寸均为整数像素；x 向右、y 向下；矩形以左上角 + 宽高表示。
- 不调用 resize/blur 等会产生抗锯齿的缩放（预览放大只用 NEAREST）。
- 所有贴图绘制都在最终分辨率 1:1 上进行。
"""
from __future__ import annotations

import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from palette import INK, alpha

BAYER4 = np.array(
    [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5],
    ],
    dtype=np.float32,
) / 16.0


def col(c):
    """接受 #RRGGBB / (r,g,b) / (r,g,b,a) -> RGBA tuple。"""
    if isinstance(c, str):
        h = c.lstrip("#")
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
    if len(c) == 3:
        return (c[0], c[1], c[2], 255)
    return tuple(c)


def new(w, h, fill=None):
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    if fill is not None:
        img.paste(col(fill), (0, 0, w, h))
    return img


def px(img, x, y, color):
    x, y = int(x), int(y)
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), col(color))


def px_safe(img, x, y, color):
    """仅在目标像素已不透明时改色（用于细节叠色不越界）。"""
    x, y = int(x), int(y)
    if 0 <= x < img.width and 0 <= y < img.height:
        cur = img.getpixel((x, y))
        if cur[3] > 0:
            img.putpixel((x, y), col(color))


def rect(img, x, y, w, h, color):
    if w <= 0 or h <= 0:
        return
    x, y, w, h = int(x), int(y), int(w), int(h)
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(img.width, x + w), min(img.height, y + h)
    if x1 <= x0 or y1 <= y0:
        return
    img.paste(col(color), (x0, y0, x1, y1))


def frame(img, x, y, w, h, color, t=1):
    rect(img, x, y, w, t, color)
    rect(img, x, y + h - t, w, t, color)
    rect(img, x, y, t, h, color)
    rect(img, x + w - t, y, t, h, color)


def hline(img, x0, x1, y, color, t=1):
    if x1 < x0:
        x0, x1 = x1, x0
    rect(img, x0, y, x1 - x0 + 1, t, color)


def vline(img, x, y0, y1, color, t=1):
    if y1 < y0:
        y0, y1 = y1, y0
    rect(img, x, y0, t, y1 - y0 + 1, color)


def _color_rgb(color):
    c = col(color)
    return c[:3]


def rrect(img, x, y, w, h, r, color):
    """硬边圆角矩形填充（ImageDraw 1x 无抗锯齿）。"""
    if w <= 0 or h <= 0:
        return
    r = max(0, min(int(r), w // 2, h // 2))
    mask = Image.new("L", (int(w), int(h)), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, int(w) - 1, int(h) - 1], radius=r, fill=255)
    img.paste(col(color), (int(x), int(y)), mask)


def rrect_outline(img, x, y, w, h, r, fill, outline=INK, t=2):
    rrect(img, x, y, w, h, r, outline)
    rrect(img, x + t, y + t, w - 2 * t, h - 2 * t, max(0, r - t), fill)


def ellipse(img, cx, cy, rx, ry, color):
    if rx <= 0 or ry <= 0:
        return
    x0, y0, x1, y1 = int(cx - rx), int(cy - ry), int(cx + rx), int(cy + ry)
    if x1 < 0 or y1 < 0 or x0 >= img.width or y0 >= img.height:
        return
    ImageDraw.Draw(img).ellipse([x0, y0, x1, y1], fill=col(color))


def ellipse_outline(img, cx, cy, rx, ry, fill, outline=INK, t=2):
    ellipse(img, cx, cy, rx, ry, outline)
    ellipse(img, cx, cy, rx - t, ry - t, fill)


def poly(img, pts, color):
    pts = [(int(round(px_)), int(round(py_))) for px_, py_ in pts]
    if len(pts) < 3:
        return
    ImageDraw.Draw(img).polygon(pts, fill=col(color))


def line(img, pts, color, width=1):
    pts = [(int(round(x)), int(round(y))) for x, y in pts]
    if len(pts) < 2:
        return
    ImageDraw.Draw(img).line(pts, fill=col(color), width=width)


def _clip_line(x0, y0, x1, y1, w, h):
    return x0, y0, x1, y1, w, h


def pixel_line(img, x0, y0, x1, y1, color, thick=1):
    """Bresenham 硬边直线；thick=2 时向右下各补 1px 形成 2px 实线。"""
    c = col(color)
    x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
    dx, dy = abs(x1 - x0), abs(y1 - y0)
    sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
    err = dx - dy
    while True:
        px(img, x0, y0, c)
        if thick >= 2:
            px(img, x0 + 1, y0, c)
            px(img, x0, y0 + 1, c)
            if thick >= 3:
                px(img, x0 + 1, y0 + 1, c)
                px(img, x0 + 2, y0, c)
                px(img, x0, y0 + 2, c)
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * err
        if e2 > -dy:
            err -= dy
            x0 += sx
        if e2 < dx:
            err += dx
            y0 += sy


def dashed_line(img, x0, y0, x1, y1, color, dash=3, gap=2, thick=1):
    """沿轴向或斜向的虚线（按步长沿 Bresenham 取样）。"""
    c = col(color)
    steps = max(abs(x1 - x0), abs(y1 - y0))
    if steps == 0:
        px(img, x0, y0, c)
        return
    for i in range(steps + 1):
        if (i // max(1, dash)) % 2 == 0:
            pass
        if (i % (dash + gap)) < dash:
            x = round(x0 + (x1 - x0) * i / steps)
            y = round(y0 + (y1 - y0) * i / steps)
            px(img, x, y, c)
            if thick >= 2:
                px(img, x + 1, y, c)
                px(img, x, y + 1, c)


def outlined(layer, color=INK, t=1, threshold=128):
    """给任意透明图层加外部硬边描边（Chebyshev 膨胀）。返回新图层。"""
    a = layer.getchannel("A").point(lambda v: 255 if v >= threshold else 0)
    grow = a.filter(ImageFilter.MaxFilter(2 * t + 1))
    base = Image.new("RGBA", layer.size, col(color))
    base.putalpha(grow)
    base.alpha_composite(layer)
    return base


def outlined_inplace_under(layer, color=INK, t=1, threshold=128):
    """把描边垫在原图层下面（原地 alpha 合成）。"""
    out = outlined(layer, color, t, threshold)
    layer.paste(out, (0, 0))


def silhouette(layer, color=INK, t=1, threshold=128):
    """仅返回从图层 alpha 膨胀 t 像素得到的单色轮廓层。"""
    a = layer.getchannel("A").point(lambda v: 255 if v >= threshold else 0)
    grow = a.filter(ImageFilter.MaxFilter(2 * t + 1))
    base = Image.new("RGBA", layer.size, col(color))
    base.putalpha(grow)
    return base


def overlay_layer(img, layer, x=0, y=0):
    """把 RGBA 图层 alpha 合成到 img（就地）。"""
    img.alpha_composite(layer, dest=(int(x), int(y)))


def blend_region(img, x, y, w, h, color, alpha_val):
    """半透明纯色矩形叠加（就地，alpha 混合）。"""
    x, y, w, h = int(x), int(y), int(w), int(h)
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(img.width, x + w), min(img.height, y + h)
    if x1 <= x0 or y1 <= y0:
        return
    region = img.crop((x0, y0, x1, y1)).convert("RGBA")
    lay = Image.new("RGBA", (x1 - x0, y1 - y0), (color[0], color[1], color[2], int(alpha_val)))
    region.alpha_composite(lay)
    img.paste(region, (x0, y0))


def dither_region(img, x, y, w, h, color, alpha_val=255, density=0.5, offset=(0, 0), mode="bayer"):
    """有序抖动/随机点阵叠加（半透明或实色），用于光斑、阴影、旧墙颗粒。"""
    x, y, w, h = int(x), int(y), int(w), int(h)
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(img.width, x + w), min(img.height, y + h)
    if x1 <= x0 or y1 <= y0:
        return
    region = np.array(img.crop((x0, y0, x1, y1)).convert("RGBA"), dtype=np.float32)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    if mode == "bayer":
        thr = BAYER4[(yy + offset[1]) % 4, (xx + offset[0]) % 4]
        mask = thr < density
    elif mode == "checker":
        mask = ((xx + offset[0] + yy + offset[1]) % 2) == 0
        if density >= 1.0:
            mask[:] = True
    elif mode == "sparse":
        rng = np.random.default_rng((x0 * 73856093) ^ (y0 * 19349663) ^ (w * 83492791) ^ int(density * 1e6))
        mask = rng.random((y1 - y0, x1 - x0)) < density
    else:
        raise ValueError(mode)
    cc = col(color)
    a = (np.float32(cc[3]) / 255.0) if alpha_val >= 255 else (np.float32(alpha_val) / 255.0)
    if alpha_val < 255 and cc[3] < 255:
        a = np.float32(alpha_val) / 255.0 * np.float32(cc[3]) / 255.0
    src = np.array([cc[0], cc[1], cc[2]], dtype=np.float32)
    dst_rgb = region[..., :3]
    dst_a = region[..., 3:4] / 255.0
    m = mask[..., None].astype(np.float32) * a
    out_rgb = src * m + dst_rgb * (1.0 - m)
    out_a = m + dst_a * (1.0 - m)
    region[..., :3] = out_rgb
    region[..., 3:4] = out_a * 255.0
    out = Image.fromarray(np.clip(region, 0, 255).astype(np.uint8), "RGBA")
    img.paste(out, (x0, y0))


def soft_glow(img, cx, cy, rx, ry, color, max_alpha=90, rings=5, dither=True):
    """硬边像素光晕：同心椭圆 + 抖动过渡（不用模糊）。"""
    cc = col(color)
    for i in range(rings, 0, -1):
        t = i / rings
        ex, ey = int(rx * t), int(ry * t)
        a = int(max_alpha * (1.0 - t * 0.72))
        tmp = Image.new("RGBA", (ex * 2 + 1, ey * 2 + 1), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).ellipse([0, 0, ex * 2, ey * 2], fill=(cc[0], cc[1], cc[2], a))
        img.alpha_composite(tmp, dest=(int(cx - ex), int(cy - ey)))
        if dither:
            dither_region(img, cx - ex, cy - ey, ex * 2 + 1, ey * 2 + 1, cc, max_alpha=max(0, a // 2),
                          density=0.35, mode="bayer")


def speckle(img, x, y, w, h, colors, count, seed=1, max_len=3, horizontal=True, block=1):
    """石材/墙面颗粒：确定性地撒短横纹或小方块（不透明，颜色取自同色系）。"""
    rng = random.Random(seed)
    for _ in range(count):
        cx = rng.randint(x, x + w - 1)
        cy = rng.randint(y, y + h - 1)
        length = rng.randint(1, max_len)
        c = colors[rng.randrange(len(colors))]
        for k in range(length):
            if horizontal:
                px(img, cx + k, cy, c)
                if block > 1:
                    rect(img, cx + k, cy, 1, block, c)
            else:
                px(img, cx, cy + k, c)
                if block > 1:
                    rect(img, cx, cy + k, block, 1, c)


def checker(img, x, y, w, h, c1, c2, cell=2):
    for yy in range(y, y + h, cell):
        for xx in range(x, x + w, cell):
            c = c1 if ((xx - x) // cell + (yy - y) // cell) % 2 == 0 else c2
            rect(img, xx, yy, min(cell, x + w - xx), min(cell, y + h - yy), c)


def checker_bg(w, h, c1=(48, 66, 68, 255), c2=(58, 78, 79, 255), cell=12):
    img = Image.new("RGBA", (w, h), col(c1))
    for yy in range(0, h, cell):
        for xx in range(0, w, cell):
            if (xx // cell + yy // cell) % 2 == 1:
                rect(img, xx, yy, cell, cell, c2)
    return img


def scale_nearest(img, factor):
    if factor == 1:
        return img.copy()
    return img.resize((img.width * factor, img.height * factor), Image.Resampling.NEAREST)


def save_png(img, path):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    if img.mode != "RGBA":
        img = img.convert("RGBA")
    img.save(path, "PNG", optimize=True)


def paste_rgba(dst, src, x, y):
    dst.alpha_composite(src, dest=(int(x), int(y)))


def crop_alpha_bbox(img):
    return img.getbbox()


def strip_alpha_edges(img, threshold=8):
    """调试：把全透明像素 RGB 归一化为 0（避免某些查看器把透明区当黑底/彩边）。"""
    arr = np.array(img.convert("RGBA"))
    arr[arr[..., 3] <= threshold] = 0
    return Image.fromarray(arr, "RGBA")


def load_sprite(path):
    return Image.open(path).convert("RGBA")
