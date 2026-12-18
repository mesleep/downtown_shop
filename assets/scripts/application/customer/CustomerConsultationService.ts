import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { readCustomerShelfOffers } from "./CustomerShopOffers";

export type ConsultationKind = "availability" | "price" | "location";
export interface CustomerConsultationRequest {
  readonly requestId: string; readonly customerId: string; readonly itemId: string; readonly kind: ConsultationKind;
  readonly questionText: string; readonly askedAtMinute: number; readonly status: "pending" | "answered";
  readonly answerText: string | null; readonly answeredBy: string | null; readonly answeredAtMinute: number | null;
}
export interface CustomerConsultationSnapshot { readonly schemaVersion: 1; readonly lastProcessedMinute: number; readonly nextRequestSequence: number; readonly requests: readonly CustomerConsultationRequest[]; }
export interface CustomerConsultationResult { readonly requestId: string; readonly answerText: string; readonly answeredBy: string; readonly answeredAtMinute: number; }
const KINDS: readonly ConsultationKind[] = ["availability", "price", "location"];
const SHELF_LABEL: Readonly<Record<string, string>> = { shop_shelf_snacks: "零食货架", shop_shelf_daily: "日用品货架", shop_shelf_stationery: "文具货架" };

/**
 * TASK-007D/008 极简咨询：每名到店顾客最多一次（有货/价格/位置），不写经济、不阻塞顾客。
 * 玩家或员工调用同一 answer 接口；员工在“咨询”任务下自动回应；双方不会重复回答同一请求。
 */
