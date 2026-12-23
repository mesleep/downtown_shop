# TASK-009B 独立事件生成器 Event Studio（纯静态 H5 创作工具）

- **任务 ID**：TASK-009B（2026-12-23，用户授权批次 ③：新增独立事件生成器 Event Studio，与 Codex 架构师对接）
- **状态**：**IMPLEMENTED_PENDING_REVIEW**（工具/自动化/3 截图完成；Codex P0 验收点已核：JSON 往返、错误导入隔离、隔离时间线；运行时联动由 TASK-009C/009D H5 与自动化验证；等待用户统一验收，未 push）。与运行时边界差异已在设计文档登记（运行时最终关卡）
- **相关**：[EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md)、[TASK-009C](TASK-009C.md)、[TASK-009D](TASK-009D.md)、[Event Studio README](../../tools/event-studio/README.md)（工具完整使用说明，权威）、证据 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md)

## 1. 目标与范围

做一个**独立、纯静态、零外网**的事件生成器：作者可以在浏览器里新建/编辑/复制/删除事件，按严格 JSON 契约实时校验，预览生效窗口与倍率叠加，使用隔离试跑台推演时间线，并导入/导出可交给游戏运行时消费的 JSON。

**不做**：不修改主工程 `assets/`/`tests/`/`docs/`/`settings/`/`build/`、不启动/不依赖 Cocos、不读写游戏存档或正式事件资源、不联网、不引入 CDN/外部字体/外部图片/第三方脚本/构建步骤、不执行任意脚本（无 `eval`/`Function`/动态脚本）、不做账号/云/协作/版本历史/拖拽排序/撤销重做/资源上传。

## 2. 位置与打开方式

```text
tools/event-studio/
├── index.html                 页面骨架（静态控件 + 弹窗壳）
├── styles.css                 暖色像素风样式（4 档响应式，含 390px 手机单列）
├── schema.js                  纯 JS 核心（浏览器 / Node 通用）：契约校验、草稿转换、ID/版本、叠加、隔离模拟
├── app.js                     UI 状态、表单、筛选、预览、导入导出、弹窗、试跑台
├── README.md                  工具完整说明与人工验收小抄（272 行）
└── tests/
    ├── schema.test.js         Node 内置测试（56 项）
    ├── browser-smoke.mjs      无头 Chrome CDP 端到端冒烟（27 项检查，生成 3 张截图）
    └── screenshots/
        ├── 01-studio-desktop.png     1440×900 主界面
        ├── 02-testbench-heat.png     1440×900 持续高温隔离试跑台
        └── 03-studio-mobile.png      390×844 手机视图
```

- **推荐打开**（剪贴板 API 在 localhost 可用，不占用 Cocos 预览 7456 端口）：

```bash
cd tools/event-studio
python3 -m http.server 7459
# 浏览器打开 http://127.0.0.1:7459/ ；用完 Ctrl+C
```

- 也可直接双击 `index.html`（`file://`）：除剪贴板/文件选择受浏览器限制外其余功能可用；长期使用建议本机 HTTP。
- 页面只加载同目录 `styles.css`、`schema.js`、`app.js`（favicon 为内联 data URI）；**零外部网络请求**。自动化冒烟断言全部请求同源、控制台 0 错误。

## 3. 界面与功能（已实现）

