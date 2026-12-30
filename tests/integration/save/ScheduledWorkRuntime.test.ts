import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {SCHEDULED_WORK_MAIN_KEY,SCHEDULED_WORK_BACKUP_KEY,SOLO_START_MAIN_KEY,SOLO_START_BACKUP_KEY} from "../../../assets/scripts/application/work/ManualWorkRuntime";
import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute, EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v14-scheduler-test",uiSequences:EMPTY_UI_SEQUENCES};
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1");
function tick(r:GameRuntime,n=1){for(let i=0;i<n;i++){r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));}}
function restore(r:GameRuntime){const s=r.exportSaveSnapshot(options);const a=GameRuntime.restoreFromSave(s,config);expect(a.exportSaveSnapshot(options)).toEqual(s);return a;}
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

describe("B1 actual scheduled work",()=>{
 it("primary checkout, fallback physical stock, actual return and sale, save both in-flight",()=>{
   let r=fresh();expect(r.exportSaveSnapshot(options).schemaVersion).toBe(14);
   const candidate=r.employment!.getCandidates()[0]!,id=candidate.definition.id;
   expect(r.employeeRoster!.hire(candidate,candidate.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.setPolicy(id,["cashier","restock","consultation"])).toBe(true);
   r.economy.purchaseStock({purchaseId:"v14-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_bottled_water",quantity:30},{itemId:"item_spicy_snack",quantity:24}]},r.session.getTime());
   const phases=new Set<string>();let savedRestock=false,savedDrain=false,savedCashier=false,sold=false;
   for(let i=0;i<550;i++){
     tick(r);const w=r.employeeRoster!.getAutomation(id)!.getPresentationState(),c=r.manualWork!.claims.activeClaim(id);
     phases.add(w.task+":"+w.work?.phase+(c?.phase==="draining"?":draining":""));
     if(c?.role==="restock"&&w.work?.phase==="to_shelf"&&!savedRestock){r=restore(r);savedRestock=true;}
     if(c?.role==="restock"&&c.phase==="draining"&&w.work?.phase==="to_shelf"&&!savedDrain){r=restore(r);savedDrain=true;}
     if(r.checkoutService.getActive()&&!savedCashier){r=restore(r);savedCashier=true;}
     if(r.economy.getLedgerEntries().some(e=>e.type==="sale")){sold=true;break;}
   }
   console.info("B1 real phases", [...phases],r.economy.getLedgerEntries().map(e=>e.type),savedRestock,savedCashier);
   expect(savedRestock).toBe(true);expect(savedDrain).toBe(true);expect(savedCashier).toBe(true);expect(sold).toBe(true);
   expect(r.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:employee_"+id))).toBe(true);
   expect(phases.has("restock:shelving:draining")).toBe(true);expect(phases.has("cashier:cashier_ready")).toBe(true);
   expect(r.employeeRoster!.getPolicy(id)?.orderedRoles).toEqual(["cashier","restock","consultation"]);
   restore(r);
 },60000);
 it("two real workers with overlapping configured roles, exclusive lease, player handoff and strict v14 save",()=>{
   let r=fresh();
   const [a,b]=r.employment!.getCandidates();
   for(const c of [a!,b!]){expect(r.employeeRoster!.hire(c,c.expectedWageCents)).toBe(true);expect(r.employeeRoster!.setPolicy(c.definition.id,["cashier","restock","consultation"])).toBe(true);}
   r.economy.purchaseStock({purchaseId:"v14-two-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_bottled_water",quantity:30},{itemId:"item_spicy_snack",quantity:24}]},r.session.getTime());
   let saved=false;
   for(let i=0;i<300&&!r.checkoutService.getActive();i++){
     tick(r);
     const claims=r.manualWork!.claims.getClaims();
     expect(new Set(claims.map(c=>c.jobKey)).size).toBe(claims.length);
     expect(new Set(claims.map(c=>c.actorId)).size).toBe(claims.length);
     if(!saved&&claims.some(c=>c.role==="restock")){
       const storage=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()).storageReachCell!;
       walkTo(r,storage);expect(r.manualWork!.beginRestock(claims.find(c=>c.role==="restock")!.targetId).ok).toBe(false);
       r=restore(r);saved=true;
     }
   }
   expect(saved).toBe(true);
   const active=r.checkoutService.getActive()!,old=r.checkoutService.getOperatorId()!;
   expect(active).toBeTruthy();expect(old).not.toBe("player");
   const checkout=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()).checkoutReachCell!;
   walkTo(r,checkout);expect(r.manualWork!.enterCheckout()).toBe(false);
   expect(r.manualWork!.scheduler!.exportSnapshot().pendingPlayerRequest).not.toBeNull();
   r=restore(r);
   for(let m=0;m<40&&r.checkoutService.getOperatorId()!=="player";m++)tick(r);
   expect(r.economy.getLedgerEntries().filter(e=>e.transactionId==="sale:"+active.orderId)).toHaveLength(1);
   expect(r.checkoutService.getOperatorId()).toBe("player");
   expect(r.manualWork!.claims.activeClaim("player")?.role).toBe("cashier");
   expect(r.manualWork!.claims.activeClaim(old)?.role).not.toBe("cashier");
   r=restore(r);
   const snapshot=r.exportSaveSnapshot(options);expect(snapshot).not.toHaveProperty("workClaims");
   expect(()=>GameRuntime.restoreFromSave({...snapshot,workClaims:{schemaVersion:1,claims:[]}},config)).toThrow();
   const records=new Map<string,string>(),storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v);},remove:(k:string)=>{records.delete(k);}};
   const solo=new SaveSlotStore(storage,config,{mainKey:SOLO_START_MAIN_KEY,backupKey:SOLO_START_BACKUP_KEY}),scheduled=new SaveSlotStore(storage,config,{mainKey:SCHEDULED_WORK_MAIN_KEY,backupKey:SCHEDULED_WORK_BACKUP_KEY});
   expect(()=>solo.save(snapshot)).toThrow();scheduled.save(snapshot);expect(scheduled.load().snapshot.schemaVersion).toBe(14);
   expect(r.manualWork!.requestCheckoutRelease()).toBe(true);
   for(let m=0;m<40&&r.checkoutService.getOperatorId()==="player";m++)tick(r);
   expect(r.manualWork!.claims.activeClaim("player")?.role).not.toBe("cashier");
   restore(r);
 },60000);
 it("actual consultation claim, employee walks to request and answers once",()=>{
   let r=fresh();const c=r.employment!.getCandidates()[0]!;
   expect(r.employeeRoster!.hire(c,c.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.setPolicy(c.definition.id,["consultation"])).toBe(true);
   let saved=false;
   for(let i=0;i<400&&!r.consultationService.getRequests().some(q=>q.answeredBy===c.definition.id);i++){
     tick(r);
     const worker=r.employeeRoster!.getAutomation(c.definition.id)!;
     if(!saved&&worker.getPresentationState().work?.phase==="to_consultation"){
       r=restore(r);saved=true;
     }
   }
   expect(saved).toBe(true);
   const answered=r.consultationService.getRequests().filter(q=>q.answeredBy===c.definition.id);
   expect(answered.length).toBeGreaterThan(0);
   expect(new Set(answered.map(q=>q.requestId)).size).toBe(answered.length);
   restore(r);
 },60000);
});
