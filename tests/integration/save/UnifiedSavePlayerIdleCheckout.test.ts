import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { evaluateSaveSafety, type SaveSafetyContext } from "../../../assets/scripts/application/save/SaveSafetyPolicy";
import { SaveSlotStore } from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import type { SaveStoragePort } from "../../../assets/scripts/infrastructure/storage/SaveStoragePort";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  currentAbsMinute,
  runSaveRuntimeUntil,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-23T12:00:00.000Z";

class MemorySaveStorage implements SaveStoragePort {
  public readonly values = new Map<string, string>();

  public read(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  public write(key: string, value: string): void {
    this.values.set(key, value);
  }

  public remove(key: string): void {
    this.values.delete(key);
  }
}

/**
 * Reproduces the FINAL-03 auto-save state that used to become a permanent manual-save block:
 * the player genuinely finishes a checkout, leaves and re-enters the station during a quiet
 * minute, so the station is occupiedBy=player with active=null (idle at the cashier desk).
 */
function createIdleAtPlayerStation(): {
  readonly runtime: GameRuntime;
  readonly snapshot: ReturnType<GameRuntime["exportSaveSnapshot"]>;
  readonly completedCount: number;
} {
  const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
  runtime.employeeAutomation.assignTask("idle");
  stockShopForSales(runtime);
  const stationMinute = runSaveRuntimeUntil(
    runtime,
    (candidate) => candidate.customerSimulation.getCheckoutQueue().getServiceableHead() !== null,
    600,
    "a customer ready at the checkout",
  );
  expect(runtime.checkoutService.enterStation(stationMinute, "player")).toBe(true);
  expect(runtime.checkoutService.getActive()).not.toBeNull();
  runSaveRuntimeUntil(
    runtime,
    (candidate) => candidate.checkoutService.getLastResult() !== null,
    120,
    "the player's first completed sale",
  );
  // A real player may leave and step back behind the counter while no arrived customer is
  // waiting. enterStation is idempotent and, with no serviceable head, leaves active=null.
  expect(runtime.checkoutService.leaveStation("player")).toBe(true);
  const idleMinute = runSaveRuntimeUntil(
    runtime,
    (candidate) => candidate.customerSimulation.getCheckoutQueue().getServiceableHead() === null,
    240,
    "a quiet minute with no arrived customer at the checkout",
  );
  expect(runtime.checkoutService.enterStation(idleMinute, "player")).toBe(true);
  expect(runtime.checkoutService.getOperatorId()).toBe("player");
  expect(runtime.checkoutService.getActive()).toBeNull();
  const completedCount = runtime.checkoutService.exportSnapshot().completedCount;
  expect(completedCount).toBeGreaterThanOrEqual(1);
  const snapshot = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "player-idle-station", uiSequences: SAVE_UI_SEQUENCES });
  return { runtime, snapshot, completedCount };
}

function safetyContext(overrides: Partial<SaveSafetyContext> = {}): SaveSafetyContext {
  return {
    sceneTransitionPending: false,
    shopModalOpen: true,
    pendingTrialOrder: false,
    operatorId: "player",
    activeCheckout: false,
    manualSaveMenuOpen: false,
    ...overrides,
  };
}

