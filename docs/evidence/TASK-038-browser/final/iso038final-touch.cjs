/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso036env',URL=process.env.ISO_URL||'http://127.0.0.1:18037/town-shop-038/';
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
 const get=()=>game(b=>({m:b.runtime.customerSimulation.getCurrentMinute(),p:b.runtime.navigation.getLocationSnapshot(),b:b.getWorldSpeechDebugState(),q:b.runtime.consultationService.getRequests(),targets:b.runtime.consultationService.getPhysicalTargets(),can:b.runtime.consultationService.getPending().map(q=>({id:q.requestId,ok:b.runtime.consultationService.canAnswerAt(q.requestId,b.runtime.navigation.getLocationSnapshot().position,b.runtime.storeLayout)}))}));
 let event=null;let deadline=Date.now()+90000;
 while(Date.now()<deadline){await story();let s=await get();let b=s.b.find(x=>x.key.startsWith("consult:"));if(b){event={s,b,id:b.key.slice(8)};break}await page.waitForTimeout(100)}
 if(!event)throw Error("no real consult bubble");
 const oldHud=(await labels()).some(s=>/^咨询\s*\d+$/.test(s));
 check("old consultation HUD removed",!oldHud,await labels());await shot("before-remote-tap");
 const bubbleClick=async(b)=>{let p=await page.evaluate(({x,y})=>{let c=document.querySelector("canvas").getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+x*c.width/v.width,c.bottom-y*c.height/v.height]},b);await page.touchscreen.tap(...p);};
 let r0=event.s.can.find(x=>x.id===event.id);console.log("FIRST",event);
 check("actual first request is physically too far",r0?.ok===false,r0);
 await bubbleClick(event.b);await page.waitForTimeout(180);
 let remote=await get();check("actual distant bubble tap does not remotely answer",remote.q.find(q=>q.requestId===event.id)?.status==="pending",remote.q);await shot("remote-rejected");
 let near=await get();for(let i=0;i<15&&!near.can.find(x=>x.id===event.id)?.ok;i++){
   let target=near.targets.find(q=>q.requestId===event.id)?.position;if(!target)break;
   let p=near.p.position,dx=target.x-p.x,dy=target.y-p.y,sx=(dx+dy)*.54,sy=(dy-dx)*.27,angle=Math.round(Math.atan2(sy,sx)*4/Math.PI);
   let keys=[["d"],["w","d"],["w"],["w","a"],["a"],["s","a"],["s"],["s","d"]][(angle+8)%8];await hold(keys,Math.max(100,Math.min(450,Math.hypot(dx,dy)/160*550)));near=await get();
 }
 console.log("NEAR",near);
 check("actual movement brings same request within legal distance",near.can.find(x=>x.id===event.id)?.ok===true,near);
 let targeted=near.b.find(b=>b.key==="consult:"+event.id);
 if(targeted)await bubbleClick(targeted);else await page.keyboard.press("e");
 await page.waitForTimeout(250);
 let answered=await get();let q=answered.q.find(q=>q.requestId===event.id);
 check("same actual request answered by player and specific bubble clears",q?.status==="answered"&&q.answeredBy==="player"&&!answered.b.some(x=>x.key==="consult:"+event.id),q);await shot("answered");
 check("other requests not incorrectly changed",remote.q.filter(x=>x.requestId!==event.id&&x.status==="pending").every(x=>answered.q.find(y=>y.requestId===x.requestId)?.answeredBy!=="player"),answered.q);
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