- **顶栏**：标题「小城有间店 · 事件生成器 Event Studio」、`packVersion` 输入 + 「补丁 +1」（1.0.0 → 1.0.1）、保存状态、保存草稿、导入 JSON、导出 JSON、隔离试跑。
- **左侧事件清单**：搜索（名称/`eventId`）；分类筛选（全部 + 7 类，带像素小图标与数量）；选中编辑；需修正标记；新建事件；恢复草稿；重置示例（需确认）；草稿只写本机 `localStorage` key `town_shop.event_studio.draft.v1`。
- **中间编辑区**（4 张卡片）：01 基础信息（name / eventId / category / description）；02 节奏与展示（priority / durationMinutes / cooldownDays / tags / visuals.icon / visuals.background）；03 触发条件（scheduled/random 切换、季节、季内日、时刻、概率基点、检查间隔、conditions 增删）；04 效果（增删，最多 8 条；按效果类型切换 targetId 下拉/值控件/`archetypeId`）。任何输入实时校验、实时预览。
- **右侧事件预览**：校验状态（校验通过/问题数）；生效窗口（开始/结束/持续/定时说明/附加条件）；当前事件单独效果摘要（倍率、bps 换算）；叠加/冲突提示（同时生效的定时事件求交、同效果同 target 相乘提示、停供警告）。
- **新建/复制/删除**：新建自动生成 `event_...` ID；复制自动生成 `_copy`/`_copy2` 等唯一 ID；删除与重置/恢复需确认；未保存修改关闭/刷新触发浏览器离开确认。
- **草稿**：内部格式 `{ kind:"town_shop_event_studio_draft", version:1, savedAt, packVersion, selectedIndex, events:[表单草稿…] }`；允许保存“有校验问题的草稿”继续修，但校验未通过时禁止导出/隔离试跑；下次打开自动恢复并 toast 提示；「恢复草稿」可读回上次保存；「重置示例」不删除已保存草稿；损坏/旧格式草稿回退示例且不覆盖旧 key。
- **导出**：
  - 导出当前事件：只读 JSON 预览 + 「校验当前 JSON」回读 + 复制 + 下载 `.json`；文件名 `town-shop-event-<eventId>-YYYYMMDD.json`（本地日期）。
  - 导出整个内容包：`{ schemaVersion:1, packVersion, events:[...] }`；只读预览可校验 + 复制 + 下载；文件名 `town-shop-events-ping-YYYYMMDD.json`。
  - 任一校验问题存在 → 不生成 JSON、不提供复制/下载，并显示带路径错误；`packVersion` 非法时整包导出被阻止；输出 2 空格缩进 + 末尾换行。
- **导入 JSON**：接受单事件对象、事件数组、整包三种；粘贴文本或选择 `.json`（≤2 MB，FileReader 读为 UTF-8 后自动校验）；语法错误/未知字段/越界/错误 targetId 给出中文可读错误；`JSON.parse` 仅解析数据，不执行内容。
  - 冲突处理：`eventId` 与现有事件冲突时提供 **生成副本 ID（默认推荐）**、**覆盖现有同 ID 事件**、**跳过冲突事件**（全部冲突时应用禁用）；包内 `eventId` 重复/非法在导入校验时拒绝；整包 `packVersion` 不同时提供复选框决定是否采用；应用前不改动任何现有事件；全程不静默丢数据。
- **隔离试跑台**（`▶ 运行隔离测试` / `▶ 隔离试跑`）：模拟时钟/是否生效/生效倍率/触发、结束日志；「基线 vs 生效后」指标表；随机事件固定种子、检查记录、换种子；条件上下文（可「填入满足值」）；对齐最早触发日；默认从最早触发日 08:00 起、60 分钟步进、观察至 `max(起点, 结束)+24h`（随机事件首次命中后延长）；长区间（>约 400 采样点）自动放大为 60 的倍数步长并保留触发/结束/条件失败节点；面板显著标注「隔离测试会话，不读写游戏正式存档」。

详细操作与截图说明以 [tools/event-studio/README.md](../../tools/event-studio/README.md) 为准。

## 4. 契约（与运行时共享的 JSON 形状）

> 完整字段/范围/语义见 [EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md) §3；这里只列 Studio 侧要点与三示例。

