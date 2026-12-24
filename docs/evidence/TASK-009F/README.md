# TASK-009F 证据索引（像素美术一致性与可读性收尾）

- 任务记录：[TASK-009F](../../tasks/TASK-009F.md)（范围、实际变更、API、验收清单、风险）
- 状态：**自动化/离线证据已落盘；H5 实机截图待补（macOS 桌面 session 锁定，未运行 Creator/H5/Chrome）**
- 采集时间：2026-12-24 00:49–00:56（+08:00）；工作区基于 `e4e6ba69`（TASK-009E 后），期间 `weather-core` 并发落盘 TASK-010A 文件。

## 1. 证据文件

| 文件 | 内容 | 是否 H5 截图 |
|---|---|---|
| [pixel-controls-offline-1280x720.png](pixel-controls-offline-1280x720.png) | 输入控件离线几何预览（1280×720）。把 `PixelControlArt` 的矩形层按真实设计坐标绘制：摇杆中心 (110,595)、交互按钮中心 (1175,598)；虚线框为不变的原触摸区 190×190 / 190×76；“交互 E” 用 28px 字 + 2px 深墨描边（模拟 Cocos Label Outline）。 | **否**（离线示意，非 H5 截图） |
| [pixel-controls-offline-2x-detail.png](pixel-controls-offline-2x-detail.png) | 2× 细节：摇杆居中 / 满推 +x（旋钮偏移 68px）、交互键帽与“交互 E”；展示 4px 硬边像素块、暖木 3 阶、金环/金边、深墨切角描边。 | **否**（离线示意） |
| [products-atlas-mapping-offline.png](products-atlas-mapping-offline.png) | `products.png` 3× 最近邻放大 × `ProductIconRegistry` 映射：8 专属格（cell 0–7 → itemId/名称）+ 2 复用格（橡皮→cell 6 作业本、口香糖→cell 4 饼干，exact:false），数据取自真实 `products.png`、`items.json`、`art-source/pixel-v1/manifest.json`。 | **否**（离线示意） |
| `docs/tasks/TASK-009F.md` | 任务记录与验收矩阵。 | — |

SHA-256（当前文件）：

- `pixel-controls-offline-1280x720.png`：`753e46b9fb9ad96df19ec64f709be1eb0f69e5915f3a7ad808cebe590cc15590`
- `pixel-controls-offline-2x-detail.png`：`a26a3074ae3b87da2e5f344ad68ad56a8f260ccdea3c4782eb158901c1df8906`
- `products-atlas-mapping-offline.png`：`33e7124a47b4fa405298aa400a78aff5235e182204bff38e41b3d67be95699e7`

**重要**：前三张图均由离线脚本依据同一套纯数据（`PixelControlArt` 矩形层 / 真实商品 PNG + 配置）直接绘制，**不是游戏运行画面，也不是 H5 截图**；不能替代 H5 验收。生成方式：Node 24 直接 import `assets/scripts/presentation/input/PixelControlArt.ts` 导出三套 layer JSON（未改仓库文件），Pillow 12 将矩形按 `layer.color` 合成（最近邻、无缩放或 2×/3× 整数放大），中文标注用系统字体仅出现在证据图片中（不进入游戏素材）。

## 2. 已自动验证（无需 H5）

