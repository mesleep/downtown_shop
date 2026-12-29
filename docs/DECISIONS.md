## ADR-025：TASK-006B 基础体验先于真实顾客扩展（2026-12-19）

- 问题：第二轮试玩暴露移动、路程、分类、库存认知与采购/补货/定价负担；架构师暂缓 TASK-007B，立即执行 TASK-006B。
- 决策：保留已验证007A与所有原经济能力；合理本地阶段提交；先危险最小改方向/地图/分类/UI；自动补货采用 Planner + 逐项 UseCase，不建跨库大事务；默认参考价、保留保持价；详细定价信息不强制全部常显。
- 备选：继续007B会放大基础体验问题，拒绝。整单原子补货核心不支持，选逐项并如实报告部分失败。
- 影响/待审：191测试通过，H5构建和部分真实界面验证；微信最终只验证启动/紧凑HUD，真实触摸细节与最终全流程待反馈；不等于正式收银/NPC/员工/事件。

# 设计决策记录（ADR）

更新日期：2026-12-17
状态说明：本文件只登记已经影响仓库或后续接入的决策；新决策追加编号，不覆盖旧记录。涉及业务规则、数据契约、引擎版本或不可逆变更时，须由用户确认后再执行。

记录字段：日期、问题、选择、备选、原因、影响、是否需要用户确认。

## ADR-001 新建独立的 town-shop 仓库，源资料保持只读

- **日期**：2026-12-17
- **问题**：任务说明称当前工作目录下有 `TownShopDesign`，实际工作区为 `D:\aiworkplace\gamedev`，七份资料位于 `D:\aiworkplace\gamedev\townshop\TownShopDesign`，输入目录旁还有原始开发包 ZIP。需要避免把输入资料目录与游戏仓库混为一谈，并确认是否存在可复用的已有项目或 Git 仓库。
- **选择**：在 `D:\aiworkplace\gamedev\town-shop` 新建唯一项目根和唯一 Git 根。`AGENTS.md` 复制到根目录，`GDD.md`、`MVP.md`、`ARCHITECTURE.md`、`DATA_SCHEMA.md`、`ROADMAP.md` 复制到 `docs/`。源目录七份文件保持原样。除 `docs/ROADMAP.md` 的状态文字外，其余五份基础文档均与源文件逐字节一致。
- **备选**：直接在 `townshop` 或 `townshop\TownShopDesign` 中初始化；放弃。那会混淆只读输入与可写工程，并增加覆盖原稿的风险。
- **原因**：符合 DS_INIT_PROMPT.md 的默认路径 `town-shop/` 和“源资料只读”原则；初始化前检查工作区、`townshop` 及父目录均无 `.git`，目标目录也不存在，无路径冲突。
- **影响**：README、任务记录和后续命令均以该绝对路径为准。若用户希望换位置，应先确认，再单独迁移并保留 Git 历史与源资料。
- **是否需要用户确认**：否；这是任务给出的默认可逆路径。用户可在审阅时提出调整。

## ADR-002 采用锁版本的 TypeScript + Vitest 作为独立开发期工具链

- **日期**：2026-12-17
- **问题**：Cocos 尚未生成工程，根 `tsconfig.json` 不能假装存在；需要一个不依赖 `cc`、DOM 或引擎生成目录的最小检查路径。
- **选择**：在根 `package.json` 固定 `devDependencies`：`typescript` 5.9.3（Apache-2.0）、`vitest` 4.0.18（MIT）、`@types/node` 24.19.5（MIT）。使用本机 Node v24.22.1、npm 11.19.1 生成 lockfile v3；`tsconfig.core.json` 独立启用严格检查，`vitest.config.ts` 固定 Node 环境和 `tests/unit/**/*.test.ts`。实测安装 44 个包，`node_modules` 约 52.9 MB（仅开发期，已忽略）；锁文件记录传递依赖，例如 Vite 7.3.8（MIT）。
- **备选**：只用 Node 内置测试运行器（依赖更少，但需要额外处理 TypeScript 测试执行与类型检查的衔接）；或采用检测时 npm 最新的 TypeScript 7.0.2 / Vitest 5.1.2（更新，但与现有生态和工具链组合尚未在本项目验证）。均未采用。
- **原因**：ARCHITECTURE.md 建议 TypeScript + Vitest。选成熟版本线并精确锁定，优先降低初始化工具风险和不可重复性；依赖均有宽松许可证，只用于开发期静态检查和测试，不进入游戏运行时，也不改变 Cocos 引擎。
- **影响**：后续 `npm ci` 可重建相同依赖树。TASK-001B 必须将真实 Cocos 生成的 `package.json` 与本文件现有内容、脚本和锁文件安全合并并重新验证，不能覆盖；Cocos 内置编译使用的 TypeScript 版本与本工具链解耦。`engines.node` 声明为 `>=24.0.0`，与已验证版本同主版本。
- **是否需要用户确认**：否；可逆的工程内开发依赖选择，用户可在审阅时要求替换并追加 ADR。

## ADR-003 TASK-001A 不生成 Cocos 工件，测试只覆盖初始化契约

- **日期**：2026-12-17
- **问题**：检测到 Cocos Creator 3.8.8，但用户只要求 TASK-001A；不能把引擎生成物、场景、UUID、`.meta` 或构建结果写成已完成，也不能用空壳业务代码充数。
- **选择**：不创建 `assets/`、`settings/`、根 `tsconfig.json` 或任何 `.meta`、`.scene`、`.prefab`。只建立文档、纯 Node 的初始化结构测试及独立 TS 配置。`tests/unit/initialization.test.ts` 检查文档摘要、任务状态、必需文件、无引擎伪造物、依赖锁、独立 tsconfig 与 `.gitignore` 约束；不创建 `validate:content`、启动、H5 构建、微信构建脚本。`.gitignore` 的引擎缓存项参考已安装 3.8.8 的官方 `empty-2d` 模板，但实际工程忽略项仍需在 TASK-001B 对真实生成物复核。
- **备选**：手写最小 Cocos 工程骨架或先建业务空目录；拒绝。可能伪造序列化格式或提前固化错误结构，违背任务边界。
- **原因**：符合 ARCHITECTURE.md 的“按需”、DS_INIT_PROMPT.md 的 A 段边界，以及“实际运行才报告通过”的规则。
- **影响**：当前仓库不是可运行游戏，没有 `dev`/`build` 命令。TASK-001B 取得真实工程后，必须更新或替换“引擎工件缺席”的 A 阶段测试，并补充实际引擎、资源与构建验收记录。业务目录和内容配置按 ROADMAP 的后续任务出现。
- **是否需要用户确认**：否；A 段范围由任务明确限定。是否进入 B/C 需要用户后续明确授权。

## ADR-004 TASK-001B 将以真实 Editor 生成物并入唯一既有仓库

- **日期**：2026-12-17
- **状态**：已实施并验证，待用户验收。
- **问题**：用户已创建真实临时工程 `town-shop-engine-temp`，正式仓库已有 Git 历史、文档和独立工具链。若把临时工程整体复制或在其内另建仓库，会产生两个长期工程根、覆盖开发配置或被临时缓存污染。
- **选择**：保留 `town-shop` 为唯一 Git/工程根。原样复制临时工程的 `.creator/default-meta.json`、`settings/v2/packages/*.json`、`tsconfig.json` 及空 `assets/` 目录；`package.json` 保留开发脚本/依赖/版本，并补入真实的 `uuid`（`47a57cca-5f15-45e1-9806-e58969e75617`）与 `creator.version`（`3.8.8`）；`.gitignore` 保留 A 的规则并按实际生成模板补入 `/native/`；`package-lock.json` 继续使用 npm v3 锁文件。未复制临时工程的 `.git`、`library/`、`temp/`、`profiles/` 或构建产物；临时目录保持原处以便追溯，但不再作为第二工程根。
- **备选**：以临时工程直接替换正式仓库或复制其 `.git`；拒绝。会丢失基线历史或意外纳入缓存，也可能覆盖独立工具链。把整个正式仓库复制进临时工程同样会混淆根目录。
- **原因**：Cocos 3.8.8 需要真实的 `uuid`、settings 与 Editor 管理的 meta；同时 AGENTS.md 要求保留现有 Git 历史与用户资料、单一仓库、缓存不入库。
- **影响**：根 `package.json` 同时承担引擎标识和独立开发脚本，后续更新必须合并而不是覆盖。实际生成模板的 `.gitignore` 与安装目录里旧的 `empty-2d` 参考模板不同（实际为 `/native/` 范围），后续需以真实生成物为准。`build/` 等继续忽略，所有真实 `assets`、`.meta`、`settings` 与 `tsconfig.json` 必须保留；本 ADR 不授权修改任何 UUID 或覆盖 Editor 管理的文件。
- **是否需要用户确认**：合并策略遵循用户本次授权与架构；结果等待用户审阅。若要将 Scene 移动到新目录，应在 Editor 中执行并保留 UUID，不能在文件系统里随意搬运后伪造 meta。

## ADR-005 独立 Vitest 转换显式隔离引擎根 tsconfig

- **日期**：2026-12-17
- **问题**：接入真实工程后，根 `tsconfig.json` 是 Cocos 管理的文件，其 `extends` 指向运行时才生成的 `./temp/tsconfig.cocos.json`。未启动 Editor 的全新工作副本中该临时文件不存在；Vitest/Vite 最初在转换 TypeScript 测试时沿着根 `tsconfig.json` 加载而失败。不能手写伪临时配置，也不应为了测试便利改写 Editor 的 `tsconfig.json`。
- **选择**：保持根 `tsconfig.json` 原样；在 `vitest.config.ts` 的 `esbuild.tsconfigRaw` 中显式提供测试转换所需的少量 ES2022 选项，使测试文件转换不依赖引擎临时配置；类型检查继续由独立 `tsconfig.core.json` 负责。保留引擎临时文件由真实 Editor 首次打开时生成。
- **备选**：修改根 `tsconfig.json` 移除 extends（会破坏引擎管理边界）；把 `temp/tsconfig.cocos.json` 提交或伪造（属于生成物/伪配置）；关闭测试（失去回归保护）。均不采用。
- **原因**：让开发期独立检查在未启动 Cocos 的 Node 环境也可运行，同时不篡改引擎生成文件。
- **影响**：测试运行不再依赖 `temp/tsconfig.cocos.json` 是否存在；Editor 打开工程后该文件会正常存在于已忽略的 `temp/` 中。若未来测试需要新 TS 语法，应同时更新 `vitest.config.ts` 的 raw 配置与 `tsconfig.core.json`，不要转而依赖引擎配置。相关测试于 2026-12-17 实测通过。
- **是否需要用户确认**：否；可逆的独立测试配置实现，未改动引擎文件或数据契约。

## ADR-006 最小 smoke 场景使用 Editor 内置组件，并显式设置微信横屏

- **日期**：2026-12-17
- **状态**：已实施并验证通过，待用户验收（见 TASK-001B/C）。
- **问题**：B 需要真实 Editor 生成的空 2D 场景、可读开发标题与横屏；但不得开始角色移动、经营等业务代码，也不应为未来功能造大量空类。
- **选择**：通过 Cocos Creator 3.8.8 创建并保存真实场景 `assets/scene.scene`（目录为空，Editor 自动生成场景与目录 `.meta`）；在 Editor 中通过 Add Component 给默认 Canvas 加内置 `cc.Label`，不新增脚本/业务组件；不提前创建 `domain/application/...` 业务空目录，等 TASK-002 起按需加入。在 Creator Build 面板选择 WeChat Mini Game，构建任务 Orientation 设为 `Landscape`，使用工具默认的官方测试 AppID，并检查生成的 `build/wechatgame/game.json` 中 `deviceOrientation` 为 `landscapeRight`。保留 Creator 3.8.8 默认设计分辨率 1280×720（横屏）。
- **备选**：手写 Scene JSON 或自定义 Presenter 脚本；拒绝，前者伪造序列化，后者超出 smoke 所需。为全部未来模块预建空目录/空类；拒绝，违反“按需、无空壳框架”。
- **原因**：内置 Label 已能证明 Editor 可编辑、保存并在 H5 预览运行；WeChat 的平台专属方向在构建任务中设置最直接且可由生成的 `game.json` 验证。
- **影响**：把 `cc.Label` 挂在 Canvas 上会让 Editor 视口中的 Canvas `UITransform` 尺寸缩成文本尺寸（当前记录 597.96875×50.4），这不是可持续的 UI 层级；后续首个 UI 任务应把 Label 拆为专职子节点，不能用本 smoke 结构当业务基础。微信方向保存在运行 Editor 的 `profiles/` 构建任务配置（已忽略）；新环境需在 Build 面板重设 Landscape，或使用后续导出的构建配置。最终保存的 `assets/scene.scene` 中 `cc.Label._string` 为 `小城有间店 — Development Build`、Overflow 为 `NONE`；H5 预览与微信开发者工具模拟器均显示正确标题。此前一次撤销导致的占位 `label` 回归已由用户在 Editor 中修正并复验，仅保留为过程教训。
- **是否需要用户确认**：需要，等待用户审阅 B/C 结果。

## ADR-007 微信开发者工具采用固定基础库 3.15.3 与官方测试号做本地验证

- **日期**：2026-12-17
- **状态**：已实施，仅影响被忽略的本地构建副本，待用户验收。
- **问题**：微信开发者工具 Stable 2.02.2612010 打开 Cocos 默认构建包时，`project.config.json` 的 `libVersion: "widelyUsed"` 使编译器初始化反复超时（`Builder initialization timeout`）；Cocos 默认测试 AppID `wx6ac3f5090a6b99c5` 又被工具标为游客 AppID 无法使用。模拟器因此黑屏/无响应，阻碍 TASK-001C 验证。
- **选择**：不修改引擎、不写真实账号或真实 AppID、不改全局工具设置；只在已忽略的 `build/wechatgame/project.config.json` 中把 `libVersion` 设为官方列表可用的 **3.15.3**，并采用开发者工具点击“使用测试号”后分配给本项目的官方测试 AppID `wx7cd3c41341aab1e9`，重启工具后编译验证。正式源码与独立测试不依赖该临时构建副本。
- **备选**：要求用户注册真实 AppID（本次未授权且无必要）；反复重试 `widelyUsed`（稳定复现超时）；把测试号、构建副本或基础库二进制写入受版本管理的源码/文档配置（拒绝，测试号与工具兼容配置属于本地环境）。均不采用。
- **原因**：在官方允许的测试方式内，用最小本地调整绕开当前工具版本的初始化兼容问题；不改项目业务代码、不改变游戏数据契约，也不上传/发布。
- **影响**：Creator 再次 Build/Rebuild 会重置 `build/wechatgame/project.config.json` 为默认 `widelyUsed` 与默认 AppID；复验前需在开发者工具中重选基础库 3.15.3 并重新使用官方测试号，或仅对忽略的构建副本做同样调整。该设置在其它工具版本/机器上不一定必要。真机仍须另行验证，不能用本 ADR 的模拟器通过替代。
- **是否需要用户确认**：不需要额外操作授权；是否接受该本地兼容方式并验收 C 由用户审阅。

