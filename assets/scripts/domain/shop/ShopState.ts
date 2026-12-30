import type { MoneyCents } from "../economy/Money";
import type { LedgerEntry } from "../economy/Ledger";
import type { InventoryContainerKind, InventoryRecord } from "../inventory/InventoryRecord";
import type { SaleOrder } from "./SaleOrder";
import type { GameTime } from "../time/GameTime";

export const ECONOMY_SNAPSHOT_SCHEMA_VERSION = 1 as const;
export const FOOD_ECONOMY_SNAPSHOT_SCHEMA_VERSION = 2 as const;
export const EQUIPMENT_ECONOMY_SNAPSHOT_SCHEMA_VERSION=3 as const;

export interface RetailPriceState {
  readonly itemId: string;
  readonly priceCents: MoneyCents;
}

export interface InventoryContainerState {
  readonly containerId: string;
  readonly kind: InventoryContainerKind;
  readonly records: readonly InventoryRecord[];
}

export interface PurchaseTransactionRecord {
  readonly transactionId: string;
  readonly type: "purchase";
  readonly fingerprint: string;
  readonly totalCostCents: MoneyCents;
}

export interface SaleTransactionRecord {
  readonly transactionId: string;
  readonly type: "sale";
  readonly fingerprint: string;
  readonly orderId: string;
  readonly revenueCents: MoneyCents;
  readonly costOfGoodsSoldCents: MoneyCents;
}

export interface TransferTransactionRecord {
  readonly transactionId: string;
  readonly type: "transfer";
  readonly fingerprint: string;
  readonly itemId: string;
  readonly fromContainerId: string;
  readonly toContainerId: string;
  readonly quantity: number;
  readonly costCents: MoneyCents;
}

export type OperatingExpenseCategory = "wage" | "rent";
export interface ExpenseTransactionRecord {
  readonly transactionId: string;
  readonly type: "expense";
  readonly fingerprint: string;
  readonly expenseId: string;
  readonly category: OperatingExpenseCategory;
  readonly amountCents: MoneyCents;
}
export interface PayOperatingExpenseCommand {
  readonly expenseId: string;
  readonly shopId: string;
  readonly category: OperatingExpenseCategory;
  readonly amountCents: MoneyCents;
}
export interface PayOperatingExpenseResult {
  readonly transactionId: string;
  readonly expenseId: string;
  readonly amountCents: MoneyCents;
  readonly idempotent: boolean;
}
export interface UpgradeTransactionRecord {
  readonly transactionId: string;
  readonly type: "upgrade";
  readonly fingerprint: string;
  readonly upgradeId: string;
  readonly fromLevel: number;
  readonly toLevel: number;
  readonly costCents: MoneyCents;
}
export interface UpgradeShopCommand { readonly upgradeId: string; readonly shopId: string; }
export interface UpgradeShopResult {
  readonly transactionId: string; readonly upgradeId: string; readonly fromLevel: number; readonly toLevel: number;
  readonly costCents: MoneyCents; readonly idempotent: boolean;
}

/** TASK-025：一次确认提交的布局费用（货架换型/扩建等，分）。 */
export interface StoreLayoutFeeItem {
  readonly targetId: string;
  readonly amountCents: MoneyCents;
}
export interface StoreLayoutShelfSpecInput {
  readonly containerId: string;
  readonly baseCapacity: number;
  /** null = 不限制品类（024 默认三架保持原权限）。 */
  readonly allowedCategoryIds: readonly string[] | null;
}
export interface StoreLayoutSettlementCommand {
  readonly shopId: string;
  readonly fees: readonly StoreLayoutFeeItem[];
  readonly shelfSpecs: readonly StoreLayoutShelfSpecInput[];
}
export interface StoreLayoutSettlementResult {
  /** 无费用时为 null；有费用时是该次确认的唯一账本交易 id。 */
  readonly transactionId: string | null;
  readonly feeCents: MoneyCents;
  readonly targetIds: readonly string[];
  readonly idempotent: boolean;
}
export interface StoreLayoutTransactionRecord {
  readonly transactionId: string;
  readonly type: "layout";
  readonly fingerprint: string;
  readonly amountCents: MoneyCents;
  readonly targetIds: readonly string[];
}

