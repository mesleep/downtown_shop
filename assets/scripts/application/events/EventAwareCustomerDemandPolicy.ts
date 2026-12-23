import type {
  CustomerDemandAssessment,
  CustomerDemandPolicy,
  ShelfOffer,
} from "../../domain/customer/CustomerSimulation";
import type { WorldEventRuntime } from "./WorldEventRuntime";

const BPS_BASE = 10_000;

/**
 * 将 TASK-009C 活动事件效果接入真实顾客系统的唯一适配器。
 * 类别/商品需求、类别价格接受度、生成概率/原型权重均由事件运行时计算，这里只做查询转发；
 * 不缓存、不写状态，因此事件到期/恢复存档后效果自动恢复/重新生效。
 */
export class EventAwareCustomerDemandPolicy implements CustomerDemandPolicy {
  public constructor(private readonly events: WorldEventRuntime) {}

  public assess(_shopId: string, offer: ShelfOffer): CustomerDemandAssessment {
    return {
      demandMultiplierBps: this.events.getItemDemandMultiplierBps(offer.itemId),
      priceAcceptanceMultiplierBps: this.events.getCategoryPriceAcceptanceMultiplierBps(offer.categoryId),
    };
  }

  public categoryDemandMultiplierBps(_shopId: string, categoryId: string): number {
    return this.events.getCategoryDemandMultiplierBps(categoryId);
  }

  public spawnProbabilityMultiplierBps(shopId: string): number {
    return this.events.getSpawnProbabilityMultiplierBps(shopId);
  }

  public archetypeSpawnWeightMultiplierBps(shopId: string, archetypeId: string): number {
    return this.events.getArchetypeSpawnWeightMultiplierBps(shopId, archetypeId);
  }
}

/** 不依赖事件运行时的中性策略（测试/未来注入用）；与 NEUTRAL_CUSTOMER_DEMAND_POLICY 等价但包含新钩子。 */
export function neutralEventAwarePolicy(): CustomerDemandPolicy {
  return {
    assess(): CustomerDemandAssessment {
      return { demandMultiplierBps: BPS_BASE, priceAcceptanceMultiplierBps: BPS_BASE };
    },
    categoryDemandMultiplierBps(): number {
      return BPS_BASE;
    },
    spawnProbabilityMultiplierBps(): number {
      return BPS_BASE;
    },
    archetypeSpawnWeightMultiplierBps(): number {
      return BPS_BASE;
    },
  };
}
