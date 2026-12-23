"""原创 32×32 像素图标 13 枚 + 4×2 商品小图集（32×32/格）。

统一规则：
- 32×32 暖色圆角徽章：2px 深青灰外描边 + 2px 彩边 + 奶油色内底；内区 4..27 绘制图形。
- 图形 1–2px 深青灰描边、2–3 阶明暗，左上受光；不使用文字/字母/数字，含义由图形表达。
- 商品图集：4 列 × 2 行，透明底无徽章，便于叠在卡片/列表/货架上。
"""
from __future__ import annotations

from PIL import Image

from palette import *  # noqa: F401,F403
from pixelkit import *  # noqa: F401,F403

ICON_SIZE = 32
ICON_IDS = [
    "icon_clock",
    "icon_money",
    "icon_stock",
    "icon_shelf_restock",
    "icon_price_tag",
    "icon_cart",
    "icon_cashier",
    "icon_employee",
    "icon_consult",
    "icon_bill",
    "icon_event_heat",
    "icon_event_rain",
    "icon_event_sports",
]


# ---------------------------------------------------------------------------
# 徽章底
# ---------------------------------------------------------------------------

def badge(rim=WOOD, rim_dark=WOOD_DARK, rim_hi=WOOD_LIGHT,
          base=CREAM, base_hi=WHITE, base_dark=CREAM_MID, halo=None):
    img = new(32, 32)
    rrect(img, 0, 0, 32, 32, 9, INK)
    rrect(img, 2, 2, 28, 28, 7, rim_dark)
    rrect(img, 2, 2, 28, 27, 7, rim)
    # 边框受光/背光
    rrect(img, 4, 3, 17, 2, 1, rim_hi)
    rrect(img, 21, 3, 5, 1, 1, rim_hi)
    rrect(img, 5, 26, 22, 2, 1, rim_dark)
    rrect(img, 26, 7, 2, 17, 1, rim_dark)
    # 内底
    rrect(img, 4, 4, 24, 24, 6, base_dark)
    rrect(img, 4, 4, 24, 23, 6, base)
    rrect(img, 7, 5, 15, 2, 1, base_hi)
    rrect(img, 6, 23, 19, 4, 2, base_dark)
    rrect(img, 8, 24, 14, 2, 1, base)
    # 内阴影勾边
    hline(img, 8, 23, 27, base_dark)
    if halo is not None:
        ellipse(img, 16, 16, 9, 9, halo)
    # 四角小点装饰
    px(img, 6, 24, rim)
    px(img, 25, 24, rim)
    return img


def g(base, layer, t=1):
    """把图形层描边后叠到徽章上。"""
    base.alpha_composite(outlined(layer, INK, t))


def mini_poly(layer, pts, fill, hi=None, lo=None, outline=INK, t=1):
    """带描边的小多边形（在 32 网格内）。"""
    p = new(32, 32)
    poly(p, pts, fill)
    if hi:
        pass
    return outlined(p, outline, t)


# ---------------------------------------------------------------------------
# 13 个图标
# ---------------------------------------------------------------------------

def icon_clock():
    img = badge(rim=TEAL_MID, rim_dark=TEAL_DARK, rim_hi=TEAL_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(SKY_HI))
    lay = new(32, 32)
    # 双铃闹钟
    for bx in (8, 24):
        ellipse(lay, bx, 6, 4, 3, GOLD)
        ellipse(lay, bx, 6, 2, 1, GOLD_LIGHT)
        px(lay, bx - 2, 6, GOLD_HI)
    g(img, lay, 1)
    # 提手
    rrect(img, 14, 3, 4, 3, 1, INK)
    px(img, 15, 3, TEAL_LIGHT)
    px(img, 16, 3, TEAL_LIGHT)
    lay = new(32, 32)
    ellipse(lay, 16, 17, 10, 10, TEAL_MID)          # 钟身
    ellipse(lay, 16, 17, 8, 8, TEAL)                 # 表圈
    ellipse(lay, 16, 17, 7, 7, CREAM)                # 表盘
    g(img, lay, 1)
    # 表盘内细节（直接画在徽章上，位于表盘内部）
    hline(img, 16, 16, 9, TEAL_MID)                  # 12 点刻度
    hline(img, 16, 16, 24, TEAL_MID)                 # 6 点
    vline(img, 8, 16, 17, TEAL_MID)                  # 9 点
    vline(img, 24, 16, 17, TEAL_MID)                 # 3 点
    # 指针：时针指向 10 点，分针指向 2 点
    pixel_line(img, 16, 17, 12, 13, BRICK, thick=2)
    pixel_line(img, 16, 17, 20, 13, INK_SOFT, thick=2)
    rect(img, 15, 16, 3, 3, GOLD)
    px(img, 15, 16, GOLD_HI)
    px(img, 17, 18, GOLD_DARK)
    # 表盘高光
    px(img, 12, 12, WHITE)
    px(img, 13, 11, WHITE)
    # 两只小脚
    lay = new(32, 32)
    rrect(lay, 7, 25, 5, 3, 1, GOLD_MID)
    rrect(lay, 20, 25, 5, 3, 1, GOLD_MID)
    g(img, lay, 1)
    return img


def icon_money():
    img = badge(rim=GOLD_MID, rim_dark=GOLD_DARK, rim_hi=GOLD_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(GOLD_LIGHT))
    # 后方钞票（青绿）
    lay = new(32, 32)
    rrect(lay, 12, 5, 16, 10, 2, LEAF_MID)
    rect(lay, 14, 7, 12, 1, LEAF_LIGHT)
    rrect(lay, 15, 8, 6, 4, 1, LEAF_HI)
    px(lay, 17, 9, LEAF_DARK)
    px(lay, 18, 10, LEAF_DARK)
    px(lay, 24, 11, LEAF_LIGHT)
    g(img, lay, 1)
    # 前方铜钱：外圆 + 方孔
    lay = new(32, 32)
    ellipse(lay, 13, 19, 10, 10, GOLD_MID)
    ellipse(lay, 13, 19, 9, 9, GOLD)
    ellipse(lay, 13, 19, 7, 7, GOLD_LIGHT)
    # 方孔
    rrect(lay, 10, 16, 7, 7, 1, GOLD_DARK)
    rrect(lay, 11, 17, 5, 5, 1, BRICK_DARK)
    rrect(lay, 12, 18, 3, 3, 1, BRICK)
    g(img, lay, 1)
    # 铜钱高光与纹路
    px(img, 7, 14, GOLD_HI)
    px(img, 8, 13, GOLD_HI)
    px(img, 10, 12, GOLD_HI)
    px(img, 6, 19, GOLD_HI)
    px(img, 19, 24, GOLD_DARK)
    px(img, 18, 25, GOLD_DARK)
    px(img, 20, 22, GOLD_DARK)
    # 十字纹
    rect(img, 12, 12, 2, 2, GOLD_DARK)
    rect(img, 8, 20, 2, 2, GOLD_MID)
    # 小闪光
    px(img, 24, 6, WHITE)
    px(img, 25, 5, GOLD_HI)
    return img


