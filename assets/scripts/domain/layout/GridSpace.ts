/**
 * TASK-025 — 共享格空间几何（纯 TS；不 import cc/DOM/Node API，不读时间/随机）。
 *
 * 约定与 024 的 StoreLayout 完全一致：世界 x 向右、y 向上；格为左下闭右上开
 * [origin.x + gx*cell, origin.x + (gx+1)*cell) × [origin.y + gy*cell, origin.y + (gy+1)*cell)；
 * 逻辑格零基，界面行列 1 基（列=gridX+1，行=gridY+1）。不做任何夹回：越界位置保留原值，
 * 由校验给出 OUT_OF_BOUNDS / 扩展区锁定等具体原因。
 */
import type {
  StoreLayoutDefinition,
  StoreModuleSpaceId,
  StoreRect,
} from "./StoreLayoutTypes";

export interface GridSpace {
  readonly spaceId: StoreModuleSpaceId;
  /** 格 (0,0) 的世界左下角。 */
  readonly origin: { readonly x: number; readonly y: number };
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
}

export interface GridPoint {
  readonly gridX: number;
  readonly gridY: number;
}

export interface GridCell extends GridPoint {
  /** 界面 1 基列/行。 */
  readonly col: number;
  readonly row: number;
  readonly rect: StoreRect;
  readonly center: { readonly x: number; readonly y: number };
}

export interface GridCellRef {
  readonly gridX: number;
  readonly gridY: number;
  readonly col: number;
  readonly row: number;
}

function assertPositiveInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`GRID_SPACE_INVALID:${label}`);
}

export function createGridSpace(
  spaceId: StoreModuleSpaceId,
  origin: { readonly x: number; readonly y: number },
  cols: number,
  rows: number,
  cellSize: number,
): GridSpace {
  assertPositiveInt(cols, "cols");
  assertPositiveInt(rows, "rows");
  assertPositiveInt(cellSize, "cellSize");
  if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y)) throw new Error("GRID_SPACE_INVALID:origin");
  return { spaceId, origin: { x: origin.x, y: origin.y }, cellSize, cols, rows };
}

/** 室内网格：原点 (0,0)，960×704 → 60×44（默认 16px）。 */
export function createStoreFloorGridSpace(definition: StoreLayoutDefinition): GridSpace {
  return createGridSpace(
    "shop_floor",
    { x: 0, y: 0 },
    definition.world.width / definition.gridSize,
    definition.world.height / definition.gridSize,
    definition.gridSize,
  );
}

/** 用户可摆放的基础格；旧运行时导航仍使用 createStoreFloorGridSpace 的 canonical 16px。 */
export function createStorePlacementGridSpace(definition: StoreLayoutDefinition, unlockedRegions: readonly string[] = []): GridSpace {
  const grid = definition.interiorPlacementGrid;
  if (grid === undefined) return createStoreFloorGridSpace(definition);
  return createGridSpace("shop_floor", grid.origin, grid.cols,
    unlockedRegions.includes("north_bay") ? grid.maxRows : grid.initialRows, grid.cellSize);
}

/** 用户放置格 → 真实存档锚点（canonical 16px）；不夹回越界。 */
export function placementGridToCanonical(space: GridSpace, definition: StoreLayoutDefinition, gridX: number, gridY: number): GridPoint {
  const rect = gridCellRect(space, gridX, gridY);
  return { gridX: rect.x / definition.gridSize, gridY: rect.y / definition.gridSize };
}

/** 真实存档锚点 → 用户放置格；未对齐返回 null，绝不自动四舍五入。 */
export function canonicalToPlacementGrid(space: GridSpace, definition: StoreLayoutDefinition, point: GridPoint): GridPoint | null {
  const gridX = (point.gridX * definition.gridSize - space.origin.x) / space.cellSize;
  const gridY = (point.gridY * definition.gridSize - space.origin.y) / space.cellSize;
  return Number.isSafeInteger(gridX) && Number.isSafeInteger(gridY) ? { gridX, gridY } : null;
}

/** 前坪网格：origin=(512,768)，384×128 → 24×8（默认 16px）。 */
export function createStoreFrontageGridSpace(definition: StoreLayoutDefinition): GridSpace {
  const frontage = definition.exterior.frontage;
  return createGridSpace(
    "shop_frontage",
    { x: frontage.x, y: frontage.y },
    frontage.width / definition.gridSize,
    frontage.height / definition.gridSize,
    definition.gridSize,
  );
}

export function gridSpaceRect(space: GridSpace): StoreRect {
  return { x: space.origin.x, y: space.origin.y, width: space.cols * space.cellSize, height: space.rows * space.cellSize };
}

