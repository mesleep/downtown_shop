import {isFlexibleBackroom} from "../layout/FlexibleBackroomProfile";
import {isControlledBackroomRest,REST_INSTALL_TARGET,REST_INSTALL_PRICE} from "../layout/BackroomRestControlledProfile";
import {getCheckoutDeviceSlotId} from "./CheckoutDeviceCatalog";
import type { GameConfigRegistry } from "../config/ConfigRegistry";
import type { ShopDefinition } from "../config/ConfigTypes";
import { getFoodRecipe, hasPreparedFoodConfig, isFoodIngredient, isPreparedMeal, PREPARED_FOOD_CATEGORY, validatePreparedFoodConfig } from "../prepared-food/PreparedFoodCatalog";
import {
  EconomyError,
  isNonNegativeSafeInteger,
  isPositiveSafeInteger,
  requireNonEmptyString,
  requirePositiveInteger,
} from "../economy/EconomyError";
import { Ledger, type LedgerEntry } from "../economy/Ledger";
import {
  addCents,
  assertPositivePriceCents,
  isValidMoneyCents,
  isValidSignedCents,
  multiplyCents,
  negateCents,
  subtractCents,
  sumCents,
  type MoneyCents,
} from "../economy/Money";
import { Wallet } from "../economy/Wallet";
import { InventoryContainer } from "../inventory/InventoryContainer";
import type { InventoryContainerKind, InventoryRecord } from "../inventory/InventoryRecord";
import { copyGameTime, type GameTime } from "../time/GameTime";
import {
  copySaleOrder,
  freezeSaleOrder,
  type SaleOrder,
  type SaleOrderLine,
  type SaleOrderStatus,
} from "./SaleOrder";
import {
  ECONOMY_SNAPSHOT_SCHEMA_VERSION, FOOD_ECONOMY_SNAPSHOT_SCHEMA_VERSION,EQUIPMENT_ECONOMY_SNAPSHOT_SCHEMA_VERSION,
  type PurchaseCheckoutDeviceCommand,type PurchaseCheckoutDeviceResult,type InstalledCheckoutDevice,type EquipmentPurchaseTransactionRecord,
  type FoodPreparationCommand, type FoodPreparationTransactionRecord, type FoodPreparationView, type FoodReadyTransactionRecord, type FoodWasteTransactionRecord,
  type BeginServingOrderCommand,
  type BeginServingOrderResult,
  type CancelSaleOrderCommand,
  type CancelSaleOrderResult,
  type CheckoutOrderCommand,
  type CheckoutOrderResult,
  type DailyOperatingSummary,
  type EconomySnapshot,
  type EconomyTransactionRecord,
  type OperatingExpenseCategory,
  type PayOperatingExpenseCommand,
  type PayOperatingExpenseResult,
  type PurchaseStockCommand,
  type PurchaseStockResult,
  type ReserveSaleOrderCommand,
  type ReserveSaleOrderResult,
  type RetailPriceState,
  type SetRetailPriceCommand,
  type SetRetailPriceResult,
  type TransferStockCommand,
  type TransferStockResult,
  type UpgradeShopCommand,
  type UpgradeShopResult,
} from "./ShopState";
import { capacityBonusesAtLevel } from "./GrowthRules";
import { resolveStoreShelfSpecs, type StoreShelfSpec } from "../layout/StoreShelfSpecs";
import type {
  StoreLayoutShelfSpecInput,
  StoreLayoutSettlementCommand,
  StoreLayoutSettlementResult,
} from "./ShopState";

interface DraftState {
  readonly wallet: Wallet;
  readonly ledger: Ledger;
  readonly containers: Map<string, InventoryContainer>;
  readonly orders: Map<string, SaleOrder>;
  readonly retailPrices: Map<string, MoneyCents>;
  readonly transactions: Map<string, EconomyTransactionRecord>;
  /** TASK-025：各货架容器当前品类限制（null = 沿用 024 宽松权限）。 */
  readonly shelfCategoryAllowances: Map<string, readonly string[] | null>;
  shopLevel: number;
  equipmentIds: string[];
}
export interface UpgradeQuote {
  readonly currentLevel: number; readonly currentName: string; readonly nextLevel: number | null; readonly nextName: string | null;
  readonly costCents: number | null; readonly requiredCompletedSales: number | null; readonly completedSales: number;
  readonly eligible: boolean; readonly reasons: readonly string[]; readonly unlocksEquipmentIds: readonly string[];
}

const SALE_STATUSES: readonly SaleOrderStatus[] = ["reserved", "serving", "completed", "cancelled"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function snapshotFail(message: string): never {
  throw new EconomyError("INVALID_ECONOMY_SNAPSHOT", `经营快照无效：${message}`);
}

function readSnapshotString(record: Record<string, unknown>, field: string, label: string): string {
  const value = record[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    snapshotFail(`${label}.${field} 必须是非空字符串。`);
  }
  return value;
}

function readSnapshotArray(record: Record<string, unknown>, field: string, label: string): readonly unknown[] {
  const value = record[field];
  if (!Array.isArray(value)) {
    snapshotFail(`${label}.${field} 必须是数组。`);
  }
  return value;
}

function readSnapshotRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    snapshotFail(`${label} 必须是对象。`);
  }
  return value;
}

function requireExactFoodFields(record: Record<string, unknown>, fields: readonly string[], path: string): void {
  if (Object.keys(record).length !== fields.length || fields.some(field => !Object.prototype.hasOwnProperty.call(record, field))) snapshotFail("food record fields: " + path);
}
function foodPrepareFingerprint(command: FoodPreparationCommand): string {
  return JSON.stringify(["food_prepare", command.orderId, command.recipeId, command.customerId, command.containerId]);
}
function compareFoodTime(a: GameTime, b: GameTime): number { return a.dayIndex - b.dayIndex || a.minuteOfDay - b.minuteOfDay; }

/**
 * 单门店经营聚合。所有命令先在克隆的临时状态上完整执行，只有全部成功才一次性提交；
 * 任何抛错都不会修改钱包、库存、订单、账本或幂等记录。
 */
export class ShopEconomy {
  private deviceInstallationGuard?: (command:PurchaseCheckoutDeviceCommand,gameTime:GameTime)=>boolean;
  public bindCheckoutDeviceInstallationGuard(guard:(command:PurchaseCheckoutDeviceCommand,gameTime:GameTime)=>boolean):void{if(this.deviceInstallationGuard)throw Error("DEVICE_INSTALLATION_GUARD_ALREADY_BOUND");this.deviceInstallationGuard=guard;}
  private physicalTransferGuard?: (command:TransferStockCommand)=>boolean;
  /** Optional runtime-only physical work capability; old economy modes have no gate. */
  public setPhysicalTransferGuard(guard:(command:TransferStockCommand)=>boolean):void{
    if(this.physicalTransferGuard)throw Error("PHYSICAL_TRANSFER_GUARD_ALREADY_BOUND");
    this.physicalTransferGuard=guard;
  }
  private wallet: Wallet;
  private ledger: Ledger;
  private containers: Map<string, InventoryContainer>;
  private orders: Map<string, SaleOrder>;
  private retailPrices: Map<string, MoneyCents>;
  private transactions: Map<string, EconomyTransactionRecord>;
  private shelfCategoryAllowances: Map<string, readonly string[] | null>;

  private constructor(
    private readonly config: GameConfigRegistry,
    public readonly shopId: string,
    private shopLevel: number,
    private equipmentIds: string[],
    wallet: Wallet,
    ledger: Ledger,
    containers: Map<string, InventoryContainer>,
    orders: Map<string, SaleOrder>,
    retailPrices: Map<string, MoneyCents>,
    transactions: Map<string, EconomyTransactionRecord>,
    shelfCategoryAllowances: Map<string, readonly string[] | null>,
  ) {
    this.wallet = wallet;
    this.ledger = ledger;
    this.containers = containers;
    this.orders = orders;
    this.retailPrices = retailPrices;
    this.transactions = transactions;
    this.shelfCategoryAllowances = shelfCategoryAllowances;
  }

  public static createNew(config: GameConfigRegistry, shopId?: string, shelfSpecs?: readonly StoreShelfSpec[]): ShopEconomy {
    if (hasPreparedFoodConfig(config)) validatePreparedFoodConfig(config);
    const shop = shopId === undefined ? config.getPrimaryShop() : config.getShop(shopId);
    const wallet = new Wallet(config.getBalance().initialFundsCents);
    const containers = new Map<string, InventoryContainer>();
    containers.set(
      shop.warehouseContainerId,
      new InventoryContainer(shop.warehouseContainerId, "warehouse", shop.warehouseCapacity),
    );
    const defaultSpecs = shelfSpecs ?? resolveStoreShelfSpecs(config.getStoreLayout().defaultLayout, config.getStoreLayout());
    const specByContainer = new Map(defaultSpecs.map((spec) => [spec.containerId, spec] as const));
    const shelfCategoryAllowances = new Map<string, readonly string[] | null>();
    for (const shelfId of shop.shelfContainerIds) {
      const spec = specByContainer.get(shelfId);
      containers.set(shelfId, new InventoryContainer(shelfId, "shelf", spec?.baseCapacity ?? shop.shelfCapacity));
      shelfCategoryAllowances.set(shelfId, spec?.allowedCategoryIds ?? null);
    }
    const prices = new Map<string, MoneyCents>();
    for (const item of config.getItems()) {
      prices.set(item.id, item.referenceRetailPriceCents);
    }
    return new ShopEconomy(
      config,
      shop.id,
      shop.level,
      [...shop.initialEquipmentIds],
      wallet,
      new Ledger(),
      containers,
      new Map<string, SaleOrder>(),
      prices,
      new Map<string, EconomyTransactionRecord>(),
      shelfCategoryAllowances,
    );
  }

  private get shop(): ShopDefinition {
    return this.config.getShop(this.shopId);
  }

  private cloneDraft(): DraftState {
    // 不用展开语法遍历 Map：微信构建的 Babel 转换可能把 Map 当成单个数组元素，
    // 导致运行时 cloneDraft 读 undefined。显式 forEach/Array.from 在各平台一致。
    const containers = new Map<string, InventoryContainer>();
    this.containers.forEach((container, id) => containers.set(id, container.clone()));
    const orders = new Map<string, SaleOrder>();
    this.orders.forEach((order, id) => orders.set(id, freezeSaleOrder(copySaleOrder(order))));
    const transactions = new Map<string, EconomyTransactionRecord>();
    this.transactions.forEach((record, id) => transactions.set(id, Object.freeze({ ...record })));
    const shelfCategoryAllowances = new Map<string, readonly string[] | null>();
    this.shelfCategoryAllowances.forEach((allowed, id) => shelfCategoryAllowances.set(id, allowed === null ? null : Object.freeze([...allowed])));
    return {
      wallet: this.wallet.clone(),
      ledger: this.ledger.clone(),
      containers,
      orders,
      retailPrices: new Map(this.retailPrices),
      transactions,
      shelfCategoryAllowances,
      shopLevel: this.shopLevel,
      equipmentIds: [...this.equipmentIds],
    };
  }

  private transact<T>(mutator: (draft: DraftState) => T): T {
    const draft = this.cloneDraft();
    const result = mutator(draft);
    this.wallet = draft.wallet;
    this.ledger = draft.ledger;
    this.containers = draft.containers;
    this.orders = draft.orders;
    this.retailPrices = draft.retailPrices;
    this.transactions = draft.transactions;
    this.shopLevel = draft.shopLevel;
    this.equipmentIds = draft.equipmentIds;
    this.shelfCategoryAllowances = draft.shelfCategoryAllowances;
    return result;
  }

  private requireShop(shopId: string): void {
    if (shopId !== this.shopId) {
      throw new EconomyError("SHOP_NOT_FOUND", `当前经营聚合没有门店 ${shopId}。`);
    }
  }

  private requireItem(itemId: string) {
    try {
      return this.config.getItem(itemId);
    } catch {
      throw new EconomyError("UNKNOWN_ITEM", `商品不存在：${itemId}。`);
    }
  }

  private requireContainer(draft: DraftState, containerId: string): InventoryContainer {
    const container = draft.containers.get(containerId);
    if (container === undefined) {
      throw new EconomyError("UNKNOWN_CONTAINER", `库存容器不存在：${containerId}。`);
    }
    return container;
  }

  private validateGameTime(gameTime: GameTime): GameTime {
    if (
      !isRecord(gameTime) ||
      !isNonNegativeSafeInteger(gameTime.dayIndex) ||
      !isNonNegativeSafeInteger(gameTime.minuteOfDay) ||
      gameTime.minuteOfDay >= this.config.getBalance().calendar.minutesPerDay
    ) {
      throw new EconomyError("INVALID_GAME_TIME", "交易游戏时间不合法。");
    }
    return copyGameTime(gameTime);
  }

  public getWalletBalanceCents(): MoneyCents {
    return this.wallet.getBalanceCents();
  }

  public getShopLevel(): number {
    return this.shopLevel;
  }

  public getEquipmentIds(): readonly string[] {
    return Object.freeze([...this.equipmentIds]);
  }
  public getContainerCapacity(containerId: string): number {
    const container = this.containers.get(containerId);
    if (container === undefined) throw new EconomyError("CONTAINER_NOT_FOUND", `库存容器不存在：${containerId}。`);
    return container.getCapacity();
  }

  /** TASK-025：当前货架品类限制（null = 不限制，024 默认三架）。 */
  public getShelfAllowedCategoryIds(containerId: string): readonly string[] | null {
    return this.shelfCategoryAllowances.get(containerId) ?? null;
  }

