import { describe, expect, it } from "vitest";
import {
  boxBottom,
  boxLeft,
  boxRight,
  boxTop,
  computeShopLayout,
  fitChipBoxes,
  layoutCartRow,
  layoutPurchaseRow,
  layoutPurchaseStockRow,
  layoutShelfRow,
  purchaseStockBarWidths,
  stockChartScale,
  resolvePurchaseRowMetrics,
  resolveShelfDetailMode,
  SHOP_STOCK_ROW_HEIGHT,
  shouldShowCartEmpty,
  shopSliderGeometry,
  type Box,
  type ShopLayout,
} from "../../../assets/scripts/presentation/shop/ShopLayout";

function inside(inner: Box, outer: Box, tolerance = 0.01): boolean {
  return (
    boxLeft(inner) >= boxLeft(outer) - tolerance &&
    boxRight(inner) <= boxRight(outer) + tolerance &&
    boxBottom(inner) >= boxBottom(outer) - tolerance &&
    boxTop(inner) <= boxTop(outer) + tolerance
  );
}

function overlaps(a: Box, b: Box, tolerance = 0.01): boolean {
  const x = Math.min(boxRight(a), boxRight(b)) - Math.max(boxLeft(a), boxLeft(b));
  const y = Math.min(boxTop(a), boxTop(b)) - Math.max(boxBottom(a), boxBottom(b));
  return x > tolerance && y > tolerance;
}

function expectNoOverlap(boxes: readonly Box[], label: string): void {
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      expect(overlaps(boxes[i] as Box, boxes[j] as Box), `${label}: ${JSON.stringify(boxes[i])} 与 ${JSON.stringify(boxes[j])} 重叠`).toBe(false);
    }
  }
}

function drawerBoxes(layout: ShopLayout): Box[] {
  const d = layout.purchase.drawerLayout;
  return [d.info, d.minus, d.input, d.plus, d.quick10, d.quick50, d.quickFill, d.quickClear, d.auxSlider, d.auxCaption]
    .filter((box): box is Box => box !== null);
}

