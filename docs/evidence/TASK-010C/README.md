# TASK-010C 证据索引（天气/季节经营联动 + 事件合法影响天气 + TUNING）

- 日期：2026-12-24；基线 HEAD `e4e6ba69` + 工作区 009F/010A/010B 改动；未 git commit（root 统一提交）。
- 任务记录：[docs/tasks/TASK-010C.md](../../tasks/TASK-010C.md)
- **H5 / Creator / 真机：未验证**（桌面锁屏；无截图）。仅记录实际运行的 Node/vitest/tsc 结果与代码断言。

## 1. 自动化检查（本机实测）

环境同 010A：`npm`/`npx` 不在 PATH；`tsc` 用 bundled Node；vitest 用 Harness 自带 Electron 的 Node（`ELECTRON_RUN_AS_NODE=1`，bundled Node 直接跑 rollup 原生模块会 `ERR_DLOPEN_FAILED`，本机签名问题，未改依赖）。

```bash
cd /Users/a1-6/aiworkplace/downtown_shop

# 类型检查（exit 0）
/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node \
  node_modules/typescript/bin/tsc -p tsconfig.core.json --noEmit

# 全量：83 文件 / 506 项；505 通过 + 1 项无关失败（initialization 文档哈希，root 正改 ARCHITECTURE/ROADMAP）
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  node_modules/vitest/vitest.mjs run --config vitest.config.ts

# 010C 新测试：3 文件 24 项全绿
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  node_modules/vitest/vitest.mjs run --config vitest.config.ts \
  tests/unit/weather/WeatherBusinessRules.test.ts \
  tests/unit/weather/WeatherSeasonCustomerDemandPolicy.test.ts \
  tests/integration/weather/WeatherEventLinkage.test.ts

# 天气专项（010A+010C）：13 文件 / 119 项全绿
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/weather tests/integration/weather

# validate:content 等价：3 项通过
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/config/contentFiles.test.ts
```

> 全量中的唯一失败为 `tests/unit/initialization.test.ts` 对 `docs/ARCHITECTURE.md` / `docs/ROADMAP.md` 的哈希断言：root 当时正在同步更新这两个文档（mtime 约 01:15），与 010C 代码/测试无关，也不在 010C 写作用域。root 更新哈希/文档后应恢复全绿。

## 2. 新增/修改文件（TASK-010C 范围）

新增：
- `assets/scripts/domain/weather/WeatherBusinessRules.ts`（+`.meta`）
- `assets/scripts/application/weather/DefaultWeatherBusinessRules.ts`（+`.meta`）
- `assets/scripts/application/weather/WeatherSeasonCustomerDemandPolicy.ts`（+`.meta`）
- `assets/resources/weather/weather_business_rules.json`（+`.meta`）
- `tests/unit/weather/WeatherBusinessRules.test.ts`(9)、`WeatherSeasonCustomerDemandPolicy.test.ts`(8)
- `tests/integration/weather/WeatherEventLinkage.test.ts`(7)
- `docs/tasks/TASK-010C.md`、`docs/evidence/TASK-010C/README.md`

修改：
- `assets/scripts/domain/events/WorldEventTypes.ts`（`weather_override` 白名单 + `WorldEventWeatherEffectProjection`）
- `assets/scripts/domain/events/WorldEventValidator.ts`（weather_override 目标/优先级校验）
- `assets/scripts/application/events/WorldEventRuntime.ts`（`getActiveWeatherEffects()`）
- `assets/scripts/application/save/GameSaveService.ts`（恢复时注入天气/季节策略，`weatherBusinessRules`）
- `assets/scripts/infrastructure/weather/CocosWeatherRulesSource.ts`（`loadCocosWeatherBusinessRules`）
- `assets/scripts/bootstrap/GameRuntime.ts`（TUNING 线程化、`weatherBusinessRules`、`syncEventWeatherInfluences`、新局/恢复对账）
- `assets/scripts/bootstrap/GameBootstrap.ts`（**保留全部 010B environment 接线**；新增经营 TUNING loader/传递、update 中 sync）
- 测试更新：`tests/integration/weather/WeatherLoaderIntegration.test.ts`、`WeatherRuntimeIntegration.test.ts`、`tests/integration/events/WorldEventRuntime.test.ts`、`tests/unit/events/WorldEventValidator.test.ts`、`tests/unit/weather/WeatherAssets.test.ts`、`tests/fixtures/save/SaveRuntimeFixture.ts`

