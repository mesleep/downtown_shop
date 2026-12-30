/**
 * TASK-011D / TASK-012E — 店内区域增益 + 店外吸引力进入顾客需求 modifier 管道。
 *
 * 包装已有 WeatherSeasonCustomerDemandPolicy（事件→天气→季节）：
 *   spawnProbabilityMultiplierBps = 基础事件/天气 × (10000 + 店外 attractionBonusBps) / 10000   [到店概率/客流]
 *   assess(offer).demandMultiplierBps = 基础事件 × (10000 + 店内 purchaseWeightBonusBps) / 10000 [购买权重]
 *   firstPurchaseIntentMultiplierBps = 10000 + 店外 firstPurchaseIntentBonusBps                 [首次选购权重]
 *   patienceMultiplierBps = 10000 + 店内 patienceBonusBps                                       [选购计划耐心]
 * 店内 local_price_multiplier 不进入本策略的 priceAcceptance；它由 StoreEffectsService 直接修正顾客看到的
 * 有效售价与订单锁定价格（需求/预算/收银统一），避免与价格接受度重复乘算。
 * 所有倍率 bps 10000=1.0x；每步 Math.round；不读取随机/时间/存档。
 */
import type {
  CustomerDemandAssessment,
  CustomerDemandPolicy,
  ShelfOffer,
} from "../../domain/customer/CustomerSimulation";
import type { StoreLayoutEffectsService } from "./StoreEffectsService";

const BPS_BASE = 10000;

function multiplyBps(baseBps: number, bonusBps: number): number {
  return Math.round((Math.max(0, baseBps) * (BPS_BASE + Math.max(0, bonusBps))) / BPS_BASE);
}

export class StoreLayoutDemandPolicy implements CustomerDemandPolicy {
  public constructor(
    private readonly base: CustomerDemandPolicy,
    private readonly effects: StoreLayoutEffectsService,
    private readonly additionalOfferAttractionBonusBps?: (containerId:string,itemId:string)=>number,
  ) {}

  /** 只读诊断/测试：底层事件→天气→季节策略（不暴露修改入口）。 */
  public getBasePolicy(): CustomerDemandPolicy {
    return this.base;
  }

  public assess(shopId: string, offer: ShelfOffer): CustomerDemandAssessment {
    const base = this.base.assess(shopId, offer);
    const local = this.effects.resolveInterior(offer.containerId, offer.itemId);
    return {
      demandMultiplierBps: multiplyBps(base.demandMultiplierBps, local.purchaseWeightBonusBps + Math.max(0,this.additionalOfferAttractionBonusBps?.(offer.containerId,offer.itemId)??0)),
      // 局部装饰不直接改变顾客价格接受度：售价已由有效价修正，预算/价格门槛对实际售价生效。
      priceAcceptanceMultiplierBps: base.priceAcceptanceMultiplierBps,
    };
  }

  public categoryDemandMultiplierBps(shopId: string, categoryId: string): number {
    return this.base.categoryDemandMultiplierBps?.(shopId, categoryId) ?? BPS_BASE;
  }

  public spawnProbabilityMultiplierBps(shopId: string): number {
    const base = this.base.spawnProbabilityMultiplierBps?.(shopId) ?? BPS_BASE;
    const exterior = this.effects.resolveExterior();
    return multiplyBps(base, exterior.attractionBonusBps);
  }

  public archetypeSpawnWeightMultiplierBps(shopId: string, archetypeId: string): number {
    return this.base.archetypeSpawnWeightMultiplierBps?.(shopId, archetypeId) ?? BPS_BASE;
  }

  public firstPurchaseIntentMultiplierBps(_shopId: string, _offer: ShelfOffer): number {
    return BPS_BASE + this.effects.resolveExterior().firstPurchaseIntentBonusBps;
  }

  public patienceMultiplierBps(_shopId: string, offer: ShelfOffer): number {
    return BPS_BASE + this.effects.resolveInterior(offer.containerId, offer.itemId).patienceBonusBps;
  }
}
