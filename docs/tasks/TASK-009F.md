# TASK-009F 像素美术一致性与可读性收尾（P1）

- **任务 ID**：TASK-009F（Codex 架构师范围；TASK-009E 之后、010A 并行期间实施）
- **状态**：**IMPLEMENTED_PENDING_H5_REVIEW — 代码/单测/图集与接线测试完成；解锁后已补 H5 库存10图标与像素摇杆/键帽实图；采购/货架图标状态随 TASK-009G 改版复验**（不宣称用户验收通过）
- **授权/范围**：根任务 `task-1`（写作用域见该任务）；只做必要打磨，不做大重构，不改玩法/存档/随机/订单/配置/`settings/`/`library/`/TASK-009E 动画语义
- **相关**：[TASK-009E](TASK-009E.md)（动画）、[证据 README](../evidence/TASK-009F/README.md)、[ART-STYLE-GUIDE](../art/ART-STYLE-GUIDE.md)、[ROADMAP](../ROADMAP.md)（由 root 集成时同步状态，本任务未改）

## 1. 架构师范围 → 实际落地概览

| # | 范围 | 实际落地 |
|---|---|---|
| 1 | 角色/建筑/场景遮挡与层级 | 新增纯排序 `WorldDepthOrder`：背景 → 角色（按世界 y 降序，高 y 在后）→ 所有标签（场景标签 + “你”/“店员·…”/顾客状态名牌）→ 其它；`WorldView`/`CustomerWorldView`/`EmployeeWorldView` 接线；未改动画/锚点/控制器；**单张场景底图无前景遮挡，如实记录限制** |
| 2 | HUD 文字可读性复核 | 复核 `ClockDebugView` 现有 22/27/20/18/18–20 号字 + 1px 深墨描边 + 深青 HUD 条；**未发现必须修改项，未改 HUD**（H5 实际目视待补） |
| 3 | 摇杆/交互按钮像素风统一 | 新增 `PixelControlArt`（纯几何/调色）+ `PixelControlPainter`（Graphics 逐层矩形）；`VirtualJoystick` 改暖木+墨描边+金环+金色像素旋钮；`VirtualInteractButton` 改暖木/金边切角键帽 + 2px 深墨描边“交互 E”；**触摸区域、半径 68、事件、公开 API 逐值不变** |
| 4 | 商品图标正确显示 | 新增 `ProductIconRegistry`（10 商品 → 4×2 图集格，eraser/chewing_gum 按 manifest 复用 6/4）+ `ProductIconLayout`；`PixelArtLibrary.getProductIcon` 切 32×32 网格 + 缓存 + Nearest；在**采购列表行、货架(补货/定价)列表行、库存两列行**真实渲染；缺图集回退纯文字 |
| 5 | 像素素材边缘清晰/Nearest | 切帧走统一 `sliceCell` → `applyNearestFilter`（wrap clamp、mip none、filter NEAREST、packable=false）；图集契约测试验证 32×32 格无串色、二值 alpha；`products.png`/`.meta` 文件未改 |
| 6 | 顾客/员工外观辨识度 | 新 384×360 动画 sheet 已由 TASK-009E 提供，本任务不重画、不改 sheet |

## 2. 实际变更

### 2.1 商品图标（新增 2 个纯模块 + 4 个接入点）

