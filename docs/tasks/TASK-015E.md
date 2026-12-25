# TASK-015E — 集成回归、手感与 H5 实机（P0）

状态：**IMPLEMENTED_PENDING_REVIEW（TASK-015H 修复后；19:36 用户移动反馈已定位/修复，待用户试玩确认）**。以下为已提交的实现与 H5 证据记录，不等于验收通过；最新交接先读 [docs/HANDOFF-2026-12-25-1936.md](../../HANDOFF-2026-12-25-1936.md)，反馈留档 [UI-FOLLOWUP-7](../evidence/UI-FOLLOWUP-7-2026-12-25-move-rework/README.md)。已发现待验证的 0 子步帧动画重置线索见交接 §5.4。

## 已取得证据（2026-12-25，Creator 3.8.8 预览 + headless Chrome CDP，1280×720，另 1280×559）

### 1. 移动前后对照（同地图 / 同素材 / 同视口 / 同输入时间线）
- `h5/run-screencast.mjs`（after）与 `h5/run-before-screencast.mjs`（before）均按 **D 600ms → 松 420ms → A 560ms → 松 420ms** 录制；Chrome 屏幕帧率相同（各 153 原始帧），画面 1280×720。
- **before**：git worktree `a9204fc`（commit `a9204fc`，TASK-015A 改动前）。工作树首次导入把 scene 的 GameBootstrap 组件丢了；脚本在运行时把已注册的旧 `GameBootstrap` 类重新挂到 Canvas（旧业务代码未改动）后启动旧标题/新游戏并录制。元数据 `screencast-before.json`，动图 `shots/015e-motion-before.gif`（原始帧可由脚本重生成，未入库）。
- **after**：当前实现；`screencast-motion.json`、`shots/015e-motion-after.gif`（原始帧可由脚本重生成，未入库）。
- **并排对照** `shots/015e-motion-before-after.gif`（77 帧、3.5s、1280×388，左 before/右 after，同步输入）：before 瞬起/瞬停/转向硬切；after 约 120ms 加速、约 80ms 减速、反向经减速再反向加速无跳变，步态随实际位移推进。
- **trace**：`h5/trace-015a-keyboard.json`（约 65 采样，含 timestamp/inputX/Y/magnitude/targetVelocity/actualVelocity/position/movedX/Y/collisionNormal/facing/animationState/animationFrame/cameraCenter…）、`trace-015a-reversal.json`、`trace-015a-initial.json`：最大速度 192、起步首帧 0.444px/26.67px/s、动画 row1 frame0、松手减速至 0 回 idle frame-1、反向无位置跳变。

### 2. 摇杆轻/半/满推 + 连续方向（真实鼠标拖 VirtualJoystick）
- `h5/run-joystick.mjs` → `joystick-015e.json`、`shots/015e-joy-light-left.png`、`015e-joy-half-left.png`、`015e-joy-full-left.png`、`015e-joy-continuous-195deg-wall-slide.png`、`shots/015e-joystick-light-half-full.gif`（104 帧、5.8s、640px）。
- 实测（UI 180° 向左）：轻推 r≈0.31 → 输入 0.309、稳态 23.6px/s；半推 r≈0.60 → 0.603、87.4px/s；满推 r=1 → 1.0、192px/s（约 0.6s 后）。幅度/速度单调且均低于/达到上限。
- 连续方向：`run-joystick-continuous.mjs` → `joystick-continuous-collision-015e.json`：UI −15°（右+下）input (0.956,−0.250)、速度 (182.5,−47.7)，比 −0.2615（tan15°=0.2679），**朝向仍为 right**（连续位移角≠八方向量化）；`joystick-015e.json` 的 195° 推（左+下）在储物架右侧发生**贴墙滑动**：`blocked:true, collisionNormal:(1,0), vx=0, vy=-47.89`（保留切线、法线清零），无穿透，动画跟随实际位移而非输入方向。
- 货架/墙角/四向撞角对称与不穿墙的确定性由 `PlayerMotion.test.ts`、`WorldNavigation.test.ts` 覆盖；H5 录到了储物架侧滑与“刷卡/柜台前停止”路径（`joystick-015e.json` 各次推后位置）。

### 3. 主角 vs 顾客同屏
- `h5/run-player-vs-customers.mjs` → `player-vs-customers-015e.json`、`shots/015e-player-vs-customers.gif`（69 帧、3.1s）、`shots/015e-player-vs-customers.png`。真实备货后等待 16s 顾客到店，主角真实按 W→D 移动与顾客同屏：采样点 player (582.0,232.6) `walking frame3 row4`，customer_000001 (474.2,255.9) `walking_to_browse`；同屏可见。

