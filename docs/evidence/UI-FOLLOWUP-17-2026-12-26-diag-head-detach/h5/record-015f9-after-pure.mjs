/**
 * TASK-015F-9A Stage A (task-14) — 回退后“纯净正常游戏”录像（真实 H5 / 真实键盘 / 正常跟随镜头 / 正常 HUD）。
 *
 * 目的：TASK-015F-8 独立斜向头摆已按 GPT 6.2 Sol 极高裁定完整撤回（art 恢复 8cf08f4 的 015F-3 v2 原始斜向素材），
 * 重新录一段无叠加的连续正常行走，覆盖：right→up_right→up→up_left→left→down_left→down→down_right→right 连续转圈 ×2。
 * 全部真实键盘；键位切换只增/减一个键（正交↔斜向平滑过渡）；无传送（仅 take 前静默置位）、无冻结镜头、无速度/周期覆盖。
 * 仅隐藏预览 .toolbar；无调试标记/PiP/字幕/线条/圈/额外文字。
 *
 * 路径（老街南侧开阔地，起点 960,470；实测范围 x 871.7..1150.4 / y 470..752.6，0 blocked；避开公告栏/理发店/批发部/居民楼A）：
 *   right → up_right → up → up_left → left → down_left → down → down_right  = 闭合八边一圈；重复两圈；每段约 0.76s。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVID = path.resolve(HERE, '..');
const TAG = process.env.TAG || '015f9-after-pure';
const PORT = Number(process.env.CDP_PORT || 9521);
const BASE_URL = process.env.PREVIEW_URL || 'http://127.0.0.1:7456/';
const ROOT = `/tmp/diag17/run-${TAG}`;
const FRAMES = path.join(ROOT, 'frames');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(ROOT, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
fs.mkdirSync(path.join(HERE, 'traces'), { recursive: true });

const manifest = {
  tag: TAG,
  task: 'TASK-015F-9A Stage A (task-14) — after revert 015F-8; pure normal gameplay',
  startedAt: new Date().toISOString(),
  note: '回退后纯净正常游戏：真实 H5、真实键盘、正常跟随镜头/正常 HUD；无任何调试标记/PiP/字幕/覆盖层；仅隐藏预览 .toolbar；无速度/周期/图集运行时覆盖。含四斜向 + 正交↔斜向连续转向（right→up_right→up→up_left→left→down_left→down→down_right→right 连续转圈 ×2）。',
  previewUrl: BASE_URL, cdpPort: PORT,
  take: null, errors: [],
};
const h = await openTownHarness({ port: PORT, width: 1280, height: 720, shotsDir: path.join(EVID, 'shots-after') });
const { ev, send, on, key } = h;
const KEY = { KeyD: ['d', 68], KeyA: ['a', 65], KeyW: ['w', 87], KeyS: ['s', 83] };
const down = async (codes) => { for (const c of codes) { const [n, v] = KEY[c]; await key('rawKeyDown', c, n, v); } };
const up = async (codes) => { for (const c of codes) { const [n, v] = KEY[c]; await key('keyUp', c, n, v); } };
let cur = [];
async function setKeys(next) {
  for (const k of cur) if (!next.includes(k)) await up([k]);
  for (const k of next) if (!cur.includes(k)) await down([k]);
  cur = next.slice();
}
const hide = () => ev(`(() => { let n = 0; for (const el of document.querySelectorAll('.toolbar')) { el.style.display = 'none'; n += 1; } return n; })()`);
const nowSec = () => Date.now() / 1000;
const markTrace = (label) => ev(`(() => { window.__trace.push({ mark: ${JSON.stringify(label)}, ts: Date.now() / 1000 }); return 'ok'; })()`);
let seq = 0;
const frames = [];
const events = [];
const mark = async (label) => {
  events.push({ label, t: +nowSec().toFixed(4) });
  await markTrace(label).catch(() => {});
};

on('Page.screencastFrame', async (p) => {
  try {
    const file = `f-${String(seq++).padStart(5, '0')}.jpg`;
    fs.writeFileSync(path.join(FRAMES, file), Buffer.from(p.data, 'base64'));
    frames.push({ file, ts: +p.metadata.timestamp.toFixed(6) });
  } catch (e) { manifest.errors.push('frame ' + String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch { /* stopped */ }
});

const SEQUENCE = [
  ['right', ['KeyD']],
  ['up_right', ['KeyW', 'KeyD']],
  ['up', ['KeyW']],
  ['up_left', ['KeyW', 'KeyA']],
  ['left', ['KeyA']],
  ['down_left', ['KeyS', 'KeyA']],
  ['down', ['KeyS']],
  ['down_right', ['KeyS', 'KeyD']],
];
const SEG_MS = 760;
const LOOPS = 2;
const START = { x: 960, y: 470 };

