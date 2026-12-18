# TASK-001A — 项目安全初始化与独立开发基线

| 字段 | 内容 |
|---|---|
| 任务 ID | TASK-001A |
| 状态 | **DONE**（独立初始化已完成并通过策划验收；2026-12-17） |
| 日期 | 2026-12-17（Asia/Hong_Kong） |
| 项目根 | `D:\aiworkplace\gamedev\town-shop` |
| 源资料（只读） | `D:\aiworkplace\gamedev\townshop\TownShopDesign` |

### 策划审查结论

2026-12-17，用户明确回复“TASK-001A 初始化报告已接受。”策划/用户接受本次初始化交付，授权将 TASK-001A 更新为 `DONE` 并创建首次基线提交；同时授权执行 TASK-001B，以及在 B 验收通过且微信开发者工具可用时执行 TASK-001C。审查接受范围仅为本记录覆盖的初始化基线，不代表游戏业务、Cocos 工程、H5 或微信验证已经完成。

本记录是 TASK-001A 验收与首次提交时的历史快照；TASK-001B/C 的后续接入、实测与当前状态见 [TASK-001B.md](TASK-001B.md)、[TASK-001C.md](TASK-001C.md) 与 ROADMAP。

## 1. 背景、目标与依据

依据输入文件 `DS_INIT_PROMPT.md` 执行 TASK-001A：在不实现游戏业务、不伪造 Cocos 工程的前提下，建立唯一项目根、保留设计输入、初始化 Git、记录环境、建立可实际运行的独立 TypeScript 测试与检查，并如实记录阻塞与下一步。

主要依据：

- `AGENTS.md`：根规范、工作流程、真实记录、禁止伪造引擎资源/测试结果、提交需明确授权。
- `ARCHITECTURE.md` 第 1、6、7 节：目标目录、配置/存档边界、独立 `tsconfig.core.json` 与测试。
- `ROADMAP.md` 第 2、4 节：M0/TASK-001A 验收、状态值与任务记录模板。
- `GDD.md`、`MVP.md`、`DATA_SCHEMA.md`：确定当前只做初始化，不提前实现范围、接口或内容。
- `DS_INIT_PROMPT.md` 第一～五节：环境实测、安全初始化、B/C 边界、汇报结构。

## 2. 范围与禁止事项

**本次范围**

- 检查工作区、已有项目/Git、源资料；新建 `town-shop` 唯一仓库。
- 复制 `AGENTS.md`（根）与五份基础文档到 `docs/`；仅按任务要求更新 `docs/ROADMAP.md` 的状态相关文字。
- 编写 README、ADR、本任务记录、忽略规则，初始化本地 Git。
- 检测 Node/npm/Git/Cocos Creator/微信开发者工具的可用性和真实版本。
- 在工具允许时安装项目内开发期依赖，运行独立的类型检查与初始化结构测试，记录真实输出。

**明确未做/禁止**

- 不开始 TASK-001B/C，不实现经营、库存、交易、顾客、员工、任务等业务。
- 不安装系统软件，不请求管理员权限，不修改全局 Git、PowerShell 或系统配置，不推送远程。
- 不生成或伪装 Cocos 的 `assets/`、`.meta`、`.scene`、`.prefab`、`settings`、根 `tsconfig.json`、模板工程或构建输出。
- 不构造 AppID、账号、支付信息、日志或截图，不声称 H5/微信编译/真机运行通过。
- 未经用户明确授权不创建 Git 提交。

## 3. 实际变更清单

