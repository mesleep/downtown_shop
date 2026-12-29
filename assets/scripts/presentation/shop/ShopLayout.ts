/**
 * TASK-009G Shop 布局计算（纯 TypeScript，不依赖 cc；全部可单测）。
 *
 * 坐标系：所有 Box 以「弹窗内容区中心 = (0,0)，y 向上」表示（与 ModalController body 局部坐标一致）。
 * 弹窗安全区对齐架构师 2026-12-24 规格（1280×720）：
 *   modal 1244×648（左/右 18、上 16、下 56 留白），内容左右各内缩 18 → 内容 x 36..1244；
 *   body 高 462（屏幕 y 112..574），footer 高 62（屏幕 y 584..646，距 modal 底 18）。
 *   采购：左列 700 + 间距 20 + 右列 488；补货/定价同列宽。
 * 其它视口保持同一比例：modal 宽 = 视口宽-36（≤1244）、高 = 视口高-72（≤648），
 * offsetY = (56-16)/2 = +20（上 16、下 56 恒定）；viewHeight < 640 进入 compact。
 */
import { SHOP_SLIDER_TOKENS } from "./ShopThemeTokens";

export const SHOP_MODAL_MAX_WIDTH = 1244;
export const SHOP_MODAL_MAX_HEIGHT = 648;
export const SHOP_SIDE_MARGIN = 18;
export const SHOP_TOP_MARGIN = 16;
export const SHOP_BOTTOM_MARGIN = 56;
export const SHOP_CONTENT_INSET_X = 18;
export const SHOP_FOOTER_BOTTOM_INSET = 18;
export const SHOP_BODY_TOP_FROM_MODAL_TOP = 96;
export const SHOP_BODY_FOOTER_GAP = 10;
export const SHOP_COMPACT_HEIGHT_THRESHOLD = 640;
export const SHOP_COLUMN_GAP = 20;
export const SHOP_RIGHT_COLUMN_BASE_WIDTH = 488;
export const SHOP_BASE_CONTENT_WIDTH = 1208;
export const SHOP_CART_MAX_VISIBLE_ROWS = 6;
/** TASK-017：右侧全库存进度总览的行高；正常 10×32=320≤324 全显，compact 10×28=280>231 需滚动。 */
export const SHOP_STOCK_ROW_HEIGHT = { normal: 32, compact: 28 } as const;

export const SHOP_PURCHASE_SIZES = {
  normal: { rowHeight: 42, rowGap: 4, categoryHeight: 34, categoryGap: 8, drawerHeight: 64, footerHeight: 62, cartRowHeight: 54, cartRowGap: 8, summaryHeight: 26, listGap: 8, buttonHeight: 42, quickWidth: 48 },
  compact: { rowHeight: 36, rowGap: 4, categoryHeight: 30, categoryGap: 6, drawerHeight: 56, footerHeight: 52, cartRowHeight: 44, cartRowGap: 8, summaryHeight: 26, listGap: 8, buttonHeight: 34, quickWidth: 42 },
} as const;

export const SHOP_SHELF_SIZES = {
  normal: { rowHeight: 48, rowGap: 4, filterHeight: 34, filterRowGap: 6, tabHeight: 36, footerHeight: 62 },
  compact: { rowHeight: 38, rowGap: 4, filterHeight: 30, filterRowGap: 6, tabHeight: 32, footerHeight: 52 },
} as const;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function shopBox(x: number, y: number, width: number, height: number): Box {
  return { x, y, width, height: Math.max(0, height) };
}

export function boxLeft(box: Box): number { return box.x - box.width / 2; }
export function boxRight(box: Box): number { return box.x + box.width / 2; }
export function boxTop(box: Box): number { return box.y + box.height / 2; }
export function boxBottom(box: Box): number { return box.y - box.height / 2; }

export interface ColumnBox {
  readonly x: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
}

function column(x: number, left: number, width: number): ColumnBox {
  return { x, left, right: left + width, width };
}

export interface PurchaseDrawerLayout {
  readonly info: Box;
  readonly minus: Box;
  readonly input: Box;
  readonly plus: Box;
  readonly quick10: Box | null;
  readonly quick50: Box | null;
  readonly quickFill: Box;
  readonly quickClear: Box;
  readonly auxSlider: Box | null;
  readonly auxCaption: Box | null;
}

export interface PurchaseRowLayout {
  readonly iconX: number;
  readonly name: Box;
  readonly price: Box;
  readonly status: Box;
  readonly selected: Box;
}

export interface ShelfRowLayout {
  readonly iconX: number;
  readonly name: Box;
  readonly tag: Box;
  readonly stats: Box;
}

export interface CartRowLayout {
  readonly name: Box;
  readonly subtotal: Box;
  readonly minus: Box;
  readonly plus: Box;
  readonly remove: Box;
}

