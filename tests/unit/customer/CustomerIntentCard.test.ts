import { describe, expect, it } from "vitest";
import {
  CUSTOMER_INTENT_CARD_ANCHOR_ABOVE_PX,
  CUSTOMER_INTENT_CARD_HEIGHT_PX,
  CUSTOMER_INTENT_CARD_HEIGHT_WITH_ORDER_PX,
  CUSTOMER_INTENT_CARD_WIDTH_PX,
  CUSTOMER_INTENT_COPY,
  CUSTOMER_INTENT_SAFE_BOTTOM_PX,
  CUSTOMER_INTENT_SAFE_TOP_PX,
  CUSTOMER_INTENT_STATUSES,
  buildCustomerIntentModel,
  intentCardSize,
  pointInsideIntentRect,
  resolveCustomerIntentPlacement,
} from "../../../assets/scripts/presentation/customer/CustomerIntentCard";
import {
  CUSTOMER_INTENT_HIT_HALF_WIDTH_PX,
  CUSTOMER_INTENT_HIT_TOP_OFFSET_PX,
  customerIntentHitRect,
  hitTestCustomerIntents,
} from "../../../assets/scripts/presentation/customer/CustomerHitTarget";

describe("TASK-009K 顾客意图文案（8 状态）", () => {
  it("所有 8 状态都有标题/说明/图标格，与架构师文案一致且无空项", () => {
    expect(CUSTOMER_INTENT_STATUSES).toHaveLength(8);
    const expected: Record<string, [string, string]> = {
      walking_to_browse: ["正在去逛逛", "下一步：看看附近货架"],
      browsing: ["正在浏览商品", "下一步：挑选想买的东西"],
      walking_to_shelf: ["正在去选购", "下一步：到货架前挑选"],
      selecting: ["正在挑选商品", "下一步：确认购买并去结账"],
      waiting_for_queue: ["正在等候收银", "下一步：等待轮到自己结账"],
      walking_to_queue: ["正在去排队", "下一步：前往收银队伍"],
      queued: ["排队等待收银", "下一步：完成付款后离店"],
      leaving: ["购物完成", "下一步：走出商店"],
    };
    for (const status of CUSTOMER_INTENT_STATUSES) {
      const copy = CUSTOMER_INTENT_COPY[status];
      expect([copy.title, copy.description]).toEqual(expected[status]);
      expect(Number.isInteger(copy.iconCell) && copy.iconCell >= 0 && copy.iconCell < 8).toBe(true);
    }
  });

  it("有订单时追加想买与预计金额；无/取消/空订单不显示空行", () => {
    const order = {
      orderId: "order_1",
      status: "reserved",
      lines: [
        { itemId: "item_bottled_water", quantity: 2, unitPriceCents: 210 },
        { itemId: "item_spicy_snack", quantity: 1, unitPriceCents: 320 },
      ],
    };
    const names: Record<string, string> = { item_bottled_water: "瓶装水", item_spicy_snack: "香辣零食" };
    const withOrder = buildCustomerIntentModel({ customerId: "c1", status: "walking_to_queue", order, itemName: (id) => names[id] ?? id });
    expect(withOrder.hasOrder).toBe(true);
    expect(withOrder.orderTotalCents).toBe(740);
    expect(withOrder.lines.slice(2)).toEqual(["想买：瓶装水 ×2、香辣零食 ×1", "预计金额：¥7.40"]);
    expect(withOrder.lines).toHaveLength(4);
    const noOrder = buildCustomerIntentModel({ customerId: "c1", status: "browsing", order: null });
    expect(noOrder.hasOrder).toBe(false);
    expect(noOrder.orderLines).toEqual([]);
    expect(noOrder.orderTotalCents).toBeNull();
    expect(noOrder.lines).toEqual(["正在浏览商品", "下一步：挑选想买的东西"]);
    expect(buildCustomerIntentModel({ customerId: "c1", status: "browsing", order: { ...order, status: "cancelled" } }).hasOrder).toBe(false);
    expect(buildCustomerIntentModel({ customerId: "c1", status: "browsing", order: { ...order, lines: [] } }).hasOrder).toBe(false);
  });

  it("尺寸：宽 196 / compact 180；高 72–96 自适应，订单更高", () => {
    expect(intentCardSize(false, false)).toEqual({ width: CUSTOMER_INTENT_CARD_WIDTH_PX, height: CUSTOMER_INTENT_CARD_HEIGHT_PX });
    expect(intentCardSize(true, false).height).toBe(CUSTOMER_INTENT_CARD_HEIGHT_WITH_ORDER_PX);
    expect(CUSTOMER_INTENT_CARD_WIDTH_PX).toBe(196);
    const compact = intentCardSize(false, true);
    expect(compact.width).toBe(180);
    expect(compact.height).toBeGreaterThanOrEqual(72);
    expect(compact.height).toBeLessThanOrEqual(96);
    for (const hasOrder of [false, true]) for (const cp of [false, true]) {
      const size = intentCardSize(hasOrder, cp);
      expect(size.height).toBeGreaterThanOrEqual(72);
      expect(size.height).toBeLessThanOrEqual(96);
    }
  });
});

