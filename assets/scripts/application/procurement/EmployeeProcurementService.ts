/** TASK-046: only the actual arrival at the warehouse executes the original atomic purchase. */
import type {GameConfigRegistry} from "../../domain/config/ConfigRegistry";
import type {ShopEconomy} from "../../domain/shop/ShopEconomy";
import type {WorldPosition} from "../../domain/world/WorldPosition";
import {canonicalJson} from "../save/ConfigFingerprint";
import {buildEmployeeProcurementRoute,advanceProcurementLeg,abortEmployeeProcurementRoute,procurementLegDistance,procurementRegion,procurementSegmentClear,type ProcurementGeometry,type ProcurementRoute,type ProcurementLeg} from "./ProcurementRoute";
export const PROCUREMENT_MODE="employee-procurement-v1" as const;
export const PROCUREMENT_MAIN_KEY="town_shop.save.employee-procurement.main.v1";
export const PROCUREMENT_BACKUP_KEY="town_shop.save.employee-procurement.backup.v1";
export const PROCUREMENT_PROCESS_MINUTES=5, PROCUREMENT_RECEIVE_MINUTES=2;
export type ProcurementPhase="pending_dispatch"|"walking_to_exit"|"outbound"|"market_processing"|"returning"|"walking_to_warehouse"|"receiving"|"completed"|"cancelled"|"failed";
export interface ProcurementLine{readonly itemId:string;readonly quantity:number}
export interface ProcurementRequest{readonly requestId:string;readonly employeeId:string;readonly supplierId:string;readonly lines:readonly ProcurementLine[];readonly budgetCents:number}
export interface ProcurementWorker{readonly position:WorldPosition;readonly available:boolean;readonly remainingShiftMinutes:number;readonly speedBps:number;readonly canStart:(units:number)=>boolean}
export interface ProcurementPort{geometry():ProcurementGeometry;worker(id:string,minute:number):ProcurementWorker|null;supplierAvailable(id:string):boolean;owns(id:string,orderId:string):boolean}
export interface ProcurementQuote{readonly ok:boolean;readonly reason:string|null;readonly estimatedCents:number;readonly quantity:number;readonly estimatedMinutes:number|null;readonly estimatedUnits:number|null;readonly warehouseRemaining:number;readonly walletCents:number}
export interface ProcurementOrder extends ProcurementRequest{
 readonly orderId:string;readonly phase:ProcurementPhase;readonly requestedAt:number;readonly startedAt:number|null;readonly finishedAt:number|null;
 readonly quoteCents:number;readonly marketQuoteCents:number|null;readonly actualCostCents:number|null;readonly transactionId:string|null;readonly cancelRequested:boolean;readonly reason:string|null;
 readonly journey:ProcurementJourney|null;readonly activeMinutes:number;readonly walkMinutes:number;readonly carryMinutes:number;readonly processMinutes:number;readonly receiveMinutes:number
}
export interface ProcurementJourney{
 readonly route:ProcurementRoute;readonly start:WorldPosition;readonly regionId:string;readonly position:WorldPosition;
 readonly storePosition:WorldPosition;readonly legIndex:number;readonly nextPoint:number;readonly serviceRemaining:number;
 readonly abortAt:null|{readonly legIndex:1|2;readonly nextPoint:number;readonly position:WorldPosition};
}
export type ProcurementActivity="procurement_walk"|"procurement_carry"|"procurement_process"|"procurement_receive";
/** Read-only visual trajectory for the last executed minute. Not stored or replayed. */
export interface ProcurementMotion {
 readonly motionRevision:number;readonly walkTrace:readonly WorldPosition[];readonly walkSpeedPxPerMinute:number;
 readonly heading:WorldPosition;readonly carrying:boolean;readonly serviceProgressBps:number|null;
}
export interface ProcurementPresentation{readonly orderId:string;readonly phase:ProcurementPhase;readonly regionId:string;readonly position:WorldPosition;readonly statusLabel:string;readonly remainingMinutes:number;readonly progressBps:number;readonly motion:ProcurementMotion|null}
export interface ProcurementStep{readonly activity:ProcurementActivity|null;readonly regionId:string;readonly position:WorldPosition;readonly storePosition:WorldPosition;readonly trace:readonly WorldPosition[];readonly finished:boolean}
export interface ProcurementSnapshot{readonly schemaVersion:1;readonly mode:typeof PROCUREMENT_MODE;readonly minute:number;readonly nextSequence:number;readonly orders:readonly ProcurementOrder[]}
const terminal=(p:ProcurementPhase)=>["completed","cancelled","failed"].includes(p);
const copy=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
const int=(x:unknown,min=0):x is number=>Number.isSafeInteger(x)&&Number(x)>=min;
const id=(x:unknown):x is string=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(x);
const exact=(x:unknown,ks:string[])=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===ks.slice().sort().join(",");
const dist=(a:WorldPosition,b:WorldPosition)=>Math.hypot(a.x-b.x,a.y-b.y);
const pointValid=(p:unknown):p is WorldPosition=>exact(p,["x","y"])&&Number.isFinite((p as WorldPosition).x)&&Number.isFinite((p as WorldPosition).y);
function normalized(r:ProcurementRequest):ProcurementRequest|null{
 if(!r||!id(r.requestId)||!id(r.employeeId)||r.supplierId!=="supplier_market"||!int(r.budgetCents,1)||!Array.isArray(r.lines)||r.lines.length<1||r.lines.length>50)return null;
 const set=new Set<string>();let q=0;for(const l of r.lines){if(!l||!id(l.itemId)||!int(l.quantity,1)||l.quantity>999||set.has(l.itemId))return null;set.add(l.itemId);q+=l.quantity;}
 if(!int(q,1))return null;return {requestId:r.requestId,employeeId:r.employeeId,supplierId:r.supplierId,lines:r.lines.map(x=>({itemId:x.itemId,quantity:x.quantity})).sort((a,b)=>a.itemId<b.itemId?-1:a.itemId>b.itemId?1:0),budgetCents:r.budgetCents};
}
const requestShape=(o:ProcurementOrder):ProcurementRequest=>({requestId:o.requestId,employeeId:o.employeeId,supplierId:o.supplierId,lines:o.lines,budgetCents:o.budgetCents});
function phaseFor(l:ProcurementLeg):ProcurementPhase{return l.id==="shop_out"?"walking_to_exit":l.id==="street_out"||l.id==="market_out"?"outbound":l.id==="shop_return"?"walking_to_warehouse":"returning";}
const time=(minute:number)=>({dayIndex:Math.floor(minute/1440),minuteOfDay:minute%1440});
const routeSpeed=(speedBps:number)=>80*Math.max(4500,Math.min(14500,speedBps))/10000;
const validReturnCargo=(o:ProcurementOrder)=>o.marketQuoteCents!==null&&!o.cancelRequested&&!o.reason;
const routeHeading=(l:ProcurementLeg|undefined,j:ProcurementJourney):WorldPosition=>{
 const next=l?.points[j.nextPoint],previous=l?.points[j.nextPoint-2];
 // At a station face the last real direction of approach; never invent movement.
 return next?{x:next.x-j.position.x,y:next.y-j.position.y}:previous?{x:j.position.x-previous.x,y:j.position.y-previous.y}:{x:0,y:0};
};

