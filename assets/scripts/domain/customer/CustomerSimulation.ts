import type { DeterministicRandom } from "../random/DeterministicRandom";

/** TUNING；金额均为整数分，倍率/概率均为整数基点。 */
export interface CustomerArchetype {
  readonly id: string;
  readonly displayName: string;
  readonly spawnWeight: number;
  readonly budgetMinCents: number;
  readonly budgetMaxCents: number;
  readonly preferredCategoryWeights: Readonly<Record<string, number>>;
  readonly purchaseQuantityMin: number;
  readonly purchaseQuantityMax: number;
  readonly priceToleranceMinBps: number;
  readonly priceToleranceMaxBps: number;
  readonly browsingMinutesMin: number;
  readonly browsingMinutesMax: number;
  readonly patienceMinutesMin: number;
  readonly patienceMinutesMax: number;
  /** TUNING：顾客倾向扫码支付的基点；0/缺省为只用现金，是否可扫码还取决于设备解锁。 */
  readonly scanPaymentPreferenceBps?: number;
}

export interface CustomerSpawnRules {
  readonly checkIntervalMinutes: number;
  readonly spawnProbabilityBps: number;
  readonly openingTraffic?: { readonly firstCheckBps:number; readonly dailyStepBps:number; readonly ceilingBps:number };
  readonly maxActiveCustomers: number;
  readonly visitStartMinuteOfDay: number;
  readonly visitEndMinuteOfDay: number;
  readonly maxSpawnPerCheck: number;
}

export interface ShelfOffer {
  readonly itemId: string;
  readonly categoryId: string;
  readonly referencePriceCents: number;
  readonly actualPriceCents: number;
  readonly availableQuantity: number;
  readonly containerId: string;
}

export interface CustomerShopQuery {
  /** 只读货架报价；已陈列可售价、参考价与可售量（实际库存−预留）。 */
  getShelfOffers(shopId: string): readonly ShelfOffer[];
}

export interface CustomerDemandAssessment {
  readonly demandMultiplierBps: number;
  readonly priceAcceptanceMultiplierBps: number;
}

/** 未来市场事件接入点；TASK-007A 默认所有商品为中性 10000 Bps。 */
export interface CustomerDemandPolicy {
  assess(shopId: string, offer: ShelfOffer): CustomerDemandAssessment;
  /** TASK-007D：类别总体需求倍率，直接作用于顾客类别选择权重；缺省中性10000。 */
  categoryDemandMultiplierBps?(shopId: string, categoryId: string): number;
  /** TASK-009C：活动事件对生成概率的整体倍率（基点）；缺省中性10000。 */
  spawnProbabilityMultiplierBps?(shopId: string): number;
  /** TASK-009C：活动事件对某顾客原型生成权重的倍率（基点）；缺省中性10000。 */
  archetypeSpawnWeightMultiplierBps?(shopId: string, archetypeId: string): number;
  /** TASK-012E：店外装饰对“首次购买意愿”的倍率（基点）；缺省中性10000。 */
  firstPurchaseIntentMultiplierBps?(shopId: string, offer: ShelfOffer): number;
  /** TASK-011D：店内装饰对顾客耐心的倍率（基点）；缺省中性10000。 */
  patienceMultiplierBps?(shopId: string, offer: ShelfOffer): number;
}

export const NEUTRAL_CUSTOMER_DEMAND_POLICY: CustomerDemandPolicy = {
  assess(): CustomerDemandAssessment {
    return { demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 };
  },
};

export type CustomerStatus = "entering" | "browsing" | "ready_to_order" | "leaving";

export type CustomerLeaveReason =
  | "out_of_stock"
  | "price_too_high"
  | "budget_insufficient"
  | "no_matching_items"
  | "patience_exhausted"
  | "store_closing";

export interface CustomerIntent {
  readonly categoryId: string;
  readonly desiredQuantity: number;
}

export interface CustomerPlanLine {
  readonly itemId: string;
  readonly containerId: string;
  readonly quantity: number;
  readonly quotedUnitPriceCents: number;
}

export interface CustomerShoppingPlan {
  readonly customerId: string;
  readonly lines: readonly CustomerPlanLine[];
  readonly estimatedTotalCents: number;
}

