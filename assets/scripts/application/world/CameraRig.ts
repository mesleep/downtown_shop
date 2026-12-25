/**
 * TASK-015C — 镜头状态机（纯 TS）：follow / free / layout。
 *
 * - follow：玩家在死区内时镜头不动；超出死区后指数平滑跟随（半衰期 80ms）；地图小于视口时居中。
 * - free：手动平移（空白拖拽 / IJKL）；地图小于视口仍允许 ±96px 观察偏移；玩家移动后自动回 follow。
 * - layout：装修专用自由镜头，允许四周 96px 观察余量；地图比视口小时按视口差追加余量，
 *   以便把被编辑器面板遮住的货架/装饰移到可操作区。
 * 镜头只影响表现（WorldView 根节点位置）；不修改玩家坐标/碰撞/存档/随机。
 */
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { WorldPosition } from "../../domain/world/WorldPosition";
import { computeCameraCenter, type CameraViewport } from "./WorldNavigation";

export type CameraMode = "follow" | "free" | "layout";

export interface CameraRigTuning {
  readonly deadZoneWidthPx: number;
  readonly deadZoneHeightPx: number;
  readonly followHalfLifeSeconds: number;
  readonly stopThresholdPx: number;
  readonly smallMapFreeMarginPx: number;
  readonly layoutMarginPx: number;
  readonly recenterSeconds: number;
  readonly keyboardPanSpeedPxPerSecond: number;
}

export const DEFAULT_CAMERA_RIG_TUNING: Readonly<CameraRigTuning> = Object.freeze({
  deadZoneWidthPx: 96,
  deadZoneHeightPx: 64,
  followHalfLifeSeconds: 0.08,
  stopThresholdPx: 0.5,
  smallMapFreeMarginPx: 96,
  layoutMarginPx: 96,
  recenterSeconds: 0.22,
  keyboardPanSpeedPxPerSecond: 480,
});

export interface CameraWorldSize { readonly width: number; readonly height: number; }

export function cameraWorldSize(region: RegionDefinition): CameraWorldSize {
  return { width: region.gridWidth * region.tileSize, height: region.gridHeight * region.tileSize };
}

export function cameraFreeBounds(world: CameraWorldSize, viewport: CameraViewport, marginPx: number): { minX: number; maxX: number; minY: number; maxY: number } {
  const axis = (mapSize: number, viewportSize: number): [number, number] => {
    if (mapSize >= viewportSize) return [viewportSize / 2, mapSize - viewportSize / 2];
    return [mapSize / 2 - marginPx, mapSize / 2 + marginPx];
  };
  const [minX, maxX] = axis(world.width, viewport.width);
  const [minY, maxY] = axis(world.height, viewport.height);
  return { minX, maxX, minY, maxY };
}

export function cameraLayoutBounds(world: CameraWorldSize, viewport: CameraViewport, marginPx: number): { minX: number; maxX: number; minY: number; maxY: number } {
  const axis = (mapSize: number, viewportSize: number): [number, number] => {
    const withMargin = mapSize + marginPx * 2 >= viewportSize;
    if (withMargin) return [viewportSize / 2 - marginPx, mapSize - viewportSize / 2 + marginPx];
    const extra = (viewportSize - mapSize) / 2 + marginPx;
    return [mapSize / 2 - extra, mapSize / 2 + extra];
  };
  const [minX, maxX] = axis(world.width, viewport.width);
  const [minY, maxY] = axis(world.height, viewport.height);
  return { minX, maxX, minY, maxY };
}

function clampAxis(value: number, min: number, max: number): number {
  if (!(max >= min)) return (min + max) / 2;
  return Math.min(Math.max(value, min), max);
}

export class CameraRig {
  private centerX = 0;
  private centerY = 0;
  private targetX = 0;
  private targetY = 0;
  private mode: CameraMode = "follow";
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private hasPlayer = false;
  private viewport: CameraViewport = { width: 1280, height: 720 };
  private world: CameraWorldSize = { width: 960, height: 704 };

  public constructor(public readonly tuning: CameraRigTuning = DEFAULT_CAMERA_RIG_TUNING) {}

  public getMode(): CameraMode { return this.mode; }
  public getCenter(): WorldPosition { return { x: this.centerX, y: this.centerY }; }
  public getTarget(): WorldPosition { return { x: this.targetX, y: this.targetY }; }
  public getViewport(): CameraViewport { return { ...this.viewport }; }
  public getWorld(): CameraWorldSize { return { ...this.world }; }

  public configure(region: RegionDefinition, viewport: CameraViewport): void {
    if (viewport.width > 0 && viewport.height > 0) this.viewport = { width: viewport.width, height: viewport.height };
    this.world = cameraWorldSize(region);
    this.clampCurrent();
  }

  private pseudoRegion(): RegionDefinition {
    return { gridWidth: this.world.width / 16, gridHeight: this.world.height / 16, tileSize: 16 } as RegionDefinition;
  }

