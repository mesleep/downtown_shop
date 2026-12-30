/** Actual geometry and region transitions for the employee market route. No player navigation mutation. */
import type {RegionDefinition} from "../../domain/world/RegionDefinition";
import type {WorldPosition} from "../../domain/world/WorldPosition";
import type {GameConfigRegistry} from "../../domain/config/ConfigRegistry";
import type {StoreLayoutSnapshot,StoreLayoutDefinition} from "../../domain/layout/StoreLayoutTypes";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell} from "../../domain/layout/StoreAccessibility";
import {buildShopRuntimeRegion} from "../layout/StoreRuntimeRegion";
export const PROCUREMENT_ROUTE_REVISION="market-walk-v1" as const;
export const PROCUREMENT_CLEARANCE=32;
export interface ProcurementPortal {readonly doorId:string;readonly targetRegionId:string;readonly targetSpawnId:string;readonly spawn:WorldPosition}
export interface ProcurementLeg {readonly id:"shop_out"|"street_out"|"market_out"|"market_return"|"street_return"|"shop_return";readonly regionId:string;readonly points:readonly WorldPosition[];readonly portal:ProcurementPortal|null}
export interface ProcurementRoute {readonly revision:typeof PROCUREMENT_ROUTE_REVISION;readonly legs:readonly ProcurementLeg[];readonly distance:number;readonly marketPoint:WorldPosition;readonly warehousePoint:WorldPosition}
export interface ProcurementGeometry {readonly config:GameConfigRegistry;readonly snapshot:StoreLayoutSnapshot;readonly definition:StoreLayoutDefinition}
const p=(x:number,y:number):WorldPosition=>({x,y});
const dist=(a:WorldPosition,b:WorldPosition)=>Math.hypot(a.x-b.x,a.y-b.y);
const same=(a:WorldPosition,b:WorldPosition)=>dist(a,b)<1e-6;
const coord=(a:WorldPosition)=>{if(!Number.isFinite(a.x)||!Number.isFinite(a.y))throw Error("PROCUREMENT_INVALID_POSITION");return {x:a.x,y:a.y};};
export function procurementRegion(g:ProcurementGeometry,id:string):RegionDefinition{return id==="scene_shop"?buildShopRuntimeRegion(g.config.getRegion(id),g.snapshot,g.definition):g.config.getRegion(id);}
export function procurementSegmentClear(region:RegionDefinition,a:WorldPosition,b:WorldPosition):boolean {
 const c=PROCUREMENT_CLEARANCE,w=region.gridWidth*region.tileSize,h=region.gridHeight*region.tileSize;
 return [a,b].every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.x>=c&&q.x<=w-c&&q.y>=c&&q.y<=h-c)&&isSegmentClearOfRects(a,b,region.obstacles,c);
}
function findShopPath(g:ProcurementGeometry,from:WorldPosition,to:StoreAccessCell):WorldPosition[]{
 const region=procurementRegion(g,"scene_shop"),nav=buildStoreAccessNavigation(g.snapshot,g.definition),cells=nav.reachableCells,key=(q:StoreAccessCell)=>q.gx+":"+q.gy;
 const by=new Map(cells.map(c=>[key(c),c])),start=cells.slice().sort((a,b)=>dist(a,from)-dist(b,from)||a.gy-b.gy||a.gx-b.gx).find(c=>procurementSegmentClear(region,from,c));
 if(!start||!by.has(key(to)))throw Error("PROCUREMENT_SHOP_ROUTE_BLOCKED");
 const queue=[start],prev=new Map<string,string|null>([[key(start),null]]);
 for(let i=0;i<queue.length;i++){const c=queue[i]!;if(key(c)===key(to))break;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]] as const){const n=by.get((c.gx+dx)+":"+(c.gy+dy));if(n&&!prev.has(key(n))&&procurementSegmentClear(region,c,n)){prev.set(key(n),key(c));queue.push(n);}}}
 if(!prev.has(key(to)))throw Error("PROCUREMENT_SHOP_ROUTE_BLOCKED");
 const out:WorldPosition[]=[];let k:string|null=key(to);while(k!==null){out.push(coord(by.get(k)!));k=prev.get(k)??null;}out.reverse();if(!same(from,out[0]!))out.unshift(coord(from));return out;
}
function portal(g:ProcurementGeometry,regionId:string,doorId:string,position:WorldPosition):ProcurementPortal{
 const source=procurementRegion(g,regionId),door=source.doors.find(d=>d.id===doorId);
 if(!door||!door.enabled||dist(position,door)>door.interactionRadius)throw Error("PROCUREMENT_PORTAL_BLOCKED:"+doorId);
 const target=procurementRegion(g,door.targetRegionId),spawn=target.spawns.find(s=>s.id===door.targetSpawnId)?.position;
 if(!spawn||!procurementSegmentClear(target,spawn,spawn))throw Error("PROCUREMENT_TARGET_SPAWN_BLOCKED:"+doorId);
 return {doorId,targetRegionId:target.id,targetSpawnId:door.targetSpawnId,spawn:coord(spawn)};
}
function leg(g:ProcurementGeometry,id:ProcurementLeg["id"],regionId:string,points:readonly WorldPosition[],doorId?:string):ProcurementLeg{
 if(!points.length)throw Error("PROCUREMENT_EMPTY_LEG");
 const region=procurementRegion(g,regionId);for(let i=0;i<points.length;i++)if(!procurementSegmentClear(region,points[Math.max(0,i-1)]!,points[i]!))throw Error("PROCUREMENT_ROUTE_BLOCKED:"+id+":"+i);
 return {id,regionId,points:points.map(coord),portal:doorId?portal(g,regionId,doorId,points.at(-1)!):null};
}
export function procurementLegDistance(l:ProcurementLeg):number{return l.points.slice(1).reduce((sum,q,i)=>sum+dist(l.points[i]!,q),0);}
export function buildEmployeeProcurementRoute(g:ProcurementGeometry,start:WorldPosition):ProcurementRoute{
 const nav=buildStoreAccessNavigation(g.snapshot,g.definition),report=validateStoreLayoutAccessibility(g.snapshot,g.definition);
 const shop=procurementRegion(g,"scene_shop"),exit=shop.doors.find(d=>d.id==="shop_to_street");
 if(!exit||!report.ok||!report.storageReachCell)throw Error("PROCUREMENT_SHOP_INVALID");
 const doorCell=nav.reachableCells.slice().sort((a,b)=>dist(a,exit)-dist(b,exit)||a.gy-b.gy||a.gx-b.gx).find(c=>dist(c,exit)<=exit.interactionRadius);
 if(!doorCell)throw Error("PROCUREMENT_SHOP_DOOR_BLOCKED");
 const a=leg(g,"shop_out",shop.id,findShopPath(g,start,doorCell),"shop_to_street");
 const streetIn=a.portal!.spawn,streetMarket=p(1344,372);
 const b=leg(g,"street_out","scene_old_street",[streetIn,p(704,690),p(1080,690),p(1080,355),streetMarket],"street_to_market");
 const marketIn=b.portal!.spawn,marketPoint=p(650,330);
 const market=procurementRegion(g,"scene_market"),counter=market.interactions.find(i=>i.id==="supplier_market"&&i.type==="supplier");
 if(!counter||dist(counter.position,marketPoint)>counter.interactionRadius)throw Error("PROCUREMENT_MARKET_COUNTER_MISSING");
 const c=leg(g,"market_out","scene_market",[marketIn,p(530,416),p(540,330),marketPoint]);
 const d=leg(g,"market_return","scene_market",[marketPoint,p(540,330),p(530,416),marketIn],"market_to_street");
 const e=leg(g,"street_return","scene_old_street",[d.portal!.spawn,p(1080,355),p(1080,690),p(704,690),streetIn],"street_to_shop");
 const f=leg(g,"shop_return","scene_shop",findShopPath(g,e.portal!.spawn,report.storageReachCell));
 const legs=[a,b,c,d,e,f];
 return {revision:PROCUREMENT_ROUTE_REVISION,legs,distance:legs.reduce((sum,l)=>sum+procurementLegDistance(l),0),marketPoint,warehousePoint:coord(report.storageReachCell)};
}
/** Move only along a validated leg. A portal can be crossed only after its actual endpoint is reached. */
export function advanceProcurementLeg(g:ProcurementGeometry,l:ProcurementLeg,position:WorldPosition,nextPoint:number,budget:number){
 if(!Number.isFinite(budget)||budget<=0||!Number.isInteger(nextPoint)||nextPoint<1||nextPoint>l.points.length)throw Error("PROCUREMENT_INVALID_PROGRESS");
 let at=coord(position),index=nextPoint,left=budget,moved=0;const trace=[coord(at)];const region=procurementRegion(g,l.regionId);
 while(index<l.points.length&&left>1e-8){const target=l.points[index]!,distance=dist(at,target);if(distance<1e-8){index++;continue;}const n=Math.min(distance,left),next=p(at.x+(target.x-at.x)*n/distance,at.y+(target.y-at.y)*n/distance);
  if(!procurementSegmentClear(region,at,next))throw Error("PROCUREMENT_SEGMENT_OBSTRUCTED");
  at=next;trace.push(coord(at));moved+=n;left-=n;if(n>=distance-1e-8)index++;
 }
 return {position:at,nextPoint:index,moved,trace,arrived:index===l.points.length};
}

/** Reverse only the already travelled portion of an outbound leg; portal return is genuine. */
export function abortEmployeeProcurementRoute(g:ProcurementGeometry,route:ProcurementRoute,legIndex:1|2,position:WorldPosition,nextPoint:number):readonly ProcurementLeg[]{
 const original=route.legs[legIndex]!,prefix=original.points.slice(0,nextPoint).reverse();
 const pts=[coord(position),...prefix.filter((q,i)=>i!==0||!same(q,position))];
 const back=leg(g,legIndex===1?"street_return":"market_return",original.regionId,pts,legIndex===1?"street_to_shop":"market_to_street");
 return [back,...route.legs.slice(legIndex===1?5:4)];
}