export interface FoodPreparationCommand {
  readonly orderId: string;
  readonly recipeId: string;
  readonly customerId: string;
  readonly containerId: string;
}
export interface FoodPreparationTransactionRecord extends FoodPreparationCommand {
  readonly transactionId: string;
  readonly type: "food_prepare";
  readonly fingerprint: string;
  readonly outputItemId: string;
  readonly unitPriceCents: MoneyCents;
  readonly costCents: MoneyCents;
  readonly ingredients: readonly { readonly itemId: string; readonly quantity: number; readonly costCents: MoneyCents }[];
  readonly gameTime: GameTime;
}
export interface FoodReadyTransactionRecord {
  readonly transactionId: string;
  readonly type: "food_ready";
  readonly fingerprint: string;
  readonly orderId: string;
  readonly gameTime: GameTime;
}
export interface FoodWasteTransactionRecord {
  readonly transactionId: string;
  readonly type: "food_waste";
  readonly fingerprint: string;
  readonly orderId: string;
  readonly costCents: MoneyCents;
}
export type FoodPreparationStatus = "cooking" | "ready" | "sold" | "cancelled";
export interface FoodPreparationView {
  readonly preparation: FoodPreparationTransactionRecord;
  readonly status: FoodPreparationStatus;
  readonly order: SaleOrder | null;
  readonly wasteCostCents: MoneyCents;
}

export interface PurchaseCheckoutDeviceCommand {readonly purchaseId:string;readonly shopId:string;readonly equipmentId:string;readonly slotId:string;}
export interface InstalledCheckoutDevice {readonly instanceId:string;readonly equipmentId:string;readonly slotId:string;readonly purchaseTransactionId:string;}
export interface EquipmentPurchaseTransactionRecord extends PurchaseCheckoutDeviceCommand {
 readonly transactionId:string;readonly type:"equipment_purchase";readonly fingerprint:string;readonly instanceId:string;readonly amountCents:MoneyCents;readonly gameTime:GameTime;
}
export interface PurchaseCheckoutDeviceResult extends InstalledCheckoutDevice {readonly amountCents:MoneyCents;readonly idempotent:boolean;}
export type EconomyTransactionRecord =
  | PurchaseTransactionRecord
  | SaleTransactionRecord
  | TransferTransactionRecord
  | ExpenseTransactionRecord
  | UpgradeTransactionRecord
  | StoreLayoutTransactionRecord
  | EquipmentPurchaseTransactionRecord
  | FoodPreparationTransactionRecord
  | FoodReadyTransactionRecord
  | FoodWasteTransactionRecord;

/** 独立经营快照 v1；完整存档/跨系统整合留给 TASK-012。 */
export interface EconomySnapshot {
  readonly schemaVersion: 1 | 2 | 3;
  readonly shopId: string;
  readonly shopLevel: number;
  readonly equipmentIds: readonly string[];
  readonly installedCheckoutDevices?:readonly InstalledCheckoutDevice[];
  readonly walletBalanceCents: MoneyCents;
  readonly retailPrices: readonly RetailPriceState[];
  readonly containers: readonly InventoryContainerState[];
  readonly orders: readonly SaleOrder[];
  readonly ledger: readonly LedgerEntry[];
  readonly transactions: readonly EconomyTransactionRecord[];
}

