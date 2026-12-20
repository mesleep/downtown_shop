# TASK-MAC-001 — macOS 开发环境接管检查

- **状态**：**DONE**（2026-12-20 架构师已接受 TASK-MAC-001 为 DONE；原始接管检查记录保留如下）
- **日期**：2026-12-20
- **依据**：ChatGPT 架构师在“微信小游戏开发路线”对话中的《致 DeepSeek：Mac 开发环境接管与项目继续开发指令》
- **范围**：只做环境接管、恢复依赖、验证现有工程与记录真实进度；不重构业务代码，不进入未授权的新业务范围

## 1. 结论

macOS 上的环境接管检查通过：仓库完整，`typecheck:core`、`test:core`、`validate:content` 均通过；真实 Cocos Creator 3.8.8 已打开现有工程和 `assets/scene.scene`，H5 预览 `http://localhost:7456` 可运行；已实际用键盘完成杂货店→老城街道→农贸市场→杂货店，完成一次采购、一次上架、虚拟摇杆输入并打开正式收银台。

这不是完整玩法验收。采购→备货→真实成交→连续收银→3 笔成交升级→扫码 6 分钟→跨多日账单的完整人工流程仍未走完，微信小游戏、真机和发布阶段验证仍未进行。TASK-006B 至 TASK-008B 继续按仓库文档记为 `IMPLEMENTED_PENDING_REVIEW`，没有改写为 `DONE`。

## 2. 项目、Git 与环境

接管前本机没有已下载的 `downtown_shop` 项目目录（用户 Home、工作区和 `mdfind` 均未找到）；按照架构师“如果本机尚未克隆仓库，再执行”的指示，使用正式仓库克隆到当前工作区。

| 项目 | 实测结果 |
|---|---|
| 项目根目录 | `/Users/a1-6/aiworkplace/downtown_shop` |
| GitHub remote | `origin https://github.com/mesleep/downtown_shop.git`（仅 clone/fetch，未 push） |
| 当前分支 | `main`，跟踪 `origin/main` |
| 接管起点 commit | `464b171` — `docs: record development progress as of 2026-12-20` |
| 接管前工作区 | 干净；克隆后无本地修改 |
| 主机 | Apple M5（`Mac17,2`），`arm64` |
| macOS | 27.3（Build 26C62） |
| Git | 2.54.0（Apple Git-157） |
| Node.js / npm | v24.22.3 / 11.19.1 |
| Cocos Dashboard | 2.2.2，已登录现有制作者账号；通过 Dashboard 导入并打开项目 |
| Cocos Creator | 3.8.8，`/Applications/Cocos/Creator/3.8.8/CocosCreator.app` |

本机初始 shell 的 PATH 中没有 `node` / `npm`。为恢复锁定依赖，下载官方 Node.js v24.22.3 macOS arm64 发行包到工作区外层的 `/Users/a1-6/aiworkplace/.tools/node-v24.22.3-darwin-arm64`，该发行包自带 npm 11.19.1；只在本次命令的子进程 PATH 中使用，没有改全局 PATH 或系统配置。此工具目录不在仓库内，不参与 Git。

自动化 shell 继承了 `ELECTRON_RUN_AS_NODE=1`。直接运行 Creator 二进制会被当作 Node 并报 `bad option: --project`；本次实际成功路径是通过已登录的 Cocos Dashboard 的“项目 → 导入项目 → 打开”。后续若要在此自动化 shell 里直接运行 Creator CLI，需要先移除该环境变量并确保 Creator 登录态可用。

## 3. 依赖恢复与自动化检查

执行目录：项目根目录。以下命令实际执行（`PATH` 指向上述本地 Node 工具链）：

```bash
npm ci --no-fund --no-audit
npm run typecheck:core
npm run test:core
npm run validate:content
```

