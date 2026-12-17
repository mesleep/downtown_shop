# 《小城有间店》 town-shop

> **当前状态：TASK-001A 已由策划验收（DONE）；TASK-001B 已授权，真实引擎接入尚未完成。**
> 这是文档与独立开发工具链仓库，**在真实 Cocos 工程接入并验证前仍不是可运行的游戏项目**。当前没有游戏业务代码、场景、资源配置、H5 构建或微信小游戏构建。

## 1. 路径与输入资料

- **项目根 / 唯一 Git 根**：`D:\aiworkplace\gamedev\town-shop`
- **源资料目录（只读）**：`D:\aiworkplace\gamedev\townshop\TownShopDesign`
- 工作区实际把输入包放在 `townshop\` 容器目录中；该目录另有原始 `TownShop_DevKit_v0.1.zip`。本次没有改写任何源文件或压缩包。
- 七份输入均已完整阅读。`DS_INIT_PROMPT.md` 是本次执行说明，保留在源资料目录，不属于六份长期基线文档。详细任务记录见 [docs/tasks/TASK-001A.md](docs/tasks/TASK-001A.md)。

### 基线文档映射

| 输入文件 | 仓库位置 | 复制/变更情况 |
|---|---|---|
| `AGENTS.md` | [AGENTS.md](AGENTS.md) | 与输入逐字节一致，作为根规范 |
| `GDD.md` | [docs/GDD.md](docs/GDD.md) | 与输入逐字节一致 |
| `MVP.md` | [docs/MVP.md](docs/MVP.md) | 与输入逐字节一致 |
| `ARCHITECTURE.md` | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 与输入逐字节一致 |
| `DATA_SCHEMA.md` | [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) | 与输入逐字节一致 |
| `ROADMAP.md` | [docs/ROADMAP.md](docs/ROADMAP.md) | 仅更新文件头状态、TASK-001A/B/C 状态行及“实测记录”说明；设计内容与任务顺序不变 |

## 2. 环境检测结果（2026-12-17）

| 工具 | 实际检测结果 |
|---|---|
| Node.js | **v24.22.1**，`D:\code\node\node.exe` |
| npm | **11.19.1**，经 `D:\code\node\npm.cmd` 或 `cmd.exe` 调用成功；npm registry 可访问，项目依赖已安装 |
| Git | **2.56.0.windows.3**，`D:\code\Git\cmd\git.exe` |
| Cocos Creator | **已检测到 3.8.8**：`D:\app\cocos\editors\Creator\3.8.8\CocosCreator.exe`，`FileVersion`/`ProductVersion` 均为 `3.8.8`；自带 `empty-2d` 模板。**本次未启动 Creator、未创建或打开工程、未验证预览** |
| Cocos Dashboard | 已检测到 **2.2.2.1515**，检测时进程正在运行，安装位置 `D:\app\CocosDashboard`；`CocosCreator.exe` 不在 `PATH` 中 |
| 微信开发者工具 | **未发现**（不在 `PATH`，常见安装目录未找到，卸载注册表无对应条目，开始菜单/可用应用发现也未找到）；本机有普通微信客户端，但它不是开发者工具 |
| Cocos CLI | 不在 `PATH`；未调用，本任务不依赖它 |

补充：

- 本机 PowerShell 的执行策略阻止运行 `npm.ps1`，因此当前 PowerShell 应使用 `npm.cmd`；本次**没有**修改全局执行策略或任何机器级配置。
- 全局 `user.name` / `user.email` 仍未设置；首次提交身份由用户提供，并仅写入本仓库的本地 Git 配置，未修改全局配置。
- “已检测到 Cocos Creator”只表示找到真实可执行文件及版本信息，不等于编辑器能正常打开、可登录/有合法许可或能创建工程；这些属于 TASK-001B 验证范围。

## 3. 当前实际目录

```text
town-shop/
├── .git/                              # 新建的本地仓库；未提交
├── .gitattributes                     # 文本行尾与二进制规则
├── .gitignore                         # 缓存、构建、node_modules、日志、私密配置
├── AGENTS.md                          # 根规范（原样）
├── README.md
├── package.json                       # 独立开发期清单，不是引擎生成的工程清单
├── package-lock.json                  # npm lockfileVersion 3
├── tsconfig.core.json                 # 不 extends 根/引擎 tsconfig 的严格 TS 检查
├── vitest.config.ts                   # Node 环境，仅 tests/unit/**/*.test.ts
├── docs/
│   ├── GDD.md
│   ├── MVP.md
│   ├── ARCHITECTURE.md
│   ├── DATA_SCHEMA.md
│   ├── ROADMAP.md
│   ├── DECISIONS.md                   # ADR-001～003
│   └── tasks/
│       └── TASK-001A.md               # 本次执行、验收证据与待办
├── tests/
│   ├── fixtures/
│   │   └── initialization-manifest.json
│   └── unit/
│       └── initialization.test.ts     # 初始化基线/配置测试
└── node_modules/                      # 本地安装，已忽略，不提交
```

刻意**不存在**：`assets/`、`settings/`、根 `tsconfig.json`、任何 `.meta` / `.scene` / `.prefab`、Cocos 缓存或构建输出。根 `tsconfig.json` 的名称预留给未来实际 Cocos Editor 生成的文件。

## 4. 当前可运行的检查

在项目根执行（本机 PowerShell 用 `npm.cmd`；其他常规终端可用 `npm run`）：

```powershell
Set-Location 'D:\aiworkplace\gamedev\town-shop'
npm.cmd ci --ignore-scripts --no-fund --no-audit
npm.cmd run typecheck:core
npm.cmd run test:core
```

- `typecheck:core`：`tsc -p tsconfig.core.json --noEmit`，只检查 `tests/**/*.ts` 和 `vitest.config.ts`，使用严格选项，不依赖 Cocos、DOM 或引擎类型。
- `test:core`：`vitest run --config vitest.config.ts`，在 Node 中运行初始化结构测试。
- `test:core:watch`：同一测试集的监听模式，仅开发时使用。
- 最新实测摘要（2026-12-17）：`npm ci` 退出码 0（added 44 packages in 7s）；`typecheck:core` 退出码 0、无诊断；`test:core` 1 个测试文件、8/8 个用例通过，退出码 0。

这些检查只证明独立工具链与初始化基线有效，**不是**游戏逻辑、内容配置、Cocos 编译、H5 预览或微信运行测试。当前没有资源内容，所以没有创建 `validate:content`。测试范围见 [docs/tasks/TASK-001A.md](docs/tasks/TASK-001A.md)。

## 5. 启动和构建步骤

**当前没有可用的游戏启动、H5 预览或构建命令。** 不要运行或依赖不存在的 `npm run dev`、`npm run build`、`npm run preview`。`typecheck:core` 只是独立 TypeScript 静态检查，不等于游戏编译。

TASK-001B/C 完成并记录真实验证前，本项目不能宣称可运行、可在浏览器游玩、可导入微信开发者工具或已在真机通过。

## 6. 后续接入步骤（TASK-001B/C，本次未执行）

用户已授权执行 TASK-001B，并授权在 B 验收通过且微信开发者工具可用时执行 TASK-001C。Cocos Creator 3.8.8 已在本机发现，因此不需要先重复安装；但尚未由编辑器完成验证。

1. **确认编辑器可用（用户操作）**：从 Cocos Dashboard 打开已安装的 Creator 3.8.8，确认可启动、许可/登录状态正常，并记录实际小版本。不要直接覆盖或导入当前非空项目根。
2. **通过 Editor 新建真实 2D 工程（用户操作，供 TASK-001B 使用）**：在 Dashboard 选择新建项目与 `Empty(2D)` 模板，先放在项目仓库之外的独立临时目录，例如 `D:\aiworkplace\gamedev\cocos-bootstrap`（本次未创建）。创建后把临时工程绝对路径、Editor 显示的版本和必要截图/日志反馈给开发者，然后停止，不要自行把文件复制进本仓库。
3. **安全合并（TASK-001B，待授权）**：先列出 Editor 实际生成文件与现有文件的冲突；保留真实 UUID、`.meta`、场景、`settings`、生成的 `package.json` / `tsconfig.json`，同时保留唯一 `.git` 历史、`AGENTS.md`、`docs/`、独立检查配置和锁文件。必要时以真实工程为根迁移文档/记录，绝不产生两个长期游戏根；引擎 `package.json` 与现有开发脚本需谨慎合并并重新验证。随后用 Editor 建立真实灰盒/空场景并验证打开、预览；补充/更新测试，不能用 A 阶段“不得存在引擎工件”的测试当成 B 的验收。
4. **H5 预览（TASK-001B）**：用实际安装的 Creator 3.8.8 打开合并后工程，在 Editor 中预览 H5 并记录真实结果；本任务没有执行这一步。
5. **微信小游戏（TASK-001C，待授权）**：
   - 安装微信开发者工具；这是 TASK-001C 所缺的工具。
   - 在 Creator 的构建面板按安装版官方文档构建微信小游戏目标，记录实际构建目录和版本；不得伪造 AppID、构建日志或上传结果。
   - 在微信开发者工具中导入该真实构建目录、编译；需要合法测试 AppID 或真实 AppID 的步骤由用户提供合法身份。H5 成功、微信编译成功、真机运行成功必须分别记录，不能互相替代。不要上传、提交审核或发布。

官方入口（来自 ARCHITECTURE.md）：

- Cocos Creator 3.8 手册：https://docs.cocos.com/creator/3.8/manual/zh/
- 发布到微信小游戏：https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-wechatgame.html

## 7. Git 状态与下一步

- 已执行 `git init -b main`，创建新仓库；首次基线提交为 `chore: initialize town-shop baseline (TASK-001A)`，无远程、未推送。
- 首次提交前已审阅 17 个初始化文件，`git diff --cached --check` 退出码 0；`node_modules/` 已被忽略，`assets/example.meta` 与 `settings/example.json` 不被忽略。提交身份由用户提供，仅写入仓库本地配置。
- 决策依据见 [docs/DECISIONS.md](docs/DECISIONS.md)，完整实测命令与结果见 [docs/tasks/TASK-001A.md](docs/tasks/TASK-001A.md)。

**下一步**：TASK-001A 已验收并形成基线。按用户授权进入 TASK-001B：先确认真实 Cocos 临时工程，再安全接入并验证；不实现任何经营系统。
