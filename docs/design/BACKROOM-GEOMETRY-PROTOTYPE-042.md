# 042 独立几何原型（实施前）

只限纯TS候选派生与测试，不改正式保存、Runtime、StoreLayoutService、导航/UI或配置。依据根 TASK-042 文档：已有 coarse80 placement、16px canonical。候选原始布局 snapshot仍v4，zoning与warehouseFixtures分开传入，绝不将原型输出当可保存v5。派生边界在粗格行线，16px厚真实水平隔断，80px单格开口默认；门两侧各一格keepout，顾客不准进入整个后场。80px是否有可通行64px走廊以现有真实nav和轴线裁决。墙只由派生结果创建，customer mask是额外访问禁止区域，不是实体碰撞，不作用staff/player。

使用同一实际 StoreLayoutDefinition 静态副本：移除旧前场storage_rack，添加partition及原型实际储位/仓架碰撞；customer副本仅追加后区mask。复用 StoreAccessibility、DynamicCustomerRoute、CustomerRoutes.findCustomerRoutePath，必要时对生成边做真实扫掠 clearance 检查，不重写寻路。旧顾客 report 必要 storage 必达规则不适用customer，唯一忽略customer storage issue；staff完整校验。员工与玩家共享物理路；证明实际入口→门后→仓架可达，不等于正式角色已接新图。角色位置不能从最近点穿墙。顾客所有route节点及边禁止后场，服务端点不能跨区。真实布局所有售卖架、收银/队列与入口仍必须通过正式规则。前区稀疏use仅retail、checkout、dining、shared；shared可混搭；后场原型货架只在后区，不新增虚拟售卖容器。初期不声称热食工人/休息设施真实派生；涉及前场目录中的现有 dining 设施使用规则，实际入座与厨房后侧需后续正式接线。

独立仓储设施 prototype baseline40、小架40、大架80，实际占1×1/1×1/2×1粗格，旋转朝向与真实 access point。只允许一个真实基础设施、每个实例有唯一ID；拒绝跨区、门keepout、撞实体、越界、未解锁、重叠，所有设施access有真实staff可达点且边安全后才汇总有效仓容量；统一仓老库存总数量（含已预留，不造副本）超过候选值时返回错误，不删货、不修改任何输入。初期纯候选，无资金、收费/提交或持久化逻辑。本轮验收实际8×7前4后3（42.9%后场）若可容纳三真实售卖货架、固定收银/入口与容量，及8×8等配置差异；如果不合法须保留真实拒绝并找另一布局，不能偷删原有架/虚构可达。

## 已验证的实际候选（未联入正式运行）

新文件 `assets/scripts/domain/layout/BackroomGeometryPrototype.ts`：
- `deriveBackroomPartition(snapshot, definition, zoning)` 返回 typed partition/issue；真实80px placementGrid（canonical16px仍旧），整行面积比、16px实体墙、80px门、前后80px门净空和合法稀疏用途。没有保存profile/JSON或修改输入。
- `validateBackroomPrototype(snapshot, definition, zoning, racks, currentWarehouseQuantity)` 返回 typed success/failure；依据候选实际移除前场固定仓、真实加墙/仓架，派生 physicalDefinition（玩家/员工）、customerDefinition（另加后场禁止通行mask，**绝不能给玩家碰撞/视觉遮挡使用**），共享现有 `buildStoreAccessNavigation/validateStoreLayoutAccessibility/buildDynamicCustomerRoute/findCustomerRoutePath`，使用同份实际矩形和存量模块/固定收银台。筛选既有 staff route 边以32px swept clearance、顾客 route 8px swept clearance；不创建第二套寻路算法。全客户三真实货架/3队列/等待/出口、员工全部前场服务格及后场实取放格均通过。这是独立验证视图；staffRoute借用原顾客route的节点结构，不应送入顾客simulation，也不等同于正式员工物理模式。所有mask/仓架矩形为候选数据，不写入正式定义。
- 每个真实原型仓架只能在后场、完整格、旋转后真实占地、取放面/实际staff reachCell 不在门净空、唯一实例；base40恰一，small40、wide80均真实装置容量。全部合法+可达才聚合到统一仓容量并严格拒绝超过总库存，含预留件数的总量由调用方真实经济读取。本轮没有支付、仓库实例化、逐架库存、安装/撤销和运行中合并。定义可借用旧StoreRuntimeRegion派生实际玩家碰撞与仓入口，正式系统未接此参数。
- 8×7前4后3=32/24格、后场42.857%，界线y352；x160..480、560..800墙，y344..360；门x480..560宽80，keepout x480..560/y272..432。三个售卖容器ID与旧实例ID全部保留，合法原型布局**主动换成三小架**，并非自动迁移现有玩家装修/库存能力：零食小架(0,0) rotation270，日用品小架(1,2) rotation0，文具小架(4,2) rotation0（均零基 coarse格）；现有固定收银/入口不动。原默认摆位跨区，不隐式移动/删除，用户旧档须另外做迁移/重摆。
- 后架base(0,6)40、小(2,6)40、大(5,6)80，均朝南；实际汇总160，当前100时余60；161件明确拒绝。原导航可达格staff 483、customer 218，后者全在y352以南。员工从真实入口到仓三个reach路径55/45/42个 route节点（含起止，不能直接当作时间/米数），每条边 swept32。原玩家扫掠 `sweepPlayerMovement` 实测沿门中线(520,312)→(520,392)及反向均通过；同向试穿左墙(440,312)→仅(440,334)停止。原 StoreRuntimeRegion实际库存交互点派生到后场base真实取货面。顾客路所有边 swept8且所有实际路径节点 y<352，前场全部服务路径保留；staff路径仅作为纯候选验证。
- 门前后塞柜拒绝；真正保持门格净空但在后场row5摆满实体柜时，员工不能到后排仓架`behind`、`strip_2`，真实路径校验报WAREHOUSE_UNREACHABLE，不把不通的仓架计入容量。用途错区、收银服务格错区、重复ID、未解锁空间、超量和不合法分界均拒绝，无改输入。
- 扩建后8×8前5后3后场37.5%真实合法，base(0,7)40、旋转90大架(7,6)80，旋后x720/y512/80×160、取放 x694/y592，真实容量120；满120允许，锁区拒绝。旧 v4 及外坪保持原状。

## 验证和剩余边界

专项 `npm run test:core -- --maxWorkers=2 tests/unit/layout/BackroomGeometryPrototype.test.ts` 5/5，core typecheck通过。以下阶段仍待正式设计/修改：严格持久化新profile、真实layout草稿原子提交/撤销及收费、仓经济容量和旧等级加成分离、真正客户/员工/玩家双路工厂与保存、人员/热食/休息槽交接、隔断视觉遮挡、实际 H5桌面/触屏操作、旧档安全迁移。现有货架正面基础服务以真实旧规则验证，热食真实 worker/order/seat 的拆分需后续独立接口，本轮不声称后厨/员工休憩效果可用了。

完整core回归（worker≤2）155个文件、1051个测试通过，4个显式 opt-in 审计文件/测试跳过（预期），19.22秒。未执行正式Creator构建/H5，也未生成额外美术或触碰用户档。
