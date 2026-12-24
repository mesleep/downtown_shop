# UI-FOLLOWUP-2（2026-12-24 23:07 → 2026-12-25 00:20）用户反馈实机证据

用户 23:07 反馈：①人物移动还是有问题，要求录制视频/截图给 GPT 看；②顾客意图要可点击显示；③收银台进度“一跳一跳”，要更连续并继续找 GPT 对；④“我的事件生成器呢？”；⑤商店货架/装饰要可模块化自定义摆放并产生区域增益（参考 QQ 餐厅），先找 GPT-6.2 Sol 极高架构师下任务。

## 架构师 & 模型确认
- Chrome Codex 会话 `http://leopard-x.memofun.net/c/6b233650-3f30-83e8-b872-e69bb0128055`；模型菜单实测所选 `GPT-6.2 Sol ✓`、推理档 `极高`，输入栏显示 **“6.2 Sol 极高”**（非 Instant）。截图 `codex-model-selection-6.2-sol-extreme.png`。
- 请求：`architect-request-2320.md`（附 7 个录制 GIF/截图，逐帧数据摘录）；发送截图 `architect-request-sent.png`。
- 回复：`architect-reply-2330.md`（GPT-6.2 Sol 极高，思考 2m21s，逐项评审并下任务 **TASK-009J/K/L/M（P0）、TASK-011A–E、TASK-010D（P1）**；要求先做 009J→K→L→M，再做 011A/B/C）。
- 证据：`motion/` 是**修复前**录制的默认 coarse H5 动图/contact sheet/逐帧 trace（顾客拐角 83ms 完全静止；收银进度每 625ms 跳一次后约 0.3s 完全静止，81% busy 帧停滞）。

## 实现 & H5 实测（本轮）
### TASK-009J 顾客连续移动 & 位移驱动步态（P0，已实现）
- 新增纯表现层 `CustomerPresentationRouteBuffer`：从领域 journey 读取剩余路线 waypoint，按真实 dt 102.4px/s 连续消费；拐角立即接下一个 waypoint，不再等 625ms tick；仅出生/传送/大幅偏差 >140px snap；偏差 >72px 用 1.35× 短时 catch-up；暂停冻结；到终点停稳且不回头追逻辑点。领域 tick/碰撞/订单/存档零修改；`CustomerStoreSimulation` 仅加只读 `getRoute()`。
- 步态改位移驱动（`CharacterAnimationController`/`WalkCycle`/`CharacterSpriteRegistry`）：`walkCycles += displacement / walkCycleDistance`；`frame=resolveWalkPoseAtCycle`。玩家 64px/圈（192px/s≈12fps），顾客 56px/圈（102.4px/s≈7.3fps）；停步立即 idle 并复位；转向保留 phase 只换方向列；无位移/暂停不推进。
- **H5（默认 coarse，1280×720，60fps）**：`after/motion-artifacts/009j-customers-walk.gif`、`009j-player-walk-turn.gif`、两张 contact sheet；`after/traces/trace-A-customers.json`、`trace-B-player.json`。
  - 顾客 customer_000002（walking_to_browse）连续 3.48s：**0 个完全静止帧**（旧版拐角有 83ms 完全停止）；平均 102.4px/s；domain `targetIndex` 在 2.27s 变化期间/之后仍连续（拐角不等待）；leaving 顾客 98 帧持续移动无停止。
  - 玩家：左移 0.52s→立即右移 0.52s→停→下移 0.46s；192px/s 稳定（每帧 3.2px）；步态行切换中位 **83ms（≈12fps）**；左→右转向时 `(col2,row3)`→`(col6,row3)` **保留同一帧相位**，不闪回第一帧；停步立即 row0 idle。
- 单元：`tests/unit/animation/CustomerPresentationRouteBuffer.test.ts` 5 项（拐角连续/逻辑停留仍前进/暂停/追赶/新行程不拖旧队列/确定性）；动画/步态测试更新 +8 项。

