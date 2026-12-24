# TASK-008E-FOLLOWUP 场景切换后 UI 序号丢失导致“保存失败”提示（P0 缺陷修复）

- **日期**：2026-12-24 21:20–21:30；**状态**：FIXED — H5 复现→修复→复验通过；`typecheck:core` 0、`vitest` 87 文件/550 项全绿、`validate:content` 3/3。
- **用户反馈**：“还是有莫名其妙的靠近之后就会出现保存失败的字样，具体复现就是你采购完东西回到自己的商店然后补货就会有，在收银台附近也有，修一下。”
- **相关文件**：`assets/scripts/bootstrap/GameRuntime.ts`、`assets/scripts/bootstrap/GameBootstrap.ts`；回归测试 `tests/integration/save/SceneTransitionUiSequences.test.ts`（4 项）；证据 [docs/evidence/TASK-008E-FOLLOWUP/README.md](../evidence/TASK-008E-FOLLOWUP/README.md)；前序 [TASK-008E](TASK-008E.md)、[TASK-012A](TASK-012A.md)、[TASK-009G](TASK-009G.md)。

## 1. 复现（H5 实机，修复前）

Creator 3.8.8 Preview + headless Chrome（CDP 9223），真实场景切换路径：新游戏 → `shop_to_street` → `street_to_market` → 打开采购提交 76 件（产生 `ui_purchase_1` 交易）→ 关闭 → `market_to_street` → `street_to_shop` → 补货 → `openCheckout`。

- 回程进入老街时首次保存失败；回到商店、补货、打开收银台后继续失败，HUD 上出现并保留：
  `保存失败 [snapshot_validation] INVALID_UI_SEQUENCES：INVALID_UI_SEQUENCES at $.uiSequences.purchaseRequestSequence: purchaseRequestSequence is 0 but the economy already uses UI-issued ID ordinal 1; restoring it would reuse an existing ID.`
- 修复前原始日志：[before-repro-log.txt](../evidence/TASK-008E-FOLLOWUP/before-repro-log.txt)（`backStreet` / `backShop` / `afterRestock` / `checkoutOpen` 均为 failed；HUD `messageLabel` 即上述文字；`saveLabels` 出现该提示）。
- 这不是“靠近某个物件才触发”：一旦场景切换让 UI 序号归零，后续任何自动保存触发点（切场景、关闭经营弹窗、补货/改价等经营动作、收银台弹窗动作、周期保存）都会报同一个错并显示在 HUD。

## 2. 根因

- `ShopUiController` 在每次场景切换时随 `GameBootstrap` 重建；而经济账本里的 UI 发出 ID（`ui_purchase_N`、`ui_auto_restock_N`、`ui_transfer_N`、`trial_order_N`）留在同一个 `GameRuntime`。
- 原先只有“读档恢复”路径把 `snapshot.uiSequences` 交给新 `ShopUiController`（`getRestoredUiSequences()`）；**新游戏开始后第一次场景切换**时该值为 `null`，新 controller 的四个序号从 0 开始 → 快照 `uiSequences` 低于账本已用序号。
- `GameSaveSnapshotValidator` 正确拒绝：`purchaseRequestSequence is 0 but the economy already uses UI-issued ID ordinal 1; restoring it would reuse an existing ID.`（`INVALID_UI_SEQUENCES`），`saveNow()` → `recordSaveFailure` → `debugView.showMessage("保存失败 …")`；此后每次自动保存都因同一原因失败，提示留在 HUD。
- 收银台附近也出现同一原因（`trialOrderSequence` / 已用采购 ID 仍在账本，controller 序号却在切换后归零）；不是安全门禁阻止（安全阻止只记录不显示“保存失败”）。

## 3. 修复

**原则**：UI 序号是同一游玩会话的“已消耗 ID 高水位”，随 `GameRuntime` 跨场景保留；不改 `ShopUiController`、经济/订单/库存/定价规则、存档 schema 或 snapshot 契约（`uiSequences` 仍按原字段写入）。

- `GameRuntime.ts`
  - 新增 `liveUiSequences: UiSequencesSnapshot | null` 与 `getLiveUiSequences()`（返回副本）；
  - `rememberUiSequences(raw)`：经 `validateUiSequences` 校验后登记，**逐字段取 max 高水位**（较旧回调不会让序号回退；非法值直接拒绝）；
  - `resolveUiSequenceBaseline()`：新场景 UI 的基线 = `live` 高水位优先，其次 `restoredUiSequences`（读档快照），全新游戏 null。
