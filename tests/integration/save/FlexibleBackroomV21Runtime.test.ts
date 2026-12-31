import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as cfg} from "../../fixtures/config/ProductionConfigFixture";
import {FLEXIBLE_BACKROOM_MODE,FLEXIBLE_BACKROOM_MAIN_KEY,FLEXIBLE_BACKROOM_BACKUP_KEY} from "../../../assets/scripts/domain/layout/FlexibleBackroomProfile";
import {PROCUREMENT_MAIN_KEY,PROCUREMENT_BACKUP_KEY} from "../../../assets/scripts/application/procurement/EmployeeProcurementService";
import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {currentAbsMinute,EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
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

const fresh=(flex=true)=>GameRuntime.createNewFromConfig(cfg,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1",undefined,undefined,"daily-operations-v1","employee-procurement-v1",flex?FLEXIBLE_BACKROOM_MODE:undefined);
const save={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v21-backroom-test",uiSequences:EMPTY_UI_SEQUENCES};
describe("047 flexible backroom",()=>{
 it("integrates 046, isolated strict v21 and v20 slots",()=>{
 const r=fresh(),s=r.exportSaveSnapshot(save),old=fresh(false).exportSaveSnapshot(save);
 expect(s.schemaVersion).toBe(21);expect(old.schemaVersion).toBe(20);expect(s.procurement).toBeDefined();expect(r.shopOperation.isClosed()).toBe(true);
 expect(r.economy.getContainerCapacity("warehouse_main")).toBe(160);
 expect(r.customerSimulation.getRoute().points.every(x=>x.position.y<352)).toBe(true);
 expect(GameRuntime.restoreFromSave(s,cfg).exportSaveSnapshot(save)).toEqual(s);
 const records=new Map<string,string>(),storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v)},remove:(k:string)=>{records.delete(k)}};
 const a=new SaveSlotStore(storage,cfg,{mainKey:PROCUREMENT_MAIN_KEY,backupKey:PROCUREMENT_BACKUP_KEY}),b=new SaveSlotStore(storage,cfg,{mainKey:FLEXIBLE_BACKROOM_MAIN_KEY,backupKey:FLEXIBLE_BACKROOM_BACKUP_KEY});a.save(old);const prev=records.get(PROCUREMENT_MAIN_KEY);b.save(s);expect(b.load().snapshot).toEqual(s);expect(records.get(PROCUREMENT_MAIN_KEY)).toBe(prev);
 });
 it("can commit valid second ratio, reject invalid or inventory overflow atomically",()=>{
 const r=fresh(),p=r.storeLayout.getFlexibleBackroomPlan()!;
 const candidate={...p,zoning:{...p.zoning,boundaryRow:5}};
 let q=r.getFlexibleBackroomQuote(candidate)!;console.log("5/2",q.eligible,q.reasons);expect(q.eligible).toBe(true);
 r.commitFlexibleBackroom(candidate);expect(r.storeLayout.getFlexibleBackroomPlan()!.zoning.boundaryRow).toBe(5);
 expect(r.customerSimulation.getRoute().points.every(x=>x.position.y<432)).toBe(true);
 const bad={...candidate,zoning:{...candidate.zoning,doorCol:0}};expect(r.getFlexibleBackroomQuote(bad)!.eligible).toBe(false);
 r.economy.purchaseStock({purchaseId:"flex-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:80}]},r.session.getTime());
 const shrink={...candidate,racks:candidate.racks.filter(x=>x.kind==="base40")},prior=r.economy.exportSnapshot();expect(r.getFlexibleBackroomQuote(shrink)!.eligible).toBe(false);expect(()=>r.commitFlexibleBackroom(shrink)).toThrow();expect(r.economy.exportSnapshot()).toEqual(prior);
 expect(GameRuntime.restoreFromSave(r.exportSaveSnapshot(save),cfg).exportSaveSnapshot(save)).toEqual(r.exportSaveSnapshot(save));
 });
 it("paid chair is a real fixture and charged once",()=>{
 const r=fresh(),p=r.storeLayout.getFlexibleBackroomPlan()!,c={...p,rest:[{id:"rest_paid_1",kind:"rest_chair" as const,col:3,row:6,rotation:0 as const}],nextSerial:2};
 const q=r.getFlexibleBackroomQuote(c)!;console.log("chair",q.eligible,q.reasons);expect(q.eligible).toBe(true);const wallet=r.economy.getWalletBalanceCents();
 r.commitFlexibleBackroom(c);expect(r.economy.getWalletBalanceCents()).toBe(wallet-1500);expect(r.getFlexibleBackroomQuote(c)!.costCents).toBe(0);expect(r.storeLayout.getBackroomRestSpace()!.restSlots).toHaveLength(1);
 expect(GameRuntime.restoreFromSave(r.exportSaveSnapshot(save),cfg).exportSaveSnapshot(save)).toEqual(r.exportSaveSnapshot(save));
 });

 it("actual employee procurement, storage route and rest slot, no stock teleport",()=>{
 let r=fresh(),p=r.storeLayout.getFlexibleBackroomPlan()!;
 r.commitFlexibleBackroom({...p,rest:[{id:"rest_paid_1",kind:"rest_chair",col:3,row:6,rotation:0}],nextSerial:2});
 const staff=r.getEmployeeAutomations()[0]!.definition.id;
 const storage=r.storeLayout.getBackroomRestSpace()!.warehouse.loadingPoint;walkTo(r,storage);expect(r.navigation.getLocationSnapshot().position.y).toBeGreaterThan(352);
 const order=r.procurement!.request({requestId:"flex-return",employeeId:staff,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:6}],budgetCents:1000}).order!;
 const tick=()=>{r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));};
 let outside=false;for(let i=0;i<180&&r.procurement!.getView(order.orderId)!.phase!=="completed";i++){tick();const o=r.procurement!.getView(order.orderId)!;if(o.journey?.regionId==="scene_market")outside=true;if(o.phase!=="completed")expect(r.economy.getWarehouseTotalQuantity()).toBe(0);}
 expect(outside).toBe(true);expect(r.procurement!.getView(order.orderId)!.phase).toBe("completed");expect(r.economy.getWarehouseTotalQuantity()).toBe(6);
 tick();expect(r.employeeRoster!.setPolicy(staff,["restock"])).toBe(true);
 let rear=false,carried=false;for(let i=0;i<180&&r.economy.getWarehouseTotalQuantity()>0;i++){tick();const w=r.getEmployeeAutomations()[0]!.getPresentationState().work;if(w&&w.position.y>352)rear=true;if(w?.phase==="to_shelf")carried=true;}
 expect(rear&&carried).toBe(true);expect(r.economy.getWarehouseTotalQuantity()).toBe(0);expect(r.economy.getTotalShelfQuantity()).toBe(6);
 expect(r.employeeRoster!.setResting(staff,true)).toBe(true);let seen=false;
 for(let i=0;i<120;i++){tick();const e=r.employment!.getEndurance(staff)!;if(e.phase==="resting_facility"){seen=true;const {x,y}=r.storeLayout.getBackroomRestSpace()!.restSlots[0]!.position;expect(r.getEmployeeAutomations()[0]!.getPresentationState().work!.position).toEqual({x,y});break;}}
 expect(seen).toBe(true);expect(GameRuntime.restoreFromSave(r.exportSaveSnapshot(save),cfg).exportSaveSnapshot(save)).toEqual(r.exportSaveSnapshot(save));
 },30000);
 it("actual capacity fee, invalid overlapping placements and strict ledger provenance",()=>{
 const r=fresh(),p=r.storeLayout.getFlexibleBackroomPlan()!,candidate={...p,racks:[...p.racks,{id:"warehouse_paid_1",kind:"small40" as const,col:7,row:6,rotation:0 as const}],nextSerial:2};
 const q=r.getFlexibleBackroomQuote(candidate)!;console.log("rack",q.eligible,q.reasons);expect(q.eligible).toBe(true);const wallet=r.economy.getWalletBalanceCents();
 r.commitFlexibleBackroom(candidate);expect(r.economy.getContainerCapacity("warehouse_main")).toBe(200);expect(r.economy.getWalletBalanceCents()).toBe(wallet-1000);
 const s=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(s,cfg).exportSaveSnapshot(save)).toEqual(s);
 expect(r.getFlexibleBackroomQuote({...candidate,racks:candidate.racks.map(f=>f.id==="warehouse_paid_1"?{...f,col:0,row:6}:f)})!.eligible).toBe(false);
 });
});