**未改**：`presentation/**`、`domain/customer/**`、`WeatherRuntime.ts`、存档 schema/迁移/validator、事件默认三示例 `world_events.json`、`tools/event-studio/**`、settings/library、其他任务文档。

## 3. 关键实测断言摘要

- **TUNING 规则**：资源 ≡ 内置镜像；六 kinds/四季/已注册类别精确校验；未知字段/天气/季节/类别、bps 越界（0/99/50001/小数/字符串/NaN）全部拒绝；缺配置类别 fail-fast；`weather_business_rules.json` 不进 manifest/指纹/快照。
- **TUNING 值**：高温→冷饮 12500；小雨客流 9300；暴雨 7500（<9300）；降雪客流 8000 + food 12000 + drinks 9000；夏冷饮 11000；冬热食 11200；晴 10400/冷饮 10400；多云 9900；秋零食 10300。
- **组合公式**：事件→天气→季节各一次，逐步 round；`13000×12500×11000→17875`；`15000×9700→14550`；`assess` 仅事件层（不把类别倍率再乘一次）；价格接受/原型权重仅事件层。
- **真实 `CustomerStoreSimulation`**：固定种子（7/19/20261224）、900 分钟、spawn 2000bps：晴 > 小雨 > 暴雨，暴雨 < 晴×0.9；同种子确定性。GameRuntime 的真实 `customerSimulation.policy` 为 `WeatherSeasonCustomerDemandPolicy`，注入天气影响后即时反映。
- **事件 weather_override**：六 kind×priority 0/1/50/1e6 通过；非法 kind/priority/archetypeId/缺 value 拒绝；旧六效果/默认包不变。
- **事件→天气链路**：新局 480 触发 high_heat → current kind forced、influenceId=`weather_event:world_event_000001:<effectIndex>`、`weather.influences` 持久化、策略 16250/9700；600 到期自动回退自然并移除影响；两事件 priority 竞争与先后接管；中途事件 540..600 降雪（8000/12000/9000）；旧六效果事件不产生天气影响。
- **存档/恢复**：事件进行中 v3 快照校验通过、influences 恢复、同 pack 再 sync 为 unchanged、恢复后推进 200 分钟与未中断 runtime 一致；事件包移除该事件 → 未知事件记录保留、天气影响被对账移除、自然恢复，再次保存合法；同 eventId 效果升级 → 影响替换、天气更新；`SAVE_RESTORE_INVARIANT_FAILED` 仍守住恢复一致性。
- **驱动顺序源码断言**：`worldEvents.advanceTo → weather.advanceTo → syncEventWeatherInfluences → customerSimulation.advanceTo`；暂停分支在此之前 return；`loadCocosWeatherBusinessRules` + 新建/读档传递 4 参数。
- **回归**：010A 全部保存/迁移/事件/存档测试仍绿；`MultiDayBusinessSimulation` / `V02AlphaMultiDay` 直接构造顾客模拟（不注入新策略），不受 TUNING 影响；仅更新了 `WorldEventRuntime.test` 中“真实策略=事件×天气”一处的组合期望。

## 4. 未验证 / 待回填（H5 + Creator）

- Creator 3.8.8 导入 `weather_business_rules.json` 与 4 个手写 `.meta`（3 TS + 1 JSON）；确认无 meta 冲突、资源可作 `JsonAsset` 加载。
- H5：无 `[Weather] 无法加载 … weather_business_rules` 回退日志；事件 `weather_override` 开始/结束在环境层（010B）与经营层（顾客到达/类别偏好）的可见变化；暂停/切场景/刷新恢复；自定义含 `weather_override` 事件包的证据。
- 14 日经济/费用覆盖与 010C TUNING 的平衡复核（现有经济 tuning 测试不经新策略，未实测新 TUNING 下的多日经济）；必要时只调 `weather_business_rules.json`。
- Event Studio 仍仅旧六效果；含 weather_override 的包需手工编辑（运行时为最终关卡）。
- 全量 `initialization.test.ts` 文档哈希失败由 root 更新 ARCHITECTURE/ROADMAP 后处理；本任务未改那两个文档。
- 本任务不声称 H5/真机/最终验收通过；状态 **NEEDS_REVIEW**。