| 路径 | 类型 | 实际内容 |
|---|---|---|
| `AGENTS.md` | 原样复制 | 根开发规范；与输入 SHA-256 一致 |
| `docs/GDD.md`、`docs/MVP.md`、`docs/ARCHITECTURE.md`、`docs/DATA_SCHEMA.md` | 原样复制 | 设计总纲、MVP 边界、架构、数据契约；均与输入逐字节一致 |
| `docs/ROADMAP.md` | 复制后状态更新 | 仅更新文件头状态、TASK-001A/B/C 状态行、末尾“实测记录”指向；其他文字不变 |
| `docs/DECISIONS.md` | 新增 | ADR-001 独立仓库、ADR-002 独立锁版本工具链、ADR-003 不生成引擎工件 |
| `docs/tasks/TASK-001A.md` | 新增 | 本记录：范围、实际变更、验收命令、风险与下一步 |
| `README.md` | 新增 | 实际路径、环境实测、当前状态、检查命令、后续 B/C 接入与启动/构建缺口 |
| `.gitignore` | 新增 | 忽略 `node_modules`、Cocos 缓存/构建、日志、本地私密配置与凭据；保留 `assets`、`settings`、`.meta` |
| `.gitattributes` | 新增 | 文本 LF 规则、二进制资源保护 |
| `package.json`、`package-lock.json` | 新增 | 仅开发期依赖与检查脚本，精确版本，lockfile v3 |
| `tsconfig.core.json` | 新增 | 独立严格 TS 配置；不 extends 根 `tsconfig.json`，`types: ["node"]`、`noEmit: true` |
| `vitest.config.ts` | 新增 | Node 环境；仅运行 `tests/unit/**/*.test.ts`；无测试时不通过 |
| `tests/fixtures/initialization-manifest.json` | 新增 | 源/仓库文档摘要、必需文件、依赖版本、任务状态基线 |
| `tests/unit/initialization.test.ts` | 新增 | 初始化文档/状态/Ignore/工具链结构测试（8 个用例） |
| `.git/` | 本地仓库元数据 | `git init -b main` 新建；无提交、无远程 |
| `node_modules/` | 安装产物（忽略） | 仅本地开发依赖，不纳入版本管理 |

没有修改源目录中的任何文件；没有新增业务脚本、内容配置、场景、资源或存档代码。

## 4. 输入输出、接口与数据契约

- **未修改游戏数据契约、业务接口、JSON 内容配置或存档结构。** `DATA_SCHEMA.md` 原样保留；本任务不创建内容资源。
- 新增的开发工具入口仅为根 `package.json` 的 `typecheck:core`、`test:core`、`test:core:watch`。
- `tests/fixtures/initialization-manifest.json` 是初始化验收夹具，不是游戏内容配置；后续合法更新文档/任务状态时应同步维护。
- TASK-001B 如需保留这些脚本，必须与真实引擎生成的 `package.json` 安全合并，不能直接覆盖。

## 5. 自动化验收与实际执行

### 5.1 环境事实

| 检测对象 | 实际结果 | 说明 |
|---|---|---|
| 工作目录 | `D:\aiworkplace\gamedev` | 初始化前只有 `townshop\`，其内为输入目录与 ZIP |
| 已有项目/Git | 未发现可复用仓库 | 工作区、`townshop` 及父目录 `git rev-parse` 均无仓库；目标 `town-shop` 不存在 |
| Node.js | v24.22.1 | 实测 `node --version` |
| npm | 11.19.1 | `npm.ps1` 被执行策略阻止；`cmd.exe /d /c npm --version` 与 `npm.cmd` 成功；未修改策略 |
| npm registry | 可访问 | `npm ping` PONG；registry 为 `https://registry.npmjs.org/` |
| Git | 2.56.0.windows.3 | `git --version`；本地新建仓库，无全局写入 |
| Cocos Creator | 3.8.8 | `D:\app\cocos\editors\Creator\3.8.8\CocosCreator.exe` 的 `FileVersion`/`ProductVersion`；不在 PATH；未启动 |
| Cocos 模板 | `empty-2d` 存在 | 只读查看官方模板，作为 `.gitignore` 参考；未复制为工程 |
| Cocos Dashboard | 2.2.2.1515，运行中 | `D:\app\CocosDashboard`，卸载注册表版本信息与进程检测 |
| 微信开发者工具 | 未发现 | PATH、常见目录、卸载注册表、开始菜单和 `cua.findApps` 均无；未验证导入/编译 |

### 5.2 实际执行的命令与结果

以下命令均从 `D:\aiworkplace\gamedev\town-shop` 执行；PowerShell 中使用 `npm.cmd`。

| 实际命令/动作 | 实际结果 |
|---|---|
| `git init -b main` | 退出码 0；`Initialized empty Git repository in D:/aiworkplace/gamedev/town-shop/.git/` |
| 只读检测 `node --version`、`git --version`、`cmd.exe /d /c npm --version` | 分别输出 `v24.22.1`、`git version 2.56.0.windows.3`、`11.19.1` |
| `npm ping --registry=https://registry.npmjs.org/` | 退出码 0；`PONG`，registry 可访问 |
| `npm install --ignore-scripts --no-fund --no-audit` | 退出码 0；`added 44 packages in 47s` |
| `npm ci --ignore-scripts --no-fund --no-audit` | 退出码 0；`added 44 packages in 7s`；按 lockfile 重建成功 |
| `npm ls --depth=0` | 退出码 0；`@types/node@24.19.5`、`typescript@5.9.3`、`vitest@4.0.18`，无缺失/无效依赖 |
| `npm run typecheck:core`（多次实跑，含安装后与 `npm ci` 后） | 每次退出码均为 0；无类型诊断输出 |
| `npm run test:core`（多次实跑，含安装后与 `npm ci` 后） | 每次退出码均为 0；均为 `Test Files 1 passed (1)`、`Tests 8 passed (8)`；`npm ci` 后一次耗时 404 ms（测试 21 ms） |
| `git diff --no-index --unified=1 -- <源>/ROADMAP.md docs/ROADMAP.md` | 退出码 1 是预期的“存在差异”；仅显示文件头状态、三行任务状态和末尾实测记录说明的修改，无其他差异 |

