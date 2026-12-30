/**
 * TASK-025 真实 H5 验收脚本（Chrome + Cocos 3.8.8 构建）。
 * 用法：node verify-025.cjs desktop|mobile [webm录制]
 * 依赖 playwright-core（本机：/Users/a1-6/aiworkplace/.roottools/playwright-core），可用 PLAYWRIGHT_CORE 覆盖。
 * 浏览器使用临时隔离上下文，不读取既有人类玩家 localStorage。视频只写本机、不入 Git。
 */
const fs = require('fs');
const path = require('path');
const corePath = process.env.PLAYWRIGHT_CORE || '/Users/a1-6/aiworkplace/.roottools/playwright-core';
const { chromium } = require(corePath);
const mode = process.argv[2] === 'mobile' ? 'mobile' : 'desktop';
const recordVideo = process.argv.includes('--record');
const URL = process.env.ISO_URL || 'http://127.0.0.1:18028/town-shop-027a-r2/';
const OUT = process.env.TEST_OUT || '/tmp/iso027accept';

(async () => {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const results = { mode, url: URL, checks: [], errors: [], labels: {} };
  const check = (name, pass, detail) => {
    results.checks.push({ name, pass: Boolean(pass), detail: detail === undefined ? null : detail });
    console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' :: ' + JSON.stringify(detail).slice(0, 240)));
  };
  try {
    const page = await browser.newPage(mode === 'mobile'
      ? { viewport: { width: 844, height: 390 }, hasTouch: true }
      : { viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => { results.errors.push('pageerror: ' + e.message); });
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) results.errors.push('http ' + r.status() + ' ' + r.url().slice(0, 200)); });
    page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !t.includes('Failed to load resource') && !t.includes('Ignored attempt to cancel a touchstart event')) results.errors.push('console: ' + t.slice(0, 500)); });
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForFunction(() => window.cc && cc.director && cc.director.getScene(), { timeout: 60000 });
    await page.waitForTimeout(1200);
    results.viewport = await page.evaluate(() => ({ visible: cc.view.getVisibleSize(), frame: cc.view.getFrameSize(), canvas: document.querySelector('canvas').getBoundingClientRect().toJSON() }));

    const labels = () => page.evaluate(() => cc.director.getScene().getComponentsInChildren('cc.Label').filter((l) => l.node.activeInHierarchy).map((l) => l.string));
    const click = async (name) => {
      const p = await page.evaluate((name) => {
        const t = cc.director.getScene().getComponentsInChildren('cc.UITransform').find((t) => t.node.activeInHierarchy && (t.node.name === name || t.node.getComponent('cc.Label')?.string === name));
        if (!t) return null;
        const r = t.getBoundingBoxToWorld(); const c = document.querySelector('canvas').getBoundingClientRect(); const v = cc.view.getVisibleSize();
        return [c.x + r.center.x * c.width / v.width, c.bottom - r.center.y * c.height / v.height];
      }, name);
      if (!p) throw new Error('no node/label ' + name);
      if (mode === 'mobile') await page.touchscreen.tap(p[0], p[1]);
      else await page.mouse.click(p[0], p[1], { delay: 60 });
      await page.waitForTimeout(520);
    };
    const until = async (s, ms = 30000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        if ((await labels()).some((x) => x.includes(s))) return;
        await page.waitForTimeout(200);
      }
      console.log((await labels()).slice(-18));
      throw new Error('until ' + s);
    };
    const clickWorld = async (wx, wy) => {
      const p = await page.evaluate(([wx, wy]) => {
        const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');
        const root = b.worldRoot.position; const c = document.querySelector('canvas').getBoundingClientRect(); const v = cc.view.getVisibleSize();
        const ux = v.width / 2 + root.x + (wx + wy)*.54; const uy = v.height / 2 + root.y + (wy-wx)*.27;
        return [c.x + ux * c.width / v.width, c.bottom - uy * c.height / v.height];
      }, [wx, wy]);
      if (mode === 'mobile') await page.touchscreen.tap(p[0], p[1]);
      else await page.mouse.click(p[0], p[1], { delay: 60 });
      await page.waitForTimeout(650);
    };
    const dbg = () => page.evaluate(() => {
      const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');
      const r = b.runtime; const e = b.getStoreEditorDebugState();
      return {
        editor: e, snapshot: r.storeLayout.getSnapshot(), draft: r.storeLayout.getDraft()?.working ?? null,
        wallet: r.economy.getWalletBalanceCents(),
        capDaily: r.economy.getContainerCapacity('shop_shelf_daily'),
        ledger: r.economy.getLedgerEntries().filter(x => x.type === 'layout').length,
        op: r.shopOperation.getState(), paused: r.session.isPaused(),
        gridOverlay: (() => { const s = cc.director.getScene(); const t = s.getComponentsInChildren('cc.UITransform').find(t => t.node.name === 'LayoutGridOverlay'); return t ? { children: t.node.children.length, parent: t.node.parent?.name ?? null } : null; })(),
      };
    });
    const shot = (name) => page.screenshot({ path: path.join(OUT, mode + '-' + name + '.png') });

    await until('开始新游戏');
    await shot('01-start');
    await click('开始新游戏');
    await until('营业中');
    results.labels.afterNewGame = (await labels()).slice(-14);
    await shot('02-newgame');

    if (recordVideo) {
      await page.evaluate(() => {
        const c = document.querySelector('canvas');
        window.__rec = new MediaRecorder(c.captureStream(12), { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 1200000 });
        window.__recparts = [];
        window.__rec.ondataavailable = (e) => window.__recparts.push(e.data);
        window.__recdone = new Promise((resolve) => { window.__rec.onstop = () => { const b = new Blob(window.__recparts, { type: 'video/webm' }); const f = new FileReader(); f.onload = () => resolve(f.result); f.readAsDataURL(b); }; });
        window.__rec.start();
      });
    }

    if ((await labels()).includes('今天得留你值班')) await click('今天得留你值班');
    await click('店面');
    await click('打烊后装修');
    await until('主格', 20000);
    await shot('03-exterior-editor');
    let d = await dbg();
    check('exterior editor opens (in-shop draft panel before switching)', d.editor && d.editor.open && d.editor.mode === 'exterior', { mode: d.editor && d.editor.mode });
    await click('EditorTabInterior');
    await page.waitForTimeout(500);
    d = await dbg();
    check('interior editor opens with 60x44 space and grid overlay', d.editor.mode === 'interior' && d.gridOverlay !== null && d.gridOverlay.children > 20, d.gridOverlay);
    const spaces = await page.evaluate(() => { const b = cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'); const v = b.runtime.storeLayout.getInteriorDraftView(); return v.gridSpace; });
    check('interior gridSpace 60x44 16px', spaces.cols === 60 && spaces.rows === 44 && spaces.cellSize === 16, spaces);
    const labelList = await labels();
    results.labels.interiorOpen = labelList.slice(-22);
    check('interior panel shows expand/confirm/cancel and title', labelList.includes("主格") && labelList.some(s => s.includes('扩建')) && labelList.includes('确认装修') && labelList.includes('取消'));
    await shot('04-interior-grid');

    // 合法放置：招牌 4×1 在 (6,37) 世界中心 (104,600)。
    await click('InteriorPalette_deco_signboard');
    await clickWorld(108, 600);
    d = await dbg();
    const sign = d.draft && d.draft.instances.find(i => i.id === 'deco_signboard_1');
    check('valid placement deco_signboard at col6 row38 (same anchor both viewports)', sign && sign.gridX === 5 && sign.gridY === 37 && sign.rotation === 0, { sign, gridInfo: d.editor && d.editor.gridInfo });
    // 旋转四次回原状，并检查 90° 交换占格。
    const rotations = [];
    for (let i = 0; i < 4; i += 1) { await click('InteriorRotate'); const cur = await dbg(); rotations.push(cur.draft.instances.find(x => x.id === 'deco_signboard_1')?.rotation); }
    check('rotate cycles 90/180/270/0 and returns', JSON.stringify(rotations) === JSON.stringify([90, 180, 270, 0]), rotations);
    await shot('05-rotated-back');

    // 无效尝试：用暖灯点收银台；预览必须标红并给出短原因。
    await click('InteriorPalette_deco_warm_lamp');
    await clickWorld(700, 150);
    d = await dbg();
    const invalidOk = d.editor && d.editor.gridInfo && d.editor.gridInfo.valid === false && Array.isArray(d.editor.issues) && d.editor.issues.length > 0;
    check('invalid placement blocked with explicit reason', invalidOk, { gridInfo: d.editor && d.editor.gridInfo, issues: d.editor && d.editor.issues && d.editor.issues.slice(0, 1) });
    await shot('06-invalid-preview');

    // 撤销先清预览、再撤销上一步旋转。
    const revBefore = d.editor.revision;
    await click('InteriorUndo');
    d = await dbg();
    check('first undo clears red preview, draft unchanged revision', d.editor && d.editor.previewActive === false && d.editor.revision === revBefore, { revision: d.editor && d.editor.revision });
    await click('InteriorUndo');
    d = await dbg();
    check('second undo reverts previous draft operation (rotation 270)', d.editor && d.draft && d.draft.instances.find(i => i.id === 'deco_signboard_1').rotation === 270, { revision: d.editor && d.editor.revision, rotation: d.draft && d.draft.instances.find(i => i.id === 'deco_signboard_1').rotation });

    // 选日用品货架，换小架（占地/容量/费用），并解锁 north_bay。
    await clickWorld(560, 448);
    await until('换型保留');
    d = await dbg();
    results.labels.shelfSelected = (await labels()).filter(s => s.includes('件') || s.includes('列')).slice(-8);
    check('shelf selected shows row/col/footprint/price', d.editor.selectedModuleId === 'shelf_daily_main' && (await labels()).some(s => s.includes('14×4') && s.includes('40件')), { selected: d.editor.selectedModuleId });
    await shot('07-shelf-selected');
    await click('InteriorShelfSpec_shelf_daily_small');
    d = await dbg();
    check('shelf variant switch is draft-only before confirm', d.draft.instances.find(i => i.id === 'shelf_daily_main').catalogId === 'shelf_daily_small' && d.wallet === 100000 && d.capDaily === 40, { wallet: d.wallet, cap: d.capDaily });
    await shot('08-shelf-small');
    await click('InteriorExpand_north_bay');
    d = await dbg();
    check('expansion added to draft only (not charged yet)', d.draft.unlockedRegions.includes('north_bay') && d.wallet === 100000 && d.snapshot.unlockedRegions.length === 0, { draft: d.draft.unlockedRegions, wallet: d.wallet });
    await shot('09-expanded');

    // 确认：一笔扣费 30+120=150 元；容量 24；布局生效。
    await click('InteriorConfirm');
    await page.waitForTimeout(1600);
    d = await dbg();
    results.afterConfirm = { ...d, editor: d.editor === null ? null : d.editor.open, draft: null, snapshot: d.snapshot };
    check('confirm closes editor and commits layout', d.editor === null || d.editor.open === false, d.editor === null ? null : d.editor.mode);
    check('confirm charges exactly once (30+120 yuan)', d.wallet === 85000 && d.ledger === 1, { wallet: d.wallet, ledger: d.ledger });
    check('confirmed snapshot has unlocked north_bay, small shelf, lamp+sign', d.snapshot.unlockedRegions.includes('north_bay') && d.snapshot.instances.find(i => i.id === 'shelf_daily_main').catalogId === 'shelf_daily_small' && d.snapshot.instances.some(i => i.id === 'deco_signboard_1'), d.snapshot.instances.filter(i => i.spaceId === 'shop_floor').map(i => i.catalogId));
    check('real effective capacity is 24 after commit', d.capDaily === 24, d.capDaily);
    await shot('10-confirmed');

    if (recordVideo) {
      const data = await page.evaluate(() => { window.__rec.stop(); return window.__recdone; });
      fs.writeFileSync(path.join(OUT, 'grid-edit-desktop.webm'), Buffer.from(data.split(',')[1], 'base64'));
      console.log('saved local-only video grid-edit-desktop.webm');
    }

    // 再睡一会儿让自动存/回放稳定，然后手动存档、刷新、继续游戏验证持久化（新局是隔离上下文）。
    await page.waitForTimeout(500);
    await click('存档');
    await until('立即保存');
    await click('立即保存');
    await page.waitForTimeout(700);
    const ls = await labels();
    if (ls.includes('确认覆盖旧存档（保留备份）')) await click('确认覆盖旧存档（保留备份）');
    await page.waitForTimeout(700);
    await shot('11-saved');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.cc && cc.director && cc.director.getScene(), { timeout: 60000 });
    await page.waitForTimeout(1000);
    await until('继续游戏');
    await click('继续游戏');
    await page.waitForTimeout(1500);
    d = await dbg();
    results.afterReload = { wallet: d.wallet, capDaily: d.capDaily, unlocked: d.snapshot.unlockedRegions, op: d.op };
    check('reload restores small shelf, unlocked area, wallet, capacity', d.wallet === 85000 && d.capDaily === 24 && d.snapshot.unlockedRegions.includes('north_bay') && d.snapshot.instances.find(i => i.id === 'shelf_daily_main').catalogId === 'shelf_daily_small', results.afterReload);
    check('after reload editor is closed and not paused', (d.editor === null || d.editor.open === false) && d.paused === false, { paused: d.paused });
    await shot('12-reloaded');

    // 重新进入编辑并取消：状态与钱包都不变（闭店状态可直接装修）。
    const beforeCancel = JSON.stringify({ s: d.snapshot, w: d.wallet, cap: d.capDaily });
    await click('店面');
    await until('主格', 15000);
    await click('EditorTabInterior');
    await page.waitForTimeout(500);
    await click('InteriorPalette_deco_warm_lamp');
    await clickWorld(200, 600); // 空位合法放置（列13 行38 附近，避开墙与货架）
    d = await dbg();
    const draftHasLamp = d.draft && d.draft.instances.length > d.snapshot.instances.length && d.draft.instances.some(i => i.catalogId === 'deco_warm_lamp');
    await click('InteriorCancel');
    await page.waitForTimeout(700);
    d = await dbg();
    check('cancel rolls back draft and never charges', draftHasLamp && JSON.stringify({ s: d.snapshot, w: d.wallet, cap: d.capDaily }) === beforeCancel && (d.editor === null || d.editor.open === false), { wallet: d.wallet, cap: d.capDaily });
    await shot('13-after-cancel');

    results.labels.final = (await labels()).slice(-12);
    results.ok = results.checks.every((c) => c.pass) && results.errors.length === 0;
    fs.writeFileSync(path.join(OUT, mode + '-result.json'), JSON.stringify(results, null, 2) + '\n');
    console.log('RESULT', JSON.stringify({ mode, ok: results.ok, passed: results.checks.filter(c => c.pass).length, total: results.checks.length, errors: results.errors.length }));
    process.exitCode = results.ok ? 0 : 1;
  } catch (error) {
    results.errors.push('fatal: ' + (error && error.stack ? error.stack : String(error)));
    fs.writeFileSync(path.join(OUT, mode + '-result.json'), JSON.stringify(results, null, 2) + '\n');
    console.error('FATAL', error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
