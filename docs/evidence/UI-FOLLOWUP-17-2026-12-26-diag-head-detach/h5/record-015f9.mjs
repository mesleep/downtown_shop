/**
 * TASK-015F-9A — 当前斜向行走诊断录制（真实 H5 / Creator 7456 / headless CDP 9521）。
 *
 * 两条真实键盘 take（正常跟随镜头；无调试标记/无 PiP/无字幕/无运行时速度或周期覆盖；仅隐藏预览 .toolbar）：
 *   cardinal : 老街 (900,700) 起，真实键盘 right→down→left→up 连续方环（各 1.7s，停顿 0.35s）→ 正常头部摆动对照。
 *   diagonal : 老街 (960,800) 起，真实键盘连续行走：
 *                down_right 1.80s → up_left 1.82s（原路返回）→ down_left 0.55s（挪位）→ 停 0.35s
 *                → up_right 1.75s → down_left 1.85s（返回）→ 停 0.35s
 *                → down_right 1.80s → up_left 1.80s（往返）→ 停 0.80s 收尾。
 *              全部为对角线按键（D/S/A/W 组合），无传送、无碰撞（trace.blocked=false）；避让老街公告栏/理发店/批发部。
 *   起点/朝向仅在 take 开始前静默设置（teleport+snapToPlayer）；不冻结镜头、不改速度/步态/图集。
 *
 * 60fps 帧来自 Page.startScreencast(everyNthFrame=1, jpeg quality 96)；原始帧保存在 /tmp/diag17/run/takes/<take>/frames。
 * 页内 4ms 采样 trace（只读 getPlayerMotionDebugState + camera debug）用于核对行/列/相位、镜头偏移与关键帧。
 * 本脚本只读游戏状态/发送真实键盘事件；不写存档/不改生产配置。输出 manifest 到 h5/（后续 build 脚本合并为根 015f9-manifest.json）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVID = path.resolve(HERE, '..');
const TAG = process.env.TAG || '015f9-run1';
const PORT = Number(process.env.CDP_PORT || 9521);
const BASE_URL = process.env.PREVIEW_URL || 'http://127.0.0.1:7456/';
const ROOT = `/tmp/diag17/run-${TAG}`;
const TAKES = path.join(ROOT, 'takes');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(ROOT, { recursive: true, force: true });
fs.mkdirSync(TAKES, { recursive: true });
fs.mkdirSync(path.join(EVID, 'h5', 'traces'), { recursive: true });

const manifest = {
  tag: TAG,
  task: 'TASK-015F-9A / UI-FOLLOWUP-17',
  startedAt: new Date().toISOString(),
  note: '当前生产 F-150-8f-10fps（150px/s · C=120px · 10fps 等效 · 1.25次左右摆/秒 · rows[1..8]）斜向行走诊断原始录制；真实 H5、真实键盘、正常跟随镜头；无调试标记/覆盖层；仅隐藏预览 .toolbar；无运行时速度/周期/图集覆盖。',
  previewUrl: BASE_URL,
  cdpPort: PORT,
  takes: [],
  errors: [],
};
let current = null;
let seq = 0;
let samplerOn = false;

const h = await openTownHarness({
  port: PORT,
  width: 1280,
  height: 720,
  shotsDir: path.join(EVID, 'shots'),
});
const { ev, send, on, key, pressKey } = h;
const KEY = { KeyD: ['d', 68], KeyA: ['a', 65], KeyW: ['w', 87], KeyS: ['s', 83] };
const down = async (codes) => { for (const c of codes) { const [n, v] = KEY[c]; await key('rawKeyDown', c, n, v); } };
const up = async (codes) => { for (const c of codes) { const [n, v] = KEY[c]; await key('keyUp', c, n, v); } };
const hideToolbar = () => ev(`(() => { let n = 0; for (const el of document.querySelectorAll('.toolbar')) { el.style.display = 'none'; n += 1; } return n; })()`);
const nowSec = () => Date.now() / 1000;
const markTrace = (label) => ev(`(() => { window.__trace.push({ mark: ${JSON.stringify(label)}, ts: Date.now() / 1000 }); return 'ok'; })()`);
const flush = () => { fs.writeFileSync(path.join(HERE, `${TAG}-manifest.json`), JSON.stringify(manifest, null, 1)); };

// trace sampler (read-only debug getters; no state mutation)
const samplerCode = `(() => {
  window.__trace = [];
  window.__traceOn = true;
  if (window.__traceTimer) clearInterval(window.__traceTimer);
  window.__traceTimer = setInterval(() => {
    if (!window.__traceOn) return;
    try {
      const b = cc.director.getScene()?.getChildByName('Canvas')?.getComponent('GameBootstrap');
      if (!b || !b.runtime) return;
      const m = b.getPlayerMotionDebugState();
      window.__trace.push({
        ts: Date.now() / 1000,
        locomotion: m.locomotion,
        row: m.animationRow,
        col: m.animationColumn,
        frame: m.animationFrame,
        moving: m.animationMoving,
        phase: m.animationPhaseCycles,
        facing: m.facing,
        pos: m.playerPosition,
        render: m.renderPosition,
        cam: m.cameraCenter,
        camMode: m.cameraMode,
        blocked: m.blocked,
        regionId: m.regionId,
      });
    } catch (e) { /* keep sampling */ }
  }, 4);
  return 'sampler-on';
})()`;
const stopSampler = () => ev(`(() => { window.__traceOn = false; if (window.__traceTimer) clearInterval(window.__traceTimer); return 'sampler-off'; })()`);

const teleport = async (x, y, facing) => {
  const res = await ev(`(() => {
    const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');
    const nav = b.runtime.navigation;
    const reg = nav.getCurrentRegion();
    nav.location.setPosition({ x: ${x}, y: ${y} });
    nav.location.setFacing('${facing}');
    nav.resetPlayerMotion();
    b.worldView.updatePlayer({ x: ${x}, y: ${y} }, '${facing}', 0);
    b.cameraController.snapToPlayer(reg, { x: ${x}, y: ${y} });
    return 'ok';
  })()`);
  if (res !== 'ok') throw new Error('teleport failed ' + res);
  await sleep(420);
};

on('Page.screencastFrame', async (p) => {
  try {
    if (current) {
      const file = `f-${String(seq++).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(current.dir, 'frames', file), Buffer.from(p.data, 'base64'));
      current.frames.push({ file, ts: +p.metadata.timestamp.toFixed(6) });
    }
  } catch (e) { manifest.errors.push('frame ' + String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch { /* stopped */ }
});

