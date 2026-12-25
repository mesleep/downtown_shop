/** TASK-015H 修复后 H5 trace：真实 H5 60Hz 循环下高频采样，验证零子步帧不再误判 idle、renderPosition 平滑、镜头同源。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const EVID = path.resolve(HERE, '..');
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9503), width: 1280, height: 720, shotsDir: path.join(EVID, 'shots') });
const { ev, send, sleep, key } = h;
await send('Page.navigate', { url: 'http://127.0.0.1:7456/?trace015h=' + Date.now() }); await sleep(5200); await startNewGame(h); await sleep(900);
await h.pressKey('KeyE', 'e', 69, 1500); await sleep(800);
const SAMPLE = `(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState();return JSON.stringify({ts:Date.now(),substeps:m.substeps,locomotion:m.locomotion,stepDistance:m.stepDistance,inputX:m.inputX,inputY:m.inputY,velocity:m.actualVelocity,position:m.playerPosition,renderPosition:m.renderPosition,renderAlpha:m.renderAlpha,animationState:m.animationState,animationFrame:m.animationFrame,animationRow:m.animationRow,animationMoving:m.animationMoving,animationPhaseCycles:m.animationPhaseCycles,cameraCenter:m.cameraCenter,cameraMode:m.cameraMode,blocked:m.blocked,presentationReset:m.presentationReset});})()`;
const sample = async () => JSON.parse(await ev(SAMPLE));
const setCam = async (x, y, follow) => { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('down');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'down',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});${follow ? '' : 'b.cameraController.panByScreen(0,0);'}return 'ok';})()`); await sleep(200); };
const freezeCam = async () => { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return 'frozen';})()`); };
const thawCam = async () => { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(window.__origCamUpdate){b.cameraController.update=window.__origCamUpdate;window.__origCamUpdate=null;}return 'thawed';})()`); };
const out = { startedAt: new Date().toISOString(), note: 'after TASK-015H；真实 H5 60Hz 循环，CDP 高频采样（~8ms）；固定/跟随各一段向右 3s/2.5s', fixed: { samples: [] }, follow: { samples: [] } };
async function run(intentKeys, seconds, bucket) {
  const t0 = Date.now(); const samples = bucket.samples;
  for (const k of intentKeys) { const map = { KeyD: ['d', 68], KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83] }; const [n, v] = map[k]; await key('rawKeyDown', k, n, v); }
  while (Date.now() - t0 < seconds * 1000) { samples.push(await sample()); await sleep(7); }
  for (const k of intentKeys) { const map = { KeyD: ['d', 68], KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83] }; const [n, v] = map[k]; await key('keyUp', k, n, v); }
  const tr = Date.now(); while (Date.now() - tr < 700) { samples.push(await sample()); await sleep(7); }
  bucket.events = { startedAt: new Date().toISOString(), endedAt: new Date().toISOString() };
}
await setCam(900, 720, false); await freezeCam();
await run(['KeyD'], 3.0, out.fixed);
await thawCam(); await setCam(900, 720, true);
await run(['KeyD'], 2.5, out.follow);
fs.writeFileSync(path.join(HERE, 'trace-015h-after.json'), JSON.stringify(out, null, 1));
for (const k of ['fixed', 'follow']) {
  const ss = out[k].samples; const z = ss.filter(s => s.substeps === 0);
  const zMove = z.filter(s => Math.hypot(s.velocity.x, s.velocity.y) > 0.5);
  console.log(k, JSON.stringify({ samples: ss.length, substeps0: z.length, substeps0WithVelocity: zMove.length, substeps0Idle: zMove.filter(s => !s.animationMoving || s.animationFrame === -1).length, minFrame: Math.min(...ss.filter(s=>s.animationMoving).map(s=>s.animationFrame)), sampleSubsteps: [...new Set(ss.map(s=>s.substeps))], firstRenderMove: (()=>{const s0=ss[0].renderPosition; return ss.findIndex(s=>Math.hypot(s.renderPosition.x-s0.x,s.renderPosition.y-s0.y)>1e-6);})(), cameraStart: ss[0].cameraCenter, cameraEnd: ss.at(-1).cameraCenter }));
}
console.log('errs', h.errs.slice(0, 4)); h.close(); process.exit(0);
