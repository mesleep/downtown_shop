# TASK-009C 世界事件运行时：内容契约、确定性调度、六种效果真实读取与统一存档 v2

- **任务 ID**：TASK-009C（2026-12-23，用户授权批次 ③：游戏内事件系统，与 Codex 架构师对接）
- **状态**：**IMPLEMENTED_PENDING_REVIEW**（代码/自动化/H5 三示例/旧档升级/Codex 阶段评审完成；等待用户统一验收，未 push。H5 见证据 README）
- **相关**：[TASK-009A](TASK-009A.md)（美术资源，事件图标）、[TASK-009B](TASK-009B.md)（Event Studio 内容生成器）、[TASK-009D](TASK-009D.md)（美术接入与事件整合）、[EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md)（共享契约与完整语义）、[DATA_SCHEMA](../DATA_SCHEMA.md)（存档 v2）、[DECISIONS](../DECISIONS.md) ADR-029/030

## 1. 目标与范围

在不引入任何脚本/eval/任意代码、不另起随机源、不破坏旧档的前提下，让 Event Studio 导出的**纯 JSON 事件包**真正驱动游戏：

1. 共享内容契约 `WorldEventTypes` + 严格校验 `WorldEventValidator`（白名单、范围、引用、未知字段、脚本标记）。
2. 纯 TS 运行时 `WorldEventRuntime`：统一游戏分钟推进；定时/随机触发；多事件叠加；到期恢复；冷却；历史；严格快照与恢复。
3. **六种效果被真实系统读取**：类别需求、商品需求、类别价格接受度、顾客生成概率/原型权重/客流、供应商停供（真实阻断采购）。
4. 统一存档升 **schema v2**，新增 `worldEvents` section；v1（V0.2 Alpha）旧档在内存中**加法升级**，不重放、不重抽、不改写原 fixture。
5. HUD 活动事件横幅与启动装配（资源包优先、失败回退内置三示例）。
6. 新增 10 项自动化测试并保留原有全部测试。

**不做 / 禁止**：事件不执行脚本、不写任意状态、不直接发钱/改库存/改订单；不改收银/经济/顾客核心结算规则；不引入新 RNG；不做天气视觉/季节循环重做；不改 `tools/event-studio/`（由 009B 负责）；不改 `assets/resources/art`（由 009A/D 负责）。

## 2. 分层与文件

| 层 | 文件 | 职责 |
|---|---|---|
| domain（纯 TS） | `assets/scripts/domain/events/WorldEventTypes.ts` | 事件包/事件/触发器/条件/效果/运行时快照类型；分类/季节/白名单常量；`WORLD_EVENT_MAX_HISTORY=100`、`WORLD_EVENT_MAX_FIRED_OCCURRENCES=400`、`createEmptyWorldEventRuntimeSnapshot(absMinute)` |
| domain | `assets/scripts/domain/events/WorldEventValidator.ts` | `validateWorldEventPack` / `validateWorldEventDefinition` / `validateWorldEventArray`；`WorldEventValidationContext`（category/item/shop/supplier/archetype ID 与 `daysPerSeason`）；错误 `WorldEventValidationError {code,path,message}` |
| domain | `assets/scripts/domain/events/WorldEventSnapshotValidator.ts` | `validateWorldEventRuntimeSnapshot`：严格字段、时间自洽、实例序号、冷却/历史/occurrence 约束；**不要求 eventId 仍在当前内容包** |
| application（纯 TS） | `assets/scripts/application/events/WorldEventRuntime.ts` | 调度、效果查询、HUD 视图、快照导出/恢复；`advanceTo` 逐分钟处理；随机只调用注入的 `WorldEventRandomSource.nextUint32()` |
| application | `assets/scripts/application/events/EventAwareCustomerDemandPolicy.ts` | 将活动事件读取为 `CustomerDemandPolicy` 新钩子；唯一适配器，无缓存/无状态 |
| application | `assets/scripts/application/events/WorldEventBootstrap.ts` | 组合根辅助：`createNewWorldEventRuntime` / `restoreWorldEventRuntime`；条件读取器 `createWorldEventConditions(economy)`（已完成订单数/门店等级/钱包余额） |
| application | `assets/scripts/application/events/DefaultWorldEventPack.ts` | 内置三示例包（与 `assets/resources/events/world_events.json` 一致）；`worldEventValidationContextFromConfig`；`cloneDefaultWorldEventPack` |
| infrastructure | `assets/scripts/infrastructure/events/CocosWorldEventPackSource.ts` | `loadCocosWorldEventPack()`：`resources.load("events/world_events", JsonAsset)`；失败/缺失 `console.warn` 并 resolve `undefined`（由组合根回退内置包） |
| presentation | `assets/scripts/presentation/events/WorldEventBannerView.ts` | HUD 活动事件横幅（名称/图标/剩余时间，最多 3 条 + `+N` 计数） |
| bootstrap | `GameRuntime.ts` / `GameBootstrap.ts` | 构造/恢复时创建 `worldEvents`；`EventAwareCustomerDemandPolicy` 注入 `CustomerStoreSimulation`；每帧先推进事件再推进顾客；supplier provider 注入 `ShopUiController`；Banner 刷新 |
| 资源 | `assets/resources/events/world_events.json`（+ `.meta`） | 正式事件内容包（schemaVersion 1 / packVersion 1.0.0 / 三事件） |
| 存档 | `application/save/GameSaveSnapshot.ts`、`GameSaveSnapshotValidator.ts`、`GameSaveService.ts` | `schemaVersion=2`、`worldEvents` section、v1 加法升级、跨域时间对齐、恢复重建 |

