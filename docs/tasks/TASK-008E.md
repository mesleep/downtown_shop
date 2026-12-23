# TASK-008E 存档“保存失败/保存错误”修复：安全门禁精细化、阶段诊断与存档菜单叠加

- **任务 ID**：TASK-008E（2026-12-23，用户授权批次 ①：修复 H5 存档一直显示保存错误）
- **状态**：**IMPLEMENTED_PENDING_REVIEW**（代码/自动化/H5 实测/Codex 阶段评审完成；等待用户统一验收，未 push）。H5 实测见 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md) §3/§4
- **相关**：[TASK-012A](TASK-012A.md)（最小统一存档）、[TASK-FINAL-008D-012A](TASK-FINAL-008D-012A.md)（60 分钟周期 / 存储与备份）、[DATA_SCHEMA](../DATA_SCHEMA.md) 统一存档章节、[DECISIONS](../DECISIONS.md) ADR-033、[TASK-009C](TASK-009C.md)（存档 schema v2）

## 1. 背景与目标

用户反馈 H5 中存档“一直显示保存错误”。目标不是放宽存档校验或清 localStorage，而是在**不牺牲既有存档一致性/备份/回滚保证**的前提下：

1. 找出并修正会误触发保存阻止/失败提示的状态判断与提示方式；
2. 让保存失败与安全阻止都能说清“哪一步、什么错误码、什么原因”；
3. 让经营弹窗内也能拿到手动保存入口，且不破坏原弹窗与暂停令牌；
4. 原有 250 项测试全部保留，补齐安全门禁、诊断、在台空闲与在途收银的回归测试。