| 文件 | 变更 |
|---|---|
| `assets/scripts/presentation/art/ProductIconRegistry.ts`（新） | 纯 TS 无 cc。`PRODUCT_ICON_ATLAS`（128×64 / 4×2 / 32×32）、`PRODUCT_ICON_EXACT_ITEM_IDS`（8 个 cellOrder）、`PRODUCT_ICON_REUSED_ITEMS`（eraser→6 作业本、chewing_gum→4 饼干，exact:false）、`PRODUCT_ICON_ITEM_IDS`（10）、`getProductIconCell(itemId)`、`getProductIconCellRect(itemId)`、`productIconRectForCellIndex(index)`、`listProductIconCells()`；Map 查询防原型污染，未知返回 null |
| `assets/scripts/presentation/art/ProductIconLayout.ts`（新） | 纯 TS。`layoutProductIconButton(width,height)`：宽 ≥420 且高 ≥32 才启用 32×32 前导图标（货架行 430 宽 → 文字区 378px，仍够最长 16px 文案 ~350px）；否则回退旧布局（图标 0，`labelX=0`、`labelWidth=width-8`）。`layoutInventoryProductIcon(columnLeft,rowCenterY)`：库存行图标左内边距 12、名称从图标右侧 10px gap 开始，名称宽 230 |
| `assets/scripts/presentation/art/PixelArtLibrary.ts`（改） | 抽取共用 `sliceCell(base,x,y,w,h)`（原角色切帧逻辑等价；仍 `applyNearestFilter`）；新增 `public getProductIcon(itemId): SpriteFrame \| null`：按登记表从整张原图 texture 精确切 32×32（绕开自动 trim 的 115×59 rect）、按格缓存、Nearest；未知 item / 图集缺失 / 尺寸不符 / 异常 → `null` + 缓存（不抛错）。原有 `getCharacterCell` 等 API 全保留 |
| `assets/scripts/presentation/ui/ModalController.ts`（改） | `ModalButtonSpec` 增加可选 `productItemId?: string`；`createButton` 取 `PixelArtLibrary.getCurrent()?.getProductIcon(...)`，仅当 `layoutProductIconButton(...).showIcon` 为真时加 `ButtonProductIcon`（32×32 Sprite，无触摸监听，在按钮节点内、Label 之下）并把 Label 移到 `iconLayout.labelX`、宽度改 `labelWidth`。新增 `public addProductIcon(name,itemId,x,y,size=32): Node \| null`（缺图返回 null）。旧按钮（无 `productItemId`）逐行保持原布局/触摸 |
| `assets/scripts/presentation/shop/ShopView.ts`（改） | ① 采购左侧列表行：`productItemId: line.itemId`；② 货架补货/定价列表行：`productItemId: item.itemId`；③ 库存两列 10 行：`addProductIcon(InventoryIcon_…, iconLayout.x/y)` + 名称用 `layoutInventoryProductIcon` 的 `nameX`（`rowH<32` 或返回 null 时退回旧 `left+120`）。`ShopUiController` 逻辑/保护语义零改动 |

**图标显示覆盖**：`items.json` 10 个正式商品（8 专属 + 橡皮/口香糖 2 复用）在库存列表全部可见；采购/货架列表随筛选可见全部。**无 emoji/文字假图标**：图标只能由 `getProductIcon` SpriteFrame 提供，图集缺失时布局退回纯文字。

### 2.2 像素风输入控件（新增 2 个文件 + 重写 2 个组件）

| 文件 | 变更 |
|---|---|
| `assets/scripts/presentation/input/PixelControlArt.ts`（新） | 纯 TS 无 cc。像素基元 `pixelCircleRects`（4px 阶梯圆）、`pixelAnnulusRects`（阶梯环/上亮下暗）、`pixelChamferedRectRects`（切角键帽）；调色 `PIXEL_CONTROL_COLORS` 取自 pixel-v1 暖木/暖金/墨色（如 #263638 / #B57F4F / #CF9A64 / #754D31 / #EFBF60 / #FAD986 / #FFEFB5 / #A97A36 / #FFF9EC）；分层 `buildJoystickBaseLayers`（10 层：投影/墨描边/木盘/木高光暗部/墨凹盘/金环上亮下暗/四向刻度）、`buildJoystickKnobLayers`（8 层：投影/墨边/金钮面/下暗弧/高光/亮点/木铆钉）、`buildInteractButtonLayers`（10 层：投影/墨切角边/金边/墨内框/木面/金边亮暗/木面亮暗/四角铆钉）；`joystickVectorFromTouch`（与旧 `applyTouchVector` 同运算，纯函数） |
| `assets/scripts/presentation/input/PixelControlPainter.ts`（新） | cc 适配：`paintPixelControlLayers(graphics, layers)` → `clear()` 后逐层 `fillColor + rect + fill()`；**不使用 circle/roundRect/stroke**，无抗锯齿 |
| `assets/scripts/presentation/input/VirtualJoystick.ts`（改） | 底盘/旋钮改用上述分层绘制；`JOYSTICK_TOUCH_SIZE=190`、`JOYSTICK_RADIUS=68`、`JOYSTICK_KNOB_SIZE=56` 常量；`bind/reset`、4 个触摸事件、`state.setVector`、旋钮 `vector*radius` 行程、`onDestroy` 归零全部保持；`radius` 仍为 68 |
| `assets/scripts/presentation/input/VirtualInteractButton.ts`（改） | 键帽改用分层；`INTERACT_TOUCH_WIDTH/HEIGHT=190/76`；Label 仍 170×50、28px/34、Arial、居中、CLAMP；颜色奶油 #FFF9EC + `enableOutline=true`、`outlineWidth=2`、`outlineColor=#263638`；`bind`、`TOUCH_END → queueInteract` 不变 |

