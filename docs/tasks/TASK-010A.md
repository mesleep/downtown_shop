# TASK-010A 世界天气系统（独立确定性随机流 / 精确预报 / 合法事件影响 / 统一存档 v3）

- **状态**：代码 + 纯逻辑自动化 + **解锁后 H5 实机补证（Creator 3.8.8 Preview 运行、六天气/85 天自然推进、环境视觉）**；**H5 存档往返/旧档迁移专项与微信真机仍待补**。
- **日期**：2026-12-24
- **基线**：HEAD `e4e6ba69`（TASK-009E 已含 009C 世界事件与 v2 存档）；本任务未提交 git。
- **相关**：[ARCHITECTURE](../ARCHITECTURE.md)、[DATA_SCHEMA](../DATA_SCHEMA.md) 末节、[EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md)、[TASK-009C](TASK-009C.md)、证据 [docs/evidence/TASK-010A/README.md](../evidence/TASK-010A/README.md)。
- **范围**：纯 domain/application 天气系统 + 独立随机流 + 规则包 + 预报 + 影响 API/010C 适配器 + 统一存档 v3 与 v1/v2 迁移 + GameRuntime/GameBootstrap/SaveSlotStore 接入 + 测试/文档。**未做**：010B 画面/粒子/场景视觉接线、010C 经营倍率与事件 pack 的天气效果接线、settings/library/引擎构建。

---

## 1. 实际变更总览

| 层 | 新增/修改 | 职责 |
|---|---|---|
| domain（纯 TS） | 新增 `domain/weather/`：`WeatherTypes.ts`、`WeatherRulesValidator.ts`、`WeatherSeason.ts`、`WeatherRandom.ts`、`WeatherTimeline.ts`、`WeatherInfluence.ts`、`WeatherSnapshotValidator.ts` | 契约类型、规则严格校验、既有日历季节只读适配、独立 xorshift 种子派生/抽样、生效时间轴/预报纯函数、影响校验/排序、weather section 严格校验；不 import cc/DOM/Node，不读墙钟 |
| application（纯 TS） | 新增 `application/weather/`：`DefaultWeatherRules.ts`、`WeatherRuntime.ts`、`WeatherBootstrap.ts`、`WeatherInfluenceAdapter.ts` | 内置规则镜像、天气运行时（唯一权威状态 + 查询 + 影响写入口 + 推进/恢复）、组合根、010C 事件→影响同步适配器 |
| infrastructure | 新增 `infrastructure/weather/CocosWeatherRulesSource.ts` | `resources.load("weather/weather_rules", JsonAsset)` → `unknown`（失败重试后返回 `undefined`，由组合根回退内置镜像；非法规则仍 fail-fast） |
| 资源 | 新增 `assets/resources/weather/weather_rules.json`（+ `.meta`、目录 `.meta`）；`assets/resources/weather.meta` | 数据驱动天气规则；独立于 `configs/manifest.json` 与 `configFingerprint`（同事件包） |
| 统一存档 | 修改 `application/save/GameSaveSnapshot.ts`、`GameSaveMigrations.ts`、`GameSaveSnapshotValidator.ts`、`GameSaveService.ts`、`infrastructure/storage/SaveSlotStore.ts` | **schemaVersion 3** 新增 `weather`；v1→v2→v3 / v2→v3 加法迁移；严格校验与跨域分钟对齐；`SaveSlotStoreOptions.weatherRulesRaw` 以与运行时同一规则校验 |
| bootstrap | 修改 `bootstrap/GameRuntime.ts`、`bootstrap/GameBootstrap.ts` | 创建/恢复天气；统一推进/暂停；自动/手动保存包含 weather；查询 API；规则 loader 与场景切换复用 |
| 测试 | 新增 `tests/unit/weather/`（7 文件）、`tests/integration/weather/`（3 文件）；更新 6 个既有 save/event 测试与 `tests/fixtures/save/SaveRuntimeFixture.ts` | 见 §10 |
| 文档 | 本文件、`docs/evidence/TASK-010A/README.md` | 规格/契约/迁移/证据 |

**未改动**：`presentation/**`、`assets/scripts/presentation/environment/**`（010B 表现）、事件 validator/pack、settings/、library/、README/ROADMAP/DATA_SCHEMA（由 root 统一集成）。`coreIndependence` 的 `\bwindow\b` 文本红线已规避（domain/application 新代码不使用小写 `window` 标识符/字符串；注释除外）。

---

## 2. 天气种类与时间权威

