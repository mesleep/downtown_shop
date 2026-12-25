import { describe, expect, it } from "vitest";
import {
  CompositePlayerInput,
  JoystickInputState,
  KeyboardInputState,
  getKeyboardBinding,
  resolveMoveDirection,
} from "../../../assets/scripts/application/world/PlayerInput";

function bindKey(keyboard: KeyboardInputState, keyCode: number, pressed: boolean): void {
  const binding = getKeyboardBinding(keyCode);
  expect(binding, `keyCode ${keyCode}`).not.toBeNull();
  if (binding !== null) {
    keyboard.setPressed(binding.action, binding.sourceId, pressed);
  }
}

describe("TASK-003 输入抽象与四方向规则", () => {
  it("M01 W/↑、S/↓、A/←、D/→、E 映射到统一输入动作", () => {
    const expected: Array<[number, string]> = [
      [87, "up"], [38, "up"], [83, "down"], [40, "down"],
      [65, "left"], [37, "left"], [68, "right"], [39, "right"], [69, "interact"],
    ];
    for (const [keyCode, action] of expected) {
      expect(getKeyboardBinding(keyCode)?.action).toBe(action);
    }
    expect(getKeyboardBinding(81)).toBeNull();

    const keyboard = new KeyboardInputState();
    bindKey(keyboard, 87, true);
    expect(keyboard.getMoveIntent()).toEqual({ x: 0, y: 1 });
    bindKey(keyboard, 87, false);
    bindKey(keyboard, 83, true);
    expect(keyboard.getMoveIntent()).toEqual({ x: 0, y: -1 });
    bindKey(keyboard, 83, false);
    bindKey(keyboard, 65, true);
    expect(keyboard.getMoveIntent()).toEqual({ x: -1, y: 0 });
    bindKey(keyboard, 65, false);
    bindKey(keyboard, 39, true);
    expect(keyboard.getMoveIntent()).toEqual({ x: 1, y: 0 });
  });

  it("M02 同轴反向输入抵消；双轴同时输入形成斜向且结果确定", () => {
    const keyboard = new KeyboardInputState();
    bindKey(keyboard, 65, true);
    bindKey(keyboard, 68, true);
    bindKey(keyboard, 87, true);
    bindKey(keyboard, 83, true);
    expect(keyboard.getMoveIntent()).toEqual({ x: 0, y: 0 });
    expect(resolveMoveDirection(keyboard.getMoveIntent())).toBeNull();

    const crossAxis = new KeyboardInputState();
    bindKey(crossAxis, 87, true);
    bindKey(crossAxis, 68, true);
    expect(crossAxis.getMoveIntent()).toEqual({ x: 1, y: 1 });
    expect(resolveMoveDirection(crossAxis.getMoveIntent())).toBe("up_right");
    expect(resolveMoveDirection({ x: -0.5, y: 0.5 })).toBe("up_left");
    expect(resolveMoveDirection({ x: 0.2, y: -0.8 })).toBe("down_right");
    expect(resolveMoveDirection({ x: Number.NaN, y: 1 })).toBeNull();

    const multiBinding = new KeyboardInputState();
    bindKey(multiBinding, 87, true);
    bindKey(multiBinding, 38, true);
    bindKey(multiBinding, 87, false);
    expect(multiBinding.getMoveIntent()).toEqual({ x: 0, y: 1 });
  });

  it("M03 松开输入立即停止；交互是边沿触发且只消费一次", () => {
    const keyboard = new KeyboardInputState();
    bindKey(keyboard, 68, true);
    expect(resolveMoveDirection(keyboard.getMoveIntent())).toBe("right");
    bindKey(keyboard, 68, false);
    expect(keyboard.getMoveIntent()).toEqual({ x: 0, y: 0 });
    expect(resolveMoveDirection(keyboard.getMoveIntent())).toBeNull();

    bindKey(keyboard, 69, true);
    expect(keyboard.consumeInteract()).toBe(true);
    expect(keyboard.consumeInteract()).toBe(false);
    bindKey(keyboard, 69, true);
    expect(keyboard.consumeInteract()).toBe(false);
    bindKey(keyboard, 69, false);
    bindKey(keyboard, 69, true);
    expect(keyboard.consumeInteract()).toBe(true);
    keyboard.clear();
    expect(keyboard.getMoveIntent()).toEqual({ x: 0, y: 0 });
    expect(keyboard.consumeInteract()).toBe(false);
  });

  it("虚拟摇杆向量归一化并按主轴转换；Composite 统一聚合键盘/摇杆/交互", () => {
    const joystick = new JoystickInputState();
    joystick.setVector(2, 0);
    expect(joystick.getMoveIntent()).toEqual({ x: 1, y: 0 });
    expect(resolveMoveDirection(joystick.getMoveIntent())).toBe("right");
    joystick.setVector(0.2, 0.8);
    expect(resolveMoveDirection(joystick.getMoveIntent())).toBe("up_right");
    joystick.setVector(0.5, 0.5);
    expect(resolveMoveDirection(joystick.getMoveIntent())).toBe("up_right");
    joystick.setVector(0, 0);
    expect(resolveMoveDirection(joystick.getMoveIntent())).toBeNull();
    joystick.queueInteract();
    expect(joystick.consumeInteract()).toBe(true);
    expect(joystick.consumeInteract()).toBe(false);
    joystick.setVector(1, 0);
    joystick.clear();
    expect(joystick.getMoveIntent()).toEqual({ x: 0, y: 0 });

    const keyboard = new KeyboardInputState();
    bindKey(keyboard, 68, true);
    bindKey(keyboard, 69, true);
    joystick.setVector(0, 1);
    joystick.queueInteract();
    const composite = new CompositePlayerInput(keyboard, joystick);
    // TASK-015A：键盘非零优先；不再 keyboard+joystick 相加（旧契约已废弃）
    expect(composite.getMoveIntent()).toEqual({ x: 1, y: 0 });
    expect(resolveMoveDirection(composite.getMoveIntent())).toBe("right");
    expect(composite.consumeInteract()).toBe(true);
    expect(composite.consumeInteract()).toBe(false);
    composite.clear();
    expect(composite.getMoveIntent()).toEqual({ x: 0, y: 0 });
  });
});
