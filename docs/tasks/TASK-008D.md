# TASK-008D — 经营体验收尾：咨询生命周期、HUD 收纳、补货/定价分页与价格对照

> FINAL-01~07 收尾另见 [TASK-FINAL-008D-012A](TASK-FINAL-008D-012A.md)：自动保存改60分钟、满货架控件真正禁用、咨询点击/离店H5验证；本文件初版实现仍有效。

- **状态**：**IMPLEMENTED_PENDING_REVIEW**（核心、自动化、H5 实机截图与对照模拟已完成；等待架构师/制作者人工验收，不提前标 DONE）
- **日期**：2026-12-20
- **依据**：架构师对 TASK-008C 的复审意见及 TASK-008D 小范围修复授权（D01–D09）
- **前置**：`66b8093`（TASK-008C）；本轮同时完成的 TASK-012A 见 [TASK-012A](TASK-012A.md)
- **边界**：不重写咨询核心规则以外的经济/顾客/员工规则，不改引擎，不新增账号/云，不 push；本轮未做微信构建/真机验证。

## 1. 结论速览

| 项 | 结果 |
|---|---|
| D01 咨询生命周期 | 咨询绑定真实在店顾客；到 `consultationPatienceMinutes` 或顾客开始离店自动过期；pending 不再随历史增长。 |
| D02 无效/重复咨询 | 每名顾客一生最多一条，且仅 `browsing/walking_to_shelf/selecting` 状态可提出；同一时刻最多一条 pending；历史最多 200 条。 |
| D03 真实顾客联动 | 成功回答后，浏览顾客的 `browseUntilMinute` 或已进入选购/候队流程顾客的 `patienceDeadlineMinute` 延长 `consultationAnswerBonusMinutes`；员工须在岗且任务为 `consultation` 才自动回答。 |
| D04 顾客调试收纳 | 地图常驻 `顾客调试(C)` 移除；通过“调试 ▾ → 顾客调试面板”打开，面板可滚动内可关闭；原 C 调试快捷键移除。 |
| D05 顶部/地图提示精简 | 引导改为单阶段短句，首次真实成交后 `getGuidance()` 返回空，不再常驻底部。 |
| D06 补货/定价页签 | 货架弹窗分为“补货”“定价”两页，各自只显示相关动作；切页丢弃未确认草稿。 |
| D07 满货架语义 | “可补货”同时要求仓库有货且货架有剩余容量；满货架时显示“当前货架已满（x/x），仓库仍有 N 件待上架…”并保留商品详情，不再误导列可补货。 |
| D08 价格对照模拟 | 新增 12 种子 × 14 日的高/参考/低价对照（120%/100%/80%），数据见第 6 节。 |
| D09 测试/H5 | `typecheck:core` 退出 0；`test:core` **49 文件 250/250**；`validate:content` 3/3；H5 实图见 `docs/evidence/TASK-008D/`。 |

## 2. D01–D03 咨询生命周期与顾客联动

主要改动：`assets/scripts/application/customer/CustomerConsultationService.ts`、`assets/scripts/domain/customer/CustomerStoreSimulation.ts`、`customer_spawn_rules.json`、`ConfigTypes.ts`、`ConfigValidator.ts`、`ConfigRegistry.ts`。