export interface DailyOperatingSummary {
  readonly shopId: string;
  readonly dayIndex: number;
  readonly purchaseSpendingCents: MoneyCents;
  readonly salesRevenueCents: MoneyCents;
  readonly costOfGoodsSoldCents: MoneyCents;
  /** 销售额 − 销售商品成本；本任务不包含工资/租金/水电，不称为净利润。 */
  readonly grossProfitCents: MoneyCents;
  /** 当日通过正式费用事务支付的工资/房租合计。 */
  readonly operatingExpenseCents: MoneyCents;
  /** 毛利润 − 经营费用；仅作为当前经营净收益口径，不含未付账单或税费。 */
  readonly netProfitCents: MoneyCents;
  /** v2 热食实际损耗（非现金流，已扣原料成本），不计销售成本。 */
  readonly foodWasteCents?: MoneyCents;
  readonly equipmentCapitalSpendingCents?:MoneyCents;
  /** 当日钱包现金净变化 = 销售收款 − 采购支出；销售成本不是第二笔现金流出。 */
  readonly netCashChangeCents: MoneyCents;
  /** 查询时点当前剩余库存价值（非历史估值）。 */
  readonly remainingInventoryValueCents: MoneyCents;
}

export interface PurchaseStockLineCommand {
  readonly itemId: string;
  readonly quantity: number;
}

export interface PurchaseStockCommand {
  readonly purchaseId: string;
  readonly shopId: string;
  readonly supplierId: string;
  readonly lines: readonly PurchaseStockLineCommand[];
}

export interface PurchaseStockResult {
  readonly transactionId: string;
  readonly totalCostCents: MoneyCents;
  readonly idempotent: boolean;
}

export interface TransferStockCommand {
  readonly transferId: string;
  readonly shopId: string;
  readonly itemId: string;
  readonly fromContainerId: string;
  readonly toContainerId: string;
  readonly quantity: number;
}

export interface TransferStockResult {
  readonly transactionId: string;
  readonly itemId: string;
  readonly fromContainerId: string;
  readonly toContainerId: string;
  readonly quantity: number;
  readonly costCents: MoneyCents;
  readonly idempotent: boolean;
}

export interface SetRetailPriceCommand {
  readonly shopId: string;
  readonly itemId: string;
  readonly priceCents: number;
}

export interface SetRetailPriceResult {
  readonly shopId: string;
  readonly itemId: string;
  readonly previousPriceCents: MoneyCents;
  readonly priceCents: MoneyCents;
}

export interface ReserveSaleOrderLineCommand {
  readonly itemId: string;
  readonly containerId: string;
  readonly quantity: number;
  /**
   * TASK-011D/012E：可选锁定单价（分）。由顾客定价适配器按“基础零售价 → 店内区域装饰修正 → 上下限裁剪”
   * 计算后传入；未提供时沿用 ShopEconomy.getRetailPrice(itemId)（旧调用/旧测试语义不变）。
   */
  readonly unitPriceCents?: number;
}

export interface ReserveSaleOrderCommand {
  readonly orderId: string;
  readonly shopId: string;
  readonly customerId: string;
  readonly lines: readonly ReserveSaleOrderLineCommand[];
}

export interface ReserveSaleOrderResult {
  readonly orderId: string;
  readonly status: "reserved";
  readonly totalCents: MoneyCents;
}

export interface BeginServingOrderCommand {
  readonly orderId: string;
}

export interface BeginServingOrderResult {
  readonly orderId: string;
  readonly status: "serving";
  readonly idempotent: boolean;
}

export interface CancelSaleOrderCommand {
  readonly orderId: string;
  readonly gameTime?: GameTime;
}

export interface CancelSaleOrderResult {
  readonly orderId: string;
  readonly status: "cancelled";
  readonly idempotent: boolean;
}

export interface CheckoutOrderCommand {
  readonly orderId: string;
}

export interface CheckoutOrderResult {
  readonly transactionId: string;
  readonly orderId: string;
  readonly revenueCents: MoneyCents;
  readonly costOfGoodsSoldCents: MoneyCents;
  readonly idempotent: boolean;
}