def icon_stock():
    img = badge(rim=WOOD, rim_dark=WOOD_DARK, rim_hi=WOOD_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(CREAM_DARK))
    # 后方小纸箱
    lay = new(32, 32)
    rrect(lay, 17, 7, 10, 10, 1, _mixc(WOOD_LIGHT, CREAM_MID, 0.35))
    rect(lay, 18, 8, 8, 2, CREAM_MID)
    rect(lay, 21, 7, 3, 10, CREAM_DARK)       # 胶带
    rect(lay, 18, 12, 8, 1, _mixc(WOOD_MID, CREAM, 0.3))
    g(img, lay, 1)
    # 前方打开的大纸箱
    lay = new(32, 32)
    # 箱体
    rrect(lay, 5, 13, 19, 14, 2, _mixc(WOOD_LIGHT, CREAM_MID, 0.45))   # 牛皮纸色
    # 顶面
    poly(lay, [(5, 14), (8, 10), (25, 10), (23, 14)], _mixc(WOOD_HI, CREAM, 0.4))
    # 左/右开盖
    poly(lay, [(5, 13), (8, 10), (10, 8), (6, 10)], WOOD_LIGHT)
    poly(lay, [(22, 14), (25, 10), (27, 10), (24, 15)], WOOD_LIGHT)
    g(img, lay, 1)
    # 箱面细节（直接在徽章上）
    rect(img, 7, 16, 15, 2, _mixc(WOOD_LIGHT, CREAM_MID, 0.45))
    rect(img, 14, 11, 3, 12, CREAM)          # 胶带
    rect(img, 14, 11, 1, 12, WHITE)
    rect(img, 14, 15, 3, 1, CREAM_DARK)
    # 易碎/笑脸标签
    rrect(img, 8, 19, 4, 4, 1, CREAM)
    px(img, 9, 20, BRICK)
    px(img, 10, 21, BRICK)
    px(img, 9, 21, BRICK)
    # 底部阴影
    hline(img, 7, 22, 26, _mixc(WOOD_MID, CREAM, 0.2))
    hline(img, 9, 20, 25, _mixc(WOOD_MID, CREAM, 0.4))
    # 小闪光
    px(img, 24, 8, WHITE)
    return img


def icon_shelf_restock():
    img = badge(rim=LEAF_MID, rim_dark=LEAF_DARK, rim_hi=LEAF_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(LEAF_HI))
    # 木货架
    lay = new(32, 32)
    rrect(lay, 4, 6, 24, 23, 2, WOOD)        # 外框
    rect(lay, 5, 7, 22, 2, WOOD_LIGHT)
    # 三层内格
    for sy in (9, 15, 21):
        rect(lay, 7, sy, 18, 5, WOOD_DEEP)   # 背板
    # 层板
    rect(lay, 6, 14, 20, 2, WOOD_LIGHT)
    rect(lay, 6, 20, 20, 2, WOOD_LIGHT)
    rect(lay, 6, 26, 20, 2, WOOD_MID)
    g(img, lay, 1)
    # 商品：上层（零食袋/瓶）中层（罐/盒）
    # 上层
    rrect(img, 8, 10, 3, 4, 1, BRICK)
    px(img, 8, 10, BRICK_HI)
    px(img, 8, 11, GOLD_LIGHT)
    rrect(img, 12, 9, 3, 5, 1, GOLD)
    px(img, 12, 9, GOLD_HI)
    rect(img, 13, 11, 1, 2, BRICK_MID)
    rrect(img, 16, 10, 3, 4, 1, TEAL)
    px(img, 16, 10, TEAL_HI)
    rrect(img, 20, 9, 4, 5, 1, PLUM)
    px(img, 20, 9, MAUVE)
    px(img, 21, 11, PINK)
    # 中层
    rrect(img, 8, 16, 4, 4, 1, CREAM)
    rect(img, 9, 17, 2, 2, LEAF)
    rrect(img, 13, 15, 3, 5, 1, SKY)
    px(img, 13, 15, SKY_HI)
    px(img, 14, 17, BLUE_DARK)
    rrect(img, 17, 16, 4, 4, 1, ORANGE)
    px(img, 17, 16, ORANGE_HI)
    px(img, 19, 18, BRICK)
    rrect(img, 22, 16, 2, 4, 1, CREAM_MID)
    # 下层（被绿色补货徽记部分遮住）
    rrect(img, 8, 22, 8, 4, 1, PLUM)
    px(img, 8, 22, MAUVE)
    rect(img, 10, 23, 4, 1, PINK)
    # 右下绿色补货徽记：环形箭头 / 向上箭头
    lay = new(32, 32)
    ellipse(lay, 23, 22, 8, 8, LEAF_DARK)
    ellipse(lay, 23, 22, 6, 6, LEAF_MID)
    ellipse(lay, 23, 22, 5, 5, LEAF)
    g(img, lay, 1)
    # 向上粗箭头（奶油白）
    rect(img, 22, 18, 3, 7, CREAM)
    rect(img, 22, 18, 1, 6, WHITE)
    rect(img, 22, 25, 3, 1, CREAM_MID)
    poly(img, [(23, 14), (19, 19), (27, 19)], CREAM)
    poly(img, [(23, 15), (20, 19), (23, 19)], WHITE)
    px(img, 27, 23, LEAF_DEEP)
    return img