依赖方向：`domain/events` 不依赖 cc/应用层；`application/events` 依赖 domain/events 与既有 domain 接口；Cocos 读取只在 `infrastructure/events`；HUD 只在 presentation；`GameBootstrap`/`GameRuntime` 负责装配。

## 3. 内容契约摘要

> 完整字段表、范围、语义与示例以 [EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md) 与 [DATA_SCHEMA](../DATA_SCHEMA.md) 为准；本节只摘录运行时实现要点。

- 内容包：`{ schemaVersion: 1, packVersion: "x.y.z", events: [1..200] }`；包内 `eventId` 唯一；根/包/事件/触发器/效果均**拒绝未知字段**（`EVENT_FIELD_INVALID`）。
- 单事件必填：`schemaVersion(1)`、`eventId`（`^[a-z][a-z0-9_]{2,63}$`）、`name`（1–40 字符、非空白）、`category`（7 类）、`description`（0–500）、`priority`（0–1000 整数）、`durationMinutes`（1–525600 整数）、`cooldownDays`（0–365 整数）、`trigger`、`effects`（1–8 条）、`tags`（≤10 个、去重、`^[a-z0-9_]{1,24}$`）；可选 `visuals {icon?, background?}`（资产 ID 正则，只登记资源 ID，不校验运行时资源是否存在）。
- Trigger：
  - `scheduled { type, season, dayRange:[start,end], startMinuteOfDay(0..1439), conditions[] }`，`1 ≤ start ≤ end ≤ daysPerSeason`（正式 28）。
  - `random { type, chanceBps(1..10000), checkIntervalMinutes(1..1440), conditions[] }`。
  - `conditions` 为 `{type,value}[]`（≤8 条、按顺序全部满足）：`min_completed_orders`（≥0）、`min_shop_level`（1..999）、`min_wallet_cents`（≥0）、`max_wallet_cents`（≥0）；整数安全值上限 100000000000。
- Effects `{type,targetId,value,archetypeId?}`（六种白名单，targetId 必须存在于当前配置注册表；`archetypeId` 仅 `customer_spawn_multiplier` 可选）：
  `category_demand_multiplier`、`item_demand_multiplier`、`category_price_acceptance_multiplier`、`customer_spawn_multiplier`、`shop_footfall_multiplier` 的 `value` 为 0.01–5 的倍率、最多 4 位小数；`supplier_availability` 的 `value` 只能为 0 或 1。
- 文本字段做脚本标记二次拒绝（`eval(`、`new Function`、`javascript:`、`<script`、`import(` → `EVENT_SCRIPT_FORBIDDEN`）；校验器从不执行内容，运行时只按枚举分发。事件内容本身是纯声明式数据，不提供任何通用表达式/脚本入口。
- 错误码：`EVENT_ROOT_INVALID`、`EVENT_PACK_INVALID`、`EVENT_FIELD_INVALID`、`EVENT_ID_DUPLICATE`、`EVENT_EFFECT_TARGET_UNKNOWN`、`EVENT_SCRIPT_FORBIDDEN`；错误带 JSON 路径（如 `$.events[1].effects[0].value`）。

## 4. 运行时调度语义（已实现）

### 4.1 推进

