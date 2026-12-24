import { EventTouch, Node, UITransform } from "cc";
import { type Box } from "./ShopLayout";
import { addShopBox, addShopLabel, shopColor } from "./ShopUiPrimitives";

export interface ShopChipItem {
  readonly key: string | null;
  readonly label: string;
  readonly box: Box;
  readonly active: boolean;
  readonly onSelect: (key: string | null) => void;
}

/**
 * TASK-009G 统一筛选 chip 行（采购分类一行 7 项 / 货架状态 4 项 / 货架类别 7 项）：
 * 高 34（compact 30）、选中金边 + 深木底 #5C4B2D + 金文字、未选深青底 INK_ROW；
 * 仅 TOUCH_END 触发一次选择，不改任何业务筛选语义。
 */
export function addShopChipBar(parent: Node, items: readonly ShopChipItem[], fontSize: number, namePrefix: string): void {
  items.forEach((item, index) => {
    const node = new Node(`${namePrefix}_${item.key ?? "all"}_${index}`);
    node.layer = parent.layer;
    node.parent = parent;
    // 触摸监听节点必须有 UITransform：否则 PointerEventDispatcher 排序时 cameraPriority 读取 null 会抛错。
    node.addComponent(UITransform).setContentSize(item.box.width, item.box.height);
    addShopBox(node, "ChipFace", { x: 0, y: 0, width: item.box.width, height: item.box.height }, {
      fill: shopColor(item.active ? "selectedRow" : "inkRow"),
      stroke: shopColor(item.active ? "woodStroke" : "rowStroke"),
      strokeWidth: item.active ? 2 : 1.5,
      radius: 8,
    });
    node.setPosition(item.box.x, item.box.y, 0);
    addShopLabel(node, "ChipLabel", item.label, fontSize, {
      x: 0, y: 0, width: Math.max(24, item.box.width - 10), height: Math.max(20, item.box.height - 6),
    }, shopColor(item.active ? "goldText" : "cream"), 1 /* Label.HorizontalAlign.CENTER */);
    node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      event.propagationStopped = true;
      item.onSelect(item.key);
    });
  });
}
