import { Graphics, Label, Node } from "cc";
import type { ShelfDetailView, ShelfViewModel } from "./ShopUiController";
import { formatYuan } from "../ui/MoneyFormat";
import { priceCentsToSliderFraction } from "./StockStatus";
import { type Box, type ShopLayout, boxLeft, boxRight, boxTop, shopBox } from "./ShopLayout";
import { SHOP_FONTS } from "./ShopThemeTokens";
import { addShopBox, addShopButton, addShopLabel, shopColor } from "./ShopUiPrimitives";
import { addShopSlider } from "../ui/ShopSliderControl";

export interface ShelfDetailCallbacks {
  readonly onGoPriceTab: () => void;
  readonly onRestockStep: (delta: number) => void;
  readonly onRestockSet: (quantity: number) => void;
  readonly onRestockFillDraft: () => void;
  readonly onRestockInput: () => void;
  readonly onRestockSlider: (fraction: number) => ShelfViewModel | null;
  readonly onRestockCommit: () => void;
  readonly onOneClickFill: () => void;
  readonly onRestockConfirm: () => void;
  readonly onPriceSlider: (fraction: number) => ShelfViewModel | null;
  readonly onPriceCommit: () => void;
  readonly onPricePreview: (cents: number) => void;
  readonly onPriceNudge: (deltaCents: number) => void;
  readonly onPriceInput: () => void;
  readonly onRemoveUnreserved: () => void;
  readonly onConfirmPrice: () => void;
}

export function shelfDetailStatusTag(detail: Pick<ShelfDetailView, "stockStatus">): string | null {
  if (detail.stockStatus === "out") return "[缺货]";
  if (detail.stockStatus === "low") return "[库存不足]";
  return null;
}

export function restockDraftSummary(detail: ShelfDetailView): string {
  return `补货数量 ${detail.restockDraftQuantity} ${detail.unit}`;
}

export function restockExpectedText(detail: ShelfDetailView, view: Pick<ShelfViewModel, "usedQuantity" | "capacity">): string {
  return `预计货架 ${view.usedQuantity + detail.restockDraftQuantity}/${view.capacity}`;
}

export function priceQuoteLines(detail: ShelfDetailView): { main: string; profit: string; tag: string; belowCost: boolean } {
  const main = `拟设零售价 ${formatYuan(detail.proposedPriceCents)}`;
  const profit = `预计单件毛利 ${formatYuan(detail.proposedUnitGrossProfitCents)} · 毛利率 ${(detail.proposedGrossMarginPercentTenths / 10).toFixed(1)}%`;
  const tag = detail.priceDirty
    ? (detail.priceBelowCost ? "低于进货价 · 草稿" : "草稿未生效")
    : (detail.priceBelowCost ? "低于进货价" : "当前实际价");
  return { main, profit, tag, belowCost: detail.priceBelowCost };
}

function paintQuoteCard(node: Node, box: Box, dirty: boolean): void {
  const graphics = node.getComponent(Graphics);
  if (graphics === null) return;
  graphics.clear();
  graphics.lineWidth = dirty ? 2 : 1.5;
  graphics.fillColor = shopColor("inkRow");
  graphics.strokeColor = shopColor(dirty ? "woodStroke" : "rowStroke");
  graphics.roundRect(-box.width / 2, -box.height / 2, box.width, box.height, 8);
  graphics.fill();
  graphics.stroke();
}

interface RestockRefs {
  qty: Label;
  expected: Label;
  infoB: Label;
}

interface PriceRefs {
  tag: Label;
  profit: Label;
  quoteNode: Node;
  quoteBox: Box;
}

