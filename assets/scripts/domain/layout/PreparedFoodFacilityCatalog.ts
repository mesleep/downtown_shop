import type { StoreLayoutDefinition, StoreModuleCatalogEntry } from "./StoreLayoutTypes";

/** Stable IDs/art keys; geometry is the actual committed coarse facility, not a parallel simulation. */
export const FOOD_COUNTER_SUFFIX = "_hot_food";
export const FOOD_TABLE_CATALOG_ID = "deco_dining_table";
export const FOOD_BAR_CATALOG_ID = "deco_dining_bar";
export const FOOD_TABLE_TAG = "food_table";
export const FOOD_BAR_TAG = "food_bar";
export const HOT_FOOD_CATEGORY = "category_prepared_food";
export const HOT_FOOD_COUNTER_CAPACITY = 8;
export const HOT_FOOD_COUNTER_COST_CENTS = 8000;
export const foodCounterCatalogId = (baseId:string):string => baseId.replace(/_large$/, "")+FOOD_COUNTER_SUFFIX;
export function isHotFoodCounter(entry: Pick<StoreModuleCatalogEntry,"kind"|"id"|"productCategories">): boolean {
  return entry.kind==="shelf" && entry.id.endsWith(FOOD_COUNTER_SUFFIX) && entry.productCategories.includes(HOT_FOOD_CATEGORY);
}
export function isDiningFacility(entry: Pick<StoreModuleCatalogEntry,"kind"|"tags">): boolean {
  return entry.kind==="decoration" && (entry.tags.includes(FOOD_TABLE_TAG)||entry.tags.includes(FOOD_BAR_TAG));
}
function dining(id:string,name:string,widthCells:number,tag:string): StoreModuleCatalogEntry {
  return {
    id, kind:"decoration", area:"interior",spaceId:"shop_floor",slotIds:[],displayName:name,
    footprint:{cellsX:widthCells,cellsY:5},spriteAssetId:id,artKey:id,rotatable:true,
    productCategories:[],shelfContainerId:null,shelfCapacity:null,shelfSpecCostCents:null,shelfEnforceCategories:false,
    interactionPoint:null,tags:[tag],effects:[],
  };
}
export function appendPreparedFoodFacilityCatalog(definition:StoreLayoutDefinition):StoreLayoutDefinition {
  if(definition.preparedFoodMode!=="food-v1"||definition.customerCrowdMode!=="crowd-v1"||definition.interiorPlacementGrid?.cellSize!==80)return definition;
  if(definition.modules.some(m=>isHotFoodCounter(m)))return definition;
  const containers=Array.from(new Set(definition.modules.flatMap(m=>m.kind==="shelf"&&m.shelfContainerId!==null?[m.shelfContainerId]:[])));
  const counters=containers.map(containerId=>{
    const base=definition.modules.find(m=>m.shelfContainerId===containerId&&m.id.endsWith("_large"));
    if(!base)throw new Error("FOOD_COUNTER_NO_BASE:"+containerId);
    const id=foodCounterCatalogId(base.id);
    return {...base,id,displayName:"热食柜台 · "+base.displayName,artKey:"shelf_hot_food",spriteAssetId:"shelf_hot_food",
      footprint:{cellsX:10,cellsY:5},interactionPoint:{x:80,y:-26,radius:70},productCategories:[HOT_FOOD_CATEGORY],
      shelfCapacity:HOT_FOOD_COUNTER_CAPACITY,shelfSpecCostCents:HOT_FOOD_COUNTER_COST_CENTS,shelfEnforceCategories:true};
  });
  return {...definition,modules:[...definition.modules,...counters,dining(FOOD_TABLE_CATALOG_ID,"四座餐桌",10,FOOD_TABLE_TAG),dining(FOOD_BAR_CATALOG_ID,"三座窗吧台",15,FOOD_BAR_TAG)]};
}
