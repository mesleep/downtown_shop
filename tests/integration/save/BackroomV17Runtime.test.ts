import {SaveSlotStore} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import {describe,it,expect} from "vitest";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {BACKROOM_MARKER,BACKROOM_MAIN_KEY,BACKROOM_BACKUP_KEY} from "../../../assets/scripts/domain/layout/BackroomControlledProfile";
import {EQUIPMENT_GROWTH_MAIN_KEY,EQUIPMENT_GROWTH_BACKUP_KEY} from "../../../assets/scripts/domain/shop/CheckoutDeviceCatalog";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {currentAbsMinute, EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects,type StoreAccessCell,type StoreAccessPoint} from "../../../assets/scripts/domain/layout/StoreAccessibility";
const options={savedAt:"2026-12-30T09:00:00.000Z",saveId:"v17-backroom-test",uiSequences:EMPTY_UI_SEQUENCES};
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1","backroom-layout-v1");
const WATER="item_bottled_water",S="shop_shelf_snacks";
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
function roundtrip(r:GameRuntime){
 const s=r.exportSaveSnapshot(options),restored=GameRuntime.restoreFromSave(s,config);expect(restored.exportSaveSnapshot(options)).toEqual(s);return restored;
}
describe("042 controlled backroom v17 actual runtime",()=>{
 it("separate explicit v17 and legacy v16 preserve versions/capacity, strict marker",()=>{
  const r=fresh(),s=r.exportSaveSnapshot(options);
  expect(s.schemaVersion).toBe(17);expect(s.backroom).toEqual(BACKROOM_MARKER);
  expect(r.economy.getContainerCapacity("warehouse_main")).toBe(160);
  expect(r.config.getGrowthRules().rules.every(x=>x.warehouseCapacityBonus===0)).toBe(true);
  expect(s.layout.instances.filter(x=>x.kind==="shelf")).toHaveLength(3);
  expect(r.customerSimulation.getRoute().points.every(x=>x.position.y<352)).toBe(true);
  expect(r.customerSimulation.getRoute().queuePointIds).toHaveLength(3);
  expect(r.customerSimulation.getRoute().shelfAccessPoints).toHaveLength(3);
  expect(r.storeLayout.getDefinition().fixedRegions.find(x=>x.kind==="storage")!.accessPoint!.y).toBeGreaterThan(352);
  expect(BACKROOM_MAIN_KEY).not.toBe(EQUIPMENT_GROWTH_MAIN_KEY);expect(BACKROOM_BACKUP_KEY).not.toBe(EQUIPMENT_GROWTH_BACKUP_KEY);
  roundtrip(r);
  for(const bad of [{...s,schemaVersion:16},{...s,backroom:undefined},{...s,backroom:{...s.backroom,zoning:{...s.backroom!.zoning,doorCol:3}}},{...s,layout:{...s.layout,unlockedRegions:["north_bay"]}}]){
    expect(()=>GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(bad)),config)).toThrow();
  }
  const old=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1");
  const oldSave=old.exportSaveSnapshot(options);expect(oldSave.schemaVersion).toBe(16);expect(oldSave.backroom).toBeUndefined();
  expect(old.economy.getContainerCapacity("warehouse_main")).toBe(200);
  expect(old.storeLayout.getDefinition().fixedRegions.some(x=>x.id==="storage_rack")).toBe(true);
  roundtrip(old);expect(config.getPrimaryShop().warehouseCapacity).toBe(200);
  const records=new Map<string,string>(),storage={read:(k:string)=>records.get(k)??null,write:(k:string,v:string)=>{records.set(k,v);},remove:(k:string)=>{records.delete(k);}};
  const v16=new SaveSlotStore(storage,config,{mainKey:EQUIPMENT_GROWTH_MAIN_KEY,backupKey:EQUIPMENT_GROWTH_BACKUP_KEY}),v17=new SaveSlotStore(storage,config,{mainKey:BACKROOM_MAIN_KEY,backupKey:BACKROOM_BACKUP_KEY});
  v16.save(oldSave);const oldRaw=records.get(EQUIPMENT_GROWTH_MAIN_KEY);expect(()=>v16.save(s)).toThrow();expect(()=>v17.save(oldSave)).toThrow();v17.save(s);expect(v17.load().snapshot).toEqual(s);expect(records.get(EQUIPMENT_GROWTH_MAIN_KEY)).toBe(oldRaw);
  expect(()=>new SaveSlotStore(storage,config,{mainKey:BACKROOM_MAIN_KEY,backupKey:EQUIPMENT_GROWTH_BACKUP_KEY})).toThrow();
 });
 it("real actual player walk through door, warehouse loading/carry save, actual four-item transfer at front rack, customer feet never rear",()=>{
  let r=fresh();let {storage,shelf}=spots(r);
  r.economy.purchaseStock({purchaseId:"v17-real-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:4}]},r.session.getTime());
  const ledgerBefore=r.economy.getLedgerEntries();
  expect(r.manualWork!.beginRestock(S,[{itemId:"item_spicy_snack",quantity:4}]).ok).toBe(false);
  walkTo(r,storage);expect(r.navigation.getLocationSnapshot().position.y).toBeGreaterThan(352);
  expect(r.manualWork!.beginRestock(S,[{itemId:"item_spicy_snack",quantity:4}]).ok).toBe(true);tick(r,2);
  expect(r.manualWork!.playerWork.getView().phase).toBe("carrying");expect(r.economy.getWarehouseTotalQuantity()).toBe(4);
  r=roundtrip(r);
  ({shelf}=spots(r));walkTo(r,shelf);expect(r.navigation.getLocationSnapshot().position.y).toBeLessThan(352);
  expect(r.manualWork!.beginShelving().ok).toBe(true);tick(r,2);
  expect(r.economy.getWarehouseTotalQuantity()).toBe(0);expect(r.economy.getInventoryRecord(S,"item_spicy_snack")?.quantity).toBe(4);
  expect(r.economy.getLedgerEntries()).toEqual(ledgerBefore);
  expect(r.economy.exportSnapshot().transactions.filter(t=>t.type==="transfer")).toHaveLength(1);
  walkTo(r,spots(r).checkout);expect(r.manualWork!.enterCheckout()).toBe(true);
  let peak=0;for(let i=0;i<400;i++){tick(r);const active=r.customerSimulation.getActiveCustomers();peak=Math.max(peak,active.length);
   for(const c of active)expect(r.customerSimulation.getCustomerLocation(c.id)!.y).toBeLessThan(352);
  }expect(peak).toBeGreaterThan(0);
  expect(r.economy.getCompletedSales()).toBeGreaterThan(0);
  expect(r.economy.getLedgerEntries().filter(e=>e.type==="sale")).toHaveLength(r.economy.getCompletedSales());
  roundtrip(r);
  console.log("v17 actual work",storage,shelf,r.economy.getWarehouseTotalQuantity(),r.customerSimulation.getOperatingStatistics());
 });
 it("true warehouse capacity oversize purchase and modified floor refusal leaves data intact",()=>{
  const r=fresh(),before=r.economy.exportSnapshot();
  expect(()=>r.economy.purchaseStock({purchaseId:"oversize",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:"item_spicy_snack",quantity:161}]},r.session.getTime())).toThrow(/仓库容量不足/);
  expect(r.economy.exportSnapshot()).toEqual(before);
  r.storeLayout.startDraft();const original=r.storeLayout.getSnapshot();const move=r.storeLayout.unlockExtension("north_bay");
  if(move.ok)expect(r.commitStoreLayoutDraft().ok).toBe(false);
  expect(r.storeLayout.getSnapshot()).toEqual(original);expect(r.economy.exportSnapshot()).toEqual(before);
  r.storeLayout.cancelDraft();roundtrip(r);
 });
 it("real employee hire and actual warehouse route, identity, save and stock transfer",()=>{
  let r=fresh();
  r.economy.purchaseStock({purchaseId:"v17-employee-stock",shopId:r.economy.shopId,supplierId:"supplier_market",lines:[{itemId:WATER,quantity:6}]},r.session.getTime());
  const worker=r.employment!.getCandidates()[0]!;expect(r.employeeRoster!.hire(worker,worker.expectedWageCents)).toBe(true);
  expect(r.employeeRoster!.assign(worker.definition.id,"restock")).toBe(true);
  let rear=false,carried=false,restored=false;
  for(let i=0;i<200;i++){tick(r,1);
   const a=r.getEmployeeAutomations()[0]!.getPresentationState().work;
   if(a&&a.position.y>352)rear=true;
   if(a?.phase==="to_shelf"){carried=true;if(!restored){r=roundtrip(r);restored=true;}}
   if(r.economy.getWarehouseTotalQuantity()===0)break;
  }
  expect(rear).toBe(true);expect(carried).toBe(true);expect(restored).toBe(true);
  expect(r.economy.getWarehouseTotalQuantity()).toBe(0);
  expect(r.economy.getTotalShelfQuantity()).toBe(6);
  roundtrip(r);
 });
});
