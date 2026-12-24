# TASK-009H 顾客与收银表现层修复（P0；FIXED / H5 已验证；IMPLEMENTED_PENDING_REVIEW）

- **日期**：2026-12-24 21:40–22:47（Asia/Shanghai）。**状态**：代码/H5/自动化完成，待用户统一验收；本地已提交；**未 push**（本机无 GitHub 凭据，`could not read Username for 'https://github.com'`）。
- **来源**：用户 21:32 直接反馈（原文见证据 README）：“现在的顾客走路怎么是瞬移的…美术的像素太精细了…顾客状态显示在头顶、不要文字、用不同美术资源…收银显示快速增长进度条、在收银台上面…收款时在金额那个地方有收款特效，让玩家通过 UI 知道挣钱了。” 按既有流程 21:43 发 Codex 架构师请求+当前实机图；21:46 架构师确认拆 **TASK-009H（顾客与收银表现层修复，P0）** 与 **TASK-009I（粗像素美术变体，P1）**，并产出正式 192×24 状态图标 sheet；规格全文存 `docs/evidence/UI-FOLLOWUP-2026-12-24/architect-reply-2026-12-24.md`。
- **约束**：不改顾客/收银/经济领域规则与存档结构；表现层只读；`ShopUiController`、`CheckoutService`、`Save*` 未改；不消费 RNG；暂停冻结；1280×720 与 compact 不越界。

## 实现摘要

1. **顾客走路匀速连续（消除冲刺式“瞬移”）**
   - `presentation/animation/CustomerVisualGlide.ts`：移除指数 6/s chase；改为 `CUSTOMER_VISUAL_WALK_SPEED_PX_PER_SECOND = 102.4`（64px/625ms 逻辑步长÷实际分钟）的线性恒速移动；`step = min(speed*dt, jump)`，方向由剩余位移归一化；仍保留 >140px 出生/传送/场景重载 snap；dt=0 暂停冻结；大步长仍 clamp 0.1s；到达后停稳。
   - `CustomerWorldView` 仍以可见位移驱动 `CharacterAnimationController`（方向/行走帧/相位由实际位移决定）；未改进领域 tick/碰撞/订单。
2. **顾客状态：8 状态 8 枚头顶美术图标，彻底移除文字**
   - 正式图 `assets/resources/art/ui/customer_status_icons.png`（192×24、RGBA、8 列×1 行、24×24/格、Nearest；来自架构师最终交付，06:?? 归档）。
   - `PixelArtLibrary`：`getCustomerStatusIcon(cellIndex)` 精确切 24×24 格，越界/缺图返回 null。
   - 新增 `CustomerStatusIconView.ts`（纯状态机/时间函数：120ms 淡入 + 2px 上浮；同状态不重播；离店额外一次性 3px 右上漂移；暂停 dt=0 冻结；大 dt clamp 0.25s）与 `CustomerStatusMarker.ts`（Cocos 节点，24×24 Sprite + 1px 深青阴影；`CustomerLabel_<id>` 命名继续归 WorldDepthOrder 的 label 层、永远在角色之上；位置=脚底+86px（头顶上方约6px）；缺资源隐藏，不回退文字）。
   - `CustomerWorldView`：删除 `STATUS_LABEL`/`STATUS_COLOR`/LABEL_OUTLINE 与 Label 创建/刷新/脚底-24 定位；markers 改为 `CustomerStatusMarker`，随 glide 的 `step.x,step.y` 同步；增删/销毁清理。
   - **语义映射说明**：按正式图实际画面映射（0逛、1浏览、2去选购、3选购、4候账、5两人候队=queued、6门+出箭头=leaving、7小票+金币=walking_to_queue）；架构师文字顺序把5/6/7写作 walking_to_queue/queued/leaving，严格按位置会让排队显示门、离店显示小票，故按画面语义映射并记录。所有 8 状态各用唯一格。
3. **收银进度条（世界-space，收银台前沿顶部）**
   - 新增 `presentation/checkout/CheckoutProgressModel.ts`（纯模型/锚点/绘制参数）与 `CheckoutProgressView.ts`（Cocos Graphics 硬边矩形，挂 `WorldView.root`，名 `CheckoutProgressView` → WorldDepthOrder other 层，位于角色/标签之上）。
   - 只读 `CheckoutService.getView()` 的 busy/progressBps/completedCount；目标 `progressBps/10000`，18/s 指数平滑快速追赶；≥0.8 转金；空闲隐藏；busy→false 且 completedCount 增加时完成强制 100% 金色闪一次并保持 180ms；取消/中断只收起不播放完成闪金；暂停冻结；读档/重进以当前完成数 baseline 不重播。
   - 尺寸/色值：外框 124×16 深墨、内轨 112×10 `#173044`、薄荷青 `#42B99A`、金色 `#F1C96D`、闪光 `#FFF4CC`。锚点：柜台 obstacle 顶边中点下方20px = 世界 (755,160)；最终 H5 验证在员工名牌(y≈185)/员工脚底(y=210)下方、柜台前沿木条上，不压“店员·收银·在台”或“收银台”标签（初版 y=198 压字，已在 H5 截图发现并调整）。
   - 玩家收银与员工自动收银共用同一 CheckoutService.getView()/进度条。