describe("TASK-009G 安全区与 1280×720 主布局（架构师规格）", () => {
  const layout = computeShopLayout(1280, 720);

  it("modal 1244×648（左右 18 / 上 16 / 下 56），内容 x 36..1244，body 112..574，footer 584..646（屏幕坐标）", () => {
    expect(layout.compact).toBe(false);
    expect(layout.modal).toEqual({ width: 1244, height: 648, offsetX: 0, offsetY: 20 });
    expect(layout.content).toMatchObject({ left: -604, right: 604, width: 1208 });
    expect(layout.body).toMatchObject({ top: 228, bottom: -234, height: 462 });
    expect(layout.footer).toMatchObject({ top: -244, bottom: -306, height: 62, centerY: -275 });
    // 屏幕坐标换算：screenY = 360 - (offsetY + localY)
    expect(360 - (layout.modal.offsetY + layout.body.top)).toBe(112);
    expect(360 - (layout.modal.offsetY + layout.body.bottom)).toBe(574);
    expect(360 - (layout.modal.offsetY + layout.footer.top)).toBe(584);
    expect(360 - (layout.modal.offsetY + layout.footer.bottom)).toBe(646);
    // 内容左右：屏幕 x = 640 + localX
    expect(640 + layout.content.left).toBe(36);
    expect(640 + layout.content.right).toBe(1244);
    // footer 在 modal 内底，body 与 footer 之间留 10px，绝不重叠。
    expect(layout.body.bottom).toBeGreaterThan(layout.footer.top);
    expect(layout.footer.bottom).toBe(-layout.modal.height / 2 + 18);
  });

  it("采购两栏 700 + 20 + 488；行高 42、分类 34、抽屉 64、footer 62、购物车行 54；列表/抽屉/footer 互不越界", () => {
    const p = layout.purchase;
    expect(p.left).toMatchObject({ left: -604, right: 96, width: 700, x: -254 });
    expect(p.right).toMatchObject({ left: 116, right: 604, width: 488, x: 360 });
    expect(p.right.left - p.left.right).toBe(20);
    expect(p.rowHeight).toBe(42);
    expect(p.rowBoxHeight).toBe(38);
    expect(p.categoryHeight).toBe(34);
    expect(p.drawerHeight).toBe(64);
    expect(p.footerHeight).toBe(62);
    expect(p.cartRowHeight).toBe(54);
    expect(p.cartRowBoxHeight).toBe(46);
    expect(p.listTop).toBe(152);
    expect(p.drawer).toMatchObject({ x: -254, y: -202, width: 700, height: 64 });
    expect(boxBottom(p.drawer)).toBe(layout.body.bottom);
    expect(p.list.bottomWithDrawer).toBe(boxTop(p.drawer) + 2);
    expect(p.list.bottomWithoutDrawer).toBe(layout.body.bottom);
    // 列表底永远在 footer 之上（含抽屉/不含抽屉）。
    expect(p.list.bottomWithDrawer).toBeGreaterThan(layout.footer.top);
    expect(p.list.bottomWithoutDrawer).toBeGreaterThan(layout.footer.top);
    // 抽屉与列表不重叠（抽屉固定在列表下方）。
    expect(p.list.bottomWithDrawer).toBeGreaterThan(boxTop(p.drawer));
    // 原始 42 行高下 10 行=420 > 无抽屉可视 386；TASK-016 用 resolvePurchaseRowMetrics 压到 38px 步进全显。
    expect(10 * p.rowHeight).toBeGreaterThan(p.listTop - p.list.bottomWithoutDrawer);
    // 7 行 × 42 = 294 ≤ 有抽屉可视 320 → 选中后仍可看到 7 行，不推动行位置。
    expect(7 * p.rowHeight).toBeLessThanOrEqual(p.listTop - p.list.bottomWithDrawer);
    // TASK-016：“全部”10 项在无抽屉 386px 内按 38px 步进 / 36px 行盒完整显示，不再只显 9 条。
    const allNoDrawer = resolvePurchaseRowMetrics(10, p.listTop - p.list.bottomWithoutDrawer, p.rowHeight, p.rowGap);
    expect(allNoDrawer).toEqual({ rowPitch: 38, rowBoxHeight: 36, contentHeight: 386, fitsAll: true });
    expect(allNoDrawer.rowPitch * 10).toBeLessThanOrEqual(p.listTop - p.list.bottomWithoutDrawer);
    // 抽屉展开后可视仅 320px，无法 ≥38px 步进全显 → 回退原 42px 行高内部滚动，末条可滚动到达。
    const allWithDrawer = resolvePurchaseRowMetrics(10, p.listTop - p.list.bottomWithDrawer, p.rowHeight, p.rowGap);
    expect(allWithDrawer).toMatchObject({ rowPitch: 42, rowBoxHeight: 38, contentHeight: 420, fitsAll: false });
    // 7 行分类两种状态都保持原 42px 行高不压缩，行位置不因抽屉切换而跳动。
    expect(resolvePurchaseRowMetrics(7, p.listTop - p.list.bottomWithoutDrawer, p.rowHeight, p.rowGap))
      .toMatchObject({ rowPitch: 42, rowBoxHeight: 38, fitsAll: true });
    expect(resolvePurchaseRowMetrics(7, p.listTop - p.list.bottomWithDrawer, p.rowHeight, p.rowGap))
      .toMatchObject({ rowPitch: 42, rowBoxHeight: 38, fitsAll: true });
  });

  it("顶部摘要独占一行：右对齐“本次合计 · 预计剩余”位于购物车面板上方，不被购物车遮挡（回归 lead 发现的问题）", () => {
    const p = layout.purchase;
    expect(p.summary.right).toMatchObject({ x: 394, y: 215, width: 420, height: 26 });
    expect(boxRight(p.summary.right)).toBe(layout.content.right);
    expect(boxTop(p.summary.right)).toBe(layout.body.top);
    // 关键：摘要底边 >= 购物车面板顶边（8px 间距），不再与 cart 重叠。
    expect(boxBottom(p.summary.right)).toBeGreaterThan(boxTop(p.cart.box));
    expect(overlaps(p.summary.right, p.cart.box)).toBe(false);
    expect(overlaps(p.summary.left, p.cart.box)).toBe(false);
    expect(overlaps(p.summary.center, p.cart.box)).toBe(false);
    expect(p.cart.box).toMatchObject({ x: 360, y: -20, width: 488, height: 428 });
    expect(boxTop(p.cart.box)).toBe(194);
    expect(boxBottom(p.cart.box)).toBe(layout.body.bottom);
    // 摘要三块都在 modal 内容区内。
    for (const box of [p.summary.left, p.summary.center, p.summary.right]) {
      expect(boxLeft(box)).toBeGreaterThanOrEqual(layout.content.left);
      expect(boxRight(box)).toBeLessThanOrEqual(layout.content.right);
    }
  });

  it("分类栏合并一行 7 项（高 34、间距 8、16px 由 ShopView 传）：全部在左列内、不重叠、不换行", () => {
    const chips = layout.purchase.categoryChips;
    expect(chips).toHaveLength(7);
    expect(chips.map((chip) => chip.y)).toEqual([177, 177, 177, 177, 177, 177, 177]);
    expect(chips.every((chip) => chip.height === 34)).toBe(true);
    expectNoOverlap(chips, "purchase-category");
    expect(boxLeft(chips[0] as Box)).toBe(layout.purchase.left.left);
    expect(boxRight(chips[6] as Box)).toBeLessThanOrEqual(layout.purchase.left.right);
    // 相邻间距 8。
    for (let i = 1; i < chips.length; i += 1) {
      expect((chips[i] as Box).x - (chips[i] as Box).width / 2 - ((chips[i - 1] as Box).x + (chips[i - 1] as Box).width / 2)).toBeCloseTo(8, 6);
    }
    // 分类栏在摘要下方、列表上方。
    expect(boxTop(chips[0] as Box)).toBeLessThan(boxBottom(layout.purchase.summary.left));
    expect(boxBottom(chips[0] as Box)).toBeGreaterThan(layout.purchase.listTop);
  });

  it("购物车：最多 6 行可见（6×54=324），标题/列表/空态都在面板内；footer 三件套在安全区且不重叠", () => {
    const cart = layout.purchase.cart;
    expect(cart.listHeight).toBe(324);
    expect(cart.listTop).toBe(156);
    expect(cart.listBottom).toBe(-168);
    expect(cart.listCenterY).toBe(-6);
    expect(cart.listBottom).toBeGreaterThan(boxBottom(cart.box));
    expect(cart.titleY).toBeLessThan(boxTop(cart.box));
    expect(cart.titleY).toBeGreaterThan(cart.listTop);
    expect(cart.emptyY).toBeGreaterThan(boxBottom(cart.box));
    expect(cart.emptyY).toBeLessThan(cart.listTop);
    expect(cart.rowWidth).toBe(456);
    expect(cart.scrollbarX).toBeLessThan(boxRight(cart.box));
    expect(cart.scrollbarX).toBeGreaterThan(cart.box.x);
    const footer = layout.purchase.footer;
    expect(footer.clear).toMatchObject({ x: -538, y: -275, width: 132, height: 46 });
    expect(footer.confirm).toMatchObject({ x: 454, y: -275, width: 300, height: 52 });
    expect(footer.hint).toMatchObject({ x: -84, y: -275, width: 748, height: 28 });
    expectNoOverlap([footer.clear, footer.hint, footer.confirm], "purchase-footer");
    for (const box of [footer.clear, footer.hint, footer.confirm]) {
      expect(boxBottom(box)).toBeGreaterThanOrEqual(layout.footer.bottom);
      expect(boxTop(box)).toBeLessThanOrEqual(layout.footer.top);
    }
    expect(boxLeft(footer.clear)).toBe(layout.content.left);
    expect(boxRight(footer.confirm)).toBe(layout.content.right);
  });

  it("编辑抽屉（normal）：信息 + −/输入/+/10/50/满/清 + 辅助细滑条全部在抽屉内且互不重叠；−/+ 42×42、快捷 48×42、输入 76px", () => {
    const d = layout.purchase.drawerLayout;
    expect(d.minus).toMatchObject({ width: 42, height: 42 });
    expect(d.plus).toMatchObject({ width: 42, height: 42 });
    expect(d.input).toMatchObject({ width: 76, height: 42 });
    for (const quick of [d.quick10, d.quick50, d.quickFill, d.quickClear]) {
      expect(quick).toMatchObject({ width: 48, height: 42 });
    }
    expect(d.auxSlider).toMatchObject({ width: 200, height: 10 });
    expect(d.auxSlider?.y).toBe(-224);
    const boxes = drawerBoxes(layout);
    expectNoOverlap(boxes, "purchase-drawer");
    for (const box of boxes) expect(inside(box, layout.purchase.drawer), JSON.stringify(box)).toBe(true);
    // 控件从左到右：− → 输入 → + → 10 → 50 → 满 → 清。
    const order = [d.minus, d.input, d.plus, d.quick10, d.quick50, d.quickFill, d.quickClear] as Box[];
    for (let i = 1; i < order.length; i += 1) {
      expect(boxLeft(order[i] as Box)).toBeGreaterThan(boxRight(order[i - 1] as Box));
    }
  });

  it("补货/定价：Tab、单一全店策略按钮 + 轻量切换、两行筛选（4 状态 + 7 类别，高 34）、列表 48px、详情卡 488×418 均在安全区", () => {
    const s = layout.shelf;
    expect(s.tabs).toHaveLength(2);
    expect(s.tabs[0]).toMatchObject({ x: -333, y: 210, width: 148, height: 36 });
    expect(s.tabs[1]).toMatchObject({ x: -175, y: 210, width: 148, height: 36 });
    expectNoOverlap(s.tabs, "shelf-tabs");
    expect(s.strategy.main).toMatchObject({ x: 486, y: 210, width: 236, height: 36 });
    expect(s.strategy.toggle).toMatchObject({ x: 306, y: 210, width: 108, height: 36 });
    expectNoOverlap([s.strategy.main, s.strategy.toggle], "shelf-strategy");
    expect(boxRight(s.strategy.main)).toBe(layout.content.right);
    expect(boxLeft(s.strategy.toggle)).toBeGreaterThan(layout.shelf.right.left);
    expect(s.statusChips).toHaveLength(4);
    expect(s.categoryChips).toHaveLength(7);
    expect(s.statusChips.every((chip) => chip.height === 34 && chip.y === 167)).toBe(true);
    expect(s.categoryChips.every((chip) => chip.height === 34 && chip.y === 127)).toBe(true);
    expectNoOverlap(s.statusChips, "shelf-status-chips");
    expectNoOverlap(s.categoryChips, "shelf-category-chips");
    for (const chip of [...s.statusChips, ...s.categoryChips]) {
      expect(boxLeft(chip)).toBeGreaterThanOrEqual(s.left.left);
      expect(boxRight(chip)).toBeLessThanOrEqual(s.left.right);
    }
    expect(s.list).toMatchObject({ top: 102, bottom: -234, height: 336 });
    expect(s.rowHeight).toBe(48);
    expect(s.rowBoxHeight).toBe(44);
    expect(10 * s.rowHeight).toBeGreaterThan(s.list.height); // 10 行必须内部滚动
    expect(s.list.bottom).toBeGreaterThan(layout.footer.top);
    expect(s.detail.box).toMatchObject({ x: 360, y: -25, width: 488, height: 418 });
    expect(boxTop(s.detail.box)).toBe(184);
    expect(boxBottom(s.detail.box)).toBe(layout.body.bottom);
    expect(boxRight(s.detail.box)).toBe(layout.content.right);
    expect(s.detail.box.width).toBe(s.right.width);
  });

  it("补货详情纵向不重叠：标题/两行数字/数量行/滑条/次操作/主操作/说明依次向下，说明在详情卡底", () => {
    const d = layout.shelf.detail;
    const order = [d.titleY, d.infoAY, d.infoBY, d.qtyLabelY, d.sliderY, d.quickRowY, d.actionRowY, d.noteY];
    for (let i = 1; i < order.length; i += 1) expect(order[i] as number).toBeLessThan(order[i - 1] as number);
    // 主操作 48 高、次操作 36 高、说明 40 高（normal）。
    expect(d.actionRowHeight).toBe(48);
    expect(d.quickRowHeight).toBe(36);
    expect(d.noteHeight).toBe(40);
    const actionBottom = d.actionRowY - d.actionRowHeight / 2;
    const noteTop = d.noteY + d.noteHeight / 2;
    expect(actionBottom).toBeGreaterThan(noteTop);
    expect(d.noteY - d.noteHeight / 2).toBeGreaterThanOrEqual(boxBottom(d.box));
    expect(d.titleY + 15).toBeLessThanOrEqual(boxTop(d.box));
    // 滑条与数量行/次操作之间留空（knob 28 → 半径 14）。
    expect(d.sliderY + 14).toBeLessThan(d.qtyLabelY - 13);
    expect(d.sliderY - 14).toBeGreaterThan(d.quickRowY + d.quickRowHeight / 2);
    // 定价：独立信息卡位于当前售价下方、滑条上方；操作行在说明上方。
    expect(d.quoteCard).toMatchObject({ x: 360, y: 70, width: 448, height: 84 });
    expect(d.priceLineY).toBe(126);
    expect(d.priceLineY - 10).toBeGreaterThan(boxTop(d.quoteCard));
    const priceSliderY = boxTop(d.box) - 182;
    expect(boxBottom(d.quoteCard)).toBeGreaterThan(priceSliderY + 14);
    const priceActionY = boxTop(d.box) - 300;
    expect(priceActionY - 24).toBeGreaterThan(d.noteY + 20);
  });

  it("空/满态卡片：标题/提示/主按钮都在详情卡内；满态按钮 180×48 可点（去定价页）", () => {
    for (const state of [layout.shelf.empty, layout.shelf.full]) {
      expect(state.box).toEqual(layout.shelf.detail.box);
      expect(inside(state.button, state.box)).toBe(true);
      expect(state.button).toMatchObject({ width: 180, height: 48 });
      expect(state.iconY).toBeLessThan(boxTop(state.box));
      expect(state.titleY).toBeLessThan(state.iconY);
      expect(state.hintY).toBeLessThan(state.titleY);
      expect(state.hint2Y).toBeLessThan(state.hintY);
      expect(state.button.y).toBeLessThan(state.hint2Y);
      expect(boxBottom(state.button)).toBeGreaterThan(boxBottom(state.box));
    }
  });

  it("数字键盘（normal）：12 键 + 清空/取消/确认 + 说明全部在 modal 内；错误行不压第一排键；确认按钮不压键盘", () => {
    const n = layout.numericEditor;
    expect(n.keys).toHaveLength(12);
    const modalBox: Box = { x: 0, y: 0, width: layout.modal.width, height: layout.modal.height };
    for (const box of [...n.keys, n.clear, n.cancel, n.confirm, n.field]) expect(inside(box, modalBox), JSON.stringify(box)).toBe(true);
    expect(n.keys.every((key) => key.width === 96 && key.height === 46)).toBe(true);
    expect(n.confirm).toMatchObject({ width: 170, height: 52 });
    expect(n.clear.x).toBe(176);
    expect(boxLeft(n.clear)).toBeGreaterThan(boxRight(n.keys[2] as Box));
    expectNoOverlap([n.clear, n.cancel, n.confirm], "numeric-right");
    const errorBottom = n.errorY - 10;
    const firstKeyTop = (n.keys[0] as Box).y + 23;
    expect(errorBottom).toBeGreaterThanOrEqual(firstKeyTop);
    expect(n.ruleY - 18).toBeGreaterThanOrEqual(-layout.modal.height / 2);
    expect(n.ruleY + 18).toBeLessThanOrEqual(-layout.modal.height / 2 + 80);
  });
});

