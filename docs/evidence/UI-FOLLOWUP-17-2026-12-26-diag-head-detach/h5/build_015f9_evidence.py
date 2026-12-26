#!/usr/bin/env python3
"""TASK-015F-9A / UI-FOLLOWUP-17 — build diagnostic videos, contact sheets & manifest from raw H5 recording.

Input: h5/015f9-<TAG>-manifest.json + h5/traces/015f9-<TAG>-<take>-trace.json + raw screencast frames in
       /tmp/diag17/run-015f9-<TAG>/takes/<take>/frames (f-00000.jpg ... actual H5 60fps screencast JPEGs).
Output (repo EVID):
  015f9-current-diag-full.mp4          1280x720@60 real recorded full frames of the continuous diagonal take (no overlays).
  015f9-current-diag-closeup.mp4       720x720@60 = fixed 240x240 crop around the player (normal follow camera keeps the
                                       character within dead-zone+lag) enlarged 3x nearest; 3x1.0s cardinal right/down/left
                                       control at the START, then the whole diagonal take. No text/lines/circles added.
  015f9-cardinal-reference-closeup.mp4 same crop/zoom, cardinal right->down->left->up only.
  015f9-diag-contact-strip.jpg         4 diagonal rows x 8 recorded gait frames (rows 1..8), crop 240x240 enlarged 3x,
                                       labels only in margins.
  attachments/                         original-scale and enlarged 8-frame sheets, per-direction enlargements, native
                                       48x72 sheet, cardinal reference sheet.
  frames/<direction>/gait-01..08-orig.jpg + -x3.jpg  selected actual recorded keyframes (original 1280x720 frame + crop x3).
  015f9-manifest.json                  merged manifest (productionConfig, takes, per-run stats, keyframes, videos, probe).
Run with bundled python: /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3
"""
import argparse, bisect, copy, json, math, os, shutil, subprocess, sys, time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
EVID = HERE.parent
REPO = EVID.parents[2]
PY = sys.executable
ENCODE = '/tmp/vidtest/encode'
PROBE = '/tmp/vidtest/probe'
FPS = 60
CROP = (520, 208, 760, 448)       # 240x240 native screen region, fixed for all takes
CROP_W = CROP[2] - CROP[0]
CROP_H = CROP[3] - CROP[1]
SCALE = 3
OUT_SIZE = (CROP_W * SCALE, CROP_H * SCALE)  # 720x720
COL = {'down': 0, 'down_left': 1, 'left': 2, 'up_left': 3, 'up': 4, 'up_right': 5, 'right': 6, 'down_right': 7}
DIAG_ORDER = ['down_right', 'up_right', 'up_left', 'down_left']
CARDINAL_ORDER = ['right', 'down', 'left', 'up']
FONT_BOLD = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
FONT_REG = '/System/Library/Fonts/Supplemental/Arial.ttf'
BG = (18, 21, 26)
PANEL = (30, 36, 44)
TXT = (242, 233, 216)
ACCENT = (232, 178, 90)
DIM = (158, 174, 190)


def font(size, bold=False):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)
    except Exception:
        return ImageFont.load_default()


def load_take(tag):
    mpath = HERE / f'015f9-{tag}-manifest.json'
    m = json.loads(mpath.read_text())
    takes = {t['id']: t for t in m['takes']}
    traces = {}
    for tid, t in takes.items():
        traces[tid] = json.loads((EVID / t['traceFile']).read_text())
    rawdir = Path(f'/tmp/diag17/run-015f9-{tag}/takes')
    return m, takes, traces, rawdir


def samples_of(trace):
    return [s for s in trace if isinstance(s, dict) and 'ts' in s and 'pos' in s]


def ev(take, label):
    for e in take['events']:
        if e['label'] == label:
            return e['t']
    raise KeyError(label)


def nearest_sample(samps, ts):
    tss = [s['ts'] for s in samps]
    i = bisect.bisect_left(tss, ts)
    cand = [j for j in (i - 1, i) if 0 <= j < len(samps)]
    return min((samps[j] for j in cand), key=lambda s: abs(s['ts'] - ts))


def row_runs(samps, e0, e1, col):
    """Contiguous trace row runs inside [e0,e1] where moving and direction column == col."""
    seg = [s for s in samps if e0 - 0.004 <= s['ts'] <= e1 + 0.012 and s['moving'] and s['row'] and s['row'] > 0 and s['col'] == col]
    runs = []
    for s in seg:
        if runs and runs[-1]['row'] == s['row']:
            runs[-1]['t1'] = s['ts']
            runs[-1]['n'] += 1
        else:
            runs.append({'row': s['row'], 't0': s['ts'], 't1': s['ts'], 'n': 1})
    return runs


def pick_cycle(runs):
    """Choose the complete rows 1..8 cycle with the best (largest minimum row duration) quality."""
    cycles = []
    for i in range(len(runs) - 7):
        seq = runs[i:i + 8]
        if [r['row'] for r in seq] == list(range(1, 9)):
            durs = [r['t1'] - r['t0'] for r in seq]
            cycles.append({'runs': seq, 'minDur': min(durs), 'total': sum(durs), 'index': len(cycles)})
    if not cycles:
        return None, runs
    cycles.sort(key=lambda c: (round(c['minDur'], 3), c['total']), reverse=True)
    return cycles[0], runs


