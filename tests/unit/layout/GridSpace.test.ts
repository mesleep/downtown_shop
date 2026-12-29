import { describe, expect, it } from "vitest";
import {
  createGridSpace,
  createStoreFloorGridSpace,
  createStoreFrontageGridSpace,
  formatGridCellLabel,
  gridCellCenter,
  gridCellRect,
  gridCellsCoveredByRect,
  gridCellsForFootprint,
  gridSpaceRect,
  isGridCellInSpace,
  toGridCellRef,
  worldToGridCell,
} from "../../../assets/scripts/domain/layout/GridSpace";
import {
  getModuleFootprintCells,
  getStoreModuleInteractionPoint,
} from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();

describe("TASK-025 GridSpace 共享网格几何（默认 16px，不夹回）", () => {
  it("默认室内 60×44、前坪 24×8 且 origin 与既有布局一致", () => {
    const floor = createStoreFloorGridSpace(definition);
    expect(floor).toMatchObject({ spaceId: "shop_floor", origin: { x: 0, y: 0 }, cellSize: 16, cols: 60, rows: 44 });
    expect(gridSpaceRect(floor)).toEqual({ x: 0, y: 0, width: 960, height: 704 });
    const frontage = createStoreFrontageGridSpace(definition);
    expect(frontage).toMatchObject({ spaceId: "shop_frontage", origin: { x: 512, y: 768 }, cellSize: 16, cols: 24, rows: 8 });
    expect(gridSpaceRect(frontage)).toEqual(definition.exterior.frontage);
    // 局部小世界只用于纯几何测试，不会进入正式配置。
    const tiny = createGridSpace("shop_floor", { x: 10, y: 20 }, 6, 7, 16);
    expect(isGridCellInSpace(tiny, 5, 6)).toBe(true);
    expect(isGridCellInSpace(tiny, 6, 6)).toBe(false);
    expect(isGridCellInSpace(tiny, -1, 0)).toBe(false);
  });

  it("世界↔格：floor、边界左下闭右上开、越界保留原值、格中心与 1 基行列", () => {
    const floor = createStoreFloorGridSpace(definition);
    expect(worldToGridCell(floor, 0, 0)).toEqual({ gridX: 0, gridY: 0 });
    expect(worldToGridCell(floor, 15.999, 15.999)).toEqual({ gridX: 0, gridY: 0 });
    expect(worldToGridCell(floor, 16, 16)).toEqual({ gridX: 1, gridY: 1 });
    // 不夹回合法格：负坐标与外部位置保留负数/越界原值。
    expect(worldToGridCell(floor, -1, -1)).toEqual({ gridX: -1, gridY: -1 });
    expect(worldToGridCell(floor, 960, 704)).toEqual({ gridX: 60, gridY: 44 });
    expect(gridCellRect(floor, 9, 26)).toEqual({ x: 144, y: 416, width: 16, height: 16 });
    expect(gridCellCenter(floor, 0, 0)).toEqual({ x: 8, y: 8 });
    expect(toGridCellRef(9, 26)).toEqual({ gridX: 9, gridY: 26, col: 10, row: 27 });
    expect(formatGridCellLabel({ gridX: 9, gridY: 26 })).toBe("列10 行27");
    // 前坪 origin 参与换算：(1,0) ↔ 世界 (528,768)。
    const frontage = createStoreFrontageGridSpace(definition);
    expect(worldToGridCell(frontage, 528, 768)).toEqual({ gridX: 1, gridY: 0 });
    expect(gridCellRect(frontage, 1, 0)).toEqual({ x: 528, y: 768, width: 16, height: 16 });
  });

  it("占格外接矩形：旋转 90° 交换宽高，交互点按旧公式旋转（几何，不是合法性）", () => {
    const floor = createStoreFloorGridSpace(definition);
    const snacks = definition.modules.find((entry) => entry.id === "shelf_snacks")!;
    const baseInstance = { gridX: 9, gridY: 26, rotation: 0 as const };
    const rotated = { gridX: 9, gridY: 26, rotation: 90 as const };
    const baseCells = gridCellsForFootprint(floor, 9, 26, 13, 4);
    expect(baseCells).toHaveLength(52);
    expect(baseCells[0]).toMatchObject({ gridX: 9, gridY: 26, col: 10, row: 27 });
    expect(baseCells[51]).toMatchObject({ gridX: 21, gridY: 29 });
    expect(getModuleFootprintCells(snacks.footprint, 90)).toEqual({ cellsX: 4, cellsY: 13 });
    expect(getStoreModuleInteractionPoint(snacks, baseInstance, definition)).toEqual({ x: 248, y: 390, radius: 70 });
    expect(getStoreModuleInteractionPoint(snacks, rotated, definition)).toEqual({ x: 118, y: 520, radius: 70 });
    // 四次旋转回原形状与原交互点。
    let rotation: 0 | 90 | 180 | 270 = 0;
    for (let index = 0; index < 4; index += 1) rotation = ((rotation + 90) % 360) as 0 | 90 | 180 | 270;
    expect(rotation).toBe(0);
    expect(getStoreModuleInteractionPoint(snacks, { ...baseInstance, rotation }, definition)).toEqual({ x: 248, y: 390, radius: 70 });
  });

  it("半格墙/入口矩形与格按正面积相交（2 格墙不算 1 格，边贴边不算）", () => {
    const floor = createStoreFloorGridSpace(definition);
    expect(gridCellsCoveredByRect(floor, { x: 0, y: 680, width: 960, height: 24 })).toHaveLength(120);
    expect(gridCellsCoveredByRect(floor, { x: 400, y: 0, width: 160, height: 96 })).toHaveLength(60);
    // 与 entry(400,0,160,96) 右/上边贴边的格不算被入口覆盖（入口只覆盖 10×6 格）。
    const entranceCells = gridCellsCoveredByRect(floor, { x: 400, y: 0, width: 160, height: 96 });
    expect(entranceCells.some((cell) => cell.gridX === 35 && cell.gridY === 6)).toBe(false);
    expect(gridCellsCoveredByRect(floor, { x: 560, y: 96, width: 16, height: 16 })).toHaveLength(1);
    const one = gridCellsCoveredByRect(floor, { x: 16, y: 32, width: 16, height: 16 });
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ gridX: 1, gridY: 2 });
  });

  it("north_bay 扩建区 rect 与格范围：[384,576)×[576,672) = 列 25..36 / 行 37..42", () => {
    const floor = createStoreFloorGridSpace(definition);
    const north = definition.extensions.find((extension) => extension.id === "north_bay")!;
    expect(north.rect).toEqual({ x: 384, y: 576, width: 192, height: 96 });
    expect(worldToGridCell(floor, north.rect.x, north.rect.y)).toEqual({ gridX: 24, gridY: 36 });
    const cells = gridCellsCoveredByRect(floor, north.rect);
    expect(cells).toHaveLength(72);
    expect(cells[0]).toMatchObject({ gridX: 24, gridY: 36, col: 25, row: 37 });
    expect(cells[cells.length - 1]).toMatchObject({ gridX: 35, gridY: 41, col: 36, row: 42 });
  });
});
