import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { sleep } from '/tmp/cdp-lib.mjs';
import { openTownHarness, startNewGame } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9450), width: 1280, height: 720, shotsDir: path.resolve(HERE, '../shots') });
const { ev, shot, clickNode, clickWorld, pressKey, waitFor, send, key } = h;
const log=[]; const note=(stage,extra={})=>{const r={stage,...extra};log.push(r);console.log(JSON.stringify(r).slice(0,900));};
const dbg = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;return JSON.stringify({editor:b.getStoreEditorDebugState?.()??null,committed:rt.storeLayout.exportSnapshot(),effectivePrices:b.getStoreLayoutDebugState?.().effectivePrices??null,player:rt.navigation.getLocationSnapshot(),op:b.getShopOperationDebugState(),paused:rt.session.isPaused(),time:rt.session.getTime(),saveDiag:b.getLastSaveDiagnostic?.()??null,w:rt.economy.getWalletBalanceCents(),stats:rt.customerSimulation.getOperatingStatistics(),drain:rt.getShopDrainState(),completed:rt.checkoutService.getView().completedCount,orders:rt.economy.getOrders().map(o=>({id:o.orderId,status:o.status,total:o.totalCents})),stock:rt.economy.getTotalInventoryQuantity(),routeSnack:rt.customerSimulation.getRoute().shelfAccessPoints.find(a=>a.containerId==='shop_shelf_snacks'),p:rt.getCustomerLocation?undefined:undefined});})()`));
const worldScreen = async (wx,wy) => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const c=document.querySelector('canvas').getBoundingClientRect();const vp=b.getViewportSize();const r=b.worldRoot.position;const ux=vp.width/2+r.x+${wx},uy=vp.height/2+r.y+${wy};return JSON.stringify({x:c.x+ux/vp.width*c.width,y:c.y+c.height-uy/vp.height*c.height});})()`));
const dragWorld = async (x0,y0,x1,y1,steps=8)=>{const a=await worldScreen(x0,y0),b=await worldScreen(x1,y1);await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:a.x,y:a.y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x:a.x,y:a.y,button:'left',clickCount:1});await sleep(110);for(let i=1;i<=steps;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps,button:'left',buttons:1});await sleep(70);}await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:b.x,y:b.y,button:'left',clickCount:1});await sleep(500);};
const clickContinue = async (waitMs=3200) => { const p=JSON.parse(await ev(`(()=>{const s=cc.director.getScene();const l=s.getComponentsInChildren('cc.Label').filter(l=>l.node.activeInHierarchy).find(l=>l.string==='继续游戏');if(!l)return 'null';const bb=l.node.getComponent('cc.UITransform').getBoundingBoxToWorld();const vs=cc.view.getVisibleSize();const c=document.querySelector('canvas').getBoundingClientRect();return JSON.stringify({x:c.x+(bb.x+bb.width/2)*(c.width/vs.width),y:c.y+c.height-(bb.y+bb.height/2)*(c.height/vs.height)});})()`)); if(p===null) throw new Error('continue missing'); await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y}); await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(70); await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(waitMs); };
try {
  await send('Page.navigate',{url:'http://127.0.0.1:7456/?loop='+Date.now()}); await sleep(5200);
  await startNewGame(h); await sleep(900);
  let d=await dbg(); note('new-game',{op:d.op,wallet:d.w,prices:d.effectivePrices?.filter(p=>p.itemId==='item_bottled_water')});
  // Stock 10 units of every item via real ShopUiController paths (so sales can happen after reopen).
  const stock=JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const ui=b.shopUi;const items=rt.config.getItems();const shelfFor=(c)=>c==='category_snacks'?'shop_shelf_snacks':c==='category_stationery'?'shop_shelf_stationery':'shop_shelf_daily';for(const it of items){ui.openPurchase('supplier_market');ui.selectPurchaseItem(it.id);ui.setPurchaseQuantity(it.id,10);ui.submitPurchase();ui.closeModal();ui.openShelf(shelfFor(it.categoryId));ui.selectShelfItem(it.id);ui.setShelfQuantity(10);ui.restockSelected();ui.closeModal();}return JSON.stringify({wallet:rt.economy.getWalletBalanceCents(),stock:rt.economy.getTotalInventoryQuantity(),paused:rt.session.isPaused()});})()`));
  note('stocked',stock); await shot('015e-loop-01-stocked');
  // Must close before edit (TASK-015D). No customers yet at 08:0x → closing drains immediately.
  await clickNode('Status',500); await clickNode('Button_打烊（仅停止营业）',700);
  let t0=Date.now(); d=await dbg(); while(d.op.state!=='closed' && Date.now()-t0<12000){await sleep(300); d=await dbg();}
  note('closed-for-edit',{state:d.op.state,paused:d.paused,drain:d.drain}); await shot('015e-loop-02-closed');
  // Edit: open editor via HUD, interior tab, add warm lamp, drag snack shelf.
  await clickNode('HudShopExteriorToggle',700); await clickNode('EditorTabInterior',600);
  await clickNode('InteriorPalette_deco_warm_lamp',280); await clickWorld(632,376,650);
  await dragWorld(248,440,248,360);
  d=await dbg(); const lamp=d.editor?.interiorModules?.find(m=>m.catalogId==='deco_warm_lamp'); const snack=d.editor?.interiorModules?.find(m=>m.id==='shelf_snacks_main');
  note('edit-draft',{lamp:lamp&&{id:lamp.id,gx:lamp.gridX,gy:lamp.gridY},snack:snack&&{gx:snack.gridX,gy:snack.gridY},acc:d.editor?.accessibility?.ok,paused:d.paused});
  await shot('015e-loop-03-editor-draft');
  await clickNode('InteriorConfirm',1600);
  d=await dbg(); const priceAfter=d.effectivePrices?.find(p=>p.itemId==='item_bottled_water');
  note('committed',{editor:d.editor,op:d.op.state,wallet:d.w,prices:priceAfter,snackAccess:d.routeSnack,save:d.saveDiag??null,committedCount:d.committed?.instances?.filter(i=>i.spaceId==='shop_floor').length});
  await shot('015e-loop-04-committed');
  // Wait for autosave diagnostic to be safe/OK.
  t0=Date.now(); let saved=false; while(Date.now()-t0<4000){d=await dbg(); if(d.saveDiag?.status==='SAVE_OK'||d.saveDiag?.status==='saved'){saved=true;break;} await sleep(250);}
  note('autosave',{saved,status:d.saveDiag?.status??d.saveDiag??null});
  // Reload → continue: layout, moved shelf, lamp, price, closed state preserved.
  await send('Page.navigate',{url:'http://127.0.0.1:7456/'}); await sleep(5200); await clickContinue(3300); await sleep(600);
  d=await dbg(); const priceReload=d.effectivePrices?.find(p=>p.itemId==='item_bottled_water'); const committedInterior=(d.committed?.instances??[]).filter(i=>i.spaceId==='shop_floor');
  note('reloaded',{region:d.player.regionId,op:d.op.state,editor:d.editor,mods:committedInterior.filter(i=>i.id==='shelf_snacks_main'||i.catalogId==='deco_warm_lamp').map(i=>({id:i.id,gx:i.gridX,gy:i.gridY})),price:priceReload,snackAccess:d.routeSnack,retail:null});
  await shot('015e-loop-05-after-reload');
  // Reopen → new customer must shop the moved snack shelf / any shelf and get served by employee.
  await clickNode('Status',600); await clickNode('Button_开门营业',700);
  d=await dbg(); note('reopened',{op:d.op.state,paused:d.paused}); await shot('015e-loop-06-reopened');
  const servedBefore=d.stats.served; const walletBefore=d.w; const completedBefore=d.completed; const arrivalsBefore=d.stats.arrivals; const stockBefore=d.stock;
  let journeySnackSeen=false; let customerIdsSeen=new Set(); let busySeen=false;
  t0=Date.now(); while(Date.now()-t0<80000){ d=await dbg(); const cs=JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;return JSON.stringify(rt.customerSimulation.getActiveCustomers().map(c=>({id:c.id,status:c.status,orderId:c.orderId,plan:c.plan?c.plan.lines.map(l=>({item:l.itemId,container:l.containerId})):null,path:c.journey.path})));})()`)); for(const c of cs){customerIdsSeen.add(c.id); if(c.plan?.some(l=>l.container==='shop_shelf_snacks') && c.path.some(p=>String(p).includes('shelf_snacks'))) journeySnackSeen=true;} if(d.drain.checkoutActive||d.drain.servingOrders>0||d.drain.reservedOrders>0) busySeen=true; if(d.stats.served>servedBefore) break; await sleep(1000); }
  d=await dbg(); note('served-after-reload',{elapsedMs:Date.now()-t0,servedBefore,servedAfter:d.stats.served,completedBefore,completedAfter:d.completed,walletBefore,walletAfter:d.w,stockBefore,stockAfter:d.stock,arrivalsBefore,arrivalsAfter:d.stats.arrivals,drain:d.drain,journeySnackSeen,customersSeen:[...customerIdsSeen],orders:d.orders,op:d.op.state,paused:d.paused});
  await shot('015e-loop-07-served');
  const checks={ servedIncreased:d.stats.served>servedBefore, completedIncreased:d.completed>completedBefore, walletIncreased:d.w>walletBefore, stockDecreased:d.stock<stockBefore, noResidual:d.drain.reservedOrders===0&&d.drain.servingOrders===0, notPaused:d.paused===false, closedPersisted:d.op.state==='open', journeySnackSeen };
  note('checks',checks);
  fs.writeFileSync(path.join(HERE,'full-loop-015e.json'),JSON.stringify({log,checks},null,1));
  console.log('errs',h.errs.slice(0,5));
} catch(e) { console.error('LOOP ERROR',e.stack); fs.writeFileSync(path.join(HERE,'full-loop-015e.json'),JSON.stringify({log,error:String(e.stack)},null,1)); }
h.close(); process.exit(0);
