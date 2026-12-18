# TASK-001C — 微信小游戏构建、导入与编译验证

| 字段 | 内容 |
|---|---|
| 任务 ID | TASK-001C |
| 状态 | **DONE**（Cocos 构建、开发者工具导入/编译、模拟器横屏显示均通过；项目架构师于 2026-12-17 正式验收，真机未验证并留作后续待办） |
| 日期 | 2026-12-17（Asia/Hong_Kong） |
| 项目根 | `D:\aiworkplace\gamedev\town-shop` |

## 1. 背景、目标与前置

用户授权：在 TASK-001B 验收通过且微信开发者工具可用时执行 TASK-001C。检测确认微信开发者工具已安装；B 的工程接入、Editor 打开、最终 H5 预览与独立检查已实际通过。C 仅做最低限度 smoke 包的构建、导入、编译与模拟器显示验证，不实现业务系统。

依据：`ARCHITECTURE.md` 第 7 节；`DS_INIT_PROMPT.md` 第三节与最后输出要求；用户本轮授权与停止/恢复 computer use 的指示。

## 2. 范围与禁止

- 仅做最低限度 smoke 包的构建、导入、编译与显示验证。
- 使用 Cocos Build 面板的官方测试默认 AppID，以及在微信开发者工具中由官方“测试号”功能分配的测试身份；不使用、猜测或伪造真实 AppID。
- 不上传、不申请审核、不发布、不连接真实支付/登录/服务器。
- 不修改微信开发者工具的全局系统配置或用户账户；构建/调试配置改动仅在已忽略的本地产物内。
- 用户暂停 computer use 期间不发送 GUI 输入；恢复授权后继续完成 C 的编译与模拟器检查。

## 3. 工具与版本

| 工具 | 实测 |
|---|---|
| Cocos Creator | 3.8.8，`D:\app\cocos\editors\Creator\3.8.8\CocosCreator.exe`，实际用于 H5 预览和微信构建 |
| 微信开发者工具 | Stable **2.02.2612010**，`D:\app\微信web开发者工具\微信开发者工具.exe`；卸载注册表 DisplayVersion `2.02.2612010`，EXE FileVersion `2.02.0` |
| 微信登录态 | 启动日志：`hasUser: true`、`isTourist: false`、`loginStatus: 'SUCCESS'`；未记录或提交凭据、Cookie、Token |
| 微信调试基础库 | 使用官方列表中可用的 **3.15.3**（见第 4.3 节） |
| Node/npm | v24.22.1 / 11.19.1，用于独立检查，不用于微信编译 |

环境注意：当前代理环境继承了 `ELECTRON_RUN_AS_NODE=1`。直接启动微信开发者工具会在无窗口情况下退出 0；仅为子进程移除该变量后成功启动，未修改系统环境。

## 4. 实际执行与结果

### 4.1 Cocos Creator 微信小游戏构建

- 在 Creator 3.8.8 的 Build 面板选择 **WeChat Mini Game**。
- 项目名 `town-shop`；构建根 `project://build`；平台子目录 `wechatgame`；起始场景 `db://assets/scene.scene`，场景列表包含它。
- 微信平台特有选项：**Orientation = Landscape**；AppID 使用面板默认值 `wx6ac3f5090a6b99c5`（Cocos 微信发布文档说明这是默认官方测试值，非真实账号）。
- 首次构建于 16:02:32 启动，16:04:26 成功（1 min 53 s）；该次构建使用了文案回退后的占位场景，因此不作为最终产物。
- 修复最终场景文案与 Overflow 后，通过 Build 历史的 **Rebuild** 重新构建，**18:06:34 显示 success，用时 27 s**；Build 面板通知 `2026-12-17 18:06:34 build success in 27 s!`。
- 最终产物目录：`D:\aiworkplace\gamedev\town-shop\build\wechatgame`（`build/` 已忽略，不提交），30 个文件、约 2.98 MB；包含 `game.json`、`project.config.json`、`game.js`、`application.js`、`src/`、`assets/`、`cocos-js/` 等。
- 关键生成配置：`build/wechatgame/game.json` → `"deviceOrientation": "landscapeRight"`；`project.config.json` 由 Creator 重置为 `compileType: "game"`、`appid: "wx6ac3f5090a6b99c5"`、`libVersion: "widelyUsed"`。这证明 WeChat 构建产物的横屏方向设置生效。
- 最终构建的 `build/wechatgame/assets/main/import/92/92fb6728-757a-4af1-8e2b-8e00f7dd19d3.json` 中可检索到精确标题 `小城有间店 — Development Build`，确认不是旧占位构建。
- 构建过程自动排队了一个与本任务无关的 `openpaas`（3000+ Platforms）构建；发现后手动取消，未产出可用 openpaas 包，并删除了正式仓库内仅由该任务生成的 `build/openpaas` 部分目录。其失败/取消状态不是微信构建失败。
- 构建状态和完整任务选项保存在被忽略的 `profiles/v2/packages/builder.json`；未把 build profile 当已提交配置。

