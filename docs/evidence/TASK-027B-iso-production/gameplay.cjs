/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso027baccept',URL=process.env.ISO_URL||'http://127.0.0.1:18029/town-shop-027b/';
(async()=>{let browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});const check=(label,pass,detail)=>{checks.push({label,pass:!!pass,detail});console.log(pass?'PASS':'FAIL',label,JSON.stringify(detail??'').slice(0,500))};
const game=(f)=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
const labels=()=>page.evaluate(()=>cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string));
const shot=n=>page.screenshot({path:path.join(OUT,n+'.png')});
const waitFor=async(f,timeout=20000)=>{let t=Date.now();while(Date.now()-t<timeout){try{let v=await f();if(v)return v}catch{}await page.waitForTimeout(150)}throw Error('waitFor timeout '+(await labels()).slice(-12).join('|'))};
const click=async(name)=>{let p=await page.evaluate(name=>{let t=cc.director.getScene().getComponentsInChildren('cc.UITransform').find(t=>t.node.activeInHierarchy&&(t.node.name===name||t.node.getComponent('cc.Label')?.string===name));if(!t)return null;let r=t.getBoundingBoxToWorld(),c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+r.center.x*c.width/v.width,c.bottom-r.center.y*c.height/v.height]},name);if(!p)throw Error('no UI '+name);await page.mouse.click(...p,{delay:45});await page.waitForTimeout(350)};
const story=async()=>{const ls=await labels();if(ls.includes('今天得留你值班'))await click('今天得留你值班');else if(ls.includes('下次提前商量'))await click('下次提前商量')};
const state=()=>game(b=>{let m=b.getPlayerMotionDebugState();return {p:m.playerPosition,region:m.regionId,blocked:m.blocked,face:m.facing,column:m.animationColumn,children:b.worldRoot?.children.map(n=>n.name)}});
const hold=async(keys,ms)=>{for(let k of keys)await page.keyboard.down(k);await page.waitForTimeout(ms);for(let k of keys)await page.keyboard.up(k);await page.waitForTimeout(150)};
const go=async(x,y,tol=23)=>{let last;for(let i=0;i<50;i++){await story();last=await state();let dx=x-last.p.x,dy=y-last.p.y,d=Math.hypot(dx,dy);if(d<tol){console.log('AT',x,y,JSON.stringify(last.p));return last;}let sx=last.region==='scene_shop'?(dx+dy)*.54:dx,sy=last.region==='scene_shop'?(dy-dx)*.27:dy;let angle=Math.round(Math.atan2(sy,sx)*4/Math.PI);let keys=[['d'],['w','d'],['w'],['w','a'],['a'],['s','a'],['s'],['s','d']][(angle+8)%8];await hold(keys,Math.max(100,Math.min(900,d/160*720)));}throw Error('cannot reach '+x+','+y+' at '+JSON.stringify(last))};
const enter=async(region)=>{await story();await page.keyboard.press('e');await waitFor(async()=>{try{return (await state()).region===region}catch{return false}},25000);await page.waitForTimeout(400);console.log('REGION',region)};
try{
 await page.goto(URL,{waitUntil:'load'});await waitFor(async()=>windowExists(),60000);
 function windowExists(){return page.evaluate(()=>window.cc&&cc.director&&cc.director.getScene()&&cc.director.getScene().getComponentsInChildren('cc.Label').some(l=>l.string==='开始新游戏'))}
 await click('开始新游戏');await waitFor(async()=> (await labels()).some(l=>l.includes('营业中')));await shot('play-new');const profile=await game(b=>({grid:b.runtime.storeLayout.getInteriorDraftView().placementGrid,layout:b.runtime.storeLayout.getSnapshot().schemaVersion,roomProfile:b.runtime.storeLayout.getSnapshot().roomProfile}));check('new game actual coarse profile 8 by 7',profile.grid?.cols===8&&profile.grid?.rows===7&&profile.grid?.cellSize===80&&profile.layout===4,profile);
 // Walk to far side of snack shelf via actual aisle, use screen-space keys.
 await go(520,390,19);await go(365,385,18);let behind=await state();await shot('play-behind-shelf');
 check('player walks behind long rack, natural back-to-front queue',behind.children.indexOf('Player')<behind.children.indexOf('TownProp_shelf_snacks_main')&&behind.p.y>352,behind);
 await go(520,390,18);await go(520,240,18);await go(365,240,18);let front=await state();await shot('play-front-shelf');
 check('player walks in front of long rack and is drawn after it',front.children.indexOf('Player')>front.children.indexOf('TownProp_shelf_snacks_main')&&front.p.y<272,front);
 // Obstacle collision: attempt logical move directly across rack by alternating screen directions.
 const collisionBefore=(await state()).p;await hold(['w','d'],300);let bump=await state();await hold(['w','d'],650);let bump2=await state();
 check('shelf collision blocks physical traversal', (bump.blocked||bump2.blocked||bump2.p.y<=262.5)&&bump2.p.y<=262.5,{before:collisionBefore,after:bump2.p,blocked:bump.blocked||bump2.blocked});await shot('play-collision');
 await go(520,240);await go(480,120);await enter('scene_old_street');await shot('play-street');
 check('shop door routes to existing street scene',(await state()).region==='scene_old_street');
 await go(704,690);await go(1080,690);await go(1080,355);await go(1344,373,28);await enter('scene_market');await shot('play-market');
 check('street entrance routes to existing wholesale market',(await state()).region==='scene_market');
 await go(530,416);await go(540,331);await go(650,340);await story();await page.keyboard.press('e');await waitFor(async()=> (await labels()).some(l=>l.includes('批发采购')));await shot('play-purchase');
 await click('PurchaseBatchFive');await click('PurchaseConfirm');
 let stock=await game(b=>({wallet:b.runtime.economy.getWalletBalanceCents(),warehouse:b.runtime.economy.getWarehouseTotalQuantity(),shelves:b.runtime.economy.getTotalShelfQuantity(),ledger:b.runtime.economy.getLedgerEntries().filter(e=>e.type==='purchase').length}));
 check('actual purchase UI bought 10 goods x5',stock.warehouse===50&&stock.wallet<100000,stock);await shot('play-purchase-result');
 await click('关闭');await go(530,331);await go(530,416);await go(125,416);await enter('scene_old_street');
 await go(1080,360);await go(1080,690);await go(704,690);await go(704,855,28);await enter('scene_shop');await story();await shot('play-returned');
 check('market/street/shop full round trip',(await state()).region==='scene_shop');
 await go(520,320);await go(640,326,28);await story();await page.keyboard.press('e');await waitFor(async()=> (await labels()).some(l=>l.includes('货架管理')));await click('ShelfAutoRestock');
 let filled=await game(b=>({warehouse:b.runtime.economy.getWarehouseTotalQuantity(),shelves:b.runtime.economy.getTotalShelfQuantity(),wallet:b.runtime.economy.getWalletBalanceCents()}));
 check('actual full-shop restock UI transfers purchased inventory',filled.warehouse===0&&filled.shelves===50,filled);await shot('play-restocked');await click('关闭');
 let last=null,traces=[],crossed=[];let t=Date.now();while(Date.now()-t<65000){await story();last=await game(b=>({sales:b.runtime.economy.getLedgerEntries().filter(x=>x.type==='sale').length,customers:b.getStoreLayoutDebugState().customers,stock:b.runtime.economy.getTotalShelfQuantity(),time:b.runtime.session.getTime(),staff:b.runtime.employeeAutomation.getPresentationState()}));for(let c of last.customers){let p=c.position;if(p){traces.push({id:c.id,x:p.x,y:p.y});if(p.x>240&&p.x<480&&p.y>272&&p.y<352)crossed.push(c);}}if(last.sales>0&&traces.length>0)break;await page.waitForTimeout(280)}
 check('actual customer simulation walks without traversing rack and auto checkout sells stock',traces.length>0&&crossed.length===0&&last.sales>0&&last.stock<50,{samples:traces.length,crossed:crossed.length,last});await shot('play-sold');
 await click('存档');await waitFor(async()=> (await labels()).includes('立即保存'));await click('立即保存');
 if((await labels()).includes('确认覆盖旧存档（保留备份）'))await click('确认覆盖旧存档（保留备份）');
 await page.waitForTimeout(500);await page.reload({waitUntil:'load'});await waitFor(async()=> (await labels()).includes('继续游戏'),60000);await click('继续游戏');await page.waitForTimeout(800);
 let saved=await game(b=>({warehouse:b.runtime.economy.getWarehouseTotalQuantity(),shelves:b.runtime.economy.getTotalShelfQuantity(),sales:b.runtime.economy.getLedgerEntries().filter(x=>x.type==='sale').length,region:b.runtime.navigation.getCurrentRegion().id}));
 check('actual save/refresh/continue preserves sold inventory and ledger',saved.region==='scene_shop'&&saved.sales>=last.sales&&saved.shelves<=last.stock,saved);await shot('play-save-reload');
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
