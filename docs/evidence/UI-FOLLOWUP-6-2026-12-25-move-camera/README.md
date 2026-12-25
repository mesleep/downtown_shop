# UI-FOLLOWUP-6 — 移动/镜头/营业状态与非暂停装修（2026-12-25）

> **2026-12-25 19:36 更新**：用户反馈“人物移动还是有问题”，本目录的移动实现/H5 证据**未通过用户手感验收**。后续交接与已发现异常见 [docs/HANDOFF-2026-12-25-1936.md](../../HANDOFF-2026-12-25-1936.md) 与 [UI-FOLLOWUP-7](../UI-FOLLOWUP-7-2026-12-25-move-rework/README.md)。以下保留 14:30 的实现与证据记录，不代表验收通过。

## 来源
- 用户原话（12:16，原封不动留档）：[architect-request-1216.md](architect-request-1216.md)（含“为什么主角的移动这么奇怪，还没有 NPC 的移动自然？…进入店面的装修…不要暂停整个游戏的时间…可以关店之后才可以装修…给我一个可以挪动界面的一个方法…着重改善人物的移动问题…”）。
- 已实际发送给架构师（ChatGPT **6.2 Sol 极高**）：[architect-request-composed.png](architect-request-composed.png)、[architect-request-sent.png](architect-request-sent.png)、[architect-reply-final.png](architect-reply-final.png)、[architect-reply-streaming-start.png](architect-reply-streaming-start.png)。
- 架构师 12:52 回复原文：[architect-reply-1252.md](architect-reply-1252.md)；易读压缩：[architect-reply-1252-condensed.txt](architect-reply-1252-condensed.txt)（1023 行）；整页文本 `architect-page-copy.txt`。
- 拆分：**TASK-015A/B → 015C → 015D → 015E**；015F（步态图集重制，P1）、015G（转角辅助/缩放/微信真机，P1）未做。不换引擎/不接物理/不重写 NPC/不网格寻路/不 sprint/不新增场景/不放宽交互距离/不 push。

## 实现（本地提交）
- **015A**：固定 60Hz 子步（≤6/帧，dt≤100ms）、加速度 1600/减速度 2400/转向 2400、最大 192、模拟输入（deadzone .15/start .17/exit .13/exponent 1.25）、swept AABB + 法线移除 + 最多 3 滑 + 稳定 id 排序；`PlayerMotionTuning/PlayerCollision/PlayerMotionController`；`WorldNavigation.movePlayer` 返回完整诊断。详见 [TASK-015A](../../tasks/TASK-015A.md)。
- **015B**：实际位移步态（64px/循环、4 帧、停步归零、撞墙不踏步、转向保相位）；8 方向朝向约 8° 迟滞；只读 trace；不入存档。详见 [TASK-015B](../../tasks/TASK-015B.md)。
- **015C**：`CameraRig` follow/free/layout；死区 96×64 + 80ms 半衰期；空白拖拽 8px（点击/拖拽二选一）、IJKL 480px/s、F 回主角；小图 free ±96px、layout 96px 余量（小店按视口差追加）；玩家移动自动恢复 follow；编辑器「移动视角 / 视角 ✓」手形工具；中/右键拖动未绑定。详见 [TASK-015C](../../tasks/TASK-015C.md)。
- **015D**：`ShopOperationService` open/closing/closed；打烊停新客/新咨询，无订单顾客走 leaving（`store_closing`），预留/订单/收银/耐心继续，排空才 closed；**删除 `store-exterior-editor` 暂停令牌**，`interactionMode` 只屏蔽玩家/门/交互，世界时间/顾客/员工/收银/财务照常；HUD 营业入口 + 营业管理模态 + OPEN 装修二选一；**存档 v6**（`shopOperation`，layout 仍 v2；v1–v5 补 open；closed 未排空拒绝读取）。详见 [TASK-015D](../../tasks/TASK-015D.md)。
- **015E**：详见 [TASK-015E](../../tasks/TASK-015E.md)；下文为本轮实机证据。

