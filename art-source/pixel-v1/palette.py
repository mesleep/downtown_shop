"""《小城有间店》原创像素美术 —— 统一调色板 (pixel-v1).

所有颜色为不透明 RGBA 基础色；透明度只用于光影/地面的局部叠加层（由 pixelkit 生成）。
风格：暖色县城日常 —— 奶油米黄墙面、蜂蜜色木材、深青灰轮廓、柔和草木绿、
砖红与灯笼橙做强调，淡蓝用于玻璃/水/雨。整体中低饱和，不使用霓虹色。
"""


def _c(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def _h(c):
    return "#%02X%02X%02X" % (c[0], c[1], c[2])


# --- 轮廓 / 中性 ---------------------------------------------------------
INK = _c("#263638")
INK_SOFT = _c("#34494A")
INK_LIGHT = _c("#4C6461")
INK_GHOST = _c("#6B807A")
WHITE = _c("#FFF9EC")
CREAM = _c("#FFF1D6")
CREAM_MID = _c("#F6E3BE")
CREAM_DARK = _c("#E8CFA3")
CREAM_SHADOW = _c("#D3B482")
PARCHMENT = _c("#F9EBCF")

# --- 奶油墙面 ------------------------------------------------------------
WALL_LIGHT = _c("#FBEAC6")
WALL = _c("#F5DEB5")
WALL_MID = _c("#E8C99A")
WALL_SHADE = _c("#D2AE7E")
WALL_DEEP = _c("#B58D64")

# --- 暖木 ----------------------------------------------------------------
WOOD_HI = _c("#E4B57E")
WOOD_LIGHT = _c("#CF9A64")
WOOD = _c("#B57F4F")
WOOD_MID = _c("#96653E")
WOOD_DARK = _c("#754D31")
WOOD_DEEP = _c("#533727")
WOOD_SHADOW = _c("#3E2B22")

# --- 砖红 / 灯笼 ---------------------------------------------------------
BRICK_HI = _c("#E79676")
BRICK_LIGHT = _c("#D67D61")
BRICK = _c("#BE634C")
BRICK_MID = _c("#A24E3D")
BRICK_DARK = _c("#833D33")
BRICK_DEEP = _c("#622E2A")
LANTERN = _c("#E96D40")
LANTERN_HI = _c("#FFAE63")
LANTERN_DARK = _c("#B7472E")

# --- 暖金 / 麦色 ---------------------------------------------------------
GOLD_HI = _c("#FFEFB5")
GOLD_LIGHT = _c("#FAD986")
GOLD = _c("#EFBF60")
GOLD_MID = _c("#D49E44")
GOLD_DARK = _c("#A97A36")
AMBER = _c("#E3913E")
AMBER_DARK = _c("#B86D2D")

# --- 草木绿 --------------------------------------------------------------
LEAF_HI = _c("#D5E6A8")
LEAF_LIGHT = _c("#B2CF8C")
LEAF = _c("#8DB070")
LEAF_MID = _c("#6D925D")
LEAF_DARK = _c("#50744E")
LEAF_DEEP = _c("#375541")
SAGE_HI = _c("#D3DDC1")
SAGE = _c("#A8BBA0")
SAGE_MID = _c("#839C82")
SAGE_DARK = _c("#617C68")

# --- 青绿（品牌/帆布/店员） ----------------------------------------------
TEAL_HI = _c("#9FD9CE")
TEAL_LIGHT = _c("#72C4B8")
TEAL = _c("#4FA79C")
TEAL_MID = _c("#3A8782")
TEAL_DARK = _c("#2D6B6C")
TEAL_DEEP = _c("#225157")
TEAL_INK = _c("#1B4049")

# --- 蓝 / 玻璃 / 水 / 雨 -------------------------------------------------
SKY_HI = _c("#E6F3F3")
SKY_LIGHT = _c("#C9E7E9")
SKY = _c("#A8D7DC")
SKY_MID = _c("#80BEC9")
SKY_DARK = _c("#5E9DAC")
BLUE = _c("#45869E")
BLUE_DARK = _c("#32667F")
INDIGO = _c("#4E5683")
INDIGO_LIGHT = _c("#737BA8")
INDIGO_DARK = _c("#383F63")
WATER = _c("#74BBD1")
WATER_HI = _c("#B6E5EC")
WATER_DARK = _c("#4D8FA8")

# --- 石 / 土 / 砖铺地 ----------------------------------------------------
STONE_HI = _c("#E5DBC7")
STONE_LIGHT = _c("#D0C5AE")
STONE = _c("#B8AD97")
STONE_MID = _c("#9C9280")
STONE_DARK = _c("#7E786D")
STONE_DEEP = _c("#5F615B")
PAVER_HI = _c("#DAC8AD")
PAVER = _c("#C1AC8B")
PAVER_MID = _c("#A69276")
PAVER_DARK = _c("#887660")
BRICKSTONE_HI = _c("#E0BC9E")
BRICKSTONE = _c("#C59B7C")
BRICKSTONE_MID = _c("#A47C60")
BRICKSTONE_DARK = _c("#83634F")
MUD_HI = _c("#DBC196")
MUD = _c("#C2A67B")
MUD_MID = _c("#A68A64")
MUD_DARK = _c("#866D51")
MOSS = _c("#7F9865")

# --- 青灰 / 金属 / 瓦 ----------------------------------------------------
SLATE_HI = _c("#E0E4D6")
SLATE_LIGHT = _c("#C4CDC1")
SLATE = _c("#A6B2A9")
SLATE_MID = _c("#879791")
SLATE_DARK = _c("#687A76")
SLATE_DEEP = _c("#4B5E5C")
STEEL = _c("#9EADAC")
STEEL_DARK = _c("#728585")

# --- 肤色 / 腮红 ---------------------------------------------------------
SKIN_HI = _c("#FFE9C6")
SKIN_LIGHT = _c("#FCD9B0")
SKIN = _c("#F2C69A")
SKIN_MID = _c("#DFA97C")
SKIN_SHADE = _c("#C58C66")
SKIN_DEEP = _c("#9E6B51")
BLUSH = _c("#EE9A80")
BLUSH_DARK = _c("#D47D6C")
LIP = _c("#B86256")

# --- 头发 ---------------------------------------------------------------
HAIR_DARK = _c("#332C30")
HAIR_BROWN = _c("#483430")
HAIR_MID = _c("#664838")
HAIR_LIGHT = _c("#896246")
HAIR_HI = _c("#AD7F58")
HAIR_GREY = _c("#8B8C85")
HAIR_GREY_HI = _c("#BAB8AC")

# --- 点缀色（服饰/商品/布艺） --------------------------------------------
PLUM = _c("#7E5A74")
MAUVE = _c("#BA828B")
PINK = _c("#E8ACA3")
PINK_HI = _c("#F8D3C8")
ROSE = _c("#D98285")
LILAC = _c("#B8A8CB")
LILAC_DARK = _c("#897BA3")
ORANGE = _c("#EB9350")
ORANGE_HI = _c("#FABB7A")
ORANGE_DARK = _c("#C8703A")
TOWEL_BLUE = _c("#82B9CC")
DENIM = _c("#5D7F9E")
DENIM_DARK = _c("#43617C")

# 文档/清单用分组（不参与绘制逻辑时也可直接读取 hex）
GROUPS = {
    "轮廓与中性": {
        "ink": INK, "ink_soft": INK_SOFT, "ink_light": INK_LIGHT, "ink_ghost": INK_GHOST,
        "white": WHITE, "cream": CREAM, "cream_mid": CREAM_MID, "cream_dark": CREAM_DARK,
        "cream_shadow": CREAM_SHADOW, "parchment": PARCHMENT,
    },
    "暖木": {
        "wood_hi": WOOD_HI, "wood_light": WOOD_LIGHT, "wood": WOOD, "wood_mid": WOOD_MID,
        "wood_dark": WOOD_DARK, "wood_deep": WOOD_DEEP, "wood_shadow": WOOD_SHADOW,
    },
    "砖红与灯笼": {
        "brick_hi": BRICK_HI, "brick_light": BRICK_LIGHT, "brick": BRICK, "brick_mid": BRICK_MID,
        "brick_dark": BRICK_DARK, "brick_deep": BRICK_DEEP, "lantern": LANTERN,
        "lantern_hi": LANTERN_HI, "lantern_dark": LANTERN_DARK,
    },
    "暖金与麦色": {
        "gold_hi": GOLD_HI, "gold_light": GOLD_LIGHT, "gold": GOLD, "gold_mid": GOLD_MID,
        "gold_dark": GOLD_DARK, "amber": AMBER, "amber_dark": AMBER_DARK,
    },
    "草木绿": {
        "leaf_hi": LEAF_HI, "leaf_light": LEAF_LIGHT, "leaf": LEAF, "leaf_mid": LEAF_MID,
        "leaf_dark": LEAF_DARK, "leaf_deep": LEAF_DEEP, "sage_hi": SAGE_HI, "sage": SAGE,
        "sage_mid": SAGE_MID, "sage_dark": SAGE_DARK,
    },
    "青绿": {
        "teal_hi": TEAL_HI, "teal_light": TEAL_LIGHT, "teal": TEAL, "teal_mid": TEAL_MID,
        "teal_dark": TEAL_DARK, "teal_deep": TEAL_DEEP, "teal_ink": TEAL_INK,
    },
    "蓝与玻璃水色": {
        "sky_hi": SKY_HI, "sky_light": SKY_LIGHT, "sky": SKY, "sky_mid": SKY_MID,
        "sky_dark": SKY_DARK, "blue": BLUE, "blue_dark": BLUE_DARK, "indigo": INDIGO,
        "indigo_light": INDIGO_LIGHT, "indigo_dark": INDIGO_DARK, "water": WATER,
        "water_hi": WATER_HI, "water_dark": WATER_DARK,
    },
    "石土与铺地": {
        "stone_hi": STONE_HI, "stone_light": STONE_LIGHT, "stone": STONE, "stone_mid": STONE_MID,
        "stone_dark": STONE_DARK, "stone_deep": STONE_DEEP, "paver_hi": PAVER_HI, "paver": PAVER,
        "paver_mid": PAVER_MID, "paver_dark": PAVER_DARK, "brickstone_hi": BRICKSTONE_HI,
        "brickstone": BRICKSTONE, "brickstone_mid": BRICKSTONE_MID,
        "brickstone_dark": BRICKSTONE_DARK, "mud_hi": MUD_HI, "mud": MUD, "mud_mid": MUD_MID,
        "mud_dark": MUD_DARK, "moss": MOSS,
    },
    "青灰瓦与金属": {
        "slate_hi": SLATE_HI, "slate_light": SLATE_LIGHT, "slate": SLATE, "slate_mid": SLATE_MID,
        "slate_dark": SLATE_DARK, "slate_deep": SLATE_DEEP, "steel": STEEL,
        "steel_dark": STEEL_DARK,
    },
    "肤色": {
        "skin_hi": SKIN_HI, "skin_light": SKIN_LIGHT, "skin": SKIN, "skin_mid": SKIN_MID,
        "skin_shade": SKIN_SHADE, "skin_deep": SKIN_DEEP, "blush": BLUSH,
        "blush_dark": BLUSH_DARK, "lip": LIP,
    },
    "头发": {
        "hair_dark": HAIR_DARK, "hair_brown": HAIR_BROWN, "hair_mid": HAIR_MID,
        "hair_light": HAIR_LIGHT, "hair_hi": HAIR_HI, "hair_grey": HAIR_GREY,
        "hair_grey_hi": HAIR_GREY_HI,
    },
    "服饰与商品点缀": {
        "plum": PLUM, "mauve": MAUVE, "pink": PINK, "pink_hi": PINK_HI, "rose": ROSE,
        "lilac": LILAC, "lilac_dark": LILAC_DARK, "orange": ORANGE, "orange_hi": ORANGE_HI,
        "orange_dark": ORANGE_DARK, "towel_blue": TOWEL_BLUE, "denim": DENIM,
        "denim_dark": DENIM_DARK,
    },
}


def palette_hex_groups():
    """返回 {组名: {色名: '#RRGGBB'}}，供 manifest 与风格指南引用。"""
    return {group: {name: _h(color) for name, color in items.items()} for group, items in GROUPS.items()}


def mix(c1, c2, t):
    """两色线性混合（仅用于静态调色板派生色，不用于缩放/抗锯齿）。"""
    return tuple(int(round(c1[i] + (c2[i] - c1[i]) * t)) for i in range(3)) + (255,)


def alpha(c, a):
    return (c[0], c[1], c[2], a)
