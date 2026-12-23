# TASK-009D 像素美术实际接入 Cocos 与事件表现整合（场景 / 角色 / UI / 事件横幅 / 回退）

- **任务 ID**：TASK-009D（2026-12-23，用户授权批次 ②+③：原创像素美术替换灰盒并真实接入 Cocos；事件系统接入表现层）
- **状态**：**IMPLEMENTED_PENDING_REVIEW**（H5 场景/角色/HUD/弹窗/标题/事件横幅实图与事件整合已完成；缺图回退代码保留但未做删资源 H5 回归；等待用户统一验收，未 push。证据见 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md)）
- **相关**：[TASK-009A](TASK-009A.md)（资源/规范）、[TASK-009C](TASK-009C.md)（事件运行时）、[ART-STYLE-GUIDE](../art/ART-STYLE-GUIDE.md)、[ARCHITECTURE](../ARCHITECTURE.md)、[DECISIONS](../DECISIONS.md) ADR-032

## 1. 目标与原则

- 把 `assets/resources/art/` 的原创像素资源（3 场景、6 角色表、7 UI、13 图标、6 头像、商品图集）**实际接入**游戏：场景底图、玩家/顾客/员工精灵、HUD、经营弹窗、标题/存档菜单、活动事件横幅。
- 表现层只读业务状态：资源加载/精灵绘制/动画帧不进入存档、不修改导航/顾客/员工/收银/经济/事件调度；缺资源或加载失败时逐项回退旧灰盒/旧布局，**核心玩法不因美术失败而失败**。
- 事件表现：活动事件横幅（图标/名称/剩余时间）；顾客与采购真实读取事件效果（运行时语义见 [TASK-009C](TASK-009C.md)）；不伪造天气/场景切图。
- **不做**：不改 Editor 场景/`.meta`（由 Creator 导入生成）；不写回场景节点；不做逐帧行走循环、不新增美术资源；不改 `docs/art/ART-STYLE-GUIDE.md`；不做音频/粒子/过场动画。

## 2. 资源加载层：`PixelArtLibrary.ts`

`assets/scripts/presentation/art/PixelArtLibrary.ts`（表现层唯一像素资源注册表，只依赖 `cc` 的 `resources`/`SpriteFrame`/`Rect`/`Size`/`Vec2`）：

- **清单常量**：`PIXEL_ART_ENVIRONMENT_PATHS`（`scene_shop`/`scene_market`/`scene_old_street` → `art/environment/scene_*`）；`PIXEL_ART_CHARACTER_PATHS`（`player`/`employee`/`customer_student`/`customer_resident`/`customer_office_worker`/`customer_frugal_resident` → `art/characters/<id>/sheet`）；`PIXEL_ART_UI_NAMES`（7）；`PIXEL_ART_ICON_NAMES`（13）；另加载 6 头像（`art/characters/portraits/<id>`）与 `art/shop/products`；共 **36** 张。
- **加载**：`PixelArtLibrary.ensureLoaded()` 幂等；`Promise.all` 逐项 `resources.load("art/.../spriteFrame", SpriteFrame)`；单张失败仅 `console.warn("[PixelArt] 资源加载失败或未导入：…")` 并记 null，不 reject；结果存 `PixelArtLibrary.current`（`getCurrent()`）。全部失败也会得到 library（帧为 null）→ 各表现层按帧判空回退旧表现。
- **Nearest**：对加载到的帧 `applyNearestFilter` 尽力设置 `setWrapMode(Clamp)`（33071）、`setMipFilter(0)`、`setFilters(1,1)`、`packable=false`；某些平台/导入设置下只读或失败则忽略（仍依赖 `.meta` 导入设置）。
- **访问器**：`getScene(regionId)`、`getUi(name)`、`getIcon(name)`、`getCharacterSheet(key)`、`getCharacterCell(key, column, row, 48, 72)`（`cell = new SpriteFrame(); texture=base.texture; rect = (col*48, row*72, 48, 72)`；按 path/col/row 缓存；列取模 0..7）；`loadedFrameCount`。角色列顺序 `down, down_left, left, up_left, up, up_right, right, down_right`；行 `0=idle`、`1=walk`。
- **装配顺序**（`GameBootstrap.loadAndInitialize`）：先 `await new CocosConfigSource().loadCollection("manifest")` 唤醒 resources bundle（避免同帧并行读 `art/`、`events/` 子目录误报 “Bundle resources doesn't contain”），再 `Promise.all([PixelArtLibrary.ensureLoaded().catch(warn→null), loadCocosWorldEventPack()])`；两者任一失败不阻断核心玩法（美术回退灰盒/事件回退内置包）。随后 `GameRuntime.getOrLoad(...)` 创建 runtime，场景初始化时把 `PixelArtLibrary.getCurrent()` 传给各视图；切场景复用同一 library，不重复加载。
- **注意**：`ensureLoaded` 在 `loadCollection("manifest")` 之后才调用（预热）；若未来调整启动顺序需保留该约束（H5/微信资源包懒加载行为）。