export interface PurchaseLayout {
  readonly rowHeight: number;
  readonly rowBoxHeight: number;
  readonly rowGap: number;
  readonly categoryHeight: number;
  readonly categoryGap: number;
  readonly categoryBarY: number;
  readonly drawerHeight: number;
  readonly footerHeight: number;
  readonly cartRowHeight: number;
  readonly cartRowBoxHeight: number;
  readonly cartRowGap: number;
  readonly summaryY: number;
  readonly summaryHeight: number;
  readonly listTop: number;
  readonly left: ColumnBox;
  readonly right: ColumnBox;
  readonly summary: { readonly left: Box; readonly center: Box; readonly right: Box };
  readonly categoryChips: readonly Box[];
  readonly list: { readonly top: number; readonly bottomWithoutDrawer: number; readonly bottomWithDrawer: number };
  readonly drawer: Box;
  readonly drawerLayout: PurchaseDrawerLayout;
  readonly cart: {
    readonly box: Box;
    readonly titleY: number;
    readonly listTop: number;
    readonly listHeight: number;
    readonly listBottom: number;
    readonly listCenterY: number;
    readonly rowWidth: number;
    readonly scrollbarX: number;
    readonly emptyY: number;
  };
  readonly footer: { readonly clear: Box; readonly hint: Box; readonly confirm: Box };
}

export interface ShelfDetailLayout {
  readonly box: Box;
  readonly padding: number;
  readonly titleY: number;
  readonly infoAY: number;
  readonly infoBY: number;
  readonly qtyLabelY: number;
  readonly sliderY: number;
  readonly quickRowY: number;
  readonly quickRowHeight: number;
  readonly actionRowY: number;
  readonly actionRowHeight: number;
  readonly noteY: number;
  readonly noteHeight: number;
  readonly quoteCard: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly priceLineY: number;
  readonly quoteValueY: number;
  readonly quickButtonsY: number;
  readonly actionButtonsY: number;
}

export interface ShelfEmptyLayout {
  readonly box: Box;
  readonly iconY: number;
  readonly titleY: number;
  readonly hintY: number;
  readonly hint2Y: number;
  readonly button: Box;
}

export interface ShelfLayout {
  readonly rowHeight: number;
  readonly rowBoxHeight: number;
  readonly rowGap: number;
  readonly filterHeight: number;
  readonly filterRowGap: number;
  readonly tabHeight: number;
  readonly left: ColumnBox;
  readonly right: ColumnBox;
  readonly tabs: readonly [Box, Box];
  readonly strategy: { readonly main: Box; readonly toggle: Box };
  readonly filterRow1Y: number;
  readonly filterRow2Y: number;
  readonly statusChips: readonly Box[];
  readonly categoryChips: readonly Box[];
  readonly list: { readonly top: number; readonly bottom: number; readonly height: number };
  readonly detail: ShelfDetailLayout;
  readonly empty: ShelfEmptyLayout;
  readonly full: ShelfEmptyLayout;
}

export interface NumericEditorLayout {
  readonly titleY: number;
  readonly hintY: number;
  readonly field: Box;
  readonly errorY: number;
  readonly keys: readonly Box[];
  readonly clear: Box;
  readonly cancel: Box;
  readonly confirm: Box;
  readonly ruleY: number;
  readonly titleFont: number;
  readonly hintFont: number;
  readonly fieldFont: number;
  readonly keyFont: number;
}

export interface ShopLayout {
  readonly compact: boolean;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly modal: { readonly width: number; readonly height: number; readonly offsetX: number; readonly offsetY: number };
  readonly content: { readonly left: number; readonly right: number; readonly width: number; readonly top: number; readonly bottom: number };
  readonly body: { readonly top: number; readonly bottom: number; readonly height: number; readonly centerY: number };
  readonly footer: { readonly top: number; readonly bottom: number; readonly height: number; readonly centerY: number };
  readonly purchase: PurchaseLayout;
  readonly shelf: ShelfLayout;
  readonly numericEditor: NumericEditorLayout;
}

/** 7 个采购分类宽度（全部 + 食品饮料 + 饮料 + 零食 + 食品 + 文教办公 + 文具）；可随可用宽度等比收窄。 */
export const PURCHASE_CATEGORY_WIDTHS_NORMAL = [76, 112, 76, 76, 76, 112, 76] as const;
export const PURCHASE_CATEGORY_WIDTHS_COMPACT = [68, 104, 68, 68, 68, 104, 68] as const;
export const SHELF_STATUS_FILTERS = [
  { key: "restockable", label: "可补货" },
  { key: "listed", label: "已上架" },
  { key: "low", label: "库存不足" },
  { key: "all", label: "全部" },
] as const;
export const SHELF_STATUS_WIDTHS_NORMAL = [104, 104, 120, 84] as const;
export const SHELF_STATUS_WIDTHS_COMPACT = [92, 92, 108, 76] as const;
export const SHELF_CATEGORY_FILTERS = [
  { key: null, label: "全类" },
  { key: "category_food_and_drinks", label: "食品饮料" },
  { key: "category_drinks", label: "饮料" },
  { key: "category_snacks", label: "零食" },
  { key: "category_food", label: "食品" },
  { key: "category_education_and_office", label: "文教" },
  { key: "category_stationery", label: "文具" },
] as const;
export const SHELF_CATEGORY_WIDTHS_NORMAL = [64, 104, 68, 68, 68, 68, 68] as const;
export const SHELF_CATEGORY_WIDTHS_COMPACT = [58, 92, 62, 62, 62, 62, 62] as const;

