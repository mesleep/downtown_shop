const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'/Users/a1-6/aiworkplace/.roottools/playwright-core');
const url=process.env.ISO_URL||pathToFileURL(path.resolve(__dirname,'../../build/iso-space-prototype/index.html')).href;const out=process.env.ISO_EVIDENCE||path.resolve(__dirname,'../../docs/evidence/TASK-026A');fs.mkdirSync(out,{recursive:true});
(async()=>{const b=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});let all=[];try{for(const [name,viewport] of [['desktop',{width:1280,height:760}],['touch',{width:844,height:390}]]){
 const p=await b.newPage({viewport,hasTouch:name==='touch'}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(url);await p.waitForFunction(()=>window.__iso);await p.waitForTimeout(300);
 const state=()=>p.evaluate(()=>window.__iso.getState()),dbg=()=>p.evaluate(()=>window.__iso.getDebug()),checks=[];const check=(n,yes)=>{checks.push({name:n,pass:!!yes});console.log(name,yes?'PASS':'FAIL',n);assert.ok(yes,n)};
 const button=async(q)=>{if(name==='touch')await p.locator(q).tap();else await p.locator(q).click()};const click=id=>button('#'+id);
 const pt=(x,y,z=0)=>p.evaluate(([x,y,z])=>{const v=window.__iso.project(x,y,z),r=document.querySelector('canvas').getBoundingClientRect();return [r.x+v[0]*r.width/820,r.y+v[1]*r.height/550]},[x,y,z]);
 const tile=async(x,y,z=0)=>{const a=await pt(x+.5,y+.5,z);if(name==='touch')await p.touchscreen.tap(...a);else await p.mouse.click(...a);await p.waitForTimeout(90)};
 const shot=async n=>p.screenshot({path:path.join(out,name+'-'+n+'.png')});
 check('initial 8×7 visible',(await state()).rows===7&&(await state()).cols===8);await shot('01-initial');
 await click('edit');await button('[data-type=plant]');await tile(7,0);check('place plant exactly one cell',(await state()).objects.some(o=>o.id.startsWith('new')&&o.x===7&&o.y===0));await shot('02-placed');
 await button('[data-type=plant]');await tile(7,5);check('reject entrance, no extra furniture',(await dbg()).bad&&(await state()).objects.length===7);await shot('03-invalid');
 await click('undo');check('undo first clears red only',(await state()).objects.length===7&&!(await dbg()).bad);
 await click('cancel');await button('[data-type=large]');await click('rotate');check('pending 3×1 rotated to 1×3',(await dbg()).pending.rot===1);await tile(0,2);check('rotated large shelf placed',(await state()).objects.some(o=>o.type==='large'&&o.rot===1&&o.x===0&&o.y===2));
 // rotate selected existing shelf into occupied neighbor; actual state either legal or unchanged.
 await click('undo');check('undo removes only added shelf',(await state()).objects.length===7);
 await click('cancel');if(name==='desktop'){const from=await pt(2.5,3.5),to=await pt(1.5,4.5);await p.mouse.move(...from);await p.mouse.down();await p.mouse.move(...to,{steps:12});await p.mouse.up();}else{await tile(2,3);await tile(1,4)}
 check('existing shelf can move to exact grid in view',(await state()).objects.some(o=>o.id==='small1'&&o.x===1&&o.y===4));await shot('03b-moved');await click('undo');check('undo restores previous shelf grid',(await state()).objects.some(o=>o.id==='small1'&&o.x===2&&o.y===3));
 await click('expand');check('real expansion is 8×8',(await state()).rows===8);await shot('04-expanded');
 await click('walk');await tile(7,7);await p.waitForFunction(()=>Math.abs(window.__iso.getDebug().player.y-7)<.04,{timeout:10000});check('player walks into newly opened grid',(await dbg()).player.y>=6.95);await shot('05-walk');
 await click('work');let initialWork=await dbg(),w0=initialWork.worker;check('shown route starts at employee actual position',initialWork.routes[0].path[0].x===w0.x&&initialWork.routes[0].path[0].y===w0.y);await p.waitForTimeout(2400);let w1=(await dbg()).worker;check('employee physically walks',Math.hypot(w1.x-w0.x,w1.y-w0.y)>.15);check('work routes visit all targets',(await dbg()).routes.length===3);await shot('06-work');
 check('no browser exceptions',errors.length===0);all.push({name,viewport,checks,errors});await p.close();
 }}finally{await b.close();fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify(all,null,2));}})().catch(e=>{console.error(e);process.exitCode=1});