### 4. 镜头三场景 + 1280×559
- `h5/run-scenes-camera.mjs` → `scenes-camera-015e.json`、`shots/015e-scene-01..06`：
  - 店：follow center (480,336.5) → 空白拖 (576,336.5) free → F 回 follow (480,336.5)。
  - 真实按 E 回老街：切场景后立即 follow (704,856)；移动 50.6px（略超 48 半死区）→ target/center 仅前移 2.58px；继续移动后 follow center→(830,856)；拖拽 free→(720,896)，F→(878,856)。
  - 真实走街道路线（`walk` 到 1344,392）→ 点击真实批发部门 → 市场：follow (640,416)；拖 free→(704,446)；F→(640,416)。
- `h5/run-compact-559.mjs` → `compact-559-015e.json`、`shots/015e-04..07-559-*`：1280×559（可视 1280×521）下 HUD 营业入口、营业管理、打烊后自动装修、店面面板 `panelRect {x:898,y:8,w:372,h:439}` 全在画面内；切店内→手形拖动 layout center (480,260.5)→(384,276.5)，玩家不动、`paused:false`。

### 5. 完整经营闭环（真实等待，不用 `advanceGameMinutes` 跳时）
- `h5/run-full-loop.mjs` → `full-loop-015e.json` 与 `shots/015e-loop-01..07-*`：
  1. 新局（08:00，open）→ 通过 `ShopUiController` 采购/补货 10 商品×10 件（库存 100，钱包 100000→86100）→ HUD「营业中」→打烊（仅停止营业）→ 无客立即 closed（paused=false）。
  2. 打烊后点店面→店内：加暖灯 `deco_warm_lamp_1` @grid(39,23)、真实拖零食货架 `(248,440)→(248,360)` 即 gridY 21；草稿 accessibility.ok=true、paused=false；截图 draft。
  3. 确认装修 → 编辑器关闭、op 仍 closed、未暂停；暖灯使瓶装水有效价 **150→158**（priceBonusBps 500，贡献来源 deco_warm_lamp_1）；自动保存 `SAVE_OK`（stage storage_main，backupUpdated true）。
  4. 刷新→继续游戏：op 仍 closed、未暂停；暖灯与零食货架 gridY 21 保留；暖灯有效价仍 158；`snack_access` canonical point 从旧位到 **（248,310）**；closed 状态持久化。
  5. HUD 开门营业→open；真实等待 45.2s（游戏 11+ 分钟，顾客按真实时钟到店/选购/预留/排队/员工收银）：`served 0→1`、`completedCount 0→1`、钱包 86100→87000（+900）、库存 100→97、arrivals 0→3、无残留 reserved/serving、paused=false。
  6. 新路线真实成交：reload 后第一笔 completed 订单 `store_order_shop_main_customer_000002_1` 为 **item_biscuit ×3（container shop_shelf_snacks，unitPrice 300）**——正是被移动的零食货架；`snack_access` 点 (248,310) 与新位置一致。随后还有 customer_000006 的瓶装水×3（单价 158，暖灯生效）在 serving/后续完成。
- 打烊在途收银（见 TASK-015D）：`checkout-015e.json`、`closing-inflight-015e.json`：在途 reserved 订单下打烊保留→员工继续服务→served 2→3、钱包 86700→87150、arrivals 不变→排空 21s 后 closed；paused 恒 false。
- 真实装修中时间流逝：`operation-015d.json`：编辑器打开真实等待 6.0s = **10 游戏分钟**，HUD 08:41→08:51，paused=false。

## 自动化
- `vitest` **117 文件 / 828 项全过**；`tsc -p tsconfig.core.json --noEmit` 0；`npm run validate:content` 3/3。
- 新增/更新：`PlayerMotion.test.ts` 10、`CameraRig.test.ts` 5、`ShopOperationNonPaused.test.ts` 4；旧测试按新规格更新未删覆盖。

## 仍未完成 / 限制
- **跨日真实等待工资/房租/不重扣**：未做真实 15 分钟跨日等待；本轮验证了装修/closed 期间时钟与既有 update 顺序（世界事件/天气/顾客/员工/收银/财务）照常推进，Node 财务既有测试保持通过。
- 015F（步态图集重制，仅 A/B 后仍滑步/变形才做）与 015G（转角辅助/缩放/微信真机）P1 pending；无微信真机。
- H5 未单独录四方向撞角对称/窄通道（由 `PlayerMotion.test.ts`/`WorldNavigation.test.ts` 覆盖）；贴墙滑动已录（储物架右侧）。
- 1280×559 仅补拍 HUD/营业管理/装修/手形镜头；未在 559 下重放整条经营+收银闭环。
- 本轮所有提交仅本地，**未 push**。