export interface CustomerRecord {
  readonly id: string;
  readonly archetypeId: string;
  readonly shopId: string;
  readonly arrivedAtMinute: number;
  readonly status: CustomerStatus;
  readonly statusSinceMinute: number;
  readonly browseUntilMinute: number;
  readonly patienceDeadlineMinute: number;
  readonly budgetCents: number;
  readonly priceToleranceBps: number;
  readonly leavingUntilMinute: number | null;
  readonly intent: CustomerIntent | null;
  readonly plan: CustomerShoppingPlan | null;
  readonly leaveReason: CustomerLeaveReason | null;
}

export interface CustomerSnapshot {
  readonly schemaVersion: 1;
  readonly shopId: string;
  readonly lastProcessedMinute: number;
  readonly nextCustomerSequence: number;
  readonly active: readonly CustomerRecord[];
  readonly lastLeaveReason: CustomerLeaveReason | null;
}

export interface CustomerSimulationConfig {
  readonly shopId: string;
  readonly archetypes: readonly CustomerArchetype[];
  readonly spawnRules: CustomerSpawnRules;
  /** 正式运行时提供时，快照恢复还验证类别/商品/货架引用；纯测试可省略。 */
  readonly knownCategoryIds?: readonly string[];
  readonly knownItemIds?: readonly string[];
  readonly knownContainerIds?: readonly string[];
}

export class CustomerSimulationRegistry {
  private readonly byId = new Map<string, CustomerArchetype>();
  public constructor(public readonly config: CustomerSimulationConfig) {
    if (config.archetypes.length === 0) throw new Error("CUSTOMER_NO_ARCHETYPES");
    for (const a of config.archetypes) {
      if (this.byId.has(a.id)) throw new Error(`CUSTOMER_DUPLICATE_ARCHETYPE:${a.id}`);
      validateArchetype(a);
      this.byId.set(a.id, a);
    }
    const r = config.spawnRules;
    if (!Number.isSafeInteger(r.checkIntervalMinutes) || r.checkIntervalMinutes <= 0
      || !Number.isSafeInteger(r.spawnProbabilityBps) || r.spawnProbabilityBps < 0 || r.spawnProbabilityBps > 10000
      || !Number.isSafeInteger(r.maxActiveCustomers) || r.maxActiveCustomers <= 0
      || !Number.isSafeInteger(r.maxSpawnPerCheck) || r.maxSpawnPerCheck <= 0
      || !validMinute(r.visitStartMinuteOfDay) || !validMinute(r.visitEndMinuteOfDay)
      || r.visitStartMinuteOfDay >= r.visitEndMinuteOfDay) throw new Error("CUSTOMER_INVALID_SPAWN_RULES");
  }
  public getArchetypes(): readonly CustomerArchetype[] { return this.config.archetypes; }
  public getArchetype(id: string): CustomerArchetype | null { return this.byId.get(id) ?? null; }
}

function validMinute(value: number): boolean { return Number.isSafeInteger(value) && value >= 0 && value < 1440; }
function validIntRange(min: number, max: number, allowZero: boolean): boolean {
  return Number.isSafeInteger(min) && Number.isSafeInteger(max) && min <= max && (allowZero ? min >= 0 : min > 0);
}
function validateArchetype(a: CustomerArchetype): void {
  if (a.id.trim() === "" || a.displayName.trim() === "" || !Number.isSafeInteger(a.spawnWeight) || a.spawnWeight <= 0) throw new Error(`CUSTOMER_INVALID_ARCHETYPE:${a.id}`);
  if (!validIntRange(a.budgetMinCents, a.budgetMaxCents, false) || !validIntRange(a.purchaseQuantityMin, a.purchaseQuantityMax, false)
    || !validIntRange(a.priceToleranceMinBps, a.priceToleranceMaxBps, false) || a.priceToleranceMinBps <= 0
    || !validIntRange(a.browsingMinutesMin, a.browsingMinutesMax, false) || !validIntRange(a.patienceMinutesMin, a.patienceMinutesMax, false)
    || a.patienceMinutesMin < a.browsingMinutesMin) throw new Error(`CUSTOMER_INVALID_ARCHETYPE:${a.id}`);
  if (a.scanPaymentPreferenceBps !== undefined && (!Number.isSafeInteger(a.scanPaymentPreferenceBps) || a.scanPaymentPreferenceBps < 0 || a.scanPaymentPreferenceBps > 10000)) throw new Error(`CUSTOMER_INVALID_ARCHETYPE:${a.id}`);
  const categories = Object.entries(a.preferredCategoryWeights);
  if (categories.length === 0 || categories.some(([id, w]) => id.trim() === "" || !Number.isSafeInteger(w) || w <= 0)) throw new Error(`CUSTOMER_INVALID_ARCHETYPE:${a.id}`);
}

