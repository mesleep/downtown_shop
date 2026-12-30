import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute} from "../../fixtures/save/SaveRuntimeFixture";
import {PlayerWorkService,type PlayerWorkClaimPort,type PlayerWorkSpatialPort,type PlayerRestockResult} from "../../../assets/scripts/application/work/PlayerWorkService";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {ShopEconomy} from "../../../assets/scripts/domain/shop/ShopEconomy";
import {resolveStoreShelfSpecs} from "../../../assets/scripts/domain/layout/StoreShelfSpecs";
const W=config.getPrimaryShop().warehouseContainerId,S="shop_shelf_snacks",WATER="item_bottled_water",SNACK="item_spicy_snack";
class Claims implements PlayerWorkClaimPort {
  private leases=new Map<string,{actor:string;job:string}>();
  tryClaim(resource:string,actor:string,job:string):boolean{
    if(this.owns(resource,actor,job))return true;
    if(this.leases.has(resource)||Array.from(this.leases.values()).some(l=>l.actor===actor))return false;
    this.leases.set(resource,{actor,job});return true;
  }
  owns(resource:string,actor:string,job:string):boolean{const l=this.leases.get(resource);return l?.actor===actor&&l.job===job;}
  release(resource:string,actor:string,job:string):void{if(this.owns(resource,actor,job))this.leases.delete(resource);}
}
function fixture(){
 const r=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1");
 const e=r.economy,t=r.session.getTime(),claims=new Claims();
 e.purchaseStock({purchaseId:"player-work-stock",shopId:e.shopId,supplierId:"supplier_market",lines:[{itemId:WATER,quantity:30},{itemId:SNACK,quantity:24}]},t);
 e.setRetailPrice({shopId:e.shopId,itemId:WATER,priceCents:240});
 const spatial:PlayerWorkSpatialPort={getLocation:()=>r.navigation.getLocationSnapshot(),getDefinition:()=>r.storeLayout.getDefinition(),getSnapshot:()=>r.storeLayout.getSnapshot(),isPaused:()=>r.session.isPaused()};
 let w=new PlayerWorkService(e,config,spatial,claims,currentAbsMinute(r));
 const tick=(n=1)=>{let result:PlayerRestockResult|null=null;for(let i=0;i<n;i++){r.session.advanceGameMinutes(1);result=w.advanceTo(currentAbsMinute(r));}return result;};
 const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
 const storage=report.storageReachCell!,shelf=report.shelves.find(x=>x.containerId===S)!.reachCell!;
 // Actual legal walking through WorldNavigation, no direct position setter.
 const walkTo=(goal:StoreAccessPoint)=>{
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
 };
 return {r,e,claims,spatial,get w(){return w;},replace:(newService:PlayerWorkService)=>{w=newService;},tick,walkTo,storage,shelf};
}
function transfer(e:ShopEconomy,id:string,itemId:string,n:number){return e.transferStock({transferId:id,shopId:e.shopId,itemId,quantity:n,fromContainerId:W,toContainerId:S});}
describe("039A0 player actual physical warehouse and shelf work service",()=>{
 it("actual navigation, load2+carry+place2, 12 maximum, duplicate item merge, actual transfer and no price/ledger change",()=>{
   const f=fixture(),w=f.w,e=f.e;
   const initial=e.exportSnapshot();
   expect(w.beginRestock(S,[{itemId:WATER,quantity:12}]).ok).toBe(false);
   f.walkTo(f.storage);expect(w.beginRestock(S,[{itemId:WATER,quantity:5},{itemId:WATER,quantity:6},{itemId:SNACK,quantity:10}])).toEqual({ok:true});
   expect(w.getView().active?.intentLines).toEqual([{itemId:WATER,quantity:11},{itemId:SNACK,quantity:1}]);
   expect(w.movementAllowed()).toBe(false);expect(w.canLeaveStore()).toBe(false);expect(e.exportSnapshot()).toEqual(initial);
   f.tick();expect(w.getView().phase).toBe("loading");expect(e.exportSnapshot()).toEqual(initial);
   f.tick();expect(w.getView().phase).toBe("carrying");expect(w.movementAllowed()).toBe(true);
   expect(w.beginShelving()).toEqual({ok:false,reason:"not_at_shelf"});expect(e.exportSnapshot()).toEqual(initial);
   f.walkTo(f.shelf);expect(w.beginShelving()).toEqual({ok:true});expect(w.movementAllowed()).toBe(false);
   f.tick();expect(e.exportSnapshot()).toEqual(initial);
   const result=f.tick()!;
   expect(result.intendedQuantity).toBe(12);expect(result.restockedQuantity).toBe(12);expect(result.completeIntent).toBe(true);
   expect(e.getInventoryRecord(W,WATER)?.quantity).toBe(19);expect(e.getInventoryRecord(S,WATER)?.quantity).toBe(11);
   expect(e.getInventoryRecord(W,SNACK)?.quantity).toBe(23);expect(e.getInventoryRecord(S,SNACK)?.quantity).toBe(1);
   expect(e.getRetailPrice(WATER)).toBe(240);expect(e.getLedgerEntries()).toEqual(initial.ledger);
   expect(e.exportSnapshot().containers.flatMap(c=>c.records).reduce((n,v)=>n+v.totalCostCents,0)).toBe(initial.containers.flatMap(c=>c.records).reduce((n,v)=>n+v.totalCostCents,0));
   const transactions=e.exportSnapshot().transactions.filter(t=>t.transactionId.startsWith("transfer:player_work_"));
   expect(transactions.map(x=>x.transactionId)).toEqual(["transfer:player_work_1:transfer:0","transfer:player_work_1:transfer:1"]);
   expect(w.getView().phase).toBe("idle");expect(w.canLeaveStore()).toBe(true);expect(w.exportSnapshot().nextRestockSequence).toBe(2);
   const after=e.exportSnapshot();f.tick(5);expect(e.exportSnapshot()).toEqual(after);
   console.info("actual route delivery",f.storage,f.shelf,result.restockedQuantity,result.pricing,transactions.map(x=>x.transactionId));
 });
 it("shared resource/actor claims reject, cancel at each phase releases only own lease, no stock changes",()=>{
   const f=fixture(),e=f.e,w=f.w,initial=e.exportSnapshot();f.walkTo(f.storage);
   expect(f.claims.tryClaim("restock:shop_main","employee","other-job")).toBe(true);expect(w.beginRestock(S,[{itemId:WATER,quantity:4}])).toEqual({ok:false,reason:"resource_busy"});f.claims.release("restock:shop_main","employee","other-job");
   expect(f.claims.tryClaim("cashier:shop_main","player","other-service")).toBe(true);expect(w.beginRestock(S,[{itemId:WATER,quantity:4}])).toEqual({ok:false,reason:"resource_busy"});f.claims.release("cashier:shop_main","player","other-service");
   expect(w.beginRestock(S,[{itemId:WATER,quantity:4}]).ok).toBe(true);expect(w.cancel()).toBe(true);expect(f.claims.owns("restock:shop_main","player","player_work_1")).toBe(false);
   expect(w.beginRestock(S,[{itemId:WATER,quantity:4}]).ok).toBe(true);f.tick(2);expect(w.cancel()).toBe(true);
   expect(w.beginRestock(S,[{itemId:WATER,quantity:4}]).ok).toBe(true);f.tick(2);f.walkTo(f.shelf);expect(w.beginShelving().ok).toBe(true);f.tick();expect(w.cancel()).toBe(true);
   expect(e.exportSnapshot()).toEqual(initial);expect(w.exportSnapshot().nextRestockSequence).toBe(4);expect(w.canLeaveStore()).toBe(true);expect(w.cancel()).toBe(false);
 });
 it("real vacancy race clamps original manual intent and reports partial/empty, no silent item substitution",()=>{
   const f=fixture(),e=f.e,w=f.w;f.walkTo(f.storage);
   // First leave ten empty slots; a legal old-path transaction fills three more while player carries.
   transfer(e,"rack-prefill-a",WATER,22);transfer(e,"rack-prefill-b",SNACK,8);
   expect(w.beginRestock(S,[{itemId:SNACK,quantity:12}]).ok).toBe(true);f.tick(2);
   transfer(e,"other-legacy",SNACK,3);
   f.walkTo(f.shelf);expect(w.beginShelving().ok).toBe(true);f.tick();const result=f.tick()!;
   expect(result.intendedQuantity).toBe(10);expect(result.revalidatedQuantity).toBe(7);expect(result.restockedQuantity).toBe(7);expect(result.unfulfilledQuantity).toBe(3);expect(result.completeIntent).toBe(false);
   expect(e.getContainerRecords(S).reduce((n,r)=>n+r.quantity,0)).toBe(e.getContainerCapacity(S));
   expect(e.getRetailPrice(WATER)).toBe(240);
   f.walkTo(f.storage);expect(w.beginRestock(S,[{itemId:WATER,quantity:1}])).toEqual({ok:false,reason:"no_stock_or_capacity"});
 });
 it("actual carrying/shelving restore, strict lease/job/transaction/position rejection, no double stock",()=>{
   const f=fixture(),e=f.e;f.walkTo(f.storage);expect(f.w.beginRestock(S,[{itemId:WATER,quantity:6}]).ok).toBe(true);f.tick(2);
   const carrying=f.w.exportSnapshot();
   for(const mutate of [(s:any)=>s.nextRestockSequence=1,(s:any)=>s.active.intentLines[0].quantity=13,(s:any)=>s.active.jobId="foreign",(s:any)=>s.active.layoutStamp="forged",(s:any)=>s.remainingMinutes=3]){const bad=JSON.parse(JSON.stringify(carrying));mutate(bad);expect(()=>new PlayerWorkService(e,config,f.spatial,new Claims(),carrying.lastProcessedMinute).restoreSnapshot(bad)).toThrow();}
   const resumed=new PlayerWorkService(e,config,f.spatial,f.claims,currentAbsMinute(f.r));resumed.restoreSnapshot(carrying,true);expect(resumed.exportSnapshot()).toEqual(carrying);f.replace(resumed);
   const noOwnership=new PlayerWorkService(e,config,f.spatial,new Claims(),currentAbsMinute(f.r));expect(()=>noOwnership.restoreSnapshot(carrying,true)).toThrow("lease");
   f.walkTo(f.shelf);expect(f.w.beginShelving().ok).toBe(true);f.tick();
   const snapshot=f.w.exportSnapshot(),clone=ShopEconomy.restore(e.exportSnapshot(),config,resolveStoreShelfSpecs(f.r.storeLayout.getSnapshot(),f.r.storeLayout.getDefinition())),claims=new Claims();
   const restored=new PlayerWorkService(clone,config,f.spatial,claims,snapshot.lastProcessedMinute);restored.restoreSnapshot(snapshot);expect(restored.exportSnapshot()).toEqual(snapshot);
   const before=clone.exportSnapshot();expect(clone.getInventoryRecord(S,WATER)).toBeNull();
   f.tick();const result=restored.advanceTo(snapshot.lastProcessedMinute+1)!;expect(result.restockedQuantity).toBe(6);expect(clone.getInventoryRecord(S,WATER)?.quantity).toBe(6);expect(clone.exportSnapshot()).toEqual(e.exportSnapshot());
   const after=restored.exportSnapshot(),same=new PlayerWorkService(clone,config,f.spatial,new Claims(),after.lastProcessedMinute);
   expect(()=>same.restoreSnapshot(snapshot)).toThrow();expect(clone.exportSnapshot()).not.toEqual(before);

   restored.advanceTo(snapshot.lastProcessedMinute+10);expect(clone.getInventoryRecord(S,WATER)?.quantity).toBe(6);
 });
 it("paused, foreign store, obstructed position and mismatched target reject without transfer",()=>{
   const f=fixture(),initial=f.e.exportSnapshot();f.walkTo(f.storage);
   let loc=f.spatial.getLocation(),paused=true;
   const spatial:PlayerWorkSpatialPort={...f.spatial,getLocation:()=>loc,isPaused:()=>paused};
   const w=new PlayerWorkService(f.e,config,spatial,new Claims(),currentAbsMinute(f.r));
   expect(w.beginRestock(S,[{itemId:WATER,quantity:4}])).toEqual({ok:false,reason:"paused"});
   expect(()=>w.advanceTo(w.getCurrentMinute()+1)).toThrow("PAUSED_CLOCK");paused=false;
   loc={regionId:"scene_market",position:loc.position};expect(w.beginRestock(S,[{itemId:WATER,quantity:4}])).toEqual({ok:false,reason:"not_in_shop"});
   loc={regionId:"scene_shop",position:{x:240,y:150}};expect(w.beginRestock(S,[{itemId:WATER,quantity:4}])).toEqual({ok:false,reason:"invalid_position"});
   loc=f.spatial.getLocation();expect(w.beginRestock("fake_shelf",[{itemId:WATER,quantity:4}])).toEqual({ok:false,reason:"invalid_shelf"});
   expect(w.beginRestock(S,[{itemId:"bad",quantity:2}])).toEqual({ok:false,reason:"invalid_item"});expect(f.e.exportSnapshot()).toEqual(initial);
 });

 it("default real keep planner, empty completion at full rack and lease loss do not invent transfers",()=>{
   const f=fixture(),w=f.w,e=f.e;
   const option=w.getAvailablePlans().find(o=>o.quantity>0)!;expect(option).toBeDefined();expect(option.quantity).toBeLessThanOrEqual(12);
   f.walkTo(f.storage);expect(w.beginRestock(option.shelfContainerId).ok).toBe(true);expect(w.getView().active?.planKind).toBe("automatic");expect(w.getView().active?.intentLines).toEqual(option.lines);
   f.tick(2);
   // If another owner revokes our lease, service cancels safely and must not release the new owner.
   f.claims.release("restock:shop_main","player","player_work_1");expect(f.claims.tryClaim("restock:shop_main","employee","replacement")).toBe(true);
   f.tick();expect(w.getView().phase).toBe("idle");expect(w.getView().blockedReason).toBe("claim_lost");expect(f.claims.owns("restock:shop_main","employee","replacement")).toBe(true);
   expect(e.exportSnapshot().transactions.filter(x=>x.transactionId.startsWith("transfer:player_work_"))).toHaveLength(0);
   f.claims.release("restock:shop_main","employee","replacement");
   expect(w.beginRestock(S,[{itemId:WATER,quantity:12}]).ok).toBe(true);f.tick(2);
   transfer(e,"external-full-1",WATER,30);transfer(e,"external-full-2",SNACK,10);
   f.walkTo(f.shelf);expect(w.beginShelving().ok).toBe(true);const before=e.exportSnapshot();const result=f.tick(2)!;
   expect(result.restockedQuantity).toBe(0);expect(result.intendedQuantity).toBe(12);expect(result.completeIntent).toBe(false);expect(result.unfulfilledQuantity).toBe(12);expect(w.getView().blockedReason).toBe("no_stock_or_capacity");expect(e.exportSnapshot()).toEqual(before);
 });
 it("actual position gate rejects stale loading restore; leaving loading or shelving point cannot remotely transfer",()=>{
   const f=fixture(),w=f.w,e=f.e;f.walkTo(f.storage);expect(w.beginRestock(S,[{itemId:WATER,quantity:4}]).ok).toBe(true);
   const loading=w.exportSnapshot(),initial=e.exportSnapshot();
   // Explicitly emulate a future UI failing its movement gate; backend still rejects.
   f.walkTo(f.shelf);
   const restore=new PlayerWorkService(e,config,f.spatial,new Claims(),loading.lastProcessedMinute);
   expect(()=>restore.restoreSnapshot(loading)).toThrow("location");
   f.tick();expect(w.getView().phase).toBe("idle");expect(w.getView().blockedReason).toBe("not_at_warehouse");expect(e.exportSnapshot()).toEqual(initial);
   f.walkTo(f.storage);expect(w.beginRestock(S,[{itemId:WATER,quantity:4}]).ok).toBe(true);f.tick(2);f.walkTo(f.shelf);expect(w.beginShelving().ok).toBe(true);
   f.walkTo(f.storage);f.tick();expect(w.getView().phase).toBe("carrying");expect(w.getView().blockedReason).toBe("not_at_shelf");expect(w.getView().remainingMinutes).toBe(0);expect(e.exportSnapshot()).toEqual(initial);
   expect(w.cancel()).toBe(true);
 });

 it("actual committed rack configuration changed mid-carry is a safe cancellation",()=>{
   const f=fixture(),e=f.e,w=f.w;f.walkTo(f.storage);expect(w.beginRestock(S,[{itemId:WATER,quantity:4}]).ok).toBe(true);f.tick(2);
   const before=e.getWarehouseTotalQuantity();
   f.r.storeLayout.startDraft();expect(f.r.storeLayout.moveDraftModule("shelf_daily_main",30,12).ok).toBe(true);
   expect(f.r.commitStoreLayoutDraft().ok).toBe(true);f.r.reconcileStoreLayoutAfterCommit();
   f.tick();expect(w.getView().phase).toBe("idle");expect(w.getView().blockedReason).toBe("layout_changed");
   expect(e.getWarehouseTotalQuantity()).toBe(before);expect(e.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:player_work_"))).toBe(false);
 });
});
