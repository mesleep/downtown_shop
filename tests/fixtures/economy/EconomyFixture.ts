import { BeginServingOrder } from "../../../assets/scripts/application/economy/BeginServingOrder";
import { CancelSaleOrder } from "../../../assets/scripts/application/economy/CancelSaleOrder";
import { CheckoutOrder } from "../../../assets/scripts/application/economy/CheckoutOrder";
import { PurchaseStock } from "../../../assets/scripts/application/economy/PurchaseStock";
import { ReserveSaleOrder } from "../../../assets/scripts/application/economy/ReserveSaleOrder";
import { SetRetailPrice } from "../../../assets/scripts/application/economy/SetRetailPrice";
import { TransferStock } from "../../../assets/scripts/application/economy/TransferStock";
import type { GameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigRegistry";
import { buildGameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigValidator";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import type {
  BeginServingOrderResult,
  CancelSaleOrderResult,
  CheckoutOrderResult,
  PurchaseStockCommand,
  PurchaseStockResult,
  ReserveSaleOrderCommand,
  ReserveSaleOrderResult,
  SetRetailPriceResult,
  TransferStockResult,
} from "../../../assets/scripts/domain/shop/ShopState";
import type { GameTime } from "../../../assets/scripts/domain/time/GameTime";
import { readProductionConfigRaw, TEST_GAME_CONFIG } from "../config/ProductionConfigFixture";

export const SHOP_ID = "shop_main";
export const WAREHOUSE_ID = "warehouse_main";
export const SNACK_SHELF = "shop_shelf_snacks";
export const DAILY_SHELF = "shop_shelf_daily";
export const STATIONERY_SHELF = "shop_shelf_stationery";
export const WATER = "item_bottled_water";
export const SPICY = "item_spicy_snack";
export const DAY0_MORNING: GameTime = { dayIndex: 0, minuteOfDay: 600 };
export const DAY0_NOON: GameTime = { dayIndex: 0, minuteOfDay: 720 };
export const DAY1_MORNING: GameTime = { dayIndex: 1, minuteOfDay: 600 };

export function purchase(
  economy: ShopEconomy,
  purchaseId: string,
  lines: PurchaseStockCommand["lines"],
  gameTime: GameTime = DAY0_MORNING,
  supplierId = "supplier_market",
): PurchaseStockResult {
  return new PurchaseStock(economy).execute({ purchaseId, shopId: SHOP_ID, supplierId, lines }, gameTime);
}

export function transfer(
  economy: ShopEconomy,
  transferId: string,
  itemId: string,
  fromContainerId: string,
  toContainerId: string,
  quantity: number,
): TransferStockResult {
  return new TransferStock(economy).execute({
    transferId, shopId: SHOP_ID, itemId, fromContainerId, toContainerId, quantity,
  });
}

export function setPrice(economy: ShopEconomy, itemId: string, priceCents: number): SetRetailPriceResult {
  return new SetRetailPrice(economy).execute({ shopId: SHOP_ID, itemId, priceCents });
}

export function reserve(
  economy: ShopEconomy,
  orderId: string,
  lines: ReserveSaleOrderCommand["lines"],
  customerId = "customer_test",
): ReserveSaleOrderResult {
  return new ReserveSaleOrder(economy).execute({ orderId, shopId: SHOP_ID, customerId, lines });
}

export function beginServing(economy: ShopEconomy, orderId: string): BeginServingOrderResult {
  return new BeginServingOrder(economy).execute({ orderId });
}

export function cancel(economy: ShopEconomy, orderId: string): CancelSaleOrderResult {
  return new CancelSaleOrder(economy).execute({ orderId });
}

export function checkout(
  economy: ShopEconomy,
  orderId: string,
  gameTime: GameTime = DAY0_MORNING,
): CheckoutOrderResult {
  return new CheckoutOrder(economy).execute({ orderId }, gameTime);
}

/** 仅测试用：从正式原始 JSON 深拷贝并修改，经真实校验器得到扩展配置。 */
export function buildTestConfigWith(
  mutate: (
    manifest: Record<string, unknown>,
    collections: Map<string, Record<string, unknown>>,
  ) => void,
): GameConfigRegistry {
  const raw = readProductionConfigRaw();
  const manifest = JSON.parse(JSON.stringify(raw.manifest)) as Record<string, unknown>;
  const collections = new Map<string, Record<string, unknown>>();
  for (const [name, value] of raw.collections) {
    collections.set(name, JSON.parse(JSON.stringify(value)) as Record<string, unknown>);
  }
  // TASK-006A 之前的经济/配置案例保留历史参数；正式数值新案例显式使用正式配置。
  const legacyBalance = collections.get("balance") as { balance: Record<string, unknown> };
  legacyBalance.balance.initialFundsCents = 300000;
  legacyBalance.balance.moveSpeedUnitsPerSecond = 128;
  mutate(manifest, collections);
  return buildGameConfigRegistry(manifest, collections);
}

export function withPurchasePrice(itemId: string, purchasePriceCents: number): GameConfigRegistry {
  return buildTestConfigWith((_manifest, collections) => {
    const items = (collections.get("items") as { items: Array<Record<string, unknown>> }).items;
    const item = items.find((candidate) => candidate.id === itemId);
    if (item === undefined) throw new Error(`fixture item missing: ${itemId}`);
    item.basePurchasePriceCents = purchasePriceCents;
  });
}

export function createEconomy(config: GameConfigRegistry = TEST_GAME_CONFIG): ShopEconomy {
  return ShopEconomy.createNew(config);
}