- **配置化**：`consultationPatienceMinutes=12`、`consultationAnswerBonusMinutes=6`（均为 TUNING）。旧内容文件缺省时回退默认值 12/6；显式值必须是安全整数（耐心 1..60、加成 0..60），否则 `ConfigValidationError`。
- **请求状态**：`pending | answered | expired`；字段新增 `expiresAtMinute`、`closedAtMinute`；answered 时 `closedAtMinute=answeredAtMinute`，expired 时为到期分钟或发现的离店分钟。快照升为 **v2**，旧 v1 被明确拒绝（无迁移）。
- **D01 根因修复**：原实现只把请求追加到数组并在玩家回应时移除 pending，没有把请求生命周期绑定到顾客实例状态，既可能积累历史 pending，也允许对已离店顾客回应。现在：请求必须由当前活跃且处于可咨询状态的顾客产生；每名顾客最多一条；`advanceTo` 时到期或顾客变为 `leaving`/已移除即过期并写入 `closedAtMinute`；`getPending()` 还会防御性地过滤 stale pending。
- **D02 去重与上限**：按顾客 ID 持久 `seenCustomers`；同一顾客最多一条请求（已答/过期/无效都不再生成新请求）。pending 不计入已结束的请求。`requests` 历史保留但封顶 200 条。
- **D03 行为效果**：`CustomerStoreSimulation.applyConsultationHelp(customerId, atMinute, bonusMinutes)` 不改价格/需求/预算/订单；浏览中延长 `browseUntilMinute`，已进入选购或候队流程延长 `patienceDeadlineMinute`，并按“到店/当前状态允许的最大时长+60 分钟”封顶，导出快照仍满足严格校验上界。自动/玩家 answer 都走同一入口。
- **回答约束**：`answer` 只能答 pending 且仍在店、未离店、`askedAtMinute <= answeredAtMinute <= service.lastMinute < expiresAtMinute` 的请求；失败返回 null 且不改状态。GameBootstrap 传入的分钟就是当前统一游戏分钟，先推进 simulation/consultation 再处理员工自动回答/收银。
- **员工**：`EmployeeAutomation` 仅在 `consultation` 任务且店员在岗时 `answerOldest` 有效 pending；过期/离店不回报。
- **玩家门禁**：`GameBootstrap` 只在当前区域为杂货店（`customer route.regionId`）时把 pending 提供给 `ConsultationControlView` 并允许玩家回答；离店/外出后不能从远处回应，回店后未失效的请求才恢复显示。
- **测试**：新增 [CustomerConsultationLifecycle.test.ts](../../tests/integration/customer/CustomerConsultationLifecycle.test.ts) 7 项；适配 [CheckoutService.test.ts](../../tests/integration/customer/CheckoutService.test.ts)。覆盖配置、生成/唯一/过期、离店、回答延长并完成原本会超时的购买、员工在岗/任务门禁、v2 严格恢复与篡改拒绝。

## 3. D04–D07 UI 改动

- **D04 调试收纳**：`ClockDebugView` 的调试面板内新增 `顾客调试面板` 按钮，`CustomerDebugView` 构造时隐藏原独立按钮（`showToggle=false`），`GameBootstrap` 移除 C 键直开；面板移到顶部 HUD 下方完整显示并加“关闭”。修复了 `CustomerDebugView` **既有隐藏缺陷**：实例字段 `toggle: Node` 遮蔽了原型 `toggle()` 方法，导致无法从代码切换；字段改名为 `toggleNode`，现在从调试菜单可开/关。调试信息仍只读，不写任何业务状态。
- **D05 引导**：`ShopUiController.getGuidance()` 仅返回当前阶段的短句：未采购 → “尚未采购商品：去农贸市场采购。”；已采购未上架 → “已采购但尚未上架：到货架补货上架。”；已上架未销售 → “已上架但尚未销售：去收银台（E）接待顾客。”；存在真实销售账本后返回空串。顶部 HUD 保留日期/时间/资金/营业状态/存档/调试/暂停；常驻按钮不再含“顾客调试”。
- **D06 补给/定价分页**：`ShelfTab = "restock" | "price"`，`getShelfTab/setShelfTab` 纯表现；打开货架默认“补货”，切页清空数量/价格草稿和数字编辑器、不改真实经营状态。补货页保留筛选、货架状态、补货滑条/快捷、确认、一键补货及策略；定价页只保留选品、当前实际/参考价、拟设价、毛利预估、滑条、快捷价/±、恢复与“下架未预留”。`getShelfView().tab` 暴露当前页。
- **D07**：`getShelfView().visibleItems` 的 `restockable` 条件改为 `warehouseQuantity > 0 && remainingCapacity > 0`。满货架且仓库仍有货时左侧显示明确通知（并自动换行），右侧仍展示所选商品详情、“货架已满，不能再补入…”并禁用有效补货（`maxRestockQuantity=0`）；过滤为空且货架已满时保留选中详情，不再显示“当前没有可管理的商品”。`setShelfFilter/setShelfCategoryFilter` 只在非满货架清空选择。新增 [ShelfTabs.test.ts](../../tests/unit/shop/ShelfTabs.test.ts) 覆盖分页/草稿清理/满货架筛选/下架恢复。

## 4. D08 高价/参考价/低价对照（12 种子 × 14 日）

测试：[V02AlphaMultiDay.test.ts](../../tests/integration/simulation/V02AlphaMultiDay.test.ts) 中 `TASK-008D D08`，只改零售价（SetRetailPrice），不改需求/成本/员工策略/费用配置。

