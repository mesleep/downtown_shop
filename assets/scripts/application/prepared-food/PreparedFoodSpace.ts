import type { CustomerRouteDefinition, CustomerRoutePoint } from "../../domain/customer/CustomerRoutes";
import { buildDynamicCustomerRoute } from "../../domain/layout/DynamicCustomerRoute";
import { buildStoreAccessNavigation, squaredDistance } from "../../domain/layout/StoreAccessibility";
import { FOOD_BAR_TAG, isDiningFacility, isHotFoodCounter } from "../../domain/layout/PreparedFoodFacilityCatalog";
import { findStoreModuleCatalogEntry, getStoreModuleRect } from "../../domain/layout/StoreLayoutRules";
import type { StoreLayoutDefinition, StoreLayoutIssue, StoreLayoutSnapshot, StoreModuleRotation, StoreRect } from "../../domain/layout/StoreLayoutTypes";
import type { WorldPosition } from "../../domain/world/WorldPosition";
import type { FoodSeat, FoodStation } from "./PreparedFoodService";

export interface PreparedFoodStation extends FoodStation {
  readonly orderPointId: string;
  readonly workerPointId: string;
  readonly pickupPointId: string;
  readonly rect: StoreRect;
}
export interface PreparedFoodSeat extends FoodSeat {
  readonly pointId: string;
  readonly facilityId: string;
  readonly slot: string;
}
export interface PreparedFoodSpace {
  readonly ok: boolean;
  readonly stations: readonly PreparedFoodStation[];
  readonly seats: readonly PreparedFoodSeat[];
  readonly issues: readonly StoreLayoutIssue[];
  getStations():readonly PreparedFoodStation[];
  getSeats():readonly PreparedFoodSeat[];
  getAddonAccessPoints(containerId:string):readonly WorldPosition[];
}
type Side = "north"|"south"|"east"|"west";
const FRONT:Readonly<Record<StoreModuleRotation,Side>>={0:"south",90:"west",180:"north",270:"east"};
const OPPOSITE:Readonly<Record<Side,Side>>={south:"north",north:"south",east:"west",west:"east"};
const MIN_CLEARANCE=32, MAX_REACH=80;
const same=(a:WorldPosition,b:WorldPosition)=>a.x===b.x&&a.y===b.y;
const d2=(a:WorldPosition,b:WorldPosition)=>squaredDistance(a.x,a.y,b.x,b.y);
const copy=(p:WorldPosition):WorldPosition=>({x:p.x,y:p.y});
function localToWorld(rect:StoreRect,rotation:StoreModuleRotation,baseWidth:number,baseHeight:number,localX:number,localY:number):WorldPosition {
  const dx=localX-baseWidth/2,dy=localY-baseHeight/2;
  const [rx,ry]=rotation===90?[dy,-dx]:rotation===180?[-dx,-dy]:rotation===270?[-dy,dx]:[dx,dy];
  return {x:rect.x+rect.width/2+rx!,y:rect.y+rect.height/2+ry!};
}
function isOnFace(p:WorldPosition,rect:StoreRect,side:Side):boolean{
  const {x,y}=p;
  const span=side==="north"||side==="south"?x>=rect.x&&x<=rect.x+rect.width:y>=rect.y&&y<=rect.y+rect.height;
  const away=side==="north"?y-(rect.y+rect.height):side==="south"?rect.y-y:side==="east"?x-(rect.x+rect.width):rect.x-x;
  return span&&away>=MIN_CLEARANCE&&away<=MAX_REACH;
}

/**
 * Derive service locations from the same committed snapshot, fine navigation grid and
 * exact crowd route IDs used by customers. All returned endpoints are existing grid nodes.
 * Excludes other floor resource ports, ingress/exit/queue/waiting points and previously claimed endpoints.
 */
