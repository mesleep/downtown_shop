import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";

/** 自动补货计划只读生成；真正库存/价格写入由 ExecuteAutomaticRestock 调用现有核心。 */
export type AutomaticPricingMode = "reference" | "keep";
export interface AutomaticRestockLine {
  readonly itemId: string;
  readonly toContainerId: string;
  readonly quantity: number;
}
export interface AutomaticRestockPlan {
  readonly shopId: string;
  readonly pricingMode: AutomaticPricingMode;
  readonly lines: readonly AutomaticRestockLine[];
  readonly totalQuantity: number;
}

/** 展示层公平起量：TUNING，仅用于首轮/补低库存，余量继续按确定性轮转分配。 */
export const AUTO_RESTOCK_INITIAL_DISPLAY_TARGET = 10;

/**
 * 门店范围确定性分轮自动补货计划。
 * 可转移量只取仓库 quantity；货架预留不会被移动，货架剩余容量取整架共享容量。
 * 轮转一单位分配，避免首个商品占满全部容量；同配置/同库存结果固定，无随机。
 */
export function planAutomaticRestock(
  economy: ShopEconomy,
  config: GameConfigRegistry,
  shopId: string,
  pricingMode: AutomaticPricingMode = "reference",
): AutomaticRestockPlan {
  const shop = config.getShop(shopId);
  const items = config.getItems();
  const shelves = [...shop.shelfContainerIds];
  const stockLeft = new Map(items.map((item) => [item.id, economy.getInventoryRecord(shop.warehouseContainerId, item.id)?.quantity ?? 0]));
  const spaceLeft = new Map<string, number>();
  const shelfCapacity = shelves.reduce((max, id) => Math.max(max, economy.getContainerCapacity(id)), 0);
  // 货架容量由该容器全部商品实际数量之和占用，不能通过单一探测商品读取。
  for (const shelfId of shelves) {
    let used = 0;
    for (const item of items) used += economy.getInventoryRecord(shelfId, item.id)?.quantity ?? 0;
    spaceLeft.set(shelfId, Math.max(0, economy.getContainerCapacity(shelfId) - used));
  }
  const allocation = new Map<string, number>();
  const remainingForItem = (itemId: string): number => stockLeft.get(itemId) ?? 0;
  const availableOnShelves = (itemId: string): number => {
    let total = 0;
    for (const shelfId of shelves) {
      const record = economy.getInventoryRecord(shelfId, itemId);
      if (record !== null) total += Math.max(0, record.quantity - record.reservedQuantity);
    }
    return total;
  };
  const totalSpace = (): number => Array.from(spaceLeft.values()).reduce((sum, value) => sum + value, 0);
  const allocateOne = (itemId: string): boolean => {
    if (remainingForItem(itemId) <= 0) return false;
    let chosen: string | null = null;
    let best = 0;
    for (const shelfId of shelves) {
      const space = spaceLeft.get(shelfId) ?? 0;
      // TASK-025：换型后的专架品类限制与容量限制走同一经营规则，不能先规划再失败。
      if (space > 0 && !economy.isShelfItemAllowed(shelfId, itemId)) continue;
      if (space > best) { best = space; chosen = shelfId; }
    }
    if (chosen === null) return false;
    stockLeft.set(itemId, remainingForItem(itemId) - 1);
    spaceLeft.set(chosen, best - 1);
    const key = `${chosen}\u0000${itemId}`;
    allocation.set(key, (allocation.get(key) ?? 0) + 1);
    return true;
  };
  const out = items.filter((item) => availableOnShelves(item.id) === 0);
  const low = items.filter((item) => availableOnShelves(item.id) > 0 && availableOnShelves(item.id) <= Math.max(1, Math.floor(shelfCapacity * 0.25)));
  const giveUntil = (candidates: readonly { id: string }[], target: number): void => {
    let progressed = true;
    while (progressed && totalSpace() > 0) {
      progressed = false;
      for (const item of candidates) {
        if ((allocation.get(`*${item.id}`) ?? 0) >= target) continue;
        if (remainingForItem(item.id) === 0) continue;
        // per-item quota uses global key, actual stockLeft decremented on success.
        if (allocateOne(item.id)) {
          allocation.set(`*${item.id}`, (allocation.get(`*${item.id}`) ?? 0) + 1);
          progressed = true;
        }
      }
    }
  };
  // Stage 1: 当前无可售库存优先获得起量陈列；Stage 2: 低库存补到起量目标。
  giveUntil(out, Math.min(AUTO_RESTOCK_INITIAL_DISPLAY_TARGET, shelfCapacity));
  for (const item of low) {
    const current = availableOnShelves(item.id);
    const key = `*${item.id}`;
    allocation.set(key, 0);
    let need = Math.max(0, AUTO_RESTOCK_INITIAL_DISPLAY_TARGET - current);
    while (need > 0 && totalSpace() > 0 && remainingForItem(item.id) > 0) {
      if (!allocateOne(item.id)) break;
      allocation.set(key, (allocation.get(key) ?? 0) + 1);
      need -= 1;
    }
  }
  // Stage 3: 余量继续轮转所有尚有仓库库存的商品，直到仓库对应库存或货架容量用尽。
  while (totalSpace() > 0) {
    let progressed = false;
    for (const item of items) if (allocateOne(item.id)) progressed = true;
    if (!progressed) break;
  }
  const lines: AutomaticRestockLine[] = [];
  let totalQuantity = 0;
  for (const shelfId of shelves) for (const item of items) {
    const quantity = allocation.get(`${shelfId}\u0000${item.id}`) ?? 0;
    if (quantity > 0) { lines.push({ itemId: item.id, toContainerId: shelfId, quantity }); totalQuantity += quantity; }
  }
  return { shopId, pricingMode, lines, totalQuantity };
}
