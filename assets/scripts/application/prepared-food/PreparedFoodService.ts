import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import { EconomyError } from "../../domain/economy/EconomyError";
import { FOOD_DRINK_ITEM, FOOD_RECIPES, FOOD_TISSUE_ITEM, getFoodRecipe, validatePreparedFoodConfig, type FoodRecipe } from "../../domain/prepared-food/PreparedFoodCatalog";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { SaleOrder, SaleOrderLine } from "../../domain/shop/SaleOrder";
import type { GameTime } from "../../domain/time/GameTime";
import type { WorldPosition } from "../../domain/world/WorldPosition";

/** Actual committed-layout service points. No simulated geometry or virtual employee counts. */
export interface FoodStation {
  readonly id: string;
  readonly containerId: string;
  readonly orderPoint: WorldPosition;
  readonly workerPoint: WorldPosition;
  readonly pickupPoint: WorldPosition;
}
export interface FoodSeat { readonly id: string; readonly position: WorldPosition; }
export interface FoodWorkerOffer {
  readonly id: string;
  readonly stationId: string;
  /** The actual worker's dedicated work phase and position—not a staffing checkbox. */
  readonly atWorkPoint: boolean;
  /** Can begin a new job. The currently assigned worker may continue if still atWorkPoint. */
  readonly available: boolean;
  readonly efficiencyBps: number;
}
export interface FoodSpatialPort {
  getStations(): readonly FoodStation[];
  getSeats(): readonly FoodSeat[];
  getWorkerOffers(): readonly FoodWorkerOffer[];
  getCustomerPosition(customerId: string): WorldPosition | null;
  /** Optional live route estimate, not Euclidean distance: current position to the seat graph node. */
  getSeatTravelMinutes?(customerId:string,seatId:string):number|null;
  /** Accessible shelf service positions from actual route graph, not straight-line nearest furniture. */
  getAddonAccessPoints(containerId: string): readonly WorldPosition[];
}
export interface FoodServiceTuning {
  readonly arrivalRadius: number;
  readonly diningMinutes: number;
  readonly seatPatienceMinutes: number;
  readonly seatTravelPatienceMinutes: number;
  readonly seatTravelGraceMinutes:number;
  readonly paidPickupPatienceMinutes: number;
  readonly portableWeightWithoutSeat: number;
  readonly mainWeightWithoutSeat: number;
  readonly portableWeightWithSeat: number;
  readonly mainWeightWithSeat: number;
}
export const DEFAULT_FOOD_TUNING: FoodServiceTuning = Object.freeze({
  arrivalRadius: 12, diningMinutes: 6, seatPatienceMinutes: 5, seatTravelPatienceMinutes:18, seatTravelGraceMinutes:8, paidPickupPatienceMinutes: 15,
  portableWeightWithoutSeat: 80, mainWeightWithoutSeat: 25, portableWeightWithSeat: 40, mainWeightWithSeat: 100,
});
export type FoodVisitStatus = "queued" | "cooking" | "ready" | "await_pickup" | "await_seat" | "walking_to_seat" | "dining" | "finished" | "cancelled";
export type FoodVisitReason = "none" | "timeout" | "stockout" | "interrupted" | "station_missing" | "paid_uncollected" | "takeaway" | "no_seat" | "dined" | "left";
export interface FoodRequest {
  readonly customerId: string;
  readonly stationId: string;
  readonly recipeId: string;
  readonly budgetCents: number;
  readonly dineIn: boolean;
  readonly patienceMinutes: number;
}
export interface FoodAddonOffer { readonly itemId: string; readonly containerId: string; readonly unitPriceCents: number; }
export interface FoodVisit extends FoodRequest {
  readonly orderId: string;
  readonly requestedAt: number;
  readonly deadline: number;
  readonly lockedPriceCents: number;
  readonly status: FoodVisitStatus;
  readonly reason: FoodVisitReason;
  readonly workerId: string | null;
  readonly remainingWorkBps: number;
  readonly startedAt: number | null;
  readonly readyAt: number | null;
  readonly paidAt: number | null;
  readonly collectedAt: number | null;
  readonly seatId: string | null;
  readonly seatDeadline: number | null;
  readonly seatedAt: number | null;
  readonly diningEndsAt: number | null;
  readonly addonWanted: readonly string[];
  readonly addonSelected: readonly FoodAddonOffer[];
  readonly addonOrderId: string | null;
}
export interface PreparedFoodSnapshot {
  readonly schemaVersion: 1;
  readonly minute: number;
  readonly finalizedCustomerIds: readonly string[];
  readonly visits: readonly FoodVisit[];
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Visit = Mutable<FoodVisit>;
const STATUSES: readonly FoodVisitStatus[] = ["queued", "cooking", "ready", "await_pickup", "await_seat", "walking_to_seat", "dining", "finished", "cancelled"];
const REASONS: readonly FoodVisitReason[] = ["none","timeout","stockout","interrupted","station_missing","paid_uncollected","takeaway","no_seat","dined","left"];
const TERMINAL = (status: FoodVisitStatus) => status === "finished" || status === "cancelled";
const integer = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const id = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= 160;
const point = (v: WorldPosition | null): v is WorldPosition => v !== null && Number.isFinite(v.x) && Number.isFinite(v.y);
const copy = (v: FoodVisit): Visit => ({ ...v, addonWanted: [...v.addonWanted], addonSelected: v.addonSelected.map(x => ({ ...x })) });
const fail = (code: string): never => { throw new Error(code); };
const mealOrderId = (customerId: string) => `food_order_${customerId}`;
const addonOrderId = (customerId: string) => `food_addon_${customerId}`;
function hashBps(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h % 10000;
}
function exactRecord(raw: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) fail("FOOD_SNAPSHOT_OBJECT:" + label);
  const record = raw as Record<string, unknown>;
  if (Object.keys(record).length !== keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(record,k))) fail("FOOD_SNAPSHOT_KEYS:" + label);
  return record;
}
const sortedUnique = (ids: readonly string[]) => Array.from(new Set(ids)).sort();
const VISIT_KEYS = [
  "customerId","stationId","recipeId","budgetCents","dineIn","patienceMinutes","orderId","requestedAt","deadline","lockedPriceCents","status","reason","workerId","remainingWorkBps",
  "startedAt","readyAt","paidAt","collectedAt","seatId","seatDeadline","seatedAt","diningEndsAt","addonWanted","addonSelected","addonOrderId",
] as const;

