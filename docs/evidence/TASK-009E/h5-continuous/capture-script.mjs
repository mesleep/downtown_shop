// TASK-009E continuous H5 capture: real input + CDP screencast (10-20fps frames), player moves/turns/stops + autonomous customer walking.
import fs from 'node:fs';
import { connect, sleep } from '/tmp/cdp-lib.mjs';
const OUT='/tmp/anim-cast'; fs.rmSync(OUT,{recursive:true,force:true}); fs.mkdirSync(OUT,{recursive:true});
const {send,on,close}=await connect(9223,'127.0.0.1:7456'); await send('Page.enable'); await send('Page.reload',{ignoreCache:true}); await sleep(2600);
const ev = async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description||r.exceptionDetails.text||'').slice(0,1500)); return r.result.value;};
const clickText = async (text)=>{const j=await ev(`(()=>{const c=document.querySelector('canvas').getBoundingClientRect();const ls=cc.director.getScene().getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy&&l.string===${JSON.stringify(text)});const l=ls[0];if(!l)return null;const b=l.node.getComponent('cc.UITransform').getBoundingBoxToWorld();return JSON.stringify({x:c.x+(b.x+b.width/2)/1280*c.width,y:c.y+c.height-(b.y+b.height/2)/1280*c.width});})()`); if(!j) throw new Error('label missing '+text); const p=JSON.parse(j); await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y}); await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(70); await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(350);};
const dump=async()=>JSON.parse(await ev(`(()=>{const s=cc.director.getScene();const b=s?.getChildByName('Canvas')?.getComponent('GameBootstrap');const r=b?.runtime;const t=r?.session?.getTime?.();const sp=s?.getComponentsInChildren('cc.Sprite')||[];const p=sp.find(x=>x.node.name==='PlayerSprite')?.spriteFrame?.rect;const cust=sp.filter(x=>x.node.parent?.name?.startsWith('Customer_')).map(x=>({id:x.node.parent.name,r:{x:x.spriteFrame?.rect?.x,y:x.spriteFrame?.rect?.y},pos:x.node.parent.getPosition()}));return JSON.stringify({menu:!!b?.saveMenuView?.isOpen?.(),scene:s?.name,time:t,abs:t?(t.dayIndex*1440+t.minuteOfDay):null,paused:r?.session?.isPaused?.(),player:p?{col:Math.round(p.x/48),row:Math.round(p.y/72)}:null,active:r?.customerSimulation?.getActiveCustomers?.().map(c=>({id:c.id,type:c.archetypeId,st:c.status,pos:r.customerSimulation.getCustomerLocation(c.id)}))||[],cust});})()`));

// 1) Ensure deterministic fresh game in isolated test profile.
let st=await dump();
if (st.menu) {
  if (await ev(`(()=>{const s=cc.director.getScene();return s.getComponentsInChildren('cc.Label').some(l=>l.node.activeInHierarchy&&l.string==='开始新游戏');})()`)) {
    await clickText('开始新游戏'); await sleep(450);
    if ((await dump()).menu) { try{await clickText('确认开始新游戏');}catch(e){} await sleep(1200); }
  } else if (await ev(`(()=>{const s=cc.director.getScene();return s.getComponentsInChildren('cc.Label').some(l=>l.node.activeInHierarchy&&l.string==='继续游戏');})()`)) { await clickText('继续游戏'); await sleep(1500); }
}
st=await dump(); console.log('started', JSON.stringify({menu:st.menu,abs:st.abs,player:st.player,active:st.active.map(a=>a.st)}).slice(0,400));

