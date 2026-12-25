import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import {
  ShopOperationService,
  canCompleteClosingDrain,
  type ShopDrainState,
} from "../../../assets/scripts/domain/shop/ShopOperation";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { GameSaveValidationError } from "../../../assets/scripts/application/save/GameSaveErrors";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { SAVE_UI_SEQUENCES, advanceSaveRuntimeBy, advanceSaveRuntimeOneMinute, currentAbsMinute, runUntilEmployeeCheckout, stockShopForSales } from "../../fixtures/save/SaveRuntimeFixture";

const EMPTY_DRAIN: ShopDrainState = {
  activeCustomers: 0, queueLength: 0, checkoutActive: false, stationOccupied: false,
  reservedOrders: 0, servingOrders: 0, pendingConsultations: 0,
};

describe("TASK-015D 营业状态机（open / closing / closed）", () => {
  it("状态转换只允许 open→closing→closed→open；取消打烊不反向恢复任何数据；closed 不允许直接打烊", () => {
    const op = ShopOperationService.createOpen();
    expect(op.getState()).toBe("open");
    expect(op.requestClosing()).toBe(true);
    expect(op.getState()).toBe("closing");
    expect(op.requestClosing()).toBe(false);
    expect(op.completeClosing({ ...EMPTY_DRAIN, activeCustomers: 1 })).toBe(false);
    expect(op.getState()).toBe("closing");
    expect(op.cancelClosing()).toBe(true);
    expect(op.getState()).toBe("open");
    expect(op.cancelClosing()).toBe(false);
    expect(op.requestClosing()).toBe(true);
    expect(op.completeClosing({ ...EMPTY_DRAIN, stationOccupied: true })).toBe(true); // 空闲在岗不阻塞
    expect(op.getState()).toBe("closed");
    expect(op.reopen()).toBe(true);
    expect(op.getState()).toBe("open");
    expect(op.requestClosing()).toBe(true);
    expect(op.completeClosing(EMPTY_DRAIN)).toBe(true);
    expect(op.reopen()).toBe(true);
    // 快照严格形状 + 往返
    const snap = op.exportSnapshot();
    expect(snap).toEqual({ schemaVersion: 1, state: "open" });
    expect(ShopOperationService.restore(snap).getState()).toBe("open");
    expect(() => ShopOperationService.restore({ schemaVersion: 1, state: "banana" })).toThrow();
    expect(() => ShopOperationService.restore({ schemaVersion: 1, state: "open", extra: 1 })).toThrow();
    // 排空条件：7 项全部为 0/false；stationOccupied 仅是岗位占用，不算活跃收银
    expect(canCompleteClosingDrain(EMPTY_DRAIN)).toBe(true);
    expect(canCompleteClosingDrain({ ...EMPTY_DRAIN, queueLength: 1 })).toBe(false);
    expect(canCompleteClosingDrain({ ...EMPTY_DRAIN, checkoutActive: true })).toBe(false);
    expect(canCompleteClosingDrain({ ...EMPTY_DRAIN, reservedOrders: 1 })).toBe(false);
    expect(canCompleteClosingDrain({ ...EMPTY_DRAIN, pendingConsultations: 1 })).toBe(false);
  });

  it("真实运行时：打烊后立即停新客、未下单顾客走 leaving 生命周期；排空后 closed；时钟/钱包不冻结；可取消/开门", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    // 推进到有顾客进店（确定性）。
    for (let i = 0; i < 300 && runtime.customerSimulation.getActiveCustomers().length === 0; i += 1) advanceSaveRuntimeOneMinute(runtime);
    expect(runtime.customerSimulation.getActiveCustomers().length).toBeGreaterThan(0);
    advanceSaveRuntimeBy(runtime, 3);
    const before = runtime.customerSimulation.getOperatingStatistics();
    const activeBefore = runtime.customerSimulation.getActiveCustomers();
    expect(runtime.shopOperation.getState()).toBe("open");
    expect(runtime.requestShopClosing()).toBe(true);
    expect(runtime.shopOperation.getState()).toBe("closing");
    expect(runtime.customerSimulation.isSpawningEnabled()).toBe(false);
    expect(runtime.session.isPaused()).toBe(false); // 打烊绝不暂停游戏
    const minuteBefore = currentAbsMinute(runtime);
    const walletBefore = runtime.economy.getWalletBalanceCents();

    advanceSaveRuntimeOneMinute(runtime);
    // 无订单顾客只走既有 leaving 生命周期，绝不直接清空活动表；先生成离店动作，数分钟后才自然移除。
    const afterOne = runtime.customerSimulation.getActiveCustomers();
    for (const id of activeBefore.map((c) => c.id)) {
      const remaining = afterOne.find((c) => c.id === id);
      if (remaining !== undefined) expect(["leaving", "walking_to_queue", "queued"]).toContain(remaining.status);
    }
    // 打烊期不再生成新顾客：到访统计保持不变
    expect(runtime.customerSimulation.getOperatingStatistics().arrivals).toBe(before.arrivals);

    let closedAt = -1;
    for (let i = 0; i < 180; i += 1) {
      advanceSaveRuntimeOneMinute(runtime);
      if (runtime.tryFinishShopClosing()) { closedAt = i + 1; break; }
      expect(runtime.shopOperation.getState()).toBe("closing");
    }
    expect(closedAt).toBeGreaterThan(0);
    expect(runtime.shopOperation.getState()).toBe("closed");
    expect(runtime.getShopDrainState()).toEqual({
      activeCustomers: 0, queueLength: 0, checkoutActive: false, stationOccupied: true,
      reservedOrders: 0, servingOrders: 0, pendingConsultations: 0,
    });
    // 时钟继续真实流逝（没有暂停），钱包未被打烊操作改动。
    expect(currentAbsMinute(runtime)).toBeGreaterThanOrEqual(minuteBefore + 1);
    expect(runtime.economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(runtime.customerSimulation.isSpawningEnabled()).toBe(false);
    // 打烊期到访数不再增加
    expect(runtime.customerSimulation.getOperatingStatistics().arrivals).toBe(before.arrivals);

    // closed 仍允许时间照常推进（≥10 分钟不跳时），不自动开门；再开门恢复新客生成。
    const closedMinute = currentAbsMinute(runtime);
    advanceSaveRuntimeBy(runtime, 10);
    expect(currentAbsMinute(runtime)).toBe(closedMinute + 10);
    expect(runtime.shopOperation.getState()).toBe("closed");
    expect(runtime.reopenShop()).toBe(true);
    expect(runtime.shopOperation.getState()).toBe("open");
    expect(runtime.customerSimulation.isSpawningEnabled()).toBe(true);
  });

  it("存档 v6：closed 档往返恢复；v5 旧档补 shopOperation=open；closed 但未排空拒绝读取（不静默清顾客/订单）", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    const openSnap = runtime.exportSaveSnapshot({ savedAt: "2026-12-25T06:00:00.000Z", saveId: "op-open" });
    expect(openSnap.schemaVersion).toBe(6);
    expect(openSnap.shopOperation).toEqual({ schemaVersion: 1, state: "open" });
    expect(validateGameSaveSnapshot(JSON.parse(JSON.stringify(openSnap)), PRODUCTION_GAME_CONFIG)).toEqual(openSnap);

    // v5 旧档（删 shopOperation、schemaVersion=5）→ 迁移 open
    const v5 = JSON.parse(JSON.stringify(openSnap)) as Record<string, unknown>;
    delete v5.shopOperation;
    v5.schemaVersion = 5;
    const upgraded = validateGameSaveSnapshot(v5, PRODUCTION_GAME_CONFIG);
    expect(upgraded.schemaVersion).toBe(6);
    expect(upgraded.shopOperation).toEqual({ schemaVersion: 1, state: "open" });
    expect(GameRuntime.restoreFromSave(v5, PRODUCTION_GAME_CONFIG).shopOperation.getState()).toBe("open");

    // 进入 closed：无顾客时可完成排空；存档→校验→恢复→继续推进
    expect(runtime.requestShopClosing()).toBe(true);
    expect(runtime.tryFinishShopClosing()).toBe(true);
    expect(runtime.shopOperation.getState()).toBe("closed");
    const closedSnap = runtime.exportSaveSnapshot({ savedAt: "2026-12-25T06:10:00.000Z", saveId: "op-closed" });
    expect(closedSnap.shopOperation).toEqual({ schemaVersion: 1, state: "closed" });
    const validated = validateGameSaveSnapshot(JSON.parse(JSON.stringify(closedSnap)), PRODUCTION_GAME_CONFIG);
    expect(validated.shopOperation.state).toBe("closed");
    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(closedSnap)), PRODUCTION_GAME_CONFIG);
    expect(restored.shopOperation.getState()).toBe("closed");
    expect(restored.customerSimulation.isSpawningEnabled()).toBe(false);
    expect(restored.getShopDrainState().activeCustomers).toBe(0);
    expect(restored.reopenShop()).toBe(true);

    // 伪造 closed + 未结活动/订单：校验拒绝，不静默删数据。
    expect(runtime.reopenShop()).toBe(true); // 原 runtime 处于 closed；重新开门才能生成新客
    for (let i = 0; i < 300 && runtime.customerSimulation.getActiveCustomers().length === 0; i += 1) advanceSaveRuntimeOneMinute(runtime);
    expect(runtime.customerSimulation.getActiveCustomers().length).toBeGreaterThan(0);
    const dirty = runtime.exportSaveSnapshot({ savedAt: "2026-12-25T06:20:00.000Z", saveId: "op-dirty-closed" });
    const forged = JSON.parse(JSON.stringify(dirty)) as Record<string, unknown>;
    forged.shopOperation = { schemaVersion: 1, state: "closed" };
    let error: unknown;
    try { validateGameSaveSnapshot(forged, PRODUCTION_GAME_CONFIG); } catch (caught) { error = caught; }
    expect(error).toBeInstanceOf(GameSaveValidationError);
    expect((error as GameSaveValidationError).code).toBe("SAVE_CROSS_DOMAIN_INCONSISTENT");
    expect(String((error as Error).message)).toContain("closed save must be fully drained");
  });

  it("closing 遇到在途收银/预留：不清表、不取消、不冻结；完成收银离店并排空后才 closed；served 增加", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime, 10);
    const arrivalBefore = runtime.customerSimulation.getOperatingStatistics().arrivals;
    // 让员工进入收银并实际开始 serving（真实业务路径，不直接写状态）。
    runUntilEmployeeCheckout(runtime, 600);
    const view = runtime.checkoutService.getView();
    const active = runtime.checkoutService.getActive();
    expect(active).not.toBeNull();
    expect(view.busy).toBe(true);
    const activeOrderId = active!.orderId;
    const activeCustomerId = active!.customerId;
    const beforeClose = runtime.exportSaveSnapshot({ savedAt: "2026-12-25T07:00:00.000Z", saveId: "closing-inflight", uiSequences: SAVE_UI_SEQUENCES });

    expect(runtime.requestShopClosing()).toBe(true);
    expect(runtime.shopOperation.getState()).toBe("closing");
    // 在途收银/预留必须原样保留（不因打烊被取消或清空）。
    expect(runtime.checkoutService.getActive()?.orderId).toBe(activeOrderId);
    expect(runtime.economy.getOrder(activeOrderId)?.status).toBe("serving");
    const arrivalsAtClose = runtime.customerSimulation.getOperatingStatistics().arrivals;

    const completedBefore = runtime.checkoutService.getView().completedCount;
    let closed = false;
    for (let i = 0; i < 240; i += 1) {
      advanceSaveRuntimeOneMinute(runtime);
      if (runtime.tryFinishShopClosing()) { closed = true; break; }
    }
    expect(closed).toBe(true);
    expect(runtime.shopOperation.getState()).toBe("closed");
    // 在途订单已完成并收款；顾客 served 计数 +1，订单完成，预留/服务中订单为 0。
    expect(runtime.checkoutService.getView().completedCount).toBe(completedBefore + 1);
    expect(runtime.checkoutService.getLastResult()?.orderId).toBe(activeOrderId);
    expect(runtime.customerSimulation.getOperatingStatistics().served).toBeGreaterThanOrEqual(1);
    expect(runtime.economy.getOrder(activeOrderId)?.status).toBe("completed");
    const drain = runtime.getShopDrainState();
    expect(drain.activeCustomers).toBe(0);
    expect(drain.queueLength).toBe(0);
    expect(drain.checkoutActive).toBe(false);
    expect(drain.reservedOrders).toBe(0);
    expect(drain.servingOrders).toBe(0);
    expect(drain.pendingConsultations).toBe(0);
    // 打烊后不再生成新顾客；served 增加不能来自开新单/重置。
    expect(runtime.customerSimulation.getOperatingStatistics().arrivals).toBe(arrivalsAtClose);
    expect(runtime.customerSimulation.getOperatingStatistics().arrivals).toBeGreaterThanOrEqual(arrivalBefore);
    expect(activeCustomerId.startsWith("customer_")).toBe(true);
    // 存档 v6 可恢复 closed 且不丢已收银记录。
    const closedSnap = runtime.exportSaveSnapshot({ savedAt: "2026-12-25T08:00:00.000Z", saveId: "closing-inflight-closed", uiSequences: SAVE_UI_SEQUENCES });
    expect(closedSnap.shopOperation.state).toBe("closed");
    expect(closedSnap.checkout.completedCount).toBe(completedBefore + 1);
    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(closedSnap)), PRODUCTION_GAME_CONFIG);
    expect(restored.shopOperation.getState()).toBe("closed");
    expect(restored.checkoutService.getView().completedCount).toBe(completedBefore + 1);
    expect(restored.customerSimulation.getOperatingStatistics().served).toBeGreaterThanOrEqual(1);
    expect(beforeClose.checkout.active?.orderId).toBe(activeOrderId);
  });
});
