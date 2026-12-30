/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso036accept',URL=process.env.ISO_URL||'http://127.0.0.1:18037/town-shop-039a1/';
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
const enter=async(region)=>{await story();await page.keyboard.press('e');await waitFor(async()=>{try{return await game(b=>b.runtime.navigation.getCurrentRegion().id===region&&!!b.worldView&&(region!=="scene_shop"||!!b.manualWorld)&&!b.sceneTransitionPending)}catch{return false}},25000);await page.waitForTimeout(400);console.log('REGION',region)};
try{
 await page.goto(URL,{waitUntil:'load'});await waitFor(async()=>windowExists(),60000);
 function windowExists(){return page.evaluate(()=>window.cc&&cc.director&&cc.director.getScene()&&cc.director.getScene().getComponentsInChildren('cc.Label').some(l=>l.string==='开始新游戏'))}
 await click('开始新游戏');await waitFor(async()=> (await labels()).some(l=>l.includes('营业中')));await shot('play-new');const profile=await game(b=>({grid:b.runtime.storeLayout.getInteriorDraftView().placementGrid,layout:b.runtime.storeLayout.getSnapshot().schemaVersion,roomProfile:b.runtime.storeLayout.getSnapshot().roomProfile}));check('new game actual coarse profile 8 by 7',profile.grid?.cols===8&&profile.grid?.rows===7&&profile.grid?.cellSize===80&&profile.layout===4,profile);
 const soloState=()=>game(b=>({d:b.getManagementDebugState(),legacyView:b.employeeWorldView!==null,actors:b.runtime.manualWork.claims.getActorIds(),bills:b.runtime.employment.getBills(),finance:b.runtime.operatingFinance.getTotals(),employeeStory:!!b.shopOperationModal,labels:b.worldRoot.children.map(n=>n.name)}));
 let empty=await soloState();check("fresh solo no contracts, no employees, no hypothetical actors or wages",empty.d.soloStart&&empty.d.legacyActor===null&&!empty.legacyView&&empty.d.workers.length===0&&empty.d.employeeContracts.length===0&&empty.d.actorViewIds.length===0&&empty.actors.join(",")==="player"&&empty.bills.length===0&&empty.finance.wagesPaidCents===0,empty);check("empty staff HUD is truthful and actionable",(await labels()).includes("当前0员工 · 招聘"),await labels());await shot("solo-empty");
 // Natural customer consultation from real shared game clock; no customer/order creation.
 let physical=null;
 for(let i=0;i<150;i++){let v=await game(b=>{b.update(.625);return {time:b.runtime.session.getTime(),targets:b.runtime.consultationService.getPhysicalTargets(),requests:b.runtime.consultationService.getPending(),p:b.runtime.navigation.getLocationSnapshot().position,bubbles:b.getWorldSpeechDebugState()}});if(v.targets.length){physical=v;break;}}
 console.log("CONSULTATION_TARGET",JSON.stringify(physical));
 if(physical){
   const target=physical.targets[0],request=physical.requests.find(r=>r.requestId===target.requestId);
   await shot("solo-consultation-natural");
   const can=()=>game(b=>b.runtime.consultationService.canAnswerAt(b.runtime.consultationService.getPhysicalTargets()[0]?.requestId,b.runtime.navigation.getLocationSnapshot().position,b.runtime.storeLayout));
   if(!(await can())){
    let candidate=await page.evaluate(({id,target})=>{let b=cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"),r=b.runtime,s=r.navigation.getLocationSnapshot().position,pts=[];for(let a=0;a<8;a++)for(const d of [20,32,40]){let x=target.x+Math.cos(a*Math.PI/4)*d,y=target.y+Math.sin(a*Math.PI/4)*d;if(r.consultationService.canAnswerAt(id,{x,y},r.storeLayout))pts.push({x,y});}return pts.sort((a,b)=>Math.hypot(a.x-s.x,a.y-s.y)-Math.hypot(b.x-s.x,b.y-s.y))[0]}, {id:target.requestId,target:target.position});
    console.log("SAFE_NEAR",candidate);
    if(candidate)await go(candidate.x,candidate.y,17);
   }
   const before=await game(b=>({near:b.runtime.consultationService.canAnswerAt(b.runtime.consultationService.getPhysicalTargets()[0]?.requestId,b.runtime.navigation.getLocationSnapshot().position,b.runtime.storeLayout),pending:b.runtime.consultationService.getPending()}));
   console.log("NEAR_QUERY",JSON.stringify(before));await shot("solo-consultation-near");
   let clicked=false;try{await click("WorldSpeech_"+target.customerId);clicked=true;}catch(e){console.log("Bubble target not available:",e.message);}
   if(!clicked)await page.keyboard.press("e");
   let answered=await game(b=>b.runtime.consultationService.getRequests().find(r=>r.requestId===b.runtime.consultationService.getRequests().find(r=>r.answeredBy==="player")?.requestId));
   check("natural solo question answered via actual world interaction",answered?.requestId===target.requestId&&answered.answeredBy==="player",answered);await shot("solo-consultation-answered");
 }else check("natural solo question available",false,await game(b=>b.runtime.consultationService.getRequests()));
 // Actual shortcut and independently select desired first hire.
 await click("当前0员工 · 招聘");await waitFor(async()=> (await labels()).includes("确认招聘"));await shot("solo-candidates");
 const wanted=process.env.CANDIDATE||"employee_young_clerk";const candidateInfo=await game(b=>b.runtime.employment.getCandidates().map(c=>({id:c.definition.id,name:c.definition.displayName,wage:c.expectedWageCents,allowed:b.runtime.employeeRoster.canRecruit(c)})));check("both first-hire candidates truthful and available",candidateInfo.length===2&&candidateInfo.every(c=>c.allowed),candidateInfo);
 const wantedCandidate=candidateInfo.find(c=>c.id===wanted);if(!(await labels()).some(t=>t.startsWith(wantedCandidate.name+"  (")))await click("›");
 check("chosen actual candidate listed",(await labels()).some(t=>t.startsWith(wantedCandidate.name+"  (")),await labels());await shot("solo-chosen-candidate");
 await click("确认招聘");await waitFor(async()=> (await soloState()).d.employeeContracts.length===1);let hired=await soloState();check("first hire actual contract, actor, no legacy primary",hired.d.employeeContracts[0].employeeId===wanted&&hired.d.employeeContracts[0].wageCents===wantedCandidate.wage&&hired.d.actorViewIds.join(",")===wanted&&hired.d.workers[0].id===wanted&&hired.actors.includes(wanted)&&hired.d.legacyActor===null&&!hired.legacyView,hired);await shot("solo-hired-contract");await click("关闭");await page.waitForTimeout(250);await shot("solo-real-worker");
 await story();await click("存档");await click("立即保存");if((await labels()).includes("确认覆盖旧存档（保留备份）"))await click("确认覆盖旧存档（保留备份）");
 let saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("town_shop.save.solo-start.main.v1")));check("v13 saved only hired worker, no phantom legacy",saved.schemaVersion===13&&saved.employee===undefined&&saved.employeeRoster.workers.length===1,saved.employeeRoster);
 await page.reload({waitUntil:"load"});await waitFor(async()=> (await labels()).includes("继续游戏"),60000);await click("继续游戏");await waitFor(async()=> (await soloState()).d.actorViewIds.length===1);let restoredHired=await soloState();check("actual hired actor and contract restored without extras",restoredHired.d.actorViewIds.join(",")===wanted&&restoredHired.d.employeeContracts.length===1&&restoredHired.d.employeeContracts[0].employeeId===wanted&&restoredHired.d.legacyActor===null&&!restoredHired.legacyView,restoredHired);await shot("solo-hired-restored");
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
