/**
 * TASK-011D / TASK-012E — 布局装饰增益应用服务（纯 TS，不依赖 cc/DOM/随机）。
 *
 * 唯一事实来源：
 * - 布局目录 effects（default-store-layout.json -> StoreLayoutDefinition）+ 当前已提交 StoreLayoutSnapshot；
 * - 使用 StoreLayoutEffects 纯解析器聚合（同 catalogId 取最高、不同 catalog 相加、按 kind 上限封顶）。
 *
 * 接入点：
 * - 店内有效售价 = clamp(round(基础零售价 × (10000 + priceBonusBps) / 10000), shop.retailPriceMin..max)；
 *   顾客报价、订单预留锁价、价格咨询、UI 展示均使用同一有效价，不修改 ShopEconomy.retailPrices。
 * - 店内购买权重/耐心、店外到店吸引力/首次购买意愿由 StoreLayoutDemandPolicy 读取本服务。
 * - 装修草稿/预览永远不参与经营；本服务默认只读 committed 快照（getSnapshot）。
 */
import type { StoreLayoutDefinition, StoreLayoutSnapshot } from "../../domain/layout/StoreLayoutTypes";
import {
  StoreLayoutEffects,
  type StoreExteriorEffectResult,
  type StoreInteriorEffectResult,
} from "../../domain/layout/StoreLayoutEffects";

export interface StorePriceBounds {
  readonly minCents: number;
  readonly maxCents: number;
}

export class StoreLayoutEffectsService {
  private readonly resolver: StoreLayoutEffects;

  public constructor(
    private readonly definition: StoreLayoutDefinition,
    private readonly getSnapshot: () => StoreLayoutSnapshot,
    private readonly getItemTags: (itemId: string) => readonly string[],
  ) {
    this.resolver = new StoreLayoutEffects(definition);
  }

  public getDefinition(): StoreLayoutDefinition {
    return this.definition;
  }

  /** 店内区域增益（针对某货架容器 + 商品标签；返回封顶后的 bonus bps）。 */
  public resolveInterior(containerId: string, itemId: string): StoreInteriorEffectResult {
    return this.resolver.resolveInteriorForOffer(this.getSnapshot(), {
      containerId,
      itemTags: this.getItemTags(itemId),
    });
  }

  /** 店外吸引力/首次购买意愿（shop 级；已按 TUNING cap 封顶）。 */
  public resolveExterior(): StoreExteriorEffectResult {
    return this.resolver.resolveExterior(this.getSnapshot());
  }

  /**
   * 有效售价（分）：基础价 → 店内局部装饰乘法修正 → 最终上下限裁剪。
   * 加法基点：priceBonusBps ∈ [0,1500]；无加成时严格等于基础价（不改整数金额）。
   */
  public effectivePriceCents(
    containerId: string,
    itemId: string,
    basePriceCents: number,
    bounds: StorePriceBounds = { minCents: 1, maxCents: Number.MAX_SAFE_INTEGER },
  ): number {
    const base = Math.max(0, Math.trunc(basePriceCents));
    const { priceBonusBps } = this.resolveInterior(containerId, itemId);
    const adjusted = priceBonusBps <= 0
      ? base
      : Math.round((base * (10000 + priceBonusBps)) / 10000);
    return Math.max(bounds.minCents, Math.min(bounds.maxCents, adjusted));
  }

  /** 店内装饰来源/范围列表（UI 展示“增益来源和数值”；只读）。 */
  public describeInteriorEffects(): ReturnType<StoreLayoutEffects["describeInterior"]> {
    return this.resolver.describeInterior(this.getSnapshot());
  }
}
