import { EventTouch, Label, Node, UITransform } from "cc";
import type { PurchaseViewModel } from "./ShopUiController";
import { layoutPurchaseStockRow, purchaseStockBarWidths, type ShopLayout } from "./ShopLayout";
import { addShopBox, addShopLabel, addShopScrollArea, shopColor } from "./ShopUiPrimitives";

export interface ShopCartPanelSpec {
  readonly parent: Node;
  readonly layout: ShopLayout;
  readonly view: PurchaseViewModel;
  readonly initialScrollOffset: number;
  readonly onScroll: (offset: number) => void;
  /** TASK-017：点库存进度行 → 选择该商品并打开底部抽屉（与左列点行同一入口）。 */
  readonly onSelectItem: (itemId: string) => void;
}

export interface ShopCartPanelHandle {
  /** 钳制后的当前滚动偏移（库存条目变少时自动回落），供 ShopView 持久化。 */
  readonly offset: number;
}

/**
 * TASK-017 右侧“库存进度”总览（取代 TASK-009G 的已选商品购物车面板，位置/滚动节点名不变）：
 * - 列出 view.lines 的全部库存条目（10 条，与左列分类筛选无关），不再只列已选；
 * - 每行：名称 + `现有 X → 购后 Y{unit}` + 进度条；同一刻度 stockReferenceQuantity（=320 件）下
 *   薄荷段=当前库存，金色段=本次购买增量（紧接当前段向右增长），买完后的总量一眼可见；
 * - 正常 1280×720：10×32=320 ≤ 324 全显；compact：10×28=280>231 内部滚动（TASK-016 方向已修）；
 * - 点击行 → onSelectItem（打开底部抽屉编辑数量）；清空清单/确认采购仍在 footer。
 */
export function addShopCartPanel(spec: ShopCartPanelSpec): ShopCartPanelHandle {
  const { parent, layout, view, onScroll, onSelectItem } = spec;
  const compact = layout.compact;
  const cart = layout.purchase.cart;
  addShopBox(parent, "PurchaseCartPanel", cart.box, {
    fill: shopColor("inkPanel"),
    stroke: shopColor("panelStroke"),
    strokeWidth: 1.5,
    radius: 10,
  });
  addShopLabel(
    parent, "PurchaseCartTitle",
    `库存进度 · 已选 ${view.cartLines.length} 种 ${view.draftQuantity} 件`,
    compact ? 15 : 17,
    { x: cart.box.x, y: cart.titleY, width: cart.box.width - 24, height: 28 },
    shopColor("goldText"), Label.HorizontalAlign.CENTER,
  );
  if (view.lines.length === 0) {
    addShopLabel(
      parent, "PurchaseStockEmpty", "暂无库存条目", compact ? 15 : 17,
      { x: cart.box.x, y: cart.listCenterY, width: cart.box.width - 40, height: 28 },
      shopColor("mutedText"), Label.HorizontalAlign.CENTER,
    );
    return { offset: 0 };
  }

  const rowLayout = layoutPurchaseStockRow(cart.rowWidth, compact);
  const rowHeight = rowLayout.rowHeight;
  const contentHeight = Math.max(cart.listHeight, view.lines.length * rowHeight);
  const viewportWidth = cart.box.width - 12;
  const scroll = addShopScrollArea(parent, {
    name: "PurchaseCartScroll",
    x: cart.box.x,
    y: cart.listCenterY,
    width: viewportWidth,
    height: cart.listHeight,
    contentWidth: viewportWidth,
    contentHeight,
    initialOffset: spec.initialScrollOffset,
    onScroll,
  });
  const scale = Math.max(1, Number.isFinite(view.stockReferenceQuantity) ? view.stockReferenceQuantity : 0);
  const barLeft = rowLayout.bar.x - rowLayout.bar.width / 2;
  const barRadius = rowLayout.bar.height / 2;

  view.lines.forEach((line, index) => {
    const rowY = contentHeight / 2 - index * rowHeight - rowHeight / 2;
    const selected = line.itemId === view.selectedItemId;
    const after = line.ownedQuantity + line.selectedQuantity;
    const row = new Node(`StockRow_${line.itemId}`);
    row.layer = scroll.content.layer;
    row.parent = scroll.content;
    row.addComponent(UITransform).setContentSize(cart.rowWidth, rowHeight);
    row.setPosition(0, rowY, 0);
    addShopBox(row, "StockRowBg", { x: 0, y: 0, width: cart.rowWidth, height: rowLayout.rowBoxHeight }, {
      fill: shopColor(selected ? "selectedRow" : "inkRow"),
      stroke: shopColor(selected ? "woodStroke" : "rowStroke"),
      strokeWidth: selected ? 2 : 1.25,
      radius: 7,
    });
    addShopLabel(row, "StockName", line.name, compact ? 13 : 14, { ...rowLayout.name }, shopColor(selected ? "warmWhite" : "cream"), Label.HorizontalAlign.LEFT);
    addShopLabel(
      row, "StockValue", `现有 ${line.ownedQuantity} → 购后 ${after}${line.unit}`, compact ? 12 : 13,
      { ...rowLayout.value }, shopColor(line.selectedQuantity > 0 ? "goldText" : "mutedText"), Label.HorizontalAlign.RIGHT,
    );
    addShopBox(row, "StockBarTrack", rowLayout.bar, { fill: shopColor("panelStroke"), radius: barRadius });
    const widths = purchaseStockBarWidths(rowLayout.bar.width, line.ownedQuantity, line.selectedQuantity, scale);
    if (widths.currentWidth > 0) {
      addShopBox(row, "StockBarCurrent", {
        x: barLeft + widths.currentWidth / 2, y: rowLayout.bar.y, width: widths.currentWidth, height: rowLayout.bar.height,
      }, { fill: shopColor("mintStroke"), radius: barRadius });
    }
    if (widths.addedWidth > 0) {
      addShopBox(row, "StockBarAdded", {
        x: barLeft + widths.currentWidth + widths.addedWidth / 2, y: rowLayout.bar.y, width: widths.addedWidth, height: rowLayout.bar.height,
      }, { fill: shopColor("goldText"), radius: barRadius });
    }
    row.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      event.propagationStopped = true;
      onSelectItem(line.itemId);
    });
  });

  if (!compact) {
    // 正常视口在面板底部空白区放图例；compact 高度不足（列表底到面板底仅 8px），省略图例，标题/数字仍清晰。
    const legendY = cart.listBottom - 14;
    addShopBox(parent, "StockLegendCurrentSwatch", { x: cart.box.x - 200, y: legendY, width: 10, height: 6 }, { fill: shopColor("mintStroke"), radius: 3 });
    addShopLabel(parent, "StockLegendCurrent", "当前库存", 12, { x: cart.box.x - 150, y: legendY, width: 80, height: 18 }, shopColor("mutedText"), Label.HorizontalAlign.LEFT);
    addShopBox(parent, "StockLegendAddedSwatch", { x: cart.box.x - 82, y: legendY, width: 10, height: 6 }, { fill: shopColor("goldText"), radius: 3 });
    addShopLabel(parent, "StockLegendAdded", "本次购买", 12, { x: cart.box.x - 32, y: legendY, width: 80, height: 18 }, shopColor("mutedText"), Label.HorizontalAlign.LEFT);
    addShopLabel(parent, "StockLegendScale", `按总容量 ${scale} 件计`, 12, { x: cart.box.x + 118, y: legendY, width: 180, height: 18 }, shopColor("mutedText"), Label.HorizontalAlign.RIGHT);
  }
  return { offset: scroll.getOffset() };
}