function integerInRange(random: DeterministicRandom, min: number, max: number): number {
  if (min === max) return min;
  return min + (random.nextUint32() % (max - min + 1));
}
function pickWeighted<T>(random: DeterministicRandom, entries: readonly { key: string; weight: number; value: T }[]): T | null {
  const sorted = [...entries].sort((x, y) => x.key < y.key ? -1 : x.key > y.key ? 1 : 0);
  const total = sorted.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return null;
  let roll = random.nextUint32() % total;
  for (const e of sorted) { if (roll < e.weight) return e.value; roll -= e.weight; }
  return sorted[sorted.length - 1]!.value;
}

/**
 * TASK-007A 纯 TS 顾客模拟。只读报价且不保留任何 ShopEconomy 引用；所有随机消费经会话随机，
 * 时间按绝对游戏分钟逐分钟推进，因此一次性跨度与分段推进完全等价。
 */
export class CustomerSimulation {
  private readonly registry: CustomerSimulationRegistry;
  private atMinute: number;
  private sequence: number;
  private active: CustomerRecord[] = [];
  private lastLeaveReason: CustomerLeaveReason | null = null;

  public constructor(config: CustomerSimulationConfig, private readonly random: DeterministicRandom,
    private readonly query: CustomerShopQuery, startMinute: number,
    private readonly policy: CustomerDemandPolicy = NEUTRAL_CUSTOMER_DEMAND_POLICY) {
    this.registry = new CustomerSimulationRegistry(config);
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("CUSTOMER_INVALID_START_TIME");
    this.atMinute = startMinute; this.sequence = 0;
  }

  public getCurrentMinute(): number { return this.atMinute; }
  public getActiveCustomers(): readonly CustomerRecord[] { return this.active.map(freezeRecord); }
  public getLastLeaveReason(): CustomerLeaveReason | null { return this.lastLeaveReason; }
  public getRegistry(): CustomerSimulationRegistry { return this.registry; }

  public advanceTo(targetMinute: number): void {
    if (!Number.isSafeInteger(targetMinute) || targetMinute < this.atMinute) throw new Error("CUSTOMER_INVALID_TIME_ADVANCE");
    while (this.atMinute < targetMinute) {
      this.atMinute += 1;
      this.advanceExisting();
      this.maybeSpawn();
    }
  }

  private advanceExisting(): void {
    const t = this.atMinute;
    const kept: CustomerRecord[] = [];
    for (const c of this.active) {
      if (c.status === "leaving") {
        if (c.leavingUntilMinute !== null && t >= c.leavingUntilMinute) continue;
        kept.push(c); continue;
      }
      if (c.status === "entering") {
        kept.push({ ...c, status: "browsing", statusSinceMinute: t }); continue;
      }
      if (c.status === "browsing" && t >= c.browseUntilMinute) {
        const next = this.decide(c, t);
        kept.push(next.status === "leaving" ? next : next); continue;
      }
      if (c.status === "ready_to_order" && t >= c.patienceDeadlineMinute) {
        kept.push(this.leave(c, t, "patience_exhausted")); continue;
      }
      kept.push(c);
    }
    this.active = kept;
  }

  private leave(c: CustomerRecord, t: number, reason: CustomerLeaveReason): CustomerRecord {
    this.lastLeaveReason = reason;
    return { ...c, status: "leaving", statusSinceMinute: t, leavingUntilMinute: t + 1, leaveReason: reason };
  }

