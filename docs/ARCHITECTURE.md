## 15. TASK-006B 基础体验重构（2026-12-19，NEEDS_REVIEW）

- 八方向统一输入：Keyboard/Joystick/Composite → Direction；斜向分轴扫掠，各轴速度 192/√2；旧四向快照仍合法。
- 两级分类：CategoryDefinition 增 displayName/parentId/sortOrder；Registry 提供 primary/children/itemsByCategory/categoryPath 稳定查询；配置最多两级且引用校验。
- 自动补货分层：`AutomaticRestockPlanner` 只读生成确定性分轮计划；`ExecuteAutomaticRestock` 逐项调用 TransferStock/SetRetailPrice，返回逐项失败与真实成功量；UI 只消费结果。
- ShopUiController 单一采购草稿，跨分类 cartLines/visibleLines；补货 visibleItems 与组合筛选；统一 StockStatus availability/container 区分。
- 紧凑横向 HUD 位于 ClockDebugView；旧调试数据默认关闭，触摸“调试”展开；旧场景品牌标题隐藏避免与状态栏重叠；顾客调试仍独立只读。
- 未完全完成：详细毛利率“按需展开”、商品占位图体系、真正列表滚动容器、最终全流程与微信触摸细节验证。

# 技术架构与项目结构规范

版本：0.1.0-planning（2026-12-16）
目标：保持工程简单、可测试、可扩展、可移植。Cocos 3.8 系列 + TypeScript；实际引擎小版本应在 Cocos 创建项目后记录并锁定。未安装引擎时允许做文档/独立验证，不得伪造 .meta、.scene、.prefab、引擎缓存或宣称已构建。

## 1. 目标目录

以下是 Cocos 工程生成并验证之后的最终目标形态（目录按需创建，不为未来功能生成空文件）。引擎实际生成的 project settings、extensions、package.json、tsconfig.json 等以所选版本为准，不覆盖。

```text
town-shop/                         # 唯一 Git 根/游戏工程根
├── AGENTS.md                       # AI 开发总规范
├── README.md                       # 版本、安装、启动、测试与构建步骤（初始化时生成）
├── .gitignore
├── package.json                    # 若引擎生成，安全合并，不覆盖
├── package-lock.json                # 若使用 npm，提交锁文件
├── tsconfig.json                    # Cocos 生成/管理，避免破坏
├── tsconfig.core.json               # 独立的纯TS类型检查（无引擎依赖）
├── vitest.config.ts                 # 测试配置（具体可选方案需记录）
├── docs/
│   ├── GDD.md
│   ├── MVP.md
│   ├── ARCHITECTURE.md
│   ├── DATA_SCHEMA.md
│   ├── ROADMAP.md
│   ├── DECISIONS.md                 # 初始化时生成，设计冲突/ADR记录
│   └── tasks/                       # 逐项任务和验收日志
├── assets/
│   ├── scripts/
│   │   ├── domain/                  # 纯TS：时间、经济、库存、人物、事件等规则
│   │   ├── application/             # 纯TS：用例、协调、命令、端口、只读查询
│   │   ├── infrastructure/          # 存档、资源/平台适配实现
│   │   ├── presentation/            # Cocos 组件、输入、场景、UI、动画
│   │   └── bootstrap/               # 依赖装配、启动、生命周期
│   ├── resources/
│   │   └── configs/                 # 通过 Cocos JSON Asset 加载的配置
│   ├── scenes/
│   ├── prefabs/
│   ├── art/
│   └── audio/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
└── tools/                           # 可选：校验配置、开发脚本
```

Cocos 创建的资源 .meta 必须和资源同版本提交，移动和重命名资源优先使用编辑器并保留 UUID。绝不手写或复制猜测的引擎序列化格式，除非获得真实版本官方支持并完成验证。构建产物、library/cache/temp、node_modules、日志、私有配置、凭据忽略；不要把运行时需要的 assets、.meta 和正式 settings 全量忽略。具体 ignore 按实际工程检查。

## 2. 分层和依赖方向

- domain：实体、值对象、业务规则、纯函数/小模块，不 import cc、wx、window、DOM、Node.js、localStorage、Date.now、Math.random。域状态为可序列化数据，不保存 Cocos Node/Component 引用。
- application：用例和协调器、端口接口、读模型。可依赖 domain；不依赖具体平台和引擎。所有领域变更经明确的 command/use case，查询不修改状态。
- infrastructure：实现 application 端口（存档、日志、配置、平台能力），具体适配器可使用 Cocos 或 wx。对业务隐藏平台差异。
- presentation：UI、输入、碰撞/角色画面、音效，展示只读状态，发送业务命令；不可在 Button/Component.update 中计算金币、直接修改库存或触发不可重放的剧情结果。
- bootstrap：唯一装配点，创建并注入端口与服务，管理生命周期、场景与暂停。不要将全部状态挤进一个全局单例，更不能滥用跨场景静态变量。单游戏会话可以有一个明确的 session owner。

依赖：presentation → application → domain；infrastructure → application/domain（实现端口）；bootstrap 负责装配。domain 不依赖外部层。避免为每个 class 建立无意义接口，避免提前引入 DI 框架、ECS、微服务、ORM、网络后端。

## 3. 模块职责（按需求落地）

- WorldClock：统一游戏时间、暂停/恢复、跨日/季、时间速率；不依赖真实系统时间。
- GameSession/WorldState：管理游戏会话；按模块组织可序列化子状态、领域命令及查询。
- Inventory/Ledger/Economy：库存、货架、预留、资金、成本、订单结算、工资费用。
- Shop/Customer/Employee：营业状态、队列、服务工作、任务占用、采购及补货调度；调用经济模块完成实际交易。
- NpcSchedule/Relationship：NPC 逻辑位置、日程覆盖及有向关系。
- Quest/Event/Dialogue：条件/结果解释器、事件记录、任务进度、分支决策。共享经校验的条件与效果注册表。配置不是可执行 JS，禁用 eval/函数注入。
- Environment：天气/季节状态与需求调整规则。通过同一世界时间和明确状态改变驱动。
- Travel/Region：初期出生点、场景切换；未来载具/公交需要 travel command 和统一时间推进，无需提前造完整系统。
- Save：版本化快照，验证和迁移，平台读写接口。
- ConfigRegistry：加载并验证配置 ID 与所有引用；失败应明确报告，不能静默使用错误默认值。

