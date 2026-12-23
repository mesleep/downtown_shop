# 小城有间店 · 事件生成器 Event Studio

《小城有间店》的**独立静态 H5 事件创作工具**：编辑事件、按严格 JSON 契约校验、实时预览生效窗口与倍率叠加、用隔离试跑台推演时间线，并导入 / 导出可交给运行时消费的 JSON。

- 完全独立：不读写游戏存档，不读写 `assets/resources/events`，不接主工程、不启动 Cocos。
- 纯静态：原生 HTML / CSS / JS，**无外部依赖、无 CDN、无字体 / 图片网络请求、无构建步骤、无 `eval` / `Function` / 动态脚本**。
- 不执行任意脚本：所有效果 / 条件只按白名单枚举解释。
- 中文界面，暖色像素风（奶油米黄 / 暖棕 / 深青灰 / 砖红 / 柔绿），基准 1440×900，可滚动，适配到 390px 手机。

## 文件

```
tools/event-studio/
├── index.html                 页面骨架（静态控件 + 弹窗壳）
├── styles.css                 暖色像素风样式（含 4 档响应式）
├── schema.js                  纯 JS 核心：契约校验、草稿转换、ID/版本、叠加、隔离模拟（浏览器 / Node 通用）
├── app.js                     UI 状态、表单、筛选、预览、导入导出、弹窗、试跑台
├── README.md                  本文件
└── tests/
    ├── schema.test.js         Node 内置测试（56 项）
    ├── browser-smoke.mjs      无头 Chrome CDP 端到端冒烟（27 项检查）
    └── screenshots/
        ├── 01-studio-desktop.png   1440×900 主界面
        ├── 02-testbench-heat.png   持续高温隔离试跑台（1440×900）
        └── 03-studio-mobile.png    390×844 手机视图
```

## 打开方式

**推荐**（本机临时 HTTP，剪贴板 API 在 localhost 可用）：

```bash
cd tools/event-studio
python3 -m http.server 7459
# 浏览器打开 http://127.0.0.1:7459/ ；用完 Ctrl+C
```

> 不要使用 7456：那是 Cocos Creator 预览端口。7459 若被占用，换一个空闲端口即可。
> 也可以直接双击 `index.html`（`file://`）使用除剪贴板 / 文件选择外的全部功能；不同浏览器对 `file://` 的 localStorage 与 Clipboard 限制不同，长期使用建议本机 HTTP。

本工具不联网；页面只加载同目录的 `styles.css`、`schema.js`、`app.js`（favicon 是内联 data URI）。

## 界面与功能

- **顶栏**：标题「小城有间店 · 事件生成器 Event Studio」、内容包版本 `packVersion` 输入框 + 「补丁 +1」（1.0.0 → 1.0.1）、保存状态、保存草稿、导入 / 导出 JSON、隔离试跑。
- **左侧事件清单**：搜索名称 / `eventId`；8 个分类筛选（全部 + 7 类，带像素小图标与数量）；选中编辑；需修正标记；新建事件；恢复草稿；重置示例。
- **中间编辑区**（4 张卡片）：01 基础信息（name / eventId / category / description）、02 节奏与展示（priority / durationMinutes / cooldownDays / tags / visuals.icon / visuals.background）、03 触发条件 Trigger（scheduled / random 切换、季节、季内日、时刻 / 概率基点与检查间隔、conditions 增删）、04 效果 Effects（增删，最多 8 条）。任何输入都实时校验、实时预览。
- **右侧预览**：生效窗口（开始 / 结束 / 持续），定时窗口说明，附加条件，单独效果摘要，叠加 / 冲突提示（同刻生效倍率、停供警告），「▶ 运行隔离测试」。
- **隔离试跑台**：固定 60 分钟步进的逐小时时间线；模拟时钟 / 是否生效 / 生效倍率 / 触发、结束日志；「基线 vs 生效后」指标表；随机事件固定种子、检查记录、换种子；条件上下文（可「填入满足值」）；对齐最早触发日。显著标注「隔离测试会话，不读写游戏正式存档」。
- **弹窗**：导入 JSON（文本粘贴 + 文件选择，2 MB 上限）、导出 JSON（只读预览 + 校验当前 JSON + 复制 + 下载）、删除 / 重置 / 恢复的确认弹窗（ESC / 点遮罩可取消）。

### 草稿

