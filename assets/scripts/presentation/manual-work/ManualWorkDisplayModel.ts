import {
  PLAYER_RESTOCK_BATCH_SIZE,PLAYER_RESTOCK_LOADING_MINUTES,PLAYER_RESTOCK_SHELVING_MINUTES,
  type PlayerWorkView,type PlayerRestockOption,type PlayerRestockLine,type PlayerWorkBlockedReason,
} from "../../application/work/PlayerWorkService";
export const MANUAL_BOX_CAPACITY=PLAYER_RESTOCK_BATCH_SIZE;
export interface ManualWorkTarget{readonly id:string;readonly name:string;readonly used:number;readonly capacity:number}
export interface ManualWorkPlan extends PlayerRestockOption{readonly target:ManualWorkTarget}
export interface ManualWorkResultView{readonly id:string;readonly complete:boolean;readonly moved:number;readonly intended:number;readonly shortfall:number}
const reasons:Readonly<Record<PlayerWorkBlockedReason,string>>={
  busy:"已有工作，先完成或取消",paused:"还有暂停窗口，不能开始",not_in_shop:"请返回店内",invalid_position:"当前站位不可作业",
  not_at_warehouse:"请到仓库旁装箱",not_at_shelf:"请到目标货架旁",invalid_shelf:"目标货架已变化",invalid_item:"商品不能放到这架",
  invalid_quantity:"件数无效",no_stock_or_capacity:"仓库缺货或货架已满",resource_busy:"已有店员搬货，稍后再试",claim_lost:"工作占用已释放",
  layout_changed:"布局已改变",transaction_conflict:"交易冲突，未继续",wrong_phase:"当前不能执行此操作"
};
export function manualBlockedText(reason:PlayerWorkBlockedReason|null):string{return reason?reasons[reason]??"当前工作不可执行":"";}
const total=(lines:readonly PlayerRestockLine[])=>lines.reduce((n,l)=>n+l.quantity,0);
export function buildManualWorkDisplay(view:PlayerWorkView|null,targetName:(id:string)=>string){
  const phase=view?.phase??"idle",active=view?.active??null,remaining=view?.remainingMinutes??0;
  const duration=phase==="loading"?PLAYER_RESTOCK_LOADING_MINUTES:phase==="shelving"?PLAYER_RESTOCK_SHELVING_MINUTES:0;
  const progress=duration>0?Math.max(0,Math.min(1,1-remaining/duration)):null;
  const r=view?.lastResult;
  const result:ManualWorkResultView|null=r?{id:r.planId,complete:r.completeIntent&&r.fullySuccessful,moved:r.restockedQuantity,intended:r.intendedQuantity,shortfall:r.unfulfilledQuantity}:null;
  return {phase,carrying:view?.carrying===true,progress,remaining:duration>0?remaining:null,targetId:active?.shelfContainerId??null,
    targetName:active?targetName(active.shelfContainerId):null,quantity:active?total(active.intentLines):0,canCancel:view?.canCancel===true,
    blocked:manualBlockedText(view?.blockedReason??null),result};
}
export function buildManualPlans(options:readonly PlayerRestockOption[],target:(id:string)=>ManualWorkTarget|null):readonly ManualWorkPlan[]{
  return options.flatMap(plan=>{const t=target(plan.shelfContainerId);if(!t)return [];
    return [{...plan,lines:plan.lines.map(l=>({...l})),target:t}];});
}
/** UI draft is bounded by actual offered plan, no ghost stock or repeated quantities. Core revalidates. */
export function adjustManualPlanLine(plan:ManualWorkPlan,draft:readonly PlayerRestockLine[],itemId:string,delta:number):readonly PlayerRestockLine[]{
  if(!Number.isSafeInteger(delta))return draft;
  const offer=plan.lines.find(l=>l.itemId===itemId);if(!offer)return draft;
  const old=draft.find(l=>l.itemId===itemId)?.quantity??0,max=Math.min(offer.quantity,MANUAL_BOX_CAPACITY-total(draft)+old);
  const value=Math.max(0,Math.min(max,old+delta));
  return plan.lines.flatMap(l=>{const quantity=l.itemId===itemId?value:draft.find(x=>x.itemId===l.itemId)?.quantity??0;return quantity>0?[{itemId:l.itemId,quantity}]:[];});
}
export interface CarryPose {readonly column:number;readonly moving:boolean;readonly phaseCycles:number}
export function carryBoxPose(pose:CarryPose){
  const column=Number.isSafeInteger(pose.column)?((pose.column%8)+8)%8:0;
  const left=column>=1&&column<=3,right=column>=5&&column<=7,behind=column>=3&&column<=5;
  const bob=pose.moving&&Number.isFinite(pose.phaseCycles)?Math.sin(pose.phaseCycles*4*Math.PI)*.75:0;
  return {x:left?-10:right?10:0,y:24+bob,behind};
}
