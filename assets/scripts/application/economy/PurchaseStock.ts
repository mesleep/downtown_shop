import type { GameTime } from "../../domain/time/GameTime";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { PurchaseStockCommand, PurchaseStockResult } from "../../domain/shop/ShopState";

export type { PurchaseStockCommand, PurchaseStockResult } from "../../domain/shop/ShopState";

/** 即时到货采购用例；价格、资金与入库在同一聚合事务中结算。 */
export class PurchaseStock {
  public constructor(private readonly economy: ShopEconomy) {}

  public execute(command: PurchaseStockCommand, gameTime: GameTime): PurchaseStockResult {
    return this.economy.purchaseStock(command, gameTime);
  }
}
