# TASK-025 · 店铺网格与家具经营 · 待其他 Agent 实施

## $(date '+%F %T %Z') 事前记录 · 本轮仅交接与正常推送
用户授权只写方案。基线为 024 的已验证 H5，配置和 DefaultStoreLayout 已有 16px 网格、室内 960×704、老街自店前坪及固定墙面槽位。需要让玩家能精确布置并让经营真实使用同一布局。先核对现有编辑、寻路、容量和存档，再写本文件和 openspec/changes/shop-grid-layout/ 的 proposal、design、delta spec、tasks 草案。只追加 ROADMAP 入口和初始化目标摘要。未发现 openspec CLI 或目录，接手者按官方已有项目指南初始化、核验草案后方可实施。本轮不安装、不改游戏、配置、美术或存档，不启动 025 服务。
验收为实际路径和参数有出处、场景可复测、文档相互链接。保留 020–024 旧服务。提交前核对现有 origin/main、已领先历史和候选差异，排除私密数据、本地配置、缓存及大型证据。仅正常快进推送并核对 SHA，出现分歧即停止。回退只撤本轮文档增量，不重置历史。

## 交给下一位开发者
变更标识 shop-grid-layout。以下为官方 spec-driven 结构的手写草案。机器上未找到 openspec 命令，未初始化、未运行 CLI 校验、未实施、未归档。优先阅读 [024 实测](TASK-024.md) 与 [项目流程](../DEVELOPMENT-WORKFLOW.md)。保留手写草案副本和当前 git 状态，参照 [官方项目](https://github.com/Fission-AI/OpenSpec) 对既有仓库接入。先核对当前版本、帮助和所需集成，安装须遵守项目授权。避免初始化覆盖 AGENTS 或生成同名变更。核对工具识别的 schema、已有规格及变更状态，再按当前版本验证（如 openspec status --change shop-grid-layout 与 openspec validate shop-grid-layout --strict）。若已有等价能力，把相应 ADDED 调整为完整 MODIFIED，保留历史行为。未验证不得打勾。

1. [proposal](../../openspec/changes/shop-grid-layout/proposal.md) 界定目的和非目标。
2. [design](../../openspec/changes/shop-grid-layout/design.md) 给出真实基线、坐标算例、接口、迁移和回退。
3. [delta spec](../../openspec/changes/shop-grid-layout/specs/shop-grid-layout/spec.md) 是可观察的验收契约。
4. [tasks](../../openspec/changes/shop-grid-layout/tasks.md) 按依赖拆解。先做默认布局不变和可达性，再做编辑与经营。执行前在此补真实时间、复现截图、拟改文件差异。执行后逐项附日志、预期与实际，并记录 verify 与 archive 地址。

旧版保留 18020–18025 及 7459，024 正式试玩使用 18024，18025 已被人物包预览占用。新端口建议 18026，先查监听，不可占用已运行服务。预览路径建议 /town-shop-025/，现在没有创建。浏览器使用隔离资料，禁读玩家真实档。不得将本次设计草案视为经济或美术最终批准。

## $(date '+%F %T %Z') · 交接检查
已完成本任务索引、proposal、design、delta spec 与未勾选的 tasks。核对了 024 配置及相关源码，变更草案可从上述四个链接定位。当前项目 Vitest 123 文件、878 项通过，仅用于核对 024 基线和仓库文档摘要，不能作为 025 行为证据。025 尚未实现，OpenSpec CLI 未安装或运行。完整本机验收页仅留开发 Mac，仓库保留 [024 对照图](../evidence/TASK-024/小城有间店-024人物剧情对照.png) 和两份隔离剧情 JSON。拟推送目标为现有 origin/main，检查时本地领先 45 个已有提交，包含历史美术和视频。保留原历史，不追加本机缓存或整批验收文件。

## 2026-12-29 20:25 CST · 接手实施 · 事前记录

### 真实基线与工作区
- 独立 worktree：`/Users/a1-6/aiworkplace/downtown_shop_025`，分支 `feature/task-025-shop-grid-layout`，HEAD＝`3816804c586f483bcb901acd5a8d9b82ecef5fad`（与 origin/main 一致）。原主工作区 `downtown_shop` 的未提交 META/设置/证据与 18020–18025、7459 旧服务均未动。
- 18026 空闲；旧 024 正式试玩与旧档仍在 18024。未读取任何玩家浏览器资料或真实档。
- 本机无全局 node/npm。复用 `/Users/a1-6/aiworkplace/.runtime-node/node`（24.22.3，复制后仅本机重签以加载本地原生依赖），`node_modules` 以目录内逐包符号链接复用 024 的锁定依赖；二者均在仓库之外或已被 .gitignore 忽略。
- 接手复核：`node node_modules/vitest/vitest.mjs run --config vitest.config.ts --reporter=dot` → 123 文件 / 878 项通过；`node node_modules/typescript/bin/tsc -p tsconfig.core.json --noEmit` → 退出 0。仅作 024 基线，不作 025 行为证据。
- 已按官方现有项目指南用独立二进制 OpenSpec 2.5.0 在 worktree 执行 `openspec init --tools dsh --scope project`（生成 `openspec/config.yaml`、`.agents/skills/openspec*`、archive/specs 占位），并执行 `openspec validate --changes --strict`：change `shop-grid-layout` 1 passed。原四份手写草案保留原意，在其中标记实现状态。

### 现状、改动目标与范围
- 现状：已有 16px 网格、草稿/撤销/提交、室内与前坪/立面编辑器、可达性预检和动态顾客路线；但编辑器没有可见网格、行列坐标与逐格冲突预览，预览只显示几何问题；没有整店服务面/员工位/候位点保护；货架只有 3 个固定 40 容量规格，没有占地/容量取舍；没有扩建；布局快照 v2 只有 instances。
- 目标：同一份已提交布局驱动几何、碰撞、玩家碰撞/交互、顾客路线、容量/品类与存档。玩家能在编辑器中看到格子、行列、占格、旋转与具体失败原因；可给 3 个既有容器换小/大/专架规格（占地、容量、¥费用不同）；可付费解锁 `north_bay` 室内可摆区；默认布局、旧档、旧库存/事件/员工不变。
- 范围外：全镇/公共道路网格、自由造墙/开新容器、任意格距输入（本轮只保留枚举等价与网格模块，默认 16）、新 NPC 行为、人物美术重绘、付费/联网、隐藏旧入口或旧档。

### 计划（先记录再实施）
1. 新增纯函数共享几何：空间定义（origin/cellSize/cols/rows/rect）、坐标→格、格中心、世界↔格、占格外接矩形、旋转（0/90/180/270）与交互面/服务面、可见网格与候选冲突格；室内门店与前坪、立面槽复用。
2. 布局定义 v3（TUNING，非最终平衡）：保留原 3 个 40 容量默认货架不变；新增每个货架家族的 小(8×4/24/¥30)、大(14×5/60/¥85)、专(10×4/40/¥60/仅配置品类) 规格并复用现有货架美术；新增扩展 `north_bay` rect [384,576)×[576,672)（列 24..35、行 36..41 零基），提示价 ¥120，不移动墙；定义增加 `extensions` 与货架容量/规格价/原美术 key 字段。
3. 布局快照 v3：新增规范化 `unlockedRegions`（稳定 id 排序）。新局为空；旧 v2 快照读档迁移时无条件获得既有全部可摆权（`north_bay`），不扣费；未知区域/重复/非字符串拒绝。仅允许显式保存写入新档，默认布局与旧档原文不改。
4. 预检强化：几何问题增加每格冲突列表与首个具体原因；可达性同时要求候位点、入口暂驻、员工收银/接近路径（复用 checkout accessPoint 与队列/入口 BFS，不依赖请假）与玩家当前脚位仍可行；预览与确认都跑同一预检。默认布局必须仍可达。提交时整份候选先预检，失败不扣费不改正式状态。
5. 经营接入：经济容器容量/品类由当前布局的货架规格派生（默认架沿用原 40 与宽品类行为；新规格有明确品类限制与容量）。上架、自动补货、采购、结算、读档均读同一有效容量；缩容/换型前校验超量与品类；提交与扣费/容量一次事务，重复提交幂等。增加 `north_bay` 一次性解锁费用入钱包与账本（新稳定交易类型），余额不足/取消/重复确认不扣费。
6. 编辑器：绘制覆盖室内/前坪的网格与行列刻度，选中/拖动显示 1 起始行列、占格、旋转、交互面；合法/冲突格分别用绿框勾/红斜纹叉；短文字原因；货架规格切换与费用/容量/品类；north_bay 解锁状态；补充触屏 44 CSS px 底部操作（旋转/移除/撤销/确认/取消）。
7. 存档与兼容：layout v3 迁移（v2→v3 无扣费、幂等、旧档原文不变）；非法布局分区回退保留；存档往返校验容量/品类与解锁；旧 024 事件、库存、员工记忆、装修/天气/时钟保持；新局仍默认 40 容量。
8. 验证：新增纯逻辑测试（几何/旋转/吸附/冲突码/扩建/容量/迁移/重复确认）、更新受影响断言；全量 vitest、core 与项目类型检查、内容校验；真实 Cocos 3.8.8 构建独立 build/town-shop-025；18026/town-shop-025/ 桌面 1280×720 与触屏 844×390 实走并留本地截图/录屏（视频不入库）；旧 18024 对照回归。

### 拟改文件（实施前）
- 新增：`assets/scripts/domain/layout/GridSpace.ts`、对应测试、`docs/evidence/TASK-025/`（截图与脚本；视频本地忽略）、`tools/试玩-025.command`。
- 修改（布局/领域）：`StoreLayoutTypes.ts`、`StoreLayoutRules.ts`、`StoreLayout.ts`、`StoreAccessibility.ts`、`DefaultStoreLayout.ts`、`assets/resources/configs/default-store-layout.json`、`DynamicCustomerRoute.ts`（仅在需要时）。
- 修改（应用/表现）：`StoreLayoutService.ts`、`StoreLayoutRuntimeFactory.ts`、`ShopEconomy.ts`、`ShopState.ts`、`Ledger.ts`、`GameSaveSnapshotValidator.ts`、`GameSaveService.ts`、`GameSaveMigrations.ts`、`ExteriorEditorView.ts`、`GameRuntime.ts`、`GameBootstrap.ts`、`ShopInteriorArtLayout.ts`、`ShopUiController.ts`（仅容量/规格展示需要处）。
- 文档：本文件、proposal/design/delta spec/tasks、ROADMAP、PROJECT-STATUS、DATA_SCHEMA、DECISIONS、必要的架构说明。

### 验收与回退
- 验收按 `openspec/changes/shop-grid-layout/specs/shop-grid-layout/spec.md` 场景逐条；默认布局/3 货架可达、容量 40、12 个默认实例不得变化；旧 v2 档迁移后保留实例、库存、事件、员工记忆并获 north_bay；未解锁候选被拒且不扣费；余额不足/取消/重复确认不重复扣费；换型不丢货不超量；桌面与触屏都能操作且不穿透经营层；构建后可刷新继续。
- 回退：旧 024 在 18024 原样保留；本分支独立，不推 main、不改写历史。若有问题可直接放弃本分支或只回退相关提交，使用旧实例与旧档，不以新档反写旧档。视频只留本机 `docs/evidence/TASK-025`（.gitignore 忽略）。

## 2026-12-29 21:15 CST · NEEDS_REVIEW · 实施后追记

状态：**NEEDS_REVIEW**（实现、自动化、真实 H5 实走与存档回归已完成；未做微信真机，等待用户验收）。分支 `feature/task-025-shop-grid-layout`，基线 `3816804c586f483bcb901acd5a8d9b82ecef5fad`。**不推 main，不自动合并。**

### 实际改动
- **OpenSpec 正式接入**：独立官方 CLI 2.5.0 在 025 worktree 执行 `openspec init --tools dsh --scope project`，生成 `openspec/config.yaml`、`openspec/specs/`、`openspec/changes/archive/` 与 `.agents/skills/openspec*`；`openspec validate --changes --strict` 实施前后各通过。变更 `shop-grid-layout` 已按官方流程 archive 到 `openspec/changes/archive/2026-12-29-shop-grid-layout/` 并合入 `openspec/specs/shop-grid-layout/spec.md`（见文末验证）。
- **共享几何** `domain/layout/GridSpace.ts`：室内 60×44 / 前坪 24×8 / 16px，origin、列行 1 基、中心/边界 floor、世界↔格（不夹回）、footprint 格、半格矩形正面积相交；`tests/unit/layout/GridSpace.test.ts` 5 项含旋转交互点例：初始 (248,390)、90° 后 4×13 与 (118,520)、四次旋转还原。
- **布局定义 v3**（`default-store-layout.json` + `DefaultStoreLayout.ts` 镜像逐字段一致）：保留原 3 架（40 容量、原品类、0 换型费）不动；每容器加 小号 8×4/24 件/¥30、大号 14×5/60 件/¥85、专架 10×4/40 件/¥60 三个变体（`shelfCapacity`、`shelfSpecCostCents`、`shelfEnforceCategories`、`artKey` 复用原货架美术，`shelfContainerId` 不变）；`extensions` 新增 `north_bay` rect(384,576,192,96)=列24..35/行36..41 零基、costCents 12000、legacyGranted true。`world`/墙/门/槽位/默认12实例坐标不变。
- **布局快照 v3**：`{schemaVersion:3, unlockedRegions:string[], instances}`；新局 `unlockedRegions=[]`（扩建区锁定，区内放模块→`LAYOUT_AREA_LOCKED`）；`StoreLayout` 草稿保留 unlockedRegions，并新增 `set_shelf_variant` / `unlock_extension` 操作；`StoreLayoutService` 新增 `setShelfVariant/unlockExtension`、`rollbackCommittedSnapshot`（结算意外失败时回滚），室内视图返回 shelf 规格、容器/容量/品类/费用、extensions、gridSpace、unlockedRegions；`getDebugState` 增加 gridInfo/revision。
- **可达性/确认**：`StoreAccessibility` 新增玩家当前脚位检查（提供时，AABB 不与障碍重叠且能接回入口 64px 通道 → `ACCESS_PLAYER_BLOCKED`）、`ACCESS_WAITING_BLOCKED`（不足 3 个候位可走格）；必需货架改为按 3 个容器判断。`GameRuntime.commitStoreLayoutDraft()` 是编辑器唯一确认入口：先用纯候选做几何+可达性（含玩家脚位）+容量/品类+余额预检，再提交布局，再由 `ShopEconomy.settleStoreLayout` 在一个 transact 里更换容器容量/品类、扣换型费+扩建费、写一条 `layout` 账本与幂等记录；任何失败不改正式布局/钱包/容量并保留草稿。`GameBootstrap` 给编辑器传入确认代理并统一提交后对账（即使最后停在各店外 tab，也会重建玩家碰撞/交互、顾客路线/行程）；回滚 API 覆盖罕见“布局已提交但结算抛错”。
- **经营**：`ShopEconomy` 新增 `settleStoreLayout`、`getShelfAllowedCategoryIds/isShelfItemAllowed`、restore/createNew 从 `resolveStoreShelfSpecs(layout)` 派生有效容量/品类；默认三架仍无品类限制且 40 容量（024 行为保持）。`AutomaticRestockPlanner` 与 TransferStock 共用同一品类门禁。`LedgerEntryType`/交易联合增加 `layout`；旧 `expense`/`upgrade`/`sale` 语义不变。
- **存档**：全局仍 v6，layout v2→v3；`migrateStoreLayoutSnapshotV2ToV3` 保留旧档实例并授予全部 `legacyGranted` 扩展（旧档原文不变、幂等）；新增 `StoreLayoutDiagnosticCode: LAYOUT_V2_TO_V3_MIGRATED`；`resolveStoreLayoutSectionForSave` 先迁移 v2，再保留原 exterior 分区回退；旧全局档正常仍带 `LAYOUT_MIGRATED_DEFAULT_APPLIED` 并追加新迁移诊断。`GameSaveService.createRestoredSaveComponents` 先恢复布局，再把 `resolveStoreShelfSpecs` 传给 `ShopEconomy.restore(snapshot, config, shelfSpecs)`，读档即按同一布局还原容量/品类；`GameSaveSnapshotValidator` 往返校验保持严格。
- **编辑器 UI**（`ExteriorEditorView.ts`）：世界根节点下 `LayoutGridOverlay`（室内 60×44、老街前坪 24×8；进去即销毁，不留经营层）；每 4 格 1 基行列刻度、入口金色箭头、未解锁扩建区琥珀底色；合法/非法候选用绿勾/红斜纹叉填格（非法预览在拖拽结束后继续从 preview 还原并保留红格），提示短码（如「压到固定设施」「挡住门前净空」「扩建区未解锁」）；室内面板显示选中模块列/行/占格/旋转，选中货架时显示 4 个规格按钮、占地/容量/换型费/品类，动作行加「扩建 ¥120」（已解锁显示已扩✓）；室内/店外共用撤销（先清预览）与确认预览门禁；确认走 runtime 事务；禁用/取消/切换模式都不泄漏草稿。
- **测试**：新增 `GridSpace.test.ts` 5 项、`ShopGridLayout025.test.ts` 12 项（默认锁定、解锁/取消/预算不足、收费一次与账本、重复确认、读档持久、旧 v2 迁移、v3 严格校验、玩家脚位、换型容量/品类/自动补货/读档）。旧布局/存档/效果测试按 v3 迁移语义更新，覆盖未删减。`tests/fixtures/initialization-manifest.json` 已同步 ROADMAP/DATA_SCHEMA 当前摘要（见下）。
- **文档/证据**：`docs/evidence/TASK-025/`（README、3 份实走脚本、3 份结果 JSON、桌面/触屏/店外截图）。`grid-edit-desktop.webm` 本机 1 分视频保留，受 `.gitignore` 忽略，未提交；其它视频均无。

### 验证（实际命令）
- `node node_modules/vitest/vitest.mjs run --config vitest.config.ts --reporter=dot` → **125 文件 / 895 项通过**（GridSpace 5 + ShopGridLayout 12 新增；024 基线 123/878）。
- `node node_modules/typescript/bin/tsc -p tsconfig.core.json --noEmit` → 0；`node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` → 0。
- `node node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/config/contentFiles.test.ts` → 3/3；`node --test tools/event-studio/tests/schema.test.js` → 56/56（024 工坊保持）。
- Cocos Creator 3.8.8 真实构建（`--project <025> --build "configPath=.../tools/build-web-mobile.json"`）：日志 `build Task (web-mobile) Finished`，EXIT=36（历史正常构建码），实际包加载通过；独立包 `build/town-shop-025/`（忽略），18026 服务 `/town-shop-025/`。
- 真实 H5（Chrome + Playwright，隔离上下文）：
  - 桌面 1280×720：**19/19 通过，errors=0**（`docs/evidence/TASK-025/desktop-result.json`）。实际从 HUD「店面」→「打烊后装修」→「店内」进入；放 `deco_signboard` 在 (5,37)，旋转 90/180/270/0；点收银台非法预览红格短原因；撤销先清预览再回退草稿；选日用品架换小架（确认前 0 扣费/容量40），点扩建 ¥120（草稿内）；确认只扣一次 150 元（余额 85000，容量 24，`unlockedRegions=['north_bay']`，layout 账本 1 条）；存→刷新→继续后状态一致；再进编辑放暖灯→取消→不扣费不落盘。
  - 触屏 844×390：**19/19 通过，errors=0**（`mobile-result.json`）；点击流程与桌面同格、确认扣费/容量/刷新恢复一致。
  - 老街店外 1280×720：**9/9 通过，errors=0**（`exterior-result.json`）；按 E 实际到 `scene_old_street`，真实网格覆盖前坪 24×8；招牌槽换灯箱（草稿）、前坪放 `ext_pot_flower_1` (3,4)、门净空被拒（「挡住门前净空」）、确认后两件都保存、按 E 回店 `scene_shop`。
  - 录像：`docs/evidence/TASK-025/grid-edit-desktop.webm` 仅本机（被 `.gitignore` 忽略，`git check-ignore` 核对），未提交。

### 未验证 / 限制
- 未测微信开发者工具、微信真机、真机触摸性能/手势、竖屏；仅 Chrome 桌面/横屏触屏视口。
- 只开放 16px 格距；`GridSpace` 是参数化纯函数并被 6×7 测试覆盖，但既有通道/可达性常量仍按 16px 语义，未开放任意格距（符合 design“未完成多格距验证不开放”）。
- 员工无物理寻路；员工收银/工作位保护复用 checkout accessPoint + 队列/入口可达与容量检查，没有新增 pretend 日程或自请假位。
- 网格语法使用 16px 4 邻域 BFS（无对角斜穿、无连续最短路径平滑）；保留既有保守 64px 净空规则。
- 自动补货不做跨规格自动转仓；**容量不足/品类不符时直接拒绝确认并提示先下架**，仓满不丢弃不自动转移（按“仓满不强转”）。
- 未重绘人物/货架美术；变体复用原基础货架 sprite 并按 footprint 拉伸；无新增音效。
- 本机 `build/`、`library/`、`temp/` 与截图中的本地证据视频按规则不入 Git；用户真档未读取或修改。

### OpenSpec 验证与归档
- 最终 `openspec validate --changes --strict` 通过；`openspec archive shop-grid-layout --yes` 后把 delta 合入 `openspec/specs/shop-grid-layout/spec.md`，变更移至 `openspec/changes/archive/2026-12-29-shop-grid-layout/`；归档后再 `openspec validate --all --strict` 复核。详见文末“归档复核”与 [证据 README](../evidence/TASK-025/README.md)。


### 归档复核（2026-12-29 21:17 CST）
- `openspec archive shop-grid-layout --yes`：`Task status: ✓ Complete`，+5 requirements 合入 [主规格](../openspec/specs/shop-grid-layout/spec.md)；归档副本 [2026-12-29-shop-grid-layout](../openspec/changes/archive/2026-12-29-shop-grid-layout/proposal.md)。
- 归档后 `openspec validate --all --strict`：spec `shop-grid-layout` 1 passed（已补 Purpose；未留 TBD）。
- 最终测试/类型检查在最后源码与存档修复上重跑：125 文件 / 895 项通过；`tsc -p tsconfig.core.json --noEmit` 0；`tsc -p tsconfig.json --noEmit` 0；内容 3/3、工坊 56/56；最终 H5 桌面/触屏/店外 19/19、19/19、9/9，errors=0。证据脚本/JSON/截图见 [docs/evidence/TASK-025](../evidence/TASK-025/README.md)；视频仅本机（git-ignore）。
- 独立试玩：<http://127.0.0.1:18026/town-shop-025/>；launchd 标签 `local.downtown.task025.p18026`；双击 [试玩-025.command](../../tools/试玩-025.command) 可重建本机服务（若注销后服务未自动恢复）。旧 18020–18025 与 7459 未改。
- 分支提交：`feature/task-025-shop-grid-layout`（从 `3816804c` 起）；未推 main、未合并、未强推。最终提交 SHA 见 `git log` / 汇报。