- 单事件键（顺序固定）：`schemaVersion, eventId, name, category, description, priority, durationMinutes, trigger, effects, tags, cooldownDays, visuals?`；所有层级未知字段拒绝；`visuals` 仅在 icon/background 非空时输出对应键；`archetypeId` 仅在 `customer_spawn_multiplier` 且非空时输出。
- 校验范围（Studio，`schema.js`）：`eventId` 正则 `^[a-z][a-z0-9_]{2,63}$`；`name` 1–40 字、非空白；`description` ≤500 字；`priority` 0–1000；`durationMinutes` 1–525600；`cooldownDays` 0–365；`tags` ≤10 个、每个 `^[a-z0-9_]{1,24}$`、去重；`visuals` ID `^[a-z][a-z0-9_]{2,63}$`；`scheduled` 的 `dayRange` `1≤start≤end≤28`、`startMinuteOfDay` 0–1439；`random` 的 `chanceBps` 1–10000、`checkIntervalMinutes` **5–1440**；`conditions` 4 种（min_completed_orders ≥0、min_shop_level ≥1、min_wallet_cents ≥0、max_wallet_cents ≥0；整数、安全整数、无上限）；`effects` 1–8 条；倍率 0.01–5 且最多 4 位小数；`supplier_availability` 值 0/1；targetId 必须为当前正式配置 ID（分类 6、商品 10、门店 `shop_main`、供应商 `supplier_market`、原型 4）。
- 草稿是工具内部格式，**不是**事件契约；只有导出的 JSON 才保证符合契约。
- 三示例（Studio 内置、与运行时内置包/`world_events.json` 一致）：`event_summer_heat_001` 持续高温（weather，priority 60，summer [1,3] 08:00，4320 分，饮料需求 ×1.30，冷却 7 天，`icon_event_heat`）；`event_spring_rain_001` 连续阴雨（weather，40，spring [8,10] 08:00，2880 分，门店客流 ×0.65，冷却 3 天，`icon_event_rain`）；`event_school_sports_001` 学校运动会（town，55，spring [5,5] 08:00，720 分，学生原型生成权重 ×1.5 + 饮料需求 ×1.25 + 零食需求 ×1.15，冷却 5 天，`icon_event_sports`）。

## 5. 隔离试跑语义与预期（固定种子）

- 历法：四季 × 28 日、每年 112 日；第 1 年从春季第 1 日 00:00 起算（`absMinute`）。默认起点为最早触发日 08:00。
- 定时事件：从最早触发日（`season`、`dayRange[0]`、`startMinuteOfDay`）触发一次、持续 `durationMinutes`；`dayRange[1]` 仅展示为“最晚可触发日”，不参与隔离模拟的重复触发。条件在触发时刻用模拟上下文评估。
- 随机事件：从模拟起点起按 `checkIntervalMinutes` 排定检查点（`simStart + k×interval`）；每次有效检查用固定种子掷骰：`roll×10000 < chanceBps` 即触发；触发后立即生效，结束后冷却期内跳过；条件用模拟上下文评估，不满足不掷骰。默认种子 `20261223`，可输入任意字符串或「换种子」。
- 种子：`seed` 字符串 FNV-1a 32 位哈希 → mulberry32（只用于本工具预览，与运行时 xorshift32 无关）。
- 有效指标投影：`categoryDemandBps`、`itemDemandBps`、`priceAcceptanceBps`、`spawnProbabilityMultiplier`、`spawnArchetypeWeights`、`footfallMultiplier`、`supplierAvailability`；只列相对基线变化的字段，未列出的保持 10000 bps / 1.00 / 正常。
- 叠加：同“效果类型 + targetId”倍率相乘；`supplier_availability` 任一 0 停供；整体概率与分原型权重独立；父分类/商品→类别不聚合；条件假设满足（定时叠加求交）、随机不参与求交只提示；无效事件不参与。
- **三示例预期结果（`tests/schema.test.js` 固定断言，浏览器试跑台实图见证据）**：

| 示例 | 触发 → 结束 | 生效期变化（基线 → 生效后） | 采样行 / 生效采样点 |
|---|---|---|---:|
| 持续高温 | 夏季第 1 日 08:00 → 夏季第 4 日 08:00（72h） | `categoryDemandBps.category_drinks` 10000 → **13000 bps** | 97 / 72 |
| 连续阴雨 | 春季第 8 日 08:00 → 春季第 10 日 08:00（48h） | `footfallMultiplier` ×1.00 → **×0.65** | 73 / 48 |
| 学校运动会 | 春季第 5 日 08:00 → 春季第 5 日 20:00（12h） | `spawnArchetypeWeights.customer_student` 1.00 → **1.50**；`categoryDemandBps.category_drinks` 10000 → **12500 bps**；`categoryDemandBps.category_snacks` 10000 → **11500 bps** | 37 / 12 |

- 试跑台与运行时是两套实现：试跑台是**创作预览用的简化模型**；`dayRange[1]` 仅展示、定时只演示最早触发日一次；随机检查点以模拟起点为原点、随机种子不同；条件上下文静态。实际调度/随机结果以运行时为准（见 [EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md) §12）。