| 检查 | 实际结果 |
|---|---|
| `npm ci --no-fund --no-audit` | 退出码 0，added 44 packages；npm 提示 esbuild/fsevents 的 install scripts 受 allowScripts 限制，但后续检查全部正常执行 |
| `npm run typecheck:core` | 退出码 0 |
| `npm run test:core`（首次干净克隆） | **219/220 通过，1 失败**：`assets/scenes.meta` 存在，但 `assets/scenes/` 为空目录，Git 不保留空目录导致干净克隆中资源不存在 |
| 最小修复后重跑 `npm run test:core` | 退出码 0，**39 个测试文件、220/220 通过** |
| `npm run validate:content` | 退出码 0，3/3 通过（读取真实 `assets/resources/configs` JSON） |

### 迁移发现与修复

`assets/scenes.meta` 是真实 Cocos 生成的目录 meta，历史文档也明确记录过空 `assets/scenes/`；但 Git 无法提交空目录，GitHub 克隆后该目录丢失，`tests/unit/initialization.test.ts` 的资源和 `.meta` 成对检查因此失败。这是 **macOS/干净克隆可复现性缺陷**，不是业务测试失败。

修复方式：新增 `assets/scenes/.gitkeep`，只用于让 Git 保留该空目录，不改 `.meta`、不重生成 UUID、不改业务代码。修复后全量测试 220/220 通过。

## 4. Cocos Creator 真实工程验证

通过 Cocos Dashboard 2.2.2 导入项目目录并用其项目菜单“打开”启动 Cocos Creator 3.8.8。启动后进入编辑器，实际双击打开 `assets/scene.scene`：

- 窗口标题为 `scene.scene - town-shop - Cocos Creator 3.8.8`，编辑器右下角显示 3.8.8。
- 资源管理器显示 `assets/resources`、`assets/scenes`、`assets/scripts`、`Market`、`OldStreet`、`scene` 三个场景及各自 `.meta`。
- 场景层级展开后为 `scene → Canvas → Camera / TitleLabel`；Canvas 带 `TS` 脚本标记（GameBootstrap），`TitleLabel` 是独立子节点，符合现有架构；启动完成后由运行时生成 WorldView/DebugHud 等，不写回序列化场景。
- 编辑器实际创建了忽略的 `library/`、`temp/`、`profiles/` 并生成 `temp/tsconfig.cocos.json`，首次也因版本打开自动更新了 `settings/v2/packages/cocos-service.json` 与 `information.json` 的本地化/账号相关字段；这些非任务改动在提交前恢复，未进入提交。
- 编辑器正常启动后点击顶部预览三角，创建 `http://localhost:7456`。预览加载成功，调试覆盖显示 FPS 60，画面出现杂货店地图、HUD、货架/库存区/收银台、员工占位、虚拟摇杆和交互按钮。

证据截图：[01-cocos-editor-scene.png](../evidence/TASK-MAC-001/01-cocos-editor-scene.png)

## 5. H5 实际运行验证（Chrome + localhost:7456）

验证使用编辑器的真实 H5 预览，并通过 Chrome 的输入事件驱动画面；没有使用测试后门，没有修改业务状态文件。时间、资金、仓位从游戏实际 HUD/运行时只读快照核对。