- **商品图标登记表**（`tests/unit/art/ProductIconRegistry.test.ts`，6）：`products.png` 128×64 / 4×2 / 32×32 与 manifest 一致；8 专属 cellOrder 顺序与坐标；eraser→6、gum→4 的 exact:false 复用与 manifest 逐项一致；`manifest.itemAssetMap` 10 项与登记表一一对应；`items.json` 10 商品全覆盖；矩形不重叠不越界；未知/原型污染键安全 null。
- **图集像素契约**（`tests/integration/art/ProductIconAtlas.test.ts`，6）：8 格非空、二值 alpha（0/255）、四角透明、每格 ≥8 色且两两不同；相邻格交界无“两侧同时不透明”像素 → 32×32 切帧无跨格串色；外圈透明；复用格与目标格像素完全一致；`.meta` 仍为健康 sprite-frame（未改）。
- **图标布局**（`tests/unit/art/ProductIconLayout.test.ts`，7）：采购/货架/库存行图标与文字不重叠且在按钮/行内；货架 430 宽留 378px 文字区；窄/矮/非法尺寸回退旧布局；库存 1280 下名称与成本标签不重叠。
- **图标真实接线**（`tests/integration/art/Task009FArtWiring.test.ts` 的一部分）：`ShopView` 采购行/货架行 `productItemId`、库存 `addProductIcon` + 名称右移；`ModalController` 仅在有 SpriteFrame 且尺寸足够时创建图标/启用布局并保留旧按钮路径；`PixelArtLibrary.getProductIcon` 走统一 `sliceCell` + `applyNearestFilter`，缺图集/未知 item 返回 null；`ShopUiController` 未改。
- **像素控件**（`tests/unit/ui/PixelControlArt.test.ts`，9）：触摸几何常量逐值等于旧值（190×190 / 半径68 / 旋钮56 / 行程68 / 190×76 / 28px“交互 E”）；`joystickVectorFromTouch` 与旧 `applyTouchVector` 同运算（除半径、超界归一、对角归一、零/无效半径）；圆/环/切角矩形 4px 硬边、对称、无重叠、内孔/ yRange 正确；三套分层在触摸框内、暖木/金/墨色阶、旧蓝青高亮色不再出现。
- **控件接线**（wiring 测试）：`VirtualJoystick` / `VirtualInteractButton` 使用 `PixelControlPainter` + 分层；保留 `bind`/`reset`/四类触摸事件/`TOUCH_END → queueInteract`；`VirtualInteractButton` Label `enableOutline=true`、`outlineWidth=2`、奶油字+墨描边；Painter 仅 `rect+fill`，不使用圆/圆角/描边。
- **世界层排序**（`tests/unit/art/WorldDepthOrder.test.ts`，6）：命名分类；背景 < 角色（y 降序，高 y 先画）< 全部标签 < 其它；同 y 稳定、NaN 归零；假节点列表 `applyWorldDepthOrder` 排序正确且幂等；不改 y/入参。wiring 测试确认 `WorldView` 玩家名牌、`CustomerWorldView` 顾客名牌、`EmployeeWorldView` 员工名牌都移到 root 标签层并在 sync/构造后调用 `applyWorldDepthOrder`；TASK-009E 的精灵锚点/glide/控制器调用与 `GameBootstrap`/HUD 未改。
- **资源元数据**（wiring 测试）：5 个新增 TS 资产均有相邻 `.meta`（`importer: typescript`, `imported: true`, ver 4.0.24, UUID 合法唯一）。

## 3. 命令与结果（实际输出快照，00:52–00:55 +08:00）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npx vitest run tests/unit/art tests/unit/ui/PixelControlArt.test.ts tests/integration/art` | 0 | 7 files / **49 tests passed**（009F 新增 46 + 既有 `CharacterAnimationSheets` 3） |
| `npx vitest run --exclude 'tests/unit/weather/**' --exclude 'tests/integration/weather/**'` | 0 | **69 files / 376 tests passed**（原 325 + 009F 46 + 并发队友新增 5；含 TASK-009E/存档/经济/顾客/收银） |
| `npm run validate:content` | 0 | 1 file / **3 tests passed** |
| `npx vitest run`（全量，最终 01:00 快照） | 0 | **79 files / 476 tests passed**（含并发 weather、009F 46、TASK-009E 与全部既有用例） |
| `npm run typecheck:core`（全量，最终快照） | 0 | **通过**（并发 weather 测试的 4 个 TS 错误已由 weather-core 修复；009F 文件 0 错误） |
| 定向 `tsc`（继承 `tsconfig.core.json`，仅 `tests/unit/art`、`tests/unit/ui`、`tests/integration/art`） | 0 | 009F 测试 + 其引用的纯模块 **0 错误** |
| 定向严格 `tsc`（临时配置，strict/noUncheckedIndexedAccess/exactOptionalPropertyTypes，仅修改/新增 presentation 文件） | 0 | 0 错误（仅排除既有 `WorldView.playerNode` 未读/未初始化告警；未改该旧字段） |

