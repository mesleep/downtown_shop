import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PRODUCT_ICON_ATLAS,
  PRODUCT_ICON_EXACT_ITEM_IDS,
  PRODUCT_ICON_ITEM_IDS,
  PRODUCT_ICON_REUSED_ITEMS,
  getProductIconCell,
  getProductIconCellRect,
  listProductIconCells,
  productIconRectForCellIndex,
} from "../../../assets/scripts/presentation/art/ProductIconRegistry";

const ROOT = resolve(__dirname, "../../..");

interface ManifestProductCell { index: number; itemId: string; x: number; y: number; w: number; h: number; }
interface ManifestItemAsset { cell: number; dir: string; exact: boolean; }
interface ManifestProducts {
  file: string;
  size: [number, number];
  cell: [number, number];
  grid: { columns: number; rows: number };
  cellOrder: string[];
  cells: ManifestProductCell[];
  itemAssetMap: Record<string, ManifestItemAsset>;
}

function readManifestProducts(): ManifestProducts {
  const manifest = JSON.parse(readFileSync(resolve(ROOT, "art-source/pixel-v1/manifest.json"), "utf8")) as {
    products: ManifestProducts;
  };
  return manifest.products;
}

describe("TASK-009F 商品图标登记表（products.png 4×2 图集）", () => {
  it("图集规格与 manifest 一致：128×64，4×2，32×32/格，行优先", () => {
    const products = readManifestProducts();
    expect(PRODUCT_ICON_ATLAS.width).toBe(128);
    expect(PRODUCT_ICON_ATLAS.height).toBe(64);
    expect(PRODUCT_ICON_ATLAS.columns).toBe(4);
    expect(PRODUCT_ICON_ATLAS.rows).toBe(2);
    expect(PRODUCT_ICON_ATLAS.cellWidth).toBe(32);
    expect(PRODUCT_ICON_ATLAS.cellHeight).toBe(32);
    expect(PRODUCT_ICON_ATLAS.file).toBe(products.file);
    expect(PRODUCT_ICON_ATLAS.width).toBe(products.size[0]);
    expect(PRODUCT_ICON_ATLAS.height).toBe(products.size[1]);
    expect(PRODUCT_ICON_ATLAS.columns * PRODUCT_ICON_ATLAS.cellWidth).toBe(PRODUCT_ICON_ATLAS.width);
    expect(PRODUCT_ICON_ATLAS.rows * PRODUCT_ICON_ATLAS.cellHeight).toBe(PRODUCT_ICON_ATLAS.height);
    expect(products.grid.columns).toBe(PRODUCT_ICON_ATLAS.columns);
    expect(products.grid.rows).toBe(PRODUCT_ICON_ATLAS.rows);
    expect(products.cell[0]).toBe(PRODUCT_ICON_ATLAS.cellWidth);
    expect(products.cell[1]).toBe(PRODUCT_ICON_ATLAS.cellHeight);
  });

  it("8 个专属格顺序与 manifest.products.cellOrder 完全一致，并各自对应 32×32 像素矩形", () => {
    const products = readManifestProducts();
    expect([...PRODUCT_ICON_EXACT_ITEM_IDS]).toEqual(products.cellOrder);
    expect(PRODUCT_ICON_EXACT_ITEM_IDS).toHaveLength(8);
    PRODUCT_ICON_EXACT_ITEM_IDS.forEach((itemId, index) => {
      const cell = getProductIconCell(itemId);
      expect(cell, itemId).not.toBeNull();
      if (cell === null) return;
      expect(cell.cellIndex).toBe(index);
      expect(cell.column).toBe(index % 4);
      expect(cell.row).toBe(Math.floor(index / 4));
      expect(cell.x).toBe((index % 4) * 32);
      expect(cell.y).toBe(Math.floor(index / 4) * 32);
      expect(cell.width).toBe(32);
      expect(cell.height).toBe(32);
      expect(cell.exact).toBe(true);
      expect(cell.reusesItemId).toBeNull();
      const manifestCell = products.cells[index];
      expect(manifestCell).toBeDefined();
      expect(manifestCell?.itemId).toBe(itemId);
      expect([manifestCell?.x, manifestCell?.y, manifestCell?.w, manifestCell?.h]).toEqual([cell.x, cell.y, 32, 32]);
    });
  });

  it("item_eraser / item_chewing_gum 复用格与 manifest 的 exact:false 逐项一致（6 作业本 / 4 饼干）", () => {
    const products = readManifestProducts();
    expect(PRODUCT_ICON_REUSED_ITEMS.map((item) => item.itemId)).toEqual(["item_eraser", "item_chewing_gum"]);
    for (const reused of PRODUCT_ICON_REUSED_ITEMS) {
      const asset = products.itemAssetMap[reused.itemId];
      expect(asset, reused.itemId).toBeDefined();
      if (asset === undefined) continue;
      expect(asset.exact).toBe(false);
      expect(asset.cell).toBe(reused.cellIndex);
      expect(asset.dir).toBe("shop/products.png");
      const reuseTarget = products.cellOrder[reused.cellIndex];
      expect(reused.reusesItemId).toBe(reuseTarget);
      const cell = getProductIconCell(reused.itemId);
      expect(cell).not.toBeNull();
      expect(cell?.cellIndex).toBe(reused.cellIndex);
      expect(cell?.exact).toBe(false);
      expect(cell?.reusesItemId).toBe(reuseTarget);
      // 复用格与目标专属商品的切图矩形完全相同（同一格，不另画假图标）。
      const target = getProductIconCell(reused.reusesItemId);
      expect([cell?.x, cell?.y, cell?.width, cell?.height]).toEqual([target?.x, target?.y, target?.width, target?.height]);
    }
  });

  it("manifest.itemAssetMap 全 10 项与登记表一一对应（无遗漏、无多余、无冲突）", () => {
    const products = readManifestProducts();
    const manifestIds = Object.keys(products.itemAssetMap).sort();
    expect([...PRODUCT_ICON_ITEM_IDS].sort()).toEqual(manifestIds);
    expect(new Set(PRODUCT_ICON_ITEM_IDS).size).toBe(10);
    expect(PRODUCT_ICON_ITEM_IDS).toHaveLength(10);
    for (const [itemId, asset] of Object.entries(products.itemAssetMap)) {
      const cell = getProductIconCell(itemId);
      expect(cell, itemId).not.toBeNull();
      expect(cell?.cellIndex).toBe(asset.cell);
      expect(cell?.exact).toBe(asset.exact);
      expect(asset.dir).toBe("shop/products.png");
      const manifestCell = products.cells[asset.cell];
      // 专属格：manifest 格内 itemId 就是该商品；复用格：格内是目标专属商品，复用关系另由 reusesItemId 表达。
      expect(manifestCell?.itemId).toBe(asset.exact ? itemId : cell?.reusesItemId);
    }
    const listed = listProductIconCells();
    expect(listed).toHaveLength(10);
    expect(listed.map((cell) => cell.itemId)).toEqual([...PRODUCT_ICON_ITEM_IDS]);
    expect(new Set(listed.map((cell) => `${cell.x},${cell.y}`)).size).toBe(8);
  });

  it("assets/resources/configs/items.json 的 10 个正式商品全部有登记（库存/采购/货架列表不会漏图）", () => {
    const config = JSON.parse(readFileSync(resolve(ROOT, "assets/resources/configs/items.json"), "utf8")) as {
      items: Array<{ id: string; name: string }>;
    };
    expect(config.items).toHaveLength(10);
    for (const item of config.items) {
      const cell = getProductIconCell(item.id);
      expect(cell, `${item.id}（${item.name}）缺商品图标登记`).not.toBeNull();
      expect(getProductIconCellRect(item.id), item.id).not.toBeNull();
    }
    expect(config.items.map((item) => item.id).sort()).toEqual([...PRODUCT_ICON_ITEM_IDS].sort());
  });

  it("切图矩形互不重叠且全部落在 128×64 图集内；未知/原型污染键安全返回 null", () => {
    const rects = PRODUCT_ICON_ITEM_IDS.map((itemId) => getProductIconCellRect(itemId));
    for (const rect of rects) {
      expect(rect).not.toBeNull();
      if (rect === null) continue;
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(PRODUCT_ICON_ATLAS.width);
      expect(rect.y + rect.height).toBeLessThanOrEqual(PRODUCT_ICON_ATLAS.height);
      expect(rect.width).toBe(32);
      expect(rect.height).toBe(32);
    }
    const unique = new Set(PRODUCT_ICON_ITEM_IDS.map((itemId) => getProductIconCell(itemId)?.cellIndex));
    expect(unique.size).toBe(8);
    for (const itemId of ["", "item_unknown", "__proto__", "constructor", "toString", "hasOwnProperty"]) {
      expect(getProductIconCell(itemId), itemId).toBeNull();
      expect(getProductIconCellRect(itemId), itemId).toBeNull();
    }
    expect(productIconRectForCellIndex(0)).toEqual({ x: 0, y: 0, width: 32, height: 32 });
    expect(productIconRectForCellIndex(3)).toEqual({ x: 96, y: 0, width: 32, height: 32 });
    expect(productIconRectForCellIndex(4)).toEqual({ x: 0, y: 32, width: 32, height: 32 });
    expect(productIconRectForCellIndex(7)).toEqual({ x: 96, y: 32, width: 32, height: 32 });
    for (const bad of [-1, 8, 99, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(productIconRectForCellIndex(bad), String(bad)).toBeNull();
    }
  });
});
