import {BACKROOM_FIXED_RACKS,BACKROOM_FIXED_ZONING,buildControlledBackroomDefinition} from "./BackroomControlledProfile";
import type {BackroomRack,BackroomZoning} from "./BackroomGeometryPrototype";
import {resolveBackroomRestSpace,BACKROOM_REST_CATALOG,type BackroomRestFacility,type BackroomRestValidation} from "./BackroomRestFacilityPrototype";
import type {StoreLayoutDefinition,StoreLayoutSnapshot} from "./StoreLayoutTypes";

export const FLEXIBLE_BACKROOM_MODE="flexible-backroom-v1" as const;
export const FLEXIBLE_BACKROOM_MAIN_KEY="town_shop.save.flexible-backroom.main.v1",FLEXIBLE_BACKROOM_BACKUP_KEY="town_shop.save.flexible-backroom.backup.v1";
export interface FlexibleBackroomPlan {readonly schemaVersion:1;readonly mode:typeof FLEXIBLE_BACKROOM_MODE;readonly zoning:BackroomZoning;readonly racks:readonly BackroomRack[];readonly rest:readonly BackroomRestFacility[];readonly nextSerial:number}
export const FLEXIBLE_STARTER_PLAN:FlexibleBackroomPlan=Object.freeze({schemaVersion:1,mode:FLEXIBLE_BACKROOM_MODE,zoning:BACKROOM_FIXED_ZONING,racks:BACKROOM_FIXED_RACKS,rest:Object.freeze([]),nextSerial:1});
export const isFlexibleBackroom=(definition:StoreLayoutDefinition)=>definition.flexibleBackroomPlan!==undefined;
export const isBackroomFixture=(id:string)=>id.startsWith("prototype_partition_")||id.startsWith("warehouse_")||id.startsWith("rest_paid_");
export const rackPrice=(kind:BackroomRack["kind"])=>kind==="base40"?0:kind==="small40"?1000:2000;
export const facilityPrice=(kind:BackroomRestFacility["kind"])=>BACKROOM_REST_CATALOG.find(c=>c.kind===kind)?.installCostCents??0;
export const fixturePrice=(f:BackroomRack|BackroomRestFacility)=>f.kind.startsWith("rest_")?facilityPrice(f.kind as BackroomRestFacility["kind"]):rackPrice(f.kind as BackroomRack["kind"]);
export const fixtureTarget=(f:BackroomRack|BackroomRestFacility)=>"warehouse-install:"+f.id+":"+f.kind;
function exact(raw:unknown,keys:string):raw is Record<string,unknown>{return !!raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.keys(raw).sort().join(",")===keys;}
const integer=(n:unknown):n is number=>Number.isSafeInteger(n);
const rotation=(r:unknown):r is 0|90|180|270=>r===0||r===90||r===180||r===270;
const sorted=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0;
/** Untrusted save/UI payload, no implicit defaulting, extra keys or paid ID reuse. */
export function readFlexibleBackroomPlan(raw:unknown):FlexibleBackroomPlan{
 if(!exact(raw,"mode,nextSerial,racks,rest,schemaVersion,zoning")||raw.schemaVersion!==1||raw.mode!==FLEXIBLE_BACKROOM_MODE||!integer(raw.nextSerial)||raw.nextSerial<1||raw.nextSerial>1000000||!Array.isArray(raw.racks)||!Array.isArray(raw.rest)||raw.racks.length>24||raw.rest.length>8)throw Error("非法后仓计划");
 const z=raw.zoning;if(!exact(z,"boundaryRow,doorCol,publicUses")||!integer(z.boundaryRow)||!integer(z.doorCol)||!Array.isArray(z.publicUses)||z.publicUses.length>64)throw Error("非法后仓分区");
 const publicUses=z.publicUses.map(u=>{
  if(!exact(u,"col,row,use")||!integer(u.col)||!integer(u.row)||!["retail","checkout","dining","shared"].includes(String(u.use)))throw Error("非法营业用途");
  return {col:u.col,row:u.row,use:u.use as BackroomZoning["publicUses"][number]["use"]};
 }).sort((a,b)=>a.row-b.row||a.col-b.col);
 const nextSerial=raw.nextSerial;
 const ids=new Set<string>(),serials=new Set<number>();
 const fixture=(f:unknown,isRest:boolean)=>{
  if(!exact(f,"col,id,kind,rotation,row")||typeof f.id!=="string"||typeof f.kind!=="string"||!integer(f.col)||!integer(f.row)||!rotation(f.rotation)||ids.has(f.id))throw Error("非法后仓设施");
  const free=BACKROOM_FIXED_RACKS.find(r=>r.id===f.id);
  if(free){if(isRest||free.kind!==f.kind)throw Error("基础仓储模板不符");}
  else {const match=(isRest?/^rest_paid_([1-9]\d*)$/:/^warehouse_paid_([1-9]\d*)$/).exec(f.id);const serial=Number(match?.[1]);if(!match||!integer(serial)||serial>=nextSerial||serials.has(serial))throw Error("非法后仓设施编号");serials.add(serial);}
  if(isRest? !BACKROOM_REST_CATALOG.some(c=>c.kind===f.kind):!["base40","small40","wide80"].includes(f.kind)||f.kind==="base40"&&f.id!=="warehouse_base")throw Error("非法后仓目录");
  ids.add(f.id);return {id:f.id,kind:f.kind,col:f.col,row:f.row,rotation:f.rotation};
 };
 const racks=raw.racks.map(f=>fixture(f,false) as BackroomRack).sort(sorted),rest=raw.rest.map(f=>fixture(f,true) as BackroomRestFacility).sort(sorted);
 if(racks.filter(r=>r.kind==="base40").length!==1)throw Error("必须保留基础取货架");
 return {schemaVersion:1,mode:FLEXIBLE_BACKROOM_MODE,zoning:{boundaryRow:z.boundaryRow,doorCol:z.doorCol,publicUses},racks,rest,nextSerial:raw.nextSerial};
}
export function makeFlexibleBackroomBase(legacy:StoreLayoutDefinition):StoreLayoutDefinition{
 if(isFlexibleBackroom(legacy))return legacy;
 const fixed=buildControlledBackroomDefinition(legacy).definition;
 const {backroomLayoutMode:_mode,...base}=fixed;
 return {...base,flexibleBackroomPlan:FLEXIBLE_STARTER_PLAN,fixedRegions:base.fixedRegions.filter(r=>!isBackroomFixture(r.id))};
}
/** Rebuild from the present committed or proposed front layout; discard only generated IDs. */
export function resolveFlexibleBackroom(snapshot:StoreLayoutSnapshot,definition:StoreLayoutDefinition,raw:unknown,quantity=0):BackroomRestValidation{
 if(!isFlexibleBackroom(definition))throw Error("FLEXIBLE_BACKROOM_MODE_REQUIRED");
 const plan=readFlexibleBackroomPlan(raw);
 const proof=resolveBackroomRestSpace(snapshot,{...definition,flexibleBackroomPlan:plan,fixedRegions:definition.fixedRegions.filter(r=>!isBackroomFixture(r.id))},plan.zoning,plan.racks,quantity,plan.rest);
 return proof;
}
export function flexibleFixtureFees(before:FlexibleBackroomPlan,after:FlexibleBackroomPlan):{targetId:string;amountCents:number}[]{
 if(after.nextSerial<before.nextSerial)throw Error("后仓设施编号不得回退");
 const old=new Map([...before.racks,...before.rest].map(f=>[f.id,f]));
 const fees:{targetId:string;amountCents:number}[]=[];
 for(const f of [...after.racks,...after.rest]){
  const prev=old.get(f.id);if(prev){if(prev.kind!==f.kind)throw Error("已安装设施不可换型；先移除再安装");continue;}
  const serial=Number(f.id.split("_").at(-1));
  if(!integer(serial)||serial<before.nextSerial||serial>=after.nextSerial)throw Error("不可重复使用旧设施编号");
  const price=fixturePrice(f);if(!price)throw Error("非法新增基础仓架");
  fees.push({targetId:fixtureTarget(f),amountCents:price});
 }
 return fees.sort((a,b)=>a.targetId.localeCompare(b.targetId));
}
