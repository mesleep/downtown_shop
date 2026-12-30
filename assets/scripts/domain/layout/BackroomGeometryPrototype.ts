/** TASK-042 geometry-only candidate. NOT a saved profile or runtime configuration. */
import { createStorePlacementGridSpace, gridCellRect, gridCellsCoveredByRect, isGridCellInSpace, type GridSpace } from "./GridSpace";
import { findStoreModuleCatalogEntry, getStoreModuleRect, storeRectsOverlap, validateStoreLayoutSnapshot } from "./StoreLayoutRules";
import { buildStoreAccessNavigation, validateStoreLayoutAccessibility, isSegmentClearOfRects, STORE_ACCESS_CORRIDOR_CLEARANCE_PX, STORE_ACCESS_ROUTE_CLEARANCE_PX, type StoreAccessNavigation, type StoreAccessCell, type StoreAccessPoint } from "./StoreAccessibility";
import { buildDynamicCustomerRoute } from "./DynamicCustomerRoute";
import { findCustomerRoutePath, type CustomerRouteDefinition } from "../customer/CustomerRoutes";
import type { StoreLayoutDefinition, StoreLayoutSnapshot, StoreFixedRegion, StoreRect, StoreModuleRotation } from "./StoreLayoutTypes";

export type BackroomPublicUse = "retail"|"checkout"|"dining"|"shared";
export interface BackroomZoning { readonly boundaryRow:number;readonly doorCol:number;readonly publicUses:readonly {readonly col:number;readonly row:number;readonly use:BackroomPublicUse}[] }
export type BackroomRackKind = "base40"|"small40"|"wide80";
export interface BackroomRack {readonly id:string;readonly kind:BackroomRackKind;readonly col:number;readonly row:number;readonly rotation:StoreModuleRotation}
export interface BackroomPartition {readonly grid:GridSpace;readonly frontRect:StoreRect;readonly rearRect:StoreRect;readonly wallRects:readonly StoreRect[];readonly doorRect:StoreRect;readonly doorKeepout:StoreRect;readonly frontCellCount:number;readonly rearCellCount:number;readonly rearRatio:number;readonly boundaryY:number;readonly publicUses:readonly BackroomZoning["publicUses"][number][]}
export interface BackroomIssue {readonly code:string;readonly detail:string;readonly instanceId?:string}
export type BackroomPartitionResult={readonly ok:true;readonly partition:BackroomPartition}|{readonly ok:false;readonly issues:readonly BackroomIssue[]};
const uses=new Set<BackroomPublicUse>(["retail","checkout","dining","shared"]);
const validRotation=(r:number):r is StoreModuleRotation=>[0,90,180,270].includes(r);
const issue=(code:string,detail:string,instanceId?:string):BackroomIssue=>instanceId===undefined?{code,detail}:{code,detail,instanceId};
const rect=(x:number,y:number,width:number,height:number):StoreRect=>({x,y,width,height});
const contained=(inner:StoreRect,outer:StoreRect)=>inner.x>=outer.x&&inner.y>=outer.y&&inner.x+inner.width<=outer.x+outer.width&&inner.y+inner.height<=outer.y+outer.height;
const pointInRect=(p:StoreAccessPoint,r:StoreRect)=>p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
const key=(x:number,y:number)=>x+":"+y;
const fixed=(id:string,r:StoreRect,kind:StoreFixedRegion["kind"]="wall",accessPoint:StoreFixedRegion["accessPoint"]=null):StoreFixedRegion=>({id,kind,displayName:id,rect:r,accessPoint});
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;

