import type { Direction } from "../../domain/world/WorldPosition";

export interface MoveIntent {
  readonly x: number;
  readonly y: number;
}

export interface PlayerInput {
  getMoveIntent(): MoveIntent;
  consumeInteract(): boolean;
  clear(): void;
}

export type InputAction = "up" | "down" | "left" | "right" | "interact";

export interface KeyboardBinding {
  readonly action: InputAction;
  readonly sourceId: string;
}

/**
 * 纯逻辑键位映射（数值与 Cocos KeyCode/浏览器 keyCode 一致）：
 * W/↑、S/↓、A/←、D/→、E。演示层只负责把引擎事件 keyCode 传进来。
 */
export function getKeyboardBinding(keyCode: number): KeyboardBinding | null {
  switch (keyCode) {
    case 87:
    case 38:
      return { action: "up", sourceId: String(keyCode) };
    case 83:
    case 40:
      return { action: "down", sourceId: String(keyCode) };
    case 65:
    case 37:
      return { action: "left", sourceId: String(keyCode) };
    case 68:
    case 39:
      return { action: "right", sourceId: String(keyCode) };
    case 69:
      return { action: "interact", sourceId: String(keyCode) };
    default:
      return null;
  }
}

/** 八方向规则：键盘两轴组合与摇杆向量共享；相反轴先抵消，斜向保留双轴分量。 */
export function resolveMoveDirection(intent: MoveIntent): Direction | null {
  if (!Number.isFinite(intent.x) || !Number.isFinite(intent.y)) {
    return null;
  }
  if (intent.x === 0 && intent.y === 0) return null;
  const vertical = intent.y > 0 ? "up" : intent.y < 0 ? "down" : "";
  const horizontal = intent.x > 0 ? "right" : intent.x < 0 ? "left" : "";
  if (vertical !== "" && horizontal !== "") return `${vertical}_${horizontal}` as Direction;
  return (vertical || horizontal) as Direction;
}

export class KeyboardInputState {
  private readonly held = new Map<InputAction, Set<string>>();
  private interactQueued = false;

  public setPressed(action: InputAction, sourceId: string, pressed: boolean): void {
    let sources = this.held.get(action);
    if (sources === undefined) {
      sources = new Set<string>();
      this.held.set(action, sources);
    }
    if (pressed) {
      if (action === "interact" && sources.size === 0) {
        this.interactQueued = true;
      }
      sources.add(sourceId);
    } else {
      sources.delete(sourceId);
    }
  }

  public getMoveIntent(): MoveIntent {
    const axis = (positive: InputAction, negative: InputAction): number => {
      const positiveDown = (this.held.get(positive)?.size ?? 0) > 0;
      const negativeDown = (this.held.get(negative)?.size ?? 0) > 0;
      return (positiveDown ? 1 : 0) - (negativeDown ? 1 : 0);
    };
    return { x: axis("right", "left"), y: axis("up", "down") };
  }

  public consumeInteract(): boolean {
    const queued = this.interactQueued;
    this.interactQueued = false;
    return queued;
  }

  public clear(): void {
    this.held.clear();
    this.interactQueued = false;
  }
}

export class JoystickInputState {
  private x = 0;
  private y = 0;
  private interactQueued = false;

  public setVector(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      this.x = 0;
      this.y = 0;
      return;
    }
    const magnitude = Math.hypot(x, y);
    if (magnitude > 1) {
      this.x = x / magnitude;
      this.y = y / magnitude;
    } else {
      this.x = x;
      this.y = y;
    }
  }

  public queueInteract(): void {
    this.interactQueued = true;
  }

  public getMoveIntent(): MoveIntent {
    return { x: this.x, y: this.y };
  }

  public consumeInteract(): boolean {
    const queued = this.interactQueued;
    this.interactQueued = false;
    return queued;
  }

  public clear(): void {
    this.x = 0;
    this.y = 0;
    this.interactQueued = false;
  }
}

/**
 * 键盘与虚拟摇杆的统一聚合。TASK-015A：键盘非零输入优先，不与摇杆叠加成超速；
 * 键盘保持八方向单位向量，摇杆保留原始模拟幅度（径向死区与响应曲线在 PlayerMotionController）。
 * 交互为边沿触发，任意一路触发一次只消费一次。
 */
export class CompositePlayerInput implements PlayerInput {
  public constructor(
    public readonly keyboard: KeyboardInputState,
    public readonly joystick: JoystickInputState,
  ) {}

  public getMoveIntent(): MoveIntent {
    const keyboard = this.keyboard.getMoveIntent();
    if (keyboard.x !== 0 || keyboard.y !== 0) return { x: keyboard.x, y: keyboard.y };
    const joystick = this.joystick.getMoveIntent();
    return { x: joystick.x, y: joystick.y };
  }

  public consumeInteract(): boolean {
    const keyboardInteract = this.keyboard.consumeInteract();
    const joystickInteract = this.joystick.consumeInteract();
    return keyboardInteract || joystickInteract;
  }

  public clear(): void {
    this.keyboard.clear();
    this.joystick.clear();
  }
}