export class CustomerConsultationService {
  private lastMinute: number;
  private sequence = 0;
  private seenCustomers = new Set<string>();
  private requests: CustomerConsultationRequest[] = [];
  public constructor(private readonly economy: ShopEconomy, private readonly config: GameConfigRegistry,
    private readonly simulation: CustomerStoreSimulation, private readonly shopId: string, startMinute: number) {
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("CONSULTATION_INVALID_START");
    this.lastMinute = startMinute;
    if (config.getCustomerRoutes().routes.every((route) => route.shopId !== shopId)) throw new Error("CONSULTATION_SHOP_ROUTE_MISSING");
  }
  public getRequests(): readonly CustomerConsultationRequest[] { return this.requests.map((r) => Object.freeze({ ...r })); }
  public getPending(): readonly CustomerConsultationRequest[] { return this.requests.filter((r) => r.status === "pending").map((r) => Object.freeze({ ...r })); }
  private ordinal(customerId: string): number { return Number(customerId.slice("customer_".length)) || 1; }
  private question(kind: ConsultationKind, itemName: string): string {
    return kind === "availability" ? `请问还有${itemName}吗？` : kind === "price" ? `${itemName}多少钱？` : `${itemName}在哪里？`;
  }
  private answerFor(request: CustomerConsultationRequest): string {
    const item = this.config.getItem(request.itemId);
    const offers = readCustomerShelfOffers(this.economy, this.config, this.shopId).filter((offer) => offer.itemId === request.itemId);
    const available = offers.reduce((sum, offer) => sum + offer.availableQuantity, 0);
    const price = this.economy.getRetailPrice(request.itemId);
    const yuan = (cents: number): string => `¥${(cents / 100).toFixed(2)}`;
    if (request.kind === "price") return `${item.name}当前售价${yuan(price)}（参考价${yuan(item.referenceRetailPriceCents)}）。`;
    if (request.kind === "availability") return available > 0 ? `还有${item.name}，货架可售${available}件，${yuan(price)}。` : `抱歉，${item.name}暂时售罄，可向店主询问补货。`;
    if (available <= 0) return `${item.name}暂时没摆上货架，不确定位置；可先问是否还有货。`;
    const places = offers.filter((offer) => offer.availableQuantity > 0).map((offer) => SHELF_LABEL[offer.containerId] ?? offer.containerId);
    return `${item.name}在${Array.from(new Set(places)).join("、")}。`;
  }
  public advanceTo(absMinute: number): void {
    if (!Number.isSafeInteger(absMinute) || absMinute < this.lastMinute) throw new Error("CONSULTATION_INVALID_ADVANCE");
    const items = this.config.getItems();
    for (let minute = this.lastMinute + 1; minute <= absMinute; minute += 1) {
      for (const customer of this.simulation.getActiveCustomers()) {
        if (this.seenCustomers.has(customer.id)) continue;
        if (customer.status !== "browsing" && customer.status !== "walking_to_shelf" && customer.status !== "selecting") continue;
        this.seenCustomers.add(customer.id);
        if (this.requests.length >= 200) continue;
        this.sequence += 1;
        const ordinal = this.ordinal(customer.id);
        const item = items[(ordinal - 1) % Math.max(1, items.length)];
        if (item === undefined) continue;
        const kind = KINDS[(ordinal - 1) % KINDS.length]!;
        this.requests.push(Object.freeze({ requestId: `consult_${String(this.sequence).padStart(4, "0")}`, customerId: customer.id, itemId: item.id,
          kind, questionText: this.question(kind, item.name), askedAtMinute: minute, status: "pending", answerText: null, answeredBy: null, answeredAtMinute: null }));
      }
    }
    if (absMinute > this.lastMinute) this.lastMinute = absMinute;
  }
  public answer(requestId: string, answeredBy: string, absMinute: number): CustomerConsultationResult | null {
    if (answeredBy.trim() === "" || !Number.isSafeInteger(absMinute) || absMinute < 0) return null;
    const index = this.requests.findIndex((r) => r.requestId === requestId);
    if (index < 0) return null;
    const existing = this.requests[index]!;
    if (existing.status === "answered") return null;
    const text = this.answerFor(existing);
    const next: CustomerConsultationRequest = Object.freeze({ ...existing, status: "answered", answerText: text, answeredBy, answeredAtMinute: absMinute });
    this.requests = this.requests.map((r, i) => i === index ? next : r);
    return { requestId, answerText: text, answeredBy, answeredAtMinute: absMinute };
  }
  public answerOldest(answeredBy: string, absMinute: number): CustomerConsultationResult | null {
    const pending = this.requests.find((r) => r.status === "pending");
    return pending === undefined ? null : this.answer(pending.requestId, answeredBy, absMinute);
  }
  public exportSnapshot(): CustomerConsultationSnapshot {
    return { schemaVersion: 1, lastProcessedMinute: this.lastMinute, nextRequestSequence: this.sequence + 1, requests: this.requests.map((r) => ({ ...r })) };
  }
  public restoreSnapshot(raw: unknown): void {
    const fail = (d: string): never => { throw new Error(`INVALID_CONSULTATION_SNAPSHOT:${d}`); };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== 1 || !Number.isSafeInteger(s.lastProcessedMinute) || (s.lastProcessedMinute as number) < 0
      || !Number.isSafeInteger(s.nextRequestSequence) || (s.nextRequestSequence as number) < 1 || !Array.isArray(s.requests)) fail("header");
    const requests: CustomerConsultationRequest[] = []; const ids = new Set<string>(); const customers = new Set<string>(); let maxSeq = 0;
    for (const value of s.requests as unknown[]) {
      if (typeof value !== "object" || value === null || Array.isArray(value)) fail("request");
      const r = value as Record<string, unknown>;
      if (typeof r.requestId !== "string" || ids.has(r.requestId) || typeof r.customerId !== "string" || customers.has(r.customerId)
        || typeof r.itemId !== "string" || !KINDS.includes(r.kind as ConsultationKind) || typeof r.questionText !== "string"
        || !Number.isSafeInteger(r.askedAtMinute) || (r.askedAtMinute as number) < 0 || (r.askedAtMinute as number) > (s.lastProcessedMinute as number)) fail("fields");
      const requestId = r.requestId as string; const customerId = r.customerId as string; const itemId = r.itemId as string;
      const questionText = r.questionText as string; const askedAtMinute = r.askedAtMinute as number;
      try { this.config.getItem(itemId); } catch { fail("item"); }
      if (r.status === "pending") { if (r.answerText !== null || r.answeredBy !== null || r.answeredAtMinute !== null) fail("pendingAnswer"); }
      else if (r.status === "answered") { if (typeof r.answerText !== "string" || r.answerText.trim() === "" || typeof r.answeredBy !== "string" || r.answeredBy.trim() === "" || !Number.isSafeInteger(r.answeredAtMinute) || (r.answeredAtMinute as number) < (r.askedAtMinute as number)) fail("answeredFields"); }
      else fail("status");
      const seq = Number(requestId.slice("consult_".length)); if (!Number.isSafeInteger(seq) || seq < 1) fail("requestId"); maxSeq = Math.max(maxSeq, seq);
      ids.add(requestId); customers.add(customerId);
      requests.push(Object.freeze({ requestId, customerId, itemId, kind: r.kind as ConsultationKind,
        questionText, askedAtMinute, status: r.status as "pending" | "answered",
        answerText: r.answerText as string | null, answeredBy: r.answeredBy as string | null, answeredAtMinute: r.answeredAtMinute as number | null }));
    }
    if (maxSeq >= (s.nextRequestSequence as number)) fail("sequence");
    this.lastMinute = s.lastProcessedMinute as number; this.sequence = (s.nextRequestSequence as number) - 1;
    this.requests = requests; this.seenCustomers = new Set(customers);
  }
}
