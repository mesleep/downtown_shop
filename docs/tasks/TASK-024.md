# TASK-024 · 人物事件纵切
用户批准在现有工坊里编辑人物分支。先做单店员，配置只允许受限对白、条件、信任和短时离岗。共用 WorldEventRuntime 的时间、统一存档的 employee 段和原排班，旧档无剧情字段按空历史处理。通过再次见面或次日触发对应回访。旧服务与存档保持原样。岗位选择和经济数值不变，无脚本、无真实档模拟。

追加范围：ClockDebugView 与 GameBootstrap 接入真实天气、日期。ShopView / ShopUiController / ShopShelfDetailPanel 统一容量和上架去向。保持原有交互点与经济规则。

## $(date '+%F %T %Z') · 用户追加规范后的真实分界

上面两段是原始短记录。19:19 第一段和 ROADMAP 条目先写入，随后同批命令开始人物逻辑，19:23 已有编辑器源码。19:27 先追加第二段和 SHOP-UX-DESIGN 原则，再改日期与库存 UI。没有提前写完整的逐项规格、测试矩阵和所有文件清单。至 19:33 已完成剧情、UI、构建和浏览器验证，后文这些项目只作执行追记。此次追加的规范从本节开始执行。

### 接下来要做（实施前）
- 现状与原因：AGENTS 已要求新需求先记任务，但小修无明确模板，初始化阶段与 006A 的历史范围并存。项目状态仍显示 018，人物契约未归档。验收页本机检查 37 张图均能解码，录像可播放，待核实各入口和对照图交付。
- 范围：在 AGENTS.md 加入口，新增 docs/DEVELOPMENT-WORKFLOW.md 和 docs/tasks/TASK-TEMPLATE.md，说明大小改动如何先记录、按差异实现、实测、归档。补充 PROJECT-STATUS、DATA_SCHEMA、events/EVENT-SYSTEM-DESIGN、DECISIONS 与本任务实际结果。同步初始化清单 tests/fixtures/initialization-manifest.json 中受影响的 repositorySha256，保留源摘要。核对 docs/evidence/TASK-024 中证据并交付对照图。无工具安装，无游戏变更，不启动 025。
- 验收：进入根规范能定位流程和模板，小修与大改都有可直接使用的事前记录，执行结果另栏且包含未验证事项。检查文件引用、校验和与全量回归。分别请求本机旧地址与新入口，记录 HTTP 状态。目检对照图后在 Library 保存。
- 回退：只撤本次新增段落、模板和对应清单变更，不还原整个工作树。旧档、旧服务、原版本目录不操作。

### $(date '+%F %T %Z') · 正式采用 OpenSpec 的追加范围（修改前）
此前刚写入的轻量流程仅引用 OpenSpec 概念。用户更正为自 025 起正式采用官方流程。拟在 AGENTS、DEVELOPMENT-WORKFLOW、TASK-TEMPLATE 与 DECISIONS 对齐 025 起的 proposal、delta specs、design、tasks、verify、archive 和现有任务索引的分工，更新根规范摘要。检查四处引用与全量回归，不安装、不初始化、不追溯迁移 024。回退仅涉及这些增量说明与摘要。

## $(date '+%F %T %Z') · NEEDS_REVIEW · 执行后追记

原状态：经营事件有独立 JSON 工坊和调度，员工按原排班工作，没有可编辑的请假与回访链。HUD 已有季节、日和时分，缺年份天气。库存行的仓、全店架、本架口径难以扫读。

