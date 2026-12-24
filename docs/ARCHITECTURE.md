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

- `PixelArtLibrary` 是表现层唯一资源注册表：`ensureLoaded()` 预加载 36 张（场景 3、角色表 6、头像 6、UI 7、图标 13、商品图集 1）为 `SpriteFrame`，逐项失败仅 warn/null；角色表按 8 列×2 行切 48×72 帧（2026-12-23 当时；2026-12-24 起改为按实际图集布局切 8×5 动画帧，见 §18.1），列顺序 `down,down_left,left,up_left,up,up_right,right,down_right`；帧尽力设 Nearest/Clamp/无 mipmap。
- `GameBootstrap.loadAndInitialize` 先读 manifest 唤醒 resources bundle，再并行 `PixelArtLibrary.ensureLoaded()` 与 `loadCocosWorldEventPack()`；两者任一失败不阻断核心玩法；`GameRuntime` 创建后场景初始化把 `PixelArtLibrary.getCurrent()` 传给表现层；切场景复用同一 library。
- 消费点：`WorldView`（场景 1:1 底图 + 玩家 8 方向 idle/walk 行切换；缺图逐项回退旧 `MapGraphics`/黄色圆点）、`CustomerWorldView`（按 `archetypeId` 取角色表 + 位移方向列；末位回退彩色圆点）、`EmployeeWorldView`（正面 idle 帧；回退圆点）、`WorldEventBannerView`（事件图标 + 名称 + 剩余时间，最多 3 条 +N；无图仅文字）、`ClockDebugView`（`hud_bg` + `icon_clock`/`icon_money`；缺图回退旧底板）、`ModalController`（`panel_bg` 9-slice，运行时 inset 28；缺图回退旧底板；按钮仍 Graphics）、`SaveMenuView`（标题/开始状态且视口 ≥920×480 用 `title_bg` 全屏背景 + 右侧品牌字；游戏内存档不显标题背景；缺图/小视口回退旧布局）。
- 已加载但暂未消费（2026-12-23 状态；**`shop/products.png` 已由 TASK-009F 于 2026-12-24 接入采购/货架/库存 UI**，角色表升级 8×5 与季节素材见 §18；按钮 4 贴图、其余 8 个非事件图标、6 头像仍未消费）：`button_*` 4、其余 8 个图标、6 头像、`shop/products.png`（详见 [TASK-009D](tasks/TASK-009D.md) §6 与 [TASK-009F](tasks/TASK-009F.md)）。
- 表现层依赖 Cocos，无独立单测；视觉/回退由 H5 实图验证（待主代理回填）；`domain`/`application` 的纯 TS 边界由 `tests/unit/architecture/coreIndependence.test.ts` 自动遍历继续约束（含新增 events/save 文件）。

### 17.7 工具与文档

- `tools/event-studio/` 是独立静态 H5 工具（原生 HTML/CSS/JS、无依赖/无构建/无 `eval`/无外网；Node 56 项 schema 测试 + 无头 Chrome 27 项冒烟；3 张截图）。与运行时共享 JSON 契约但**不共享代码**；两套校验的边界差异见 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md) §12 与 [TASK-009B](tasks/TASK-009B.md) §8（如条件 >8 条、条件值上限——运行时为最终关卡）。
- 美术规范/资源清单：[ART-STYLE-GUIDE](art/ART-STYLE-GUIDE.md)（美术子代理维护）、`art-source/pixel-v1/manifest.json`（36 PNG、258 项校验 0 失败）。
- 文档地图：任务记录 `docs/tasks/TASK-008E.md`、`TASK-009A.md`–`TASK-009D.md`；共享事件设计 `docs/events/EVENT-SYSTEM-DESIGN.md`；证据索引 `docs/evidence/TASK-009/README.md`；契约增补见 [DATA_SCHEMA](DATA_SCHEMA.md) 末节；决策见 [DECISIONS](DECISIONS.md) ADR-029~033。
- **未验证/待回填**：H5 最终实测截图与根因结论、Codex 架构师反馈、微信小游戏/真机、素材缺图回退实测、`validate:content` 结果；`docs/evidence/TASK-009/` 当前仅有 3 张 Event Studio 截图。本文档不宣称最终验收通过。

## 18. 2026-12-24 TASK-009E / 009F / 010A / 010B / 010C / 009G：角色动画、表现层收尾、天气权威、四季视觉、经营联动与商店 UI 收尾

> 状态：009E / 009F / 010A / 010B / 010C / **009G** 代码与自动化已完成；**解锁后 H5 实测已补证**（009E 连续帧/GIF/顾客步态；009F/009G 图标与像素 UI；010A/B 六天气/四季/昼夜/85 日/冬季自动存档→刷新继续；009G 12 张 after + 真实点击）；**余项与人工最终验收待补，未 DONE、未 push**。任务记录：[TASK-009E](tasks/TASK-009E.md)、[TASK-009F](tasks/TASK-009F.md)、[TASK-010A](tasks/TASK-010A.md)、[TASK-010B](tasks/TASK-010B.md)、[TASK-010C](tasks/TASK-010C.md)、[TASK-009G](tasks/TASK-009G.md)、[Codex 评审 2026-12-24](reviews/CODEX-REVIEW-2026-12-24.md)；证据 `docs/evidence/TASK-009E|009F|010A|010B|010C|009G/`、改前 UI `docs/evidence/UI-PURCHASE-SHELF-2026-12-24/`。

### 18.1 角色动画子系统（TASK-009E，纯表现层）

**图集契约（线上 6 角色，替换 009A 的 8×2 静态双行图集）**

| 项 | 契约 |
|---|---|
| 单格 / 整表 | 48×72 / **384×360**；8 列 × 5 行；每角色 40 帧；RGBA 透明底、二值 alpha、Nearest |
| 列（左→右） | `down, down_left, left, up_left, up, up_right, right, down_right`（索引 0..7） |
| 行 | `row0` idle 自然站立；`row1` 左脚接触；`row2` 身体经过支撑脚过渡；`row3` 右脚接触；`row4` 反向过渡 |
| 节奏 | `8 FPS`，4 帧循环 = `0.5s`；`WalkCycle` 的 walkRows = `[1,2,3,4]` |
| 锚点 | 脚底基线 y=69，水平锚点 x=24；世界节点位置=脚底；sprite 子节点中心上移 `72/2-4`；所有帧脚底基线一致 |
| 反伪动画 | walk 四帧互异且与 idle 差异像素≥阈值（`CharacterAnimationSheets.test.ts`）；禁止上下浮动/旋转/交替站姿假装走路；旧 2 行 sheet 兼容但 `walkRows=[1]`（不伪造四帧） |
| 资产位置 | `assets/resources/art/characters/<role>/sheet.png`（路径不变；加载布局由 `PixelArtLibrary.getCharacterSheetLayout` 按实际图集尺寸推导行列） |

**素材生产（架构师生图 → 可复现管线）**：`art-source/pixel-v2/architect-candidates/` 保留架构师原图（未改）：`candidate-01/02/03.png`（player / employee / customer_student，1295×1214，8 列×5 行）、`combined-01/02.png`（resident / office_worker / frugal_resident 合并宽幅，2172×724；`combined-02` 带标题仅参考，不切帧）。`art-source/pixel-v2/build_animated_sheets.py`（Pillow+numpy，离线确定性）：alpha>128 阈值 + 逐格最大连通域去噪 → 自动检测列/行 → 上部 35% 质心水平锚点 + 最下不透明行归一到 y=69 → 最近邻统一缩放 → 48×72 输出、二值 alpha、四边透明裕量；产物为六张 sheet + 3× 预览 + `manifest.json`（候选/产物 SHA-256、修复说明、`repairs`）。**已知取舍**：合并宽幅每组实际仅 7 列（缺 `up_right` 背向偏右），三套合并角色 `up_right`（列 5）由 `up_left` 背向列水平镜像重建（四帧互异；背向时包/箱被身体遮挡，不出现物品换手）；manifest 公开记录 `combinedRoles` 修复；如架构师/用户不接受可补发完整 8 列，管线不变。旧 pixel-v1 2 行素材可由 `art-source/pixel-v1/generate_art.py` 复现，但检测到线上 384×360 动画图集时默认拒绝覆盖，仅 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1` 才重建旧版。

**表现层模块（`assets/scripts/presentation/animation/`，纯 TS、不 import cc）**

| 文件 | 职责与不变量 |
|---|---|
| `WalkCycle.ts` | 常量 `CHARACTER_ANIMATION_FPS=8`、`CHARACTER_WALK_FRAME_COUNT=4`、`CHARACTER_ANIMATION_ROW_COUNT=5`、`CHARACTER_IDLE_ROW=0`；`resolveWalkCycle(totalRows, phaseOffsetSeconds)`：≥5 行→`walkRows=[1,2,3,4]`；2–4 行 legacy→单/少 walk 行不伪造；1 行只有 idle；`resolveWalkPose(spec, walkingElapsedSeconds)` 相位 `((elapsed+offset) % duration)` → 行/帧索引 |
| `CharacterSpriteRegistry.ts` | 6 角色描述（8×5、48×72、384×360）；`characterPhaseOffsetSeconds(customerId,totalRows)`：FNV-1a 32 稳定哈希 → `[0,0.5)` 秒偏移（**非游戏 RNG**、重载一致）；玩家/员工偏移 0；`resolveCharacterWalkCycle(key,totalRows?,customerId?)` |
| `CharacterAnimationController.ts` | `update(column, moved, dt, displacementPx)`：**只认实际位移**（`moved`），不读按键；`moved=false` / `dt≤0` / `dt` 非法 / 位移 `>120px`（传送）→ 立即复位 idle `row0` 并清相位；单帧 `dt` 钳制 `0.1s`；移动中仅换列（转向）**保留相位**；不读时钟/随机/存档 |
| `CustomerVisualGlide.ts` | 纯数学：常量 `RESPONSE_PER_SECOND=6`、`SNAP_DISTANCE=140`、`MOVE_EPSILON=0.02`、`MAX_STEP=0.1s`；`stepTo(targetX,targetY,dt)` 以 `alpha=1-exp(-6·min(dt,0.1))` 追随最新逻辑点并返回可见位移；`dt≤0` 冻结；`>140px` 直接吸附（`snapped`）；不读时钟/随机/不写模拟 |

**接入与数据流**：

```text
逻辑位置（WorldNavigation / CustomerStoreSimulation，权威、可存档）
   └─（顾客）每游戏分钟离散跳 64px ──▶ CustomerVisualGlide（表现层可见位置缓动，6/s）
        └─ 可见位移 dx/dy/distance ──▶ CharacterAnimationController.update(column, moved, dt, displacement)
             └─（列, 行）──▶ PixelArtLibrary.getCharacterCell(role, col, row) ──▶ Sprite.SpriteFrame