/** Placement rectangles and true collision are a single source; the rear mask is usage only. */
export function deriveBackroomPartition(snapshot:StoreLayoutSnapshot,definition:StoreLayoutDefinition,zoning:BackroomZoning):BackroomPartitionResult{
 const fail=(code:string,detail:string):BackroomPartitionResult=>({ok:false,issues:[issue(code,detail)]});
 const grid=createStorePlacementGridSpace(definition,snapshot.unlockedRegions),p=definition.interiorPlacementGrid;
 if(!p||p.cellSize!==80||definition.gridSize!==16||grid.cols!==8||![7,8].includes(grid.rows))return fail("UNSUPPORTED_GRID","需显式80px粗格定义。");
 if(!zoning||!Number.isSafeInteger(zoning.boundaryRow)||zoning.boundaryRow<4||zoning.boundaryRow>grid.rows-2||!Number.isSafeInteger(zoning.doorCol)||zoning.doorCol<0||zoning.doorCol>=grid.cols||!Array.isArray(zoning.publicUses))return fail("INVALID_PARTITION","前场至少4行、后场至少2行，门列合法。");
 const b=zoning.boundaryRow,d=zoning.doorCol,cell=80,x=grid.origin.x,y=grid.origin.y,w=grid.cols*cell,by=y+b*cell,doorX=x+d*cell;
 const frontRect=rect(x,y,w,b*cell),rearRect=rect(x,by,w,(grid.rows-b)*cell);
 const doorRect=rect(doorX,by-8,cell,16),doorKeepout=rect(doorX,by-cell,cell,cell*2);
 const walls=[rect(x,by-8,doorX-x,16),rect(doorX+cell,by-8,x+w-doorX-cell,16)].filter(r=>r.width>0);
 const publicUses:BackroomZoning["publicUses"][number][]=[];const keys=new Set<string>();
 for(const use of zoning.publicUses){
  if(!use||!isGridCellInSpace(grid,use.col,use.row)||use.row>=b||!uses.has(use.use)||keys.has(key(use.col,use.row)))return fail("INVALID_PUBLIC_USE","前场用途必须为唯一已解锁的粗格。");
  keys.add(key(use.col,use.row));publicUses.push({col:use.col,row:use.row,use:use.use});
 }
 publicUses.sort((a,b)=>a.row-b.row||a.col-b.col);
 return {ok:true,partition:{grid,frontRect,rearRect,wallRects:walls,doorRect,doorKeepout,frontCellCount:grid.cols*b,rearCellCount:grid.cols*(grid.rows-b),rearRatio:(grid.rows-b)/grid.rows,boundaryY:by,publicUses}};
}
export interface BackroomRackGeometry {readonly id:string;readonly kind:BackroomRackKind;readonly rect:StoreRect;readonly access:StoreAccessPoint;readonly capacity:number}
export interface BackroomRackAccess extends BackroomRackGeometry{readonly reachCell:StoreAccessCell;readonly path:readonly string[]}
export interface BackroomValidated {
 readonly ok:true;readonly partition:BackroomPartition;readonly physicalDefinition:StoreLayoutDefinition;readonly customerDefinition:StoreLayoutDefinition;
 readonly staffNavigation:StoreAccessNavigation;readonly customerNavigation:StoreAccessNavigation;readonly staffRoute:CustomerRouteDefinition;readonly customerRoute:CustomerRouteDefinition;
 readonly staffServicePaths:readonly {readonly serviceId:string;readonly reachCell:StoreAccessCell;readonly path:readonly string[]}[];
 readonly warehouse:{readonly capacity:number;readonly currentQuantity:number;readonly free:number;readonly racks:readonly BackroomRackAccess[];readonly loadingPoint:StoreAccessCell};
}
export type BackroomValidation=BackroomValidated|{readonly ok:false;readonly issues:readonly BackroomIssue[]};
const rackCatalog:Readonly<Record<BackroomRackKind,{readonly cols:number;readonly capacity:number}>>={base40:{cols:1,capacity:40},small40:{cols:1,capacity:40},wide80:{cols:2,capacity:80}};
function rackGeometry(grid:GridSpace,r:BackroomRack):BackroomRackGeometry|null {
 const c=r&&Object.prototype.hasOwnProperty.call(rackCatalog,r.kind)?rackCatalog[r.kind]:undefined;if(!c||typeof r.id!=="string"||!r.id.trim()||!validRotation(r.rotation)||!isGridCellInSpace(grid,r.col,r.row))return null;
 const anchor=gridCellRect(grid,r.col,r.row);const turn=r.rotation===90||r.rotation===270;
 const bounds=rect(anchor.x,anchor.y,turn?80:c.cols*80,turn?c.cols*80:80);
 const cx=bounds.x+bounds.width/2,cy=bounds.y+bounds.height/2;
 const access=r.rotation===0?{x:cx,y:bounds.y-26}:r.rotation===90?{x:bounds.x-26,y:cy}:r.rotation===180?{x:cx,y:bounds.y+bounds.height+26}:{x:bounds.x+bounds.width+26,y:cy};
 return {id:r.id,kind:r.kind,rect:bounds,access,capacity:c.capacity};
}
function allowedUse(catalogId:string,kind:string):readonly BackroomPublicUse[]{
 if(kind==="shelf")return ["retail","shared"];
 if(catalogId==="deco_dining_table"||catalogId==="deco_dining_bar")return ["dining","shared"];
 return ["retail","checkout","dining","shared"]; // ordinary decoration does not impose a commercial effect
}
const frontUse=(p:BackroomPartition,x:number,y:number)=>p.publicUses.find(u=>u.col===x&&u.row===y)?.use??"shared";
/** Same real generated graph, narrowed to swept-safe edges; no alternative BFS. */
export function safeRoute(route:CustomerRouteDefinition,blockers:readonly StoreRect[],clearance:number):CustomerRouteDefinition {
 const points=new Map(route.points.map(p=>[p.id,p.position]));
 return {...route,edges:route.edges.filter(e=>{const a=points.get(e.fromId),b=points.get(e.toId);return !!a&&!!b&&isSegmentClearOfRects(a,b,blockers,clearance);})};
}
function pointsInsideRear(route:CustomerRouteDefinition,p:BackroomPartition):boolean{return route.points.some(q=>q.position.y>=p.boundaryY&&q.position.x>=p.rearRect.x&&q.position.x<=p.rearRect.x+p.rearRect.width);}
function pathToCell(route:CustomerRouteDefinition,c:StoreAccessCell):readonly string[]|null {
 for(const node of route.points.filter(q=>q.position.x===c.x&&q.position.y===c.y)){const path=findCustomerRoutePath(route,route.entrancePointId,node.id);if(path)return path;}return null;
}
function routePathTo(nav:StoreAccessNavigation,route:CustomerRouteDefinition,at:StoreAccessPoint,p:BackroomPartition):{reachCell:StoreAccessCell;path:readonly string[]}|null {
 const candidates=nav.reachableCells.filter(c=>c.y>=p.boundaryY&&!pointInRect(c,p.doorKeepout)&&Math.hypot(c.x-at.x,c.y-at.y)<=70&&isSegmentClearOfRects(c,at,nav.blockers,STORE_ACCESS_ROUTE_CLEARANCE_PX))
 .slice().sort((a,b)=>Math.hypot(a.x-at.x,a.y-at.y)-Math.hypot(b.x-at.x,b.y-at.y)||a.gy-b.gy||a.gx-b.gx);
 for(const c of candidates){const path=pathToCell(route,c);if(path)return {reachCell:c,path};
 }return null;
}