/** 世界点 → 逻辑格（floor，不夹回；区域外给 von 0 或 ≥cols 的格坐标）。 */
export function worldToGridCell(space: GridSpace, worldX: number, worldY: number): GridPoint {
  return {
    gridX: Math.floor((worldX - space.origin.x) / space.cellSize),
    gridY: Math.floor((worldY - space.origin.y) / space.cellSize),
  };
}

/** 逻辑格 → 世界矩形（左下闭右上开由调用方语义约定）。 */
export function gridCellRect(space: GridSpace, gridX: number, gridY: number): StoreRect {
  return {
    x: space.origin.x + gridX * space.cellSize,
    y: space.origin.y + gridY * space.cellSize,
    width: space.cellSize,
    height: space.cellSize,
  };
}

export function gridCellCenter(space: GridSpace, gridX: number, gridY: number): { x: number; y: number } {
  return {
    x: space.origin.x + (gridX + 0.5) * space.cellSize,
    y: space.origin.y + (gridY + 0.5) * space.cellSize,
  };
}

/** 格在空间内：完全包含（列/行 0..cols-1 / 0..rows-1）。 */
export function isGridCellInSpace(space: GridSpace, gridX: number, gridY: number): boolean {
  return Number.isSafeInteger(gridX) && Number.isSafeInteger(gridY)
    && gridX >= 0 && gridY >= 0 && gridX < space.cols && gridY < space.rows;
}

/** 格引用（含 1 基列/行，供 UI）。可越界。 */
export function toGridCellRef(gridX: number, gridY: number): GridCellRef {
  return { gridX, gridY, col: gridX + 1, row: gridY + 1 };
}

/** 规则矩形覆盖的格（仅正面积重叠；边贴边不算）。返回顺序 gy→gx，确定性。 */
export function gridCellsCoveredByRect(space: GridSpace, rect: StoreRect): GridCell[] {
  const rawX0 = (rect.x - space.origin.x) / space.cellSize;
  const rawY0 = (rect.y - space.origin.y) / space.cellSize;
  const rawX1 = (rect.x + rect.width - space.origin.x) / space.cellSize;
  const rawY1 = (rect.y + rect.height - space.origin.y) / space.cellSize;
  const EPS = 1e-9;
  const x0 = Math.floor(rawX0 + EPS);
  const y0 = Math.floor(rawY0 + EPS);
  const x1 = Math.ceil(rawX1 - EPS);
  const y1 = Math.ceil(rawY1 - EPS);
  const cells: GridCell[] = [];
  for (let gy = y0; gy < y1; gy += 1) {
    for (let gx = x0; gx < x1; gx += 1) {
      const cellRect = gridCellRect(space, gx, gy);
      // 半格矩形（墙 24px、入口 96px 等）要与 16px 格逐一相交，边接触不算。
      if (cellRect.x + cellRect.width <= rect.x + EPS || cellRect.x >= rect.x + rect.width - EPS) continue;
      if (cellRect.y + cellRect.height <= rect.y + EPS || cellRect.y >= rect.y + rect.height - EPS) continue;
      const center = gridCellCenter(space, gx, gy);
      cells.push({ gridX: gx, gridY: gy, col: gx + 1, row: gy + 1, rect: cellRect, center });
    }
  }
  return cells;
}

/** 锚点 + 旋转后占格的格列表（按 row→col 排序，越界格也保留，由校验报原因）。 */
export function gridCellsForFootprint(
  space: GridSpace,
  gridX: number,
  gridY: number,
  cellsX: number,
  cellsY: number,
): GridCell[] {
  const cells: GridCell[] = [];
  for (let row = 0; row < cellsY; row += 1) {
    for (let col = 0; col < cellsX; col += 1) {
      const gx = gridX + col;
      const gy = gridY + row;
      cells.push({
        gridX: gx, gridY: gy, col: gx + 1, row: gy + 1,
        rect: gridCellRect(space, gx, gy),
        center: gridCellCenter(space, gx, gy),
      });
    }
  }
  return cells;
}

/** 单格被阻挡信息的轻量标签；editor 与预检共用。 */
export type GridCellMark = "free" | "blocked" | "locked" | "outside";

/** 判断候选格是否在给定禁止矩形（固定区/模块/门净空）上；命中返回命中的首个索引。 */
export function findCoveringRectIndex(space: GridSpace, cell: GridPoint, rects: readonly StoreRect[]): number {
  const rect = gridCellRect(space, cell.gridX, cell.gridY);
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  for (let index = 0; index < rects.length; index += 1) {
    const candidate = rects[index];
    if (candidate === undefined) continue;
    if (cx > candidate.x && cx < candidate.x + candidate.width && cy > candidate.y && cy < candidate.y + candidate.height) return index;
  }
  return -1;
}

/** 1 基行列短标签（少文字、固定格式）。 */
export function formatGridCellLabel(cell: GridPoint): string {
  return `列${cell.gridX + 1} 行${cell.gridY + 1}`;
}