  /** 上架/自动补货统一入口：该货架规格是否接受该商品。 */
  public isShelfItemAllowed(containerId: string, itemId: string): boolean {
    const allowed = this.shelfCategoryAllowances.get(containerId);
    try {
      const item = this.config.getItem(itemId);
      if (isFoodIngredient(item) || isPreparedMeal(item)) return false;
      if (allowed === undefined || allowed === null) return true;
      return allowed.includes(item.categoryId);
    } catch {
      return false;
    }
  }

  public getRetailPrice(itemId: string): MoneyCents {
    this.requireItem(itemId);
    const price = this.retailPrices.get(itemId);
    if (price === undefined) {
      throw new EconomyError("PRICE_NOT_FOUND", `商品 ${itemId} 没有实际零售价。`);
    }
    return price;
  }

  public getRetailPrices(): readonly RetailPriceState[] {
    return Object.freeze(
      this.config.getItems().map((item) => Object.freeze({ itemId: item.id, priceCents: this.getRetailPrice(item.id) })),
    );
  }

  public getInventoryRecord(containerId: string, itemId: string): InventoryRecord | null {
    const container = this.containers.get(containerId);
    if (container === undefined) {
      throw new EconomyError("UNKNOWN_CONTAINER", `库存容器不存在：${containerId}。`);
    }
    return container.getRecord(itemId);
  }

  public getContainerRecords(containerId: string): readonly InventoryRecord[] {
    const container = this.containers.get(containerId);
    if (container === undefined) {
      throw new EconomyError("UNKNOWN_CONTAINER", `库存容器不存在：${containerId}。`);
    }
    return container.getRecords();
  }

  public getWarehouseTotalQuantity(): number {
    const warehouse = this.containers.get(this.shop.warehouseContainerId);
    if (warehouse === undefined) {
      throw new EconomyError("INVENTORY_INVARIANT", "缺少门店仓库容器。");
    }
    return warehouse.getTotalQuantity();
  }

  public getTotalShelfQuantity(): number {
    let total = 0;
    for (const shelfId of this.shop.shelfContainerIds) {
      const shelf = this.containers.get(shelfId);
      if (shelf === undefined) {
        throw new EconomyError("INVENTORY_INVARIANT", `缺少门店货架容器 ${shelfId}。`);
      }
      total += shelf.getTotalQuantity();
      if (!Number.isSafeInteger(total)) {
        throw new EconomyError("QUANTITY_OVERFLOW", "货架库存数量合计溢出。");
      }
    }
    return total;
  }

  public getTotalInventoryQuantity(): number {
    let total = 0;
    for (const container of this.containers.values()) {
      total += container.getTotalQuantity();
      if (!Number.isSafeInteger(total)) {
        throw new EconomyError("QUANTITY_OVERFLOW", "库存数量合计溢出。");
      }
    }
    return total;
  }

  public getInventoryValueCents(): MoneyCents {
    let total: MoneyCents = 0;
    for (const container of this.containers.values()) {
      total = addCents(total, container.getTotalCostCents());
    }
    // The ingredients consumed at commencement remain work-in-progress value until
    // actual output is added to the cabinet or the cost is written off.
    for (const record of this.transactions.values()) {
      if (record.type === "food_prepare" && !this.transactions.has(`food_ready:${record.orderId}`) && !this.transactions.has(`food_waste:${record.orderId}`)) {
        total = addCents(total, record.costCents);
      }
    }
    return total;
  }

  public getOrder(orderId: string): SaleOrder | null {
    const order = this.orders.get(orderId);
    return order === undefined ? null : freezeSaleOrder(copySaleOrder(order));
  }

  public getInstalledCheckoutDevices():readonly InstalledCheckoutDevice[]{
    return Array.from(this.transactions.values()).flatMap(row=>row.type==="equipment_purchase"?[{instanceId:row.instanceId,equipmentId:row.equipmentId,slotId:row.slotId,purchaseTransactionId:row.transactionId}]:[]);
  }
  public isEquipmentGrowthMode():boolean{return this.config.getEquipmentGrowthCatalog()!==undefined;}
  public isCheckoutDeviceInstalled(equipmentId:string):boolean{return this.getInstalledCheckoutDevices().some(d=>d.equipmentId===equipmentId);}
  public purchaseCheckoutDevice(command:PurchaseCheckoutDeviceCommand,gameTime:GameTime):PurchaseCheckoutDeviceResult{
    const catalog=this.config.getEquipmentGrowthCatalog();
    if(!catalog)throw new EconomyError("INVALID_TRANSFER","本版本不支持独立设备。");
    const purchaseId=requireNonEmptyString(command.purchaseId,"purchaseId"),shopId=requireNonEmptyString(command.shopId,"shopId");
    this.requireShop(shopId);
    const slotId=getCheckoutDeviceSlotId(this.config),device=catalog.checkoutDevice;
    if(!slotId||command.slotId!==slotId||command.equipmentId!==device.equipmentId)throw new EconomyError("INVALID_TRANSFER","设备或柜台槽位不合法。");
    const transactionId="equipment_purchase:"+purchaseId,instanceId=shopId+":"+slotId+":"+device.equipmentId;
    const fingerprint=JSON.stringify([catalog.revision,shopId,device.equipmentId,slotId,device.priceCents,purchaseId]);
    const result=(idempotent:boolean):PurchaseCheckoutDeviceResult=>({instanceId,equipmentId:device.equipmentId,slotId,purchaseTransactionId:transactionId,amountCents:device.priceCents,idempotent});
    const previous=this.transactions.get(transactionId);
    if(previous){if(previous.type!=="equipment_purchase"||previous.fingerprint!==fingerprint)throw new EconomyError("IDEMPOTENCY_CONFLICT","设备购买编号已使用。");return result(true);}
    if(this.getInstalledCheckoutDevices().length||this.equipmentIds.includes(device.equipmentId))throw new EconomyError("INVALID_TRANSFER","槽位已安装设备。");
    if(this.wallet.getBalanceCents()<device.priceCents)throw new EconomyError("INSUFFICIENT_FUNDS","购买设备资金不足。");
    const ledgerTime=this.validateGameTime(gameTime);
    if(this.deviceInstallationGuard?.(command,ledgerTime)!==true)throw new EconomyError("INVALID_TRANSFER","请在合法柜台空闲且安全交接完成后购买。");
    return this.transact(draft=>{
      draft.wallet.debit(device.priceCents);draft.equipmentIds.push(device.equipmentId);
      draft.transactions.set(transactionId,Object.freeze({transactionId,type:"equipment_purchase",fingerprint,purchaseId,shopId,equipmentId:device.equipmentId,slotId,instanceId,amountCents:device.priceCents,gameTime:ledgerTime}));
      draft.ledger.append({entryId:"entry:"+transactionId,transactionId,shopId,gameTime:ledgerTime,type:"equipment_purchase",cashDeltaCents:negateCents(device.priceCents),revenueCents:0,costOfGoodsSoldCents:0,operatingExpenseCents:0});
      return result(false);
    });
  }
  public getOrders(): readonly SaleOrder[] {
    return Object.freeze(Array.from(this.orders.values(), (order) => freezeSaleOrder(copySaleOrder(order))));
  }

  public getCompletedSales(): number { return this.ledger.getSaleCount(); }

  public getLedgerEntries(): readonly LedgerEntry[] {
    return this.ledger.getEntries();
  }

  public getDailySummary(dayIndex: number): DailyOperatingSummary {
    if (!isNonNegativeSafeInteger(dayIndex)) {
      throw new EconomyError("INVALID_DAY_INDEX", "经营日索引必须是非负安全整数。");
    }
    let purchaseSpendingCents: MoneyCents = 0;
    let salesRevenueCents: MoneyCents = 0;
    let costOfGoodsSoldCents: MoneyCents = 0;
    let operatingExpenseCents: MoneyCents = 0;
    let netCashChangeCents: MoneyCents = 0;
    let foodWasteCents: MoneyCents = 0;
    let equipmentCapitalSpendingCents:MoneyCents=0;
    for (const entry of this.ledger.getEntries()) {
      if (entry.gameTime.dayIndex !== dayIndex) continue;
      netCashChangeCents = addCents(netCashChangeCents, entry.cashDeltaCents);
      if (entry.type === "purchase") {
        purchaseSpendingCents = addCents(purchaseSpendingCents, negateCents(entry.cashDeltaCents));
      } else if(entry.type==="equipment_purchase"){equipmentCapitalSpendingCents=addCents(equipmentCapitalSpendingCents,negateCents(entry.cashDeltaCents));
      } else if (entry.type === "expense") {
        operatingExpenseCents = addCents(operatingExpenseCents, entry.operatingExpenseCents);
      } else if (entry.type === "food_waste") {
        foodWasteCents = addCents(foodWasteCents, entry.costOfGoodsSoldCents);
      } else {
        salesRevenueCents = addCents(salesRevenueCents, entry.revenueCents);
        costOfGoodsSoldCents = addCents(costOfGoodsSoldCents, entry.costOfGoodsSoldCents);
      }
    }
    return Object.freeze({
      shopId: this.shopId,
      dayIndex,
      purchaseSpendingCents,
      salesRevenueCents,
      costOfGoodsSoldCents,
      grossProfitCents: subtractCents(salesRevenueCents, costOfGoodsSoldCents),
      operatingExpenseCents,
      netProfitCents: subtractCents(subtractCents(subtractCents(salesRevenueCents, costOfGoodsSoldCents), operatingExpenseCents), foodWasteCents),
      ...(hasPreparedFoodConfig(this.config) ? { foodWasteCents } : {}),
      ...(this.config.getEquipmentGrowthCatalog()?{equipmentCapitalSpendingCents}:{}),
      netCashChangeCents,
      remainingInventoryValueCents: this.getInventoryValueCents(),
    });
  }

  /**
   * TASK-008A 受校验的经营费用事务：工资/房租等经此原子扣款并写 expense 账本；
   * 同一 expenseId+参数幂等，余额不足整笔拒绝，钱包永不为负。
   */
  public payOperatingExpense(command: PayOperatingExpenseCommand, gameTime: GameTime): PayOperatingExpenseResult {
    const expenseId = requireNonEmptyString(command.expenseId, "expenseId");
    const shopId = requireNonEmptyString(command.shopId, "shopId");
    if (shopId !== this.shopId) throw new EconomyError("SHOP_MISMATCH", "费用门店与当前经营门店不一致。");
    const categories: readonly OperatingExpenseCategory[] = ["wage", "rent"];
    if (!categories.includes(command.category)) throw new EconomyError("INVALID_EXPENSE_CATEGORY", "费用类别必须为 wage 或 rent。");
    const amountCents = requirePositiveInteger(command.amountCents, "费用金额");
    const transactionId = `expense:${expenseId}`;
    const fingerprint = JSON.stringify(["expense", expenseId, shopId, command.category, amountCents]);
    const existing = this.transactions.get(transactionId);
    if (existing !== undefined) {
      if (existing.type !== "expense" || existing.fingerprint !== fingerprint) {
        throw new EconomyError("IDEMPOTENCY_CONFLICT", `费用交易 ${transactionId} 已用于不同参数。`);
      }
      return { transactionId, expenseId, amountCents: existing.amountCents, idempotent: true };
    }
    if (amountCents > this.wallet.getBalanceCents()) {
      throw new EconomyError("INSUFFICIENT_FUNDS", "钱包余额不足以支付该费用。");
    }
    const ledgerTime = this.validateGameTime(gameTime);
    return this.transact((draft) => {
      draft.wallet.debit(amountCents);
      draft.ledger.append({
        entryId: `entry:${transactionId}`, transactionId, shopId, gameTime: ledgerTime, type: "expense",
        cashDeltaCents: negateCents(amountCents), revenueCents: 0, costOfGoodsSoldCents: 0, operatingExpenseCents: amountCents,
      });
      draft.transactions.set(transactionId, Object.freeze({ transactionId, type: "expense", fingerprint, expenseId, category: command.category, amountCents }));
      return { transactionId, expenseId, amountCents, idempotent: false };
    });
  }

  /** TASK-008B 下一等级目标、价格、解锁能力与当前达标情况；只读。 */
  public getUpgradeQuote(): UpgradeQuote {
    const current = this.config.getShopLevel(this.shopLevel);
    const rule = this.config.getGrowthRule(this.shopLevel);
    const completedSales = this.getCompletedSales();
    if (rule === null) return { currentLevel: current.level, currentName: current.name, nextLevel: null, nextName: null,
      costCents: null, requiredCompletedSales: null, completedSales, eligible: false, reasons: ["已达当前版本最高门店等级"], unlocksEquipmentIds: [] };
    const next = this.config.getShopLevel(rule.toLevel);
    const reasons: string[] = [];
    if (completedSales < rule.requiredCompletedSales) reasons.push(`还需完成 ${rule.requiredCompletedSales - completedSales} 笔真实成交`);
    if (this.wallet.getBalanceCents() < rule.upgradeCostCents) reasons.push(`资金不足，还差 ${rule.upgradeCostCents - this.wallet.getBalanceCents()} 分`);
    return { currentLevel: current.level, currentName: current.name, nextLevel: next.level, nextName: next.name,
      costCents: rule.upgradeCostCents, requiredCompletedSales: rule.requiredCompletedSales, completedSales,
      eligible: reasons.length === 0, reasons, unlocksEquipmentIds: [...rule.unlockEquipmentIds] };
  }

