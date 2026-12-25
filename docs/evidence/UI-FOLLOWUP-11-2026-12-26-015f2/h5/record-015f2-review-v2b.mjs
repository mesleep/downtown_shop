/**
 * TASK-015F-2 v2B 复核 H5：正面 v2 + 背面 v2B + 右下 v2B + 右向 v3；四方向固定镜头 + 转向保相位 + 正常跟随镜头；带 2D contact 锚点/column/facing。
 * takes: 01-right 02-down 03-up 04-downright（固定镜头）；05-turns（右→下→右下→上→右→下，同相位保相位）；06-normal-camera（正常跟随镜头，右→下）
 * 用法：TAG=015f2-review-v2b CDP_PORT=9514 node record-015f2-review-v2b.mjs
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE=path.dirname(fileURLToPath(import.meta.url)); const EVID=path.resolve(HERE,'..'); const TAG=process.env.TAG||'015f2-review-v2b';
const ROOT=`/tmp/gaitvid/${TAG}`; const RAW=path.join(ROOT,'frames'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
fs.rmSync(ROOT,{recursive:true,force:true}); fs.mkdirSync(RAW,{recursive:true});
const manifest={tag:TAG,startedAt:new Date().toISOString(),note:'TASK-015F-2 v2B 复核 H5：正面 v2 / 背面 v2B(网格X修正+微抬2处) / 右下 v2B(X/Y修正) / 右 v3；4方向固定镜头+转向保相位+正常镜头；带2D contact(脚掌滚动锚点)+column+facing；64px/s C=32运行时override；生产默认192未改；待架构师015F-2正式审核',takes:[],errors:[]};
const h=await openTownHarness({port:Number(process.env.CDP_PORT||9512),width:1280,height:720,shotsDir:path.join(EVID,'shots')}); const {ev,send,on,key,pressKey}=h;
const KEY={KeyD:['d',68],KeyA:['a',65],KeyW:['w',87],KeyS:['s',83]}; const down=async(ks)=>{for(const c of ks){const [n,v]=KEY[c];await key('rawKeyDown',c,n,v);}}; const up=async(ks)=>{for(const c of ks){const [n,v]=KEY[c];await key('keyUp',c,n,v);}};
let current=null,seq=0,trace=[],traceOn=false;
const SAMPLE=`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const m=b.getPlayerMotionDebugState();const nav=b.runtime.navigation;return JSON.stringify({ts:Date.now()/1000,substeps:m.substeps,locomotion:m.locomotion,stepDistance:m.stepDistance,inputX:m.inputX,inputY:m.inputY,velocity:m.actualVelocity,position:m.playerPosition,renderPosition:m.renderPosition,renderAlpha:m.renderAlpha,animationFrame:m.animationFrame,animationRow:m.animationRow,animationMoving:m.animationMoving,animationPhaseCycles:m.animationPhaseCycles,animationColumn:m.animationColumn,cameraCenter:m.cameraCenter,cameraMode:m.cameraMode,animationState:m.animationState,speed:nav.getMoveSpeed(),cycle:b.worldView.playerAnimator.walkCycleDistancePx,footContact:m.footContact||null});})()`;
async function traceLoop(){while(traceOn){try{if(current)trace.push(JSON.parse(await ev(SAMPLE)));}catch{} await sleep(7);}}
const flush=()=>fs.writeFileSync(path.join(HERE,`${TAG}-manifest.json`),JSON.stringify(manifest,null,1));
on('Page.screencastFrame',async(p)=>{try{if(current){const file=`f-${String(seq++).padStart(5,'0')}.jpg`;fs.writeFileSync(path.join(current.dir,file),Buffer.from(p.data,'base64'));current.frames.push({file,ts:+p.metadata.timestamp.toFixed(5)});}}catch(e){manifest.errors.push(String(e));} try{await send('Page.screencastFrameAck',{sessionId:p.sessionId});}catch{}});
async function startTake(id,section,title,subtitle){const dir=path.join(RAW,id);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});seq=0;trace=[];const take={id,section,title,subtitle,dir,frames:[],events:[],trace:[]};current=take;await send('Page.startScreencast',{format:'jpeg',quality:93,maxWidth:1280,maxHeight:720,everyNthFrame:1});await sleep(160);return take;}
const mark=(label)=>{if(current)current.events.push({label,t:+(Date.now()/1000).toFixed(3)});};
async function endTake(){await sleep(150);const take=current;await send('Page.stopScreencast');await sleep(280);current=null;take.frames.sort((a,b)=>a.ts-b.ts);take.frameCount=take.frames.length;take.firstFrameTs=take.frames[0].ts;take.lastFrameTs=take.frames.at(-1).ts;const span=take.lastFrameTs-take.firstFrameTs;take.spanSeconds=+span.toFixed(3);take.avgFps=+((take.frameCount-1)/span).toFixed(2);take.durationSeconds=+(span+1/take.avgFps).toFixed(3);for(const e of take.events)e.tTake=+(e.t-take.firstFrameTs).toFixed(3);take.trace=trace.slice();delete take.dir;manifest.takes.push(take);flush();console.log(JSON.stringify({id:take.id,frames:take.frameCount,dur:take.durationSeconds,fps:take.avgFps,trace:take.trace.length}));return take;}
const teleport=async(x,y,facing='down')=>{await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:${x},y:${y}});nav.location.setFacing('${facing}');nav.resetPlayerMotion();b.worldView.updatePlayer({x:${x},y:${y}},'${facing}',0);b.cameraController.snapToPlayer(reg,{x:${x},y:${y}});b.cameraController.panByScreen(0,0);return 'ok';})()`);await sleep(170);};
const freezeCam=async()=>ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');if(!window.__origCamUpdate)window.__origCamUpdate=b.cameraController.update.bind(b.cameraController);b.cameraController.update=()=>undefined;return 'frozen';})()`);
const hidePreviewToolbar=async()=>ev(`(()=>{let n=0;for(const el of document.querySelectorAll('.toolbar')){el.style.display='none';n++;}return 'hidden:'+n;})()`);
const setCal=async(speed,cycle)=>JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');b.runtime.navigation.motionTuning.maxSpeedPxPerSecond=${speed};b.worldView.playerAnimator.walkCycleDistancePx=${cycle};return JSON.stringify({speed:b.runtime.navigation.getMoveSpeed(),cycle:b.worldView.playerAnimator.walkCycleDistancePx});})()`));
async function enterStreet(){await send('Page.navigate',{url:'http://127.0.0.1:7456/?gaitf2diag='+TAG+'-'+Date.now()});await sleep(5200);await hidePreviewToolbar();await startNewGame(h);await sleep(900);await pressKey('KeyE','e',69,1500);await sleep(700);await hidePreviewToolbar();}
const dirs=[['01-right',1,'右向 →（v3 已通过，冻结）',['KeyD'],1500,'right'],['02-down',2,'正面 ↓（v2 局部重绘，架构师保留）',['KeyS'],1500,'down'],['03-up',3,'背面 ↑（v2B 独立重绘）',['KeyW'],1000,'up'],['04-downright',4,'右下斜向 ↘（v2B 独立重绘）',['KeyD','KeyS'],1500,'downright']];
try{
 await enterStreet(); traceOn=true; traceLoop(); await teleport(900,720); await freezeCam(); await setCal(64,32);
 // warmup
 await down(['KeyD']); await sleep(700); await up(['KeyD']); await sleep(450); await teleport(900,720); await sleep(250);
 for(const [id,sec,title,ks,ms] of dirs){await teleport(900,720,'down'); await setCal(64,32); await startTake(id,sec,title,'固定镜头 · 64px/s · C=32px · 四方向 v2B 复核（带2D脚掌滚动锚点）· 015F-2 送审'); await sleep(180); mark('keys '+ks.join('+')); await down(ks); await sleep(ms); mark('release'); await up(ks); await sleep(350); await endTake();}
 // turns: right -> down -> down_right -> up -> right -> down
 await teleport(900,720,'down'); await setCal(64,32); await startTake('05-turns',5,'方向切换保相位诊断（右→下→右下→上→右→下）','固定镜头 · 64px/s · C=32px · 右→下→右下→上→右→下 · 验证只换列不重置相位/不闪 idle（015F-2送审）'); await sleep(180); let prev=[]; const seq=[[['KeyD'],'right'],[['KeyS'],'down'],[['KeyD','KeyS'],'downright'],[['KeyW'],'up'],[['KeyD'],'right'],[['KeyS'],'down']];
 for(const [ks,nm] of seq){mark('to '+nm); if(prev.length) await up(prev.filter(k=>!ks.includes(k))); await down(ks.filter(k=>!prev.includes(k))); prev=ks; await sleep(360);} mark('release'); await up(prev); await sleep(400); await endTake();
 traceOn=false;
 // normal camera: reload, no freeze, move right then down
 await enterStreet(); await setCal(64,32); await teleport(900,720,'down'); await hidePreviewToolbar(); await sleep(300); traceOn=true; traceLoop();
 await startTake('06-normal-camera',6,'正常游戏镜头（跟随）· 右1.4s→下1.4s','正常游戏镜头跟随 · 无调试叠加 · 64px/s · C=32px · 右1.4s→下1.4s（015F-2送审）'); await sleep(180); mark('D down'); await down(['KeyD']); await sleep(1400); mark('D up + S down'); await up(['KeyD']); await down(['KeyS']); await sleep(1400); mark('S up'); await up(['KeyS']); await sleep(350); await endTake(); traceOn=false;
 await setCal(192,64); manifest.finishedAt=new Date().toISOString(); manifest.ok=manifest.errors.length===0; flush(); console.log('DONE',TAG,manifest.takes.length,'errors',manifest.errors.length,'errs',h.errs.slice(0,5));
}catch(e){traceOn=false;manifest.errors.push('FATAL '+String(e?.stack||e));console.error('FATAL',e?.stack||e);flush();}
try{if(current){await send('Page.stopScreencast').catch(()=>{});current=null;}}catch{} h.close(); process.exit(0);
