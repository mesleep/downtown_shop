import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CustomerConsultationService } from "../../../assets/scripts/application/customer/CustomerConsultationService";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { EmployeeAutomation } from "../../../assets/scripts/application/employee/EmployeeAutomation";
import { CheckoutService } from "../../../assets/scripts/application/shop/CheckoutService";
import { GameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigRegistry";
import type { CustomerSpawnRulesConfig } from "../../../assets/scripts/domain/config/ConfigTypes";
import { buildGameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigValidator";
import { CustomerStoreSimulation, type CustomerStoreSimulationConfig } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import type { CustomerShopQuery } from "../../../assets/scripts/domain/customer/CustomerSimulation";
import { parseCustomerRoutesConfig } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { PRODUCTION_GAME_CONFIG, readProductionConfigRaw } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, SNACK_SHELF, transfer, WAREHOUSE_ID, WATER } from "../../fixtures/economy/EconomyFixture";

interface SetupOptions {
  readonly config?: GameConfigRegistry;
  readonly patience?: number;
  readonly browsingMinutes?: number;
  readonly maxActive?: number;
  readonly visitEndMinute?: number;
  readonly shelfWater?: number;
  readonly seed?: number;
}

/** 用真实内容构造 TASK-008D 咨询场景：正式路由/商品，原型只收窄为单一饮品类别以稳定时间线。 */
function setup(options: SetupOptions = {}) {
  const config = options.config ?? PRODUCTION_GAME_CONFIG;
  const economy = createEconomy(config);
  purchase(economy, "consult-buy", [{ itemId: WATER, quantity: 10 }]);
  const shelfWater = options.shelfWater ?? 6;
  if (shelfWater > 0) transfer(economy, "consult-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, shelfWater);
  const route = parseCustomerRoutesConfig(JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")),
    (id) => config.getRegion(id), new Set(["shop_main"]), () => config.getShop("shop_main").shelfContainerIds).routes[0]!;
  const base = config.getCustomerArchetype("customer_student");
  const patience = options.patience ?? 12;
  const browsingMinutes = options.browsingMinutes ?? 1;
  const archetype = { ...base, id: "customer_consult_test", spawnWeight: 1, preferredCategoryWeights: { category_drinks: 1 },
    scanPaymentPreferenceBps: 0, purchaseQuantityMin: 2, purchaseQuantityMax: 2, budgetMinCents: 300, budgetMaxCents: 300,
    priceToleranceMinBps: 20000, priceToleranceMaxBps: 20000, browsingMinutesMin: browsingMinutes, browsingMinutesMax: browsingMinutes,
    patienceMinutesMin: patience, patienceMinutesMax: patience };
  const simConfig: CustomerStoreSimulationConfig = {
    shopId: "shop_main", archetypes: [archetype], route,
    spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: options.maxActive ?? 1,
      visitStartMinuteOfDay: 0, visitEndMinuteOfDay: options.visitEndMinute ?? 482, maxSpawnPerCheck: 1 },
  };
  const query: CustomerShopQuery = { getShelfOffers: (shopId) => readCustomerShelfOffers(economy, config, shopId) };
  const gateway = new ShopEconomyCustomerGateway(economy);
  const sim = new CustomerStoreSimulation(simConfig, XorShift32Random.fromSeed(options.seed ?? 7), query, gateway, 480);
  const service = new CustomerConsultationService(economy, config, sim, "shop_main", 480);
  return { config, economy, sim, service, simConfig, query, gateway };
}

/** 统一时钟推进：与 GameBootstrap 相同顺序，先顾客模拟，再咨询生命周期。 */
function advanceBoth(sim: CustomerStoreSimulation, service: CustomerConsultationService, toMinute: number): void {
  for (let minute = sim.getCurrentMinute() + 1; minute <= toMinute; minute += 1) {
    sim.advanceTo(minute);
    service.advanceTo(minute);
  }
}

function buildConfigWithSpawnRules(rules: Record<string, unknown>): GameConfigRegistry {
  const raw = readProductionConfigRaw();
  const collections = new Map(raw.collections);
  collections.set("customer_spawn_rules", rules);
  return buildGameConfigRegistry(raw.manifest, collections);
}

function configWithConsultation(patience: number, bonus: number): GameConfigRegistry {
  const raw = readProductionConfigRaw();
  const base = raw.collections.get("customer_spawn_rules") as Record<string, unknown>;
  return buildConfigWithSpawnRules({ ...base, consultationPatienceMinutes: patience, consultationAnswerBonusMinutes: bonus });
}

interface MutableSnapshot {
  schemaVersion: number;
  lastProcessedMinute: number;
  nextRequestSequence: number;
  requests: Array<Record<string, unknown>>;
}

describe("TASK-008D D01 咨询配置与耐心/回答加成", () => {
  it("正式配置含 12/6；旧内容缺省回退默认値；范围外或非整数被验证器拒绝", () => {
    expect(PRODUCTION_GAME_CONFIG.getCustomerSpawnRules()).toMatchObject({ consultationPatienceMinutes: 12, consultationAnswerBonusMinutes: 6 });
    // 旧版 v1 内容缺少新字段时按默认值解析（保持向后兼容）。
    const raw = readProductionConfigRaw();
    const legacyRules: Record<string, unknown> = { ...(raw.collections.get("customer_spawn_rules") as Record<string, unknown>) };
    delete legacyRules.consultationPatienceMinutes; delete legacyRules.consultationAnswerBonusMinutes;
    expect(buildConfigWithSpawnRules(legacyRules).getCustomerSpawnRules()).toMatchObject({ consultationPatienceMinutes: 12, consultationAnswerBonusMinutes: 6 });
    // 旧测试直接 new GameConfigRegistry 且不传新字段时同样回退默认值。
    const direct = new GameConfigRegistry(
      PRODUCTION_GAME_CONFIG.getManifest(), PRODUCTION_GAME_CONFIG.getBalance(), PRODUCTION_GAME_CONFIG.getCategories(),
      PRODUCTION_GAME_CONFIG.getItems(), PRODUCTION_GAME_CONFIG.getSuppliers(), PRODUCTION_GAME_CONFIG.getEquipment(),
      PRODUCTION_GAME_CONFIG.getShopLevels(), PRODUCTION_GAME_CONFIG.getShops(), PRODUCTION_GAME_CONFIG.getRegionRegistry(),
      { schemaVersion: 1, archetypes: PRODUCTION_GAME_CONFIG.getCustomerArchetypes() }, legacyRules as unknown as CustomerSpawnRulesConfig, PRODUCTION_GAME_CONFIG.getCustomerRoutes(),
      PRODUCTION_GAME_CONFIG.getCheckoutRules(), PRODUCTION_GAME_CONFIG.getEmployees(), PRODUCTION_GAME_CONFIG.getFinanceRules(),
      PRODUCTION_GAME_CONFIG.getGrowthRules(),
    );
    expect(direct.getCustomerSpawnRules()).toMatchObject({ consultationPatienceMinutes: 12, consultationAnswerBonusMinutes: 6 });
    // 显式配置可覆盖并通过既有 getter 读取。
    expect(configWithConsultation(3, 0).getCustomerSpawnRules()).toMatchObject({ consultationPatienceMinutes: 3, consultationAnswerBonusMinutes: 0 });
    for (const bad of [
      { consultationPatienceMinutes: 0 }, { consultationPatienceMinutes: 61 }, { consultationPatienceMinutes: 1.5 },
      { consultationAnswerBonusMinutes: -1 }, { consultationAnswerBonusMinutes: 61 }, { consultationAnswerBonusMinutes: "6" },
    ]) {
      expect(() => buildConfigWithSpawnRules({ ...legacyRules, ...bad })).toThrow();
    }
  });
});

describe("TASK-008D 咨询生命周期与真实顾客行为效果", () => {
  it("D01/D03 咨询仅对在店可咨询顾客生成一条；回答延长浏览并关闭请求，之后不再重复生成", () => {
    const { sim, service } = setup();
    advanceBoth(sim, service, 487);
    expect(service.getRequests()).toEqual([]); // 尚在进店/走向浏览点，不满足可咨询状态
    advanceBoth(sim, service, 488);
    expect(service.getPending()).toHaveLength(1);
    expect(service.getPending()[0]).toMatchObject({ requestId: "consult_0001", customerId: "customer_000001", kind: "availability",
      status: "pending", askedAtMinute: 488, expiresAtMinute: 500, closedAtMinute: null, answerText: null, answeredBy: null, answeredAtMinute: null });
    expect(sim.getActiveCustomers()[0]).toMatchObject({ status: "browsing", browseUntilMinute: 489 });
    expect(service.getPendingCount()).toBe(1);
    // 不能在未来回答、不能早于提问回答、不能空署名。
    expect(service.answer("consult_0001", "player", 489)).toBeNull();
    expect(service.answer("consult_0001", "player", 487)).toBeNull();
    expect(service.answer("consult_0001", "   ", 488)).toBeNull();
    expect(service.answer("consult_missing", "player", 488)).toBeNull();
    // 同一分钟回答：浏览截止 489 -> 495（+6），回答后关闭请求并保留历史。
    const result = service.answer("consult_0001", "player", 488);
    expect(result).toMatchObject({ requestId: "consult_0001", answeredBy: "player", answeredAtMinute: 488 });
    expect(result?.answerText).toContain("瓶装矿泉水");
    expect(result?.answerText).toContain("可售6件");
    expect(sim.getActiveCustomers()[0]).toMatchObject({ status: "browsing", browseUntilMinute: 495 });
    expect(service.getRequests()[0]).toMatchObject({ status: "answered", answeredAtMinute: 488, closedAtMinute: 488 });
    expect(service.getPending()).toEqual([]);
    expect(service.getPendingCount()).toBe(0);
    expect(service.getRequestStats()).toEqual({ total: 1, pending: 0, answered: 1, expired: 0 });
    // 玩家/员工都不能重复回答已关闭请求。
    expect(service.answer("consult_0001", "player", 488)).toBeNull();
    expect(service.answer("consult_0001", "employee_young_clerk", 489)).toBeNull();
    expect(service.answerOldest("player", 488)).toBeNull();
    // 原浏览截止 489：延长后顾客仍在浏览，直到 495 才决策。
    advanceBoth(sim, service, 489);
    expect(sim.getActiveCustomers()[0]).toMatchObject({ status: "browsing", browseUntilMinute: 495 });
    advanceBoth(sim, service, 496);
    expect(sim.getActiveCustomers()[0]?.status).toBe("walking_to_shelf");
    expect(service.getRequests()).toHaveLength(1);
    expect(service.getPending()).toEqual([]);
  });

  it("D01 超过 consultationPatienceMinutes 自动过期：不计 pending、不可回答、历史保留且不再重复生成", () => {
    const { economy, config, sim, service } = setup({ patience: 40 });
    advanceBoth(sim, service, 488);
    expect(service.getPending()[0]).toMatchObject({ askedAtMinute: 488, expiresAtMinute: 500 });
    advanceBoth(sim, service, 499);
    expect(service.getPending()).toHaveLength(1);
    advanceBoth(sim, service, 500);
    expect(service.getPending()).toEqual([]);
    expect(service.getPendingCount()).toBe(0);
    expect(service.getRequests()[0]).toMatchObject({ status: "expired", closedAtMinute: 500, expiresAtMinute: 500,
      answerText: null, answeredBy: null, answeredAtMinute: null });
    expect(service.answer("consult_0001", "player", 500)).toBeNull();
    expect(service.answerOldest("player", 500)).toBeNull();
    expect(service.getRequestStats()).toEqual({ total: 1, pending: 0, answered: 0, expired: 1 });
    // 顾客仍在店内（耐心 40），但同一顾客不会再次生成咨询。
    expect(sim.getActiveCustomers()[0]).not.toBeUndefined();
    advanceBoth(sim, service, 510);
    expect(service.getRequests()).toHaveLength(1);
    expect(service.getPending()).toEqual([]);
    // 过期历史随 v2 快照保留并严格往返。
    const snap = JSON.parse(JSON.stringify(service.exportSnapshot()));
    const restored = new CustomerConsultationService(economy, config, sim, "shop_main", 0);
    restored.restoreSnapshot(snap);
    expect(restored.getRequests()[0]).toMatchObject({ status: "expired", closedAtMinute: 500 });
    expect(restored.exportSnapshot()).toEqual(service.exportSnapshot());
    // consultationPatienceMinutes 可配置：3 分钟时 488+3=491 到期。
    const custom = setup({ config: configWithConsultation(3, 6), patience: 40 });
    advanceBoth(custom.sim, custom.service, 488);
    expect(custom.service.getPending()[0]).toMatchObject({ askedAtMinute: 488, expiresAtMinute: 491 });
    advanceBoth(custom.sim, custom.service, 490);
    expect(custom.service.getPending()).toHaveLength(1);
    advanceBoth(custom.sim, custom.service, 491);
    expect(custom.service.getRequests()[0]).toMatchObject({ status: "expired", closedAtMinute: 491 });
    expect(custom.service.getPending()).toEqual([]);
    // consultationAnswerBonusMinutes=0 是合法配置：仍可回答（记录关闭），只是不延长顾客截止时间。
    const noBonus = setup({ config: configWithConsultation(12, 0), patience: 40 });
    advanceBoth(noBonus.sim, noBonus.service, 488);
    expect(noBonus.service.answer("consult_0001", "player", 488)).not.toBeNull();
    expect(noBonus.sim.getActiveCustomers()[0]?.browseUntilMinute).toBe(489);
    expect(noBonus.service.getRequests()[0]).toMatchObject({ status: "answered", closedAtMinute: 488 });
  });

  it("D01 顾客开始离店/已离店即自动过期且不能回答；连续客流离店后 pending 不累积", () => {
    // 缺货顾客在决策分钟开始离店：服务尚未推进时 getPending/answer 也拒绝（防御性过滤），推进后落为 expired。
    const empty = setup({ shelfWater: 0, patience: 40 });
    advanceBoth(empty.sim, empty.service, 488);
    expect(empty.service.getPending()).toHaveLength(1);
    empty.sim.advanceTo(489); // 顾客在 489 缺货离店，咨询服务仍停在 488
    expect(empty.sim.getActiveCustomers()[0]).toMatchObject({ status: "leaving", leaveReason: "out_of_stock" });
    expect(empty.service.getPending()).toEqual([]);
    expect(empty.service.answer("consult_0001", "player", 488)).toBeNull();
    empty.service.advanceTo(489);
    expect(empty.service.getRequests()[0]).toMatchObject({ status: "expired", closedAtMinute: 489, answerText: null, answeredBy: null, answeredAtMinute: null });
    expect(empty.service.answer("consult_0001", "player", 489)).toBeNull();
    advanceBoth(empty.sim, empty.service, 510);
    expect(empty.sim.getActiveCustomers()).toEqual([]);
    expect(empty.service.getRequests()).toHaveLength(1);
    expect(empty.service.getPending()).toEqual([]);
    expect(empty.service.getRequestStats()).toMatchObject({ total: 1, pending: 0, expired: 1 });

    // 短耐心连续 4 名顾客先后离店：每人的 pending 随离店过期，不会留下可回答的陈旧待办。
    const flow = setup({ patience: 4, maxActive: 4, visitEndMinute: 485 });
    advanceBoth(flow.sim, flow.service, 497);
    expect(flow.service.getRequests()).toHaveLength(4);
    expect(new Set(flow.service.getRequests().map((request) => request.customerId)).size).toBe(4);
    expect(flow.service.getRequests().every((request) => request.status === "expired")).toBe(true);
    expect(flow.service.getPending()).toEqual([]);
    expect(flow.service.getPendingCount()).toBe(0);
    advanceBoth(flow.sim, flow.service, 540);
    expect(flow.sim.getActiveCustomers()).toEqual([]);
    expect(flow.service.getRequests()).toHaveLength(4);
    expect(flow.service.getRequests().every((request) => request.status === "expired" && request.closedAtMinute !== null)).toBe(true);
    expect(flow.service.getPending()).toEqual([]);
    expect(flow.service.getRequestStats()).toEqual({ total: 4, pending: 0, answered: 0, expired: 4 });
  });

  it("D03 回答延长临期顾客的耐心并完成原本会超时的购买；扩展后的快照可严格恢复", () => {
    const initialWallet = setup().economy.getWalletBalanceCents();
    const build = () => {
      const state = setup({ patience: 12 });
      const checkout = new CheckoutService(state.economy, state.sim, state.config, { ...state.config.getCheckoutRules(), cashServiceMinutes: 1 });
      checkout.enterStation(481, "player");
      return { ...state, checkout };
    };
    const control = build();
    const helped = build();
    for (let minute = 481; minute <= 489; minute += 1) {
      for (const run of [control, helped]) { run.sim.advanceTo(minute); run.service.advanceTo(minute); run.checkout.advanceTo(minute); }
    }
    expect(control.service.getRequests()).toHaveLength(1);
    expect(helped.service.getRequests()).toHaveLength(1);
    expect(helped.service.getPending()).toHaveLength(1);
    expect(helped.sim.getActiveCustomers()[0]).toMatchObject({ status: "walking_to_shelf", patienceDeadlineMinute: 501 });
    // 对照：不回答，顾客在 501 候队超时离店且不成交。
    // 实验：在 489 回答（顾客仍真实在店），耐心截止 501 -> 507。
    const answer = helped.service.answer("consult_0001", "player", 489);
    expect(answer?.answerText).toContain("可售6件");
    expect(helped.sim.getActiveCustomers()[0]).toMatchObject({ status: "walking_to_shelf", patienceDeadlineMinute: 507 });
    expect(helped.service.getRequests()[0]).toMatchObject({ status: "answered", answeredBy: "player", answeredAtMinute: 489, closedAtMinute: 489 });
    // 扩展后的顾客状态可被严格恢复（时长上界放宽但仍封顶），咨询快照一并往返。
    const simSnapshot = JSON.parse(JSON.stringify(helped.sim.exportSnapshot()));
    const consultationSnapshot = JSON.parse(JSON.stringify(helped.service.exportSnapshot()));
    const restoredSim = new CustomerStoreSimulation(helped.simConfig, XorShift32Random.fromSeed(7), helped.query, helped.gateway, 480);
    restoredSim.restoreSnapshot(simSnapshot);
    expect(restoredSim.getActiveCustomers()[0]).toMatchObject({ status: "walking_to_shelf", patienceDeadlineMinute: 507 });
    const restoredService = new CustomerConsultationService(helped.economy, helped.config, restoredSim, "shop_main", 0);
    restoredService.restoreSnapshot(consultationSnapshot);
    expect(restoredService.exportSnapshot()).toEqual(helped.service.exportSnapshot());
    expect(restoredSim.exportSnapshot()).toEqual(helped.sim.exportSnapshot());
    const tampered = JSON.parse(JSON.stringify(simSnapshot)) as { active: Array<Record<string, unknown>> };
    tampered.active[0]!.patienceDeadlineMinute = 489 + 12 + 61; // 超过“顾客耐心上限 + 咨询加成上限”的恢复上界
    expect(() => restoredSim.restoreSnapshot(tampered)).toThrow(/INVALID_STORE_CUSTOMER_SNAPSHOT/);
    // 501：对照已超时离店，被回答的顾客仍在走往候队。
    for (let minute = 490; minute <= 501; minute += 1) {
      for (const run of [control, helped]) { run.sim.advanceTo(minute); run.service.advanceTo(minute); run.checkout.advanceTo(minute); }
    }
    expect(control.sim.getActiveCustomers()[0]).toMatchObject({ status: "leaving", leaveReason: "queue_timeout" });
    expect(helped.sim.getActiveCustomers()[0]?.status).not.toBe("leaving");
    // 504 到队首开始服务，505 完成真实销售；对照无成交。
    for (let minute = 502; minute <= 510; minute += 1) {
      for (const run of [control, helped]) { run.sim.advanceTo(minute); run.service.advanceTo(minute); run.checkout.advanceTo(minute); }
    }
    expect(control.sim.getOperatingStatistics()).toMatchObject({ arrivals: 1, served: 0 });
    expect(control.checkout.getView().completedCount).toBe(0);
    expect(control.economy.getWalletBalanceCents()).toBe(initialWallet);
    expect(control.service.getRequests()[0]).toMatchObject({ status: "expired", closedAtMinute: 500 });
    expect(helped.sim.getOperatingStatistics()).toMatchObject({ arrivals: 1, served: 1 });
    expect(helped.checkout.getView().completedCount).toBe(1);
    expect(helped.checkout.getLastResult()).toMatchObject({ customerId: "customer_000001", revenueCents: 300, completedAtMinute: 505 });
    expect(helped.economy.getWalletBalanceCents()).toBe(initialWallet + 300);
    expect(helped.economy.getOrders().filter((order) => order.status === "completed")).toHaveLength(1);
    expect(helped.service.getRequests()[0]).toMatchObject({ status: "answered", answeredBy: "player", answeredAtMinute: 489 });
  });

  it("D01 员工仅在咨询任务且在岗时自动回答仍有效的请求；过期/离店请求不会被自动回答", () => {
    const employee = PRODUCTION_GAME_CONFIG.getEmployee("employee_young_clerk");
    // 在岗员工切到咨询任务后，在请求出现的同一分钟自动回答。
    const live = setup({ patience: 40 });
    const liveCheckout = new CheckoutService(live.economy, live.sim, live.config, live.config.getCheckoutRules());
    const liveAutomation = new EmployeeAutomation(live.economy, live.config, live.sim, liveCheckout, employee, 480, live.service);
    liveAutomation.advanceTo(480);
    expect(liveAutomation.assignTask("consultation")).toBe(true);
    for (let minute = 481; minute <= 490 && live.service.getRequests().length === 0; minute += 1) {
      live.sim.advanceTo(minute); live.service.advanceTo(minute); liveAutomation.advanceTo(minute);
    }
    expect(live.service.getRequests()).toHaveLength(1);
    expect(live.service.getRequests()[0]).toMatchObject({ status: "answered", answeredBy: employee.id, answeredAtMinute: 488, closedAtMinute: 488 });
    expect(live.service.getPending()).toHaveLength(0);
    expect(live.service.answerOldest("player", 488)).toBeNull();
    // 员工仍是收银任务时，短耐心顾客离店令请求先过期；之后切到咨询任务也不会补答过期请求。
    const stale = setup({ patience: 4 });
    const staleCheckout = new CheckoutService(stale.economy, stale.sim, stale.config, stale.config.getCheckoutRules());
    const staleAutomation = new EmployeeAutomation(stale.economy, stale.config, stale.sim, staleCheckout, employee, 480, stale.service);
    staleAutomation.advanceTo(480);
    expect(staleAutomation.getTask()).toBe("cashier");
    for (let minute = 481; minute <= 494; minute += 1) {
      stale.sim.advanceTo(minute); stale.service.advanceTo(minute); staleAutomation.advanceTo(minute);
    }
    expect(stale.service.getRequests()).toHaveLength(1);
    expect(stale.service.getRequests()[0]).toMatchObject({ status: "expired", answeredBy: null, answeredAtMinute: null });
    expect(staleAutomation.assignTask("consultation")).toBe(true);
    for (let minute = 495; minute <= 510; minute += 1) {
      stale.sim.advanceTo(minute); stale.service.advanceTo(minute); staleAutomation.advanceTo(minute);
    }
    expect(stale.service.getRequests()[0]).toMatchObject({ status: "expired", answeredBy: null, answeredAtMinute: null });
    expect(stale.service.getRequestStats()).toEqual({ total: 1, pending: 0, answered: 0, expired: 1 });
  });

  it("D02 咨询快照 v2 严格校验：自身导出可往返，旧版本/非法状态/非法时间/非法序号均拒绝且不污染当前状态", () => {
    const state = setup({ patience: 40 });
    advanceBoth(state.sim, state.service, 488);
    const pendingSnapshot = JSON.parse(JSON.stringify(state.service.exportSnapshot())) as MutableSnapshot;
    expect(pendingSnapshot.schemaVersion).toBe(2);
    const restored = new CustomerConsultationService(state.economy, state.config, state.sim, "shop_main", 0);
    restored.restoreSnapshot(pendingSnapshot);
    expect(restored.exportSnapshot()).toEqual(state.service.exportSnapshot());
    const rejectPending = (mutate: (snapshot: MutableSnapshot) => void): void => {
      const bad = JSON.parse(JSON.stringify(pendingSnapshot)) as MutableSnapshot;
      mutate(bad);
      expect(() => restored.restoreSnapshot(bad)).toThrow(/INVALID_CONSULTATION_SNAPSHOT/);
      expect(restored.exportSnapshot()).toEqual(state.service.exportSnapshot()); // 失败恢复不污染原状态
    };
    rejectPending((snapshot) => { snapshot.schemaVersion = 1; }); // v1 不再静默接受
    rejectPending((snapshot) => { snapshot.requests[0]!.status = "cancelled"; });
    rejectPending((snapshot) => { snapshot.requests[0]!.closedAtMinute = 488; }); // pending 不得有关闭时间
    rejectPending((snapshot) => { snapshot.requests[0]!.expiresAtMinute = 488; });
    rejectPending((snapshot) => { snapshot.requests[0]!.expiresAtMinute = 488 + 61; });
    rejectPending((snapshot) => { delete snapshot.requests[0]!.expiresAtMinute; });
    rejectPending((snapshot) => { snapshot.requests[0]!.askedAtMinute = 489; });
    rejectPending((snapshot) => { snapshot.requests[0]!.requestId = "consult_1"; });
    rejectPending((snapshot) => { snapshot.requests[0]!.itemId = "item_not_exists"; });
    rejectPending((snapshot) => { snapshot.nextRequestSequence = 1; });
    rejectPending((snapshot) => { snapshot.lastProcessedMinute = 500; }); // 已到过期分钟仍挂 pending
    expect(restored.getPending()).toHaveLength(1);
    // 回答后的快照：字段必须自洽（closedAt=answeredAt，且回答早于过期）。
    expect(restored.answer("consult_0001", "player", 488)).not.toBeNull();
    const answeredSnapshot = JSON.parse(JSON.stringify(restored.exportSnapshot())) as MutableSnapshot;
    const restoredAnswered = new CustomerConsultationService(state.economy, state.config, state.sim, "shop_main", 0);
    restoredAnswered.restoreSnapshot(answeredSnapshot);
    const rejectAnswered = (mutate: (snapshot: MutableSnapshot) => void): void => {
      const bad = JSON.parse(JSON.stringify(answeredSnapshot)) as MutableSnapshot;
      mutate(bad);
      expect(() => restoredAnswered.restoreSnapshot(bad)).toThrow(/INVALID_CONSULTATION_SNAPSHOT/);
    };
    rejectAnswered((snapshot) => { snapshot.requests[0]!.answerText = null; });
    rejectAnswered((snapshot) => { snapshot.requests[0]!.answeredBy = "   "; });
    rejectAnswered((snapshot) => { snapshot.requests[0]!.answeredAtMinute = 500; }); // 恰在过期分钟回答非法
    rejectAnswered((snapshot) => { snapshot.requests[0]!.answeredAtMinute = 487; });
    rejectAnswered((snapshot) => { snapshot.requests[0]!.closedAtMinute = 489; });
    rejectAnswered((snapshot) => {
      snapshot.requests.push({ ...snapshot.requests[0]!, requestId: "consult_0002" });
      snapshot.nextRequestSequence = 3;
    }); // 同一顾客不得有两条咨询记录
    // 过期快照：closedAt 必须落在 [askedAt, min(lastProcessed, expiresAt)]。
    const expiredState = setup();
    advanceBoth(expiredState.sim, expiredState.service, 500);
    const expiredSnapshot = JSON.parse(JSON.stringify(expiredState.service.exportSnapshot())) as MutableSnapshot;
    expect(expiredSnapshot.requests[0]).toMatchObject({ status: "expired", expiresAtMinute: 500, closedAtMinute: 500 });
    const restoredExpired = new CustomerConsultationService(expiredState.economy, expiredState.config, expiredState.sim, "shop_main", 0);
    restoredExpired.restoreSnapshot(expiredSnapshot);
    expect(restoredExpired.exportSnapshot()).toEqual(expiredState.service.exportSnapshot());
    const badClosedExpired = JSON.parse(JSON.stringify(expiredSnapshot)) as MutableSnapshot;
    badClosedExpired.requests[0]!.closedAtMinute = 501;
    expect(() => restoredExpired.restoreSnapshot(badClosedExpired)).toThrow(/INVALID_CONSULTATION_SNAPSHOT/);
    const badAnsweredExpired = JSON.parse(JSON.stringify(expiredSnapshot)) as MutableSnapshot;
    badAnsweredExpired.requests[0]!.answerText = "迟到回答";
    expect(() => restoredExpired.restoreSnapshot(badAnsweredExpired)).toThrow(/INVALID_CONSULTATION_SNAPSHOT/);
  });
});