  /**
   * TASK-008B 原子升级：校验等级链/成交条件/余额，统一钱包扣费并写 upgrade 账本和幂等记录，
   * 同一事务提升等级、解锁设备、扩充仓库/货架容量；失败不改任何字段，重复请求不重复扣款。
   */
  public upgradeShop(command: UpgradeShopCommand, gameTime: GameTime): UpgradeShopResult {
    const upgradeId = requireNonEmptyString(command.upgradeId, "upgradeId");
    this.requireShop(requireNonEmptyString(command.shopId, "shopId"));
    const transactionId = `upgrade:${upgradeId}`;
    const existing = this.transactions.get(transactionId);
    if (existing !== undefined) {
      if (existing.type !== "upgrade" || existing.upgradeId !== upgradeId) {
        throw new EconomyError("IDEMPOTENCY_CONFLICT", `升级交易 ${transactionId} 已用于不同参数。`);
      }
      return { transactionId, upgradeId, fromLevel: existing.fromLevel, toLevel: existing.toLevel, costCents: existing.costCents, idempotent: true };
    }
    const rule = this.config.getGrowthRule(this.shopLevel);
    const fingerprint = rule === null ? JSON.stringify(["upgrade", upgradeId, this.shopId, this.shopLevel, null, null])
      : JSON.stringify(["upgrade", upgradeId, this.shopId, rule.fromLevel, rule.toLevel, rule.upgradeCostCents]);
    if (rule === null) throw new EconomyError("MAX_SHOP_LEVEL", "已达当前版本最高门店等级。");
    if (this.shopLevel !== rule.fromLevel) throw new EconomyError("INVALID_UPGRADE_LEVEL", "门店等级与升级规则不一致。");
    const completedSales = this.getCompletedSales();
    if (completedSales < rule.requiredCompletedSales) throw new EconomyError("UPGRADE_REQUIREMENTS_NOT_MET", "真实成交笔数尚未达到升级条件。");
    if (this.wallet.getBalanceCents() < rule.upgradeCostCents) throw new EconomyError("INSUFFICIENT_FUNDS", "钱包余额不足以支付升级费用。");
    const ledgerTime = this.validateGameTime(gameTime);
    return this.transact((draft) => {
      draft.wallet.debit(rule.upgradeCostCents);
      draft.ledger.append({
        entryId: `entry:${transactionId}`, transactionId, shopId: this.shopId, gameTime: ledgerTime, type: "upgrade",
        cashDeltaCents: negateCents(rule.upgradeCostCents), revenueCents: 0, costOfGoodsSoldCents: 0, operatingExpenseCents: 0,
      });
      draft.containers.forEach((container, id) => {
        const bonus = container.kind === "warehouse" ? rule.warehouseCapacityBonus : rule.shelfCapacityBonus;
        draft.containers.set(id, InventoryContainer.fromRecords(id, container.kind, container.getCapacity() + bonus, container.getRecords()));
      });
      for (const equipmentId of rule.unlockEquipmentIds) if (!draft.equipmentIds.includes(equipmentId)) draft.equipmentIds.push(equipmentId);
      draft.shopLevel = rule.toLevel;
      draft.transactions.set(transactionId, Object.freeze({ transactionId, type: "upgrade", fingerprint, upgradeId,
        fromLevel: rule.fromLevel, toLevel: rule.toLevel, costCents: rule.upgradeCostCents }));
      return { transactionId, upgradeId, fromLevel: rule.fromLevel, toLevel: rule.toLevel, costCents: rule.upgradeCostCents, idempotent: false };
    });
  }

  /**
   * TASK-025：一次布局确认的经营侧结算——先在草稿里校验全部容量/品类/余额，再一次性
   * 应用新容量、扣换型/扩建费用、写一条 layout 账本与幂等记录。任何失败不改状态。
   */
  private restInstallGuard?: (time:GameTime)=>boolean;
  public bindRestInstallGuard(guard:(time:GameTime)=>boolean):void{if(!isControlledBackroomRest(this.config.getStoreLayout()))throw Error("REST_MODE");this.restInstallGuard=guard;}
  public getRestChairReceipt():string|null{const rows=Array.from(this.transactions.values()).filter(r=>r.type==="layout"&&r.targetIds.includes(REST_INSTALL_TARGET));if(rows.length>1)throw Error("REST_DUPLICATE_INSTALL");return rows[0]?.transactionId??null;}
  public purchaseRestChair(gameTime:GameTime):StoreLayoutSettlementResult{
    if(!isControlledBackroomRest(this.config.getStoreLayout()))throw Error("REST_MODE");const existing=this.getRestChairReceipt();if(existing)return {transactionId:existing,feeCents:REST_INSTALL_PRICE,targetIds:[REST_INSTALL_TARGET],idempotent:true};
    if(!this.restInstallGuard?.(gameTime))throw Error("REST_INSTALL_UNSAFE");return this.settleLayoutInternal({shopId:this.shopId,fees:[{targetId:REST_INSTALL_TARGET,amountCents:REST_INSTALL_PRICE}],shelfSpecs:[]},gameTime);
  }
  private flexibleWarehouseGuard?:(capacity:number,fees:StoreLayoutSettlementCommand["fees"],time:GameTime)=>boolean;
  public bindFlexibleWarehouseGuard(guard:(capacity:number,fees:StoreLayoutSettlementCommand["fees"],time:GameTime)=>boolean):void{
    if(!isFlexibleBackroom(this.config.getStoreLayout())||this.flexibleWarehouseGuard)throw Error("FLEXIBLE_BACKROOM_MODE_REQUIRED");this.flexibleWarehouseGuard=guard;
  }
  public settleFlexibleWarehouse(capacity:number,fees:StoreLayoutSettlementCommand["fees"],time:GameTime):StoreLayoutSettlementResult{
    if(!this.flexibleWarehouseGuard?.(capacity,fees,time))throw Error("FLEXIBLE_WAREHOUSE_UNAUTHORIZED");
    return this.settleLayoutInternal({shopId:this.shopId,fees,shelfSpecs:[]},time,capacity);
  }
  public settleStoreLayout(command:StoreLayoutSettlementCommand,gameTime:GameTime):StoreLayoutSettlementResult{
    if(Array.isArray(command.fees)&&command.fees.some(f=>typeof f?.targetId==="string"&&(f.targetId.startsWith("rest-install:")||f.targetId.startsWith("warehouse-install:"))))throw Error("REST_RESERVED_INSTALL_TARGET");return this.settleLayoutInternal(command,gameTime);
  }
  private settleLayoutInternal(
    command: StoreLayoutSettlementCommand,
    gameTime: GameTime,
    warehouseCapacity?:number,
  ): StoreLayoutSettlementResult {
    const shopId = requireNonEmptyString(command.shopId, "shopId");
    this.requireShop(shopId);
    const ledgerTime = this.validateGameTime(gameTime);
    const warehouseId=this.config.getShop(shopId).warehouseContainerId;
    if(warehouseCapacity!==undefined){
      const warehouse=this.containers.get(warehouseId);
      if(!isFlexibleBackroom(this.config.getStoreLayout())||!isPositiveSafeInteger(warehouseCapacity)||warehouse?.kind!=="warehouse"||warehouse.getTotalQuantity()>warehouseCapacity)throw Error("WAREHOUSE_CAPACITY_EXCEEDED");
    }
    if (!Array.isArray(command.shelfSpecs) || !Array.isArray(command.fees)) {
      throw new EconomyError("INVALID_LAYOUT_SETTLEMENT", "布局结算需要 shelfSpecs 与 fees 数组。");
    }
    const bonus = capacityBonusesAtLevel(this.config.getGrowthRules(), this.shopLevel).shelf;
    const preparedSpecs: { spec: StoreLayoutShelfSpecInput; capacity: number }[] = [];
    const seenContainers = new Set<string>();
    for (const spec of command.shelfSpecs) {
      const containerId = requireNonEmptyString(spec.containerId, "shelfSpecs.containerId");
      if (seenContainers.has(containerId)) throw new EconomyError("INVALID_LAYOUT_SETTLEMENT", `货架规格 ${containerId} 重复。`);
      seenContainers.add(containerId);
      const container = this.containers.get(containerId);
      if (container === undefined || container.kind !== "shelf") {
        throw new EconomyError("INVALID_LAYOUT_SETTLEMENT", `布局结算引用了非货架容器 ${containerId}。`);
      }
      if (!isPositiveSafeInteger(spec.baseCapacity)) {
        throw new EconomyError("INVALID_CAPACITY", `货架 ${containerId} 的基础容量必须是正整数。`);
      }
      let allowed: readonly string[] | null = null;
      if (spec.allowedCategoryIds !== null) {
        const rawAllowed: readonly unknown[] = spec.allowedCategoryIds;
        if (!Array.isArray(rawAllowed) || rawAllowed.length === 0
          || rawAllowed.some((id: unknown) => typeof id !== "string" || id.trim() === "")) {
          throw new EconomyError("INVALID_LAYOUT_SETTLEMENT", `货架 ${containerId} 的品类限制必须是非空字符串数组或 null。`);
        }
        allowed = Array.from(new Set(rawAllowed as readonly string[])).sort();
      }
      const capacity = spec.baseCapacity + bonus;
      if (!isPositiveSafeInteger(capacity)) throw new EconomyError("INVALID_CAPACITY", `货架 ${containerId} 的有效容量非法。`);
      if (container.getTotalQuantity() > capacity) {
        throw new EconomyError(
          "SHELF_CAPACITY_EXCEEDED",
          `该货架现有 ${container.getTotalQuantity()} 件，超过新规格容量 ${capacity} 件；请先下架 ${container.getTotalQuantity() - capacity} 件再确认。`,
        );
      }
      if (allowed !== null) {
        for (const record of container.getRecords()) {
          if (record.quantity <= 0) continue;
          if (!allowed.includes(this.requireItem(record.itemId).categoryId)) {
            throw new EconomyError(
              "SHELF_CATEGORY_RESTRICTED",
              `该货架新规格只收 ${allowed.join(" / ")} 品类，现有 ${record.itemId} 不是该品类；请先下架不符商品再确认。`,
            );
          }
        }
      }
      const inFlightFood = this.getFoodPreparations().filter(p => p.preparation.containerId === containerId && (p.status === "cooking" || p.status === "ready"));
      if (inFlightFood.length > 0 && (allowed === null || !allowed.includes(PREPARED_FOOD_CATEGORY) || container.getTotalQuantity() + inFlightFood.filter(p => p.status === "cooking").length > capacity)) {
        throw new EconomyError("FOOD_STATION_IN_USE", "请先完成或取消在制/待取餐订单再更换热食柜台。");
      }
      preparedSpecs.push({ spec: { containerId, baseCapacity: spec.baseCapacity, allowedCategoryIds: allowed }, capacity });
    }

    const seenFeeTargets = new Set<string>();
    const fees: { targetId: string; amountCents: number }[] = [];
    let totalFeeCents = 0;
    for (const fee of command.fees) {
      const targetId = requireNonEmptyString(fee.targetId, "fees.targetId");
      if (seenFeeTargets.has(targetId)) throw new EconomyError("INVALID_LAYOUT_SETTLEMENT", `布局费用 ${targetId} 重复。`);
      seenFeeTargets.add(targetId);
      if (!isNonNegativeSafeInteger(fee.amountCents)) throw new EconomyError("INVALID_LAYOUT_SETTLEMENT", `布局费用 ${targetId} 必须是非负整数分。`);
      if (fee.amountCents === 0) continue;
      fees.push({ targetId, amountCents: fee.amountCents });
      totalFeeCents = addCents(totalFeeCents, fee.amountCents);
    }
    fees.sort((a, b) => (a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0));
    const targetIds = fees.map((fee) => fee.targetId);
    const ordinal = this.ledger.getEntries().length;
    const transactionId = `layout:${ordinal}:${targetIds.join("+") || "spec"}:${totalFeeCents}`;
    const fingerprint = JSON.stringify([
      "layout", this.shopId, ordinal,
      fees.map((fee) => [fee.targetId, fee.amountCents]),
      preparedSpecs.map((item) => [item.spec.containerId, item.spec.baseCapacity, item.spec.allowedCategoryIds]),
      ...(warehouseCapacity===undefined?[]:[warehouseCapacity]),
    ]);
    const existing = this.transactions.get(transactionId);
    if (existing !== undefined) {
      if (existing.type !== "layout" || existing.fingerprint !== fingerprint) {
        throw new EconomyError("IDEMPOTENCY_CONFLICT", `布局结算交易 ${transactionId} 已用于不同参数。`);
      }
      return { transactionId, feeCents: existing.amountCents, targetIds: existing.targetIds, idempotent: true };
    }

    return this.transact((draft) => {
      if(warehouseCapacity!==undefined){
        const current=this.requireContainer(draft,warehouseId);
        draft.containers.set(warehouseId,InventoryContainer.fromRecords(warehouseId,"warehouse",warehouseCapacity,current.getRecords()));
      }
      for (const prepared of preparedSpecs) {
        const current = this.requireContainer(draft, prepared.spec.containerId);
        draft.containers.set(
          prepared.spec.containerId,
          InventoryContainer.fromRecords(prepared.spec.containerId, "shelf", prepared.capacity, current.getRecords()),
        );
        draft.shelfCategoryAllowances.set(
          prepared.spec.containerId,
          prepared.spec.allowedCategoryIds === null ? null : Object.freeze([...prepared.spec.allowedCategoryIds]),
        );
      }
      if (totalFeeCents > 0) {
        if (draft.wallet.getBalanceCents() < totalFeeCents) {
          throw new EconomyError("INSUFFICIENT_FUNDS", `余额不足：本次布局费用 ${totalFeeCents} 分，钱包 ${draft.wallet.getBalanceCents()} 分。`);
        }
        draft.wallet.debit(totalFeeCents);
        draft.ledger.append({
          entryId: `entry:${transactionId}`, transactionId, shopId: this.shopId, gameTime: ledgerTime, type: "layout",
          cashDeltaCents: negateCents(totalFeeCents), revenueCents: 0, costOfGoodsSoldCents: 0, operatingExpenseCents: 0,
        });
        draft.transactions.set(transactionId, Object.freeze({
          transactionId, type: "layout", fingerprint, amountCents: totalFeeCents, targetIds: Object.freeze([...targetIds]),
        }));
      }
      return {
        transactionId: totalFeeCents > 0 ? transactionId : null,
        feeCents: totalFeeCents,
        targetIds,
        idempotent: false,
      };
    });
  }

