# TASK-001B — 接入真实 Cocos Creator 3.8.8 工程

| 字段 | 内容 |
|---|---|
| 任务 ID | TASK-001B |
| 状态 | **DONE**（工程接入、Editor 打开、最终 H5 预览、独立检查均通过；项目架构师于 2026-12-17 正式验收 B/C，真机测试保留为后续待办） |
| 日期 | 2026-12-17（Asia/Hong_Kong） |
| 项目根 | `D:\aiworkplace\gamedev\town-shop` |
| 临时代码来源 | `D:\aiworkplace\gamedev\town-shop-engine-temp`（保留，不作为第二工程根） |

## 1. 背景、目标与依据

用户接受 TASK-001A 报告后，授权执行 TASK-001B，并授权在 B 验收通过且微信开发者工具可用时执行 TASK-001C。目标是用真实 Cocos Creator 3.8.8 生成并验证工程，保留已验收的 Git 基线、文档、独立工具链与真实 `.meta`，不伪造引擎文件，不开始业务系统。

依据：`AGENTS.md`；`ARCHITECTURE.md` 第 1、2、7 节；`DS_INIT_PROMPT.md` 第三、四、五节；用户本轮授权与“停止 computer use、先出报告”的指示。

## 2. 范围与禁止事项

- 先完成 TASK-001A 的验收状态回填与首次 Git 提交，再接入引擎。
- 核对临时工程真实性；保留 UUID、`.meta`、Editor 管理的 `settings` 与 `tsconfig.json`。
- 不复制临时 `.git`、`library`、`temp`、`profiles` 或无关构建产物；不产生第二个长期工程根。
- 不手改 `.scene` 序列化或伪造 `.meta`；不新增无实际用途的业务类/空业务目录。
- 不提交 B/C 变更；首次提交仅包含 TASK-001A 基线（提交信息由用户指定）。
- 用户停止 computer use 期间不发送 GUI 输入；恢复授权后，只通过 Editor 修改最小必要属性并保存。

## 3. 实际变更

| 路径 | 实际内容 |
|---|---|
| `AGENTS.md`、`docs/{GDD,MVP,ARCHITECTURE,DATA_SCHEMA}.md` | 保持 A 基线原样 |
| `docs/ROADMAP.md`、`docs/tasks/TASK-001A.md`、`tests/fixtures/initialization-manifest.json` | A 验收为 DONE、记录首次提交；B/C 最终为 NEEDS_REVIEW |
| `package.json` | 合并真实 Editor 生成信息：`uuid=47a57cca-5f15-45e1-9806-e58969e75617`、`creator.version=3.8.8`；保留 `name=town-shop`、版本、开发依赖与独立脚本 |
| `.gitignore` | 保留 A 规则；按真实临时工程模板补入 `/native/`，原有 `/library/`、`/temp/`、`/local/`、`/build/`、`/profiles/` 继续忽略，不忽略 `assets`、`.meta`、`settings`；`*.key` 保护构建生成的私钥 |
| `tsconfig.json` | 从真实临时工程原样复制，保留 `extends: ./temp/tsconfig.cocos.json` 与生成时 `strict: false`；未用于独立 `typecheck:core` |
| `.creator/default-meta.json`、`settings/v2/packages/{builder,cocos-service,device,engine,information,program,project}.json` | 来自真实临时工程，复制时逐文件哈希一致 |
| `assets/scene.scene`、`assets/scene.scene.meta`、`assets/scenes.meta`、空 `assets/scenes/` | 由真实 Cocos Creator 3.8.8 Editor 保存/生成；不得手改 |
| `vitest.config.ts` | 在 `esbuild.tsconfigRaw` 中显式给出测试转换选项，隔离引擎根 `tsconfig.json` 对临时 `temp/tsconfig.cocos.json` 的依赖 |
| `tests/unit/initialization.test.ts`、`tests/fixtures/initialization-manifest.json` | 将 A 阶段“不得存在引擎文件”的断言改为真实工程接入断言（UUID、creator 版本、根 tsconfig extends、真实资源、`.meta` 与资源成对、必需文件）；新增“真实 Editor 场景包含指定开发标题”的精确断言；其余文档摘要、任务状态、依赖锁、独立 tsconfig、忽略规则检查继续保留 |