- 只使用一个 localStorage key：`town_shop.event_studio.draft.v1`（**不读写游戏存档、不使用其它 key**）。
- 草稿内部结构：`{ kind:"town_shop_event_studio_draft", version:1, savedAt, packVersion, selectedIndex, events:[表单草稿…] }`。注意：**草稿是编辑器内部格式，不是事件契约**；只有导出的 JSON 才保证符合契约。
- 点「保存草稿」或在编辑区按 `Ctrl/⌘ + S` 保存。允许把“有校验问题的草稿”先存下来，之后继续修；但**校验未通过时禁止导出 / 隔离试跑**。
- 下次打开会自动恢复上次保存的草稿（并 toast 提示）；「恢复草稿」随时可读回上次保存版本（若当前有未保存修改会先确认）；「重置示例」恢复 3 个内置示例，**不会删除已保存草稿**。
- 修改未保存时顶栏显示「有未保存修改」，关闭 / 刷新页面会触发浏览器离开确认。

## JSON 契约摘要（`schemaVersion: 1`）

### 单事件对象

字段**仅**允许：`schemaVersion`、`eventId`、`name`、`category`、`description`、`priority`、`durationMinutes`、`trigger`、`effects`、`tags`、`cooldownDays`、`visuals?`。任何层级出现未知字段都会被拒绝，错误带字段路径（如 `events[0].effects[0].targetId`）。

| 字段 | 约束 |
| --- | --- |
| `schemaVersion` | 固定 `1` |
| `eventId` | 字符串，`^[a-z][a-z0-9_]{2,63}$`，事件包 / 事件数组内唯一 |
| `name` | 1–40 字（按 Unicode 字符数，trim 后不能为空白） |
| `category` | `market` / `festival` / `weather` / `town` / `npc` / `shop` / `random` |
| `description` | 字符串，≤ 500 字（可为空串） |
| `priority` | 整数 0–1000 |
| `durationMinutes` | 整数 1–525600（最多 365 天） |
| `cooldownDays` | 整数 0–365 |
| `tags` | 字符串数组，0–10 个，每个 `^[a-z0-9_]{1,24}$`，不允许重复 |
| `visuals` | 可选；`{ icon?, background? }`，每个非空值匹配 `^[a-z][a-z0-9_]{2,63}$`；**仅当 icon / background 非空时才输出该字段 / 这些键**；`visuals:{}` 或空字符串会被拒绝 |
| `trigger` | 见下 |
| `effects` | 至少 1 条、最多 8 条；见下 |

### trigger

- **scheduled**（仅允许这些键）：`type:"scheduled"`, `season`（`spring/summer/autumn/winter`）, `dayRange:[start,end]`（整数，`1 ≤ start ≤ end ≤ 28`）, `startMinuteOfDay`（整数 0–1439，默认 480 = 08:00）, `conditions`（数组，可为 `[]`）。
- **random**（仅允许这些键）：`type:"random"`, `chanceBps`（整数 1–10000，10000 = 100%）, `checkIntervalMinutes`（整数 5–1440，默认 60）, `conditions`。
- 两种类型不能互串字段（scheduled 带 `chanceBps` 会被当作未知字段拒绝，反之亦然）。

### conditions（`{ type, value }[]`，按顺序输出，允许重复）

| type | value |
| --- | --- |
| `min_completed_orders` | 整数 ≥ 0（累计完成订单数） |
| `min_shop_level` | 整数 ≥ 1（小店等级） |
| `min_wallet_cents` | 整数 ≥ 0（钱包余额，单位分） |
| `max_wallet_cents` | 整数 ≥ 0（钱包余额，单位分） |

全部条件都满足才触发；只比较数值，不执行表达式。

### effects 行（`{ type, targetId, value, archetypeId? }`）

| type | targetId 允许值 | value | 说明 |
| --- | --- | --- | --- |
| `category_demand_multiplier` | 6 个分类 ID | 0.01–5 | 分类需求倍率；1.30 = 需求 130% |
| `item_demand_multiplier` | 10 个商品 ID | 0.01–5 | 单品需求倍率 |
| `category_price_acceptance_multiplier` | 6 个分类 ID | 0.01–5 | 分类价格接受度倍率 |
| `customer_spawn_multiplier` | `shop_main` | 0.01–5 | 可选 `archetypeId`：空 = 整体顾客生成概率；非空 = 该原型生成权重 |
| `shop_footfall_multiplier` | `shop_main` | 0.01–5 | 小店客流倍率 |
| `supplier_availability` | `supplier_market` | 只能是 `0`（停供）或 `1`（正常） | 供货开关 |