**不变量**：摇杆触摸框 190×190、半径 68、旋钮 56 行程 68；按钮触摸框 190×76；`ClockDebugView` 中摆放坐标未动（摇杆中心 (-530,-235)、按钮 (535,-238)，1280×720 → (110,595)/(1175,598)）。未新增/覆盖 `assets/resources/art/ui/` 素材（优先复用现有面板/按钮；控件为 Graphics 像素层，无新依赖）。

### 2.3 世界层 z-order（1 个纯模块 + 3 个 view 接线）

| 文件 | 变更 |
|---|---|
| `assets/scripts/presentation/world/WorldDepthOrder.ts`（新） | 纯 TS + 结构接口（Cocos Node 结构满足）。命名契约：背景 `PixelSceneBackground`/`MapGraphics`；角色 `Player`/`Employee`/`Customer_*`；标签 `*_label`、`PlayerLabel`、`EmployeeLabel`、`CustomerLabel_*`；其它最后。`classifyWorldNodeName`、`compareWorldDepth`（层序 → 角色 y 降序 → 原 order）、`buildWorldDepthOrder`（不改入参）、`applyWorldDepthOrder(children)`（只在目标下标 ≠ 当前下标时 `setSiblingIndex`；幂等） |
| `assets/scripts/presentation/world/WorldView.ts`（改） | `PlayerLabel` 从 Player 子节点提升为 root 标签层（`parent=root`），位置由 `updatePlayer` 同步 = 玩家落点 + 旧偏移（像素 82 / 灰盒 0）；构造末尾 `applyWorldDepthOrder(root.children)`。锚点、sprite 帧、动画控制器、corner 标签位置公式未改 |
| `assets/scripts/presentation/customer/CustomerWorldView.ts`（改） | 顾客状态名牌从角色子节点 `Marker` 改为 root 标签层 `CustomerLabel_${id}`，位置 = `step.x, step.y-24`（旧相对偏移）；新增 `markers` Map 随节点创建/销毁清理；每次 `sync` 末尾 `applyWorldDepthOrder(parent.children)`。`CustomerVisualGlide`、方向列/相位、帧切换、角色锚点、销毁逻辑语义不变 |
| `assets/scripts/presentation/employee/EmployeeWorldView.ts`（改） | 员工名牌改为 root 标签层 `EmployeeLabel`（(755, 210-25)）；`sync` 中 `markerNode.active = onDuty`；构造/sync 调 `applyWorldDepthOrder`；位置常量抽出（仍 755,210）；idle 控制器、锚点不变 |

**最终顺序（从后到前）**：`背景 → 角色（y 大者先画，即更靠后）→ 所有标签（场景/“你”/“店员·…”/顾客状态）→ 其它`。HUD/Title 属于 Canvas 子节点（`worldView.root` 的兄弟，root 仍 sibling 0；Title 仍最上层），本任务未触碰 `ClockDebugView`/`GameBootstrap`。

**限制（如实）**：场景底图是单张 TASK-009A 烘焙 PNG，无屋顶/柜台前景遮挡层；因此角色走到货架/柜台后方**不会**被建筑遮挡，只能保证“角色间按 y 前后 + 标签始终在角色之上”。真正前景遮挡需新增前景遮罩素材，属后续美术任务，本任务不伪造。标签始终置顶意味着角色经过标签正下方时会被文字短暂盖住（可读性优先）。

### 2.4 HUD 可读性复核（只读，无改动）

- `ClockDebugView.applyLayout` 现有：日期 22 / 时间 27 / 资金 20 / 状态 18 / 暂停 20 / 存档 18 / 调试 18；`applyOutline` 对全部 HUD 文本加 1px 深墨描边；深青 `hud_bg` 上奶油/金/青绿字对比充足；顶部 bar 高 44–58、1280×720 与长屏自适应。
- 结论：**未发现必须修改项**，为避免无证据改版式，本任务未改 HUD 字号/位置/颜色；H5 实机目视（小屏/刘海/胶囊安全区）待补。

## 3. 自动测试（新增 46 项，全部通过）