## 4. 时间、随机与后台模拟

主游戏状态按统一离散 tick 推进（建议游戏分钟为逻辑刻度，服务时长允许更细单位，但不得混用现实帧）。Cocos update 仅累加现实推进时间，转换为逻辑 tick；暂停原因由统一栈/令牌管理，退出后台/恢复清除现实累计，避免一次追赶几十分钟。游戏内旅行/休息可显式 advance，但必须经过所有必要系统及批处理边界。

只用一个可注入确定性 RNG（或有记录的子随机流）；随机状态存档，测试可给种子/固定结果。事件概率检查基于有意义的进入区域、冷却窗口或时间触发，不每帧抽奖。

所有业务时间以 game tick/time 表示；现实 Date 在存档元数据/日志用途可由 infrastructure 注入，不参与剧情判定。未加载区逻辑状态继续推进，角色动画不必计算；同一店铺不因场景离开变成另一套经济规则。进入场景只重建表现。

## 5. 命令与交易一致性

建议命令有类型和必要参数、唯一请求/交易 ID；用例返回 Result（成功数据或明确错误码），无效命令不改状态。单机可采用同步原子更新和变更集，无需分布式事件溯源或大型消息中间件。

例：SetPrice、PurchaseStock、MoveStockToShelf、AssignEmployeeTask、BeginCheckout、CompleteCheckout、ResolveEventChoice。先校验再应用；资金/库存/订单/账本受同一提交约束。订单数量预留后不允许其他订单超卖；取消/超时释放预留；已完成交易的ID再次提交返回幂等结果，不重复扣款。完成交易后发领域事件，供任务/关系等消费；事件处理顺序可预测，避免递归触发与重复监听。任务奖励与事件效果同样幂等。

人民币整数分，可能有大数时检查 Number.isSafeInteger；成本按存货总成本分摊并处理余数。原型采用移动加权平均：新增商品成本进入库存总成本；售出数量成本按整分分摊，最后一件保留余数，避免凭空产生/消失分币。具体分摊策略和四舍五入在测试中固定。禁止用浮点元作为存储。

## 6. 数据和版本管理

配置 JSON 资源放 assets/resources/configs；相同业务 ID 不依赖实际文件名、数组下标或 Cocos UUID。用确定注册表校验唯一ID、引用、数值边界、枚举和条件/效果类型；启动时对错误配置 fail-fast 或阻止载入（用户可读提示+日志）。内容文件和运行存档分离；更新内容默认保留稳定ID，删除/替换必须提供兼容方案。

SaveEnvelope 至少包含 schemaVersion、contentVersion、gameVersion、state、rngState，元数据可含实际保存时间。新版本显式 migration 并作测试；不支持的未来版本只提示，不覆盖。平台存储只通过端口，H5/Cocos sys.localStorage 或 wx 本地储存适配按安装版本验证。采用临时/备份槽位和读回校验的可恢复写入策略，不能假称各平台提供文件系统原子性。保存失败不丢旧档，重要单机状态和事务ID保留。禁止真实支付、账号、身份证或不必要个人信息。

## 7. 项目测试

在不启动 Cocos 的 Node 环境测试 domain/application。建议 TypeScript + Vitest（固定工具版本；若版本不兼容，可使用等效测试方案并写 DECISIONS）。独立 tsconfig.core.json，不 extends Cocos 未生成的临时 tsconfig，不修改或依赖其生成目录。配置校验、类型检查和测试脚本建议为 npm run validate:content、npm run typecheck:core、npm run test:core，实际脚本以 README 为准；未建立的脚本不可伪装为已通过。测试覆盖金额/库存守恒、交易幂等、任务奖励幂等、时间暂停跨日、天气/事件条件、存档迁移、确定性 replay、服务状态。

Cocos 侧手动验收：浏览器预览、输入、碰撞、场景、UI、资源引用、设备横屏；微信小游戏从 Cocos Editor 构建并用微信开发者工具导入。只有真实运行才报告通过。官方说明：
- https://docs.cocos.com/creator/3.8/manual/zh/
- https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-wechatgame.html
可核对安装版本的 Editor 配置与导出流程。首次阶段不要求联网服务，不得编造 AppID 或自动发布。

## 8. 性能和平台边界

目标低成本2D：按需加载场景资源，限制同屏NPC/粒子，离屏采用逻辑位置；不把所有模拟放进每帧 update。首版不得承诺未经真机测量的FPS。输入用抽象 action（移动向量/Interact）、键盘/触摸分别映射；UI适配横屏及安全区。将渠道专属登录、广告、分享、真实支付等排除在首版。任何依赖模块必须说明用途、体积/许可证和平台适用性。

## 9. TASK-003 已落地的世界、输入与场景边界

本节记录当前灰盒原型的实际实现，后续任务应复用而不是另造一套移动/输入/会话状态。

