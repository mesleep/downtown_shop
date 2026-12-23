# 世界事件制作指南（Event Authoring Guide）

> 配套：[EVENT-SYSTEM-DESIGN](EVENT-SYSTEM-DESIGN.md)（完整契约/语义）、[EVENT-EXAMPLES](EVENT-EXAMPLES.md)、[Event Studio](../../tools/event-studio/README.md)。事件是**声明式 JSON 数据**；工具不执行任意脚本，运行时仅解释白名单条件/效果。

## 1. 两种工作流

1. **独立创作**：`cd tools/event-studio && python3 -m http.server 7459` → 打开 `http://127.0.0.1:7459/`（或双击 `index.html`）。编辑后「保存草稿」（仅浏览器 key `town_shop.event_studio.draft.v1`，不读写正式存档）；用「隔离试跑」检查触发/结束/倍率；导出当前事件或整包 JSON。
2. **接入正式游戏**：把导出内容包保存为 `assets/resources/events/world_events.json`（根 `{schemaVersion:1, packVersion:"x.y.z", events:[...]}`）；在 Cocos Creator 中等待资源导入/重启预览（或 CLI web 构建后静服）。`GameBootstrap` 通过 `loadCocosWorldEventPack()` 读取资源并用 `WorldEventValidator` 严格校验；加载不到时回退内置三示例包。**修改事件内容不需要改代码、不改变 `configFingerprint`；不要改存档里的事件状态**（事件内容与玩家存档分开）。

## 2. 事件字段（单事件严格键）

`schemaVersion(1)`, `eventId`（^[a-z][a-z0-9_]{2,63}$ 唯一）, `name`（1–40字）, `category`（`market|festival|weather|town|npc|shop|random`）, `description`（≤500字纯文本）, `priority`（0–1000 整数）, `durationMinutes`（1–525600 整数）, `trigger`, `effects`（1–8）, `tags`（≤10，^[a-z0-9_]{1,24}$ 唯一）, `cooldownDays`（0–365 整数）, 可选 `visuals:{icon?,background?}`（资源 ID；不写也合法，HUD 无图标仅文字）。

未知字段、范围外值、非法目标 ID、脚本标记（`eval(`/`Function`/`<script` 等）一律拒绝。

## 3. 触发 trigger

- `scheduled`：`{type, season:"spring|summer|autumn|winter", dayRange:[start,end], startMinuteOfDay:0..1439, conditions:[]}`。`dayRange` 在 1..28（季内日，1-based）；事件在 `dayRange[0]` 那天的 `startMinuteOfDay` 触发一次，`durationMinutes` 后到期，冷却从到期时刻开始（`cooldownDays×1440` 分钟）。
- `random`：`{type, chanceBps:1..10000, checkIntervalMinutes:1..1440, conditions:[]}`。在 `绝对分钟 % checkIntervalMinutes === 0` 时检查；条件不满足/活动/冷却中不消耗随机；成功时才用 Session 的 XorShift32 抽一次并启动。
- `conditions`（≤8，全部满足）：`min_completed_orders`（≥0 整数）, `min_shop_level`（1..999）, `min_wallet_cents`（0..1e11）, `max_wallet_cents`（0..1e11）。

## 4. 效果 effects（六种，全部实际读取）

| type | targetId | value | 实际读取点 |
|---|---|---|---|
| `category_demand_multiplier` | 类别 ID | 0.01–5（乘数，≤4 位小数） | 顾客类别选择权重（`CustomerStoreSimulation` 经 `EventAwareCustomerDemandPolicy`） |
| `item_demand_multiplier` | 商品 ID | 0.01–5 | 同类内商品选择权重（`assess.demandMultiplierBps`） |
| `category_price_acceptance_multiplier` | 类别 ID | 0.01–5 | 顾客可接受价格上限（按类别） |
| `customer_spawn_multiplier` | 门店 ID（`shop_main`） | 0.01–5；可选 `archetypeId` | 无 `archetypeId`：整体到店生成概率；有：该顾客原型权重 |
| `shop_footfall_multiplier` | 门店 ID | 0.01–5 | 到店生成概率（与整体 spawn 相乘） |
| `supplier_availability` | 供应商 ID（`supplier_market`） | 仅 0 或 1 | `ShopUiController.openPurchase/submitPurchase`；任一活动事件为 0 则暂停采购，提交前重读，不改资金/库存 |