**不做**：不删除/降级快照校验、`configFingerprint`、内容版本或跨域一致性检查；不修改用户现有 localStorage、不自动清档或重建存档；不新增第二存档位/云存档；不修改经济/顾客/员工/收银规则；不改变 60 分钟周期、1.8s 合并、玩家在台/**真正在服务**时手动保存仍阻止等 FINAL 语义。

## 2. 现象与根因分析（谨慎口径）

### 2.1 用户现场（原始反馈）

> H5 中存档一直显示保存错误。

**未能重放的用户现场**：用户当时的实际页面状态、localStorage 内容、控制台日志与存档键值未随反馈提供；截至本文编写时，主代理尚未回填 H5 根因证据。因此本节不把任何单一触发条件断言为“用户一定遇到的那一个”。

### 2.2 修复前代码中已证实的问题与触发条件

以下结论来自修复前 `HEAD` 的 `GameBootstrap.ts` 与本次差异，并已由新增自动化复现/覆盖：

| # | 修复前行为（已证实） | 触发条件 | 用户可见现象 |
|---|---|---|---|
| A | `manualSaveBlockReason()` 只要 `checkoutService.getOperatorId() === "player"` 就拒绝保存，**不区分玩家是否真的在服务**（`active` 是否为 `null`） | 玩家亲自收银后仍留在收银台空闲；或升级成功等自动保存后快照保留 `occupiedBy=player, active=null`；此后每次点“立即保存” | 存档菜单/HUD 报 `保存失败：你正在收银台亲自收银。请先完成当前服务并离开收银岗位，再手动保存。`——状态本身是安全的，却被当作“保存失败”，**可稳定复现且会持续到离岗** |
| B | 旧 `requestManualSave`/`commitManualSave` 把安全阻止也写成 `保存失败：…`，与真正的存储/校验异常混为同一类提示 | A 成立，或场景切换/试营业挂起订单被拦时 | 用户无法区分“被安全门禁拦住”还是“真的写盘失败”；看起来就是存档一直报错 |
| C | 存档菜单只能在 `shopUi` 未打开时进入（`请先关闭当前经营弹窗，再打开存档菜单`）；玩家在采购/库存/货架/定价/账单等**普通经营弹窗**中无处手动保存 | 普通经营弹窗打开时点 HUD“存档” | 被要求先关弹窗；若叠加旧弹窗又会互相覆盖暂停令牌 |
| D | 保存异常只保留 `error.message`，`SaveSlotStore` 的错误无阶段标注，`saveNow` catch 后统一显示 `保存失败：<message>`；校验/序列化/备份/主写/回滚阶段不可分辨 | 真实存储写失败、配额不足、回滚失败、序列化/校验异常等 | 提示信息笼统；无法知道失败发生在哪一步、原始错误码是什么 |
| E | 自动保存对“暂停中 / 普通经营弹窗打开”直接放弃周期请求；部分已提交的安全状态只能等下一次触发 | 暂停查看经营弹窗跨过 60 分钟周期 | 自动保存漏拍，用户误以为存档不工作/只能手动且手动又报错 |

> **根因口径**：已证实的是“**普通经营态与玩家在台空闲被误判为危险态** + **安全阻止与真实失败被笼统地显示为保存错误** + **经营弹窗内缺少手动存档入口**”。其中 A/B 可以单独、稳定地产生用户描述的“一直显示保存错误”，且与 V0.2 FINAL 之后“在台空闲快照”直接相关；但**用户现场是否正是 A**（而不是存储配额、旧档损坏、内容版本变化等真实失败），须以主代理 H5 根因证据为准。若主代理在 H5 找到独立的真实写盘失败证据，应在本节补充“真实故障”条目并保留现有修复，不得用本节的误判解释覆盖真实异常。
>
> **明确未改**：没有放宽 `validateGameSaveSnapshot`（全部既有 section、跨域一致性、`configFingerprint`、内容版本仍严格校验）；没有改写/清空 `town_shop.save.*`；没有降低备份/回滚要求。**旧 V0.2 档 `occupiedBy=player, active=null` 恢复后允许手动保存**，玩家真正在服务（`operator=player && active!=null`）、未结束试营业订单、场景切换中仍阻止。

## 3. 修复策略与实现

### 3.1 安全门禁纯函数：`SaveSafetyPolicy.ts`

- 新增 `assets/scripts/application/save/SaveSafetyPolicy.ts`（纯 TS，无 Cocos/平台依赖）：
  `evaluateSaveSafety(context, "manual" | "auto") → { allowed, reasonCode, message }`；`safetyDiagnostic(decision)` 把阻止决策转成 `{stage:"safety_guard", errorCode:reasonCode, message}`。
- 输入 `SaveSafetyContext`：`sceneTransitionPending / shopModalOpen / pendingTrialOrder / operatorId / activeCheckout / manualSaveMenuOpen?`。只描述“此刻是否安全保存”，不读 UI 节点/草稿/存储；`manualSaveMenuOpen` **只阻止自动保存**。
- `GameBootstrap.buildSaveSafetyContext()` 从真实 runtime/UI 构造上下文，手动保存、自动保存、存档菜单渲染共用同一份事实，避免判断分叉。
- 关键语义：
  - 普通经营弹窗（仓库/货架/补货/定价/账单等）**不是**保存阻碍；快照不含 UI 草稿/暂停令牌，保存后原弹窗保持打开。
  - `occupiedBy=player, active=null`（玩家在台空闲）允许；只有 `operator=player && active!=null`（玩家正在服务）阻止。
  - 员工在途收银（`operator=employee` 且 `active!=null`）允许；`active!=null` 但操作人为空/空白时保守按 `CHECKOUT_OPERATOR_UNKNOWN` 阻止（正常 `CheckoutService` 不会产生）。
  - 自动保存：存档菜单打开时阻止（`SAVE_MENU_OPEN`）；手动保存不受此字段影响。

### 3.2 阶段诊断：`SaveDiagnostics.ts`

- 新增 `assets/scripts/application/save/SaveDiagnostics.ts`：7 阶段、`SaveDiagnostic {stage,errorCode,message}`、`SaveAttemptRecord`（`saved|blocked|failed`）、`saveDiagnosticFromError(error, fallback)`、格式化函数。
- `SaveSlotStore.save` 捕获新快照校验、序列化、备份、主写、回滚各阶段异常并标注 stage；`SaveSlotError` 扩展可选 `stage / originalErrorCode / rollbackFailure`，**保留原 `code/message` 语义**，读路径（`load/tryLoad/inspect`）不强制带 stage，旧调用方仍按 code/message 判断。
- 回滚失败时 `rollbackFailure = {stage:"rollback", errorCode: 底层错误码 ?? "SAVE_ROLLBACK_FAILED", message}`；写入主档失败的 `SaveSlotError.stage` 仍为 `storage_main`，`formatSaveDiagnostic` / `saveDiagnosticFromError` 把回滚诊断追加到 `message`，不覆盖主错误码。
- `GameBootstrap`：新增 `lastSaveDiagnostic`、`getLastSaveDiagnostic()`；成功记 `savedSaveAttempt`（stage=`storage_main`、code=`SAVE_OK`、带 `savedAt/saveId/backupUpdated`）；安全阻止记 `blockedSaveAttempt`（stage=`safety_guard`、code=原因码；连续相同原因不重复刷写）；失败记 `failedSaveAttempt` 并 `console.error("[TASK-008E] Save failed", stage, code, message)`。
- 展示统一：失败 `保存失败 [stage] code：message`，安全阻止 `未保存 [safety_guard] code：message`（不再以“保存失败”开头）。

### 3.3 存储写入/回滚（`SaveSlotStore.save` 语义保持并显式化）

顺序：**校验新快照 → 序列化 → 读取并校验旧主档 → 旧主档有效才写备份 → 写主档 → 失败尝试回滚旧主档**。

| 阶段 | 触发点 | 错误码（`SaveSlotError.code` / 诊断 `errorCode`） | 存储效果 |
|---|---|---|---|
| `safety_guard` | `evaluateSaveSafety` 拒绝（手动/自动） | 原因码见 §5；或 `SAVE_MENU_OPEN` | 不进入抓取/写盘 |
| `snapshot_capture` | `runtime.exportSaveSnapshot` 抛错（含 UI 序号/时间戳等上下文） | 原始校验码或 `SAVE_CAPTURE_FAILED` | 不写盘 |
| `serialization` | `SaveSlotStore.save` 中 `JSON.stringify(validated)` 失败 | `SAVE_SERIALIZATION_FAILED` | 未读/未写任何槽 |
| `snapshot_validation` | 新快照 `validateGameSaveSnapshot` 失败 | 原校验码（如 `SAVE_CONFIG_FINGERPRINT_MISMATCH`、`UNSUPPORTED_SAVE_SCHEMA_VERSION`、`INVALID_SAVE_TIMESTAMP`） | 不触碰存储 |
| `storage_backup` | 读旧主档失败 | `SAVE_STORAGE_READ_FAILED`（原始错误码进 `originalErrorCode`） | 不写备份/主档 |
| `storage_backup` | 旧主档有效但写备份失败 | `SAVE_WRITE_FAILED` | 主档保持不变；旧备份未被覆盖；原错误码进 `originalErrorCode` |
| `storage_main` | 写主档失败且回滚成功（或无旧有效主档可回滚） | `SAVE_WRITE_FAILED` | 旧有效主档恢复（或主档无旧有效内容可恢复）；旧备份可用 |
| `storage_main` + `rollback` | 写主档失败且回滚也失败 | `SAVE_WRITE_FAILED`，`rollbackFailure.errorCode` 为回滚底层码（如 `EROFS`）或 `SAVE_ROLLBACK_FAILED` | 旧备份（若此前已写入/已存在）仍可回退读取；诊断 message 追加 `回滚也失败 [rollback] …` |

> 说明：旧主档损坏/缺失时不写备份（不会把坏档写进备份）；`backupUpdated` 仅在旧主档有效并成功写入备份后为 `true`。`rollback` 不单独作为顶层失败 stage 展示，而以 `rollbackFailure` 子诊断附在 `storage_main` 失败上。

### 3.4 存档菜单叠加与“存档”按钮

- `GameBootstrap.openInGameSaveMenu()`：不再要求关闭经营弹窗；允许在普通经营弹窗打开时**叠加**存档菜单。打开时取独立 `save-menu` 暂停令牌并清输入/帧余量；重复调用幂等，保留当前确认/状态，不重复取令牌。
- 关闭存档菜单只释放 `save-menu` 令牌与自己的 modal 根，**不关闭也不改写原经营弹窗**；原弹窗的 `shop-ui-modal` 令牌保持；恢复游戏时原弹窗仍在。
- `ShopView` 在经营弹窗头部“关闭”左侧新增紧凑「存档」按钮（`ModalController` 支持 `headerAction{label,onClick}`；仅 `ShopView` 传入，不经过 `ShopUiController`，不影响经营业务状态）。**这是相对旧截图的刻意 UX 改动**：旧图弹窗头部只有“关闭”，新验收图应包含“存档”。
- 进入存档菜单后（`manualSaveMenuOpen=true`）自动保存被门禁阻止；手动保存仍可执行（触发 `manual`）。
- 覆盖确认：已有有效主档时先进入“确认覆盖旧存档（保留备份）”态；`confirm-save` 仅在确认态成立时提交；过期/重复的确认 action 不会直接落盘——若已不在确认态且仍有有效主档，重新走 `requestManualSave()` 确认流程。该点为代码路径审查结论，自动化未直接覆盖 UI 点击序列，待 H5 实测复核。
- 快照语义不变：`GameSaveSnapshot` 不保存商店弹窗阶段、筛选/页签、草稿、滑条比例、数字编辑器、最近回执或暂停令牌；存档后/恢复后原经营弹窗若仍打开，内容按业务状态重绘，草稿不保留。玩家在台空闲恢复后 `occupiedBy=player, active=null` 保留，可重新打开正式收银台，关闭弹窗后离岗（`operator=null`）。

### 3.5 自动保存统一走同一策略

- 保留 FINAL-03：`AUTO_SAVE_PERIOD_MINUTES=60`、`AUTO_SAVE_COALESCE_MS=1800`；`autoSaveRequested` 队列在 `update`（含暂停分支）统一由 `flushAutoSave` 尝试落盘。
- 触发点：`ShopView.onChanged`（采购/补货/改价/收银完成/升级等成功操作）、`initializeScene` 末尾、`closeShopModal`、`handleAppHide`、`handleBeforeUnload` 请求；周期在 `update` 内每游戏分钟检查。
- 与旧版差异：周期检查不再无条件放弃暂停或经营弹窗；统一由 `evaluateSaveSafety(ctx, "auto")` 判断。若请求在 `autoSaveIfSafe` 阶段被阻止：只记录诊断、不写盘；若请求已进入 `flushAutoSave` 排队：保持 pending、不写盘，待后续安全时机（或触发）再合并落盘。员工在途、玩家在台空闲、普通经营弹窗/暂停内已提交状态可保存。
- 失败时每次尝试只报一次并清掉本轮 pending，避免每帧重试刷错误；下一安全触发再试。安全阻止也进入 `lastSaveDiagnostic`（`outcome=blocked`）。

## 4. 保存场景矩阵（12 项）

来源：`tests/unit/save/SaveSafetyPolicy.test.ts`（21 个用例，允许场景 9 项 × manual/auto 双触发 + 阻止/优先级/重复/纯函数等）。`operator` 默认 `null = 已离岗`。

| # | 场景（上下文） | manual | auto | 结果 / 原因码 |
|---:|---|---|---|---|
| 1 | 集市正常移动（无弹窗/无收银） | 允许 | 允许 | `SAVE_ALLOWED` |
| 2 | 杂货店正常移动（无弹窗/无收银） | 允许 | 允许 | `SAVE_ALLOWED` |
| 3 | 仓库管理弹窗打开 | 允许 | 允许 | `SAVE_ALLOWED`；`shopModalOpen=true` 只在 message 中说明 |
| 4 | 货架补货弹窗打开 | 允许 | 允许 | 同上；草稿不入快照 |
| 5 | 货架定价弹窗打开 | 允许 | 允许 | 同上；价格草稿不入快照 |
| 6 | 经营账单弹窗打开（玩家在台空闲看账单：`operatorId=player, activeCheckout=false`） | 允许 | 允许 | `SAVE_ALLOWED`；`occupiedBy=player, active=null` 保留在快照 |
| 7 | 玩家在收银台空闲（`occupiedBy=player, active=null`） | 允许 | 允许 | `SAVE_ALLOWED`（旧版误拦，本次核心修复） |
| 8 | 玩家正在收银（`operatorId=player && activeCheckout=true`） | **阻止** | **阻止** | `PLAYER_CHECKOUT_ACTIVE`：提示完成当前服务或离开收银岗位 |
| 9 | 员工正在收银（`operatorId=employee_young_clerk` 等，`activeCheckout=true`） | 允许 | 允许 | `SAVE_ALLOWED`；在途服务随统一快照保存，恢复后只结算一次 |
| 10 | 玩家已离开收银岗位（`operatorId=null, activeCheckout=false`） | 允许 | 允许 | `SAVE_ALLOWED` |
| 11 | 场景切换中（`sceneTransitionPending=true`） | **阻止** | **阻止** | `SCENE_TRANSITION_PENDING`（最高优先级） |
| 12 | 连续保存 / 重复与优先级 | 稳定 | 稳定 | 同一上下文连续评估结果稳定且不修改输入；连续阻止返回相同原因/阶段；多原因按 §5 优先级只报最高；允许→诊断 `null`，阻止→`{stage:"safety_guard", errorCode, message}` |

**同一测试文件中的补充门禁用例（不属于 1–12 编号）**：

| 场景 | manual | auto | 结果 |
|---|---|---|---|
| 未结束试营业订单（`pendingTrialOrder=true`，`ShopUiController.getPendingOrderId() != null`） | **阻止** | **阻止** | `TRIAL_ORDER_PENDING` |
| 存档菜单打开（`manualSaveMenuOpen=true`），其余安全 | 允许 | **阻止** | auto → `SAVE_MENU_OPEN`；manual 正常进入确认/保存 |
| 收银在途但操作人为空/空白/未知（`activeCheckout=true, operatorId=null/"   "`） | **阻止** | **阻止** | `CHECKOUT_OPERATOR_UNKNOWN`（防御性保守拒绝） |
| 玩家在台空闲 + 普通弹窗 + 存档菜单打开 | 允许 | **阻止** | manual `SAVE_ALLOWED`；auto `SAVE_MENU_OPEN` |

集成回归（`tests/integration/save/UnifiedSavePlayerIdleCheckout.test.ts`，5 项）：真实顾客/真实 `CheckoutService` 下玩家收银中阻止、服务结束留在台空闲后放行；空闲在台快照 `checkout:{occupied:true,occupiedBy:"player",active:null}` 可保存/读取/恢复并重新打开正式收银台；恢复后可再次手动保存/覆盖（旧档进备份）、自动保存允许；存档菜单与经营弹窗暂停令牌互不影响；试营业挂起订单参与门禁，关闭弹窗取消预留并释放令牌后恢复可保存。

## 5. 安全门禁表（`SaveSafetyPolicy.ts`）

阻止原因优先级（从高到低；命中即返回，不继续判断）：

| 优先级 | reasonCode | 触发条件 | manual | auto | 用户提示（message 摘要） |
|---:|---|---|---|---|---|
| — | `SAVE_ALLOWED` | 未命中以下任何阻止 | 允许 | 允许 | 普通弹窗打开时说明“经营弹窗打开期间也可安全保存；UI 草稿不进入存档，原弹窗保持打开。” |
| 1 | `SCENE_TRANSITION_PENDING` | `sceneTransitionPending=true` | 阻止 | 阻止 | 正在切换场景，请稍候再保存。 |
| 2 | `TRIAL_ORDER_PENDING` | `pendingTrialOrder=true` | 阻止 | 阻止 | 还有未结束的试营业订单。请先完成或取消订单，再保存。 |
| 3 | `PLAYER_CHECKOUT_ACTIVE` | `activeCheckout=true && operatorId==="player"` | 阻止 | 阻止 | 你正在收银台亲自收银。请先完成当前服务或离开收银岗位，再保存。 |
| 4 | `CHECKOUT_OPERATOR_UNKNOWN` | `activeCheckout=true && (operatorId===null \|\| operatorId.trim()==="")` | 阻止 | 阻止 | 收银台正在服务，但无法确认操作人；请先结束当前服务再保存。 |
| 5 | `SAVE_MENU_OPEN` | `trigger==="auto" && manualSaveMenuOpen===true` | 不适用（手动允许） | 阻止 | 存档菜单打开期间不会自动保存；关闭菜单后恢复自动保存。 |
| — | （未进入游戏） | `runtime===null \|\| saveSlotStore===null` | 阻止 | 阻止 | 由 `saveNow()` 记录 `snapshot_capture / SAVE_RUNTIME_NOT_READY`；不调用策略。 |

补充：`shopModalOpen` 不是阻止项；`operatorId` 为员工或其他非空非 player 值且 `activeCheckout=true` → 允许；`activeCheckout=false` 时 `operatorId=player` → 允许。

## 6. 诊断阶段与展示

| stage | 中文说明（`describeSaveDiagnosticStage`） | 典型 errorCode | 产生位置 | 展示 |
|---|---|---|---|---|
| `safety_guard` | 保存前安全检查 | `SCENE_TRANSITION_PENDING` / `TRIAL_ORDER_PENDING` / `PLAYER_CHECKOUT_ACTIVE` / `CHECKOUT_OPERATOR_UNKNOWN` / `SAVE_MENU_OPEN`（auto） | `SaveSafetyPolicy.evaluateSaveSafety` → `GameBootstrap.recordBlockedSave` | `未保存 [safety_guard] <code>：<message>`；存档菜单 warn 文案、HUD/最后诊断记录（不写盘） |
| `snapshot_capture` | 抓取运行态快照 | `SAVE_CAPTURE_FAILED`、`SAVE_RUNTIME_NOT_READY` 或捕获阶段抛出的校验码 | `GameBootstrap.saveNow()` 中 `runtime.exportSaveSnapshot(...)` 的 catch | `保存失败 [snapshot_capture] <code>：<message>` |
| `serialization` | 序列化存档数据 | `SAVE_SERIALIZATION_FAILED`（附底层原始错误码） | `SaveSlotStore.save` 的 `JSON.stringify` catch | `保存失败 [serialization] …` |
| `snapshot_validation` | 校验存档快照 | `SAVE_CONFIG_FINGERPRINT_MISMATCH`、`UNSUPPORTED_SAVE_SCHEMA_VERSION`、`INVALID_SAVE_TIMESTAMP` 等既有校验码 | `SaveSlotStore.save` 的 `validateGameSaveSnapshot` catch（`GameSaveValidationError` 保留 code/message） | `保存失败 [snapshot_validation] …` |
| `storage_backup` | 备份上一份有效存档 | `SAVE_STORAGE_READ_FAILED`（读旧主档失败）、`SAVE_WRITE_FAILED`（写备份失败，`originalErrorCode` 如 `QuotaExceededError`） | `SaveSlotStore.save` | `保存失败 [storage_backup] …（原始错误码 …）` |
| `storage_main` | 写入主存档 | `SAVE_WRITE_FAILED`（`originalErrorCode` 如 `EIO`/`DISK_FULL`/`QuotaExceededError`）；回滚结果见 message / `rollbackFailure` | `SaveSlotStore.save` 写主档 catch | `保存失败 [storage_main] …`；若回滚失败追加 `；回滚也失败 [rollback] …` |
| `rollback` | 回滚主存档 | 回滚底层错误码（如 `EROFS`）或 `SAVE_ROLLBACK_FAILED` | `SaveSlotStore.save` 回滚 catch → `SaveSlotError.rollbackFailure` | 不单独作顶层 stage；随 `storage_main` 失败一起展示/记录 |

- `formatSaveFailure(diagnostic)` → `保存失败 [<stage>] <errorCode>：<message>`；`formatSaveBlocked(code, message)` → `未保存 [safety_guard] <code>：<message>`；`formatSaveDiagnostic(diag)` → `[<stage>] <code>：<message>`（三者都保留阶段、错误码、原因）。
- `saveDiagnosticFromError`：有 `stage` 用错误自身 stage，否则用调用方 fallback（抓取→`snapshot_capture`；`store.save`→`storage_main`，实际 `SaveSlotError` 自带 stage 优先）；`errorCode` 优先错误 `code`；底层 `originalErrorCode` 追加到 message（已包含则不重复）；`rollbackFailure` 追加到 message；非 Error/非法 stage 不抛。
- `GameBootstrap.getLastSaveDiagnostic()` 返回最近一次保存尝试记录（成功 `saved` / 阻止 `blocked` / 失败 `failed`）；HUD 通过 `debugView.showMessage(formatSaveFailure(diag))` 展示失败；存档菜单 `saveMenuStatus` 显示同一诊断。

## 7. 自动化测试证据

**本轮实测（2026-12-23，docs-writer 复跑新增/相关 9 个文件）**：`node node_modules/vitest/vitest.mjs run --config vitest.config.ts …` → **9 文件 56/56 通过**。

| 测试文件 | 用例数 | 覆盖 |
|---|---:|---|
| `tests/unit/save/SaveDiagnostics.test.ts` | 12 | 7 阶段声明/未知拒绝、`保存失败 [stage] code：message` 与 `未保存` 文案、成功/阻止/失败记录、`saveDiagnosticFromError` 回退/保留 stage+code/原始错误码/回滚失败/非 Error |
| `tests/unit/save/SaveSafetyPolicy.test.ts` | 21 | §4 的 12 项场景矩阵（manual/auto 双触发、玩家在台空闲、员工在途、玩家在收银阻止、场景切换、连续/优先级、诊断转换）+ 试营业订单 + 存档菜单 + 操作人未知 |
| `tests/unit/save/SaveSlotStoreDiagnostics.test.ts` | 7 | 新快照校验失败（指纹/版本）不写盘；序列化失败不触碰存储；读旧主档失败→`storage_backup`；备份写失败（`QuotaExceededError`）主档不变；主写失败回滚成功（`EIO`）；主写+回滚均失败（`DISK_FULL` + `EROFS`，备份仍可读）；读路径错误保留旧 code 不带 stage |
| `tests/integration/save/UnifiedSavePlayerIdleCheckout.test.ts` | 5 | §4 末尾集成回归（真实顾客/收银/在台空闲/恢复/再保存/暂停令牌/试营业） |
| `tests/integration/save/V02AlphaSaveFixture.test.ts` | 1 | 既有 FINAL-06 测试更新：原 V0.2 fixture 仍为 v1；加载时升级为 v2 且事件状态为空（`lastProcessedMinute=579`）；完整恢复（含在途员工收银） |

- **新增测试口径**：008E 新增 45 项（12 + 21 + 7 + 5）；009C 新增 10 项（见 [TASK-009C](TASK-009C.md)）；`tests/unit/save/GameSaveSnapshotValidator.test.ts` 新增 1 项「v1 V0.2 快照加法升级为 v2 且不重抽」；`V02AlphaSaveFixture.test.ts` 为既有 1 项更新（不增数量）。合计 +56。
- **最终全量口径（2026-12-23 23:12）**：**58 个测试文件、310/310 通过**（原有 250 项全部保留）；`typecheck:core` 退出码 0；`validate:content` 3/3。
- 本轮未新增依赖、未改测试运行器/构建配置；未运行完整 H5（主代理负责）。

## 8. H5 证据（最终实测已回填）

> 以下全部为**待回填占位**；主代理完成 H5 最终实测后，以真实截图/结论更新本节与 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md)。在此之前不宣称任何 H5 场景已通过。

- [ ] H5 根因结论：用户现场对应的实际触发条件/真实异常（是否 A/B 为主、有无存储配额或旧档问题）；如为真实失败，补充对应 stage/code 截图与控制台记录。
- [ ] 开始菜单/继续/覆盖确认（含最新“存档与菜单”文案）。
- [ ] 玩家在台空闲（`occupiedBy=player, active=null`，如收银完成后留台 / 升级成功后）→ 打开“存档”→ 立即保存 → 确认覆盖 → 成功；恢复后仍在台空闲并可重新打开正式收银台。对应文件：待回填。
- [ ] 玩家**正在收银**/试营业订单未结/场景切换时的安全阻止：`未保存 [safety_guard] …`（不再显示“保存失败”）。
- [ ] 普通经营弹窗（采购/库存/货架/定价/账单）内点头部「存档」叠加存档菜单并保存；关闭后原弹窗仍打开、暂停令牌互不破坏；原图对照（新图应含头部“存档”按钮）。
- [ ] 连续覆盖保存 + 备份保留（旧主档进备份）；60 分钟自动保存 / 1.8s 合并回归。
- [ ] 真实失败路径（如可安全模拟的旧档损坏/不兼容/写失败）诊断展示 `保存失败 [stage] code：message`；不破坏用户原存档。
- [ ] 恢复/继续与坏档回退备份的截图（如与既有 `docs/evidence/TASK-FINAL/`、`docs/evidence/TASK-012A/` 对照）。

