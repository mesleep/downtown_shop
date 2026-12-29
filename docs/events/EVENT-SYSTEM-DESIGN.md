# 世界事件系统设计（EVENT-SYSTEM-DESIGN）

> 版本：2026-12-23 · 适用：TASK-009B（Event Studio）、TASK-009C（事件运行时）、TASK-009D（表现接入）、统一存档 schema v2
> 状态：代码与自动化已落地；H5 最终实测/Codex 架构师反馈/人工验收待主代理回填（见 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md)）。本文描述**已实现**的契约与语义；标注“已知限制”的内容是当前边界，不是承诺已支持。
> 相关：[DATA_SCHEMA](../DATA_SCHEMA.md)（存档 v2 与事件 JSON 契约）、[ARCHITECTURE](../ARCHITECTURE.md)、[DECISIONS](../DECISIONS.md) ADR-029~032、[TASK-009B](../tasks/TASK-009B.md)、[TASK-009C](../tasks/TASK-009C.md)。

## 1. 定位与原则

- 事件是**纯 JSON 声明式内容**：由独立工具 Event Studio 创作、校验、导出；游戏运行时只读取并严格校验 JSON，再按白名单解释执行。**无脚本、无 `eval`、无 `new Function`、无动态模块/表达式、无网络**。
- 事件效果只能通过**六种白名单效果**作用于既有系统（顾客需求/价格接受/生成、门店客流、供应商供货），不直接改钱包、库存、订单、账本、等级或存档字段；不按商品名/角色名硬编码。
- 唯一随机源是 `GameSession` 的 `xorshift32-v1`；事件不新建 RNG、不保存 RNG 状态、恢复不重抽。事件调度快照进入统一存档（schema v2），可完整恢复。
- 事件内容包与静态配置（`configs/*.json` + `configFingerprint`）**分离**：`world_events.json` 不参与 `configFingerprint`，内容增删不会让旧档因指纹变化而失效；调度状态按快照恢复。
- 事件不改变固定规则/平衡参数；三示例起始日避开 V0.2 首两日，避免改变既有存档/经济回归基线。

## 2. 数据流：Event Studio ↔ 游戏运行时

```text
[Event Studio 独立静态页 tools/event-studio/]               （不读写游戏存档/资源；仅 localStorage 草稿 key town_shop.event_studio.draft.v1）
   │  编辑 / 校验 / 预览 / 隔离试跑（固定种子，内存）
   │  导出：单事件 JSON 或整包 { schemaVersion:1, packVersion, events:[...] }
   ▼
[人工落盘]  assets/resources/events/world_events.json     （整包；当前 3 示例 packVersion 1.0.0）
   │  （由人工/主代理复制；Event Studio 不写该目录）
   ▼
[Cocos Creator 3.8.8 资源导入]  world_events.json + .meta  （新增/修改后需重新导入并重启/重载预览）
   ▼
[GameBootstrap.loadAndInitialize]  loadCocosWorldEventPack() → resources.load("events/world_events", JsonAsset)
   │  失败/未导入 → undefined → GameRuntime 回退内置 DefaultWorldEventPack（三示例）
   ▼
[WorldEventRuntime.createNew / restoreFromSnapshot]  validateWorldEventPack(pack, contextFromConfig)
   │  context：categories / items / shops / suppliers / customer_archetypes ID + daysPerSeason
   ▼
[WorldEventRuntime]  advanceTo(绝对游戏分钟)：到期恢复 → 定时排期 → 随机检查
   │  读取接口：倍率/生成/停供/活动视图/历史/冷却/快照
   ├──▶ EventAwareCustomerDemandPolicy → CustomerDemandPolicy 钩子 → CustomerStoreSimulation（及旧 CustomerSimulation）
   │       类别需求、商品需求、类别价格接受度、顾客生成概率、原型生成权重、门店客流
   ├──▶ ShopUiController（注入 supplier provider）→ openPurchase / submitPurchase 停供阻断
   ├──▶ WorldEventBannerView（HUD 活动事件横幅）
   └──▶ GameSaveSnapshot v2.worldEvents（统一存档；恢复后继续同一状态，不重放/不重抽）
```

- 游戏内直接改 `assets/resources/events/world_events.json` 也走同一校验；Event Studio 与游戏运行时**不共享 JS/TS 代码**，共享的是 JSON 契约与三示例；契约由两侧各自的测试与本文档对齐（见 §12 已知差异）。
- 未来可做导入工具/热重载，但当前**不做**：导出后需人工替换 `assets/resources/events/world_events.json`、在 Creator 中重新导入并重启预览，才会进入正式游戏。直接改文件而不重启预览/不重载时，运行中的 runtime 仍使用旧事件包。

## 3. 内容包契约（schemaVersion 1）

### 3.1 内容包（`WorldEventPack`）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `schemaVersion` | 整数 | 必须为 `1` | 包与事件各自的 schemaVersion 都固定 1 |
| `packVersion` | 字符串 | `^\d+\.\d+\.\d+$` | 内容包版本，如 `1.0.0`；Event Studio 顶栏编辑/“补丁 +1”；运行时仅记录/展示，不参与调度或存档指纹 |
| `events` | 数组 | 1..200 条（校验器 `validateWorldEventArray`）；`eventId` 唯一 | 事件定义；未知根字段/缺失字段拒绝 |

当前正式包：`assets/resources/events/world_events.json`，`packVersion="1.0.0"`，3 个事件（§8）。`DefaultWorldEventPack.ts` 为同内容内置回退。

