/** Independent actual Cocos H5 keyboard measurement. Uses only disposable Chromium profiles. */
const fs=require('fs'),path=require('path'),{chromium}=require('/Users/a1-6/aiworkplace/.roottools/playwright-core');
const URL=process.env.ISO_URL||'http://127.0.0.1:18029/town-shop-027b/',OUT=process.env.OUT||'/tmp/iso028-baseline';fs.mkdirSync(OUT,{recursive:true});
const D=[['up',['w'],[0,1]],['down',['s'],[0,-1]],['right',['d'],[1,0]],['left',['a'],[-1,0]],['up-right',['w','d'],[1,1]],['down-left',['s','a'],[-1,-1]],['up-left',['w','a'],[-1,1]],['down-right',['s','d'],[1,-1]]];
const median=a=>{const s=a.slice().sort((a,b)=>a-b);return s[Math.floor(s.length/2)]??0};
(async()=>{const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1280,height:720}}),results=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});
const labels=()=>page.evaluate(()=>cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string));
const wait=async(s,ms=45000)=>{const t=Date.now();while(Date.now()-t<ms){try{if((await labels()).some(v=>v.includes(s)))return}catch{}await page.waitForTimeout(160)}throw Error('missing '+s)};
const click=async(name)=>{const p=await page.evaluate(name=>{const t=cc.director.getScene().getComponentsInChildren('cc.UITransform').find(t=>t.node.activeInHierarchy&&(t.node.name===name||t.node.getComponent('cc.Label')?.string===name));if(!t)return null;const r=t.getBoundingBoxToWorld(),c=document.querySelector('canvas').getBoundingClientRect(),v=cc.view.getVisibleSize();return [c.x+r.center.x*c.width/v.width,c.bottom-r.center.y*c.height/v.height]},name);if(!p)throw Error('No node '+name);await page.mouse.click(...p,{delay:50});await page.waitForTimeout(220)};
const read=()=>page.evaluate(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'),m=b.getPlayerMotionDebugState(),n=b.worldRoot.getChildByName('Player');return {x:n.position.x,y:n.position.y,logical:m.playerPosition,v:m.actualVelocity,mx:m.movedX,my:m.movedY,substeps:m.substeps,col:m.animationColumn,row:m.animationRow,locomotion:m.locomotion,phase:m.animationPhaseCycles,blocked:m.blocked,region:m.regionId,paused:b.runtime.session.isPaused()}});
const story=async()=>{let ls=await labels();for(let s of ['今天得留你值班','下次提前商量'])if(ls.includes(s)){await click(s);return true}return false};
try{await page.goto(URL,{waitUntil:'load'});await wait('开始新游戏');await click('开始新游戏');await wait('营业中');await page.waitForTimeout(180);
for(const [name,keys,dir] of D){let samples=[],start,end;for(let attempt=0;attempt<3;attempt++){
 await story();start=await read();for(const k of keys)await page.keyboard.down(k);
 await page.waitForTimeout(200);
 samples=await page.evaluate(async()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap'),n=b.worldRoot.getChildByName('Player'),a=[];for(let i=0;i<8;i++){await new Promise(r=>requestAnimationFrame(r));let m=b.getPlayerMotionDebugState();a.push({x:n.position.x,y:n.position.y,v:m.actualVelocity,mx:m.movedX,my:m.movedY,substeps:m.substeps,col:m.animationColumn,phase:m.animationPhaseCycles,blocked:m.blocked,paused:b.runtime.session.isPaused()})}return a});
 for(const k of keys)await page.keyboard.up(k);await page.waitForTimeout(200);end=await read();
 if(!samples.some(s=>s.paused)&&samples.some(s=>s.substeps>0))break;await story();
 }
 const usable=samples.filter(s=>s.substeps>0&&!s.paused&&!s.blocked);const projected=usable.map(s=>({x:.54*(s.mx+s.my)*60/s.substeps,y:.27*(s.my-s.mx)*60/s.substeps}));const speeds=projected.map(v=>Math.hypot(v.x,v.y)),speed=median(speeds);const vx=median(projected.map(v=>v.x)),vy=median(projected.map(v=>v.y));const normalized=Math.hypot(vx,vy)*Math.hypot(...dir);const alignment=normalized?(vx*dir[0]+vy*dir[1])/normalized:0;
 results.push({name,screenSpeed:speed,screenVx:vx,screenVy:vy,alignment,usable:usable.length,poseColumns:[...new Set(usable.map(s=>s.col))],heldStart:start,afterRelease:end,samples});
 console.log(name, speed.toFixed(3), 'dir',alignment.toFixed(3),'samples',usable.length,'pose',results.at(-1).poseColumns,'release',end?.locomotion);
 await page.screenshot({path:path.join(OUT,name+'.png')});
}
}catch(e){errors.push(e.stack||String(e));console.error(e)}finally{let s=results.map(r=>r.screenSpeed),min=Math.min(...s),max=Math.max(...s);fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({url:URL,results,errors,min,max,ratio:max/min},null,2));console.log('SUMMARY',JSON.stringify({count:results.length,min,max,ratio:max/min,errors}));await browser.close();process.exitCode=results.length===8&&results.every(r=>r.usable>=3&&r.alignment>.98)&&!errors.length?0:1}})();
