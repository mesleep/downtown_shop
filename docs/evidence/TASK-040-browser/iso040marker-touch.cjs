/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso036env',URL=process.env.ISO_URL||'http://127.0.0.1:18040/web-mobile/';
(async()=>{let browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1}),checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});const check=(label,pass,detail)=>{checks.push({label,pass:!!pass,detail});console.log(pass?'PASS':'FAIL',label,JSON.stringify(detail??'').slice(0,500))};
const game=(f)=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
const labels=()=>page.evaluate(()=>cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string));
const shot=n=>page.screenshot({path:path.join(OUT,n+'.png')});
const waitFor=async(f,timeout=20000)=>{let t=Date.now();while(Date.now()-t<timeout){try{let v=await f();if(v)return v}catch{}await page.waitForTimeout(150)}throw Error('waitFor timeout '+(await labels()).slice(-12).join('|'))};
const click=async(name)=>{let p=await page.evaluate(name=>{let t=cc.director.getScene().getComponentsInChildren('cc.UITransform').find(t=>t.node.activeInHierarchy&&(t.node.name===name||t.node.getComponent('cc.Label')?.string===name));if(!t)return null;let r=t.getBoundingBoxToWorld(),c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+r.center.x*c.width/v.width,c.bottom-r.center.y*c.height/v.height]},name);if(!p)throw Error('no UI '+name);await page.touchscreen.tap(...p);await page.waitForTimeout(350)};
const story=async()=>{const ls=await labels();if(ls.includes('今天得留你值班'))await click('今天得留你值班');else if(ls.includes('下次提前商量'))await click('下次提前商量')};
const state=()=>game(b=>{let m=b.getPlayerMotionDebugState();return {p:m.playerPosition,region:m.regionId,blocked:m.blocked,face:m.facing,column:m.animationColumn,children:b.worldRoot?.children.map(n=>n.name)}});
const hold=async(keys,ms)=>{for(let k of keys)await page.keyboard.down(k);await page.waitForTimeout(ms);for(let k of keys)await page.keyboard.up(k);await page.waitForTimeout(150)};
const go=async(x,y,tol=23)=>{let last;for(let i=0;i<50;i++){await story();last=await state();let dx=x-last.p.x,dy=y-last.p.y,d=Math.hypot(dx,dy);if(d<tol){console.log('AT',x,y,JSON.stringify(last.p));return last;}let sx=last.region==='scene_shop'?(dx+dy)*.54:dx,sy=last.region==='scene_shop'?(dy-dx)*.27:dy;let angle=Math.round(Math.atan2(sy,sx)*4/Math.PI);let keys=[['d'],['w','d'],['w'],['w','a'],['a'],['s','a'],['s'],['s','d']][(angle+8)%8];await hold(keys,Math.max(100,Math.min(900,d/160*720)));}throw Error('cannot reach '+x+','+y+' at '+JSON.stringify(last))};
const enter=async(region)=>{await story();await page.keyboard.press('e');await waitFor(async()=>{try{return (await state()).region===region}catch{return false}},25000);await page.waitForTimeout(400);console.log('REGION',region)};
try{
 await page.goto(URL,{waitUntil:'load'});await waitFor(async()=>windowExists(),60000);
 function windowExists(){return page.evaluate(()=>window.cc&&cc.director&&cc.director.getScene()&&cc.director.getScene().getComponentsInChildren('cc.Label').some(l=>l.string==='开始新游戏'))}
 await click('开始新游戏');await waitFor(async()=> (await labels()).some(l=>l.includes('营业中')));await shot('play-new');const profile=await game(b=>({grid:b.runtime.storeLayout.getInteriorDraftView().placementGrid,layout:b.runtime.storeLayout.getSnapshot().schemaVersion,roomProfile:b.runtime.storeLayout.getSnapshot().roomProfile}));check('new game actual coarse profile 8 by 7',profile.grid?.cols===8&&profile.grid?.rows===7&&profile.grid?.cellSize===80&&profile.layout===4,profile);
 const get=()=>game(b=>({minute:b.runtime.customerSimulation.getCurrentMinute(),bubbles:b.getWorldSpeechDebugState(),pending:b.runtime.consultationService.getPending(),customers:b.runtime.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,wait:c.crowdWaitMinutes,deadline:c.patienceDeadlineMinute,location:b.runtime.customerSimulation.getCustomerLocation(c.id),leave:c.leaveReason,order:c.orderId?b.runtime.economy.getOrder(c.orderId)?.status:null})),markers:b.customerWorldView.getIntentMarkerDebugState(),paused:b.runtime.session.isPaused()}));
 const setup=await game(b=>{let e=b.runtime.economy,config=b.runtime.config,shopId=e.shopId,t=b.runtime.session.getTime(),items=config.getItems().filter(x=>x.shelfType!=="prepared_food"&&x.shelfType!=="food_ingredient"&&x.supplierIds.includes("supplier_market")).slice(0,10),lines=items.map(i=>({itemId:i.id,quantity:5}));e.purchaseStock({purchaseId:"intent-test-stock",shopId,supplierId:"supplier_market",lines},t);for(const i of items){for(const id of config.getShop(shopId).shelfContainerIds){try {e.transferStock({transferId:"intent-test-"+i.id,shopId,itemId:i.id,fromContainerId:"warehouse_main",toContainerId:id,quantity:5});break}catch{}}}return {wallet:e.getWalletBalanceCents(),stock:e.getTotalShelfQuantity(),items:items.length}});
 console.log("SETUP",setup);
 let obs=[],q=null,blocked=null,queued=null,serving=null,expired=null,walk=null,pausedTest=null,deadline=Date.now()+115000,monotonic=true;
 while(Date.now()<deadline&&(!q||!blocked||!queued||!serving||!expired||!walk)){
   await story();let s=await get();
   for(let marker of s.markers){let c=s.customers.find(c=>c.id===marker.id),model=marker.model,req=s.pending.find(p=>p.customerId===marker.id);
     if(!walk&&c?.status==="walking_to_browse"&&model.glyph==="browse"&&!model.timer){walk={c,model,m:s.minute};await shot("normal-walk-no-timer");}
     if(!q&&req&&model.glyph==="consult"&&model.question&&model.itemId===req.itemId&&model.timer?.kind==="consultation"){q={req,c,model,m:s.minute};await shot("actual-look-question");console.log("QUESTION",JSON.stringify(q));await page.keyboard.press("Space");await page.waitForTimeout(100);let p1=await get();await page.waitForTimeout(1000);let p2=await get();pausedTest={p1:p1.paused,p2:p2.paused,m1:p1.minute,m2:p2.minute,t1:p1.markers.find(x=>x.id===marker.id)?.model.timer,t2:p2.markers.find(x=>x.id===marker.id)?.model.timer};await shot("actual-paused-meter");await page.keyboard.press("Space");await page.waitForTimeout(200);}
     if(!blocked&&model.glyph==="blocked"&&c?.wait>=2){blocked={c,model,m:s.minute};await shot("actual-blocked-marker");console.log("BLOCKED",JSON.stringify(blocked));}
     if(!queued&&c?.status==="queued"&&model.timer?.kind==="patience"&&c.order!=="serving"){queued={c,model,m:s.minute};await shot("actual-queue-meter");console.log("QUEUE",JSON.stringify(queued));}
     if(!serving&&c?.status==="queued"&&c.order==="serving"&&model.glyph==="checkout"&&!model.timer){serving={c,model,m:s.minute};await shot("actual-serving-no-meter");console.log("SERVING",JSON.stringify(serving));}
     if(!expired&&c?.status==="leaving"&&c.leave&&model.glyph==="exit"&&!model.timer){expired={c,model,m:s.minute};await shot("actual-exit-no-meter");console.log("EXIT",JSON.stringify(expired));}
     if(model.timer&&Math.abs(model.timer.remaining-Math.max(0,model.timer.deadline-s.minute))>1e-6)monotonic=false;
   }
   if(!obs.length||obs.at(-1).minute!==s.minute)obs.push(s);
   await page.waitForTimeout(100);
 }
 check("actual normal walking no fabricated timer",!!walk,walk);
 check("actual product/question consult expiry, exact item",!!q&&q.model.timer.deadline===q.req.expiresAtMinute,q);
 check("actual pause freezes same authoritative timer",pausedTest?.p1&&pausedTest?.p2&&pausedTest.m1===pausedTest.m2&&JSON.stringify(pausedTest.t1)===JSON.stringify(pausedTest.t2),pausedTest);
 check("actual persistent blockage uses obstruction geometry",!!blocked,blocked);
 check("actual unserved queue has real patience",!!queued&&queued.model.timer.deadline===queued.c.deadline,queued);
 check("serving real order removes patience",!!serving,serving);
 check("actual exit removes timer",!!expired,expired);
 check("all sampled timer remaining agrees with authoritative minute",monotonic,{observations:obs.length});
 fs.writeFileSync(path.join(OUT,"observations.json"),JSON.stringify(obs,null,2));
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