## ADR-008 TASK-002 统一时钟以整数毫秒余量累积，暂停采用多令牌

- **日期**：2026-12-17
- **状态**：已实施并通过独立测试、H5 与微信模拟器验证；TASK-002 已由架构师验收 DONE（2026-12-17），TASK-003 继续复用。
- **问题**：游戏世界时间必须统一、可配置、长期累积不漂移，并在多暂停原因与后台挂起时不推进、不补算；非法输入不能破坏状态。
- **选择**：`WorldClock` 使用整数 `accumulatedMilliseconds`（`0..每游戏分钟现实毫秒-1`），默认 625ms/游戏分钟；每次先校验、计算余量与目标绝对游戏分钟，再原子提交。`advanceRealTime` 在暂停时返回无变化结果且不累积现实时间；`advanceGameMinutes` 在暂停时抛 `CLOCK_PAUSED`，显式推进不改变毫秒余量。暂停由 `PauseTokens` 的 `Map<token, reason>` 管理，令牌不进入快照；重复/未知释放无副作用。`GameCalendar` 每次从 `GameTime` 推导年/季/日，默认 1440 分/日、28 日/季、4 季/年，支持校验过的自定义配置。
- **备选**：逐帧浮点累加（长期漂移、边界取整不确定）；单一全局暂停布尔（无法多原因安全恢复）；把 Date.now/系统日期作为权威（不可测试且违背规范）。均未采用。
- **原因**：整数累积与单一绝对分钟换算可精确测试、跨日/跨季/跨年不丢边界；令牌模型让后续对话/菜单/后台各自独立释放。
- **影响**：核心模块位于 `assets/scripts/domain/time/`，无引擎/平台依赖。后续玩法必须通过 `GameSession`/`WorldClock` 的显式推进接口并消费跨日/跨季计数，不得另起时间状态。
- **是否需要用户确认**：否；架构师下发的可逆实现细节，由架构师代码审查。

## ADR-009 TASK-002 确定性随机固定为 xorshift32-v1，会话快照 v1 自描述配置

- **日期**：2026-12-17
- **状态**：已实施并通过固定向量、恢复、非法输入与 JSON 往返测试；TASK-002 已由架构师验收 DONE（2026-12-17），会话快照 v1 保持不变。
- **问题**：未来顾客/天气/NPC/事件需要可复现随机；基础快照必须可 JSON 序列化、不可被外部引用污染，并避免时间速度/日历配置改变后同一快照含义不一致。
- **选择**：采用 32 位无符号状态 xorshift32-v1（左移13、右移17、左移5），拒绝零种子、零状态、非法种子和未知算法；`nextFloat = nextUint32 / 2^32`；测试钉住种子 `1` 与 `0x12345678` 的已知输出向量。`GameSession` 快照为 `sessionFormatVersion: 1`，包含 `config.calendar`、`config.timeSpeed`、`clock.time`、`clock.accumulatedMilliseconds`、`random`；恢复完全按快照配置校验并重建，暂停令牌与引擎对象不入快照。默认新会话随机种子 `0x9e3779b9`。
- **备选**：`Math.random()`/不可恢复随机（不可复现）；`Math.random` 种子化或引入第三方大库（无必要）；快照只存状态并要求调用方保证配置一致（容易静默改变含义）。均未采用。
- **原因**：算法小、稳定、易固定向量；配置自描述后快照本身语义完整，未来默认值调整不会改变旧快照解释；不新增依赖。
- **影响**：修改 xorshift32-v1 参数必须另起算法版本并保留旧版本恢复/向量；`docs/DATA_SCHEMA.md` 已记录会话级快照 v1，但它仍不是完整游戏存档（TASK-012 再做完整存档/迁移）。
- **是否需要用户确认**：否；可逆基础实现，待架构师审查。

## ADR-010 TASK-002 引擎接入只保留唯一驱动器，HUD 只读且不消耗随机数

- **日期**：2026-12-17
- **状态**：已实施并通过 H5 与微信开发者工具模拟器运行验证；TASK-002 已验收 DONE。TASK-003 将跨场景会话所有者明确为 `GameRuntime`，单驱动器原则继续保留（见 ADR-015）。
- **问题**：Cocos 帧时间需要进入统一会话，但业务时间不能写进 Component；后台时间跨度不能补算；调试界面不能意外推进时钟或抽随机数。
- **选择**：`GameBootstrap` 是场景中唯一挂在 Canvas 上的驱动器，用静态活动实例保护防止重复装配；`update(deltaTime)` 只把秒转整数毫秒（余下小数毫秒留在驱动器），调用 `GameSession.advanceRealTime`。使用安装版 3.8.8 的 `Game.EVENT_HIDE/EVENT_SHOW` 注册生命周期：隐藏时取得 `app-background` 暂停令牌并清零帧余量；显示时释放该令牌并标记丢弃首帧 delta；暂停期间不累积帧毫秒。`ClockDebugView` 位于 presentation，仅读取 `GameSession` 并转发按钮/空格暂停操作，不直接改状态、不调用随机消费。快照、日期、配置与 RNG 算法查询均不推进 RNG。
- **备选**：在 Component 中直接计算游戏时间/调用 Date.now（违背分层）；把后台时间一次性补进 update（会离线推进）；HUD 通过抽随机数展示算法（会扰动后续序列）。均未采用。
- **原因**：业务规则保持纯 TypeScript 可测；生命周期显式处理后台跨度，HUD 与核心随机隔离。
- **影响**：H5 实测正常推进、暂停后 2.5s 不变、恢复后继续；在 6 秒窗口最小化测试中现实 7.6 秒只推进 2 游戏分钟（正常约 12 分钟），证明后台跨度未补算。微信模拟器 HUD 点击暂停/恢复通过。真机后台生命周期未验证。
- **是否需要用户确认**：否；待架构师审查。

## ADR-011 TASK-002 在 Editor 中修复 Canvas/Label 结构债

- **日期**：2026-12-17
- **状态**：已实施并通过 H5/微信模拟器显示验证；TASK-002 已验收 DONE。架构师将 Canvas 尺寸修复纳入 TASK-003，运行时对齐方案见 ADR-014。
- **问题**：TASK-001B 的 smoke 场景把 `cc.Label` 直接挂在 Canvas 上，添加 Label 时把 Canvas 的 `UITransform` 缩成约 597.97×50.4，不可作为后续 UI 层级基础。
- **选择**：在 Cocos Creator 3.8.8 Editor 中移除 Canvas 上的 `cc.Label`，通过 `+ → 2D Object → Label` 创建 `TitleLabel` 子节点，设置精确标题、字号 40、位置 y=205；再通过 Add Component 选择器把 `GameBootstrap` 挂到 Canvas 并保存场景。运行时 HUD 标签全部创建在 Canvas 的 `DebugHud` 子节点下，不写回 Canvas 的 `UITransform`。未手改 `.scene`/`.meta`。
- **备选**：继续把 Label 挂在 Canvas（结构债延续）；运行时偷偷改 Canvas 尺寸（掩盖问题）；手改场景 JSON（违反引擎管理边界）。均未采用。
- **原因**：真实 Editor 保存的层级将 Canvas、TitleLabel、Camera 分离；H5 与微信模拟器均正确显示标题和 HUD。
- **影响**：场景中 Canvas 不再含 `cc.Label`；`TitleLabel` 是独立子节点。Editor 序列化的 Canvas `UITransform` 内容尺寸仍保留历史上被缩小的 597.97×50.4（Inspector 锁定）；TASK-002 时 H5/微信模拟器实测布局正常。TASK-003 已进一步改为运行时使用真实可见尺寸并对 HUD/镜头做响应式适配（ADR-014），不再把固定 1280×720 当作所有横屏设备的可见高度；Editor 历史值仍是已知显示债，不手改 `.scene`。
- **是否需要用户确认**：否；直接修复架构师在 TASK-002 中要求的既有结构债。

## ADR-012 TASK-003 区域注册表 + 轴对齐矩形扫掠碰撞

- **日期**：2026-12-17
- **状态**：已实施；65 个纯逻辑/结构测试通过，H5 与微信模拟器实测；待架构师审查。
- **问题**：三张原创灰盒地图需要稳定 ID、出生点/出口/交互引用校验，以及不依赖物理引擎、可重复测试且不会因大帧时间穿墙的移动碰撞。
- **选择**：在纯 domain 用 `RegionDefinition` 数据描述区域、矩形障碍、出生点、出口、交互点，`RegionRegistry` 构造时校验唯一 region id/sceneName、出口目标/出生点引用、出生点不在障碍/边界外等；`DefaultRegions` 固定 `scene_shop`(30×22)、`scene_old_street`(64×32)、`scene_market`(42×26)，tile=32，原点左下。碰撞体为轴对齐矩形；玩家逻辑脚部碰撞盒半宽14、半高10，出生点/障碍/地图边界按同一规则。`WorldNavigation.movePlayer` 对每帧位移按轴顺序做扫掠（先 x 后 y），每轴只走到最近障碍/边界，移动后不重叠，允许贴墙滑动；一次位移巨大也只停在最近阻挡边界。默认速度 128 世界单位/现实秒，可由选项配置；移动使用现实秒，不依赖游戏时间倍率；暂停时不动、不更新朝向；只有实际位移才更新朝向。
- **备选**：引入第三方 2D 物理引擎（本任务过重且难做纯逻辑确定性测试）；网格 A*（当前不需要寻路）；仅逐帧终点重叠检测（大帧会穿透）；浮点累加现实时间移动（与游戏时钟耦合且漂移）。均不采用。
- **原因**：数据显式、依赖少、轴对齐灰盒可完全纯 TS 测试；扫掠避免大 delta 穿透并自然支持沿墙滑动。地图布局和出生点/出口均可由注册表校验并复用。
- **影响**：世界坐标/碰撞盒约定成为后续角色、建筑遮挡与交互定位基础；当前仅静态轴对齐矩形、无圆形/斜坡/动态障碍/NPC 寻路。新增区域必须加入 registry 并通过引用校验，不得在 Cocos 组件里另写地图/障碍表。
- **是否需要用户确认**：否；架构师授权范围内的可逆灰盒实现，待审查。

## ADR-013 TASK-003 键盘与虚拟摇杆共用统一输入状态，幅度相等时水平优先

- **日期**：2026-12-17
- **状态**：已实施；输入纯测试、H5 键盘/摇杆、微信模拟器触摸通过；待架构师审查。
- **问题**：PC 键盘与手机触摸必须有同一移动逻辑，反向/跨轴组合要确定，交互不能因按住而重复触发，暂停/切图/失焦不能残留移动输入。
- **选择**：`MoveIntent {x,y}`、`PlayerInput {getMoveIntent(), consumeInteract(), clear()}` 为统一契约。`KeyboardInputState` 用 action+sourceId 保存 held 集合（W/↑、S/↓、A/←、D/→、E），`JoystickInputState` 保存有限归一化向量（模≤1）；`CompositePlayerInput` 相加并夹到 [-1,1]。同轴反向抵消；跨轴/合成向量的方向由 `resolveMoveDirection` 决定：非有限或零返回 null，`|x| >= |y|` 时水平优先，否则按 y 上下。交互仅在键盘 action 从无到有或摇杆按钮按下边沿入队，`consumeInteract()` 一次消费。`KeyboardInput`、`VirtualJoystick`、`VirtualInteractButton` 只做 Cocos 事件→统一状态适配；虚拟控件运行时创建于 `DebugHud`，左下摇杆、右下交互按钮。暂停、窗口失焦、App 隐藏、场景切换、恢复时清空输入与摇杆视觉；同一场景只注册一次监听。
- **备选**：键盘直接改 Player Node 坐标、触摸另写移动（双逻辑，拒绝）；同时跨轴时各轴都移动（会与四方向/碰撞规则复杂化，拒绝）；E 按住每帧触发（会重复占位/切换，拒绝）。不采用。
- **原因**：输入语义纯 TS 可测，表现适配可替换；H5 键盘/触摸与微信模拟器触摸都只走同一 `WorldNavigation.movePlayer`。确定性优先级避免平台/帧顺序差异。
- **影响**：后续载具/通行方式可扩展 `MoveIntent` 速度来源或导航选项，不在本任务实现公交/自行车；新输入设备应新增适配器写入相同契约。当前键盘绑定只覆盖 W/A/S/D/方向/E，空格保留调试暂停。
- **是否需要用户确认**：否；可逆输入层，待审查。

## ADR-014 TASK-003 运行时按真实可见尺寸适配 Canvas、镜头与 HUD，修复长屏裁切

- **日期**：2026-12-17
- **状态**：已实施；H5 16:9 与微信 DevTools iPhone 12/13 横屏模拟器通过；待架构师审查。
- **问题**：TASK-002 记录 Canvas 序列化 UITransform 仍为 597.97×50.4；TASK-003 初版运行时强制设为 1280×720，H5 16:9 正常，但微信模拟器（固定宽度策略、长屏可见高度小于 720）出现标题/底部提示裁切和左上 HUD 遮住 OldStreet 出生点。工程设计分辨率 1280×720，策略为 FIXED_WIDTH（构建 settings `policy:4`），所以真实可见高度随设备横屏比例变化。
- **选择**：`GameBootstrap` 读取 `view.getVisibleSize()`，把 Canvas UITransform 内容尺寸设为真实可见尺寸，并将同一 `{width,height}` 注入 `CameraController` 与 `ClockDebugView`。镜头夹边按真实视口计算；HUD 位置以可见区域上下左右锚定，左上状态面板在可见高度较矮时按 `(halfHeight-40)/310` 限制在 0.7..1 比例缩放（字号、面板与间距一起缩放），标题/提示底板、摇杆与交互按钮保持完整可见；标题节点置于 HUD 背景之上。世界/玩家/UI 不写回 Editor 场景。Editor 序列化的 Canvas 历史值仍保留，不手改 `.scene`；运行时真实可见尺寸为布局权威。
- **备选**：继续固定1280×720并让长屏裁切（不满足正常横屏布局）；手改场景 JSON 的 UITransform（违反 Editor 资源边界且会被 Canvas 运行时覆盖）；只在 H5 通过（微信已实际复现裁切，拒绝）。不采用。
- **原因**：符合 Cocos 3.8.8 FIXED_WIDTH 真实行为；H5 16:9 下可见尺寸仍为1280×720，原有布局不变；微信长屏下完整显示标题、HUD、摇杆、交互按钮和 OldStreet 出生点。Canvas 序列化历史值只影响 Editor 显示，不是运行时布局依据。
- **影响**：后续 HUD/新界面必须从实际可见尺寸/安全边距布局，不得再硬编码以 1280×720 中心为绝对边界的坐标；HUD 缩放阈值和实际微信设备安全区（刘海/底部手势）仍需真机复核，本任务仅覆盖 DevTools 模拟器横屏。设计分辨率/构建策略未改。
- **是否需要用户确认**：否；直接修复架构师在 TASK-003 中要求的 Canvas/HUD 适配与遗留债。

