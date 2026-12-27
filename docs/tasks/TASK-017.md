# TASK-017 — 采购 UI 再设计：精简行信息（仅剩库存 / 已选）+ 右侧全库存进度条

状态（2026-12-27 16:20）：**已完成并实测通过**（16:05 先立计划并单独提交 `0eecca3`，随后实施）。本文件先于代码改动建立，用于固定用户需求、设计口径、文件清单与验收标准，避免没有历史记录。

## 0. 用户原话（2026-12-27 16:02）
> “另外改一下这个采购的 UI，就是左边图标，然后是标签，然后是采购价，然后后边你就直接写一个已选多少就行，不用把缺货多少放上去，这个没有什么意义。你可以列列一个仅剩库存，不要写缺货。你可以在已选商品那个地方把当前所有库存的条目列出来，然后用一个，呃类似于像进度条一样的东西显示出当前的库存，然后你购买的东西就在那个进度条上面再换一种颜色的条，然后在上面在原来的进度条上面做一些增长，这样的话就可以可视化的看出来每一种库存就是我们现在到底有多少东西，并且买了之后补充完之后现在的库存是什么状态。我跟你说让你做的东西，你要先列一些文件，以防止就是我们做的这些东西没有历史记录。”

## 1. 改前现状（2026-12-27 16:04 代码/H5 核对）
- 采购左列每行 5 段：`32px图标 | 商品名 | 采购价 | 缺货/库存不足/库存充足 N{unit} | 已选 N`；`stockStatus=out` 时还有左侧 4px 珊瑚条、珊瑚状态字（`resolveShopRowStyle` + `availabilityLabel`）。
- 右列 `已选商品 · N 种 · M 件` 只列 `cartLines`（selectedQuantity>0），含小计、−、+、移除；无已选时是“尚未选购商品”空态；不显示其它库存条目，也没有库存条。
- `PurchaseViewModel.lines` 已有全部商品（10 项）的 `ownedQuantity / selectedQuantity / unit / stockStatus`；`getPurchaseView` 内已有 `procurementReference = warehouseCapacity + shelfCapacity×shelfContainerIds.length = 200+40×3 = 320` 作为总库存参考容量（当前仅用于 stockStatus，未暴露给视图）。
- 采购行行高/列表（TASK-015F-10/016 后）：1280×720 无抽屉“全部”10 行全显（38/36），抽屉/compact 内部滚动 + 方向已修。

## 2. 目标设计（本任务口径）
### A. 左列采购行（`ShopProductRow.addPurchaseProductRow`）
- 顺序：**图标 → 商品名 → 采购价 → 仅剩库存 N{unit} → 已选 N**（`已选` 固定最右）。
- **删除“缺货/库存不足/库存充足”字样**；不再用 `availabilityLabel`；采购行不再用缺货珊瑚条/珊瑚字（`resolveShopRowStyle(undefined, selected)`，只保留选中木底金边）。
- `仅剩库存` 数值 = `line.ownedQuantity`（仓库+各货架总量，沿用现有 `itemQuantityInAllContainers` 语义），中性色；`已选` 仍为选中/未选中语义色。
- 不改行高/布局槽位：`layoutPurchaseRow` 现有 price/status/selected 槽位继续用（status 槽改显示仅剩库存，宽度 112 可容纳）。
- 不改采购数量/库存/经济逻辑；仅表现层。

### B. 右侧“已选商品”位置 → 全库存进度总览（`ShopCartPanel.addShopCartPanel` 原地重写）
- 标题：`库存进度 · 已选 N 种 · M 件`；**列全部 `view.lines`（全部商品/全部库存条目，10 条，不受左列分类筛选影响）**，不再只列已选。
- 每行（两行信息 + 一条进度条）：
  - 第 1 行左：商品名；右：`现有 X → 购后 Y{unit}`（Y=X+selectedQuantity；selected>0 时用金色，否则 muted）。
  - 第 2 行：横向进度条（圆角）：底轨=panelStroke；**当前库存=薄荷绿（mintStroke）**；**本次购买增量=金色（goldText）**紧接在当前段之后向右增长；`购后 = 现有 + 已选`，同一刻度下可直观看当前库存与买完后的状态。
  - 统一刻度：`stockReferenceQuantity`（= procurementReference 320 件；`PurchaseViewModel` 新增只读字段暴露）；`现有`/`购后` 超过刻度时截到满条，数字仍显示真实值。
  - 选中行（`selectedItemId`）深木金边；点击任意库存行→打开/切换该商品抽屉（与左列点行一致）；数量编辑仍由底部抽屉的 −/输入/+/快捷“10/50/满/清”完成；`清空清单`/`确认采购`/footer 不变。
  - 正常 1280×720 一行 32px：10×32=320 ≤ `cart.listHeight` 324 → **10 条全部可见**；compact 行 28px（10×28=280 > 231）→ 内部滚动；沿用 TASK-016 已修正的滚动方向。
  - 正常视口在面板底部空白区显示图例：`当前库存`（薄荷）、`本次购买`（金）、`按总容量 320 件计`；compact 空间不足时省略图例（标题/数字仍清晰）。