  private decide(c: CustomerRecord, t: number): CustomerRecord {
    const a = this.registry.getArchetype(c.archetypeId)!;
    const offers = this.query.getShelfOffers(c.shopId);
    const categoryChoice = pickWeighted(this.random, Object.entries(a.preferredCategoryWeights).map(([categoryId, weight]) => ({ key: categoryId, weight: weight * Math.max(0, this.policy.categoryDemandMultiplierBps?.(c.shopId, categoryId) ?? 10000), value: categoryId })));
    if (categoryChoice === null) return this.leave(c, t, "no_matching_items");
    const desiredQuantity = integerInRange(this.random, a.purchaseQuantityMin, a.purchaseQuantityMax);
    const intent: CustomerIntent = { categoryId: categoryChoice, desiredQuantity };
    const inCategory = offers.filter((o) => o.categoryId === categoryChoice).sort((x, y) => x.itemId < y.itemId ? -1 : x.itemId > y.itemId ? 1 : 0);
    const stocked = inCategory.filter((o) => o.availableQuantity > 0);
    if (stocked.length === 0) return this.leave({ ...c, intent }, t, "out_of_stock");
    const acceptable = stocked.filter((o) => {
      const assessment = this.policy.assess(c.shopId, o);
      const limit = Number((BigInt(o.referencePriceCents) * BigInt(c.priceToleranceBps) * BigInt(assessment.priceAcceptanceMultiplierBps)) / BigInt(100000000));
      const demand = assessment.demandMultiplierBps;
      return demand > 0 && o.actualPriceCents <= limit;
    });
    if (acceptable.length === 0) return this.leave({ ...c, intent }, t, "price_too_high");
    const chosen = pickWeighted(this.random, acceptable.map((o) => {
      const assessment = this.policy.assess(c.shopId, o);
      return { key: o.itemId, weight: (a.preferredCategoryWeights[categoryChoice] ?? 0) * Math.max(1, assessment.demandMultiplierBps), value: o };
    }));
    if (chosen === null) return this.leave({ ...c, intent }, t, "price_too_high");
    const affordable = chosen.actualPriceCents > 0 ? Math.floor(c.budgetCents / chosen.actualPriceCents) : 0;
    const quantity = Math.min(desiredQuantity, chosen.availableQuantity, affordable);
    if (quantity <= 0) return this.leave({ ...c, intent }, t, "budget_insufficient");
    const plan: CustomerShoppingPlan = { customerId: c.id, lines: [{ itemId: chosen.itemId, containerId: chosen.containerId, quantity, quotedUnitPriceCents: chosen.actualPriceCents }], estimatedTotalCents: quantity * chosen.actualPriceCents };
    return { ...c, status: "ready_to_order", statusSinceMinute: t, intent, plan, patienceDeadlineMinute: Math.min(c.patienceDeadlineMinute, t + integerInRange(this.random, a.patienceMinutesMin, a.patienceMinutesMax)) };
  }

  private maybeSpawn(): void {
    const r = this.registry.config.spawnRules;
    if (this.atMinute % r.checkIntervalMinutes !== 0) return;
    const minuteOfDay = this.atMinute % 1440;
    if (minuteOfDay < r.visitStartMinuteOfDay || minuteOfDay >= r.visitEndMinuteOfDay) return;
    if (this.active.length >= r.maxActiveCustomers) return;
    const spawnMultiplierBps = Math.max(0, this.policy.spawnProbabilityMultiplierBps?.(this.registry.config.shopId) ?? 10000);
    const effectiveSpawnProbabilityBps = Math.max(0, Math.min(10000, Math.round(r.spawnProbabilityBps * spawnMultiplierBps / 10000)));
    for (let i = 0; i < r.maxSpawnPerCheck && this.active.length < r.maxActiveCustomers; i += 1) {
      if (spawnMultiplierBps <= 0 || (this.random.nextUint32() % 10000) >= effectiveSpawnProbabilityBps) continue;
      const archetypeWeights = this.registry.getArchetypes().map((x) => ({
        key: x.id,
        weight: x.spawnWeight * Math.max(0, this.policy.archetypeSpawnWeightMultiplierBps?.(this.registry.config.shopId, x.id) ?? 10000) / 10000,
        value: x,
      }));
      const a = pickWeighted(this.random, archetypeWeights);
      if (a === null) return;
      this.sequence += 1;
      const id = `customer_${String(this.sequence).padStart(6, "0")}`;
      const budgetCents = integerInRange(this.random, a.budgetMinCents, a.budgetMaxCents);
      const tolerance = integerInRange(this.random, a.priceToleranceMinBps, a.priceToleranceMaxBps);
      const browsing = integerInRange(this.random, a.browsingMinutesMin, a.browsingMinutesMax);
      const patience = Math.max(browsing, integerInRange(this.random, a.patienceMinutesMin, a.patienceMinutesMax));
      this.active.push(freezeRecord({ id, archetypeId: a.id, shopId: this.registry.config.shopId, arrivedAtMinute: this.atMinute, status: "entering", statusSinceMinute: this.atMinute, browseUntilMinute: this.atMinute + browsing, patienceDeadlineMinute: this.atMinute + patience, budgetCents, priceToleranceBps: tolerance, leavingUntilMinute: null, intent: null, plan: null, leaveReason: null }));
    }
  }