/** Pure game-minute service backed exclusively by the live shop economy and spatial/worker ports. */
export class PreparedFoodService {
  private visits = new Map<string, Visit>();
  private finalized = new Set<string>();
  private minute: number;
  public constructor(
    private readonly config: GameConfigRegistry,
    private readonly economy: ShopEconomy,
    private readonly spatial: FoodSpatialPort,
    initialMinute = 0,
    private readonly tuning: FoodServiceTuning = DEFAULT_FOOD_TUNING,
  ) {
    validatePreparedFoodConfig(config);
    if (!integer(initialMinute,0)) fail("INVALID_FOOD_MINUTE");
    for (const [name, value] of Object.entries(tuning)) if (!integer(value,1)) fail("INVALID_FOOD_TUNING:" + name);
    this.minute = initialMinute;
  }
  public getCurrentMinute(): number { return this.minute; }
  private gameTime(minute: number): GameTime {
    const day = this.config.getBalance().calendar.minutesPerDay;
    return { dayIndex: Math.floor(minute / day), minuteOfDay: minute % day };
  }
  private now(minute: number): void {
    if (!integer(minute,this.minute)) fail("INVALID_FOOD_MINUTE");
    this.advanceTo(minute);
  }
  private station(stationId: string): FoodStation | null {
    return this.spatial.getStations().find(s => s.id === stationId && this.economy.isFoodStationContainer(s.containerId)) ?? null;
  }
  private at(customerId: string, p: WorldPosition): boolean {
    const own = this.spatial.getCustomerPosition(customerId);
    return point(own) && point(p) && Math.hypot(own.x-p.x,own.y-p.y) <= this.tuning.arrivalRadius;
  }
  private occupiedSeats(): Set<string> {
    return new Set(Array.from(this.visits.values()).flatMap(v => v.seatId === null ? [] : [v.seatId]));
  }
  public getAvailableSeats(): readonly FoodSeat[] {
    const occupied = this.occupiedSeats();
    return this.spatial.getSeats().filter(s => !occupied.has(s.id)).map(s=>({...s,position:{...s.position}}));
  }
  public getMenuOptions(): readonly { readonly recipe: FoodRecipe; readonly priceCents: number; readonly available: boolean; readonly demandWeight: number }[] {
    const warehouse = this.config.getShop(this.economy.shopId).warehouseContainerId;
    const seatAvailable = this.getAvailableSeats().length > 0;
    return FOOD_RECIPES.map(recipe => ({
      recipe, priceCents: this.economy.getRetailPrice(recipe.outputItemId),
      available: recipe.ingredients.every(i => { const rec = this.economy.getInventoryRecord(warehouse,i.itemId); return rec !== null && rec.quantity-rec.reservedQuantity >= i.quantity; }),
      demandWeight: seatAvailable ? (recipe.kind === "main" ? this.tuning.mainWeightWithSeat : this.tuning.portableWeightWithSeat)
        : (recipe.kind === "main" ? this.tuning.mainWeightWithoutSeat : this.tuning.portableWeightWithoutSeat),
    }));
  }
  /** Upper layer supplies deterministic random fraction; no independent RNG. */
  public chooseRecipe(budgetCents: number, roll: number): FoodRecipe | null {
    if (!integer(budgetCents,0) || !Number.isFinite(roll) || roll < 0 || roll >= 1) fail("INVALID_FOOD_CHOICE");
    const options = this.getMenuOptions().filter(o=>o.available && o.priceCents <= budgetCents);
    const sum = options.reduce((n,o)=>n+o.demandWeight,0);
    if (!sum) return null;
    let remaining = Math.floor(roll*sum);
    for (const o of options) { if (remaining < o.demandWeight) return o.recipe; remaining -= o.demandWeight; }
    return null;
  }
  public requestMeal(request: FoodRequest, minute: number): FoodVisit {
    this.now(minute);
    if (!id(request.customerId) || !id(request.stationId) || !id(request.recipeId) || !integer(request.budgetCents,1)
      || typeof request.dineIn !== "boolean" || !integer(request.patienceMinutes,1,1440)) fail("INVALID_FOOD_REQUEST");
    const old = this.visits.get(request.customerId);
    if (old) {
      if (old.stationId !== request.stationId || old.recipeId !== request.recipeId || old.budgetCents !== request.budgetCents
        || old.dineIn !== request.dineIn || old.patienceMinutes !== request.patienceMinutes) fail("FOOD_REQUEST_CONFLICT");
      return copy(old);
    }
    if (this.finalized.has(request.customerId) || this.economy.getFoodPreparation(mealOrderId(request.customerId))) fail("FOOD_VISIT_ALREADY_FINALIZED");
    const station = this.station(request.stationId);
    if (!station || !this.at(request.customerId,station.orderPoint)) fail("FOOD_CUSTOMER_NOT_AT_ORDER_POINT");
    const recipe = getFoodRecipe(request.recipeId);
    const lockedPriceCents = this.economy.getRetailPrice(recipe.outputItemId);
    if (lockedPriceCents > request.budgetCents) fail("FOOD_INSUFFICIENT_BUDGET");
    const visit: Visit = {
      ...request, orderId: mealOrderId(request.customerId), requestedAt: minute, deadline: minute+request.patienceMinutes,
      lockedPriceCents, status:"queued", reason:"none", workerId:null, remainingWorkBps:0, startedAt:null, readyAt:null, paidAt:null, collectedAt:null,
      seatId:null, seatDeadline:null, seatedAt:null, diningEndsAt:null, addonWanted:[],addonSelected:[],addonOrderId:null,
    };
    this.visits.set(visit.customerId,visit);
    return copy(visit);
  }
  public getVisit(customerId: string): FoodVisit | null { const v = this.visits.get(customerId); return v ? copy(v) : null; }
  public getVisits(): readonly FoodVisit[] { return Array.from(this.visits.values(),copy); }
  public getReadyOrders(): readonly SaleOrder[] {
    return Array.from(this.visits.values()).flatMap(v=>{
      if (v.status !== "ready") return [];
      const order=this.economy.getOrder(v.orderId);
      return order?.status === "reserved" ? [order] : [];
    });
  }
  public getWorkerAssignment(workerId: string): FoodVisit | null {
    const found = Array.from(this.visits.values()).find(v => v.status==="cooking" && v.workerId===workerId);
    return found ? copy(found) : null;
  }
  /** Explicit employee reassignment/off-duty: cancel only actual in-flight work once. */
  public interruptWorker(workerId:string,minute:number):boolean {
    this.now(minute);
    const visit=Array.from(this.visits.values()).find(v=>v.status==="cooking"&&v.workerId===workerId);
    if(visit)this.cancel(visit,"interrupted");
    return true;
  }
  public getPickupTarget(customerId: string): WorldPosition | null {
    const v=this.visits.get(customerId);
    const p=v?.status==="await_pickup" ? this.station(v.stationId)?.pickupPoint : undefined;
    return p ? {...p}: null;
  }
  public getSeatTarget(customerId: string): FoodSeat | null {
    const v=this.visits.get(customerId);
    if (!v || (v.status!=="walking_to_seat" && v.status!=="dining") || v.seatId===null) return null;
    const seat=this.spatial.getSeats().find(s=>s.id===v.seatId);
    return seat ? {...seat,position:{...seat.position}}:null;
  }
  public advanceTo(targetMinute: number): void {
    if (!integer(targetMinute,this.minute)) fail("INVALID_FOOD_TIME_ADVANCE");
    while (this.minute < targetMinute) { this.minute++; this.tick(); }
  }
  private cancel(v: Visit, reason: FoodVisitReason): void {
    const prep=this.economy.getFoodPreparation(v.orderId);
    if (prep?.status==="sold") {
      if (v.paidAt===null) v.paidAt=this.minute;
      // A paid customer can abandon pickup or dining, never pay again/refund implicitly.
      v.reason=v.collectedAt===null ? "paid_uncollected" : reason;
    } else {
      if (prep && prep.status!=="cancelled") this.economy.cancelFoodPreparation(v.orderId,this.gameTime(this.minute));
      v.reason=reason;
    }
    if (v.addonOrderId!==null) {
      const addon=this.economy.getOrder(v.addonOrderId);
      if (addon && (addon.status==="reserved"||addon.status==="serving")) this.economy.cancelSaleOrder({orderId:addon.orderId,gameTime:this.gameTime(this.minute)});
    }
    v.status="cancelled";v.workerId=null;v.remainingWorkBps=0;v.seatId=null;
  }
  public cancelVisit(customerId: string, minute: number): boolean {
    this.now(minute);
    const v=this.visits.get(customerId);
    if (!v) return this.finalized.has(customerId);
    if (!TERMINAL(v.status)) this.cancel(v,"left");
    else if (v.addonOrderId!==null) {
      const addon=this.economy.getOrder(v.addonOrderId);
      if (addon && (addon.status==="reserved"||addon.status==="serving")) this.economy.cancelSaleOrder({orderId:addon.orderId,gameTime:this.gameTime(this.minute)});
    }
    return true;
  }
  public notifyCheckout(customerId: string, minute: number): boolean {
    this.now(minute);
    const v=this.visits.get(customerId);
    if (!v) return false;
    const order=this.economy.getOrder(v.orderId);
    if (order?.status!=="completed") return false;
    if(v.paidAt!==null) return true;
    if(v.status!=="ready") return false;
    v.paidAt=minute;v.status="await_pickup";
    return true;
  }
  public collectMeal(customerId: string, minute: number): boolean {
    this.now(minute);
    const v=this.visits.get(customerId);
    if (!v) return false;
    if (v.collectedAt!==null) return true;
    if (v.status!=="await_pickup" || this.economy.getOrder(v.orderId)?.status!=="completed") return false;
    const station=this.station(v.stationId);
    if(!station||!this.at(customerId,station.pickupPoint)) return false;
    v.collectedAt=minute;
    if(v.dineIn){v.status="await_seat";v.seatDeadline=minute+this.tuning.seatPatienceMinutes;}
    else {v.status="finished";v.reason="takeaway";}
    return true;
  }
  private tick(): void {
    const t=this.minute;
    const workers=this.spatial.getWorkerOffers();
    // Occupant IDs are unique globally: an employee cannot cook two orders in different stations.
    const uniqueWorkers = workers.filter((w,i)=>workers.findIndex(x=>x.id===w.id)===i && integer(w.efficiencyBps,1,30000));
    const workOrder=Array.from(this.visits.values()).sort((a,b)=>a.requestedAt-b.requestedAt||a.customerId.localeCompare(b.customerId));
    for (const v of workOrder) {
      if (TERMINAL(v.status)) continue;
      if (v.status==="ready") {
        const current=this.economy.getOrder(v.orderId);
        if(current?.status==="completed"){ v.paidAt=t;v.status="await_pickup";continue; }
        if(current?.status==="cancelled"){this.cancel(v,"timeout");continue;}
        // Actual servicing cannot be interrupted by the preparation patience deadline.
        if(current?.status==="serving") continue;
      }
      if ((v.status==="queued"||v.status==="cooking"||v.status==="ready") && t>=v.deadline) {this.cancel(v,"timeout");continue;}
      if ((v.status==="queued"||v.status==="cooking"||v.status==="ready"||v.status==="await_pickup") && !this.station(v.stationId)) {this.cancel(v,"station_missing");continue;}
      if(v.status==="cooking"){
        const w=uniqueWorkers.find(w=>w.id===v.workerId&&w.stationId===v.stationId&&w.atWorkPoint);
        if(!w){this.cancel(v,"interrupted");continue;}
        v.remainingWorkBps=Math.max(0,v.remainingWorkBps-w.efficiencyBps);
        if(v.remainingWorkBps===0){
          this.economy.finishFoodPreparation(v.orderId,this.gameTime(t));v.readyAt=t;v.workerId=null;v.status="ready";
        }
      } else if(v.status==="await_pickup"&&t>=(v.paidAt??t)+this.tuning.paidPickupPatienceMinutes) {this.cancel(v,"paid_uncollected");}
      else if(v.status==="walking_to_seat"||v.status==="dining"){
        const seat=this.spatial.getSeats().find(s=>s.id===v.seatId);
        if(!seat){ v.seatId=null;v.status="finished";v.reason="no_seat";continue;}
        if(v.status==="walking_to_seat"){
          if(this.at(v.customerId,seat.position)){
            v.seatedAt=t;v.diningEndsAt=t+this.tuning.diningMinutes;v.status="dining";
            v.addonWanted=[...(hashBps(v.customerId+"|drink")<7000?[FOOD_DRINK_ITEM]:[]),...(hashBps(v.customerId+"|tissue")<4000?[FOOD_TISSUE_ITEM]:[])];
          }else if(t>=(v.seatDeadline??t)){v.seatId=null;v.status="finished";v.reason="no_seat";continue;}
        } else if(!this.at(v.customerId,seat.position)){
          v.seatId=null;v.status="finished";v.reason="left";
        } else if(t>=(v.diningEndsAt??t)){
          v.seatId=null;v.status="finished";v.reason="dined";
        }
      } else if(v.status==="await_seat"&&t>=(v.seatDeadline??t)){v.status="finished";v.reason="no_seat";}
    }
    const busyWorkers=new Set(workOrder.filter(v=>v.status==="cooking").map(v=>v.workerId));
    const busyStations=new Set(workOrder.filter(v=>v.status==="cooking").map(v=>v.stationId));
    for (const v of workOrder) {
      if(v.status!=="queued"||busyStations.has(v.stationId))continue;
      const w=uniqueWorkers.filter(w=>w.stationId===v.stationId&&w.atWorkPoint&&w.available&&!busyWorkers.has(w.id)).sort((a,b)=>a.id.localeCompare(b.id))[0];
      if(!w)continue;
      const station=this.station(v.stationId);
      if(!station){this.cancel(v,"station_missing");continue;}
      const recipe=getFoodRecipe(v.recipeId);
      // Price changed between request and start: a pending order cannot exceed the original budget or quote.
      const actual=this.economy.getRetailPrice(recipe.outputItemId);
      if(actual!==v.lockedPriceCents){this.cancel(v,"interrupted");continue;}
      try {
        this.economy.beginFoodPreparation({orderId:v.orderId,recipeId:v.recipeId,customerId:v.customerId,containerId:station.containerId},this.gameTime(t));
      } catch (err: unknown) {
        if(err instanceof EconomyError && err.code==="INSUFFICIENT_AVAILABLE_STOCK"){this.cancel(v,"stockout");continue;}
        if(err instanceof EconomyError && err.code==="CAPACITY_EXCEEDED")continue;
        throw err;
      }
      v.status="cooking";v.startedAt=t;v.workerId=w.id;v.remainingWorkBps=recipe.nominalMinutes*10000;busyWorkers.add(w.id);busyStations.add(v.stationId);
    }
    const seatWaiting=workOrder.filter(v=>v.status==="await_seat").sort((a,b)=>(a.collectedAt??0)-(b.collectedAt??0)||a.customerId.localeCompare(b.customerId));
    for(const v of seatWaiting){
      const customer=this.spatial.getCustomerPosition(v.customerId);
      const estimate=(id:string)=>this.spatial.getSeatTravelMinutes?.(v.customerId,id)??null;
      const choices=this.getAvailableSeats().map(seat=>({seat,travel:estimate(seat.id)}));
      choices.sort((a,b)=>(a.travel!==null&&b.travel!==null?a.travel-b.travel:point(customer)?Math.hypot(a.seat.position.x-customer.x,a.seat.position.y-customer.y)-Math.hypot(b.seat.position.x-customer.x,b.seat.position.y-customer.y):0)||a.seat.id.localeCompare(b.seat.id));
      const choice=choices[0];
      if(choice){v.seatId=choice.seat.id;v.status="walking_to_seat";
        const travel=choice.travel!==null&&Number.isFinite(choice.travel)?Math.max(0,Math.ceil(choice.travel)):null;
        v.seatDeadline=t+(travel===null?this.tuning.seatTravelPatienceMinutes:Math.min(60,travel+this.tuning.seatTravelGraceMinutes));}
    }
  }

