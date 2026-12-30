/** 039C2/042: independent geometry candidate only. Never commits or charges for facilities. */
import { validateBackroomPrototype, type BackroomValidated, type BackroomIssue, type BackroomRack, type BackroomZoning } from "./BackroomGeometryPrototype";
import { gridCellRect, isGridCellInSpace } from "./GridSpace";
import { storeRectsOverlap } from "./StoreLayoutRules";
import { isSegmentClearOfRects, STORE_ACCESS_CORRIDOR_CLEARANCE_PX, type StoreAccessCell, type StoreAccessPoint } from "./StoreAccessibility";
import { crowdSegmentClear } from "../customer/CustomerCrowdMovement";
import { findCustomerRoutePath, type CustomerRouteDefinition } from "../customer/CustomerRoutes";
import type { StoreLayoutDefinition, StoreLayoutSnapshot, StoreModuleRotation, StoreRect, StoreFixedRegion } from "./StoreLayoutTypes";
import type { RestSlotEvidence } from "../employee/EmployeeEndurance";

export type BackroomRestKind="rest_chair"|"rest_area"|"rest_premium";
type Recovery=RestSlotEvidence["recoveryUnitsPerMinute"];
export interface BackroomRestCatalogEntry {readonly kind:BackroomRestKind;readonly name:string;readonly cols:number;readonly rows:number;readonly slots:number;readonly recoveryUnitsPerMinute:Recovery;readonly installCostCents:number}
export const BACKROOM_REST_CATALOG:readonly BackroomRestCatalogEntry[]=Object.freeze([
  Object.freeze({kind:"rest_chair",name:"休息椅",cols:1,rows:1,slots:1,recoveryUnitsPerMinute:120,installCostCents:1500}),
  Object.freeze({kind:"rest_area",name:"员工休息区",cols:2,rows:1,slots:2,recoveryUnitsPerMinute:180,installCostCents:3500}),
  Object.freeze({kind:"rest_premium",name:"高级休息区",cols:2,rows:2,slots:2,recoveryUnitsPerMinute:220,installCostCents:7000}),
]);
export const REST_SLOT_CLEARANCE=STORE_ACCESS_CORRIDOR_CLEARANCE_PX;
export const REST_SLOT_MIN_SPACING=REST_SLOT_CLEARANCE*2;
export interface BackroomRestFacility {readonly id:string;readonly kind:BackroomRestKind;readonly col:number;readonly row:number;readonly rotation:StoreModuleRotation}
export interface BackroomRestSlot {
  readonly slotId:string;readonly facilityId:string;readonly localId:string;readonly position:StoreAccessCell;
  readonly recoveryUnitsPerMinute:Recovery;readonly pathFromEntrance:readonly string[];
}
export interface BackroomRestFacilityGeometry {
  readonly instance:BackroomRestFacility;readonly catalog:BackroomRestCatalogEntry;readonly rect:StoreRect;readonly slots:readonly BackroomRestSlot[];
}
export interface BackroomRestValidated extends BackroomValidated {
  readonly restFacilities:readonly BackroomRestFacilityGeometry[];readonly restSlots:readonly BackroomRestSlot[];
}
export type BackroomRestValidation=BackroomRestValidated|{readonly ok:false;readonly issues:readonly BackroomIssue[]};
const validId=(id:unknown):id is string=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
const contained=(a:StoreRect,b:StoreRect)=>a.x>=b.x&&a.y>=b.y&&a.x+a.width<=b.x+b.width&&a.y+a.height<=b.y+b.height;
const inside=(p:StoreAccessPoint,r:StoreRect)=>p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
const distance=(a:StoreAccessPoint,b:StoreAccessPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
type Side="north"|"south"|"east"|"west";
const side:Readonly<Record<StoreModuleRotation,Side>>={0:"south",90:"west",180:"north",270:"east"};
function rotatedPoint(r:StoreRect,w:number,h:number,x:number,y:number,rotation:StoreModuleRotation):StoreAccessPoint{
  const dx=x-w/2,dy=y-h/2;
  const [rx,ry]=rotation===90?[dy,-dx]:rotation===180?[-dx,-dy]:rotation===270?[-dy,dx]:[dx,dy];
  return {x:r.x+r.width/2+rx!,y:r.y+r.height/2+ry!};
}
function onFace(p:StoreAccessPoint,r:StoreRect,s:Side):boolean{
  const along=s==="north"||s==="south"?p.x>=r.x&&p.x<=r.x+r.width:p.y>=r.y&&p.y<=r.y+r.height;
  const gap=s==="north"?p.y-r.y-r.height:s==="south"?r.y-p.y:s==="east"?p.x-r.x-r.width:r.x-p.x;
  return along&&gap>=REST_SLOT_CLEARANCE&&gap<=64;
}
function pathFromEntrance(route:CustomerRouteDefinition,c:StoreAccessPoint):readonly string[]|null{
  for(const q of route.points.filter(p=>distance(p.position,c)<1e-7)){
    const path=findCustomerRoutePath(route,route.entrancePointId,q.id);if(path)return path;
  }return null;
}
type Placed={instance:BackroomRestFacility;catalog:BackroomRestCatalogEntry;rect:StoreRect};
const issue=(code:string,detail:string,instanceId?:string):BackroomIssue=>({...(instanceId?{instanceId}:{}),code,detail});

/** Remove swept edges through the feet of reserved/occupied seats; no parallel navigation algorithm. */
export function restRouteAroundOccupied(route:CustomerRouteDefinition,occupied:readonly StoreAccessPoint[]):CustomerRouteDefinition{
  const points=new Map(route.points.map(p=>[p.id,p.position]));
  return {...route,edges:route.edges.filter(e=>{
    const a=points.get(e.fromId),b=points.get(e.toId);return !!a&&!!b&&crowdSegmentClear(a,b,occupied);
  })};
}
function requiredServicePoints(base:BackroomValidated):readonly StoreAccessPoint[]{
  return [base.warehouse.loadingPoint,...base.warehouse.racks.map(r=>r.reachCell),...base.staffServicePaths.map(p=>p.reachCell)];
}
function slotsKeepServiceReachable(base:BackroomValidated,slots:readonly BackroomRestSlot[]):boolean{
  const route=restRouteAroundOccupied(base.staffRoute,slots.map(s=>s.position));
  return requiredServicePoints(base).every(p=>!!pathFromEntrance(route,p));
}
/** Deterministic slot search: preserve actual assets and all warehouse/public services under full rest occupancy. */
export function resolveBackroomRestSpace(snapshot:StoreLayoutSnapshot,definition:StoreLayoutDefinition,zoning:BackroomZoning,racks:readonly BackroomRack[],
  warehouseQuantity:number,facilities:readonly BackroomRestFacility[]):BackroomRestValidation{
  const before=validateBackroomPrototype(snapshot,definition,zoning,racks,warehouseQuantity);
  if(!before.ok)return before;
  if(!Array.isArray(facilities))return {ok:false,issues:[issue("INVALID_REST_FACILITY","休息设施须为候选数组。")]};
  if(facilities.length===0)return {...before,restFacilities:[],restSlots:[]};
  const issues:BackroomIssue[]=[],p=before.partition,placed:Placed[]=[];
  const ids=new Set([...snapshot.instances.map(i=>i.id),...before.physicalDefinition.fixedRegions.map(r=>r.id),"prototype_customer_rear_mask"]);
  if(facilities.some(f=>!f||!validId(f.id)))return {ok:false,issues:[issue("INVALID_REST_FACILITY","休息设施须为合法的唯一稳定ID。")]};
  for(const raw of [...facilities].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
    const cat=BACKROOM_REST_CATALOG.find(c=>c.kind===raw.kind);
    if(!cat||Object.keys(raw).sort().join(",")!=="col,id,kind,rotation,row"||ids.has(raw.id)||![0,90,180,270].includes(raw.rotation)||!isGridCellInSpace(p.grid,raw.col,raw.row)){
      issues.push(issue("INVALID_REST_FACILITY","休息设施目录/ID/占地/朝向不合法。",raw.id));continue;
    }
    ids.add(raw.id);
    const anchor=gridCellRect(p.grid,raw.col,raw.row),turned=raw.rotation===90||raw.rotation===270;
    const rect={x:anchor.x,y:anchor.y,width:80*(turned?cat.rows:cat.cols),height:80*(turned?cat.cols:cat.rows)};
    if(!contained(rect,p.rearRect)){issues.push(issue("REST_NOT_REAR","员工休息设施必须完全位于已解锁后场。",raw.id));continue;}
    if(storeRectsOverlap(rect,p.doorKeepout)){issues.push(issue("REST_DOOR_KEEP_OUT","休息设施不能堵门。",raw.id));continue;}
    if(before.staffNavigation.blockers.some(r=>storeRectsOverlap(rect,r))||placed.some(r=>storeRectsOverlap(rect,r.rect))){
      issues.push(issue("REST_COLLISION","休息设施与实际仓架、隔断或其他设施重叠。",raw.id));continue;
    }
    placed.push({instance:{...raw},catalog:{...cat},rect});
  }
  if(issues.length)return {ok:false,issues};
  // The original backroom validator reconstructs all routes with the new solid furniture, not the old empty floor.
  const obstacles:StoreFixedRegion[]=placed.map(r=>({id:r.instance.id,kind:"wall",displayName:r.catalog.name,rect:r.rect,accessPoint:null}));
  const full=validateBackroomPrototype(snapshot,{...definition,fixedRegions:[...definition.fixedRegions,...obstacles]},zoning,racks,warehouseQuantity);
  if(!full.ok)return full;
  const validated:BackroomValidated=full;
  const servicePoints=requiredServicePoints(full);
  const specs:{choices:BackroomRestSlot[]}[]=[];
  for(const f of placed){
    for(let n=0;n<f.catalog.slots;n++){
      const localId="slot_"+(n+1),slotId=f.instance.id+":"+localId;
      const x=(n+.5)*f.catalog.cols*80/f.catalog.slots,desired=rotatedPoint(f.rect,f.catalog.cols*80,f.catalog.rows*80,x,-40,f.instance.rotation);
      const candidates=full.staffNavigation.reachableCells.filter(c=>inside(c,p.rearRect)&&!inside(c,p.doorKeepout)&&
        distance(c,desired)<=30&&onFace(c,f.rect,side[f.instance.rotation])&&
        servicePoints.every(q=>distance(c,q)>=REST_SLOT_MIN_SPACING))
        .sort((a,b)=>distance(a,desired)-distance(b,desired)||a.gy-b.gy||a.gx-b.gx);
      const choices=candidates.flatMap(c=>{const path=pathFromEntrance(full.staffRoute,c);return path?[{slotId,facilityId:f.instance.id,localId,position:{...c},recoveryUnitsPerMinute:f.catalog.recoveryUnitsPerMinute,pathFromEntrance:[...path]}]:[];});
      if(!choices.length)issues.push(issue("REST_SLOT_UNREACHABLE","休息槽没有真实可达且避开服务/门口的脚位。",f.instance.id));
      specs.push({choices});
    }
  }
  if(issues.length)return {ok:false,issues};
  const selected:BackroomRestSlot[]=[];let attempts=0;
  function solve(i:number):boolean{
    if(++attempts>10000)return false;
    if(i===specs.length){
      if(!slotsKeepServiceReachable(validated,selected))return false;
      // With all peer slots reserved, every particular slot must still be reachable.
      return selected.every(s=>!!pathFromEntrance(restRouteAroundOccupied(validated.staffRoute,selected.filter(t=>t!==s).map(t=>t.position)),s.position));
    }
    for(const s of specs[i]!.choices)if(selected.every(t=>distance(s.position,t.position)>=REST_SLOT_MIN_SPACING)){
      selected.push(s);if(solve(i+1))return true;selected.pop();
    }return false;
  }
  if(!solve(0))return {ok:false,issues:[issue("REST_SLOT_CONFLICT","全部座位同时占用时，休息槽间距或实际仓储/员工路线不足。")]};
  return {...full,restFacilities:placed.map(f=>({...f,slots:selected.filter(s=>s.facilityId===f.instance.id)})),restSlots:selected};
}

export interface RestRoute {readonly points:readonly StoreAccessPoint[];readonly lengthPx:number}
/** Start at real staff feet; connect only a swept-safe nearby node. No entrance teleport. */
export function findRestSlotRoute(space:BackroomRestValidated,feet:StoreAccessPoint,slotId:string,occupied:readonly StoreAccessPoint[]=[]):RestRoute|null{
  const slot=space.restSlots.find(s=>s.slotId===slotId);
  const world=space.staffNavigation.world;
  if(!slot||!Number.isFinite(feet.x)||!Number.isFinite(feet.y)||feet.x<REST_SLOT_CLEARANCE||feet.y<REST_SLOT_CLEARANCE||feet.x>world.width-REST_SLOT_CLEARANCE||feet.y>world.height-REST_SLOT_CLEARANCE||
      !isSegmentClearOfRects(feet,feet,space.staffNavigation.blockers,REST_SLOT_CLEARANCE)||!crowdSegmentClear(feet,feet,occupied))return null;
  if(distance(feet,slot.position)<1e-7)return {points:[{x:feet.x,y:feet.y}],lengthPx:0};
  const route=restRouteAroundOccupied(space.staffRoute,occupied),nodes=new Map(route.points.map(n=>[n.id,n.position]));
  const ends=route.points.filter(n=>distance(n.position,slot.position)<1e-7);
  let best:RestRoute|null=null;
  const starts=route.points.filter(n=>distance(n.position,feet)<=48&&isSegmentClearOfRects(feet,n.position,space.staffNavigation.blockers,REST_SLOT_CLEARANCE)&&crowdSegmentClear(feet,n.position,occupied))
    .sort((a,b)=>distance(a.position,feet)-distance(b.position,feet)||a.id.localeCompare(b.id));
  for(const from of starts)for(const end of ends){const path=findCustomerRoutePath(route,from.id,end.id);if(!path)continue;
    const points:StoreAccessPoint[]=[{x:feet.x,y:feet.y}];for(const id of path){const p=nodes.get(id)!;if(distance(points.at(-1)!,p)>1e-7)points.push({x:p.x,y:p.y});}
    const lengthPx=points.reduce((n,p,i)=>n+(i?distance(points[i-1]!,p):0),0);
    if(!best||lengthPx<best.lengthPx-1e-7)best={points,lengthPx};
  }
  return best;
}
