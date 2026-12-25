import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, '../shots');
const FRAMES = path.join(HERE, 'screencast-frames');
fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9388), width: 1280, height: 720, shotsDir: SHOTS });
const { ev, send, on, sleep, shot, clickNode, key } = h;

await send('Page.navigate', { url: 'http://127.0.0.1:7456/?sc=' + Date.now() }); await sleep(5200);
await startNewGame(h); await sleep(900);

await clickNode('HudShopExteriorToggle', 600);
const choice = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({op:b.getShopOperationDebugState(),labels:(cc.director.getScene().getComponentsInChildren('cc.Label')||[]).filter(l=>l.node.activeInHierarchy).map(l=>l.string).filter(s=>s.includes('打烊')||s.includes('营业')||s.includes('装修'))});})()`));
console.log('choice', JSON.stringify(choice));
await shot('015d-13-open-edit-choice');
await clickNode('Button_继续营业', 650);
const afterChoice = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify(b.getShopOperationDebugState());})()`));
console.log('afterChoice', JSON.stringify(afterChoice));

const frames = [];
let seq = 0;
on('Page.screencastFrame', async (p) => {
  try {
    frames.push({ ts: p.metadata.timestamp, file: `frame-${String(seq++).padStart(4, '0')}.jpg` });
    fs.writeFileSync(path.join(FRAMES, frames[frames.length - 1].file), Buffer.from(p.data, 'base64'));
    await send('Page.screencastFrameAck', { sessionId: p.sessionId });
  } catch { /* ack race after stop */ }
});
await send('Page.startScreencast', { format: 'jpeg', quality: 78, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
await sleep(300);
await key('rawKeyDown', 'KeyD', 'd', 68); await sleep(600); await key('keyUp', 'KeyD', 'd', 68); await sleep(420);
await key('rawKeyDown', 'KeyA', 'a', 65); await sleep(560); await key('keyUp', 'KeyA', 'a', 65); await sleep(420);
await sleep(250);
await send('Page.stopScreencast');
await sleep(300);
fs.writeFileSync(path.join(HERE, 'screencast-motion.json'), JSON.stringify({ choice, afterChoice, frames }, null, 1));
console.log('frames', frames.length, 'firstTs', frames[0]?.ts, 'lastTs', frames[frames.length-1]?.ts);
console.log('errs', h.errs.slice(0, 3));
h.close(); process.exit(0);
