# TASK-009J 顾客连续移动与步态同步（P0，架构师 23:30 任务）

- **来源/规格**：`docs/evidence/UI-FOLLOWUP-2-2026-12-24/architect-reply-2330.md`（GPT-6.2 Sol 极高；用户 23:07 反馈“人物移动还是有问题”要求录制实机给架构师看）。证据：`docs/evidence/UI-FOLLOWUP-2-2026-12-24/motion/`（60fps GIF/contact sheet/逐帧 trace）。
- **架构师结论**：不是硬瞬移，而是顾客抵达当前逻辑 waypoint 后要等下一个 625ms tick 新目标，拐角处约 83ms 完全静止；玩家位置稳定但固定 7.5fps 步态在 192px/s 下有轻微滑步。
- **实现要求**：
  - 保留领域 625ms tick，不改顾客决策/碰撞/订单/存档。
  - 新增表现层 route buffer（`CustomerPresentationRouteBuffer` 等纯 TS）：预取当前 route 或下一 waypoint；按真实 dt 连续消费路径，到 waypoint 立即切下一个；只有出生/传送/场景切换/大幅纠偏才 snap；暂停冻结；逻辑偏差大时短时 catch-up 不硬跳；不新增决策逻辑。
  - 步态改位移驱动：`phase += distanceMoved / walkCycleDistance; frame = floor(phase*4)%4`；tuning 初始 `player walkCycleDistance=64px`、`customer=56px`（玩家约12fps、顾客约7.3fps四帧循环）；停止立即 idle；无位移不推进 phase；转向保留 phase；不闪回第一帧。
  - 不重新生成角色/粗像素素材（半透明边不是主因）。
- **验收**：拐角不出现连续≥3帧静止；直线/拐角连续；停止后不迈步；无明显脚底滑行；领域/存档测试不变；H5 录制直行/拐角/停步/转向四段。
- **状态**：IMPLEMENTED（2026-12-24 23:32–23:43；H5 00:05 实测通过；证据 `docs/evidence/UI-FOLLOWUP-2-2026-12-24/README.md`）。
- **实现**：新增 `presentation/animation/CustomerPresentationRouteBuffer.ts`（route waypoint 连续消费/追赶/端点停稳/新行程重建）；`CharacterAnimationController` 改位移驱动 `walkCycles += displacement / walkCycleDistancePx`，`WalkCycle.resolveWalkPoseAtCycle`；`CharacterSpriteRegistry` 顾客 56px/圈、玩家/员工 64px/圈；`CustomerWorldView` 接 buffer + 只读 `CustomerStoreSimulation.getRoute()`；`WalkCycle` 旧时间采样保留兼容。
- **测试**：`CustomerPresentationRouteBuffer.test.ts` 5 项 + `CharacterAnimationController.test.ts` 更新 4 项；全量 102 文件/658 项绿。
- **H5（默认 coarse，60fps 逐帧）**：顾客 walking_to_browse 3.48s 连续 209 帧移动、0 完全静止帧、均速 102.4px/s；拐角/领域 targetIndex 变化不等待 tick；leaving 98 帧连续；玩家 192px/s、步态帧切换中位 83ms（≈12fps）、左→右转向保留 row3 相位（col2→col6）、停步立即 row0 idle。录制：`after/motion-artifacts/009j-*.gif/png`、`after/traces/trace-{A-customers,B-player}.json`。