  private bounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    if (this.mode === "layout") return cameraLayoutBounds(this.world, this.viewport, this.tuning.layoutMarginPx);
    return cameraFreeBounds(this.world, this.viewport, this.tuning.smallMapFreeMarginPx);
  }

  private clampCurrent(): void {
    if (this.mode === "follow") {
      const clamped = computeCameraCenter(this.pseudoRegion(), { x: this.centerX, y: this.centerY }, this.viewport);
      this.centerX = clamped.x; this.centerY = clamped.y;
      this.targetX = clampAxis(this.targetX, this.viewport.width / 2, Math.max(this.viewport.width / 2, this.world.width - this.viewport.width / 2));
      this.targetY = clampAxis(this.targetY, this.viewport.height / 2, Math.max(this.viewport.height / 2, this.world.height - this.viewport.height / 2));
      return;
    }
    const b = this.bounds();
    this.centerX = clampAxis(this.centerX, b.minX, b.maxX);
    this.centerY = clampAxis(this.centerY, b.minY, b.maxY);
    this.targetX = this.centerX; this.targetY = this.centerY;
  }

  /** 新局/读档/切场景：立即定位并恢复跟随（无上一地图镜头残留）。 */
  public snapToPlayer(player: WorldPosition): void {
    this.mode = "follow";
    const c = computeCameraCenter(this.pseudoRegion(), player, this.viewport);
    this.centerX = c.x; this.centerY = c.y;
    this.targetX = c.x; this.targetY = c.y;
    this.lastPlayerX = player.x; this.lastPlayerY = player.y;
    this.hasPlayer = true;
  }

  public enterLayout(player: WorldPosition | null): void {
    this.mode = "layout";
    if (player !== null) { this.lastPlayerX = player.x; this.lastPlayerY = player.y; this.hasPlayer = true; }
    // 以当前跟随位置为起点，并保证落在 layout 允许范围内
    this.targetX = this.centerX; this.targetY = this.centerY;
    this.clampCurrent();
  }

  public exitLayout(player: WorldPosition): void {
    this.snapToPlayer(player);
  }

  public recenter(player: WorldPosition, layoutMode: boolean): void {
    if (layoutMode) {
      const c = computeCameraCenter(this.pseudoRegion(), player, this.viewport);
      const b = cameraLayoutBounds(this.world, this.viewport, this.tuning.layoutMarginPx);
      this.centerX = clampAxis(c.x, b.minX, b.maxX);
      this.centerY = clampAxis(c.y, b.minY, b.maxY);
      this.targetX = this.centerX; this.targetY = this.centerY;
      this.mode = "layout";
      return;
    }
    this.snapToPlayer(player);
  }

  /** 屏幕坐标拖拽（UI y-up）：内容右移 → 镜头中心向左移；地图边界/小图余量仍生效。 */
  public panByScreen(dxScreen: number, dyScreen: number): void {
    if (!Number.isFinite(dxScreen) || !Number.isFinite(dyScreen)) return;
    if (this.mode === "follow") this.mode = "free";
    if (this.mode === "layout") {
      const b = this.bounds();
      this.centerX = clampAxis(this.centerX - dxScreen, b.minX, b.maxX);
      this.centerY = clampAxis(this.centerY - dyScreen, b.minY, b.maxY);
      this.targetX = this.centerX; this.targetY = this.centerY;
      return;
    }
    const b = this.bounds();
    this.centerX = clampAxis(this.centerX - dxScreen, b.minX, b.maxX);
    this.centerY = clampAxis(this.centerY - dyScreen, b.minY, b.maxY);
    this.targetX = this.centerX; this.targetY = this.centerY;
  }

  /** 键盘 IJKL 平移（世界 px）：follow 自动进入 free；layout 保持 layout。 */
  public panByKeyboard(dxWorld: number, dyWorld: number): void {
    if (!Number.isFinite(dxWorld) || !Number.isFinite(dyWorld)) return;
    if (this.mode === "follow") this.mode = "free";
    const b = this.bounds();
    this.centerX = clampAxis(this.centerX + dxWorld, b.minX, b.maxX);
    this.centerY = clampAxis(this.centerY + dyWorld, b.minY, b.maxY);
    this.targetX = this.centerX; this.targetY = this.centerY;
  }

  public update(player: WorldPosition, deltaSeconds: number): WorldPosition {
    const moved = this.hasPlayer && Math.hypot(player.x - this.lastPlayerX, player.y - this.lastPlayerY) > 0.01;
    this.lastPlayerX = player.x; this.lastPlayerY = player.y; this.hasPlayer = true;
    if (this.mode === "free" && moved) {
      // 玩家重新使用移动键/摇杆移动 → 自动恢复跟随，不把镜头留在别处。
      this.mode = "follow";
      const c = computeCameraCenter(this.pseudoRegion(), player, this.viewport);
      this.targetX = c.x; this.targetY = c.y;
    }
    if (this.mode === "follow") {
      const halfW = this.tuning.deadZoneWidthPx / 2;
      const halfH = this.tuning.deadZoneHeightPx / 2;
      if (player.x > this.targetX + halfW) this.targetX = player.x - halfW;
      else if (player.x < this.targetX - halfW) this.targetX = player.x + halfW;
      if (player.y > this.targetY + halfH) this.targetY = player.y - halfH;
      else if (player.y < this.targetY - halfH) this.targetY = player.y + halfH;
      const clamped = computeCameraCenter(this.pseudoRegion(), { x: this.targetX, y: this.targetY }, this.viewport);
      this.targetX = clamped.x; this.targetY = clamped.y;
      if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
        const alpha = 1 - Math.pow(2, -Math.min(deltaSeconds, 0.1) / this.tuning.followHalfLifeSeconds);
        this.centerX += (this.targetX - this.centerX) * alpha;
        this.centerY += (this.targetY - this.centerY) * alpha;
        if (Math.hypot(this.targetX - this.centerX, this.targetY - this.centerY) < this.tuning.stopThresholdPx) {
          this.centerX = this.targetX; this.centerY = this.targetY;
        }
      }
      return this.getCenter();
    }
    this.clampCurrent();
    return this.getCenter();
  }
}
