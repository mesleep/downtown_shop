import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute, EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {SaveSlotStore,DEFAULT_SAVE_MAIN_KEY,DEFAULT_SAVE_BACKUP_KEY} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {MANUAL_WORK_MAIN_KEY,MANUAL_WORK_BACKUP_KEY} from "../../../assets/scripts/application/work/ManualWorkRuntime";
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v12-manual-test",uiSequences:EMPTY_UI_SEQUENCES};
const fresh=(manual=true)=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1",manual?"manual-work-v1":undefined);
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
function stock(r:GameRuntime){r.economy.purchaseStock({purchaseId:"manual-v12-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:WATER,quantity:30},{itemId:"item_spicy_snack",quantity:24}]},r.session.getTime());}
function restore(r:GameRuntime){const s=r.exportSaveSnapshot(options);const a=GameRuntime.restoreFromSave(s,config);expect(a.exportSaveSnapshot(options)).toEqual(s);return a;}
describe("TASK-039A0 v12 real manual work graph",()=>{
 it("actual movement, player/second employee shared lease, all phases restore, real checkout drains and next haul",async()=>{
   let r=fresh(),p=spots(r);
   const primary=r.employeeAutomation.definition.id;
   expect(r.employeeRoster!.assign(primary,"idle")).toBe(true);
   stock(r);
   expect(r.manualWork!.enterCheckout()).toBe(false);
   expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:12}]).ok).toBe(false);
   walkTo(r,p.storage);
   const wallet=r.economy.getWalletBalanceCents(),before=r.economy.exportSnapshot();
   expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:12}]).ok).toBe(true);
   const candidate=r.employment!.getCandidates().find(c=>c.definition.id!==primary)!;
   expect(r.employeeRoster!.hire(candidate,candidate.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.assign(candidate.definition.id,"restock")).toBe(true);
   expect(r.employeeRoster!.getAutomations()).toHaveLength(2);
   const position=r.navigation.getLocationSnapshot().position;
   expect(r.navigation.movePlayer({x:1,y:0},1).movedDistance).toBe(0);
   expect(r.navigation.getLocationSnapshot().position).toEqual(position);
   await expect(r.navigation.transitionToExit("any", {loadScene:async()=>{throw Error("must not load");}})).rejects.toThrow("Finish or cancel");
   expect(()=>r.economy.transferStock({transferId:"ui_auto_restock_1:transfer:0",shopId:r.economy.shopId,itemId:WATER,fromContainerId:W,toContainerId:S,quantity:1})).toThrow("实际搬运");
   expect(r.economy.exportSnapshot()).toEqual(before);
   tick(r,1);r=restore(r);
   expect(r.manualWork!.playerWork.getView().phase).toBe("loading");
   tick(r,1);r=restore(r);
   expect(r.manualWork!.playerWork.getView().phase).toBe("carrying");
   expect(r.manualWork!.claims.activeClaim(candidate.definition.id)).toBeNull();
   expect(r.manualWork!.beginShelving().ok).toBe(false);
   walkTo(r,p.shelf);
   expect(r.manualWork!.beginShelving().ok).toBe(true);
   tick(r,1);r=restore(r);
   expect(r.manualWork!.playerWork.getView().phase).toBe("shelving");
   tick(r,1);
   expect(r.economy.getInventoryRecord(S,WATER)?.quantity).toBe(12);
   expect(r.economy.getInventoryRecord(W,WATER)?.quantity).toBe(18);
   expect(r.economy.getWalletBalanceCents()).toBe(wallet);
   expect(r.manualWork!.playerWork.getView().phase).toBe("idle");
   expect(r.manualWork!.claims.resourceClaim("restock:shop_main")?.actorId).toBe(candidate.definition.id);
   r=restore(r);
   walkTo(r,p.storage);
   expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:2}])).toEqual({ok:false,reason:"resource_busy"});
   expect(r.employeeRoster!.assign(candidate.definition.id,"idle")).toBe(true);
   expect(r.manualWork!.claims.resourceClaim("restock:shop_main")).toBeNull();
   walkTo(r,p.checkout);
   expect(r.manualWork!.enterCheckout()).toBe(true);
   expect(r.employeeRoster!.assign(primary,"cashier")).toBe(true);
   expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:1}])).toEqual({ok:false,reason:"checkout_busy"});
   for(let i=0;i<250&&!r.checkoutService.getActive();i++)tick(r,1);
   const first=r.checkoutService.getActive();expect(first).not.toBeNull();
   const balance=r.economy.getWalletBalanceCents();
   expect(r.checkoutService.requestReleaseAfterCurrent(candidate.definition.id)).toBe(false);
   expect(r.manualWork!.requestCheckoutRelease()).toBe(true);
   expect(r.navigation.movePlayer({x:1,y:0},1).movedDistance).toBe(0);
   while(currentAbsMinute(r)<first!.completesAtMinute)tick(r,1);
   expect(r.checkoutService.getOperatorId()).toBeNull();
   expect(r.economy.getWalletBalanceCents()).toBe(balance+first!.totalCents);
   expect(r.economy.getLedgerEntries().filter(e=>e.transactionId==="sale:"+first!.orderId)).toHaveLength(1);
   expect(r.manualWork!.enterCheckout()).toBe(false);
   r=restore(r);
   for(let i=0;i<100&&r.checkoutService.getOperatorId()!==primary;i++)tick(r,1);
   expect(r.checkoutService.getOperatorId()).toBe(primary);
   expect(r.manualWork!.enterCheckout()).toBe(false);
   expect(r.manualWork!.cancelCheckout()).toBe(false);
   walkTo(r,p.storage);expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:2}]).ok).toBe(true);
   expect(r.manualWork!.cancelRestock()).toBe(true);
   expect(r.manualWork!.claims.getClaims()).toHaveLength(0);
   expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:2}]).ok).toBe(true);
   tick(r,2);walkTo(r,p.shelf);expect(r.manualWork!.beginShelving().ok).toBe(true);tick(r,2);
   expect(r.economy.exportSnapshot().transactions.filter(t=>t.transactionId.startsWith("transfer:player_work_"))).toHaveLength(2);
   r=restore(r);
 });
 it("actual employee trip excludes player and settles physical transfers; direct fake IDs and time reject",()=>{
   let r=fresh(),p=spots(r);stock(r);
   const primary=r.employeeAutomation.definition.id;
   expect(r.employeeRoster!.assign(primary,"idle")).toBe(true);
   const helper=r.employment!.getCandidates().find(c=>c.definition.id!==primary)!;
   expect(r.employeeRoster!.hire(helper,helper.expectedWageCents)).toBe(true);
   expect(r.employeeRoster!.assign(helper.definition.id,"restock")).toBe(true);
   tick(r,1);
   expect(r.manualWork!.claims.resourceClaim("restock:shop_main")?.actorId).toBe(helper.definition.id);
   walkTo(r,p.storage);
   expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:2}])).toEqual({ok:false,reason:"resource_busy"});
   expect(()=>r.economy.transferStock({transferId:"employee_"+helper.definition.id+"_1:transfer:0",shopId:r.economy.shopId,itemId:WATER,fromContainerId:W,toContainerId:S,quantity:1})).toThrow();
   r=restore(r);
   for(let i=0;i<120&&!r.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:employee_"+helper.definition.id));i++)tick(r,1);
   const transfers=r.economy.exportSnapshot().transactions.filter(t=>t.transactionId.startsWith("transfer:employee_"+helper.definition.id));
   expect(transfers.length).toBeGreaterThan(0);
   expect(r.economy.getInventoryRecord(W,WATER)?.quantity??0).toBeLessThan(30);
   expect(r.checkoutService.enterStation(currentAbsMinute(r)+100,"player")).toBe(false);
   r=restore(r);
 });
 it("v12 strict sections/placement and isolated save key; old v11 graph and slot untouched",()=>{
   let r=fresh(),p=spots(r);stock(r);walkTo(r,p.storage);
   expect(r.manualWork!.beginRestock(S,[{itemId:WATER,quantity:4}]).ok).toBe(true);
   const s=r.exportSaveSnapshot(options);expect(s.schemaVersion).toBe(12);
   for(const patch of [{schemaVersion:11},{playerWork:undefined},{workClaims:{schemaVersion:1,claims:[]}},
     {navigation:{...s.navigation,position:{x:480,y:64}}},{playerWork:{...s.playerWork,lastProcessedMinute:0}}]){
     expect(()=>GameRuntime.restoreFromSave(JSON.parse(JSON.stringify({...s,...patch})),config)).toThrow();
   }
   expect(r.exportSaveSnapshot(options)).toEqual(s);
   const v11=fresh(false).exportSaveSnapshot(options);expect(v11.schemaVersion).toBe(11);expect(v11).not.toHaveProperty("playerWork");
   const records=new Map<string,string>();
   const storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v);},remove:(k:string)=>{records.delete(k);}};
   const old=new SaveSlotStore(storage,config),manual=new SaveSlotStore(storage,config,{mainKey:MANUAL_WORK_MAIN_KEY,backupKey:MANUAL_WORK_BACKUP_KEY});
   old.save(v11);const oldRaw=records.get(DEFAULT_SAVE_MAIN_KEY);
   expect(()=>old.save(s)).toThrow();expect(()=>manual.save(v11)).toThrow();
   manual.save(s);expect(records.get(DEFAULT_SAVE_MAIN_KEY)).toBe(oldRaw);expect(records.get(DEFAULT_SAVE_BACKUP_KEY)).toBeUndefined();
   expect(manual.load().snapshot.schemaVersion).toBe(12);expect(old.load().snapshot.schemaVersion).toBe(11);
 });
});