/** 给定起始 x 与最大宽度，把一排 chip 的基准宽度等比收窄（最小 minWidth）并返回 Box。 */
export function fitChipBoxes(
  startX: number,
  maxWidth: number,
  baseWidths: readonly number[],
  gap: number,
  y: number,
  height: number,
  minWidth = 44,
): Box[] {
  if (baseWidths.length === 0) return [];
  const totalBase = baseWidths.reduce((sum, width) => sum + width, 0);
  const available = Math.max(0, maxWidth - gap * (baseWidths.length - 1));
  const scale = totalBase > available && totalBase > 0 ? available / totalBase : 1;
  let cursor = startX;
  const boxes: Box[] = [];
  for (const width of baseWidths) {
    const fitted = Math.max(minWidth, Math.floor(width * scale));
    boxes.push(shopBox(cursor + fitted / 2, y, fitted, height));
    cursor += fitted + gap;
  }
  return boxes;
}

/** 统一滑条几何（轨道 12px、旋钮 28px、2px 描边、数值夹取）；采购/补货/定价共用。 */
export interface ShopSliderGeometry {
  readonly trackHeight: number;
  readonly knobDiameter: number;
  readonly knobBorderWidth: number;
  readonly halfWidth: number;
  readonly fraction: number;
  readonly knobX: number;
  readonly fillWidth: number;
  readonly fillEnabled: boolean;
  readonly knobAlpha: number;
}

export function shopSliderGeometry(
  width: number,
  value: number,
  options: { readonly disabled?: boolean; readonly trackHeight?: number } = {},
): ShopSliderGeometry {
  const halfWidth = Math.max(0, Number.isFinite(width) ? width / 2 : 0);
  const fraction = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  const trackHeight = options.trackHeight ?? SHOP_SLIDER_TOKENS.trackHeight;
  const knobDiameter = SHOP_SLIDER_TOKENS.knobDiameter;
  const radius = halfWidth - knobDiameter / 2;
  const knobX = -halfWidth + knobDiameter / 2 + fraction * Math.max(0, 2 * radius);
  const disabled = options.disabled === true;
  return {
    trackHeight,
    knobDiameter,
    knobBorderWidth: SHOP_SLIDER_TOKENS.knobBorderWidth,
    halfWidth,
    fraction,
    knobX,
    fillWidth: Math.max(trackHeight, 2 * halfWidth * fraction),
    fillEnabled: !disabled && fraction > 0,
    knobAlpha: disabled ? Math.round(255 * (SHOP_SLIDER_TOKENS.disabledKnobAlphaBps / 100)) : 255,
  };
}

function purchaseDrawerLayout(compact: boolean, drawer: Box): PurchaseDrawerLayout {
  const left = boxLeft(drawer);
  const right = boxRight(drawer);
  if (compact) {
    const y = drawer.y;
    const height = 34;
    const clear = shopBox(right - 14 - 22, y, 44, height);
    const fill = shopBox(boxLeft(clear) - 6 - 22, y, 44, height);
    const plus = shopBox(boxLeft(fill) - 12 - 18, y, 36, height);
    const input = shopBox(boxLeft(plus) - 6 - 32, y, 64, height);
    const minus = shopBox(boxLeft(input) - 6 - 18, y, 36, height);
    const infoLeft = left + 14;
    const infoRight = boxLeft(minus) - 10;
    return {
      info: shopBox((infoLeft + infoRight) / 2, y, Math.max(40, infoRight - infoLeft), 26),
      minus, input, plus, quick10: null, quick50: null, quickFill: fill, quickClear: clear,
      auxSlider: null, auxCaption: null,
    };
  }
  const y = drawer.y + 4;
  const height = SHOP_PURCHASE_SIZES.normal.buttonHeight;
  const clear = shopBox(right - 18 - 24, y, 48, height);
  const fill = shopBox(boxLeft(clear) - 6 - 24, y, 48, height);
  const quick50 = shopBox(boxLeft(fill) - 6 - 24, y, 48, height);
  const quick10 = shopBox(boxLeft(quick50) - 6 - 24, y, 48, height);
  const plus = shopBox(boxLeft(quick10) - 10 - 21, y, 42, height);
  const input = shopBox(boxLeft(plus) - 8 - 38, y, 76, height);
  const minus = shopBox(boxLeft(input) - 8 - 21, y, 42, height);
  const infoLeft = left + 18;
  const infoRight = boxLeft(minus) - 10;
  const auxSlider = shopBox(left + 18 + 100, drawer.y - 22, 200, 10);
  const auxCaption = shopBox(boxRight(auxSlider) + 22, drawer.y - 22, 40, 16);
  return {
    info: shopBox((infoLeft + infoRight) / 2, drawer.y + 12, Math.max(40, infoRight - infoLeft), 24),
    minus, input, plus, quick10, quick50, quickFill: fill, quickClear: clear,
    auxSlider, auxCaption,
  };
}

