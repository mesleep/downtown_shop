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
