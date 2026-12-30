import { describe, it, expect } from "vitest";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { withPreparedFoodConfig, PREPARED_FOOD_CATEGORY } from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import { deriveCrowdShopDefinition } from "../../../assets/scripts/domain/layout/CoarseShopSpace";
import { buildDynamicCustomerRoute } from "../../../assets/scripts/domain/layout/DynamicCustomerRoute";
import { findStoreModuleCatalogEntry, getStoreModuleRect, validateStoreLayoutSnapshot } from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import { validateStoreLayoutAccessibility, buildStoreAccessNavigation, pointToRectDistance } from "../../../assets/scripts/domain/layout/StoreAccessibility";
import { resolvePreparedFoodSpace } from "../../../assets/scripts/application/prepared-food/PreparedFoodSpace";
import { StoreLayoutService } from "../../../assets/scripts/application/layout/StoreLayoutService";
import { foodCounterCatalogId, FOOD_TABLE_CATALOG_ID, FOOD_BAR_CATALOG_ID, HOT_FOOD_COUNTER_COST_CENTS } from "../../../assets/scripts/domain/layout/PreparedFoodFacilityCatalog";
import { resolveStoreShelfSpecs } from "../../../assets/scripts/domain/layout/StoreShelfSpecs";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import type { StoreLayoutSnapshot, StoreModuleInstance, StoreModuleRotation } from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { findCustomerRoutePath } from "../../../assets/scripts/domain/customer/CustomerRoutes";

const base=TEST_GAME_CONFIG, mode=withPreparedFoodConfig(base), definition=deriveCrowdShopDefinition(mode.getStoreLayout());
const defaultLayout=definition.defaultLayout;
const target=defaultLayout.instances.find(m=>m.kind==="shelf"&&findStoreModuleCatalogEntry(definition,m.catalogId)?.shelfContainerId==="shop_shelf_daily")!;
const targetEntry=findStoreModuleCatalogEntry(definition,target.catalogId)!;
const counterId=foodCounterCatalogId(definition.modules.find(m=>m.shelfContainerId===targetEntry.shelfContainerId&&m.id.endsWith("_large"))!.id);
const positions=(rotations:readonly StoreModuleRotation[]=[0,90,180,270])=>Array.from({length:7},(_,y)=>Array.from({length:8},(_,x)=>rotations.map(rotation=>({gridX:10+x*5,gridY:2+y*5,rotation})))).flat(2);
function layoutWithCounter(place:Pick<StoreModuleInstance,"gridX"|"gridY"|"rotation">):StoreLayoutSnapshot{
 return {...defaultLayout,instances:defaultLayout.instances.map(m=>m.id===target.id?{...m,...place,catalogId:counterId}:m)};
}
function addTable(layout:StoreLayoutSnapshot, catalogId:string, place:Pick<StoreModuleInstance,"gridX"|"gridY"|"rotation">):StoreLayoutSnapshot{
 return {...layout,instances:[...layout.instances,{id:"food_dining_test",catalogId,kind:"decoration",area:"interior",spaceId:"shop_floor",slotId:null,...place,level:1}]};
}
function legal(layout:StoreLayoutSnapshot):boolean{
 return validateStoreLayoutSnapshot(layout,definition).ok && validateStoreLayoutAccessibility(layout,definition).ok;
}
function validCounter(rotation:StoreModuleRotation):StoreLayoutSnapshot{
 for(const place of positions([rotation])){
   const candidate=layoutWithCounter(place);
   if(!legal(candidate))continue;
   const food=resolvePreparedFoodSpace(candidate,definition);
   if(food.ok&&food.stations.length===1)return candidate;
 }
 throw new Error("No actual counter with rotation "+rotation);
}

