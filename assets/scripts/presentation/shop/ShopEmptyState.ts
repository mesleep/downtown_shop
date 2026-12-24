import { Label, Node } from "cc";
import { type Box } from "./ShopLayout";
import { addShopBox, addShopButton, addShopCrateIcon, addShopLabel, shopColor } from "./ShopUiPrimitives";

export interface ShopEmptyStateSpec {
  readonly box: Box;
  readonly iconKind: "crate" | "basket" | null;
  readonly iconY: number;
  readonly title: string;
  readonly titleY: number;
  readonly hint: string;
  readonly hintY: number;
  readonly hint2?: string;
  readonly hint2Y?: number;
  readonly button?: { readonly box: Box; readonly text: string; readonly onClick: () => void };
  readonly emphasis?: "empty" | "full";
}

/**
 * TASK-009G 右栏空/满态卡片：暖木图标 + 标题 + 说明 + 可选唯一主操作。
 * 空态（补货筛选无结果）与满态（货架已满 → 去定价页）都不再展示禁用的数量控件堆叠。
 */
export function addShopEmptyState(parent: Node, spec: ShopEmptyStateSpec): Node {
  const root = new Node("ShopEmptyState");
  root.layer = parent.layer;
  root.parent = parent;
  addShopBox(root, "EmptyCard", spec.box, {
    fill: shopColor("inkPanel"),
    stroke: shopColor("panelStroke"),
    strokeWidth: 1.5,
    radius: 10,
  });
  if (spec.iconKind === "crate") addShopCrateIcon(root, spec.box.x, spec.iconY, 1.25);
  else if (spec.iconKind === "basket") addShopCrateIcon(root, spec.box.x, spec.iconY, 1.1);
  addShopLabel(
    root, "EmptyTitle", spec.title, 21,
    { x: spec.box.x, y: spec.titleY, width: spec.box.width - 40, height: 32 },
    shopColor(spec.emphasis === "full" ? "goldText" : "cream"), Label.HorizontalAlign.CENTER,
  );
  addShopLabel(
    root, "EmptyHint", spec.hint, 16,
    { x: spec.box.x, y: spec.hintY, width: spec.box.width - 48, height: 28 },
    shopColor(spec.emphasis === "full" ? "warmWhite" : "mutedText"), Label.HorizontalAlign.CENTER,
  );
  if (spec.hint2 !== undefined && spec.hint2Y !== undefined) {
    addShopLabel(
      root, "EmptyHintB", spec.hint2, 14,
      { x: spec.box.x, y: spec.hint2Y, width: spec.box.width - 48, height: 24 },
      shopColor("mutedText"), Label.HorizontalAlign.CENTER,
    );
  }
  if (spec.button !== undefined) {
    addShopButton(root, {
      name: "EmptyPrimaryAction",
      box: spec.button.box,
      text: spec.button.text,
      fontSize: 18,
      tone: "primary",
      onClick: spec.button.onClick,
    });
  }
  return root;
}
