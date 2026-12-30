import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import {
  resolveStoreLayoutSectionForSave,
  StoreLayoutService,
} from "../../../assets/scripts/application/layout/StoreLayoutService";
import { resolveStoreShelfSpecs } from "../../../assets/scripts/domain/layout/StoreShelfSpecs";
import { validateStoreLayoutSnapshot } from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import { validateStoreLayoutAccessibility } from "../../../assets/scripts/domain/layout/StoreAccessibility";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { EMPTY_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";
import { purchase, transfer } from "../../fixtures/economy/EconomyFixture";
import { planAutomaticRestock } from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";

const CONFIG = PRODUCTION_GAME_CONFIG;
const DEFINITION = CONFIG.getStoreLayout();
const SAVED_AT = "2026-12-29T12:30:00.000Z";
const ALL_IDS = DEFINITION.extensions.map((extension) => extension.id);

function newRuntime(): GameRuntime {
  return GameRuntime.createNewFromConfig(CONFIG);
}

function save(runtime: GameRuntime, saveId = "task025-test"): ReturnType<GameRuntime["exportSaveSnapshot"]> {
  return runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId, uiSequences: EMPTY_UI_SEQUENCES });
}

describe("TASK-025 布局 v3：默认锁定、扩建草稿与旧 v2 迁移", () => {
  it("新局默认布局不含任何 north_bay 模块且 unlockedRegions=[]；可摆权与默认 3 架容量 40 不变", () => {
    const runtime = newRuntime();
    const snapshot = runtime.storeLayout.getSnapshot();
    expect(snapshot.schemaVersion).toBe(3);
    expect(snapshot.unlockedRegions).toEqual([]);
    expect(snapshot.instances).toHaveLength(12);
    expect(snapshot.instances.filter((instance) => instance.spaceId === "shop_floor")).toHaveLength(3);
    // 默认解锁为空时，north_bay 内放任何模块都被拒；原位置仍合法。
    runtime.storeLayout.startDraft();
    const blocked = runtime.storeLayout.addInteriorModule("deco_warm_lamp", 30, 38);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.issues.some((issue) => issue.code === "LAYOUT_AREA_LOCKED")).toBe(true);
    runtime.storeLayout.cancelDraft();
    for (const [containerId, capacity] of [["shop_shelf_snacks", 40], ["shop_shelf_daily", 40], ["shop_shelf_stationery", 40]] as const) {
      expect(runtime.economy.getContainerCapacity(containerId)).toBe(capacity);
    }
    expect(resolveStoreShelfSpecs(snapshot, DEFINITION).map((spec) => [spec.containerId, spec.baseCapacity, spec.allowedCategoryIds]))
      .toEqual([
        ["shop_shelf_snacks", 40, null],
        ["shop_shelf_daily", 40, null],
        ["shop_shelf_stationery", 40, null],
      ]);
    expect(validateStoreLayoutSnapshot(clone(snapshot), DEFINITION).ok).toBe(true);
    expect(validateStoreLayoutAccessibility(snapshot, DEFINITION).ok).toBe(true);
  });

  it("草稿解锁 north_bay 后可在扩建区添加；取消/撤销不扣费也不改正式布局", () => {
    const runtime = newRuntime();
    const before = runtime.storeLayout.getSnapshot();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.unlockExtension("north_bay").ok).toBe(true);
    expect(runtime.storeLayout.addInteriorModule("deco_warm_lamp", 30, 38).ok).toBe(true);
    runtime.storeLayout.cancelDraft();
    expect(runtime.storeLayout.getSnapshot()).toEqual(before);
    expect(runtime.economy.getWalletBalanceCents()).toBe(100000);
    expect(runtime.economy.getLedgerEntries().filter((entry) => entry.type === "layout")).toHaveLength(0);

    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.unlockExtension("north_bay").ok).toBe(true);
    expect(runtime.storeLayout.undoDraftOperation().ok).toBe(true);
    expect(runtime.economy.getWalletBalanceCents()).toBe(100000);
    runtime.storeLayout.cancelDraft();
  });

  it("确认解锁只扣一次 ¥120，写 layout 账本并持久化；重复确认不重复扣费；读档后容量/权限仍在", () => {
    const runtime = newRuntime();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.unlockExtension("north_bay").ok).toBe(true);
    const committed = runtime.commitStoreLayoutDraft();
    expect(committed.ok).toBe(true);
    expect(runtime.economy.getWalletBalanceCents()).toBe(88000);
    expect(runtime.storeLayout.getSnapshot().unlockedRegions).toEqual(["north_bay"]);
    const layoutEntries = runtime.economy.getLedgerEntries().filter((entry) => entry.type === "layout");
    expect(layoutEntries).toHaveLength(1);
    expect(layoutEntries[0]).toMatchObject({ cashDeltaCents: -12000, revenueCents: 0, operatingExpenseCents: 0 });
    // 重复确认：没有草稿可提交，不会再扣费。
    const again = runtime.commitStoreLayoutDraft();
    expect(again.ok).toBe(false);
    expect(runtime.economy.getWalletBalanceCents()).toBe(88000);

    runtime.reconcileStoreLayoutAfterCommit();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.addInteriorModule("deco_warm_lamp", 30, 38).ok).toBe(true);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    expect(runtime.economy.getWalletBalanceCents()).toBe(88000); // 装饰无费用

    const snapshot = save(runtime);
    const validated = validateGameSaveSnapshot(clone(snapshot), CONFIG);
    expect(validated.layout.schemaVersion).toBe(3);
    expect(validated.layout.unlockedRegions).toEqual(["north_bay"]);
    const restored = GameRuntime.restoreFromSave(clone(snapshot), CONFIG);
    expect(restored.storeLayout.getSnapshot().unlockedRegions).toEqual(["north_bay"]);
    expect(restored.storeLayout.getInstance("deco_warm_lamp_1")).toMatchObject({ gridX: 30, gridY: 38 });
    expect(restored.economy.getWalletBalanceCents()).toBe(88000);
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
  });

  it("余额不足：确认被拒、不扣费、不改布局且保留草稿；取消后原状态不变", () => {
    const runtime = newRuntime();
    runtime.economy.payOperatingExpense({
      expenseId: "test-025-rent", shopId: "shop_main", category: "rent", amountCents: 99000,
    }, runtime.session.getTime());
    expect(runtime.economy.getWalletBalanceCents()).toBe(1000);
    const before = runtime.storeLayout.getSnapshot();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.unlockExtension("north_bay").ok).toBe(true);
    const outcome = runtime.commitStoreLayoutDraft();
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain("LAYOUT_INSUFFICIENT_FUNDS");
    expect(runtime.storeLayout.getSnapshot()).toEqual(before);
    expect(runtime.economy.getWalletBalanceCents()).toBe(1000);
    expect(runtime.storeLayout.getDraft()).not.toBeNull();
    expect(runtime.storeLayout.getDraft()!.working.unlockedRegions).toEqual(["north_bay"]);
    runtime.storeLayout.cancelDraft();
    expect(runtime.storeLayout.getSnapshot()).toEqual(before);
    expect(runtime.economy.getLedgerEntries().filter((entry) => entry.type === "layout")).toHaveLength(0);
  });

  it("旧 v2 快照：读档迁移给 north_bay 不扣费、保留实例与库存，原文不被修改，重复校验幂等", () => {
    const runtime = newRuntime();
    const current = runtime.storeLayout.getSnapshot();
    const legacy: Record<string, unknown> = {
      schemaVersion: 2,
      instances: JSON.parse(JSON.stringify(current.instances)) as unknown[],
    };
    const before = JSON.stringify(legacy);
    const direct = resolveStoreLayoutSectionForSave(legacy, DEFINITION);
    expect(direct.snapshot.schemaVersion).toBe(3);
    expect(direct.snapshot.unlockedRegions).toEqual(["north_bay"]);
    expect(direct.diagnostics.map((item) => item.code)).toEqual(["LAYOUT_V2_TO_V3_MIGRATED"]);
    expect(JSON.stringify(legacy)).toBe(before);

    const oldSave = clone(save(runtime)) as unknown as Record<string, unknown>;
    oldSave.layout = JSON.parse(before) as unknown;
    const oldBefore = JSON.stringify(oldSave);
    const diagnostics: string[] = [];
    const validated = validateGameSaveSnapshot(clone(oldSave), CONFIG, undefined, { onLayoutDiagnostic: (d) => diagnostics.push(d.code) });
    expect(validated.layout.schemaVersion).toBe(3);
    expect(validated.layout.unlockedRegions).toEqual(["north_bay"]);
    expect(validated.layout.instances).toEqual(current.instances);
    expect(validated.economy).toEqual(save(runtime).economy);
    expect(diagnostics).toEqual(["LAYOUT_V2_TO_V3_MIGRATED"]);
    expect(JSON.stringify(oldSave)).toBe(oldBefore);
    // 已迁移 v3 档再校验无诊断且等价。
    const diagnostics2: string[] = [];
    const again = validateGameSaveSnapshot(clone(validated), CONFIG, undefined, { onLayoutDiagnostic: (d) => diagnostics2.push(d.code) });
    expect(again).toEqual(validated);
    expect(diagnostics2).toEqual([]);
    // 旧档迁移后可放扩建区，新局仍锁定。
    expect(StoreLayoutService.restore(validated.layout, DEFINITION).getSnapshot().unlockedRegions).toEqual(["north_bay"]);
  });

  it("v3 校验：未知/重复 unlockedRegions 被拒；未解锁区放模块是 LAYOUT_AREA_LOCKED；解锁后合法", () => {
    const base = newRuntime().storeLayout.getSnapshot();
    const unknown = validateStoreLayoutSnapshot({ ...base, unlockedRegions: ["unknown_zone"] }, DEFINITION);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.issues.map((issue) => issue.code)).toContain("LAYOUT_UNKNOWN_EXTENSION");
    const duplicated = validateStoreLayoutSnapshot({ ...base, unlockedRegions: ["north_bay", "north_bay"] }, DEFINITION);
    expect(duplicated.ok).toBe(false);
    if (!duplicated.ok) expect(duplicated.issues.map((issue) => issue.code)).toContain("LAYOUT_INVALID_EXTENSIONS");

    const lamp = {
      id: "north_lamp", catalogId: "deco_warm_lamp", kind: "decoration", area: "interior", spaceId: "shop_floor",
      slotId: null, gridX: 30, gridY: 38, rotation: 0, level: 1,
    } as const;
    const locked = validateStoreLayoutSnapshot({ ...base, instances: [...base.instances, lamp] }, DEFINITION);
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.issues.map((issue) => issue.code)).toContain("LAYOUT_AREA_LOCKED");
    const unlocked = validateStoreLayoutSnapshot({ ...base, unlockedRegions: ["north_bay"], instances: [...base.instances, lamp] }, DEFINITION);
    expect(unlocked.ok).toBe(true);
    expect(ALL_IDS).toEqual(["north_bay"]);
  });

  it("可达性含玩家当前脚位：出生点可通过，被货架占住/与入口通道断开时报 ACCESS_PLAYER_BLOCKED", () => {
    const snapshot = newRuntime().storeLayout.getSnapshot();
    expect(validateStoreLayoutAccessibility(snapshot, DEFINITION, {
      playerPosition: { x: 480, y: 150 }, playerHalfWidth: 14, playerHalfHeight: 10,
    }).ok).toBe(true);
    const blocked = validateStoreLayoutAccessibility(snapshot, DEFINITION, {
      playerPosition: { x: 248, y: 448 }, playerHalfWidth: 14, playerHalfHeight: 10,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.issues.map((issue) => issue.code)).toContain("ACCESS_PLAYER_BLOCKED");
  });
});