- **世界数据（纯 domain）**：`domain/world/WorldPosition.ts` 定义世界坐标/朝向；`RegionDefinition.ts` 定义区域、矩形障碍、出生点、出口、交互点及 `RegionRegistry` 校验（唯一 region id/sceneName、引用、边界/出生点合法性）；`DefaultRegions.ts` 是三个原创灰盒区域的唯一数据源。碰撞半宽 14、半高 10 世界单位，tile=32；坐标原点在地图左下，+x 向右、+y 向上。区域数据不是 Cocos 节点。
- **玩家逻辑（纯 application）**：`PlayerLocationState` 持有 `{regionId, position, facing}` 可序列化快照，不持有 Node；`WorldNavigation` 负责默认 128 世界单位/现实秒的四方向移动、扫掠矩形碰撞、地图边界、最近交互、镜头中心纯函数与出口切换。移动使用现实秒 delta，不读游戏时间倍率；暂停由 `GameSession` 令牌决定。当前仅轴对齐静态矩形，不含斜坡/圆形/动态障碍/NPC 寻路。
- **输入（application 契约 + presentation 适配）**：`PlayerInput {getMoveIntent(), consumeInteract(), clear()}` 是唯一移动/交互入口。`KeyboardInputState` 与 `JoystickInputState` 都映射为向量，由 `CompositePlayerInput` 合成；同轴反向抵消，幅度相等时水平优先（`|x| >= |y|`），交互只在按下边沿入队一次。`presentation/input/KeyboardInput.ts` 只转发 Cocos 键事件；`VirtualJoystick.ts`/`VirtualInteractButton.ts` 只把触摸向量/按钮转发到统一状态。失去焦点、隐藏、场景切换、暂停恢复时清空输入，不保留按住状态。
- **镜头与表现（presentation）**：`WorldView` 由区域数据用 `Graphics`/`Label` 在运行时构建地面、障碍、出口/交互标记与玩家，不拥有业务状态；`CameraController` 只移动独立 `WorldView` 根节点；HUD 节点不随世界根节点移动。`computeCameraCenter` 对小于视口的轴居中，否则把镜头中心夹在 `[viewport/2, map - viewport/2]`；切换地图后新场景以目标出生点立即重算镜头，不插值旧地图。
- **运行时所有者与切换**：`GameRuntime` 是明确的单会话所有者，持有同一 `GameSession` 与 `WorldNavigation` 跨场景存续；手动调试暂停令牌也由它持有。`GameBootstrap` 每个场景只装配一次（静态活动实例保护），负责当前场景 WorldView、输入、HUD、生命周期和单帧时钟推进；`onDestroy` 只移除本场景监听与后台令牌，不销毁会话。`SceneTransitionController` 把 `director.loadScene` 适配为 `SceneLoader`；`WorldNavigation.transitionToExit` 先校验，再取得自己的 `scene-transition` 令牌，更新目标区域/出生点，加载失败回滚位置并在 finally 只释放自己的令牌。其他有效暂停令牌不受影响。
- **通用交互**：`InteractionTarget` 从 `RegionDefinition.exits`（type `scene_exit`）和 `interactions` 统一投影；靠近提示与占位反馈按 `type` 分发，`id` 只作稳定标识/同距字典序 tie-break，不按商品或角色显示名硬编码。当前类型：`scene_exit`、`shelf`、`checkout`、`storage`、`supplier`、`notice_board`；实际库存/采购界面留给后续任务。
- **响应式 Canvas/HUD**：工程设计分辨率为 1280×720、固定宽度策略，长屏手机横屏的可见高度小于 720。`GameBootstrap` 用 `view.getVisibleSize()` 设置当前 Canvas 内容尺寸，并把真实可见尺寸同时传给镜头与 HUD；HUD 以上/下/左右边缘锚定，左上状态面板在可见高度较矮时按比例缩小，标题/提示底板与摇杆、交互按钮保持在可见区域内。Canvas 序列化 UITransform 的 597.97×50.4 历史值仍由 Inspector 锁定（不手改 `.scene`）；运行时真实可见尺寸为布局权威，详见 ADR-014。
- **数据边界**：玩家位置是可独立 JSON 往返的 `PlayerLocationSnapshot`，当前不写入 `SessionSnapshot` v1，也不改变 TASK-002 已验收快照结构；完整存档整合/跨区校验留到 TASK-012。见 `docs/DATA_SCHEMA.md` 8.2。

## 10. TASK-004 配置加载、校验与只读注册表

- **真实资源**：`assets/resources/configs/manifest.json` + `balance.json`/`categories.json`/`items.json`/`suppliers.json`/`equipment.json`/`shop_levels.json`/`locations.json`；所有 JSON 由 Cocos 资源库导入并生成相邻 `.meta`。manifest 只列已注册集合，生产地图以 `locations.json` 为唯一数据源（TASK-003 的 `DefaultRegions.ts` 已删除，不再存在生产 TS 地图副本）。
- **分层**：纯 domain 的 `ConfigTypes.ts` 是类型契约，`ConfigValidator.ts` 负责 manifest/集合/跨引用校验与 `ConfigValidationError`（结构化 issues），`ConfigRegistry.ts` 的 `GameConfigRegistry` 只提供经过验证、深冻结的只读查询；纯 application 的 `ConfigSource` 端口只读取 `unknown`，`LoadGameConfig.execute()` 协调加载并原子构建；`infrastructure/config/CocosConfigSource.ts` 用 `resources.load('configs/<name>', JsonAsset)` 适配平台，生产代码不直接读 fs/网络。测试/`validate:content` 可用 Node fs 读取实际 JSON。
- **地图迁移**：locations JSON 保存区域 ID/名称/场景名/宽高/障碍/出生点/出口/交互/灰盒数据；`tileSize` 与碰撞半宽高来自 balance 并注入 `RegionDefinition`，`RegionRegistry` 的边界、障碍、出生点、出口目标/出生点、交互唯一性校验继续复用。修改货架/交互位置只改配置，通用移动/镜头/交互算法不按地图名或商品名写分支。
- **启动装配**：`GameRuntime.getOrLoad(ConfigSource)` 是唯一配置/会话所有者，只加载一次并合并并发调用；`GameBootstrap` 在配置成功前不创建世界/不推进时钟，`ConfigStatusView` 显示加载或可读错误并可安全重试；成功后才装配场景/HUD，`ClockDebugView` 显示内容版本/商品数量。场景切换复用注册表/会话/导航，不重新加载配置；不支持运行中热重载。`GameSession.createNew` 与 `WorldNavigation` 的新游戏参数必须由校验后的 balance/位置显式提供，不再保留独立默认参数；旧会话快照 v1 仍按快照自描述配置恢复，运行中会话速度不被新配置静默改变。
- **扩展方式**：新增商品/类别/供应商/设备/等级/地图先扩展相应 JSON；新增集合类型需在 `ConfigTypes`/校验器/注册表中注册其校验器与必要性，而不是重写加载器。`GameConfigRegistry` 是业务模块查询配置的统一入口，不保存运行库存/现金/实际售价等 State；TASK-005 起才实现真实经营状态。

