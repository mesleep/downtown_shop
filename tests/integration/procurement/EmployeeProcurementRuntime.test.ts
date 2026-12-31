import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as cfg} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute,EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {PROCUREMENT_MAIN_KEY,PROCUREMENT_BACKUP_KEY} from "../../../assets/scripts/application/procurement/EmployeeProcurementService";
import {DAILY_OPERATIONS_MAIN_KEY,DAILY_OPERATIONS_BACKUP_KEY} from "../../../assets/scripts/domain/shop/ShopOperation";
import {employeeWorldStateForRegion,EmployeePresentationTrace} from "../../../assets/scripts/presentation/animation/EmployeePresentationTrace";
import {procurementSegmentClear} from "../../../assets/scripts/application/procurement/ProcurementRoute";
import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
const fresh=(mode=true,eventPack?:unknown)=>GameRuntime.createNewFromConfig(cfg,eventPack,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1",undefined,undefined,"daily-operations-v1",mode?"employee-procurement-v1":undefined);
const save={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v20-procurement-test",uiSequences:EMPTY_UI_SEQUENCES};
function tick(r:GameRuntime,n=1){for(let i=0;i<n;i++){r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));}}
function restore(r:GameRuntime){const s=r.exportSaveSnapshot(save);const rr=GameRuntime.restoreFromSave(s,cfg);expect(rr.exportSaveSnapshot(save)).toEqual(s);return rr;}
const req=(r:GameRuntime,name="trip-1")=>({requestId:name,employeeId:r.getEmployeeAutomations()[0]!.definition.id,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:4}],budgetCents:1000});
describe("046 delegated single employee actual daily runtime",()=>{
 it("real closed-store trip, actual coordinates and employee exclusivity, save in market, atomic arrival",()=>{
   let r=fresh(),input=req(r),wallet=r.economy.getWalletBalanceCents(),initialLedger=r.economy.getLedgerEntries(),regions=new Set<string>(),phases=new Set<string>();
   console.log("quote",r.procurement!.quote(input.employeeId,input.supplierId,input.lines,input.budgetCents));
   const result=r.procurement!.request(input);expect(result.ok).toBe(true);const orderId=result.order!.orderId;expect(r.procurement!.request(input).order!.orderId).toBe(orderId);expect(r.procurement!.request({...input,requestId:"duplicate-other"}).ok).toBe(false);
   let didRestore=false,seenOutside=false,finished=false;
   for(let i=0;i<200;i++){
      tick(r);const o=r.procurement!.getView(orderId)!;phases.add(o.phase);if(o.journey)regions.add(o.journey.regionId);
      if(o.journey?.regionId!=="scene_shop"&&o.journey){seenOutside=true;expect(r.getEmployeeAutomations()[0]!.getPresentationState().procurement?.regionId).toBe(o.journey.regionId);expect(r.manualWork!.claims.activeClaim(input.employeeId)?.role).toBe("procurement");expect(r.checkoutService.getOperatorId()).not.toBe(input.employeeId);expect(r.getEmployeeAutomations()[0]!.getTask()).toBe("idle");}
      if(o.phase!=="completed"){expect(r.economy.getWalletBalanceCents()).toBe(wallet);expect(r.economy.getWarehouseTotalQuantity()).toBe(0);expect(r.economy.getLedgerEntries()).toEqual(initialLedger);}
      if(o.phase==="market_processing"&&!didRestore){r=restore(r);didRestore=true;}
      if(o.phase==="completed"){finished=true;break;}
   }
   const done=r.procurement!.getView(orderId)!;
   console.log("finished actual",done.phase,done.reason,done.activeMinutes,done.walkMinutes,done.carryMinutes,done.processMinutes,done.receiveMinutes,done.journey?.storePosition,regions,phases);
   expect(finished).toBe(true);expect(seenOutside).toBe(true);expect(didRestore).toBe(true);expect(regions).toEqual(new Set(["scene_shop","scene_old_street","scene_market"]));
   expect(r.economy.getWarehouseTotalQuantity()).toBe(4);expect(r.economy.getTotalShelfQuantity()).toBe(0);expect(r.economy.getLedgerEntries().filter(x=>x.transactionId==="purchase:"+orderId)).toHaveLength(1);expect(r.economy.getWalletBalanceCents()).toBe(wallet-done.actualCostCents!);
   const stamina=r.employeeRoster!.getEndurance(input.employeeId)!;expect(stamina.workload.roleMinutes.service).toBeGreaterThan(0);
   tick(r);expect(r.manualWork!.claims.activeClaim(input.employeeId)?.role).not.toBe("procurement");restore(r);
 });
 it("separate slot, v19 original, sleep guard and cancellation/no purchase",()=>{
   const r=fresh(),initial=r.exportSaveSnapshot(save),input=req(r,"cancel-test"),wallet=r.economy.getWalletBalanceCents();
   expect(initial.schemaVersion).toBe(20);expect(initial.procurement).toBeDefined();const o=r.procurement!.request(input).order!;
   expect(r.getSleepQuote()!.reasons.some(x=>x.includes("采购"))).toBe(true);
   for(let i=0;i<8;i++)tick(r);
   expect(r.procurement!.getView(o.orderId)?.journey?.regionId).toBe("scene_old_street");
   expect(r.reopenShop()).toBe(true);expect(r.requestShopClosing()).toBe(true);tick(r);expect(r.shopOperation.isClosed()).toBe(true);
   expect(r.procurement!.cancel(o.orderId)).toBe(true);
   for(let i=0;i<160&&r.procurement!.getView(o.orderId)?.phase!=="cancelled";i++)tick(r);
   expect(r.procurement!.getView(o.orderId)?.phase).toBe("cancelled");
   expect(r.economy.getWalletBalanceCents()).toBe(wallet);expect(r.economy.getWarehouseTotalQuantity()).toBe(0);
   tick(r);restore(r);
   const old=fresh(false).exportSaveSnapshot(save);expect(old.schemaVersion).toBe(19);expect(old.procurement).toBeUndefined();
   const map=new Map<string,string>(),storage={read:(k:string)=>map.get(k)??null,write:(k:string,v:string)=>{map.set(k,v);},remove:(k:string)=>{map.delete(k);}};
   const a=new SaveSlotStore(storage,cfg,{mainKey:DAILY_OPERATIONS_MAIN_KEY,backupKey:DAILY_OPERATIONS_BACKUP_KEY}),b=new SaveSlotStore(storage,cfg,{mainKey:PROCUREMENT_MAIN_KEY,backupKey:PROCUREMENT_BACKUP_KEY});
   a.save(old);const raw=map.get(DAILY_OPERATIONS_MAIN_KEY);expect(()=>a.save(initial)).toThrow();expect(()=>b.save(old)).toThrow();b.save(initial);expect(b.load().snapshot).toEqual(initial);expect(map.get(DAILY_OPERATIONS_MAIN_KEY)).toBe(raw);
 });
 it("real warehouse filled by existing manual purchase, and real supplier closure while returning, both reject the whole arrival",()=>{
   let r=fresh(),o=r.procurement!.request(req(r,"space-change")).order!;
   for(let i=0;i<150&&r.procurement!.getView(o.orderId)?.phase!=="returning";i++)tick(r);
   expect(r.procurement!.getView(o.orderId)?.phase).toBe("returning");
   r.economy.purchaseStock({purchaseId:"manual-fill",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_eraser",quantity:200}]},r.session.getTime());
   const before=r.economy.exportSnapshot();
   for(let i=0;i<160&&r.procurement!.getView(o.orderId)?.phase!=="failed";i++)tick(r);
   expect(r.procurement!.getView(o.orderId)).toMatchObject({phase:"failed",reason:"warehouse_full",actualCostCents:null,transactionId:null});
   expect(r.economy.exportSnapshot()).toEqual(before);
   const event={schemaVersion:1,packVersion:"1.0.0",events:[{schemaVersion:1,eventId:"event_procurement_close",name:"批发部暂停",description:"测试实际事件停供。",category:"town",priority:50,durationMinutes:120,trigger:{type:"scheduled",season:"spring",dayRange:[1,1],startMinuteOfDay:510,conditions:[]},tags:[],cooldownDays:0,effects:[{type:"supplier_availability",targetId:"supplier_market",value:0}]}]};
   r=fresh(true,event);const stop=r.procurement!.request(req(r,"supplier-change")).order!;
   for(let i=0;i<200&&r.procurement!.getView(stop.orderId)?.phase!=="failed";i++)tick(r);
   expect(r.procurement!.getView(stop.orderId)).toMatchObject({phase:"failed",reason:"supplier_closed",transactionId:null});
   expect(r.economy.getWarehouseTotalQuantity()).toBe(0);expect(r.economy.getLedgerEntries()).toHaveLength(0);
 });
 it("pending explicit procurement drains an actual employee restock without simultaneous work",()=>{
   const r=fresh(),id=r.getEmployeeAutomations()[0]!.definition.id;
   r.economy.purchaseStock({purchaseId:"real-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:4}]},r.session.getTime());
   expect(r.employeeRoster!.setPolicy(id,["restock"])).toBe(true);
   for(let i=0;i<80&&r.getEmployeeAutomations()[0]!.getPresentationState().work?.phase!=="to_shelf";i++)tick(r);
   expect(r.getEmployeeAutomations()[0]!.getPresentationState().work?.phase).toBe("to_shelf");
   const o=r.procurement!.request(req(r,"after-restock")).order!;
   expect(o.phase).toBe("pending_dispatch");
   let previousFinished=false;
   for(let i=0;i<180;i++){tick(r);const v=r.procurement!.getView(o.orderId)!;
    if(v.startedAt!==null){previousFinished=r.economy.getTotalShelfQuantity()>0&&r.economy.getWarehouseTotalQuantity()+r.economy.getTotalShelfQuantity()===4;expect(r.manualWork!.claims.activeClaim(id)?.role).toBe("procurement");break;}
   }
   console.log("actual safe handoff",r.procurement!.getView(o.orderId)?.requestedAt,r.procurement!.getView(o.orderId)?.startedAt,r.economy.getTotalShelfQuantity());expect(previousFinished).toBe(true);
   expect(r.economy.exportSnapshot().transactions.filter(x=>x.type==="transfer")).toHaveLength(1);
 });
 it("strict tampered in-flight phase/position/sequence rejection and safe overnight clock",()=>{
   const r=fresh(),o=r.procurement!.request(req(r,"strict-trip")).order!;
   for(let i=0;i<10;i++)tick(r);
   const state=r.exportSaveSnapshot(save),p=state.procurement!,row=p.orders[0]!;
   expect(row.phase).toBe("outbound");
   for(const bad of [
     {...p,nextSequence:1},
     {...p,orders:[{...row,phase:"market_processing"}]},
     {...p,orders:[{...row,journey:{...row.journey,position:{x:1,y:1}}}]},
     {...p,orders:[{...row,transactionId:"purchase:forged"}]},
   ])expect(()=>GameRuntime.restoreFromSave({...state,procurement:bad},cfg)).toThrow();
   // Cancellation requires actual return, then no pending procurement can be silently skipped in sleep.
   expect(r.procurement!.cancel(o.orderId)).toBe(true);
   for(let i=0;i<150&&r.procurement!.getView(o.orderId)?.phase!=="cancelled";i++)tick(r);
   expect(r.procurement!.getView(o.orderId)?.phase).toBe("cancelled");
   tick(r,Math.max(0,1185-currentAbsMinute(r)));
   const late=req(r,"late-order"),q=r.procurement!.quote(late.employeeId,late.supplierId,late.lines,late.budgetCents);
   expect(q.reason).toBe("shift_too_short");expect(r.procurement!.request(late).ok).toBe(false);
   tick(r,15);expect(r.getSleepQuote()?.eligible).toBe(true);
   r.sleepUntilNextMorning();expect(r.session.getTime().dayIndex).toBe(1);
   expect(r.procurement!.getView(o.orderId)?.phase).toBe("cancelled");expect(r.economy.getWarehouseTotalQuantity()).toBe(0);restore(r);
 });
 it("arrival actual funds failure after player spends, no fake order purchase",()=>{
   const r=fresh(),input=req(r,"funds-change"),o=r.procurement!.request(input).order!;
   for(let i=0;i<150&&r.procurement!.getView(o.orderId)?.phase!=="returning";i++)tick(r);
   expect(r.procurement!.getView(o.orderId)?.phase).toBe("returning");
   // A legitimate concurrent expense consumes the budget; no direct wallet mutation.
   const balance=r.economy.getWalletBalanceCents();r.economy.payOperatingExpense({expenseId:"fixture-cost",shopId:r.economy.shopId,category:"rent",amountCents:balance-1},r.session.getTime());
   for(let i=0;i<160&&r.procurement!.getView(o.orderId)?.phase!=="failed";i++)tick(r);
   expect(r.procurement!.getView(o.orderId)).toMatchObject({phase:"failed",reason:"insufficient_funds",actualCostCents:null,transactionId:null});
   expect(r.economy.getWalletBalanceCents()).toBe(1);expect(r.economy.getWarehouseTotalQuantity()).toBe(0);
 });
 it("048 projects the actual worker only in their live scene; exact walk traces, crate, station and restore without purchases",()=>{
   let r=fresh(),input=req(r,"visual-trip"),id=r.procurement!.request(input).order!.orderId;
   const regions=["scene_shop","scene_old_street","scene_market"],shop=regions[0]!;
   const worker=()=>r.getEmployeeAutomations()[0]!.getPresentationState();
   expect(worker().procurement?.motion).toBeNull();
   expect(employeeWorldStateForRegion(worker(),shop,shop)?.work).toEqual(worker().work);
   expect(employeeWorldStateForRegion(worker(),regions[1]!,shop)).toBeNull();
   let last:{region:string;position:{x:number;y:number}}|null=null,renderer=new EmployeePresentationTrace();
   const observed=new Set<string>(),restoredRegions=new Set<string>();
   for(let i=0;i<200;i++){
     tick(r);const o=r.procurement!.getView(id)!;
     if(o.phase==="completed")break;
     const p=worker().procurement!;
     if(!p.motion)continue;
     const m=p.motion;
     expect(p.position).toEqual(o.journey!.position);
     expect(p.regionId).toBe(o.journey!.regionId);
     expect(m.motionRevision).toBe(currentAbsMinute(r));
     if(o.phase==="market_processing"||o.phase==="receiving"){
       const total=o.phase==="market_processing"?5:2;
       expect(m.serviceProgressBps).toBe(Math.round((1-o.journey!.serviceRemaining/total)*10000));
     }else expect(m.serviceProgressBps).toBeNull();
     const visible=regions.map(region=>employeeWorldStateForRegion(worker(),region,shop));
     expect(visible.filter(Boolean)).toHaveLength(1);
     const render=visible[regions.indexOf(p.regionId)]!;
     expect(render.work?.position).toEqual(p.position);
     expect(render.onDuty).toBe(true);
     expect(render.stationedAtCheckout).toBe(false);
     expect(m.carrying).toBe(["returning","walking_to_warehouse","receiving"].includes(o.phase)&&o.marketQuoteCents!==null&&!o.cancelRequested&&!o.reason);
     if(last&&last.region===p.regionId){
       if(m.walkTrace.length>0){
         expect(m.walkTrace[0]).toEqual(last.position);
         expect(m.walkTrace.at(-1)).toEqual(p.position);
         expect(m.walkTrace.every((pt,j)=>j===0||p.regionId===shop||procurementSegmentClear(r.config.getRegion(p.regionId),m.walkTrace[j-1]!,pt))).toBe(true);
       }
       const motion=renderer.sync(render.work!,true,.625,625);
       expect(motion.x).toBeCloseTo(p.position.x,5);
       expect(motion.y).toBeCloseTo(p.position.y,5);
       if(motion.travel>0)observed.add(p.regionId+":"+(m.carrying?"carry":"walk"));
       if(o.phase==="market_processing"&&!m.walkTrace.length){
         expect(motion.travel).toBe(0);observed.add("market-standing");
       }
     }else{
       if(last)expect(m.walkTrace).toHaveLength(0); // portal handoff, no cross-region interpolation
       renderer=new EmployeePresentationTrace();
       expect(renderer.sync(render.work!,true,0,625)).toMatchObject({...p.position,reset:true,travel:0});
     }
     // Save and restore once in each actual region; no visual state is stored by the schema.
     if(!restoredRegions.has(p.regionId)){
       const before=r.exportSaveSnapshot(save);
       r=restore(r);restoredRegions.add(p.regionId);
       const after=worker().procurement!;
       expect(after.motion?.walkTrace).toEqual([]);
       expect(after.position).toEqual(p.position);
       const v=employeeWorldStateForRegion(worker(),p.regionId,shop)!;
       renderer=new EmployeePresentationTrace();
       expect(renderer.sync(v.work!,true,0,625)).toMatchObject({...p.position,travel:0,reset:true});
       expect(r.exportSaveSnapshot(save)).toEqual(before);
     }
     expect(r.economy.getWarehouseTotalQuantity()).toBe(0);
     expect(r.economy.getLedgerEntries()).toHaveLength(0);
     last={region:p.regionId,position:p.position};
   }
   expect(r.procurement!.getView(id)?.phase).toBe("completed");
   expect(restoredRegions.size).toBe(3);
   // This initial idle employee starts beside the door; actual outbound portal is in the first minute. Do not invent an indoor walk.
   expect(observed).toEqual(new Set(["scene_old_street:walk","scene_market:walk","market-standing","scene_market:carry","scene_old_street:carry","scene_shop:carry"]));
   expect(r.economy.getLedgerEntries().filter(x=>x.transactionId==="purchase:"+id)).toHaveLength(1);
   for(const region of regions)expect(!!employeeWorldStateForRegion(worker(),region,shop)).toBe(region===shop);
 });
 it("048 cancelled valid market quote turns empty-handed, and no unrelated staff appears outside",()=>{
   const r=fresh(),input=req(r,"visual-cancel"),o=r.procurement!.request(input).order!;
   for(let i=0;i<160&&r.procurement!.getView(o.orderId)?.phase!=="returning";i++)tick(r);
   expect(r.getEmployeeAutomations()[0]!.getPresentationState().procurement?.motion?.carrying).toBe(true);
   expect(r.procurement!.cancel(o.orderId)).toBe(true);
   const worker=()=>r.getEmployeeAutomations()[0]!.getPresentationState();
   for(let i=0;i<160;i++){
     expect(worker().procurement?.motion?.carrying??false).toBe(false);
     if(!worker().procurement)break;
     tick(r);
   }
   expect(r.procurement!.getView(o.orderId)?.phase).toBe("cancelled");
   expect(r.economy.getWarehouseTotalQuantity()).toBe(0);
   const old=fresh(false).getEmployeeAutomations()[0]!.getPresentationState();
   expect(employeeWorldStateForRegion(old,"scene_old_street","scene_shop")).toBeNull();
   expect(employeeWorldStateForRegion(old,"scene_shop","scene_shop")).toBe(old);
 });

});