- 分类 targetId：`category_drinks`, `category_snacks`, `category_food`, `category_stationery`, `category_food_and_drinks`, `category_education_and_office`。
- 商品 targetId：`item_bottled_water`, `item_spicy_snack`, `item_instant_noodle`, `item_potato_chips`, `item_biscuit`, `item_gel_pen`, `item_exercise_book`, `item_boxed_milk`, `item_eraser`, `item_chewing_gum`。
- 原型 ID：`customer_student`, `customer_resident`, `customer_office_worker`, `customer_frugal_resident`。
- **`archetypeId` 只在 `customer_spawn_multiplier` 且非空时输出**；其它类型带 `archetypeId`（即使值是合法原型）会被拒绝；spawn 行给空字符串也会被拒绝（整体概率请省略该键）。
- 下拉选项显示「中文名称 · ID」；倍率值可手动输入小数。

### 内容包

```json
{ "schemaVersion": 1, "packVersion": "1.0.0", "events": [ /* 单事件对象 */ ] }
```

- `packVersion` 必须是 `^\d+\.\d+\.\d+$` 的字符串；包内 / 事件数组内 `eventId` 必须唯一；包对象只允许这三个键。
- 导出 `packVersion` 取顶栏输入框当前值；示例初始 `1.0.0`。

### 导入 / 导出

- **导出当前事件**：只读 textarea 预览 + 「校验当前 JSON」回读校验 + 「复制 JSON」+ 「下载 .json」。
  文件名：`town-shop-event-<eventId>-YYYYMMDD.json`（本地日期），如 `town-shop-event-event_night_stall_001-20261223.json`。
- **导出整个内容包**：文件名 `town-shop-events-ping-YYYYMMDD.json`，如 `town-shop-events-ping-20261223.json`。
- 当前事件 / 整包只要有任何校验问题：**不生成 JSON、不提供下载 / 复制**，显示带路径的错误；`packVersion` 非法时整包导出被阻止。导出的 JSON 为 2 空格缩进 + 末尾换行（`JSON.stringify(..., null, 2) + "\n"`）。
- **导入**接受：单事件对象、事件数组、内容包三种；粘贴文本或选择 `.json`（≤ 2 MB，FileReader 读为 UTF-8 后自动校验）。`JSON.parse` 只解析数据，绝不执行内容。
- 校验通过后才出现「加入事件列表」。若导入事件的 `eventId` 与现有列表冲突：
  - **自动生成副本 ID（默认推荐）**：保留现有事件，冲突项生成 `..._copy` / `..._copy2`（超 64 位自动截断），例如 `event_summer_heat_001 → event_summer_heat_001_copy`；
  - **覆盖现有同 ID 事件**：明确提示数量，用导入内容替换（可用草稿找回上次保存版本）；
  - **跳过冲突事件**：只导入其余事件；若全部冲突则应用按钮禁用并说明。
  - 导入内容包时若 `packVersion` 不同，会出现复选框（默认勾选）决定是否采用导入包的版本。
  - 全程不会静默丢数据；应用前不改动任何现有事件。
- 内置示例的 `description` / `tags` / `visuals` 均使用真实配置 ID；`visuals.background` 只登记了 `event_summer_heat` 作为建议值，其它合法 ID 仍可按正则使用（工具不校验运行时资源是否存在）。

## 叠加 / 冲突规则（预览与隔离试跑共用）

同一时刻生效的事件：**按「效果类型 + targetId」把倍率相乘**；`supplier_availability` **任一为 0 则停供**（之后再出现 1 也不会恢复）。

隔离试跑「有效倍率 · 基线 vs 生效后」表使用以下字段名（便于和运行时的有效倍率投影对齐）：

| 运行时字段（建议投影） | 基线 | 受哪些效果影响 |
| --- | --- | --- |
| `categoryDemandBps`（`category_*` 映射） | 10000 = ×1.00 | `category_demand_multiplier`（同分类相乘） |
| `itemDemandBps`（`item_*` 映射） | 10000 = ×1.00 | `item_demand_multiplier`（同商品相乘） |
| `priceAcceptanceBps`（`category_*` 映射） | 10000 = ×1.00 | `category_price_acceptance_multiplier` |
| `spawnProbabilityMultiplier` | 1.00 | `customer_spawn_multiplier` 且无 `archetypeId` |
| `spawnArchetypeWeights`（4 个原型映射） | 1.00 | `customer_spawn_multiplier` 且带 `archetypeId` |
| `footfallMultiplier` | 1.00 | `shop_footfall_multiplier` |
| `supplierAvailability`（`supplier_market`） | 1 = 正常 | `supplier_availability`（0 / 1，任一 0 停供） |

