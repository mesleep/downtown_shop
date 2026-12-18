import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { CancelSaleOrderCommand, CancelSaleOrderResult } from "../../domain/shop/ShopState";

export type { CancelSaleOrderCommand, CancelSaleOrderResult } from "../../domain/shop/ShopState";

/** 顾客离开/取消选购：释放全部预留，不产生收入或账本记录。 */
export class CancelSaleOrder {
  public constructor(private readonly economy: ShopEconomy) {}

  public execute(command: CancelSaleOrderCommand): CancelSaleOrderResult {
    return this.economy.cancelSaleOrder(command);
  }
}
