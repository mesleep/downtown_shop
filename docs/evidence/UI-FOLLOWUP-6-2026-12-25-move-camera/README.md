# UI-FOLLOWUP-6 — 移动/镜头/营业状态与非暂停装修（2026-12-25）

## 来源
- 用户原话（12:16，原封不动留档）：[architect-request-1216.md](architect-request-1216.md)（含“为什么主角的移动这么奇怪，还没有 NPC 的移动自然？…进入店面的装修…不要暂停整个游戏的时间…可以关店之后才可以装修…给我一个可以挪动界面的一个方法…着重改善人物的移动问题…”）。
- 请求已实际发送给架构师（ChatGPT，**6.2 Sol 极高**）；模型/页面截图：[architect-request-composed.png](architect-request-composed.png)、[architect-request-sent.png](architect-request-sent.png)、[architect-reply-final.png](architect-reply-final.png)、[architect-reply-streaming-start.png](architect-reply-streaming-start.png)。
- 架构师 12:52 回复原文：[architect-reply-1252.md](architect-reply-1252.md)（约 1.72 万字）；易读压缩：[architect-reply-1252-condensed.txt](architect-reply-1252-condensed.txt)（1023 行，含全部参数/验收）；整页文本副本 `architect-page-copy.txt`。
- 架构师拆分：**TASK-015A/B → 015C → 015D → 015E**；015F（步态图集重制，P1）、015G（转角辅助/缩放/微信真机，P1）。不换引擎/不接物理引擎/不重写 NPC/不做网格寻路/不 sprint/不新增场景/不放宽门与货架交互距离/不 push。

## 本轮实现（本地提交，见 git log）
- **015A**：固定 60Hz 子步（≤6/帧，dt≤100ms）、加速度 1600/减速度 2400/转向 2400、最大 192、径向模拟输入（deadzone/迟滞/exponent）、swept AABB + 法线移除 + 最多 3 次滑动 + 稳定 id 排序；`PlayerMotionTuning/PlayerCollision/PlayerMotionController` 新模块；`WorldNavigation.movePlayer` 返回完整诊断。详见 [TASK-015A](../../tasks/TASK-015A.md)。
- **015B**：实际位移驱动步态（64px/循环、4 帧、停步归零、撞墙不踏步、转向保相位）；8 方向朝向约 8° 迟滞；`getPlayerMotionDebugState` trace 字段；只读、不入存档。详见 [TASK-015B](../../tasks/TASK-015B.md)。
- **015C**：`CameraRig` follow/free/layout；死区 96×64 + 80ms 半衰期；空白拖拽 8px 阈值（点击/拖拽二选一）；IJKL 480px/s、F 回主角；小图 free ±96px、layout 96px 余量（小店按视口差追加）；玩家移动自动恢复 follow；编辑器「移动视角 / 视角 ✓」手形工具；镜头不入存档。详见 [TASK-015C](../../tasks/TASK-015C.md)。
- **015D**：`ShopOperationService` open/closing/closed；打烊停新客/新咨询，无订单顾客走 leaving（`store_closing`），预留/订单/收银继续；全部排空才 closed；**删除 `store-exterior-editor` 暂停令牌**，`interactionMode` 屏蔽玩家/门/交互而世界时间/顾客/员工/收银/财务照常；HUD 营业入口 + 「营业管理」模态 + OPEN 装修二选一；**存档 v6**（`shopOperation`，layout 仍 v2，v1–v5 补 open，closed 未排空拒绝读取）。详见 [TASK-015D](../../tasks/TASK-015D.md)。
- **015E**：见 [TASK-015E](../../tasks/TASK-015E.md)；下文为本轮实机证据与缺口。

## 自动化检查（2026-12-25）
- `npx vitest run`：**117 文件 / 828 项全过**（新增 `PlayerMotion.test.ts` 10、`CameraRig.test.ts` 5、`ShopOperationNonPaused.test.ts` 4；旧测试按新规格更新，未删覆盖）。
- `npx tsc -p tsconfig.core.json --noEmit`：0。
- `npm run validate:content`：3/3（见 `h5/validation-content.log` 若存在）。
- 存档版本：**v6 / layout v2**；v1–v5 统一校验/迁移；旧 fixture 原始 v1 仍保持 v1。

