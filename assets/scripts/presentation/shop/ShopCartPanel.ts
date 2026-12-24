import { Label, Node, UITransform } from "cc";
import type { PurchaseViewModel } from "./ShopUiController";
import { formatYuan } from "../ui/MoneyFormat";
import { layoutCartRow } from "./ShopLayout";
import type { ShopLayout } from "./ShopLayout";
import { addShopBasketIcon, addShopBox, addShopButton, addShopLabel, addShopScrollArea, shopColor } from "./ShopUiPrimitives";

export interface ShopCartPanelSpec {
  readonly parent: Node;
  readonly layout: ShopLayout;
  readonly view: PurchaseViewModel;
  readonly initialScrollOffset: number;
  readonly onScroll: (offset: number) => void;
  readonly onStep: (itemId: string, delta: number) => void;
  readonly onRemove: (itemId: string) => void;
}

export interface ShopCartPanelHandle {
  /** 钳制后的当前滚动偏移（购物车行变少时自动回落），供 ShopView 持久化。 */
  readonly offset: number;
}

/**
 * TASK-009G 右侧购物车面板（独立深色卡片）：
 * - 标题 `已选商品 · N 种 · M 件`；行高 54（compact 44），每行 名称×数量 / 小计 / − + 移除；
 * - 最多可见 6 行，超出内部滚动（Mask 裁切 + 拖拽/滚轮 + 细滚动条），不撑出面板；
 * - 空态：像素购物篮 + 暖白说明（保留原空态文案语义），不再是大块纯空深蓝。
 * 只读 view.cartLines，加减/移除仅通过回调转发给 ShopUiController。
 */
export function addShopCartPanel(spec: ShopCartPanelSpec): ShopCartPanelHandle {
  const { parent, layout, view, onScroll, onStep, onRemove } = spec;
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
    `已选商品 · ${view.cartLines.length} 种 · ${view.draftQuantity} 件`,
    compact ? 15 : 17,
    { x: cart.box.x, y: cart.titleY, width: cart.box.width - 24, height: 28 },
    shopColor("goldText"), Label.HorizontalAlign.CENTER,
  );
  if (view.cartLines.length === 0) {
    addShopBasketIcon(parent, cart.box.x, cart.emptyY + 46, 1.25);
    addShopLabel(
      parent, "PurchaseCartEmptyTitle", "尚未选购商品", compact ? 16 : 18,
      { x: cart.box.x, y: cart.emptyY + 8, width: cart.box.width - 40, height: 28 },
      shopColor("warmWhite"), Label.HorizontalAlign.CENTER,
    );
    addShopLabel(
      parent, "PurchaseCartEmptyHint", "点击左侧商品展开数量编辑", compact ? 13 : 14,
      { x: cart.box.x, y: cart.emptyY - 22, width: cart.box.width - 40, height: 24 },
      shopColor("mutedText"), Label.HorizontalAlign.CENTER,
    );
    return { offset: 0 };
  }
  const cartRowHeight = layout.purchase.cartRowHeight;
  const contentHeight = Math.max(cart.listHeight, view.cartLines.length * cartRowHeight);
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
  const rowLayout = layoutCartRow(cart.rowWidth, compact);
  view.cartLines.forEach((line, index) => {
    const rowY = contentHeight / 2 - index * cartRowHeight - cartRowHeight / 2;
    const row = new Node(`CartRow_${line.itemId}`);
    row.layer = scroll.content.layer;
    row.parent = scroll.content;
    row.addComponent(UITransform).setContentSize(cart.rowWidth, layout.purchase.cartRowBoxHeight);
    row.setPosition(0, rowY, 0);
    addShopBox(row, "CartRowBg", { x: 0, y: 0, width: cart.rowWidth, height: layout.purchase.cartRowBoxHeight }, {
      fill: shopColor("inkRow"),
      stroke: shopColor("rowStroke"),
      strokeWidth: 1.5,
      radius: 8,
    });
    addShopLabel(row, "CartRowName", `${line.name} ×${line.selectedQuantity}`, compact ? 14 : 15, rowLayout.name, shopColor("cream"), Label.HorizontalAlign.LEFT);
    addShopLabel(row, "CartRowSubtotal", formatYuan(line.lineTotalCents), compact ? 14 : 15, rowLayout.subtotal, shopColor("goldText"), Label.HorizontalAlign.RIGHT);
    const small = compact ? 16 : 20;
    addShopButton(row, {
      name: "CartMinus", box: rowLayout.minus, text: "−", fontSize: small, tone: "ghost",
      onClick: () => onStep(line.itemId, -1),
    });
    addShopButton(row, {
      name: "CartPlus", box: rowLayout.plus, text: "+", fontSize: small, tone: "ghost",
      onClick: () => onStep(line.itemId, 1),
    });
    addShopButton(row, {
      name: "CartRemove", box: rowLayout.remove, text: "移除", fontSize: compact ? 12 : 13, tone: "wood",
      onClick: () => onRemove(line.itemId),
    });
  });
  return { offset: scroll.getOffset() };
}
