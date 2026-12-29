import { EventTouch, Label, Node, UITransform } from "cc";
import type { PurchaseViewModel } from "./ShopUiController";
import { layoutPurchaseStockRow, stockChartScale, type ShopLayout } from "./ShopLayout";
import { addShopBox, addShopMeter, addShopLabel, addShopScrollArea, shopColor } from "./ShopUiPrimitives";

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
  refresh?(live: PurchaseViewModel): void;
}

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
  const scale = stockChartScale(view.lines);
  const title = { x: cart.box.x, y: cart.titleY, width: cart.box.width - 38, height: 26 };
  addShopLabel(parent, "PurchaseCartTitle", "全店库存", compact ? 15 : 17, title, shopColor("cream"));
  const legend = addShopLabel(parent, "StockLegendScale", `满格 ${scale} 件`, 13, title, shopColor("mutedText"), Label.HorizontalAlign.RIGHT);
  for (const [index, label] of ["现有", "新购"].entries()) {
    const x = title.x - 55 + index * 72;
    const color = shopColor(index ? "goldText" : "mintStroke");
    addShopBox(parent, "Key", { x, y: title.y, width: 12, height: 8 }, { fill: color, radius: 2 });
    addShopLabel(parent, "KeyLabel", label, 14, { ...title, x: x + 34, width: 44 }, color);
  }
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
  const updates = new Map<string, (line: PurchaseViewModel["lines"][number], limit: number) => void>();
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
    const value = addShopLabel(
      row, "StockValue", line.selectedQuantity ? `${line.ownedQuantity} → ${after}${line.unit}` : `${after}${line.unit}`, compact ? 12 : 13,
      { ...rowLayout.value }, shopColor(line.selectedQuantity > 0 ? "goldText" : "mutedText"), Label.HorizontalAlign.RIGHT,
    );
    const meter = addShopMeter(row, "StockBar", rowLayout.bar, line.ownedQuantity, scale, line.selectedQuantity);
    updates.set(line.itemId, (next, limit) => {
      const total = next.ownedQuantity + next.selectedQuantity;
      value.string = next.selectedQuantity ? `${next.ownedQuantity} → ${total}${next.unit}` : `${total}${next.unit}`;
      value.color = shopColor(next.selectedQuantity ? "goldText" : "mutedText");
      meter(next.ownedQuantity, limit, next.selectedQuantity);
    });
    row.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      event.propagationStopped = true;
      onSelectItem(line.itemId);
    });
  });

  return {
    offset: scroll.getOffset(),
    refresh(live) {
      const limit = stockChartScale(live.lines);
      legend.string = `满格 ${limit} 件`;
      for (const next of live.lines) updates.get(next.itemId)?.(next, limit);
    },
  };
}
