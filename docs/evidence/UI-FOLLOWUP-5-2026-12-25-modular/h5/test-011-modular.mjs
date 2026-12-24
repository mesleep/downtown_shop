import fs from 'node:fs';
import { sleep } from '/tmp/cdp-lib.mjs';
import { openTownHarness, startNewGame } from './lib-town.mjs';

const OUT = process.cwd();
const BASE = `${OUT}/docs/evidence/UI-FOLLOWUP-5-2026-12-25-modular/h5`;
const SHOTS = `${BASE}/shots`;
const LOG = `${BASE}/modular-run.json`;
fs.mkdirSync(SHOTS, { recursive: true });
const h = await openTownHarness({ width: 1280, height: 720, shotsDir: SHOTS });
const { ev, shot: rawShot, clickNode, clickWorld, pressKey, waitFor, walk, send, sleep: hs, errs } = h;
const result = { startedAt: new Date().toISOString(), steps: [], errors: [], checks: [] };
const shot = async (name) => { const p = await rawShot(name); return p; };
const step = async (name, data) => { const e = { name, at: new Date().toISOString(), ...data }; result.steps.push(e); console.log('STEP', name, JSON.stringify(data).slice(0, 1200)); };
const check = (name, ok, detail) => { result.checks.push({ name, ok: !!ok, detail }); if (!ok) throw new Error(`CHECK FAILED ${name}: ${JSON.stringify(detail)}`); };
const dbg = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const d=b.getStoreLayoutDebugState();const ed=b.getStoreEditorDebugState?.()??null;return JSON.stringify({editor:ed,store:d,player:b.runtime.navigation.getLocationSnapshot(),paused:b.runtime.session.isPaused(),time:b.runtime.session.getTime(),saveDiag:b.getLastSaveDiagnostic?.()??null,nodes:b.worldRoot.children.map(c=>c.name),labels:b.worldRoot.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string)});})()`));
const worldScreen = async (wx, wy) => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const c=document.querySelector('canvas').getBoundingClientRect();const vp=b.getViewportSize();const r=b.worldRoot.position;const ux=vp.width/2+r.x+${wx},uy=vp.height/2+r.y+${wy};return JSON.stringify({x:c.x+ux/vp.width*c.width,y:c.y+c.height-uy/vp.height*c.height});})()`));
const dragWorld = async (x0, y0, x1, y1, steps = 6) => {
  const a = await worldScreen(x0, y0), b = await worldScreen(x1, y1);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x, y: a.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', clickCount: 1 });
  await sleep(110);
  for (let i = 1; i <= steps; i += 1) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps, button: 'left', buttons: 1 }); await sleep(75); }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await sleep(450);
};
const clickContinue = async (waitMs = 2700) => {
  const p = JSON.parse(await ev(`(()=>{const s=cc.director.getScene();const labels=s.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy);const l=labels.find(l=>l.string==='继续游戏');if(!l)return JSON.stringify({found:false,labels:labels.map(x=>x.string).slice(0,16)});const bb=l.node.getComponent('cc.UITransform').getBoundingBoxToWorld();const vs=cc.view.getVisibleSize();const c=document.querySelector('canvas').getBoundingClientRect();return JSON.stringify({found:true,x:c.x+(bb.x+bb.width/2)*(c.width/vs.width),y:c.y+c.height-(bb.y+bb.height/2)*(c.height/vs.height)});})()`));
  if (!p.found) throw new Error('continue button missing: ' + JSON.stringify(p));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await sleep(70);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await sleep(waitMs);
  return p;
};
const reload = async () => { await send('Page.navigate', { url: 'http://127.0.0.1:7456/' }); await sleep(5000); await send('Page.bringToFront'); await sleep(350); };
const stateSummary = (d) => ({
  region: d.player.regionId, pos: d.player.position, paused: d.paused,
  committedInterior: (d.store.committed?.instances ?? []).filter((i) => i.spaceId === 'shop_floor').map((i) => [i.id, i.catalogId, i.gridX, i.gridY, i.rotation]),
  accessibilityOk: d.store.accessibility?.ok, accessibilityIssues: d.store.accessibility?.issues ?? [],
  interiorDescriptions: d.store.interiorDescriptions, exteriorEffects: d.store.exteriorEffects, effectivePrices: d.store.effectivePrices,
  shelfInteractions: d.store.shopRegion?.shelfInteractions, shopShelfObstacles: d.store.shopRegion?.shelfObstacles, routeAccess: d.store.route?.shelfAccessPoints,
  saveDiag: d.saveDiag?.status ?? d.saveDiag ?? null,
});

