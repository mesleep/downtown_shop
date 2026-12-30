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


    const game=f=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
    const go = async (key,axis,target,sign) => {await page.keyboard.down(key);let samples=[];for(let i=0;i<240;i++){if((await labels()).includes('今天得留你值班')){await page.keyboard.up(key);await click('今天得留你值班');await page.keyboard.down(key);continue;}let d=await game(b=>b.getPlayerMotionDebugState());samples.push(d);if(d.playerPosition[axis]*sign>=target*sign || (d.blocked && i>3))break;await page.waitForTimeout(66);}await page.keyboard.up(key);await page.waitForTimeout(200);return {last:await game(b=>b.getPlayerMotionDebugState()),blocked:samples.some(d=>d.blocked),max:Math.max(...samples.map(d=>d.playerPosition[axis]))}};
    const current=()=>game(b=>({p:b.getPlayerMotionDebugState().playerPosition,closed:b.runtime.navigation.getCurrentRegion().obstacles.find(o=>o.id==='closed_north_bay'),wallet:b.runtime.economy.getWalletBalanceCents(),reach:b.runtime.storeLayout.getInteriorAccessibilityReport().reachableCellCount,vis:!!cc.director.getScene().getComponentsInChildren('cc.Label').find(l=>l.string==='北区 · 待扩建'&&l.node.activeInHierarchy)}));
    await until('开始新游戏');await click('开始新游戏');await until('营业中');
    let d=await current();check('new store north bay physically closed and visually marked',d.closed&&d.vis,d);await shot('north-locked');
    console.log('LEFT',JSON.stringify(await go('a','x',421,-1)));console.log('UP',JSON.stringify(await go('w','y',536,1)));console.log('RIGHT',JSON.stringify(await go('d','x',480,1)));let g=await go('w','y',640,1);d=await current();check('player cannot walk into locked north bay',g.blocked&&g.max<576&&g.max>530,{p:d.p,blocked:g.blocked,wall:d.closed});await shot('north-wall-collision');
    // Actual UI click, including folding the panel to select the rightmost shelf.
    if((await labels()).includes('今天得留你值班'))await click('今天得留你值班');await click('店面');await click('打烊后装修');await until('主格');await click('EditorTabInterior');await click('Fold');await clickWorld(832,448);let e=await dbg();check('fold panel allows rightmost shelf selection',e.editor.selectedModuleId==='shelf_stationery_main',e.editor.selectedModuleId);await click('Fold');let ll=await labels();check('correct small/large/special shelf names and capacities',ll.some(s=>s.includes('小架 24件'))&&ll.some(s=>s.includes('大架 60件'))&&ll.some(s=>s.includes('专架 40件')),ll.filter(s=>s.includes('件')));await shot('right-shelf-expanded-panel');
    await click('InteriorExpand_north_bay');d=await current();check('paid expansion is draft-only before confirm',d.closed&&d.wallet===100000,d);await click('InteriorConfirm');await page.waitForTimeout(700);d=await current();check('confirmed north bay is open and charged once',!d.closed&&!d.vis&&d.wallet===88000,d);await shot('north-open');
    g=await go('w','y',625,1);d=await current();check('player walks into newly opened north bay',d.p.y>600&&!g.blocked,d);await shot('north-walk-inside');
    results.ok=results.checks.every(c=>c.pass)&&results.errors.length===0;fs.writeFileSync(path.join(OUT,'north-result.json'),JSON.stringify(results,null,2));console.log('RESULT',JSON.stringify({ok:results.ok,passed:results.checks.filter(c=>c.pass).length,total:results.checks.length,errors:results.errors}));process.exitCode=results.ok?0:1;
  }catch(error){console.error('FATAL',error);process.exitCode=1}finally{await browser.close()}
})();
