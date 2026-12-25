/** TASK-015F-3 纯净正常游戏录像：真实 H5 帧直接编码；无调试标记、无PiP、无字幕/信息卡/进度条覆盖层；仅隐藏预览工具栏；正常游戏HUD保留。
 * 内容：老街起步→八方向绕行→停止→反向→停止→再起步；约18s；正常跟随镜头。 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE=path.dirname(fileURLToPath(import.meta.url)); const EVID=path.resolve(HERE,'..'); const TAG=process.env.TAG||'015f3-pure-temp'; const ROOT=`/tmp/gaitvid/${TAG}`; const RAW=path.join(ROOT,'frames'); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
fs.rmSync(ROOT,{recursive:true,force:true}); fs.mkdirSync(RAW,{recursive:true});
const manifest={tag:TAG,startedAt:new Date().toISOString(),note:'015F-3 纯净正常游戏录像：无调试标记/无PiP/无说明覆盖层；仅隐藏预览.toolbar；正常HUD保留；真实键盘；正常跟随镜头；64px/s C=32（运行时override）',takes:[],errors:[]}; const h=await openTownHarness({port:Number(process.env.CDP_PORT||9517),width:1280,height:720,shotsDir:path.join(EVID,'shots')}); const {ev,send,on,key,pressKey}=h;
const KEY={KeyD:['d',68],KeyA:['a',65],KeyW:['w',87],KeyS:['s',83]}; const down=async ks=>{for(const k of ks){const [n,v]=KEY[k]; await key('rawKeyDown',k,n,v);}}; const up=async ks=>{for(const k of ks){const [n,v]=KEY[k]; await key('keyUp',k,n,v);}};
async function setKeys(cur,next){for(const k of cur)if(!next.includes(k))await up([k]); for(const k of next)if(!cur.includes(k))await down([k]); return next.slice();}
const hide=()=>ev(`(()=>{let n=0;for(const el of document.querySelectorAll('.toolbar')){el.style.display='none';n++;}return n;})()`);
try{
 await send('Page.navigate',{url:'http://127.0.0.1:7456/?gaitf3pure='+Date.now()}); await sleep(5200); await hide(); await startNewGame(h); await sleep(900); await hide();
 // 新局在店内；经真实门(shop_to_street)走出到老街（与正常玩家按E出店一致），再静默置于老街主街起点（仅设位置/朝向；不加镜头冻结/调试标记）。
 await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');void b.sceneTransitionController.transitionToExit('shop_to_street');return 'exit-shop';})()`); await sleep(4200); await hide();
 // 正常开局后静默置于老街主街起点（仅设位置/朝向；不加热点、不加镜头冻结）
 await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');b.runtime.navigation.motionTuning.maxSpeedPxPerSecond=64;b.worldView.playerAnimator.walkCycleDistancePx=32;const nav=b.runtime.navigation;const reg=nav.getCurrentRegion();nav.location.setPosition({x:900,y:720});nav.location.setFacing('right');nav.resetPlayerMotion();b.worldView.updatePlayer({x:900,y:720},'right',0);b.cameraController.snapToPlayer(reg,{x:900,y:720});return 'ok';})()`); await sleep(500); await hide();
 const dir=path.join(RAW,'pure'); fs.mkdirSync(dir,{recursive:true}); let seq=0; const frames=[]; let collecting=true;
 on('Page.screencastFrame',async(p)=>{try{if(collecting){const file=`f-${String(seq++).padStart(5,'0')}.jpg`;fs.writeFileSync(path.join(dir,file),Buffer.from(p.data,'base64'));frames.push({file,ts:+p.metadata.timestamp.toFixed(5)});}}catch(e){manifest.errors.push(String(e));}try{await send('Page.screencastFrameAck',{sessionId:p.sessionId});}catch{}});
 await send('Page.startScreencast',{format:'jpeg',quality:94,maxWidth:1280,maxHeight:720,everyNthFrame:1}); await sleep(250);
 const seq2=[[['KeyD'],'right',1000],[['KeyW','KeyD'],'up_right',850],[['KeyW'],'up',850],[['KeyW','KeyA'],'up_left',850],[['KeyA'],'left',1000],[['KeyS','KeyA'],'down_left',850],[['KeyS'],'down',850],[['KeyS','KeyD'],'down_right',850],[['KeyD'],'right',850],[[],'stop',950],[['KeyA'],'left',900],[[],'stop',900],[['KeyD'],'right',900],[['KeyW'],'up',900],[['KeyS'],'down',900],[[],'stop',900]]; let prev=[];
 for(const [ks,nm,ms] of seq2){prev=await setKeys(prev,ks); await sleep(ms);} await up(prev); await sleep(700); collecting=false; await send('Page.stopScreencast'); await sleep(300);
 frames.sort((a,b)=>a.ts-b.ts); const span=frames.at(-1).ts-frames[0].ts; manifest.take={frames:frames.length,spanSeconds:+span.toFixed(3),avgFps:+((frames.length-1)/span).toFixed(2),durationSeconds:+(span+1/((frames.length-1)/span)).toFixed(3),firstFrameTs:frames[0].ts,lastFrameTs:frames.at(-1).ts}; manifest.finishedAt=new Date().toISOString(); manifest.ok=manifest.errors.length===0; fs.writeFileSync(path.join(HERE,`${TAG}-manifest.json`),JSON.stringify(manifest,null,1)); console.log('PURE',JSON.stringify(manifest.take));
}catch(e){manifest.errors.push(String(e?.stack||e));console.error('FATAL',e?.stack||e);fs.writeFileSync(path.join(HERE,`${TAG}-manifest.json`),JSON.stringify(manifest,null,1));}
try{await send('Page.stopScreencast').catch(()=>{});}catch{} h.close(); process.exit(0);
