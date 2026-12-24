import { EventTouch, Graphics, Label, Node, UITransform } from "cc";
import type { PurchaseLineView, ShelfItemView } from "./ShopUiController";
import { formatYuan } from "../ui/MoneyFormat";
import { availabilityLabel } from "./StockStatus";
import { layoutPurchaseRow, layoutShelfRow } from "./ShopLayout";
import { resolveShopRowStyle, shopRowStatusTag, SHOP_TOKEN_HEX } from "./ShopThemeTokens";
import {
  addShopBox,
  addShopLabel,
  addShopProductIcon,
  shopColor,
  shopHexColor,
  shopProductIconAvailable,
} from "./ShopUiPrimitives";

export interface PurchaseProductRowSpec {
  readonly parent: Node;
  readonly x: number;
  readonly y: number;
  /** 行节点宽 = 列表可用宽（内部视觉底板左右各内缩 2px）。 */
  readonly rowWidth: number;
  /** 视觉行高（= rowHeight - gap）。 */
  readonly rowHeight: number;
  readonly line: PurchaseLineView;
  /** 是否为当前编辑展开项（来自 view.selectedItemId），不是“已选数量>0”。 */
  readonly selected: boolean;
  readonly compact: boolean;
  readonly onSelect: () => void;
}

/**
 * 采购商品行（固定 42px 步进 / compact 36px）：
 * [32×32图标 x+10] 名称 x+54（16px，缺图集时退回 x+14） | 右对齐 14px：采购价 / 缺货等状态+持有 / 已选。
 * 普通行 INK_ROW；选中行深木 #5C4B2D + 金边；缺货只加左 4px 珊瑚条 + 珊瑚状态字，绝不整行酒红。
 */
export function addPurchaseProductRow(spec: PurchaseProductRowSpec): Node {
  const { parent, rowWidth, rowHeight, line, compact, selected, onSelect } = spec;
  const hasIcon = shopProductIconAvailable(line.itemId);
  const layout = layoutPurchaseRow(rowWidth, hasIcon);
  const style = resolveShopRowStyle(line.stockStatus, selected);
  const node = new Node(`PurchaseRow_${line.itemId}`);
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(rowWidth, rowHeight);
  node.setPosition(spec.x, spec.y, 0);
  const graphics = node.addComponent(Graphics);
  const innerLeft = -rowWidth / 2 + 2;
  const innerWidth = rowWidth - 4;
  graphics.lineWidth = selected ? 2 : 1.5;
  graphics.fillColor = shopHexColor(style.fill);
  graphics.strokeColor = shopHexColor(style.stroke);
  graphics.roundRect(innerLeft, -rowHeight / 2, innerWidth, rowHeight, 8);
  graphics.fill();
  graphics.stroke();
  if (style.strip !== null) {
    graphics.fillColor = shopHexColor(style.strip);
    graphics.roundRect(innerLeft, -rowHeight / 2 + 4, 4, Math.max(4, rowHeight - 8), 2);
    graphics.fill();
  }
  if (hasIcon) addShopProductIcon(node, line.itemId, layout.iconX, 0, 32);
  addShopLabel(node, "Name", line.name, compact ? 15 : 16, { ...layout.name, height: 26 }, shopHexColor(style.nameColor), Label.HorizontalAlign.LEFT);
  addShopLabel(
    node, "Price", `采购价 ${formatYuan(line.purchasePriceCents)}`, compact ? 13 : 14,
    { ...layout.price, height: 24 }, shopHexColor(style.valueColor), Label.HorizontalAlign.RIGHT,
  );
  addShopLabel(
    node, "Status", `${availabilityLabel(line.stockStatus, "procurement_total")} ${line.ownedQuantity}${line.unit}`, compact ? 13 : 14,
    { ...layout.status, height: 24 }, shopHexColor(style.statusColor), Label.HorizontalAlign.RIGHT,
  );
  addShopLabel(
    node, "Selected", `已选 ${line.selectedQuantity}`, compact ? 13 : 14,
    { ...layout.selected, height: 24 },
    shopHexColor(line.selectedQuantity > 0 ? "goldText" : "mutedText"), Label.HorizontalAlign.RIGHT,
  );
  node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
    event.propagationStopped = true;
    onSelect();
  });
  return node;
}

