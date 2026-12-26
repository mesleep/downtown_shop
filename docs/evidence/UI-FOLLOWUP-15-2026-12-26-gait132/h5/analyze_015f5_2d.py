#!/usr/bin/env python3
"""TASK-015F-5: 120px/s / 14fps / 4-frame calibrated gait [2,4,6,8] 2D contact drift.
Same world-contact definition as analyze_015f2_2d.py, but cycle = rows [2,4,6,8] (4 frames).
Boundary = first sample of each contact row (left rows2,4; right rows6,8) per cycle.
FullRender = all trace samples during left rows2..4 and right rows6..8.
Reports all complete cycles and steady cycles (skip first cycle which includes acceleration startup).
"""
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TAG = os.environ.get('TAG', '015f5-8dir-final')
MANIFEST_DIR = os.environ.get('MANIFEST_DIR', HERE)
SEQ = [2, 4, 6, 8]
MOVE = {'right': (1, 0), 'down': (0, -1), 'up': (0, 1),
        'down_right': (math.sqrt(.5), -math.sqrt(.5)), 'down_left': (-math.sqrt(.5), -math.sqrt(.5)),
        'left': (-1, 0), 'up_left': (-math.sqrt(.5), math.sqrt(.5)), 'up_right': (math.sqrt(.5), math.sqrt(.5))}
FILES = {'01-right': 'right', '02-down_right': 'down_right', '03-down': 'down', '04-down_left': 'down_left',
         '05-left': 'left', '06-up_left': 'up_left', '07-up': 'up', '08-up_right': 'up_right'}


def span(pts, mv):
    mx, my = mv
    px, py = -my, mx
    al = [p[0] * mx + p[1] * my for p in pts]
    pe = [p[0] * px + p[1] * py for p in pts]
    md = max(math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) for i in range(len(pts)) for j in range(i + 1, len(pts)))
    return round(max(al) - min(al), 3), round(max(pe) - min(pe), 3), round(md, 3)


def agg(vals):
    if not vals: return {'n': 0, 'max': None, 'mean': None}
    return {'n': len(vals), 'max': round(max(vals), 3), 'mean': round(sum(vals) / len(vals), 3)}


def point(s, side, mv):
    rp = s['renderPosition']; p = s['footContact'].get(side + 'Contact')
    if not p: return None
    return (rp['x'] + p['x'] + 0.5 - 24, rp['y'] + 67 - p['y'])


def analyze(take):
    mv = MOVE[FILES[take['id']]]
    tr_all = take['trace']
    # most common moving column (single direction; discard teleport transient samples)
    cols = {}
    for s in tr_all:
        if s['animationMoving'] and s.get('footContact'):
            cols[s['animationColumn']] = cols.get(s['animationColumn'], 0) + 1
    mc = max(cols, key=cols.get) if cols else None
    tr = [s for s in tr_all if s['animationMoving'] and s.get('footContact') and s['animationColumn'] == mc]
    # first sample of each animation row (row changes only)
    ff = []; last = None
    for s in tr:
        if s['animationRow'] != last:
            ff.append(s); last = s['animationRow']
    chunks = []; i = 0
    while i + 4 <= len(ff):
        if [x['animationRow'] for x in ff[i:i + 4]] == SEQ:
            chunks.append(ff[i:i + 4]); i += 4
        else:
            i += 1
    idx = {id(s): k for k, s in enumerate(tr)}
    out = {'id': take['id'], 'fps': take['avgFps'], 'frames': take['frameCount'], 'durationSeconds': take['durationSeconds'],
           'rows': sorted(set(s['animationRow'] for s in tr)), 'cycles': len(chunks),
           'phaseAdvance': round((take.get('trace') or tr)[-1].get('animationPhaseCycles', 0) - (take.get('trace') or tr)[0].get('animationPhaseCycles', 0), 3)}
    allres = {}
    for side, rows in [('left', (2, 4)), ('right', (6, 8))]:
        B = []; F = []; det = []
        for ch in chunks:
            w = [point(s, side, mv) for s in ch if s['animationRow'] in rows]
            w = [p for p in w if p]
            if len(w) == 2:
                b = span(w, mv)
            else:
                b = None
            a = idx[id(ch[0])]; b_i = idx[id(ch[3])]
            ws = [point(s, side, mv) for s in tr[a:b_i + 1] if s['animationRow'] in rows]
            ws = [p for p in ws if p]
            f = span(ws, mv) if len(ws) >= 2 else None
            if b: B.append(b)
            if f: F.append(f)
            det.append({'boundary': b, 'fullRender': f})
        allres[side] = {'boundaryAll': {'along': agg([x[0] for x in B]), 'perp': agg([x[1] for x in B]), 'full2d': agg([x[2] for x in B])},
                        'fullAll': {'along': agg([x[0] for x in F]), 'perp': agg([x[1] for x in F]), 'full2d': agg([x[2] for x in F])},
                        'boundarySteady': {'along': agg([x[0] for x in B[1:]]), 'perp': agg([x[1] for x in B[1:]]), 'full2d': agg([x[2] for x in B[1:]])},
                        'fullSteady': {'along': agg([x[0] for x in F[1:]]), 'perp': agg([x[1] for x in F[1:]]), 'full2d': agg([x[2] for x in F[1:]])},
                        'perCycle': det}
    out['sides'] = allres
    return out


def main():
    m = json.load(open(os.path.join(MANIFEST_DIR, f'{TAG}-manifest.json')))
    summary = {'tag': TAG, 'protocol': 'TASK-015F-5 4-frame cycle [2,4,6,8] @14fps/120px/s; boundary rows: L 2->4, R 6->8; full rows L 2..4, R 6..8; steady skips first acceleration cycle',
               'productionConfig': m.get('productionConfig'), 'takes': [analyze(t) for t in m['takes']]}
    json.dump(summary, open(os.path.join(MANIFEST_DIR, f'{TAG}-2d-summary.json'), 'w'), ensure_ascii=False, indent=1)
    print('dir  | steady boundary A/P/2D | steady full A/P/2D | all boundary 2D | all full 2D | cycles | fps')
    for t in summary['takes']:
        L = t['sides']['left']; R = t['sides']['right']
        def mx(d, k): return max(v for v in (d['left'][k]['max'], d['right'][k]['max']) if v is not None)
        print(f"{t['id'].split('-',1)[1]:11s} b {mx(L,'boundarySteady') if False else max(L['boundarySteady']['along']['max'],R['boundarySteady']['along']['max']):5.2f}/{max(L['boundarySteady']['perp']['max'],R['boundarySteady']['perp']['max']):4.2f}/{max(L['boundarySteady']['full2d']['max'],R['boundarySteady']['full2d']['max']):5.2f} | "
              f"{max(L['fullSteady']['along']['max'],R['fullSteady']['along']['max']):5.2f}/{max(L['fullSteady']['perp']['max'],R['fullSteady']['perp']['max']):4.2f}/{max(L['fullSteady']['full2d']['max'],R['fullSteady']['full2d']['max']):5.2f} | "
              f"{max(L['boundaryAll']['full2d']['max'],R['boundaryAll']['full2d']['max']):5.2f} | {max(L['fullAll']['full2d']['max'],R['fullAll']['full2d']['max']):5.2f} | {t['cycles']} | {t['fps']:.2f}")


if __name__ == '__main__':
    main()
