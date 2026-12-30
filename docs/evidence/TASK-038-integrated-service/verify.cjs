/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso038-root',URL=process.env.ISO_URL||'http://127.0.0.1:18037/town-shop-038/';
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
 const get=()=>game(b=>({minute:b.runtime.customerSimulation.getCurrentMinute(),bubbles:b.getWorldSpeechDebugState(),pending:b.runtime.consultationService.getPending(),customers:b.runtime.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,wait:c.crowdWaitMinutes,location:b.runtime.customerSimulation.getCustomerLocation(c.id),leave:c.leaveReason})),viewNodes:b.worldRoot?.children.find(n=>n.name==="WorldSpeechBubbleLayer")?.children.map(n=>({name:n.name,text:n.getComponentsInChildren("cc.Label")[0]?.string})),paused:b.runtime.session.isPaused()}));
 // Actual economic seed via public commands only: simulate inventory acquired before the playtest,
 // never create/inject a customer, consultation, speech, or customer wait.
 const setup=await game(b=>{let e=b.runtime.economy,config=b.runtime.config,shopId=e.shopId,t=b.runtime.session.getTime(),items=config.getItems().filter(x=>x.shelfType!=="prepared_food"&&x.shelfType!=="food_ingredient"&&x.supplierIds.includes("supplier_market")).slice(0,10),lines=items.map(i=>({itemId:i.id,quantity:5}));e.purchaseStock({purchaseId:"speech-test-stock",shopId,supplierId:"supplier_market",lines},t);for(const i of items){for(const id of config.getShop(shopId).shelfContainerIds){try {e.transferStock({transferId:"speech-test-"+i.id,shopId,itemId:i.id,fromContainerId:"warehouse_main",toContainerId:id,quantity:5});break}catch{}}}return {wallet:e.getWalletBalanceCents(),stock:e.getTotalShelfQuantity(),items:items.length}});
 console.log("SETUP",setup);
 await click("Status");await click("员工管理");await click("招聘候选");await click("确认招聘");await click("咨询");await shot("consult-worker-assigned");await click("关闭");
 const work=()=>game(b=>{const r=b.runtime,w=r.employeeRoster?.getAutomation("employee_market_helper");return {minute:r.customerSimulation.getCurrentMinute(),employee:w?.getPresentationState(),requests:r.consultationService.getRequests(),pending:r.consultationService.getPending().map(q=>({...q,location:r.customerSimulation.getCustomerLocation(q.customerId)})),bubbles:b.getWorldSpeechDebugState(),legacy:!!b.node.getChildByName("ConsultationControl")||!!b.node.getChildByName("ConsultationPanel")}});
 let trace=[],before=null,answer=null;
 for(let i=0;i<140;i++){
  await story();let x=await work();trace.push(x);if(x.legacy)throw Error("legacy consultation HUD present");
  if(x.employee?.work?.phase==="to_consultation"&&!before){before=x;await shot("consult-worker-walking");}
  const answered=x.requests.find(q=>q.status==="answered"&&q.answeredBy==="employee_market_helper");
  if(answered){answer={answered,current:x,prior:trace.at(-2)};await shot("consult-worker-answered");break;}
  await game(b=>{const r=b.runtime;if(r.session.isPaused())return;r.session.advanceRealTime(r.config.getBalance().realMillisecondsPerGameMinute);const t=r.session.getTime();r.advanceOperatingTo(t.dayIndex*1440+t.minuteOfDay);});
  await page.waitForTimeout(100);
 }
 check("actual old HUD removed",trace.every(x=>!x.legacy),null);
 check("real consultation employee walks before answering",!!before&&!!answer,{before,answer});
 check("specific actual consultation answered by hired employee",!!answer&&answer.answered.answerText?.length>0,answer?.answered);
 fs.writeFileSync(path.join(OUT,"trace.json"),JSON.stringify(trace,null,2));
 await click("存档");await waitFor(async()=> (await labels()).includes("立即保存"));await click("立即保存");if((await labels()).includes("确认覆盖旧存档（保留备份）"))await click("确认覆盖旧存档（保留备份）");
 await page.reload({waitUntil:"load"});await waitFor(async()=> (await labels()).includes("继续游戏"),60000);await click("继续游戏");await waitFor(async()=> (await labels()).some(l=>l.includes("营业中")));let restored=await work();check("employee role and actual answered request retained",restored.employee?.task==="consultation"&&!!restored.requests.find(q=>q.requestId===answer?.answered.requestId&&q.status==="answered"),restored);
 check("no page/network errors",errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