- `WorldEventRuntime.createNew(packRaw, context, hooks, startMinute)`：校验内容包 → 以 `startMinute - 1` 为起点 → `advanceTo(startMinute)`（因此若 `startMinute` 恰为某事件触发/检查点，新局在起始分钟即处理一次）。
- `advanceTo(absMinute)`：要求非负安全整数且不早于 `lastProcessedMinute`（否则 `WORLD_EVENT_INVALID_ADVANCE` / `WORLD_EVENT_TIME_REWIND`），**逐分钟** `step(minute)`：`expireCooldowns → expireActiveEvents → triggerScheduledEvents → triggerRandomEvents`。大帧/跨多日也只按分钟逐步处理，不会跳过排期或检查点。
- `GameBootstrap.update`：先 `session.advanceRealTime(wholeMilliseconds)` → `runtime.worldEvents.advanceTo(absMinute)` → `customerSimulation.advanceTo(absMinute)` → 咨询/员工/收银/财务；保存的 `worldEvents.lastProcessedMinute` 与 session 当前分钟一致。

### 4.2 定时事件（`scheduled`）

- 每个游戏年周期内，在 `season` 的季内第 `dayRange[0]` 天 `startMinuteOfDay` 触发**一次**；`dayRange[1]` 只参与校验、`triggerKey` 与 Event Studio 的“最晚可触发日”展示（**不会**在窗口内每天/重复触发）。
- 触发时刻检查：事件未处于活动期；无未到期冷却；条件全部满足；`triggerKey = <eventId>::sched:<yearCycle>:<season>:<start>-<end>` 未出现在 `firedOccurrences`。
- 活动到 `endsAtMinute = startedAtMinute + durationMinutes` 到期；`endedAtMinute = endsAtMinute`（调度边界，不依赖现实帧）；记录历史 `outcome:"completed"`；若定义仍存在且 `endsAtMinute + cooldownDays*1440 > minute`，写入/覆盖冷却 `{eventId, untilMinute}`。
- `triggerKey` 使同一排期在同一年周期内最多触发一次；跨年 `yearCycle` 变化后可再次触发（冷却仍生效）。

### 4.3 随机事件（`random`）

- 在绝对游戏分钟 `minute % checkIntervalMinutes === 0` 的检查点（绝对分钟自第 1 日 00:00 起算），按**优先级降序、eventId 升序**依次检查。
- 只有当事件未在活动期、不在冷却、且条件全部满足时，才调用 `hooks.random.nextUint32()` 一次：`roll = floor(nextUint32() % 10000)`；`roll < chanceBps` 才触发。**条件不满足/活动占用/冷却中不消耗随机数**。
- 触发用 `triggerKey = <eventId>::random:<minute>`，`instanceId = world_event_<6 位以上序号>`；活动/历史/冷却规则同定时事件。冷却从结束时刻起算；冷却期内该检查点直接跳过（不掷骰）。
- 唯一随机源是 `GameSession` 的 `xorshift32-v1`（`session.nextRandomUint32()`），注入为 `hooks.random`；事件快照**不保存 RNG**；恢复快照绝不重抽；随机失败/成功的消耗顺序与优先级顺序固定，可复现。

### 4.4 叠加、优先级与边界

- 同一时刻多个活动事件：**同一效果类型 + 同一 targetId 的倍率相乘**（bps 逐次 `clamp(0, 1e8)`，每步四舍五入到整数 bps）；`supplier_availability` **任一活动事件为 0 即停供**（`1` 不会覆盖 `0`）；不同 target/类型互不影响。
- 同一事件内重复的“同类型 + 同 targetId”效果同样相乘；不同目标的 `customer_spawn_multiplier` 分开：不带 `archetypeId` 的乘入整体生成概率/客流，带 `archetypeId` 的只乘入对应原型权重。
- `priority` 不改变倍率大小；用于活动事件 HUD 排序（priority 降序 → startedAt 升序 → eventId 升序）、随机事件检查顺序、同刻结束事件的历史排序。
- 冷却：`cooldowns[{eventId, untilMinute}]`；同一 eventId 仅保留一条（新结束覆盖）；过期条目在推进中清理；快照校验要求 `untilMinute > lastProcessedMinute`。
- 历史上限 100 条（旧→新，按结束分钟非降序）；`firedOccurrences` 上限 400 条（超出丢最旧）；活动事件上限（快照校验）200、冷却 200。
- 未知 eventId（事件被内容包删除/改名后读旧档）：`activeEvents`/`history`/`cooldowns` 原样保留、不使旧档失效；`getActiveEventViews()` 跳过无定义项；效果查询跳过无定义项；该类活动到 `endsAtMinute` 仍会正常移入历史（`completed`），但因无定义不写冷却；`instanceId/eventSequence` 连续。

