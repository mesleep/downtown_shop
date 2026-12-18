import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { BeginServingOrderCommand, BeginServingOrderResult } from "../../domain/shop/ShopState";

export type { BeginServingOrderCommand, BeginServingOrderResult } from "../../domain/shop/ShopState";

/** 收银开始：把 reserved 订单合法推进到 serving，之后才允许结算。 */
export class BeginServingOrder {
  public constructor(private readonly economy: ShopEconomy) {}

  public execute(command: BeginServingOrderCommand): BeginServingOrderResult {
    return this.economy.beginServingOrder(command);
  }
}