  public exportSnapshot(): CustomerSnapshot {
    return { schemaVersion: 1, shopId: this.registry.config.shopId, lastProcessedMinute: this.atMinute, nextCustomerSequence: this.sequence + 1, active: this.active.map(freezeRecord), lastLeaveReason: this.lastLeaveReason };
  }

  public restoreSnapshot(raw: unknown): void {
    const fail = (message: string): never => { throw new Error(`INVALID_CUSTOMER_SNAPSHOT:${message}`); };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== 1 || s.shopId !== this.registry.config.shopId || !Number.isSafeInteger(s.lastProcessedMinute) || (s.lastProcessedMinute as number) < 0 || !Number.isSafeInteger(s.nextCustomerSequence) || (s.nextCustomerSequence as number) < 1 || !Array.isArray(s.active)) fail("header");
    const last = s.lastProcessedMinute as number; const nextSeq = s.nextCustomerSequence as number;
    const rules = this.registry.config.spawnRules; const knownCategories = this.registry.config.knownCategoryIds ? new Set(this.registry.config.knownCategoryIds) : null;
    const knownItems = this.registry.config.knownItemIds ? new Set(this.registry.config.knownItemIds) : null;
    const knownContainers = this.registry.config.knownContainerIds ? new Set(this.registry.config.knownContainerIds) : null;
    const reasons: readonly CustomerLeaveReason[] = ["out_of_stock", "price_too_high", "budget_insufficient", "no_matching_items", "patience_exhausted"];
    if (s.lastLeaveReason !== null && !reasons.includes(s.lastLeaveReason as CustomerLeaveReason)) fail("lastLeaveReason");
    const rawActive = s.active as unknown[];
    if (rawActive.length > rules.maxActiveCustomers) fail("activeLimit");
    const ids = new Set<string>(); const active: CustomerRecord[] = []; let maxSequence = 0;
    for (const item of rawActive) {
      if (typeof item !== "object" || item === null || Array.isArray(item)) fail("activeRecord");
      const c = item as CustomerRecord;
      if (typeof c.id !== "string" || !/^customer_\d{6}$/.test(c.id) || ids.has(c.id)) fail("customerId");
      const suffix = Number(c.id.slice(9)); if (!Number.isSafeInteger(suffix) || suffix <= 0 || suffix >= nextSeq) fail("sequenceOrder"); maxSequence = Math.max(maxSequence, suffix);
      const a = typeof c.archetypeId === "string" ? this.registry.getArchetype(c.archetypeId) : null; if (a === null) fail("archetype");
      if (c.shopId !== this.registry.config.shopId) fail("shop");
      if (!["entering", "browsing", "ready_to_order", "leaving"].includes(c.status)) fail("status");
      if (!Number.isSafeInteger(c.arrivedAtMinute) || c.arrivedAtMinute < 0 || c.arrivedAtMinute > last) fail("arrivedAt");
      if (!Number.isSafeInteger(c.statusSinceMinute) || c.statusSinceMinute < c.arrivedAtMinute || c.statusSinceMinute > last) fail("statusSince");
      if (!Number.isSafeInteger(c.budgetCents) || c.budgetCents < a!.budgetMinCents || c.budgetCents > a!.budgetMaxCents) fail("budget");
      if (!Number.isSafeInteger(c.priceToleranceBps) || c.priceToleranceBps < a!.priceToleranceMinBps || c.priceToleranceBps > a!.priceToleranceMaxBps) fail("tolerance");
      const maxBrowseEnd = c.arrivedAtMinute + a!.browsingMinutesMax;
      if (!Number.isSafeInteger(c.browseUntilMinute) || c.browseUntilMinute < c.arrivedAtMinute + a!.browsingMinutesMin || c.browseUntilMinute > maxBrowseEnd) fail("browseUntil");
      if (!Number.isSafeInteger(c.patienceDeadlineMinute) || c.patienceDeadlineMinute < c.arrivedAtMinute + a!.patienceMinutesMin || c.patienceDeadlineMinute > c.arrivedAtMinute + a!.patienceMinutesMax) fail("patience");
      if (c.status === "entering" && c.arrivedAtMinute !== last) fail("enteringAge");
      if (c.status === "browsing" && c.statusSinceMinute !== c.arrivedAtMinute + 1) fail("browsingStart");
      if (c.status === "leaving") {
        if (!Number.isSafeInteger(c.leavingUntilMinute) || c.leavingUntilMinute !== c.statusSinceMinute + 1 || c.leaveReason === null || !reasons.includes(c.leaveReason)) fail("leaving");
      } else if (c.leavingUntilMinute !== null || c.leaveReason !== null) fail("nonLeavingExitFields");
      if (c.intent !== null) {
        const intentCategory = (c.intent as CustomerIntent).categoryId;
        if (!isPlainObject(c.intent) || typeof intentCategory !== "string" || !((a!.preferredCategoryWeights[intentCategory] ?? 0) > 0) || (knownCategories !== null && !knownCategories.has(intentCategory))) fail("intent");
        const q = (c.intent as CustomerIntent).desiredQuantity; if (!Number.isSafeInteger(q) || q < a!.purchaseQuantityMin || q > a!.purchaseQuantityMax) fail("intentQuantity");
      }
      if (c.status === "entering" || c.status === "browsing") { if (c.plan !== null || c.intent !== null) fail("prematureIntent"); }
      if (c.status === "ready_to_order") {
        if (c.patienceDeadlineMinute < c.statusSinceMinute || c.leaveReason !== null) fail("readyTiming");
      }
      if (c.plan !== null) {
        if (!isPlainObject(c.plan) || (c.plan as CustomerShoppingPlan).customerId !== c.id || !Array.isArray((c.plan as CustomerShoppingPlan).lines) || (c.plan as CustomerShoppingPlan).lines.length === 0) fail("plan");
        let total = 0n; const seenLines = new Set<string>();
        for (const line of (c.plan as CustomerShoppingPlan).lines) {
          if (!isPlainObject(line)) fail("planLine");
          const { itemId, containerId, quantity, quotedUnitPriceCents } = line as CustomerPlanLine;
          if (typeof itemId !== "string" || itemId.trim() === "" || (knownItems !== null && !knownItems.has(itemId)) || seenLines.has(itemId)) fail("planItem");
          if (typeof containerId !== "string" || containerId.trim() === "" || (knownContainers !== null && !knownContainers.has(containerId))) fail("planContainer");
          if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > a!.purchaseQuantityMax || !Number.isSafeInteger(quotedUnitPriceCents) || quotedUnitPriceCents <= 0) fail("planLineValues");
          seenLines.add(itemId); total += BigInt(quantity) * BigInt(quotedUnitPriceCents);
        }
        if (!Number.isSafeInteger((c.plan as CustomerShoppingPlan).estimatedTotalCents) || BigInt((c.plan as CustomerShoppingPlan).estimatedTotalCents) !== total || total > BigInt(c.budgetCents)) fail("planTotal");
      }
      if (c.status === "ready_to_order" && c.plan === null) fail("readyWithoutPlan");
      ids.add(c.id); active.push(freezeRecord({ ...c, intent: c.intent ? { ...c.intent } : null, plan: c.plan ? { ...c.plan, lines: c.plan.lines.map((l) => ({ ...l })) } : null }));
    }
    if (maxSequence >= nextSeq) fail("nextSequence");
    this.active = active; this.atMinute = last; this.sequence = nextSeq - 1; this.lastLeaveReason = s.lastLeaveReason as CustomerLeaveReason | null;
  }
}

function isPlainObject(value: unknown): value is object { return typeof value === "object" && value !== null && !Array.isArray(value); }function freezeRecord(c: CustomerRecord): CustomerRecord {
  return Object.freeze({ ...c, intent: c.intent ? Object.freeze({ ...c.intent }) : null,
    plan: c.plan ? Object.freeze({ ...c.plan, lines: Object.freeze(c.plan.lines.map((l) => Object.freeze({ ...l }))) }) : null });
}