| 测试文件 | 项数 | 覆盖 |
|---|---|---|
| `tests/unit/art/ProductIconRegistry.test.ts` | 6 | 图集规格与 manifest 一致；8 专属格顺序/坐标；2 复用格 exact:false 与目标格相同；itemAssetMap 10 项一一对应；`items.json` 10 商品全覆盖；矩形不重叠/越界、未知/原型污染键 null |
| `tests/unit/art/ProductIconLayout.test.ts` | 7 | 699/430/511/1000 宽与 32→74 高的图标+文字不重叠且均在按钮内；430 宽留 378px 文字区；窄/矮回退旧布局；非法尺寸安全；库存行图标左内边距/gap/名称起点/两列镜像/1280 下不压成本标签 |
| `tests/unit/art/WorldDepthOrder.test.ts` | 6 | 命名分类；背景<角色按 y（高 y 在前）<标签<其它；标签始终在全部角色之上；同 y 稳定、NaN 归零；假节点 `applyWorldDepthOrder` 就地排序且幂等；不改 y/原数组 |
| `tests/unit/ui/PixelControlArt.test.ts` | 9 | 触摸几何常量逐值不变；`joystickVectorFromTouch` 与旧运算一致（半径/超界归一/对角/零/无效半径）；圆/环/切角基元的 4px 硬边、对称、无重叠、内孔、yRange；三套分层在 190×190 / 56×56 / 190×76 内、层 id 与暖木/金/墨配色、旧蓝青高亮色不存在 |
| `tests/integration/art/ProductIconAtlas.test.ts` | 6 | `products.png` 128×64 RGBA；8 格非空、二值 alpha、透明底角、≥8 色、互异（无复制凑数）；交界无两侧同时不透明（无跨格串色）；复用格与目标格像素一致；`.meta` 仍为健康 sprite-frame |
| `tests/integration/art/Task009FArtWiring.test.ts` | 12 | 源码级真实接线：`PixelArtLibrary.getProductIcon`/Nearest/缺图 null；`ModalController` 图标+布局+旧 API；`ShopView` 采购/货架 `productItemId` 与库存 `addProductIcon`/回退；摇杆/按钮像素层+事件/API/常量；Painter 仅 rect+fill；WorldView/顾客/员工标签层与重排、动画锚点保留；`GameBootstrap`/HUD 未改；新 TS 的 `.meta` 合法唯一 |
| 合计 | **46** | 另：TASK-009E 既有 `CharacterAnimationSheets.test.ts` 3 项保持通过（未改其契约） |

辅助文件：`tests/integration/art/pngTestUtils.ts`（最小 PNG RGBA 解码器；非 `.test.ts`，不计用例）。

## 4. 检查结果（2026-12-24 00:52–00:55 +08:00，本机 CLI；未运行 Creator/H5）

- `npx vitest run`（全量，最终 01:00 快照）→ **79 文件 / 476 tests 全部通过，exit 0**（含并发 weather 用例、TASK-009E 动画、全部存档/经济/顾客/收银）。
- `npm run typecheck:core` → **exit 0，全部通过**（此前并发 weather 测试的 4 个 TS 错误已由 weather-core 修复；TASK-009F 相关 tests 的定向 `tsc` 亦 exit 0）。
- `npx vitest run --exclude 'tests/unit/weather/**' --exclude 'tests/integration/weather/**'`（排除并发 weather 用例，00:53 快照）→ **69 文件 / 376 tests 全部通过**（原 325 + 009F 46 + 并发队友新增 5）。
- `npm run validate:content` → **3/3 通过，exit 0**。
- 新增 6 个 009F 测试文件 + 既有动画/架构等：`npx vitest run tests/unit/art tests/unit/ui/PixelControlArt.test.ts tests/integration/art` → **49/49 通过**（46 新 + 3 旧动画）。
- `tests/unit/architecture/coreIndependence.test.ts` 曾因 weather 文件 `window` 字样失败，已由 weather-core 修复并通过（本任务未改该文件）。
- 定向严格类型检查（临时 tsconfig：strict + noUncheckedIndexedAccess + exactOptionalPropertyTypes；仅排除既有 `playerNode` 未读/初始化告警）→ 修改/新增的 14 个 presentation 文件 **0 错误**；未写入仓库。
- 未运行：Cocos Creator GUI/构建、H5、微信真机、默认 Chrome（桌面 session 锁定）。**不宣称 H5 验收通过。**

> 说明：本任务期间另一 teammate（weather-core）在共享工作区持续落盘 TASK-010A 文件；上表区分了 009F 自身结果与最终并发快照。最终快照（01:00）全量 vitest 476/476 全绿、typecheck:core exit 0、validate:content 3/3。

## 5. 验收清单

