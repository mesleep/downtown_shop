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
const URL = process.env.TOWN025_URL || 'http://127.0.0.1:18027/town-shop-025-review/';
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
    const wp = (wx,wy) => page.evaluate(([wx,wy])=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'),root=b.worldRoot.position,c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+(v.width/2+root.x+wx)*c.width/v.width,c.bottom-(v.height/2+root.y+wy)*c.height/v.height]},[wx,wy]);
    const go = async (key,axis,target,sign) => {await page.keyboard.down(key);let samples=[];for(let i=0;i<100;i++){let d=await game(b=>b.getPlayerMotionDebugState());samples.push(d);if(d.playerPosition[axis]*sign>=target*sign || (d.blocked && i>3))break;await page.waitForTimeout(70);}await page.keyboard.up(key);await page.waitForTimeout(180);return {last:await game(b=>b.getPlayerMotionDebugState()),blocked:samples.some(d=>d.blocked),max:Math.max(...samples.map(d=>d.playerPosition[axis]))}};
    await until('开始新游戏'); await click('开始新游戏'); await until('营业中');
    await click('店面'); await click('打烊后装修'); await until('主格'); await click('EditorTabInterior');
    let a=await wp(248,448), z=await wp(248,544);
    await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...z,{steps:16}); await page.mouse.up(); await page.waitForTimeout(700);
    let d=await dbg(); let shelf=d.draft.instances.find(i=>i.id==='shelf_snacks_main'); check('actual drag moves snack shelf 6 grid rows',shelf.gridX===9 && shelf.gridY===32,shelf); await shot('review-drag'); await click('InteriorConfirm'); await page.waitForTimeout(700);
    let layout=await game(b=>b.getStoreLayoutDebugState()); console.log('LAYOUT',JSON.stringify({obstacles:layout.shopRegion.shelfObstacles,interactions:layout.shopRegion.shelfInteractions,access:layout.route.shelfAccessPoints}));
    check('committed collision and service location changed together',layout.shopRegion.shelfObstacles.some(o=>o.id.includes('snacks')&&o.y===512),layout.shopRegion.shelfObstacles);
    console.log('POSITION',JSON.stringify(layout.player));
    let g=await go('w','y',340,1);console.log('GO UP',g.last.playerPosition,g.blocked);
    g=await go('a','x',248,-1);console.log('GO LEFT',g.last.playerPosition,g.blocked);
    g=await go('w','y',490,1); console.log('OLD SPACE',g.last.playerPosition,g.blocked);check('player walks through old shelf footprint',g.max>480,g.last.playerPosition);
    g=await go('w','y',599,1);console.log('BUMP',g.last.playerPosition,g.blocked);check('player blocked at relocated shelf',g.blocked&&g.max<512,g.last.playerPosition);await shot('review-collision');
    // Test setup in this disposable context only: stock through normal economy command, not a real user save.
    let seeded=await game(b=>{let r=b.runtime,e=r.economy,t=r.session.getTime();let items=r.config.getItems().map(i=>({itemId:i.id,quantity:5}));let p=e.purchaseStock({purchaseId:'review-seed-025',shopId:'shop_main',supplierId:'supplier_market',lines:items},t);let ts=[];for(let item of items){for(let shelf of ['shop_shelf_snacks','shop_shelf_daily','shop_shelf_stationery']){try{ts.push(e.transferStock({transferId:'review-'+item.itemId,shopId:'shop_main',itemId:item.itemId,fromContainerId:'warehouse_main',toContainerId:shelf,quantity:5}));break}catch{}}}r.employeeAutomation.assignTask('cashier');return {total:e.getTotalShelfQuantity(),wallet:e.getWalletBalanceCents(),purchase:p,transfers:ts.length,staff:r.employeeAutomation.getTask()}});console.log('SEEDED',JSON.stringify(seeded).slice(0,1000));
    // Reopen via game button, sample live render positions and order ledger until checkout.
    console.log('REOPEN',await game(b=>({result:b.runtime.reopenShop(),op:b.runtime.shopOperation.getState(),paused:b.runtime.session.isPaused()}))); await page.waitForTimeout(500);
    let traces=[], crossed=[]; let start=Date.now(), last=null;while(Date.now()-start<130000){last=await game(b=>{let r=b.runtime,l=b.getStoreLayoutDebugState();return {customers:l.customers,orders:r.economy.getOrders().map(o=>({id:o.id,status:o.status})),sales:r.economy.getLedgerEntries().filter(x=>x.type==='sale').length,shelf:r.economy.getTotalShelfQuantity(),time:r.session.getTime(),staff:r.employeeAutomation.getPresentationState()}});for(let c of last.customers){let p=c.position;if(p){traces.push({id:c.id,status:c.status,x:p.x,y:p.y});if(p.x>144&&p.x<352&&p.y>512&&p.y<576)crossed.push(c);}}if(last.sales>0&&traces.length>0)break;if((await labels()).includes('今天得留你值班'))await click('今天得留你值班');await page.waitForTimeout(250)}
    check('actual customer walk samples never enter shifted shelf',traces.length>0&&crossed.length===0,{samples:traces.length,crossed});check('real checkout after layout move',last.sales>0&&last.shelf<seeded.total,last);await shot('review-sale');
    fs.writeFileSync(path.join(OUT,'review-live.json'),JSON.stringify({results,traces,last,layout,seeded},null,2)); console.log('RESULT',JSON.stringify({checks:results.checks,errors:results.errors}).slice(0,3500));process.exitCode=results.checks.every(c=>c.pass)?0:1;
  }catch(error){console.error('FATAL',error);process.exitCode=1}finally{await browser.close()}
})();