function shelfDetailLayout(compact: boolean, box: Box): ShelfDetailLayout {
  const padding = compact ? 14 : 20;
  const top = boxTop(box);
  const innerWidth = box.width - padding * 2;
  if (compact) {
    return {
      box, padding,
      titleY: top - 22, infoAY: top - 46, infoBY: top - 64,
      qtyLabelY: top - 84, sliderY: top - 110,
      quickRowY: top - 140, quickRowHeight: 30,
      actionRowY: top - 184, actionRowHeight: 40,
      noteY: boxBottom(box) + 22, noteHeight: 32,
      quoteCard: { x: box.x, y: top - 86, width: innerWidth, height: 56 },
      priceLineY: top - 45, quoteValueY: top - 68, quickButtonsY: top - 156, actionButtonsY: top - 198,
    };
  }
  return {
    box, padding,
    titleY: top - 34, infoAY: top - 66, infoBY: top - 92,
    qtyLabelY: top - 128, sliderY: top - 160,
    quickRowY: top - 208, quickRowHeight: 36,
    actionRowY: top - 274, actionRowHeight: 48,
    noteY: boxBottom(box) + 34, noteHeight: 40,
    quoteCard: { x: box.x, y: top - 114, width: innerWidth, height: 84 },
    priceLineY: top - 58, quoteValueY: top - 100, quickButtonsY: top - 232, actionButtonsY: top - 300,
  };
}

function shelfStateLayout(compact: boolean, box: Box): ShelfEmptyLayout {
  const top = boxTop(box);
  const iconY = top - (compact ? 38 : 52);
  const titleY = top - (compact ? 86 : 116);
  const hintY = top - (compact ? 118 : 154);
  const hint2Y = top - (compact ? 138 : 178);
  const buttonY = top - (compact ? 184 : 236);
  const button = shopBox(box.x, buttonY, 180, compact ? 42 : 48);
  return { box, iconY, titleY, hintY, hint2Y, button };
}

export interface PurchaseRowMetrics {
  /** 行步进（行盒高 + 行间距）。 */
  readonly rowPitch: number;
  /** 行视觉盒高（底板/图标/文字用）。 */
  readonly rowBoxHeight: number;
  /** 列表内容高度（至少等于视口高度）。 */
  readonly contentHeight: number;
  /** 当前行数与可视高度下是否全部条目无需滚动即可完整显示。 */
  readonly fitsAll: boolean;
}

/**
 * 采购列表行度量：
 * - 默认固定 p.rowHeight / p.rowBoxHeight；
 * - 当条目放不下（典型：全部 10 项）且可通过轻微压缩行距/行盒完整放入视口时（如 1280×720 无抽屉：
 *   386px 可视 → 10 行按 38px 步进 / 36px 行盒完整显示），就压缩到刚好全显，避免“全部只显 9 条”；
 * - 抽屉展开导致可视高度更小、或 compact 视口无法以 ≥38px 步进全显时，保持原行高并内部滚动。
 */
export function resolvePurchaseRowMetrics(
  lineCount: number, listHeight: number, normalRowHeight: number, normalRowGap: number,
): PurchaseRowMetrics {
  const count = Math.max(0, Math.floor(lineCount));
  const height = Math.max(0, listHeight);
  const normalBox = Math.max(20, normalRowHeight - normalRowGap);
  if (count === 0 || count * normalRowHeight <= height + 0.5) {
    return { rowPitch: normalRowHeight, rowBoxHeight: normalBox, contentHeight: Math.max(height, count * normalRowHeight), fitsAll: true };
  }
  // 可用高度留 6px 上下呼吸；步进不低于 38px（行盒 36px，32px 图标 + 26px 名称仍有余量）。
  const fitPitch = Math.floor(((height - 6) / count) * 10) / 10;
  if (fitPitch >= 38) {
    return {
      rowPitch: fitPitch,
      rowBoxHeight: Math.max(36, Math.min(normalBox, fitPitch - 2)),
      contentHeight: height,
      fitsAll: true,
    };
  }
  return { rowPitch: normalRowHeight, rowBoxHeight: normalBox, contentHeight: Math.max(height, count * normalRowHeight), fitsAll: false };
}

