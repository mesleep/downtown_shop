/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso036env',URL=process.env.ISO_URL||'http://127.0.0.1:18039/web-mobile/';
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
 const get=()=>game(b=>({minute:b.runtime.customerSimulation.getCurrentMinute(),bubbles:b.getWorldSpeechDebugState(),pending:b.runtime.consultationService.getPending(),customers:b.runtime.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,wait:c.crowdWaitMinutes,location:b.runtime.customerSimulation.getCustomerLocation(c.id),leave:c.leaveReason})),viewNodes:b.worldRoot?.children.find(n=>n.name==="WorldSpeechBubbleLayer")?.children.map(n=>({name:n.name,text:n.getComponentsInChildren("cc.Label")[0]?.string})),paused:b.runtime.session.isPaused()}));
 // Actual economic seed via public commands only: simulate inventory acquired before the playtest,
 // never create/inject a customer, consultation, speech, or customer wait.
 const setup=await game(b=>{let e=b.runtime.economy,config=b.runtime.config,shopId=e.shopId,t=b.runtime.session.getTime(),items=config.getItems().filter(x=>x.shelfType!=="prepared_food"&&x.shelfType!=="food_ingredient"&&x.supplierIds.includes("supplier_market")).slice(0,10),lines=items.map(i=>({itemId:i.id,quantity:5}));e.purchaseStock({purchaseId:"speech-test-stock",shopId,supplierId:"supplier_market",lines},t);for(const i of items){for(const id of config.getShop(shopId).shelfContainerIds){try {e.transferStock({transferId:"speech-test-"+i.id,shopId,itemId:i.id,fromContainerId:"warehouse_main",toContainerId:id,quantity:5});break}catch{}}}return {wallet:e.getWalletBalanceCents(),stock:e.getTotalShelfQuantity(),items:items.length}});
 console.log("SETUP",setup);
 const observations=[];let consult=null,crowd=null,leave=null,max=0,overlap=false,exact=true,deadline=Date.now()+95000;
 while(Date.now()<deadline&&(!consult||!crowd||!leave)){
   await story();
   let s=await get();max=Math.max(max,s.bubbles.length);let [a,b]=s.bubbles;
   if(a&&b&&Math.abs(a.x-b.x)<(a.width+b.width)/2&&Math.abs(a.y-b.y)<(a.height+b.height)/2)overlap=true;
   for(let bubble of s.bubbles){let person=s.customers.find(x=>x.id===bubble.actorId);if(!person)exact=false;
     if(bubble.key.startsWith("consult:")){let req=s.pending.find(q=>q.requestId===bubble.key.slice(8)&&q.customerId===bubble.actorId);if(req?.questionText!==bubble.text)exact=false;if(!consult){consult={bubble,req,person,minute:s.minute,nodes:s.viewNodes};await shot("actual-consult");console.log("CONSULT",JSON.stringify(consult));}}
     if(bubble.key.startsWith("crowd:")&&!crowd){crowd={bubble,person,minute:s.minute,nodes:s.viewNodes};await shot("actual-blocked");console.log("CROWD",JSON.stringify(crowd));}
     if(bubble.key.startsWith("leave:")&&!leave){leave={bubble,person,minute:s.minute,nodes:s.viewNodes};await shot("actual-leave");console.log("LEAVE",JSON.stringify(leave));}
   }
   if(!observations.length||observations.at(-1).minute!==s.minute)observations.push(s);
   await page.waitForTimeout(160);
 }
 check("real consultation bubble exact question and active node",!!consult&&exact&&consult.nodes.some(n=>n.text===consult.req.questionText),consult);
 check("real crowd bubble tied to active actual waiting customer",!!crowd&&crowd.person.wait>=2,crowd);
 check("real leave bubble tied to actual leave reason",!!leave&&leave.person.status==="leaving"&&!!leave.person.leave,leave);
 check("at most two visible bubbles without overlap",max<=2&&!overlap,{max,overlap});
 fs.writeFileSync(path.join(OUT,"observations.json"),JSON.stringify(observations,null,2));
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
