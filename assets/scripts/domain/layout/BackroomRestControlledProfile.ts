import {BACKROOM_FIXED_RACKS,BACKROOM_FIXED_ZONING,isControlledBackroom,matchesControlledBackroomFloor} from "./BackroomControlledProfile";
import {BACKROOM_REST_CATALOG,resolveBackroomRestSpace,type BackroomRestValidated,type BackroomRestFacility} from "./BackroomRestFacilityPrototype";
import type {StoreLayoutDefinition,StoreLayoutSnapshot} from "./StoreLayoutTypes";
export const BACKROOM_REST_MODE="backroom-rest-v1" as const;
export const BACKROOM_REST_MAIN_KEY="town_shop.save.backroom-rest.main.v1",BACKROOM_REST_BACKUP_KEY="town_shop.save.backroom-rest.backup.v1";
export const CONTROLLED_REST_CHAIR:BackroomRestFacility=Object.freeze({id:"controlled_rest_chair",kind:"rest_chair",col:3,row:6,rotation:0});
export const CONTROLLED_REST_BAY="backroom_rest_bay_01";
export const REST_INSTALL_TARGET="rest-install:controlled_rest_chair:backroom_rest_bay_01",REST_INSTALL_PRICE=BACKROOM_REST_CATALOG.find(c=>c.kind==="rest_chair")!.installCostCents;
export interface BackroomRestMarker {readonly schemaVersion:1;readonly mode:typeof BACKROOM_REST_MODE;readonly installation:null|{readonly instanceId:string;readonly bayId:string;readonly purchaseTransactionId:string}}
export function isControlledBackroomRest(definition:StoreLayoutDefinition):boolean{return definition.backroomRestMode===BACKROOM_REST_MODE;}
/** Strip only fixtures of this exact controlled template, and rebuild from the proven fixed layout. */
export function resolveControlledRestSpace(snapshot:StoreLayoutSnapshot,definition:StoreLayoutDefinition,installed:boolean,quantity:number):BackroomRestValidated{
 if(!isControlledBackroom(definition)||!isControlledBackroomRest(definition)||!matchesControlledBackroomFloor(snapshot,definition))throw Error("REST_FIXED_TEMPLATE_REQUIRED");
 const fixedIds=new Set([...BACKROOM_FIXED_RACKS.map(r=>r.id),"prototype_partition_0","prototype_partition_1",CONTROLLED_REST_CHAIR.id]);
 const base={...definition,fixedRegions:definition.fixedRegions.filter(r=>!fixedIds.has(r.id))};
 const proof=resolveBackroomRestSpace(snapshot,base,BACKROOM_FIXED_ZONING,BACKROOM_FIXED_RACKS,quantity,installed?[CONTROLLED_REST_CHAIR]:[]);
 if(!proof.ok||proof.warehouse.capacity!==160)throw Error("REST_GEOMETRY_INVALID:"+(proof.ok?"capacity":proof.issues.map(i=>i.code).join(",")));
 return proof;
}
export const restMarker=(receipt:string|null):BackroomRestMarker=>({schemaVersion:1,mode:BACKROOM_REST_MODE,installation:receipt?{instanceId:CONTROLLED_REST_CHAIR.id,bayId:CONTROLLED_REST_BAY,purchaseTransactionId:receipt}:null});
