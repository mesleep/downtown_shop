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

  it("验证为 schema v1 合法快照并可由当前生产配置完整恢复（含在途员工收银与确定性天气引导）", () => {
    const raw: unknown = JSON.parse(readFileSync(fixturePath, "utf8"));
    const snapshot = validateGameSaveSnapshot(raw, PRODUCTION_GAME_CONFIG);
    const rawRecord = raw as Record<string, unknown>;
    expect(rawRecord.schemaVersion).toBe(1); // 原始 V0.2 Alpha fixture 保持 v1；加载时只在内存中加法升级
    expect(snapshot).toMatchObject({
      schemaVersion: 6,
      saveId: "v02-alpha-save-fixture-001",
      savedAt: "2026-12-20T12:34:56.789Z",
      contentVersion: "0.1.0",
    });
    // TASK-011A/012D/025 v1→v2→v3→v4→v5→layout v3：旧档没有 layout，迁移时确定性补齐 default-store-layout.json
    // 的默认布局（3 interior 货架 + 6 facade 槽位 + 3 frontage 模块），并授予旧档 legacyGranted 的 north_bay。
    expect(snapshot.layout.schemaVersion).toBe(3);
    expect(snapshot.layout).toEqual({
      ...PRODUCTION_GAME_CONFIG.getStoreLayout().defaultLayout,
      unlockedRegions: ["north_bay"],
    });
    expect(snapshot.layout.instances.map((instance) => instance.id)).toEqual([
      "ext_default_bench", "ext_default_bike", "ext_default_plant",
      "facade_awning", "facade_door_mat", "facade_doorlamp", "facade_signboard", "facade_window_left", "facade_window_right",
      "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(snapshot.layout.instances.every((instance) => instance.level === 1 && instance.rotation === 0)).toBe(true);
    expect(snapshot.layout.instances.filter((instance) => instance.area === "interior")).toHaveLength(3);
    expect(snapshot.layout.instances.filter((instance) => instance.spaceId === "shop_facade")).toHaveLength(6);
    expect(snapshot.layout.instances.filter((instance) => instance.spaceId === "shop_frontage")).toHaveLength(3);
    expect(snapshot.layout.instances.find((instance) => instance.id === "facade_signboard")).toMatchObject({
      catalogId: "ext_sign_warm", slotId: "signboard", area: "exterior", spaceId: "shop_facade",
    });
    expect(snapshot.worldEvents).toMatchObject({ schemaVersion: 1, eventSequence: 0, activeEvents: [], history: [] });
    expect(snapshot.worldEvents.lastProcessedMinute).toBe(579);
    // TASK-010A v1→v2→v3：天气只在存档分钟 579 确定性引导，不追溯生成过去天气。
    expect(snapshot.weather).toMatchObject({ schemaVersion: 1, lastProcessedMinute: 579, windowSequence: 1 });
    expect(snapshot.weather.naturalWindow.startsAtMinute).toBe(579);
    expect(snapshot.weather.current.startsAtMinute).toBe(579);
    expect(snapshot.weather.current.endsAtMinute).toBe(snapshot.weather.naturalWindow.endsAtMinute);
    expect(snapshot.weather.forecast.length).toBeGreaterThan(0);
    expect(snapshot.weather.forecast[0]!.startsAtMinute).toBe(snapshot.weather.current.endsAtMinute);
    // 旧档的 Session RNG 不被天气引导消费/改写。
    expect(snapshot.weather.influences).toEqual([]);
    expect(snapshot.session.clock.time).toEqual({ dayIndex: 0, minuteOfDay: 579 });
    expect(snapshot.economy.walletBalanceCents).toBe(87000);
    expect(snapshot.checkout.active).not.toBeNull();
    expect(snapshot.checkout.occupiedBy).toBe("employee_young_clerk");
    expect(snapshot.economy.orders.filter((order) => order.status === "completed")).toHaveLength(1);
    expect(snapshot.economy.ledger.filter((entry) => entry.type === "sale")).toHaveLength(1);
    expect(snapshot.customerSimulation.active.length).toBeGreaterThan(0);
    expect(snapshot.consultation.requests.length).toBe(3);
    expect(snapshot.uiSequences).toMatchObject({ purchaseRequestSequence: 1, transferSequence: 10 });
    expect(snapshot.employee!.nextRestockSequence).toBe(1);

    const restored = GameRuntime.restoreFromSave(raw, PRODUCTION_GAME_CONFIG);
    expect(GameRuntime.peek()).toBe(restored);
    expect(restored.checkoutService.getActive()?.orderId).toBe(snapshot.checkout.active?.orderId);
    expect(restored.economy.getWalletBalanceCents()).toBe(snapshot.economy.walletBalanceCents);
    expect(restored.economy.getOrders()).toEqual(snapshot.economy.orders);
    expect(restored.customerSimulation.getActiveCustomers()).toEqual(snapshot.customerSimulation.active);
    expect(restored.consultationService.getRequests()).toEqual(snapshot.consultation.requests);
    expect(restored.navigation.getLocationSnapshot()).toEqual(snapshot.navigation);
    expect(restored.weather.exportSnapshot()).toEqual(snapshot.weather);
    expect(restored.weather.getCurrentWeather().kind).toBe(snapshot.weather.current.kind);
    expect(restored.storeLayout.exportSnapshot()).toEqual(snapshot.layout);
    expect(restored.getStoreLayoutSnapshot()).toEqual(snapshot.layout);
    // 旧档迁移产生的布局诊断可通过 runtime 查询到（不静默）。
    expect(restored.getStoreLayoutDiagnostics().map((diagnostic) => diagnostic.code)).toEqual([
      "LAYOUT_MIGRATED_DEFAULT_APPLIED",
      "LAYOUT_V2_TO_V3_MIGRATED",
    ]);
    expect(restored.getStoreLayoutDiagnostics()[0]!.issues).toEqual([]);
    // 再导出一致（re-export invariant 包含 layout）。
    expect(restored.exportSaveSnapshot({ savedAt: snapshot.savedAt, saveId: snapshot.saveId, uiSequences: snapshot.uiSequences! }).layout).toEqual(snapshot.layout);
  });
});