async function beginTake(id, title, start, facing) {
  await teleport(start.x, start.y, facing);
  await hideToolbar();
  const dir = path.join(TAKES, id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
  seq = 0;
  const take = {
    id, title, region: 'scene_old_street', direction: 'continuous', start: { x: start.x, y: start.y }, startFacing: facing,
    dir, frames: [], events: [], traceFile: null,
  };
  const p0 = JSON.parse(await ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas')?.getComponent('GameBootstrap'); const m = b.getPlayerMotionDebugState(); return JSON.stringify({ pos: m.playerPosition, facing: m.facing, cam: m.cameraCenter }); })()`));
  take.startStateBeforeKeys = p0;
  await ev(`(() => { window.__trace = []; return 'cleared'; })()`);
  await markTrace('take-start');
  current = take;
  await send('Page.startScreencast', { format: 'jpeg', quality: 96, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await sleep(300);
  return take;
}
const markEvent = (label) => {
  if (!current) return;
  current.events.push({ label, t: +nowSec().toFixed(4) });
  markTrace(label).catch(() => {});
};
async function endTake(tailWait = 250) {
  await sleep(tailWait);
  markEvent('take-end');
  await sleep(160);
  const take = current;
  await send('Page.stopScreencast');
  await sleep(420);
  current = null;
  let trace = [];
  try { trace = JSON.parse(await ev(`JSON.stringify(window.__trace || [])`)); } catch (e) { manifest.errors.push('trace ' + String(e)); }
  take.frames.sort((a, b) => a.ts - b.ts);
  take.frameCount = take.frames.length;
  take.firstFrameTs = take.frames[0]?.ts ?? null;
  take.lastFrameTs = take.frames.at(-1)?.ts ?? null;
  take.spanSeconds = take.firstFrameTs === null ? 0 : +(take.lastFrameTs - take.firstFrameTs).toFixed(3);
  take.avgFps = take.frameCount > 1 ? +((take.frameCount - 1) / take.spanSeconds).toFixed(3) : 0;
  take.durationSeconds = +((take.lastFrameTs - take.firstFrameTs) + 1 / Math.max(1, take.avgFps)).toFixed(3);
  take.encodedAt60FpsSeconds = +(take.frameCount / 60).toFixed(3);
  delete take.dir;
  // raw trace file + compact summary
  const tracePath = path.join(HERE, 'traces', `${TAG}-${take.id}-trace.json`);
  fs.writeFileSync(tracePath, JSON.stringify(trace));
  take.traceFile = path.relative(EVID, tracePath);
  take.traceSamples = trace.filter((s) => s && s.ts).length;
  const samples = trace.filter((s) => s && s.ts && s.pos);
  take.traceSummary = {
    samples: samples.length,
    firstTs: samples[0]?.ts ?? null,
    lastTs: samples.at(-1)?.ts ?? null,
    blockedSamples: samples.filter((s) => s.blocked).length,
    cols: [...new Set(samples.map((s) => s.col))].sort((a, b) => a - b),
    rows: [...new Set(samples.map((s) => s.row))].sort((a, b) => a - b),
    maxScreenOffset: {
      xMin: +Math.min(...samples.map((s) => s.render.x - s.cam.x)).toFixed(2),
      xMax: +Math.max(...samples.map((s) => s.render.x - s.cam.x)).toFixed(2),
      yMin: +Math.min(...samples.map((s) => s.render.y - s.cam.y)).toFixed(2),
      yMax: +Math.max(...samples.map((s) => s.render.y - s.cam.y)).toFixed(2),
    },
    posEnd: samples.at(-1) ? { x: +samples.at(-1).pos.x.toFixed(2), y: +samples.at(-1).pos.y.toFixed(2) } : null,
    phaseFirst: samples[0]?.phase ?? null,
    phaseLast: samples.at(-1)?.phase ?? null,
  };
  manifest.takes.push(take);
  flush();
  console.log(JSON.stringify({ take: take.id, frames: take.frameCount, span: take.spanSeconds, avgFps: take.avgFps, dur: take.durationSeconds, encoded60: take.encodedAt60FpsSeconds, blocked: take.traceSummary.blockedSamples, cols: take.traceSummary.cols }));
  return take;
}

const getState = () => ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); const m = b.getPlayerMotionDebugState(); return JSON.stringify({ pos: m.playerPosition, facing: m.facing, cam: m.cameraCenter, row: m.animationRow, col: m.animationColumn }); })()`);

try {
  await send('Page.navigate', { url: BASE_URL + '?diag015f9=' + Date.now() });
  await sleep(5400);
  await hideToolbar();
  await startNewGame(h);
  await sleep(1000);
  await hideToolbar();
  console.log('new-game region', await ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); return b.runtime.navigation.getCurrentRegion().id; })()`));
  // 真实出店（与正常玩家从店门走出到老街一致）；之后仅静默置位。
  await ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); void b.sceneTransitionController.transitionToExit('shop_to_street'); return 'exit-shop'; })()`);
  await sleep(4400);
  await hideToolbar();
  const region = await ev(`(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); return b.runtime.navigation.getCurrentRegion().id; })()`);
  if (region !== 'scene_old_street') throw new Error('not in old street: ' + region);

  // ---- 生产配置核对（只读） ----
  const cfgRaw = JSON.parse(await ev(`(() => {
    const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');
    const nav = b.runtime.navigation;
    const w = b.worldView;
    const anim = w.playerAnimator;
    const sheet = w.getPlayerAnimationDebugState ? w.getPlayerAnimationDebugState() : null;
    return JSON.stringify({
      moveSpeed: nav.getMoveSpeed(),
      motionTuning: nav.getPlayerMotionTuning(),
      walkCycleDistancePx: anim.walkCycleDistancePx,
      animatorSpec: anim.spec,
      balanceMoveSpeed: b.runtime.config.getBalance().moveSpeedUnitsPerSecond,
      balanceCollision: { halfWidth: b.runtime.config.getBalance().collisionHalfWidth, halfHeight: b.runtime.config.getBalance().collisionHalfHeight },
      region: nav.getCurrentRegion().id,
      regionGrid: { w: nav.getCurrentRegion().gridWidth, h: nav.getCurrentRegion().gridHeight, tile: nav.getCurrentRegion().tileSize },
      camera: b.cameraController.getDebugState(),
    });
  })()`));
  const walkRows = cfgRaw.animatorSpec?.walkRows ?? [];
  const framesPerCycle = walkRows.length;
  const gaitFpsDerived = +(cfgRaw.moveSpeed / cfgRaw.walkCycleDistancePx * framesPerCycle).toFixed(4);
  const swingCyclesPerSecond = +(cfgRaw.moveSpeed / cfgRaw.walkCycleDistancePx).toFixed(4);
  const stepsPerSecond = +(swingCyclesPerSecond * 2).toFixed(4);
  const frameDistancePx = +(cfgRaw.walkCycleDistancePx / framesPerCycle).toFixed(4);
  const stepDistancePx = +(cfgRaw.walkCycleDistancePx / 2).toFixed(4);
  manifest.productionConfig = {
    profileId: 'F-150-8f-10fps',
    profileSource: 'assets/scripts/presentation/animation/PlayerGaitProfile.ts PLAYER_GAIT_PRODUCTION_PROFILE (gaitFps: 10, walkRowIndices: [1..8], walkCycleDistancePx: 120, moveSpeedPxPerSecond: 150, stepDistancePx: 60)',
    runtimeRead: cfgRaw,
    moveSpeed: cfgRaw.moveSpeed,
    motionTuningSpeed: cfgRaw.motionTuning.maxSpeedPxPerSecond,
    walkCycleDistancePx: cfgRaw.walkCycleDistancePx,
    balanceMoveSpeed: cfgRaw.balanceMoveSpeed,
    framesPerCycle,
    walkRows,
    gaitFps: gaitFpsDerived,
    gaitFpsDerivation: 'distance-driven: moveSpeed 150px/s ÷ walkCycleDistancePx 120px × framesPerCycle 8 = 10 frames/s; 运行时 animatorSpec.framesPerSecond=8 是旧时间采样字段，生产按位移驱动（每15px一帧，10帧/秒），trace 行切换实测≈10Hz。',
    swingCyclesPerSecond,
    stepsPerSecond,
    frameDistancePx,
    stepDistancePx,
    gaitFpsProfileConstant: 10,
    runtimeOverridesUsed: [],
    cameraOverrideUsed: false,
    note: '仅隐藏预览 .toolbar；正常 HUD、正常跟随镜头、生产默认速度/周期/图集，无任何运行时速度或周期覆盖。',
  };
  if (cfgRaw.moveSpeed !== 150 || cfgRaw.motionTuning.maxSpeedPxPerSecond !== 150 || cfgRaw.walkCycleDistancePx !== 120 || cfgRaw.balanceMoveSpeed !== 150) throw new Error('production config mismatch: ' + JSON.stringify(cfgRaw));
  if (walkRows.join(',') !== '1,2,3,4,5,6,7,8') throw new Error('walkRows mismatch: ' + JSON.stringify(walkRows));
  if (Math.abs(gaitFpsDerived - 10) > 1e-9 || Math.abs(stepDistancePx - 60) > 1e-9 || Math.abs(frameDistancePx - 15) > 1e-9 || Math.abs(swingCyclesPerSecond - 1.25) > 1e-9) throw new Error('derived gait mismatch');
  flush();
  console.log('productionConfig', JSON.stringify({ moveSpeed: manifest.productionConfig.moveSpeed, cycle: manifest.productionConfig.walkCycleDistancePx, gaitFps: manifest.productionConfig.gaitFps, walkRows }));

  await ev(samplerCode);

  // ================= take 1: cardinal 方环 right → down → left → up =================
  {
    let cur = [];
    const setKeys = async (next) => {
      for (const k of cur) if (!next.includes(k)) await up([k]);
      for (const k of next) if (!cur.includes(k)) await down([k]);
      cur = next.slice();
    };
    await beginTake('cardinal', 'cardinal 对照：right → down → left → up 连续方环（真实键盘）', { x: 900, y: 700 }, 'right');
    markEvent('lead-idle');
    await sleep(500);
    for (const [dir, keys] of [['right', ['KeyD']], ['down', ['KeyS']], ['left', ['KeyA']], ['up', ['KeyW']]]) {
      await setKeys(keys);
      markEvent(`${dir}-keysdown`);
      await sleep(1700);
      await setKeys([]);
      markEvent(`${dir}-keysup`);
      await sleep(380);
    }
    markEvent('tail-idle');
    await endTake(750);
  }

  // ================= take 2: diagonal 连续往返（真实键盘，纯对角键） =================
  {
    let cur = [];
    const setKeys = async (next) => {
      for (const k of cur) if (!next.includes(k)) await up([k]);
      for (const k of next) if (!cur.includes(k)) await down([k]);
      cur = next.slice();
    };
    await beginTake('diagonal', 'diagonal 连续往返：down_right → up_left（返回）→ down_left 挪位 → up_right → down_left（返回）→ down_right → up_left（返回）', { x: 960, y: 800 }, 'down_right');
    markEvent('lead-idle');
    await sleep(550);
    // run 1: DR
    await setKeys(['KeyD', 'KeyS']); markEvent('DR-keysdown'); await sleep(1800); markEvent('DR-keysup');
    // run 2: UL back
    await setKeys(['KeyW', 'KeyA']); markEvent('UL1-keysdown'); await sleep(1820); markEvent('UL1-keysup');
    // short DL shift
    await setKeys(['KeyS', 'KeyA']); markEvent('DLshift-keysdown'); await sleep(550); markEvent('DLshift-keysup');
    await setKeys([]); markEvent('pause-before-UR'); await sleep(350);
    // run 3: UR
    await setKeys(['KeyW', 'KeyD']); markEvent('UR-keysdown'); await sleep(1750); markEvent('UR-keysup');
    // run 4: DL back
    await setKeys(['KeyS', 'KeyA']); markEvent('DL1-keysdown'); await sleep(1850); markEvent('DL1-keysup');
    await setKeys([]); markEvent('pause-before-DR2'); await sleep(350);
    // run 5: DR again
    await setKeys(['KeyD', 'KeyS']); markEvent('DR2-keysdown'); await sleep(1800); markEvent('DR2-keysup');
    // run 6: UL back to start-ish
    await setKeys(['KeyW', 'KeyA']); markEvent('UL2-keysdown'); await sleep(1800); markEvent('UL2-keysup');
    await setKeys([]); markEvent('tail-idle');
    await sleep(200);
    markEvent('tail-idle-mid');
    await endTake(700);
  }

  await stopSampler();
  manifest.finishedAt = new Date().toISOString();
  manifest.runtimeErrors = h.errs.slice(0, 20);
  manifest.ok = manifest.errors.length === 0 && manifest.takes.length === 2;
  flush();
  console.log('DONE', TAG, 'takes', manifest.takes.length, 'errors', manifest.errors.length, 'runtimeErrs', h.errs.length);
} catch (e) {
  manifest.errors.push('FATAL ' + String(e?.stack || e));
  console.error('FATAL', e?.stack || e);
  try { if (samplerOn) await stopSampler(); } catch { /* noop */ }
  flush();
}
try { if (current) { await send('Page.stopScreencast').catch(() => {}); current = null; } } catch { /* noop */ }
try { h.close(); } catch { /* noop */ }
process.exit(0);
