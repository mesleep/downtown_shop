import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { TransferStockCommand, TransferStockResult } from "../../domain/shop/ShopState";

export type { TransferStockCommand, TransferStockResult } from "../../domain/shop/ShopState";

/** 仓库/货架之间补货与下架用例；成本随货、不产生采购支出或销售收入。 */
export class TransferStock {
  public constructor(private readonly economy: ShopEconomy) {}

  public execute(command: TransferStockCommand): TransferStockResult {
    return this.economy.transferStock(command);
  }
}
