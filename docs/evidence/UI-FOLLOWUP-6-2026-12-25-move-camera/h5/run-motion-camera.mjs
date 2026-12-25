import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, '../shots');
const PORT = Number(process.env.CDP_PORT || 9366);
const h = await openTownHarness({ port: PORT, width: 1280, height: 720, shotsDir: SHOTS });
const { ev, key, sleep, shot, send } = h;
const debugExpr = `JSON.stringify(cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap').getPlayerMotionDebugState())`;
const sample = async () => JSON.parse(await ev(debugExpr));

await startNewGame(h); await sleep(1000);
const initial = await sample();
fs.writeFileSync(path.join(HERE, 'trace-015a-initial.json'), JSON.stringify(initial, null, 1));
await shot('015a-after-start');

// --- 01: keyboard start / full speed / release stop (trace sampled every ~16ms) ---
await key('rawKeyDown', 'KeyD', 'd', 68);
const trace = [];
let t0 = Date.now();
while (Date.now() - t0 < 650) { trace.push(await sample()); await sleep(16); }
const releaseAt = Date.now();
await key('keyUp', 'KeyD', 'd', 68);
while (Date.now() - releaseAt < 420) { trace.push(await sample()); await sleep(16); }
fs.writeFileSync(path.join(HERE, 'trace-015a-keyboard.json'), JSON.stringify(trace, null, 1));
await shot('015a-keyboard-end');

// --- 02: 180° reversal (no jump; decel + opposite accel) ---
await key('rawKeyDown', 'KeyD', 'd', 68); await sleep(500); await key('keyUp', 'KeyD', 'd', 68);
await sleep(200);
const revStart = await sample();
await key('rawKeyDown', 'KeyA', 'a', 65);
const reversal = [];
t0 = Date.now();
while (Date.now() - t0 < 520) { reversal.push(await sample()); await sleep(16); }
await key('keyUp', 'KeyA', 'a', 65);
while (reversal.length < 60) { reversal.push(await sample()); await sleep(16); }
fs.writeFileSync(path.join(HERE, 'trace-015a-reversal.json'), JSON.stringify({ start: revStart, trace: reversal }, null, 1));

// --- 03: camera blank drag / IJKL / F (player stationary) ---
const camBefore = JSON.parse(await ev(`JSON.stringify(cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap').getCameraDebugState())`));
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 650, y: 360, button: 'left', clickCount: 1 }); await sleep(40);
for (let i = 1; i <= 12; i += 1) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 650 + i * 14, y: 360 + i * 3, button: 'left', buttons: 1 }); await sleep(20); }
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 818, y: 396, button: 'left', clickCount: 1 }); await sleep(350);
const camDrag = JSON.parse(await ev(`JSON.stringify(cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap').getCameraDebugState())`));
await shot('015c-free-after-drag');
await key('rawKeyDown', 'KeyL', 'l', 76); await sleep(280); await key('keyUp', 'KeyL', 'l', 76); await sleep(120);
const camKey = JSON.parse(await ev(`JSON.stringify(cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap').getCameraDebugState())`));
await key('rawKeyDown', 'KeyF', 'f', 70); await sleep(50); await key('keyUp', 'KeyF', 'f', 70); await sleep(400);
const camF = JSON.parse(await ev(`JSON.stringify(cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap').getCameraDebugState())`));
fs.writeFileSync(path.join(HERE, 'camera-015c-keyboard-drag.json'), JSON.stringify({ camBefore, camDrag, camKey, camF }, null, 1));
await shot('015c-follow-after-f');

// --- quick summary ---
const speeds = trace.map((x) => Math.hypot(x.actualVelocity.x, x.actualVelocity.y));
console.log(JSON.stringify({
  errs: h.errs.slice(0, 3),
  initial: { animationFrame: initial.animationFrame, animationRow: initial.animationRow, camera: initial.cameraCenter, state: initial.animationState },
  maxSpeed: Math.max(...speeds),
  firstMoving: trace.find((x) => x.actualDisplacement > 0),
  lastMoving: [...trace].reverse().find((x) => x.actualDisplacement > 0),
  final: trace[trace.length - 1],
  camBefore, camDrag, camKey, camF,
  reversalMinDx: Math.min(...reversal.map((x) => x.actualVelocity.x)),
}, null, 2));
h.close(); process.exit(0);
