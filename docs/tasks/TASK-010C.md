# TASK-010C 天气/季节经营联动 + 事件合法影响天气 + TUNING

- **状态**：代码 + 纯逻辑自动化完成；**NEEDS_REVIEW / H5 未验证**（桌面锁屏，未运行 Creator GUI / CLI 构建 / 浏览器 / 真机）。人工验收与 H5 证据待解锁后回填。
- **日期**：2026-12-24
- **基线**：HEAD `e4e6ba69` + 工作区 TASK-009F/010A/010B 未提交改动；本任务未 git add/commit/push。
- **相关**：[TASK-010A](TASK-010A.md)、[TASK-010B](TASK-010B.md)（010B 视觉已由 root 接入 `GameBootstrap`，本任务保留其全部代码与字段）、[EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md)、[DATA_SCHEMA](../DATA_SCHEMA.md) 末节、证据 [docs/evidence/TASK-010C/README.md](../evidence/TASK-010C/README.md)。
- **范围**：集中天气/季节经营 TUNING 规则包 + 唯一策略组合 + 事件 `weather_override` 合法影响天气 + GameRuntime/GameBootstrap 接线 + 测试/文档。**未做**：presentation 视觉、新季节美术、事件 Studio 同步升级、存档 schema 变更（仍 v3）、settings/library/Creator 构建。

---

## 1. 实际变更

| 层 | 新增/修改 | 职责 |
|---|---|---|
| domain | 新增 `domain/weather/WeatherBusinessRules.ts` | 经营 TUNING 规则类型、严格校验（六天气/四季/已注册类别/白名单字段/bps 整数 100..50000）、按 kind/season/category 查询、`combineWeatherBusinessBps` 合成（固定顺序、逐步 round、clamp 0..100_000_000） |
| domain | 修改 `domain/events/WorldEventTypes.ts`、`WorldEventValidator.ts` | 效果白名单新增 `weather_override`（`targetId` ∈ 六天气；`value` 整数优先级 0..1_000_000；无 `archetypeId`）；新增 `WorldEventWeatherEffectProjection` 类型 |
| application | 新增 `application/weather/DefaultWeatherBusinessRules.ts` | 内置默认 TUNING 镜像（资源缺失回退；`resolveWeatherBusinessRules(raw, {categoryIds})`） |
| application | 新增 `application/weather/WeatherSeasonCustomerDemandPolicy.ts` | **唯一**天气/季节经营策略组合，包装 `EventAwareCustomerDemandPolicy`，经既有 `CustomerDemandPolicy` 钩子接入真实 `CustomerStoreSimulation` |
| application | 修改 `application/events/WorldEventRuntime.ts` | `getActiveWeatherEffects()`：活动事件 `weather_override` → 只读投影（实例/effectIndex/kind/起止/priority）；未知事件跳过 |
| application | 修改 `application/save/GameSaveService.ts` | `createRestoredSaveComponents(..., weatherBusinessRulesRaw?)` 解析 TUNING 并注入同一策略；`RestoredSaveComponents.weatherBusinessRules` |
| infrastructure | 修改 `infrastructure/weather/CocosWeatherRulesSource.ts` | 新增 `loadCocosWeatherBusinessRules()`（`resources.load("weather/weather_business_rules", JsonAsset)`，重试后失败返回 `undefined` → 内置镜像；非法仍 fail-fast） |
| 资源 | 新增 `assets/resources/weather/weather_business_rules.json` + `.meta`（另 3 个新 TS 的 `.meta`，共 4 个手写 meta） | 独立于 `weather_rules.json`、`configs/manifest.json` 与 `configFingerprint`；不进存档/指纹 |
| bootstrap | 修改 `bootstrap/GameRuntime.ts` | 线程化 TUNING（`getOrLoad` 第 4 参数 / `createNewFromConfig` 第 4 参数 / `restoreFromSave` 第 5 参数）；`weatherBusinessRules` 只读；`syncEventWeatherInfluences()`；新局/恢复对账 |
| bootstrap | 修改 `bootstrap/GameBootstrap.ts` | 保留 010B environment 全部接线；新增 `loadCocosWeatherBusinessRules`、`weatherBusinessRulesRaw`、loader/fallback、传入新建/读档；update 在 `weather.advanceTo` 后、customer 前调用 `syncEventWeatherInfluences()` |
| 测试 | 新增 `tests/unit/weather/WeatherBusinessRules.test.ts`(9)、`WeatherSeasonCustomerDemandPolicy.test.ts`(8)、`tests/integration/weather/WeatherEventLinkage.test.ts`(7)；更新 `WeatherLoaderIntegration`(+1)、`WorldEventValidator.test`(+1)、`WeatherAssets`(meta 21)、`WorldEventRuntime.test`(事件×天气组合期望)、`WeatherRuntimeIntegration`(源码时序断言)、`SaveRuntimeFixture`(驱动加 sync) | 见 §7 |

