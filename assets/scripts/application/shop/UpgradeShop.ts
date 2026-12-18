import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { GameTime } from "../../domain/time/GameTime";
import type { UpgradeShopCommand, UpgradeShopResult } from "../../domain/shop/ShopState";

/** TASK-008B：门店升级经统一经济事务扣款，不直接修改等级/设备/容量。 */
export class UpgradeShop {
  public constructor(private readonly economy: ShopEconomy) {}
  public execute(command: UpgradeShopCommand, gameTime: GameTime): UpgradeShopResult {
    return this.economy.upgradeShop(command, gameTime);
  }
}