describe("TASK-008E unified save: player idle at the checkout station (occupiedBy=player, active=null)", () => {
  it("玩家正在收银时手动/自动均明确阻止；服务结束后留在台空闲则放行（不再把在台一律拦住）", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    runtime.employeeAutomation.assignTask("idle");
    stockShopForSales(runtime);
    const stationMinute = runSaveRuntimeUntil(
      runtime,
      (candidate) => candidate.customerSimulation.getCheckoutQueue().getServiceableHead() !== null,
      600,
      "a customer ready at the checkout",
    );
    expect(runtime.checkoutService.enterStation(stationMinute, "player")).toBe(true);
    expect(runtime.checkoutService.getActive()).not.toBeNull();
    const serving = safetyContext({
      operatorId: runtime.checkoutService.getOperatorId(),
      activeCheckout: runtime.checkoutService.getActive() !== null,
    });
    expect(serving.activeCheckout).toBe(true);
    expect(evaluateSaveSafety(serving, "manual")).toMatchObject({ allowed: false, reasonCode: "PLAYER_CHECKOUT_ACTIVE" });
    expect(evaluateSaveSafety(serving, "auto")).toMatchObject({ allowed: false, reasonCode: "PLAYER_CHECKOUT_ACTIVE" });

    // Let the service finish while the player stays at the counter: active=null, operator still player.
    runSaveRuntimeUntil(
      runtime,
      (candidate) => candidate.checkoutService.getActive() === null && candidate.checkoutService.getLastResult() !== null,
      60,
      "the player's active service to finish",
    );
    expect(runtime.checkoutService.getOperatorId()).toBe("player");
    expect(runtime.checkoutService.getActive()).toBeNull();
    const idle = safetyContext({
      operatorId: runtime.checkoutService.getOperatorId(),
      activeCheckout: runtime.checkoutService.getActive() !== null,
    });
    expect(evaluateSaveSafety(idle, "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    expect(evaluateSaveSafety(idle, "auto")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
  });

  it("玩家在台空闲快照合法：可保存/读取/恢复，active=null 与 occupiedBy=player 原样保留，并可在恢复后重新打开收银台", () => {
    const { runtime, snapshot, completedCount } = createIdleAtPlayerStation();
    expect(snapshot.checkout).toMatchObject({ occupied: true, occupiedBy: "player", active: null });
    expect(snapshot.checkout.completedCount).toBeGreaterThanOrEqual(completedCount);
    expect(snapshot.checkout.lastResult).not.toBeNull();
    expect(runtime.checkoutService.getView()).toMatchObject({ stationOccupied: true, occupiedBy: "player", active: null, busy: false });
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(snapshot)), PRODUCTION_GAME_CONFIG)).not.toThrow();

    // Even with the checkout/bill modal open, an idle player may save manually and automatically.
    expect(evaluateSaveSafety(safetyContext(), "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    expect(evaluateSaveSafety(safetyContext(), "auto")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });

    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const saved = store.save(snapshot);
    expect(saved.backupUpdated).toBe(false);
    expect(saved.metadata.saveId).toBe("player-idle-station");
    const loaded = store.load();
    expect(loaded.source).toBe("main");
    expect(loaded.warning).toBeNull();
    expect(loaded.snapshot.checkout).toMatchObject({ occupied: true, occupiedBy: "player", active: null });
    expect(loaded.snapshot.checkout.completedCount).toBe(snapshot.checkout.completedCount);

    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(loaded.snapshot)), PRODUCTION_GAME_CONFIG);
    expect(restored.checkoutService.isOccupied()).toBe(true);
    expect(restored.checkoutService.getOperatorId()).toBe("player");
    expect(restored.checkoutService.getActive()).toBeNull();
    expect(restored.checkoutService.exportSnapshot()).toEqual(snapshot.checkout);
    expect(restored.checkoutService.getView()).toMatchObject({ stationOccupied: true, occupiedBy: "player", active: null, busy: false });
    expect(restored.checkoutService.getLastResult()).toEqual(snapshot.checkout.lastResult);
    expect(restored.session.getPauseCount()).toBe(0);
    expect(restored.session.isPaused()).toBe(false);

    // Re-open the official checkout/bill modal from the restored idle station.
    const ui = new ShopUiController(restored.session, restored.economy, restored.config, restored.checkoutService, restored.operatingFinance);
    expect(ui.openCheckout()).toBe(true);
    expect(ui.getActiveModal()).toBe("checkout");
    expect(ui.isOfficialCheckout()).toBe(true);
    expect(restored.checkoutService.isOccupied()).toBe(true);
    expect(restored.checkoutService.getOperatorId()).toBe("player");
    // Closing the checkout modal leaves the station (operator=null) so later saves stay allowed.
    ui.closeModal();
    expect(ui.isOpen()).toBe(false);
    expect(restored.checkoutService.isOccupied()).toBe(false);
    expect(restored.checkoutService.getOperatorId()).toBeNull();
    expect(restored.session.getPauseCount()).toBe(0);
    expect(evaluateSaveSafety(safetyContext({ shopModalOpen: false, operatorId: null }), "manual").allowed).toBe(true);
  });

  it("恢复玩家在台空闲存档后仍可再次手动保存/覆盖（旧档进备份），自动保存也允许——不再永久保存失败", () => {
    const { snapshot } = createIdleAtPlayerStation();
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    store.save(snapshot);
    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(store.load().snapshot)), PRODUCTION_GAME_CONFIG);
    expect(restored.checkoutService.getOperatorId()).toBe("player");
    expect(restored.checkoutService.getActive()).toBeNull();

    const restoredContext = safetyContext({
      operatorId: restored.checkoutService.getOperatorId(),
      activeCheckout: restored.checkoutService.getActive() !== null,
    });
    expect(evaluateSaveSafety(restoredContext, "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    expect(evaluateSaveSafety(restoredContext, "auto")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });

    const after = restored.exportSaveSnapshot({
      savedAt: "2026-12-23T12:05:00.000Z",
      saveId: "player-idle-resave",
      uiSequences: SAVE_UI_SEQUENCES,
    });
    expect(after.checkout).toMatchObject({ occupied: true, occupiedBy: "player", active: null });
    expect(after.checkout.completedCount).toBe(snapshot.checkout.completedCount);
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(after)), PRODUCTION_GAME_CONFIG)).not.toThrow();
    const second = store.save(after);
    expect(second.backupUpdated).toBe(true);
    expect(second.previousMainWasValid).toBe(true);
    const reloaded = store.load();
    expect(reloaded.source).toBe("main");
    expect(reloaded.warning).toBeNull();
    expect(reloaded.snapshot).toMatchObject({ saveId: "player-idle-resave", savedAt: "2026-12-23T12:05:00.000Z" });
    expect(reloaded.snapshot.checkout).toMatchObject({ occupied: true, occupiedBy: "player", active: null });
    expect(JSON.parse(storage.values.get(store.backupKey)!)).toMatchObject({ saveId: "player-idle-station" });
  });

  it("存档菜单与经营弹窗的暂停令牌互相独立：关闭经营弹窗只释放自己的令牌，暂停中抓取也不持久化令牌", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime);
    const ui = new ShopUiController(runtime.session, runtime.economy, runtime.config, runtime.checkoutService, runtime.operatingFinance);
    const saveMenuToken = runtime.session.acquirePause("save-menu");
    expect(runtime.session.getPauseCount()).toBe(1);
    expect(ui.openInventory()).toBe(true);
    expect(runtime.session.getPauseCount()).toBe(2);
    expect(runtime.session.isPaused()).toBe(true);
    expect(currentAbsMinute(runtime)).toBe(480);

    const whileBothOpen = runtime.exportSaveSnapshot({
      savedAt: "2026-12-23T12:10:00.000Z",
      saveId: "paused-modal-snapshot",
      uiSequences: SAVE_UI_SEQUENCES,
    });
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(whileBothOpen)), PRODUCTION_GAME_CONFIG)).not.toThrow();
    // Snapshot schema is business state only: no pause tokens / UI modal state fields.
    expect(whileBothOpen).not.toHaveProperty("pauseTokens");
    expect(whileBothOpen.session).not.toHaveProperty("pauses");

    // Closing the shop modal releases only the shop-ui-modal token; the save-menu token survives.
    ui.closeModal();
    expect(ui.isOpen()).toBe(false);
    expect(runtime.session.getPauseCount()).toBe(1);
    expect(runtime.session.isPaused()).toBe(true);
    runtime.session.releasePause(saveMenuToken);
    expect(runtime.session.getPauseCount()).toBe(0);
    expect(runtime.session.isPaused()).toBe(false);

    // A snapshot captured while both tokens were held restores without any pause token.
    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(whileBothOpen)), PRODUCTION_GAME_CONFIG);
    expect(restored.session.getPauseCount()).toBe(0);
    expect(restored.session.isPaused()).toBe(false);
    // Station occupancy in the snapshot is preserved (employee default duty), while both pause tokens are gone.
    expect(restored.checkoutService.exportSnapshot()).toEqual(whileBothOpen.checkout);
    expect(restored.checkoutService.getOperatorId()).toBe(whileBothOpen.checkout.occupiedBy);
    expect(restored.checkoutService.getActive()).toBe(whileBothOpen.checkout.active);
  });

  it("未结束试营业订单：pendingOrderId 参与安全门禁；关闭弹窗取消订单并释放自身暂停令牌后恢复可保存", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    runtime.employeeAutomation.assignTask("idle");
    stockShopForSales(runtime);
    // No official CheckoutService passed → this controller renders the trial-order checkout modal.
    const ui = new ShopUiController(runtime.session, runtime.economy, runtime.config);
    expect(ui.openCheckout()).toBe(true);
    expect(ui.isOfficialCheckout()).toBe(false);
    expect(runtime.session.getPauseCount()).toBe(1);
    expect(ui.createTrialCustomerOrder()).toBe(true);
    const pendingOrderId = ui.getPendingOrderId();
    expect(pendingOrderId).not.toBeNull();

    const pendingContext: SaveSafetyContext = {
      sceneTransitionPending: false,
      shopModalOpen: ui.isOpen(),
      pendingTrialOrder: ui.getPendingOrderId() !== null,
      operatorId: runtime.checkoutService.getOperatorId(),
      activeCheckout: runtime.checkoutService.getActive() !== null,
      manualSaveMenuOpen: false,
    };
    expect(pendingContext.pendingTrialOrder).toBe(true);
    expect(evaluateSaveSafety(pendingContext, "manual")).toMatchObject({ allowed: false, reasonCode: "TRIAL_ORDER_PENDING" });
    expect(evaluateSaveSafety(pendingContext, "auto")).toMatchObject({ allowed: false, reasonCode: "TRIAL_ORDER_PENDING" });

    // Closing the trial modal cancels the pending reservation and releases only its own token.
    ui.closeModal();
    expect(ui.getPendingOrderId()).toBeNull();
    expect(ui.isOpen()).toBe(false);
    expect(runtime.session.getPauseCount()).toBe(0);
    expect(runtime.economy.getOrder(pendingOrderId!)).toMatchObject({ status: "cancelled" });
    const afterClose: SaveSafetyContext = {
      ...pendingContext,
      shopModalOpen: ui.isOpen(),
      pendingTrialOrder: ui.getPendingOrderId() !== null,
    };
    expect(evaluateSaveSafety(afterClose, "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    expect(evaluateSaveSafety(afterClose, "auto")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
  });
});
