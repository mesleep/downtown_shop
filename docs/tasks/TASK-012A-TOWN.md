# TASK-012A — 最小统一存档（单存档位 + 上一份有效备份）

- **状态**：**IMPLEMENTED_PENDING_REVIEW**（核心/存储/UI/自动化/H5 实测已完成；等架构师人工验收，不提前标 DONE）
- **日期**：2026-12-20
- **依据**：架构师 TASK-012A 指令；与 TASK-008D 连续实施并统一回传
- **前置**：TASK-008C `66b8093`；当前配置含 TASK-008D 的 consultation 字段
- **FINAL 收尾**：FINAL-01~07 见 [TASK-FINAL-008D-012A](TASK-FINAL-008D-012A.md)；自动保存由初版5分钟改为60分钟并1.8s合并，新增升级成功/离岗/员工在途实测与 v02-alpha-save fixture。
- **范围**：本地单机、单正式存档位 + 上一份有效备份；开始新游戏/继续游戏、手动保存、安全自动保存、覆盖确认、损坏/不兼容可读提示。**不做**云存档、账号、跨设备、多存档位、压缩加密、迁移、微信真机。

## 1. 交付结论

- 新游戏不再自动继承旧状态：开始菜单有“开始新游戏 / 继续游戏”；新游戏由 `GameRuntime.createNewFromConfig` 重建，旧存档未被读到运行态。
- 游戏内顶部“存档”打开“存档与菜单”，显示当前游戏日期/资金/库存与最近存档时间；首次保存直接成功，已有有效主档时必须二次确认“确认覆盖旧存档（保留备份）”。保存成功后显示已保存时间。
- 自动保存窗口（初版）：统一分钟推进完成 → 无弹窗、无玩家亲自在收银台、无场景切换 → 每 5 游戏分钟一次；弹窗关闭、离场前、切后台/页面卸载前也会同步尝试。确认新游戏后立即写入初始存档；覆盖旧档前已明确确认。**FINAL-03 已把周期改为60游戏分钟（1.8s合并），并允许操作触发的升级成功/玩家在台空闲及员工在途保存；以 TASK-FINAL 与 DATA_SCHEMA 的现行口径为准。**
- 存储失败、主档损坏、备份也损坏、schema/内容版本/configFingerprint 不兼容均不静默：开始菜单显示中文错误标签 + 稳定错误码；有有效备份时按钮变“读取备份继续”。
- **一键“坏主档→备份回退”已在 H5 实测**：主档改成 `{broken-json` 后新开页面显示“主存档损坏：存档不是合法 JSON（SAVE_JSON_INVALID）”，继续时读备份并显示恢复提示。之后自动保存会重建主档。
- 完整读/写校验、跨域一致性、在途员工收银只结算一次、备份回退、写失败保留旧档、UI ID 序号防冲突、RNG/位置/队列/费用/等级等由 16 个新增保存测试直接覆盖。

## 2. 架构与文件

新增 application/save（纯 TS，无 cc/DOM）：
- `GameSaveSnapshot.ts`：`schemaVersion:1, saveId, contentVersion, configFingerprint, savedAt, session, navigation, economy, customerSimulation, checkout, employee, finance, consultation, uiSequences?`；`savedAt` 仅展示。`UiSequencesSnapshot` 为 4 个 UI 发出 ID 的计数器。
- `GameSaveService.ts`：`captureGameSaveSnapshot`、`createRestoredSaveComponents`；逐 section 使用现有严格恢复；`SaveCompatibleCustomerStoreSimulation` 适配恢复时的 `leaving` 顾客和排队校验缺口（只在保存/恢复路径，旧核心文件不重复改）。
- `GameSaveSnapshotValidator.ts`：`validateGameSaveSnapshot(raw, config)`，校验根字段、版本/内容/configFingerprint、时间戳、UI 序号、各 section 严格往返、时间对齐、预留/订单/checkout/员工/财务/导航/商品引用，返回纯 JSON 副本。错误含 `code/path/detail`。
- `GameSaveErrors.ts`、`ConfigFingerprint.ts`（`fnv1a64:<16hex>`，纯 TS/BigInt，无加密依赖）。

