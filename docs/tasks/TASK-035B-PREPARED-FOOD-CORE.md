# TASK-035B · 正式热食交易与服务内核（实施前）
2026-12-30；基线 a22d6d0，按 TASK-035 根 OpenSpec 拆分。035A负责真实顾客/空间/队列，036负责员工；本分支只修改同一经营核心、独立内容增量和餐饮状态机，不碰共用 Runtime/save/CustomerStoreSimulation/EmployeeAutomation/布局/UI 主入口，不改旧 JSON、旧档和原型。
## 方案与契约
- 新模式显式 `withPreparedFoodConfig(base)`: 在已验证基线 ConfigRegistry 上用与正式 JSON 同一 parseItems/parseCategories/parseSuppliers 等校验增量，交叉验证 ID/类别/设备/供货互指、recipe成餐/原料引用；基线配置不可变、旧快照指纹/价格集合不变，餐饮增量进入正常 computeConfigFingerprint。新模式独立存档 section schema，根根据外档版本选对应 config，严拒不匹配。
- 新增原料、成餐、纸巾的真实SKU；用现有 market 采购原料及纸巾，成餐没有供应商，不允许上架普通材料、熟食不允许转仓/上架。实际热食柜台使用既有稳定货架容器的合法热食换型（category_prepared_food），价格配置 TUNING。食材库存由现有仓库扣，成餐由实际柜台一份库存立即独占预留至原有 SaleOrder；普通报价不能出现可供购买的成餐。
- `beginFoodPreparation({orderId,recipeId,customerId,containerId},time)` 原子扣除配方原料到在制成本记录；同ID参数不同拒绝、重复始终不再扣。只允许热食配置容器、真实配方。实际柜台容量和类别复验，`finishFoodPreparation(orderId,time)` 原子入柜并创建预留标准 SaleOrder（同一订单由既有 CheckoutService 走收银、同一 sale 账本和资金）；`cancelFoodPreparation(orderId,time)` 在制耗用/已出餐取消均一次非现金 food_waste 账本，实际库存扣减，未开工无经济交易，已付不可取消；通用 cancelSaleOrder 检测成餐特殊取消，优先传真实 gameTime，未传则使用最晚实际制作时间（明确兼容兜底，根应接真实时点）。不发影子资金，不重复收入。库存估值包括未出餐且未损耗在制成本，日报真实非现金损耗单列，不称虚构毛利。交易记录可复验的原料/成品/时间/状态/价格/成本引用，restore 严查状态链及 ledger 对照，旧经济 v1 按原语义。
- PreparedFoodService port: getStations真实 stationId/containerId/顾客点单点/员工工位/取餐点；getSeats真实座位稳定ID/位置；getWorkerOffers真实唯一ID/工位/到站/可用/效率；getCustomerPosition实际逻辑世界坐标。不调用独立模拟顾客或 path。requestMeal仅到点实际访客、实际预算与菜单/耐心；FIFO下一位可用且到站员工才开工，分配后同一人/台不能重复，实际工作时长、离职/调岗前开工取消、耐心超时；getVisits/getReadyOrders 暴露真实标准预留订单供035A连结现有队列。notifyCheckout须存在已完成sale，collectMeal须到实际取餐点，之后可竞逐唯一座位；到座才记实际堂食、计时、释放。真正坐过才生成基于稳定顾客ID的饮料/纸巾意图，getAddonOffers读取真实货架与剩余预算；reserveAddonOrder须实际到所选架的交互点并创建标准额外订单，035A完成二次收银，未经过实际路径不能扣钱。每客仅一份餐、不重复登记满意度；提供有界调整供035A离场一次评分。restore严格校验真实经济交易、引用、时序、工位/座位互斥、唯一顾客。未来实际场景接线由根负责。
- 菜单权重根据实际空座/候座调整正餐偏好，随机源由上层提供；原型参数 TUNING。餐桌/吧台占地与实际路网由根接入。
## 验收
核心单元/整合测试：配置基线不变、增量指纹不同；真实采购扣款、做餐扣仓及在制成本、收银一次收入/成本，已开工取消/已出餐取消一次损耗，重复/失败原子和真实恢复、拒绝非法伪造记录；实际位置与员工到站、FIFO/超时/取消/多人互斥、座位容量及附加预算/缺货/实际收银、恢复与已有账本一致。全量 core 与类型检查；真实 Creator/H5 遗留到含035A/036/035C整合。无UI、真实路径或微信真机结果不冒称完成。