def icon_price_tag():
    img = badge(rim=BRICK_MID, rim_dark=BRICK_DARK, rim_hi=BRICK_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(GOLD_LIGHT))
    # 吊牌（左上切角造型）
    lay = new(32, 32)
    poly(lay, [(7, 8), (17, 7), (25, 14), (25, 25), (7, 25)], _mixc(GOLD, CREAM, 0.55))
    g(img, lay, 1)
    # 吊牌内部细节
    poly(img, [(8, 9), (16, 8), (23, 14), (23, 16), (8, 16)], CREAM)   # 高光面
    poly(img, [(23, 17), (23, 24), (8, 24), (8, 22), (23, 22)], CREAM_DARK)  # 底部暗面
    # 内描线
    pixel_line(img, 9, 10, 17, 9, BRICK_LIGHT)
    pixel_line(img, 9, 10, 9, 23, BRICK_LIGHT)
    # 穿绳孔 + 红绳
    rect(img, 11, 11, 3, 3, INK)
    px(img, 12, 12, CREAM_DARK)
    pixel_line(img, 11, 10, 7, 5, BRICK, thick=2)
    pixel_line(img, 7, 5, 4, 6, BRICK, thick=2)
    px(img, 6, 4, BRICK_HI)
    px(img, 5, 5, BRICK_HI)
    # 吊牌上的铜钱符号（金色圆 + 方孔）
    ellipse(img, 15, 18, 5, 5, GOLD_DARK)
    ellipse(img, 15, 18, 4, 4, GOLD)
    ellipse(img, 15, 18, 3, 3, GOLD_LIGHT)
    rrect(img, 14, 17, 3, 3, 1, BRICK_DARK)
    px(img, 15, 18, BRICK)
    px(img, 12, 15, GOLD_HI)
    # 右下角小铜钱（强调“价格”）
    lay = new(32, 32)
    ellipse(lay, 24, 23, 5, 5, GOLD_MID)
    ellipse(lay, 24, 23, 4, 4, GOLD)
    g(img, lay, 1)
    px(img, 24, 20, GOLD_HI)
    px(img, 24, 22, GOLD_LIGHT)
    rrect(img, 23, 22, 3, 3, 1, GOLD_DARK)
    px(img, 24, 23, CREAM)
    return img


def icon_cart():
    img = badge(rim=TEAL_MID, rim_dark=TEAL_DARK, rim_hi=TEAL_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(SKY_HI))
    # 推杆 + 把手（砖红握把）
    pixel_line(img, 25, 6, 22, 11, INK, thick=2)
    rrect(img, 24, 4, 6, 3, 1, BRICK)
    px(img, 25, 4, BRICK_HI)
    px(img, 28, 6, BRICK_DARK)
    # 车内商品（先画，被车篮盖住下半）
    lay = new(32, 32)
    ellipse(lay, 11, 9, 4, 4, BRICK)          # 红苹果
    px(lay, 9, 8, BRICK_HI)
    px(lay, 11, 5, LEAF_DARK)
    px(lay, 12, 5, LEAF)
    rrect(lay, 16, 7, 5, 7, 1, GOLD)          # 面包/饼干盒
    px(lay, 16, 7, GOLD_HI)
    rect(lay, 17, 9, 3, 2, BRICK_LIGHT)
    rrect(lay, 22, 8, 4, 6, 1, TEAL_LIGHT)    # 牛奶盒
    rect(lay, 23, 9, 2, 2, CREAM)
    g(img, lay, 1)
    # 车篮（梯形）
    lay = new(32, 32)
    poly(lay, [(6, 11), (27, 11), (24, 22), (9, 22)], TEAL_MID)
    poly(lay, [(6, 11), (27, 11), (26, 13), (7, 13)], TEAL_LIGHT)
    g(img, lay, 1)
    # 车篮横竖孔
    rect(img, 8, 14, 2, 7, TEAL_DARK)
    rect(img, 12, 13, 2, 8, TEAL_DARK)
    rect(img, 16, 13, 2, 8, TEAL_DARK)
    rect(img, 20, 13, 2, 8, TEAL_DARK)
    hline(img, 8, 23, 17, TEAL_LIGHT)
    hline(img, 10, 22, 21, TEAL_DARK)
    px(img, 8, 12, TEAL_HI)
    px(img, 9, 12, TEAL_HI)
    # 车架
    rect(img, 16, 22, 2, 3, INK_SOFT)
    pixel_line(img, 12, 25, 23, 25, INK, thick=2)
    # 轮子
    for wx in (10, 23):
        lay = new(32, 32)
        ellipse(lay, wx, 26, 4, 4, INK)
        ellipse(lay, wx, 26, 2, 2, GOLD)
        g(img, lay, 1)
        px(img, wx, 26, CREAM)
        px(img, wx - 2, 24, STEEL)
    return img


def icon_cashier():
    img = badge(rim=TEAL_MID, rim_dark=TEAL_DARK, rim_hi=TEAL_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(GOLD_LIGHT))
    # 收银机：上方显示屏 + 机身 + 按键 + 钱箱
    lay = new(32, 32)
    # 底座钱箱
    rrect(lay, 4, 21, 24, 7, 2, WOOD)
    rect(lay, 5, 22, 22, 2, WOOD_LIGHT)
    rect(lay, 6, 26, 20, 1, WOOD_DARK)
    # 机身
    rrect(lay, 7, 12, 19, 11, 2, TEAL_MID)
    rect(lay, 8, 13, 17, 2, TEAL_LIGHT)
    rect(lay, 22, 15, 3, 6, TEAL_DARK)
    g(img, lay, 1)
    # 钱箱抽屉线 + 把手
    hline(img, 6, 26, 22, WOOD_DARK)
    rrect(img, 14, 23, 6, 3, 1, GOLD)
    px(img, 15, 23, GOLD_HI)
    px(img, 18, 24, GOLD_DARK)
    # 键盘（奶油键帽 + 砖红功能键）
    for ky in (15, 17, 19):
        for kx in (9, 12, 15, 18):
            px(img, kx, ky, CREAM)
            px(img, kx + 1, ky, CREAM_MID if (kx + ky) % 4 else CREAM)
    px(img, 9, 19, BRICK)
    px(img, 18, 19, GOLD)
    px(img, 21, 16, TEAL_HI)
    # 显示屏
    lay = new(32, 32)
    rrect(lay, 8, 4, 17, 10, 2, TEAL_DARK)
    rect(lay, 9, 5, 15, 2, TEAL_DEEP)
    rrect(lay, 11, 6, 11, 6, 1, TEAL_INK)
    g(img, lay, 1)
    # 屏幕上的琥珀色数字段（无文字：三根短柱/方块）
    rect(img, 12, 9, 2, 2, GOLD_LIGHT)
    rect(img, 15, 8, 2, 3, GOLD)
    rect(img, 18, 9, 2, 2, GOLD_LIGHT)
    px(img, 13, 8, GOLD_HI)
    # 小票纸（从机身右侧探出）
    lay = new(32, 32)
    rrect(lay, 23, 11, 5, 10, 1, CREAM)
    g(img, lay, 1)
    hline(img, 24, 26, 13, CREAM_SHADOW)
    hline(img, 24, 26, 15, CREAM_SHADOW)
    hline(img, 24, 25, 17, CREAM_SHADOW)
    px(img, 26, 12, WHITE)
    return img


