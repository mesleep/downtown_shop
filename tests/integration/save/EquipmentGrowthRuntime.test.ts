import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as config,readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute, EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {EQUIPMENT_GROWTH_MAIN_KEY,EQUIPMENT_GROWTH_BACKUP_KEY} from "../../../assets/scripts/domain/shop/CheckoutDeviceCatalog";
import {buildGameConfigRegistry,withEquipmentGrowthConfig} from "../../../assets/scripts/domain/config/ConfigValidator";
import {canonicalJson,collectConfigFingerprintData,fnv1a64Hex} from "../../../assets/scripts/application/save/ConfigFingerprint";
import {ShopEconomy} from "../../../assets/scripts/domain/shop/ShopEconomy";
import {ENDURANCE_MAIN_KEY,ENDURANCE_BACKUP_KEY} from "../../../assets/scripts/application/employee/EmploymentService";
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v16-device-test",uiSequences:EMPTY_UI_SEQUENCES};
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1");
const WATER="item_bottled_water",S="shop_shelf_snacks";
function tick(r:GameRuntime,n=1){for(let i=0;i<n;i++){r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));}}
function walkTo(r:GameRuntime,goal:StoreAccessPoint){
   const geom=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()),startPos=r.navigation.getLocationSnapshot().position;
   const start=geom.reachableCells.slice().sort((a,b)=>Math.hypot(a.x-startPos.x,a.y-startPos.y)-Math.hypot(b.x-startPos.x,b.y-startPos.y)).find(p=>isSegmentClearOfRects(startPos,p,geom.blockers,8))!;
   const key=(p:StoreAccessCell)=>p.gx+":"+p.gy,byKey=new Map(geom.reachableCells.map(c=>[key(c),c])),queue=[start],prev=new Map<string,string|null>([[key(start),null]]);
   let last:StoreAccessCell|undefined;
   for(let i=0;i<queue.length;i++){const c=queue[i]!;if(c.x===goal.x&&c.y===goal.y){last=c;break;}for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const next=byKey.get((c.gx+dx!)+":"+(c.gy+dy!));if(next&&!prev.has(key(next))){prev.set(key(next),key(c));queue.push(next);}}}
   if(!last)throw Error("no real reachable path");
   const path:StoreAccessCell[]=[];let k:string|null=key(last);while(k!==null){path.push(byKey.get(k)!);k=prev.get(k)??null;}path.reverse();
   for(const point of path){
     r.navigation.resetPlayerMotion();
     for(let i=0;i<100;i++){const a=r.navigation.getLocationSnapshot().position,dx=point.x-a.x,dy=point.y-a.y,d=Math.hypot(dx,dy);if(d<4)break;
       r.navigation.movePlayer({x:dx/d,y:dy/d},Math.min(.08,Math.max(.02,d/140)));
       if(i===99)throw Error("blocked actual navigation to "+JSON.stringify(point)+":"+JSON.stringify(a));
     }
   }
   r.navigation.resetPlayerMotion();
   expect(Math.hypot(r.navigation.getLocationSnapshot().position.x-goal.x,r.navigation.getLocationSnapshot().position.y-goal.y)).toBeLessThan(5);

}
function spots(r:GameRuntime){
 const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
 return {storage:report.storageReachCell!,shelf:report.shelves.find(s=>s.containerId===S)!.reachCell!,checkout:report.checkoutReachCell!};
}
function stock(r:GameRuntime){
const items=config.getItems().filter(i=>i.unlockShopLevel===1);
r.economy.purchaseStock({purchaseId:"v16-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:items.map(i=>({itemId:i.id,quantity:3}))},r.session.getTime());
for(let i=0;i<10;i++){
 const plan=r.manualWork!.playerWork.getAvailablePlans().find(p=>p.quantity>0);if(!plan)break;
 const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
 walkTo(r,report.storageReachCell!);expect(r.manualWork!.beginRestock(plan.shelfContainerId).ok).toBe(true);tick(r,2);
 walkTo(r,report.shelves.find(s=>s.containerId===plan.shelfContainerId)!.reachCell!);expect(r.manualWork!.beginShelving().ok).toBe(true);tick(r,2);
}
}
function restore(r:GameRuntime){const s=r.exportSaveSnapshot(options);const a=GameRuntime.restoreFromSave(s,config);expect(a.exportSaveSnapshot(options)).toEqual(s);return a;}


describe("041D0 actual independent v16 checkout device",()=>{
 it("043B uses reduced actual customer rule and rejects earlier unpublished candidate fingerprint",()=>{
  const r=fresh(),save=r.exportSaveSnapshot(options);
  expect(r.customerSimulation.getEffectiveActiveLimit()).toBe(3);
  expect(r.customerSimulation.getRegistry().config.spawnRules).toMatchObject({checkIntervalMinutes:20,spawnProbabilityBps:6500,maxActiveCustomers:3});
  const oldData={...collectConfigFingerprintData(r.config),getCustomerSpawnRules:config.getCustomerSpawnRules()};
  const oldFingerprint="fnv1a64:"+fnv1a64Hex(canonicalJson(oldData));
  expect(oldFingerprint).not.toBe(save.configFingerprint);
  expect(()=>GameRuntime.restoreFromSave({...save,configFingerprint:oldFingerprint},config)).toThrow(/FINGERPRINT_MISMATCH/);
  restore(r);
 });
 it("actual natural customer orders, safe installation, real ledger and scan/cash durations",()=>{
  let r=fresh(),p=spots(r);const initial=r.economy.exportSnapshot();
  expect(initial.schemaVersion).toBe(3);expect(initial.walletBalanceCents).toBe(12000);expect(initial.installedCheckoutDevices).toEqual([]);
  expect(r.checkoutDevices!.quote()).toMatchObject({priceCents:5000,walletCents:12000,recommendedReserveCents:5000,installed:false,eligible:false});
  expect(()=>r.checkoutDevices!.purchase("wrong-position")).toThrow();
  expect(r.economy.exportSnapshot()).toEqual(initial);
  stock(r);walkTo(r,p.checkout);
  expect(r.manualWork!.enterCheckout()).toBe(true);
  let beforeOrder:ReturnType<typeof r.checkoutService.getActive>=null;
  const isScanPreferred=(id:string)=>{const c=r.customerSimulation.getActiveCustomers().find(x=>x.id===id)!;const bps=r.customerSimulation.getRegistry().getArchetype(c.archetypeId)?.scanPaymentPreferenceBps??0;return (Number(id.slice(9))*2654435761)%10000<bps;};
  for(let i=0;i<500;i++){
    tick(r);const a=r.checkoutService.getActive();
    if(a&&isScanPreferred(a.customerId)){beforeOrder=a;break;}
  }
  expect(beforeOrder).not.toBeNull();expect(beforeOrder).toMatchObject({paymentMethod:"cash",lockedDurationMinutes:12});
  const beforeBusy=r.economy.exportSnapshot();
  expect(()=>r.checkoutDevices!.purchase("active-denied")).toThrow();expect(r.economy.exportSnapshot()).toEqual(beforeBusy);
  expect(r.manualWork!.requestCheckoutRelease()).toBe(true);
  expect(()=>r.checkoutDevices!.purchase("drain-denied")).toThrow();
  while(currentAbsMinute(r)<beforeOrder!.completesAtMinute)tick(r);
  expect(r.economy.getLedgerEntries().filter(e=>e.transactionId==="sale:"+beforeOrder!.orderId)).toHaveLength(1);
  expect(()=>r.checkoutDevices!.purchase("boundary-denied")).toThrow();
  for(let i=0;i<4&&!r.checkoutDevices!.quote().eligible;i++)tick(r);
  expect(r.checkoutDevices!.quote().eligible).toBe(true);
  const capacity=[r.config.getPrimaryShop().warehouseContainerId,...r.config.getPrimaryShop().shelfContainerIds].map(id=>r.economy.getContainerCapacity(id));
  const wallet=r.economy.getWalletBalanceCents(),level=r.economy.getShopLevel(),orders=r.economy.getOrders(),sales=r.economy.getCompletedSales();
  const result=r.checkoutDevices!.purchase("scanner-1");
  expect(result).toMatchObject({amountCents:5000,idempotent:false,slotId:"checkout_counter:payment_terminal",equipmentId:"equipment_qr_payment"});
  expect(r.economy.getWalletBalanceCents()).toBe(wallet-5000);
  expect(r.economy.getShopLevel()).toBe(level);expect(r.economy.getCompletedSales()).toBe(sales);expect(r.economy.getOrders()).toEqual(orders);
  expect([r.config.getPrimaryShop().warehouseContainerId,...r.config.getPrimaryShop().shelfContainerIds].map(id=>r.economy.getContainerCapacity(id))).toEqual(capacity);
  expect(r.economy.getLedgerEntries().filter(e=>e.type==="equipment_purchase")).toMatchObject([{cashDeltaCents:-5000,revenueCents:0,costOfGoodsSoldCents:0,operatingExpenseCents:0}]);
  expect(r.economy.getDailySummary(r.session.getTime().dayIndex).equipmentCapitalSpendingCents).toBe(5000);
  expect(r.checkoutDevices!.purchase("scanner-1").idempotent).toBe(true);expect(()=>r.checkoutDevices!.purchase("scanner-2")).toThrow();
  r=restore(r);expect(r.checkoutDevices!.quote().installed).toBe(true);
  expect(r.manualWork!.enterCheckout()).toBe(true);
  let cash=false,scan=false,restored=false;
  for(let i=0;i<650;i++){
    tick(r);const a=r.checkoutService.getActive();if(!a)continue;
    if(a.paymentMethod==="scan"){expect(isScanPreferred(a.customerId)).toBe(true);expect(a.lockedDurationMinutes).toBe(6);scan=true;if(!restored){r=restore(r);restored=true;}}
    else {expect(isScanPreferred(a.customerId)).toBe(false);expect(a.lockedDurationMinutes).toBe(12);cash=true;}
    if(cash&&scan)break;
  }
  expect(cash).toBe(true);expect(scan).toBe(true);expect(restored).toBe(true);
  const finalOrder=r.checkoutService.getActive()!;expect(r.manualWork!.requestCheckoutRelease()).toBe(true);
  while(currentAbsMinute(r)<finalOrder.completesAtMinute)tick(r);
  expect(r.economy.getLedgerEntries().filter(e=>e.transactionId==="sale:"+finalOrder.orderId)).toHaveLength(1);
  r=restore(r);
 });
 it("actual scheduled cashier claim excludes installation before reaching the till; independent scale upgrade grants no scanner",()=>{
   const r=fresh(),p=spots(r);stock(r);
   const candidate=r.employment!.getCandidates()[0]!;
   expect(r.employeeRoster!.hire(candidate,candidate.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.setPolicy(candidate.definition.id,["cashier"])).toBe(true);
   walkTo(r,p.checkout);
   for(let i=0;i<300&&!r.manualWork!.claims.resourceClaim("checkout:"+r.economy.shopId);i++)tick(r);
   expect(r.manualWork!.claims.resourceClaim("checkout:"+r.economy.shopId)?.actorId).toBe(candidate.definition.id);
   const before=r.economy.exportSnapshot();
   expect(()=>r.checkoutDevices!.purchase("employee-claim")).toThrow();
   expect(r.economy.exportSnapshot()).toEqual(before);
   // Test-only scale price/requirements clone to exercise this independent path without fabricated revenue.
   const raw=readProductionConfigRaw(),collections=new Map(raw.collections),growth=collections.get("growth_rules") as {rules:{upgradeCostCents:number;requiredCompletedSales:number}[]};
   growth.rules[0]!.upgradeCostCents=1000;growth.rules[0]!.requiredCompletedSales=0;
   const cfg=withEquipmentGrowthConfig(buildGameConfigRegistry(raw.manifest,collections)),e=ShopEconomy.createNew(cfg);
   const warehouse=cfg.getPrimaryShop().warehouseContainerId,old=e.getContainerCapacity(warehouse);
   e.upgradeShop({upgradeId:"scale-only",shopId:e.shopId},{dayIndex:0,minuteOfDay:480});
   expect(e.getShopLevel()).toBe(2);expect(e.getContainerCapacity(warehouse)).toBe(old+60);
   expect(e.getEquipmentIds()).not.toContain("equipment_qr_payment");
   expect(e.getInstalledCheckoutDevices()).toEqual([]);
   expect(ShopEconomy.restore(e.exportSnapshot(),cfg).exportSnapshot()).toEqual(e.exportSnapshot());
 });
 it("actual v16 purchase without hidden sales/level gate, insufficient funds, invalid claimed/pending and strict slots",()=>{
   let r=fresh(),p=spots(r);walkTo(r,p.checkout);
   expect(r.economy.getCompletedSales()).toBe(0);expect(r.checkoutDevices!.quote().eligible).toBe(true);
   const before=r.economy.exportSnapshot();
   expect(()=>r.checkoutDevices!.purchase("invalid","fake:slot")).toThrow();expect(r.economy.exportSnapshot()).toEqual(before);
   // Scheduler claim and pending player request are kept by the genuine scheduling authority.
   const key="checkout:"+r.economy.shopId;
   expect(r.manualWork!.scheduler!.requestPlayerJob({jobKey:key,targetId:"checkout_counter"})).toBe(true);
   expect(()=>r.checkoutDevices!.purchase("pending-denied")).toThrow();expect(r.economy.exportSnapshot()).toEqual(before);
   r=fresh();walkTo(r,p.checkout);
   const result=r.checkoutDevices!.purchase("immediate");expect(result.amountCents).toBe(5000);expect(r.economy.getWalletBalanceCents()).toBe(7000);expect(r.economy.getShopLevel()).toBe(1);
   const s=r.exportSaveSnapshot(options);expect(s.schemaVersion).toBe(16);
   const old=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1").exportSaveSnapshot(options);
   expect(old.schemaVersion).toBe(15);expect(old.economy.walletBalanceCents).toBe(100000);
   const records=new Map<string,string>(),storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v);},remove:(k:string)=>{records.delete(k);}};
   const v15=new SaveSlotStore(storage,config,{mainKey:ENDURANCE_MAIN_KEY,backupKey:ENDURANCE_BACKUP_KEY}),v16=new SaveSlotStore(storage,config,{mainKey:EQUIPMENT_GROWTH_MAIN_KEY,backupKey:EQUIPMENT_GROWTH_BACKUP_KEY});
   v15.save(old);const oldRaw=records.get(ENDURANCE_MAIN_KEY);expect(()=>v15.save(s)).toThrow();expect(()=>v16.save(old)).toThrow();v16.save(s);expect(records.get(ENDURANCE_MAIN_KEY)).toBe(oldRaw);expect(v16.load().snapshot).toEqual(s);
   for(const economy of [
     {...s.economy,installedCheckoutDevices:[]},
     {...s.economy,equipmentIds:["equipment_basic_checkout"]},
     {...s.economy,ledger:s.economy.ledger.map(l=>({...l,cashDeltaCents:-4900}))},
     {...s.economy,transactions:s.economy.transactions.map(t=>({...t,slotId:"fake"}))},
     {...s.economy,installedCheckoutDevices:[{...s.economy.installedCheckoutDevices![0],slotId:"fake"}]},
   ])expect(()=>GameRuntime.restoreFromSave({...s,economy},config)).toThrow();
   r=fresh();const item=config.getItem(WATER),qty=Math.floor(8000/item.basePurchasePriceCents);
   r.economy.purchaseStock({purchaseId:"spend",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:WATER,quantity:qty}]},r.session.getTime());
   walkTo(r,p.checkout);const low=r.economy.exportSnapshot();
   expect(r.economy.getWalletBalanceCents()).toBeLessThan(5000);expect(()=>r.checkoutDevices!.purchase("too-poor")).toThrow();expect(r.economy.exportSnapshot()).toEqual(low);
 });
});