## 3. 场景与角色替换

### 3.1 世界与玩家：`presentation/world/WorldView.ts`

- **场景底图**：`art.getScene(region.id)` 可用时，在 `WorldView.root` 下创建 `PixelSceneBackground`（`Sprite`，`CUSTOM/SIMPLE`，位置 `(width/2, height/2)`，尺寸=区域世界尺寸），按 `locations.json` 世界尺寸 1:1 作底：`scene_shop` 960×704、`scene_market` 1344×832、`scene_old_street` 2048×1024。底图在 `root` 中先创建，位于玩家/标签之下。
- **玩家精灵**：`art.getCharacterSheet("player")` 可用时，`Player` 节点下创建 `PlayerSprite`（48×72，位置 `(0, 36-4=32)`，即节点=世界落点/脚底，贴图中心向上半格）；`updatePlayer(position, facing, deltaSeconds)`：列 = `PIXEL_ART_DIRECTIONS.indexOf(facing)`（八方向：`down,down_left,left,up_left,up,up_right,right,down_right`；非八向回退 0），行 = `moved && deltaSeconds>0 ? 1 (walk) : 0 (idle)`。**当前只做 idle/walk 两行切换，不做 walk 帧内动画循环**（walk 行是单帧；换向/停走才换帧）；`facing` 来自真实移动（`WorldNavigation`），不动不改朝向。`PlayerLabel`（“你”）仍显示，像素模式下移到角色上方并加描边；朝向指示三角在像素模式下隐藏。
- **标签**：`RegionDefinition` 的障碍 `displayName`、出口（`→ 名称`）、公告栏仍以 Cocos Label 绘制（暖白文字+深色描边）；像素底图存在时抬高到障碍上沿上方 `y=障碍上沿+12`，公告栏标签放到下方 `y-48`，避免盖住美术；出口/交互逻辑点与碰撞仍只读配置数据。
- **回退**：`getScene` 为 null → 旧 `MapGraphics` 灰盒（地面/障碍/出口圆点/交互圆点/边框）；`getCharacterSheet("player")` 为 null → 旧黄色圆点 + 朝向三角；两者可独立回退（例如场景有图、角色表缺失时：像素底图 + 圆点玩家）。`usesPixelArt` 反映玩家精灵是否启用。
- 碰撞/出口/交互/镜头/八方向移动完全沿用既有 `WorldNavigation`/`CameraController`；不因像素底图改变碰撞矩形或相机夹边。

### 3.2 顾客：`presentation/customer/CustomerWorldView.ts`

- 按 `customer.archetypeId` 取 `getCharacterSheet`/`getCharacterCell(archetypeId, column, row)`；4 个原型与资源同名（`customer_student` / `customer_resident` / `customer_office_worker` / `customer_frugal_resident`）。
- `sync()` 读取 `customerSimulation.getActiveCustomers()` 与 `getCustomerLocation`（只读）；位置变化 `|dx|+|dy|>0.08` 视为移动：列由位移方向 `atan2(dy,dx)` 映射 0..7（0=down、2=left、4=up、6=right，对角对应 1/3/5/7），静止保持上一列；行 `moved ? 1(walk) : 0(idle)`。同样**不做帧内循环**；移动中即使 walk 行是单帧也持续显示 walk 帧。节点移除时销毁节点/清理缓存。
- 状态标记保留 Label：`逛`（walking_to_browse/browsing）、`选购`（walking_to_shelf/selecting）、`候账`（waiting_for_queue）、`排队`（walking_to_queue/queued）、`离店`（leaving），带描边与状态配色；位于精灵下方。排队/离店/状态逻辑不变，表现只读。
- 回退：某原型无 sheet 时该顾客用原彩色圆点（`BODY_COLORS`）+ 标记；其余有图的顾客仍用精灵（按顾客粒度独立回退）。

### 3.3 员工：`presentation/employee/EmployeeWorldView.ts`

