# TASK-003 — 角色移动、灰盒地图、镜头与基础交互

| 字段 | 内容 |
|---|---|
| 任务 ID | TASK-003 |
| 状态 | **DONE**（2026-12-17 项目架构师审查通过并接受；本次验收基于交付报告，架构师说明尚未直接查看本地源码。两项继续关注纳入 TASK-004 回归验收） |
| 日期 | 2026-12-17（Asia/Hong_Kong） |
| 前置 | TASK-002 已由架构师验收 DONE；TASK-001A/B/C DONE（真机留后续） |
| 授权来源 | 用户要求工程代理与架构师确认下一步；架构师在“游戏开发入门建议”对话中验收 TASK-002、将 Canvas 尺寸纳入本任务，并正式下发/授权 TASK-003；完成后回传审查，不自动进入 TASK-004 |

## 1. 目标与边界

实现三张原创灰盒地图的自由移动探索：四方向连续移动、PC 键盘与手机虚拟摇杆共用输入层、矩形障碍/边界碰撞、镜头跟随与夹边、HUD 独立及响应式布局、按类型/稳定 ID 的通用交互、出口场景切换且保持同一 GameSession。修复 TASK-002 记录的 Canvas 尺寸/HUD 布局债。

未开发：经营/库存/收银/采购真实界面、NPC 日程/寻路、公交/自行车、正式像素美术、完整存档/迁移、后端、第三方依赖、真机发布。TASK-006 才接入真实经营交互。

## 2. 实际变更与模块树

```text
assets/
├── scene.scene / .meta              # Editor 真实场景（Shop，registry sceneName "scene"）
├── OldStreet.scene / .meta          # Editor 复制并重命名保存（uuid d85db7af-24a4-4e90-b6b8-10e655231bbb）
├── Market.scene / .meta             # Editor 复制并重命名保存（uuid a65653ad-203d-4362-b06e-6cab1bf363b9）
└── scripts/
    ├── domain/world/
    │   ├── WorldPosition.ts         # WorldPosition / Direction / 纯复制/距离/有限性
    │   ├── RegionDefinition.ts      # 区域/障碍/出生点/出口/交互定义；RegionRegistry 校验
    │   └── DefaultRegions.ts        # 三张原创灰盒地图唯一数据源
    ├── application/world/
    │   ├── PlayerInput.ts           # MoveIntent/PlayerInput；键盘/摇杆状态、Composite、确定性方向
    │   ├── PlayerLocationState.ts   # 可序列化 regionId/position/facing；JSON 往返
    │   ├── InteractionTarget.ts     # exits+interactions 投影；最近/同距字典序；按 type 提示/占位
    │   └── WorldNavigation.ts       # 移动/扫掠碰撞、镜头纯函数、SceneLoader 端口、出口切换/回滚
    ├── presentation/input/
    │   ├── KeyboardInput.ts         # Cocos 键盘事件→KeyboardInputState
    │   ├── VirtualJoystick.ts       # 左下运行时触摸摇杆→JoystickInputState；销毁安全
    │   └── VirtualInteractButton.ts # 右下运行时触摸按钮→统一交互入队（单独组件文件）
    ├── presentation/world/
    │   ├── WorldView.ts             # Graphics/Label 灰盒地图、玩家朝向表现；不含业务状态
    │   ├── CameraController.ts      # 世界根节点位置=负镜头中心；HUD 不随动
    │   ├── PlayerController.ts      # 只读 PlayerInput→WorldNavigation→视图/镜头
    │   └── SceneTransitionController.ts # director.loadScene 适配 SceneLoader；防重入/错误上报
    ├── presentation/debug/ClockDebugView.ts # 响应式 HUD/面板/按钮；只读 session
    └── bootstrap/
        ├── GameRuntime.ts           # 跨场景单会话 owner（session/navigation/manual pause token）
        └── GameBootstrap.ts         # 每场景唯一装配点/时钟驱动器/生命周期/输入清理
tests/unit/world/
├── PlayerInput.test.ts              # 4 项：键盘映射/抵消/水平优先/摇杆/交互边沿
├── RegionRegistry.test.ts           # 2 项：唯一 ID/尺寸/引用/出生点/坏注册表
└── WorldNavigation.test.ts          # 11 项：M04–M06/M09–M15、镜头动态视口等
docs/tasks/TASK-003.md；docs/ROADMAP.md；docs/DECISIONS.md（ADR-012～015）；docs/ARCHITECTURE.md 第9节；docs/DATA_SCHEMA.md 8.2；docs/tasks/TASK-002.md；README.md；tests/unit/initialization.test.ts；tests/unit/architecture/coreIndependence.test.ts；tests/fixtures/initialization-manifest.json
```