- `GameBootstrap.ts`
  - `initializeScene` 创建 `ShopUiController` 后：`resolveUiSequenceBaseline()` 非空即 `restoreUiSequences`，随后 `runtime.rememberUiSequences(shopUi.getUiSequences())` 登记基线（新局记 0）。
  - `ShopView` 的 `onChanged` 回调：先 `rememberUiSequences()`（登记采购/补货/改价等动作后的新序号）再 `autoSaveIfSafe(true)`。
  - `handleInteract` 的 `scene_exit` 分支：切场景前、`autoSaveIfSafe(true)` 前先 `rememberUiSequences()`。
  - `saveNow()`：保存前把当前 controller 序号并入 runtime 高水位；快照 `uiSequences` 写 **runtime 高水位**（≥ 账本已用 UI ID 序号），覆盖绕过 `ShopView` 回调的直接 controller 操作；之后新场景继续从高水位恢复。
- 未改 `ShopUiController` / 存档结构 / `GameSaveSnapshotValidator` 的严格校验（仍拒绝真正的序号回退/复用）。

## 4. 回归测试

`tests/integration/save/SceneTransitionUiSequences.test.ts`（4 项，新增，全部通过）：
1. **复现旧缺陷**：采购后模拟新场景 controller 序号归零 → 验证器抛 `INVALID_UI_SEQUENCES`（证明测试能捕获原 bug）。
2. **修复后用户旅程**：采购 30 件 → 模拟回店重建 controller，从 `runtime.resolveUiSequenceBaseline()` 恢复 → 补货 20 件 → 快照通过验证；再切一次场景 → 再采购 → 序号 `purchaseRequestSequence=2`，快照仍通过；`ui_purchase_1 → ui_purchase_2` 无复用。
3. 读档后 `restored` 基线仍可用；`live` 优先且单调不减（0/1/2 旧回调不回退）；非法 `-1` 被拒；getter 返回副本。
4. `GameBootstrap` 接线源码断言：新场景恢复基线、动作/离场/保存前登记高水位、快照使用 runtime 高水位。

全量：**87 文件 / 546→550 项全部通过**（新增 1 文件 4 项）；`typecheck:core` 0；`validate:content` 3/3。

## 5. H5 修复后复验（同一脚本，最终构建）

- Creator 3.8.8 Preview 重启编译最新代码；CDP 9223 重新加载；同一路径：新游戏 → 采购 76 件 → 回老街 → 回商店 → 补货 20 瓶（仓库 56/货架 20）→ 打开收银台 → 等待实时推进。
- 结果：`backStreet`、`backShop`、`afterRestock`、`checkoutOpen`、`afterCheckoutWait` 的 `lastSaveDiagnostic.outcome` 全为 **saved / SAVE_OK**；`debugView.messageLabel` 为空；`saveLabels` 中无“保存失败/未保存”；`Runtime.exceptionThrown` 与 error console = 0。
- 原始日志：[after-repro-log.txt](../evidence/TASK-008E-FOLLOWUP/after-repro-log.txt)；截图：[after-restock-no-error.png](../evidence/TASK-008E-FOLLOWUP/after-restock-no-error.png)、[after-checkout-no-error.png](../evidence/TASK-008E-FOLLOWUP/after-checkout-no-error.png)。
- 证据说明：场景切换由真实 `SceneTransitionController.transitionToExit` 执行，菜单采购/补货/收银为 controller 状态操作（与真实点击走同一 `onChanged`/保存路径）；未做真实键盘长走位（属上一 H5 流程）；微信真机未测。

## 6. 兼容性与残留风险

- 纯内存高水位 + 既有权 `uiSequences` 快照字段；旧 v1/v2/v3 档兼容（读档基线不变）；不升 schema、不改指纹/内容。
- 跨场景 baseline 只增不减；新游戏/读档新 runtime 会重置正确基线；若未来新增 UI 发出 ID 的新序号字段，必须同时纳入 `UiSequencesSnapshot`/`rememberUiSequences` 与测试。
- “保存失败”提示的真正来源只有 `recordSaveFailure`；本次已消除该路径；若未来出现其他校验/存储失败仍会如实显示 stage+code+message（非本次范围）。
