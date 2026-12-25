/**
 * TASK-015F-1 v3 — A 方案（64px/s，C=32px，4步/秒，16fps）修正版录像：
 *  01 修正版连续右移（固定镜头诊断，供对照/PiP）
 *  02 起步-停止-镜像反向（固定镜头诊断）
 *  03 正常游戏镜头 连续右移（不冻结相机、无调试叠加；用于“无接触点标记的正常游戏画面”）
 * 用法：TAG=015f1-v3 CDP_PORT=9511 node record-015f1-v3.mjs
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE=path.dirname(fileURLToPath(import.meta.url)); const EVID=path.resolve(HERE,'..'); const TAG=process.env.TAG||'015f1-v3';
const ROOT=`/tmp/gaitvid/${TAG}`; const RAW=path.join(ROOT,'frames'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
fs.rmSync(ROOT,{recursive:true,force:true}); fs.mkdirSync(RAW,{recursive:true});
const manifest={tag:TAG,startedAt:new Date().toISOString(),note:'TASK-015F-1 v3 局部美术修正后 A 方案（64px/s+C32）；生产默认仍 192/64；旧 A 对照取 015f1-cal-v1/01-cal-v64-C32 raw（v2素材）；不扩八向、不交用户验收',takes:[],errors:[]};
const h=await openTownHarness({port:Number(process.env.CDP_PORT||9511),width:1280,height:720,shotsDir:path.join(EVID,'shots')}); const {ev,send,on,key,pressKey}=h;
const KEY={KeyD:['d',68],KeyA:['a',65]}; const down=async(ks)=>{for(const c of ks){const [n,v]=KEY[c];await key('rawKeyDown',c,n,v);}}; const up=async(ks)=>{for(const c of ks){const [n,v]=KEY[c];await key('keyUp',c,n,v);}};
let current=null,seq=0,trace=[],traceOn=false;
const SAMPLE=`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState();const nav=b.runtime.navigation;return JSON.stringify({ts:Date.now()/1000,substeps:m.substeps,locomotion:m.locomotion,stepDistance:m.stepDistance,inputX:m.inputX,inputY:m.inputY,velocity:m.actualVelocity,position:m.playerPosition,renderPosition:m.renderPosition,renderAlpha:m.renderAlpha,animationFrame:m.animationFrame,animationRow:m.animationRow,animationMoving:m.animationMoving,animationPhaseCycles:m.animationPhaseCycles,cameraCenter:m.cameraCenter,cameraMode:m.cameraMode,animationState:m.animationState,speed:nav.getMoveSpeed(),cycle:b.worldView.playerAnimator.walkCycleDistancePx,footContact:m.footContact||null});})()`;
async function traceLoop(){while(traceOn){try{if(current)trace.push(JSON.parse(await ev(SAMPLE)));}catch{} await sleep(7);}}
const flush=()=>fs.writeFileSync(path.join(HERE,`${TAG}-manifest.json`),JSON.stringify(manifest,null,1));
on('Page.screencastFrame',async(p)=>{try{if(current){const file=`f-${String(seq++).padStart(5,'0')}.jpg`;fs.writeFileSync(path.join(current.dir,file),Buffer.from(p.data,'base64'));current.frames.push({file,ts:+p.metadata.timestamp.toFixed(5)});}}catch(e){manifest.errors.push(String(e));} try{await send('Page.screencastFrameAck',{sessionId:p.sessionId});}catch{}});
async function startTake(id,section,title,subtitle){const dir=path.join(RAW,id);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});seq=0;trace=[];const take={id,section,title,subtitle,dir,frames:[],events:[],trace:[]};current=take;await send('Page.startScreencast',{format:'jpeg',quality:93,maxWidth:1280,maxHeight:720,everyNthFrame:1});await sleep(160);return take;}
const mark=(label)=>{if(current)current.events.push({label,t:+(Date.now()/1000).toFixed(3)});};
async function endTake(){await sleep(150);const take=current;await send('Page.stopScreencast');await sleep(280);current=null;take.frames.sort((a,b)=>a.ts-b.ts);take.frameCount=take.frames.length;take.firstFrameTs=take.frames[0].ts;take.lastFrameTs=take.frames.at(-1).ts;const span=take.lastFrameTs-take.firstFrameTs;take.spanSeconds=+span.toFixed(3);take.avgFps=+((take.frameCount-1)/span).toFixed(2);take.durationSeconds=+(span+1/take.avgFps).toFixed(3);for(const e of take.events)e.tTake=+(e.t-take.firstFrameTs).toFixed(3);take.trace=trace.slice();delete take.dir;manifest.takes.push(take);flush();console.log(JSON.stringify({id:take.id,frames:take.frameCount,dur:take.durationSeconds,fps:take.avgFps,trace:take.trace.length,speed:take.trace.at(-1)?.speed,cycle:take.trace.at(-1)?.cycle,cam:take.trace.at(-1)?.cameraMode}));return take;}
const teleport=async(x,y)=>{await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('right');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'right',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});b.cameraController.panByScreen(0,0);return 'ok';})()`);await sleep(170);};
const freezeCam=async()=>ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return 'frozen';})()`);
const setCal=async(speed,cycle)=>JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');b.runtime.navigation.motionTuning.maxSpeedPxPerSecond=${speed};b.worldView.playerAnimator.walkCycleDistancePx=${cycle};return JSON.stringify({speed:b.runtime.navigation.getMoveSpeed(),cycle:b.worldView.playerAnimator.walkCycleDistancePx});})()`));
async function hidePreviewToolbar(){return ev(`(()=>{let n=0;for(const el of document.querySelectorAll('.toolbar')){el.style.display='none';n++;}return 'hidden:'+n;})()`);}
async function enterStreet(){await send('Page.navigate',{url:'http://127.0.0.1:7456/?gaitv3='+TAG+'-'+Date.now()});await sleep(5200);await hidePreviewToolbar();await startNewGame(h);await sleep(900);await pressKey('KeyE','e',69,1500);await sleep(700);await hidePreviewToolbar();}
try{
 await enterStreet(); traceOn=true; traceLoop(); await teleport(900,720); await freezeCam();
 // warmup 1.0s
 await setCal(64,32); await down(['KeyD']); await sleep(1000); await up(['KeyD']); await sleep(450); await teleport(900,720); await sleep(250);
 await setCal(64,32); await startTake('01-v3-right-A',1,'修正版 A 方案 · 连续右移（64px/s · C=32px · 4步/秒 · 16fps 步态）','固定镜头（诊断冻结）· 真实键盘右 3.0s→松开 0.35s · 局部特写为同源 H5 帧 ×2.7'); await sleep(180); mark('D down'); await down(['KeyD']); await sleep(3000); mark('D up'); await up(['KeyD']); await sleep(350); await endTake();
 await teleport(900,720); await setCal(64,32); await hidePreviewToolbar(); await startTake('02-v3-start-stop-reverse',2,'修正版 A 方案 · 起步 / 停止 / 镜像反向（左向=prototype-mirror）','固定镜头（诊断冻结）· 右0.7s→停0.35s→右0.45s→反向左1.1s→停0.4s'); await sleep(180); mark('D down 0.7s'); await down(['KeyD']); await sleep(700); mark('D up → stop 0.35s'); await up(['KeyD']); await sleep(350); mark('D down 0.45s'); await down(['KeyD']); await sleep(450); mark('reverse: D up + A down'); await up(['KeyD']); await down(['KeyA']); await sleep(1100); mark('A up → stop 0.4s'); await up(['KeyA']); await sleep(400); await endTake();
 traceOn=false;
 // 03 正常游戏镜头：重新加载、不冻结相机、仅正常游戏画面
 await enterStreet(); await setCal(64,32); await teleport(900,720); await hidePreviewToolbar(); await sleep(300); traceOn=true; traceLoop();
 await startTake('03-v3-normal-camera',3,'修正版 A 方案 · 正常游戏镜头连续右移（无调试标记）','不冻结相机、无 PiP/文字叠加；真实键盘右 3.6s→松开0.3s'); await sleep(180); mark('D down'); await down(['KeyD']); await sleep(3600); mark('D up'); await up(['KeyD']); await sleep(300); await endTake(); traceOn=false;
 await setCal(192,64); manifest.finishedAt=new Date().toISOString(); manifest.ok=manifest.errors.length===0; flush(); console.log('DONE',TAG,manifest.takes.length,'errors',manifest.errors.length,'errs',h.errs.slice(0,5));
}catch(e){traceOn=false;manifest.errors.push('FATAL '+String(e?.stack||e));console.error('FATAL',e?.stack||e);flush();}
try{if(current){await send('Page.stopScreencast').catch(()=>{});current=null;}}catch{} h.close(); process.exit(0);
