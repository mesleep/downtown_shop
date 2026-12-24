# TASK-009H 证据：顾客匀速行走 / 头顶状态图标 / 收银进度条 / 收款反馈

- 任务：[docs/tasks/TASK-009H.md](../../tasks/TASK-009H.md)；架构师请求：[architect-request-2026-12-24.md](../UI-FOLLOWUP-2026-12-24/architect-request-2026-12-24.md)；回复：[architect-reply-2026-12-24.md](../UI-FOLLOWUP-2026-12-24/architect-reply-2026-12-24.md)、[architect-reply-icon-sheet-full.txt](../UI-FOLLOWUP-2026-12-24/architect-reply-icon-sheet-full.txt)。
- 环境：2026-12-24 21:40–22:47，Creator 3.8.8 Preview `127.0.0.1:7456`（多次重启重编译），headless Chrome CDP 9223，1280×720；compact 以 Emulation 1400×600 + reload 得到可见尺寸 1280×559。
- 用户原话：“现在的顾客走路怎么是瞬移的，太奇怪了；美术的像素太精细了，像素点大一点；顾客的状态显示在顾客的头顶，不要用文字显示，用不同的美术资源显示。收银要能显示收银进度，可以用一个快速增长的条来显示，在收银台上面显示；收款的时候在金额那个地方要有收款的特效，能让玩家通过上面的ui知道挣钱了。”

## 1. 改前（21:36 当前 H5）

- `01-before-status-text-at-feet.png`：两名顾客“逛/离店”文字在脚底，与玩家“你”重叠；无头顶图标。
- 走路：`CustomerVisualGlide` 指数 6/s 追 64px/625ms 逻辑跳变；`before-exp-glide-node-trace.txt`（40ms 采样）最大单步 16.6/21.6px（≈415–540px/s），每 tick 先冲约 60px 再停。

## 2. 改后证据（全部最终构建）

### 顾客行走 & 头顶图标
- `after-smooth-glide-icons-log.txt`：修复后同一 40ms 采样最大单步 **5.26–5.31px**（原 12–16.6px）；持续移动无“冲一下停一下”；连续 3.2s 采样 `moves 23/24、74/80`。
- `before-after-walk-metrics.json`：前后指标与运行状态；`labelsForbidden: []`、`labelsWithStatus: false`，场景内已无“逛/选购/候账/排队/离店”文字标签。
- `02-after-overhead-icons-and-smooth-walk.png`、`03-after-browsing-icon.png`：24×24 美术状态图标在顾客头顶（脚底 +86px；图标底距角色顶约 6px 留白），无气泡底/文字；淡入 120ms、上浮 2px；离店图标额外 3px 右上轻移。
- 语义映射（按正式图实际画面核对）：`walking_to_browse=0, browsing=1, walking_to_shelf=2, selecting=3, waiting_for_queue=4, queued=5(两人候队), leaving=6(门+出箭头), walking_to_queue=7(小票+金币)`；架构师文字顺序把 5/6/7 写作 walking_to_queue/queued/leaving，若按位置硬套会让“排队”显示门、“离店”显示小票，故按画面语义映射并在任务文档记录。
- 正式图：`docs/evidence/UI-FOLLOWUP-2026-12-24/customer-status-icons-192x24.png`（192×24、RGBA、8 格 24×24、透明底、8 格互异；下载自 Codex 附件后复制到 `assets/resources/art/ui/customer_status_icons.png`）。
- 粗像素/回退截图：`04-coarse-customers-icons.png`、`05-detailed-fallback-customers-icons.png`。

### 收银进度条（世界-space，收银台前沿顶部）
- 最终锚点 **世界 (755,160)**：收银台 obstacle 顶边中点下方 20px（柜台前沿木条处）；条 124×16、内轨 112×10、深墨外框/轨道 `#173044`、填充 `#42B99A`，≥80% 转金 `#F1C96D`，完成强制 100% 金色 flash 并保持 180ms 后收起。
- 初版锚点 y=198 在 H5 截图（旧 03 文件已覆盖）中压到“店员·收银·在台”文字，改为 y=160 后位于员工名牌与柜台彩色面板之间，不压字/不压头。
- `06-checkout-progress-gold-world-bar.png`：员工收银（`employee_young_clerk`，顾客 `customer_000001`，total=¥1.00，540→552 分钟）进行到 550 分钟时冻结截图：node active、位置 (755,160)、`pose.progress=0.808`、`gold=true`；玩家收银共用同一 CheckoutService.getView() 与组件。
- 脚本实测：`progressCapture` / `progressState` 在 `checkout-progress-cash-feedback-log.txt`；空闲隐藏、取消/中断只收起不闪金、暂停冻结、读档/切场景 baseline 不重播、完成后隐藏，均见单元测试。

