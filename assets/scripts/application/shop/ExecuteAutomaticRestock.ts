import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { SetRetailPrice } from "../economy/SetRetailPrice";
import { TransferStock } from "../economy/TransferStock";
import type { AutomaticPricingMode, AutomaticRestockPlan } from "./AutomaticRestockPlanner";

export interface AutomaticRestockFailure { readonly stage: "transfer" | "price"; readonly itemId: string; readonly containerId?: string; readonly reason: string; }
export interface AutomaticRestockPriceResult { readonly itemId: string; readonly mode: AutomaticPricingMode; readonly priceCents: number; readonly applied: boolean; readonly error?: string; }
export interface AutomaticRestockResult {
  readonly planId: string;
  readonly restockedQuantity: number;
  readonly restockedItemCount: number;
  readonly remainingWarehouseQuantity: number;
  readonly pricing: readonly AutomaticRestockPriceResult[];
  readonly failures: readonly AutomaticRestockFailure[];
  readonly fullySuccessful: boolean;
}

/**
 * 逐项执行已规划补货：每次转移走 TransferStock，每个实际成功上架的商品最多一次 SetRetailPrice。
 * 无整体原子事务；结果明确披露成功数量、部分失败和定价失败，不伪报全部成功。
 */
export class ExecuteAutomaticRestock {
  public constructor(private readonly economy: ShopEconomy, private readonly config: GameConfigRegistry) {}

  public execute(plan: AutomaticRestockPlan, planId: string): AutomaticRestockResult {
    const shop = this.config.getShop(plan.shopId);
    let restockedQuantity = 0;
    const restockedItems = new Set<string>();
    const pricing: AutomaticRestockPriceResult[] = [];
    const failures: AutomaticRestockFailure[] = [];
    for (let index = 0; index < plan.lines.length; index += 1) {
      const line = plan.lines[index]!;
      if (!shop.shelfContainerIds.includes(line.toContainerId)) {
        failures.push({ stage: "transfer", itemId: line.itemId, containerId: line.toContainerId, reason: "该容器不是本门店合法货架。" });
        continue;
      }
      try {
        const result = new TransferStock(this.economy).execute({
          transferId: `${planId}:transfer:${index}`,
          shopId: plan.shopId,
          itemId: line.itemId,
          fromContainerId: shop.warehouseContainerId,
          toContainerId: line.toContainerId,
          quantity: line.quantity,
        });
        if (!result.idempotent) restockedQuantity += line.quantity;
        restockedItems.add(line.itemId);
      } catch (error: unknown) {
        failures.push({ stage: "transfer", itemId: line.itemId, containerId: line.toContainerId, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    for (const itemId of Array.from(restockedItems).sort((a, b) => a.localeCompare(b))) {
      if (plan.pricingMode === "keep") {
        pricing.push({ itemId, mode: "keep", priceCents: this.economy.getRetailPrice(itemId), applied: false });
        continue;
      }
      const item = this.config.getItem(itemId);
      try {
        const result = new SetRetailPrice(this.economy).execute({ shopId: plan.shopId, itemId, priceCents: item.referenceRetailPriceCents });
        pricing.push({ itemId, mode: "reference", priceCents: result.priceCents, applied: true });
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        pricing.push({ itemId, mode: "reference", priceCents: this.economy.getRetailPrice(itemId), applied: false, error: reason });
        failures.push({ stage: "price", itemId, reason });
      }
    }
    let remainingWarehouseQuantity = 0;
    for (const item of this.config.getItems()) remainingWarehouseQuantity += this.economy.getInventoryRecord(shop.warehouseContainerId, item.id)?.quantity ?? 0;
    return { planId, restockedQuantity, restockedItemCount: restockedItems.size, remainingWarehouseQuantity, pricing, failures, fullySuccessful: failures.length === 0 };
  }
}
