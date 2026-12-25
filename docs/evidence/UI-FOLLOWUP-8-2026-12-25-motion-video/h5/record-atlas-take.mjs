/** UI-FOLLOWUP-8 §4 单段补录：主角固定在 (480,260) 原地，仅切换真实图集帧循环演示八方向（无移动输入/镜头固定）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const EVID = path.resolve(HERE, '..');
const RAW = '/tmp/motionvid/frames'; const OUT = path.join(EVID, 'atlas-take.json');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9500), width: 1280, height: 720, shotsDir: path.join(EVID, 'shots') });
const { ev, send, on, pressKey } = h;
let current = null, frameSeq = 0;
on('Page.screencastFrame', async (p) => {
  try { if (current) { const file = `f-${String(frameSeq++).padStart(5, '0')}.jpg`; fs.writeFileSync(path.join(current.dir, file), Buffer.from(p.data, 'base64')); current.frames.push({ file, ts: p.metadata.timestamp }); } } catch (e) { current?.errors.push(String(e)); }
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch {}
});
const dbg = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const w=b.worldView;return JSON.stringify({p:b.runtime.navigation.getLocationSnapshot(),cam:b.cameraController.getDebugState(),mode:b.cameraController.getMode(),root:w.playerRoot.position,labelPos:w.playerLabel.position,anim:w.getPlayerAnimationDebugState?.()});})()`));
const out = { startedAt: new Date().toISOString(), steps: [] };
try {
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/?atlasrec=' + Date.now() }); await sleep(5200); await startNewGame(h); await sleep(900);
  // warm capture
  { const dir = path.join(RAW, '_warmup'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); current = { dir, frames: [], events: [] }; frameSeq = 0; await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 }); await sleep(750); await send('Page.stopScreencast'); await sleep(350); current = null; fs.rmSync(dir, { recursive: true, force: true }); }
  // teleport to clear floor spot (480,260): no “E 回到老街” prompt there; snap+freeze camera at (480,336.5)
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:480,y:260});nav.location.setFacing('down');nav.resetPlayerMotion();b.worldView.updatePlayer({x:480,y:260},'down',0);b.cameraController.snapToPlayer(reg,{x:480,y:260});b.cameraController.panByScreen(0,0);return 'set';})()`); await sleep(200);
  const patch = await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const w=b.worldView;window.__origUpdatePlayer=w.updatePlayer.bind(w);w.updatePlayer=()=>{};const order=[['右',6],['右上',5],['上',4],['左上',3],['左',2],['左下',1],['下',0],['右下',7]];window.__atlasDemo={start:0,timer:null,idx:0,frame:0,label:'',order};window.__startAtlasDemo=()=>{window.__atlasDemo.start=performance.now();clearInterval(window.__atlasDemo.timer);const tick=()=>{const el=performance.now()-window.__atlasDemo.start;const idx=Math.min(7,Math.floor(el/1000));const local=el-idx*1000;const f=Math.floor(local/(1000/12))%4;const [label,col]=order[idx];const sf=w.art.getCharacterCell('player',col,[1,2,3,4][f]);if(sf){w.playerSprite.spriteFrame=sf;w.playerCellKey='atlas-demo';}window.__atlasDemo.idx=idx;window.__atlasDemo.frame=f;window.__atlasDemo.label=label;};window.__atlasDemo.timer=setInterval(tick,1000/60);tick();};window.__stopAtlasDemo=()=>{clearInterval(window.__atlasDemo.timer);window.__atlasDemo.timer=null;};return JSON.stringify({beforeSprite:w.playerSprite.spriteFrame?.name??null,cellOk:!!w.art.getCharacterCell('player',0,0),cam:b.cameraController.getDebugState()});})()`);
  console.log('patch', patch);
  const before = await dbg();
  const dir = path.join(RAW, '04-inplace-eight-dir-atlas-animation'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); frameSeq = 0;
  const take = { id: '04-inplace-eight-dir-atlas-animation', section: 4, title: '4 / 5 · 主角固定原地 · 八方向行走动画循环（排除移动与镜头干扰）', subtitle: '位置固定 · 镜头固定 · 仅切换真实主角图集帧（4 帧循环 @12fps，对应满速 192px/s 的 64px/周期）', camera: 'fixed', before, dir, frames: [], events: [] };
  current = take;
  await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await sleep(220);
  take.atlasStartMs = Date.now();
  await ev(`window.__startAtlasDemo(); 'started'`);
  take.events = [{ label: '开始原地八方向行走动画', atMs: take.atlasStartMs }];
  await sleep(8150);
  await ev(`window.__stopAtlasDemo(); 'stopped'`);
  await sleep(220);
  const after = await dbg();
  const atlasEnd = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const w=b.worldView;return JSON.stringify({idx:window.__atlasDemo.idx,frame:window.__atlasDemo.frame,label:window.__atlasDemo.label,sprite:w.playerSprite?.spriteFrame?.name??null});})()`));
  await send('Page.stopScreencast'); await sleep(350); current = null;
  take.frames.sort((a, b) => a.ts - b.ts); take.frameCount = take.frames.length; take.firstFrameTs = take.frames[0].ts; take.lastFrameTs = take.frames.at(-1).ts;
  const span = take.lastFrameTs - take.firstFrameTs; take.spanSeconds = +span.toFixed(3); take.avgFps = +((take.frameCount - 1) / span).toFixed(2); take.durationSeconds = +(span + 1 / take.avgFps).toFixed(3);
  for (const e of take.events) e.t = +(e.atMs / 1000 - take.firstFrameTs).toFixed(3);
  take.atlasStartT = +(take.atlasStartMs / 1000 - take.firstFrameTs).toFixed(3);
  take.after = after; take.atlasEnd = atlasEnd; take.framesFile = 'h5/recording-manifest.json'; delete take.dir;
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(window.__origUpdatePlayer){b.worldView.updatePlayer=window.__origUpdatePlayer;window.__origUpdatePlayer=null;}return 'restored';})()`);
  out.take = take; out.patch = JSON.parse(patch); out.after = after; out.atlasEnd = atlasEnd;
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ take: take.id, frames: take.frameCount, span: take.spanSeconds, fps: take.avgFps, atlasStartT: take.atlasStartT, before: before.p.position, after: after.root, camBefore: before.cam.center, camAfter: after.cam.center, mode: after.mode, atlasEnd }));
  console.log('errs', h.errs.slice(0, 4));
} catch (e) { out.error = String(e?.stack || e); fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.error('ERR', e); }
h.close(); process.exit(0);