## ADR-015 TASK-003 交互按类型分发；出口切换以位置回滚与自有暂停令牌保证会话不丢

- **日期**：2026-12-17
- **状态**：已实施；M09–M13、M15 自动化与 H5/微信模拟器三场景往返通过；待架构师审查。
- **问题**：灰盒目标需要可扩展交互提示/占位反馈，不得按具体商品名写死；三场景切换必须保持同一 GameSession（时钟/余量/RNG）、其他暂停令牌与玩家逻辑位置，失败不能静默留在无效位置或永久暂停。
- **选择**：`InteractionTarget` 由区域 exits（type `scene_exit`）与 interactions 统一投影，按距离优先、同距按 id 字典序；提示/占位按 type 分发（scene_exit/shelf/checkout/storage/supplier/notice_board），id 只作稳定标识与 tie-break。`WorldNavigation.transitionToExit` 先解析并校验出口/目标/出生点，再获取自己的 `scene-transition` 令牌；先 `PlayerLocationState.enterRegion(targetRegionId,targetSpawn)` 再 await `SceneLoader.loadScene(targetSceneName)`；成功返回计划，失败回滚原 region/position/facing 并抛 `SCENE_LOAD_FAILED`，finally 只释放自己的令牌。`GameRuntime` 跨场景持有同一 session/navigation 与手动暂停令牌；每个场景的 `GameBootstrap` 在 onDestroy 只清理本场景监听/背景令牌/输入。`SceneTransitionController` 适配 `director.loadScene`，同一控制器防重入。玩家位置以独立 `PlayerLocationSnapshot` 保存，不改变 SessionSnapshot v1。
- **备选**：每个场景 onLoad 新建 GameSession（会重置时钟/RNG，明确禁止）；按 displayName 分支（耦合内容，拒绝）；加载前不校验、失败不回滚（会留下无效位置）；finally 释放所有暂停（会破坏其他令牌，拒绝）。不采用。
- **原因**：类型扩展与稳定 ID 解耦；失败路径可纯逻辑测试；会话/时钟/RNG/令牌生命周期与 Cocos 场景生命周期分离，H5 与微信模拟器全路线时间连续推进未重置。
- **影响**：后续 TASK-004 配置注册应把区域/交互数据迁入统一校验注册表并保留稳定 ID；TASK-006 接入真实货架/采购时替换占位反馈，不重写输入/切换框架；TASK-012 再把位置快照整合进完整存档并补跨注册表语义校验。场景加载目前只有静态资产，未实现异步资源进度 UI/取消；失败回滚与重试已覆盖。
- **是否需要用户确认**：否；架构师授权范围内核心生命周期实现，待审查。

## ADR-016 TASK-004 配置以 manifest 为唯一入口，先校验后原子构建只读注册表

- **日期**：2026-12-18
- **状态**：已实施；83 个自动化测试与 `validate:content` 通过；H5 真实 JSON 全路线/后台/失焦回归通过，微信最终构建启动/内容版本通过；待架构师审查。
- **问题**：商品、类别、供应商、设备、店铺等级、地图等内容需由 JSON 扩展，普通新增内容不应修改业务代码；加载到的 `unknown` 不能被 `as` 假定合法；错误必须指出文件/记录/字段且不能以残缺世界继续运行。
- **选择**：`manifest.json` 是唯一入口，校验 schemaVersion=1、语义化 contentVersion、collections 为已知受支持集合、无重复且七项必要集合齐全。`ConfigSource.loadCollection(name)` 只返回原始 `unknown`；`LoadGameConfig.execute()` 先读/验 manifest，再仅读取清单列出的集合；`ConfigValidator` 按集合校验结构/字段/类型/ID/金额/数量/地图/枚举/版本，聚合为 `ConfigValidationError.issues`（collection/recordId/fieldPath/code/message）；跨配置引用校验商品→类别/供应商/设备/等级、供应商→区域/采购交互点/商品（双向一致）、balance→初始区域/出生点；地图仍复用 `RegionRegistry` 的边界/障碍/出生点/出口/引用校验。只有全部通过才由 `GameConfigRegistry` 原子构建；查询对象/数组深冻结，不存在部分可用注册表。
- **备选**：每张系统各自读 JSON/保留独立默认值（重复注册/漂移）；校验失败后跳过坏记录继续（残缺世界）；加载结果直接类型断言（运行期崩溃）；引入通用 JSON Schema/第三方校验库（本任务无必要且需新依赖）。均不采用。
- **原因**：集合注册表 + 显式校验函数足够小且可测，错误可定位，新增内容仅扩数据/必要时扩集合注册而不重写加载器；核心 domain/application 保持纯 TS，Cocos 读取隔离在 infrastructure。
- **影响**：新增集合需同时注册名称、必要性与校验器；新增引用必须补跨配置检查。`GameConfigRegistry` 提供 getItem/getItems/getRegion/getBalance/getCategory/getSupplier/getEquipmentById/getShopLevel 等只读查询；生产配置不得由 Node fs 读取，fs 仅用于测试/内容校验命令。见 DATA_SCHEMA 第10节与 ARCHITECTURE 第10节。
- **是否需要用户确认**：否；架构师授权范围内的基础设施实现，待审查。

## ADR-017 TASK-004 地图迁移为唯一 JSON 数据源，启动配置化且失败不启动残缺世界

- **日期**：2026-12-18
- **状态**：已实施；83 个自动化测试、validate:content、H5 回归通过；微信最终构建启动验证通过，微信最终构建触摸全路线待复验；待审查。
- **问题**：TASK-003 的 `DefaultRegions.ts` 是生产硬编码地图，与 `locations.json` 会形成双数据源；新会话/移动速度等默认参数分散在多个模块；配置未就绪时不能启动时钟，加载失败不能黑屏或永久失败。
- **选择**：删除生产 `DefaultRegions.ts`（及其 .meta），三张地图完整迁移到 `assets/resources/configs/locations.json`（区域/场景名/宽高/障碍/出生点/出口/交互/灰盒表现数据），tileSize 与角色碰撞半宽高来自 balance 并在校验时注入 RegionDefinition；原 `RegionRegistry` 全部校验继续复用。`GameSession.createNew` 改为显式要求经过 balance 校验的日历/时间速度/初始时间/随机种子，`WorldNavigation` 显式要求速度与初始位置，不再保留独立默认值；测试 fixture 从真实 JSON 读取后显式提供特殊参数。`GameRuntime.getOrLoad(source)` 缓存唯一配置/会话/导航并合并并发加载，场景切换复用不重载；`GameBootstrap` 异步加载期间只显示 `ConfigStatusView` 加载提示、不创建世界/不推进时钟，失败显示可读结构化错误和“重试加载配置”，仅失败且 runtime 未创建时允许安全重试；成功后才装配场景/HUD并显示内容版本/商品数量。不支持运行中热重载。
- **备选**：保留 TS 地图作为 fallback（双源，拒绝）；把 tileSize/collision 在各 location 重复保存（与 balance 漂移风险）；失败后以空配置继续启动（黑屏/残缺，拒绝）；运行中监视文件热重载（范围外）。均不采用。
- **原因**：单一 JSON 数据源满足“改货架位置只改配置”；C14 实验仅改 fixture 后通用碰撞/交互即使用新位置；显式配置初始化消除默认值分叉；加载失败可见可重试且时钟不启动，会话快照 v1 的既有恢复路径不变。
- **影响**：正式地图调整需修改 locations.json 并通过 validate:content；TASK-003 文档中的 DefaultRegions.ts 路径是历史记录，TASK-004 起以 locations.json 为准。运行中会话保持快照内配置，不因新配置静默改变速度；新游戏使用当前配置。测试数量从65增至83；微信最终构建启动/版本通过，但本次会话的 CUA 鼠标注入未送达模拟器，TASK-004 最终构建微信触摸全路线/后台/失焦未复验，不能以 TASK-003 的结果替代，需后续补验。
- **是否需要用户确认**：否；架构师授权范围内实现，待审查。

## ADR-018 TASK-005 经营核心采用整数分、草稿事务提交与稳定交易ID幂等

- **日期**：2026-12-18
- **状态**：已实施；18 文件 123/123 测试、typecheck、validate:content、H5 启动/切场景、微信最终构建通过；待架构师审查。
- **问题**：采购、转移、预留、销售涉及钱包、库存、成本、订单、账本多个状态；失败或重复点击绝不能留下部分扣款/超卖/重复收入；浮点金额、任意进货成本、直接 sellItem 都会破坏经营可信度。
- **选择**：所有金额为 `MoneyCents` 整数分，BigInt 中间值检查加法/减法/乘法/分摊溢出；钱包仅非负；所有命令由 `ShopEconomy` 在深复制草稿上执行，校验/修改仅作用于草稿，完整成功才一次性替换 wallet/ledger/containers/orders/retailPrices/transactions，抛 `EconomyError(code)` 时原成员未改。采购只读已验证配置进价/供应商供货/等级/设备，不接受调用者成本；实际售价只写门店经营 Map，不改冻结 ItemDefinition。销售必须经 reserved→serving→completed；稳定交易ID `purchase:<id>`/`sale:<orderId>`/`transfer:<id>` 存规范参数指纹和稳定结果，重复同参数返回 `idempotent:true` 原结果，不重复扣款/入库/移动/入账/写账本；不同参数抛 `IDEMPOTENCY_CONFLICT`；转移等非天然幂等操作也受保护。
- **备选**：浮点元/字符串金额（舍入错误）；直接在领域对象上逐步修改后 try 回滚（易遗漏/难以证明）；采购接受界面传入成本（可作弊、配置失效）；简单 sellItem 绕过订单（无法扩展顾客/员工/支付）；数据库事务/事件溯源/锁（当前单机同步原型过重）。均不采用。
- **原因**：小规模纯 TS 同步模型用预校验+临时变更集+一次性提交即可清晰证明失败不变；稳定ID幂等使 UI 重试/未来员工和玩家并发走同一规则；纯领域不依赖 Cocos，未来手动/自动/连锁共用。
- **影响**：新增修改型命令须保持“先克隆草稿、最后提交”约束；新增交易类型须分配稳定ID、指纹与快照校验；幂等记录随交易增长（长期归档/压缩技术债）。无新增依赖、无数据库/网络。见 TASK-005 第3/4节。
- **是否需要用户确认**：否；架构师授权范围内实现，待审查。

## ADR-019 TASK-005 仓库/货架分离、移动加权平均整分成本分摊与 shops 静态配置

- **日期**：2026-12-18
- **状态**：已实施；自动化/构建结果同 ADR-018；待审查。
- **问题**：采购后立即全部可售会混淆仓库与陈列；不同批次价格需要真实库存成本；分摊除不尽时不能凭空产生/消失分币；门店容量/设备/稳定货架绑定不能硬编码或依赖显示名。
- **选择**：`InventoryRecord` 保存 quantity/reservedQuantity/totalCostCents，`InventoryContainer` 分 warehouse/shelf；采购只入仓库，转移仅仓库↔货架，货架→仓库只移未预留量；每次入库累加实际总成本，出库/转移/售出按 `floor(totalCost×take/qty)` 分摊（BigInt 中间值），取尽返回全部剩余成本，最后一件结清归零，余分留剩余库存；转移成本随货原样进目标，不写账本/不扣现金。新增正式 `shops.json` 并列为 manifest 必要集合：shop_main/region/level/初始设备/warehouseContainerId/三货架稳定交互点ID/容量200与40/价格边界；校验引用等级、设备、区域、type=shelf 交互点、独立容器ID、价格边界覆盖参考售价；`GameConfigRegistry` 冻结只读，初始资金仍唯一来自 balance。`GameRuntime.economy` 跨场景同实例；HUD 只读显示钱包/总库存，金额字符串格式化只放表现层。
- **备选**：直接把配置进价当库存成本/按批次 FIFO/保质期批次（本任务明确不实现）；四舍五入分摊（余分可能丢失/多出）；容量按 SKU 数或硬编码（不符按件数配置）；每店价格直接写 ItemDefinition（污染静态配置）；货架按显示名绑定（显示名可改）。均不采用。
- **原因**：数量与成本守恒可逐笔核对，门店配置稳定ID支持未来多店/内容扩展；HUD 仅用于证明运行时接入，不提前实现 TASK-006 UI。
- **影响**：库存查询返回冻结记录，所有变更走用例；未来批次/FIFO/保质期需扩展记录与成本策略并迁移快照。当前 summary 的剩余库存价值是查询时点当前值，不是历史日末回溯；完整财务报表后续需流水/日结。完整案例规范表列数值按规则解释为结算前状态，结算后结果请架构师确认。
- **是否需要用户确认**：会计口径解释已在交付报告提请架构师确认；其余为授权范围内实现，待审查。

## ADR-020 TASK-005 经营快照独立 v1、严格恢复且不破坏旧 SessionSnapshot