- 在杂货店（`route.regionId` 对应场景）创建 `EmployeeWorldView`，固定位置 `(755, 210)`（原留店占位点）；`art.getCharacterSheet("employee")` 可用时绘制 `getCharacterCell("employee", 0, 0)`（正面 idle 单帧，无移动/动画）；Label `店员·待命/收银/补货/咨询`（在台时追加 `·在台`）保留在精灵下方。
- `sync(display)` 只读 `employeeAutomation.getPresentationState()`：`onDuty=false` 隐藏整节点；`onDuty=true` 显示。
- 回退：无 sheet → 原橙色圆点 + 标签。员工实际任务/收银/补货/咨询逻辑不变。

### 3.4 事件表现：`presentation/events/WorldEventBannerView.ts` + 整合

- **活动事件横幅**：`GameBootstrap.initializeScene` 创建 `WorldEventBannerView(node, viewport, PixelArtLibrary.getCurrent())`；每帧 `update` 在事件推进后调用 `refresh(runtime.worldEvents.getActiveEventViews())`。位置：顶部 HUD 状态栏下方（`y = viewport.height/2 - 6 - barHeight - 30` 附近），不遮挡 HUD 与摇杆。
- 内容：活动事件按 `priority` 降序 → `startedAtMinute` 升序 → `eventId` 升序；最多显示前 3 条（每条：事件图标 `art.getIcon(def.visuals.icon)`（26px，无图则仅文字）+ 名称 + `剩余时间`，格式 `剩X时Y分` / `剩X小时` / `剩Y分钟`）；第 4 条起显示 `+N` 计数；无活动事件时隐藏。深青灰圆角底+暖金描边+左侧色条（暖色像素 HUD 风格，Graphics 绘制；图标为像素资源）。
- 只读 `WorldEventRuntime.getActiveEventViews()`；不推进时间、不消费随机；活动事件未知/已删除定义不显示；到期后下次 `refresh` 自动消失。
- **顾客/采购的事件读取**（[TASK-009C](TASK-009C.md) §5/§7）：`GameRuntime` 把 `EventAwareCustomerDemandPolicy(worldEvents)` 注入 `CustomerStoreSimulation`，把 `(supplierId) => runtime.worldEvents.isSupplierAvailable(supplierId)` 注入 `ShopUiController`；事件生效/到期/读档后自动反映到顾客决策与采购阻断，无需表现层额外代码。
- **图标**：`icon_event_heat`、`icon_event_rain`、`icon_event_sports` 已存在于 `assets/resources/art/icons/`（32×32），由事件定义 `visuals.icon` 引用；`visuals.background` 当前只登记 ID，不加载背景图、不切换天气场景（三示例中 `event_spring_rain`/`event_school_sports` 无对应背景资源）。
- 未做：天气/场景画面变化、粒子（雨/热浪）、音效、事件开始/结束弹窗、横幅点击展开全部活动列表。

## 4. UI 替换

### 4.1 HUD：`presentation/debug/ClockDebugView.ts`

- `bindPixelArt(art)` 注入；`applyLayout()` 中 `art.getUi("hud_bg")` 可用时创建/更新 `HudPixelBar`（`Sprite CUSTOM/SIMPLE`，宽 `viewport.width-20`、高 `barHeight+10`，居中于顶部状态栏，位于最底层 sibling 0）；不再绘制旧 `PANEL_COLOR` 圆角底板（`Graphics` 清空作回退）；不可用时隐藏 `HudPixelBar` 并继续用旧圆角底板。
- 图标：`placeHudIcons` 在日期/时间与资金位置放置 `icon_clock`、`icon_money`（约 30px；`art.getIcon` 有图才显示，无图隐藏并保留文字位置）。
- 文字：`applyOutline()` 对日期/时间/经济/状态/暂停/调试/存档/引导/消息/交互提示等 Label 加 1px 深色描边以适配像素底图；HUD 仍是原紧凑横向布局与既有信息（键位/按钮/存档入口等不变）。暖色覆盖：旧底板/描边被像素底图替换，文字为暖白/金色系。
- 回退：`getUi("hud_bg")` 与 `getIcon` 均为 null（或 `bindPixelArt(null)`）→ 原 `PANEL_COLOR` 底板/无图标，布局与文字不变。

### 4.2 经营弹窗：`presentation/ui/ModalController.ts`

