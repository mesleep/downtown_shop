import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openTownHarness } from '../../UI-FOLLOWUP-5-2026-12-25-modular/h5/lib-town.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = await openTownHarness({ port: Number(process.env.CDP_PORT || 9388), width: 1280, height: 720, shotsDir: path.resolve(HERE, '../shots') });
const { ev, sleep, shot } = h;
const info = async () => JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const stats=rt.customerSimulation.getOperatingStatistics();const cv=rt.checkoutService.getView();return JSON.stringify({time:rt.session.getTime(),op:rt.shopOperation.getState(),drain:rt.getShopDrainState(),stats,completed:cv.completedCount,active:cv.active?{customerId:cv.active.customerId,orderId:cv.active.orderId}:null,operator:rt.checkoutService.getOperatorId(),wallet:rt.economy.getWalletBalanceCents(),orders:rt.economy.getOrders().map(o=>({id:o.orderId,status:o.status})).slice(-8)});})()`));
const log=[]; const note=(stage,extra={})=>{const row={stage,...extra};log.push(row);console.log(JSON.stringify(row).slice(0,900));};
note('before-stock', await info());
// Real controller path: purchase every item at market then restock its matching shelf (same APIs as real buttons).
const stock = JSON.parse(await ev(`(()=>{const b=cc.director.getScene().getChildByName('Canvas').getComponent('GameBootstrap');const rt=b.runtime;const ui=b.shopUi;const items=rt.config.getItems();const shelfFor=(c)=>c==='category_snacks'?'shop_shelf_snacks':c==='category_stationery'?'shop_shelf_stationery':'shop_shelf_daily';const out=[];for(const it of items){ui.openPurchase('supplier_market');ui.selectPurchaseItem(it.id);ui.setPurchaseQuantity(it.id,10);const p=ui.submitPurchase();ui.closeModal();const sh=shelfFor(it.categoryId);ui.openShelf(sh);ui.selectShelfItem(it.id);ui.setShelfQuantity(10);const r=ui.restockSelected();ui.closeModal();out.push({item:it.id,shelf:sh,purchase:p,restock:r});}return JSON.stringify({out,paused:rt.session.isPaused(),stock:rt.economy.getTotalInventoryQuantity()});})()`));
note('stocked', { stockCount: stock.stock, paused: stock.paused, failures: stock.out.filter(x=>!x.purchase||!x.restock), sample: stock.out.slice(0,2) });
await shot('015e-01-stocked');

let st = await info(); let waited=0;
while (st.stats.served < 1 && waited < 90000) { await sleep(1000); waited += 1000; st = await info(); if (waited % 5000 === 0) console.log('poll', waited, JSON.stringify({served: st.stats.served,active:st.drain.activeCustomers,orders:st.orders})); }
note('served-observed', { waitedMs: waited, ...st });
await shot('015e-02-after-first-served');
fs.writeFileSync(path.join(HERE, 'checkout-015e.json'), JSON.stringify(log, null, 1));
console.log('errs', h.errs.slice(0, 4));
h.close(); process.exit(0);