- 第一版种类**严格为 6 个**：`sunny` 晴、`cloudy` 多云、`light_rain` 小雨、`heavy_rain` 暴雨、`high_heat` 高温、`snow` 降雪。展示名（`label`）写在规则包里；运行时不按中文名分支。
- **时间**：只用既有 `GameSession` 的绝对游戏分钟（`dayIndex*1440 + minuteOfDay`）。统一存档/驱动层的绝对分钟本来就是 1440 分钟/天，`createWeatherSeasonResolver` 要求日历 `minutesPerDay===1440`，否则 fail-fast（不另造日长语义）。
- **季节**：只读 `balance.calendar`（`daysPerSeason=28`、`seasonOrder=[spring,summer,autumn,winter]`）的 `daysPerSeason/seasonOrder`，通过 `createWeatherSeasonResolver(calendar)` 纯函数映射 `absMinute → SeasonId`。天气快照**不保存**季节/年份/季进度，不存在第二套季节状态；跨季窗口按“窗口开始分钟所在季节”抽取，窗口结束后才重抽。
- **自然窗口** vs **生效窗口**：自然窗口是天气 RNG 滚出的基线窗口；生效窗口 = 自然窗口在影响起止边界切分后包含当前分钟的段。`current` 永远不越出 `naturalWindow`；影响不覆写自然基线，到期/移除后自然天气继续。

---

## 3. 天气规则包契约（`assets/resources/weather/weather_rules.json`）

启动优先读取资源 JSON；缺失/加载失败回退 `DEFAULT_WEATHER_RULES`（逐字段镜像，测试断言资源 ≡ 镜像）。成功读取的 raw 仍需 `validateWeatherRules` 严格校验；非法则 fail-fast（不会静默回退）。规则包**不进** `configs/manifest.json`、不进 `configFingerprint`、不改 `contentVersion`，与事件包同一边界。

```json
{
  "schemaVersion": 1,
  "rulesVersion": "1.0.0",
  "rng": { "algorithm": "xorshift32-v1", "defaultSeed": 20261224 },
  "forecast": { "horizonMinutes": 2880, "maxEntries": 64 },
  "kinds": {
    "sunny":      { "label": "晴",  "minDurationMinutes": 240, "maxDurationMinutes": 540 },
    "cloudy":     { "label": "多云", "minDurationMinutes": 180, "maxDurationMinutes": 480 },
    "light_rain": { "label": "小雨", "minDurationMinutes": 120, "maxDurationMinutes": 300 },
    "heavy_rain": { "label": "暴雨", "minDurationMinutes": 60,  "maxDurationMinutes": 180 },
    "high_heat":  { "label": "高温", "minDurationMinutes": 300, "maxDurationMinutes": 600 },
    "snow":       { "label": "降雪", "minDurationMinutes": 180, "maxDurationMinutes": 480 }
  },
  "seasons": {
    "spring": { "weights": { "sunny": 40, "cloudy": 28, "light_rain": 22, "heavy_rain": 10, "high_heat": 0, "snow": 0 } },
    "summer": { "weights": { "sunny": 30, "cloudy": 16, "light_rain": 20, "heavy_rain": 16, "high_heat": 18, "snow": 0 } },
    "autumn": { "weights": { "sunny": 38, "cloudy": 26, "light_rain": 18, "heavy_rain": 10, "high_heat": 8, "snow": 0 } },
    "winter": { "weights": { "sunny": 28, "cloudy": 30, "light_rain": 8, "heavy_rain": 4, "high_heat": 0, "snow": 30 } }
  }
}
```

校验（`WeatherRulesValidationError {code,path,detail}`）：

- 根/嵌套对象**键集合精确**：缺字段/未知字段都拒绝（`WEATHER_RULES_UNKNOWN_FIELD` / `FIELD_INVALID` / `KIND_INVALID` / `SEASON_INVALID`）；`schemaVersion` 仅 1；`rulesVersion` 为 `x.y.z`；`rng.algorithm` 仅 `xorshift32-v1`；`defaultSeed` 为 1..4294967295 的整数。
- `kinds` 恰好 6 个已知 kind；`label` 1..8 字符非空白；时长整数 1..10080（7 天），`min<=max`。
- `seasons` 恰好 4 季（`spring/summer/autumn/winter`）；每季 `weights` 恰好 6 个 kind，权重整数 0..1,000,000，季节权重总和 > 0；**每种 kind 必须至少在一个季节权重 > 0**（否则永远不会出现 → `WEATHER_RULES_WEIGHTS_INVALID`）。
- `forecast.horizonMinutes` 60..10080；`maxEntries` 1..200。
- 返回深拷贝；入参不变。权重是整数权重（不要求总和 100；默认恰好 100 仅为可读），抽样按 `WEATHER_KINDS` 固定顺序累计区间。

> **规则变更兼容性（重要）**：天气快照的 forecast 会在校验时按当前规则 + RNG 状态重算并逐段比较；修改权重、时长、预报 horizon/种子等会改变未来计划，旧 v3 存档会以 `INVALID_SAVE_SECTION` 被拒绝（不静默改写天气）。因此把 `weather_rules.json` 当作版本化内容；若需在线改规则，后续应增加规则版本/天气迁移或保留旧规则，不能直接改数值。仅改 `label` 不影响校验。

---

## 4. 独立确定性随机流