**未改**：`presentation/**`、`assets/scripts/domain/customer/**`（仅类型引用，未改公式/接口）、`domain/events/WorldEventSnapshotValidator.ts`、事件默认三示例 `world_events.json`、`tools/event-studio/**`、`domain/weather/WeatherRuntime.ts`（010A 权威未变）、存档结构/迁移/`WeatherSnapshotValidator`、settings/library、其他任务文档。

---

## 2. 天气/季节经营 TUNING（`weather_business_rules.json`，默认 = 内置镜像）

规则包字段（全部 bps，10000 = 1.0x；整数范围 **100..50000**；未列出的类别 = 10000）：

```json
{
  "schemaVersion": 1,
  "rulesVersion": "1.0.0",
  "weather": {
    "sunny":      { "spawnProbabilityMultiplierBps": 10400, "categoryDemandMultiplierBps": { "category_drinks": 10400 } },
    "cloudy":     { "spawnProbabilityMultiplierBps": 9900,  "categoryDemandMultiplierBps": {} },
    "light_rain": { "spawnProbabilityMultiplierBps": 9300,  "categoryDemandMultiplierBps": {} },
    "heavy_rain": { "spawnProbabilityMultiplierBps": 7500,  "categoryDemandMultiplierBps": { "category_food": 10300 } },
    "high_heat":  { "spawnProbabilityMultiplierBps": 9700,  "categoryDemandMultiplierBps": { "category_drinks": 12500 } },
    "snow":       { "spawnProbabilityMultiplierBps": 8000,  "categoryDemandMultiplierBps": { "category_food": 12000, "category_drinks": 9000 } }
  },
  "seasons": {
    "spring": { "categoryDemandMultiplierBps": {} },
    "summer": { "categoryDemandMultiplierBps": { "category_drinks": 11000 } },
    "autumn": { "categoryDemandMultiplierBps": { "category_snacks": 10300 } },
    "winter": { "categoryDemandMultiplierBps": { "category_food": 11200 } }
  }
}
```

| 需求 → 效果 | 配置键 | 默认 bps | 说明 |
|---|---|---|---|
| 高温 → 饮料类需求 ↑ | `weather.high_heat.categoryDemandMultiplierBps.category_drinks` | 12500 | +25% 类别选择权重（乘在 `preferredCategoryWeights` 上） |
| 小雨 → 到店/客流轻微 ↓ | `weather.light_rain.spawnProbabilityMultiplierBps` | 9300 | -7% 生成概率（`spawnRules.spawnProbabilityBps`） |
| 暴雨 → 客流明显 ↓（比小雨更强） | `weather.heavy_rain.spawnProbabilityMultiplierBps` | 7500 | -25%；7500 < 9300，明确强于小雨 |
| 降雪 → 客流 ↓ + 热食 ↑ + 饮料 ↓ | `weather.snow.*` | spawn 8000；food 12000；drinks 9000 | -20% 客流；热食 +20%；冷饮 -10% |
| 夏季 → 冷饮 ↑ | `seasons.summer.categoryDemandMultiplierBps.category_drinks` | 11000 | 与高温复合：12500×11000 → 13750（再乘事件） |
| 冬季 → 热食 ↑ | `seasons.winter.categoryDemandMultiplierBps.category_food` | 11200 | 与降雪复合：12000×11200 → 13440（再乘事件） |
| 晴 / 多云 / 秋 / 其他类别 | `weather.sunny/cloudy`、`seasons.autumn`、未列出项 | 10400/9900、10300、10000 | 晴：客流 +4%、冷饮 +4%；多云：客流 -1%；秋：零食 +3%；其余中性 |
| 暴雨 / 小雨 / 降雪对热食/饮料外类别 | — | 10000 | 未列出即中性 |

