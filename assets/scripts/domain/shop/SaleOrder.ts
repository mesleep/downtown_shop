import type { MoneyCents } from "../economy/Money";

export type SaleOrderStatus = "reserved" | "serving" | "completed" | "cancelled";

export interface SaleOrderLine {
  readonly itemId: string;
  readonly containerId: string;
  readonly quantity: number;
  readonly unitPriceCents: MoneyCents;
}

/** 销售订单只锁定价格和货架预留；付款/收入只在 checkout 时发生。 */
export interface SaleOrder {
  readonly orderId: string;
  readonly shopId: string;
  readonly customerId: string;
  readonly lines: readonly SaleOrderLine[];
  readonly status: SaleOrderStatus;
}

export function copySaleOrder(order: SaleOrder): SaleOrder {
  return {
    orderId: order.orderId,
    shopId: order.shopId,
    customerId: order.customerId,
    status: order.status,
    lines: order.lines.map((line) => ({ ...line })),
  };
}

export function freezeSaleOrder(order: SaleOrder): SaleOrder {
  return Object.freeze({
    orderId: order.orderId,
    shopId: order.shopId,
    customerId: order.customerId,
    status: order.status,
    lines: Object.freeze(order.lines.map((line) => Object.freeze({ ...line }))),
  });
}