  /** Cross-sell intent belongs to an actual previously seated visitor. No automatic second sale. */
  public getAddonOffers(customerId: string): readonly FoodAddonOffer[] {
    const v=this.visits.get(customerId);
    if(!v||v.seatedAt===null||v.status!=="finished"||v.reason!=="dined"||v.addonOrderId!==null)return [];
    const remaining=v.budgetCents-v.lockedPriceCents-v.addonSelected.reduce((s,x)=>s+x.unitPriceCents,0);
    const selectedIds=new Set(v.addonSelected.map(x=>x.itemId));
    return this.config.getShop(this.economy.shopId).shelfContainerIds.flatMap(containerId=>v.addonWanted.flatMap(itemId=>{
      if(selectedIds.has(itemId)||this.spatial.getAddonAccessPoints(containerId).length===0)return [];
      const stock=this.economy.getInventoryRecord(containerId,itemId);
      const unitPriceCents=this.economy.getRetailPrice(itemId);
      return stock&&stock.quantity>stock.reservedQuantity&&unitPriceCents<=remaining?[{itemId,containerId,unitPriceCents}]:[];
    }));
  }
  public selectAddon(customerId: string, offer: FoodAddonOffer, minute: number): boolean {
    this.now(minute);
    const v=this.visits.get(customerId);
    if (!v || v.addonOrderId!==null) return false;
    const existing=v.addonSelected.find(o=>o.itemId===offer.itemId);
    if(existing) return existing.containerId===offer.containerId&&existing.unitPriceCents===offer.unitPriceCents;
    if(!this.getAddonOffers(customerId).some(o=>o.itemId===offer.itemId&&o.containerId===offer.containerId&&o.unitPriceCents===offer.unitPriceCents)
      || !this.spatial.getAddonAccessPoints(offer.containerId).some(p=>this.at(customerId,p))) return false;
    v.addonSelected=[...v.addonSelected,{...offer}];return true;
  }
  public reserveAddonOrder(customerId: string, minute: number): SaleOrder | null {
    this.now(minute);
    const v=this.visits.get(customerId);
    if(!v||v.status!=="finished"||v.reason!=="dined") return null;
    if(v.addonOrderId!==null)return this.economy.getOrder(v.addonOrderId);
    if(v.addonSelected.length===0)return null;
    let remaining=v.budgetCents-v.lockedPriceCents;
    const lines: SaleOrderLine[]=[];
    for(const choice of v.addonSelected){
      const rec=this.economy.getInventoryRecord(choice.containerId,choice.itemId);
      const price=this.economy.getRetailPrice(choice.itemId);
      if(!rec||rec.quantity===rec.reservedQuantity||price!==choice.unitPriceCents||price>remaining)continue;
      lines.push({itemId:choice.itemId,containerId:choice.containerId,quantity:1,unitPriceCents:price});remaining-=price;
    }
    if(lines.length===0)return null;
    const orderId=addonOrderId(customerId);
    this.economy.reserveSaleOrder({orderId,shopId:this.economy.shopId,customerId,lines});
    v.addonOrderId=orderId;
    return this.economy.getOrder(orderId);
  }
  /** One overall visit score is recorded by CustomerStoreSimulation. This is only an adjustment. */
  public getExperienceBonus(customerId:string):number {
    const v=this.visits.get(customerId);
    if(!v)return 0;
    if(v.reason==="paid_uncollected"||v.reason==="no_seat")return -8;
    if(v.reason==="dined"){
      const wait=(v.seatedAt??0)-(v.collectedAt??0);
      const order=v.addonOrderId===null?null:this.economy.getOrder(v.addonOrderId);
      const actualFulfilled=order?.status==="completed" ? order.lines.length : 0;
      const preCookWait=Math.max(0,(v.startedAt??v.requestedAt)-v.requestedAt);
      return Math.max(-8,8-Math.max(0,wait)-Math.min(8,preCookWait)-2*Math.max(0,v.addonWanted.length-actualFulfilled));
    }
    if(v.reason==="timeout"||v.reason==="stockout"||v.reason==="interrupted")return -10;
    return 0;
  }
  /** Invoke only AFTER the one true departure score and any addon checkout/cancel. */
  public finalizeVisit(customerId:string):boolean {
    const v=this.visits.get(customerId);
    if(!v)return this.finalized.has(customerId);
    if(!TERMINAL(v.status))return false;
    const addon=v.addonOrderId===null?null:this.economy.getOrder(v.addonOrderId);
    if(addon&&(addon.status==="reserved"||addon.status==="serving"))return false;
    this.visits.delete(customerId);this.finalized.add(customerId);return true;
  }
  public exportSnapshot():PreparedFoodSnapshot{
    return {schemaVersion:1,minute:this.minute,finalizedCustomerIds:Array.from(this.finalized).sort(),visits:this.getVisits()};
  }