- 类别白名单来自**当前配置注册表** `config.getCategories()`（精确匹配，与事件 009C 一致，不聚合父分类）；未知类别/未知天气/未知季节/未知字段/非法 bps（0、负数、99、50001、小数、字符串、NaN）全部拒绝（`WeatherBusinessRulesValidationError`）。规则包引用 `category_drinks/category_food/category_snacks` 均存在于当前正式配置；若配置移除这些类别，默认规则会 fail-fast（不静默跳过）。
- 资源加载失败 → 内置镜像（同样严格校验）；资源非法 → fail-fast。规则包**不进** `configs/manifest.json`、`configFingerprint`、`weather` 快照；**调 TUNING 不会使旧 v3 存档失效**，也不需要迁移。`rulesVersion` 仅追溯。
- 旧六效果仍走 `EventAwareCustomerDemandPolicy` → worldEvents 的倍率方法；默认三示例事件未修改。

---

## 3. 组合公式与唯一策略（禁止重复叠加）

`WeatherSeasonCustomerDemandPolicy` 是唯一把天气/季节接入经营的地方；`GameRuntime.buildNewRuntime` 与 `GameSaveService.createRestoredSaveComponents` 都只构造它，`CustomerStoreSimulation` 通过既有 `CustomerDemandPolicy` 钩子读取（顾客领域公式/接口未改）。

设 `E` = `EventAwareCustomerDemandPolicy`（活动事件），`W` = 当前天气 kind 的 TUNING，`S` = 当前季节 TUNING；当前天气 = `WeatherRuntime.getCurrentWeather().kind`（包含事件 `weather_override`，唯一权威）；当前季节 = 既有 `GameCalendar` 从统一会话绝对分钟推导（不另存季节）。`combine(...)` 按给定顺序逐个 `Math.round(value/10000)`，再夹到 `0..100_000_000`；任何非正/非有限值使结果 0。

| 钩子 | 公式（各来源**只乘一次**） | 调用点（真实 `CustomerStoreSimulation`） |
|---|---|---|
| `categoryDemandMultiplierBps(shopId, categoryId)` | `combine(E.categoryDemand(shopId,cat), W.categoryDemand(kind,cat), S.categoryDemand(season,cat))` | 类别选择权重：`preferredCategoryWeights[cat] × max(0, 本钩子)` |
| `spawnProbabilityMultiplierBps(shopId)` | `combine(E.spawnProbability(shopId), W.spawnProbability(kind))` | `effectiveSpawnBps = clamp(round(spawnProbabilityBps × 本钩子 / 10000), 0..10000)`；≤0 不生成且不消耗随机 |
| `archetypeSpawnWeightMultiplierBps(shopId, archetypeId)` | `E.archetypeSpawnWeight(...)`（天气/季节不参与，10000 缺省） | 原型生成权重 |
| `assess(shopId, offer).demandMultiplierBps` | `E.assess(...).demandMultiplierBps`（**不再乘 W/S 类别倍率**） | 商品选择权重 / `demand>0` 判断 |
| `assess(shopId, offer).priceAcceptanceMultiplierBps` | `E.assess(...).priceAcceptanceMultiplierBps`（天气/季节不改价格接受度） | 价格上限 `referencePrice × priceTolerance × 本值 / 1e8` |

- 例：活动事件 `category_demand_multiplier(category_drinks, 1.3)` + 高温 + 夏季 → `13000 × 12500 / 10000 = 16250`，`× 11000 / 10000 = 17875`；`assess().demandMultiplierBps` 仍只是事件层（无事件时 10000），不会把 17875 再乘一次类别权重。
- 事件 `weather_override`（见 §4）改变当前 kind → 下一分钟起策略读取新的 `W`；若事件同时带 `category_demand_multiplier`/`shop_footfall_multiplier`，则分别进入 `E.categoryDemand`/`E.spawnProbability`，与 `W`、`S` 各乘一次（无重复来源）。例：事件饮料 ×1.3 + 高温 + 春季 → 16250；事件 footfall ×0.9 + 高温 → 9000×9700/10000 = 8730。
- 不改变收银/订单/经济公式，不改顾客领域状态结构与随机消费方式；天气/季节只改变既有钩子的返回 bps。

---

