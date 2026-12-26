#!/usr/bin/env python3
"""TASK-015F-9A Stage A (task-14) — AFTER revert (8cf08f4 original art) recordings, before/after comparison, strip, manifest.

Inputs:
  h5/015f9-after-run1-manifest.json + traces/015f9-after-run1-*-trace.json + raw frames /tmp/diag17/run-015f9-after-run1/takes/diagonal/frames
  h5/015f9-after-pure-manifest.json + traces/015f9-after-pure-trace.json + raw frames /tmp/diag17/run-015f9-after-pure/frames
  before run2: h5/015f9-run2-manifest.json + /tmp/diag17/run-015f9-run2/takes/diagonal/frames
Outputs (EVID):
  015f9-after-diag-closeup.mp4          after whole diagonal take, fixed 240x240 crop nearest x3 -> 720x720@60
  015f9-after-normal-pure.mp4           after pure normal gameplay 1280x720@60 (real keyboard, no overlays; normal HUD/camera)
  015f9-after-diag-8frame-strip.jpg     same contact-strip format as before (4 diagonal rows x rows1..8, 3x)
  015f9-before-after-diag-closeup.mp4   left BEFORE(bad) / right AFTER(revert), 1440x764 incl. 44px footer labels;
                                        each direction 2 full cycles (16 rows x 6 frames = 96 frames), row/phase aligned; 4 dirs = 384 frames
  frames-after/<dir>/gait-01..08-{orig,x3}.jpg
  015f9-manifest.json                   existing manifest gets `afterRevert` key (before data untouched)
  h5/015f9-after-manifest.json          standalone after manifest
"""
import json, math, os, shutil, subprocess, sys, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_015f9_evidence as B
from build_015f9_evidence import EVID, REPO, HERE as H5, CROP, OUT_SIZE, FPS, ENCODE, PROBE, COL, DIAG_ORDER, BG, TXT, ACCENT, DIM, FONT_BOLD, FONT_REG

BUILD = Path('/tmp/diag17/build-after')
AFTER_TAG = 'after-run1'
AFTER_RAW = Path(f'/tmp/diag17/run-015f9-{AFTER_TAG}/takes')
PURE_TAG = 'after-pure'
PURE_RAW = Path('/tmp/diag17/run-015f9-after-pure/frames')
AFTER_SPECS = {
    'down_right': ('DR', COL['down_right'], 'DR-keysdown', 'DR-keysup', ['KeyD', 'KeyS']),
    'up_right': ('UR', COL['up_right'], 'UR-keysdown', 'UR-keysup', ['KeyW', 'KeyD']),
    'up_left': ('UL1', COL['up_left'], 'UL1-keysdown', 'UL1-keysup', ['KeyW', 'KeyA']),
    'down_left': ('DL1', COL['down_left'], 'DL1-keysdown', 'DL1-keysup', ['KeyS', 'KeyA']),
}


def load_after():
    m = json.loads((HERE / f'015f9-{AFTER_TAG}-manifest.json').read_text())
    takes = {t['id']: t for t in m['takes']}
    traces = {tid: json.loads((EVID / t['traceFile']).read_text()) for tid, t in takes.items()}
    return m, takes, traces


def cyclic16_candidates(runs):
    """For each possible starting row 1..8, best 16 consecutive runs following gait order cyclically (2 full cycles)."""
    out = {}
    for start_row in range(1, 9):
        want = [((start_row - 1 + k) % 8) + 1 for k in range(16)]
        cands = []
        for i in range(len(runs) - 15):
            seq = runs[i:i + 16]
            if [r['row'] for r in seq] == want:
                durs = [r['t1'] - r['t0'] for r in seq]
                cands.append({'startRow': start_row, 'runs': seq, 'minDur': min(durs), 'total': sum(durs)})
        if cands:
            cands.sort(key=lambda c: (round(c['minDur'], 3), c['total']), reverse=True)
            out[start_row] = cands[0]
    return out