- **日期**：2026-12-18
- **状态**：已实施；待审查。
- **问题**：经营状态需可序列化恢复，但完整存档/平台存储属后续；损坏快照、重复交易、钱包与账本不符、预留与订单不符不能被静默接受。
- **选择**：`EconomySnapshot v1` 独立包含 shopId/shopLevel/equipmentIds/wallet/actual prices/containers+records+reserved+cost/orders/ledger/transactions 幂等记录；`exportSnapshot` 只输出纯 JSON 副本；`restore(raw, config)` 全量严格校验：版本/类型/引用、非负/安全金额、容量、零库存无成本/预留、订单状态/行/货架/重复、在途订单预留合计等于库存 reserved、账本字段关系/时间/唯一、钱包=初始资金+账本cashDelta、幂等记录唯一/与账本/完成订单一致等，任何错误抛 `INVALID_ECONOMY_SNAPSHOT`。实际零售价必须完整覆盖当前配置全部商品且无重复/未知，缺失即拒绝，不静默补默认值；未改 `SessionSnapshot v1`，未接文件/微信存储。
- **备选**：把经营状态塞入旧 SessionSnapshot（破坏已验收格式）；JSON parse 后信任类型（坏状态可继续运行）；完成交易不保存幂等记录、靠订单状态防重（员工/重放难统一）；本任务接本地存档（范围外）。均不采用。
- **原因**：独立快照降低对已验收会话格式风险，严格恢复把守恒/预留/账本不变量当数据契约，TASK-012 可再统一完整存档与迁移。
- **影响**：快照随账本/幂等记录增长；未来字段扩展需显式版本迁移；配置新增商品后旧经营快照会因缺少该商品实际售价而被明确拒绝，内容迁移/默认价补全策略留 TASK-012 完整存档版本迁移，不在本任务静默处理。无平台依赖。
- **是否需要用户确认**：否；授权范围内实现，待审查。

## ADR-021 TASK-006 经营界面以纯控制器+统一弹窗接入应用用例，并针对微信运行时适配

- **日期**：2026-12-18
- **状态**：已实施；138/138测试、typecheck、validate:content、H5真实完整闭环、微信最终构建真实完整闭环通过；待架构师审查/制作者试玩。
- **问题**：经营规则需可读可触达的灰盒界面，但不能把业务计算/状态复制进 Cocos 节点；多弹窗需要统一暂停/输入/关闭；微信小游戏构建的 Babel/系统胶囊有与 H5 不同行为，仅 H5/构建成功不足以证明可玩。
- **选择**：`ShopUiController` 纯 TS 持有弹窗状态、采购/补货/价格草稿、稳定UI请求ID、试营业顾客独立规则/订单ID/小票、反馈；所有写操作仅调用 TASK-005 应用用例，视图只读派生数据。`ShopView` 用 Cocos 灰盒节点渲染并转发触摸；`ModalController` 统一全屏遮罩、居中面板、标题、常驻关闭、按钮/文字/矩形与整体内容重建。打开取得唯一 `shop-ui-modal` 暂停令牌并清输入，关闭仅释放自身令牌；Escape/触摸关闭，收银关闭取消未完成订单释放预留。试营业规则只在控制器，按配置顺序取首个可用货架库存、数量 min(4,available)，不进入经济核心、不按名称分支，TASK-007 可替换。
- **微信适配选择**：① 经营核心 `cloneDraft` 不用 Map/Set 展开语法，显式 `Map.forEach`/`Array.from`，避免 Babel `[].concat(map)` 误当数组；② 遮罩作为独立下层兄弟 `ShopModalDimmer` 监听触摸，不当作按钮祖先，避免微信优先命中全屏遮罩；③ 关闭按钮左移至 `width/2-190` 避开右上系统胶囊。最终微信构建真实完整交易验证 BigInt、采购/转移/结算及关闭触摸。
- **备选**：每个面板各写一套暂停/遮罩（易漏锁/重叠）；界面直接改 ShopEconomy 字段（绕过原子/幂等，拒绝）；试营业规则写进核心或按商品名（污染/不可扩展）；只验证H5与构建成功（无法发现Babel/遮罩/胶囊问题，拒绝）。均不采用。
- **影响**：新增经营界面复用 ModalController/ShopUiController；纯逻辑测试覆盖U01–U14，Cocos节点/触摸由H5/微信实际运行验证。微信紧凑横屏 HUD 信息较密、底部引导接近下缘，留待制作者试玩/真机适配；订单/采购请求ID仅会话内递增，未持久化；无新配置/存档格式。详见 TASK-006.md。
- **是否需要用户确认**：否；授权范围内实现，待审查与制作者试玩。
## ADR-022 正式采用统一资金账户与试玩后经济/成长设计基线

- **日期**：2026-12-18。**状态**：CONFIRMED 长期方向；TASK-006A 仅落体验优化与初始资金1000元，其他 DEFERRED。
- **背景**：首轮试玩确认技术闭环可行，但重复点击、操作慢、正向反馈与长期动力不足。架构师与制作者确认设计基线与路线调整。
- **选择**：全游戏一个资金账户，经营与生活共享，后台账本区分用途；从功能/资金数字堆叠转为减少无价值重复劳动、增加有决策价值的经营、收益改善生活。路线 TASK-006A→007真实顾客→008员工→008A费用→008B成长→009事件市场天气生命周期→010生活→011关系剧情→012存档；CONFIRMED方向/PROPOSED方案/TUNING数值，本阶段不实现。原3000元/128作为显式历史回归fixture；正式配置1000元/192。
- **影响**：GDD/MVP/ARCH/DATA_SCHEMA/ROADMAP/新增设计文档为准，不依赖聊天；未来Schema不冒充现行。**待确认**：长期细节及数值待后续试玩/任务细化。

## ADR-023 TASK-006A 通用滑条/库存状态组件，拖动先草稿后确认

- **日期**：2026-12-18。**状态**：已实现待审查与第二轮试玩。
- **问题/选择**：集中 StockStatus（缺货红/不足橙/充足绿/已满蓝+文字）；滑条整数数量映射。采购上限综合资金/容量/其他草稿；补货上限 min(仓库可用,货架剩余)，一键补满一次 TransferStock；价格范围按参考价 min=floor(ref/3)、max=2*ref，草稿只预估毛利，±0.01分可超出滑条精调，确认才 SetRetailPrice，低价警告不阻止合法促销，锁价订单不变。ModalController.addSlider 独立节点、命中高度≥56，MOVE只改自身/草稿，END/CANCEL后刷新；阻止冒泡不驱动摇杆/不破坏暂停。首次销售根据真实历史首笔sale推导，下一笔恢复普通反馈，不建成就持久化。
- **备选**：采购与补货各写一套、拖动直接核心/每次MOVE重建、全商品固定价格范围均拒绝。**影响**：只改展示/控制器/正式配置与测试；核心算法不动，无新存档。**待确认**：范围/快捷档/低库存阈值均为 TUNING，待第二轮试玩。
## ADR-024 TASK-007A 顾客模拟独立于表现与经济，统一时钟逐分钟驱动

- **日期**：2026-12-18。**状态**：IMPLEMENTING，待审查/运行验证。
- **问题**：真实顾客不能只是定时销售按钮；需确定性、跨场景、暂停一致、价格/库存/预算真实影响决策，同时本阶段不能自动销售或提前做地图/收银。
- **选择**：纯TS `CustomerSimulation` 仅读报价并消费 Session 随机流；`GameRuntime` 单实例，Bootstrap 按已推进游戏时钟同步；逐绝对分钟事件路径使单次/分段一致。需求与计划分离，计划只快照生成时交易价格/可售量，不预约库存。价格阈值用整数基点 BigInt；策略接口默认中性10000Bps，可替换测试。四正式原型TUNING及生成规则为配置。随机状态仍唯一归 Session。
- **备选**：直接写订单/销售按钮（越权/伪造收入拒绝）；在 Cocos update/现实时间生成（不可复现/暂停跨场景破坏拒绝）；另建RNG（双状态分叉拒绝）；固定商品名硬编码偏好（配置扩展失败拒绝）。
- **影响**：新增纯领域/应用适配/调试/测试与两配置；不改经济和导航算法。阶段债务：快照恢复校验仍待加严、完整CU基准仍需补齐、地图表现/订单预留/收银/员工/动态市场均未实现。**待确认**：正式原型/阈值/时间参数待后续试玩。

## ADR-025 TASK-008C 经营账单复用统一费用事务、布局按可用空间重构与 V0.2 Alpha 最小 TUNING

- **日期**：2026-12-20。**状态**：IMPLEMENTED_PENDING_REVIEW（H5 1280×720/1400×600 实图、12种子14日模拟、自动化 41文件223项）。
- **问题**：采购/收银/咨询旧布局在 1280×720、1400×600 真实出现标题/信息/购物车叠字，以及咨询横条遮货架标题；玩家需要在经营报告看到“下一次工资/房租、已付/待付/逾期、手动补缴”，但又不能新建第二套账本/钱包或把大面板塞到主 HUD；旧费用 TUNING 使正常经营 12/12 种子必然逾期。
- **选择（FIX-01）**：采购信息行下移并独立；采购清单改按可用高度分页的单行行布局（1280×720/1400×600分别2/3页），不靠缩主字号；顾客咨询改为右上 `咨询 N` 按钮（0隐藏）+点击展开问题面板（复用 `CustomerConsultationService` 待答接口、同一 answerOldest）；正式收银按正常/矮屏两套纵向间距，活动明细最多3/2条+总额仍全取，1400×600（Canvas 1280×559.37）隐藏进度条/成长行、保留关键操作。布局是表现层派生，不改业务规则。
- **选择（FIX-02）**：只在正式收银台增加 `checkout|bills` 页签；`getOperatingFinanceView` 从同一 OperatingFinance 账单/汇总派生下一次到期、状态（upcoming/pending/overdue/paid）；`payOperatingBill` 只转 `OperatingFinance.payBill(billId, nowAbs)`，继续使用 PayOperatingExpense 钱包/账本/幂等事务，未新增钱包/账户/规则。下一次费用优先最早未付；未生成时按 FinanceRules 推导并跳过已提前付清的当日账单日。报告最大展示未付4+已付2，其余用规则提示，避免列表溢出。
- **选择（TUNING，Alpha 暂定）**：`employeeDailyWageCents 6000→1000`、`dailyRentCents 12000→1000`；学生/普通居民容忍度下限→10000，节俭型7500–9500→10000–11000。依据：旧租+工资180元/日是正常期日毛利21.5元的8.4倍、12/12种子D6房租逾期；旧容忍度参考价下正常期价格过高离店35.1%。调参后12种子14日：成交27.5/日、毛利32.16、净+13.60、期末钱包1044.1、逾期0、12/12结清；未改资金/时间/客流/价格/收银/升级/核心规则。详见 [ECONOMY-BALANCE-V0.2-2026-12-20](design/ECONOMY-BALANCE-V0.2-2026-12-20.md)。
- **备选（拒绝）**：新开第二个钱包/第二条账本/在UI里扣款；只在主HUD加一个大面板；缩小字体塞下所有购物车行；用加初始资金/推迟首账单/加客流/降价/改核心收银时长来“隐藏”经济亏损；不处理宽限/逾期就强制破产/清账。均未采用。
- **影响**：经营规则、账本/库存核心不动；新UI需继续遵守 `ShopView` 只读派生+控制器调用应用用例的边界。TUNING 为Alpha试玩基线，后续可仅改配置回滚/调参。4条H5证据/截图与实测边界在 [TASK-008C](tasks/TASK-008C.md)。微信/真机未验证，006B–008C状态保持IMPLEMENTED_PENDING_REVIEW。

## ADR-026 TASK-008D 咨询绑定顾客生命周期，调试收纳与补货/定价分页

- **日期**：2026-12-20。**状态**：IMPLEMENTED_PENDING_REVIEW（49文件250/250、H5实图；待人工验收）。
- **问题**：008C 实机中咨询 pending 累积到 33/35/38，而活跃顾客上限 6；旧请求未绑定顾客生命周期，且可能对离店顾客回应。同时顾客调试占据地图、引导常驻底部、货架补货与定价混在一页，“可补货”在货架已满时仍列商品，缺少高价/参考/低价的对照。
- **选择**：① 请求字段增加 `expiresAtMinute/closedAtMinute/status pending|answered|expired`，快照升 v2；每名顾客一生最多一条、每时刻最多一条 pending、在店且 `browsing/walking_to_shelf/selecting` 才可生成；到 12 分钟耐心或顾客 `leaving`/消失即过期，历史有界 200，answered/expired 不计 pending；玩家只在杂货店当前区域可回应，员工仅在岗且 `consultation` 任务可 `answerOldest`。② 回答成功统一调用 `CustomerStoreSimulation.applyConsultationHelp`，浏览中延长 `browseUntilMinute`，已选购/候队延 `patienceDeadlineMinute`，加成 6 分钟并受当前状态上限+60 封顶；不改价格/需求/预算/订单。③ 原地图 `顾客调试(C)` 移入 `调试 ▾ → 顾客调试面板`；修复 `CustomerDebugView` 的 `toggle` 字段遮蔽方法，面板下移并加关闭；新引导仅阶段短句，首次真实成交后为空。④ 货架拆 `restock|price` 页签；`restockable` 还要求 `remainingCapacity>0`，满货架显式提示仓库待上架数且保留下架入口/详情。⑤ 价格对照固定 12 种子×14 日、120%/100%/80% 参考价，仅 SetRetailPrice，复用生产模拟。
- **备选（拒绝）**：简单每帧清空 pending 或按上限截断（丢失历史/无法解释过期）；回答只返回文字不改真实顾客（无行为后果）；把顾客调试永久删除（失去灰盒调试）或继续常驻；满货架时仍把仓库有货列可补货（误导）；为了对比结果改需求/价格核心（污染基线）。
- **影响**：新增 2 个配置字段（TUNING，旧内容缺省回退 12/6）；咨询快照 v1 被 v2 明确拒绝；完整存档只接受 v2；未改正式时间/经济/收银规则。006B–008D 保持 IMPLEMENTED_PENDING_REVIEW，微信/真机未验证。详见 [TASK-008D](tasks/TASK-008D.md)。
- **是否需要用户确认**：否；授权范围内小范围修复。

## ADR-027 TASK-012A 最小统一存档：单槽 + 上一份有效备份，全量校验后替换 runtime

