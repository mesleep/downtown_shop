import type { GameTime } from "../../domain/time/GameTime";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { CheckoutOrderCommand, CheckoutOrderResult } from "../../domain/shop/ShopState";

export type { CheckoutOrderCommand, CheckoutOrderResult } from "../../domain/shop/ShopState";

/** 收银结算用例：自动按锁定价格算款，不接真实支付，不实现找零算术题。 */
export class CheckoutOrder {
  public constructor(private readonly economy: ShopEconomy) {}

  public execute(command: CheckoutOrderCommand, gameTime: GameTime): CheckoutOrderResult {
    return this.economy.checkoutOrder(command, gameTime);
  }
}
