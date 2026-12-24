import fs from 'node:fs';
import { sleep } from '/tmp/cdp-lib.mjs';
import { openTownHarness, startNewGame } from './lib-town.mjs';

const OUT = process.cwd();
const SHOTS = `${OUT}/docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/shots`;
const LOG = `${OUT}/docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/town-run.json`;
const h = await openTownHarness({ width: 1280, height: 720, shotsDir: SHOTS });
const { ev, shot, clickLabel, clickWorld, pressKey, regionState, waitFor, walk, errs } = h;
const result = { startedAt: new Date().toISOString(), steps: [], errors: [] };
const step = async (name, data) => { const entry = { name, at: new Date().toISOString(), ...data }; result.steps.push(entry); console.log('STEP', name, JSON.stringify(data).slice(0, 900)); };

try {
  // 0. Load & new game
  await h.send('Emulation.clearDeviceMetricsOverride');
  await h.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await h.send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(4800);
  await h.send('Page.bringToFront');
  await sleep(350);
  let s = await startNewGame(h);
  await sleep(650);
  s = await regionState();
  await shot('town-01-shop-interior-return-door');
  await step('new-game-shop', { region: s.region, player: s.player, prompt: s.prompt, hudPrompt: s.HudPrompt, doorId: s.doorId, labels: s.labels, sprites: s.sprites });

  // 1. Real interior door: E from shop → street
  await pressKey('KeyE', 'e', 69, 1500);
  s = await waitFor((x) => x.ready && x.region === 'scene_old_street', 6000);
  await sleep(550);
  await shot('town-02-street-spawn-near-shop-door');
  await step('shop-door-E-to-street', { region: s.region, player: s.player, prompt: s.prompt, hudPrompt: s.HudPrompt, doorId: s.doorId, labels: s.labels, nodeCount: s.nodeCount, worldChildren: s.worldChildren, sprites: s.sprites });

  // 2. Click real shop door (mouse) → shop; then E back to street
  const beforeClick = await regionState();
  await clickWorld(704, 936, 1600);
  s = await waitFor((x) => x.ready && x.region === 'scene_shop', 6000);
  await sleep(450);
  await shot('town-03-shop-entered-by-clicking-door');
  await step('street-shop-door-click-to-shop', { from: beforeClick.player, region: s.region, player: s.player, prompt: s.prompt, doorId: s.doorId });
  await pressKey('KeyE', 'e', 69, 1500);
  s = await waitFor((x) => x.ready && x.region === 'scene_old_street', 6000);
  await sleep(400);
  await step('shop-door-E-back-street', { region: s.region, player: s.player });

  // 3. Walk real route: frontage → main street → central crossroads → NS main → south lane → wholesale door
  const route1 = await walk([[704, 720], [1024, 720]]);
  await sleep(280);
  await shot('town-04-central-crossroads');
  s = await regionState();
  await step('central-crossroads', { player: s.player, region: s.region, path: route1 });
  const route2 = await walk([[1024, 300], [1344, 300], [1344, 392]]);
  await sleep(420);
  await shot('town-05-wholesale-door-approach');
  s = await regionState();
  await step('wholesale-approach', { player: s.player, region: s.region, prompt: s.prompt, hudPrompt: s.HudPrompt, doorId: s.doorId, labels: s.labels, path: route2 });

  // 4. Click wholesale door → market
  await clickWorld(1344, 456, 1600);
  s = await waitFor((x) => x.ready && x.region === 'scene_market', 6000);
  await sleep(450);
  await shot('town-06-market-interior-return-door');
  await step('wholesale-door-click-to-market', { region: s.region, player: s.player, prompt: s.prompt, doorId: s.doorId, sprites: s.sprites });

  // 5. Walk to wholesale counter & click counter → existing procurement UI
  const route3 = await walk([[550, 416], [550, 345], [660, 345]], { tol: 6, maxMs: 9000 });
  await sleep(350);
  s = await regionState();
  await shot('town-07-wholesale-counter-near');
  await step('counter-approach', { player: s.player, prompt: s.prompt, hudPrompt: s.HudPrompt, doorId: s.doorId, path: route3 });
  await clickWorld(670, 392, 900);
  s = await regionState();
  await shot('town-08-procurement-ui-opened-by-counter-click');
  await step('counter-click-opens-procurement', { shopOpen: s.shopOpen, shopModal: s.shopModal, paused: s.paused, player: s.player, prompt: s.prompt });
  if (s.shopUiDebug === undefined) { /* optional */ }
  const modalState = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ui=b.shopUi;return JSON.stringify({open:ui?.isOpen?.(),modal:ui?.getActiveModal?.()??null,kind:ui?.getModalKind?.()??null,labels:cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string).filter(t=>/采购|批发|进货|确认|取消/.test(t)).slice(0,20)});})()`));
  await step('procurement-modal-labels', modalState);
  await pressKey('Escape', 'Escape', 27, 500);
  s = await regionState();
  await step('procurement-closed', { shopOpen: s.shopOpen });

  // 6. Return via interior door click → same street door outside
  const route4 = await walk([[550, 345], [550, 416], [152, 416]], { tol: 6 });
  s = await regionState();
  await step('market-return-approach', { player: s.player, prompt: s.prompt, doorId: s.doorId, path: route4 });
  await clickWorld(56, 416, 1600);
  s = await waitFor((x) => x.ready && x.region === 'scene_old_street', 6000);
  await sleep(400);
  await shot('town-09-street-returned-outside-wholesale');
  await step('market-door-click-return-street', { region: s.region, player: s.player, nearDoor: s.doorId, prompt: s.prompt, hudPrompt: s.HudPrompt });

  // 7. Walk to shop front for exterior editor (through south lane → NS → main → shop)
  const route5 = await walk([[1344, 300], [1024, 300], [1024, 720], [704, 720], [704, 840]], { tol: 7 });
  s = await regionState();
  await step('walk-back-to-shop-front', { player: s.player, region: s.region, doorId: s.doorId, path: route5 });
  await shot('town-10-shop-front-before-editor');

  await step('done', { errs: errs.slice(0, 10), errCount: errs.length });
  result.ok = true;
} catch (e) {
  result.ok = false;
  result.error = String(e?.stack ?? e).slice(0, 2500);
  console.error('FAILED', result.error);
  try { await shot('town-failure'); } catch { /* ignore */ }
} finally {
  result.errors = errs.slice(0, 20);
  result.finishedAt = new Date().toISOString();
  fs.writeFileSync(LOG, JSON.stringify(result, null, 2));
  h.close();
  process.exit(result.ok ? 0 : 1);
}
