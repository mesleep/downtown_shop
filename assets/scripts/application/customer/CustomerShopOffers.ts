import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShelfOffer } from "../../domain/customer/CustomerSimulation";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";

/**
 * 顾客只读报价适配：仅陈列在货架上的商品可售，available=库存−预留且不小于0；
 * 实际售价实时读取。不调用任何经济写用例，不持有可修改引用。
 */
export type CustomerPriceResolver = (containerId: string, itemId: string, basePriceCents: number) => number;

export function readCustomerShelfOffers(
  economy: ShopEconomy,
  config: GameConfigRegistry,
  shopId: string,
  /** TASK-011D/012E：有效售价（基础零售价 → 店内区域装饰 → 最终上下限裁剪）；缺省用实际零售价。 */
  effectivePriceCents?: CustomerPriceResolver,
): readonly ShelfOffer[] {
  const shop = config.getShop(shopId);
  const offers: ShelfOffer[] = [];
  for (const shelfId of shop.shelfContainerIds) {
    for (const item of config.getItems()) {
      const record = economy.getInventoryRecord(shelfId, item.id);
      if (record === null || record.quantity <= 0) continue;
      const basePrice = economy.getRetailPrice(item.id);
      const actualPriceCents = effectivePriceCents === undefined ? basePrice : effectivePriceCents(shelfId, item.id, basePrice);
      offers.push({
        itemId: item.id,
        categoryId: item.categoryId,
        referencePriceCents: item.referenceRetailPriceCents,
        actualPriceCents,
        availableQuantity: Math.max(0, record.quantity - record.reservedQuantity),
        containerId: shelfId,
      });
    }
  }
  return offers;
}