- 所有新增脚本/目录的 `.meta` 由 Cocos Creator 3.8.8 生成；`OldStreet.scene`、`Market.scene` 由 Editor 内选中 Shop 场景 `Ctrl+D` 复制、F2 重命名并保存，不是手写/拷贝伪造。运行时的 WorldView/DebugHud/摇杆/按钮节点不序列化到场景。
- 无新增 npm 依赖；无引擎升级/UUID 变更；未改全局 Git 身份；未 commit/push。

## 3. 三张灰盒地图的实际布局

坐标原点地图左下，+x 右、+y 上，世界单位；tile=32；玩家脚部碰撞盒半宽 14、半高 10（即宽28/高20）。以下矩形 `(x,y,w,h)` 是碰撞/占位实体的左下坐标与尺寸。

### 3.1 `scene_shop` 杂货店（30×22 = 960×704，场景 `scene`）

- 墙：上 `(0,680,960,24)`、左 `(0,0,24,704)`、右 `(936,0,24,704)`；底部左 `(0,0,400,24)`、右 `(560,0,400,24)`，中间 x400..560 为门口通道。
- 货架/设施：零食货架 `(140,420,220,60)`、日用品货架 `(480,420,220,60)`、文具货架 `(760,420,150,60)`；收银台 `(640,110,230,70)`；库存区 `(120,120,180,130)`。
- 出生点：`shop_start(480,150)` 首次出生；`shop_from_street(480,90)` 从街道返回。
- 出口：`shop_to_street(480,32)` 半径55 → `scene_old_street` / `street_from_shop`。
- 交互：`shop_shelf_snacks(250,390,r70,shelf)` 零食货架、`shop_shelf_daily(590,390,r70,shelf)` 日用品货架、`shop_shelf_stationery(835,390,r70,shelf)` 文具货架、`shop_checkout(755,85,r70,checkout)` 收银台、`shop_storage(210,95,r70,storage)` 库存区。

### 3.2 `scene_old_street` 老城街道（64×32 = 2048×1024，场景 `OldStreet`）

- 中间 y≈280..760 为可行走街道；北排建筑 y760..1000：`n1(200,760,300,240)` 供销社旧址、`n2(620,760,280,240)` 老街理发店、`n3(1040,760,280,240)` 早点铺、`n4(1460,760,320,240)` 五金杂货。
- 南排建筑 y0..240：`s1(200,0,280,240)` 居民楼、`s2(600,0,300,240)` 邮电所、`s3(1040,0,300,240)` 裁缝铺、`s4(1460,0,300,240)` 老照相馆。
- 出生点：`street_from_shop(170,520)`、`street_from_market(1880,520)`。
- 出口：`street_to_shop(80,520,r65)` → `scene_shop/shop_from_street`；`street_to_market(1968,520,r65)` → `scene_market/market_from_street`。
- 交互：`street_notice(1024,300,r70,notice_board)` 老街公告栏。

### 3.3 `scene_market` 农贸市场（42×26 = 1344×832，场景 `Market`）

- 墙：上 `(0,800,1344,32)`、右 `(1320,0,24,832)`、下 `(0,0,1344,24)`；左侧下 `(0,0,24,360)`、左侧上 `(0,480,24,352)`，中间 y360..480 为入口。
- 下排摊位 y220..290（w160,h70）：`stall_vegetables(220,220)` 蔬菜摊、`stall_fruit(500,220)` 水果摊、`stall_dry_goods(780,220)` 干货摊、`stall_grain(1060,220)` 粮油摊。
- 上排摊位 y540..610：`stall_breakfast(220,540)` 早点摊、`stall_seasoning(500,540)` 调料摊、`stall_meat(780,540)` 肉摊、`stall_household(1060,540)` 日杂摊。
- 中央采购点：`procurement_desk(590,370,160,60)`；上下两排/采购点之间及右侧保留通行过道。
- 出生点：`market_from_street(145,416)`。出口：`market_to_street(55,416,r60)` → `scene_old_street/street_from_market`。
- 交互：`supplier_market(670,345,r75,supplier)` 市场采购点。

## 4. 实现方式

### 4.1 输入与移动

