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
const URL = 'http://127.0.0.1:18026/town-shop-025/';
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


    const game=f=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
    const go = async (key,axis,target,sign) => {await page.keyboard.down(key);let samples=[];for(let i=0;i<240;i++){if((await labels()).includes('今天得留你值班')){await page.keyboard.up(key);await click('今天得留你值班');await page.keyboard.down(key);continue;}let d=await game(b=>b.getPlayerMotionDebugState());samples.push(d);if(d.playerPosition[axis]*sign>=target*sign || (d.blocked && i>3))break;await page.waitForTimeout(66);}await page.keyboard.up(key);await page.waitForTimeout(200);return {last:await game(b=>b.getPlayerMotionDebugState()),blocked:samples.some(d=>d.blocked),max:Math.max(...samples.map(d=>d.playerPosition[axis]))}};
    const current=()=>game(b=>({p:b.getPlayerMotionDebugState().playerPosition,closed:b.runtime.navigation.getCurrentRegion().obstacles.find(o=>o.id==='closed_north_bay'),wallet:b.runtime.economy.getWalletBalanceCents(),reach:b.runtime.storeLayout.getInteriorAccessibilityReport().reachableCellCount,vis:!!cc.director.getScene().getComponentsInChildren('cc.Label').find(l=>l.string==='北区 · 待扩建'&&l.node.activeInHierarchy)}));

    await until('开始新游戏');await click('开始新游戏');await until('营业中');
    const seed=await game(b=>{const r=b.runtime,e=r.economy;const items=r.config.getItems().map(i=>({itemId:i.id,quantity:5}));e.purchaseStock({purchaseId:'v3-old-review',shopId:'shop_main',supplierId:'supplier_market',lines:items},r.session.getTime());for(const item of items){for(const shelf of ['shop_shelf_snacks','shop_shelf_daily','shop_shelf_stationery']){try{e.transferStock({transferId:'v3-'+item.itemId,shopId:'shop_main',itemId:item.itemId,fromContainerId:'warehouse_main',toContainerId:shelf,quantity:5});break}catch{}}}r.employeeAutomation.assignTask('cashier');return e.getTotalShelfQuantity()});console.log('STOCK',seed);
    await go('a','x',421,-1);await go('w','y',536,1);await go('d','x',480,1);await go('w','y',625,1);
    const old=await current();console.log('OLD PLAYER',old);
    const customers=()=>game(b=>b.runtime.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,journey:c.journey})));
    let cust=[];for(let j=0;j<280;j++){if((await labels()).includes('今天得留你值班'))await click('今天得留你值班');cust=await customers();if(cust.some(c=>c.status!=='leaving'))break;await page.waitForTimeout(200)}
    check('old original locked v3 can stand north with live NPC',old.p.y>600&&cust.length>0,{old,cust});await shot('legacy-v3-pre');
    await click('存档');await until('立即保存');await click('立即保存');if((await labels()).includes('确认覆盖旧存档（保留备份）'))await click('确认覆盖旧存档（保留备份）');await page.waitForTimeout(500);
    const store=await page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('town_shop.save.')).map(k=>[k,localStorage[k]])));
    const before=await game(b=>({wallet:b.runtime.economy.getWalletBalanceCents(),layout:b.runtime.storeLayout.getSnapshot(),shelf:b.runtime.economy.getTotalShelfQuantity(),customers:b.runtime.customerSimulation.getActiveCustomers().map(c=>c.id)}));console.log('BEFORE',JSON.stringify(before).slice(0,200));
    await page.addInitScript(s=>{if(location.port==='18027'&&!sessionStorage.reviewLegacyInjected){for(const [k,v] of Object.entries(s))localStorage.setItem(k,v);sessionStorage.reviewLegacyInjected='1'}},store);
    await page.goto('http://127.0.0.1:18027/town-shop-025-review-v2/');await page.waitForFunction(()=>window.cc&&cc.director&&cc.director.getScene(),{timeout:60000});await until('继续游戏',60000);await click('继续游戏');await page.waitForTimeout(500);
    const after=await game(b=>({wallet:b.runtime.economy.getWalletBalanceCents(),layout:b.runtime.storeLayout.getSnapshot(),shelf:b.runtime.economy.getTotalShelfQuantity(),customers:b.runtime.customerSimulation.getActiveCustomers().map(c=>c.id),player:b.getPlayerMotionDebugState().playerPosition}));console.log('AFTER',JSON.stringify(after).slice(0,200));
    check('legacy v3 active NPC save preserves stock, money, layout and customer IDs and relocates player safely',after.player.y<576&&after.wallet===before.wallet&&after.shelf===before.shelf&&JSON.stringify(after.layout)===JSON.stringify(before.layout)&&before.customers.every(id=>after.customers.includes(id)),{before,after});await shot('legacy-v3-post');
    results.ok=results.checks.every(c=>c.pass)&&results.errors.length===0;fs.writeFileSync(path.join(OUT,'legacy-v3-result.json'),JSON.stringify(results,null,2));console.log('RESULT',JSON.stringify({ok:results.ok,passed:results.checks.filter(c=>c.pass).length,total:results.checks.length,errors:results.errors}));process.exitCode=results.ok?0:1;
  }catch(error){console.error('FATAL',error);process.exitCode=1}finally{await browser.close()}
})();
