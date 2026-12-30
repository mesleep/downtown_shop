import type {StoreCustomerRecord} from "../../domain/customer/CustomerStoreSimulation";
import type {CustomerQueueEntry} from "../../domain/customer/CustomerCheckoutQueue";
import type {CustomerConsultationRequest} from "../../application/customer/CustomerConsultationService";
import type {FoodVisit} from "../../application/prepared-food/PreparedFoodService";
import {getFoodRecipe} from "../../domain/prepared-food/PreparedFoodCatalog";
export type IntentGlyph="browse"|"search"|"shop"|"queue"|"checkout"|"food"|"pickup"|"seat"|"dine"|"exit"|"consult"|"blocked";
export type IntentTimerKind="patience"|"consultation"|"seat";
export interface IntentTimer{readonly kind:IntentTimerKind;readonly deadline:number;readonly remaining:number;readonly fraction:number}
export interface IntentMarkerModel{readonly glyph:IntentGlyph;readonly underlying:IntentGlyph;readonly itemId:string|null;readonly timer:IntentTimer|null;readonly question:boolean}
export interface CustomerIntentReads{
  getOrder(id:string):{readonly status:string;readonly lines:readonly {readonly itemId:string}[]}|null;
  getFoodVisit(id:string):FoodVisit|null;
}
export interface IntentMarkerInput{
  readonly customer:StoreCustomerRecord;readonly minute:number;readonly consultation:CustomerConsultationRequest|null;
  readonly queue:CustomerQueueEntry|null;readonly order:ReturnType<CustomerIntentReads["getOrder"]>;
  readonly foodVisit:FoodVisit|null;readonly blocked:boolean;
}
function timer(kind:IntentTimerKind,minute:number,deadline:number,startOrBudget:number,isBudget=false):IntentTimer|null{
  const total=isBudget?startOrBudget:deadline-startOrBudget;
  if(!Number.isFinite(deadline)||!Number.isFinite(total)||total<=0)return null;
  const remaining=Math.max(0,deadline-minute);
  return {kind,deadline,remaining,fraction:Math.max(0,Math.min(1,remaining/total))};
}
export function buildIntentMarkerModel(input:IntentMarkerInput):IntentMarkerModel {
  const {customer:c,minute:m,consultation:q,queue,order,foodVisit:v,blocked}=input;
  const serving=order?.status==="serving";
  const liveOrder=order&&order.status!=="cancelled"&&order.status!=="completed"?order:null;
  const consultation=q?.status==="pending"&&q.expiresAtMinute>m?q:null;
  let glyph:IntentGlyph="browse",itemId:string|null=null,t:IntentTimer|null=null;
  const planItem=c.plan?.lines[0]?.itemId??null,orderItem=liveOrder?.lines[0]?.itemId??null;
  const foodItem=c.foodJourney?getFoodRecipe(c.foodJourney.recipeId).outputItemId:null;
  if(c.status==="leaving")glyph="exit";
  else if(serving)glyph="checkout";
  else if(c.status==="walking_to_browse"||c.status==="browsing"){glyph=c.plan?"search":"browse";itemId=planItem;}
  else if(c.status==="walking_to_shelf"||c.status==="selecting"){glyph=c.status==="walking_to_shelf"?"search":"shop";itemId=planItem;}
  else if(c.status==="waiting_for_queue"||c.status==="walking_to_queue"||c.status==="queued"){glyph="queue";itemId=orderItem??planItem??foodItem;}
  else if(c.status==="walking_to_food_order"||c.status==="waiting_for_food"){glyph="food";itemId=foodItem;}
  else if(c.status==="walking_to_food_pickup"){glyph="pickup";itemId=foodItem;}
  else if(c.status==="waiting_for_seat"||c.status==="walking_to_food_seat")glyph="seat";
  else if(c.status==="dining")glyph="dine";
  else if(c.status==="walking_to_food_addon"){glyph="search";itemId=c.foodJourney?.addonOffer?.itemId??null;}
  if(serving)itemId=orderItem;
  // A real deadline is rendered only for a genuine waiting state or a currently blocked route.
  // A ready meal shares the actual visit deadline, including waiting for cashier.
  if(!serving&&c.status!=="leaving"){
    if(v&&["queued","cooking","ready"].includes(v.status)&&!c.foodJourney?.mealPaid&&(c.status==="waiting_for_food"||glyph==="queue"))t=timer("patience",m,v.deadline,v.requestedAt);
    else if(v&&v.seatDeadline!==null&&(v.status==="await_seat"||v.status==="walking_to_seat")&&(glyph==="seat")){
      t=timer("seat",m,v.seatDeadline,v.status==="await_seat"?(v.collectedAt??c.statusSinceMinute):c.statusSinceMinute);
    }else if((c.status==="waiting_for_queue"||c.status==="browsing"&&c.plan!==null||blocked&&["walking_to_shelf","walking_to_food_order","walking_to_food_addon"].includes(c.status))&&c.patienceDeadlineMinute>0){
      t=timer("patience",m,c.patienceDeadlineMinute,c.patienceMinutes,true);
    }else if((c.status==="queued"||blocked&&c.status==="walking_to_queue")&&liveOrder&&queue&&c.patienceDeadlineMinute>0){
      t=timer("patience",m,c.patienceDeadlineMinute,queue.joinedAtMinute);
    }else if(blocked&&c.status==="walking_to_browse"&&c.crowdWaitMinutes!==undefined)t=timer("patience",m,c.arrivedAtMinute+45,c.arrivedAtMinute);
  }
  let question=glyph==="search";
  if(consultation&&c.status!=="leaving"){glyph="consult";itemId=consultation.itemId;question=true;if(!t)t=timer("consultation",m,consultation.expiresAtMinute,consultation.askedAtMinute);}
  return {glyph:blocked&&c.status!=="leaving"?"blocked":glyph,underlying:glyph,itemId,timer:t,question};
}

/** Screen-space icon collision resolution, stable by real actor ID. Keep each icon near its own head. */
export interface IntentPlacementInput{readonly id:string;readonly model:IntentMarkerModel;readonly x:number;readonly y:number}
export interface IntentPlacement{readonly id:string;readonly x:number;readonly y:number;readonly visible:boolean}
export function layoutIntentMarkers(input:readonly IntentPlacementInput[]):readonly IntentPlacement[]{
  const priority=(m:IntentMarkerModel)=>m.glyph==="blocked"?100:m.glyph==="consult"?90:m.timer?.kind==="patience"?60:m.glyph==="checkout"?40:20;
  const offsets:readonly [number,number][]=[[0,0],[-30,0],[30,0],[-24,22],[24,22],[0,30]];
  const result:IntentPlacement[]=[];
  for(const entry of input.slice().sort((a,b)=>priority(b.model)-priority(a.model)||a.id.localeCompare(b.id))){
    const found=offsets.find(([dx,dy])=>result.every(p=>!p.visible||Math.abs(entry.x+dx-p.x)>=39||Math.abs(entry.y+dy-p.y)>=43));
    if(found)result.push({id:entry.id,x:entry.x+found[0],y:entry.y+found[1],visible:true});
    else result.push({id:entry.id,x:entry.x,y:entry.y,visible:false});
  }
  return result;
}
