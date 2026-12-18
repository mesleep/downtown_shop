import { EconomyError } from "../../domain/economy/EconomyError";

const MESSAGES: Readonly<Record<string, string>> = {
  INSUFFICIENT_FUNDS: "可用资金不足，本次操作未完成。",
  CAPACITY_EXCEEDED: "仓库或货架容量不足，本次操作未完成。",
  INSUFFICIENT_AVAILABLE_STOCK: "可用库存不足；已被订单预留的商品不能转移或再次预留。",
  INSUFFICIENT_STOCK: "库存数量不足。",
  INVALID_RETAIL_PRICE: "实际零售价超出该门店允许的价格范围。",
  INVALID_PRICE: "价格必须是合法的正数整数分。",
  INVALID_QUANTITY: "数量必须是正整数。",
  INVALID_MONEY: "金额不合法。",
  MONEY_OVERFLOW: "金额或成本超出可安全计算范围。",
  UNKNOWN_ITEM: "商品已不存在，请刷新后重试。",
  UNKNOWN_SUPPLIER: "供应商不存在。",
  ITEM_NOT_SUPPLIED: "该供应商不供应所选商品。",
  ITEM_LOCKED_BY_SHOP_LEVEL: "商品尚未达到当前门店等级解锁条件。",
  EQUIPMENT_REQUIRED: "门店缺少该商品必需设备。",
  UNKNOWN_CONTAINER: "目标库存容器不存在。",
  INVALID_TRANSFER: "只能在同一门店的仓库与货架之间转移。",
  INVALID_SALE_CONTAINER: "销售商品只能来自本店货架。",
  DUPLICATE_ORDER_LINE: "订单包含重复商品行。",
  EMPTY_ORDER: "订单没有商品。",
  EMPTY_PURCHASE: "请先选择要采购的商品数量。",
  ORDER_NOT_FOUND: "订单不存在或已结束。",
  ORDER_NOT_SERVING: "请先将订单置于收银中状态。",
  ORDER_CANCELLED: "订单已取消，不能收款。",
  ORDER_ALREADY_COMPLETED: "订单已完成，不能重复操作。",
  INVALID_ORDER_STATUS: "订单当前状态不允许此操作。",
  IDEMPOTENCY_CONFLICT: "交易编号已用于另一笔不同请求，原交易保持不变。",
  INVALID_GAME_TIME: "游戏时间不合法，交易未完成。",
  SHOP_NOT_FOUND: "当前门店不存在。",
};

export function describeEconomyError(error: unknown): string {
  if (error instanceof EconomyError) {
    return MESSAGES[error.code] ?? error.message;
  }
  return error instanceof Error ? error.message : String(error);
}
