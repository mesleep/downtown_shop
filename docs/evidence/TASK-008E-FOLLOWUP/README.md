# TASK-008E-FOLLOWUP 证据：场景切换 UI 序号丢失 → 自动保存失败提示

- 任务记录：[docs/tasks/TASK-008E-FOLLOWUP.md](../../tasks/TASK-008E-FOLLOWUP.md)
- 用户报告：“还是有莫名其妙的靠近之后就会出现保存失败的字样……采购完东西回到自己的商店然后补货就会有，在收银台附近也有”。
- 环境：2026-12-24 21:20–21:30，Creator 3.8.8 Preview（`127.0.0.1:7456`，重启重新编译），headless Chrome CDP 9223；当前工作区代码（含 009G 后）。

## 1. 修复前复现证据

`before-repro-log.txt`（脚本 `repro-script.mjs`，原始 9.2KB）：
- 路径：新游戏 → `shop_to_street` → `street_to_market` → 采购 76 件 → 关弹窗 → `market_to_street` → `street_to_shop` → 打开货架 → 补货 → 打开收银台 → 等待。
- `afterSubmit`/`afterClosePurchase` 在 Market 的保存仍 OK；**进入老街 `backStreet` 起**变为：
  - `outcome: "failed"`, `stage: "snapshot_validation"`, `errorCode: "INVALID_UI_SEQUENCES"`, message: `purchaseRequestSequence is 0 but the economy already uses UI-issued ID ordinal 1; restoring it would reuse an existing ID.`
  - `messageLabel` = `保存失败 [snapshot_validation] INVALID_UI_SEQUENCES：…`；`backShop`/`shelfOpen`/`afterRestock`/`checkoutOpen`/`afterCheckoutWait` 继续为 failed（同一提示）。
- 根因：场景切换重建 `ShopUiController` 时新会话的 UI 序号归零，而同一 runtime 的经济账本已有 `ui_purchase_1` 等 UI 发出 ID；快照校验正确拒绝。

## 2. 修复后复验证据

`after-repro-log.txt`（同一脚本、最终构建，6.1KB）：
- `backStreet`、`backShop`、`afterRestock`、`checkoutOpen`、`afterCheckoutWait` 全部 `outcome:"saved"` / `stage:"storage_main"` / `errorCode:"SAVE_OK"`；`messageLabel` 为空；`saveLabels` 仅 `存档`；`errs 0`、error console 0。
- 补货实际成功：`afterRestock` 的 `shelf=20`、`wh=56`（采购 76 后补 20）。
- 截图（修复后同状态，1280×720）：
  - `after-checkout-no-error.png`：收银台弹窗状态，无保存失败提示。
  - `after-restock-no-error.png`：采购后回店并补货 20 瓶的货架页（货架 20/40、仓库 10、无失败提示）。

## 3. 自动测试与命令

- `npx vitest run` → **87 文件 / 550 项全部通过**（原 86/546 + 新 `SceneTransitionUiSequences.test.ts` 4 项）。
- `npm run typecheck:core` exit 0；`npm run validate:content` 3/3。
- 新测试覆盖：旧 bug 复现（controller 序号归零→INVALID_UI_SEQUENCES）；采购→回店→补货→再采购全链路校验通过且 `ui_purchase_1→2` 无复用；读档基线/live 高水位优先级/单调与非法拒绝；GameBootstrap 接线。

## 4. 说明与边界

- 场景切换用真实 `SceneTransitionController.transitionToExit`（与真实出口交互同一场景加载/初始化/保存路径）；采购/补货/收银为 controller 状态操作（与真实 UI 点击走同一 `ShopView.onChanged`→`autoSaveIfSafe(true)`→`saveNow` 路径）。未做真实键盘长走位复验。
- 未改 `ShopUiController`、经济/库存/订单/定价/存档 schema；只让 UI 序号高水位随 runtime 跨场景保留并在保存前同步。
- 微信真机未测；若未来新增 UI 发出 ID 字段，需加入 `UiSequencesSnapshot`/`rememberUiSequences` 与测试。