新增 infrastructure/storage：
- `SaveStoragePort {read,write,remove}`；`CocosSaveStorage` 是唯一 import `cc`/`sys.localStorage` 的保存文件。
- `SaveSlotStore`：key `town_shop.save.main.v1` / `town_shop.save.backup.v1`。`inspect` 不因坏数据抛异常；`tryLoad/load` 优先主档、主档无效回退备份；`save` 先完整校验新快照，仅在旧主档有效时写备份，再写主档；备份写失败中止且不动主档；主档写失败尝试回滚，回滚也失败时备份仍可读。`clear()` 供显式清理（默认 UI 不暴露破坏性清档）。

扩展：
- `GameRuntime.ts`：`loadConfig`、`createNewFromConfig`、`restoreFromSave`、`exportSaveSnapshot`、`getRestoredUiSequences`；restore 先构建并校验全新 runtime，全部通过才替换 `current`；失败不部分恢复。
- `CheckoutService.ts`：`exportSnapshot`/`restoreSnapshot`（站点占用、操作者、在途 active、completedCount、lastResult、firstSale、当前分钟）；严格验证 active↔serving 订单/顾客关联。
- `EmployeeAutomation.ts`：快照新增 `nextRestockSequence`；`restoreSnapshot(raw, syncStation=false)` 在统一恢复时保留在途员工收银，不取消重建。
- `ShopUiController.ts`：`getUiSequences()` / `restoreUiSequences()`；新游戏 UI 初始为 0，恢复后接回，避免 `ui_purchase_1`/`trial_order_1` 等与历史交易撞 ID。
- `GameBootstrap.ts`：开始菜单、游戏内存档菜单、手动保存确认、自动保存安全窗、离场/卸载尝试保存、玩家在收银台/试营业订单未结时阻止手动保存、恢复时切换至存档所在场景（支持存档在老街/市场）；`SaveMenuView.ts` 只渲染已校验状态，不写业务数据。
- `presentation/debug/ClockDebugView.ts`：顶部“存档”入口。
- `docs/DATA_SCHEMA.md` 记录统一存档 schema 与不持久化清单。

### 2.1 必存字段覆盖

| 领域 | 快照内容 |
|---|---|
| 会话 | `GameSession` 时间、时钟配置、毫秒余量、RNG 状态、session 格式版本 |
| 导航 | 当前区域、逻辑坐标、朝向（`PlayerLocationState`） |
| 经营 | 钱包、仓库/各货架库存数量/实际成本/预留、实际零售价、全部订单、账本、幂等交易、等级/设备 |
| 顾客 | 活跃顾客、移动/状态机、购物计划、队列、关联订单 |
| 收银 | 站点占用/操作员、active 服务任务、计时、completedCount、lastResult、firstSale |
| 员工 | 任务、在岗/移动/工作进度、在途收银与补货序列 |
| 费用 | 所有账单、已付/待付/逾期、支付交易 |
| 咨询 | v2 请求状态/expiresAt/closedAt/序号/已见顾客 |
| UI | 采购/自动补货/转移/试营业订单 4 个序号；UI 草稿、弹窗阶段、滑条比例、数字编辑器、最近回执等**不保存** |

## 3. 一致性约束

- **统一时点**：只允许在 `GameBootstrap.update` 完成 `session → customerSimulation → consultation → employeeAutomation → checkout → operatingFinance` 同一分钟推进后捕获；校验要求所有服务分钟= session 当前分钟。UI 动作后在无弹窗安全点保存。
- **事务边界**：弹窗打开、库存/改价/升级/收银/预留/支付中的不完整 UI 草稿不进入快照；`pendingOrderId` 未结束（试营业/收银订单）或玩家在台时禁止手动保存并提示先结束/离岗。
- **在途员工收银**：允许自动保存，恢复后不取消重建、原服务分钟继续，结束只结算一次（`UnifiedSaveActiveCheckout.test.ts` 验证 sale/ledger 仅一笔、无重建取消）。
- **失败安全**：新 runtime 全部构建/校验成功才替换 current；`SaveSlotStore.save` 写失败不破坏旧主档/备份；`restoreFromSave` 失败不影响当前。
- **恢复表现**：按 `navigation.regionId` 加载对应场景；`initializeScene` 从当前 runtime 重建节点；应用 `getRestoredUiSequences()`；新 controller/节点无旧暂停令牌与 UI 草稿（`GameSession` 恢复后 pauseCount=0、manualPauseToken=null）；退出期间不推进时间。
- **配置兼容**：configFingerprint 覆盖 manifest/全部 config 集合（含 consultation 字段），contentVersion 比对；不一致明确拒绝，无迁移。`TOWN_SHOP` 旧 alpha 快照（state/rngState/gameVersion 等）被明确拒绝为 `UNSUPPORTED_SAVE_SCHEMA_VERSION`。

