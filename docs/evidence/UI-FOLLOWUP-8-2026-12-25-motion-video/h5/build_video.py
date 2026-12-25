#!/usr/bin/env python3
"""UI-FOLLOWUP-8: 将 recording-manifest.json 的真实 H5 抓帧合成为 1280x720@60fps 诊断片。
- 只裁切/加标题条/§4 局部放大；不修改游戏画面内容、不重绘游戏。
- 读取 /tmp/motionvid/frames/<takeId>/f-*.jpg，输出 /tmp/motionvid/final_frames/f-*.jpg。
"""
import json, math, os, shutil, sys
from PIL import Image, ImageDraw, ImageFont

EVID = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = '/tmp/motionvid/frames'
OUT = '/tmp/motionvid/final_frames'
F_TITLE = '/System/Library/Fonts/STHeiti Medium.ttc'
F_BODY = '/System/Library/Fonts/Hiragino Sans GB.ttc'
W, H = 1280, 720
HBAR = 48
GAME_Y = 47          # page crop top (toolbar 47.25px)
GAME_H = 672         # 47..719
DARK = (14, 22, 32)
GOLD = (246, 205, 122)
WHITE = (245, 247, 250)
MUTED = (174, 188, 203)
ACCENT = (96, 176, 214)

def font(path, size):
    return ImageFont.truetype(path, size)

def fit_font(path, size, text, max_w):
    s = size
    while s > 9:
        f = font(path, s)
        if f.getlength(text) <= max_w:
            return f, s
        s -= 1
    return font(path, 9), 9

def draw_fit(d, xy, text, path, size, fill, max_w):
    f, s = fit_font(path, size, text, max_w)
    d.text(xy, text, font=f, fill=fill)
    return s

def new_game_canvas():
    return Image.new('RGB', (W, H), DARK)

def paste_game_from_page(im, dst=None):
    """crop full canvas (1280x672) from 1280x720 page frame; place under 48px title bar."""
    c = im.crop((0, GAME_Y, W, GAME_Y + GAME_H))
    if dst is None:
        dst = new_game_canvas()
    dst.paste(c, (0, HBAR))
    return dst

def header(dst, title, subtitle, progress, elapsed):
    d = ImageDraw.Draw(dst)
    d.rectangle((0, 0, W, HBAR - 1), fill=(12, 21, 31))
    draw_fit(d, (18, 4), title, F_TITLE, 20, WHITE, W - 260)
    draw_fit(d, (18, 27), subtitle, F_BODY, 13, MUTED, W - 240)
    tf = font(F_BODY, 13)
    ts = f"{int(elapsed//60):02d}:{elapsed%60:04.1f} / {int(TOTAL//60):02d}:{TOTAL%60:04.1f}"
    d.text((W - 16 - d.textlength(ts, font=tf), 10), ts, font=tf, fill=(151, 169, 187))
    # footer progress line
    d.rectangle((0, HBAR - 3, W, HBAR), fill=(31, 45, 59))
    d.rectangle((0, HBAR - 3, int(W * max(0, min(1, progress))), HBAR), fill=ACCENT)

