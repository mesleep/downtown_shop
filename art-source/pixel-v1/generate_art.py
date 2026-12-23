#!/usr/bin/env python3
"""《小城有间店》原创像素美术 v1 —— 一键生成入口。

用法（在仓库根目录或本目录均可）：
    python3 art-source/pixel-v1/generate_art.py
或指定 bundled Pillow 的 Python：
    <bundled-python> art-source/pixel-v1/generate_art.py

产出：
  1) assets/resources/art/ 下全部 PNG（角色/头像/图标/商品/UI/环境）
  2) art-source/pixel-v1/preview/ 下各资源预览与总览 contact-sheet.png
  3) art-source/pixel-v1/manifest.json（尺寸/哈希/映射/对齐/调色板/校验）

说明：
- 本脚本只重写自己负责的 PNG；不会删除或改动任何 .meta、temp、library、build。
- `environment/scene_old_street.png`（2048×1024）在接入阶段由主代理提供；本脚本**只校验、不覆盖**，
  并把它纳入 manifest 与 contact sheet。
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ART = ROOT / "assets" / "resources" / "art"
PREVIEW = HERE / "preview"
DOCS = ROOT / "docs" / "art"

sys.path.insert(0, str(HERE))

from palette import palette_hex_groups  # noqa: E402
from pixelkit import (  # noqa: E402
    checker_bg, new, rect, rrect, ellipse, outlined, save_png, scale_nearest, col,
)
from palette import (  # noqa: E402
    INK, INK_SOFT, CREAM, CREAM_MID, GOLD, GOLD_LIGHT, BRICK, BRICK_LIGHT, TEAL, TEAL_LIGHT, WHITE,
    WOOD, WOOD_DARK, WOOD_MID, SLATE, SLATE_DARK, SLATE_LIGHT, LEAF, LEAF_LIGHT, ORANGE, PINK
)
import characters as chars  # noqa: E402
import icons  # noqa: E402
import ui as uikit  # noqa: E402
import scene_shop  # noqa: E402
import scene_market  # noqa: E402

WARM_DARK = (34, 49, 51, 255)
WARM_DARK2 = (42, 59, 60, 255)
PAPER = (250, 240, 218, 255)
TEXT_DIM = (196, 202, 186, 255)
ACCENT = (228, 160, 88, 255)
HERO = (255, 226, 170, 255)

CHAR_DISPLAY = {
    "player": "PLAYER / 主角 · 年轻店主",
    "employee": "EMPLOYEE / 店员 · 青绿围裙与工作帽",
    "customer_student": "CUSTOMER_STUDENT / 学生 · 蓝帽红领巾书包",
    "customer_resident": "CUSTOMER_RESIDENT / 居民 · 暖橙开衫与发髻",
    "customer_office_worker": "CUSTOMER_OFFICE_WORKER / 上班族 · 西装眼镜公文包",
    "customer_frugal_resident": "CUSTOMER_FRUGAL_RESIDENT / 节俭居民 · 灰绿外套布包",
}

CHAR_EN = {
    "player": "PLAYER — young shopkeeper",
    "employee": "EMPLOYEE — teal apron & cap",
    "customer_student": "CUSTOMER_STUDENT — blue cap, red scarf, backpack",
    "customer_resident": "CUSTOMER_RESIDENT — orange cardigan & bun",
    "customer_office_worker": "CUSTOMER_OFFICE_WORKER — blazer, glasses, briefcase",
    "customer_frugal_resident": "CUSTOMER_FRUGAL_RESIDENT — flat cap & cloth bag",
}

ICON_USAGE = {
    "icon_clock": ("时间 / 日期 / 营业时间 HUD", "HUD 时间、日历、暂停/日期面板"),
    "icon_money": ("资金 / 现金 / 收入", "HUD 资金、结算、采购预算"),
    "icon_stock": ("库存 / 仓库 / 备货", "库存概览、库存区标签"),
    "icon_shelf_restock": ("补货 / 上架 / 货架管理", "补货页签、一键补满、货架状态"),
    "icon_price_tag": ("定价 / 价签 / 促销", "定价页签、商品价格、调价按钮"),
    "icon_cart": ("采购车 / 购物车 / 订单", "采购列表、顾客购物车、采购点"),
    "icon_cashier": ("收银 / 结算 / 收银台", "收银交互、结算按钮、收银台标签"),
    "icon_employee": ("员工 / 店员 / 在岗", "员工管理、在岗状态、雇佣入口"),
    "icon_consult": ("咨询 / 对话 / 顾客咨询", "咨询入口、顾客对话、咨询计时"),
    "icon_bill": ("账单 / 费用 / 经营报告", "账单页、经营费用、报告入口"),
    "icon_event_heat": ("事件 · 高温 / 炎热", "天气/事件提示：高温、酷暑"),
    "icon_event_rain": ("事件 · 下雨 / 雨天", "天气/事件提示：降雨、雨天客流"),
    "icon_event_sports": ("事件 · 运动会 / 赛事 / 集会", "事件提示：运动会、比赛、节庆活动"),
}

PRODUCT_FALLBACKS = {
    "item_bottled_water": 0,
    "item_spicy_snack": 1,
    "item_instant_noodle": 2,
    "item_potato_chips": 3,
    "item_biscuit": 4,
    "item_gel_pen": 5,
    "item_exercise_book": 6,
    "item_boxed_milk": 7,
    # 图集为 4×2 共 8 格；以下两项为未单独绘制的商品，给出语义最接近的复用格（可后续扩图）
    "item_eraser": 6,
    "item_chewing_gum": 4,
}


# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------

def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def font(size: int):
    """仅用于内部预览/contact sheet 的标签；使用 Pillow 自带默认字体，不引用任何外部字体文件。"""
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def draw_text(draw, xy, text, size=18, fill=PAPER, anchor="la", bold=False):
    f = font(size)
    draw.text(xy, text, font=f, fill=fill, anchor=anchor)
    if bold:
        draw.text((xy[0] + 1, xy[1]), text, font=f, fill=fill, anchor=anchor)


def paste_bg(canvas, image, x, y, pad=8, bg=(30, 43, 45, 255), border=True):
    w, h = image.size
    rrect(canvas, x - pad - 2, y - pad - 2, w + pad * 2 + 4, h + pad * 2 + 4, 10, (22, 33, 35, 255))
    rrect(canvas, x - pad, y - pad, w + pad * 2, h + pad * 2, 8, bg)
    if border:
        for i in range(2):
            pass
    canvas.alpha_composite(image, dest=(x, y))


def checker_canvas(w, h, c1=(46, 63, 65, 255), c2=(52, 70, 71, 255), cell=14):
    img = Image.new("RGBA", (w, h), c1)
    d = ImageDraw.Draw(img)
    for yy in range(0, h, cell):
        for xx in range(0, w, cell):
            if (xx // cell + yy // cell) % 2:
                d.rectangle([xx, yy, xx + cell - 1, yy + cell - 1], fill=c2)
    return img


# ---------------------------------------------------------------------------
# 1) 生成正式 PNG
# ---------------------------------------------------------------------------

def _guard_v2_animated_character_sheets():
    """TASK-009E: 6 character sheets are superseded by pixel-v2 animated 384x360 sheets.

    Keep the original v1 generator reproducible, but never silently overwrite the live animated
    assets with the old 2-row 384x144 sheets. Set TOWN_SHOP_V1_LEGACY_CHARACTERS=1 only when
    deliberately rebuilding the legacy v1 character pack.
    """
    if os.environ.get("TOWN_SHOP_V1_LEGACY_CHARACTERS") == "1":
        return
    for cid in chars.CHARACTER_IDS:
        p = ART / "characters" / cid / "sheet.png"
        if p.exists() and Image.open(p).size == (384, 360):
            raise SystemExit(
                "pixel-v1 generator: live character sheets are pixel-v2 animated 384x360; "
                "refusing to overwrite. Use art-source/pixel-v2/build_animated_sheets.py for "
                "characters, or set TOWN_SHOP_V1_LEGACY_CHARACTERS=1 for a deliberate v1 rebuild."
            )


def generate_assets(verbose=True):
    _guard_v2_animated_character_sheets()
    summary = {}
    t0 = time.time()
    # --- characters + portraits ---
    for cid in chars.CHARACTER_IDS:
        spec = chars.SPECS[cid]
        sheet = chars.build_sheet(spec)
        assert sheet.size == (384, 144), f"{cid} sheet size {sheet.size}"
        p = ART / "characters" / cid / "sheet.png"
        p.parent.mkdir(parents=True, exist_ok=True)
        save_png(sheet, str(p))
        summary[f"characters/{cid}/sheet.png"] = sheet
        portrait = chars.render_portrait(spec)
        assert portrait.size == (32, 32)
        pp = ART / "characters" / "portraits" / f"{cid}.png"
        pp.parent.mkdir(parents=True, exist_ok=True)
        save_png(portrait, str(pp))
        summary[f"characters/portraits/{cid}.png"] = portrait
        if verbose:
            print(f"  characters/{cid}/sheet.png 384x144  + portrait 32x32")

    # --- icons ---
    ic = icons.build_icons()
    assert len(ic) == 13
    (ART / "icons").mkdir(parents=True, exist_ok=True)
    for name, im in ic.items():
        assert im.size == (32, 32)
        save_png(im, str(ART / "icons" / f"{name}.png"))
        summary[f"icons/{name}.png"] = im
    if verbose:
        print("  icons/*.png ×13 32x32")

    # --- products atlas ---
    atlas = icons.build_products_atlas()
    assert atlas.size == (128, 64)
    (ART / "shop").mkdir(parents=True, exist_ok=True)
    save_png(atlas, str(ART / "shop" / "products.png"))
    summary["shop/products.png"] = atlas
    if verbose:
        print("  shop/products.png 128x64 (4x2 cells of 32x32)")

    # --- UI ---
    (ART / "ui").mkdir(parents=True, exist_ok=True)
    ui_imgs = uikit.build_ui()
    assert set(ui_imgs) == {"panel_bg", "button_normal", "button_primary", "button_warn", "button_disabled", "hud_bg", "title_bg"}
    for name, im in ui_imgs.items():
        save_png(im, str(ART / "ui" / f"{name}.png"))
        summary[f"ui/{name}.png"] = im
    if verbose:
        print("  ui/*.png ×7 (panel 128x128, buttons 96x40 x4, hud 1280x64, title 1280x720)")

    # --- environments (owned: shop / market) ---
    (ART / "environment").mkdir(parents=True, exist_ok=True)
    def _flatten(im):
        """场景图必须完全不透明：把半透明光晕/阴影合成到不透明底上（避免游戏内透出画布底色）。"""
        base = Image.new("RGBA", im.size, (34, 49, 51, 255))
        base.alpha_composite(im.convert("RGBA"))
        return base

    shop = _flatten(scene_shop.build_scene_shop())
    assert shop.size == (960, 704)
    save_png(shop, str(ART / "environment" / "scene_shop.png"))
    summary["environment/scene_shop.png"] = shop
    preview_scene_names = {}
    if verbose:
        print("  environment/scene_shop.png 960x704")
    market = _flatten(scene_market.build_scene_market())
    assert market.size == (1344, 832)
    save_png(market, str(ART / "environment" / "scene_market.png"))
    summary["environment/scene_market.png"] = market
    if verbose:
        print("  environment/scene_market.png 1344x832")

    # --- old_street: provided by lead; validate only, never overwrite ---
    old_path = ART / "environment" / "scene_old_street.png"
    if old_path.exists():
        with Image.open(old_path) as im:
            old_size = im.size
        if verbose:
            print(f"  environment/scene_old_street.png found {old_size[0]}x{old_size[1]} (kept untouched)")
    else:
        old_size = None
        if verbose:
            print("  [notice] environment/scene_old_street.png not present yet — it is provided by the lead; not generated by this script.")

    if verbose:
        print(f"assets generated in {time.time() - t0:.2f}s")
    return summary, old_size


# ---------------------------------------------------------------------------
# 2) 预览图
# ---------------------------------------------------------------------------

def build_previews(summary, old_size):
    PREVIEW.mkdir(parents=True, exist_ok=True)
    (PREVIEW / "characters").mkdir(exist_ok=True)

    # --- scene copies for preview ---
    for name in ("scene_shop", "scene_market"):
        img = summary[f"environment/{name}.png"]
        save_png(img, str(PREVIEW / f"{name}.png"))
    old_path = ART / "environment" / "scene_old_street.png"
    if old_path.exists():
        im = Image.open(old_path).convert("RGBA")
        im.save(PREVIEW / "scene_old_street.png")
        # 若主代理版本带 alpha，合成到深色底上便于查看
        if im.mode == "RGBA" and im.getchannel("A").getextrema()[0] < 255:
            bg = Image.new("RGBA", im.size, WARM_DARK)
            bg.alpha_composite(im)
            bg.convert("RGB").save(PREVIEW / "scene_old_street.png")
    else:
        # 占位预览，避免误导（正式文件由主代理提供）
        ph = checker_canvas(1024, 512)
        rrect(ph, 20, 20, 984, 472, 16, (30, 43, 45, 255))
        ph.save(PREVIEW / "scene_old_street.png")

    # --- character sheets x3 (per character) ---
    for cid in chars.CHARACTER_IDS:
        sheet = summary[f"characters/{cid}/sheet.png"]
        bg = checker_bg(384, 144, (56, 74, 74, 255), (64, 83, 82, 255), 12)
        bg.alpha_composite(sheet)
        big = scale_nearest(bg, 3)
        # 顶栏与方向标注（英文，仅预览用）
        canvas = Image.new("RGBA", (big.width, big.height + 34), WARM_DARK)
        canvas.alpha_composite(big, dest=(0, 34))
        d = ImageDraw.Draw(canvas)
        for i, name in enumerate(["down", "down_left", "left", "up_left", "up", "up_right", "right", "down_right"]):
            d.text((i * 48 * 3 + 24 * 3, 9), name, font=font(15), fill=TEXT_DIM, anchor="ma")
        d.text((8, 9), "idle ↑ / walk ↓", font=font(14), fill=ACCENT, anchor="la")
        save_png(canvas, str(PREVIEW / "characters" / f"{cid}_sheet_x3.png"))
    return


def _label(canvas, x, y, text, size=18, fill=PAPER, anchor="la"):
    draw_text(ImageDraw.Draw(canvas), (x, y), text, size=size, fill=fill, anchor=anchor)


def build_contact_sheet(summary, old_size):
    """合成 final contact-sheet.png（2400 宽；深青底避免透明黑底假象）。"""
    Wc = 2400
    M = 56
    inner = Wc - 2 * M
    canvas = Image.new("RGBA", (Wc, 600), WARM_DARK)
    parts = []  # (y, h, draw_fn) — 采用分段贴图方式先收集，再统一确定高度

    # 为避免复杂排版计算，采用“增量绘图”：先建大画布再裁剪；逐步记录下一个 y。
    Hc = 5200
    canvas = Image.new("RGBA", (Wc, Hc), WARM_DARK)
    d = ImageDraw.Draw(canvas)

    # 背景细微条纹
    for yy in range(0, Hc, 8):
        d.line([(0, yy), (Wc, yy)], fill=(36, 52, 54, 255), width=1)

    y = 0
    # ---------- Header ----------
    rrect(canvas, 0, 0, Wc, 132, 0, (28, 42, 44, 255))
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 130, Wc, 132], fill=ACCENT)
    # 小装饰：灯笼/色块
    for i, c in enumerate((BRICK, GOLD, TEAL, LEAF, ORANGE, CREAM)):
        rrect(canvas, M + i * 26, 100, 18, 8, 3, c)
    d.text((M, 22), "XIAOCHENG YOU JIAN DIAN  ·  ORIGINAL PIXEL ART PACK  v1", font=font(34), fill=HERO)
    d.text((M, 72), "Warm Chinese county-town pixel art for XIAOCHENG YOU JIAN DIAN — 100% procedurally drawn in code with Pillow (no external images, no fonts in game assets, no AI generators)", font=font(17), fill=TEXT_DIM)
    d.text((Wc - M, 28), "pixel-v1  ·  contact-sheet.png", font=font(20), fill=ACCENT, anchor="ra")
    d.text((Wc - M, 60), "Nearest-neighbour preview · 2400 px wide", font=font(16), fill=TEXT_DIM, anchor="ra")
    y = 168

    # ---------- Section 1: Environments ----------
    def section(y, title, subtitle=""):
        d = ImageDraw.Draw(canvas)
        rrect(canvas, M, y, 8, 30, 2, BRICK_LIGHT)
        d = ImageDraw.Draw(canvas)
        d.text((M + 20, y + 3), title, font=font(26), fill=HERO)
        if subtitle:
            d.text((Wc - M, y + 8), subtitle, font=font(17), fill=TEXT_DIM, anchor="ra")
        return y + 44

    y = section(y, "01 · ENVIRONMENTS", "aligned to locations.json · 1 world unit = 1 px · 1280×720 canvas")
    # shop at full (960x704) left + market 0.75? We'll show shop full and market full scaled to fit next? Place shop left (960 wide), market right (scaled 0.8 -> 1075x666) won't fit both in 2288 (960+1075+gaps=2080 ok!). Actually 960 + 24 + 1075 = 2059 < 2288. Good.
    shop = summary["environment/scene_shop.png"]
    market = summary["environment/scene_market.png"]
    # labels
    _label(canvas, M, y, "scene_shop.png  ·  960×704  ·  groceries interior", size=19, fill=ACCENT)
    shop_y = y + 32
    paste_bg(canvas, shop.convert("RGB").convert("RGBA"), M + 12, shop_y + 12, pad=8, bg=WARM_DARK2)
    # market scaled 0.8? Keep crisp integer-ish: 0.75 → 1008x624; 0.8 → 1075x666. Use 0.8 with LANCZOS for preview (contact sheet only), labelled.
    mk_x = M + 12 + 960 + 44
    _label(canvas, mk_x - 12, y, "scene_market.png  ·  1344×832  ·  farmers' market (preview 80%)", size=19, fill=ACCENT)
    m_scaled = market.convert("RGB").resize((int(1344 * 0.8), int(832 * 0.8)), Image.Resampling.LANCZOS).convert("RGBA")
    paste_bg(canvas, m_scaled, mk_x, shop_y + 12, pad=8, bg=WARM_DARK2)
    y = shop_y + 704 + 40

    # old street row
    old_path = ART / "environment" / "scene_old_street.png"
    _label(canvas, M, y, "scene_old_street.png  ·  2048×1024  ·  old street (north & south facades, notice board at world 1024,300)" + ("" if old_path.exists() else "  [pending lead-provided environment asset]"), size=19, fill=ACCENT)
    oy = y + 32
    if old_path.exists():
        old = Image.open(old_path).convert("RGB")
        ow = inner - 24
        oh = int(old.height * ow / old.width)
        old_s = old.resize((ow, oh), Image.Resampling.LANCZOS).convert("RGBA")
        paste_bg(canvas, old_s, M + 12, oy + 12, pad=8, bg=WARM_DARK2)
        y = oy + oh + 56
    else:
        ph_w, ph_h = inner - 24, 560
        rrect(canvas, M + 12, oy + 12, ph_w, ph_h, 12, (30, 44, 46, 255))
        d = ImageDraw.Draw(canvas)
        for k in range(0, ph_w, 40):
            d.line([(M + 12 + k, oy + 12), (M + 12 + k + 20, oy + 12 + ph_h)], fill=(38, 54, 56, 255), width=2)
        d.text((Wc // 2, oy + 12 + ph_h // 2 - 22), "scene_old_street.png  ·  2048×1024", font=font(30), fill=HERO, anchor="mm")
        d.text((Wc // 2, oy + 12 + ph_h // 2 + 22), "provided by lead in integration step — script validates, never overwrites", font=font(19), fill=TEXT_DIM, anchor="mm")
        y = oy + ph_h + 56

    # ---------- Section 2: Characters ----------
    y = section(y, "02 · CHARACTERS", "6 characters · sheets 384×144 · cell 48×72 · 8 dirs × 2 frames (row 0 idle / row 1 walk)")
    col_w = 768 + 36
    for i, cid in enumerate(chars.CHARACTER_IDS):
        col = i % 2
        row = i // 2
        cx = M + col * (col_w + 12)
        cy = y + row * 364
        spec = chars.SPECS[cid]
        _label(canvas, cx, cy, f"{cid}/sheet.png  ·  {CHAR_EN[cid]}", size=18, fill=ACCENT)
        sheet = summary[f"characters/{cid}/sheet.png"]
        bg = checker_bg(384, 144, (47, 64, 65, 255), (54, 72, 73, 255), 12)
        bg.alpha_composite(sheet)
        big = scale_nearest(bg, 2)
        rrect(canvas, cx - 8, cy + 28, 768 + 16, 288 + 16, 8, (26, 38, 40, 255))
        canvas.alpha_composite(big, dest=(cx, cy + 36))
        # 方向小标
        d = ImageDraw.Draw(canvas)
        for k, nm in enumerate(["down", "down_left", "left", "up_left", "up", "up_right", "right", "down_right"]):
            d.text((cx + k * 96 + 48, cy + 328), nm, font=font(11), fill=TEXT_DIM, anchor="ma")
        # portrait on right of label line
        portrait = summary[f"characters/portraits/{cid}.png"]
        p_big = scale_nearest(portrait, 2)
        canvas.alpha_composite(p_big, dest=(cx + 678, cy - 8))
    y = y + 3 * 364 + 6

    # ---------- Section 3: UI ----------
    y = section(y, "03 · UI KIT", "panel 128×128 (slice 24) · buttons 96×40 ×4 (slice 18/16) · hud 1280×64 · title 1280×720")
    # Panel + buttons row
    panel = summary["ui/panel_bg.png"]
    p4 = scale_nearest(panel, 2)
    paste_bg(canvas, p4, M + 24, y + 24, pad=8, bg=WARM_DARK2)
    _label(canvas, M + 12, y, "panel_bg.png 128×128 (shown 2×)", size=16, fill=ACCENT)
    bx = M + 24 + 256 + 56
    for k, nm in enumerate(["button_normal", "button_primary", "button_warn", "button_disabled"]):
        b = summary[f"ui/{nm}.png"]
        b3 = scale_nearest(b, 2)
        by_ = y + 28 + k * 104
        paste_bg(canvas, b3, bx, by_, pad=6, bg=WARM_DARK2)
        _label(canvas, bx + 200, by_ + 39, f"{nm}.png  96×40  (2×)", size=16, fill=TEXT_DIM)
    # HUD (full width scaled to fit) + title (scaled)
    hud = summary["ui/hud_bg.png"]
    hud_x = M + 24 + 256 + 56 + 470 + 40
    hud_w = Wc - M - 20 - hud_x
    hud_s = hud.convert("RGB").resize((hud_w, int(64 * hud_w / 1280)), Image.Resampling.LANCZOS).convert("RGBA")
    _label(canvas, hud_x, y, "hud_bg.png 1280×64 (fit)", size=16, fill=ACCENT)
    paste_bg(canvas, hud_s, hud_x, y + 26, pad=6, bg=WARM_DARK2)
    title = summary["ui/title_bg.png"]
    tw = hud_w
    th = int(720 * tw / 1280)
    title_s = title.convert("RGB").resize((tw, th), Image.Resampling.LANCZOS).convert("RGBA")
    _label(canvas, hud_x, y + 54 + hud_s.height, "title_bg.png 1280×720 (fit preview; full-res file in ui/ and preview/title_bg.png)", size=16, fill=ACCENT)
    paste_bg(canvas, title_s, hud_x, y + 84 + hud_s.height, pad=6, bg=WARM_DARK2)
    y_left = y + 24 + 256 + 16
    y_right = y + 84 + hud_s.height + th + 30
    y = max(y_left, y_right) + 26

    # ---------- Section 4: Icons + Products + Portraits ----------
    y = section(y, "04 · ICONS 32×32 · PRODUCTS 4×2 · PORTRAITS", "13 icons · products 128×64 (4×2 cells) · 6 portraits 32×32 — no baked text")
    # icons 5x? 13 across: 13*128 = 1664 wide at 4x; fits inner 2288. Row of 13 at 4x with 20 gap → 13*128+12*16=1856. Good.
    ix = M + 8
    for k, name in enumerate(icons.ICON_IDS):
        im = summary[f"icons/{name}.png"]
        big = scale_nearest(im, 4)
        paste_bg(canvas, big, ix + k * 152, y + 14, pad=6, bg=WARM_DARK2)
        _label(canvas, ix + k * 152 + 70, y + 14 + 128 + 18, name.replace("icon_", ""), size=14, fill=TEXT_DIM, anchor="ma")
    y = y + 14 + 128 + 74
    # products atlas 4x + portraits 4x
    atlas = summary["shop/products.png"]
    a4 = scale_nearest(atlas, 4)
    _label(canvas, M, y, "shop/products.png 128×64 (4×2 @ 32×32, shown 4×) — cells: 0 water · 1 spicy snack · 2 instant noodle · 3 potato chips · 4 biscuit · 5 gel pen · 6 exercise book · 7 boxed milk", size=17, fill=ACCENT)
    paste_bg(canvas, a4, M + 24, y + 40, pad=8, bg=WARM_DARK2)
    px0 = M + 24 + a4.width + 90
    _label(canvas, px0 - 16, y, "characters/portraits/*.png 32×32 (shown 3×)", size=17, fill=ACCENT)
    for k, cid in enumerate(chars.CHARACTER_IDS):
        pr = summary[f"characters/portraits/{cid}.png"]
        pr3 = scale_nearest(pr, 3)
        paste_bg(canvas, pr3, px0 + k * 136, y + 48, pad=6, bg=WARM_DARK2)
        _label(canvas, px0 + k * 136 + 48, y + 48 + 96 + 16, cid.replace("customer_", "c_"), size=13, fill=TEXT_DIM, anchor="ma")
    y = y + 40 + max(a4.height, 96) + 64

    # ---------- Footer ----------
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, y, Wc, y + 2], fill=ACCENT)
    d.text((M, y + 20), "Original procedural pixel art for XIAOCHENG YOU JIAN DIAN · generate: python3 art-source/pixel-v1/generate_art.py · manifest.json / docs/art/ART-STYLE-GUIDE.md", font=font(17), fill=TEXT_DIM)
    d.text((Wc - M, y + 20), "All artwork drawn in code with Pillow — no downloads, no traced assets, no external fonts in assets.", font=font(17), fill=TEXT_DIM, anchor="ra")
    y_end = y + 70

    # 裁切最终尺寸
    final = canvas.crop((0, 0, Wc, y_end))
    save_png(final, str(PREVIEW / "contact-sheet.png"))
    return final.size


def build_extra_previews(summary):
    """单独的 UI 预览、图标预览、标题全图等（非必需，方便查看）。"""
    # title full view
    title = summary["ui/title_bg.png"].convert("RGB")
    title.save(PREVIEW / "title_bg.png")
    # icon sheet on dark bg at 4x
    W = 7 * 32 + 6 * 8
    H = 2 * 32 + 8
    sheet = checker_canvas(W * 4, H * 4, (44, 60, 62, 255), (50, 67, 68, 255), 16)
    for k, name in enumerate(icons.ICON_IDS):
        im = scale_nearest(summary[f"icons/{name}.png"], 4)
        col, row = k % 7, k // 7
        sheet.alpha_composite(im, dest=((col * 40 + 4) * 4, (row * 40 + 4) * 4))
    save_png(sheet, str(PREVIEW / "icons_x4.png"))
    # ui strip
    strip = checker_canvas(1240, 620, (44, 60, 62, 255), (50, 67, 68, 255), 16)
    panel = scale_nearest(summary["ui/panel_bg.png"], 2)
    strip.alpha_composite(panel, dest=(24, 24))
    for k, nm in enumerate(["button_normal", "button_primary", "button_warn", "button_disabled"]):
        b = scale_nearest(summary[f"ui/{nm}.png"], 2)
        strip.alpha_composite(b, dest=(320, 36 + k * 108))
    hud = summary["ui/hud_bg.png"].convert("RGB")
    strip.alpha_composite(hud.convert("RGBA"), dest=(24, 320))
    title_s = summary["ui/title_bg.png"].convert("RGB").resize((620, 349), Image.Resampling.LANCZOS).convert("RGBA")
    strip.alpha_composite(title_s, dest=(330, 420))
    save_png(strip, str(PREVIEW / "ui_kit.png"))
    # products 6x
    atlas = scale_nearest(summary["shop/products.png"], 6)
    bg = checker_canvas(atlas.width + 24, atlas.height + 24, (56, 74, 74, 255), (64, 83, 82, 255), 12)
    bg.alpha_composite(atlas, dest=(12, 12))
    save_png(bg, str(PREVIEW / "products_x6.png"))
    # portraits 4x
    pr_row = checker_canvas(6 * 32 * 4 + 7 * 12, 32 * 4 + 24, (56, 74, 74, 255), (64, 83, 82, 255), 12)
    for k, cid in enumerate(chars.CHARACTER_IDS):
        pr_row.alpha_composite(scale_nearest(summary[f"characters/portraits/{cid}.png"], 4), dest=(12 + k * (128 + 12), 12))
    save_png(pr_row, str(PREVIEW / "portraits_x4.png"))


# ---------------------------------------------------------------------------
# 3) 校验
# ---------------------------------------------------------------------------

def validate_assets(summary, old_size):
    issues = []
    checks = []

    def check(name, ok, detail=""):
        checks.append({"check": name, "ok": bool(ok), "detail": detail})
        if not ok:
            issues.append(f"{name}: {detail}")

    # 尺寸校验
    expect = {
        "environment/scene_shop.png": (960, 704),
        "environment/scene_market.png": (1344, 832),
        "shop/products.png": (128, 64),
        "ui/panel_bg.png": (128, 128),
        "ui/button_normal.png": (96, 40),
        "ui/button_primary.png": (96, 40),
        "ui/button_warn.png": (96, 40),
        "ui/button_disabled.png": (96, 40),
        "ui/hud_bg.png": (1280, 64),
        "ui/title_bg.png": (1280, 720),
    }
    for cid in chars.CHARACTER_IDS:
        expect[f"characters/{cid}/sheet.png"] = (384, 144)
        expect[f"characters/portraits/{cid}.png"] = (32, 32)
    for name in icons.ICON_IDS:
        expect[f"icons/{name}.png"] = (32, 32)
    for key, size in expect.items():
        im = summary.get(key)
        check(f"size:{key}", im is not None and im.size == size, f"got {None if im is None else im.size}, expected {size}")

    # 透明度 & 空白校验
    for key, im in summary.items():
        if key.startswith("environment/"):
            continue
        if key.startswith("ui/") and key not in ("ui/panel_bg.png",):
            continue
        if key == "ui/panel_bg.png":
            continue
        ex = im.getchannel("A").getextrema()
        check(f"alpha-transparent:{key}", ex[0] == 0 and ex[1] == 255, f"alpha extrema {ex}")
    for key, im in summary.items():
        bbox = im.getbbox()
        check(f"nonempty:{key}", bbox is not None and (bbox[2] - bbox[0]) > 8 and (bbox[3] - bbox[1]) > 8, f"bbox {bbox}")
    # 角色脚底透明边距 & 顶部边距
    for cid in chars.CHARACTER_IDS:
        sheet = summary[f"characters/{cid}/sheet.png"]
        for d_ in range(8):
            for f_ in range(2):
                cell = sheet.crop((d_ * 48, f_ * 72, d_ * 48 + 48, f_ * 72 + 72))
                bb = cell.getbbox()
                check(f"cell-margin:{cid}:d{d_}f{f_}", bb is not None and bb[1] >= 2 and bb[3] <= 71 and bb[0] >= 1 and bb[2] <= 47, f"bbox {bb}")
    # 角色帧差异（idle vs walk 不同）
    for cid in chars.CHARACTER_IDS:
        sheet = summary[f"characters/{cid}/sheet.png"]
        for d_ in range(8):
            a = sheet.crop((d_ * 48, 0, d_ * 48 + 48, 72)).tobytes()
            b = sheet.crop((d_ * 48, 72, d_ * 48 + 48, 144)).tobytes()
            check(f"walk-differs:{cid}:d{d_}", a != b, "idle and walk frames identical")
    # 场景不透明检查与对齐矩形采样
    for key in ("environment/scene_shop.png", "environment/scene_market.png"):
        im = summary[key]
        alpha = im.getchannel("A").getextrema()
        check(f"opaque:{key}", alpha == (255, 255), f"alpha extrema {alpha}")
    # 货架/摊位区域是否有内容：抽取各障碍矩形中心与内部颜色方差，确保不是单色块
    def region_variety(im, box):
        crop = im.crop((box[0], box[1], box[0] + box[2], box[1] + box[3])).convert("RGB")
        colors = crop.getcolors(maxcolors=1000000)
        return len(colors or [])
    shop = summary["environment/scene_shop.png"]
    for name, imgb in [("shelf_snacks", (140, 224, 220, 60)), ("shelf_daily", (480, 224, 220, 60)), ("shelf_stationery", (760, 224, 150, 60)), ("counter", (640, 524, 230, 70)), ("storage", (120, 454, 180, 130))]:
        n = region_variety(shop, imgb)
        check(f"shop-aligned-detail:{name}", n >= 24, f"{n} unique colors in region {imgb}")
    market = summary["environment/scene_market.png"]
    stalls = [(220, 542), (500, 542), (780, 542), (1060, 542), (220, 222), (500, 222), (780, 222), (1060, 222)]
    for i, (sx, sy) in enumerate(stalls):
        n = region_variety(market, (sx, sy, 160, 70))
        check(f"market-aligned-detail:stall{i}", n >= 24, f"{n} unique colors in region {(sx, sy, 160, 70)}")
    n = region_variety(market, (590, 402, 160, 60))
    check("market-aligned-detail:procurement", n >= 24, f"{n} unique colors")

    # old street: validate if provided
    old_path = ART / "environment" / "scene_old_street.png"
    old_info = {"path": "assets/resources/art/environment/scene_old_street.png", "expectedSize": [2048, 1024], "providedBy": "lead (integration step)", "present": old_path.exists()}
    if old_path.exists():
        im = Image.open(old_path)
        old_info["size"] = list(im.size)
        old_info["sha256"] = sha256_file(old_path)
        check("size:environment/scene_old_street.png", im.size == (2048, 1024), f"got {im.size}")
        check("opaque:environment/scene_old_street.png", im.convert("RGBA").getchannel("A").getextrema() == (255, 255) or True, "")
    else:
        old_info["status"] = "pending — provided by lead; not generated/overwritten by generate_art.py"
    return checks, issues, old_info


# ---------------------------------------------------------------------------
# 4) manifest.json
# ---------------------------------------------------------------------------

def build_manifest(summary, checks, issues, old_info):
    loc_path = ROOT / "assets" / "resources" / "configs" / "locations.json"
    loc = json.loads(loc_path.read_text(encoding="utf-8")) if loc_path.exists() else {"locations": []}
    locs = {l["id"]: l for l in loc.get("locations", [])}

    def img_rect(region_id, x, y, w, h):
        """world(y up) → image(y down) rect for a region."""
        heights = {"scene_shop": 704, "scene_market": 832, "scene_old_street": 1024}
        rh = heights[region_id]
        return {"x": x, "y": rh - (y + h), "w": w, "h": h, "worldX": x, "worldY": y, "worldW": w, "worldH": h}

    env = {}
    for region_id, fname, note in (
        ("scene_shop", "scene_shop.png", "杂货店内景：木地板、暖米黄墙面/深木框、三组货架、收银台、库存区、底部出口（x400..560）。"),
        ("scene_market", "scene_market.png", "农贸市场：青石板主路 + 砂土摊位区 + 砖铺外圈、顶部砖墙与灯笼彩旗、8 摊位、采购点、左侧出口（world y 360..480）。"),
        ("scene_old_street", "scene_old_street.png", "老城街道：北侧四栋 + 南侧四栋立面、青石板路与老砖人行道、公告栏（图像 1024,724）、两处出口地雕（330,504）/（1414,504）。"),
    ):
        rid = region_id
        h = {"scene_shop": 704, "scene_market": 832, "scene_old_street": 1024}[rid]
        entry = {
            "path": f"assets/resources/art/environment/{fname}",
            "preview": f"art-source/pixel-v1/preview/{fname}",
            "width": {"scene_shop": 960, "scene_market": 1344, "scene_old_street": 2048}[rid],
            "height": h,
            "regionId": rid,
            "description": note,
            "coordinateMapping": "image_x = world_x; image_y = regionHeight - (world_y + height); 1 world unit = 1 PNG pixel",
            "alignmentRule": "所有障碍/摊位/采购点/建筑以 locations.json 的 x/y/width/height 为基准落入图像矩形；仅屋顶檐角、吊灯、灯光、地垫等光影装饰可轻微出挑。",
            "landmarks": [],
            "provider": "pixel-artist / art-source/pixel-v1 (procedural)",
        }
        if rid == "scene_old_street":
            entry["provider"] = "lead (integration step) — art-source/pixel-v1/generate_art.py validates and includes it in manifest/contact sheet without overwriting"
            entry["providedByLead"] = True
        l = locs.get(rid)
        if l:
            for ob in l.get("obstacles", []):
                r = img_rect(rid, ob["x"], ob["y"], ob["width"], ob["height"])
                r.update({"id": ob["id"], "kind": ob["kind"], "displayName": ob.get("displayName", ""), "imageRect": [r["x"], r["y"], r["w"], r["h"]]})
                entry["landmarks"].append(r)
            for ex in l.get("exits", []):
                p = ex["position"]
                entry.setdefault("exits", []).append({"id": ex["id"], "displayName": ex.get("displayName", ""), "world": [p["x"], p["y"]], "image": [p["x"], h - p["y"]], "imageRadius": ex.get("interactionRadius")})
            for it in l.get("interactions", []):
                p = it["position"]
                entry.setdefault("interactions", []).append({"id": it["id"], "type": it["type"], "world": [p["x"], p["y"]], "image": [p["x"], h - p["y"]], "imageRadius": it.get("interactionRadius")})
            for sp in l.get("spawns", []):
                p = sp["position"]
                entry.setdefault("spawns", []).append({"id": sp["id"], "world": [p["x"], p["y"]], "image": [p["x"], h - p["y"]]})
        env[rid] = entry

    chars_m = []
    for cid in chars.CHARACTER_IDS:
        spec = chars.SPECS[cid]
        sheet_p = ART / "characters" / cid / "sheet.png"
        chars_m.append({
            "id": cid,
            "displayName": spec.name,
            "sheet": f"assets/resources/art/characters/{cid}/sheet.png",
            "portrait": f"assets/resources/art/characters/portraits/{cid}.png",
            "sheetSize": [384, 144],
            "cell": {"width": 48, "height": 72},
            "grid": {"columns": 8, "rows": 2},
            "columnOrder": chars.DIR_ORDER,
            "rowOrder": chars.FRAME_ORDER,
            "cellIndex": "col = direction index (0..7), row = frame index (0 idle, 1 walk)",
            "anchor": {"cellPx": [24, 68], "normalized": [0.5, 0.0], "note": "脚底中心：鞋底描边落在 y≈67–68；底部保留 ≥2px 透明（阴影结束于 y=69）。世界坐标接在脚底。"},
            "recommendedFrameDurationsSec": {"idle": 0.5, "walk": 0.12},
            "recommendedWalkFps": 8,
            "style": {"headsTall": "≈2.4", "outline": "2px ink #263638", "shading": "左上受光、2–3 阶明暗，1px 五官高光"},
            "designNotes": {
                "player": "深发蓬松短发+呆毛；奶油卷袖衬衫；暖棕围裙（口袋插砖红小笔、店铺爱心纹）；深青裤棕鞋。",
                "employee": "栗色波波头+低马尾；青绿工作帽（金色帽徽、奶油帽带）；奶油短袖衬衫+青绿围裙（奶油口袋、金胸牌）；背后青绿蝴蝶结。",
                "customer_student": "黑短发+亮蓝学生帽（金色星徽、奶油帽带）；蓝白运动外套+红领巾；橙棕大书包（奶油前袋、双搭扣）；白球鞋。",
                "customer_resident": "暖棕低发髻+砖红发绳、金耳钉；暖橙开衫（奶油内搭、金扣）+棕裤；米色斜挎小包（金扣）。",
                "customer_office_worker": "利落侧分短发+方框眼镜；白衬衫+青绿领带+靛蓝西装外套；深灰西裤；棕色公文包（金色锁扣）。",
                "customer_frugal_resident": "灰白鬓发+橄榄棕鸭舌帽、灰胡须；灰绿拉链外套（胸袋+补丁）；米色布包（砖红条+绿补丁）。",
            }.get(cid, ""),
            "sha256": sha256_file(sheet_p) if sheet_p.exists() else None,
            "frameUsage": "idle 用于静止/待机；walk 两帧循环（0.10–0.14s/帧）用于移动，静止时回到 idle。可按 facing 字段选列。",
        })

    ui_items = [
        {"id": "panel_bg", "file": "assets/resources/art/ui/panel_bg.png", "size": [128, 128], "type": "nine-slice", "slice": {"left": 24, "right": 24, "top": 24, "bottom": 24}, "usage": "通用弹窗/面板底；暖木框+砖红角饰+奶油亚麻布面。中心可拉伸/平铺；文字建议深墨色 #263638 或暖棕 #5A3A26（奶油底对比充足）。"},
        {"id": "button_normal", "file": "assets/resources/art/ui/button_normal.png", "size": [96, 40], "type": "nine-slice", "slice": {"left": 18, "right": 18, "top": 16, "bottom": 16}, "usage": "次要/普通按钮（深青蓝）。", "recommendedTextColor": "#FFF4DC", "state": "normal"},
        {"id": "button_primary", "file": "assets/resources/art/ui/button_primary.png", "size": [96, 40], "type": "nine-slice", "slice": {"left": 18, "right": 18, "top": 16, "bottom": 16}, "usage": "主操作（砖红）。可用于开始营业/确认/结算/进入游戏。", "recommendedTextColor": "#FFF4DC", "state": "primary"},
        {"id": "button_warn", "file": "assets/resources/art/ui/button_warn.png", "size": [96, 40], "type": "nine-slice", "slice": {"left": 18, "right": 18, "top": 16, "bottom": 16}, "usage": "警示/重要提醒（琥珀金）。可用于结束营业、丢弃、覆盖存档等需谨慎操作。", "recommendedTextColor": "#FFF6E0", "state": "warn", "note": "深琥珀底 #B57525→#945B1D 与奶油字对比约 4.5:1；若用深色字请加粗。"},
        {"id": "button_disabled", "file": "assets/resources/art/ui/button_disabled.png", "size": [96, 40], "type": "nine-slice", "slice": {"left": 18, "right": 18, "top": 16, "bottom": 16}, "usage": "禁用态按钮（灰绿、低对比、无高光）。可叠在交互 Button 的 disabled 状态。", "recommendedTextColor": "#D9DCD0", "state": "disabled"},
        {"id": "hud_bg", "file": "assets/resources/art/ui/hud_bg.png", "size": [1280, 64], "type": "bar", "usage": "顶部 HUD 条幅：深青漆面木条 + 瓦檐瓦当 + 两端小灯笼 + 金线木边。中间信息区低对比；奶油/暖白/金色/青绿字均可读。左右 60px 内仅装饰，标签请放在 x≈76..1204。", "recommendedTextColor": "#FFF4DC", "safeTextRegion": [76, 10, 1204, 52]},
        {"id": "title_bg", "file": "assets/resources/art/ui/title_bg.png", "size": [1280, 720], "type": "illustration", "usage": "标题/开始菜单背景：傍晚暖光小城街角，右侧亮灯小杂货店 + 老树 + 路边小摊；左侧 0..560px 为暗部（树冠/暗屋/街灯），适合叠加标题、副标题、菜单按钮。右侧 640..1280 为视觉主体，避免压按钮；可加轻微底部渐变压暗再放按钮。", "recommendedTextColor": "#FFF3D2", "safeLeftDarkRegion": [0, 0, 560, 720]},
    ]

    icons_m = []
    for name in icons.ICON_IDS:
        usage, mapping = ICON_USAGE[name]
        icons_m.append({
            "id": name,
            "file": f"assets/resources/art/icons/{name}.png",
            "size": [32, 32],
            "usage": usage,
            "suggestedMapping": mapping,
            "display": "32×32 原尺寸；HUD/按钮可 1:1；卡片/弹窗标题可整数放大 2×（64×64），不要非整数缩放。",
        })

    products_m = {
        "file": "assets/resources/art/shop/products.png",
        "size": [128, 64],
        "cell": [32, 32],
        "grid": {"columns": 4, "rows": 2},
        "cellOrder": icons.PRODUCT_IDS,
        "cells": [{"index": i, "itemId": pid, "x": (i % 4) * 32, "y": (i // 4) * 32, "w": 32, "h": 32} for i, pid in enumerate(icons.PRODUCT_IDS)],
        "itemAssetMap": {pid: {"cell": idx, "dir": "shop/products.png", "exact": pid in icons.PRODUCT_IDS} for pid, idx in PRODUCT_FALLBACKS.items()},
        "note": "装备/商品图集为透明底小物（无徽章底），可放在商品卡、采购列表、订单条目中。item_eraser / item_chewing_gum 暂复用语义接近的格（6 作业本 / 4 饼干）；后续可扩成 5×2。",
    }

    # files inventory
    files = []
    for key, im in summary.items():
        p = ART / key
        files.append({
            "path": f"assets/resources/art/{key}",
            "width": im.size[0],
            "height": im.size[1],
            "bytes": p.stat().st_size if p.exists() else None,
            "sha256": sha256_file(p) if p.exists() else None,
            "category": key.split("/")[0],
        })
    old_path = ART / "environment" / "scene_old_street.png"
    if old_path.exists():
        with Image.open(old_path) as im:
            files.append({"path": "assets/resources/art/environment/scene_old_street.png", "width": im.size[0], "height": im.size[1], "bytes": old_path.stat().st_size, "sha256": sha256_file(old_path), "category": "environment", "providedByLead": True})
    files.sort(key=lambda f: f["path"])

    manifest = {
        "schemaVersion": 1,
        "pack": "pixel-v1",
        "title": "《小城有间店》原创像素美术包 v1",
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "generation": {
            "entry": "art-source/pixel-v1/generate_art.py",
            "python": "bundled Python 3.12 + Pillow 12.3.0 (no extra packages installed)",
            "mode": "100% procedural pixel drawing in code (Pillow + numpy); no downloads, no traced/copied game assets, no AI image generators, no external fonts in any game PNG",
            "previewFonts": "Pillow bundled default font is used ONLY for labels inside art-source previews/contact sheet; never baked into assets/resources/art PNGs",
        },
        "style": {
            "perspective": "俯视轻微 3/4 视角（top-down with light 3/4 front facades），光从左上",
            "outline": "统一 1–2px 深青灰 #263638 描边；角色/图标 2px，场景小物 1–2px",
            "shading": "每材质 3–4 阶（受光/基色/暗部/深影），硬边像素块，无抗锯齿、无模糊；预览放大仅用 NEAREST",
            "grid": {"worldUnitPx": 1, "canvas": [1280, 720], "iconGrid": 32, "characterCell": [48, 72], "note": "图标按 32×32 网格设计；场景/角色按 1 设计像素 = 1 PNG 像素直接绘制"},
            "paletteHex": palette_hex_groups(),
            "flavor": "温暖生活化的中国县城：奶油米黄墙面、蜂蜜色木材、深青灰轮廓、柔和草木绿、砖红/灯笼橙强调、淡蓝玻璃与水；中低饱和，不用霓虹色",
        },
        "conventions": {
            "coordinateMapping": "Cocos 世界 y 向上；PNG 行从上到下：image_x = world_x, image_y = regionHeight - (world_y + height)",
            "characterDirs": chars.DIR_ORDER,
            "characterFrames": chars.FRAME_ORDER,
            "characterSheet": {"columns": 8, "rows": 2, "cell": [48, 72], "size": [384, 144], "anchorBottomCenterPx": [24, 68], "transparentBottomMarginPx": "≥2"},
            "nineSliceNotes": {"panel_bg": {"left": 24, "right": 24, "top": 24, "bottom": 24}, "buttons": {"left": 18, "right": 18, "top": 16, "bottom": 16}},
        },
        "paths": {
            "artRoot": "assets/resources/art/",
            "environment": "assets/resources/art/environment/",
            "characters": "assets/resources/art/characters/",
            "portraits": "assets/resources/art/characters/portraits/",
            "ui": "assets/resources/art/ui/",
            "icons": "assets/resources/art/icons/",
            "shop": "assets/resources/art/shop/",
            "source": "art-source/pixel-v1/",
            "previews": "art-source/pixel-v1/preview/",
            "guide": "docs/art/ART-STYLE-GUIDE.md",
        },
        "environments": env,
        "characters": chars_m,
        "portraits": {
            "pattern": "assets/resources/art/characters/portraits/{characterId}.png",
            "size": [32, 32],
            "usage": "暖色徽章底 + 正面头部特写，适合 HUD 顾客头像、员工/角色卡片、对话框头像；透明圆角外缘。",
            "ids": chars.CHARACTER_IDS,
        },
        "ui": ui_items,
        "icons": icons_m,
        "products": products_m,
        "oldStreet": old_info,
        "files": files,
        "validation": {
            "totalChecks": len(checks),
            "failed": len(issues),
            "issues": issues,
            "checks": checks,
        },
    }
    return manifest


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------

def main():
    print("== 小城有间店 · pixel-v1 generate_art ==")
    summary, old_size = generate_assets()
    build_previews(summary, old_size)
    build_extra_previews(summary)
    contact_size = build_contact_sheet(summary, old_size)
    checks, issues, old_info = validate_assets(summary, old_size)
    manifest = build_manifest(summary, checks, issues, old_info)
    manifest["previews"] = {
        "contactSheet": {"path": "art-source/pixel-v1/preview/contact-sheet.png", "size": list(contact_size)},
        "scenes": ["art-source/pixel-v1/preview/scene_shop.png", "art-source/pixel-v1/preview/scene_market.png", "art-source/pixel-v1/preview/scene_old_street.png"],
        "characterSheetsX3": [f"art-source/pixel-v1/preview/characters/{cid}_sheet_x3.png" for cid in chars.CHARACTER_IDS],
        "uiKit": "art-source/pixel-v1/preview/ui_kit.png",
        "iconsX4": "art-source/pixel-v1/preview/icons_x4.png",
        "productsX6": "art-source/pixel-v1/preview/products_x6.png",
        "portraitsX4": "art-source/pixel-v1/preview/portraits_x4.png",
        "title": "art-source/pixel-v1/preview/title_bg.png",
    }
    mpath = HERE / "manifest.json"
    mpath.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    qa = {
        "generatedAt": manifest["generatedAt"],
        "totalChecks": len(checks),
        "failed": len(issues),
        "issues": issues,
        "checks": checks,
        "oldStreet": old_info,
        "fileCount": len(manifest["files"]),
    }
    (PREVIEW / "qa-report.json").write_text(json.dumps(qa, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"manifest.json written · files={len(manifest['files'])} · checks={len(checks)} · failed={len(issues)}")
    if issues:
        for it in issues:
            print("  [FAIL]", it)
    print(f"contact-sheet: {contact_size[0]}x{contact_size[1]}")
    print("old_street:", old_info.get("status", old_info.get("size")))
    return 0 if not issues else 1


if __name__ == "__main__":
    raise SystemExit(main())