- 天气拥有自己的 `XorShift32Random` 实例（`xorshift32-v1`，状态持久化在 `weather.rng={algorithm,state}`），**绝不**读取/消费/改变 `GameSession.random`（顾客/事件唯一 Session 流）。`Session.random` 只作为 v2→v3 迁移的种子混合输入被**只读**一次。
- 种子派生 `deriveWeatherSeed(...inputs)`：FNV-1a 折叠 + 最终混淆，非 0；对输入顺序/取值敏感，支持分钟/天等大安全整数；非法输入抛 `WEATHER_SEED_INPUT_INVALID`。
  - 新游戏：`deriveWeatherSeed(rules.rng.defaultSeed, balance.initialRandomSeed, startMinute)`（`WeatherBootstrap.createNewWeatherRuntime`）。
  - v2→v3 迁移：`deriveWeatherSeed(rules.rng.defaultSeed, savedMinute, savedSessionRngState)`（`GameSaveMigrations`）。
- 抽样语义（持久化契约，改动须升版本并留测试向量）：
  - 每个自然窗口固定两次 `nextUint32()`：**先 kind，后 duration**（即使 min==max 也消耗）。
  - kind：`roll = nextUint32() % totalWeight`；按 `sunny, cloudy, light_rain, heavy_rain, high_heat, snow` 顺序，首个 `roll < weight` 命中（余数继续减权重）。
  - duration：`minDurationMinutes + nextUint32() % (max - min + 1)`（闭区间）。
  - 季节取窗口**开始分钟**；跨季窗口不重抽、不截断。
- **恢复不重抽**：`WeatherRuntime.restoreFromSnapshot` 只校验并复制 `naturalWindow/rng/influences/current/forecast`，不调用 roll；恢复后与未中断 runtime 推进相同分钟数得到逐字段一致快照（已被单测/集成测试覆盖）。
- **推进**：`advanceTo(absMinute)` 快进等价于逐分钟：仅当到达/越过自然窗口 `endsAtMinute` 时才消费天气 RNG 生成下一窗口并 `windowSequence += 1`；到期影响清除；最后重算 `current/forecast`。不允许回退（`WEATHER_RUNTIME_TIME_REWIND`）。

---

## 5. 预报（forecast）语义：精确计划

- **提前量**：`rules.forecast.horizonMinutes = 2880`（2 个游戏日），自 `lastProcessedMinute` 起算。
- **精度**：**exact**（无随机误差/无“概率预报”）。预报 = 在**当前 RNG 状态**（克隆，不消费真实 RNG）和**已登记影响**下，未来自然窗口 + 影响边界切分出的生效窗口序列。
- **纳入规则**：从当前 `current.endsAtMinute` 起逐段列出未来生效段；只纳入 `start <= now + horizonMinutes` 的段（最后一段可越过 horizon 结束）；最多 `maxEntries = 64` 条，达到上限截断；段间严格首尾相接、无空洞；`entries[0].startsAtMinute === current.endsAtMinute`。若 horizon 小于当前段剩余（例如未来段都在 horizon 后才开始）则可为空数组；最多条数先到先截断。
- **与真实计划一致**：若之后没有新增/移除影响，预报里的每一段与运行时实际推进得到的 `current` 段完全一致（同一 `rollWeatherNaturalWindow`/同一边界算法）；测试验证了逐分钟推进与预报对齐、大步快进与逐分钟一致。
- **影响更新**：`applyInfluence/removeInfluence` 会立即重算 current/forecast；此前导出/展示的旧预报不保证继续成立（等价于“天气预警更新”）。
- **快照与校验**：forecast 存入 `weather.forecast`；恢复/校验时由 `(naturalWindow, rng, influences, rules, calendar)` 重算并要求逐字段相等；不一致（过期预报/篡改）→ `WEATHER_SNAPSHOT_INCONSISTENT`。运行时只读 `getWeatherForecast()` 返回 `{generatedAtMinute,horizonMinutes,horizonEndsAtMinute,accuracy:"exact",entries:[{kind,label,startsAtMinute,endsAtMinute}]}`。
- 注意：预报**不跨自然窗口合并同 kind**；当前段以自然窗口为上限。消费方要“下一次天气变化”时，取预报中首个 `kind !== 当前 kind` 的条目（文档化在 `WeatherTimeline.ts` 头注释）。

---

## 6. 合法影响（WeatherInfluence）与 010C 适配接口

**唯一写入口**：`WeatherRuntime.applyInfluence` / `removeInfluence` / `removeInfluencesBySource`。事件/任务适配器（010C）只能经此改变天气；不得在事件系统另存天气或直接改 `current`/自然窗口。**010A 未修改事件 validator/pack**；现有事件对天气无任何经营/视觉影响。

`WeatherInfluence`（持久化于 `weather.influences`，按 `influenceId` 升序）：

```ts
interface WeatherInfluence {
  influenceId: string;   // ^[a-z][a-z0-9_.:-]{2,79}$，全局唯一
  sourceId: string;      // ^[a-z][a-z0-9_.-]{2,63}$，事件实例/任务来源
  kind: WeatherKind;     // 任意已知天气（可与当季权重无关）
  startsAtMinute: number; // 0..MAX_SAFE_INTEGER
  endsAtMinute: number;   // > startsAtMinute；时长 <= 43200 (30d)；> lastProcessedMinute（未过期）
  priority: number;       // 整数 0..1_000_000
}
```