- [x] 商品图标：登记表纯函数 + 10 商品覆盖（8 专属 + 2 复用）+ 真实 `SpriteFrame` 切帧/Nearest + 至少一个正式列表真实消费（本实现覆盖采购/货架/库存三处）+ 缺图回退纯文字 + 不出现 emoji/文字假图标
- [x] 摇杆/交互按钮暖木/深墨像素风：硬边 4px 阶梯、2–3 阶填充、描边、内环/金边、高光/暗部；“交互 E” 28px 奶油字 + 2px 深墨描边
- [x] 触摸几何/状态/公开 API 兼容：190×190、半径 68、旋钮 56/行程 68、190×76；bind/reset/事件/queueInteract 不变；不依赖新素材
- [x] 世界层：背景 < 角色（y 降序）< 全部标签；HUD/Title 不受影响；TASK-009E 动画语义/帧/锚点/控制器未改；限制已记录
- [x] HUD 可读性复核（结论：无需修改）
- [x] 新增 TS 资产健康 `.meta`（5 个，TypeScript importer、UUID 唯一，已测）；未改 `settings/`、`library/`、`CharacterAnimationSheets.test.ts`
- [x] 纯 TS/可运行单测：`ProductIconRegistry`、`ProductIconLayout`、`WorldDepthOrder`、`PixelControlArt`、图集契约、接线
- [x] `validate:content` 通过；**全量 vitest 476/476 全绿**；**`typecheck:core` exit 0**
- [ ] **H5 实机验证**（锁屏）：控件像素观感/触摸拖动/按钮命中/按钮文字描边；采购/库存/货架三处图标对齐/无重叠/缺图回退；角色互相穿插排序、标签置顶、玩家名牌不丢、传送/离店后无残留标签；HUD 小屏；存档/收银回归 —— **待补**
- [ ] 400px 级极窄窗口视觉复核（图标自动回退已由布局/单测覆盖，未目视）

## 6. H5 待补验收步骤（桌面解锁后）

1. 用 Creator 3.8.8 打开 Preview（`http://127.0.0.1:7456`），1280×720 开始新游戏；确认底部摇杆底盘/旋钮、右下“交互 E”键帽为暖木+金边像素风；拖动摇杆四向/对角：旋钮像素跟随、松手回中；点击交互按钮与按 E 行为一致（入队一次）。
2. 走到货架/收银台/库存交互点打开：**采购**（左列 10 行行首 32×32 图标、文字不压图标、行高 32 时仍清晰）、**库存管理**（对应图标在名称左侧、两列不重叠）、**货架管理**（补货与定价页列表行图标；窄窗口应自动回退纯文字）；选中/翻页/滚动/刷新后图标仍正确、无残留。
3. 在店内让顾客经过玩家前后/员工附近：角色前后按 y 排序、玩家/员工/顾客名牌与场景标签始终在最上层、无“你”字被盖住；顾客离店后名牌随节点销毁。
4. 截取 H5 截图（采购/库存/货架、摇杆拖动、角色前后）并在 `docs/evidence/TASK-009F/README.md` 登记文件名与时间；再跑 `npx vitest run`、`npm run typecheck:core` 全绿后由 root 标记验收。
5. 若发现图标偏位/文字截断，只需调 `ProductIconLayout` 常量（`PRODUCT_ICON_BUTTON_MIN_WIDTH` / `INSET` / `GAP` / 库存 gap）或用 `ModalController.addProductIcon` 位置；无需改控制器逻辑。

## 7. 风险 / 已知限制 / 未做