def icon_employee():
    img = badge(rim=TEAL_MID, rim_dark=TEAL_DARK, rim_hi=TEAL_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(TEAL_HI))
    # 肩部（奶油衬衫 + 青绿围裙）
    lay = new(32, 32)
    rrect(lay, 5, 23, 22, 7, 3, CREAM)
    rrect(lay, 8, 23, 16, 6, 2, TEAL_MID)
    rect(lay, 9, 24, 3, 5, TEAL)
    rect(lay, 13, 25, 6, 4, TEAL)
    rect(lay, 16, 25, 3, 3, CREAM)          # 口袋
    rect(lay, 20, 24, 3, 5, TEAL_DARK)
    # 脖子
    rect(lay, 14, 20, 4, 4, SKIN_MID)
    g(img, lay, 1)
    # 头发（后层）
    lay = new(32, 32)
    rrect(lay, 7, 10, 18, 13, 6, HAIR_MID)
    rrect(lay, 6, 15, 5, 8, 2, HAIR_MID)
    rrect(lay, 21, 15, 5, 8, 2, HAIR_MID)
    g(img, lay, 1)
    # 脸
    lay = new(32, 32)
    rrect(lay, 9, 11, 14, 13, 6, SKIN_LIGHT)
    rect(lay, 10, 14, 8, 2, SKIN_LIGHT)
    g(img, lay, 1)
    # 工作帽
    lay = new(32, 32)
    rrect(lay, 7, 4, 18, 8, 5, TEAL_MID)
    rrect(lay, 9, 4, 9, 2, 1, TEAL)
    rect(lay, 10, 4, 3, 2, TEAL_LIGHT)
    rect(lay, 8, 11, 16, 2, CREAM)
    rrect(lay, 6, 12, 20, 3, 1, TEAL_DARK)
    rect(lay, 9, 12, 8, 1, TEAL)
    g(img, lay, 1)
    # 帽子徽章
    ellipse(img, 16, 8, 2, 2, GOLD)
    px(img, 15, 7, GOLD_HI)
    px(img, 17, 9, GOLD_DARK)
    # 五官（简洁亲切）
    rect(img, 12, 15, 2, 3, HAIR_DARK)
    rect(img, 18, 15, 2, 3, HAIR_DARK)
    px(img, 12, 15, WHITE)
    px(img, 18, 15, WHITE)
    px(img, 12, 17, HAIR_LIGHT)
    px(img, 18, 17, HAIR_LIGHT)
    # 腮红 + 微笑
    rect(img, 10, 18, 2, 1, BLUSH)
    rect(img, 20, 18, 2, 1, BLUSH)
    px(img, 15, 19, LIP)
    px(img, 16, 20, LIP)
    px(img, 17, 19, LIP)
    # 刘海两绺
    rect(img, 10, 12, 2, 3, HAIR_MID)
    rect(img, 20, 12, 2, 3, HAIR_MID)
    px(img, 10, 12, HAIR_LIGHT)
    # 胸牌
    rect(img, 21, 26, 3, 2, GOLD)
    px(img, 21, 26, GOLD_HI)
    return img


def icon_consult():
    img = badge(rim=ORANGE_DARK, rim_dark=_mixc(ORANGE_DARK, BRICK_DARK, 0.5), rim_hi=ORANGE_HI,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(PINK_HI))
    # 后层小气泡（暖橙 + 爱心）
    lay = new(32, 32)
    rrect(lay, 16, 12, 12, 11, 4, ORANGE)
    poly(lay, [(21, 22), (24, 22), (22, 26)], ORANGE)
    rrect(lay, 17, 13, 10, 3, 2, ORANGE_HI)
    g(img, lay, 1)
    # 爱心
    px(img, 21, 17, BRICK_DARK)
    px(img, 22, 16, BRICK_DARK)
    px(img, 23, 17, BRICK_DARK)
    px(img, 24, 16, BRICK_DARK)
    px(img, 25, 17, BRICK_DARK)
    rect(img, 21, 18, 5, 2, BRICK_DARK)
    px(img, 22, 20, BRICK_DARK)
    px(img, 23, 21, BRICK_DARK)
    px(img, 24, 20, BRICK_DARK)
    px(img, 22, 17, CREAM)
    px(img, 23, 18, WHITE)
    px(img, 23, 17, BRICK_HI)
    # 前层大气泡（奶油 + 三个青绿点）
    lay = new(32, 32)
    rrect(lay, 4, 5, 19, 14, 5, CREAM)
    poly(lay, [(8, 18), (14, 18), (8, 24)], CREAM)
    g(img, lay, 1)
    # 气泡高光/暗边
    rect(img, 7, 7, 8, 1, WHITE)
    rect(img, 6, 8, 2, 2, WHITE)
    hline(img, 8, 20, 17, CREAM_DARK)
    px(img, 20, 16, CREAM_DARK)
    # 三个圆点
    for dx in (8, 13, 18):
        ellipse(img, dx, 11, 2, 2, TEAL_MID)
        px(img, dx - 1, 10, TEAL_HI)
        px(img, dx + 1, 12, TEAL_DARK)
    return img


