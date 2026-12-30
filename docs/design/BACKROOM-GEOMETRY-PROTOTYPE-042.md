# 042 独立几何原型（实施前）

只限纯TS候选派生与测试，不改正式保存、Runtime、StoreLayoutService、导航/UI或配置。依据根 TASK-042 文档：已有 coarse80 placement、16px canonical。候选原始布局 snapshot仍v4，zoning与warehouseFixtures分开传入，绝不将原型输出当可保存v5。派生边界在粗格行线，16px厚真实水平隔断，80px单格开口默认；门两侧各一格keepout，顾客不准进入整个后场。80px是否有可通行64px走廊以现有真实nav和轴线裁决。墙只由派生结果创建，customer mask是额外访问禁止区域，不是实体碰撞，不作用staff/player。

使用同一实际 StoreLayoutDefinition 静态副本：移除旧前场storage_rack，添加partition及原型实际储位/仓架碰撞；customer副本仅追加后区mask。复用 StoreAccessibility、DynamicCustomerRoute、CustomerRoutes.findCustomerRoutePath，必要时对生成边做真实扫掠 clearance 检查，不重写寻路。旧顾客 report 必要 storage 必达规则不适用customer，唯一忽略customer storage issue；staff完整校验。员工与玩家共享物理路；证明实际入口→门后→仓架可达，不等于正式角色已接新图。角色位置不能从最近点穿墙。顾客所有route节点及边禁止后场，服务端点不能跨区。真实布局所有售卖架、收银/队列与入口仍必须通过正式规则。前区稀疏use仅retail、checkout、dining、shared；shared可混搭；后场原型货架只在后区，不新增虚拟售卖容器。初期不声称热食工人/休息设施真实派生；涉及前场目录中的现有 dining 设施使用规则，实际入座与厨房后侧需后续正式接线。

独立仓储设施 prototype baseline40、小架40、大架80，实际占1×1/1×1/2×1粗格，旋转朝向与真实 access point。只允许一个真实基础设施、每个实例有唯一ID；拒绝跨区、门keepout、撞实体、越界、未解锁、重叠，所有设施access有真实staff可达点且边安全后才汇总有效仓容量；统一仓老库存总数量（含已预留，不造副本）超过候选值时返回错误，不删货、不修改任何输入。初期纯候选，无资金、收费/提交或持久化逻辑。本轮验收实际8×7前4后3（42.9%后场）若可容纳三真实售卖货架、固定收银/入口与容量，及8×8等配置差异；如果不合法须保留真实拒绝并找另一布局，不能偷删原有架/虚构可达。