export function computeShopLayout(viewportWidth: number, viewportHeight: number, compactOverride?: boolean): ShopLayout {
  const width = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
  const height = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 720;
  const compact = compactOverride === undefined ? height < SHOP_COMPACT_HEIGHT_THRESHOLD : compactOverride;
  // 与 ModalController 相同夹取，保证布局与真实面板尺寸一致。
  const modalWidth = Math.min(Math.max(width - SHOP_SIDE_MARGIN * 2, 280), Math.max(width - 16, 280));
  const modalHeight = Math.min(
    Math.max(Math.min(height - SHOP_TOP_MARGIN - SHOP_BOTTOM_MARGIN, SHOP_MODAL_MAX_HEIGHT), 260),
    Math.max(height - 16, 260),
  );
  const offsetY = (SHOP_BOTTOM_MARGIN - SHOP_TOP_MARGIN) / 2;
  const modalTop = modalHeight / 2;
  const modalBottom = -modalHeight / 2;
  const contentLeft = -modalWidth / 2 + SHOP_CONTENT_INSET_X;
  const contentRight = modalWidth / 2 - SHOP_CONTENT_INSET_X;
  const contentWidth = contentRight - contentLeft;
  const content = { left: contentLeft, right: contentRight, width: contentWidth, top: modalTop, bottom: modalBottom };
  const bodyTop = modalTop - SHOP_BODY_TOP_FROM_MODAL_TOP;
  const pSizes = compact ? SHOP_PURCHASE_SIZES.compact : SHOP_PURCHASE_SIZES.normal;
  const sSizes = compact ? SHOP_SHELF_SIZES.compact : SHOP_SHELF_SIZES.normal;
  const footerHeight = pSizes.footerHeight;
  const footerBottom = modalBottom + SHOP_FOOTER_BOTTOM_INSET;
  const footerTop = footerBottom + footerHeight;
  const footerCenterY = footerBottom + footerHeight / 2;
  const bodyBottom = footerTop + SHOP_BODY_FOOTER_GAP;
  const body = { top: bodyTop, bottom: bodyBottom, height: bodyTop - bodyBottom, centerY: (bodyTop + bodyBottom) / 2 };
  const footer = { top: footerTop, bottom: footerBottom, height: footerHeight, centerY: footerCenterY };

  // 两栏：右列按 488/1208 等比；1244 宽 modal 下精确为 700 + 20 + 488。
  const columnRightWidth = Math.min(SHOP_RIGHT_COLUMN_BASE_WIDTH, Math.max(240, Math.round(contentWidth * (SHOP_RIGHT_COLUMN_BASE_WIDTH / SHOP_BASE_CONTENT_WIDTH))));
  const columnLeftWidth = Math.max(240, contentWidth - columnRightWidth - SHOP_COLUMN_GAP);
  const leftCol = column(contentLeft + columnLeftWidth / 2, contentLeft, columnLeftWidth);
  const rightCol = column(contentLeft + columnLeftWidth + SHOP_COLUMN_GAP + columnRightWidth / 2, contentLeft + columnLeftWidth + SHOP_COLUMN_GAP, columnRightWidth);

  // —— 采购 ——
  const summaryHeight = pSizes.summaryHeight;
  const summaryY = bodyTop - summaryHeight / 2;
  const categoryY = bodyTop - summaryHeight - 8 - pSizes.categoryHeight / 2;
  const listTop = bodyTop - summaryHeight - 8 - pSizes.categoryHeight - pSizes.listGap;
  const drawer = shopBox(leftCol.x, bodyBottom + pSizes.drawerHeight / 2, leftCol.width, pSizes.drawerHeight);
  const listBottomWithDrawer = boxTop(drawer) + 2;
  const purchaseCategoryChips = fitChipBoxes(
    leftCol.left, leftCol.width,
    compact ? PURCHASE_CATEGORY_WIDTHS_COMPACT : PURCHASE_CATEGORY_WIDTHS_NORMAL,
    pSizes.categoryGap, categoryY, pSizes.categoryHeight,
  );
  // 顶部摘要独占一行（左右全宽）；两栏从摘要下方开始，避免购物车面板盖住“本次合计 · 预计剩余”。
  const columnsTop = bodyTop - summaryHeight - 8;
  const cartBox = shopBox(rightCol.x, (columnsTop + bodyBottom) / 2, rightCol.width, columnsTop - bodyBottom);
  const cartListTop = boxTop(cartBox) - 38;
  const cartListMaxHeight = SHOP_CART_MAX_VISIBLE_ROWS * pSizes.cartRowHeight;
  const cartAvailable = Math.max(pSizes.cartRowHeight, boxTop(cartBox) - 38 - (boxBottom(cartBox) + 8));
  const cartListHeight = Math.min(cartListMaxHeight, cartAvailable);
  const cart = {
    box: cartBox,
    titleY: boxTop(cartBox) - 19,
    listTop: cartListTop,
    listHeight: cartListHeight,
    listBottom: cartListTop - cartListHeight,
    listCenterY: cartListTop - cartListHeight / 2,
    rowWidth: Math.max(120, cartBox.width - 32),
    scrollbarX: cartBox.x + cartBox.width / 2 - 10,
    emptyY: boxTop(cartBox) - 38 - cartAvailable / 2,
  };
  const footerClearWidth = compact ? 112 : 132;
  const footerClearHeight = compact ? 42 : 46;
  const footerConfirmWidth = compact ? 260 : 300;
  const footerConfirmHeight = compact ? 46 : 52;
  const clearBox = shopBox(contentLeft + footerClearWidth / 2, footerCenterY, footerClearWidth, footerClearHeight);
  const confirmBox = shopBox(contentRight - footerConfirmWidth / 2, footerCenterY, footerConfirmWidth, footerConfirmHeight);
  const hintLeft = boxRight(clearBox) + 14;
  const hintRight = boxLeft(confirmBox) - 14;
  const hintBox = shopBox((hintLeft + hintRight) / 2, footerCenterY, Math.max(40, hintRight - hintLeft), compact ? 24 : 28);
  const pFooter = { clear: clearBox, hint: hintBox, confirm: confirmBox };
  const pSummaryLeft = shopBox(leftCol.left + 220, summaryY, 440, summaryHeight);
  const pSummaryCenter = shopBox(leftCol.x, summaryY, 260, summaryHeight);
  const pSummaryRight = shopBox(contentRight - 210, summaryY, 420, summaryHeight);
  const purchase: PurchaseLayout = {
    rowHeight: pSizes.rowHeight,
    rowBoxHeight: pSizes.rowHeight - pSizes.rowGap,
    rowGap: pSizes.rowGap,
    categoryHeight: pSizes.categoryHeight,
    categoryGap: pSizes.categoryGap,
    categoryBarY: categoryY,
    drawerHeight: pSizes.drawerHeight,
    footerHeight,
    cartRowHeight: pSizes.cartRowHeight,
    cartRowBoxHeight: pSizes.cartRowHeight - pSizes.cartRowGap,
    cartRowGap: pSizes.cartRowGap,
    summaryY,
    summaryHeight,
    listTop,
    left: leftCol,
    right: rightCol,
    summary: { left: pSummaryLeft, center: pSummaryCenter, right: pSummaryRight },
    categoryChips: purchaseCategoryChips,
    list: { top: listTop, bottomWithoutDrawer: bodyBottom, bottomWithDrawer: listBottomWithDrawer },
    drawer,
    drawerLayout: purchaseDrawerLayout(compact, drawer),
    cart,
    footer: pFooter,
  };

  // —— 补货 / 定价 ——
  const tabHeight = sSizes.tabHeight;
  const tabY = bodyTop - tabHeight / 2;
  const tabGap = 10;
  const tabWidth = compact ? 132 : 148;
  const tabs: [Box, Box] = [
    shopBox(leftCol.x - tabWidth / 2 - tabGap / 2, tabY, tabWidth, tabHeight),
    shopBox(leftCol.x + tabWidth / 2 + tabGap / 2, tabY, tabWidth, tabHeight),
  ];
  const strategyMainWidth = compact ? 214 : 236;
  const strategyMain = shopBox(contentRight - strategyMainWidth / 2, tabY, strategyMainWidth, tabHeight);
  const strategyToggleWidth = compact ? 98 : 108;
  const strategyToggle = shopBox(boxLeft(strategyMain) - 8 - strategyToggleWidth / 2, tabY, strategyToggleWidth, tabHeight);
  const filterHeight = sSizes.filterHeight;
  const filterRowGap = sSizes.filterRowGap;
  const filterTop = bodyTop - tabHeight - 8;
  const filterRow1Y = filterTop - filterHeight / 2;
  const filterRow2Top = filterTop - filterHeight - filterRowGap;
  const filterRow2Y = filterRow2Top - filterHeight / 2;
  const shelfListTop = filterRow2Top - filterHeight - 8;
  const statusChips = fitChipBoxes(
    leftCol.left, leftCol.width,
    compact ? SHELF_STATUS_WIDTHS_COMPACT : SHELF_STATUS_WIDTHS_NORMAL,
    8, filterRow1Y, filterHeight,
  );
  const shelfCategoryChips = fitChipBoxes(
    leftCol.left, leftCol.width,
    compact ? SHELF_CATEGORY_WIDTHS_COMPACT : SHELF_CATEGORY_WIDTHS_NORMAL,
    6, filterRow2Y, filterHeight,
  );
  const shelfList = { top: shelfListTop, bottom: bodyBottom, height: shelfListTop - bodyBottom };
  const detailBox = shopBox(rightCol.x, (filterTop + bodyBottom) / 2, rightCol.width, filterTop - bodyBottom);
  const detail = shelfDetailLayout(compact, detailBox);
  const empty = shelfStateLayout(compact, detailBox);
  const full = shelfStateLayout(compact, detailBox);
  const shelf: ShelfLayout = {
    rowHeight: sSizes.rowHeight,
    rowBoxHeight: sSizes.rowHeight - sSizes.rowGap,
    rowGap: sSizes.rowGap,
    filterHeight,
    filterRowGap,
    tabHeight,
    left: leftCol,
    right: rightCol,
    tabs,
    strategy: { main: strategyMain, toggle: strategyToggle },
    filterRow1Y,
    filterRow2Y,
    statusChips,
    categoryChips: shelfCategoryChips,
    list: shelfList,
    detail,
    empty,
    full,
  };

  // —— 数量/价格数字编辑器（沿用统一数字键盘语义；compact 下收拢保证不出面板） ——
  const numericTop = modalTop;
  const numericTitleY = numericTop - (compact ? 36 : 60);
  const numericHintY = numericTop - (compact ? 64 : 92);
  const fieldY = numericTop - (compact ? 112 : 148);
  const fieldHeight = compact ? 48 : 58;
  const keyHeight = compact ? 40 : 46;
  const keyStartY = compact ? fieldY - 68 : fieldY - 80;
  const keyStep = compact ? 46 : 52;
  const keyWidth = compact ? 82 : 96;
  const keyCols = compact ? [-155, -65, 25] : [-212, -106, 0];
  const keys: Box[] = [];
  for (let index = 0; index < 12; index += 1) {
    const col = index % 3;
    const row = Math.floor(index / 3);
    keys.push(shopBox(keyCols[col] as number, keyStartY - row * keyStep, keyWidth, keyHeight));
  }
  const rightColumnX = compact ? 150 : 176;
  const rightWidth = compact ? 148 : 170;
  const rightHeight = compact ? 40 : 46;
  const clear = shopBox(rightColumnX, keyStartY, rightWidth, rightHeight);
  const cancel = shopBox(rightColumnX, keyStartY - (compact ? 48 : 54), rightWidth, rightHeight);
  const confirm = shopBox(rightColumnX, keyStartY - (compact ? 100 : 114), rightWidth, compact ? 44 : 52);
  const numericEditor: NumericEditorLayout = {
    titleY: numericTitleY,
    hintY: numericHintY,
    field: shopBox(0, fieldY, Math.min(540, modalWidth - 120), fieldHeight),
    errorY: fieldY - (compact ? 38 : 44),
    keys,
    clear, cancel, confirm,
    ruleY: modalBottom + (compact ? 26 : 36),
    titleFont: compact ? 21 : 25,
    hintFont: compact ? 14 : 17,
    fieldFont: compact ? 30 : 38,
    keyFont: compact ? 20 : 22,
  };

  return {
    compact,
    viewport: { width, height },
    modal: { width: modalWidth, height: modalHeight, offsetX: 0, offsetY },
    content,
    body,
    footer,
    purchase,
    shelf,
    numericEditor,
  };
}

