# TASK-009G 证据：采购 / 补货 / 定价 UI 收尾（after 截图 + H5 实测）

- 任务：[`docs/tasks/TASK-009G.md`](../../tasks/TASK-009G.md)
- 架构师规格：[`../UI-PURCHASE-SHELF-2026-12-24/architect-reply-TASK-009G.md`](../UI-PURCHASE-SHELF-2026-12-24/architect-reply-TASK-009G.md)
- 改前截图（架构师/lead 采集）：`../UI-PURCHASE-SHELF-2026-12-24/01..09-*.png`
- 改后截图：`after/`（本目录）
- 原始测量：`after/capture-measure.json`（脚本输出；含每张图尺寸、边界框、标签列表、点击结果、控制台错误）
- **架构师确认**：[architect-confirmation-2026-12-24.md](architect-confirmation-2026-12-24.md) — 20:39 “确认：TASK-009G 可交付，当前不需要阻塞性修改”；本地交付版本提交 `948710dd`（非阻塞 P1 见确认文档）

## 1. 改前 → 改后对照

| 问题（改前） | 改后证据 |
|---|---|
| 01 采购默认：整行酒红、重复摘要、分类换行、行右侧挤 | `after/01-purchase-default-1280x720.png`：统一 token、顶部单行摘要（右对齐合计可见）、7 分类一行、缺货仅 4px 珊瑚条+珊瑚状态字；`after/01b-purchase-all-1280x720.png`：全部 10 行内部滚动 |
| 02 已选：编辑条插进列表顶部、行被顶开、10 行穿 footer、购物车无面板 | `after/02-purchase-selected-drawer-cart-1280x720.png`：编辑抽屉固定在左栏底部（不插列表）、行 y 零位移（实测 `rowShift=0`）、独立购物车面板、footer 固定；摘要不再被 cart 遮挡（`summaryOverlapsCart=false`） |
| 03 1280×559 严重溢出/footer 压行 | `after/03-purchase-compact-selected-cart-1280x559.png`、`after/03b-purchase-compact-default-1280x559.png`：compact 行 36/分类 30/抽屉 56/footer 52，隐藏 10/50 与小滑条、隐藏预计剩余，列表与购物车内部滚动，无 footer 压行 |
| 04 空补货：右栏仍显示整排禁用控件 | `after/04-shelf-restock-empty-1280x720.png`：右栏空态卡（“当前筛选没有可补货商品 / 请切换“已上架”或“全部”查看商品”），无滑条/无 `补货上架/一键补满/输入数量/10件/20件` 标签（实测均为 false） |
| 05/06 补货：按钮层级/数字行冗长；无全店策略单按钮 | `after/05-shelf-restock-populated-1280x720.png`：两行筛选（4 状态+7 类别）、48px 行、`[缺货]` pill、右对齐 `仓x · 架y · 预留z`；右栏两行压缩数字 + 拟补草稿 + 滑条 + 分层操作（薄荷主操作 / 暖木次操作 / 深青辅助）；右上单一“一键补货 · 参考价”+ 轻量“改：保持售价” |
| 满态（新要求） | `after/06-shelf-restock-full-1280x720.png`：40/40 → “货架已满 / 当前没有可补货空间 / 下架未预留商品后可释放货架位置” + 可点主按钮“去定价页”；无禁用控件堆；真实点击“去定价页”后 `tab=price`（`after/07b-shelf-price-after-go-1280x720.png`，`goPrice` 实测） |
| 07 定价：信息层次弱、快捷价挤 | `after/07-shelf-price-populated-1280x720.png`：独立“拟设零售价”信息卡（预计单件毛利/毛利率/dirty/低于成本提示）+ `当前售价 ¥… · 货架 x/cap · 可售 x` + 统一金滑条 + 5 快捷价（进货价/参考价/参考价+20%/-¥0.01/+¥0.01）+ 输入数量 + `下架未预留`（暖木警告）/`确认定价`（薄荷主操作）分层 + 14px note |
| 08/09 1280×559 补货/定价溢出 | `after/08-shelf-restock-compact-1280x559.png`、`after/09-shelf-price-compact-1280x559.png`：compact 行 38、分类 30、清单/详情/操作/说明均在卡内不重叠 |

## 2. 采集方式（真实 H5，不改测试替身）

