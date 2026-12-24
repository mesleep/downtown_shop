import type { CheckoutServiceResult, CheckoutServiceView } from "../../application/shop/CheckoutService";

/**
 * TASK-009H 成交一次性触发追踪（纯 TS，不读钱包差值，不写领域/存档）。
 *
 * 触发条件（同时满足）：
 *  1. CheckoutServiceView.completedCount 相比上次已处理高水位增加；
 *  2. 当前 active checkout 已结束（busy=false）；
 *  3. 该 completedCount 尚未处理。
 * 读档/切场景：用当时已完成笔数新建 tracker 作为 baseline，不会重播历史成交。
 * 玩家收银与员工自动收银都经过同一 CheckoutService.completedCount，故都会触发一次。
 */
export interface CheckoutCompletionEvent {
  readonly completedCount: number;
  readonly countDelta: number;
  readonly orderId: string;
  readonly customerId: string;
  readonly paymentMethod: CheckoutServiceResult["paymentMethod"];
  readonly revenueCents: number;
  readonly firstSale: boolean;
}

export class CheckoutPresentationTracker {
  private lastHandledCompletedCount: number;

  public constructor(initialCompletedCount = 0) {
    this.lastHandledCompletedCount = Number.isFinite(initialCompletedCount)
      ? Math.max(0, Math.floor(initialCompletedCount))
      : 0;
  }

  public get handledCompletedCount(): number {
    return this.lastHandledCompletedCount;
  }

  /** Baseline on scene enter/restore: never lower the high-water mark. */
  public baseline(completedCount: number): void {
    if (Number.isFinite(completedCount) && completedCount > this.lastHandledCompletedCount) {
      this.lastHandledCompletedCount = Math.floor(completedCount);
    }
  }

  /**
   * Observe one post-service view + the service's lastResult (CheckoutService.getLastResult()).
   * 注意：CheckoutServiceView 按既有契约不含 lastResult（lastResult 属于统一快照/服务 getter），
   * 因此必须由调用方显式传入 getLastResult()，不能假设 view 上有该字段。
   * Returns a completion event at most once per completedCount.
   */
  public observe(
    view: Pick<CheckoutServiceView, "busy" | "completedCount">,
    lastResult: CheckoutServiceResult | null,
  ): CheckoutCompletionEvent | null {
    if (view.busy) return null; // wait until the active service has actually ended
    if (!Number.isFinite(view.completedCount) || view.completedCount <= this.lastHandledCompletedCount) return null;
    const countDelta = view.completedCount - this.lastHandledCompletedCount;
    this.lastHandledCompletedCount = view.completedCount;
    const result = lastResult;
    if (result === null || !Number.isFinite(result.revenueCents) || result.revenueCents <= 0) return null;
    return {
      completedCount: view.completedCount,
      countDelta,
      orderId: result.orderId,
      customerId: result.customerId,
      paymentMethod: result.paymentMethod,
      revenueCents: result.revenueCents,
      firstSale: result.firstSale,
    };
  }
}
