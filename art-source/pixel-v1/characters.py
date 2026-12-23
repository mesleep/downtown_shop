"""原创像素角色：6 位角色 × 8 方向 × 2 帧（idle / walk）。

规格：
- 单格 48×72（最终 PNG 像素 = 设计像素 1:1；相对场景的细密度，角色采用更精致的 1px 五官 +
  2px 粗轮廓与 2–3px 色块，即“2x 密度”绘制口径）。
- 8 方向顺序：down, down_left, left, up_left, up, up_right, right, down_right。
- 2 帧：row0 idle，row1 walk。sheet = 384×144。
- 原点/锚点：每格底部中心 (24, 68)（可见鞋底描边约在 y=67–68，阴影在 y=64–69），
  底部保留 ≥2px 透明边距。场景接入时建议 anchor=(0.5, 0)，并让世界坐标落在脚底。
- 右半侧（up_right/right/down_right）由左半侧镜像得到，保证朝向与造型一致。

全部为代码原创绘制：不使用任何外部图片、字体或 AI 生成内容。
"""
from __future__ import annotations

import math
import os

from PIL import Image

from palette import *  # noqa: F401,F403
from pixelkit import *  # noqa: F401,F403

CELL_W, CELL_H = 48, 72
SHEET_W, SHEET_H = CELL_W * 8, CELL_H * 2
DIR_ORDER = ["down", "down_left", "left", "up_left", "up", "up_right", "right", "down_right"]
FRAME_ORDER = ["idle", "walk"]
CHARACTER_IDS = [
    "player",
    "employee",
    "customer_student",
    "customer_resident",
    "customer_office_worker",
    "customer_frugal_resident",
]


class Char:
    def __init__(self, **kw):
        self.__dict__.update(kw)


# ---------------------------------------------------------------------------
# 角色设定（配色 + 发型 + 服饰部件）。比例骨架完全一致，仅换装与配色。
# ---------------------------------------------------------------------------