**解析规则（确定性、与插入顺序无关）**：

1. 在分钟 `t`，活动影响 = `startsAtMinute <= t < endsAtMinute`（左闭右开）。
2. 多个活动影响：**priority 大者胜**；同 priority → **`influenceId` 字典序小者胜**。自然窗口只作兜底，不参与 priority 比较（即使 priority=0 的合法影响也覆盖自然 kind）。
3. **生效窗口**：当前自然窗口 `[S,E)` 在“所有落在窗口内部的影响 start/end”处切分；包含 `t` 的段 = `current`（`startsAtMinute` 为段起点、`endsAtMinute` 为段终点）。`current` 始终位于自然窗口内；相邻段 kind 可相同（保留决策边界）。`naturalWindow` 不被改写，影响移除/到期后自然天气恢复。
4. 影响到期：`advanceTo` 到达 `endsAtMinute` 时自动移除（`endsAtMinute <= lastProcessedMinute` 视为过期；快照中不允许存在）；`removeInfluence` 立即移除并重算。
5. `applyInfluence`：先严格校验（非法 → `WeatherInfluenceValidationError`，含 `WEATHER_INFLUENCE_INVALID` / `WEATHER_INFLUENCE_EXPIRED`，不改状态）；同 `influenceId` 同字段 → 幂等 `"unchanged"`；同 ID 不同字段 → `WEATHER_INFLUENCE_CONFLICT`；超过 64 条 → `WEATHER_INFLUENCE_LIMIT`。未来开始的影响只影响预报（并把当前段在该开始边界截断），到点后生效。

**010C 适配器（已实现并测试，尚未接线事件 pack）**：`application/weather/WeatherInfluenceAdapter.ts`

- `EventWeatherEffect { eventInstanceId, effectIndex, kind, startsAtMinute, endsAtMinute, priority }`（010C 从活动事件定义投影；`startsAtMinute/endsAtMinute` 通常为事件 started/ends）。
- `createEventWeatherInfluence(effect)` → `influenceId = "weather_event:<eventInstanceId>:<effectIndex>"`、`sourceId = eventInstanceId`。
- `EventWeatherInfluenceAdapter.sync(activeEffects)`：把“全部活动事件天气效果”的完整投影幂等同步进 runtime：新增/变化→替换（先移除旧、再应用）、消失→移除、一致→unchanged；只管理 `weather_event:` 前缀自有影响，不触碰手工/其它来源；已到期 desired 自动跳过；重复 effectIndex/非法事件 ID 显式报错；恢复后无需重建适配器状态，再次 sync 幂等。
- 010C 接线建议：`GameBootstrap.update` 在 `worldEvents.advanceTo` 之后、`weather.advanceTo` 之前/之后均可（建议之后用 `getActiveEventViews()` + `getDefinition` 投影 weather 效果，再 `adapter.sync`）；事件 pack 新增 `weather_override` 白名单效果并把 `priority`（0..1e6）与 kind 校验进 `WorldEventValidator` 即可。`WeatherRuntime` 结构满足 `WeatherInfluencePort`。

---

## 7. 统一存档 schema v3（`weather` section）

`schemaVersion: 3`；根新增唯一 section `weather`（不加 010B 字段）。`GameSaveSnapshot` 的 `weather` 与 `WeatherRuntime.exportSnapshot()` 同形：

```json
{
  "schemaVersion": 1,
  "lastProcessedMinute": 1380,
  "windowSequence": 4,
  "current": { "kind": "light_rain", "startsAtMinute": 1360, "endsAtMinute": 1420 },
  "naturalWindow": { "kind": "cloudy", "startsAtMinute": 1320, "endsAtMinute": 1500 },
  "rng": { "algorithm": "xorshift32-v1", "state": 2938475611 },
  "influences": [
    { "influenceId": "weather_event:world_event_000003:0", "sourceId": "world_event_000003",
      "kind": "light_rain", "startsAtMinute": 1360, "endsAtMinute": 1420, "priority": 50 }
  ],
  "forecast": [
    { "kind": "light_rain", "startsAtMinute": 1420, "endsAtMinute": 1500 },
    { "kind": "sunny", "startsAtMinute": 1500, "endsAtMinute": 1780 }
  ]
}
```

| 字段 | 含义 |
|---|---|
| `lastProcessedMinute` | 天气已推进到的绝对游戏分钟；统一存档校验要求等于 `session.clock` 分钟（跨域对齐） |
| `windowSequence` | 自天气流起点已生成的自然窗口数（≥1）；诊断/测试，不参与随机 |
| `current` | 当前**生效**窗口（自然 ∩ 影响边界切分；含 `lastProcessedMinute`；位于 natural 内） |
| `naturalWindow` | 当前**自然基线**窗口（含 `lastProcessedMinute`；kind 在该窗口开始季节权重 >0；时长在规则范围） |
| `rng` | 独立天气 RNG 状态：`algorithm=xorshift32-v1`，`state ∈ 1..4294967295`（当前自然窗口已抽取完毕后的状态） |
| `influences` | 未过期合法影响，`influenceId` 升序且唯一；全部 `endsAtMinute > lastProcessedMinute` |
| `forecast` | 确定性精确预报；`entries[0].startsAtMinute === current.endsAtMinute`；连续；条数 ≤ `rules.forecast.maxEntries` |

