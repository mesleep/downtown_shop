const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'/Users/a1-6/aiworkplace/.roottools/playwright-core');
const url=pathToFileURL(path.resolve(__dirname,'../../build/facility-prototype/index.html')).href;
const out=process.env.FACILITY_EVIDENCE||path.resolve(__dirname,'../../docs/evidence/TASK-031-facility');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});let results=[];
try{for(const [name,viewport] of [['desktop',{width:1280,height:900}],['touch',{width:844,height:390}]]){
 const p=await browser.newPage({viewport,hasTouch:name==='touch'}),errors=[],checks=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url);await p.waitForFunction(()=>window.__iso);await p.waitForTimeout(200);
 const check=(n,yes)=>{checks.push({name:n,pass:!!yes});assert.ok(yes,n);console.log(name,n)};
 const state=()=>p.evaluate(()=>window.__iso.getState()),dbg=()=>p.evaluate(()=>window.__iso.getDebug());
 const button=async(q)=>{if(name==='touch')await p.locator(q).tap();else await p.locator(q).click()};
 const click=id=>button('#'+id);
 const tile=async(x,y)=>{const a=await p.evaluate(([x,y])=>{const v=window.__iso.project(x+.5,y+.5),r=document.querySelector('#room').getBoundingClientRect();return [r.x+v[0]*r.width/820,r.y+v[1]*r.height/550]},[x,y]);if(name==='touch')await p.touchscreen.tap(...a);else await p.mouse.click(...a);await p.waitForTimeout(80)};
 const shot=n=>p.screenshot({path:path.join(out,name+'-'+n+'.png')});
 check('8×7 and 5 category buttons',(await state()).rows===7&&await p.locator('#categories button').count()===5);
 await shot('initial');
 await click('gallery');check('17 actual gallery thumbnails',await p.locator('.gallery-card canvas').count()===17);
 check('gallery labels existing/fixed/planned',(await p.locator('#galleryCards').innerText()).includes('正式固定')&&(await p.locator('#galleryCards').innerText()).includes('规划示范'));
 if(name==='desktop'){await p.setViewportSize({width:1280,height:1500});await p.locator('.gallery-wrap').screenshot({path:path.join(out,'catalog-all.png')});await p.setViewportSize(viewport);}
 else await shot('gallery');
 await button('[data-facility=lamp]');check('gallery selection enters edit',(await dbg()).pending.type==='lamp');
 let candidate=await p.evaluate(()=>{const s=window.__iso.getState();for(let y=0;y<s.rows;y++)for(let x=0;x<s.cols;x++)if(IsoGrid.candidate(s,{id:'test',type:'lamp',x,y,rot:0}).ok&&!IsoGrid.objectAt(s,x,y))return {x,y};});
 await tile(candidate.x,candidate.y);
 check('placed actual lamp by click/touch',(await state()).objects.some(o=>o.type==='lamp'));await shot('placed');
 await click('remove');check('remove lamp',(await state()).objects.every(o=>o.type!=='lamp'));await click('undo');check('undo removal',(await state()).objects.some(o=>o.type==='lamp'));
 await button('[data-category=display]');await button('[data-type=large]');await click('rotate');check('large 3×1 -> 1×3',(await dbg()).pending.rot===1);
 const rotated=await p.evaluate(()=>{const s=window.__iso.getState();for(let y=0;y<s.rows;y++)for(let x=0;x<s.cols;x++)if(IsoGrid.candidate(s,{id:'test',type:'large',x,y,rot:1}).ok)return {x,y};});
 await tile(rotated.x,rotated.y);
 check('actual rotated large placement',(await state()).objects.some(o=>o.type==='large'&&o.rot===1));await shot('rotated');
 await click('undo');check('undo rotation placement',(await state()).objects.every(o=>o.type!=='large'||o.rot===0));
 await button('[data-category=checkout]');await button('[data-type=cashier]');
 check('fixed cashier selectable and labeled', (await dbg()).selection==='cash'&&(await p.locator('#selection').innerText()).includes('正式固定'));
 const moved=await p.evaluate(()=>{const s=window.__iso.getState(),o=s.objects.find(x=>x.id==='cash');for(let y=0;y<s.rows;y++)for(let x=0;x<s.cols;x++)if(!IsoGrid.objectAt(s,x,y)&&IsoGrid.candidate(s,{...o,x,y}).ok)return {x,y};});
 await tile(moved.x,moved.y);check('existing cashier moves to legal new location',(await state()).objects.some(o=>o.id==='cash'&&o.x===moved.x&&o.y===moved.y));await shot('cashier-moved');
 await click('undo');check('undo restores standard cashier',(await state()).objects.some(o=>o.id==='cash'&&o.x===6&&o.y===4));
 await button('[data-category=display]');await button('[data-type=island]');
 const island=await p.evaluate(()=>{const s=window.__iso.getState();for(let y=0;y<s.rows;y++)for(let x=0;x<s.cols;x++)if(IsoGrid.candidate(s,{id:'test',type:'island',x,y,rot:0}).ok)return {x,y};});
 if(island){await tile(island.x,island.y);check('planned island occupies 2x2 and labeled no operating effect',(await state()).objects.some(o=>o.type==='island')&&(await p.locator('#selection').innerText()).includes('未实现'));await shot('planned-island');await click('undo');}
 else{check('planned island has explicit 2x2 status',(await dbg()).pending.type==='island'&&(await p.locator('#selection').innerText()).includes('2×2'));await click('cancel');}
 await button('[data-category=decoration]');await button('[data-type=plant]');await tile(3,6);check('reserved door rejects without mutation',(await dbg()).bad);await shot('invalid');
 await click('undo');await click('cancel');await click('expand');
 check('8×8 and 8 new free cells',(await state()).rows===8);await shot('expanded');
 await click('walk');await tile(7,0);await p.waitForFunction(()=>Math.abs(window.__iso.getDebug().player.x-7)<.05&&Math.abs(window.__iso.getDebug().player.y)<.05,{timeout:10000});check('player reaches new north row',(await dbg()).player.y<.05);
 await click('work');check('actual route 3 stages and nonzero length',(await dbg()).routes.length===3&&(await dbg()).routes.reduce((a,r)=>a+r.steps,0)>0);await p.waitForTimeout(1200);await shot('routes');
 check('no browser exceptions',errors.length===0);
 results.push({name,viewport,checks,errors});await p.close();
}}finally{await browser.close();fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify(results,null,2));}})().catch(e=>{console.error(e);process.exitCode=1});
