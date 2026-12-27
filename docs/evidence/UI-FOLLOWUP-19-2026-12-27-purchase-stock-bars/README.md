# UI-FOLLOWUP-19 — 采购 UI 再设计：仅剩库存/已选 + 右侧全库存进度条（TASK-017）

日期：2026-12-27 16:02–16:20（Asia/Shanghai）。关联任务：[TASK-017](../../tasks/TASK-017.md)（16:05 先立计划并单独提交 `0eecca3`，随后实施）。

## 0. 用户要求（原文）
> “另外改一下这个采购的 UI，就是左边图标，然后是标签，然后是采购价，然后后边你就直接写一个已选多少就行，不用把缺货多少放上去，这个没有什么意义。你可以列列一个仅剩库存，不要写缺货。你可以在已选商品那个地方把当前所有库存的条目列出来，然后用一个，呃类似于像进度条一样的东西显示出当前的库存，然后你购买的东西就在那个进度条上面再换一种颜色的条，然后在上面在原来的进度条上面做一些增长，这样的话就可以可视化的看出来每一种库存就是我们现在到底有多少东西，并且买了之后补充完之后现在的库存是什么状态。我跟你说让你做的东西，你要先列一些文件，以防止就是我们做的这些东西没有历史记录。”

## 1. 改前 → 改后

| | 改前（TASK-016 末，证据18） | 改后（TASK-017） |
|---|---|---|
| 左列每行 | 图标｜名称｜采购价｜**缺货/库存不足/库存充足 N**｜已选 N；缺货还有珊瑚条/珊瑚字 | 图标｜名称｜采购价｜**仅剩库存 N{unit}**｜**已选 N**；无“缺货/库存不足/库存充足”字样，无缺货珊瑚样式（选中木底金边保留） |
| 右列位置 | `已选商品 · N种 · M件`：只列已选；空态“尚未选购商品”；每行小计/−/+/移除 | `库存进度 · 已选 N种 · M件`：**全部 10 条库存**（不受左列分类筛选影响）；每行 `现有 X → 购后 Y{unit}` + 进度条；**薄荷段=当前库存，金色段=本次购买增量**（紧接当前段向右增长）；normal 10 条全显；底部图例 `当前库存 / 本次购买 / 按总容量 320 件计` |
| 编辑路径 | 右侧购物车 −/+/移除 + 底部抽屉 | **点击左列或右侧任意行 → 底部抽屉**（−/输入/+/10/50/满/清）；`清空清单`/`确认采购` 不变；compact 右列内部滚动 |
| 刻度 | — | 统一 `stockReferenceQuantity = 仓库200 + 3×货架40 = 320 件`；`现有`、`购后` 超刻度时截满条，数字仍显示真实值 |

改前截图：`before-01-old-purchase-ui-all-10-visible-1280x720.png`（左列缺货、右侧尚未选购）、`before-02-old-cart-empty-drawer-1280x720.png`。
改后截图：见 §3。

## 2. 实现（文件与口径）
- `assets/scripts/presentation/shop/ShopUiController.ts`：`PurchaseViewModel` 新增只读 `stockReferenceQuantity`（= `procurementReference` 320）；业务方法/校验/草稿语义未改。
- `assets/scripts/presentation/shop/ShopLayout.ts`：新增 `SHOP_STOCK_ROW_HEIGHT`（normal 32 / compact 28）、`layoutPurchaseStockRow(rowWidth, compact)`、`purchaseStockBarWidths(trackWidth, current, added, scale)` 纯函数（几何/截满/最小2px 可单测）。
- `assets/scripts/presentation/shop/ShopProductRow.ts`：采购行改 `resolveShopRowStyle(undefined, selected)`（无缺货珊瑚条/珊瑚字）；`Status` → `Stock`，文案 `仅剩库存 ${owned}${unit}`；`已选 ${selected}` 保持最右；移除 `availabilityLabel` 采购使用。
- `assets/scripts/presentation/shop/ShopCartPanel.ts`：原地重写为“库存进度”总览（保留 `PurchaseCartScroll` 节点名、`initialOffset/onScroll`）：列 `view.lines` 全 10 条；`StockRowBg / StockName / StockValue / StockBarTrack / StockBarCurrent / StockBarAdded`；点击行 `onSelectItem(itemId)`；normal 底部图例，compact 省略图例。
- `assets/scripts/presentation/shop/ShopView.ts`：`addShopCartPanel` 改传 `onSelectItem: (itemId) => this.act(() => this.controller.selectPurchaseItem(itemId))`；去掉旧 `onStep/onRemove` 接线（抽屉仍有 −/+/快捷键，清空清单仍在）。
- 未改：经济/采购校验/库存数量、价格、订单、存档结构、设置、货架/定价 UI、015F 移动/动画、TASK-016 采购列表行高/滚动方向。