- **日期**：2026-12-20。**状态**：IMPLEMENTED_PENDING_REVIEW（49文件250/250、H5实测；待人工验收）。
- **问题**：现有 Session/Economy/Customer/Consultation 等各自有独立快照，但没有统一完整存档、开始/继续、备份和失败恢复。存档不能读现实时间、不能序列化 Cocos 节点/暂停令牌/UI 草稿，不能在事务半完成时捕获，更不能恢复一半污染当前世界。
- **选择**：① `application/save` 定义 `GameSaveSnapshot v1 {schemaVersion,saveId,contentVersion,configFingerprint,savedAt,session,navigation,economy,customerSimulation,checkout,employee,finance,consultation,uiSequences?}`；`savedAt` 仅展示。`configFingerprint` 为纯 TS FNV-1a 64，覆盖全部注册配置（含 consultation 字段）。② `SaveSlotStore` 用 `SaveStoragePort`（Cocos 侧仅 `CocosSaveStorage` 使用 `sys.localStorage`），默认两个 key `main.v1`/`backup.v1`；先校验新快照 → 旧 main 有效才写 backup → 写新 main；写失败回滚且保留旧备份；`inspect/tryLoad` 单槽报错不抛/可回退；`load` 无有效档明确抛 `SaveSlotError`。③ `GameRuntime.restoreFromSave` 先构建全新 runtime（含适配器补齐基础顾客恢复的两处缺口）再逐 section 对回原快照并断言无暂停，全部通过才替换 current；`CheckoutService/EmployeeAutomation` 扩展在途状态/序列；恢复传入 `syncStation=false` 保留员工收银，仅结束结算一次。④ UI：`GameBootstrap` 开始菜单 + `SaveMenuView`；手动保存二次确认覆盖；玩家在收银台/试营业订单未结时阻止；5 游戏分钟、关闭弹窗、切后台/卸载前在安全条件自动保存；恢复按区域切场景，清空旧草稿/输入/暂停令牌，应用 `uiSequences` 防 ID 冲突。⑤ UI 草稿、反馈、最近回执、滑条比例、弹窗阶段不存；`saveId` 默认 `save-<savedAt UTC>`。
- **备选（拒绝）**：把多个旧快照散落 localStorage 各自加载（无法同一时点/易部分恢复）；保存 Cocos 节点或暂停令牌；缓存原对象引用不重新校验；覆盖前不做备份或永不回滚；创建第二份等级/设备权威（重复 ShopEconomy）；云存档/账号/多档/自动迁移。
- **影响**：新存档 schema 1 无迁移，内容版本/configFingerprint/schema 不匹配明确拒绝；本地单档+一备份，无云/跨设备；后续字段变化需新版本和显式迁移。新增保存 16 项测试；H5 已验证继续、覆盖、坏档回退、不兼容提示、新游戏不继承。详见 [TASK-012A](tasks/TASK-012A.md)。
- **是否需要用户确认**：否；按架构师授权实施，等待验收。


## ADR-028 FINAL-03/04/05/06 自动保存60分钟合并、离岗/升级/员工在途与V0.2 fixture

- **日期**：2026-12-20。**状态**：IMPLEMENTED_PENDING_REVIEW（FINAL-01~07；49文件250/250、H5计时与截图）。
- **问题**：5游戏分钟=约3.1秒写一次完整快照，未来数百商品/剧情会放大序列化与校验成本；短时间连续操作/切后台会重复请求；升级成功发生在收银台弹窗暂停内，员工在途又必须可存，需要明确安全条件；未来迁移需要合法旧档 baseline。
- **选择**：① 周期 `AUTO_SAVE_PERIOD_MINUTES=60`；以 `autoSaveRequested` 队列 + `AUTO_SAVE_COALESCE_MS=1800` 墙钟冷却，在 `update`（包括暂停分支首部）调用 `flushAutoSave`；`ShopView.onChanged`、`initializeScene` 末尾、`closeShopModal`、`handleAppHide`、`handleBeforeUnload` 请求 force 保存。② 拒绝：存档菜单打开、场景切换中、玩家在途收银（operator=player&&active!=null）、试营业 pending；允许员工在途与玩家在台空闲（active=null，升级成功场景）自动保存，快照保留 `occupiedBy=player`，手动保存的“在台即阻止”保持。③ 满货架 `ModalController` 按钮/滑条加 `disabled` 真禁用，ShopView 全部补货控件用 `canRestock=detail.maxRestockQuantity>0`，controller 打开数字编辑器也同步拒绝。④ 合法 V0.2 fixture：`tests/fixtures/save/v02-alpha-save.json` + `V02AlphaSaveFixture.test.ts`；未来迁移以此旧档回归，当前仍明确拒绝不兼容，不新增迁移器。
- **备选（拒绝）**：继续5分钟/每次操作都无条件同步写；用防抖隐藏但间隔仍5分钟；用setTimeout而不用统一 update 导致页面卸载/暂停时丢失；在台一律不存导致升级成功要等离岗；重构存储系统或加入迁移引擎（超范围）；把 fixture 写入 H5 localStorage 作为“默认存档”（不属于代码交付且可能覆盖玩家进度）。
- **影响**：保存更稀疏但重大操作/升级/离岗即时；`DATA_SCHEMA` 保存时机与 `TASK-012A` 说明已更新，旧初版5分钟为历史；fixture 随配置 fingerprint 变化会测试失败提醒更新，无自动迁移。H5 仅在127隔离 origin 做破坏性测试，不覆盖试玩存档；最终 localhost 干净开始菜单。
- **是否需要用户确认**：否；在架构师 FINAL-01~07 授权内。

## ADR-029 TASK-009C 统一存档升 schema v2：`worldEvents` 加法升级、v1 只读升级与事件运行态

- **日期**：2026-12-23。**状态**：代码/自动化完成（57 文件 306/306、typecheck 0 为主代理实测）；H5/最终验收待主代理回填（未 DONE）。
- **问题**：事件系统需要把活动事件、已触发记录、冷却、历史、实例序号完整保存并可精确恢复，不能恢复后重触发/重抽随机；同时既有的 V0.2 Alpha 合法存档（schema v1，`v02-alpha-save.json`）与已验收的 v1 校验/迁移边界不能被破坏，也不能为了事件让旧档全部失效。
- **选择**：① `GameSaveSnapshot.schemaVersion` 升 2，根新增必填 `worldEvents: WorldEventRuntimeSnapshot`（`schemaVersion:1,lastProcessedMinute,eventSequence,activeEvents,firedOccurrences,cooldowns,history`）；不含 RNG/定义/函数；RNG 仍唯一存于 `session.random`。② v1 旧档读取时**内存加法升级**：根字段仅为 v1 允许集合时构造 `{...raw, schemaVersion:2, worldEvents:createEmptyWorldEventRuntimeSnapshot(session 当前分钟)}`，不重放旧时段、不重抽、不改写任何 v1 section；原始 fixture 保持 v1 不修改，`V02AlphaSaveFixture` 断言升级结果与完整恢复。③ 未知/非法：旧 Alpha 形态（`state/rngState/gameVersion`）、其它 `schemaVersion`、v2 缺 `worldEvents`/未知根字段、`worldEvents` 内部不合法一律明确拒绝；内容版本/指纹仍拒绝。④ 统一校验新增 `worldEvents.lastProcessedMinute === session 当前分钟` 跨域对齐；恢复走 `restoreWorldEventRuntime` 并逐 section round-trip。⑤ `world_events.json` 不进 `configFingerprint`、不在 `configs/manifest.json` 集合；事件按 `eventId` 语义兼容，未知 eventId 保留记录不执行效果。
- **备选（拒绝）**：把事件状态塞进 `session`/`consultation` 等既有 section（耦合/破坏 v1 语义）；新增独立事件存档文件/第二槽（与统一存档分裂）；改原 fixture 为 v2 或让 v1 失效（丢失旧档基线）；把 RNG 复制进事件快照（双随机源分叉）；v1 升 v2 时补算历史事件或补掷随机（改写玩家历史/不可复现）；提供 v2→v1 降级（无需求且易丢事件状态）。
- **影响**：v1 档首次继续后下次保存写为 v2；旧程序只认 v1 会拒绝 v2（单向升级），回退依赖升级前备份/副本。`contentVersion` 仍 0.1.0、configs 无新增集合。迁移测试 +1（`GameSaveSnapshotValidator`）；详见 [TASK-009C](tasks/TASK-009C.md)、[DATA_SCHEMA](DATA_SCHEMA.md) 末节、[EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md) §10。
- **是否需要用户确认**：否；架构师授权批次内实现；若 Codex 架构师要求不同迁移/版本策略，再按反馈修订。

## ADR-030 TASK-009C 事件只做声明式白名单：六效果真实读取、叠加/优先级/冷却与 Session 确定性随机

- **日期**：2026-12-23。**状态**：代码/自动化完成（事件相关 10 项 + 既有存档/经济回归通过）；H5/最终验收待主代理回填。
- **问题**：事件必须真正改变经营（需求/价格接受/顾客生成/客流/供货）而不是只显示横幅，同时不能执行任意脚本、不能直接改钱/库存/订单、不能另建随机源；多事件同时生效需要确定规则；不能让 V0.2 首两日基线被示例事件改变。
- **选择**：① 内容 JSON-only：包/事件/触发/条件/效果全部精确键校验、范围/引用/脚本标记拒绝；触发器 `scheduled`（季内 `dayRange[0]` 日 `startMinuteOfDay`，每游戏年一次；`dayRange[1]` 仅校验/展示/triggerKey）或 `random`（绝对分钟 `minute%checkIntervalMinutes===0`；priority 降序/eventId 升序；条件不满足/活动/冷却不掷骰）；条件 4 种 AND；效果 6 种白名单（`category_demand_multiplier`、`item_demand_multiplier`、`category_price_acceptance_multiplier`、`customer_spawn_multiplier`[可选 archetypeId]、`shop_footfall_multiplier`、`supplier_availability`[0/1]）。② 真实读取：`EventAwareCustomerDemandPolicy` 实现 `CustomerDemandPolicy` 新增可选钩子（类别需求、生成概率、原型权重）并复用 `assess`（商品需求、类别价格接受），`CustomerStoreSimulation` 与旧 `CustomerSimulation` 均读取；`ShopUiController` 经注入 provider 在 `openPurchase`/`submitPurchase` 前重读停供；`supplier=0` 任一即停供，`value=1` 不覆盖 0。③ 叠加：同类型同 target 倍率相乘（每步 round 到整数 bps、clamp 0..1e8）；整体生成概率 = footfall × 无原型 spawn；有 archetypeId 的 spawn 仅乘该原型权重；priority 只影响 HUD/随机顺序/历史顺序，不改结果。④ 随机：只用 `GameSession.xorshift32-v1`（`nextUint32` 注入），事件不存 RNG；恢复不抽；定时不消耗随机。⑤ 冷却从结束时刻起算 `cooldownDays×1440`；历史 ≤100、`firedOccurrences` ≤400、活动/冷却快照 ≤200；到期恢复基线并写历史。⑥ 三示例起始日选春季第 5/8 日、夏季第 1 日（避开春季第 1–2 日）；运动会只使用现有饮料/零食需求与学生原型权重，不伪造“运动用品”分类。⑦ 运行时快照校验不要求 eventId 仍在当前包（内容删改兼容）。
- **备选（拒绝）**：事件脚本/表达式解释器（安全/可测性差）；事件直接发钱/改库存/写订单（绕过事务/幂等/账本）；按商品/角色名写特例（违反内容扩展）；把类别需求同时乘入商品权重或自动下钻父分类（改变既有顾客模型，本批不做）；新建事件 RNG 或每次检查都掷骰/条件不满足也消耗随机（双源/不确定）；仅做 HUD 展示不接顾客/采购（未达“真实事件系统”）；让三示例落在春季第 1–2 日（会改变 V0.2 存档/经济回归基线）。
- **影响**：新增 `domain/events`、`application/events`、`infrastructure/events`、`presentation/events`；`CustomerDemandPolicy` 只增可选钩子，缺省中性 10000；`ShopUiController` 只增可选构造参数，旧调用兼容；经济/收银/员工/顾客状态机规则未改；已知限制（父分类/跨层聚合未做、类别需求只影响类别选择、每步舍入、停供只覆采购入口、事件包非法时启动沿配置失败路径而非回退内置包）见 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md) §12；Event Studio 与运行时两套校验边界差异（>8 条件、条件值上限等）待主代理/Codex 确认。
- **是否需要用户确认**：否；架构师授权批次内实现；若 Codex 架构师要求调整效果语义/叠加/随机，先回写设计文档与测试再改代码。H5 截图/反馈待主代理回填。

## ADR-031 TASK-009B Event Studio 作为独立纯静态工具，不嵌入游戏、不读写游戏存档

- **日期**：2026-12-23。**状态**：工具/测试/截图完成（Node 56/56 实测；浏览器冒烟 27 项按工具 README 记录）；接入正式游戏的 H5 验收待主代理回填。
- **问题**：需要非程序作者也能创作/校验/预览事件，并产出可交给运行时的 JSON；若把编辑器塞进 Cocos 游戏内或让它直接读写存档/资源，会引入构建依赖、污染正式存档、扩大微信/真机兼容面，且运行时与工具难以独立验证。
- **选择**：① 独立目录 `tools/event-studio/`：原生 HTML/CSS/JS 静态页，零依赖/零构建/零外网/CDN/外部字体/外部图片；无 `eval`/`Function`/动态脚本；不 import 游戏代码、不启动 Cocos、不读写 `assets/`/`tests/`/存档。② 打开方式：`python3 -m http.server 7459`（不占 Cocos 7456）或双击；剪贴板在 localhost 可用。③ 草稿只写单一 `localStorage` key `town_shop.event_studio.draft.v1`（工具内部格式，不是契约）；导出 UTF-8 JSON（单事件/数组/包/整包）；冲突导入提供副本/覆盖/跳过；不静默丢数据。④ 隔离试跑台：固定 60 分钟步进、长区间放大步长并保留关键节点、静态条件上下文、固定种子 `seed→FNV-1a32→mulberry32`；明确标注“隔离测试会话，不读写游戏正式存档”；不是运行时，结果不预测正式游戏随机。⑤ 契约与三示例同运行时对齐，但两套校验实现独立；已登记边界差异（Studio 条件无上限/值无上限、interval 5–1440、visuals ≥3 字符、Unicode 计数；运行时为最终关卡）。⑥ 导出后需人工落盘 `assets/resources/events/world_events.json`、Creator 重新导入并重启预览；不自动写入。
- **备选（拒绝）**：把编辑器做成 Cocos 场景/游戏内面板（需构建/资源/存档耦合，远超本批）；工具直接写 `assets/resources/events/` 或游戏存档（越权/不可控）；引入 React/Vite/CodeMirror 等依赖（无必要/离线风险）；共享运行时代码或让试跑直接调用运行时（跨 Cocos 依赖/构建复杂）；让 Studio 校验完全等同运行时（本轮未做，差异已登记待统一）。
- **影响**：新增 `tools/event-studio/{index.html,styles.css,schema.js,app.js,README.md,tests/}`；不改主工程代码/测试/文档/配置、不占用 Creator 预览端口；`tools/event-studio/README.md` 为完整使用说明；3 张截图复制到 `docs/evidence/TASK-009/event-studio-*.png`；已知限制（仅 Chrome 159 headless 验证、剪贴板安全上下文、单份草稿、无撤销/排序/历史、预览为简化模型、图标不渲染真图）见 [TASK-009B](tasks/TASK-009B.md) §9。
- **是否需要用户确认**：否；架构师授权批次内实现；条件上限等边界差异是否统一（改 Studio 或放宽运行时）待主代理/Codex 确认，本次只记录未擅改。