### 已执行
- application/events/CharacterStory.ts 与 WorldEventRuntime 共用规则和已处理分钟。EmployeeAutomation 按历史计算信任、离岗和返岗。GameBootstrap 加载配置，暂停对白、转发选择，EmployeeControlView 显示状态。无新经济倍率、人物图集修改或存档版本升级。
- tools/event-studio/story.js、story.css、story-example.json 扩展原工坊。运行 node tools/stage-024.mjs 生成合并版 build/studio-024 与校验过的 assets/resources/events/character_stories.json，再在隔离项目用 Cocos Creator 3.8.8 和 tools/build-web-mobile.json 构建 web-mobile，复制为独立 build/town-shop-024。原工坊入口文件保持不变。EventStudioEntry 在新端口指向合并版。
- HUD 复用 GameCalendar 和有效天气标签。ShopView 增加箱子、货架、已用/容量与全店补货按钮；ShopUiController 汇总实际货架上限，ShopShelfDetailPanel 改用本架和去向箭头。触屏复查后缩短弹窗标题、拉开图标间距。
- 规则与模板已落盘，四份文档的 OpenSpec 衔接关键词及 6 份初始化目标摘要检查通过。未安装工具、未开始 025。

### 操作与证据
[试玩](http://127.0.0.1:18024/town-shop-024/) · [工坊](http://127.0.0.1:18024/studio-024/#story) · [实测页](http://127.0.0.1:18024/verify-024/) · [仓库证据](../evidence/TASK-024/index.html)。本机 launchctl 的 local.downtown.task024.p18024 和 p18025 独立运行，注销或重启后可先双击 tools/试玩-024.command 再双击 tools/剧情试玩-024.command，保留服务终端。回退直接打开原 023 地址，勿跨端口覆盖存档。改动前备份 /tmp/shop024-before-1798543198.tgz 仅作临时恢复。
- Chrome 隔离新档 08:05 出现请求。同意后收银操作员为空，信任 +2，离岗 30 分钟；拒绝后仍是 employee_young_clerk，信任 −1。两支手动保存、刷新继续，分别在次日出现对应回访，确认后第 3 天未再出现。未将营业变化换算为假定销量。实际录像 shift.webm 为同意片段。
- 工坊点复制整条剧情，首幕改为 my_shift，另两幕为新 ID；第二幕改桂花糕对白，延迟 30 改 120，导出 mine.json，刷新导入后只试玩当前包，新档同意、存档刷新、从店里出门回店，09:15 未触发，10:06 出现新对白，确认后第 3 天无重复。非法额外字段导入失败且未丢草稿。default.json 与运行配置逐字段相同。原经营事件页实际点击隔离试跑。预览链接保留片段，跨包请用独立新档。模拟不读写经营档。
- 1280×720 与 844×390 走到市场，键盘移动，鼠标或触屏点全部各 +5 和确认，支出 69.50 元；库存 50/200，货架 0/120。货架全店一键补货后总量为仓库 0、全店货架 50、本架 17/40。另用控制器直接打开面板对比 023/024。跨分钟、跨日和晴/多云已核对。长等待以测试脚本按业务顺序逐分钟推进，未按墙钟等待。复用临时源 18024 上的 023 构建新建合成档，再打开 024 继续，位置一致。未读取玩家浏览器数据。
- 最后仅将采购图标左移 20 设计像素，重建后重跑触屏进货和补货、桌面与触屏对照和同意录像。完整分支证据来自这次间距微调之前。37 张验收图加载无缺失，录像可解码播放。旧 020–023、7459 与新增四个地址 HTTP 200。日志中浏览器 favicon.ico 返回 404，不影响场景。
- 初次回归遇到 ROADMAP 摘要、旧字号与入口对象断言和测试 JSON 导入问题。同步相关断言和目标摘要，测试改读文件。最终 tsc -p tsconfig.core.json --noEmit、tsc --noEmit、vitest run --config vitest.config.ts 均退出 0，123 文件 878 项通过，内容测试 3 项、工坊 schema 56 项通过。Cocos CLI 退出 36，日志 web-mobile Finished，产物实际加载运行。
- 限制：单店员单店、线性排序的分支引用，最多 24 幕，不支持多人关系图、自由脚本或在线发布。旧端口独立，未测微信真机、重启后自动拉起、多人同时写档。读档算重进场景，延迟达到后可在店内触发。主观易读性待用户验收。
