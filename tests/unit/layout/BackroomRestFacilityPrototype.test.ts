import {describe,it,expect} from "vitest";
import {deriveCrowdShopDefinition} from "../../../assets/scripts/domain/layout/CoarseShopSpace";
import {getBuiltinStoreLayoutDefinition} from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import type {BackroomRack,BackroomZoning} from "../../../assets/scripts/domain/layout/BackroomGeometryPrototype";
import {resolveBackroomRestSpace,findRestSlotRoute,BACKROOM_REST_CATALOG,REST_SLOT_MIN_SPACING,type BackroomRestFacility,type BackroomRestValidated} from "../../../assets/scripts/domain/layout/BackroomRestFacilityPrototype";
import {createStorePlacementGridSpace,placementGridToCanonical} from "../../../assets/scripts/domain/layout/GridSpace";
import {isSegmentClearOfRects} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {buildShopRuntimeRegion} from "../../../assets/scripts/application/layout/StoreRuntimeRegion";
import {sweepPlayerMovement} from "../../../assets/scripts/application/world/PlayerCollision";
import {PRODUCTION_GAME_CONFIG} from "../../fixtures/config/ProductionConfigFixture";
import {createBackroomRestSlotPort,getActualRestSlotEvidence,getAvailableRestCandidates,tryClaimRestCandidate} from "../../../assets/scripts/application/employee/BackroomRestSlotAccess";
import {WorkClaims} from "../../../assets/scripts/application/work/WorkClaims";
import {EmployeeEndurance} from "../../../assets/scripts/domain/employee/EmployeeEndurance";
import type {StoreLayoutSnapshot,StoreModuleRotation} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
const definition=deriveCrowdShopDefinition(getBuiltinStoreLayoutDefinition());
const grid=createStorePlacementGridSpace(definition),zoning:BackroomZoning={boundaryRow:4,doorCol:4,publicUses:[]};
const racks:BackroomRack[]=[{id:"warehouse_base",kind:"base40",col:0,row:6,rotation:0}];
function fixture():StoreLayoutSnapshot {
 const positions:Record<string,{col:number;row:number;rotation:StoreModuleRotation}>={shelf_snacks_main:{col:0,row:0,rotation:270},shelf_daily_main:{col:1,row:2,rotation:0},shelf_stationery_main:{col:4,row:2,rotation:0}};
 return {...definition.defaultLayout,instances:definition.defaultLayout.instances.map(i=>{const a=positions[i.id];return a?{...i,catalogId:i.catalogId+"_small",...placementGridToCanonical(grid,definition,a.col,a.row),rotation:a.rotation}:i;})};
}
const chair:BackroomRestFacility={id:"chair",kind:"rest_chair",col:2,row:6,rotation:0};
const room:BackroomRestFacility={id:"room",kind:"rest_area",col:5,row:6,rotation:0};
const premium:BackroomRestFacility={id:"vip",kind:"rest_premium",col:6,row:5,rotation:90};
function space(facilities:readonly BackroomRestFacility[]):BackroomRestValidated{
 const r=resolveBackroomRestSpace(fixture(),definition,zoning,racks,20,facilities);
 if(!r.ok)console.log("rest-geometry failure",r.issues,facilities);
 expect(r.ok).toBe(true);if(!r.ok)throw Error("invalid fixture");return r;
}
const A="employee_a",B="employee_b";
function entrance(s:BackroomRestValidated){return s.staffRoute.points.find(p=>p.id===s.staffRoute.entrancePointId)!.position;}
describe("C2 real rest space prototype, no formal gameplay integration",()=>{
 it("actual ordinary chair and 2-seat room geometry, spacing and real customer exclusion",()=>{
   const s=space([chair,room]);expect(s.restSlots).toHaveLength(3);
   expect(s.restFacilities.map(f=>[f.instance.id,f.rect.width,f.rect.height,f.slots.length,f.catalog.installCostCents])).toEqual([["chair",80,80,1,1500],["room",160,80,2,3500]]);
   for(const slot of s.restSlots){
     expect(slot.position.y).toBeGreaterThanOrEqual(s.partition.boundaryY);
     const route=findRestSlotRoute(s,entrance(s),slot.slotId)!;expect(route).not.toBeNull();
     expect(route.points.at(-1)).toEqual({x:slot.position.x,y:slot.position.y});
     expect(route.points.every((p,i)=>i===0||isSegmentClearOfRects(route.points[i-1]!,p,s.staffNavigation.blockers,32))).toBe(true);
     expect(route.points.some(p=>p.x>=512&&p.x<=528&&Math.abs(p.y-352)<=8)).toBe(true);
     for(const other of s.restSlots.filter(x=>x!==slot))expect(Math.hypot(slot.position.x-other.position.x,slot.position.y-other.position.y)).toBeGreaterThanOrEqual(REST_SLOT_MIN_SPACING);
   }
   expect(s.customerRoute.points.every(p=>p.position.y<352)).toBe(true);
   expect(s.staffNavigation.blockers).toContainEqual(s.restFacilities[0]!.rect);
   expect(s.warehouse.capacity).toBe(40); // no capacity/stock invented
   console.info("C2 actual geometry",s.restSlots.map(x=>({id:x.slotId,x:x.position.x,y:x.position.y,rate:x.recoveryUnitsPerMinute,pathNodes:x.pathFromEntrance.length})));
   expect(BACKROOM_REST_CATALOG.map(x=>x.recoveryUnitsPerMinute)).toEqual([120,180,220]);
 });
 it("rotated rest room and premium use actual footprint and face points",()=>{
   const s=space([{...room,col:7,row:5,rotation:90}]);
   expect(s.restFacilities[0]!.rect).toMatchObject({width:80,height:160});
   expect(s.restSlots).toHaveLength(2);expect(s.restSlots.every(x=>x.position.x<s.restFacilities[0]!.rect.x)).toBe(true);
   const p=space([premium]);expect(p.restFacilities[0]!.rect).toMatchObject({width:160,height:160});
   expect(p.restSlots).toHaveLength(2);expect(p.restSlots.every(x=>x.recoveryUnitsPerMinute===220)).toBe(true);
 });
 it("rejects front, wall, door, warehouse collision, invalid duplicates and leaves candidate source unchanged",()=>{
   const s=fixture(),before=JSON.stringify(s);
   const invalids:[BackroomRestFacility[],string][]=[
     [[{...chair,col:2,row:2}],"REST_NOT_REAR"],[[{...chair,col:4,row:4}],"REST_DOOR_KEEP_OUT"],
     [[{...chair,col:0,row:6}],"REST_COLLISION"],[[chair,{...chair,col:3}],"INVALID_REST_FACILITY"],
     [[{...chair,col:7,row:6,rotation:270}],"REST_SLOT_UNREACHABLE"],
   ];
   for(const [facilities,code] of invalids)expect(resolveBackroomRestSpace(s,definition,zoning,racks,20,facilities)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code})])});
   expect(JSON.stringify(s)).toBe(before);
 });
 it("shared WorkClaims prevents two employees taking one seat, existing work blocks rest and no extra authority",()=>{
   const s=space([chair,room]),claims=new WorkClaims([A,B,"player"]),feet=entrance(s),a=tryClaimRestCandidate(s,claims,A,feet,1,"chair:slot_1");
   expect(a?.claim).toMatchObject({role:"rest",jobKey:"rest:chair:slot_1",targetId:"chair:slot_1"});
   expect(tryClaimRestCandidate(s,claims,B,feet,1,"chair:slot_1")).toBeNull();
   expect(getAvailableRestCandidates(s,claims,B,feet).some(x=>x.slot.slotId==="chair:slot_1")).toBe(false);
   expect(getAvailableRestCandidates(s,claims,B,feet,0)).toEqual([]);
   const b=tryClaimRestCandidate(s,claims,B,feet,1,"room:slot_1");expect(b?.claim.actorId).toBe(B);
   expect(claims.getClaims()).toHaveLength(2);
   expect(tryClaimRestCandidate(s,claims,A,feet,1,"room:slot_2")).toBeNull();
   expect(tryClaimRestCandidate(s,claims,"player",feet,1)).toBeNull();
   expect(getActualRestSlotEvidence(s,claims,B,feet,"chair:slot_1")).toBeNull();
   expect(claims.release(A,a!.claim.jobKey,2,true)).toBe(true);
   expect(claims.tryClaim(A,{role:"cashier",jobKey:"checkout:shop_main",targetId:"counter",availableSinceMinute:2,deadlineMinute:null},2).ok).toBe(true);
   expect(getAvailableRestCandidates(s,claims,A,feet)).toEqual([]);
 });
 it("real swept travel through doorway, no enhanced recovery until real feet at own slot; removal falls back",()=>{
   const s=space([chair]),claims=new WorkClaims([A,B]);let feet={...entrance(s)},committed:BackroomRestValidated|null=s;
   const a=tryClaimRestCandidate(s,claims,A,feet,0)!;expect(a).not.toBeNull();
   const port=createBackroomRestSlotPort(()=>committed,claims,()=>feet),e=new EmployeeEndurance({employeeId:A,profileRevision:"prototype",capacityUnits:10000,restRecoveryMultiplierBps:10000},0,port,2400);
   expect(e.enterRestAtSafeBoundary(a.candidate.slot.slotId)).toBe(true);expect(e.getView().phase).toBe("to_rest");
   expect(e.arriveAtFacility(a.candidate.slot.slotId)).toBe(false);
   expect(tryClaimRestCandidate(s,claims,B,feet,0)).toBeNull(); // only one seat, occupied
   expect(getActualRestSlotEvidence(s,claims,A,{x:440,y:312},a.candidate.slot.slotId)?.atSlot).toBe(false);
   const region=buildShopRuntimeRegion(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"),fixture(),s.physicalDefinition);
   let minute=0;
   for(const p of a.candidate.route.points.slice(1)){
     const prior=e.getView().staminaUnits;
     const step=sweepPlayerMovement(region,feet,{x:p.x-feet.x,y:p.y-feet.y},1);
     expect(step.blocked).toBe(false);expect(step.position).toEqual(p);feet=step.position;
     e.recordMinute(++minute,[{kind:"rest_travel"}],70);expect(e.getView().staminaUnits).toBe(prior-14);
   }
   expect(port.getRestSlot(A,a.candidate.slot.slotId)?.atSlot).toBe(true);
   expect(e.arriveAtFacility(a.candidate.slot.slotId)).toBe(true);
   const before=e.getView().staminaUnits;e.recordMinute(++minute,[{kind:"idle"}],70);expect(e.getView().staminaUnits).toBe(before+120);
   committed=null;const after=e.getView().staminaUnits;e.recordMinute(++minute,[{kind:"idle"}],70);
   expect(e.getView().phase).toBe("resting_here");expect(e.getView().staminaUnits).toBe(after+80);
   expect(claims.activeClaim(A)?.role).toBe("rest"); // caller, not geometry, owns the release
   expect(claims.release(A,a.claim.jobKey,minute,true)).toBe(true);
 });
 it.each([[room,180],[premium,220]] as const)("actual swept feet to advanced rest slot yield %s recovery only after arrival",(facility,rate)=>{
   const s=space([facility]),claims=new WorkClaims([A]);let feet={...entrance(s)};
   const choice=tryClaimRestCandidate(s,claims,A,feet,0)!;expect(choice).not.toBeNull();
   const port=createBackroomRestSlotPort(()=>s,claims,()=>feet),e=new EmployeeEndurance({employeeId:A,profileRevision:"prototype",capacityUnits:10000,restRecoveryMultiplierBps:10000},0,port,2400);
   e.enterRestAtSafeBoundary(choice.candidate.slot.slotId);expect(e.arriveAtFacility(choice.candidate.slot.slotId)).toBe(false);
   const region=buildShopRuntimeRegion(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"),fixture(),s.physicalDefinition);
   let minute=0;for(const point of choice.candidate.route.points.slice(1)){
     const move=sweepPlayerMovement(region,feet,{x:point.x-feet.x,y:point.y-feet.y},1);expect(move.blocked).toBe(false);feet=move.position;
     e.recordMinute(++minute,[{kind:"rest_travel"}],70);
   }
   expect(e.arriveAtFacility(choice.candidate.slot.slotId)).toBe(true);
   const before=e.getView().staminaUnits;e.recordMinute(++minute,[{kind:"idle"}],70);expect(e.getView().staminaUnits-before).toBe(rate);console.info("C2 actual arrival/recovery",{kind:facility.kind,feet,gain:e.getView().staminaUnits-before});
 });
 it("expanded rear retains actual staff graph, rotated 2x2 premium and distinct seats",()=>{
   const ext={...fixture(),unlockedRegions:["north_bay"]};
   const result=resolveBackroomRestSpace(ext,definition,{...zoning,boundaryRow:5},[{id:"warehouse_base",kind:"base40",col:0,row:7,rotation:0}],20,[{...premium,row:6}]);
   expect(result.ok).toBe(true);if(!result.ok)return;
   expect(result.partition.rearRatio).toBe(3/8);expect(result.restSlots).toHaveLength(2);
   expect(result.restSlots.every(x=>x.position.y>=result.partition.boundaryY)).toBe(true);
   for(const slot of result.restSlots)expect(findRestSlotRoute(result,entrance(result),slot.slotId)).not.toBeNull();
 });
 it("without facilities impossible occupancy or invalid feet gives no candidate and base80 rest",()=>{
   const s=space([]),claims=new WorkClaims([A]);expect(s.restSlots).toEqual([]);expect(getAvailableRestCandidates(s,claims,A,entrance(s))).toEqual([]);
   const c=space([chair]);expect(getAvailableRestCandidates(c,claims,A,{x:440,y:352})).toEqual([]);expect(getAvailableRestCandidates(c,claims,A,{x:480,y:-1})).toEqual([]); // solid partition
   const e=new EmployeeEndurance({employeeId:A,profileRevision:"prototype",capacityUnits:10000,restRecoveryMultiplierBps:10000},0,undefined,2000);
   e.enterRestAtSafeBoundary();e.recordMinute(1,[{kind:"idle"}],70);expect(e.getView()).toMatchObject({phase:"resting_here",staminaUnits:2080});
 });
});
