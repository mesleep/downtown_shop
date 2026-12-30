import { describe,it,expect } from "vitest";
import { EmploymentService,type EmploymentCandidate } from "../../../assets/scripts/application/employee/EmploymentService";
import { OperatingFinance } from "../../../assets/scripts/application/finance/OperatingFinance";
import { EmployeeAutomation } from "../../../assets/scripts/application/employee/EmployeeAutomation";
import { DEFAULT_FINANCE_RULES } from "../../../assets/scripts/domain/shop/FinanceRules";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy,purchase,transfer,reserve,beginServing,checkout,WATER,WAREHOUSE_ID,SNACK_SHELF } from "../../fixtures/economy/EconomyFixture";
const config=PRODUCTION_GAME_CONFIG,id="employee_young_clerk",definition=config.getEmployee(id);
const candidate:EmploymentCandidate={definition,expectedWageCents:6000,skills:{idle:10000,cashier:10000,restock:10000,consultation:10000,cook:10000,service:10000}};
const rules={...DEFAULT_FINANCE_RULES,firstBillDayIndex:0,dailyRentCents:100};
const due=(day:number)=>day*1440+rules.wageDueMinuteOfDay;
const begin=(wage:number)=>{const economy=createEconomy(config),service=new EmploymentService(economy,rules,[candidate],0);expect(service.hire(id,wage,()=>true)).toBe(true);return {economy,service};};
describe("TASK-036 employee contracts and wages",()=>{
 it("actual multi-day pay, low salary affects morale/efficiency then warns and leaves only on safe release",()=>{
   const low=begin(2000),normal=begin(6000),high=begin(9000);
   for(const group of [low,normal,high])group.service.advanceTo(due(4));
   expect(low.economy.getWalletBalanceCents()).toBe(90000);expect(normal.economy.getWalletBalanceCents()).toBe(70000);expect(high.economy.getWalletBalanceCents()).toBe(55000);
   expect(low.service.getContract(id)?.status).toBe("resignation_pending");
   expect(low.service.warning(id)).toContain("离职");
   expect(low.service.speedBps(id,"restock")).toBeLessThan(normal.service.speedBps(id,"restock"));
   expect(normal.service.speedBps(id,"restock")).toBeLessThan(high.service.speedBps(id,"restock"));
   expect(low.service.confirmDeparture(id,()=>false)).toBe(false);
   expect(low.service.confirmDeparture(id,()=>true)).toBe(true);low.service.advanceTo(due(5));expect(low.economy.getWalletBalanceCents()).toBe(90000);
   expect(low.service.canWork(id,1440*5+600)).toBe(false);
 });
 it("salary changes start next day, exactly one bill per employee/date and one real expense, no legacy wage duplicate",()=>{
   const {economy,service}=begin(6000),finance=new OperatingFinance(economy,rules,0,service);
   service.scheduleWage(id,9000);service.scheduleWage(id,2000);
   finance.advanceTo(due(0));expect(service.getContract(id)?.lastActualWageCents).toBe(6000);expect(economy.getWalletBalanceCents()).toBe(93900);
   finance.advanceTo(due(1));expect(service.getContract(id)?.lastActualWageCents).toBe(2000);
   expect(finance.getTotals()).toMatchObject({wagesPaidCents:8000,rentPaidCents:200,totalPaidCents:8200});
   expect(finance.exportSnapshot().bills.every(b=>b.kind==="rent")).toBe(true);
   const before=economy.exportSnapshot();finance.advanceTo(due(1));expect(economy.exportSnapshot()).toEqual(before);
   expect(economy.getLedgerEntries().filter(e=>e.transactionId.startsWith("expense:wage_"))).toHaveLength(2);
 });
 it("arrears retain actual unpaid state, recover once when funds suffice, and strict restore validates ledger",()=>{
   const {service}=begin(60000);service.advanceTo(due(1));const bill=service.getBills()[1]!;
   expect(bill.status).toBe("pending");expect(service.getContract(id)?.lastActualWageCents).toBe(0);
   service.advanceTo(due(1)+181);expect(service.getBills()[1]?.status).toBe("overdue");
   expect(service.payArrears(bill.billId)).toBe(false);
   // Restore test with funds held in original real wallet and smaller wage. Separate ledger fixture.
   const paid=begin(3000);paid.service.advanceTo(due(0));const snap=paid.service.exportSnapshot();
   const restored=new EmploymentService(paid.economy,rules,[candidate],0);restored.restoreSnapshot(JSON.parse(JSON.stringify(snap)));expect(restored.exportSnapshot()).toEqual(snap);
   const before=paid.economy.exportSnapshot();expect(restored.payArrears(snap.bills[0]!.billId)).toBe(true);expect(paid.economy.exportSnapshot()).toEqual(before);
   expect(()=>restored.restoreSnapshot({...snap,bills:[]})).toThrow("INVALID_EMPLOYMENT_SNAPSHOT");
   expect(()=>restored.restoreSnapshot({...snap,bills:[{...snap.bills[0],amountCents:99}]})).toThrow("INVALID_EMPLOYMENT_SNAPSHOT");
   expect(()=>restored.restoreSnapshot({...snap,contracts:[{...snap.contracts[0],motivation:101}]})).toThrow();
 });
 it("real sale replenishes wallet, explicit overdue payment clears once and updates morale",()=>{
   const economy=createEconomy(config);
   purchase(economy,"arrears-purchase",[{itemId:WATER,quantity:1}]);
   transfer(economy,"arrears-stock",WATER,WAREHOUSE_ID,SNACK_SHELF,1);
   const before=economy.getWalletBalanceCents();
   const s=new EmploymentService(economy,rules,[candidate],0);
   expect(s.hire(id,before+1,()=>true)).toBe(true);
   s.advanceTo(due(0)+181);expect(s.getBills()[0]?.status).toBe("overdue");
   const b=s.getBills()[0]!,trust=s.getContract(id)!.trust,motivation=s.getContract(id)!.motivation;
   reserve(economy,"arrears-sale",[{itemId:WATER,containerId:SNACK_SHELF,quantity:1}]);
   beginServing(economy,"arrears-sale");checkout(economy,"arrears-sale",{dayIndex:0,minuteOfDay:due(0)+181});
   expect(s.payArrears(b.billId)).toBe(true);expect(s.getBills()[0]?.status).toBe("paid");
   expect(s.getContract(id)?.lastActualWageCents).toBe(before+1);
   expect(s.getContract(id)?.trust).toBe(trust+2);expect(s.getContract(id)?.motivation).toBe(motivation+4);
   const after=economy.exportSnapshot(),contract=s.exportSnapshot();
   expect(s.payArrears(b.billId)).toBe(true);expect(economy.exportSnapshot()).toEqual(after);expect(s.exportSnapshot()).toEqual(contract);
   const restored=new EmploymentService(economy,rules,[candidate],0);restored.restoreSnapshot(contract);expect(restored.exportSnapshot()).toEqual(contract);
 });
 it("explicit activation gate and two stable employee IDs get two distinct accounted wages; no implicit dispatch",()=>{
   const economy=createEconomy(config),second={...candidate,definition:{...definition,id:"employee_second",displayName:"第二候选"}};
   const s=new EmploymentService(economy,rules,[candidate,second],0);
   expect(s.hire(second.definition.id,5000,()=>false)).toBe(false);expect(s.getContracts()).toHaveLength(0);
   expect(s.hire(id,6000,()=>true)).toBe(true);expect(s.hire(second.definition.id,5000,()=>true)).toBe(true);
   s.advanceTo(due(0));expect(economy.getWalletBalanceCents()).toBe(89000);expect(new Set(s.getBills().map(b=>b.billId)).size).toBe(2);
 });
 it("activity is idempotent, rest recovers stamina, and actual employee performs slower route/haul after low wages",()=>{
   const run=(wage:number)=>{
     const r=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1");
     const s=new EmploymentService(r.economy,rules,[candidate],0);s.hire(id,wage,()=>true);s.advanceTo(due(2));
     const start=3*1440+definition.workStartMinuteOfDay;
     const emp=new EmployeeAutomation(r.economy,config,r.customerSimulation,r.checkoutService,definition,start,r.consultationService,r.storeLayout,s);
     purchase(r.economy,"payroll-stock",[{itemId:WATER,quantity:20}],r.session.getTime());
     emp.assignTask("restock");let n=0;
     while(n<90&&(r.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity??0)===20)emp.advanceTo(start+(++n));
     expect(n).toBeLessThan(90);expect(r.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity).toBeLessThan(20);expect(r.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity).toBeGreaterThanOrEqual(8);
     expect(s.getContract(id)!.staminaBps).toBeLessThan(10000);
     const old=s.getContract(id)!.staminaBps;
     s.recordActivity(id,start+n,true);expect(s.getContract(id)!.staminaBps).toBe(old);
     s.setResting(id,true);emp.reconcileEmploymentDuty();expect(emp.isOnDuty()).toBe(false);
     emp.advanceTo(start+n+10);expect(s.getContract(id)!.staminaBps).toBeGreaterThan(old);
     return n;
   };
   const low=run(2000),high=run(9000);console.log("actual physical work delivery minutes",{low,high});expect(low).toBeGreaterThan(high);
 });
});