- 像素皮肤：`PixelArtLibrary.getCurrent()?.getUi("panel_bg")` 可用时在 `ShopModalPanel` 下创建 `PanelPixelBg`（`Sprite CUSTOM/SLICED`，尺寸=面板宽高），运行时把共享帧 `insetLeft/Right/Top/Bottom` 设为 **28**（ART-STYLE-GUIDE/清单建议为 24；实际以代码为准，H5 实图复核是否需调回 24）；`Graphics` 在面板上仍存在但无图时才绘制旧圆角底板/描边。面板内文字/按钮/滑条/子节点布局保持原样（暖色字色/反馈色沿用旧代码的暖色系配色）。
- 按钮：仍由 `ModalController.createButton` 用 Graphics 绘制圆角按钮（主/次/警示/禁用配色、禁用不绑监听）；`button_normal/primary/warn/disabled.png` 已加载进 library 但**当前未被消费**（未切换为像素按钮贴图）——记为后续视觉升级项，避免文档误称“已全部替换”。
- 标题/关闭/头部动作：标题居中；常驻关闭按钮在 `width/2-190` 避开微信胶囊；TASK-008E 的头部「存档」按钮（`headerAction`，`width/2-322`，青绿底）只在经营弹窗传入；存档菜单/开始菜单不传。关闭与存档入口的触摸逻辑不变；全屏遮罩仍是独立下层兄弟 `ShopModalDimmer`。
- 回退：`panel_bg` 缺失 → 旧底板；按钮绘制不受影响（本来就非贴图）。

### 4.3 存档/标题菜单：`presentation/save/SaveMenuView.ts`

- `resolveTitleFrame(state)`：仅当 `state.title.startsWith("小城有间店")` 且 `viewport.width ≥ 920`、`viewport.height ≥ 480` 时取 `art.getUi("title_bg")`；**开始菜单/继续状态**（标题 `小城有间店 · V0.2 Alpha` / `小城有间店 · 继续经营`，含确认覆盖新游戏）显示整屏 `title_bg` 像素背景（`TitlePixelBackdrop` 置于最底层），左侧菜单面板（暖色 `panel_bg` 9-slice 或回退底板）+ 右侧品牌字 `TitleBrand`（“小城有间店”，52px 暖白+深棕描边/阴影）与副标 `TitleSubtitle`（“温暖的县城 · 慢慢经营的日子”）；品牌字放在右侧露出的街景上。
- **游戏内存档菜单**（标题 `存档与菜单`/`确认覆盖存档`）不以“小城有间店”开头 → 不显示标题背景，保留当前世界画面（像素场景/灰盒）在底层；菜单面板为暖色像素皮肤/回退底板。开始菜单与游戏内存档菜单都不显示世界/角色。
- 视口小于 920×480 或 `title_bg` 缺失 → 不显示标题背景/品牌字，回退旧布局（菜单居中、原底板与文字），功能不变。
- `hide()`/`destroy` 清理背景与品牌节点；`titleBackdrop` 与 `modal.root` 重新置顶，保证菜单在背景之上；`panel_bg` 的 9-slice 走 `ModalController`（同上 inset 28）。
- 内容文案（存档摘要/错误/确认/按钮）由 `GameBootstrap.buildStartMenuState/buildInGameSaveState` 生成，未因像素皮肤改变；`存档` 按钮/覆盖确认等 TASK-008E 逻辑不变。

## 5. 回退行为一览

| 视图 | 像素路径 | 回退条件 | 回退表现 |
|---|---|---|---|
| `WorldView` 场景 | `environment/scene_<region>` 1:1 底图 | `getScene(regionId)==null`（缺资源/加载失败） | 旧 `MapGraphics` 灰盒（地面/障碍/出口/交互/边框） |
| `WorldView` 玩家 | `characters/player/sheet` 8×2 切帧 | `getCharacterSheet("player")==null` 或切帧失败 | 黄色圆点 + 朝向三角 + “你”标签；场景仍可为像素底图 |
| `CustomerWorldView` | 按 `archetypeId` 的 `sheet` | 该原型 sheet 缺失 | 该顾客彩色圆点 + 状态标签；其他原型不受影响 |
| `EmployeeWorldView` | `characters/employee/sheet` 正面 idle | sheet 缺失 | 橙色圆点 + `店员·…` 标签 |
| `WorldEventBannerView` | Graphics 横幅 + 事件图标 | 图标缺失/事件无 `visuals.icon` | 仅文字（名称+剩余时间），横幅仍显示 |
| `ClockDebugView` | `ui/hud_bg` + `icon_clock`/`icon_money` | HUD 图缺失/图标缺失 | 旧圆角底板/无图标，文字与按钮不变 |
| `ModalController` | `ui/panel_bg` 九宫格（inset 28） | 图缺失 | 旧圆角 `Graphics` 底板；按钮始终 Graphics |
| `SaveMenuView` 标题 | `ui/title_bg` + 品牌字 | 图缺失、视口 <920×480、或标题不以“小城有间店”开头（游戏内存档） | 不显示标题背景，旧居中面板布局 |
| `PixelArtLibrary` 整体 | `ensureLoaded` | 资源包/加载异常 | 全部上述项回退灰盒；不阻断配置、会话、事件或存档 |