```

- `WorldView.updatePlayer(position, facing, deltaSeconds)`：用本帧实际位移 `hypot(dx,dy)` 驱动控制器，列由 `facingColumn(facing)` 给出；每帧只在 `col:row` 变化时切 `SpriteFrame`；停步/撞墙（导航 `movedDistance=0`）/传送 → 正确朝向 idle；玩家无相位偏移。`PixelArtLibrary.getCharacterCell` 按实际行列钳制/缓存，`WalkCycle` 由布局行数决定步态行集合。
- `CustomerWorldView.sync(deltaSeconds)`：读取逻辑位置/状态；`glide.stepTo` → 节点/名牌位置；`moved = visibleDistance > 0.02`；列优先取本帧逻辑位移方向（对角/转向精确）、仅剩余缓动时取可见位移方向、否则保持上列；每顾客独立 `CharacterAnimationController`（相位由 id 哈希）；`step.snapped` 时按传送处理 → idle；离店/到达等无可见位移状态即 idle；节点/名牌/glide/控制器/pose 缓存随顾客移除统一清理。
- `EmployeeWorldView.sync(display, deltaSeconds)`：复用 `CharacterAnimationController`，但不传逻辑位移（永远 idle `row0`），不伪造行走；`onDuty=false` 隐藏节点与名牌。
- `GameBootstrap.update`：**非暂停帧**才调用 `customerWorldView.sync(deltaTime)`、`employeeWorldView.sync(state, deltaTime)` 与玩家 `updateMovement(deltaTime)`；**暂停分支**清输入、`playerController.updateMovement(0)`（玩家回正确朝向 idle）、不调用顾客/员工 sync（停在最后步态帧）、`refreshWorldEnvironment(0)` 冻结环境漂移；恢复丢弃首帧/余量清零，不补算后台时间。暂停令牌/弹窗/切场景不进入动画控制器。
- **边界/不变量**：动画/glide/相位是表现层临时状态，**不写入 `GameSaveSnapshot`、不参与 `configFingerprint`/事件/天气快照**；不消费 `Math.random`、`GameSession.random`、事件/天气 RNG；不改导航、碰撞、订单、经济、顾客状态机；不新增 `cc` 引用到核心（`coreIndependence` 仍全量遍历 `domain`/`application`）。
- 自动：`WalkCycle.test.ts`(4)、`CharacterAnimationController.test.ts`(4)、`CustomerVisualGlide.test.ts`(4)（12 项动画单测）+ `CharacterAnimationSheets.test.ts`(3)（六套 384×360、40 格非空/二值 alpha/脚底 y=69/四角透明/每向 5 帧互异阈值）共 15 项；009E 合并时 62 文件 325/325。
- 限制：合并三套 `up_right` 为镜像；固定 8 FPS 不随移速自适应（玩家默认移速 192 世界单位/秒，0.5s 周期步幅约 96px 的表现近似；顾客逻辑 64px/游戏分钟、可见速度由缓动决定）；无脚步声/骨骼；员工不移动；H5 连续帧已补证（19:30 解锁后 303 帧/5.088s 录屏→76 帧 GIF：玩家四步态/转向/停步 + 顾客自主步态/独立相位，见 §18.6）；仍余微信真机/性能与 `up_right` 镜像取舍待架构师/用户确认。

### 18.2 TASK-009F 表现层收尾：商品图标、像素控件与世界层排序

- **商品图标（新增 2 个纯 TS + 4 个接入点）**：
  - `presentation/art/ProductIconRegistry.ts`：唯一数据源 `art-source/pixel-v1/manifest.json → products`；`PRODUCT_ICON_ATLAS`（`art/shop/products`，128×64，4×2，32×32/格）；`PRODUCT_ICON_EXACT_ITEM_IDS` 8 个专属格（water/spicy_snack/instant_noodle/potato_chips/biscuit/gel_pen/exercise_book/boxed_milk）；`PRODUCT_ICON_REUSED_ITEMS`：`item_eraser→cell 6`（作业本）、`item_chewing_gum→cell 4`（饼干），`exact:false`；`getProductIconCell/getProductIconCellRect/listProductIconCells`（未知/原型污染键 → null）。
  - `ProductIconLayout.ts`：纯布局；`PRODUCT_ICON_SIZE=32`、`INSET=6`、`GAP=8`、`BUTTON_MIN_WIDTH=420`、`BUTTON_MIN_HEIGHT=32`（不满足则回退旧纯文字布局）；`INVENTORY_ICON_LEFT_PADDING=12`、`GAP=10`、`NAME_WIDTH=230`。
  - `PixelArtLibrary.getProductIcon(itemId)`：从原图 texture 精确切 32×32（共用 `sliceCell` + `applyNearestFilter`，绕开自动 trim 的 rect）、按格缓存、失败/缺图/未知→null 不抛错。
  - 接入：`ModalController`（`ModalButtonSpec.productItemId`，仅真实取到 `SpriteFrame` 且 `layoutProductIconButton(...).showIcon` 时创建 `ButtonProductIcon` 并移动/缩窄 Label；`addProductIcon(name,itemId,x,y,size=32)` 供库存行）；`ShopView` 在**采购列表行**、**货架补货/定价列表行**传 `productItemId`，**库存两列 10 行**用 `addProductIcon` + 名称右移；`ShopUiController` 经营逻辑零改动；缺图集/窄矮回退纯文字，无 emoji/文字假图标。
- **像素风输入控件（新增 2 个文件 + 重写 2 个组件）**：
  - `presentation/input/PixelControlArt.ts`（纯 TS）：`CONTROL_PIXEL_STEP=4`；`pixelCircleRects`/`pixelAnnulusRects`/`pixelChamferedRectRects` 4px 硬边阶梯基元；`PIXEL_CONTROL_COLORS`（暖木 #B57F4F/#CF9A64/#754D31、暖金 #EFBF60/#FAD986/#FFEFB5/#A97A36、深墨 #263638、奶油 #FFF9EC）；`buildJoystickBaseLayers`（10 层）、`buildJoystickKnobLayers`（8 层）、`buildInteractButtonLayers`（10 层）；`joystickVectorFromTouch` 与旧触摸向量运算一致。
  - `presentation/input/PixelControlPainter.ts`：`paintPixelControlLayers(graphics,layers)` 只 `clear + fillColor + rect + fill` 逐层绘制（无 circle/roundRect/stroke/抗锯齿）。
  - `VirtualJoystick.ts` / `VirtualInteractButton.ts`：改用分层绘制；**几何/事件/API 不变**：摇杆触摸 190×190、半径 68、旋钮 56、行程 68；交互按钮触摸 190×76；Label 170×50、28px/34 行高“交互 E”、奶油字 + 2px 深墨描边；`bind/reset/触摸事件/queueInteract/onDestroy 归零` 保持；位置仍由 `ClockDebugView` 原坐标摆放。
- **世界层排序（`presentation/world/WorldDepthOrder.ts` + 3 view 接线）**：
  - 纯 TS：`classifyWorldNodeName`（背景 `PixelSceneBackground`/`MapGraphics`；装饰 `SeasonDecorationLayer` 亦归 background；角色 `Player`/`Employee`/`Customer_*`；标签 `*_label`、`PlayerLabel`、`EmployeeLabel`、`CustomerLabel_*`；其它）；`compareWorldDepth`：层序 `background(0) < character(1) < label(2) < other(3)`，character 层内 **y 降序（高 y 先画、位于后方）**，其余层/同 y 按原顺序稳定；NaN y 归 0；`buildWorldDepthOrder` 不改入参；`applyWorldDepthOrder(children)` 仅当下标不同才 `setSiblingIndex`、幂等。
  - 接线：`WorldView` 把 `PlayerLabel` 提升为 root 标签层子节点（位置随玩家落点 + 偏移）；`CustomerWorldView` 将顾客名牌改为 root 的 `CustomerLabel_<id>`（位置 = 可见脚底 `(x, y-24)`，随节点销毁）；`EmployeeWorldView` 名牌改为 root 的 `EmployeeLabel`（`(755,210-25)`，`onDuty=false` 隐藏）；三者构造/同步后调用 `applyWorldDepthOrder`。最终顺序（后→前）：`背景 → 季节装饰层 → 角色（y 降序）→ 全部标签 → 其它`；`WorldView.root` 仍为 Canvas 子节点 index 0，Title/HUD 在最上层；未改 `ClockDebugView`/`GameBootstrap` 布局。
  - **限制（如实）**：场景底图是单张烘焙 PNG，无建筑/柜台前景遮挡层；角色走到货架/柜台后方**不会**被建筑遮挡；标签永远置顶（角色经过长标签下方会被文字短暂盖住；可读性优先）。
- 自动：6 个测试文件 46 项（`ProductIconRegistry` 6、`ProductIconLayout` 7、`WorldDepthOrder` 6、`PixelControlArt` 9、`ProductIconAtlas` 6、`Task009FArtWiring` 12）；另 `CharacterAnimationSheets` 3 项保持。HUD 只读复核结论：现有字号 22/27/20/18 等 + 1px 深墨描边 + 深青 `hud_bg` 未发现必须修改项，**未改 HUD**；H5 小屏/刘海/胶囊目视仍待补。H5 已补证：库存 10 商品真实 32×32 图标无重叠（`h5/02-inventory-product-icons.png`）、新游戏实图显示像素摇杆/“交互 E”键帽并与 009E/010B 共存（`TASK-010B/h5/01-spring-morning-game.png`）、采购/货架图标经 009G after 复验；仍余触控拖拽摇杆、窄屏按钮回退、层序实机目检、HUD 小屏；`docs/evidence/TASK-009F/` 3 张离线预览仍标非 H5。

### 18.3 TASK-010A 世界天气系统（唯一天气权威 + 独立随机流 + 精确预报 + 合法影响 + 存档 v3）

**分层与文件**

| 层 | 文件 | 职责 |
|---|---|---|
| domain（纯 TS） | `domain/weather/WeatherTypes.ts` | 6 种 `WEATHER_KINDS`（`sunny/cloudy/light_rain/heavy_rain/high_heat/snow`）、规则/窗口/影响/运行态快照/只读视图类型；常量（规则/快照 schemaVersion 1；`WEATHER_MINUTES_PER_DAY=1440`；自然时长硬上限 10080；影响时长上限 43200、最多 64、priority 0..1_000_000；forecast horizon 60..10080、maxEntries 硬上限 200） |
| domain | `WeatherRulesValidator.ts`、`WeatherSeason.ts`、`WeatherRandom.ts`、`WeatherTimeline.ts`、`WeatherInfluence.ts`、`WeatherSnapshotValidator.ts` | 规则包精确键/范围/引用校验（`WeatherRulesValidationError`）；`createWeatherSeasonResolver(calendar)`（只读 28 日/季日历 → 季节）；`deriveWeatherSeed` + 独立 `XorShift32Random` 抽样；自然/生效窗口切分与精确预报纯函数；影响校验；快照严格校验 + 重算比对（`WEATHER_SNAPSHOT_INCONSISTENT` 等） |
| application（纯 TS） | `DefaultWeatherRules.ts`、`WeatherRuntime.ts`、`WeatherBootstrap.ts`、`WeatherInfluenceAdapter.ts` | 内置规则镜像（≡资源）；唯一天气权威：`advanceTo`/影响 apply/remove/bySource/getCurrentWeather/getForecast/export/restore；组合根；事件→影响投影适配器（`weather_event:<instanceId>:<index>`，按 `weather_event:` 前缀自管，幂等 sync；010A 未接事件 pack） |
| infrastructure | `infrastructure/weather/CocosWeatherRulesSource.ts` | `resources.load("weather/weather_rules", JsonAsset)` → `unknown`；失败有限重试后返回 `undefined`（回退内置镜像），非法规则 fail-fast |
| 资源 | `assets/resources/weather/weather_rules.json`（+手写 `.meta`） | 规则包：`schemaVersion:1`、`rulesVersion:"1.0.0"`、`rng {algorithm:"xorshift32-v1", defaultSeed:20261224}`、`forecast {horizonMinutes:2880, maxEntries:64}`、`kinds` 标签+时长范围、`seasons` 四季六 kind 整数权重（表见 DATA_SCHEMA）；**不进 `configs/manifest.json`/`configFingerprint`** |
| 存档 | `application/save/GameSaveSnapshot.ts`、`GameSaveMigrations.ts`、`GameSaveSnapshotValidator.ts`、`GameSaveService.ts`、`SaveSlotStore.ts` | schema v3 新增 `weather`；`migrateGameSaveV1ToV2`/`migrateGameSaveV2ToV3`/`migrateGameSaveV1ToV3`；`weatherRulesRaw` 贯穿 validate/restore/SaveSlotStore；`$.weather.lastProcessedMinute` 与 session 分钟跨域对齐 |
| 运行时 | `GameRuntime.ts`、`GameBootstrap.ts` | `GameRuntime.weather` 同生命周期单例；`getWeatherSnapshot()/getCurrentWeather()/getWeatherForecast()` 只读查询；创建/恢复/切场景不重置；推进顺序 `worldEvents.advanceTo → weather.advanceTo → customerSimulation…`；暂停分支在其前 return。（010C 在该顺序中插入 `syncEventWeatherInfluences()` 对账，见 §18.5） |

**语义要点（完整契约见 DATA_SCHEMA 末节）**

- **权威**：季节只读 `GameSession.getDate()`/`balance.calendar`（不保存季节/年份/季进度）；天气状态只在 `WeatherRuntime`（`weather` section）；`current` 永远位于 `naturalWindow` 内，影响不覆写自然基线。
- **独立随机**：`WeatherRuntime` 自有 `XorShift32Random`（状态在 `weather.rng`），**绝不读取/消费/改写 `GameSession.random`**（仅 v2→v3 迁移只读旧 Session RNG 状态参与种子派生一次）。新游戏种子 `deriveWeatherSeed(defaultSeed, initialRandomSeed, startMinute)`；每个自然窗口固定两次 `nextUint32`（先 kind 后 duration）；窗口内不抽、到达/越过 `naturalWindow.endsAtMinute` 才生成下一窗口（`windowSequence+1`）；恢复不重抽，大步推进与逐分钟一致；回退拒绝（`WEATHER_RUNTIME_TIME_REWIND`）。
- **日历**：`seasonAt` 取窗口**开始分钟**所在季节；跨季窗口不重抽不截断；要求 `minutesPerDay===1440`。
- **影响与预报**：`WeatherInfluence {influenceId,sourceId,kind,startsAtMinute,endsAtMinute,priority}`（左闭右开、`endsAtMinute>startsAtMinute`、时长≤43200、未过期、priority 0..1_000_000、最多 64）。`applyInfluence` 先校验（非法/过期/冲突/上限不改状态），同 ID 同字段幂等 `unchanged`、不同字段 `WEATHER_INFLUENCE_CONFLICT`；多影响 priority 大者胜、同 priority `influenceId` 字典序小者胜、自然窗口兜底；到 `endsAtMinute` 推进时自动移除；`forecast` 为精确计划（从 `current.endsAtMinute` 起连续分段、`start<=now+horizon`、末段可越 horizon、`maxEntries` 截断、不受未来新增影响保证），恢复/校验时按 `(naturalWindow,rng,influences,rules,calendar)` 克隆 RNG 重算并逐字段比对（**不消费真实 RNG**）。
- **规则与兼容**：规则读取失败回退内置镜像（资源≡镜像由测试断言）；资源存在但非法 → fail-fast；**天气快照的 forecast/自然窗口与当前规则强绑定**：修改 `weather_rules.json` 的权重/时长/horizon/种子会使旧 v3 档校验失败（`INVALID_SAVE_SECTION`），仅改 label 安全；规则资源需版本化/冻结（已知限制，010C 前建议冻结或后续规则迁移）。自定义规则贯穿 create→validate→restore→SaveSlotStore 需传同一 `weatherRulesRaw`，缺省用内置镜像；不匹配显式失败。
- **存档迁移**：v3 当前；v1→v2（空 `worldEvents`）→v3（天气在存档分钟引导）；v2→v3（加 `weather`，`worldEvents` 与其它 section 原样保留）；`migrateGameSaveV1ToV3` 串联且幂等；v1 fixture 原件保持 v1；旧 Alpha/其它版本拒绝；v3 单向（旧程序不可读）。旧档不追溯 0..savedMinute 的过去天气。
- **010A 不接经营**：不改变顾客需求/生成/价格接受、订单、经济；`WeatherInfluenceAdapter` 仅为 010C 准备（010A 时事件 pack 尚无天气效果）。**010C（已完成，见 §18.5）**：在 010A 之上接入经营 TUNING、唯一复合策略 `WeatherSeasonCustomerDemandPolicy` 与事件 `weather_override`；010A 的天气权威/快照/迁移不变。

**自动与未验证**：010A 新增 7 单测文件（`WeatherRulesValidator` 9、`WeatherRandom` 13、`WeatherTimeline` 14、`WeatherRuntime` 18、`WeatherSnapshotValidator` 10、`WeatherInfluenceAdapter` 9、`WeatherAssets` 3）+ 3 集成文件（`WeatherRuntimeIntegration` 8、`WeatherSaveMigration` 8、`WeatherLoaderIntegration` 2），以及 010A 合入时的既有 save/event 测试更新；009F/010A/010B 合并时全量 80 文件 480 项、typecheck 0、validate 3/3（010C 完成后 83 文件 506 项，见 §18.5/§18.6）。**H5/Creator 已补证（解锁后）**：Creator 已正常导入 `weather_rules.json` 与手写 `.meta`；H5 从 resources 读取规则无回退日志；冬季 day84 10:01 `cloudy`、预报 `light_rain → snow → cloudy`（`generatedAt 121561`）；自然推进 85 游戏日；冬季 `snow` 自动保存（`SaveSlotStore`）→`tryLoad` 成功→刷新继续；六天气均驱动 010B 视觉。仍余：手动 UI 存档→刷新/读档专项、旧 v1/v2 H5 夹具迁移、暂停/后台冻结页面级专项；观感/限制见 §18.6。

### 18.4 TASK-010B 四季与昼夜视觉（纯表现层，只读权威）

- **素材（pixel-v3）**：`assets/resources/art/environment/seasons/` 11 PNG（4 patch 128×64 + 7 particle：12×12 花瓣、16×16 花粉/夏叶/秋叶/冬雪/热浪、4×12 雨滴；11 个手写 image meta + `seasons.meta`）+ `art-source/pixel-v3/`（`season_art.py`、`generate_seasons.py`、manifest、9 张预览、qa-report 417 项 0 失败；三张底图 SHA 未变）。**解锁后 Creator 已正常导入并随 H5 加载验证**。**消费现状**：4 张季节 patch 由运行时加载消费（`resources.load("art/environment/seasons/<name>/spriteFrame")`，缺图回退 Graphics 手绘小簇）；**7 枚粒子 PNG 当前仅美术/预览参考，未运行时加载**，粒子由 Graphics 近似绘制（同调色板/概念，不逐像素复用）。
- **纯解析 `presentation/environment/WorldEnvironment.ts`**（无 cc/无随机/无时钟/无存储）：输入 `{seasonId, minuteOfDay, weatherKind}`（未知/缺失安全）；输出季节 tint（春夏秋冬）、季节 patch key、季节+天气粒子清单（同 kind 合并数量）、昼夜相位（`dawn 300–419 / day 420–1019 / dusk 1020–1139 / night` 其余）与环境色罩（alpha，`isDim`）、天气色罩（6 类）；区域 patch 预算 `shop=4 / market=6 / old_street=8 / 缺省=6`；`environmentParticleUnit` 纯装饰哈希（非游戏 RNG）。
- **渲染 `EnvironmentVisualView.ts`**（Cocos 表现层）：
  - Canvas 子节点 `WorldEnvironmentOverlay`（紧随 WorldView 之后、HUD/弹窗之下）：全屏昼夜色罩 + 天气色罩 + Graphics 像素粒子（花瓣/花粉/落叶/雪/雨丝；高温额外柔光热浪带）；内部 `timeSeconds` 仅在 `deltaSeconds>0` 时累加。
  - `WorldView.root` 内 `SeasonDecorationLayer`（位于背景之后、角色/标签之前；`WorldDepthOrder` 归 background 层，靠原顺序在背景之后）：按预算与确定性布点放季节 patch sprites（`flipX`、不旋转/非整数缩放），缺图回退 Graphics 小簇；对 `PixelSceneBackground` 施加温和季节 tint（Sprite.color 乘法），不改底图文件。
  - 加载失败/缺图不抛错、不阻断玩法；销毁清理节点/缓存；不触碰导航/会话/存档/随机。
- **接入 `GameBootstrap`**：`refreshWorldEnvironment(deltaSeconds)` 读取 `session.getDate().seasonId`（权威日历）、`session.getTime().minuteOfDay`、`runtime.getCurrentWeather().kind`（权威天气；只读异常兜底 `null`，不改天气校验）；`initializeScene` 在 WorldView/相机后创建视图并刷新一次；非暂停帧传真实 `deltaTime`；**暂停/discard 分支传 0**（色罩/粒子冻结、不补算）；切场景/销毁重建/清理；不建立第二份季节/天气/时间状态，不写存档/随机。
- **与 010A/010C/009F 协作**：推进顺序 `worldEvents → weather → syncEventWeatherInfluences → customerSimulation → …` 之后再刷新环境（读取最新权威天气；事件 `weather_override` 与自然天气都在当帧进入色罩/粒子）；环境层在 HUD/弹窗之下；`SeasonDecorationLayer` 归 background 层保持 `背景 → 装饰 → 角色（y 降序）→ 标签 → 其它`；与 009E 动画互不修改。
- **自动**：`WorldEnvironment.test.ts` 5（季映射/四季节差异/昼夜边界/六天气叠加/预算/哈希确定性）+ `EnvironmentWiring.test.ts` 3（11 素材/尺寸/RGBA/健康 meta、权威读取/暂停冻结/销毁/无第二状态/缺图回退/无 Math.random 源码契约）；`WorldDepthOrder` 既有 6 项增补装饰层断言。（009F/010A/010B 合并时全量 80 文件 480 项；010C 后 83 文件 506 项，见 §18.6。）
- **限制/待补**：每季仅 1 张 patch 变体（flipX/数量/粒子变化）；粒子为单帧、运行时 Graphics 近似；室内 shop 春/夏 patch 仅少量靠边（预算 4）；无前景遮挡；H5 已补证 11 张 1280×720（六天气×四季×四时刻×三场景；冬季 `snow` 自动保存→刷新继续，见 §18.6）；仍余手动 UI 存档专项、旧 v1/v2 迁移、高楼/移动端/微信真机、性能；`heat_shimmer` 亮木底偏淡、`snow` 雪粒较稀为已登记视觉限制。

### 18.5 TASK-010C 天气/季节经营联动、`weather_override` 与唯一复合策略（已完成；H5 仅默认推进实测，override/经营效果待验）

> 状态：代码 + 纯逻辑自动化完成；解锁后 H5 已验证 v3 天气默认推进/六天气/85 日/冬季自动存档→刷新继续，`weather_business_rules.json` 随默认推进加载正常；**未实机验证** `weather_override` 事件起止的环境/经营可见变化、TUNING 经济效果与 14 日平衡（不标 DONE、未 push）。任务记录 [TASK-010C](tasks/TASK-010C.md)、证据 [docs/evidence/TASK-010C/README.md](evidence/TASK-010C/README.md)、契约 [DATA_SCHEMA](DATA_SCHEMA.md) 末节、决策 ADR-038。**存档仍为 schemaVersion 3，无新 section/字段/迁移**；`worldEvents` 快照结构不变；经营 TUNING 与新增/修改事件效果不写入存档。

**新增/修改分层**

| 层 | 文件 | 职责 |
|---|---|---|
| domain（纯 TS） | `domain/weather/WeatherBusinessRules.ts`（新） | 经营 TUNING 规则类型、严格校验（`WeatherBusinessRulesValidationError`）、按 kind/season/category 查询、`combineWeatherBusinessBps` 合成（固定顺序逐步 round、clamp 0..100_000_000）；类别白名单来自当前配置 `categoryIds`；未知字段/天气/季节/类别/非法 bps 拒绝 |
| domain | `domain/events/WorldEventTypes.ts`、`WorldEventValidator.ts`（改） | 事件效果白名单新增第 7 项 `weather_override`；`WorldEventWeatherEffectProjection` 类型；`targetId` 为六天气之一、`value` 为整数优先级 `0..1_000_000`、禁止 `archetypeId`；旧六效果/默认三示例不变 |
| application | `application/weather/DefaultWeatherBusinessRules.ts`（新） | 内置默认 TUNING 镜像；`resolveWeatherBusinessRules(raw, {categoryIds})`（资源缺失回退；非法 fail-fast） |
| application | `application/weather/WeatherSeasonCustomerDemandPolicy.ts`（新） | **唯一**天气/季节经营策略组合：实现既有 `CustomerDemandPolicy` 钩子，包装 `EventAwareCustomerDemandPolicy`；读取 `weather.getCurrentWeather().kind`（含事件 override）、日历季节与 TUNING 规则；真实 `CustomerStoreSimulation` 经既有钩子读取 |
| application | `application/events/WorldEventRuntime.ts`（改） | `getActiveWeatherEffects()`：只读投影活动事件效果的 `weather_override`（未知 eventId 跳过、不改事件/天气、不消费 RNG） |
| application | `application/save/GameSaveService.ts`（改） | `createRestoredSaveComponents(..., weatherBusinessRulesRaw?)` 解析 TUNING 并注入同一策略；`RestoredSaveComponents.weatherBusinessRules` |
| infrastructure | `infrastructure/weather/CocosWeatherRulesSource.ts`（改） | `loadCocosWeatherBusinessRules()`：`resources.load("weather/weather_business_rules", JsonAsset)`，重试后失败返回 `undefined` → 内置镜像；非法规则仍 fail-fast |
| 资源 | `assets/resources/weather/weather_business_rules.json`（新，+手写 `.meta`） | 经营 TUNING 规则包（schemaVersion 1 / rulesVersion 1.0.0）；独立于 `weather_rules.json`、`configs/manifest.json`、`configFingerprint`；不进存档 |
| bootstrap | `GameRuntime.ts`、`GameBootstrap.ts`（改） | TUNING 线程化（`getOrLoad` 第 4 参、`createNewFromConfig` 第 4 参、`restoreFromSave` 第 5 参，均可选兼容旧调用）；`GameRuntime.weatherBusinessRules` 只读；`syncEventWeatherInfluences()`；新局/读档对账；`GameBootstrap` 保留 010B 环境接线并新增 loader/传递/每帧 sync |
| 测试 | `WeatherBusinessRules.test.ts`(9)、`WeatherSeasonCustomerDemandPolicy.test.ts`(8)、`WeatherEventLinkage.test.ts`(7)（新）；`WeatherLoaderIntegration`(+1)、`WorldEventValidator.test`(+1)、`WeatherAssets`(meta 21)、`WorldEventRuntime.test`、`WeatherRuntimeIntegration`、`SaveRuntimeFixture`（更新） | 010C 3 文件 24 项；天气专项（010A+010C）13 文件 119 项；全量 83 文件 506 项（见 §18.6） |

**TUNING 规则包（`weather_business_rules.json`，默认 = 内置镜像）**

- 字段：`schemaVersion:1`、`rulesVersion:"1.0.0"`、`weather.<kind>.{spawnProbabilityMultiplierBps?, categoryDemandMultiplierBps?:{categoryId:bps}}`、`seasons.<season>.{categoryDemandMultiplierBps?:{categoryId:bps}}`；所有倍率为 **bps 整数 `100..50000`**（10000 = ×1.0；未列出的类别/项 = 10000）；精确键、未知/缺失/非法值/未知 kind/季节/类别拒绝。
- **默认 TUNING（Alpha 暂定，非最终平衡）**：

| 来源 | 配置 | 默认 bps | 效果 |
|---|---|---:|---|
| 高温 `high_heat` | `categoryDemandMultiplierBps.category_drinks` | 12500 | 饮料类需求 +25% |
| 小雨 `light_rain` | `spawnProbabilityMultiplierBps` | 9300 | 到店/生成 −7% |
| 暴雨 `heavy_rain` | `spawnProbabilityMultiplierBps`；`categoryDemandMultiplierBps.category_food` | 7500；10300 | 客流 −25%（强于小雨）；热食 +3% |
| 降雪 `snow` | `spawnProbabilityMultiplierBps`；`categoryDemandMultiplierBps.category_food`；`categoryDemandMultiplierBps.category_drinks` | 8000；12000；9000 | 客流 −20%；热食 +20%；冷饮 −10% |
| 夏季 `summer` | `seasons.summer.categoryDemandMultiplierBps.category_drinks` | 11000 | 冷饮 +10% |
| 冬季 `winter` | `seasons.winter.categoryDemandMultiplierBps.category_food` | 11200 | 热食 +12% |
| 秋季 `autumn` | `seasons.autumn.categoryDemandMultiplierBps.category_snacks` | 10300 | 零食 +3% |
| 晴 `sunny` | `spawnProbabilityMultiplierBps`；`categoryDemandMultiplierBps.category_drinks` | 10400；10400 | 客流 +4%；冷饮 +4% |
| 多云 `cloudy` | `spawnProbabilityMultiplierBps` | 9900 | 客流 −1% |
| 春季 `spring` / 其余未列出 | — | 10000 | 中性 |

- **加载/兼容**：资源 ≡ 内置镜像（测试断言）；读取失败/缺失 → 回退内置；读到但非法 → fail-fast；规则包不进 `configs/manifest.json`/`configFingerprint`/存档快照；**修改 TUNING 不会让旧 v3 存档失效，也不需要迁移**；`rulesVersion` 仅追溯。类别按当前配置注册表精确白名单（不聚合父分类）；若配置移除规则引用的类别，规则校验/运行时 fail-fast（不静默跳过）。与 `weather_rules.json` 的区别：后者权重/时长/种子/horizon 参与天气快照校验（改之会使旧 v3 档失败，见 §18.3）；经营规则不参与快照校验。

**唯一复合策略与组合公式（各来源只乘一次）**

`WeatherSeasonCustomerDemandPolicy` 是唯一把天气/季节接入经营的地方；`GameRuntime.buildNewRuntime` 与 `GameSaveService.createRestoredSaveComponents` 均只构造它；`domain/customer/**` 公式/接口未改。记 `E`=事件策略（`EventAwareCustomerDemandPolicy`）、`W`=当前天气 kind 的 TUNING（当前天气 = `WeatherRuntime.getCurrentWeather().kind`，含事件 override）、`S`=当前季节 TUNING（既有 `GameCalendar` 从当前分钟推导）：

| `CustomerDemandPolicy` 钩子 | 合成（固定顺序逐步 `Math.round(v/10000)`，clamp `0..100_000_000`；非正/非有限 → 0） | 真实读取点 |
|---|---|---|
| `categoryDemandMultiplierBps(shopId, categoryId)` | `combine(E.category, W.category(kind,cat), S.category(season,cat))`（**事件 × 天气 × 季节各一次**） | 类别选择权重 `preferredCategoryWeights[cat] × max(0, 本值)` |
| `spawnProbabilityMultiplierBps(shopId)` | `combine(E.spawnProbability, W.spawnProbability(kind))`（**事件 × 天气，不再乘季节**） | `effectiveSpawnBps = clamp(round(spawnProbabilityBps × 本值 / 10000), 0..10000)`；≤0 不生成且不消耗随机 |
| `archetypeSpawnWeightMultiplierBps(shopId, archetypeId)` | `E.archetypeSpawnWeight(...)`（天气/季节不参与，缺省 10000） | 原型生成权重 |
| `assess(shopId, offer).demandMultiplierBps` | `E.assess(...).demandMultiplierBps`（**不再乘 W/S 类别倍率**） | 商品选择权重 / `demand>0` 判断 |
| `assess(shopId, offer).priceAcceptanceMultiplierBps` | `E.assess(...).priceAcceptanceMultiplierBps`（天气/季节不改价格接受度） | 价格接受上限 `referencePrice × priceTolerance × 本值 / 1e8` |

- 例：事件 `category_demand_multiplier(category_drinks, 1.3)` + 高温 + 夏季 → `13000 × 12500 / 10000 = 16250`，`× 11000 / 10000 = 17875`；`assess().demandMultiplierBps` 仍只是事件层（无事件时 10000），不会重复乘类别倍率。事件 `shop_footfall_multiplier(shop_main, 0.9)` + 高温 → `9000 × 9700 / 10000 = 8730`。
- 维度：需求侧仅类别需求（类别选择）与整体生成概率接天气/季节；商品需求、价格接受度、原型权重不接天气/季节（避免重复归因）。事件旧六效果语义不变，仅在其读取结果外层各乘一次 W/S。
- 策略读取 `WeatherRuntime` 当前 kind 与日历季节，不缓存/不建第二份状态；事件/天气/季节变化后下一次顾客决策即时生效；顾客领域公式/随机消费/收银/订单/经济不变。

**事件第 7 效果 `weather_override` 与运行路径**

- 契约：`{ "type": "weather_override", "targetId": "<sunny|cloudy|light_rain|heavy_rain|high_heat|snow>", "value": <整数优先级 0..1_000_000> }`；精确键，`archetypeId` 不允许；`targetId` 非六天气 → `EVENT_EFFECT_TARGET_UNKNOWN`，`value` 非法（小数/负数/越界/字符串）→ `EVENT_FIELD_INVALID`；每事件仍 1..8 条效果，可与旧六效果混合，默认三示例/`world_events.json` 未改。`value` 是**写入天气影响的优先级**（与事件自身 `priority` 的 HUD/随机顺序语义无关）；0 合法（可覆盖自然天气，要被其它事件压过需更高 priority）。同一事件内多个 `weather_override` 也各自以 `effectIndex` 投影。
- 投影：`WorldEventRuntime.getActiveWeatherEffects()` → `{eventInstanceId, effectIndex, kind, startsAtMinute, endsAtMinute, priority}`（`effectIndex` = 该效果在 `effects[]` 的下标；`startsAtMinute/endsAtMinute` = 活动事件窗口；未知 eventId 跳过；只读、不改状态/不消费 RNG）。
- 写入：`EventWeatherInfluenceAdapter.sync(desired)`（010A 既有，按 `influenceId = weather_event:<eventInstanceId>:<effectIndex>`、`sourceId = eventInstanceId`、`kind = targetId`、`startsAtMinute/endsAtMinute`、`priority = value` 幂等写入 `WeatherRuntime.influences`；只管理 `weather_event:` 前缀，不触碰手工/其它来源；消失的活动效果对应影响自动移除并回退自然天气）。优先级竞争/到期/自然兜底见 §18.3；`weather.influences` 仍由 v3 快照持久化/恢复。
- **驱动顺序（源码断言）**：`worldEvents.advanceTo(absMinute)` → `weather.advanceTo(absMinute)` → `runtime.syncEventWeatherInfluences()`（`EventWeatherInfluenceAdapter.sync(worldEvents.getActiveWeatherEffects())`）→ `customerSimulation.advanceTo(absMinute)` → 咨询/员工/收银/财务 → 保存；随后 `refreshWorldEnvironment` 读取 `getCurrentWeather().kind`（事件强制天气当帧进入环境层）。**新局**：`buildNewRuntime` 构造后立即 `syncEventWeatherInfluences()`（自定义包可在初始分钟即有活动事件）；**读档**：`restoreFromSave` 在恢复校验/重建后、采用前对账；**暂停**：`GameBootstrap.update` 暂停分支在推进前 return，不推进事件/天气、不调用 sync；场景切换复用同一 runtime。
- **读档/内容变更语义**：同一事件包 → `sync` 幂等 `unchanged`，`restored.getWeatherSnapshot()` 与存档逐字段一致（`weather.influences` 随快照恢复）；事件包已变化 → 被移除/未知事件的记录保留、其自有影响移除并恢复自然天气；同 eventId 效果升级 → 旧影响替换为新影响，采用后的天气投影可与旧快照不同（预期内容升级），下一次保存写入修正后的 v3；投影非法/对账失败 → `SAVE_RESTORE_INVARIANT_FAILED at $.weather`，不采用半恢复状态。
- **边界**：旧事件包（无 `weather_override`）照常加载推进，`getActiveWeatherEffects()` 为空 → 只走自然天气 + 季节 TUNING；含 `weather_override` 的事件包需手工编辑/等 Event Studio 后续升级（Studio 当前仍只支持旧六效果，运行时校验为最终关卡）；`weather_override` 只改当前天气 kind，不直接改倍率——倍率经策略各乘一次；天气影响优先级（`value`）与事件 `priority` 是两套字段，同 priority 时按 `influenceId` 字典序（事件实例先启动的胜）。
- 自动：010C 3 文件 24 项（`WeatherBusinessRules` 9：资源≡镜像、默认 TUNING 映射/高低关系、合成顺序/饱和/非法、严密校验/白名单/未知键；`WeatherSeasonCustomerDemandPolicy` 8：六天气/四季精确 bps、事件×天气×季节 17875/14550、`assess`/价格/原型不重复、动态天气、真实 `CustomerStoreSimulation` 固定种子 900 分钟 晴>小雨>暴雨、GameRuntime 真实接线；`WeatherEventLinkage` 7：投影/新局覆盖+持久化+策略、双事件优先级竞争/接管/回自然、中途降雪、进行中存读恢复与继续一致、事件包移除/升级、旧六效果不受影响）+ 既有测试更新；天气专项 13 文件 119 项；全量 83 文件 506 项（见 §18.6）；`typecheck:core` exit 0、`validate:content` 3/3。
- **限制/待补**：H5 仅验证 v3 天气默认推进/恢复（`weather_business_rules.json` 随运行加载、无回退）；**未实机验证**事件 `weather_override` 开始/结束的环境/经营可见变化、暂停/读档/刷新对经营倍率的影响；默认 TUNING 仅按方向/量级设定，未在 H5 实玩与 14 日经济/费用覆盖下复核（既有 `MultiDayBusinessSimulation` 直接构造顾客模拟，不经新策略）；事件 Studio 未支持 `weather_override`；类别精确匹配（不聚合父分类）；同 priority 依赖字典序（策划应使用明显不同 priority）。

### 18.7 TASK-009G 商店采购 / 补货 / 定价 UI 收尾（纯表现层，2026-12-24 晚）

- **背景**：用户反馈“购买和上架商品的 UI 也不好”；主代理实机截 7 张当时代码的采购/补货/定价 UI（`docs/evidence/UI-PURCHASE-SHELF-2026-12-24/` 01–09）发架构师；Codex 19:26 回复 TASK-009G 规格：不触碰经济/库存/订单/定价/存档逻辑，只收尾表现层。`art-polish` 实现，证据 `docs/evidence/TASK-009G/`（12 张 after + `after/capture-measure.json`）。**另见 ADR-039。**
- **统一 token（`presentation/shop/ShopThemeTokens.ts`，纯 TS）**：`INK_PANEL #173044`、`INK_ROW #203D4B`、`WOOD_BUTTON #704725`、`WOOD_STROKE #D7A866`、`GOLD_TEXT #F1C96D`、`MINT_ACTION #2B9278`、`CORAL_STATUS #E98C78`、`MUTED_TEXT #B9C8C6`；选中行 `#5C4B2D`、滑块暖白 `#F4E7C7`、禁用 `#778187`（55% alpha）；滑条轨道 `INK_PANEL` 12px、已选轨金/薄荷、knob 28px + 2px 金边、辅助细轨 10px。`ShopView` 内旧 navy/cyan/酒红字面量清除并同步库存/试营业/正式收银/账单/数字键盘（接线测试断言）；`resolveShopRowStyle`：普通行 `INK_ROW`、选中 `#5C4B2D`，**缺货不再整行珊瑚/酒红**——仅 4px 左内条 `CORAL_STATUS` + 珊瑚状态字（选中深木底用提亮 `#FFC0AC` ≥4.5:1）；`shopRowStatusTag`。不改 `ModalController` 的 `panel_bg` 深暖木底板与既有 HUD；**无新增 PNG/无新依赖**，商品图标仍只用 `PixelArtLibrary.getProductIcon`（32×32 图集，缺图回退纯文字）。
- **安全区与 compact（`presentation/shop/ShopLayout.ts`，纯 TS）**：`computeShopLayout(w,h,compactOverride?)` 计算全部几何——1280×720：modal `1244×648`（x=18,y=16）、header `y=26..104`、body `y=112..574`（462）、footer `y=584..646`（62）；采购两栏 左 700（x=36）+ gap 20 + 右 488（x=756）；compact（1280×559）：modal `1244×487`、body 高 311、footer 52，采购行 36/分类 30/抽屉 56/购物车行 44、补货行 38、详情卡 271、12 键数字键盘全部在 487 内；`fitChipBoxes`、`layoutPurchaseRow/layoutShelfRow/layoutCartRow`、`shopSliderGeometry`、`resolveShelfDetailMode`、`shouldShowCartEmpty`、`restockDraftSummary`/`priceQuoteLines` 等纯 helper（单测逐值锁定区间/不重叠/脚底/对齐）。
  - **预览压扁判定（重要）**：Creator 预览在 1400×600 窗口仍保留 1280×720 设计视口并把 canvas CSS 压扁（`getFrameSize()` 高 559）；`ShopView.resolveLayout()` 以真实 frame 高（`viewport.width × frame.height / frame.width`）<640 进入 compact；若 frame 高 < 设计视口高（压扁）则仍用 720 设计高**以 compact 尺寸铺满可见画布**；真实 FIXED_WIDTH 短视口（viewport 高=frame 高=559）走 `computeShopLayout(1280,559)`。未改引擎/Canvas/`GameBootstrap`。
- **新增/改写模块**：

| 文件 | 职责 |
|---|---|
| `presentation/shop/ShopUiPrimitives.ts`（cc） | `shopColor/shopHexColor`、`addShopBox/Label/Button/ProductIcon/BasketIcon/CrateIcon/Divider`、自定义 `addShopScrollArea`（Mask+content；拖动阈值 8px、滚轮、细滚动条；触摸拖动不触发行点击） |
| `presentation/shop/ShopFilterBar.ts` | 分类/状态 chip 单行条（选中金边深木、未选深青） |
| `presentation/shop/ShopProductRow.ts` | 采购行（42/36h：图标 x+10、名称 x+54、右侧 14px 采购价/状态/已选；整行 TOUCH_END）与货架行（48/38h、缺货 pill、右对齐 `仓x · 架y · 预留z`） |
| `presentation/shop/ShopEmptyState.ts` | 空/满/无选择卡片（篮子/箱子图标、标题、提示、可选主按钮） |
| `presentation/shop/ShopQuantityEditor.ts` | 采购**固定左栏底部编辑抽屉**（名称·已选/最多、−/数量/+/10/50/满/清、normal 10px 细滑条；不插列表、不推行、与列表距 8px） |
| `presentation/shop/ShopCartPanel.ts` | 独立购物车面板（`已选商品 · N 种 · M 件`；−/+/移除；normal 6 行/compact 5 行可视、超出内部滚动；空态篮子+暖文） |
| `presentation/shop/ShopShelfDetailPanel.ts` | 补货详情（实时草稿/数量/补后仓库/预计剩余 + 薄荷滑条 → 次操作 `填满草稿/10件/20件` → 操作行 −/输入数量/+/一键补满/补货上架）与定价详情（拟设零售价信息卡：预计单件毛利/毛利率/dirty/低于成本提示；当前售价/货架/可售；统一金滑条；5 快捷价 进货价/参考价/参考价+20%/−¥0.01/+¥0.01；输入数量；`下架未预留` 暖木警告 / `确认定价` 薄荷主操作；14p/12p note）；全部沿用 `ShopUiController` 原语义（10/20=setShelfQuantity(min(max,10/20))、填满草稿=max、一键补满=fillShelfToCapacity、补货上架=restockSelected、去定价页=setShelfTab("price") 等） |
| `presentation/ui/ShopSliderControl.ts` | 统一滑条控件（金/薄荷，12px 轨、28px 暖白 knob+2px 金边、禁用 #778187 55%、10px 辅助细轨；`onInput/onCommit`） |
| `presentation/ui/ModalController.ts`（改） | ① `get bodyRoot()` 使 ShopView 像素件挂入 pane 正常层级（不再被 mask/标签盖住）；② `addSlider` 委托 `addShopSlider`（旧库存/收银进度条调用面兼容）；③ 禁用按钮/文字改中性深青/柔和字色 |
| `presentation/shop/ShopView.ts`（重写 932→~900 行） | 采购/补货/定价三页新 UI 全部经上述组件；`renderPurchase/renderInventory/renderShelf/renderCheckout/renderOfficialCheckout/renderOperatingFinance/renderNumericEditor` 方法名/顺序保留；只读 controller 视图、转发原操作；库存 10 图标与 009F 接线保留；**`ShopUiController`/domain/application/存档/随机零改动** |

- **关键交互与修复（H5 实测）**：① 采购顶部唯一摘要行（可用资金/仓库余量/合计+预计剩余；compact 隐藏预计剩余），**修复摘要右侧被独立购物车遮挡**——两栏起点下移到摘要下方（`columnsTop=194`），`summaryOverlapsCart=false`；② 抽屉固定后选中前后行 y 零位移（`rowShift=0`）；③ 补货空态（`visibleItems` 空且非满）→ 右栏只显示 `当前筛选没有可补货商品 / 请切换“已上架”或“全部”查看商品`，无滑条/无 `补货上架/一键补满/输入数量/10件/20件` 控件；满态（`isFull`）→ `货架已满 / 当前没有可补货空间 / 下架未预留商品后可释放货架位置` + 可点主按钮 `去定价页`；④ 右上角补货/定价页仅一个全店策略按钮 `一键补货 · 参考价/保持价` + 轻量金色 `改：保持售价/参考售价` link（沿用 `toggleAutoRestockPricingMode`/`executeStoreAutoRestock`）；两行筛选（4 状态 + 7 类别，34/30h）不换行；⑤ **真实点击 bug**：`ShopFilterBar` chip 注册 `TOUCH_END` 但缺 `UITransform`，H5 真实指针事件在引擎 `PointerEventDispatcher` 抛 `TypeError`（`cameraPriority null`），导致所有后续点击失效；已补 `UITransform` 并复跑：真实鼠标点击 `开始新游戏→确认`、`全部`（`cat=null, visible=10`）、`辣条` 行选中、`定价` Tab、满态 `去定价页`、compact `定价` Tab 全部生效；`after/capture-measure.json` 的 `Runtime.exceptionThrown/Log.entryAdded` 错误数 **0**（`errors=[]`）。
- **自动**：`tests/unit/ui/ShopThemeTokens.test.ts` 8、`tests/unit/ui/ShopLayout.test.ts` 24、`tests/integration/ui/ShopViewWiring.test.ts` 8（**+3 文件 +40 项**）；`Task009FArtWiring.test.ts` 12/12 语义保留（采购/货架产品图标断言更新为 helper 路径，库存 `addProductIcon+layoutInventoryProductIcon` 逐字保留）；全量 **86 文件 546 项**、typecheck 0、validate 3/3。
- **已知取舍/限制（P1 未做）**：采购默认类别沿用 controller `openPurchase` 语义（食品饮料，不是“全部”）；compact 购物车可视 5 行完整 + 第 6 行起内部滚动（normal 6 行）；主按钮文字加 2px 墨描边提升对比（`MINT_ACTION` 纯文字 3.66:1）；**未做**改前/改后并排合成图（仅表格式证据对照 `after/` vs `UI-PURCHASE-SHELF-2026-12-24/`）与滚动/拖拽 H5 专项断言；库存/试营业/正式收银/账单只做 token/compact 适配与回归 smoke，未逐状态重拍；仅 Chromium 159 预览，无微信真机/iOS 惯性滚动；无新增 PNG/依赖，`button_*` 4 张贴图仍未消费。

### 18.8 TASK-008E-FOLLOWUP 场景切换保留 UI 序号高水位（缺陷修复，2026-12-24 21:20–21:30）

- **缺陷**：`ShopUiController` 在每次场景切换时随 `GameBootstrap` 重建，而 `GameRuntime` 的经济账本/订单保留 UI 发出 ID（`ui_purchase_N`、`ui_auto_restock_N`、`ui_transfer_N`、`trial_order_N`）。原先只有读档恢复路径给新 controller 喂 `uiSequences`；新局首次切场景（如采购后回店）controller 从 0 开始，下一次自动保存被 `INVALID_UI_SEQUENCES` 拒绝（`purchaseRequestSequence is 0 but economy already uses UI-issued ID ordinal 1`），经 `recordSaveFailure` 在 HUD 显示“保存失败 [snapshot_validation] …”。与靠近某个物件无关；切场景后的每次自动保存（经营动作/收银台/周期）都会触发。
- **修复**：`GameRuntime` 增 `liveUiSequences` 高水位：`rememberUiSequences(raw)`（`validateUiSequences` 校验，逐字段 max，不回退）、`getLiveUiSequences()`（副本）、`resolveUiSequenceBaseline()`（live 优先，其次 `restoredUiSequences`）。`GameBootstrap.initializeScene` 创建 controller 后恢复基线并登记；`ShopView.onChanged`、`handleInteract` 的 `scene_exit` 分支、`saveNow` 前均 `rememberUiSequences`；`saveNow` 快照的 `uiSequences` 写 runtime 高水位（覆盖直接 controller 调用）。**未改** `ShopUiController`、经济/订单/库存/定价规则、存档 schema；`uiSequences` 仍按原契约保存。
- **验证**：`tests/integration/save/SceneTransitionUiSequences.test.ts` 4 项（旧 bug 归零→校验拒绝；采购→回店→补货→再采购全通过且 `ui_purchase_1→2`；读档基线/live 优先级/单调/非法拒绝；GameBootstrap 接线）；H5 真实 `SceneTransitionController` 复现路径修复后 `backStreet/backShop/afterRestock/checkoutOpen` 全 `saved/SAVE_OK`、无失败文案、errors=0（证据 `docs/evidence/TASK-008E-FOLLOWUP/`）。详见 [TASK-008E-FOLLOWUP](tasks/TASK-008E-FOLLOWUP.md) 与 ADR-040。

### 18.9 TASK-009H / TASK-009I 顾客与收银表现层修复、粗像素世界美术（2026-12-24 21:40–22:47）

- **TASK-009H（P0，用户 21:32 反馈；Codex 21:46 规格）**：
  - **匀速行走**：`CustomerVisualGlide` 102.4px/s 线性恒速（64px/625ms）；移除 6/s 指数 chase；>140px 出生/传送/场景重载 snap，暂停冻结，到达停稳；`CharacterAnimationController` 仍由可见位移驱动。H5 40ms 采样最大步长由 12–16.6px 降至 5.26–5.31px。
  - **头顶状态图标（无文字）**：`assets/resources/art/ui/customer_status_icons.png`（192×24 RGBA，8×24×24，架构师正式交付）；`PixelArtLibrary.getCustomerStatusIcon` 切格；`CustomerStatusIconView` 纯状态机（120ms 淡入/上浮2px、同状态不重播、离店3px右上漂移、dt0 冻结）+ `CustomerStatusMarker`（`CustomerLabel_<id>` 仍归 WorldDepthOrder label 层；脚底+86px；24×24 Sprite + 1px 阴影；缺图隐藏）；`CustomerWorldView` 删除 STATUS_LABEL/STATUS_COLOR/Label 路径，markers 随 `step.x/step.y` 同步并在增删/销毁清理。**语义映射**：按正式图实际画面 0逛/1浏览/2去选购/3选购/4候账/5两人候队=queued/6门=leaving/7小票金币=walking_to_queue（生成声明顺序 5/6/7 与画面不符，按语义纠正避免“排队显示门、离店显示小票”）。
  - **收银进度条**：纯 `CheckoutProgressModel`（锚点：counter obstacle 顶边中点下20px → 世界 755,160；124×16 / 内轨112×10 / #173044 / #42B99A / #F1C96D / 闪光#FFF4CC；18/s 平滑；≥0.8金；完成保持180ms+sin闪一次；取消不闪；pause冻结；baseline不重播）+ Cocos `CheckoutProgressView`（WorldView.root，Graphics 硬边矩形，other 顶层）。初版 y=198 压员工名牌，H5 发现后下移至 y=160。
  - **收款反馈**：`CheckoutPresentationTracker`（view.busy/completedCount + `getLastResult()`；completedCount 增加 & active 结束 & 未处理；baseline=进入场景完成数；不读钱包差）；`CashFeedbackModel`（700ms/上浮28px/350ms 起淡出；140ms 1.12×轻弹；220ms光晕1.25×；4枚金币固定图案；起点 text -58、coins -68 相对资金标签中心，文字最后绘制最上层）+ `CheckoutCashFeedbackView`（DebugHud 下；`ClockDebugView.getCashFeedbackAnchors`；文字金色26px/4px描边；glow setSiblingIndex(1) 置于HUD文字后；结束时销毁并恢复标签scale=1）。**修复**：`CheckoutServiceView` 无 `lastResult`，需显式传 `getLastResult()`，否则自动成交反馈不触发（已加回归）。
  - 接线：`GameBootstrap.initializeScene` 建立 views/tracker（baseline）；`syncCheckoutPresentation` 每帧（paused dt0）；onDestroy 清理；不改领域/存档/`ShopUiController`/`CheckoutService`。
- **TASK-009I（P1）**：2px 粗像素世界美术（14 张：6角色/商品/4patch/3场景）由 `pixel-artist` staging 产出并 QA（164/164、1.19M 2×2 块一致、预乘 alpha 无黑边），复制至 `assets/resources/art/coarse/`（14 png+meta）；`art-source/pixel-v2/coarse/` 保留生成脚本/manifest/QA/预览。`PixelStyleRegistry` 默认 coarse、`?pixelStyle=detailed` 回退；`PixelArtLibrary.ensureLoaded(style)` 按风格取路径（世界美术），`EnvironmentVisualView` patch 随风格；UI/icons/portraits/状态图标/中文/粒子/光照不粗化。H5 同存档实测 `style=coarse` / `style=detailed`。
- **验证**：94 文件 / 588 项全过；typecheck0；validate 3/3；H5 1280×720 真实成交（进度条0.808金 bar、完成金色 flash0.995、+¥1.00/金币/光晕/标签1.114、wallet 93540→93640、1s 清理、再等无重播）；读档继续 completed=3/tracker=3 不重播；compact 1280×559 手动 play +¥12.50 布局无越界。未验证：微信真机、低端帧率、compact 真实成交、状态图标5–7格如严格顺序需重生成。
- 证据/任务：[TASK-009H](tasks/TASK-009H.md)（[证据](evidence/TASK-009H/README.md)）、[TASK-009I](tasks/TASK-009I.md)（[证据](evidence/TASK-009I/README.md)）。

### 18.6 当前验证口径与未验证边界（2026-12-24 晚间更新）

- **自动（截至 TASK-009G / 解锁后 H5 补证）**：全量 `vitest` **94 文件 588 项全部通过**（009H/009I +7 文件/38 项；008E-FOLLOWUP +1 文件/4 项；此前 86/546；009G +3 文件 +40 项；010C +3 文件 +24 项，天气专项 13 文件 119 项；009F 46 项；010A 新增/更新 94 项；010B 8 项；009E animation 单测 12 + 图集契约 3）。阶段快照保留：009E 合并 62 文件 325/325；009F+010A+010B 合并 80 文件 480 项；010C 完成 83 文件 506 项。`typecheck:core` exit 0、`validate:content` 3/3。H5 证据提交 `c80efba0`；010C 提交 `d197df3`/`83a24e4`；009G 提交 `948710dd`。
- **素材校验**：pixel-v1 `manifest.json` 36 PNG/258 检查 0 失败（6 张角色 sheet 已被 009E 384×360 覆盖，旧 384×144 为 legacy）；pixel-v2 六套 384×360 管线/候选 SHA/修复记录；pixel-v3 11 PNG/417 检查 0 失败；`assets/resources/art/` 当前 47 PNG、**009G 无新增/修改 PNG**（`button_*` 4 张、8 非事件图标、6 头像、7 粒子 PNG 仍未消费）。
- **H5/Creator 已实测（解锁后 19:30–19:33 及 009G 实拍，提交 `c80efba0`）**：
  - 009E：连续帧/GIF（303 帧 / 5.088s screencast → 76 帧 GIF；真实键盘 D→D+S→停→A→停→W + 130ms 轮询；玩家四步态、转向、停步与顾客自主进店/离店步态、独立相位；`docs/evidence/TASK-009E/h5-continuous/`）。
  - 009F：库存管理 10 商品真实 32×32 图标无重叠（`TASK-009F/h5/02-inventory-product-icons.png`）；新游戏实图显示像素摇杆/“交互 E”键帽（`TASK-010B/h5/01-spring-morning-game.png`）；采购/补货行图标在 009G after 图复验。
  - 010A/010B：Creator 正常导入 `weather_rules.json` 与手写 meta；H5 从 resources 读取规则无回退；冬季 day84 10:01 `cloudy`、预报 `light_rain → snow → cloudy`（`generatedAt 121561`）；自然推进 85 游戏日无异常；11 张截图覆盖六天气×四季×四时刻×三场景；冬季 `snow` 自然时刻 `autoSaveIfSafe(true)`（真实 `SaveSlotStore`）→ `tryLoad()` 成功（`weather` 快照 `lastProcessedMinute 122163`、`windowSequence 387`）→ 刷新继续显示冬季雪景（`TASK-010B/h5/13-save-reload-continue-winter.png`、`save-reload-continue-log.txt`）。
  - 010C：`weather_business_rules.json` 运行时加载随默认推进正常；H5 **仅**验证 v3 天气默认推进/恢复，未实机验证事件 `weather_override` 起止的环境/经营可见变化与 TUNING 经济效果。
  - 009G：12 张 after（1280×720 + compact 1280×559）+ `capture-measure.json`（`errors=[]`、`rowShift=0`、`summaryOverlapsCart=false`、空态无禁用控件、满态 `去定价页`、真实鼠标点击 `全部`/`辣条` 行/`定价` Tab）。
- **仍待补/未验证（不宣称全部 H5/真机通过或用户验收）**：微信小游戏/真机与性能；旧 v1/v2 档 H5 夹具迁移专项；手动 UI“存档→立即保存→确认覆盖→刷新继续”专项；010C `weather_override`/TUNING 经济效果与 14 日经济/费用覆盖平衡（既有 `MultiDayBusinessSimulation` 不经新策略）；009F 触控拖拽摇杆、窄屏按钮回退、HUD 小屏/刘海、层序实机目检；009G 改前改后并排图、滚动/拖拽 H5 断言、库存/收银逐状态重拍；`weather_business_rules.json` 与 `weather_rules.json` 的 Creator 导入仅经实际运行验证（手写 meta 无 `importer:"*"` 残留）；`heat_shimmer` 亮木底偏淡、`snow` 雪粒较稀为已知视觉限制。
- **状态**：009E/009F/010A/010B/010C/009G 代码与自动化完成，且上列 H5 已实测；**IMPLEMENTED_PENDING_H5_REVIEW 的旧口径改为“已实现 + H5 已补证，余项/人工验收待补”**；未 push；用户最终验收未进行（用户明确无需验收）；009G 提交 `948710dd`，架构师 20:39 已确认 TASK-009G 可交付（非阻塞 P1 保留，见 `docs/evidence/TASK-009G/architect-confirmation-2026-12-24.md`）。