### 4.2 微信开发者工具导入与测试身份

- 实际启动微信开发者工具后，窗口 `项目列表` 可见；进入“小游戏”标签页，点击“导入”。
- 选择目录 `D:\aiworkplace\gamedev\town-shop\build\wechatgame`，项目名 `town-shop`。首次使用 Cocos 默认测试 AppID `wx6ac3f5090a6b99c5` 时，工具提示“游客 AppID 无法使用此功能”。
- 点击界面上的官方“使用测试号”，开发者工具分配了自己的测试 AppID **`wx7cd3c41341aab1e9`**；没有注册真实账号或提供真实 AppID。导入创建成功，项目窗口标题 `town-shop`，顶部显示 `小游戏模式`。
- 导入后，工具修改被忽略的 `build/wechatgame/project.config.json` 并生成 `build/wechatgame/project.private.config.json`；这些文件不入库、未暂存。
- 未上传、未提交审核、未发布。

### 4.3 编译故障与解决

- 使用 Creator 默认 `libVersion: "widelyUsed"` 时，工具日志反复出现 `getcompiler error Builder initialization timeout`、`refreshAndGetLocalAnalyzer error Builder initialization timeout`；模拟器黑屏/无响应，项目窗口一度不响应。该问题与项目代码无关，场景只有内置 Label。
- 排查时将已忽略构建副本的 `project.config.json` 调整为 **`libVersion: "3.15.3"`**（官方可用基础库列表中的版本），并使用工具分配的官方测试号 `wx7cd3c41341aab1e9`，然后重新启动微信开发者工具。
- 调整后日志出现 `BuilderFactory createBuilder builder.ready() done type=simulator targetPlatform=mini-weixin`（2026-12-17 18:21:33），模拟器成功加载并运行场景。
- 当前被忽略的 `build/wechatgame/project.config.json` 中 `compileType: "game"`、`appid: "wx7cd3c41341aab1e9"`、`libVersion: "3.15.3"`；有效 JSON。`game.json` 仍为 `deviceOrientation: "landscapeRight"`。
- 复现注意：Creator 再次 Rebuild 会重置这些字段为 `wx6ac3f5090a6b99c5` / `widelyUsed`，之后需在开发者工具“本地设置”选择 3.15.3 并重新使用官方测试号，或仅对忽略的构建副本做同样调整。该兼容设置未写入受版本管理的游戏源码。

### 4.4 最终编译与模拟器显示（通过）

- 微信开发者工具最终实际运行状态（2026-12-17 18:22 左右）：
  - 窗口标题 `town-shop - 2.02.2612010 Stable`，`小游戏模式`；
  - 模拟器为横屏手机外框，黑色游戏画布中央显示白色横排标题 **小城有间店 — Development Build**；
  - 微信开发者工具底部状态栏显示 **0 errors / 0 warnings**；
  - 控制台有一条非阻塞的 `readFileSync:fail no such file or directory "http://usr/gamecaches/checklist.json"` 提示，以及 `LoadScene db://assets/scene.scene` 日志；不阻碍标题显示。
