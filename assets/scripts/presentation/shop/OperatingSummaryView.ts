import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { formatYuan } from "../ui/MoneyFormat";

export interface OperatingSummaryRow {
  readonly label: string;
  readonly value: string;
}

/** 纯展示：所有数值来自当前唯一 ShopEconomy，不复制经营计算逻辑。 */
export function buildOperatingSummaryRows(economy: ShopEconomy, dayIndex: number): readonly OperatingSummaryRow[] {
  const summary = economy.getDailySummary(dayIndex);
  return [
    { label: "当前资金", value: formatYuan(economy.getWalletBalanceCents()) },
    { label: "仓库库存", value: `${economy.getWarehouseTotalQuantity()} 件` },
    { label: "货架库存", value: `${economy.getTotalShelfQuantity()} 件` },
    { label: "当日采购支出", value: formatYuan(summary.purchaseSpendingCents) },
    { label: "当日营业额", value: formatYuan(summary.salesRevenueCents) },
    { label: "当日销售成本", value: formatYuan(summary.costOfGoodsSoldCents) },
    { label: "当日毛利润", value: formatYuan(summary.grossProfitCents) },
    { label: "当前库存价值", value: formatYuan(summary.remainingInventoryValueCents) },
  ];
}
