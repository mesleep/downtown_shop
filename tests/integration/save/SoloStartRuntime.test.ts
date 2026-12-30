import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute, EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {SaveSlotStore,DEFAULT_SAVE_MAIN_KEY} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {MANUAL_WORK_MAIN_KEY,MANUAL_WORK_BACKUP_KEY,SOLO_START_MAIN_KEY,SOLO_START_BACKUP_KEY} from "../../../assets/scripts/application/work/ManualWorkRuntime";
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v13-solo-test",uiSequences:EMPTY_UI_SEQUENCES};
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1");
const WATER="item_bottled_water",S="shop_shelf_snacks",W=config.getPrimaryShop().warehouseContainerId;
function tick(r:GameRuntime,n=1){for(let i=0;i<n;i++){r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));}}
function walkTo(r:GameRuntime,goal:StoreAccessPoint){
   const geom=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()),startPos=r.navigation.getLocationSnapshot().position;
   const start=geom.reachableCells.slice().sort((a,b)=>Math.hypot(a.x-startPos.x,a.y-startPos.y)-Math.hypot(b.x-startPos.x,b.y-startPos.y)).find(p=>isSegmentClearOfRects(startPos,p,geom.blockers,8))!;
   const key=(p:StoreAccessCell)=>p.gx+":"+p.gy,byKey=new Map(geom.reachableCells.map(c=>[key(c),c])),queue=[start],prev=new Map<string,string|null>([[key(start),null]]);
   let last:StoreAccessCell|undefined;
   for(let i=0;i<queue.length;i++){const c=queue[i]!;if(c.x===goal.x&&c.y===goal.y){last=c;break;}for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const next=byKey.get((c.gx+dx!)+":"+(c.gy+dy!));if(next&&!prev.has(key(next))){prev.set(key(next),key(c));queue.push(next);}}}
   if(!last)throw Error("no real reachable path");
   const path:StoreAccessCell[]=[];let k:string|null=key(last);while(k!==null){path.push(byKey.get(k)!);k=prev.get(k)??null;}path.reverse();
   for(const point of path){
     r.navigation.resetPlayerMotion();
     for(let i=0;i<100;i++){const a=r.navigation.getLocationSnapshot().position,dx=point.x-a.x,dy=point.y-a.y,d=Math.hypot(dx,dy);if(d<4)break;
       r.navigation.movePlayer({x:dx/d,y:dy/d},Math.min(.08,Math.max(.02,d/140)));
       if(i===99)throw Error("blocked actual navigation to "+JSON.stringify(point)+":"+JSON.stringify(a));
     }
   }
   r.navigation.resetPlayerMotion();
   expect(Math.hypot(r.navigation.getLocationSnapshot().position.x-goal.x,r.navigation.getLocationSnapshot().position.y-goal.y)).toBeLessThan(5);

}
function spots(r:GameRuntime){
 const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
 return {storage:report.storageReachCell!,shelf:report.shelves.find(s=>s.containerId===S)!.reachCell!,checkout:report.checkoutReachCell!};
}
function stock(r:GameRuntime){r.economy.purchaseStock({purchaseId:"solo-v13-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:WATER,quantity:30},{itemId:"item_spicy_snack",quantity:24}]},r.session.getTime());}
function restore(r:GameRuntime){const s=r.exportSaveSnapshot(options);const a=GameRuntime.restoreFromSave(s,config);expect(a.exportSaveSnapshot(options)).toEqual(s);return a;}

describe("TASK-039A1 actual solo-start v13",()=>{
 it("zero employees, actual self-service haul, consultation and checkout, seven real days no wages",()=>{
   let r=fresh(),start=currentAbsMinute(r),p=spots(r);
   expect(r.legacyEmployeeAutomation).toBeNull();
   expect(()=>r.employeeAutomation).toThrow("SOLO_START_HAS_NO_LEGACY_PRIMARY");
   expect(r.getEmployeeAutomations()).toEqual([]);
   expect(r.employeeRoster!.getLastProcessedMinute()).toBe(start);
   expect(r.employment!.getContracts()).toEqual([]);
   expect(r.employeeRoster!.getFoodWorkerOffers()).toEqual([]);
   expect(r.manualWork!.claims.getActorIds()).toEqual(["player"]);
   expect(r.exportSaveSnapshot(options)).not.toHaveProperty("employee");
   expect(r.exportSaveSnapshot(options).employeeRoster).toEqual({schemaVersion:2,lastProcessedMinute:start,workers:[]});
   r=restore(r);const initialWallet=r.economy.getWalletBalanceCents();stock(r);
   const initial=r.economy.getWalletBalanceCents();
   walkTo(r,p.storage);expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:12}]).ok).toBe(true);
   tick(r,2);r=restore(r);walkTo(r,p.shelf);expect(r.manualWork!.beginShelving().ok).toBe(true);tick(r,2);
   expect(r.economy.getInventoryRecord(S,WATER)?.quantity).toBe(12);
   expect(r.economy.getInventoryRecord(W,WATER)?.quantity).toBe(18);
   expect(r.economy.getWalletBalanceCents()).toBe(initial);
   // Real natural consultation, routed to an actual reachable neighbor without teleporting.
   let answered=false;
   for(let i=0;i<300&&!answered;i++){
     tick(r);
     const nav=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
     for(const target of r.consultationService.getPhysicalTargets()){
       const cell=nav.reachableCells.find(c=>Math.hypot(c.x-target.position.x,c.y-target.position.y)<45&&isSegmentClearOfRects(c,target.position,nav.blockers,8));
       if(!cell)continue;
       const t=currentAbsMinute(r);
       expect(r.consultationService.claimRequest(target.requestId,"employee_young_clerk")).toBe(false);
       expect(r.consultationService.answerAt(target.requestId,"employee_young_clerk",t,cell,r.storeLayout)).toBeNull();
       walkTo(r,cell);
       const result=r.answerPlayerConsultation(target.requestId);
       if(result){expect(result.answeredBy).toBe("player");answered=true;break;}
     }
   }
   expect(answered).toBe(true);
   walkTo(r,p.checkout);expect(r.manualWork!.enterCheckout()).toBe(true);
   for(let i=0;i<400&&!r.checkoutService.getActive();i++)tick(r);
   const order=r.checkoutService.getActive();expect(order).not.toBeNull();
   const balance=r.economy.getWalletBalanceCents();
   expect(r.manualWork!.requestCheckoutRelease()).toBe(true);
   while(currentAbsMinute(r)<order!.completesAtMinute)tick(r);
   expect(r.checkoutService.getOperatorId()).toBeNull();
   expect(r.economy.getWalletBalanceCents()).toBe(balance+order!.totalCents);
   expect(r.economy.getLedgerEntries().filter(e=>e.transactionId==="sale:"+order!.orderId)).toHaveLength(1);
   r=restore(r);
   // Seven in-game days using the same real runtime clock, no employee/extra simulated income.
   while(currentAbsMinute(r)<start+7*1440)tick(r);
   expect(r.employeeRoster!.getLastProcessedMinute()).toBe(currentAbsMinute(r));
   expect(r.getOperatingMinute()).toBe(currentAbsMinute(r));
   expect(r.employment!.getLastProcessedMinute()).toBe(currentAbsMinute(r));
   expect(r.getEmployeeAutomations()).toEqual([]);
   expect(r.employment!.getBills()).toEqual([]);
   expect(r.operatingFinance.getBills().every(b=>b.kind==="rent")).toBe(true);
   expect(r.operatingFinance.getTotals().wagesPaidCents).toBe(0);
   const purchases=r.economy.getLedgerEntries().filter(e=>e.type==="purchase"),sales=r.economy.getLedgerEntries().filter(e=>e.type==="sale");
   expect(purchases).toHaveLength(1);expect(sales).toHaveLength(1);
   expect(r.economy.getLedgerEntries().some(e=>e.transactionId.startsWith("expense:wage"))).toBe(false);
   console.info("solo 7-day actual", {minute:currentAbsMinute(r),wallet:r.economy.getWalletBalanceCents(),sales:sales.length,rent:r.operatingFinance.getTotals().rentPaidCents,answers:r.consultationService.getRequests().filter(x=>x.answeredBy==="player").length,initialWallet});
   expect(r.economy.getLedgerEntries().reduce((n,e)=>n+e.cashDeltaCents,initialWallet)).toBe(r.economy.getWalletBalanceCents());
   r=restore(r);
 },60000);
 it.each(["employee_young_clerk","employee_market_helper"])("first truthful hire %s, physical work, standard wage and save recovery",id=>{
   let r=fresh();stock(r);tick(r,10);r=restore(r);
   const candidate=r.employment!.getCandidates().find(c=>c.definition.id===id)!;
   expect(r.employeeRoster!.canRecruit(candidate)).toBe(true);
   expect(r.employeeRoster!.hire(candidate,candidate.expectedWageCents)).toBe(true);
   expect(r.getEmployeeAutomations().map(e=>e.definition.id)).toEqual([id]);
   expect(r.employment!.getContract(id)).toMatchObject({employeeId:id,wageCents:candidate.expectedWageCents,hiredAtMinute:currentAbsMinute(r)});
   expect(r.manualWork!.claims.getActorIds()).toContain(id);
   expect(r.employeeRoster!.hire(candidate,candidate.expectedWageCents)).toBe(false);
   expect(r.employeeRoster!.assign(id,"restock")).toBe(true);
   for(let i=0;i<100&&!r.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:employee_"+id));i++)tick(r);
   expect(r.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:employee_"+id))).toBe(true);
   r=restore(r);
   const c=r.employment!.getContract(id)!,due=c.firstPayDay*1440+config.getFinanceRules().wageDueMinuteOfDay;
   while(currentAbsMinute(r)<due)tick(r);
   expect(r.employment!.getBills()).toMatchObject([{employeeId:id,amountCents:candidate.expectedWageCents,status:"paid"}]);
   expect(r.economy.getLedgerEntries().filter(e=>e.transactionId.startsWith("expense:wage_"+id))).toHaveLength(1);
   const paid=r.economy.getWalletBalanceCents();r.advanceOperatingTo(currentAbsMinute(r));expect(r.economy.getWalletBalanceCents()).toBe(paid);
   r=restore(r);
   const other=r.employment!.getCandidates().find(x=>x.definition.id!==id)!;
   expect(r.employeeRoster!.hire(other,other.expectedWageCents)).toBe(true);expect(r.getEmployeeAutomations()).toHaveLength(2);
   expect(r.employeeRoster!.canRecruit(candidate)).toBe(false);
   r=restore(r);
 },30000);
 it("strict v13 shape, no phantom worker/contract/clock, distinct v11/v12/v13 slots",()=>{
   const r=fresh(),s=r.exportSaveSnapshot(options);
   const legacy=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1").exportSaveSnapshot(options);
   const manual=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1").exportSaveSnapshot(options);
   expect(s.schemaVersion).toBe(13);expect(legacy.schemaVersion).toBe(11);expect(manual.schemaVersion).toBe(12);
   const patches=[{employee:legacy.employee},{employeeRoster:manual.employeeRoster},{employeeRoster:{schemaVersion:2,lastProcessedMinute:0,workers:[]}},{employeeRoster:{schemaVersion:2,lastProcessedMinute:currentAbsMinute(r),workers:[legacy.employee]}},{employment:legacy.employment},{checkout:{...s.checkout,occupied:true,occupiedBy:"employee_young_clerk"}}];
   for(const p of patches)expect(()=>GameRuntime.restoreFromSave({...s,...p},config)).toThrow();
   const records=new Map<string,string>(),storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v);},remove:(k:string)=>{records.delete(k);}};
   const old=new SaveSlotStore(storage,config),m=new SaveSlotStore(storage,config,{mainKey:MANUAL_WORK_MAIN_KEY,backupKey:MANUAL_WORK_BACKUP_KEY}),solo=new SaveSlotStore(storage,config,{mainKey:SOLO_START_MAIN_KEY,backupKey:SOLO_START_BACKUP_KEY});
   old.save(legacy);m.save(manual);const a=records.get(DEFAULT_SAVE_MAIN_KEY),b=records.get(MANUAL_WORK_MAIN_KEY);
   expect(()=>old.save(s)).toThrow();expect(()=>m.save(s)).toThrow();expect(()=>solo.save(manual)).toThrow();
   solo.save(s);expect(records.get(DEFAULT_SAVE_MAIN_KEY)).toBe(a);expect(records.get(MANUAL_WORK_MAIN_KEY)).toBe(b);
   expect(solo.load().snapshot.schemaVersion).toBe(13);expect(m.load().snapshot.schemaVersion).toBe(12);expect(old.load().snapshot.schemaVersion).toBe(11);
 });
});
