# TASK-010A 证据索引（世界天气系统）

- 日期：2026-12-24；基线 HEAD `e4e6ba69`；本任务未 git commit（root 统一提交）。
- 任务记录：[docs/tasks/TASK-010A.md](../../tasks/TASK-010A.md)
- **H5 / Creator / 真机：未验证**（macOS 桌面锁屏；未运行 Creator GUI/CLI、默认 Chrome、H5 预览或微信真机；无截图）。本文只记录实际跑过的 Node/vitest/tsc 结果。

## 1. 自动化检查（本机实测）

环境：本会话 `npm`/`npx` 不在 PATH。`tsc` 用 bundled Node 24.22.3；vitest 用 Harness 自带 Electron 的 Node（`ELECTRON_RUN_AS_NODE=1`），因为直接用 bundled Node 加载 `@rollup/rollup-darwin-arm64` 会因代码签名 Team ID 不匹配报 `ERR_DLOPEN_FAILED`（本机工具链问题，未改依赖/产品代码）。

```bash
cd /Users/a1-6/aiworkplace/downtown_shop

# 类型检查（exit 0）
/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node \
  node_modules/typescript/bin/tsc -p tsconfig.core.json --noEmit
# → exit 0（无输出）

# 全量测试：79 文件 / 477 项通过（约 6.5s）
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  node_modules/vitest/vitest.mjs run --config vitest.config.ts
# → Test Files 79 passed (79) / Tests 477 passed (477)

# 天气专项：10 文件 / 94 项通过
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/weather tests/integration/weather
# → Test Files 10 passed (10) / Tests 94 passed (94)

# 内容校验（等价 validate:content）：3 项通过
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/config/contentFiles.test.ts
# → Test Files 1 passed (1) / Tests 3 passed (3)
```

基线（本轮改代码前实测）：63 文件 / 329 项通过（含当时已并入的 4 项 010B environment 测试）。本轮新增天气测试 10 文件 / 94 项，更新既有 save/event 测试净增 7 项；全量 477 项中还包含并发 teammate 的 009F/010B 新增测试。最终全量数字以最后一次复跑为准。

## 2. 本轮新增/修改文件（TASK-010A 范围）

### 新增（domain / application / infrastructure / 资源 / 测试）

- `assets/scripts/domain/weather/`（7 TS + `.meta`，目录 `.meta`）：
  `WeatherTypes.ts`、`WeatherRulesValidator.ts`、`WeatherSeason.ts`、`WeatherRandom.ts`、`WeatherTimeline.ts`、`WeatherInfluence.ts`、`WeatherSnapshotValidator.ts`
- `assets/scripts/application/weather/`（4 TS + `.meta`，目录 `.meta`）：
  `DefaultWeatherRules.ts`、`WeatherRuntime.ts`、`WeatherBootstrap.ts`、`WeatherInfluenceAdapter.ts`
- `assets/scripts/infrastructure/weather/`（1 TS + `.meta`，目录 `.meta`）：`CocosWeatherRulesSource.ts`
- `assets/resources/weather/weather_rules.json` + `.meta`；`assets/resources/weather.meta`
- `tests/unit/weather/`：`WeatherRulesValidator.test.ts`(9)、`WeatherRandom.test.ts`(13)、`WeatherTimeline.test.ts`(14)、`WeatherRuntime.test.ts`(18)、`WeatherSnapshotValidator.test.ts`(10)、`WeatherInfluenceAdapter.test.ts`(9)、`WeatherAssets.test.ts`(3)
- `tests/integration/weather/`：`WeatherRuntimeIntegration.test.ts`(8)、`WeatherSaveMigration.test.ts`(8)、`WeatherLoaderIntegration.test.ts`(2)
- `docs/tasks/TASK-010A.md`、`docs/evidence/TASK-010A/README.md`（本文）

### 修改（仅天气/存档集成相关）

- `assets/scripts/application/save/GameSaveSnapshot.ts`（schemaVersion 3、`weather` section 类型、v2 常量）
- `assets/scripts/application/save/GameSaveMigrations.ts`（v1→v2 保持；新增 v2→v3、v1→v3）
- `assets/scripts/application/save/GameSaveSnapshotValidator.ts`（v1/v2 根校验、v2→v3 分支、weather 恢复/round-trip/跨域对齐）
- `assets/scripts/application/save/GameSaveService.ts`（capture/restore weather、rules raw 线程）
- `assets/scripts/infrastructure/storage/SaveSlotStore.ts`（`SaveSlotStoreOptions.weatherRulesRaw`）
- `assets/scripts/bootstrap/GameRuntime.ts`（weather 持有、创建/恢复、查询 API、rules 参数）
- `assets/scripts/bootstrap/GameBootstrap.ts`（loadCocosWeatherRules、update 顺序、rules 传给新建/读档/SaveSlotStore）
- `tests/fixtures/save/SaveRuntimeFixture.ts`（驱动顺序加 `weather.advanceTo`）
- `tests/integration/save/V02AlphaSaveFixture.test.ts`、`tests/integration/events/WorldEventRuntime.test.ts`、`tests/unit/save/GameSaveMigrations.test.ts`、`tests/unit/save/GameSaveSnapshotValidator.test.ts`、`tests/unit/save/SaveSlotStore.test.ts`（旧 v2 断言→v3；v1/v2 迁移与跨域用例）

### 新增 `.meta`（17 个，手写；未经过 Creator 导入）

