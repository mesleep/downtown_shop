import { EconomyError, requireNonNegativeInteger, requirePositiveInteger } from "../economy/EconomyError";
import { assertMoneyCents, subtractCents, type MoneyCents } from "../economy/Money";

export type InventoryContainerKind = "warehouse" | "shelf";

export interface InventoryRecord {
  readonly itemId: string;
  readonly containerId: string;
  readonly quantity: number;
  readonly reservedQuantity: number;
  readonly totalCostCents: MoneyCents;
}

/**
 * 移动加权平均的整分分摊：按 qty 比例向下取整，余分保留在剩余库存；
 * 取尽时结转全部剩余成本，保证成本不凭空产生/消失。
 */
export function calculateCostOutCents(
  totalCostCents: MoneyCents,
  quantity: number,
  takeQuantity: number,
): MoneyCents {
  assertMoneyCents(totalCostCents, "库存成本");
  requirePositiveInteger(quantity, "库存数量");
  requireNonNegativeInteger(takeQuantity, "出库数量");
  if (takeQuantity > quantity) {
    throw new EconomyError("INSUFFICIENT_STOCK", "出库数量超过库存数量。");
  }
  if (takeQuantity === 0) {
    return 0;
  }
  if (takeQuantity === quantity) {
    return totalCostCents;
  }
  const result = (BigInt(totalCostCents) * BigInt(takeQuantity)) / BigInt(quantity);
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new EconomyError("MONEY_OVERFLOW", "库存成本分摊溢出。");
  }
  return Number(result);
}

export function calculateRemainingCostCents(
  totalCostCents: MoneyCents,
  quantity: number,
  takeQuantity: number,
): MoneyCents {
  return subtractCents(totalCostCents, calculateCostOutCents(totalCostCents, quantity, takeQuantity));
}
