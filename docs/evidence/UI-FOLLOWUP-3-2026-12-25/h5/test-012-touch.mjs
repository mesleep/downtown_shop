import fs from 'node:fs';
import { sleep } from '/tmp/cdp-lib.mjs';
import { openTownHarness } from './lib-town.mjs';
const OUT = process.cwd();
const SHOTS = `${OUT}/docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/shots`;
const LOG = `${OUT}/docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/touch-run.json`;
const h = await openTownHarness({ width: 1280, height: 720, shotsDir: SHOTS });
const { ev, shot, send, clickLabel, waitFor, regionState, errs } = h;
const result = { startedAt: new Date().toISOString(), steps: [], errors: [] };
const step = async (name, data) => { const entry = { name, at: new Date().toISOString(), ...data }; result.steps.push(entry); console.log('STEP', name, JSON.stringify(data).slice(0, 800)); };
try {
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(4700);
  await send('Page.bringToFront');
  await sleep(300);
  await clickLabel('继续游戏', 1800);
  let s = await waitFor((x) => x.ready === true, 10000);
  await sleep(600);
  s = await regionState();
  await step('continued', { region: s.region, player: s.player, doorId: s.doorId });
  // Ensure on street near shop front (saved from ext run); if in shop use E to exit via keyboard.
  if (s.region !== 'scene_old_street') throw new Error('expected saved street state near shop, got ' + s.region);
  // Convert door visual center (704,936) world → client coords
  const p = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const root=b.worldRoot.position;const vp=b.getViewportSize();const c=document.querySelector('canvas').getBoundingClientRect();const ux=vp.width/2+root.x+704,uy=vp.height/2+root.y+936;return JSON.stringify({x:c.x+ux/vp.width*c.width,y:c.y+c.height-uy/vp.height*c.height});})()`));
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
  await sleep(120);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1, radiusX: 2, radiusY: 2, force: 1 }] });
  await sleep(90);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  let after = await waitFor((x) => x.ready && x.region === 'scene_shop', 6000);
  await sleep(450);
  await shot('town-11-touch-door-entered-shop');
  await step('touch-door-click-to-shop', { region: after.region, player: after.player, doorId: after.doorId, prompt: after.prompt, point: p });
  result.ok = true;
  await step('done', { errCount: errs.length });
} catch (e) {
  result.ok = false; result.error = String(e?.stack ?? e).slice(0, 2000); console.error('FAILED', result.error);
  try { await shot('touch-failure'); } catch { /* ignore */ }
} finally {
  result.errors = errs.slice(0, 10); result.finishedAt = new Date().toISOString();
  fs.writeFileSync(LOG, JSON.stringify(result, null, 2)); h.close(); process.exit(result.ok ? 0 : 1);
}
