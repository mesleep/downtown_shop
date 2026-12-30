# TASK-035 · 正式经营系统：顾客、设施、热食、装修接入
2026-12-30 16:06 CST，实施前；用户明确要求将032–034可玩原型接入正式经营系统。基线 452c875（935核心/11 OpenSpec）；游戏真实运行时已有顾客预留→FIFO收银、库存、账本、单员工实地工作、粗格布局 v4/外档v8、局部装修需求和价格效果。032–034自包含沙盒并非正式经济。现有 18020–18030 原入口/存档/像素资源不动，不直接把JS粗格原型当新游戏或重复建经济系统。
## 交付分阶段
- 035A 正式顾客动线、方向服务位、设施货架规格、真实选购耗时、等待/拥堵与一客一评价；先打通实际店内顾客→现有库存预留/收银，不引入第二种订单；保留旧档模式。独立分支、明确新档版本。可先交付真实可用版本。
- 035B 热食制作既有经济事务能力、菜单、有限服务/座位、原料/损耗和真实入座消费；依赖035A客流和036员工管理。新增服务端口应与真实布局/物理工作到站共用，不能靠独立沙盒的订单/员工计数替代。先独立核心与测试，再接顾客/员工/收银、视觉与存档。
- 035C 正式墙纸地砖、落地装饰、架上升级奖励、墙挂、三档音响以及曲目；复用既有 StoreLayoutEffectsService 交易/需求管道，继续使用真实布局，挂件与表面不增加碰撞；实际顾客体验一客一评分、明确增益非强行加钱。先独立持久化领域服务/显示，再与035A体验接口统一整合。真实音乐只用项目合法音源/原创，曲目未有资源明确不可播放，不擅自生成或抓取。
## 共同设计
- 单一游戏分钟和 Session 确定性随机。所有业务在 domain/application，Cocos 只展示/调用用例；组件不能维护影子库存、影子工资、订单或评价。关键事务整数分、稳定ID、版本校验、幂等及有界日志。统一数据源：已提交 StoreLayout 和 StoreAccessibility 路网、ShopEconomy 资金/库存/账本、CustomerStoreSimulation 顾客 journey 与 CheckoutService 交易、EmployeeAutomation/后续 roster 工时。旧 029/030 版本隔离端口。新增 schema 版本须显式覆盖 capture/validator/restore/re-export，旧模式原语义或明确迁移，不自动清档/静默回退。不得跨版本重写 GUID/配置来破坏原入口。
- 035A 当前 CustomerStoreSimulation schema2 每容器仅1 access、所有人可以重叠且 selecting 下一分钟直接预留。新增显式 crowd mode（代码/API命名可由工程师按现存模式决定），真实16px导航，32px左右双人脚底直径/间距为TUNING，按实际脚锚碰撞；每次行走检查分段扫掠与别人已占位置/预约，防穿越与相向交换，拥堵暂等/重寻路，保留站位，入口等候不重叠；退出超时不丢已付订单。普通货架两长边，中央2×2四周；立式冷柜2×1一面、卧式2×1两面；先按现有3个稳定 containerId 的可替换规格扩展，不动态增加正式容器数量（真正增加架数后续扩展），冷柜商品限制使用正式类别/温层契约，为额外冷品可在后续加配置，禁止凭空销售；容量/换型费用沿用现有真实结算与满载拒绝。旧原有默认货架/货架编辑可用。端口按旋转和32px清障生成可达站位；每位顾客目标独占，按路径/占用挑选。同一商品多架仍走真实 offer containerId；挑选至少配置3分钟，完成才预约；等待原因/耐心真实，选购前/收银/离场不同，结账仍走现有 CheckoutService。每客一次离场体验最近20记录，成功95按实际等待扣分(最多35)，失败基线30/40，0样本显示—；营业报告/状态可查看。未来装修/堂食按有界真实体验事件叠加，公开持久化、校验的读取接口与可选策略；不要在多个阶段分别登记顾客。
- 035B 第一阶段独立经济核心必须在现有 ShopEconomy 真库存/账本上实现：真实原料采购、准备/耗用/成餐的稳定事务或可验证预留-结算协议；取消前不扣、开工后取消损耗、取餐付费仍共享唯一销售规则。任何新增菜单商品/原料配置必须同步 config 校验和依赖引用、真实供货/解锁、库存成本、旧档配置 fingerprint 兼容策略；不以虚拟金钱模拟。菜品标签（便携/正餐）、员工速度/可用状态、FIFO、点单/制作/取餐；桌/吧台实体占地和座位邻格，实际入座独占、到期释放、座位改变菜单意愿，连带饮料纸巾库存校验和预算/订单幂等；没有员工到站不得制作。先做好核心模块不并行改 GameRuntime、GameSave 或 CustomerStoreSimulation（等A接口确认整合）。设真实状态/成交/缺货/放弃和等待面板，必须可实玩。
- 035C 独立环境配置/服务（纯TS）保存表面互斥款、合法墙挂、hostId绑定的挂件、等级解锁、音响档位/曲目/音量/开关；零额外格、容量/服务位不变；挂件跟随架、移除宿主解绑。普通落地沿用现有效果但实际局部吸引权重，任何进一步效果不能叠加无上限。环境服务提供只读配置、UI mutation 用例、save export/restore 严格验证、offer权重和成功离店加分、实际覆盖证据；底层装修体验必须由035A单评价机制调用。先独立模块/视图，避免同时改共用 GameRuntime、GameSave、CustomerStoreSimulation、布局配置，根后统一接线。真实音乐如果项目已有可复用合法素材，需要查明资产和播放服务，不编造曲目，缺音源选项注明未接入；品质/曲目选择独立。
## 移植执行与验收
- 以基线分独立 worktree，源码/测试/记录小步提交，A优先串联；其他核心可独立并行但公共接口由根协调后整合，禁止覆盖彼此 / git force push。新增 Meta 由真实 Creator 生成；录像不进Git。复用032–034数据与测试事实，原型不删。
- 按每个阶段记录 OpenSpec delta 和版本/实际变更，编译、内容、全量 core、OpenSpec；真实 Creator 3.8.8 H5构建、独立 Chrome 新档及恢复，先分阶段端口（预定18035及独立路径，同源只在确认兼容时复用），真实 PC/触屏购买、排队、选购、员工补货/做餐、装修、账本/存档验证。保留旧 personal 18020 同源，绝不读取/清除。未实际通过的功能不宣称完成，微信/安卓真机未检。
- 后续跨域工作：见036，新增招聘/排班/工资、积极性、信任、技能、离职和角色事件，需同一员工真实工作调度。世界构建后置。