def pick_common_cycle(before, bsamps, b0, b1, after, asamps, a0, a1, col):
    bc = cyclic16_candidates(B.row_runs(bsamps, b0, b1, col))
    ac = cyclic16_candidates(B.row_runs(asamps, a0, a1, col))
    common = sorted(set(bc) & set(ac))
    if not common:
        raise RuntimeError(f'no common cyclic 16-row start row for col {col}: before={sorted(bc)} after={sorted(ac)}')
    common.sort(key=lambda r: (round(min(bc[r]['minDur'], ac[r]['minDur']), 3), bc[r]['total'] + ac[r]['total']), reverse=True)
    return common[0], bc[common[0]], ac[common[0]]


def frames_for_cycle(take, samps, cyc, col, n_per_row=6, margin=0.018):
    out = []
    for idx, r in enumerate(cyc['runs']):
        row = r['row']
        lo, hi = r['t0'] + margin, r['t1'] - margin
        targets = [lo + (hi - lo) * j / (n_per_row - 1) for j in range(n_per_row)]
        for j, tt in enumerate(targets):
            cands = sorted(take['frames'], key=lambda f: abs(f['ts'] - tt))
            chosen = None
            for f in cands[:8]:
                ns = B.nearest_sample(samps, f['ts'])
                if ns['row'] == row and ns['col'] == col and ns['moving']:
                    chosen = (f, ns)
                    break
            if chosen is None:
                raise RuntimeError(f'{take["id"]} row {row} target {tt:.3f}: no frame matching trace')
            f, ns = chosen
            out.append({'row': row, 'cycle': 0 if idx < 8 else 1, 'slot': idx, 'sub': j, 'frameFile': f['file'], 'frameTs': f['ts'], 'traceRow': ns['row'], 'traceCol': ns['col'], 'rowInterval': [round(r['t0'], 4), round(r['t1'], 4)]})
    return out


def cycle_meta(cyc):
    return {'startRow': cyc['startRow'], 'cycleFirstRowStartTs': round(cyc['runs'][0]['t0'], 4), 'cycleLastRowEndTs': round(cyc['runs'][-1]['t1'], 4), 'cycleSpanMs': round((cyc['runs'][-1]['t1'] - cyc['runs'][0]['t0']) * 1000, 1), 'minRowDurationMs': round(cyc['minDur'] * 1000, 1), 'rows16': [r['row'] for r in cyc['runs']]}


def native48(raw_path, frame_ts, samps):
    ns = B.nearest_sample(samps, frame_ts)
    offx = ns['render']['x'] - ns['cam']['x']
    offy = ns['render']['y'] - ns['cam']['y']
    ax, ay = round(640 + offx), round(360 - offy)
    return Image.open(raw_path).convert('RGB').crop((ax - 24, ay - 68, ax + 24, ay + 4))


def probe_and_check(path, expect_size, expect_fps=FPS, expect_frames=None):
    rc, p = B.run_cmd([PROBE, str(path)])
    dur = fps = size = None
    for line in p.splitlines():
        if line.startswith('duration '):
            dur = float(line.split()[1])
        if line.startswith('size '):
            inside = line[line.index('(') + 1:line.index(')')]
            w, h = [float(x.strip()) for x in inside.split(',')]
            size = f'{int(w)}x{int(h)}'
            fps = float(line.split('fps ')[1].split()[0])
    assert rc == 0 and size == expect_size and abs(fps - expect_fps) < 0.01, (path.name, rc, p, size, fps)
    if expect_frames is not None:
        assert abs(dur - expect_frames / expect_fps) < 0.06, (path.name, dur, expect_frames)
    return {'durationSeconds': dur, 'fps': fps, 'size': size, 'raw': p.replace('\n', ' | '), 'probeRc': rc}


