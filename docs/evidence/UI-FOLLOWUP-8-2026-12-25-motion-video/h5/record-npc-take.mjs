/** UI-FOLLOWUP-8 §5 单段补录（fresh Chrome）：NPC 与主角同屏行走；不修改代码/素材。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const EVID = path.resolve(HERE, '..');
const RAW = '/tmp/motionvid/frames'; const OUT = path.join(EVID, 'npc-take.json');
const KEYINFO = { KeyD: ['d', 68], KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83] };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9501), width: 1280, height: 720, shotsDir: path.join(EVID, 'shots') });
const { ev, send, on, key, pressKey } = h;
let current = null, frameSeq = 0;
on('Page.screencastFrame', async (p) => {
  try { if (current) { const file = `f-${String(frameSeq++).padStart(5, '0')}.jpg`; fs.writeFileSync(path.join(current.dir, file), Buffer.from(p.data, 'base64')); current.frames.push({ file, ts: p.metadata.timestamp }); } } catch (e) { current?.errors.push(String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch {}
});
const down = async (keys) => { for (const k of keys) { const [n, v] = KEYINFO[k]; await key('rawKeyDown', k, n, v); } };
const up = async (keys) => { for (const k of keys) { const [n, v] = KEYINFO[k]; await key('keyUp', k, n, v); } };
async function setKeys(cur, next) { for (const k of cur) if (!next.includes(k)) await up([k]); for (const k of next) if (!cur.includes(k)) await down([k]); return next.slice(); }
const dbg = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({p:b.runtime.navigation.getLocationSnapshot(),cam:b.cameraController.getDebugState(),mode:b.cameraController.getMode()});})()`));
const custExpr = `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const cs=rt.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,orderId:c.orderId,pos:rt.customerSimulation.getCustomerLocation(c.id),plan:c.plan?c.plan.lines.map(l=>l.itemId):null}));return JSON.stringify({cs,time:rt.session.getTime(),stats:rt.customerSimulation.getOperatingStatistics()});})()`;
const out = { startedAt: new Date().toISOString(), steps: [] };
try {
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/?npc=' + Date.now() });
  await sleep(5200); await startNewGame(h); await sleep(900);
  const stock = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const ui=b.shopUi;const items=rt.config.getItems();const shelfFor=(c)=>c==='category_snacks'?'shop_shelf_snacks':c==='category_stationery'?'shop_shelf_stationery':'shop_shelf_daily';for(const it of items){ui.openPurchase('supplier_market');ui.selectPurchaseItem(it.id);ui.setPurchaseQuantity(it.id,10);ui.submitPurchase();ui.closeModal();ui.openShelf(shelfFor(it.categoryId));ui.selectShelfItem(it.id);ui.setShelfQuantity(10);ui.restockSelected();ui.closeModal();}return JSON.stringify({wallet:rt.economy.getWalletBalanceCents(),stock:rt.economy.getTotalInventoryQuantity(),paused:rt.session.isPaused()});})()`));
  out.stock = stock; console.log('stock', JSON.stringify(stock));
  let waited = 0; let cs = { cs: [] };
  while (waited < 50000) {
    cs = JSON.parse(await ev(custExpr));
    const walkingVisible = cs.cs.some(c => c.status.startsWith('walking') && c.pos && c.pos.x > 120 && c.pos.x < 840 && c.pos.y > 170 && c.pos.y < 520);
    if (walkingVisible) break;
    await sleep(600); waited += 600;
  }
  out.waitedMs = waited; out.preCustomers = cs; console.log('customers after wait', waited, JSON.stringify(cs).slice(0, 500));
  await down(['KeyW']); await sleep(430); await up(['KeyW']); await sleep(500);
  const before = await dbg();
  const dir = path.join(RAW, '05-player-vs-customers'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  frameSeq = 0;
  const take = { id: '05-player-vs-customers', section: 5, title: '5 / 5 · 主角 vs 顾客同屏行走（店内 · 镜头跟随）', subtitle: '真实备货后等待顾客到店；主角真实键盘行走，同屏可见正在行走的顾客', camera: 'follow', before, dir, frames: [], events: [] };
  current = take; const startWallMs = Date.now();
  await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  const mark = (label) => take.events.push({ label, atMs: Date.now() });
  await sleep(160);
  const steps = [
    ['右', ['KeyD'], 480], ['停', [], 350], ['左', ['KeyA'], 560], ['停', [], 300],
    ['上', ['KeyW'], 420], ['停', [], 250], ['下', ['KeyS'], 420], ['停', [], 250],
    ['右', ['KeyD'], 480], ['停', [], 300], ['左', ['KeyA'], 500], ['停', [], 450],
  ];
  let pressed = [];
  for (const [label, keys, ms] of steps) { pressed = await setKeys(pressed, keys); mark(label === '停' ? '松开 → 停' : `${label} ${ms}ms`); await sleep(ms); }
  await up(pressed); await sleep(200);
  const after = await dbg(); const npcAfter = JSON.parse(await ev(custExpr));
  await sleep(180); await send('Page.stopScreencast'); await sleep(300); current = null;
  take.endWallMs = Date.now(); take.frames.sort((a, b) => a.ts - b.ts);
  take.frameCount = take.frames.length; take.firstFrameTs = take.frames[0]?.ts; take.lastFrameTs = take.frames.at(-1)?.ts;
  const span = take.lastFrameTs - take.firstFrameTs; take.spanSeconds = +span.toFixed(3); take.avgFps = +((take.frameCount - 1) / span).toFixed(2); take.durationSeconds = +(span + 1 / take.avgFps).toFixed(3);
  for (const e of take.events) e.t = +(e.atMs / 1000 - take.firstFrameTs).toFixed(3);
  take.after = after; take.npcAfter = npcAfter; delete take.dir;
  out.take = take; out.npcAfter = npcAfter; out.after = after;
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ take: take.id, frames: take.frameCount, span: take.spanSeconds, fps: take.avgFps, after: after.p.position, before: before.p.position, npcAfter: npcAfter.cs }));
  console.log('errs', h.errs.slice(0, 4));
} catch (e) { out.error = String(e?.stack || e); fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.error('ERR', e); }
h.close(); process.exit(0);