## 已实现证据（核心阶段 NEEDS_REVIEW，2026-12-30 16:18）
- `PreparedFoodCatalog.ts` 显式增量：5种配方、8种原料、5种餐品、1种纸巾（餐用饮料沿用真实瓶装水），旧配置10件不变、扩展24件；`extendGameConfigMerchandise` 复用正式3个集合解析与引用检查，内容版本后缀和指纹自然变更。旧档 v1/新档 v2 独立匹配。
- `ShopEconomy` 实际原料采购、在制/成餐状态与幂等、原有柜台库存/标准 SaleOrder、现有收银交易、损耗账本，日汇总单列 loss，净收益扣除真实损耗。实际采购840分，关东煮成本280分，真实结算750分，重复不加钱；取消两份产生560分损耗，无现金流/无虚构收入；严格坏档拒绝。
- `PreparedFoodService` 真实坐标端口、员工独占与工时，FIFO/超时；同一顾客标准收银后实际取餐点、座位坐标独占与计时；实际坐席后确定性连带意图、真实货架选取和第二单正常收银。测试实付追加350分并且第二单幂等；已支付未取离场不退款/二次收费；保存恢复时与同一经济快照交叉检查；体验调整保留到实际唯一离场评分后 finalizeVisit。第三方无实际座位/路径/工人时服务不上演，不冒充生产UI已接线。
- 专项10/10通过，`npm run typecheck:core`通过，全量`npm run test:core`134文件/945测试通过。尚未生成 Cocos 新脚本 .meta（需真实编辑器运行，本机独立 worktree 未开启；根合入后的真实 Creator Build 生成），未运行真实游戏/微信真机；后续接035A/036和实际布局/UI运行时，并真实场景、存档与服务验证。

### 035B-Cook 员工到站适配（实施前，基线54b084d）
- 用户要求真正员工制作，不凭勾选或伪造收入。新增显式 EmployeeTask cook，仅拥有真实 EmployeeCookPort（getStations/getWorkerAssignment/interruptWorker）且存在可达合法 workerPoint 的物理员工可分配；已有默认员工配置、v8–10旧档没有工位 port 时不允许 cook。根在新正式餐饮版本显式提供 port，调用 roster.getFoodWorkerOffers；服务唯一负责耗材/订单/收入/取消。
- EmployeePhysicalWork 复用真实四邻 BFS 16px/32px 净空，以 PreparedFoodSpace station.id 与实际 workerPoint（必须精确在已提交可达格）作为目标，新增 to_cook/cook_setup/cook_ready，准备1游戏分钟且受真实速度倍率；仅实际到位、在岗、同一 station.id/point 未变才发 offer，available=无当前制作指派，efficiencyBps 来自 EmploymentService cook skill/积极性/体力。前往/准备消耗体力，真正制作期间消耗体力，闲站恢复。
- 快照仅在三个 cook 阶段新增 targetStationId；旧 work shape 完全不变；cook restore 仅有 port + 有效工位、真实精确位置/路线终点/净空时接受，未分配到位/blocked 不提供 offer。布局提交重新检查工位、清任务，下一分钟重路由；不存在工位不工作。根统一存档新增版本/工位 provider/验收（本分支不改共用 Runtime/Save）。
- roster 初期唯一 cook，其他岗位既有互斥；在忙碌收银时不换岗；正在制作时显式调岗/休息/离职需经 food service interruptWorker 安全处理同一未付制作损耗，不退款/不重扣；没有安全接口则不可手动移走忙厨师，自动换班/离岗自然下个服务 tick 缺席取消。同步真实角色、配置薪资，无额外工资。招聘初期仍优先 restock/cashier/consultation 空岗，已有工位才允许 cook。
- 验收实际配置真实采购、真实路线每段合法、到站前 offer 为空、准备结束后才可作餐、技能倍率，旧模式拒绝，cook 在途/到位快照恢复且工位缺失拒绝，人员调岗安全取消一次。正式 H5 由根整合真实空间和食物顾客服务后验证。

### 035B-Cook 核心实际验收（2026-12-30）
- EmployeeCookPort 与 EmployeeAutomation（最后参数 port）、EmployeeWorkRoster（capacity=2 后 port）接线；roster.getFoodWorkerOffers() 仅 actual cook_ready + exact workerPoint + onDuty，有真实在制指派则 available=false，真实岗位状态“制作中”；技能/体力影响真实工时速度。Cook role 只在可达实际工位 enabled，0/90度均走真实通道。旧物理/旧快照无 targetStationId 形态不变，拒绝无 provider 的 cook。直接切岗、休息、离职经服务安全 interrupted, 无独立财务交易。
- 3个新增集成 tests，使用 B 已真实实现 resolvePreparedFoodSpace（c09d1ee 独立测试基线），找合法热食柜台0/90度放置并严格恢复 committed layout；实际生产材料通过统一采购。逐段检查净空32，未到位没有 offer/耗材；实际准备后到点才开工，员工体力/剩余工量真实减少。转岗位立即取消实际在制单（food_waste一次，sale零）；真实完整制作产生标准预留单，再走标准收银成交一次。实测中途/到位恢复精确，缺 provider 或工位拒绝，移除站位立即不给 offer。此处顾客到点与订单是明确的测试 fixture，不假称整套真实顾客UI验收。
- 独立 full core 140 files / 972 passed，核心 tsc passed。根仍需合入实际布局 provider、顾客流程、v11 保存与 H5 入口；本分支不改 Runtime/Save/Bootstrap，正式玩家体验须实际 H5 验收。