### 收款反馈（HUD 金额处一次性）
- 触发：`CheckoutPresentationTracker` 观察 `CheckoutServiceView.completedCount` 增加且 `busy=false`，取 `checkoutService.getLastResult().revenueCents`；**不使用钱包差**，以进入场景/读档时 `completedCount` 为 baseline。
- 实现：`+¥1.00`（26px 金色、4px 深青描边、从资金金额下方 58px 起）在 700ms 内上浮 28px 并淡出；金额标签 140ms 轻弹至 1.12×；金额图标 220ms 金色光晕（小尺寸 1.25×，置于 HUD 文字/图标之后）；4 枚 `icon_money` 金币从文字下方更低 10px 处确定性飞升；文字最后绘制，金币不压字。
- `07-cash-feedback-peak-plus-yuan-coins-glow.png`：真实员工成交（completed 0→1、wallet 93,540→93,640、completedCount=1、HUD 资金 ¥936.40、库存 75）后 84ms 冻结帧：`playing=true`、elapsed=0.084、`+¥1.00`、金币 4 枚、光晕 1.19×、标签 scale=1.114、进度条金色 flash=0.995；90ms 后截图可见清晰 +¥1.00 与金币；1s 后 `playing=false`、effect nodes=0、labelScale=1、progress inactive、无额外 ++；再等待 700ms 仍无重播。
- 修复过程中发现并修复的真实接线缺陷：`CheckoutServiceView` 按既有契约**不含 `lastResult`**，初版 tracker 从 view 读取导致自动收款反馈永不触发（手动 play 正常）；改为显式传 `runtime.checkoutService.getLastResult()` 并加回归测试；之后真实成交反馈触发/清理成功。
- 读档不重播：`reload-no-replay-log.txt`（当时页面处于 `?pixelStyle=detailed` 回退）：继续游戏后 `viewCompleted=3 / tracker=3 / playing=false / nodes=0 / progressActive=false / plus=[]`，1.8s 后仍相同。
- compact 1280×559：`08-compact-1280x559-cash-feedback.png`（Emulation 1400×600 + reload → 可见 1280×559）手动 `play(1250)` 布局验证：`amount.y=251.5`、`+¥12.50` 中心 y=203.9、标签轻弹 1.094、无越界/裁切，700ms 后清理；该帧为 `detailed` 回退风格，仅验证 HUD/FX 布局。
- 已知小限制：1280×559 下特效文字会叠在货架区/“零食货架”标题上方（HUD 下方空间较紧），但有深色描边且位于 HUD 层；未做微信真机。

## 3. 自动化

- `npx vitest run`：**94 文件 / 588 项全过**；`npm run typecheck:core` exit0；`npm run validate:content` 3/3。
- 新增/更新测试：`CustomerVisualGlide.test.ts`(+3 匀速/无冲刺回归，共7)；`CustomerStatusIconView.test.ts`(6)；`CheckoutProgressModel.test.ts`(7)；`CheckoutPresentationTracker.test.ts`(5，含 lastResult 接线回归)；`CashFeedbackModel.test.ts`(4)；`Task009HArtWiring.test.ts`(7)；更新 `Task009FArtWiring.test.ts` 顾客名牌/商品缓存断言。

## 4. 未验证 / 边界

- 微信真机/构建未测；H5 1280×720 真实成交全链路已验证；compact 验证的是 HUD/收款特效布局（手动 play），未在 1280×559 重新等待一笔真实成交。
- 顾客行走可见位移为60fps附近的测试采样；未在低端真机测帧率。
- 未改顾客/收银/经济/订单/库存/定价/存档 schema；全部改动为 presentation + GameBootstrap 接线 + 测试/文档；`ShopUiController`、`CheckoutService` 未改。
- 状态图标权威来源是架构师生成/切好的正式 sheet；语义映射偏差已如实记录，如需严格按其文字顺序可重生成 5–7 格后替换 PNG。