- 左侧代码编辑器首页显示 GitLens 欢迎页，这是开发者工具内置编辑器的欢迎页，不是游戏画面；游戏画面以右侧模拟器为准。
- 编译日志 `C:\Users\94536\AppData\Local\微信开发者工具\User Data\90ffad93c907e2e804c0eeddee13f8a4\WeappLog\logs\2026-12-17-18-21-27-618.log` 记录 builder 就绪及场景加载；未出现此前的 Builder initialization timeout。
- **结论**：Cocos 微信小游戏构建通过，微信开发者工具导入通过，开发者工具编译/模拟器显示通过；**真机运行未验证**。

### 4.5 H5 与真机

- H5 预览由 Cocos Editor 打开浏览器并显示最终标题，详情见 [TASK-001B.md](TASK-001B.md) 第 5.4 节。
- 真机预览、手机运行、性能/FPS、上传审核均未执行；H5 调试 HUD 的 60 FPS 只属于桌面浏览器预览，不代表微信模拟器或真机。

## 5. 配置/接口/契约

- 未新增游戏内容、存档字段或支付/账号接口。
- Engine 生成的 `game.json`、`project.config.json` 等构建产物及 build profile 已忽略；测试 AppID 只存在于忽略的构建/工具配置，未写入受版本管理的业务源码。
- WeChat 构建的 `orientation=Landscape` 在当前任务配置中设置，生成 `game.json` 证明为 `landscapeRight`；新环境需在 Creator Build 面板重设或导出并审阅构建配置。

## 6. 人工验收步骤

1. 用 Cocos Creator 3.8.8 打开 `town-shop` 并点击 Browser 预览，确认 `http://localhost:7456` 黑底显示 `小城有间店 — Development Build`。
2. 在 Creator Build 面板确认 WeChat Mini Game 的 Orientation 为 Landscape，可查看 `build/wechatgame/game.json` 的 `deviceOrientation: landscapeRight`。
3. 打开微信开发者工具“小游戏”项目 `town-shop`（或导入 `build\wechatgame`），使用官方测试号；若刚 Rebuild，按第 4.3 节将基础库设为 3.15.3。点击编译并信任运行。
4. 预期：横屏模拟器黑底显示 `小城有间店 — Development Build`，底部 0 errors / 0 warnings。当前本机已实际得到该结果。
5. 真机验证不在本次已通过范围内；如需要，另用合法测试 AppID 与真机执行并单独记录，不上传、不发布。

## 7. 已知问题、未验证与阻塞

- **已解除的阻塞**：`widelyUsed` 导致微信编译器初始化超时；改用基础库 3.15.3 + 官方测试号后，构建/编译/模拟器显示通过。
- **未验证**：真机运行、微信模拟器帧率/内存、安全区、横竖屏切换、上传审核。不得把模拟器通过写成真机通过。
- **复现注意**：Creator Rebuild 会重置本地 DevTools 兼容字段（基础库、测试号）；本地产物不提交，需按 README 重设。
- **非阻塞提示**：模拟器控制台出现 `gamecaches/checklist.json` 不存在提示；场景正常显示。若后续引入缓存逻辑需再评估，当前不把它当错误或已修复项。
- 不保留/提交 `build/`、`library/`、`temp/`、`profiles/`、`project.private.config.json`、`tools/package-private-keys/*.key` 或任何登录/私有信息。

## 8. 验收状态与待确认

- **已验收**：项目架构师于 2026-12-17 在“游戏开发入门建议”对话中确认接受 TASK-001B/C 工程验收结果，M0 完成；真机测试作为后续待办保留。架构师随后下发 TASK-002，本机在 TASK-002 中再次复验了微信构建/模拟器（见 TASK-002.md）。
- **仍待用户确认**：是否授权提交 B/C 与 TASK-002 的当前改动（提交信息待用户指定）。

## 9. Git commit

无 TASK-001C 提交。仅保留 TASK-001A 首次提交 `926a2e1ba2c4a50e16f309fc2561a0bca95b47c1`；B/C 文档与配置变更已暂存、未提交、未推送。

## 10. 下一步建议

架构师已下发并在实施 TASK-002；完成后由架构师审查，不自动进入 TASK-003。真机验证如需补做，单独记录，不与模拟器验证混淆；Git 提交待用户授权。