## 4. 事件合法影响天气：`weather_override`

### 4.1 事件契约（`WorldEventEffectType` 新增第 7 项）

```json
{
  "type": "weather_override",
  "targetId": "high_heat",
  "value": 500
}
```

| 字段 | 约束 |
|---|---|
| `type` | `"weather_override"`（白名单封闭枚举；未知 type 仍拒绝） |
| `targetId` | 六种天气之一：`sunny/cloudy/light_rain/heavy_rain/high_heat/snow`；其他 → `EVENT_EFFECT_TARGET_UNKNOWN` |
| `value` | **整数优先级 0..1_000_000**（`WEATHER_INFLUENCE_MAX_PRIORITY`）；小数/负数/越界/字符串 → `EVENT_FIELD_INVALID` |
| 其它键 | 不允许（`archetypeId` 仍仅 `customer_spawn_multiplier` 可用；未知字段拒绝） |

- 合法效果数量仍为每事件 1..8 条（可与旧六效果混合）；`WorldEventValidator` 其它规则（事件 ID/触发/条件/tags/cooldown）不变。
- **默认三示例事件/`world_events.json` 未改**（仍只有旧六效果）；`tools/event-studio` 未升级（仅支持旧六效果，导出含 `weather_override` 的包需手工编辑/后续更新；**运行时校验为最终关卡**）。旧事件数据/旧 Studio 草稿仍完全可用。
- 事件实例 → 天气影响：`effectIndex` 为 effects 数组中 `weather_override` 的下标（0-based）；`influenceId = "weather_event:<eventInstanceId>:<effectIndex>"`、`sourceId = eventInstanceId`、`kind = targetId`、`startsAtMinute = active.startedAtMinute`、`endsAtMinute = active.endsAtMinute`、`priority = value`。

### 4.2 运行路径（唯一天气权威，无第二份天气状态）

```text
worldEvents.advanceTo(absMinute)             // 触发/到期活动事件
   → weather.advanceTo(absMinute)            // 自然窗口/到期影响/预报（010A）
   → runtime.syncEventWeatherInfluences()    // EventWeatherInfluenceAdapter.sync(worldEvents.getActiveWeatherEffects())
   → customerSimulation.advanceTo(absMinute) // 顾客策略读取 weather.getCurrentWeather().kind
```

- `WorldEventRuntime.getActiveWeatherEffects()`：只读投影当前活动事件定义里的 `weather_override`；未知 `eventId`（定义缺失）跳过（与 009C“保留记录、忽略效果”一致）；不修改事件/天气、不消费 RNG。
- `EventWeatherInfluenceAdapter.sync(desired)`（010A 既有）：把活动事件效果幂等写入 `WeatherRuntime` 的 `influences`（唯一合法写入口）；事件结束/到期 → 移除对应影响并恢复自然天气；事件效果字段变化 → 移除旧影响、应用新影响；只管理 `weather_event:` 前缀，不触碰手工/其它来源影响；已到期 desired 自动跳过；重复 `effectIndex` 等非法投影显式报错。
- **优先级**：同一分钟多个影响 → priority 大者胜；同 priority → influenceId 字典序小者胜；自然窗口仅兜底。事件结束一个后次高接管；全部结束回自然窗口。`weather_override` 的 priority 0 也是合法影响（可覆盖自然，覆盖其它同分钟影响需更高 priority）。
- **新局**：`buildNewRuntime` 完成构造后立即 `syncEventWeatherInfluences()`（自定义包可在初始分钟即有活动事件）。
- **读档**：`restoreFromSave` 先完成 010A 全部严格校验与“恢复快照一致”复验，再在采用 runtime 前 `syncEventWeatherInfluences()` 对账：
  - 同一事件包：`sync` 为幂等 no-op → 恢复后 `weather` 与存档逐字段一致（`weather.influences` 随 v3 恢复，010A 已验证）。
  - 事件包已变化（010C 允许内容演进）：若事件被移除/未知 → 其自有影响被移除、自然天气恢复，事件记录保留（009C 语义）；若同 eventId 的天气效果升级 → 旧影响替换为新影响。此时采用后的天气投影与旧快照可能不同（内容升级的预期结果）；随后自动/手动保存会写入修复后的 v3 快照。
  - 若事件投影非法导致对账异常 → `GameSaveValidationError(SAVE_RESTORE_INVARIANT_FAILED at $.weather)`，不采用半恢复状态。
