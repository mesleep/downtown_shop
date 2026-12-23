"""scene_old_street：老城街道 2048×1024（world y 向上 → 图像 y = 1024 - (wy + h)）。
由主代理在 pixel-artist 的 scene_common 基础上补齐；所有建筑外接框严格对齐 locations.json。
"""
from __future__ import annotations
import math, random
from PIL import Image
from palette import *  # noqa
from pixelkit import *  # noqa
from scene_common import *  # noqa

W, H = 2048, 1024

def C(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2],16), int(h[2:4],16), int(h[4:6],16), a)

SLATE = dict(base=C('#52646B'), light=C('#7C9296'), dark=C('#36474E'), deep=C('#28363C'), ridge=C('#8FA5A7'), warm=C('#C79A6B'))
RUST = dict(base=C('#995746'), light=C('#C6765D'), dark=C('#703C32'), deep=C('#522B26'), ridge=C('#D79B7B'), warm=C('#E2B077'))
GREEN = dict(base=C('#4F7166'), light=C('#7B9C88'), dark=C('#365449'), deep=C('#263D36'), ridge=C('#A9C6A6'), warm=C('#D8B280'))
DARK = dict(base=C('#454C5B'), light=C('#6C7687'), dark=C('#303643'), deep=C('#222630'), ridge=C('#96A1AE'), warm=C('#C7A276'))

def emblem(img, cx, cy, kind, accent=C('#C86A54')):
    """无文字木牌图形（原创几何符号）。"""
    r=7
    if kind == 'grain':
        ellipse(img, cx, cy, 8, 6, accent); ellipse(img, cx-2, cy-1, 3, 2, C('#F5D68F'))
        for dx in (-5,0,5):
            pixel_line(img, cx+dx, cy-7, cx+dx+1, cy-11, accent)
            px(img, cx+dx+2, cy-9, C('#E4BE6C')); px(img, cx+dx-1, cy-8, C('#E4BE6C'))
    elif kind == 'barber':
        for i, col in enumerate((C('#C85B4B'), C('#FFF1D6'), C('#3D7777'), C('#FFF1D6'), C('#C85B4B'))):
            rect(img, cx-10+i*4, cy-5, 4, 11, col)
        rect(img, cx-11, cy-7, 22, 3, WOOD_DARK); rect(img, cx-11, cy+6, 22, 2, WOOD_DARK)
    elif kind == 'bun':
        for dx, dy in ((-8,3),(0,-2),(8,3)):
            ellipse(img, cx+dx, cy+dy, 7, 5, C('#FFF6E2')); ellipse(img, cx+dx-1, cy+dy-2, 4, 2, C('#F8E7C6'))
            px(img, cx+dx, cy+dy-5, C('#E7C28A')); ellipse(img, cx+dx, cy+dy+4, 5, 2, C('#D7A36A'))
    elif kind == 'tools':
        pixel_line(img, cx-8, cy+7, cx+5, cy-6, C('#E8E2D1'), 3); rect(img, cx+3, cy-11, 8, 6, C('#AEB8B7')); rect(img, cx+7, cy-9, 4, 5, C('#626B6C'))
        pixel_line(img, cx-7, cy-5, cx+2, cy+5, C('#D9A85C'), 2); ellipse(img, cx-9, cy-7, 3, 3, C('#C98A49'))
    elif kind == 'envelope':
        rrect(img, cx-12, cy-8, 24, 17, 2, C('#FFF4DD')); rect(img, cx-12, cy-8, 24, 2, C('#E7CC9E'))
        pixel_line(img, cx-11, cy-6, cx, cy+2, C('#B4684E')); pixel_line(img, cx+11, cy-6, cx, cy+2, C('#B4684E')); ellipse(img, cx, cy+2, 2, 2, C('#C85B4B'))
    elif kind == 'scissors':
        ellipse(img, cx-8, cy+6, 4, 4, accent); ellipse(img, cx+8, cy+6, 4, 4, accent); ellipse(img, cx-8, cy+6, 2, 2, C("#F4DFAE")); ellipse(img, cx+8, cy+6, 2, 2, C("#F4DFAE"))
        pixel_line(img, cx-7, cy+6, cx+6, cy-7, C('#E5D9BF'), 2); pixel_line(img, cx+7, cy+6, cx-6, cy-7, C('#E5D9BF'), 2)
        px(img, cx, cy-2, C('#C85B4B')); rrect(img, cx-2, cy-9, 4, 4, 1, C('#C85B4B'))
    elif kind == 'camera':
        rrect(img, cx-12, cy-7, 24, 16, 3, C('#E9D4AE')); rect(img, cx-8, cy-10, 8, 4, C('#CFA473'))
        ellipse(img, cx, cy+1, 6, 6, WOOD_DARK); ellipse(img, cx, cy+1, 4, 4, C('#7C9BA0')); ellipse(img, cx-1, cy, 2, 2, C('#E6F3EB'))
        rect(img, cx+7, cy-4, 3, 2, C('#C85B4B'))
    else:
        ellipse(img, cx, cy, 5, 5, accent)

