/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso036storylive',URL=process.env.ISO_URL||'http://127.0.0.1:18037/town-shop-037/';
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

 const emp=()=>game(b=>{let r=b.runtime,id=r.employeeAutomation.definition.id;return {contract:r.employment?.getContract(id),facts:r.employment?.getEmployeeFacts(id),history:r.employeeAutomation.getHistory(),wages:r.employment?.getBills(),wallet:r.economy.getWalletBalanceCents(),ledger:r.economy.getLedgerEntries().filter(x=>x.transactionId.startsWith("expense:wage_")),minute:r.employeeAutomation.getLastProcessedMinute(),narrativeTrust:r.employeeAutomation.getTrust(),paused:r.session.isPaused()}});
 await story();await click("Status");await click("员工管理");await click("+ ¥5");await click("+ ¥5");await click("确认次日工资");let scheduled=await emp();check("actual UI higher payroll contract scheduled",scheduled.contract.scheduledWage?.amountCents===scheduled.contract.wageCents+1000,scheduled);await shot("higher-wage");
 await click("关闭");
 // Controlled clock acceleration in guest browser, real unified production runtime.
 const trace=[];let hit=false;
 for(let i=0;i<30;i++){
  await story();if((await labels()).some(l=>l.includes("这几天工资照常发"))){hit=true;break}
  await game(b=>{const r=b.runtime;if(r.session.isPaused())return false;r.session.advanceRealTime(r.config.getBalance().realMillisecondsPerGameMinute*180);const t=r.session.getTime();r.advanceOperatingTo(t.dayIndex*1440+t.minuteOfDay);return true;});
  await page.waitForTimeout(180);trace.push(await emp());
  if((await labels()).some(l=>l.includes("这几天工资照常发"))){hit=true;break}
 }
 const before=await emp();check("real ledger wages produce positive scene from actual employment facts",hit&&before.facts.motivation>=80&&before.facts.trust>=3&&before.ledger.length>=2,before);await shot("actual-positive-story");
 if(hit){await click("咱们一起努力");const after=await emp();check("actual story answer only changes narrative trust, not payroll trust or wage ledger",after.narrativeTrust===before.narrativeTrust+2&&after.facts.trust===before.facts.trust&&after.ledger.length===before.ledger.length&&after.history.some(m=>m.scene==="wage_positive"),after);await shot("actual-story-answer");
 await click("存档");await waitFor(async()=> (await labels()).includes("立即保存"));await click("立即保存");if((await labels()).includes("确认覆盖旧存档（保留备份）"))await click("确认覆盖旧存档（保留备份）");await page.reload({waitUntil:"load"});await waitFor(async()=> (await labels()).includes("继续游戏"),60000);await click("继续游戏");let restored=await emp();check("actual wage and story history persist after save/reload",restored.history.some(m=>m.scene==="wage_positive")&&restored.facts.trust===after.facts.trust&&restored.contract.wageCents===after.contract.wageCents,restored);await shot("actual-story-reload");}
 fs.writeFileSync(path.join(OUT,"actual-clock-trace.json"),JSON.stringify(trace,null,2));
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