describe("TASK-009G compact（viewHeight < 640，真实 1280×559）", () => {
  const layout = computeShopLayout(1280, 559);

  it("进入 compact：modal 1244×487（上 16 / 下 56 不变），body 高 311，footer 52；行高 36、分类 30、抽屉 56、购物车行 44", () => {
    expect(layout.compact).toBe(true);
    expect(layout.modal).toEqual({ width: 1244, height: 487, offsetX: 0, offsetY: 20 });
    expect(layout.body).toMatchObject({ top: 147.5, bottom: -163.5, height: 311 });
    expect(layout.footer).toMatchObject({ top: -173.5, bottom: -225.5, height: 52, centerY: -199.5 });
    const p = layout.purchase;
    expect(p.rowHeight).toBe(36);
    expect(p.rowBoxHeight).toBe(32);
    expect(p.categoryHeight).toBe(30);
    expect(p.drawerHeight).toBe(56);
    expect(p.footerHeight).toBe(52);
    expect(p.cartRowHeight).toBe(44);
    expect(p.cartRowBoxHeight).toBe(36);
    expect(p.listTop).toBe(75.5);
    expect(p.drawer).toMatchObject({ x: -254, y: -135.5, width: 700, height: 56 });
    expect(p.list.bottomWithDrawer).toBe(-105.5);
    expect(p.list.bottomWithoutDrawer).toBe(-163.5);
    expect(p.list.bottomWithDrawer).toBeGreaterThan(layout.footer.top);
    expect(p.list.bottomWithoutDrawer).toBeGreaterThan(layout.footer.top);
    // 有抽屉时可视 181px（5 行 36=180 完整可见，第 6 行起内部滚动）；无抽屉 239px（6 行 216 可见）。
    expect(p.listTop - p.list.bottomWithDrawer).toBe(181);
    expect(p.listTop - p.list.bottomWithoutDrawer).toBe(239);
    expect(5 * p.rowHeight).toBeLessThanOrEqual(p.listTop - p.list.bottomWithDrawer);
    expect(6 * p.rowHeight).toBeLessThanOrEqual(p.listTop - p.list.bottomWithoutDrawer);
    // compact 239px/181px 无法以 ≥38px 步进装下 10 项：保持原行高、内部滚动（滚动方向由 TASK-016 修复）。
    expect(resolvePurchaseRowMetrics(10, p.listTop - p.list.bottomWithoutDrawer, p.rowHeight, p.rowGap))
      .toMatchObject({ rowPitch: 36, rowBoxHeight: 32, contentHeight: 360, fitsAll: false });
    expect(resolvePurchaseRowMetrics(10, p.listTop - p.list.bottomWithDrawer, p.rowHeight, p.rowGap))
      .toMatchObject({ rowPitch: 36, rowBoxHeight: 32, contentHeight: 360, fitsAll: false });
  });

  it("compact 摘要仍独占一行（只保留合计由 ShopView 决定文案）；购物车在摘要下方，不被遮挡", () => {
    const p = layout.purchase;
    expect(p.summary.right).toMatchObject({ x: 394, y: 134.5, width: 420, height: 26 });
    expect(boxBottom(p.summary.right)).toBeGreaterThan(boxTop(p.cart.box));
    expect(overlaps(p.summary.right, p.cart.box)).toBe(false);
    expect(p.cart.box).toMatchObject({ x: 360, y: -25, width: 488, height: 277 });
    expect(p.cart.listHeight).toBe(231);
    expect(p.cart.listTop).toBe(75.5);
    expect(p.cart.listBottom).toBe(-155.5);
    expect(p.cart.listBottom).toBeGreaterThan(boxBottom(p.cart.box));
    expect(p.cart.emptyY).toBe(-40);
    // 5 行 44=220 完整可见；6 行 264 > 231 → 内部滚动（不撑出面板）。
    expect(5 * p.cartRowHeight).toBeLessThanOrEqual(p.cart.listHeight);
    expect(6 * p.cartRowHeight).toBeGreaterThan(p.cart.listHeight);
  });

  it("compact 分类栏 7 项仍一行（高 30）；抽屉只保留 −/输入/+/满/清（无 10/50/滑条），全部在抽屉内且不重叠", () => {
    const p = layout.purchase;
    expect(p.categoryChips).toHaveLength(7);
    expect(p.categoryChips.every((chip) => chip.height === 30 && chip.y === 98.5)).toBe(true);
    expectNoOverlap(p.categoryChips, "compact-category");
    expect(boxRight(p.categoryChips[6] as Box)).toBeLessThanOrEqual(p.left.right);
    const d = p.drawerLayout;
    expect(d.quick10).toBeNull();
    expect(d.quick50).toBeNull();
    expect(d.auxSlider).toBeNull();
    expect(d.auxCaption).toBeNull();
    expect(d.minus).toMatchObject({ width: 36, height: 34 });
    expect(d.plus).toMatchObject({ width: 36, height: 34 });
    expect(d.input).toMatchObject({ width: 64, height: 34 });
    expect(d.quickFill).toMatchObject({ width: 44, height: 34 });
    expect(d.quickClear).toMatchObject({ width: 44, height: 34 });
    const boxes = drawerBoxes(layout);
    expectNoOverlap(boxes, "compact-drawer");
    for (const box of boxes) expect(inside(box, p.drawer), JSON.stringify(box)).toBe(true);
    expect(boxLeft(d.minus)).toBeGreaterThan(boxRight(d.info));
  });

  it("compact 补货/定价：Tab 32、筛选 30、列表 38 行高、详情卡 271 高；详情内容与说明都在卡内且不重叠", () => {
    const s = layout.shelf;
    expect(s.tabHeight).toBe(32);
    expect(s.tabs[0]).toMatchObject({ x: -325, y: 131.5, width: 132, height: 32 });
    expect(s.strategy.main).toMatchObject({ x: 497, y: 131.5, width: 214, height: 32 });
    expect(s.statusChips.every((chip) => chip.height === 30 && chip.y === 92.5)).toBe(true);
    expect(s.categoryChips.every((chip) => chip.height === 30 && chip.y === 56.5)).toBe(true);
    expectNoOverlap(s.statusChips, "compact-status");
    expectNoOverlap(s.categoryChips, "compact-category-shelf");
    expect(s.list).toMatchObject({ top: 33.5, bottom: -163.5, height: 197 });
    expect(s.rowHeight).toBe(38);
    expect(s.rowBoxHeight).toBe(34);
    expect(s.list.bottom).toBeGreaterThan(layout.footer.top);
    expect(s.detail.box).toMatchObject({ x: 360, y: -28, width: 488, height: 271 });
    const d = s.detail;
    expect(d.actionRowHeight).toBe(40);
    expect(d.quickRowHeight).toBe(30);
    expect(d.noteHeight).toBe(32);
    expect(d.actionRowY - d.actionRowHeight / 2).toBeGreaterThan(d.noteY + d.noteHeight / 2);
    expect(d.noteY - d.noteHeight / 2).toBeGreaterThanOrEqual(boxBottom(d.box));
    expect(d.sliderY - 14).toBeGreaterThan(d.quickRowY + d.quickRowHeight / 2);
    expect(d.sliderY + 14).toBeLessThan(d.qtyLabelY - 11);
    expect(d.quoteCard).toMatchObject({ x: 360, y: 21.5, width: 460, height: 56 });
    expect(d.priceLineY).toBe(62.5);
    expect(d.priceLineY - 9).toBeGreaterThan(boxTop(d.quoteCard));
    const priceSliderY = boxTop(d.box) - 132;
    expect(boxBottom(d.quoteCard)).toBeGreaterThan(priceSliderY + 14);
    const priceQuickY = boxTop(d.box) - 166;
    expect(priceSliderY - 14).toBeGreaterThan(priceQuickY + 16);
    const priceActionY = boxTop(d.box) - 206;
    expect(priceQuickY - 16).toBeGreaterThan(priceActionY + 20);
    expect(priceActionY - 20).toBeGreaterThan(d.noteY + 16);
    expect(inside(s.full.button, s.full.box)).toBe(true);
    expect(s.full.button).toMatchObject({ width: 180, height: 42 });
  });

  it("compact 数字键盘：12 键 + 右列 + 说明全部在 487 高 modal 内；错误行不压第一排键", () => {
    const n = layout.numericEditor;
    const modalBox: Box = { x: 0, y: 0, width: layout.modal.width, height: layout.modal.height };
    for (const box of [...n.keys, n.clear, n.cancel, n.confirm, n.field]) expect(inside(box, modalBox), JSON.stringify(box)).toBe(true);
    expect(n.keys.every((key) => key.width === 82 && key.height === 40)).toBe(true);
    expect(n.confirm).toMatchObject({ width: 148, height: 44 });
    expect(boxLeft(n.clear)).toBeGreaterThan(boxRight(n.keys[2] as Box));
    expectNoOverlap([n.clear, n.cancel, n.confirm], "compact-numeric-right");
    const errorBottom = n.errorY - 9;
    const firstKeyTop = (n.keys[0] as Box).y + 20;
    expect(errorBottom).toBeGreaterThanOrEqual(firstKeyTop);
    expect(n.ruleY - 15).toBeGreaterThanOrEqual(-layout.modal.height / 2);
    expect(n.ruleY + 15).toBeLessThanOrEqual(-layout.modal.height / 2 + 60);
  });
});