def sign(img, x, y, w, h, kind, base=C('#F4DFAE'), accent=C('#B95C45'), border=WOOD_DARK):
    sign_board(img, x, y, w, h, base=base, border=border, accent=accent)
    emblem(img, x + w//2, y + h//2 + 1, kind, accent)

def shutter(img, x, y, w, h, base=C('#8A765B'), dark=C('#6D5A45'), hi=C('#B8A27D')):
    rect(img, x-2, y-2, w+4, h+4, INK); rect(img, x, y, w, h, base)
    for i in range(0, h, 5):
        hline(img, x+1, x+w-2, y+i, hi if (i//5)%2==0 else dark)
    vline(img, x + w//2, y, y+h-1, dark); vline(img, x+w//2+1, y, y+h-1, hi)

def flowerpot(img, cx, base_y, kind=0, scale=0.9):
    potted_plant(img, cx, base_y, kind=kind, scale=scale)

def north_shop(img, x, w, seed, wall, wall_hi, wall_sh, roof, kind, accent, awn=None, lit=True, door_pos='center'):
    # wall
    plaster_wall(img, x+8, 96, w-16, 168, base=wall, light=wall_hi, shade=wall_sh, deep=mix(wall_sh, INK, .25), seed=seed)
    # top shadow under roof
    rect(img, x+8, 96, w-16, 8, mix(wall_sh, INK, .30))
    # side pilasters
    rrect(img, x+4, 110, 12, 152, 2, C('#7A5C46')); rrect(img, x+w-16, 110, 12, 152, 2, C('#7A5C46'))
    rect(img, x+6, 112, 4, 148, C('#B88B63')); rect(img, x+w-14, 112, 4, 148, C('#B88B63'))
    # sign
    sw = min(124, w-96)
    sign(img, x + w//2 - sw//2, 108, sw, 28, kind, accent=accent)
    # door / windows
    if door_pos == 'center':
        dx = x + w//2 - 34; wx1 = x + 34; wx2 = x + w - 104
        win_w = 70; win_h = 70; win_y = 156
        window(img, wx1, win_y, win_w, win_h, lit=lit, seed=seed+1, flowerbox=True)
        window(img, wx2, win_y, win_w, win_h, lit=lit, seed=seed+2, flowerbox=True)
        wood_panel(img, dx, 166, 68, 96, light=C('#B98A5C'), dark=C('#795536'), deep=C('#563922'), horizontal=False, plank=12, seed=seed+3)
        rect(img, dx-3, 166, 74, 5, C('#6A4A32')); rect(img, dx, 222, 68, 40, C('#9E734B'))
        rect(img, dx+6, 246, 56, 14, C('#7A5739')); rect(img, dx+8, 248, 52, 11, C('#9C744D'))
        ellipse(img, dx+52, 210, 3, 3, GOLD_LIGHT); px(img, dx+51, 209, WHITE)
        rect(img, dx+4, 170, 6, 36, C('#D4B277')) # glass highlight
    else:
        wx = x + 30; ww = min(94, w - 150); wy = 154
        window(img, wx, wy, ww, 72, lit=lit, seed=seed+1, flowerbox=True)
        dx = x + w - 88
        wood_panel(img, dx, 164, 62, 98, light=C('#B98A5C'), dark=C('#795536'), deep=C('#563922'), horizontal=False, plank=12, seed=seed+4)
        rect(img, dx-3, 164, 68, 5, C('#6A4A32')); rect(img, dx, 222, 62, 40, C('#9E734B'))
        ellipse(img, dx+48, 210, 3, 3, GOLD_LIGHT); px(img, dx+47, 209, WHITE)
    # awning in front of door/windows
    if awn is not None:
        c1, c2 = awn
        striped_awning(img, x + 16, 142, w - 32, 24, c1=c1, c2=c2, stripe=18, scallop=6)
    # roof (over top wall)
    roof_tiles(img, x, 24, w, 88, cols=roof, seed=seed)
    # roof edge shadow onto wall
    rect(img, x+14, 108, w-28, 6, C('#5A4838'))
    # small eave lamps / plants
    if w > 270:
        pot_lantern(img, x + 28, 264, height=118, lit=True, dual=False)
        pot_lantern(img, x + w - 28, 264, height=118, lit=True, dual=False)
    else:
        pot_lantern(img, x + 26, 264, height=108, lit=True, dual=False)

def south_shop(img, x, w, seed, wall, wall_hi, wall_sh, roof, kind, accent, awn=None, lit=False, door='center'):
    top = 784
    plaster_wall(img, x+8, top+6, w-16, 136, base=wall, light=wall_hi, shade=wall_sh, deep=mix(wall_sh, INK, .25), seed=seed)
    # storey line / shadow
    rect(img, x+8, top+6, w-16, 7, mix(wall_sh, INK, .28))
    rrect(img, x+4, top+14, 12, 124, 2, C('#7A5C46')); rrect(img, x+w-16, top+14, 12, 124, 2, C('#7A5C46'))
    rect(img, x+6, top+16, 4, 120, C('#B88B63')); rect(img, x+w-14, top+16, 4, 120, C('#B88B63'))
    sw = min(124, w-96)
    sign(img, x+w//2-sw//2, top+18, sw, 28, kind, accent=accent)
    # windows
    win_y = top + 60; win_h = 58; win_w = 58
    if door == 'center':
        window(img, x+26, win_y, win_w, win_h, lit=lit, seed=seed+2)
        window(img, x+w-24-win_w, win_y, win_w, win_h, lit=lit, seed=seed+3)
        wood_panel(img, x+w//2-30, top+58, 60, 88, light=C('#B98A5C'), dark=C('#795536'), deep=C('#563922'), horizontal=False, plank=12, seed=seed+4)
        rect(img, x+w//2-33, top+58, 66, 5, C('#6A4A32')); ellipse(img, x+w//2+21, top+105, 3, 3, GOLD_LIGHT)
    else:
        window(img, x+w-26-win_w-86, win_y, win_w+28, win_h, lit=lit, seed=seed+2, flowerbox=True)
        wood_panel(img, x+30, top+56, 58, 90, light=C('#B98A5C'), dark=C('#795536'), deep=C('#563922'), horizontal=False, plank=12, seed=seed+4)
        rect(img, x+27, top+56, 64, 5, C('#6A4A32')); ellipse(img, x+76, top+102, 3, 3, GOLD_LIGHT)
    if awn is not None:
        striped_awning(img, x+16, top+48, w-32, 22, c1=awn[0], c2=awn[1], stripe=18, scallop=6)
    # roof at bottom (visible slope)
    roof_tiles(img, x, 924, w, 88, cols=roof, seed=seed+11)
    # ground shadow at base
    rect(img, x+8, 1012, w-16, 10, C('#6A5D4D'))

def lamp_post(img, cx, base_y, height=154):
    shadow_ellipse(img, cx, base_y+2, 34, 11, alpha=70)
    vline(img, cx, base_y, base_y-height, INK, 4); vline(img, cx-1, base_y, base_y-height, C('#8B9A95'), 1)
    rrect(img, cx-5, base_y-height-10, 10, 16, 3, INK); rect(img, cx-3, base_y-height-8, 6, 12, C('#6C7F7A'))
    rrect(img, cx-14, base_y-height-28, 28, 22, 4, INK); rrect(img, cx-11, base_y-height-25, 22, 16, 3, C('#F2CE87'))
    rect(img, cx-7, base_y-height-22, 8, 10, C('#FFF3C8')); rect(img, cx+2, base_y-height-22, 3, 10, C('#E3B262'))
    rrect(img, cx-16, base_y-height-32, 32, 7, 2, INK); rect(img, cx-13, base_y-height-30, 26, 3, C('#586C70'))
    # 用正确的 alpha_composite 光晕（直接写低 alpha 色会打穿 RGBA 成黑孔）。
    overlay_glow(img, cx, base_y-height-18, 34, 22, C('#FFE2A0'), alpha=42, density=1.0)

def notice_board(img, cx, base_y):
    """老街公告栏：木柱、瓦檐、告示纸、红绳/钉子；无文字。"""
    shadow_ellipse(img, cx, base_y+2, 76, 16, alpha=80)
    for sx in (-48, 48):
        rect(img, cx+sx-5, base_y-98, 10, 100, INK); rect(img, cx+sx-3, base_y-96, 6, 96, C('#8C6240')); rect(img, cx+sx-3, base_y-96, 2, 95, C('#C5945F'))
    # board
    rrect(img, cx-66, base_y-156, 132, 88, 5, INK); rrect(img, cx-62, base_y-152, 124, 80, 4, C('#6D4A30'))
    rrect(img, cx-56, base_y-146, 112, 68, 3, C('#D4B07A'))
    for i in range(5):
        hline(img, cx-54, cx+54, base_y-146+i*15, C('#B58C5A'))
    # eave roof
    roof_tiles(img, cx-72, base_y-178, 144, 28, cols=RUST, seed=4, upturn=True)
    # pinned papers
    papers = [(-46,-132,32,38,C('#FFF2D4'),C('#C55E49')), (-8,-136,34,30,C('#F7E4B9'),C('#4C8985')), (30,-128,26,42,C('#FFF6E4'),C('#D49A4A')), (-38,-92,28,20,C('#F3D9A4'),C('#8B6A4C')), (6,-92,38,22,C('#FCEACB'),C('#B9634E'))]
    for px0, py0, pw, ph, base, dot in papers:
        rrect(img, cx+px0-1, base_y+py0-1, pw+2, ph+2, 2, INK)
        rect(img, cx+px0, base_y+py0, pw, ph, base)
        # text lines as tiny strokes
        for j in range(3, ph-4, 5):
            hline(img, cx+px0+4, cx+px0+pw-5, base_y+py0+j, mix(base, C('#5A4636'), .45))
        ellipse(img, cx+px0+pw//2, base_y+py0, 3, 3, dot); px(img, cx+px0+pw//2-1, base_y+py0-1, WHITE)
    # lanterns
    for sx in (-52, 52):
        mini_lantern(img, cx+sx, base_y-170, size=9)
    # pots
    potted_plant(img, cx-84, base_y+2, kind=1, scale=.72)
    potted_plant(img, cx+88, base_y+2, kind=0, scale=.68)

def bench(img, cx, base_y, w=74):
    shadow_ellipse(img, cx, base_y+3, w//2+6, 8, alpha=70)
    rect(img, cx-w//2, base_y-26, w, 8, INK); rect(img, cx-w//2+2, base_y-24, w-4, 5, C('#A8764B')); rect(img, cx-w//2+2, base_y-24, w-4, 1, C('#D7A973'))
    rect(img, cx-w//2, base_y-14, w, 8, INK); rect(img, cx-w//2+2, base_y-12, w-4, 5, C('#9A6A42'))
    for sx in (-w//2+8, w//2-12):
        rect(img, cx+sx, base_y-24, 5, 25, INK); rect(img, cx+sx+1, base_y-22, 3, 22, C('#795230'))

def tree(img, cx, base_y, height, crown, seed, planter=True):
    if planter:
        rrect(img, cx-27, base_y-10, 54, 16, 4, INK); rrect(img, cx-24, base_y-8, 48, 10, 3, C('#8B6A4C')); rect(img, cx-20, base_y-7, 40, 2, C('#C29A6A'))
        rect(img, cx-29, base_y-1, 58, 5, C('#6A5642'))
    tree_base = scene_tree if False else None
    # use common tree helper
    tree_fn = globals().get('tree')

# import alias for scene_common.tree shadowed by above stub: define real wrappers
from scene_common import tree as draw_tree, bike as draw_bike, cat_sleeper as draw_cat, produce_basket as draw_basket

def draw_tree_at(img, cx, base_y, height, crown, seed):
    # scene_common 的树干/树冠比例在 height 过大时会出现长裸干；街边小树压到 128px 高更自然。
    hh = min(height, 128)
    draw_tree(img, cx, base_y, height=hh, crown=crown, seed=seed, planter=True)

def build():
    img = Image.new('RGBA', (W, H), C('#B99A76'))
    brick_paving(img, 0, 0, W, H, seed=19, base=C('#C1A17B'), light=C('#E1C499'), dark=C('#9C8062'), mortar=C('#76614E'), bw=32, bh=16, row_off=16, moss=C('#8BA174'))
    # central road (world y 240..760 → image y 264..784)
    stone_slab_floor(img, 0, 268, W, 510, cols=(C('#BCAA8C'), C('#E0CFAB'), C('#94836C')), joint=C('#6F6354'), seed=23, sw=68, sh=34, moss=C('#819A70'), moss_prob=0.035, speckle_dark=[C('#84765F'), C('#9E8D75')], speckle_light=[C('#EFE1C4'), C('#CDBB9B')])
    # soft variation tiles / light patches
    rng = random.Random(31)
    for _ in range(20):
        cx = rng.randint(40, W-40); cy = rng.randint(300, 750); rx = rng.randint(40, 110); ry = rng.randint(10, 24)
        overlay_glow(img, cx, cy, rx, ry, C('#FFE3A8'), alpha=16, density=.8)
    # curbs (paving edge bands, top & bottom of street)
    for cy, hh in ((264, 12), (770, 12)):
        rect(img, 0, cy, W, hh, C('#756556'))
        for xx in range(0, W, 58):
            tone = C('#D7C3A0') if (xx//58)%2==0 else C('#C3AE8B')
            rect(img, xx+2, cy+2, 54, hh-4, tone); rect(img, xx+2, cy+2, 54, 2, C('#F2E3C6')); rect(img, xx+2, cy+hh-4, 54, 2, C('#8F7E68'))
    # road arrows near exits and central lane marks
    ground_arrow(img, 330, 504, direction='left', size=10, color=C('#F4D58A'), dark=C('#8A6A48'))
    ground_arrow(img, 1414, 504, direction='right', size=10, color=C('#F4D58A'), dark=C('#8A6A48'))
    # puddles / leaves / cracks on road
    for _ in range(26):
        cx = rng.randint(20, W-20); cy = rng.randint(290, 750)
        if 300 < cx < 360 or 1380 < cx < 1450: continue
        if rng.random() < .55:
            ellipse(img, cx, cy, rng.randint(5, 11), rng.randint(2, 4), C('#B4B7A1'))
            hline(img, cx-5, cx+3, cy-2, C('#DAD6BE'))
        else:
            for k in range(rng.randint(2, 4)):
                px(img, cx+rng.randint(-5,5), cy+rng.randint(-3,3), rng.choice([C('#B56343'), C('#D79A52'), C('#6F9A7A')]))
    # --- north row (y=24..264) ---
    north_shop(img, 200, 300, 41, C('#E6D5B0'), C('#F8EAC7'), C('#C7B188'), SLATE, 'grain', C('#B25E46'), awn=(C('#A45243'), C('#F7E5BE')), lit=True, door_pos='center')
    north_shop(img, 620, 280, 43, C('#D6D0AA'), C('#F1EAC6'), C('#B8B086'), RUST, 'barber', C('#3F7773'), awn=(C('#C85B4B'), C('#FFF1D6')), lit=True, door_pos='right')
    north_shop(img, 1040, 280, 47, C('#F0D8AE'), C('#FFF0CE'), C('#D2B284'), RUST, 'bun', C('#C5753D'), awn=(C('#E0A243'), C('#FFF1D2')), lit=True, door_pos='center')
    north_shop(img, 1460, 320, 51, C('#D9C7A4'), C('#F0E0BA'), C('#B9A37B'), DARK, 'tools', C('#4A7C88'), awn=(C('#4E7890'), C('#F2E4C3')), lit=False, door_pos='right')
    # north-front props (on wall base / curb edge)
    # supply store: sacks & basket
    draw_basket(img, 238, 276, kind='greens', scale=.85)
    crate(img, 420, 246, 48, 28, seed=4, goods='produce')
    flowerpot(img, 512, 272, kind=1, scale=.72)
    # barber: barber pole & plant
    rrect(img, 874, 158, 16, 58, 7, INK); rrect(img, 876, 162, 12, 50, 5, C('#FFF2D8'))
    for i in range(5):
        rrect(img, 876, 162+i*10, 12, 5, 4, C('#C85B4B') if i%2==0 else C('#3F807D'))
    rect(img, 874, 152, 16, 8, C('#C8A16D'))
    flowerpot(img, 612, 272, kind=2, scale=.76)
    # breakfast: steamers & little stools
    for sx in (1068, 1158):
        ellipse(img, sx, 265, 24, 6, C('#A28E73'))  # shadow
        rrect(img, sx-22, 232, 44, 32, 5, INK); rrect(img, sx-19, 234, 38, 26, 4, C('#D7A966'))
        hline(img, sx-18, sx+17, 244, C('#F2D292')); hline(img, sx-19, sx+17, 254, C('#8C663C'))
        rrect(img, sx-20, 226, 40, 8, 4, INK); rrect(img, sx-18, 228, 36, 4, 3, C('#BA8A51'))
        for k in range(3):
            ellipse(img, sx-9+k*9, 266, 5, 2, C('#9CA37B'))
    flowerpot(img, 1330, 272, kind=0, scale=.8)
    # hardware: crates, buckets, broom
    crate(img, 1482, 248, 52, 30, seed=6, goods='misc'); crate(img, 1548, 252, 44, 26, seed=8, goods='produce')
    for sx in (1752, 1772):
        rrect(img, sx-10, 240, 20, 26, 3, INK); rrect(img, sx-8, 242, 16, 22, 2, C('#68949B')); rect(img, sx-8, 246, 16, 3, C('#A6C4C3')); ellipse(img, sx, 242, 8, 3, C('#496E76'))
    pixel_line(img, 1800, 268, 1788, 202, C('#7A573C'), 3); poly(img, [(1802, 266), (1782, 206), (1772, 214), (1786, 268)], C('#D7A85A')); rect(img, 1768, 196, 42, 10, C('#9C6D3F'))
    # --- south row (y=784..1024) ---
    south_shop(img, 200, 280, 61, C('#E5D2AE'), C('#F8EBCB'), C('#C4AD84'), SLATE, 'residence', C('#B25E46'), awn=None, lit=True, door='center')
    south_shop(img, 600, 300, 63, C('#DCD3B2'), C('#F4EDCE'), C('#BDB28E'), GREEN, 'envelope', C('#3F7A72'), awn=(C('#4F8A7F'), C('#F4E8C8')), lit=True, door='center')
    south_shop(img, 1040, 300, 67, C('#EAD4B1'), C('#FBECCD'), C('#C9AE85'), RUST, 'scissors', C('#B9645A'), awn=(C('#B9645A'), C('#FAEBCB')), lit=True, door='right')
    south_shop(img, 1460, 300, 71, C('#DFC9A2'), C('#F5E4C0'), C('#BEA47B'), DARK, 'camera', C('#5A7E88'), awn=(C('#6C7E8D'), C('#F2E7CD')), lit=True, door='left')
    # residential: extra windows, hanging laundry, AC units
    for wx in (228, 332):
        window(img, wx, 858, 46, 44, lit=True, seed=wx-200)
    # clothesline in front of residential
    pixel_line(img, 222, 808, 466, 804, C('#4A3A30'), 2)
    for i, col in enumerate((C('#C86B58'), C('#F5E6C4'), C('#6D9992'), C('#E4B35F'), C('#D8E4DB'), C('#B7636F'))):
        x0 = 246 + i*36; top = 807 - i//3
        poly(img, [(x0, top), (x0+20, top-1), (x0+22, top+24), (x0+12, top+27), (x0+2, top+23)], INK)
        poly(img, [(x0+2, top+2), (x0+18, top+1), (x0+19, top+21), (x0+12, top+23), (x0+4, top+20)], col)
        rect(img, x0+5, top+3, 3, 14, mix(col, WHITE, .28))
    # postal office: sign + postbox + stamps motif
    rrect(img, 610, 898, 34, 54, 5, INK); rrect(img, 613, 900, 28, 48, 4, C('#4E8A7B')); rect(img, 616, 904, 22, 4, C('#8BB7A4')); rrect(img, 618, 912, 18, 8, 2, C('#2B4A42')); hline(img, 616, 638, 930, C('#326257')); rect(img, 634, 938, 4, 10, C('#D8C090'))
    flowerpot(img, 584, 792, kind=1, scale=.72)
    # tailor: fabric rolls outside + small stool
    for i, col in enumerate((C('#C96655'), C('#E2B155'), C('#6C9C93'), C('#D897AA'), C('#708BA9'))):
        rrect(img, 1062+i*20, 884, 13, 34, 2, INK); rrect(img, 1064+i*20, 886, 9, 30, 2, col); rect(img, 1064+i*20, 886, 2, 28, mix(col, WHITE, .35)); ellipse(img, 1068+i*20, 886, 4, 2, mix(col, WHITE, .5))
    flowerpot(img, 1340, 790, kind=0, scale=.8)
    # photo studio: display easel, camera tripod, plants
    for i, (col, bw, bh) in enumerate(((C('#FFF1D3'), 30, 36), (C('#F3D8A2'), 24, 30), (C('#E8C3A0'), 24, 30))):
        ex = 1480+i*38
        pixel_line(img, ex+8, 886, ex-2, 916, WOOD_DARK, 3); pixel_line(img, ex+16, 886, ex+28, 916, WOOD_DARK, 3); pixel_line(img, ex+12, 886, ex+12, 916, WOOD_DARK, 2)
        rrect(img, ex-2, 838, bw+4, bh+4, 2, INK); rect(img, ex+1, 842, bw-2, bh-2, col); rrect(img, ex+5, 847, bw-12, bh-14, 1, C('#8C7866'))
        ellipse(img, ex+bw//2, 856, 4, 5, C('#E5C28C')); rect(img, ex+bw//2-4, 864, 10, 7, C('#6B8B8D'))
    flowerpot(img, 1438, 792, kind=2, scale=.72)
    # --- trees and street furniture ---
    draw_tree_at(img, 88, 812, 210, 66, 3)
    draw_tree_at(img, 556, 802, 210, 62, 7)
    draw_tree_at(img, 962, 800, 180, 54, 9)
    draw_tree_at(img, 1382, 802, 190, 56, 11)
    draw_tree_at(img, 1854, 810, 220, 68, 13)
    draw_tree_at(img, 1880, 300, 150, 42, 15)
    draw_tree_at(img, 560, 296, 145, 40, 17)
    draw_tree_at(img, 986, 288, 136, 38, 19)
    # lamps along the road edges
    lamp_post(img, 148, 330, 150); lamp_post(img, 902, 318, 146); lamp_post(img, 1560, 320, 150)
    lamp_post(img, 488, 722, 150); lamp_post(img, 1140, 722, 150); lamp_post(img, 1900, 730, 148)
    # bench & bicycle & cat
    bench(img, 770, 322, 84)
    draw_bike(img, 930, 746, scale=.86, frame_col=C('#3F7A78'))
    draw_bike(img, 1224, 304, scale=.78, frame_col=C('#A6523E'))
    draw_cat(img, 1705, 758, scale=.9)
    # notice board at world (1024,300) → image center y 724
    notice_board(img, 1024, 738)
    # scattered leaves & warm highlights
    for _ in range(90):
        x = rng.randint(12, W-12); y = rng.randint(275, 770)
        col = rng.choice([C('#C58B4A'), C('#D9A65C'), C('#B9684B'), C('#7E9D70')])
        px(img, x, y, col); px(img, x+1, y, mix(col, C('#4B3A2A'), .35))
    # subtle warm vignette along bottom/top edges
    for i in range(24):
        a = int(34 * (1 - i/24))
        hline(img, 0, W-1, i, C('#2A2320', a)); hline(img, 0, W-1, H-1-i, C('#2A2320', a//2))
    return img

if __name__ == '__main__':
    import os, sys
    out = os.path.join(os.path.dirname(__file__), 'preview', '_scene_old_street.png')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    img = build()
    img.save(out)
    print('saved', out, img.size)
