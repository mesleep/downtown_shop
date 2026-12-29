/**
 * TASK-009F 商品图标登记表（纯 TypeScript，不依赖 cc / DOM / Node）。
 *
 * 数据唯一来源：art-source/pixel-v1/manifest.json → products
 * - assets/resources/art/shop/products.png 为 128×64 透明底图集（4 列 × 2 行，每格 32×32，行优先）。
 * - 8 个商品有专属格；item_eraser 复用作业本格（cell 6）、item_chewing_gum 复用饼干格（cell 4），
 *   与 manifest.itemAssetMap 的 exact:false 一致。复用关系是登记表明示的临时映射，不是“按名字猜图”。
 * - 本文件只负责稳定 itemId → 图集格坐标的映射；切帧/Nearest 由 PixelArtLibrary.getProductIcon 完成，
 *   资源缺失时返回 null 由 UI 回退为纯文字（不抛错、不影响经营逻辑）。
 */
export const PRODUCT_ICON_ATLAS = {
  /** resources.load 使用的资源路径（不含 /spriteFrame 后缀）。 */
  path: "art/shop/products",
  file: "assets/resources/art/shop/products.png",
  width: 128,
  height: 64,
  columns: 4,
  rows: 2,
  cellWidth: 32,
  cellHeight: 32,
} as const;

/** 图集里 8 个“专属格”的商品，顺序与 manifest.products.cellOrder 及 PNG 行优先顺序一致。 */
export const PRODUCT_ICON_EXACT_ITEM_IDS = [
  "item_bottled_water",
  "item_spicy_snack",
  "item_instant_noodle",
  "item_potato_chips",
  "item_biscuit",
  "item_gel_pen",
  "item_exercise_book",
  "item_boxed_milk",
] as const;

export type ProductIconExactItemId = (typeof PRODUCT_ICON_EXACT_ITEM_IDS)[number];

/** 复用格映射：与 manifest.products.itemAssetMap 的 exact:false 条目逐项对应。 */
export const PRODUCT_ICON_REUSED_ITEMS = [
  { itemId: "item_eraser", cellIndex: 6, reusesItemId: "item_exercise_book" },
  { itemId: "item_chewing_gum", cellIndex: 4, reusesItemId: "item_biscuit" },
] as const;

/** 图集某格在 PNG 内的像素矩形（原点左上，与 Cocos SpriteFrame.rect 相同）。 */
export interface ProductIconCellRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ProductIconCell {
  readonly itemId: string;
  readonly cellIndex: number;
  readonly column: number;
  readonly row: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** false = 暂复用其它商品格（manifest exact:false）。 */
  readonly exact: boolean;
  /** 仅复用格有值：被复用图标的 itemId。 */
  readonly reusesItemId: string | null;
}

const cellsByItem = new Map<string, ProductIconCell>();

function cellFor(
  itemId: string,
  cellIndex: number,
  exact: boolean,
  reusesItemId: string | null,
): ProductIconCell {
  const column = cellIndex % PRODUCT_ICON_ATLAS.columns;
  const row = Math.floor(cellIndex / PRODUCT_ICON_ATLAS.columns);
  return {
    itemId,
    cellIndex,
    column,
    row,
    x: column * PRODUCT_ICON_ATLAS.cellWidth,
    y: row * PRODUCT_ICON_ATLAS.cellHeight,
    width: PRODUCT_ICON_ATLAS.cellWidth,
    height: PRODUCT_ICON_ATLAS.cellHeight,
    exact,
    reusesItemId,
  };
}

PRODUCT_ICON_EXACT_ITEM_IDS.forEach((itemId, cellIndex) => {
  cellsByItem.set(itemId, cellFor(itemId, cellIndex, true, null));
});
for (const reused of PRODUCT_ICON_REUSED_ITEMS) {
  cellsByItem.set(
    reused.itemId,
    cellFor(reused.itemId, reused.cellIndex, false, reused.reusesItemId),
  );
}

/** 10 个正式商品（8 专属 + 2 复用）的稳定顺序；仅供遍历/测试，不参与经营逻辑。 */
export const PRODUCT_ICON_ITEM_IDS: readonly string[] = [
  ...PRODUCT_ICON_EXACT_ITEM_IDS,
  ...PRODUCT_ICON_REUSED_ITEMS.map((reused) => reused.itemId),
];

/** 查询 itemId 对应的图集格；未知 itemId 或原型污染键一律返回 null（用 Map 而非对象索引）。 */
export function getProductIconCell(itemId: string): ProductIconCell | null {
  return cellsByItem.get(itemId) ?? null;
}

/** 仅返回切帧所需矩形；未知 itemId 返回 null。 */
export function getProductIconCellRect(itemId: string): ProductIconCellRect | null {
  const cell = cellsByItem.get(itemId);
  if (cell === null || cell === undefined) return null;
  return { x: cell.x, y: cell.y, width: cell.width, height: cell.height };
}

/** 把行优先格序号换算成图集矩形；越界/非整数返回 null（供 PixelArtLibrary 与测试使用）。 */
export function productIconRectForCellIndex(cellIndex: number): ProductIconCellRect | null {
  if (!Number.isInteger(cellIndex) || cellIndex < 0) return null;
  const total = PRODUCT_ICON_ATLAS.columns * PRODUCT_ICON_ATLAS.rows;
  if (cellIndex >= total) return null;
  const column = cellIndex % PRODUCT_ICON_ATLAS.columns;
  const row = Math.floor(cellIndex / PRODUCT_ICON_ATLAS.columns);
  return {
    x: column * PRODUCT_ICON_ATLAS.cellWidth,
    y: row * PRODUCT_ICON_ATLAS.cellHeight,
    width: PRODUCT_ICON_ATLAS.cellWidth,
    height: PRODUCT_ICON_ATLAS.cellHeight,
  };
}

/** 按 manifest 顺序列出全部 10 个登记项（副本，调用方无法改动登记表）。 */
export function listProductIconCells(): readonly ProductIconCell[] {
  return Array.from(cellsByItem.values()).map((cell) => ({ ...cell }));
}