def art_verification():
    target = '8cf08f4'
    files = [
        'assets/resources/art/characters/player/sheet.png',
        'assets/resources/art/coarse/characters/player/sheet.png',
        'art-source/pixel-v2/015f3/player-015f3-8dir-384x648-detailed.png',
        'art-source/pixel-v2/015f3/player-015f3-8dir-384x648-coarse.png',
        'art-source/pixel-v2/coarse/characters/player/sheet.png',
        'art-source/pixel-v2/coarse/manifest.json',
        'art-source/pixel-v2/coarse/qa-report.json',
        'tests/integration/art/CharacterAnimationSheets.test.ts',
    ]
    import hashlib
    out = {}
    for f in files:
        disk = REPO / f
        dsha = hashlib.sha256(disk.read_bytes()).hexdigest() if disk.exists() else None
        blob = subprocess.run(['git', '-C', str(REPO), 'show', f'{target}:{f}'], capture_output=True)
        tsha = hashlib.sha256(blob.stdout).hexdigest() if blob.returncode == 0 else None
        out[f] = {'diskSha256': dsha, 'targetSha256': tsha, 'match': bool(dsha and tsha and dsha == tsha), 'diskBytes': disk.stat().st_size if disk.exists() else None}
    return {'revertTarget': target, 'gitHead': subprocess.run(['git', '-C', str(REPO), 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip(), 'note': 'art 文件按 lead 的 git checkout 8cf08f4 -- 恢复；磁盘内容与 8cf08f4 blob 逐字节一致（staged，不提交）。', 'files': out, 'allMatch': all(v['match'] for v in out.values())}


def runtime_texture_verification():
    """Direct proof the running H5 loaded the reverted atlas: fetch the live player SpriteFrame texture image
    (tex.image = assets/resources/native/8d/8df13c1a-...png served by Creator 7456 while page was loaded after revert),
    compare bytes/pixels with the current (reverted, 8cf08f4) coarse sheet and the BEFORE (a8474c5) coarse sheet."""
    import hashlib
    rt = Path('/tmp/diag17/runtime-player-texture.png')
    rev = REPO / 'assets/resources/art/coarse/characters/player/sheet.png'
    before_bytes = subprocess.run(['git', '-C', str(REPO), 'show', 'a8474c5:assets/resources/art/coarse/characters/player/sheet.png'], capture_output=True).stdout
    target_bytes = subprocess.run(['git', '-C', str(REPO), 'show', '8cf08f4:assets/resources/art/coarse/characters/player/sheet.png'], capture_output=True).stdout
    rt_bytes = rt.read_bytes(); rev_bytes = rev.read_bytes()
    sh = lambda b: hashlib.sha256(b).hexdigest()
    a = np.asarray(Image.open(rt).convert('RGBA'), dtype=np.int16)
    r = np.asarray(Image.open(rev).convert('RGBA'), dtype=np.int16)
    o = np.asarray(Image.open('/tmp/diag17/before-coarse-sheet.png').convert('RGBA'), dtype=np.int16)
    out = {
        'probe': 'Read live page via CDP: GameBootstrap.worldView.playerSprite.spriteFrame.texture → UUID 8df13c1a-4dac-4ae3-a426-9cce90f57947@6c48a, texture size 384x648, image = assets/resources/native/8d/8df13c1a-4dac-4ae3-a426-9cce90f57947.png; fetched via http://127.0.0.1:7456/assets/resources/native/8d/8df13c1a-4dac-4ae3-a426-9cce90f57947.png while the post-revert page was live; bytes saved as h5/runtime-player-texture-after.png.',
        'runtimeTextureImage': 'h5/runtime-player-texture-after.png',
        'runtimeSha256': sh(rt_bytes),
        'revertedCoarseDiskSha256': sh(rev_bytes),
        'revertedCoarseTarget8cf08f4Sha256': sh(target_bytes),
        'beforeCoarseA8474c5Sha256': sh(before_bytes),
        'runtimeBytesEqualRevertedCoarse': rt_bytes == rev_bytes,
        'runtimePixelsEqualRevertedCoarse': bool((a == r).all()),
        'runtimePixelsEqualBeforeCoarse': int((a == o).all(axis=2).sum()),
        'totalAtlasPixels': int(a.shape[0] * a.shape[1]),
        'runtimePixelsDifferBeforeCoarse': int((a != o).any(axis=2).sum()),
        'meanAbsDiffVsBeforeCoarse': round(float(np.abs(a - o).mean()), 3),
        'note': 'The live player SpriteFrame texture after revert is byte-identical to assets/resources/art/coarse/characters/player/sheet.png and to git 8cf08f4 coarse sheet; it differs from the BEFORE (a8474c5, 015F-8) coarse sheet. The detailed sheet assets/resources/art/characters/player/sheet.png was also restored to 8cf08f4 (sha256 8b9e1429…).',
    }
    assert out['runtimeBytesEqualRevertedCoarse'] and out['runtimePixelsEqualRevertedCoarse'] and out['revertedCoarseDiskSha256'] == out['revertedCoarseTarget8cf08f4Sha256'] and out['runtimeSha256'] != out['beforeCoarseA8474c5Sha256']
    shutil.copy2(rt, HERE / 'runtime-player-texture-after.png')
    return out


def main():
    t_start = time.time()
    shutil.rmtree(BUILD, ignore_errors=True)
    BUILD.mkdir(parents=True, exist_ok=True)
    am, atakes, atraces = load_after()
    pure_m = json.loads((HERE / f'015f9-{PURE_TAG}-manifest.json').read_text())
    pure = pure_m['take']
    bm, btakes, btraces, braw = B.load_take('run2')
    bsamps = B.samples_of(btraces['diagonal'])
    asamps = B.samples_of(atraces['diagonal'])
    after = atakes['diagonal']
    before = btakes['diagonal']

    # ---------- after keyframes (diagonal) ----------
    print('== after keyframes ==')
    after_kf = {}
    for direction in DIAG_ORDER:
        runId, col, kd, ku, keys = AFTER_SPECS[direction]
        e0, e1 = B.ev(after, kd), B.ev(after, ku)
        sel, nruns, ncycles = B.select_keyframes(after, asamps, AFTER_RAW, e0, e1, col, direction)
        after_kf[direction] = {'runId': runId, 'column': col, 'keys': keys, 'windowTs': [round(e0, 4), round(e1, 4)], 'windowFromFirstFrame': [round(e0 - after['firstFrameTs'], 3), round(e1 - after['firstFrameTs'], 3)], 'rowRunsInWindow': nruns, 'completeCyclesInWindow': ncycles, 'frames': sel}
        print(direction, [k['frameFile'] for k in sel], 'margins', [k['centerMarginMs'] for k in sel])

    # keyframes output files
    fa_dir = EVID / 'frames-after'
    if fa_dir.exists():
        shutil.rmtree(fa_dir)
    kf_files = {}
    for direction in DIAG_ORDER:
        ddir = fa_dir / direction
        ddir.mkdir(parents=True, exist_ok=True)
        out = []
        for k in after_kf[direction]['frames']:
            n = k['gaitRow']
            orig = ddir / f'gait-{n:02d}-orig.jpg'
            shutil.copy2(k['rawPath'], orig)
            x3 = ddir / f'gait-{n:02d}-x3.jpg'
            B.load_crop3(k['rawPath']).save(x3, quality=96, subsampling=0, optimize=True)
            out.append({'gaitRow': n, 'origFile': f'frames-after/{direction}/gait-{n:02d}-orig.jpg', 'x3File': f'frames-after/{direction}/gait-{n:02d}-x3.jpg', 'sourceFrameTs': k['frameTs'], 'sourceFrameFile': k['frameFile'], 'traceAtFrame': k['traceAtFrame'], 'centerMarginMs': k['centerMarginMs']})
        kf_files[direction] = out

    # ---------- after strip (same format as before) ----------
    rows = []
    for direction in DIAG_ORDER:
        ims = [B.load_crop3(AFTER_RAW / 'diagonal' / 'frames' / k['frameFile']) for k in after_kf[direction]['frames']]
        rows.append((direction, f'diagonal column col {COL[direction]}\nrecorded gait rows 1..8', ims))
    strip_out = EVID / '015f9-after-diag-8frame-strip.jpg'
    W, H = B.compose_contact_sheet(rows, strip_out, cell=720,
                                   title='TASK-015F-9A Stage A · AFTER REVERT (8cf08f4 original art) — 8 gait frames per diagonal direction (actual H5, 60fps)',
                                   subtitle='405×120 crop·nearest ×3 → 720×720 · rows 1..8 from recorded animationRow · production F-150-8f-10fps unchanged · labels in margins only'.replace('405×120 crop', 'fixed 240×240 crop'))
    print('after strip', W, H)

    # ---------- videos ----------
    diag_close_dir = BUILD / 'diag_closeup'
    diag_close_dir.mkdir(parents=True, exist_ok=True)
    for i, f in enumerate(after['frames']):
        B.load_crop3(AFTER_RAW / 'diagonal' / 'frames' / f['file']).save(diag_close_dir / f'f-{i:05d}.png')
    v_after = EVID / '015f9-after-diag-closeup.mp4'
    rc, so = B.run_cmd([ENCODE, str(diag_close_dir), str(FPS), str(v_after), '6000000'])
    print('after closeup encode', rc, so.splitlines()[-1])
    assert rc == 0 and v_after.exists()
    p_after = probe_and_check(v_after, '720x720', 60.0, after['frameCount'])

    pure_dir = BUILD / 'pure'
    pure_dir.mkdir(parents=True, exist_ok=True)
    pure_frames = sorted(PURE_RAW.glob('f-*.jpg'))
    assert len(pure_frames) == pure['frameCount'], (len(pure_frames), pure['frameCount'])
    for i, f in enumerate(pure_frames):
        shutil.copy2(f, pure_dir / f'f-{i:05d}.jpg')
    v_pure = EVID / '015f9-after-normal-pure.mp4'
    rc, so = B.run_cmd([ENCODE, str(pure_dir), str(FPS), str(v_pure), '9000000'])
    print('pure encode', rc, so.splitlines()[-1])
    assert rc == 0 and v_pure.exists()
    p_pure = probe_and_check(v_pure, '1280x720', 60.0, len(pure_frames))

    # ---------- before/after comparison (left BEFORE, right AFTER) ----------
    FOOTER = 44
    W_OUT, H_OUT = 1440, 720 + FOOTER
    comp_dir = BUILD / 'compare'
    comp_dir.mkdir(parents=True, exist_ok=True)
    f_left = ImageFont.truetype(FONT_BOLD, 19)
    f_mid = ImageFont.truetype(FONT_BOLD, 19)
    f_right = ImageFont.truetype(FONT_REG, 17)
    seq_idx = 0
    comp_dirs = []
    diff_stats = {}
    align_ok = 0
    align_bad = 0
    N = 6
    for direction in DIAG_ORDER:
        runId, col, kd, ku, keys = AFTER_SPECS[direction]
        # before primary run (same run ids as before)
        b0, b1 = B.ev(before, kd), B.ev(before, ku)
        a0, a1 = B.ev(after, kd), B.ev(after, ku)
        start_row, bcyc, acyc = pick_common_cycle(before, bsamps, b0, b1, after, asamps, a0, a1, col)
        bsel = frames_for_cycle(before, bsamps, bcyc, col, n_per_row=N)
        asel = frames_for_cycle(after, asamps, acyc, col, n_per_row=N)
        bmeta = cycle_meta(bcyc); ameta = cycle_meta(acyc)
        assert len(bsel) == len(asel) == 16 * N and bmeta['rows16'] == ameta['rows16']
        # diff stats: first cycle, 3rd captured sample per gait row (8 rows, may wrap 8→1)
        dh, db, dt = [], [], []
        for slot in range(8):
            bf = next(s for s in bsel if s['cycle'] == 0 and s['slot'] == slot and s['sub'] == 2)
            af = next(s for s in asel if s['cycle'] == 0 and s['slot'] == slot and s['sub'] == 2)
            bi = native48(braw / 'diagonal' / 'frames' / bf['frameFile'], bf['frameTs'], bsamps)
            ai = native48(AFTER_RAW / 'diagonal' / 'frames' / af['frameFile'], af['frameTs'], asamps)
            d = np.abs(np.asarray(bi, dtype=np.int16) - np.asarray(ai, dtype=np.int16)).astype(np.float32)
            head = float(d[:34, :, :].mean())        # y<34 = head region changed by 015F-8
            body = float(d[34:, :, :].mean())        # y>=34 = body/legs (untouched by 015F-8)
            dh.append(head); db.append(body); dt.append(float(d.mean()))
        diff_stats[direction] = {'rows': 8, 'startRow': start_row, 'nativeBox': '48x72 at player anchor', 'meanAbsDiffPixel0_255': {'headYlt34': round(sum(dh) / len(dh), 2), 'bodyYge34': round(sum(db) / len(db), 2), 'whole': round(sum(dt) / len(dt), 2)}}
        for i, (bf, af) in enumerate(zip(bsel, asel)):
            # verify trace phase alignment: at every output frame, before/after nearest trace has the same row
            bn = B.nearest_sample(bsamps, bf['frameTs'])
            an = B.nearest_sample(asamps, af['frameTs'])
            same = (bn['row'] == an['row'] == bf['row'] == af['row']) and (bn['col'] == an['col'] == col)
            if same:
                align_ok += 1
            else:
                align_bad += 1
            left = B.load_crop3(braw / 'diagonal' / 'frames' / bf['frameFile'])
            right = B.load_crop3(AFTER_RAW / 'diagonal' / 'frames' / af['frameFile'])
            canvas = Image.new('RGB', (W_OUT, H_OUT), BG)
            canvas.paste(left, (0, 0))
            canvas.paste(right, (720, 0))
            d = ImageDraw.Draw(canvas)
            d.rectangle([719, 0, 720, 719], fill=(232, 178, 90))
            d.rectangle([0, 720, W_OUT - 1, H_OUT - 1], fill=(26, 31, 38))
            d.text((16, 720 + 11), 'LEFT · BEFORE (015F-8 head dx — rejected)', font=f_left, fill=(232, 178, 90))
            d.text((736, 720 + 11), 'RIGHT · AFTER (revert 8cf08f4)', font=f_mid, fill=(128, 224, 180))
            txt = f'{direction} · rows ×2 · same phase · {i + 1:02d}/96'
            tw = d.textlength(txt, font=f_right)
            d.text((W_OUT - 16 - tw, 720 + 13), txt, font=f_right, fill=(205, 214, 222))
            canvas.save(comp_dir / f'f-{seq_idx:05d}.png')
            seq_idx += 1
        comp_dirs.append({'direction': direction, 'column': col, 'frames': 16 * N, 'startRow': start_row, 'before': bmeta, 'after': ameta, 'beforeRowFiles': [s['frameFile'] for s in bsel], 'afterRowFiles': [s['frameFile'] for s in asel]})
        print('compare', direction, 'frames', 16 * N, 'before cycle ms', bmeta['cycleSpanMs'], 'after', ameta['cycleSpanMs'], 'minRowMs', bmeta['minRowDurationMs'], ameta['minRowDurationMs'])
    assert align_ok == seq_idx and align_bad == 0, (align_ok, align_bad, seq_idx)
    v_comp = EVID / '015f9-before-after-diag-closeup.mp4'
    rc, so = B.run_cmd([ENCODE, str(comp_dir), str(FPS), str(v_comp), '8000000'])
    print('compare encode', rc, so.splitlines()[-1])
    assert rc == 0 and v_comp.exists()
    p_comp = probe_and_check(v_comp, f'{W_OUT}x{H_OUT}', 60.0, seq_idx)

    # ---------- manifest ----------
    art = art_verification()
    print('art verification allMatch', art['allMatch'])
    assert art['allMatch']
    rt_verify = runtime_texture_verification()
    art['runtimeTexture'] = rt_verify
    print('runtime texture == reverted coarse:', rt_verify['runtimeSha256'][:12], 'differ-from-before px', rt_verify['runtimePixelsDifferBeforeCoarse'])
    after_runs = []
    RUNSPEC = [('DR', 'down_right', COL['down_right'], 'DR-keysdown', 'DR-keysup', ['KeyD', 'KeyS'], True), ('UL1', 'up_left', COL['up_left'], 'UL1-keysdown', 'UL1-keysup', ['KeyW', 'KeyA'], True), ('DLshift', 'down_left', COL['down_left'], 'DLshift-keysdown', 'DLshift-keysup', ['KeyS', 'KeyA'], False), ('UR', 'up_right', COL['up_right'], 'UR-keysdown', 'UR-keysup', ['KeyW', 'KeyD'], True), ('DL1', 'down_left', COL['down_left'], 'DL1-keysdown', 'DL1-keysup', ['KeyS', 'KeyA'], True), ('DR2', 'down_right', COL['down_right'], 'DR2-keysdown', 'DR2-keysup', ['KeyD', 'KeyS'], True), ('UL2', 'up_left', COL['up_left'], 'UL2-keysdown', 'UL2-keysup', ['KeyW', 'KeyA'], True)]
    for (label, direction, col, kd, ku, keys, primary) in RUNSPEC:
        st = B.run_stats(after, asamps, B.ev(after, kd), B.ev(after, ku), col, direction, keys)
        st['runId'] = label; st['primaryForDirection'] = primary
        after_runs.append(st)
    def simple_take(t, extra):
        d = {k: t[k] for k in ('id', 'title', 'frameCount', 'firstFrameTs', 'lastFrameTs', 'spanSeconds', 'avgFps', 'durationSeconds', 'encodedAt60FpsSeconds', 'traceFile', 'traceSummary')}
        d['events'] = t.get('events', [])
        d.update(extra)
        return d
    after_obj = {
        'status': 'AFTER REVERT — TASK-015F-8 independent diagonal head sway fully reverted per GPT 6.2 Sol 极高 verdict; TASK-015F-9 Stage A (revert first, re-record, adopt if natural)',
        'recordedAt': time.strftime('%Y-%m-%dT%H:%M:%S%z'),
        'artVerification': art,
        'productionConfigAfter': am['productionConfig'],
        'afterDiagonalTake': simple_take(after, {'start': after['start'], 'startFacing': after['startFacing'], 'runs': after_runs, 'events': [{'label': e['label'], 'tFromFirstFrame': round(e['t'] - after['firstFrameTs'], 3)} for e in after['events']]}),
        'afterPureTake': {k: v for k, v in pure.items() if k != 'frames'},
        'videos': {
            'afterDiagCloseup': {'file': v_after.name, 'frameCount': after['frameCount'], 'fps': FPS, 'size': '720x720', 'crop': 'fixed 240x240 (520,208)-(760,448) -> nearest x3', 'bitrate': 6000000, 'probe': p_after, 'fileBytes': v_after.stat().st_size},
            'pureNormal': {'file': v_pure.name, 'frameCount': len(pure_frames), 'fps': FPS, 'size': '1280x720', 'bitrate': 9000000, 'probe': p_pure, 'fileBytes': v_pure.stat().st_size, 'note': '无裁切；直接由真实 60fps screencast 帧编码；无叠加；仅隐藏预览 .toolbar'},
            'beforeAfterCloseup': {'file': v_comp.name, 'frameCount': seq_idx, 'fps': FPS, 'size': f'{W_OUT}x{H_OUT}', 'bitrate': 8000000, 'probe': p_comp, 'fileBytes': v_comp.stat().st_size,
                                   'layout': '1440x720 side-by-side (left BEFORE bad / right AFTER revert) + 44px bottom footer with small labels only; no text/lines over the two 720x720 frames except 2px divider at panel boundary',
                                   'alignment': {'method': 'per direction 2 complete gait cycles (rows 1..8 ×2) = 16 gait rows; 6 actual recorded frames per row chosen at same relative row positions for before & after (row/phase aligned)', 'framesPerRow': N, 'framesPerDirection': 16 * N, 'framesTotal': seq_idx, 'traceRowColMatchOk': align_ok, 'traceRowColMatchBad': align_bad, 'directionOrder': DIAG_ORDER, 'beforeRows': 840 - len(bsamps) * 0, 'note': '帧按 animationRow/列对齐并由最近 trace 采样逐帧核对；非按绝对时间轴硬叠（两次 take 的 phase 起止与加速度微差已消除）'},
                                   'segments': comp_dirs},
        },
        'afterStrip': {'file': strip_out.name, 'size': [W, H], 'cellSize': 720, 'cropSource': '240x240', 'scale': 3, 'resample': 'nearest', 'rows': DIAG_ORDER, 'columns': 'gait rows 1..8', 'format': 'same as before 015f9-diag-contact-strip.jpg'},
        'afterKeyframes': {d: {'take': 'diagonal(after)', 'runId': after_kf[d]['runId'], 'column': after_kf[d]['column'], 'keys': after_kf[d]['keys'], 'windowFromFirstFrame': after_kf[d]['windowFromFirstFrame'], 'files': kf_files[d]} for d in DIAG_ORDER},
        'beforeVsAfterNativeDiff': {'isolationValid': False, 'purpose': 'exploratory only: native 48×72 anchor box on same gait rows, mean abs RGB diff 0..255 (head band y<34 = 015F-8 modified band; body y>=34 never modified by 015F-8)', 'perDirection': diff_stats, 'interpretation': 'NOT a clean isolation: the 48×72 box includes background tiles and the two takes are separate runs with different camera sub-pixel offsets, so background/timing differences dominate; head and body diffs are nearly the same (e.g. down_right 18.83 vs 17.97). Do NOT cite this as head-only evidence. Runtime art revert is proven by runtimeTextureVerification (live texture byte-identical to reverted coarse sheet 8cf08f4, differs from BEFORE coarse) and visually by the before/after strip & comparison video.'},
        'knownLimitationsAfter': [
            'H5 headless Chrome 60Hz only; no WeChat device / 120–144Hz test.',
            'after closeup uses the diagonal take only (no cardinal preamble); before closeup 015f9-current-diag-closeup.mp4 had a 2.98s cardinal preamble at its start — the diagonal segment inside it (from 2.983s) is the same before take used in the before/after comparison.',
            'before/after comparison is row/phase-aligned segmented (each direction 2 full cycles, 6 actual frames per gait row, 96 frames/dir; 384 frames = 6.400s) rather than a single unbroken 60fps real-time track; this is equal-speed/equal-phase segmented alignment to remove take-to-take timing jitter.',
            'Footer labels are drawn only in the 44px bottom margin; the two 720x720 picture areas have no text/lines except a 2px gold divider at the panel boundary.',
            'After-run cardinal take recorded 58.0fps (not used in any deliverable); after diagonal 60.004fps and pure 59.93fps are the used takes.',
            'Pure normal gameplay is 13.87s: each segment ~0.76s (≈0.95 gait cycle), two loops; diagonal/cardinal turns are real key transitions (facing switches within 1–10 trace samples after each keydown), not separate stop-and-pose clips.',
            'After revert was applied with git checkout 8cf08f4 -- (staged, not committed) by lead; this evidence dir only added files; HEAD remains a8474c5.',
        ],
        'files': [v_after.name, v_comp.name, v_pure.name, strip_out.name, 'frames-after/', '015f9-after-normal-pure.mp4', 'h5/015f9-after-manifest.json'],
        'ok': True,
    }
    # standalone after manifest
    (HERE / '015f9-after-manifest.json').write_text(json.dumps(after_obj, ensure_ascii=False, indent=1))
    # merge into existing before manifest (before data untouched; append afterRevert + update status)
    root = json.loads((EVID / '015f9-manifest.json').read_text())
    root['afterRevert'] = after_obj
    root['status'] = 'BEFORE run2 = 被 GPT 6.2 Sol 极高裁定撤回的 TASK-015F-8 缺陷版本（保留作对照）；AFTER = 回退到 8cf08f4 原始斜向素材后的同配置重录，见 afterRevert。'
    (EVID / '015f9-manifest.json').write_text(json.dumps(root, ensure_ascii=False, indent=1))
    print('DONE after build in %.1fs' % (time.time() - t_start))
    print('videos:', {'afterCloseup': (p_after['durationSeconds'], p_after['fps'], p_after['size'], v_after.stat().st_size), 'compare': (p_comp['durationSeconds'], p_comp['fps'], p_comp['size'], v_comp.stat().st_size), 'pure': (p_pure['durationSeconds'], p_pure['fps'], p_pure['size'], v_pure.stat().st_size)})
    print('diff:', json.dumps(diff_stats, ensure_ascii=False))


if __name__ == '__main__':
    main()
