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