## 9. 遗留风险与未验证

1. **H5 实测未回填**：本文所有行为结论来自代码审查与 Node/Vitest 自动化；真实浏览器 localStorage、暂停计时、手动点击序列（尤其中文 IME 无关的按钮点击）与截图待主代理验证。
2. **用户现场未重放**：若用户看到的是真实存储失败（如 H5 配额、隐私模式、旧内容指纹不匹配），新诊断会帮助定位，但并未“修好”存储本身；需主代理把根因与处理写入 §2/§8。
3. **覆盖确认 UI 路径无专门自动化**：`confirm-save` 过期/重复不落盘的判断在 `GameBootstrap` 代码中，测试覆盖的是底层策略/存储；需 H5 实点复核。
4. **存档菜单叠加的视觉层级/触摸**：`SaveMenuView` 根节点置顶、`ModalController` 遮罩吞触摸属表现层；依赖 H5 实图与点击验证。
5. **存档 schema 已升 v2**（TASK-009C）：旧 v1 档在内存中加法升级；若主代理 H5 发现 v1→v2 的兼容问题，需回到 `GameSaveSnapshotValidator` 修复并保留 `V02AlphaSaveFixture` 回归；本次未改原始 fixture。
6. **旧截图不再代表最新 UI**：经营弹窗头部新增「存档」按钮属于刻意改动，旧 `TASK-FINAL/` 等截图仅作历史对照，不作为最终验收图。
7. **未做**：未做多存档位/云存档/跨设备；未改 `SaveSlotStore` 的单主档+单备份模型；未验证微信小游戏/真机（沿用既有未验证边界）。

