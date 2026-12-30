import { describe, expect, it } from "vitest";
import { deriveCoarseShopDefinition, migrateLegacyShopGeometry } from "../../../assets/scripts/domain/layout/CoarseShopSpace";
import { getBuiltinStoreLayoutDefinition } from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import { canonicalToPlacementGrid, createStorePlacementGridSpace, createStoreFloorGridSpace, placementGridToCanonical, worldToGridCell } from "../../../assets/scripts/domain/layout/GridSpace";
import { findStoreModuleCatalogEntry, getStoreModuleRect, validateStoreLayoutSnapshot, validateStoreModulePlacement } from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import { validateStoreLayoutAccessibility } from "../../../assets/scripts/domain/layout/StoreAccessibility";
import { buildDynamicCustomerRoute } from "../../../assets/scripts/domain/layout/DynamicCustomerRoute";
import { resolveStoreShelfSpecs } from "../../../assets/scripts/domain/layout/StoreShelfSpecs";
import { findCustomerRoutePath } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { buildShopRuntimeRegion } from "../../../assets/scripts/application/layout/StoreRuntimeRegion";
import { sweepPlayerMovement } from "../../../assets/scripts/application/world/PlayerCollision";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import type { StoreModuleInstance, StoreLayoutSnapshot } from "../../../assets/scripts/domain/layout/StoreLayoutTypes";

const legacy=getBuiltinStoreLayoutDefinition();
function lamp(id:string,gridX:number,gridY:number):StoreModuleInstance {
  return {id,catalogId:"deco_warm_lamp",kind:"decoration",area:"interior",spaceId:"shop_floor",slotId:null,gridX,gridY,rotation:0,level:1};
}
function withLamps(lamps:readonly StoreModuleInstance[]):StoreLayoutSnapshot {
  return {...legacy.defaultLayout,instances:[...legacy.defaultLayout.instances,...lamps]};
}

