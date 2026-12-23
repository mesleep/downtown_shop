import { describe, expect, it } from "vitest";
import {
  evaluateSaveSafety,
  safetyDiagnostic,
  type SaveRequestTrigger,
  type SaveSafetyContext,
} from "../../../assets/scripts/application/save/SaveSafetyPolicy";

const EMPLOYEE_ID = "employee_young_clerk";
const TRIGGERS: readonly SaveRequestTrigger[] = ["manual", "auto"];

/** 默认=玩家在集市/杂货店正常移动：无弹窗、无收银占用、无挂起订单、无场景切换。 */
function context(overrides: Partial<SaveSafetyContext> = {}): SaveSafetyContext {
  return Object.freeze({
    sceneTransitionPending: false,
    shopModalOpen: false,
    pendingTrialOrder: false,
    operatorId: null,
    activeCheckout: false,
    ...overrides,
  });
}

describe("TASK-008E SaveSafetyPolicy: 允许保存的常见场景", () => {
  const allowedCases: readonly { readonly name: string; readonly overrides: Partial<SaveSafetyContext> }[] = [
    { name: "1. 集市正常移动（无弹窗/无收银）", overrides: {} },
    { name: "2. 杂货店正常移动（无弹窗/无收银）", overrides: { shopModalOpen: false } },
    { name: "3. 仓库管理弹窗打开", overrides: { shopModalOpen: true } },
    { name: "4. 货架补货弹窗打开", overrides: { shopModalOpen: true } },
    { name: "5. 货架定价弹窗打开", overrides: { shopModalOpen: true } },
    { name: "6. 经营账单弹窗打开（玩家在台空闲看账单）", overrides: { shopModalOpen: true, operatorId: "player", activeCheckout: false } },
    { name: "7. 玩家在收银台空闲（operator=player, active=null）", overrides: { shopModalOpen: true, operatorId: "player", activeCheckout: false } },
    { name: "9. 员工正在收银（operator=employee, active!=null）", overrides: { shopModalOpen: true, operatorId: EMPLOYEE_ID, activeCheckout: true } },
    { name: "10. 玩家已离开收银岗位（operator=null, active=null）", overrides: { operatorId: null, activeCheckout: false } },
  ];

  for (const testCase of allowedCases) {
    it(`${testCase.name} → manual / auto 均允许`, () => {
      const ctx = context(testCase.overrides);
      for (const trigger of TRIGGERS) {
        const decision = evaluateSaveSafety(ctx, trigger);
        expect(decision.allowed, trigger).toBe(true);
        expect(decision.reasonCode).toBe("SAVE_ALLOWED");
        expect(decision.message.length).toBeGreaterThan(0);
        expect(safetyDiagnostic(decision)).toBeNull();
      }
    });
  }

  it("玩家在台空闲可手动保存，普通弹窗不再触发任何阻止", () => {
    const ctx = context({ shopModalOpen: true, operatorId: "player", activeCheckout: false });
    const manual = evaluateSaveSafety(ctx, "manual");
    expect(manual).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    expect(manual.message).toContain("经营弹窗打开期间");
    expect(evaluateSaveSafety(ctx, "auto").allowed).toBe(true);
  });

  it("员工在途收银 + 普通弹窗 + 暂停都不影响安全判断（快照不存 UI 草稿/暂停令牌）", () => {
    const ctx = context({ shopModalOpen: true, operatorId: EMPLOYEE_ID, activeCheckout: true });
    expect(evaluateSaveSafety(ctx, "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    expect(evaluateSaveSafety(ctx, "auto")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
  });

  it("玩家在台空闲 + 存档菜单打开：手动保存允许，自动保存被菜单拦截", () => {
    const ctx = context({ shopModalOpen: true, operatorId: "player", activeCheckout: false, manualSaveMenuOpen: true });
    expect(evaluateSaveSafety(ctx, "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    expect(evaluateSaveSafety(ctx, "auto")).toMatchObject({ allowed: false, reasonCode: "SAVE_MENU_OPEN" });
  });
});

describe("TASK-008E SaveSafetyPolicy: 明确阻止的安全场景", () => {
  it("8. 玩家正在收银（operator=player && active!=null）→ manual / auto 均阻止并提示完成或离岗", () => {
    const ctx = context({ shopModalOpen: true, operatorId: "player", activeCheckout: true });
    for (const trigger of TRIGGERS) {
      const decision = evaluateSaveSafety(ctx, trigger);
      expect(decision.allowed).toBe(false);
      expect(decision.reasonCode).toBe("PLAYER_CHECKOUT_ACTIVE");
      expect(decision.message).toContain("完成当前服务");
      expect(decision.message).toContain("离开收银岗位");
      expect(safetyDiagnostic(decision)).toEqual({
        stage: "safety_guard",
        errorCode: "PLAYER_CHECKOUT_ACTIVE",
        message: decision.message,
      });
    }
  });

  it("11. 场景切换中 → manual / auto 均阻止", () => {
    const ctx = context({ sceneTransitionPending: true });
    for (const trigger of TRIGGERS) {
      const decision = evaluateSaveSafety(ctx, trigger);
      expect(decision).toMatchObject({ allowed: false, reasonCode: "SCENE_TRANSITION_PENDING" });
      expect(safetyDiagnostic(decision)).toMatchObject({ stage: "safety_guard", errorCode: "SCENE_TRANSITION_PENDING" });
    }
  });

  it("未结束试营业订单（pendingOrderId != null）→ manual / auto 均阻止", () => {
    const ctx = context({ shopModalOpen: true, pendingTrialOrder: true });
    for (const trigger of TRIGGERS) {
      const decision = evaluateSaveSafety(ctx, trigger);
      expect(decision).toMatchObject({ allowed: false, reasonCode: "TRIAL_ORDER_PENDING" });
      expect(decision.message).toContain("试营业订单");
    }
  });

  it("存档菜单打开时不自动保存（即使没有其他阻止原因）；手动保存不受该字段影响", () => {
    const idleWithMenu = context({ manualSaveMenuOpen: true });
    expect(evaluateSaveSafety(idleWithMenu, "auto")).toMatchObject({ allowed: false, reasonCode: "SAVE_MENU_OPEN" });
    expect(evaluateSaveSafety(idleWithMenu, "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
  });

  it("收银在途但操作人未知：保守阻止，避免写入半截收银状态", () => {
    const ctx = context({ operatorId: null, activeCheckout: true });
    for (const trigger of TRIGGERS) {
      expect(evaluateSaveSafety(ctx, trigger)).toMatchObject({ allowed: false, reasonCode: "CHECKOUT_OPERATOR_UNKNOWN" });
    }
    expect(evaluateSaveSafety(context({ operatorId: "   ", activeCheckout: true }), "manual").allowed).toBe(false);
  });
});

describe("TASK-008E SaveSafetyPolicy: 12. 连续保存/重复与优先级", () => {
  it("同一上下文连续评估结果稳定且不修改输入（纯函数、可重复手动保存）", () => {
    const idleAtCheckout = context({ shopModalOpen: true, operatorId: "player", activeCheckout: false });
    const snapshot = { ...idleAtCheckout };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(evaluateSaveSafety(idleAtCheckout, "manual")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
      expect(evaluateSaveSafety(idleAtCheckout, "auto")).toMatchObject({ allowed: true, reasonCode: "SAVE_ALLOWED" });
    }
    expect(snapshot).toEqual({ ...idleAtCheckout });
  });

  it("连续阻止（玩家在收银中反复尝试）每次返回相同原因与阶段", () => {
    const serving = context({ operatorId: "player", activeCheckout: true });
    const outcomes = Array.from({ length: 4 }, () => evaluateSaveSafety(serving, "manual"));
    expect(outcomes.every((decision) => decision.reasonCode === "PLAYER_CHECKOUT_ACTIVE")).toBe(true);
    expect(new Set(outcomes.map((decision) => decision.message)).size).toBe(1);
  });

  it("多个阻止原因同时存在时按 场景切换 > 试营业订单 > 玩家收银 > 收银人未知 > 自动菜单 的优先级报告", () => {
    const all = context({
      sceneTransitionPending: true,
      pendingTrialOrder: true,
      operatorId: "player",
      activeCheckout: true,
      manualSaveMenuOpen: true,
    });
    expect(evaluateSaveSafety(all, "auto").reasonCode).toBe("SCENE_TRANSITION_PENDING");
    expect(evaluateSaveSafety({ ...all, sceneTransitionPending: false }, "auto").reasonCode).toBe("TRIAL_ORDER_PENDING");
    expect(evaluateSaveSafety({ ...all, sceneTransitionPending: false, pendingTrialOrder: false }, "auto").reasonCode).toBe("PLAYER_CHECKOUT_ACTIVE");
    expect(evaluateSaveSafety({
      ...all, sceneTransitionPending: false, pendingTrialOrder: false, operatorId: null, activeCheckout: true,
    }, "auto").reasonCode).toBe("CHECKOUT_OPERATOR_UNKNOWN");
    expect(evaluateSaveSafety({
      ...all, sceneTransitionPending: false, pendingTrialOrder: false, operatorId: null, activeCheckout: false,
    }, "auto").reasonCode).toBe("SAVE_MENU_OPEN");
  });

  it("允许结果转诊断返回 null；所有阻止结果都能转换为 safety_guard 诊断", () => {
    expect(safetyDiagnostic(evaluateSaveSafety(context(), "manual"))).toBeNull();
    const blocked = evaluateSaveSafety(context({ operatorId: "player", activeCheckout: true }), "manual");
    const diagnostic = safetyDiagnostic(blocked);
    expect(diagnostic).not.toBeNull();
    expect(diagnostic?.stage).toBe("safety_guard");
    expect(diagnostic?.errorCode).toBe("PLAYER_CHECKOUT_ACTIVE");
    expect(diagnostic?.message).toBe(blocked.message);
  });
});
