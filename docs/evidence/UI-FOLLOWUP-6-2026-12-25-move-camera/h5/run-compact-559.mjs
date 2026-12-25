import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9399), width: 1280, height: 559, shotsDir: path.resolve(HERE, '../shots') });
const { ev, send, sleep, shot, clickNode } = h;
await send('Page.navigate', { url: 'http://127.0.0.1:7456/?c559=' + Date.now() }); await sleep(5200);
await startNewGame(h); await sleep(900);
const info = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({op:b.getShopOperationDebugState(),cam:b.getCameraDebugState(),vp:b.getViewportSize(),statusPos:b.debugView.statusLabel?.node?.position,statusStr:b.debugView.statusLabel?.string,editor:b.exteriorEditor?.getDebugState?.()??null});})()`));
const log=[]; const note=(stage,extra={})=>{const r={stage,...extra};log.push(r);console.log(JSON.stringify(r).slice(0,1000));};
note('559-initial',await info()); await shot('015e-04-559-open');
await clickNode('Status',600); note('559-menu', await info()); await shot('015e-05-559-menu');
await clickNode('Button_打烊后装修',700);
let st=await info(); let t0=Date.now(); while(!st.op.editorOpen && Date.now()-t0<8000){await sleep(300); st=await info();}
note('559-editor', {elapsed:Date.now()-t0,...st}); await shot('015e-06-559-editor');
const pan=await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');return JSON.stringify({panel:b.exteriorEditor?.getDebugState?.().panelRect, viewport:b.getViewportSize(), canvas:cc.view.getVisibleSize()});})()`);
console.log('panel',pan);
if (st.op.editorMode!=='interior') { await clickNode('EditorTabInterior',500).catch(e=>console.log('tab click err',e.message)); }
await clickNode('InteriorMoveCamera',400).catch(e=>console.log('hand click err',e.message));
await send('Input.dispatchMouseEvent',{type:'mousePressed',x:250,y:300,button:'left',clickCount:1}); await sleep(40);
for(let i=1;i<=8;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:250+i*12,y:300+i*2,button:'left',buttons:1}); await sleep(25);}
await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:346,y:316,button:'left',clickCount:1}); await sleep(400);
note('559-hand-pan',await info()); await shot('015e-07-559-hand');
fs.writeFileSync(path.join(HERE,'compact-559-015e.json'),JSON.stringify(log,null,1));
console.log('errs',h.errs.slice(0,4)); h.close(); process.exit(0);
