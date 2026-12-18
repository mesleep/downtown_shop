/** 集中管理的库存视觉状态阈值；纯展示分类，不参与经济核心扣减/预留判定。 */
export const LOW_STOCK_THRESHOLD_RATIO = 0.25;

export type StockStatus = "out" | "low" | "sufficient" | "full";

export function classifyStockStatus(quantity: number, capacity: number): StockStatus {
  if (capacity <= 0) return quantity > 0 ? "full" : "out";
  if (quantity <= 0) return "out";
  if (quantity >= capacity) return "full";
  const lowThreshold = Math.max(1, Math.floor(capacity * LOW_STOCK_THRESHOLD_RATIO));
  return quantity <= lowThreshold ? "low" : "sufficient";
}

export function stockStatusLabel(status: StockStatus): string {
  switch (status) {
    case "out": return "缺货";
    case "low": return "库存不足";
    case "sufficient": return "库存充足";
    case "full": return "已满";
  }
}

/** 统一单商品库存视觉（不含容器已满；容器状态独立）。 */
export type StockAvailability = "out" | "low" | "sufficient";
export type StockScope = "procurement_total" | "warehouse_available" | "shelf_sellable";

/**
 * 所有商品界面共用同一视觉阈值。scope 只决定传入哪个真实数量，不复制阈值：
 * - procurement_total：仓库持有 + 各货架持有（不看预留，采购看总库存）；
 * - warehouse_available：仓库实际 quantity（可补货库存）；
 * - shelf_sellable：货架 quantity − reservedQuantity（当前可售）。
 * 已满只属于容器容量，不由商品数量达到容量推导为商品状态。
 */
export function classifyAvailability(
  scope: StockScope,
  quantity: number,
  referenceCapacity: number,
): StockAvailability {
  void scope;
  if (!Number.isFinite(quantity) || quantity <= 0) return "out";
  if (!Number.isFinite(referenceCapacity) || referenceCapacity <= 0) return "sufficient";
  const threshold = Math.max(1, Math.floor(referenceCapacity * LOW_STOCK_THRESHOLD_RATIO));
  return quantity <= threshold ? "low" : "sufficient";
}

export function availabilityLabel(status: StockAvailability, scope: StockScope): string {
  if (status === "out") return scope === "shelf_sellable" ? "货架缺货" : "缺货";
  if (status === "low") return "库存不足";
  return "库存充足";
}

export function classifyContainerCapacity(usedQuantity: number, capacity: number): "normal" | "full" {
  return capacity > 0 && usedQuantity >= capacity ? "full" : "normal";
}


/** 数量滑条/价格滑条的纯整数分映射，供采购/补货/定价共用。 */
export function sliderFractionToQuantity(fraction: number, maximum: number): number {
  if (!Number.isFinite(fraction) || !Number.isSafeInteger(maximum) || maximum <= 0) return 0;
  const clamped = Math.max(0, Math.min(1, fraction));
  return Math.min(maximum, Math.max(0, Math.round(clamped * maximum)));
}

export function priceCentsToSliderFraction(priceCents: number, minimumCents: number, maximumCents: number): number {
  if (maximumCents <= minimumCents) return 0;
  return Math.max(0, Math.min(1, (priceCents - minimumCents) / (maximumCents - minimumCents)));
}

export function sliderFractionToPriceCents(fraction: number, minimumCents: number, maximumCents: number): number {
  if (!Number.isFinite(fraction) || maximumCents <= minimumCents) return minimumCents;
  const clamped = Math.max(0, Math.min(1, fraction));
  return Math.min(maximumCents, Math.max(minimumCents, Math.round(minimumCents + clamped * (maximumCents - minimumCents))));
}

export function priceSliderBounds(referenceRetailPriceCents: number): { minCents: number; maxCents: number } {
  const reference = Math.max(1, Math.floor(referenceRetailPriceCents));
  return { minCents: Math.max(1, Math.floor(reference / 3)), maxCents: Math.max(reference, reference * 2) };
}