/** 采购行内部布局（相对行中心的局部坐标）。图标 x+10/32px、名称 x+54、右对齐数值 14px。 */
export function layoutPurchaseRow(rowWidth: number, hasIcon = true): PurchaseRowLayout {
  const left = -rowWidth / 2;
  const right = rowWidth / 2;
  const iconX = left + 10 + 16;
  const nameLeft = hasIcon ? left + 54 : left + 14;
  const selectedWidth = 84;
  const statusWidth = 112;
  const priceWidth = 112;
  const pad = 12;
  const gap = 10;
  const selected = shopBox(right - pad - selectedWidth / 2, 0, selectedWidth, 24);
  const status = shopBox(boxLeft(selected) - gap - statusWidth / 2, 0, statusWidth, 24);
  const price = shopBox(boxLeft(status) - gap - priceWidth / 2, 0, priceWidth, 24);
  const nameWidth = Math.max(80, boxLeft(price) - 8 - nameLeft);
  const name = shopBox(nameLeft + nameWidth / 2, 0, nameWidth, 26);
  return { iconX, name, price, status, selected };
}

/** 货架行内部布局（相对行中心）：图标 x+10/32px、名称 x+54、[缺货] 标签、右侧 `仓x · 架y · 预留z`。 */
export function layoutShelfRow(rowWidth: number, hasIcon = true): ShelfRowLayout {
  const left = -rowWidth / 2;
  const right = rowWidth / 2;
  const iconX = left + 10 + 16;
  const nameLeft = hasIcon ? left + 54 : left + 14;
  const nameWidth = 140;
  const name = shopBox(nameLeft + nameWidth / 2, 0, nameWidth, 24);
  const tagLeft = hasIcon ? left + 200 : left + 160;
  const tag = shopBox(tagLeft + 32, 0, 64, 24);
  const statsWidth = 190;
  const stats = shopBox(right - 12 - statsWidth / 2, 0, statsWidth, 24);
  return { iconX, name, tag, stats };
}