## 6. 自动化测试与实测结果

| 检查 | 实际结果（2026-12-23） | 备注 |
|---|---|---|
| `node --check schema.js` / `app.js` / `tests/browser-smoke.mjs` | 通过（退出 0） | 工具 README 实测记录 |
| `node --test tests/schema.test.js` | **56 tests / 56 pass / 0 fail** | **docs-writer 2026-12-23 复跑确认 56/56**；覆盖契约校验/边界、草稿转换、ID/版本、叠加、隔离模拟三示例（97/73/37 行，72/48/12 生效采样）、随机事件（命中/未命中/冷却/条件不满足不掷骰）、跨年事件、长区间步长放大、输入校验与确定性等 |
| `node tests/browser-smoke.mjs`（无头 Chrome CDP，独立临时用户目录 + 临时静态服务器随机端口） | **ALL PASS · 27 项检查 · 截图 3 张** | 工具 README 实测记录（本次文档编写未复跑，避免覆盖截图；结果来自工具交付记录） |
| 截图 | 3 张，1440×900 / 1440×900 / 390×844 | 已复制到 `docs/evidence/TASK-009/event-studio-*.png`（见证据 README） |

浏览器冒烟覆盖要点（摘自工具 README 与 `browser-smoke.mjs`）：三示例结论与指标表；校验错误（eventId、tags[2]）路径/原因/跳转/修复；新建随机事件 + 条件 + 顾客原型效果 + 预览 CTA 试跑；保存草稿 → 刷新自动恢复；`packVersion` 递增；非法 `packVersion` 阻止整包导出；单事件导出（只读预览、校验、真实剪贴板复制与回读、下载并再次校验）；整包导出与回读校验、文件名；导入（语法错误/未知字段/越界/错 targetId、内容包冲突“副本/覆盖/跳过（全冲突禁用）”、文件选择 + FileReader）；删除/取消确认、重置示例需确认且保留草稿、恢复草稿、再次刷新自动恢复；390×844 无横向溢出；网络请求全部同源；控制台错误 0。

## 7. 截图（已产出）

| 文件 | 尺寸 | 内容 |
|---|---|---|
| `tools/event-studio/tests/screenshots/01-studio-desktop.png` | 1440×900 | 桌面主界面：左事件清单（3 示例、7 分类筛选与计数）、中编辑区（持续高温基础信息与节奏/展示）、右实时预览（生效窗口、当前效果 ×1.30、叠加与冲突“生效期间没有其它定时事件重叠”、运行隔离测试按钮） |
| `tools/event-studio/tests/screenshots/02-testbench-heat.png` | 1440×900 | 隔离试跑台（持续高温）：模拟结论“夏季第 1 日 08:00 触发 → 饮料需求 ×1.30；夏季第 4 日 08:00 结束 → 恢复基线”，采样 97 / 生效 72 点，指标表 `categoryDemandBps.category_drinks 10000 → 13000 bps`，逐小时时间线（夏季第 1 日 08:00 起“生效中”“饮料需求 ×1.30”） |
| `tools/event-studio/tests/screenshots/03-studio-mobile.png` | 390×844 | 手机单列：顶栏/版本/操作按钮换行、事件清单（4 条：3 示例 + 已恢复草稿的“夜市书摊”`event_night_stall_001`）、草稿自动恢复 toast；无横向溢出 |

> 证据副本：`docs/evidence/TASK-009/event-studio-01-studio-desktop.png`、`event-studio-02-testbench-heat.png`、`event-studio-03-studio-mobile.png`（与 `tools/event-studio/tests/screenshots/` 源文件一致；截图内“草稿已保存/自动恢复草稿”等是冒烟测试状态，不是游戏存档）。

## 8. 与正式游戏的契约对齐现状（已知边界）

Event Studio 与运行时**不共享代码**；两侧校验由各自测试与设计文档对齐。三示例与常用场景一致；以下为已核对出的差异（**待主代理/Codex 架构师决定是否统一**，本任务未改工具或运行时）：

