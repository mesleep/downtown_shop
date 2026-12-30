import type {WorldPosition} from "../world/WorldPosition";
import {findCustomerRoutePath,type CustomerRouteDefinition} from "./CustomerRoutes";
import {sampleJourneyPosition,type CustomerJourneyState} from "./CustomerMovement";
export const CUSTOMER_CROWD_DIAMETER=32;
const EPS=1e-6;
const distance=(a:WorldPosition,b:WorldPosition)=>Math.hypot(a.x-b.x,a.y-b.y);
function pointSegmentDistance(p:WorldPosition,a:WorldPosition,b:WorldPosition):number {
 const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
 const t=len<=EPS?0:Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len));
 return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}
export function crowdSegmentClear(a:WorldPosition,b:WorldPosition,others:readonly WorldPosition[]):boolean {
 return others.every(p=>pointSegmentDistance(p,a,b)>=CUSTOMER_CROWD_DIAMETER-EPS);
}
export function redirectCrowdJourney(route:CustomerRouteDefinition,current:CustomerJourneyState,target:string):CustomerJourneyState|null {
 const partial=current.segmentProgress>EPS&&current.targetIndex<current.path.length-1;
 const endpoint=current.path[current.targetIndex+(partial?1:0)]!;
 const suffix=findCustomerRoutePath(route,endpoint,target);if(!suffix)return null;
 const prefix=current.path.slice(0,current.targetIndex+(partial?1:0));
 return {path:[...prefix,...suffix],targetIndex:current.targetIndex,segmentProgress:partial?current.segmentProgress:0};
}
export function advanceCrowdJourney(route:CustomerRouteDefinition,current:CustomerJourneyState,others:readonly WorldPosition[],allowNodeYield=false,shouldYield?:(from:WorldPosition,to:WorldPosition)=>boolean):{journey:CustomerJourneyState;blocked:boolean;trace:WorldPosition[]} {
 const points=new Map(route.points.map(p=>[p.id,p.position]));
 let j=current,budget=64,blocked=false,replanned=false;
 const trace=[sampleJourneyPosition(route,j)];
 while(budget>EPS&&j.targetIndex<j.path.length-1){
   const a=sampleJourneyPosition(route,j),b=points.get(j.path[j.targetIndex+1]!)!;const d=distance(a,b);
   const step=Math.min(budget,d,8);
   const p=d<EPS?b:{x:a.x+(b.x-a.x)*step/d,y:a.y+(b.y-a.y)*step/d};
   if(!crowdSegmentClear(a,p,others)){
     blocked=true;
     if(!replanned){
       replanned=true;
       const start=j.path[j.targetIndex]!,target=j.path.at(-1)!;
       const filtered={...route,edges:route.edges.filter(e=>crowdSegmentClear(points.get(e.fromId)!,points.get(e.toId)!,others))};
       const path=findCustomerRoutePath(filtered,start,target);
       if(j.segmentProgress>EPS){
         const next=j.path[j.targetIndex+1]!;
         if(allowNodeYield){
           // A retreat is its own minute. Preserve the traversed prefix and exact fractional
           // location; continuing towards the blocked target now repeats the same half-edge.
           const origin=points.get(start)!;
           if((path!==null||!shouldYield||shouldYield(a,p))&&crowdSegmentClear(a,origin,others)){
             const edgeLength=distance(origin,b),back=Math.min(budget,distance(a,origin));
             const progress=Math.max(0,j.segmentProgress-back/edgeLength);
             const retreat={x:origin.x+(b.x-origin.x)*progress,y:origin.y+(b.y-origin.y)*progress};
             j={...j,segmentProgress:progress<EPS?0:progress};
             trace.push(retreat);
           }
           break;
         }
         if(crowdSegmentClear(a,points.get(start)!,others)){
           const suffix=path??j.path.slice(j.targetIndex);
           j={path:[next,...suffix],targetIndex:0,segmentProgress:1-j.segmentProgress};continue;
         }
       } else if(path&&path.length>1&&path[1]!==j.path[j.targetIndex+1]) {
         j={path:[...j.path.slice(0,j.targetIndex),...path],targetIndex:j.targetIndex,segmentProgress:0};continue;
       }
     }
     if(allowNodeYield&&j.segmentProgress<EPS&&j.targetIndex>0){
       // One conservative step back into an already traversed edge, never through another actor.
       // End this minute here so a head-on visitor gets physical space in the next tick.
       const previous=j.path[j.targetIndex-1]!,prior=points.get(previous)!;
       if(distance(a,prior)<=budget+EPS&&crowdSegmentClear(a,prior,others)){
         j={...j,targetIndex:j.targetIndex-1,segmentProgress:0};
         trace.push(prior);
       }
     }
     break;
   }
   if(d<=step+EPS){j={path:j.path,targetIndex:j.targetIndex+1,segmentProgress:0};}
   else {const origin=points.get(j.path[j.targetIndex]!)!;const length=distance(origin,b);j={...j,segmentProgress:distance(origin,p)/length};}
   budget-=step;trace.push(p);
 }
 return {journey:j,blocked,trace};
}
