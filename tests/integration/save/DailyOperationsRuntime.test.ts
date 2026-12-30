import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as config,readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute, EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {EQUIPMENT_GROWTH_MAIN_KEY,EQUIPMENT_GROWTH_BACKUP_KEY} from "../../../assets/scripts/domain/shop/CheckoutDeviceCatalog";
import {canonicalJson,collectConfigFingerprintData,fnv1a64Hex,computeConfigFingerprint} from "../../../assets/scripts/application/save/ConfigFingerprint";
import {withPreparedFoodConfig} from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import {withBackroomLayoutConfig,withBackroomRestConfig} from "../../../assets/scripts/domain/config/BackroomLayoutConfig";
import {buildGameConfigRegistry,withDailyOperationsConfig,withEquipmentGrowthConfig} from "../../../assets/scripts/domain/config/ConfigValidator";
import {DAILY_OPERATIONS_MAIN_KEY,DAILY_OPERATIONS_BACKUP_KEY} from "../../../assets/scripts/domain/shop/ShopOperation";
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v16-device-test",uiSequences:EMPTY_UI_SEQUENCES};
const old=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1");
const fresh=(cfg=config)=>GameRuntime.createNewFromConfig(cfg,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1",undefined,undefined,"daily-operations-v1");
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
function restore(r:GameRuntime){const s=r.exportSaveSnapshot(options);const a=GameRuntime.restoreFromSave(s,config);expect(a.exportSaveSnapshot(options)).toEqual(s);return a;}


import {isWalkablePosition,type RegionDefinition} from "../../../assets/scripts/domain/world/RegionDefinition";
import type {WorldPosition} from "../../../assets/scripts/domain/world/WorldPosition";
import {findNearestInteractionTarget} from "../../../assets/scripts/application/world/InteractionTarget";
const distance=(a:WorldPosition,b:WorldPosition)=>Math.hypot(a.x-b.x,a.y-b.y);
function clear(region:RegionDefinition,a:WorldPosition,b:WorldPosition){const steps=Math.max(1,Math.ceil(distance(a,b)/4));for(let i=0;i<=steps;i++)if(!isWalkablePosition(region,{x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps}))return false;return true;}
function pathTo(region:RegionDefinition,current:WorldPosition,goal:(p:WorldPosition)=>boolean):WorldPosition[]{
 if(goal(current))return [];
 const grid=16,key=(x:number,y:number)=>x+":"+y,coordinates=new Map<string,WorldPosition>();
 for(let y=8;y<region.gridHeight*region.tileSize;y+=grid)for(let x=8;x<region.gridWidth*region.tileSize;x+=grid){const p={x,y};if(isWalkablePosition(region,p))coordinates.set(key(x,y),p);}
 const start=Array.from(coordinates.values()).sort((a,b)=>distance(a,current)-distance(b,current)).find(p=>clear(region,current,p));if(!start)throw Error("no nearest cell "+region.id);
 const queue=[start],prev=new Map<string,string|null>([[key(start.x,start.y),null]]);let last:WorldPosition|undefined;
 for(let i=0;i<queue.length;i++){const p=queue[i]!;if(goal(p)){last=p;break;}for(const [dx,dy] of [[16,0],[-16,0],[0,16],[0,-16]] as const){const n=coordinates.get(key(p.x+dx,p.y+dy));if(n&&!prev.has(key(n.x,n.y))&&clear(region,p,n)){prev.set(key(n.x,n.y),key(p.x,p.y));queue.push(n);}}}
 if(!last)throw Error("no actual path in "+region.id);
 let k:string|null=key(last.x,last.y);const path:WorldPosition[]=[];while(k!==null){path.push(coordinates.get(k)!);k=prev.get(k)??null;}path.reverse();
 // Compress straight safe segments to model continuous walking rather than reaccelerating on every cell.
 const reduced:WorldPosition[]=[];for(let i=0;i<path.length;i++){const a=path[i-1],b=path[i],c=path[i+1];if(a&&b&&c&&b.x-a.x===c.x-b.x&&b.y-a.y===c.y-b.y)continue;reduced.push(b!);}return reduced;
}

function walkInteraction(r:GameRuntime,id:string){
 const region=r.navigation.getCurrentRegion(),position=r.navigation.getLocationSnapshot().position;
 const goal=(p:WorldPosition)=>findNearestInteractionTarget(region,p)?.target.id===id;
 for(const point of pathTo(region,position,goal)){
   r.navigation.resetPlayerMotion();
   for(let i=0;i<3000;i++){
     const a=r.navigation.getLocationSnapshot().position,d=distance(a,point);if(d<3.5)break;
     r.navigation.movePlayer({x:(point.x-a.x)/d,y:(point.y-a.y)/d},Math.min(.08,Math.max(.02,d/140)));
     if(i===2999)throw Error("blocked "+id);
   }
 }
 r.navigation.resetPlayerMotion();expect(r.navigation.getNearbyInteraction()?.target.id).toBe(id);
}
async function exit(r:GameRuntime,id:string){walkInteraction(r,id);await r.navigation.transitionToExit(id,{loadScene:async()=>{}});}
function until(r:GameRuntime,time:number){tick(r,time-currentAbsMinute(r));}

describe("044 actual daily operations independent v19",()=>{
 it("selected v19 opening cost only; v16/v18 and added recipes remain unchanged, earlier candidate fingerprint refused",()=>{
   const v16=withEquipmentGrowthConfig(withPreparedFoodConfig(config));
   const v18=withBackroomRestConfig(withBackroomLayoutConfig(v16)),old16Hash=computeConfigFingerprint(v16),old18Hash=computeConfigFingerprint(v18);
   const modern=withDailyOperationsConfig(v16);
   expect(modern.getFinanceRules()).toEqual({...v16.getFinanceRules(),dailyRentCents:500});
   expect(modern.getCustomerSpawnRules()).toEqual(v16.getCustomerSpawnRules());
   const opening=config.getItems().map(i=>i.id);
   expect(opening).toHaveLength(10);
   for(const item of v16.getItems()){
     expect(v18.getItem(item.id)).toEqual(item);
     expect(modern.getItem(item.id)).toEqual(opening.includes(item.id)?{...item,basePurchasePriceCents:Math.round(item.basePurchasePriceCents*.85)}:item);
   }
   expect(withDailyOperationsConfig(modern)).toBe(modern);
   expect(v16.getFinanceRules().dailyRentCents).toBe(1000);expect(v18.getFinanceRules().dailyRentCents).toBe(1000);
   expect(computeConfigFingerprint(v16)).toBe(old16Hash);expect(computeConfigFingerprint(v18)).toBe(old18Hash);
   const r=fresh(),save=r.exportSaveSnapshot(options);
   const earlier={...collectConfigFingerprintData(modern),getItems:v16.getItems(),getFinanceRules:v16.getFinanceRules()};
   const oldCandidate="fnv1a64:"+fnv1a64Hex(canonicalJson(earlier));
   expect(oldCandidate).not.toBe(save.configFingerprint);
   expect(()=>GameRuntime.restoreFromSave({...save,configFingerprint:oldCandidate},config)).toThrow(/FINGERPRINT_MISMATCH/);
   const cart=opening.map(itemId=>({itemId,quantity:3}));
   const expected=cart.reduce((n,row)=>n+row.quantity*modern.getItem(row.itemId).basePurchasePriceCents,0);
   const paid=r.economy.purchaseStock({purchaseId:"044-selected-cost",shopId:r.economy.shopId,supplierId:"supplier_market",lines:cart},r.session.getTime());
   expect(paid.totalCostCents).toBe(expected);expect(r.economy.getWalletBalanceCents()).toBe(12000-expected);
   restore(r);
 });
 it("starts closed at 08 with a real paid cashier, permits market trip and shelf haul; open and safely drain real customer checkout",async()=>{
  let r=fresh();const first=r.employment!.getContracts()[0]!,id=first.employeeId;
  expect(r.shopOperation.getState()).toBe("closed");expect(r.getOperatingMinute()).toBe(480);
  expect(r.getEmployeeAutomations()).toHaveLength(1);expect(r.employment!.getContracts()).toHaveLength(1);
  expect(first.wageCents).toBe(r.employment!.getCandidates().find(c=>c.definition.id===id)!.expectedWageCents);
  expect(r.employeeRoster!.getPolicy(id)?.orderedRoles).toEqual(["cashier"]);expect(r.economy.getWalletBalanceCents()).toBe(12000);
  expect(r.getSleepQuote()?.eligible).toBe(false);expect(()=>r.sleepUntilNextMorning()).toThrow();
  await exit(r,"shop_to_street");await exit(r,"street_to_market");walkInteraction(r,"supplier_market");tick(r,35);
  const items=config.getItems().filter(i=>i.unlockShopLevel===1);
  r.economy.purchaseStock({purchaseId:"044-market",shopId:r.economy.shopId,supplierId:"supplier_market",lines:items.map(i=>({itemId:i.id,quantity:3}))},r.session.getTime());
  await exit(r,"market_to_street");await exit(r,"street_to_shop");tick(r,30);
  for(let i=0;i<10;i++){
   const plan=r.manualWork!.playerWork.getAvailablePlans().find(p=>p.quantity>0);if(!plan)break;
   const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
   walkTo(r,report.storageReachCell!);expect(r.manualWork!.beginRestock(plan.shelfContainerId).ok).toBe(true);tick(r,2);
   walkTo(r,report.shelves.find(x=>x.containerId===plan.shelfContainerId)!.reachCell!);expect(r.manualWork!.beginShelving().ok).toBe(true);tick(r,2);
  }
  expect(r.customerSimulation.getOperatingStatistics().arrivals).toBe(0);
  expect(r.economy.getWarehouseTotalQuantity()).toBe(0);
  expect(r.reopenShop()).toBe(true);
  for(let i=0;i<400&&!r.checkoutService.getActive();i++)tick(r);
  const active=r.checkoutService.getActive()!;expect(active).not.toBeNull();expect(r.checkoutService.getOperatorId()).toBe(id);
  const count=r.customerSimulation.getOperatingStatistics().arrivals;
  expect(r.requestShopClosing()).toBe(true);expect(r.shopOperation.getState()).toBe("closing");
  expect(r.getSleepQuote()?.eligible).toBe(false);
  for(let i=0;i<180&&!r.shopOperation.isClosed();i++)tick(r);
  expect(r.shopOperation.getState()).toBe("closed");expect(r.customerSimulation.getOperatingStatistics().arrivals).toBe(count);
  expect(r.economy.getLedgerEntries().filter(e=>e.transactionId==="sale:"+active.orderId)).toHaveLength(1);
  expect(r.customerSimulation.getActiveCustomers()).toHaveLength(0);
  until(r,1200);for(let i=0;i<30&&!r.getSleepQuote()?.eligible;i++)tick(r);
  expect(r.getSleepQuote()?.eligible).toBe(true);expect(r.getEmployeeAutomations()[0]!.isOnDuty()).toBe(false);
  const token=r.session.acquirePause("test");expect(r.getSleepQuote()?.eligible).toBe(false);const before=r.economy.exportSnapshot();expect(()=>r.sleepUntilNextMorning()).toThrow();expect(r.economy.exportSnapshot()).toEqual(before);r.session.releasePause(token);
  const arrivalBefore=r.customerSimulation.getOperatingStatistics().arrivals;
  const result=r.sleepUntilNextMorning();expect(result.toMinute).toBe(1920);expect(r.session.getTime()).toEqual({dayIndex:1,minuteOfDay:480});
  expect(r.weather.exportSnapshot().lastProcessedMinute).toBe(1920);
  expect(r.shopOperation.isClosed()).toBe(true);expect(r.customerSimulation.getOperatingStatistics().arrivals).toBe(arrivalBefore);
  expect(()=>r.sleepUntilNextMorning()).toThrow();
  r=restore(r);expect(r.config.getDailyOperationsMode()).toBe("daily-operations-v1");
  expect(r.shopOperation.isClosed()).toBe(true);
  const ledgerBefore=r.economy.getLedgerEntries().length;until(r,2040);expect(r.operatingFinance.getTotals().rentPaidCents).toBe(500);expect(r.economy.getLedgerEntries().length).toBe(ledgerBefore+1);
 });
 it("nighttime skip exactly equals minute-by-minute actual staff wages, rent, calendar and weather; already due remain debts, not discarded",()=>{
  const raw=readProductionConfigRaw(),collections=new Map(raw.collections),finance=collections.get("finance_rules") as Record<string,unknown>;
  finance.firstBillDayIndex=0;finance.rentDueMinuteOfDay=1260;finance.wageDueMinuteOfDay=1320;
  const cfg=buildGameConfigRegistry(raw.manifest,collections),r=fresh(cfg),reference=fresh(cfg);
  until(r,1200);until(reference,1200);expect(r.getSleepQuote()?.eligible).toBe(true);
  const start=r.economy.getWalletBalanceCents();r.sleepUntilNextMorning();until(reference,1920);
  expect(r.exportSaveSnapshot(options)).toEqual(reference.exportSaveSnapshot(options));
  expect(r.operatingFinance.getTotals().rentPaidCents).toBe(500);
  expect(r.operatingFinance.getTotals().wagesPaidCents).toBe(r.employment!.getContracts()[0]!.wageCents);
  expect(r.economy.getWalletBalanceCents()).toBe(start-r.operatingFinance.getTotals().totalPaidCents);
  const payRows=r.economy.getLedgerEntries();expect(payRows).toHaveLength(2);
  expect(r.shopOperation.isClosed()).toBe(true);
  // Start in closed shop, spend nearly all actual funds. The same nightly bill machinery keeps debt.
  const poor=fresh(cfg),item=poor.config.getItem(WATER);
  poor.economy.purchaseStock({purchaseId:"044-poor",shopId:poor.economy.shopId,supplierId:"supplier_market",lines:[{itemId:WATER,quantity:Math.min(poor.economy.getContainerCapacity(cfg.getPrimaryShop().warehouseContainerId),Math.floor(12000/item.basePurchasePriceCents))}]},poor.session.getTime());
  until(poor,1200);poor.sleepUntilNextMorning();expect(poor.operatingFinance.getTotals().unpaidCents).toBeGreaterThan(0);expect(poor.operatingFinance.getBills().some(b=>b.status==="overdue")).toBe(true);
 });
 it("rejects unsafe held goods, pending checkout, occupied counter, open and mismatched v19 slot; legacy v16 stays open and solo",()=>{
  const r=fresh(),s=r.exportSaveSnapshot(options),legacy=old(),oldSave=legacy.exportSaveSnapshot(options);
  expect(s.schemaVersion).toBe(19);expect(s.dailyOperations).toEqual({schemaVersion:1,mode:"daily-operations-v1"});
  expect(oldSave.schemaVersion).toBe(16);expect(legacy.shopOperation.isOpen()).toBe(true);expect(legacy.getEmployeeAutomations()).toHaveLength(0);expect(legacy.getSleepQuote()).toBeNull();
  const records=new Map<string,string>(),storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v);},remove:(k:string)=>{records.delete(k);}};
  const v19=new SaveSlotStore(storage,config,{mainKey:DAILY_OPERATIONS_MAIN_KEY,backupKey:DAILY_OPERATIONS_BACKUP_KEY}),v16=new SaveSlotStore(storage,config,{mainKey:EQUIPMENT_GROWTH_MAIN_KEY,backupKey:EQUIPMENT_GROWTH_BACKUP_KEY});
  v16.save(oldSave);const oldRaw=records.get(EQUIPMENT_GROWTH_MAIN_KEY);v19.save(s);expect(v19.load().snapshot).toEqual(s);
  expect(()=>v19.save(oldSave)).toThrow();expect(()=>v16.save(s)).toThrow();expect(records.get(EQUIPMENT_GROWTH_MAIN_KEY)).toBe(oldRaw);
  expect(()=>GameRuntime.restoreFromSave({...s,dailyOperations:{schemaVersion:1,mode:"bad"}},config)).toThrow();
  expect(()=>GameRuntime.restoreFromSave({...s,configFingerprint:oldSave.configFingerprint},config)).toThrow();
  until(r,1200);walkTo(r,spots(r).checkout);
  expect(r.manualWork!.enterCheckout()).toBe(true);expect(r.getSleepQuote()?.eligible).toBe(false);expect(()=>r.sleepUntilNextMorning()).toThrow();
  expect(r.manualWork!.requestCheckoutRelease()).toBe(true);tick(r);
  expect(r.manualWork!.scheduler!.requestPlayerJob({jobKey:"checkout:"+r.economy.shopId,targetId:"checkout_counter"})).toBe(true);expect(r.getSleepQuote()?.eligible).toBe(false);tick(r);expect(r.manualWork!.requestCheckoutRelease()).toBe(true);tick(r);
  r.economy.purchaseStock({purchaseId:"044-carry",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:WATER,quantity:3}]},r.session.getTime());
  const plan=r.manualWork!.playerWork.getAvailablePlans()[0]!;
  walkTo(r,validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()).storageReachCell!);
  expect(r.manualWork!.beginRestock(plan.shelfContainerId).ok).toBe(true);tick(r,2);expect(r.getSleepQuote()?.eligible).toBe(false);expect(()=>r.sleepUntilNextMorning()).toThrow();
  expect(r.manualWork!.cancelRestock()).toBe(true);expect(r.reopenShop()).toBe(true);expect(r.getSleepQuote()?.eligible).toBe(false);
  const n=r.customerSimulation.getOperatingStatistics().arrivals;tick(r,60);expect(r.customerSimulation.getOperatingStatistics().arrivals).toBe(n);
  expect(r.requestShopClosing()).toBe(true);tick(r);expect(r.shopOperation.isClosed()).toBe(true);
  expect(r.getSleepQuote()?.eligible).toBe(true);
 });
});
