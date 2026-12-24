import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const SAVED_AT = "2026-12-24T13:00:00.000Z";
const WATER = "item_bottled_water";
const SNACK_SHELF = "shop_shelf_snacks";

function uiFor(runtime: GameRuntime): ShopUiController {
  return new ShopUiController(
    runtime.session, runtime.economy, runtime.config, runtime.checkoutService, runtime.operatingFinance,
  );
}

function buy(runtime: GameRuntime, ui: ShopUiController, quantity: number): void {
  expect(ui.openPurchase("supplier_market")).toBe(true);
  expect(ui.setPurchaseCategoryFilter(null)).toBe(true);
  expect(ui.setPurchaseQuantity(WATER, quantity)).toBe(true);
  expect(ui.submitPurchase()).toBe(true);
  runtime.rememberUiSequences(ui.getUiSequences());
}

function restock(runtime: GameRuntime, ui: ShopUiController, quantity: number): void {
  expect(ui.openShelf(SNACK_SHELF)).toBe(true);
  expect(ui.setShelfFilter("all")).toBe(true);
  expect(ui.selectShelfItem(WATER)).toBe(true);
  expect(ui.setShelfQuantity(quantity)).toBe(true);
  expect(ui.restockSelected()).toBe(true);
  runtime.rememberUiSequences(ui.getUiSequences());
}

