import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PRODUCT_ICON_ATLAS,
  PRODUCT_ICON_EXACT_ITEM_IDS,
  getProductIconCell,
  getProductIconCellRect,
} from "../../../assets/scripts/presentation/art/ProductIconRegistry";
import { alphaAt, cellPixelKey, decodeRgbaPng, rgbKeyAt, type DecodedRgbaPng } from "./pngTestUtils";

const ROOT = resolve(__dirname, "../../..");
const ATLAS_FILE = resolve(ROOT, PRODUCT_ICON_ATLAS.file);

function loadAtlas(): DecodedRgbaPng {
  return decodeRgbaPng(ATLAS_FILE);
}

describe("TASK-009F products.png 图集契约（4×2 32×32，8 个非空互异图标，无跨格串色）", () => {
  it("文件存在、128×64 RGBA 8-bit，与登记表/图集规格一致；外圈像素全透明（不从图外/相邻格取值）", () => {
    expect(PRODUCT_ICON_ATLAS.file).toBe("assets/resources/art/shop/products.png");
    expect(existsSync(ATLAS_FILE)).toBe(true);
    const atlas = loadAtlas();
    expect(atlas.width).toBe(PRODUCT_ICON_ATLAS.width);
    expect(atlas.height).toBe(PRODUCT_ICON_ATLAS.height);
    expect(atlas.width).toBe(128);
    expect(atlas.height).toBe(64);
    for (let x = 0; x < atlas.width; x += 1) {
      expect(alphaAt(atlas, x, 0), `顶边 x=${x}`).toBe(0);
      expect(alphaAt(atlas, x, atlas.height - 1), `底边 x=${x}`).toBe(0);
    }
    for (let y = 0; y < atlas.height; y += 1) {
      expect(alphaAt(atlas, 0, y), `左边 y=${y}`).toBe(0);
      expect(alphaAt(atlas, atlas.width - 1, y), `右边 y=${y}`).toBe(0);
    }
  });

  it("8 个专属格全部非空、二值 alpha、透明底、内容留在 32×32 格内且每格至少 8 种颜色（真实像素画，不是色块/空白）", () => {
    const atlas = loadAtlas();
    PRODUCT_ICON_EXACT_ITEM_IDS.forEach((itemId, cellIndex) => {
      const cell = getProductIconCell(itemId);
      expect(cell, itemId).not.toBeNull();
      if (cell === null) return;
      expect(cell.cellIndex).toBe(cellIndex);
      let opaque = 0;
      const colors = new Set<string>();
      for (let localY = 0; localY < 32; localY += 1) {
        for (let localX = 0; localX < 32; localX += 1) {
          const x = cell.x + localX;
          const y = cell.y + localY;
          const alpha = alphaAt(atlas, x, y);
          expect([0, 255], `${itemId} (${localX},${localY}) 非二值 alpha=${alpha}`).toContain(alpha);
          if (alpha === 255) {
            opaque += 1;
            colors.add(rgbKeyAt(atlas, x, y));
          }
        }
      }
      expect(opaque, `${itemId} 空图标`).toBeGreaterThan(150);
      expect(opaque, `${itemId} 图标过大/满格`).toBeLessThan(32 * 32 - 32);
      expect(colors.size, `${itemId} 颜色阶数过少`).toBeGreaterThanOrEqual(8);
      // 四角透明（透明底小物，不带徽章底/黑底）。
      for (const [localX, localY] of [[0, 0], [31, 0], [0, 31], [31, 31]] as const) {
        expect(alphaAt(atlas, cell.x + localX, cell.y + localY), `${itemId} 角 (${localX},${localY})`).toBe(0);
      }
      // 登记矩形恰好覆盖该格 32×32 像素，不越界到 128×64 图集外。
      const rect = getProductIconCellRect(itemId);
      expect(rect).toEqual({ x: (cellIndex % 4) * 32, y: Math.floor(cellIndex / 4) * 32, width: 32, height: 32 });
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(atlas.width);
      expect(rect!.y + rect!.height).toBeLessThanOrEqual(atlas.height);
    });
  });

  it("8 格内容两两不同（8 个商品各有可辨识图案，没有复制同一格凑数）", () => {
    const atlas = loadAtlas();
    const fingerprints = PRODUCT_ICON_EXACT_ITEM_IDS.map((itemId) => {
      const cell = getProductIconCell(itemId);
      if (cell === null) throw new Error(`${itemId} 无登记`);
      return cellPixelKey(atlas, cell.x, cell.y, cell.width, cell.height);
    });
    expect(new Set(fingerprints).size).toBe(8);
    // 各格透明像素数/颜色分布也不同：计算每格唯一 RGBA 集合，两两不应完全相等。
    const palettes = PRODUCT_ICON_EXACT_ITEM_IDS.map((itemId) => {
      const cell = getProductIconCell(itemId)!;
      const set = new Set<string>();
      for (let y = 0; y < 32; y += 1) for (let x = 0; x < 32; x += 1) set.add(rgbKeyAt(atlas, cell.x + x, cell.y + y));
      return [...set].sort().join("|");
    });
    expect(new Set(palettes).size).toBe(8);
  });

  it("无跨格串色：相邻两格交界处不存在“两侧同时不透明”的像素（32×32 切帧不会带出邻格笔触）", () => {
    const atlas = loadAtlas();
    for (const column of [31, 63, 95]) {
      for (let y = 0; y < atlas.height; y += 1) {
        if (alphaAt(atlas, column, y) > 0) {
          expect(alphaAt(atlas, column + 1, y), `竖交界 x=${column}/${column + 1} y=${y}`).toBe(0);
        }
      }
    }
    for (let x = 0; x < atlas.width; x += 1) {
      if (alphaAt(atlas, x, 31) > 0) {
        expect(alphaAt(atlas, x, 32), `横交界 y=31/32 x=${x}`).toBe(0);
      }
    }
  });

  it("复用格（橡皮→作业本格 6、口香糖→饼干格 4）与目标格像素完全一致，且两者坐标不同", () => {
    const atlas = loadAtlas();
    const eraser = getProductIconCell("item_eraser")!;
    const book = getProductIconCell("item_exercise_book")!;
    expect(eraser.cellIndex).toBe(6);
    expect(book.cellIndex).toBe(6);
    expect([eraser.x, eraser.y]).toEqual([book.x, book.y]);
    expect(cellPixelKey(atlas, eraser.x, eraser.y, 32, 32)).toBe(cellPixelKey(atlas, book.x, book.y, 32, 32));

    const gum = getProductIconCell("item_chewing_gum")!;
    const biscuit = getProductIconCell("item_biscuit")!;
    expect(gum.cellIndex).toBe(4);
    expect(biscuit.cellIndex).toBe(4);
    expect(cellPixelKey(atlas, gum.x, gum.y, 32, 32)).toBe(cellPixelKey(atlas, biscuit.x, biscuit.y, 32, 32));
    expect(gum.x).not.toBe(eraser.x);
    expect(cellPixelKey(atlas, eraser.x, eraser.y, 32, 32)).not.toBe(cellPixelKey(atlas, gum.x, gum.y, 32, 32));
  });

  it("矢量图集 .meta 仍为健康 sprite-frame（resources 以 SpriteFrame 路径可加载整图），未被本任务改动", () => {
    const meta = JSON.parse(readFileSync(`${ATLAS_FILE}.meta`, "utf8")) as { importer?: string; subMetas?: Record<string, { importer?: string }>; userData?: { type?: string } };
    expect(meta.importer).toBe("image");
    expect(meta.userData?.type).toBe("sprite-frame");
    expect(Object.values(meta.subMetas ?? {}).some((sub) => sub.importer === "sprite-frame")).toBe(true);
  });
});