- `MoveIntent {x,y}`、`PlayerInput {getMoveIntent(), consumeInteract(), clear()}`；`KeyboardInputState` 按 action/sourceId 保存 held 集合，W/↑/S/↓/A/←/D/→/E 映射；`JoystickInputState` 保存有限归一化向量（模≤1）和一次性交互队列；`CompositePlayerInput` 合成两者并夹到 [-1,1]。键盘/触摸适配器只写统一状态。
- 同轴相反输入在键盘状态抵消；跨轴/摇杆合成向量按确定性规则：非有限/零 → null，`|x| >= |y|` 水平优先（x>0 右否则左），否则 y>0 上否则下。交互只在按下边沿入队，一次 consume 清除。
- `WorldNavigation.movePlayer(intent,deltaSeconds)`：非有限/负 delta 抛 `INVALID_DELTA_SECONDS`；零向量/暂停/零 dt 不动；速度默认 128 世界单位/现实秒（构造选项可配置），位移用现实秒；方向只在有实际位移时更新朝向，纯撞墙不转身。输入不依赖游戏时间倍率，暂停由 GameSession 决定。
- `GameBootstrap.update` 仍只推进同一个 `GameSession.advanceRealTime(wholeMs)`（保留整数毫秒余量/丢恢复首帧），然后以原始现实秒 delta 驱动移动；暂停时清零帧余量、清输入/丢弃交互并停止移动。失焦/隐藏/暂停恢复/切图清输入；虚拟摇杆松开/取消回零，销毁时不再访问已销毁子节点。

### 4.2 碰撞、镜头与 Canvas/HUD 适配

- 碰撞为静态轴对齐矩形扫掠：每帧按 x 后 y 顺序，每轴取允许移动距离与最近障碍/边界限制，原子提交；支持贴墙滑动，大 delta 不穿透。出生点/障碍/引用由 `RegionRegistry` 校验；默认 region 加载即校验。限制：无圆形/斜坡/动态障碍/NPC 寻路/物理仿真。
- `computeCameraCenter(region,player,viewport)`：某轴地图≤视口则居中，否则夹到 `[viewport/2,map-viewport/2]`；`CameraController` 仅移动 `WorldView.root` 到负镜头中心，HUD 在 Canvas 下独立；`PlayerController.snapToCurrentLocation`/新场景 onLoad 立即按出生点定位，无旧地图缓动。
- Canvas 真实适配：工程设计 1280×720、FIXED_WIDTH（构建 settings `policy:4`）。`GameBootstrap` 用 `view.getVisibleSize()` 设 Canvas 内容尺寸并把真实 `{width,height}` 注入镜头与 `ClockDebugView`；HUD 以可见区上下左右锚定，短可见高度时左上状态面板按 `(halfHeight-40)/310` 限制在 0.7..1 缩放（面板/文字/间距一起），标题/提示底板、摇杆、交互按钮均在可见区；标题位于 HUD 背景之上。H5 16:9 为1280×720；微信 iPhone12/13 横屏长屏可见高度更矮，此前固定1280×720导致标题/底部裁切与 OldStreet 出生点被 HUD 遮住，改用真实尺寸后完整显示。
- Editor 中 Canvas UITransform 序列化值仍为 597.97×50.4（Inspector 锁定，不手改 `.scene`）；运行时真实可见尺寸是布局权威。该历史值继续作为已知显示债记录，但 HUD/摇杆/按钮在 H5 16:9 与微信长屏模拟器均正常；真机安全区/刘海仍待验证。

### 4.3 通用交互、注册表与会话/切换生命周期

- `InteractionTarget`：区域 exits 投影为 `type:"scene_exit"`，interactions 原样带稳定 id/type/displayName/interactionRadius/position。候选为距离≤半径（闭区间）；最近距离优先，距离相同按 id 字典序。`getInteractionPrompt`/`getInteractionPlaceholderMessage` 仅按 type 分发（exit/shelf/checkout/storage/supplier/notice_board），不按商品名。占位反馈只是文本，不提前实现库存/采购。
- 运行时 `GameRuntime.getOrCreate()` 持有唯一 `GameSession` + `WorldNavigation` 及手动调试暂停令牌，跨场景不重建；每个场景 `GameBootstrap` 静态活动实例防重，onDestroy 移除本场景键盘/生命周期/窗口失焦监听、释放本场景 `app-background` 令牌、清输入，不销毁会话；手动暂停令牌由 runtime 持有并在场景切换保留。
- `WorldNavigation.transitionToExit(exitId,loader)`：先 `planTransition` 校验出口/目标区域/出生点（未知/非法抛 `UNKNOWN_EXIT`/`INVALID_TRANSITION_TARGET`，无状态变化）；保存原位置；取得自有 `scene-transition` 暂停令牌；`PlayerLocationState.enterRegion(target,spawn)`（保留朝向）；await `SceneLoader.loadScene(targetSceneName)`。成功返回计划，令牌在 finally 释放；失败回滚原 region/position/facing，抛 `SCENE_LOAD_FAILED`，仅释放自己的令牌，其他令牌保留，之后可重试。`SceneTransitionController` 适配 `director.loadScene` 并防重入，失败在 HUD 显示错误。
- 玩家逻辑状态 `{regionId,position,facing}` 独立 JSON 往返；未并入 SessionSnapshot v1（版本/结构不变），完整存档整合与跨注册表语义校验留 TASK-012。