4. **收款反馈（HUD 金额处一次性特效）**
   - 新增 `CheckoutPresentationTracker.ts`：以完成数高水位触发一次；条件=completedCount 增加 & busy=false & 未处理；baseline=进入场景/读档时当前完成数；不比较钱包余额（采购/费用会减）。
   - **接线修复**：`CheckoutServiceView` 按既有契约不含 `lastResult`；初版 tracker 从 view 读取导致自动反馈不触发（手动 play 正常）。改为 `observe(view, runtime.checkoutService.getLastResult())`，并加回归测试。
   - 新增 `CashFeedbackModel.ts`（纯时间线）与 `CheckoutCashFeedbackView.ts`（Cocos 表现，挂 DebugHud；锚点由 `ClockDebugView.getCashFeedbackAnchors()` 提供）：金色彩字 `+¥{revenueCents}`（`formatCashFeedbackAmount`），26px/4px 深青描边；700ms 上浮28px并淡出（350ms前不透明）；起点在资金标签下方58px（不覆盖“资金 ¥…”文字）；金额标签 140ms 轻弹 1→1.12→1；资金图标 220ms 金色光晕（最大1.25×，setSiblingIndex(1) 放在 HUD 文字/图标之后只做光晕不盖字）；4 枚 icon_money 金币从文字下方更低10px处确定性飞升（固定图案，无 RNG），金额文字最后创建位于最上层不被金币压字；暂停 dt=0 冻结；结束销毁所有节点并恢复标签 scale=1；同一成交仅一次。
   - `GameBootstrap`：initializeScene 建立 progress/tracker/cash view；`syncCheckoutPresentation` 每帧同步（未暂停时 observe）；暂停分支 dt=0；onDestroy 清理。`ClockDebugView` 暴露金额/资金图标本地锚点与 labelNode。

## 文件

- 新增：`assets/scripts/presentation/customer/CustomerStatusIconView.ts`、`CustomerStatusMarker.ts`；`presentation/checkout/CheckoutProgressModel.ts`、`CheckoutProgressView.ts`、`CheckoutPresentationTracker.ts`、`CashFeedbackModel.ts`、`CheckoutCashFeedbackView.ts`；`assets/resources/art/ui/customer_status_icons.png`（+meta）。
- 修改：`presentation/animation/CustomerVisualGlide.ts`；`presentation/customer/CustomerWorldView.ts`；`presentation/art/PixelArtLibrary.ts`；`presentation/debug/ClockDebugView.ts`；`bootstrap/GameBootstrap.ts`（含 TASK-008E-FOLLOWUP 既有接线保留）。
- 测试：新增 `tests/unit/customer/CustomerStatusIconView.test.ts`、`tests/unit/checkout/{CheckoutProgressModel,CheckoutPresentationTracker,CashFeedbackModel}.test.ts`、`tests/integration/art/Task009HArtWiring.test.ts`；扩展 `tests/unit/animation/CustomerVisualGlide.test.ts`；更新 `tests/integration/art/Task009FArtWiring.test.ts`（顾客 markers/商品缓存）。
- 证据：`docs/evidence/TASK-009H/`（README、改前文字图/指标、改后头顶图标/匀速日志、进度条金色 bar 图、收款 peak 图+状态、compact 图+日志、读档不重播日志）。

## 验证结果

- `npx vitest run`：**94 文件 / 588 项通过**；`npm run typecheck:core` exit0；`npm run validate:content` 3/3。
- H5 1280×720：真实员工收银（540→552 分钟、¥1.00）全链路；进度条 pose gold at (755,160)、完成 flash；成交后真实反馈触发且 1s 清理、无二次播放；读档/继续不重播；`Runtime.exceptionThrown`=0；无“保存失败”。
- 顾客：40ms 采样最大步长 5.26–5.31px（旧 12–16.6px）；无冲刺停顿；场景标签已无“逛/选购/候账/排队/离店”；每名活跃顾客有对应 marker。
- compact：Emulation 1400×600+reload 得可见 1280×559，手动 `play(1250)` 验证 `+¥12.50` 位于 y=203.9（HUD 下方、无越界/裁切）且自动清理；未在 compact 重新等真实成交。
- 未验证：微信真机/构建；低端机帧率；状态图标 5/6/7 若需严格按架构师文字顺序需替换 sheet。

## 风险/待确认

- 状态图标 5/6/7 语义映射与生成时文字顺序不一致（按画面语义纠正）；建议架构师/用户看图确认，如否可重生成 sheet。
- 进度条锚点从 y=198 调到 y=160 是为避开员工名牌/通道（实测压字）；如希望悬在角色头顶上方可再调，但会远离“收银台上面”的视觉关联。
- compact 下收款文字会叠在货架区上方（HUD 层内、有描边，可读）；若要求完全避让地图元素需另加占位/上移。
- 本轮任务只改表现层；领域/存档测试保持通过；TASK-009I 粗像素另见 `TASK-009I.md`。