注意边界（运行时接入时请确认预期）：

- 聚合只看**精确 targetId**：`item_*` 的倍率不会自动并入所属分类；父分类（如 `category_food_and_drinks`）的倍率**不会**自动下钻到子分类。需要时由运行时自己处理层级。
- `customer_spawn_multiplier` 的“整体概率”与“分原型权重”是两个独立维度，不互相乘。
- 预览的「叠加与冲突」：
  - 当前事件为 **scheduled**：按最早触发窗口 `[dayRange[0] start, +duration)` 与其它合法定时事件窗口求交；取最早出现重叠的时刻作为 `referenceAbs`，展示该时刻所有同时生效的定时事件合并结果（左：当前事件单独 / 右：同刻叠加）。假设各事件条件满足；**随机事件不参与求交**，只提示存在性。
  - 当前事件为 **random**：没有固定窗口，只展示叠加规则；若自身 `supplier_availability=0` 会提示将停供。
  - 其它事件校验不通过时不参与叠加试算并给出提示。
- 单事件内重复的「同类型 + 同 targetId」效果行也会相乘；完全独立地看「当前事件效果（单独生效）」时也会相乘。

## 隔离试跑语义（重要，与运行时对齐时看这里）

**它不是运行时，不读写真实时间 / 游戏存档 / 网络。** 全部在内存中用固定种子推演，仅用于创作预览。

- **历法**：四季 × 28 日、每年 112 日；第 1 年从春季第 1 日 00:00 起算（`absMinute`）。
- **定时事件**：从**最早触发日**（`season`、`dayRange[0]`、`startMinuteOfDay`，示例为 08:00）触发**一次**，持续 `durationMinutes`；`dayRange[1]` 被当作“最晚可触发日”展示，不参与隔离模拟的重复触发。条件在触发时刻用模拟上下文评估。
- **随机事件**：默认从**春季第 1 日 08:00** 起；按 `checkIntervalMinutes` 在模拟起点起的检查点（`simStart + k × interval`）排定检查；每次有效检查用固定种子掷骰：`roll × 10000 < chanceBps` 即触发。触发后立即生效 `durationMinutes`，结束后 `cooldownDays × 1440` 分钟内再次检查视为冷却跳过；条件用上下文评估，全部满足才掷骰。
- **随机种子**：`seed` 字符串经 FNV-1a 32 位哈希 → mulberry32；同一事件 / 参数 / 种子得到完全相同的掷骰序列。默认 `20261223`，可输入任意字符串或点「换种子」递增尾部数字。**一次种子跑不中随机事件不代表不会触发**，可换种子重试；未命中时结论会给出已掷骰次数与种子。
- **模拟区间**：默认从最早触发日 08:00 到 `持续时长 + 24h`（保证看到结束恢复）。自定义起点时：
  - 定时事件：观察到 `max(模拟起点, 事件结束) + 24h`；
  - 随机事件：初始为 `模拟起点 + 持续时长 + 24h`；**首次命中后**把区间延长到 `首次触发 + 持续时长 + 24h`。
  - 当起点落在事件生效中：首行标注“模拟开始时事件已生效”，结束时刻仍会出现日志并恢复基线；起点晚于事件结束：结论会显示未生效与事件窗口。
