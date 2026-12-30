/* TASK-028 actual H5 mobile touchStart/move/end, no existing profile. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT='/tmp/iso028-touch',URL='http://127.0.0.1:18029/town-shop-028/';
(async()=>{const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),cdp=await page.context().newCDPSession(page),checks=[],errors=[],samples=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});
const check=(label,pass,detail)=>{checks.push({label,pass:!!pass,detail});console.log(pass?'PASS':'FAIL',label,JSON.stringify(detail??'').slice(0,850))};
const game=f=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
const labels=()=>page.evaluate(()=>cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string));
const wait=async(s,timeout=30000)=>{let t=Date.now();while(Date.now()-t<timeout){try{if((await labels()).some(l=>l.includes(s)))return}catch{}await page.waitForTimeout(130)}throw Error('missing '+s)};
const nodePoint=async(name)=>page.evaluate(name=>{let t=cc.director.getScene().getComponentsInChildren('cc.UITransform').find(t=>t.node.activeInHierarchy&&(t.node.name===name||t.node.getComponent('cc.Label')?.string===name));if(!t)return null;let r=t.getBoundingBoxToWorld(),c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+r.center.x*c.width/v.width,c.bottom-r.center.y*c.height/v.height]},name);
const click=async(name)=>{let p=await nodePoint(name);if(!p)throw Error('no UI '+name);await page.touchscreen.tap(...p);await page.waitForTimeout(250)};
const story=async()=>{const ls=await labels();if(ls.includes('今天得留你值班')){await click('今天得留你值班');return true}if(ls.includes('下次提前商量')){await click('下次提前商量');return true}return false};
const state=()=>game(b=>{let m=b.getPlayerMotionDebugState(),p=b.worldRoot.getChildByName('Player').position;return {x:p.x,y:p.y,...m}});
const shot=n=>page.screenshot({path:path.join(OUT,n+'.png')});
const p=(x,y)=>({x,y,id:1,radiusX:4,radiusY:4,force:1});
const dispatch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[p(x,y)]});
function speed(m){const g=m.actualVelocity;return Math.hypot((g.x+g.y)*.54,(g.y-g.x)*.27)}
function dot(m,angle){const v=m.controlVelocity,rad=angle*Math.PI/180;return (v.x*Math.cos(rad)+v.y*Math.sin(rad))/(Math.hypot(v.x,v.y)||1)}
function stepSpeed(m){return m.substeps>0?Math.hypot((m.movedX+m.movedY)*.54,(m.movedY-m.movedX)*.27)/(m.substeps/60):null}
let radius;
const touchMove=async(angle,fraction,attempt=0)=>{await story();const before=await state(),[x,y]=await nodePoint('VirtualJoystick');const rad=angle*Math.PI/180,dx=radius*fraction*Math.cos(rad),dy=radius*fraction*Math.sin(rad);await dispatch('touchStart',x,y);await dispatch('touchMove',x+dx,y-dy);await page.waitForTimeout(270);
 let frames=[];for(let i=0;i<4;i++){frames.push(await state());await page.waitForTimeout(15)}
 const middle=frames.find(m=>m.substeps>0)??frames.at(-1);
 if(angle===45&&fraction>1)await shot('touch-diagonal-full');else if(angle===35&&fraction<1)await shot('touch-analog-half');
 await dispatch('touchEnd');await page.waitForTimeout(200);const after=await state();
 if((await story())&&attempt<2)return touchMove(angle,fraction,attempt+1);
 const s=speed(middle),resolved=middle.resolvedInputMagnitude,ss=stepSpeed(middle),align=dot(middle,angle);
 return {angle,fraction,input:{x:middle.inputX,y:middle.inputY},resolved,space:middle.controlSpace,screenVelocity:s,stepScreenVelocity:ss,gait:middle.animationColumn,directionAlignment:align,blocked:middle.blocked,release:{speed:speed(after),inputX:after.inputX,inputY:after.inputY,locomotion:after.locomotion},ground:middle.actualVelocity,before:{x:before.x,y:before.y},after:{x:after.x,y:after.y}};
};
try{
 await page.goto(URL,{waitUntil:'load'});await wait('开始新游戏',60000);await click('开始新游戏');await wait('营业中');await shot('touch-landscape');
 const vp=await page.evaluate(()=>({visible:cc.view.getVisibleSize(),canvas:document.querySelector('canvas').getBoundingClientRect().toJSON()}));radius=68*vp.canvas.width/vp.visible.width;check('actual narrow landscape canvas',vp.canvas.width===844&&vp.canvas.height===390,vp);
 for(let angle of [90,270,0,180,45,225,135,315]){
   const m=await touchMove(angle,1.12);samples.push(m);check('full touch '+angle+'° remains uniform 86.4 and correctly oriented',m.space==='shop-iso'&&!m.blocked&&Math.abs(m.screenVelocity-86.4)<2.592&&m.directionAlignment>.995&&m.release.speed<.05&&m.release.inputX===0&&m.release.inputY===0&&(!m.stepScreenVelocity||Math.abs(m.stepScreenVelocity-86.4)<2.592),m);
 }
 for(let angle of [35,215,73,253,145,325]){
   const m=await touchMove(angle,.5);samples.push(m);check('half analog '+angle+'° honors radial response and continuous direction',m.space==='shop-iso'&&!m.blocked&&m.resolved>.25&&m.resolved<.4&&Math.abs(m.screenVelocity-86.4*m.resolved)<1&&m.directionAlignment>.995&&m.release.speed<.05,m);
 }
 const full=samples.filter(m=>m.fraction>1),half=samples.filter(m=>m.fraction<1);
 check('full same-screen ratio and similar half-push velocity',Math.max(...full.map(x=>x.screenVelocity))/Math.min(...full.map(x=>x.screenVelocity))<1.03 && Math.max(...half.map(x=>x.screenVelocity))/Math.min(...half.map(x=>x.screenVelocity))<1.10,{full:full.map(m=>m.screenVelocity),half:half.map(m=>m.screenVelocity)});
 // Continuous single contact turn, no release between non-digital input directions.
 await story();const [x,y]=await nodePoint('VirtualJoystick');
 await dispatch('touchStart',x,y);let turn=[];
 for(let angle of [0,26,52,78,104,130,156,182]){
   const r=angle*Math.PI/180;await dispatch('touchMove',x+radius*1.12*Math.cos(r),y-radius*1.12*Math.sin(r));await page.waitForTimeout(50);
   const m=await state();turn.push({angle,target:m.controlTargetVelocity,actual:m.controlVelocity,pose:m.animationColumn,speed:speed(m),blocked:m.blocked});
 }
 await shot('touch-continuous-turn');await dispatch('touchEnd');await page.waitForTimeout(220);let stop=await state();
 const aligned=turn.every(m=>{const r=m.angle*Math.PI/180,v=m.target;return (v.x*Math.cos(r)+v.y*Math.sin(r))/(Math.hypot(v.x,v.y)||1)>.99});
 check('same-touch continuous non-cardinal steering, acceleration and release',aligned&&turn.every(m=>m.speed<=86.4*1.03)&&speed(stop)<.05&&stop.inputX===0&&stop.inputY===0,{turn,stop:{speed:speed(stop),inputX:stop.inputX,inputY:stop.inputY}});
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({checks,errors,samples,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&!errors.length?0:1}
})()