**严格校验（`validateWeatherRuntimeSnapshot`，抛 `WeatherSnapshotValidationError`）**：精确键集合（未知字段拒绝）、整数/范围、kind 白名单、自然窗口时长范围与开始季节权重、current 包含 `lastProcessedMinute` 且位于 natural 内、RNG 算法/状态、影响 ID/排序/唯一/未过期/时长/优先级/数量、forecast 形状/连续/上限；最后用 `(naturalWindow,rng,influences,rules,calendar)` **重算 current 与 forecast 并要求逐字段相等**（`WEATHER_SNAPSHOT_INCONSISTENT`）。统一存档层将天气 stage 失败映射为 `INVALID_SAVE_SECTION at $.weather`（原错误细节保留在 message），并把 `weather.lastProcessedMinute` 加入跨域分钟对齐检查（`SAVE_CROSS_DOMAIN_INCONSISTENT`）。`assertSectionRoundTrips` 同样覆盖 weather（快照↔恢复后导出逐字段相等）。

**校验通过后错误语义**：未知/错误字段、范围、stale current/forecast、过期影响、坏 RNG、季节权重不符 → 拒绝；不静默丢弃或纠正。

### 7.1 迁移表

| 输入版本 | 处理 | 结果 | 事件/过去天气 |
|---|---|---|---|
| v1（V0.2 Alpha，无 `worldEvents`/`weather`） | `migrateGameSaveV1ToV2`（既有，输出 v2）→ `migrateGameSaveV2ToV3`；`migrateGameSaveV1ToV3` 串联 | v3：新增空 `worldEvents`（`lastProcessedMinute=存档分钟`）+ 在存档分钟引导的 `weather` | 事件不重放/不抽；不追溯过去天气 |
| v2（TASK-009C，有 `worldEvents` 无 `weather`） | `migrateGameSaveV2ToV3(raw, weatherRulesRaw?)` | v3：仅加 `weather`；`worldEvents` 与其它 section 逐字段原样保留 | 不重抽事件；天气仅在 `savedMinute` 引导（`windowSequence=1`） |
| v3（当前） | 无需迁移 | 严格校验 | — |
| 其它（旧 Alpha `state/rngState/gameVersion`、v4+、缺版本） | 不支持，显式拒绝 | `UNSUPPORTED_SAVE_SCHEMA_VERSION` / `INVALID_SAVE_ROOT` | 不猜测 |

- **v2→v3 引导**：`savedMinute = legacyAbsMinute(raw.session.clock.time)`；日历取旧档 `session.config.calendar`（损坏则回退内置默认，随后 session/跨域校验拒绝）；`seed = deriveWeatherSeed(rules.rng.defaultSeed, savedMinute, oldSession.random.state)`；`WeatherRuntime.createNew({rules, seasonAt, startMinute: savedMinute, initialSeed: seed})` → 首个自然窗口 `[savedMinute, savedMinute+duration)`；不循环 0..savedMinute，不消费/改写 `session.random`（`session` 原样保留）、不改 `worldEvents`。
- **确定性/可重复/幂等**：相同输入 + 相同规则 → 逐字段相同；`migrateGameSaveV2ToV3` 对 v3 输入浅拷贝；`migrateGameSaveV1ToV3` 对 v3/v2 输入幂等（v2 只做 v2→v3）。
- **v1 fixture**：`tests/fixtures/save/v02-alpha-save.json` 原件保持 v1 不修改；加载时内存升级到 v3；再保存写 v3（单向，旧程序不能读 v3）。
- **导入根校验**：v1/v2 分支先按各自精确根字段校验（未知根字段拒绝，尤其 v2 不得偷带 `weather`），迁移后按 v3 完整根再校验。
- **规则必须与运行时一致**：`validateGameSaveSnapshot(raw, config, weatherRulesRaw?)`、`GameRuntime.restoreFromSave(..., weatherRulesRaw?)`、`createRestoredSaveComponents(..., weatherRulesRaw?)`、`SaveSlotStoreOptions.weatherRulesRaw`、`GameRuntime.getOrLoad(..., weatherRulesInput?)` 均线程化同一份 rules raw；缺省使用内置镜像（≡ 资源）。自定义规则生成的存档用内置规则校验/恢复会明确失败（`INVALID_SAVE_SECTION`），不会静默错读。

---

## 8. 运行时接入（GameRuntime / GameBootstrap）

