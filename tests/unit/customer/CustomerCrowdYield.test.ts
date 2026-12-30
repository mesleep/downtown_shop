import {describe,it,expect} from "vitest";
import {advanceCrowdJourney,crowdSegmentClear,CUSTOMER_CROWD_DIAMETER} from "../../../assets/scripts/domain/customer/CustomerCrowdMovement";
import {sampleJourneyPosition,validateCustomerJourney,type CustomerJourneyState} from "../../../assets/scripts/domain/customer/CustomerMovement";
import type {CustomerRouteDefinition} from "../../../assets/scripts/domain/customer/CustomerRoutes";
const ids=Array.from({length:9},(_,i)=>`n${i}`);
const route:CustomerRouteDefinition={shopId:"test",regionId:"test",entrancePointId:"n0",exitPointId:"n8",queuePointIds:[],waitingPointIds:[],shelfAccessPoints:[],points:ids.map((id,i)=>({id,position:{x:200,y:424+i*16}})),edges:ids.slice(1).map((id,i)=>({fromId:ids[i]!,toId:id}))};
const a:CustomerJourneyState={path:ids.slice().reverse(),targetIndex:2,segmentProgress:.5}; // 520→504, y512
const b:CustomerJourneyState={path:ids,targetIndex:3,segmentProgress:.5}; // 472→488,y480
const pos=(j:CustomerJourneyState)=>sampleJourneyPosition(route,j);
describe("v11 real H5 half-edge head-on queue reproduction",()=>{
 it("exact old loop and fixed real retreat, prefix/target preserved",()=>{
   expect(pos(a)).toEqual({x:200,y:512});expect(pos(b)).toEqual({x:200,y:480});
   const old=advanceCrowdJourney(route,a,[pos(b)]);
   expect(pos(old.journey)).toEqual(pos(a)); // old v9/10 semantics preserved
   const retreat=advanceCrowdJourney(route,b,[pos(a)],true,()=>true);
   expect(retreat.blocked).toBe(true);expect(pos(retreat.journey)).toEqual({x:200,y:472});
   expect(retreat.journey.path).toEqual(b.path);expect(retreat.journey.targetIndex).toBe(3);expect(retreat.journey.segmentProgress).toBe(0);
   expect(retreat.trace).toEqual([pos(b),{x:200,y:472}]);expect(validateCustomerJourney(route,retreat.journey)).toEqual(retreat.journey);
 });
 it("stable priority yields on repeated ticks; no same-half-grid livelock or actor overlap",()=>{
   let leader=a,yielder=b;const seen:number[]=[];
   for(let t=792;t<798;t++){
     const high=advanceCrowdJourney(route,leader,[pos(yielder)],true,()=>false);leader=high.journey;
     const low=advanceCrowdJourney(route,yielder,[pos(leader),...high.trace.slice(0,-1)],true,()=>true);yielder=low.journey;
     const lp=pos(leader),yp=pos(yielder);expect(Math.hypot(lp.x-yp.x,lp.y-yp.y)).toBeGreaterThanOrEqual(CUSTOMER_CROWD_DIAMETER-1e-6);
     expect(validateCustomerJourney(route,yielder)).toEqual(yielder);seen.push(yp.y);
     for(let k=1;k<low.trace.length;k++)expect(crowdSegmentClear(low.trace[k-1]!,low.trace[k]!,[lp])).toBe(true);
   }
   expect(seen[0]).toBeLessThan(480);expect(new Set(seen).size).toBeGreaterThan(1);
 });
 it("unobstructed movement still consumes exactly 64px, old and v11 alike",()=>{
   const start={path:ids,targetIndex:0,segmentProgress:0};
   const old=advanceCrowdJourney(route,start,[]),newMode=advanceCrowdJourney(route,start,[],true,()=>true);
   expect(newMode).toEqual(old);expect(pos(newMode.journey)).toEqual({x:200,y:488});
 });
});