export class EmployeeProcurementService{
 private minute:number;private nextSequence=1;private orders:ProcurementOrder[]=[];
 private presentationCache=new Map<string,{minute:number;remainingMinutes:number}>();
 private lastMotion:{orderId:string;minute:number;regionId:string;trace:readonly WorldPosition[];speed:number}|null=null;
 constructor(private readonly economy:ShopEconomy,private readonly config:GameConfigRegistry,private readonly port:ProcurementPort,startMinute:number){this.minute=startMinute;}
 getOrders():readonly ProcurementOrder[]{return copy(this.orders);}
 getView(orderId:string):ProcurementOrder|null{return copy(this.orders.find(o=>o.orderId===orderId)??null);}
 activeFor(employeeId:string):ProcurementOrder|null{return copy(this.orders.find(o=>o.employeeId===employeeId&&!terminal(o.phase))??null);}
 presentationFor(employeeId:string):ProcurementPresentation|null{
  const o=this.orders.find(o=>o.employeeId===employeeId&&!terminal(o.phase));if(!o)return null;const j=o.journey,w=this.port.worker(employeeId,this.minute);
  const labels:Record<ProcurementPhase,string>={pending_dispatch:"等待岗位交接",walking_to_exit:"前往店门",outbound:"去市场进货",market_processing:"市场办理采购",returning:"采购返程",walking_to_warehouse:"前往仓库",receiving:"验收到货",completed:"采购完成",cancelled:"采购取消",failed:"采购失败"};
  let remaining=0,motion:ProcurementMotion|null=null;
  if(!j){const cached=this.presentationCache.get(o.orderId);if(cached?.minute===this.minute)remaining=cached.remainingMinutes;else{remaining=this.quote(o.employeeId,o.supplierId,o.lines,o.budgetCents).estimatedMinutes??0;this.presentationCache.set(o.orderId,{minute:this.minute,remainingMinutes:remaining});}}
  else{const legs=this.legs(j),l=legs[j.legIndex],speed=routeSpeed(w?.speedBps??10000);
   const sample=this.lastMotion?.orderId===o.orderId&&this.lastMotion.minute===this.minute&&this.lastMotion.regionId===j.regionId?this.lastMotion:null;
   motion={motionRevision:this.minute,walkTrace:copy(sample?.trace??[]),walkSpeedPxPerMinute:sample?.speed??speed,
    heading:routeHeading(l,j),carrying:["returning","walking_to_warehouse","receiving"].includes(o.phase)&&validReturnCargo(o),
    serviceProgressBps:o.phase==="market_processing"?Math.round((1-j.serviceRemaining/PROCUREMENT_PROCESS_MINUTES)*10000):
     o.phase==="receiving"?Math.round((1-j.serviceRemaining/PROCUREMENT_RECEIVE_MINUTES)*10000):null};
   const d=l&&j.nextPoint<l.points.length?dist(j.position,l.points[j.nextPoint]!)+l.points.slice(j.nextPoint+1).reduce((sum,p,i)=>sum+dist(l.points[j.nextPoint+i]!,p),0):0;
   remaining=Math.ceil(d/speed)+legs.slice(j.legIndex+1).reduce((sum,x)=>sum+Math.ceil(procurementLegDistance(x)/speed),0);
   remaining+=o.phase==="market_processing"?j.serviceRemaining:o.phase==="outbound"||o.phase==="walking_to_exit"?PROCUREMENT_PROCESS_MINUTES:0;
   remaining+=o.phase==="receiving"?j.serviceRemaining:PROCUREMENT_RECEIVE_MINUTES;
  }
  return {orderId:o.orderId,phase:o.phase,regionId:j?.regionId??"scene_shop",position:copy(j?.position??w?.position??{x:480,y:64}),statusLabel:labels[o.phase],remainingMinutes:remaining,motion,progressBps:Math.min(9999,Math.round(o.activeMinutes*10000/Math.max(1,o.activeMinutes+remaining)))};
 }
 pending():ProcurementOrder|null{return copy(this.orders.find(o=>o.phase==="pending_dispatch")??null);}
 private put(o:ProcurementOrder){this.orders=this.orders.map(x=>x.orderId===o.orderId?o:x);if(terminal(o.phase))this.presentationCache.delete(o.orderId);}
 private priced(r:ProcurementRequest):{reason:string|null;cents:number;quantity:number}{
  const quantity=r.lines.reduce((a,b)=>a+b.quantity,0);let cents=0;
  try{const supplier=this.config.getSupplier(r.supplierId);if(!this.port.supplierAvailable(supplier.id))return {reason:"supplier_closed",cents,quantity};
   for(const l of r.lines){const item=this.config.getItem(l.itemId);if(!supplier.itemIds.includes(item.id)||!item.supplierIds.includes(supplier.id)||item.unlockShopLevel>this.economy.getShopLevel()||item.requiredEquipmentIds.some(e=>!this.economy.getEquipmentIds().includes(e)))return {reason:"item_unavailable",cents,quantity};
     cents+=item.basePurchasePriceCents*l.quantity;if(!int(cents))return {reason:"invalid_quantity",cents:0,quantity};}
  }catch{return {reason:"invalid_item",cents,quantity};}
  if(cents>r.budgetCents)return {reason:"budget_exceeded",cents,quantity};
  return {reason:null,cents,quantity};
 }
 private stockRoom(){return this.economy.getContainerCapacity(this.config.getPrimaryShop().warehouseContainerId)-this.economy.getWarehouseTotalQuantity();}
 quote(employeeId:string,supplierId:string,lines:readonly ProcurementLine[],budgetCents:number):ProcurementQuote{
  const req=normalized({requestId:"quote",employeeId,supplierId,lines,budgetCents}),room=this.stockRoom(),wallet=this.economy.getWalletBalanceCents();
  const f=(reason:string|null,cents=0,quantity=0,minutes:number|null=null,units:number|null=null):ProcurementQuote=>({ok:reason===null,reason,estimatedCents:cents,quantity,estimatedMinutes:minutes,estimatedUnits:units,warehouseRemaining:room,walletCents:wallet});
  if(!req)return f("invalid_request");const priced=this.priced(req);if(priced.reason)return f(priced.reason,priced.cents,priced.quantity);
  if(priced.cents>wallet)return f("insufficient_funds",priced.cents,priced.quantity);
  if(priced.quantity>room)return f("warehouse_full",priced.cents,priced.quantity);
  const w=this.port.worker(employeeId,this.minute);if(!w||!w.available)return f("employee_unavailable",priced.cents,priced.quantity);
  try{const route=buildEmployeeProcurementRoute(this.port.geometry(),w.position);
   const eta=route.legs.reduce((a,l)=>a+Math.ceil(procurementLegDistance(l)/(80*w.speedBps/10000)),0)+PROCUREMENT_PROCESS_MINUTES+PROCUREMENT_RECEIVE_MINUTES;
   const worst=route.legs.reduce((a,l)=>a+Math.ceil(procurementLegDistance(l)/36),0)+PROCUREMENT_PROCESS_MINUTES+PROCUREMENT_RECEIVE_MINUTES;
   const units=route.legs.reduce((a,l,i)=>a+Math.ceil(procurementLegDistance(l)/36)*(i>=3?24:14),0)+PROCUREMENT_PROCESS_MINUTES*16+PROCUREMENT_RECEIVE_MINUTES*24;
   return f(w.remainingShiftMinutes>=worst?(w.canStart(units)?null:"insufficient_endurance"):"shift_too_short",priced.cents,priced.quantity,eta,units);
  }catch{return f("route_blocked",priced.cents,priced.quantity);}
 }
 request(raw:ProcurementRequest):{ok:boolean;reason?:string;order?:ProcurementOrder}{
  const r=normalized(raw);if(!r)return {ok:false,reason:"invalid_request"};
  const previous=this.orders.find(o=>o.requestId===r.requestId);if(previous)return canonicalJson(requestShape(previous))===canonicalJson(r)?{ok:true,order:copy(previous)}:{ok:false,reason:"request_id_conflict"};
  if(this.orders.some(o=>!terminal(o.phase)))return {ok:false,reason:"procurement_busy"};
  const q=this.quote(r.employeeId,r.supplierId,r.lines,r.budgetCents);if(!q.ok)return {ok:false,reason:q.reason!};
  const order:ProcurementOrder={...r,orderId:"employee_procurement_"+this.nextSequence++,phase:"pending_dispatch",requestedAt:this.minute,startedAt:null,finishedAt:null,quoteCents:q.estimatedCents,marketQuoteCents:null,actualCostCents:null,transactionId:null,cancelRequested:false,reason:null,journey:null,activeMinutes:0,walkMinutes:0,carryMinutes:0,processMinutes:0,receiveMinutes:0};
  this.orders.push(order);return {ok:true,order:copy(order)};
 }
 cancel(orderId:string):boolean{
  const o=this.orders.find(o=>o.orderId===orderId);if(!o||terminal(o.phase))return false;
  this.put(o.phase==="pending_dispatch"?{...o,phase:"cancelled",cancelRequested:true,reason:"cancelled",finishedAt:this.minute}:{...o,cancelRequested:true});return true;
 }
 /** Align the service clock with the unified scheduler, no transaction here. */
 advanceClock(minute:number){if(minute===this.minute)return;if(minute!==this.minute+1)throw Error("PROCUREMENT_CLOCK_MISMATCH");this.minute=minute;}
 canDispatch(o:ProcurementOrder):boolean{return o.phase==="pending_dispatch"&&this.quote(o.employeeId,o.supplierId,o.lines,o.budgetCents).ok;}
 rejectPending(orderId:string,reason:string){const o=this.orders.find(x=>x.orderId===orderId);if(o?.phase==="pending_dispatch")this.put({...o,phase:"failed",reason,finishedAt:this.minute});}
 start(orderId:string):boolean{
  const o=this.orders.find(o=>o.orderId===orderId);if(!o||o.phase!=="pending_dispatch"||!this.port.owns(o.employeeId,o.orderId))return false;
  const w=this.port.worker(o.employeeId,this.minute),q=this.quote(o.employeeId,o.supplierId,o.lines,o.budgetCents);
  if(!w||!q.ok){this.put({...o,phase:"failed",reason:q.reason??"employee_unavailable",finishedAt:this.minute});return false;}
  const route=buildEmployeeProcurementRoute(this.port.geometry(),w.position),position=copy(w.position);
  this.put({...o,phase:"walking_to_exit",startedAt:this.minute,journey:{route,start:position,regionId:"scene_shop",position,storePosition:position,legIndex:0,nextPoint:1,serviceRemaining:0,abortAt:null}});return true;
 }
 private legs(j:ProcurementJourney){return j.abortAt?abortEmployeeProcurementRoute(this.port.geometry(),j.route,j.abortAt.legIndex,j.abortAt.position,j.abortAt.nextPoint):j.route.legs;}
 step(employeeId:string,orderId:string,minute:number,speedBps:number,canContinue:boolean):ProcurementStep{
  let o=this.orders.find(o=>o.orderId===orderId);
  if(!o||o.employeeId!==employeeId||!o.journey||minute!==this.minute||!this.port.owns(employeeId,orderId))throw Error("PROCUREMENT_INVALID_EXECUTION");
  // Explicit authoritative minute: exactly one actual action sample, including arrival.
  if(terminal(o.phase))return {activity:null,regionId:o.journey.regionId,position:o.journey.position,storePosition:o.journey.storePosition,trace:[],finished:true};
  if(o.startedAt===null||o.activeMinutes!==minute-o.startedAt)throw Error("PROCUREMENT_DUPLICATE_OR_SKIPPED_MINUTE");
  let j=o.journey,activity:ProcurementActivity|null=null,trace:readonly WorldPosition[]=[];
  if(!canContinue&&!o.cancelRequested)o={...o,cancelRequested:true,reason:"shift_or_endurance"};
  if(o.cancelRequested&&o.phase==="walking_to_exit"){o={...o,phase:"cancelled",reason:o.reason??"cancelled",finishedAt:minute};}
  else{
    if(o.cancelRequested&&o.phase==="outbound"&&j.abortAt===null&&(j.legIndex===1||j.legIndex===2)){
      const abortAt={legIndex:j.legIndex as 1|2,nextPoint:j.nextPoint,position:j.position},legs=abortEmployeeProcurementRoute(this.port.geometry(),j.route,abortAt.legIndex,abortAt.position,abortAt.nextPoint);
      j={...j,abortAt,legIndex:0,nextPoint:1,position:legs[0]!.points[0]!};o={...o,phase:"returning"};
    }
    if(o.phase==="market_processing"){
      if(o.cancelRequested){j={...j,legIndex:3,nextPoint:1,serviceRemaining:0};o={...o,phase:"returning"};}
      else{activity="procurement_process";j={...j,serviceRemaining:j.serviceRemaining-1};if(j.serviceRemaining===0){
       const q=this.priced(o);o={...o,marketQuoteCents:q.reason?null:q.cents,reason:q.reason};j={...j,legIndex:3,nextPoint:1};o={...o,phase:"returning"};
      }}
    }else if(o.phase==="receiving"){
      if(o.cancelRequested||o.reason||o.marketQuoteCents===null){o={...o,phase:o.cancelRequested?"cancelled":"failed",reason:o.reason??"cancelled",finishedAt:minute};}
      else{activity="procurement_receive";j={...j,serviceRemaining:j.serviceRemaining-1};if(j.serviceRemaining===0){
       const q=this.priced(o);
       // Quote is not a hold. The real purchase is the only cash/inventory mutation, at physical arrival.
       if(q.reason||q.cents>this.economy.getWalletBalanceCents()||q.quantity>this.stockRoom())o={...o,phase:"failed",reason:q.reason??(q.quantity>this.stockRoom()?"warehouse_full":"insufficient_funds"),finishedAt:minute};
       else try{const result=this.economy.purchaseStock({purchaseId:o.orderId,shopId:this.economy.shopId,supplierId:o.supplierId,lines:o.lines},time(minute));o={...o,phase:"completed",actualCostCents:result.totalCostCents,transactionId:result.transactionId,finishedAt:minute};}
       catch(e){o={...o,phase:"failed",reason:(e as {code?:string}).code??"purchase_failed",finishedAt:minute};}
      }}
    }else{
      const legs=this.legs(j),l=legs[j.legIndex];if(!l)throw Error("PROCUREMENT_LEG_MISSING");
      const a=advanceProcurementLeg(this.port.geometry(),l,j.position,j.nextPoint,routeSpeed(speedBps));
      trace=a.trace;activity=(o.phase==="returning"||o.phase==="walking_to_warehouse")&&validReturnCargo(o)?"procurement_carry":"procurement_walk";
      j={...j,position:a.position,nextPoint:a.nextPoint,...(l.regionId==="scene_shop"?{storePosition:a.position}:{})};
      if(a.arrived){
       if(l.id==="market_out"&&!j.abortAt){j={...j,serviceRemaining:PROCUREMENT_PROCESS_MINUTES};o={...o,phase:"market_processing"};}
       else if(l.id==="shop_return"){j={...j,serviceRemaining:PROCUREMENT_RECEIVE_MINUTES};o={...o,phase:"receiving"};}
       else{const next=legs[j.legIndex+1];if(!next||!l.portal||next.regionId!==l.portal.targetRegionId||dist(next.points[0]!,l.portal.spawn)>1e-6)throw Error("PROCUREMENT_PORTAL_MISMATCH");
        j={...j,legIndex:j.legIndex+1,nextPoint:1,regionId:next.regionId,position:l.portal.spawn,...(next.regionId==="scene_shop"?{storePosition:l.portal.spawn}:{})};o={...o,phase:phaseFor(next)};trace=[];
       }
     }
    }
  }
  o={...o,journey:j,activeMinutes:o.activeMinutes+1,walkMinutes:o.walkMinutes+Number(activity==="procurement_walk"),carryMinutes:o.carryMinutes+Number(activity==="procurement_carry"),processMinutes:o.processMinutes+Number(activity==="procurement_process"),receiveMinutes:o.receiveMinutes+Number(activity==="procurement_receive")};this.put(o);
  this.lastMotion={orderId,minute,regionId:j.regionId,trace:copy(trace),speed:routeSpeed(speedBps)};
  return {activity,regionId:j.regionId,position:copy(j.position),storePosition:copy(j.storePosition),trace:copy(trace),finished:terminal(o.phase)};
 }
 exportSnapshot():ProcurementSnapshot{return {schemaVersion:1,mode:PROCUREMENT_MODE,minute:this.minute,nextSequence:this.nextSequence,orders:copy(this.orders)};}
 restoreSnapshot(raw:unknown){
  const fail=():never=>{throw Error("INVALID_PROCUREMENT_SNAPSHOT");};
  if(!exact(raw,["schemaVersion","mode","minute","nextSequence","orders"]))return fail();const s=raw as ProcurementSnapshot;
  if(s.schemaVersion!==1||s.mode!==PROCUREMENT_MODE||s.minute!==this.minute||!int(s.nextSequence,1)||!Array.isArray(s.orders))return fail();
  const ids=new Set<string>(),requests=new Set<string>();let nonterminal=0,max=0;
  for(const o of s.orders){
   if(!exact(o,["orderId","requestId","employeeId","supplierId","lines","budgetCents","phase","requestedAt","startedAt","finishedAt","quoteCents","marketQuoteCents","actualCostCents","transactionId","cancelRequested","reason","journey","activeMinutes","walkMinutes","carryMinutes","processMinutes","receiveMinutes"]))return fail();
   const match=/^employee_procurement_(\d+)$/.exec(o.orderId),req=normalized(requestShape(o));
   if(!match||!int(Number(match[1]),1)||String(Number(match[1]))!==match[1]||!req||ids.has(o.orderId)||requests.has(o.requestId)||canonicalJson(req)!==canonicalJson(requestShape(o))||!["pending_dispatch","walking_to_exit","outbound","market_processing","returning","walking_to_warehouse","receiving","completed","failed","cancelled"].includes(o.phase)||!int(o.requestedAt)||o.requestedAt>s.minute||!int(o.quoteCents)||o.quoteCents>o.budgetCents||typeof o.cancelRequested!=="boolean"||o.reason!==null&&typeof o.reason!=="string")return fail();
   ids.add(o.orderId);requests.add(o.requestId);max=Math.max(max,Number(match[1]));if(!terminal(o.phase))nonterminal++;
   if(![o.activeMinutes,o.walkMinutes,o.carryMinutes,o.processMinutes,o.receiveMinutes].every(x=>int(x))||o.walkMinutes+o.carryMinutes+o.processMinutes+o.receiveMinutes>o.activeMinutes)return fail();
   if(terminal(o.phase)!==(o.finishedAt!==null)||o.finishedAt!==null&&(!int(o.finishedAt,o.requestedAt)||o.finishedAt>s.minute))return fail();
   if(o.marketQuoteCents!==null&&(!int(o.marketQuoteCents)||o.marketQuoteCents>o.budgetCents))return fail();
   if(o.startedAt===null){if(o.journey!==null||o.activeMinutes!==0||o.phase!=="pending_dispatch"&&!["cancelled","failed"].includes(o.phase))return fail();}
   else{
    if(!int(o.startedAt,o.requestedAt)||o.startedAt>s.minute||o.activeMinutes!==(o.finishedAt??s.minute)-o.startedAt+1||!o.journey)return fail();
    const j=o.journey;if(!exact(j,["route","start","regionId","position","storePosition","legIndex","nextPoint","serviceRemaining","abortAt"])||!pointValid(j.start)||!pointValid(j.position)||!pointValid(j.storePosition)||!int(j.legIndex)||!int(j.nextPoint,1)||!int(j.serviceRemaining))return fail();
    try{if(!terminal(o.phase)&&canonicalJson(buildEmployeeProcurementRoute(this.port.geometry(),j.start))!==canonicalJson(j.route))return fail();
     if(j.abortAt!==null){
      if(!o.cancelRequested||!exact(j.abortAt,["legIndex","nextPoint","position"])||![1,2].includes(j.abortAt.legIndex)||!int(j.abortAt.nextPoint,1)||!pointValid(j.abortAt.position))return fail();
      const l=j.route.legs[j.abortAt.legIndex];if(!l||j.abortAt.nextPoint>l.points.length)return fail();
      const a=l.points[j.abortAt.nextPoint-1]!,b=l.points[j.abortAt.nextPoint]??a;
      if(Math.abs(dist(a,j.abortAt.position)+dist(j.abortAt.position,b)-dist(a,b))>1e-5)return fail();
     }
     const legs=this.legs(j),l=legs[j.legIndex];if(!l||l.regionId!==j.regionId||j.nextPoint>l.points.length||!terminal(o.phase)&&!procurementSegmentClear(procurementRegion(this.port.geometry(),j.regionId),j.position,j.position))return fail();
     const a=l.points[j.nextPoint-1]!,b=l.points[j.nextPoint]??a;if(Math.abs(dist(a,j.position)+dist(j.position,b)-dist(a,b))>1e-5)return fail();
     if(j.regionId==="scene_shop"&&dist(j.position,j.storePosition)>1e-6)return fail();
     if(!terminal(o.phase)){
       if(!this.port.owns(o.employeeId,o.orderId))return fail();
       if(o.phase==="market_processing"){if(l.id!=="market_out"||j.nextPoint!==l.points.length||!int(j.serviceRemaining,1)||j.serviceRemaining>PROCUREMENT_PROCESS_MINUTES)return fail();}
       else if(o.phase==="receiving"){if(l.id!=="shop_return"||j.nextPoint!==l.points.length||!int(j.serviceRemaining,1)||j.serviceRemaining>PROCUREMENT_RECEIVE_MINUTES)return fail();}
       else if(o.phase!==phaseFor(l)||j.serviceRemaining!==0)return fail();
     }else if(o.phase==="completed"&&(l.id!=="shop_return"||j.nextPoint!==l.points.length||j.regionId!=="scene_shop"))return fail();
    }catch{return fail();}
   }
   const tx=this.economy.exportSnapshot().transactions.find(t=>t.transactionId==="purchase:"+o.orderId);
   if(o.phase==="completed"){
    if(!tx||tx.type!=="purchase"||o.transactionId!==tx.transactionId||o.actualCostCents!==tx.totalCostCents||o.actualCostCents>o.budgetCents)return fail();
    const ledger=this.economy.getLedgerEntries().find(l=>l.transactionId===tx.transactionId);if(!ledger||ledger.gameTime.dayIndex*1440+ledger.gameTime.minuteOfDay!==o.finishedAt)return fail();
    const fp=JSON.stringify([this.economy.shopId,o.supplierId,o.lines]);if(tx.fingerprint!==fp)return fail();
   }else if(tx||o.transactionId!==null||o.actualCostCents!==null)return fail();
  }
  if(nonterminal>1||s.nextSequence<=max||this.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("purchase:employee_procurement_")&&!ids.has(t.transactionId.slice(9))))return fail();
  this.orders=copy(s.orders);this.nextSequence=s.nextSequence;this.presentationCache.clear();this.lastMotion=null;
 }
}
