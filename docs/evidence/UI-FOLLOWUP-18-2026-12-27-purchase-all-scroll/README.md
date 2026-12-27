# UI-FOLLOWUP-18 — 采购“全部”列表只显 9 条 + 滚动方向反了（TASK-016）

日期：2026-12-27 15:30–16:00（Asia/Shanghai）。关联任务：[TASK-016](../../tasks/TASK-016.md)。

## 0. 用户反馈
> “购买就是去采购的那个列表有问题，那个全部界面滑动也有问题，然后就是滑完之后上面是空的，就是而且全部并没有显。输出全部的条目，总之就是那个购物的，采购的那个全部菜单有问题。你可以自己打开然后测试一下。”

在 **http://127.0.0.1:7456/** 真实 H5 预览中复现（headless Chrome，**`--mute-audio`**）：1280×720，真实点击开始新游戏 → 采购 → 点分类“全部”；再分别用真实滚轮（CDP `mouseWheel`）和触摸/鼠标拖拽（CDP mousePressed/mouseMoved/mouseReleased）验证。另测 1280×559 compact、补货/定价页与右侧采购车滚动。

## 1. 复现到的两个真实缺陷

### 1.1 “全部”初始只显 9 条（第 10 条口香糖被裁掉）
- 采购“全部”共 **10** 个商品；默认行高 `p.rowHeight=42 / rowBox=38`；无抽屉时列表可视 `view=146..532` 高 **386**，内容高 `10×42=420`。
- `ScrollContent` 初始在顶部，第 10 行世界 y=`114..152`，可视底为 146 → 仅露出 6px，截图中看不到“口香糖”；用户自然认为“全部没显示全部条目”。
- 证据（before）：`before-01-all-only-9-visible-1280x720.png`（仅 9 行）。

### 1.2 滚动方向写反：滚轮/拖拽后顶部留空、末条永远进不来
- `ShopUiPrimitives.addShopScrollArea` 的 `layout()` 写成 `content.setPosition(0, spec.height/2 - contentHeight/2 - offset, 0)`。
- Cocos y 向上；offset 增大代表“向下看后续条目”，应把 `content` **向上**移（`+ offset`），旧代码 `- offset` 让 content **向下**移。
- 结果：`全部` 10 行时滚动到最大 offset 34 后，首行从顶边下移，列表顶部出现 **36px 空白**；第 10 行从底边彻底移出视口（`y=80..118` 位于可视底 146 之下），越滚越看不见。修复前滚轮与拖拽均能复现。
- 证据（before）：`before-02-scroll-blank-top-last-hidden-1280x720.png`。
- 同一原语还驱动 `ShelfListScroll` 与 `PurchaseCartScroll`，所以补货/定价和右侧采购车也有同一方向隐患（一并修复并验证）。

## 2. 修复（仅表现层，未改控制器/领域/存档/设置）
1. **滚动方向**：`assets/scripts/presentation/shop/ShopUiPrimitives.ts`
   - `content.setPosition(0, spec.height / 2 - contentHeight / 2 + offset, 0)`；
   - 滚动条 thumb 原公式 `height/2 - 4 - travel*(offset/max)` 保持不变，现在与 offset 方向一致（0=顶部，max=底部）。
2. **“全部”10 条完整显示**：`assets/scripts/presentation/shop/ShopLayout.ts` 新增纯函数 `resolvePurchaseRowMetrics(lineCount, listHeight, normalRowHeight, normalRowGap)`；`ShopView.renderPurchase` 使用其返回值设置行步进、行盒高与内容高。
   - 正常 1280×720 无抽屉：`listHeight=386`、10 项 → `rowPitch=38`、`rowBoxHeight=36`、`contentHeight=386`，10 条全部完整显示（无需滚动），不再只显 9 条。
   - 选中商品展开抽屉 → 可视 `330`，无法以 ≥38px 步进全显 → 回退正常 `42/38` 行高、内容 420，内部滚动（最大 offset 90）；修复方向后第 10 条可完整滚入。
   - 7 项分类在有/无抽屉时都保持 `42/38`，行位置不跳动；compact（1280×559）保持原 `36/32` 行高内部滚动。
   - 未调整原本的 7 分类 chip 行、购物车、摘要、footer；未改 `ShopUiController`。

## 3. 修复后 H5 实测（1280×720，真实预览）

| 场景 | 实测 |
|---|---|
| 点“全部”（无抽屉） | `visible=10`、`contentHeight=386`、`viewH=386`、`scroll=0`；行步进 38、行盒 36；首行 `531..495`、末行 `189..153`，全部落在可视 `146..532` 内；**10 条全显**（`after-01-all-10-visible-1280x720.png`） |
| 点“辣条”展开抽屉 | `selectedItemId=item_spicy_snack`；`viewH=330`、`contentH=420`、`scroll=0`（`after-02-all-drawer-1280x720.png`） |
| 抽屉态滚轮向下到最大 | `offset=90`；末行口香糖 `242..204`，可视底 `202` → 完整可见（留 2px）；顶端首行被裁 4px，无空白（`after-03-drawer-scrolled-bottom-1280x720.png`） |
| 抽屉态滚轮回顶 | `offset=0`，行位置恢复；随后拖拽向上/向下 → `offset=90` / `0`，方向随手指（`after-04-drawer-drag-bottom-1280x720.png`） |
| compact 1280×559（抽屉态） | `viewH=153`、`contentH=360`、滚轮到底 `offset=207`；末行口香糖 `218..186`，可视底 `184` → 完整可见；无顶部空白（`compact-after-05-wheel-true-bottom-1280x559.png`） |
| 补货/定价页（全部类别，10 行） | `viewH=336`、`contentH=480`、最大 `offset=144`；末行 `192..148`，可视底 `146` → 完整可见；顶部无空白（同一 `addShopScrollArea` 方向已验证） |
| 右侧采购车（10 行） | `viewH=324`、`contentH=540`、最大 `offset=216`；末行 `262..216`，可视底 `212` → 完整可见；顶部无空白 |
| 运行时移动速度 | `b.runtime.navigation.getMoveSpeed()=160`；`balance.moveSpeedUnitsPerSecond=160`（TASK-015F-10 同步生效） |
| 控制台异常 | 无 `EXC`/`LOG error` |

数值原始记录：`measurements.json`；原始日志：`/tmp/g015/after3.log`、`/tmp/g015/compact.log`（临时，未入库）。

## 4. 回归测试
- `tests/unit/ui/ShopLayout.test.ts`：新增 `resolvePurchaseRowMetrics` 断言（正常无抽屉 38/36/386 全显；抽屉 42/38/420 滚动；7 项保持 42/38；compact 36/32 滚动）。
- `tests/integration/ui/ShopViewWiring.test.ts`：新增 TASK-016 接线与**滚动方向 `+ offset`** 回归断言（禁止旧 `- offset` 写法）。
- 最终全量：见 `final-test.txt`、`final-tsc.txt`、`final-validate.txt`（由最终重跑生成）。
- 未改 `ShopUiController.ts` / domain / save / settings；未改美术资源与动画。

## 5. 本轮截图清单
- before：`before-01-all-only-9-visible-1280x720.png`、`before-02-scroll-blank-top-last-hidden-1280x720.png`
- after：`after-01-all-10-visible-1280x720.png`、`after-02-all-drawer-1280x720.png`、`after-03-drawer-scrolled-bottom-1280x720.png`、`after-04-drawer-drag-bottom-1280x720.png`
- compact：`compact-after-05-wheel-true-bottom-1280x559.png`