## 10. 下一步

- 主代理：完成 H5 最终实测 → 回填 §8 与证据 README，并在 `ROADMAP.md` 更新 008E/009 状态；若现场证据显示另有真实写盘失败根因，按 §2 口径补充后决定是否新开修复。
- 待人工验收后再决定是否将 TASK-008E 标为 DONE；本文与 009C 文档均不提前宣称最终验收。


---

## 9. 主代理最终 H5 实测回填（2026-12-23 23:10）

- **环境/证据**：[docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md) §3（h5-01~h5-12 实图与结果）；Creator 3.8.8 Preview 1280×720，独立 headless Chrome/`127.0.0.1:7456` 隔离存储，真实点击/键盘 + 页面内统一服务逐分钟加速（只用于事件演示）。
- **已通过**：H5-01 标题页；H5-02 像素店/HUD；H5-03 玩家在台空闲（`occupiedBy=player, active=null`）手动保存→刷新→继续→再次保存成功；H5-04 收银台弹窗头部「存档」；H5-05 覆盖确认/成功/诊断/备份；H5-11 V0.2 v1 fixture 内存升级 v2、员工在途自动收银继续、手动保存成功且原 fixture 保持 v1。
- **未在 H5 实点、由自动化覆盖**：玩家**正在收银 active!=null**、未结束试营业订单、场景切换中、存档菜单自身打开时自动保存的阻止；12 场景矩阵/诊断/回滚/令牌不落盘见 tests。缺资源 H5 破坏性回退、1400×600 未单独实点。
- **根因最终表述**：未取得用户原现场控制台；已证实旧实现把普通经营弹窗/玩家在台空闲误拦并笼统显示“保存失败”，且空闲状态恢复后 `manualSaveBlockReason` 会继续阻止手动保存；修复不放宽校验、不改用户原存档。详见证据 README §4。
