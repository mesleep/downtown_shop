/* Actual H5 narrow landscape touch events via CDP, no user profile. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const OUT='/tmp/iso027baccept',URL='http://127.0.0.1:18029/town-shop-027b/';
(async()=>{const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),cdp=await page.context().newCDPSession(page),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});
const check=(label,pass,detail)=>{checks.push({label,pass:!!pass,detail});console.log(pass?'PASS':'FAIL',label,JSON.stringify(detail??'').slice(0,400))};
const game=f=>page.evaluate('('+f+')(cc.director.getScene().getChildByName("Canvas").getComponent("GameBootstrap"))');
const labels=()=>page.evaluate(()=>cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string));
const wait=async(s,timeout=30000)=>{let t=Date.now();while(Date.now()-t<timeout){try{if((await labels()).some(l=>l.includes(s)))return}catch{}await page.waitForTimeout(130)}throw Error('missing '+s)};
const nodePoint=async(name)=>page.evaluate(name=>{let t=cc.director.getScene().getComponentsInChildren('cc.UITransform').find(t=>t.node.activeInHierarchy&&(t.node.name===name||t.node.getComponent('cc.Label')?.string===name));if(!t)return null;let r=t.getBoundingBoxToWorld(),c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+r.center.x*c.width/v.width,c.bottom-r.center.y*c.height/v.height]},name);
const click=async(name)=>{let p=await nodePoint(name);if(!p)throw Error('no UI '+name);await page.touchscreen.tap(...p);await page.waitForTimeout(250)};
const story=async()=>{if((await labels()).includes('今天得留你值班'))await click('今天得留你值班')};
const state=()=>game(b=>{let m=b.getPlayerMotionDebugState(),p=b.worldRoot.getChildByName('Player').position;return {x:p.x,y:p.y,inputX:m.inputX,inputY:m.inputY,column:m.animationColumn,region:m.regionId,logical:m.playerPosition}});
const shot=n=>page.screenshot({path:path.join(OUT,n+'.png')});
const touchMove=async(dx,dy,ms)=>{await story();const before=await state(),[x,y]=await nodePoint('VirtualJoystick');const p=(x,y)=>({x,y,id:1,radiusX:4,radiusY:4,force:1});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p(x,y)]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[p(x+dx,y-dy)]});await page.waitForTimeout(ms);const mid=await state();await shot('touch-'+dx+'-'+dy);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(220);const after=await state();if((await labels()).includes('今天得留你值班')){await story();return touchMove(dx,dy,ms)}return {before,mid,after,delta:{x:after.x-before.x,y:after.y-before.y}}};
try{
 await page.goto(URL,{waitUntil:'load'});await wait('开始新游戏',60000);await click('开始新游戏');await wait('营业中');await shot('touch-landscape');
 let v=await page.evaluate(()=>({visible:cc.view.getVisibleSize(),canvas:document.querySelector('canvas').getBoundingClientRect().toJSON()}));check('narrow landscape real mobile canvas and control fit',v.canvas.width>800&&v.canvas.height>=385,v);
 let m=await touchMove(0,43,320);check('touch joystick drives actual projected upward motion and correct facing',m.delta.y>8&&Math.abs(m.delta.x)<4&&m.mid.inputY>0.4&&m.mid.column===4,m);
 m=await touchMove(0,-43,320);check('touch joystick reverses downward and release clears input',m.delta.y<-8&&Math.abs(m.delta.x)<4&&m.mid.inputY<-.4&&m.mid.column===0&&m.after.inputX===0&&m.after.inputY===0,m);
 m=await touchMove(32,32,280);check('touch joystick up-right visibly moves and matching diagonal gait',m.delta.x>5&&m.delta.y>5&&m.mid.column===5,m);
 m=await touchMove(-32,-32,280);check('touch joystick opposite diagonal and clears',m.delta.x<-5&&m.delta.y<-5&&m.mid.column===1&&m.after.inputX===0&&m.after.inputY===0,m);
 // Touch real doorway button if currently in its interaction reach; navigation is actual.
 await story(); const start=await state();const near=await game(b=>b.runtime.navigation.getNearbyInteraction()?.target?.id);
 if(near==='shop_to_street'){
   await click('交互 E');await page.waitForTimeout(900);const end=await state();check('touch interact button enters real street',end.region==='scene_old_street',{start,end});
 }else console.log('SKIP touch exit: player not near door',near);
 check('no page/network errors',errors.length===0,errors);
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{fs.writeFileSync(path.join(OUT,'touch-result.json'),JSON.stringify({checks,errors,url:URL},null,2));console.log('RESULT',checks.filter(c=>c.pass).length,checks.length,errors);await browser.close();process.exitCode=checks.every(c=>c.pass)&&!errors.length?0:1}
})()