## H5 实机（Creator 3.8.8 预览 + headless Chrome CDP，1280×720）
脚本在 `h5/`，全部可复跑（需 Creator 7456 预览与 CDP 端口；本次端口 9344/9366/9388）：
- `run-motion-camera.mjs` → `trace-015a-initial.json`、`trace-015a-keyboard.json`、`trace-015a-reversal.json`、`camera-015c-keyboard-drag.json`。最大速度 192；起步首帧 0.444px/26.67px/s；动画 `frame 0 / row 1 / moving=true`；松手减速至 0 回 idle；D 650ms→A 560ms 反向无跳变。镜头 follow→free→IJKL→F：中心 (480,352)→(384,388)→(512.0,388)→(480,352)。截图 `shots/015a-*`、`015c-*`。
- `run-screencast.mjs` → `screencast-motion.json` + `screencast-frames/`（153 原始帧）；合成 `shots/015e-motion-after.gif`（77 帧、3.24s、640px）。同一轮验证 OPEN 点「店面」→「营业管理」明确显示「打烊后装修 / 继续营业」→点继续后 `paused:false`（`shots/015d-13-open-edit-choice.png`）。
- `run-operation.mjs` → `operation-015d.json`、`shots/015d-01..12`：真实等待顾客 16s→营业管理→打烊后装修→真实等待 5.5s（顾客离店）→自动进入装修（`state:closed, paused:false, pauseReasons:0`）→**编辑器打开真实等待 6.0s = 10 游戏分钟**（HUD 08:41→08:51；closed 不变；`paused:false`）→切店内→点「移动视角」→空白拖动镜头 center 480,336.5→360,356.5、玩家位置不变、hand=true→Esc 取消→closed+gameplay→HUD「开门营业」→open→等新客 11s→打烊（仅停止营业）→立即取消打烊→open（顾客 000002 保留 leaving）。
- `run-checkout-loop.mjs` → `checkout-015e.json`、`shots/015e-01-stocked.png`、`015e-02-after-first-served.png`：通过 `ShopUiController` 真实采购+补货入口（10 商品×10 件，货架库存 100）→真实等待员工自动收银：`served 0→1`、wallet 100000→86250、active checkout 存在。
- `run-checkout-closing.mjs` → `closing-inflight-015e.json`、`shots/015e-03-closed-after-inflight.png`：在途 `reserved` 订单（customer_000007）下打烊：订单保留→员工继续服务→`served 2→3`、`completedCount 2→3`、订单 completed、wallet 86700→87150、arrivals 8 不变、paused 恒 false；真实等待 21s 排空后 `closed`；`leftByReason.store_closing=1`。
- `run-compact-559.mjs` → `compact-559-015e.json`、`shots/015e-04-559-open.png`、`015e-05-559-menu.png`、`015e-06-559-editor.png`、`015e-07-559-hand.png`：**1280×559**（实际可视 1280×521）下 HUD/营业管理/打烊后编辑/店面面板 `panelRect {x:898,y:8,w:372,h:439}` 全在画面内；切店内→手形拖动 layout center (480,260.5)→(384,276.5)，玩家不动；`paused:false`。
- 额外截图：`shots/015d-03-operation-menu.png`（标题修正后的营业管理菜单，较窄标题不再压关闭按钮）、`015d-05..12`。
- 说明：H5 的 `getPlayerMotionDebugState` 仅诊断读取，`timestamp=Date.now()`；`shopUi` 备货走的是真实控制器（与按钮相同入口），非直接写库存。

## 未完成 / 诚实限制（与 015E 一致）
1. **未录“before”视频/GIF**：015A 改动前未独立录制旧运行态；现只有旧代码/旧测试期望与 after 动图，无法并排播放 before/after。
2. H5 未录：摇杆轻/半/满推与连续方向、货架/墙角/狭窄碰撞、主角与顾客同屏对照；这些由 Node 单测/集成覆盖（`PlayerMotion.test.ts`、`WorldNavigation.test.ts`、`ShopOperationNonPaused.test.ts`）。
3. 1280×559 已补拍 HUD/营业管理/装修/手形镜头（`run-compact-559.mjs`）；**三场景（店/老街/市场）镜头逐项未重拍**；未重做「装修拖家具→确认→保存→刷新继续→新路线→收银」完整 H5 闭环（既有 011B/C/D/E/012E H5 已覆盖布局/刷新/路线；本轮 015D/015E 重测了营业状态、非暂停装修、真实等待与收银/打烊在途）。
4. 跨日真实等待工资/房租/不重扣未做；本轮只验证装修期间同一 update 的时间/天气/顾客/员工/收银/财务继续推进与 10 分钟真实时钟；Node 财务既有测试保持通过。
5. 015F/015G（P1）未做；无微信真机；中键/右键镜头拖动未绑定（左键空白/单指/IJKL/F/手形工具已实现）。
6. 旧 `UI-FOLLOWUP-5` 的 43/43 模块化流程未在本轮末尾再次重跑；其相关测试（828 项内）全过。所有提交仅本地，**未 push**。

## 文件索引
- 实现：`assets/scripts/application/world/{PlayerMotionTuning,PlayerCollision,PlayerMotionController,CameraRig,PlayerInput,WorldNavigation}.ts`、`presentation/world/{CameraController,PlayerController,WorldView}.ts`、`presentation/tools/ExteriorEditorView.ts`、`presentation/debug/ClockDebugView.ts`、`bootstrap/{GameRuntime,GameBootstrap}.ts`、`domain/shop/ShopOperation.ts`、`domain/customer/CustomerStoreSimulation.ts`、`application/save/*`。
- 测试：`tests/unit/world/{PlayerMotion,CameraRig,WorldNavigation,EightDirectionMovement,PlayerInput,RouteDistance}.test.ts`、`tests/integration/shop/ShopOperationNonPaused.test.ts`、`tests/fixtures/motion/PlayerMotionTestHelper.ts` 及按 v6 更新的存档/天气/事件/布局测试。
- 架构师证据：本目录 `architect-*` 文件。
