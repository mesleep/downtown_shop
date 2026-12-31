import {isFlexibleBackroom} from "../../domain/layout/FlexibleBackroomProfile";
import {EmployeeProcurementService,type ProcurementStep,type ProcurementPresentation} from "../procurement/EmployeeProcurementService";
import {isControlledBackroomRest} from "../../domain/layout/BackroomRestControlledProfile";
import {getActualRestSlotEvidence} from "../employee/BackroomRestSlotAccess";
import {planAutomaticRestock} from "../shop/AutomaticRestockPlanner";
import {WorkScheduler,type WorkExecutionObservation} from "./WorkScheduler";
import type {WorkJob,WorkClaim} from "./WorkClaims";
import type {CustomerStoreSimulation} from "../../domain/customer/CustomerStoreSimulation";
import type {CustomerConsultationService} from "../customer/CustomerConsultationService";
import type {TransferStockCommand} from "../../domain/shop/ShopState";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { buildStoreAccessNavigation, isSegmentClearOfRects, validateStoreLayoutAccessibility } from "../../domain/layout/StoreAccessibility";
import type { GameSession } from "../session/GameSession";
import type { WorldNavigation } from "../world/WorldNavigation";
import type { StoreLayoutService } from "../layout/StoreLayoutService";
import type { CheckoutService } from "../shop/CheckoutService";
import type { EmployeeWorkRoster } from "../employee/EmployeeWorkRoster";
import type { EmployeeSnapshot } from "../employee/EmployeeAutomation";
import { PlayerWorkService, type PlayerRestockLine, type PlayerWorkOutcome } from "./PlayerWorkService";
import { WorkClaims } from "./WorkClaims";