/** 购物车行内部布局：名称 ×数量 | 小计 | − + 移除（相对行中心）。 */
export function layoutCartRow(rowWidth: number, compact: boolean): CartRowLayout {
  const size = compact ? 30 : 36;
  const removeWidth = compact ? 44 : 52;
  const right = rowWidth / 2 - 8;
  const remove = shopBox(right - removeWidth / 2, 0, removeWidth, size);
  const plus = shopBox(boxLeft(remove) - 4 - size / 2, 0, size, size);
  const minus = shopBox(boxLeft(plus) - 4 - size / 2, 0, size, size);
  const subtotalWidth = 92;
  const subtotal = shopBox(boxLeft(minus) - 10 - subtotalWidth / 2, 0, subtotalWidth, 24);
  const nameLeft = -rowWidth / 2 + 10;
  const nameWidth = Math.max(60, boxLeft(subtotal) - 8 - nameLeft);
  const name = shopBox(nameLeft + nameWidth / 2, 0, nameWidth, 24);
  return { name, subtotal, minus, plus, remove };
}

export interface PurchaseStockRowLayout {
  readonly name: Box;
  readonly value: Box;
  readonly bar: Box;
  readonly rowHeight: number;
  readonly rowBoxHeight: number;
}

/**
 * TASK-017 库存进度行（全库存总览）：
 * 第1行 名称（左） + `现有 X → 购后 Y{unit}`（右）；第2行 进度条（占满内宽）。
 * 正常 456 宽：名称 214 / 数值 214 / 条 436×7；compact 条 436×5。互不重叠。
 */