## 5. 自动化测试（实际执行）

2026-12-17 最终执行于项目根：

- `npm.cmd run typecheck:core` → 退出码 **0**。
- `npm.cmd run test:core` → 退出码 **0**，**9 个测试文件、65/65 用例通过**（原有 TASK-002 48 项全部保留）。

| 编号 | 测试内容 | 实际覆盖/结果 |
|---|---|---|
| M01 | 四方向输入映射 | PlayerInput：W/A/S/D/方向键/摇杆归一化→意图，通过 |
| M02 | 相反方向输入 | 同轴抵消、跨轴水平优先、零/非有限输入，通过 |
| M03 | 松开停止 | 键盘释放、摇杆回零/clear、交互边沿消费，通过 |
| M04 | 不同帧时间移动距离 | 一帧0.1s vs 两帧0.05s 同总位移（浮点容差），不同游戏时间倍率同位移，通过 |
| M05 | 碰撞/边界 | 正面撞库存区、下边界、贴货架角滑动/离开角、朝向保持，通过 |
| M06 | 大帧时间不穿障碍 | dt=20/100s 仍停在货架/收银台/边界，通过 |
| M07 | 区域 ID 唯一性 | 默认3 ID/尺寸/唯一 sceneName；重复 region id 抛 RegionRegistryError，通过 |
| M08 | 出口/出生点引用 | 默认出口目标/出生点/边界/非障碍；坏引用/出生点障碍拒绝，通过 |
| M09 | 交互距离 | 半径边界70含/70.01不含；中心命中，通过 |
| M10 | 多目标确定性 | 最近优先；同距按 id 字典序；按 type 提示/占位；无目标 null，通过 |
| M11 | 非法切换拒绝 | 未知出口抛 UNKNOWN_EXIT，位置/暂停令牌/会话不变，通过 |
| M12 | 切换不重置时钟/RNG | 四段路线同 session，时钟余量/RNG 快照不变，最终 shop_from_street；加载器收到 OldStreet/Market/旧街/scene，通过 |
| M13 | 失败令牌处理 | loader 拒绝→位置回滚、SCENE_LOAD_FAILED、自身令牌释放、外部 dialogue 令牌保留且释放后未暂停、可重试，通过 |
| M14 | 暂停停止移动 | manual token 时 moved0/不朝向，释放后继续移动，通过 |
| M15 | 位置可序列化 | JSON 往返区域/位置/朝向；外部修改快照不影响状态，通过 |
| 镜头 | 跟随/夹边/居中/动态视口 | 店铺居中、街道左右/上下夹边、市场夹边、1280×592 长屏视口下 shop y夹到296/408，通过 |

另有 `RegionRegistry` 2 项、`PlayerInput` 4 项、`WorldNavigation` 11 项；架构独立性测试更新为“核心纯 TS、平台入口仅在 presentation/bootstrap”，初始化测试允许 ARCHITECTURE/ROADMAP/DATA_SCHEMA 随任务演进并更新摘要。

## 6. H5 与微信模拟器实际验证

### 6.1 H5（Chrome，Cocos Browser 预览 `http://localhost:7456`）