def icon_bill():
    img = badge(rim=BRICK_MID, rim_dark=BRICK_DARK, rim_hi=BRICK_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(CREAM_DARK))
    # 底层第二张账单（浅青）
    lay = new(32, 32)
    poly(lay, [(11, 6), (26, 6), (26, 25), (25, 24), (23, 26), (21, 24), (19, 26), (17, 24), (15, 26), (13, 24), (11, 26)], SKY_LIGHT)
    rect(lay, 19, 9, 5, 1, SKY_DARK)
    g(img, lay, 1)
    # 前层账单纸（奶油白，锯齿底）
    lay = new(32, 32)
    poly(lay, [(6, 4), (21, 4), (21, 25), (20, 24), (18, 26), (16, 24), (14, 26), (12, 24), (10, 26), (8, 24), (6, 25)], CREAM)
    g(img, lay, 1)
    # 纸面：抬头印章 + 数行“文字条”（抽象横线，不含真实文字）
    rect(img, 8, 6, 11, 2, BRICK)
    px(img, 8, 6, BRICK_HI)
    px(img, 18, 7, BRICK_DARK)
    # 横线
    for i, (y, x0, x1, col) in enumerate([
        (10, 8, 18, CREAM_SHADOW), (12, 8, 17, CREAM_SHADOW), (14, 8, 18, CREAM_SHADOW),
        (16, 8, 15, CREAM_SHADOW), (18, 8, 17, CREAM_SHADOW),
    ]):
        hline(img, x0, x1, y, col)
        px(img, x0, y, WOOD_LIGHT)
    # 合计行（砖红短条）
    hline(img, 8, 13, 21, BRICK_MID)
    hline(img, 15, 18, 21, BRICK)
    px(img, 15, 21, BRICK_HI)
    # 红色圆章
    lay = new(32, 32)
    ellipse(lay, 22, 20, 6, 6, BRICK)
    ellipse(lay, 22, 20, 4, 4, CREAM)
    g(img, lay, 1)
    px(img, 22, 17, BRICK)
    px(img, 21, 19, BRICK)
    px(img, 22, 19, BRICK)
    px(img, 23, 19, BRICK)
    px(img, 22, 21, BRICK)
    px(img, 20, 22, BRICK)
    px(img, 22, 22, BRICK)
    px(img, 24, 22, BRICK)
    # 小铜钱叠在左下角
    lay = new(32, 32)
    ellipse(lay, 8, 24, 5, 5, GOLD_MID)
    ellipse(lay, 8, 24, 4, 4, GOLD)
    g(img, lay, 1)
    px(img, 6, 21, GOLD_HI)
    rrect(img, 7, 23, 3, 3, 1, GOLD_DARK)
    px(img, 8, 24, CREAM)
    return img


def icon_event_heat():
    img = badge(rim=BRICK, rim_dark=BRICK_DARK, rim_hi=BRICK_LIGHT,
                base=_mixc(GOLD_LIGHT, CREAM, 0.55), base_dark=GOLD_LIGHT, halo=_soft(ORANGE_HI))
    # 太阳（左上，带光芒）
    lay = new(32, 32)
    # 光芒（8 向）
    for (x0, y0, x1, y1) in [(12, 3, 12, 6), (5, 6, 7, 8), (3, 13, 6, 13), (5, 19, 7, 17), (19, 6, 17, 8)]:
        pixel_line(lay, x0, y0, x1, y1, ORANGE, thick=2)
    ellipse(lay, 12, 13, 7, 7, ORANGE)
    g(img, lay, 1)
    # 太阳盘面
    ellipse(img, 12, 13, 5, 5, GOLD)
    ellipse(img, 11, 12, 3, 3, GOLD_LIGHT)
    px(img, 9, 10, GOLD_HI)
    px(img, 8, 12, GOLD_HI)
    px(img, 15, 16, ORANGE_DARK)
    # 小表情？——不画脸，保持“天气符号”简洁；加两道热浪
    # 温度计（右侧）
    lay = new(32, 32)
    rrect(lay, 21, 6, 6, 17, 3, CREAM)
    ellipse(lay, 24, 24, 5, 5, CREAM)
    g(img, lay, 1)
    # 温度计内管与红柱
    rect(img, 23, 8, 2, 14, CREAM_MID)
    rect(img, 23, 15, 2, 8, BRICK)
    ellipse(img, 24, 24, 3, 3, BRICK)
    px(img, 23, 22, BRICK_HI)
    px(img, 23, 23, BRICK_HI)
    px(img, 25, 25, BRICK_DARK)
    px(img, 23, 8, WHITE)
    # 刻度
    for ty in (10, 13, 16, 19):
        px(img, 26, ty, TEAL_MID)
    # 热浪小线（左下）
    pixel_line(img, 5, 25, 7, 23, ORANGE_DARK)
    pixel_line(img, 8, 25, 10, 23, ORANGE_DARK)
    return img


def icon_event_rain():
    img = badge(rim=BLUE, rim_dark=BLUE_DARK, rim_hi=SKY_MID,
                base=SKY_HI, base_dark=SKY_LIGHT, halo=_soft(SKY_LIGHT))
    # 雨滴（先画，位于云下）
    lay = new(32, 32)
    for (dx, dy) in ((9, 19), (16, 21), (23, 19)):
        poly(lay, [(dx - 2, dy), (dx + 2, dy), (dx, dy - 4)], WATER)
        rrect(lay, dx - 2, dy, 5, 4, 2, WATER)
    g(img, lay, 1)
    # 雨滴高光与深浅
    for (dx, dy) in ((9, 19), (16, 21), (23, 19)):
        px(img, dx - 1, dy, WATER_HI)
        px(img, dx - 1, dy + 1, WATER_HI)
        px(img, dx + 1, dy + 2, WATER_DARK)
    # 云（后层深色）
    lay = new(32, 32)
    ellipse(lay, 10, 11, 6, 5, _mixc(SLATE_LIGHT, SKY, 0.3))
    ellipse(lay, 17, 8, 7, 6, _mixc(SLATE_LIGHT, SKY, 0.3))
    ellipse(lay, 24, 11, 5, 5, _mixc(SLATE_LIGHT, SKY, 0.3))
    rrect(lay, 6, 11, 21, 7, 3, _mixc(SLATE_LIGHT, SKY, 0.3))
    g(img, lay, 1)
    # 云顶亮面
    rrect(img, 7, 7, 12, 3, 2, SKY_LIGHT)
    rrect(img, 13, 5, 8, 3, 2, WHITE)
    ellipse(img, 24, 9, 3, 2, SKY_LIGHT)
    rect(img, 9, 9, 3, 2, WHITE)
    # 云底暗面
    rrect(img, 8, 15, 17, 3, 2, _mixc(SKY_DARK, SLATE_MID, 0.35))
    rrect(img, 10, 16, 12, 2, 1, SKY_MID)
    # 一点点闪电/风线？保持雨云干净：加一条小雨线
    px(img, 13, 25, WATER_DARK)
    px(img, 20, 25, WATER_DARK)
    return img


