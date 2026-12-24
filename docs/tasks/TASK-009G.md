# TASK-009G 采购 / 补货 / 定价界面完成度收尾（P0 严格 + P1）

- **任务 ID**：TASK-009G（共享任务 `task-6`，owner：art-polish；架构师规格见 `docs/evidence/UI-PURCHASE-SHELF-2026-12-24/architect-reply-TASK-009G.md`）
- **状态**：**IMPLEMENTED + ARCHITECT-CONFIRMED（2026-12-24 20:39 架构师确认“TASK-009G 可交付，当前不需要阻塞性修改”；本地提交 `948710dd`）** — H5 实图/单测/类型检查/配置校验完成；非阻塞 P1 见证据；不宣称微信真机/用户人工验收通过（用户明确无需验收）
- **范围**：只改表现层 `assets/scripts/presentation/shop/`、`presentation/ui/`；测试 `tests/unit/ui`、`tests/integration/ui`、`tests/integration/art`；文档 `docs/tasks/TASK-009G.md`、`docs/evidence/TASK-009G/`。**未改** `ShopUiController`、domain/application/save/settings/library/其它 view/配置/ROADMAP/其它文档；未新增 PNG 素材、未装依赖、未做 git 提交。
- **相关**：[证据 README](../evidence/TASK-009G/README.md)（after 截图 + 测量记录）、[架构师规格](../evidence/UI-PURCHASE-SHELF-2026-12-24/architect-reply-TASK-009G.md)、[TASK-009F](TASK-009F.md)（商品图标接线）。

## 1. 架构师规格 → 实际落地

