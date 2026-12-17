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
