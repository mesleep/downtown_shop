# TASK-016 — 采购“全部”列表：10 条全显 + 修复滚动方向（顶部空白/末条滚不进来）

状态（2026-12-27 16:00）：**已修复并通过真实 H5 预览点测、滚轮、拖拽、抽屉、compact、补货/定价与采购车回归。** 用户 15:30：
> “购买就是去采购的那个列表有问题，那个全部界面滑动也有问题，然后就是滑完之后上面是空的，就是而且全部并没有显。输出全部的条目，总之就是那个购物的，采购的那个全部菜单有问题。你可以自己打开然后测试一下。”

## 1. 根因（真实 H5 复现）
1. **滚动方向写反**：`ShopUiPrimitives.addShopScrollArea.layout()` 为 `content.setPosition(0, height/2 - contentHeight/2 - offset, 0)`。Cocos y 向上，offset 增大（向下看后续条目）应把 content **上移**（`+ offset`）；旧 `- offset` 让 content 下移 → 滚轮/拖拽后**列表顶部出现 36px 空白**，且第 10 行“口香糖”从底边彻底移出视口（越滚越看不见）。
2. **“全部”初始只显 9 条**：10 项原始行高 42px，内容 420px；无抽屉可视 386px；初始第 10 行 `114..152` 只露 6px（可视底 146），截图中只看到 9 条 → 用户认为“全部没有显示全部条目”。
3. 同一 `addShopScrollArea` 还用于货架/采购车，方向问题一并存在。

详细复现、截图、数值：[evidence18 README](../evidence/UI-FOLLOWUP-18-2026-12-27-purchase-all-scroll/README.md)。

## 2. 修复（仅表现层；`ShopUiController`/domain/save/settings 未动）
- `assets/scripts/presentation/shop/ShopUiPrimitives.ts`：`content.setPosition(..., + offset, 0)`；滚动条 thumb 公式不变，现在方向一致（0=顶，max=底）。
- `assets/scripts/presentation/shop/ShopLayout.ts`：新增纯函数 `resolvePurchaseRowMetrics()`；`ShopView.renderPurchase` 用其返回的 `rowPitch/rowBoxHeight/contentHeight` 定位并设置行高。
  - 正常 1280×720 无抽屉：10 项 → `rowPitch=38`、`rowBoxHeight=36`、`contentHeight=386` → **10 条全部完整显示，无需滚动**。
  - 抽屉展开（可视330）/compact：回退原行高（42/38 或 36/32），`contentHeight=420/360`，内部滚动；修复方向后末条完整可达。
  - 7 项分类、有/无抽屉保持原42/38不压缩、行位置不跳动。
- `tests/unit/ui/ShopLayout.test.ts` 新增 `resolvePurchaseRowMetrics` 断言（正常/抽屉/7项/compact）。
- `tests/integration/ui/ShopViewWiring.test.ts` 更新行度量接线断言，并新增滚动方向 `+ offset` 回归断言（禁止旧的 `- offset`）。

## 3. 实测结果（1280×720；细节与截图见 evidence18）
- “全部”无抽屉：`visible=10`、`contentH=386`、行盒36/步进38、首行 `531..495`、末行 `189..153`（可视 `146..532`）→ **10 条全显**。
- 抽屉（选辣条）：`viewH=330`、`contentH=420`、滚轮/拖拽到底 `offset=90`；末行 `242..204`（可视底202）完整可见；顶部无空白、无 `- offset` 反向移动。
- 1280×559 compact（抽屉）：`offset` 可达207；末行 `218..186`（可视底184）完整可见。
- 同原语回归：货架定价/全部 10 行（max144，末行完整）、采购车10行（max216，末行完整）均正常。
- 控制台无异常；H5 运行时速度160（015F-10）。

## 4. 验证/回滚
- 全量测试（新增1项）及 typecheck、validate 结果见 evidence18 `final-*.txt`。
- 回滚：还原三处表现层改动与两条回归测试即可；数据/控制器无改动，无存档结构变化。