## 16:15 共享接口与合并顺序（实际实施前增量）
- 035A 负责 outer v9 / customer schema3，旧 v6–8 原逻辑；setExperiencePolicy({offerWeightBps(customer,offer),observeComfortAt(position,customer),scoreAdjustment(customer,reason,observedComfort)})，实际访客舒适度 max0..7 随顾客存档，离场单次计分；有界增益。先单A验收再接C，C只加已有局部吸引的增量，防双乘或双计。
- 035C 根接入 StoreEnvironmentService.createNew/restore/exportSnapshot，由 actual layout/economy/effects 构造，提交布局后 reconcile 宿主；供应给顾客局部 bonus 和实际位置观察，音频仅对应店内的可用合法资源/设置；装修面板真实调用 service。036 根接入 EmploymentService，实际同一工资账本（旧 finance 工资关闭），逐分钟 advance、真实 EmployeeAutomation 的速度与工作可用性；就业状态与候选在同一保存/校验。至少A真实新档与结算通过后再启用组合，统一新建显式业务版本 v10（环境/就业/阵容字段必需，v9独立旧模式，不让旧快照带未校验字段）。
- 035B 餐饮与真实库存配置的扩展只在显式新业务模式生效并有匹配 configFingerprint；原v6–10 config保持同源文件版本或明确隔离访问。独立 PreparedFoodService 以实际 customerId、stationId/containerId、workerId/到站、座位世界坐标为输入；制作经济事务 beginFoodPreparation/finishFoodPreparation/cancelFoodPreparation，成餐才生成真实标准 SaleOrder，顾客走已存在的FIFO与CheckoutService；付费后真实取餐，堂食有限座位/实际入座才提供加购意图，连带追加标准第二订单，离场一次评价。实际柜台/座位布局与角色路径接入后才能交付，不得直接模拟成交或扣钱。版本和快照需要新状态的全量严格恢复与相互引用。若任意阶段阻塞，已完成阶段独立验收/发布但不称全套完成。