## 3. 真实 H5 实测（1280×720，重启 Creator 后；headless Chrome 加 `--mute-audio`）
| 步骤 | 结果 |
|---|---|
| 点“全部”，无已选（`after-01-all-inventory-empty-1280x720.png`） | 左列 10 行全部为 **仅剩库存 0{unit} / 已选 0**；`缺货`=0、`库存不足`=0、`库存充足`=0；右列 **10 条**（标题 `库存进度 · 已选 0 种 0 件`），全为 `现有 0 → 购后 0{unit}` 空条；右列视口 `536..212`（324），10 行 `536..504` … `248..216` 全部完整可见；图例 2 项可见 |
| 选 瓶装水12 / 辣条4 / 袋装方便面3（`after-02-selected-bars-1280x720.png`） | `cart=3, draft=19`；左列对应 `已选 12/4/3`；右列对应 `现有 0 → 购后 12瓶/4袋/3袋`；**金色段宽 16.35 / 5.45 / 4.09 px**（320刻度）；其余 7 条仍 `0→0` 空条；无“缺货”字样 |
| 左列切 `食品饮料` | 左列 `visible=7`（分类筛选正常），右列仍 **10 条**（全库存，不受筛选影响）；切回 `全部` |
| 点击右列 `作业本` 行（`after-03-right-click-drawer-1280x720.png`） | `selectedItemId=item_exercise_book`，左列列表缩为 330 高、底部抽屉出现；右列仍 10 条；左侧/右侧 `作业本` 行均木底金边 |
| 真实点抽屉快捷键（`h5-interact.txt`） | 点瓶装水行→抽屉；点 `10` → `qty=10`、金色段 13.63px；点 `满` → `qty=200`、金色段 272.5px；点 `清` → qty0、取消选中、金色段消失 |
| 确认采购（`after-04-after-purchase-stock-1280x720.png`） | 成功：支出 ¥21.35，商品入仓库；wallet ¥1000→¥978.65；`owned` 水12/辣条4/面3，`cart=0`，`draft=0`；右列 `现有 12 → 购后 12瓶` 等，**薄荷段 16.35/5.45/4.09px，无金色段**；左列仅剩库存 12/4/3、已选0；状态即时刷新 |
| compact 1280×559（`compact-after-05-stock-scrolled-bottom-1280x521.png`，canvas 实测 1280×521） | 右列 `PurchaseCartScroll` 视口 `337..144` 高193，内容 10×28=280，滚轮到底 `scroll=87`（max）；末行口香糖 `172..144` 紧贴视口底、完整可见；顶部从薯片行开始、无空白；图例0（紧凑省略）；左列仍可滚动 |
| 控制台 | 无异常（`ERRS []`） |

数值原始记录：`measurements.json`；完整状态/几何日志：`h5-verify.txt`、`h5-interact.txt`。

## 4. 测试与验收
- `tests/unit/ui/ShopLayout.test.ts`：新增 TASK-017 几何 3 项（正常/compact 行布局与无重叠；10×32≤324 全显 vs 10×28>231 滚动；320 刻度条宽、超刻度截满、极小段2px）。
- `tests/unit/shop/PurchaseCartView.test.ts`：断言 `stockReferenceQuantity=320`。
- `tests/integration/ui/ShopViewWiring.test.ts`：新增 TASK-017 源码接线断言（仅剩库存/已选、去缺货、库存进度、StockBarCurrent/Added、图例、onSelectItem、无旧 CartMinus/空态），更新旧 removePurchaseLine 接线断言。
- 全量：见 `final-test.txt`（120 文件 / **872** 项）、`final-tsc.txt`（0）、`final-validate.txt`（3/3）。
- 未 commit 的 Creator 自动 `.meta` / `settings/v2` 未纳入提交。

## 5. 截图清单
- before：`before-01-old-purchase-ui-all-10-visible-1280x720.png`、`before-02-old-cart-empty-drawer-1280x720.png`
- after：`after-01-all-inventory-empty-1280x720.png`、`after-02-selected-bars-1280x720.png`、`after-03-right-click-drawer-1280x720.png`、`after-04-after-purchase-stock-1280x720.png`
- compact：`compact-after-05-stock-scrolled-bottom-1280x521.png`
