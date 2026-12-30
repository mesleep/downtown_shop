import { describe,it,expect } from "vitest";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { withPreparedFoodConfig,getFoodRecipe } from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import { deriveCrowdShopDefinition } from "../../../assets/scripts/domain/layout/CoarseShopSpace";
import { findStoreModuleCatalogEntry,validateStoreLayoutSnapshot } from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import { validateStoreLayoutAccessibility,buildStoreAccessNavigation,isSegmentClearOfRects } from "../../../assets/scripts/domain/layout/StoreAccessibility";
import { resolvePreparedFoodSpace } from "../../../assets/scripts/application/prepared-food/PreparedFoodSpace";
import { StoreLayoutService } from "../../../assets/scripts/application/layout/StoreLayoutService";
import { foodCounterCatalogId } from "../../../assets/scripts/domain/layout/PreparedFoodFacilityCatalog";
import { resolveStoreShelfSpecs } from "../../../assets/scripts/domain/layout/StoreShelfSpecs";
import type { StoreLayoutSnapshot,StoreModuleRotation } from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { EmployeeAutomation } from "../../../assets/scripts/application/employee/EmployeeAutomation";
import { EmployeeWorkRoster } from "../../../assets/scripts/application/employee/EmployeeWorkRoster";
import { EmploymentService } from "../../../assets/scripts/application/employee/EmploymentService";
import { createEmploymentCandidates } from "../../../assets/scripts/application/employee/EmploymentCandidateCatalog";
import type { EmployeeCookPort } from "../../../assets/scripts/application/employee/EmployeeCookPort";
import { PreparedFoodService,type FoodStation } from "../../../assets/scripts/application/prepared-food/PreparedFoodService";

