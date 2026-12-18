import { EventKeyboard, Input, input } from "cc";
import {
  getKeyboardBinding,
  type KeyboardInputState,
} from "../../application/world/PlayerInput";

/**
 * 只把 Cocos 键盘事件映射为纯输入状态，不直接移动角色。
 */
export class KeyboardInput {
  public constructor(private readonly state: KeyboardInputState) {}

  public attach(): void {
    input.on(Input.EventType.KEY_DOWN, this.handleKeyDown, this);
    input.on(Input.EventType.KEY_UP, this.handleKeyUp, this);
  }

  public detach(): void {
    input.off(Input.EventType.KEY_DOWN, this.handleKeyDown, this);
    input.off(Input.EventType.KEY_UP, this.handleKeyUp, this);
  }

  public clear(): void {
    this.state.clear();
  }

  private handleKeyDown(event: EventKeyboard): void {
    const binding = getKeyboardBinding(event.keyCode);
    if (binding !== null) {
      this.state.setPressed(binding.action, binding.sourceId, true);
    }
  }

  private handleKeyUp(event: EventKeyboard): void {
    const binding = getKeyboardBinding(event.keyCode);
    if (binding !== null) {
      this.state.setPressed(binding.action, binding.sourceId, false);
    }
  }
}
