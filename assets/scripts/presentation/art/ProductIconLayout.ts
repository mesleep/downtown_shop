/**
 * TASK-009F 商品图标与文字的无重叠布局（纯 TypeScript，可脱离 cc 单测）。
 *
 * 约定：按钮/行的局部坐标原点在自身中心，x 向右为正；y 向上为正。
 * 图标 32×32 按 1:1 原始像素显示（不缩放），文字区从图标右侧留 gap 后开始。
 * 仅当按钮宽度足够（宽 ≥ 420 且高 ≥ 32）才显示图标——货架行在 1280×720 下宽 430，
 * 文字仍保留 376px 可用宽度；较窄窗口直接回退旧布局，绝不裁切原有文案。
 */
export const PRODUCT_ICON_SIZE = 32;
export const PRODUCT_ICON_BUTTON_INSET = 6;
export const PRODUCT_ICON_BUTTON_GAP = 8;
export const PRODUCT_ICON_BUTTON_MIN_WIDTH = 420;
export const PRODUCT_ICON_BUTTON_MIN_HEIGHT = 32;

export interface ProductIconButtonLayout {
  readonly showIcon: boolean;
  /** 图标边长（showIcon=false 时为 0）。 */
  readonly iconSize: number;
  /** 图标中心相对按钮中心的 x 偏移。 */
  readonly iconX: number;
  readonly iconY: number;
  /** 文字 Label 节点中心相对按钮中心的 x 偏移。 */
  readonly labelX: number;
  readonly labelWidth: number;
}

function legacyButtonLabel(width: number): ProductIconButtonLayout {
  return {
    showIcon: false,
    iconSize: 0,
    iconX: 0,
    iconY: 0,
    labelX: 0,
    labelWidth: Math.max(0, (Number.isFinite(width) ? width : 0) - 8),
  };
}

/**
 * 计算带前导商品图标的弹窗按钮布局；条件不足时返回与旧实现完全一致的纯文字布局。
 * 调用方应先确认图标 SpriteFrame 已成功取得，再套用 showIcon=true 的结果。
 */
export function layoutProductIconButton(width: number, height: number): ProductIconButtonLayout {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < PRODUCT_ICON_BUTTON_MIN_WIDTH ||
    height < PRODUCT_ICON_BUTTON_MIN_HEIGHT
  ) {
    return legacyButtonLabel(width);
  }
  const iconLeft = -width / 2 + PRODUCT_ICON_BUTTON_INSET;
  const iconX = iconLeft + PRODUCT_ICON_SIZE / 2;
  const labelLeft = iconLeft + PRODUCT_ICON_SIZE + PRODUCT_ICON_BUTTON_GAP;
  const labelRight = width / 2 - PRODUCT_ICON_BUTTON_INSET;
  const labelWidth = Math.max(24, labelRight - labelLeft);
  const labelX = labelLeft + labelWidth / 2;
  return {
    showIcon: true,
    iconSize: PRODUCT_ICON_SIZE,
    iconX,
    iconY: 0,
    labelX,
    labelWidth,
  };
}

export const INVENTORY_ICON_LEFT_PADDING = 12;
export const INVENTORY_ICON_LABEL_GAP = 10;
export const INVENTORY_NAME_LABEL_WIDTH = 230;

export interface InventoryProductIconLayout {
  /** 图标中心相对列左边缘的偏移。 */
  readonly iconX: number;
  /** 图标中心相对行中心的 y 偏移（0 = 行垂直居中）。 */
  readonly iconY: number;
  /** 名称 Label 中心相对列左边缘的偏移（左对齐标签 = 文本起点 + 宽度/2）。 */
  readonly nameX: number;
  readonly nameWidth: number;
}

/**
 * 库存两列行：图标放在行左内边距处、垂直居中；名称左对齐并从图标右侧 gap 后开始。
 * 1280×720 下库存行高 74、列宽 588：图标 32、名称与右侧成本之间仍有充足空间。
 */
export function layoutInventoryProductIcon(columnLeft: number, rowCenterY: number): InventoryProductIconLayout {
  const iconX = columnLeft + INVENTORY_ICON_LEFT_PADDING + PRODUCT_ICON_SIZE / 2;
  const nameStart = columnLeft + INVENTORY_ICON_LEFT_PADDING + PRODUCT_ICON_SIZE + INVENTORY_ICON_LABEL_GAP;
  return {
    iconX,
    iconY: rowCenterY,
    nameX: nameStart + INVENTORY_NAME_LABEL_WIDTH / 2,
    nameWidth: INVENTORY_NAME_LABEL_WIDTH,
  };
}