export function layoutPurchaseStockRow(rowWidth: number, compact: boolean): PurchaseStockRowLayout {
  const width = Math.max(240, rowWidth);
  const left = -width / 2;
  const right = width / 2;
  const inset = 10;
  const rowHeight = compact ? SHOP_STOCK_ROW_HEIGHT.compact : SHOP_STOCK_ROW_HEIGHT.normal;
  const rowBoxHeight = compact ? 24 : 28;
  const textY = compact ? 4 : 5;
  const textHeight = compact ? 16 : 18;
  const valueWidth = compact ? 200 : 214;
  const value = shopBox(right - inset - valueWidth / 2, textY, valueWidth, textHeight);
  const nameLeft = left + inset;
  const nameWidth = Math.max(80, boxLeft(value) - 8 - nameLeft);
  const name = shopBox(nameLeft + nameWidth / 2, textY, nameWidth, textHeight);
  const bar = shopBox(0, compact ? -7.5 : -8.5, width - inset * 2, compact ? 5 : 7);
  return { name, value, bar, rowHeight, rowBoxHeight };
}

export interface PurchaseStockBarWidths {
  readonly currentWidth: number;
  readonly addedWidth: number;
  readonly afterWidth: number;
}

/**
 * TASK-017 库存进度条宽度：同一 `scale` 下，当前库存=薄荷段，本次购买=紧接其后的金色段，
 * `after = current + added`；超刻度时截到满条，数字仍由标签显示真实值。极小非零段至少 2px 可见。
 */
export function purchaseStockBarWidths(trackWidth: number, current: number, added: number, scale: number): PurchaseStockBarWidths {
  const track = Math.max(0, Number.isFinite(trackWidth) ? trackWidth : 0);
  const reference = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const safeCurrent = Math.max(0, Number.isFinite(current) ? current : 0);
  const safeAdded = Math.max(0, Number.isFinite(added) ? added : 0);
  let currentWidth = Math.min(track, (safeCurrent / reference) * track);
  let addedWidth = Math.min(track, (safeAdded / reference) * track);
  if (currentWidth > 0 && currentWidth < 2) currentWidth = Math.min(2, track);
  addedWidth = Math.min(addedWidth, Math.max(0, track - currentWidth));
  if (addedWidth > 0 && addedWidth < 2) addedWidth = Math.min(2, track - currentWidth);
  const round = (value: number): number => Math.round(value * 100) / 100;
  currentWidth = round(currentWidth);
  addedWidth = round(addedWidth);
  return { currentWidth, addedWidth, afterWidth: round(currentWidth + addedWidth) };
}

export type ShelfDetailMode = "full" | "empty" | "detail" | "none";

export interface ShelfDetailModeInput {
  readonly tab: "restock" | "price";
  readonly isFull: boolean;
  readonly visibleItemCount: number;
  readonly hasDetail: boolean;
}

/**
 * 补货/定价右栏状态判定（纯函数，单测覆盖）：
 * - 补货页货架已满且仓库仍有可补来源（或正处满态）→ full（即使列表因“可补货”筛选为空，也给 去定价页 直接入口）；
 * - 补货页当前筛选无商品 → empty（隐藏一切数量控件，不展示不可用详情）；
 * - 有详情 → detail；否则 none。
 * 定价页永远展示 detail（无详情时 none），满态不阻塞定价。
 */
export function resolveShelfDetailMode(input: ShelfDetailModeInput): ShelfDetailMode {
  if (input.tab === "restock") {
    if (input.isFull) return "full";
    if (input.visibleItemCount === 0) return "empty";
  }
  if (!input.hasDetail) return "none";
  return "detail";
}

/** 采购空购物车/空态判定（纯函数）：无已选商品时显示购物篮空态。 */
export function shouldShowCartEmpty(cartLineCount: number): boolean {
  return cartLineCount <= 0;
}

/** 同一屏共用刻度，少量进货时仍看得清。 */
export function stockChartScale(lines: readonly { ownedQuantity: number; selectedQuantity: number }[]): number {
  const peak = lines.reduce((max, line) => Math.max(max, line.ownedQuantity + line.selectedQuantity), 0);
  return [20, 50, 100, 200].find(limit => peak <= limit) ?? Math.ceil(peak / 100) * 100;
}