export interface ShelfProductRowSpec {
  readonly parent: Node;
  readonly x: number;
  readonly y: number;
  readonly rowWidth: number;
  readonly rowHeight: number;
  readonly item: ShelfItemView;
  readonly compact: boolean;
  readonly onSelect: () => void;
}

/**
 * 货架列表行（48px / compact 38px）：
 * [32×32图标] 名称 [缺货/库存不足]  …… 右对齐 `仓12 · 架0 · 预留0`（14px）。
 * 选中金边 + 深木底；普通 INK_ROW；缺货仅珊瑚标签 + 左 4px 珊瑚条（不整行红）。
 */
export function addShelfProductRow(spec: ShelfProductRowSpec): Node {
  const { parent, rowWidth, rowHeight, item, compact, onSelect } = spec;
  const hasIcon = shopProductIconAvailable(item.itemId);
  const layout = layoutShelfRow(rowWidth, hasIcon);
  const style = resolveShopRowStyle(item.stockStatus, item.selected);
  const node = new Node(`ShelfRow_${item.itemId}`);
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(rowWidth, rowHeight);
  node.setPosition(spec.x, spec.y, 0);
  const graphics = node.addComponent(Graphics);
  const innerLeft = -rowWidth / 2 + 2;
  const innerWidth = rowWidth - 4;
  graphics.lineWidth = item.selected ? 2 : 1.5;
  graphics.fillColor = shopHexColor(style.fill);
  graphics.strokeColor = shopHexColor(style.stroke);
  graphics.roundRect(innerLeft, -rowHeight / 2, innerWidth, rowHeight, 8);
  graphics.fill();
  graphics.stroke();
  if (style.strip !== null) {
    graphics.fillColor = shopHexColor(style.strip);
    graphics.roundRect(innerLeft, -rowHeight / 2 + 4, 4, Math.max(4, rowHeight - 8), 2);
    graphics.fill();
  }
  if (hasIcon) addShopProductIcon(node, item.itemId, layout.iconX, 0, 32);
  addShopLabel(node, "Name", item.name, compact ? 14 : 15, { ...layout.name, height: 24 }, shopHexColor(style.nameColor), Label.HorizontalAlign.LEFT);
  const tag = shopRowStatusTag(item.stockStatus);
  if (tag !== null) {
    // 缺货/库存不足标签加一层深青小底（INK_PANEL），珊瑚/金文字对比 >= 5.5:1，选中深木底上仍清晰。
    addShopBox(node, "StockTagPill", { x: layout.tag.x, y: 0, width: 62, height: 22 }, {
      fill: shopColor("inkPanel"), stroke: shopColor("panelStroke"), strokeWidth: 1, radius: 6,
    });
    addShopLabel(node, "StockTag", tag, compact ? 12 : 13, { ...layout.tag, height: 22 }, shopHexColor(item.stockStatus === "out" ? SHOP_TOKEN_HEX.coralStatus : SHOP_TOKEN_HEX.goldText), Label.HorizontalAlign.CENTER);
  }
  addShopLabel(
    node, "Stats",
    `仓${item.warehouseQuantity} · 架${item.shelfQuantity} · 预留${item.reservedQuantity}`,
    compact ? 13 : 14,
    { ...layout.stats, height: 24 }, shopHexColor(style.statsColor), Label.HorizontalAlign.RIGHT,
  );
  node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
    event.propagationStopped = true;
    onSelect();
  });
  return node;
}

/** 供其它模块复用的统一缺货提示色（珊瑚），避免散落十六进制。 */
export const SHOP_STATUS_CORAL = shopColor("coralStatus");