- **采样**：默认 60 分钟步进；如果区间过长（超过约 400 个采样点），自动把步长放大为 60 的整数倍，并**强制加入**触发 / 结束 / 条件失败等关键节点；试跑台会标注“长区间已自动放大步长”。示例三事件均为 60 分钟步进：持续高温 97 行、连续阴雨 73 行、学校运动会 37 行。
- **条件上下文**：面板中的「已完成订单 / 小店等级 / 钱包余额（元）」只作为模拟上下文（默认 0 / 1 / 0 元），不影响游戏数据；「填入满足值」会给出同时满足所有条件的最小上下文（钱包上下限冲突时会说明无解）。对随机事件，条件不满足会直接不掷骰；对定时事件则在触发时刻记条件未满足。
- **结论 / 日志**：每条触发 / 结束都会出现在 `logs` 与时间线对应行；结论会列出“何时触发 → 哪些倍率变化 → 何时结束恢复基线”。条件失败、未命中、窗口早于起点都有单独说明。
- **有效指标表**：只列出相对基线发生变化的字段；未列出的保持基线并在表下注明。时间线每行的“生效倍率”列只显示当时发生变化的短标签（如 `饮料需求 ×1.30`、`学生生成权重 ×1.50`、`小店客流 ×0.65`）。
- **不模拟**：真实随机源、条件随时间变化、运行时调度器细节、父分类层级汇总、订单 / 客流的实际结算、离线推进等。定时事件“只按最早触发日触发一次”是隔离预览的简化假设，**不代表运行时一定如此**；运行时以自身调度与条件评估为准。

### 三个示例的预期隔离结果（已由自动化测试固定）

| 示例 | 起点 → 结束 | 生效期变化（基线 → 生效后） | 采样 / 生效 |
| --- | --- | --- | --- |
| 持续高温 `event_summer_heat_001` | 夏季 第1日 08:00 → 夏季 第4日 08:00（72h） | `categoryDemandBps.category_drinks` 10000 → **13000 bps**（×1.30） | 97 行 / 72 |
| 连续阴雨 `event_spring_rain_001` | 春季 第8日 08:00 → 春季 第10日 08:00（48h） | `footfallMultiplier` ×1.00 → **×0.65** | 73 行 / 48 |
| 学校运动会 `event_school_sports_001` | 春季 第5日 08:00 → 春季 第5日 20:00（12h） | `spawnArchetypeWeights.customer_student` 1.00 → **1.50**、`categoryDemandBps.category_drinks` 10000 → **12500 bps**、`categoryDemandBps.category_snacks` 10000 → **11500 bps** | 37 行 / 12 |

三事件互不重叠，且 **春季第 1–2 日不触发任何内置事件**（避开运行时 V0.2 基线 / 存档回归时段）。

> 与主运行时对齐的最终内置日期（按 lead 2026-12-23 补充要求）：高温 `summer dayRange [1,3]`、阴雨 `spring [8,10]`、运动会 `spring [5,5]`；其余 ID / 字段 / effects / tags / visuals 与最初约定一致。`assets/resources/events` 由主代理写入，本工具不触碰。

## 严格校验与错误

- 校验在 `schema.js` 中纯函数完成：`validateEvent`（单事件）、`validatePack`（内容包）、`validateEventsArray`、`validateImportPayload`、`parseImportText` 及 `draftToEvent`（表单草稿 → 契约）。
- 错误对象统一为 `{ path, message }`（中文原因 + 字段路径，如 `events[0].trigger.dayRange`、`[1].effects[0].value`）。
- 弹出 / 清单中的所有错误都用 `textContent` 输出，未知字段名也不会被当作 HTML 解析。
- 输入即校验；错误清单可点击跳到字段；输入框标红；标签显示检测非法 / 重复；添加 / 删除条件、切换效果类型会即时更新可用 targetId 列表、值控件（供货状态为 0/1 下拉）和效果说明。
- 编辑器里 `eventId` 与现有事件重复也会作为当前事件错误（`eventId` 路径），整包 / 当前事件导出与试跑都被阻止；导入的包 / 数组内部重复则在导入校验时拒绝。
- 不一致值、未知字段、缺失字段、错误类型（如 JSON 里把数字写成字符串）、范围、`archetypeId` 越权、`visuals` 空对象等都有测试覆盖（见 `tests/schema.test.js`）。
- `null` / `undefined` / 空字符串 JSON 语法错误：导入面板给出中文可读提示；不产生未捕获异常。

## 自测

环境：Node 24（内置测试，无依赖）；Chrome 159 headless（CDP，独立临时用户目录与临时静态服务器随机端口）。

```bash
cd tools/event-studio
node --check schema.js
node --check app.js
node --check tests/browser-smoke.mjs
node --test tests/schema.test.js          # 56 tests, 56 pass
node tests/browser-smoke.mjs              # 27 项检查, ALL PASS；生成 3 张截图
# 如 Chrome 不在默认位置：CHROME_PATH="/path/to/chrome" node tests/browser-smoke.mjs
```

**已实际运行结果（2026-12-23）：**