/** 顶部 Tab + 单按钮全店策略/小文字切换 + 左筛选 + 左列表 + 右详情；本函数只画右详情（不含策略与列表）。 */
export function addShelfRestockDetail(
  parent: Node,
  layout: ShopLayout,
  view: ShelfViewModel,
  detail: ShelfDetailView,
  callbacks: ShelfDetailCallbacks,
): void {
  const { compact } = layout;
  const d = layout.shelf.detail;
  const box = d.box;
  const cardLeft = boxLeft(box);
  const cardRight = boxRight(box);
  const innerWidth = box.width - d.padding * 2;
  addShopBox(parent, "ShelfDetailCard", box, { fill: shopColor("inkPanel"), stroke: shopColor("panelStroke"), strokeWidth: 1.5, radius: 10 });
  addShopLabel(parent, "ShelfDetailName", detail.name, compact ? SHOP_FONTS.detailTitleCompact : SHOP_FONTS.detailTitle,
    shopBox(cardLeft + d.padding + 104, d.titleY, 208, 30), shopColor("goldText"), Label.HorizontalAlign.LEFT);
  const tag = shelfDetailStatusTag(detail);
  if (tag !== null) {
    addShopLabel(parent, "ShelfDetailTag", tag, compact ? 13 : 15, shopBox(cardRight - d.padding - 42, d.titleY, 84, 26),
      shopColor(detail.stockStatus === "out" ? "coralStatus" : "goldText"), Label.HorizontalAlign.RIGHT);
  }
  addShopLabel(parent, "ShelfDetailInfoA",
    `货架 ${detail.shelfQuantity}/${view.capacity} · 预留 ${detail.reservedQuantity} · 可用 ${detail.availableQuantity}`,
    compact ? SHOP_FONTS.detailBodyCompact : SHOP_FONTS.detailBody,
    shopBox(cardLeft + d.padding + (innerWidth - 116) / 2, d.infoAY, innerWidth - 116, 24), shopColor("cream"), Label.HorizontalAlign.LEFT);
  const restockDecorText = (detail.layoutPriceBonusBps ?? 0) > 0
    ? `参考价 ${formatYuan(detail.referenceRetailPriceCents)} · 装饰后 ${formatYuan(detail.layoutEffectivePriceCents ?? detail.actualPriceCents)}`
    : `参考价 ${formatYuan(detail.referenceRetailPriceCents)}/${detail.unit}`;
  addShopLabel(parent, "ShelfDetailReference", restockDecorText,
    compact ? 12 : 13, shopBox(cardRight - d.padding - 92, d.infoAY, 184, 22), shopColor((detail.layoutPriceBonusBps ?? 0) > 0 ? "goldText" : "mutedText"), Label.HorizontalAlign.RIGHT);
  const infoB = addShopLabel(parent, "ShelfDetailInfoB",
    `仓库 ${detail.warehouseQuantity} · 最多补 ${detail.maxRestockQuantity} · 补后仓库 ${detail.warehouseAfterRestock}`,
    compact ? SHOP_FONTS.detailBodyCompact : SHOP_FONTS.detailBody,
    shopBox(cardLeft + d.padding + innerWidth / 2, d.infoBY, innerWidth, 24),
    shopColor(detail.warehouseAfterRestock < 0 ? "coralStatus" : "cream"), Label.HorizontalAlign.LEFT);

  const canRestock = detail.maxRestockQuantity > 0;
  const qtyLabel = addShopLabel(parent, "RestockQuantityLabel", restockDraftSummary(detail),
    compact ? 14 : 17, shopBox(cardLeft + d.padding + 80, d.qtyLabelY, 160, 26), shopColor("goldText"), Label.HorizontalAlign.LEFT);
  const expectedLabel = addShopLabel(parent, "RestockExpected", restockExpectedText(detail, view),
    compact ? 12 : 14, shopBox(cardRight - d.padding - 90, d.qtyLabelY, 180, 24), shopColor("mutedText"), Label.HorizontalAlign.RIGHT);
  const refs: RestockRefs = { qty: qtyLabel, expected: expectedLabel, infoB };
  const refreshRestock = (live: ShelfViewModel): void => {
    const liveDetail = live.detail;
    if (liveDetail === null) return;
    refs.qty.string = restockDraftSummary(liveDetail);
    refs.qty.color = shopColor("goldText");
    refs.expected.string = restockExpectedText(liveDetail, live);
    refs.expected.color = shopColor(live.usedQuantity + liveDetail.restockDraftQuantity > live.capacity ? "coralStatus" : "mutedText");
    refs.infoB.string = `仓库 ${liveDetail.warehouseQuantity} · 最多补 ${liveDetail.maxRestockQuantity} · 补后仓库 ${liveDetail.warehouseAfterRestock}`;
    refs.infoB.color = shopColor(liveDetail.warehouseAfterRestock < 0 ? "coralStatus" : "cream");
  };
  addShopSlider(parent, {
    name: "RestockSlider",
    box: shopBox(box.x, d.sliderY, innerWidth - 16, 28),
    value: canRestock ? detail.restockDraftQuantity / detail.maxRestockQuantity : 0,
    tone: "mint",
    disabled: !canRestock,
    onInput: (fraction) => {
      const live = callbacks.onRestockSlider(fraction);
      if (live !== null) refreshRestock(live);
    },
    onCommit: callbacks.onRestockCommit,
  });

  // 次操作：10件 / 20件 / 填满草稿（暖木）
  const quickH = d.quickRowHeight;
  const quick10W = compact ? 64 : 72;
  const quick20W = compact ? 64 : 72;
  const quickFillW = compact ? 88 : 104;
  const quickGap = compact ? 6 : 8;
  const quickRight = cardRight - d.padding;
  const fillX = quickRight - quickFillW / 2;
  const q20X = fillX - quickFillW / 2 - quickGap - quick20W / 2;
  const q10X = q20X - quick20W / 2 - quickGap - quick10W / 2;
  const quickFont = compact ? 13 : 15;
  addShopButton(parent, { name: "RestockQuick10", box: shopBox(q10X, d.quickRowY, quick10W, quickH), text: "10件", fontSize: quickFont, tone: "wood", disabled: !canRestock, onClick: () => callbacks.onRestockSet(10) });
  addShopButton(parent, { name: "RestockQuick20", box: shopBox(q20X, d.quickRowY, quick20W, quickH), text: "20件", fontSize: quickFont, tone: "wood", disabled: !canRestock, onClick: () => callbacks.onRestockSet(20) });
  addShopButton(parent, { name: "RestockQuickFillDraft", box: shopBox(fillX, d.quickRowY, quickFillW, quickH), text: compact ? "填满" : "填满草稿", fontSize: quickFont, tone: "wood", disabled: !canRestock, onClick: () => callbacks.onRestockFillDraft() });

  // 辅助操作：− 输入数量 + （深青） | 一键补满（木） | 补货上架（薄荷绿主操作 160×48）
  const actionH = d.actionRowHeight;
  const btnH = compact ? 32 : 38;
  const smallW = compact ? 32 : 36;
  const inputW = compact ? 78 : 88;
  const gap = compact ? 4 : 6;
  let cursor = cardLeft + d.padding;
  const minusX = cursor + smallW / 2;
  cursor += smallW + gap;
  const inputX = cursor + inputW / 2;
  cursor += inputW + gap;
  const plusX = cursor + smallW / 2;
  cursor += smallW + (compact ? 8 : 10);
  const oneFillW = compact ? 76 : 88;
  const oneFillX = cursor + oneFillW / 2;
  cursor += oneFillW + (compact ? 6 : 8);
  const confirmW = 160;
  const confirmX = cursor + confirmW / 2;
  const smallFont = compact ? 16 : 19;
  addShopButton(parent, { name: "RestockMinus", box: shopBox(minusX, d.actionRowY, smallW, btnH), text: "−", fontSize: smallFont, tone: "ghost", disabled: !canRestock, onClick: () => callbacks.onRestockStep(-1) });
  addShopButton(parent, { name: "RestockInputQuantity", box: shopBox(inputX, d.actionRowY, inputW, btnH), text: "输入数量", fontSize: compact ? 12 : 14, tone: "ghost", disabled: !canRestock, onClick: () => callbacks.onRestockInput() });
  addShopButton(parent, { name: "RestockPlus", box: shopBox(plusX, d.actionRowY, smallW, btnH), text: "+", fontSize: smallFont, tone: "ghost", disabled: !canRestock, onClick: () => callbacks.onRestockStep(1) });
  addShopButton(parent, { name: "RestockOneClickFill", box: shopBox(oneFillX, d.actionRowY, oneFillW, btnH), text: "一键补满", fontSize: compact ? 12 : 14, tone: "wood", disabled: !canRestock, onClick: () => callbacks.onOneClickFill() });
  addShopButton(parent, {
    name: "RestockConfirm", box: shopBox(confirmX, d.actionRowY, confirmW, actionH), text: "补货上架",
    fontSize: compact ? 17 : 20, tone: "primary", disabled: !canRestock, onClick: () => callbacks.onRestockConfirm(),
  });
  addShopLabel(parent, "ShelfRestockNote",
    "补货只移动库存，不改售价；要修改零售价请切到“定价”页。一键补货按顶部所选策略应用到全店。",
    compact ? SHOP_FONTS.detailNoteCompact : SHOP_FONTS.detailNote,
    shopBox(box.x, d.noteY, innerWidth, d.noteHeight), shopColor("mutedText"), Label.HorizontalAlign.CENTER, true);
}