## 11. TASK-005 纯 TS 经营核心与 GameRuntime 接入

- **分层边界**：`domain/economy` 管整数分 Money/非负 Wallet/只追加 Ledger；`domain/inventory` 管 warehouse/shelf 的 `InventoryContainer` 与 `InventoryRecord`；`domain/shop` 管 SaleOrder、命令/结果/快照类型及 `ShopEconomy` 聚合。`application/economy` 七个用例（PurchaseStock、TransferStock、SetRetailPrice、ReserveSaleOrder、BeginServingOrder、CancelSaleOrder、CheckoutOrder）是业务入口并委托聚合；所有核心纯 TS，无 Cocos/平台/现实时间/持久化依赖。配置 `shops.json` 是静态定义，运行资金/库存/实际售价/订单/账本/幂等记录只存 `ShopEconomy`。
- **状态与提交**：聚合私有持有 wallet/ledger/containers(Map)/orders(Map)/retailPrices(Map)/transactions(Map)；查询返回冻结副本。修改型用例在克隆草稿上执行完整校验与修改，mutator 成功才一次性提交六个成员；任何 `EconomyError` 不留下部分变化。库存/钱包成本使用整数分和 BigInt 中间值防溢出；移动加权平均实际总成本按确定整分分摊（取尽结转全部剩余成本，余分留剩余库存）。仓库/货架转移成本随货、不产生账本/现金；采购支出与销售成本分别列示，不重复扣现金。
- **订单/幂等**：订单只允许 reserved→serving→completed 或 reserved/serving→cancelled；预留只锁定货架可用量与当时实际售价，checkout 才原子扣库存/释放预留/计成本/入钱包/写账本/置完成。稳定交易ID `purchase:<purchaseId>`/`sale:<orderId>`/`transfer:<transferId>` 在 transactions 保存规范参数指纹与稳定结果：同ID同参数幂等返回，不同参数 `IDEMPOTENCY_CONFLICT`；重复采购/转移/结算不重复修改状态。售价只写门店 Map，不修改冻结 ItemDefinition；默认参考售价、新订单用新价、已预留订单锁价。
- **快照**：`EconomySnapshot v1` 独立序列化门店等级/设备/钱包/实际价/仓库货架记录含成本预留/订单/账本/幂等记录；`ShopEconomy.restore(raw,config)` 严格校验引用、容量、预留订单一致、钱包账本一致、交易幂等/账本/完成订单一致等；与旧 `SessionSnapshot v1` 独立，未接文件/平台存储，TASK-012统一。
- **运行时与表现**：`GameRuntime.getOrLoad` 成功配置后 `ShopEconomy.createNew(config)` 并持有 `public readonly economy`，与 config/session/navigation 同实例跨场景复用，返回门店不重置。`GameBootstrap` 把 economy 绑定到 `ClockDebugView` 只读显示资金/总库存（`formatYuan` 仅在表现层）；本任务无采购/货架/收银 UI。微信最终构建编译通过，但平台交互/真机验证缺口不当作通过。
- **扩展约束**：新增商品/供应商供货/门店/容量/价格边界只改已验证 JSON；新增经营命令需在聚合内使用草稿提交、稳定交易ID（若涉及幂等）、账本与快照字段关系同步、补失败原子性/守恒/恢复测试。工资/租金/水电/损耗/历史日结/多店并发/员工自动经营属于后续任务。

## 12. TASK-006 经营交互表现层与跨平台适配

- **分层**：`presentation/shop/ShopUiController.ts` 是纯 TS 界面状态/视图控制器（不依赖 cc），持有弹窗种类、草稿、UI请求序列、试营业订单/小票/反馈；所有写操作只调用 TASK-005 应用用例，视图数值由唯一 `ShopEconomy` 与配置实时派生。`ShopView.ts` 是 Cocos 灰盒渲染/触摸转发，`ModalController.ts` 统一遮罩/面板/按钮/标题/常驻关闭，`OperatingSummaryView.ts`/`EconomyFeedback.ts`/`MoneyFormat.ts` 为纯展示工具。`GameBootstrap` 把地图交互 type 路由到采购/库存/货架/收银面板，统一 Escape/触摸关闭并清输入/帧累积；`ClockDebugView` 显示只读经营摘要/引导。
- **暂停与输入**：打开面板取得唯一 `shop-ui-modal` 令牌；关闭仅释放自身令牌，不破坏手动/后台暂停；session 暂停期间 update 不推进时钟/不移动并清输入。关闭收银台存在 reserved/serving 试营业订单时取消并释放预留，不确认收入；已完成小票保留。
- **试营业顾客边界**：临时需求规则仅在控制器（按配置顺序取首个可用货架商品，最多4件且不超可用），不写经济核心、不按商品名分支；订单ID/顾客ID独立；TASK-007 可替换顾客生成/排队/意愿，仍复用订单/预留/结算接口。
- **微信运行时注意**：经营核心禁止用 Map/Set 展开语法（微信 Babel 可能误转），用显式 forEach/Array.from；全屏触摸遮罩必须为按钮的非祖先兄弟节点；常驻关闭按钮避开右上系统胶囊。最终微信构建真实完整流程已验证 BigInt/采购/转移/结算/关闭；真机与紧凑 HUD 可读性留待制作者试玩反馈。未新增持久化格式，完整存档仍 TASK-012。
## 13. 2026-12-18 长期架构边界与 TASK-006A 展示层扩展