## ADR-032 TASK-009A/D 原创像素风 pixel-v1：程序化生成、统一规范、1:1 对齐与逐项可回退接入

- **日期**：2026-12-23。**状态**：美术资源/258 项校验/样张完成；代码接入完成（typecheck 0、306/306 主代理实测）；H5 实图与最终验收待主代理回填。
- **问题**：灰盒占位不符合“温暖县城模拟经营”的最终视觉方向；需要真实原创、风格统一、可重复生成且能实际进入 Cocos 的像素美术；外部素材/AI 图/字体有版权与风格风险；美术接入不能改碰撞/经济/存档，也不能因缺图导致游戏不可玩；H5 实机尚未验证。
- **选择**：① 原创程序化：`art-source/pixel-v1/` 用本地 Python + Pillow 12.3.0 + numpy 逐像素/硬边绘制，不使用下载/临摹/AI 生图/外部字体；游戏 PNG 不烧录文字；`generate_art.py` 可重复生成并输出 manifest/contact sheet/qa-report；`scene_old_street.png` 由主代理补全、美术脚本只校验登记。② 统一规范：暖色县城日常（奶油米黄/暖木/深青灰/柔绿/砖红/淡蓝，中低饱和）；3/4 俯视；角色约 2.4 头身、左上暖光、深青灰描边；场景按 `locations.json` 世界坐标 1:1 对齐（`image_x=world_x`，`image_y=regionHeight-(world_y+height)`）；6 角色 8 方向×2 帧（列 `down,down_left,left,up_left,up,up_right,right,down_right`；行 idle/walk；48×72/格）；13 图标 32×32；UI 7 件（panel 9-slice、按钮 4、hud_bg、title_bg）；商品 4×2。③ 真实接入：`assets/resources/art/` 36 PNG 由 Creator 导入；`PixelArtLibrary` 预加载 36 帧并切帧，逐项判空；`WorldView` 场景底图+玩家 8 方向 idle/walk；`CustomerWorldView` 按原型角色表+位移方向；`EmployeeWorldView` 正面 idle；`WorldEventBannerView` 事件图标；`ClockDebugView` `hud_bg`+`icon_clock/money`+描边；`ModalController` `panel_bg` 9-slice（运行时 inset 28）；`SaveMenuView` 标题状态且视口 ≥920×480 用 `title_bg`+右侧品牌字，游戏内存档不显标题背景；缺资源逐项回退旧灰盒/旧布局，不阻断核心玩法或事件。④ 接入范围诚实记录：按钮 4 贴图、其余 8 图标、6 头像、`products.png` 已加载但当前未消费；不做 walk 帧内循环动画、不做音频/粒子/天气画面。
- **备选（拒绝）**：下载/临摹外部素材或 AI 生图（版权/原创要求）；直接在主工程内嵌绘图脚本（Cocos 运行时无 Python/Pillow）；一次性全 UI 重写（风险大/超范围）；缺图即抛错阻断（美术不能成为玩法单点）；把头像/商品图集/按钮一次性硬塞进所有界面（缺少对应 UI 载体/未经验证）；改 `locations.json` 适配美术（本末倒置，应为美术对齐地图）。
- **影响**：新增 `art-source/pixel-v1/`、`docs/art/ART-STYLE-GUIDE.md`、`assets/resources/art/` 36 PNG（+`.meta`）；主代理补全 `scene_old_street.png` 与 `scene_old_street_lead.py`；不改碰撞/经济/存档/构建配置；H5 截图/缺图回退实测/微信真机未验证；`panel_bg` inset 28 与指南建议 24 的差异、hitbox 对齐、hud 拉伸、帧行序等需 H5 实图复核；视觉验收待用户/主代理。
- **是否需要用户确认**：视觉风格与最终验收需主代理/用户确认；本 ADR 仅登记已实施的技术/美术选择与限制。

## ADR-033 TASK-008E 存档安全门禁精细化与阶段诊断：修误判与提示，不降级校验/不绕备份

- **日期**：2026-12-23。**状态**：代码/自动化完成（008E 新增 45 项 + `GameSaveSnapshotValidator` +1；全量 57 文件 306/306、typecheck 0 为主代理实测）；H5 用户现场根因与最终验收待主代理回填（未 DONE）。
- **问题**：用户反馈 H5 存档“一直显示保存错误”。代码审查证实：旧 `manualSaveBlockReason()` 以 `operatorId==="player"` 一概阻止手动保存（不区分 `active` 是否为空），玩家在台空闲（`occupiedBy=player, active=null`，如完成收银后留台/升级自动保存后）会被永久报“保存失败”；安全阻止与真实存储失败都笼统显示“保存失败”；普通经营弹窗打开时无法打开存档菜单且自动保存周期被跳过；存储异常缺少阶段/原始错误码。用户实际现场（是否正是上述误判，或另有配额/旧档/内容不匹配等真实失败）未随反馈提供、未能重放；主代理 H5 根因证据待回填。
- **选择**：① 新增纯函数 `SaveSafetyPolicy.evaluateSaveSafety(ctx,"manual"|"auto")`，手动/自动/菜单提示共用；优先级 `SCENE_TRANSITION_PENDING > TRIAL_ORDER_PENDING > PLAYER_CHECKOUT_ACTIVE > CHECKOUT_OPERATOR_UNKNOWN > SAVE_MENU_OPEN(auto)`；普通经营弹窗非阻碍（`shopModalOpen` 只影响提示）；玩家在台空闲、员工在途、已离岗、普通弹窗内均允许；玩家真正在服务（`operator=player && active!=null`）、未结束试营业订单、场景切换、自动保存时存档菜单打开仍阻止；`activeCheckout` 但操作人未知保守阻止。② 新增 `SaveDiagnostics` 7 阶段（safety_guard/snapshot_capture/serialization/snapshot_validation/storage_backup/storage_main/rollback）与 `SaveAttemptRecord(saved|blocked|failed)`；`SaveSlotStore.save` 标注阶段/原始错误码/回滚失败，保留原 `code/message` 与备份/回滚顺序；界面失败显示 `保存失败 [stage] code：message`，安全阻止显示 `未保存 [safety_guard] code：message`；`getLastSaveDiagnostic()` 可查最近一次（成功/阻止/失败）。③ 经营弹窗头部（`ModalController` 新增 `headerAction`，仅 `ShopView` 传入）加紧凑「存档」按钮；`openInGameSaveMenu` 可在经营弹窗上叠加，独立 `save-menu` 令牌，关闭只释放自身，原弹窗与 `shop-ui-modal` 保留；快照仍不含 UI 草稿/暂停令牌/阶段。④ 覆盖确认：已有有效主档先进入确认态，过期/重复确认不直接落盘（代码路径；H5 实点待回填）。⑤ 自动保存统一走策略（周期 60 分钟/1.8s 合并/FINAL 触发点不变），周期请求不再因暂停/普通弹窗无条件跳过；被阻止的请求保留 pending 待安全时机，失败每次尝试只报一次。⑥ **不降级**：`validateGameSaveSnapshot`、`configFingerprint`、内容版本、跨域校验、备份与回滚均未放宽；不改 `SaveSlotStore` 槽位/key/存储模型；不清用户 localStorage；不动 V0.2 fixture。
- **备选（拒绝）**：直接把在台一律改为允许（玩家真正在途收银/试营业未结时可能捕获半截状态）；放宽校验或忽略坏档让保存“看起来成功”（丢数据/破坏账本）；自动清档/重建 key（销毁用户进度）；只在提示里加“请关闭弹窗”而不解决普通经营弹窗/在台空闲场景（用户仍无法保存）；重构为多档/云存档（超范围）；把真实存储失败也归因于误判掩盖（必须由 H5 根因证据区分，真实失败保留诊断与备份回退）。
- **影响**：新增 `SaveDiagnostics.ts`、`SaveSafetyPolicy.ts`、`SaveSlotStoreDiagnostics.test.ts`、`SaveSafetyPolicy.test.ts`、`SaveDiagnostics.test.ts`、`UnifiedSavePlayerIdleCheckout.test.ts`；`SaveSlotStore` 构造/读写接口保持兼容（新增可选错误详情与只读 `stage/originalErrorCode/rollbackFailure`）；`SaveSlotStore.save` 在旧主档读取失败时现显式 `stage=storage_backup`（`SAVE_STORAGE_READ_FAILED`），读路径错误不带 stage 以保持旧兼容；经营弹窗头部新增「存档」为相对旧截图的**刻意 UX 改动**，旧截图仅作历史对照；无新增配置字段/存档字段（存档升 v2 见 ADR-029）；H5 截图/实点与用户现场根因待主代理回填，若发现真实写盘失败另按证据补充修复。
- **是否需要用户确认**：否；用户已授权修复；若主代理 H5 根因显示存在与 A/B 无关的真实失败（配额/旧档不兼容等），需把结论回填 [TASK-008E](tasks/TASK-008E.md) §2/§8 并评估是否新增修复任务。

## ADR-034 TASK-009E 八方向五行动画：位移驱动统一控制器 + 顾客 glide，镜像重建 up_right

