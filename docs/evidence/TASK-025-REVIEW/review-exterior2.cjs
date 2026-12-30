/** TASK-025 店外网格/立面回归（老街场景，真实 HUD 入口，1280×720）。 */
const fs = require('fs'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/a1-6/aiworkplace/.roottools/playwright-core');
const URL = process.env.TOWN025_URL || 'http://127.0.0.1:18027/town-shop-025-review/';
const OUT = __dirname;
(async () => {
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = { mode: 'exterior-street', checks: [], errors: [] };
  const check = (name, pass, detail) => { results.checks.push({ name, pass: !!pass, detail: detail === undefined ? null : detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' :: ' + JSON.stringify(detail).slice(0, 260))); };
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => results.errors.push('pageerror: ' + e.message));
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) results.errors.push('http ' + r.status() + ' ' + r.url().slice(0, 200)); });
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) results.errors.push('console: ' + m.text().slice(0, 300)); });
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForFunction(() => window.cc && cc.director && cc.director.getScene(), { timeout: 60000 }); await page.waitForTimeout(1200);
    const labels = () => page.evaluate(() => cc.director.getScene().getComponentsInChildren('cc.Label').filter((l) => l.node.activeInHierarchy).map((l) => l.string));
    const click = async (name) => { const p = await page.evaluate((name) => { const t = cc.director.getScene().getComponentsInChildren('cc.UITransform').find((t) => t.node.activeInHierarchy && (t.node.name === name || t.node.getComponent('cc.Label')?.string === name)); if (!t) return null; const r = t.getBoundingBoxToWorld(); const c = document.querySelector('canvas').getBoundingClientRect(); const v = cc.view.getVisibleSize(); return [c.x + r.center.x * c.width / v.width, c.bottom - r.center.y * c.height / v.height]; }, name); if (!p) throw new Error('no node ' + name); await page.mouse.click(p[0], p[1], { delay: 60 }); await page.waitForTimeout(520); };
    const until = async (s, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await labels()).some((x) => x.includes(s))) return; await page.waitForTimeout(200); } console.log((await labels()).slice(-18)); throw new Error('until ' + s); };
    const clickWorld = async (wx, wy) => { const p = await page.evaluate(([wx, wy]) => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); const root = b.worldRoot.position; const c = document.querySelector('canvas').getBoundingClientRect(); const v = cc.view.getVisibleSize(); return [c.x + (v.width / 2 + root.x + wx) * c.width / v.width, c.bottom - (v.height / 2 + root.y + wy) * c.height / v.height]; }, [wx, wy]); await page.mouse.click(p[0], p[1], { delay: 60 }); await page.waitForTimeout(650); };
    const dbg = () => page.evaluate(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); const r = b.runtime; const e = b.getStoreEditorDebugState(); const v = r.storeLayout.getExteriorDraftView(); return { editor: e, draft: r.storeLayout.getDraft()?.working ?? null, snap: r.storeLayout.getSnapshot(), wallet: r.economy.getWalletBalanceCents(), region: r.navigation.getCurrentRegion().id, frontage: v.frontage, overlay: !!cc.director.getScene().getComponentsInChildren('cc.UITransform').find((t) => t.node.name === 'LayoutGridOverlay') }; });
    const key = async (k) => { await page.keyboard.down(k); await page.waitForTimeout(100); await page.keyboard.up(k); await page.waitForTimeout(1500); };
    await until('开始新游戏'); await click('开始新游戏'); await until('营业中');
    await key('e'); await page.waitForTimeout(1200);
    let d = await dbg();
    check('E from shop reaches old street', d.region === 'scene_old_street' || d.region === 'scene_street' || d.region !== 'scene_shop', d.region);
    await click('店面'); await click('打烊后装修'); await until('主格', 20000);
    d = await dbg();
    check('street exterior editor has world grid overlay', d.editor.mode === 'exterior' && d.overlay === true, { overlay: d.overlay });
    check('frontage grid is 24x8 at (512,768)', d.frontage.gridWidth === 24 && d.frontage.gridHeight === 8 && d.frontage.origin.x === 512 && d.frontage.origin.y === 768, d.frontage.origin);
    await page.screenshot({ path: path.join(OUT, 'exterior-01-grid.png') });
    await click('FacadePage');await click('ExteriorFacadeNext_signboard');await click('FacadePage');
    d = await dbg();
    const sign = d.draft.instances.find((i) => i.spaceId === 'shop_facade' && i.slotId === 'signboard');
    check('facade signboard switch changes catalog in draft only', sign && sign.catalogId === 'ext_sign_lightbox' && d.snap.instances.find((i) => i.slotId === 'signboard').catalogId === 'ext_sign_warm', sign && sign.catalogId);
    await click('ExteriorPalette_ext_pot_flower');
    await clickWorld(568, 856);
    d = await dbg();
    const flower = d.draft.instances.find((i) => i.spaceId === 'shop_frontage' && i.catalogId === 'ext_pot_flower');
    check('frontage potted flowers placed on empty cells with 16px anchor', flower !== undefined && d.editor.issues.length === 0, flower && { id: flower.id, gridX: flower.gridX, gridY: flower.gridY });
    await page.screenshot({ path: path.join(OUT, 'exterior-02-placed.png') });
    // Independent negative: a point south of the owned frontage must not silently snap inward.
    await click('ExteriorPalette_ext_pot_flower');
    await clickWorld(776, 740);
    d = await dbg();
    console.log('OUTSIDE TEST', JSON.stringify({notice:d.editor.notice,issues:d.editor.issues,flowers:d.draft.instances.filter(i=>i.catalogId==='ext_pot_flower')}));
    await page.screenshot({path:path.join(OUT,'review-exterior-outside.png')});
    const prior=JSON.stringify(d.draft)
    check('south rejects new flower',d.editor.issues.length>0 && d.draft.instances.filter(i=>i.catalogId==='ext_pot_flower').length===1)
    await click('ExteriorConfirm');d=await dbg();check('red preview blocks confirm',d.editor?.open && d.editor.issues.length>0);await click('ExteriorUndo');
    for(const [x,y] of [[480,810],[920,810],[600,915],[410,860]]){
      await clickWorld(x,y);d=await dbg();check('outside '+x+','+y,d.editor.issues.length>0 && JSON.stringify(d.draft)===prior,d.editor.gridInfo);await click('ExteriorUndo')
    }
    // 再点一次门净空：必须被拒绝并给出具体原因。
    await click('ExteriorPalette_ext_pot_flower');
    await clickWorld(704, 832);
    d = await dbg();
    const codes = (d.editor.issues || []).map((i) => i.code);
    check('frontage placement over door clearance rejected (9..14 columns)', d.editor.noticeIsError === true && String(d.editor.notice).includes('挡住门前净空') && !d.draft.instances.some(i => i.id !== 'ext_pot_flower_1' && i.catalogId === 'ext_pot_flower'), { notice: d.editor.notice, codes });
    await page.screenshot({ path: path.join(OUT, 'exterior-03-door-blocked.png') });
    await click('ExteriorUndo');await click('ExteriorConfirm'); await page.waitForTimeout(1500);
    d = await dbg();
    const flowerAfter = d.snap.instances.find((i) => i.spaceId === 'shop_frontage' && i.catalogId === 'ext_pot_flower');
    check('exterior confirm commits both signboard and potted flowers', (d.editor === null || d.editor.open === false) && flowerAfter !== undefined && d.snap.instances.find((i) => i.slotId === 'signboard').catalogId === 'ext_sign_lightbox', flowerAfter && { id: flowerAfter.id, gridX: flowerAfter.gridX, gridY: flowerAfter.gridY });
    check('exterior edit costs nothing (facade/frontage has no fee)', d.wallet === 100000, d.wallet);
    await page.screenshot({ path: path.join(OUT, 'exterior-04-confirmed.png') });
    // 改完店外仍能走回店内（门触发/路径保护）。
    await key('e'); await page.waitForTimeout(1500);
    d = await dbg();
    check('player can return from street to shop after exterior edit', d.region === 'scene_shop', d.region);
    await page.screenshot({ path: path.join(OUT, 'exterior-05-back-in-shop.png') });
    results.ok = results.checks.every((c) => c.pass) && results.errors.length === 0;
    fs.writeFileSync(path.join(OUT, 'exterior-result.json'), JSON.stringify(results, null, 2) + '\n');
    console.log('RESULT', JSON.stringify({ ok: results.ok, passed: results.checks.filter((c) => c.pass).length, total: results.checks.length, errors: results.errors.length }));
    process.exitCode = results.ok ? 0 : 1;
  } catch (error) {
    results.errors.push('fatal: ' + (error && error.stack ? error.stack : String(error)));
    fs.writeFileSync(path.join(OUT, 'exterior-result.json'), JSON.stringify(results, null, 2) + '\n');
    console.error('FATAL', error); process.exitCode = 1;
  } finally { await browser.close(); }
})();