叠加：同类型+同 targetId 的倍率**相乘**（含跨事件，如高温×运动会饮料需求 1.3×1.25=1.625）；`supplier_availability` 采用最严格优先（任一 0 停供）；优先级不影响乘法，只用于排序/HUD/随机检查顺序。所有效果只随活动事件存在：到期事件被移出 active 后其贡献自动消失，不影响其它活动事件。

## 5. 目标 ID（生产配置）

- 分类：`category_food_and_drinks`, `category_drinks`, `category_snacks`, `category_food`, `category_education_and_office`, `category_stationery`。
- 商品：`item_bottled_water`, `item_spicy_snack`, `item_instant_noodle`, `item_potato_chips`, `item_biscuit`, `item_gel_pen`, `item_exercise_book`, `item_boxed_milk`, `item_eraser`, `item_chewing_gum`。
- 门店 `shop_main`；供应商 `supplier_market`；顾客原型 `customer_student`, `customer_resident`, `customer_office_worker`, `customer_frugal_resident`。
- 现有分类没有“运动用品”；运动会只组合现有学生顾客原型 + 饮料/零食分类，不伪造目标。
- `visuals.icon` 现有可用：`icon_event_heat`, `icon_event_rain`, `icon_event_sports`；`background` 仅为资源 ID（当前 HUD 仅消费 icon）。

## 6. 存档/兼容规则（制作时须知）

- v1（V0.2）旧档读取时由 `migrateGameSaveV1ToV2` 加法升级到 schema v2：只新增空 `worldEvents`（`lastProcessedMinute=存档时刻`、无活动/冷却/历史/触发记录），**不重放/不重抽**；旧档不会因升级补触发此前事件。
- 新事件加入/删除/改名不会使旧档失效：运行时不要求活动/历史里的 eventId 仍在当前包中，未知 ID 保留记录但不执行效果；`configFingerprint` 不包含事件包。活动事件的 `endsAtMinute`、剩余时间、冷却/触发 occurrence/历史/实例序号都随快照恢复，恢复不会重复应用或重复抽取。
- 随机事件目前复用 Session 单一 XorShift32 流（不另存 RNG state）；新增随机检查会改变该流后续顾客随机序列，属于已记录限制（见设计文档 §12）；确定性/恢复不重抽由测试保证。
- 禁止事项：不做任意脚本/eval/函数字段；不改金钱/库存/订单/关系/剧情；不读取现实时间；不在事件数据里硬编码图片路径/文件名，只写视觉资源 ID。

## 7. 新增事件标准步骤

1. Event Studio → 新建 → 选分类 → 写名称/描述 → 自动 eventId（可改但保持稳定，生产事件一经发布不要再改 ID）。
2. 选触发器：scheduled 填季/日范围/开始时刻；random 填概率基点/检查间隔；按需加条件。
3. 加效果行（1–8）→ 选白名单类型/targetId/value（可选 archetypeId）→ 看右侧“生效窗口/当前事件效果/叠加与冲突”。
4. 点「运行隔离测试」核对触发/结束时刻与基线→生效后倍率→到期恢复；随机事件固定种子可复现。
5. 校验通过 → 保存草稿 → 导出整包 JSON（`town-shop-events-ping-YYYYMMDD.json`）→ 回读校验/导入测试。
6. 接入游戏：将包覆盖到 `assets/resources/events/world_events.json`，重启 Creator 预览/重新构建；H5 中推进到触发时间（或自动化用例 `tests/integration/events/WorldEventRuntime.test.ts`）核对 HUD 横幅、真实行为与存档恢复。
7. 更新 docs/events/EVENT-EXAMPLES 与变更记录；跑 `npm run typecheck:core`、`npx vitest run`、`npm run validate:content`、`node --test tools/event-studio/tests/schema.test.js`；不删原有回归。