### 3.2 事件定义（`WorldEventDefinition`）

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---:|---|---|
| `schemaVersion` | 整数 | 是 | `1` | 单事件版本 |
| `eventId` | 字符串 | 是 | `^[a-z][a-z0-9_]{2,63}$`；包内唯一 | 稳定 ID；建议 `event_<主题>_<序号>`。删除/改名视为不同事件（见 §11） |
| `name` | 字符串 | 是 | 1–40 字符；trim 后非空白 | 显示名（HUD/预览） |
| `category` | 枚举 | 是 | `market` / `festival` / `weather` / `town` / `npc` / `shop` / `random` | 7 类；中文标签见 §4；仅分类/展示/筛选，不改变调度 |
| `description` | 字符串 | 是 | 0–500 字符 | 说明文本；仅展示，不参与逻辑 |
| `priority` | 整数 | 是 | 0–1000 | 排序/检查顺序，不改变倍率；越大越优先（§8） |
| `durationMinutes` | 整数 | 是 | 1–525600（1 分钟..365 天） | 生效时长，从 `startedAtMinute` 起算 |
| `cooldownDays` | 整数 | 是 | 0–365 | 从事件结束时刻起算的冷却天数 × 1440 分钟；0 表示无冷却 |
| `trigger` | 对象 | 是 | 见 §3.3 | `scheduled` 或 `random`，二者字段不能混用 |
| `effects` | 数组 | 是 | 1..8 条 | 见 §3.5；未知类型拒绝 |
| `tags` | 字符串数组 | 是 | 0–10 个；每个 `^[a-z0-9_]{1,24}$`；不重复 | 仅分类/检索/展示，不参与逻辑 |
| `visuals` | 对象 | 否 | 只允许 `icon`、`background`，各为非空资产 ID（运行时 `^[a-z][a-z0-9_]{1,63}$`；Studio `^[a-z][a-z0-9_]{2,63}$`） | `icon` 对应 `assets/resources/art/icons/` 下资源名（如 `icon_event_heat`）；`background` 仅登记 ID，当前不加载背景图；`visuals:{}` 拒绝 |

- 顶层/嵌套对象**全部精确键校验**：任何未知字段（如 `script`、`id` 代替 `eventId`、scheduled 里混入 `chanceBps`）→ `EVENT_FIELD_INVALID`；缺失必填 → `EVENT_FIELD_INVALID`。
- 文本字段二次脚本标记检测（`eval(`、`new Function`、`javascript:`、`<script`、`import(`）→ `EVENT_SCRIPT_FORBIDDEN`。这是纵深防御，不是主要安全边界；主要边界是“只按白名单枚举解释、从不执行内容”。
- 长度口径：运行时 `String.length`（UTF-16 码元）；Event Studio 按 Unicode 码点计数；中文（BMP）一致，emoji 等代理对可能不一致（见 §12）。

### 3.3 触发器（`trigger`）

**scheduled（定时/排期）**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `type` | 字符串 | `"scheduled"` | |
| `season` | 枚举 | `spring` / `summer` / `autumn` / `winter` | 按游戏日历季节；`seasonOrder` 决定年内顺序 |
| `dayRange` | `[start,end]` | 整数，`1 ≤ start ≤ end ≤ daysPerSeason`（正式 28） | **当前运行时只在 `dayRange[0]` 当天 `startMinuteOfDay` 触发**；`end` 仅作合法上界/展示/`triggerKey` 一部分，不表示窗口内重复触发或随机日 |
| `startMinuteOfDay` | 整数 | 0–1439 | 当日分钟（480 = 08:00） |
| `conditions` | 数组 | 0–8 条 | 见 §3.4；触发时刻全部满足才生效；不满足**不会**在窗口内重试 |

**random（随机）**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `type` | 字符串 | `"random"` | |
| `chanceBps` | 整数 | 1–10000 | 每次有效检查的触发概率（基点；10000=100%）；概率在条件满足、未活动、未冷却时才掷 |
| `checkIntervalMinutes` | 整数 | 运行时 1–1440；Event Studio 5–1440 | 绝对游戏分钟满足 `minute % checkIntervalMinutes === 0` 时检查；建议 5 的倍数以便与 Studio 互通 |
| `conditions` | 数组 | 0–8 条 | 见 §3.4；不满足不掷骰、不消耗随机 |

### 3.4 条件（`conditions[]`，`{type, value}`）

| `type` | `value` 约束（运行时） | 语义（触发时只读查询） |
|---|---|---|
| `min_completed_orders` | 整数 0..100000000000 | `completed 订单总数 ≥ value`（`economy.getOrders()` 中 `status==="completed"` 的数量） |
| `min_shop_level` | 整数 1..999 | `economy.getShopLevel() ≥ value` |
| `min_wallet_cents` | 整数 0..100000000000 | `economy.getWalletBalanceCents() ≥ value`（单位：分） |
| `max_wallet_cents` | 整数 0..100000000000 | `economy.getWalletBalanceCents() ≤ value`（单位：分） |

- 所有条件按 `AND` 组合；不做 OR/NOT；同一条件可重复出现（等价于收紧）。
- 只做数值比较，不执行表达式；运行时上限：单事件 `trigger.conditions` 最多 8 条（`WorldEventValidator`）。
- 条件上下文来自真实 `ShopEconomy`（只读），不是快照静态值；事件触发时刻实时读取。

### 3.5 效果（`effects[]`，`{type, targetId, value, archetypeId?}`）

| `type` | `targetId` 白名单（当前正式配置） | `archetypeId` | `value` 约束 | 语义（真实读取位置见 §7） |
|---|---|---|---|---|
| `category_demand_multiplier` | 任一 category ID（含父分类，共 6 个：`category_food_and_drinks`、`category_education_and_office`、`category_drinks`、`category_snacks`、`category_food`、`category_stationery`） | 不允许 | 倍率 0.01–5，最多 4 位小数 | 类别被选中的权重 × value；**只精确匹配 targetId**，父分类不下钻 |
| `item_demand_multiplier` | 任一 item ID（10 个商品） | 不允许 | 同上 | 类别内该商品权重 × value；不自动并入所属分类 |
| `category_price_acceptance_multiplier` | 任一 category ID（6 个） | 不允许 | 同上 | 该类别价格接受上限 × value；不改变实际售价 |
| `customer_spawn_multiplier` | 任一 shop ID（当前 `shop_main`） | 可选；必须为已注册原型 ID（`customer_student` / `customer_resident` / `customer_office_worker` / `customer_frugal_resident`） | 同上 | 无 `archetypeId`：与客流相乘后作用于整体生成概率；有 `archetypeId`：只乘该原型生成权重 |
| `shop_footfall_multiplier` | 任一 shop ID（当前 `shop_main`） | 不允许 | 同上 | 与无原型 spawn 相乘，作用于整体生成概率 |
| `supplier_availability` | 任一 supplier ID（当前 `supplier_market`） | 不允许 | **只能为 0 或 1** | 0=停供（阻断采购）；1=正常/不停供（不能覆盖其它事件的 0）；任一活动事件为 0 即停供 |

