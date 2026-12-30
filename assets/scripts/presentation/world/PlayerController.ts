import { shopGroundIntent, isShopIsoRoot } from "./ShopIsoProjection";
import type { PlayerInput } from "../../application/world/PlayerInput";
import type {
  MovePlayerResult,
  WorldNavigation,
} from "../../application/world/WorldNavigation";
import type { CameraController } from "./CameraController";
import type { WorldView } from "./WorldView";

/**
 * 角色表现层控制器：只读统一输入意图并交给 WorldNavigation 的碰撞移动规则。
 * 不读取游戏时间倍率；是否暂停完全由 GameSession 决定。
 */
export class PlayerController {
  public constructor(
    private readonly navigation: WorldNavigation,
    private readonly input: PlayerInput,
    private readonly worldView: WorldView,
    private readonly cameraController: CameraController,
  ) {}

  public updateMovement(deltaSeconds: number): MovePlayerResult {
    const intent=this.input.getMoveIntent();
    const result = this.navigation.movePlayer(isShopIsoRoot(this.worldView.root) ? shopGroundIntent(intent) : intent, deltaSeconds);
    // TASK-015H：表现层用固定子步插值后的 renderPosition + 显式 locomotion/stepDistance/alpha；
    // 权威模拟位置 result.position 仍供碰撞/门/交互/存档使用。零子步帧不再把步态误判为停止。
    this.worldView.updatePlayerMotion({
      position: result.renderPosition,
      facing: result.facing,
      deltaSeconds,
      locomotion: result.locomotion,
      stepDistance: result.stepDistance,
      lastSubstepDistance: result.lastSubstepDistance,
      interpolationAlpha: result.renderAlpha,
      presentationReset: result.presentationReset,
    });
    // TASK-015C/015H：镜头跟随与人物同一渲染位置（follow 死区+平滑 / free / layout），
    // 不对人物位置与世界根节点各自取整，避免相对抖动。
    // 暂停/0 时间的显式重置帧不更新镜头：renderPosition 会从插值位置对齐到权威位置（≤1 子步），
    // 若此时调用 CameraRig.update 可能把 free 镜头误判为“玩家移动”而自动切回 follow。
    if (!result.presentationReset) {
      this.cameraController.update(this.navigation.getCurrentRegion(), result.renderPosition, deltaSeconds);
    }
    return result;
  }

  public consumeInteract(): boolean {
    return this.input.consumeInteract();
  }

  public clearInput(): void {
    this.input.clear();
  }

  public snapToCurrentLocation(): void {
    // TASK-015H：场景初始化/读档/布局重定位/失焦时显式重置插值前后位置与步态相位，避免旧位置拖影/残留速度。
    this.navigation.resetPlayerMotion();
    const location = this.navigation.getLocationSnapshot();
    this.worldView.updatePlayer(location.position, location.facing);
    this.cameraController.snapToPlayer(this.navigation.getCurrentRegion(), location.position);
  }
}