| # | 规格 | 落地 |
|---|---|---|
| 1 | 统一暖木深青 token；禁止旧 navy/cyan/酒红 | 新 `ShopThemeTokens.ts`：8 个指定 token 逐值一致 + 选中 #5C4B2D/暖白 #F4E7C7/禁用 #778187 等派生；`ShopView.ts` 内 `new Color(`/旧 RGB 字面量全部清除（接线测试断言）；其它页（库存/试营业/正式收银/账单）同步换 token |
| 2 | 缺货行不整行珊瑚/酒红，仅 4px 左条 + `[缺货]` | `resolveShopRowStyle`：普通行 `INK_ROW`、选中 `#5C4B2D`（缺货也一样）；缺货仅 `strip: CORAL_STATUS`（4px 左内条）+ 珊瑚状态字（选中深木底用提亮 `#FFC0AC`，≥4.5:1）；货架缺货/库存不足标签加深青小底保证对比 |
| 3 | 1280×720 安全区 modal 1244×648、body 462、footer 62、左 700 + gap 20 + 右 488 | `ShopLayout.computeShopLayout` 计算全部几何：offsetY +20、内容 -604..604、body 228..-234、footer -244..-306；单测逐值锁定（含屏幕坐标 112..574 / 584..646） |
| 4 | 顶部**唯一**摘要行（可用资金/仓库余量/合计+预计剩余）；compact 隐藏预计剩余 | 采购顶部一行三块 label，独占全宽；**修复**初版摘要右侧被购物车面板盖住的问题：两栏从摘要下方 `columnsTop=194` 起（cart 顶 194，摘要底 202），回归测试 `summaryOverlapsCart=false` |
| 5 | 7 分类 chip 一行（34/30h、gap 8、16px、选中金边深木） | `ShopFilterBar` + `fitChipBoxes`；全部/食品饮料/饮料/零食/食品/文教办公/文具；默认类别沿用 controller 语义（打开为“食品饮料”，未改控制器）；点“全部”= 10 行内部滚动 |
| 6 | 采购行 42/36h：图标 x+10 32×32、名称 x+54、右侧 14px 采购价/状态/已选；选中金边深木 | `ShopProductRow.addPurchaseProductRow` + `layoutPurchaseRow`：`iconX=left+26`、`nameLeft=left+54`（缺图 `x+14`）、价格/状态/已选右对齐固定列；整行 TOUCH_END 选中；复用 TASK-009F `PixelArtLibrary.getProductIcon`（缺图回退） |
| 7 | 编辑抽屉**固定在左栏底部**（不在列表内插入，不推行）+ 统一滑条 | `ShopQuantityEditor.addPurchaseDrawer`：信息行（名称·已选/最多）、−/数量/+/10/50/满/清、normal 辅助 10px 细滑条；抽屉与列表互不重叠（8px gap），行位置只由 index×rowHeight 决定。选中前后行 y 实测零位移（见证据）|
| 8 | 独立购物车面板（54/44 行、−/+ 36×36、移除 52×36、最多 6 行内部滚动、空态篮子+暖文） | `ShopCartPanel`：右上独立面板 `INK_PANEL`，标题 `已选商品 · N 种 · M 件`，行 `名称 ×数量 / 小计` + 3 按钮；normal 列表高 324=6×54（7 行起内部滚动），compact 231（5 行完整可见，第 6 行起滚动）；空态 `addShopBasketIcon` + “尚未选购商品 / 点击左侧商品展开数量编辑”；修复初版与摘要重叠 |
| 9 | footer：左清空清单、中轻提示/反馈、右确认采购；不重复摘要 | 清空清单（暖木 132×46）、居中 `采购数量 N 件 · 仓库占用 x/y`（有反馈则显示反馈，成功/错误分色）、`确认采购 · ¥X`（薄荷绿 300×52，文字带 2px 深墨描边）；三块不重叠且全在 footer 安全区 |
| 10 | 补货/定价：Tab、右上**单一**全店策略按钮 + 轻量文字切换、两行筛选（4 状态 + 7 类别，34/30） | 顶部 `补货`/`定价` Tab（148×36/132×32）；右上 `一键补货 · 参考价/保持价` 主按钮 + `改：保持售价/参考售价` 金色 link（保留 `toggleAutoRestockPricingMode` 与 `executeStoreAutoRestock` 语义，不再堆多按钮）；两行 chip 均单行不换行 |
| 11 | 补货列表 48/38 行高、缺货标签、右对齐 `仓12 · 架0 · 预留0`；右栏两行压缩数字 | `addShelfProductRow` + `layoutShelfRow`；详情 `货架 x/cap · 预留 x · 可用 x` / `仓库 x · 最多补 x · 补后仓库 x`；底部说明 14px（compact 12） |
| 12 | 补货分层操作：主 `补货上架` 160×48 薄荷；次 `填满草稿/10件/20件` 暖木；辅助 `输入数量/−/+/滑条` 深青；保留 一键补满/草稿 等全部语义 | `ShopShelfDetailPanel.addShelfRestockDetail`：薄荷滑条（实时预览草稿/数量/补后仓库/预计剩余）→ 次操作行 → 操作行 −/`输入数量`/+/`一键补满`/`补货上架`；`10件/20件`= `setShelfQuantity(min(max,10/20))`，`填满草稿`= max，`一键补满`= `fillShelfToCapacity`，`输入数量`= 数字键盘，`补货上架`= `restockSelected`（全部原语义） |
| 13 | **空态**（visibleItems 为空且非满）：右栏隐藏滑条与全部数量控件，只显示“当前筛选没有可补货商品 / 请切换‘已上架’或‘全部’查看商品” | 纯函数 `resolveShelfDetailMode`（`empty` 优先于旧 detail）→ `ShopEmptyState` 卡片；H5 实测空态无 `补货上架/一键补满/输入数量/10件/20件` 任一标签 |
| 14 | **满态**（isFull）：`货架已满 / 当前没有可补货空间` + 可点主按钮 `去定价页`（`setShelfTab("price")`）+ 提示“下架未预留商品后可释放货架位置”；不显示禁用堆 | `resolveShelfDetailMode` → `full` 优先；`ShopEmptyState` + 180×48 薄荷按钮 `去定价页`；H5 真实点击后 `tab=price` 且仍留 shelf 弹窗（证据） |
| 15 | 定价：独立“拟设零售价”信息卡（价格 + 预计单件毛利/毛利率 + dirty/低于成本）、当前售价行、统一滑条、快捷 `[进货价][参考价][参考价+20%][-¥0.01][+¥0.01]`、`下架未预留` 暖木警告 + `确认定价` 薄荷主操作（分层）、note 14px | `addShelfPriceDetail` + `priceQuoteLines`：`ShelfPriceQuoteCard`（`拟设零售价 ¥…`、`预计单件毛利 ¥… · 毛利率 …%`、`价签已更新/另有草稿`、低于成本红字提示）；当前售价 `当前售价 ¥… · 货架 x/cap · 可售 x`；统一 gold 滑条（实时重绘卡片，不整页重渲染）；5 个快捷按钮 + 输入数量；`下架未预留` 与 `确认定价` 同行分层；note 维持 14 / compact 12 |
| 16 | compact（viewHeight<640）：行 36、分类 30、抽屉 56、footer 52、购物车行 44、隐藏预计剩余与 10/50/小滑条；列表/购物车内部滚动；footer 固定 | `computeShopLayout` 第二套几何（modal 487/body 311/footer 52/详情卡 271…）；紧凑详情去 10/50/滑条只留 −/数量/+/满/清；`10/50`、`查看预计剩余` 等隐藏；`ShopView.resolveLayout()` 用 `view.getFrameSize()` 判定真实短视口（见 §2.3） |
| 17 | 保留原全部操作与错误/成功反馈、数字键盘语义、库存/试营业/正式收银/账单 | 采购/货架/定价转发全部原 controller 方法（接线测试逐项断言）；`renderNumericEditor` 重排到安全区（错误留层/取消不改草稿/确认后仍需提交）；库存行仍 `modal.addProductIcon`+`layoutInventoryProductIcon`；试营业/正式收银/账单保留所有原按钮/文案、换 token + compact 适配 |
| 18 | 验收：typecheck 0、测试全绿 | `npm run typecheck:core`=0；`npx vitest run` 86 文件 / 546 用例全通过；`npm run validate:content` 3/3 |

