import {advanceCrowdJourney, redirectCrowdJourney, crowdSegmentClear, CUSTOMER_CROWD_DIAMETER} from "./CustomerCrowdMovement";
import type { DeterministicRandom } from "../random/DeterministicRandom";
import type { WorldPosition } from "../world/WorldPosition";
import { CustomerCheckoutQueue, type CustomerQueueEntry } from "./CustomerCheckoutQueue";
import { advanceCustomerJourney, createCustomerJourney, isJourneyArrived, remainingJourneyDistance, sampleJourneyPosition, validateCustomerJourney, type CustomerJourneyState } from "./CustomerMovement";
import { findCustomerRoutePath, type CustomerRouteDefinition } from "./CustomerRoutes";
import {
  CustomerSimulationRegistry,
  NEUTRAL_CUSTOMER_DEMAND_POLICY,
  type CustomerDemandPolicy, type CustomerIntent, type CustomerLeaveReason, type CustomerShopQuery,
  type CustomerShoppingPlan, type CustomerSimulationConfig, type ShelfOffer,
} from "./CustomerSimulation";

export type StoreCustomerStatus = "walking_to_browse" | "browsing" | "walking_to_shelf" | "selecting" | "waiting_for_queue" | "walking_to_queue" | "queued" | "leaving" | "walking_to_food_order" | "waiting_for_food" | "walking_to_food_pickup" | "waiting_for_seat" | "walking_to_food_seat" | "dining" | "walking_to_food_addon";
export type StoreLeaveReason = CustomerLeaveReason | "queue_timeout" | "service_interrupted";
export interface CustomerOrderLink { readonly orderId: string; readonly shopId: string; readonly customerId: string; readonly status: string; readonly lines: readonly { itemId: string; containerId: string; quantity: number; unitPriceCents: number }[]; }
/** 由应用层用现有 ReserveSaleOrder / CancelSaleOrder / ShopEconomy 实现；domain 不直接依赖经济写入。 */
export interface CustomerReservationGateway {
  reserve(command: { readonly orderId: string; readonly shopId: string; readonly customerId: string; readonly lines: readonly { itemId: string; containerId: string; quantity: number }[] }): { readonly orderId: string; readonly totalCents: number };
  cancel(orderId: string): void;
  inspect(orderId: string): CustomerOrderLink | null;
}
export interface StoreCustomerRecord {
  readonly id: string; readonly archetypeId: string; readonly shopId: string; readonly arrivedAtMinute: number;
  readonly status: StoreCustomerStatus; readonly statusSinceMinute: number;
  readonly journey: CustomerJourneyState;
  readonly browsingMinutes: number; readonly browseUntilMinute: number; readonly patienceMinutes: number;
  readonly patienceDeadlineMinute: number; readonly budgetCents: number; readonly priceToleranceBps: number;
  readonly nextOrderAttempt: number; readonly orderId: string | null;
  readonly intent: CustomerIntent | null; readonly plan: CustomerShoppingPlan | null;
  readonly crowdWaitMinutes?:number; readonly crowdComfort?:number; readonly foodJourney?:CustomerFoodJourney|null;
  readonly leaveReason: StoreLeaveReason | null; readonly leavingUntilMinute: number | null;
}
export type CustomerCrowdMode="crowd-v1";
export type CustomerFoodMode="prepared-food-v1";
export interface CustomerFoodAddonOffer {readonly itemId:string;readonly containerId:string;readonly unitPriceCents:number}
export interface CustomerFoodJourney {readonly stationId:string;readonly recipeId:string;readonly dineIn:boolean;readonly mealPaid:boolean;readonly addonOffer:CustomerFoodAddonOffer|null}
export interface CustomerFoodJourneyTargets {readonly stations:readonly {readonly id:string;readonly orderPointId:string;readonly pickupPointId:string}[];readonly seats:readonly {readonly id:string;readonly pointId:string}[]}
export interface CustomerFoodVisit {
 readonly customerId:string;readonly stationId:string;readonly recipeId:string;readonly dineIn:boolean;readonly orderId:string;readonly paidAt:number|null;readonly deadline:number;readonly seatId:string|null;readonly addonOrderId:string|null;
 readonly status:"queued"|"cooking"|"ready"|"await_pickup"|"await_seat"|"walking_to_seat"|"dining"|"finished"|"cancelled";
 readonly reason:string;
}
/** Structural domain port, fulfilled by live application PreparedFoodService. No alternative transactions. */
export interface CustomerFoodServicePort {
 chooseRecipe(budget:number,roll:number):{readonly id:string;readonly kind:"portable"|"main"}|null;
 getMenuOptions():readonly {readonly recipe:{readonly id:string}}[];
 getAvailableSeats():readonly {readonly id:string}[];
 getMenuOptions():readonly {readonly recipe:{readonly id:string}}[];
 getVisit(id:string):CustomerFoodVisit|null;
 getVisits():readonly CustomerFoodVisit[];
 requestMeal(request:{customerId:string;stationId:string;recipeId:string;budgetCents:number;dineIn:boolean;patienceMinutes:number},minute:number):CustomerFoodVisit;
 notifyCheckout(id:string,minute:number):boolean;
 collectMeal(id:string,minute:number):boolean;
 cancelVisit(id:string,minute:number):boolean;
 getAddonOffers(id:string):readonly CustomerFoodAddonOffer[];
 selectAddon(id:string,offer:CustomerFoodAddonOffer,minute:number):boolean;
 reserveAddonOrder(id:string,minute:number):{readonly orderId:string}|null;
 getExperienceBonus(id:string):number;
 finalizeVisit(id:string):boolean;
}
const FOOD_JOURNEY_STATES:readonly StoreCustomerStatus[]=["walking_to_food_order","waiting_for_food","walking_to_food_pickup","waiting_for_seat","walking_to_food_seat","dining","walking_to_food_addon"];

export interface CustomerExperiencePolicy {
  offerWeightBps?(customer:StoreCustomerRecord,offer:ShelfOffer):number;
  observeComfortAt?(position:WorldPosition,customer:StoreCustomerRecord):number;
  scoreAdjustment?(customer:StoreCustomerRecord,reason:StoreLeaveReason|null,observedComfort:number):number;
}
export interface CustomerExperienceRecord {readonly customerId:string;readonly minute:number;readonly score:number;readonly reason:StoreLeaveReason|"served";readonly waitMinutes:number;readonly comfort:number}
export interface StoreCustomerSnapshot {
  readonly schemaVersion: 2|3|4; readonly foodMode?:CustomerFoodMode; readonly crowdMode?:CustomerCrowdMode; readonly experience?:readonly CustomerExperienceRecord[]; readonly shopId: string; readonly lastProcessedMinute: number; readonly nextCustomerSequence: number;
  readonly active: readonly StoreCustomerRecord[]; readonly queue: ReturnType<CustomerCheckoutQueue["exportSnapshot"]>;
  readonly lastLeaveReason: StoreLeaveReason | null;
  readonly statistics: { readonly arrivals: number; readonly served: number; readonly leftByReason: Readonly<Record<StoreLeaveReason, number>> };
}
export interface CustomerOperatingStatistics {
  readonly arrivals: number; readonly active: number; readonly served: number; readonly waiting: number;
  readonly leftByReason: Readonly<Record<StoreLeaveReason, number>>;
}
export interface CustomerStoreSimulationConfig extends CustomerSimulationConfig { readonly route: CustomerRouteDefinition; readonly checkoutCapacity?: number; readonly routeLookup?: (regionId: string) => CustomerRouteDefinition; readonly crowdMode?:CustomerCrowdMode; readonly foodMode?:CustomerFoodMode; }

/** 与 ConfigValidator 允许的 consultationAnswerBonusMinutes 上限一致：单次咨询最多把当前截止时间延长 60 分钟。 */
const CONSULTATION_HELP_MAX_BONUS_MINUTES = 60;
export const CONSULTATION_TIMEOUT_PENALTY_MINUTES=6;
export const CONSULTATION_TIMEOUT_SCORE_PENALTY=10;

