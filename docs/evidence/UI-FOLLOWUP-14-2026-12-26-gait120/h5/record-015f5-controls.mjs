/** TASK-015F-3 八方向控制/相位工程验证（先跑 temp 八向图集；real up 3/4 到位后同脚本重录）。
 * takes: 01-eight-turns（右→右上→上→左上→左→左下→下→右下，连续切换）
 *        02-reverse180（右→左→上→下）
 *        03-start-stop（起步/停止×4）
 *        04..07 四斜向独立 take（速度归一化/2D）
 *        08-wall（持续顶墙：blocked/不闪 idle）
 *        09-normal-follow（正常镜头八向绕行）
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE=path.dirname(fileURLToPath(import.meta.url)); const EVID=path.resolve(HERE,'..'); const TAG=process.env.TAG||'015f3-controls-temp';
const ROOT=`/tmp/gaitvid/${TAG}`; const RAW=path.join(ROOT,'frames'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
fs.rmSync(ROOT,{recursive:true,force:true}); fs.mkdirSync(RAW,{recursive:true});
const manifest={tag:TAG,startedAt:new Date().toISOString(),note:'TASK-015F-3 八方向控制/相位工程验证：temp 八向图集（col1/2镜像+偏移4；col3/5 temp up镜像）；仅控制逻辑，不当作最终美术',takes:[],errors:[]};
const h=await openTownHarness({port:Number(process.env.CDP_PORT||9515),width:1280,height:720,shotsDir:path.join(EVID,'shots')}); const {ev,send,on,key,pressKey}=h;
const KEY={KeyD:['d',68],KeyA:['a',65],KeyW:['w',87],KeyS:['s',83]}; const down=async(ks)=>{for(const c of ks){const [n,v]=KEY[c];await key('rawKeyDown',c,n,v);}}; const up=async(ks)=>{for(const c of ks){const [n,v]=KEY[c];await key('keyUp',c,n,v);}};
let current=null,seq=0,trace=[],traceOn=false;
const SAMPLE=`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState();const nav=b.runtime.navigation;return JSON.stringify({ts:Date.now()/1000,substeps:m.substeps,locomotion:m.locomotion,stepDistance:m.stepDistance,inputX:m.inputX,inputY:m.inputY,velocity:m.actualVelocity,position:m.playerPosition,renderPosition:m.renderPosition,renderAlpha:m.renderAlpha,animationFrame:m.animationFrame,animationRow:m.animationRow,animationColumn:m.animationColumn,animationMoving:m.animationMoving,animationPhaseCycles:m.animationPhaseCycles,facing:m.facing,cameraCenter:m.cameraCenter,cameraMode:m.cameraMode,blocked:m.blocked,collisionNormal:m.collisionNormal,speed:nav.getMoveSpeed(),cycle:b.worldView.playerAnimator.walkCycleDistancePx,footContact:m.footContact||null});})()`;
async function traceLoop(){while(traceOn){try{if(current)trace.push(JSON.parse(await ev(SAMPLE)));}catch{} await sleep(7);}}
const flush=()=>fs.writeFileSync(path.join(HERE,`${TAG}-manifest.json`),JSON.stringify(manifest,null,1));
on('Page.screencastFrame',async(p)=>{try{if(current){const file=`f-${String(seq++).padStart(5,'0')}.jpg`;fs.writeFileSync(path.join(current.dir,file),Buffer.from(p.data,'base64'));current.frames.push({file,ts:+p.metadata.timestamp.toFixed(5)});}}catch(e){manifest.errors.push(String(e));} try{await send('Page.screencastFrameAck',{sessionId:p.sessionId});}catch{}});
async function startTake(id,section,title,subtitle){const dir=path.join(RAW,id);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});seq=0;trace=[];const take={id,section,title,subtitle,dir,frames:[],events:[],trace:[]};current=take;await send('Page.startScreencast',{format:'jpeg',quality:93,maxWidth:1280,maxHeight:720,everyNthFrame:1});await sleep(160);return take;}
const mark=(label)=>{if(current)current.events.push({label,t:+(Date.now()/1000).toFixed(3)});};
async function endTake(){await sleep(150);const take=current;await send('Page.stopScreencast');await sleep(280);current=null;take.frames.sort((a,b)=>a.ts-b.ts);take.frameCount=take.frames.length;take.firstFrameTs=take.frames[0].ts;take.lastFrameTs=take.frames.at(-1).ts;const span=take.lastFrameTs-take.firstFrameTs;take.spanSeconds=+span.toFixed(3);take.avgFps=+((take.frameCount-1)/span).toFixed(2);take.durationSeconds=+(span+1/take.avgFps).toFixed(3);for(const e of take.events)e.tTake=+(e.t-take.firstFrameTs).toFixed(3);take.trace=trace.slice();delete take.dir;manifest.takes.push(take);flush();console.log(JSON.stringify({id:take.id,frames:take.frameCount,dur:take.durationSeconds,fps:take.avgFps,trace:take.trace.length}));return take;}
const teleport=async(x,y,facing='down')=>{await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('${facing}');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'${facing}',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});b.cameraController.panByScreen(0,0);return 'ok';})()`);await sleep(170);};
const freezeCam=async()=>ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return 'frozen';})()`);
const unfreezeCam=async()=>ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(window.__origCamUpdate){b.cameraController.update=window.__origCamUpdate;}return 'unfrozen';})()`);
const hidePreviewToolbar=async()=>ev(`(()=>{let n=0;for(const el of document.querySelectorAll('.toolbar')){el.style.display='none';n++;}return 'hidden:'+n;})()`);
// TASK-015F-3 v2：不写运行时覆盖；只核对真实生产默认 64/C32（balance + PlayerGaitProfile）。
const setCal=async(speed,cycle)=>{const got=JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({speed:b.runtime.navigation.getMoveSpeed(),cycle:b.worldView.playerAnimator.walkCycleDistancePx,motionTuningSpeed:b.runtime.navigation.getPlayerMotionTuning().maxSpeedPxPerSecond,balance:b.runtime.config.getBalance().moveSpeedUnitsPerSecond});})()`)); if(got.speed!==speed||got.cycle!==cycle) throw new Error('unexpected production config '+JSON.stringify(got)); return got;};
async function enterStreet(){await send('Page.navigate',{url:'http://127.0.0.1:7456/?gaitf3ctl='+TAG+'-'+Date.now()});await sleep(5200);await hidePreviewToolbar();await startNewGame(h);await sleep(900);await pressKey('KeyE','e',69,1500);await sleep(700);await hidePreviewToolbar();}
const DIR={right:6,up_right:5,up:4,up_left:3,left:2,down_left:1,down:0,down_right:7};
try{
 await enterStreet(); traceOn=true; traceLoop(); await teleport(900,720,'right'); await freezeCam(); await setCal(120,120*4/14);
 // warmup
 await down(['KeyD']); await sleep(600); await up(['KeyD']); await sleep(350); await teleport(900,720,'right'); await sleep(250);
 // 01 eight-direction continuous turns (order following player facing clockwise from right→up_right→up→up_left→left→down_left→down→down_right)
 await setCal(120,120*4/14); await startTake('01-eight-turns',1,'八方向连续转向：右→右上→上→左上→左→左下→下→右下','固定镜头 · 64px/s · C=32px · 每段0.55s · 验证列正确/相位连续/无idle'); await sleep(180);
 const seq=[[['KeyD'],'right'],[['KeyW','KeyD'],'up_right'],[['KeyW'],'up'],[['KeyW','KeyA'],'up_left'],[['KeyA'],'left'],[['KeyS','KeyA'],'down_left'],[['KeyS'],'down'],[['KeyS','KeyD'],'down_right']]; let prev=[];
 for(const [ks,nm] of seq){mark('to '+nm); if(prev.length) await up(prev.filter(k=>!ks.includes(k))); await down(ks.filter(k=>!prev.includes(k))); prev=ks; await sleep(550);} mark('release'); await up(prev); await sleep(400); await endTake();
 // 02 reverse180: right -> left -> up -> down
 await teleport(900,720,'right'); await setCal(120,120*4/14); await startTake('02-reverse180',2,'180°反向：右→左→上→下','固定镜头 · 64px/s · C=32px · 验证反向不重置相位/不闪idle/无抽搐'); await sleep(180); prev=[];
 for(const [ks,nm] of [[['KeyD'],'right'],[['KeyA'],'left'],[['KeyW'],'up'],[['KeyS'],'down']]){mark('to '+nm); if(prev.length) await up(prev.filter(k=>!ks.includes(k))); await down(ks.filter(k=>!prev.includes(k))); prev=ks; await sleep(850);} mark('release'); await up(prev); await sleep(400); await endTake();
 // 03 start-stop x4
 await teleport(900,720,'right'); await setCal(120,120*4/14); await startTake('03-start-stop',3,'起步/停止 ×4（右/右/下/下）','固定镜头 · 64px/s · C=32px · 起步0.55s→停0.7s ×2，再向下重复 ×2；验证停=idle、起步不闪回旧帧、相位保留'); await sleep(180);
 for(let i=0;i<2;i++){mark('D down'); await down(['KeyD']); await sleep(550); mark('D up'); await up(['KeyD']); await sleep(700);} for(let i=0;i<2;i++){mark('S down'); await down(['KeyS']); await sleep(550); mark('S up'); await up(['KeyS']); await sleep(700);} await endTake();
 // 04..07 diagonals
 let sec=5;
 for(const [id,facing,ks,label] of [['04-downright','down_right',['KeyD','KeyS'],'右下↘'],['05-downleft','down_left',['KeyS','KeyA'],'左下↙'],['06-upright','up_right',['KeyW','KeyD'],'右上↗'],['07-upleft','up_left',['KeyW','KeyA'],'左上↖']]){
  await teleport(900,720,facing); await setCal(120,120*4/14); await startTake(id,sec,`斜向单独 take：${label}`,'固定镜头 · 64px/s · C=32px · 1.2s · 验证 dx/dy 归一化与2D接触'); sec++; await sleep(180); mark('keys down'); await down(ks); await sleep(1200); mark('keys up'); await up(ks); await sleep(380); await endTake();
 }
 // 08 wall: hold W from (900,720) 2.2s
 await teleport(900,720,'up'); await setCal(120,120*4/14); await startTake('08-wall',5,'贴墙碰撞：持续向上推 2.2s','固定镜头 · 64px/s · C=32px · 验证 blocked/碰撞法线/不穿墙/无idle闪烁'); await sleep(180); mark('W down'); await down(['KeyW']); await sleep(2200); mark('W up'); await up(['KeyW']); await sleep(400); await endTake();
 traceOn=false;
 // 09 normal follow (reload, no freeze)
 await enterStreet(); await setCal(120,120*4/14); await teleport(900,720,'down'); await hidePreviewToolbar(); await sleep(250); traceOn=true; traceLoop();
 await startTake('09-normal-follow',6,'正常跟随镜头：八方向绕行（无调试覆盖层）','正常游戏镜头 · 64px/s · C=32px · 验证 follow/列/相位/无抽搐'); await sleep(180);
 const seq2=[[['KeyD'],'right',600],[['KeyW','KeyD'],'up_right',550],[['KeyW'],'up',550],[['KeyW','KeyA'],'up_left',550],[['KeyA'],'left',550],[['KeyS','KeyA'],'down_left',550],[['KeyS'],'down',550],[['KeyS','KeyD'],'down_right',550]]; prev=[];
 for(const [ks,nm,ms] of seq2){mark('to '+nm); if(prev.length) await up(prev.filter(k=>!ks.includes(k))); await down(ks.filter(k=>!prev.includes(k))); prev=ks; await sleep(ms);} mark('release'); await up(prev); await sleep(450); await endTake(); traceOn=false;
 await setCal(120,120*4/14); manifest.finishedAt=new Date().toISOString(); manifest.ok=manifest.errors.length===0; manifest.temp=false; manifest.productionConfig=JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({moveSpeed:b.runtime.navigation.getMoveSpeed(),walkCycleDistancePx:b.worldView.playerAnimator.walkCycleDistancePx,balanceMoveSpeed:b.runtime.config.getBalance().moveSpeedUnitsPerSecond});})()`)); flush(); console.log('DONE',TAG,manifest.takes.length,'errors',manifest.errors.length);
}catch(e){traceOn=false;manifest.errors.push('FATAL '+String(e?.stack||e));console.error('FATAL',e?.stack||e);flush();}
try{if(current){await send('Page.stopScreencast').catch(()=>{});current=null;}}catch{} h.close(); process.exit(0);