- 删除原购物车行的 −/+/移除按钮与“尚未选购商品”空态（改由全库存总览+点击行/底部抽屉承担编辑）；`添加/减少/清空/确认采购` 等 controller 语义不变。无已选时仍显示全 10 条当前库存（绿色段=当前库存，无金色段）。

### C. 非目标（明确不改）
- 不改经济/采购校验、库存数量、价格、订单、存档结构、`save` settings、角色移动/动画/美术、货架页/定价页 UI；不改 TASK-016 已修好的采购列表行高/滚动方向。
- 除新增只读 `stockReferenceQuantity` 外不改 `ShopUiController` 业务方法；不改 `resolveShopRowStyle`/`availabilityLabel`（货架/其它页面仍用）。

## 3. 计划改动文件（改前登记）
| 文件 | 计划改动 |
|---|---|
| `assets/scripts/presentation/shop/ShopUiController.ts` | `PurchaseViewModel` 新增只读 `stockReferenceQuantity`（= `procurementReference`，320）供进度条统一刻度；不改业务方法 |
| `assets/scripts/presentation/shop/ShopLayout.ts` | 新增 `SHOP_STOCK_ROW_HEIGHT`（32/28）、`layoutPurchaseStockRow()`、`purchaseStockBarWidths()` 纯几何/宽度函数（可单测） |
| `assets/scripts/presentation/shop/ShopProductRow.ts` | 采购行改 图标/名称/采购价/仅剩库存/已选；去 `availabilityLabel` 与采购行缺货珊瑚样式/条 |
| `assets/scripts/presentation/shop/ShopCartPanel.ts` | 原地重写为“库存进度”总览（全 10 条 + 当前/购买进度条 + 点击行 + 图例；保留 `PurchaseCartScroll` 滚动节点/initialOffset/onScroll） |
| `assets/scripts/presentation/shop/ShopView.ts` | 传 `onSelect` 给库存面板；移除旧 cart 的 `onStep/onRemove` 接线（抽屉/清空清单已覆盖编辑） |
| `tests/unit/ui/ShopLayout.test.ts` | 新增进度条行布局/条宽 clamp/行高 10 行适配测试 |
| `tests/unit/shop/PurchaseCartView.test.ts` | 断言 `stockReferenceQuantity` 暴露（320）及购后数量口径 |
| `tests/integration/ui/ShopViewWiring.test.ts` | 更新采购行/库存面板接线断言（仅剩库存/已选、购后、StockBar、点击行、无缺货字样），保留 TASK-016 回归 |
| `docs/tasks/TASK-017.md` | 本文件：先立计划，完成后补实测/结果/验收 |
| `docs/evidence/UI-FOLLOWUP-19-2026-12-27-purchase-stock-bars/` | 新增 before/after H5 截图、README、measurements、final-test/tsc/validate 日志（先建目录，后补内容） |
| `README.md`、`docs/ROADMAP.md` | 顶部加 TASK-017 最新状态与链接 |
| `tests/fixtures/initialization-manifest.json` | 同步 ROADMAP 新 sha |

## 4. 验收标准（完成后逐条实测）
1. **左列**（1280×720，点“全部”10 行）：每行依次为图标、名称、采购价、`仅剩库存 X{unit}`、`已选 N`；**采购页面不再出现“缺货/库存不足/库存充足”字样**；采购行无缺货珊瑚条/珊瑚字；选中行仍木底金边。
2. **右列全库存**：标题=库存进度；无论左列选“全部”或“食品饮料”，右列都列出全部 **10** 条；每行有名称、`现有 X → 购后 Y{unit}`、进度条（薄荷当前+金色本次购买）；初始全部 0 时 10 条空条；选 `瓶装水12 + 辣条4 + 袋装方便面3` 后对应 3 条金色增长，数字 `现有0→购后12/4/3`，其余 7 条保持 `0→0`；图例可见；10 条在正常视口全部可见。
3. **购买后状态**：确认采购（花费在余额内）→ 草稿清空 → 再开采购：瓶装水 `现有12→购后12`、辣条 `4→4`、方便面 `3→3`，薄荷段=新当前库存；其余仍 0；且 **无金色段/已选0**。
4. **交互**：点击右侧库存行能选中对应商品并打开底部抽屉；抽屉改数量后进度条/数字同步；`清空清单` 后回全 0；滚轮/拖拽在抽屉/compact 下正常（不回归 TASK-016）。
5. **compact 1280×559**：右侧 10 条可内部滚动到末条（口香糖）完整可见；无顶空；左列行仍全10可滚动；无控制台异常。
6. 全量 `test:core`、`typecheck:core`、`validate:content` 通过；证据截图/README/measurements 入库；本地 commit（不 push）。