def icon_event_sports():
    img = badge(rim=BRICK, rim_dark=BRICK_DARK, rim_hi=BRICK_LIGHT,
                base=CREAM, base_dark=CREAM_MID, halo=_soft(GOLD_LIGHT))
    # 跑道弧线（底部）
    lay = new(32, 32)
    ellipse(lay, 16, 24, 12, 5, BRICK_MID)
    ellipse(lay, 16, 23, 11, 4, CREAM_MID)
    g(img, lay, 1)
    # 跑道分道线
    for yy in (23, 25):
        for xx in range(7, 26):
            if (xx + yy) % 2 == 0 and 6 < xx < 25:
                px(img, xx, yy, CREAM)
    # 旗杆
    pixel_line(img, 8, 5, 8, 25, INK, thick=2)
    rrect(img, 6, 4, 4, 3, 1, GOLD)
    px(img, 7, 4, GOLD_HI)
    # 红旗（三角旗）
    lay = new(32, 32)
    poly(lay, [(10, 6), (21, 9), (10, 13)], BRICK)
    g(img, lay, 1)
    poly(img, [(11, 7), (17, 9), (11, 10)], BRICK_LIGHT)
    px(img, 12, 8, GOLD_HI)
    px(img, 12, 9, GOLD_LIGHT)
    px(img, 19, 10, BRICK_DARK)
    # 金奖杯（右下）
    lay = new(32, 32)
    # 杯身
    poly(lay, [(17, 11), (28, 11), (27, 18), (25, 21), (20, 21), (18, 18)], GOLD)
    rrect(lay, 21, 21, 3, 4, 1, GOLD_MID)
    rrect(lay, 18, 24, 9, 3, 1, GOLD_MID)
    # 双耳
    rrect(lay, 14, 12, 4, 2, 1, GOLD_MID)
    rrect(lay, 14, 12, 2, 5, 1, GOLD_MID)
    rrect(lay, 14, 16, 4, 2, 1, GOLD_MID)
    rrect(lay, 27, 12, 3, 2, 1, GOLD_MID)
    rrect(lay, 28, 12, 2, 5, 1, GOLD_MID)
    rrect(lay, 27, 16, 3, 2, 1, GOLD_MID)
    g(img, lay, 1)
    # 奖杯细节
    rect(img, 19, 12, 6, 2, GOLD_LIGHT)
    px(img, 19, 12, GOLD_HI)
    px(img, 20, 13, GOLD_HI)
    rect(img, 24, 14, 2, 5, GOLD_MID)
    rect(img, 20, 16, 2, 3, GOLD_LIGHT)
    rect(img, 19, 24, 7, 1, GOLD_LIGHT)
    px(img, 22, 15, GOLD_HI)
    px(img, 23, 15, GOLD_HI)
    # 杯身小星
    px(img, 22, 13, CREAM)
    px(img, 21, 14, CREAM)
    px(img, 22, 14, CREAM)
    px(img, 23, 14, CREAM)
    px(img, 22, 15, CREAM)
    return img


ICON_BUILDERS = {
    "icon_clock": icon_clock,
    "icon_money": icon_money,
    "icon_stock": icon_stock,
    "icon_shelf_restock": icon_shelf_restock,
    "icon_price_tag": icon_price_tag,
    "icon_cart": icon_cart,
    "icon_cashier": icon_cashier,
    "icon_employee": icon_employee,
    "icon_consult": icon_consult,
    "icon_bill": icon_bill,
    "icon_event_heat": icon_event_heat,
    "icon_event_rain": icon_event_rain,
    "icon_event_sports": icon_event_sports,
}


def _soft(c):
    return (c[0], c[1], c[2], 255)


def _mixc(c1, c2, t):
    cc = mix(c1, c2, t)
    return (cc[0], cc[1], cc[2], 255)


def build_icons():
    return {name: ICON_BUILDERS[name]() for name in ICON_IDS}


# ---------------------------------------------------------------------------
# 商品图集 4×2（商品为透明底小物：1–2px 深青灰描边 + 左上高光）
# 顺序：bottled_water, spicy_snack, instant_noodle, potato_chips,
#       biscuit, gel_pen, exercise_book, boxed_milk
# ---------------------------------------------------------------------------

PRODUCT_ATLAS_COLS, PRODUCT_ATLAS_ROWS, PRODUCT_CELL = 4, 2, 32
PRODUCT_IDS = [
    "item_bottled_water", "item_spicy_snack", "item_instant_noodle", "item_potato_chips",
    "item_biscuit", "item_gel_pen", "item_exercise_book", "item_boxed_milk",
]


def _prod_bottle_water():
    img = new(32, 32)
    lay = new(32, 32)
    # 瓶身
    rrect(lay, 11, 9, 10, 19, 4, SKY_LIGHT)
    rrect(lay, 13, 5, 6, 5, 2, SKY)
    rrect(lay, 12, 3, 8, 4, 2, _mixc(BLUE, SKY, 0.35))       # 瓶盖
    g(img, lay, 1)
    # 水/高光
    rect(img, 12, 12, 2, 12, WHITE)
    rect(img, 13, 11, 1, 4, SKY_HI)
    rect(img, 18, 12, 2, 13, SKY_MID)
    rect(img, 17, 22, 2, 4, WATER)
    # 蓝色标签
    rrect(img, 11, 15, 10, 8, 1, BLUE)
    rect(img, 12, 16, 8, 1, SKY_MID)
    rect(img, 12, 21, 8, 1, BLUE_DARK)
    # 标签水滴
    ellipse(img, 16, 19, 2, 2, CREAM)
    px(img, 15, 18, WHITE)
    px(img, 17, 20, SKY_LIGHT)
    # 瓶盖细节
    rect(img, 13, 4, 6, 1, SKY_LIGHT)
    px(img, 14, 5, WHITE)
    # 瓶底反光
    hline(img, 14, 18, 27, SKY_MID)
    px(img, 15, 26, WHITE)
    return img