## 2. 实际变更

### 2.1 新增纯/表现模块（10 个 TS + 10 个 `.meta`，均 typescript/imported 唯一 uuid）

| 文件 | 职责 |
|---|---|
| `presentation/shop/ShopThemeTokens.ts`（纯） | token 值/hex→rgba/滑条 token/按钮 tone/字体规范；`resolveShopRowStyle`（缺货仅 strip+珊瑚字，绝不整行珊瑚）、`shopRowStatusTag`、`contrastRatio` |
| `presentation/shop/ShopLayout.ts`（纯） | 安全区、采购/补货/定价/数字键盘全部几何；`shopSliderGeometry`(12px 轨/28px 旋钮/2px 边/禁用 55% alpha)、`fitChipBoxes`、`layoutPurchaseRow/layoutShelfRow/layoutCartRow`、`resolveShelfDetailMode`、`shouldShowCartEmpty`、`computeShopLayout(w,h,compactOverride?)` |
| `presentation/shop/ShopUiPrimitives.ts`（cc） | `shopColor/shopHexColor`、`addShopBox/Label/Button/ProductIcon/BasketIcon/CrateIcon/Divider`、自定义 `addShopScrollArea`（Mask+content，拖动阈值 8px/滚轮/细滚动条，触摸拖动不触发行点击） |
| `presentation/shop/ShopFilterBar.ts` | 分类/状态 chip 条（选中金边深木、未选深青） |
| `presentation/shop/ShopProductRow.ts` | 采购行/货架行（真实图标 + 缺图回退、缺货 4px 条 + 标签 pill、右对齐数值、整行触摸） |
| `presentation/shop/ShopEmptyState.ts` | 空/满/无选择卡片（箱子图标、标题、提示、可选主按钮） |
| `presentation/shop/ShopQuantityEditor.ts` | 采购固定编辑抽屉（−/数量/+/10/50/满/清 + 辅助细滑条 + `refresh`） |
| `presentation/shop/ShopCartPanel.ts` | 独立购物车（空态、最多 6 行内部滚动、−/+/移除、返回钳制偏移） |
| `presentation/shop/ShopShelfDetailPanel.ts` | 补货详情/定价详情（统一滑条、实时刷新、全部操作、信息卡/note）；纯 helper `restockDraftSummary`/`priceQuoteLines` |
| `presentation/ui/ShopSliderControl.ts` | 统一滑条控件（金/薄荷，12px 轨、28px 暖白旋钮+2px 金边、禁用 #778187 55%、10px 辅助细滑条；`onInput/onCommit`） |

### 2.2 修改