## 4. 自动化检查

- `npm run typecheck:core` → 0。
- `npm run validate:content` → 3/3。
- `npx vitest run` → **49 文件 250/250**（008C 原有 223 项保留；新增大项为 TASK-008D 8 项 + TASK-012A 16 项 + 货架分页/满货架 2 项 + 价格对照 1 项）。
- 保存专项：`npx vitest run tests/unit/save tests/integration/save` → 5 文件 16 项：
  - `GameSaveSnapshotValidator.test.ts`：合法快照/FNV fingerprint、根/版本/内容/指纹/时间戳、坏嵌套数据、跨域一致性与不可部分恢复。
  - `SaveSlotStore.test.ts`：往返/元数据、坏主档回退备份、空槽、校验失败不动存储、主档写失败回滚、回滚失败仍可读备份、备份写失败中止、clear。
  - `UnifiedSaveRoundtrip.test.ts`：有进展的顾客/预留/销售/咨询/位置/RNG/账单/员工等往返；继续推进与未存档原 runtime 逐字节等价。
  - `UnifiedSaveActiveCheckout.test.ts`：在途员工收银恢复原分钟结算一次、无重复 sale/ledger、不取消重建。
  - `UnifiedSaveRuntimeCases.test.ts`：已付/未付账单不重复扣款；员工补货序号恢复后使用下一 ID。
- 另测：咨询 lifecycle 7 项、CheckoutService 9 项、`ShopUiController`/`ShopTabs`、14 日经济模拟 2 项均通过。

## 5. H5 实测记录（Cocos Creator 3.8.8 Browser Preview，1280×720，2026-12-20 21:05–21:23）

> 调试说明：为拿到有状态存档，H5 中先通过 ShopUiController 完成采购 10 种 186 件（¥209.50）、上架、改价 ¥1.80，再用与正式 update 相同的服务 `advanceTo` 顺序推进游戏分钟（未改 `realMillisecondsPerGameMinute=625`）。时间加速只用于验收，不是正常等待时长。局部操作经只读 runtime 查询核对；UI 入口均经真实鼠标点击。

1. 新局无存档开始菜单只有“开始新游戏”；点击后新局春季1日 08:01、资金 ¥1000、库存 0，底部仅一条短引导。见 [01-start-no-save.png](../evidence/TASK-012A/01-start-no-save.png)、[02-new-game-shop.png](../evidence/TASK-012A/02-new-game-shop.png)。
2. 点击顶部“存档” → 菜单显示当前游戏日期/资金/库存与“最近存档”；点“立即保存”出现“确认覆盖存档”二次确认；确认后显示“已保存…”和更新时间，主档/备份 `savedAt` 发生正确轮换（旧 main 进 backup）。见 [03-save-menu.png](../evidence/TASK-012A/03-save-menu.png)、[04-save-confirm-overwrite.png](../evidence/TASK-012A/04-save-confirm-overwrite.png)、[05-saved.png](../evidence/TASK-012A/05-saved.png)。
3. 关闭并重新打开页面：开始菜单显示“可继续上次经营”、春季1日 16:21/19:35、现实保存时间、继续游戏/开始新游戏。点击继续：资金 ¥857.50、仓库 66、货架 91、实际价 ¥1.80、区域 `scene_shop`、坐标 (480,150)、朝向 `down` 与保存一致；同一时刻另有自动保存推进到 982 分钟，RNG 状态来自快照；`uiSequences {1,1,1,0}` 恢复，随后自动保存写回对应 ID 不冲突。见 [06-start-continue.png](../evidence/TASK-012A/06-start-continue.png)、[07-continued.png](../evidence/TASK-012A/07-continued.png)。
4. 玩家在收银台在岗：手动打开“存档”时显示“你正在收银台亲自收银。请先完成当前服务并离开收银岗位，再手动保存。”且不出现“立即保存”按钮；离岗后可正常保存。见 [08-player-save-block.png](../evidence/TASK-012A/08-player-save-block.png)。
5. 主档改为 `{broken-json`（先暂停 runtime 避免关页自动保存覆盖测试数据）后重开：显示“主存档损坏：存档不是合法 JSON（SAVE_JSON_INVALID）”“主存档不可用，继续将读取上一份有效备份。”，按钮为“读取备份继续”；继续后恢复并出现“主存档损坏，已读取上一份有效备份并恢复。”，之后自动保存重建主档。见 [09-corrupt-main-fallback.png](../evidence/TASK-012A/09-corrupt-main-fallback.png)、[10-backup-restored.png](../evidence/TASK-012A/10-backup-restored.png)。
6. 主档有效 JSON 改为 `schemaVersion:999` 后重新打开：显示“主存档损坏：存档版本不兼容（UNSUPPORTED_SAVE_SCHEMA_VERSION）”，同样提供备份继续/新游戏。见 [11-incompatible-main.png](../evidence/TASK-012A/11-incompatible-main.png)。
7. 在该状态点“开始新游戏”先出现明确确认（“已有存档不会立即删除；首次保存（含自动保存）会覆盖旧主存档，并保留当前这份有效存档为上一份备份”）；确认后进入新局 08:01、资金 ¥1000、库存 0、咨询 0、无旧位置/队列/价格，旧备份仍保留。见 [12-confirm-new-game.png](../evidence/TASK-012A/12-confirm-new-game.png)、[13-new-game-reset.png](../evidence/TASK-012A/13-new-game-reset.png)。
8. 自动保存（初版5分钟口径，已被FINAL-03的60分钟替代）：21:08–21:20 期间没有逐次点保存，`main.savedAt` 多次向前（观察 13:08:19Z → 13:14:51Z → 13:20:52Z），并在开始菜单显示新的游戏日期，证明安全分钟窗与弹窗关闭点自动写盘生效。FINAL-03 的60分钟/1.8s合并、升级成功、离岗和员工在途数据见 TASK-FINAL。