- **日期**：2026-12-24。**状态**：已实现（提交 `e4e6ba69`）；H5 仅锁屏前真实键盘实测玩家帧循环/转向/停步/撞墙与新游戏实图；顾客连续帧/GIF 待补；**IMPLEMENTED_PENDING_H5_REVIEW**。
- **问题**：旧 6 角色 8×2 图集只有一个 walk 姿势，运行时固定显示 row1，不是真正行走动画；用户反馈“移动动画完全没有”，Codex 架构师正式立 P0。要求 8 方向明显迈步、左右脚交替、停步/撞墙/转向正确，禁止上下浮动/旋转/交替站姿假装走路；顾客逻辑每游戏分钟离散跳 64px，按帧位移常为 0 会误判 idle；不能改玩法/随机/存档/碰撞。
- **选择**：① 素材：架构师生图候选（3 独立 + 3 合并宽幅；原图保留 `art-source/pixel-v2/architect-candidates/`），`build_animated_sheets.py` 阈值/连通域去噪/头-脚锚点 y=69/最近邻/二值 alpha → 六张 **384×360（8×5、48×72/格、40 帧/角色；row0 idle + row1..4 四步态；8 FPS、0.5s）**。② 合并宽幅每组实际仅 7 列（缺 `up_right`）：以 `up_left` 背向列水平镜像重建 `up_right`，四帧互异；manifest 公开记录；未用复制帧凑数；如架构师/用户不接受可要求补发 8 列。③ 运行时纯表现层：`WalkCycle`/`CharacterSpriteRegistry`/`CharacterAnimationController`/`CustomerVisualGlide`；控制器**只认真实位移**（非按键），停步/撞墙/传送→idle，转向仅换列保留相位，单帧 dt 上限 0.1s 防补算，顾客独立相位用 id FNV-1a 哈希（非游戏随机）；顾客用 6/s 指数 glide 使可见位移连续并驱动步态；员工复用控制器但无位移只 idle；暂停时调用方不推进（顾客冻结；玩家暂停分支 `updateMovement(0)`→idle）；不写存档/随机/订单。④ `PixelArtLibrary` 按实际图集尺寸推导行列并保留 Nearest/缓存；旧 2 行 sheet 兼容但不伪造 walk 循环；旧 pixel-v1 2 行素材仅 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1` 可重建（默认保护）。
- **备选（拒绝）**：沿用 2 行静态姿势/上下浮动/旋转（伪动画，违反 AN）；按按键驱动而非位移（撞墙原地滑步）；把动画相位/时间写入存档或消费 Session RNG（污染确定性与存档）；给顾客另起逻辑高频时钟或改顾客模拟 tick（改玩法）；7 列素材硬凑 8 列而复制帧（违反四帧互异）；等待补图再开发（P0 阻塞）。
- **影响**：六张角色 PNG 替换（384×144→384×360，旧版归 legacy）；新增 4 个纯 TS + 15 项自动测试（动画单测 12 + 图集契约 3），合并时 62 文件 325/325；不改玩法/存档/随机；限制：固定 8 FPS 不随移速自适应、合并三套 `up_right` 为镜像、无脚步声/骨骼、员工不移动、H5 顾客动画/GIF 待补。
- **是否需要用户确认**：素材镜像取舍与最终观感待用户/架构师验收；本 ADR 记录已实施技术取舍。

## ADR-035 TASK-009F 表现层收尾：商品图标真实接入、像素输入控件与按 y 排序的世界层

- **日期**：2026-12-24。**状态**：已实现（提交 `1196b134`）；H5 实机截图/触摸/层序待补；**IMPLEMENTED_PENDING_H5_REVIEW**。
- **问题**：商品在经营 UI 无真实图标（不得以 emoji/文字假图标替代）；摇杆/交互按钮未与像素美术统一；角色与名牌层级混乱（顾客名牌挂在角色子节点，会被其他角色遮挡）；HUD 可读性需复核；范围限定必要打磨、不改玩法/存档/随机/大重构。
- **选择**：① 商品图标：`ProductIconRegistry`（10 商品→4×2 图集；8 专属格 + 橡皮→作业本格 6、口香糖→饼干格 4 明示 `exact:false` 复用）/`ProductIconLayout`；`PixelArtLibrary.getProductIcon` 切 32×32 + Nearest、缺图/未知→null；`ModalController` 可选取图标（仅真实取到 SpriteFrame 且几何足够时）+ `addProductIcon`；`ShopView` 在**采购列表行、货架（补货/定价）行、库存两列行**真实消费；缺图/窄（宽<420 或高<32）/矮行回退纯文字；`ShopUiController` 零改动。② 控件：`PixelControlArt` 纯几何/调色 + `PixelControlPainter` 仅 `rect+fill` 分层重绘暖木/金边/深墨摇杆与“交互 E”切角键帽；触摸几何/事件/API 逐值不变（190×190、半径 68、旋钮 56、行程 68、190×76），不改 `ClockDebugView` 坐标。③ 世界层：`WorldDepthOrder`（`background < character < label < other`；character 按世界 y 降序、高 y 先画；其余稳定/幂等）；玩家/顾客/员工名牌提升到 root 标签层并在构造/sync 后重排；`WorldView.root` 仍 index 0，HUD/Title 不动；HUD 只读复核未改。④ 单张底图无前景遮挡，不伪造遮挡层，限制如实登记。
- **备选（拒绝）**：新画 5×2 图集/重画角色（超范围）；按商品名或 emoji 假图标（不符要求）；全 UI 重写或改按钮贴图（范围外）；用 zIndex/每帧全局重排（不确定/开销）；无素材硬做前景遮挡（伪造）；无证据改 HUD 字号/布局。
- **影响**：新增 5 个纯 TS（+meta）、改 8 个 presentation；6 个测试文件 46 项；`assets/resources/art/**` 未增/未改（`products.png` 及其 meta 保持）；商品图集首次被运行时消费；按钮 4 贴图、8 个非事件图标、6 头像仍未消费；限制：无建筑前景遮挡、标签永远置顶（经过长标签下方会被文字盖住）、窄屏图标回退纯文字、复用格近似；H5 实机待验。
- **是否需要用户确认**：否（架构师授权范围内）；观感/对齐/层序以 H5 实机验收为准。

## ADR-036 TASK-010A 天气作为唯一权威：独立 xorshift32 流、精确预报、合法影响与统一存档 v3

- **日期**：2026-12-24。**状态**：已实现（提交 `1196b134`）；H5/Creator 实际导入待补；**IMPLEMENTED_PENDING_H5_REVIEW**。
- **问题**：需要可复现、可存档、可被事件合法影响的六种天气（晴/多云/小雨/暴雨/高温/降雪），且不能与 Session 随机流纠缠、不能存在两套天气状态、不能破坏既有 v1/v2 档；天气规则要可配置但改动不能悄悄改写旧档。
- **选择**：① 6 种固定 kind，中文 label 由规则包提供；季节只读 `GameSession`/`GameCalendar`；天气状态只在 `WeatherRuntime`，`current` 始终位于 `naturalWindow` 内（影响只切分/覆盖生效窗口，不改自然基线）。② **独立 xorshift32-v1 天气流**（`weather.rng`）：不读取/消费/改写 `GameSession.random`（仅 v2→v3 迁移只读旧 Session RNG 状态参与种子派生一次）；每个自然窗口固定 2 次抽取（先 kind 后 duration、闭区间）、窗口内不抽、到边界才生成下一窗口；恢复不重抽、大步=逐分钟。③ **精确 2 日预报**（默认 horizon 2880 分钟、maxEntries 64）：从 `current.endsAtMinute` 起连续、末段可越 horizon；由 `(naturalWindow,rng,influences,rules,calendar)` 克隆重算校验，不消费真实 RNG。④ **合法影响 `WeatherInfluence`**：左闭右开、priority 大者胜/同 priority `influenceId` 字典序小者胜、自然窗口兜底、到期自动移除、幂等/冲突/64 上限/30 日上限；`WeatherInfluenceAdapter` 以 `weather_event:` 前缀幂等 sync（010C 接事件 pack）。⑤ 规则资源 `assets/resources/weather/weather_rules.json` + 内置镜像：读取失败回退、非法 fail-fast；不进 `configs/manifest.json`/`configFingerprint`。⑥ 统一存档 **v3** 新增 `weather` section；`migrateGameSaveV2ToV3`/`migrateGameSaveV1ToV3` 加法升级，v1/v2 可读、不重放/不重抽，v1 fixture 原件保持 v1；旧 Alpha/其它版本拒绝。⑦ `GameRuntime` 只读查询 API 与推进顺序（`worldEvents → weather → customerSimulation…`），暂停不推进。
- **备选（拒绝）**：与 Session 共用 RNG（顾客/事件随机被天气扰动，无法独立复现）；每帧随机/概率预报（不可存档校验/不可解释）；事件与天气各自保存当前天气（双权威）；天气规则硬编码 TS（无法 TUNING/配置）；重放 0..savedMinute 历史天气或改写旧档（复杂且改写历史）；把规则放入 `configFingerprint`（每次调 TUNING 令全部旧档失效）；010A 直接改顾客/经济行为（010C 范围）。
- **影响**：新增 domain/application/infrastructure weather 文件、规则资源与手写 meta；10 个测试文件 94 项 + 7 项既有测试更新；统一存档当前 v3（单向）；旧档天气仅在存档分钟确定性引导；**规则变更会使旧 v3 档 forecast 校验失败**（须冻结/版本化规则或后续迁移）；`windowSequence` 仅诊断、RNG 状态不可反推历史窗口、无天气历史；010C 在此之上接经营联动（已完成，见 ADR-038）；H5/Creator 未验证。
- **是否需要用户确认**：否（架构师授权内）；默认权重/时长为 TUNING，后续可按试玩调整（须遵守规则兼容性）。

## ADR-037 TASK-010B 四季与昼夜/天气视觉：纯表现层解析、只读权威、可回退的补丁叠加

- **日期**：2026-12-24。**状态**：已实现（提交 `1196b134`/`51ee5d33`）；素材 417 项校验 0 失败；H5/Creator 实际导入待补；**IMPLEMENTED_PENDING_H5_REVIEW**。
- **问题**：需要四季变化、昼夜光照与天气观感，但不能重画全部地图、不能建立第二份季节/天气状态、不能影响玩法/存档；锁屏下无法实机确认素材导入；室内场景需要克制摆放。
- **选择**：① pixel-v3：11 PNG（4×128×64 可复用季节 patch + 7 粒子；手写健康 meta、Nearest；确定性生成、417 校验 0 失败；三张场景底图 SHA 未变）；**7 粒子 PNG 暂只作美术/预览参考**，运行时粒子用 Graphics 近似（同调色板/概念，后续可选切换 sprite 池）；② `WorldEnvironment` 纯解析 `{seasonId, minuteOfDay, weatherKind}` → 四季 tint/patch/粒子 + 昼夜色罩（dawn 300–419/day 420–1019/dusk 1020–1139/night）+ 六天气叠加 + 区域 patch 预算（shop4/market6/old_street8）；不读时钟/随机；③ `EnvironmentVisualView`：Canvas 环境层（全屏色罩 + Graphics 粒子，紧随 WorldView、在 HUD/弹窗之下）；WorldView 根内 `SeasonDecorationLayer`（季节 patch sprites，缺图回退 Graphics 小簇；底图温和 tint）；加载/缺图失败不阻断；④ **只读**权威：`session.getDate().seasonId`、`session.getTime().minuteOfDay`、`runtime.getCurrentWeather().kind`；不建第二状态、不写存档/随机；暂停 dt=0 冻结、不补算；切场景重建；⑤ 归入 `WorldDepthOrder` background 层（背景之后、角色之前），与 009F/010A 兼容。
- **备选（拒绝）**：重画四季独立地图（超范围/改动大）；把季节/天气写入表现层状态或存档（双权威）；用 `Date`/每帧随机（不可复现、暂停不冻结）；直接依赖 7 粒子 PNG 上屏（未导入、无法回退）；每季多 patch 变体（素材/授权范围）；改碰撞/交互避让 patch（不改玩法）。
- **影响**：新增 `presentation/environment` 2 个 TS + 8 项测试；art 增 11 PNG + 手写 meta（未 Creator 导入）；运行时不消费 7 粒子 PNG、消费 4 patch；装饰层改变场景子节点顺序但兼容排序契约；限制：每季单 patch、粒子单帧近似、室内 patch 少量靠边、无前景遮挡、季节/天气观感/透明度/密度/性能与 H5 待验；不新增存档字段。
- **是否需要用户确认**：否（架构师授权内）；视觉强度/密度为 TUNING，可在 H5 实图后调整。

## ADR-038 TASK-010C 天气/季节经营 TUNING 独立规则资源、唯一复合策略与事件 `weather_override`

- **日期**：2026-12-24。**状态**：已实现（与 009F/010A/010B 同一工作区批次，H5/Creator 待补；**IMPLEMENTED_PENDING_H5_REVIEW**）。
- **问题**：天气/季节需要真实影响经营（高温→冷饮需求↑、小雨/暴雨/降雪→客流变化、夏→冷饮↑、冬→热食↑），但不能在顾客/商品/天气代码里重复硬编码或重复叠加同一倍率；事件需要能合法强制天气（如“持续高温”改变当前天气）；TUNING 要可调但不能让旧档失效或污染存档/指纹；不能另建天气/季节状态。
- **选择**：① 新增独立规则资源 `assets/resources/weather/weather_business_rules.json`（`schemaVersion:1`、`rulesVersion:"1.0.0"`；内置镜像 `DefaultWeatherBusinessRules`）：`weather.<kind>.{spawnProbabilityMultiplierBps?, categoryDemandMultiplierBps?}`、`seasons.<season>.{categoryDemandMultiplierBps?}`；倍率 bps 整数 `100..50000`；类别精确匹配当前配置注册表；未知键/未知天气/季节/类别/非法值拒绝；读取失败回退内置、非法 fail-fast；**不进 `configs/manifest.json`/`configFingerprint`/存档快照；改 TUNING 不使旧 v3 档失效、无需迁移**。默认 TUNING（Alpha 暂定）：高温冷饮 12500；小雨生成 9300；暴雨生成 7500/热食 10300；降雪生成 8000/热食 12000/冷饮 9000；夏季冷饮 11000；冬季热食 11200；秋季零食 10300；晴生成/冷饮 10400；多云生成 9900；春季及其余中性 10000。② **唯一复合策略 `WeatherSeasonCustomerDemandPolicy`**（包装 `EventAwareCustomerDemandPolicy`，实现既有 `CustomerDemandPolicy` 钩子，接入真实 `CustomerStoreSimulation`）：类别需求 = 事件×天气×季节各一次（固定顺序逐步 round/clamp；`13000×12500×11000→17875`）；整体生成概率 = 事件×天气（`15000×9700→14550`）；`assess` 商品需求/价格接受度/原型权重仅事件层；顾客领域公式/接口、随机、收银、订单、经济代码未改。③ 事件效果白名单新增第 7 项 **`weather_override`**（`{type:"weather_override", targetId:<六天气之一>, value:<整数优先级 0..1_000_000>}`，无 `archetypeId`；每事件仍 1..8 条、可与旧六效果混用；默认三示例/`world_events.json` 未改；Event Studio 未升级、仍只支持旧六效果，运行时校验为最终关卡）。`WorldEventRuntime.getActiveWeatherEffects()` 只读投影 → `EventWeatherInfluenceAdapter.sync` 幂等写入 `WeatherRuntime.influences`（`weather_event:<eventInstanceId>:<effectIndex>`；priority 大者胜/同 priority `influenceId` 字典序；结束自动回退自然天气）；**驱动顺序** `worldEvents.advanceTo → weather.advanceTo → runtime.syncEventWeatherInfluences() → customerSimulation.advanceTo → …`（暂停前 return；新局/读档同样对账；`refreshWorldEnvironment` 随后读取当前 kind，事件强制天气当帧进入环境层）。④ **存档仍 v3**：无新 section/字段/迁移，`worldEvents` 快照不变；TUNING 与事件天气定义不存快照，`weather.influences` 沿用 010A 的 v3 持久化；`weather_override` 不改事件自身倍率，只改天气 kind 再由策略各乘一次。
- **备选（拒绝）**：在顾客/商品/天气代码各写一份天气季节倍率（重复/漂移/难调/易重复相乘）；把天气/季节 TUNING 写进 `weather_rules.json` 或 `configFingerprint`（调 TUNING 会使旧 v3 档 forecast/指纹失效）；新建第二份天气/季节状态并保存 TUNING 结果（与权威分叉）；让 `weather_override` 直接改天气/经营倍率或绕过 `WeatherRuntime.influences`（破坏唯一权威/优先级/存档对账）；只保留旧六效果而不支持事件影响天气（不满足架构师授权）；改默认三示例或 Event Studio 契约（范围外，会改变旧档默认演示/工具）；新增存档 section（无必要）。
- **影响**：新增 `domain/weather/WeatherBusinessRules.ts`、`application/weather/{DefaultWeatherBusinessRules,WeatherSeasonCustomerDemandPolicy}.ts`、规则资源与 4 个手写 meta；改 `WorldEventTypes/Validator`、`WorldEventRuntime.getActiveWeatherEffects`、`GameSaveService`、`GameRuntime`、`GameBootstrap`、`CocosWeatherRulesSource`；测试 3 文件 24 项新增（规则 9 + 策略 8 + 联动 7），天气专项 13 文件 119 项，全量 83 文件 506 项（010C 执行时 505 通过 + 唯一 initialization 文档哈希待 root 同步；`typecheck:core` 0、`validate:content` 3/3）；存档结构/迁移/顾客公式未改；限制：Event Studio 未支持 `weather_override`、默认 TUNING 未做 H5 实玩/14 日经济覆盖复核（既有 `MultiDayBusinessSimulation` 不经新策略）、类别不聚合父分类、同 priority 依赖 `influenceId` 字典序、`weather_override.value` 与事件 `priority` 是两套字段；H5/Creator 待补。
- **是否需要用户确认**：否（架构师授权内）；TUNING 数值与事件天气观感/平衡可在 H5 试玩后只改 `weather_business_rules.json` 调整（不动代码/存档）。

## ADR-039 TASK-009G 商店 UI 统一暖木深青 token、固定编辑抽屉与空/满态分层

- **日期**：2026-12-24（晚间；架构师 19:26 续审规格，`art-polish` 实现）。**状态**：已实现 + H5 12 张 after/真实点击实测；P1 余项与最终验收待补；**IMPLEMENTED（H5 已实测，余项待补）**。
- **问题**：用户反馈“购买和上架商品的 UI 也不好”。实机 7 图确认：`ModalController` 已换暖木 `panel_bg`，但 `ShopView` 仍沿用旧 navy/cyan/酒红 token；缺货整行酒红、重复摘要（顶部+footer）、分类 chip 换行、选中编辑条插在列表顶部推定行位移、白色默认大 knob 滑条、购物车与左侧割裂、1280×559 矮视口 footer 压行、空补货仍显示整排禁用控件、无满态引导、定价信息层次弱、快捷价/按钮堆叠。要求只改表现层，不触碰经济/库存/订单/定价/存档逻辑。
- **选择**：① 统一 token `ShopThemeTokens`（`INK_PANEL #173044`/`INK_ROW #203D4B`/`WOOD_BUTTON #704725`/`WOOD_STROKE #D7A866`/`GOLD_TEXT #F1C96D`/`MINT_ACTION #2B9278`/`CORAL_STATUS #E98C78`/`MUTED_TEXT #B9C8C6`；选中 `#5C4B2D`、滑块暖白 `#F4E7C7`、禁用 `#778187` 55%），`ShopView` 旧色字面量清除并同步其它页 token；缺货只做 4px 左条+标签+珊瑚状态字，不整行珊瑚/酒红。② 纯布局 `ShopLayout` 安全区（1280×720：modal `1244×648`、body 462、footer 62、左 700+gap 20+右 488；compact 1280×559：modal `1244×487`、body 311、footer 52、行 36/30/56/44/38/271 等）与 `ShopView.resolveLayout()` 以真实 frame 高判 compact（Creator 预览 CSS 压扁时以 compact 尺寸铺满 720 设计高；真实 559 视口走 559 布局），不改引擎/Canvas。③ 统一滑条 `ShopSliderControl`（12px 轨、28px 暖白旋钮+2px 金边、10px 辅助细轨）；`ModalController.addSlider` 委托之，并暴露 `bodyRoot` 修复像素件层级。④ 采购：顶部**唯一**摘要行；7 分类一行；42/36px 商品行（真实 32×32 图标，`PixelArtLibrary.getProductIcon`）；**固定编辑抽屉**在左栏底部（不插列表，选中行 y 零位移）；**独立购物车面板**（normal 6 行/compact 5 行内部滚动、空态篮子+暖文）。⑤ 补货/定价：单一全店策略按钮+轻量 link 切换；两行筛选（4 状态+7 类别）；补货 48/38px 行、右对齐数字、右栏两行压缩数字+草稿+滑条+分层操作（薄荷主/暖木次/深青辅助，全部沿用 controller 原方法语义：10件/20件/填满草稿/一键补满/补货上架）；**空态隐藏全部禁用控件**（纯函数 `resolveShelfDetailMode`，`empty` 优先）；**满态只显示 `货架已满` + 可点 `去定价页`**；定价拟设零售价信息卡+当前售价/库存+5 快捷价+`下架未预留` 警告/`确认定价` 主操作分层；compact 全覆盖。⑥ 真实 H5 点击修复：`ShopFilterBar` chip 缺 `UITransform` 致引擎 `PointerEventDispatcher` 抛 `TypeError`（`cameraPriority null`）使所有点击失效→补 `UITransform` 后真实鼠标点击开始游戏/全部/辣条行/定价 Tab/去定价页/compact 切页全生效（`errors=[]`）；摘要被购物车遮挡→两栏起点下移至摘要下方（`summaryOverlapsCart=false`）。⑦ **不改** `ShopUiController`、domain/application、存档/随机、`ModalController` 面板底板、HUD；不新增 PNG/依赖（`button_*` 4 张贴图仍未消费）。
- **备选（拒绝）**：在旧 navy 布局上加色/换皮（信息层级与溢出仍在）；插入式编辑条（行位移/列表穿 footer 不可解）；为采购/补货/定价重建业务控制器或改 `ShopUiController`（越界、风险高）；新图集/新 UI 贴图（无素材/未授权；暖木底板保留）；用 zIndex/固定 CSS 掩盖层级或跳过真实点击只测 controller（已发现真 bug，说明需真实指针事件回归）；把 `1280×559` 压扁当正常布局（误判 compact；以 frame 高/真实视口区分）；同时重做库存/收银（只 token/compact 适配与 smoke，避免范围膨胀）。
- **影响**：新增 10 个模块（`ShopThemeTokens`/`ShopLayout`/`ShopUiPrimitives`/`ShopFilterBar`/`ShopProductRow`/`ShopEmptyState`/`ShopQuantityEditor`/`ShopCartPanel`/`ShopShelfDetailPanel`/`ShopSliderControl`）+ 重写 `ShopView`（932→~900 行）+ `ModalController` 三处兼容改动；`Task009FArtWiring` 12 项语义保留；新增 40 项测试（3 文件），全量 **86 文件 546 项全部通过**、typecheck 0、validate 3/3；H5 证据 `docs/evidence/TASK-009G/`（12 张 after + `capture-measure.json`；改前 `UI-PURCHASE-SHELF-2026-12-24/`）；009G 提交 hash 待 root 回填；限制/P1：无并排合成图、缺滚动/拖拽 H5 专项断言、库存/试营业/收银/账单未逐状态重拍、采购默认类别沿用“食品饮料”、compact 购物车可视 5 行、仅 Chromium 预览无微信真机/iOS 惯性滚动；主按钮文字 2px 墨描边为对比取舍。
- **是否需要用户确认**：否（架构师 TASK-009G 授权规格内）；采购默认是否改为“全部”、compact 购物车保留 5 行可视、并排对照图是否补，待 root/架构师确认。


## ADR-040 TASK-008E-FOLLOWUP 场景切换保留 UI 序号高水位（2026-12-24 21:30）

- **日期**：2026-12-24。**状态**：FIXED；typecheck 0、87 文件/550 项测试全绿、validate 3/3；H5 复验通过。
- **问题**：用户反馈采购后回店补货/收银台附近出现“保存失败”。H5 复现为自动保存 `INVALID_UI_SEQUENCES`：场景切换重建 `ShopUiController` 后 UI 发出 ID 序号归零，而同一 `GameRuntime` 经济账本/订单仍保留已用 ID 序号；`GameSaveSnapshotValidator` 正确拒绝，`recordSaveFailure` 把完整诊断显示到 HUD。
- **选择**：把 UI 序号视为同一游玩会话的“已消耗 ID 高水位”，保存在 `GameRuntime`（内存）并跨场景恢复：`liveUiSequences` + `rememberUiSequences`（校验、逐字段 max）+ `resolveUiSequenceBaseline`（live→restored→新局 0）；`GameBootstrap` 在场景初始化、`onChanged`、`scene_exit` 前、`saveNow` 前同步，保存快照使用 runtime 高水位。`ShopUiController`/经济/订单/库存/定价规则/存档 schema 不改，`uiSequences` 字段契约保持。
- **备选（未选）**：① 从经济账本反推序号（只能覆盖已记账项，试营业失败/失败采购等已消耗但未落账的序号可能复用；且需重复 validator 逻辑）；② 把整个 `ShopUiController` 挂到 runtime（生命周期/弹窗/暂停令牌耦合大）；③ 放宽快照校验（会允许 ID 复用，拒绝）。选高水位保留语义且最小改动。
- **影响**：`GameRuntime.ts`（live 高水位方法）、`GameBootstrap.ts`（恢复/同步/保存接线）、新增回归测试 `tests/integration/save/SceneTransitionUiSequences.test.ts`、任务/证据 `TASK-008E-FOLLOWUP`；未来新增 UI 发出 ID 的新序号字段须加入 `UiSequencesSnapshot` 与 `rememberUiSequences`。
- **是否需要用户确认**：否（用户直接要求修复；属缺陷修复，按既有 008E/012A 契约；不改变玩法/存档版本）。


## ADR-041 TASK-009H 顾客匀速行走、头顶状态图标、收银进度条与一次性收款反馈（2026-12-24 22:47）

- **日期**：2026-12-24。**状态**：FIXED / H5 验证；94 文件/588 项、typecheck0、validate3/3。
- **问题**：用户反馈顾客走路像瞬移、状态文字在脚底且与玩家重叠、收银无进度可视、收款时 HUD 金额处缺少“挣钱了”的反馈；Codex 21:46 拆 TASK-009H P0。
- **选择**：
  1) 顾客行走：`CustomerVisualGlide` 由 6/s 指数追逐改 **102.4px/s 匀速**（64px/625ms），保留 >140px snap/暂停冻结/到达停稳；不改逻辑 tick。
  2) 状态：架构师生成 192×24 8状态图标 sheet；`CustomerStatusMarker` + 纯状态机挂 label 层，脚底+86px、24×24、120ms淡入/上浮2px、离店3px漂移；彻底删除文字 Label。**映射按生成图画面语义**（5=queued两人候队、6=leaving门、7=walking_to_queue小票金币），不按文字声明顺序（否则门配给排队、小票配给离店）。
  3) 进度条：世界-space `CheckoutProgressView` 锚点柜台前沿 (755,160) 而非员工名牌区 (y≈185/脚底210)；y=198 初版在 H5 压字后下移；18/s 平滑、≥80%金、完成180ms金闪后收起；玩家/员工共用只读 `CheckoutServiceView`。
  4) 收款反馈：`CheckoutPresentationTracker` 使用 `completedCount` 增 + `busy=false` + `getLastResult()`（**不能从 CheckoutServiceView 读 lastResult，它不在该契约**；不比较钱包差）；`CheckoutCashFeedbackView` 从资金标签下方 -58px 起浮28px、金币从-68px起、文字最后绘制在最上层、glow放HUD文字后且最大1.25×，避免盖住“资金 ¥…”与 +¥文案；700ms 清理、暂停冻结、读档 baseline 不重播。
- **备选（未选）**：直接改 24×36 角色格/碰撞锚点（破坏契约）；文字→图标仅换皮肤但保留 Label（用户明确不要文字）；进度条放弹窗/屏幕顶部（用户要收银台上方世界-space）；钱包余额差触发反馈（采购/费用会误触发）；反馈直接覆盖在金额文字上（实测压字/金币挡字，已改到 HUD 下沿下方）。
- **影响**：新增 `CustomerStatusIconView/Marker`、`CheckoutProgressModel/View`、`CheckoutPresentationTracker`、`CashFeedbackModel/View`、`customer_status_icons.png`；改 `CustomerVisualGlide/CustomerWorldView/PixelArtLibrary/ClockDebugView/GameBootstrap`；测试新增/更新；未改领域/存档/ShopUiController/CheckoutService。
- **待确认**：状态图标5–7格语义映射；进度条 y=160 与 compact 下叠加货架区是否可接受；用户/架构师可要求重生成或调整。

## ADR-042 TASK-009I 2px 粗像素世界美术默认启用、detailed 可回退（2026-12-24 22:47）

- **日期**：2026-12-24。**状态**：IMPLEMENTED/H5 验证；94/588 全绿、typecheck0、validate3/3。
- **问题**：用户“美术的像素太精细了，像素点大一点”；架构师建议可逆 2px 粗像素变体、不改 48×72/32×32/碰撞锚点契约为 24×36。
- **选择**：14 张世界美术（6角色/商品/4patch/3场景）各做 2×2 BOX 降采样→Nearest 回原画布（`pixel-artist` staging + QA 164项/1.19M 块一致）；运行时独立目录 `art/coarse/`，`PixelStyleRegistry` 默认 coarse、H5 `?pixelStyle=detailed` 回退；`PixelArtLibrary.ensureLoaded(style)`、`worldPath` 选择、商品缓存加 style；`EnvironmentVisualView` patch 随风格；UI/HUD/中文/button/图标/状态图标/粒子/光照不粗化；原 detailed 素材不覆盖。
- **备选（未选）**：直接覆盖原素材（不可回退、破坏历史测试）；改角色格24×36（锚点/格/碰撞契约风险）；全局后处理整帧马赛克（UI/中文变糊）；仅角色/图标不粗化场景（用户整体“美术”反馈，场景木纹/货架像素点最显眼，故本轮一并）。
- **影响**：`art-source/pixel-v2/coarse/`（staging 30文件/生成脚本/manifest/QA/预览）、`assets/resources/art/coarse/`（14 png+meta）、`PixelStyleRegistry.ts`、`PixelArtLibrary`、`EnvironmentVisualView`、`GameBootstrap`；测试 `PixelStyleRegistry`/`Task009ICoarseAssets`/更新 TASK-009F/EnvironmentWiring；不改逻辑/碰撞/存档。
- **风险**：粗化损失细节（细长商品/五官）；2px 半透明粗边略软；粒子/光照仍细像素；未做微信真机。

## TASK-018（2026-12-27）步幅与库存刻度
保留赶路速度，先试每步 40px（原 64px），用 16fps 保留八格动作。完全匹配现有 16px 脚步需 40fps，摆腿过快。此折中仍有滑步，待试玩。单品库存按全表最大值分档共用刻度，仓容单独按真实容量显示。均可回调，无需改档。

## 2026-12-29 · TASK-024
首条分支采用单店员、单地点的可调示例。避免给经营倍率塞入任意代码或新增独立人物时钟。在现有员工段追加可选记忆，兼容旧档并复用员工在岗检查。短假 30 分钟与信任 +2/−1 仅作示例。回访按再会或跨日，不新增销售奖励。多人物、剧情包发布及跨包存档策略待另行确认。用户已要求所有修改先记录，执行规则见 DEVELOPMENT-WORKFLOW.md。

### 用户更正 · 自 TASK-025 起正式采用 OpenSpec
025 启动后按官方现有项目接入指南初始化。以 proposal、delta specs、design、tasks、verify、archive 衔接 TASK 与 ROADMAP。保留过往记录，024 不回填 OpenSpec 产物。


## ADR-026 · TASK-025 布局 v3、货架规格与 north_bay（2026-12-29，TUNING 待验收）

- **问题**：024 布局能拖拽但没有可见格/行列/冲突格与经营容量联动；三货架都是 40 件同规格，无法用占地换容量；没有扩展示例；无法保证新摆法不堵玩家/顾客/员工实际通行。
- **选择**：布局快照 v3 只加规范化 `unlockedRegions`，不新增世界尺寸；新局锁定 `north_bay`，旧 v2 档迁移免费授予（只授予 `legacyGranted`）；目录 v3 加货架 `shelfCapacity/shelfSpecCostCents/shelfEnforceCategories/artKey` 与 `extensions`；原三架保留 40 容量和宽松品类（兼容 024），新增小/大/专变体（8×4/24/¥30、14×5/60/¥85、10×4/40/¥60）严格限配置品类；确认事务预检所有约束后再改布局/容器/钱包，写 `layout` 账单与幂等记录；可达性检查加入玩家脚位与候位数量；货架缺失按 3 个容器判。
- **备选（未选）**：直接靠旧货架 6×4 测试规格/调低默认容量（破坏旧档/默认布局）；把容量写进经济快照（双真源，易与布局漂移）；让仓库满时自动转仓（范围外且改变旧行为）；开放任意格距/全镇网格（范围外且未验证）；把扩建改成新的墙体/房间（超出本轮）。
- **理由**：单份正式布局继续作为几何/碰撞/顾客路线/容器规格的唯一来源；默认 024 逻辑与 40 容量不变（旧存档可读）；旧档原有可摆权不缩水；失败不扣费；可逆（TUNING 与分支独立，不推 main）。
- **影响**：`default-store-layout.json` schema 3、layout 快照 schema 3、`LedgerEntryType` 与交易联合新增 `layout`；旧 v4/v5 迁移诊断多一条；新档不能被旧构建反读；货架变体复用原 sprite 拉伸；固定 16px 未变。以上费用/容量/品类/扩建数值均为 TUNING，等待用户验收确认；若要调整只改配置与期望值。