- `archetypeId` **仅** `customer_spawn_multiplier` 可带且非空；其它类型携带（即使值合法）→ `EVENT_FIELD_INVALID`；spawn 行带空字符串也拒绝（整体概率请省略该键）；未知原型 → `EVENT_EFFECT_TARGET_UNKNOWN`。
- 倍率：`Number.isFinite`，`0.01 ≤ value ≤ 5`，`value*10000` 与整数差 ≤1e-6（最多 4 位小数）。`1` = 不变，`0.65` = 65%，`1.5` = 150%。
- 未知 `targetId`、未知效果类型、未知条件类型、未知触发器类型一律拒绝；校验上下文来自当前配置注册表（`worldEventValidationContextFromConfig`），不在事件包里写死/复制商品表。
- 当前正式 `targetId` 全集：
  - categories：`category_food_and_drinks`、`category_education_and_office`、`category_drinks`、`category_snacks`、`category_food`、`category_stationery`
  - items：`item_bottled_water`、`item_spicy_snack`、`item_instant_noodle`、`item_potato_chips`、`item_biscuit`、`item_gel_pen`、`item_exercise_book`、`item_boxed_milk`、`item_eraser`、`item_chewing_gum`
  - shops：`shop_main`；suppliers：`supplier_market`；archetypes：`customer_student`、`customer_resident`、`customer_office_worker`、`customer_frugal_resident`

### 3.6 校验错误（运行时 `WorldEventValidationError { code, path, message }`）

| code | 触发示例 |
|---|---|
| `EVENT_ROOT_INVALID` | 声明于错误码枚举；当前校验入口对非对象根使用 `EVENT_PACK_INVALID` |
| `EVENT_PACK_INVALID` | 包不是对象、缺包字段、包 schemaVersion≠1、events 非数组/超过 200 条 |
| `EVENT_FIELD_INVALID` | 缺必填/未知字段、类型/长度/范围/枚举/正则、packVersion 非 `x.y.z`、倍率越界/超 4 位小数、supplier value≠0/1、非 spawn 带 archetypeId 等 |
| `EVENT_ID_DUPLICATE` | 包/数组内 `eventId` 重复 |
| `EVENT_EFFECT_TARGET_UNKNOWN` | 效果 targetId 或 archetypeId 不在当前配置集合 |
| `EVENT_SCRIPT_FORBIDDEN` | `name`/`description` 命中脚本标记 |

错误 `message` 形如 `EVENT_FIELD_INVALID at $.events[1].effects[0].value: value must be in ...`。Event Studio 的导入/表单错误为中文 `{path, message}`（路径口径相近但不保证逐字相同）。

## 4. 分类

| category | 中文（`WORLD_EVENT_LABELS` / Event Studio） | 典型用途（约定，非调度约束） |
|---|---|---|
| `market` | 市场事件 | 供需/价格/促销类 |
| `festival` | 节日事件 | 节日/节庆 |
| `weather` | 天气事件 | 高温、阴雨等；当前天气以事件效果表示，不改天气系统状态 |
| `town` | 小镇事件 | 运动会、集市、社区活动 |
| `npc` | 人物事件 | 人物相关；当前无 NPC 关系系统，事件仍只走六种效果 |
| `shop` | 商店事件 | 门店活动/停业/供货 |
| `random` | 随机事件 | 通常配 `random` 触发器；分类本身不决定随机/定时 |

分类仅用于内容组织、Event Studio 筛选与 HUD/预览展示；**触发方式由 `trigger.type` 决定**，不是 `category`。

## 5. 触发、到期与冷却语义

### 5.1 统一推进

- 时间单位为**绝对游戏分钟**：`absMinute = dayIndex*1440 + minuteOfDay`；第 1 天 00:00 = 0；默认 625ms 现实 = 1 游戏分钟。
- `WorldEventRuntime.advanceTo(absMinute)` 逐分钟执行 `step(m)`：①清理到期冷却（`untilMinute <= m` 移除）→ ②结束到期活动（`endsAtMinute <= m`）→ ③检查定时排期 → ④检查随机事件。
- 先结束再触发：同一分钟到期的事件先恢复效果/写历史/起冷却，再处理新触发；不支持“同一事件无缝续期”（活动中的同 eventId 不会再次触发）。
- 恢复快照不调用 `advanceTo`；`WorldEventRuntime.createNew` 以 `startMinute-1` 为起点推进到 `startMinute`（起始分钟恰为排期/检查点时会被处理）。
- 运行中由 `GameBootstrap.update` 在 `session.advanceRealTime` 后调用；暂停/后台/场景切换期间不推进（与统一时钟一致）；切场景不重建 runtime。

### 5.2 定时事件（scheduled）

1. 计算当前年周期 `yearCycle = floor(currentDay / (daysPerSeason*4))`；`startDay = yearCycle*totalDays + seasonIndex*daysPerSeason + (dayRange[0]-1)`；`startAbs = startDay*1440 + startMinuteOfDay`。
2. 仅当 `minute === startAbs` 时尝试；检查：该 eventId 未处于活动期；冷却（若有）已过期；条件全部满足；`triggerKey = <eventId>::sched:<yearCycle>:<season>:<start>-<end>` 不在 `firedOccurrences`。
3. 开始：`eventSequence += 1`；`instanceId = world_event_<sequence 至少 6 位>`；`activeEvents.push({instanceId,eventId,startedAtMinute:minute,endsAtMinute:minute+durationMinutes,triggerKey})`；记录 `triggerKey` 到 `firedOccurrences`（上限 400，超出丢最旧）。
4. 到期：`activeEvents` 移除，`history.push({instanceId,eventId,startedAtMinute,endsAtMinute,endedAtMinute:endsAtMinute,triggerKey,outcome:"completed"})`（历史上限 100，超出丢最旧）；若定义仍存在且 `endsAtMinute + cooldownDays*1440 > minute`，写入冷却 `{eventId, untilMinute}`（同 eventId 覆盖旧条目）。
5. 每年周期同一排期可再次触发（`yearCycle` 改变 → 新 `triggerKey`）；冷却若跨年仍生效。条件只在触发分钟评估一次；不满足时该年周期不触发。