### 035A implementation boundary and APIs (before code)
Use optional customer mode `crowd-v1`, v9 outer + customer section v3; old v1–8 and legacy customer schema2 continue exact existing behavior. Existing ShopEconomy reservations/CheckoutService FIFO remain single authority. Runtime route gets optional `ports` per container derived from committed rectangle/rotation, with reachable 16px node foot clearance, no new inventory containers. Directional geometry first; special variants from actual coarse catalog with stable container IDs and explicit restrictions. Crowd sweep checks 32px minimum customer separation, no per-tick swapping, replans route at reached node against occupancy; partial path redirect preserves exact position. Entry and shelf targets exclusively claimed; real choosing time3min; exits may finish after safe bounded wait without misreporting paid order. Recent20 rating from completed departure, with persisted wait/tags and optional bounded policy interface. `setExperiencePolicy` accepts `offerWeightBps(customer,offer)` or `scoreAdjustment(customer,reason)` for later 035B/C, one authoritative experience record. Actual view/readout uses operating stats, avoid parallel business counters.

- 035A 实测修订：真实库存 240 分钟、15位到店、0成交；原因是旧路线跨越网格的长对角快捷边，顾客在边中被阻挡无法重新规划。crowd 模式移除旧快捷边；短边被占时允许原路安全退回重新规划，保留旧模式。

- 035A 保守边界：旧装修重定位会把多个顾客瞬移同点，新 crowd 模式营业在店顾客尚未离开时禁止正式装修提交；先关店清客后正常提交；保留草稿、库存和费用，避免强行改写活跃订单。后续可增量实现营业中安全迁移。B 接线建议：在顾客 decide 增正式分支，走 redirect/目标认领；支付后 releaseServedCustomer 改为取餐目的地而非立即 departure；rate 只在最终离店调用。

- 035A H5 实建失败证据：Creator 3.8.8 Web Mobile 默认转译把 `[...new Set(...) ]` 降成 `[].concat(Set)`，导致新局配置导入取不到货架 variant，核心 Node 测试无法复现。改用显式 Array.from，重新构建及验收。

- 035A 第二次浏览器走到08:37时，Creator同样错误转译两个直接 Map spread（crowdPositions/crowdClaims）；明确改 Array.from(map.entries())，不会将 Map 对象误当坐标。

