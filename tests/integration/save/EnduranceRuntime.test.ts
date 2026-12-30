import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as productionConfig,readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {buildGameConfigRegistry} from "../../../assets/scripts/domain/config/ConfigValidator";
import {currentAbsMinute,EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {ENDURANCE_MAIN_KEY,ENDURANCE_BACKUP_KEY} from "../../../assets/scripts/application/employee/EmploymentService";
import {SCHEDULED_WORK_MAIN_KEY,SCHEDULED_WORK_BACKUP_KEY} from "../../../assets/scripts/application/work/ManualWorkRuntime";
import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
const raw=readProductionConfigRaw(),collections=new Map(raw.collections);
// Explicit high-load fixture: production employee capacities, real customer/route/checkout mechanics; only demand and service tuning changed.
collections.set("customer_spawn_rules",{...(collections.get("customer_spawn_rules") as object),checkIntervalMinutes:1,spawnProbabilityBps:10000});
collections.set("checkout_rules",{...(collections.get("checkout_rules") as object),cashServiceMinutes:25});
const archetypes=collections.get("customer_archetypes") as {schemaVersion:number;archetypes:Record<string,unknown>[]};
collections.set("customer_archetypes",{...archetypes,archetypes:archetypes.archetypes.map(a=>({...a,patienceMinutesMin:90,patienceMinutesMax:120}))});
const config=buildGameConfigRegistry(raw.manifest,collections);
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v15-endurance-test",uiSequences:EMPTY_UI_SEQUENCES};
function fresh(c=config){return GameRuntime.createNewFromConfig(c,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1");}
function tick(r:GameRuntime,n=1){for(let i=0;i<n;i++){r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));}}
function restore(r:GameRuntime){const s=r.exportSaveSnapshot(options);const a=GameRuntime.restoreFromSave(s,r.config);expect(a.exportSaveSnapshot(options)).toEqual(s);return a;}
function buy(r:GameRuntime,ordinal:number){
 const shop=r.config.getPrimaryShop(),remaining=r.economy.getContainerCapacity(shop.warehouseContainerId)-r.economy.getContainerRecords(shop.warehouseContainerId).reduce((s,x)=>s+x.quantity,0);
 if(remaining<12)return;
 const lines=[{itemId:"item_bottled_water",quantity:Math.min(40,Math.floor(remaining/2))},{itemId:"item_spicy_snack",quantity:Math.min(40,Math.floor(remaining/2))}];
 r.economy.purchaseStock({purchaseId:"v15-stock-"+ordinal,shopId:r.economy.shopId,supplierId:"supplier_market",lines},r.session.getTime());
}
describe("actual C1 endurance v15",()=>{
 it("zero roster stays real, new save keys isolated",()=>{
   let r=fresh();expect(r.exportSaveSnapshot(options).schemaVersion).toBe(15);
   expect(r.employment!.exportEndurance()).toEqual({schemaVersion:1,employees:[]});tick(r,20);r=restore(r);
   const base=fresh(productionConfig);const candidate=base.employment!.getCandidates()[0]!;expect(base.employeeRoster!.getEnduranceProfile(candidate.definition.id)?.capacityUnits).toBe(10000);expect(base.employeeRoster!.getEnduranceProfile(base.employment!.getCandidates()[1]!.definition.id)?.capacityUnits).toBe(12000);
   const records=new Map<string,string>(),storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v);},remove:(k:string)=>{records.delete(k);}};
   const old=new SaveSlotStore(storage,config,{mainKey:SCHEDULED_WORK_MAIN_KEY,backupKey:SCHEDULED_WORK_BACKUP_KEY}),current=new SaveSlotStore(storage,config,{mainKey:ENDURANCE_MAIN_KEY,backupKey:ENDURANCE_BACKUP_KEY});
   const snapshot=r.exportSaveSnapshot(options);expect(()=>old.save(snapshot)).toThrow();current.save(snapshot);expect(current.load().snapshot.schemaVersion).toBe(15);
   expect(()=>GameRuntime.restoreFromSave({...snapshot,employeeEndurance:{schemaVersion:1,employees:[{}]}},config)).toThrow();
 });
 it("ordinary production workload drains real effort and idle on shift does not restore energy",()=>{
   let r=fresh(productionConfig),candidate=r.employment!.getCandidates()[0]!,id=candidate.definition.id;
   expect(r.employeeRoster!.hire(candidate,candidate.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.setPolicy(id,["cashier","restock","consultation"])).toBe(true);buy(r,0);
   let minimum=10000;for(let i=0;i<300;i++){tick(r);minimum=Math.min(minimum,r.employment!.getEndurance(id)!.staminaUnits);}
   expect(minimum).toBeLessThan(10000);
   expect(r.employeeRoster!.setPolicy(id,["idle"])).toBe(true);
   for(let i=0;i<100&&r.manualWork!.claims.activeClaim(id);i++)tick(r);
   expect(r.manualWork!.claims.activeClaim(id)).toBeNull();
   const idle=r.employment!.getEndurance(id)!;expect(idle.phase).toBe("available");tick(r,10);
   expect(r.employment!.getEndurance(id)!.staminaUnits).toBe(idle.staminaUnits);
   console.info("production ordinary workload",{minimum,actualActiveMinutes:idle.workload.activeMinutes,actualRoleMinutes:idle.workload.roleMinutes,afterIdle:r.employment!.getEndurance(id)!.staminaUnits});
   restore(r);
 });
 it("ordinary production capacity can reach a real low-energy boundary in one long working day",()=>{
   let r=fresh(productionConfig),candidate=r.employment!.getCandidates()[0]!,id=candidate.definition.id;
   expect(r.employeeRoster!.hire(candidate,candidate.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.setPolicy(id,["cashier","restock","consultation"])).toBe(true);buy(r,0);
   let minimum=10000,forced=false;
   for(let i=0;i<710;i++){
     if(i>0&&i%80===0)buy(r,i);
     tick(r);const e=r.employment!.getEndurance(id)!;minimum=Math.min(minimum,e.staminaUnits);if(e.forcedRest)forced=true;
   }
   console.info("ordinary long-day workload",{minimum,forced,actualActiveMinutes:r.employment!.getEndurance(id)!.workload.activeMinutes});
   expect(minimum).toBeLessThan(2500);expect(forced).toBe(true);restore(r);
 });
 it("actual repeated work consumes endurance, safe drain, stationary rest and resume, another worker takes over",()=>{
   let r=fresh();const a=r.employment!.getCandidates()[0]!,id=a.definition.id,b=r.employment!.getCandidates()[1]!;
   expect(r.employeeRoster!.hire(a,a.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.setPolicy(id,["cashier","restock","consultation"])).toBe(true);
   buy(r,0);
   let restStart=-1,restEnd=-1,restPosition:{x:number,y:number}|undefined,savedDrain=false,savedRest=false,forced=false,prior=10000,restInitial=0,lastTransfers=0,saleByOther=false,otherWorking=false;
   let resumedWork=false,beginWork=-1;const phases=new Set<string>();
   for(let i=0;i<1600;i++){
     const preOwner=r.checkoutService.getOperatorId(),preOrder=r.checkoutService.getActive();
     if(i>0&&i%80===0)buy(r,i);
     tick(r);
     const w=r.employeeRoster!.getAutomation(id)!.getPresentationState(),e=r.employment!.getEndurance(id)!;
     phases.add(e.phase+":"+w.task+":"+w.work?.phase);
     if(e.staminaUnits<prior&&beginWork<0)beginWork=currentAbsMinute(r);
     if(e.forcedRest)forced=true;
     if(e.phase==="draining"&&!savedDrain){r=restore(r);savedDrain=true;}
     if(e.phase==="resting_here"){
       if(restStart<0){
         restStart=currentAbsMinute(r);restPosition={...w.work!.position};restInitial=e.staminaUnits;lastTransfers=r.economy.exportSnapshot().transactions.filter(t=>t.transactionId.startsWith("transfer:employee_"+id)).length;
         expect(r.employeeRoster!.hire(b,b.expectedWageCents)).toBe(true);
         expect(r.employeeRoster!.setPolicy(b.definition.id,["cashier","restock","consultation"])).toBe(true);
       }
       if(restEnd<0){
         expect(w.onDuty).toBe(true);expect(w.work?.statusLabel).toBe("原地休息");expect(w.task).toBe("idle");
         expect(w.work?.position).toEqual(restPosition);
         expect(r.manualWork!.claims.activeClaim(id)).toBeNull();
         expect(r.checkoutService.getOperatorId()).not.toBe(id);
         expect(r.economy.exportSnapshot().transactions.filter(t=>t.transactionId.startsWith("transfer:employee_"+id))).toHaveLength(lastTransfers);
         expect(r.employeeRoster!.setResting(id,false)).toBe(false);
         if(!savedRest&&e.restMinutes>=2){r=restore(r);savedRest=true;}
         if(preOwner===b.definition.id&&preOrder&&r.economy.getLedgerEntries().some(x=>x.transactionId==="sale:"+preOrder.orderId))saleByOther=true;
         if(r.manualWork!.claims.activeClaim(b.definition.id))otherWorking=true;
       }
     }
     if(restStart>=0&&restEnd<0&&e.phase==="available"){
       restEnd=currentAbsMinute(r);expect(restEnd-restStart).toBeGreaterThanOrEqual(15);expect(e.staminaBps).toBeGreaterThanOrEqual(7000);
     }
     if(restEnd>=0&&w.task!=="idle"){resumedWork=true;break;}
     prior=e.staminaUnits;
   }
   console.info("actual endurance",{beginWork,restStart,restEnd,restInitial,forced,savedDrain,savedRest,otherWorking,saleByOther,resumedWork,phases:[...phases]});
   expect(forced).toBe(true);expect(beginWork).toBeGreaterThan(0);expect(savedDrain).toBe(true);expect(restStart).toBeGreaterThan(0);expect(savedRest).toBe(true);expect(restEnd).toBeGreaterThan(restStart);expect(otherWorking).toBe(true);expect(resumedWork).toBe(true);
   expect(r.employment!.getEndurance(b.definition.id)!.capacityUnits).toBeGreaterThan(r.employment!.getEndurance(id)!.capacityUnits);
   r=restore(r);
   expect(r.employment!.getContract(id)!.staminaBps).toBe(r.employment!.getEndurance(id)!.staminaBps);
   const s=r.exportSaveSnapshot(options);const wrong=structuredClone(s);(wrong.employment!.contracts[0] as {staminaBps:number}).staminaBps=9999;expect(()=>GameRuntime.restoreFromSave(wrong,config)).toThrow();
 },60000);
 it("two actual staff safely alternate and sell during the other's mandatory rest; payroll remains once",()=>{
   let r=fresh();const staff=r.employment!.getCandidates();
   for(const c of staff){expect(r.employeeRoster!.hire(c,c.expectedWageCents)).toBe(true);expect(r.employeeRoster!.setPolicy(c.definition.id,["cashier","restock","consultation"])).toBe(true);}
   buy(r,0);
   let peerSale:{minute:number;resting:string;operator:string;orderId:string}|null=null;
   const completed=new Set<string>();
   for(let i=0;i<1200&&!peerSale;i++){
     const preOwner=r.checkoutService.getOperatorId(),active=r.checkoutService.getActive();
     if(i>0&&i%80===0)buy(r,i);
     tick(r);
     if(active&&preOwner&&r.economy.getLedgerEntries().some(x=>x.transactionId==="sale:"+active.orderId)&&!completed.has(active.orderId)){
       completed.add(active.orderId);
       const peer=staff.find(c=>c.definition.id!==preOwner&&r.employment!.getEndurance(c.definition.id)?.phase==="resting_here");
       if(peer)peerSale={minute:currentAbsMinute(r),resting:peer.definition.id,operator:preOwner,orderId:active.orderId};
     }
   }
   console.info("actual peer sale",peerSale,"sales",completed.size);
   expect(peerSale).not.toBeNull();
   expect(r.economy.getLedgerEntries().filter(x=>x.transactionId==="sale:"+peerSale!.orderId)).toHaveLength(1);
   r=restore(r);
   const due=staff.map(c=>r.employment!.getContract(c.definition.id)!.firstPayDay*1440+config.getFinanceRules().wageDueMinuteOfDay).reduce((a,b)=>Math.max(a,b),0);
   while(currentAbsMinute(r)<due)tick(r);
   for(const c of staff){expect(r.employment!.getBills().filter(b=>b.employeeId===c.definition.id)).toHaveLength(1);expect(r.economy.getLedgerEntries().filter(e=>e.transactionId.startsWith("expense:wage_"+c.definition.id))).toHaveLength(1);}
   restore(r);
 },60000);
});