- 初版实测：按住 D 从 `shop_start(480,150)` 向右，1s 左右停在收银台左缘前（约626，未穿过）；S/A 调整后显示 `[E] 查看收银台`；E 显示收银台占位文本；走到门口显示 `[E] 前往：老城街道`，E 切到 OldStreet；沿街 D 到右侧出口，镜头跟随并在右边缘夹住，提示农贸市场，E 切 Market；A 到左侧出口提示并返回 OldStreet；拖鼠标虚拟摇杆可移动，触摸交互按钮可切图；空格和 HUD 暂停按钮实测 Paused 冻结至少2.5s，期间 D 不动，恢复后时间/移动继续；最终从 OldStreet 西口回到 Shop，区域名回到杂货店、时间连续（08:13→14:18）且未重置。
- **最终代码 H5 全路线（Windows 会话解锁后、紧凑 HUD 补丁已生效，Chrome 16:9 全屏重载后实测）**：从第 3 天 `07:37` 杂货店出生点开始，S 到门口显示 `[E] 前往：老城街道`→E 进 OldStreet（09:24）→D 沿街到东口显示 `[E] 前往：农贸市场`→E 进 Market（10:57）→S 后 D 到中央采购点显示 `[E] 查看采购点`→E 显示「市场采购点」占位（12:21）→A/W/A 绕过采购点/摊位到西口显示 `[E] 前往：老城街道`→E 回 OldStreet（13:48）→A 回西口显示 `[E] 前往：杂货店`→E 回 Shop（15:20）。HUD 区域名依次杂货店/老城街道/农贸市场/老城街道/杂货店，时钟从 07:37 连续到 15:20、未重置；标题/HUD/摇杆/交互按钮/世界在 1280×720 可见尺寸内完整显示；键盘移动、碰撞、出口提示、收银台占位、供应商占位、三场景往返均实际通过。桌面 FPS 读数仅工具显示，不外推到微信/真机。
- 后台恢复/失焦：TASK-002 已在 H5 最小化6s（墙钟7621ms）验证不补算；TASK-003 保留同一 `Game.EVENT_HIDE/SHOW`、`app-background` 令牌、帧余量清零/丢首帧路径，纯逻辑 M13/M14 覆盖暂停令牌；TASK-003 最终构建未再单独做一轮最小化/失焦恢复实测，列为待复验项（微信模拟器未做前后台切换）。

### 6.2 微信小游戏构建与 DevTools 模拟器

- Cocos Creator 3.8.8 Build 最终任务 **2026-12-17 22:26:09 success（28 s）**；`build/wechatgame/game.json` 为 `deviceOrientation:"landscapeRight"`；`build/wechatgame/assets/main/config.json` 的 `scenes` 确认含 `db://assets/scene.scene`、`OldStreet.scene`、`Market.scene` 三项；`assets/main/index.js` 含最终响应式/紧凑 HUD 脚本。
- **构建坑**：初次 Rebuild 的 Scenes 列表只勾了起始 `scene.scene`，构建虽然 success 但产物只含一张场景，运行时 OldStreet/Market 无法加载。已在 Build Configuration 勾选全部三个场景后 Rebuild 并验证产物/运行；以后每次构建都要检查 Scenes 三项与 `assets/main/config.json`。
- Creator Rebuild 会重置忽略的 `build/wechatgame/project.config.json`；本地仅重设 `libVersion:"3.15.3"` 与官方测试号 `wx7cd3c41341aab1e9`，未写入跟踪源码。清理项目专属 `WeappCache/WeappCompileCache/d42666d1...` 并重启 DevTools 后加载最终构建。
- 最终微信开发者工具 Stable 2.02.2612010、iPhone 12/13 横屏模拟器：最终紧凑 HUD 下标题/区域/日期/时间/Running/暂停按钮完整可见，左下摇杆、右下交互按钮可见，OldStreet 出生点在状态面板下方可见，无红 error（1 条已知非阻塞 warning，`hidden` 日志）。
- **最终构建触摸全路线（实拍截图与 LoadScene 日志）**：`08:31` 在杂货店，向下拖摇杆到门口显示 `[E] 前往：老城街道`→按住约0.18s触摸交互按钮进 OldStreet（09:46）→摇杆向右约13.6s到东口，提示农贸市场→交互进 Market（13:06）→摇杆下约0.6s、右约4.05s到采购点，提示 `[E] 查看采购点`→触摸交互显示「市场采购点」占位（14:17）→摇杆左下绕采购点/摊位到 Market 西口，提示老城街道→交互回 OldStreet（15:52）→摇杆向左约13.8s到杂货店出口，提示 `[E] 前往：杂货店`→交互回 Shop（18:27）→继续运行到 20:33。HUD 区域名随时间连续，Console 日志为 `LoadScene db://assets/scene.scene`→`OldStreet`→`Market`→`OldStreet`→`scene`，没有时钟重置/重复驱动器；最终回到 Shop 后时间为18:27，继续运行。
- **暂停/输入清理**：触摸紧凑 HUD“暂停（空格）”后显示 `20:33 / Paused / 恢复（空格）`；在暂停期间拖摇杆约0.7s并等待，截图/时间仍为20:33，角色未移动；触摸恢复后显示 `20:36 / Running`，无残留移动；再拖摇杆约0.52s，角色向右移动且时间继续到21:13。证明暂停冻结时钟/移动、恢复清输入、新触摸可继续。
- 仍只验证模拟器横屏触摸/鼠标映射，不声称真机；DevTools 需按住触摸约0.18s才稳定触发交互按钮（瞬时 click 有时不触发，属模拟器/工具事件时序；真机待复核）。

