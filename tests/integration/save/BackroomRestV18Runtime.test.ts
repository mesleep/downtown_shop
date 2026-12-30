import {sweepPlayerMovement} from "../../../assets/scripts/application/world/PlayerCollision";
import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {describe,it,expect} from "vitest";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {BACKROOM_MAIN_KEY,BACKROOM_BACKUP_KEY} from "../../../assets/scripts/domain/layout/BackroomControlledProfile";
import {EQUIPMENT_GROWTH_MAIN_KEY,EQUIPMENT_GROWTH_BACKUP_KEY} from "../../../assets/scripts/domain/shop/CheckoutDeviceCatalog";
import {BACKROOM_REST_MAIN_KEY,BACKROOM_REST_BACKUP_KEY,REST_INSTALL_TARGET} from "../../../assets/scripts/domain/layout/BackroomRestControlledProfile";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {currentAbsMinute, EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v18-rest-test",uiSequences:EMPTY_UI_SEQUENCES};
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1","backroom-layout-v1","backroom-rest-v1");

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
function roundtrip(r:GameRuntime){
 const s=r.exportSaveSnapshot(options),restored=GameRuntime.restoreFromSave(s,config);expect(restored.exportSaveSnapshot(options)).toEqual(s);return restored;
}
describe("actual v18 paid rest chair",()=>{
 it("real closed-shop purchase at actual rear point, real ledger, collision, idempotence and save",()=>{
   let r=fresh(),q=r.getRestChairQuote()!;
   expect(r.exportSaveSnapshot(options).schemaVersion).toBe(18);
   expect(q.installed).toBe(false);expect(r.storeLayout.getBackroomRestSpace()!.restSlots).toEqual([]);
   expect(()=>r.storeLayout.applyControlledRest(r.storeLayout.previewControlledRest(true,0))).toThrow();
   expect(()=>r.purchaseRestChair()).toThrow();expect(r.economy.getRestChairReceipt()).toBeNull();
   expect(()=>r.economy.settleStoreLayout({shopId:r.economy.shopId,shelfSpecs:[],fees:[{targetId:REST_INSTALL_TARGET,amountCents:1500}]},r.session.getTime())).toThrow();
   r.requestShopClosing();expect(r.tryFinishShopClosing()).toBe(true);
   walkTo(r,q.slotPosition!);
   const before=r.economy.getWalletBalanceCents();
   expect(r.getRestChairQuote()!.eligible).toBe(true);
   const receipt=r.purchaseRestChair();
   expect(r.economy.getWalletBalanceCents()).toBe(before-1500);expect(receipt.feeCents).toBe(1500);
   expect(r.storeLayout.getBackroomRestSpace()!.restSlots).toHaveLength(1);
   expect(r.storeLayout.getDefinition().fixedRegions.some(f=>f.id==="controlled_rest_chair")).toBe(true);
   const hit=sweepPlayerMovement(r.navigation.getCurrentRegion(),{x:440,y:472},{x:0,y:80},1);expect(hit.blocked).toBe(true);expect(hit.position.y).toBeLessThan(512);
   expect(r.economy.getContainerCapacity("warehouse_main")).toBe(160);
   expect(r.purchaseRestChair().idempotent).toBe(true);
   expect(r.economy.getLedgerEntries().filter(x=>x.transactionId===receipt.transactionId)).toHaveLength(1);
   r=roundtrip(r);expect(r.getRestChairQuote()!.installed).toBe(true);expect(r.purchaseRestChair().idempotent).toBe(true);
   expect(r.economy.getWalletBalanceCents()).toBe(before-1500);
   const save=r.exportSaveSnapshot(options);const storage=new Map<string,string>(),slot={read:(k:string)=>storage.get(k)??null,write:(k:string,v:string)=>{storage.set(k,v);},remove:(k:string)=>{storage.delete(k);}};
   const v18=new SaveSlotStore(slot,config,{mainKey:BACKROOM_REST_MAIN_KEY,backupKey:BACKROOM_REST_BACKUP_KEY}),v17=new SaveSlotStore(slot,config,{mainKey:BACKROOM_MAIN_KEY,backupKey:BACKROOM_BACKUP_KEY}),v16=new SaveSlotStore(slot,config,{mainKey:EQUIPMENT_GROWTH_MAIN_KEY,backupKey:EQUIPMENT_GROWTH_BACKUP_KEY});
   expect(()=>v17.save(save)).toThrow();expect(()=>v16.save(save)).toThrow();v18.save(save);expect(v18.load().snapshot).toEqual(save);
   expect(()=>GameRuntime.restoreFromSave({...save,backroomRest:{...save.backroomRest,installation:null}},config)).toThrow();
 });
 it("actual employee real work, safe rest request, physical route, saved midtravel and at slot, peer contention",()=>{
   let r=fresh(),q=r.getRestChairQuote()!;r.requestShopClosing();expect(r.tryFinishShopClosing()).toBe(true);walkTo(r,q.slotPosition);r.purchaseRestChair();r.reopenShop();
   const candidates=r.employment!.getCandidates();const a=candidates[0]!,b=candidates[1]!;
   for(const c of [a,b]){expect(r.employeeRoster!.hire(c,c.expectedWageCents)).toBe(true);expect(r.employeeRoster!.setPolicy(c.definition.id,["restock"])).toBe(true);}
   r.economy.purchaseStock({purchaseId:"rest-actual-buy",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:36}]},r.session.getTime());
   for(let i=0;i<100&&!r.economy.exportSnapshot().transactions.some(t=>t.type==="transfer");i++)tick(r);
   expect(r.economy.exportSnapshot().transactions.some(t=>t.type==="transfer")).toBe(true);
   expect(r.employeeRoster!.setResting(a.definition.id,true)).toBe(true);expect(r.employeeRoster!.setResting(b.definition.id,true)).toBe(true);
   let travelled=false,sat=false,savedTravel=false,savedSeat=false,peerHere=false,recovery=false;
   for(let i=0;i<100&&!recovery;i++){
     const previous=new Map([a,b].map(c=>[c.definition.id,r.employment!.getEndurance(c.definition.id)!]));
     tick(r);
     const owners=r.manualWork!.claims.getClaims().filter(c=>c.role==="rest");expect(owners.length).toBeLessThanOrEqual(1);
     for(const c of [a,b]){
       const e=r.employment!.getEndurance(c.definition.id)!,w=r.employeeRoster!.getAutomation(c.definition.id)!.getPresentationState(),p=previous.get(c.definition.id)!;
       if(e.phase==="to_rest"){travelled=true;expect(w.task).toBe("idle");expect(e.staminaUnits).toBeLessThanOrEqual(p.staminaUnits);if(!savedTravel){r=roundtrip(r);savedTravel=true;}}
       if(e.phase==="resting_facility"){sat=true;expect(w.task).toBe("idle");expect(r.checkoutService.getOperatorId()).not.toBe(c.definition.id);expect(w.work!.position).toEqual(q.slotPosition);if(!savedSeat){r=roundtrip(r);savedSeat=true;}if(p.phase==="resting_facility"&&e.staminaUnits>p.staminaUnits){expect(e.staminaUnits-p.staminaUnits).toBe(Math.round(120*(c.enduranceProfile!.restRecoveryMultiplierBps)/10000));recovery=true;}}
       if(e.phase==="resting_here"){peerHere=true;expect(r.manualWork!.claims.activeClaim(c.definition.id)).toBeNull();}
     }
   }
   console.info("actual C2 rest",{travelled,sat,savedTravel,savedSeat,peerHere,recovery});
   expect(travelled&&sat&&savedTravel&&savedSeat&&peerHere&&recovery).toBe(true);
   for(let i=0;i<100&&r.manualWork!.claims.getClaims().some(c=>c.role==="rest");i++)tick(r);
   expect(r.manualWork!.claims.getClaims().some(c=>c.role==="rest")).toBe(false);
   roundtrip(r);
 });
 it("actual spending leaves insufficient funds; failed installation keeps whole snapshot and empty geometry",()=>{
   const r=fresh();r.requestShopClosing();expect(r.tryFinishShopClosing()).toBe(true);walkTo(r,r.getRestChairQuote()!.slotPosition);
   r.economy.purchaseStock({purchaseId:"chair-poor",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_bottled_water",quantity:100}]},r.session.getTime());
   const before=r.exportSaveSnapshot(options);expect(r.economy.getWalletBalanceCents()).toBeLessThan(1500);expect(r.getRestChairQuote()!.eligible).toBe(false);expect(()=>r.purchaseRestChair()).toThrow();
   expect(r.exportSaveSnapshot(options)).toEqual(before);expect(r.storeLayout.getBackroomRestSpace()!.restSlots).toEqual([]);
 });
 it("actual no-chair v18 retains slower fallback; ordinary work and stamina consumed, no ghost facility",()=>{
   let r=fresh();const a=r.employment!.getCandidates()[0]!;expect(r.employeeRoster!.hire(a,a.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.setPolicy(a.definition.id,["restock"])).toBe(true);
   r.economy.purchaseStock({purchaseId:"no-chair-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:24}]},r.session.getTime());
   for(let i=0;i<100&&!r.economy.exportSnapshot().transactions.some(t=>t.type==="transfer");i++)tick(r);
   expect(r.economy.exportSnapshot().transactions.some(t=>t.type==="transfer")).toBe(true);
   expect(r.employeeRoster!.setResting(a.definition.id,true)).toBe(true);
   for(let i=0;i<100&&r.employment!.getEndurance(a.definition.id)!.phase!=="resting_here";i++)tick(r);
   const e=r.employment!.getEndurance(a.definition.id)!;expect(e.phase).toBe("resting_here");expect(e.staminaUnits).toBeLessThan(9920);
   tick(r);expect(r.employment!.getEndurance(a.definition.id)!.staminaUnits-e.staminaUnits).toBe(80);
   expect(r.manualWork!.claims.activeClaim(a.definition.id)).toBeNull();expect(r.storeLayout.getBackroomRestSpace()!.restSlots).toEqual([]);
   roundtrip(r);
 });
 it("ordinary long actual v18 workload can trigger mandatory rest and physically reach paid facility",()=>{
   let r=fresh();r.requestShopClosing();expect(r.tryFinishShopClosing()).toBe(true);walkTo(r,r.getRestChairQuote()!.slotPosition);r.purchaseRestChair();r.reopenShop();
   const a=r.employment!.getCandidates()[0]!,id=a.definition.id;expect(r.employeeRoster!.hire(a,a.expectedWageCents)).toBe(true);expect(r.employeeRoster!.setPolicy(id,["cashier","restock","consultation"])).toBe(true);
   let forced=false,reached=false,min=10000,sales=0,arrivedAt=-1;
   for(let i=0;i<710;i++){
     if(i%35===0){const wallet=r.economy.getWalletBalanceCents(),stock=r.economy.getContainerRecords("warehouse_main").reduce((n,x)=>n+x.quantity,0),q=Math.min(10,Math.floor((wallet-200)/175),Math.floor((160-stock)/2));if(q>0)r.economy.purchaseStock({purchaseId:"rest-long-stock-"+i,shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:q},{itemId:"item_bottled_water",quantity:q}]},r.session.getTime());}
     tick(r);const e=r.employment!.getEndurance(id)!;min=Math.min(min,e.staminaUnits);forced ||= e.forcedRest;
     if(e.forcedRest&&e.phase==="resting_facility"){reached=true;arrivedAt=currentAbsMinute(r);break;}
   }
   sales=r.economy.getLedgerEntries().filter(e=>e.type==="sale").length;
   console.info("v18 ordinary long workload",{min,forced,reached,arrivedAt,sales});
   expect(forced).toBe(true);expect(reached).toBe(true);roundtrip(r);
 },60000);
});
