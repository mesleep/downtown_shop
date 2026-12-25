/**
 * TASK-015F-1 — 新主角向右 9 帧原型 H5 对照录像（真实 H5；固定镜头；运行时速度覆盖；带 trace 供放大 PiP）。
 * 用法：TAG=015f1-v1 CDP_PORT=9507 node record-015f1.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const EVID = path.resolve(HERE, '..'); const TAG = process.env.TAG || '015f1-v1';
const ROOT = `/tmp/gaitvid/${TAG}`; const RAW = path.join(ROOT, 'frames'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(RAW, { recursive: true });
const manifest = { tag: TAG, startedAt: new Date().toISOString(), note: 'TASK-015F-1 主角向右 9 帧原型；真实 H5；固定镜头（诊断冻结）；传送仅摆位；速度用运行时覆盖；左向为 prototype-mirror（架构师同意）', takes: [], errors: [] };
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9507), width: 1280, height: 720, shotsDir: path.join(EVID, 'shots') });
const { ev, send, on, key, pressKey } = h;
const KEY = { KeyD: ['d', 68], KeyA: ['a', 65] };
const down = async (ks) => { for (const c of ks) { const [n, v] = KEY[c]; await key('rawKeyDown', c, n, v); } };
const up = async (ks) => { for (const c of ks) { const [n, v] = KEY[c]; await key('keyUp', c, n, v); } };
let current = null, seq = 0, trace = [], traceOn = false;
const SAMPLE = `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState();const nav=b.runtime.navigation;return JSON.stringify({ts:Date.now()/1000,substeps:m.substeps,locomotion:m.locomotion,stepDistance:m.stepDistance,inputX:m.inputX,inputY:m.inputY,velocity:m.actualVelocity,position:m.playerPosition,renderPosition:m.renderPosition,renderAlpha:m.renderAlpha,animationFrame:m.animationFrame,animationRow:m.animationRow,animationMoving:m.animationMoving,animationPhaseCycles:m.animationPhaseCycles,cameraCenter:m.cameraCenter,animationState:m.animationState,speed:nav.getMoveSpeed()});})()`;
async function traceLoop() { while (traceOn) { try { if (current) trace.push(JSON.parse(await ev(SAMPLE))); } catch {} await sleep(16); } }
const flush = () => fs.writeFileSync(path.join(HERE, `${TAG}-manifest.json`), JSON.stringify(manifest, null, 1));
on('Page.screencastFrame', async (p) => {
  try { if (current) { const file = `f-${String(seq++).padStart(5, '0')}.jpg`; fs.writeFileSync(path.join(current.dir, file), Buffer.from(p.data, 'base64')); current.frames.push({ file, ts: +p.metadata.timestamp.toFixed(5) }); } } catch (e) { manifest.errors.push(String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch {}
});
async function startTake(id, section, title, subtitle) {
  const dir = path.join(RAW, id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); seq = 0; trace = [];
  const take = { id, section, title, subtitle, dir, frames: [], events: [], trace: [] }; current = take;
  await send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 }); await sleep(160); return take;
}
const mark = (label) => { if (current) current.events.push({ label, t: +(Date.now() / 1000).toFixed(3) }); };
async function endTake() {
  await sleep(150); const take = current; await send('Page.stopScreencast'); await sleep(280); current = null;
  take.frames.sort((a, b) => a.ts - b.ts); take.frameCount = take.frames.length; take.firstFrameTs = take.frames[0].ts; take.lastFrameTs = take.frames.at(-1).ts;
  const span = take.lastFrameTs - take.firstFrameTs; take.spanSeconds = +span.toFixed(3); take.avgFps = +((take.frameCount - 1) / span).toFixed(2); take.durationSeconds = +(span + 1 / take.avgFps).toFixed(3);
  for (const e of take.events) e.tTake = +(e.t - take.firstFrameTs).toFixed(3);
  take.trace = trace.slice(); delete take.dir; manifest.takes.push(take); flush();
  console.log(JSON.stringify({ id: take.id, frames: take.frameCount, dur: take.durationSeconds, fps: take.avgFps, trace: take.trace.length, speed: take.trace.at(-1)?.speed })); return take;
}
const teleport = async (x, y) => { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('right');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'right',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});b.cameraController.panByScreen(0,0);return 'ok';})()`); await sleep(170); };
const freezeCam = async () => ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return 'frozen';})()`);
const setSpeed = async (v) => { const got = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');b.runtime.navigation.motionTuning.maxSpeedPxPerSecond=${v};return JSON.stringify({speed:b.runtime.navigation.getMoveSpeed()});})()`)); return got.speed; };
try {
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/?gait015f=' + TAG + '-' + Date.now() }); await sleep(5200); await startNewGame(h); await sleep(900);
  await pressKey('KeyE', 'e', 69, 1500); await sleep(700);
  traceOn = true; traceLoop();
  await teleport(900, 720); await freezeCam();
  // 预热（不录制）：首次进入新 9 行图集后先走 1.2s，避免首 take 受初载/缓存抖动影响（之前首 take 仅 45.6fps）
  await setSpeed(192); await down(['KeyD']); await sleep(1200); await up(['KeyD']); await sleep(500); await teleport(900, 720); await sleep(300);
  // 1) 192px/s（默认生产速度，不覆盖）
  await setSpeed(192);
  { await startTake('01-new-right-192', 1, '② 新八帧 @192px/s（默认生产速度；24fps；L=32 C=64）', '老街 (900,720)；固定镜头（诊断冻结）；右 3.0s → 松开 0.35s；8 帧/64px'); await sleep(170); mark('D down'); await down(['KeyD']); await sleep(3000); mark('D up'); await up(['KeyD']); await sleep(350); await endTake(); }
  // 2) 128px/s
  await teleport(900, 720); await setSpeed(128);
  { await startTake('02-new-right-128', 2, '③ 新八帧 @128px/s（运行时覆盖；16fps；L=32 C=64）', '同一地点/输入：右 3.0s → 松开 0.35s；生产默认仍 192px/s'); await sleep(170); mark('D down'); await down(['KeyD']); await sleep(3000); mark('D up'); await up(['KeyD']); await sleep(350); await endTake(); }
  // 3) 102.4px/s
  await teleport(900, 720); await setSpeed(102.4);
  { await startTake('03-new-right-1024', 3, '④ 新八帧 @102.4px/s（运行时覆盖；12.8fps；L=32 C=64）', '同一地点/输入：右 3.0s → 松开 0.35s；生产默认仍 192px/s'); await sleep(170); mark('D down'); await down(['KeyD']); await sleep(3000); mark('D up'); await up(['KeyD']); await sleep(350); await endTake(); }
  // 4) 起步/停止/反向（192；左向 prototype-mirror）
  await teleport(900, 720); await setSpeed(192);
  { await startTake('04-new-start-stop-reverse', 4, '⑤ 新步态：起步 / 停止 / 反向（左向=prototype-mirror 临时水平镜像）', '右 0.7s → 松开 0.35s → 右 0.45s → 立即反向左 1.1s → 松开 0.4s；固定镜头；镜像是原型阶段临时测试，不代表正式左向美术'); await sleep(170); mark('D down 0.7s'); await down(['KeyD']); await sleep(700); mark('D up → stop 0.35s'); await up(['KeyD']); await sleep(350); mark('D down 0.45s'); await down(['KeyD']); await sleep(450); mark('reverse: D up + A down'); await up(['KeyD']); await down(['KeyA']); await sleep(1100); mark('A up'); await up(['KeyA']); await sleep(400); await endTake(); }
  await setSpeed(192); traceOn = false; manifest.finishedAt = new Date().toISOString(); manifest.ok = manifest.errors.length === 0; flush();
  console.log('DONE', TAG, manifest.takes.length, 'errors', manifest.errors.length, 'errs', h.errs.slice(0, 5));
} catch (e) { traceOn = false; manifest.errors.push('FATAL ' + String(e?.stack || e)); console.error('FATAL', e?.stack || e); flush(); }
try { if (current) { await send('Page.stopScreencast').catch(() => {}); current = null; } } catch {}
h.close(); process.exit(0);