def select_keyframes(take, samps, rawdir, e0, e1, col, direction):
    runs = row_runs(samps, e0, e1, col)
    cycle, allruns = pick_cycle(runs)
    if cycle is None:
        raise RuntimeError(f'{take["id"]} {direction}: no complete rows1..8 cycle; row runs={[(r["row"], round(r["t0"]-e0,3), round(r["t1"]-e0,3)) for r in runs]}')
    selected = []
    for r in cycle['runs']:
        row = r['row']
        lo, hi = r['t0'] + 0.020, r['t1'] - 0.020
        cands = [f for f in take['frames'] if lo <= f['ts'] <= hi]
        mid = (r['t0'] + r['t1']) / 2
        cands.sort(key=lambda f: abs(f['ts'] - mid))
        chosen = None
        for f in cands:
            ns = nearest_sample(samps, f['ts'])
            if ns['row'] == row and ns['col'] == col and ns['moving']:
                chosen = (f, ns)
                break
        if chosen is None:
            raise RuntimeError(f'{take["id"]} {direction}: no frame inside row {row} [{r["t0"]:.3f},{r["t1"]:.3f}] with matching trace')
        f, ns = chosen
        path = rawdir / take['id'] / 'frames' / f['file']
        selected.append({
            'gaitRow': row, 'frameFile': f['file'], 'frameTs': f['ts'], 'rawPath': str(path),
            'rowTraceStartTs': round(r['t0'], 4), 'rowTraceEndTs': round(r['t1'], 4),
            'rowTraceDurationMs': round((r['t1'] - r['t0']) * 1000, 1),
            'centerMarginMs': round(min(f['ts'] - r['t0'], r['t1'] - f['ts']) * 1000, 1),
            'traceAtFrame': {'row': ns['row'], 'col': ns['col'], 'moving': ns['moving'], 'facing': ns['facing'],
                             'pos': {k: round(v, 2) for k, v in ns['pos'].items()},
                             'screenOffset': {'x': round(ns['render']['x'] - ns['cam']['x'], 2), 'y': round(ns['render']['y'] - ns['cam']['y'], 2)}},
        })
    assert [k['gaitRow'] for k in selected] == list(range(1, 9))
    assert len({k['frameTs'] for k in selected}) == 8
    return selected, len(runs), len([1 for i in range(len(allruns) - 7) if [r['row'] for r in allruns[i:i + 8]] == list(range(1, 9))])


def run_stats(take, samps, e0, e1, col, direction, keys):
    win = [s for s in samps if e0 - 0.004 <= s['ts'] <= e1 + 0.012]
    steady = [s for s in win if s['moving'] and s['col'] == col and s['row'] and s['row'] > 0 and e0 + 0.24 <= s['ts'] <= e1 - 0.04]
    speed = axis = None
    disp = None
    if len(steady) >= 2:
        a, b = steady[0], steady[-1]
        dt = b['ts'] - a['ts']
        dx, dy = b['pos']['x'] - a['pos']['x'], b['pos']['y'] - a['pos']['y']
        speed = math.hypot(dx, dy) / dt
        axis = {k: v for k, v in (('x', dx / dt), ('y', dy / dt))}
        disp = {'x': round(dx, 2), 'y': round(dy, 2), 'distance': round(math.hypot(dx, dy), 2), 'durationSeconds': round(dt, 3)}
    return {
        'direction': direction, 'expectedColumn': col, 'keys': keys,
        'keysDownTs': round(e0, 4), 'keysUpTs': round(e1, 4), 'keyHoldMs': round((e1 - e0) * 1000, 1),
        'steadySpeedPxPerSec': None if speed is None else round(speed, 2),
        'steadyAxisSpeed': None if axis is None else {k: round(v, 2) for k, v in axis.items()},
        'steadyDisplacement': disp,
        'blockedSamplesInWindow': sum(1 for s in win if s['blocked']),
        'colsObservedInWindow': sorted({s['col'] for s in win if s['moving'] and s['col'] is not None}),
        'rowsObservedInWindow': sorted({s['row'] for s in win if s['row'] is not None}),
    }


