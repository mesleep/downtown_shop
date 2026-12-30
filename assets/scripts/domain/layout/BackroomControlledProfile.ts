/** Explicitly controlled v17 candidate: fixed production geometry; not free-layout v5. */
import {deriveCrowdShopDefinition} from "./CoarseShopSpace";
import {createStorePlacementGridSpace,placementGridToCanonical} from "./GridSpace";
import {validateBackroomPrototype, deriveBackroomPartition,type BackroomRack,type BackroomZoning} from "./BackroomGeometryPrototype";
import type {StoreLayoutDefinition,StoreLayoutSnapshot,StoreModuleRotation} from "./StoreLayoutTypes";
export const BACKROOM_MODE="backroom-layout-v1" as const;
export const BACKROOM_MAIN_KEY="town_shop.save.backroom-layout.main.v1";
export const BACKROOM_BACKUP_KEY="town_shop.save.backroom-layout.backup.v1";
export const BACKROOM_FIXED_ZONING:BackroomZoning=Object.freeze({boundaryRow:4,doorCol:4,publicUses:Object.freeze([])});
export const BACKROOM_FIXED_RACKS:readonly BackroomRack[]=Object.freeze([
 Object.freeze({id:"warehouse_base",kind:"base40" as const,col:0,row:6,rotation:0 as const}),
 Object.freeze({id:"warehouse_small",kind:"small40" as const,col:2,row:6,rotation:0 as const}),
 Object.freeze({id:"warehouse_wide",kind:"wide80" as const,col:5,row:6,rotation:0 as const}),
]);
export const BACKROOM_MARKER=Object.freeze({schemaVersion:1 as const,mode:BACKROOM_MODE,zoning:BACKROOM_FIXED_ZONING,racks:BACKROOM_FIXED_RACKS});
export type BackroomMarker=typeof BACKROOM_MARKER;
export function isControlledBackroom(definition:StoreLayoutDefinition):boolean{return definition.backroomLayoutMode===BACKROOM_MODE;}
/** Keep old config immutable and select the experimentally validated legal starter layout. */
export function buildControlledBackroomDefinition(legacy:StoreLayoutDefinition):{definition:StoreLayoutDefinition;capacity:number}{
 if(isControlledBackroom(legacy))throw Error("BACKROOM_PROFILE_ALREADY_DERIVED");
 const coarse=deriveCrowdShopDefinition(legacy),grid=createStorePlacementGridSpace(coarse);
 const positions:Readonly<Record<string,{col:number;row:number;rotation:StoreModuleRotation}>>={
  shelf_snacks_main:{col:0,row:0,rotation:270},shelf_daily_main:{col:1,row:2,rotation:0},shelf_stationery_main:{col:4,row:2,rotation:0},
 };
 const layout:StoreLayoutSnapshot={...coarse.defaultLayout,instances:coarse.defaultLayout.instances.map(i=>{
  if(i.area!=="interior")return {...i};const a=positions[i.id];if(!a)throw Error("BACKROOM_UNKNOWN_STARTER_INSTANCE:"+i.id);
  return {...i,catalogId:i.catalogId+"_small",...placementGridToCanonical(grid,coarse,a.col,a.row),rotation:a.rotation};
 })};
 const proof=validateBackroomPrototype(layout,coarse,BACKROOM_FIXED_ZONING,BACKROOM_FIXED_RACKS,0);
 if(!proof.ok)throw Error("BACKROOM_INVALID_STARTER:"+proof.issues.map(i=>i.code+":"+i.detail).join(";"));
 return {definition:{...proof.physicalDefinition,backroomLayoutMode:BACKROOM_MODE,defaultLayout:layout},capacity:proof.warehouse.capacity};
}
/** Strict controlled floor geometry: no accidental editor/restore change to fixed warehouse/door or current business fixtures. Exterior can still be edited. */
export function matchesControlledBackroomFloor(snapshot:StoreLayoutSnapshot,definition:StoreLayoutDefinition):boolean{
 if(!isControlledBackroom(definition))return true;
 const key=(s:StoreLayoutSnapshot)=>s.instances.filter(i=>i.area==="interior").slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(i=>[i.id,i.catalogId,i.kind,i.area,i.spaceId,i.slotId,i.gridX,i.gridY,i.rotation,i.level]);
 return snapshot.schemaVersion===4&&snapshot.roomProfile==="coarse80-v1"&&snapshot.unlockedRegions.length===0&&JSON.stringify(key(snapshot))===JSON.stringify(key(definition.defaultLayout));
}
/** A customer-only restriction; never feed this definition to WorldNavigation or employee work. */
export function controlledCustomerDefinition(snapshot:StoreLayoutSnapshot,physical:StoreLayoutDefinition):StoreLayoutDefinition {
 if(!isControlledBackroom(physical))return physical;
 if(!matchesControlledBackroomFloor(snapshot,physical))throw Error("BACKROOM_FIXED_FLOOR_REQUIRED");
 const r=deriveBackroomPartition(snapshot,physical,BACKROOM_FIXED_ZONING);
 if(!r.ok)throw Error("BACKROOM_PARTITION_INVALID");
 return {...physical,fixedRegions:[...physical.fixedRegions,{id:"prototype_customer_rear_mask",kind:"wall",displayName:"顾客后场禁入",rect:r.partition.rearRect,accessPoint:null}]};
}