## 5. 六种效果的真实读取路径

所有读取在事件推进/生效后即时计算；到期后自动恢复，无缓存。`EventAwareCustomerDemandPolicy` 是连接 `WorldEventRuntime` 与顾客系统的唯一适配器，`GameRuntime.buildNewRuntime` 始终注入 `EventAwareCustomerDemandPolicy(worldEvents)`。

| 效果 | 真实消费者（代码位置） | 读取语义 |
|---|---|---|
| `category_demand_multiplier`（category） | `CustomerStoreSimulation.decide`（及旧 `CustomerSimulation` 对应路径）：类别选择权重 = `preferredCategoryWeights[categoryId] × categoryDemandMultiplierBps(shopId, categoryId)`（≥0）；经 `EventAwareCustomerDemandPolicy.categoryDemandMultiplierBps` → `events.getCategoryDemandMultiplierBps` | 影响顾客**先选哪个类别**；当前不自动乘入该类别下每个商品的权重，也不做父分类聚合 |
| `item_demand_multiplier`（item） | `EventAwareCustomerDemandPolicy.assess` 返回 `demandMultiplierBps`；`CustomerStoreSimulation.decide` 中已选类别内商品权重 = `preferredCategoryWeights[categoryChoice] × max(1, assessment.demandMultiplierBps)`；`accepts` 还要求 `demandMultiplierBps > 0` | 只影响权重，不改变价格/预算/购买数量上限 |
| `category_price_acceptance_multiplier`（category） | `EventAwareCustomerDemandPolicy.assess` 返回 `priceAcceptanceMultiplierBps`；`CustomerStoreSimulation.accepts`：`limit = floor(referencePriceCents × priceToleranceBps × priceAcceptanceMultiplierBps / 1e8)`，`actualPriceCents ≤ limit` 才可接受 | 只改变某类别顾客对价格的接受上限；不改实际售价/账本；拒绝时按 `price_too_high` 离店（沿用原逻辑） |
| `customer_spawn_multiplier`（shop，可选 `archetypeId`） | `CustomerStoreSimulation.maybeSpawn`：`spawnProbabilityMultiplierBps = policy.spawnProbabilityMultiplierBps(shopId)` 与 `archetypeSpawnWeightMultiplierBps(shopId, archetypeId)` | 无 `archetypeId`：与 `shop_footfall_multiplier` 相乘得到整体生成概率倍率；有 `archetypeId`：只乘对应原型的 `spawnWeight`（`spawnWeight × bps / 10000`），不改变整体生成概率，也不影响其他原型 |
| `shop_footfall_multiplier`（shop） | `WorldEventRuntime.getSpawnProbabilityMultiplierBps(shopId)`（与无原型 spawn 相乘）→ `EventAwareCustomerDemandPolicy.spawnProbabilityMultiplierBps` → `CustomerStoreSimulation.maybeSpawn` | 实际生效概率 `clamp(round(spawnProbabilityBps × spawnMultiplierBps / 10000), 0, 10000)`；`spawnMultiplierBps <= 0` 时本次检查不生成（且不消耗随机）；只影响生成概率，不改在店顾客；仍是每 `spawnRules.checkIntervalMinutes` 的检查点、受访问时段/上限约束 |
| `supplier_availability`（supplier，0/1） | `GameBootstrap` 向 `ShopUiController` 注入 `(supplierId) => runtime.worldEvents.isSupplierAvailable(supplierId)`；`ShopUiController.openPurchase` 与 `submitPurchase` 两处读取 | 任一活动事件为 0 → `isSupplierAvailable=false`：`openPurchase` 直接拒绝并提示“该供应商暂停供货”；已停留采购弹窗时 `submitPurchase` 在调用 `PurchaseStock` **之前**重新读取，拒绝提交且不改资金/库存；事件结束恢复后同一弹窗可正常提交；只影响采购入口，不影响已下订单/其他供应商（当前仅 `supplier_market`） |

补充：`CustomerStoreSimulation` 与旧 `CustomerSimulation` 都读取 `categoryDemandMultiplierBps` / `spawnProbabilityMultiplierBps` / `archetypeSpawnWeightMultiplierBps` 钩子与 `assess`；`CustomerDemandPolicy` 新钩子均为可选，缺省按中性 10000 bps（`neutralEventAwarePolicy()` 提供全钩子中性实现）。

## 6. 统一存档 v2 与 v1 加法升级

