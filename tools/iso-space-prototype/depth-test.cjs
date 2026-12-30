const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'/Users/a1-6/aiworkplace/.roottools/playwright-core');
const url=process.env.ISO_URL||pathToFileURL(path.resolve(__dirname,'../../build/iso-space-prototype/index.html')).href;
const dir=process.env.ISO_EVIDENCE||path.resolve(__dirname,'../../docs/evidence/TASK-026A-depth');fs.mkdirSync(dir,{recursive:true});
const baseline=process.env.EXPECT_OCCLUSION==='1';
(async()=>{const b=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});const p=await b.newPage({viewport:{width:1280,height:760}});let samples=[],errors=[];p.on('pageerror',e=>errors.push(e.message));try{
 await p.goto(url);await p.waitForFunction(()=>window.__iso);await p.waitForTimeout(300);
 const sample=async(who,label)=>{const d=await p.evaluate(({who})=>{const a=window.__iso.getDebug()[who],c=document.querySelector('canvas'),ctx=c.getContext('2d'),q=window.__iso.project(a.x+.5,a.y+.5);const x=Math.round(q[0]),y=Math.round(q[1]),px=(dx,dy)=>Array.from(ctx.getImageData(x+dx,y+dy,1,1).data).slice(0,3);return {position:a,head:px(0,-46),face:px(0,-35),body:px(0,-20),leftFoot:px(-5,-4),rightFoot:px(5,-4)}},{who});const expected=who==='player'?[[76,53,45],[241,196,161],[184,123,85]]:[[43,76,73],[241,196,161],[230,214,182]];const pass=['head','face','body'].every((k,i)=>JSON.stringify(d[k])===JSON.stringify(expected[i]))&&['leftFoot','rightFoot'].every(k=>JSON.stringify(d[k])==='[71,62,53]');samples.push({who,label,...d,pass});console.log(label,pass?'VISIBLE':'OCCLUDED',JSON.stringify(d));await p.screenshot({path:path.join(dir,label+'.png')});return pass;};
 const tile=async(x,y)=>{const z=await p.evaluate(([x,y])=>{const a=window.__iso.project(x+.5,y+.5),r=document.querySelector('canvas').getBoundingClientRect();return [r.x+a[0]*r.width/820,r.y+a[1]*r.height/550]},[x,y]);await p.mouse.click(...z);await p.waitForFunction(([x,y])=>{const a=window.__iso.getDebug().player;return Math.abs(a.x-x)<.015&&Math.abs(a.y-y)<.015},[x,y],{timeout:12000});await p.waitForTimeout(100)};
 await sample('worker','worker-initial-near-shelf');
 for(const [x,y] of [[6,4],[4,2],[3,2],[2,2],[3,0]]){await tile(x,y);await sample('player','player-'+x+'-'+y);}
 await p.locator('#work').click();
 for(let i=0;i<5;i++){await p.waitForTimeout(350);await sample('worker','worker-moving-'+i);}
 const count=samples.filter(x=>x.pass).length;console.log('RESULT',JSON.stringify({count,total:samples.length,errors,baseline}));
 assert.equal(errors.length,0);
 if(baseline)assert.ok(count<samples.length,'old depth ordering must reproduce at least one occlusion');
 else assert.equal(count,samples.length,'all measured heads/faces/torsos must remain visible');
 }finally{fs.writeFileSync(path.join(dir,'depth-results.json'),JSON.stringify({samples,errors,baseline},null,2));await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