def cadence_stats(all_samps_by_take, run_specs):
    intervals_ms = []
    cycle_periods_ms = []
    for tid, samps in all_samps_by_take.items():
        for (label, direction, col, kd, ku, primary) in run_specs[tid]:
            if not primary:
                continue
            e0, e1 = ev(all_samps_by_take[tid]['__take'], kd), ev(all_samps_by_take[tid]['__take'], ku)
            runs = row_runs(samps, e0, e1, col)
            starts = [(r['row'], r['t0']) for r in runs if r['n'] >= 3]
            for (r1, t1), (r2, t2) in zip(starts, starts[1:]):
                dt = (t2 - t1) * 1000
                if r2 == (r1 % 8) + 1 and 50 <= dt <= 160:
                    intervals_ms.append(dt)
            row1s = [t for r, t in starts if r == 1]
            for a, b in zip(row1s, row1s[1:]):
                dt = (b - a) * 1000
                if 600 <= dt <= 1000:
                    cycle_periods_ms.append(dt)
    def agg(vals):
        if not vals:
            return None
        s = sorted(vals)
        return {'n': len(vals), 'mean': round(sum(vals) / len(vals), 2), 'median': round(s[len(s) // 2], 2), 'min': round(s[0], 2), 'max': round(s[-1], 2)}
    ia = agg(intervals_ms)
    cp = agg(cycle_periods_ms)
    return {
        'source': 'in-page 4ms trace of getPlayerMotionDebugState().animationRow during primary runs; interval = first sample ts of row r+1 minus first sample ts of row r (same direction column, moving)',
        'rowChangeIntervalsMs': ia,
        'observedGaitFps': None if not ia else round(1000.0 / ia['mean'], 3),
        'cyclePeriodSeconds': None if not cp else {'n': cp['n'], 'mean': round(cp['mean'] / 1000, 4), 'median': round(cp['median'] / 1000, 4), 'min': round(cp['min'] / 1000, 4), 'max': round(cp['max'] / 1000, 4)},
        'observedSwingCyclesPerSecond': None if not cp else round(1000.0 / cp['mean'], 3),
        'observedStepsPerSecond': None if not cp else round(2000.0 / cp['mean'], 3),
    }


def crop_containment(all_samps):
    min_left = min_right = min_top = min_bottom = 1e9
    worst = {}
    for s in all_samps:
        offx = s['render']['x'] - s['cam']['x']
        offy = s['render']['y'] - s['cam']['y']
        ax, ay = 640 + offx, 360 - offy
        left = ax - 24 - 2      # sprite 48 wide + diagonal head sway up to ±2px
        right = ax + 24 + 2
        top = ay - 68 - 2       # sprite covers anchor-4..anchor+68; head sway is horizontal only
        bottom = ay + 4 + 2     # +2 shadow allowance
        # margin = free space between sprite bbox and crop edge (must stay positive)
        m = {'left': left - CROP[0], 'right': CROP[2] - right, 'top': top - CROP[1], 'bottom': CROP[3] - bottom}
        cur = {'left': min_left, 'right': min_right, 'top': min_top, 'bottom': min_bottom}
        for k, v in m.items():
            if v < cur[k]:
                if k == 'left': min_left = v
                elif k == 'right': min_right = v
                elif k == 'top': min_top = v
                else: min_bottom = v
                worst[k] = {'ts': round(s['ts'], 3), 'offx': round(offx, 2), 'offy': round(offy, 2)}
    return {'cropX': CROP[0], 'cropY': CROP[1], 'cropWidth': CROP_W, 'cropHeight': CROP_H, 'scale': SCALE, 'resample': 'nearest', 'outputSize': list(OUT_SIZE),
            'tracking': 'fixed screen-space crop; normal follow camera (dead-zone 96x64 + 80ms half-life smoothing) bounds player screen offset; no per-frame tracking needed',
            'spriteExtentsAssumption': 'sprite 48x72 at anchor(-24..+24, top=anchorScreenY-68, bottom=anchorScreenY+4) + diagonal head sway ±2px + 2px shadow allowance',
            'minMarginPx': {'left': round(min_left, 2), 'right': round(min_right, 2), 'top': round(min_top, 2), 'bottom': round(min_bottom, 2)},
            'worstSamples': worst}


# ------------------------- image helpers -------------------------
def load_crop3(raw_path):
    im = Image.open(raw_path).convert('RGB')
    assert im.size == (1280, 720), f'unexpected frame size {im.size} for {raw_path}'
    return im.crop(CROP).resize(OUT_SIZE, Image.NEAREST)


def load_crop1(raw_path):
    im = Image.open(raw_path).convert('RGB')
    return im.crop(CROP)


def draw_text(draw, xy, text, f, fill=TXT, anchor='la'):
    draw.text(xy, text, font=f, fill=fill, anchor=anchor)


def compose_contact_sheet(rows, out_path, cell=720, crop_paths_native=None, title='', subtitle='', row_label_w=240,
                          col_gap=10, row_gap=14, margin=26, title_h=62, header_h=42):
    """rows: [(label, sublabel, [8 PIL images cell x cell])]"""
    nrows, ncols = len(rows), 8
    W = margin + row_label_w + ncols * cell + (ncols - 1) * col_gap + margin
    H = margin + title_h + header_h + nrows * cell + (nrows - 1) * row_gap + margin
    sheet = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(sheet)
    f_title = font(30, True)
    f_sub = font(17)
    f_head = font(20, True)
    f_label = font(34, True)
    f_sub2 = font(19)
    draw_text(d, (margin, margin - 2), title, f_title, TXT)
    if subtitle:
        draw_text(d, (margin, margin + 38), subtitle, f_sub, DIM)
    x0 = margin + row_label_w
    y_grid = margin + title_h + header_h
    for c in range(ncols):
        cx = x0 + c * (cell + col_gap) + cell // 2
        draw_text(d, (cx, y_grid - 26), f'frame {c + 1}  ·  gait row {c + 1}', f_head, ACCENT, anchor='mm')
    for ri, (label, sublabel, imgs) in enumerate(rows):
        y = y_grid + ri * (cell + row_gap)
        # row label block, vertically centered
        lx = margin + 6
        draw_text(d, (lx, y + cell // 2 - 26), label, f_label, TXT)
        draw_text(d, (lx, y + cell // 2 + 22), sublabel, f_sub2, DIM)
        for ci, im in enumerate(imgs):
            assert im.size == (cell, cell), (label, ci, im.size)
            x = x0 + ci * (cell + col_gap)
            sheet.paste(im, (x, y))
            d.rectangle([x - 1, y - 1, x + cell, y + cell], outline=(52, 62, 74), width=1)
    sheet.save(out_path, quality=91, subsampling=0, optimize=True)
    return W, H


def compose_grid(title, images, labels, out_path, cols=4, cell=720, scale_note='', margin=26, title_h=76, header_h=34, gap=12):
    n = len(images)
    nrows = math.ceil(n / cols)
    W = margin * 2 + cols * cell + (cols - 1) * gap
    H = margin + title_h + header_h + nrows * cell + (nrows - 1) * gap + margin
    sheet = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(sheet)
    draw_text(d, (margin, margin - 2), title, font(30, True), TXT)
    if scale_note:
        draw_text(d, (margin, margin + 38), scale_note, font(17), DIM)
    x0 = margin
    y0 = margin + title_h + header_h
    for i, (im, lab) in enumerate(zip(images, labels)):
        r, c = divmod(i, cols)
        x = x0 + c * (cell + gap)
        y = y0 + r * (cell + gap)
        cx = x + cell // 2
        draw_text(d, (cx, y - 20), lab, font(20, True), ACCENT, anchor='mm')
        sheet.paste(im, (x, y))
        d.rectangle([x - 1, y - 1, x + cell, y + cell], outline=(52, 62, 74), width=1)
    sheet.save(out_path, quality=91, subsampling=0, optimize=True)
    return W, H


def native_sprite_crop(raw_path, frame_ts, samps, out_size=(192, 288)):
    im = Image.open(raw_path).convert('RGB')
    ns = nearest_sample(samps, frame_ts)
    offx = ns['render']['x'] - ns['cam']['x']
    offy = ns['render']['y'] - ns['cam']['y']
    ax, ay = round(640 + offx), round(360 - offy)
    box = (ax - 24, ay - 68, ax + 24, ay + 4)
    c = im.crop(box)
    return c.resize(out_size, Image.NEAREST)


def run_cmd(cmd, timeout=600):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return r.returncode, (r.stdout + r.stderr).strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tag', default='run2')
    ap.add_argument('--analyze-only', action='store_true')
    args = ap.parse_args()
    tag = args.tag
    m, takes, traces, rawdir = load_take(tag)
    build = Path(f'/tmp/diag17/build-{tag}')
    if not args.analyze_only:
        shutil.rmtree(build, ignore_errors=True)
    build.mkdir(parents=True, exist_ok=True)
    samps = {tid: samples_of(traces[tid]) for tid in takes}
    take_by_id = takes

    RUNS = {
        'diagonal': [
            ('DR', 'down_right', COL['down_right'], 'DR-keysdown', 'DR-keysup', ['KeyD', 'KeyS'], True),
            ('UL1', 'up_left', COL['up_left'], 'UL1-keysdown', 'UL1-keysup', ['KeyW', 'KeyA'], True),
            ('DLshift', 'down_left', COL['down_left'], 'DLshift-keysdown', 'DLshift-keysup', ['KeyS', 'KeyA'], False),
            ('UR', 'up_right', COL['up_right'], 'UR-keysdown', 'UR-keysup', ['KeyW', 'KeyD'], True),
            ('DL1', 'down_left', COL['down_left'], 'DL1-keysdown', 'DL1-keysup', ['KeyS', 'KeyA'], True),
            ('DR2', 'down_right', COL['down_right'], 'DR2-keysdown', 'DR2-keysup', ['KeyD', 'KeyS'], True),
            ('UL2', 'up_left', COL['up_left'], 'UL2-keysdown', 'UL2-keysup', ['KeyW', 'KeyA'], True),
        ],
        'cardinal': [
            ('right_run', 'right', COL['right'], 'right-keysdown', 'right-keysup', ['KeyD'], True),
            ('down_run', 'down', COL['down'], 'down-keysdown', 'down-keysup', ['KeyS'], True),
            ('left_run', 'left', COL['left'], 'left-keysdown', 'left-keysup', ['KeyA'], True),
            ('up_run', 'up', COL['up'], 'up-keysdown', 'up-keysup', ['KeyW'], True),
        ],
    }

    print('== run stats ==')
    merged_takes = []
    for tid in ['cardinal', 'diagonal']:
        t = takes[tid]
        trace = traces[tid]
        S = samples_of(trace)
        runs_out = []
        for (label, direction, col, kd, ku, keys, primary) in RUNS[tid]:
            st = run_stats(t, S, ev(t, kd), ev(t, ku), col, direction, keys)
            st['runId'] = label
            st['primaryForDirection'] = primary
            runs_out.append(st)
            print(f"{tid:9s} {label:9s} {direction:11s} speed={st['steadySpeedPxPerSec']} axis={st['steadyAxisSpeed']} disp={st['steadyDisplacement']} hold={st['keyHoldMs']}ms blocked={st['blockedSamplesInWindow']} cols={st['colsObservedInWindow']}")
        tw = copy.deepcopy(t)
        tw['events'] = [{'label': e['label'], 't': e['t'], 'tFromFirstFrame': round(e['t'] - t['firstFrameTs'], 3)} for e in t['events']]
        tw['runs'] = runs_out
        merged_takes.append(tw)

    # cadence
    def cad_for(tid):
        S = samples_of(traces[tid])
        t = takes[tid]
        intervals, cycles = [], []
        for (label, direction, col, kd, ku, keys, primary) in RUNS[tid]:
            if not primary:
                continue
            e0, e1 = ev(t, kd), ev(t, ku)
            rr = row_runs(S, e0, e1, col)
            starts = [(r['row'], r['t0']) for r in rr if r['n'] >= 3]
            for (r1, t1), (r2, t2) in zip(starts, starts[1:]):
                dt = (t2 - t1) * 1000
                if r2 == (r1 % 8) + 1 and 50 <= dt <= 160:
                    intervals.append(dt)
            row1s = [ts for r, ts in starts if r == 1]
            for a, b in zip(row1s, row1s[1:]):
                dt = (b - a) * 1000
                if 600 <= dt <= 1000:
                    cycles.append(dt)
        def agg(v):
            s = sorted(v)
            return {'n': len(v), 'mean': round(sum(v) / len(v), 2), 'median': round(s[len(s) // 2], 2), 'min': round(s[0], 2), 'max': round(s[-1], 2)}
        ia, cp = agg(intervals), agg(cycles)
        return {
            'nRowIntervals': ia['n'], 'rowChangeIntervalMs': ia,
            'observedGaitFps': round(1000 / ia['mean'], 3),
            'nCycles': cp['n'], 'cyclePeriodMs': cp,
            'observedSwingCyclesPerSecond': round(1000 / cp['mean'], 3),
            'observedStepsPerSecond': round(2000 / cp['mean'], 3),
        }
    cad = {'cardinal': cad_for('cardinal'), 'diagonal': cad_for('diagonal')}
    print('== cadence ==', json.dumps(cad, ensure_ascii=False))

    # keyframes
    print('== keyframes ==')
    kf = {}
    for tid, order in (('cardinal', CARDINAL_ORDER), ('diagonal', DIAG_ORDER)):
        kf[tid] = {}
        for direction in order:
            spec = next(r for r in RUNS[tid] if r[1] == direction and r[6])
            label, _, col, kd, ku, keys, _ = spec
            e0, e1 = ev(takes[tid], kd), ev(takes[tid], ku)
            sel, nruns, ncycles = select_keyframes(takes[tid], samps[tid], rawdir, e0, e1, col, direction)
            kf[tid][direction] = {'runId': label, 'column': col, 'keys': keys, 'windowTs': [round(e0, 4), round(e1, 4)],
                                  'windowFromFirstFrame': [round(e0 - takes[tid]['firstFrameTs'], 3), round(e1 - takes[tid]['firstFrameTs'], 3)],
                                  'rowRunsInWindow': nruns, 'completeCyclesInWindow': ncycles, 'frames': sel}
            print(f"{tid:9s} {direction:11s} run={label:9s} frames={[k['frameFile'] for k in sel]} marginsMs={[k['centerMarginMs'] for k in sel]}")

    if args.analyze_only:
        print('analyze-only OK')
        return

    # ---------------- videos ----------------
    reuse = os.environ.get('REUSE') == '1'
    full_dir = build / 'full'
    diag_close_dir = build / 'diag_closeup'
    card_dir = build / 'cardinal_closeup'
    for d in (full_dir, diag_close_dir, card_dir):
        d.mkdir(parents=True, exist_ok=True)
    diag_take = takes['diagonal']
    card_take = takes['cardinal']
    pre_count = 0
    if reuse and all((EVID / f).exists() for f in ('015f9-current-diag-full.mp4', '015f9-current-diag-closeup.mp4', '015f9-cardinal-reference-closeup.mp4')) and (diag_close_dir / 'f-01018.png').exists():
        print('REUSE=1: keeping already cropped frames and encoded mp4s')
        seq = len(list(diag_close_dir.glob('f-*.png')))
        pre_count = seq - len(diag_take['frames'])
        # rebuild preamble metadata (for manifest)
        pre_selected = []
        for direction, kd in [('right', 'right-keysdown'), ('down', 'down-keysdown'), ('left', 'left-keysdown')]:
            t0 = ev(takes['cardinal'], kd) + 0.28
            t1 = t0 + 1.0
            fr = [f for f in takes['cardinal']['frames'] if t0 <= f['ts'] <= t1]
            pre_selected.append({'direction': direction, 'tStart': round(t0, 4), 'tEnd': round(t1, 4), 'frames': fr})
    else:
        reuse = False

    if not reuse:
        # 1) full: real recorded 1280x720 frames of whole diagonal take, in order
        for i, f in enumerate(diag_take['frames']):
            shutil.copy2(rawdir / 'diagonal' / 'frames' / f['file'], full_dir / f'f-{i:05d}.jpg')

        # 2) diag closeup preamble: cardinal right/down/left, 1.0s each from steady movement, cropped x3
        preamble_specs = [('right', 'right-keysdown'), ('down', 'down-keysdown'), ('left', 'left-keysdown')]
        pre_selected = []
        for direction, kd in preamble_specs:
            t0 = ev(takes['cardinal'], kd) + 0.28
            t1 = t0 + 1.0
            fr = [f for f in takes['cardinal']['frames'] if t0 <= f['ts'] <= t1]
            pre_selected.append({'direction': direction, 'tStart': round(t0, 4), 'tEnd': round(t1, 4), 'frames': fr})
            print('preamble', direction, 'frames', len(fr), 'span', round(fr[-1]['ts'] - fr[0]['ts'], 3))
        seq = 0
        diag_close_frames = []
        for grp in pre_selected:
            for f in grp['frames']:
                im = load_crop3(rawdir / 'cardinal' / 'frames' / f['file'])
                im.save(diag_close_dir / f'f-{seq:05d}.png')
                diag_close_frames.append({'out': f'f-{seq:05d}.png', 'source': 'cardinal', 'srcFile': f['file'], 'ts': f['ts'], 'segment': grp['direction']})
                seq += 1
        pre_count = seq
        for f in diag_take['frames']:
            im = load_crop3(rawdir / 'diagonal' / 'frames' / f['file'])
            im.save(diag_close_dir / f'f-{seq:05d}.png')
            diag_close_frames.append({'out': f'f-{seq:05d}.png', 'source': 'diagonal', 'srcFile': f['file'], 'ts': f['ts'], 'segment': 'diagonal'})
            seq += 1
        assert pre_count + len(diag_take['frames']) == seq

        # 3) cardinal reference: all cardinal frames cropped x3
        for i, f in enumerate(card_take['frames']):
            load_crop3(rawdir / 'cardinal' / 'frames' / f['file']).save(card_dir / f'f-{i:05d}.png')

    videos = {
        'full': {'file': '015f9-current-diag-full.mp4', 'framesDir': str(full_dir), 'frameCount': len(diag_take['frames']), 'fps': FPS, 'size': '1280x720', 'bitrate': 9_000_000},
        'diagCloseup': {'file': '015f9-current-diag-closeup.mp4', 'framesDir': str(diag_close_dir), 'frameCount': seq, 'fps': FPS, 'size': '720x720', 'bitrate': 6_000_000,
                        'preambleFrames': pre_count, 'diagonalFrames': len(diag_take['frames'])},
        'cardinalCloseup': {'file': '015f9-cardinal-reference-closeup.mp4', 'framesDir': str(card_dir), 'frameCount': len(card_take['frames']), 'fps': FPS, 'size': '720x720', 'bitrate': 5_000_000},
    }
    print('== encode ==')
    probe_out = {}
    for key, v in videos.items():
        out = EVID / v['file']
        if reuse and out.exists():
            print(key, 'encode skipped (REUSE=1; existing mp4 kept)')
        else:
            rc, so = run_cmd([ENCODE, v['framesDir'], str(FPS), str(out), str(v['bitrate'])])
            print(key, 'encode rc', rc, so.splitlines()[-1] if so else '')
            if rc != 0 or not out.exists():
                raise RuntimeError(f'encode failed {key}: {so}')
        rc2, p = run_cmd([PROBE, str(out)])
        print(key, 'probe rc', rc2, p.replace('\n', ' | '))
        dur = None
        fps = None
        size = None
        for line in p.splitlines():
            if line.startswith('duration '):
                parts = line.split()
                dur = float(parts[1])
                tracks = int(parts[3]) if len(parts) > 3 else 1
                v['tracks'] = tracks
            if line.startswith('size '):
                # size (1280.0, 720.0) fps 60.0 fmts [...]
                inside = line[line.index('(') + 1:line.index(')')]
                w, h = [float(x.strip()) for x in inside.split(',')]
                size = f'{int(w)}x{int(h)}'
                fps = float(line.split('fps ')[1].split()[0])
        v['probe'] = {'durationSeconds': dur, 'fps': fps, 'size': size, 'raw': p.replace('\n', ' | ')}
        v['fileBytes'] = out.stat().st_size
        assert size == v['size'], (key, size, v['size'])
        assert abs(fps - FPS) < 0.01, (key, fps)
        probe_out[key] = v['probe']

    # ---------------- sheets & keyframes ----------------
    print('== keyframes / sheets ==')
    (EVID / 'frames').mkdir(exist_ok=True)
    (EVID / 'attachments').mkdir(exist_ok=True)
    frames_manifest = {}
    for tid, order in (('cardinal', CARDINAL_ORDER), ('diagonal', DIAG_ORDER)):
        for direction in order:
            info = kf[tid][direction]
            ddir = EVID / 'frames' / direction
            ddir.mkdir(parents=True, exist_ok=True)
            out_rows = []
            for k in info['frames']:
                n = k['gaitRow']
                orig = ddir / f'gait-{n:02d}-orig.jpg'
                shutil.copy2(k['rawPath'], orig)
                im3 = load_crop3(k['rawPath'])
                x3 = ddir / f'gait-{n:02d}-x3.jpg'
                im3.save(x3, quality=96, subsampling=0, optimize=True)
                out_rows.append({'gaitRow': n, 'origFile': f'frames/{direction}/gait-{n:02d}-orig.jpg', 'x3File': f'frames/{direction}/gait-{n:02d}-x3.jpg',
                                 'sourceFrameTs': k['frameTs'], 'sourceFrameFile': k['frameFile'], 'traceAtFrame': k['traceAtFrame'], 'centerMarginMs': k['centerMarginMs']})
            frames_manifest[direction] = {'take': tid, 'runId': info['runId'], 'column': info['column'], 'gaitRows': list(range(1, 9)), 'files': out_rows}

    # load keyframe crops for sheets
    def imgs_for(tid, direction):
        return [load_crop3(rawdir / tid / 'frames' / k['frameFile']) for k in kf[tid][direction]['frames']]

    # main diagonal contact strip (3x cells)
    rows = []
    for direction in DIAG_ORDER:
        col = COL[direction]
        rows.append((direction, f'diagonal column col {col}\nrecorded gait rows 1..8', imgs_for('diagonal', direction)))
    strip_title = 'TASK-015F-9A · current diagonal walking — 8 gait frames per direction (actual H5 frames, 60fps recording)'
    strip_sub = 'Production F-150-8f-10fps · each cell = fixed 240×240 px crop around player, nearest ×3 → 720×720 · rows 1..8 selected from recorded animationRow · labels in margins only'
    W, H = compose_contact_sheet(rows, EVID / '015f9-diag-contact-strip.jpg', cell=720, title=strip_title, subtitle=strip_sub)
    print('diag contact strip', W, H)

    # attachments: enlarged copy, original-scale, per-direction 2x4, native 48x72, cardinal sheet
    shutil.copy2(EVID / '015f9-diag-contact-strip.jpg', EVID / 'attachments' / '015f9-diag-8frame-sheet-x3.jpg')
    rows1 = []
    for direction in DIAG_ORDER:
        ims = [load_crop1(rawdir / 'diagonal' / 'frames' / k['frameFile']) for k in kf['diagonal'][direction]['frames']]
        rows1.append((direction, f'col {COL[direction]} · native 1× crop 240×240', ims))
    W1, H1 = compose_contact_sheet(rows1, EVID / 'attachments' / '015f9-diag-8frame-sheet-original-1x.jpg', cell=240, title='TASK-015F-9A · diagonal 8-frame contact sheet — original recorded pixel scale (1×)',
                                   subtitle='Each cell = actual 240×240 crop from the 1280×720 H5 recording (character 48×72 px at 1×); rows 1..8 from recorded animationRow', row_label_w=260, col_gap=10, row_gap=12, title_h=56, header_h=34)
    print('orig sheet', W1, H1)
    for direction in DIAG_ORDER:
        ims = imgs_for('diagonal', direction)
        out = EVID / 'attachments' / f'015f9-diag-{direction}-8frame-x3-2x4.jpg'
        compose_grid(title=f'TASK-015F-9A · {direction} (diagonal column col {COL[direction]}) — 8 recorded gait frames · 3× nearest',
                     images=ims, labels=[f'row {i}' for i in range(1, 9)], out_path=out, cols=4, cell=720,
                     scale_note='Actual H5 frames · 240×240 crop around player → 720×720 · recorded animationRow 1..8 · labels in margins only')
        print('per-dir sheet', direction, out.name)
    # native 48x72 x4 sheet
    nat_rows = []
    for direction in DIAG_ORDER:
        ims = []
        for k in kf['diagonal'][direction]['frames']:
            ims.append(native_sprite_crop(rawdir / 'diagonal' / 'frames' / k['frameFile'], k['frameTs'], samps['diagonal'], (192, 288)))
        nat_rows.append((direction, f'col {COL[direction]} · native sprite box 48×72 @1× → ×4', ims))
    # custom layout: smaller height cells; reuse composer with cell=192 (images 192x288) -> compose manually
    def compose_native(rows, out_path, cell_w=192, cell_h=288, row_label_w=230):
        nrows, ncols = len(rows), 8
        margin, title_h, header_h, col_gap, row_gap = 24, 58, 34, 8, 12
        W = margin + row_label_w + ncols * cell_w + (ncols - 1) * col_gap + margin
        H = margin + title_h + header_h + nrows * cell_h + (nrows - 1) * row_gap + margin
        sheet = Image.new('RGB', (W, H), BG)
        d = ImageDraw.Draw(sheet)
        draw_text(d, (margin, margin - 2), 'TASK-015F-9A · diagonal 8 frames — native sprite box 48×72 px, nearest ×4 (192×288)', font(28, True), TXT)
        draw_text(d, (margin, margin + 34), 'Cropped from actual recorded frames at the player anchor (48×72 box); background is real scene, not isolated sprite. Rows 1..8 from animationRow.', font(16), DIM)
        x0 = margin + row_label_w
        y0 = margin + title_h + header_h
        for c in range(ncols):
            draw_text(d, (x0 + c * (cell_w + col_gap) + cell_w // 2, y0 - 18), f'gait row {c + 1}', font(19, True), ACCENT, anchor='mm')
        for ri, (label, sublabel, imgs) in enumerate(rows):
            y = y0 + ri * (cell_h + row_gap)
            draw_text(d, (margin + 4, y + cell_h // 2 - 24), label, font(32, True), TXT)
            draw_text(d, (margin + 4, y + cell_h // 2 + 18), sublabel, font(17), DIM)
            for ci, im in enumerate(imgs):
                x = x0 + ci * (cell_w + col_gap)
                sheet.paste(im, (x, y))
                d.rectangle([x - 1, y - 1, x + cell_w, y + cell_h], outline=(52, 62, 74), width=1)
        sheet.save(out_path, quality=92, subsampling=0, optimize=True)
        return W, H
    Wn, Hn = compose_native(nat_rows, EVID / 'attachments' / '015f9-diag-8frame-native-48x72-x4.jpg')
    print('native sheet', Wn, Hn)

    # cardinal reference sheet x3
    crows = []
    for direction in CARDINAL_ORDER:
        crows.append((direction, f'cardinal column col {COL[direction]}\nrecorded gait rows 1..8', imgs_for('cardinal', direction)))
    Wc, Hc = compose_contact_sheet(crows, EVID / 'attachments' / '015f9-cardinal-8frame-sheet-x3.jpg', cell=720,
                                   title='TASK-015F-9A · cardinal reference (right / down / left / up) — 8 recorded gait frames each, nearest ×3',
                                   subtitle='Actual H5 frames · same fixed 240×240 crop + ×3 as the diagonal strip · rows 1..8 selected from recorded animationRow · labels in margins only')
    print('cardinal sheet', Wc, Hc)

    # ---------------- manifest ----------------
    rc = crop_containment(samps['cardinal'] + samps['diagonal'])
    print('crop containment', rc['minMarginPx'])
    assert all(v > 20 for v in rc['minMarginPx'].values()), rc

    runtime_ver = {
        'traceSampling': 'in-page setInterval 4ms read-only getPlayerMotionDebugState() + camera debug center; epoch seconds (Date.now()/1000)',
        'blockedSamples': {'cardinal': sum(1 for s in samps['cardinal'] if s['blocked']), 'diagonal': sum(1 for s in samps['diagonal'] if s['blocked'])},
        'cameraScreenOffsetPx': {tid: {'xMin': round(min(s['render']['x'] - s['cam']['x'] for s in samples_of(traces[tid])), 2), 'xMax': round(max(s['render']['x'] - s['cam']['x'] for s in samples_of(traces[tid])), 2), 'yMin': round(min(s['render']['y'] - s['cam']['y'] for s in samples_of(traces[tid])), 2), 'yMax': round(max(s['render']['y'] - s['cam']['y'] for s in samples_of(traces[tid])), 2)} for tid in ('cardinal', 'diagonal')},
        'cadence': cad,
        'diagonalPrimarySpeedPxPerSec': {r['direction']: r['steadySpeedPxPerSec'] for r in merged_takes[1]['runs'] if r['primaryForDirection']},
        'cardinalPrimarySpeedPxPerSec': {r['direction']: r['steadySpeedPxPerSec'] for r in merged_takes[0]['runs'] if r['primaryForDirection']},
    }

    full = {
        'task': 'TASK-015F-9A / UI-FOLLOWUP-17 — current diagonal walking head/body diagnostic recording',
        'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%S%z'),
        'repo': str(REPO),
        'gitHead': subprocess.run(['git', '-C', str(REPO), 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip(),
        'tag': tag,
        'productionConfig': m['productionConfig'],
        'recording': {
            'previewUrl': m['previewUrl'], 'cdpPort': m['cdpPort'], 'script': 'h5/record-015f9.mjs', 'buildScript': 'h5/build_015f9_evidence.py',
            'recOrder': [['cardinal', 'right→down→left→up 方环'], ['diagonal', 'DR→UL 返回→DL 挪位→UR→DL 返回→DR→UL 返回']],
            'rawFrameRoot': f'/tmp/diag17/run-015f9-{tag}/takes (ephemeral; keyframes & sheets preserved in this evidence dir)',
            'sourceManifest': f'h5/015f9-{tag}-manifest.json',
            'screencast': 'Page.startScreencast format=jpeg quality=96 maxWidth=1280 maxHeight=720 everyNthFrame=1; ack each frame',
            'encoding': '/tmp/vidtest/encode <framesDir> 60 <out.mp4> <bitrate> (AVAssetWriter H.264 High; constant 60fps)',
            'probe': '/tmp/vidtest/probe <mp4>',
            'runtimeOverrides': 'none (speed/cycle/animator/art untouched); camera left at production follow; only preview .toolbar hidden',
        },
        'crop': rc,
        'diagCloseupPreamble': {
            'purpose': 'short cardinal normal-head-sway control before the diagonal segment (no text/line overlays)',
            'segments': [{'direction': g['direction'], 'frames': len(g['frames']), 'startTs': g['frames'][0]['ts'], 'endTs': g['frames'][-1]['ts'], 'approxSecondsAt60fps': round(len(g['frames']) / 60, 3), 'cardinalTakeKeysDownTs': round(ev(takes['cardinal'], g['direction'] + '-keysdown'), 4), 'windowUsed': [round(g['tStart'], 4), round(g['tEnd'], 4)]} for g in pre_selected],
            'totalPreambleFrames': pre_count,
            'orderNote': 'closeup starts with right 1.0s, down 1.0s, left 1.0s from the cardinal take, then hard-cuts to the full continuous diagonal take (same crop/zoom/60fps)',
        },
        'takes': merged_takes,
        'runtimeVerification': runtime_ver,
        'keyframes': frames_manifest,
        'keyframeSelection': 'For each direction, the primary run window (keys down..keys up) is scanned in the 4ms trace; a complete rows 1..8 cycle with the largest minimum row duration is chosen; for each row the recorded 60fps frame closest to the row-interval centre is selected (≥20ms from neighbours) and the nearest trace sample is asserted to have same row/col/moving. Original 1280×720 frame is copied as gait-NN-orig.jpg; crop ×3 nearest saved as gait-NN-x3.jpg.',
        'videos': videos,
        'contactStrip': {'file': '015f9-diag-contact-strip.jpg', 'size': [W, H], 'cellSize': 720, 'cropSource': '240x240', 'scale': 3, 'resample': 'nearest', 'rows': DIAG_ORDER, 'columns': 'gait rows 1..8', 'labels': 'margins only; no overlays/lines/circles on frames'},
        'attachments': [p.name for p in sorted((EVID / 'attachments').iterdir()) if p.is_file()],
        'knownLimitations': [
            'H5 only: real preview via headless Chrome 9521 (new profile /tmp/dsh-cdp-gaitf9) at 1280×720; not a WeChat device or 120/144Hz display test.',
            'diagnostic recording only: no code/art/gameplay was changed; the head-detach issue is left as-is for GPT analysis.',
            'Closeups are 240×240 fixed screen-space crops enlarged ×3 nearest; the source is JPEG screencast quality 96, so ×3 nearest magnifies JPEG ringing from the 1280×720 recording.',
            'Fixed crop relies on the production follow camera bounding player screen offset (observed within x ±64.1, y ±48.1; min crop margin >20px — see crop.minMarginPx). The game name label "你" and scene background appear naturally in the crop; no marker overlays were added.',
            'Player is silent/teleported only for take starts (cardinal start (900,700); diagonal start (960,800)) with snapToPlayer; all movement is real keyboard Input.dispatchKeyEvent; no in-take teleport.',
            'Diagonal mid-run includes a short down_left 0.55s alignment shift and 0.35s pauses; primary down_left strip comes from the later 1.85s down_left run. Transient facing columns can appear in trace for a few ms during key switches.',
            'Full video = whole diagonal take from screencast start to stop (including lead-in/tail idle), so the clip starts and ends with brief standing; no trimming/cuts inside.',
            'environmental NPC/date/time overlay in full view are normal game HUD (not diagnostic overlays); the preview toolbar was hidden.',
            'Contact-sheet labels are drawn only in outer margins; video frames have no added text/lines/circles.',
            'Raw full-length screencast frames stay in /tmp (large); evidence keeps all keyframes, sheets, traces and final mp4s.',
        ],
        'ok': bool(m.get('ok')) and len(videos) == 3,
    }
    (EVID / '015f9-manifest.json').write_text(json.dumps(full, ensure_ascii=False, indent=1))
    print('WROTE manifest; videos:', {k: (v['frameCount'], v['probe']['durationSeconds'], v['probe']['fps'], v['probe']['size'], v.get('fileBytes')) for k, v in videos.items()})
    print('DONE')


if __name__ == '__main__':
    main()