### TASK-009K 顾客意图点击查看（P0，已实现）
- 纯模型 `CustomerIntentCard.ts`（8 状态文案、订单“想买/预计金额”、196/180×72–96 自适应定位/翻边/HUD 安全区 clamp）、`CustomerHitTarget.ts`（身体+头顶图标统一 48×114 热区，≥44×44；就近/字典序 tie-break）、Cocos 视图 `CustomerIntentView.ts`（INK 深青 + 金描边、24×24 图标、世界锚点跟随、首次一次性轻提示 3.2s、卡片在 Canvas 叠层；不暂停/不写状态/不存档）。
- Bootstrap：`Input.EventType.TOUCH_END` 统一处理鼠标/触摸（Cocos web 将左键模拟为 TOUCH_END，实测修复了同时监听 MOUSE_UP 导致“开卡即被关”）；点身体或图标开同一张卡；点同一顾客关闭；点另一顾客切换；点卡片本身保持；点空白/ESC 关闭；不触发场景/收银；打开经营/存档弹窗/切场景时自动收起；首次提示只显示一次；暂停时卡片位置冻结、提示计时不推进。
- **H5 实测**（`after/logs/test-009k.log`、`009k-*.png`）：
  - 08:47 两名顾客时提示“点击顾客查看当前意图”出现；点身体 → `selected=customer_000002, cardOpen=true, labels=["正在去逛逛","下一步：看看附近货架"]`；卡片随顾客移动（left 666.8→726.5）；模拟时间继续前进，玩家坐标不变，无弹窗。
  - 再点同一顾客 → 关闭；点头顶图标 → 打开（随后状态变 browsing，文案自动变“正在浏览商品/下一步：挑选想买的东西”）；点空白 → 关闭；ESC → 关闭。
  - 热区边界：`foot+23px` 开、`+25px` 关；头顶 `+107px` 开、`+109px` 关。
  - 两顾客分隔 220px 时点另一顾客切换：`afterFirst sel=customer_000001 labels=["购物完成","下一步：走出商店"]` → `afterSecond sel=customer_000002 labels=["正在去逛逛","下一步：看看附近货架"] open=true`。
  - 订单：customer_000003（walking_to_queue，辣条×3，¥3.00）卡片 196×96，labels `["正在去排队","下一步：前往收银队伍","想买：辣条 ×3","预计金额：¥3.00"]`（`009k-06-order-intent-card.png`）。

### TASK-009L 连续收银进度（P0，已实现）
- 只读 `GameSession.getAccumulatedMilliseconds()`（clock remainder，不改存档/领域）；新增 `PresentationClock.ts`（`resolveContinuousCheckoutProgress`）：`effectiveMinute=currentMinute+accumulatedMs/realMsPerMinute`，`continuous=clamp((effectiveMinute-startedAt)/(completesAt-startedAt),0,1)`；total≤0→1；无效→null 回退。
- `CheckoutProgressAnimation` 支持可选 `continuousProgress`：连续模式直接逐帧跟随（首帧/读档初始化到当前值，不重播），异常**落后**领域 >1% 才纠偏（合法领先一整个 tick 不纠偏）；旧调用不传仍保留原指数平滑兼容；暂停冻结；完成强制 1/金闪/保持 180ms/计数追踪全部保留；`CheckoutService`/存档未改。`GameBootstrap.syncCheckoutPresentation` 只读 `view + session clock + balance` 注入。
- **H5 实测**（该次 421 busy 帧、约 7.0s，active 568→580 12 分钟，¥3.00）：`after/traces/trace-C-progress.json`、`009l-*.png`、`009l-progress-curve-after.png`、`009l-progress-counter.gif`。
  - 显示来源 `continuous` 421/421；`max|displayed - 公式|=0`；命中金 ≥80% 首次在 0.8023；
  - 去重“同一逻辑时钟状态”后 369 个 busy 状态：**368/368 相邻帧严格增长，0 个停滞帧**；单帧最大增量 +0.0044（观察者跨过引擎更新的一帧；去重步长 +0.0023≈0.22%/帧）；没有旧版每 625ms 后约 0.30s 平台。说明：外部 rAF 采样有 52 帧早于引擎 update，读到重复 `(minute, acc)`，下一帧即补上；并非画面阶梯。
  - 完成：0.9999→busy false 同帧强制 1.0 金色 flash（峰值 0.99）→保持约 180ms（7.016→7.183s，10–11 帧）→收起；收款 +¥3.00（93720→钱包 +300），`CheckoutCashFeedbackView` 置位并在约 700ms 后清理；后续无重播。
  - 截图：teal 中段、金条、完成金闪+`+¥3.00`、峰值金币、清理后、最终 idle（`009l-01…07`）。

