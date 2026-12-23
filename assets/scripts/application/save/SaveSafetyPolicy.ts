import type { SaveDiagnostic } from "./SaveDiagnostics";

/** manual：存档菜单内点击保存；auto：60 分钟周期/操作/离场/后台等自动保存请求。 */
export type SaveRequestTrigger = "manual" | "auto";

/**
 * 纯数据安全门禁输入。只描述“此刻是否安全保存”，不读取 UI 节点、草稿或存储：
 * - shopModalOpen 只用于提示；普通经营弹窗（仓库/货架/定价/账单/采购等）不再是保存阻碍，
 *   因为快照不包含 UI 草稿，打开/关闭存档菜单也不改动原弹窗及其暂停令牌；
 * - activeCheckout 与 operatorId 分开：玩家在收银台空闲（occupiedBy=player & active=null）允许保存，
 *   只有玩家正在服务（player & active!=null）才阻止；员工在途照常允许；
 * - pendingTrialOrder 是 UI 侧未结束的试营业订单（pendingOrderId）；
 * - manualSaveMenuOpen 只阻止自动保存；手动保存本身由存档菜单按钮发起，不能被它拦截。
 */
export interface SaveSafetyContext {
  readonly sceneTransitionPending: boolean;
  readonly shopModalOpen: boolean;
  readonly pendingTrialOrder: boolean;
  readonly operatorId: string | null;
  readonly activeCheckout: boolean;
  readonly manualSaveMenuOpen?: boolean;
}

export type SaveSafetyReasonCode =
  | "SAVE_ALLOWED"
  | "SCENE_TRANSITION_PENDING"
  | "TRIAL_ORDER_PENDING"
  | "PLAYER_CHECKOUT_ACTIVE"
  | "CHECKOUT_OPERATOR_UNKNOWN"
  | "SAVE_MENU_OPEN";

export interface SaveSafetyDecision {
  readonly allowed: boolean;
  readonly reasonCode: SaveSafetyReasonCode;
  readonly message: string;
}

function blocked(reasonCode: SaveSafetyReasonCode, message: string): SaveSafetyDecision {
  return { allowed: false, reasonCode, message };
}

/**
 * 安全门禁（纯函数、可重复调用）。阻止原因优先级：
 * 场景切换中 > 未结束试营业订单 > 玩家正在收银 > 收银在途但操作人未知 > 自动保存时存档菜单打开。
 * 未列入的原因一律不阻止（未进入游戏由调用方在保存前判断）。
 */
export function evaluateSaveSafety(context: SaveSafetyContext, trigger: SaveRequestTrigger): SaveSafetyDecision {
  if (context.sceneTransitionPending) {
    return blocked("SCENE_TRANSITION_PENDING", "正在切换场景，请稍候再保存。");
  }
  if (context.pendingTrialOrder) {
    return blocked("TRIAL_ORDER_PENDING", "还有未结束的试营业订单。请先完成或取消订单，再保存。");
  }
  if (context.activeCheckout) {
    if (context.operatorId === "player") {
      return blocked("PLAYER_CHECKOUT_ACTIVE", "你正在收银台亲自收银。请先完成当前服务或离开收银岗位，再保存。");
    }
    if (context.operatorId === null || context.operatorId.trim() === "") {
      // CheckoutService 不会产生该状态；若外部拼出异常上下文，保守拒绝而不是写一半收银状态。
      return blocked("CHECKOUT_OPERATOR_UNKNOWN", "收银台正在服务，但无法确认操作人；请先结束当前服务再保存。");
    }
  }
  if (trigger === "auto" && context.manualSaveMenuOpen === true) {
    return blocked("SAVE_MENU_OPEN", "存档菜单打开期间不会自动保存；关闭菜单后恢复自动保存。");
  }
  return {
    allowed: true,
    reasonCode: "SAVE_ALLOWED",
    message: context.shopModalOpen
      ? "经营弹窗打开期间也可安全保存；UI 草稿不进入存档，原弹窗保持打开。"
      : trigger === "auto" ? "当前是安全自动保存时机。" : "当前是安全手动保存时机。",
  };
}

/** 将阻止决策转为统一诊断（stage=safety_guard）；允许时返回 null。 */
export function safetyDiagnostic(decision: SaveSafetyDecision): SaveDiagnostic | null {
  return decision.allowed ? null : { stage: "safety_guard", errorCode: decision.reasonCode, message: decision.message };
}