> 为什么 `dayRange[1]` 不参与触发：当前设计把 `dayRange` 定义为“允许的季内日范围”，运行时取首日为排期日；`end` 用于校验/展示/occurrence 键。Event Studio 的“最晚可触发日”即此义。这是为保持确定性、避免重复触发与随机选日引入额外 RNG 的取舍；若未来要“窗口内任一天触发/每天重复”，必须改契约与测试（见 §12）。

### 5.3 随机事件（random）

1. 每个绝对分钟 `minute`，若 `minute % checkIntervalMinutes !== 0` 则跳过。
2. 取所有 `trigger.type==="random"` 的定义，按 `priority` 降序、`eventId` 升序排序，依次检查：
   - 该 eventId 正在活动期 → 跳过（不掷骰）；
   - 存在未到期冷却（`cooldown.untilMinute > minute`）→ 跳过（不掷骰）；
   - 条件不满足 → 跳过（不掷骰）；
   - 否则调用 `random.nextUint32()` 一次：`roll = floor(u % 10000)`；`roll >= chanceBps` → 未命中（已消耗一次随机）；`roll < chanceBps` → 触发（`instanceId` 递增；`triggerKey = <eventId>::random:<minute>`）。
3. 同一分钟多个随机事件按上述顺序依次掷骰/触发，互不排斥（可同时生效）。
4. 之后同 §5.2 的到期/历史/冷却；随机事件可以重叠（不同 eventId）或同 eventId 在结束后再次检查（冷却期内除外）。
5. 检查点基于**绝对游戏分钟**，与当前游戏/读档无关；不补算离线/暂停分钟；恢复后从 `lastProcessedMinute` 之后继续。`firedOccurrences` 仅作记录/诊断与上限约束（`triggerKey` 含分钟，天然唯一；校验要求去重）。

### 5.4 冷却

- 起算：事件结束时刻 `endsAtMinute`；截至 `endsAtMinute + cooldownDays*1440`（不含）。`cooldownDays=0` 不写冷却。
- 定时事件：下一次同排期在下一游戏年（4 季 × 28 日 = **112 游戏日**）；冷却 0–365 天，短于 112 天时通常不阻碍下一年度的同一排期，长于 112 天时可能跨年阻止下一次触发。随机事件的冷却在每个检查点直接生效，是冷却的主要可见场景。
- 快照：`cooldowns[{eventId, untilMinute}]`；同一 eventId 仅一条；`untilMinute > lastProcessedMinute`（过期条目已被清理，若快照里出现过期冷却会校验失败 `INVALID_WORLD_EVENTS_TIME`）；事件定义被删后冷却条目仍保留到过期（`resolve` 时无定义不会新增冷却）。

## 6. 叠加、冲突与优先级

| 主题 | 规则 |
|---|---|
| 同类同目标倍率 | 所有活动事件中 `type` 与 `targetId` 完全相同的倍率**相乘**；`archetypeId` 还需与查询匹配（`getArchetypeSpawnWeightMultiplierBps` 只累加 archetypeId 等于该原型的 spawn 行） |
| 同事件内重复 | 同一事件内重复的“同类型+同 targetId”效果也相乘（不禁止；等价于更强倍率） |
| 顾客生成 | 整体生成概率倍率 = `shop_footfall_multiplier(shop)` × 无原型 `customer_spawn_multiplier(shop)`；有 `archetypeId` 的 spawn 只乘对应原型 `spawnWeight`，**不**与整体概率互乘（两者独立维度）；有效概率 `clamp(round(spawnProbabilityBps × 整体倍率 / 10000), 0, 10000)` |
| 供应商 | `supplier_availability` 任一活动事件为 0 → 停供；全为 1 或无该效果 → 正常；`1` 不能把另一事件的 `0` 覆盖；同一事件重复 0/1 也按“有 0 即停” |
| 倍率数值与舍入 | 初始 10000 bps；每乘一个效果：`result = round(result × round(value×10000) / 10000)`，再 `clamp(0, 100000000)`（10000×10000 bps = 上限 ×10000，即单效果最多 ×5、叠加最多 ×10000 后封顶）；多倍率连乘时每步四舍五入到整数 bps，结果可能随活动事件开始顺序产生 ±1 bps 级差异 |
| priority | 不影响倍率大小/是否叠加；只决定：① HUD 活动视图排序（priority 降序 → startedAt 升序 → eventId 升序）；② 随机事件同分钟检查顺序（priority 降序 → eventId 升序）；③ 同刻结束事件写历史的顺序（endedAt 升序 → priority 降序 → eventId 升序）；④ Event Studio 排序展示 |
| 同 target 的互斥 | 无互斥概念：同类相乘；`supplier_availability` 取最严格（任一 0）；不同效果类型彼此独立 |
| 随机事件与定时事件 | 可同时生效，叠加规则相同；无“打断/替换” |
| HUD 展示 | 最多 3 条活动事件（按 priority 排序）+ `+N` 计数；同名/多活动各自显示；未知定义不显示 |

示例：`1.3 × 1.1 = 1.43 → 14300 bps`；`1.15 × 1.25 = 1.4375 → 14375 bps`；`0.8（footfall）× 1.5（spawn 整体）= 1.2 → 12000 bps`。

## 7. 效果真实读取（消费者）