实测限制：测试明确运行在 Node 环境，不收集 Cocos、DOM 或浏览器 globals；未运行 `test:core:watch`（它只是监听模式入口），未运行任何 `dev`、`build`、`preview` 或 `validate:content` 命令，因为本任务没有创建这些脚本。

### 5.3 输入文档完整性与源资料保护

初始化时先只读计算输入摘要，再复制；对非 ROADMAP 文件与复制结果做 SHA-256 比较。下表为实际输入摘要与仓库摘要：

| 基础文档 | 输入 SHA-256 | 仓库 SHA-256 | 关系 |
|---|---|---|---|
| `AGENTS.md` | `d6cabbf02b15a809d6a4e8befeb663008ff01effbb0da60a562bf867677dae7d` | 同左 | 逐字节一致 |
| `GDD.md` | `ab60d8c400b709238dbfa599716609ce085bf6d9b24a1aee80e52375c7ab359f` | 同左 | 逐字节一致 |
| `MVP.md` | `7e83d33f30ce4a14886354abe716c682c73af98b8e8bee54029ee5f1e3cccc34` | 同左 | 逐字节一致 |
| `ARCHITECTURE.md` | `f301f905b081a9e81508309d566dc036007bbca253c59089b58e2aba0b54f1eb` | 同左 | 逐字节一致 |
| `DATA_SCHEMA.md` | `8b675178f010488875689f4dce01e57c40dbc9b737e74452aa2baa42dd6ef904` | 同左 | 逐字节一致 |
| `ROADMAP.md` | `44c7642de1b1d4595ff9fc3f96551312ea007eec8a66538e72cdb3aab68b9bad` | `ecddf2fe4d96349e1c6f65823a6919937af730b51c627bd36439ee0cba01f616` | 仅状态相关更新（含策划验收后的 DONE/IN_PROGRESS） |

另：`DS_INIT_PROMPT.md` 输入 SHA-256 为 `0db28c423cc9f09ea37d7d862488519186395343d97164fbacdd2524caa0f4a9`；源目录 ZIP 与七份输入在初始化后仍存在。最终源目录保留检查见 5.5。

### 5.4 测试覆盖范围（当前）

A 阶段 `tests/unit/initialization.test.ts` 的 8 项断言验证（B 接入后新增场景标题断言，当前共 9 项）：

1. `AGENTS.md` 位于根而非 `docs/`，清单内文档都在预期路径；
2. 文档摘要与清单一致，ROADMAP 的仓库摘要与输入摘要不同；
3. A 验收提交时 ROADMAP 的 TASK-001A 为 `DONE`，TASK-001B 以 `IN_PROGRESS` 开头，TASK-001C 以 `BLOCKED` 开头（后续状态以 ROADMAP 当前记录为准）；
4. README、ADR、任务记录、锁文件、配置与测试文件存在；
5. 不存在 `assets/`、`settings/`、根 `tsconfig.json` 或任何 `.meta` / `.scene` / `.prefab` / `.fire` 文件；
6. 开发依赖为精确的 3 个版本，脚本内容固定，lockfile v3 与清单一致；
7. `tsconfig.core.json` 不继承其他配置，启用 `strict`、Node 类型、`noEmit`，并包含测试；
8. `.gitignore` 覆盖关键缓存/日志/机密路径，且不忽略 `assets`、`settings` 或 `*.meta`。

这些是**初始化结构/配置测试**，不是业务测试，也不验证 Cocos 编译、H5、微信或真机。

### 5.5 Git 检查与源资料保留