| 项目 | 运行时 `WorldEventValidator` | Event Studio `schema.js` | 影响 |
|---|---|---|---|
| `trigger.conditions` 条数 | 最多 8 条 | 不设上限（界面鼓励少加） | Studio 可保存/导出 >8 条条件的事件，但正式游戏运行时会拒绝（`EVENT_FIELD_INVALID`: At most 8 trigger conditions）——**发布前请保持 ≤8 条** |
| 条件 `value` 上限 | `min_shop_level` ≤999；其余 ≤100000000000 | 仅要求 ≥min 且为安全整数、无上限 | Studio 可导出运行时拒绝的超大值 |
| `checkIntervalMinutes` | 1–1440 | 5–1440 | Studio 更严格（导出必合法），但无法制作 1–4 分钟检查间隔 |
| `visuals.icon/background` ID | `^[a-z][a-z0-9_]{1,63}$` | `^[a-z][a-z0-9_]{2,63}$` | Studio 更严格（至少 3 字符） |
| 文本长度 | UTF-16 码元（`String.length`） | Unicode 码点 | 含 emoji 等代理对时 Studio 可能放行而运行时拒绝 |
| target 选项 | 从当前 `ConfigRegistry` 动态校验 | 静态列当前正式配置 ID | 配置扩展后需同步更新 Studio（否则新 target 无法在 Studio 选择） |
| 随机/调度实现 | xorshift32 + 绝对分钟、年度定时 | mulberry32 + 模拟起点、最早触发日一次 | 预览结果不预测正式游戏；以运行时为准 |

- 以上差异不改变“Studio 校验通过 → 运行时仍可能拒绝个别边界值”的事实；**运行时是最终关卡**。建议导出前保持条件 ≤8 条、避免超过 1e11/999 的值；如需彻底消除，可在后续任务把 Studio 上限对齐运行时（改 `schema.js` 的 `LIMITS`/条件校验并补 56 项测试），或由架构师决定放宽运行时；本次只记录，未擅自修改。
- 正式游戏侧当前**没有**提供“从 Event Studio 文件直接导入”的按钮；需人工落盘 + Creator 重新导入 + 重启预览（见 [EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md) §2）。

## 9. 遗留与未验证

1. 浏览器冒烟仅在 Chrome 159 headless 跑过；未在 Safari/Firefox/微信 WebView 实机回归；`color-mix()` 等现代 CSS 仅用于小徽章着色，旧浏览器会退化不影响布局与功能。
2. 剪贴板 API 依赖安全上下文（localhost/HTTPS）与用户手势；受限 WebView/`file://` 下可能只能手动选中复制（有提示）。
3. 草稿只有单份“上次保存”快照，无历史版本；草稿格式为工具内部格式，不保证与未来版本兼容（当前 `version:1`）。
4. 未做事件排序/拖拽排序、批量编辑、撤销重做、版本历史、资源上传、协作。
5. `visuals` 图标/背景仅登记 ID，不渲染真实图片、不校验运行时资源；图标下拉含 `icon_event_heat / icon_event_rain / icon_event_sports`，其它合法 ID 可自定义输入；`visuals.background` 只登记了 `event_summer_heat` 作为建议值（`event_spring_rain` / `event_school_sports` 当前无背景资源）。
6. 试跑台随机事件一次可能不中；可「换种子」/改起点/概率重试。随机种子只用于可复现推演，不是安全随机。
7. 隔离试跑为简化模型（见 §5）；不读写正式存档、不接触正式事件资源、不自动写 `assets/resources/events/`。
8. Codex 阶段评审已收到（允许最终收尾；P0 三验收点已核）；正式游戏接入验收见 TASK-009C/009D 与证据 README。

## 10. 证据与入口

- 工具与完整说明：[tools/event-studio/README.md](../../tools/event-studio/README.md)；源码 `tools/event-studio/{index.html,styles.css,schema.js,app.js}`。
- 截图：`docs/evidence/TASK-009/event-studio-01-studio-desktop.png`、`event-studio-02-testbench-heat.png`、`event-studio-03-studio-mobile.png`（源：`tools/event-studio/tests/screenshots/`）。
- 共享契约与差异：[EVENT-SYSTEM-DESIGN](../events/EVENT-SYSTEM-DESIGN.md)；运行时实现与测试：[TASK-009C](TASK-009C.md)；游戏内接入：[TASK-009D](TASK-009D.md)。