- **无建筑前景遮挡**：单张底图，角色不能“走到货架后”；仅角色互排 + 标签置顶。需要额外前景遮罩素材才可做真正遮挡（未做，避免伪造/大改）。
- **标签永远置顶**：角色走到长文本标签下方会被文字短时盖住（优先保证标签可读）；若后续认为干扰，可给标签降 alpha/改描边位置，不改排序结构。
- **按 y 排序仅用脚底节点 y**：高 y 在后符合现有 3/4 俯视场景；同 y 稳定按原顺序。未按脚底包围盒/障碍做“半遮挡”精排。员工固定，不参与移动排序。
- **商品图标复用**：橡皮→作业本（cell 6）、口香糖→饼干（cell 4）为 manifest 的 exact:false 临时映射，语义近似；后续扩 5×2 图集只需在 `ProductIconRegistry` 增格（加 `PRODUCT_ICON_ATLAS` 宽/行或新格），UI/切帧自动跟随。作业本格内铅笔像素贴到 32px 格右缘（x=95），但相邻格 x=96..103 透明，测试已断言无跨格相邻不透明像素，32×32 切帧不会带出邻格。
- **导入设置**：`products.png.meta` 的 texture 导入 `minfilter/magfilter=linear`（原有设置，未改）；运行时 `PixelArtLibrary` 加载后对整图与切帧统一 `setFilters(NEAREST)+mip none+clamp`（沿用 TASK-009A 机制）；`getProductIcon` 切帧再次 `applyNearestFilter`。首帧前已 await `ensureLoaded`。H5 最近邻最终观感待截图确认。
- **图标显示门槛**：宽 <420 或高 <32 的按钮/矮行不显示图标并回退旧布局（货架左列在 <~1105 视口宽时回退；采购左列在极窄/极矮时回退）；库存行 `rowH<32` 回退。1280×720 默认三者均显示图标。这是有意的渐进增强，避免文字被裁切；如验收要求窄屏也显图，可再设计两行行高或缩图策略。
- **控件外观**：纯 Graphics 矩形层（不是贴图），首次 bind 约 ~330+59+79 个矩形；一次性绘制，性能可忽略；无新 UI 素材。旧蓝青描边圆环已移除。摇杆满推时旋钮半径 28 + 行程 68 = 96，比 95 触摸半宽多 1px（旧实现 28+68 也如此），未改。
- **HUD**：仅静态复核，未改；H5 小屏/刘海/微信胶囊仍需目视。
- **未做**：角色/员工重画；新 UI 贴图；完整 5×2 商品图集；货架/柜台前景遮挡；H5 截图/GIF；`ROADMAP`/`initialization-manifest`/`docs/art/ASSET-CATALOG` 更新（不在本任务写作用域，由 root 集成处理）；未 `git add/commit/push`。

## 8. 变更文件清单

**新增（5 TS + 5 .meta）**：`presentation/art/ProductIconRegistry.ts(.meta)`、`presentation/art/ProductIconLayout.ts(.meta)`、`presentation/input/PixelControlArt.ts(.meta)`、`presentation/input/PixelControlPainter.ts(.meta)`、`presentation/world/WorldDepthOrder.ts(.meta)`

**修改（8 TS）**：`presentation/art/PixelArtLibrary.ts`、`presentation/ui/ModalController.ts`、`presentation/shop/ShopView.ts`、`presentation/input/VirtualJoystick.ts`、`presentation/input/VirtualInteractButton.ts`、`presentation/world/WorldView.ts`、`presentation/customer/CustomerWorldView.ts`、`presentation/employee/EmployeeWorldView.ts`

**新增测试（6 + 1 helper）**：`tests/unit/art/{ProductIconRegistry,ProductIconLayout,WorldDepthOrder}.test.ts`、`tests/unit/ui/PixelControlArt.test.ts`、`tests/integration/art/{ProductIconAtlas,Task009FArtWiring}.test.ts`、`tests/integration/art/pngTestUtils.ts`

**文档/证据**：`docs/tasks/TASK-009F.md`、`docs/evidence/TASK-009F/README.md` 与 3 张离线示意 PNG（见证据 README；**非 H5 截图**）。

**未改**：`assets/scripts/presentation/animation/*`、`ShopUiController.ts`、domain/application/infrastructure、存档/随机/经济/订单、`GameBootstrap.ts`、`ClockDebugView.ts`、`settings/`、`library/`、`CharacterAnimationSheets.test.ts`、`assets/resources/art/**`（含 `products.png` 及其 `.meta`）、`assets/resources/configs/**`。未运行任何 git 写操作。


## 7. 解锁后的 H5 补证（2026-12-24 19:30，TASK-009G 之前）

- `docs/evidence/TASK-009F/h5/02-inventory-product-icons.png`：库存管理 H5 实机，10 个商品全部显示 32×32 真实图集图标（8 专属+2 复用），无重叠；暖木底板。
- `docs/evidence/TASK-010B/h5/01-spring-morning-game.png`：H5 新游戏实图显示 009F 暖木/金/墨像素摇杆与“交互 E”键帽；与 009E 动画、010B 季节环境共存。
- 采购/补货/定价页当前旧 navy 行与暖木底板冲突，用户反馈 UI 不好，已按架构师 TASK-009G 改版（见 [TASK-009G](TASK-009G.md)）；改后复验截图在 `docs/evidence/TASK-009G/after/`。
- 仍未专项验证：触摸拖动摇杆、窄屏按钮回退、世界层遮挡目检；微信真机未测。