  /** 采购入库：价格只取已验证配置；多行/扣款/入库/账本/幂等记录一次提交。 */
  public purchaseStock(command: PurchaseStockCommand, gameTime: GameTime): PurchaseStockResult {
    const purchaseId = requireNonEmptyString(command.purchaseId, "purchaseId");
    const shopId = requireNonEmptyString(command.shopId, "shopId");
    const supplierId = requireNonEmptyString(command.supplierId, "supplierId");
    if (!Array.isArray(command.lines) || command.lines.length === 0) {
      throw new EconomyError("EMPTY_PURCHASE", "采购至少需要一行商品。");
    }
    const normalized: { itemId: string; quantity: number }[] = [];
    const seenItems = new Set<string>();
    for (let index = 0; index < command.lines.length; index += 1) {
      const line = command.lines[index];
      if (line === undefined) {
        throw new EconomyError("INVALID_PURCHASE_LINE", `采购第 ${index + 1} 行为空。`);
      }
      const itemId = requireNonEmptyString(line.itemId, `lines[${index}].itemId`);
      const quantity = requirePositiveInteger(line.quantity, `lines[${index}].quantity`);
      if (seenItems.has(itemId)) {
        throw new EconomyError("DUPLICATE_PURCHASE_LINE", `采购单重复商品行：${itemId}。`);
      }
      seenItems.add(itemId);
      normalized.push({ itemId, quantity });
    }
    normalized.sort((left, right) => (left.itemId < right.itemId ? -1 : left.itemId > right.itemId ? 1 : 0));
    const transactionId = `purchase:${purchaseId}`;
    const fingerprint = JSON.stringify([shopId, supplierId, normalized]);
    const existing = this.transactions.get(transactionId);
    if (existing !== undefined) {
      if (existing.type !== "purchase" || existing.fingerprint !== fingerprint) {
        throw new EconomyError("IDEMPOTENCY_CONFLICT", `采购交易 ID ${transactionId} 已用于不同参数。`);
      }
      return { transactionId, totalCostCents: existing.totalCostCents, idempotent: true };
    }
    this.requireShop(shopId);
    let supplier;
    try {
      supplier = this.config.getSupplier(supplierId);
    } catch {
      throw new EconomyError("UNKNOWN_SUPPLIER", `供应商不存在：${supplierId}。`);
    }
    const ledgerTime = this.validateGameTime(gameTime);
    const costs: MoneyCents[] = [];
    for (const line of normalized) {
      const item = this.requireItem(line.itemId);
      if (!supplier.itemIds.includes(item.id) || !item.supplierIds.includes(supplier.id)) {
        throw new EconomyError("ITEM_NOT_SUPPLIED", `供应商 ${supplier.id} 不供应商品 ${item.id}。`);
      }
      if (item.unlockShopLevel > this.shopLevel) {
        throw new EconomyError("ITEM_LOCKED_BY_SHOP_LEVEL", `商品 ${item.id} 需要门店等级 ${item.unlockShopLevel}。`);
      }
      for (const equipmentId of item.requiredEquipmentIds) {
        if (!this.equipmentIds.includes(equipmentId)) {
          throw new EconomyError("EQUIPMENT_REQUIRED", `商品 ${item.id} 需要设备 ${equipmentId}。`);
        }
      }
      costs.push(multiplyCents(item.basePurchasePriceCents, line.quantity));
    }
    const totalCostCents = sumCents(costs);
    return this.transact((draft) => {
      const warehouse = this.requireContainer(draft, this.shop.warehouseContainerId);
      let totalQuantity = 0;
      for (const line of normalized) {
        totalQuantity += line.quantity;
        if (!Number.isSafeInteger(totalQuantity)) {
          throw new EconomyError("QUANTITY_OVERFLOW", "采购数量合计溢出。");
        }
      }
      if (totalQuantity > warehouse.getRemainingCapacity()) {
        throw new EconomyError("CAPACITY_EXCEEDED", "仓库容量不足，整笔采购取消。");
      }
      draft.wallet.debit(totalCostCents);
      for (let index = 0; index < normalized.length; index += 1) {
        const line = normalized[index];
        const cost = costs[index];
        if (line === undefined || cost === undefined) {
          throw new EconomyError("INVALID_PURCHASE_LINE", "采购行内部数据缺失。");
        }
        warehouse.addStock(line.itemId, line.quantity, cost);
      }
      const entry: LedgerEntry = {
        entryId: `entry:${transactionId}`,
        transactionId,
        shopId,
        gameTime: ledgerTime,
        type: "purchase",
        cashDeltaCents: negateCents(totalCostCents),
        revenueCents: 0,
        costOfGoodsSoldCents: 0,
        operatingExpenseCents: 0,
      };
      draft.ledger.append(entry);
      draft.transactions.set(transactionId, Object.freeze({
        transactionId, type: "purchase", fingerprint, totalCostCents,
      }));
      return { transactionId, totalCostCents, idempotent: false };
    });
  }

  /** 仓库与货架间转移：只移动未预留数量，成本随货转移且不写账本/不扣现金。 */
  public transferStock(command: TransferStockCommand): TransferStockResult {
    const transferId = requireNonEmptyString(command.transferId, "transferId");
    const shopId = requireNonEmptyString(command.shopId, "shopId");
    const itemId = requireNonEmptyString(command.itemId, "itemId");
    const fromContainerId = requireNonEmptyString(command.fromContainerId, "fromContainerId");
    const toContainerId = requireNonEmptyString(command.toContainerId, "toContainerId");
    const quantity = requirePositiveInteger(command.quantity, "转移数量");
    if (fromContainerId === toContainerId) {
      throw new EconomyError("INVALID_TRANSFER", "转出与转入容器不能相同。");
    }
    const transactionId = `transfer:${transferId}`;
    const fingerprint = JSON.stringify([shopId, itemId, fromContainerId, toContainerId, quantity]);
    const existing = this.transactions.get(transactionId);
    if (existing !== undefined) {
      if (existing.type !== "transfer" || existing.fingerprint !== fingerprint) {
        throw new EconomyError("IDEMPOTENCY_CONFLICT", `转移交易 ID ${transactionId} 已用于不同参数。`);
      }
      return {
        transactionId,
        itemId: existing.itemId,
        fromContainerId: existing.fromContainerId,
        toContainerId: existing.toContainerId,
        quantity: existing.quantity,
        costCents: existing.costCents,
        idempotent: true,
      };
    }
    if(this.physicalTransferGuard?.(command)===false)throw new EconomyError("INVALID_TRANSFER","请在实际搬运工作完成后转移商品。");
    this.requireShop(shopId);
    const movedItem = this.requireItem(itemId);
    if (isFoodIngredient(movedItem) || isPreparedMeal(movedItem)) throw new EconomyError("FOOD_TRANSFER_FORBIDDEN", "热食原料与已制成餐不能普通上下架。");
    return this.transact((draft) => {
      const from = this.requireContainer(draft, fromContainerId);
      const to = this.requireContainer(draft, toContainerId);
      if (from.kind === to.kind) {
        throw new EconomyError("INVALID_TRANSFER", "库存转移必须发生在仓库与货架之间。");
      }
      if (to.kind === "shelf" && !this.isShelfItemAllowed(toContainerId, itemId)) {
        const allowed = this.shelfCategoryAllowances.get(toContainerId) ?? null;
        throw new EconomyError(
          "SHELF_CATEGORY_RESTRICTED",
          `该货架规格只收 ${allowed === null ? "配置" : allowed.join(" / ")} 品类，商品 ${itemId} 不能上架；请先下架不符品类或换回其他规格。`,
        );
      }
      const costCents = from.removeAvailable(itemId, quantity);
      to.addStock(itemId, quantity, costCents);
      draft.transactions.set(transactionId, Object.freeze({
        transactionId, type: "transfer", fingerprint, itemId, fromContainerId, toContainerId, quantity, costCents,
      }));
      return { transactionId, itemId, fromContainerId, toContainerId, quantity, costCents, idempotent: false };
    });
  }

  /** 每家门店独立实际售价；不修改冻结的 ItemDefinition，也不改已预留订单的锁定价。 */
  public setRetailPrice(command: SetRetailPriceCommand): SetRetailPriceResult {
    const shopId = requireNonEmptyString(command.shopId, "shopId");
    const itemId = requireNonEmptyString(command.itemId, "itemId");
    assertPositivePriceCents(command.priceCents);
    this.requireShop(shopId);
    this.requireItem(itemId);
    const shop = this.shop;
    if (command.priceCents < shop.retailPriceMinCents || command.priceCents > shop.retailPriceMaxCents) {
      throw new EconomyError("INVALID_RETAIL_PRICE", "售价超出该门店可配置的价格边界。");
    }
    const previousPriceCents = this.getRetailPrice(itemId);
    this.retailPrices.set(itemId, command.priceCents);
    return Object.freeze({ shopId, itemId, previousPriceCents, priceCents: command.priceCents });
  }

  /** 顾客选中商品后只预留货架可用量并锁定当前实际售价，暂不扣库存/不入账。 */
  public reserveSaleOrder(command: ReserveSaleOrderCommand): ReserveSaleOrderResult {
    const orderId = requireNonEmptyString(command.orderId, "orderId");
    const shopId = requireNonEmptyString(command.shopId, "shopId");
    const customerId = requireNonEmptyString(command.customerId, "customerId");
    this.requireShop(shopId);
    if (!Array.isArray(command.lines) || command.lines.length === 0) {
      throw new EconomyError("EMPTY_ORDER", "销售订单至少需要一行商品。");
    }
    const shop = this.shop;
    const seen = new Set<string>();
    const lines: SaleOrderLine[] = [];
    let totalCents: MoneyCents = 0;
    for (let index = 0; index < command.lines.length; index += 1) {
      const input = command.lines[index];
      if (input === undefined) {
        throw new EconomyError("INVALID_ORDER_LINE", `订单第 ${index + 1} 行为空。`);
      }
      const itemId = requireNonEmptyString(input.itemId, `lines[${index}].itemId`);
      const containerId = requireNonEmptyString(input.containerId, `lines[${index}].containerId`);
      const quantity = requirePositiveInteger(input.quantity, `lines[${index}].quantity`);
      const lineKey = `${containerId}\u0000${itemId}`;
      if (seen.has(lineKey)) {
        throw new EconomyError("DUPLICATE_ORDER_LINE", `订单重复商品行：${containerId}/${itemId}。`);
      }
      seen.add(lineKey);
      const saleItem = this.requireItem(itemId);
      if (isFoodIngredient(saleItem) || isPreparedMeal(saleItem)) throw new EconomyError("FOOD_SPECIAL_ORDER_REQUIRED", "现制热食须经制作事务预留。");
      if (!shop.shelfContainerIds.includes(containerId)) {
        throw new EconomyError("INVALID_SALE_CONTAINER", `只能从该门店货架预留商品：${containerId}。`);
      }
      // TASK-011D/012E：顾客订单可由表现层定价策略传入已裁剪的有效单价（店内区域装饰加成）；
      // 未提供时严格沿用实际零售价。锁定后的有效单价随订单进入既有预留/收银/账本，不新增存档字段。
      const overridePrice = input.unitPriceCents;
      if (overridePrice !== undefined && (!Number.isSafeInteger(overridePrice) || overridePrice <= 0)) {
        throw new EconomyError("INVALID_ORDER_LINE", `订单第 ${index + 1} 行锁定单价必须是正安全整数（分）。`);
      }
      const unitPriceCents = overridePrice ?? this.getRetailPrice(itemId);
      lines.push(Object.freeze({ itemId, containerId, quantity, unitPriceCents }));
      totalCents = addCents(totalCents, multiplyCents(unitPriceCents, quantity));
    }
    return this.transact((draft) => {
      if (draft.orders.has(orderId)) {
        throw new EconomyError("ORDER_ID_ALREADY_EXISTS", `订单 ID 已存在：${orderId}。`);
      }
      for (const line of lines) {
        const shelf = this.requireContainer(draft, line.containerId);
        if (shelf.getAvailableQuantity(line.itemId) < line.quantity) {
          throw new EconomyError("INSUFFICIENT_AVAILABLE_STOCK", `货架 ${line.containerId} 的商品 ${line.itemId} 可用库存不足。`);
        }
      }
      for (const line of lines) {
        this.requireContainer(draft, line.containerId).reserve(line.itemId, line.quantity);
      }
      const order: SaleOrder = freezeSaleOrder({
        orderId, shopId, customerId, lines, status: "reserved",
      });
      draft.orders.set(orderId, order);
      return Object.freeze({ orderId, status: "reserved" as const, totalCents });
    });
  }

  public beginServingOrder(command: BeginServingOrderCommand): BeginServingOrderResult {
    const orderId = requireNonEmptyString(command.orderId, "orderId");
    const current = this.orders.get(orderId);
    if (current === undefined) {
      throw new EconomyError("ORDER_NOT_FOUND", `订单不存在：${orderId}。`);
    }
    if (current.status === "serving") {
      return { orderId, status: "serving", idempotent: true };
    }
    if (current.status !== "reserved") {
      throw new EconomyError("INVALID_ORDER_STATUS", `订单 ${orderId} 状态 ${current.status} 不能开始收银。`);
    }
    return this.transact((draft) => {
      const order = draft.orders.get(orderId);
      if (order === undefined || order.status !== "reserved") {
        throw new EconomyError("INVALID_ORDER_STATUS", "订单状态已变化。");
      }
      draft.orders.set(orderId, freezeSaleOrder({ ...copySaleOrder(order), status: "serving" }));
      return { orderId, status: "serving" as const, idempotent: false };
    });
  }