def make_intro():
    im = Image.new('RGB', (W, H), DARK)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 12, H), fill=GOLD)
    d.text((66, 56), '小城有间店 · 当前 H5 主角移动诊断录屏', font=font(F_TITLE, 46), fill=WHITE)
    d.text((68, 126), '2026-12-25 · 供 GPT 架构师分析 · 当前实现原样录制（未改代码 / 未重新生成素材）', font=font(F_BODY, 21), fill=GOLD)
    d.line((68, 170, 1196, 170), fill=(58, 76, 94), width=2)
    items = [
        ('1 / 5', '八方向移动：空旷位置，每方向约 1.0s（同一位置起步；镜头固定）'),
        ('2 / 5', '连续输入：起步 → 停止 → 反向 → 八方向连续转弯（镜头固定）'),
        ('3 / 5', '同一段输入：镜头跟随（follow） vs 镜头固定（诊断冻结相机）'),
        ('4 / 5', '原地八方向行走动画循环（位置/镜头固定；仅切换真实图集帧）'),
        ('5 / 5', '主角 vs 顾客同屏行走（店内；真实备货 → 真实等待顾客到店）'),
    ]
    y = 200
    for tag, txt in items:
        d.text((68, y), tag, font=font(F_TITLE, 22), fill=GOLD)
        d.text((158, y + 1), txt, font=font(F_BODY, 19), fill=WHITE)
        y += 46
    # atlas thumb
    thumb = Image.open(os.path.join(EVID, 'attachments', 'player-sheet-coarse-annotated.png')).convert('RGB')
    th = 330; tw = int(thumb.width * th / thumb.height)
    thumb = thumb.resize((tw, th))
    im.paste(thumb, (870, 202))
    d.rectangle((868, 200, 870 + tw, 202 + th), outline=(98, 121, 141), width=2)
    d.text((870, 538), '附：当前实际使用主角图集（coarse 2px）', font=font(F_BODY, 14), fill=MUTED)
    d.text((870, 556), '384×360 · 8列×5行 · 48×72/格 · 原件未改', font=font(F_BODY, 14), fill=MUTED)
    d.line((68, 606, 1196, 606), fill=(58, 76, 94), width=2)
    notes = [
        '画面来源：Cocos Creator 3.8.8 H5 预览（http://127.0.0.1:7456）→ Chrome CDP Page.startScreencast 原始抓帧；各段 59.89–60.0 fps，成片 1280×720 @60fps H.264。',
        '裁切说明：录了完整 1280×720 页面；下方游戏区为完整 H5 canvas 1280×672（页顶 47px 预览调试条已裁去，改作标题条）。顶部标题条为后期标注，不改游戏内容。',
        '§4 局部放大是同一帧的 ×2.0 放大，会遮挡右侧部分场景/HUD；主角本体与完整 canvas 仍可见，方便看清 4 帧步态。§1/§2/§3-固定 为“镜头固定”诊断临时冻结相机；正常玩法中玩家移动会自动回 follow。',
        '§4 无移动输入、位置/镜头不动；§5 店内镜头跟随。动作全部由真实键盘事件（WASD）驱动；位置传送仅用于把各段摆到同一空旷起点，不改变任何逻辑。图集与业务代码均未修改。',
    ]
    yy = 608
    for line in notes:
        f, _ = fit_font(F_BODY, 13, line, 1150)
        d.text((68, yy), line, font=f, fill=MUTED)
        yy += 21
    return im

def make_outro():
    im = Image.new('RGB', (W, H), DARK)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 12, H), fill=GOLD)
    d.text((62, 30), '附 · 当前实际使用的主角完整 PNG 动画图集（未修改、未重新生成）', font=font(F_TITLE, 34), fill=WHITE)
    plate = Image.open(os.path.join(EVID, 'attachments', 'player-sheet-coarse-annotated.png')).convert('RGB')
    ph = 616
    pw = int(plate.width * ph / plate.height)
    plate = plate.resize((pw, ph))
    im.paste(plate, (38, 92))
    d.rectangle((38, 92, 38 + pw, 92 + ph), outline=(98, 121, 141), width=2)
    x = 38 + pw + 28
    y = 102
    lines = [
        ('当前实际使用', GOLD, 22, F_TITLE),
        ('默认 pixelStyle=coarse（2px 粗像素变体）', WHITE, 17, F_BODY),
        ('art/coarse/characters/player/sheet.png', WHITE, 16, F_BODY),
        ('384×360 RGBA · 8 列 × 5 行 · 48×72 / 格', MUTED, 16, F_BODY),
        ('', WHITE, 8, F_BODY),
        ('列 0→7：下、左下、左、左上、上、右上、右、右下', WHITE, 17, F_BODY),
        ('行 0：idle；行 1–4：行走 4 帧（contact / passing / contact / passing）', WHITE, 17, F_BODY),
        ('运行态：64px / 周期，4 帧 → 满速 192px/s 时约 12fps', WHITE, 17, F_BODY),
        ('', WHITE, 8, F_BODY),
        ('随片附件', GOLD, 20, F_TITLE),
        ('player-sheet-coarse-current.png  原图原件（sha256 01c11a19…，65,340 B）', MUTED, 15, F_BODY),
        ('player-sheet-detailed-source.png  detailed 原图对照（非当前默认）', MUTED, 15, F_BODY),
        ('player-sheet-coarse-annotated.png 本图（列/行/帧标注）', MUTED, 15, F_BODY),
        ('', WHITE, 8, F_BODY),
        ('说明：第 4 段原地动画使用这张真实图集的列 6/5/4/3/2/1/0/7', MUTED, 15, F_BODY),
        ('（即右、右上、上、左上、左、左下、下、右下），行 1→2→3→4', MUTED, 15, F_BODY),
        ('按 12fps 循环；这是诊断演示，不是游戏正常移动时的额外动画。', MUTED, 15, F_BODY),
    ]
    for text, fill, size, fp in lines:
        if text:
            f, _ = fit_font(fp, size, text, W - x - 30)
            d.text((x, y), text, font=f, fill=fill)
        y += size + 9
    return im

MAN = json.load(open(os.path.join(EVID, 'recording-manifest.json'), encoding='utf-8'))
TAKES = sorted(MAN['takes'], key=lambda t: t['section'])
assert len(TAKES) == 13, len(TAKES)
INTRO = 2.3
OUTRO = 2.8
TOTAL = INTRO + sum(t['durationSeconds'] for t in TAKES) + OUTRO