def _c(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def _make_specs():
    specs = {}

    # 主角：深发、奶油色卷袖衬衫 + 暖棕工作围裙、深青裤、棕鞋、砖红小笔与店铺胸针
    specs["player"] = Char(
        id="player", name="主角（年轻店主）",
        skin=SKIN_LIGHT, skin_light=SKIN_HI, skin_mid=SKIN, skin_shade=SKIN_MID,
        hair=HAIR_DARK, hair_dark=_c("#231E23"), hair_light=HAIR_BROWN, hair_hi=HAIR_MID,
        top=CREAM_MID, top_light=CREAM, top_dark=CREAM_DARK, top_shade=CREAM_SHADOW,
        apron=WOOD_LIGHT, apron_light=WOOD_HI, apron_dark=WOOD, apron_shade=WOOD_MID,
        strap=WOOD_DARK, apron_pocket=WOOD_MID,
        pants=_c("#40595C"), pants_light=_c("#587478"), pants_dark=_c("#2E4448"),
        shoe=WOOD_DARK, shoe_light=WOOD_MID, shoe_sole=WOOD_DEEP,
        outer="shirt", sleeve="rolled", apron_kind="bib", hair_kind="messy", hat=None,
        bag=None, backpack=False, scarf=False, glasses=False, earrings=False,
        moustache=False, tie=False, badge=False,
        accent=BRICK, accent_hi=BRICK_LIGHT, accent_dark=BRICK_DARK,
        bag_colors=None, hat_colors=None,
    )

    # 年轻店员：栗色波波头 + 青绿工作帽与围裙、奶油衬衫、金色胸牌、低马尾
    specs["employee"] = Char(
        id="employee", name="年轻店员",
        skin=SKIN_LIGHT, skin_light=SKIN_HI, skin_mid=SKIN, skin_shade=SKIN_MID,
        hair=HAIR_MID, hair_dark=HAIR_BROWN, hair_light=HAIR_LIGHT, hair_hi=HAIR_HI,
        top=CREAM, top_light=WHITE, top_dark=CREAM_MID, top_shade=CREAM_DARK,
        apron=TEAL, apron_light=TEAL_LIGHT, apron_dark=TEAL_MID, apron_shade=TEAL_DARK,
        strap=TEAL_DARK, apron_pocket=CREAM_MID,
        pants=_c("#3E4D5B"), pants_light=_c("#566878"), pants_dark=_c("#2D3944"),
        shoe=_c("#8A5A3C"), shoe_light=_c("#AC7650"), shoe_sole=_c("#5C3B2A"),
        outer="shirt", sleeve="short", apron_kind="bib", hair_kind="bob",
        hat="work_cap", bag=None, backpack=False, scarf=False, glasses=False,
        earrings=False, moustache=False, tie=False, badge=True,
        accent=GOLD, accent_hi=GOLD_LIGHT, accent_dark=GOLD_DARK,
        hat_colors=dict(base=TEAL_MID, light=TEAL, hi=TEAL_LIGHT, dark=TEAL_DARK,
                        visor=TEAL_DEEP, band=CREAM, emblem=GOLD_LIGHT),
        bag_colors=None,
    )

    # 学生：亮蓝学生帽 + 白蓝运动外套 + 红领巾 + 橙棕大书包、黑短发
    specs["customer_student"] = Char(
        id="customer_student", name="学生顾客",
        skin=SKIN_LIGHT, skin_light=SKIN_HI, skin_mid=SKIN, skin_shade=SKIN_MID,
        hair=HAIR_DARK, hair_dark=_c("#231E23"), hair_light=HAIR_BROWN, hair_hi=HAIR_MID,
        top=_c("#4C8FB8"), top_light=_c("#72B4D6"), top_dark=_c("#38719A"), top_shade=_c("#2B5A7E"),
        apron=None, apron_light=None, apron_dark=None, apron_shade=None, strap=None, apron_pocket=None,
        pants=INDIGO_DARK, pants_light=INDIGO, pants_dark=_c("#2A304F"),
        shoe=CREAM, shoe_light=WHITE, shoe_sole=_c("#8FA3AB"), shoe_accent=BLUE,
        outer="track", sleeve="long", apron_kind=None, hair_kind="short",
        hat="school_cap", bag=None, backpack=True, scarf=True, glasses=False,
        earrings=False, moustache=False, tie=False, badge=False,
        accent=BRICK, accent_hi=_c("#EE6B58"), accent_dark=BRICK_DARK,
        hat_colors=dict(base=_c("#4A8DB5"), light=_c("#6DB2D4"), hi=_c("#A4DCEB"),
                        dark=_c("#346E94"), visor=_c("#2B5A7E"), band=CREAM, emblem=GOLD_LIGHT),
        bag_colors=dict(base=_c("#D17A3E"), light=_c("#EDA15F"), hi=_c("#F8C184"),
                        dark=_c("#A85A2E"), shade=_c("#824422"), pocket=CREAM_MID,
                        strap=_c("#B6632F"), buckle=GOLD),
    )

    # 普通居民：暖橙开衫 + 奶油内搭、棕色低发髻、斜挎小布包、金耳钉
    specs["customer_resident"] = Char(
        id="customer_resident", name="普通居民",
        skin=SKIN_LIGHT, skin_light=SKIN_HI, skin_mid=SKIN, skin_shade=SKIN_MID,
        hair=_c("#6B4938"), hair_dark=_c("#4B332D"), hair_light=_c("#8F6648"), hair_hi=_c("#B58A5F"),
        top=ORANGE, top_light=ORANGE_HI, top_dark=ORANGE_DARK, top_shade=_c("#A65C2E"),
        apron=None, apron_light=None, apron_dark=None, apron_shade=None, strap=None, apron_pocket=None,
        pants=_c("#7E5B45"), pants_light=_c("#9B7659"), pants_dark=_c("#5F4334"),
        shoe=_c("#6E4633"), shoe_light=_c("#8E5E45"), shoe_sole=_c("#4B2F26"),
        outer="cardigan", sleeve="long", apron_kind=None, hair_kind="bun",
        hat=None, bag="hip", backpack=False, scarf=False, glasses=False,
        earrings=True, moustache=False, tie=False, badge=False,
        accent=BRICK, accent_hi=BRICK_LIGHT, accent_dark=BRICK_DARK,
        hat_colors=None,
        bag_colors=dict(base=_c("#D9BB88"), light=_c("#F0D5A3"), dark=_c("#B1925F"),
                        strap=_c("#9A7C54"), buckle=GOLD, hi=_c("#FBE9C0")),
    )

    # 上班族：白衬衫 + 淡紫/靛蓝西装外套、青绿领带、方框眼镜、深灰西裤、棕色公文包
    specs["customer_office_worker"] = Char(
        id="customer_office_worker", name="上班族顾客",
        skin=SKIN_LIGHT, skin_light=SKIN_HI, skin_mid=SKIN, skin_shade=SKIN_MID,
        hair=HAIR_DARK, hair_dark=_c("#221E24"), hair_light=HAIR_BROWN, hair_hi=HAIR_MID,
        top=INDIGO, top_light=INDIGO_LIGHT, top_dark=INDIGO_DARK, top_shade=_c("#2C314D"),
        apron=None, apron_light=None, apron_dark=None, apron_shade=None, strap=None, apron_pocket=None,
        pants=_c("#3F4A54"), pants_light=_c("#586570"), pants_dark=_c("#2C353D"),
        shoe=WOOD_DARK, shoe_light=WOOD_MID, shoe_sole=WOOD_DEEP,
        outer="blazer", sleeve="long", apron_kind=None, hair_kind="sidepart",
        hat=None, bag="briefcase", backpack=False, scarf=False, glasses=True,
        earrings=False, moustache=False, tie=True, badge=False,
        accent=TEAL, accent_hi=TEAL_LIGHT, accent_dark=TEAL_DARK,
        hat_colors=None,
        bag_colors=dict(base=_c("#A86B3F"), light=_c("#CE9059"), hi=_c("#E6B27B"),
                        dark=_c("#7A4A2E"), shade=_c("#5A3522"), clasp=GOLD, handle=_c("#6E452D")),
    )

    # 节俭型居民：灰绿拉链外套、灰发 + 橄榄棕鸭舌帽、灰胡子、米色布包（砖红条 + 绿补丁）
    specs["customer_frugal_resident"] = Char(
        id="customer_frugal_resident", name="节俭型居民",
        skin=SKIN, skin_light=SKIN_LIGHT, skin_mid=SKIN_MID, skin_shade=SKIN_SHADE,
        hair=HAIR_GREY, hair_dark=_c("#666A68"), hair_light=_c("#B0AEA2"), hair_hi=_c("#D3D0C2"),
        top=_c("#9DB595"), top_light=_c("#BDD0B1"), top_dark=_c("#7C967A"), top_shade=_c("#627B65"),
        apron=None, apron_light=None, apron_dark=None, apron_shade=None, strap=None, apron_pocket=None,
        pants=_c("#6E5F51"), pants_light=_c("#8B7B68"), pants_dark=_c("#52463C"),
        shoe=_c("#5F4635"), shoe_light=_c("#7E604A"), shoe_sole=_c("#3F2D24"),
        outer="zip", sleeve="long", apron_kind=None, hair_kind="grey",
        hat="flat_cap", bag="tote", backpack=False, scarf=False, glasses=False,
        earrings=False, moustache=True, tie=False, badge=False,
        accent=BRICK, accent_hi=BRICK_LIGHT, accent_dark=BRICK_DARK,
        hat_colors=dict(base=_c("#8B7C5C"), light=_c("#A99A76"), hi=_c("#C5B68E"),
                        dark=_c("#6B5F46"), visor=_c("#5C503B"), band=_c("#75684D"), button=_c("#6B5F46")),
        bag_colors=dict(base=_c("#E3CFA5"), light=_c("#F6E6C3"), dark=_c("#C2AC80"),
                        stripe=BRICK, stripe_dark=BRICK_DARK, patch=LEAF, patch_light=LEAF_LIGHT,
                        strap=_c("#B9A379"), hi=_c("#FBF0D6")),
    )

    return specs


SPECS = _make_specs()


# ---------------------------------------------------------------------------
# 通用小部件
# ---------------------------------------------------------------------------

def _shadow(base):
    """脚下椭圆投影（半透明、硬边、无模糊），保持在格内 y=63..69。"""
    for rx, ry, a in ((15, 3, 42), (11, 2, 46), (7, 2, 40)):
        lay = new(CELL_W, CELL_H)
        ellipse(lay, 24, 66, rx, ry, (18, 30, 32, a))
        base.alpha_composite(lay)


def _commit(base, layer, t=2, outline=INK, threshold=128):
    base.alpha_composite(outlined(layer, outline, t, threshold))


def _hand(layer, x, y, c, r=3, shadow=True):
    """圆润小手：位于 (x,y) 中心；左上高光、右下阴影。"""
    ellipse(layer, x, y, r, r, c.skin)
    px(layer, x - r + 1, y - 1, c.skin_light)
    if shadow:
        rect(layer, x, y + r - 1, r, 1, c.skin_shade)
        px(layer, x + r - 1, y, c.skin_shade)


# ---------------------------------------------------------------------------
# 正面头部 / 五官 / 发型（down）
# ---------------------------------------------------------------------------

def _face_features_front(base, c, cx=24, eye_y=22, eye_dx=6, dy=0, style="normal"):
    """在已完成的头部上绘制正面五官（3/4 视图复用：cx/eye_dx 控制脸部朝向偏移）。"""
    ey = eye_y + dy
    lx, rx = cx - eye_dx, cx + eye_dx
    # 眉毛（柔和 4px，位于刘海下缘）
    brow_col = c.hair_light if c.hair_kind == "grey" else c.hair
    hline(base, lx - 2, lx + 1, ey - 2, brow_col)
    hline(base, rx - 1, rx + 2, ey - 2, brow_col)
    # 眼睛（3×4 圆润豆豆眼：深色主体 + 左上高光 + 暖色反光 + 圆底）
    for ex in (lx, rx):
        rect(base, ex - 1, ey, 3, 3, c.hair_dark)
        px(base, ex, ey + 3, c.hair_dark)
        px(base, ex - 1, ey, WHITE)
        px(base, ex, ey + 2, c.hair_light)
        px(base, ex - 1, ey + 1, c.hair_light)
    # 腮红（柔和小圆块）
    for bx, flip in ((lx - 4, 1), (rx + 1, -1)):
        rect(base, bx, ey + 4, 3, 1, BLUSH)
        rect(base, bx + (1 if flip == 1 else 0), ey + 5, 2, 1, BLUSH)
        if c.skin == SKIN and flip == 1:
            pass
    # 鼻子（1px 小鼻影）
    px(base, cx, ey + 4, c.skin_shade)
    # 嘴
    my = ey + 6
    if c.moustache:
        rect(base, cx - 2, my - 1, 5, 1, c.hair)
        px(base, cx - 3, my - 1, c.hair_dark)
        px(base, cx + 3, my - 1, c.hair_dark)
        px(base, cx - 1, my + 1, LIP)
        px(base, cx + 1, my + 1, LIP)
        px(base, cx, my + 1, c.skin_shade)
    else:
        px(base, cx - 1, my, LIP)
        px(base, cx, my + 1, LIP)
        px(base, cx + 1, my, LIP)
        px(base, cx, my, c.skin_shade)
    # 眼镜（上班族）：细框 + 镜片高光
    if c.glasses:
        frame = INK_SOFT
        for ex in (lx, rx):
            f = new(CELL_W, CELL_H)
            x0, x1 = ex - 3, ex + 3
            y0, y1 = ey - 2, ey + 4
            hline(f, x0, x1, y0, frame)
            hline(f, x0, x1, y1, frame)
            vline(f, x0, y0, y1, frame)
            vline(f, x1, y0, y1, frame)
            # 内外角圆化：去掉四角像素
            px(f, x0, y0, (0, 0, 0, 0))
            px(f, x1, y0, (0, 0, 0, 0))
            px(f, x0, y1, (0, 0, 0, 0))
            px(f, x1, y1, (0, 0, 0, 0))
            # 镜片反光与下缘淡蓝
            px(f, x0 + 1, y0 + 1, SKY_HI)
            px(f, x0 + 2, y0 + 1, SKY_LIGHT)
            px(f, x1 - 1, y1 - 1, SKY_LIGHT)
            base.alpha_composite(f)
        hline(base, lx + 4, rx - 4, ey - 1, frame)
        hline(base, lx + 4, rx - 4, ey, frame)
        # 镜腿
        px(base, lx - 4, ey - 1, frame)
        px(base, lx - 5, ey - 1, frame)
        px(base, rx + 4, ey - 1, frame)
        px(base, rx + 5, ey - 1, frame)
        px(base, lx - 5, ey, frame)
        px(base, rx + 5, ey, frame)


def _head_front_base(base, c, dy=0, dx=0, cx=24):
    """正面头基底：小耳朵（右下耳垂）→ 圆脸 → 描边。"""
    ears = new(CELL_W, CELL_H)
    for ex, sgn in ((cx - 13, -1), (cx + 13, 1)):
        ellipse(ears, ex + dx, 24 + dy, 2, 3, c.skin)
        px(ears, ex + dx, 26 + dy, c.skin_shade)
        px(ears, ex + dx + sgn, 25 + dy, c.skin_mid)
    if c.earrings:
        rect(ears, cx - 16 + dx, 26 + dy, 2, 2, GOLD)
        px(ears, cx - 16 + dx, 26 + dy, GOLD_HI)
        rect(ears, cx + 14 + dx, 26 + dy, 2, 2, GOLD)
        px(ears, cx + 14 + dx, 26 + dy, GOLD_HI)
    _commit(base, ears, t=2)

    head = new(CELL_W, CELL_H)
    rrect(head, cx - 12 + dx, 11 + dy, 24, 23, 9, c.skin)
    # 下颌与右颊淡阴影
    rrect(head, cx - 7 + dx, 32 + dy, 14, 2, 1, c.skin_mid)
    rrect(head, cx + 10 + dx, 21 + dy, 2, 8, 1, c.skin_mid)
    # 左上额角柔光
    rect(head, cx - 10 + dx, 18 + dy, 2, 3, c.skin_light)
    _commit(base, head, t=2)


# ---- 正面发型/帽子：硬边独立图层 + 2px 描边；刘海止于眉上，保证五官清晰 --------

def _hair_front(base, c, dy=0, dx=0, cx=24):
    kind = c.hair_kind
    h = new(CELL_W, CELL_H)
    x = cx + dx

    if kind == "messy":
        # 主角：蓬松深棕短发，左分参差刘海 + 头顶呆毛 + 短鬓角
        rrect(h, x - 12, 9 + dy, 25, 10, 6, c.hair)
        ellipse(h, x, 14 + dy, 12, 7, c.hair)
        # 两侧短鬓角
        poly(h, [(x - 13, 13 + dy), (x - 10, 14 + dy), (x - 10, 22 + dy), (x - 12, 24 + dy), (x - 13, 19 + dy)], c.hair)
        poly(h, [(x + 10, 14 + dy), (x + 13, 13 + dy), (x + 13, 19 + dy), (x + 12, 24 + dy), (x + 10, 22 + dy)], c.hair)
        # 参差刘海（发梢到 y=17，描边后到 19，眉眼区留白）
        fringe = [
            (x - 12, 13 + dy), (x - 11, 18 + dy), (x - 9, 16 + dy), (x - 7, 18 + dy),
            (x - 5, 15 + dy), (x - 3, 17 + dy), (x, 15 + dy), (x + 2, 18 + dy),
            (x + 5, 15 + dy), (x + 7, 17 + dy), (x + 9, 15 + dy), (x + 11, 17 + dy),
            (x + 12, 13 + dy), (x + 9, 9 + dy), (x - 8, 9 + dy),
        ]
        poly(h, fringe, c.hair)
        # 呆毛两撮（右侧翘起）
        poly(h, [(x + 2, 9 + dy), (x + 5, 5 + dy), (x + 7, 5 + dy), (x + 6, 10 + dy)], c.hair)
        poly(h, [(x + 6, 9 + dy), (x + 10, 6 + dy), (x + 11, 7 + dy), (x + 8, 11 + dy)], c.hair)
        # 高光（左上受光）
        rect(h, x - 8, 10 + dy, 4, 2, c.hair_light)
        rect(h, x - 10, 12 + dy, 2, 3, c.hair_light)
        px(h, x - 7, 10 + dy, c.hair_hi)
        px(h, x - 9, 12 + dy, c.hair_hi)
        rect(h, x - 3, 11 + dy, 3, 1, c.hair_light)
        rect(h, x - 1, 14 + dy, 2, 2, c.hair_light)
        px(h, x + 4, 14 + dy, c.hair_light)
        px(h, x + 8, 13 + dy, c.hair_light)
        rect(h, x + 8, 17 + dy, 3, 4, c.hair_dark)
        rect(h, x - 11, 20 + dy, 2, 3, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "bob":
        # 店员：栗色波波头（两侧垂到下颌）+ 青绿工作帽
        hc = c.hat_colors
        # 两侧发束（先画，帽与刘海压在上面）
        rrect(h, x - 14, 16 + dy, 6, 14, 3, c.hair)
        rrect(h, x + 9, 16 + dy, 6, 14, 3, c.hair)
        # 头顶发团
        rrect(h, x - 12, 8 + dy, 25, 11, 6, c.hair)
        # 刘海（短而齐，发梢止于 y=17）
        poly(h, [(x - 11, 14 + dy), (x - 11, 17 + dy), (x - 8, 16 + dy), (x - 6, 18 + dy),
                 (x - 3, 15 + dy), (x, 17 + dy), (x + 3, 15 + dy), (x + 6, 18 + dy),
                 (x + 8, 16 + dy), (x + 11, 17 + dy), (x + 11, 13 + dy)], c.hair)
        # 侧发高光与暗部
        rect(h, x - 13, 18 + dy, 2, 7, c.hair_light)
        px(h, x - 13, 18 + dy, c.hair_hi)
        px(h, x - 12, 22 + dy, c.hair_hi)
        rect(h, x + 12, 20 + dy, 2, 7, c.hair_dark)
        rect(h, x + 10, 20 + dy, 2, 6, c.hair_light)
        # 帽冠（圆顶，y=6..13）
        rrect(h, x - 11, 6 + dy, 23, 9, 5, hc["base"])
        rrect(h, x - 9, 6 + dy, 12, 2, 1, hc["light"])
        rect(h, x - 8, 6 + dy, 3, 2, hc["hi"])
        rrect(h, x + 7, 8 + dy, 4, 6, 2, hc["dark"])
        # 帽带（奶油色 + 金扣）
        rect(h, x - 11, 13 + dy, 23, 2, hc["band"])
        rect(h, x - 8, 13 + dy, 6, 1, WHITE)
        rect(h, x + 9, 14 + dy, 3, 1, hc["dark"])
        # 帽檐
        rrect(h, x - 11, 15 + dy, 23, 3, 1, hc["visor"])
        rect(h, x - 7, 15 + dy, 12, 1, hc["dark"])
        px(h, x - 6, 16 + dy, hc["light"])
        px(h, x - 5, 16 + dy, hc["light"])
        # 帽徽：金边青绿圆扣 + 小叶子形高光
        ellipse(h, x, 10 + dy, 2, 2, hc["emblem"])
        px(h, x - 1, 9 + dy, GOLD_HI)
        px(h, x, 11 + dy, GOLD_DARK)
        px(h, x, 10 + dy, hc["base"])
        _commit(base, h, t=2)

    elif kind == "short":
        # 学生：黑短发（帽下露出的鬓角与发脚）+ 亮蓝学生帽
        hc = c.hat_colors
        rrect(h, x - 13, 15 + dy, 26, 9, 4, c.hair)
        poly(h, [(x - 14, 16 + dy), (x - 10, 16 + dy), (x - 10, 23 + dy), (x - 12, 24 + dy), (x - 14, 21 + dy)], c.hair)
        poly(h, [(x + 10, 16 + dy), (x + 14, 16 + dy), (x + 14, 21 + dy), (x + 12, 24 + dy), (x + 10, 23 + dy)], c.hair)
        # 帽檐下露出的小碎发（在两侧）
        poly(h, [(x - 10, 17 + dy), (x - 8, 17 + dy), (x - 9, 21 + dy), (x - 11, 20 + dy)], c.hair)
        poly(h, [(x + 8, 17 + dy), (x + 10, 17 + dy), (x + 11, 20 + dy), (x + 9, 21 + dy)], c.hair)
        rect(h, x - 12, 19 + dy, 2, 4, c.hair_light)
        px(h, x - 12, 19 + dy, c.hair_hi)
        rect(h, x + 11, 20 + dy, 2, 3, c.hair_dark)
        # 帽冠
        rrect(h, x - 11, 5 + dy, 23, 9, 5, hc["base"])
        rrect(h, x - 9, 5 + dy, 12, 2, 1, hc["light"])
        rect(h, x - 8, 5 + dy, 3, 2, hc["hi"])
        rrect(h, x + 7, 7 + dy, 4, 6, 2, hc["dark"])
        # 奶油帽带
        rect(h, x - 11, 12 + dy, 23, 2, hc["band"])
        rect(h, x - 8, 12 + dy, 5, 1, WHITE)
        rect(h, x + 9, 13 + dy, 3, 1, hc["dark"])
        # 帽檐
        rrect(h, x - 12, 14 + dy, 25, 4, 2, hc["visor"])
        rect(h, x - 9, 14 + dy, 13, 1, hc["base"])
        rect(h, x - 8, 15 + dy, 4, 1, hc["light"])
        # 帽徽小星
        px(h, x, 8 + dy, GOLD_HI)
        px(h, x - 1, 9 + dy, hc["emblem"])
        px(h, x, 9 + dy, hc["emblem"])
        px(h, x + 1, 9 + dy, hc["emblem"])
        px(h, x, 10 + dy, hc["emblem"])
        px(h, x, 9 + dy, GOLD_HI)
        _commit(base, h, t=2)

    elif kind == "bun":
        # 居民：暖棕低发髻（在头后右上露出）+ 砖红发绳 + 斜分柔顺刘海
        h = new(CELL_W, CELL_H)
        # 发髻
        ellipse(h, x + 11, 11 + dy, 5, 5, c.hair)
        ellipse(h, x + 11, 11 + dy, 3, 3, c.hair_light)
        px(h, x + 9, 9 + dy, c.hair_hi)
        px(h, x + 10, 9 + dy, c.hair_hi)
        px(h, x + 12, 13 + dy, c.hair_dark)
        pixel_line(h, x + 9, 13 + dy, x + 13, 12 + dy, c.hair_dark)
        # 砖红发绳（发髻根部）
        poly(h, [(x + 7, 14 + dy), (x + 12, 13 + dy), (x + 13, 15 + dy), (x + 8, 16 + dy)], c.accent)
        px(h, x + 8, 14 + dy, c.accent_hi)
        px(h, x + 12, 15 + dy, c.accent_dark)
        # 头顶与两侧发束
        rrect(h, x - 13, 9 + dy, 25, 10, 6, c.hair)
        ellipse(h, x, 14 + dy, 12, 7, c.hair)
        poly(h, [(x - 13, 14 + dy), (x - 10, 14 + dy), (x - 10, 23 + dy), (x - 12, 25 + dy), (x - 13, 20 + dy)], c.hair)
        poly(h, [(x + 10, 14 + dy), (x + 13, 14 + dy), (x + 13, 20 + dy), (x + 12, 24 + dy), (x + 10, 23 + dy)], c.hair)
        # 斜分刘海（扫向右侧，发梢到 y=17）
        poly(h, [(x - 12, 11 + dy), (x - 12, 17 + dy), (x - 9, 15 + dy), (x - 6, 18 + dy),
                 (x - 2, 15 + dy), (x + 2, 17 + dy), (x + 6, 15 + dy), (x + 10, 17 + dy),
                 (x + 12, 13 + dy), (x + 9, 9 + dy), (x - 8, 9 + dy)], c.hair)
        # 高光与发流
        rrect(h, x - 9, 10 + dy, 7, 2, 1, c.hair_light)
        rect(h, x - 11, 12 + dy, 2, 3, c.hair_light)
        px(h, x - 6, 10 + dy, c.hair_hi)
        px(h, x - 4, 11 + dy, c.hair_hi)
        pixel_line(h, x - 8, 12 + dy, x - 3, 14 + dy, c.hair_dark)
        rect(h, x + 8, 12 + dy, 2, 4, c.hair_light)
        px(h, x + 8, 12 + dy, c.hair_hi)
        pixel_line(h, x + 1, 11 + dy, x + 6, 13 + dy, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "sidepart":
        # 上班族：利落侧分短发（左侧分线，刘海扫向右侧）+ 修短鬓角
        rrect(h, x - 12, 9 + dy, 25, 10, 6, c.hair)
        ellipse(h, x, 14 + dy, 12, 7, c.hair)
        poly(h, [(x - 13, 13 + dy), (x - 10, 13 + dy), (x - 10, 22 + dy), (x - 12, 22 + dy), (x - 13, 18 + dy)], c.hair)
        poly(h, [(x + 10, 13 + dy), (x + 13, 13 + dy), (x + 13, 18 + dy), (x + 12, 22 + dy), (x + 10, 22 + dy)], c.hair)
        # 侧分刘海
        poly(h, [(x - 12, 12 + dy), (x - 12, 17 + dy), (x - 9, 15 + dy), (x - 6, 18 + dy),
                 (x - 2, 15 + dy), (x + 2, 17 + dy), (x + 6, 15 + dy), (x + 10, 17 + dy),
                 (x + 12, 14 + dy), (x + 9, 9 + dy), (x - 8, 9 + dy)], c.hair)
        # 分线
        pixel_line(h, x - 4, 9 + dy, x - 6, 15 + dy, c.hair_dark)
        # 高光
        rect(h, x - 9, 10 + dy, 4, 2, c.hair_light)
        rect(h, x + 1, 11 + dy, 4, 2, c.hair_light)
        px(h, x - 8, 10 + dy, c.hair_hi)
        px(h, x + 2, 11 + dy, c.hair_hi)
        rect(h, x + 9, 13 + dy, 2, 4, c.hair_light)
        rect(h, x + 11, 18 + dy, 2, 3, c.hair_dark)
        px(h, x - 9, 15 + dy, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "grey":
        # 节俭居民：灰白鬓发 + 橄榄棕鸭舌帽（帽冠 + 小帽檐 + 顶扣）
        hc = c.hat_colors
        # 灰发（鬓角与后颈）
        poly(h, [(x - 13, 18 + dy), (x - 10, 17 + dy), (x - 10, 24 + dy), (x - 12, 25 + dy), (x - 13, 22 + dy)], c.hair)
        poly(h, [(x + 10, 17 + dy), (x + 13, 18 + dy), (x + 13, 22 + dy), (x + 12, 25 + dy), (x + 10, 24 + dy)], c.hair)
        rrect(h, x - 12, 17 + dy, 24, 4, 2, c.hair)
        rect(h, x - 13, 19 + dy, 2, 4, c.hair_light)
        px(h, x - 13, 19 + dy, c.hair_hi)
        rect(h, x + 12, 20 + dy, 2, 4, c.hair_dark)
        # 帽冠（比发团略扁，橄榄棕）
        rrect(h, x - 12, 7 + dy, 24, 10, 5, hc["base"])
        rrect(h, x - 10, 7 + dy, 13, 2, 1, hc["light"])
        rect(h, x - 8, 7 + dy, 4, 2, hc["hi"])
        rrect(h, x + 8, 9 + dy, 4, 6, 2, hc["dark"])
        # 帽带
        rect(h, x - 12, 14 + dy, 24, 2, hc["band"])
        rect(h, x - 10, 14 + dy, 8, 1, hc["light"])
        # 帽顶小扣
        rrect(h, x - 2, 5 + dy, 4, 3, 1, hc["button"])
        px(h, x - 1, 5 + dy, hc["hi"])
        px(h, x, 6 + dy, hc["dark"])
        # 小帽檐（圆弧向前）
        rrect(h, x - 10, 16 + dy, 21, 3, 1, hc["visor"])
        rect(h, x - 7, 16 + dy, 10, 1, hc["base"])
        rect(h, x - 6, 17 + dy, 5, 1, hc["light"])
        px(h, x + 9, 17 + dy, hc["dark"])
        # 帽缝线
        pixel_line(h, x - 4, 8 + dy, x - 2, 13 + dy, hc["dark"])
        pixel_line(h, x + 5, 8 + dy, x + 4, 13 + dy, hc["dark"])
        _commit(base, h, t=2)


# ---------------------------------------------------------------------------
# 正面躯干 / 服饰 / 手臂 / 腿脚（down）
# ---------------------------------------------------------------------------

def _sleeve_front(layer, c, side, dy, ay=0, long_override=False):
    """正面一条手臂（袖 + 前臂 + 手）。side=-1 画面左，+1 画面右。ay 为摆动位移。"""
    skin = c.skin
    sleeve_mode = c.sleeve
    if side == -1:
        sx, hx = 9, 12
    else:
        sx, hx = 33, 36
    top_y = 36 + dy + ay
    top_col, top_hi, top_dark = c.top, c.top_light, c.top_dark
    if c.outer == "blazer":
        top_dark = c.top_shade
    if sleeve_mode == "long" or long_override:
        rrect(layer, sx, top_y, 6, 14, 3, top_col)
        rect(layer, sx + 1, top_y + 1, 2, 6, top_hi)
        rect(layer, sx + 4, top_y + 3, 2, 9, top_dark)
        # 袖口
        if c.outer == "track":
            rect(layer, sx + 1, top_y + 12, 5, 2, c.top_shade)
            rect(layer, sx + 1, top_y + 13, 4, 1, CREAM)
            rect(layer, sx + 1, top_y + 5, 4, 2, CREAM)
            px(layer, sx + 3, top_y + 6, CREAM_MID)
        elif c.outer in ("blazer", "zip"):
            rect(layer, sx + 1, top_y + 12, 5, 2, c.top_shade)
            rect(layer, sx + 1, top_y + 13, 3, 1, c.top_light)
        else:
            rect(layer, sx + 1, top_y + 12, 5, 2, c.top_dark)
        _hand(layer, hx, top_y + 17, c, r=3)
    else:
        # 卷袖 / 短袖：露出前臂
        sl_h = 9 if sleeve_mode == "rolled" else 8
        rrect(layer, sx, top_y, 6, sl_h, 3, top_col)
        rect(layer, sx + 1, top_y + 1, 2, 4, top_hi)
        rect(layer, sx + 4, top_y + 2, 2, sl_h - 3, top_dark)
        # 袖口翻边
        rect(layer, sx + 1, top_y + sl_h - 2, 5, 2, c.top_light if sleeve_mode == "rolled" else c.top_dark)
        px(layer, sx + 1, top_y + sl_h - 1, c.top_shade)
        # 前臂
        fy = top_y + sl_h - 1
        rrect(layer, sx + 1, fy, 4, 6, 2, skin)
        rect(layer, sx + 3, fy + 1, 2, 4, c.skin_mid)
        _hand(layer, hx, fy + 6, c, r=3)


def _torso_front(layer, c, dy, walk):
    """正面躯干（上衣 + 围裙/领带/红领巾/开衫等），画在一条图层里统一描边。"""
    top = c.top
    # 基础躯干
    rrect(layer, 13, 34 + dy, 22, 21, 6, top)
    # 左上肩高光
    rrect(layer, 15, 34 + dy, 8, 2, 1, c.top_light)
    rect(layer, 15, 36 + dy, 2, 5, c.top_light)
    # 右侧与下摆暗部
    rrect(layer, 31, 38 + dy, 3, 13, 1, c.top_dark)
    rrect(layer, 16, 51 + dy, 16, 3, 1, c.top_shade)

    outer = c.outer
    if outer == "shirt":
        # 衬衫领口（小圆领）
        poly(layer, [(19, 34 + dy), (24, 39 + dy), (29, 34 + dy), (27, 36 + dy), (24, 37 + dy), (21, 36 + dy)], c.top_dark)
        # 门襟
        vline(layer, 24, 38 + dy, 43 + dy, c.top_dark)
        if c.apron_kind == "bib":
            a, al, ad, ash, st = c.apron, c.apron_light, c.apron_dark, c.apron_shade, c.strap
            # 围裙下摆（腰部以下稍宽）
            rrect(layer, 15, 46 + dy, 18, 12, 4, a)
            rrect(layer, 15, 52 + dy, 18, 5, 4, ad)   # 下摆转暗
            rect(layer, 16, 47 + dy, 2, 6, al)
            rect(layer, 31, 47 + dy, 2, 8, ad)
            # 围裙胸片
            rrect(layer, 18, 38 + dy, 12, 12, 2, a)
            rect(layer, 19, 38 + dy, 2, 9, al)
            rect(layer, 28, 39 + dy, 2, 10, ad)
            # 颈带 / 肩带
            pixel_line(layer, 19, 34 + dy, 20, 38 + dy, st, thick=2)
            pixel_line(layer, 29, 34 + dy, 28, 38 + dy, st, thick=2)
            # 腰带
            rect(layer, 16, 49 + dy, 16, 2, ad)
            rect(layer, 17, 49 + dy, 5, 1, al)
            # 胸片徽记（小围裙口袋/店铺爱心）
            rect(layer, 22, 41 + dy, 4, 3, c.apron_dark)
            px(layer, 22, 41 + dy, c.apron_light)
            px(layer, 25, 41 + dy, c.apron_light)
            px(layer, 23, 42 + dy, c.accent)
            px(layer, 24, 42 + dy, c.accent_hi if hasattr(c, "accent_hi") and c is not None else c.accent)
            px(layer, 23, 43 + dy, c.accent)
            px(layer, 22, 42 + dy, c.accent_hi)
            px(layer, 25, 42 + dy, c.accent_hi)
            # 围裙大口袋
            px_y = 45 + dy
            if c.id == "player":
                # 暖棕围裙：深色大口袋 + 奶油明线 + 砖红小笔
                rrect(layer, 25, 45 + dy, 9, 6, 2, ad)
                rect(layer, 26, 46 + dy, 7, 1, c.apron_light)
                pixel_line(layer, 26, 48 + dy, 32, 48 + dy, c.apron_light)
                px(layer, 27, 48 + dy, WHITE)
                px(layer, 31, 48 + dy, WHITE)
                rect(layer, 30, 43 + dy, 2, 4, c.accent)
                px(layer, 30, 43 + dy, c.accent_hi)
            else:
                # 店员：奶油色口袋 + 青绿明线 + 金色小扣
                rrect(layer, 25, 45 + dy, 9, 6, 2, CREAM)
                rect(layer, 26, 46 + dy, 7, 1, WHITE)
                pixel_line(layer, 26, 48 + dy, 32, 48 + dy, c.apron_dark)
                px(layer, 29, 46 + dy, c.accent)
                px(layer, 29, 47 + dy, c.accent_dark)
        # 胸牌（店员）
        if c.badge:
            rrect(layer, 29, 38 + dy, 5, 4, 1, GOLD)
            rect(layer, 30, 39 + dy, 3, 1, GOLD_HI)
            px(layer, 30, 40 + dy, GOLD_DARK)
            px(layer, 32, 39 + dy, WHITE)

    elif outer == "cardigan":
        # 开衫：中间露出奶油内搭，V 领 + 三颗纽扣 + 两侧口袋
        rrect(layer, 20, 35 + dy, 8, 18, 2, CREAM)
        rect(layer, 21, 36 + dy, 2, 13, WHITE)
        rect(layer, 26, 36 + dy, 2, 15, CREAM_MID)
        # V 领口
        poly(layer, [(21, 34 + dy), (24, 40 + dy), (27, 34 + dy), (24, 37 + dy)], c.skin_shade)
        poly(layer, [(17, 34 + dy), (22, 34 + dy), (24, 39 + dy), (21, 39 + dy)], c.top_light)
        poly(layer, [(31, 34 + dy), (26, 34 + dy), (24, 39 + dy), (27, 39 + dy)], c.top_dark)
        # 开衫门襟
        vline(layer, 20, 40 + dy, 52 + dy, c.top_dark)
        vline(layer, 27, 40 + dy, 52 + dy, c.top_shade)
        # 纽扣
        for by in (42, 46, 50):
            px(layer, 23, by + dy, GOLD)
            px(layer, 23, by + dy, GOLD)
            px(layer, 22, by + dy, (GOLD_DARK if by == 42 else GOLD))
            px(layer, 24, by + dy, GOLD_LIGHT)
            rect(layer, 22, by + dy, 3, 1, GOLD_MID)
            px(layer, 23, by + dy, GOLD_HI)
        # 针织纹理（小点）
        for (tx, ty) in ((16, 41), (18, 45), (30, 42), (31, 46), (16, 48), (30, 48)):
            px(layer, tx, ty + dy, c.top_light)
        # 口袋
        pixel_line(layer, 15, 48 + dy, 19, 48 + dy, c.top_dark)
        pixel_line(layer, 29, 48 + dy, 33, 48 + dy, c.top_dark)
        rect(layer, 16, 49 + dy, 3, 1, c.top_light)
        rect(layer, 30, 49 + dy, 3, 1, c.top_light)
        # 下摆罗纹
        rect(layer, 14, 52 + dy, 20, 2, c.top_dark)
        for rx in range(15, 34, 3):
            px(layer, rx, 52 + dy, c.top_light)

    elif outer == "blazer":
        # 西装：白衬衫 V 区 + 青绿领带 + 翻领 + 金扣
        rrect(layer, 20, 35 + dy, 8, 12, 2, CREAM)
        rect(layer, 21, 36 + dy, 3, 8, WHITE)
        rect(layer, 26, 37 + dy, 2, 8, CREAM_MID)
        # 衬衫领
        poly(layer, [(20, 34 + dy), (24, 39 + dy), (21, 40 + dy)], WHITE)
        poly(layer, [(28, 34 + dy), (24, 39 + dy), (27, 40 + dy)], CREAM_MID)
        poly(layer, [(22, 34 + dy), (24, 38 + dy), (26, 34 + dy)], c.skin_shade)
        # 领带
        rect(layer, 23, 38 + dy, 3, 3, c.accent)
        poly(layer, [(23, 41 + dy), (26, 41 + dy), (25, 47 + dy), (24, 48 + dy), (23, 46 + dy)], c.accent)
        px(layer, 23, 39 + dy, c.accent_hi)
        px(layer, 24, 42 + dy, c.accent_hi)
        px(layer, 25, 44 + dy, c.accent_dark)
        px(layer, 24, 47 + dy, c.accent_dark)
        # 翻领
        poly(layer, [(19, 34 + dy), (23, 43 + dy), (20, 48 + dy), (16, 42 + dy), (16, 36 + dy)], c.top_light)
        poly(layer, [(29, 34 + dy), (25, 43 + dy), (28, 48 + dy), (32, 42 + dy), (32, 36 + dy)], c.top_dark)
        pixel_line(layer, 19, 36 + dy, 22, 43 + dy, c.top_shade)
        pixel_line(layer, 29, 36 + dy, 26, 43 + dy, c.top_shade)
        # 门襟 + 纽扣
        vline(layer, 24, 47 + dy, 53 + dy, c.top_shade)
        px(layer, 25, 48 + dy, GOLD)
        px(layer, 25, 49 + dy, GOLD_DARK)
        px(layer, 25, 52 + dy, GOLD)
        px(layer, 25, 53 + dy, GOLD_DARK)
        # 口袋巾
        rect(layer, 29, 40 + dy, 3, 2, CREAM)
        px(layer, 30, 40 + dy, WHITE)
        # 下摆与口袋盖
        rect(layer, 15, 51 + dy, 18, 2, c.top_shade)
        pixel_line(layer, 16, 47 + dy, 19, 47 + dy, c.top_shade)
        pixel_line(layer, 30, 47 + dy, 32, 47 + dy, c.top_shade)
        # 袖笼缝线
        pixel_line(layer, 15, 36 + dy, 15, 46 + dy, c.top_shade)
        pixel_line(layer, 33, 36 + dy, 33, 46 + dy, c.top_shade)

    elif outer == "track":
        # 亮蓝运动外套：奶油拉链 + 短胸条 + 下摆罗纹 + 橙棕书包肩带 + 红领巾
        # 立领
        rect(layer, 19, 34 + dy, 10, 3, c.top_light)
        rect(layer, 20, 34 + dy, 8, 1, CREAM)
        hline(layer, 21, 27, 36 + dy, c.top_dark)
        # 奶油色胸侧短条
        rect(layer, 14, 41 + dy, 4, 2, CREAM)
        rect(layer, 14, 41 + dy, 4, 1, WHITE)
        rect(layer, 30, 41 + dy, 4, 2, CREAM)
        rect(layer, 30, 41 + dy, 3, 1, WHITE)
        px(layer, 33, 42 + dy, CREAM_MID)
        # 拉链
        vline(layer, 24, 36 + dy, 51 + dy, c.top_dark)
        for zy in (41, 44, 47, 50):
            px(layer, 24, zy + dy, CREAM_MID)
        rect(layer, 24, 39 + dy, 1, 2, GOLD_LIGHT)
        # 下摆罗纹
        rect(layer, 14, 51 + dy, 20, 3, c.top_dark)
        rect(layer, 15, 51 + dy, 18, 1, c.top_light)
        for rx in range(17, 33, 4):
            px(layer, rx, 52 + dy, CREAM)
        # 书包肩带（橙棕，压在肩头，下段被红领巾遮一点）
        bc = c.bag_colors
        for sx in (15, 31):
            rect(layer, sx, 37 + dy, 3, 12, bc["base"])
            rect(layer, sx, 37 + dy, 1, 10, bc["light"])
            rect(layer, sx + 2, 39 + dy, 1, 9, bc["dark"])
            rect(layer, sx, 43 + dy, 3, 2, bc["strap"])
            px(layer, sx + 1, 43 + dy, GOLD_HI)
            px(layer, sx + 1, 44 + dy, GOLD)
        # 红领巾：绕颈一圈
        sc, sch, scd = c.accent, c.accent_hi, c.accent_dark
        rrect(layer, 17, 34 + dy, 14, 4, 2, sc)
        rect(layer, 18, 34 + dy, 8, 1, sch)
        rect(layer, 29, 36 + dy, 2, 2, scd)
        px(layer, 18, 37 + dy, scd)
        # 领巾结
        rrect(layer, 21, 37 + dy, 6, 4, 2, sc)
        rect(layer, 22, 38 + dy, 2, 2, sch)
        rect(layer, 25, 39 + dy, 2, 1, scd)
        # 三角巾尾（垂在胸前，干净利落）
        poly(layer, [(20, 41 + dy), (28, 41 + dy), (24, 48 + dy)], sc)
        poly(layer, [(24, 41 + dy), (28, 41 + dy), (24, 48 + dy)], scd)
        px(layer, 22, 42 + dy, sch)
        px(layer, 22, 43 + dy, sch)
        px(layer, 23, 45 + dy, sch)
        pixel_line(layer, 21, 42 + dy, 23, 46 + dy, sch)

    elif outer == "zip":
        # 灰绿拉链外套：立领、拉链、胸袋、下摆罗纹
        # 内搭奶油领
        poly(layer, [(21, 34 + dy), (24, 38 + dy), (27, 34 + dy)], CREAM)
        rect(layer, 23, 36 + dy, 2, 2, c.skin_shade)
        # 立领
        rrect(layer, 17, 34 + dy, 7, 4, 2, c.top_light)
        rrect(layer, 25, 34 + dy, 6, 4, 2, c.top_light)
        rect(layer, 20, 34 + dy, 3, 1, c.top_light)
        # 拉链
        vline(layer, 24, 38 + dy, 53 + dy, c.top_shade)
        for zy in range(39, 53, 2):
            px(layer, 24, zy + dy, c.top_light)
        rect(layer, 24, 37 + dy, 2, 3, GOLD_MID)
        px(layer, 24, 37 + dy, GOLD_HI)
        px(layer, 25, 39 + dy, GOLD_DARK)
        # 胸袋（左侧）
        pixel_line(layer, 29, 42 + dy, 33, 42 + dy, c.top_dark)
        rect(layer, 29, 43 + dy, 5, 5, c.top_light)
        rect(layer, 30, 44 + dy, 3, 3, c.top)
        px(layer, 31, 43 + dy, GOLD_MID)
        rect(layer, 30, 44 + dy, 1, 1, c.top_light)
        # 下摆罗纹
        rect(layer, 14, 51 + dy, 20, 3, c.top_dark)
        for rx in range(15, 34, 3):
            px(layer, rx, 51 + dy, c.top_light)
        # 肘部/肩缝
        pixel_line(layer, 18, 35 + dy, 21, 38 + dy, c.top_shade)
        pixel_line(layer, 30, 35 + dy, 27, 38 + dy, c.top_shade)


def _legs_front(base, c, walk, dy_head):
    """腿 + 鞋（正面）。idle 双脚并立；walk 画面左腿抬起向前、右腿踩地。"""
    legs = new(CELL_W, CELL_H)
    if walk:
        # 画面左腿（抬起，裤腿短一些）
        rrect(legs, 17, 53, 7, 8, 3, c.pants)
        rect(legs, 18, 54, 2, 5, c.pants_light)
        rect(legs, 22, 55, 2, 5, c.pants_dark)
        px(legs, 21, 60, c.pants_dark)
        # 画面右腿（踩地）
        rrect(legs, 25, 53, 7, 11, 3, c.pants)
        rect(legs, 26, 54, 2, 7, c.pants_light)
        rect(legs, 30, 55, 2, 8, c.pants_dark)
    else:
        rrect(legs, 17, 53, 7, 11, 3, c.pants)
        rect(legs, 18, 55, 2, 7, c.pants_light)
        rect(legs, 22, 55, 2, 8, c.pants_dark)
        rrect(legs, 25, 53, 7, 11, 3, c.pants)
        rect(legs, 26, 55, 2, 7, c.pants_light)
        rect(legs, 30, 55, 2, 8, c.pants_dark)
    _commit(base, legs, t=2)

    shoes = new(CELL_W, CELL_H)
    if walk:
        # 抬起的左鞋
        rrect(shoes, 15, 59, 9, 5, 2, c.shoe)
        rect(shoes, 16, 60, 4, 1, c.shoe_light)
        rect(shoes, 16, 63, 7, 1, c.shoe_sole)
        px(shoes, 16, 61, c.shoe_light)
        # 踩地的右鞋
        rrect(shoes, 25, 62, 9, 5, 2, c.shoe)
        rect(shoes, 26, 63, 4, 1, c.shoe_light)
        rect(shoes, 26, 66, 7, 1, c.shoe_sole)
        px(shoes, 26, 64, c.shoe_light)
    else:
        rrect(shoes, 15, 62, 9, 5, 2, c.shoe)
        rect(shoes, 16, 63, 4, 1, c.shoe_light)
        rect(shoes, 16, 66, 7, 1, c.shoe_sole)
        px(shoes, 16, 64, c.shoe_light)
        rrect(shoes, 25, 62, 9, 5, 2, c.shoe)
        rect(shoes, 26, 63, 4, 1, c.shoe_light)
        rect(shoes, 26, 66, 7, 1, c.shoe_sole)
        px(shoes, 26, 64, c.shoe_light)
    if c.id == "customer_student":
        # 白色运动鞋加蓝色侧条 / 鞋头
        if walk:
            rect(shoes, 19, 61, 2, 2, c.shoe_accent)
            rect(shoes, 29, 64, 2, 2, c.shoe_accent)
            hline(shoes, 16, 22, 62, WHITE)
            hline(shoes, 26, 32, 65, WHITE)
        else:
            rect(shoes, 19, 64, 2, 2, c.shoe_accent)
            rect(shoes, 29, 64, 2, 2, c.shoe_accent)
            hline(shoes, 16, 22, 63, WHITE)
            hline(shoes, 26, 32, 63, WHITE)
    _commit(base, shoes, t=2)


def _bag_hold_front(base, c, dy, walk, dx=0):
    """画面右侧手持包（公文包 / 布包）或斜挎包；返回改写的右臂手位置。"""
    if c.id == "customer_office_worker":
        bc = c.bag_colors
        sw = 1 if walk else 0
        # 提手（先画，被手压住上端）
        hx = 38 + dx
        # 手提环
        rrect(base, hx - 3, 52 + dy + sw, 7, 5, 2, bc["handle"])
        rrect(base, hx - 2, 53 + dy + sw, 5, 3, 2, (0, 0, 0, 0))
        # 箱体
        case = new(CELL_W, CELL_H)
        rrect(case, 33 + dx, 55 + dy + sw, 11, 10, 2, bc["base"])
        # 翻盖高光
        rrect(case, 34 + dx, 56 + dy + sw, 9, 2, 1, bc["light"])
        rect(case, 35 + dx, 56 + dy + sw, 4, 1, bc["hi"])
        rect(case, 34 + dx, 59 + dy + sw, 9, 1, bc["dark"])
        # 侧边暗部
        rect(case, 42 + dx, 58 + dy + sw, 2, 6, bc["shade"] if "shade" in bc else bc["dark"])
        rect(case, 34 + dx, 63 + dy + sw, 8, 2, bc["dark"])
        # 金属锁扣 + 铆钉
        rect(case, 37 + dx, 57 + dy + sw, 3, 3, bc["clasp"])
        px(case, 38 + dx, 57 + dy + sw, GOLD_HI)
        px(case, 38 + dx, 59 + dy + sw, GOLD_DARK)
        px(case, 35 + dx, 59 + dy + sw, GOLD_MID)
        px(case, 41 + dx, 59 + dy + sw, GOLD_MID)
        # 包角
        px(case, 34 + dx, 63 + dy + sw, GOLD_MID)
        px(case, 42 + dx, 63 + dy + sw, GOLD_DARK)
        _commit(base, case, t=2)
        return hx, 51 + dy + sw

    if c.id == "customer_frugal_resident":
        bc = c.bag_colors
        sw = 1 if walk else 0
        x0 = 32 + dx
        y0 = 54 + dy + sw
        # 提手布带（先画）
        for hx_ in (x0 + 2, x0 + 7):
            pixel_line(base, hx_, y0 - 2, hx_ + 1, 51 + dy + sw, bc["strap"], thick=2)
        bag = new(CELL_W, CELL_H)
        rrect(bag, x0, y0, 11, 10, 3, bc["base"])
        rect(bag, x0 + 1, y0 + 1, 5, 1, bc["hi"])
        rrect(bag, x0 + 8, y0 + 2, 3, 7, 1, bc["dark"])
        # 砖红横条
        rect(bag, x0 + 1, y0 + 6, 9, 2, bc["stripe"])
        rect(bag, x0 + 2, y0 + 6, 4, 1, bc["stripe"] if False else BRICK_LIGHT)
        px(bag, x0 + 8, y0 + 7, bc["stripe_dark"])
        # 绿色补丁
        rrect(bag, x0 + 2, y0 + 2, 4, 3, 1, bc["patch"])
        px(bag, x0 + 2, y0 + 2, bc["patch_light"])
        px(bag, x0 + 5, y0 + 4, LEAF_DARK)
        px(bag, x0 + 5, y0 + 2, bc["patch_light"])
        # 底部暗边
        rect(bag, x0 + 2, y0 + 9, 7, 1, bc["dark"])
        _commit(base, bag, t=2)
        return 37 + dx, 51 + dy + sw
    return None


def _front_bag_layer(base, c, dy, walk, dx=0):
    """正面右侧的斜挎包（居民）/ 背包侧影（学生）。"""
    bc = c.bag_colors
    if c.id == "customer_resident":
        sw = 1 if walk else 0
        x0, y0 = 32 + dx, 47 + dy + sw
        # 斜挎带（从左肩到右腰）
        pixel_line(base, 17, 35 + dy, 33, 48 + dy + sw, bc["strap"], thick=2)
        pixel_line(base, 18, 35 + dy, 32, 46 + dy + sw, bc["light"])
        bag = new(CELL_W, CELL_H)
        rrect(bag, x0, y0, 10, 11, 3, bc["base"])
        # 翻盖
        rrect(bag, x0, y0, 10, 5, 3, bc["light"])
        rect(bag, x0 + 2, y0 + 1, 4, 1, bc["hi"])
        rect(bag, x0 + 1, y0 + 4, 8, 1, bc["dark"])
        # 侧边和底部暗部
        rect(bag, x0 + 8, y0 + 5, 2, 5, bc["dark"])
        rect(bag, x0 + 2, y0 + 9, 6, 1, bc["dark"])
        # 金色搭扣
        rect(bag, x0 + 4, y0 + 4, 2, 3, bc["buckle"])
        px(bag, x0 + 4, y0 + 4, GOLD_HI)
        px(bag, x0 + 5, y0 + 6, GOLD_DARK)
        # 小流苏
        px(bag, x0 + 3, y0 + 10, bc["strap"])
        _commit(base, bag, t=2)

    if c.id == "customer_student" and False:
        pass


def draw_front(c, walk, dx=0, dy_extra=0, turn=0):
    """正面视图（down）。turn 供 3/4 视图复用；这里 turn=0 为纯正面。"""
    base = new(CELL_W, CELL_H)
    _shadow(base)
    dy = (-1 if walk else 0) + dy_extra

    # 学生的背包在躯干后面先画（正面露出两侧鼓包与顶部）
    if c.backpack:
        pack = new(CELL_W, CELL_H)
        bc = c.bag_colors
        rrect(pack, 11 + dx, 35 + dy, 26, 20, 7, bc["dark"])
        rrect(pack, 12 + dx, 36 + dy, 24, 17, 6, bc["base"])
        rect(pack, 13 + dx, 37 + dy, 8, 3, bc["light"])
        # 两侧小袋
        rrect(pack, 10 + dx, 45 + dy, 4, 9, 2, bc["base"])
        rrect(pack, 34 + dx, 45 + dy, 4, 9, 2, bc["base"])
        rect(pack, 11 + dx, 46 + dy, 2, 6, bc["light"])
        _commit(base, pack, t=2)

    # 提包在腿后先画？——不，包在侧面，稍后画；先把包手的手指/提手准备好

    # 腿脚
    _legs_front(base, c, walk, dy)

    # 颈部（在躯干下面被领口压住）
    neck = new(CELL_W, CELL_H)
    rrect(neck, 21 + dx, 30 + dy, 6, 7, 2, c.skin)
    rect(neck, 22 + dx, 30 + dy, 4, 2, c.skin_shade)   # 下巴投影
    rect(neck, 25 + dx, 32 + dy, 2, 4, c.skin_shade)
    _commit(base, neck, t=2)

    # 躯干
    torso = new(CELL_W, CELL_H)
    _torso_front(torso, c, dy, walk)
    _commit(base, torso, t=2)

    # 手臂
    arms = new(CELL_W, CELL_H)
    if walk:
        _sleeve_front(arms, c, -1, dy, ay=-2)
    else:
        _sleeve_front(arms, c, -1, dy, ay=0)
    bag_hand = None
    if c.bag in ("briefcase", "tote"):
        bag_hand = _bag_hold_front(base, c, dy, walk, dx)  # 先画包体，再让手/臂压上去
        # 右臂（持包，略外展）
        sw = 1 if walk else 0
        top = c.top
        rrect(arms, 33 + dx, 36 + dy, 6, 12 + 0, 3, top)
        rect(arms, 34 + dx, 37 + dy, 2, 6, c.top_light)
        rect(arms, 37 + dx, 39 + dy, 2, 8, c.top_dark)
        # 前臂
        fy = 46 + dy
        rrect(arms, 34 + dx, fy, 4, 5, 2, c.skin)
        rect(arms, 36 + dx, fy + 1, 2, 3, c.skin_mid)
        _hand(arms, 37 + dx, 51 + dy + sw, c, r=3)
    else:
        _sleeve_front(arms, c, 1, dy, ay=(1 if walk else 0))
    _commit(base, arms, t=2)

    # 斜挎包 / 背包侧影（在手臂后上方）
    _front_bag_layer(base, c, dy, walk, dx)

    # 头
    _head_front_base(base, c, dy=dy, dx=dx)
    _hair_front(base, c, dy=dy, dx=dx)
    _face_features_front(base, c, cx=24 + dx, dy=dy)
    return base


# ---------------------------------------------------------------------------
# 背面视图（up）与 3/4 背面（up_left）
# ---------------------------------------------------------------------------

def _hair_back(base, c, dy=0, dx=0, cx=24, peek_left=False):
    """背面发型 / 帽子。peek_left=True 用于 up_left：略微左转，露出左耳与左颊边。"""
    kind = c.hair_kind
    h = new(CELL_W, CELL_H)
    x = cx + dx

    if kind == "messy":
        rrect(h, x - 13, 10 + dy, 27, 19, 8, c.hair)
        ellipse(h, x, 19 + dy, 13, 12, c.hair)
        # 侧后发脚
        poly(h, [(x - 14, 17 + dy), (x - 10, 16 + dy), (x - 10, 26 + dy), (x - 13, 27 + dy), (x - 14, 22 + dy)], c.hair)
        poly(h, [(x + 10, 16 + dy), (x + 14, 17 + dy), (x + 14, 22 + dy), (x + 13, 27 + dy), (x + 10, 26 + dy)], c.hair)
        # 发旋与翘发
        poly(h, [(x + 1, 9 + dy), (x + 4, 5 + dy), (x + 6, 5 + dy), (x + 5, 10 + dy)], c.hair)
        poly(h, [(x + 5, 9 + dy), (x + 9, 6 + dy), (x + 11, 7 + dy), (x + 8, 12 + dy)], c.hair)
        # 高光弧
        rrect(h, x - 9, 11 + dy, 7, 2, 1, c.hair_light)
        rect(h, x - 11, 14 + dy, 2, 5, c.hair_light)
        px(h, x - 7, 10 + dy, c.hair_hi)
        px(h, x - 9, 12 + dy, c.hair_hi)
        px(h, x - 3, 11 + dy, c.hair_hi)
        # 发流线
        pixel_line(h, x - 2, 12 + dy, x + 3, 24 + dy, c.hair_dark)
        pixel_line(h, x + 3, 13 + dy, x + 7, 25 + dy, c.hair_dark)
        pixel_line(h, x - 7, 15 + dy, x - 4, 27 + dy, c.hair_dark)
        rect(h, x + 9, 20 + dy, 3, 6, c.hair_dark)
        rect(h, x - 11, 22 + dy, 2, 4, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "bob":
        # 波波头后视 + 低马尾 + 青绿工作帽
        hc = c.hat_colors
        rrect(h, x - 13, 13 + dy, 26, 17, 7, c.hair)
        ellipse(h, x, 22 + dy, 13, 10, c.hair)
        rrect(h, x - 11, 25 + dy, 22, 7, 3, c.hair)
        # 低马尾（垂在颈后右侧）
        rrect(h, x + 3, 27 + dy, 6, 10, 3, c.hair)
        rect(h, x + 6, 30 + dy, 2, 6, c.hair_dark)
        rect(h, x + 4, 29 + dy, 2, 6, c.hair_light)
        rrect(h, x + 2, 27 + dy, 8, 3, 1, c.accent)      # 青绿发绳
        px(h, x + 3, 27 + dy, c.accent_hi)
        px(h, x + 8, 28 + dy, c.accent_dark)
        # 发丝高光
        rrect(h, x - 9, 18 + dy, 6, 2, 1, c.hair_light)
        rect(h, x - 12, 21 + dy, 2, 5, c.hair_light)
        px(h, x - 8, 17 + dy, c.hair_hi)
        rect(h, x + 8, 23 + dy, 3, 5, c.hair_dark)
        pixel_line(h, x - 4, 18 + dy, x - 2, 31 + dy, c.hair_dark)
        pixel_line(h, x + 2, 20 + dy, x + 4, 31 + dy, c.hair_dark)
        # 帽冠
        rrect(h, x - 11, 6 + dy, 23, 10, 5, hc["base"])
        rrect(h, x - 9, 6 + dy, 12, 2, 1, hc["light"])
        rect(h, x - 8, 6 + dy, 3, 2, hc["hi"])
        rrect(h, x + 7, 8 + dy, 4, 7, 2, hc["dark"])
        # 帽带（奶油色）
        rect(h, x - 11, 14 + dy, 23, 2, hc["band"])
        rect(h, x - 8, 14 + dy, 6, 1, WHITE)
        # 后开口 / 调节带
        rrect(h, x - 4, 15 + dy, 9, 4, 2, hc["visor"])
        rrect(h, x - 2, 16 + dy, 5, 2, 1, hc["band"])
        px(h, x, 16 + dy, GOLD_MID)
        px(h, x + 1, 17 + dy, GOLD_DARK)
        _commit(base, h, t=2)

    elif kind == "short":
        # 学生背面：黑短发 + 蓝色学生帽（后调节带 + 小星）
        hc = c.hat_colors
        rrect(h, x - 13, 14 + dy, 26, 13, 6, c.hair)
        rrect(h, x - 11, 22 + dy, 22, 6, 3, c.hair)
        rect(h, x - 12, 19 + dy, 2, 5, c.hair_light)
        px(h, x - 12, 19 + dy, c.hair_hi)
        rect(h, x + 11, 20 + dy, 2, 5, c.hair_dark)
        pixel_line(h, x - 5, 18 + dy, x - 3, 27 + dy, c.hair_dark)
        pixel_line(h, x + 4, 19 + dy, x + 3, 27 + dy, c.hair_dark)
        # 帽冠
        rrect(h, x - 11, 5 + dy, 23, 10, 5, hc["base"])
        rrect(h, x - 9, 5 + dy, 12, 2, 1, hc["light"])
        rect(h, x - 8, 5 + dy, 3, 2, hc["hi"])
        rrect(h, x + 7, 7 + dy, 4, 7, 2, hc["dark"])
        rect(h, x - 11, 13 + dy, 23, 2, hc["band"])
        rect(h, x - 8, 13 + dy, 6, 1, WHITE)
        # 后调节带 / 开口
        rrect(h, x - 4, 14 + dy, 9, 4, 2, hc["visor"])
        rrect(h, x - 2, 15 + dy, 5, 2, 1, hc["base"])
        px(h, x, 15 + dy, GOLD_MID)
        px(h, x + 1, 16 + dy, GOLD_DARK)
        _commit(base, h, t=2)

    elif kind == "bun":
        # 居民背面：头发梳向低发髻（后脑偏上），砖红发绳，碎发
        rrect(h, x - 13, 12 + dy, 26, 17, 7, c.hair)
        ellipse(h, x, 21 + dy, 13, 11, c.hair)
        rrect(h, x - 10, 25 + dy, 20, 7, 3, c.hair)
        # 发髻
        ellipse(h, x, 12 + dy, 6, 5, c.hair)
        ellipse(h, x, 12 + dy, 4, 3, c.hair_light)
        px(h, x - 2, 10 + dy, c.hair_hi)
        px(h, x - 1, 9 + dy, c.hair_hi)
        pixel_line(h, x - 3, 13 + dy, x + 3, 12 + dy, c.hair_dark)
        pixel_line(h, x - 1, 15 + dy, x + 4, 13 + dy, c.hair_dark)
        # 砖红发绳
        rect(h, x - 5, 16 + dy, 10, 2, c.accent)
        rect(h, x - 3, 16 + dy, 4, 1, c.accent_hi)
        px(h, x + 4, 17 + dy, c.accent_dark)
        # 发丝与高光
        rrect(h, x - 9, 19 + dy, 6, 2, 1, c.hair_light)
        rect(h, x - 12, 22 + dy, 2, 5, c.hair_light)
        px(h, x - 7, 18 + dy, c.hair_hi)
        rect(h, x + 8, 23 + dy, 3, 5, c.hair_dark)
        pixel_line(h, x - 4, 20 + dy, x - 2, 30 + dy, c.hair_dark)
        pixel_line(h, x + 3, 20 + dy, x + 1, 30 + dy, c.hair_dark)
        pixel_line(h, x + 7, 21 + dy, x + 5, 29 + dy, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "sidepart":
        # 上班族背面：利落短发、后脑发旋、颈后收窄
        rrect(h, x - 13, 9 + dy, 26, 16, 7, c.hair)
        ellipse(h, x, 20 + dy, 13, 11, c.hair)
        rrect(h, x - 10, 25 + dy, 20, 6, 3, c.hair)
        # 发流与分线
        pixel_line(h, x - 3, 10 + dy, x - 1, 30 + dy, c.hair_dark)
        pixel_line(h, x + 4, 11 + dy, x + 3, 29 + dy, c.hair_dark)
        pixel_line(h, x - 9, 15 + dy, x - 6, 28 + dy, c.hair_dark)
        # 高光
        rrect(h, x - 8, 11 + dy, 6, 2, 1, c.hair_light)
        rect(h, x - 11, 14 + dy, 2, 4, c.hair_light)
        px(h, x - 6, 10 + dy, c.hair_hi)
        px(h, x + 6, 13 + dy, c.hair_light)
        rect(h, x + 10, 20 + dy, 3, 5, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "grey":
        # 节俭居民背面：灰白后发 + 橄榄棕鸭舌帽 / 顶扣 / 帽带
        hc = c.hat_colors
        rrect(h, x - 13, 15 + dy, 26, 12, 6, c.hair)
        rrect(h, x - 10, 24 + dy, 20, 5, 2, c.hair)
        # 颈后小卷
        for (hx_, hy_) in ((x - 9, 27), (x - 5, 29), (x, 29), (x + 5, 29), (x + 9, 27)):
            px(h, hx_, hy_ + dy, c.hair_light)
        rect(h, x - 13, 19 + dy, 2, 5, c.hair_light)
        px(h, x - 13, 19 + dy, c.hair_hi)
        rect(h, x + 12, 20 + dy, 2, 5, c.hair_dark)
        pixel_line(h, x - 4, 19 + dy, x - 3, 27 + dy, c.hair_dark)
        pixel_line(h, x + 4, 20 + dy, x + 3, 27 + dy, c.hair_dark)
        # 帽冠
        rrect(h, x - 12, 7 + dy, 24, 11, 5, hc["base"])
        rrect(h, x - 10, 7 + dy, 13, 2, 1, hc["light"])
        rect(h, x - 8, 7 + dy, 4, 2, hc["hi"])
        rrect(h, x + 8, 9 + dy, 4, 7, 2, hc["dark"])
        rect(h, x - 12, 14 + dy, 24, 3, hc["band"])
        rect(h, x - 10, 14 + dy, 8, 1, hc["light"])
        # 顶扣
        rrect(h, x - 2, 5 + dy, 4, 3, 1, hc["button"])
        px(h, x - 1, 5 + dy, hc["hi"])
        px(h, x, 6 + dy, hc["dark"])
        # 帽缝线
        pixel_line(h, x - 4, 8 + dy, x - 2, 13 + dy, hc["dark"])
        pixel_line(h, x + 5, 8 + dy, x + 4, 13 + dy, hc["dark"])
        # 帽檐后缘微露
        hline(h, x - 9, x + 9, 17 + dy, hc["visor"])
        _commit(base, h, t=2)


def _head_back_base(base, c, dy=0, dx=0, cx=24, peek=False, peek_side=-1):
    """背面头基底：耳朵 + 偶发露出的脸颊边（3/4 背）。"""
    ears = new(CELL_W, CELL_H)
    for ex, sgn in ((cx - 13, -1), (cx + 13, 1)):
        ellipse(ears, ex + dx, 24 + dy, 2, 3, c.skin)
        px(ears, ex + dx, 26 + dy, c.skin_shade)
        px(ears, ex + dx + sgn, 25 + dy, c.skin_mid)
    if c.earrings:
        rect(ears, cx - 16 + dx, 26 + dy, 2, 2, GOLD)
        px(ears, cx - 16 + dx, 26 + dy, GOLD_HI)
        rect(ears, cx + 14 + dx, 26 + dy, 2, 2, GOLD)
        px(ears, cx + 14 + dx, 26 + dy, GOLD_HI)
    _commit(base, ears, t=2)

    head = new(CELL_W, CELL_H)
    rrect(head, cx - 12 + dx, 11 + dy, 24, 23, 9, c.skin)
    rrect(head, cx - 7 + dx, 32 + dy, 14, 2, 1, c.skin_mid)
    rrect(head, cx + 10 + dx, 21 + dy, 2, 8, 1, c.skin_mid)
    if peek:
        # 3/4 背面：仅在左侧露出一窄条脸颊、耳垂与下颌线（不做鼻尖凸起，避免像贴片）
        rrect(head, cx - 15 + dx, 21 + dy, 5, 8, 2, c.skin)      # 脸颊 x8..12
        rect(head, cx - 15 + dx, 27 + dy, 3, 2, c.skin_mid)      # 下颌影
        px(head, cx - 15 + dx, 22 + dy, c.skin_light)
        # 耳垂与一点耳廓
        ellipse(head, cx - 13 + dx, 24 + dy, 2, 3, c.skin)
        px(head, cx - 13 + dx, 25 + dy, c.skin_shade)
    _commit(base, head, t=2)


def _torso_back(layer, c, dy):
    """背面躯干 + 后腰裤腰 + 服装背面细节。"""
    top = c.top
    # 后腰 / 裤腰（在衣摆下露出）
    rrect(layer, 15, 51 + dy, 18, 7, 3, c.pants)
    rect(layer, 17, 52 + dy, 2, 4, c.pants_light)
    rect(layer, 30, 52 + dy, 2, 5, c.pants_dark)
    # 上衣背面
    rrect(layer, 13, 34 + dy, 22, 18, 6, top)
    rrect(layer, 15, 34 + dy, 8, 2, 1, c.top_light)
    rect(layer, 15, 36 + dy, 2, 5, c.top_light)
    rrect(layer, 31, 38 + dy, 3, 10, 1, c.top_dark)
    rrect(layer, 16, 49 + dy, 16, 2, 1, c.top_shade)

    outer = c.outer
    if outer == "shirt":
        # 后领
        rrect(layer, 19, 34 + dy, 10, 2, 1, c.top_dark)
        rect(layer, 20, 34 + dy, 6, 1, c.top_light)
        # 后中缝
        vline(layer, 24, 37 + dy, 45 + dy, c.top_dark)
        if c.apron_kind == "bib":
            a, al, ad, ash, st = c.apron, c.apron_light, c.apron_dark, c.apron_shade, c.strap
            # 交叉背带
            pixel_line(layer, 18, 35 + dy, 29, 47 + dy, st, thick=2)
            pixel_line(layer, 30, 35 + dy, 19, 47 + dy, st, thick=2)
            px(layer, 19, 36 + dy, al)
            px(layer, 28, 39 + dy, al)
            px(layer, 22, 41 + dy, al)
            px(layer, 27, 43 + dy, al)
            # 腰带
            rect(layer, 14, 47 + dy, 20, 3, ad)
            rect(layer, 15, 47 + dy, 7, 1, al)
            rect(layer, 15, 49 + dy, 18, 1, ash)
            # 蝴蝶结两环
            ellipse(layer, 18, 46 + dy, 5, 3, ad)
            ellipse(layer, 30, 46 + dy, 5, 3, ad)
            ellipse(layer, 18, 46 + dy, 3, 1, a)
            ellipse(layer, 30, 46 + dy, 3, 1, a)
            rect(layer, 16, 45 + dy, 3, 1, al)
            rect(layer, 29, 45 + dy, 3, 1, al)
            # 结与飘带
            rrect(layer, 22, 45 + dy, 5, 5, 2, a)
            rect(layer, 23, 46 + dy, 2, 2, al)
            poly(layer, [(22, 50 + dy), (26, 50 + dy), (29, 58 + dy), (25, 57 + dy)], a)
            poly(layer, [(21, 50 + dy), (23, 50 + dy), (21, 59 + dy), (17, 57 + dy)], ad)
            pixel_line(layer, 23, 52 + dy, 26, 57 + dy, al)
            pixel_line(layer, 21, 53 + dy, 19, 57 + dy, ash)
            px(layer, 24, 50 + dy, ash)

    elif outer == "cardigan":
        # 后领 + 后中缝 + 育克线 + 下摆罗纹
        rrect(layer, 19, 34 + dy, 10, 3, 1, c.top_light)
        rect(layer, 20, 36 + dy, 8, 1, c.top_dark)
        vline(layer, 24, 37 + dy, 50 + dy, c.top_dark)
        # 针织纹理
        for (tx, ty) in ((17, 38), (20, 40), (28, 39), (31, 42), (18, 44), (30, 46), (21, 46), (27, 48)):
            px(layer, tx, ty + dy, c.top_light)
            px(layer, tx + 1, ty + 1 + dy, c.top_dark) if tx < 30 else None
        # 育克弧线
        pixel_line(layer, 15, 40 + dy, 19, 42 + dy, c.top_dark)
        pixel_line(layer, 33, 40 + dy, 29, 42 + dy, c.top_dark)
        # 下摆罗纹
        rect(layer, 14, 49 + dy, 20, 3, c.top_dark)
        for rx in range(15, 34, 3):
            px(layer, rx, 49 + dy, c.top_light)
            px(layer, rx, 51 + dy, c.top_shade)
        # 斜挎带（背面从右肩到左腰，包在画面左侧）
        bc = c.bag_colors
        pixel_line(layer, 30, 35 + dy, 16, 51 + dy, bc["strap"], thick=2)
        pixel_line(layer, 30, 35 + dy, 16, 50 + dy, bc["light"])

    elif outer == "blazer":
        # 西装背面：后领、肩线、中缝、开衩、口袋盖
        rrect(layer, 18, 34 + dy, 12, 3, 1, c.top_light)
        rect(layer, 20, 36 + dy, 8, 1, c.top_dark)
        rect(layer, 23, 36 + dy, 2, 2, c.top_shade)
        vline(layer, 24, 37 + dy, 49 + dy, c.top_dark)
        vline(layer, 24, 49 + dy, 52 + dy, c.top_shade)
        pixel_line(layer, 16, 38 + dy, 15, 46 + dy, c.top_shade)
        pixel_line(layer, 32, 38 + dy, 33, 46 + dy, c.top_shade)
        # 后腰省道
        pixel_line(layer, 19, 42 + dy, 20, 48 + dy, c.top_shade)
        pixel_line(layer, 29, 42 + dy, 28, 48 + dy, c.top_shade)
        # 口袋盖
        hline(layer, 16, 21, 47 + dy, c.top_dark)
        hline(layer, 27, 32, 47 + dy, c.top_dark)
        rect(layer, 17, 46 + dy, 4, 1, c.top_light)
        rect(layer, 28, 46 + dy, 4, 1, c.top_light)
        # 下摆
        rect(layer, 15, 50 + dy, 18, 2, c.top_shade)
        # 肩部高光
        rect(layer, 15, 35 + dy, 4, 1, c.top_light)
        rect(layer, 30, 35 + dy, 3, 1, c.top_light)

    elif outer == "track":
        # 运动外套背面：立领、奶油色肩条、下摆罗纹（书包覆盖大部分）
        rrect(layer, 18, 34 + dy, 12, 3, 1, c.top_light)
        rect(layer, 20, 34 + dy, 8, 1, CREAM)
        rect(layer, 20, 36 + dy, 8, 1, c.top_dark)
        # 肩袖米白条
        hline(layer, 14, 19, 38 + dy, CREAM)
        hline(layer, 14, 19, 39 + dy, CREAM_MID)
        hline(layer, 29, 34, 38 + dy, CREAM)
        hline(layer, 29, 34, 39 + dy, CREAM_MID)
        # 下摆
        rect(layer, 14, 50 + dy, 20, 3, c.top_dark)
        hline(layer, 15, 33, 50 + dy, c.top_light)
        for rx in range(17, 33, 4):
            px(layer, rx, 51 + dy, CREAM_MID)
        # 两侧白条
        vline(layer, 14, 40 + dy, 49 + dy, CREAM)
        vline(layer, 33, 40 + dy, 49 + dy, CREAM_MID)

    elif outer == "zip":
        # 拉链外套背面：后领、育克、中缝、下摆罗纹、小补丁
        rrect(layer, 19, 34 + dy, 10, 3, 1, c.top_light)
        rect(layer, 20, 36 + dy, 8, 1, c.top_dark)
        # 育克线
        pixel_line(layer, 15, 41 + dy, 20, 43 + dy, c.top_dark)
        pixel_line(layer, 33, 41 + dy, 28, 43 + dy, c.top_dark)
        hline(layer, 20, 28, 43 + dy, c.top_dark)
        vline(layer, 24, 43 + dy, 50 + dy, c.top_shade)
        # 补丁（节俭生活感）
        rrect(layer, 28, 44 + dy, 4, 4, 1, c.top_light)
        px(layer, 28, 44 + dy, c.top_shade)
        px(layer, 30, 46 + dy, c.top_dark)
        px(layer, 31, 45 + dy, c.top_light)
        pixel_line(layer, 28, 47 + dy, 31, 47 + dy, c.top_dark)
        # 下摆罗纹
        rect(layer, 14, 49 + dy, 20, 3, c.top_dark)
        for rx in range(15, 34, 3):
            px(layer, rx, 49 + dy, c.top_light)
            px(layer, rx, 51 + dy, c.top_shade)
        # 肩部高光
        hline(layer, 15, 20, 36 + dy, c.top_light)
        hline(layer, 28, 33, 36 + dy, c.top_light)


def _backpack_back(base, c, dy, dx=0, walk=False):
    """学生书包背面：大翻盖、口袋、搭扣、侧袋。"""
    bc = c.bag_colors
    sw = 1 if walk else 0
    x = dx
    y = dy + sw
    pack = new(CELL_W, CELL_H)
    # 提手
    rrect(pack, 21 + x, 32 + y, 6, 5, 2, bc["dark"])
    rrect(pack, 23 + x, 33 + y, 2, 2, 1, bc["strap"])
    # 包体
    rrect(pack, 12 + x, 36 + y, 25, 21, 7, bc["base"])
    # 侧袋
    rrect(pack, 9 + x, 45 + y, 5, 9, 2, bc["dark"])
    rect(pack, 10 + x, 46 + y, 2, 6, bc["light"])
    rrect(pack, 35 + x, 45 + y, 5, 9, 2, bc["dark"])
    rect(pack, 36 + x, 46 + y, 2, 6, bc["base"])
    # 高光 / 暗部
    rrect(pack, 14 + x, 36 + y, 8, 2, 1, bc["light"])
    rect(pack, 36 + x, 40 + y, 2, 12, bc["shade"])
    rect(pack, 14 + x, 54 + y, 19, 3, bc["dark"])
    # 大翻盖
    rrect(pack, 13 + x, 37 + y, 23, 9, 4, bc["light"])
    rrect(pack, 14 + x, 37 + y, 10, 2, 1, bc["hi"])
    rect(pack, 33 + x, 40 + y, 3, 5, bc["base"])
    # 翻盖下缘暗线
    hline(pack, 15 + x, 34 + x, 45 + y, bc["dark"])
    # 翻盖双搭扣
    for bx in (17, 29):
        rect(pack, bx + x, 43 + y, 4, 6, bc["strap"])
        rect(pack, bx + x, 43 + y, 1, 5, bc["light"])
        rect(pack, bx + 1 + x, 45 + y, 3, 3, bc["buckle"])
        px(pack, bx + 1 + x, 45 + y, GOLD_HI)
        px(pack, bx + 3 + x, 47 + y, GOLD_DARK)
    # 前袋（奶油色 + 拉链）
    rrect(pack, 18 + x, 48 + y, 13, 7, 2, bc["pocket"])
    rect(pack, 19 + x, 49 + y, 8, 1, WHITE)
    hline(pack, 19 + x, 29 + x, 50 + y, bc["dark"])
    rect(pack, 24 + x, 49 + y, 2, 2, bc["base"])
    px(pack, 24 + x, 49 + y, GOLD_LIGHT)
    rect(pack, 27 + x, 52 + y, 3, 2, bc["dark"])
    # 底部暗边
    hline(pack, 15 + x, 33 + x, 56 + y, bc["shade"])
    _commit(base, pack, t=2)


def _hold_bag_back_left(base, c, dy, walk, mirror=False):
    """背面手持包在画面左侧（角色左手）。mirror=True 时返回未翻转的右侧图层供 3/4 变体使用。"""
    if c.id == "customer_office_worker":
        bc = c.bag_colors
        sw = 1 if walk else 0
        x0 = 4
        hx = 10
        y0 = 55 + dy + sw
        case = new(CELL_W, CELL_H)
        # 提环（画在箱体后，上端被手遮住）
        rrect(case, hx - 3, 51 + dy + sw, 7, 5, 2, bc["handle"])
        rrect(case, hx - 2, 52 + dy + sw, 5, 3, 2, (0, 0, 0, 0))
        rrect(case, x0, y0, 11, 10, 2, bc["base"])
        rrect(case, x0 + 1, y0 + 1, 9, 2, 1, bc["light"])
        rect(case, x0 + 1, y0 + 1, 4, 1, bc["hi"])
        rect(case, x0 + 1, y0 + 4, 9, 1, bc["dark"])
        rect(case, x0, y0 + 6, 2, 4, bc["dark"])
        rect(case, x0 + 2, y0 + 8, 7, 2, bc["dark"])
        # 锁扣
        rect(case, x0 + 4, y0 + 2, 3, 3, bc["clasp"])
        px(case, x0 + 4, y0 + 2, GOLD_HI)
        px(case, x0 + 6, y0 + 4, GOLD_DARK)
        px(case, x0 + 2, y0 + 4, GOLD_MID)
        px(case, x0 + 8, y0 + 4, GOLD_MID)
        px(case, x0 + 1, y0 + 8, GOLD_MID)
        px(case, x0 + 9, y0 + 8, GOLD_DARK)
        # 翻盖缝线
        hline(case, x0 + 2, x0 + 8, y0 + 7, bc["shade"])
        _commit(base, case, t=2)
        return hx, 51 + dy + sw

    if c.id == "customer_frugal_resident":
        bc = c.bag_colors
        sw = 1 if walk else 0
        x0 = 5
        y0 = 54 + dy + sw
        hx = 11
        # 提手布带（先画）
        for hxo in (x0 + 2, x0 + 7):
            pixel_line(base, hxo, y0 - 2, hxo + 1, 51 + dy + sw, bc["strap"], thick=2)
        bag = new(CELL_W, CELL_H)
        rrect(bag, x0, y0, 11, 10, 3, bc["base"])
        rect(bag, x0 + 1, y0 + 1, 5, 1, bc["hi"])
        rrect(bag, x0, y0 + 2, 3, 7, 1, bc["dark"])
        rect(bag, x0 + 1, y0 + 6, 9, 2, bc["stripe"])
        rect(bag, x0 + 1, y0 + 6, 4, 1, BRICK_LIGHT)
        px(bag, x0 + 2, y0 + 7, bc["stripe_dark"])
        rrect(bag, x0 + 5, y0 + 2, 4, 3, 1, bc["patch"])
        px(bag, x0 + 5, y0 + 2, bc["patch_light"])
        px(bag, x0 + 8, y0 + 4, LEAF_DARK)
        px(bag, x0 + 8, y0 + 2, bc["patch_light"])
        rect(bag, x0 + 2, y0 + 9, 7, 1, bc["dark"])
        _commit(base, bag, t=2)
        return hx, 51 + dy + sw
    return None


def draw_back(c, walk, dx=0, dy_extra=0, turn_dx=0):
    """背面视图（up）。"""
    base = new(CELL_W, CELL_H)
    _shadow(base)
    dy = (-1 if walk else 0) + dy_extra

    _legs_front(base, c, walk, 0)

    neck = new(CELL_W, CELL_H)
    rrect(neck, 21 + dx, 30 + dy, 6, 7, 2, c.skin)
    rect(neck, 22 + dx, 30 + dy, 4, 3, c.skin_shade)
    rect(neck, 25 + dx, 31 + dy, 2, 5, c.skin_shade)
    _commit(base, neck, t=2)

    torso = new(CELL_W, CELL_H)
    _torso_back(torso, c, dy)
    _commit(base, torso, t=2)

    if c.backpack:
        _backpack_back(base, c, dy, dx=dx, walk=walk)
    if c.bag == "hip":
        _hip_bag_back(base, c, dy, walk, dx=0)

    # 手臂
    arms = new(CELL_W, CELL_H)
    bag_hand = None
    if c.bag in ("briefcase", "tote"):
        bag_hand = _hold_bag_back_left(base, c, dy, walk)
        # 左侧持包手臂
        rrect(arms, 9 + dx, 36 + dy, 6, 12, 3, c.top)
        rect(arms, 10 + dx, 37 + dy, 2, 6, c.top_light)
        rect(arms, 13 + dx, 39 + dy, 2, 8, c.top_dark)
        fy = 46 + dy
        rrect(arms, 9 + dx, fy, 4, 5, 2, c.skin)
        rect(arms, 11 + dx, fy + 1, 2, 3, c.skin_mid)
        hx, hy = bag_hand
        _hand(arms, hx + dx, hy, c, r=3)
        _sleeve_front(arms, c, 1, dy, ay=(1 if walk else 0))
    else:
        _sleeve_front(arms, c, -1, dy, ay=(1 if walk else 0))
        _sleeve_front(arms, c, 1, dy, ay=(-2 if walk else 0))
    _commit(base, arms, t=2)

    _head_back_base(base, c, dy=dy, dx=dx)
    _hair_back(base, c, dy=dy, dx=dx)
    return base


# ---------------------------------------------------------------------------
# 侧面视图（facing left；right 由整体镜像得到）
# ---------------------------------------------------------------------------

def _side_legs(base, c, walk):
    """侧面腿脚：facing left；walk 时近腿向前迈、远腿在后。"""
    far = new(CELL_W, CELL_H)
    near = new(CELL_W, CELL_H)
    if walk:
        # 远腿（后）
        rrect(far, 23, 54, 6, 4, 2, c.pants_dark)
        rrect(far, 27, 57, 6, 4, 2, c.pants_dark)
        rect(far, 28, 57, 2, 3, c.pants)
        rrect(far, 26, 61, 11, 5, 2, c.shoe)
        rect(far, 28, 62, 4, 1, c.shoe_light)
        hline(far, 28, 35, 65, c.shoe_sole)
        px(far, 27, 62, c.shoe_light)
    else:
        rrect(far, 23, 54, 6, 10, 2, c.pants_dark)
        rect(far, 24, 56, 2, 5, c.pants)
        rrect(far, 21, 62, 12, 5, 2, c.shoe)
        rect(far, 23, 63, 4, 1, c.shoe_light)
        hline(far, 23, 31, 66, c.shoe_sole)
    _commit(base, far, t=2)

    if walk:
        # 近腿（前迈）
        rrect(near, 17, 54, 7, 4, 2, c.pants)
        rrect(near, 13, 57, 7, 4, 2, c.pants)
        rect(near, 18, 54, 2, 3, c.pants_light)
        rect(near, 14, 57, 2, 3, c.pants_light)
        rrect(near, 8, 62, 13, 5, 3, c.shoe)
        rect(near, 10, 63, 4, 1, c.shoe_light)
        px(near, 9, 63, c.shoe_light)
        hline(near, 10, 19, 66, c.shoe_sole)
    else:
        rrect(near, 18, 54, 7, 10, 3, c.pants)
        rect(near, 19, 56, 2, 6, c.pants_light)
        rect(near, 23, 57, 2, 6, c.pants_dark)
        rrect(near, 14, 62, 12, 5, 3, c.shoe)
        rect(near, 16, 63, 4, 1, c.shoe_light)
        px(near, 15, 63, c.shoe_light)
        hline(near, 16, 24, 66, c.shoe_sole)
        px(near, 24, 64, c.shoe_light)
    if c.id == "customer_student":
        # 白球鞋侧条
        if walk:
            rect(near, 12, 64, 2, 2, c.shoe_accent)
            hline(near, 10, 18, 64, WHITE)
        else:
            rect(near, 18, 64, 2, 2, c.shoe_accent)
            hline(near, 16, 23, 64, WHITE)
    _commit(base, near, t=2)


def _torso_side(layer, c, dy):
    """侧面躯干（facing left）。"""
    top = c.top
    rrect(layer, 18, 34 + dy, 15, 19, 5, top)          # x 18..32, y 34..52
    rrect(layer, 17, 39 + dy, 3, 10, 1, top)           # 微凸的小肚子/前襟
    # 高光（朝左受光）与背侧暗部
    rect(layer, 19, 36 + dy, 2, 8, c.top_light)
    rrect(layer, 30, 37 + dy, 3, 12, 1, c.top_dark)
    rrect(layer, 19, 50 + dy, 12, 3, 1, c.top_shade)

    outer = c.outer
    if outer == "shirt":
        # 前襟与领口
        rect(layer, 19, 35 + dy, 2, 6, c.top_light)
        poly(layer, [(18, 34 + dy), (23, 34 + dy), (21, 38 + dy), (18, 38 + dy)], c.top_dark)
        if c.apron_kind == "bib":
            a, al, ad, ash, st = c.apron, c.apron_light, c.apron_dark, c.apron_shade, c.strap
            # 围裙裙摆（前侧）
            rrect(layer, 15, 46 + dy, 12, 9, 3, a)
            rrect(layer, 15, 52 + dy, 11, 3, 2, ad)
            rect(layer, 16, 46 + dy, 2, 5, al)
            # 围裙胸片（前侧）
            rrect(layer, 16, 38 + dy, 8, 12, 2, a)
            rect(layer, 17, 38 + dy, 2, 9, al)
            rect(layer, 22, 40 + dy, 2, 10, ad)
            # 颈带：从肩后绕到胸片
            pixel_line(layer, 20, 34 + dy, 21, 38 + dy, st, thick=2)
            pixel_line(layer, 24, 34 + dy, 23, 38 + dy, st, thick=2)
            # 腰带绕到背后 + 小蝴蝶结（短飘带，避免像尾巴）
            rect(layer, 25, 47 + dy, 9, 3, ad)
            rect(layer, 26, 47 + dy, 5, 1, al)
            ellipse(layer, 33, 46 + dy, 3, 3, ad)
            rect(layer, 31, 46 + dy, 3, 1, al)
            poly(layer, [(33, 49 + dy), (35, 49 + dy), (36, 53 + dy), (34, 52 + dy)], ad)
            px(layer, 34, 48 + dy, a)
            px(layer, 34, 45 + dy, al)
            # 口袋与细节
            if c.id == "player":
                rrect(layer, 17, 44 + dy, 6, 5, 1, ad)
                hline(layer, 18, 22, 45 + dy, al)
                rect(layer, 21, 42 + dy, 2, 3, c.accent)
                px(layer, 21, 42 + dy, c.accent_hi)
                px(layer, 20, 41 + dy, c.accent)
                # 胸片徽记
                px(layer, 19, 40 + dy, c.accent_hi)
                px(layer, 20, 41 + dy, c.accent)
                px(layer, 19, 42 + dy, c.accent_hi)
            else:
                rrect(layer, 17, 44 + dy, 6, 5, 1, CREAM)
                hline(layer, 18, 22, 45 + dy, WHITE)
                hline(layer, 18, 21, 48 + dy, ad)
                px(layer, 19, 46 + dy, c.accent)
                px(layer, 19, 47 + dy, c.accent_dark)
                # 胸牌
                rrect(layer, 18, 40 + dy, 3, 3, 1, GOLD)
                px(layer, 18, 40 + dy, GOLD_HI)

    elif outer == "cardigan":
        # 奶油内搭前襟 + 橙色开衫侧片
        rrect(layer, 17, 36 + dy, 4, 15, 2, CREAM)
        rect(layer, 18, 37 + dy, 2, 9, WHITE)
        rect(layer, 20, 38 + dy, 1, 11, c.top_dark)
        # 纽扣
        for by in (42, 46, 50):
            px(layer, 20, by + dy, GOLD)
            px(layer, 19, by + dy, GOLD_MID)
            px(layer, 20, by + dy, GOLD_HI)
        # V 领
        poly(layer, [(18, 34 + dy), (23, 34 + dy), (21, 39 + dy), (18, 39 + dy)], c.top_light)
        # 口袋
        pixel_line(layer, 19, 47 + dy, 24, 47 + dy, c.top_dark)
        rect(layer, 20, 48 + dy, 3, 1, c.top_light)
        # 下摆罗纹
        rect(layer, 18, 50 + dy, 13, 2, c.top_dark)
        for rx in range(19, 31, 3):
            px(layer, rx, 50 + dy, c.top_light)
        # 针织小纹
        for (tx, ty) in ((25, 39), (28, 43), (24, 46), (29, 47)):
            px(layer, tx, ty + dy, c.top_light)

    elif outer == "blazer":
        # 白衬衫前襟 + 青绿领带 + 西装翻领
        rrect(layer, 17, 35 + dy, 5, 9, 2, CREAM)
        rect(layer, 18, 35 + dy, 2, 7, WHITE)
        rect(layer, 19, 37 + dy, 2, 8, c.accent)
        px(layer, 19, 37 + dy, c.accent_hi)
        px(layer, 20, 42 + dy, c.accent_dark)
        px(layer, 20, 44 + dy, c.accent_dark)
        # 翻领
        poly(layer, [(22, 34 + dy), (27, 34 + dy), (24, 45 + dy), (21, 40 + dy)], c.top_light)
        pixel_line(layer, 22, 35 + dy, 24, 44 + dy, c.top_shade)
        pixel_line(layer, 27, 35 + dy, 24, 44 + dy, c.top_shade)
        # 纽扣
        px(layer, 24, 47 + dy, GOLD)
        px(layer, 24, 48 + dy, GOLD_DARK)
        px(layer, 24, 51 + dy, GOLD)
        px(layer, 24, 52 + dy, GOLD_DARK)
        # 侧袋盖
        hline(layer, 25, 30, 47 + dy, c.top_shade)
        # 下摆
        rect(layer, 19, 51 + dy, 13, 2, c.top_shade)
        # 袖笼线
        pixel_line(layer, 26, 36 + dy, 26, 47 + dy, c.top_shade)

    elif outer == "track":
        # 蓝白运动外套 side：拉链、短白条、立领、红领巾三角
        rrect(layer, 18, 36 + dy, 4, 13, 1, CREAM)
        vline(layer, 21, 37 + dy, 51 + dy, c.top_dark)
        for zy in range(40, 51, 3):
            px(layer, 21, zy + dy, CREAM)
        px(layer, 21, 38 + dy, GOLD_LIGHT)
        px(layer, 21, 39 + dy, GOLD)
        # 立领
        rrect(layer, 18, 34 + dy, 8, 3, 1, c.top_light)
        rect(layer, 19, 34 + dy, 4, 1, CREAM)
        # 短白条
        rect(layer, 17, 42 + dy, 3, 2, CREAM)
        # 红领巾：绕颈 + 前方三角
        rrect(layer, 17, 34 + dy, 10, 4, 2, c.accent)
        rect(layer, 18, 34 + dy, 5, 1, c.accent_hi)
        rrect(layer, 17, 37 + dy, 5, 3, 1, c.accent)
        poly(layer, [(17, 40 + dy), (23, 40 + dy), (20, 48 + dy)], c.accent)
        poly(layer, [(21, 40 + dy), (23, 40 + dy), (20, 48 + dy)], c.accent_dark)
        px(layer, 19, 42 + dy, c.accent_hi)
        px(layer, 19, 43 + dy, c.accent_hi)
        # 下摆
        rect(layer, 18, 50 + dy, 13, 3, c.top_dark)
        hline(layer, 19, 30, 50 + dy, c.top_light)
        # 侧袋
        pixel_line(layer, 24, 46 + dy, 29, 46 + dy, c.top_shade)

    elif outer == "zip":
        # 灰绿拉链外套：前襟拉链、立领、胸袋、下摆
        rrect(layer, 18, 34 + dy, 6, 3, 1, c.top_light)
        poly(layer, [(18, 37 + dy), (22, 37 + dy), (21, 39 + dy), (18, 39 + dy)], CREAM)
        vline(layer, 20, 38 + dy, 51 + dy, c.top_shade)
        for zy in range(39, 51, 2):
            px(layer, 20, zy + dy, c.top_light)
        rect(layer, 20, 37 + dy, 2, 2, GOLD_MID)
        px(layer, 20, 37 + dy, GOLD_HI)
        # 胸袋
        pixel_line(layer, 24, 42 + dy, 29, 42 + dy, c.top_dark)
        rect(layer, 24, 43 + dy, 5, 5, c.top_light)
        px(layer, 26, 43 + dy, GOLD_MID)
        px(layer, 25, 44 + dy, c.top_light)
        px(layer, 27, 46 + dy, c.top)
        # 下摆罗纹
        rect(layer, 18, 50 + dy, 13, 3, c.top_dark)
        for rx in range(19, 31, 3):
            px(layer, rx, 50 + dy, c.top_light)
        # 肩线
        pixel_line(layer, 25, 35 + dy, 27, 39 + dy, c.top_shade)


def _arm_side_layer(c, dy, walk, hold_sw=0):
    """近侧手臂（facing left）；返回 (arm_layer[未描边], hand_center)。"""
    layer = new(CELL_W, CELL_H)
    top = c.top
    mode = c.sleeve
    if hold_sw is not None:
        # 持包手臂：前伸向下握住提手
        rrect(layer, 21, 36 + dy, 6, 8, 3, top)
        rect(layer, 22, 37 + dy, 2, 5, c.top_light)
        rrect(layer, 17, 43 + dy, 6, 8, 3, top if mode == "long" else c.skin)
        if mode == "long":
            rect(layer, 18, 44 + dy, 2, 4, c.top_light)
            rect(layer, 21, 45 + dy, 2, 5, c.top_dark)
            hline(layer, 18, 22, 49 + dy, c.top_shade)
            px(layer, 18, 50 + dy, CREAM if c.outer in ("blazer", "track", "zip") else c.top_dark)
        else:
            rect(layer, 18, 44 + dy, 2, 4, c.skin_light)
            rect(layer, 21, 46 + dy, 2, 4, c.skin_mid)
            hline(layer, 18, 22, 44 + dy, c.top_light)
        _hand(layer, 17, 51 + dy + hold_sw, c, r=3)
        return layer, (17, 51 + dy + hold_sw)

    if walk:
        # 近侧手臂向前摆（配合近腿前迈，2 帧循环更活泼）
        rrect(layer, 20, 36 + dy, 6, 9, 3, top)
        rect(layer, 21, 37 + dy, 2, 5, c.top_light)
        if mode == "long":
            rrect(layer, 17, 43 + dy, 6, 8, 3, top)
            rect(layer, 18, 44 + dy, 2, 4, c.top_light)
            rect(layer, 21, 45 + dy, 2, 4, c.top_dark)
            hline(layer, 18, 22, 49 + dy, c.top_shade)
            _hand(layer, 17, 52 + dy, c, r=3)
            return layer, (17, 52 + dy)
        else:
            rrect(layer, 17, 43 + dy, 6, 7, 3, c.skin)
            rect(layer, 18, 44 + dy, 2, 3, c.skin_light)
            rect(layer, 21, 46 + dy, 2, 3, c.skin_mid)
            hline(layer, 18, 22, 44 + dy, c.top_light)
            _hand(layer, 17, 51 + dy, c, r=3)
            return layer, (17, 51 + dy)
    # idle：自然垂在身侧
    rrect(layer, 22, 36 + dy, 6, 10, 3, top)
    rect(layer, 23, 37 + dy, 2, 6, c.top_light)
    rect(layer, 26, 39 + dy, 2, 6, c.top_dark)
    if mode == "long":
        rrect(layer, 22, 44 + dy, 6, 7, 2, top)
        rect(layer, 23, 45 + dy, 2, 4, c.top_light)
        rect(layer, 26, 46 + dy, 2, 4, c.top_dark)
        hline(layer, 23, 27, 49 + dy, c.top_shade)
        if c.outer in ("blazer", "track", "zip"):
            rect(layer, 23, 49 + dy, 3, 1, CREAM)
        _hand(layer, 25, 53 + dy, c, r=3)
        return layer, (25, 53 + dy)
    else:
        rrect(layer, 22, 44 + dy, 6, 7, 3, c.skin)
        rect(layer, 23, 45 + dy, 2, 3, c.skin_light)
        rect(layer, 26, 46 + dy, 2, 3, c.skin_mid)
        hline(layer, 23, 27, 44 + dy, c.top_light)
        _hand(layer, 25, 52 + dy, c, r=3)
        return layer, (25, 52 + dy)


def _backpack_side(base, c, dy, walk):
    """学生书包侧面（在背后，即画面右侧）。"""
    bc = c.bag_colors
    sw = 1 if walk else 0
    pack = new(CELL_W, CELL_H)
    # 顶部提手
    rrect(pack, 32, 33 + dy, 6, 5, 2, bc["dark"])
    rrect(pack, 34, 34 + dy, 2, 2, 1, (0, 0, 0, 0))
    # 主包体
    rrect(pack, 31, 36 + dy, 13, 20, 5, bc["base"])
    rect(pack, 32, 37 + dy, 6, 2, bc["light"])
    px(pack, 33, 37 + dy, bc["hi"])
    rect(pack, 41, 40 + dy, 3, 12, bc["shade"])
    rect(pack, 33, 54 + dy, 9, 3, bc["dark"])
    # 翻盖
    rrect(pack, 30, 37 + dy, 12, 8, 3, bc["light"])
    rrect(pack, 31, 37 + dy, 6, 2, 1, bc["hi"])
    hline(pack, 32, 41, 44 + dy, bc["dark"])
    # 搭扣
    rect(pack, 34, 43 + dy, 4, 5, bc["strap"])
    rect(pack, 35, 45 + dy, 3, 3, bc["buckle"])
    px(pack, 35, 45 + dy, GOLD_HI)
    px(pack, 37, 47 + dy, GOLD_DARK)
    # 侧前袋（奶油）
    rrect(pack, 32, 48 + dy, 8, 6, 2, bc["pocket"])
    rect(pack, 33, 49 + dy, 5, 1, WHITE)
    hline(pack, 33, 39, 50 + dy, bc["dark"])
    px(pack, 36, 49 + dy, bc["base"])
    px(pack, 36, 51 + dy, bc["dark"])
    # 侧网兜 / 水壶袋
    rrect(pack, 38, 46 + dy, 5, 7, 2, bc["dark"])
    hline(pack, 39, 42, 47 + dy, bc["light"])
    rect(pack, 40, 48 + dy, 2, 3, bc["base"])
    _commit(base, pack, t=2)


def _bag_side(base, c, dy, walk):
    """侧面非手持包（居民斜挎包在近侧髋部；背包另处理）与持包（公文包/布包在身前）。"""
    bc = c.bag_colors
    sw = 1 if walk else 0
    if c.id == "customer_resident":
        # 斜挎带：从右肩（后上）斜到近侧包口
        pixel_line(base, 28, 35 + dy, 31, 47 + dy, bc["strap"], thick=2)
        pixel_line(base, 28, 36 + dy, 30, 46 + dy, bc["light"])
        bag = new(CELL_W, CELL_H)
        rrect(bag, 25, 47 + dy + sw, 12, 11, 3, bc["base"])
        rrect(bag, 25, 47 + dy + sw, 12, 5, 3, bc["light"])
        rect(bag, 27, 48 + dy + sw, 5, 1, bc["hi"])
        hline(bag, 27, 35, 51 + dy + sw, bc["dark"])
        rect(bag, 34, 53 + dy + sw, 3, 5, bc["dark"])
        rect(bag, 27, 56 + dy + sw, 7, 1, bc["dark"])
        # 搭扣 + 小挂饰
        rect(bag, 29, 51 + dy + sw, 3, 3, bc["buckle"])
        px(bag, 29, 51 + dy + sw, GOLD_HI)
        px(bag, 31, 53 + dy + sw, GOLD_DARK)
        rect(bag, 26, 52 + dy + sw, 2, 2, bc["base"])
        px(bag, 26, 57 + dy + sw, bc["strap"])
        _commit(base, bag, t=2)

    elif c.id == "customer_office_worker":
        # 公文包在身前（由近侧手提握）
        y0 = 55 + dy + sw
        x0 = 11
        hx = 17
        case = new(CELL_W, CELL_H)
        # 提环
        rrect(case, hx - 3, 51 + dy + sw, 7, 5, 2, bc["handle"])
        rrect(case, hx - 2, 52 + dy + sw, 5, 3, 2, (0, 0, 0, 0))
        rrect(case, x0, y0, 11, 10, 2, bc["base"])
        rrect(case, x0 + 1, y0 + 1, 9, 2, 1, bc["light"])
        rect(case, x0 + 1, y0 + 1, 4, 1, bc["hi"])
        rect(case, x0 + 1, y0 + 4, 9, 1, bc["dark"])
        rect(case, x0 + 8, y0 + 6, 3, 4, bc["shade"])
        rect(case, x0 + 2, y0 + 8, 7, 2, bc["dark"])
        rect(case, x0 + 4, y0 + 2, 3, 3, bc["clasp"])
        px(case, x0 + 4, y0 + 2, GOLD_HI)
        px(case, x0 + 6, y0 + 4, GOLD_DARK)
        px(case, x0 + 2, y0 + 4, GOLD_MID)
        px(case, x0 + 8, y0 + 4, GOLD_MID)
        px(case, x0 + 1, y0 + 8, GOLD_MID)
        px(case, x0 + 9, y0 + 8, GOLD_DARK)
        hline(case, x0 + 2, x0 + 8, y0 + 7, bc["shade"])
        _commit(base, case, t=2)

    elif c.id == "customer_frugal_resident":
        y0 = 55 + dy + sw
        x0 = 12
        hx = 18
        # 提手布带
        for hxo in (x0 + 2, x0 + 7):
            pixel_line(base, hxo, y0 - 3, hx - 1, 51 + dy + sw, bc["strap"], thick=2)
        bag = new(CELL_W, CELL_H)
        rrect(bag, x0, y0, 12, 10, 3, bc["base"])
        rect(bag, x0 + 1, y0 + 1, 5, 1, bc["hi"])
        rrect(bag, x0 + 9, y0 + 2, 3, 7, 1, bc["dark"])
        rect(bag, x0 + 1, y0 + 6, 10, 2, bc["stripe"])
        rect(bag, x0 + 2, y0 + 6, 4, 1, BRICK_LIGHT)
        px(bag, x0 + 9, y0 + 7, bc["stripe_dark"])
        rrect(bag, x0 + 2, y0 + 2, 4, 3, 1, bc["patch"])
        px(bag, x0 + 2, y0 + 2, bc["patch_light"])
        px(bag, x0 + 5, y0 + 4, LEAF_DARK)
        px(bag, x0 + 5, y0 + 2, bc["patch_light"])
        rect(bag, x0 + 2, y0 + 9, 8, 1, bc["dark"])
        _commit(base, bag, t=2)


def _head_side_base(base, c, dy=0):
    """侧面头部（facing left）：额、鼻尖、下巴、耳朵。"""
    head = new(CELL_W, CELL_H)
    rrect(head, 11, 12 + dy, 24, 22, 9, c.skin)      # 头颅 x11..34, y12..33
    rrect(head, 9, 23 + dy, 4, 4, 2, c.skin)         # 小鼻尖 x9..12
    rrect(head, 10, 29 + dy, 4, 3, 1, c.skin)        # 圆润下巴
    # 耳朵
    ellipse(head, 30, 24 + dy, 3, 4, c.skin)
    px(head, 30, 24 + dy, c.skin_shade)
    px(head, 31, 25 + dy, c.skin_shade)
    px(head, 30, 26 + dy, c.skin_mid)
    # 下颌与后颈阴影
    rrect(head, 14, 32 + dy, 13, 2, 1, c.skin_mid)
    rect(head, 32, 27 + dy, 2, 4, c.skin_mid)
    # 额头 / 鼻梁柔光
    rect(head, 14, 17 + dy, 2, 3, c.skin_light)
    px(head, 10, 24 + dy, c.skin_light)
    _commit(base, head, t=2)


def _face_side(base, c, dy=0):
    """侧面五官（facing left）。"""
    ex, ey = 15, 22 + dy
    brow = c.hair_light if c.hair_kind == "grey" else c.hair
    hline(base, ex - 2, ex + 1, ey - 2, brow)
    # 眼睛
    rect(base, ex - 1, ey, 3, 3, c.hair_dark)
    px(base, ex, ey + 3, c.hair_dark)
    px(base, ex - 1, ey, WHITE)
    px(base, ex, ey + 2, c.hair_light)
    px(base, ex - 1, ey + 1, c.hair_light)
    # 腮红（侧面小块，紧贴鼻翼后）
    rect(base, 11, ey + 4, 3, 1, BLUSH)
    rect(base, 12, ey + 5, 2, 1, BLUSH)
    # 鼻下阴影 + 嘴
    px(base, 11, ey + 4, c.skin_shade)
    px(base, 10, ey + 5, c.skin_shade)
    if c.moustache:
        hline(base, 9, 13, ey + 5, c.hair)
        px(base, 9, ey + 5, c.hair_dark)
        px(base, 13, ey + 5, c.hair_dark)
        px(base, 11, ey + 7, LIP)
        px(base, 12, ey + 7, LIP)
    else:
        px(base, 11, ey + 6, LIP)
        px(base, 12, ey + 7, LIP)
        px(base, 13, ey + 6, LIP)
    # 眼镜（侧面：单镜框 + 镜腿）
    if c.glasses:
        frame = INK_SOFT
        f = new(CELL_W, CELL_H)
        x0, x1 = 12, 18
        y0, y1 = ey - 2, ey + 4
        hline(f, x0, x1, y0, frame)
        hline(f, x0, x1, y1, frame)
        vline(f, x0, y0, y1, frame)
        vline(f, x1, y0, y1, frame)
        px(f, x0, y0, (0, 0, 0, 0))
        px(f, x0, y1, (0, 0, 0, 0))
        px(f, x1, y0, (0, 0, 0, 0))
        px(f, x0 + 1, y0 + 1, SKY_HI)
        px(f, x0 + 2, y0 + 1, SKY_LIGHT)
        base.alpha_composite(f)
        pixel_line(base, x1 + 1, y0 + 2, 28, y0 + 3, frame)
        px(base, 28, y0 + 4, frame)
    if c.earrings:
        rect(base, 29, 28 + dy, 2, 2, GOLD)
        px(base, 29, 28 + dy, GOLD_HI)


def _hair_side(base, c, dy=0):
    """侧面发型/帽子（facing left），全部硬边描边。"""
    kind = c.hair_kind

    if kind == "messy":
        h = new(CELL_W, CELL_H)
        # 头顶与后脑
        rrect(h, 16, 8 + dy, 19, 12, 6, c.hair)
        ellipse(h, 25, 15 + dy, 11, 8, c.hair)
        rrect(h, 28, 14 + dy, 8, 13, 4, c.hair)
        # 后翘发束
        poly(h, [(34, 10 + dy), (38, 8 + dy), (37, 12 + dy), (34, 13 + dy)], c.hair)
        poly(h, [(34, 16 + dy), (39, 17 + dy), (37, 20 + dy), (34, 20 + dy)], c.hair)
        # 头顶呆毛（两小撮，侧面轮廓更柔和）
        poly(h, [(25, 8 + dy), (28, 5 + dy), (30, 5 + dy), (29, 9 + dy)], c.hair)
        poly(h, [(29, 8 + dy), (33, 6 + dy), (34, 7 + dy), (32, 10 + dy)], c.hair)
        # 前额刘海（向左下扫，发梢止于 y=17）
        poly(h, [(17, 10 + dy), (12, 13 + dy), (10, 17 + dy), (13, 15 + dy), (15, 18 + dy),
                 (18, 15 + dy), (21, 17 + dy), (23, 13 + dy), (23, 9 + dy)], c.hair)
        # 鬓角
        poly(h, [(24, 16 + dy), (28, 16 + dy), (28, 24 + dy), (26, 26 + dy), (24, 23 + dy)], c.hair)
        # 高光 / 发流
        rrect(h, 18, 9 + dy, 6, 2, 1, c.hair_light)
        rect(h, 23, 10 + dy, 4, 2, c.hair_light)
        px(h, 20, 9 + dy, c.hair_hi)
        px(h, 25, 10 + dy, c.hair_hi)
        rect(h, 31, 16 + dy, 2, 5, c.hair_light)
        pixel_line(h, 28, 12 + dy, 33, 20 + dy, c.hair_dark)
        pixel_line(h, 21, 12 + dy, 25, 21 + dy, c.hair_dark)
        px(h, 27, 22 + dy, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "bob":
        hc = c.hat_colors
        h = new(CELL_W, CELL_H)
        # 后侧发束与波波头轮廓
        rrect(h, 23, 15 + dy, 13, 15, 5, c.hair)
        ellipse(h, 28, 22 + dy, 8, 8, c.hair)
        # 低马尾
        rrect(h, 34, 23 + dy, 4, 10, 2, c.hair)
        rect(h, 36, 25 + dy, 2, 6, c.hair_dark)
        rrect(h, 34, 23 + dy, 4, 3, 1, c.accent)
        px(h, 34, 23 + dy, c.accent_hi)
        px(h, 36, 25 + dy, c.accent_dark)
        rect(h, 35, 30 + dy, 2, 3, c.hair_light)
        # 鬓发（耳前）
        poly(h, [(22, 16 + dy), (27, 16 + dy), (27, 28 + dy), (24, 29 + dy), (22, 25 + dy)], c.hair)
        # 帽下刘海
        poly(h, [(14, 15 + dy), (12, 19 + dy), (15, 17 + dy), (17, 19 + dy), (20, 17 + dy), (23, 16 + dy)], c.hair)
        # 高光
        rect(h, 24, 18 + dy, 2, 6, c.hair_light)
        px(h, 24, 18 + dy, c.hair_hi)
        rect(h, 31, 22 + dy, 2, 6, c.hair_light)
        px(h, 34, 26 + dy, c.hair_hi)
        pixel_line(h, 29, 17 + dy, 31, 28 + dy, c.hair_dark)
        # 帽冠
        rrect(h, 13, 6 + dy, 21, 10, 5, hc["base"])
        rrect(h, 15, 6 + dy, 11, 2, 1, hc["light"])
        rect(h, 16, 6 + dy, 4, 2, hc["hi"])
        rrect(h, 29, 8 + dy, 5, 6, 2, hc["dark"])
        # 帽带
        rect(h, 13, 13 + dy, 22, 2, hc["band"])
        rect(h, 15, 13 + dy, 6, 1, WHITE)
        rect(h, 31, 14 + dy, 4, 1, hc["dark"])
        # 帽檐（向左伸出）
        rrect(h, 5, 15 + dy, 15, 3, 1, hc["visor"])
        rect(h, 8, 15 + dy, 9, 1, hc["dark"])
        rect(h, 7, 16 + dy, 4, 1, hc["light"])
        px(h, 5, 16 + dy, hc["base"])
        hline(h, 9, 18, 18 + dy, hc["dark"])
        # 帽徽（侧面小星）
        px(h, 16, 10 + dy, hc["emblem"])
        px(h, 15, 11 + dy, hc["emblem"])
        px(h, 16, 11 + dy, GOLD_HI)
        px(h, 17, 11 + dy, hc["emblem"])
        px(h, 16, 12 + dy, hc["emblem"])
        _commit(base, h, t=2)

    elif kind == "short":
        hc = c.hat_colors
        h = new(CELL_W, CELL_H)
        rrect(h, 24, 15 + dy, 12, 12, 5, c.hair)
        ellipse(h, 29, 21 + dy, 7, 7, c.hair)
        # 鬓角与帽下碎发
        poly(h, [(23, 16 + dy), (27, 16 + dy), (27, 24 + dy), (24, 25 + dy), (23, 22 + dy)], c.hair)
        poly(h, [(14, 16 + dy), (16, 19 + dy), (18, 17 + dy), (21, 19 + dy), (23, 17 + dy)], c.hair)
        rect(h, 25, 19 + dy, 2, 5, c.hair_light)
        px(h, 25, 19 + dy, c.hair_hi)
        rect(h, 32, 22 + dy, 2, 4, c.hair_dark)
        # 帽冠
        rrect(h, 13, 5 + dy, 21, 11, 5, hc["base"])
        rrect(h, 15, 5 + dy, 11, 2, 1, hc["light"])
        rect(h, 16, 5 + dy, 4, 2, hc["hi"])
        rrect(h, 29, 7 + dy, 5, 7, 2, hc["dark"])
        # 奶油帽带
        rect(h, 13, 12 + dy, 22, 2, hc["band"])
        rect(h, 15, 12 + dy, 6, 1, WHITE)
        rect(h, 31, 13 + dy, 4, 1, hc["dark"])
        # 帽檐
        rrect(h, 5, 14 + dy, 15, 4, 2, hc["visor"])
        rect(h, 8, 14 + dy, 9, 1, hc["base"])
        rect(h, 7, 15 + dy, 4, 1, hc["light"])
        hline(h, 9, 18, 17 + dy, hc["dark"])
        # 帽徽小星
        px(h, 16, 9 + dy, GOLD_HI)
        px(h, 15, 10 + dy, hc["emblem"])
        px(h, 16, 10 + dy, hc["emblem"])
        px(h, 17, 10 + dy, hc["emblem"])
        px(h, 16, 11 + dy, hc["emblem"])
        _commit(base, h, t=2)

    elif kind == "bun":
        h = new(CELL_W, CELL_H)
        # 发髻（后上）
        ellipse(h, 36, 12 + dy, 5, 5, c.hair)
        ellipse(h, 36, 12 + dy, 3, 3, c.hair_light)
        px(h, 34, 10 + dy, c.hair_hi)
        px(h, 35, 9 + dy, c.hair_hi)
        pixel_line(h, 34, 14 + dy, 38, 12 + dy, c.hair_dark)
        # 砖红发绳
        poly(h, [(31, 15 + dy), (37, 13 + dy), (38, 15 + dy), (32, 17 + dy)], c.accent)
        px(h, 32, 15 + dy, c.accent_hi)
        px(h, 36, 15 + dy, c.accent_dark)
        # 头顶与后脑
        rrect(h, 17, 9 + dy, 17, 11, 6, c.hair)
        ellipse(h, 25, 15 + dy, 11, 8, c.hair)
        rrect(h, 29, 14 + dy, 7, 12, 4, c.hair)
        # 鬓发
        poly(h, [(23, 16 + dy), (28, 16 + dy), (28, 27 + dy), (25, 29 + dy), (23, 24 + dy)], c.hair)
        # 斜分刘海
        poly(h, [(17, 10 + dy), (12, 13 + dy), (10, 17 + dy), (13, 15 + dy), (15, 18 + dy),
                 (18, 15 + dy), (21, 17 + dy), (23, 13 + dy), (23, 9 + dy)], c.hair)
        # 高光/发流
        rrect(h, 18, 10 + dy, 6, 2, 1, c.hair_light)
        rect(h, 25, 11 + dy, 4, 2, c.hair_light)
        px(h, 20, 10 + dy, c.hair_hi)
        px(h, 27, 11 + dy, c.hair_hi)
        rect(h, 31, 17 + dy, 2, 6, c.hair_light)
        px(h, 32, 24 + dy, c.hair_hi)
        pixel_line(h, 20, 12 + dy, 24, 22 + dy, c.hair_dark)
        pixel_line(h, 28, 15 + dy, 32, 24 + dy, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "sidepart":
        h = new(CELL_W, CELL_H)
        rrect(h, 17, 9 + dy, 17, 11, 6, c.hair)
        ellipse(h, 25, 15 + dy, 11, 8, c.hair)
        rrect(h, 29, 14 + dy, 7, 12, 4, c.hair)
        poly(h, [(24, 15 + dy), (28, 16 + dy), (28, 24 + dy), (25, 25 + dy), (24, 22 + dy)], c.hair)
        poly(h, [(17, 10 + dy), (12, 13 + dy), (10, 16 + dy), (13, 15 + dy), (15, 17 + dy),
                 (18, 15 + dy), (21, 16 + dy), (23, 13 + dy), (23, 9 + dy)], c.hair)
        # 分线
        pixel_line(h, 20, 9 + dy, 22, 14 + dy, c.hair_dark)
        # 高光
        rrect(h, 23, 10 + dy, 6, 2, 1, c.hair_light)
        rect(h, 18, 11 + dy, 3, 2, c.hair_light)
        px(h, 26, 10 + dy, c.hair_hi)
        px(h, 20, 11 + dy, c.hair_hi)
        rect(h, 31, 17 + dy, 2, 5, c.hair_light)
        rect(h, 34, 20 + dy, 2, 4, c.hair_dark)
        pixel_line(h, 28, 13 + dy, 33, 23 + dy, c.hair_dark)
        _commit(base, h, t=2)

    elif kind == "grey":
        hc = c.hat_colors
        h = new(CELL_W, CELL_H)
        # 灰白后发 / 鬓角
        rrect(h, 24, 15 + dy, 12, 12, 5, c.hair)
        ellipse(h, 29, 21 + dy, 7, 7, c.hair)
        rrect(h, 29, 24 + dy, 7, 5, 2, c.hair)
        poly(h, [(24, 17 + dy), (28, 17 + dy), (28, 25 + dy), (25, 26 + dy), (24, 22 + dy)], c.hair)
        # 灰发纹理
        rect(h, 25, 19 + dy, 2, 4, c.hair_light)
        px(h, 25, 19 + dy, c.hair_hi)
        rect(h, 32, 23 + dy, 2, 5, c.hair_light)
        for (hx_, hy_) in ((31, 27), (34, 26), (29, 27)):
            px(h, hx_, hy_ + dy, c.hair_hi)
        rect(h, 34, 25 + dy, 2, 3, c.hair_dark)
        pixel_line(h, 29, 19 + dy, 33, 25 + dy, c.hair_dark)
        # 帽冠
        rrect(h, 12, 7 + dy, 22, 10, 5, hc["base"])
        rrect(h, 14, 7 + dy, 12, 2, 1, hc["light"])
        rect(h, 16, 7 + dy, 4, 2, hc["hi"])
        rrect(h, 30, 9 + dy, 4, 6, 2, hc["dark"])
        # 帽带
        rect(h, 12, 14 + dy, 22, 2, hc["band"])
        rect(h, 14, 14 + dy, 8, 1, hc["light"])
        rect(h, 31, 15 + dy, 3, 1, hc["dark"])
        # 帽顶小扣
        rrect(h, 22, 5 + dy, 4, 3, 1, hc["button"])
        px(h, 23, 5 + dy, hc["hi"])
        px(h, 24, 6 + dy, hc["dark"])
        # 小帽檐（向左突出）
        rrect(h, 5, 16 + dy, 14, 3, 1, hc["visor"])
        rect(h, 8, 16 + dy, 8, 1, hc["base"])
        rect(h, 7, 17 + dy, 3, 1, hc["light"])
        px(h, 5, 17 + dy, hc["base"])
        hline(h, 9, 17, 19 + dy, hc["dark"])
        # 帽缝线
        pixel_line(h, 20, 8 + dy, 22, 13 + dy, hc["dark"])
        pixel_line(h, 28, 8 + dy, 29, 13 + dy, hc["dark"])
        _commit(base, h, t=2)


def draw_side(c, walk):
    """侧面视图（facing left，right 由镜像得到）。"""
    base = new(CELL_W, CELL_H)
    _shadow(base)
    dy = -1 if walk else 0
    holding = c.bag in ("briefcase", "tote")

    # 远侧手臂（仅行走帧在身前露出一点，增加摆动感；持包角色不画）
    if walk and not holding:
        far_arm = new(CELL_W, CELL_H)
        rrect(far_arm, 15, 43 + dy, 5, 8, 2, c.top_dark)
        if c.sleeve == "long":
            _hand(far_arm, 16, 52 + dy, c, r=3)
        else:
            rrect(far_arm, 15, 44 + dy, 5, 6, 2, c.skin_mid)
            _hand(far_arm, 16, 52 + dy, c, r=3)
        _commit(base, far_arm, t=2)

    # 腿脚
    _side_legs(base, c, walk)

    # 脖子
    neck = new(CELL_W, CELL_H)
    rrect(neck, 20, 30 + dy, 8, 7, 2, c.skin)
    rect(neck, 21, 30 + dy, 5, 2, c.skin_shade)
    rect(neck, 26, 32 + dy, 2, 4, c.skin_shade)
    _commit(base, neck, t=2)

    # 躯干
    torso = new(CELL_W, CELL_H)
    _torso_side(torso, c, dy)
    _commit(base, torso, t=2)

    # 背部背包
    if c.backpack:
        _backpack_side(base, c, dy, walk)

    # 包（斜挎 / 手持）
    if c.bag in ("hip", "briefcase", "tote"):
        _bag_side(base, c, dy, walk)

    # 近侧手臂
    if holding:
        sw = 1 if walk else 0
        arm, _ = _arm_side_layer(c, dy, walk, hold_sw=sw)
    else:
        arm, _ = _arm_side_layer(c, dy, walk, hold_sw=None)
    _commit(base, arm, t=2)

    # 头
    _head_side_base(base, c, dy)
    _hair_side(base, c, dy)
    _face_side(base, c, dy)
    return base


# ---------------------------------------------------------------------------
# 3/4 正面（down_left，朝左前）与 3/4 背面（up_left，朝左后）
# ---------------------------------------------------------------------------

def _legs_front3q(base, c, walk):
    """3/4 正面腿脚：近侧（画面左）腿略前探。"""
    far = new(CELL_W, CELL_H)
    near = new(CELL_W, CELL_H)
    if walk:
        # 远腿（后、右）
        rrect(far, 25, 53, 7, 7, 2, c.pants_dark)
        rrect(far, 27, 57, 6, 5, 2, c.pants_dark)
        rect(far, 28, 55, 2, 2, c.pants)
        rrect(far, 27, 62, 9, 5, 2, c.shoe)
        rect(far, 29, 63, 3, 1, c.shoe_light)
        hline(far, 29, 34, 66, c.shoe_sole)
        # 近腿（前、左）
        rrect(near, 15, 53, 7, 6, 2, c.pants)
        rrect(near, 12, 57, 7, 5, 2, c.pants)
        rect(near, 16, 54, 2, 4, c.pants_light)
        rect(near, 13, 58, 2, 3, c.pants_light)
        rrect(near, 8, 61, 12, 5, 3, c.shoe)
        rect(near, 10, 62, 4, 1, c.shoe_light)
        hline(near, 10, 18, 65, c.shoe_sole)
    else:
        rrect(far, 24, 53, 7, 11, 3, c.pants)
        rect(far, 25, 55, 2, 7, c.pants_light)
        rect(far, 29, 56, 2, 7, c.pants_dark)
        rrect(far, 24, 62, 10, 5, 2, c.shoe)
        rect(far, 26, 63, 4, 1, c.shoe_light)
        hline(far, 26, 32, 66, c.shoe_sole)
        rrect(near, 15, 53, 8, 11, 3, c.pants)
        rect(near, 16, 55, 2, 7, c.pants_light)
        rect(near, 21, 56, 2, 7, c.pants_dark)
        rrect(near, 12, 62, 11, 5, 3, c.shoe)
        rect(near, 14, 63, 4, 1, c.shoe_light)
        px(near, 13, 63, c.shoe_light)
        hline(near, 14, 21, 66, c.shoe_sole)
    if c.id == "customer_student":
        if walk:
            rect(near, 17, 63, 2, 2, c.shoe_accent)
            rect(far, 31, 63, 2, 2, c.shoe_accent)
            hline(far, 28, 34, 64, WHITE)
        else:
            rect(near, 17, 64, 2, 2, c.shoe_accent)
            rect(far, 29, 64, 2, 2, c.shoe_accent)
            hline(far, 26, 32, 64, WHITE)
    _commit(base, near, t=2)
    _commit(base, far, t=2)


def _legs_back3q(base, c, walk):
    """3/4 背面腿脚：近侧（画面左）腿略前探，保持背面鞋形。"""
    far = new(CELL_W, CELL_H)
    near = new(CELL_W, CELL_H)
    if walk:
        rrect(far, 25, 53, 7, 7, 2, c.pants_dark)
        rrect(far, 27, 57, 6, 5, 2, c.pants_dark)
        rect(far, 28, 55, 2, 2, c.pants)
        rrect(far, 27, 62, 9, 5, 2, c.shoe)
        rect(far, 29, 63, 3, 1, c.shoe_light)
        hline(far, 29, 34, 66, c.shoe_sole)
        rrect(near, 15, 53, 7, 6, 2, c.pants)
        rrect(near, 12, 57, 7, 5, 2, c.pants)
        rect(near, 16, 54, 2, 4, c.pants_light)
        rect(near, 13, 58, 2, 3, c.pants_light)
        rrect(near, 8, 61, 12, 5, 3, c.shoe)
        rect(near, 10, 62, 4, 1, c.shoe_light)
        hline(near, 10, 18, 65, c.shoe_sole)
    else:
        rrect(far, 24, 53, 7, 11, 3, c.pants)
        rect(far, 25, 55, 2, 7, c.pants_light)
        rect(far, 29, 56, 2, 7, c.pants_dark)
        rrect(far, 24, 62, 10, 5, 2, c.shoe)
        rect(far, 26, 63, 4, 1, c.shoe_light)
        hline(far, 26, 32, 66, c.shoe_sole)
        rrect(near, 15, 53, 8, 11, 3, c.pants)
        rect(near, 16, 55, 2, 7, c.pants_light)
        rect(near, 21, 56, 2, 7, c.pants_dark)
        rrect(near, 12, 62, 11, 5, 3, c.shoe)
        rect(near, 14, 63, 4, 1, c.shoe_light)
        px(near, 13, 63, c.shoe_light)
        hline(near, 14, 21, 66, c.shoe_sole)
    if c.id == "customer_student":
        if walk:
            rect(near, 17, 62, 2, 2, c.shoe_accent)
            rect(far, 31, 63, 2, 2, c.shoe_accent)
            hline(far, 28, 34, 64, WHITE)
        else:
            rect(near, 17, 64, 2, 2, c.shoe_accent)
            rect(far, 29, 64, 2, 2, c.shoe_accent)
            hline(far, 26, 32, 64, WHITE)
    _commit(base, near, t=2)
    _commit(base, far, t=2)


def _head_front3q_base(base, c, dy=0):
    """3/4 正面头基底（朝左前）：左耳 + 鼻尖小凸起 + 偏左的脸。"""
    ears = new(CELL_W, CELL_H)
    ellipse(ears, 8, 24 + dy, 2, 3, c.skin)
    px(ears, 8, 26 + dy, c.skin_shade)
    px(ears, 7, 25 + dy, c.skin_mid)
    if c.earrings:
        rect(ears, 6, 27 + dy, 2, 2, GOLD)
        px(ears, 6, 27 + dy, GOLD_HI)
    _commit(base, ears, t=2)

    head = new(CELL_W, CELL_H)
    rrect(head, 9, 11 + dy, 25, 23, 9, c.skin)       # 头略朝左转：x9..33
    rrect(head, 6, 23 + dy, 5, 4, 2, c.skin)         # 朝左的小鼻尖 x6..10
    # 下颌 / 右颊阴影（右侧留出更多后脑/发束空间）
    rrect(head, 13, 32 + dy, 15, 2, 1, c.skin_mid)
    rrect(head, 31, 21 + dy, 2, 8, 1, c.skin_mid)
    # 鼻尖柔光 / 鼻翼影 / 额角柔光
    px(head, 7, 24 + dy, c.skin_light)
    px(head, 10, 26 + dy, c.skin_shade)
    px(head, 11, 28 + dy, c.skin_shade)
    rect(head, 11, 17 + dy, 2, 3, c.skin_light)
    _commit(base, head, t=2)


def _hair_front3q_extra(base, c, dy=0):
    """3/4 正面：在头发主层下先补一块右侧（后脑侧）发束，使头型更立体。"""
    kind = c.hair_kind
    h = new(CELL_W, CELL_H)
    if kind == "messy":
        rrect(h, 29, 13 + dy, 8, 13, 3, c.hair)
        rect(h, 35, 19 + dy, 2, 5, c.hair_dark)
        px(h, 32, 15 + dy, c.hair_light)
        px(h, 33, 22 + dy, c.hair_dark)
    elif kind == "bob":
        rrect(h, 29, 15 + dy, 8, 14, 3, c.hair)
        rect(h, 36, 21 + dy, 2, 6, c.hair_dark)
        rect(h, 31, 19 + dy, 2, 5, c.hair_light)
        px(h, 33, 23 + dy, c.hair_hi)
    elif kind == "short":
        rrect(h, 29, 16 + dy, 7, 10, 3, c.hair)
        rect(h, 35, 21 + dy, 2, 4, c.hair_dark)
    elif kind == "bun":
        rrect(h, 29, 14 + dy, 7, 12, 3, c.hair)
        rect(h, 35, 20 + dy, 2, 5, c.hair_dark)
    elif kind == "sidepart":
        rrect(h, 29, 14 + dy, 7, 12, 3, c.hair)
        rect(h, 35, 20 + dy, 2, 5, c.hair_dark)
        rect(h, 31, 16 + dy, 2, 4, c.hair_light)
    elif kind == "grey":
        rrect(h, 29, 17 + dy, 7, 10, 2, c.hair)
        rect(h, 35, 21 + dy, 2, 4, c.hair_dark)
    _commit(base, h, t=2)


def _face_front3q(base, c, dy=0):
    """3/4 正面五官：朝左前，双眼间距略缩、鼻子偏左。"""
    _face_features_front(base, c, cx=20, eye_y=22, eye_dx=5, dy=dy)
    # 3/4 侧鼻影（在偏左的鼻梁旁加一点小投影）
    px(base, 19, 26 + dy, c.skin_shade)
    # 远侧眼睛略窄（3/4 透视）：把远眼外缘 1px 还原为肤色，保留 2px 宽
    px(base, 26, 22 + dy, c.skin)
    px(base, 26, 23 + dy, c.skin)
    px(base, 26, 25 + dy, c.skin)
    px(base, 26, 25 + dy, c.skin)


def draw_front3q(c, walk):
    """3/4 正面视图（down_left，朝左前）。"""
    base = new(CELL_W, CELL_H)
    _shadow(base)
    dy = -1 if walk else 0

    # 学生：书包在身后右侧露出更多
    if c.backpack:
        bc = c.bag_colors
        pack = new(CELL_W, CELL_H)
        rrect(pack, 17, 35 + dy, 24, 21, 7, bc["dark"])
        rrect(pack, 18, 36 + dy, 22, 18, 6, bc["base"])
        rrect(pack, 19, 36 + dy, 8, 2, 1, bc["light"])
        rrect(pack, 37, 40 + dy, 6, 14, 2, bc["base"])
        rrect(pack, 37, 40 + dy, 6, 3, 2, bc["light"])
        rect(pack, 41, 44 + dy, 2, 8, bc["dark"])
        rrect(pack, 38, 45 + dy, 3, 6, 1, bc["dark"])
        px(pack, 39, 46 + dy, bc["light"])
        _commit(base, pack, t=2)

    _legs_front3q(base, c, walk)

    neck = new(CELL_W, CELL_H)
    rrect(neck, 20, 30 + dy, 6, 7, 2, c.skin)
    rect(neck, 21, 30 + dy, 4, 3, c.skin_shade)
    rect(neck, 24, 32 + dy, 2, 4, c.skin_shade)
    _commit(base, neck, t=2)

    torso = new(CELL_W, CELL_H)
    _torso_front(torso, c, dy, walk)
    _commit(base, torso, t=2)

    arms = new(CELL_W, CELL_H)
    _sleeve_front(arms, c, -1, dy, ay=(-2 if walk else 0))
    if c.bag in ("briefcase", "tote"):
        _bag_hold_front(base, c, dy, walk, dx=1)
        sw = 1 if walk else 0
        rrect(arms, 34, 36 + dy, 6, 12, 3, c.top)
        rect(arms, 35, 37 + dy, 2, 6, c.top_light)
        rect(arms, 38, 39 + dy, 2, 8, c.top_dark)
        fy = 46 + dy
        rrect(arms, 35, fy, 4, 5, 2, c.skin)
        rect(arms, 37, fy + 1, 2, 3, c.skin_mid)
        _hand(arms, 38, 51 + dy + sw, c, r=3)
    else:
        _sleeve_front(arms, c, 1, dy, ay=(1 if walk else 0))
    _commit(base, arms, t=2)

    _front_bag_layer(base, c, dy, walk, dx=1)

    # 头：右后发束 → 头基底 → 偏左主发/帽 → 五官
    _hair_front3q_extra(base, c, dy)
    _head_front3q_base(base, c, dy)
    _hair_front(base, c, dy=dy, dx=-3)
    _face_front3q(base, c, dy)
    return base


def _visor_peek_left(base, c, dy):
    """3/4 背面：在左侧露出一点帽檐/帽舌，强化朝左后的朝向。"""
    hc = c.hat_colors or {}
    kind = c.hair_kind
    if kind == "bob":
        y, x0, vis = 15 + dy, 4, hc["visor"]
        tip = new(CELL_W, CELL_H)
        rrect(tip, x0, y, 7, 3, 1, vis)
        rect(tip, x0 + 1, y, 4, 1, hc["base"])
        px(tip, x0 + 1, y + 1, hc["light"])
        _commit(base, tip, t=2)
    elif kind == "short":
        y, x0, vis = 14 + dy, 4, hc["visor"]
        tip = new(CELL_W, CELL_H)
        rrect(tip, x0, y, 7, 3, 1, vis)
        rect(tip, x0 + 1, y, 4, 1, hc["base"])
        px(tip, x0 + 1, y + 1, hc["light"])
        _commit(base, tip, t=2)
    elif kind == "grey":
        y, x0, vis = 16 + dy, 4, hc["visor"]
        tip = new(CELL_W, CELL_H)
        rrect(tip, x0, y, 7, 3, 1, vis)
        rect(tip, x0 + 1, y, 4, 1, hc["base"])
        px(tip, x0 + 1, y + 1, hc["light"])
        _commit(base, tip, t=2)


def _hip_bag_back(base, c, dy, walk, dx=0):
    """居民斜挎包背面（在画面左侧髋部）。"""
    bc = c.bag_colors
    sw = 1 if walk else 0
    x0, y0 = 5 + dx, 47 + dy + sw
    bag = new(CELL_W, CELL_H)
    rrect(bag, x0, y0, 10, 11, 3, bc["base"])
    rrect(bag, x0, y0, 10, 5, 3, bc["light"])
    rect(bag, x0 + 2, y0 + 1, 4, 1, bc["hi"])
    rect(bag, x0 + 1, y0 + 4, 8, 1, bc["dark"])
    rect(bag, x0, y0 + 6, 2, 4, bc["dark"])
    rect(bag, x0 + 2, y0 + 9, 6, 1, bc["dark"])
    rect(bag, x0 + 4, y0 + 4, 2, 3, bc["buckle"])
    px(bag, x0 + 4, y0 + 4, GOLD_HI)
    px(bag, x0 + 5, y0 + 6, GOLD_DARK)
    px(bag, x0 + 3, y0 + 10, bc["strap"])
    _commit(base, bag, t=2)
    # 背带三角（从右肩到左腰）
    pixel_line(base, 30 + dx, 35 + dy, 16 + dx, 50 + dy, bc["strap"], thick=2)
    pixel_line(base, 30 + dx, 35 + dy, 17 + dx, 49 + dy, bc["light"])


def draw_back3q(c, walk):
    """3/4 背面视图（up_left，朝左后）：左耳/左颊 + 左偏的包与帽檐。"""
    base = new(CELL_W, CELL_H)
    _shadow(base)
    dy = (-1 if walk else 0)

    _legs_back3q(base, c, walk)

    neck = new(CELL_W, CELL_H)
    rrect(neck, 20, 30 + dy, 6, 7, 2, c.skin)
    rect(neck, 21, 30 + dy, 4, 3, c.skin_shade)
    rect(neck, 24, 31 + dy, 2, 5, c.skin_shade)
    _commit(base, neck, t=2)

    torso = new(CELL_W, CELL_H)
    _torso_back(torso, c, dy)
    _commit(base, torso, t=2)

    if c.backpack:
        _backpack_back(base, c, dy, dx=-3, walk=walk)

    if c.bag == "hip":
        _hip_bag_back(base, c, dy, walk, dx=0)

    arms = new(CELL_W, CELL_H)
    if c.bag in ("briefcase", "tote"):
        _hold_bag_back_left(base, c, dy, walk)
        rrect(arms, 9, 36 + dy, 6, 12, 3, c.top)
        rect(arms, 10, 37 + dy, 2, 6, c.top_light)
        rect(arms, 13, 39 + dy, 2, 8, c.top_dark)
        fy = 46 + dy
        rrect(arms, 9, fy, 4, 5, 2, c.skin)
        rect(arms, 11, fy + 1, 2, 3, c.skin_mid)
        sw = 1 if walk else 0
        _hand(arms, 10, 51 + dy + sw, c, r=3)
        _sleeve_front(arms, c, 1, dy, ay=(1 if walk else 0))
    else:
        _sleeve_front(arms, c, -1, dy, ay=(-1 if walk else 0))
        _sleeve_front(arms, c, 1, dy, ay=(1 if walk else 0))
    _commit(base, arms, t=2)

    # 头：背面基底（左侧露脸颊与耳）→ 帽檐尖 → 发/帽（右移 1px，让出左脸）
    _head_back_base(base, c, dy=dy, dx=-1, peek=True)
    _visor_peek_left(base, c, dy)
    _hair_back(base, c, dy=dy, dx=1)
    # 左后 3/4：露出一点睫毛/眼尾，提示面朝左后
    px(base, 7, 23 + dy, c.hair_dark)
    px(base, 8, 23 + dy, c.hair_dark)
    px(base, 8, 24 + dy, c.hair_dark)
    px(base, 7, 24 + dy, c.hair_dark)
    return base


# ---------------------------------------------------------------------------
# 32×32 小头像（可选交付）：暖色徽章底 + 正面头部裁切
# ---------------------------------------------------------------------------

PORTRAIT_BADGES = {
    "player": (CREAM_MID, CREAM, WOOD_LIGHT, BRICK),
    "employee": (TEAL_HI, CREAM, TEAL_LIGHT, GOLD),
    "customer_student": (SKY_LIGHT, SKY_HI, SKY, GOLD),
    "customer_resident": (ORANGE_HI, CREAM, ORANGE, BRICK),
    "customer_office_worker": (INDIGO_LIGHT, LILAC, INDIGO, GOLD),
    "customer_frugal_resident": (LEAF_HI, SAGE_HI, LEAF_LIGHT, BRICK),
}


def render_portrait(spec):
    """32×32 头像：圆角徽章 + 该角色正面头部（保持原始像素，不缩放）。"""
    base, hi, mid, accent = PORTRAIT_BADGES[spec.id]
    img = new(32, 32)
    # 外描边 + 徽章底
    rrect(img, 0, 0, 32, 32, 9, INK)
    rrect(img, 2, 2, 28, 28, 7, accent)
    rrect(img, 3, 3, 26, 26, 6, mid)
    rrect(img, 4, 4, 24, 21, 5, base)
    # 顶部柔光与底部装饰带
    rect(img, 7, 4, 12, 1, hi)
    rect(img, 5, 5, 4, 1, hi)
    dither_region(img, 5, 19, 22, 5, mid, alpha_val=150, density=0.4, mode="bayer")
    # 底部小圆点装饰
    for px_ in (9, 13, 17, 21):
        px(img, px_, 26, accent)
    # 裁切正面头部（1:1 像素）：x 8..39, y 4..35
    cell = draw_front(spec, False)
    head = cell.crop((8, 4, 40, 36))
    img.alpha_composite(head, dest=(0, 0))
    return img


# ---------------------------------------------------------------------------
# 组装：sheet / 单格
# ---------------------------------------------------------------------------

VIEW_BY_DIR = {
    0: ("down", False),
    1: ("down_left", False),
    2: ("left", False),
    3: ("up_left", False),
    4: ("up", False),
    5: ("up_left", True),
    6: ("left", True),
    7: ("down_left", True),
}


def render_cell(spec, dir_index, frame_index):
    view, mirror = VIEW_BY_DIR[dir_index]
    walk = frame_index == 1
    if view == "down":
        cell = draw_front(spec, walk)
    elif view == "down_left":
        cell = draw_front3q(spec, walk)
    elif view == "left":
        cell = draw_side(spec, walk)
    elif view == "up_left":
        cell = draw_back3q(spec, walk)
    elif view == "up":
        cell = draw_back(spec, walk)
    else:  # pragma: no cover
        raise ValueError(view)
    if mirror:
        cell = cell.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    return cell


def build_sheet(spec):
    sheet = new(SHEET_W, SHEET_H)
    for d in range(8):
        for f in range(2):
            cell = render_cell(spec, d, f)
            sheet.alpha_composite(cell, dest=(d * CELL_W, f * CELL_H))
    return sheet


def build_all_sheets():
    return {cid: build_sheet(SPECS[cid]) for cid in CHARACTER_IDS}


if __name__ == "__main__":
    # 快速调试：生成 down 预览
    import sys
    out = os.path.join(os.path.dirname(__file__), "preview", "_chars_debug.png")
    sheet = new(48 * 6, 72 * 4)
    for i, cid in enumerate(CHARACTER_IDS):
        for f in range(2):
            cell = draw_front(SPECS[cid], bool(f))
            sheet.alpha_composite(cell, dest=(i * 48, f * 72))
    bg = checker_bg(sheet.width, sheet.height, (214, 198, 170, 255), (200, 184, 156, 255), 12)
    bg.alpha_composite(sheet)
    save_png(scale_nearest(bg, 4), out)
    print("saved", out)
