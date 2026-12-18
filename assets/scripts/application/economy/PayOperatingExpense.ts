import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { GameTime } from "../../domain/time/GameTime";
import type { PayOperatingExpenseCommand, PayOperatingExpenseResult } from "../../domain/shop/ShopState";

/** TASK-008A：经营费用只通过统一经济核心的费用事务支付，不直接修改钱包。 */
export class PayOperatingExpense {
  public constructor(private readonly economy: ShopEconomy) {}
  public execute(command: PayOperatingExpenseCommand, gameTime: GameTime): PayOperatingExpenseResult {
    return this.economy.payOperatingExpense(command, gameTime);
  }
}