const config=withPreparedFoodConfig(TEST_GAME_CONFIG),definition=deriveCrowdShopDefinition(config.getStoreLayout());
const defaultLayout=definition.defaultLayout;
const target=defaultLayout.instances.find(m=>m.kind==="shelf"&&findStoreModuleCatalogEntry(definition,m.catalogId)?.shelfContainerId==="shop_shelf_daily")!;
const counterId=foodCounterCatalogId(definition.modules.find(m=>m.shelfContainerId==="shop_shelf_daily"&&m.id.endsWith("_large"))!.id);
function findLayout(rotation:StoreModuleRotation):StoreLayoutSnapshot{
  for(let y=0;y<7;y++)for(let x=0;x<8;x++){
    const layout={...defaultLayout,instances:defaultLayout.instances.map(m=>m.id===target.id?{...m,gridX:10+x*5,gridY:2+y*5,rotation,catalogId:counterId}:m)};
    if(validateStoreLayoutSnapshot(layout,definition).ok&&validateStoreLayoutAccessibility(layout,definition).ok&&resolvePreparedFoodSpace(layout,definition).stations.length===1)return layout;
  }
  throw Error("COOK_FIXTURE_NO_ACTUAL_STATION");
}
const recipe=getFoodRecipe("recipe_oden");
function fixture(rotation:StoreModuleRotation){
  const layout=StoreLayoutService.restore(findLayout(rotation),definition),space=resolvePreparedFoodSpace(layout.getSnapshot(),definition);
  const station=space.stations[0]!;
  const r=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1");
  const economy=r.economy;
  economy.settleStoreLayout({shopId:economy.shopId,fees:[],shelfSpecs:resolveStoreShelfSpecs(layout.getSnapshot(),definition).map(s=>({containerId:s.containerId,baseCapacity:s.baseCapacity,allowedCategoryIds:s.allowedCategoryIds}))},r.session.getTime());
  economy.purchaseStock({purchaseId:"cook-materials",shopId:economy.shopId,supplierId:"supplier_market",lines:recipe.ingredients.map(i=>({...i,quantity:i.quantity*6}))},r.session.getTime());
  const start=r.employeeAutomation.getLastProcessedMinute(),candidates=createEmploymentCandidates(config),employment=new EmploymentService(economy,config.getFinanceRules(),candidates,start);
  employment.hire(candidates[0]!.definition.id,candidates[0]!.expectedWageCents,()=>true);
  let food:PreparedFoodService|null=null,stations:readonly FoodStation[]=space.stations;
  const port:EmployeeCookPort={getStations:()=>stations,getWorkerAssignment:id=>food?.getWorkerAssignment(id)??null,interruptWorker:(id,m)=>food?.interruptWorker(id,m)??true};
  const primary=new EmployeeAutomation(economy,config,r.customerSimulation,r.checkoutService,candidates[0]!.definition,start,r.consultationService,layout,employment,port);
  const roster=new EmployeeWorkRoster(primary,employment,economy,config,r.customerSimulation,r.checkoutService,r.consultationService,layout,2,port);
  food=new PreparedFoodService(config,economy,{getStations:()=>stations,getSeats:()=>space.seats,getWorkerOffers:()=>roster.getFoodWorkerOffers(),getCustomerPosition:()=>station.orderPoint,getAddonAccessPoints:()=>[]},start);
  const candidate=candidates[1]!;
  expect(roster.hire(candidate,candidate.expectedWageCents)).toBe(true);
  expect(roster.canAssign(candidate.definition.id,"cook")).toBe(true);expect(roster.assign(candidate.definition.id,"cook")).toBe(true);
  expect(roster.canAssign(candidates[0]!.definition.id,"cook")).toBe(false);
  const worker=roster.getAutomation(candidate.definition.id)!;
  return {r,economy,layout,station,space,employment,port,primary,roster,worker,food,start,candidate,setStations:(x:readonly FoodStation[])=>{stations=x;}};
}
describe("real physical employee cook adapter",()=>{
  it("both rotations use actual worker point, no pre-arrival production, skill/effort and safe interruption use same food ledger",()=>{
    for(const rotation of [0,90] as const){
      const f=fixture(rotation),{food,roster,economy,worker,station,start,employment}=f;
      expect(roster.getFoodWorkerOffers()).toEqual([]);
      food.requestMeal({customerId:"cook_test_customer",stationId:station.id,recipeId:recipe.id,budgetCents:2000,dineIn:false,patienceMinutes:60},start);
      const blockers=buildStoreAccessNavigation(f.layout.getSnapshot(),definition).blockers;
      const before=economy.getInventoryRecord(config.getPrimaryShop().warehouseContainerId,recipe.ingredients[0]!.itemId)!.quantity;
      let arrival=0,preparation=false;
      for(let n=1;n<60;n++){
        const m=start+n;roster.advanceTo(m);employment.advanceTo(m);
        const state=worker.getPresentationState().work!;
        for(let i=1;i<state.walkTrace.length;i++)expect(isSegmentClearOfRects(state.walkTrace[i-1]!,state.walkTrace[i]!,blockers,32)).toBe(true);
        const offers=roster.getFoodWorkerOffers();
        if(offers.length===0){expect(economy.getInventoryRecord(config.getPrimaryShop().warehouseContainerId,recipe.ingredients[0]!.itemId)!.quantity).toBe(before);if(state.phase==="cook_setup")preparation=true;}
        food.advanceTo(m);
        if(offers.length){arrival=n;expect(state.phase).toBe("cook_ready");expect(state.position).toEqual(station.workerPoint);expect(offers[0]).toMatchObject({id:worker.definition.id,stationId:station.id,atWorkPoint:true,available:true,efficiencyBps:employment.speedBps(worker.definition.id,"cook")});break;}
      }
      expect(arrival).toBeGreaterThan(0);expect(preparation).toBe(true);
      const cooking=food.getWorkerAssignment(worker.definition.id)!;expect(cooking.status).toBe("cooking");
      expect(worker.getPresentationState().work?.statusLabel).toBe("制作中");
      expect(roster.getFoodWorkerOffers()[0]?.available).toBe(false);
      expect(economy.getInventoryRecord(config.getPrimaryShop().warehouseContainerId,recipe.ingredients[0]!.itemId)?.quantity).toBe(before-recipe.ingredients[0]!.quantity);
      const stamina=employment.getContract(worker.definition.id)!.staminaBps;
      roster.advanceTo(start+arrival+1);employment.advanceTo(start+arrival+1);food.advanceTo(start+arrival+1);
      expect(employment.getContract(worker.definition.id)!.staminaBps).toBeLessThan(stamina);
      expect(food.getWorkerAssignment(worker.definition.id)!.remainingWorkBps).toBeLessThan(cooking.remainingWorkBps);
      expect(roster.assign(worker.definition.id,"idle")).toBe(true);
      expect(food.getVisit("cook_test_customer")).toMatchObject({status:"cancelled",reason:"interrupted"});
      expect(economy.getFoodPreparation(cooking.orderId)?.status).toBe("cancelled");
      const ledger=economy.getLedgerEntries();expect(ledger.filter(e=>e.type==="food_waste")).toHaveLength(1);
      expect(ledger.filter(e=>e.type==="sale")).toHaveLength(0);expect(roster.getFoodWorkerOffers()).toEqual([]);
      roster.assign(worker.definition.id,"idle");expect(economy.getLedgerEntries()).toEqual(ledger);
    }
  });
  it("actual staffed kitchen completes one meal into real order and earns only the standard checkout once",()=>{
    const f=fixture(0),{roster,food,economy,employment,start,station,worker}=f;
    food.requestMeal({customerId:"cook_completion",stationId:station.id,recipeId:recipe.id,budgetCents:2000,dineIn:false,patienceMinutes:60},start);
    let readyAt=0;
    for(let n=1;n<60;n++){
      roster.advanceTo(start+n);employment.advanceTo(start+n);food.advanceTo(start+n);
      if(food.getReadyOrders().length){readyAt=n;break;}
    }
    expect(readyAt).toBeGreaterThan(0);expect(worker.getPresentationState().work?.phase).toBe("cook_ready");
    expect(roster.getFoodWorkerOffers()[0]?.available).toBe(true);
    const order=food.getReadyOrders()[0]!,before=economy.getWalletBalanceCents();
    expect(economy.getLedgerEntries().filter(e=>e.type==="sale")).toHaveLength(0);
    const snapshot=worker.exportSnapshot(),restored=new EmployeeAutomation(economy,config,f.r.customerSimulation,f.r.checkoutService,worker.definition,start+readyAt,f.r.consultationService,f.layout,employment,f.port);
    restored.restoreSnapshot(snapshot,false);expect(restored.getFoodWorkerOffer()).toEqual(worker.getFoodWorkerOffer());
    economy.beginServingOrder({orderId:order.orderId});economy.checkoutOrder({orderId:order.orderId},{dayIndex:0,minuteOfDay:start+readyAt});
    expect(food.notifyCheckout("cook_completion",start+readyAt)).toBe(true);
    expect(economy.getWalletBalanceCents()).toBeGreaterThan(before);
    expect(economy.getLedgerEntries().filter(e=>e.type==="sale")).toHaveLength(1);
  });
  it("in-transit cook state restores on real route; old or removed station cannot restore or give remote offers",()=>{
    const f=fixture(0),{roster,worker,employment,start,r,layout,port}=f;
    roster.advanceTo(start+1);employment.advanceTo(start+1);
    const snapshot=worker.exportSnapshot();expect(snapshot.task).toBe("cook");expect(snapshot.work?.targetStationId).toBe(f.station.id);
    const restore=(p?:EmployeeCookPort)=>new EmployeeAutomation(r.economy,config,r.customerSimulation,r.checkoutService,worker.definition,start+1,r.consultationService,layout,employment,p);
    const restored=restore(port);restored.restoreSnapshot(snapshot,false);expect(restored.exportSnapshot()).toEqual(snapshot);
    expect(()=>restore().restoreSnapshot(snapshot,false)).toThrow();
    expect(restore().assignTask("cook")).toBe(false);
    f.setStations([]);expect(restored.getFoodWorkerOffer()).toBeNull();expect(()=>restore(port).restoreSnapshot(snapshot,false)).toThrow();
    expect(roster.canAssign(worker.definition.id,"cook")).toBe(false);
    roster.advanceTo(start+2);expect(worker.getPresentationState().work?.phase).toBe("blocked");expect(roster.getFoodWorkerOffers()).toEqual([]);
  });
});
