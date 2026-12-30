/** 039C2/042 stateless adapter. The caller's single WorkClaims instance is the only owner. */
import { findRestSlotRoute, type BackroomRestValidated, type BackroomRestSlot, type RestRoute } from "../../domain/layout/BackroomRestFacilityPrototype";
import type { StoreAccessPoint } from "../../domain/layout/StoreAccessibility";
import type { EnduranceRestSlotPort, RestSlotEvidence } from "../../domain/employee/EmployeeEndurance";
import type { WorkClaims, WorkClaim } from "../work/WorkClaims";

export interface RestSlotCandidate {readonly slot:BackroomRestSlot;readonly route:RestRoute;readonly estimatedTravelUnitsAtMinSpeed:number}
const resource=(slotId:string)=>"rest:"+slotId;
const isWorker=(id:string)=>id.startsWith("employee_");
function occupied(space:BackroomRestValidated,claims:WorkClaims,id:string):readonly StoreAccessPoint[]{
  return space.restSlots.filter(s=>{const c=claims.resourceClaim(resource(s.slotId));return !!c&&c.actorId!==id;}).map(s=>s.position);
}
/** Read actual committed geometry and shared lease ownership. No state, no automatic rest or transfer. */
export function getAvailableRestCandidates(space:BackroomRestValidated|null,claims:WorkClaims,id:string,feet:StoreAccessPoint,maxTravelUnits=Infinity):readonly RestSlotCandidate[]{
  if(!space||!(maxTravelUnits>=0)||!isWorker(id)||!claims.hasActor(id))return [];
  const active=claims.activeClaim(id);
  if(active&&(active.role!=="rest"||active.phase==="draining"))return [];
  const blocked=occupied(space,claims,id);
  const out=space.restSlots.flatMap(slot=>{
    const owner=claims.resourceClaim(resource(slot.slotId));
    if(owner&&owner.actorId!==id||active&&active.targetId!==slot.slotId)return [];
    const route=findRestSlotRoute(space,feet,slot.slotId,blocked);
    const estimatedTravelUnitsAtMinSpeed=route?Math.ceil(route.lengthPx/36)*14:Infinity;
    return route&&estimatedTravelUnitsAtMinSpeed<=maxTravelUnits?[{slot,route,estimatedTravelUnitsAtMinSpeed}]:[];
  });
  return out.sort((a,b)=>a.route.lengthPx-b.route.lengthPx||b.slot.recoveryUnitsPerMinute-a.slot.recoveryUnitsPerMinute||a.slot.slotId.localeCompare(b.slot.slotId));
}
/** Optional explicit selection; an occupied seat may never be silently substituted. */
export function tryClaimRestCandidate(space:BackroomRestValidated|null,claims:WorkClaims,id:string,feet:StoreAccessPoint,minute:number,slotId?:string,maxTravelUnits=Infinity):
  {readonly claim:WorkClaim;readonly candidate:RestSlotCandidate}|null{
  const candidates=getAvailableRestCandidates(space,claims,id,feet,maxTravelUnits),choice=slotId===undefined?candidates[0]:candidates.find(c=>c.slot.slotId===slotId);
  if(!choice)return null;
  const result=claims.tryClaim(id,{role:"rest",jobKey:resource(choice.slot.slotId),targetId:choice.slot.slotId,availableSinceMinute:minute,deadlineMinute:null},minute);
  return result.ok?{claim:result.claim,candidate:choice}:null;
}
export function getActualRestSlotEvidence(space:BackroomRestValidated|null,claims:WorkClaims,id:string,feet:StoreAccessPoint|null,slotId:string):RestSlotEvidence|null{
  if(!space||!feet||!isWorker(id)||!claims.hasActor(id))return null;
  const slot=space.restSlots.find(s=>s.slotId===slotId),claim=claims.resourceClaim(resource(slotId));
  if(!slot||claim?.actorId!==id||claim.targetId!==slotId||claim.role!=="rest"||claim.phase==="draining")return null;
  const reachable=!!findRestSlotRoute(space,feet,slotId,occupied(space,claims,id));
  return {slotId,claimed:true,reachable,atSlot:reachable&&Math.hypot(feet.x-slot.position.x,feet.y-slot.position.y)<1e-7,recoveryUnitsPerMinute:slot.recoveryUnitsPerMinute};
}
/** Bind existing EmployeeEndurance port to real committed geometry and live worker feet. */
export function createBackroomRestSlotPort(readSpace:()=>BackroomRestValidated|null,claims:WorkClaims,readFeet:(id:string)=>StoreAccessPoint|null):EnduranceRestSlotPort{
  return {getRestSlot:(id,slotId)=>getActualRestSlotEvidence(readSpace(),claims,id,readFeet(id),slotId)};
}