- **长期模块边界（PROPOSED，未实施）**：事件使用配置驱动的调度/条件/效果白名单解释器，不 eval；顾客意愿预留市场/天气/节日/人物偏好入口。未来领域各自显式可序列化状态与恢复契约，不把 Cocos 节点当业务状态。完整存档仍 TASK-012；长周期试玩前可先做最小统一存档检查点。真实顾客与收银计时界面未来不得沿用当前全局暂停导致时间/进度静止，需区分暂停策略。详见 docs/design/。
- **TASK-006A 已实现层**：`presentation/shop/StockStatus.ts` 集中库存视觉阈值（低库存比例25%）与通用整数滑条映射；`ShopUiController` 增加动态采购上限（余额/容量/其他草稿）、滑条数量编辑、补货最大值/一键补满、价格草稿/快捷价/±1分精调/确认、预估毛利毛利率、首笔销售标记；`ModalController.addSlider` 统一触摸滑条，MOVE仅改草稿并更新轨道，END/CANCEL后刷新；ShopView只渲染转发。经济核心金额/成本分摊/订单/幂等/日历/导航算法未改，仅正式 balance 配置改1000元/192。
- **兼容性**：滑条是 UI 预判，最终提交仍由原应用用例权威校验；价格草稿不改零售价/锁价订单；触摸阻止冒泡不触发摇杆，关闭释放唯一暂停令牌。历史3000/128由显式回归 fixture 保留，正式校验用新值。无新增持久化格式；长期示例不是当前 Schema。
## 14. TASK-007A 顾客模拟运行边界（进行中）

- `domain/customer/CustomerSimulation.ts` 纯 TS：仅依赖确定性随机接口和只读 `CustomerShopQuery`，不依赖 cc/Node/平台；持有配置校验、原型/权重抽样、逐绝对游戏分钟生成/状态迁移、意图与计划分离、整数分/基点 BigInt 价格阈值、独立 v1 快照。它不接入订单、钱包、库存写接口，不产生收入。
- `GameRuntime` 唯一持有 `CustomerSimulation`；只读适配器从 `ShopEconomy` 当前各货架的 `quantity/reservedQuantity` 和实际零售价生成报价，available=max(0,quantity-reservedQuantity)。随机委托 `GameSession` 现有 xorshift 状态，不复制随机状态；初始绝对分钟来自统一游戏时钟。
- `GameBootstrap` 在会话真实时钟推进后推进顾客到相同绝对游戏分钟；游戏暂停（手动/后台/经营弹窗/切场景）不调用推进，玩家在其他地图仍推进，未来真实收银计时另定暂停策略。
- 需求/价格接受倍率经 `CustomerDemandPolicy` 注入，默认中性10000Bps；TASK-007B起可替换地图表现和预约订单适配，007C再接收银/支付/耗时。禁止在007A把这些写进模拟或伪造收入。
- `CustomerDebugView` 默认折叠，C/触摸展开只读状态。新资源 `.meta` 由 Creator 3.8.8 导入生成。

## 15. TASK-008D 咨询生命周期与 TASK-012A 最小统一存档（2026-12-20）

- **咨询**：`CustomerConsultationService` 只管理绑定真实顾客的请求生命周期（pending/answered/expired，12 分钟耐心与 6 分钟回答加成由配置）；`CustomerStoreSimulation.applyConsultationHelp` 是唯一行为效果入口（延长 browseUntil/patienceDeadline），不改价格/需求/预算/订单。GameBootstrap 只在杂乱货店区域把 pending 暴露给玩家 `ConsultationControlView`；`EmployeeAutomation` 只在岗且 `consultation` 任务回答有效 live pending；二者共用 `answer/answerOldest`，不会重复回答。调试入口收进 `ClockDebugView` 的调试面板（`CustomerDebugView` 独立按钮隐藏），面板只读、可关闭。H5 已验证 pending 不再累积（0–1 对活跃 2–3）。
- **存档分层**：`application/save` 纯 TS：`GameSaveSnapshot v1` 组装各领域自身 export；`GameSaveSnapshotValidator` 做结构/跨域/时间对齐校验；`GameSaveService` 负责统一捕获、构建新 runtime 与恢复期顾客适配；`GameRuntime` 在全部通过后才替换 `current`；`CheckoutService/EmployeeAutomation` 扩展在途收银/员工状态与序号，恢复 `syncStation=false` 不取消员工收银。`SaveSlotStore` + `SaveStoragePort` 是唯一槽位/备份策略实现，`CocosSaveStorage` 是唯一 `sys.localStorage` 依赖；`application/save` 不 import cc/DOM。
- **UI 装配**：`GameBootstrap` 在配置加载后先显示 `SaveMenuView`（`SaveMenuView` 只是 `ModalController` 表现包装，不持有业务状态）再决定新游戏/恢复；`ShopUiController` 通过 `getUiSequences/restoreUiSequences` 参加统一快照（4 个 UI 发号器），弹窗/草稿/反馈仍不持久化；手动保存经二次确认；自动保存周期为 60 游戏分钟（FINAL-03），经营操作/升级成功/初始化或场景切换完成后/离台关弹窗/后台或卸载前请求，1.8s 冷却合并；拒绝存档菜单、场景切换、玩家在途收银与试营业挂起订单，允许员工在途和玩家在台空闲（如升级成功后，快照带 `occupiedBy=player, active=null`）。恢复后按存档 region 加载场景并重建表现，不保留旧节点、输入或暂停令牌，不补算离线时间。
- **文档权威**：完整字段/错误码/校验契约见 [DATA_SCHEMA](DATA_SCHEMA.md) 的 TASK-008D、TASK-012A 两节；设计理由见 [DECISIONS ADR-026/027](DECISIONS.md)；任务结果与 H5 证据见 [TASK-008D](tasks/TASK-008D.md)、[TASK-012A](tasks/TASK-012A.md)。


## 16. FINAL-01~07 收尾：60 分钟周期、合并、升级/离岗/员工在途与合法 fixture（2026-12-20）