try {
  await send('Page.navigate', { url: BASE_URL + '?afterpure=' + Date.now() });
  await sleep(5400);
  await hide();
  await startNewGame(h);
  await sleep(900);
  await hide();
  await ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); void b.sceneTransitionController.transitionToExit('shop_to_street'); return 'exit-shop'; })()`);
  await sleep(4300);
  await hide();
  const region = await ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); return b.runtime.navigation.getCurrentRegion().id; })()`);
  if (region !== 'scene_old_street') throw new Error('not in old street: ' + region);

  const cfgRaw = JSON.parse(await ev(`(() => {
    const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');
    const nav = b.runtime.navigation; const w = b.worldView; const anim = w.playerAnimator;
    return JSON.stringify({ moveSpeed: nav.getMoveSpeed(), motionTuningSpeed: nav.getPlayerMotionTuning().maxSpeedPxPerSecond, walkCycleDistancePx: anim.walkCycleDistancePx, animatorSpec: anim.spec, balanceMoveSpeed: b.runtime.config.getBalance().moveSpeedUnitsPerSecond, region: nav.getCurrentRegion().id });
  })()`));
  const walkRows = cfgRaw.animatorSpec?.walkRows ?? [];
  manifest.productionConfig = {
    profileId: 'F-150-8f-10fps',
    moveSpeed: cfgRaw.moveSpeed, motionTuningSpeed: cfgRaw.motionTuningSpeed, balanceMoveSpeed: cfgRaw.balanceMoveSpeed,
    walkCycleDistancePx: cfgRaw.walkCycleDistancePx, framesPerCycle: walkRows.length, walkRows,
    gaitFps: +(cfgRaw.moveSpeed / cfgRaw.walkCycleDistancePx * walkRows.length).toFixed(4),
    swingCyclesPerSecond: +(cfgRaw.moveSpeed / cfgRaw.walkCycleDistancePx).toFixed(4),
    stepsPerSecond: +(cfgRaw.moveSpeed / cfgRaw.walkCycleDistancePx * 2).toFixed(4),
    stepDistancePx: +(cfgRaw.walkCycleDistancePx / 2).toFixed(4), frameDistancePx: +(cfgRaw.walkCycleDistancePx / walkRows.length).toFixed(4),
    runtimeRead: cfgRaw, runtimeOverridesUsed: [], cameraOverrideUsed: false,
    note: '回退后仍在同一生产 F 档（仅美术回退到 8cf08f4 的 015F-3 v2 原始斜向头身；速度/周期/rows 不变）。',
  };
  if (cfgRaw.moveSpeed !== 150 || cfgRaw.motionTuningSpeed !== 150 || cfgRaw.walkCycleDistancePx !== 120 || cfgRaw.balanceMoveSpeed !== 150 || walkRows.join(',') !== '1,2,3,4,5,6,7,8') throw new Error('cfg mismatch ' + JSON.stringify(cfgRaw));

  // 静默置位 + 面向 right（仅 take 前；之后全部真实键盘）
  await ev(`(() => {
    const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');
    const nav = b.runtime.navigation; const reg = nav.getCurrentRegion();
    nav.location.setPosition({ x: ${START.x}, y: ${START.y} }); nav.location.setFacing('right'); nav.resetPlayerMotion();
    b.worldView.updatePlayer({ x: ${START.x}, y: ${START.y} }, 'right', 0);
    b.cameraController.snapToPlayer(reg, { x: ${START.x}, y: ${START.y} });
    return 'placed';
  })()`);
  await sleep(420);
  await hide();
  await ev(`(() => {
    window.__trace = []; window.__traceOn = true;
    if (window.__traceTimer) clearInterval(window.__traceTimer);
    window.__traceTimer = setInterval(() => {
      if (!window.__traceOn) return;
      try {
        const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');
        const m = b.getPlayerMotionDebugState();
        window.__trace.push({ ts: Date.now() / 1000, locomotion: m.locomotion, row: m.animationRow, col: m.animationColumn, frame: m.animationFrame, moving: m.animationMoving, facing: m.facing, pos: m.playerPosition, render: m.renderPosition, cam: m.cameraCenter, camMode: m.cameraMode, blocked: m.blocked });
      } catch (e) { /* ignore */ }
    }, 4);
    return 'sampler';
  })()`);
  const startState = JSON.parse(await ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); const m = b.getPlayerMotionDebugState(); return JSON.stringify({ pos: m.playerPosition, facing: m.facing, cam: m.cameraCenter }); })()`));

  await mark('take-start');
  await send('Page.startScreencast', { format: 'jpeg', quality: 96, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await sleep(320);
  await hide();
  await sleep(380);
  await mark('walk-start');
  for (let loop = 0; loop < LOOPS; loop += 1) {
    for (const [name, keys] of SEQUENCE) {
      await setKeys(keys);
      await sleep(SEG_MS);
      await mark(`L${loop + 1}-${name}`);
    }
  }
  await setKeys([]);
  await sleep(560);
  await mark('walk-end');
  await sleep(180);
  await mark('take-end');
  await sleep(140);
  await send('Page.stopScreencast');
  await sleep(450);
  await ev(`(() => { window.__traceOn = false; if (window.__traceTimer) clearInterval(window.__traceTimer); return 'off'; })()`);
  const trace = JSON.parse(await ev(`JSON.stringify(window.__trace || [])`));

  frames.sort((a, b) => a.ts - b.ts);
  const first = frames[0].ts, last = frames.at(-1).ts;
  const span = last - first;
  const samples = trace.filter((s) => s && s.ts && s.pos);
  manifest.take = {
    id: TAG, title: 'after-revert 纯净正常游戏：四斜向 + 正交↔斜向连续转圈 ×2', region: 'scene_old_street', start: START, startFacing: 'right', startStateBeforeKeys: startState,
    framesDir: FRAMES, frameCount: frames.length, firstFrameTs: first, lastFrameTs: last,
    spanSeconds: +span.toFixed(3), avgFps: +((frames.length - 1) / span).toFixed(3), durationSeconds: +(span + 1 / ((frames.length - 1) / span)).toFixed(3), encodedAt60FpsSeconds: +(frames.length / 60).toFixed(3),
    events: events.map((e) => ({ label: e.label, t: e.t, tFromFirstFrame: +(e.t - first).toFixed(3) })),
    frames,
    traceFile: path.relative(EVID, path.join(HERE, 'traces', `${TAG}-trace.json`)),
    traceSummary: {
      samples: samples.length,
      blockedSamples: samples.filter((s) => s.blocked).length,
      cols: [...new Set(samples.filter((s) => s.moving).map((s) => s.col))].sort((a, b) => a - b),
      rows: [...new Set(samples.filter((s) => s.moving).map((s) => s.row))].sort((a, b) => a - b),
      posMin: { x: +Math.min(...samples.map((s) => s.pos.x)).toFixed(2), y: +Math.min(...samples.map((s) => s.pos.y)).toFixed(2) },
      posMax: { x: +Math.max(...samples.map((s) => s.pos.x)).toFixed(2), y: +Math.max(...samples.map((s) => s.pos.y)).toFixed(2) },
      maxScreenOffset: { xMin: +Math.min(...samples.map((s) => s.render.x - s.cam.x)).toFixed(2), xMax: +Math.max(...samples.map((s) => s.render.x - s.cam.x)).toFixed(2), yMin: +Math.min(...samples.map((s) => s.render.y - s.cam.y)).toFixed(2), yMax: +Math.max(...samples.map((s) => s.render.y - s.cam.y)).toFixed(2) },
      posEnd: { x: +samples.at(-1).pos.x.toFixed(2), y: +samples.at(-1).pos.y.toFixed(2) },
    },
    route: { sequence: SEQUENCE.map(([n]) => n), loops: LOOPS, segmentMs: SEG_MS, description: '闭合八边一圈 right→up_right→up→up_left→left→down_left→down→down_right ×2；每次只增/减一个键；全部真实键盘，无传送、无碰撞' },
  };
  fs.writeFileSync(path.join(HERE, 'traces', `${TAG}-trace.json`), JSON.stringify(trace));
  manifest.finishedAt = new Date().toISOString();
  manifest.runtimeErrors = h.errs.slice(0, 20);
  manifest.ok = manifest.errors.length === 0;
  fs.writeFileSync(path.join(HERE, `${TAG}-manifest.json`), JSON.stringify(manifest, null, 1));
  console.log('PURE', JSON.stringify({ frames: frames.length, span: +span.toFixed(3), avgFps: +((frames.length - 1) / span).toFixed(3), dur: manifest.take.durationSeconds, encoded: manifest.take.encodedAt60FpsSeconds, blocked: manifest.take.traceSummary.blockedSamples, cols: manifest.take.traceSummary.cols, posMin: manifest.take.traceSummary.posMin, posMax: manifest.take.traceSummary.posMax, off: manifest.take.traceSummary.maxScreenOffset, errs: manifest.errors.length }));
  try { await h.shot('after-pure-end'); } catch { /* noop */ }
} catch (e) {
  manifest.errors.push('FATAL ' + String(e?.stack || e));
  manifest.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(HERE, `${TAG}-manifest.json`), JSON.stringify(manifest, null, 1));
  console.error('FATAL', e?.stack || e);
}
try { await send('Page.stopScreencast').catch(() => {}); } catch { /* noop */ }
try { h.close(); } catch { /* noop */ }
process.exit(0);