  public restoreSnapshot(raw: unknown): void {
    const root=exactRecord(raw,["schemaVersion","minute","finalizedCustomerIds","visits"],"root");
    if(root.schemaVersion!==1||!integer(root.minute,0)||!Array.isArray(root.finalizedCustomerIds)||!Array.isArray(root.visits))fail("INVALID_FOOD_SNAPSHOT");
    const minute=root.minute as number;
    const finalized=new Set<string>();
    for(const who of root.finalizedCustomerIds as unknown[]){
      if(!id(who)||finalized.has(who as string))fail("FOOD_SNAPSHOT_DUPLICATE_FINALIZED");
      finalized.add(who as string);
    }
    const visits=new Map<string,Visit>(),occupiedSeats=new Set<string>(),workers=new Set<string>(),stations=new Set<string>();
    for(const rawVisit of root.visits as unknown[]){
      const r=exactRecord(rawVisit,VISIT_KEYS,"visit");
      if(!id(r.customerId)||!id(r.stationId)||!id(r.recipeId)||!integer(r.budgetCents,1)||typeof r.dineIn!=="boolean"||!integer(r.patienceMinutes,1,1440)
        ||r.orderId!==mealOrderId(r.customerId as string)||!integer(r.requestedAt,0,minute)||r.deadline!==(r.requestedAt as number)+(r.patienceMinutes as number)
        ||!integer(r.lockedPriceCents,1,r.budgetCents as number)||!STATUSES.includes(r.status as FoodVisitStatus)||!REASONS.includes(r.reason as FoodVisitReason)
        ||(r.workerId!==null&&!id(r.workerId))||!integer(r.remainingWorkBps,0,100000)||!Array.isArray(r.addonWanted)||!Array.isArray(r.addonSelected)
        ||(r.addonOrderId!==null&&r.addonOrderId!==addonOrderId(r.customerId as string)))fail("INVALID_FOOD_VISIT");
      const v=copy(r as unknown as FoodVisit);
      const recipe=getFoodRecipe(v.recipeId);
      if(visits.has(v.customerId)||finalized.has(v.customerId))fail("FOOD_SNAPSHOT_DUPLICATE_CUSTOMER");
      for(const key of ["startedAt","readyAt","paidAt","collectedAt","seatedAt"] as const) if(v[key]!==null&&!integer(v[key],v.requestedAt,minute))fail("FOOD_SNAPSHOT_TIMESTAMP:"+key);
      if(v.seatDeadline!==null&&(!integer(v.seatDeadline,v.requestedAt)||v.collectedAt===null||v.seatDeadline>v.collectedAt+this.tuning.seatPatienceMinutes+Math.max(60,this.tuning.seatTravelPatienceMinutes)))fail("FOOD_SNAPSHOT_SEAT_DEADLINE");
      if(v.diningEndsAt!==null&&!integer(v.diningEndsAt,v.requestedAt))fail("FOOD_SNAPSHOT_DINING_DEADLINE");
      const times=[v.startedAt,v.readyAt,v.paidAt,v.collectedAt,v.seatedAt].filter((n):n is number=>n!==null);
      if(times.some((t,i)=>i>0&&t<times[i-1]!))fail("FOOD_SNAPSHOT_TIME_ORDER");
      if(v.collectedAt!==null&&v.paidAt===null||v.seatedAt!==null&&v.collectedAt===null||v.readyAt!==null&&v.startedAt===null)fail("FOOD_SNAPSHOT_TIME_CHAIN");
      const activeStation=this.station(v.stationId);
      if(!TERMINAL(v.status)&&!activeStation)fail("FOOD_SNAPSHOT_MISSING_STATION");
      const prep=this.economy.getFoodPreparation(v.orderId);
      if(!TERMINAL(v.status)&&v.reason!=="none"||TERMINAL(v.status)&&v.reason==="none")fail("FOOD_SNAPSHOT_REASON");
      if((v.startedAt===null)!==(prep===null))fail("FOOD_SNAPSHOT_PREPARATION_CHAIN");
      if(v.paidAt!==null&&v.readyAt===null)fail("FOOD_SNAPSHOT_PAYMENT_CHAIN");
      if(v.startedAt!==null&&prep!==null){
        const gameTime=this.gameTime(v.startedAt);
        if(prep.preparation.gameTime.dayIndex!==gameTime.dayIndex||prep.preparation.gameTime.minuteOfDay!==gameTime.minuteOfDay)fail("FOOD_SNAPSHOT_PREP_TIME");
        if(activeStation&&activeStation.containerId!==prep.preparation.containerId)fail("FOOD_SNAPSHOT_STATION_CONTAINER");
      }
      if(v.status==="queued"&&(prep!==null||v.startedAt!==null))fail("FOOD_SNAPSHOT_UNSTARTED");
      if(v.status==="cooking"){
        if(!prep||prep.status!=="cooking"||v.workerId===null||v.startedAt===null||v.readyAt!==null||v.remainingWorkBps<=0||v.remainingWorkBps>recipe.nominalMinutes*10000
          ||workers.has(v.workerId)||stations.has(v.stationId))fail("FOOD_SNAPSHOT_COOKING");
        workers.add(v.workerId!);stations.add(v.stationId);
      }else if(v.workerId!==null||v.remainingWorkBps!==0)fail("FOOD_SNAPSHOT_STALE_WORKER");
      if(v.status==="ready"&&(!prep||prep.status!=="ready"||v.readyAt===null||v.paidAt!==null))fail("FOOD_SNAPSHOT_READY");
      if(v.paidAt!==null&&prep?.status!=="sold")fail("FOOD_SNAPSHOT_UNPAID");
      if(prep){
        if(prep.preparation.customerId!==v.customerId||prep.preparation.recipeId!==v.recipeId||prep.preparation.unitPriceCents!==v.lockedPriceCents
          ||(v.status!=="cancelled"&&prep.status==="cancelled")||(v.status==="cancelled"&&prep.status!=="cancelled"&&prep.status!=="sold"))fail("FOOD_SNAPSHOT_ECONOMY_LINK");
      }
      if(["await_pickup","await_seat","walking_to_seat","dining","finished"].includes(v.status)&&v.paidAt===null)fail("FOOD_SNAPSHOT_EXPECTED_PAYMENT");
      if(["await_seat","walking_to_seat","dining","finished"].includes(v.status)&&v.collectedAt===null)fail("FOOD_SNAPSHOT_EXPECTED_COLLECTION");
      if(v.status==="walking_to_seat"||v.status==="dining"){
        if(!id(v.seatId)||occupiedSeats.has(v.seatId!)||!this.spatial.getSeats().some(s=>s.id===v.seatId))fail("FOOD_SNAPSHOT_SEAT");
        occupiedSeats.add(v.seatId!);
      }else if(v.seatId!==null)fail("FOOD_SNAPSHOT_STALE_SEAT");
      if(v.status==="dining"&&(v.seatedAt===null||v.diningEndsAt!==v.seatedAt+this.tuning.diningMinutes))fail("FOOD_SNAPSHOT_DINING_STATE");
      const expectedWanted=v.seatedAt===null?[]:[...(hashBps(v.customerId+"|drink")<7000?[FOOD_DRINK_ITEM]:[]),...(hashBps(v.customerId+"|tissue")<4000?[FOOD_TISSUE_ITEM]:[])];
      if(sortedUnique(v.addonWanted).length!==v.addonWanted.length||JSON.stringify(v.addonWanted)!==JSON.stringify(expectedWanted))fail("FOOD_SNAPSHOT_ADDON_INTENT");
      const offerIds=new Set<string>();let subtotal=v.lockedPriceCents;
      for(const selection of v.addonSelected){
        exactRecord(selection,["itemId","containerId","unitPriceCents"],"addon");
        if(!v.addonWanted.includes(selection.itemId)||offerIds.has(selection.itemId)||!this.config.getShop(this.economy.shopId).shelfContainerIds.includes(selection.containerId)
          ||!integer(selection.unitPriceCents,1,v.budgetCents))fail("FOOD_SNAPSHOT_ADDON_SELECTED");
        offerIds.add(selection.itemId);subtotal+=selection.unitPriceCents;
      }
      if(subtotal>v.budgetCents)fail("FOOD_SNAPSHOT_ADDON_BUDGET");
      if(v.addonOrderId!==null){
        const order=this.economy.getOrder(v.addonOrderId);
        if(!order||order.customerId!==v.customerId||order.lines.some(l=>l.quantity!==1||!v.addonSelected.some(x=>x.itemId===l.itemId&&x.containerId===l.containerId&&x.unitPriceCents===l.unitPriceCents)))fail("FOOD_SNAPSHOT_ADDON_ORDER");
      }
      visits.set(v.customerId,v);
    }
    for(const prep of this.economy.getFoodPreparations()) {
      if(!visits.has(prep.preparation.customerId)&&!finalized.has(prep.preparation.customerId))fail("FOOD_SNAPSHOT_ORPHAN_PREPARATION");
      if(finalized.has(prep.preparation.customerId)&&(prep.status==="cooking"||prep.status==="ready"))fail("FOOD_SNAPSHOT_FINALIZED_LIVE_PREPARATION");
      const v=visits.get(prep.preparation.customerId);
      if(v&&v.orderId!==prep.preparation.orderId)fail("FOOD_SNAPSHOT_ORPHAN_ORDER");
    }
    this.minute=minute;this.visits=visits;this.finalized=finalized;
  }
}