describe("TASK-025 货架规格：换型保留容器、真实容量/品类与收费", () => {
  it("小/大/专架目录规格与占地取舍；默认架仍 40 且不严格限类", () => {
    const byId = new Map(DEFINITION.modules.map((entry) => [entry.id, entry] as const));
    expect(byId.get("shelf_snacks_small")).toMatchObject({ footprint: { cellsX: 8, cellsY: 4 }, shelfCapacity: 24, shelfSpecCostCents: 3000, shelfEnforceCategories: true, artKey: "shelf_snacks" });
    expect(byId.get("shelf_snacks_large")).toMatchObject({ footprint: { cellsX: 14, cellsY: 5 }, shelfCapacity: 60, shelfSpecCostCents: 8500 });
    expect(byId.get("shelf_snacks_special")).toMatchObject({ footprint: { cellsX: 10, cellsY: 4 }, shelfCapacity: 40, shelfSpecCostCents: 6000 });
    expect(byId.get("shelf_daily_small")).toMatchObject({ shelfContainerId: "shop_shelf_daily", shelfCapacity: 24 });
    expect(byId.get("shelf_stationery_large")).toMatchObject({ shelfContainerId: "shop_shelf_stationery", shelfCapacity: 60 });
    expect(byId.get("shelf_snacks")!.shelfSpecCostCents).toBe(0);
    expect(byId.get("shelf_snacks")!.shelfEnforceCategories).toBe(false);
  });

  it("换小架：布局/容量一起提交，扣 ¥30 一次、保留实例 id；读档后容量仍是 24；重复确认不重复扣费", () => {
    const runtime = newRuntime();
    runtime.storeLayout.startDraft();
    const outcome = runtime.storeLayout.setShelfVariant("shelf_daily_main", "shelf_daily_small");
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error("variant should be accepted");
    expect(outcome.draft.working.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ catalogId: "shelf_daily_small" });
    // 确认前未扣费，容量还是旧 40。
    expect(runtime.economy.getWalletBalanceCents()).toBe(100000);
    expect(runtime.economy.getContainerCapacity("shop_shelf_daily")).toBe(40);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    expect(runtime.economy.getWalletBalanceCents()).toBe(97000);
    expect(runtime.economy.getContainerCapacity("shop_shelf_daily")).toBe(24);
    expect(runtime.storeLayout.getInstance("shelf_daily_main")).toMatchObject({ catalogId: "shelf_daily_small", gridX: 30, gridY: 26 });
    expect(runtime.economy.getLedgerEntries().filter((entry) => entry.type === "layout")).toHaveLength(1);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(false);
    expect(runtime.economy.getWalletBalanceCents()).toBe(97000);

    runtime.reconcileStoreLayoutAfterCommit();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.addInteriorModule("deco_warm_lamp", 6, 37).ok).toBe(true);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    const snapshot = save(runtime);
    expect(validateGameSaveSnapshot(clone(snapshot), CONFIG).layout.instances.find((item) => item.id === "shelf_daily_main")!.catalogId).toBe("shelf_daily_small");
    const restored = GameRuntime.restoreFromSave(clone(snapshot), CONFIG);
    expect(restored.economy.getContainerCapacity("shop_shelf_daily")).toBe(24);
    expect(restored.economy.getWalletBalanceCents()).toBe(97000);
    expect(restored.storeLayout.getInstance("shelf_daily_main")!.catalogId).toBe("shelf_daily_small");
  });

  it("大架占 14×5 容量 60；换回原架不再收费；切换不丢库存/价格/成本", () => {
    const runtime = newRuntime();
    purchase(runtime.economy, "test-025-buy", [{ itemId: "item_bottled_water", quantity: 10 }], runtime.session.getTime());
    transfer(runtime.economy, "test-025-restock", "item_bottled_water", "warehouse_main", "shop_shelf_daily", 6);
    const priceBefore = runtime.economy.getRetailPrice("item_bottled_water");
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.setShelfVariant("shelf_daily_main", "shelf_daily_large").ok).toBe(true);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    expect(runtime.economy.getContainerCapacity("shop_shelf_daily")).toBe(60);
    expect(runtime.economy.getWalletBalanceCents()).toBe(100000 - 10 * 110 - 8500);
    expect(runtime.economy.getInventoryRecord("shop_shelf_daily", "item_bottled_water")).toMatchObject({ quantity: 6, totalCostCents: 6 * 110 });
    expect(runtime.economy.getRetailPrice("item_bottled_water")).toBe(priceBefore);
    // 换回原架：0 费用，实例 id/库存保留。
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.setShelfVariant("shelf_daily_main", "shelf_daily").ok).toBe(true);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    expect(runtime.economy.getContainerCapacity("shop_shelf_daily")).toBe(40);
    expect(runtime.economy.getWalletBalanceCents()).toBe(100000 - 10 * 110 - 8500);
    expect(runtime.economy.getInventoryRecord("shop_shelf_daily", "item_bottled_water")!.quantity).toBe(6);
  });

  it("缩容超量：先拒绝并指出需下架数量，不扣费不改布局/容器；下架后同一次换型成功", () => {
    const runtime = newRuntime();
    purchase(runtime.economy, "test-025-buy-30", [{ itemId: "item_bottled_water", quantity: 30 }], runtime.session.getTime());
    transfer(runtime.economy, "test-025-restock-30", "item_bottled_water", "warehouse_main", "shop_shelf_daily", 30);
    const walletBefore = runtime.economy.getWalletBalanceCents();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.setShelfVariant("shelf_daily_main", "shelf_daily_small").ok).toBe(true);
    const blocked = runtime.commitStoreLayoutDraft();
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.issues.map((issue) => issue.code)).toContain("LAYOUT_STOCK_OVERFLOW");
      expect(blocked.issues[0]!.message).toContain("6"); // 30 - 24
    }
    expect(runtime.economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(runtime.economy.getContainerCapacity("shop_shelf_daily")).toBe(40);
    expect(runtime.storeLayout.getInstance("shelf_daily_main")!.catalogId).toBe("shelf_daily");
    expect(runtime.storeLayout.getDraft()!.working.instances.find((item) => item.id === "shelf_daily_main")!.catalogId).toBe("shelf_daily_small");
    // 先下架 6 件回仓，再用同一个草稿确认。
    transfer(runtime.economy, "test-025-unload-6", "item_bottled_water", "shop_shelf_daily", "warehouse_main", 6);
    const confirmed = runtime.commitStoreLayoutDraft();
    expect(confirmed.ok).toBe(true);
    expect(runtime.economy.getContainerCapacity("shop_shelf_daily")).toBe(24);
    expect(runtime.economy.getWalletBalanceCents()).toBe(walletBefore - 3000);
    expect(runtime.economy.getInventoryRecord("shop_shelf_daily", "item_bottled_water")!.quantity).toBe(24);
  });

  it("专架品类限制：不符品类的既有库存阻止确认；成功换型后上架/自动补货遵守同一限制", () => {
    const runtime = newRuntime();
    purchase(runtime.economy, "test-025-buy-pen", [{ itemId: "item_gel_pen", quantity: 5 }], runtime.session.getTime());
    transfer(runtime.economy, "test-025-pen-on-daily", "item_gel_pen", "warehouse_main", "shop_shelf_daily", 5);
    expect(runtime.economy.getInventoryRecord("shop_shelf_daily", "item_gel_pen")!.quantity).toBe(5);
    const walletBefore = runtime.economy.getWalletBalanceCents();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.setShelfVariant("shelf_daily_main", "shelf_daily_special").ok).toBe(true);
    const blocked = runtime.commitStoreLayoutDraft();
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.issues.map((issue) => issue.code)).toContain("LAYOUT_STOCK_CATEGORY_MISMATCH");
      expect(blocked.issues[0]!.message).toContain("item_gel_pen");
    }
    expect(runtime.economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(runtime.economy.getContainerCapacity("shop_shelf_daily")).toBe(40);
    runtime.storeLayout.cancelDraft();

    // 清空 daily 后换专架，成功；之后文具不能上架、饮料可以；规划器也不再把文具放到该架。
    transfer(runtime.economy, "test-025-pen-unload", "item_gel_pen", "shop_shelf_daily", "warehouse_main", 5);
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.setShelfVariant("shelf_daily_main", "shelf_daily_special").ok).toBe(true);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    expect(runtime.economy.isShelfItemAllowed("shop_shelf_daily", "item_gel_pen")).toBe(false);
    expect(runtime.economy.isShelfItemAllowed("shop_shelf_daily", "item_bottled_water")).toBe(true);
    expect(() => transfer(runtime.economy, "test-025-pen-rejected", "item_gel_pen", "warehouse_main", "shop_shelf_daily", 1))
      .toThrow(/SHELF_CATEGORY_RESTRICTED|只收|品类/);
    // 仓库目前没有饮料：先采购 2 瓶；专架只收饮料/食品，因此饮料可上架。
    purchase(runtime.economy, "test-025-buy-water", [{ itemId: "item_bottled_water", quantity: 2 }], runtime.session.getTime());
    expect(() => transfer(runtime.economy, "test-025-water-ok", "item_bottled_water", "warehouse_main", "shop_shelf_daily", 1)).not.toThrow();
    const plan = planAutomaticRestock(runtime.economy, CONFIG, "shop_main", "keep");
    expect(plan.lines.some((line) => line.toContainerId === "shop_shelf_daily" && line.itemId === "item_gel_pen")).toBe(false);
    // 存档往返：专架容量/品类限制从布局恢复。
    const snapshot = save(runtime, "task025-special");
    const restored = GameRuntime.restoreFromSave(clone(snapshot), CONFIG);
    expect(restored.economy.getContainerCapacity("shop_shelf_daily")).toBe(40);
    expect(restored.economy.isShelfItemAllowed("shop_shelf_daily", "item_gel_pen")).toBe(false);
    expect(restored.economy.isShelfItemAllowed("shop_shelf_daily", "item_bottled_water")).toBe(true);
  });
});

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("025 review · 锁区与真实经营导航", () => {
  it("新档锁区同时阻挡玩家与顾客，草稿不提前生效，确认一次同步开放", () => {
    const r = newRuntime();
    const wall = () => r.navigation.getCurrentRegion().obstacles.find(o=>o.id==="closed_north_bay");
    const reach = () => validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(), DEFINITION).reachableCellCount;
    expect(wall()).toMatchObject({x:384,y:576,width:192,height:96});
    expect(reach()).toBe(1281);
    r.storeLayout.startDraft();
    expect(r.storeLayout.unlockExtension("north_bay").ok).toBe(true);
    expect(r.getDraftCharges()).toEqual([{targetId:"extension:north_bay",amountCents:12000}]);
    expect(wall()).toBeDefined();
    expect(r.commitStoreLayoutDraft().ok).toBe(true);
    r.reconcileStoreLayoutAfterCommit();
    expect(wall()).toBeUndefined();
    expect(reach()).toBe(1391);
    expect(r.commitStoreLayoutDraft().ok).toBe(false);
    const restored = GameRuntime.restoreFromSave(save(r), CONFIG);
    expect(restored.economy.getWalletBalanceCents()).toBe(88000);
    expect(restored.navigation.getCurrentRegion().obstacles.some(o=>o.id==="closed_north_bay")).toBe(false);
  });
  it("旧版锁区内的 v3 脚位安全退出，保留原档与余额", () => {
    const before = save(newRuntime());
    const original = {...before, navigation:{...before.navigation,position:{x:480,y:624}}};
    const restored = GameRuntime.restoreFromSave(original,CONFIG);
    expect(restored.navigation.getLocationSnapshot().position.y).toBeLessThan(576);
    expect(original.navigation.position.y).toBe(624);
    expect(restored.economy.getWalletBalanceCents()).toBe(100000);
  });
});
