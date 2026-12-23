import { describe, expect, it } from "vitest";
import {
  INVENTORY_ICON_LABEL_GAP,
  INVENTORY_ICON_LEFT_PADDING,
  INVENTORY_NAME_LABEL_WIDTH,
  PRODUCT_ICON_BUTTON_GAP,
  PRODUCT_ICON_BUTTON_INSET,
  PRODUCT_ICON_BUTTON_MIN_HEIGHT,
  PRODUCT_ICON_BUTTON_MIN_WIDTH,
  PRODUCT_ICON_SIZE,
  layoutInventoryProductIcon,
  layoutProductIconButton,
} from "../../../assets/scripts/presentation/art/ProductIconLayout";

describe("TASK-009F 商品图标按钮布局（前导图标 + 文字不重叠）", () => {
  it("常量：32×32 图标、4px 以内边距与 >=420×32 的启用门槛", () => {
    expect(PRODUCT_ICON_SIZE).toBe(32);
    expect(PRODUCT_ICON_BUTTON_INSET).toBe(6);
    expect(PRODUCT_ICON_BUTTON_GAP).toBe(8);
    expect(PRODUCT_ICON_BUTTON_MIN_WIDTH).toBe(420);
    expect(PRODUCT_ICON_BUTTON_MIN_HEIGHT).toBe(32);
  });

  it("1280×720 采购行(699×32~38)、货架行(430×41)、库存行/宽按钮 都启用图标且图标、文字均在按钮内", () => {
    const cases: Array<readonly [number, number]> = [
      [699, 32],
      [699, 38.4],
      [430, 37.6],
      [430, 48],
      [511, 36],
      [1000, 52],
      [420, 32],
    ];
    for (const [width, height] of cases) {
      const layout = layoutProductIconButton(width, height);
      expect(layout.showIcon, `${width}×${height}`).toBe(true);
      expect(layout.iconSize).toBe(32);
      expect(layout.iconY).toBe(0);
      const iconLeft = layout.iconX - layout.iconSize / 2;
      const iconRight = layout.iconX + layout.iconSize / 2;
      const iconTop = layout.iconY + layout.iconSize / 2;
      const iconBottom = layout.iconY - layout.iconSize / 2;
      expect(iconLeft).toBeGreaterThanOrEqual(-width / 2);
      expect(iconRight).toBeLessThanOrEqual(width / 2);
      expect(iconTop).toBeLessThanOrEqual(height / 2);
      expect(iconBottom).toBeGreaterThanOrEqual(-height / 2);
      const labelLeft = layout.labelX - layout.labelWidth / 2;
      const labelRight = layout.labelX + layout.labelWidth / 2;
      expect(labelLeft).toBeGreaterThanOrEqual(-width / 2);
      expect(labelRight).toBeLessThanOrEqual(width / 2);
      // 图标右缘 → 文字区左缘至少留 gap，绝不叠在文字上。
      expect(labelLeft).toBeGreaterThanOrEqual(iconRight + PRODUCT_ICON_BUTTON_GAP);
      expect(layout.labelWidth).toBeGreaterThan(200);
      // 文字区左边缘与图标共用同一左内边距。
      expect(iconLeft).toBeCloseTo(-width / 2 + PRODUCT_ICON_BUTTON_INSET, 6);
    }
  });

  it("货架行 430 宽仍保留 >= 376px 文字区（最长文案约 350px 可完整显示，不靠缩字）", () => {
    const layout = layoutProductIconButton(430, 37.6);
    expect(layout.showIcon).toBe(true);
    expect(layout.labelWidth).toBeGreaterThanOrEqual(376);
    expect(layout.iconX).toBe(-215 + PRODUCT_ICON_BUTTON_INSET + 16);
    expect(layout.labelX).toBeCloseTo(20, 6);
    // 旧实现文字区为 width-8=422；图标版只比它窄 46px，且不再需要给左侧留 46px 空白。
    expect(layout.labelX - layout.labelWidth / 2).toBeCloseTo(-169, 6);
  });

  it("窄按钮/矮行回退旧纯文字布局（图标不显示，文字仍居中占满 width-8）", () => {
    for (const [width, height] of [[419, 40], [380, 38], [300, 36], [200, 44], [100, 32], [420, 31.9], [430, 24]] as const) {
      const layout = layoutProductIconButton(width, height);
      expect(layout.showIcon, `${width}×${height}`).toBe(false);
      expect(layout.iconSize).toBe(0);
      expect(layout.iconX).toBe(0);
      expect(layout.iconY).toBe(0);
      expect(layout.labelX).toBe(0);
      expect(layout.labelWidth).toBe(Math.max(0, width - 8));
    }
  });

  it("非法尺寸不抛异常且不启用图标", () => {
    for (const [width, height] of [[Number.NaN, 40], [430, Number.NaN], [Number.POSITIVE_INFINITY, 40], [-10, 40], [430, -1]] as const) {
      const layout = layoutProductIconButton(width, height);
      expect(layout.showIcon).toBe(false);
      expect(Number.isFinite(layout.labelWidth)).toBe(true);
      expect(layout.labelWidth).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("TASK-009F 库存行图标布局（图标在名称左侧，垂直居中）", () => {
  it("1280×720 第一列（列左 -588）：图标 32×32 左内边距 12，名称从图标右侧 gap 后开始", () => {
    const columnLeft = -588;
    const cy = 100;
    const layout = layoutInventoryProductIcon(columnLeft, cy);
    expect(layout.iconX).toBe(columnLeft + INVENTORY_ICON_LEFT_PADDING + PRODUCT_ICON_SIZE / 2);
    expect(layout.iconY).toBe(cy);
    expect(layout.iconX - PRODUCT_ICON_SIZE / 2).toBe(columnLeft + 12);
    expect(layout.iconX + PRODUCT_ICON_SIZE / 2).toBe(columnLeft + 44);
    const nameStart = layout.nameX - layout.nameWidth / 2;
    expect(layout.nameWidth).toBe(INVENTORY_NAME_LABEL_WIDTH);
    expect(nameStart).toBe(columnLeft + 54);
    expect(nameStart - (layout.iconX + PRODUCT_ICON_SIZE / 2)).toBe(INVENTORY_ICON_LABEL_GAP);
  });

  it("两列镜像：图标与名称偏移只依赖列左边缘，不随行号变化；与右侧成本标签在 1280 下不重叠", () => {
    for (const rowCenterY of [190, 90, -10, -110, -210]) {
      const first = layoutInventoryProductIcon(-588, rowCenterY);
      const second = layoutInventoryProductIcon(48, rowCenterY);
      expect(second.iconX - first.iconX).toBe(636);
      expect(second.nameX - first.nameX).toBe(636);
      expect(first.iconY).toBe(rowCenterY);
      expect(second.iconY).toBe(rowCenterY);
    }
    // 1280×720：modal 宽 1256、colW 588；成本标签右对齐区起点 = cx+colW/2-110-100。
    const colLeft = -588;
    const colW = 588;
    const name = layoutInventoryProductIcon(colLeft, 100);
    const nameLabelRight = name.nameX + name.nameWidth / 2;
    const costLabelLeft = colLeft + colW / 2 + colW / 2 - 110 - 100;
    expect(nameLabelRight).toBeLessThan(costLabelLeft);
    expect(nameLabelRight).toBe(colLeft + 284);
    expect(costLabelLeft).toBe(colLeft + 378);
  });
});
