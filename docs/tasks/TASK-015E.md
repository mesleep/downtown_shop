# TASK-015E — 集成回归、手感与 H5 实机（P0，进行中/部分完成）

状态：**PARTIAL — 核心实机证据已补；完整 015E 验收清单仍有缺口（见下）**。

## 已取得证据（2026-12-25，Creator 3.8.8 预览 + headless Chrome CDP，1280×720）
- `h5/run-motion-camera.mjs` → `trace-015a-keyboard.json`（~65 采样，含 timestamp/inputX/Y/magnitude/targetVelocity/actualVelocity/position/movedX/Y/collisionNormal/facing/animationState/animationFrame/cameraCenter 等；诊断字段仅内存、不入存档）：D 650ms 最大速度 192、首帧 0.444px/26.67px/s、动画 row1 frame0；松手速度降至 0、idle frame-1；`trace-015a-reversal.json` 无位置跳变。
- `h5/run-screencast.mjs` → `screencast-motion.json` + 153 原始帧；`shots/015e-motion-after.gif`（77 帧、3.24s、640px，含 D 起步/加速/松手减速/A 反向）；同时验证 OPEN 点店面出现明确选项（`015d-13-open-edit-choice.png`）。
- `h5/run-operation.mjs` → `operation-015d.json`、`shots/015d-01..12`：真实等待顾客→营业管理→打烊后装修→真实排空→自动装修；**编辑器内真实等待 10 游戏分钟**（HUD 08:41→08:51，`paused:false, pauseReasons:0`）；layout 手形拖动不改玩家/草稿；取消→开门→再打烊→取消打烊。
- `h5/run-checkout-loop.mjs` → `checkout-015e.json`：经 `ShopUiController` 真实采购/补货链路备货（10 商品各 10 件，100 货架库存），真实等待员工自动收银：`served 0→1`，active order 存在，wallet 100000→86250；截图 `015e-01-stocked.png`、`015e-02-after-first-served.png`。
- `h5/run-checkout-closing.mjs` → `closing-inflight-015e.json`：在途 `reserved` 订单（customer_000007）下打烊→reserved 保留→员工继续收银→`served 2→3`、`completedCount 2→3`、订单 completed、wallet 86700→87150、arrivals 8 不变、paused false、真实等待 21s 后 closed；`015e-03-closed-after-inflight.png`。
- 自动化：`vitest` **117 文件 / 828 项**；`tsc -p tsconfig.core.json --noEmit` 0；`validate:content` 3/3（见本轮日志/README）。
- 镜头：`camera-015c-keyboard-drag.json`（follow→free 拖拽→IJKL→F）；015C 专项见 TASK-015C。

## 1280×559 补充（`h5/run-compact-559.mjs` → `compact-559-015e.json`、`shots/015e-04..07`）
- 1280×559（可视 1280×521）HUD 营业入口、营业管理、打烊后自动进入装修均可见；店面面板 `panelRect {x:898,y:8,w:372,h:439}` 未越界；切店内点「移动视角」空白拖动 layout center (480,260.5)→(384,276.5)，玩家不动；`paused:false`。

## 仍未完成 / 诚实限制
- **“before” 对照视频/动图**：旧构建（commit a9204fc 运行态）在 015A 改动前未独立录制；现只有旧代码/旧测试期望与 after 动图，无可播放 before 视频。若验收必须新旧并排，需要另起旧 worktree + Creator 构建补录。
- 摇杆轻/半/满推与连续方向（H5 真实摇杆拖动录屏）、货架/墙角/狭窄碰撞实机录屏、主角 vs 顾客同屏录屏：目前由单测/集成测试覆盖，H5 视频未拍。
- 三场景（店/老街/市场）镜头逐项 H5 走查未重拍；1280×559 已补拍 HUD/装修/手形镜头。装修拖家具→确认→保存→刷新继续→新路线/收银完整闭环本轮未重跑；既有模块化 H5（011B/C/D/E/012E）测试覆盖布局保存/刷新/顾客重规划。
- 跨日真实等待工资/房租/不重扣（建议真实等待，不能 `advanceGameMinutes` 跳时）未做；Node 既有财务测试通过，本轮只验证同一 update 在装修打开时继续推进。
- 015F（重画步态，P1）、015G（转角辅助/缩放/微信真机，P1）未做；无微信真机。
- 本轮所有提交仅本地，**未 push**。