## 5. 风险/回滚
- 采购页由“购物车明细 + 加减按钮”变为“全库存进度总览 + 抽屉编辑”；需在 README/说明中写清操作路径变化，避免用户找不到改数量入口。
- 进度条刻度用总仓储容量 320；数字永远显示真实 `现有/购后`，条满只截断视觉。
- 回滚：恢复上述 4 个 presentation 文件 + 控制器只读字段 + 测试/文档即可；无数据/存档 schema 变更。


## 6. 实施结果（2026-12-27 16:20）
### 实际落地（与 §2/§3 计划一致）
- `ShopUiController.ts`：`PurchaseViewModel` 新增只读 `stockReferenceQuantity` = `procurementReference`（320）；其余业务方法未改。
- `ShopLayout.ts`：新增 `SHOP_STOCK_ROW_HEIGHT`（32/28）、`layoutPurchaseStockRow`、`purchaseStockBarWidths`（纯函数 + 单测）。
- `ShopProductRow.ts`：采购行顺序 = 图标｜名称｜采购价｜**仅剩库存 N{unit}**｜**已选 N**；`resolveShopRowStyle(undefined, selected)` 去采购行缺货珊瑚条/珊瑚字；移除采购行 `availabilityLabel` 调用。
- `ShopCartPanel.ts`：`已选商品` 位置重写为 `库存进度 · 已选 N 种 M 件` 全库存总览（`view.lines` 全 10 条），每行 `现有 X → 购后 Y{unit}` + 进度条（薄荷当前 / 金色本次购买）、点击行选中开抽屉、normal 图例；compact 省略图例可滚动。保留 `PurchaseCartScroll` 节点名。
- `ShopView.ts`：`onSelectItem` 接 `selectPurchaseItem`；移除旧 cart `onStep/onRemove` 接线（抽屉 −/+/10/50/满/清 与 `清空清单` 仍在；真实点击已验证 10/满/清）。
- 未改：经济/采购校验、库存数量、存档结构、设置、货架/定价 UI、015F、TASK-016 行高/滚动方向。

### H5 实测结论（1280×720；headless Chrome `--mute-audio`；截图/数值见 evidence19）
- 初始“全部”：左列 10 行 `仅剩库存 0{unit}` / `已选 0`，**缺货/库存不足/库存充足 = 0**；右列 10 条空进度条全显（视口 324，行 32，首行 536..504，末行 248..216）；标题/图例可见。
- 选 水12 / 辣条4 / 面3：左列已选12/4/3；右列 `现有0→购后12/4/3`，金色段宽 **16.35/5.45/4.09px**；其余 7 条仍 0→0；左列切“食品饮料”时右列仍 10 条全库存。
- 点右列 `作业本` → 选中 `item_exercise_book` 并打开底部抽屉；左右两行均木底金边。
- 真实点抽屉 `10`→qty10/金段13.63px；`满`→qty200/金段272.5px；`清`→qty0/取消选中/金段消失。
- 确认采购成功（¥21.35）：水12/辣条4/面3入仓；`owned` 更新，`cart=0,draft=0`；右列变 `现有12→购后12` 等，薄荷段 16.35/5.45/4.09，**无金色段**；左列仅剩库存 12/4/3、已选0。
- compact 1280×559：右列视口193/内容280，滚轮到底 scroll=87（max）；末行口香糖 172..144 完整可见、顶部无空白；左列仍可滚。
- 全量 **120 文件 / 872 项通过**、tsc0、validate3/3（最终日志见 evidence19 `final-*.txt`）；控制台无异常。

### 证据
- 目录：[UI-FOLLOWUP-19-2026-12-27-purchase-stock-bars](../evidence/UI-FOLLOWUP-19-2026-12-27-purchase-stock-bars/README.md)
- 关键截图：`after-02-selected-bars-1280x720.png`（选3种、金条增长）、`after-04-after-purchase-stock-1280x720.png`（采购后薄荷库存）、`after-03-right-click-drawer-1280x720.png`（右列点行开抽屉）、`compact-after-05-stock-scrolled-bottom-1280x521.png`。
- 注意（操作路径变化）：右侧原购物车 −/+/移除按钮已由全库存进度总览取代；改数量请**点击左列或右列商品行 → 底部抽屉**（− / 输入 / + / 10 / 50 / 满 / 清），`清空清单`/`确认采购` 不变。`removePurchaseLine` 仍存在于 controller 及单测，但本页不再单独接“移除”按钮（抽屉“清”/设0可移除单行）。