- `GameRuntime` 持有 `public readonly weather: WeatherRuntime`（同一 `GameSession`/配置/导航/事件/顾客同生命周期）；`buildNewRuntime` 在 `initialAbs` 创建天气（独立种子）；`restoreFromSave` 经 `createRestoredSaveComponents` 严格恢复天气后才构造运行时并做整快照 invariant 复验。
- **签名**：`getOrLoad(source, eventPackInput?, weatherRulesInput?)`；`createNewFromConfig(config, eventPackRaw?, weatherRulesRaw?)`；`restoreFromSave(raw, config, eventPackRaw?, weatherRulesRaw?)`。既有调用不传规则时使用内置镜像（≡ 资源）。
- **只读查询 API（010B/010C）**：`runtime.getWeatherSnapshot(): WeatherRuntimeSnapshot`、`runtime.getCurrentWeather(): CurrentWeatherView`（`{atMinute,kind,label,startsAtMinute,endsAtMinute,remainingMinutes,naturalKind,source:"natural"|"influence",influenceId}`）、`runtime.getWeatherForecast(): WeatherForecastView`；另可直接用 `runtime.weather`（`getNaturalWindow/getInfluences/getKindLabel/getLastProcessedMinute` 等）。查询返回副本，不消费 RNG、不改状态。
- **GameBootstrap**：资源加载阶段 `loadCocosWorldEventPack()` + `loadCocosWeatherRules()`（已有 runtime/场景切换时补读，供新建/读档/存档校验共用）；`SaveSlotStore(..., { weatherRulesRaw })`；`startNewGame`/`continueSavedGame` 传入 rules raw。
- **推进顺序**：`session.advanceRealTime` → `worldEvents.advanceTo` → **`weather.advanceTo(absMinute)`** → `customerSimulation.advanceTo` → consultation/employee/checkout/finance。暂停分支（`session.isPaused()`）在此前 `return`，因此手动/后台/弹窗/存档菜单/切场景暂停**不推进天气**；`advanceTo` 只按绝对分钟对齐，不做离线追赶（由 Session/驱动层控制）。
- **自动/手动保存**：`captureGameSaveSections` 已含 `weather`；60 分钟自动保存/操作保存/手动保存全部自动包含；读档/重启恢复同一 weather/forecast/RNG/influences，不重抽；场景切换不重置（runtime 单例复用，见 `WeatherLoaderIntegration.test.ts`）。
- **未改顾客/经济行为**：010A 天气不注入顾客需求/生成/价格，也不改任何订单/账本/收银逻辑；原 329 基线测试全部保持绿（新增后共 79 文件/477 项（含并发 teammate 同期新增），见 §10）。010C 才接经营倍率（读 `getCurrentWeather().kind`）。

---

## 9. TUNING（默认规则，可调但需遵守 §3 兼容性）

| 项 | 值 |
|---|---|
| 季权重（sunny/cloudy/light_rain/heavy_rain/high_heat/snow） | 春 40/28/22/10/0/0；夏 30/16/20/16/18/0；秋 38/26/18/10/8/0；冬 28/30/8/4/0/30（各季合计 100） |
| 时长（分钟） | sunny 240–540；cloudy 180–480；light_rain 120–300；heavy_rain 60–180；high_heat 300–600；snow 180–480 |
| 独立 RNG | `xorshift32-v1`；`defaultSeed=20261224`；新游戏种子 `(defaultSeed, initialRandomSeed, startMinute)`；迁移种子 `(defaultSeed, savedMinute, oldSessionRngState)` |
| 预报 | horizon 2880 分钟（2 日）；maxEntries 64；精确 |
| 影响上限 | 每项时长 ≤ 43200 分钟（30 日）；priority 0..1,000,000；最多 64 条；`influenceId` ≤ 80 字符、`sourceId` ≤ 64 字符 |
| 自然窗口时长硬上限 | 10080 分钟（7 日）；forecast horizon 上限 10080；maxEntries 硬上限 200 |

季节设计意图：春温和多晴、无高温/雪；夏高温+暴雨概率最高；秋“秋老虎”高温 8 点；冬多雪（雪只在冬季出现）；`high_heat` 在夏/秋可达，`snow` 仅冬可达。全部为 TUNING，非平衡承诺。

---

## 10. 测试与验证结果（2026-12-24，本机实测）

**运行环境说明**：本会话 `npm`/`npx` 不在 PATH；使用 bundled Node 24.22.3 运行 `tsc` 成功，但直接用它跑 vitest 会因 rollup 原生模块代码签名 Team ID 不匹配 `ERR_DLOPEN_FAILED`；因此 vitest 用 Harness 自带 Electron 的 Node（`ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" node_modules/vitest/vitest.mjs run --config vitest.config.ts`）。这只是本机工具链差异，不改产品代码/依赖。

| 命令 | 结果 |
|---|---|
| `node node_modules/typescript/bin/tsc -p tsconfig.core.json --noEmit` | **exit 0** |
| `node node_modules/vitest/vitest.mjs run --config vitest.config.ts`（全量） | **79 文件 / 477 项全部通过**，耗时 ~6.5s |
| `node node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/weather tests/integration/weather` | **10 文件 / 94 项通过** |
| `node node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/config/contentFiles.test.ts`（`validate:content`） | **3 项通过** |
| 变更前基线 | 63 文件 / 329 项通过（含当时已并入的 4 项 010B environment 测试） |