- **暂停**：`GameBootstrap.update` 的 `session.isPaused()` 分支在推进前 `return`，因此不推进事件/天气、不调用 sync（无状态变化）。场景切换复用同一 runtime，不影响天气/影响。
- **驱动顺序**（源码断言测试）：`worldEvents.advanceTo` → `weather.advanceTo` → `runtime.syncEventWeatherInfluences()` → `customerSimulation.advanceTo` → consultation → employee → checkout → finance。`GameBootstrap` 保留 010B 的 `EnvironmentVisualView`/`refreshWorldEnvironment` 接线；`refreshWorldEnvironment` 在 sync 后读取 `runtime.getCurrentWeather().kind`，所以事件强制天气在当帧可见（010B 无需改动）。

### 4.3 与经营倍率的关系

- `weather_override` 不改事件本身的 `getCategoryDemandMultiplierBps` 等旧读取；它只改变 `WeatherRuntime` 当前 kind → `WeatherSeasonCustomerDemandPolicy` 的 `W` 项随之改变；两者在策略里各乘一次。
- 例（`WeatherEventLinkage.test.ts`）：事件 `weather_override(high_heat, 500)` + `category_demand_multiplier(category_drinks, 1.3)`，480 分钟春季 → 冷饮 16250、热食 10000、客流 9700；600 分钟事件结束后回到自然天气 × 春季（例如晴：冷饮 10400、客流 10400）。

---

## 5. 接口 / 线程化

- `GameRuntime.getOrLoad(source, eventPackInput?, weatherRulesInput?, weatherBusinessRulesInput?)`；`createNewFromConfig(config, eventPackRaw?, weatherRulesRaw?, weatherBusinessRulesRaw?)`；`restoreFromSave(raw, config, eventPackRaw?, weatherRulesRaw?, weatherBusinessRulesRaw?)`（新增参数均为可选，旧调用兼容）。
- `createRestoredSaveComponents(snapshot, config, eventPackRaw?, weatherRulesRaw?, weatherBusinessRulesRaw?)` → `RestoredSaveComponents` 新增 `weatherBusinessRules`。
- `GameRuntime.weatherBusinessRules: WeatherBusinessRules`（只读；测试/诊断）；`GameRuntime.syncEventWeatherInfluences(): { applied, removed, unchanged }`（幂等对账；驱动/测试用）。
- `WeatherSeasonCustomerDemandPolicy(options)`：`{ events: CustomerDemandPolicy, weather: Pick<WeatherRuntime,"getCurrentWeather">, seasonAt, getAbsMinute, rules }`；`getRules()`；实现既有 `CustomerDemandPolicy` 全部钩子。
- `WorldEventRuntime.getActiveWeatherEffects(): readonly WorldEventWeatherEffectProjection[]`；`WorldEventWeatherEffectProjection { eventInstanceId, effectIndex, kind, startsAtMinute, endsAtMinute, priority }`。
- 资源 loader：`loadCocosWeatherBusinessRules()`（与 `loadCocosWeatherRules` 同文件）。`GameBootstrap` 加载/回退/补读并将 raw 传入新建、读档；`SaveSlotStore` 校验不需要经营规则（不进快照），未改。
- `WeatherBusinessRules` / helpers：`getWeatherCategoryDemandBps`、`getWeatherSpawnProbabilityBps`、`getSeasonCategoryDemandBps`、`combineWeatherBusinessBps`、`validateWeatherBusinessRules(raw, { categoryIds })`、`resolveWeatherBusinessRules(raw, context)`。

---

## 6. 存档/兼容性