  public cancelSaleOrder(command: CancelSaleOrderCommand): CancelSaleOrderResult {
    const orderId = requireNonEmptyString(command.orderId, "orderId");
    const prep = this.getFoodPreparation(orderId);
    if (prep !== null) {
      const ready = this.transactions.get(`food_ready:${orderId}`);
      this.cancelFoodPreparation(orderId, command.gameTime ?? (ready?.type === "food_ready" ? ready.gameTime : prep.preparation.gameTime));
      return { orderId, status: "cancelled", idempotent: prep.status === "cancelled" };
    }
    const current = this.orders.get(orderId);
    if (current === undefined) {
      throw new EconomyError("ORDER_NOT_FOUND", `订单不存在：${orderId}。`);
    }
    if (current.status === "cancelled") {
      return { orderId, status: "cancelled", idempotent: true };
    }
    if (current.status === "completed") {
      throw new EconomyError("ORDER_ALREADY_COMPLETED", `订单 ${orderId} 已完成，不能取消。`);
    }
    return this.transact((draft) => {
      const order = draft.orders.get(orderId);
      if (order === undefined) {
        throw new EconomyError("ORDER_NOT_FOUND", `订单不存在：${orderId}。`);
      }
      if (order.status === "cancelled") {
        return { orderId, status: "cancelled" as const, idempotent: true };
      }
      if (order.status === "completed") {
        throw new EconomyError("ORDER_ALREADY_COMPLETED", `订单 ${orderId} 已完成，不能取消。`);
      }
      for (const line of order.lines) {
        this.requireContainer(draft, line.containerId).releaseReservation(line.itemId, line.quantity);
      }
      draft.orders.set(orderId, freezeSaleOrder({ ...copySaleOrder(order), status: "cancelled" }));
      return { orderId, status: "cancelled" as const, idempotent: false };
    });
  }

  /** 只有 serving 订单能结算：扣库存/释放预留/计成本/入钱包/写账本/置 completed 原子提交。 */
  public checkoutOrder(command: CheckoutOrderCommand, gameTime: GameTime): CheckoutOrderResult {
    const orderId = requireNonEmptyString(command.orderId, "orderId");
    const transactionId = `sale:${orderId}`;
    const fingerprint = JSON.stringify(["sale", orderId]);
    const existing = this.transactions.get(transactionId);
    if (existing !== undefined) {
      if (existing.type !== "sale" || existing.fingerprint !== fingerprint) {
        throw new EconomyError("IDEMPOTENCY_CONFLICT", `销售交易 ID ${transactionId} 已用于不同参数。`);
      }
      return {
        transactionId,
        orderId: existing.orderId,
        revenueCents: existing.revenueCents,
        costOfGoodsSoldCents: existing.costOfGoodsSoldCents,
        idempotent: true,
      };
    }
    const ledgerTime = this.validateGameTime(gameTime);
    return this.transact((draft) => {
      const order = draft.orders.get(orderId);
      if (order === undefined) {
        throw new EconomyError("ORDER_NOT_FOUND", `订单不存在：${orderId}。`);
      }
      if (order.status === "completed") {
        throw new EconomyError("ORDER_ALREADY_COMPLETED", `订单 ${orderId} 已完成且缺少幂等记录。`);
      }
      if (order.status === "cancelled") {
        throw new EconomyError("ORDER_CANCELLED", `订单 ${orderId} 已取消，不能结算。`);
      }
      if (order.status === "reserved") {
        throw new EconomyError("ORDER_NOT_SERVING", `订单 ${orderId} 尚未进入 serving，不能直接结算。`);
      }
      let revenueCents: MoneyCents = 0;
      let costOfGoodsSoldCents: MoneyCents = 0;
      for (const line of order.lines) {
        const shelf = this.requireContainer(draft, line.containerId);
        if (shelf.kind !== "shelf") {
          throw new EconomyError("INVALID_SALE_CONTAINER", "销售只能从货架扣减。");
        }
        revenueCents = addCents(revenueCents, multiplyCents(line.unitPriceCents, line.quantity));
        costOfGoodsSoldCents = addCents(costOfGoodsSoldCents, shelf.consumeReserved(line.itemId, line.quantity));
      }
      draft.wallet.credit(revenueCents);
      draft.ledger.append({
        entryId: `entry:${transactionId}`,
        transactionId,
        shopId: this.shopId,
        gameTime: ledgerTime,
        type: "sale",
        cashDeltaCents: revenueCents,
        revenueCents,
        costOfGoodsSoldCents,
        operatingExpenseCents: 0,
      });
      draft.orders.set(orderId, freezeSaleOrder({ ...copySaleOrder(order), status: "completed" }));
      draft.transactions.set(transactionId, Object.freeze({
        transactionId,
        type: "sale",
        fingerprint,
        orderId,
        revenueCents,
        costOfGoodsSoldCents,
      }));
      return { transactionId, orderId, revenueCents, costOfGoodsSoldCents, idempotent: false };
    });
  }

  /** One authoritative work-in-process record, actual prepared cabinet stock and original SaleOrder. */
  public getFoodPreparation(orderId: string): FoodPreparationView | null {
    const preparation = this.transactions.get(`food_prepare:${orderId}`);
    if (preparation?.type !== "food_prepare") return null;
    const order = this.getOrder(orderId);
    const waste = this.transactions.get(`food_waste:${orderId}`);
    const status = waste?.type === "food_waste" ? "cancelled" : order?.status === "completed" ? "sold" : order ? "ready" : "cooking";
    return Object.freeze({ preparation, status, order, wasteCostCents: waste?.type === "food_waste" ? waste.costCents : 0 });
  }

  public getFoodPreparations(): readonly FoodPreparationView[] {
    return Object.freeze(Array.from(this.transactions.values()).flatMap(tx => tx.type === "food_prepare" ? [this.getFoodPreparation(tx.orderId)!] : []));
  }

  public isFoodStationContainer(containerId: string): boolean {
    return hasPreparedFoodConfig(this.config) && this.shop.shelfContainerIds.includes(containerId)
      && this.shelfCategoryAllowances.get(containerId)?.includes(PREPARED_FOOD_CATEGORY) === true;
  }

  /** Start cooking only after caller proves the employee arrived; ingredients leave real warehouse atomically. */
  public beginFoodPreparation(command: FoodPreparationCommand, gameTime: GameTime): FoodPreparationView {
    const orderId = requireNonEmptyString(command.orderId, "orderId");
    const recipeId = requireNonEmptyString(command.recipeId, "recipeId");
    const customerId = requireNonEmptyString(command.customerId, "customerId");
    const containerId = requireNonEmptyString(command.containerId, "containerId");
    const fingerprint = foodPrepareFingerprint({ orderId, recipeId, customerId, containerId });
    const transactionId = `food_prepare:${orderId}`;
    const existing = this.transactions.get(transactionId);
    if (existing) {
      if (existing.type !== "food_prepare" || existing.fingerprint !== fingerprint) throw new EconomyError("IDEMPOTENCY_CONFLICT", transactionId);
      return this.getFoodPreparation(orderId)!;
    }
    if (!this.isFoodStationContainer(containerId)) throw new EconomyError("FOOD_STATION_REQUIRED", "该货架不是热食柜台。");
    if (this.orders.has(orderId)) throw new EconomyError("ORDER_ID_ALREADY_EXISTS", orderId);
    const recipe = getFoodRecipe(recipeId);
    this.requireItem(recipe.outputItemId);
    const time = this.validateGameTime(gameTime);
    const unitPriceCents = this.getRetailPrice(recipe.outputItemId);
    const pending = this.getFoodPreparations().filter(p => p.status === "cooking" && p.preparation.containerId === containerId).length;
    this.transact(draft => {
      const cabinet = this.requireContainer(draft, containerId);
      if (cabinet.getRemainingCapacity() <= pending) throw new EconomyError("CAPACITY_EXCEEDED", "热食柜台待制/待取餐位已满。");
      const warehouse = this.requireContainer(draft, this.shop.warehouseContainerId);
      const ingredients = recipe.ingredients.map(input => Object.freeze({ ...input, costCents: warehouse.removeAvailable(input.itemId, input.quantity) }));
      const costCents = sumCents(ingredients.map(i => i.costCents));
      draft.transactions.set(transactionId, Object.freeze({
        transactionId, type: "food_prepare", fingerprint, orderId, recipeId, customerId, containerId,
        outputItemId: recipe.outputItemId, unitPriceCents, ingredients: Object.freeze(ingredients), costCents, gameTime: Object.freeze(time),
      }));
    });
    return this.getFoodPreparation(orderId)!;
  }

  /** Finish physical production into the actual cabinet and reserve it immediately (no publicly available meal stock). */
  public finishFoodPreparation(orderId: string, gameTime: GameTime): FoodPreparationView {
    const view = this.getFoodPreparation(orderId);
    if (!view) throw new EconomyError("FOOD_PREPARATION_NOT_FOUND", orderId);
    if (view.status === "cancelled") throw new EconomyError("ORDER_CANCELLED", orderId);
    if (view.status === "ready" || view.status === "sold") return view;
    const prep = view.preparation;
    if (!this.isFoodStationContainer(prep.containerId)) throw new EconomyError("FOOD_STATION_REQUIRED", prep.containerId);
    const time = this.validateGameTime(gameTime);
    if (compareFoodTime(time, prep.gameTime) < 0) throw new EconomyError("INVALID_GAME_TIME", orderId);
    this.transact(draft => {
      const shelf = this.requireContainer(draft, prep.containerId);
      if (draft.orders.has(orderId)) throw new EconomyError("ORDER_ID_ALREADY_EXISTS", orderId);
      shelf.addStock(prep.outputItemId, 1, prep.costCents);
      shelf.reserve(prep.outputItemId, 1);
      draft.orders.set(orderId, freezeSaleOrder({ orderId, customerId: prep.customerId, shopId: this.shopId, status: "reserved",
        lines: [{ itemId: prep.outputItemId, containerId: prep.containerId, quantity: 1, unitPriceCents: prep.unitPriceCents }] }));
      const transactionId = `food_ready:${orderId}`;
      const record: FoodReadyTransactionRecord = { transactionId, type: "food_ready", fingerprint: JSON.stringify(["food_ready", orderId]), orderId, gameTime: Object.freeze(time) };
      draft.transactions.set(transactionId, Object.freeze(record));
    });
    return this.getFoodPreparation(orderId)!;
  }

  /** An unfinished serving is discarded once. Completed sales are never refunded by timed-out routing. */
  public cancelFoodPreparation(orderId: string, gameTime: GameTime): FoodPreparationView {
    const view = this.getFoodPreparation(orderId);
    if (!view) throw new EconomyError("FOOD_PREPARATION_NOT_FOUND", orderId);
    if (view.status === "cancelled") return view;
    if (view.status === "sold") throw new EconomyError("ORDER_ALREADY_COMPLETED", orderId);
    const prep = view.preparation;
    const ready = this.transactions.get(`food_ready:${orderId}`);
    const time = this.validateGameTime(gameTime);
    if (compareFoodTime(time, ready?.type === "food_ready" ? ready.gameTime : prep.gameTime) < 0) throw new EconomyError("INVALID_GAME_TIME", orderId);
    this.transact(draft => {
      const order = draft.orders.get(orderId);
      let costCents = prep.costCents;
      if (order) {
        costCents = this.requireContainer(draft, prep.containerId).consumeReserved(prep.outputItemId, 1);
        draft.orders.set(orderId, freezeSaleOrder({ ...copySaleOrder(order), status: "cancelled" }));
      }
      const transactionId = `food_waste:${orderId}`;
      const record: FoodWasteTransactionRecord = { type: "food_waste", transactionId, orderId, fingerprint: JSON.stringify(["food_waste", orderId]), costCents };
      draft.transactions.set(transactionId, Object.freeze(record));
      draft.ledger.append({ entryId: `entry:${transactionId}`, transactionId, shopId: this.shopId, gameTime: time,
        type: "food_waste", cashDeltaCents: 0, revenueCents: 0, operatingExpenseCents: 0, costOfGoodsSoldCents: costCents });
    });
    return this.getFoodPreparation(orderId)!;
  }

  public exportSnapshot(): EconomySnapshot {
    const containers = [this.shop.warehouseContainerId, ...this.shop.shelfContainerIds].map((containerId) => {
      const container = this.containers.get(containerId);
      if (container === undefined) {
        throw new EconomyError("INVENTORY_INVARIANT", `缺少容器 ${containerId}。`);
      }
      return {
        containerId,
        kind: container.kind,
        records: container.getRecords()
          .filter((record) => record.quantity > 0)
          .map((record) => ({ ...record }))
          .sort((left, right) => (left.itemId < right.itemId ? -1 : left.itemId > right.itemId ? 1 : 0)),
      };
    });
    const transactions = Array.from(this.transactions.values(), (record) => ({ ...record }));
    const snapshot: EconomySnapshot = {
      schemaVersion: this.config.getEquipmentGrowthCatalog()?EQUIPMENT_ECONOMY_SNAPSHOT_SCHEMA_VERSION:hasPreparedFoodConfig(this.config) ? FOOD_ECONOMY_SNAPSHOT_SCHEMA_VERSION : ECONOMY_SNAPSHOT_SCHEMA_VERSION,
      shopId: this.shopId,
      shopLevel: this.shopLevel,
      equipmentIds: [...this.equipmentIds],
      ...(this.config.getEquipmentGrowthCatalog()?{installedCheckoutDevices:this.getInstalledCheckoutDevices()}:{}),
      walletBalanceCents: this.wallet.getBalanceCents(),
      retailPrices: this.config.getItems().map((item) => ({
        itemId: item.id,
        priceCents: this.getRetailPrice(item.id),
      })),
      containers,
      orders: Array.from(this.orders.values(), copySaleOrder),
      ledger: this.ledger.getEntries().map((entry) => ({ ...entry, gameTime: copyGameTime(entry.gameTime) })),
      transactions,
    };
    // 纯数据往返保证导出对象不共享任何内部可变引用。
    return JSON.parse(JSON.stringify(snapshot)) as EconomySnapshot;
  }