| 效果 | 读取位置（真实代码） | 具体语义/边界 |
|---|---|---|
| `category_demand_multiplier` | `CustomerStoreSimulation.decide`（及旧 `CustomerSimulation`）：类别权重 `preferredCategoryWeights[cat] × max(0, categoryDemandMultiplierBps(shopId, cat))` | 影响类别选择；当前原型偏好只配叶子分类，父分类事件无实际作用；不直接乘商品权重 |
| `item_demand_multiplier` | `EventAwareCustomerDemandPolicy.assess` → `CustomerStoreSimulation.accepts` 要求 `demandMultiplierBps > 0`，`decide` 商品权重 `(preferredCategoryWeights[categoryChoice] ?? 0) × max(1, demandMultiplierBps)`（已选类别内） | 只影响权重；不改变预算、数量、价格 |
| `category_price_acceptance_multiplier` | `assess.priceAcceptanceMultiplierBps` → `accepts`：`limit = floor(referencePriceCents × priceToleranceBps × priceAcceptanceMultiplierBps / 100000000)`（BigInt），`actualPriceCents ≤ limit` | 只影响接受上限；拒绝则按原逻辑 `price_too_high` 离店；不改实际售价/账本 |
| `customer_spawn_multiplier`（无 archetype） | `getSpawnProbabilityMultiplierBps` = footfall × 无原型 spawn → `EventAwareCustomerDemandPolicy.spawnProbabilityMultiplierBps` → `CustomerStoreSimulation.maybeSpawn` | 整体生成概率缩放；`≤0` 不生成且不消耗随机；只在 `spawnRules` 检查点、访问时段、`maxActiveCustomers` 内生效 |
| `customer_spawn_multiplier`（带 archetypeId） | `getArchetypeSpawnWeightMultiplierBps` → `archetypeSpawnWeightMultiplierBps` → `maybeSpawn` 中 `archetypeWeights[weight = spawnWeight × bps / 10000]` | 只影响命中原型被选中的概率；整体生成概率不变；`0` 使该原型权重为 0（仍可能生成其他原型） |
| `shop_footfall_multiplier` | 同上，乘入整体生成概率 | 只影响新顾客生成，不改在店顾客或已排队顾客 |
| `supplier_availability` | `GameBootstrap` 注入 `ShopUiController`：`(supplierId) => runtime.worldEvents.isSupplierAvailable(supplierId)`；`openPurchase` 与 `submitPurchase`（调用 `PurchaseStock` 前）读取 | `0` 时打开采购被拒/提交被拒且不扣款不入库；事件恢复后同一采购弹窗可继续提交；不影响已下单/已入库；当前只接采购 UI 路径 |

- 这些钩子均为 `CustomerDemandPolicy` 的**可选**扩展：`categoryDemandMultiplierBps?`、`spawnProbabilityMultiplierBps?`、`archetypeSpawnWeightMultiplierBps?`；`assess` 既有接口不变；缺省 10000（中性）。`neutralEventAwarePolicy()` 返回全钩子中性实现。
- 事件到期/恢复后，读取立即回到基线；无缓存；读档后同样按快照中的活动事件生效。
- `EventAwareCustomerDemandPolicy` 不缓存、不写状态、不消费随机。

## 8. 三示例与预期时刻/倍率

正式包 `packVersion="1.0.0"`（`assets/resources/events/world_events.json` = `DefaultWorldEventPack.ts` = Event Studio 三示例；Event Studio 示例的 `background` 仅登记 ID）：

| 事件 | category / priority | 触发（春季/夏季按年周期） | 绝对分钟 | 持续 | 到期 | 冷却（结束起） | 效果（生效期倍率） |
|---|---|---:|---:|---:|---:|---:|---|
| `event_summer_heat_001` 持续高温 | weather / 60 | 夏季第 1 日 08:00（dayIndex 28, 480） | 40800 | 4320（3 天） | 45120（夏季第 4 日 08:00） | 7 天 → 55200 | `category_drinks` 需求 ×1.30 → 13000 bps |
| `event_spring_rain_001` 连续阴雨 | weather / 40 | 春季第 8 日 08:00（dayIndex 7, 480） | 10560 | 2880（2 天） | 13440（春季第 10 日 08:00） | 3 天 → 17760 | `shop_main` 客流/整体生成 ×0.65 → 6500 bps |
| `event_school_sports_001` 学校运动会 | town / 55 | 春季第 5 日 08:00（dayIndex 4, 480） | 6240 | 720（12 小时） | 6960（春季第 5 日 20:00） | 5 天 → 14160 | `customer_student` 生成权重 ×1.50 → 15000 bps；`category_drinks` 需求 ×1.25 → 12500 bps；`category_snacks` 需求 ×1.15 → 11500 bps；整体生成概率保持 10000 bps |

- 所有事件在 V0.2 基线首两日（第 1–2 日）均不触发：首次为春季第 5 日（`6240`），随后春季第 8 日（`10560`）、夏季第 1 日（`40800`）。春季第 5 日 20:00 运动会结束；春季第 10 日 08:00 阴雨结束；夏季第 4 日 08:00 高温结束。
- 到期后 `category_drinks/category_snacks` 回 10000、`customer_student` 权重回 10000、整体生成概率回 10000；历史分别记录 `completed`；冷却写入对应 `untilMinute`。
- 为什么没有“运动用品”分类：当前正式 `categories.json` 只有饮料/零食/食品/文具（4 个叶子）与 2 个父分类，没有体育用品；运动会只使用现有饮料/零食需求与学生原型权重，不伪造分类/不按商品名硬编码。`item_demand_multiplier` 在示例中未使用，但契约与测试覆盖（如 `item_bottled_water ×1.2`）。
- 三事件时间互不重叠；Event Studio 隔离试跑预期（`tests/schema.test.js` 固定）：高温 97 行/生效 72 采样点、阴雨 73 行/48、运动会 37 行/12。

## 9. 确定性随机

