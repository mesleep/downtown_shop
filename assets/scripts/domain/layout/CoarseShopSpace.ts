/** TASK-027B: explicit opt-in room profile; legacy/default save read/write remain unchanged. */
import { appendPreparedFoodFacilityCatalog } from "./PreparedFoodFacilityCatalog";
import { createStorePlacementGridSpace, placementGridToCanonical, gridCellRect } from "./GridSpace";
import { validateStoreLayoutAccessibility } from "./StoreAccessibility";
import { buildDynamicCustomerRoute } from "./DynamicCustomerRoute";
import {
  canonicalizeStoreLayoutSnapshot, findStoreModuleCatalogEntry, getModuleFootprintCells,
  getStoreModuleRect, storeRectsOverlap, validateStoreLayoutSnapshot, validateStoreModulePlacement,
} from "./StoreLayoutRules";
import type {
  StoreFixedRegion, StoreInteriorPlacementGrid, StoreLayoutDefinition, StoreLayoutIssue,
  StoreLayoutSnapshot, StoreModuleCatalogEntry, StoreModuleInstance,
} from "./StoreLayoutTypes";

export const COARSE_SHOP_GRID: StoreInteriorPlacementGrid = Object.freeze({
  profile: "coarse80-v1", origin: Object.freeze({ x: 160, y: 32 }), cellSize: 80,
  cols: 8, initialRows: 7, maxRows: 8,
});

const fixed: readonly StoreFixedRegion[] = [
  {id:"wall_left",kind:"wall",displayName:"西侧墙体",rect:{x:0,y:0,width:160,height:704},accessPoint:null},
  {id:"wall_right",kind:"wall",displayName:"东侧墙体",rect:{x:800,y:0,width:160,height:704},accessPoint:null},
  {id:"wall_top",kind:"wall",displayName:"北侧墙体",rect:{x:160,y:672,width:640,height:32},accessPoint:null},
  {id:"wall_bottom_left",kind:"wall",displayName:"南侧左墙",rect:{x:160,y:0,width:240,height:32},accessPoint:null},
  {id:"wall_bottom_right",kind:"wall",displayName:"南侧右墙",rect:{x:560,y:0,width:240,height:32},accessPoint:null},
  {id:"entrance",kind:"entrance",displayName:"入口",rect:{x:400,y:0,width:160,height:192},accessPoint:{x:480,y:104,radius:56}},
  {id:"storage_rack",kind:"storage",displayName:"库存区",rect:{x:160,y:112,width:160,height:80},accessPoint:{x:240,y:86,radius:70}},
  {id:"checkout_counter",kind:"checkout",displayName:"收银台",rect:{x:640,y:112,width:160,height:160},accessPoint:{x:720,y:86,radius:70}},
];

/** Physical lengths are expressed in canonical 16px counts, not coarse indices. */
function coarseCatalogEntry(entry: StoreModuleCatalogEntry): StoreModuleCatalogEntry {
  if (entry.spaceId !== "shop_floor") return entry;
  let cols: number;
  if (entry.kind === "shelf") {
    // Explicit catalog sizing policy for the established default/variant IDs.
    // Preserve their identity, capacity, price, product category rules and visual key.
    cols = (entry.id.endsWith("_large") || entry.id === "shelf_snacks") ? 3 : 2;
  } else {
    cols = entry.id === "deco_rug" ? 2 : 1;
  }
  return {
    ...entry, footprint: { cellsX: cols * 5, cellsY: 5 },
    interactionPoint: entry.interactionPoint === null ? null
      : { ...entry.interactionPoint, x: cols * COARSE_SHOP_GRID.cellSize / 2, y: -26 },
  };
}

const defaultShelfCells: Readonly<Record<string, readonly [number, number]>> = {
  shop_shelf_snacks: [1, 3], shop_shelf_daily: [5, 4], shop_shelf_stationery: [2, 5],
};

/**
 * The production source definition remains immutable. This is a separate, explicitly
 * requested geometry derived at runtime; it should never be used to read an unmarked
 * historical snapshot.
 */