- **schema 仍为 3**；没有新 section/字段/迁移；`weather.influences` 已由 010A 持久化并严格校验/恢复。`worldEvents` 快照结构未变（仍 v1；`weather_override` 只是效果定义，无运行态字段变化）。
- 旧 v1/v2 → v3 迁移（010A）不受影响；默认三示例事件仍有效；旧事件包（无 `weather_override`）可照常加载与推进；`getActiveWeatherEffects()` 为空 → 天气/经营只走自然天气 + 季节。
- 无 `weather_override` 的旧存档 / 旧事件包：行为与 010A + 天气经营 TUNING 一致（自然天气/季节仍会按 010C TUNING 影响经营；这是本任务预期的新联动）。
- **TUNING 规则不进快照/指纹**：修改 `weather_business_rules.json` 后旧 v3 存档仍可加载（天气/事件、存档校验无需规则）；只有 `weather_rules.json` 的权重/时长/horizon/种子属于会失效旧档的内容（见 010A 文档）。若规则引用已删除类别或非法值，运行时会 fail-fast（配置错误）。
- 事件包变化的读档语义见 §4.2；`weather.influences` 与活动事件的最终一致性由 `syncEventWeatherInfluences` 保证（每帧推进后、新局、恢复后）；存档瞬间若在 driver 步骤之间暂停（如弹窗）则各服务分钟对齐；自动/手动保存仍在分钟对齐后捕获。
- 旧 `CustomerSimulation`/`CustomerStoreSimulation` 领域代码未改，旧的直接注入策略测试不受影响；`tests/unit/customer/EventSpawnHooks.test.ts` 等仍验证事件钩子语义。
- 既有事件测试的期望更新：`tests/integration/events/WorldEventRuntime.test.ts` 中“事件 13000”断言改为“事件 13000 × 当前天气冷饮倍率（春季中性）”——事件本身仍返回 13000，真实策略返回组合值；不是弱化断言，而是按 010C 新机制精确断言。旧 `MultiDayBusinessSimulation`/`V02AlphaMultiDay` 直接构造顾客模拟（不注入新策略），不受 TUNING 影响；save/event 集成测试全绿。

---

## 7. 测试 / 验证（2026-12-24 本机实测）

环境同 010A：`npm`/`npx` 不在 PATH；`tsc` 用 bundled Node；vitest 用 Harness 自带 Electron 的 Node（`ELECTRON_RUN_AS_NODE=1`；bundled Node 直接跑 rollup 原生模块会 `ERR_DLOPEN_FAILED`，仅本机签名问题）。

| 命令 | 结果 |
|---|---|
| `node node_modules/typescript/bin/tsc -p tsconfig.core.json --noEmit` | **exit 0** |
| 全量 `vitest run --config vitest.config.ts` | **83 文件 / 506 项**：505 通过 + **1 项无关失败**（`tests/unit/initialization.test.ts` 文档哈希校验：`docs/ARCHITECTURE.md`/`ROADMAP.md` 正被 root 同步更新，非 010C 范围）；010C 相关与其余 82 文件全绿 |
| 010C 新测试 3 文件 | **24 项全绿**（规则 9 + 策略 8 + 事件联动 7） |
| 天气专项（010A + 010C，`tests/unit/weather tests/integration/weather`） | **13 文件 / 119 项全绿** |
| `tests/unit/config/contentFiles.test.ts`（validate:content 等价） | 3 项通过 |

新增测试：

- `tests/unit/weather/WeatherBusinessRules.test.ts`（9）：资源 ≡ 内置镜像/严格校验；TUNING 映射与高低关系（高温冷饮↑、暴雨<小雨<10000、降雪热食↑冷饮↓、夏冷饮/冬热食）；合成顺序/逐步 round/饱和/非法值；深拷贝；根/版本/未知字段/未知天气/未知季节/未知类别/白名单字段/非法 bps；类别白名单来自配置（缺类别 fail-fast）；错误 code/path。
- `tests/unit/weather/WeatherSeasonCustomerDemandPolicy.test.ts`（8）：六天气精确 bps；四季精确 bps；事件×天气×季节合成精确值（13000×12500×11000=17875、15000×9700=14550）；`assess`/价格接受/原型权重不重复叠加；中性缺省；动态天气（影响到期恢复自然 kind，不缓存）；季节随日历跨春夏秋冬；**真实 `CustomerStoreSimulation`**（固定种子 3 个，900 分钟，晴>小雨>暴雨，暴雨 < 晴×0.9，确定性）；GameRuntime 真实接线（policy 实例/rules、当前天气组合、注入影响即时生效）。
- `tests/integration/weather/WeatherEventLinkage.test.ts`（7）：`getActiveWeatherEffects` 投影字段/effectIndex/只读；新局触发 `weather_override` → 天气强制+influence 持久化+策略组合（16250/9700）+事件结束回自然；两个事件 priority 竞争、先后结束接管与回自然；中途事件（540..600）降雪（热食12000/冷饮9000/客流8000）；事件进行中存档→恢复（influences 随 v3、同 pack sync 幂等 unchanged、继续推进与未中断一致、结束回退）；恢复时事件包变化（事件移除 → 未知事件保留/影响移除/自然恢复；效果升级 → 旧影响替换）；旧六效果事件不产生天气影响且倍率×天气组合正确。
- 更新：`WeatherLoaderIntegration`（经营 TUNING 注入/非法 fail-fast/场景切换不重读，+1 项）；`WorldEventValidator.test`（weather_override 六 kind/priority 边界/非法值/archetypeId 拒绝/与旧效果共存，+1 项）；`WeatherAssets`（TS 15 个，meta 21 个）；`WorldEventRuntime.test`（组合策略期望）；`WeatherRuntimeIntegration`（驱动顺序含 sync）；`SaveRuntimeFixture`（每步 `syncEventWeatherInfluences`）。