临时工程的 `.git`、`library`、`temp`、`profiles`、`node_modules` 均未复制进正式仓库；`build/` 是正式仓库内后来由 Creator 生成的已忽略产物。没有新增任何游戏业务脚本、内容配置或存档字段。

## 4. 输入输出、接口与数据契约

- 未修改 GDD、MVP、ARCHITECTURE、DATA_SCHEMA 的业务契约；未新增内容配置或存档结构。
- 工程标识以真实生成物为准：项目 `uuid` 为 `47a57cca-5f15-45e1-9806-e58969e75617`；场景资源 `uuid` 为 `92fb6728-757a-4af1-8e2b-8e00f7dd19d3`（`assets/scene.scene.meta.uuid` 与场景内 `_id` 一致）；`assets/scenes.meta.uuid` 为 `3aa44e05-ca03-486f-b643-43f2c26a3b3c`。
- 开发命令保持不变：`npm.cmd run typecheck:core`、`npm.cmd run test:core`。未新增 build/dev/preview 脚本；引擎构建由 Creator 面板执行。

## 5. 验收证据

### 5.1 临时工程真实性与接入

- 临时目录包含 Creator 写入的 `creator.version: "3.8.8"` 与 `uuid`、`.creator/default-meta.json`、7 个 `settings/v2/packages/*.json`、生成时 `tsconfig.json`、`assets/`（初始为空）以及 Editor 的 `library/`、`temp/`、`profiles/`。
- 由 Cocos Dashboard 启动 Creator 3.8.8 后，正式工程窗口标题实际为 `Untitled - town-shop - Cocos Creator 3.8.8`，随后显示 `scene.scene - town-shop - Cocos Creator 3.8.8`。
- `.creator`、`settings`、`tsconfig.json` 复制后与临时工程 SHA-256 逐文件一致；没有把临时 `.git` 或缓存带入。

### 5.2 独立工具链（未依赖 GUI）

在项目根以 `npm.cmd` 实际执行，均退出码 0：

- `npm ci --ignore-scripts --no-fund --no-audit` → 退出码 0，安装 44 个包。
- `npm run typecheck:core` → 退出码 0，无诊断输出。
- `npm run test:core` → 退出码 0，`Test Files 1 passed (1)`、`Tests 9 passed (9)`；其中场景标题测试精确断言 `cc.Label._string === "小城有间店 — Development Build"`。

测试仍只覆盖开发工具链/工程基线，不代表业务逻辑或真机。

### 5.3 真实 Editor 与最终场景

- Cocos Creator 3.8.8 打开了接入后的正式工程；Editor 自动生成了 `temp/`、`library/` 等已忽略目录。
- 通过 Editor 的保存场景对话框把默认未命名 2D 场景保存为 `assets/scene.scene`；Editor 生成了 `assets/scene.scene.meta`（`importer: scene`、`imported: true`）及目录 `assets/scenes.meta`。没有手工创建或手改序列化文件。
- 通过 Inspector 的 `Add Component → 2D → Label` 给 Canvas 添加内置 `cc.Label`；通过 Editor 把 `string` 设为精确文本 `小城有间店 — Development Build`。为让 H5 正常显示，将 `Overflow Process` 设为 `NONE`（未再使用撤销）。
- 最终磁盘状态已只读核对：`assets/scene.scene` 中唯一 `cc.Label._string` 为 `小城有间店 — Development Build`，`_overflow` 为 `0`，`_enableWrapText` 为 true；Editor 标题无 `*`，保存时间 2026-12-17 18:04:37。
- 过程中曾因一次撤销使文案回退为默认 `label` 并保存；之后由用户在 Editor 中恢复文案，我在 Editor 中只调整 Overflow 并保存。该回归已解除，最终 H5 与测试均针对修正后的版本。
- 清理了旧日志后重新预览，Creator 底部状态栏为 **0 errors / 0 warnings**。旧日志中的 3 个错误属于早先被取消的无关 openpaas 构建（`SIGTERM in task buildEngineCommand`），不是当前 smoke 场景的运行错误。