/** Pure opt-in prototype. Returning ok never changes a real inventory or committed layout. */
export function validateBackroomPrototype(snapshot:StoreLayoutSnapshot,definition:StoreLayoutDefinition,zoning:BackroomZoning,racks:readonly BackroomRack[],currentWarehouseQuantity:number):BackroomValidation {
 const zone=deriveBackroomPartition(snapshot,definition,zoning);if(!zone.ok)return zone;
 const p=zone.partition,issues:BackroomIssue[]=[];
 const fail=():BackroomValidation=>({ok:false,issues});
 if(!Number.isSafeInteger(currentWarehouseQuantity)||currentWarehouseQuantity<0){issues.push(issue("INVALID_INVENTORY","仓库总件数必须是非负整数。"));return fail();}
 const physicalFixed=definition.fixedRegions.filter(f=>f.kind!=="storage");
 const partitionWalls=p.wallRects.map((r,i)=>fixed("prototype_partition_"+i,r));
 const moduleRects:StoreRect[]=[];
 for(const inst of snapshot.instances.filter(x=>x.area==="interior")){
  const cat=findStoreModuleCatalogEntry(definition,inst.catalogId);if(!cat){issues.push(issue("UNKNOWN_MODULE","模块目录不存在",inst.id));continue;}
  const bounds=getStoreModuleRect(cat,inst,definition);moduleRects.push(bounds);
  if(!contained(bounds,p.frontRect))issues.push(issue("MODULE_NOT_PUBLIC","售卖/营业设施必须完全在前场。",inst.id));
  if(storeRectsOverlap(bounds,p.doorKeepout))issues.push(issue("DOOR_KEEP_OUT","门前后必须留空。",inst.id));
  if(gridCellsCoveredByRect(p.grid,bounds).some(c=>!allowedUse(cat.id,cat.kind).includes(frontUse(p,c.gridX,c.gridY))))issues.push(issue("PUBLIC_USE_CONFLICT","模块与前场用途冲突。",inst.id));
 }
 for(const f of physicalFixed.filter(f=>f.kind==="checkout")){
  if(!contained(f.rect,p.frontRect)||gridCellsCoveredByRect(p.grid,f.rect).some(c=>!["checkout","shared"].includes(frontUse(p,c.gridX,c.gridY))))issues.push(issue("CHECKOUT_ZONE_CONFLICT","固定收银台须在前场收银/共享区。",f.id));
 }
 if(!Array.isArray(racks)||racks.filter(r=>r?.kind==="base40").length!==1){issues.push(issue("BASE_STORAGE_REQUIRED","须恰有一个真实基础储位。"));return fail();}
 if(racks.some(r=>!r||typeof r.id!=="string")){issues.push(issue("INVALID_WAREHOUSE_RACK","仓架须为有唯一ID的实体。"));return fail();}
 const ids=new Set(snapshot.instances.map(x=>x.id).concat(physicalFixed.map(f=>f.id),partitionWalls.map(f=>f.id),["prototype_customer_rear_mask"]));
 const warehouse:BackroomRackGeometry[]=[];
 for(const r of [...racks].sort((a,b)=>cmp(a.id,b.id))){
  const g=rackGeometry(p.grid,r);
  if(!g||ids.has(r.id)){issues.push(issue("INVALID_WAREHOUSE_RACK","仓架需合法目录/格/角度/唯一实例ID。",r.id));continue;}ids.add(r.id);
  if(!contained(g.rect,p.rearRect)){issues.push(issue("WAREHOUSE_NOT_REAR","仓架必须完全在后场。",r.id));continue;}
  if(storeRectsOverlap(g.rect,p.doorKeepout)){issues.push(issue("DOOR_KEEP_OUT","仓架遮挡门前后净空。",r.id));continue;}
  if([...physicalFixed,...partitionWalls].some(f=>storeRectsOverlap(g.rect,f.rect))||moduleRects.some(q=>storeRectsOverlap(g.rect,q))||warehouse.some(q=>storeRectsOverlap(g.rect,q.rect))){issues.push(issue("WAREHOUSE_COLLISION","仓架与已存在实体发生重叠。",r.id));continue;}
  if(!pointInRect(g.access,p.rearRect)||pointInRect(g.access,p.doorKeepout)){issues.push(issue("WAREHOUSE_ACCESS_OUTSIDE","真实取货面必须在后区。",r.id));continue;}
  warehouse.push(g);
 }
 if(issues.length)return fail();
 const base=warehouse.find(x=>x.kind==="base40")!;
 const warehouseFixed=warehouse.map(g=>fixed(g.id,g.rect,g===base?"storage":"wall",g===base?{...g.access,radius:70}:null));
 const physicalDefinition:StoreLayoutDefinition={...definition,fixedRegions:[...physicalFixed,...partitionWalls,...warehouseFixed]};
 const customerDefinition:StoreLayoutDefinition={...physicalDefinition,fixedRegions:[...physicalDefinition.fixedRegions,fixed("prototype_customer_rear_mask",p.rearRect)]};
 const valid=validateStoreLayoutSnapshot(snapshot,physicalDefinition);if(!valid.ok){issues.push(...valid.issues.map(i=>issue(i.code,i.message,i.instanceId)));return fail();}
 const staffReport=validateStoreLayoutAccessibility(snapshot,physicalDefinition);
 const customerReport=validateStoreLayoutAccessibility(snapshot,customerDefinition);
 // Only the explicit non-customer loading point is in rear; all other production diagnostics remain gates.
 if(!staffReport.ok)issues.push(...staffReport.issues.map(i=>issue("STAFF_"+i.code,i.message,i.instanceId)));
 if(!customerReport.ok)issues.push(...customerReport.issues.filter(i=>i.code!=="ACCESS_STORAGE_UNREACHABLE").map(i=>issue("CUSTOMER_"+i.code,i.message,i.instanceId)));
 for(const c of [...customerReport.queueCells,...(customerReport.checkoutReachCell?[customerReport.checkoutReachCell]:[])]){
  const x=Math.floor((c.x-p.grid.origin.x)/80),y=Math.floor((c.y-p.grid.origin.y)/80);
  if(!["checkout","shared"].includes(frontUse(p,x,y)))issues.push(issue("CHECKOUT_SERVICE_USE_CONFLICT","收银服务和真实队列格须位于收银/共享用途区。"));
 }
 const staffNavigation=buildStoreAccessNavigation(snapshot,physicalDefinition),customerNavigation=buildStoreAccessNavigation(snapshot,customerDefinition);
 if(!staffNavigation.reachableCells.some(c=>c.y>p.boundaryY)||!staffNavigation.reachableCells.some(c=>c.x>=p.doorRect.x+32&&c.x<=p.doorRect.x+p.doorRect.width-32&&Math.abs(c.y-p.boundaryY)<=8))issues.push(issue("DOOR_NOT_REACHABLE","入口无真实可达的64px净宽员工门通道。"));
 if(customerNavigation.reachableCells.some(c=>c.y>=p.boundaryY))issues.push(issue("CUSTOMER_REAR_LEAK","顾客网格不应进入后场。"));
 if(issues.length)return fail();
 let rawStaff:CustomerRouteDefinition,rawCustomer:CustomerRouteDefinition;
 try{rawStaff=buildDynamicCustomerRoute(snapshot,physicalDefinition,{crowdMode:true});rawCustomer=buildDynamicCustomerRoute(snapshot,customerDefinition,{crowdMode:true});}
 catch(e){issues.push(issue("ROUTE_BUILD_FAILED",String(e)));return fail();}
 const staffRoute=safeRoute(rawStaff,staffNavigation.blockers,STORE_ACCESS_CORRIDOR_CLEARANCE_PX);
 const customerRoute=safeRoute(rawCustomer,customerNavigation.blockers,STORE_ACCESS_ROUTE_CLEARANCE_PX);
 if(pointsInsideRear(customerRoute,p))issues.push(issue("CUSTOMER_REAR_LEAK","实际顾客路径节点不应进入后场。"));
 for(const id of [...customerRoute.queuePointIds,...customerRoute.waitingPointIds,...customerRoute.shelfAccessPoints.map(a=>a.pointId),customerRoute.exitPointId]){
  if(!findCustomerRoutePath(customerRoute,customerRoute.entrancePointId,id))issues.push(issue("CUSTOMER_ROUTE_DISCONNECTED","顾客实际路径不可达："+id));
 }
 const staffServicePaths:BackroomValidated["staffServicePaths"][number][]=[];
 const serviceCells=[...staffReport.shelves.map(s=>({serviceId:s.containerId??s.instanceId,reachCell:s.reachCell})),{serviceId:"checkout",reachCell:staffReport.checkoutReachCell}];
 for(const {serviceId,reachCell} of serviceCells){const path=reachCell?pathToCell(staffRoute,reachCell):null;
  if(!reachCell||!path)issues.push(issue("STAFF_SERVICE_UNREACHABLE","员工无可扫掠通过的服务路线："+serviceId));
  else staffServicePaths.push({serviceId,reachCell,path});
 }
 const resolved:BackroomRackAccess[]=[];
 for(const g of warehouse){
  const a=routePathTo(staffNavigation,staffRoute,g.access,p);
  if(!a){issues.push(issue("WAREHOUSE_UNREACHABLE","实际员工路线不能抵达仓架取放面。",g.id));continue;}
  resolved.push({...g,...a});
 }
 if(issues.length)return fail();
 const capacity=resolved.reduce((sum,r)=>sum+r.capacity,0);
 if(currentWarehouseQuantity>capacity){issues.push(issue("WAREHOUSE_CAPACITY_EXCEEDED",`当前仓库 ${currentWarehouseQuantity} 件，候选容量 ${capacity} 件。不得删除库存。`));return fail();}
 return {ok:true,partition:p,physicalDefinition,customerDefinition,staffNavigation,customerNavigation,staffRoute,customerRoute,staffServicePaths,warehouse:{capacity,currentQuantity:currentWarehouseQuantity,free:capacity-currentWarehouseQuantity,racks:resolved,loadingPoint:resolved.find(r=>r.kind==="base40")!.reachCell}};
}