describe("PreparedFoodSpace actual committed fixture and fine route geometry",()=>{
  it("new catalog isolated; old v8/crowd modes do not get hot food furniture",()=>{
    const old=deriveCrowdShopDefinition(base.getStoreLayout());
    expect(old.modules.some(m=>m.id.includes("_hot_food")||m.id===FOOD_TABLE_CATALOG_ID)).toBe(false);
    expect(definition.modules.filter(m=>m.id.includes("_hot_food"))).toHaveLength(3);
    const counter=findStoreModuleCatalogEntry(definition,counterId)!;
    expect(counter).toMatchObject({footprint:{cellsX:10,cellsY:5},shelfCapacity:8,shelfSpecCostCents:HOT_FOOD_COUNTER_COST_CENTS,shelfEnforceCategories:true,productCategories:[PREPARED_FOOD_CATEGORY]});
    expect(findStoreModuleCatalogEntry(definition,FOOD_TABLE_CATALOG_ID)?.footprint).toEqual({cellsX:10,cellsY:5});
    expect(findStoreModuleCatalogEntry(definition,FOOD_BAR_CATALOG_ID)?.footprint).toEqual({cellsX:15,cellsY:5});
  });
  it("real counter can use both purchase ports and worker port on opposite sides for rotation 0 and 90, all actual graph points",()=>{
    for(const rotation of [0,90] as const){
      const layout=validCounter(rotation);
      const route=buildDynamicCustomerRoute(layout,definition,{crowdMode:true});
      const space=resolvePreparedFoodSpace(layout,definition,route);
      expect(space.ok).toBe(true);
      const s=space.stations[0]!;
      const byId=new Map(route.points.map(p=>[p.id,p.position]));
      for(const [id,p] of [[s.orderPointId,s.orderPoint],[s.pickupPointId,s.pickupPoint],[s.workerPointId,s.workerPoint]] as const){
        expect(byId.get(id)).toEqual(p);
        expect(id.startsWith("nav_")).toBe(true);
        expect(findCustomerRoutePath(route,route.entrancePointId,id)).not.toBeNull();
        expect(pointToRectDistance(p.x,p.y,s.rect)).toBeGreaterThanOrEqual(32);
      }
      expect(new Set([s.orderPointId,s.pickupPointId,s.workerPointId]).size).toBe(3);
      expect(Math.hypot(s.orderPoint.x-s.pickupPoint.x,s.orderPoint.y-s.pickupPoint.y)).toBeGreaterThanOrEqual(32);
      if(rotation===0){expect(s.orderPoint.y).toBeLessThan(s.rect.y);expect(s.pickupPoint.y).toBeLessThan(s.rect.y);expect(s.workerPoint.y).toBeGreaterThan(s.rect.y+s.rect.height);}
      else {expect(s.orderPoint.x).toBeLessThan(s.rect.x);expect(s.pickupPoint.x).toBeLessThan(s.rect.x);expect(s.workerPoint.x).toBeGreaterThan(s.rect.x+s.rect.width);}
    }
  });
  it("actual table/bar footprints block navigation while accessible seat slots are exclusive and real graph IDs",()=>{
    const counter=validCounter(0);
    for(const [catalogId,maxSeats] of [[FOOD_TABLE_CATALOG_ID,4],[FOOD_BAR_CATALOG_ID,3]] as const){
      let chosen:StoreLayoutSnapshot|null=null;
      for(const place of positions([0,90])){
        const candidate=addTable(counter,catalogId,place);
        if(!legal(candidate))continue;
        const food=resolvePreparedFoodSpace(candidate,definition);
        if(food.ok&&food.seats.length>=2){chosen=candidate;break;}
      }
      if(!chosen)throw new Error("No actual dining space "+catalogId);
      const space=resolvePreparedFoodSpace(chosen,definition);
      expect(space.seats.length).toBeGreaterThanOrEqual(2);expect(space.seats.length).toBeLessThanOrEqual(maxSeats);
      const fixture=chosen.instances.find(m=>m.id==="food_dining_test")!;
      const rect=getStoreModuleRect(findStoreModuleCatalogEntry(definition,catalogId)!,fixture,definition);
      expect(buildStoreAccessNavigation(chosen,definition).moduleBlockers).toContainEqual({instanceId:fixture.id,rect});
      expect(buildStoreAccessNavigation(chosen,definition).reachableCells.every(p=>pointToRectDistance(p.x,p.y,rect)>=32)).toBe(true);
      for(const seat of space.seats){
        expect(seat.id.startsWith("food_dining_test:")).toBe(true);expect(seat.pointId.startsWith("nav_")).toBe(true);
      }
      const assigned=[...space.seats.map(s=>s.pointId),...space.stations.flatMap(s=>[s.orderPointId,s.workerPointId,s.pickupPointId])];
      expect(new Set(assigned).size).toBe(assigned.length);
    }
  });
  it("actual shelf variant committed layout and capacity/fee use the existing economy settlement",()=>{
    const layout=validCounter(0);
    const service=StoreLayoutService.restore(layout,definition);
    const specs=resolveStoreShelfSpecs(service.exportSnapshot(),service.getDefinition());
    const food=ShopEconomy.createNew(mode,undefined,resolveStoreShelfSpecs(defaultLayout,definition));
    const before=food.getWalletBalanceCents();
    const spec=specs.find(s=>s.containerId===targetEntry.shelfContainerId)!;
    expect(spec.baseCapacity).toBe(8);
    food.settleStoreLayout({shopId:food.shopId,fees:[{targetId:target.id,amountCents:spec.specCostCents}],shelfSpecs:specs.map(s=>({containerId:s.containerId,baseCapacity:s.baseCapacity,allowedCategoryIds:s.allowedCategoryIds}))},{dayIndex:0,minuteOfDay:480});
    expect(food.getWalletBalanceCents()).toBe(before-HOT_FOOD_COUNTER_COST_CENTS);
    expect(food.getContainerCapacity(spec.containerId)).toBe(8);
    expect(food.getShelfAllowedCategoryIds(spec.containerId)).toEqual([PREPARED_FOOD_CATEGORY]);
    expect(food.isFoodStationContainer(spec.containerId)).toBe(true);
  });
  it("refuses layout with regular shelf accessibility but no three actual food ports",()=>{
    let bad:StoreLayoutSnapshot|null=null;
    for(const place of positions([0,90])){
      const candidate=layoutWithCounter(place);
      if(!legal(candidate))continue;
      const food=resolvePreparedFoodSpace(candidate,definition);
      if(!food.ok&&food.issues.some(x=>x.code==="ACCESS_FOOD_STATION_UNREACHABLE")){bad=candidate;break;}
    }
    if(!bad)throw new Error("Expected blocked worker port case");
    expect(()=>StoreLayoutService.restore(bad!,definition)).toThrow();
  });
});