说明：`weather-core` 在共享工作区并发编辑期间，全量 `typecheck:core` / `vitest` 一度被其文件阻断；已由其陆续修复。最终快照（01:00）**全量 vitest 79 文件 / 476 tests 全绿、`typecheck:core` exit 0**。本任务未触碰 weather 文件。

## 4. 未完成 / 待 H5 证据（未伪造）

**当前没有 H5 截图/录屏**：桌面 session 锁定，按任务约束未运行 Creator GUI、桌面 UI 或默认 Chrome。以下需解锁后补：

1. 1280×720 新游戏主画面：底部摇杆/交互键帽像素风实机截图；拖动/松手/对角各一张（或短录屏）；确认“交互 E”描边与可读性。
2. 经营弹窗：采购列表（10 行图标+文字）、库存管理（两列 10 行图标+名称/数量/成本）、货架补货 + 定价列表（行首图标）；选中行/翻页/刷新后无错位/残留；如可行补 960 宽或极矮窗口回退纯文字截图。
3. 世界层：玩家与顾客交叉前后（y 排序）、员工与顾客重叠、标签置顶、“你”名牌不被盖住、顾客离店后名牌消失。
4. HUD：1280×720 与小屏/刘海/胶囊安全区目视（现有 22/27/20/18 号字 + 1px 描边）。
5. 回归：存档/读档、采购提交、收银/结算、切换区域后重建 WorldView 无残留标签/异常；`npx vitest run`、`npm run typecheck:core` 全绿最终记录。
6. 截图命名建议：`h5-controls-1280x720.png`、`h5-purchase-icons.png`、`h5-inventory-icons.png`、`h5-shelf-icons.png`、`h5-depth-overlap.png`、`h5-hud-1280x720.png`；落盘后在本 README 新增“H5 实测”小节并写文件名/时间/结论，再把 TASK-009F 状态改为已验收（由 root/验收人决定）。

## 5. 离线生成的边界（防误读）

- 离线预览只证明“同一套矩形层/映射数据本身画出来是什么样”，不证明 Cocos `Graphics`/`Label` 在 H5 的最终渲染、字体度量、层级/触摸命中或性能；这些仍属 H5 待验项。
- 离线图里“交互 E”的描边是用 PIL 模拟近似的 2px 深墨边；实际由 Cocos `Label.enableOutline/outlineColor/outlineWidth=2` 渲染，最终边缘/字宽以 H5 为准。
- 离线图的背景为简单棋盘格（便于看透明边），不是游戏场景；商品映射图里的中文标注/编号只存在于证据图，不进入游戏 PNG。


## H5 实机补证（2026-12-24 解锁后）

- `h5/02-inventory-product-icons.png`：**库存管理** H5 实机（1280×720，Creator 3.8.8 Preview + headless Chrome CDP 9223）——10 个商品全部显示 32×32 真实图集图标（8 专属 + 橡皮/口香糖复用），图标与名称/成本两列无重叠；底板已是暖木 panel_bg，但本轮尚未做 TASK-009G 的采购/货架 UI 大改，库存页不在 009G 范围。
- 另见 `docs/evidence/TASK-010B/h5/01-spring-morning-game.png`：H5 新游戏实图同时显示 009F 像素摇杆（暖木/金/墨分层）与“交互 E”键帽，与 009E 新角色动画、010B 季节环境共存。
- 仍未在 H5 专项验证：采购/货架行图标的全部状态（归入 TASK-009G 改版后复验）、触摸拖动摇杆、窄屏按钮回退、世界层遮挡的实机目检。009G 将重做采购/补货/定价并做改前/改后 H5 证据。