| 检查 | 实测结果 |
|---|---|
| 新局启动 | 春季 1 日 08:01 左右，资金 ¥1000.00、库存 0 件；Canvas 1280×720；Cocos Creator v3.8.8 加载；初次启动捕获到 0 个 runtime exception、0 个 log error |
| 键盘移动与场景切换 | 从杂货店出生点 (480,150) 按住 S 约 400ms 到 Y≈73，出现 `[E] 前往：老城街道`；E 进入 `scene_old_street` (370,520)；D 走到 X≈1356 后 E 进入 `scene_market` (145,416)；原路用 A/E/W 回到杂货店；时间持续推进，资金/库存保持 |
| 采购界面与真实采购 | 市场绕开采购台障碍到采购点，出现 `[E] 查看采购点`；E 打开“农贸市场·批发采购”；鼠标点“瓶装矿泉水”，点“10”快捷数量，确认采购：资金 ¥1000.00→¥989.00、仓库 0→10 件，显示“采购成功：支出 ¥11.00，商品已入仓库。” |
| 货架管理 | 回到杂货店，走到日用品货架后 E 打开“货架管理·陈列与定价”；点“10件”→“补货上架”：仓库 10→0、货架 0→10、占用 10/40，资金保持 ¥989.00；截图见下 |
| 虚拟摇杆 | 按住左摇杆并拖到 X 偏移 50（世界 UI 半径 68）：输入意图 x=0.7353、Knob x=50，玩家位置随持续按住移动；释放后意图归零、Knob 回 (0,0)。用真实鼠标指针事件驱动了 Cocos 的触摸式摇杆处理链；本次未在实体触屏或微信模拟器复测 |
| 收银台入口 | 回到收银台并 E 打开“收银台·正式营业”；显示“收银员在岗·自动按游戏时间计时”“等待顾客 0 人·已完成 0 笔”、经营统计（到访 27·成交 0·缺货离店 26）、工资/房租报表与升级入口。界面没有冻结世界时钟的提示与实际 `shopUi.modal` 状态一致 |
| 宽而矮的横屏 | 用 1400×600 CSS 视口重新载入：Canvas 为 1280×559.37、页面无滚动条，HUD、货架名、库存区、收银台、摇杆、交互 E、底部引导均在视口内；启动同样无 runtime exception |

### 本次实际截图

- [02-market-after-purchase.png](../evidence/TASK-MAC-001/02-market-after-purchase.png) — 采购后市场画面，¥989.00 / 库存 10 件
- [03-shop-after-stocking.png](../evidence/TASK-MAC-001/03-shop-after-stocking.png) — 上架后的杂货店地图
- [04-purchase-interface.png](../evidence/TASK-MAC-001/04-purchase-interface.png) — 采购界面（已展开矿泉水数量编辑）
- [05-purchase-success.png](../evidence/TASK-MAC-001/05-purchase-success.png) — 采购成功反馈
- [06-shelf-management-before.png](../evidence/TASK-MAC-001/06-shelf-management-before.png) — 货架管理（可补货状态）
- [07-shelf-management-restocked.png](../evidence/TASK-MAC-001/07-shelf-management-restocked.png) — 补货 10 瓶成功后
- [08-checkout-interface.png](../evidence/TASK-MAC-001/08-checkout-interface.png) — 正式收银台入口界面
- [09-h5-wide-short-1400x600.png](../evidence/TASK-MAC-001/09-h5-wide-short-1400x600.png) — 1400×600 宽矮横屏新局启动

### 未完成与观察到的界面问题

- 本次从新局到上架的过程横跨了约 1 个游戏日的大部分时间，18:24 完成上架后营业时段接近结束；验证期间到访顾客多因此前缺货离店，收银台统计为 0 成交。因此本次**没有声称完成真实成交、连续收银、员工自动经营跨场景、3 笔成交升级、扫码 6 分钟、多日账单**等完整流程；这些仍按既有任务文档保持待人工验收。
- 实际画面复现了文档已知的界面债：右上“顾客咨询 N 条”横条会盖住部分货架标题/标签。
- 另观察到采购弹窗顶部标题“农贸市场·批发采购”与“仓库余量…”重叠，“合计 ¥…·预计剩余…”与右上“关闭”按钮文字重叠；这是本次运行截图中的真实观感，建议列入下一轮 UI 清理核实（未在本环境任务中改 UI）。
- 微信小游戏构建/平台回归、真机、安全区、正式性能均未运行，按架构师指令暂缓并保留为未验证项。

## 6. 现有开发进度（来自仓库文档，未改写验收状态）

接管起点 `464b171` 的 `docs/PROGRESS-2026-12-20.md`、ROADMAP 末尾任务表和 TASK-006B～008B 的追加记录一致：以下 7 项均为 **IMPLEMENTED_PENDING_REVIEW**。

