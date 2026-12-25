import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9440), width: 1280, height: 720, shotsDir: path.resolve(HERE, '../shots') });
const { ev, send, on, sleep, shot, key } = h;
await send('Page.navigate', { url: 'http://127.0.0.1:7456/?cmp=' + Date.now() }); await sleep(5200);
await startNewGame(h); await sleep(800);
// Stock via the same ShopUiController paths as buttons so customers actually browse/buy.
const stock = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const ui=b.shopUi;const items=rt.config.getItems();const shelfFor=(c)=>c==='category_snacks'?'shop_shelf_snacks':c==='category_stationery'?'shop_shelf_stationery':'shop_shelf_daily';for(const it of items){ui.openPurchase('supplier_market');ui.selectPurchaseItem(it.id);ui.setPurchaseQuantity(it.id,10);ui.submitPurchase();ui.closeModal();ui.openShelf(shelfFor(it.categoryId));ui.selectShelfItem(it.id);ui.setShelfQuantity(10);ui.restockSelected();ui.closeModal();}return JSON.stringify({stock:rt.economy.getTotalInventoryQuantity()});})()`));
console.log('stock', JSON.stringify(stock));
const state = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const p=b.getPlayerMotionDebugState();const cs=rt.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,orderId:c.orderId,pos:rt.customerSimulation.getCustomerLocation(c.id)}));return JSON.stringify({p,cs,time:rt.session.getTime()});})()`));
let st=await state(); let waited=0; while(st.cs.length===0 && waited<45000){await sleep(1000); waited+=1000; st=await state();}
console.log('customers', waited, st.cs.length);
// Let customers walk into view, and move player up toward them (real keys).
await key('rawKeyDown','KeyW','w',87); await sleep(450); await key('keyUp','KeyW','w',87); await sleep(500);
const frames=[]; let seq=0; fs.rmSync(path.join(HERE,'screencast-compare-frames'),{recursive:true,force:true}); fs.mkdirSync(path.join(HERE,'screencast-compare-frames'),{recursive:true});
on('Page.screencastFrame', async (p) => { try { frames.push({ts:p.metadata.timestamp,file:`frame-${String(seq++).padStart(4,'0')}.jpg`}); fs.writeFileSync(path.join(HERE,'screencast-compare-frames',frames[frames.length-1].file),Buffer.from(p.data,'base64')); await send('Page.screencastFrameAck',{sessionId:p.sessionId}); } catch {} });
await send('Page.startScreencast',{format:'jpeg',quality:78,maxWidth:1280,maxHeight:720,everyNthFrame:1});
const samples=[];
const t0=Date.now();
await key('rawKeyDown','KeyD','d',68);
while(Date.now()-t0<650){ samples.push(await state()); await sleep(60); }
await key('keyUp','KeyD','d',68);
const t1=Date.now(); while(Date.now()-t1<500){ samples.push(await state()); await sleep(60); }
await shot('015e-player-vs-customers');
await send('Page.stopScreencast'); await sleep(300);
const summary={stock, customerCountAtCapture:st.cs.length, frames, samples};
fs.writeFileSync(path.join(HERE,'player-vs-customers-015e.json'),JSON.stringify(summary,null,1));
const mid=samples[Math.floor(samples.length/2)];
console.log(JSON.stringify({frames:frames.length,samples:samples.length,midPlayer:mid.p.playerPosition,midAnim:{state:mid.p.animationState,frame:mid.p.animationFrame,row:mid.p.animationRow},midCustomers:mid.cs.slice(0,3),firstP:samples[0].p.playerPosition,lastP:samples[samples.length-1].p.playerPosition}));
console.log('errs',h.errs.slice(0,4)); h.close(); process.exit(0);