- `GameBootstrap` 对 `ensureLoaded()` 的 rejection 兜底 `catch(warn→null)`；`loadCocosWorldEventPack()` 失败返回 `undefined` → 内置事件包。两者与配置加载并行，不改变 `typecheck`/纯核心层（`domain`/`application` 仍禁 `cc`，由 `tests/unit/architecture/coreIndependence.test.ts` 自动遍历所有 TS 文件校验）。

## 6. 事件/美术整合的实际消费清单

| 资源 | 加载 | 运行时消费位置 |
|---|---|---|
| 3 场景 PNG | 是 | `WorldView` 像素底图（`scene_shop`/`scene_market`/`scene_old_street`） |
| 6 角色表 | 是 | `player`→`WorldView`；`employee`→`EmployeeWorldView`；4 原型→`CustomerWorldView` |
| `panel_bg` | 是 | `ModalController`（经营弹窗、开始菜单、游戏内存档菜单的面板，9-slice inset 28） |
| `hud_bg` | 是 | `ClockDebugView` 顶部状态栏 |
| `title_bg` | 是 | `SaveMenuView` 开始/继续/确认新游戏标题状态（≥920×480） |
| `icon_clock` / `icon_money` | 是 | `ClockDebugView` HUD 图标 |
| `icon_event_heat` / `icon_event_rain` / `icon_event_sports` | 是 | `WorldEventBannerView` 按事件 `visuals.icon` 动态取图 |
| `button_{normal,primary,warn,disabled}` | 是 | **已加载、暂未消费**（Modal 按钮仍 Graphics） |
| 其余 8 个图标（stock/shelf_restock/price_tag/cart/cashier/employee/consult/bill） | 是 | **已加载、暂未消费**（预留给后续按钮/页签/反馈） |
| 6 头像 `portraits/*` | 是 | **已加载、暂未消费**（无头像 UI） |
| `shop/products.png` | 是 | **已加载、暂未消费**（UI 商品图尚未替换） |

> 即：36 张全部经 `PixelArtLibrary` 加载；场景/角色/HUD/面板/标题/时钟与资金图标/事件图标已实际显示；按钮贴图、其余图标、头像、商品图集为“已接入资源库、待后续 UI 消费”，不夸大为全部已上屏。

## 7. 验证与证据

- **自动化/实测**：`typecheck:core` 0；`test:core` **58 文件 310/310**（2026-12-23 23:12）；`validate:content` 3/3；`coreIndependence.test.ts` 覆盖纯核心不引用 `cc`/`wx`/DOM/Node；Event Studio 56/56、27 项浏览器冒烟（见 [TASK-009B](TASK-009B.md)）。H5 实图 12 张 + Event Studio 3 张见 [证据 README](../evidence/TASK-009/README.md)。
- **表现层验证边界**：`PixelArtLibrary`/`WorldView`/`CustomerWorldView`/`EmployeeWorldView`/`WorldEventBannerView`/`ClockDebugView`/`ModalController`/`SaveMenuView` 依赖 Cocos 渲染，**没有**在 Node 中可执行的单元测试或像素级断言；其正确性由 `typecheck` + 主代理 H5 实图/实点验证。美术资源自身 258 项校验（尺寸/透明/对齐颜色多样性等）由 `art-source/pixel-v1/manifest.json` 记录（见 [TASK-009A](TASK-009A.md)）。
- **H5 证据（待主代理回填）**：见 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md) 清单。至少应覆盖：
  - [ ] 三场景（杂货店 / 老城街道 / 农贸市场）像素底图 + 玩家八方向精灵 + 顾客/员工精灵、标签不遮挡；
  - [ ] 移动/静止 idle↔walk 行切换、八方向列对应正确（含斜向）；
  - [ ] HUD 像素条 + 时钟/资金图标 + 文字可读；活动事件横幅（图标/名称/剩余时间）与到期消失；
  - [ ] 经营弹窗 `panel_bg` 九宫格、头部「存档」按钮、按钮/文字可读；开始菜单/继续的 `title_bg` 标题页与游戏内存档（不显示标题背景）；
  - [ ] 缺资源回退：至少一种可安全验证的缺图/加载失败（或主代理以构建/资源说明证明）→ 旧灰盒/旧布局正常，玩法不受影响；
  - [ ] 390×844/1400×600/1280×720 等既有视口回归（标题背景仅 ≥920×480；hud 拉伸、九宫格 inset 28 实图评估）。