import { EmployeeWorkRoster } from "../../../assets/scripts/application/employee/EmployeeWorkRoster";
import { createEmploymentCandidates } from "../../../assets/scripts/application/employee/EmploymentCandidateCatalog";
import { buildStoreAccessNavigation,isSegmentClearOfRects } from "../../../assets/scripts/domain/layout/StoreAccessibility";
import { classifyWorldNodeName } from "../../../assets/scripts/presentation/world/WorldDepthOrder";
describe("TASK-036B physical staff roster",()=>{
  it("recruit actual second worker; restock and cashier share actual economy and unique roles, saves restore additional worker",()=>{
    const r=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1");
    const start=r.session.getTime().minuteOfDay, candidates=createEmploymentCandidates(config);
    const employment=new EmploymentService(r.economy,rules,candidates,start);
    employment.hire(id,6000,()=>true);
    const primary=new EmployeeAutomation(r.economy,config,r.customerSimulation,r.checkoutService,definition,start,r.consultationService,r.storeLayout,employment);
    const roster=new EmployeeWorkRoster(primary,employment,r.economy,config,r.customerSimulation,r.checkoutService,r.consultationService,r.storeLayout);
    const second=candidates[1]!;
    expect(roster.canRecruit(second)).toBe(true);expect(roster.hire(second,second.expectedWageCents)).toBe(true);
    expect(roster.hire(second,second.expectedWageCents)).toBe(false);
    expect(roster.getAutomations()).toHaveLength(2);
    expect(roster.getWork(second.definition.id)?.role).toBe("restock");
    expect(roster.assign(second.definition.id,"cashier")).toBe(false);expect(roster.assign(id,"restock")).toBe(false);
    purchase(r.economy,"roster-stock",[{itemId:WATER,quantity:20}],r.session.getTime());
    const blockers=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()).blockers;
    let first=0;
    for(let n=1;n<50;n++){
      roster.advanceTo(start+n);employment.advanceTo(start+n);
      for(const w of roster.getAutomations()){
        const trace=w.getPresentationState().work!.walkTrace;
        for(let i=1;i<trace.length;i++)expect(isSegmentClearOfRects(trace[i-1]!,trace[i]!,blockers,32)).toBe(true);
      }
      if((r.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity??0)<20){first=n;break;}
    }
    expect(first).toBeGreaterThan(0);expect(r.checkoutService.getOperatorId()).toBe(id);
    expect(r.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:employee_"+second.definition.id+"_"))).toBe(true);
    expect(r.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:employee_"+id+"_"))).toBe(false);
    const snapshot=roster.exportSnapshot(),nextEmployment=new EmploymentService(r.economy,rules,candidates,start);
    nextEmployment.restoreSnapshot(employment.exportSnapshot());
    const nextPrimary=new EmployeeAutomation(r.economy,config,r.customerSimulation,r.checkoutService,definition,start+first,r.consultationService,r.storeLayout,nextEmployment);
    nextPrimary.restoreSnapshot(primary.exportSnapshot(),false);
    const next=new EmployeeWorkRoster(nextPrimary,nextEmployment,r.economy,config,r.customerSimulation,r.checkoutService,r.consultationService,r.storeLayout);
    next.restoreSnapshot(snapshot);expect(next.exportSnapshot()).toEqual(snapshot);
    if(snapshot.schemaVersion!==1)throw Error("expected legacy roster");
    const conflict={...snapshot,additional:[{...snapshot.additional[0],task:"cashier"}]};expect(()=>next.restoreSnapshot(conflict)).toThrow();
    expect(next.getAutomations()).toHaveLength(2);
    expect(classifyWorldNodeName("Employee_"+second.definition.id)).toBe("character");expect(classifyWorldNodeName("EmployeeLabel_"+second.definition.id)).toBe("label");
  });
});
