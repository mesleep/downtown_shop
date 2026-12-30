import {describe,it,expect} from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { EMPTY_UI_SEQUENCES,currentAbsMinute } from "../../fixtures/save/SaveRuntimeFixture";
import {FOOD_RECIPES,FOOD_TISSUE_ITEM,FOOD_DRINK_ITEM} from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
const config=PRODUCTION_GAME_CONFIG;
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1");
const save={savedAt:"2026-12-30T08:00:00.000Z",saveId:"v11-food",uiSequences:EMPTY_UI_SEQUENCES};
function draw(r:GameRuntime,tableX=40,tableY=17){
 const store=r.storeLayout;
 store.startDraft();
 expect(store.moveDraftModule("shelf_daily_main",30,12).ok).toBe(true);
 expect(store.setShelfVariant("shelf_daily_main","shelf_daily_hot_food").ok).toBe(true);
 expect(store.addInteriorModule("deco_dining_table",tableX,tableY,0,"dining_test").ok).toBe(true);
 const result=r.commitStoreLayoutDraft();if(!result.ok)throw Error(JSON.stringify(result.issues));
 r.reconcileStoreLayoutAfterCommit();
 const roster=r.employeeRoster!,employment=r.employment!;
 const candidate=employment.getCandidates().find(c=>c.definition.id!==r.employeeAutomation.definition.id)!;
 expect(roster.hire(candidate,candidate.expectedWageCents)).toBe(true);
 expect(roster.assign(candidate.definition.id,"cook")).toBe(true);
}
function stock(r:GameRuntime){
  const materials=Array.from(new Set(FOOD_RECIPES.flatMap(x=>x.ingredients.map(i=>i.itemId))));
  const items=[...materials.map(itemId=>({itemId,quantity:8})),{itemId:FOOD_TISSUE_ITEM,quantity:8},{itemId:FOOD_DRINK_ITEM,quantity:12},{itemId:"item_spicy_snack",quantity:8}];
  const warehouse=r.config.getPrimaryShop().warehouseContainerId;
  r.economy.purchaseStock({purchaseId:"food-integration",shopId:r.economy.shopId,supplierId:"supplier_market",lines:items},r.session.getTime());
  for(const i of items.filter(x=>!materials.includes(x.itemId)))r.economy.transferStock({transferId:"food-integrate-"+i.itemId,shopId:r.economy.shopId,itemId:i.itemId,quantity:i.quantity,fromContainerId:warehouse,toContainerId:"shop_shelf_snacks"});
}
function tick(r:GameRuntime,n:number){for(let i=0;i<n;i++){r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));}}
describe("v11 prepared food live management graph",()=>{
 it("new explicit v11 preserves v10 config; strict save validates all sections",()=>{
  const r=fresh(),s=r.exportSaveSnapshot(save);
  expect(s.schemaVersion).toBe(11);expect(s.customerSimulation.schemaVersion).toBe(4);expect(s.economy.schemaVersion).toBe(2);
  expect(r.config.getItems().length).toBeGreaterThan(config.getItems().length);
  expect(GameRuntime.restoreFromSave(s,config).exportSaveSnapshot(save)).toEqual(s);
  for(const bad of [{...s,schemaVersion:10},{...s,preparedFood:undefined},{...s,preparedFood:{...s.preparedFood,minute:0}}]){
   expect(()=>GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(bad)),config)).toThrow();
  }
 });
 it("actual paid layout, recruited cook moves to actual station, restores in motion and preserves service clock",()=>{
  const r=fresh();
  draw(r);
  expect(r.foodBridge!.getSpace().stations.length).toBe(1);expect(r.foodBridge!.getSpace().seats.length).toBeGreaterThan(0);
  tick(r,2);
  const s=r.exportSaveSnapshot(save),restored=GameRuntime.restoreFromSave(s,config);
  expect(restored.exportSaveSnapshot(save)).toEqual(s);
  tick(r,35);tick(restored,35);
  expect(restored.exportSaveSnapshot(save)).toEqual(r.exportSaveSnapshot(save));
  expect(r.employeeRoster!.getFoodWorkerOffers().length).toBeGreaterThan(0);
 });
 it("actual shorter legal northern table, normal traffic, paid dining and v11 save roundtrip",()=>{
  const r=fresh();draw(r,10,32);
  stock(r);
  let restored=false;const seen=new Set<string>();let peak=0,dining=false,paidRecovery=false;
  for(let n=0;n<700;n++){
   tick(r,1);
   const active=r.customerSimulation.getActiveCustomers();
   peak=Math.max(peak,active.length);
   for(const c of active)for(const other of active.filter(v=>v.id<c.id)){
     const a=r.customerSimulation.getCustomerLocation(c.id)!,b=r.customerSimulation.getCustomerLocation(other.id)!;
     expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeGreaterThanOrEqual(32-1e-6);
   }
   for(const visit of r.preparedFood!.getVisits()){
     seen.add(visit.status);
     if(visit.status==="dining"){
       const seat=r.foodBridge!.getSpace().seats.find(s=>s.id===visit.seatId)!;
       const position=r.customerSimulation.getCustomerLocation(visit.customerId)!;
       expect(Math.hypot(seat.position.x-position.x,seat.position.y-position.y)).toBeLessThanOrEqual(12);
       dining=true;
       if(!paidRecovery){const before=r.customerSimulation.exportSnapshot();expect(r.customerSimulation.applyConsultationTimeout(visit.customerId,currentAbsMinute(r),6)).toBe(false);expect(r.customerSimulation.exportSnapshot()).toEqual(before);const snapshot=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(snapshot,config).exportSaveSnapshot(save)).toEqual(snapshot);paidRecovery=true;}
     }
   }
   if(!restored&&r.preparedFood!.getVisits().some(v=>v.status==="cooking"||v.status==="ready")){
    const snapshot=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(snapshot,config).exportSaveSnapshot(save)).toEqual(snapshot);restored=true;
   }
  }
  const meals=r.economy.getOrders().filter(o=>o.orderId.startsWith("food_order_")&&o.status==="completed");
  console.info("actual v11 full runtime",Array.from(seen),meals.length,{peak,dining,paidRecovery,stats:r.customerSimulation.getOperatingStatistics()});
  expect(restored).toBe(true);expect(paidRecovery).toBe(true);expect(meals.length).toBeGreaterThanOrEqual(2);expect(seen.has("cooking")).toBe(true);expect(dining).toBe(true);expect(peak).toBeGreaterThan(1);expect(peak).toBeLessThanOrEqual(4);
  const final=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(final,config).exportSaveSnapshot(save)).toEqual(final);
 });


 it("original east dining layout still has genuine congestion and finite no-seat outcome without losing paid orders",()=>{
   const r=fresh();draw(r);stock(r);let noSeat=false,peak=0;
   for(let n=0;n<700;n++){
     tick(r,1);const active=r.customerSimulation.getActiveCustomers();peak=Math.max(peak,active.length);
     for(const v of r.preparedFood!.getVisits())if(v.status==="finished"&&v.reason==="no_seat"){noSeat=true;expect(v.paidAt).not.toBeNull();expect(v.collectedAt).not.toBeNull();}
     for(const c of active)for(const other of active.filter(v=>v.id<c.id)){
       const a=r.customerSimulation.getCustomerLocation(c.id)!,b=r.customerSimulation.getCustomerLocation(other.id)!;
       expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeGreaterThanOrEqual(32-1e-6);
     }
   }
   const meals=r.economy.getOrders().filter(o=>o.orderId.startsWith("food_order_")&&o.status==="completed");
   const stats=r.customerSimulation.getOperatingStatistics();
   console.info("east original layout congestion",{mealSales:meals.length,peak,noSeat,stats});
   expect(meals.length).toBeGreaterThanOrEqual(1);expect(stats.served).toBeGreaterThan(4);expect(noSeat).toBe(true);expect(peak).toBe(4);
   const final=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(final,config).exportSaveSnapshot(save)).toEqual(final);
 });
});