- **保存策略（FINAL-03）**：`GameBootstrap` 增加 `autoSaveRequested` + `autoSaveLastWallMs` 与 `AUTO_SAVE_PERIOD_MINUTES=60`、`AUTO_SAVE_COALESCE_MS=1800`。任何 `autoSaveIfSafe(true)` 只置队列并尝试 flush，`update` 每帧（含暂停分支首部）合并刷新；`lastAutoSaveMinute` 以最近一次成功保存为周期起点。`initializeScene` 末尾调用一次（新游戏/继续/场景切换完成后）；`ShopView.onChanged` 在成功操作后调用；`handleAppHide`、`handleBeforeUnload`、`closeShopModal` 也请求。玩家在台空闲（active=null）或员工在途可保存；玩家在途收银与试营业挂起订单拒绝；手动保存的“在台即阻止”不变。
- **升级与离岗**：升级操作在收银台弹窗内成功即触发 force 保存并捕获新等级/设备/钱包/时间（`occupiedBy=player, active=null`），恢复后 `openCheckout` 可重新打开；Escape/关闭离开岗位后 `closeShopModal` 触发保存并清除 occupiedBy。60 分钟周期、1.8s 合并与升级/离岗均以 H5 计时和快照时间戳实测。
- **D07 禁用**：`ModalButtonSpec/ModalSliderSpec` 新增可选 `disabled=true`，`ModalController` 以禁用配色渲染且不绑定触摸；`ShopView` 在 `maxRestockQuantity=0` 时禁用数量/滑条/一键补满/输入数量/补货上架；`ShopUiController.openRestockQuantityEditor` 同步拒绝；只做禁用不重构。
- **FINAL-06 fixture**：`tests/fixtures/save/v02-alpha-save.json` 是生产 runtime 导出的合法 V0.2 快照（时点579、员工在途、销售1、咨询3过期、UI序号1/10），`V02AlphaSaveFixture.test.ts` 验证 validate + `GameRuntime.restoreFromSave` 往返。未来迁移以它为基线；本轮仍不实现迁移。
- **证据**：[TASK-FINAL-008D-012A](tasks/TASK-FINAL-008D-012A.md)、`docs/evidence/TASK-FINAL/`（11张，含升级前后/咨询点击/满货架禁用/最终干净入口）；最终 49 文件 250/250。

## 17. 2026-12-23 TASK-008E / 009A–D：像素美术接入、世界事件运行时、存档诊断与安全门禁（代码/自动化完成；H5 待主代理回填）

> 本节为 2026-12-23 用户授权批次的实际落地结构；状态：代码/自动化完成，H5 最终实测、Codex 反馈与人工验收待主代理回填（见 [docs/evidence/TASK-009/README.md](evidence/TASK-009/README.md)）。本批未改动引擎/构建/依赖/既有经济与顾客核心结算规则；原有 250 项测试保留。

### 17.1 新增分层与文件

| 层 | 新增/修改 | 职责与依赖边界 |
|---|---|---|
| domain（纯 TS） | `domain/events/WorldEventTypes.ts`、`WorldEventValidator.ts`、`WorldEventSnapshotValidator.ts` | 事件包/事件/触发/条件/效果/运行态快照类型与严格校验；只读 `WorldEventValidationContext`（由配置转出）；不 import `cc`/DOM/Node，不读现实时间/随机 |
| application（纯 TS） | `application/events/WorldEventRuntime.ts`、`EventAwareCustomerDemandPolicy.ts`、`WorldEventBootstrap.ts`、`DefaultWorldEventPack.ts` | 逐分钟调度、效果查询、快照导出/恢复；事件→顾客策略适配；组合根辅助（条件读取器/新建/恢复/内置包）；随机只经注入的 `nextUint32`（来自 `GameSession`） |
| application（纯 TS） | `application/save/SaveDiagnostics.ts`、`SaveSafetyPolicy.ts` | 保存 7 阶段诊断/尝试记录/格式化；`evaluateSaveSafety(ctx,"manual"\|"auto")` 纯函数与原因码；不依赖 UI/存储 |
| application（纯 TS） | `application/save/GameSaveSnapshot.ts`、`GameSaveSnapshotValidator.ts`、`GameSaveService.ts`、`application/save/ConfigFingerprint.ts`（未改指纹覆盖） | 统一存档 **schemaVersion 2** 根新增 `worldEvents`；v1→v2 内存加法升级；`worldEvents` 严格校验、与 `session` 分钟对齐、恢复重建 `WorldEventRuntime` 并 round-trip 校验；`configFingerprint` 仍只覆盖 `configs/*` 注册表，不含事件包 |
| infrastructure | `infrastructure/events/CocosWorldEventPackSource.ts`；`infrastructure/storage/SaveSlotStore.ts`（扩展诊断） | `resources.load("events/world_events", JsonAsset)` → `unknown`（失败 warn + `undefined`）；`SaveSlotStore.save` 按阶段标注 `SaveSlotError.stage/originalErrorCode/rollbackFailure`，保留原 `code/message` 与备份/回滚顺序 |
| presentation | `presentation/art/PixelArtLibrary.ts`、`presentation/events/WorldEventBannerView.ts`；改造 `WorldView`、`CustomerWorldView`、`EmployeeWorldView`、`ClockDebugView`、`ModalController`、`SaveMenuView`、`ShopView` | 像素资源加载/切帧/Nearest/缺图回退；HUD 活动事件横幅；场景/玩家/顾客/员工像素化；HUD/弹窗/标题存档菜单皮肤；经营弹窗头部「存档」按钮；全部只读业务状态，不写存档 |
| bootstrap | `bootstrap/GameRuntime.ts`、`bootstrap/GameBootstrap.ts` | 持有 `worldEvents`；把 `EventAwareCustomerDemandPolicy` 注入 `CustomerStoreSimulation`；把 supplier 可用性 provider 注入 `ShopUiController`；每帧先事件后顾客；启动加载/回退/存档菜单叠加/诊断记录/自动保存统一走安全门禁 |
| 独立工具 | `tools/event-studio/`（index.html/styles.css/schema.js/app.js/tests/README） | Event Studio：与游戏运行时**不共享代码、不读写游戏存档/资源**；共享 JSON 契约与三示例；由人工导出/落盘并重新导入 Creator |
| 资源 | `assets/resources/art/{environment,characters,ui,icons,shop}/*`（36 PNG + `.meta`）；`assets/resources/events/world_events.json`（+ `.meta`） | 原创像素资源（`art-source/pixel-v1/` 生成，主代理补全老街）；事件内容包（不进 `configs/manifest.json` 的 collections，不进 `configFingerprint`） |
| 测试 | `tests/unit/events/`、`tests/integration/events/`、`tests/unit/save/SaveDiagnostics|SaveSafetyPolicy|SaveSlotStoreDiagnostics`、`tests/integration/save/UnifiedSavePlayerIdleCheckout`、`tests/unit/customer/EventSpawnHooks`、`tests/unit/shop/SupplierAvailabilityEvent` | 新增 55 项 + `GameSaveSnapshotValidator` +1 + `V02AlphaSaveFixture` 更新；全量 57 文件 306/306（主代理 2026-12-23 实测） |

