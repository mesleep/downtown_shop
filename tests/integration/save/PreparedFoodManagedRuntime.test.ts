import {describe,it,expect} from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { EMPTY_UI_SEQUENCES,currentAbsMinute } from "../../fixtures/save/SaveRuntimeFixture";
import {FOOD_RECIPES,FOOD_TISSUE_ITEM,FOOD_DRINK_ITEM} from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
const config=PRODUCTION_GAME_CONFIG;
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1");
const save={savedAt:"2026-12-30T08:00:00.000Z",saveId:"v11-food",uiSequences:EMPTY_UI_SEQUENCES};
function draw(r:GameRuntime){
 const store=r.storeLayout;
 store.startDraft();
 expect(store.moveDraftModule("shelf_daily_main",30,12).ok).toBe(true);
 expect(store.setShelfVariant("shelf_daily_main","shelf_daily_hot_food").ok).toBe(true);
 expect(store.addInteriorModule("deco_dining_table",40,17,0,"dining_test").ok).toBe(true);
 const result=r.commitStoreLayoutDraft();if(!result.ok)throw Error(JSON.stringify(result.issues));
 r.reconcileStoreLayoutAfterCommit();
 const roster=r.employeeRoster!,employment=r.employment!;
 const candidate=employment.getCandidates().find(c=>c.definition.id!==r.employeeAutomation.definition.id)!;
 expect(roster.hire(candidate,candidate.expectedWageCents)).toBe(true);
 expect(roster.assign(candidate.definition.id,"cook")).toBe(true);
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
 it("actual normal customer traffic, real cooking and checkout, in-flight v11 save roundtrip",()=>{
  const r=fresh();draw(r);
  const materials=Array.from(new Set(FOOD_RECIPES.flatMap(x=>x.ingredients.map(i=>i.itemId))));
  const items=[...materials.map(itemId=>({itemId,quantity:8})),{itemId:FOOD_TISSUE_ITEM,quantity:8},{itemId:FOOD_DRINK_ITEM,quantity:12},{itemId:"item_spicy_snack",quantity:8}];
  const warehouse=r.config.getPrimaryShop().warehouseContainerId;
  r.economy.purchaseStock({purchaseId:"food-integration",shopId:r.economy.shopId,supplierId:"supplier_market",lines:items},r.session.getTime());
  for(const i of items.filter(x=>!materials.includes(x.itemId)))r.economy.transferStock({transferId:"food-integrate-"+i.itemId,shopId:r.economy.shopId,itemId:i.itemId,quantity:i.quantity,fromContainerId:warehouse,toContainerId:"shop_shelf_snacks"});
  let restored=false;const seen=new Set<string>();
  for(let n=0;n<700;n++){
   tick(r,1);
   for(const visit of r.preparedFood!.getVisits())seen.add(visit.status);
   if(!restored&&r.preparedFood!.getVisits().some(v=>v.status==="cooking"||v.status==="ready")){
    const snapshot=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(snapshot,config).exportSaveSnapshot(save)).toEqual(snapshot);restored=true;
   }
  }
  const meals=r.economy.getOrders().filter(o=>o.orderId.startsWith("food_order_")&&o.status==="completed");
  console.info("actual v11 full runtime",Array.from(seen),meals.length,r.customerSimulation.getOperatingStatistics());
  expect(restored).toBe(true);expect(meals.length).toBeGreaterThan(0);expect(seen.has("cooking")).toBe(true);
  const final=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(final,config).exportSaveSnapshot(save)).toEqual(final);
 });

});