- `node --check schema.js` / `app.js` / `tests/browser-smoke.mjs`：通过（退出码 0）。
- `node --test tests/schema.test.js`：`tests 56 / pass 56 / fail 0`。
- `node tests/browser-smoke.mjs`：`ALL PASS · 27 项检查 · 截图 3 张`；下载验证文件 `town-shop-event-event_night_stall_001-20261223.json`、`town-shop-events-ping-20261223.json`（与示例日期一致，实际文件名随本地日期）。
  - 三示例的 97 / 73 / 37 行时间线、72 / 48 / 12 个生效采样点、结束时刻恢复基线、结论与指标表全部断言通过；
  - 校验错误（eventId、tags[2]）路径 / 原因 / 跳转 / 修复通过；
  - 新建随机事件 + 条件 + 顾客原型效果 + 预览 CTA 试跑；
  - 保存草稿 → 刷新自动恢复；`packVersion` 递增；非法 packVersion 阻止整包导出；
  - 单事件导出：只读预览、校验当前 JSON 摘要、**真实鼠标手势复制**（剪贴板回读与文本一致）、下载并再次校验；
  - 整包导出：回读校验、下载并再次校验；文件名符合 `town-shop-events-ping-YYYYMMDD.json`；
  - 导入：语法错误 / 未知字段 / 越界 / 错 targetId；内容包冲突「副本 / 覆盖 / 跳过（全冲突时禁用）」；单事件通过**文件选择 + FileReader**导入；
  - 删除 / 取消确认、重置示例需确认且保留草稿、恢复草稿、再次刷新自动恢复；
  - 390×844 无横向溢出；网络请求全部同源（仅 index.html / styles.css / schema.js / app.js 以及 data/blob URI），控制台错误 0。

截图：`tests/screenshots/01-studio-desktop.png`、`02-testbench-heat.png`、`03-studio-mobile.png`。

### 人工验收小抄

1. 打开 `index.html`：应见 3 个示例（持续高温 / 连续阴雨 / 学校运动会），右侧预览与左上校验「校验通过」。
2. 依次选三个示例 → 点「▶ 运行隔离测试」：分别应见上表三组结论与恢复基线；热浪试跑台可看到 97 行时间线。
3. 选任一示例把 `eventId` 改成 `Bad ID`：校验清单出现 `eventId` 错误，预览阻断；改回合法值恢复。
4. 点「＋ 新建事件」→ 改名称 / 分类 / 触发随机 → 加条件 / 效果 → 保存草稿 → 刷新：草稿自动恢复。
5. 导出当前事件 / 整个内容包：看只读 JSON → 点「校验当前 JSON」→ 复制 / 下载。
6. 导入一份内容包（可以先用工具导出一份再改）→ 观察冲突策略 → 选副本 / 覆盖 / 跳过 → 加入列表。
7. 重置示例 → 确认 → 再点「恢复草稿」：应找回上次保存草稿。
8. 窗口缩窄到手机宽度：应变为单列、无横向滚动条。

## 已知限制 / 取舍

- 隔离模拟是**创作预览用的简化模型**（见上节），不能替代运行时验证；`dayRange[1]` 仅展示为“最晚可触发日”，定时事件在隔离试跑中只按最早触发日触发一次。
- 随机事件一次模拟可能不触发；使用「换种子」或改起点 / 概率重试。随机事件默认起点是春季第 1 日 08:00（它没有季节 / 日范围字段）。
- 随机种子只用于本工具内的可复现推演，不是安全随机数；不同种子不保证结果互异。
- 长区间（> 约 400 个 60 分钟采样点）会自动放大步长，时间线不再是严格逐小时；关键节点（触发 / 结束 / 条件失败）仍会保留。
- 叠加预览仅对定时事件按最早触发窗口求交；随机事件只显示规则与自身停供提示，不预测重叠；条件假设满足；无效事件不参与。
- 编辑器最多 8 条效果、至少 1 条（删除到 1 条时按钮禁用）；条件行不设上限但界面不鼓励堆很多。
- 预览的「图标 / 背景」只是登记 ID 字符串，不渲染真实图片，也不校验运行时是否存在对应资源；已有图标下拉提供 `icon_event_heat / icon_event_rain / icon_event_sports`，其它合法 ID 选「自定义 ID…」输入；`icon_event_heat` 等已有资源命名按约定使用。
- 剪贴板 API 需要安全上下文（localhost / HTTPS）与用户手势；在受限 WebView / `file://` 下可能只能手动选中复制（工具会提示失败并保持文本可选中）。E2E 用真实鼠标事件 + 剪贴板权限验证了成功路径。
- 单个导入文件上限 2 MB；很大的内容包请精简或拆分。不做拖拽上传（仅粘贴 + 文件选择 + 文件内自动读入文本框）。
- 草稿只有单份“上次保存”快照（没有历史版本）；“恢复草稿”只能回到这最后一份；草稿格式是工具内部格式，不保证与未来版本兼容（当前 `version: 1`，读取失败会回退示例并保留旧 key 不覆盖，直到下次保存）。
- 未在 Safari / Firefox / 微信 WebView 实机回归；仅用 Chrome 159 headless 做过自动化验证。样式用了 `color-mix()` 等现代 CSS（仅用于小徽章着色，旧浏览器缺失时会退化，不影响布局与功能）。
- 未做事件排序 / 拖拽排序、批量编辑、撤销重做、版本历史、资源上传、多人协作；`packVersion` 仅手工 / 补丁递增，不做自动语义版本推断。
- 本工具的预览 / 模拟和主游戏运行时是两套代码；主运行时 `assets/resources/events`、运行时调度与存档回归由主代理负责，本工具不修改它们。