**未做/边界**：未做微信构建/模拟器/真机；未模拟磁盘满真实配额（自动化通过写失败注入覆盖）；未做跨设备/云；未实现旧内容版本迁移；H5 自动保存周期依赖正常 update（现行60分钟，见 FINAL-03）；调试加速不改变正式时间配置。

## 6. 手工验收建议

1. 新手：开新局→确认 08:01 初始状态→采购/上架→顶部“存档”→立即保存（首次）→返回游戏等 5 个游戏分钟/关闭弹窗→看“最近存档”前进。
2. 关页重开：开始菜单应显示游戏日期 + 现实保存时间；继续应回到同区同位置、钱/货/价/员工/咨询状态一致；等待开始菜单期间游戏日期不应变化。
3. 保存菜单覆盖：已有存档再次“立即保存”要出现“确认覆盖旧存档（保留备份）”，取消/确认都不得丢旧档；确认后备份=上一份有效主档。
4. 坏档：用 DevTools 把 `localStorage['town_shop.save.main.v1']` 改成坏 JSON→重开页面，确认提示与“读取备份继续”；把备份也改坏→应明确显示两者错误且可新游戏。
5. 玩家在收银台在岗时打开存档，应被拦截并提示先结束服务/离岗；员工在途收银时的自动保存可在自动化与 `UnifiedSaveActiveCheckout.test.ts` 验证其恢复后仅结算一次。

## 7. 风险与后续

- 没有迁移：内容/配置指纹/ schema 变化会让旧档不可继续（当前仅明确拒绝）。后续做正式迁移需新 schemaVersion 和显式升级函数。
- 完整存档仅在 H5 验证过；微信 `sys.localStorage` 适配未在真机/模拟器重测。当前没有云/多档/跨设备。
- 快速连续保存以毫秒时间戳为默认 `saveId`；极高速同毫秒调用在理论上会撞 ID（UI 人工不会）；需要时可改 caller 提供 `saveId`。
- 恢复流程会在存档属于其他区域时 `director.loadScene` 并跳过再次显示开始菜单；这依赖正常 Cocos 场景加载（H5 已验证同区继续；跨区由自动化与逻辑保证，未单独截图）。
- `SaveCompatibleCustomerStoreSimulation` 是对既有 `CustomerStoreSimulation.restoreSnapshot` 两处缺口的保存域适配；后续清理客户域 owner 时应把修复并入核心恢复以统一调用方。
- 完整存档只保留一个主档+一个备份；不创建额外中间档。仍为 `IMPLEMENTED_PENDING_REVIEW`，等待统一验收与架构师结论。
