import {EmployeeEndurance,type ActualActivity,type EnduranceProfile,type EnduranceSnapshot,type EnduranceView,type EnduranceRestSlotPort} from "../../domain/employee/EmployeeEndurance";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { FinanceRulesConfig } from "../../domain/shop/FinanceRules";
import { validateEmployeeDefinition, type EmployeeDefinition } from "../../domain/employee/Employee";
import { PayOperatingExpense } from "../economy/PayOperatingExpense";
import type { OperatingBill } from "../finance/OperatingFinance";

export type EnduranceMode="endurance-v1";
export const ENDURANCE_MAIN_KEY="town_shop.save.endurance.main.v1", ENDURANCE_BACKUP_KEY="town_shop.save.endurance.backup.v1";
export interface EmploymentEnduranceSnapshot{readonly schemaVersion:1;readonly employees:readonly EnduranceSnapshot[]}
export type EmploymentRole = "idle"|"cashier"|"restock"|"consultation"|"cook"|"service";
export interface EmploymentCandidate {
  readonly definition: EmployeeDefinition;
  readonly expectedWageCents: number;
  readonly skills: Readonly<Record<EmploymentRole,number>>;
  readonly enduranceProfile?:EnduranceProfile;
}
export interface EmploymentContract {
  readonly employeeId:string; readonly hiredAtMinute:number; readonly firstPayDay:number;
  readonly wageCents:number; readonly scheduledWage: {readonly amountCents:number; readonly effectiveDay:number}|null;
  readonly motivation:number; readonly trust:number; readonly staminaBps:number;
  readonly lowWageDays:number; readonly lastActualWageCents:number|null;
  readonly lastActivityMinute:number; readonly resting:boolean;
  readonly status:"employed"|"resignation_pending"|"resigned";
  readonly resignedAtMinute:number|null;
}
export interface EmploymentWageBill extends OperatingBill {readonly kind:"wage";readonly employeeId:string;readonly dayIndex:number}
export interface EmploymentSnapshot {readonly schemaVersion:1; readonly lastProcessedMinute:number;readonly contracts:readonly EmploymentContract[]; readonly bills:readonly EmploymentWageBill[]}
export interface EmploymentProfile {
  canWork(id:string,minute:number):boolean;
  speedBps(id:string,role:EmploymentRole):number;
  recordActivity(id:string,minute:number,working:boolean):void;
  getEndurance?(id:string):EnduranceView|null;
}
const roles:readonly EmploymentRole[]=["idle","cashier","restock","consultation","cook","service"];
const integer=(n:unknown,min:number,max=Number.MAX_SAFE_INTEGER):n is number=>Number.isSafeInteger(n)&&Number(n)>=min&&Number(n)<=max;
const wage=(n:unknown):n is number=>integer(n,1,1000000);
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const time=(m:number)=>({dayIndex:Math.floor(m/1440),minuteOfDay:m%1440});
const billId=(id:string,d:number)=>`wage_${id}_day_${String(d).padStart(4,"0")}`;
const copy=(c:EmploymentContract):EmploymentContract=>({...c,scheduledWage:c.scheduledWage?{...c.scheduledWage}:null});
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===[...keys].sort().join(",");
const CONTRACT_KEYS=["employeeId","hiredAtMinute","firstPayDay","wageCents","scheduledWage","motivation","trust","staminaBps","lowWageDays","lastActualWageCents","lastActivityMinute","resting","status","resignedAtMinute"];
const BILL_KEYS=["billId","kind","employeeId","dayIndex","amountCents","dueAtMinute","graceUntilMinute","status","paidAtMinute"];

