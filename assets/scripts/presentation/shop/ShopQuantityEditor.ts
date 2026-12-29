import { Label, Node } from "cc";
import type { PurchaseLineView } from "./ShopUiController";
import type { PurchaseLayout } from "./ShopLayout";
import { SHOP_FONTS } from "./ShopThemeTokens";
import { addShopBox, addShopButton, addShopLabel, buttonLabel, shopColor } from "./ShopUiPrimitives";
import { addShopSlider } from "../ui/ShopSliderControl";

export interface PurchaseDrawerCallbacks {
  readonly onStep: (delta: number) => void;
  readonly onInputQuantity: () => void;
  /** 10 / 50 / 满（9999，控制器会按动态上限夹取） */
  readonly onQuick: (value: number) => void;
  readonly onClear: () => void;
  readonly onSliderInput: (fraction: number) => void;
  readonly onSliderCommit: () => void;
}

export interface PurchaseDrawerHandle {
  readonly infoLabel: Label;
  readonly inputLabel: Label;
  refresh(line: PurchaseLineView): void;
}

/** 固定编辑抽屉文案（供实时更新与单测对齐）。 */
export function purchaseDrawerInfoText(line: PurchaseLineView, compact: boolean): string {
  return compact
    ? `${line.name} · 已选 ${line.selectedQuantity}/${line.maxPurchasableQuantity}`
    : `${line.name} · 已选 ${line.selectedQuantity} / 最多 ${line.maxPurchasableQuantity}`;
}

/**
 * TASK-009G 采购编辑抽屉：固定在左栏底部，不插入商品列表、不改变任何商品行位置。
 * 内容：`名称 · 已选 x / 最多 y` + [−][数量输入][+] + [10][50][满][清]（compact 只保留 −/输入/+/满/清）
 *       + 辅助细滑条（仅 normal，10px 高，可拖动微调）；主入口为 ± 与数字键盘。
 * 所有按钮只调用回调（ShopView 转发给 ShopUiController），不直接改草稿/经济状态。
 */
export function addPurchaseDrawer(
  parent: Node,
  spec: { readonly layout: PurchaseLayout; readonly compact: boolean; readonly line: PurchaseLineView; readonly callbacks: PurchaseDrawerCallbacks },
): PurchaseDrawerHandle {
  const { layout, compact, line, callbacks } = spec;
  const drawer = layout.drawer;
  const controls = layout.drawerLayout;
  addShopBox(parent, "PurchaseDrawer", drawer, {
    fill: shopColor("inkPanel"),
    stroke: shopColor("woodStroke"),
    strokeWidth: 1.5,
    radius: 10,
  });
  const infoLabel = addShopLabel(
    parent, "DrawerInfo", purchaseDrawerInfoText(line, compact), compact ? SHOP_FONTS.drawerInfoCompact : SHOP_FONTS.drawerInfo,
    controls.info, shopColor("cream"), Label.HorizontalAlign.LEFT,
  );
  const buttonFont = compact ? 18 : 22;
  addShopButton(parent, {
    name: "DrawerMinus", box: controls.minus, text: "−", fontSize: buttonFont, tone: "ghost",
    onClick: () => callbacks.onStep(-1),
  });
  const inputNode = addShopButton(parent, {
    name: "DrawerQuantity", box: controls.input, text: String(line.selectedQuantity), fontSize: compact ? 18 : 21, tone: "ghost",
    onClick: () => callbacks.onInputQuantity(),
  });
  const inputLabel = buttonLabel(inputNode);
  if (inputLabel === null) throw new Error("DrawerQuantity label missing");
  addShopButton(parent, {
    name: "DrawerPlus", box: controls.plus, text: "+", fontSize: buttonFont, tone: "ghost",
    onClick: () => callbacks.onStep(1),
  });
  const quickFont = compact ? 14 : 15;
  if (controls.quick10 !== null) {
    addShopButton(parent, { name: "DrawerQuick10", box: controls.quick10, text: "+10", fontSize: quickFont, tone: "wood", onClick: () => callbacks.onQuick(10) });
  }
  if (controls.quick50 !== null) {
    addShopButton(parent, { name: "DrawerQuick50", box: controls.quick50, text: "+50", fontSize: quickFont, tone: "wood", onClick: () => callbacks.onQuick(50) });
  }
  addShopButton(parent, { name: "DrawerQuickFill", box: controls.quickFill, text: "满", fontSize: quickFont, tone: "wood", onClick: () => callbacks.onQuick(9999) });
  addShopButton(parent, { name: "DrawerQuickClear", box: controls.quickClear, text: "清", fontSize: quickFont, tone: "wood", onClick: () => callbacks.onClear() });
  if (controls.auxSlider !== null) {
    addShopSlider(parent, {
      name: "PurchaseAuxSlider",
      box: controls.auxSlider,
      value: line.maxPurchasableQuantity > 0 ? line.selectedQuantity / line.maxPurchasableQuantity : 0,
      tone: "gold",
      auxiliary: true,
      disabled: line.maxPurchasableQuantity <= 0,
      onInput: callbacks.onSliderInput,
      onCommit: callbacks.onSliderCommit,
    });
    if (controls.auxCaption !== null) {
      addShopLabel(parent, "AuxCaption", "微调", 12, controls.auxCaption, shopColor("mutedText"), Label.HorizontalAlign.LEFT);
    }
  }
  const handle: PurchaseDrawerHandle = {
    infoLabel,
    inputLabel,
    refresh: (live: PurchaseLineView): void => {
      infoLabel.string = purchaseDrawerInfoText(live, compact);
      inputLabel.string = String(live.selectedQuantity);
    },
  };
  return handle;
}