**未运行**：Creator GUI/CLI、H5/微信真机、截屏、`npm run` 脚本本身（PATH 无 npm；等价命令如上）。

---

## 8. 未验证 / 风险（H5 待补）

- **H5 / Creator 未验证**：新增 `weather_business_rules.json` + 4 个手写 `.meta` 未通过 Creator 3.8.8 导入；`loadCocosWeatherBusinessRules("weather/weather_business_rules")` 未在真实 resources bundle 验证（仅 loader/组合根接口 + 内置镜像路径覆盖）。解锁后需确认资源可加载（无 `[Weather] 无法加载 … weather_business_rules` 警告）、调 TUNING 后 H5 顾客到达/类别选择变化可观察、事件天气覆盖在 HUD/环境层即时可见。
- **H5 经营观感/平衡**：默认 TUNING 只做了方向与量级设定（暴雨 -25%、高温冷饮 +25% 等）；尚未实机长时试玩/多日经济回归。既有 `MultiDayBusinessSimulation` 不经过新策略，**未验证** 010C TUNING 对 14 日经济/费用覆盖的影响；若平衡需要调整，改 `weather_business_rules.json` 即可，不动存档。
- **010B 视觉联动**：`refreshWorldEnvironment` 读取 `getCurrentWeather().kind`，所以 `weather_override` 会驱动天气视觉；未在 H5 实图验证（010B 本身的 H5 也待补）。本任务未改 presentation。
- **事件 Studio** 仍只支持旧六效果；含 `weather_override` 的包需手工编辑或后续升级工具；运行时校验为最终关卡。默认三示例未加天气效果（保持旧行为）。
- **事件包变化读档**：同 eventId 效果升级会在采用后改写天气投影（旧快照的 weather 与运行时可能不同）；这是按 009C 内容演进语义的有意行为，已文档化/测试；若希望更严格可后续加规则/内容版本迁移。
- **事件天气优先级**：`weather_override` 的 `value` 是事件效果优先级，与事件自身 `priority`（HUD/随机顺序）无关；0 合法。多个效果同 priority 时按 `influenceId` 字典序（`world_event_000001` 先于 `000002`）——已文档化；策划需用明显不同的 priority 避免依赖字典序。
- **类别精确匹配**：天气/季节/事件一样不聚合父分类（`category_food_and_drinks` 不会自动作用于子类别）；当前 TUNING 只配置叶类别。
- **初始化测试的无关失败**：见 §7；由 root 更新 `docs/ARCHITECTURE.md`/`ROADMAP.md` 哈希时处理，不属于 TASK-010C 改动。
- **未提交**：按要求未 git add/commit/push；工作区含其他 teammate/root 变更。

## 9. 建议下一步

1. 解锁后由 root 在 Creator 确认 `weather/weather_business_rules` 导入、H5 实测事件天气覆盖/恢复、暂停/读档/自动保存、天气与季节倍率观感，并回填 `docs/evidence/TASK-010C/README.md`（及 DATA_SCHEMA 末节、ROADMAP）。
2. 用真实 14 日经济模拟/试玩复核 TUNING（必要时只改经营规则 JSON，不动代码/存档）。
3. 视需要升级 Event Studio 支持 `weather_override`；后续若改 `weather_rules.json`（权重/时长/种子/horizon），先做天气规则版本迁移（见 TASK-010A §11）。