### TASK-009M 事件工坊可发现入口（P0，已实现）
- `tools/event-studio/` 原独立工具保留；新增 `tools/event-studio/serve.mjs`（零依赖静态服务器，`npm run event-studio`，127.0.0.1:7459）；README 顶部加入口说明。
- 纯 `EventStudioEntry.ts`：仅 H5（http/https+document）且非微信小游戏；loopback 域名默认显示；`?eventStudio=0/1` 可隐藏/显式开启；微信小游戏/非 H5 隐藏且永不打开 localhost。
- 开始菜单按钮“事件工坊”（`009m-start-menu-event-studio.png` 语义同 `009m-popup-blocked-fallback.png` 背景）；HUD“调试 ▾”面板内“事件工坊”（`009m-02-hud-debug-event-studio.png`）。
- 点击调用 `window.open(url,"_blank")`；被拦截返回 null/异常时显示 `EventStudioFallbackView`（地址 `http://127.0.0.1:7459/`、复制地址、关闭；`009m-popup-blocked-fallback.png`/`009m-fallback-copied.png`）。
- H5 实测：开始菜单点击 → `window.open` 收到 `http://127.0.0.1:7459/`；stub 拦截返回 null → fallback 出现，复制按钮调用 clipboard 写入该 URL 并提示“已复制地址…”；关闭生效；HUD 调试展开“事件工坊”可见，点击同样打开该 URL。
- Event Studio 独立测试 56/56 通过；服务 HTTP 200，标题“小城有间店 · 事件生成器 Event Studio”。（本轮只找回入口；TASK-010D 效果契约同步未做。）

### TASK-011A StoreLayout Core + 存档 v4（P0，已实现；011B/C/D/E 尚未做）
- 由 `layout-core` 子代理实现（00:15 完成）：16px 网格 `StoreLayout` 领域模型/目录/草稿/校验/默认布局镜像；`assets/resources/configs/default-store-layout.json`（3 默认货架 + 6 装饰目录 + 固定墙/入口/收银台/库存区）；`StoreLayoutService`（草稿 add/move/rotate/delete/undo/commit/cancel、回滚、诊断、placement 校验）；存档 **v4** 增加 `layout`（仅已提交布局），v3→v4 迁移默认布局/幂等/旧 v1/v2 链式升级/非法回退诊断；`GameRuntime.storeLayout`、保存/恢复/指纹排除/validator/fixtures 更新。
- 全量测试增加 4 个 layout 测试文件 +46 项（`tests/unit/layout/*` + `tests/integration/save/StoreLayoutV4*`）。
- **未做**：011B 装修模式 UI/拖拽、011C 动态导航/合法性、011D 装饰区域增益、011E 模块化美术/干净底图，以及 GameBootstrap/WorldView 实际消费 StoreLayout 呈现；当前游戏画面仍是既有烘焙场景/货架。架构师规划的后续任务与顺序见 `architect-reply-2330.md`。

## 本轮验证汇总（2026-12-25 00:17）
- `npx vitest run`：**102 文件 / 658 项全部通过**（较上轮 94/588 +8 文件 +70 项）。
- `npx tsc -p tsconfig.core.json --noEmit`：exit0。
- `npx vitest run --config vitest.config.ts tests/unit/config/contentFiles.test.ts`：3/3。
- `node --test tools/event-studio/tests/schema.test.js`：56/56。
- H5 默认 coarse 实机：009J/009K/009L/009M 上述证据；`errs=[]`（Chrome CDP exceptions 0）。
- 未做：微信小游戏真机、低端性能、011B/C/D/E、010D。