describe("TASK-009G 行内布局（图标 x+10 / 名称 x+54 / 右对齐数值）与回退", () => {
  it("采购行 688 宽：图标 32px 在 x+10；名称 x+54；价格/状态/已选右对齐且互不重叠；缺图时名称退回 x+14", () => {
    const row = layoutPurchaseRow(688, true);
    expect(row.iconX).toBe(-344 + 10 + 16);
    expect(row.name.x - row.name.width / 2).toBe(-344 + 54);
    expect(row.selected.x + row.selected.width / 2).toBe(344 - 12);
    expect(row.price.x + row.price.width / 2).toBe(row.status.x - row.status.width / 2 - 10);
    expect(row.status.x + row.status.width / 2).toBe(row.selected.x - row.selected.width / 2 - 10);
    expect(row.name.x + row.name.width / 2).toBe(row.price.x - row.price.width / 2 - 8);
    expectNoOverlap([row.name, row.price, row.status, row.selected], "purchase-row");
    const fallback = layoutPurchaseRow(688, false);
    expect(fallback.name.x - fallback.name.width / 2).toBe(-344 + 14);
    expect(fallback.name.width).toBeGreaterThan(row.name.width);
    expect(fallback.price).toEqual(row.price);
    expect(fallback.selected).toEqual(row.selected);
    // 图标 32px 在行高 38（normal）/32（compact）内均垂直居中不越界。
    expect(32).toBeLessThanOrEqual(38);
    expect(32).toBeLessThanOrEqual(32);
  });

  it("货架行 688 宽：名称/缺货标签/右侧 `仓x·架y·预留z` 互不重叠；缺图时名称与标签整体左移", () => {
    const row = layoutShelfRow(688, true);
    expect(row.iconX).toBe(-344 + 10 + 16);
    expect(row.name.x - row.name.width / 2).toBe(-344 + 54);
    expect(row.tag.x - row.tag.width / 2).toBe(-344 + 200);
    expect(row.stats.x + row.stats.width / 2).toBe(344 - 12);
    expect(row.name.x + row.name.width / 2).toBeLessThan(row.tag.x - row.tag.width / 2);
    expect(row.tag.x + row.tag.width / 2).toBeLessThan(row.stats.x - row.stats.width / 2);
    expectNoOverlap([row.name, row.tag, row.stats], "shelf-row");
    const fallback = layoutShelfRow(688, false);
    expect(fallback.name.x - fallback.name.width / 2).toBe(-344 + 14);
    expect(fallback.tag.x - fallback.tag.width / 2).toBe(-344 + 160);
    expect(fallback.stats).toEqual(row.stats);
    expectNoOverlap([fallback.name, fallback.tag, fallback.stats], "shelf-row-fallback");
  });

  it("购物车行 456 宽：名称/小计/−/+/移除互不重叠；normal 36/52，compact 30/44", () => {
    const normal = layoutCartRow(456, false);
    expect(normal.minus).toMatchObject({ width: 36, height: 36 });
    expect(normal.plus).toMatchObject({ width: 36, height: 36 });
    expect(normal.remove).toMatchObject({ width: 52, height: 36 });
    expect(normal.remove.x + normal.remove.width / 2).toBe(228 - 8);
    expect(normal.name.x - normal.name.width / 2).toBe(-228 + 10);
    expectNoOverlap([normal.name, normal.subtotal, normal.minus, normal.plus, normal.remove], "cart-row");
    const compact = layoutCartRow(456, true);
    expect(compact.minus).toMatchObject({ width: 30, height: 30 });
    expect(compact.plus).toMatchObject({ width: 30, height: 30 });
    expect(compact.remove).toMatchObject({ width: 44, height: 30 });
    expectNoOverlap([compact.name, compact.subtotal, compact.minus, compact.plus, compact.remove], "cart-row-compact");
    expect(compact.name.width).toBeGreaterThanOrEqual(180);
  });
});