## 自动化检查
- `npx vitest run`：**117 文件 / 828 项全过**（新增 PlayerMotion 10、CameraRig 5、ShopOperationNonPaused 4；旧测试按新规格更新未删覆盖）。
- `npx tsc -p tsconfig.core.json --noEmit`：0；`npm run validate:content`：3/3。
- 存档：**v6 / layout v2**；v1–v5 统一校验/迁移；旧 v1 fixture 原件仍保持 v1。

## H5 实机证据（Creator 3.8.8 预览 + headless Chrome CDP；脚本均在 `h5/`）

### 1. 移动前后对照（同地图/素材/视口/输入）
- 同输入时间线 **D 600ms→松 420ms→A 560ms→松 420ms**，1280×720，各 153 原始帧。
- **before**：`run-before-screencast.mjs` 在 git worktree `a9204fc`（015A 改动前）录制。该新 worktree 首次导入把 scene 的 GameBootstrap 组件丢了；脚本运行时把已注册的旧 `GameBootstrap` 类重新挂到 Canvas 后启动旧版并录制（旧业务代码未改）。由 `run-before-screencast.mjs` 重新生成原始帧；元数据 `screencast-before.json` → `shots/015e-motion-before.gif`（原始帧不入库以控体积）。
- **after**：`run-screencast.mjs` → `screencast-motion.json` → `shots/015e-motion-after.gif`（原始帧可由脚本重生成，不入库）。
- **并排** `shots/015e-motion-before-after.gif`（77 帧、3.5s、1280×388，左 before / 右 after）：before 瞬起/瞬停/转向硬切；after 加速/减速/反向平滑过渡、步态随实际位移。
- trace：`trace-015a-initial.json`、`trace-015a-keyboard.json`、`trace-015a-reversal.json`（最大 192、首帧 0.444px/26.67px/s、动画 row1 frame0、松手 idle frame-1、反向无跳变）。

### 2. 摇杆轻/半/满推 + 连续方向
- `run-joystick.mjs` → `joystick-015e.json`、`shots/015e-joystick-light-half-full.gif`（104 帧、5.8s）：真实鼠标拖 VirtualJoystick（UI 180° 向左）：轻推 r≈0.31→输入 0.309/稳态 23.6px/s；半推 r≈0.60→0.603、87.4px/s；满推 r=1→1.0、192px/s。
- 连续角：`run-joystick-continuous.mjs` → `joystick-continuous-collision-015e.json`：UI −15° input(0.956,−0.250)、velocity(182.5,−47.7)，比 −0.2615（tan15° 0.2679），**朝向 right**（连续位移角≠八方向量化）。
- 贴墙滑动：`joystick-015e.json` 最后一段 195° 推（左+下）撞储物架右侧：`blocked:true, normal:(1,0), vx=0, vy=-47.89`（法线清零、切线保留、无穿透）。
- 四向撞角对称/窄通道由 `PlayerMotion.test.ts`、`WorldNavigation.test.ts` 覆盖（H5 未单录）。

### 3. 主角 vs 顾客同屏
- `run-player-vs-customers.mjs` → `player-vs-customers-015e.json`、`shots/015e-player-vs-customers.gif`（69 帧、3.1s）、`shots/015e-player-vs-customers.png`。真实备货后等 16s 顾客到店；主角真实 W→D，采样 player (582.0,232.6) `walking frame3 row4`，customer_000001 (474.2,255.9) `walking_to_browse`。

### 4. 镜头三场景 + 1280×559
- `run-scenes-camera.mjs` → `scenes-camera-015e.json`、`shots/015e-scene-01..06`：
  - 店：follow (480,336.5)→拖 (576,336.5) free→F (480,336.5)。
  - E 回老街：立即 follow (704,856)；移动 50.6px（略超 48 半死区）→target/center 仅前移 2.58px；继续移动 follow→(830,856)；拖 free(720,896)；F→(878,856)。
  - 走真实街道路线→点击批发部门→市场：follow (640,416)；拖 free(704,446)；F→(640,416)。
- `run-compact-559.mjs` → `compact-559-015e.json`、`shots/015e-04..07-559-*`：1280×559（可视 1280×521）HUD/营业管理/打烊后装修/店面面板 `{x:898,y:8,w:372,h:439}` 全在画面内；切店内→手形拖 layout (480,260.5)→(384,276.5)，玩家不动、paused=false。