### 17.2 存档 v2 数据流与安全门禁

```text
[ShopView.onChanged / 60min 周期 / initializeScene / closeShopModal / hide / beforeunload]
   → GameBootstrap.autoSaveIfSafe(force) ──(统一)──▶ evaluateSaveSafety(ctx,"auto")
   [存档菜单「立即保存 / 确认覆盖」] ─────────────▶ evaluateSaveSafety(ctx,"manual")
        │ blocked → blockedSaveAttempt(stage=safety_guard, 原因码) → "未保存 [safety_guard] …"（不写盘）
        ▼ allowed
   snapshot = runtime.exportSaveSnapshot({savedAt, uiSequences})             // 失败 → snapshot_capture
        ▼
   SaveSlotStore.save(snapshot)                                              // 新快照校验→序列化→读/验旧主档→旧有效才备份→写主档→失败回滚
        ├─ validateGameSaveSnapshot(snapshot, config)                       // 失败 → snapshot_validation（保留原校验码）
        ├─ JSON.stringify                                                   // 失败 → serialization (SAVE_SERIALIZATION_FAILED)
        ├─ read/validate old main → write backup (仅旧主档有效)            // 失败 → storage_backup (SAVE_STORAGE_READ_FAILED / SAVE_WRITE_FAILED + originalErrorCode)
        ├─ write main                                                       // 失败 → storage_main；尝试回滚旧主档；回滚失败附 rollbackFailure(stage=rollback)
        ▼ success
   savedSaveAttempt(stage=storage_main, code=SAVE_OK, backupUpdated) → GameBootstrap.lastSaveDiagnostic / getLastSaveDiagnostic()
```

- **门禁真值来源**：`GameBootstrap.buildSaveSafetyContext()` 读取 `sceneTransitionPending`、`shopUi.isOpen()`、`shopUi.getPendingOrderId()`、`checkoutService.getOperatorId()`、`checkoutService.getActive()!=null`、`saveMenuView.isOpen()`；手动/自动/菜单提示共用同一策略与优先级（`SCENE_TRANSITION_PENDING > TRIAL_ORDER_PENDING > PLAYER_CHECKOUT_ACTIVE > CHECKOUT_OPERATOR_UNKNOWN > SAVE_MENU_OPEN(auto)`）。`shopModalOpen` 仅影响提示不阻止。
- **暂停令牌**：存档菜单用独立 `save-menu` 令牌，可与 `shop-ui-modal` 并存；关闭只释放自身；快照不保存任何令牌/草稿/UI 阶段。
- **覆盖确认**：已有有效主档时先进入确认态；过期/重复确认不直接落盘（代码路径；H5 实点待回填）。
- **v1→v2 加法升级**：`schemaVersion=1` 且仅 v1 根字段 → 校验时在内存补空 `worldEvents`（`lastProcessedMinute=session 当前分钟`；无活动/历史/冷却/occurrence），不重放/不重抽/不改写旧 section；原始 `v02-alpha-save.json` 保持 v1。旧 Alpha 与其它版本、v2 缺 `worldEvents`、内容/指纹不符明确拒绝。
- 详见 [TASK-008E](tasks/TASK-008E.md)、[DATA_SCHEMA](DATA_SCHEMA.md) 末节、[DECISIONS](DECISIONS.md) ADR-029/033。

### 17.3 事件数据流与调度

```text
Event Studio（独立静态页，人工导出） ──人工落盘──▶ assets/resources/events/world_events.json
   ──Creator 导入/重启预览──▶ loadCocosWorldEventPack()（失败→undefined→内置 DefaultWorldEventPack）
   ──validateWorldEventPack(pack, contextFromConfig)──▶ WorldEventRuntime
        hooks: { calendar: balance.calendar, conditions: ShopEconomy 只读, random: session.nextRandomUint32 }
        advanceTo(absMinute) 逐分钟：expireCooldowns → expireActiveEvents → triggerScheduledEvents → triggerRandomEvents
        ├─ EventAwareCustomerDemandPolicy → CustomerDemandPolicy 扩展钩子 → CustomerStoreSimulation（旧 CustomerSimulation 同样读取）
        ├─ isSupplierAvailable(supplierId) → ShopUiController.openPurchase / submitPurchase
        ├─ getActiveEventViews() → WorldEventBannerView
        └─ exportSnapshot() → GameSaveSnapshot v2.worldEvents → SaveSlotStore；restoreFromSave → restoreWorldEventRuntime（同一事件包）
```

- `GameBootstrap.update` 顺序：`session.advanceRealTime` → `worldEvents.advanceTo(absMinute)` → `customerSimulation.advanceTo` → `consultationService` → `employeeAutomation` → `checkoutService` → `operatingFinance`；要保存时统一分钟已对齐（`worldEvents.lastProcessedMinute` 参与跨域校验）。
- 内容包与静态配置解耦：`world_events.json` 不进 `assets/resources/configs/manifest.json`、不进 `configFingerprint`；事件增删不使旧档因指纹失效；事件运行态由快照承载（未知 eventId 保留记录不执行效果）。
- 详见 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md)、[TASK-009C](tasks/TASK-009C.md)。

### 17.4 顾客策略钩子（真实读取）