- 运行中的 Creator 3.8.8 预览：`http://127.0.0.1:7456`（`curl` 200），CDP：`9223`（Chromium 159 headless，`Emulation` 可设窗口）。
- 脚本（临时，不入库）：`/tmp/g009-capture.mjs`（`/tmp/cdp-lib.mjs`）——仅通过 CDP 驱动真实预览：`Page.reload({ignoreCache:true})` → 点菜单“开始新游戏/确认开始新游戏”（真实鼠标事件）→ 调真实 `GameBootstrap.shopUi` 公开操作设置状态（如 `openPurchase('supplier_market')`、`openShelf('shop_shelf_snacks')`、`setPurchaseQuantity`、`selectShelfItem`、`submitPurchase`、`restockSelected`，不直接改状态对象）→ `b.shopView.render(); b.refreshHud()` → `Page.captureScreenshot` 裁剪 canvas。
- 1280×720：默认窗口 1400×813 → canvas 1280×720（`view.getVisibleSize()`=1280×720，`getFrameSize()`=1280×720）。
- compact：`Emulation.setDeviceMetricsOverride({width:1400,height:600})` + reload → canvas **1280×559**。**重要**：Creator 预览此时仍保留 1280×720 设计视口并把 canvas CSS 压扁（`getVisibleSize()` 仍 1280×720，`getFrameSize()`=1280×559）——旧 03/08/09 截图即此状态。`ShopView.resolveLayout()` 用 `view.getFrameSize()` 得到真实 frame 高 559 → `compact=true`；因为预览压扁时设计高仍 720，以 compact 尺寸（36/30/56/52…）铺满 720 设计高；真实 FIXED_WIDTH 559 视口则走 `computeShopLayout(1280,559)`（487 modal / 311 body，单测覆盖）。**未修改引擎/Canvas/GameBootstrap**。
- 所有 UI 为 cc 节点；测量用 `UITransform.getBoundingBoxToWorld()`（设计坐标，y 向上）。
- 错误监听：`Runtime.exceptionThrown` + `Log.entryAdded`；最终 `errors=[]`（采集脚本写入 `capture-measure.json`）。

## 3. H5 实测结果（`after/capture-measure.json`）

### 3.1 点击/交互（真实鼠标事件，非仅 controller 调用）
- 菜单“开始新游戏 / 确认开始新游戏”：成功进入新局（`runtime=true, menu=false, money=100000, wh=0`）。
- 采购点“全部”：`cat=null, visible=10`（`purchaseAll`，10 行：瓶装矿泉水…口香糖）。
- 点“辣条”行：`selectedItemId=item_spicy_snack`（`rowClick.selectedAfterClick`，真实 TOUCH_END）。
- 点“定价”Tab：`tab=price, visible=10, selected=瓶装矿泉水`（`priceTab`）。
- 满态点“去定价页”：`modal=shelf, tab=price, isFull=true, visible=10`（`goPrice`）。
- compact 点“定价”Tab：`modal=shelf, tab=price, visible=10`（`priceCompact`）。
- 最终采集 `Runtime.exceptionThrown` + `Log.entryAdded` 错误数 = **0**（`capture-measure.json.errors=[]`）。
- 注：首次采集时真实点击全部失效并弹出引擎 Error 覆盖层 —— 根因是 `ShopFilterBar` chip 节点注册 `TOUCH_END` 却缺 `UITransform`，`PointerEventDispatcher._sortPointerEventProcessorList` 读 `cameraPriority` 抛 `TypeError`；已在 `ShopFilterBar.ts` 补 `UITransform` 并加接线回归测试，重启编译后重拍（本目录所有图/测量均为修复后版本）。

### 3.2 摘要/购物车重叠回归（lead 发现）
- 改前初版：cart 从 bodyTop 起 → 盖住右上“本次合计”。
- 改后实测（1280×720）：`summaryLabel` 世界框 `x=824..1244, y=582..608`；`PurchaseCartPanel` `x=756..1244, y=146..574`；`summaryOverlapsCart=false`，`summaryAboveCart=true`，`summaryInContent=true`。
- compact：summary `x=824..1244, y=421..447`，cart `x=756..1244, y=136..413`；`summaryOverlapsCart=false`；`hasProjected=false`（compact 只留“本次合计 ¥18.95”）。

### 3.3 编辑抽屉不跳行
- 点“全部”后共 10 行；选中“辣条”前后 10 行的世界中心 y **逐个相等**：`rowShift=0`（`rowsBefore` vs `rowsAfter`，`rowCountBefore=rowCountAfter=10`）——抽屉出现不推动任何商品行。
- 抽屉固定 `x=36..736, y=146..210`（世界坐标），列表底 210 与抽屉顶 210 相接（布局预留 8px gap）；选中后列表可视高 330 = 152−(−178)，7 行 294 完整、第 8 行起内部滚动裁切。
- footer：`PurchaseConfirm` y 79..131；抽屉底 210 > footer 顶 131（`drawerAboveFooter=true`），不压 footer。

### 3.4 空补货
- `openShelf('shop_shelf_stationery')` 新局：`tab=restock, filter=restockable, visible=0, isFull=false, used=0, cap=40`；右栏为 `ShopEmptyState` 空态卡。
- 标签实际存在：`当前筛选没有可补货商品`、`请切换“已上架”或“全部”查看商品`；**不存在** `补货上架 / 一键补满 / 输入数量 / 10件 / 20件`（`has*=false`）；无滑条节点（映射 `resolveShelfDetailMode → empty`，不进入详情组件）。