try {
  await send('Emulation.clearDeviceMetricsOverride');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await reload();
  await startNewGame(h); await sleep(1600);
  let d = await dbg();
  check('new-game-in-shop-default-layout', d.player.regionId === 'scene_shop' && d.store.accessibility.ok === true && d.store.route.pointCount === 1396, { region: d.player.regionId, acc: d.store.accessibility.ok, points: d.store.route.pointCount });
  check('default-exterior-13pct', d.store.exteriorEffects.attractionBonusBps === 1300, d.store.exteriorEffects);
  await shot('01-new-game-default');
  await step('new-game-default', stateSummary(d));

  // A. 通过真实 UI 控制器采购+补货（与货架/收银弹窗同一路径），为有效售价与顾客流程备货
  const stock = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ui=b.shopUi;const out={};out.open1=ui.openPurchase('supplier_market');out.sel1=ui.selectPurchaseItem('item_bottled_water');ui.setPurchaseQuantity('item_bottled_water',8);out.sub1=ui.submitPurchase();out.fb1=ui.getFeedback?.()?.message??null;ui.closeModal();out.open2=ui.openShelf('shop_shelf_daily');out.sel2=ui.selectShelfItem('item_bottled_water');ui.setShelfQuantity(4);out.restock1=ui.restockSelected();out.fb2=ui.getFeedback?.()?.message??null;ui.closeModal();out.open3=ui.openPurchase('supplier_market');ui.selectPurchaseItem('item_spicy_snack');ui.setPurchaseQuantity('item_spicy_snack',4);out.sub3=ui.submitPurchase();ui.closeModal();out.open4=ui.openShelf('shop_shelf_snacks');ui.selectShelfItem('item_spicy_snack');ui.setShelfQuantity(4);out.restock2=ui.restockSelected();ui.closeModal();out.open5=ui.openPurchase('supplier_market');ui.selectPurchaseItem('item_gel_pen');ui.setPurchaseQuantity('item_gel_pen',4);out.sub5=ui.submitPurchase();ui.closeModal();out.open6=ui.openShelf('shop_shelf_stationery');ui.selectShelfItem('item_gel_pen');ui.setShelfQuantity(4);out.restock3=ui.restockSelected();ui.closeModal();out.open7=ui.openPurchase('supplier_market');ui.selectPurchaseItem('item_instant_noodle');ui.setPurchaseQuantity('item_instant_noodle',4);out.sub7=ui.submitPurchase();ui.closeModal();out.open8=ui.openShelf('shop_shelf_snacks');ui.selectShelfItem('item_instant_noodle');ui.setShelfQuantity(4);out.restock4=ui.restockSelected();ui.closeModal();out.pen=b.runtime.economy.getInventoryRecord('shop_shelf_stationery','item_gel_pen')?.quantity??null;out.noodle=b.runtime.economy.getInventoryRecord('shop_shelf_snacks','item_instant_noodle')?.quantity??null;out.wallet=b.runtime.economy.getWalletBalanceCents();out.water=b.runtime.economy.getInventoryRecord('shop_shelf_daily','item_bottled_water')?.quantity??null;out.spicy=b.runtime.economy.getInventoryRecord('shop_shelf_snacks','item_spicy_snack')?.quantity??null;return JSON.stringify(out);})()`));
  check('stock-purchased-and-restocked', stock.restock1 === true && stock.restock2 === true && stock.restock3 === true && stock.restock4 === true && stock.water === 4 && stock.spicy === 4 && stock.pen === 4 && stock.noodle === 4, stock);
  await step('stock-before-edit', stock);

  // B. 打开统一装修编辑器 → 店内模式：添加装饰、非法落点红框、确认拦截、撤销红框、拖动货架
  await clickNode('HudShopExteriorToggle', 750);
  let ed = (await dbg()).editor;
  check('exterior-tab-opens-unified-editor', ed?.open === true && ed?.mode === 'exterior', { mode: ed?.mode, panel: ed?.panelRect });
  await shot('02-editor-exterior-default');
  await clickNode('EditorTabInterior', 600);
  ed = (await dbg()).editor;
  check('interior-tab-active', ed?.open === true && ed?.mode === 'interior' && ed?.accessibility?.ok === true, { mode: ed?.mode, acc: ed?.accessibility });
  const add = async (palette, wx, wy) => { await clickNode(`InteriorPalette_${palette}`, 280); await clickWorld(wx, wy, 600); };
  await add('deco_warm_lamp', 632, 376);
  await add('deco_flower_stand', 552, 376);
  await add('deco_plant', 112, 376);
  d = await dbg();
  const draftLamp = d.editor.interiorModules.find((m) => m.catalogId === 'deco_warm_lamp');
  check('three-decorations-added', draftLamp?.gridX === 39 && draftLamp?.gridY === 23 && d.editor.interiorModules.length === 6, d.editor.interiorModules.map((m) => [m.id, m.gridX, m.gridY]));
  check('draft-effect-summary', d.editor.effects.ok === true && d.editor.effects.lines.some((l) => l.includes('售价 +5%') && l.includes('暖灯')) && d.editor.effects.lines.some((l) => l.includes('购买权重 +10%') && l.includes('花架')) && d.editor.effects.lines.some((l) => l.includes('耐心 +10%') && l.includes('绿植')), d.editor.effects);
  await shot('03-interior-draft-decorations-effects');

  // 非法落点：收银台固定区 → 红框保留、确认被拦截
  await clickNode('InteriorPalette_deco_plant', 280);
  await clickWorld(712, 136, 650);
  d = await dbg();
  check('invalid-drop-red-preview', d.editor.previewActive === true && d.editor.issues.length > 0 && d.nodes.includes('TownProp_deco_plant_preview') && d.editor.interiorModules.every((m) => m.id !== 'deco_plant_2'), { preview: d.editor.previewActive, issues: d.editor.issues, previewNode: d.nodes.includes('TownProp_deco_plant_preview') });
  await shot('04-interior-invalid-red-preview');
  await clickNode('InteriorConfirm', 550);
  d = await dbg();
  check('confirm-blocked-during-red-preview', d.editor.open === true && d.editor.notice.startsWith('无法确认：当前红框位置非法'), d.editor.notice);
  check('red-preview-not-committed', d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor').length === 3, d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor').map((i) => i.id));
  await shot('05-interior-confirm-blocked');
  // 撤销：取消红框预览，保留此前 3 个合法装饰（不被误撤销）
  await clickNode('InteriorUndo', 550);
  d = await dbg();
  check('undo-clears-red-preview-keeps-valid-draft', d.editor.previewActive === false && d.editor.interiorModules.some((m) => m.id === 'deco_plant_1') && d.editor.notice.includes('已取消红框预览'), { preview: d.editor.previewActive, notice: d.editor.notice, modules: d.editor.interiorModules.map((m) => m.id) });

  // 真实鼠标拖动货架：零食货架从 (248,440) 拖到 (248,360) → grid(9,21)
  await dragWorld(248, 440, 248, 360);
  d = await dbg();
  const movedSnackDraft = d.editor.interiorModules.find((m) => m.id === 'shelf_snacks_main');
  check('drag-moves-shelf-draft', movedSnackDraft?.gridX === 9 && movedSnackDraft?.gridY === 21 && movedSnackDraft?.rect.y === 336, movedSnackDraft);
  check('drag-shelf-keeps-accessibility', d.editor.accessibility.ok === true, d.editor.accessibility);
  await shot('06-interior-shelf-dragged-draft');

  // 确认提交
  await clickNode('InteriorConfirm', 1400);
  d = await dbg();
  check('interior-commit-closes-editor-unpauses', d.editor === null && d.paused === false, { editor: d.editor, paused: d.paused });
  const committedInterior = d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor');
  check('interior-commit-persisted', committedInterior.some((i) => i.id === 'deco_warm_lamp_1' && i.gridX === 39 && i.gridY === 23) && committedInterior.some((i) => i.id === 'shelf_snacks_main' && i.gridY === 21), committedInterior.map((i) => [i.id, i.gridX, i.gridY]));
  check('interior-commit-effective-price-158', d.store.effectivePrices.some((p) => p.shelfContainerId === 'shop_shelf_daily' && p.itemId === 'item_bottled_water' && p.basePriceCents === 150 && p.effectivePriceCents === 158 && p.bonuses.priceBonusBps === 500), d.store.effectivePrices);
  check('interior-commit-star-effect-other-item', d.store.effectivePrices.some((p) => p.shelfContainerId === 'shop_shelf_snacks' && p.itemId === 'item_spicy_snack' && p.effectivePriceCents === 100), d.store.effectivePrices);
  const snackInter = d.store.shopRegion.shelfInteractions.find((i) => i.id === 'shop_shelf_snacks');
  const snackAccess = d.store.route.shelfAccessPoints.find((i) => i.containerId === 'shop_shelf_snacks');
  const snackAccessPoint = d.store.route.canonicalPoints.find((p) => p.id === snackAccess?.pointId);
  check('commit-rebuilds-shelf-interaction', snackInter?.y === 310 && snackAccessPoint?.y === 310 && snackAccessPoint?.x === 248, { snackInter, snackAccess, snackAccessPoint });
  check('commit-keeps-accessibility-ok', d.store.accessibility.ok === true, d.store.accessibility);
  check('commit-wall-labels-not-rendered', !d.labels.some((l) => l.includes('南侧左墙') || l.includes('南侧右墙')), d.labels);
  await shot('07-interior-committed');
  await step('interior-committed', { summary: stateSummary(d), labels: d.labels, saveDiag: d.saveDiag });
  // 货架详情价格展示（真实 UI 弹窗：openShelf → 等渲染 → 读取面板文本与 detail 有效价）
  const labelsNow = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ui=b.shopUi;const lbls=cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string);const d=ui.getShelfView()?.detail??null;return JSON.stringify({active:ui.getActiveModal?.()??null,tab:ui.getShelfTab?.()??null,labels:lbls.filter(s=>s.includes('装饰后')||s.includes('参考价')||s.includes('当前售价')||s.includes('补货')),detail:d?{actualPriceCents:d.actualPriceCents,layoutPriceBonusBps:d.layoutPriceBonusBps??null,layoutEffectivePriceCents:d.layoutEffectivePriceCents??null,layoutPriceSources:d.layoutPriceSources??null}:null});})()`));
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ok=b.shopUi.openShelf('shop_shelf_daily');b.shopView?.render?.();return ok;})()`);
  await sleep(750);
  const restockModal = await labelsNow();
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const ok=b.shopUi.setShelfTab('price');b.shopView?.render?.();return ok;})()`);
  await sleep(600);
  const priceModal = await labelsNow();
  await shot('08-shelf-price-modal-decorated'); await step('shelf-restock-modal', restockModal); await step('shelf-price-modal', priceModal);
  check('shelf-restock-reference-shows-decorated-price', restockModal.labels?.some((l) => l.includes('参考价 ¥1.50 · 装饰后 ¥1.58')) === true, restockModal);
  check('shelf-price-modal-shows-decorated-price', priceModal.detail?.layoutPriceBonusBps === 500 && priceModal.detail?.layoutEffectivePriceCents === 158 && priceModal.labels?.some((l) => l.includes('当前售价 ¥1.50 · 装饰后 ¥1.58') && l.includes('暖灯')) === true, priceModal);
  await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');b.shopUi.closeModal();b.shopView?.render?.();return true;})()`);
  await sleep(300);

  // C. 刷新页面 → 继续游戏：布局/装饰/货架位置/有效价/动态路线/渲染一致，无残留旧位置
  await reload();
  await clickContinue(2900);
  d = await dbg();
  check('reload-continue-shop', d.player.regionId === 'scene_shop' && d.paused === false, { region: d.player.regionId, paused: d.paused });
  check('reload-restores-interior-layout', d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor').length === 6 && d.store.committed.instances.some((i) => i.id === 'shelf_snacks_main' && i.gridY === 21) && d.store.committed.instances.some((i) => i.id === 'deco_warm_lamp_1'), d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor').map((i) => [i.id, i.gridX, i.gridY]));
  const reloadSnackAccess = d.store.route.shelfAccessPoints.find((a) => a.containerId === 'shop_shelf_snacks');
  const reloadSnackPoint = d.store.route.canonicalPoints.find((p) => p.id === reloadSnackAccess?.pointId);
  check('reload-renders-moved-shelf-new-position', d.nodes.includes('TownProp_shelf_snacks_main') && d.store.shopRegion.shelfObstacles.find((o) => o.id === 'shelf_snacks_main')?.y === 336 && reloadSnackPoint?.y === 310, { nodes: d.nodes.filter((n) => n.startsWith('TownProp')), obstacle: d.store.shopRegion.shelfObstacles.find((o) => o.id === 'shelf_snacks_main'), access: reloadSnackAccess, point: reloadSnackPoint });
  check('reload-restores-effects-and-price', d.store.effectivePrices.some((p) => p.effectivePriceCents === 158) && d.store.interiorDescriptions.some((x) => x.instanceId === 'deco_warm_lamp_1'), { prices: d.store.effectivePrices, eff: d.store.interiorEffects });
  check('reload-no-wall-labels', !d.labels.some((l) => l.includes('南侧左墙') || l.includes('南侧右墙')), d.labels);
  await shot('09-reload-continue-layout-persisted');
  await step('reload-persisted', { summary: stateSummary(d), labels: d.labels });

  // D. 店面模式（老街可见前坪）：加摆花箱/菜单牌/饮料桶 → 外部增益封顶 15% / 首购 +5%；确认并刷新验证
  // 先按真实路径从店内回到老街（E 键 / 门交互），前坪只在老街场景中可点选。
  const backToStreet = async () => {
    const st = await h.regionState();
    if (st.region === 'scene_old_street') return st;
    await walk([[480, 130]], { tol: 6, maxMs: 5000 });
    await pressKey('KeyE', 'e', 69, 1900);
    return await waitFor((x) => x.ready && x.region === 'scene_old_street', 7000);
  };
  let streetSt = await backToStreet();
  await sleep(700);
  check('walked-to-street', streetSt.region === 'scene_old_street', streetSt.region);
  await shot('10a-street-before-exterior-edit');
  await clickNode('HudShopExteriorToggle', 750);
  ed = (await dbg()).editor;
  check('exterior-mode-in-street', ed?.open === true && ed?.mode === 'exterior' && ed?.exteriorEffects?.ok === true, { mode: ed?.mode, ext: ed?.exteriorEffects });
  await shot('10-exterior-editor-default-effects');
  const addExt = async (palette, wx, wy) => { await clickNode(`ExteriorPalette_${palette}`, 280); await clickWorld(wx, wy, 650); };
  // 默认前坪：长椅 (1..4,0) x528..592 y768..800；花箱 (7,0) x624..656；菜单牌 (15,0) x752..784；饮料桶 (7,3) x624..656 y816..864
  await addExt('ext_pot_flower', 640, 792);
  await addExt('ext_menu_board', 768, 792);
  await addExt('ext_drink_barrel', 640, 840);
  d = await dbg();
  check('exterior-draft-frontage-added', ['ext_pot_flower', 'ext_menu_board', 'ext_drink_barrel'].every((cid) => d.editor.frontage?.some((m) => m.catalogId === cid)), d.editor.frontage);
  check('exterior-preview-has-capped-lines', Array.isArray(d.editor.exteriorEffects.lines) && d.editor.exteriorEffects.lines.some((l) => l.includes('到店 +15%')) && d.editor.exteriorEffects.lines.some((l) => l.includes('首购意愿 +5%')), d.editor.exteriorEffects);
  // 草稿态不参与经营：注入的 runtime.storeLayoutEffects 仍读 committed（默认值），确认后才切换；此处记录该隔离行为。
  const committedExtDuringDraft = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify(b.runtime.storeLayoutEffects.resolveExterior());})()`));
  check('draft-not-applied-to-runtime-effects-before-confirm', committedExtDuringDraft.attractionBonusBps === 1300 && committedExtDuringDraft.firstPurchaseIntentBonusBps === 0, committedExtDuringDraft);
  await shot('11-exterior-draft-capped-effects');
  await step('exterior-draft', { exteriorEffects: d.editor.exteriorEffects, committedExtDuringDraft, frontage: d.editor.frontage?.map?.((m) => [m.id, m.catalogId, m.gridX, m.gridY]) ?? null });
  await clickNode('ExteriorConfirm', 1500);
  d = await dbg();
  check('exterior-commit-effects-committed', d.editor === null && d.store.exteriorEffects.attractionBonusBps === 1500 && d.store.exteriorEffects.firstPurchaseIntentBonusBps === 500 && d.store.exteriorEffects.footfallWeightBonusBps === 600 && d.store.exteriorEffects.shopAttractionBonusBps === 1100 && d.store.exteriorEffects.contributions.length >= 9, d.store.exteriorEffects);
  await shot('12-exterior-committed');
  await step('exterior-committed', { summary: stateSummary(d) });

  // 刷新继续保持外摆效果（存档在街上门外 → 继续后回到老街）
  await reload();
  await clickContinue(3000);
  d = await dbg();
  check('reload-restores-exterior-effects', d.player.regionId === 'scene_old_street' && d.store.exteriorEffects.attractionBonusBps === 1500 && d.store.exteriorEffects.firstPurchaseIntentBonusBps === 500 && d.store.committed.instances.some((i) => i.catalogId === 'ext_menu_board' && i.spaceId === 'shop_frontage') && d.store.committed.instances.some((i) => i.catalogId === 'ext_drink_barrel'), { region: d.player.regionId, ext: d.store.exteriorEffects, frontage: d.store.committed.instances.filter((i) => i.spaceId === 'shop_frontage').map((i) => [i.id, i.catalogId, i.gridX, i.gridY]) });
  check('reload-street-renders-added-frontage', d.nodes.some((n) => n.includes('ext_pot_flower_1')) || d.store.renderable.instances.some((i) => i.catalogId === 'ext_pot_flower'), { nodes: d.nodes.filter((n) => n.startsWith('Town')).slice(0, 30) });
  await shot('13-reload-exterior-persisted');
  await step('reload-exterior-persisted', { summary: stateSummary(d), labels: d.labels });

  // 回到店内（真实 E 键门交互）后进入顾客动态路线阶段
  try { await walk([[736, 880]], { tol: 14, maxMs: 3500 }); } catch { /* 门前碰撞边缘停步也可交互 */ }
  await pressKey('KeyE', 'e', 69, 2000);
  const shopBack = await waitFor((x) => x.ready && x.region === 'scene_shop', 7000);
  check('back-inside-shop-after-exterior', shopBack.region === 'scene_shop', shopBack.region);
  await sleep(650);

  // E. 顾客动态路线：时间推进触发真实到店/选购 → 编辑器中再移动货架并提交 → 在途行程重建且状态/订单不丢
  const advance = async (minutes, waitMs = 1700) => { await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');b.runtime.session.advanceGameMinutes(${minutes});return true;})()`); await sleep(waitMs); };
  await advance(12, 1800);
  const custBefore = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const sim=b.runtime.customerSimulation;const cs=sim.getActiveCustomers();return JSON.stringify({time:b.runtime.session.getTime(),active:cs.map(c=>({id:c.id,status:c.status,position:sim.getCustomerLocation(c.id),orderId:c.orderId,journeyPoints:c.journey.path.length,routeId:c.journey.routeId??null})),stats:sim.getOperatingStatistics(),routePointCount:sim.route.points.length});})()`));
  await step('customers-before-live-move', custBefore);
  await shot('14-customers-active-before-layout-change');
  // 打开编辑器 → 拖日用品货架从中心 (592,448) 到 (592,464) → grid(30,27) rect y432..496, 交互点 y406（避开花架/不重叠）
  await clickNode('HudShopExteriorToggle', 650); await clickNode('EditorTabInterior', 550);
  await dragWorld(592, 448, 592, 464);
  d = await dbg();
  const dailyDraft = d.editor.interiorModules.find((m) => m.id === 'shelf_daily_main');
  check('drag-daily-shelf-draft', dailyDraft?.gridY === 27 && dailyDraft?.rect.y === 432 && d.editor.issues.length === 0 && d.editor.previewActive === false, { dailyDraft, issues: d.editor.issues, notice: d.editor.notice, preview: d.editor.previewActive });
  check('daily-draft-accessibility-ok', d.editor.accessibility.ok === true, d.editor.accessibility);
  await shot('15-live-move-draft-with-customers');
  await clickNode('InteriorConfirm', 1500);
  d = await dbg();
  const custAfter = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const sim=b.runtime.customerSimulation;const cs=sim.getActiveCustomers();return JSON.stringify({active:cs.map(c=>({id:c.id,status:c.status,position:sim.getCustomerLocation(c.id),orderId:c.orderId,journeyPoints:c.journey.path.length})),stats:sim.getOperatingStatistics(),routePointCount:sim.route.points.length,shelfAccess:sim.route.shelfAccessPoints??null,routeShelfAccess:b.getStoreLayoutDebugState().route.shelfAccessPoints});})()`));
  await step('customers-after-live-move', custAfter);
  check('live-layout-change-retains-original-customers', custBefore.active.every((c) => custAfter.active.some((a) => a.id === c.id)) && custAfter.stats.arrivals >= custBefore.stats.arrivals, { before: custBefore.active, after: custAfter.active, statsBefore: custBefore.stats, statsAfter: custAfter.stats });
  const dailyAccess = d.store.route.shelfAccessPoints.find((a) => a.containerId === 'shop_shelf_daily');
  const dailyPoint = d.store.route.canonicalPoints.find((p) => p.id === dailyAccess?.pointId);
  check('live-move-rebuilds-route-interaction', dailyPoint?.y === 406 && dailyPoint?.x === 592 && d.store.shopRegion.shelfInteractions.find((i) => i.id === 'shop_shelf_daily')?.y === 406, { access: dailyAccess, point: dailyPoint, inter: d.store.shopRegion.shelfInteractions });
  check('live-move-active-journeys-rebuilt', custAfter.active.every((c) => c.journeyPoints >= 1) && custAfter.active.find((c) => c.id === 'customer_000001')?.journeyPoints > (custBefore.active.find((c) => c.id === 'customer_000001')?.journeyPoints ?? 0), { before: custBefore.active, after: custAfter.active });
  await shot('16-customers-after-live-layout-commit');
  await advance(4, 1800);
  const custLater = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const sim=b.runtime.customerSimulation;return JSON.stringify({active:sim.getActiveCustomers().map(c=>({id:c.id,status:c.status,orderId:c.orderId})),stats:sim.getOperatingStatistics(),wallet:b.runtime.economy.getWalletBalanceCents()});})()`));
  await shot('17-customers-after-live-advance');
  await step('customers-later', custLater);

  // F. 取消不改布局（在店内模式移动后取消）
  const beforeCancel = d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor').map((i) => [i.id, i.gridX, i.gridY]);
  await clickNode('HudShopExteriorToggle', 650); await clickNode('EditorTabInterior', 550);
  await dragWorld(592, 464, 592, 480); // 把刚移动过的日用品货架再向下移一次（合法新位置），随后取消
  await clickNode('InteriorCancel', 750);
  d = await dbg();
  check('cancel-rolls-back-layout', d.editor === null && JSON.stringify(d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor').map((i) => [i.id, i.gridX, i.gridY])) === JSON.stringify(beforeCancel), { before: beforeCancel, after: d.store.committed.instances.filter((i) => i.spaceId === 'shop_floor').map((i) => [i.id, i.gridX, i.gridY]) });
  await shot('18-cancel-rollback');

  check('h5-no-console-errors', errs.length === 0, errs.slice(0, 8));
  result.passed = true;
} catch (e) {
  result.passed = false;
  result.errors.push(String(e?.stack || e));
  console.log('SCRIPT ERROR', e?.stack || e, 'errs=', JSON.stringify(errs.slice(0, 10)));
  try { await shot('99-error'); } catch { /* ignore */ }
}
result.h5Errors = errs.slice(0, 20);
result.finishedAt = new Date().toISOString();
fs.writeFileSync(LOG, JSON.stringify(result, null, 2));
console.log('RESULT', result.passed, 'checks', result.checks.filter((c) => c.ok).length, '/', result.checks.length, 'h5Errors', errs.length);
h.close();
process.exit(result.passed ? 0 : 1);