export const SCHEDULED_WORK_MAIN_KEY="town_shop.save.scheduled-work.main.v1";
export const SCHEDULED_WORK_BACKUP_KEY="town_shop.save.scheduled-work.backup.v1";
export type ScheduledWorkMode="scheduled-work-v1";
export type ManualWorkMode = "manual-work-v1";
export const MANUAL_WORK_MAIN_KEY = "town_shop.save.manual-work.main.v1";
export const MANUAL_WORK_BACKUP_KEY = "town_shop.save.manual-work.backup.v1";
export const SOLO_START_MAIN_KEY = "town_shop.save.solo-start.main.v1";
export const SOLO_START_BACKUP_KEY = "town_shop.save.solo-start.backup.v1";
export const RESTOCK_WORK_PHASES:readonly string[] = ["to_storage","loading","to_shelf","shelving"];
export interface EmployeeRestockLane {
  readonly restClaims?:WorkClaims|undefined;
  readonly scheduler?:WorkScheduler|undefined;
  procurementPresentation?(id:string):ProcurementPresentation|null;
  stepProcurement?(id:string,orderId:string,minute:number,speedBps:number,canContinue:boolean):ProcurementStep;
  registerActor(id:string):boolean;
  tryClaim(id:string,target:string,minute:number):boolean;
  owns(id:string,target:string):boolean;
  markProgress(id:string,target:string,minute:number):void;
  release(id:string,minute:number):void;
}
export type ManualWorkOutcome = PlayerWorkOutcome | {readonly ok:false; readonly reason:"checkout_busy"};
/** One shared restock lane. Checkout retains its existing authoritative operator, not a second lease. */
export class ManualWorkRuntime {
  public readonly claims:WorkClaims;
  public readonly playerWork:PlayerWorkService;
  public readonly employeeLane:EmployeeRestockLane;
  public readonly scheduler?:WorkScheduler;
  public procurement?:EmployeeProcurementService;
  private consultations:CustomerConsultationService|null=null;
  private checkout:CheckoutService|null=null;
  private roster:EmployeeWorkRoster|null=null;
  private readonly resourceKey:string;
  public constructor(private readonly economy:ShopEconomy,private readonly config:GameConfigRegistry,private readonly session:GameSession,
    private readonly navigation:WorldNavigation,private readonly layout:StoreLayoutService,actorIds:readonly string[],minute:number,scheduledMode?:ScheduledWorkMode){
    this.resourceKey="restock:"+economy.shopId;
    this.claims=new WorkClaims(["player",...actorIds]);
    if(scheduledMode)this.scheduler=new WorkScheduler(["player",...actorIds],minute,3,3,this.claims);
    const owns=(id:string,target:string|undefined)=>{const c=this.claims.resourceClaim(this.resourceKey);return !!c&&c.actorId===id&&c.role==="restock"&&c.targetId===target;};
    const acquire=(id:string,target:string,at:number)=>{
      const t=this.session.getTime();if(this.session.isPaused()||(id==="player"&&(at!==t.dayIndex*1440+t.minuteOfDay)))return false;
      if(!this.config.getShop(this.economy.shopId).shelfContainerIds.includes(target)||this.checkout?.getOperatorId()===id)return false;
      if(this.scheduler&&id!=="player")return owns(id,target);
      const result=this.claims.tryClaim(id,{role:"restock",jobKey:this.resourceKey,targetId:target,availableSinceMinute:at,deadlineMinute:null},at);
      if(!result.ok)return false;
      return this.claims.markEngaged(id,this.resourceKey,at);
    };
    this.playerWork=new PlayerWorkService(economy,config,{
      getLocation:()=>navigation.getLocationSnapshot(),getDefinition:()=>layout.getDefinition(),getSnapshot:()=>layout.getSnapshot(),isPaused:()=>session.isPaused()
    },{
      tryClaim:(_r,id,_job,target)=>!!target&&acquire(id,target,this.playerWork.getCurrentMinute()),
      owns:(_r,id,_job,target)=>owns(id,target),
      release:(_r,id,_job,target)=>{if(owns(id,target))this.claims.release(id,this.resourceKey,this.playerWork.getCurrentMinute(),true);}
    },minute);
    this.employeeLane={
      scheduler:this.scheduler,procurementPresentation:id=>this.procurement?.presentationFor(id)??null,stepProcurement:(id,orderId,m,speed,canContinue)=>{if(!this.procurement)throw Error("PROCUREMENT_NOT_ENABLED");return this.procurement.step(id,orderId,m,speed,canContinue);},restClaims:(isControlledBackroomRest(layout.getDefinition())||isFlexibleBackroom(layout.getDefinition()))?this.claims:undefined,
      registerActor:id=>this.claims.hasActor(id)||(this.scheduler?this.scheduler.registerActor(id):this.claims.registerActor(id)),
      tryClaim:acquire, owns:(id,target)=>owns(id,target),
      markProgress:(id,target,at)=>{if(owns(id,target))this.claims.markProgress(id,this.resourceKey,at);},
      release:(id,at)=>{const c=this.claims.resourceClaim(this.resourceKey);if(!this.scheduler&&c?.actorId===id)this.claims.release(id,this.resourceKey,at,true);}
    };
    this.navigation.setWorkGuard(()=>this.canMovePlayer(),()=>this.canExitStore());
    this.economy.setPhysicalTransferGuard(command=>this.canTransfer(command));
  }
  public enableProcurement(supplierAvailable:(id:string)=>boolean,raw?:unknown):void{
    if(!this.scheduler||!this.roster)throw Error("PROCUREMENT_REQUIRES_SCHEDULER");
    this.procurement=new EmployeeProcurementService(this.economy,this.config,{
      geometry:()=>({config:this.config,snapshot:this.layout.getSnapshot(),definition:this.layout.getDefinition()}),
      worker:(id,minute)=>{const w=this.roster?.getAutomation(id),e=this.roster?.getEndurance(id),pose=w?.getProcurementStorePosition();
        if(!w||!pose||!e||!this.claims.hasActor(id))return null;
        return {position:pose,available:w.scheduledAvailable(minute)&&e.phase==="available",remainingShiftMinutes:Math.max(0,w.definition.workEndMinuteOfDay-minute%1440),speedBps:w.getProcurementSpeedBps(),canStart:units=>this.roster!.canStartEnduranceWork(id,units)};},
      supplierAvailable,owns:(id,orderId)=>{const c=this.claims.activeClaim(id);return c?.role==="procurement"&&c.targetId===orderId&&c.jobKey==="procurement:"+this.economy.shopId;}
    },this.playerWork.getCurrentMinute());
    if(raw!==undefined)this.procurement.restoreSnapshot(raw);
  }
  private canTransfer(command:TransferStockCommand):boolean{
    const claim=this.claims.resourceClaim(this.resourceKey);
    if(!claim||claim.targetId!==command.toContainerId||command.fromContainerId!==this.config.getShop(this.economy.shopId).warehouseContainerId||command.shopId!==this.economy.shopId)return false;
    if(claim.actorId==="player"){
      const view=this.playerWork.getView(),job=view.active;
      return view.phase==="shelving"&&view.remainingMinutes===0&&!!job&&command.transferId.startsWith(job.jobId+":transfer:")&&job.intentLines.some(l=>l.itemId===command.itemId&&command.quantity<=l.quantity);
    }
    const state=this.roster?.getAutomation(claim.actorId)?.exportSnapshot(),work=state?.work;
    return state?.task==="restock"&&state.onDuty&&work?.phase==="shelving"&&work.remainingMinutes===0&&work.targetShelfId===claim.targetId&&
      command.transferId.startsWith("employee_"+claim.actorId+"_"+(state.nextRestockSequence-1)+":transfer:");
  }
  public attachCheckout(checkout:CheckoutService,roster:EmployeeWorkRoster):void{this.checkout=checkout;this.roster=roster;if(this.scheduler)checkout.setScheduledStartGuard((id,duration)=>{const c=this.claims.activeClaim(id);if(c?.role!=="cashier"||c.phase==="draining")return false;const e=roster.getEndurance(id);if(!e)return true;if(e.phase!=="available")return false;if(duration!==undefined&&(!roster.canStartEnduranceWork(id,(duration+1)*18)||(e.staminaUnits-18)*4<e.capacityUnits)){roster.requestEnduranceRest(id);return false;}return true;});}
  public bindSoloConsultations(service:CustomerConsultationService):void{
    this.consultations=service;
    if(this.scheduler){service.setScheduledOwner(requestId=>this.claims.resourceClaim("consult:"+requestId)?.actorId??null);service.setScheduledPlayerClaim((id,minute,answer)=>{const key="consult:"+id;const result=this.claims.tryClaim("player",{role:"consultation",jobKey:key,targetId:id,availableSinceMinute:minute,deadlineMinute:null},minute);if(!result.ok)return null;try{return answer();}finally{this.claims.release("player",key,minute,true);}});}
    service.setPhysicalActorGuards(
      id=>{const worker=this.roster?.getAutomation(id);return !!worker&&worker.isOnDuty()&&worker.getTask()==="consultation";},
      (id,requestId,minute,position)=>{
        if(this.session.isPaused())return false;
        if(id==="player"){
          const current=this.navigation.getLocationSnapshot(),t=this.session.getTime();
          return this.canExitStore()&&(!this.scheduler||!this.claims.activeClaim("player")&&!this.claims.resourceClaim("consult:"+requestId))&&current.regionId==="scene_shop"&&(this.scheduler||minute===t.dayIndex*1440+t.minuteOfDay)&&minute===this.playerWork.getCurrentMinute()&&
            Math.hypot(current.position.x-position.x,current.position.y-position.y)<1e-6;
        }
        const actor=this.roster?.getAutomation(id),work=actor?.getPresentationState().work;
        return !!actor&&actor.isOnDuty()&&actor.getTask()==="consultation"&&actor.getLastProcessedMinute()===minute&&work?.phase==="consultation_ready"&&work.targetConsultationRequestId===requestId&&Math.hypot(work.position.x-position.x,work.position.y-position.y)<1e-6;
      });
  }
  public atCheckout():boolean{
    const location=this.navigation.getLocationSnapshot();if(location.regionId!=="scene_shop")return false;
    const definition=this.layout.getDefinition(),snapshot=this.layout.getSnapshot(),region=this.config.getRegion("scene_shop");
    const access=definition.fixedRegions.find(r=>r.kind==="checkout")?.accessPoint;if(!access)return false;
    const nav=buildStoreAccessNavigation(snapshot,definition);
    const report=validateStoreLayoutAccessibility(snapshot,definition,{playerPosition:location.position,playerHalfWidth:region.collision.halfWidth,playerHalfHeight:region.collision.halfHeight});
    return report.ok&&!!report.checkoutReachCell&&Math.hypot(location.position.x-access.x,location.position.y-access.y)<=access.radius+1e-6&&isSegmentClearOfRects(location.position,access,nav.blockers,8);
  }
  public canEnterCheckout(id:string,minute:number):boolean{
    if(this.session.isPaused()||(this.scheduler?this.claims.activeClaim(id)?.role!=="cashier"||this.claims.activeClaim(id)?.phase==="draining":this.claims.activeClaim(id)!==null))return false;
    if(id==="player"){const t=this.session.getTime();return minute===t.dayIndex*1440+t.minuteOfDay&&minute===this.playerWork.getCurrentMinute()&&this.playerWork.getView().phase==="idle"&&this.atCheckout();}
    const automation=this.roster?.getAutomation(id),w=automation?.getPresentationState();
    return !!w&&automation?.getLastProcessedMinute()===minute&&w.onDuty&&w.task==="cashier"&&w.work?.phase==="cashier_ready";
  }
  public beginRestock(target:string,lines?:readonly PlayerRestockLine[]):ManualWorkOutcome{
    if(this.checkout?.getOperatorId()==="player")return {ok:false,reason:"checkout_busy"};
    return this.playerWork.beginRestock(target,lines);
  }
  public beginShelving():PlayerWorkOutcome{return this.playerWork.beginShelving();}
  public cancelRestock():boolean{return !this.session.isPaused()&&this.playerWork.cancel();}
  private cashierKey(){return "checkout:"+this.economy.shopId;}
  private checkoutTarget(){return this.layout.getDefinition().fixedRegions.find(r=>r.kind==="checkout")?.id??"checkout";}
  public enterCheckout():boolean{const t=this.session.getTime(),m=t.dayIndex*1440+t.minuteOfDay;
    if(!this.scheduler)return this.checkout?.enterStation(m,"player")===true;
    if(this.session.isPaused()||!this.atCheckout()||this.playerWork.getCurrentMinute()!==m||this.playerWork.getView().phase!=="idle")return false;
    const owner=this.claims.resourceClaim(this.cashierKey());if(owner&&owner.actorId!=="player"){this.scheduler.requestPlayerJob({jobKey:this.cashierKey(),targetId:this.checkoutTarget()});return false;}
    const r=this.claims.tryClaim("player",{role:"cashier",jobKey:this.cashierKey(),targetId:this.checkoutTarget(),availableSinceMinute:m,deadlineMinute:null},m);if(!r.ok)return false;
    const ok=this.checkout?.enterStation(m,"player")===true;if(ok)this.claims.markEngaged("player",this.cashierKey(),m);else if(r.acquired)this.claims.release("player",this.cashierKey(),m,true);return ok;
  }
  public requestCheckoutRelease():boolean{if(this.session.isPaused()||this.checkout?.requestReleaseAfterCurrent("player")!==true)return false;if(this.scheduler){const m=this.playerWork.getCurrentMinute();this.claims.requestDrain("player",this.cashierKey(),m,"player_release");if(!this.checkout.getOperatorId())this.claims.release("player",this.cashierKey(),m,true);}return true;}
  public cancelCheckout():boolean{if(this.session.isPaused()||this.checkout?.leaveStation("player")!==true)return false;if(this.scheduler)this.claims.release("player",this.cashierKey(),this.playerWork.getCurrentMinute(),true);return true;}
  public canMovePlayer():boolean{return this.playerWork.movementAllowed()&&this.checkout?.getOperatorId()!=="player";}
  public canExitStore():boolean{return this.playerWork.canLeaveStore()&&this.checkout?.getOperatorId()!=="player";}
  public canEditLayout():boolean{return !this.procurement?.getOrders().some(o=>!["completed","failed","cancelled"].includes(o.phase))&&this.canExitStore()&&!this.checkout?.isOccupied()&&this.claims.getClaims().length===0;}
  /** Same real minute as the runtime; never advance from a view. */
  public advanceTo(minute:number):void{
    this.playerWork.advanceTo(minute);
    const active=this.playerWork.getView().active;
    if(active)this.claims.markProgress("player",this.resourceKey,minute);
  }
  /** Actual executor observations at a completed minute boundary. */
  private observe(c:WorkClaim):WorkExecutionObservation{
    const worker=this.roster?.getAutomation(c.actorId),w=worker?.getPresentationState().work;
    const role=c.role,player=c.actorId==="player";
    let valid=true,engaged=false,progressed=false,safeToRelease=false,completed=false;
    if(role==="procurement"){const o=this.procurement?.getView(c.targetId);valid=!!o&&o.employeeId===c.actorId;completed=!!o&&["completed","failed","cancelled"].includes(o.phase);engaged=valid&&!completed;progressed=engaged&&o?.startedAt!==null;safeToRelease=completed;}
    else if(role==="cashier"){
      const operator=this.checkout?.getOperatorId(),active=this.checkout?.getActive(),owns=operator===c.actorId;
      engaged=player?owns:!!w&&(w.phase==="to_checkout"||w.phase==="checkout_setup"||owns&&!!active);
      progressed=!!active&&owns||!!w&&(w.walkTrace.length>1||w.phase==="checkout_setup");
      safeToRelease=!owns&&!engaged&&(player||c.phase==="draining"||worker?.getTask()==="idle");
      completed=player&&!owns||!player&&worker?.getTask()==="idle";
    }else if(role==="restock"){
      engaged=player?!!this.playerWork.getView().active:!!w&&RESTOCK_WORK_PHASES.includes(w.phase);
      progressed=engaged&&(player||!!w&&(w.walkTrace.length>1||w.phase==="loading"||w.phase==="shelving"));
      completed=!engaged&&(player||worker?.getTask()==="idle");safeToRelease=completed;
    }else if(role==="consultation"){
      engaged=!!w&&["to_consultation","consultation_ready"].includes(w.phase);
      progressed=engaged&&!!w&&(w.walkTrace.length>1||w.phase==="consultation_ready");
      completed=!engaged&&worker?.getTask()==="idle";safeToRelease=completed;
      valid=!!this.consultations?.getPending().some(r=>r.requestId===c.targetId);
    }else if(role==="rest"&&(isControlledBackroomRest(this.layout.getDefinition())||isFlexibleBackroom(this.layout.getDefinition()))){const evidence=getActualRestSlotEvidence(this.layout.getBackroomRestSpace(),this.claims,c.actorId,w?.position??null,c.targetId);valid=!!evidence?.reachable&&w?.targetRestSlotId===c.targetId;engaged=!!w&&["to_rest","resting_facility"].includes(w.phase);progressed=engaged&&!!w&&(w.walkTrace.length>1||w.phase==="resting_facility");safeToRelease=!engaged;completed=!engaged;}else valid=false;
    if(!player&&!worker){valid=false;engaged=false;safeToRelease=true;completed=false;}
    if(completed){engaged=false;safeToRelease=true;}
    return {actorId:c.actorId,jobKey:c.jobKey,targetId:c.targetId,valid,engaged,progressed,safeToRelease,completed};
  }
  public advanceScheduled(minute:number,customers:CustomerStoreSimulation):void{
    if(!this.scheduler||!this.roster)return;
    this.procurement?.advanceClock(minute);
    const pending=this.procurement?.pending();
    if(pending){
      const actor=this.roster.getAutomation(pending.employeeId),claim=this.claims.activeClaim(pending.employeeId);
      if(!actor||!this.claims.hasActor(pending.employeeId))this.procurement?.rejectPending(pending.orderId,"employee_unavailable");
      else if(claim&&claim.role!=="procurement"&&claim.phase!=="draining")this.claims.requestDrain(pending.employeeId,claim.jobKey,minute,"player_request");
    }
    const jobs:WorkJob[]=[];
    if(customers.getQueueEntries().length>0||this.scheduler.exportSnapshot().pendingPlayerRequest?.jobKey===this.cashierKey())jobs.push({role:"cashier",jobKey:this.cashierKey(),targetId:this.checkoutTarget(),availableSinceMinute:minute,deadlineMinute:null});
    for(const target of new Set(planAutomaticRestock(this.economy,this.config,this.economy.shopId,"keep").lines.filter(l=>l.quantity>0).map(l=>l.toContainerId)))jobs.push({role:"restock",jobKey:this.resourceKey,targetId:target,availableSinceMinute:minute,deadlineMinute:null});
    for(const r of this.consultations?.getPending()??[])if(this.consultations?.getPhysicalTargets().some(t=>t.requestId===r.requestId))jobs.push({role:"consultation",jobKey:"consult:"+r.requestId,targetId:r.requestId,availableSinceMinute:Math.min(minute,r.expiresAtMinute),deadlineMinute:r.expiresAtMinute});
    const workers=this.roster.getAutomations().filter(w=>this.claims.hasActor(w.definition.id));
    const ref=jobs.map(({jobKey,targetId})=>({jobKey,targetId}));
    const observations=this.claims.getClaims().map(c=>this.observe(c));
    const workerInputs=workers.map(w=>{const id=w.definition.id;if(pending?.employeeId===id||this.claims.activeClaim(id)?.role==="procurement")return {actorId:id,available:w.scheduledAvailable(minute),eligibleJobs:[]};const e=this.roster!.getEndurance(id),available=w.scheduledAvailable(minute);if(!e)return {actorId:id,available,eligibleJobs:ref};
      if(!available||e.phase!=="available")return {actorId:id,available:false,eligibleJobs:[]};
      const roles=this.scheduler!.getPolicy(id)?.orderedRoles??[],eligible=jobs.filter(j=>j.role!=="rest"&&roles.some(role=>role===j.role)).map(j=>({job:j,units:w.estimateWorkUnits(j.role as "cashier"|"restock"|"consultation",j.targetId)}));
      const affordable=eligible.filter(x=>this.roster!.canStartEnduranceWork(id,x.units));
      if(!this.claims.activeClaim(id)&&eligible.some(x=>Number.isFinite(x.units)&&x.units*10<=e.capacityUnits*9)&&!affordable.length){this.roster!.requestEnduranceRest(id);return {actorId:id,available:false,eligibleJobs:[]};}
      return {actorId:id,available,eligibleJobs:affordable.map(x=>({jobKey:x.job.jobKey,targetId:x.job.targetId}))};
    });
    const playerEligible=!!this.scheduler.exportSnapshot().pendingPlayerRequest&&this.playerWork.getView().phase==="idle"&&!this.claims.activeClaim("player")&&this.atCheckout();
    const commands=this.scheduler.advanceOneMinute({minute,jobs,observations,actors:[{actorId:"player",available:true,eligibleJobs:playerEligible?ref.filter(r=>r.jobKey===this.cashierKey()):[]},...workerInputs]});
    // Previously requested external player drains do not emit a second command. Apply every live drain idempotently.
    for(const c of this.claims.getClaims())if(c.phase==="draining"&&c.actorId!=="player"){
      const w=this.roster.getAutomation(c.actorId);if(!w)continue;
      if(c.role==="cashier"){
        if(this.checkout?.getOperatorId()===c.actorId)this.checkout.requestReleaseAfterCurrent(c.actorId);
        if(this.checkout?.getOperatorId()!==c.actorId)w.adoptScheduledTask("idle");
      }else if(c.role==="consultation"||c.role==="rest")w.adoptScheduledTask("idle");
      else if(c.role==="restock"&&!RESTOCK_WORK_PHASES.includes(w.getPresentationState().work?.phase??""))w.adoptScheduledTask("idle");
    }
    for(const command of commands)if(command.kind==="release"&&command.claim.actorId!=="player")this.roster.getAutomation(command.claim.actorId)?.adoptScheduledTask("idle");
    for(const command of commands)if(command.kind==="assign"){if(command.claim.actorId==="player"){if(command.claim.role==="cashier"&&this.checkout?.enterStation(minute,"player"))this.claims.markEngaged("player",command.claim.jobKey,minute);else this.claims.release("player",command.claim.jobKey,minute,true);}else if(command.claim.role!=="rest"&&command.claim.role!=="procurement")this.roster.getAutomation(command.claim.actorId)?.adoptScheduledTask(command.claim.role);}
    const ready=this.procurement?.pending();
    if(ready&&!this.claims.activeClaim(ready.employeeId)){
      if(!this.procurement!.canDispatch(ready))this.procurement!.rejectPending(ready.orderId,this.procurement!.quote(ready.employeeId,ready.supplierId,ready.lines,ready.budgetCents).reason??"employee_unavailable");
      else{
        const key="procurement:"+this.economy.shopId,r=this.claims.tryClaim(ready.employeeId,{role:"procurement",jobKey:key,targetId:ready.orderId,availableSinceMinute:minute,deadlineMinute:null},minute);
        if(r.ok){this.roster.getAutomation(ready.employeeId)?.adoptScheduledTask("idle");if(this.procurement!.start(ready.orderId))this.claims.markEngaged(ready.employeeId,key,minute);else this.claims.release(ready.employeeId,key,minute,true);}
      }
    }
  }
  public finalizeScheduled(minute:number,activeCashierId:string|null=null):void{this.roster?.finishEnduranceMinute(minute,activeCashierId);if(this.scheduler&&this.claims.activeClaim("player")?.role==="cashier"&&this.checkout?.getOperatorId()!=="player")this.claims.release("player",this.cashierKey(),minute,true);}
  public assertCrossDomain(employees:readonly EmployeeSnapshot[],minute:number):void{
    const view=this.playerWork.getView();
    if(this.playerWork.getCurrentMinute()!==minute)throw Error("MANUAL_WORK_CLOCK");
    const claimant=this.claims.resourceClaim(this.resourceKey);
    for(const c of this.claims.getClaims()){
      if(this.scheduler&&c.role!=="restock"){if(c.role==="procurement"){const o=this.procurement?.getView(c.targetId),w=employees.find(e=>e.employeeId===c.actorId);if(!o||o.employeeId!==c.actorId||c.jobKey!=="procurement:"+this.economy.shopId||!o.journey||w?.task!=="idle"||!w.work||Math.hypot(w.work.position.x-o.journey.storePosition.x,w.work.position.y-o.journey.storePosition.y)>1e-6)throw Error("PROCUREMENT_CLAIM_MISMATCH");}else if(c.role==="cashier"){if(c.jobKey!==this.cashierKey()||c.targetId!==this.checkoutTarget()||c.actorId==="player"&&(this.checkout?.getOperatorId()!=="player"||c.phase==="claimed"))throw Error("SCHEDULED_CASHIER_CLAIM");}else if(c.role==="rest"&&(isControlledBackroomRest(this.layout.getDefinition())||isFlexibleBackroom(this.layout.getDefinition()))){const w=employees.find(e=>e.employeeId===c.actorId)?.work,endurance=this.roster?.getEndurance(c.actorId);const evidence=getActualRestSlotEvidence(this.layout.getBackroomRestSpace(),this.claims,c.actorId,w?.position??null,c.targetId);if(!evidence?.reachable||endurance?.slotId!==c.targetId||endurance.phase!==w?.phase||w?.targetRestSlotId!==c.targetId||!["to_rest","resting_facility"].includes(w.phase)||w.phase==="resting_facility"&&!evidence.atSlot)throw Error("REST_CLAIM_MISMATCH");}else if(c.role!=="consultation"||c.actorId==="player"||c.jobKey!=="consult:"+c.targetId||!this.consultations?.getRequests().some(r=>r.requestId===c.targetId))throw Error("SCHEDULED_INVALID_CLAIM");continue;}
      if(c.jobKey!==this.resourceKey||c.role!=="restock"||((!this.scheduler||c.actorId==="player")&&c.phase!=="in_progress")||!this.config.getShop(this.economy.shopId).shelfContainerIds.includes(c.targetId))throw Error("MANUAL_WORK_INVALID_CLAIM");
    }
    if(view.active?(claimant?.actorId!=="player"||claimant.targetId!==view.active.shelfContainerId):claimant?.actorId==="player")throw Error("MANUAL_WORK_PLAYER_CLAIM_MISMATCH");
    for(const employee of employees){
      const work=employee.work,active=!!work&&RESTOCK_WORK_PHASES.includes(work.phase);
      if(active?(!employee.onDuty||employee.task!=="restock"||claimant?.actorId!==employee.employeeId||claimant.targetId!==work!.targetShelfId):!this.scheduler&&claimant?.actorId===employee.employeeId)throw Error("MANUAL_WORK_EMPLOYEE_CLAIM_MISMATCH");
    }
    if(this.scheduler){const snapshot=this.scheduler.exportSnapshot();for(const e of employees){const endurance=this.roster?.getEndurance(e.employeeId);if(endurance&&(endurance.phase==="to_rest"||endurance.phase==="resting_facility")&&(this.claims.activeClaim(e.employeeId)?.role!=="rest"||this.claims.activeClaim(e.employeeId)?.targetId!==endurance.slotId||e.work?.targetRestSlotId!==endurance.slotId||e.work.phase!==endurance.phase))throw Error("REST_ENDURANCE_MISMATCH");if(endurance?.phase==="resting_here"&&(this.claims.activeClaim(e.employeeId)||e.task!=="idle"||this.checkout?.getOperatorId()===e.employeeId||e.work?.targetConsultationRequestId||e.work?.targetShelfId))throw Error("ENDURANCE_RESTING_WORK_CONFLICT");}if(this.scheduler.getLastProcessedMinute()!==minute)throw Error("SCHEDULED_CLOCK");if(snapshot.policies.some(p=>p.orderedRoles.includes("cook"))||snapshot.pendingPlayerRequest&&(snapshot.pendingPlayerRequest.jobKey!==this.cashierKey()||snapshot.pendingPlayerRequest.targetId!==this.checkoutTarget()))throw Error("SCHEDULED_UNSUPPORTED_POLICY");for(const e of employees){const c=this.claims.activeClaim(e.employeeId);if(e.task==="cook"||e.task!=="idle"&&c?.role!==e.task||e.work?.targetConsultationRequestId&&c?.targetId!==e.work.targetConsultationRequestId)throw Error("SCHEDULED_ACTUAL_ROLE");}for(const c of this.claims.getClaims())if(c.actorId!=="player"&&!employees.some(e=>e.employeeId===c.actorId))throw Error("SCHEDULED_UNKNOWN_ACTOR");const operator=this.checkout?.getOperatorId();if(operator&&this.claims.activeClaim(operator)?.role!=="cashier")throw Error("SCHEDULED_OPERATOR");}
    if(claimant&&claimant.actorId!=="player"&&!employees.some(e=>e.employeeId===claimant.actorId))throw Error("MANUAL_WORK_UNKNOWN_ACTOR");
    const batches=new Map<string,{target:string;quantity:number;items:Set<string>}>();
    for(const t of this.economy.exportSnapshot().transactions){
      if(t.type!=="transfer")continue;
      const player=/^transfer:player_work_[1-9]\d*:transfer:\d+$/.test(t.transactionId);
      const employee=employees.some(e=>{const prefix="transfer:employee_"+e.employeeId+"_";return t.transactionId.startsWith(prefix)&&/^[1-9]\d*:transfer:\d+$/.test(t.transactionId.slice(prefix.length));});
      if((!player&&!employee)||t.fromContainerId!==this.config.getShop(this.economy.shopId).warehouseContainerId||!this.config.getShop(this.economy.shopId).shelfContainerIds.includes(t.toContainerId)||t.quantity>12)throw Error("MANUAL_WORK_INVALID_TRANSFER_HISTORY");
      const match=/^(.*):transfer:(\d+)$/.exec(t.transactionId);
      if(!match||Number(match[2])>11)throw Error("MANUAL_WORK_INVALID_TRANSFER_HISTORY");
      const key=match[1]!,batch=batches.get(key)??{target:t.toContainerId,quantity:0,items:new Set<string>()};
      if(batch.target!==t.toContainerId||batch.items.has(t.itemId)||batch.quantity+t.quantity>12)throw Error("MANUAL_WORK_INVALID_TRANSFER_HISTORY");
      batch.quantity+=t.quantity;batch.items.add(t.itemId);batches.set(key,batch);
    }
    if(this.checkout?.getOperatorId()==="player"&&(!this.atCheckout()||view.phase!=="idle"))throw Error("MANUAL_WORK_PLAYER_CHECKOUT_POSITION");
  }
}