新增测试文件与数量（94 项）：

- `tests/unit/weather/WeatherRulesValidator.test.ts`（9）：真实资源 ≡ 内置镜像、六 kinds/标签/权重、深拷贝、未知/缺失字段、rng/forecast、kind/季节权重边界、不可达 kind、错误码定位。
- `tests/unit/weather/WeatherRandom.test.ts`（13）：种子派生确定/非零/顺序相关、权重区间边界（四季含 0 权重/取模回绕/uint32 上限）、时长闭区间、两步抽样、跨季不重抽、28 日季节解析/自定义日历、非法日历、固定种子经验分布、500 连续窗口范围。
- `tests/unit/weather/WeatherTimeline.test.ts`（14）：priority/字典序 tie-break、左闭右开、当前段受 natural/影响边界截断、同 kind 边界保留、多影响交错、预报连续/首段/horizon/空/截断/包含影响、克隆 RNG 不消费。
- `tests/unit/weather/WeatherRuntime.test.ts`（18）：创建两抽、确定性/种子敏感、窗口内不抽 RNG/跨边界+1、大步=逐分钟、回退/非法报错、跨季、副本只读、影响覆盖/到期/未来影响/优先级/幂等/冲突/64 上限/来源移除/非法输入、恢复不重抽与继续推进一致、损坏快照拒绝。
- `tests/unit/weather/WeatherSnapshotValidator.test.ts`（10）：合法（含影响）通过+深拷贝；根/字段/版本/序号；natural 时长/季节权重/包含；current 篡改不一致；RNG 非法；forecast 篡改/首段/断裂/上限/未知字段；影响未排序/重复/过期/坏 ID/超长/64 上限；stale 派生状态拒绝。
- `tests/unit/weather/WeatherInfluenceAdapter.test.ts`（9）：ID 确定性、sync 应用/幂等/乱序无关、事件结束回退且保留非事件影响、变化替换、跨事件 priority、到期跳过、重复/非法字段、只管理 `weather_event:` 前缀、恢复后幂等。
- `tests/unit/weather/WeatherAssets.test.ts`（3）：目录/文件 `.meta` 全覆盖、新 meta 17 个（4 目录 + 12 TS + 1 JSON）与同 importer 模板同键集/合法 v4 UUID/全 assets 唯一、资源 ≡ 镜像且不进 configs/manifest。
- `tests/integration/weather/WeatherRuntimeIntegration.test.ts`（8）：GameRuntime 创建/查询/快照一致；推进 900 分钟→v3 保存→校验→恢复→继续 700 分钟与未中断一致；天气与 Session RNG 互不影响；影响持久化/到期；暂停冻结；GameBootstrap 顺序源码断言；自定义规则贯穿 create→validate→restore→SaveSlotStore；配置日历跨季。
- `tests/integration/weather/WeatherSaveMigration.test.ts`（8）：v2→v3 加法/不重抽/入参不变/保留事件、确定性/幂等/坏版本、种子依赖分钟+Session RNG 状态（只读）、经统一校验恢复并继续推进、自定义规则、坏 v2 时间/偷带 weather/篡改预报拒绝；v1 fixture v1→v2→v3 串联=直接、原件保持 v1、幂等、可恢复继续推进。
- `tests/integration/weather/WeatherLoaderIntegration.test.ts`（2）：`getOrLoad` 注入 weather 规则 loader，非法规则 fail-fast（不建 runtime）；合法 loader 只调用一次、场景切换复用同一 runtime/天气状态不重置、不重读配置/资源。

更新既有测试（+7 项净增）：`tests/unit/save/GameSaveMigrations.test.ts`（3→9，v2→v3/v1→v3 单元）、`GameSaveSnapshotValidator.test.ts`（5→6，v1/v2→v3、weather 缺段/跨域对齐、schema 4 拒绝）、`SaveSlotStore.test.ts`（future schema 3→4）、`V02AlphaSaveFixture.test.ts`（v3、579 分钟天气引导断言）、`WorldEventRuntime.test.ts`（v3）、`tests/fixtures/save/SaveRuntimeFixture.ts`（驱动顺序加入 `weather.advanceTo`）。

**未运行**：Creator GUI/CLI、H5/微信预览、真机、截屏、`npm run` 脚本本身（PATH 无 npm；等价命令如上）。

---

## 11. 未验证 / H5 待补 / 风险