- `GameSaveSnapshot.schemaVersion` 升为 **2**；根新增必填 section `worldEvents: WorldEventRuntimeSnapshot`（`schemaVersion:1`，字段：`lastProcessedMinute`、`eventSequence`、`activeEvents[]`、`firedOccurrences[]`、`cooldowns[]`、`history[]`），与 `session` 等一样由 `GameRuntime.exportSaveSnapshot` 捕获；**不含 RNG/暂停令牌/Cocos 对象**。
- 校验：`validateGameSaveSnapshot` 根字段严格（v2 必含 `worldEvents`、未知字段拒绝）；`worldEvents` 走 `validateWorldEventRuntimeSnapshot`（精确字段/类型/范围、活动事件 `endsAtMinute > lastProcessedMinute ≥ startedAtMinute`、历史 `endedAtMinute ≥ endsAtMinute` 且不晚于 `lastProcessedMinute`、实例 ID 序号 ≤ `eventSequence` 且 active/history 不重复、`firedOccurrences` 去重与 occurrence key 正则、冷却唯一且未到期、历史上限 100、冷却上限 200、活动上限 200）；跨域时间对齐新增 `worldEvents.lastProcessedMinute === session 当前绝对分钟`；`restoreFromSave` 重建 `WorldEventRuntime` 后各 section 逐项 canonical round-trip 校验，全部通过才替换 `current`。
- **v1（V0.2 Alpha）读取**：`schemaVersion:1` 且根字段仅 v1 允许集合（无 `worldEvents`、无未知字段）→ 校验时在内存中构造 `{...raw, schemaVersion:2, worldEvents: createEmptyWorldEventRuntimeSnapshot(migratedMinute)}`，其中 `migratedMinute = session.clock.time.dayIndex*1440 + minuteOfDay`；空事件调度状态：`lastProcessedMinute=保存分钟`、`eventSequence=0`、无活动/历史/冷却/已触发记录。**不重放**旧时段事件、**不重抽**随机、不改写任何 v1 section；后续校验/恢复与 v2 相同。原始 `tests/fixtures/save/v02-alpha-save.json` 保持 v1 不修改；`V02AlphaSaveFixture.test.ts` 断言原始 `schemaVersion=1`、校验后 `schemaVersion=2`、`worldEvents.lastProcessedMinute=579` 且完整恢复。
- **拒绝**：旧 Alpha 形态（无统一 `schemaVersion`，含 `state/rngState/gameVersion` 等）→ `UNSUPPORTED_SAVE_SCHEMA_VERSION`；`schemaVersion` 非 1/2（如 999、0、字符串）→ `UNSUPPORTED_SAVE_SCHEMA_VERSION`；v2 缺 `worldEvents` 或含未知根字段 → `INVALID_SAVE_ROOT`；`worldEvents` 损坏/时间不一致 → `INVALID_WORLD_EVENTS_SNAPSHOT` / `INVALID_WORLD_EVENTS_TIME` / `INVALID_WORLD_EVENTS_SEQUENCE`（由统一校验包裹/传播，见 `GameSaveSnapshotValidator` 的 section 校验）。内容版本/指纹不符仍拒绝（本次不改变内容迁移策略）。
- 恢复后 `GameBootstrap` 以同一事件包重建 runtime（`restoreWorldEventRuntime`），活动事件剩余时间/倍率立即按快照生效；不因恢复而重新触发或重新掷骰；`WorldEventRuntime.restoreSnapshot` 不调用 `advanceTo`。
- 说明：Event Studio 的隔离试跑模型与运行时是两套实现；二者共享 JSON 契约与三示例语义，但 Event Studio 不读写正式存档。

## 7. 启动装配与 HUD

- `GameBootstrap.loadAndInitialize`：先常规读取 manifest（唤醒 resources bundle，避免同帧读取 `art/`、`events/` 子目录时误报 “Bundle resources doesn't contain”），随后 `Promise.all([PixelArtLibrary.ensureLoaded().catch(...→null), loadCocosWorldEventPack()])`；`eventPackRaw` 传入 `GameRuntime.getOrLoad` / `createNewFromConfig` / `restoreFromSave`。事件包加载失败 → `undefined` → `WorldEventRuntime` 使用内置三示例包（`cloneDefaultWorldEventPack()`）；不阻断核心玩法。成功加载的资源包仍经 `validateWorldEventPack` 校验，非法包由 runtime 抛错（当前启动层未单独捕获事件包校验错误，沿用配置加载失败界面/日志路径；作为已知边界记录）。
- 新游戏/继续/重新开始/切场景：`GameRuntime` 单例持有 `worldEvents`；新游戏用同一事件包；继续用快照 + 同一事件包恢复；切场景不重建、不重触发。
- HUD：`WorldEventBannerView` 在 `initializeScene` 创建、`update` 中 `refresh(runtime.worldEvents.getActiveEventViews())`；无活动事件隐藏；最多显示前 3 条（名称 · 剩余时间，带事件图标）+ 第 4 条起显示 `+N`；排序 priority 降序 → 开始时间升序 → eventId 升序；剩余时间格式 `剩X时Y分` / `剩X小时` / `剩Y分钟`；像素风深青灰底+暖金描边，图标来自 `PixelArtLibrary.getIcon(def.visuals.icon)`，无资源时无图标仍显示文字。