4 个 weather 目录（`domain/weather`、`application/weather`、`infrastructure/weather`、`resources/weather`）+ 12 个 TS + 1 个资源 JSON。`WeatherAssets.test.ts` 验证：与同 importer 既有健康模板同键集（TS ver 4.0.24/typescript；目录 1.2.0/directory；JSON 2.0.1/json）、合法 v4 UUID、全 `assets/**` 无重复 UUID。**未验证** Creator 3.8.8 实际导入/重新扫描；解锁后需在 Creator 里确认无 meta 冲突、`weather/weather_rules` 可作为 JsonAsset 加载。

## 3. 关键实测点（测试断言摘要）

- **RNG 独立性**：天气推进 2000 分钟不改变 `session.random`；先消耗 Session RNG（`worldEvents.advanceTo`+`customerSimulation.advanceTo`）再推进天气，与只推进天气的另一局得到完全相同 weather 快照（`WeatherRuntimeIntegration.test.ts`）。
- **确定性/不重抽**：同种子/起点快照相等；`advanceTo(5000)` 大步与逐分钟一致；存档→校验→恢复后 weather 逐字段相等；恢复后与未中断 runtime 再推进 700 分钟，weather/worldEvents/session.random 全部一致。
- **窗口边界**：每个自然窗口 2 次 `nextUint32`（kind→duration）；窗口内推进 RNG 不变；跨边界 `windowSequence+1`，下一窗口与手工独立复算一致。
- **季节**：默认日历下春→夏跨季窗口用开始分钟季节；0 权重类型（春雪/春高温/夏雪/冬高温）抽不到；固定种子 4000 抽样频率与权重误差 <3.5%，零权重计数为 0；500 连续自然窗口全部在时长区间/季节可达。
- **预报**：精确、首段接当前段、连续、horizon 2880（最后一段可越过）、`maxEntries` 截断、空预报仅当 horizon 小于当前剩余；克隆 RNG 推演（调用 `getForecast` 后 runtime 快照/rng 不变）；含未来影响；与运行时实际推进结果一致。
- **影响**：priority 大者胜、同 priority 字典序小者胜（与插入顺序无关）、左闭右开、未来影响边界截断当前段、到期自动回退自然天气、幂等/冲突/64 上限/过期拒绝、按 source 清理、只管理 `weather_event:` 前缀。
- **存档**：v3 快照严格校验（未知字段、季节/时长、RNG、influence 排序/过期、forecast 重算一致、current 重算一致、跨域分钟对齐）；`V02AlphaSaveFixture` 原始 v1 保持 v1 并升级到 v3（天气 579 分钟引导）；v2→v3 保留 worldEvents（含活动事件）与全部旧 section；v1 原件文件未被改动；v1/v2 迁移确定性/可重复/幂等；自定义规则贯穿 `createNewFromConfig→validate→restore→SaveSlotStore`，内置规则拒绝自定义规则快照。
- **暂停**：手动暂停后 `advanceRealTime` 返回 `elapsedGameMinutes=0`，快照/天气不变；恢复后按绝对分钟继续（`GameBootstrap` 暂停分支在 `weather.advanceTo` 之前 return，源码顺序断言）。
- **场景切换**：`GameRuntime.getOrLoad` 第二次调用复用同一 runtime，不重读配置/事件/天气规则 loader，weather 快照不重置。
- **旧行为**：原 329 基线测试（顾客/经济/事件/存档）全部保持绿；010A 未改顾客/经济倍率。

## 4. 未验证 / 待回填（H5 + Creator）

- Creator 3.8.8 重新导入 `assets/resources/weather/weather_rules.json` 与 17 个手写 `.meta`；确认 meta 不冲突、JSON 资源成为可用 `JsonAsset`。
- H5 预览/微信真机：resources bundle 加载 `weather/weather_rules` 成功（无 `[Weather] 无法加载…` 回退日志）；新建游戏→推进跨窗口/跨季→存档→刷新继续/读档→天气/预报不重抽；暂停（存档菜单/弹窗/后台）不推进；v1/v2 旧档迁移后继续；自动保存快照包含 weather。
- 010B 画面：`EnvironmentVisualView` 消费 `runtime.getCurrentWeather().kind`（及 `label`/`getWeatherForecast()`）的实际视觉、粒子、可读性；本次未改 presentation，H5 截图/帧率/观感均未验证。
- 010C 经营联动与事件 pack 天气效果接线：未实现、未验证（见任务文档 §11–12）。
- 本任务不声称 H5/真机/最终验收通过；状态 **NEEDS_REVIEW**。


## H5 / Creator 实机补证（2026-12-24 解锁后）

- Creator 3.8.8 已正常打开项目并导入 `weather_rules.json`/手写 metas（`importer:"*"` 0）；H5 Preview `127.0.0.1:7456` 可运行，`GameBootstrap` 运行时从 resources 读取天气规则（未出现 weather 规则回退/错误）；`GameRuntime.weather` 查询在页面正常返回 `getCurrentWeather()/getWeatherForecast()`。
- 实机推进证据：`docs/evidence/TASK-010B/h5/` 的 11 张 1280×720 截图来自同一 H5 会话；`h5/info.json` 记录冬季 dayIndex84 10:01 当前 `weather:{kind:"cloudy",label:"多云",remainingMinutes:170,source:"natural"}`，预报 `light_rain → snow → cloudy`（generatedAt 121561）；运行时自然推进 85 天无异常。
- 天气种类视觉：sunny/cloudy/light_rain/heavy_rain/high_heat/snow 均在 H5 被权威读取并驱动环境（详见 TASK-010B evidence §5）。
- **仍未 H5 验证**：手动存档→刷新/读档的 v3 往返、旧 v1/v2 真机夹具迁移、暂停/后台冻结的页面级专项；Node 自动化（10 文件 94 项 + 010C 扩展）已覆盖。后续补测前不称 H5 全部通过。
