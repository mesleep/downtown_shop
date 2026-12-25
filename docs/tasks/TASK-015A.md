# TASK-015A — 模拟输入、固定子步与扫掠碰撞（P0）

状态：**IMPLEMENTED_PENDING_REVIEW（TASK-015H 修复后；用户 19:36 的移动反馈已由架构师定位、TASK-015H 修复，待用户试玩确认）**。2026-12-25 架构师 12:52 修订规格的实现记录如下。

## 目标
- 废除八方向瞬时位移/量化；键盘八方向归一化，摇杆保留 360° 模拟量与幅度。
- 固定 60Hz 子步、最大 6 子步/帧、帧 dt 上限 100ms；不做后台补算。
- 参数（`PlayerMotionTuning.ts`）：最大 192px/s、起步加速度 1600、停止减速度 2400、转向变化率 2400、静止阈值 2px/s、径向 deadzone 0.15 / start 0.17 / exit 0.13 / exponent 1.25。
- **swept AABB**：障碍按玩家 footprint 扩张 → 最早接触 t → 移除速度法线分量与剩余位移法线、保留切线 → 最多 3 次滑动；障碍按稳定 id 排序，不穿墙、不强制归一化滑动速度；四向撞角对称。

## 实现
- 新增 `assets/scripts/application/world/PlayerMotionTuning.ts`、`PlayerCollision.ts`、`PlayerMotionController.ts`。
- `WorldNavigation.movePlayer()` 返回完整诊断结果（velocity / targetVelocity / inputMagnitude / collisionNormal / substeps / movedX / movedY）；暂停/0时间/重定位/切场景清速度与累积；未放宽任何交互距离与碰撞体积。
- `PlayerInput.ts`：Composite 键盘非零优先于摇杆（不相加）；摇杆 `setVector` 保留模拟幅度；径向迟滞与响应指数在 motion 层计算。
- `CameraRig/CameraController` 分离后，`WorldNavigation` 仍只负责逻辑坐标/碰撞，不依赖引擎。

## 验收与证据
- `tests/unit/world/PlayerMotion.test.ts`（10 项）：输入迟滞/键盘优先/摇杆幅度、直线 192、斜向速度、起步≈120ms、松手≈80ms 且滑行≤10px、反向无跳变、死区、撞墙/斜墙滑动、撞角对称、30/60/120fps 位移一致、动态布局覆盖、切场景/暂停/失焦清零、确定性/不消费随机。
- `tests/unit/world/PlayerCollision.test.ts` 对应的扫描/滑动覆盖并入上述测试与既有 WorldNavigation 测试；旧帧时间测试按新物理更新（保留全部覆盖，不删测）。
- 全量 `vitest` **117 文件 / 828 项全过**；`tsc -p tsconfig.core.json --noEmit` 0。
- H5：`docs/evidence/UI-FOLLOWUP-6-2026-12-25-move-camera/h5/trace-015a-keyboard.json`、`trace-015a-reversal.json`：真实键盘 D 650ms→松手→A 560ms，最大速度 192、起步首帧 26.67→满速、松手滑行、反向无位置跳变；`animationFrame` 非空。实际录屏 `shots/015e-motion-after.gif`。
- **补录（015E 自动轮）**：git worktree `a9204fc` 旧运行态已重录，与 after 同输入时间线并排 `shots/015e-motion-before-after.gif`；H5 真实摇杆轻/半/满推与连续角、储物架贴墙滑动见 `joystick-015e.json`、`joystick-continuous-collision-015e.json`、`shots/015e-joystick-light-half-full.gif`（轻/半/满：23.6 / 87.4 / 192px/s；−15° 速度比 −0.2615；贴墙 blocked normal(1,0) 仅保留 vy=-47.89）。
- **剩余**：四方向撞角对称/窄通道仅单测覆盖（H5 未单录）；015F（重画步态，仅 A/B 后仍滑步/变形才做）P1 pending；015G（转角辅助等）P1 pending。