def _prod_spicy_snack():
    img = new(32, 32)
    lay = new(32, 32)
    rrect(lay, 8, 5, 16, 23, 2, BRICK)
    # 锯齿封口
    poly(lay, [(8, 5), (10, 3), (12, 5), (14, 3), (16, 5), (18, 3), (20, 5), (22, 3), (24, 5)], BRICK_MID)
    rect(lay, 8, 26, 16, 2, BRICK_DARK)
    g(img, lay, 1)
    # 袋子亮面与配色
    rect(img, 9, 6, 3, 18, BRICK_LIGHT)
    rect(img, 20, 8, 3, 16, BRICK_DARK)
    # 顶部黄条
    rect(img, 10, 7, 12, 3, GOLD)
    rect(img, 11, 7, 6, 1, GOLD_HI)
    # 中间辣椒图形
    pixel_line(img, 13, 16, 19, 12, CREAM, thick=2)
    px(img, 19, 11, LEAF_DARK)
    px(img, 20, 11, LEAF)
    px(img, 13, 17, CREAM_MID)
    pixel_line(img, 14, 19, 19, 16, BRICK_DARK, thick=2)
    # 辣椒火焰/小星
    px(img, 11, 14, GOLD_LIGHT)
    px(img, 21, 16, GOLD_LIGHT)
    px(img, 16, 20, GOLD_LIGHT)
    # 底部小条
    rect(img, 11, 24, 10, 2, CREAM_MID)
    px(img, 11, 24, WHITE)
    px(img, 20, 25, CREAM_SHADOW)
    return img


def _prod_instant_noodle():
    img = new(32, 32)
    lay = new(32, 32)
    # 袋装方便面（橙色袋子，圆角）
    rrect(lay, 8, 5, 16, 23, 3, ORANGE)
    poly(lay, [(8, 6), (10, 4), (12, 6), (14, 4), (16, 6), (18, 4), (20, 6), (22, 4), (24, 6)], ORANGE_DARK)
    rect(lay, 8, 26, 16, 2, ORANGE_DARK)
    g(img, lay, 1)
    # 袋子明暗
    rect(img, 9, 7, 3, 17, ORANGE_HI)
    rect(img, 20, 8, 3, 16, ORANGE_DARK)
    # 白色标签区
    rrect(img, 11, 11, 10, 10, 3, CREAM)
    rect(img, 12, 12, 5, 2, WHITE)
    hline(img, 12, 19, 19, CREAM_SHADOW)
    # 面条碗图形
    ellipse(img, 16, 15, 4, 2, GOLD_LIGHT)
    ellipse(img, 16, 14, 3, 1, GOLD_HI)
    pixel_line(img, 13, 14, 15, 12, GOLD_MID)
    pixel_line(img, 15, 15, 18, 12, GOLD_MID)
    px(img, 17, 17, GOLD_MID)
    # 碗
    poly(img, [(12, 16), (20, 16), (18, 19), (14, 19)], SKY_MID)
    px(img, 13, 16, SKY_HI)
    # 底部口味条
    rect(img, 11, 23, 10, 2, BRICK)
    px(img, 11, 23, BRICK_LIGHT)
    return img


def _prod_potato_chips():
    img = new(32, 32)
    lay = new(32, 32)
    rrect(lay, 8, 5, 16, 23, 3, GOLD)
    poly(lay, [(8, 5), (10, 3), (12, 5), (14, 3), (16, 5), (18, 3), (20, 5), (22, 3), (24, 5)], GOLD_MID)
    rect(lay, 8, 26, 16, 2, GOLD_DARK)
    g(img, lay, 1)
    # 明暗
    rect(img, 9, 7, 3, 17, GOLD_HI)
    rect(img, 20, 8, 3, 17, GOLD_MID)
    # 红色椭圆标
    ellipse(img, 16, 13, 6, 4, BRICK)
    ellipse(img, 16, 13, 5, 3, BRICK_LIGHT)
    px(img, 13, 11, BRICK_HI)
    # 薯片图形（三片叠放）
    ellipse(img, 13, 18, 4, 3, GOLD_LIGHT)
    ellipse(img, 16, 17, 4, 3, _mixc(GOLD_LIGHT, CREAM, 0.5))
    ellipse(img, 19, 18, 4, 3, GOLD_LIGHT)
    pixel_line(img, 12, 17, 14, 16, GOLD_HI)
    pixel_line(img, 15, 16, 17, 15, WHITE)
    pixel_line(img, 18, 17, 20, 16, GOLD_HI)
    px(img, 14, 19, GOLD_MID)
    px(img, 20, 19, GOLD_MID)
    # 小星屑
    px(img, 12, 22, GOLD_HI)
    px(img, 19, 23, GOLD_HI)
    rect(img, 11, 24, 10, 1, GOLD_MID)
    return img


def _prod_biscuit():
    img = new(32, 32)
    lay = new(32, 32)
    # 圆柱形饼干盒/袋（蓝色）
    rrect(lay, 8, 8, 16, 19, 3, BLUE)
    rrect(lay, 9, 4, 14, 6, 2, CREAM)       # 顶部露出饼干/封口
    g(img, lay, 1)
    # 顶部饼干
    ellipse(img, 16, 6, 5, 2, GOLD)
    ellipse(img, 16, 6, 4, 1, GOLD_LIGHT)
    px(img, 13, 6, GOLD_DARK)
    px(img, 16, 6, GOLD_DARK)
    px(img, 19, 6, GOLD_DARK)
    # 盒身
    rect(img, 9, 10, 3, 14, SKY_MID)
    rect(img, 20, 11, 3, 14, BLUE_DARK)
    rrect(img, 11, 13, 10, 9, 2, CREAM)
    # 饼干圆片图形
    ellipse(img, 16, 17, 4, 4, GOLD_LIGHT)
    ellipse(img, 16, 17, 3, 3, GOLD)
    px(img, 14, 15, GOLD_HI)
    px(img, 15, 16, GOLD_DARK)
    px(img, 17, 18, GOLD_DARK)
    px(img, 16, 17, GOLD_DARK)
    px(img, 16, 18, GOLD_DARK)
    rect(img, 11, 23, 10, 1, BLUE_DARK)
    px(img, 11, 22, SKY)
    return img


