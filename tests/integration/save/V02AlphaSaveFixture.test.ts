import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

/**
 * FINAL-06：合法的 V0.2 Alpha 存档回归 fixture（不含私人数据）。
 * 内容来自生产 runtime：采购/上架、1 笔已完成销售、1 笔员工在途收银、活跃顾客、3 条过期咨询、
 * 工资/房租账单、UI 发号器与位置朝向。未来做版本迁移时，这份 fixture 的“旧档应可迁移/拒绝”测试从此文件开始。
 * 当前没有迁移：配置 fingerprint/内容版本不匹配会被明确拒绝，因此本测试也会在改动配置时提醒更新 fixture。
 */
describe("FINAL-06 V0.2 Alpha 合法存档 fixture", () => {
  const fixturePath = resolve(__dirname, "../../fixtures/save/v02-alpha-save.json");

  it("验证为 schema v1 合法快照并可由当前生产配置完整恢复（含在途员工收银）", () => {
    const raw: unknown = JSON.parse(readFileSync(fixturePath, "utf8"));
    const snapshot = validateGameSaveSnapshot(raw, PRODUCTION_GAME_CONFIG);
    const rawRecord = raw as Record<string, unknown>;
    expect(rawRecord.schemaVersion).toBe(1); // 原始 V0.2 Alpha fixture 保持 v1；加载时只在内存中加法升级
    expect(snapshot).toMatchObject({
      schemaVersion: 2,
      saveId: "v02-alpha-save-fixture-001",
      savedAt: "2026-12-20T12:34:56.789Z",
      contentVersion: "0.1.0",
    });
    expect(snapshot.worldEvents).toMatchObject({ schemaVersion: 1, eventSequence: 0, activeEvents: [], history: [] });
    expect(snapshot.worldEvents.lastProcessedMinute).toBe(579);
    expect(snapshot.session.clock.time).toEqual({ dayIndex: 0, minuteOfDay: 579 });
    expect(snapshot.economy.walletBalanceCents).toBe(87000);
    expect(snapshot.checkout.active).not.toBeNull();
    expect(snapshot.checkout.occupiedBy).toBe("employee_young_clerk");
    expect(snapshot.economy.orders.filter((order) => order.status === "completed")).toHaveLength(1);
    expect(snapshot.economy.ledger.filter((entry) => entry.type === "sale")).toHaveLength(1);
    expect(snapshot.customerSimulation.active.length).toBeGreaterThan(0);
    expect(snapshot.consultation.requests.length).toBe(3);
    expect(snapshot.uiSequences).toMatchObject({ purchaseRequestSequence: 1, transferSequence: 10 });
    expect(snapshot.employee.nextRestockSequence).toBe(1);

    const restored = GameRuntime.restoreFromSave(raw, PRODUCTION_GAME_CONFIG);
    expect(GameRuntime.peek()).toBe(restored);
    expect(restored.checkoutService.getActive()?.orderId).toBe(snapshot.checkout.active?.orderId);
    expect(restored.economy.getWalletBalanceCents()).toBe(snapshot.economy.walletBalanceCents);
    expect(restored.economy.getOrders()).toEqual(snapshot.economy.orders);
    expect(restored.customerSimulation.getActiveCustomers()).toEqual(snapshot.customerSimulation.active);
    expect(restored.consultationService.getRequests()).toEqual(snapshot.consultation.requests);
    expect(restored.navigation.getLocationSnapshot()).toEqual(snapshot.navigation);
  });
});