| 任务 | 状态 | 现有实现摘要 | 仍待复核/缺口 |
|---|---|---|---|
| TASK-006B | IMPLEMENTED_PENDING_REVIEW | 八向移动/190 路线缩短/两级分类/库存视觉/双栏采购/补货定价/一键补货/紧凑 HUD | 部分 UI 打磨、真实列表滚动/占位图、微信逐项触摸 |
| TASK-007B | IMPLEMENTED_PENDING_REVIEW | 顾客路线与状态机、真实预留、FIFO 队列、离店统计 | 满队/离队等综合边界与最终实机完整流程 |
| TASK-007C | IMPLEMENTED_PENDING_REVIEW | 正式收银、现金 12/扫码 6 游戏分钟、连续服务、离岗取消、真实入账 | 真实多顾客连续收银完整实机路径 |
| TASK-007D | IMPLEMENTED_PENDING_REVIEW | 动态需求/价格接受度、经营统计、咨询、玩家/员工回答、多日固定种子模拟 | 更多种子/7–14 日/价格×补货×费用 TUNING；咨询固定轮换；实机统计复验 |
| TASK-008 | IMPLEMENTED_PENDING_REVIEW | 年轻店员自动收银/补货/咨询、任务切换、在岗时间、留店占位、快照 | 离店长时自动经营实机、微信触摸、员工非正式寻路/美术 |
| TASK-008A | IMPLEMENTED_PENDING_REVIEW | `expense` 事务、周期工资/房租、宽限/逾期、净收益与报告 | 独立到期提醒、倒计时、逾期手动补缴界面；多日实机 |
| TASK-008B | IMPLEMENTED_PENDING_REVIEW | 3 笔真实成交/资金条件、原子升级、扫码设备解锁、扩容、幂等 | 升级后真实接待→扫码 6 分钟→多日账单完整实机 |

其他发现（仅记录，不在本环境任务中改历史文档）：TASK-007B/C/008/008A/008B 的头部状态仍写 IN_PROGRESS，与进度记录/ROADMAP 的 IMPLEMENTED_PENDING_REVIEW 不一致；AGENTS/MVP/ROADMAP 的开头也有未被后续追加覆盖的旧范围文字。建议架构师安排一次文档状态统一，本任务没有以此否定后追加的已实现记录。

## 7. 本任务实际变更

- 新增 `assets/scenes/.gitkeep`：让 Git 保留被既有 `assets/scenes.meta` 引用的空目录；不改任何 `.meta`、UUID、场景或业务代码。
- `docs/tasks/TASK-MAC-001.md`、`README.md`、`docs/ROADMAP.md`：记录 macOS 接管结果、命令、真实进度与证据；ROADMAP 变化后按既有维护约定更新 `tests/fixtures/initialization-manifest.json` 中它的当前摘要，保留源稿摘要语义不变。
- `docs/evidence/TASK-MAC-001/`：9 张实际运行证据图（Cocos Editor 打开真实场景、H5 地图、采购、货架、收银台、宽矮横屏）。
- 未改 `assets/scripts`、配置 JSON、`.scene`/`.meta`、依赖版本或全局 Git 身份；未 push。

## 8. 下一步

按架构师授权：TASK-006B 至 TASK-008B 均已实现但未正式验收，因此先回传本接管报告，**等待架构师根据现有版本制定下一阶段开发规划**。若架构师继续授权，建议优先顺序为：真实端到端试玩复核（采购→备货→成交→升级→扫码→多日账单）→修复本次复现的采购弹窗文字重叠与咨询条遮挡 → 费用提醒/手动补缴及界面债或做扩大样本的价格×补货×费用 TUNING。微信构建、真机继续延后，不伪造通过记录。

## 9. 架构师验收与后续（2026-12-20）

- 架构师已回复 **“接受 TASK-MAC-001 为 DONE”**（2026-12-20，微信小游戏开发路线对话）。
- 同条回复布置了下一任务 **TASK-008C**（FIX-01 布局、FIX-02 经营账单、TEST-01~05、V0.2 Alpha 试玩指南与最终报告）；本任务已完成并另见 [TASK-008C](TASK-008C.md)，仍为 **IMPLEMENTED_PENDING_REVIEW**。
- 本文件第 5 节记录的采购弹窗重叠、咨询条遮挡已由 TASK-008C FIX-01 处理；完整经营闭环、员工离店、升级扫码、多日账单/平衡见 TASK-008C 的实测与证据。微信/真机仍未验证。