  /**
   * 严格校验并恢复独立经营快照：拒绝坏类型、负库存/超额预留、账本与钱包不一致、
   * 预留与在途订单不一致、重复交易记录或引用已删除的商品/门店。
   */
  public static restore(
    raw: unknown,
    config: GameConfigRegistry,
    shelfSpecs?: readonly StoreLayoutShelfSpecInput[],
    warehouseCapacity?:number,
  ): ShopEconomy {
    const root = readSnapshotRecord(raw, "快照根");
    const foodMode = hasPreparedFoodConfig(config);
    const equipmentCatalog=config.getEquipmentGrowthCatalog();
    const version = equipmentCatalog?EQUIPMENT_ECONOMY_SNAPSHOT_SCHEMA_VERSION:foodMode ? FOOD_ECONOMY_SNAPSHOT_SCHEMA_VERSION : ECONOMY_SNAPSHOT_SCHEMA_VERSION;
    if(!equipmentCatalog&&Object.prototype.hasOwnProperty.call(root,"installedCheckoutDevices"))snapshotFail("legacy equipment purchase field");
    if (root.schemaVersion !== version) snapshotFail(`schemaVersion 必须为 ${version}。`);
    if (foodMode) validatePreparedFoodConfig(config);
    const shopId = readSnapshotString(root, "shopId", "快照");
    let shop: ShopDefinition;
    try {
      shop = config.getShop(shopId);
    } catch {
      snapshotFail(`未知门店 ${shopId}。`);
    }
    const shopLevel = root.shopLevel;
    if (!isPositiveSafeInteger(shopLevel)) snapshotFail("shopLevel 必须是正安全整数。");
    try {
      config.getShopLevel(shopLevel);
    } catch {
      snapshotFail(`未知门店等级 ${String(shopLevel)}。`);
    }
    const rawEquipmentIds = readSnapshotArray(root, "equipmentIds", "快照");
    const equipmentIds: string[] = [];
    for (const value of rawEquipmentIds) {
      if (typeof value !== "string") snapshotFail("equipmentIds 必须是字符串数组。");
      if (equipmentIds.includes(value)) snapshotFail(`设备 ID 重复：${value}。`);
      try {
        config.getEquipmentById(value);
      } catch {
        snapshotFail(`未知设备 ${value}。`);
      }
      equipmentIds.push(value);
    }
    const walletBalanceCents = root.walletBalanceCents;
    if (!isValidMoneyCents(walletBalanceCents)) snapshotFail("walletBalanceCents 必须是非负安全整数分。");

    const rawPrices = readSnapshotArray(root, "retailPrices", "快照");
    const retailPrices = new Map<string, MoneyCents>();
    for (let index = 0; index < rawPrices.length; index += 1) {
      const entry = readSnapshotRecord(rawPrices[index], `retailPrices[${index}]`);
      const itemId = readSnapshotString(entry, "itemId", `retailPrices[${index}]`);
      const priceCents = entry.priceCents;
      try {
        config.getItem(itemId);
      } catch {
        snapshotFail(`实际零售价引用未知商品 ${itemId}。`);
      }
      if (!isPositiveSafeInteger(priceCents) || priceCents < shop.retailPriceMinCents || priceCents > shop.retailPriceMaxCents) {
        snapshotFail(`商品 ${itemId} 的实际零售价超出合法范围。`);
      }
      if (retailPrices.has(itemId)) snapshotFail(`实际零售价重复商品 ${itemId}。`);
      retailPrices.set(itemId, priceCents);
    }
    // 快照必须完整覆盖当前配置的全部商品；缺失/多余/未知价格都拒绝，不静默补默认值。
    for (const item of config.getItems()) {
      if (!retailPrices.has(item.id)) {
        snapshotFail(`缺少商品 ${item.id} 的实际零售价。`);
      }
    }

    const rawContainers = readSnapshotArray(root, "containers", "快照");
    const expectedContainers = new Map<string, { kind: InventoryContainerKind; capacity: number }>();
    const bonuses = capacityBonusesAtLevel(config.getGrowthRules(), shopLevel);
    const effectiveSpecs = shelfSpecs ?? resolveStoreShelfSpecs(config.getStoreLayout().defaultLayout, config.getStoreLayout());
    const specByContainer = new Map(effectiveSpecs.map((spec) => [spec.containerId, spec] as const));
    const shelfCategoryAllowances = new Map<string, readonly string[] | null>();
    if(isFlexibleBackroom(config.getStoreLayout())?!isPositiveSafeInteger(warehouseCapacity):warehouseCapacity!==undefined)snapshotFail("flexible warehouse requires real geometry capacity");
    expectedContainers.set(shop.warehouseContainerId, { kind: "warehouse", capacity: warehouseCapacity??shop.warehouseCapacity + bonuses.warehouse });
    for (const shelfId of shop.shelfContainerIds) {
      const spec = specByContainer.get(shelfId);
      expectedContainers.set(shelfId, { kind: "shelf", capacity: (spec?.baseCapacity ?? shop.shelfCapacity) + bonuses.shelf });
      shelfCategoryAllowances.set(shelfId, spec?.allowedCategoryIds ?? null);
    }
    const containers = new Map<string, InventoryContainer>();
    for (let index = 0; index < rawContainers.length; index += 1) {
      const entry = readSnapshotRecord(rawContainers[index], `containers[${index}]`);
      const containerId = readSnapshotString(entry, "containerId", `containers[${index}]`);
      const expected = expectedContainers.get(containerId);
      if (expected === undefined) snapshotFail(`未知库存容器 ${containerId}。`);
      if (containers.has(containerId)) snapshotFail(`库存容器重复 ${containerId}。`);
      if (entry.kind !== expected.kind) snapshotFail(`容器 ${containerId} 类型必须为 ${expected.kind}。`);
      const rawRecords = readSnapshotArray(entry, "records", `containers[${index}]`);
      const records: InventoryRecord[] = [];
      const recordItemIds = new Set<string>();
      for (let recordIndex = 0; recordIndex < rawRecords.length; recordIndex += 1) {
        const rawRecord = readSnapshotRecord(rawRecords[recordIndex], `${containerId}.records[${recordIndex}]`);
        const itemId = readSnapshotString(rawRecord, "itemId", `${containerId}.records[${recordIndex}]`);
        try {
          config.getItem(itemId);
        } catch {
          snapshotFail(`容器 ${containerId} 引用未知商品 ${itemId}。`);
        }
        if (rawRecord.containerId !== containerId) snapshotFail(`商品 ${itemId} 的 containerId 不匹配。`);
        if (recordItemIds.has(itemId)) snapshotFail(`容器 ${containerId} 的商品 ${itemId} 记录重复。`);
        recordItemIds.add(itemId);
        const quantity = rawRecord.quantity;
        const reservedQuantity = rawRecord.reservedQuantity;
        const totalCostCents = rawRecord.totalCostCents;
        if (!isNonNegativeSafeInteger(quantity)) snapshotFail(`容器 ${containerId} 商品 ${itemId} 数量非法。`);
        if (!isNonNegativeSafeInteger(reservedQuantity) || reservedQuantity > quantity) snapshotFail(`容器 ${containerId} 商品 ${itemId} 预留数量非法。`);
        if (!isValidMoneyCents(totalCostCents)) snapshotFail(`容器 ${containerId} 商品 ${itemId} 成本非法。`);
        if (quantity === 0 && (reservedQuantity !== 0 || totalCostCents !== 0)) snapshotFail(`容器 ${containerId} 商品 ${itemId} 零库存仍有预留/成本。`);
        records.push({ itemId, containerId, quantity, reservedQuantity, totalCostCents });
      }
      const container = InventoryContainer.fromRecords(containerId, expected.kind, expected.capacity, records);
      if (container.getTotalQuantity() > expected.capacity) snapshotFail(`容器 ${containerId} 库存超过容量。`);
      const allowedCategories = shelfCategoryAllowances.get(containerId) ?? null;
      if (allowedCategories !== null) {
        for (const record of container.getRecords()) {
          if (record.quantity <= 0) continue;
          let categoryId = "";
          try {
            categoryId = config.getItem(record.itemId).categoryId;
          } catch {
            snapshotFail(`容器 ${containerId} 引用未知商品 ${record.itemId}。`);
          }
          if (!allowedCategories.includes(categoryId)) {
            snapshotFail(`容器 ${containerId} 当前规格只收 ${allowedCategories.join(" / ")}，库存 ${record.itemId} 品类不符。`);
          }
        }
      }
      containers.set(containerId, container);
    }
    if (containers.size !== expectedContainers.size) snapshotFail("快照缺少门店仓库或货架容器。");

    const rawOrders = readSnapshotArray(root, "orders", "快照");
    const orders = new Map<string, SaleOrder>();
    const activeReservations = new Map<string, number>();
    for (let index = 0; index < rawOrders.length; index += 1) {
      const entry = readSnapshotRecord(rawOrders[index], `orders[${index}]`);
      const orderId = readSnapshotString(entry, "orderId", `orders[${index}]`);
      if (orders.has(orderId)) snapshotFail(`订单 ID 重复 ${orderId}。`);
      if (entry.shopId !== shopId) snapshotFail(`订单 ${orderId} 的 shopId 不匹配。`);
      const customerId = readSnapshotString(entry, "customerId", `orders[${index}]`);
      const status = entry.status;
      if (typeof status !== "string" || !SALE_STATUSES.includes(status as SaleOrderStatus)) snapshotFail(`订单 ${orderId} 状态非法。`);
      const rawLines = readSnapshotArray(entry, "lines", `orders[${index}]`);
      if (rawLines.length === 0) snapshotFail(`订单 ${orderId} 不能没有商品行。`);
      const lines: SaleOrderLine[] = [];
      const lineKeys = new Set<string>();
      for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
        const rawLine = readSnapshotRecord(rawLines[lineIndex], `orders[${index}].lines[${lineIndex}]`);
        const itemId = readSnapshotString(rawLine, "itemId", `orders[${index}].lines[${lineIndex}]`);
        const containerId = readSnapshotString(rawLine, "containerId", `orders[${index}].lines[${lineIndex}]`);
        try {
          config.getItem(itemId);
        } catch {
          snapshotFail(`订单 ${orderId} 引用未知商品 ${itemId}。`);
        }
        if (!shop.shelfContainerIds.includes(containerId)) snapshotFail(`订单 ${orderId} 引用了非本店货架 ${containerId}。`);
        const quantity = rawLine.quantity;
        const unitPriceCents = rawLine.unitPriceCents;
        if (!isPositiveSafeInteger(quantity)) snapshotFail(`订单 ${orderId} 商品 ${itemId} 数量非法。`);
        if (!isPositiveSafeInteger(unitPriceCents)) snapshotFail(`订单 ${orderId} 商品 ${itemId} 锁定价格非法。`);
        const key = `${containerId}\u0000${itemId}`;
        if (lineKeys.has(key)) snapshotFail(`订单 ${orderId} 存在重复商品行。`);
        lineKeys.add(key);
        lines.push({ itemId, containerId, quantity, unitPriceCents });
        if (status === "reserved" || status === "serving") {
          const next = (activeReservations.get(key) ?? 0) + quantity;
          if (!Number.isSafeInteger(next)) snapshotFail(`订单 ${orderId} 预留数量溢出。`);
          activeReservations.set(key, next);
        }
      }
      orders.set(orderId, freezeSaleOrder({ orderId, shopId, customerId, lines, status: status as SaleOrderStatus }));
    }
    for (const container of containers.values()) {
      const recordIds = new Set(container.getRecords().map((record) => record.itemId));
      for (const record of container.getRecords()) {
        const expectedReserved = activeReservations.get(`${container.containerId}\u0000${record.itemId}`) ?? 0;
        if (record.reservedQuantity !== expectedReserved) snapshotFail(`容器 ${container.containerId} 商品 ${record.itemId} 预留量与订单不一致。`);
      }
      for (const key of activeReservations.keys()) {
        const separator = key.indexOf("\u0000");
        const containerId = key.slice(0, separator);
        const itemId = key.slice(separator + 1);
        if (containerId === container.containerId && !recordIds.has(itemId)) snapshotFail(`在途订单预留引用了不存在的库存记录 ${key}。`);
      }
    }

