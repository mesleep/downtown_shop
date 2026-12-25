/**
 * UI-FOLLOWUP-8 — 主角移动诊断录屏（只读实机录制；不改游戏代码/素材）。
 * 通过 CDP Page.startScreencast 从真实 H5 预览页面抓 ~60fps 原始 JPEG 帧；动作全部走真实键盘事件。
 * 位置/镜头模式仅用运行时 setup（传送到已验证空旷点、snap/free 镜头），不写入任何存档/代码。
 * 输出：/tmp/motionvid/frames/<takeId>/f-xxxxx.jpg + 本目录 recording-manifest.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVID = path.resolve(HERE, '..');
const RAW = '/tmp/motionvid/frames';
const MANIFEST = path.join(EVID, 'recording-manifest.json');
const PORT = Number(process.env.CDP_PORT || 9500);
const URLBASE = 'http://127.0.0.1:7456/?motionvideo=';

fs.rmSync(RAW, { recursive: true, force: true });
fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(path.join(EVID, 'shots'), { recursive: true });
const manifest = {
  startedAt: new Date().toISOString(),
  h5Url: URLBASE,
  viewport: { width: 1280, height: 720, canvasCssHeight: 672.75, note: '录制窗口 1280x720（模拟设计分辨率）；Cocos 预览条约 47px 在顶部，合成时裁出 canvas 区域 1280x672。' },
  capture: 'Chrome CDP Page.startScreencast, JPEG q92, 1280x720, everyNthFrame=1；动作由 Input.dispatchKeyEvent 真实键盘事件驱动',
  directions: [
    { label: '右', column: 6, keys: ['KeyD'] },
    { label: '右上', column: 5, keys: ['KeyW', 'KeyD'] },
    { label: '上', column: 4, keys: ['KeyW'] },
    { label: '左上', column: 3, keys: ['KeyW', 'KeyA'] },
    { label: '左', column: 2, keys: ['KeyA'] },
    { label: '左下', column: 1, keys: ['KeyS', 'KeyA'] },
    { label: '下', column: 0, keys: ['KeyS'] },
    { label: '右下', column: 7, keys: ['KeyS', 'KeyD'] },
  ],
  takes: [],
  errors: [],
  setupNotes: [],
};
const KEYINFO = { KeyD: ['d', 68], KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83] };
let current = null;
let frameSeq = 0;
let seq = 0;

const h = await openTownHarness({ port: PORT, width: 1280, height: 720, shotsDir: path.join(EVID, 'shots') });
const { ev, send, on, sleep, key } = h;
let stopping = false;

on('Page.screencastFrame', async (p) => {
  try {
    if (current) {
      const file = `f-${String(frameSeq++).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(current.dir, file), Buffer.from(p.data, 'base64'));
      current.frames.push({ file, ts: p.metadata.timestamp });
    }
  } catch (e) { manifest.errors.push(String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch {}
});

const flushManifest = () => { manifest.savedAt = new Date().toISOString(); fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1)); };

async function newGame(tag) {
  await send('Page.navigate', { url: URLBASE + tag + '-' + Date.now() });
  await sleep(5200);
  await startNewGame(h);
  await sleep(900);
}

async function startTake(id, section, title, subtitle, extra = {}) {
  const dir = path.join(RAW, id);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  frameSeq = 0;
  const take = { id, section, title, subtitle, camera: 'fixed', ...extra, dir, frames: [], events: [], startedAt: new Date().toISOString() };
  current = take;
  current.startWallMs = Date.now();
  await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await sleep(160);
  return take;
}
function mark(label) { if (current) current.events.push({ label, atMs: Date.now() }); }
async function endTake() {
  await sleep(180);
  const take = current;
  await send('Page.stopScreencast');
  await sleep(280);
  current = null;
  take.endWallMs = Date.now();
  take.frames.sort((a, b) => a.ts - b.ts);
  take.frameCount = take.frames.length;
  if (take.frameCount >= 2) {
    take.firstFrameTs = take.frames[0].ts;
    take.lastFrameTs = take.frames[take.frames.length - 1].ts;
    const span = take.lastFrameTs - take.firstFrameTs;
    take.spanSeconds = +span.toFixed(3);
    take.avgFps = +((take.frameCount - 1) / Math.max(0.001, span)).toFixed(2);
    take.durationSeconds = +(span + 1 / Math.max(1, take.avgFps)).toFixed(3);
    for (const e of take.events) e.t = +(e.atMs / 1000 - take.firstFrameTs).toFixed(3);
    if (take.atlasStartMs) take.atlasStartT = +(take.atlasStartMs / 1000 - take.firstFrameTs).toFixed(3);
  }
  take.framesFile = path.join('h5', 'recording-manifest.json');
  delete take.dir;
  manifest.takes.push(take);
  flushManifest();
  console.log(JSON.stringify({ take: take.id, frames: take.frameCount, span: take.spanSeconds, fps: take.avgFps, events: take.events.map(e => `${e.t}: ${e.label}`) }));
  return take;
}

const stateExpr = `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const p=b.getPlayerMotionDebugState?.();return JSON.stringify({region:rt.navigation.getLocationSnapshot(),cam:b.cameraController.getDebugState(),motion:p?{p:p.playerPosition,facing:p.facing,vel:p.actualVelocity,substeps:p.substeps,blocked:p.blocked,animationState:p.animationState,animationFrame:p.animationFrame,animationRow:p.animationRow,animationMoving:p.animationMoving}:null,time:rt.session.getTime()});})()`;
async function snapState(tag) { try { const s = JSON.parse(await ev(stateExpr)); manifest.setupNotes.push({ tag, ...s }); return s; } catch (e) { manifest.errors.push('state ' + tag + ': ' + e); return null; } }
async function dbgPlayer() { try { return JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState?.();return JSON.stringify({p:b.runtime.navigation.getLocationSnapshot(),cam:b.cameraController.getDebugState(),mode:b.cameraController.getMode(),motion:m?{blocked:m.blocked,blockedNow:m.blocked,facing:m.facing,velocity:m.actualVelocity,targetVelocity:m.targetVelocity,inputMagnitude:m.inputMagnitude,substeps:m.substeps,animationState:m.animationState,animationFrame:m.animationFrame,animationRow:m.animationRow,animationMoving:m.animationMoving}:null});})()`)); } catch { return null; } }

const SETUP_PLAYER = (x, y, facing = 'down') => `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('${facing}');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'${facing}',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});return JSON.stringify({p:nav.getLocationSnapshot(),cam:b.cameraController.getDebugState()});})()`;
async function teleportFixed(x, y, facing = 'down') {
  const r = await ev(SETUP_PLAYER(x, y, facing));
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');b.cameraController.panByScreen(0,0);return b.cameraController.getMode();})()`);
  await sleep(180);
  return JSON.parse(r);
}
async function teleportFollow(x, y, facing = 'down') {
  const r = await ev(SETUP_PLAYER(x, y, facing));
  await sleep(180);
  return JSON.parse(r);
}

// 诊断录制用：正常玩法中“玩家移动会自动回 follow”。为了按要求录“镜头固定时移动”，
// 仅在固定镜头片段临时把 cameraController.update 置空（不改源码/存档），片段结束恢复。
async function freezeCamera() {
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return b.cameraController.getMode();})()`);
}
async function thawCamera() {
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(window.__origCamUpdate){b.cameraController.update=window.__origCamUpdate;window.__origCamUpdate=null;}return b.cameraController.getMode();})()`);
}
async function warmCapture(ms = 900) {
  // 预热 CDP screencast/编码器，不计入成片。
  const dir = path.join(RAW, '_warmup'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  current = { dir, frames: [], events: [] }; frameSeq = 0;
  await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await sleep(ms);
  await send('Page.stopScreencast'); await sleep(350);
  current = null; fs.rmSync(dir, { recursive: true, force: true });
}
async function down(keys) { for (const k of keys) { const [name, vk] = KEYINFO[k]; await key('rawKeyDown', k, name, vk); } }
async function up(keys) { for (const k of keys) { const [name, vk] = KEYINFO[k]; await key('keyUp', k, name, vk); } }
async function setKeys(currentKeys, nextKeys) {
  for (const k of currentKeys) if (!nextKeys.includes(k)) await up([k]);
  for (const k of nextKeys) if (!currentKeys.includes(k)) await down([k]);
  return nextKeys.slice();
}

try {
  // ---------- Load fresh game → real door E → old street ----------
  await newGame('rec');
  await h.pressKey('KeyE', 'e', 69, 1500);
  await sleep(800);
  let st = await snapState('after-real-door-to-street');
  if (!st || st.region.regionId !== 'scene_old_street') throw new Error('not on street after E: ' + JSON.stringify(st));
  await freezeCamera();
  await warmCapture(1000);
  await teleportFixed(1536, 1264, 'down');

  // =========================================================
  // 1) 八方向（空旷点 1536,1264；镜头固定；每方向按 1.0s，单独回起点）
  // =========================================================
  for (let i = 0; i < manifest.directions.length; i++) {
    const d = manifest.directions[i];
    await teleportFixed(1536, 1264, 'down');
    const before = await dbgPlayer();
    const take = await startTake(`01-dir-${i + 1}-${d.label}`, 1,
      `1 / 5 · 八方向移动（空旷位置 · 镜头固定〔诊断冻结〕）`,
      `方向 ${i + 1}/8：${d.label} · 按住约 1.0 秒（每方向均从同一位置起步）`,
      { camera: 'fixed', direction: d.label, column: d.column, keys: d.keys, before });
    await sleep(180);
    mark(`按下：${d.label}`);
    await down(d.keys);
    await sleep(1000);
    mark('松开按键 → 自然减速停止');
    await up(d.keys);
    await sleep(260);
    const after = await dbgPlayer();
    take.after = after;
    await endTake();
    take.afterTake = await dbgPlayer();
    flushManifest();
  }

  // =========================================================
  // 2) 起步 / 停止 / 反向 / 连续转弯（同一段连续输入，镜头固定，空旷点）
  // =========================================================
  await teleportFixed(1536, 1264, 'down');
  {
    const take = await startTake('02-start-stop-reverse-turn', 2,
      '2 / 5 · 起步 / 停止 / 反向 / 连续转弯（连续输入 · 镜头固定〔诊断冻结〕）',
      '起步 → 停止 → 反向 → 八方向连续转弯', { camera: 'fixed', before: await dbgPlayer() });
    await sleep(300);
    mark('静止');
    await sleep(200);
    mark('① 起步：按右 → 加速到满速');
    await down(['KeyD']); await sleep(650);
    mark('② 松开右 → 减速、滑行至停止');
    await up(['KeyD']); await sleep(450);
    mark('③ 再次起步：按右 0.55s');
    await down(['KeyD']); await sleep(550);
    mark('④ 反向：松开右，立即按左（无停顿）');
    await up(['KeyD']); await down(['KeyA']); await sleep(800);
    mark('⑤ 松开左 → 停止');
    await up(['KeyA']); await sleep(350);
    mark('⑥ 连续转弯：右→右上→上→左上→左→左下→下→右下→右（每段 180ms，不松手直转）');
    const phases = [
      ['右', ['KeyD']], ['右上', ['KeyW', 'KeyD']], ['上', ['KeyW']], ['左上', ['KeyW', 'KeyA']],
      ['左', ['KeyA']], ['左下', ['KeyS', 'KeyA']], ['下', ['KeyS']], ['右下', ['KeyS', 'KeyD']], ['右', ['KeyD']],
    ];
    let pressed = [];
    for (const [label, keys] of phases) {
      pressed = await setKeys(pressed, keys);
      mark(`转弯 · ${label}`);
      await sleep(180);
    }
    await up(pressed); await sleep(320);
    take.after = await dbgPlayer();
    await endTake();
    take.afterTake = await dbgPlayer();
    flushManifest();
  }

  // =========================================================
  // 3) 镜头跟随 vs 镜头固定（同位置、同输入；老街走廊 1200,720）
  // =========================================================
  await thawCamera();
  for (const mode of ['follow', 'fixed']) {
    if (mode === 'follow') await teleportFollow(1200, 720, 'down'); else { await teleportFixed(1200, 720, 'down'); await freezeCamera(); }
    const before = await dbgPlayer();
    const take = await startTake(`03-camera-${mode}`, 3,
      mode === 'follow' ? '3 / 5 · 镜头跟随（follow）' : '3 / 5 · 镜头固定（诊断冻结相机，不随主角）',
      '同一段输入：右 0.75s → 停 0.35s → 左 0.85s → 停 0.40s',
      { camera: mode, before });
    await sleep(260);
    mark('右 0.75s');
    await down(['KeyD']); await sleep(750);
    mark('松开 → 停止');
    await up(['KeyD']); await sleep(350);
    mark('左 0.85s');
    await down(['KeyA']); await sleep(850);
    mark('松开 → 停止');
    await up(['KeyA']); await sleep(400);
    take.after = await dbgPlayer();
    await endTake();
    take.afterTake = await dbgPlayer();
    flushManifest();
  }

  await thawCamera();
  // =========================================================
  // 4) 主角固定原地、循环播放八方向行走动画（只驱动真实图集帧；位置/镜头固定）
  // =========================================================
  await newGame('rec-atlas');
  await warmCapture(700);
  await teleportFixed(480, 150, 'down');
  {
    // 记录真实玩家图集来源 / 尺寸，并临时拦截 updatePlayer（不改源码，仅诊断录制期间）
    const patch = await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const w=b.worldView;window.__origUpdatePlayer=window.__origUpdatePlayer||w.updatePlayer.bind(w);w.updatePlayer=()=>{};const sheet=w.art.getCharacterCell('player',0,0);return JSON.stringify({sprite:!!w.playerSprite,art:!!w.art,cell:!!sheet,root:w.playerRoot.position,screen:(()=>{const c=document.querySelector('canvas').getBoundingClientRect();return {x:c.x,y:c.y,w:c.width,h:c.height};})(),cam:b.cameraController.getDebugState()});})()`);
    console.log('atlas patch', patch);
    const take = await startTake('04-inplace-eight-dir-atlas-animation', 4,
      '4 / 5 · 主角固定原地 · 八方向行走动画循环（排除移动与镜头干扰）',
      '位置固定 · 镜头固定 · 仅切换真实主角图集帧（4 帧循环 @12fps，对应满速 192px/s 的 64px/周期）',
      { camera: 'fixed', before: await dbgPlayer() });
    // 页面内动画：8 方向 × 1.0s；每个方向从第 1 帧(contact)开始，12fps ×4帧循环
    await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const w=b.worldView;const order=[['右',6],['右上',5],['上',4],['左上',3],['左',2],['左下',1],['下',0],['右下',7]];window.__atlasDemo={start:0,timer:null,idx:0,frame:0,order};window.__startAtlasDemo=()=>{window.__atlasDemo.start=performance.now();clearInterval(window.__atlasDemo.timer);const tick=()=>{const el=performance.now()-window.__atlasDemo.start;const idx=Math.min(7,Math.floor(el/1000));const local=el-idx*1000;const f=Math.floor(local/(1000/12))%4;const [label,col]=order[idx];const sf=w.art.getCharacterCell('player',col,[1,2,3,4][f]);if(sf){w.playerSprite.spriteFrame=sf;w.playerCellKey='atlas-demo';}window.__atlasDemo.idx=idx;window.__atlasDemo.frame=f;window.__atlasDemo.label=label;};window.__atlasDemo.timer=setInterval(tick,1000/60);tick();};window.__stopAtlasDemo=()=>{clearInterval(window.__atlasDemo.timer);window.__atlasDemo.timer=null;};return 'ready';})()`);
    await sleep(250);
    take.atlasStartMs = Date.now();
    await ev(`window.__startAtlasDemo(); 'started'`);
    mark('开始原地八方向行走动画');
    const dirs = ['右', '右上', '上', '左上', '左', '左下', '下', '右下'];
    for (let i = 0; i < 8; i++) {
      if (i > 0) { /* 时间标签由 Python 用 atlasStartT + i*1.0s 生成，这里只等 */ }
    }
    await sleep(8100);
    await ev(`window.__stopAtlasDemo(); 'stopped'`);
    take.atlasEndMs = Date.now();
    await sleep(200);
    take.after = await dbgPlayer();
    await endTake();
    const info = await ev(`JSON.stringify({idx:window.__atlasDemo.idx,frame:window.__atlasDemo.frame,label:window.__atlasDemo.label})`);
    take.atlasEndState = JSON.parse(info);
    await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(window.__origUpdatePlayer){b.worldView.updatePlayer=window.__origUpdatePlayer;window.__origUpdatePlayer=null;}return 'restored';})()`);
    flushManifest();
  }

  // =========================================================
  // 5) NPC 与主角同屏行走（店内，真实备货→等真实顾客；镜头跟随）
  // =========================================================
  await newGame('rec-npc');
  {
    const stock = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const ui=b.shopUi;const items=rt.config.getItems();const shelfFor=(c)=>c==='category_snacks'?'shop_shelf_snacks':c==='category_stationery'?'shop_shelf_stationery':'shop_shelf_daily';for(const it of items){ui.openPurchase('supplier_market');ui.selectPurchaseItem(it.id);ui.setPurchaseQuantity(it.id,10);ui.submitPurchase();ui.closeModal();ui.openShelf(shelfFor(it.categoryId));ui.selectShelfItem(it.id);ui.setShelfQuantity(10);ui.restockSelected();ui.closeModal();}return JSON.stringify({wallet:rt.economy.getWalletBalanceCents(),stock:rt.economy.getTotalInventoryQuantity(),paused:rt.session.isPaused()});})()`));
    console.log('stock', JSON.stringify(stock));
    manifest.setupNotes.push({ tag: 'npc-stock', ...stock });
    // Wait for real customers (no time skip) and one walking in visible shop area.
    const custExpr = `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const cs=rt.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,orderId:c.orderId,pos:rt.customerSimulation.getCustomerLocation(c.id),plan:c.plan?c.plan.lines.map(l=>l.itemId):null}));return JSON.stringify({cs,time:rt.session.getTime(),stats:rt.customerSimulation.getOperatingStatistics()});})()`;
    let waited = 0; let cs = { cs: [] };
    while (waited < 50000) {
      cs = JSON.parse(await ev(custExpr));
      const walkingVisible = cs.cs.some(c => c.status.startsWith('walking') && c.pos && c.pos.x > 120 && c.pos.x < 840 && c.pos.y > 170 && c.pos.y < 520);
      if (walkingVisible) break;
      await sleep(600); waited += 600;
    }
    manifest.setupNotes.push({ tag: 'npc-wait', waitedMs: waited, snapshot: cs });
    console.log('customers after wait', waited, JSON.stringify(cs).slice(0, 600));
    // Move player up toward aisles with real keys before the take (outside recording); keep camera follow.
    await down(['KeyW']); await sleep(430); await up(['KeyW']); await sleep(500);
    const before = await dbgPlayer();
    const take = await startTake('05-player-vs-customers', 5,
      '5 / 5 · 主角 vs 顾客同屏行走（店内 · 镜头跟随）',
      '真实备货后等待顾客到店；主角真实键盘行走，同屏可见正在行走的顾客',
      { camera: 'follow', before, customerWaitMs: waited });
    const steps = [
      ['右', ['KeyD'], 480], ['停', [], 350], ['左', ['KeyA'], 560], ['停', [], 300],
      ['上', ['KeyW'], 420], ['停', [], 250], ['下', ['KeyS'], 420], ['停', [], 250],
      ['右', ['KeyD'], 480], ['停', [], 300], ['左', ['KeyA'], 500], ['停', [], 450],
    ];
    let pressed = [];
    for (const [label, keys, ms] of steps) {
      pressed = await setKeys(pressed, keys);
      mark(label === '停' ? '松开 → 停' : `${label} ${ms}ms`);
      await sleep(ms);
    }
    await up(pressed); await sleep(200);
    const after = await dbgPlayer();
    take.after = after;
    const npcAfter = JSON.parse(await ev(custExpr));
    take.npcAfter = npcAfter;
    await endTake();
    flushManifest();
    manifest.setupNotes.push({ tag: 'npc-take-result', before: before?.p, after: after?.p, npcAfter: { cs: npcAfter.cs, stats: npcAfter.stats, time: npcAfter.time } });
    console.log('npc after', JSON.stringify(npcAfter).slice(0, 700));
  }

  manifest.finishedAt = new Date().toISOString();
  manifest.ok = manifest.errors.length === 0;
  flushManifest();
  console.log('DONE takes=' + manifest.takes.length + ' errors=' + manifest.errors.length);
  console.log('errs', h.errs.slice(0, 5));
} catch (e) {
  manifest.errors.push('FATAL ' + String(e?.stack || e));
  console.error('FATAL', e?.stack || e);
  try { if (current) { await send('Page.stopScreencast').catch(() => {}); current = null; } } catch {}
  flushManifest();
}
h.close();
process.exit(0);