### 3.5 补货已填草稿 / 定价 / 满态
- 采购 46 件后：`money=92050`（1000−79.5），`wh=46`；开 `shop_shelf_snacks`：可补货 5 行；选中瓶装矿泉水、草稿 8：`detail {wh:12, shelf:0, reserved:0, available:0, draft:8, max:12}`，`used=0, cap=40`。
- 点“定价”：进入 price（`tab=price, visible=10, selected=瓶装矿泉水, priceDirty=false`）；实际标签含 `当前售价 ¥1.50 · 货架 0/40 · 可售 0`、`拟设零售价 ¥1.50`、`预计单件毛利 ¥0.40 · 毛利率 26.7%`、`进货价/参考价/参考价+20%`、`下架未预留`、`确认定价`。
- 逐项补满（水 12 + 辣条 8 + 方便面 10 + 薯片 10 = 40）：`used=40, cap=40, isFull=true, filter=restockable, visible=0, tab=restock`；满态标签：`货架已满`、`当前没有可补货空间`、`下架未预留商品后可释放货架位置`、`去定价页`；无 `补货上架/一键补满/10件/输入数量`。
- 点“去定价页”→ `modal=shelf, tab=price, isFull=true, visible=10`（`goPrice`；`07b-shelf-price-after-go-1280x720.png`）。

### 3.6 compact（1280×559，frame 判定）
- canvas 实测：`rect 1280×559.375`，`attr 1280×559`，`frame {1280,559}`，`visible {1280,559}`（脚本运行 `cc.view.resizeWithBrowserSize` 未调用；frame 由预览窗口产生）。
- 采购已选+抽屉+购物车：摘要 `x=824..1244, y=421..447`（仅“本次合计 ¥18.95”，`hasProjected=false`）；cart `x=756..1244, y=136..413`；摘要底 421 > cart 顶 413（`summaryOverlapsCart=false, summaryAboveCart=true`）；抽屉 `x=36..736, y=136..192`；footer 确认 `x=984..1244, y=77..123`；`drawerAboveFooter=true`。
- compact 商品行：5 行完整可见（世界 y 中心 357/321/285/249/213，行高 32），第 6 行（y=177）起被遮罩裁切（内部滚动）；列表底与抽屉/ footer 无重叠。
- 补货 compact：5 行可补货、草稿 8；`08-shelf-restock-compact-1280x559.png`。定价 compact：真实点“定价”后 `tab=price, visible=10`，`当前售价/拟设零售价/预计单件毛利/进货价/参考价/下架未预留/确认定价` 标签齐全（`labels.shelfPriceCompact`）；`09-shelf-price-compact-1280x559.png` 中信息卡/滑条/快捷价/操作/note 全部在 271 高详情卡内（纯测试断言 + 截图目视）。
- `capture-measure.json` 同时记录每次截图 `width/height/frame/visible`。

## 4. 自动化检查（实际命令/结果）

```
export PATH="/Users/a1-6/aiworkplace/.tools/node-v24.22.3-darwin-arm64/bin:$PATH"
npm run typecheck:core          # exit 0
npx vitest run                  # 86 files / 546 tests passed
npm run validate:content        # exit 0 (1 file / 3 tests)
```

- 新增：`tests/unit/ui/ShopThemeTokens.test.ts`（8）、`tests/unit/ui/ShopLayout.test.ts`（24）、`tests/integration/ui/ShopViewWiring.test.ts`（8，含 UITransform 回归）。
- 更新：`tests/integration/art/Task009FArtWiring.test.ts`（12/12；helper 路径下保持 3 处图标接线 + 缺图回退断言）。

## 5. 限制 / 未验证 / 风险（如实）

- 仅验证 Chromium 159 的 Creator 预览 H5；**未**在微信小游戏真机/高 DPR/刘海屏/触屏 iOS 惯性滚动上验证。
- 预览 1280×559 是 canvas CSS 压扁（引擎设计视口仍 720）；compact 判定由 `view.getFrameSize()` 补足；真实 559 设计视口的 487 modal / 311 body 几何由纯单测锁定，未在真机重拍。
- 库存/试营业/正式收银/账单页只做了 token 替换与未越界适配；未逐状态重拍/回归所有按钮（本次范围以采购/补货/定价为主，保留原逻辑与接线）。
- 数字键盘：单测断言 12 键/右列/错误行/说明在 720 与 compact 均不重叠；H5 未逐键重拍。
- 滚动：`addShopScrollArea` 使用自定义 Mask+拖拽/滚轮实现；H5 实拍中已验证布局与裁切；滚轮/拖拽本次未自动化断言（列为 P1 未覆盖项）。
- 采购默认类别为 controller 语义（“食品饮料”）；如需默认“全部”需改 controller（本任务未授权）。
- 并排 before/after 合成图未生成（本 README 提供逐项对照表 + 同尺寸图片路径）；未新增/修改 PNG 素材、未改构建产物。
- 采集过程中发现并修复真实 bug：`ShopFilterBar` chip 节点缺 `UITransform` 导致 H5 真实点击时引擎 `PointerEventDispatcher` 抛 `cameraPriority null`、所有后续点击失效；修复后重跑（见 §3.1 与 `capture-measure.json` 的 `errors`）。