export function addShelfPriceDetail(
  parent: Node,
  layout: ShopLayout,
  view: ShelfViewModel,
  detail: ShelfDetailView,
  callbacks: ShelfDetailCallbacks,
): void {
  const { compact } = layout;
  const d = layout.shelf.detail;
  const box = d.box;
  const cardLeft = boxLeft(box);
  const cardRight = boxRight(box);
  const innerWidth = box.width - d.padding * 2;
  addShopBox(parent, "ShelfDetailCard", box, { fill: shopColor("inkPanel"), stroke: shopColor("panelStroke"), strokeWidth: 1.5, radius: 10 });
  addShopLabel(parent, "ShelfDetailName", detail.name, compact ? SHOP_FONTS.detailTitleCompact : SHOP_FONTS.detailTitle,
    shopBox(cardLeft + d.padding + 104, d.titleY, 208, 30), shopColor("goldText"), Label.HorizontalAlign.LEFT);
  const tag = shelfDetailStatusTag(detail);
  if (tag !== null) {
    addShopLabel(parent, "ShelfDetailTag", tag, compact ? 13 : 15, shopBox(cardRight - d.padding - 42, d.titleY, 84, 26),
      shopColor(detail.stockStatus === "out" ? "coralStatus" : "goldText"), Label.HorizontalAlign.RIGHT);
  }
  const layoutPriceSuffix = (detail.layoutPriceBonusBps ?? 0) > 0
    ? ` · 装饰后 ${formatYuan(detail.layoutEffectivePriceCents ?? detail.actualPriceCents)}（+${((detail.layoutPriceBonusBps ?? 0) / 100).toFixed((detail.layoutPriceBonusBps ?? 0) % 100 === 0 ? 0 : 1)}%${(detail.layoutPriceSources ?? []).length > 0 ? "：" + (detail.layoutPriceSources ?? []).join("、") : ""}）`
    : "";
  addShopLabel(parent, "ShelfPriceCurrent",
    `当前售价 ${formatYuan(detail.actualPriceCents)}${layoutPriceSuffix} · 货架 ${detail.shelfQuantity}/${view.capacity} · 可售 ${detail.availableQuantity}`,
    compact ? SHOP_FONTS.detailBodyCompact : SHOP_FONTS.detailBody,
    shopBox(cardLeft + d.padding + innerWidth / 2, d.priceLineY, innerWidth, 24), shopColor("cream"), Label.HorizontalAlign.LEFT);

  // 独立“拟设零售价”信息卡（不再与滑条混成一行）
  const quoteBox: Box = d.quoteCard;
  const quoteNode = addShopBox(parent, "ShelfPriceQuoteCard", quoteBox, {
    fill: shopColor("inkRow"), stroke: shopColor(detail.priceDirty ? "woodStroke" : "rowStroke"),
    strokeWidth: detail.priceDirty ? 2 : 1.5, radius: 8,
  });
  const quote = priceQuoteLines(detail);
  const mainLabel = addShopLabel(parent, "ShelfPriceProposed", quote.main, compact ? 19 : 22,
    shopBox(cardLeft + d.padding + 122, quoteBox.y + (compact ? 15 : 20), 244, 30),
    shopColor("goldText"), Label.HorizontalAlign.LEFT);
  const tagLabel = addShopLabel(parent, "ShelfPriceDirtyTag", quote.tag, compact ? 11 : 13,
    shopBox(cardRight - d.padding - 78, quoteBox.y + (compact ? 15 : 20), 156, 24),
    shopColor(quote.belowCost ? "coralStatus" : quote.tag === "草稿未生效" || quote.tag.startsWith("低于") ? "goldText" : "mutedText"),
    Label.HorizontalAlign.RIGHT);
  const profitLabel = addShopLabel(parent, "ShelfPriceProfit", quote.profit, compact ? 12 : 16,
    shopBox(cardLeft + d.padding + innerWidth / 2, quoteBox.y - (compact ? 12 : 16), innerWidth, 24),
    shopColor(quote.belowCost ? "coralStatus" : "warmWhite"), Label.HorizontalAlign.LEFT);

  const refs: PriceRefs = { tag: tagLabel, profit: profitLabel, quoteNode, quoteBox };
  const refreshPrice = (liveDetail: ShelfDetailView): void => {
    const next = priceQuoteLines(liveDetail);
    mainLabel.string = next.main;
    refs.tag.string = next.tag;
    refs.tag.color = shopColor(next.belowCost ? "coralStatus" : next.tag === "草稿未生效" || next.tag.startsWith("低于") ? "goldText" : "mutedText");
    refs.profit.string = next.profit;
    refs.profit.color = shopColor(next.belowCost ? "coralStatus" : "warmWhite");
    paintQuoteCard(refs.quoteNode, refs.quoteBox, liveDetail.priceDirty);
  };

  const sliderY = compact ? boxTop(box) - 132 : boxTop(box) - 182;
  addShopSlider(parent, {
    name: "PriceSlider",
    box: shopBox(box.x, sliderY, innerWidth - 16, 28),
    value: priceCentsToSliderFraction(detail.proposedPriceCents, detail.priceSliderMinCents, detail.priceSliderMaxCents),
    tone: "gold",
    onInput: (fraction) => {
      const live = callbacks.onPriceSlider(fraction);
      if (live?.detail !== null && live?.detail !== undefined) refreshPrice(live.detail);
    },
    onCommit: callbacks.onPriceCommit,
  });

  // 快捷价（木）与 ±0.01（深青）
  const quickY = compact ? boxTop(box) - 166 : boxTop(box) - 232;
  const quickH = compact ? 32 : 36;
  const quickSpecs: readonly [string, number, number, "wood" | "ghost"][] = compact
    ? [["进货价", 58, 1, "wood"], ["参考价", 58, 2, "wood"], ["参考+20%", 82, 3, "wood"], ["−¥0.01", 56, 4, "ghost"], ["+¥0.01", 56, 5, "ghost"]]
    : [["进货价", 68, 1, "wood"], ["参考价", 68, 2, "wood"], ["参考价+20%", 96, 3, "wood"], ["−¥0.01", 68, 4, "ghost"], ["+¥0.01", 68, 5, "ghost"]];
  let qx = cardLeft + d.padding;
  for (const [label, width, kind, tone] of quickSpecs) {
    const cx = qx + width / 2;
    const onClick = (): void => {
      if (kind === 1) callbacks.onPricePreview(detail.basePurchasePriceCents);
      else if (kind === 2) callbacks.onPricePreview(detail.referenceRetailPriceCents);
      else if (kind === 3) callbacks.onPricePreview(Math.round(detail.referenceRetailPriceCents * 1.2));
      else if (kind === 4) callbacks.onPriceNudge(-1);
      else callbacks.onPriceNudge(1);
    };
    addShopButton(parent, {
      name: `PriceQuick_${kind}`, box: shopBox(cx, quickY, width, quickH), text: label,
      fontSize: compact ? 12 : 14, tone, onClick,
    });
    qx += width + (compact ? 6 : 8);
  }

  // 操作分层：下架未预留=暖木警告；确认定价=薄荷绿主按钮
  const actionY = compact ? boxTop(box) - 206 : boxTop(box) - 300;
  const removeW = compact ? 128 : 144;
  const removeH = compact ? 34 : 40;
  const confirmW = 160;
  const confirmH = compact ? 40 : 48;
  addShopButton(parent, {
    name: "ShelfRemoveUnreserved", box: shopBox(cardLeft + d.padding + removeW / 2, actionY, removeW, removeH),
    text: "下架未预留", fontSize: compact ? 13 : 16, tone: "wood",
    onClick: () => callbacks.onRemoveUnreserved(),
  });
  addShopButton(parent, {
    name: "ShelfConfirmPrice", box: shopBox(cardRight - d.padding - confirmW / 2, actionY, confirmW, confirmH),
    text: "确认定价", fontSize: compact ? 16 : 20, tone: "primary",
    onClick: () => callbacks.onConfirmPrice(),
  });
  addShopLabel(parent, "ShelfPriceNote",
    `滑动仅改草稿，确认才生效；滑条范围 ${formatYuan(detail.priceSliderMinCents)}–${formatYuan(detail.priceSliderMaxCents)}；±¥0.01 可越界精调；锁价订单不受影响。`,
    compact ? SHOP_FONTS.detailNoteCompact : SHOP_FONTS.detailNote,
    shopBox(box.x, d.noteY, innerWidth, d.noteHeight), shopColor("mutedText"), Label.HorizontalAlign.CENTER, true);
}