describe("TASK-008E-FOLLOWUP 场景切换保留 UI 序号，采购→回店→补货不再误报保存失败", () => {
  it("复现旧缺陷：采购后若模拟场景切换把 ShopUiController 序号归零，自动保存被 INVALID_UI_SEQUENCES 拒绝", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    const firstSceneUi = uiFor(runtime);
    buy(runtime, firstSceneUi, 30);
    expect(firstSceneUi.getUiSequences().purchaseRequestSequence).toBe(1);

    // 旧行为等价：新场景重建 controller，未恢复序号（purchaseRequestSequence=0）。
    const buggyNextSceneUi = uiFor(runtime);
    expect(buggyNextSceneUi.getUiSequences().purchaseRequestSequence).toBe(0);
    const buggySnapshot = runtime.exportSaveSnapshot({
      savedAt: SAVED_AT, saveId: "repro-scene-ui-seq", uiSequences: buggyNextSceneUi.getUiSequences(),
    });
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(buggySnapshot)), PRODUCTION_GAME_CONFIG))
      .toThrowError(/INVALID_UI_SEQUENCES/);
  });

  it("修复后：跨场景从 runtime 恢复序号，采购→回店→补货→再次采购的每次保存均通过校验", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    const firstSceneUi = uiFor(runtime);
    buy(runtime, firstSceneUi, 30);
    expect(firstSceneUi.getUiSequences()).toEqual({
      purchaseRequestSequence: 1, autoRestockSequence: 0, transferSequence: 0, trialOrderSequence: 0,
    });
    runtime.rememberUiSequences(firstSceneUi.getUiSequences());

    // 模拟厂家采购后回到商店：新场景创建全新 ShopUiController，但必须从 runtime 基线恢复。
    const shopSceneUi = uiFor(runtime);
    const baseline = runtime.resolveUiSequenceBaseline();
    expect(baseline).toEqual({ purchaseRequestSequence: 1, autoRestockSequence: 0, transferSequence: 0, trialOrderSequence: 0 });
    shopSceneUi.restoreUiSequences(baseline!);
    restock(runtime, shopSceneUi, 20);
    expect(shopSceneUi.getUiSequences()).toEqual({
      purchaseRequestSequence: 1, autoRestockSequence: 0, transferSequence: 1, trialOrderSequence: 0,
    });

    const afterRestock = runtime.exportSaveSnapshot({
      savedAt: SAVED_AT, saveId: "fixed-after-restock", uiSequences: shopSceneUi.getUiSequences(),
    });
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(afterRestock)), PRODUCTION_GAME_CONFIG)).not.toThrow();
    expect(afterRestock.uiSequences).toEqual({
      purchaseRequestSequence: 1, autoRestockSequence: 0, transferSequence: 1, trialOrderSequence: 0,
    });

    // 再次切换场景（如去收银/回店）：序号继续从 runtime 高水位恢复；下一次采购使用新的 ID 序号且可保存。
    const nextSceneUi = uiFor(runtime);
    const baseline2 = runtime.resolveUiSequenceBaseline();
    expect(baseline2).toEqual(afterRestock.uiSequences);
    nextSceneUi.restoreUiSequences(baseline2!);
    buy(runtime, nextSceneUi, 10);
    expect(nextSceneUi.getUiSequences()).toMatchObject({ purchaseRequestSequence: 2, transferSequence: 1 });
    const afterSecondPurchase = runtime.exportSaveSnapshot({
      savedAt: SAVED_AT, saveId: "fixed-after-second-purchase", uiSequences: nextSceneUi.getUiSequences(),
    });
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(afterSecondPurchase)), PRODUCTION_GAME_CONFIG)).not.toThrow();
    // UI 发出的采购交易 ID 递增，无复用：ui_purchase_1 → ui_purchase_2。
    expect(nextSceneUi.getUiSequences().purchaseRequestSequence).toBe(2);
  });

  it("读档后的序号快照仍是新场景基线；live 高水位优先且单调递增、非法序号被拒绝", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    const ui = uiFor(runtime);
    buy(runtime, ui, 30);
    const saved = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "restore-baseline", uiSequences: ui.getUiSequences() });
    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(saved)), PRODUCTION_GAME_CONFIG);
    expect(restored.getLiveUiSequences()).toBeNull();
    expect(restored.resolveUiSequenceBaseline()).toEqual(saved.uiSequences);

    restored.rememberUiSequences({ purchaseRequestSequence: 3, autoRestockSequence: 2, transferSequence: 5, trialOrderSequence: 1 });
    // 较旧/较小的回调不得让已消耗 ID 的序号回退。
    restored.rememberUiSequences({ purchaseRequestSequence: 1, autoRestockSequence: 0, transferSequence: 2, trialOrderSequence: 0 });
    expect(restored.getLiveUiSequences()).toEqual({ purchaseRequestSequence: 3, autoRestockSequence: 2, transferSequence: 5, trialOrderSequence: 1 });
    expect(restored.resolveUiSequenceBaseline()).toEqual({ purchaseRequestSequence: 3, autoRestockSequence: 2, transferSequence: 5, trialOrderSequence: 1 });
    expect(() => restored.rememberUiSequences({ purchaseRequestSequence: -1, autoRestockSequence: 0, transferSequence: 0, trialOrderSequence: 0 })).toThrowError();
    // getter 返回副本，外部修改不影响内部状态。
    const copy = restored.getLiveUiSequences() as { purchaseRequestSequence: number }; copy.purchaseRequestSequence = 999;
    expect(restored.getLiveUiSequences()?.purchaseRequestSequence).toBe(3);
  });

  it("GameBootstrap 接线：新场景恢复基线、动作/离场/保存前同步 UI 序号高水位", () => {
    const src = readFileSync(resolve(__dirname, "../../../assets/scripts/bootstrap/GameBootstrap.ts"), "utf8");
    expect(src).toContain("const sceneUiBaseline = runtime.resolveUiSequenceBaseline();");
    expect(src).toContain("this.shopUi.restoreUiSequences(sceneUiBaseline);");
    expect(src).toContain("runtime.rememberUiSequences(this.shopUi.getUiSequences());");
    expect(src).toContain("this.rememberUiSequences();");
    expect(src).toContain("private rememberUiSequences(): void");
    expect(src).toContain("if (currentUiSequences !== null) runtime.rememberUiSequences(currentUiSequences);");
    expect(src).toContain("const uiSequences = runtime.getLiveUiSequences()");
    // 切换场景前也同步（handleInteract 的 scene_exit 分支在 autoSaveIfSafe 前调用 rememberUiSequences）。
    const exitIndex = src.indexOf('if (target.type === "scene_exit")');
    expect(exitIndex).toBeGreaterThan(-1);
    expect(src.slice(exitIndex, exitIndex + 700)).toContain("this.rememberUiSequences();");
  });
});