DIR8 = ['右', '右上', '上', '左上', '左', '左下', '下', '右下']
S2_MAP = [
    ('①', '① 起步：按右 → 加速到满速'),
    ('②', '② 松开右 → 减速、滑行至停止'),
    ('③', '③ 再次起步：按右 0.55s'),
    ('④', '④ 反向：松开右立即按左（无停顿）'),
    ('⑤', '⑤ 松开左 → 停止'),
    ('⑥', '⑥ 连续转弯：右→右上→上→左上→左→左下→下→右下→右（每段180ms，不松手）'),
]

def latest_event(events, t):
    cur = None
    for e in events:
        if e['t'] <= t + 1e-9:
            cur = e
        else:
            break
    return cur

def take_header(take, t):
    """返回 (title, subtitle)。t 为 take 内秒。"""
    sec = take['section']
    ev = latest_event(take['events'], t)
    if sec == 1:
        i = int(take['id'].split('-')[2])  # 1..8
        title = '1 / 5 · 八方向移动（空旷位置 · 镜头固定〔诊断冻结〕）'
        d = take['direction']
        if t < take['events'][0]['t']:
            sub = f'方向 {i}/8：{d} · 预备（同一空旷起点；每个方向各录一次）'
        elif t < take['events'][1]['t']:
            sub = f'方向 {i}/8：{d} · 按住约 1.0s（真实键盘）'
        else:
            sub = f'方向 {i}/8：{d} · 已松开 → 减速 / 滑行至停止'
        return title, sub
    if sec == 2:
        label = ev['label'] if ev else '静止'
        if label.startswith('⑥'):
            sub = '⑥ 连续转弯：右→右上→上→左上→左→左下→下→右下→右（每段 180ms，不松手直转）'
        elif label.startswith('转弯 · '):
            sub = '⑥ 连续转弯 → ' + label.split('· ')[1]
        else:
            for pref, txt in S2_MAP:
                if label.startswith(pref):
                    sub = txt.replace('（每段180ms，不松手）', '（每段 180ms）'); break
            else:
                sub = label
        return '2 / 5 · 起步 / 停止 / 反向 / 连续转弯（连续输入 · 镜头固定〔诊断冻结〕）', sub
    if sec == 3:
        follow = take['camera'] == 'follow'
        title = '3 / 5 · 镜头跟随（follow）· 同一段输入' if follow else '3 / 5 · 镜头固定（诊断冻结相机）· 同一段输入'
        label = ev['label'] if ev else '预备'
        if label.startswith('右'):
            sub = '按右 0.75s → 松开 0.35s；镜头沿死区/平滑跟随（或保持固定）'
        elif label.startswith('左'):
            sub = '按左 0.85s → 松开 0.40s；对比镜头中心是否移动'
        elif label.startswith('松开'):
            sub = (('松开 → 减速停止 · 镜头随动' if follow else '松开 → 减速停止 · 镜头保持固定'))
        else:
            sub = '同一段输入：右 0.75s → 停 0.35s → 左 0.85s → 停 0.40s（老街 1200,720）'
        return title, sub
    if sec == 4:
        el = t - take['atlasStartT']
        title = '4 / 5 · 主角固定原地 · 八方向行走动画循环（排除移动与镜头）'
        if el < 0:
            return title, '预备：主角停在原地不动，镜头固定（即将开始切换图集帧）'
        if el >= 8.0:
            return title, '结束：原地动画演示完毕（主角位置未变、镜头未动；非移动输入）'
        idx = min(7, int(el // 1.0)); f = int((el - idx * 1.0) * 12) % 4
        return title, f'方向 {idx+1}/8：{DIR8[idx]} · 仅切换真实图集帧（4帧循环 @12fps；64px/周期 = 满速192px/s）· 行走帧 {f+1}/4'
    if sec == 5:
        title = '5 / 5 · 主角 vs 顾客同屏行走（店内 · 镜头跟随）'
        label = ev['label'] if ev else '预备'
        if label.startswith('停'):
            sub = '主角松开按键 → 停；蓝发顾客（NPC）仍真实同屏行走/选购（真实备货后等待到店，无跳时）'
        elif label.startswith('松开'):
            sub = '主角松开按键 → 停；蓝发顾客（NPC）仍真实同屏行走/选购'
        else:
            sub = f'主角（“你”）真实按键：{label}；蓝发为顾客 NPC（收银台后为店员）· 真实等待顾客到店'
        return title, sub
    return '', ''

def compose_take_frame(take, t, page_im):
    base = paste_game_from_page(page_im)
    title, sub = take_header(take, t)
    # progress global
    elapsed = SEC_OFFSET[take['section']] + t
    header(base, title, sub, elapsed / TOTAL, elapsed)
    if take['section'] == 4 and hasattr(compose_take_frame, 'elapsed4'):
        pass
    if take['section'] == 4:
        el = t - take['atlasStartT']
        # PiP crop (page coords) around player at (480,260): box 548..732 x 352..562 at 2x
        pip = page_im.crop((548, 352, 732, 562)).resize((368, 420), Image.NEAREST)
        px, py = 852, 84
        base.paste(pip, (px, py))
        d = ImageDraw.Draw(base)
        d.rectangle((px - 2, py - 2, px + 368 + 1, py + 420 + 1), outline=GOLD, width=2)
        # caption band
        d.rectangle((px - 2, py + 420, px + 368 + 1, py + 466), fill=(12, 21, 31))
        if el < 0:
            cap = '局部放大 ×2.0 · 同一帧 · 预备（尚未开始）'
            badge = '原地不动'
        elif el >= 8.0:
            cap = '局部放大 ×2.0 · 同一帧 · 演示结束（位置未变）'
            badge = '方向 —'
        else:
            idx = min(7, int(el // 1.0)); f = int((el - idx * 1.0) * 12) % 4
            cap = f'局部放大 ×2.0 · 同一帧 · 行走帧 {f+1}/4'
            badge = f'方向：{DIR8[idx]}'
        d.rectangle((px + 2, py + 4, px + 2 + d.textlength(badge, font=font(F_TITLE, 17)) + 16, py + 30), fill=(12, 21, 31))
        d.text((px + 10, py + 6), badge, font=font(F_TITLE, 17), fill=GOLD)
        fcap, _ = fit_font(F_BODY, 13, cap, 352)
        d.text((px + 8, py + 432), cap, font=fcap, fill=WHITE)
    # cover preview toolbar strip is excluded; no other overlays
    return base

# compute offsets for progress (section start elapsed)
SEC_OFFSET = {}
acc = INTRO
for sec in range(1, 6):
    SEC_OFFSET[sec] = acc
    acc += sum(t['durationSeconds'] for t in TAKES if t['section'] == sec)

def write_static(im, n):
    os.makedirs(OUT, exist_ok=True)
    name = f'f-{write_static.i:05d}.jpg'
    im.save(os.path.join(OUT, name), quality=92, subsampling=1)
    write_static.i += 1

def main(preview_only=False):
    global write_static
    write_static.i = 0
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT, exist_ok=True)
    if preview_only:
        im_in = make_intro(); im_in.save('/tmp/motionvid/preview-intro.jpg', quality=92)
        im_out = make_outro(); im_out.save('/tmp/motionvid/preview-outro.jpg', quality=92)
        # preview 2 frames per section
        for sec, tid in [(1, '01-dir-4-左上'), (2, '02-start-stop-reverse-turn'), (3, '03-camera-follow'), (4, '04-inplace-eight-dir-atlas-animation'), (5, '05-player-vs-customers')]:
            take = next(t for t in TAKES if t['id'] == tid)
            for tsel in ([1.0, 2.7] if sec in (2,) else [2.55, 4.7] if sec == 4 else [0.8, 1.6]):
                frames = take['frames']; idx = 0
                target = take['firstFrameTs'] + tsel
                while idx + 1 < len(frames) and frames[idx + 1]['ts'] <= target: idx += 1
                page = Image.open(os.path.join(RAW, take['id'], frames[idx]['file'])).convert('RGB')
                img = compose_take_frame(take, tsel, page)
                img.save(f'/tmp/motionvid/preview-{sec}-{tsel:.1f}.jpg', quality=92)
        print('preview done; TOTAL', TOTAL); return
    # intro
    intro = make_intro()
    for _ in range(round(INTRO * 60)):
        write_static(intro, 0)
    # takes
    for take in TAKES:
        frames = take['frames']; n = round(take['durationSeconds'] * 60)
        idx = 0
        for k in range(n):
            t = k / 60.0
            target = take['firstFrameTs'] + t
            while idx + 1 < len(frames) and frames[idx + 1]['ts'] <= target + 1e-6:
                idx += 1
            page = Image.open(os.path.join(RAW, take['id'], frames[idx]['file'])).convert('RGB')
            img = compose_take_frame(take, t, page)
            write_static(img, 0)
        print(f'built {take["id"]}: {n} frames', flush=True)
    # outro
    outro = make_outro()
    for _ in range(round(OUTRO * 60)):
        write_static(outro, 0)
    print('TOTAL FRAMES', write_static.i, 'seconds', round(write_static.i / 60, 2), flush=True)

if __name__ == '__main__':
    main('--preview' in sys.argv)