## 16:28 v11 热食正式接线约定（实施前）
- v10已实际构建并单独18036隔离验收；v11 新入口只能在完成联合验收后单独18037发布。新增 food-v1 layout派生和 prepared-food-v1 商品扩展参与同一 configFingerprint，旧模式不载入食品扩展。新/继续选择明确，独立origin避免破坏旧档；不同配置指纹的跨版本导入明确拒绝，旧入口仍可继续，不猜测迁移。
- Restaurant 或热食模块不是第二家店。统一工厂用 committed layout+实际route解析 PreparedFoodSpace，创建准备服务 FoodSpatialPort 的闭包，提供真实顾客脚位、实际站位/座位/附件点和 roster.getFoodWorkerOffers；厨师同一 EmployeeAutomation 实地判断到站，interruptWorker 在真实取消/损耗路径释放。恢复依次布局、真实经济、顾客快照、收银、就业/员工、餐饮状态，完成后调用 customer.validatePreparedFoodLinks，校验工位/座位/真实订单及同一时钟；恢复过程不触发额外买卖/扣工资，不空入库。v11 outer、customer schema4、economy schema2、preparedFood 独立 section全部明确且必需；v10及以前无food字段，不能悄然重解旧 schema。
- 每游戏分钟依次事件天气→preparedFood.advanceTo(m)读取之前一分钟真实在站员工→顾客advanceTo(m)推进真实步态、申请/排队/取餐/坐席/连带→咨询→实际员工roster→现有checkout→finance；同分钟岗位变更明确 interruptWorker。若一次渲染跨多个游戏分钟，必须逐分钟推进诸域，而非整段先推进餐饮未来状态。旧模式原路径保持。触发实际餐饮点单必须实体档口可达及配方，顾客切换真实路径；等待队满的已制餐可以拥有 reserved 标准 orderId 但不得伪装已入FIFO，恢复严格由服务状态校验。checkout.completedCount包括连带第二次成交，顾客 served统计仅按一次顾客访问完成（非以第二笔销售增加到店客数）。满意度实际一次离场，环境增益+餐饮体验合并有界，不给未实际入座的连带。
- 可通过经营管理查看真实热食状态、库存原料/菜单、工位制作/排队/座位；档口及饭桌从正常布局编辑购买/放置，真实工资状态同一员工管理。新版本必须实测买料、换架、招员工、厨师到站、普通收银及热食订单、取餐座位、实际连带、超时取消、存档。若某段尚未验证，明确边界并不把v11称完整。

## 035B 顾客旅程增量设计（54b084d，实施前）
显式新 customer foodMode=prepared-food-v1 / customer schema4，外档v11由根接入；v9/v10 schema3 不带 food 字段，严格拒绝错配。每个顾客 foodJourney 为 null 或 stationId/recipeId/dineIn/mealPaid/addonOffer；现有购物状态原样，增加走到档口、候餐、取餐、候座、走座位、堂食、走连带商品状态。注入结构化 CustomerFoodServicePort 与实际提交几何的 CustomerFoodJourneyTargets（稳定 route pointIds），domain 不依赖 application。FoodService先逐分钟 advance，customer 处理同分钟；当前移动脚位优先读取本分钟已提交的实时 crowdPosition，不以目标冒充到达。真实预算内 TUNING 45%有库存菜单意图；菜品概率由 FoodService 和实际空座决定，正餐优先堂食。不足材料回落普通商品；无站不消费额外随机。订单柜台独占，走到后 requestMeal；成餐后已有 reserve 标准订单入原 FIFO，已有 CheckoutService唯一收银，首次付费才加 served；回真实取餐位，真实 service 分配座位，抵达才开始进食。堂食完成后按真实意图及可用商品走货架方向端口，实际 selectAddon 后单独标准预留、FIFO付款但不增加第二次顾客成交人数。支付后取消/超时不得逆转收入、一客一最终评分，FoodService奖励与局部装修共享有界调整，终态 finalize。关闭营业前未付款候餐取消；已付继续完成领取/用餐，超时按既有服务终止且不重复计费。所有新增状态严格校验、food snapshot与顾客关联校验在两域均恢复后进行；测试实际生产经济、真实图点和统一时钟，非孤立伪交易。几何/B其他工作由独立worker，根负责v11与时钟接线，顾客修改独立提交。

- 035B 真路径初测：已完成1笔热食销售/取餐，但桌位在跨店路线另一端，collect+5分钟同时用于等空座和走向已锁定座位，5分钟不足实际行程；区分5分钟候空座、锁座后18分钟内到席（TUNING，有界且占座预留）；不加快脚位、不传送。

- 035B 逐分钟轨迹证据：第一位热食付费顾客 t626 取餐后，真实细格路径 t644 到 (680,392) 餐位，t645服务先判18分截止再验实际到席，错误拒绝。座位分配时优先实际路程估算、走位期限=ceil(剩余真实路径/64)+8分拥堵余量，封顶60；没有估算的独立调用保持18分缺省；到席先于同分钟截止判断。

- 035B 实测堂食6分钟后到真实货架取水、真实生成加购订单，但跨店向收银路线18+分钟耗尽连带购物共用耐心。加购选取耗时按已设耐心，上架选择完成后结账另按该顾客正常耐心；有限两段，不自动成交或忽略等待。

