# TASK-007B — 顾客可视化、真实预留与排队系统

| 字段 | 内容 |
|---|---|
| 状态 | **IMPLEMENTED_PENDING_REVIEW**（2026-12-19 连续开发授权；前置 TASK-006B 已实施，待统一审查） |
| 授权 | 制作者连续开发 TASK-006B→008B；架构师详细任务书见 docs/design/CUSTOMER-SIMULATION.md 与本文 |
| 边界 | 真实顾客进店/移动/浏览/选购/真实预留/FIFO队列/离店；不实现正式收银、收入、员工或咨询 |

## 进展
- 已建立独立任务记录；实施中，未完成前不标完成。
'

## 阶段实现（连续开发）
- 路线配置与避障：customer_routes.json / CustomerRoutes.ts（入口、出口、3货架选购、3队列、等候点、安全边）；解析拒绝未知/重复/障碍/穿障/不可达；提交1c89865。
- FIFO队列：CustomerCheckoutQueue（容量3、途中占位、到队首才可服务、离队前移、快照校验）；提交df05416。
- 逻辑移动：CustomerMovement（64单位/游戏分钟、分段可复现、不瞬移/不穿障、行程严格恢复）；提交5202686。
- 真实门店顾客模拟：CustomerStoreSimulation（路线移动→浏览→到架→复验售价预算可售→ReserveSaleOrder真实预留→FIFO前往排队→超时CancelSaleOrder释放→出口离店）；ShopEconomyCustomerGateway仅适配既有经济用例，不改收入/资金；v2快照含位置/路径/订单/队列/等待，可经gateway核对订单归属和商品数量。集成测试2项：真实预留2瓶锁价、预留不变资金/无销售、无人收银超时取消、单次/分段一致、空货架无订单离开。
- 尚未完成：Runtime替换/真实Cocos顾客节点/跨场景表现、多顾客竞争与队列满重试/离队前移综合测试、007B完整实时流程/构建验证。后续007C/007D/008等未开始，不标通过。
''

## Runtime 接入与首个H5实测（02:25）
- customer_routes 已进入正式 manifest 配置集合，经 ConfigValidator/Registry 加载并暴露 `getCustomerRoute`；配置测试与validate通过。
- GameRuntime 切至 CustomerStoreSimulation + ShopEconomyCustomerGateway；GameBootstrap统一推进、CustomerWorldView挂到WorldView根节点按逻辑位置/状态更新灰盒圆形与“逛/选购/候账/排队/离店”标记；CustomerDebugView显示新阶段并明确“排队测试阶段，正式收银将在TASK-007C接入”。切出场景销毁当前表现节点，回店由持久模拟重建。
- 首次H5构建发现 `[...Map]` 经Cocos ES5转译错误导致CustomerWorldView.sync读取undefined.isValid；已改Map.forEach，重建H5 02:25:21 success，无运行异常。
- 真实最终H5加载32秒观察到空货架下2名不同颜色顾客节点进入/浏览、随后“离店”离店状态，玩家/库存/资金保持；验证路线节点位置更新与移除。已知灰盒外观问题：顾客进入路径x=480与玩家出生点/静止位置重叠，多个顾客及标签会在门口/出口短暂叠绘；无实体碰撞按任务允许但信息可读性后续应处理。
- 微信包及真实采购/上架后的到架预留→排队H5全流程尚未最终实测；多顾客竞争/满队候补/离队前移综合自动化待补。不标最终完成。
''

## 02:37 更新
- 修复Map迭代转译缺陷后H5 02:25:21包无运行异常；实际观察到2名灰盒顾客进入→浏览→离店，节点位置/状态标记更新。仍存在入口与玩家重叠及多顾客标签叠绘的外观债。
- 配置再扩展 `checkout_rules.json`、`scanPaymentPreferenceBps`（四原型学生6000/居民3000/上班族7000/节俭1500 TUNING）；manifest/Validator/Registry正式校验并通过。
- 正式收银已接入并替换正常入口试营业流程；核心仍为IN_PROGRESS，待补多顾客连续队列与最终微信/端到端验证。
'
## 03:40 长链路缺陷回归
- 多营业日模拟暴露并修复：多货架同SKU购买报价须按 `itemId+containerId` 匹配计划锁定货架；进入 `serving` 的订单不再被候队耐心超时取消（否则CheckoutOrder被取消导致收银台卡死）。详见 TASK-007D 与 BUSINESS-BALANCE-SIM-2026-12-19.md；新增长时600分钟服务与多日模拟回归。


## TASK-008C 实测补记（2026-12-20）

- 新局采购并一键补货后，在员工待命、玩家在店时实际观察到真实顾客到店→浏览/预留→`排队`（H5 地图截图可见 2 名 `排队` 节点，倒计时/队首由统一 CheckoutService 接管）；收银界面显示“等待顾客1人·已完成0笔”。
- 14日×12种子自动模拟逐分钟走生产 CustomerStoreSimulation：到访/转化/缺货/价格过高/排队超时均有统计，无非法状态。仍待人工确认全部边界和微信触摸；状态统一记 **IMPLEMENTED_PENDING_REVIEW**，未升 DONE。
- 证据：[12-customer-queue-1280x720.png](../evidence/TASK-008C/12-customer-queue-1280x720.png)、[15-checkout-queue-awaiting-1280x720.png](../evidence/TASK-008C/15-checkout-queue-awaiting-1280x720.png)、[TASK-008C](TASK-008C.md)。