export function deriveCoarseShopDefinition(legacy: StoreLayoutDefinition): StoreLayoutDefinition {
  if (legacy.interiorPlacementGrid !== undefined || legacy.world.width !== 960 || legacy.world.height !== 704 || legacy.gridSize !== 16
    || legacy.extensions.length !== 1 || legacy.extensions[0]?.id !== "north_bay") {
    throw new Error("COARSE_SHOP_UNSUPPORTED_BASE_DEFINITION");
  }
  const modules = legacy.modules.map(coarseCatalogEntry);
  const extensions = legacy.extensions.map(extension => ({ ...extension, rect:{x:160,y:592,width:640,height:80} }));
  const geometry: StoreLayoutDefinition = {
    ...legacy, interiorPlacementGrid: COARSE_SHOP_GRID, fixedRegions: fixed.map(item => ({
      ...item, rect:{...item.rect}, accessPoint:item.accessPoint === null ? null : {...item.accessPoint},
    })), modules, extensions,
  };
  const space = createStorePlacementGridSpace(geometry, legacy.defaultLayout.unlockedRegions);
  const instances = legacy.defaultLayout.instances.map(instance => {
    if (instance.spaceId !== "shop_floor") return { ...instance };
    const entry = findStoreModuleCatalogEntry(geometry, instance.catalogId);
    const cell = entry?.shelfContainerId === null || entry?.shelfContainerId === undefined ? undefined : defaultShelfCells[entry.shelfContainerId];
    if (cell === undefined) throw new Error(`COARSE_SHOP_UNSUPPORTED_DEFAULT_INSTANCE:${instance.id}`);
    return { ...instance, ...placementGridToCanonical(space, geometry, cell[0], cell[1]) };
  });
  const defaultLayout = canonicalizeStoreLayoutSnapshot({ ...legacy.defaultLayout, schemaVersion:4, roomProfile:"coarse80-v1", instances });
  const strict = validateStoreLayoutSnapshot(defaultLayout, geometry);
  if (!strict.ok) throw new Error(`COARSE_SHOP_INVALID_DEFAULT:${strict.issues.map(issue=>issue.code).join(",")}`);
  const accessibility = validateStoreLayoutAccessibility(defaultLayout, geometry);
  if (!accessibility.ok) throw new Error(`COARSE_SHOP_UNREACHABLE_DEFAULT:${accessibility.issues.map(issue=>issue.code+":"+issue.instanceId+":"+issue.message).join(",")}`);
  buildDynamicCustomerRoute(defaultLayout, geometry);
  return { ...geometry, defaultLayout };
}

export type CoarseMigrationFailureCode = "INVALID_LEGACY_LAYOUT" | "UNREACHABLE_LEGACY_LAYOUT" | "UNSUPPORTED_DEFINITION"
  | "NO_ROOM" | "NO_VALID_LAYOUT" | "SEARCH_LIMIT";
export type CoarseMigrationResult =
  | { readonly ok: true; readonly profile: "coarse80-v1"; readonly snapshot: StoreLayoutSnapshot; readonly attempts: number }
  | { readonly ok: false; readonly code: CoarseMigrationFailureCode; readonly detail: string; readonly attempts: number };

/**
 * Geometry-only preview. Never writes a save, alters an input or drops an instance.
 * A caller must separately validate complete game state, in-flight customers and
 * mark the new save profile before committing. A failure does not imply fallback.
 */
export function migrateLegacyShopGeometry(raw: unknown, legacy: StoreLayoutDefinition, maxAttempts = 2000): CoarseMigrationResult {
  const fail = (code:CoarseMigrationFailureCode,detail:string,attempts=0):CoarseMigrationResult=>({ok:false,code,detail,attempts});
  const strict = validateStoreLayoutSnapshot(raw, legacy);
  if (!strict.ok) return fail("INVALID_LEGACY_LAYOUT",strict.issues.map((issue:StoreLayoutIssue)=>issue.code).join(","));
  const source = strict.snapshot;
  const oldAccess = validateStoreLayoutAccessibility(source,legacy);
  if (!oldAccess.ok) return fail("UNREACHABLE_LEGACY_LAYOUT",oldAccess.issues.map(issue=>issue.code).join(","));
  let target: StoreLayoutDefinition;
  try { target = deriveCoarseShopDefinition(legacy); }
  catch (error) { return fail("UNSUPPORTED_DEFINITION",String(error)); }
  const space = createStorePlacementGridSpace(target, source.unlockedRegions);
  const exterior = source.instances.filter(instance=>instance.spaceId !== "shop_floor");
  const interior = source.instances.filter(instance=>instance.spaceId === "shop_floor").slice()
    .sort((a,b)=> Number(b.kind==="shelf")-Number(a.kind==="shelf") || (a.id<b.id?-1:a.id>b.id?1:0));
  const choices: StoreModuleInstance[][] = [];
  let needed = 0;
  let available = 0;
  for (let y=0;y<space.rows;y++) for (let x=0;x<space.cols;x++) {
    const cell=gridCellRect(space,x,y);
    if (!target.fixedRegions.some(region=>storeRectsOverlap(cell,region.rect))) available++;
  }
  for (const instance of interior) {
    const prior = findStoreModuleCatalogEntry(legacy,instance.catalogId);
    const entry = findStoreModuleCatalogEntry(target,instance.catalogId);
    if (prior===undefined || entry===undefined) return fail("UNSUPPORTED_DEFINITION",instance.catalogId);
    const original=getStoreModuleRect(prior,instance,legacy);
    const size=getModuleFootprintCells(entry.footprint,instance.rotation);
    needed+=size.cellsX*size.cellsY/25;
    const candidates: {instance:StoreModuleInstance;distance:number;row:number;col:number}[]=[];
    for (let row=0;row<space.rows;row++) for (let col=0;col<space.cols;col++) {
      const candidate={...instance,...placementGridToCanonical(space,target,col,row)};
      if (validateStoreModulePlacement(candidate,target,[],{unlockedRegions:source.unlockedRegions}).length>0) continue;
      const next=getStoreModuleRect(entry,candidate,target);
      const dx=next.x+next.width/2-original.x-original.width/2;
      const dy=next.y+next.height/2-original.y-original.height/2;
      candidates.push({instance:candidate,distance:dx*dx+dy*dy,row,col});
    }
    candidates.sort((a,b)=>a.distance-b.distance||a.row-b.row||a.col-b.col);
    if (candidates.length===0) return fail("NO_ROOM",instance.id);
    choices.push(candidates.map(item=>item.instance));
  }
  if (needed>available) return fail("NO_ROOM",`需要 ${needed} 格，最多 ${available} 格可摆放。`);
  const limit = Math.max(1,Math.min(Number.isSafeInteger(maxAttempts)?maxAttempts:2000,10000));
  let attempts=0;
  let result:StoreLayoutSnapshot|null=null;
  const placed:StoreModuleInstance[]=[];
  function search(index:number):boolean {
    if (index===interior.length) {
      const candidate=canonicalizeStoreLayoutSnapshot({...source,schemaVersion:4,roomProfile:"coarse80-v1",instances:[...exterior,...placed]});
      if (!validateStoreLayoutSnapshot(candidate,target).ok || !validateStoreLayoutAccessibility(candidate,target).ok) return false;
      try { buildDynamicCustomerRoute(candidate,target); }
      catch { return false; }
      result=candidate; return true;
    }
    for (const option of choices[index] ?? []) {
      if (attempts>=limit) return false;
      attempts++;
      if (validateStoreModulePlacement(option,target,placed,{unlockedRegions:source.unlockedRegions}).length>0) continue;
      placed.push(option);
      const partial = validateStoreLayoutAccessibility({...source,instances:[...exterior,...placed]},target);
      if (partial.issues.every(issue=>issue.code === "ACCESS_SHELF_MISSING") && search(index+1)) return true;
      placed.pop();
    }
    return false;
  }
  search(0);
  if (result!==null) return {ok:true,profile:"coarse80-v1",snapshot:result,attempts};
  return fail(attempts>=limit?"SEARCH_LIMIT":"NO_VALID_LAYOUT","无法在保留全部家具和朝向的情况下满足占地及可达性；旧布局保持原样。",attempts);
}