- 035B 真实连带订单最后瓶颈：二次结账顾客 x648,y72 与前一位已完成离店顾客 x680,y72 正对窄通道相互阻挡。现细格移动在节点无替代路径时无法后退。显式food-v1允许只在前方阻挡且新路线无解时，安全后退一个已走通路短边，余下时段保留目标，给对向离场通过；原v9/v10保持旧模式。

### 035B 顾客旅程阶段验收
实际已提交合法热食柜+餐桌、真实16px路径、真实原料采购/制作/标准预留与 CheckoutService。静店测试仅 spawn cap=1（不改生产默认或经济、几何、时钟），700游戏分钟7到店、4热食付款+4连带付款、served=4，6最终评级、0队列超时；追踪所有旅程阶段及真实最小脚间距，取餐中断档并确定性继续35分钟。正常客流保持生产配置：26到店、最多6位同时在店、1热食销售并真实入座6分，3总served、3队列超时19耐心离店，未成交连带订单是拥堵的真实结果。关店中途制作安全取消，未产生付款并清理所有访问。测试 worker 是被固定在已验证实际员工端口的 fixture；真实员工调度和互动 H5 由根v11集成验收。不能把静店实验视作默认商业平衡或宣称实际H5已验。

## 035B 实际经营客流/耐心改良（8c43309，实施前）
基线生产v11真实员工+配桌+热食柜测试：700游戏分钟34客入店、2普通成交、3次热食意图；t682→705和t1000→1029长路拥堵到不了档口而超时，最后一位t1170点单、1174成餐、1178进入实际收银，1180测试末仍未完成。不能以静店成功替代默认经营。先调整仅v11：每次实际目的地的新路段按64px/min估计合理正常行走时间（每段最多30分钟）加入有界 deadline；等位/占路、制作、选购、真实排队不享无限延时，仍记录等待扣分。热食点单等待可保留意图在原浏览点等待可用柜台站位，而非柜台稍忙就隐形放弃需求；真实到达才请求制作。普通架、餐后加购、收银路按同一思路；热食制作期限在实际点单时计基本耐心+最长真实收银路，既不瞬移也不绕过FIFO。v9/v10不改变。如仍持续过度饱和，再测试可调峰值在店4人（不是静店1人）；真实布局和生产员工路径不换成fixture。旧存档数据不访问或迁移，独立测试。

- 单独正常路程修订实测35入店、4总成交（1热食）、队列超时1，热食已真实取餐，但就座路径 t1053→1079 在狭窄通道累积23分钟堵塞，无法入座。小铺拥挤上限6会令全部通道长期饱和；v11 TUNING小铺同时活跃上限4（包括离场角色），不是静店1，保留实际概率、员工、自身步频、库存和交易；v9/v10及更低测试配置不变。

### 实际统一 v11 客流修订验收
700 游戏分钟、截图布局保持原本合法热食柜/餐桌、员工真实招募到岗制作与原有现金收银：26人入店、同时最多4人、4位成交顾客（含2份实际热食付款、两次实际取餐，1位到真实座位并用餐），16耐心、2排队、4缺货离店；试验小铺平衡仍有明显拥堵。进制/付费堂食快照分别严格恢复，对每分钟所有顾客最小脚位间距32与实际座位12px内作断言。独立真实业务静店和忙店测试、v9旧档路径测试均通过。未来扩容后动态提高入场容量、不同布局/员工/客流调优仍待正式平衡；本次不统一改全局配置或引擎。