- **H5 / Creator 未验证**：桌面锁屏，未运行 Creator GUI、CLI 构建、H5 预览或微信真机。天气规则资源与 `.meta` 为**手写**（从事件 JSON/目录/TS meta 模板复制，fresh UUID，17 个），未经过 Creator 3.8.8 导入验证；`loadCocosWeatherRules("weather/weather_rules")` 的 resources bundle 加载、重试与回退只在 Node 侧通过组合根/loader 接口验证，未在真实 resources bundle 运行。解锁后需：Creator 导入/重新扫描 → 确认 `weather/weather_rules` 被识别、无 meta 冲突 → H5 控制台确认无 `[Weather] 无法加载` 警告 → 旧 v1/v2 档与新建/继续/自动保存/刷新恢复实测。
- **010B 未接线**：`presentation/environment/` 的 010B 表现（`EnvironmentWeatherKind` 六值与本系统一致）尚未消费天气；本次未改任何 presentation。010B/root 需在 `GameBootstrap` 给 `EnvironmentVisualView` 传入 `runtime.getCurrentWeather().kind`（或 `getWeatherForecast`）并刷新；`ClockDebugView` 可显示 `getCurrentWeather().label`/剩余分钟。本任务只保证只读 API 与逐分钟权威状态。
- **010C 未接线**：事件 pack 尚不能表达天气效果（`WorldEventEffectType` 未加）；经营倍率/顾客生成/供应商等未读取天气。010C 需加 `weather_override` 白名单效果 + `WorldEventValidator` 校验、用 `EventWeatherInfluenceAdapter.sync` 投影活动事件效果、用 `getCurrentWeather().kind` 接经营规则（并新增对应 `.meta`/契约文档）。当前 010A 对经济/顾客行为零影响。
- **规则内容变更会使旧 v3 存档失效**：forecast 重算与当前规则强绑定（§3/§7.1）；变更 `weather_rules.json` 的权重/时长/horizon/种子需要天气规则迁移或保留旧规则；仅改 label 安全。建议 010C 前冻结规则或加 `rulesVersion` 迁移。
- **旧 v2→v3 的天气起点**：旧档只在存档分钟获得新天气流（`windowSequence=1`），没有历史天气，也不会追溯回放；`lastProcessedMinute=存档分钟`。若用户在同一 v2 档同一分钟/同一 Session RNG 状态重复迁移，结果相同（确定）。
- **规则与运行时不匹配**：所有入口需传同一份 `weatherRulesRaw`；`GameBootstrap`/`SaveSlotStore` 已线程化。外部调用 `validateGameSaveSnapshot(raw, config)` 不传规则时按内置镜像校验；自定义规则存档会被拒绝（显式，不静默）。`SaveSlotStore` 构造新增可选 `weatherRulesRaw`，旧调用兼容。
- **`windowSequence` 仅诊断**：未保留历史窗口，因此无法从 RNG 状态反推其是否被篡改；不影响天气正确性（current/forecast/自然窗口/季节/时长均已校验）。
- **RNG 状态不透明**：自然窗口本身的 kind 无法仅从持久化 RNG 状态证明由上一状态滚出；严格校验覆盖季节权重可达性、时长范围、current/forecast 与 RNG 后续序列一致（保存前/恢复后自洽）。这是与 Session RNG 同样的存档信任模型。
- **H5 画面观感**：天气视觉（010B）不在本任务范围，H5 截图/帧率/可读性未验证。
- **提交**：按指示未 `git add/commit/push`；工作区还含其他 teammate 的 presentation/art/settings 变更，root 统一挑选提交。

## 12. 建议下一步

1. 解锁后由 root/010B 接线 `runtime.getCurrentWeather()/getCurrentWeather().kind` 到 `EnvironmentVisualView`，H5 验收（视觉、旧档、暂停、自动保存、切场景、刷新恢复），回填本任务 H5 证据与 DATA_SCHEMA 末节。
2. 010C：事件 pack 增加合法天气效果 + `EventWeatherInfluenceAdapter.sync` 接线 + 顾客/经营读取天气倍率（由架构师另行授权/规格）。
3. 冻结或版本化 `weather_rules.json`（如未来要调 TUNING，先设计规则版本迁移）。


## H5 / Creator 实机补证（2026-12-24 19:30 解锁后）

- Creator 3.8.8 正常启动项目并导入天气规则与手写 metas；`127.0.0.1:7456` Preview 可运行，运行时从资源读取天气规则；`runtime.getCurrentWeather()/getWeatherForecast()` 正常。
- 连续运行并自然推进到冬季 dayIndex84（85 游戏日）：当前 `cloudy`，`remainingMinutes 170`，预报 `light_rain → snow → cloudy`；无运行时错误导致中断。六种天气均被权威读取并驱动 010B 环境视觉；证据见 `docs/evidence/TASK-010B/h5/` 11 张 1280×720 实图和 `h5/info.json`。
- **仍未完成**：H5 手动存档→刷新→继续的 v3 往返、旧 v1/v2 H5 夹具迁移、暂停/后台冻结的页面级专项；Node 自动化（10 文件 94 项 + 010C 扩展）覆盖；不宣称 H5 全部通过。


**补充（19:33）**：H5 实测冬季 day84 自然 snow → `autoSaveIfSafe(true)`（SaveSlotStore v3 快照含 weather）→ `Page.reload` → 继续游戏 → snow 天气/窗口/预报继续且时间正常推进；证据 `docs/evidence/TASK-010B/h5/save-reload-continue-log.txt` + 13 号截图。H5 存档恢复已实测（UI 手动保存按钮、旧 v1/v2 H5 迁移、微信真机未测）。
