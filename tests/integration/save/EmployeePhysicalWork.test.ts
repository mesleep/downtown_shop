import {describe,it,expect} from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { purchase,WATER,WAREHOUSE_ID } from "../../fixtures/economy/EconomyFixture";
import { advanceSaveRuntimeOneMinute,advanceSaveRuntimeBy,runUntilEmployeeCheckout,stockShopForSales,SAVE_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,isSegmentClearOfRects,validateStoreLayoutAccessibility} from "../../../assets/scripts/domain/layout/StoreAccessibility";
const config=PRODUCTION_GAME_CONFIG;
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1");
const save={savedAt:"2026-12-30T04:00:00.000Z",saveId:"work-test"};
describe("physical employee work",()=>{
 it("walks real bends, moves no inventory before shelving, and transfers <=12",()=>{
   const r=fresh(),emp=r.employeeAutomation;
   purchase(r.economy,"work-stock",[{itemId:WATER,quantity:30}],r.session.getTime());
   emp.assignTask("restock");
   const blockers=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()).blockers;
   let minutes=0;const phases=new Set<string>();
   for(;minutes<60;minutes++){
     const before=emp.getPresentationState().work!;
     advanceSaveRuntimeOneMinute(r);
     const after=emp.getPresentationState().work!;
     phases.add(after.phase);
     for(let i=1;i<after.walkTrace.length;i++)expect(isSegmentClearOfRects(after.walkTrace[i-1]!,after.walkTrace[i]!,blockers,32)).toBe(true);
     const quantity=r.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity??0;
     if(quantity<30){expect(before.phase).toBe("shelving");expect(30-quantity).toBeLessThanOrEqual(12);break;}
     expect(quantity).toBe(30);
   }
   expect(minutes).toBeLessThan(60);
   expect(phases.has("loading")&&phases.has("to_shelf")&&phases.has("shelving")).toBe(true);
 });
 it("coarse physical saves mid-walk and deterministic continuation; cut role never remotely transfers",()=>{
   const r=fresh();purchase(r.economy,"work-stock",[{itemId:WATER,quantity:30}],r.session.getTime());
   r.employeeAutomation.assignTask("restock");
   advanceSaveRuntimeOneMinute(r);
   const snap=r.exportSaveSnapshot(save);
   expect(snap.schemaVersion).toBe(8);expect(snap.employee!.schemaVersion).toBe(2);
   const resume=GameRuntime.restoreFromSave(snap,config);
   advanceSaveRuntimeBy(r,25);advanceSaveRuntimeBy(resume,25);
   expect(resume.exportSaveSnapshot(save)).toEqual(r.exportSaveSnapshot(save));
   const after=resume.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity;
   resume.employeeAutomation.assignTask("idle");
   advanceSaveRuntimeBy(resume,10);
   expect(resume.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity).toBe(after);
 });
 it("cashier cannot occupy station until ready, checkout save preserves actual ongoing order",()=>{
   const r=fresh();stockShopForSales(r,5);
   r.employeeAutomation.assignTask("cashier");
   expect(r.checkoutService.getOperatorId()).toBeNull();
   advanceSaveRuntimeOneMinute(r);
   expect(r.checkoutService.getOperatorId()).toBeNull();
   runUntilEmployeeCheckout(r);
   expect(r.employeeAutomation.getPresentationState().work?.phase).toBe("cashier_ready");
   const opts={...save,uiSequences:SAVE_UI_SEQUENCES};
   const snap=r.exportSaveSnapshot(opts),resume=GameRuntime.restoreFromSave(snap,config);
   advanceSaveRuntimeBy(r,60);advanceSaveRuntimeBy(resume,60);
   expect(resume.exportSaveSnapshot(opts)).toEqual(r.exportSaveSnapshot(opts));
   resume.employeeAutomation.assignTask("idle");expect(resume.checkoutService.getOperatorId()).toBeNull();
 });
 it("moving the same stock target farther changes actual delivery minutes under unchanged business inputs",()=>{
   const start=()=>{const r=fresh();purchase(r.economy,"work-stock",[{itemId:WATER,quantity:30}],r.session.getTime());return r;};
   const elapsed=(r:GameRuntime)=>{r.employeeAutomation.assignTask("restock");let distance=0;for(let n=1;n<=60;n++){advanceSaveRuntimeOneMinute(r);const trace=r.employeeAutomation.getPresentationState().work!.walkTrace;for(let i=1;i<trace.length;i++)distance+=Math.hypot(trace[i]!.x-trace[i-1]!.x,trace[i]!.y-trace[i-1]!.y);if((r.economy.getInventoryRecord(WAREHOUSE_ID,WATER)?.quantity??0)<30)return {minutes:n,distance};}throw Error("no delivery");};
   const baseline=start();const original=elapsed(baseline);
   const trial=start();const def=trial.storeLayout.getDefinition();
   const instance=trial.storeLayout.getSnapshot().instances.find(i=>def.modules.find(m=>m.id===i.catalogId)?.shelfContainerId==="shop_shelf_snacks")!;
   trial.storeLayout.startDraft();
   expect(trial.storeLayout.moveDraftModule(instance.id,35,32).ok).toBe(true);
   expect(validateStoreLayoutAccessibility(trial.storeLayout.getRenderableSnapshot(),def).ok).toBe(true);
   expect(trial.commitStoreLayoutDraft().ok).toBe(true);
   trial.reconcileStoreLayoutAfterCommit();
   const changed=elapsed(trial);
   expect(original.minutes).toBe(12);expect(changed.minutes).toBe(19);expect(changed.distance).toBeGreaterThan(original.distance);
 });
 it("multi-minute work is deterministic along actual path",()=>{
   const a=fresh(),b=fresh();
   for(const r of [a,b]){purchase(r.economy,"work-stock",[{itemId:WATER,quantity:30}],r.session.getTime());r.employeeAutomation.assignTask("restock");}
   const minute=a.employeeAutomation.getLastProcessedMinute();
   a.employeeAutomation.advanceTo(minute+20);
   for(let n=1;n<=20;n++)b.employeeAutomation.advanceTo(minute+n);
   expect(a.employeeAutomation.exportSnapshot()).toEqual(b.employeeAutomation.exportSnapshot());
   expect(a.economy.exportSnapshot()).toEqual(b.economy.exportSnapshot());
 });
 it("empty warehouse does not create transactions; off-duty cancels physical task",()=>{
   const r=fresh(),employee=r.employeeAutomation;
   employee.assignTask("restock");
   const sequence=employee.exportSnapshot().nextRestockSequence;
   advanceSaveRuntimeBy(r,20);
   expect(employee.exportSnapshot().nextRestockSequence).toBe(sequence);
   employee.assignTask("cashier");
   advanceSaveRuntimeBy(r,20);
   expect(employee.getPresentationState().work?.phase).toBe("cashier_ready");
   const end=employee.definition.workEndMinuteOfDay;
   const day=Math.floor(employee.getLastProcessedMinute()/1440)*1440;
   while(employee.getLastProcessedMinute()<day+end)advanceSaveRuntimeOneMinute(r);
   expect(employee.getPresentationState().work?.phase).toBe("off_duty");expect(r.checkoutService.getOperatorId()).toBeNull();
 });
 it("v7/v1 stays legacy, wrong marked profile or corrupt route rejected",()=>{
   const legacy=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1");
   expect(legacy.exportSaveSnapshot(save).schemaVersion).toBe(7);
   expect(legacy.employeeAutomation.getPresentationState()).not.toHaveProperty("work");
   const r=fresh();const snap=r.exportSaveSnapshot(save);
   expect(()=>GameRuntime.restoreFromSave({...snap,schemaVersion:7},config)).toThrow();
   expect(()=>GameRuntime.restoreFromSave({...snap,employee:{...snap.employee,work:{...snap.employee!.work,position:{x:0,y:0}}}},config)).toThrow();
   advanceSaveRuntimeOneMinute(r);
   const moving=r.exportSaveSnapshot(save);
   expect(()=>GameRuntime.restoreFromSave({...moving,employee:{...moving.employee,work:{...moving.employee!.work,route:[{x:0,y:0}]}}},config)).toThrow();
 });
});
