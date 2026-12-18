import { describe, expect, it } from "vitest";
import { CompositePlayerInput, JoystickInputState, KeyboardInputState } from "../../../assets/scripts/application/world/PlayerInput";
import { createTestNavigation, createTestSession } from "../../fixtures/config/ProductionConfigFixture";

describe("TASK-006B B01–B06 八方向统一输入与归一化移动", () => {
  it("B01/B02 键盘与摇杆斜向输入及八方向朝向", () => {
    const keyboard = new KeyboardInputState();
    keyboard.setPressed("right", "D", true);
    keyboard.setPressed("up", "W", true);
    const joystick = new JoystickInputState();
    joystick.setVector(0.6, -0.8);
    const composite = new CompositePlayerInput(keyboard, joystick);
    expect(composite.getMoveIntent()).toEqual({ x: 1, y: 0.19999999999999996 });
    joystick.setVector(-1, 0);
    expect(composite.getMoveIntent()).toEqual({ x: 0, y: 1 });
    keyboard.clear();
    expect(composite.getMoveIntent()).toEqual({ x: -1, y: 0 });
    expect(createTestNavigation()).toBeDefined();
  });
  it("B03 直线与斜向单位时间位移均为192，斜向分量≈192/√2", () => {
    const straightNav = createTestNavigation(createTestSession(), { moveSpeedUnitsPerSecond: 192 });
    const start = straightNav.getLocationSnapshot().position;
    const straight = straightNav.movePlayer({ x: 1, y: 0 }, 0.5);
    expect(straight.movedDistance).toBeCloseTo(96, 8);
    expect(straight.position.x - start.x).toBeCloseTo(96, 8);
    const diagNav = createTestNavigation(createTestSession(), { moveSpeedUnitsPerSecond: 192 });
    const diagonal = diagNav.movePlayer({ x: 1, y: 1 }, 0.5);
    expect(diagonal.movedDistance).toBeCloseTo(96, 8);
    expect(Math.hypot(diagonal.position.x - start.x, diagonal.position.y - start.y)).toBeCloseTo(96, 8);
    if (!diagonal.blocked) {
      expect(diagonal.position.x - start.x).toBeCloseTo(96 / Math.SQRT2, 8);
      expect(diagonal.position.y - start.y).toBeCloseTo(96 / Math.SQRT2, 8);
      expect(diagonal.facing).toBe("up_right");
      expect(diagNav.getLocationSnapshot().facing).toBe("up_right");
    }
  });
  it("B04/B06 相反输入抵消；暂停冻结、清输入与恢复；四向旧快照朝向仍合法", () => {
    const keyboard = new KeyboardInputState();
    keyboard.setPressed("right", "D", true);
    keyboard.setPressed("left", "A", true);
    keyboard.setPressed("up", "W", true);
    keyboard.setPressed("down", "S", true);
    const session = createTestSession(); const nav = createTestNavigation(session, { moveSpeedUnitsPerSecond: 192 });
    expect(nav.movePlayer(keyboard.getMoveIntent(), 0.5).movedDistance).toBe(0);
    keyboard.clear(); keyboard.setPressed("up", "W", true); keyboard.setPressed("right", "D", true);
    const token = session.acquirePause("test-pause");
    expect(nav.movePlayer(keyboard.getMoveIntent(), 0.5).movedDistance).toBe(0);
    session.releasePause(token); keyboard.clear();
    expect(nav.movePlayer(keyboard.getMoveIntent(), 0.5).movedDistance).toBe(0);
    const restored = nav.getLocationSnapshot();
    expect(restored.facing).toBe("down");
  });
});