### 5.4 最终 H5 预览

- 点击 Creator 工具栏 Browser 预览后，Chrome 窗口标题 `Cocos Creator - town-shop - Google Chrome`，地址 `http://localhost:7456`。
- 页面真实渲染：黑色背景，中央白色横排标题 **小城有间店 — Development Build**；Cocos 调试 HUD 显示 60 FPS、Draw call 2、Frame time 约 0.98–0.99 ms。页面使用横屏 1280×720 设计分辨率（Cocos 工具栏显示 `Design Resolution (1280×720)`）。
- 该 H5 结果在保存后重新点击预览确认，最终态有效。

### 5.5 引擎与平台边界

- 微信小游戏构建、导入、编译与模拟器结果见 [TASK-001C.md](TASK-001C.md)。
- 未做真机、业务逻辑、性能优化或内容配置验证。

## 6. 人工验收步骤

1. 打开 Cocos Creator 3.8.8 的 `town-shop`，确认 `assets/scene.scene` 可打开，Canvas 的 `cc.Label.string` 为 `小城有间店 — Development Build`、Overflow 为 `NONE`。
2. 点击 Browser 预览，在 Chrome `http://localhost:7456` 看到黑底白色横排标题且无新错误。
3. 在项目根运行 `npm.cmd run typecheck:core` 与 `npm.cmd run test:core`，应分别为退出码 0 与 9/9 通过。
4. 审阅 [TASK-001C.md](TASK-001C.md) 中微信构建/开发者工具编译/模拟器证据，确认真机未验证。
5. 审阅暂存差异；如接受，由用户决定是否提交 B/C 改动。

## 7. 已知问题、未验证与风险

- **结构债（TASK-002 已在 Editor 中修复）**：B 阶段 smoke Label 曾直接挂在 Canvas 上，使 Canvas 的 UITransform 内容尺寸缩为约 598×50.4。TASK-002 已移除 Canvas 上的 Label、改为独立 `TitleLabel` 子节点并通过 H5/微信模拟器复验；Editor 序列化的 Canvas 尺寸历史值保留为非阻塞显示债，详见 DECISIONS ADR-011。
- 未验证微信小游戏真机、性能、安全区/横竖屏切换；只验证了桌面 H5 预览与微信开发者工具模拟器。
- 根 `package.json` 同时含引擎与开发字段，后续升级/合并需保留二者；`tsconfig.json` 原样保留，独立检查不依赖它。
- 没有新的 Git 提交授权；B/C 改动暂存不提交，禁止自动推送。
- 未发现仍阻塞 TASK-001B 的未解问题；真机项属于 TASK-001C 的未验证范围。

## 8. 验收状态与待确认

- **已验收**：项目架构师于 2026-12-17 在“游戏开发入门建议”对话中正式验收通过 TASK-001B/C，M0 完成；真机测试留作后续待办。用户已要求工程代理与架构师协作，架构师随后下发 TASK-002。
- **仍待用户确认**：是否授权提交当前暂存/工作区的 B/C 及后续 TASK-002 改动（提交信息待用户指定）。在获得授权前不自动 commit/push。

## 9. Git commit

- TASK-001A 基线提交：`926a2e1ba2c4a50e16f309fc2561a0bca95b47c1`（`chore: initialize town-shop baseline (TASK-001A)`）。
- **TASK-001B 的变更已暂存、尚未提交**；架构师已验收，但用户尚未给出新的提交授权，未推送。后续 TASK-002 的修改也保留在工作区，待架构师审查后由用户决定提交。

## 10. 下一步建议

架构师已下发并在实施 TASK-002（统一时钟/会话/确定性随机）；完成报告交架构师审查，不自动进入 TASK-003。Git 提交仍待用户明确授权。
*** End Patch