    const rawLedger = readSnapshotArray(root, "ledger", "快照");
    const ledger = new Ledger();
    const ledgerEntryIds = new Set<string>();
    const ledgerTransactionIds = new Set<string>();
    let ledgerCashDelta: MoneyCents = 0;
    for (let index = 0; index < rawLedger.length; index += 1) {
      const entry = readSnapshotRecord(rawLedger[index], `ledger[${index}]`);
      const entryId = readSnapshotString(entry, "entryId", `ledger[${index}]`);
      const transactionId = readSnapshotString(entry, "transactionId", `ledger[${index}]`);
      if (ledgerEntryIds.has(entryId)) snapshotFail(`账本 entryId 重复 ${entryId}。`);
      ledgerEntryIds.add(entryId);
      if (ledgerTransactionIds.has(transactionId)) snapshotFail(`账本 transactionId 重复 ${transactionId}。`);
      ledgerTransactionIds.add(transactionId);
      if (entry.shopId !== shopId) snapshotFail(`账本 ${entryId} 的 shopId 不匹配。`);
      const rawTime = readSnapshotRecord(entry.gameTime, `ledger[${index}].gameTime`);
      if (
        !isNonNegativeSafeInteger(rawTime.dayIndex) ||
        !isNonNegativeSafeInteger(rawTime.minuteOfDay) ||
        rawTime.minuteOfDay >= config.getBalance().calendar.minutesPerDay
      ) snapshotFail(`账本 ${entryId} 的游戏时间非法。`);
      const type = entry.type;
      if (type !== "purchase" && type !== "sale" && type !== "expense" && type !== "upgrade" && type !== "layout" && !(foodMode && type === "food_waste")&&!(equipmentCatalog&&type==="equipment_purchase")) snapshotFail(`账本 ${entryId} 类型非法。`);
      const cashDeltaCents = entry.cashDeltaCents;
      const revenueCents = entry.revenueCents;
      const costOfGoodsSoldCents = entry.costOfGoodsSoldCents;
      const operatingExpenseCents = entry.operatingExpenseCents;
      if (!isValidSignedCents(cashDeltaCents)) snapshotFail(`账本 ${entryId} 现金变化非法。`);
      if (!isValidMoneyCents(revenueCents) || !isValidMoneyCents(costOfGoodsSoldCents) || !isValidMoneyCents(operatingExpenseCents)) snapshotFail(`账本 ${entryId} 金额字段非法。`);
      if (type === "purchase") {
        if (cashDeltaCents > 0 || revenueCents !== 0 || costOfGoodsSoldCents !== 0 || operatingExpenseCents !== 0) snapshotFail(`采购账本 ${entryId} 字段关系不一致。`);
      } else if (type === "sale") {
        if (cashDeltaCents !== revenueCents || operatingExpenseCents !== 0) snapshotFail(`销售账本 ${entryId} 字段关系不一致。`);
      } else if (type === "upgrade") {
        if (cashDeltaCents >= 0 || revenueCents !== 0 || costOfGoodsSoldCents !== 0 || operatingExpenseCents !== 0) snapshotFail(`升级账本 ${entryId} 字段关系不一致。`);
      } else if(type==="equipment_purchase"){
        if(cashDeltaCents>=0||revenueCents!==0||costOfGoodsSoldCents!==0||operatingExpenseCents!==0)snapshotFail("invalid equipment ledger");
      } else if (type === "layout") {
        if (cashDeltaCents >= 0 || revenueCents !== 0 || costOfGoodsSoldCents !== 0 || operatingExpenseCents !== 0) snapshotFail(`布局费用账本 ${entryId} 字段关系不一致。`);
      } else if (type === "food_waste") {
        if (cashDeltaCents !== 0 || revenueCents !== 0 || operatingExpenseCents !== 0) snapshotFail(`热食损耗账本 ${entryId} 字段关系不一致。`);
      } else if (revenueCents !== 0 || costOfGoodsSoldCents !== 0 || cashDeltaCents !== negateCents(operatingExpenseCents)) {
        snapshotFail(`费用账本 ${entryId} 字段关系不一致。`);
      }
      ledgerCashDelta = addCents(ledgerCashDelta, cashDeltaCents);
      ledger.append({
        entryId, transactionId, shopId, type, cashDeltaCents, revenueCents, costOfGoodsSoldCents, operatingExpenseCents,
        gameTime: { dayIndex: rawTime.dayIndex, minuteOfDay: rawTime.minuteOfDay },
      });
    }
    const expectedBalance = addCents(config.getBalance().initialFundsCents, ledgerCashDelta);
    if (expectedBalance < 0 || expectedBalance !== walletBalanceCents) snapshotFail("钱包余额与初始资金加账本现金变化不一致。");

    const rawTransactions = readSnapshotArray(root, "transactions", "快照");
    const transactions = new Map<string, EconomyTransactionRecord>();
    for (let index = 0; index < rawTransactions.length; index += 1) {
      const entry = readSnapshotRecord(rawTransactions[index], `transactions[${index}]`);
      const transactionId = readSnapshotString(entry, "transactionId", `transactions[${index}]`);
      if (transactions.has(transactionId)) snapshotFail(`交易幂等记录重复 ${transactionId}。`);
      const fingerprint = readSnapshotString(entry, "fingerprint", `transactions[${index}]`);
      const type = entry.type;
      if (type === "purchase") {
        const totalCostCents = entry.totalCostCents;
        if (!transactionId.startsWith("purchase:") || !isValidMoneyCents(totalCostCents)) snapshotFail(`采购交易记录 ${transactionId} 非法。`);
        transactions.set(transactionId, Object.freeze({ transactionId, type: "purchase", fingerprint, totalCostCents }));
      } else if (type === "sale") {
        const orderId = readSnapshotString(entry, "orderId", `transactions[${index}]`);
        const revenueCents = entry.revenueCents;
        const costOfGoodsSoldCents = entry.costOfGoodsSoldCents;
        if (transactionId !== `sale:${orderId}` || !isPositiveSafeInteger(revenueCents) || !isValidMoneyCents(costOfGoodsSoldCents)) snapshotFail(`销售交易记录 ${transactionId} 非法。`);
        const order = orders.get(orderId);
        if (order === undefined || order.status !== "completed") snapshotFail(`销售交易记录 ${transactionId} 没有对应已完成订单。`);
        transactions.set(transactionId, Object.freeze({ transactionId, type: "sale", fingerprint, orderId, revenueCents, costOfGoodsSoldCents }));
      } else if (type === "transfer") {
        const itemId = readSnapshotString(entry, "itemId", `transactions[${index}]`);
        const fromContainerId = readSnapshotString(entry, "fromContainerId", `transactions[${index}]`);
        const toContainerId = readSnapshotString(entry, "toContainerId", `transactions[${index}]`);
        const quantity = entry.quantity;
        const costCents = entry.costCents;
        try {
          config.getItem(itemId);
        } catch {
          snapshotFail(`转移交易 ${transactionId} 引用未知商品 ${itemId}。`);
        }
        if (!transactionId.startsWith("transfer:") || !expectedContainers.has(fromContainerId) || !expectedContainers.has(toContainerId) || fromContainerId === toContainerId || !isPositiveSafeInteger(quantity) || !isValidMoneyCents(costCents)) snapshotFail(`转移交易记录 ${transactionId} 非法。`);
        transactions.set(transactionId, Object.freeze({ transactionId, type: "transfer", fingerprint, itemId, fromContainerId, toContainerId, quantity, costCents }));
      } else if (type === "expense") {
        const expenseId = readSnapshotString(entry, "expenseId", `transactions[${index}]`);
        const category = entry.category;
        const amountCents = entry.amountCents;
        if (transactionId !== `expense:${expenseId}` || (category !== "wage" && category !== "rent") || !isValidMoneyCents(amountCents) || (amountCents as number) <= 0) snapshotFail(`费用交易记录 ${transactionId} 非法。`);
        transactions.set(transactionId, Object.freeze({ transactionId, type: "expense", fingerprint, expenseId, category, amountCents: amountCents as MoneyCents }));
      } else if (type === "upgrade") {
        const upgradeId = readSnapshotString(entry, "upgradeId", `transactions[${index}]`);
        const fromLevel = entry.fromLevel; const toLevel = entry.toLevel; const costCents = entry.costCents;
        const rule = config.getGrowthRule(fromLevel as number);
        if (transactionId !== `upgrade:${upgradeId}` || rule === null || fromLevel !== rule.fromLevel || toLevel !== rule.toLevel
          || !isPositiveSafeInteger(costCents) || costCents !== rule.upgradeCostCents) snapshotFail(`升级交易记录 ${transactionId} 非法。`);
        transactions.set(transactionId, Object.freeze({ transactionId, type: "upgrade", fingerprint, upgradeId,
          fromLevel: fromLevel as number, toLevel: toLevel as number, costCents: costCents as MoneyCents }));
      } else if (type === "layout") {
        const amountCents = entry.amountCents;
        const rawTargetIds = entry.targetIds;
        if (!transactionId.startsWith("layout:") || !isPositiveSafeInteger(amountCents)
          || !Array.isArray(rawTargetIds) || rawTargetIds.length === 0
          || rawTargetIds.some((targetId) => typeof targetId !== "string" || targetId.trim() === "")) {
          snapshotFail(`布局费用交易记录 ${transactionId} 非法。`);
        }
        if((rawTargetIds as string[]).some(id=>id.startsWith("rest-install:"))){
          const ordinal=ledger.getEntries().findIndex(e=>e.transactionId===transactionId);
          if(!isControlledBackroomRest(config.getStoreLayout())||rawTargetIds.length!==1||rawTargetIds[0]!==REST_INSTALL_TARGET||amountCents!==REST_INSTALL_PRICE||ordinal<0||ledger.getEntries()[ordinal]?.entryId!=="entry:"+transactionId||transactionId!==`layout:${ordinal}:${REST_INSTALL_TARGET}:${REST_INSTALL_PRICE}`||fingerprint!==JSON.stringify(["layout",shopId,ordinal,[[REST_INSTALL_TARGET,REST_INSTALL_PRICE]],[]])||Array.from(transactions.values()).some(x=>x.type==="layout"&&x.targetIds.includes(REST_INSTALL_TARGET)))snapshotFail("invalid rest installation receipt");
        }
        if((rawTargetIds as string[]).some(id=>id.startsWith("warehouse-install:"))){
          const ordinal=ledger.getEntries().findIndex(e=>e.transactionId===transactionId);
          let data:unknown;try{data=JSON.parse(fingerprint);}catch{snapshotFail("invalid warehouse receipt fingerprint");}
          const parsed=data as unknown[];
          const fees=Array.isArray(parsed)?parsed[3]:null;
          if(!isFlexibleBackroom(config.getStoreLayout())||ordinal<0||!Array.isArray(parsed)||parsed.length!==6||parsed[0]!=="layout"||parsed[1]!==shopId||parsed[2]!==ordinal||!Array.isArray(fees)||!Array.isArray(parsed[4])||parsed[4].length!==0||!isPositiveSafeInteger(parsed[5])||fees.length!==rawTargetIds.length||
            fees.some((f,i)=>!Array.isArray(f)||f.length!==2||f[0]!==rawTargetIds[i]||!isPositiveSafeInteger(f[1])||!/^warehouse-install:(?:warehouse_paid_[1-9]\d*:(?:small40|wide80)|rest_paid_[1-9]\d*:(?:rest_chair|rest_area|rest_premium))$/.test(f[0])||f[1]!==({small40:1000,wide80:2000,rest_chair:1500,rest_area:3500,rest_premium:7000} as Record<string,number>)[f[0].split(":")[2]])||fees.reduce((sum,f)=>sum+f[1],0)!==amountCents||transactionId!==`layout:${ordinal}:${rawTargetIds.join("+")}:${amountCents}`||
            Array.from(transactions.values()).some(x=>x.type==="layout"&&x.targetIds.some(id=>rawTargetIds.includes(id))))snapshotFail("invalid warehouse installation receipt");
        }
        transactions.set(transactionId, Object.freeze({
          transactionId, type: "layout", fingerprint, amountCents: amountCents as MoneyCents,
          targetIds: Object.freeze([...(rawTargetIds as string[])]),
        }));
      } else if(equipmentCatalog&&type==="equipment_purchase"){
        requireExactFoodFields(entry,["transactionId","type","fingerprint","purchaseId","shopId","equipmentId","slotId","instanceId","amountCents","gameTime"],transactionId);
        const purchaseId=readSnapshotString(entry,"purchaseId",transactionId),device=equipmentCatalog.checkoutDevice,slotId=getCheckoutDeviceSlotId(config),instanceId=shopId+":"+slotId+":"+device.equipmentId;
        const stamp=readSnapshotRecord(entry.gameTime,transactionId+".gameTime");
        requireExactFoodFields(stamp,["dayIndex","minuteOfDay"],transactionId+".gameTime");
        const expected=JSON.stringify([equipmentCatalog.revision,shopId,device.equipmentId,slotId,device.priceCents,purchaseId]);
        if(!slotId||transactionId!=="equipment_purchase:"+purchaseId||entry.shopId!==shopId||entry.equipmentId!==device.equipmentId||entry.slotId!==slotId||entry.instanceId!==instanceId||entry.amountCents!==device.priceCents||fingerprint!==expected||!isNonNegativeSafeInteger(stamp.dayIndex)||!isNonNegativeSafeInteger(stamp.minuteOfDay)||stamp.minuteOfDay>=config.getBalance().calendar.minutesPerDay)snapshotFail("invalid equipment purchase");
        const record:EquipmentPurchaseTransactionRecord={transactionId,type,fingerprint,purchaseId,shopId,equipmentId:device.equipmentId,slotId:slotId!,instanceId,amountCents:device.priceCents,gameTime:{dayIndex:stamp.dayIndex as number,minuteOfDay:stamp.minuteOfDay as number}};
        transactions.set(transactionId,Object.freeze(record));
      } else if (foodMode && type === "food_prepare") {
        requireExactFoodFields(entry, ["transactionId", "type", "fingerprint", "orderId", "recipeId", "customerId", "containerId", "outputItemId", "unitPriceCents", "costCents", "ingredients", "gameTime"], transactionId);
        const orderId = readSnapshotString(entry, "orderId", transactionId);
        const recipeId = readSnapshotString(entry, "recipeId", transactionId);
        const customerId = readSnapshotString(entry, "customerId", transactionId);
        const containerId = readSnapshotString(entry, "containerId", transactionId);
        const outputItemId = readSnapshotString(entry, "outputItemId", transactionId);
        const recipe = getFoodRecipe(recipeId);
        const unitPriceCents = entry.unitPriceCents;
        const costCents = entry.costCents;
        const start = readSnapshotRecord(entry.gameTime, transactionId + ".gameTime");
        requireExactFoodFields(start, ["dayIndex", "minuteOfDay"], transactionId + ".gameTime");
        if (transactionId !== `food_prepare:${orderId}` || fingerprint !== foodPrepareFingerprint({ orderId, recipeId, customerId, containerId })
          || !shop.shelfContainerIds.includes(containerId) || recipe.outputItemId !== outputItemId
          || !isPositiveSafeInteger(unitPriceCents) || unitPriceCents < shop.retailPriceMinCents || unitPriceCents > shop.retailPriceMaxCents
          || !isValidMoneyCents(costCents) || !isNonNegativeSafeInteger(start.dayIndex) || !isNonNegativeSafeInteger(start.minuteOfDay)
          || start.minuteOfDay >= config.getBalance().calendar.minutesPerDay) snapshotFail("invalid food preparation");
        const rawInputs = readSnapshotArray(entry, "ingredients", transactionId);
        if (rawInputs.length !== recipe.ingredients.length) snapshotFail("food ingredient count");
        const ingredients = rawInputs.map((rawInput, i) => {
          const input = readSnapshotRecord(rawInput, transactionId + ".ingredients");
          requireExactFoodFields(input, ["itemId", "quantity", "costCents"], transactionId + ".ingredients");
          const reference = recipe.ingredients[i]!;
          if (input.itemId !== reference.itemId || input.quantity !== reference.quantity || !isValidMoneyCents(input.costCents)
            || input.costCents !== multiplyCents(config.getItem(reference.itemId).basePurchasePriceCents, reference.quantity)) snapshotFail("food ingredient mismatch");
          return Object.freeze({ itemId: reference.itemId, quantity: reference.quantity, costCents: input.costCents });
        });
        if (sumCents(ingredients.map(i => i.costCents)) !== costCents) snapshotFail("food ingredient cost mismatch");
        transactions.set(transactionId, Object.freeze({ transactionId, type, fingerprint, orderId, recipeId, customerId, containerId, outputItemId, unitPriceCents, costCents, ingredients: Object.freeze(ingredients), gameTime: Object.freeze({ dayIndex: start.dayIndex, minuteOfDay: start.minuteOfDay }) }));
      } else if (foodMode && type === "food_ready") {
        requireExactFoodFields(entry, ["transactionId", "type", "fingerprint", "orderId", "gameTime"], transactionId);
        const orderId = readSnapshotString(entry, "orderId", transactionId);
        const ready = readSnapshotRecord(entry.gameTime, transactionId + ".gameTime");
        requireExactFoodFields(ready, ["dayIndex", "minuteOfDay"], transactionId + ".gameTime");
        if (transactionId !== `food_ready:${orderId}` || fingerprint !== JSON.stringify(["food_ready", orderId])
          || !isNonNegativeSafeInteger(ready.dayIndex) || !isNonNegativeSafeInteger(ready.minuteOfDay)
          || ready.minuteOfDay >= config.getBalance().calendar.minutesPerDay) snapshotFail("invalid food ready");
        transactions.set(transactionId, Object.freeze({ transactionId, type, fingerprint, orderId, gameTime: Object.freeze({ dayIndex: ready.dayIndex, minuteOfDay: ready.minuteOfDay }) }));
      } else if (foodMode && type === "food_waste") {
        requireExactFoodFields(entry, ["transactionId", "type", "fingerprint", "orderId", "costCents"], transactionId);
        const orderId = readSnapshotString(entry, "orderId", transactionId);
        const costCents = entry.costCents;
        if (transactionId !== `food_waste:${orderId}` || fingerprint !== JSON.stringify(["food_waste", orderId]) || !isValidMoneyCents(costCents)) snapshotFail("invalid food waste");
        transactions.set(transactionId, Object.freeze({ transactionId, type, fingerprint, orderId, costCents }));
      } else {
        snapshotFail(`交易记录 ${transactionId} 类型非法。`);
      }
    }
    for (const entry of ledger.getEntries()) {
      const record = transactions.get(entry.transactionId);
      if (record === undefined || record.type !== entry.type) snapshotFail(`账本 ${entry.entryId} 缺少对应幂等记录。`);
      if (record.type === "purchase") {
        if (entry.type !== "purchase" || entry.cashDeltaCents !== negateCents(record.totalCostCents)) snapshotFail(`采购账本 ${entry.entryId} 与交易金额不一致。`);
      } else if (record.type === "sale") {
        if (entry.type !== "sale" || entry.revenueCents !== record.revenueCents || entry.costOfGoodsSoldCents !== record.costOfGoodsSoldCents) snapshotFail(`销售账本 ${entry.entryId} 与交易金额不一致。`);
      } else if (record.type === "expense") {
        if (entry.type !== "expense" || entry.cashDeltaCents !== negateCents(record.amountCents) || entry.operatingExpenseCents !== record.amountCents) snapshotFail(`费用账本 ${entry.entryId} 与交易金额不一致。`);
      } else if (record.type === "upgrade") {
        if (entry.type !== "upgrade" || entry.cashDeltaCents !== negateCents(record.costCents)) snapshotFail(`升级账本 ${entry.entryId} 与交易金额不一致。`);
      } else if(record.type==="equipment_purchase"){
        if(entry.type!=="equipment_purchase"||entry.cashDeltaCents!==negateCents(record.amountCents)||entry.gameTime.dayIndex!==record.gameTime.dayIndex||entry.gameTime.minuteOfDay!==record.gameTime.minuteOfDay||entry.entryId!=="entry:"+record.transactionId)snapshotFail("equipment ledger mismatch");
      } else if (record.type === "layout") {
        if (entry.type !== "layout" || entry.cashDeltaCents !== negateCents(record.amountCents)) snapshotFail(`布局费用账本 ${entry.entryId} 与交易金额不一致。`);
      } else if (record.type === "food_waste") {
        if (entry.type !== "food_waste" || entry.costOfGoodsSoldCents !== record.costCents) snapshotFail("food waste ledger mismatch");
      }
    }
    for (const record of transactions.values()) {
      if ((record.type === "purchase" || record.type === "sale" || record.type === "expense" || record.type === "upgrade" || record.type === "layout" || record.type === "food_waste" || record.type==="equipment_purchase") && !ledgerTransactionIds.has(record.transactionId)) snapshotFail(`交易记录 ${record.transactionId} 缺少账本记录。`);
    }
    for (const rule of config.getGrowthRules().rules) {
      if (rule.toLevel <= shopLevel) {
        let applied = false;
        transactions.forEach((record) => { if (record.type === "upgrade" && record.fromLevel === rule.fromLevel && record.toLevel === rule.toLevel && record.costCents === rule.upgradeCostCents) applied = true; });
        if (!applied) snapshotFail(`门店等级 ${shopLevel} 缺少等级 ${rule.fromLevel}→${rule.toLevel} 的升级交易。`);
        for (const equipmentId of rule.unlockEquipmentIds) if (!equipmentIds.includes(equipmentId)) snapshotFail(`门店等级 ${shopLevel} 缺少已解锁设备 ${equipmentId}。`);
      }
    }
    transactions.forEach((record) => { if (record.type === "upgrade" && record.toLevel > shopLevel) snapshotFail(`门店等级 ${shopLevel} 含超出等级的升级交易。`); });
    const allowedEquipment = new Set(shop.initialEquipmentIds);
    for (const rule of config.getGrowthRules().rules) if (rule.toLevel <= shopLevel) for (const equipmentId of rule.unlockEquipmentIds) allowedEquipment.add(equipmentId);
    if(equipmentCatalog){
      const records=Array.from(transactions.values()).filter((row):row is EquipmentPurchaseTransactionRecord=>row.type==="equipment_purchase");
      if(records.length>1)snapshotFail("duplicate equipment installation");
      const installs=readSnapshotArray(root,"installedCheckoutDevices","快照"),expected=records.map(row=>({instanceId:row.instanceId,equipmentId:row.equipmentId,slotId:row.slotId,purchaseTransactionId:row.transactionId}));
      if(installs.length!==expected.length||installs.some((row,index)=>{const actual=readSnapshotRecord(row,"installedCheckoutDevices");const e=expected[index]!;return Object.keys(actual).length!==4||actual.instanceId!==e.instanceId||actual.equipmentId!==e.equipmentId||actual.slotId!==e.slotId||actual.purchaseTransactionId!==e.purchaseTransactionId;}))snapshotFail("equipment installation mismatch");
      for(const row of records)allowedEquipment.add(row.equipmentId);
      if(equipmentIds.includes(equipmentCatalog.checkoutDevice.equipmentId)!==(records.length===1))snapshotFail("equipment capability mismatch");
    }
    if(equipmentCatalog&&(equipmentIds.length!==allowedEquipment.size||Array.from(allowedEquipment).some(id=>!equipmentIds.includes(id))))snapshotFail("equipment capability projection incomplete");
    for (const equipmentId of equipmentIds) if (!allowedEquipment.has(equipmentId)) snapshotFail(`门店等级 ${shopLevel} 含未解锁设备 ${equipmentId}。`);
    for (const order of orders.values()) {
      if (order.status === "completed" && !transactions.has(`sale:${order.orderId}`)) snapshotFail(`已完成订单 ${order.orderId} 缺少销售交易记录。`);
    }

