#!/usr/bin/env python3
"""TASK-015F-8: add natural left-right head sway to four diagonal columns on the existing
eight-direction player sheet, without touching body/legs/feet or any cardinal column.

- Source diagonals: col5 up_right and col7 down_right. Their heads were near-static
  across walk rows (before: head-region y<32 variation ~2.7-7.3 mean diff; cardinals ~12-13.5).
- For rows1..8, translate the head region (y<34) horizontally with a gentle 8-frame sway
  dx = [0,+1,+2,+1,0,-1,-2,-1]; dy=0. Cut at y34 avoids the collar/shoulder line (clean seam).
- Rebuild mirror columns exactly like TASK-015F-3: col1 down_left = mirror(col7)+phase offset4;
  col3 up_left = mirror(col5)+phase offset4. Then regenerate coarse sheet (same coarse_from_detail).
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
EVID = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(HERE, '../../../..'))
AS = os.path.join(ROOT, 'art-source/pixel-v2/015f3')
DETAILED = os.path.join(AS, 'player-015f3-8dir-384x648-detailed.png')
COARSE = os.path.join(AS, 'player-015f3-8dir-384x648-coarse.png')
ASSET_DETAILED = os.path.join(ROOT, 'assets/resources/art/characters/player/sheet.png')
ASSET_COARSE = os.path.join(ROOT, 'assets/resources/art/coarse/characters/player/sheet.png')
CUT = 34
DX = [0, 1, 2, 1, 0, -1, -2, -1]
ORDER = [5, 6, 7, 8, 1, 2, 3, 4]


def shift_mirror(cells):
    out = [cells[0].transpose(Image.Transpose.FLIP_LEFT_RIGHT)]
    for r in ORDER:
        out.append(cells[r].transpose(Image.Transpose.FLIP_LEFT_RIGHT))
    return out


def coarse_from_detail(img):
    a = np.array(img).astype(np.float32); al = a[:, :, 3:4] / 255.0
    pm = np.concatenate([a[:, :, :3] * al, a[:, :, 3:4]], 2)
    small = Image.fromarray(np.clip(pm + 0.5, 0, 255).astype(np.uint8), 'RGBA').resize((192, 324), Image.Resampling.BOX)
    sm = np.array(small).astype(np.float32); sa = sm[:, :, 3:4] / 255.0
    srgb = np.where(sa > 1e-6, sm[:, :, :3] / np.maximum(sa, 1e-6), 0)
    sm = np.concatenate([np.clip(srgb, 0, 255), sm[:, :, 3:4]], 2).astype(np.uint8)
    return Image.fromarray(sm, 'RGBA').resize((384, 648), Image.Resampling.NEAREST)


def cells_of(img, col):
    return [img.crop((col * 48, r * 72, (col + 1) * 48, (r + 1) * 72)).convert('RGBA') for r in range(9)]


def sway_head(cell, dx):
    a = np.array(cell); head = a[:CUT].copy(); out = np.zeros_like(a); out[CUT:] = a[CUT:]
    ys, xs = np.where(head[:, :, 3] > 0)
    nx = xs + dx
    valid = (nx >= 0) & (nx < 48)
    out[ys[valid], nx[valid]] = head[ys[valid], xs[valid]]
    return Image.fromarray(out, 'RGBA')


def main():
    im = Image.open(DETAILED).convert('RGBA')
    cols = {c: cells_of(im, c) for c in range(8)}
    before = im.copy()
    # apply sway to true diagonal sources (up_right=5, down_right=7)
    for c in (5, 7):
        for r in range(1, 9):
            cols[c][r] = sway_head(cols[c][r], DX[r - 1])
    # rebuild mirrors exactly as final 015F-3 sheet
    cols[1] = shift_mirror(cols[7])  # down_left
    cols[3] = shift_mirror(cols[5])  # up_left
    out = Image.new('RGBA', (384, 648), (0, 0, 0, 0))
    for c in range(8):
        for r in range(9):
            out.alpha_composite(cols[c][r], (c * 48, r * 72))
    out.save(DETAILED)
    coarse = coarse_from_detail(out)
    coarse.save(COARSE)
    out.save(ASSET_DETAILED)
    coarse.save(ASSET_COARSE)
    # before/after head strips (down_right, up_right) for quick review
    S = 4; W = 2 * (36 * S + 8) + 8; H = 9 * (42 * S + 8) + 8
    for ci, name in ((7, 'down_right'), (5, 'up_right')):
        ba = Image.new('RGB', (W, H), (22, 28, 36))
        for r in range(9):
            for k, img in enumerate((before, out)):
                c = img.crop((ci * 48 + 6, r * 72, ci * 48 + 42, r * 72 + 42)).resize((36 * S, 42 * S), Image.Resampling.NEAREST)
                ba.paste(c, (8 + k * (36 * S + 8), 8 + r * (42 * S + 8)), c)
        ba.save(os.path.join(EVID, 'attachments', f'015f8-headsway-{name}-before-after.jpg'), quality=94)
    # full contact sheet
    full = Image.new('RGB', (8 * (48 * 2 + 6) + 6, 9 * (72 * 2 + 6) + 6), (22, 28, 36))
    for c in range(8):
        for r in range(9):
            cell = out.crop((c * 48, r * 72, (c + 1) * 48, (r + 1) * 72)).resize((96, 144), Image.Resampling.NEAREST)
            full.paste(cell, (6 + c * 102, 6 + r * 150), cell)
    full.save(os.path.join(EVID, 'attachments', '015f8-8dir-headsway-sheet-x2.jpg'), quality=93)
    print('diag head sway applied', out.size)


if __name__ == '__main__':
    main()