- **未验证**：微信小游戏模拟器/真机显示、性能/FPS/内存、H5 真实资源加载顺序与失败回退实测、旧存档在像素表现下的继续游戏截图；均待主代理或后续任务。

## 8. 已知限制与待确认

1. **角色无帧内行走动画**：玩家/顾客只在 idle/walk 两行间按“是否移动”切换，walk 行单帧；`w` 物理/寻路速度与朝向不受影响；如要做 7–9fps 两帧交替可在 `WorldView.updatePlayer`/`CustomerWorldView.sync` 增加时间相位（需保留确定性，不进存档）。
2. **员工固定正面 idle 帧**、位置固定 `(755,210)`；不随任务移动/朝向变化（与旧占位一致）。
3. **`panel_bg` inset 28 vs 指南 24**；**按钮/8 图标/头像/商品图集未上屏**（见 §6）；`ModalController` 文字配色沿旧暖色系，尚未逐项按指南配色表替换；`background` 背景图未加载。
4. **`hud_bg` 拉伸**：宽度 `viewport.width-20`、高度 `barHeight+10`（44..58+10），非 1280 原生比例或长屏下会拉伸；HUD 文字/图标位置按旧布局固定，可能与新底图装饰（两端灯笼/瓦檐）轻微重叠，待 H5 实图评估。
5. **标题页品牌字**使用系统 Arial 字体 + 描边（非像素字体；无外部字体文件），与像素背景风格可能不完全一致；800 高度以下或窄视口不显示标题背景。
6. **回退验证**：逻辑上逐项判空可回退，但 **H5 中“故意缺资源”的实测**未由 docs-writer 执行；需主代理验证或明确仅代码审查。
7. **资源导入设置**：`PixelArtLibrary` 尽力设 Nearest；Creator 导入 `.meta` 的实际 Filter/Compress/Trim/九宫格 Border 需主代理在工程中确认（`panel_bg` 九宫格由运行时设 inset；若导入时 `.meta` 已有不同 Border 可能叠加影响）。
8. **微信/真机**：未验证；`SpriteFrame.rect` 行序按 Cocos 左上原点切割（row 0=顶部=idle、row 1=walk），若 H5 实图发现行序/脚底偏差只需调整 `getCharacterCell` 或 `spriteNode.setPosition` 偏移，不应改美术原图；`assets/resources/art/` 的 `.meta` 与资源一起保留。
9. 事件/美术的 H5 实机截图与 Codex 架构师反馈以主代理回填为准；本文档未把“美术接入完成”写成 H5 已验证。


---

## 最终回填（主代理 2026-12-23 23:10）

- **H5 实测已通过**：标题页背景/面板/品牌字；杂货店/农贸市场/老街三场景像素底图与标签；玩家/顾客/学生/排队/员工精灵；HUD 像素条+时钟/资金图标；收银台弹窗深暖纸面+头部存档；三示例事件横幅（运动会/高温/阴雨）与到期消失；场景旅行三场景；标题页视口≥920×480 生效。截图见 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md) §3（h5-01..h5-12）。
- **修复细节补充**：老城场景路灯/水渍的 alpha 直接写入造成透明孔，已改为 opaque 叠色并重新生成/导入（`scene_old_street_lead.py`）；收银台标签下移避让员工名牌；`PixelArtLibrary`/`CocosWorldEventPackSource` 修复 Cocos 3.8.8 成功回调 `error===undefined` 被误判失败及 resources bundle 冷启动竞态（有限重试，配置加载后再读）；HUD 字号放大（日期22/时间27/资金20/状态18/按钮20或18）。
- **未完成**：4 按钮贴图/8 个非事件图标/6 头像/商品图集仅加载未消费；缺图 H5 破坏性回归、1400×600、微信/真机未验证；随机流独立未改（见 Codex 评审）。缺图回退代码路径保留：美术加载失败→`PixelArtLibrary.getCurrent()=null`→WorldView/CustomerWorldView/EmployeeWorldView/Modal/Clock/SaveMenu/EventBanner 各自回退旧表现或空。 
