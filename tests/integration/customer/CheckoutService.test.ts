import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { SetRetailPrice } from "../../../assets/scripts/application/economy/SetRetailPrice";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { CheckoutService } from "../../../assets/scripts/application/shop/CheckoutService";
import { EmployeeAutomation } from "../../../assets/scripts/application/employee/EmployeeAutomation";
import { CustomerConsultationService } from "../../../assets/scripts/application/customer/CustomerConsultationService";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import { parseCustomerRoutesConfig } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession } from "../../fixtures/config/ProductionConfigFixture";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, SNACK_SHELF, transfer, WAREHOUSE_ID, WATER } from "../../fixtures/economy/EconomyFixture";

function setup(options: { maxActive?: number; visitEndMinute?: number; scanPreferenceBps?: number; scanUnlocked?: boolean; rules?: ConstructorParameters<typeof CheckoutService>[3]; speed?: ConstructorParameters<typeof CheckoutService>[5]; safeRelease?: boolean } = {}) {
  const economy = createEconomy(PRODUCTION_GAME_CONFIG);
  purchase(economy, "co-buy", [{ itemId: WATER, quantity: 10 }]);
  transfer(economy, "co-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
  const route = parseCustomerRoutesConfig(JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")),
    (id) => PRODUCTION_GAME_CONFIG.getRegion(id), new Set(["shop_main"]), () => PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds).routes[0]!;
  const base = PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student");
  const archetype = { ...base, id: "customer_checkout_test", spawnWeight: 1, preferredCategoryWeights: { category_drinks: 1 },
    scanPaymentPreferenceBps: options.scanPreferenceBps ?? 0, purchaseQuantityMin: 2, purchaseQuantityMax: 2, budgetMinCents: 300, budgetMaxCents: 300,
    priceToleranceMinBps: 20000, priceToleranceMaxBps: 20000, browsingMinutesMin: 1, browsingMinutesMax: 1,
    patienceMinutesMin: 40, patienceMinutesMax: 40 };
  const sim = new CustomerStoreSimulation({ shopId: "shop_main", archetypes: [archetype], route,
    spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: options.maxActive ?? 6, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: options.visitEndMinute ?? 482, maxSpawnPerCheck: 1 } },
    XorShift32Random.fromSeed(7), { getShelfOffers: (id) => readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, id) },
    new ShopEconomyCustomerGateway(economy), 480);
  const checkout = new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG, options.rules, () => options.scanUnlocked === true, options.speed, options.safeRelease);
  return { economy, sim, checkout };
}
describe("TASK-007C 正式收银与真实销售", () => {
  it("只因到达队首而开始，现金12分钟后自动完成一次交易；重复推进不重复结算", () => {
    const { economy, sim, checkout } = setup();
    expect(checkout.enterStation(490)).toBe(true);
    expect(checkout.getActive()).toBeNull(); // 尚无人到队首
    expect(checkout.getView()).toMatchObject({ stationOccupied: true, waitingCount: 0, completedCount: 0 });
    sim.advanceTo(505);
    sim.getCheckoutQueue().markArrived("customer_000001");
    const wallet = economy.getWalletBalanceCents();
    expect(checkout.advanceTo(505)).toBeNull();
    expect(checkout.getActive()).toMatchObject({ customerId: "customer_000001", paymentMethod: "cash", startedAtMinute: 505, completesAtMinute: 517, totalCents: 300 });
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("serving");
    expect(checkout.advanceTo(516)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    const result = checkout.advanceTo(517);
    expect(result).toMatchObject({ customerId: "customer_000001", paymentMethod: "cash", revenueCents: 300, completedAtMinute: 517 });
    expect(economy.getWalletBalanceCents()).toBe(wallet + 300);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("completed");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 4, reservedQuantity: 0 });
    expect(economy.getLedgerEntries().filter((e) => e.type === "sale")).toHaveLength(1);
    expect(sim.getActiveCustomers()[0]?.status).toBe("leaving");
    expect(checkout.advanceTo(517)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet + 300);
    expect(checkout.getView()).toMatchObject({ active: null, waitingCount: 0, completedCount: 1 });
  });
  it("提前到达重复计时不重置；离开岗位明确取消当前订单、释放预留并让顾客离店，不收钱", () => {
    const { economy, sim, checkout } = setup();
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001");
    checkout.enterStation(505);
    expect(checkout.getActive()?.completesAtMinute).toBe(517);
    expect(checkout.enterStation(510)).toBe(true);
    expect(checkout.getActive()?.completesAtMinute).toBe(517);
    const wallet = economy.getWalletBalanceCents();
    expect(checkout.leaveStation()).toBe(true);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("cancelled");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    expect(sim.getActiveCustomers()[0]).toMatchObject({ status: "leaving", leaveReason: "service_interrupted", orderId: null });
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    expect(economy.getLedgerEntries().every((e) => e.type === "purchase")).toBe(true);
    expect(checkout.advanceTo(530)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet);
  });
  it("正式收银界面打开不冻结统一时钟，按游戏分钟显示进度；离开岗位走同一取消策略", () => {
    const { economy, sim, checkout } = setup();
    const session = createTestSession();
    const ui = new ShopUiController(session, economy, PRODUCTION_GAME_CONFIG, checkout);
    expect(ui.openCheckout()).toBe(true);
    expect(ui.isOfficialCheckout()).toBe(true);
    expect(session.isPaused()).toBe(false); // 与采购/货架冻结弹窗不同
    expect(ui.getOfficialCheckoutView()).toMatchObject({ stationOccupied: true, active: null, waitingCount: 0 });
    sim.advanceTo(505); checkout.advanceTo(505);
    expect(ui.getOfficialCheckoutView()).toMatchObject({ active: { customerId: "customer_000001", paymentMethod: "cash", completesAtMinute: 517 }, progressBps: 0 });
    checkout.advanceTo(511);
    expect(ui.getOfficialCheckoutView()?.progressBps).toBe(5000);
    ui.closeModal();
    expect(session.isPaused()).toBe(false);
    expect(ui.isOfficialCheckout()).toBe(false);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("cancelled");
    expect(economy.getWalletBalanceCents()).toBe(98900);
    // 重新到岗：已取消顾客离店，不再被服务或产生收入。
    checkout.enterStation(512);
    expect(checkout.advanceTo(530)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(98900);
  });
  it("连续接待两名真实排队顾客：队首前移后自动开始下一单，各只结算一次；可用扫码设备时6分钟完成", () => {
    const { economy, sim, checkout } = setup({ maxActive: 2, visitEndMinute: 483, scanPreferenceBps: 10000, scanUnlocked: true });
    const wallet = economy.getWalletBalanceCents();
    sim.advanceTo(512);
    expect(sim.getQueueEntries().map((q) => q.customerId)).toEqual(["customer_000001", "customer_000002"]);
    expect(sim.getQueueEntries().every((q) => q.arrival === "arrived")).toBe(true);
    checkout.enterStation(512);
    expect(checkout.getActive()).toMatchObject({ customerId: "customer_000001", paymentMethod: "scan", startedAtMinute: 512, completesAtMinute: 518, totalCents: 300 });
    // 统一分钟逐分推进模拟运行时；完成首单后第二名自动前移/开始。
    let firstDone: ReturnType<typeof checkout.advanceTo> = null;
    for (let minute = 512; minute <= 535; minute += 1) {
      sim.advanceTo(minute);
      const done = checkout.advanceTo(minute);
      if (done !== null) firstDone = firstDone ?? done;
    }
    expect(firstDone).toMatchObject({ customerId: "customer_000001", paymentMethod: "scan", revenueCents: 300, completedAtMinute: 518 });
    expect(checkout.getView()).toMatchObject({ completedCount: 2, active: null, waitingCount: 0 });
    expect(checkout.getLastResult()).toMatchObject({ customerId: "customer_000002", paymentMethod: "scan", revenueCents: 300 });
    expect(economy.getWalletBalanceCents()).toBe(wallet + 600);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 2, reservedQuantity: 0 });
    expect(economy.getLedgerEntries().filter((e) => e.type === "sale")).toHaveLength(2);
    expect(economy.getOrders().filter((o) => o.status === "completed")).toHaveLength(2);
    expect(economy.getOrders().filter((o) => o.status === "serving" || o.status === "reserved")).toEqual([]);
  });
  it("扫码偏好顾客在设备未解锁时按配置回落现金12分钟，不伪报扫码", () => {
    const { sim, checkout } = setup({ scanPreferenceBps: 10000, scanUnlocked: false });
    sim.advanceTo(505); checkout.enterStation(505);
    expect(checkout.getActive()).toMatchObject({ paymentMethod: "cash", completesAtMinute: 517 });
  });
  it("TASK-008 初始员工默认收银在岗并与玩家共用同一服务；玩家不能并行服务同单，换岗立即离岗取消", () => {
    const { economy, sim, checkout } = setup();
    const employee = PRODUCTION_GAME_CONFIG.getEmployee("employee_young_clerk");
    const automation = new EmployeeAutomation(economy, PRODUCTION_GAME_CONFIG, sim, checkout, employee, 480);
    automation.advanceTo(480);
    expect(automation.getPresentationState()).toEqual({ task: "cashier", onDuty: true, stationedAtCheckout: true });
    expect(checkout.getOperatorId()).toBe(employee.id);
    expect(checkout.enterStation(481, "player")).toBe(false);
    for (let minute = 481; minute <= 520; minute += 1) {
      sim.advanceTo(minute); automation.advanceTo(minute); checkout.advanceTo(minute);
    }
    expect(economy.getWalletBalanceCents()).toBe(98900 + 300);
    expect(economy.getOrders().filter((o) => o.status === "completed")).toHaveLength(1);
    // 下一名顾客正在被员工服务时换岗：同一取消策略，不留孤立预留或半完成订单。
    const second = setup({ maxActive: 1, visitEndMinute: 482 });
    const automation2 = new EmployeeAutomation(second.economy, PRODUCTION_GAME_CONFIG, second.sim, second.checkout, employee, 480);
    automation2.advanceTo(480);
    for (let minute = 481; minute <= 508; minute += 1) { second.sim.advanceTo(minute); automation2.advanceTo(minute); second.checkout.advanceTo(minute); }
    expect(second.checkout.getOperatorId()).toBe(employee.id);
    expect(automation2.assignTask("restock")).toBe(true);
    expect(second.checkout.getOperatorId()).toBeNull();
    expect(second.economy.getOrders().every((o) => o.status === "cancelled")).toBe(true);
    expect(second.economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity ?? 0).toBe(0);
    // 独立快照严格恢复。
    const snap = JSON.parse(JSON.stringify(automation2.exportSnapshot()));
    const restored = new EmployeeAutomation(second.economy, PRODUCTION_GAME_CONFIG, second.sim, second.checkout, employee, 0);
    restored.restoreSnapshot(snap);
    expect(restored.getTask()).toBe("restock");
    const bad = { ...snap, task: "unknown_task" }; expect(() => restored.restoreSnapshot(bad)).toThrow();
    const badDuty = { ...snap, onDuty: false }; expect(() => restored.restoreSnapshot(badDuty)).toThrow();
  });
  it("TASK-008 员工自动补货复用门店规划器，默认保持玩家售价；下班后不再工作", () => {
    const { economy, sim, checkout } = setup();
    const employee = PRODUCTION_GAME_CONFIG.getEmployee("employee_young_clerk");
    const automation = new EmployeeAutomation(economy, PRODUCTION_GAME_CONFIG, sim, checkout, employee, 480);
    automation.advanceTo(480);
    expect(automation.getTask()).toBe("cashier");
    automation.assignTask("restock");
    expect(checkout.getOperatorId()).toBeNull();
    // 玩家手动价与玩家自有库存都不应被员工补货逻辑改写/扣款。
    new SetRetailPrice(economy).execute({ shopId: "shop_main", itemId: WATER, priceCents: 190 });
    const wallet = economy.getWalletBalanceCents();
    automation.advanceTo(495);
    expect(automation.getLastRestockResult()).toMatchObject({ restockedQuantity: 4, restockedItemCount: 1, fullySuccessful: true });
    const shelfTotal = PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds.reduce((sum, id) => sum + (economy.getInventoryRecord(id, WATER)?.quantity ?? 0), 0);
    expect(shelfTotal).toBe(10);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity ?? 0).toBe(0);
    expect(economy.getRetailPrice(WATER)).toBe(190);
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    automation.advanceTo(1201);
    expect(automation.isOnDuty()).toBe(false);
    expect(checkout.getOperatorId()).toBeNull();
  });
  it("TASK-007D/008 顾客一次咨询按真实库存/售价生成回答；玩家与员工同接口且同一请求只答一次", () => {
    const first = setup();
    const service = new CustomerConsultationService(first.economy, PRODUCTION_GAME_CONFIG, first.sim, "shop_main", 480);
    for (let m = 481; m <= 500 && service.getPending().length === 0; m += 1) { first.sim.advanceTo(m); service.advanceTo(m); }
    expect(service.getPending()).toHaveLength(1);
    expect(service.getPending()[0]).toMatchObject({ requestId: "consult_0001", customerId: "customer_000001", kind: "availability", status: "pending" });
    // 回答必须发生在统一游戏时钟已推进到的分钟（不能在未来回答）；先推进到提问后的下一分钟再回应。
    const answerMinute = service.getPending()[0]!.askedAtMinute + 1;
    first.sim.advanceTo(answerMinute); service.advanceTo(answerMinute);
    expect(service.getPending()[0]).toMatchObject({ askedAtMinute: answerMinute - 1, expiresAtMinute: answerMinute - 1 + PRODUCTION_GAME_CONFIG.getCustomerSpawnRules().consultationPatienceMinutes! });
    const deadlineBeforeAnswer = first.sim.getActiveCustomers()[0]!.patienceDeadlineMinute;
    const playerAnswer = service.answer("consult_0001", "player", answerMinute);
    expect(playerAnswer?.answerText).toContain("还有瓶装矿泉水");
    expect(playerAnswer?.answerText).toContain("可售6件");
    expect(playerAnswer?.answerText).toContain("¥1.50");
    // TASK-008D/D03：回答后真实顾客的耐心截止延长 consultationAnswerBonusMinutes，回答记录关闭并保留历史。
    expect(first.sim.getActiveCustomers()[0]?.patienceDeadlineMinute).toBe(deadlineBeforeAnswer + PRODUCTION_GAME_CONFIG.getCustomerSpawnRules().consultationAnswerBonusMinutes!);
    expect(service.getRequests()[0]).toMatchObject({ status: "answered", answeredBy: "player", answeredAtMinute: answerMinute, closedAtMinute: answerMinute });
    expect(service.answer("consult_0001", "player", answerMinute)).toBeNull();
    expect(service.answer("consult_0001", "employee_young_clerk", answerMinute + 1)).toBeNull();
    expect(service.getPending()).toHaveLength(0);
    // 独立快照往返与篡改拒绝。
    const snap = JSON.parse(JSON.stringify(service.exportSnapshot()));
    expect(snap.schemaVersion).toBe(2);
    const restored = new CustomerConsultationService(first.economy, PRODUCTION_GAME_CONFIG, first.sim, "shop_main", 0);
    restored.restoreSnapshot(snap);
    expect(restored.exportSnapshot()).toEqual(service.exportSnapshot());
    const dup = JSON.parse(JSON.stringify(snap)); dup.requests.push({ ...dup.requests[0], requestId: "consult_0002" }); expect(() => restored.restoreSnapshot(dup)).toThrow();
    const bad = JSON.parse(JSON.stringify(snap)); bad.requests[0].answerText = null; expect(() => restored.restoreSnapshot(bad)).toThrow();
    // 员工选择咨询任务后自动接管尚未回答的请求；之后玩家再点不会重复回应。
    const second = setup();
    const service2 = new CustomerConsultationService(second.economy, PRODUCTION_GAME_CONFIG, second.sim, "shop_main", 480);
    const employee = PRODUCTION_GAME_CONFIG.getEmployee("employee_young_clerk");
    const automation = new EmployeeAutomation(second.economy, PRODUCTION_GAME_CONFIG, second.sim, second.checkout, employee, 480, service2);
    automation.advanceTo(480); automation.assignTask("consultation");
    expect(second.checkout.getOperatorId()).toBeNull();
    for (let m = 481; m <= 500 && service2.getRequests().length === 0; m += 1) {
      second.sim.advanceTo(m); service2.advanceTo(m); automation.advanceTo(m);
    }
    expect(service2.getRequests()).toHaveLength(1);
    const askedAt = service2.getRequests()[0]!.askedAtMinute;
    expect(service2.getPending()).toHaveLength(0);
    expect(service2.getRequests()[0]).toMatchObject({ status: "answered", answeredBy: employee.id, answeredAtMinute: askedAt });
    expect(service2.answerOldest("player", askedAt)).toBeNull();
  });
  it("回归：已进入 serving 的订单不受候队耐心超时取消，长时服务仍能结算并让队列继续", () => {
    const rules = { ...PRODUCTION_GAME_CONFIG.getCheckoutRules(), cashServiceMinutes: 600 };
    const { economy, sim, checkout } = setup({ rules });
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001");
    checkout.enterStation(505);
    expect(checkout.getActive()).toMatchObject({ customerId: "customer_000001", completesAtMinute: 1105 });
    // 原逻辑会在顾客候队耐心截止时取消 serving 订单，CheckoutOrder 随后抛错被吞，收银台永久卡住。
    sim.advanceTo(650);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("serving");
    expect(sim.getActiveCustomers()[0]).toMatchObject({ status: "queued", leaveReason: null });
    expect(sim.getOperatingStatistics().leftByReason.queue_timeout).toBe(0);
    const wallet = economy.getWalletBalanceCents();
    expect(checkout.advanceTo(1105)).toMatchObject({ revenueCents: 300, completedAtMinute: 1105 });
    expect(economy.getWalletBalanceCents()).toBe(wallet + 300);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("completed");
    expect(checkout.getActive()).toBeNull();
    expect(sim.getOperatingStatistics()).toMatchObject({ served: 1 });
  });
});

