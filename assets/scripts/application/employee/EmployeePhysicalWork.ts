import type {BackroomRestValidated,RestRoute} from "../../domain/layout/BackroomRestFacilityPrototype";
import { buildStoreAccessNavigation, validateStoreLayoutAccessibility, isSegmentClearOfRects, type StoreAccessPoint, type StoreAccessCell } from "../../domain/layout/StoreAccessibility";
import type {StoreLayoutDefinition,StoreLayoutSnapshot} from "../../domain/layout/StoreLayoutTypes";
import type {EmployeeCookPort} from "./EmployeeCookPort";
import type {EmployeeTask} from "../../domain/employee/Employee";
import {crowdSegmentClear,CUSTOMER_CROWD_DIAMETER} from "../../domain/customer/CustomerCrowdMovement";
import {CONSULTATION_REACH_PX,type ConsultationTarget} from "../customer/CustomerConsultationService";
export interface EmployeeConsultationPort {
  getTargets():readonly ConsultationTarget[];
  getAllTargets?():readonly ConsultationTarget[];
  getCustomers():readonly {id:string;position:StoreAccessPoint}[];
  hasRequest(requestId:string):boolean;
  claim(requestId:string):boolean;
  release(requestId:string):void;
  answer(requestId:string,position:StoreAccessPoint):boolean;
}
export type EmployeeWorkMode="physical-v1";
export type EmployeeWorkPhase="idle"|"to_storage"|"loading"|"to_shelf"|"shelving"|"to_checkout"|"checkout_setup"|"cashier_ready"|"to_consultation"|"consultation_ready"|"blocked"|"off_duty"|"to_cook"|"cook_setup"|"cook_ready"|"to_rest"|"resting_facility";
export interface EmployeeWorkContext { getDefinition():StoreLayoutDefinition; getSnapshot():StoreLayoutSnapshot; getBackroomRestSpace?():BackroomRestValidated|null }
export interface EmployeeWorkSnapshot { readonly mode:EmployeeWorkMode; readonly phase:EmployeeWorkPhase; readonly position:StoreAccessPoint; readonly route:readonly StoreAccessPoint[]; readonly targetShelfId:string|null; readonly targetStationId?:string; readonly targetConsultationRequestId?:string;readonly targetRestSlotId?:string; readonly remainingMinutes:number }
export interface EmployeeWorkView {readonly phase:EmployeeWorkPhase;readonly position:StoreAccessPoint;readonly motionRevision:number;readonly walkTrace:readonly StoreAccessPoint[];readonly walkSpeedPxPerMinute:number;readonly targetShelfId:string|null;readonly targetStationId?:string;readonly targetConsultationRequestId?:string;readonly targetRestSlotId?:string;readonly targetName:string|null;readonly statusLabel:string}
export const EMPLOYEE_WORK_SPEED=80, EMPLOYEE_BATCH_SIZE=12;
const same=(a:StoreAccessPoint,b:StoreAccessPoint)=>Math.hypot(a.x-b.x,a.y-b.y)<1e-7;
const distance=(a:StoreAccessPoint,b:StoreAccessPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
const point=(p:StoreAccessPoint)=>({x:p.x,y:p.y});
const key=(p:StoreAccessCell)=>p.gx+":"+p.gy;
const PHASES:readonly EmployeeWorkPhase[]=["idle","to_storage","loading","to_shelf","shelving","to_checkout","checkout_setup","cashier_ready","to_consultation","consultation_ready","blocked","off_duty","to_cook","cook_setup","cook_ready","to_rest","resting_facility"];
const labels:Record<EmployeeWorkPhase,string>={idle:"待命",to_storage:"去仓库",loading:"取货",to_shelf:"搬货",shelving:"上架",to_checkout:"去收银台",checkout_setup:"准备收银",cashier_ready:"在台",to_consultation:"去顾客身边",consultation_ready:"回应咨询",blocked:"无通路",off_duty:"离岗",to_cook:"去制作台",cook_setup:"准备制作",cook_ready:"在制作台",to_rest:"去休息椅",resting_facility:"休息椅恢复"};

export class EmployeePhysicalWork {
  private phase:EmployeeWorkPhase="idle";
  private position:StoreAccessPoint;
  private route:StoreAccessPoint[]=[];
  private targetShelfId:string|null=null;
  private targetStationId:string|null=null;
  private targetConsultationRequestId:string|null=null;
  private targetRestSlotId:string|null=null;
  private consultationWorked=false;
  public didConsultationWork():boolean{return this.consultationWorked;}
  private remainingMinutes=0;
  private trace:StoreAccessPoint[]=[];
  private revision=0;
  private speedBps=10000;
  private get workSpeed(){return EMPLOYEE_WORK_SPEED*this.speedBps/10000;}
  private workMinutes(base:number){return Math.ceil(base*10000/this.speedBps);}
  private geometry:ReturnType<typeof buildStoreAccessNavigation>;
  private report:ReturnType<typeof validateStoreLayoutAccessibility>;
  public constructor(private readonly context:EmployeeWorkContext,private readonly variableTiming=false,private readonly cookPort?:EmployeeCookPort,private readonly consultPort?:EmployeeConsultationPort) {
    const snapshot=context.getSnapshot(),definition=context.getDefinition();
    this.geometry=buildStoreAccessNavigation(snapshot,definition);
    this.report=validateStoreLayoutAccessibility(snapshot,definition);
    const start=this.report.entranceReachCell;
    if(!start) throw Error("EMPLOYEE_WORK_NO_START");
    this.position=point(start);
  }
  private clear(p:StoreAccessPoint,q:StoreAccessPoint):boolean {
    const w=this.geometry.world;
    return [p,q].every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&v.x>=32&&v.y>=32&&v.x<=w.width-32&&v.y<=w.height-32)
      && isSegmentClearOfRects(p,q,this.geometry.blockers,32);
  }
  private nearest(p:StoreAccessPoint,requireConnection:boolean):StoreAccessCell|undefined {
    return [...this.geometry.reachableCells].sort((a,b)=>distance(a,p)-distance(b,p)||a.gy-b.gy||a.gx-b.gx).find(c=>!requireConnection||this.clear(p,c));
  }
  private cookCell(id:string|null):StoreAccessCell|null {
    if(!id)return null;
    const station=this.cookPort?.getStations().find(s=>s.id===id);
    return station?this.geometry.reachableCells.find(c=>same(c,station.workerPoint)&&this.clear(c,c))??null:null;
  }
  public getAvailableCookStationId():string|null {
    return this.cookPort?.getStations().slice().sort((a,b)=>a.id.localeCompare(b.id)).find(s=>!!this.cookCell(s.id))?.id??null;
  }
  public getReadyCookStationId():string|null {
    const cell=this.cookCell(this.targetStationId);
    return this.phase==="cook_ready"&&cell&&same(this.position,cell)?this.targetStationId:null;
  }
  private service(phase:EmployeeWorkPhase,shelf=this.targetShelfId,station=this.targetStationId):StoreAccessCell|null {
    if(phase==="to_cook"||phase==="cook_setup"||phase==="cook_ready")return this.cookCell(station);
    if(phase==="to_storage"||phase==="loading") return this.report.storageReachCell;
    if(phase==="to_shelf"||phase==="shelving") return this.report.shelves.find(x=>x.containerId===shelf)?.reachCell??null;
    if(phase==="to_consultation"||phase==="consultation_ready") return this.report.entranceReachCell;
    if(phase==="to_checkout"||phase==="checkout_setup"||phase==="cashier_ready"){
      const counter=this.context.getDefinition().fixedRegions.find(x=>x.kind==="checkout")?.rect;
      if(counter){
        const rear=this.geometry.reachableCells.filter(c=>c.x>=counter.x&&c.x<=counter.x+counter.width&&c.y>=counter.y+counter.height&&c.y<=counter.y+counter.height+64)
          .sort((a,b)=>distance(a,{x:counter.x+counter.width/2,y:counter.y+counter.height})-distance(b,{x:counter.x+counter.width/2,y:counter.y+counter.height})||a.gy-b.gy||a.gx-b.gx)[0];
        if(rear)return rear;
      }
      return this.report.checkoutReachCell;
    }
    return null;
  }
  public reset(onDuty:boolean):void {
    if(this.targetConsultationRequestId)this.consultPort?.release(this.targetConsultationRequestId);
    this.phase=onDuty?"idle":"off_duty";this.route=[];this.targetShelfId=null;this.targetStationId=null;this.targetConsultationRequestId=null;this.targetRestSlotId=null;this.remainingMinutes=0;
  }
  private consultationClear(a:StoreAccessPoint,b:StoreAccessPoint,customers:readonly StoreAccessPoint[]):boolean {
    return this.clear(a,b)&&crowdSegmentClear(a,b,customers);
  }
  private consultationEndpointValid(position:StoreAccessPoint,target:ConsultationTarget,customers:readonly StoreAccessPoint[]):boolean{
    const gap=distance(position,target.position);
    return gap>=CUSTOMER_CROWD_DIAMETER-1e-6&&gap<=CONSULTATION_REACH_PX&&this.consultationClear(position,position,customers)&&isSegmentClearOfRects(position,target.position,this.geometry.blockers,8);
  }
  /** Search only actual reachable 16px cells and swept edges clear of every current customer. */
  private consultationPath(target:ConsultationTarget,customers:readonly StoreAccessPoint[]):StoreAccessPoint[]|null {
    const start=this.geometry.reachableCells.slice().sort((a,b)=>distance(a,this.position)-distance(b,this.position)||a.gy-b.gy||a.gx-b.gx)
      .find(c=>this.consultationClear(this.position,c,customers));
    if(!start)return null;
    const cells=new Map(this.geometry.reachableCells.map(c=>[key(c),c]));
    const queue=[start],previous=new Map<string,string|null>([[key(start),null]]);
    let endpoint:StoreAccessCell|null=null;
    for(let i=0;i<queue.length;i++){
      const current=queue[i]!;
      if(this.consultationEndpointValid(current,target,customers)){endpoint=current;break;}
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]] as const){
        const next=cells.get((current.gx+dx)+":"+(current.gy+dy));
        if(next&&!previous.has(key(next))&&this.consultationClear(current,next,customers)){previous.set(key(next),key(current));queue.push(next);}
      }
    }
    if(!endpoint)return null;
    const path:StoreAccessPoint[]=[];let cursor:string|null=key(endpoint);
    while(cursor!==null){path.push(point(cells.get(cursor)!));cursor=previous.get(cursor)??null;}
    path.reverse();if(path[0]&&same(this.position,path[0]))path.shift();
    return path;
  }
  private startConsultation(customers:readonly StoreAccessPoint[]):boolean{
    const port=this.consultPort;if(!port)return false;
    for(const target of port.getTargets()){
      if(!port.claim(target.requestId))continue;
      const path=this.consultationPath(target,customers);
      if(!path){port.release(target.requestId);continue;}
      this.targetConsultationRequestId=target.requestId;this.route=path;
      this.phase=path.length?"to_consultation":"consultation_ready";this.remainingMinutes=path.length?0:this.workMinutes(1);
      return true;
    }
    return false;
  }
  private stepConsultation():void {
    const port=this.consultPort;if(!port){this.reset(true);return;}
    const customers=port.getCustomers().map(c=>c.position);
    if(this.targetConsultationRequestId){
      const target=port.getTargets().find(t=>t.requestId===this.targetConsultationRequestId);
      const endpoint=this.phase==="to_consultation"?this.route.at(-1):this.position;
      let prev=this.position;
      const routeValid=this.route.every(p=>{const clear=this.consultationClear(prev,p,customers);prev=p;return clear;});
      if(!target||!endpoint||!this.consultationEndpointValid(endpoint,target,customers)||!routeValid||!port.claim(target.requestId))this.reset(true);
    }
    if(this.phase==="idle"){
      if(!this.startConsultation(customers))return;
      // If already physically at the correct neighbor, the next minute is actual service.
      if(!this.route.length)return;
    }
    if(this.phase==="to_consultation"){
      const before=point(this.position);const arrived=this.walk();this.consultationWorked=!same(before,this.position);
      if(arrived){this.phase="consultation_ready";this.remainingMinutes=this.workMinutes(1);}
      return;
    }
    if(this.phase==="consultation_ready"&&this.targetConsultationRequestId){
      this.consultationWorked=true;
      if(--this.remainingMinutes===0){port.answer(this.targetConsultationRequestId,this.position);this.reset(true);}
    }
  }
  public reconcile(onDuty:boolean):void {
    const snapshot=this.context.getSnapshot(),definition=this.context.getDefinition();
    this.geometry=buildStoreAccessNavigation(snapshot,definition);this.report=validateStoreLayoutAccessibility(snapshot,definition);
    if(!this.nearest(this.position,true)){
      const nearest=this.nearest(this.position,false);if(!nearest) throw Error("EMPLOYEE_WORK_NO_SAFE_CELL");
      this.position=point(nearest);
    }
    this.reset(onDuty);this.trace=[];this.revision++;
  }
  /** Procurement uses validated route feet. Outside the store the last genuine door foot is retained. */
  public updateProcurementStorePose(position:StoreAccessPoint,trace:readonly StoreAccessPoint[],onDuty:boolean,speedBps:number):void {
    if(!this.nearest(position,true))throw Error("PROCUREMENT_STORE_POSE_BLOCKED");
    if(trace.length>0&&trace.some((p,i)=>i>0&&!this.clear(trace[i-1]!,p)))throw Error("PROCUREMENT_STORE_TRACE_BLOCKED");
    this.speedBps=Math.max(4500,Math.min(14500,speedBps));this.position=point(position);this.reset(onDuty);this.trace=trace.map(point);this.revision++;
  }
  public beginAdvance():void {this.trace=[];}
  /** Conservative actual swept route length, with the existing minimum speed of 36px/min. */
  private routeLength(from:StoreAccessPoint,to:StoreAccessCell|null):number{
    const start=this.nearest(from,true);if(!start||!to)return Infinity;const cells=new Map(this.geometry.reachableCells.map(c=>[key(c),c]));
    const queue=[start],lengths=new Map<string,number>([[key(start),distance(from,start)]]);
    for(let i=0;i<queue.length;i++){const c=queue[i]!,d=lengths.get(key(c))!;if(key(c)===key(to))return d;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]] as const){const n=cells.get((c.gx+dx)+":"+(c.gy+dy));if(n&&!lengths.has(key(n))&&this.clear(c,n)){lengths.set(key(n),d+distance(c,n));queue.push(n);}}}return Infinity;
  }
  public estimateWorkUnits(role:EmployeeTask,target:string):number{
    if(role==="restock"){const warehouse=this.service("to_storage"),shelf=this.service("to_shelf",target);if(!warehouse||!shelf)return Infinity;return 14*Math.ceil(this.routeLength(this.position,warehouse)/36)+24*Math.ceil(this.routeLength(warehouse,shelf)/36)+240;}
    if(role==="cashier")return 14*Math.ceil(this.routeLength(this.position,this.service("to_checkout"))/36)+54;
    if(role==="consultation"){const t=(this.consultPort?.getAllTargets?.()??this.consultPort?.getTargets())?.find(x=>x.requestId===target);if(!t)return Infinity;const path=this.consultationPath(t,this.consultPort?.getCustomers().map(c=>c.position)??[]);if(!path)return Infinity;let d=0,from=this.position;for(const p of path){d+=distance(from,p);from=p;}return 14*Math.ceil(d/36)+48;}
    return Infinity;
  }
  private start(phase:EmployeeWorkPhase):void {
    const target=this.service(phase),start=this.nearest(this.position,true);
    if(!target||!start){this.phase="blocked";this.route=[];this.targetShelfId=null;this.targetStationId=null;return;}
    const cells=new Map(this.geometry.reachableCells.map(c=>[key(c),c]));
    const queue=[start],previous=new Map<string,string|null>([[key(start),null]]);
    for(let i=0;i<queue.length;i++){
      const current=queue[i]!;
      if(key(current)===key(target))break;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]] as const){
        const next=cells.get((current.gx+dx)+":"+(current.gy+dy));
        if(next&&!previous.has(key(next))&&this.clear(current,next)){previous.set(key(next),key(current));queue.push(next);}
      }
    }
    if(!previous.has(key(target))){this.phase="blocked";this.route=[];this.targetShelfId=null;this.targetStationId=null;return;}
    const reversed:StoreAccessPoint[]=[];
    let cursor:string|null=key(target);
    while(cursor!==null){reversed.push(point(cells.get(cursor)!));cursor=previous.get(cursor)??null;}
    this.route=reversed.reverse();if(same(this.position,this.route[0]!))this.route.shift();
    this.phase=phase;
    if(!this.route.length)this.arrive();
  }
  private arrive():void {
    if(this.phase==="to_storage"){this.phase="loading";this.remainingMinutes=this.workMinutes(2);}
    else if(this.phase==="to_shelf"){this.phase="shelving";this.remainingMinutes=this.workMinutes(2);}
    else if(this.phase==="to_checkout"){this.phase="checkout_setup";this.remainingMinutes=this.workMinutes(1);}
    else if(this.phase==="to_consultation"){this.phase="consultation_ready";this.remainingMinutes=this.workMinutes(1);}
    else if(this.phase==="to_cook"){this.phase="cook_setup";this.remainingMinutes=this.workMinutes(1);}
  }
  private walk():boolean {
    let budget=this.workSpeed;
    while(this.route.length&&budget>1e-7){
      const next=this.route[0]!,d=distance(this.position,next);
      if(!this.trace.length)this.trace.push(point(this.position));
      if(d<=budget+1e-7){this.position=point(next);this.route.shift();budget-=d;}
      else {this.position={x:this.position.x+(next.x-this.position.x)*budget/d,y:this.position.y+(next.y-this.position.y)*budget/d};budget=0;}
      this.trace.push(point(this.position));this.revision++;
    }
    return !this.route.length;
  }
  public step(task:EmployeeTask,onDuty:boolean,nextShelf:()=>string|null,restock:(id:string)=>void,_consult:()=>void,speedBps=10000):void {
    this.consultationWorked=false;
    this.speedBps=this.variableTiming?Math.max(4500,Math.min(14500,speedBps)):10000;
    if(!onDuty){this.reset(false);return;}
    if(this.phase==="off_duty"||this.phase==="blocked")this.reset(true);
    if(task==="consultation"){this.stepConsultation();return;}
    if(task==="cook"&&this.targetStationId){
      const target=this.cookCell(this.targetStationId);
      const endpoint=this.phase==="to_cook"?this.route.at(-1):this.position;
      if(!target||!endpoint||!same(target,endpoint))this.reset(true);
    }
    if(this.phase==="idle"){
      if(task==="restock"){const shelf=nextShelf();if(!shelf)return;this.targetShelfId=shelf;this.start("to_storage");}
      if(task==="cashier")this.start("to_checkout");
      if(task==="cook"){this.targetStationId=this.getAvailableCookStationId();if(!this.targetStationId){this.phase="blocked";return;}this.start("to_cook");}
      if(!this.phase.startsWith("to_"))return;
    }
    if(this.phase.startsWith("to_")){
      if(!this.walk())return;
      this.arrive();
      return;
    }
    if(this.phase==="loading"&&--this.remainingMinutes===0)this.start("to_shelf");
    else if(this.phase==="shelving"&&--this.remainingMinutes===0){if(this.targetShelfId)restock(this.targetShelfId);this.reset(true);}
    else if(this.phase==="checkout_setup"&&--this.remainingMinutes===0)this.phase="cashier_ready";
    else if(this.phase==="cook_setup"&&--this.remainingMinutes===0)this.phase="cook_ready";
  }
  public beginRestRoute(slotId:string,route:RestRoute):void{const slot=this.context.getBackroomRestSpace?.()?.restSlots.find(s=>s.slotId===slotId);if(!slot||!same(route.points[0]!,this.position)||!same(route.points.at(-1)!,slot.position))throw Error("REST_ROUTE_INVALID");this.reset(true);this.targetRestSlotId=slotId;this.route=route.points.slice(1).map(point);this.phase=this.route.length?"to_rest":"resting_facility";}
  public stepRest(onDuty:boolean,speedBps=10000):boolean{if(!onDuty){this.reset(false);return false;}if(this.phase!=="to_rest")return false;this.speedBps=Math.max(4500,Math.min(14500,speedBps));const before=point(this.position);const slot=this.context.getBackroomRestSpace?.()?.restSlots.find(s=>s.slotId===this.targetRestSlotId);if(!slot){this.reset(true);return false;}if(this.walk())this.phase="resting_facility";return !same(before,this.position);}
  public ready():boolean{return this.phase==="cashier_ready";}
  public snapshot():EmployeeWorkSnapshot{return {mode:"physical-v1",phase:this.phase,position:point(this.position),route:this.route.map(point),targetShelfId:this.targetShelfId,...(this.targetStationId?{targetStationId:this.targetStationId}:{}),...(this.targetConsultationRequestId?{targetConsultationRequestId:this.targetConsultationRequestId}:{}),...(this.targetRestSlotId?{targetRestSlotId:this.targetRestSlotId}:{}),remainingMinutes:this.remainingMinutes};}
  public view():EmployeeWorkView{return {phase:this.phase,position:point(this.position),motionRevision:this.revision,walkTrace:this.trace.map(point),walkSpeedPxPerMinute:this.workSpeed,targetShelfId:this.targetShelfId,...(this.targetStationId?{targetStationId:this.targetStationId}:{}),...(this.targetConsultationRequestId?{targetConsultationRequestId:this.targetConsultationRequestId}:{}),...(this.targetRestSlotId?{targetRestSlotId:this.targetRestSlotId}:{}),targetName:this.report.shelves.find(x=>x.containerId===this.targetShelfId)?.displayName??null,statusLabel:labels[this.phase]};}
  public restore(raw:unknown,task:EmployeeTask,onDuty:boolean):void {
    const fail=()=>{throw Error("INVALID_EMPLOYEE_WORK_SNAPSHOT");};
    if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail();
    const s=raw as EmployeeWorkSnapshot;
    const validPoint=(p:StoreAccessPoint)=>!!p&&typeof p==="object"&&Object.keys(p).sort().join(",")==="x,y"&&this.clear(p,p);
    if(Object.keys(s).sort().join(",")!==["mode","phase","position","remainingMinutes","route","targetShelfId",...(s.targetStationId===undefined?[]:["targetStationId"]),...(s.targetConsultationRequestId===undefined?[]:["targetConsultationRequestId"]),...(s.targetRestSlotId===undefined?[]:["targetRestSlotId"])].sort().join(",")||s.mode!=="physical-v1"||!PHASES.includes(s.phase)||!validPoint(s.position)||!this.nearest(s.position,true)||!Array.isArray(s.route)||s.route.length>3000||!s.route.every(validPoint)||!Number.isSafeInteger(s.remainingMinutes))return fail();
    const facility=s.phase==="to_rest"||s.phase==="resting_facility";
    const restPoint=facility?this.context.getBackroomRestSpace?.()?.restSlots.find(x=>x.slotId===s.targetRestSlotId)?.position:null;
    if(facility?(!restPoint||task!=="idle"||!onDuty):s.targetRestSlotId!==undefined)return fail();
    const rest=["to_storage","loading","to_shelf","shelving"].includes(s.phase);
    const cash=["to_checkout","checkout_setup","cashier_ready"].includes(s.phase);
    const consult=["to_consultation","consultation_ready"].includes(s.phase);
    const cook=["to_cook","cook_setup","cook_ready"].includes(s.phase);
    if((task==="cook"&&!this.cookPort)||(cook?(task!=="cook"||typeof s.targetStationId!=="string"||!this.cookCell(s.targetStationId)):s.targetStationId!==undefined))return fail();
    if((rest&&task!=="restock")||(cash&&task!=="cashier")||(consult&&task!=="consultation")||(!onDuty&&s.phase!=="off_duty")||(onDuty&&s.phase==="off_duty")|| (rest?typeof s.targetShelfId!=="string"||!this.report.shelves.some(x=>x.containerId===s.targetShelfId):s.targetShelfId!==null))return fail();
    const newConsult=consult&&s.targetConsultationRequestId!==undefined;
    if(s.targetConsultationRequestId!==undefined&&(!consult||typeof s.targetConsultationRequestId!=="string"||!this.consultPort?.hasRequest(s.targetConsultationRequestId)))return fail();
    const base=s.phase==="loading"||s.phase==="shelving"?2:(s.phase==="checkout_setup"||s.phase==="cook_setup"||newConsult&&s.phase==="consultation_ready")?1:0;
    const max=this.variableTiming?Math.ceil(base*10000/4500):base;
    if(max===0?s.remainingMinutes!==0:s.remainingMinutes<1||s.remainingMinutes>max)return fail();
    const target=facility?restPoint:newConsult?this.geometry.reachableCells.find(c=>same(c,s.phase==="to_consultation"?s.route.at(-1)??s.position:s.position))??null:this.service(s.phase,s.targetShelfId,s.targetStationId??null);
    if(newConsult&&!target)return fail();
    if(s.phase.startsWith("to_")){
      if(!target||!s.route.length||!same(s.route.at(-1)!,target))return fail();
      let prev=s.position;
      for(let i=0;i<s.route.length;i++){const next=s.route[i]!;if(!this.clear(prev,next)||same(prev,next)||!this.geometry.reachableCells.some(c=>same(c,next))||(!facility&&i>0&&(Math.abs(prev.x-next.x)+Math.abs(prev.y-next.y)!==16)))return fail();prev=next;}
    }else if(s.route.length||(target&&!same(s.position,target)))return fail();
    this.position=point(s.position);this.route=s.route.map(point);this.phase=s.phase;this.targetShelfId=s.targetShelfId;this.targetStationId=s.targetStationId??null;this.targetConsultationRequestId=s.targetConsultationRequestId??null;this.targetRestSlotId=s.targetRestSlotId??null;this.remainingMinutes=s.remainingMinutes;this.trace=[];this.revision=0;
    if(consult){
      // Older fixed-entry consultation jobs are valid historical snapshots but not remote work.
      if(!newConsult||!this.targetConsultationRequestId||!this.consultPort?.claim(this.targetConsultationRequestId))this.reset(onDuty);
    }
  }
}
