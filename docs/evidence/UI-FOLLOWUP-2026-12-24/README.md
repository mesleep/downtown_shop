# 顾客/美术/收银反馈 2026-12-24 晚（待架构师规格）

用户反馈（原话）：“现在的顾客走路怎么是瞬移的，太奇怪了；美术的像素太精细了，像素点大一点；顾客的状态显示在顾客的头顶，不要用文字显示，用不同的美术资源显示。收银要能显示收银进度，可以用一个快速增长的条来显示，在收银台上面显示；收款的时候在金额那个地方要有收款的特效，能让玩家通过上面的ui知道挣钱了”。

- 当前 H5 实图：`01-customer-status-text-current.png`（1280×720；顾客“逛/离店”等文字在脚底，且与玩家“你”重叠；头顶无状态图标）。
- 顾客当前可见位移采样：`customer-walk-metrics.json` / `customer-walk-trace.txt`。逻辑顾客每游戏分钟跳 64px（625ms）；呈现层 `CustomerVisualGlide` exp 6/s easing，40ms 采样最大单步 ~12–16.6px（≈300–415px/s），每 tick 先冲约 60px 再慢/停 → 体感“冲一下/瞬移”；未出现 >140px snap。考虑改匀速 glide。
- 当前文字映射：`CustomerWorldView.STATUS_LABEL` 8 状态→5 文字（逛/选购/候账/排队/离店），marker 在脚底下方 y-24；需移到头顶并改不同美术图标。
- 当前像素规格：场景 960×704、角色 48×72（384×360→8×5）、商品图标 32×32、季节 patch 128×64、HUD 像素字体/UI；仍待架构师定“粗细/范围/是否重生成素材”。
- 收银进度数据：`CheckoutService.getView().progressBps`（0..10000，逐分钟计算）；当前无世界-space 进度条；`shop_checkout` 交互点 (755,85)。
- 收款数据：`CheckoutService.completedCount`/`getLastResult()?.revenueCents`（收款完成；HUD 资金 label 在 `ClockDebugView`，`资金 ¥x · 库存 n 件`）；尚未收款特效。
- 本目录待补：架构师任务规格/回复、实现后改前改后证据。


## 5. 后续结果（2026-12-24 22:47 更新）

- Codex 21:46 已确认拆 **TASK-009H（P0）** 与 **TASK-009I（P1）**，并重新生成/交付正式状态图标 sheet `customer-status-icons-192x24.png`（本目录归档；首次重试曾图片生成失败，约22:07成功）。规格与回复：[architect-reply-2026-12-24.md](architect-reply-2026-12-24.md)、[architect-reply-icon-sheet-full.txt](architect-reply-icon-sheet-full.txt)。
- 实现与 H5 验证完成：
  - **TASK-009H**：匀速 glide、8状态头顶24×24图标（无文字）、世界-space 收银进度条（收银台前沿 y=160）、HUD 金额处 +¥ 收款反馈（含 lastResult 接线修复）；真实成交/不重播/compact 布局验证。记录 [TASK-009H](../../tasks/TASK-009H.md)、[证据](../TASK-009H/README.md)。
  - **TASK-009I**：14张 2px 粗像素世界美术默认启用（`art/coarse/` + `PixelStyleRegistry`，`?pixelStyle=detailed` 可回退）；H5 同存档对比 coarse/detailed；原素材未覆盖。记录 [TASK-009I](../../tasks/TASK-009I.md)、[证据](../TASK-009I/README.md)。
- 最终自动化：94 文件 / 588 项通过；typecheck0；validate 3/3。未 push（无 GitHub 凭据）。