function integerInRange(random: DeterministicRandom, min: number, max: number): number { return min === max ? min : min + (random.nextUint32() % (max - min + 1)); }
function pickWeighted<T>(random: DeterministicRandom, entries: readonly { key: string; weight: number; value: T }[]): T | null {
  const sorted = [...entries].sort((x, y) => x.key < y.key ? -1 : x.key > y.key ? 1 : 0); const total = sorted.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return null; let roll = random.nextUint32() % total;
  for (const e of sorted) { if (roll < e.weight) return e.value; roll -= e.weight; }
  return sorted[sorted.length - 1]!.value;
}
function plain(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function freeze<T>(value: T): T { return Object.freeze(value); }
function copy(c: StoreCustomerRecord): StoreCustomerRecord {
  return freeze({ ...c, journey: freeze({ ...c.journey, path: freeze([...c.journey.path]) }),
    intent: c.intent ? freeze({ ...c.intent }) : null,
    ...(c.foodJourney!==undefined?{foodJourney:c.foodJourney?freeze({...c.foodJourney,addonOffer:c.foodJourney.addonOffer?freeze({...c.foodJourney.addonOffer}):null}):null}:{}),
    plan: c.plan ? freeze({ ...c.plan, lines: freeze(c.plan.lines.map((l) => freeze({ ...l }))) }) : null });
}

/**
 * TASK-007B 顾客店内完整活动：路线移动→浏览决策→到架复验→真实预留→FIFO排队→超时取消离店。
 * 预留/取消只经注入的现有经济网关；本类不记收入、不改资金，不自动 Checkout。
 */
export class CustomerStoreSimulation {
  private readonly registry: CustomerSimulationRegistry;
  private readonly queue: CustomerCheckoutQueue;
  private route: CustomerRouteDefinition;
  private readonly crowd:boolean;
  private readonly foodMode:boolean;
  private food:CustomerFoodServicePort|null=null;
  private foodTargets:()=>CustomerFoodJourneyTargets=()=>({stations:[],seats:[]});
  private processingCrowd=false;
  private experiencePolicy:CustomerExperiencePolicy={};
  private consultationMissed:(customerId:string)=>boolean=()=>false;
  private experience:CustomerExperienceRecord[]=[];
  private crowdPositions=new Map<string,WorldPosition>();
  private crowdTrails:WorldPosition[]=[];
  private crowdClaims=new Map<string,string>();
  private atMinute: number; private sequence = 0; private active: StoreCustomerRecord[] = [];
  private lastLeaveReason: StoreLeaveReason | null = null;
  private servedCount = 0;
  /** TASK-015D：open 才生成新顾客；closing/closed 禁止新客与新购物意图（已有订单/预留照常）。 */
  private spawningEnabled = true;
  private leftCounts: Record<StoreLeaveReason, number> = {
    out_of_stock: 0, price_too_high: 0, budget_insufficient: 0, no_matching_items: 0,
    patience_exhausted: 0, queue_timeout: 0, service_interrupted: 0, store_closing: 0,
  };
  public constructor(config: CustomerStoreSimulationConfig, private readonly random: DeterministicRandom,
    private readonly query: CustomerShopQuery, private readonly gateway: CustomerReservationGateway,
    startMinute: number, private readonly policy: CustomerDemandPolicy = NEUTRAL_CUSTOMER_DEMAND_POLICY) {
    this.registry = new CustomerSimulationRegistry(config);
    this.crowd=config.crowdMode==="crowd-v1";
    this.foodMode=config.foodMode==="prepared-food-v1";if(this.foodMode&&!this.crowd)throw Error("CUSTOMER_FOOD_REQUIRES_CROWD");
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("CUSTOMER_INVALID_START_TIME");
    this.route = config.route;
    if (config.route.shopId !== config.shopId) throw new Error("CUSTOMER_ROUTE_SHOP_MISMATCH");
    this.queue = new CustomerCheckoutQueue(config.checkoutCapacity ?? 3, config.route.queuePointIds);
    this.atMinute = startMinute;
  }
  public isCrowdMode():boolean{return this.crowd;}
  public isPreparedFoodMode():boolean{return this.foodMode;}
  /** Admission cap; already-restored visitors may finish before the next admission. */
  public getEffectiveActiveLimit():number{return this.foodMode?Math.min(4,this.registry.config.spawnRules.maxActiveCustomers):this.registry.config.spawnRules.maxActiveCustomers;}
  public estimateTravelMinutes(customerId:string,targetPointId:string):number|null {
    const c=this.active.find(v=>v.id===customerId);if(!c)return null;
    const journey=redirectCrowdJourney(this.route,c.journey,targetPointId);
    return journey?Math.max(1,Math.ceil(remainingJourneyDistance(this.route,journey)/64)):null;
  }
  public setPreparedFoodJourney(service:CustomerFoodServicePort,spatial:()=>CustomerFoodJourneyTargets):void {
    if(!this.foodMode)throw Error("CUSTOMER_FOOD_MODE_REQUIRED");this.food=service;this.foodTargets=spatial;
  }
  public validatePreparedFoodLinks():void {
    if(!this.foodMode)return;
    if(!this.food)throw Error("CUSTOMER_FOOD_SERVICE_REQUIRED");
    for(const v of this.food.getVisits()){
      const c=this.active.find(a=>a.id===v.customerId),f=c?.foodJourney;
      if(!c||!f||f.stationId!==v.stationId||f.recipeId!==v.recipeId||f.dineIn!==v.dineIn||f.mealPaid!==(v.paidAt!==null))throw Error("CUSTOMER_FOOD_VISIT_LINK");
      if(c.orderId!==null&&c.orderId!==v.orderId&&c.orderId!==v.addonOrderId)throw Error("CUSTOMER_FOOD_ORDER_LINK");
      if(v.status==="ready"&&(c.orderId!==v.orderId||!["waiting_for_food","walking_to_queue","queued"].includes(c.status)))throw Error("CUSTOMER_FOOD_READY_LINK");
      if((v.status==="queued"||v.status==="cooking")&&(c.status!=="waiting_for_food"||c.orderId!==null))throw Error("CUSTOMER_FOOD_WORK_LINK");
      if(v.status==="await_pickup"&&c.status!=="walking_to_food_pickup")throw Error("CUSTOMER_FOOD_PICKUP_LINK");
      if(v.status==="await_seat"&&c.status!=="waiting_for_seat")throw Error("CUSTOMER_FOOD_WAIT_SEAT_LINK");
      if(v.status==="walking_to_seat"&&!["waiting_for_seat","walking_to_food_seat"].includes(c.status))throw Error("CUSTOMER_FOOD_SEAT_LINK");
      if(v.status==="dining"&&c.status!=="dining")throw Error("CUSTOMER_FOOD_DINING_LINK");
      if((v.status==="walking_to_seat"||v.status==="dining")&&!this.foodTargets().seats.some(p=>p.id===v.seatId))throw Error("CUSTOMER_FOOD_SEAT_MISSING");
      if(v.status==="cancelled"&&c.status!=="leaving")throw Error("CUSTOMER_FOOD_CANCEL_LINK");
      if(v.status==="finished"&&!["walking_to_food_addon","walking_to_queue","queued","leaving"].includes(c.status))throw Error("CUSTOMER_FOOD_FINISHED_LINK");
    }
    for(const c of this.active){
      const f=c.foodJourney;if(!f)continue;
      const v=this.food.getVisit(c.id);
      if(!v&&(f.mealPaid||c.status!=="walking_to_food_order"&&c.status!=="leaving"))throw Error("CUSTOMER_FOOD_VISIT_MISSING");
      if(!this.food.getMenuOptions().some(o=>o.recipe.id===f.recipeId))throw Error("CUSTOMER_FOOD_RECIPE_MISSING");
      if((c.status==="walking_to_food_order"||c.status==="waiting_for_food")&&!this.foodTargets().stations.some(p=>p.id===f.stationId))throw Error("CUSTOMER_FOOD_STATION_MISSING");
    }
  }
  public setConsultationMissedPolicy(policy:(customerId:string)=>boolean):void{this.consultationMissed=policy;}
  private initialPatience(c:StoreCustomerRecord):number{return Math.max(1,c.patienceMinutes-(this.consultationMissed(c.id)?CONSULTATION_TIMEOUT_PENALTY_MINUTES:0));}
  /** Only an actual timed-out live, not yet ordered/paid visitor can lose shopping patience. */
  public applyConsultationTimeout(customerId:string,atMinute:number,penalty:number):boolean{
    if(!Number.isSafeInteger(atMinute)||atMinute!==this.atMinute||!Number.isSafeInteger(penalty)||penalty<1||penalty>10)return false;
    const index=this.active.findIndex(c=>c.id===customerId);if(index<0)return false;
    const c=this.active[index]!;
    if(c.status==="leaving"||c.status==="walking_to_queue"||c.status==="queued"||c.orderId!==null||c.foodJourney?.mealPaid)return false;
    if(c.status==="browsing"&&!c.plan){this.active[index]=copy({...c,browseUntilMinute:Math.min(c.browseUntilMinute,atMinute)});return true;}
    if(["browsing","walking_to_shelf","selecting","waiting_for_queue","walking_to_food_order"].includes(c.status)){
      const deadline=Math.max(atMinute,c.patienceDeadlineMinute-penalty);
      const updated={...c,patienceDeadlineMinute:deadline};
      // Food order not yet placed. In-flight production has its own service deadline.
      this.active[index]=copy(deadline===atMinute?this.leaveWithoutOrder(updated,atMinute,"patience_exhausted"):updated);
    }
    return true;
  }
  public setExperiencePolicy(policy:CustomerExperiencePolicy):void {this.experiencePolicy=policy;}
  public getCustomerExperience():{readonly recent:readonly CustomerExperienceRecord[];readonly samples:number;readonly average:number|null}{
    const recent=this.experience.map(r=>({...r}));return {recent,samples:recent.length,average:recent.length?recent.reduce((a,r)=>a+r.score,0)/recent.length:null};
  }
  private observe(c:StoreCustomerRecord):StoreCustomerRecord {
    if(!this.crowd)return c;
    const comfort=this.experiencePolicy.observeComfortAt?.(sampleJourneyPosition(this.route,c.journey),c)??0;
    return {...c,crowdComfort:Math.max(c.crowdComfort??0,Number.isFinite(comfort)?Math.max(0,Math.min(7,Math.round(comfort))):0)};
  }
  private rate(c:StoreCustomerRecord):void {
    if(!this.crowd)return;
    const reason:StoreLeaveReason|"served"=c.leaveReason??"served";const wait=c.crowdWaitMinutes??0,comfort=c.crowdComfort??0;
    const base=reason==="served"?95:reason==="out_of_stock"||reason==="no_matching_items"?40:30;
    const adjustment=(this.experiencePolicy.scoreAdjustment?.(c,c.leaveReason,comfort)??0)+(c.foodJourney?this.food?.getExperienceBonus(c.id)??0:0)-(this.consultationMissed(c.id)?CONSULTATION_TIMEOUT_SCORE_PENALTY:0);
    const score=Math.max(0,Math.min(100,base-Math.min(35,wait*2)+(Number.isFinite(adjustment)?Math.max(-15,Math.min(15,Math.round(adjustment))):0)));
    this.experience=[...this.experience,{customerId:c.id,minute:this.atMinute,score,reason,waitMinutes:wait,comfort}].slice(-20);
  }
  private move(c:StoreCustomerRecord):StoreCustomerRecord {
    if(!this.crowd)return {...c,journey:advanceCustomerJourney(this.route,c.journey,1)};
    const otherEntries=Array.from(this.crowdPositions.entries()).filter(([id])=>id!==c.id);
    const other=otherEntries.map(([,p])=>p);
    const priority=(v:StoreCustomerRecord):number=>{
      if(v.status==="leaving")return 0;
      if(v.status==="walking_to_queue"||v.status==="walking_to_food_pickup"||v.status==="walking_to_food_seat")return 1;
      if(v.status==="walking_to_shelf"||v.status==="walking_to_food_order"||v.status==="walking_to_food_addon")return 2;
      return 3;
    };
    const shouldYield=(a:WorldPosition,b:WorldPosition):boolean=>otherEntries.some(([id,p])=>{
      if(crowdSegmentClear(a,b,[p]))return false;
      const actor=this.active.find(x=>x.id===id);
      if(!actor)return false;
      const nextId=actor.journey.path[actor.journey.targetIndex+1],next=this.route.points.find(q=>q.id===nextId)?.position;
      // Rank breaks a genuinely opposing moving conflict. A stationary/parallel blocker
      // cannot be ordered to yield; let this actor retreat and seek a bypass.
      if(!next||(b.x-a.x)*(next.x-p.x)+(b.y-a.y)*(next.y-p.y)>=-1e-6)return true;
      const mine=priority(c),theirs=priority(actor);
      return theirs<mine||theirs===mine&&id<c.id;
    });
    const result=advanceCrowdJourney(this.route,c.journey,[...other,...this.crowdTrails],this.foodMode,this.foodMode?shouldYield:undefined);
    this.crowdPositions.set(c.id,result.trace.at(-1)!);this.crowdTrails.push(...result.trace.slice(0,-1));
    return {...c,journey:result.journey,crowdWaitMinutes:(c.crowdWaitMinutes??0)+(result.blocked?1:0)};
  }
  private redirect(c:StoreCustomerRecord,target:string):CustomerJourneyState {
    const from=c.journey.path[Math.min(c.journey.targetIndex,c.journey.path.length-1)]!;
    return this.crowd?(redirectCrowdJourney(this.route,c.journey,target)??c.journey):createCustomerJourney(this.route,from,target);
  }
  private claimPoint(ids:readonly string[],customerId:string,from:string):string|null {
    const available=ids.filter(id=>{
      const p=this.route.points.find(q=>q.id===id)?.position;if(!p)return false;
      return !Array.from(this.crowdClaims.entries()).some(([other,target])=>{const q=this.route.points.find(x=>x.id===target)?.position;return other!==customerId&&q!==undefined&&Math.hypot(p.x-q.x,p.y-q.y)<CUSTOMER_CROWD_DIAMETER-1e-6;});
    }).map(id=>({id,path:findCustomerRoutePath(this.route,from,id)})).filter(x=>x.path!==null);
    available.sort((a,b)=>a.path!.length-b.path!.length||a.id.localeCompare(b.id));
    const chosen=available[0]?.id??null;if(chosen)this.crowdClaims.set(customerId,chosen);return chosen;
  }
  public getCurrentMinute(): number { return this.atMinute; }
  public getActiveCustomers(): readonly StoreCustomerRecord[] { return this.active.map(copy); }
  public getQueueEntries(): readonly CustomerQueueEntry[] { return this.queue.getEntries(); }
  public getCheckoutQueue(): CustomerCheckoutQueue { return this.queue; }
  public getLastLeaveReason(): StoreLeaveReason | null { return this.lastLeaveReason; }
  public getOperatingStatistics(): CustomerOperatingStatistics {
    return { arrivals: this.sequence, active: this.active.length, served: this.servedCount, waiting: this.queue.length, leftByReason: { ...this.leftCounts } };
  }
  public getRegistry(): CustomerSimulationRegistry { return this.registry; }
  /** TASK-009J: read-only route definition for presentation-only look-ahead along journey waypoints. */
  public getRoute(): CustomerRouteDefinition { return this.route; }

  /**
   * TASK-015D：营业状态门禁。false 时停止生成新顾客；已有订单/排队/收银/耐心超时逻辑不变。
   * 关闭营业（closing）时，未产生订单的顾客会在下一分钟开始按现有 leaving 生命周期离店。
   * 只是运行时开关，不写入顾客快照；读档由 GameRuntime 依 shopOperation 状态重新设置。
   */
  public setSpawningEnabled(enabled: boolean): void { this.spawningEnabled = enabled; }
  public isSpawningEnabled(): boolean { return this.spawningEnabled; }

  /**
   * TASK-011C：装修确认后布局变化 → 确定性重建店内导航路线并重定位在店顾客行程。
   * - 不改变顾客数、队列/订单/预留、时间、统计或随机顺序；只改 route 引用与各 active 的 journey。
   * - 仍处于行走中的顾客按“最近可达节点 → 原目标”重新寻路；不移动的顾客（browsing/selecting/
   *   waiting_for_queue/queued）保持在目标节点；walking_to_browse 为满足快照不变量从入口重新出发。
   * - 必须在布局已通过可达性校验后调用；目标节点缺失/不可达时抛错（由调用方阻止提交）。
   */
  public updateRoute(nextRoute: CustomerRouteDefinition): void {
    if (nextRoute.shopId !== this.route.shopId || nextRoute.regionId !== this.route.regionId) {
      throw new Error("CUSTOMER_ROUTE_UPDATE_MISMATCH");
    }
    const oldRoute = this.route;
    const nextPoints = new Map(nextRoute.points.map((point) => [point.id, point.position]));
    const nearestPointsTo = (position: WorldPosition): Array<{ id: string; d: number }> =>
      nextRoute.points.map((point) => ({ id: point.id, d: (point.position.x - position.x) ** 2 + (point.position.y - position.y) ** 2 }))
        .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const pickStart = (position: WorldPosition, targetId: string): string => {
      for (const candidate of nearestPointsTo(position)) {
        if (findCustomerRoutePath(nextRoute, candidate.id, targetId) !== null) return candidate.id;
      }
      throw new Error(`CUSTOMER_ROUTE_UPDATE_DISCONNECTED:${targetId}`);
    };
    const waitingTarget = (c: StoreCustomerRecord): string => {
      const previous = c.journey.path[c.journey.path.length - 1];
      if (previous !== undefined && nextRoute.waitingPointIds.includes(previous)) return previous;
      const ordinal = Number(c.id.slice("customer_".length)) || 1;
      const wait = nextRoute.waitingPointIds[(ordinal - 1) % nextRoute.waitingPointIds.length];
      if (wait === undefined) throw new Error("CUSTOMER_ROUTE_UPDATE_NO_WAITING");
      return wait;
    };
    const accessTarget = (c: StoreCustomerRecord): string => {
      const containerId = c.plan?.lines[0]?.containerId;
      const access = containerId === undefined ? undefined : nextRoute.shelfAccessPoints.find((entry) => entry.containerId === containerId);
      if (access === undefined) throw new Error(`CUSTOMER_ROUTE_UPDATE_SHELF_MISSING:${c.id}`);
      return access.pointId;
    };
    const queueTarget = (c: StoreCustomerRecord): string => {
      const target = this.queue.getQueuePointId(c.id);
      const resolved = target ?? nextRoute.queuePointIds[0];
      if (resolved === undefined) throw new Error("CUSTOMER_ROUTE_UPDATE_NO_QUEUE");
      return resolved;
    };
    // Recompute all journey positions against the old route before swapping the route reference.
    const oldPositions = new Map<string, WorldPosition>();
    for (const c of this.active) oldPositions.set(c.id, sampleJourneyPosition(oldRoute, c.journey));
    this.route = nextRoute;
    const updated: StoreCustomerRecord[] = [];
    for (const c of this.active) {
      const position = oldPositions.get(c.id) ?? { x: 0, y: 0 };
      let targetId: string;
      let startId: string;
      let arrivedOnly = false;
      switch (c.status) {
        case "walking_to_browse":
          targetId = waitingTarget(c);
          startId = nextRoute.entrancePointId;
          break;
        case "browsing":
          targetId = waitingTarget(c);
          startId = targetId;
          arrivedOnly = true;
          break;
        case "walking_to_shelf":
          targetId = accessTarget(c);
          startId = pickStart(position, targetId);
          break;
        case "selecting":
        case "waiting_for_queue":
          targetId = accessTarget(c);
          startId = targetId;
          arrivedOnly = true;
          break;
        case "walking_to_queue":
          targetId = queueTarget(c);
          startId = pickStart(position, targetId);
          break;
        case "queued": {
          targetId = queueTarget(c);
          startId = targetId;
          arrivedOnly = true;
          break;
        }
        case "leaving":
          targetId = nextRoute.exitPointId;
          startId = pickStart(position, targetId);
          break;
        default:
          targetId = nextRoute.exitPointId;
          startId = pickStart(position, targetId);
      }
      if (!nextPoints.has(targetId)) throw new Error(`CUSTOMER_ROUTE_UPDATE_TARGET_MISSING:${targetId}`);
      const journey = arrivedOnly
        ? createCustomerJourney(nextRoute, targetId, targetId)
        : createCustomerJourney(nextRoute, startId, targetId);
      validateCustomerJourney(nextRoute, journey);
      updated.push(copy({ ...c, journey }));
    }
    this.active = updated;
  }
  /**
   * TASK-008D/D03：回答真实顾客的咨询后产生的最小行为效果，不改价格、需求、预算或订单。
   * 浏览中延长浏览截止分钟（回答“再逛逛”的耐心）；已进入选购/候队流程则延长耐心截止分钟。
   * 每名顾客只可能获得一次咨询回答（应用层去重），这里仍按“到店/当前状态窗口 + 咨询加成上限”封顶，
   * 既避免重复调用无限叠加，也保证导出的快照仍满足 restoreSnapshot 的时长上界。
   */
  public applyConsultationHelp(customerId: string, atMinute: number, bonusMinutes: number): boolean {
    if (!Number.isSafeInteger(atMinute) || atMinute < 0 || atMinute > this.atMinute) return false;
    if (!Number.isSafeInteger(bonusMinutes) || bonusMinutes < 0 || bonusMinutes > CONSULTATION_HELP_MAX_BONUS_MINUTES) return false;
    const index = this.active.findIndex((x) => x.id === customerId);
    if (index < 0) return false;
    const c = this.active[index]!;
    if (atMinute < c.arrivedAtMinute || c.status === "leaving" || c.status === "walking_to_browse") return false;
    const a = this.registry.getArchetype(c.archetypeId)!;
    if (c.status === "browsing") {
      const browseUntilMinute = Math.min(c.browseUntilMinute + bonusMinutes, c.arrivedAtMinute + a.browsingMinutesMax + CONSULTATION_HELP_MAX_BONUS_MINUTES);
      if (browseUntilMinute !== c.browseUntilMinute) this.active[index] = copy({ ...c, browseUntilMinute });
      return true;
    }
    const deadline = Math.min(c.patienceDeadlineMinute + bonusMinutes, c.statusSinceMinute + a.patienceMinutesMax + CONSULTATION_HELP_MAX_BONUS_MINUTES+(this.foodMode?60:0));
    const patienceDeadlineMinute = this.foodMode?Math.max(c.patienceDeadlineMinute,deadline):deadline;
    if (patienceDeadlineMinute !== c.patienceDeadlineMinute) this.active[index] = copy({ ...c, patienceDeadlineMinute });
    return true;
  }

  public advanceTo(targetMinute: number): void {
    if (!Number.isSafeInteger(targetMinute) || targetMinute < this.atMinute) throw new Error("CUSTOMER_INVALID_TIME_ADVANCE");
    while (this.atMinute < targetMinute) { this.atMinute += 1; this.advanceExisting(); this.maybeSpawn(); }
  }
  private advanceExisting(): void {
    const t = this.atMinute;this.processingCrowd=this.crowd;
    if(this.crowd){
      this.crowdPositions=new Map(this.active.map(c=>[c.id,sampleJourneyPosition(this.route,c.journey)]));
      this.crowdClaims=new Map(this.active.filter(c=>c.status!=="leaving").map(c=>[c.id,c.journey.path.at(-1)!]));this.crowdTrails=[];
    }
    const kept: StoreCustomerRecord[] = [];
    for (const current of this.active) {
      let c: StoreCustomerRecord = this.observe(current);
      // TASK-015D：closing/closed 时，未产生订单的顾客停止新购物意图，走既有 leaving 生命周期；
      // 已预留/已入队（orderId 非空）的顾客继续排队、收银、耐心超时与超时取消逻辑。
      if(c.foodJourney&&c.status!=="leaving"&&c.status!=="walking_to_queue"&&c.status!=="queued"){
        kept.push(this.advanceFood(c,t));continue;
      }
      if (!this.spawningEnabled && c.orderId === null && c.status !== "leaving") {
        kept.push(this.startLeaving(c, t, "store_closing"));
        continue;
      }
      if (c.status === "leaving") {
        c = this.move(c);
        if (c.leavingUntilMinute !== null && t >= c.leavingUntilMinute && (isJourneyArrived(c.journey)||(this.crowd&&t>=c.statusSinceMinute+45))) {this.rate(c);if(c.foodJourney&&this.food?.getVisit(c.id)&&!this.food.finalizeVisit(c.id))throw Error("CUSTOMER_FOOD_FINALIZE_FAILED");this.crowdPositions.delete(c.id);continue;}
        kept.push(c); continue;
      }
      if (c.status === "walking_to_browse") {
        c = this.move(c);
        if (isJourneyArrived(c.journey)) c = { ...c, status: "browsing", statusSinceMinute: t, browseUntilMinute: t + c.browsingMinutes };
        else if(this.crowd&&t>=c.arrivedAtMinute+45)c=this.leaveWithoutOrder(c,t,"patience_exhausted");
        kept.push(c); continue;
      }
      if (c.status === "browsing") {
        if (t >= c.browseUntilMinute) { const decided = this.decide(c, t); kept.push(decided); }
        else kept.push(c);
        continue;
      }
      if(c.foodJourney&&c.orderId!==null&&(c.status==="walking_to_queue"||c.status==="queued")){
        const link=this.gateway.inspect(c.orderId);
        if(link?.status==="cancelled"){
          this.queue.leave(c.id);kept.push(this.abandonFood(c,t,"queue_timeout"));continue;
        }
      }
      if (c.status === "walking_to_shelf" || c.status === "walking_to_queue") {
        c = this.move(c);
        if (isJourneyArrived(c.journey)) {
          if (c.status === "walking_to_shelf") c = { ...c, status: "selecting", statusSinceMinute: t };
          else { c = { ...c, status: "queued", statusSinceMinute: t }; this.queue.markArrived(c.id); }
        }
        if (c.status === "walking_to_shelf" || c.status === "walking_to_queue" || c.status === "queued") {
          if (this.patienceExpired(c, t)) { kept.push(this.crowd&&c.orderId===null?this.leaveWithoutOrder(c,t,"patience_exhausted"):this.timeout(c, t)); continue; }
        }
        kept.push(c); continue;
      }
      if (c.status === "selecting") {
        if (t >= c.patienceDeadlineMinute) { kept.push(this.leaveWithoutOrder(c, t, "patience_exhausted")); continue; }
        if(this.crowd&&t<c.statusSinceMinute+3){kept.push(c);continue;}
        kept.push(this.tryPurchase(c, t)); continue;
      }
      if (c.status === "waiting_for_queue") {
        if(this.crowd)c={...c,crowdWaitMinutes:(c.crowdWaitMinutes??0)+1};
        if (t >= c.patienceDeadlineMinute) { kept.push(this.leaveWithoutOrder(c, t, "patience_exhausted")); continue; }
        kept.push(this.tryPurchase(c, t)); continue;
      }
      if (c.status === "queued") {
        if(this.crowd&&c.orderId&&this.gateway.inspect(c.orderId)?.status!=="serving")c={...c,crowdWaitMinutes:(c.crowdWaitMinutes??0)+1};
        if (this.patienceExpired(c, t)) { kept.push(this.timeout(c, t)); continue; }
        kept.push(c); continue;
      }
      kept.push(c);
    }
    this.active = kept;this.processingCrowd=false;
    this.reconcileQueue();
  }

  /** Only the explicit v11 mode excludes a bounded, estimated normal walk from waiting patience. */
  private travelAllowance(journey:CustomerJourneyState):number{
    return this.foodMode?Math.min(30,Math.ceil(remainingJourneyDistance(this.route,journey)/64)):0;
  }
  private foodClaim(c:StoreCustomerRecord,pointIds:readonly string[]):string|null{
    return this.claimPoint(pointIds,c.id,c.journey.path[c.journey.targetIndex]!);
  }
  private foodWait(c:StoreCustomerRecord):StoreCustomerRecord{return {...c,crowdWaitMinutes:(c.crowdWaitMinutes??0)+1};}
  private foodMoveTo(c:StoreCustomerRecord,pointId:string):StoreCustomerRecord|null{
    if(c.journey.path.at(-1)!==pointId){
      if(this.foodClaim(c,[pointId])===null)return null;
      c={...c,journey:this.redirect(c,pointId)};
    }
    return this.move(c);
  }
  private departPaidFood(c:StoreCustomerRecord,t:number):StoreCustomerRecord{
    const journey=this.redirect(c,this.route.exitPointId);
    return {...c,foodJourney:c.foodJourney?{...c.foodJourney,addonOffer:null}:null,orderId:null,status:"leaving",statusSinceMinute:t,journey,leaveReason:null,leavingUntilMinute:t+Math.max(1,Math.ceil(remainingJourneyDistance(this.route,journey)/64))};
  }
  private abandonFood(c:StoreCustomerRecord,t:number,reason:StoreLeaveReason):StoreCustomerRecord{
    this.food?.cancelVisit(c.id,t);
    return c.foodJourney?.mealPaid?this.departPaidFood(c,t):this.startLeaving({...c,orderId:null},t,reason);
  }
  private queueFoodOrder(c:StoreCustomerRecord,t:number,orderId:string,deadline:number):StoreCustomerRecord{
    if(this.queue.isFull()||this.queue.join(c.id,t)<0)return this.foodWait(c);
    const target=this.queue.getQueuePointId(c.id)!;
    return {...c,orderId,status:"walking_to_queue",statusSinceMinute:t,patienceDeadlineMinute:deadline,journey:this.redirect(c,target)};
  }
  private advanceFood(c:StoreCustomerRecord,t:number):StoreCustomerRecord{
    const food=this.food;if(!food||!c.foodJourney)throw Error("CUSTOMER_FOOD_SERVICE_REQUIRED");
    const f=c.foodJourney,visit=food.getVisit(c.id),station=this.foodTargets().stations.find(q=>q.id===f.stationId);
    if(!this.spawningEnabled&&!f.mealPaid)return this.abandonFood(c,t,"store_closing");
    if(!this.spawningEnabled&&f.mealPaid&&c.status==="walking_to_food_addon")return this.abandonFood(c,t,"store_closing");
    if(c.status==="walking_to_food_order"){
      if(!station||t>=c.patienceDeadlineMinute)return this.abandonFood(c,t,"patience_exhausted");
      const moved=this.foodMoveTo(c,station.orderPointId);
      if(!moved)return this.foodWait(c);
      c=moved;
      if(!isJourneyArrived(c.journey))return c;
      const queueWalk=Math.max(0,...this.route.queuePointIds.map(id=>this.travelAllowance(this.redirect(c,id))));
      const v=food.requestMeal({customerId:c.id,stationId:f.stationId,recipeId:f.recipeId,budgetCents:c.budgetCents,dineIn:f.dineIn,patienceMinutes:c.patienceMinutes+queueWalk},t);
      return {...c,status:"waiting_for_food",statusSinceMinute:t,patienceDeadlineMinute:v.deadline};
    }
    if(!visit)throw Error("CUSTOMER_FOOD_VISIT_MISSING");
    if(visit.status==="cancelled")return f.mealPaid?this.departPaidFood(c,t):this.startLeaving({...c,orderId:null},t,visit.reason==="stockout"?"out_of_stock":visit.reason==="interrupted"||visit.reason==="station_missing"?"service_interrupted":"patience_exhausted");
    if(c.status==="waiting_for_food"){
      if(visit.status==="ready"){c={...c,orderId:visit.orderId};if(!this.queue.isFull())return this.queueFoodOrder(c,t,visit.orderId,visit.deadline);}
      return this.foodWait(c);
    }
    if(c.status==="walking_to_food_pickup"){
      if(!station)return this.abandonFood(c,t,"service_interrupted");
      const moved=this.foodMoveTo(c,station.pickupPointId);
      if(!moved)return this.foodWait(c);
      c=moved;if(!isJourneyArrived(c.journey))return c;
      if(!food.collectMeal(c.id,t))return this.foodWait(c);
      return f.dineIn?{...c,status:"waiting_for_seat",statusSinceMinute:t}:this.departPaidFood(c,t);
    }
    if(c.status==="waiting_for_seat"||c.status==="walking_to_food_seat"||c.status==="dining"){
      if(visit.status==="finished"){
        if(visit.reason!=="dined"||!this.spawningEnabled)return this.departPaidFood(c,t);
        return {...c,status:"walking_to_food_addon",statusSinceMinute:t,patienceDeadlineMinute:t+c.patienceMinutes,foodJourney:{...f,addonOffer:null}};
      }
      if(visit.status==="dining"){if(!isJourneyArrived(c.journey))c=this.move(c);return {...c,status:"dining",statusSinceMinute:c.status==="dining"?c.statusSinceMinute:t};}
      if(visit.status==="walking_to_seat"){
        const seat=this.foodTargets().seats.find(q=>q.id===visit.seatId);
        if(!seat)return this.abandonFood(c,t,"service_interrupted");
        const moved=this.foodMoveTo(c,seat.pointId);
        return moved?{...moved,status:"walking_to_food_seat",statusSinceMinute:c.status==="walking_to_food_seat"?c.statusSinceMinute:t}:this.foodWait(c);
      }
      return this.foodWait(c);
    }
    if(c.status==="walking_to_food_addon"){
      if(t>=c.patienceDeadlineMinute)return this.abandonFood(c,t,"patience_exhausted");
      if(f.addonOffer){
        c=this.move(c);if(!isJourneyArrived(c.journey))return c;
        food.selectAddon(c.id,f.addonOffer,t);
        return {...c,foodJourney:{...f,addonOffer:null}};
      }
      const offers=food.getAddonOffers(c.id);
      for(const offer of offers){
        const access=this.route.shelfAccessPoints.find(a=>a.containerId===offer.containerId);
        const target=access?this.foodClaim(c,access.ports?.map(p=>p.pointId)??[access.pointId]):null;
        if(target){const journey=this.redirect(c,target);
          return {...c,foodJourney:{...f,addonOffer:offer},journey,patienceDeadlineMinute:Math.min(c.statusSinceMinute+c.patienceMinutes+60,c.patienceDeadlineMinute+this.travelAllowance(journey))};
        }
      }
      if(offers.length>0)return this.foodWait(c);
      if(this.queue.isFull())return this.foodWait(c);
      const order=food.reserveAddonOrder(c.id,t);
      return order?this.queueFoodOrder(c,t,order.orderId,t+c.patienceMinutes+Math.max(0,...this.route.queuePointIds.map(id=>this.travelAllowance(this.redirect(c,id))))):this.departPaidFood(c,t);
    }
    throw Error("CUSTOMER_FOOD_PHASE");
  }
  private timeout(c: StoreCustomerRecord, t: number): StoreCustomerRecord {
    if(c.foodJourney){this.queue.leave(c.id);return this.abandonFood(c,t,"queue_timeout");}
    if (c.orderId !== null) {
      try { this.gateway.cancel(c.orderId); } catch { /* 保留订单ID，不静默释放；快照/后续核对会拒绝孤立预留 */ }
    }
    this.queue.leave(c.id);
    return this.startLeaving({ ...c, orderId: null }, t, "queue_timeout");
  }
  /**
   * 收银台已实际进入 serving 的订单由收银服务计时，不再按候队耐心倒计时取消；
   * 否则顾客会在自动收银中途被模拟超时取消，导致收银服务无法结算并卡住整条队列。
   * 尚未开始服务的 walking_to_queue/queued 仍按截止分钟超时。
   */
  private patienceExpired(c: StoreCustomerRecord, t: number): boolean {
    if (t < c.patienceDeadlineMinute) return false;
    if (c.orderId !== null) {
      try { if (this.gateway.inspect(c.orderId)?.status === "serving") return false; } catch { /* 无法确认时仍按超时处理，不吞掉异常订单 */ }
    }
    return true;
  }
  private leaveWithoutOrder(c: StoreCustomerRecord, t: number, reason: CustomerLeaveReason): StoreCustomerRecord {
    return this.startLeaving({ ...c, orderId: null }, t, reason);
  }
  private startLeaving(c: StoreCustomerRecord, t: number, reason: StoreLeaveReason): StoreCustomerRecord {
    this.lastLeaveReason = reason;
    this.leftCounts[reason] += 1;
    const journey=this.redirect(c,this.route.exitPointId);
    const remaining = remainingJourneyDistance(this.route, journey);
    return { ...c, status: "leaving", statusSinceMinute: t, leaveReason: reason, journey,
      leavingUntilMinute: t + Math.max(1, Math.ceil(remaining / 64)), patienceDeadlineMinute: c.patienceDeadlineMinute };
  }
  private decide(c: StoreCustomerRecord, t: number): StoreCustomerRecord {
    if(this.crowd&&c.plan&&c.intent){
      if(t>=c.patienceDeadlineMinute)return this.leaveWithoutOrder(c,t,"patience_exhausted");
      return this.crowdSeekShelf(c,t);
    }
    if(this.foodMode&&this.food&&this.foodTargets().stations.length&&this.random.nextUint32()%100<45){
      const recipe=this.food.chooseRecipe(c.budgetCents,this.random.nextUint32()/4294967296);
      if(recipe){
        const targets=this.foodTargets().stations;
        const id=this.claimPoint(targets.map(x=>x.orderPointId),c.id,c.journey.path[c.journey.targetIndex]!);
        const station=targets.find(x=>x.orderPointId===id)??targets.slice().sort((a,b)=>this.travelAllowance(this.redirect(c,a.orderPointId))-this.travelAllowance(this.redirect(c,b.orderPointId))||a.id.localeCompare(b.id))[0];
        if(station){
          const allowance=this.travelAllowance(this.redirect(c,station.orderPointId));
          return {...c,status:"walking_to_food_order",statusSinceMinute:t,patienceDeadlineMinute:t+this.initialPatience(c)+allowance,foodJourney:{stationId:station.id,recipeId:recipe.id,dineIn:recipe.kind==="main"||this.food.getAvailableSeats().length>0&&this.random.nextUint32()%100<70,mealPaid:false,addonOffer:null},journey:id?this.redirect(c,id):c.journey};
        }
      }
    }
    const a = this.registry.getArchetype(c.archetypeId)!; const offers = this.query.getShelfOffers(c.shopId);
    const categoryChoice = pickWeighted(this.random, Object.entries(a.preferredCategoryWeights).map(([categoryId, weight]) => ({ key: categoryId, weight: weight * Math.max(0, this.policy.categoryDemandMultiplierBps?.(c.shopId, categoryId) ?? 10000), value: categoryId })));
    if (categoryChoice === null) return this.leaveWithoutOrder(c, t, "no_matching_items");
    const desired = integerInRange(this.random, a.purchaseQuantityMin, a.purchaseQuantityMax);
    const intent: CustomerIntent = { categoryId: categoryChoice, desiredQuantity: desired };
    const patienceDeadlineMinute = t + this.initialPatience(c);
    const inCategory = offers.filter((o) => o.categoryId === categoryChoice).sort((x, y) => x.itemId < y.itemId ? -1 : x.itemId > y.itemId ? 1 : 0);
    if (!inCategory.some((o) => o.availableQuantity > 0)) return this.leaveWithoutOrder({ ...c, intent, patienceDeadlineMinute }, t, "out_of_stock");
    const acceptable = inCategory.filter((o) => this.accepts(c, o) && o.availableQuantity > 0);
    if (acceptable.length === 0) return this.leaveWithoutOrder({ ...c, intent, patienceDeadlineMinute }, t, "price_too_high");
    // TASK-011D/012E：购买权重由装饰策略（assess.demandMultiplierBps）提供；店外 first_purchase_intent
    // 仅在顾客首次选购（nextOrderAttempt===1）进入权重乘区，不修改任何随机源或存档结构。
    const chosen = pickWeighted(this.random, acceptable.map((o) => {
      const firstIntentBps = c.nextOrderAttempt === 1
        ? Math.max(0, this.policy.firstPurchaseIntentMultiplierBps?.(c.shopId, o) ?? 10000)
        : 10000;
      return {
        key: o.itemId,
        weight: (a.preferredCategoryWeights[categoryChoice] ?? 0) * Math.max(1, this.policy.assess(c.shopId, o).demandMultiplierBps) * Math.max(1, firstIntentBps) * (this.crowd?Math.max(0,Math.min(20000,Math.round(this.experiencePolicy.offerWeightBps?.(c,o)??10000)))/10000:1),
        value: o,
      };
    }));
    if (chosen === null) return this.leaveWithoutOrder({ ...c, intent, patienceDeadlineMinute }, t, "price_too_high");
    const affordable = chosen.actualPriceCents > 0 ? Math.floor(c.budgetCents / chosen.actualPriceCents) : 0;
    const quantity = Math.min(desired, chosen.availableQuantity, affordable);
    if (quantity <= 0) return this.leaveWithoutOrder({ ...c, intent, patienceDeadlineMinute }, t, "budget_insufficient");
    // TASK-011D：local_patience_bonus 只作用于范围内目标商品的选购计划：按耐心倍率延长离店截止。
    const patienceBps = Math.max(0, this.policy.patienceMultiplierBps?.(c.shopId, chosen) ?? 10000);
    const extraPatienceMinutes = patienceBps > 10000
      ? Math.min(CONSULTATION_HELP_MAX_BONUS_MINUTES, Math.ceil(c.patienceMinutes * (patienceBps - 10000) / 10000))
      : 0;
    const planPatienceDeadlineMinute = patienceDeadlineMinute + extraPatienceMinutes;
    const plan: CustomerShoppingPlan = { customerId: c.id, lines: [{ itemId: chosen.itemId, containerId: chosen.containerId, quantity, quotedUnitPriceCents: chosen.actualPriceCents }], estimatedTotalCents: quantity * chosen.actualPriceCents };
    const access = this.route.shelfAccessPoints.find((x) => x.containerId === chosen.containerId);
    if (access === undefined) return this.leaveWithoutOrder({ ...c, intent, patienceDeadlineMinute }, t, "out_of_stock");
    const from=c.journey.path[c.journey.targetIndex]!;
    const target=this.crowd?this.claimPoint(access.ports?.map(p=>p.pointId)??[access.pointId],c.id,from):access.pointId;
    if(target===null)return {...c,intent,plan,patienceDeadlineMinute:planPatienceDeadlineMinute,crowdWaitMinutes:(c.crowdWaitMinutes??0)+1};
    const journey=this.redirect(c,target);
    return { ...c, status: "walking_to_shelf", statusSinceMinute: t, intent, plan, patienceDeadlineMinute: planPatienceDeadlineMinute+this.travelAllowance(journey),
      journey };
  }
  private crowdSeekShelf(c:StoreCustomerRecord,t:number):StoreCustomerRecord {
    const access=this.route.shelfAccessPoints.find(x=>x.containerId===c.plan?.lines[0]?.containerId);
    const target=access?this.claimPoint(access.ports?.map(p=>p.pointId)??[access.pointId],c.id,c.journey.path[c.journey.targetIndex]!):null;
    if(!target)return {...c,crowdWaitMinutes:(c.crowdWaitMinutes??0)+1};
    const journey=this.redirect(c,target);
    return {...c,status:"walking_to_shelf",statusSinceMinute:t,journey,patienceDeadlineMinute:c.patienceDeadlineMinute+this.travelAllowance(journey)};
  }
  private accepts(c: StoreCustomerRecord, o: ShelfOffer): boolean {
    const assessment = this.policy.assess(c.shopId, o);
    const limit = Number(BigInt(o.referencePriceCents) * BigInt(c.priceToleranceBps) * BigInt(assessment.priceAcceptanceMultiplierBps) / BigInt(100000000));
    return assessment.demandMultiplierBps > 0 && o.actualPriceCents <= limit;
  }
  private tryPurchase(c: StoreCustomerRecord, t: number): StoreCustomerRecord {
    if (this.queue.isFull()) {
      if(this.crowd)return {...c,status:"waiting_for_queue",statusSinceMinute:t,crowdWaitMinutes:(c.crowdWaitMinutes??0)+(c.status==="waiting_for_queue"?0:1)};
      if (c.status === "walking_to_shelf") return { ...c, status: "waiting_for_queue", statusSinceMinute: t };
      return c;
    }
    const plan = c.plan; const line = plan?.lines[0];
    if (plan === null || line === undefined) return this.leaveWithoutOrder(c, t, "out_of_stock");
    const offers = this.query.getShelfOffers(c.shopId);
    // 同一商品可因自动补货分布在多个货架；必须按计划锁定的货架找到对应报价，不能只按商品ID取首个报价。
    const offer = offers.find((o) => o.itemId === line.itemId && o.containerId === line.containerId);
    if (offer === undefined || offer.availableQuantity < line.quantity) return this.leaveWithoutOrder(c, t, "out_of_stock");
    if (!this.accepts(c, offer)) return this.leaveWithoutOrder(c, t, "price_too_high");
    if (offer.actualPriceCents * line.quantity > c.budgetCents) return this.leaveWithoutOrder(c, t, "budget_insufficient");
    const attempt = c.nextOrderAttempt; const orderId = `store_order_${c.shopId}_${c.id}_${attempt}`;
    try {
      this.gateway.reserve({ orderId, shopId: c.shopId, customerId: c.id, lines: [{ itemId: line.itemId, containerId: line.containerId, quantity: line.quantity }] });
    } catch { return this.leaveWithoutOrder(c, t, "out_of_stock"); }
    if (this.queue.isFull()) { try { this.gateway.cancel(orderId); } catch { /* 不吞掉孤立预留 */ } return { ...c, status: "waiting_for_queue", statusSinceMinute: t, nextOrderAttempt: attempt + 1 }; }
    const seat = this.queue.join(c.id, t);
    if (seat < 0) { try { this.gateway.cancel(orderId); } catch { /* 不吞掉孤立预留 */ } return { ...c, status: "waiting_for_queue", statusSinceMinute: t, nextOrderAttempt: attempt + 1 }; }
    const queuePointId = this.queue.getQueuePointId(c.id)!;
    const journey=this.redirect(c,queuePointId);
    return { ...c, status: "walking_to_queue", statusSinceMinute: t, orderId, nextOrderAttempt: attempt + 1, journey,patienceDeadlineMinute:c.patienceDeadlineMinute+this.travelAllowance(journey) };
  }
  private reconcileQueue(): void {
    // 队首离开后仅让后续顾客在到达当前点时逐段前移；绝不瞬移、不改变FIFO顺序。
    for (let i = 0; i < this.active.length; i += 1) {
      const c = this.active[i]!; if (c.status !== "queued" && c.status !== "walking_to_queue") continue;
      const target = this.queue.getQueuePointId(c.id); if (target === null) continue;
      if (c.journey.path[c.journey.path.length - 1] === target) continue;
      this.queue.getEntry(c.id);
      const journey = this.redirect(c,target);
      if (isJourneyArrived(journey)) {
        this.queue.markArrived(c.id);
        this.active[i] = { ...c, status: "queued", statusSinceMinute: this.atMinute, journey };
        continue;
      }
      this.active[i] = { ...c, status: "walking_to_queue", statusSinceMinute: this.atMinute, journey };
    }
  }
  /** 后续 TASK-007C 完成合法收银后调用：订单已结算，不 Cancel，仅移除队列并走出口。 */
  public releaseServedCustomer(customerId: string): boolean {
    const c = this.active.find((x) => x.id === customerId);
    if (c === undefined || c.status !== "queued" || c.orderId === null) return false;
    if (this.queue.getServiceableHead()?.customerId !== customerId) return false;
    if(c.foodJourney){
      if(!this.food)throw Error("CUSTOMER_FOOD_SERVICE_REQUIRED");
      this.queue.leave(customerId);
      const index=this.active.findIndex(x=>x.id===customerId);
      if(c.foodJourney.mealPaid){this.active[index]=this.departPaidFood(c,this.atMinute);this.reconcileQueue();return true;}
      if(!this.food.notifyCheckout(customerId,this.atMinute))throw Error("CUSTOMER_FOOD_CHECKOUT_LINK");
      this.servedCount++;
      const foodJourney={...c.foodJourney,mealPaid:true};
      this.active[index]={...c,foodJourney,orderId:null,status:"walking_to_food_pickup",statusSinceMinute:this.atMinute,patienceDeadlineMinute:this.atMinute+c.patienceMinutes};
      this.reconcileQueue();return true;
    }
    this.servedCount += 1;
    this.queue.leave(customerId);
    const journey=this.redirect(c,this.route.exitPointId);
    const index = this.active.findIndex((x) => x.id === customerId);
    this.active[index] = { ...c, orderId: null, status: "leaving", statusSinceMinute: this.atMinute, journey,
      leavingUntilMinute: this.atMinute + Math.max(1, Math.ceil(remainingJourneyDistance(this.route, journey) / 64)) };
    this.reconcileQueue(); return true;
  }
  /** TASK-007C 服务中断策略：取消订单后顾客进入离店；先清队列再沿出口路线走，不产生收入。 */
  public interruptQueuedCustomer(customerId: string): boolean {
    const c = this.active.find((x) => x.id === customerId);
    if (c === undefined || c.orderId === null || this.queue.indexOf(customerId) < 0) return false;
    if(c.foodJourney){this.queue.leave(customerId);this.active[this.active.findIndex(x=>x.id===customerId)]=this.abandonFood(c,this.atMinute,"service_interrupted");this.reconcileQueue();return true;}
    try { this.gateway.cancel(c.orderId); } catch { return false; }
    this.queue.leave(customerId);
    const journey=this.redirect(c,this.route.exitPointId);
    const index = this.active.findIndex((x) => x.id === customerId);
    this.lastLeaveReason = "service_interrupted";
    this.leftCounts.service_interrupted += 1;
    this.active[index] = { ...c, orderId: null, status: "leaving", statusSinceMinute: this.atMinute, leaveReason: "service_interrupted", journey,
      leavingUntilMinute: this.atMinute + Math.max(1, Math.ceil(remainingJourneyDistance(this.route, journey) / 64)) };
    this.reconcileQueue(); return true;
  }
  private maybeSpawn(): void {
    if (!this.spawningEnabled) return; // TASK-015D：打烊中/已打烊不生成新顾客（不消费随机）
    const r = this.registry.config.spawnRules;
    const activeLimit=this.getEffectiveActiveLimit();
    if (this.atMinute % r.checkIntervalMinutes !== 0) return;
    const minuteOfDay = this.atMinute % 1440;
    if (minuteOfDay < r.visitStartMinuteOfDay || minuteOfDay >= r.visitEndMinuteOfDay || this.active.length >= activeLimit) return;
    const spawnMultiplierBps = Math.max(0, this.policy.spawnProbabilityMultiplierBps?.(this.registry.config.shopId) ?? 10000);
    const ramp=r.openingTraffic;
    const baseBps=!ramp ? r.spawnProbabilityBps : this.sequence===0 ? ramp.firstCheckBps
      : Math.min(ramp.ceilingBps,r.spawnProbabilityBps+Math.floor(this.atMinute/1440)*ramp.dailyStepBps);
    const effectiveSpawnProbabilityBps = Math.max(0, Math.min(10000, Math.round(baseBps * spawnMultiplierBps / 10000)));
    for (let i = 0; i < r.maxSpawnPerCheck && this.active.length < activeLimit; i += 1) {
      let crowdBrowse:string|null=null;
      if(this.crowd){
        const entry=this.route.points.find(p=>p.id===this.route.entrancePointId)!.position;
        if(this.active.some(c=>{const p=sampleJourneyPosition(this.route,c.journey);return Math.hypot(p.x-entry.x,p.y-entry.y)<CUSTOMER_CROWD_DIAMETER-1e-6;}))break;
        this.crowdClaims=new Map(this.active.filter(c=>c.status!=="leaving").map(c=>[c.id,c.journey.path.at(-1)!]));
        crowdBrowse=this.claimPoint(this.route.waitingPointIds,"spawn",this.route.entrancePointId);if(!crowdBrowse)break;
      }
      if (spawnMultiplierBps <= 0 || (this.random.nextUint32() % 10000) >= effectiveSpawnProbabilityBps) continue;
      const archetypeWeights = this.registry.getArchetypes().map((x) => ({
        key: x.id,
        weight: x.spawnWeight * Math.max(0, this.policy.archetypeSpawnWeightMultiplierBps?.(this.registry.config.shopId, x.id) ?? 10000) / 10000,
        value: x,
      }));
      const a = pickWeighted(this.random, archetypeWeights); if (a === null) return;
      this.sequence += 1; const id = `customer_${String(this.sequence).padStart(6, "0")}`;
      const budgetCents = integerInRange(this.random, a.budgetMinCents, a.budgetMaxCents);
      const tolerance = integerInRange(this.random, a.priceToleranceMinBps, a.priceToleranceMaxBps);
      const browsingMinutes = integerInRange(this.random, a.browsingMinutesMin, a.browsingMinutesMax);
      const patienceMinutes = integerInRange(this.random, a.patienceMinutesMin, a.patienceMinutesMax);
      const browsePoint = crowdBrowse??this.route.waitingPointIds[(this.sequence - 1) % this.route.waitingPointIds.length]!;
      const journey = createCustomerJourney(this.route, this.route.entrancePointId, browsePoint);
      this.active.push(copy({ id, archetypeId: a.id, shopId: this.registry.config.shopId, arrivedAtMinute: this.atMinute,
        status: "walking_to_browse", statusSinceMinute: this.atMinute, journey, browsingMinutes, browseUntilMinute: 0,
        patienceMinutes, patienceDeadlineMinute: 0, budgetCents, priceToleranceBps: tolerance, nextOrderAttempt: 1,
        orderId: null, intent: null, plan: null, leaveReason: null, leavingUntilMinute: null,...(this.crowd?{crowdWaitMinutes:0,crowdComfort:0}:{}),...(this.foodMode?{foodJourney:null}:{}) }));
    }
  }
  public getCustomerLocation(customerId: string): WorldPosition | null {
    if(this.processingCrowd&&this.crowdPositions.has(customerId))return this.crowdPositions.get(customerId)!;
    const c = this.active.find((x) => x.id === customerId); return c ? sampleJourneyPosition(this.route, c.journey) : null;
  }
  public exportSnapshot(): StoreCustomerSnapshot {
    // TASK-015D：store_closing 计入统计，但为 0 时省略键，保持旧档（无该键）严格 round-trip；
    // 非零时写入，restore 对缺键按 0 兼容。
    const leftByReason: Record<string, number> = { ...this.leftCounts };
    if (this.leftCounts.store_closing === 0) delete leftByReason.store_closing;
    return { schemaVersion: this.foodMode?4:this.crowd?3:2,...(this.foodMode?{foodMode:"prepared-food-v1" as const}:{}),...(this.crowd?{crowdMode:"crowd-v1" as const,experience:this.experience.map(r=>({...r}))}:{}), shopId: this.registry.config.shopId, lastProcessedMinute: this.atMinute, nextCustomerSequence: this.sequence + 1,
      active: this.active.map(copy), queue: this.queue.exportSnapshot(), lastLeaveReason: this.lastLeaveReason,
      statistics: { arrivals: this.sequence, served: this.servedCount, leftByReason: leftByReason as unknown as Readonly<Record<StoreLeaveReason, number>> } };
  }
  public restoreSnapshot(raw: unknown): void {
    const fail = (d: string): never => { throw new Error(`INVALID_STORE_CUSTOMER_SNAPSHOT:${d}`); };
    if (!plain(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== (this.foodMode?4:this.crowd?3:2) || (this.foodMode?s.foodMode!=="prepared-food-v1":s.foodMode!==undefined) || (this.crowd?s.crowdMode!=="crowd-v1"||!Array.isArray(s.experience):s.crowdMode!==undefined||s.experience!==undefined) || s.shopId !== this.registry.config.shopId || !Number.isSafeInteger(s.lastProcessedMinute) || (s.lastProcessedMinute as number) < 0
      || !Number.isSafeInteger(s.nextCustomerSequence) || (s.nextCustomerSequence as number) < 1 || !Array.isArray(s.active)) fail("header");
    const last = s.lastProcessedMinute as number; const nextSeq = s.nextCustomerSequence as number; const rules = this.registry.config.spawnRules;
    if ((s.active as unknown[]).length > rules.maxActiveCustomers) fail("activeLimit");
    const legacyReasons: readonly StoreLeaveReason[] = ["out_of_stock", "price_too_high", "budget_insufficient", "no_matching_items", "patience_exhausted", "queue_timeout", "service_interrupted"];
    const reasons: readonly StoreLeaveReason[] = [...legacyReasons, "store_closing"];
    if (s.lastLeaveReason !== null && !reasons.includes(s.lastLeaveReason as StoreLeaveReason)) fail("lastLeaveReason");
    if (!plain(s.statistics)) fail("statistics");
    const rawStats = s.statistics as Record<string, unknown>;
    if (!Number.isSafeInteger(rawStats.arrivals) || (rawStats.arrivals as number) < 0
      || !Number.isSafeInteger(rawStats.served) || (rawStats.served as number) < 0 || !plain(rawStats.leftByReason)) fail("statistics");
    const rawLeft = rawStats.leftByReason as Record<string, unknown>;
    const savedLeft: Record<StoreLeaveReason, number> = { out_of_stock: 0, price_too_high: 0, budget_insufficient: 0, no_matching_items: 0, patience_exhausted: 0, queue_timeout: 0, service_interrupted: 0, store_closing: 0 };
    let leftTotal = 0;
    for (const reason of legacyReasons) {
      const count = rawLeft[reason];
      if (!Number.isSafeInteger(count) || (count as number) < 0) fail("leftStats");
      savedLeft[reason] = count as number; leftTotal += count as number;
    }
    // TASK-015D 新增 store_closing；旧快照缺省按 0 读取（其余计数仍严格校验）。
    if (Object.prototype.hasOwnProperty.call(rawLeft, "store_closing")) {
      const closingCount = rawLeft.store_closing;
      if (!Number.isSafeInteger(closingCount) || (closingCount as number) < 0) fail("leftStats");
      savedLeft.store_closing = closingCount as number;
      leftTotal += closingCount as number;
    }
    const tempQueue = new CustomerCheckoutQueue(this.queue.capacity, this.route.queuePointIds);
    try { tempQueue.restoreSnapshot(s.queue); } catch { fail("queue"); }
    const active: StoreCustomerRecord[] = []; const ids = new Set<string>(); const orderIds = new Set<string>(); let maxSeq = 0;
    for (const value of s.active as unknown[]) {
      if (!plain(value)) fail("record"); const c = value as unknown as StoreCustomerRecord;
      if (typeof c.id !== "string" || !/^customer_\d{6}$/.test(c.id) || ids.has(c.id)) fail("customerId");
      const suffix = Number(c.id.slice(9)); if (!Number.isSafeInteger(suffix) || suffix <= 0 || suffix >= nextSeq) fail("sequence"); maxSeq = Math.max(maxSeq, suffix);
      const a = typeof c.archetypeId === "string" ? this.registry.getArchetype(c.archetypeId) : null; if (a === null) fail("archetype");
      if (c.shopId !== this.registry.config.shopId) fail("shop");
      const statuses: readonly StoreCustomerStatus[] = ["walking_to_browse", "browsing", "walking_to_shelf", "selecting", "waiting_for_queue", "walking_to_queue", "queued", "leaving"];
      if (!statuses.includes(c.status)&&!(this.foodMode&&FOOD_JOURNEY_STATES.includes(c.status))) fail("status");
      if(this.foodMode){
        if(c.foodJourney===undefined)fail("foodJourneyMissing");
        if(c.foodJourney!=null){
          const f=c.foodJourney;
          if(!plain(f)||Object.keys(f).sort().join(",")!=="addonOffer,dineIn,mealPaid,recipeId,stationId"||typeof f.stationId!=="string"||!f.stationId||typeof f.recipeId!=="string"||!f.recipeId||typeof f.dineIn!=="boolean"||typeof f.mealPaid!=="boolean")fail("foodJourney");
          const o=f.addonOffer;if(o!==null&&(!plain(o)||Object.keys(o).sort().join(",")!=="containerId,itemId,unitPriceCents"||typeof o.containerId!=="string"||typeof o.itemId!=="string"||!Number.isSafeInteger(o.unitPriceCents)||o.unitPriceCents<=0))fail("foodAddon");
          if(!FOOD_JOURNEY_STATES.includes(c.status)&&!["walking_to_queue","queued","leaving"].includes(c.status))fail("foodPhase");
          if(["walking_to_food_pickup","waiting_for_seat","walking_to_food_seat","dining","walking_to_food_addon"].includes(c.status)&&!f.mealPaid)fail("unpaidFoodPhase");
          if(c.intent!==null||c.plan!==null)fail("foodNormalPlan");
          if(f.addonOffer!==null&&c.status!=="walking_to_food_addon")fail("foodAddonPhase");
        }else if(FOOD_JOURNEY_STATES.includes(c.status))fail("foodPhaseWithoutVisit");
      }else if(c.foodJourney!==undefined)fail("foodLegacyField");
      if(this.crowd?(!Number.isSafeInteger(c.crowdWaitMinutes)||c.crowdWaitMinutes!<0||!!(c.crowdWaitMinutes!>last-c.arrivedAtMinute+1)||!Number.isSafeInteger(c.crowdComfort)||c.crowdComfort!<0||c.crowdComfort!>7):c.crowdWaitMinutes!==undefined||c.crowdComfort!==undefined)fail("crowdFields");
      if (!Number.isSafeInteger(c.arrivedAtMinute) || c.arrivedAtMinute < 0 || c.arrivedAtMinute > last || !Number.isSafeInteger(c.statusSinceMinute) || c.statusSinceMinute < c.arrivedAtMinute || c.statusSinceMinute > last) fail("time");
      if (!Number.isSafeInteger(c.budgetCents) || c.budgetCents < a!.budgetMinCents || c.budgetCents > a!.budgetMaxCents || !Number.isSafeInteger(c.priceToleranceBps) || c.priceToleranceBps < a!.priceToleranceMinBps || c.priceToleranceBps > a!.priceToleranceMaxBps) fail("budgetTolerance");
      if (!Number.isSafeInteger(c.browsingMinutes) || c.browsingMinutes < a!.browsingMinutesMin || c.browsingMinutes > a!.browsingMinutesMax
        || !Number.isSafeInteger(c.patienceMinutes) || c.patienceMinutes < a!.patienceMinutesMin || c.patienceMinutes > a!.patienceMinutesMax
        // TASK-008D：回答咨询可能把当前截止分钟延长 consultationAnswerBonusMinutes（≤60），上界随之放宽但仍封顶。
        || !Number.isSafeInteger(c.browseUntilMinute) || c.browseUntilMinute < 0
        || c.browseUntilMinute > (this.crowd?last:c.arrivedAtMinute) + a!.browsingMinutesMax + CONSULTATION_HELP_MAX_BONUS_MINUTES
        || !Number.isSafeInteger(c.patienceDeadlineMinute) || c.patienceDeadlineMinute < 0
        || c.patienceDeadlineMinute > c.statusSinceMinute + a!.patienceMinutesMax + CONSULTATION_HELP_MAX_BONUS_MINUTES+(this.foodMode?60:0)) fail("durations");
      let journey: CustomerJourneyState; try { journey = validateCustomerJourney(this.route, c.journey); } catch { return fail("journey"); }
      if (!this.crowd&&c.status === "walking_to_browse" && journey.path[0] !== this.route.entrancePointId) fail("walkStart");
      if (!Number.isSafeInteger(c.nextOrderAttempt) || c.nextOrderAttempt < 1) fail("attempt");
      if (c.orderId !== null) {
        if (typeof c.orderId !== "string" || orderIds.has(c.orderId)) fail("orderId"); orderIds.add(c.orderId);
        let link: CustomerOrderLink | null; try { link = this.gateway.inspect(c.orderId); } catch { link = null; }
        if (link === null || link.shopId !== c.shopId || link.customerId !== c.id || link.status !== "reserved") fail("orderLink");
        const verifiedLink = link as CustomerOrderLink;
        if (c.status !== "walking_to_queue" && c.status !== "queued" && !(c.foodJourney&&!c.foodJourney.mealPaid&&c.status==="waiting_for_food")) fail("orderStatus");
        if(c.foodJourney){
          const expected=c.foodJourney.mealPaid?`food_addon_${c.id}`:`food_order_${c.id}`;if(c.orderId!==expected||verifiedLink.lines.length<1||verifiedLink.lines.some(l=>l.quantity!==1||l.unitPriceCents<=0))fail("foodOrder");
        }else {
        const plan = c.plan; if (plan === null || plan.lines.length !== verifiedLink.lines.length) fail("orderPlan");
        const orderPlan = plan as CustomerShoppingPlan;
        for (let i = 0; i < verifiedLink.lines.length; i += 1) { const p = orderPlan.lines[i]!; const l = verifiedLink.lines[i]!; if (p.itemId !== l.itemId || p.containerId !== l.containerId || p.quantity !== l.quantity || l.unitPriceCents <= 0) fail("orderLine"); }
        }
        // TASK-011C 修复：校验必须针对刚读入的 tempQueue，而不是构造器/旧状态的 queue；
        // 否则从新运行时读档（queue 尚空）时任何在途预留订单都会误报 orderNotQueued。
        if (c.status==="waiting_for_food"?tempQueue.getEntry(c.id)!==null:tempQueue.getEntry(c.id)===null) fail("orderQueueMismatch");
      } else if (tempQueue.getEntry(c.id) !== null) fail("queuedWithoutOrder");
      if (c.status === "leaving") {
        if (c.orderId !== null || (!this.crowd&&c.leaveReason===null) || (c.leaveReason!==null&&!reasons.includes(c.leaveReason)) || !Number.isSafeInteger(c.leavingUntilMinute) || (c.leavingUntilMinute as number) < c.statusSinceMinute + 1) fail("leaving");
      } else if (c.leavingUntilMinute !== null || c.leaveReason !== null) fail("nonLeavingExit");
      if (c.status !== "leaving" && (c.intent !== null || c.plan !== null)) {
        if (!plain(c.intent) || typeof c.intent.categoryId !== "string" || !((a!.preferredCategoryWeights[c.intent.categoryId] ?? 0) > 0)
          || !Number.isSafeInteger(c.intent.desiredQuantity) || c.intent.desiredQuantity < a!.purchaseQuantityMin || c.intent.desiredQuantity > a!.purchaseQuantityMax || !plain(c.plan)) fail("intentPlan");
        const p = c.plan as CustomerShoppingPlan;
        if (p.customerId !== c.id || p.lines.length !== 1) fail("plan");
        const line = p.lines[0]!;
        if (typeof line.itemId !== "string" || typeof line.containerId !== "string" || !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || line.quantity > a!.purchaseQuantityMax
          || !Number.isSafeInteger(line.quotedUnitPriceCents) || line.quotedUnitPriceCents <= 0 || p.estimatedTotalCents !== line.quantity * line.quotedUnitPriceCents || p.estimatedTotalCents > c.budgetCents) fail("planValues");
      }
      if (!c.foodJourney&&["walking_to_shelf", "selecting", "waiting_for_queue", "walking_to_queue", "queued"].includes(c.status) && (c.intent === null || c.plan === null || c.patienceDeadlineMinute < c.statusSinceMinute)) fail("plannedState");
      active.push(copy(c)); ids.add(c.id);
    }
    if (maxSeq >= nextSeq) fail("nextSequence");
    for (const q of tempQueue.getEntries()) {
      const customer = active.find((x) => x.id === q.customerId); if (customer === undefined) fail("queueOrphan");
      const verifiedCustomer = customer as StoreCustomerRecord;
      if (verifiedCustomer.orderId === null || !["walking_to_queue","queued"].includes(verifiedCustomer.status)) fail("queueCustomerState");
    }
    const arrivals = rawStats.arrivals as number; const served = rawStats.served as number;
    if (served > arrivals || served + leftTotal > arrivals || arrivals - served - leftTotal > active.length) fail("statisticsBalance");
    if(this.crowd){
      const positions=active.map(c=>sampleJourneyPosition(this.route,c.journey));for(let i=0;i<positions.length;i++)for(let j=0;j<i;j++)if(Math.hypot(positions[i]!.x-positions[j]!.x,positions[i]!.y-positions[j]!.y)<CUSTOMER_CROWD_DIAMETER-1e-6)fail("crowdOverlap");
      const rated=new Set<string>();const experience=s.experience as CustomerExperienceRecord[];
      if(experience.length>20||experience.length!==Math.min(20,arrivals-active.length))fail("experienceCount");
      let previous=-1;
      for(const r of experience){
        if(!plain(r)||Object.keys(r).sort().join(",")!=="comfort,customerId,minute,reason,score,waitMinutes"||!/^customer_\d{6}$/.test(r.customerId)||rated.has(r.customerId)||ids.has(r.customerId)||Number(r.customerId.slice(9))>=nextSeq||!Number.isSafeInteger(r.minute)||r.minute<previous||r.minute>last||!Number.isSafeInteger(r.score)||r.score<0||r.score>100||!(r.reason==="served"||reasons.includes(r.reason))||!Number.isSafeInteger(r.waitMinutes)||r.waitMinutes<0||!Number.isSafeInteger(r.comfort)||r.comfort<0||r.comfort>7)fail("experience");
        rated.add(r.customerId);previous=r.minute;
      }
      this.experience=experience.map(r=>({...r}));
    }
    this.active = active; this.queue.restoreSnapshot(s.queue); this.atMinute = last; this.sequence = nextSeq - 1; this.lastLeaveReason = s.lastLeaveReason as StoreLeaveReason | null;
    this.servedCount = served; this.leftCounts = savedLeft;
  }
}