| 文件 | 变更 |
|---|---|
| `presentation/shop/ShopView.ts`（重写 932→~900 行） | 三页新 UI 全部经上述组件；采购/补货/定价/库存/试营业/正式收银/账单/数字键盘/反馈；`ModalController` 安全区布局；只读 controller 视图并转发操作；未改任何业务判定。保留 `renderPurchase/renderInventory/renderShelf/renderCheckout/renderOfficialCheckout/renderOperatingFinance/renderNumericEditor` 方法名/顺序与 009F 库存图标接线 |
| `presentation/ui/ModalController.ts` | ① `public get bodyRoot(): Node`（ShopView 挂像素件）；② `addSlider` 委托 `addShopSlider`（库存/正式收银进度条等旧调用面兼容）；③ 禁用按钮/文字改中性深青/柔和字色（不再旧蓝） |
| `tests/integration/art/Task009FArtWiring.test.ts` | **未弱化**：仍断言 3 处图标接线 + 缺图回退；采购/货架产品图标断言从旧 `productItemId: line.itemId` 字面量更新为 TASK-009G helper 路径（`addPurchaseProductRow`/`addShelfProductRow` → `shopProductIconAvailable` → `addShopProductIcon` → `PixelArtLibrary.getProductIcon`；缺图 `hasIcon=false` → 名称 x+14）；库存 `modal.addProductIcon`+`layoutInventoryProductIcon` 原断言逐字保留 |

### 2.3 compact 与真实 1280×559 判定（关键说明）

- 纯布局：`computeShopLayout(1280,559)` → `compact=true`，modal 1244×487（上 16 / 下 56），body 147.5..-163.5（311），footer 52；采购行 36/分类 30/抽屉 56/购物车行 44；补货行 38；详情卡 271；数字键盘 12 键全部在 487 内。单测锁定所有区间/不重叠。
- **H5 预览差异**：Creator 预览在窗口变矮（1400×600）时仍把设计视口保持 1280×720 并把 canvas CSS 压扁（canvas buffer 1280×720、CSS 1280×559、`view.getVisibleSize()` 仍 1280×720、`view.getFrameSize()`=1280×559）。旧 compact 截图 03/08/09 正是这个压扁画面。
- 因此 `ShopView.resolveLayout()` 用 `view.getFrameSize()` 计算真实 frame 高（`frameHeight = viewport.width * frame.height / frame.width`）：
  - `frameHeight < 640` → 进入 compact（行 36 / 分类 30 / 抽屉 56 / footer 52…）；
  - 若 frame 高 < 设计视口高（预览 CSS 压扁，`squished`）→ 设计高度仍用 720，**以 compact 尺寸铺满可见画布**，避免二次缩小；
  - 真实 FIXED_WIDTH 短视口（`viewport.height === frameHeight === 559`）→ 用 559 布局（487 modal/311 body，单测覆盖）。
  - 1280×720 窗口：frame 高 720 → 标准布局，不受影响。
- 数字键盘/详情卡/空满态在 compact 下均单独留位（`ShopLayout.test.ts` 断言 error 行不压第一排键、滑条/次操作/主操作/note 不重叠、按钮留在卡内）。

## 3. 检查结果（实际命令与计数）

| 命令 | 结果 |
|---|---|
| `npm run typecheck:core` | **exit 0** |
| `npx vitest run` | **86 文件 / 546 用例全通过**（基线 83/506 → +3 文件 +40 用例） |
| `npm run validate:content` | **exit 0，3/3 通过** |
| 新增单测 | `tests/unit/ui/ShopThemeTokens.test.ts` 8；`tests/unit/ui/ShopLayout.test.ts` 24；`tests/integration/ui/ShopViewWiring.test.ts` 8 |
| 更新 | `tests/integration/art/Task009FArtWiring.test.ts` 12/12（语义覆盖保留） |
| H5 实拍/测量 | 见 [证据 README](../evidence/TASK-009G/README.md) 与 `after/capture-measure.json`（全部 8 状态 + 补充态） |

**H5 真实验证（CDP 9223 + Preview 7456，1280×720 默认窗口 1400×813；compact 为 1400×600 → frame 1280×559）**：
- 见证据 README“实测结果”：摘要右标签可见且不与 cart 重叠、选中前后行 y 零位移（`rowShift=0`）、compact 无 footer/抽屉压行、空态无 disabled 控件、满态 `去定价页` 与 `定价`/`全部`/`辣条` 行真实点击全部生效（`errors=[]`）。after 图 12 张 + `capture-measure.json`。
- **未验证/限制**：仅 Chromium 159 预览（非真机/微信小游戏/高 DPR/刘海屏）；触屏拖动/滚轮滚动在 H5 中通过实际动作验证（见 README），iOS 惯性滚动未接；试营业/正式收银/账单/库存只做回归 smoke（视觉换 token + 未越界），未逐状态重拍；P1 的“改前/改后并排图”如来不及生成则只做证据表对照。未运行项目构建（按任务约束不动构建产物）。