export function resolvePreparedFoodSpace(
  snapshot:StoreLayoutSnapshot,
  definition:StoreLayoutDefinition,
  actualRoute?:CustomerRouteDefinition,
):PreparedFoodSpace{
  const stations:PreparedFoodStation[]=[],seats:PreparedFoodSeat[]=[],issues:StoreLayoutIssue[]=[];
  const accessPoints=new Map<string,readonly WorldPosition[]>();
  const result=():PreparedFoodSpace=>({ok:issues.length===0,stations,seats,issues,
    getStations:()=>stations,getSeats:()=>seats,getAddonAccessPoints:id=>accessPoints.get(id)??[]});
  if(definition.preparedFoodMode!=="food-v1"||definition.customerCrowdMode!=="crowd-v1")return result();
  const instances=snapshot.instances.filter(m=>m.spaceId==="shop_floor").slice().sort((a,b)=>a.id.localeCompare(b.id));
  const modules=instances.flatMap(instance=>{
    const entry=findStoreModuleCatalogEntry(definition,instance.catalogId);
    return entry?[{instance,entry,rect:getStoreModuleRect(entry,instance,definition)}]:[];
  });
  const counters=modules.filter(m=>isHotFoodCounter(m.entry));
  const dining=modules.filter(m=>isDiningFacility(m.entry));
  let route:CustomerRouteDefinition;
  try { route=actualRoute??buildDynamicCustomerRoute(snapshot,definition,{crowdMode:true}); }
  catch(err){
    issues.push({code:"ACCESS_FOOD_STATION_UNREACHABLE",path:"$.food.routes",message:"热食/餐区路网不可达："+String(err)});return result();
  }
  const nav=buildStoreAccessNavigation(snapshot,definition);
  const reachableKeys=new Set(nav.reachableCells.map(c=>`${c.x},${c.y}`));
  const byId=new Map(route.points.map(p=>[p.id,p]));
  const excludedIds=new Set([route.entrancePointId,route.exitPointId,...route.queuePointIds,...route.waitingPointIds]);
  const forbidden=route.points.filter(p=>excludedIds.has(p.id)).map(p=>p.position);
  const candidateNodes=route.points.filter(p=>p.id.startsWith("nav_")&&reachableKeys.has(`${p.position.x},${p.position.y}`)&&!excludedIds.has(p.id));
  const reserved:WorldPosition[]=[];
  // Addon shopping only at existing real direction ports (legacy special endpoint if no crowd port).
  const otherPortPositions=new Map<string,WorldPosition[]>();
  for(const access of route.shelfAccessPoints){
    const ids=(access.ports?.length??0)>0?access.ports!.map(p=>p.pointId):[access.pointId];
    const points=ids.flatMap(id=>{const p=byId.get(id);return p?[copy(p.position)]:[];});
    otherPortPositions.set(access.containerId,points);
    if(!counters.some(m=>m.entry.shelfContainerId===access.containerId))accessPoints.set(access.containerId,points);
  }
  const centerDistance=(a:WorldPosition,b:WorldPosition)=>d2(a,b);
  function candidate(rect:StoreRect,target:WorldPosition,side:Side,extraForbidden:readonly WorldPosition[]):CustomerRoutePoint|null{
    return candidateNodes.filter(p=>isOnFace(p.position,rect,side)
      && d2(p.position,target)<=64*64
      && [...forbidden,...reserved,...extraForbidden].every(q=>d2(p.position,q)>=MIN_CLEARANCE*MIN_CLEARANCE))
      .sort((a,b)=>centerDistance(a.position,target)-centerDistance(b.position,target)||a.id.localeCompare(b.id))[0]??null;
  }
  const allOtherPorts=Array.from(otherPortPositions.entries()).flatMap(([id,points])=>counters.some(m=>m.entry.shelfContainerId===id)?[]:points);
  for(const {instance,entry,rect} of counters){
    const rotation=instance.rotation,front=FRONT[rotation],rear=OPPOSITE[front];
    const baseW=entry.footprint.cellsX*16,baseH=entry.footprint.cellsY*16;
    const ownForbidden=[...allOtherPorts];
    const order=candidate(rect,localToWorld(rect,rotation,baseW,baseH,baseW*.25,-40),front,ownForbidden);
    const pickup=candidate(rect,localToWorld(rect,rotation,baseW,baseH,baseW*.75,-40),front,[...ownForbidden,...(order?[order.position]:[])]);
    const worker=candidate(rect,localToWorld(rect,rotation,baseW,baseH,baseW*.5,baseH+40),rear,[...ownForbidden,...(order?[order.position]:[]),...(pickup?[pickup.position]:[])]);
    if(!order||!pickup||!worker||entry.shelfContainerId===null){
      issues.push({code:"ACCESS_FOOD_STATION_UNREACHABLE",path:`$.instances[${instance.id}].foodStation`,instanceId:instance.id,
        message:"热食柜需正面两处点餐/取餐与背面员工站位，至少各留一个可达通道。"});
      continue;
    }
    reserved.push(order.position,pickup.position,worker.position);
    stations.push({id:instance.id,containerId:entry.shelfContainerId,orderPoint:copy(order.position),pickupPoint:copy(pickup.position),workerPoint:copy(worker.position),
      orderPointId:order.id,pickupPointId:pickup.id,workerPointId:worker.id,rect:{...rect}});
  }
  for(const {instance,entry,rect} of dining){
    const rotation=instance.rotation,front=FRONT[rotation],rear=OPPOSITE[front];
    const bw=entry.footprint.cellsX*16,bh=entry.footprint.cellsY*16;
    const slots=entry.tags.includes(FOOD_BAR_TAG)
      ? [{side:front,x:bw/6,y:-40,id:"front_1"},{side:front,x:bw/2,y:-40,id:"front_2"},{side:front,x:bw*5/6,y:-40,id:"front_3"}]
      : [{side:front,x:bw/4,y:-40,id:"front_1"},{side:front,x:bw*3/4,y:-40,id:"front_2"},
         {side:rear,x:bw/4,y:bh+40,id:"rear_1"},{side:rear,x:bw*3/4,y:bh+40,id:"rear_2"}];
    const before=seats.length;
    for(const slot of slots){
      const node=candidate(rect,localToWorld(rect,rotation,bw,bh,slot.x,slot.y),slot.side,allOtherPorts);
      if(!node)continue;
      reserved.push(node.position);
      seats.push({id:instance.id+":"+slot.id,facilityId:instance.id,slot:slot.id,pointId:node.id,position:copy(node.position)});
    }
    if(seats.length===before)issues.push({code:"ACCESS_DINING_SEAT_UNREACHABLE",path:`$.instances[${instance.id}].seats`,instanceId:instance.id,message:"餐桌/吧台没有可达座位，请留出相邻通道。"});
  }
  // No duplicate coordinates even if a route has multiple aliases for a grid point.
  if(reserved.some((p,i)=>reserved.slice(0,i).some(q=>same(p,q))))throw new Error("FOOD_SPACE_DUPLICATE_POSITION");
  return result();
}
