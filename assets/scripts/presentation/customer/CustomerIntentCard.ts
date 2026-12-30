/**
 * TASK-009K — pure customer-intent card copy, order summary and world→screen placement.
 * Presentation-only: never pauses simulation, never reads/writes gameplay state or RNG.
 * All coordinates here are **UI coordinates** (origin bottom-left, y up) so hit-testing,
 * clamping and Cocos node placement share one deterministic space.
 */
import type { StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";
import { CUSTOMER_STATUS_ICON_CELLS } from "./CustomerStatusIconView";

export type CustomerIntentStatus = StoreCustomerStatus;

export interface CustomerIntentCopy {
  readonly title: string;
  readonly description: string;
  readonly iconCell: number;
}

/** Architect-approved copy for all 8 statuses (2026-12-24 23:30). */
export const CUSTOMER_INTENT_COPY: Readonly<Record<CustomerIntentStatus, CustomerIntentCopy>> = {
  walking_to_food_order:{title:"去热食柜台",description:"下一步：到档口点餐",iconCell:2},
  waiting_for_food:{title:"等候制作热食",description:"下一步：准备好后去收银",iconCell:4},
  walking_to_food_pickup:{title:"前往取餐",description:"已付款，回柜台取餐",iconCell:7},
  waiting_for_seat:{title:"等候餐位",description:"下一步：寻找空座",iconCell:4},
  walking_to_food_seat:{title:"前往餐位",description:"到达座位后开始用餐",iconCell:0},
  dining:{title:"正在用餐",description:"用餐后可能选购饮料或纸巾",iconCell:1},
  walking_to_food_addon:{title:"去货架加购",description:"到架确认商品后结账",iconCell:2},
  walking_to_browse: { title: "正在去逛逛", description: "下一步：看看附近货架", iconCell: CUSTOMER_STATUS_ICON_CELLS.walking_to_browse },
  browsing: { title: "正在浏览商品", description: "下一步：挑选想买的东西", iconCell: CUSTOMER_STATUS_ICON_CELLS.browsing },
  walking_to_shelf: { title: "正在去选购", description: "下一步：到货架前挑选", iconCell: CUSTOMER_STATUS_ICON_CELLS.walking_to_shelf },
  selecting: { title: "正在挑选商品", description: "下一步：确认购买并去结账", iconCell: CUSTOMER_STATUS_ICON_CELLS.selecting },
  waiting_for_queue: { title: "正在等候收银", description: "下一步：等待轮到自己结账", iconCell: CUSTOMER_STATUS_ICON_CELLS.waiting_for_queue },
  walking_to_queue: { title: "正在去排队", description: "下一步：前往收银队伍", iconCell: CUSTOMER_STATUS_ICON_CELLS.walking_to_queue },
  queued: { title: "排队等待收银", description: "下一步：完成付款后离店", iconCell: CUSTOMER_STATUS_ICON_CELLS.queued },
  leaving: { title: "购物完成", description: "下一步：走出商店", iconCell: CUSTOMER_STATUS_ICON_CELLS.leaving },
};

export const CUSTOMER_INTENT_STATUSES: readonly CustomerIntentStatus[] = [
  "walking_to_browse", "browsing", "walking_to_shelf", "selecting",
  "waiting_for_queue", "walking_to_queue", "queued", "leaving",
];

export const CUSTOMER_INTENT_CARD_WIDTH_PX = 196;
export const CUSTOMER_INTENT_CARD_COMPACT_WIDTH_PX = 180;
export const CUSTOMER_INTENT_CARD_HEIGHT_PX = 72;
export const CUSTOMER_INTENT_CARD_HEIGHT_WITH_ORDER_PX = 96;
export const CUSTOMER_INTENT_CARD_COMPACT_HEIGHT_WITH_ORDER_PX = 92;
export const CUSTOMER_INTENT_CARD_COMPACT_HEIGHT_PX = 76;
export const CUSTOMER_INTENT_CARD_GAP_PX = 18;
/** Card prefers just above the icon (icon top ≈ foot + 98). */
export const CUSTOMER_INTENT_CARD_ANCHOR_ABOVE_PX = 102;
export const CUSTOMER_INTENT_SAFE_SIDE_PX = 12;
export const CUSTOMER_INTENT_SAFE_BOTTOM_PX = 16;
/** Keep the card below the top HUD strip. */
export const CUSTOMER_INTENT_SAFE_TOP_PX = 78;

export interface CustomerIntentOrderLineInput {
  readonly itemId: string;
  readonly quantity: number;
  readonly unitPriceCents: number;
}

export interface CustomerIntentOrderInput {
  readonly orderId: string;
  readonly status?: string;
  readonly lines: readonly CustomerIntentOrderLineInput[];
}

export interface CustomerIntentModel {
  readonly customerId: string;
  readonly status: CustomerIntentStatus;
  readonly title: string;
  readonly description: string;
  readonly iconCell: number;
  readonly lines: readonly string[];
  readonly orderLines: readonly { readonly itemId: string; readonly name: string; readonly quantity: number; readonly lineTotalCents: number }[];
  readonly orderTotalCents: number | null;
  readonly hasOrder: boolean;
}

export function formatIntentYuan(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const sign = safe < 0 ? "-" : "";
  const absolute = Math.abs(safe);
  const yuan = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  return `${sign}¥${yuan}.${String(remainder).padStart(2, "0")}`;
}

/**
 * Build the card model for one customer. `order` is only attached when an order exists and is
 * not cancelled; empty/cancelled orders never render an empty order line.
 */
export function buildCustomerIntentModel(input: {
  readonly customerId: string;
  readonly status: CustomerIntentStatus;
  readonly order: CustomerIntentOrderInput | null;
  readonly itemName?: (itemId: string) => string;
}): CustomerIntentModel {
  const copy = CUSTOMER_INTENT_COPY[input.status];
  const order = input.order;
  const usable = order !== null && order.status !== "cancelled" && order.lines.length > 0;
  if (!usable) {
    return {
      customerId: input.customerId,
      status: input.status,
      title: copy.title,
      description: copy.description,
      iconCell: copy.iconCell,
      lines: [copy.title, copy.description],
      orderLines: [],
      orderTotalCents: null,
      hasOrder: false,
    };
  }
  const orderLines = order.lines.map((line) => {
    const quantity = Number.isFinite(line.quantity) ? Math.max(0, Math.trunc(line.quantity)) : 0;
    const unit = Number.isFinite(line.unitPriceCents) ? Math.max(0, Math.round(line.unitPriceCents)) : 0;
    let name = line.itemId;
    try { name = input.itemName?.(line.itemId) ?? line.itemId; } catch { name = line.itemId; }
    if (name.trim() === "") name = line.itemId;
    return { itemId: line.itemId, name, quantity, lineTotalCents: quantity * unit };
  });
  const orderTotalCents = orderLines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const wantText = `想买：${orderLines.map((line) => `${line.name} ×${line.quantity}`).join("、")}`;
  const amountText = `预计金额：${formatIntentYuan(orderTotalCents)}`;
  return {
    customerId: input.customerId,
    status: input.status,
    title: copy.title,
    description: copy.description,
    iconCell: copy.iconCell,
    lines: [copy.title, copy.description, wantText, amountText],
    orderLines,
    orderTotalCents,
    hasOrder: true,
  };
}

export function intentCardSize(hasOrder: boolean, compact: boolean): { width: number; height: number } {
  return {
    width: compact ? CUSTOMER_INTENT_CARD_COMPACT_WIDTH_PX : CUSTOMER_INTENT_CARD_WIDTH_PX,
    height: hasOrder
      ? (compact ? CUSTOMER_INTENT_CARD_COMPACT_HEIGHT_WITH_ORDER_PX : CUSTOMER_INTENT_CARD_HEIGHT_WITH_ORDER_PX)
      : (compact ? CUSTOMER_INTENT_CARD_COMPACT_HEIGHT_PX : CUSTOMER_INTENT_CARD_HEIGHT_PX),
  };
}

export interface CustomerIntentPlacementInput {
  readonly footX: number;
  readonly footY: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly hasOrder: boolean;
  readonly compact?: boolean;
}

export interface CustomerIntentRect {
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** True when the preferred above-right position had to flip to the left of the customer. */
  readonly flipped: boolean;
  readonly clampedX: boolean;
  readonly clampedY: boolean;
}

/** Place the card at the customer's upper-right, flipping/clamping inside HUD-safe bounds. */
export function resolveCustomerIntentPlacement(input: CustomerIntentPlacementInput): CustomerIntentRect {
  const compact = input.compact === true;
  const { width, height } = intentCardSize(input.hasOrder, compact);
  const viewW = Number.isFinite(input.viewportWidth) && input.viewportWidth > 0 ? input.viewportWidth : 1280;
  const viewH = Number.isFinite(input.viewportHeight) && input.viewportHeight > 0 ? input.viewportHeight : 720;
  const footX = Number.isFinite(input.footX) ? input.footX : viewW / 2;
  const footY = Number.isFinite(input.footY) ? input.footY : viewH / 2;
  const side = CUSTOMER_INTENT_SAFE_SIDE_PX;
  const topSafe = Math.min(viewH - CUSTOMER_INTENT_SAFE_TOP_PX, viewH - 10);
  const bottomSafe = CUSTOMER_INTENT_SAFE_BOTTOM_PX;
  const minLeft = side;
  const maxLeft = Math.max(minLeft, viewW - side - width);
  const minBottom = bottomSafe;
  const maxBottom = Math.max(minBottom, topSafe - height);

  let left = footX + CUSTOMER_INTENT_CARD_GAP_PX;
  let flipped = false;
  if (left > maxLeft) {
    // Flip to the customer's upper-left when the right side would leave the viewport.
    left = footX - CUSTOMER_INTENT_CARD_GAP_PX - width;
    flipped = true;
  }
  let clampedX = false;
  if (left < minLeft) { left = minLeft; clampedX = true; }
  if (left > maxLeft) { left = maxLeft; clampedX = true; }

  let bottom = footY + CUSTOMER_INTENT_CARD_ANCHOR_ABOVE_PX;
  let clampedY = false;
  if (bottom > maxBottom) { bottom = maxBottom; clampedY = true; }
  if (bottom < minBottom) { bottom = minBottom; clampedY = true; }

  return {
    left,
    bottom,
    right: left + width,
    top: bottom + height,
    width,
    height,
    flipped,
    clampedX,
    clampedY,
  };
}

export function pointInsideIntentRect(rect: { left: number; right: number; bottom: number; top: number }, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.bottom && y <= rect.top;
}
