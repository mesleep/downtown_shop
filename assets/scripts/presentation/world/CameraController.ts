import { isShopIsoRoot, projectShopPoint, unprojectShopPoint } from "./ShopIsoProjection";
import type { Node } from "cc";
import { DEFAULT_CAMERA_VIEWPORT, type CameraViewport } from "../../application/world/WorldNavigation";
import { CameraRig, type CameraMode } from "../../application/world/CameraRig";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { WorldPosition } from "../../domain/world/WorldPosition";

/**
 * 2D 世界镜头控制器（TASK-015C）：把纯 TS CameraRig 的 center 应用到 WorldView 根节点。
 * 镜头只改变表现层根节点位置，不改玩家逻辑坐标/碰撞/存档；HUD/面板不属于 worldRoot，不随镜头移动。
 * 世界原点在左下角、Canvas 原点在屏幕中心 → worldRoot.position = -center。
 */
export class CameraController {
  private readonly rig = new CameraRig();
  private configured = false;
  private lastRegion: RegionDefinition | null = null;

  public constructor(
    private readonly worldRoot: Node,
    private viewport: CameraViewport = DEFAULT_CAMERA_VIEWPORT,
  ) {
    this.rig.configure({ gridWidth: 60, gridHeight: 44, tileSize: 16, obstacles: [], exits: [], doors: [], interactions: [], spawns: [], collision: { halfWidth: 14, halfHeight: 10 } } as unknown as RegionDefinition, viewport);
  }

  private applyRigCenter(): WorldPosition {
    const center = this.rig.getCenter();
    if(isShopIsoRoot(this.worldRoot)){
      const world=this.rig.getWorld();
      // Keep enclosed room framed in gameplay; allow explicit camera pan in free/layout mode.
      const mode=this.rig.getMode();
      const point=projectShopPoint(mode==="follow"?world.width/2:center.x,mode==="follow"?world.height/2:center.y);
      this.worldRoot.setPosition(-point.x-(mode==="layout"?150:0),-point.y-26,0);
    }else this.worldRoot.setPosition(-center.x, -center.y, 0);
    return center;
  }

  private configure(region: RegionDefinition, viewport: CameraViewport = this.viewport): void {
    const sizeChanged = viewport.width !== this.rig.getViewport().width || viewport.height !== this.rig.getViewport().height;
    if (!this.configured || this.lastRegion?.id !== region.id || sizeChanged) {
      this.rig.configure(region, viewport);
      this.lastRegion = region;
      this.configured = true;
    }
  }

  /** 兼容旧入口：立即定位到跟随位置（场景初始化/传送后使用）。新逻辑请用 update。 */
  public apply(region: RegionDefinition, playerPosition: WorldPosition): WorldPosition {
    this.configure(region);
    this.rig.snapToPlayer(playerPosition);
    return this.applyRigCenter();
  }

  /** 每帧更新：follow 死区 + 平滑；free/layout 维持手动中心（玩家移动时 free 自动回 follow）。 */
  public update(region: RegionDefinition, playerPosition: WorldPosition, deltaSeconds: number): WorldPosition {
    this.configure(region);
    this.rig.update(playerPosition, deltaSeconds);
    return this.applyRigCenter();
  }

  /** 新局/读档/场景切换/退出装修：立即定位至主角并恢复跟随，无上一地图镜头残留。 */
  public snapToPlayer(region: RegionDefinition, playerPosition: WorldPosition): WorldPosition {
    this.configure(region);
    this.rig.snapToPlayer(playerPosition);
    return this.applyRigCenter();
  }

  public enterLayout(region: RegionDefinition, playerPosition: WorldPosition): void {
    this.configure(region);
    this.rig.enterLayout(playerPosition);
    this.applyRigCenter();
  }

  public exitLayout(region: RegionDefinition, playerPosition: WorldPosition): void {
    this.configure(region);
    this.rig.exitLayout(playerPosition);
    this.applyRigCenter();
  }

  public panByScreen(dxScreen: number, dyScreen: number): void {
    if(isShopIsoRoot(this.worldRoot)){const p=unprojectShopPoint(dxScreen,dyScreen);this.rig.panByScreen(p.x,p.y);}
    else this.rig.panByScreen(dxScreen, dyScreen);
    this.applyRigCenter();
  }

  public panByKeyboard(dxWorld: number, dyWorld: number): void {
    if(isShopIsoRoot(this.worldRoot)){const p=unprojectShopPoint(dxWorld,dyWorld);this.rig.panByKeyboard(p.x,p.y);}
    else this.rig.panByKeyboard(dxWorld, dyWorld);
    this.applyRigCenter();
  }

  public recenter(region: RegionDefinition, playerPosition: WorldPosition, layoutMode: boolean): void {
    this.configure(region);
    this.rig.recenter(playerPosition, layoutMode);
    this.applyRigCenter();
  }

  public getMode(): CameraMode { return this.rig.getMode(); }

  public getDebugState(): unknown {
    const center = this.rig.getCenter();
    return {
      mode: this.rig.getMode(),
      center,
      target: this.rig.getTarget(),
      viewport: this.rig.getViewport(),
      world: this.rig.getWorld(),
      worldRootPosition: { x: this.worldRoot.position.x, y: this.worldRoot.position.y },
      deadZonePx: { width: this.rig.tuning.deadZoneWidthPx, height: this.rig.tuning.deadZoneHeightPx },
    };
  }
}