describe("TASK-036 真实员工收银效率", () => {
  it.each([
    [4500, false, 27], [10000, false, 12], [14500, false, 9],
    [4500, true, 14], [10000, true, 6], [14500, true, 5],
  ] as const)("倍率 %i 扫码 %s：真实收入在 %i 分钟且仅一次", (speed, scan, duration) => {
    const operator = PRODUCTION_GAME_CONFIG.getEmployee("employee_young_clerk").id;
    const { economy, sim, checkout } = setup({ scanPreferenceBps: scan ? 10000 : 0, scanUnlocked: scan,
      speed: (id, role) => { expect(id).toBe(operator); expect(role).toBe("cashier"); return speed; } });
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001");
    const wallet = economy.getWalletBalanceCents();
    checkout.enterStation(505, operator);
    expect(checkout.getActive()).toMatchObject({ lockedSpeedBps: speed, lockedDurationMinutes: duration, completesAtMinute: 505 + duration });
    expect(checkout.advanceTo(505 + duration - 1)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    expect(checkout.advanceTo(505 + duration)).toMatchObject({ orderId: "store_order_shop_main_customer_000001_1", revenueCents: 300, completedAtMinute: 505 + duration });
    expect(checkout.advanceTo(505 + duration)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet + 300);
    expect(economy.getLedgerEntries().filter(e => e.type === "sale")).toHaveLength(1);
  });
  it("当前倍率不重写在途计时；新模式严格恢复锁定值，旧模式拒绝新字段", () => {
    let speed = 14500; let calls = 0;
    const resolver = () => { calls++; return speed; };
    const { economy, sim, checkout } = setup({ speed: resolver });
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001");
    checkout.enterStation(505, "employee_young_clerk");
    speed = 4500;
    checkout.advanceTo(509);
    const snap = checkout.exportSnapshot();
    expect(snap.active?.lockedSpeedBps).toBe(14500);
    const restored = new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG, undefined, undefined, resolver);
    restored.restoreSnapshot(JSON.parse(JSON.stringify(snap)));
    expect(calls).toBe(1);
    expect(restored.exportSnapshot()).toEqual(snap);
    for (const change of [
      { lockedSpeedBps: 0 }, { lockedSpeedBps: 14500.5 }, { lockedSpeedBps: 4500 },
      { lockedDurationMinutes: 8 }, { completesAtMinute: 513 }, { lockedDurationMinutes: undefined },
    ]) {
      const bad = JSON.parse(JSON.stringify({ ...snap, active: { ...snap.active, ...change } }));
      expect(() => restored.restoreSnapshot(bad)).toThrow("INVALID_CHECKOUT_SNAPSHOT");
      expect(restored.exportSnapshot()).toEqual(snap);
    }
    expect(() => new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG).restoreSnapshot(snap)).toThrow("INVALID_CHECKOUT_SNAPSHOT");
    expect(restored.advanceTo(513)).toBeNull();
    expect(restored.advanceTo(514)).toMatchObject({ completedAtMinute: 514, revenueCents: 300 });
    expect(restored.advanceTo(514)).toBeNull();
    expect(economy.getLedgerEntries().filter(e => e.type === "sale")).toHaveLength(1);
  });
  it("正式模式恢复无倍率旧在途订单而不重计时；玩家恒速，非法员工倍率不启动订单", () => {
    const { economy, sim, checkout } = setup();
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001");
    checkout.enterStation(505, "employee_young_clerk");
    const old = checkout.exportSnapshot();
    expect(old.active).not.toHaveProperty("lockedSpeedBps");
    const enabled = new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG, undefined, undefined,
      () => { throw new Error("current speed must not be used for restore"); });
    enabled.restoreSnapshot(old);
    expect(enabled.getActive()?.completesAtMinute).toBe(517);
    expect(enabled.advanceTo(517)?.completedAtMinute).toBe(517);
    const player = setup({ speed: () => { throw new Error("player never uses employee speed"); } });
    player.sim.advanceTo(505); player.sim.getCheckoutQueue().markArrived("customer_000001");
    player.checkout.enterStation(505);
    expect(player.checkout.getActive()).toMatchObject({ lockedSpeedBps: 10000, lockedDurationMinutes: 12 });
    const invalid = setup({ speed: () => NaN });
    invalid.sim.advanceTo(505); invalid.sim.getCheckoutQueue().markArrived("customer_000001");
    invalid.checkout.enterStation(505, "employee_young_clerk");
    expect(invalid.checkout.getActive()).toBeNull();
    expect(invalid.economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("reserved");
  });
});

