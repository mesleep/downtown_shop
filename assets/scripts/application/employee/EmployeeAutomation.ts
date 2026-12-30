import type {ProcurementPresentation} from "../procurement/EmployeeProcurementService";
import type {RestRoute} from "../../domain/layout/BackroomRestFacilityPrototype";
import type {ActualActivity,EnduranceView} from "../../domain/employee/EmployeeEndurance";
import {RESTOCK_WORK_PHASES,type EmployeeRestockLane} from "../work/ManualWorkRuntime";
import type { EmployeeCookPort,FoodWorkerOffer } from "./EmployeeCookPort";
import type { EmploymentProfile } from "./EmploymentService";
import {EmployeePhysicalWork, EMPLOYEE_BATCH_SIZE, type EmployeeWorkContext, type EmployeeWorkSnapshot, type EmployeeWorkView} from "./EmployeePhysicalWork";
import { respond, restoreHistory, returnAt, trustOf, type Memory, type Reply, type Scene } from "../events/CharacterStory";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { EmployeeDefinition, EmployeeTask } from "../../domain/employee/Employee";
import type { CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import { planAutomaticRestock } from "../shop/AutomaticRestockPlanner";
import { ExecuteAutomaticRestock, type AutomaticRestockResult } from "../shop/ExecuteAutomaticRestock";
import type { CheckoutService } from "../shop/CheckoutService";
import type { CustomerConsultationService } from "../customer/CustomerConsultationService";

export interface EmployeeSnapshot {
  readonly memories?: readonly Memory[];
  readonly schemaVersion: 1|2; readonly work?:EmployeeWorkSnapshot; readonly employeeId: string; readonly task: EmployeeTask;
  readonly onDuty: boolean; readonly lastProcessedMinute: number; readonly lastRestockMinute: number | null;
  /** 下一条补货交易将使用的序号（= 上次已用序号 + 1）；恢复后不得与既有 employee_<id>_<n> 交易冲突。 */
  readonly nextRestockSequence: number;
}
const TASKS: readonly EmployeeTask[] = ["idle", "cashier", "restock", "consultation","cook"];

/**
 * TASK-008 初始员工自动经营：与玩家共用同一 CheckoutService；不创建第二套销售/预留函数。
 * 任务由玩家选择；收银在岗自动值守，补货复用门店自动计划并默认保持玩家售价。
 * 所有推进只看统一游戏分钟；暂停/后台期间由调用方停止 advanceTo 即自然冻结。
 */
export class EmployeeAutomation {
  private task: EmployeeTask;
  private memories: Memory[] = [];
  public getHistory():readonly Memory[] { return this.memories.map(m=>({...m})); }
  public getTrust():number { return trustOf(this.memories); }
  public getLeaveUntil():number { return returnAt(this.memories); }
  public answer(scene:Scene,reply:Reply):void {
    if((this.restockLane?.scheduler&&this.task!=="idle")||!this.onDuty || scene.actor!==this.definition.id || this.checkout.getActive()) throw Error("店员正在忙");
    this.memories=respond(this.memories,scene,reply,this.lastMinute);
    this.onDuty=this.isWorkMinute(this.lastMinute);
    if(!this.onDuty){this.physical?.reset(false);this.releaseInactiveRestockLane();}
    this.applyCurrentTask();
  }
  private onDuty: boolean;
  private lastMinute: number;
  private lastRestockMinute: number | null = null;
  private lastRestock: AutomaticRestockResult | null = null;
  private sequence = 0;
  private readonly physical:EmployeePhysicalWork|null;
  public constructor(private readonly economy: ShopEconomy, private readonly config: GameConfigRegistry,
    _simulation: CustomerStoreSimulation, private readonly checkout: CheckoutService,
    public readonly definition: EmployeeDefinition, startMinute: number,
    private readonly consultations: CustomerConsultationService | null = null, physicalContext?:EmployeeWorkContext, private readonly employment?:EmploymentProfile,private readonly cookPort?:EmployeeCookPort,private readonly restockLane?:EmployeeRestockLane) {
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("EMPLOYEE_INVALID_START_MINUTE");
    this.task = restockLane?.scheduler?"idle":definition.defaultTask; this.lastMinute = startMinute; this.onDuty = this.isWorkMinute(startMinute);
    if(physicalContext&&consultations)consultations.enablePhysicalConsultation(physicalContext);
    this.physical=physicalContext?new EmployeePhysicalWork(physicalContext,!!employment,cookPort,consultations?{
      getAllTargets:()=>consultations.getPhysicalTargets(),
      getTargets:()=>consultations.getPhysicalTargets().filter(t=>!this.restockLane?.scheduler||this.restockLane.scheduler.getActiveClaim(this.definition.id)?.targetId===t.requestId),getCustomers:()=>consultations.getCustomerPositions(),
      hasRequest:id=>consultations.getRequests().some(r=>r.requestId===id),
      claim:id=>consultations.claimRequest(id,this.definition.id),release:id=>consultations.releaseRequest(id,this.definition.id),
      answer:(id,position)=>consultations.answerAt(id,this.definition.id,this.lastMinute,position,physicalContext)!==null,
    }:undefined):null;
    this.physical?.reset(this.onDuty);
  }
  private isWorkMinute(absMinute: number, history = this.memories): boolean {
    const m = absMinute % 1440;
    return (!this.employment||this.employment.canWork(this.definition.id,absMinute)) && absMinute >= returnAt(history) && m >= this.definition.workStartMinuteOfDay && m < this.definition.workEndMinuteOfDay;
  }
  private actualActivity:ActualActivity={kind:"idle"};
  public getActualActivity():ActualActivity{return this.actualActivity;}
  public estimateWorkUnits(role:EmployeeTask,target:string):number{return this.physical?.estimateWorkUnits(role,target)??Infinity;}
  public beginFacilityRest(slotId:string,route:RestRoute):void{if(this.task!=="idle"||!this.physical)throw Error("REST_WORKER_BUSY");this.physical.beginRestRoute(slotId,route);}
  public clearFacilityRest():void{this.physical?.reset(this.onDuty);}
  public scheduledAvailable(minute:number):boolean{return this.isWorkMinute(minute);}
  public getProcurementStorePosition(){return this.physical?.view().position??null;}
  public getProcurementSpeedBps():number{return this.employment?.speedBps(this.definition.id,"idle")??10000;}
  public adoptScheduledTask(task:EmployeeTask):void{if(!this.restockLane?.scheduler)throw Error("WORK_NOT_SCHEDULED");this.physical?.reset(this.onDuty);this.task=task;}
  public canCook():boolean{return !!this.physical?.getAvailableCookStationId();}
  public hasCookAssignment():boolean{return this.cookPort?.getWorkerAssignment(this.definition.id)!=null;}
  public canInterruptCooking():boolean{return !this.hasCookAssignment()||!!this.cookPort?.interruptWorker;}
  public interruptCooking():boolean{return !this.hasCookAssignment()||this.cookPort?.interruptWorker?.(this.definition.id,this.lastMinute)===true;}
  public getFoodWorkerOffer():FoodWorkerOffer|null {
    if(!this.onDuty||this.task!=="cook")return null;
    const stationId=this.physical?.getReadyCookStationId();if(!stationId)return null;
    return {id:this.definition.id,stationId,atWorkPoint:true,available:!this.hasCookAssignment(),
      efficiencyBps:this.employment?.speedBps(this.definition.id,"cook")??10000};
  }
  public getTask(): EmployeeTask { return this.task; }
  public isOnDuty(): boolean { return this.onDuty; }
  public getLastProcessedMinute(): number { return this.lastMinute; }
  public getLastRestockResult(): AutomaticRestockResult | null { return this.lastRestock; }
  public getPresentationState(): { readonly task: EmployeeTask; readonly onDuty: boolean; readonly stationedAtCheckout: boolean; readonly work?:EmployeeWorkView;readonly endurance?:EnduranceView;readonly procurement?:ProcurementPresentation } {
    const rawWork=this.physical?.view(),procurement=this.restockLane?.procurementPresentation?.(this.definition.id),endurance=this.employment?.getEndurance?.(this.definition.id);
    const work=rawWork&&endurance?.phase==="resting_here"?{...rawWork,statusLabel:"原地休息"}:rawWork&&endurance?.phase==="draining"?{...rawWork,statusLabel:"交接后休息"}:rawWork;
    return { ...(endurance?{endurance}:{}),...(procurement?{procurement}:{}),task: this.task, onDuty: this.onDuty, stationedAtCheckout: this.checkout.getOperatorId() === this.definition.id, ...(work?{work:procurement&&procurement.phase!=="pending_dispatch"?{...work,statusLabel:procurement.statusLabel}:work.phase==="cook_ready"&&this.hasCookAssignment()?{...work,statusLabel:"制作中"}:work}:{}) };
  }
  /** 玩家选择当前工作任务；收银/待命/补货/咨询。离岗或换岗同一分钟即执行相应停止/取消策略。 */
  public assignTask(task: EmployeeTask): boolean {
    if(this.restockLane?.scheduler)return false;
    if (!TASKS.includes(task)||(task==="cook"&&!this.canCook())) return false;
    if(this.task==="cook"&&task!==this.task&&!this.interruptCooking())return false;
    if(this.task!==task){this.physical?.reset(this.onDuty);this.releaseInactiveRestockLane();}
    this.task = task;
    this.applyCurrentTask();
    return true;
  }
  private releaseInactiveRestockLane():void{
    const w=this.physical?.view();
    if(!w||!RESTOCK_WORK_PHASES.includes(w.phase))this.restockLane?.release(this.definition.id,this.lastMinute);
  }
  private nextRestockShelf():string|null{
    const scheduled=this.restockLane?.scheduler?.getActiveClaim(this.definition.id);
    if(this.restockLane?.scheduler)return scheduled?.role==="restock"&&scheduled.phase!=="draining"?scheduled.targetId:null;
    const target=planAutomaticRestock(this.economy,this.config,this.economy.shopId,"keep").lines[0]?.toContainerId??null;
    if(!target)return null;
    return !this.restockLane||this.restockLane.tryClaim(this.definition.id,target,this.lastMinute)?target:null;
  }
  private applyCurrentTask(): void {
    const scheduled=this.restockLane?.scheduler?.getActiveClaim(this.definition.id);
    if(this.restockLane?.scheduler&&scheduled?.phase==="draining"){if(this.checkout.getOperatorId()===this.definition.id)this.checkout.requestReleaseAfterCurrent(this.definition.id);return;}
    const shouldCashier = this.onDuty && this.task === "cashier" && (!this.physical||this.physical.ready());
    if (shouldCashier) this.checkout.enterStation(this.lastMinute, this.definition.id);
    else if (this.checkout.getOperatorId() === this.definition.id) this.checkout.leaveStation(this.definition.id);
  }
  public prepareRosterAdvance():void {this.physical?.beginAdvance();}
  public advanceTo(absMinute: number,preserveTrace=false): AutomaticRestockResult | null {
    if (!Number.isSafeInteger(absMinute) || absMinute < this.lastMinute) throw new Error("EMPLOYEE_INVALID_TIME_ADVANCE");
    if(absMinute>this.lastMinute&&!preserveTrace)this.physical?.beginAdvance();
    while (this.lastMinute < absMinute) {
      this.lastMinute += 1;
      const scheduled=this.restockLane?.scheduler?.getActiveClaim(this.definition.id);
      this.onDuty = this.isWorkMinute(this.lastMinute)||!!(scheduled&&this.task!=="idle");
      this.actualActivity={kind:this.onDuty?"idle":"off_shift"};
      if(scheduled?.role==="procurement"){
        const e=this.employment?.getEndurance?.(this.definition.id),step=this.restockLane?.stepProcurement?.(this.definition.id,scheduled.targetId,this.lastMinute,this.getProcurementSpeedBps(),this.isWorkMinute(this.lastMinute)&&(!e||e.phase==="available"));
        if(!step)throw Error("PROCUREMENT_EXECUTOR_MISSING");
        this.task="idle";this.physical?.updateProcurementStorePose(step.storePosition,step.regionId==="scene_shop"?step.trace:[],this.onDuty,this.getProcurementSpeedBps());
        if(step.activity)this.actualActivity={kind:step.activity,role:"service"};
        this.employment?.recordActivity(this.definition.id,this.lastMinute,step.activity!==null);
        continue;
      }
      if(scheduled?.role==="rest"){if(this.physical?.stepRest(this.onDuty,this.employment?.speedBps(this.definition.id,"idle")))this.actualActivity={kind:"rest_travel"};continue;}
      if(this.restockLane?.scheduler&&(!scheduled||this.task==="idle")){this.physical?.reset(this.onDuty);this.employment?.recordActivity(this.definition.id,this.lastMinute,false);continue;}
      if(this.physical){
        const prior=this.physical.view(),priorTask=this.task,priorRemaining=this.physical.snapshot().remainingMinutes;
        if(this.restockLane&&RESTOCK_WORK_PHASES.includes(prior.phase)&&(!prior.targetShelfId||!this.restockLane.owns(this.definition.id,prior.targetShelfId)))this.physical.reset(this.onDuty);
        this.physical.step(this.task,this.onDuty,()=>this.nextRestockShelf(),
          id=>this.runRestock(this.lastMinute,id),()=>{},this.employment?.speedBps(this.definition.id,this.task));
        const work=this.physical.view(),phase=work.phase;
        if(priorTask==="cashier"||priorTask==="restock"||priorTask==="consultation"||priorTask==="cook"){
          if(Math.hypot(work.position.x-prior.position.x,work.position.y-prior.position.y)>1e-7)this.actualActivity={kind:priorTask==="restock"&&prior.phase==="to_shelf"?"carrying":"walking",role:priorTask};
          else if(priorTask==="restock"&&(prior.phase==="loading"||prior.phase==="shelving")&&(phase!==prior.phase||this.physical.snapshot().remainingMinutes<priorRemaining))this.actualActivity={kind:prior.phase,role:"restock"};
          else if(priorTask==="cashier"&&prior.phase==="checkout_setup"&&(phase!==prior.phase||this.physical.snapshot().remainingMinutes<priorRemaining))this.actualActivity={kind:"cashier",role:"cashier"};
          else if(priorTask==="consultation"&&this.physical.didConsultationWork())this.actualActivity={kind:"consulting",role:"consultation"};
        }
        if(this.restockLane?.scheduler&&(this.task==="restock"||this.task==="consultation")&&(phase==="idle"||phase==="blocked")){this.task="idle";this.onDuty=this.isWorkMinute(this.lastMinute);this.physical.reset(this.onDuty);}
        if(RESTOCK_WORK_PHASES.includes(phase)&&work.targetShelfId)this.restockLane?.markProgress(this.definition.id,work.targetShelfId,this.lastMinute);
        this.releaseInactiveRestockLane();
        this.employment?.recordActivity(this.definition.id,this.lastMinute,this.onDuty&&(phase.startsWith("to_")||phase==="loading"||phase==="shelving"||phase==="checkout_setup"||(phase==="cashier_ready"&&this.checkout.getOperatorId()===this.definition.id&&this.checkout.getActive()!==null)||this.physical.didConsultationWork()||phase==="cook_setup"||(phase==="cook_ready"&&this.hasCookAssignment())));
        this.applyCurrentTask();
        continue;
      }
      this.applyCurrentTask();
      if (this.onDuty && this.task === "restock" && this.lastMinute % this.definition.restockIntervalMinutes === 0) {
        this.runRestock(this.lastMinute);
      }
      if (this.onDuty && this.task === "consultation") this.consultations?.answerOldest(this.definition.id, this.lastMinute);
    }
    this.applyCurrentTask();
    return this.lastRestock;
  }
  public reconcileEmploymentDuty():void {
    const duty=this.isWorkMinute(this.lastMinute);
    if(duty!==this.onDuty){this.onDuty=duty;this.physical?.reset(duty);this.releaseInactiveRestockLane();this.applyCurrentTask();}
  }
  public reconcilePhysicalWork():void {if(this.physical){this.physical.reconcile(this.onDuty);this.releaseInactiveRestockLane();this.applyCurrentTask();}}
  private runRestock(absMinute: number, targetShelfId?:string): void {
    if(this.restockLane&&(!targetShelfId||!this.restockLane.owns(this.definition.id,targetShelfId)))return;
    // 默认保持售价，不覆盖玩家手动定价；仅当该员工配置明确为reference时才使用参考价。
    let plan = planAutomaticRestock(this.economy, this.config, this.economy.shopId, targetShelfId===undefined?this.definition.restockPricingMode:"keep");
    if(targetShelfId!==undefined){let left=EMPLOYEE_BATCH_SIZE;const lines=plan.lines.filter(x=>x.toContainerId===targetShelfId).flatMap(x=>{const quantity=Math.min(left,x.quantity);left-=quantity;return quantity>0?[{...x,quantity}]:[];});plan={...plan,lines,totalQuantity:EMPLOYEE_BATCH_SIZE-left};}
    if (plan.totalQuantity <= 0) { this.lastRestock = null; return; }
    this.sequence += 1;
    const result = new ExecuteAutomaticRestock(this.economy, this.config).execute(plan, `employee_${this.definition.id}_${this.sequence}`);
    this.lastRestock = result; this.lastRestockMinute = absMinute;
  }
  public exportSnapshot(): EmployeeSnapshot {
    return { ...(this.memories.length ? {memories:this.getHistory()} : {}), schemaVersion: this.physical?2:1,...(this.physical?{work:this.physical.snapshot()}:{}), employeeId: this.definition.id, task: this.task, onDuty: this.onDuty,
      lastProcessedMinute: this.lastMinute, lastRestockMinute: this.lastRestockMinute,
      nextRestockSequence: this.sequence + 1 };
  }
  /**
   * 严格恢复员工状态。`syncStation` 默认 true 保持旧行为（离开/重新进入收银岗位）；
   * 统一存档恢复必须传 false：在途收银员与 active 服务由收银快照精确恢复，不能在恢复时被
   * leaveStation 取消订单或重新创建服务。真实员工在岗关系由统一校验器核对。
   */
  public restoreSnapshot(raw: unknown, syncStation = true): void {
    const fail = (d: string): never => { throw new Error(`INVALID_EMPLOYEE_SNAPSHOT:${d}`); };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== (this.physical?2:1) || (!this.physical&&Object.prototype.hasOwnProperty.call(s,"work")) || s.employeeId !== this.definition.id || !TASKS.includes(s.task as EmployeeTask) || (s.task==="cook"&&(!this.physical||!this.cookPort))
      || typeof s.onDuty !== "boolean" || !Number.isSafeInteger(s.lastProcessedMinute) || (s.lastProcessedMinute as number) < 0
      || !Number.isSafeInteger(s.nextRestockSequence) || (s.nextRestockSequence as number) < 1) fail("fields");
    const minute = s.lastProcessedMinute as number;
    const history=restoreHistory(s.memories,minute);
    if (s.onDuty !== (this.isWorkMinute(minute,history)||!!(this.restockLane?.scheduler?.getActiveClaim(this.definition.id)&&s.task!=="idle"))) fail("dutyShift");
    if (s.lastRestockMinute !== null && (!Number.isSafeInteger(s.lastRestockMinute) || (s.lastRestockMinute as number) < 0 || (s.lastRestockMinute as number) > minute)) fail("restockTime");
    const lastRestockMinute = s.lastRestockMinute as number | null;
    const nextRestockSequence = s.nextRestockSequence as number;
    if (lastRestockMinute !== null && (!this.physical&&(!this.isWorkMinute(lastRestockMinute) || lastRestockMinute % this.definition.restockIntervalMinutes !== 0))) fail("restockSchedule");
    if ((nextRestockSequence === 1) !== (lastRestockMinute === null)) fail("sequenceRestockMismatch");
    this.physical?.restore(s.work,s.task as EmployeeTask,s.onDuty as boolean);
    this.memories=history;
    const task = s.task as EmployeeTask; this.task = task; this.onDuty = s.onDuty as boolean; this.lastMinute = minute;
    this.lastRestockMinute = lastRestockMinute;
    this.sequence = nextRestockSequence - 1;
    // lastRestock result is presentation-only and not part of the snapshot; never resurrect stale feedback.
    this.lastRestock = null;
    if (syncStation) {
      this.checkout.leaveStation(this.definition.id);
      this.applyCurrentTask();
    }
  }
}