## 8. 内置三示例与预期时刻/倍率

正式资源 `assets/resources/events/world_events.json` 与 `DefaultWorldEventPack.ts` 内容一致（`WorldEventValidator.test.ts` 断言两者相等）；`packVersion=1.0.0`。起始日特意选在春季第 5 日/第 8 日与夏季第 1 日，避开春季第 1–2 日，**不改变既有 V0.2 首两日经济/存档回归基线**。

| 事件 | 类别 / 优先级 | 触发 | 持续 | 效果 | 真实生效时刻（绝对游戏分钟，day0 00:00=0） | 到期 | 冷却 |
|---|---|---|---|---|---|---|---:|
| `event_summer_heat_001` 持续高温 | weather / 60 | 夏季第 1 日 08:00（春28+夏1 → 第 29 日 08:00） | 4320 分（3 天） | `category_demand_multiplier category_drinks ×1.30` | 40800 | 45120（夏季第 4 日 08:00） | 7 天（直到 55200） |
| `event_spring_rain_001` 连续阴雨 | weather / 40 | 春季第 8 日 08:00（第 7 日 08:00） | 2880 分（2 天） | `shop_footfall_multiplier shop_main ×0.65` | 10560 | 13440（春季第 10 日 08:00） | 3 天（直到 17760） |
| `event_school_sports_001` 学校运动会 | town / 55 | 春季第 5 日 08:00（第 4 日 08:00） | 720 分（12 小时） | `customer_spawn_multiplier shop_main ×1.5 archetypeId customer_student` + `category_demand_multiplier category_drinks ×1.25` + `category_demand_multiplier category_snacks ×1.15` | 6240 | 6960（春季第 5 日 20:00） | 5 天（直到 14160） |

- 生效期倍率（`WorldEventRuntime.test.ts` 实测断言）：运动会期间 `category_drinks=12500`、`category_snacks=11500`、`customer_student` 生成权重 `15000`、整体生成概率 `10000`；阴雨期间整体生成概率 `6500`；高温期间 `category_drinks=13000`；各自到期后全部回到 `10000` 并写入历史/冷却。三事件时间不重叠。
- 如实说明：现有商品分类没有“运动用品/体育用品”类别，运动会只使用现有 `category_drinks`/`category_snacks` 需求与 `customer_student` 原型生成权重，不伪造新类别；`event_school_sports_001` 的图标/背景 ID 为 `icon_event_sports` / `event_school_sports`（`icon_event_sports` 已存在于美术资源；`background` 仅登记 ID，当前不加载背景图）。

## 9. 测试证据

**本轮实测（2026-12-23，docs-writer 复跑）**：事件相关 4 个文件 + 存档 v2 相关测试全部通过；本轮 9 文件 56/56 中事件占 10 项（另 1 项为保存 v2 迁移，见 [TASK-008E](TASK-008E.md)）。