## 7. 遗留问题、技术债、Git 与待确认

- **最终构建复验范围**：H5 最终代码已完成三场景全路线（含采购点占位）与 16:9 布局重载；微信最终构建已完整路线+暂停+输入清理通过。窗口失焦/后台恢复在 TASK-002 验证过，TASK-003 最终构建未单独再测；真机、微信真机 FPS/内存、刘海/底部安全区、横竖屏切换未验证。以上不阻塞代码/构建验证，但需在架构师审查时明确。
- **Canvas 序列化历史值**：Editor 仍显示597.97×50.4（Inspector锁定），运行时已改为真实可见尺寸并响应式；不手改场景。后续若重设模板复核。
- **DevTools 缓存/构建配置**：项目专属缓存是工具生成忽略物；Rebuild 后需重设本地基础库/测试号，并确认 Build Scenes 三项。不要提交 build/temp/profiles/*.key。
- **功能限制**：轴对齐静态矩形灰盒；无斜坡/圆形/动态障碍/NPC 寻路；无真实库存/采购界面；场景切换无异步加载进度/取消；真机安全区未测。H5 60FPS 不代表微信。
- **Git**：唯一提交仍为 A 基线 `926a2e1ba2c4a50e16f309fc2561a0bca95b47c1`；TASK-002 已验收但无 commit/push 授权。开始 TASK-003 前，已验收 TASK-002 的 staged index 树哈希记录为 **`04d608751cc02d613f74a8bd7b8280ff1649be57`**（`git write-tree`，当时 index 57 个 staged 文件、无 unstaged）；保留该基线不 reset/clean/覆盖。TASK-003 修改是相对该 index tree 的工作区差异，完成后统一暂存供审阅，与此前修改可区分。未改全局 Git 身份，未 push。
- **架构师验收**：2026-12-17 架构师在“游戏开发入门建议”对话中回复审查通过并**接受 TASK-003 为 DONE**，认可 65 项自动化通过、H5 与微信模拟器三张地图完整移动路线及跨场景时钟/会话保持正常，输入/碰撞/镜头/交互/平台适配符合当前阶段要求；验收基于交付报告，尚未直接查看本地源码。架构师要求两项继续关注：① 最终构建的窗口失焦、后台恢复及输入清理测试纳入 **TASK-004 回归验收**；② 场景切换期间玩家目标位置属于待提交状态，未来接入存档时必须避免保存尚未完成切换的临时位置（本任务已记录为 TASK-012 存档整合约束）。Canvas 序列化尺寸问题暂不作为阻塞项。架构师随后正式下发并授权 TASK-004；本任务不自动进入 TASK-005。**待用户确认**：是否授权 Git commit 及提交信息；当前无新提交/推送。

## 8. 人工验收步骤

1. Cocos Creator 3.8.8 打开工程，确认 `scene`、`OldStreet`、`Market` 三个场景及 `.meta`，打开 `scene.scene` 点 Browser 预览；确认标题/HUD/摇杆/交互按钮在横屏完整显示。
2. H5：按住 D 撞收银台，S 到底部；靠近收银台看 `[E] 查看收银台`、E 看占位；门口 E 进 OldStreet，D 到东口 E 进 Market，走到中央采购点 E 看占位；原路返回看区域名/时间连续不重置。拖摇杆、点交互按钮；空格/HUD 暂停冻结并恢复；最小化恢复不补算。
3. 微信：Build 面板勾选全部三场景后 Rebuild；按第6.3节（README）重设本地基础库3.15.3/官方测试号，清项目缓存重启；按同路线用左下摇杆+右下触摸交互按钮，检查紧凑 HUD/出生点可见、暂停冻结/恢复无残留。
4. 跑 `npm.cmd run typecheck:core` 和 `npm.cmd run test:core`，应为退出码0、65/65；审阅 `docs/tasks/TASK-003.md`、ADR-012～015、架构/数据规范及 staged 差异后由架构师决定验收。不要自动进入 TASK-004。