## 联合实现和验收（16:42，NEEDS_REVIEW）
- 035A 生产真实顾客：独立 v9 18035/web-mobile，桌面/横屏实测180分钟11到店3收银、最大5人、32px最小采样间距、6离店评分；有客不许确认装修。实际正常收银交易、真实上架、刷新存档一致。中央岛台、普通双面、单/双面冷柜为3稳定现有容器换型；冷柜当前饮料品类限定与临时几何/旧图，不声称冷链保鲜/电费。
- 035C/036 v10 18036/town-shop-036：店内装修/音响、真实双员工管理，环境/工资/合同/阵容统一快照；真实招聘 UI、员工真实补货和收银、次日调薪、恢复桌面12/12+触控7/7；环境桌面与触控各9/9，Lv2升级后合法无额外费用挂件，原有原创主题实际音量覆盖状态可用，未耳听验证；其他四个风格无音源明确不可播放。独立v8实际存档复制到新隔离profile继续3/3，原档未改。见 evidence/TASK-036-actual-management、TASK-035C-browser。
- v11 18037/town-shop-037：同一经济/工资/商品和真实顾客旅程，24商品增量（19可批发、5成餐只能制作），正式热柜¥80、真实点餐/取餐/厨师站位，餐桌设计4席实际可达2、旋转吧台设计3实际3。最终真实桌面、横屏、旋转吧台各11/11及实际采购6/6＝39/39；9.50招聘、分配厨师实际到站，原料随真实采购进入仓库；食材/成品/损耗/标准Checkout统一。真实统一默认700分钟仿真26人到店、峰值4、4独立成交含2笔热食、1人真实入座堂食、16耐心2排队4缺货，制作中及已付堂食中完整v11存档恢复。专项低峰（单客fixture、非默认客流）真实业务4热食和4连带第二单、35分钟恢复一致；默认真实拥堵可导致连带取消。实际生产初版浏览器有零热食成交的失败证据，之后修正真实正常旅行耗时与等待分离、小店峰值4（试验参数），不抹去失败记录。实际最终H5售卖/取餐/座位链的复验单独记录。
- 正式休息、实发工资、期望薪资、次日工资、欠薪及积极性/信任、真实任务效率（移动补货制作/收银锁定时长）、招聘两位员工及互斥岗位。真实高薪两日发工资、工资事实触发人物对话、回应仅改变剧情关系信任、保存还原，实际v11浏览器6/6。事件工坊独立版本 /studio-036/，剧情预览独立18038，不碰正常档；新增低薪/信任/积极性条件，核心与编辑器校验。玩家可调工作岗位/休息，具体班次时段编辑与更多招聘候选、真实第三员工和独立服务岗位后续。
- 根最后Creator3.8.8构建完成（CLI退出36但明确finished且HTTP200），合并核心143文件989/989、core/full tsc、14 OpenSpec通过。旧18020–18030、18035、18036保留；新food-v1配置指纹隔离，18037新档（旧v8/v9/v10继续可使用原入口，拒绝不兼容跨配方强行导入）。尚未做微信/安卓真实设备或用户主观验收；正式画面仍使用像素旧素材/几何占位，冷柜实际制冷和耗电、其他音轨、更多工位/真正排班/进一步经营平衡均后续。

16:43–16:49 最终版实际浏览器补充：真实外带完整链14/14，用户真实装修换架后采购19×5含全部8种原料，招聘厨师到实地(552,312)，真实顾客11热狗t828点单、829制作、833出餐、849付款¥6.50、852实际取餐、香肠面包各扣1，真实存档刷新保留；无页面/网络异常（统一时钟加速，不伪造业务）。见 evidence/TASK-035B-final-cook-h5。
实际桌与旋转吧台另两个真实H5情景都成功点餐/支付/取餐但出现no_seat：顾客11面条¥12.50，854取餐，851付费，行走去席后约881/880到期限，未坐下。桌/吧台都已验证合法可达座位，但该具体人流下没有实测入席，记录真实放弃而非虚构成功；核心统一运行的默认流量不同序列实际有堂食成功，低峰fixture实际连带付费。明确后续需要调试/观察真实逐帧客流和布局阻塞（左侧餐桌合法、实际路程更短：grid15/22旋90，10–12分钟 vs 东侧约18）。不直接取消碰撞或无限等位。真实桌/吧台失败证据均保留。最终 H5 员工薪资事件 6/6、设施/采购39/39；v11整体能玩，用户主观验收和正式节奏仍需打磨。