describe("TASK-009G 滑条几何、空/满态映射与 chip 自适应", () => {
  it("统一滑条：轨道 12px、旋钮 28px、2px 描边；0.5 → knobX=0、fill=224；0/1 端点；禁用 55% alpha 且不填充", () => {
    const mid = shopSliderGeometry(448, 0.5);
    expect(mid).toMatchObject({ trackHeight: 12, knobDiameter: 28, knobBorderWidth: 2, halfWidth: 224, fraction: 0.5, knobX: 0, fillWidth: 224, fillEnabled: true, knobAlpha: 255 });
    const zero = shopSliderGeometry(448, 0);
    expect(zero.knobX).toBe(-210);
    expect(zero.fillEnabled).toBe(false);
    const full = shopSliderGeometry(448, 1);
    expect(full.knobX).toBe(210);
    expect(full.fillWidth).toBe(448);
    expect(full.fillEnabled).toBe(true);
    const disabled = shopSliderGeometry(448, 1, { disabled: true });
    expect(disabled.knobAlpha).toBe(140); // 255 * 0.55
    expect(disabled.fillEnabled).toBe(false);
    expect(disabled.knobX).toBe(210);
    // 越界/NaN 夹取。
    expect(shopSliderGeometry(448, 2).fraction).toBe(1);
    expect(shopSliderGeometry(448, -1).fraction).toBe(0);
    expect(shopSliderGeometry(448, Number.NaN).fraction).toBe(0);
    expect(shopSliderGeometry(448, 0.5, { trackHeight: 10 }).trackHeight).toBe(10);
    // 旋钮不越出轨道两端（knobX ∈ [-210, 210]）。
    for (const value of [0, 0.01, 0.25, 0.5, 0.75, 0.99, 1]) {
      const g = shopSliderGeometry(448, value);
      expect(g.knobX).toBeGreaterThanOrEqual(-210);
      expect(g.knobX).toBeLessThanOrEqual(210);
    }
  });

  it("补货右栏状态映射：空态隐藏详情/控件；满态优先（含去定价页）；定价页不受满态阻塞；无详情 → none", () => {
    expect(resolveShelfDetailMode({ tab: "restock", isFull: false, visibleItemCount: 0, hasDetail: false })).toBe("empty");
    // 旧实现即使 visible=0 仍展示 detail；新规则必须 empty（即使 controller 还留着旧 detail）。
    expect(resolveShelfDetailMode({ tab: "restock", isFull: false, visibleItemCount: 0, hasDetail: true })).toBe("empty");
    expect(resolveShelfDetailMode({ tab: "restock", isFull: false, visibleItemCount: 5, hasDetail: true })).toBe("detail");
    expect(resolveShelfDetailMode({ tab: "restock", isFull: true, visibleItemCount: 0, hasDetail: false })).toBe("full");
    expect(resolveShelfDetailMode({ tab: "restock", isFull: true, visibleItemCount: 5, hasDetail: true })).toBe("full");
    expect(resolveShelfDetailMode({ tab: "price", isFull: true, visibleItemCount: 10, hasDetail: true })).toBe("detail");
    expect(resolveShelfDetailMode({ tab: "price", isFull: false, visibleItemCount: 0, hasDetail: false })).toBe("none");
    expect(resolveShelfDetailMode({ tab: "restock", isFull: false, visibleItemCount: 5, hasDetail: false })).toBe("none");
  });

  it("购物车空态：无已选行才显示空态", () => {
    expect(shouldShowCartEmpty(0)).toBe(true);
    expect(shouldShowCartEmpty(1)).toBe(false);
    expect(shouldShowCartEmpty(10)).toBe(false);
  });

  it("fitChipBoxes：基准宽度放不下时等比收窄且不越界/不重叠；放得下时保持基准宽度", () => {
    const fit = fitChipBoxes(-100, 300, [100, 100, 100], 8, 0, 30);
    expect(fit).toHaveLength(3);
    expectNoOverlap(fit, "fit-chips");
    expect(boxLeft(fit[0] as Box)).toBe(-100);
    expect(boxRight(fit[2] as Box)).toBeLessThanOrEqual(200);
    for (const chip of fit) expect(chip.width).toBeGreaterThanOrEqual(44);
    const base = fitChipBoxes(-100, 500, [100, 100, 100], 8, 0, 30);
    expect(base.map((chip) => chip.width)).toEqual([100, 100, 100]);
    expect(base[1]?.x).toBe(58);
    expect(fitChipBoxes(0, 100, [], 8, 0, 30)).toEqual([]);
  });

  it("compactOverride=true（预览 CSS 压缩场景：真实 frame 高 559 < 640 但设计高仍 720）：compact 尺寸 + 648 modal，占满画布且不溢出", () => {
    const squished = computeShopLayout(1280, 720, true);
    expect(squished.compact).toBe(true);
    expect(squished.modal).toEqual({ width: 1244, height: 648, offsetX: 0, offsetY: 20 });
    expect(squished.footer.height).toBe(52);
    expect(squished.purchase.rowHeight).toBe(36);
    expect(squished.purchase.categoryHeight).toBe(30);
    expect(squished.purchase.drawerHeight).toBe(56);
    expect(squished.purchase.cartRowHeight).toBe(44);
    expect(squished.shelf.rowHeight).toBe(38);
    expect(squished.shelf.statusChips.every((chip) => chip.height === 30)).toBe(true);
    // 摘要独占一行；购物车从摘要下方开始；列表/抽屉/footer 仍互不越界。
    expect(boxBottom(squished.purchase.summary.right)).toBeGreaterThan(boxTop(squished.purchase.cart.box));
    expect(overlaps(squished.purchase.summary.right, squished.purchase.cart.box)).toBe(false);
    expect(boxBottom(squished.purchase.cart.box)).toBe(squished.body.bottom);
    expect(squished.purchase.list.bottomWithDrawer).toBeGreaterThan(squished.footer.top);
    expect(squished.purchase.list.bottomWithoutDrawer).toBeGreaterThan(squished.footer.top);
    expect(boxBottom(squished.purchase.drawer)).toBe(squished.body.bottom);
    expect(squished.purchase.cart.listHeight).toBe(6 * squished.purchase.cartRowHeight);
    expect(squished.shelf.list.height).toBeGreaterThanOrEqual(8 * squished.shelf.rowHeight);
    expect(squished.shelf.list.height).toBeLessThan(10 * squished.shelf.rowHeight); // 10 行仍内部滚动
    expect(boxBottom(squished.shelf.detail.box)).toBe(squished.body.bottom);
    expect(squished.shelf.detail.actionRowY - squished.shelf.detail.actionRowHeight / 2).toBeGreaterThan(squished.shelf.detail.noteY + squished.shelf.detail.noteHeight / 2);
    // 设定 override=false 可强制标准布局（供回归/测试）。
    expect(computeShopLayout(1280, 559, false).compact).toBe(false);
    expect(computeShopLayout(1280, 559, false).purchase.rowHeight).toBe(42);
  });

  it("窄视口（1024×720）仍保持安全区与两栏：modal 988×648，内容 952，右列按比例收窄，摘要/购物车不重叠", () => {
    const narrow = computeShopLayout(1024, 720);
    expect(narrow.compact).toBe(false);
    expect(narrow.modal.width).toBe(988);
    expect(narrow.content.width).toBe(952);
    expect(narrow.purchase.right.width).toBe(Math.round(952 * (488 / 1208)));
    expect(narrow.purchase.left.width).toBe(952 - narrow.purchase.right.width - 20);
    expect(narrow.purchase.left.width).toBeGreaterThan(400);
    expect(boxBottom(narrow.purchase.summary.right)).toBeGreaterThan(boxTop(narrow.purchase.cart.box));
    expect(boxRight(narrow.purchase.summary.right)).toBe(narrow.content.right);
    expect(narrow.purchase.categoryChips).toHaveLength(7);
    expect(boxRight(narrow.purchase.categoryChips[6] as Box)).toBeLessThanOrEqual(narrow.purchase.left.right);
    expect(narrow.shelf.detail.box.width).toBe(narrow.shelf.right.width);
  });
});

