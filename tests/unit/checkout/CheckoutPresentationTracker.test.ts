import { describe, expect, it } from "vitest";
import {
  CheckoutPresentationTracker,
} from "../../../assets/scripts/presentation/checkout/CheckoutPresentationTracker";
import type { CheckoutServiceResult } from "../../../assets/scripts/application/shop/CheckoutService";

function result(completedCount: number, overrides: Partial<CheckoutServiceResult> = {}): CheckoutServiceResult {
  return {
    orderId: `order_${completedCount}`, customerId: `customer_${completedCount}`, paymentMethod: "cash",
    revenueCents: 1250, completedAtMinute: completedCount * 3, firstSale: completedCount === 1,
    ...overrides,
  };
}

describe("TASK-009H 成交一次性触发追踪（不比较钱包差，不用 RNG/存档）", () => {
  it("completedCount 增加且 active 结束（busy=false）才触发；每次成交只触发一次", () => {
    const tracker = new CheckoutPresentationTracker(0);
    expect(tracker.observe({ busy: true, completedCount: 0 }, null)).toBeNull();
    expect(tracker.observe({ busy: false, completedCount: 1 }, result(1))).toEqual({
      completedCount: 1, countDelta: 1, orderId: "order_1", customerId: "customer_1",
      paymentMethod: "cash", revenueCents: 1250, firstSale: true,
    });
    expect(tracker.handledCompletedCount).toBe(1);
    // 同一 completedCount 反复轮询不会重复触发。
    for (let i = 0; i < 5; i += 1) expect(tracker.observe({ busy: false, completedCount: 1 }, result(1))).toBeNull();
    expect(tracker.observe({ busy: true, completedCount: 1 }, result(1))).toBeNull();
    expect(tracker.observe({ busy: false, completedCount: 2 }, result(2))).toMatchObject({ completedCount: 2, revenueCents: 1250, firstSale: false, countDelta: 1 });
    expect(tracker.observe({ busy: false, completedCount: 2 }, result(2))).toBeNull();
  });

  it("busy 期间即使 completedCount 提前变化也等 active 结束才处理", () => {
    const tracker = new CheckoutPresentationTracker(0);
    for (let i = 0; i < 3; i += 1) expect(tracker.observe({ busy: true, completedCount: 1 }, result(1))).toBeNull();
    expect(tracker.observe({ busy: false, completedCount: 1 }, result(1))).toMatchObject({ completedCount: 1, revenueCents: 1250 });
  });

  it("读档/切场景以当前 completedCount 为 baseline：历史成交不重播", () => {
    const tracker = new CheckoutPresentationTracker(7);
    expect(tracker.observe({ busy: false, completedCount: 7 }, result(7))).toBeNull();
    expect(tracker.observe({ busy: false, completedCount: 7 }, result(7))).toBeNull();
    tracker.baseline(8);
    expect(tracker.observe({ busy: false, completedCount: 8 }, result(8))).toBeNull();
    expect(tracker.observe({ busy: false, completedCount: 9 }, result(9))).toMatchObject({ completedCount: 9 });
    // baseline 不回退高水位。
    tracker.baseline(3);
    expect(tracker.handledCompletedCount).toBe(9);
    expect(tracker.observe({ busy: false, completedCount: 9 }, result(9))).toBeNull();
  });

  it("无成交结果/非正金额不触发但仍记录高水位；只接收 view(busy/completedCount)+getLastResult", () => {
    const tracker = new CheckoutPresentationTracker(0);
    expect(tracker.observe({ busy: false, completedCount: 1 }, null)).toBeNull();
    expect(tracker.handledCompletedCount).toBe(1);
    expect(tracker.observe({ busy: false, completedCount: 2 }, result(2, { revenueCents: 0 }))).toBeNull();
    expect(tracker.handledCompletedCount).toBe(2);
    expect(tracker.observe({ busy: false, completedCount: 3 }, result(3, { revenueCents: 999, paymentMethod: "scan" }))).toMatchObject({ revenueCents: 999, paymentMethod: "scan" });
  });

  it("回归：CheckoutServiceView 不含 lastResult，必须读取 getLastResult()；否则自动收款反馈永不触发", () => {
    // 真实 view 形状只有 busy/completedCount 等字段；observe 的第二个参数是服务 getLastResult()。
    const tracker = new CheckoutPresentationTracker(0);
    const runtimeView = { busy: false, completedCount: 1 } as const; // 无 lastResult 字段
    expect(tracker.observe(runtimeView, result(1))).not.toBeNull();
    // 若错误地只传 view 而没有 lastResult，则不能伪造出事件。
    expect(tracker.observe({ busy: false, completedCount: 2 }, null)).toBeNull();
  });
});
