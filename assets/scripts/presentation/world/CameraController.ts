import type { Node } from "cc";
import {
  computeCameraCenter,
  DEFAULT_CAMERA_VIEWPORT,
  type CameraViewport,
} from "../../application/world/WorldNavigation";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { WorldPosition } from "../../domain/world/WorldPosition";

/**
 * 2D 世界镜头机架：移动独立于 HUD 的 WorldView 根节点，使镜头中心落在目标位置。
 * 世界坐标原点在左下角，Canvas 本地原点在屏幕中心，因此根节点位置为负镜头中心。
 */
export class CameraController {
  public constructor(
    private readonly worldRoot: Node,
    private readonly viewport: CameraViewport = DEFAULT_CAMERA_VIEWPORT,
  ) {}

  public apply(region: RegionDefinition, playerPosition: WorldPosition): WorldPosition {
    const center = computeCameraCenter(region, playerPosition, this.viewport);
    this.worldRoot.setPosition(-center.x, -center.y, 0);
    return center;
  }
}