| 价格（参考价百分比） | 日成交 | 日营收 | 日毛利 | 日净收益 | 价格过高离开占比 |
|---|---:|---:|---:|---:|---:|
| 高价 120% | 1.4 | ¥7.5 | ¥3.0 | -¥15.6 | 94.6% |
| 高价 110%（补充） | 10.3 | ¥44.5 | ¥15.9 | -¥2.6 | 62.9% |
| 参考价 100% | 27.5 | ¥109.7 | ¥32.2 | +¥13.6 | 0% |
| 低价 80% | 27.4 | ¥87.3 | ¥10.2 | -¥8.4 | 0% |

结论：高价会立刻触发价格拒绝、成交与毛利锐减；低价能换量但无法提高成交（需求受逛店/预算/库存约束），单位毛利不足以覆盖费用，净收益为负。参考价是当前 TUNING 下的可用基线。数字取自 12 个确定性种子均值；测试只断言方向、基线与关键均值（1.4 / 27.5 / 27.4 单/日、参考价净 +13.6 元/日），不依赖随机时钟。

## 5. D09 验证（提交前最终实测）

- `npm run typecheck:core` → 退出 0。
- `npm run validate:content` → 3/3。
- `npx vitest run` → **49 文件 250/250**。新增/调整覆盖：咨询 8 项、保存 16 项、货架分页/满货架 2 项、价格对照 1 项，并保留 008C 原有 223 项覆盖。
- `git diff --check` → 0（提交前）。
- **H5 实测**（Cocos Creator 3.8.8 Browser Preview，`http://localhost:7456`，1280×720，Chrome）：
  - 新局 08:01 → 用真实 ShopUiController 采购 10 种 186 件、逐件上架、改价、等待真实顾客与员工收银；随后按统一分钟顺序调用各服务 `advanceTo` 做时间加速（未改 `realMillisecondsPerGameMinute=625`）。
  - 10:32 状态：活跃 3、pending 1、统计 total 6 / pending 1 / expired 5；连续推进 32 分钟到 11:04，pending 始终 0–1、活跃 2–3，区间结束 total 7 / pending 0 / expired 7——没有 33/35/38 式堆积。11:47 再观测：活跃 3、pending 1、待回应面板显示 1 条“橡皮在哪里？”。实图 [03-consult-widget.png](../evidence/TASK-008D/03-consult-widget.png)、[04-consult-expanded.png](../evidence/TASK-008D/04-consult-expanded.png)。
  - 引导：初始“尚未采购商品：去农贸市场采购。”；发生真实销售后为 `""`，HUD 底部不再常驻。见 [08-shop-hud-initial-guidance.png](../evidence/TASK-008D/08-shop-hud-initial-guidance.png)、[07-shop-hud-guidance-cleared.png](../evidence/TASK-008D/07-shop-hud-guidance-cleared.png)。
  - 货架：满货架 40/40、仓库 66 件时“可补货”0 项，左列明确“当前货架已满（40/40），仓库仍有 66 件待上架…”，右侧保留商品与“不能再补入”提示；价格页显示实际 ¥1.80 / 参考 ¥1.50 / 单件毛利 ¥0.70（38.9%）。见 [01-restock-tab-full.png](../evidence/TASK-008D/01-restock-tab-full.png)、[02-price-tab.png](../evidence/TASK-008D/02-price-tab.png)。
  - 调试：展开“调试 ▾”显示“顾客调试面板”；打开后显示当前顾客 3/6、浏览/候队/离店分布、前 3 位顾客真实状态与计划、最近离店原因，可点“关闭”。见 [05-debug-menu.png](../evidence/TASK-008D/05-debug-menu.png)、[06-customer-debug.png](../evidence/TASK-008D/06-customer-debug.png)。
  - **未通过 H5 点击验证 D03 的回答效果本身**（由自动化端到端用例覆盖：回答后耐心 501→507、原将 queue_timeout 的顾客完成 1 分钟现金单）；H5 当前已确认实时 pending 展示与过期计数。微信/真机未验证。

## 6. 风险与后续

- 咨询历史 200 条为有界保留（非无限）；加密/云存档不涉及。
- 咨询 v1 快照被明确拒绝，无迁移；完整存档在 TASK-012A 中只接受当前 v2。
- 顾客调试面板是只读灰盒信息，不代替真实顾客表现/正式美术。
- 本轮所有时间相关 H5 数值为调试时间加速；正常真实等待仍按 `625 ms/游戏分钟`，未改配置。
- 006B–008D 全部仍待人工复核；下一个建议：先做 TASK-012A 验收，再按架构师指令人工试玩。本任务不自动 push。
