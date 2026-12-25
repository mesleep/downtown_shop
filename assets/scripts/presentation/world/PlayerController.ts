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
    const result = this.navigation.movePlayer(this.input.getMoveIntent(), deltaSeconds);
    this.worldView.updatePlayer(result.position, result.facing, deltaSeconds);
    // TASK-015C：每帧经 CameraRig（follow 死区+平滑 / free / layout）；不再每个移动 tick 直接把镜头钉在玩家上。
    this.cameraController.update(this.navigation.getCurrentRegion(), result.position, deltaSeconds);
    return result;
  }

  public consumeInteract(): boolean {
    return this.input.consumeInteract();
  }

  public clearInput(): void {
    this.input.clear();
  }

  public snapToCurrentLocation(): void {
    const location = this.navigation.getLocationSnapshot();
    this.worldView.updatePlayer(location.position, location.facing);
    this.cameraController.snapToPlayer(this.navigation.getCurrentRegion(), location.position);
  }
}
