/**
 * TASK-015H — 新旧 H5 对照录制（同一脚本/输入/地图/图集；before=修复前，after=修复后）。
 * 只读实机；运行时仅做传送/诊断冻结相机；动作全为真实键盘事件；不改代码/素材。
 * 用法：PHASE=before|after CDP_PORT=95xx node record-comparison.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const EVID = path.resolve(HERE, '..');
const PHASE = process.env.PHASE || 'before';
const ROOT = `/tmp/motionvid-015h/${PHASE}`; const RAW = path.join(ROOT, 'frames');
const MAN = path.join(EVID, `h5/${PHASE}-manifest.json`);
const KEY = { KeyD: ['d', 68], KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83] };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(RAW, { recursive: true }); fs.mkdirSync(path.join(EVID, 'shots'), { recursive: true });
const manifest = { phase: PHASE, startedAt: new Date().toISOString(), note: 'TASK-015H 对照：同一脚本/输入/地图/图集；仅修复代码不同；运行时传送与固定镜头冻结为诊断需要', takes: [], errors: [] };
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9502), width: 1280, height: 720, shotsDir: path.join(EVID, 'shots') });
const { ev, send, on, sleep: hs, key, pressKey } = h;
let current = null, frameSeq = 0;
on('Page.screencastFrame', async (p) => {
  try { if (current) { const file = `f-${String(frameSeq++).padStart(5, '0')}.jpg`; fs.writeFileSync(path.join(current.dir, file), Buffer.from(p.data, 'base64')); current.frames.push({ file, ts: p.metadata.timestamp }); } } catch (e) { manifest.errors.push(String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch {}
});
const flush = () => fs.writeFileSync(MAN, JSON.stringify(manifest, null, 1));
const dbg = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState?.();return JSON.stringify({p:b.runtime.navigation.getLocationSnapshot(),cam:b.cameraController.getDebugState(),mode:b.cameraController.getMode(),motion:m});})()`));
async function startTake(id, section, title, subtitle, extra = {}) {
  const dir = path.join(RAW, id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); frameSeq = 0;
  const take = { id, section, title, subtitle, camera: 'fixed', ...extra, dir, frames: [], events: [], before: await dbg() };
  current = take; await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 }); await sleep(140); return take;
}
const mark = (label) => { if (current) current.events.push({ label, atMs: Date.now() }); };
async function endTake() {
  await sleep(140); const take = current; await send('Page.stopScreencast'); await sleep(260); current = null;
  take.after = await dbg(); take.frames.sort((a, b) => a.ts - b.ts); take.frameCount = take.frames.length;
  take.firstFrameTs = take.frames[0].ts; take.lastFrameTs = take.frames.at(-1).ts;
  const span = take.lastFrameTs - take.firstFrameTs; take.spanSeconds = +span.toFixed(3); take.avgFps = +((take.frameCount - 1) / span).toFixed(2); take.durationSeconds = +(span + 1 / take.avgFps).toFixed(3);
  for (const e of take.events) e.t = +(e.atMs / 1000 - take.firstFrameTs).toFixed(3);
  delete take.dir; manifest.takes.push(take); flush(); console.log(JSON.stringify({ id: take.id, frames: take.frameCount, dur: take.durationSeconds, fps: take.avgFps })); return take;
}
const down = async (keys) => { for (const k of keys) { const [n, v] = KEY[k]; await key('rawKeyDown', k, n, v); } };
const up = async (keys) => { for (const k of keys) { const [n, v] = KEY[k]; await key('keyUp', k, n, v); } };
async function setKeys(cur, next) { for (const k of cur) if (!next.includes(k)) await up([k]); for (const k of next) if (!cur.includes(k)) await down([k]); return next.slice(); }
const teleport = async (x, y, follow = false) => { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('down');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'down',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});${follow ? '' : 'b.cameraController.panByScreen(0,0);'}return 'ok';})()`); await sleep(140); };
async function freezeCam() { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return 'frozen';})()`); }
async function thawCam() { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(window.__origCamUpdate){b.cameraController.update=window.__origCamUpdate;window.__origCamUpdate=null;}return 'thawed';})()`); }
async function newGame(tag) { await send('Page.navigate', { url: 'http://127.0.0.1:7456/?cmp015h=' + PHASE + '-' + tag + '-' + Date.now() }); await sleep(5200); await startNewGame(h); await sleep(900); }
const DIRS = [['右', ['KeyD']], ['右上', ['KeyW', 'KeyD']], ['上', ['KeyW']], ['左上', ['KeyW', 'KeyA']], ['左', ['KeyA']], ['左下', ['KeyS', 'KeyA']], ['下', ['KeyS']], ['右下', ['KeyS', 'KeyD']]];
const custExpr = `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;return JSON.stringify({cs:rt.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,pos:rt.customerSimulation.getCustomerLocation(c.id)})),time:rt.session.getTime(),stats:rt.customerSimulation.getOperatingStatistics()});})()`;
try {
  await newGame('main'); await pressKey('KeyE', 'e', 69, 1500); await sleep(700);
  // 1) 固定镜头连续向右 3.0s（老街 y=720 长直道 900→约1470）
  await teleport(900, 720, false); await freezeCam();
  { const t = await startTake('01-fixed-right-3s', 1, '① 固定镜头 · 连续向右 3.0 秒', '老街 (900,720) → 向右；松开后自然减速；镜头冻结（诊断）', { camera: 'fixed' }); await sleep(160); mark('按下右'); await down(['KeyD']); await sleep(3000); mark('松开右 → 减速停止'); await up(['KeyD']); await sleep(350); await endTake(); }
  // 2) 八方向（每方向 0.5s；固定镜头；同一起点）
  for (let i = 0; i < 8; i++) {
    const [label, keys] = DIRS[i]; await teleport(1536, 1264, false);
    { const t = await startTake(`02-dir-${i + 1}-${label}`, 2, `② 八方向移动 · ${i + 1}/8：${label}`, '空旷点 (1536,1264)；每方向按住 0.5s；固定镜头（诊断）', { camera: 'fixed', direction: label }); await sleep(110); mark(`按下${label}`); await down(keys); await sleep(500); mark('松开'); await up(keys); await sleep(130); await endTake(); }
  }
  // 3) 连续反向 + 连续转弯
  await teleport(1536, 1264, false);
  { const t = await startTake('03-reverse-and-turn', 3, '③ 起步 / 停止 / 反向 / 连续转弯（连续输入）', '固定镜头（诊断）；右 0.6s → 停 → 右 0.45s → 立即反向左 0.65s → 停 → 八方向连续转弯（每段 140ms）', { camera: 'fixed' }); await sleep(140); mark('右 0.6s'); await down(['KeyD']); await sleep(600); mark('松开→停 0.3s'); await up(['KeyD']); await sleep(300); mark('右 0.45s'); await down(['KeyD']); await sleep(450); mark('反向：松开右，立即按左'); await up(['KeyD']); await down(['KeyA']); await sleep(650); mark('松开左→停'); await up(['KeyA']); await sleep(250); mark('连续转弯：右→右上→上→左上→左→左下→下→右下→右'); const phases = [['右', ['KeyD']], ['右上', ['KeyW', 'KeyD']], ['上', ['KeyW']], ['左上', ['KeyW', 'KeyA']], ['左', ['KeyA']], ['左下', ['KeyS', 'KeyA']], ['下', ['KeyS']], ['右下', ['KeyS', 'KeyD']], ['右', ['KeyD']]]; let pressed = []; for (const [l, ks] of phases) { pressed = await setKeys(pressed, ks); mark('转弯→' + l); await sleep(140); } await up(pressed); await sleep(260); await endTake(); }
  // 4) 老街长距离镜头跟随
  await thawCam(); await teleport(900, 720, true);
  { const t = await startTake('04-follow-long-right', 4, '④ 老街长距离镜头跟随（follow）', '同一段：向右 2.8s → 松开 0.35s；镜头随主角（死区+平滑）', { camera: 'follow' }); await sleep(150); mark('按下右 2.8s'); await down(['KeyD']); await sleep(2800); mark('松开→减速'); await up(['KeyD']); await sleep(350); await endTake(); }
  // 5) 主角 vs 顾客同屏（店内；真实备货+真实等待；同一输入）
  await newGame('npc');
  const stock = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const ui=b.shopUi;const items=rt.config.getItems();const shelfFor=(c)=>c==='category_snacks'?'shop_shelf_snacks':c==='category_stationery'?'shop_shelf_stationery':'shop_shelf_daily';for(const it of items){ui.openPurchase('supplier_market');ui.selectPurchaseItem(it.id);ui.setPurchaseQuantity(it.id,10);ui.submitPurchase();ui.closeModal();ui.openShelf(shelfFor(it.categoryId));ui.selectShelfItem(it.id);ui.setShelfQuantity(10);ui.restockSelected();ui.closeModal();}return JSON.stringify({wallet:rt.economy.getWalletBalanceCents(),stock:rt.economy.getTotalInventoryQuantity(),paused:rt.session.isPaused()});})()`));
  let waited = 0, cs = { cs: [] };
  while (waited < 50000) { cs = JSON.parse(await ev(custExpr)); if (cs.cs.some(c => c.status.startsWith('walking') && c.pos && c.pos.x > 120 && c.pos.x < 840 && c.pos.y > 170 && c.pos.y < 520)) break; await sleep(600); waited += 600; }
  manifest.setup = { stock, waitedMs: waited, customersBefore: cs };
  await down(['KeyW']); await sleep(430); await up(['KeyW']); await sleep(500);
  { const t = await startTake('05-player-vs-npc', 5, '⑤ 主角 vs 顾客同屏行走（店内 · 镜头跟随）', '真实备货→真实等待顾客到店→主角真实键盘；蓝发为顾客，收银台后为店员', { camera: 'follow' }); await sleep(140); const steps = [['右', ['KeyD'], 450], ['停', [], 250], ['左', ['KeyA'], 550], ['停', [], 250], ['上', ['KeyW'], 350], ['停', [], 200], ['下', ['KeyS'], 350], ['停', [], 200], ['右', ['KeyD'], 450], ['停', [], 250], ['左', ['KeyA'], 450], ['停', [], 400]]; let pressed = []; for (const [l, ks, ms] of steps) { pressed = await setKeys(pressed, ks); mark(l === '停' ? '松开→停' : `${l} ${ms}ms`); await sleep(ms); } await up(pressed); await sleep(150); const npcAfter = JSON.parse(await ev(custExpr)); t.npcAfter = npcAfter; manifest.setup.customersAfter = npcAfter; await endTake(); }
  manifest.finishedAt = new Date().toISOString(); manifest.ok = manifest.errors.length === 0; flush();
  console.log('DONE', PHASE, manifest.takes.length, 'errors', manifest.errors.length, 'errs', h.errs.slice(0, 3));
} catch (e) { manifest.errors.push('FATAL ' + String(e?.stack || e)); console.error('FATAL', e?.stack || e); flush(); }
try { if (current) { await send('Page.stopScreencast').catch(() => {}); current = null; } } catch {}
h.close(); process.exit(0);