// 2) Advance game minutes uniformly (service order identical to GameBootstrap) until >=2 active customers (or fallback 1 walking).
const adv = await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const r=b.getRuntimeForInspection();let steps=0;let fallback=null;for(let i=0;i<80;i++){r.session.advanceGameMinutes(1);const t=r.session.getTime();const abs=t.dayIndex*1440+t.minuteOfDay;r.worldEvents.advanceTo(abs);r.weather.advanceTo(abs);r.syncEventWeatherInfluences();r.customerSimulation.advanceTo(abs);r.consultationService.advanceTo(abs);r.employeeAutomation.advanceTo(abs);r.checkoutService.advanceTo(abs);r.operatingFinance.advanceTo(abs);steps++;const act=r.customerSimulation.getActiveCustomers();const walking=act.filter(c=>['walking_to_browse','walking_to_shelf','walking_to_queue','leaving'].includes(c.status));if(!fallback&&walking.length>=1)fallback={i,steps,abs,count:act.length};if(act.length>=2&&walking.length>=1&&steps>=1){return JSON.stringify({mode:'two-plus',steps,abs,active:act.map(c=>({id:c.id,type:c.archetypeId,st:c.status})),t:r.session.getTime()});}}return JSON.stringify({mode:'fallback',steps,abs:r.session.getTime().dayIndex*1440+r.session.getTime().minuteOfDay,fallback,active:r.customerSimulation.getActiveCustomers().map(c=>({id:c.id,type:c.archetypeId,st:c.status})),t:r.session.getTime()});})()`);
console.log('prep', adv);
await sleep(350); // let presentation start gliding toward latest logical points

// 3) Start screencast & real input timeline in parallel.
const frames=[]; let t0=Date.now();
on('Page.screencastFrame', async p=>{
  const ts=Date.now()-t0; const idx=String(frames.length).padStart(3,'0');
  fs.writeFileSync(`${OUT}/frame-${idx}.png`, Buffer.from(p.data,'base64'));
  frames.push({idx,ts,metaTs:p.metadata?.timestamp});
  try{await send('Page.screencastFrameAck',{sessionId:p.sessionId});}catch(e){}
});
await send('Page.enable');
await send('Page.startScreencast',{format:'png',maxWidth:1280,maxHeight:720,everyNthFrame:1});
const samples=[];
const poll=setInterval(async()=>{try{const s=await dump();samples.push({ts:Date.now()-t0,player:s.player,active:s.active.map(a=>({id:a.id,type:a.type,st:a.st})),cust:s.cust.map(c=>({id:c.id.replace('Customer_',''),col:Math.round((c.r.x||0)/48),row:Math.round((c.r.y||0)/72)}))});}catch(e){}},130);
async function down(code,key,vk){await send('Input.dispatchKeyEvent',{type:'rawKeyDown',code,key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});}
async function up(code,key,vk){await send('Input.dispatchKeyEvent',{type:'keyUp',code,key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});}
const tape=[];
async function mark(name){const st=await dump(); tape.push({t:Date.now()-t0,name,player:st.player,active:st.active.map(a=>({id:a.id,st:a.st})),cust:st.cust.map(c=>({id:c.id,row:c.r&&Math.round(c.r.y/72),col:c.r&&Math.round(c.r.x/48)}))});}
await sleep(300);
await mark('idle-before'); await down('KeyD','d',68); await sleep(780); await mark('D-right');
await down('KeyS','s',83); await sleep(430); await up('KeyD','d',68); await mark('D+S-diagonal');
await sleep(360); await mark('S-down'); await up('KeyS','s',83);
await sleep(560); await mark('stopped-idle');
await down('KeyA','a',65); await sleep(760); await mark('A-left'); await up('KeyA','a',65);
await sleep(520); await mark('stopped-idle-2');
await down('KeyW','w',87); await sleep(600); await mark('W-up'); await up('KeyW','w',87);
await sleep(450); await mark('final-idle');
await sleep(200);
clearInterval(poll); await send('Page.stopScreencast'); await sleep(250);
fs.writeFileSync(`${OUT}/frames.json`,JSON.stringify(frames,null,2));
fs.writeFileSync(`${OUT}/samples.json`,JSON.stringify(samples,null,2));
fs.writeFileSync(`${OUT}/tape.json`,JSON.stringify(tape,null,2));
const end=await dump();
console.log('capture done frames',frames.length,'spanMs',frames.at(-1)?.ts,'samples',samples.length);
console.log('tape',tape.map(x=>`${x.t}ms ${x.name}:${x.player?.col}:${x.player?.row}`).join(' | '));
console.log('end',JSON.stringify({abs:end.abs,player:end.player,active:end.active,cust:end.cust}).slice(0,600));
// runtime assertions for evidence log
const playerSeen=new Set(); let custCols=new Set(); let custRowsMoving=new Set();
for(const s of samples){ if(s.player) playerSeen.add(s.player.row); }
for(const s of samples){ for(const c of s.cust){ if(c.row!==0){custCols.add(c.id);custRowsMoving.add(c.row);} } }
console.log('observed player rows',[...playerSeen].sort(),'customer moving rows',[...custRowsMoving].sort(),'customers with walk rows',[...custCols]);
close(); process.exit(0);