- 唯一随机源：`GameSession` 的 `xorshift32-v1` 状态；事件通过 `hooks.random.nextUint32()`（`WorldEventBootstrap` 传 `{ nextUint32: () => session.nextRandomUint32() }`）消费；**不创建**第二 RNG，也不把 RNG 复制进 `WorldEventRuntimeSnapshot`。
- 随机事件掷骰：`roll = floor(nextUint32() % 10000)`，`roll < chanceBps` 即触发。只有“检查点 + 未活动 + 未冷却 + 条件满足”才消耗一次；其余情况不消耗。定时事件不消耗随机（测试断言 `randomCalls===0`）。
- 触发顺序：同分钟随机事件按 `priority desc, eventId asc`；不同分钟按逐分钟顺序；这决定随机序列消耗顺序，因此同一存档+同一事件包+同一操作序列可复现。
- 恢复：`restoreFromSnapshot` 不调用随机/不触发/不推进；`GameSession` 随机状态由 `session` section 恢复；`worldEvents` 恢复活动/冷却/历史/occurrence/sequence。恢复后再推进时，仅从 `lastProcessedMinute` 之后消费随机。
- 存档保存/查询/HUD/预览/试跑不消耗运行时随机；Event Studio 的随机用固定种子（FNV-1a 32 → mulberry32）只用于隔离预览，与运行时结果无关，不能用来预测游戏内随机事件是否会触发。
- `firedOccurrences` 记录已触发的 occurrence key：定时排期在触发前检查它（与年周期 `triggerKey` 配合防止同一排期重复触发），随机触发由含分钟的 `triggerKey` 天然唯一；同时作为诊断记录随触发增长，上限 400（超出丢最旧），不会无限膨胀；历史上限 100。

## 10. 运行时快照、存档与迁移

### 10.1 `WorldEventRuntimeSnapshot`（`worldEvents` section，schemaVersion 1）

| 字段 | 类型 | 校验 |
|---|---|---|
| `schemaVersion` | `1` | 固定 |
| `lastProcessedMinute` | 非负安全整数 | 必须等于 `session` 当前绝对分钟（统一存档跨域校验） |
| `eventSequence` | 非负安全整数 | 已开始事件实例累计序号；`instanceId = world_event_<pad≥6>` |
| `activeEvents[]` | `{instanceId,eventId,startedAtMinute,endsAtMinute,triggerKey}` | 精确键；`startedAtMinute ≤ lastProcessedMinute < endsAtMinute`；`endsAtMinute > startedAtMinute`；instanceId 序号 1..eventSequence；同一 eventId 至多一个活动；最多 200 |
| `firedOccurrences[]` | 字符串 | 去重；`eventId::...`（`::sched:` / `::random:` 形态）；≤400 |
| `cooldowns[]` | `{eventId,untilMinute}` | eventId 唯一；`untilMinute > lastProcessedMinute`；≤200 |
| `history[]` | `{instanceId,eventId,startedAtMinute,endsAtMinute,endedAtMinute,triggerKey,outcome}` | `outcome ∈ {completed, expired}`（运行时当前只写 `completed`）；`endedAtMinute ≥ endsAtMinute`、`≤ lastProcessedMinute`；按 `endedAtMinute` 非降序；instanceId 与活动/历史不重复；≤100；`startedAtMinute` 可为旧值（恢复后不等于当前） |

- 校验错误码：`INVALID_WORLD_EVENTS_SNAPSHOT`、`INVALID_WORLD_EVENTS_TIME`、`INVALID_WORLD_EVENTS_SEQUENCE`。
- **不要求 eventId 仍在当前内容包中**：未知 eventId 保留记录、不执行效果、不显示 HUD；`eventSequence`/`instanceId` 仍连续。
- 快照不含定义内容、RNG、随机种子、闭包/函数、Cocos 对象或 UI 状态。

### 10.2 统一存档 schema v2 与 v1 迁移

- `GameSaveSnapshot.schemaVersion = 2`；`worldEvents` 为必填 section；`validateGameSaveSnapshot` 恢复时走 `restoreWorldEventRuntime`（同一事件包 + 快照）并断言 section 往返一致；`lastProcessedMinute` 与 session 分钟对齐。
- **v1（V0.2 Alpha）加法升级**：`schemaVersion===1` 且仅含 v1 允许根字段 → 内存中 `{...raw, schemaVersion:2, worldEvents:createEmptyWorldEventRuntimeSnapshot(savedAbsMinute)}`。`savedAbsMinute = session.clock.time.dayIndex*1440 + minuteOfDay`（`V02AlphaSaveFixture`：579）。空状态：`lastProcessedMinute=保存分钟`、`eventSequence=0`、`activeEvents=[]`、`firedOccurrences=[]`、`cooldowns=[]`、`history=[]`。**不重放**从开局到保存分钟之间本应发生的定时/随机事件、**不重抽**随机、**不改写**任何 v1 section；升级后校验/恢复与 v2 完全一致。
- 原始 `tests/fixtures/save/v02-alpha-save.json` 保持 v1 不动；`V02AlphaSaveFixture.test.ts` 断言原始版本为 1、校验结果为 v2 且 `worldEvents.lastProcessedMinute=579`、完整恢复（含在途员工收银）。`GameSaveSnapshotValidator.test.ts` 新增“v1 加法升级、不重抽”用例；v1 若混入 `worldEvents`/未知根字段仍拒绝。
- 旧 Alpha（无统一 schemaVersion，`state/rngState/gameVersion` 形态）与其它 `schemaVersion` → `UNSUPPORTED_SAVE_SCHEMA_VERSION`；v2 缺 `worldEvents` → `INVALID_SAVE_ROOT`；内容版本/`configFingerprint` 不符仍拒绝（无内容迁移）。
- 兼容性含义：旧 v1 档首次在 v2 继续后，下次保存写出 v2；**不保证** v2 档能被旧版程序读取（旧版校验只接受 v1/会拒绝 v2）——属单向升级，回退需保留升级前的存档副本/备份。当前 `SaveSlotStore` 的备份机制会在覆盖时保留上一份有效档。

### 10.3 事件内容包版本

- `packVersion`：内容作者手工维护（Event Studio 顶栏输入/补丁 +1）；不进入 `configFingerprint`、不进入事件快照；仅随包读取/展示（`WorldEventRuntime.packVersion`）。运行时未强制比较存档与事件包版本——事件状态按 `eventId` 语义兼容（§11）。
- `contentVersion`/`configFingerprint` 只覆盖 `configs/*`；修改 `events/world_events.json` 不会使旧档失效；修改 `configs`（如新增/删除商品/分类/供应商/原型/门店）会改变指纹，旧档仍按既有规则拒绝，需按统一存档策略处理（当前无配置迁移）。
- 运行时启动时不会因为 `world_events.json` 校验失败而回退内置包（读取失败才回退；非法包会沿配置初始化失败路径抛出，见 §12）。

