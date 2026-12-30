/* Actual Cocos H5 keyboard playthrough; isolated ephemeral browser. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT=process.env.TEST_OUT||'/tmp/iso036env',URL=process.env.ISO_URL||'http://127.0.0.1:18037/town-shop-037/';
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
 const dbg=()=>game(b=>({editor:b.getStoreEditorDebugState(),management:b.getManagementDebugState(),snapshot:b.runtime.storeLayout.getSnapshot(),draft:b.runtime.storeLayout.getDraft()?.working??null,wallet:b.runtime.economy.getWalletBalanceCents(),op:b.runtime.shopOperation.getState(),root:b.worldRoot.position}));
 const clickGround=async(x,y,lift=0)=>{
   const p=await page.evaluate(([x,y,lift])=>{let b=cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"),r=b.worldRoot.position,c=document.querySelector("canvas").getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+(v.width/2+r.x+(x+y)*.54)*c.width/v.width,c.bottom-(v.height/2+r.y+(y-x)*.27+lift)*c.height/v.height]},[x,y,lift]);console.log("GROUND",x,y,p);await page.mouse.click(...p,{delay:60});await page.waitForTimeout(450);
 };
 const dragGround=async(x,y,xx,yy,lift=0)=>{
   const p=await page.evaluate(([x,y,xx,yy,lift])=>{let b=cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"),r=b.worldRoot.position,c=document.querySelector("canvas").getBoundingClientRect(),v=cc.view.getVisibleSize();return [[x,y],[xx,yy]].map(([a,d])=>[c.x+(v.width/2+r.x+(a+d)*.54)*c.width/v.width,c.bottom-(v.height/2+r.y+(d-a)*.27+lift)*c.height/v.height])},[x,y,xx,yy,lift]);console.log("DRAG",p);await page.mouse.move(...p[0]);await page.mouse.down();await page.mouse.move(...p[1],{steps:8});await page.mouse.up();await page.waitForTimeout(500)
 };
 await click("Status");await click("热食经营");await waitFor(async()=> (await labels()).includes("菜单与食材"));let d=await dbg();check("actual hot food management panel opens with zero initial stations and visits",d.management.panel==="food"&&d.management.paused&&d.management.foodSpace.stations.length===0&&d.management.preparedFood.visits.length===0,d.management.foodSpace);console.log("OVERVIEW",await labels());await shot("food-overview-empty");
 await click("菜单与食材");console.log("MENU",await labels());await shot("food-menu-empty");
 await click("服务进度");console.log("SERVICE",await labels());await shot("food-service-empty");
 await click("餐饮账目");console.log("ACCOUNTS",await labels());await shot("food-accounts-empty");
 await click("总览");await click("打开装修");console.log("DECORATION",await labels());if((await labels()).includes("打烊后装修"))await click("打烊后装修");await waitFor(async()=> (await labels()).some(l=>l==="店面改造"||l==="店内"));if((await labels()).includes("店内"))await click("EditorTabInterior");
 d=await dbg();console.log("EDITOR",JSON.stringify(d.editor));await shot("editor-open");
 let daily=d.editor.interiorModules.find(m=>m.id==="shelf_daily_main");let x=daily.rect.x+daily.rect.width/2,y=daily.rect.y+daily.rect.height/2;
 await clickGround(x,y,28);d=await dbg();console.log("SELECT",d.editor.selectedModuleId,await labels());await shot("shelf-page1");
 if(d.editor.selectedModuleId!=="shelf_daily_main"){await clickGround(x,y,0);d=await dbg();}
 if(d.editor.selectedModuleId!=="shelf_daily_main")throw Error("couldn't select daily shelf");
 let variant="InteriorShelfSpec_shelf_daily_hot_food";
 for(let i=0;i<4;i++){let exists=await page.evaluate(name=>cc.director.getScene().getComponentsInChildren("cc.UITransform").some(t=>t.node.activeInHierarchy&&t.node.name===name),variant);if(exists)break;await click("InteriorShelfSpecNext");await shot("shelf-page"+(i+2))}
 console.log("HOT_PAGE",await labels());await click(variant);d=await dbg();console.log("VARIANT",JSON.stringify(d.editor));await shot("hot-counter-selected");
 // If conversion applied, move actual shelf to known valid anchor.
 if(d.editor.interiorModules.find(m=>m.id==="shelf_daily_main").catalogId!==variant.replace("InteriorShelfSpec_","")){console.log("NEED_MOVE_FIRST");}
 daily=d.editor.interiorModules.find(m=>m.id==="shelf_daily_main");x=daily.rect.x+35;y=daily.rect.y+35;
 await dragGround(x,y,480+35,192+35,20);d=await dbg();console.log("MOVED",JSON.stringify(d.editor));await shot("hot-counter-moved");
 if(d.editor.interiorModules.find(m=>m.id==="shelf_daily_main").catalogId!==variant.replace("InteriorShelfSpec_","")){for(let i=0;i<4;i++){let exists=await page.evaluate(name=>cc.director.getScene().getComponentsInChildren("cc.UITransform").some(t=>t.node.activeInHierarchy&&t.node.name===name),variant);if(exists)break;await click("InteriorShelfSpecNext")}await click(variant);d=await dbg();console.log("VARIANT_POST_MOVE",JSON.stringify(d.editor));}
 check("real hot cabinet draft selected",d.editor.interiorModules.find(m=>m.id==="shelf_daily_main").catalogId==="shelf_daily_hot_food",d.editor.interiorModules);
 await click("Deselect");for(let i=0;i<4;i++){let exists=await page.evaluate(name=>cc.director.getScene().getComponentsInChildren("cc.UITransform").some(t=>t.node.activeInHierarchy&&t.node.name===name),"InteriorPalette_deco_dining_bar");if(exists)break;await click("InteriorPaletteNext");}
 console.log("DINING_PALETTE",await labels());await click("InteriorPalette_deco_dining_bar");await click("InteriorRotate");await clickGround(680,392);d=await dbg();console.log("TABLE",JSON.stringify(d.editor));await shot("dining-table-draft");
 check("real rotated three-seat bar draft",d.editor.interiorModules.some(m=>m.catalogId==="deco_dining_bar"),d.editor.interiorModules);
 await click("InteriorConfirm");d=await dbg();console.log("COMMIT",JSON.stringify(d));await shot("food-layout-committed");check("actual committed station and reachable bar seats, cabinet cost 8000",d.editor===null&&d.management.foodSpace.stations.length===1&&d.management.foodSpace.seats.length>=1&&d.wallet===92000,d);
 await click("Status");await click("热食经营");await shot("food-overview-fitted");console.log("FITTED",await labels());await click("关闭");
 await click("存档");await click("立即保存");if((await labels()).includes("确认覆盖旧存档（保留备份）"))await click("确认覆盖旧存档（保留备份）");await page.reload({waitUntil:"load"});await waitFor(async()=> (await labels()).includes("继续游戏"),60000);await click("继续游戏");await waitFor(async()=> (await dbg()).management.foodSpace.stations.length===1);d=await dbg();check("actual saved food layout restored",d.management.foodSpace.seats.length===2&&d.wallet===92000,d.management.foodSpace);await shot("food-layout-reload");
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'gameplay-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&errors.length===0?0:1}
})()