## 给主代理的接入注意点

1. **契约以 `schema.js` 的导出为准**：导出包 `{ schemaVersion:1, packVersion, events }`；单事件键顺序 `schemaVersion, eventId, name, category, description, priority, durationMinutes, trigger, effects, tags, cooldownDays, visuals?`。未知字段全部拒绝；`visuals` 只在 icon / background 非空时出现；`archetypeId` 只可能在 `customer_spawn_multiplier` 效果上出现且非空。
2. **示例 / 默认导出**：内置示例 `packVersion = "1.0.0"`；导出整包文件名 `town-shop-events-ping-YYYYMMDD.json`，单事件 `town-shop-event-<eventId>-YYYYMMDD.json`（本地日期）。示例日期已按 2026-12-23 的同步信息更新为 `summer [1,3]`、`spring [8,10]`、`spring [5,5]`；春季第 1–2 日没有内置事件生效。
3. **真实配置 ID**：分类 / 商品 / 原型 / 商店 / 供应商 ID 与 `assets/resources/configs` 对齐（`category_drinks` 等 6 分类、10 商品、`shop_main`、`supplier_market`、4 个 `customer_*` 原型）。工具不写 `assets/resources/events`，请主代理从导出 JSON 落盘 / 校验。
4. **聚合口径**：同类型 + 同 targetId 相乘；supplier 任一 0 停供；`categoryDemandBps / itemDemandBps / priceAcceptanceBps` 是 10000 基线的 bps（10000 = ×1.00）；`spawnProbabilityMultiplier` 与 `spawnArchetypeWeights.*` 分开；辅助指标名 `footfallMultiplier`、`supplierAvailability.supplier_market` 只是本工具试跑台的投影命名，运行时可以映射到自己的字段。
5. **层级未展开**：分类父子层级与 item→category 的归属不会在预览 / 模拟中自动汇总；如运行时需要，请在运行时聚合时处理，或约定事件只对叶子分类 / 单品直接生效（三个示例都直接命中叶子分类 `category_drinks / category_snacks`）。
6. **定时语义**：工具把 `dayRange[1]` 当“最晚可触发日”展示，隔离试跑仅从最早触发日演示一次；若运行时允许窗口内任意日触发或有其它调度规则，请以运行时为准，并在文档中说明，避免创作者把隔离试跑当作唯一调度结果。
7. **隔离测试边界**：固定种子、静态条件上下文、模拟历法（四季 × 28 日、每年 112 日），不接触任何游戏 storage；若运行时也做回放 / 回归，可优先复用本工具 `tests/schema.test.js` 对三个示例和叠加倍率的断言口径（尤其 `category_drinks 10000→13000`、`footfallMultiplier 1→0.65`、`customer_student 1→1.5 / drinks 1.25 / snacks 1.15`）。
8. **不修改范围**：未触碰 `assets/`、`tests/`（主工程）、`README.md` / `ROADMAP.md` / `docs/` / `tasks/`、`settings/`、`library/`、`temp/`、`build/`、`package.json`；仅新增 `tools/event-studio/`。