describe("TASK-039A0 当前真实订单完成后安全交接", () => {
  it("两位真实顾客、锁定速度：本单收入一次，禁止当前分钟抢占，下一分钟接手第二单", () => {
    let speed = 14500;
    const { economy, sim, checkout } = setup({ maxActive: 2, visitEndMinute: 483, scanPreferenceBps: 10000, scanUnlocked: true, speed: () => speed, safeRelease: true });
    sim.advanceTo(512);
    const startWallet = economy.getWalletBalanceCents();
    expect(checkout.enterStation(512, "employee_young_clerk")).toBe(true);
    expect(checkout.getReleaseState()).toBe("occupied");
    expect(checkout.getActive()).toMatchObject({ lockedSpeedBps: 14500, lockedDurationMinutes: 5, completesAtMinute: 517 });
    const before = checkout.exportSnapshot();
    expect(checkout.requestReleaseAfterCurrent("player")).toBe(false);
    expect(checkout.exportSnapshot()).toEqual(before);
    expect(checkout.requestReleaseAfterCurrent("employee_young_clerk")).toBe(true);
    expect(checkout.requestReleaseAfterCurrent("employee_young_clerk")).toBe(true);
    expect(checkout.getReleaseState()).toBe("draining");
    speed = 4500;
    expect(checkout.enterStation(513, "player")).toBe(false);
    expect(checkout.enterStation(513, "employee_young_clerk")).toBe(true);
    for (let m = 513; m < 517; m++) { sim.advanceTo(m); expect(checkout.advanceTo(m)).toBeNull(); }
    expect(economy.getWalletBalanceCents()).toBe(startWallet);
    sim.advanceTo(517);
    expect(checkout.advanceTo(517)).toMatchObject({ revenueCents: 300, completedAtMinute: 517 });
    expect(checkout.getReleaseState()).toBe("unoccupied");
    expect(checkout.getOperatorId()).toBeNull();
    expect(checkout.getActive()).toBeNull();
    expect(checkout.enterStation(517, "player")).toBe(false);
    expect(checkout.advanceTo(517)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(startWallet + 300);
    expect(economy.getOrders().filter(o => o.status === "reserved")).toHaveLength(1);
    sim.advanceTo(518);
    expect(checkout.enterStation(518, "player")).toBe(true);
    expect(checkout.getActive()).toMatchObject({ customerId: "customer_000002", lockedSpeedBps: 10000, lockedDurationMinutes: 6, completesAtMinute: 524 });
    for (let m = 518; m <= 524; m++) { sim.advanceTo(m); checkout.advanceTo(m); }
    expect(checkout.advanceTo(524)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(startWallet + 600);
    expect(economy.getLedgerEntries().filter(e => e.type === "sale")).toHaveLength(2);
  });
  it("空闲台立即释放；未启用维持旧模式；主动取消仍清订单且无收入", () => {
    const old = setup();
    old.checkout.enterStation(480);
    expect(old.checkout.requestReleaseAfterCurrent("player")).toBe(false);
    expect(old.checkout.getReleaseState()).toBe("occupied");
    const { economy, sim, checkout } = setup({ safeRelease: true });
    expect(checkout.enterStation(480, "employee_young_clerk")).toBe(true);
    expect(checkout.requestReleaseAfterCurrent("employee_young_clerk")).toBe(true);
    expect(checkout.getReleaseState()).toBe("unoccupied");
    expect(checkout.enterStation(480)).toBe(true);
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001"); checkout.advanceTo(505);
    expect(checkout.requestReleaseAfterCurrent("player")).toBe(true);
    const wallet = economy.getWalletBalanceCents();
    expect(checkout.leaveStation("player")).toBe(true);
    expect(checkout.getReleaseState()).toBe("unoccupied");
    expect(checkout.exportSnapshot()).not.toHaveProperty("releaseAfterCurrent");
    expect(economy.getOrders().filter(o => o.status === "cancelled")).toHaveLength(1);
    expect(checkout.advanceTo(517)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet);
  });
  it("draining真实恢复、边界锁持久化、旧或损坏快照拒绝且不改状态", () => {
    const { economy, sim, checkout } = setup({ safeRelease: true, speed: () => 14500 });
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001");
    checkout.enterStation(505, "employee_young_clerk");
    checkout.requestReleaseAfterCurrent("employee_young_clerk");
    checkout.advanceTo(509);
    const snapshot = JSON.parse(JSON.stringify(checkout.exportSnapshot()));
    expect(snapshot.releaseAfterCurrent).toBe(true);
    const restored = new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG, undefined, undefined, () => 4500, true);
    restored.restoreSnapshot(snapshot);
    expect(restored.getReleaseState()).toBe("draining");
    expect(restored.getActive()).toMatchObject({ lockedSpeedBps: 14500, lockedDurationMinutes: 9, completesAtMinute: 514 });
    for (const patch of [{ releaseAfterCurrent: false }, { releaseAfterCurrent: null },
      { active: null }, { handoffAvailableAtMinute: 510 }, { occupiedBy: null }]) {
      expect(() => restored.restoreSnapshot({ ...snapshot, ...patch })).toThrow("INVALID_CHECKOUT_SNAPSHOT");
      expect(restored.exportSnapshot()).toEqual(snapshot);
    }
    const oldMode = new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG, undefined, undefined, () => 14500);
    expect(() => oldMode.restoreSnapshot(snapshot)).toThrow("INVALID_CHECKOUT_SNAPSHOT");
    expect(restored.advanceTo(514)).toMatchObject({ revenueCents: 300, completedAtMinute: 514 });
    const completed = JSON.parse(JSON.stringify(restored.exportSnapshot()));
    expect(completed.handoffAvailableAtMinute).toBe(515);
    expect(completed).not.toHaveProperty("releaseAfterCurrent");
    const after = new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG, undefined, undefined, () => 4500, true);
    after.restoreSnapshot(completed);
    expect(after.enterStation(514, "player")).toBe(false);
    for (const patch of [{ handoffAvailableAtMinute: 516 }, { handoffAvailableAtMinute: null },
      { occupied: true, occupiedBy: "player" }, { releaseAfterCurrent: true }]) {
      expect(() => after.restoreSnapshot({ ...completed, ...patch })).toThrow("INVALID_CHECKOUT_SNAPSHOT");
      expect(after.exportSnapshot()).toEqual(completed);
    }
    expect(after.advanceTo(514)).toBeNull();
    expect(after.enterStation(515, "player")).toBe(true);
    expect(after.exportSnapshot()).not.toHaveProperty("handoffAvailableAtMinute");
    expect(economy.getLedgerEntries().filter(e => e.type === "sale")).toHaveLength(1);
    const noLock = setup({ safeRelease: false });
    noLock.checkout.enterStation(480);
    const compatible = new CheckoutService(noLock.economy, noLock.sim, PRODUCTION_GAME_CONFIG, undefined, undefined, undefined, true);
    compatible.restoreSnapshot(noLock.checkout.exportSnapshot());
    expect(compatible.getReleaseState()).toBe("occupied");
  });
});
