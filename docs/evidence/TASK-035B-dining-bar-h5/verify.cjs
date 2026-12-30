/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso035bar',URL=process.env.ISO_URL||'http://127.0.0.1:18037/town-shop-037/';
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

 const point=async(x,y,z=0)=>page.evaluate(([x,y,z])=>{let b=cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"),root=b.worldRoot.position,c=document.querySelector("canvas").getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+(v.width/2+root.x+(x+y)*.54)*c.width/v.width,c.bottom-(v.height/2+root.y+(y-x)*.27+z)*c.height/v.height]},[x,y,z]);
 const snap=()=>game(b=>({mods:b.runtime.storeLayout.getInteriorDraftView().modules.map(m=>({id:m.id,catalogId:m.catalogId,rect:m.rect,gx:m.gridX,gy:m.gridY})),editor:b.getStoreEditorDebugState(),wallet:b.runtime.economy.getWalletBalanceCents(),stations:b.runtime.foodBridge?.spatial?.getStations?.()??b.runtime.foodBridge?.cookPort?.getStations?.(),prepared:!!b.runtime.preparedFood}));
 await click("Status");await click("热食经营");await shot("food-empty");
 await click("关闭");await click("店面");await click("打烊后装修");await waitFor(async()=> (await labels()).some(s=>s.includes("主格")||s.includes("坐标开")));await click("EditorTabInterior");let d=await snap();check("actual v11 editor with prepared-food mode",d.prepared,d);let shelf=d.mods.find(m=>m.id==="shelf_daily_main");if(!shelf)throw Error("missing daily shelf");
 const orig=await point(shelf.rect.x+shelf.rect.width/2,shelf.rect.y+shelf.rect.height/2,43),dest=await point(560,232,43);
 await page.mouse.move(...orig);await page.mouse.down();await page.mouse.move(...dest,{steps:14});await page.mouse.up();await page.waitForTimeout(500);d=await snap();console.log("moved",JSON.stringify(d));
 // If dragged node isn't selected, click its current visible top.
 shelf=d.mods.find(m=>m.id==="shelf_daily_main");if(d.editor.selectedModuleId!==shelf.id){await page.mouse.click(...await point(shelf.rect.x+shelf.rect.width/2,shelf.rect.y+shelf.rect.height/2,43));await page.waitForTimeout(300);}
 const has=async name=>page.evaluate(name=>cc.director.getScene().getComponentsInChildren("cc.UITransform").some(t=>t.node.activeInHierarchy&&t.node.name===name),name);
 for(let i=0;i<5&&!await has("InteriorShelfSpec_shelf_daily_hot_food");i++)await click("InteriorShelfSpecNext");
 await click("InteriorShelfSpec_shelf_daily_hot_food");d=await snap();check("actual shelf variant switched to hot food",d.mods.find(m=>m.id==="shelf_daily_main").catalogId==="shelf_daily_hot_food",d);await shot("food-counter-draft");
 await click("Deselect");
 for(let i=0;i<8&&!await has("InteriorPalette_deco_dining_bar");i++)await click("InteriorPaletteNext");
 await click("InteriorPalette_deco_dining_bar");await click("InteriorRotate");
 await page.mouse.click(...await point(700,392));await page.waitForTimeout(350);d=await snap();check("actual rotated dining bar placed in valid coarse cells",d.mods.some(m=>m.catalogId==="deco_dining_bar"&&m.gx===40&&m.gy===17&&m.rect.width===80&&m.rect.height===240)&&!d.editor.previewActive,d);await shot("dining-table-draft");

 await click("InteriorConfirm");d=await snap();check("actual committed food station geometry",d.stations?.length===1,d.stations);await shot("food-counter-committed");
 await click("Status");await click("员工管理");await click("招聘候选");await click("确认招聘");await click("制作");await shot("cook-assigned");
 const work=()=>game(b=>{const r=b.runtime,w=r.employeeRoster?.getAutomation("employee_market_helper"),station=r.foodBridge?.cookPort?.getStations?.()[0];return {state:w?.getPresentationState(),offers:r.employeeRoster?.getFoodWorkerOffers?.(),station,seats:r.foodBridge?.spatial?.getSeats?.()??r.foodBridge?.getSeats?.(),visits:r.preparedFood?.getVisits(),shop:r.shopOperation.getState(),warehouse:r.economy.getWarehouseTotalQuantity(),ingredients:r.config.getItems().filter(i=>i.categoryId==="category_food_ingredients").map(i=>({id:i.id,quantity:r.economy.getInventoryRecord(r.config.getPrimaryShop().warehouseContainerId,i.id)?.quantity??0})),menu:r.preparedFood?.getMenuOptions().map(m=>({recipe:m.recipe.id,available:m.available,price:m.priceCents})),stats:r.customerSimulation.getOperatingStatistics(),sales:r.economy.getLedgerEntries().filter(x=>x.type==="sale").length,mealSales:r.economy.getFoodPreparations?.().filter(x=>x.status==="sold")?.length,minute:r.employeeAutomation.getLastProcessedMinute()}});
 const assigned=await work();check("actual recruited cook not remotely at workpoint",assigned.state?.task==="cook"&&assigned.offers?.length===0,assigned);
 await click("关闭");let ready=await waitFor(async()=>{let w=await work();return w.offers?.length?w:null},20000);check("actual cook walks to exact station before offer",ready.state.work.phase==="cook_ready"&&ready.state.work.position.x===ready.station.workerPoint.x&&ready.state.work.position.y===ready.station.workerPoint.y&&ready.offers[0].id==="employee_market_helper",ready);await shot("cook-ready");
 await click("Status");await click("热食经营");await shot("food-actual-staff");await click("关闭");
 await click("Status");await click("开门营业");await page.waitForTimeout(300);
 await go(480,120);await enter('scene_old_street');await shot('play-street');
 check('shop door routes to existing street scene',(await state()).region==='scene_old_street');
 await go(704,690);await go(1080,690);await go(1080,355);await go(1344,373,28);await enter('scene_market');await shot('play-market');
 check('street entrance routes to existing wholesale market',(await state()).region==='scene_market');
 await go(530,416);await go(540,331);await go(650,340);await story();await page.keyboard.press('e');await waitFor(async()=> (await labels()).some(l=>l.includes('批发采购')));await shot('play-purchase');
 await click('PurchaseBatchFive');await click('PurchaseConfirm');
 let stock=await game(b=>({wallet:b.runtime.economy.getWalletBalanceCents(),warehouse:b.runtime.economy.getWarehouseTotalQuantity(),shelves:b.runtime.economy.getTotalShelfQuantity(),ledger:b.runtime.economy.getLedgerEntries().filter(e=>e.type==='purchase').length}));
 check('actual purchase UI bought all eligible goods x5',stock.warehouse>=50&&stock.wallet<100000,stock);await shot('play-purchase-result');
 await click('关闭');await go(530,331);await go(530,416);await go(125,416);await enter('scene_old_street');
 await go(1080,360);await go(1080,690);await go(704,690);await go(704,855,28);await enter('scene_shop');await story();await shot('play-returned');
 check('market/street/shop full round trip',(await state()).region==='scene_shop');

 let stocked=await work();check("actual market bought all recipe ingredients",stocked.ingredients?.length===8&&stocked.ingredients.every(i=>i.quantity===5)&&stocked.menu?.every(m=>m.available),stocked);await shot("food-ingredients-stock");
 await go(360,232,25);await story();await page.keyboard.press("e");await waitFor(async()=> (await labels()).some(l=>l.includes("货架管理")));await click("ShelfAutoRestock");await shot("ordinary-restocked");await click("关闭");
 await click("Status");await click("热食经营");await click("菜单与食材");await shot("food-menu-stocked");await click("关闭");

 let last=null,phases=new Set(),trace=[],visShots=new Set();
 // Controlled clock acceleration in disposable browser only; real unified runtime,
 // no direct state/order/customer/stock mutations. Actual UI is still inspected after each chunk.
 let start=(await work()).minute;
 for(let i=0;i<160;i++){
   await story();
   let advanced=await game(b=>{const r=b.runtime;if(r.session.isPaused())return false;
     r.session.advanceRealTime(r.config.getBalance().realMillisecondsPerGameMinute*4);
     const t=r.session.getTime();r.advanceOperatingTo(t.dayIndex*1440+t.minuteOfDay);return true;});
   await page.waitForTimeout(100);await story();
   last=await work();trace.push(last);
   for(const v of last.visits??[])phases.add(v.status);
   for(const v of last.visits??[])if(!visShots.has(v.status)){visShots.add(v.status);await shot("food-visit-"+v.status);}
   if(trace.some(q=>q.visits?.some(v=>v.reason==="dined"&&v.paidAt!=null&&v.collectedAt!=null&&v.seatedAt!=null)))break;
   if(!advanced)await page.waitForTimeout(150);
 }
 fs.writeFileSync(path.join(OUT,"food-clock-accelerated-trace.json"),JSON.stringify({start,final:last?.minute,perChunk:4,trace},null,2));
 check("real prepared-food sale after controlled clock acceleration",last.mealSales>0,{phases:[...phases],last});
 check("actual paid meal collected and physical seat dining completed",trace.some(q=>q.visits?.some(v=>v.reason==="dined"&&v.paidAt!=null&&v.collectedAt!=null&&v.seatedAt!=null)),{phases:[...phases],dined:trace.flatMap(q=>q.visits??[]).find(v=>v.reason==="dined")});await shot("food-customer-result");
 await click("存档");await waitFor(async()=> (await labels()).includes("立即保存"));await click("立即保存");if((await labels()).includes("确认覆盖旧存档（保留备份）"))await click("确认覆盖旧存档（保留备份）");let saved=await work();await page.reload({waitUntil:"load"});await waitFor(async()=> (await labels()).includes("继续游戏"),60000);await click("继续游戏");let restored=await work();check("actual cook and station persist save/reload",restored.station?.id===saved.station?.id&&restored.state?.task==="cook", {saved,restored});await shot("cook-reload");
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