| 测试文件 | 用例数 | 覆盖 |
|---|---:|---|
| `tests/unit/events/WorldEventValidator.test.ts` | 3 | 正式 `world_events.json` 与内置包一致并通过校验（三 eventId、packVersion、效果）；六种白名单效果可同时通过，未知字段 `script` 拒绝，`eval(` 文本 `EVENT_SCRIPT_FORBIDDEN`；未知 targetId、value>5、>4 位小数、supplier value≠0/1、非 spawn 效果带 `archetypeId`、`dayRange` 逆序、条件值越界、重复 eventId、非法 packVersion 全部拒绝 |
| `tests/integration/events/WorldEventRuntime.test.ts` | 4 | 三示例按真实配置时间触发/叠加/到期恢复/历史/冷却且不消耗随机；六效果多事件叠加（`1.3×1.1=1.43` 等）、按原型权重、供应商 0 胜过 1、`EventAwareCustomerDemandPolicy.assess` 真实读取、到期全还原；随机事件只用注入源、恢复不重抽/不重复触发、条件不满足不消耗随机；统一存档 v2 活动/冷却/历史/剩余时间完整恢复，继续只结束一次不重置不重触发，`GameRuntime` 顾客策略确实读到事件倍率、恢复前后 RNG 状态一致 |
| `tests/unit/customer/EventSpawnHooks.test.ts` | 2 | 真实 `CustomerStoreSimulation`：`spawnProbabilityMultiplierBps=0` 阻止生成、恢复 10000 后生成；`archetypeSpawnWeightMultiplierBps` 使 `customer_student` 权重 ×5（160 种子对照） |
| `tests/unit/shop/SupplierAvailabilityEvent.test.ts` | 1 | 真实 `ShopUiController`：停供时 `openPurchase` 拒绝且资金不变；已打开弹窗后变为停供 → `submitPurchase` 拒绝且不改资金/库存/订单；恢复后同一弹窗提交成功，库存/资金只变一次 |
| `tests/unit/save/GameSaveSnapshotValidator.test.ts`（既有文件 +1） | +1 | v1 V0.2 快照加法升级为 v2、空事件、不重抽；v1 根若混入 `worldEvents` 等未知字段仍拒绝 |
| `tests/integration/save/V02AlphaSaveFixture.test.ts`（既有更新） | 1 | 原始 fixture 仍为 v1；校验后 v2、`worldEvents.lastProcessedMinute=579`；恢复保留在途员工收银/订单/咨询/UI 序号/位置 |
| `tests/integration/save/UnifiedSavePlayerIdleCheckout.test.ts` 等既有存档测试 | — | 60 分钟周期/1.8s 合并/在台空闲/升级保存等既有回归继续通过（全量 58 文件 310/310，主代理实测） |

- 全量：**58 文件 310/310**；`typecheck:core` 0；`validate:content` 3/3（2026-12-23 23:12 实测）。
- 未运行：H5 实图/实点（主代理）、微信小游戏/真机、Event Studio 浏览器 smoke 的本次复跑（009B 已实测 27 项，见其 README；本文不重复声称）。

## 10. H5 证据（最终实测已回填）

- [ ] H5 中实际推进到春季第 5 日 08:00 的“学校运动会”横幅（图标/名称/剩余时间）与活动结束恢复；夏季第 1 日“持续高温”、春季第 8 日“连续阴雨”同理。
- [ ] 事件生效期间顾客类别/生成变化与停供采购阻断的真实界面（如主代理构造演示事件/调整时间演示包）。
- [ ] 旧 v1 存档在 H5 继续游戏成功（内存升级为 v2）与 v2 存档保存/继续/覆盖。
- [ ] 活动事件横幅与美术整合、标题/开始菜单截图（与 009D 共用证据）。
- [ ] 截图文件名与结论由主代理写入 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md)；截至本文编写时 `docs/evidence/TASK-009/` 尚无 H5 截图。

## 11. 已知限制与未验证

