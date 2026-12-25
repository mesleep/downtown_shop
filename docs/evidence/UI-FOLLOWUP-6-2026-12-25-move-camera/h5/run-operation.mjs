import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, '../shots');
const PORT = Number(process.env.CDP_PORT || 9366);
const h = await openTownHarness({ port: PORT, width: 1280, height: 720, shotsDir: SHOTS });
const { ev, send, sleep, shot, clickNode, pressEsc } = h;
const log = [];
const note = (stage, extra = {}) => { const row = { at: new Date().toISOString(), stage, ...extra }; log.push(row); console.log(JSON.stringify(row)); };
const state = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const t=b.runtime.session.getTime();const cs=b.runtime.customerSimulation.getActiveCustomers();return JSON.stringify({op:b.getShopOperationDebugState(),time:{day:t.dayIndex,minute:t.minuteOfDay},customers:cs.map(c=>({id:c.id,status:c.status,orderId:c.orderId})),layoutVersion:b.runtime.storeLayout.getCurrentVersion?.()??null});})()`));

await send('Page.navigate', { url: 'http://127.0.0.1:7456/?op=' + Date.now() }); await sleep(5200);
await startNewGame(h); await sleep(900);
await shot('015d-01-open-hud');
note('open-new-game', await state());

// Real wait for customers (not time-skipping).
let pre = await state();
let waitedMs = 0;
while ((pre.customers.length === 0) && waitedMs < 60000) { await sleep(1000); waitedMs += 1000; pre = await state(); }
note('customers-arrived', { waitedMs, ...pre });
await shot('015d-02-open-with-customer');

// Click HUD status → operation menu → "打烊后装修"
await clickNode('Status', 600);
note('operation-menu-open', await state());
await shot('015d-03-operation-menu');
await clickNode('Button_打烊后装修', 700);
const closingStart = await state();
note('closing-requested', closingStart);
await shot('015d-04-closing-started');

// Real wait until closed + editor auto-opens.
let closedState = await state();
let t0 = Date.now();
while (!closedState.op.editorOpen && Date.now() - t0 < 30000) { await sleep(500); closedState = await state(); }
note('closed-editor-auto-open', { waitedMs: Date.now() - t0, ...closedState });
await shot('015d-05-closed-interior-editor');

// Real wait >=10 game minutes with editor open, verifying HUD clock and non-paused session.
const clock0 = closedState.time.day * 1440 + closedState.time.minute;
let during = closedState;
t0 = Date.now();
while ((during.time.day * 1440 + during.time.minute) < clock0 + 10 && Date.now() - t0 < 25000) { await sleep(1000); during = await state(); }
note('editor-open-10-game-minutes-later', { realElapsedMs: Date.now() - t0, clockAdvanced: during.time.day * 1440 + during.time.minute - clock0, ...during });
await shot('015d-06-editor-10min-later');

// Interior tab + hand camera tool (layout camera pan; does not move player or mutate draft).
await clickNode('EditorTabInterior', 650);
const beforePan = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({cam:b.getCameraDebugState(),player:b.runtime.navigation.getLocationSnapshot().position,hand:b.exteriorEditor.isCameraHandActive(),editor:b.exteriorEditor.getDebugState()});})()`));
await clickNode('InteriorMoveCamera', 500);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 330, y: 420, button: 'left', clickCount: 1 }); await sleep(40);
for (let i = 1; i <= 10; i += 1) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 330 + i * 12, y: 420 + i * 2, button: 'left', buttons: 1 }); await sleep(25); }
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 450, y: 440, button: 'left', clickCount: 1 }); await sleep(500);
const afterPan = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({cam:b.getCameraDebugState(),player:b.runtime.navigation.getLocationSnapshot().position,hand:b.exteriorEditor.isCameraHandActive(),op:b.getShopOperationDebugState(),editor:b.exteriorEditor.getDebugState()});})()`));
note('interior-hand-camera-pan', { beforePan, afterPan, unchangedPlayer: JSON.stringify(beforePan.player) === JSON.stringify(afterPan.player) });
await shot('015d-07-interior-hand-camera');

// Escape cancels editor: layout untouched, gameplay resumes, game still not paused, state still closed.
await pressEsc(500); await sleep(500);
const afterCancel = await state();
note('editor-cancelled', afterCancel);
await shot('015d-08-after-editor-cancel');

// Closed → reopen via HUD.
await clickNode('Status', 600); await sleep(400); await shot('015d-09-closed-menu');
await clickNode('Button_开门营业', 700);
const reopened = await state();
note('reopened', reopened);
await shot('015d-10-reopened');

// Reopen → wait for at least one new customer → request closing only → cancel closing.
let forCancel = reopened; waitedMs = 0;
while (forCancel.customers.length === 0 && waitedMs < 60000) { await sleep(1000); waitedMs += 1000; forCancel = await state(); }
note('reopened-customers-arrived', { waitedMs, ...forCancel });
if (forCancel.customers.length > 0) {
  await clickNode('Status', 600); await clickNode('Button_打烊（仅停止营业）', 700);
  const cancelClosing = await state();
  note('closing-for-cancel', cancelClosing);
  await clickNode('Status', 600); await sleep(300);
  await shot('015d-11-closing-menu');
  await clickNode('Button_取消打烊，继续营业', 700);
  note('closing-cancelled', await state());
  await shot('015d-12-cancelled-open');
}
fs.writeFileSync(path.join(HERE, 'operation-015d.json'), JSON.stringify(log, null, 1));
console.log('errs', h.errs.slice(0, 5));
h.close(); process.exit(0);
