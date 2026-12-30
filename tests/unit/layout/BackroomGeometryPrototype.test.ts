import {describe,it,expect} from "vitest";
import { deriveCrowdShopDefinition } from "../../../assets/scripts/domain/layout/CoarseShopSpace";
import { getBuiltinStoreLayoutDefinition } from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import { validateBackroomPrototype,deriveBackroomPartition,type BackroomRack,type BackroomZoning } from "../../../assets/scripts/domain/layout/BackroomGeometryPrototype";
import {createStorePlacementGridSpace,placementGridToCanonical} from "../../../assets/scripts/domain/layout/GridSpace";
import {isSegmentClearOfRects} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {buildShopRuntimeRegion} from "../../../assets/scripts/application/layout/StoreRuntimeRegion";
import {sweepPlayerMovement} from "../../../assets/scripts/application/world/PlayerCollision";
import {PRODUCTION_GAME_CONFIG} from "../../fixtures/config/ProductionConfigFixture";
import {findCustomerRoutePath} from "../../../assets/scripts/domain/customer/CustomerRoutes";
import type {StoreLayoutSnapshot,StoreModuleRotation} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
const definition=deriveCrowdShopDefinition(getBuiltinStoreLayoutDefinition());
const grid=createStorePlacementGridSpace(definition);
const zoning:BackroomZoning={boundaryRow:4,doorCol:4,publicUses:[]};
const racks:BackroomRack[]=[{id:"warehouse_base",kind:"base40",col:0,row:6,rotation:0},{id:"warehouse_small",kind:"small40",col:2,row:6,rotation:0},{id:"warehouse_wide",kind:"wide80",col:5,row:6,rotation:0}];
function fixture():StoreLayoutSnapshot {
 const positions:Record<string,{col:number;row:number;rotation:StoreModuleRotation}>={shelf_snacks_main:{col:0,row:0,rotation:270},shelf_daily_main:{col:1,row:2,rotation:0},shelf_stationery_main:{col:4,row:2,rotation:0}};
 return {...definition.defaultLayout,instances:definition.defaultLayout.instances.map(i=>{const a=positions[i.id];return a?{...i,catalogId:i.catalogId+"_small",...placementGridToCanonical(grid,definition,a.col,a.row),rotation:a.rotation}:i;})};
}
describe("042 isolated backroom partition and real route prototype",()=>{
 it("8×7 front4/rear3, 80px door, exact partition and 8×8 candidate ratio",()=>{
  const before=JSON.stringify(definition),r=deriveBackroomPartition(fixture(),definition,zoning);
  expect(r.ok).toBe(true);if(!r.ok)return;
  expect(r.partition).toMatchObject({boundaryY:352,frontCellCount:32,rearCellCount:24,rearRatio:3/7,doorRect:{x:480,y:344,width:80,height:16},doorKeepout:{x:480,y:272,width:80,height:160}});
  expect(r.partition.wallRects).toEqual([{x:160,y:344,width:320,height:16},{x:560,y:344,width:240,height:16}]);
  const ext=deriveBackroomPartition({...fixture(),unlockedRegions:["north_bay"]},definition,{...zoning,boundaryRow:5});
  expect(ext.ok&&ext.partition.rearRatio).toBe(3/8);
  expect(JSON.stringify(definition)).toBe(before);
 });
 it("keeps genuine front shelf/checkout routes; staff reaches racks; capacity and customer exclusion are actual",()=>{
  const s=fixture(),initial=JSON.stringify(s),r=validateBackroomPrototype(s,definition,zoning,racks,100);
  if(!r.ok)console.log("prototype issue",r.issues);
  expect(r.ok).toBe(true);if(!r.ok)return;
  expect(r.warehouse).toMatchObject({capacity:160,currentQuantity:100,free:60});
  expect(r.customerNavigation.reachableCells.every(c=>c.y<r.partition.boundaryY)).toBe(true);
  expect(r.staffNavigation.reachableCells.some(c=>c.y>=r.partition.boundaryY)).toBe(true);
  expect(r.customerRoute.shelfAccessPoints).toHaveLength(3);
  expect(r.staffServicePaths.map(p=>p.serviceId).sort()).toEqual(["checkout","shop_shelf_daily","shop_shelf_snacks","shop_shelf_stationery"]);
  expect(r.customerRoute.queuePointIds).toHaveLength(3);
  expect(r.physicalDefinition.fixedRegions.some(f=>f.id==="prototype_customer_rear_mask")).toBe(false);
  expect(r.customerDefinition.fixedRegions.some(f=>f.id==="prototype_customer_rear_mask")).toBe(true);
  for(const rack of r.warehouse.racks){
   const nodes=rack.path.map(id=>r.staffRoute.points.find(q=>q.id===id)!.position);
   expect(nodes.at(-1)).toEqual({x:rack.reachCell.x,y:rack.reachCell.y});
   expect(nodes.every((v,k)=>k===0||isSegmentClearOfRects(nodes[k-1]!,v,r.staffNavigation.blockers,32))).toBe(true);
   expect(nodes.some(v=>v.x>=480+32&&v.x<=560-32&&Math.abs(v.y-352)<=8)).toBe(true);
  }
  expect(r.customerRoute.points.every(q=>q.position.y<352)).toBe(true);
  const region=buildShopRuntimeRegion(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"),s,r.physicalDefinition);
  // Actual legacy player sweep: this door is open, adjoining partition segment is solid.
  const cross=sweepPlayerMovement(region,{x:520,y:312},{x:0,y:80},1);
  expect(cross.position.y).toBeCloseTo(392);
  const reverse=sweepPlayerMovement(region,cross.position,{x:0,y:-80},1);
  expect(reverse.position.y).toBeCloseTo(312);
  const throughWall=sweepPlayerMovement(region,{x:440,y:312},{x:0,y:80},1);
  expect(throughWall.blocked).toBe(true);expect(throughWall.position.y).toBeLessThan(344);
  expect(region.interactions.find(i=>i.type==="storage")?.position).toEqual(r.warehouse.racks.find(a=>a.kind==="base40")?.access);
  for(const edge of r.customerRoute.edges){const a=r.customerRoute.points.find(q=>q.id===edge.fromId)!.position,b=r.customerRoute.points.find(q=>q.id===edge.toId)!.position;expect(isSegmentClearOfRects(a,b,r.customerNavigation.blockers,8)).toBe(true);}
  for(const id of [...r.customerRoute.queuePointIds,...r.customerRoute.shelfAccessPoints.map(a=>a.pointId),r.customerRoute.exitPointId])expect(findCustomerRoutePath(r.customerRoute,r.customerRoute.entrancePointId,id)).not.toBeNull();
  console.log("backroom real proof",{staff:r.staffNavigation.reachableCells.length,customer:r.customerNavigation.reachableCells.length,racks:r.warehouse.racks.map(x=>[x.id,x.reachCell,x.path.length]),doorCross:cross.position,wallStopped:throughWall.position});
  expect(JSON.stringify(s)).toBe(initial);
  expect(validateBackroomPrototype({...s,instances:s.instances.slice().reverse()},definition,zoning,[...racks].reverse(),100)).toMatchObject({ok:true,warehouse:r.warehouse});
 });
 it("refuses warehouse obstruction or overcapacity and preserves source",()=>{
  const s=fixture(),before=JSON.stringify(s);
  const blocked=validateBackroomPrototype(s,definition,zoning,[...racks,{id:"blocked",kind:"small40",col:4,row:4,rotation:0}],10);
  expect(blocked).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"DOOR_KEEP_OUT"})])});
  // Door keepout is clear, but a continuous row of real rear racks blocks access to the doorside.
  const strip:BackroomRack[]=[{id:"strip_base",kind:"base40",col:0,row:5,rotation:0},{id:"strip_1",kind:"wide80",col:1,row:5,rotation:0},{id:"strip_2",kind:"wide80",col:3,row:5,rotation:180},{id:"strip_3",kind:"wide80",col:5,row:5,rotation:0},{id:"strip_4",kind:"small40",col:7,row:5,rotation:0},{id:"behind",kind:"small40",col:5,row:6,rotation:0}];
  const failedAccess=validateBackroomPrototype(s,definition,zoning,strip,0);
  expect(failedAccess).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"WAREHOUSE_UNREACHABLE",instanceId:"behind"})])});
  if(!failedAccess.ok)console.log("blocked rear",failedAccess.issues);
  const cap=validateBackroomPrototype(s,definition,zoning,racks,161);
  expect(cap).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"WAREHOUSE_CAPACITY_EXCEEDED"})])});
  expect(JSON.stringify(s)).toBe(before);
 });
 it("expanded 8×8 legitimate 5/3 ratio with rotated wide rack and strict actual geometry",()=>{
  const ext={...fixture(),unlockedRegions:["north_bay"]},rw:BackroomRack[]=[{id:"base",kind:"base40",col:0,row:7,rotation:0},{id:"wide",kind:"wide80",col:7,row:6,rotation:90}];
  const r=validateBackroomPrototype(ext,definition,{...zoning,boundaryRow:5},rw,120);if(!r.ok)console.log("expanded issue",r.issues);expect(r.ok).toBe(true);
  if(!r.ok)return;
  expect(r.partition.rearRatio).toBe(3/8);
  expect(r.warehouse).toMatchObject({capacity:120,currentQuantity:120,free:0});
  expect(r.warehouse.racks.find(x=>x.id==="wide")).toMatchObject({rect:{x:720,y:512,width:80,height:160},access:{x:694,y:592}});
  expect(validateBackroomPrototype(fixture(),definition,zoning,rw,0).ok).toBe(false);
 });
 it("strict boundary and public use conflict, no hidden old storage, invalid rack duplicate",()=>{
  expect(deriveBackroomPartition(fixture(),definition,{...zoning,boundaryRow:3}).ok).toBe(false);
  expect(deriveBackroomPartition(fixture(),definition,{...zoning,publicUses:[{col:0,row:6,use:"retail"}]}).ok).toBe(false);
  const wrong=validateBackroomPrototype(fixture(),definition,{...zoning,publicUses:[{col:0,row:0,use:"dining"}]},racks,0);
  expect(wrong).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"PUBLIC_USE_CONFLICT"})])});
  const badQueue=validateBackroomPrototype(fixture(),definition,{...zoning,publicUses:[{col:7,row:0,use:"dining"}]},racks,0);
  expect(badQueue).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"CHECKOUT_SERVICE_USE_CONFLICT"})])});
  const duplicated=validateBackroomPrototype(fixture(),definition,zoning,[...racks,{...racks[1]!,col:3}],0);
  expect(duplicated.ok).toBe(false);
 });
});