def _prod_gel_pen():
    img = new(32, 32)
    # 斜放中性笔（左下到右上），配一张小纸片？
    lay = new(32, 32)
    # 笔身：斜向粗线
    pixel_line(lay, 9, 24, 23, 9, BLUE, thick=3)
    # 笔帽
    rrect(lay, 20, 5, 6, 7, 2, INDIGO)
    # 笔尖
    poly(lay, [(9, 22), (11, 26), (6, 27)], GOLD_LIGHT)
    g(img, lay, 1)
    # 笔身细节
    pixel_line(img, 11, 23, 22, 11, SKY_MID, thick=1)
    pixel_line(img, 9, 25, 21, 12, BLUE_DARK)
    rect(img, 14, 18, 3, 2, CREAM)         # 笔握/标签
    pixel_line(img, 12, 21, 18, 15, BLUE_DARK)
    # 笔帽夹
    pixel_line(img, 25, 7, 26, 13, GOLD, thick=2)
    px(img, 24, 6, INDIGO_LIGHT)
    px(img, 24, 7, INDIGO_LIGHT)
    # 笔尖
    px(img, 7, 26, GOLD_HI)
    px(img, 9, 24, GOLD)
    # 小墨水星
    px(img, 6, 22, SKY)
    px(img, 5, 24, SKY_LIGHT)
    # 底下小横线（书写痕迹）
    hline(img, 8, 14, 28, SKY_MID)
    px(img, 9, 27, SKY_LIGHT)
    return img


def _prod_exercise_book():
    img = new(32, 32)
    lay = new(32, 32)
    # 作业本：青绿封面 + 装订线 + 铅笔
    rrect(lay, 7, 5, 17, 22, 2, LEAF_MID)
    rect(lay, 7, 25, 17, 2, LEAF_DARK)
    g(img, lay, 1)
    # 书脊
    rect(img, 8, 6, 4, 20, LEAF)
    rect(img, 8, 6, 1, 20, LEAF_HI)
    rect(img, 11, 7, 1, 18, LEAF_DARK)
    # 封面标签
    rrect(img, 13, 8, 9, 9, 2, CREAM)
    rect(img, 14, 9, 6, 1, WHITE)
    hline(img, 14, 19, 11, CREAM_SHADOW)
    hline(img, 14, 18, 13, CREAM_SHADOW)
    # 标签上的小铅笔图形
    pixel_line(img, 15, 15, 19, 12, BRICK, thick=1)
    px(img, 20, 11, GOLD_LIGHT)
    # 封面下方横线
    hline(img, 14, 21, 20, LEAF_HI)
    hline(img, 14, 19, 22, LEAF_LIGHT)
    # 铅笔（叠在封面右下，斜放）
    lay = new(32, 32)
    pixel_line(lay, 20, 25, 28, 15, GOLD, thick=3)
    poly(lay, [(28, 13), (30, 12), (29, 16)], CREAM)
    px(lay, 30, 11, INK)
    g(img, lay, 1)
    pixel_line(img, 21, 24, 27, 17, GOLD_LIGHT)
    pixel_line(img, 22, 25, 28, 18, GOLD_MID)
    px(img, 20, 25, PINK)
    px(img, 19, 26, PINK_HI)
    px(img, 30, 13, CREAM)
    px(img, 31, 12, INK)
    px(img, 28, 14, BRICK_LIGHT)
    return img


def _prod_boxed_milk():
    img = new(32, 32)
    lay = new(32, 32)
    # 屋顶形牛奶盒
    rrect(lay, 9, 9, 14, 18, 2, CREAM)
    poly(lay, [(9, 9), (16, 4), (23, 9)], CREAM)
    rect(lay, 15, 3, 3, 5, _mixc(BLUE, SKY, 0.4))
    g(img, lay, 1)
    # 盒身明暗
    rect(img, 10, 10, 2, 15, WHITE)
    rect(img, 20, 11, 2, 15, CREAM_DARK)
    # 屋顶蓝条
    poly(img, [(12, 8), (16, 5), (20, 8)], BLUE)
    px(img, 13, 8, SKY_MID)
    px(img, 16, 6, SKY_LIGHT)
    # 中部蓝色标签
    rrect(img, 10, 13, 11, 10, 2, BLUE)
    rect(img, 11, 14, 9, 1, SKY_MID)
    # 奶牛斑点图形（白色小牛头/斑点）
    rrect(img, 12, 16, 6, 5, 2, CREAM)
    px(img, 13, 16, WHITE)
    px(img, 15, 18, BLUE_DARK)
    px(img, 16, 18, BLUE_DARK)
    px(img, 13, 19, PINK)
    px(img, 17, 19, PINK)
    px(img, 12, 20, CREAM_DARK)
    px(img, 18, 20, CREAM_DARK)
    # 底部小字条
    rect(img, 11, 24, 9, 2, CREAM_MID)
    px(img, 11, 24, WHITE)

    return img


PRODUCT_BUILDERS = [
    _prod_bottle_water, _prod_spicy_snack, _prod_instant_noodle, _prod_potato_chips,
    _prod_biscuit, _prod_gel_pen, _prod_exercise_book, _prod_boxed_milk,
]


def build_products_atlas():
    """4×2 商品图集：128×64；每格 32×32，顺序见 PRODUCT_IDS。"""
    atlas = new(PRODUCT_ATLAS_COLS * PRODUCT_CELL, PRODUCT_ATLAS_ROWS * PRODUCT_CELL)
    for i, fn in enumerate(PRODUCT_BUILDERS):
        cell = fn()
        col, row = i % PRODUCT_ATLAS_COLS, i // PRODUCT_ATLAS_COLS
        atlas.alpha_composite(cell, dest=(col * PRODUCT_CELL, row * PRODUCT_CELL))
    return atlas