    if (foodMode) {
      const orderByFood = new Map<string, FoodPreparationTransactionRecord>();
      const pendingCounts = new Map<string, number>();
      const readyCost = new Map<string, number>();
      for (const record of transactions.values()) {
        if (record.type !== "food_prepare") continue;
        const prep = record;
        orderByFood.set(prep.orderId, prep);
        const ready = transactions.get(`food_ready:${prep.orderId}`);
        const waste = transactions.get(`food_waste:${prep.orderId}`);
        const order = orders.get(prep.orderId);
        if (ready === undefined) {
          if (order !== undefined) snapshotFail("food order without actual preparation finish");
          if (waste === undefined) pendingCounts.set(prep.containerId, (pendingCounts.get(prep.containerId) ?? 0) + 1);
          if (waste?.type === "food_waste" && waste.costCents !== prep.costCents) snapshotFail("cooking waste not equal to consumed ingredients");
        } else {
          if (ready.type !== "food_ready" || compareFoodTime(ready.gameTime, prep.gameTime) < 0 || !order || order.customerId !== prep.customerId
            || order.lines.length !== 1 || order.lines[0]!.itemId !== prep.outputItemId || order.lines[0]!.containerId !== prep.containerId
            || order.lines[0]!.quantity !== 1 || order.lines[0]!.unitPriceCents !== prep.unitPriceCents) snapshotFail("food ready order mismatch");
          if ((waste !== undefined) !== (order.status === "cancelled")) snapshotFail("food waste cancellation mismatch");
          if (order.status === "reserved" || order.status === "serving") {
            const key = prep.containerId + "\u0000" + prep.outputItemId;
            readyCost.set(key, addCents(readyCost.get(key) ?? 0, prep.costCents));
          } else {
            const realised = order.status === "completed" ? transactions.get(`sale:${prep.orderId}`) : waste;
            const realisedCost = realised?.type === "sale" ? realised.costOfGoodsSoldCents : realised?.type === "food_waste" ? realised.costCents : null;
            if (realisedCost !== prep.costCents || (realised?.type === "sale" && realised.revenueCents !== prep.unitPriceCents)) snapshotFail("food realised cost or revenue not equal to locked ingredients/price");
          }
        }
        const wasteEntry = waste ? ledger.getEntries().find(e => e.transactionId === waste.transactionId) : undefined;
        if (waste && (!wasteEntry || compareFoodTime(wasteEntry.gameTime, ready?.type === "food_ready" ? ready.gameTime : prep.gameTime) < 0)) snapshotFail("food waste time mismatch");
      }
      for (const tx of transactions.values()) if ((tx.type === "food_ready" || tx.type === "food_waste") && !orderByFood.has(tx.orderId)) snapshotFail("food transaction missing preparation");
      for (const order of orders.values()) for (const line of order.lines) {
        const item = config.getItem(line.itemId);
        if (isFoodIngredient(item) || (isPreparedMeal(item) && !orderByFood.has(order.orderId))) snapshotFail("unprepared meal order");
      }
      for (const container of containers.values()) {
        const pending = pendingCounts.get(container.containerId) ?? 0;
        if (pending && (!shelfCategoryAllowances.get(container.containerId)?.includes(PREPARED_FOOD_CATEGORY) || container.getTotalQuantity() + pending > container.getCapacity())) snapshotFail("pending food exceeds station capacity");
        for (const item of container.getRecords()) {
          const def = config.getItem(item.itemId);
          if (isFoodIngredient(def) && (container.kind !== "warehouse" || item.totalCostCents !== multiplyCents(def.basePurchasePriceCents, item.quantity))) snapshotFail("ingredient stock value or location invalid");
          if (isPreparedMeal(def)) {
            const costKey = container.containerId + "\u0000" + item.itemId;
            if (container.kind !== "shelf" || !shelfCategoryAllowances.get(container.containerId)?.includes(PREPARED_FOOD_CATEGORY) || item.quantity !== item.reservedQuantity
              || readyCost.get(costKey) !== item.totalCostCents) snapshotFail("prepared stock must belong to finished reserved orders");
          }
        }
      }
    }
    return new ShopEconomy(
      config, shopId, shopLevel, equipmentIds, new Wallet(walletBalanceCents), ledger, containers, orders, retailPrices, transactions, shelfCategoryAllowances,
    );
  }
}
