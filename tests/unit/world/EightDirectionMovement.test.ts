import { describe, expect, it } from "vitest";
import { CompositePlayerInput, JoystickInputState, KeyboardInputState } from "../../../assets/scripts/application/world/PlayerInput";
import { createTestNavigation, createTestSession } from "../../fixtures/config/ProductionConfigFixture";
import { drivePlayer } from "../../fixtures/motion/PlayerMotionTestHelper";

describe("TASK-006B B01–B06 八方向统一输入与归一化移动", () => {
  it("B01/B02 键盘与摇杆斜向输入及八方向朝向", () => {
    const keyboard = new KeyboardInputState();
    keyboard.setPressed("right", "D", true);
    keyboard.setPressed("up", "W", true);
    const joystick = new JoystickInputState();
    joystick.setVector(0.6, -0.8);
    const composite = new CompositePlayerInput(keyboard, joystick);
    // TASK-015A：键盘非零优先（不再相加超速）；摇杆仅在键盘归零后保留模拟向量。
    expect(composite.getMoveIntent()).toEqual({ x: 1, y: 1 });
    joystick.setVector(-1, 0);
    expect(composite.getMoveIntent()).toEqual({ x: 1, y: 1 });
    keyboard.clear();
    expect(composite.getMoveIntent()).toEqual({ x: -1, y: 0 });
    expect(createTestNavigation()).toBeDefined();
  });
  it("B03 稳态直线与斜向速度均为192，斜向分量≈192/√2（TASK-015A：60Hz 子步 + 加速度）", () => {
    // 以极大加速度把本测试聚焦在“稳态速度/位移”旧契约；默认 1600/2400 手感另见 PlayerMotion.test.ts。
    const instant = { accelerationPxPerSecond2: 1_000_000, decelerationPxPerSecond2: 1_000_000, turnAccelerationPxPerSecond2: 1_000_000 };
    const straightNav = createTestNavigation(createTestSession(), { moveSpeedUnitsPerSecond: 192, motionTuning: instant });
    const start = straightNav.getLocationSnapshot().position;
    const straight = drivePlayer(straightNav, { x: 1, y: 0 }, 0.5);
    expect(straight.movedDistance).toBeGreaterThan(0);
    expect(straightNav.getLocationSnapshot().position.x - start.x).toBeCloseTo(96, 6);
    expect(straightNav.getPlayerMotionState().velocity.x).toBeCloseTo(192, 6);
    const diagNav = createTestNavigation(createTestSession(), { moveSpeedUnitsPerSecond: 192, motionTuning: instant });
    drivePlayer(diagNav, { x: 1, y: 1 }, 0.5);
    const dp = diagNav.getLocationSnapshot();
    expect(Math.hypot(dp.position.x - start.x, dp.position.y - start.y)).toBeCloseTo(96, 6);
    expect(dp.position.x - start.x).toBeCloseTo(96 / Math.SQRT2, 6);
    expect(dp.position.y - start.y).toBeCloseTo(96 / Math.SQRT2, 6);
    expect(dp.facing).toBe("up_right");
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
