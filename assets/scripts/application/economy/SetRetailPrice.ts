import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { SetRetailPriceCommand, SetRetailPriceResult } from "../../domain/shop/ShopState";

export type { SetRetailPriceCommand, SetRetailPriceResult } from "../../domain/shop/ShopState";

/** 调整门店实际售价；只改经营状态，不修改静态商品定义。 */
export class SetRetailPrice {
  public constructor(private readonly economy: ShopEconomy) {}

  public execute(command: SetRetailPriceCommand): SetRetailPriceResult {
    return this.economy.setRetailPrice(command);
  }
}