describe("TASK-009K 意图卡定位与热区", () => {
  const base = { footX: 520, footY: 280, viewportWidth: 1280, viewportHeight: 720, hasOrder: false };
  it("默认在顾客头顶右上方，卡片不与顾客/图标重叠", () => {
    const placement = resolveCustomerIntentPlacement(base);
    expect(placement.flipped).toBe(false);
    expect(placement.left).toBe(base.footX + 18);
    expect(placement.bottom).toBe(base.footY + CUSTOMER_INTENT_CARD_ANCHOR_ABOVE_PX);
    expect(placement.top).toBeGreaterThan(base.footY + 98); // above the 24px icon at foot+86
    expect(pointInsideIntentRect(placement, placement.left + 4, placement.bottom + 4)).toBe(true);
    expect(pointInsideIntentRect(placement, base.footX, base.footY + 86)).toBe(false);
  });
  it("靠右边缘自动翻转到左上，不越出屏幕且仍在安全区内", () => {
    const p = resolveCustomerIntentPlacement({ ...base, footX: 1220 });
    expect(p.flipped).toBe(true);
    expect(p.right).toBeLessThanOrEqual(1280 - 12);
    expect(p.left).toBeGreaterThanOrEqual(12);
    expect(p.left).toBeLessThan(1220);
  });
  it("顶部/底部/左右边缘 clamp 到 HUD 安全区；compact 也可用", () => {
    const top = resolveCustomerIntentPlacement({ ...base, footX: 640, footY: 660, viewportHeight: 720 });
    expect(top.clampedY).toBe(true);
    expect(top.top).toBeLessThanOrEqual(720 - CUSTOMER_INTENT_SAFE_TOP_PX);
    const bottom = resolveCustomerIntentPlacement({ ...base, footY: 5, viewportHeight: 400, compact: true });
    expect(bottom.bottom).toBeGreaterThanOrEqual(CUSTOMER_INTENT_SAFE_BOTTOM_PX);
    expect(bottom.left).toBeGreaterThanOrEqual(12);
    expect(bottom.right).toBeLessThanOrEqual(1280 - 12);
    expect(bottom.top).toBeLessThanOrEqual(400 - CUSTOMER_INTENT_SAFE_TOP_PX);
    const narrow = resolveCustomerIntentPlacement({ ...base, footX: 650, viewportWidth: 390, viewportHeight: 844, hasOrder: true, compact: true });
    expect(narrow.left).toBeGreaterThanOrEqual(12);
    expect(narrow.right).toBeLessThanOrEqual(390 - 12);
    expect(narrow.top).toBeLessThanOrEqual(844 - CUSTOMER_INTENT_SAFE_TOP_PX);
  });
  it("命中区覆盖身体与头顶图标（≥44×44）；空白/卡片外部不命中，重叠取最近", () => {
    const zone = { customerId: "customer_000001", footX: 500, footY: 300 };
    const rect = customerIntentHitRect(zone);
    expect(rect.right - rect.left).toBeGreaterThanOrEqual(44);
    expect(rect.top - rect.bottom).toBeGreaterThanOrEqual(44);
    expect(CUSTOMER_INTENT_HIT_HALF_WIDTH_PX).toBeGreaterThanOrEqual(22);
    expect(CUSTOMER_INTENT_HIT_TOP_OFFSET_PX).toBeGreaterThan(86 + 12);
    // Body center, head icon, near feet.
    expect(hitTestCustomerIntents([zone], 500, 300)).toBe("customer_000001");
    expect(hitTestCustomerIntents([zone], 500, 300 + 86)).toBe("customer_000001");
    expect(hitTestCustomerIntents([zone], 500, 300 + 86 + 10)).toBe("customer_000001");
    expect(hitTestCustomerIntents([zone], 500, 300 - 5)).toBe("customer_000001");
    // Outside body/icon zone.
    expect(hitTestCustomerIntents([zone], 500 + 25, 300 + 86)).toBeNull();
    expect(hitTestCustomerIntents([zone], 500, 300 + 109)).toBeNull();
    expect(hitTestCustomerIntents([zone], Number.NaN, 300)).toBeNull();
    // Overlap: nearest center wins; exact overlap uses stable id tie-break.
    const overlapping = [
      { customerId: "customer_000002", footX: 500, footY: 300 },
      { customerId: "customer_000001", footX: 500, footY: 300 },
    ];
    expect(hitTestCustomerIntents(overlapping, 500, 300)).toBe("customer_000001");
    const upper = { customerId: "customer_000003", footX: 500, footY: 370 };
    expect(hitTestCustomerIntents([zone, upper], 500, 300 + 95)).toBe("customer_000003");
  });
});
