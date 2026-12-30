import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import {
  CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT,
  CONSULTATION_PATIENCE_MINUTES_DEFAULT,
  CONSULTATION_PATIENCE_MINUTES_LIMITS,
} from "../../domain/config/ConfigTypes";
import { CONSULTATION_TIMEOUT_PENALTY_MINUTES, type CustomerStoreSimulation, type StoreCustomerRecord, type StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { readCustomerShelfOffers } from "./CustomerShopOffers";
import { buildStoreAccessNavigation,isSegmentClearOfRects } from "../../domain/layout/StoreAccessibility";
import type {StoreLayoutDefinition,StoreLayoutSnapshot} from "../../domain/layout/StoreLayoutTypes";
import type {WorldPosition} from "../../domain/world/WorldPosition";
export interface ConsultationLayoutContext {getDefinition():StoreLayoutDefinition;getSnapshot():StoreLayoutSnapshot}
export interface ConsultationTarget {readonly requestId:string;readonly customerId:string;readonly position:WorldPosition}
export const CONSULTATION_REACH_PX=64;

export type ConsultationKind = "availability" | "price" | "location";
export type ConsultationStatus = "pending" | "answered" | "expired";
export interface CustomerConsultationRequest {
  readonly requestId: string; readonly customerId: string; readonly itemId: string; readonly kind: ConsultationKind;
  readonly questionText: string; readonly askedAtMinute: number; readonly status: ConsultationStatus;
  readonly answerText: string | null; readonly answeredBy: string | null; readonly answeredAtMinute: number | null;
  /** 过了这个分钟仍未回答就自动过期（askedAtMinute + consultationPatienceMinutes）。 */
  readonly expiresAtMinute: number;
  /** 离开 pending 状态的实际分钟：answered 时为 answeredAtMinute；expired 时为到期/顾客离店被发现的分钟。 */
  readonly closedAtMinute: number | null;
  /** Actual timeout while the unpaid, live customer still waited. Absent in historical records. */
  readonly timedOutWhileWaiting?:true;
}
export interface CustomerConsultationSnapshot { readonly schemaVersion: 2; readonly lastProcessedMinute: number; readonly nextRequestSequence: number; readonly requests: readonly CustomerConsultationRequest[]; }
export interface CustomerConsultationResult { readonly requestId: string; readonly answerText: string; readonly answeredBy: string; readonly answeredAtMinute: number; }
export interface CustomerConsultationStats { readonly total: number; readonly pending: number; readonly answered: number; readonly expired: number; }
const KINDS: readonly ConsultationKind[] = ["availability", "price", "location"];
const SHELF_LABEL: Readonly<Record<string, string>> = { shop_shelf_snacks: "零食货架", shop_shelf_daily: "日用品货架", shop_shelf_stationery: "文具货架" };
const MAX_REQUESTS = 200;
const ELIGIBLE_STATUSES: readonly StoreCustomerStatus[] = ["browsing", "walking_to_shelf", "selecting"];

/**
 * TASK-007D/008 + TASK-008D 极简咨询生命周期：
 * - 咨询绑定真实在店顾客；每名顾客最多提出一次，同一时刻至多一条 pending。
 * - 顾客离店/开始离店或到达 consultationPatienceMinutes 时自动过期；过期/已回答不再计入 pending，历史保留。
 * - 玩家或员工调用同一 answer 接口；员工在“咨询”任务下自动回应；双方不会重复回答同一请求。
 * - 回答成功会对真实顾客应用 D03 行为效果（延长浏览截止或耐心截止，见 CustomerStoreSimulation.applyConsultationHelp）。
 * 游戏时钟由调用方统一推进：answer 的分钟不得早于提问分钟、不得晚于本服务已推进到的分钟，且必须早于过期分钟。
 */
export class CustomerConsultationService {
  private lastMinute: number;
  private sequence = 0;
  private seenCustomers = new Set<string>();
  private requests: CustomerConsultationRequest[] = [];
  private physicalContext:ConsultationLayoutContext|undefined;
  private readonly claims=new Map<string,string>();
  private scheduledPlayerClaim?:(requestId:string,minute:number,answer:()=>CustomerConsultationResult|null)=>CustomerConsultationResult|null;
  public setScheduledPlayerClaim(claim:(requestId:string,minute:number,answer:()=>CustomerConsultationResult|null)=>CustomerConsultationResult|null):void{this.scheduledPlayerClaim=claim;}
  private scheduledOwner?:(requestId:string)=>string|null;
  public setScheduledOwner(resolve:(requestId:string)=>string|null):void{this.scheduledOwner=resolve;}
  private canClaimActor?:(id:string)=>boolean;
  private canAnswerActor?:(id:string,requestId:string,minute:number,position:WorldPosition)=>boolean;
  public setPhysicalActorGuards(claim:(id:string)=>boolean,answer:(id:string,requestId:string,minute:number,position:WorldPosition)=>boolean):void{
    this.canClaimActor=claim;this.canAnswerActor=answer;
  }
  public enablePhysicalConsultation(context:ConsultationLayoutContext):void{
    this.physicalContext=context;
    this.simulation.setConsultationMissedPolicy(id=>this.requests.some(r=>r.customerId===id&&r.timedOutWhileWaiting===true));
  }
  public isPhysicalConsultationEnabled():boolean{return this.physicalContext!==undefined;}
  public getPhysicalTargets():readonly ConsultationTarget[]{
    return this.getPending().flatMap(r=>{const p=this.simulation.getCustomerLocation(r.customerId);return p?[{requestId:r.requestId,customerId:r.customerId,position:p}]:[];});
  }
  public getCustomerPositions():readonly {id:string;position:WorldPosition}[]{
    return this.simulation.getActiveCustomers().flatMap(c=>{const p=this.simulation.getCustomerLocation(c.id);return p?[{id:c.id,position:p}]:[];});
  }
  public claimRequest(requestId:string,employeeId:string):boolean{
    if((this.scheduledOwner&&this.scheduledOwner(requestId)!==employeeId)||this.canClaimActor?.(employeeId)===false||!this.getPending().some(r=>r.requestId===requestId))return false;
    const owner=this.claims.get(requestId);if(owner&&owner!==employeeId)return false;
    this.claims.set(requestId,employeeId);return true;
  }
  public releaseRequest(requestId:string,employeeId:string):void{if(this.claims.get(requestId)===employeeId)this.claims.delete(requestId);}
  public canAnswerAt(requestId:string,position:WorldPosition,layoutContext?:ConsultationLayoutContext):boolean{
    const ctx=layoutContext??this.physicalContext,target=this.getPhysicalTargets().find(t=>t.requestId===requestId);
    if(!ctx||!target||!position||!Number.isFinite(position.x)||!Number.isFinite(position.y)||Math.hypot(position.x-target.position.x,position.y-target.position.y)>CONSULTATION_REACH_PX)return false;
    const nav=buildStoreAccessNavigation(ctx.getSnapshot(),ctx.getDefinition());
    return isSegmentClearOfRects(position,target.position,nav.blockers,8);
  }
  public answerAt(requestId:string,answeredBy:string,absMinute:number,position:WorldPosition,layoutContext?:ConsultationLayoutContext):CustomerConsultationResult|null{
    const owner=this.scheduledOwner?.(requestId)??this.claims.get(requestId);
    if(this.canAnswerActor&&(owner&&owner!==answeredBy||!this.canAnswerActor(answeredBy,requestId,absMinute,position)))return null;
    if(!this.canAnswerAt(requestId,position,layoutContext))return null;
    return answeredBy==="player"&&this.scheduledPlayerClaim?this.scheduledPlayerClaim(requestId,absMinute,()=>this.performAnswer(requestId,answeredBy,absMinute)):this.performAnswer(requestId,answeredBy,absMinute);
  }
  public constructor(private readonly economy: ShopEconomy, private readonly config: GameConfigRegistry,
    private readonly simulation: CustomerStoreSimulation, private readonly shopId: string, startMinute: number,
    /** TASK-011D/012E：可选有效售价解析（价格咨询/货架报价与顾客看到的一致）；缺省实际零售价。 */
    private readonly effectivePriceCents?: (containerId: string, itemId: string, basePriceCents: number) => number) {
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("CONSULTATION_INVALID_START");
    this.lastMinute = startMinute;
    if (config.getCustomerRoutes().routes.every((route) => route.shopId !== shopId)) throw new Error("CONSULTATION_SHOP_ROUTE_MISSING");
  }
  private patienceMinutes(): number { return this.config.getCustomerSpawnRules().consultationPatienceMinutes ?? CONSULTATION_PATIENCE_MINUTES_DEFAULT; }
  private answerBonusMinutes(): number { return this.config.getCustomerSpawnRules().consultationAnswerBonusMinutes ?? CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT; }
  private clone(r: CustomerConsultationRequest): CustomerConsultationRequest { return Object.freeze({ ...r }); }
  private activeCustomers(): ReadonlyMap<string, StoreCustomerRecord> { return new Map(this.simulation.getActiveCustomers().map((c) => [c.id, c])); }
  private isLiveCustomer(customer: StoreCustomerRecord | undefined): customer is StoreCustomerRecord { return customer !== undefined && customer.status !== "leaving"; }
  private isActionablePending(request: CustomerConsultationRequest, active: ReadonlyMap<string, StoreCustomerRecord>): boolean {
    if (request.status !== "pending" || request.expiresAtMinute <= this.lastMinute) return false;
    return this.isLiveCustomer(active.get(request.customerId));
  }
  public getRequests(): readonly CustomerConsultationRequest[] { return this.requests.map((r) => this.clone(r)); }
  /** 仅返回当前仍可回答的请求；即使状态尚未被 advanceTo 刷新，也不返回已过期/顾客已离店的陈旧 pending。 */
  public getPending(): readonly CustomerConsultationRequest[] {
    const active = this.activeCustomers();
    return this.requests.filter((r) => this.isActionablePending(r, active)).map((r) => this.clone(r));
  }
  public getPendingCount(): number { return this.getPending().length; }
  public getRequestStats(): CustomerConsultationStats {
    let answered = 0; let expired = 0;
    for (const request of this.requests) { if (request.status === "answered") answered += 1; else if (request.status === "expired") expired += 1; }
    return { total: this.requests.length, pending: this.getPending().length, answered, expired };
  }
  private ordinal(customerId: string): number { return Number(customerId.slice("customer_".length)) || 1; }
  private question(kind: ConsultationKind, itemName: string): string {
    return kind === "availability" ? `请问还有${itemName}吗？` : kind === "price" ? `${itemName}多少钱？` : `${itemName}在哪里？`;
  }
  private answerFor(request: CustomerConsultationRequest): string {
    const item = this.config.getItem(request.itemId);
    const offers = readCustomerShelfOffers(this.economy, this.config, this.shopId, this.effectivePriceCents).filter((offer) => offer.itemId === request.itemId);
    const available = offers.reduce((sum, offer) => sum + offer.availableQuantity, 0);
    const basePrice = this.economy.getRetailPrice(request.itemId);
    const offerPrices = offers.filter((offer) => offer.availableQuantity > 0).map((offer) => offer.actualPriceCents);
    const price = offerPrices.length > 0 ? Math.min(...offerPrices) : (this.effectivePriceCents === undefined ? basePrice : Math.min(...this.config.getShop(this.shopId).shelfContainerIds.map((shelfId) => this.effectivePriceCents!(shelfId, request.itemId, basePrice))));
    const yuan = (cents: number): string => `¥${(cents / 100).toFixed(2)}`;
    if (request.kind === "price") return `${item.name}当前售价${yuan(price)}（参考价${yuan(item.referenceRetailPriceCents)}）。`;
    if (request.kind === "availability") return available > 0 ? `还有${item.name}，货架可售${available}件，${yuan(price)}。` : `抱歉，${item.name}暂时售罄，可向店主询问补货。`;
    if (available <= 0) return `${item.name}暂时没摆上货架，不确定位置；可先问是否还有货。`;
    const places = offers.filter((offer) => offer.availableQuantity > 0).map((offer) => SHELF_LABEL[offer.containerId] ?? offer.containerId);
    return `${item.name}在${Array.from(new Set(places)).join("、")}。`;
  }
  /**
   * 统一推进到 absMinute：先让到期的 pending 过期（时间到期，或顾客已开始离店/已离店），
   * 再为当前仍在店且处于可咨询状态的顾客生成至多一条新咨询。
   * 中间跳过的分钟无法还原顾客状态，因此新咨询统一记在当前分钟；这与逐分钟推进在正常连续时钟下等价。
   */
  public advanceTo(absMinute: number): void {
    if (!Number.isSafeInteger(absMinute) || absMinute < this.lastMinute) throw new Error("CONSULTATION_INVALID_ADVANCE");
    if (absMinute === this.lastMinute) return;
    this.expireStaleRequests(absMinute);
    this.lastMinute = absMinute;
    this.createRequestsForEligibleCustomers();
  }
  private expireStaleRequests(absMinute: number): void {
    const active = this.activeCustomers();
    let changed = false;
    const next = this.requests.map((request) => {
      if (request.status !== "pending") return request;
      let closedAtMinute: number | null = null;
      if (absMinute >= request.expiresAtMinute) {
        closedAtMinute = request.expiresAtMinute;
      } else {
        const customer = active.get(request.customerId);
        if (customer === undefined) closedAtMinute = absMinute;
        else if (customer.status === "leaving") closedAtMinute = Math.min(absMinute, Math.max(request.askedAtMinute, customer.statusSinceMinute));
      }
      if (closedAtMinute === null) return request;
      changed = true;
      this.claims.delete(request.requestId);
      const missed=!!this.physicalContext&&closedAtMinute===request.expiresAtMinute&&this.isLiveCustomer(active.get(request.customerId))
        &&this.simulation.applyConsultationTimeout(request.customerId,this.simulation.getCurrentMinute(),CONSULTATION_TIMEOUT_PENALTY_MINUTES);
      return Object.freeze({ ...request, status: "expired" as const, closedAtMinute,...(missed?{timedOutWhileWaiting:true as const}:{}) });
    });
    if (changed) this.requests = next;
  }
  private createRequestsForEligibleCustomers(): void {
    const items = this.config.getItems();
    for (const customer of this.simulation.getActiveCustomers()) {
      if (this.seenCustomers.has(customer.id)) continue;
      if (!ELIGIBLE_STATUSES.includes(customer.status)) continue;
      // 每名顾客一生只咨询一次：即使未回答就过期，也不会重复生成，避免历史/待办累积。
      this.seenCustomers.add(customer.id);
      if (this.requests.length >= MAX_REQUESTS) continue;
      const ordinal = this.ordinal(customer.id);
      const item = items[(ordinal - 1) % Math.max(1, items.length)];
      if (item === undefined) continue;
      const kind = KINDS[(ordinal - 1) % KINDS.length]!;
      this.sequence += 1;
      this.requests.push(Object.freeze({ requestId: `consult_${String(this.sequence).padStart(4, "0")}`, customerId: customer.id, itemId: item.id,
        kind, questionText: this.question(kind, item.name), askedAtMinute: this.lastMinute, status: "pending", answerText: null, answeredBy: null,
        answeredAtMinute: null, expiresAtMinute: this.lastMinute + this.patienceMinutes(), closedAtMinute: null }));
    }
  }
  /**
   * 回答一条仍有效的咨询。只接受：状态 pending、未超过有效期、顾客仍在店且未开始离店、
   * 回答分钟不早于提问且不晚于服务当前分钟。成功后先对真实顾客应用行为加成，再落库回答。
   */
  public answer(requestId: string, answeredBy: string, absMinute: number): CustomerConsultationResult | null {
    return this.physicalContext?null:this.performAnswer(requestId,answeredBy,absMinute);
  }
  private performAnswer(requestId:string,answeredBy:string,absMinute:number):CustomerConsultationResult|null {
    if (answeredBy.trim() === "" || !Number.isSafeInteger(absMinute) || absMinute < 0) return null;
    const index = this.requests.findIndex((r) => r.requestId === requestId);
    if (index < 0) return null;
    const existing = this.requests[index]!;
    if (existing.status !== "pending") return null;
    if (absMinute < existing.askedAtMinute || absMinute > this.lastMinute || absMinute >= existing.expiresAtMinute) return null;
    const customer = this.simulation.getActiveCustomers().find((c) => c.id === existing.customerId);
    if (!this.isLiveCustomer(customer)) return null;
    if (!this.simulation.applyConsultationHelp(existing.customerId, absMinute, this.answerBonusMinutes())) return null;
    const text = this.answerFor(existing);
    const next: CustomerConsultationRequest = Object.freeze({ ...existing, status: "answered", answerText: text, answeredBy,
      answeredAtMinute: absMinute, closedAtMinute: absMinute });
    this.requests = this.requests.map((r, i) => i === index ? next : r);
    this.claims.delete(requestId);
    return { requestId, answerText: text, answeredBy, answeredAtMinute: absMinute };
  }
  public answerOldest(answeredBy: string, absMinute: number): CustomerConsultationResult | null {
    for (const pending of this.getPending()) {
      const result = this.answer(pending.requestId, answeredBy, absMinute);
      if (result !== null) return result;
    }
    return null;
  }
  public exportSnapshot(): CustomerConsultationSnapshot {
    return { schemaVersion: 2, lastProcessedMinute: this.lastMinute, nextRequestSequence: this.sequence + 1, requests: this.requests.map((r) => this.clone(r)) };
  }
  public restoreSnapshot(raw: unknown): void {
    const fail = (d: string): never => { throw new Error(`INVALID_CONSULTATION_SNAPSHOT:${d}`); };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== 2 || !Number.isSafeInteger(s.lastProcessedMinute) || (s.lastProcessedMinute as number) < 0
      || !Number.isSafeInteger(s.nextRequestSequence) || (s.nextRequestSequence as number) < 1 || !Array.isArray(s.requests)) fail("header");
    const last = s.lastProcessedMinute as number; const next = s.nextRequestSequence as number;
    if ((s.requests as unknown[]).length > MAX_REQUESTS) fail("limit");
    const maxPatience = CONSULTATION_PATIENCE_MINUTES_LIMITS.max;
    const requests: CustomerConsultationRequest[] = []; const ids = new Set<string>(); const customers = new Set<string>();
    let maxSeq = 0; let lastSeq = 0; let lastAskedAt = -1;
    for (const value of s.requests as unknown[]) {
      if (typeof value !== "object" || value === null || Array.isArray(value)) fail("request");
      const r = value as Record<string, unknown>;
      if (typeof r.requestId !== "string" || typeof r.customerId !== "string" || !/^customer_\d{6}$/.test(r.customerId)
        || typeof r.itemId !== "string" || !KINDS.includes(r.kind as ConsultationKind)
        || typeof r.questionText !== "string" || r.questionText.trim() === ""
        || !Number.isSafeInteger(r.askedAtMinute) || (r.askedAtMinute as number) < 0 || (r.askedAtMinute as number) > last) fail("fields");
      const requestId = r.requestId as string; const customerId = r.customerId as string; const itemId = r.itemId as string;
      const questionText = r.questionText as string; const askedAtMinute = r.askedAtMinute as number;
      const match = /^consult_(\d+)$/.exec(requestId);
      if (match === null) fail("requestId");
      const seq = Number(match![1]);
      if (!Number.isSafeInteger(seq) || seq < 1 || requestId !== `consult_${String(seq).padStart(4, "0")}` || ids.has(requestId)
        || seq <= lastSeq || seq >= next) fail("requestId");
      if (customers.has(customerId)) fail("customer");
      if (askedAtMinute < lastAskedAt) fail("askedAtOrder");
      if (typeof r.expiresAtMinute !== "number" || !Number.isSafeInteger(r.expiresAtMinute)
        || r.expiresAtMinute <= askedAtMinute || r.expiresAtMinute > askedAtMinute + maxPatience) fail("expiresAt");
      const expiresAtMinute = r.expiresAtMinute as number;
      let status: ConsultationStatus;
      if (r.status === "pending") {
        if (r.answerText !== null || r.answeredBy !== null || r.answeredAtMinute !== null || r.closedAtMinute !== null) fail("pendingAnswer");
        if (expiresAtMinute <= last) fail("pendingExpired");
        status = "pending";
      } else if (r.status === "answered") {
        if (typeof r.answerText !== "string" || r.answerText.trim() === "" || typeof r.answeredBy !== "string" || r.answeredBy.trim() === ""
          || !Number.isSafeInteger(r.answeredAtMinute) || (r.answeredAtMinute as number) < askedAtMinute || (r.answeredAtMinute as number) > last
          || (r.answeredAtMinute as number) >= expiresAtMinute
          || !Number.isSafeInteger(r.closedAtMinute) || r.closedAtMinute !== r.answeredAtMinute) fail("answeredFields");
        status = "answered";
      } else if (r.status === "expired") {
        if (r.answerText !== null || r.answeredBy !== null || r.answeredAtMinute !== null
          || !Number.isSafeInteger(r.closedAtMinute) || (r.closedAtMinute as number) < askedAtMinute || (r.closedAtMinute as number) > last
          || (r.closedAtMinute as number) > expiresAtMinute) fail("expiredFields");
        status = "expired";
      } else { fail("status"); return; }
      if(r.timedOutWhileWaiting!==undefined&&(r.timedOutWhileWaiting!==true||status!=="expired"||r.closedAtMinute!==expiresAtMinute))fail("timeoutMarker");
      try { this.config.getItem(itemId); } catch { fail("item"); }
      ids.add(requestId); customers.add(customerId);
      lastSeq = seq; maxSeq = Math.max(maxSeq, seq); lastAskedAt = askedAtMinute;
      requests.push(Object.freeze({ requestId, customerId, itemId, kind: r.kind as ConsultationKind, questionText, askedAtMinute, status,
        answerText: r.answerText as string | null, answeredBy: r.answeredBy as string | null, answeredAtMinute: r.answeredAtMinute as number | null,
        expiresAtMinute, closedAtMinute: r.closedAtMinute as number | null,...(r.timedOutWhileWaiting===true?{timedOutWhileWaiting:true as const}:{}) }));
    }
    if (maxSeq >= next || next !== maxSeq + 1) fail("sequence");
    this.lastMinute = last; this.sequence = next - 1; this.requests = requests; this.seenCustomers = new Set(customers);this.claims.clear();
  }
}