describe("027B production coarse space (opt-in)",()=>{
  it("derives 80px 8×7/8×8 placement lattice while preserving legacy/exterior 16px and grid conversion",()=>{
    const before=JSON.stringify(legacy);
    const definition=deriveCoarseShopDefinition(legacy);
    const grid=createStorePlacementGridSpace(definition);
    expect(grid).toMatchObject({cellSize:80,cols:8,rows:7,origin:{x:160,y:32}});
    expect(createStorePlacementGridSpace(definition,["north_bay"]).rows).toBe(8);
    expect(createStoreFloorGridSpace(definition)).toMatchObject({cellSize:16,cols:60,rows:44});
    expect(placementGridToCanonical(grid,definition,5,3)).toEqual({gridX:35,gridY:17});
    expect(canonicalToPlacementGrid(grid,definition,{gridX:35,gridY:17})).toEqual({gridX:5,gridY:3});
    expect(canonicalToPlacementGrid(grid,definition,{gridX:36,gridY:17})).toBeNull();
    expect(worldToGridCell(grid,159,31)).toEqual({gridX:-1,gridY:-1});
    expect(definition.exterior).toEqual(legacy.exterior);
    expect(JSON.stringify(legacy)).toBe(before);
  });
  it("real default route reaches shelves, exit, queue; retains old inventory specs",()=>{
    const definition=deriveCoarseShopDefinition(legacy);
    const snapshot=definition.defaultLayout;
    expect(validateStoreLayoutSnapshot(snapshot,definition).ok).toBe(true);
    expect(validateStoreLayoutAccessibility(snapshot,definition)).toMatchObject({ok:true});
    const route=buildDynamicCustomerRoute(snapshot,definition);
    for (const point of [...route.queuePointIds,...route.shelfAccessPoints.map(item=>item.pointId),route.exitPointId]) {
      expect(findCustomerRoutePath(route,route.entrancePointId,point)).not.toBeNull();
    }
    expect(route.queuePointIds).toHaveLength(3);
    expect(resolveStoreShelfSpecs(snapshot,definition)).toEqual(resolveStoreShelfSpecs(legacy.defaultLayout,legacy));
  });
  it("central rules reject off-grid, door, overlap and locked row; real 1×3 rotation spans precisely three cells",()=>{
    const definition=deriveCoarseShopDefinition(legacy);
    const grid=createStorePlacementGridSpace(definition);
    const instances=definition.defaultLayout.instances;
    const shelf=instances.find(item=>item.id==="shelf_snacks_main")!;
    const entry=findStoreModuleCatalogEntry(definition,shelf.catalogId)!;
    const rotated={...shelf,...placementGridToCanonical(grid,definition,1,4), rotation:90 as const};
    expect(getStoreModuleRect(entry,rotated,definition)).toMatchObject({width:80,height:240});
    expect(validateStoreModulePlacement(rotated,definition,instances)).toEqual([]);
    const rotatedSnapshot={...definition.defaultLayout,instances:instances.map(item=>item.id===rotated.id?rotated:item)};
    expect(validateStoreLayoutAccessibility(rotatedSnapshot,definition).ok).toBe(true);
    const actual=buildShopRuntimeRegion(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"),rotatedSnapshot,definition);
    const obstacle=actual.obstacles.find(item=>item.id===rotated.id)!;
    expect(obstacle).toMatchObject({x:240,y:352,width:80,height:240});
    for (const y of [392,472,552]) {
      expect(sweepPlayerMovement(actual,{x:200,y},{x:140,y:0},1).position.x).toBeLessThan(240);
    }
    expect(validateStoreModulePlacement({...shelf,gridX:shelf.gridX+1},definition,instances).map(item=>item.code)).toContain("LAYOUT_INVALID_GRID_COORDINATE");
    const bad={...lamp("deco",0,0),...placementGridToCanonical(grid,definition,3,0)};
    expect(validateStoreModulePlacement(bad,definition,instances).map(item=>item.code)).toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    expect(validateStoreModulePlacement({...bad,gridX:shelf.gridX,gridY:shelf.gridY},definition,instances).map(item=>item.code)).toContain("LAYOUT_OVERLAPS_MODULE");
    const north={...lamp("north",0,0),...placementGridToCanonical(grid,definition,7,7)};
    expect(validateStoreModulePlacement(north,definition,instances).map(item=>item.code)).toContain("LAYOUT_AREA_LOCKED");
    expect(validateStoreModulePlacement(north,definition,instances,{unlockedRegions:["north_bay"]})).toEqual([]);
  });
  it("real runtime collision blocks furniture and north row until physically unlocked; fixed interactions follow new rects",()=>{
    const definition=deriveCoarseShopDefinition(legacy);
    const snapshot=definition.defaultLayout;
    const base=PRODUCTION_GAME_CONFIG.getRegion("scene_shop");
    const locked=buildShopRuntimeRegion(base,snapshot,definition);
    const unlocked=buildShopRuntimeRegion(base,{...snapshot,unlockedRegions:["north_bay"]},definition);
    const northStart={x:760,y:550};
    const step={x:0,y:120};
    expect(sweepPlayerMovement(locked,northStart,step,1).position.y).toBeLessThan(592);
    expect(sweepPlayerMovement(unlocked,northStart,step,1).position.y).toBeGreaterThan(592);
    const shelfStart={x:280,y:230};
    expect(sweepPlayerMovement(locked,shelfStart,{x:0,y:200},1).position.y).toBeLessThan(272);
    expect(locked.interactions.find(item=>item.id==="shop_checkout")?.position).toEqual({x:720,y:86});
    expect(locked.interactions.find(item=>item.id==="shop_storage")?.position).toEqual({x:240,y:86});
    expect(validateStoreLayoutAccessibility({...snapshot,unlockedRegions:["north_bay"]},definition).ok).toBe(true);
  });
  it("strict migration preserves IDs, exterior, catalog rotation/levels, unlocked row, inventory metadata and determinism",()=>{
    const old=withLamps([{...lamp("preserve-lamp",4,20),level:3}]);
    const input={...old,instances:old.instances.map(item=>item.id==="shelf_snacks_main"?{...item,gridY:24,rotation:90 as const}:item),unlockedRegions:["north_bay"]};
    const frozen=JSON.stringify(input);
    const result=migrateLegacyShopGeometry(input,legacy);
    expect(result.ok,result.ok?"":result.detail).toBe(true);
    if(!result.ok) return;
    const again=migrateLegacyShopGeometry({...input,instances:[...input.instances].reverse()},legacy);
    expect(again).toEqual(result);
    expect(JSON.stringify(input)).toBe(frozen);
    expect(result.snapshot.unlockedRegions).toEqual(input.unlockedRegions);
    const withoutPositions=(item:StoreModuleInstance)=>{const {gridX,gridY,...rest}=item;return rest;};
    expect(result.snapshot.instances.map(withoutPositions).sort((a,b)=>a.id.localeCompare(b.id)))
      .toEqual(input.instances.map(withoutPositions).sort((a,b)=>a.id.localeCompare(b.id)));
    expect(result.snapshot.instances.filter(item=>item.area==="exterior")).toEqual(input.instances.filter(item=>item.area==="exterior"));
    const definition=deriveCoarseShopDefinition(legacy);
    expect(resolveStoreShelfSpecs(result.snapshot,definition)).toEqual(resolveStoreShelfSpecs(input,legacy));
    expect(validateStoreLayoutAccessibility(result.snapshot,definition).ok).toBe(true);
  });
  it("typed conflict refuses full but formerly legal legacy room with no deletion, and invalid old layouts do not fallback",()=>{
    const lamps:Array<StoreModuleInstance>=[];
    // 45 single fine-grid lamps along top/west wall margins, outside service paths.
    for(let x=2;x<57;x++) {
      const instance=lamp("old-"+x,x,41);
      if(validateStoreModulePlacement(instance,legacy,[...legacy.defaultLayout.instances,...lamps],{unlockedRegions:["north_bay"]}).length===0) lamps.push(instance);
    }
    expect(lamps.length).toBeGreaterThan(45);
    const input={...withLamps(lamps),unlockedRegions:["north_bay"]};
    expect(validateStoreLayoutSnapshot(input,legacy).ok).toBe(true);
    expect(validateStoreLayoutAccessibility(input,legacy).ok).toBe(true);
    const before=JSON.stringify(input);
    expect(migrateLegacyShopGeometry(input,legacy)).toMatchObject({ok:false,code:"NO_ROOM"});
    expect(JSON.stringify(input)).toBe(before);
    expect(migrateLegacyShopGeometry({...input,instances:[]},legacy)).toMatchObject({ok:false,code:"INVALID_LEGACY_LAYOUT"});
  });
});
