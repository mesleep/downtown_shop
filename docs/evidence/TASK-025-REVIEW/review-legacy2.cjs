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
const URL = 'http://127.0.0.1:18024/town-shop-024/';
const OUT = __dirname;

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
        const ux = v.width / 2 + root.x + wx; const uy = v.height / 2 + root.y + wy;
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


    const game = f => page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
    await until('开始新游戏');await click('开始新游戏');await until('营业中');await click('店面');await click('打烊后装修');await until('门前前坪');await click('EditorTabInterior');await click('InteriorPalette_deco_warm_lamp');await clickWorld(200,600);await click('InteriorConfirm');await page.waitForTimeout(600);
    const before=await game(b=>{let r=b.runtime,e=r.economy;const p=e.purchaseStock({purchaseId:'review-old-024',shopId:'shop_main',supplierId:'supplier_market',lines:[{itemId:'item_bottled_water',quantity:7}]},r.session.getTime());return {layout:r.storeLayout.getSnapshot(),wallet:e.getWalletBalanceCents(),warehouse:e.getWarehouseTotalQuantity(),history:r.employeeAutomation.getHistory()}});console.log('OLD',JSON.stringify(before).slice(0,2200));
    await click('存档');await until('立即保存');await click('立即保存');if((await labels()).includes('确认覆盖旧存档（保留备份）'))await click('确认覆盖旧存档（保留备份）');await page.waitForTimeout(700);
    const store=await page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('town_shop.save.')).map(k=>[k,localStorage[k]])));console.log('SAVE KEYS',Object.keys(store));if(!store['town_shop.save.main.v1'])throw Error('no isolated 024 save');
    // Copy only the isolated synthetic 024 storage into the 025 origin. No existing Chrome profile is accessed.
    await page.addInitScript(s=>{if(location.port==='18027'&&!sessionStorage.reviewLegacyInjected){for(let[k,v]of Object.entries(s))localStorage.setItem(k,v);sessionStorage.reviewLegacyInjected='1'}},store);
    await page.goto('http://127.0.0.1:18027/town-shop-025-review-v2/');await page.waitForFunction(()=>window.cc&&cc.director&&cc.director.getScene(),{timeout:60000});await page.waitForTimeout(1200);await until('继续游戏',60000);await click('继续游戏');await page.waitForTimeout(900);
    const after=await game(b=>{let r=b.runtime,e=r.economy;return {layout:r.storeLayout.getSnapshot(),wallet:e.getWalletBalanceCents(),warehouse:e.getWarehouseTotalQuantity(),history:r.employeeAutomation.getHistory(),diagnostics:r.getStoreLayoutDiagnostics()}});console.log('NEW',JSON.stringify(after).slice(0,2200));check('real 024 -> 025 isolated browser save preserves layout stock cash and memory',before.layout.schemaVersion===2&&after.layout.schemaVersion===3&&after.layout.unlockedRegions.includes('north_bay')&&JSON.stringify(before.layout.instances)===JSON.stringify(after.layout.instances)&&before.wallet===after.wallet&&before.warehouse===after.warehouse&&JSON.stringify(before.history)===JSON.stringify(after.history),{before:before.wallet,after:after.wallet,stock:after.warehouse,diagnostics:after.diagnostics});await shot('review-old-save');fs.writeFileSync(path.join(OUT,'legacy-result.json'),JSON.stringify({before,after,results},null,2));process.exitCode=results.checks.every(c=>c.pass)?0:1;
  }catch(error){console.error('FATAL',error);process.exitCode=1}finally{await browser.close()}
})();