1. **父分类/跨层聚合未实现**：只精确匹配效果 `targetId`；`category_demand_multiplier` 对父分类（`category_food_and_drinks` 等）不自动下钻到子分类，`item_demand_multiplier` 不自动并入所属分类；顾客原型当前只配置叶子分类权重，因此对父分类的事件效果实际不影响决策。
2. **类别需求只影响类别选择**：`category_demand_multiplier` 不直接乘进商品权重（商品权重读 `item_demand_multiplier`）；若后续希望“类别需求同时抬升该类别内所有商品”，需扩展读取语义并补测试。
3. **定时事件只在 `dayRange[0]` 触发一次/年周期**；`dayRange[1]` 目前只作校验/展示/triggerKey；条件只在触发时刻评估，不满足不会在窗口内重试。跨年按 `yearCycle` 重触发（冷却仍生效；游戏年=4 季×28 日=112 游戏日，冷却上限 365 天可跨年阻止下一次同排期）；Event Studio 隔离试跑只演示最早触发日一次，两者口径已在设计文档说明。
4. **随机事件检查点**：`minute % checkIntervalMinutes === 0` 以第 1 日 00:00 为原点；新局/恢复从当前分钟继续，不补检查过去分钟；恢复后只从快照 `lastProcessedMinute` 向前推进。检查顺序按 priority 降序/eventId 升序，多次检查的 RNG 消耗顺序固定；无“随机事件固定窗口”机制。
5. **每步 bps 四舍五入**：多倍率连乘时每步 `Math.round` 到整数 bps，理论上最终值与“先精确相乘再取整”可能有 1 bps 级差异；示例倍率均为整百 bps，不触发差异。
6. **供停供只覆盖采购入口**：`supplier_availability` 只在 `ShopUiController.openPurchase/submitPurchase` 生效；员工自动补货/未来其它采购路径不在当前范围（当前员工不自动采购）。`value=1` 仅表示“不停供”，不能解除其它事件的 0。
7. **事件包校验失败/资源缺失**：`loadCocosWorldEventPack` 读取失败 → 内置包；若 `world_events.json` 存在但校验不通过，`WorldEventRuntime.createNew` 抛 `WorldEventValidationError`；启动层当前未单独为事件包校验失败做降级/专属 UI（会沿配置初始化失败路径呈现/记录），属已知边界，需主代理 H5 验证正常资源路径；若主代理希望“非法事件包回退内置包”，应在组合根统一捕获并记录，不在本任务擅改。
8. **内容包热更新**：修改 `world_events.json` 后需重新导入 Creator 资源并重启/重载预览才会进入正式游戏；运行中不热重载；Event Studio 导出不会自动写入 `assets/resources/events/`（需人工落盘/导入，见设计文档数据流）。
9. **HUD**：活动横幅最多 3 条 + `+N`；`+N` 不是可点击展开列表；`visuals.background` 仅登记，不加载背景图；未知事件不显示。
10. **未验证**：H5 实机、微信小游戏模拟器/真机、性能/长时运行（365 天内大量随机事件/长历史）、Event Studio 浏览器 smoke 本次复跑；`validate:content` 是否覆盖 `world_events.json` 需主代理确认（当前 `validate:content` 入口为 `tests/unit/config/contentFiles.test.ts`，事件包校验在独立测试 `WorldEventValidator.test.ts` 中读取真实资源断言）。
11. **Event Studio 与运行时两套校验的已登记差异**：Studio 条件条数不设上限（运行时 ≤8）、条件值无上限（运行时 ≤1e11 / 等级 ≤999）、`checkIntervalMinutes` 5–1440（运行时 1–1440）、`visuals` ID 至少 3 字符（运行时 2 字符）、文本长度按 Unicode 码点（运行时 UTF-16 码元）、target 选项为静态列表。运行时校验为最终关卡，Studio 可导出的个别边界值会被运行时拒绝；三示例与常用范围一致；详见 [EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md) §12 与 [TASK-009B](TASK-009B.md) §8，待主代理/Codex 决定是否统一。

## 12. 下一步

- 主代理：完成 H5 最终验证 → 回填 §10 与证据 README、更新 `ROADMAP.md`/`README.md` 状态；若 Codex 架构师对事件契约/效果/叠加/随机有修改意见，先同步 [EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md) 与测试再改代码。
- 后续可选（未授权前不做）：父分类聚合、事件背景图、事件列表展开、员工采购停供联动、事件内容热重载、`validate:content` 纳入事件包。


---

## 12. 主代理最终实测与 Codex 处置（2026-12-23 23:10）

- H5 三示例真实触发/到期/恢复（统一服务加速，Creator 3.8.8 Preview 1280×720，独立 profile）：
  - 学校运动会：春5日08:00 active(720)→`drinks12500/snacks11500/student15000`，HUD 横幅；保存→刷新→继续仍 active(remaining673)、无重复触发/无重抽；20:00 到期全回10000、history ended6960、冷却至14160。
  - 连续阴雨：春8日08:00 active(2880)→spawn6500；春10日08:00 到期恢复10000、冷却至17760。
  - 持续高温：夏1日08:00 active(4320)→drinks13000；夏4日08:00 到期恢复10000、冷却至55200。
  - 三次 history 按结束时刻保留；跨存档快照事件 section 在 H5 实际工作。
- 旧 v1 fixture：`migrateGameSaveV1ToV2` 独立纯函数迁移（3 项单测：不改入参、幂等、重复）；H5 注入 v1 后继续：`schemaVersion=2`、`worldEvents` 空、`lastProcessedMinute=583`、原员工在途订单继续，手动保存 `saved/storage_main/SAVE_OK`；原 fixture 未被改写。
- Codex 建议处置：独立迁移函数、重叠不同到期测试（A 60min×1.3 + B 120min×1.1：14300→11000→10000）、HUD 字号放大、资产/指南/示例文档均完成；**随机流独立性未改**（仍复用 Session xorshift32，登记为限制）；条件边界差异保留（运行时最终关卡）。证据 [README](../evidence/TASK-009/README.md) §3/§5、[Codex 评审](../reviews/CODEX-REVIEW-2026-12-23.md)。
