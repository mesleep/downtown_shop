import fs from 'node:fs'; import {connect,sleep} from '/tmp/cdp-lib.mjs';
const DIR='/tmp/h5-2360'; const {send,on,close}=await connect(9223,'127.0.0.1:7456'); await send('Runtime.enable'); await send('Page.enable'); let errs=[]; on('Runtime.exceptionThrown',p=>errs.push((p.exceptionDetails?.exception?.description||p.exceptionDetails?.text||'').slice(0,500))); await send('Emulation.clearDeviceMetricsOverride'); await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false}); await send('Page.navigate',{url:'http://127.0.0.1:7456/'}); await sleep(4300); await send('Page.bringToFront'); await sleep(350);
const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description||r.exceptionDetails.text||'').slice(0,1500)); return r.result.value;};
const shot=async(name)=>{const r=await send('Runtime.evaluate',{expression:`(()=>{const c=document.querySelector('canvas').getBoundingClientRect();return JSON.stringify({x:c.x,y:c.y,w:c.width,h:c.height});})()`,returnByValue:true});const rect=JSON.parse(r.result.value);const res=await send('Page.captureScreenshot',{format:'png',clip:{x:rect.x,y:rect.y,width:rect.w,height:rect.h,scale:1}});fs.writeFileSync(`${DIR}/${name}.png`,Buffer.from(res.data,'base64'));console.log('shot',name);};
const clickLabel=async(text,wait=520)=>{const q=JSON.stringify(text);const j=await ev(`(()=>{const s=cc.director.getScene();const c=document.querySelector('canvas').getBoundingClientRect();const vs=cc.view.getVisibleSize();const W=vs.width,H=vs.height;const ls=s.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy&&l.string===${q});if(!ls.length)return null;const l=ls[0];const b=l.node.getComponent('cc.UITransform').getBoundingBoxToWorld();const wy=b.y+b.height/2;return JSON.stringify({x:c.x+(b.x+b.width/2)*(c.width/W),y:c.y+c.height-wy*(c.height/H)});})()`); if(!j) throw new Error('missing label '+text); const p=JSON.parse(j); await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y}); await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(70); await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(wait);};
const clickUI=async(uiX,uiY,wait=350)=>{const m=JSON.parse(await ev(`(()=>{const c=document.querySelector('canvas').getBoundingClientRect();const v=cc.view.getVisibleSize();return JSON.stringify({x:c.x+${uiX}/v.width*c.width,y:c.y+c.height-${uiY}/v.height*c.height});})()`)); await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:m.x,y:m.y}); await send('Input.dispatchMouseEvent',{type:'mousePressed',x:m.x,y:m.y,button:'left',clickCount:1}); await sleep(65); await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:m.x,y:m.y,button:'left',clickCount:1}); await sleep(wait);};
const pressEsc=async()=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code:'Escape',key:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27}); await send('Input.dispatchKeyEvent',{type:'keyUp',code:'Escape',key:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27}); await sleep(300);};
const getState=async()=>JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const view=b.customerIntentView;const vp=b.getViewportSize();const cards=b.selectedIntentCustomerId;const labels=view?view.root.activeInHierarchy?view.root.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string):[]:[];const customers=rt?rt.customerSimulation.getActiveCustomers().map(c=>{const f=b.customerWorldView.getCustomerVisualScreenPosition(c.id,vp);return {id:c.id,st:c.status,orderId:c.orderId,x:f?f.x:null,y:f?f.y:null};}):[];return JSON.stringify({time:rt?.session.getTime(),paused:rt?.session.isPaused(),selected:b.selectedIntentCustomerId,cardOpen:view?.isOpen,cardRect:view?.getCardRect(),labels,hintActive:view?.root.getChildByName('CustomerIntentHint')?.active,hintShown:view?.hasShownHint,shopOpen:b.shopUi?.isOpen(),menuOpen:b.saveMenuView?.isOpen(),player:b.runtime?.navigation.getLocationSnapshot().position,customers,vp});})()`));
// start new game
for(let a=0;a<4;a++){try{await clickLabel('开始新游戏',900);}catch(e){console.log('start err',String(e).slice(0,80));} const has=JSON.parse(await ev(`JSON.stringify(cc.director.getScene()?.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).map(l=>l.string).includes('确认开始新游戏'))`)); if(has){await clickLabel('确认开始新游戏',1700);break;}}
for(let i=0;i<40;i++){if(JSON.parse(await ev(`JSON.stringify(!!cc.director.getScene()?.getChildByName('Canvas')?.getComponent('GameBootstrap')?.runtime)`)))break; await sleep(200);}
// advance to 08:43 customers
console.log('prep',await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const r=b.runtime;for(let i=0;i<43;i++){r.session.advanceRealTime(625);const t=r.session.getTime();const abs=t.dayIndex*1440+t.minuteOfDay;r.worldEvents.advanceTo(abs);r.weather.advanceTo(abs);r.syncEventWeatherInfluences();r.customerSimulation.advanceTo(abs);r.consultationService.advanceTo(abs);r.employeeAutomation.advanceTo(abs);r.checkoutService.advanceTo(abs);r.operatingFinance.advanceTo(abs);}return JSON.stringify({time:r.session.getTime(),customers:r.customerSimulation.getActiveCustomers().map(c=>({id:c.id,st:c.status}))});})()`));
// wait ~450ms so hint appears while customers visible
await sleep(450);
let st=await getState(); console.log('hint-state',JSON.stringify({time:st.time,cardOpen:st.cardOpen,hintActive:st.hintActive,hintShown:st.hintShown,customers:st.customers}));
await shot('009k-01-first-intent-hint');
// wait remaining hint time to let customers walk into map; snapshot
await sleep(1700);
st=await getState(); console.log('before-click',JSON.stringify({time:st.time,customers:st.customers,hintActive:st.hintActive}));
// choose a non-leaving customer with status walking_to_browse/browsing else first
let target=st.customers.find(c=>c.st!=='leaving')||st.customers[0]; console.log('target',target.id,target.st,target.x,target.y);
let time0=await ev(`(()=>{const r=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap').runtime;return JSON.stringify({t:r.session.getTime(),abs:r.session.getTime().dayIndex*1440+r.session.getTime().minuteOfDay});})()`);
await clickUI(target.x,target.y+36,320);
st=await getState(); console.log('after-body-click',JSON.stringify({selected:st.selected,cardOpen:st.cardOpen,cardRect:st.cardRect,labels:st.labels,hintActive:st.hintActive,shopOpen:st.shopOpen,menuOpen:st.menuOpen,player:st.player}));
await shot('009k-02-intent-card-body-click');
// card follows moving customer
const rect1=st.cardRect; await sleep(520); st=await getState(); const rect2=st.cardRect; console.log('follow',JSON.stringify({r1:rect1&&{l:rect1.left,b:rect1.bottom},r2:rect2&&{l:rect2.left,b:rect2.bottom},selected:st.selected,cardOpen:st.cardOpen,time:st.time,player:st.player}));
// click same customer again → close (recompute foot)
st=await getState(); target=st.customers.find(c=>c.id===st.selected)||st.customers[0]; await clickUI(target.x,target.y+36,300); st=await getState(); console.log('same-click-close',JSON.stringify({selected:st.selected,cardOpen:st.cardOpen}));
// click head icon → open
st=await getState(); target=st.customers.find(c=>c.st!=='leaving')||st.customers[0]; await clickUI(target.x,target.y+86,300); st=await getState(); console.log('icon-click',JSON.stringify({selected:st.selected,cardOpen:st.cardOpen,labels:st.labels}));
await shot('009k-03-intent-card-icon-click');
// click another customer → switch if available
const other=st.customers.find(c=>c.id!==st.selected); if(other){await clickUI(other.x,other.y+36,300); st=await getState(); console.log('switch',JSON.stringify({wanted:other.id,selected:st.selected,cardOpen:st.cardOpen,labels:st.labels})); await shot('009k-04-intent-card-switched');}
// click blank → close
await clickUI(1120,250,300); st=await getState(); console.log('blank-close',JSON.stringify({selected:st.selected,cardOpen:st.cardOpen}));
// Esc close
st=await getState(); target=st.customers.find(c=>c.st!=='leaving')||st.customers[0]; await clickUI(target.x,target.y+86,280); st=await getState(); const openBeforeEsc=st.cardOpen; await pressEsc(); st=await getState(); console.log('esc-close',JSON.stringify({openBeforeEsc,selected:st.selected,cardOpen:st.cardOpen}));
// hit edges: refresh target; +23 opens, close, +25 outside closes; icon top +107 opens; +109 outside
st=await getState(); target=st.customers.find(c=>c.st!=='leaving')||st.customers[0];
await clickUI(target.x+23,target.y+86,260); let h1=await getState(); console.log('edge+23',JSON.stringify({hit:h1.selected,expected:target.id,open:h1.cardOpen}));
if(h1.cardOpen){await clickUI(target.x,target.y+36,260); const s2=await getState(); if(s2.cardOpen){await pressEsc();}}
st=await getState(); target=st.customers.find(c=>c.st!=='leaving')||st.customers[0];
await clickUI(target.x+25,target.y+86,260); let h2=await getState(); console.log('edge+25',JSON.stringify({selected:h2.selected,open:h2.cardOpen})); if(h2.cardOpen){await pressEsc();}
st=await getState(); target=st.customers.find(c=>c.st!=='leaving')||st.customers[0];
await clickUI(target.x,target.y+107,260); let h3=await getState(); console.log('edge+107',JSON.stringify({hit:h3.selected,expected:target.id,open:h3.cardOpen})); if(h3.cardOpen){await pressEsc();}
st=await getState(); target=st.customers.find(c=>c.st!=='leaving')||st.customers[0];
await clickUI(target.x,target.y+109,260); let h4=await getState(); console.log('edge+109',JSON.stringify({selected:h4.selected,open:h4.cardOpen})); if(h4.cardOpen){await pressEsc();}
// first-time hint not repeated
st=await getState(); console.log('hint-final',JSON.stringify({hintActive:st.hintActive,hintShown:st.hintShown,cardOpen:st.cardOpen}));
// HUD debug menu event studio entry
await ev(`window.__openCalls=[];window.__origOpen=window.open;window.open=function(u,t){window.__openCalls.push(u);return {opener:'x'};};true`);
try{await clickLabel('调试 ▾',400);}catch(e){try{await clickLabel('调试 ▴',400);}catch(e2){console.log('debug btn miss',String(e2).slice(0,80));}}
const dbg=await ev(`(()=>{const s=cc.director.getScene();const e=s.getComponentsInChildren('cc.Label').find(l=>l.node.activeInHierarchy&&l.string==='事件工坊');const b=s.getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({eventBtn:!!e,debugExpanded:b.debugView?.isDebugExpanded(),label:e?.node.position});})()`); console.log('hud-debug',dbg);
if(JSON.parse(dbg).eventBtn){await clickLabel('事件工坊',350); console.log('hud-open-calls',await ev(`JSON.stringify(window.__openCalls)`)); await shot('009m-02-hud-debug-event-studio');}
await ev(`window.open=window.__origOpen;true`);
console.log('errs',errs.length,JSON.stringify(errs.slice(0,5)));
fs.writeFileSync(`${DIR}/009k-intent-log.json`,JSON.stringify({errs},null,2));
close(); process.exit(0);
