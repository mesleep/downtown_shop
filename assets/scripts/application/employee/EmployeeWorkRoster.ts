import {createBackroomRestSlotPort,tryClaimRestCandidate} from "./BackroomRestSlotAccess";
import type {EmployeeRestockLane} from "../work/ManualWorkRuntime";
import type { EmployeeCookPort,FoodWorkerOffer } from "./EmployeeCookPort";
import { EmployeeAutomation,type EmployeeSnapshot } from "./EmployeeAutomation";
import { EmploymentService,type EmploymentCandidate,type EmploymentRole } from "./EmploymentService";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import type { CheckoutService } from "../shop/CheckoutService";
import type { CustomerConsultationService } from "../customer/CustomerConsultationService";
import type { EmployeeWorkContext } from "./EmployeePhysicalWork";
import type { EmployeeTask } from "../../domain/employee/Employee";
import { validateStoreLayoutAccessibility } from "../../domain/layout/StoreAccessibility";
export interface LegacyEmployeeRosterSnapshot {readonly schemaVersion:1;readonly additional:readonly EmployeeSnapshot[]}
export interface SoloEmployeeRosterSnapshot {readonly schemaVersion:2;readonly lastProcessedMinute:number;readonly workers:readonly EmployeeSnapshot[]}
export type EmployeeRosterSnapshot=LegacyEmployeeRosterSnapshot|SoloEmployeeRosterSnapshot;
const physicalRoles:readonly EmployeeTask[]=["restock","cashier","consultation","cook"];
const isTask=(r:EmploymentRole):r is EmployeeTask=>r==="idle"||physicalRoles.includes(r as EmployeeTask);
const sameKeys=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===[...keys].sort().join(",");
/** Small real roster: one shared customer/checkout/economy, one automation per contracted worker. */
export class EmployeeWorkRoster {
  private readonly workers=new Map<string,EmployeeAutomation>();
  private lastMinute:number;
  public constructor(private readonly primary:EmployeeAutomation|null,private readonly employment:EmploymentService,
    private readonly economy:ShopEconomy,private readonly config:GameConfigRegistry,private readonly customers:CustomerStoreSimulation,
    private readonly checkout:CheckoutService,private readonly consultations:CustomerConsultationService|null,
    private readonly context:EmployeeWorkContext,private readonly capacity=2,private readonly cookPort?:EmployeeCookPort,private readonly restockLane?:EmployeeRestockLane,soloStartMinute?:number){
    const minute=primary?.getLastProcessedMinute()??soloStartMinute;
    if(!Number.isInteger(capacity)||capacity<1||capacity>4||minute===undefined||!Number.isSafeInteger(minute)||minute<0||
      (primary!==null?!employment.getContract(primary.definition.id):minute!==employment.getLastProcessedMinute()))throw Error("INVALID_EMPLOYEE_ROSTER");
    this.lastMinute=minute;
    if(primary)this.workers.set(primary.definition.id,primary);
    if(this.employment.hasFacilityRest()){if(!this.restockLane?.restClaims)throw Error("REST_CLAIMS_REQUIRED");this.employment.bindRestFacilityPort(createBackroomRestSlotPort(()=>this.context.getBackroomRestSpace?.()??null,this.restockLane.restClaims,id=>this.workers.get(id)?.getPresentationState().work?.position??null));}
  }
  public getAutomations(){return Array.from(this.workers.values()).sort((a,b)=>a.definition.id.localeCompare(b.definition.id));}
  public getAutomation(id:string){return this.workers.get(id)??null;}
  public getLastProcessedMinute():number{return this.primary?.getLastProcessedMinute()??this.lastMinute;}
  public isSoloRoster():boolean{return this.primary===null;}
  private isActive(id:string){const c=this.employment.getContract(id);return !!c&&c.status!=="resigned";}
  private canRelease(id:string){return (this.checkout.getOperatorId()!==id||this.checkout.getActive()===null)&&(this.workers.get(id)?.canInterruptCooking()??true);}
  private canUseRole(role:EmployeeTask,except?:string):boolean{
    if(role==="idle")return true;
    if(!this.restockLane?.scheduler&&this.getAutomations().some(e=>e.definition.id!==except&&this.isActive(e.definition.id)&&e.getTask()===role))return false;
    if(role==="cook")return !this.restockLane?.scheduler&&( this.primary?.canCook()??!!this.cookPort?.getStations().length);
    const report=validateStoreLayoutAccessibility(this.context.getSnapshot(),this.context.getDefinition());
    return role==="cashier"?!!report.checkoutReachCell:role==="restock"?!!report.storageReachCell&&report.shelves.some(x=>!!x.reachCell):!!report.entranceReachCell;
  }
  private getAvailableRole():EmployeeTask|null{return physicalRoles.find(r=>this.canUseRole(r))??null;}
  public canRecruit(candidate:EmploymentCandidate):boolean{
    return !this.employment.getContract(candidate.definition.id)&&this.getAutomations().filter(e=>this.isActive(e.definition.id)).length<this.capacity&&this.getAvailableRole()!==null;
  }
  private create(candidate:EmploymentCandidate,minute:number):EmployeeAutomation{
    return new EmployeeAutomation(this.economy,this.config,this.customers,this.checkout,candidate.definition,minute,this.consultations,this.context,this.employment,this.cookPort,this.restockLane);
  }
  public hire(candidate:EmploymentCandidate,wageCents:number):boolean{
    const actual=this.employment.getCandidates().find(c=>c.definition.id===candidate.definition.id);
    if(!actual||!this.canRecruit(actual))return false;
    const role=this.getAvailableRole();if(!role)return false;
    const minute=this.getLastProcessedMinute();
    if(minute!==this.employment.getLastProcessedMinute())return false; // no mid-tick recruitment
    if(!this.employment.hire(actual.definition.id,wageCents,()=>true))return false;
    if(this.restockLane&&!this.restockLane.registerActor(actual.definition.id))throw Error("WORK_ACTOR_REGISTER_FAILED");
    const worker=this.create(actual,minute);if(this.restockLane?.scheduler){if(!this.restockLane.scheduler.setPolicy(actual.definition.id,[role]))throw Error("WORK_POLICY_INIT");}else worker.assignTask(role);
    this.workers.set(actual.definition.id,worker);return true;
  }
  public canAssign(id:string,role:EmploymentRole):boolean{
    const worker=this.workers.get(id);return !!worker&&this.isActive(id)&&isTask(role)&&(!!this.restockLane?.scheduler||this.canRelease(id))&&this.canUseRole(role,id);
  }
  public assign(id:string,role:EmploymentRole):boolean{
    if(!this.canAssign(id,role)||!isTask(role))return false;
    return this.restockLane?.scheduler?this.restockLane.scheduler.setPolicy(id,[role]):this.workers.get(id)!.assignTask(role);
  }
  public getEndurance(id:string){return this.employment.getEndurance(id);}
  public getEnduranceProfile(id:string){return this.employment.getEnduranceProfile(id);}
  public canStartEnduranceWork(id:string,units:number):boolean{return this.employment.canStartWork(id,units);}
  public requestEnduranceRest(id:string):boolean{return this.employment.requestRest(id);}
  public finishEnduranceMinute(minute:number,activeCashierId:string|null):void{
    if(!this.employment.hasEndurance())return;for(const worker of this.getAutomations()){const id=worker.definition.id;if(!this.isActive(id))continue;
      const observed=worker.getActualActivity();if(id===activeCashierId&&observed.kind!=="idle"&&observed.kind!=="cashier")throw Error("ENDURANCE_CONFLICTING_CHECKOUT_ACTIVITY");
      const sample=id===activeCashierId?{kind:"cashier" as const,role:"cashier" as const}:worker.getActualActivity();
      this.employment.recordActualMinute(id,minute,sample);let view=this.employment.getEndurance(id)!;
      const claims=this.restockLane?.restClaims,claim=claims?.activeClaim(id),work=worker.getPresentationState().work;
      if(claim?.role==="rest"&&claims){
        if(view.phase==="to_rest"&&work?.phase==="resting_facility"){if(this.employment.arriveRest(id,claim.targetId)){claims.markEngaged(id,claim.jobKey,minute);view=this.employment.getEndurance(id)!;}else{worker.clearFacilityRest();claims.release(id,claim.jobKey,minute,true);this.employment.abandonRest(id);continue;}}
        if(view.phase!=="to_rest"&&view.phase!=="resting_facility"||view.canResume||!worker.isOnDuty()||!["to_rest","resting_facility"].includes(work?.phase??"")){worker.clearFacilityRest();claims.release(id,claim.jobKey,minute,true);if(view.canResume)this.employment.resumeRest(id);else this.employment.abandonRest(id);}
        continue;
      }
      if(view.phase==="draining"&&!this.restockLane?.scheduler?.getActiveClaim(id)&&worker.getTask()==="idle"){
        const candidate=claims&&worker.isOnDuty()&&work?tryClaimRestCandidate(this.context.getBackroomRestSpace?.()??null,claims,id,work.position,minute,undefined,Math.max(0,view.staminaUnits-Math.ceil(view.capacityUnits/10))):null;
        if(candidate&&claims){worker.beginFacilityRest(candidate.candidate.slot.slotId,candidate.candidate.route);this.employment.enterRest(id,candidate.candidate.slot.slotId);if(this.employment.getEndurance(id)?.slotId!==candidate.candidate.slot.slotId){worker.clearFacilityRest();claims.release(id,candidate.claim.jobKey,minute,true);}else if(worker.getPresentationState().work?.phase==="resting_facility")claims.markEngaged(id,candidate.claim.jobKey,minute);}
        else this.employment.enterRest(id);
      }else if(view.canResume)this.employment.resumeRest(id);
    }
  }
  public getPolicy(id:string){return this.restockLane?.scheduler?.getPolicy(id)??null;}
  public setPolicy(id:string,roles:readonly import("../work/WorkScheduler").PolicyRole[]):boolean{return !!this.restockLane?.scheduler&&this.isActive(id)&&roles.every(r=>r!=="cook"&&this.canUseRole(r,id))&&this.restockLane.scheduler.setPolicy(id,roles);}
  public canSetResting(id:string,resting:boolean):boolean{
    const c=this.employment.getContract(id);if(this.employment.hasEndurance()){const e=this.employment.getEndurance(id);return !!this.workers.get(id)&&c?.status==="employed"&&!!e&&(resting?e.phase==="available"||e.phase==="draining":e.canResume);}
    return !!this.workers.get(id)&&c?.status==="employed"&&(!resting||this.canRelease(id))&&(!this.restockLane?.scheduler||!this.restockLane.scheduler.getActiveClaim(id));
  }
  public setResting(id:string,resting:boolean):boolean{
    if(this.employment.hasEndurance()){if(!this.canSetResting(id,resting))return false;const claims=this.restockLane?.restClaims,c=claims?.activeClaim(id);if(!resting&&c?.role==="rest"&&claims){this.workers.get(id)!.clearFacilityRest();claims.release(id,c.jobKey,this.getLastProcessedMinute(),true);}return this.employment.setResting(id,resting);}
    if(!this.canSetResting(id,resting)||(resting&&!this.workers.get(id)!.interruptCooking())||!this.employment.setResting(id,resting))return false;
    this.workers.get(id)!.reconcileEmploymentDuty();return true;
  }
  public canConfirmDeparture(id:string):boolean{return !!this.workers.get(id)&&this.employment.getContract(id)?.status==="resignation_pending"&&this.canRelease(id)&&(!this.restockLane?.scheduler||!this.restockLane.scheduler.getActiveClaim(id));}
  public confirmDeparture(id:string):boolean{
    if(!this.canConfirmDeparture(id)||!this.workers.get(id)!.interruptCooking()||!this.employment.confirmDeparture(id,()=>this.canRelease(id)))return false;
    const worker=this.workers.get(id)!;if(this.restockLane?.scheduler){this.restockLane.scheduler.removeActor(id);worker.adoptScheduledTask("idle");}else worker.assignTask("idle");worker.reconcileEmploymentDuty();return true;
  }
  public getFoodWorkerOffers():readonly FoodWorkerOffer[]{return this.getAutomations().flatMap(w=>{const offer=w.getFoodWorkerOffer();return offer?[offer]:[];});}
  public getWork(id:string){const worker=this.workers.get(id);if(!worker)return null;const d=worker.getPresentationState();
    return {role:d.task,actualStatus:d.onDuty?(d.work?.statusLabel??"在岗"):"离岗"};
  }
  /** Root still owns unified customer/checkout/finance time; this advances employees only. */
  public advanceTo(minute:number):void{
    const from=this.getLastProcessedMinute();
    if(!Number.isSafeInteger(minute)||minute<from)throw Error("INVALID_ROSTER_ADVANCE");
    const workers=this.getAutomations();
    if(minute>from)for(const w of workers)w.prepareRosterAdvance();
    for(let m=from+1;m<=minute;m++)for(const worker of workers)worker.advanceTo(m,true);
    this.lastMinute=minute;
  }
  public reconcilePhysicalWork():void{for(const w of this.getAutomations())w.reconcilePhysicalWork();}
  public exportSnapshot():EmployeeRosterSnapshot{return this.primary?{schemaVersion:1,additional:this.getAutomations().filter(e=>e!==this.primary).map(e=>e.exportSnapshot())}:{schemaVersion:2,lastProcessedMinute:this.lastMinute,workers:this.getAutomations().map(e=>e.exportSnapshot())};}
  /** Primary and employment already restored, checkout actor validation performed by root. */
  public restoreSnapshot(raw:unknown):void{
    const minute=this.getLastProcessedMinute();
    let snapshots:unknown[];
    const next=new Map<string,EmployeeAutomation>();
    if(this.primary){
      if(!sameKeys(raw,["schemaVersion","additional"])||raw.schemaVersion!==1||!Array.isArray(raw.additional))throw Error("INVALID_ROSTER_SNAPSHOT");
      next.set(this.primary.definition.id,this.primary);snapshots=raw.additional;
    }else{
      if(!sameKeys(raw,["schemaVersion","lastProcessedMinute","workers"])||raw.schemaVersion!==2||raw.lastProcessedMinute!==minute||!Array.isArray(raw.workers))throw Error("INVALID_ROSTER_SNAPSHOT");
      snapshots=raw.workers;
    }
    for(const value of snapshots){
      const s=value as EmployeeSnapshot;
      if(!s||typeof s!=="object"||typeof s.employeeId!=="string"||next.has(s.employeeId)||s.lastProcessedMinute!==minute||s.schemaVersion!==2)throw Error("INVALID_ROSTER_SNAPSHOT");
      const candidate=this.employment.getCandidates().find(c=>c.definition.id===s.employeeId);
      if(!candidate||!this.employment.getContract(s.employeeId))throw Error("INVALID_ROSTER_SNAPSHOT");
      const worker=this.create(candidate,minute);worker.restoreSnapshot(s,false);
      const prefix="transfer:employee_"+candidate.definition.id+"_";
      const matches=this.economy.exportSnapshot().transactions.filter(t=>t.type==="transfer"&&t.transactionId.startsWith(prefix)).map(t=>/^(\d+):transfer:\d+$/.exec(t.transactionId.slice(prefix.length)));
      if(matches.some(m=>!m||Number(m[1])<1||Number(m[1])>=s.nextRestockSequence))throw Error("INVALID_ROSTER_TRANSFER_SEQUENCE");
      next.set(candidate.definition.id,worker);
    }
    if(this.employment.getContracts().some(c=>!next.has(c.employeeId))||Array.from(next).filter(([id])=>this.isActive(id)).length>this.capacity)throw Error("INVALID_ROSTER_SNAPSHOT");
    for(const role of physicalRoles)if(!this.restockLane?.scheduler&&Array.from(next.values()).filter(e=>this.isActive(e.definition.id)&&e.getTask()===role).length>1)throw Error("INVALID_ROSTER_ROLE_CONFLICT");
    const operator=this.checkout.getOperatorId();
    if(operator&&operator!=="player"){
      const worker=next.get(operator),state=worker?.getPresentationState();
      if(!state||!state.onDuty||state.task!=="cashier"||state.work?.phase!=="cashier_ready")throw Error("INVALID_ROSTER_CHECKOUT_OPERATOR");
    }
    this.workers.clear();for(const [id,w] of next)this.workers.set(id,w);
  }
}