### 5. 完整经营闭环（真实等待，不用 `advanceGameMinutes` 跳时）
`run-full-loop.mjs` → `full-loop-015e.json`、`shots/015e-loop-01..07-*`：
1. 新局→真实采购/补货 10 商品×10（库存 100、钱包 100000→86100）→HUD 打烊→closed（paused=false）。
2. 打烊后进装修：暖灯 @(39,23)、真实拖零食货架 (248,440)→(248,360) gridY21；草稿 accessibility.ok、不暂停；确认后有效价 150→158（priceBonus 500, deco_warm_lamp_1），自动保存 `SAVE_OK`。
3. 刷新→继续：closed/未暂停、灯与货架保留、价 158、`shelf_access_snacks` canonical (248,310)。
4. 开门→真实等待 45.2s：`served 0→1`、`completedCount 0→1`、钱包 86100→87000、库存 100→97、arrivals 0→3、无残留 reserved/serving、paused=false；第一笔 completed 是 **item_biscuit×3 @ shop_shelf_snacks（被移动货架）**，随后 customer_000006 的瓶装水×3 单价 **158**（暖灯生效）在 serving/完成。`full-loop-015e.json.postCheck` 记录实际订单行与 access 点。
- 另：`operation-015d.json` 真实等待编辑器打开 6.0s=10 游戏分钟（HUD 08:41→08:51，paused=false）；`checkout-015e.json`、`closing-inflight-015e.json` 真实备货→员工自动收银 served 0→1，和在途 reserved 订单下打烊仍完成 served 2→3、钱包 86700→87150、arrivals 不变、21s 后 closed；`015d-13-open-edit-choice.png` 验证 OPEN 点店面出现「打烊后装修 / 继续营业」，选继续后未暂停。
- 说明：H5 备货走 `ShopUiController` 的真实控制器入口（与按钮同路径），非直写库存；trace 的 timestamp 仅诊断 `Date.now()`，不入领域/存档/随机。

## 仍未完成 / 诚实限制
1. 跨日真实等待工资/房租/不重扣未做（需约 15 分钟真实时间）；本轮验证了装修/closed 时同一 update 继续推进时间/天气/顾客/员工/收银/财务，Node 财务既有测试保持通过。
2. 015F（步态图集重制，P1）与 015G（转角辅助/缩放/微信真机，P1）未做；无微信真机。
3. H5 未单录四方向撞角/窄通道；键盘/摇杆之外的手柄未支持（架构师未要求）。
4. 1280×559 补拍了 HUD/营业管理/装修/手形镜头，未在 559 下重放整条经营+收银闭环。
5. 旧 `UI-FOLLOWUP-5` 的 43/43 模块化流程未在末尾重跑；相关测试（828 项内）全过；本轮已重跑其中的核心装修-确认-保存-刷新-新路线-收银链（见 §5）。
6. 所有提交仅本地，**未 push**。

## 文件索引
- 实现：`assets/scripts/application/world/{PlayerMotionTuning,PlayerCollision,PlayerMotionController,CameraRig,PlayerInput,WorldNavigation}.ts`、`presentation/world/{CameraController,PlayerController,WorldView}.ts`、`presentation/tools/ExteriorEditorView.ts`、`presentation/debug/ClockDebugView.ts`、`bootstrap/{GameRuntime,GameBootstrap}.ts`、`domain/shop/ShopOperation.ts`、`domain/customer/CustomerStoreSimulation.ts`、`application/save/*`。
- 测试：`tests/unit/world/{PlayerMotion,CameraRig,WorldNavigation,EightDirectionMovement,PlayerInput,RouteDistance}.test.ts`、`tests/integration/shop/ShopOperationNonPaused.test.ts`、`tests/fixtures/motion/PlayerMotionTestHelper.ts` 及按 v6 更新的存档/天气/事件/布局测试。
- 架构师证据：本目录 `architect-*`；H5 脚本/JSON/帧/GIF：本目录 `h5/` 与 `shots/`。Before 对照来源 worktree：`a9204fc`（`/Users/a1-6/aiworkplace/downtown_shop-before-015`）。
