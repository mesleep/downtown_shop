# TASK-009L 连续收银进度（P0，架构师 23:30 任务）

- **来源/规格**：`docs/evidence/UI-FOLLOWUP-2-2026-12-24/architect-reply-2330.md`；用户 23:07“收银台的进度现在是一跳一跳的，能不能让他更连续，继续找gpt对”。
- **根因**：表现目标 `progressBps/10000` 每 625ms tick 才跳 +0.0833；轨迹显示每个 tick 约12帧(0.20s)快追后18–19帧(0.30s)完全静止（81% busy 帧停滞）。
- **方案**：不改 CheckoutService/存档；表现层真实帧时间连续进度：`effectiveMinute = currentMinute + fractionalMilliseconds / realMillisecondsPerGameMinute; continuous = clamp((effectiveMinute - startedAtMinute)/(completesAtMinute - startedAtMinute),0,1)`（或只读 `PresentationClock.getFractionalGameMinute()`）；暂停不推进；总时长≤0直接完成；完成帧强制1；读档进入已有收银初始化当前进度不重播；以领域进度异常时纠偏但不再阶梯；保持金≥80%、完成满条180ms、玩家/员工共用。
- **验收**：逐帧连续增长；不再有~0.3s停滞平台；相邻帧不得长时间为0；112px宽允许2–4帧增1px；现有完成/取消/暂停/读档/跨场景测试保持。
- **状态**：IMPLEMENTED（2026-12-24 23:50–00:08；H5 00:10–00:13 实测通过）。
- **实现**：`GameSession.getAccumulatedMilliseconds()` 只读；新增 `presentation/checkout/PresentationClock.ts`（`resolveContinuousCheckoutProgress` + `PresentationClock`）；`CheckoutProgressInput.continuousProgress`/`progressSource`；连续模式直接逐帧跟随（读档首帧初始化；异常落后领域 >1% 才纠偏；合法领先一整个 tick 不纠偏）；`CheckoutProgressView.sync` 增加可选连续参数；`GameBootstrap.syncCheckoutPresentation` 只读注入。CheckoutService/存档未改；旧调用无 continuous 保留指数兼容。首次实现错误地把领先 >0.05 当异常纠偏，H5 发现 179/445 帧回退领域阶梯；已改为只纠偏落后 >0.01，并加回归测试。
- **测试**：`tests/unit/checkout/PresentationClock.test.ts` 7 项 + 更新。
- **H5**：busy 421 帧全 `continuous`，`max|displayed-公式|=0`；去重观察者重复状态后 369 个 busy 状态 **368/368 严格增长、0 停滞**、单帧最大 +0.0023（去重后）；金条首次 0.8023；完成 0.9999→1.0+金色满条闪 180ms（~7.016–7.183s）→收起；+¥3.00 收款反馈成功且 700ms 清理；无重播。证据 `after/009l-*.png`、`after/motion-artifacts/009l-*`、`after/traces/trace-C-progress.json`。
