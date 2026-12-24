import fs from 'node:fs';
import { sleep } from '/tmp/cdp-lib.mjs';
import { openTownHarness, startNewGame } from './lib-town.mjs';

const OUT = process.cwd();
const SHOTS = `${OUT}/docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/shots`;
const LOG = `${OUT}/docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/ext-run.json`;
const h = await openTownHarness({ width: 1280, height: 720, shotsDir: SHOTS });
const { ev, shot, clickLabel, clickNode, clickWorld, pressKey, regionState, waitFor, walk, send, errs } = h;
const result = { startedAt: new Date().toISOString(), steps: [], errors: [], drag: null };
const step = async (name, data) => { const entry = { name, at: new Date().toISOString(), ...data }; result.steps.push(entry); console.log('STEP', name, JSON.stringify(data).slice(0, 1000)); };
const editorState = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({editor:b.exteriorEditor?.getDebugState?.()??null,paused:b.runtime?.session.isPaused(),region:b.runtime?.navigation.getCurrentRegion().id,player:b.runtime?.navigation.getLocationSnapshot().position,snapshot:b.runtime?.storeLayout?.exportSnapshot?.()??null,render:b.runtime?.storeLayout?.getRenderableSnapshot?.()??null,issues:b.runtime?.storeLayout?.getRenderableIssues?.()??null,save:b.getLastSaveDiagnostic?.()??null,diag:b.runtime?.getStoreLayoutDiagnostics?.()??null,sprites:b.townView?b.townView.nodes.map(n=>n.name):[]});})()`));
const moduleSummary = (snap) => {
  const inst = snap?.instances ?? snap?.modules ?? [];
  return inst.filter((m) => m.area === 'exterior' || String(m.spaceId ?? '').startsWith('shop_')).map((m) => ({ id: m.id, spaceId: m.spaceId, slotId: m.slotId ?? null, catalogId: m.catalogId, gridX: m.gridX, gridY: m.gridY, rotation: m.rotation }));
};
const worldClient = async (wx, wy) => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const root=b.worldRoot.position;const vp=b.getViewportSize();const c=document.querySelector('canvas').getBoundingClientRect();const ux=vp.width/2+root.x+${wx},uy=vp.height/2+root.y+${wy};return JSON.stringify({x:c.x+ux/vp.width*c.width,y:c.y+c.height-uy/vp.height*c.height});})()`));
const dragWorld = async (wx1, wy1, wx2, wy2) => {
  const toClient = async (wx, wy) => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const root=b.worldRoot.position;const vp=b.getViewportSize();const c=document.querySelector('canvas').getBoundingClientRect();const ux=vp.width/2+root.x+${wx},uy=vp.height/2+root.y+${wy};return JSON.stringify({x:c.x+ux/vp.width*c.width,y:c.y+c.height-uy/vp.height*c.height});})()`));
  const a = await toClient(wx1, wy1);
  const b = await toClient(wx2, wy2);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x, y: a.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', clickCount: 1 });
  await sleep(120);
  for (let i = 1; i <= 8; i += 1) {
    const x = a.x + ((b.x - a.x) * i) / 8;
    const y = a.y + ((b.y - a.y) * i) / 8;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
    await sleep(65);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await sleep(500);
  return { from: a, to: b };
};

try {
  await send('Emulation.clearDeviceMetricsOverride');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(4800);
  await send('Page.bringToFront');
  await sleep(350);
  let s = await startNewGame(h);
  await sleep(500);
  // go to street via E from shop door, then near shop front
  await pressKey('KeyE', 'e', 69, 1500);
  await waitFor((x) => x.ready && x.region === 'scene_old_street', 6000);
  await walk([[704, 840]], { tol: 6 });
  await sleep(420);
  await shot('ext-01-street-before-edit');
  let st = await editorState();
  await step('before-edit', { region: st.region, player: st.player, exterior: moduleSummary(st.snapshot) });

  // open editor
  await clickNode('HudShopExteriorToggle', 700);
  st = await editorState();
  await shot('ext-02-editor-opened');
  await step('editor-opened', { editor: st.editor, paused: st.paused, hasRenderable: Array.isArray(st.render?.instances), region: st.region });

  // facade changes live
  await clickNode('ExteriorFacadeNext_signboard', 420);
  await clickNode('ExteriorFacadeNext_awning', 420);
  await clickNode('ExteriorFacadeNext_doorlamp', 420);
  await clickNode('ExteriorFacadeNext_window_left', 420);
  let afterFacade = await editorState();
  await shot('ext-03-facade-live-preview');
  await step('facade-live-change', { editor: afterFacade.editor, renderFacade: moduleSummary(afterFacade.render).filter((m) => m.spaceId === 'shop_facade') });

  // Add flower pot by clicking empty frontage at world (776,824) -> gridX16 gridY2
  await clickNode('ExteriorPalette_ext_pot_flower', 320);
  await clickWorld(776, 824, 650);
  let afterAdd = await editorState();
  await shot('ext-04-frontage-flower-added');
  await step('frontage-add-flower', { editor: afterAdd.editor, renderFrontage: moduleSummary(afterAdd.render).filter((m) => m.spaceId === 'shop_frontage'), notice: afterAdd.editor?.notice });

  // Drag default bench from (560,784) to (624,816) -> gridX5 gridY2
  result.drag = await dragWorld(560, 784, 624, 816);
  let afterDrag = await editorState();
  await shot('ext-05-frontage-bench-dragged');
  await step('frontage-drag-bench', { drag: result.drag, editor: afterDrag.editor, renderFrontage: moduleSummary(afterDrag.render).filter((m) => m.spaceId === 'shop_frontage'), notice: afterDrag.editor?.notice });

  // Rotate selected bench (still selected after drag): R key → 90 (footprint 2×4)
  await pressKey('KeyR', 'r', 82, 480);
  let afterRot = await editorState();
  const selectedId = afterRot.editor?.selectedModuleId;
  await step('frontage-rotate-selected', { selectedId, renderFrontage: moduleSummary(afterRot.render).filter((m) => m.spaceId === 'shop_frontage'), notice: afterRot.editor?.notice });
  // Rotate back to 0 so final footprint stays compact for reload checks
  await pressKey('KeyR', 'r', 82, 480);
  await pressKey('KeyR', 'r', 82, 480);
  await pressKey('KeyR', 'r', 82, 480);

  // Invalid placement in door clear zone: press/hold at world (700,840) must show red preview + issue; release rejects.
  const beforeInvalid = await editorState();
  await clickNode('ExteriorPalette_ext_pot_plant', 300);
  const invalidPoint = await worldClient(736, 856);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: invalidPoint.x, y: invalidPoint.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: invalidPoint.x, y: invalidPoint.y, button: 'left', clickCount: 1 });
  await sleep(420);
  let duringInvalid = await editorState();
  await shot('ext-06a-invalid-door-clearance-red-preview');
  await step('frontage-invalid-preview-red', { renderFrontage: moduleSummary(duringInvalid.render).filter((m) => m.spaceId === 'shop_frontage'), issues: duringInvalid.issues, editorNotice: duringInvalid.editor?.notice, townPropNodes: duringInvalid.sprites.filter((n) => n.startsWith('TownProp_')) });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: invalidPoint.x, y: invalidPoint.y, button: 'left', clickCount: 1 });
  await sleep(650);
  let afterInvalid = await editorState();
  await shot('ext-06b-invalid-door-clearance-rejected');
  await step('frontage-invalid-door-clear', { before: moduleSummary(beforeInvalid.render).filter((m) => m.spaceId === 'shop_frontage'), after: moduleSummary(afterInvalid.render).filter((m) => m.spaceId === 'shop_frontage'), notice: afterInvalid.editor?.notice, noticeIsError: afterInvalid.editor?.noticeIsError, issues: afterInvalid.issues, townPropNodes: afterInvalid.sprites.filter((n) => n.startsWith('TownProp_')) });

  // Cancel → full rollback to committed defaults
  await clickNode('ExteriorCancel', 600);
  let afterCancel = await editorState();
  await shot('ext-07-after-cancel-rollback');
  await step('cancel-rollback', { editor: afterCancel.editor, paused: afterCancel.paused, exterior: moduleSummary(afterCancel.snapshot), renderExterior: moduleSummary(afterCancel.render) });

  // Reopen, apply final desired changes, confirm/save
  await clickNode('HudShopExteriorToggle', 650);
  await clickNode('ExteriorFacadeNext_signboard', 350); // warm → lightbox
  await clickNode('ExteriorFacadeNext_awning', 350); // red → cream
  await clickNode('ExteriorFacadeNext_window_right', 350); // goods → flowers
  await clickNode('ExteriorPalette_ext_pot_flower', 250);
  await clickWorld(776, 824, 600);
  result.drag2 = await dragWorld(560, 784, 624, 816);
  await clickNode('ExteriorPalette_ext_pot_plant', 260);
  await clickWorld(736, 856, 500); // invalid, should not alter
  let beforeConfirm = await editorState();
  await shot('ext-08-editor-before-confirm');
  await step('before-confirm', { editor: beforeConfirm.editor, renderExterior: moduleSummary(beforeConfirm.render) });
  await clickNode('ExteriorConfirm', 900);
  await sleep(1400);
  let afterCommit = await editorState();
  await shot('ext-09-after-confirm-saved-preview');
  await step('commit-saved', { editor: afterCommit.editor, paused: afterCommit.paused, exterior: moduleSummary(afterCommit.snapshot), renderExterior: moduleSummary(afterCommit.render), save: afterCommit.save, diag: afterCommit.diag });
  const committed = moduleSummary(afterCommit.snapshot);

  // Reload page & continue: persisted exterior layout should restore
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(4800);
  await send('Page.bringToFront');
  await sleep(400);
  let cont = await clickLabel('继续游戏', 1800).catch(() => null);
  if (cont === null) await step('continue-missing', { labels: JSON.parse(await ev(`JSON.stringify(cc.director.getScene()?.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string))`)) });
  let afterReload = await waitFor((x) => x.ready === true, 10000);
  await sleep(1000);
  afterReload = await regionState();
  await shot('ext-10-after-reload-continued');
  let reloadedEditor = await editorState();
  await step('reload-continue-persisted', { region: afterReload.region, player: afterReload.player, exterior: moduleSummary(reloadedEditor.snapshot), committed, same: JSON.stringify(moduleSummary(reloadedEditor.snapshot)) === JSON.stringify(committed), save: reloadedEditor.save, diag: reloadedEditor.diag });

  // Compact 1280×559: reload, continue, open editor & verify panel fits + main town screenshot
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 559, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:7456/' });
  await sleep(4700);
  await send('Page.bringToFront');
  await sleep(350);
  await clickLabel('继续游戏', 1700).catch(() => null);
  await waitFor((x) => x.ready === true, 10000);
  await sleep(850);
  let compact = await regionState();
  await shot('ext-11-compact-559-street');
  await step('compact-559-street', { region: compact.region, player: compact.player, viewport: await ev(`JSON.stringify(cc.view.getVisibleSize())`) });
  if (compact.region === 'scene_old_street') {
    await walk([[704, 840]], { tol: 8, maxMs: 8000 }).catch(() => null);
    await clickNode('HudShopExteriorToggle', 700).catch(async (e) => { await step('compact-editor-open-failed', { err: String(e) }); });
    await sleep(450);
    await shot('ext-12-compact-559-editor');
    const cs = await editorState();
    await step('compact-559-editor', { editor: cs.editor, viewport: await ev(`JSON.stringify(cc.view.getVisibleSize())`), paused: cs.paused });
    await clickNode('ExteriorCancel', 500).catch(() => null);
  }

  await step('done', { errCount: errs.length, errs: errs.slice(0, 10) });
  result.ok = true;
} catch (e) {
  result.ok = false;
  result.error = String(e?.stack ?? e).slice(0, 3000);
  console.error('FAILED', result.error);
  try { await shot('ext-failure'); } catch { /* ignore */ }
} finally {
  result.errors = errs.slice(0, 20);
  result.finishedAt = new Date().toISOString();
  fs.writeFileSync(LOG, JSON.stringify(result, null, 2));
  h.close();
  process.exit(result.ok ? 0 : 1);
}
