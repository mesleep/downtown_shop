/**
 * TASK-015I / 015F 步态审核录像（真实 H5；同脚本同输入；带逐帧步态 trace 供放大 PiP 使用）。
 * 用法：TAG=015i-base-step-v1 CDP_PORT=9506 node record-gait-review.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const EVID = path.resolve(HERE, '..');
const TAG = process.env.TAG || 'draft'; const ROOT = `/tmp/gaitvid/${TAG}`; const RAW = path.join(ROOT, 'frames');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(RAW, { recursive: true });
const manifest = { tag: TAG, startedAt: new Date().toISOString(), note: 'TASK-015I Stardew 式四拍步态审核录像；真实 H5 60Hz；传送仅用于摆位；固定镜头段冻结相机；动作全为真实键盘', takes: [], errors: [] };
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9506), width: 1280, height: 720, shotsDir: path.join(EVID, 'shots') });
const { ev, send, on, key, pressKey, sleep: hs } = h;
const hkey = async (code, name, vk, type) => key(type, code, name, vk);
const KEY = { KeyD: ['d', 68], KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83] };
const down = async (ks) => { for (const c of ks) { const [n, v] = KEY[c]; await hkey(c, n, v, 'rawKeyDown'); } };
const up = async (ks) => { for (const c of ks) { const [n, v] = KEY[c]; await hkey(c, n, v, 'keyUp'); } };
const setKeys = async (cur, next) => { for (const c of cur) if (!next.includes(c)) await up([c]); for (const c of next) if (!cur.includes(c)) await down([c]); return next.slice(); };
let current = null; let seq = 0; let trace = []; let traceOn = false;
const SAMPLE = `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState();return JSON.stringify({ts:Date.now()/1000,substeps:m.substeps,locomotion:m.locomotion,stepDistance:m.stepDistance,inputX:m.inputX,inputY:m.inputY,velocity:m.actualVelocity,position:m.playerPosition,renderPosition:m.renderPosition,renderAlpha:m.renderAlpha,animationFrame:m.animationFrame,animationRow:m.animationRow,animationMoving:m.animationMoving,animationPhaseCycles:m.animationPhaseCycles,cameraCenter:m.cameraCenter,animationState:m.animationState});})()`;
async function traceLoop() { while (traceOn) { try { if (current) trace.push(JSON.parse(await ev(SAMPLE))); } catch {} await sleep(16); } }
const flush = () => fs.writeFileSync(path.join(EVID, 'h5', `${TAG}-manifest.json`), JSON.stringify(manifest, null, 1));
on('Page.screencastFrame', async (p) => {
  try { if (current) { const file = `f-${String(seq++).padStart(5, '0')}.jpg`; fs.writeFileSync(path.join(current.dir, file), Buffer.from(p.data, 'base64')); current.frames.push({ file, ts: +p.metadata.timestamp.toFixed(5) }); } } catch (e) { manifest.errors.push(String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch {}
});
async function startTake(id, section, title, subtitle, camera = 'fixed') {
  const dir = path.join(RAW, id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); seq = 0; trace = [];
  const take = { id, section, title, subtitle, camera, dir, frames: [], events: [], trace: [] }; current = take;
  await send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 }); await sleep(150); return take;
}
const mark = (label) => { if (current) current.events.push({ label, t: +(Date.now() / 1000).toFixed(3) }); };
async function endTake() {
  await sleep(160); const take = current; await send('Page.stopScreencast'); await sleep(280); current = null;
  take.frames.sort((a, b) => a.ts - b.ts); take.frameCount = take.frames.length;
  take.firstFrameTs = take.frames[0].ts; take.lastFrameTs = take.frames.at(-1).ts;
  const span = take.lastFrameTs - take.firstFrameTs; take.spanSeconds = +span.toFixed(3); take.avgFps = +((take.frameCount - 1) / span).toFixed(2); take.durationSeconds = +(span + 1 / take.avgFps).toFixed(3);
  for (const e of take.events) e.tTake = +(e.t - take.firstFrameTs).toFixed(3);
  take.trace = trace.slice(); delete take.dir; manifest.takes.push(take); flush(); console.log(JSON.stringify({ id: take.id, frames: take.frameCount, dur: take.durationSeconds, fps: take.avgFps, trace: take.trace.length }));
  return take;
}
const teleport = async (x, y, follow = false) => { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('down');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'down',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});${follow ? '' : 'b.cameraController.panByScreen(0,0);'}return 'ok';})()`); await sleep(160); };
const freezeCam = async () => ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return 'frozen';})()`);
const thawCam = async () => ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(window.__origCamUpdate){b.cameraController.update=window.__origCamUpdate;window.__origCamUpdate=null;}return 'thawed';})()`);
const DIRS = [['右', ['KeyD']], ['右上', ['KeyW', 'KeyD']], ['上', ['KeyW']], ['左上', ['KeyW', 'KeyA']], ['左', ['KeyA']], ['左下', ['KeyS', 'KeyA']], ['下', ['KeyS']], ['右下', ['KeyS', 'KeyD']]];
try {
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/?gait=' + TAG + '-' + Date.now() }); await sleep(5200); await startNewGame(h); await sleep(900);
  await pressKey('KeyE', 'e', 69, 1500); await sleep(700);
  traceOn = true; traceLoop();
  // 1) 固定镜头连续右移 3s（核心：检查步态节奏/弹簧腿）
  await teleport(900, 720, false); await freezeCam();
  { await startTake('01-fixed-right-3s', 1, '① 固定镜头 · 连续右移 3.0s（步态主检）', '老街 (900,720)；真实 WASD 右 3.0s → 松开；镜头冻结（诊断）'); await sleep(180); mark('D down'); await down(['KeyD']); await sleep(3000); mark('D up'); await up(['KeyD']); await sleep(360); await endTake(); }
  // 2) 八方向
  for (let i = 0; i < 8; i++) {
    const [label, ks] = DIRS[i]; await teleport(1536, 1264, false);
    { await startTake(`02-dir-${i + 1}-${label}`, 2, `② 八方向 · ${i + 1}/8：${label}`, '空旷点 (1536,1264)；按住 0.9s → 松开；固定镜头（诊断）'); await sleep(140); mark('down'); await down(ks); await sleep(900); mark('up'); await up(ks); await sleep(170); await endTake(); }
  }
  // 3) 起步/停止/反向/连续转弯
  await teleport(1536, 1264, false);
  { await startTake('03-reverse-and-turn', 3, '③ 起步 / 停止 / 反向 / 连续转弯', '固定镜头（诊断）；右 0.6s → 停 0.3s → 右 0.45s → 立即反向左 0.65s → 停 → 八方向连续转弯 140ms/段'); await sleep(160); mark('右 0.6s'); await down(['KeyD']); await sleep(600); mark('停 0.3s'); await up(['KeyD']); await sleep(300); mark('右 0.45s'); await down(['KeyD']); await sleep(450); mark('反向左 0.65s'); await up(['KeyD']); await down(['KeyA']); await sleep(650); mark('停 0.25s'); await up(['KeyA']); await sleep(250); mark('连续转弯'); const phases = [['右', ['KeyD']], ['右上', ['KeyW', 'KeyD']], ['上', ['KeyW']], ['左上', ['KeyW', 'KeyA']], ['左', ['KeyA']], ['左下', ['KeyS', 'KeyA']], ['下', ['KeyS']], ['右下', ['KeyS', 'KeyD']], ['右', ['KeyD']]]; let pressed = []; for (const [l, kk] of phases) { pressed = await setKeys(pressed, kk); mark('转→' + l); await sleep(140); } await up(pressed); await sleep(260); await endTake(); }
  // 4) follow 长距离
  await thawCam(); await teleport(900, 720, true);
  { await startTake('04-follow-long-right', 4, '④ 老街长距离跟随 · 右移 2.8s', 'follow 镜头；真实 WASD 右 2.8s → 松开 0.35s', 'follow'); await sleep(160); mark('D down 2.8s'); await down(['KeyD']); await sleep(2800); mark('D up'); await up(['KeyD']); await sleep(350); await endTake(); }
  traceOn = false; manifest.finishedAt = new Date().toISOString(); manifest.ok = manifest.errors.length === 0; flush();
  console.log('DONE', TAG, manifest.takes.length, 'errors', manifest.errors.length, 'errs', h.errs.slice(0, 4));
} catch (e) { traceOn = false; manifest.errors.push('FATAL ' + String(e?.stack || e)); console.error('FATAL', e?.stack || e); flush(); }
try { if (current) { await send('Page.stopScreencast').catch(() => {}); current = null; } } catch {}
h.close(); process.exit(0);
