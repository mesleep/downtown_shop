import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { ReserveSaleOrderCommand, ReserveSaleOrderResult } from "../../domain/shop/ShopState";

export type { ReserveSaleOrderCommand, ReserveSaleOrderResult } from "../../domain/shop/ShopState";

/** 顾客选中商品：只预留货架库存并锁定售价，尚不确认收入。 */
export class ReserveSaleOrder {
  public constructor(private readonly economy: ShopEconomy) {}

  public execute(command: ReserveSaleOrderCommand): ReserveSaleOrderResult {
    return this.economy.reserveSaleOrder(command);
  }
}