## 4. 兼容性与风险

- `ShopUiController` 与 domain/application 零改动：采购/补货/定价/数字键盘/确认/提交全部走原方法，失败/成功反馈仍来自 controller；存档与配置无影响。
- 新增 `.meta` 由手工按 Creator 4.0.24 既有 typescript 模板生成（uuid 唯一）；Creator 重启后已重新编译预览并成功载入（见 README）。
- 滑条/滚动/按钮均用 Graphics + cc 节点，无新依赖/新图集；`PixelArtLibrary.getProductIcon` 仍为唯一商品图标来源（缺图回退纯文字）。
- 已知取舍：① 采购默认类别沿用 controller `openPurchase` 语义（食品饮料），不是“全部”；② compact 补货车可视 5 行完整 + 第 6 行起内部滚动（normal 6 行）；③ 预览 canvas 被 CSS 压扁是预览器行为，用 frame 高判定 compact 并在 720 设计高铺满可见画布，真实 559 视口则用 559 布局；④ 主按钮文字加 2px 墨描边提升对比（MINT_ACTION 上纯文字对比 3.66:1）。
- P1：`去定价页`、购物车 >6 行内部滚动、右对齐数值栏、compact 状态、before/after 对照证据已做；并排合成图（若时间允许）见 README。

## 5. 人工验收步骤

1. 打开预览 `http://127.0.0.1:7456`，`开始新游戏` → 进入便利店/农贸市场采购（或脚本 `shopUi.openPurchase('supplier_market')`）。
2. 采购：默认/点“全部”→ 7/10 行；选“辣条”确认底部抽屉固定、商品行不跳；调数量/10/50/满/清/滑条；右侧购物车行 −/+/移除；确认采购后反馈与余额/占用变化。
3. 货架：空仓开文具货架 → 空态无禁用控件；买 46 件开零食货架 → 补货草稿 8/滑条/10/20/填满草稿/一键补满/补货上架；满 40 后 → 货架已满 + 去定价页可切；定价页验证拟设零售价卡、滑条、5 快捷价、下架未预留、确认定价。
4. compact：窗口调到约 1400×600（frame 1280×559）→ 行 36 / 分类 30 / 抽屉只留 −/数量/+/满/清 / 摘要隐藏预计剩余 / footer 固定；列表与购物车内部滚动；无重叠。
5. 截图对照：`docs/evidence/TASK-009G/after/` vs `docs/evidence/UI-PURCHASE-SHELF-2026-12-24/`。

## 6. 待确认问题 / 下一步

- 待确认：采购默认是否应固定“全部”（当前 controller 语义为食品饮料）；compact 下购物车 5 行可视是否可接受（normal 为 6 行）。
- 下一步：root 集成时复核 after 截图与测量、决定是否补并排对比图/真机验证。


## 6. 改后回传与架构师确认（2026-12-24 20:37–20:39）

- 主代理通过同一 Codex 会话上传 8 张改后实机截图（采购已选+固定抽屉+购物车、compact 采购、补货空态、补货有库存、满态+去定价页、定价、compact 补货、compact 定价），附真实点击/测量/测试结果；架构师 20:39 回复原文归档于 [architect-confirmation-2026-12-24.md](../evidence/TASK-009G/architect-confirmation-2026-12-24.md)。
- **结论**：架构师确认 **TASK-009G 可交付，当前不需要阻塞性修改**；本地提交 **`948710dd`** 可作为 TASK-009G 交付版本。
- **非阻塞 P1（保留，未做）**：① 采购列表 clipRect 下边界提前至抽屉上方（当前抽屉视觉上遮住列表底部可见行边缘，逻辑无问题）；② 补货/定价 compact 后续补一次滚轮/拖拽滚动断言；③ 库存/试营业/正式收银/账单补拍（仅 token/compact 适配，无需再改布局）。改前改后合成图、微信真机/DPR 均非交付阻塞项。
- 解锁后 H5 证据 + 009G before/after/确认文档提交：`c80efba0`（H5 补证/改前图/架构师请求与规格）、`948710dd`（009G 代码/测试/after/任务文档）；本确认与主文档同步由 root 后续提交。