- `domain/customer/CustomerSimulation.ts` 的 `CustomerDemandPolicy` 新增**可选**钩子：`categoryDemandMultiplierBps?(shopId, categoryId)`、`spawnProbabilityMultiplierBps?(shopId)`、`archetypeSpawnWeightMultiplierBps?(shopId, archetypeId)`；缺省 10000（中性）。`assess` 仍返回 `demandMultiplierBps` / `priceAcceptanceMultiplierBps`。
- `CustomerStoreSimulation`（正式）与旧 `CustomerSimulation`：
  - `decide`：类别权重 = `preferredCategoryWeights[cat] × max(0, categoryDemandMultiplierBps)`；类别内商品权重 = `preferredCategoryWeights[chosenCategory] × max(1, assess(item).demandMultiplierBps)`；`accepts` 用 `floor(referencePrice × toleranceBps × priceAcceptanceMultiplierBps / 1e8)` 作上限。
  - `maybeSpawn`：`spawnProbabilityMultiplierBps` 乘入 `spawnRules.spawnProbabilityBps`（clamp 0..10000；≤0 不生成且不消耗随机）；`archetypeSpawnWeightMultiplierBps` 乘入各原型 `spawnWeight`；均只读策略，不写顾客/经济状态。
- `EventAwareCustomerDemandPolicy` 是唯一事件适配器：把 `WorldEventRuntime` 的 `getCategoryDemandMultiplierBps / getItemDemandMultiplierBps / getCategoryPriceAcceptanceMultiplierBps / getSpawnProbabilityMultiplierBps / getArchetypeSpawnWeightMultiplierBps` 映射为上述钩子；无缓存，到期/读档后自动反映；`neutralEventAwarePolicy()` 提供全中性实现。
- 未做：父分类聚合、商品→类别汇总、员工自动采购事件联动（见设计文档“已知限制”）。

### 17.5 供应商停供钩子

- `ShopUiController` 构造末参新增可选 `isSupplierAvailable: (supplierId) => boolean`（默认 `null` = 总是可用，保持旧测试/旧调用兼容）；`GameBootstrap` 注入 `(supplierId) => runtime.worldEvents.isSupplierAvailable(supplierId)`。
- `openPurchase(supplierId)`：校验供应商配置后若不可用 → 返回 `false`、`feedback` 为 error（“当前世界事件影响：该供应商暂停供货…”），不打开弹窗、不改状态。
- `submitPurchase()`：在调用 `PurchaseStock` 前**重新读取**；不可用 → 返回 `false`、error 反馈、不调经济用例（资金/库存/订单不变）；事件恢复后同一弹窗可成功提交。
- 语义：任一活动事件 `supplier_availability(targetId=supplierId, value=0)` → 不可用；`value=1` 不覆盖其它 0；只作用于采购入口，不取消已有订单/不改库存。

### 17.6 像素美术资源加载与表现层边界

- `PixelArtLibrary` 是表现层唯一资源注册表：`ensureLoaded()` 预加载 36 张（场景 3、角色表 6、头像 6、UI 7、图标 13、商品图集 1）为 `SpriteFrame`，逐项失败仅 warn/null；角色表按 8 列×2 行切 48×72 帧（列顺序 `down,down_left,left,up_left,up,up_right,right,down_right`；行 `0 idle / 1 walk`）；帧尽力设 Nearest/Clamp/无 mipmap。
- `GameBootstrap.loadAndInitialize` 先读 manifest 唤醒 resources bundle，再并行 `PixelArtLibrary.ensureLoaded()` 与 `loadCocosWorldEventPack()`；两者任一失败不阻断核心玩法；`GameRuntime` 创建后场景初始化把 `PixelArtLibrary.getCurrent()` 传给表现层；切场景复用同一 library。
- 消费点：`WorldView`（场景 1:1 底图 + 玩家 8 方向 idle/walk 行切换；缺图逐项回退旧 `MapGraphics`/黄色圆点）、`CustomerWorldView`（按 `archetypeId` 取角色表 + 位移方向列；末位回退彩色圆点）、`EmployeeWorldView`（正面 idle 帧；回退圆点）、`WorldEventBannerView`（事件图标 + 名称 + 剩余时间，最多 3 条 +N；无图仅文字）、`ClockDebugView`（`hud_bg` + `icon_clock`/`icon_money`；缺图回退旧底板）、`ModalController`（`panel_bg` 9-slice，运行时 inset 28；缺图回退旧底板；按钮仍 Graphics）、`SaveMenuView`（标题/开始状态且视口 ≥920×480 用 `title_bg` 全屏背景 + 右侧品牌字；游戏内存档不显标题背景；缺图/小视口回退旧布局）。
- 已加载但暂未消费：`button_*` 4、其余 8 个图标、6 头像、`shop/products.png`（详见 [TASK-009D](tasks/TASK-009D.md) §6）。
- 表现层依赖 Cocos，无独立单测；视觉/回退由 H5 实图验证（待主代理回填）；`domain`/`application` 的纯 TS 边界由 `tests/unit/architecture/coreIndependence.test.ts` 自动遍历继续约束（含新增 events/save 文件）。

### 17.7 工具与文档

- `tools/event-studio/` 是独立静态 H5 工具（原生 HTML/CSS/JS、无依赖/无构建/无 `eval`/无外网；Node 56 项 schema 测试 + 无头 Chrome 27 项冒烟；3 张截图）。与运行时共享 JSON 契约但**不共享代码**；两套校验的边界差异见 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md) §12 与 [TASK-009B](tasks/TASK-009B.md) §8（如条件 >8 条、条件值上限——运行时为最终关卡）。
- 美术规范/资源清单：[ART-STYLE-GUIDE](art/ART-STYLE-GUIDE.md)（美术子代理维护）、`art-source/pixel-v1/manifest.json`（36 PNG、258 项校验 0 失败）。
- 文档地图：任务记录 `docs/tasks/TASK-008E.md`、`TASK-009A.md`–`TASK-009D.md`；共享事件设计 `docs/events/EVENT-SYSTEM-DESIGN.md`；证据索引 `docs/evidence/TASK-009/README.md`；契约增补见 [DATA_SCHEMA](DATA_SCHEMA.md) 末节；决策见 [DECISIONS](DECISIONS.md) ADR-029~033。
- **未验证/待回填**：H5 最终实测截图与根因结论、Codex 架构师反馈、微信小游戏/真机、素材缺图回退实测、`validate:content` 结果；`docs/evidence/TASK-009/` 当前仅有 3 张 Event Studio 截图。本文档不宣称最终验收通过。