/** Recognize even damaged v4/marked input so it cannot fall through legacy recovery. */
export function isMarkedCoarseShopLayout(raw: unknown): boolean {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw)
    && ((raw as Record<string,unknown>).schemaVersion === 4 || Object.prototype.hasOwnProperty.call(raw,"roomProfile"));
}

/** Exact profile is checked by strict layout validation; old shapes are never auto-migrated. */
export function resolveProfiledShopDefinition(raw: unknown, legacy: StoreLayoutDefinition): StoreLayoutDefinition {
  if (isMarkedCoarseShopLayout(raw) && legacy.interiorPlacementGrid === undefined) {
    return legacy.preparedFoodMode ? deriveCrowdShopDefinition(legacy) : deriveCoarseShopDefinition(legacy);
  }
  return legacy;
}

/** 035A opt-in additional variants, preserving the three stable inventory containers. */
export function deriveCrowdShopDefinition(legacy:StoreLayoutDefinition):StoreLayoutDefinition {
 const coarse=legacy.interiorPlacementGrid?legacy:deriveCoarseShopDefinition(legacy);
 if(coarse.customerCrowdMode)return coarse.preparedFoodMode ? appendPreparedFoodFacilityCatalog(coarse) : coarse;
 const variants:StoreModuleCatalogEntry[]=[];
 for(const container of Array.from(new Set(coarse.modules.filter(m=>m.kind==="shelf").map(m=>m.shelfContainerId)))){
   if(container===null)continue;
   const base=coarse.modules.find(m=>m.shelfContainerId===container&&m.id.endsWith("_large"))!;
   const prefix=base.id.replace(/_large$/,"");
   variants.push(
     {...base,id:prefix+"_island",displayName:"中央岛台 · "+base.displayName,artKey:"shelf_island",footprint:{cellsX:10,cellsY:10},interactionPoint:{x:80,y:-26,radius:70}},
     {...base,id:prefix+"_cold_upright",displayName:"立式冷柜 · "+base.displayName,artKey:"shelf_cold_upright",footprint:{cellsX:10,cellsY:5},interactionPoint:{x:80,y:-26,radius:70},productCategories:["category_drinks"],shelfEnforceCategories:true,shelfCapacity:40},
     {...base,id:prefix+"_cold_double",displayName:"双面冷柜 · "+base.displayName,artKey:"shelf_cold_double",footprint:{cellsX:10,cellsY:5},interactionPoint:{x:80,y:-26,radius:70},productCategories:["category_drinks"],shelfEnforceCategories:true,shelfCapacity:40},
   );
 }
 const crowd: StoreLayoutDefinition = {...coarse,customerCrowdMode:"crowd-v1",modules:[...coarse.modules,...variants]};
 return crowd.preparedFoodMode ? appendPreparedFoodFacilityCatalog(crowd) : crowd;
}