- 首次提交前审阅了 TASK-001A 暂存内容：`git diff --cached --name-status` 仅列出 17 个计划内初始化文件；`git diff --cached --check` 退出码 0，无空白错误。`git diff --no-index` 对照源 ROADMAP 的差异仅为状态相关文字。
- 按用户验收与明确授权，使用提交信息 `chore: initialize town-shop baseline (TASK-001A)` 创建首次基线提交；Git 提交身份由用户提供，仅写入本仓库本地配置。无远程、未推送、未改写历史；首次提交后的具体变更进入 TASK-001B 记录。
- 首次提交前检查中，`git check-ignore -v node_modules/typescript/package.json` 输出命中 `.gitignore:2:node_modules/`；对当时尚不存在的未来真实资源路径 `assets/example.meta` 与 `settings/example.json` 运行 `git check-ignore -v --no-index` 退出码为 1（未命中忽略规则），证明 `.gitignore` 不会整体排除 `.meta` 或 `settings`。
- 初始化结束后重新只读核对源目录：六份基础文档与 `DS_INIT_PROMPT.md` 的 SHA-256 与初始化前一致（同 5.3 及环境记录），`TownShop_DevKit_v0.1.zip` 仍为 35,171 字节；源目录无写入、重命名或删除。

## 6. 人工验收步骤

- 审阅 [README.md](../../README.md)、[docs/DECISIONS.md](../DECISIONS.md)、本记录及暂存的差异，确认范围仅为初始化。
- 核对上方基线映射和 SHA-256；应看到根 `AGENTS.md` 与五份 `docs/` 文档，源目录七份资料和 ZIP 仍在原处。
- 当前目录应没有 `assets`、`settings`、根 `tsconfig.json`、`.meta`、`.scene` 或 `.prefab`；不应期待游戏可启动。
- 可在项目根复跑：`npm.cmd run typecheck:core`、`npm.cmd run test:core`；两者应真实通过（见 5.2 的本次结果）。
- 无需为 TASK-001A 安装新软件。TASK-001B/C 的具体 Editor 与微信操作、目标路径和预期见 README 第 6 节；本次未执行，不应把步骤当成已验证事实。

## 7. 已知问题、未验证、阻塞与风险

- **TASK-001B：BLOCKED（未开始）**。虽然本机检测到 Cocos Creator 3.8.8 与 Dashboard，但本任务只授权 A；Editor 是否能正常打开、许可/登录状态、工程创建、预览都未由实际 GUI 验证，需要用户后续明确授权。
- **TASK-001C：BLOCKED（未开始）**。依赖 B；微信开发者工具未发现；没有合法测试 AppID/真实 AppID 的验证记录；H5、微信编译、真机运行均未执行。
- **不是可运行项目**：没有引擎工程、场景、业务系统、构建脚本或游戏运行结果；当前唯一可运行的是独立开发期检查。
- **PowerShell/环境**：`npm.ps1` 被执行策略阻止，必须用 `npm.cmd` 或调整终端；未改系统策略。项目锁定的工具链在 Node v24.22.1 下验证，未验证其他 Node 主版本或平台。
- **Git**：仓库在 `main` 分支但尚无提交；未检测到用户提交身份，提交前需配置合法身份；不修改全局配置。项目 `.gitattributes` 固定 LF，但未来新增文件仍应检查实际差异。
- **后续合并风险**：根 `package.json` 及脚本未来必须与 Cocos 生成的清单合并；`.gitignore` 的引擎缓存项需按真实工程复核，严禁覆盖真实 `.meta`/settings。A 阶段“无引擎工件”测试在 B 接入真实工程后必须改写。
- **内容契约未实施**：当前没有任何配置或存档字段落地，因此没有 `validate:content` 或业务测试；不应对其宣称完成。

## 8. 策划验收结论与后续授权

- 2026-12-17：策划/用户接受 TASK-001A 初始化报告，任务状态改为 `DONE`，并授权按指定提交信息创建首次 Git 提交。
- 用户提供了 Git 作者身份，仅用于本仓库本地 Git 配置；未伪造身份，未修改全局配置。
- 用户已授权 TASK-001B，以及在 B 验收通过且微信开发者工具可用时执行 TASK-001C。
- 截至本记录提交时没有其他阻塞 TASK-001A 的待确认问题；B/C 的实际结果另见对应任务记录。

## 9. Git commit

首次基线提交已按用户明确授权创建，提交信息：`chore: initialize town-shop baseline (TASK-001A)`。首次提交身份由用户提供，仅写入本仓库本地配置。后续提交或推送须遵守当前用户授权与 AGENTS.md；本次未推送。

## 10. 下一步建议

TASK-001A 已通过验收并完成首次基线提交；按用户授权进入 **TASK-001B**，以真实 Cocos Editor 工程为唯一依据完成接入、场景、H5 与平台验证，再按条件执行 TASK-001C。不开始任何 TASK-002 业务任务。