/** Real human-resources/payroll service. All money moves through the existing shop expense transaction. */
export class EmploymentService implements EmploymentProfile {
  private lastMinute:number;
  private endurance=new Map<string,EmployeeEndurance>();
  private facilityPort:EnduranceRestSlotPort|undefined;
  public bindRestFacilityPort(port:EnduranceRestSlotPort):void{if(!this.facilityRestEnabled)throw Error("REST_MODE");this.facilityPort=port;}
  public hasFacilityRest():boolean{return this.facilityRestEnabled;}
  private restPort():EnduranceRestSlotPort|undefined{return this.facilityRestEnabled?{getRestSlot:(id,slot)=>this.facilityPort?.getRestSlot(id,slot)??null}:undefined;}
  public arriveRest(id:string,slot:string):boolean{return this.endurance.get(id)?.arriveAtFacility(slot)??false;}
  public abandonRest(id:string):boolean{return this.endurance.get(id)?.abandonFacility()??false;}
  public hasEndurance():boolean{return !!this.enduranceMode;}
  public getEndurance(id:string):EnduranceView|null{return this.endurance.get(id)?.getView()??null;}
  public getEnduranceProfile(id:string):EnduranceProfile|null{const profile=this.candidates.get(id)?.enduranceProfile;return this.enduranceMode&&profile?{...profile}:null;}
  public requestRest(id:string):boolean{return this.endurance.get(id)?.requestRest()??false;}
  public resumeRest(id:string):boolean{return this.endurance.get(id)?.resume()??false;}
  public canStartWork(id:string,units:number):boolean{return this.endurance.get(id)?.canStartWork(units)??!this.enduranceMode;}
  public enterRest(id:string,slot?:string):boolean{return this.endurance.get(id)?.enterRestAtSafeBoundary(slot)??false;}
  public recordActualMinute(id:string,minute:number,activity:ActualActivity):void{
    const c=this.contracts.get(id),e=this.endurance.get(id);if(!this.enduranceMode||!c||!e||c.status==="resigned")return;
    const result=e.recordMinute(minute,[activity],c.motivation);if(!result.processed)return;const view=e.getView(),settlement=result.settlement;
    this.replace(c,{staminaBps:view.staminaBps,lastActivityMinute:minute,...(settlement?{motivation:clamp(c.motivation+settlement.motivationDelta,0,100),...(settlement.workloadResignationRisk?{status:"resignation_pending" as const}:{})}:{})});
  }
  public exportEndurance():EmploymentEnduranceSnapshot|undefined{return this.enduranceMode?{schemaVersion:1,employees:Array.from(this.endurance.values()).map(e=>e.exportSnapshot()).sort((a,b)=>a.employeeId.localeCompare(b.employeeId))}:undefined;}
  public restoreEndurance(raw:unknown):void{
    if(!this.enduranceMode||!exact(raw,["schemaVersion","employees"])||raw.schemaVersion!==1||!Array.isArray(raw.employees))throw Error("INVALID_EMPLOYMENT_ENDURANCE");
    const next=new Map<string,EmployeeEndurance>();for(const value of raw.employees){const v=value as EnduranceSnapshot,c=this.contracts.get(v?.employeeId);if(!c||next.has(c.employeeId)||v.startedAtMinute!==c.hiredAtMinute||v.lastActivityMinute!==(c.resignedAtMinute??this.lastMinute)||v.lastActivityMinute!==c.lastActivityMinute||(!this.facilityRestEnabled&&(v.slotId!==null||v.phase==="to_rest"||v.phase==="resting_facility"))||c.resting)throw Error("INVALID_EMPLOYMENT_ENDURANCE");
      const e=new EmployeeEndurance(this.getEnduranceProfile(c.employeeId)!,c.hiredAtMinute,this.restPort());e.restoreSnapshot(value);if(e.getView().staminaBps!==c.staminaBps)throw Error("ENDURANCE_PROJECTION_MISMATCH");next.set(c.employeeId,e);}
    if(next.size!==this.contracts.size)throw Error("ENDURANCE_ROSTER_MISMATCH");this.endurance=next;
  }
  private contracts=new Map<string,EmploymentContract>();
  private bills:EmploymentWageBill[]=[];
  private readonly candidates=new Map<string,EmploymentCandidate>();
  public constructor(private readonly economy:ShopEconomy,private readonly rules:FinanceRulesConfig,candidates:readonly EmploymentCandidate[],startMinute:number,private readonly enduranceMode?:EnduranceMode,private readonly facilityRestEnabled=false){
    if(!integer(startMinute,0)||!integer(rules.wageDueMinuteOfDay,0,1439)||!integer(rules.graceMinutes,0)||!integer(rules.firstBillDayIndex,0))throw Error("EMPLOYMENT_INVALID_START");
    this.lastMinute=startMinute;
    for(const c of candidates){
      validateEmployeeDefinition(c.definition);
      if(this.candidates.has(c.definition.id)||!wage(c.expectedWageCents)||!roles.every(r=>integer(c.skills[r],6000,14000))||(this.enduranceMode&&(!c.enduranceProfile||c.enduranceProfile.employeeId!==c.definition.id||!c.enduranceProfile.profileRevision||!integer(c.enduranceProfile.capacityUnits,1000,100000)||!integer(c.enduranceProfile.restRecoveryMultiplierBps,5000,20000))))throw Error("EMPLOYMENT_INVALID_CANDIDATE");
      this.candidates.set(c.definition.id,{definition:{...c.definition},expectedWageCents:c.expectedWageCents,skills:{...c.skills},...(c.enduranceProfile?{enduranceProfile:{...c.enduranceProfile}}:{})});
    }
  }
  public getCandidates(){return Array.from(this.candidates.values()).map(c=>({...c,definition:{...c.definition},skills:{...c.skills},...(c.enduranceProfile?{enduranceProfile:{...c.enduranceProfile}}:{})}));}
  public getContracts(){return Array.from(this.contracts.values()).map(copy);}
  public getContract(id:string){const c=this.contracts.get(id);return c?copy(c):null;}
  public getBills():readonly EmploymentWageBill[]{return this.bills.map(b=>({...b}));}
  public getLastProcessedMinute(){return this.lastMinute;}
  public getWalletCents(){return this.economy.getWalletBalanceCents();}
  public getEmployeeFacts(id:string){
    const c=this.contracts.get(id),candidate=this.candidates.get(id);if(!c||!candidate)return null;
    return {employeeId:id,expectedWageCents:candidate.expectedWageCents,contractWageCents:c.wageCents,actualWageCents:c.lastActualWageCents,
      motivation:c.motivation,trust:c.trust,staminaBps:c.staminaBps,lowWageDays:c.lowWageDays,contractDutyAvailable:this.canWork(id,this.lastMinute)&&(!this.enduranceMode||this.getEndurance(id)?.phase==="available"),
      resignationRisk:c.status==="resignation_pending"||c.lowWageDays>=4,status:c.status};
  }
  private replace(c:EmploymentContract,patch:Partial<EmploymentContract>){this.contracts.set(c.employeeId,{...c,...patch});}
  /** The caller must explicitly provide available physical dispatch capacity; no shadow workers. */
  public hire(id:string,amountCents:number,canActivate:(candidate:EmploymentCandidate)=>boolean):boolean{
    const candidate=this.candidates.get(id);if(!candidate||this.contracts.has(id)||!wage(amountCents)||!canActivate(candidate))return false;
    const t=time(this.lastMinute);
    this.contracts.set(id,{employeeId:id,hiredAtMinute:this.lastMinute,firstPayDay:Math.max(this.rules.firstBillDayIndex,t.dayIndex+(t.minuteOfDay>=this.rules.wageDueMinuteOfDay?1:0)),
      wageCents:amountCents,scheduledWage:null,motivation:70,trust:0,staminaBps:10000,lowWageDays:0,lastActualWageCents:null,lastActivityMinute:this.lastMinute,resting:false,status:"employed",resignedAtMinute:null});
    if(this.enduranceMode)this.endurance.set(id,new EmployeeEndurance(this.getEnduranceProfile(id)!,this.lastMinute,this.restPort()));
    return true;
  }
  public scheduleWage(id:string,amountCents:number):boolean{
    const c=this.contracts.get(id);if(!c||c.status==="resigned"||!wage(amountCents))return false;
    this.replace(c,{scheduledWage:{amountCents,effectiveDay:time(this.lastMinute).dayIndex+1}});return true;
  }
  public setResting(id:string,value:boolean):boolean{
    if(this.enduranceMode)return value?this.requestRest(id):this.resumeRest(id);
    const c=this.contracts.get(id);if(!c||c.status!=="employed")return false;
    this.replace(c,{resting:value});return true;
  }
  public canWork(id:string,minute:number):boolean{
    const c=this.contracts.get(id),d=this.candidates.get(id)?.definition;
    return !!c&&!!d&&c.status!=="resigned"&&!c.resting&&minute%1440>=d.workStartMinuteOfDay&&minute%1440<d.workEndMinuteOfDay;
  }
  public recordActivity(id:string,minute:number,working:boolean):void{
    if(this.enduranceMode)return;
    const c=this.contracts.get(id);if(!c||!integer(minute,0)||minute<=c.lastActivityMinute||c.status==="resigned")return;
    // Call once per actual elapsed minute; no retrospective fabrication of attendance.
    this.replace(c,{lastActivityMinute:minute,staminaBps:clamp(c.staminaBps+(working?-8:24),0,10000)});
  }
  public speedBps(id:string,role:EmploymentRole):number{
    const c=this.contracts.get(id),candidate=this.candidates.get(id);if(!c||!candidate)return 10000;
    return clamp(Math.round(candidate.skills[role]*(0.65+c.motivation/200)*(0.65+c.staminaBps/28571)),4500,14500);
  }
  public warning(id:string):string|null{
    const c=this.contracts.get(id);if(!c)return null;
    if(c.status==="resignation_pending")return "准备离职·请安全交接";
    if(c.status==="resigned")return "已离职";
    if(c.lowWageDays>=4)return "严重低薪·离职风险";
    if(c.lowWageDays>=2)return "连续低薪·积极性下降";
    if(this.bills.some(b=>b.employeeId===id&&b.status!=="paid"))return "欠薪·待补发";
    return null;
  }
  public confirmDeparture(id:string,canSafelyRelease:()=>boolean):boolean{
    const c=this.contracts.get(id);if(!c||c.status!=="resignation_pending"||!canSafelyRelease())return false;
    this.replace(c,{status:"resigned",resting:false,resignedAtMinute:this.lastMinute,scheduledWage:null});return true;
  }
  private attempt(b:EmploymentWageBill,minute:number):boolean{
    if(b.status==="paid")return true;
    try{new PayOperatingExpense(this.economy).execute({expenseId:b.billId,shopId:this.economy.shopId,category:"wage",amountCents:b.amountCents},time(minute));}
    catch{return false;}
    this.bills=this.bills.map(x=>x.billId===b.billId?{...x,status:"paid",paidAtMinute:minute}:x);return true;
  }
  /** Explicit payment only for a due unpaid bill. Idempotent, with one bounded repair of morale. */
  public payArrears(id:string):boolean{
    const b=this.bills.find(x=>x.billId===id);if(!b||b.dueAtMinute>this.lastMinute)return false;if(b.status==="paid")return true;
    if(!this.attempt(b,this.lastMinute))return false;
    const c=this.contracts.get(b.employeeId)!;
    const newest=this.bills.filter(x=>x.employeeId===b.employeeId).at(-1);
    this.replace(c,{motivation:clamp(c.motivation+4,0,100),trust:clamp(c.trust+2,-100,100),
      ...(newest?.billId===b.billId?{lastActualWageCents:b.amountCents}:{})});return true;
  }
  private settleDay(c:EmploymentContract,day:number,m:number):void{
    const amount=c.wageCents,b:EmploymentWageBill={billId:billId(c.employeeId,day),kind:"wage",employeeId:c.employeeId,dayIndex:day,amountCents:amount,dueAtMinute:m,graceUntilMinute:m+this.rules.graceMinutes,status:"pending",paidAtMinute:null};
    if(this.bills.some(x=>x.billId===b.billId))return;
    this.bills.push(b);const paid=this.attempt(b,m)?amount:0;
    const expected=this.candidates.get(c.employeeId)!.expectedWageCents,ratio=paid/expected,low=ratio<0.7;
    const days=low?c.lowWageDays+1:0;
    const delta=ratio>=1?Math.min(9,3+Math.round((ratio-1)*4)):ratio>=.7?-3:paid===0?-15:-10;
    const morale=clamp(c.motivation+delta-(!this.enduranceMode&&c.staminaBps<2500?3:0),0,100);
    const status=days>=5&&morale<=35?"resignation_pending":c.status==="resignation_pending"&&ratio>=1&&morale>=40&&(!this.enduranceMode||(this.getEndurance(c.employeeId)?.consecutiveOverloadDays??0)<3)?"employed":c.status;
    this.replace(c,{lastActualWageCents:paid,lowWageDays:days,motivation:morale,trust:clamp(c.trust+(ratio>=1?Math.min(4,1+Math.floor((ratio-1)*2)):low?-5:-1),-100,100),status});
  }
  public advanceTo(minute:number):void{
    if(!integer(minute,this.lastMinute))throw Error("EMPLOYMENT_INVALID_ADVANCE");
    for(let m=this.lastMinute+1;m<=minute;m++){
      const t=time(m);
      if(t.minuteOfDay===0)for(const c of this.contracts.values())if(c.scheduledWage&&c.scheduledWage.effectiveDay<=t.dayIndex)this.replace(c,{wageCents:c.scheduledWage.amountCents,scheduledWage:null});
      if(t.minuteOfDay===this.rules.wageDueMinuteOfDay)for(const c of this.contracts.values())if(c.status!=="resigned"&&t.dayIndex>=c.firstPayDay)this.settleDay(c,t.dayIndex,m);
      this.bills=this.bills.map(b=>b.status==="pending"&&m>b.graceUntilMinute?{...b,status:"overdue"}:b);
    }
    this.lastMinute=minute;
  }
  public exportSnapshot():EmploymentSnapshot{return {schemaVersion:1,lastProcessedMinute:this.lastMinute,contracts:this.getContracts(),bills:this.getBills()};}
  public restoreSnapshot(raw:unknown):void{
    const fail=():never=>{throw Error("INVALID_EMPLOYMENT_SNAPSHOT")};
    if(!exact(raw,["schemaVersion","lastProcessedMinute","contracts","bills"])||raw.schemaVersion!==1||!integer(raw.lastProcessedMinute,0)||!Array.isArray(raw.contracts)||!Array.isArray(raw.bills))return fail();
    const last=raw.lastProcessedMinute,contracts=new Map<string,EmploymentContract>(),bills:EmploymentWageBill[]=[];
    for(const value of raw.contracts){
      if(!exact(value,CONTRACT_KEYS))return fail();const c=value as unknown as EmploymentContract;
      if(!this.candidates.has(c.employeeId)||contracts.has(c.employeeId)||!integer(c.hiredAtMinute,0,last)||c.firstPayDay!==Math.max(this.rules.firstBillDayIndex,time(c.hiredAtMinute).dayIndex+(time(c.hiredAtMinute).minuteOfDay>=this.rules.wageDueMinuteOfDay?1:0))||!wage(c.wageCents)||
        (c.scheduledWage!==null&&(!exact(c.scheduledWage,["amountCents","effectiveDay"])||!wage(c.scheduledWage.amountCents)||c.scheduledWage.effectiveDay!==time(last).dayIndex+1))||
        !integer(c.motivation,0,100)||!integer(c.trust,-100,100)||!integer(c.staminaBps,0,10000)||!integer(c.lowWageDays,0,time(last).dayIndex+1)||!(c.lastActualWageCents===null||integer(c.lastActualWageCents,0,1000000))||!integer(c.lastActivityMinute,c.hiredAtMinute,last)||typeof c.resting!=="boolean"||!["employed","resignation_pending","resigned"].includes(c.status)||
        (c.status==="resigned"?(!integer(c.resignedAtMinute,c.hiredAtMinute,last)||c.resting||c.scheduledWage!==null):c.resignedAtMinute!==null))return fail();
      contracts.set(c.employeeId,copy(c));
    }
    const ledger=this.economy.getLedgerEntries();
    for(const value of raw.bills){
      if(!exact(value,BILL_KEYS))return fail();const b=value as unknown as EmploymentWageBill,c=contracts.get(b.employeeId);
      if(!c||b.kind!=="wage"||!integer(b.dayIndex,c.firstPayDay,time(last).dayIndex)||b.billId!==billId(b.employeeId,b.dayIndex)||bills.some(x=>x.billId===b.billId)||!wage(b.amountCents)||b.dueAtMinute!==b.dayIndex*1440+this.rules.wageDueMinuteOfDay||b.dueAtMinute>last||b.graceUntilMinute!==b.dueAtMinute+this.rules.graceMinutes||
        !["pending","paid","overdue"].includes(b.status)||(b.status==="paid"?!integer(b.paidAtMinute,b.dueAtMinute,last):b.paidAtMinute!==null)||(b.status==="overdue"&&last<=b.graceUntilMinute)||(b.status==="pending"&&last>b.graceUntilMinute)||(c.resignedAtMinute!==null&&b.dueAtMinute>c.resignedAtMinute))return fail();
      const entries=ledger.filter(e=>e.transactionId==="expense:"+b.billId);
      if(b.status==="paid"?entries.length!==1||entries[0]!.type!=="expense"||entries[0]!.cashDeltaCents!==-b.amountCents:entries.length!==0)return fail();
      bills.push({...b});
    }
    // Reject silent lost payroll bills and ledger entries. Every eligible elapsed due date is accounted for.
    for(const c of contracts.values()){
      const final=c.resignedAtMinute??last;
      for(let d=c.firstPayDay;d*1440+this.rules.wageDueMinuteOfDay<=final;d++)if(!bills.some(b=>b.billId===billId(c.employeeId,d)))return fail();
      const latest=bills.filter(b=>b.employeeId===c.employeeId).sort((a,b)=>b.dayIndex-a.dayIndex)[0];
      if(c.lastActualWageCents!==(latest?(latest.status==="paid"?latest.amountCents:0):null))return fail();
    }
    for(const e of ledger)if(e.type==="expense"&&Array.from(contracts.keys()).some(id=>e.transactionId.startsWith("expense:wage_"+id+"_day_"))&&!bills.some(b=>"expense:"+b.billId===e.transactionId))return fail();
    this.contracts=contracts;this.bills=bills;this.lastMinute=last;
  }
}