## 11. 内容增删与兼容性

| 变更 | 旧存档/运行影响 | 建议 |
|---|---|---|
| 新增事件（新 eventId） | 无影响；新事件从下一次推进开始按排期/检查点触发；旧档不会补触发升级前已过去的时间点 | 新增后建议递增 `packVersion` |
| 修改事件文案/图标/优先级/时长/冷却/倍率 | 活动中的实例保留 `startedAtMinute/endsAtMinute`（旧时长）；到期行为按**当前定义**计算冷却（`endedAtMinute + cooldownDays*1440`）与效果（效果读取按当前定义的 effects）；HUD 显示当前定义名/图标；历史保留原记录 | 不要原地改变既有 eventId 的核心语义；大改建议新 eventId |
| 删除事件 | 活动/历史/冷却记录仍保留且快照有效；未知 eventId 无效果、不显示、不写新冷却；活动到期后照常进历史；`eventSequence` 连续 | 删除前确认无重要活动事件；无需存档迁移 |
| 修改 eventId（改名） | 等价于“删除旧 + 新增”：旧活动按未知事件保留至结束、无效果；新 eventId 从零开始（不继承冷却/occurrence） | 视为新事件 |
| 新增/删除 target（商品/分类/供应商/门店/原型） | 配置变化本身触发 `configFingerprint` 变化（旧档拒绝，既有策略）；事件包需同步更新，否则校验失败 `EVENT_EFFECT_TARGET_UNKNOWN` | 先更新 `world_events.json` 及其测试；Event Studio 的 target 下拉是当前配置快照，需同步更新（当前手工） |
| 新增效果/条件/触发器类型 | 运行时校验拒绝未知类型；旧事件包不受影响；需先扩契约/校验/运行时/测试/文档 | 不要用脚本字符串绕过 |
| 新增分类 | `category` 枚举为固定 7 类；新增分类需扩类型、校验、标签、Event Studio 与测试 | 仅内容层变化不影响旧档（事件包 e.g. category 不变） |
| `packVersion` 变化 | 运行时不校验；建议与内容变更一起递增，便于追溯/Event Studio 导入时采用 | 不承诺语义化自动推断 |
| 非法事件包 | `WorldEventRuntime.createNew/restoreFromSnapshot` 抛 `WorldEventValidationError`；启动时表现为配置/初始化失败（非静默降级）；不影响已存在存档文件本身 | 发布前跑 `WorldEventValidator.test.ts` 与（建议）事件包校验命令 |

- 稳定 ID 原则：`eventId` 是存档/occurrence/冷却/历史的唯一业务键；不要用显示名或数组下标；不要复用旧 eventId 表示完全不同的新事件（会继承冷却/活动语义）。

## 12. 已知限制、差异与待确认

1. **父分类不聚合**：`category_demand_multiplier` 在父分类（`category_food_and_drinks`/`category_education_and_office`）上虽通过校验（targetId 合法），但原型偏好与商品权重只使用叶子分类，因此当前**不产生实际效果**；`item_demand_multiplier` 不并入分类。若事件作者想影响饮料，请写 `category_drinks`/具体 item（示例如此）。
2. **类别需求只影响类别选择**，不直接乘该类别内全部商品权重；商品权重读 `item_demand_multiplier`。这是当前读取模型，不是 bug 隐藏。
3. **跨年/排期**：定时事件只在 `dayRange[0]` 每个游戏年（4 季 × 28 日 = 112 游戏日）触发一次；`dayRange[1]` 不参与运行时触发，条件只在触发分钟评估；冷却按天计、从结束起算（上限 365 天，可超过一个游戏年，从而跨年阻止下一次同排期）。跨年/冷却逻辑由模型推出，Event Studio 有跨年隔离用例；事件运行时测试未做多年（>1 年）长程推进；超过历史 100 条后旧记录会被截断。
4. **随机事件检查点**：基于绝对分钟的 `minute % checkIntervalMinutes === 0`；不补算过去、不保证每个游戏日固定次数；Event Studio 隔离试跑从模拟起点（默认春季第 1 日 08:00）按 `simStart + k×interval` 检查，故**检查时刻**与运行时可能不同（间隔整除关系下重合）；Studio 随机种子/mulberry32 与运行时 xorshift32 不同，**Studio 掷骰结果不能预测运行时**。
5. **Event Studio 隔离试跑是简化模型**：固定 60 分钟步进（长区间自动放大）、静态条件上下文（默认 0 单/1 级/0 元，可手填，但不会随时间/经营变化）、只演示最早触发日一次、不模拟订单/客流/经济结算、不模拟真实随机源与运行时调度细节；`dayRange[1]` 只展示为最晚可触发日。以运行时为准。
6. **两套校验实现存在边界差异（待根/架构师决定是否统一）**：
   - `trigger.conditions` 条数：运行时最多 8 条；Event Studio 不设上限、可添加 >8 条。**Studio 可通过校验并导出的 >8 条件事件会被运行时拒绝**（`EVENT_FIELD_INVALID`，`At most 8 trigger conditions are allowed`）。在统一前，作者应保持 ≤8 条条件；建议后续把 Studio 上限对齐为 8，或运行时放宽（需同步测试）。
   - 条件 `value` 上限：运行时 `min_shop_level` ≤999、其余 ≤100000000000 且为安全整数；Event Studio 仅要求 ≥min 且为安全整数，可导出超过运行时上限的值（会被运行时拒绝）。
   - `checkIntervalMinutes`：运行时 1–1440；Studio 5–1440（Studio 更严格，不会导出拒绝值，但无法在 Studio 制作 1–4 分钟的随机检查）。
   - `visuals.icon/background`：运行时 2–64 字符 ID；Studio 3–64 字符（更严格）。
   - 文本长度：运行时按 UTF-16 码元计 1–40/0–500；Studio 按 Unicode 码点计，含 emoji 时 Studio 可能接受而运行时拒绝。
   - Event Studio 的 categories/items/shops/suppliers/archetypes 选项静态列当前正式配置 ID；配置扩展后需同步更新 Studio，否则无法选取新 target（运行时会按注册表接受合法新 ID）。
   以上差异不改变三示例与已测用例；当前以运行时 `WorldEventValidationError` 为最终关卡；两份测试未互相导入代码。
