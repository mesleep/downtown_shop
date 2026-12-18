# 内容扩展性与长期模块边界

状态：**CONFIRMED 架构原则 / PROPOSED 未来模块 / DEFERRED 未实现契约**。

- 保持纯 TS 领域/应用核心、统一时钟/确定性随机/稳定 ID、整数分与原子提交等已验收架构；配置和稳定 ID 扩展通用规则，条件/效果解释器白名单，不 eval/不按具体名称特判。
- 当前正式契约只有现有 configs（manifest 八集合）、ShopEconomy 独立 v1 经营快照、SessionSnapshot；TASK-006A 只新增纯展示组件 StockStatus/UI草稿，不改领域金额/订单/幂等/日历/导航核心。
- 未来顾客、员工、事件、天气、生命周期、生活、NPC、关系、剧情、任务、存档等模块需各自定义显式可序列化状态与恢复契约；完整存档 TASK-012，期间安排最小统一存档检查点。未来打开经营弹窗需区分全局暂停与真实计时暂停策略。

## 架构师原始讨论（第七部分，逐字归档）

第七部分：长期架构约束
以下是未来设计的目标模块边界，不代表要求现在创建所有空目录和类。
assets/scripts/
├── domain/
│   ├── time/
│   ├── random/
│   ├── config/
│   ├── world/
│   ├── economy/
│   ├── inventory/
│   ├── shop/
│   │
│   ├── customer/         # 顾客购买意愿与行为状态
│   ├── employee/         # 员工、技能、排班
│   ├── market/           # 市场需求与行情
│   ├── events/           # 世界事件基础模型
│   ├── weather/          # 天气与环境状态
│   ├── character/        # 玩家及NPC基础模型
│   ├── life/             # 饱腹度、精力、生活需求
│   ├── equipment/        # 个人装备与服饰
│   ├── relationships/    # 动态社会关系
│   ├── dialogue/         # 对话数据与分支
│   ├── quests/           # 任务状态
│   └── transport/        # 公共交通及载具
│
├── application/
│   ├── session/
│   ├── config/
│   ├── world/
│   ├── economy/
│   ├── simulation/
│   ├── customer/
│   ├── employee/
│   ├── market/
│   ├── events/
│   ├── life/
│   ├── relationships/
│   ├── quests/
│   └── save/
│
├── infrastructure/
│   ├── config/
│   ├── storage/
│   └── platform/
│
├── presentation/
│   ├── input/
│   ├── world/
│   ├── shop/
│   ├── customer/
│   ├── character/
│   ├── dialogue/
│   ├── life/
│   ├── quests/
│   ├── ui/
│   └── debug/
│
└── bootstrap/
7.1 核心架构原则
保持以下唯一权威状态来源：
状态
权威来源
游戏时间
GameSession / WorldClock
随机状态
GameSession 管理的确定性随机系统
玩家资金
现有统一钱包及经济聚合
商品静态定义
GameConfigRegistry
商店库存
ShopEconomy 管理的库存状态
玩家位置
WorldNavigation
世界事件
未来统一事件运行时
玩家生活属性
未来独立的角色生活模型
人物关系
未来独立的关系模型
务必遵循：
UI 不能拥有业务权威状态。
场景切换不重新创建业务模块。
核心领域不能依赖 Cocos、微信或 DOM。
游戏资源与内容通过平台适配层加载。
可持久化状态使用稳定 ID，不保存 Cocos 节点引用。
新系统尽量继承现有统一时钟和事务规范。
不因未来可能需要某个能力而提前进行大规模抽象或重构。
不提前创建无实际功能的模块骨架。
7.2 关于内容扩展性
未来我们希望达到以下开发效果：
扩展内容
预期操作
新增一种普通商品
修改配置及关联资源
新增春节商品
增加商品和节日解锁配置
新增一种食物
增加消费品定义及效果配置
新增服饰
增加装备定义及美术资源
新增市场行情
增加事件定义
新增人物
增加人物档案、日程、对话及资源
新增人物故事
增加任务、对话和事件配置
新增常规随机事件
增加条件、选择及效果配置
新增具有全新玩法的事件
实现新的通用效果处理器
将来可以开发一个可视化内容编辑器，用于制作人物、商品、剧情和事件。
但现在不开发编辑器，先保证底层数据契约稳定。