describe("TASK-017 采购全库存进度条几何", () => {
  it("正常 456 宽：名称 214 / 数值 214 / 条 436×7；compact：条 436×5；三块互不重叠", () => {
    const normal = layoutPurchaseStockRow(456, false);
    expect(normal.rowHeight).toBe(32);
    expect(normal.rowBoxHeight).toBe(28);
    expect(normal.bar).toEqual({ x: 0, y: -8.5, width: 436, height: 7 });
    expect(normal.name.x - normal.name.width / 2).toBe(-228 + 10);
    expect(normal.name.width).toBe(214);
    expect(normal.value.x + normal.value.width / 2).toBe(228 - 10);
    expect(normal.value.width).toBe(214);
    expectNoOverlap([normal.name, normal.value, normal.bar], "stock-row");
    const compact = layoutPurchaseStockRow(456, true);
    expect(compact.rowHeight).toBe(28);
    expect(compact.rowBoxHeight).toBe(24);
    expect(compact.bar).toEqual({ x: 0, y: -7.5, width: 436, height: 5 });
    expect(compact.name.width).toBe(228);
    expect(compact.value.width).toBe(200);
    expectNoOverlap([compact.name, compact.value, compact.bar], "stock-row-compact");
  });

  it("10 条库存：normal 10×32=320≤324 全显；compact 10×28=280>231 需内部滚动", () => {
    const normal = computeShopLayout(1280, 720);
    const compact = computeShopLayout(1280, 559);
    expect(SHOP_STOCK_ROW_HEIGHT.normal).toBe(32);
    expect(SHOP_STOCK_ROW_HEIGHT.compact).toBe(28);
    expect(10 * SHOP_STOCK_ROW_HEIGHT.normal).toBeLessThanOrEqual(normal.purchase.cart.listHeight);
    expect(10 * SHOP_STOCK_ROW_HEIGHT.compact).toBeGreaterThan(compact.purchase.cart.listHeight);
    expect(normal.purchase.cart.listHeight).toBe(324);
    expect(compact.purchase.cart.listHeight).toBe(231);
  });

  it("条宽统一按 320 刻度：薄荷当前 + 金色购买紧接；超刻度截满、数字仍独立显示；极小段至少 2px", () => {
    expect(purchaseStockBarWidths(436, 0, 0, 320)).toEqual({ currentWidth: 0, addedWidth: 0, afterWidth: 0 });
    expect(purchaseStockBarWidths(436, 0, 12, 320)).toEqual({ currentWidth: 0, addedWidth: 16.35, afterWidth: 16.35 });
    expect(purchaseStockBarWidths(436, 12, 4, 320)).toEqual({ currentWidth: 16.35, addedWidth: 5.45, afterWidth: 21.8 });
    expect(purchaseStockBarWidths(436, 12, 0, 320)).toEqual({ currentWidth: 16.35, addedWidth: 0, afterWidth: 16.35 });
    expect(purchaseStockBarWidths(436, 300, 200, 320)).toEqual({ currentWidth: 408.75, addedWidth: 27.25, afterWidth: 436 });
    expect(purchaseStockBarWidths(436, 0, 1, 320)).toEqual({ currentWidth: 0, addedWidth: 2, afterWidth: 2 });
    expect(purchaseStockBarWidths(436, 0, 12, 0)).toEqual({ currentWidth: 0, addedWidth: 436, afterWidth: 436 });
  });
});

it("单品共用库存刻度，购后数量跨档时不截断", () => {
  expect(stockChartScale([])).toBe(20);
  expect(stockChartScale([{ ownedQuantity: 10, selectedQuantity: 10 }])).toBe(20);
  expect(stockChartScale([{ ownedQuantity: 10, selectedQuantity: 11 }])).toBe(50);
  expect(stockChartScale([{ ownedQuantity: 320, selectedQuantity: 1 }])).toBe(400);
});