7. **事件包读取/校验失败路径**：`loadCocosWorldEventPack` 读取失败/资源不存在 → `undefined` → 内置三示例；但文件存在且内容非法时，`WorldEventRuntime.createNew/restoreFromSnapshot` 抛 `WorldEventValidationError`，启动层当前未单独 catch 回退（会表现为初始化/恢复失败）。是否“非法包回退内置”待主代理/架构师确认；不建议静默吞掉作者错误。
8. **到期边界**：活动在 `endsAtMinute` 那一分钟处理时被移除（`endsAtMinute <= minute`），因此该分钟起效果已恢复；随机事件检查在同一分钟先做到期再触发，故“结束后同一分钟”可立即再次触发（若 `cooldownDays=0` 且该分钟是检查点）。
9. **HUD**：最多 3 条+`+N`（不可展开）；`background` 仅登记不加载；无音效/粒子/天气画面切换。
10. **表现层**：天气类事件（高温/阴雨）当前只是需求/客流效果 + 图标横幅，不改变场景画面/天气状态；`npc`/`festival`/`market`/`shop` 分类暂无专属系统，事件仍只通过六种效果表现。
11. **内容工作流**：Event Studio 导出后需人工替换 `assets/resources/events/world_events.json` → Creator 重新导入 → 重启/重载预览才进入正式游戏；没有自动发布/热重载/导入按钮写资源目录。
12. **未验证**：H5 实际运行截图、微信小游戏/真机、Codex 架构师审查意见（待主代理回填）；`validate:content` 当前不覆盖 `world_events.json`（由 `WorldEventValidator.test.ts` 读取真实资源校验）。
13. **档案上限**：历史上限 100（超出丢最旧）、occurrence 400、活动 200、冷却 200；长周期（>100 次事件结束）旧历史会被截断；这是有界诊断，不是完整事件编年史。

## 13. 禁止项（实现与内容红线）

- **禁止**在事件 JSON 中嵌入任何可执行内容：脚本字符串、函数、`eval`、`new Function`、模板表达式、`javascript:`、`<script>`、`import()`、动态模块/URL/文件路径；未知字段一律拒绝。文本字段的脚本标记检测只是第二道防线。
- **禁止**为事件新增任意代码执行/通用条件表达式解释器/插件脚本；新增能力必须先扩展白名单类型、校验器、运行时读取、测试与文档。
- **禁止**事件直接写钱包、库存、订单、账本、等级、设备、员工任务或任何存档字段；只允许经六种效果影响既有读取路径；`supplier_availability` 只通过采购入口读取，不直接取消订单。
- **禁止**另建随机源/用 `Math.random()`/时间/`Date.now()` 驱动事件；随机只走 `GameSession`；预览/试跑/查询不得消耗运行时随机。
- **禁止**用 `eventId` 以外的显示名/数组下标/资源 UUID 作为存档业务键；禁止复用 `eventId` 表示不相关的新事件。
- **禁止**在事件验证/运行时中按具体商品名/角色名/供应商显示名写死规则；目标只通过配置 ID 与注册表解析；示例中的 `category_drinks` 等都在配置/测试中显式存在。
- **禁止** Event Studio 读写游戏存档键、自动写 `assets/resources/events/`、联网/上传、引入 CDN/外部字体/外部图片/第三方脚本或构建步骤；草稿只写 `town_shop.event_studio.draft.v1`。
- **禁止**事件内容改变既有收银/结算/账本/时间/暂停/统一存档安全规则；schema 变更必须显式版本与兼容测试（v1 只做已定义的加法升级）。
- **禁止**伪造 H5/微信截图、调度结果或 Codex 反馈；未实测内容必须标注待回填。

## 14. 验收与证据

- 自动化：`WorldEventValidator.test.ts` 3、`WorldEventRuntime.test.ts` 4、`EventSpawnHooks.test.ts` 2、`SupplierAvailabilityEvent.test.ts` 1、`V02AlphaSaveFixture.test.ts` 1（更新）、`GameSaveSnapshotValidator.test.ts` +1；Event Studio：`node --test tests/schema.test.js` 56/56、浏览器 smoke 27 项（见 [tools/event-studio/README.md](../../tools/event-studio/README.md)）；全量 **57 文件 306/306**（主代理 2026-12-23 实测）。
- H5/Codex/人工验收证据：见 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md)（现含 Event Studio 3 张截图；H5/Codex/美术实图为待主代理回填清单）。
- 相关任务记录：[TASK-009B](../tasks/TASK-009B.md)、[TASK-009C](../tasks/TASK-009C.md)、[TASK-009D](../tasks/TASK-009D.md)、[TASK-008E](../tasks/TASK-008E.md)。

## 024 增量 · 人物剧情

人物剧情使用独立数据契约，复用 WorldEventRuntime 的已处理分钟、员工排班、岗位和统一保存。营业中在店内与在岗店员相遇，当前无结账订单、时间未暂停且无冲突弹窗时，按配置顺序取首个满足时间、信任和前置的未处理幕。对白暂停。关闭后本场景延后 10 分钟；选择时立刻应用、记录并请求保存。回访须过等待时间，且原选择之后重新进入场景或跨日。读档也会重新初始化场景，提前回店后停留至到点也能触发。未实现全城日程或多人关系。

工坊人物页用共享规则在内存推演，假设营业、按班到场和可再次见面。实际经营仍可能因停业或忙碌延后。场景对白和工作效果分离，作者需检查文案与配置一致性。试玩只在 127.0.0.1 的 18025 端口接受校验后的链接片段覆盖人物包，不覆盖经营包。预览端口内多个包共享该端口存档，请为每次独立试验使用独立浏览器上下文。详见 [024](../tasks/TASK-024.md)。
