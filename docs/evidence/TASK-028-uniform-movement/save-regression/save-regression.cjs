/* 027b -> 028 same-origin save continuation in a fresh isolated Chrome context.
 * Save fixture acquires stock through the existing economy transaction API, not through a hidden backend;
 * actual new version warehouse transfer, checkout, input/door are exercised by the real user UI.
 */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT='/tmp/iso028-save',OLD='http://127.0.0.1:18029/town-shop-027b/',URL='http://127.0.0.1:18029/town-shop-028/';
(async()=>{let browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});const check=(label,pass,detail)=>{checks.push({label,pass:!!pass,detail});console.log(pass?'PASS':'FAIL',label,JSON.stringify(detail??'').slice(0,700))};
const game=f=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
const labels=()=>page.evaluate(()=>cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string));
const shot=n=>page.screenshot({path:path.join(OUT,n+'.png')});
const wait=async(s,timeout=30000)=>{let t=Date.now();while(Date.now()-t<timeout){try{if((await labels()).some(l=>l.includes(s)))return}catch{}await page.waitForTimeout(130)}throw Error('missing '+s)};
const click=async(name)=>{let p=await page.evaluate(name=>{let t=cc.director.getScene().getComponentsInChildren('cc.UITransform').find(t=>t.node.activeInHierarchy&&(t.node.name===name||t.node.getComponent('cc.Label')?.string===name));if(!t)return null;let r=t.getBoundingBoxToWorld(),c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+r.center.x*c.width/v.width,c.bottom-r.center.y*c.height/v.height]},name);if(!p)throw Error('no UI '+name);await page.mouse.click(...p,{delay:45});await page.waitForTimeout(280)};
const cursor=async(wx,wy)=>{const p=await page.evaluate(([wx,wy])=>{let b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'),root=b.worldRoot.position,c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+(v.width/2+root.x+(wx+wy)*.54)*c.width/v.width,c.bottom-(v.height/2+root.y+(wy-wx)*.27)*c.height/v.height]},[wx,wy]);await page.mouse.click(...p,{delay:45});await page.waitForTimeout(350)};
const story=async()=>{let s=await labels();if(s.includes('今天得留你值班'))await click('今天得留你值班');else if(s.includes('下次提前商量'))await click('下次提前商量')};
const motion=()=>game(b=>b.getPlayerMotionDebugState());
const getState=()=>game(b=>{const r=b.runtime,e=r.economy;return {layout:r.storeLayout.getSnapshot(),wallet:e.getWalletBalanceCents(),warehouse:e.getWarehouseTotalQuantity(),shelves:e.getTotalShelfQuantity(),ledger:e.getLedgerEntries().map(x=>({type:x.type,amountCents:x.amountCents})),region:r.navigation.getCurrentRegion().id,op:r.shopOperation.getState(),position:r.navigation.getLocationSnapshot().position}});
const hold=async(keys,ms)=>{for(let k of keys)await page.keyboard.down(k);await page.waitForTimeout(ms);let mid=await motion();for(let k of keys)await page.keyboard.up(k);await page.waitForTimeout(160);return{mid,after:await motion()}};
const go=async(x,y,tol=18)=>{for(let i=0;i<35;i++){await story();const m=await motion(),dx=x-m.playerPosition.x,dy=y-m.playerPosition.y,d=Math.hypot(dx,dy);if(d<tol)return m;let sx=m.regionId==='scene_shop'?(dx+dy)*.54:dx,sy=m.regionId==='scene_shop'?(dy-dx)*.27:dy;let angle=Math.round(Math.atan2(sy,sx)*4/Math.PI),keys=[['d'],['w','d'],['w'],['w','a'],['a'],['s','a'],['s'],['s','d']][(angle+8)%8];await hold(keys,Math.max(100,Math.min(650,Math.hypot(sx,sy)/(m.regionId==='scene_shop'?86.4:160)*700)))}throw Error('could not reach '+x+','+y+' '+JSON.stringify((await motion()).playerPosition))};
try{
 await page.goto(OLD,{waitUntil:'load'});await wait('开始新游戏',60000);await click('开始新游戏');await wait('营业中');await story();
 // Actual 027b editor creates an existing decoration that must be preserved.
 await click('店面');await click('打烊后装修');await wait('主格');await click('EditorTabInterior');await click('InteriorPalette_deco_warm_lamp');await cursor(200,552);await click('InteriorConfirm');
 // Test data fixture only in this disposable browser, using actual economy API.
 const seeded=await game(b=>{let r=b.runtime,e=r.economy,t=r.session.getTime();const lines=r.config.getItems().map(i=>({itemId:i.id,quantity:5}));return e.purchaseStock({purchaseId:'fixture-028-continue',shopId:'shop_main',supplierId:'supplier_market',lines},t)});
 await click('存档');await wait('立即保存');await click('立即保存');if((await labels()).includes('确认覆盖旧存档（保留备份）'))await click('确认覆盖旧存档（保留备份）');await page.waitForTimeout(450);
 const old=await getState();check('old 027b v7 fixture has actual decoration plus stock50',old.layout.roomProfile==='coarse80-v1'&&old.layout.instances.some(m=>m.catalogId==='deco_warm_lamp')&&old.warehouse===50,{wallet:old.wallet,warehouse:old.warehouse,shelves:old.shelves,layout:old.layout.schemaVersion,profile:old.layout.roomProfile,region:old.region});await shot('old-save');
 // The path changes; exact same browser storage origin. No migration/delete.
 await page.goto(URL,{waitUntil:'load'});await wait('继续游戏',60000);await click('继续游戏');await page.waitForTimeout(400);const restored=await getState();
 check('new 028 path continues same-origin exact v7 layout/stock/wallet/ledger/position',JSON.stringify(restored.layout)===JSON.stringify(old.layout)&&restored.warehouse===old.warehouse&&restored.shelves===old.shelves&&restored.wallet===old.wallet&&JSON.stringify(restored.ledger)===JSON.stringify(old.ledger)&&JSON.stringify(restored.position)===JSON.stringify(old.position),{old:{wallet:old.wallet,warehouse:old.warehouse,position:old.position},restored:{wallet:restored.wallet,warehouse:restored.warehouse,position:restored.position,profile:restored.layout.roomProfile}});await shot('028-restored');
 // Verify new UI editor still loads, no changes / cancel.
 await click('店面');await wait('主格');await click('EditorTabInterior');const edit=await game(b=>({editor:b.getStoreEditorDebugState(),view:b.runtime.storeLayout.getInteriorDraftView().placementGrid}));check('028 actual layout editor remains reachable, coarse grid unchanged',edit.editor?.open&&edit.editor?.mode==='interior'&&edit.view.cols===8&&edit.view.rows===7,edit.view);await click('InteriorCancel');
 // Real keyboard move to actual snack shelf front, then collide while holding oblique input.
 await go(365,240);const before=await motion();
 const bump=await hold(['w','d'],640),p=bump.after.playerPosition;
 check('028 actual swept collision stops at physical rack edge, no crossing',p.y<=262.5&&p.x>=240-14&&p.x<=480+14&&bump.mid.blocked,{before:before.playerPosition,after:p,mid:bump.mid.playerPosition,blocked:bump.mid.blocked,normal:bump.mid.collisionNormal});await shot('028-collision');
 await go(365,246);await page.keyboard.press('e');await wait('货架管理');await click('ShelfAutoRestock');const full=await getState();check('028 actual one-click restock works on old 027b saved inventory',full.warehouse===0&&full.shelves===50,{warehouse:full.warehouse,shelves:full.shelves,wallet:full.wallet});await shot('028-restocked');await click('关闭');
 // Door stays functional and old street still uses identity metric.
 await go(480,120);await story();await page.keyboard.press('e');
 let t=Date.now();while(Date.now()-t<20000){try{if((await motion()).regionId==='scene_old_street')break}catch{}await page.waitForTimeout(160)}
 await page.waitForTimeout(300);let region=(await motion()).regionId;check('028 door enters old street',region==='scene_old_street',region);
 const a=await hold(['s'],260);check('outdoors original 160 px/s and ground control preserved',a.mid.controlSpace==='ground'&&Math.abs(Math.hypot(a.mid.actualVelocity.x,a.mid.actualVelocity.y)-160)<.5&&a.after.locomotion==='idle',{velocity:a.mid.actualVelocity,space:a.mid.controlSpace,release:a.after.locomotion});await shot('028-street');
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({checks,errors,old:OLD,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&!errors.length?0:1}
})()
