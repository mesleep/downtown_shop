/* Actual Cocos H5 v20. Separate ephemeral context; initial shelf fixture uses actual existing transaction API, not direct state mutation. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const TOUCH=!!process.env.TOUCH,OUT=process.env.TEST_OUT||'/tmp/iso047-accept',URL=process.env.ISO_URL||'http://127.0.0.1:18037/town-shop-047/';fs.mkdirSync(OUT,{recursive:true});
(async()=>{const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:TOUCH?{width:844,height:390}:{width:1280,height:720},hasTouch:TOUCH,isMobile:TOUCH});const checks=[],errors=[],trace=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});const check=(label,pass,detail)=>{checks.push({label,pass:!!pass,detail});console.log(pass?'PASS':'FAIL',label,JSON.stringify(detail??'').slice(0,500));};
const game=(f)=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');const labels=()=>page.evaluate(()=>cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string));const shot=n=>page.screenshot({path:path.join(OUT,n+'.png')});const wait=async(f,timeout=20000)=>{let t=Date.now();while(Date.now()-t<timeout){try{if(await f())return}catch{}await page.waitForTimeout(120)}throw Error('wait timeout '+(await labels()).slice(-24).join('|'));};
const pos=async(name)=>page.evaluate(name=>{let t=cc.director.getScene().getComponentsInChildren('cc.UITransform').find(t=>t.node.activeInHierarchy&&(t.node.name===name||t.node.getComponent('cc.Label')?.string===name));if(!t)return null;let r=t.getBoundingBoxToWorld(),c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+r.center.x*c.width/v.width,c.bottom-r.center.y*c.height/v.height]},name);
const tap=async(p)=>{if(!p)throw Error('no coordinate');if(TOUCH)await page.touchscreen.tap(...p);else await page.mouse.click(...p,{delay:40});await page.waitForTimeout(110)};
const click=async(name)=>{let p=await pos(name);if(!p)throw Error('no UI '+name+' : '+(await labels()).slice(-35).join('|'));await tap(p)};
const read=()=>game(b=>{let r=b.runtime;return {plan:r.storeLayout.getFlexibleBackroomPlan(),shop:r.shopOperation.getState(),capacity:r.economy.getContainerCapacity('warehouse_main'),quantity:r.economy.getWarehouseTotalQuantity(),wallet:r.economy.getWalletBalanceCents(),route:r.customerSimulation.getRoute().points.map(p=>p.position),feet:r.navigation.getLocationSnapshot().position,rest:r.storeLayout.getBackroomRestSpace().restSlots,ledger:r.economy.getLedgerEntries(),walls:r.storeLayout.getDefinition().fixedRegions.filter(f=>f.id.startsWith('prototype_partition_')),region:r.navigation.getCurrentRegion().id}});
try {
 await page.goto(URL,{waitUntil:'load'});await wait(async()=>page.evaluate(()=>window.cc&&cc.director?.getScene()?.getComponentsInChildren('cc.Label')?.some(l=>l.string==='开始新游戏')),60000);
 await click('开始新游戏');await wait(async()=> (await labels()).includes('开门营业'));
 let initial=await read();check('real v21 closed initial layout 4/3 and 160',initial.plan.zoning.boundaryRow===4&&initial.shop==='closed'&&initial.capacity===160&&initial.route.every(p=>p.y<352),initial.plan);await shot('01-actual-initial');
 await click('DailyManagement');await click('后仓布局');await wait(async()=> (await labels()).includes('仓库库存 0 / 160 件'));await shot('02-zoning-grid');
 await click('RearLess');await wait(async()=> (await labels()).includes('5 行营业区 / 2 行后仓'));await shot('03-candidate-5-2');
 await click('ConfirmFlexibleBackroom');await wait(async()=> (await read()).plan.zoning.boundaryRow===5);
 let after=await read();check('actual UI confirms expanded front, live customer route and no player relocation',after.route.every(p=>p.y<432)&&after.capacity===160&&after.walls.every(f=>f.rect.y===424)&&Math.hypot(initial.feet.x-after.feet.x,initial.feet.y-after.feet.y)<1,after.walls);
 await click('RearAction_移动仓门');await click('RearCell_0_5');let invalid=await labels();check('wall invalid candidate visible, not committed',invalid.some(s=>/门|通道/.test(s))&&(await read()).plan.zoning.doorCol===4,invalid);await shot('04-invalid-door');
 await click('Button_重置草稿');await click('RearMore');await click('ConfirmFlexibleBackroom');await wait(async()=> (await read()).plan.zoning.boundaryRow===4);
 await click('RearAction_＋ 休息椅 · ¥15.00');await click('RearCell_3_6');await shot('05-chair-preview');const pre=await read();await click('ConfirmFlexibleBackroom');await wait(async()=> (await read()).rest.length===1);
 const withChair=await read();check('real chair installed from visible UI, paid ¥15, actual slot',withChair.wallet===pre.wallet-1500&&withChair.rest.length===1&&withChair.plan.rest.length===1,withChair.rest);
 await click('Button_关闭');await shot('06-actual-chair-scene');
 await click('存档');await click('Button_立即保存');if((await labels()).includes('确认覆盖旧存档（保留备份）'))await click('Button_确认覆盖旧存档（保留备份）');
 await wait(async()=> (await labels()).some(x=>x.includes('已保存：')));
 const raw=await page.evaluate(()=>({s:JSON.parse(localStorage.getItem('town_shop.save.flexible-backroom.main.v1')),old:localStorage.getItem('town_shop.save.employee-procurement.main.v1')}));check('actual isolated v21 save, no v20 slot touched',raw.s.schemaVersion===21&&!raw.old,raw.s.schemaVersion);
 await page.reload({waitUntil:'load'});await wait(async()=> (await labels()).includes('继续游戏'),60000);await click('继续游戏');await wait(async()=> (await read()).rest.length===1);
 const restored=await read();check('actual reload retains installed chair and wallet',restored.plan.rest[0].id===withChair.plan.rest[0].id&&restored.capacity===160&&restored.rest.length===1,restored.rest);await shot('07-restored');
 // Actual runtime movement, not debug teleport: follow real collision-checked staff-route edges and velocity input.
 const movement=await game(b=>{
  const r=b.runtime,space=r.storeLayout.getBackroomRestSpace(),route=space.staffRoute,goal=space.warehouse.loadingPoint;
  const pts=new Map(route.points.map(p=>[p.id,p.position])),loc=r.navigation.getLocationSnapshot().position;
  const start=route.points.slice().sort((a,c)=>Math.hypot(a.position.x-loc.x,a.position.y-loc.y)-Math.hypot(c.position.x-loc.x,c.position.y-loc.y))[0].id;
  const end=route.points.find(p=>p.position.x===goal.x&&p.position.y===goal.y).id;
  const queue=[start],prev=new Map([[start,null]]);
  for(let i=0;i<queue.length;i++){for(const e of route.edges){const next=e.fromId===queue[i]?e.toId:e.toId===queue[i]?e.fromId:null;if(next&&!prev.has(next)){prev.set(next,queue[i]);queue.push(next);}}}
  if(!prev.has(end))return {failed:"no route"};
  const path=[];for(let k=end;k!==null;k=prev.get(k))path.push(pts.get(k));path.reverse();
  for(const p of path){r.navigation.resetPlayerMotion();for(let i=0;i<90;i++){const c=r.navigation.getLocationSnapshot().position,dx=p.x-c.x,dy=p.y-c.y,d=Math.hypot(dx,dy);if(d<4)break;r.navigation.movePlayer({x:dx/d,y:dy/d},Math.min(.08,Math.max(.02,d/140)));if(i===89)return {failed:"motion blocked",p,c};}}
  r.navigation.resetPlayerMotion();b.playerController?.snapToCurrentLocation();return {goal,end:r.navigation.getLocationSnapshot().position};
 });
 check('actual player velocity through physical doorway to rear loading point',!movement.failed&&Math.hypot(movement.goal.x-movement.end.x,movement.goal.y-movement.end.y)<5&&movement.end.y>352,movement);await shot('08-actual-player-rear');
 const begin=await game(b=>{const r=b.runtime,e=r.economy,id=r.getEmployeeAutomations()[0].definition.id;e.purchaseStock({purchaseId:'flex-ui-stock',shopId:e.shopId,supplierId:'supplier_market',lines:[{itemId:'item_spicy_snack',quantity:6}]},r.session.getTime());return {id,result:r.employeeRoster.setPolicy(id,['restock'])};});
 let rear=false,carried=false,qty=6;
 for(let i=0;i<100&&qty;i++){const a=await game(b=>{const r=b.runtime;b.update(.625);return {work:r.getEmployeeAutomations()[0].getPresentationState().work,qty:r.economy.getWarehouseTotalQuantity()}});if(a.work?.position.y>=352&&!rear){rear=true;await shot('09-worker-rear');}if(a.work?.phase==='to_shelf'&&!carried){carried=true;await shot('10-worker-carry');}qty=a.qty;}
 check('actual employee traversed rear and carried six items to front',begin.result&&rear&&carried&&qty===0,{begin,rear,carried,qty});await shot('11-stocked');
 const assigned=await game(b=>b.runtime.employeeRoster.setResting(b.runtime.getEmployeeAutomations()[0].definition.id,true));
 let seated=false;
 for(let i=0;i<100;i++){const a=await game(b=>{const r=b.runtime;b.update(.625);const id=r.getEmployeeAutomations()[0].definition.id;return {state:r.employment.getEndurance(id),work:r.getEmployeeAutomations()[0].getPresentationState().work,slot:r.storeLayout.getBackroomRestSpace().restSlots[0].position};});if(a.state.phase==='resting_facility'){seated=a.work.position.x===a.slot.x&&a.work.position.y===a.slot.y;break;}}
 check('real employee reaches paid chair, not a decorative buff',assigned&&seated,{assigned,seated});await shot('12-employee-rest');
 check('no network/page errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e);try{await shot('failure')}catch{}}finally{fs.writeFileSync(path.join(OUT,'result.json'),JSON.stringify({checks,errors,trace,url:URL,touch:TOUCH},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1;}})();
