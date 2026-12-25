# TASK-015B — 实际位移驱动步态、朝向迟滞与表现（P0，依赖 015A）

状态：**NEEDS_REWORK（用户 19:36 反馈“人物移动还是有问题”，移动/步态验收未通过；见 [交接](../HANDOFF-2026-12-25-1936.md)）**。实现记录如下。

## 实现
- 现有 `CharacterAnimationController` 已是“位移/时间双驱动”，本任务确认其以**碰撞后实际位移**为唯一移动依据：`WorldView.updatePlayer` 使用最新位置差 `displacement` 与 `moved=displacement>0.01`，不读取输入/速度；步态 `phase += distance/64px`，4 帧走循环（192px/s ≈12fps）；完全撞墙/原地不再推进步态，停步立即 idle；转向仅换列、保留相位、不重置第 0 帧。
- 朝向由 `WorldNavigation` 实际移动向量量化为八方向，`PlayerMotionTuning.resolveFacingFromVector` 使用扇区边界约 8° 迟滞（约 30ms 稳定意图）：从 right 转到 up_right 需 >26.5°，回到 right 需 <22.5°（测试覆盖 25°/27°）。
- `getPlayerMotionDebugState()` 提供只读 trace（`animationState`: starting/walking/stopping/idle/blocked、`animationFrame`、`animationRow`、`animationMoving`、实际位移、碰撞法线、镜头中心等）；`WorldView.getPlayerAnimationDebugState()` 不写存档、不消费随机。
- 保持 `WorldView` 世界点击/门/顾客/收银进度均用原世界坐标与当前世界根偏移，不因动画/镜头改逻辑坐标。

## 验收
- 既有动画/移动测试 + `PlayerMotion.test.ts`（朝向迟滞、实际位移、停步归零、撞墙不踏步、帧率一致）；`trace-015a-keyboard.json` / `trace-015a-reversal.json` 含全部诊断字段与真实动画帧。
- 未引入弹跳/旋转/缩放等次级伪造动作；未做 015F 图集重画（按架构师：先看 A/B 后短片再决定）。
