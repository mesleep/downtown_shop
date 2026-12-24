import { describe, expect, it } from "vitest";
import {
  CHARACTER_MAX_ANIMATION_STEP_SECONDS,
  CHARACTER_TELEPORT_DISTANCE_PX,
  CharacterAnimationController,
} from "../../../assets/scripts/presentation/animation/CharacterAnimationController";
import { resolveWalkCycle } from "../../../assets/scripts/presentation/animation/WalkCycle";

const FIVE_ROWS = resolveWalkCycle(5);

function advance(controller: CharacterAnimationController, column: number, seconds: number, dt = 1 / 60, displacement = dt * 180): ReturnType<CharacterAnimationController["update"]> {
  let pose = controller.update(column, true, 0, 0);
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) pose = controller.update(column, true, dt, displacement);
  return pose;
}

describe("TASK-009E CharacterAnimationController", () => {
  it("TASK-009J：按实际位移循环 row1→row2→row3→row4；停步立即正确方向 idle row0", () => {
    const c = new CharacterAnimationController(FIVE_ROWS);
    const seen = new Set<number>();
    const start = c.update(0, true, 1 / 60, 3);
    expect(start).toMatchObject({ column: 0, row: 1, moving: true, animated: true });
    seen.add(start.row);
    for (let i = 0; i < 70; i += 1) {
      const p = c.update(0, true, 1 / 60, 3);
      seen.add(p.row);
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4]);
    // 停步（即使给了正 dt）立即 idle，并复位相位
    const stopped = c.update(3, false, 1 / 60, 0);
    expect(stopped).toMatchObject({ column: 3, row: 0, moving: false, animated: false, frameIndex: -1 });
    expect(c.isMoving).toBe(false);
    // 撞墙：按键仍按住但 moved=false + 正 dt，多次调用都 idle、不累积相位
    for (let i = 0; i < 30; i += 1) expect(c.update(2, false, 1 / 60, 0).row).toBe(0);
    // 重新起步：从 row1 开始（不过早跳到 phase 累积）
    const resumed = c.update(2, true, 1 / 60, 3);
    expect(resumed.row).toBe(1);
    expect(resumed.column).toBe(2);
  });
  it("移动中改变方向保留步态相位，只切换方向列，不闪回 row1", () => {
    const continuous = new CharacterAnimationController(FIVE_ROWS);
    const turning = new CharacterAnimationController(FIVE_ROWS);
    // 位移驱动：19×2px + 2px = 40px；40/64 圈×4帧=2.5 → frame2 row3（转向不重置相位）。
    advance(continuous, 0, 0.19, 0.01, 2);
    advance(turning, 0, 0.19, 0.01, 2);
    const pContinuous = continuous.update(0, true, 0.02, 2);
    const pTurn = turning.update(6, true, 0.02, 2);
    expect(pContinuous.row).toBe(3);
    expect(pTurn.row).toBe(pContinuous.row);
    expect(pTurn.column).toBe(6);
    expect(pTurn.frameIndex).toBe(pContinuous.frameIndex);
    // 反向/斜向列同样按 0..7 归一化
    expect(turning.update(9, true, 0.02, 2).column).toBe(1);
    expect(turning.update(-1, true, 0.02, 2).column).toBe(7);
  });
  it("暂停/无帧时间不推进；恢复不补算后台时间；异常 delta/传送回 idle", () => {
    const c = new CharacterAnimationController(FIVE_ROWS);
    advance(c, 0, 0.14, 0.01, 2); // phase 0.14s → row2
    const before = c.update(0, true, 0.01, 2);
    expect(before.row).toBe(2);
    // 暂停期间视图不调用/调用 dt=0：状态不动，不能借暂停跳过帧
    const frozen = c.update(0, false, 0, 0);
    expect(frozen.row).toBe(0);
    expect(frozen.moving).toBe(false);
    // 传送（位移 > 120px）即便带正 dt 也回 idle，不生成假步态
    const teleported = c.update(4, true, 0.016, CHARACTER_TELEPORT_DISTANCE_PX + 1);
    expect(teleported).toMatchObject({ column: 4, row: 0, moving: false });
    // 大帧间隔被钳制到 0.1s：不会因为后台 5 秒而一次跳完多帧/产生补算
    const resumed = c.update(0, true, 5, 2);
    expect(resumed.row).toBe(1); // 0.1s*8 = 0→frame0 still row1, not a catch-up jump
    expect(CHARACTER_MAX_ANIMATION_STEP_SECONDS).toBe(0.1);
    // dt 为负/NaN 时 idle，不崩溃
    expect(c.update(0, true, Number.NaN, 2).row).toBe(0);
    expect(c.update(0, true, -0.5, 2).row).toBe(0);
  });
  it("独立相位：同帧启动的两个顾客错开迈步；确定性可复现且不消耗随机", () => {
    const specA = resolveWalkCycle(5, 0);
    const specB = resolveWalkCycle(5, 0.25);
    const a = new CharacterAnimationController(specA);
    const b = new CharacterAnimationController(specB);
    a.update(0, true, 0.02, 2); b.update(0, true, 0.02, 2);
    expect(a.update(0, true, 0.02, 2).row).toBe(1);
    expect(b.update(0, true, 0.02, 2).row).toBe(3); // 0.25s offset → frame2 row3
    // 同一输入序列再次运行结果一致
    const a2 = new CharacterAnimationController(specA); const b2 = new CharacterAnimationController(specB);
    const run = (ctrl: CharacterAnimationController) => { ctrl.update(0, true, 0.02, 2); let row = 0; for (let i = 0; i < 40; i += 1) row = ctrl.update(0, true, 0.02, 2).row; return row; };
    expect([run(a), run(b)]).toEqual([run(a2), run(b2)]);
  });
});
