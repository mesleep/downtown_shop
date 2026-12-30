# TASK-046 员工外出采购 · 详细事前实施设计（只读审计）
基线 64bcc50，2026-12-30。用户需要把玩家耗费在实际进货路程上的时间转化为员工真实服务，给玩家腾出时间。先设计、待根确认；本轮未改核心、未增加正式岗位、未创建订单、未跑新功能H5、不读取实际档。与044预约营业/备货时段、045招聘UI协调，不占其共享文件。以下为可验证方案，不是已完成的功能。

## 1. 实际现状与依赖
|现有真实代码|已核查行为与约束|
|---|---|
| `domain/shop/ShopEconomy.purchaseStock` / `application/economy/PurchaseStock` |稳定 purchaseId，规范化唯一商品行，按正式 supplier.itemIds/Item supplierIds/商品等级/设备限制/基础批发价校验。事务内核真实仓剩余容量、Wallet.debit及入库、purchase ledger、idempotent记录；出错整单不改，重复ID同参数返回原结果，不同参数报冲突。没有预算冻结、商品待到货、跨地域运输或来货仓位预留。不能再建影子钱包/仓库。 |
| `presentation/shop/ShopUiController` |实际玩家市场柜台 UI 维护purchaseDraft及 ui_purchase_N，getPurchaseView查真实库存/报价/钱包/仓容量，提交前额外调用 `worldEvents.isSupplierAvailable`（世界事件暂停供货）再用 PurchaseStock；成功后清草稿。员工路径必须读同一世界事件，不能绕过。现查询部分 UI 展示可购数量按资金/仓位推导，并不替代真实商品等级、供应商等事务规则。玩家现有到柜台自己选购/提交不影响。|
| `application/work/ManualWorkRuntime` + `WorkScheduler` + `WorkClaims` |当前资源有 cashier/restock/consultation/cook/rest 等（调度政策普通岗位集合并非所有角色均可通用执行，新增必须真正接線）；WorkClaims按actor、jobKey各唯一，claim/engaged/draining/release唯一资源锁；执行器 observation 有valid,engaged,progressed,safeToRelease,completed；调度只有分钟命令，不直接产生收入；排空收银/补货会走安全release。正常调度按员工主备岗位自动选择 job。当前没有采购job，也不支持临时指定员工订单；不能用第二个“外出忙碌锁”跟已有claim并行。 |
| `EmployeeAutomation` / `EmployeePhysicalWork` / `EmployeeWorkRoster` |员工实体位置/route当前只定义在店内布局坐标，现有phase到架、仓、收银、咨询、制作、C2休息槽；员工位置/路径/实际任务/恢复受严格schema和可达性，普通 idle/off-duty会reset路线，layout reconcile可能将不合法旧位纠正到最近格。不能用该行为把外出人员硬拉回店。需在新态外出期间切断店内work step并维持真实门线位置/区域旅程，实际归来再重新调度。现仓口/收银接入v17/18真实 后场，禁止在门外/前场隔墙结算。 |
| `WorldNavigation`, `RegionDefinition`, `buildShopRuntimeRegion`, `PlayerCollision.sweepPlayerMovement` |WorldNavigation持有主角位置和场景切换；不能使用玩家对象移动员工（会污染玩家当前场景、暂停token、输入）。可复用同份实际Region及swept碰撞纯函数，店内用同份StoreAccessibility 16px图，员工外部旅程自己的region/feet，不用装饰或出生点当瞬移捷径。 |
| `EmployeeEndurance` / `EmploymentService` |体力消耗依据实际活动，不按配置岗位；walking14单位/min、carry/load24、service16；80px/游戏分 base，速度乘4500–14500bps，最慢36px/min。canStartWork需当前phase可用且估计工作后保留容量10%，不足请求依法休息；已耗尽恢复/座位真实lease。当前固定班次工作许可、日工资于合同结算，不因员工无活动/外出自动减薪。需新增明确外出实际活动统计而非标成idle/休息或伪报补货，保持旧schema严格。 |
| `OperatingFinance` |原租金、雇员日工资实际支付和欠薪跟踪；采购使用原采购交易而非经营费用。工资同班次真实支付，外出仍是劳动，不产生免费额外工资、额外收入。无自动信用额度。 |
| `GameRuntime.advanceOperatingTo` |唯一时间每分钟 worldEvents/weather→food/customer/consult→manualWork.advanceTo/advanceScheduled→roster→checkout→finalizeScheduled（体力）→finance。暂停/场景切换不推进；不使用系统壁钟或 setTimeout 实际工作。员工外出应进入此链的单一执行节点并明确原先/之后同分钟的事务顺序。 |
| `GameSaveSnapshotValidator`, `GameSaveService`, `SaveSlotStore` |当前最新正式显式链到18（C2后场休息版本；并发044可能占用新号，最终outer版本必须根确认）。旧版本按原内容配置、稳定指纹、严格root section、读档重导出和跨域校验、主备slot独立隔离。不能给旧档偷塞采购或覆盖已在玩的v16–18。 |

## 2. 推荐第一个版本：手动委派，不做自动采购系统
- 玩家从员工管理点「派去进货」，打开独立小采购单：真实供应商、商品、数量、当前参考单价/已装架与仓数量、预计金额、预算上限、仓剩余、员工剩余班次/体力、往返预计完成时间、该员工离岗影响。默认限 `supplier_market`、一次一个员工/订单；这家批发部有真实市场柜台。确认前可调整或取消，不因打开弹窗产生任务。受托员工可在等待时继续当前有效工作，但必须先排空；不会默认抢服务中的其他员工。
- 用户明确选定员工，首版是一次性指令，不要让每个人主备岗自动出现永无止境的采购需求。无需先改长期岗位设置，也不允许系统自行购买/补货或加预算。将采购后续可选加入自动策略/再订货点作为单独设计；先做人工一次采购。
- 建议同时最多1个外出采购任务（店级采购lane唯一），可有1个显式等待指令；这不是仓位或钱包冻结。以后真实多个员工/任务才考虑多订单资源竞争。拒绝同一员工/订单重复点击、选未雇佣人员、休息强制/离职、班次不足、持有互斥任务未安全排空等，清楚反馈“结完这单后才出发”/“班次剩余不够”等，不直接踢人下岗。
- 订单最多若干有效不同商品行（例如20种，数量1–999；实际签总数受真实当前仓容量上限和预算），预算是明确硬上限，预估总量/总价实际由配置和经济得出；全有正整数、安全整数结果，供应商/商品/登记员工ID必须匹配。配送运力及分箱暂不虚构，显示“委派采购/统一仓到货”，不保证员工背着一百件的小箱视觉；如果想实现运力/运输箱限制需真实另定并测平衡。
- 商业选择核心：员工离店期间失去该员工的店内产能、消耗工资/体力、真实采购路程与买货资金，玩家可以买时间去生活/探索，不能瞬时补货。采购完成只入仓，仍需自己或真实员工现场装箱/搬运到货架，绝不隐含上架。

## 3. 资金/库存结算：明确采用到货付款，先不做冻结（推荐）
选用最小安全机制 **派单时验报价，市场到达时确认待交付报价、实际回仓验收入库才支付**，而不是在出门或市场到达直接调用 purchaseStock。理由：现有 purchaseStock 将钱包和仓一次提交，若在市场点击“购买”就调用必定提前到货；如果另造两账本/临时行李仓会产生多份可售库存和存档风险。首版 UI 状态和完成通知必须对应业务，明确「预算上限 ¥X，预计货款 ¥Y，返店入库才付款；钱和仓位尚未锁定；并发支出或仓满将整单拒绝」，不能称“货款已付/商品已到”直到真实事务完成。

|阶段|真实资金/库存行为|
|---|---|
|申请|同一正式供应商、解锁/设备合法性、`worldEvents.isSupplierAvailable`、估价按整数分求和，预计金额≤用户预算且≤当前钱包，预计件数≤实际仓剩余；否则不建单、不占员工。状态文案提示仅预估。|
|市场到达/办理时|同一当前供应商可用性和配货合法性再次校验；按实际配置单价重新计算，不允许超过预算；拒绝则空手按实际路线返，明确原因。成功只形成不可入架/不可售的订单意图和报价（待到货），不借记钱包、不改仓。固定5游戏分钟采购办理候选TUNING；玩家采购弹窗已实测暂停游戏，但代理员工必须占实际时间。|
|回店真实到达仓服务格|在未暂停且唯一claim、实际region/position/route/phase合法、无重复的统一分钟，重新检查预算、实际供应商是否按当前仍可提交、仓剩余和钱包。执行一次原 `purchaseStock({purchaseId:"employee_procurement_"+sequence,shopId,supplierId,lines},gameTime)`；由原真实事务按时校验实际价格、钱包、仓容量、采购成本/真实ledger和幂等。UI显示实际件数、金额、交易ID/到货时间，订单终态。若条件变差就整单拒绝，不部分偷买、不扣款、不补货，不销毁其他库存。返仓才叫到货，仓/架变化分别。货已写入不可抵消，不开放“取消退款”。|
|取消|等待/未出发：取消撤待单、不影响现有店内任務；启程后：请求取消，实际返店/仓或正常门口安全点后释放，其间无到货、无现金扣款，时间体力已消耗不退款；重复取消幂等。市场意向已形成但未真实采购事务仍可取消（“到货付款”契约）。成功/失败终态不可再次发送同一请求。|

真实费用/收入只来自经济ledger，日运营毛利还是已售成本，采购成本不能再计一次费用。若担心“员工带货回来但玩家把钱花了”的体验，下一阶段考虑**明确的真实预算/到货容量预留**：需在 ShopEconomy 层维护可证明唯一的资金hold/入库capacity hold，所有钱包支出（费用、升店、设备、装修、人工购买、其他委派）都需读可支配余额、所有采购读剩余含hold，报价与结算/取消统一释放，进档校验未结清hold/订单。不要只在UI减一个数字；该阶段范围大，先不开发。禁止v1虚报钱已预留或货已占仓位。

## 4. 物理外出路线、计时与员工状态
当前真正测量来自 `docs/evidence/TASK-041-market-travel/README.md`：两次官方039A0真实仓库→店门→OldStreet→Market采购柜台→返仓，57游戏分钟，约3863/3866世界单位，采购菜单实际暂停0游戏分钟；返仓后另13–14游戏分钟完成单架4件搬运。原041估的35+8过低。员工路线始点可能在收银/仓或休息点，且v17/18仓库在后场，不得定死玩家测的57min；员工80 ground px/game-minute 可变速（最低36），玩家等距操作不同投影、固定角点绕障和输入间隔，不直接换算同秒。应以实际规划剩余路长/speedBps逐分钟推进。估计最慢36px/min，3863/36≈108分单纯行路量级（旧图且非严格员工可走路径）另实际柜台办理/端口等待；以80速度约48分纯路程估量，同样不能当真实玩家/员工验收值。UI显示动态预计而非固定进货时间。

### 一次唯一、可存储的地域行程
1. 实际员工当前位置→店内入口/出口 staging：从 StoreLayoutService 真正物理 definition 及 StoreAccessibility 的32px clearance、16px邻格图，从当前位置连通路线。若在后场穿同一个门；员工出发前允许等待安全排空，不能teleport到门口。入口真实脚位、与真实 door 交互距离和启用一致才进入下一region。
2. 第一版外部地图可使用当期已验证的实际门/道路/柜台锚点和确定性有向折线。先写只读 `resolveProcurementRoute` 真实校验现有 `RegionDefinition` 的 door/spawn/interactionId、door enabled、目标区域及实际 sweep 每条路段满足员工碰撞宽度；路径不通拒派/重规划真实合法，不按硬编码距离假装成功。现玩家已测试 OldStreet: (704,856)→(704,690)→(1080,690)→(1080,355)→(1344,372)；Market:(136,416)→(530,416)→(540,331)→(650,340)。返程由真实市场门及 `street_from_market`、`shop_from_street` 登记目标衔接，不重复走出货门另一条捷径。**这些仅是玩家实际路线参考**，员工需要32px clearance及自己原速度沿所有段实测；若当前折线净宽不足，用现有安全几何/实际sweep寻找更安全的路点，不通过穿墙、抄近、不将场景加载失败当作行程前进。若Map无合法路线明确阻塞且不立单。跨区只在真实抵达合法门域后按已登记目标spawn转移，跨场景只扣真实交通分钟，不能把坐标差当距离。外出世界不依赖玩家当前加载哪个场景；玩家仍可到市场/独立购买。
3. 市场购买办理 (5min候选TUNING) 必须真实脚位进入合法供应商interaction范围、朝向不作为唯一条件；NPC不在目标就不能推进采购完成。商品清单报价、供货状态以世界事件当前值实查；无合法采购则明确失败并原路安全返。
4. 返回真实店门→实际仓库 `storageReachCell` 且真实后场access距离/线段清晰（v17/v18实仓），建议2min验收卸货候选（不是已测真实机制）后才实际提交采购；回店不等于入仓/完成。结束后角色保留真实仓脚位，不重新出生或瞬移至收银台。原主/备岗由下一分钟 scheduler 决定，未完成采购即使玩家关店、切场景也不会凭空消失。若管理员在途尝试修改layout/删除取货路径，现“有active claim不得确认装修”须继续约束，若不可达因其他事件也需有界空手返店及失败原因，不直接强制归位。
5. 最小模型同一 employee ID；店内physical work只用于本地脚位/当前任务。外出期间 authority由单一 `EmployeeProcurementJourney` 持有 `regionId,position,remaining route legs`，store state停留最后合法门内端点作为回环桥接，不能继续向店内服务公开“在场”，场景渲染若实际跟随外部角色需以真实region渲染（玩家不在该scene无需加载）。未接正式外景角色绘制时UI应明确“在途/市场/返程”的真实状态而不是假称已见NPC在街上。实际进入店门按登记spawn并恢复region，沿仓路径继续运动，不直接设置目的地。移动/购物/载货/验收逐分钟推进，剩余路径与脚位严格校验，暂停冻结。

建议phase union（订单而不是多个并行 job）：`pending_dispatch`→`walking_to_exit`→`outbound`(含街及市场 region)→`market_processing`→`returning`→`walking_to_warehouse`→`receiving`→`completed|failed|cancelled`。取消请求独立flag、故障reason和安全返回状态可以共享returning，失败/取消不得再触发成交。pending不占现有岗位，只有真实退岗后phase才进walking_to_exit。不得将计划中的“外出”标成已出店或将计划报价显示已到货。

## 5. 调度、班次、体力与在店状态
- 扩展 `WorkRole` 的显式采购`procurement`（新的 `isWorkJobIdentity` 规则如 `jobKey=procure:shop_main`, targetId=orderId）。采购指令不应被旧 auto policy 普通角色列表自动创建；建议 `WorkTickInput` 独立 explicitEmployeeRequests（每分钟只由采购service派生，不随UI不断重写）。绑定唯一 employee ID、稳定job/ref，Scheduler只在无同人活跃claim、合法且有指令时分配。若有现有工作，生成requestDrain并保留该工作资源直至真实完成（收银现有客户按原价实际结算、上架批次在合法阶段处理/取消、真实休息椅lease按原规则释放），不是直接改task；pending时不接下一组常规岗位。已领procurement claim期间主/备岗策略更新不因role不在old policy就剥夺其claim，原岗位设置保留并在真正返仓释放后自然重新评估，不虚假“自动回到收银台”。
- `observe` 采购分支：valid需订单与actor/jobKey/当前mode一致；engaged从实际离店行程开始、progressed仅每分钟真移动/办理计时/验收进度；safeToRelease=实际已返店安全位置且订单无未结算操作，completed=真实终态。出发前等待可以取消，出发后drain/cancel只推动返回，外出不得把观察标成completed以释放claim。对 `advanceScheduled` 命令处理的 `adoptScheduledTask` 现有 EmployeeTask union只有室内任务，采购用明确新适配路径，不能粗暴 cast 给旧 step。结账 `canEnterCheckout`、员工补货 `canTransfer`、咨询actor guard、cook/休息slot offer、员工状态/招聘离职等均必须拒室外员工，不仅“员工UI没显示”。可测试每一分钟无任何店内交易/咨询/制作由该actor产生，岗位另一个真实员工/玩家仍照常运作。
- 班次：申请/可分配前检查真实 `scheduledAvailable`、`EmploymentService.canWork`、离职/休息/当前体力、最慢路径预算能和剩余营业/员工班次匹配；初期仅同一班次内正常往返，提示预计来不及就不派，不使用off-shift免费劳动。门店关闭不等于员工下班/采购供应停止，用户可用在真实班次内闭店准备；若044改变营业日程，应使用其实际 clock/shift gate，不另设系统钟。临近下班或异常拥堵导致已出发时超期应转安全返程，仍保留唯一归还claim，不能用shift结束 reset到店内也不能从店外继续收费生产；若已经真实到货终态后按旧班次/工资结算。初版严禁批准超时新购物，可标记“回店延迟”并按明确现有合同工资/实际劳动计数；额外加班工资策略以后明确，不暗中赠送加班。不确定超时/跨日策略必须在阶段A先验证；最小首期承诺“回程完成后安全离岗、订单取消且无扣款”，同时按实际路程消耗计，不凭空焊死在街上。玩家可以合理取消。
- 耐力：`EmployeeEndurance` 的 `ActualWorkRole/ActualActivity` 与daily.roleMinutes持久化是严格schema。建议新采购模式显式 endurance schema2 增procurement实际work role，outbound walking14/min、returning carrying24/min（若订单取消空手则walking14）、市场办理service16/min、仓验收loading24/min，均是现有 effort同类TUNING，不按岗位标签扣体力；按真实脚位与实际活动分钟计，现有恢复/超劳风险与C2真实休息逻辑继续。需统一 `estimateWorkUnits` 以最慢36预算，预留现有10%和合理安全返程余量；出发前体力不足请求真实休息，不先派再强行休息。行进中触发forcedRest策略转安全返程/停止新工作，不能恢复为idle或让远端员工占后场休息椅。第一阶段若不扩 endurance schema，明确暂不正式上线v1外出，不能借用idle/休息或改旧roleMinutes导致旧档失真。保留v18原daily数据/角色集合，新增schema2只在新采购mode，版本化校验和旧模式导出完全相等。日工资仍合同原值（不是采购费用），任务时间和劳动报告新增真实采购分钟，但既不是闲置也不是新增营收。
- 时间顺序建议沿现runtime先worldEvents/weather、customer/consult更新，采购订单审批和scheduler依据当前真实状态，员工外出执行器在 roster 的一次分钟step推进（与室内step互斥），在到仓验收该minute调用唯一采购事务；checkout、finalizeScheduled/endurance、finance仍原顺序。因此同分钟实际先到货事务再结工资，定义并测试此顺序；UI手工购买在实际同步事件处理时原子执行，影响次分钟员工到货重验。无后台独立timer、无双推进；读档不会调用advanceTo旧分钟补做事务，重复advanceTo同分钟no-op。

## 6. 数据、保存与可见状态接口（建议）
新显式ops mode（命名 `employee-procurement-v1`，outer版本在044合并后根确定，不擅自占19），专属主备slot（如 `town_shop.save.employee-procurement.main.v1` / backup）。旧v11–v18及044未合并版本原内容/指纹/role/snapshot保持；不得把旧外出字段静默默认或改写。配置TUNING和路线版本/正式配置指纹必须参与一致性判定；避免原布局指纹排除后偷偷变更地图路线，路由锚点/地图实际 ID 也要核验。

建议独立 `EmployeeProcurementService` 持有只读公开：
- `quote(employeeId,supplierId,lines,budgetCents): ProcurementQuote`：明确 valid/blockedReasons、预计成本/件数、当前资金与仓剩余、班次剩余、往返路径预计分钟和预计体力、是否存在当前服务需先排空，纯查询。
- `request(input): RequestResult`：稳定用户requestId + 服务单号序列，正式选定员工、一次性批准；幂等显示同订单，不加任务。
- `cancel(orderId): CancelOutcome`：可立刻取消/返程中/已到货不可取消、重复无副作用。
- `getView(orderId)/getOrders()`：真实actor、phase、region、实际进度/距离剩余、预算/预计支出/实际支付、当前仓预计量/实际入库、最近失败原因及原因后的合法建议；无恢复体力/工资的隐含入账。
- `advanceOneMinute` 由唯一统一runtime所有，订单状态/scheduler观察和命令采用真实互斥接口。对外不暴露 “completePurchase” 直接使货物到账，也不允许UI传任意员工位置绕过验证。
- `exportSnapshot()/restoreSnapshot(raw)` 纯严格数据，不允许加载时做副作用。

候选snapshot schema1：
```
{schemaVersion:1,mode:"employee-procurement-v1",lastProcessedMinute,nextSequence,
 orders:[{orderId,requestId,employeeId,supplierId,shopId,lines:[{itemId,quantity}],budgetCents,
  requestedAt,claimedAt:null|minute,leftShopAt:null|minute,marketAt:null|minute,
  quotedAt:null|minute,estimatedTotalCents,marketQuoteCents:null|cent,
  phase,cancelRequested,stopReason:null|string,
  journey:null|{routeRevision,regionId,position,legIndex,remainingPoints,serviceRemainingMinutes},
  returnedAt:null|minute,deliveryAt:null|minute,transactionId:null|string,actualCostCents:null|cent,
  finishedAt:null|minute,terminalReason:null|string}]}
```
只保存真实已创建订单/执行路径/时钟，不保存UI草稿、壁钟、异步任务Handle、不存影子余额/仓库存。字段exact keys、正整数/安全整数和时序严格；orderId/requestId唯一、件数、报价与config一致、预算硬上限；sequence≥实际历史ID最大值+1（拒重复）。在途脚位必须在真实当前region内、合法碰撞/路径和合法门过渡，routeRevision/剩余进度从同一合法路径验证，员工持有且仅持有匹配 `procure:shop_main` claim；不得与cashier/咨询/食品/休息或在店实体处于工作状态。pending未持有采购claim/员工未外出；真正完成终态恰有 `purchase:employee_procurement_N` 真实经济transaction type purchase，商品/数量、总价/实际成本、ledger gameTime/现金流精确匹配。未到货（含取消、失败）该ID不存在；所有此命名空间的交易必须有匹配完成订单，无孤儿货款/事件。现金非负、仓库、库存/订单守原经济不变量。恢复中“报价完成但返程中”只恢复意向，绝不能在读取阶段自动购买、触发第二工资/增加sequence。历史订单建议有限显示但不能删去用于幂等/账本对账的必要记录，保留完整轻量终态；专项验收旧版本 fingerprint 回归和主备混配拒绝。

## 7. 推荐实施分期与验收
A0（独立核心，用户确认后；不碰044共享）：纯 `ProcurementQuote`/订单候选、地域route证据和订单状态机接口，由真实生产config/economy适配，先独立路网用现有物理sweep实测员工真实脚位路径；对现有市场停供事件、品类/等级、预算、容量、重复ID、同分钟no-op和跨日状态机测试，不直接“调用采购完成”逃避路线。读取实际042/v17–18新后场布局。若独立阶段需要真正付款，传现有真实ShopEconomy作为唯一gate，在模拟完整路线验收后执行原事务。不得独立做一个另一套假经营游戏。
A1（唯一共享核心写入者，044/045合并契约确认后）：WorkClaims/Scheduler 显式指定员工资源接线，员工身体 region/路径与唯一 store actor 视图，实际时间推进预约/离店/市场/返仓/安全释放、endurance schema2及新保存slot。先界定与044开店/打烊班次允许时机、045员工UI的现有接口，避免在并行分支抢写Runtime/Save/Bootstrap。根确认后开发。
A2（实际入口/体验）：管理面板委派清单、真实选定员工与预算、运输中状态卡/预计时间、不在店的灰色角色/明确外出图标、完成声音和真实仓+金额、失败与取消反馈。若外景未正式渲染明确状态卡不能冒称“你跟着看到员工进市场”；后续可在玩家所在对应scene渲染真实同一员工的region/feet/8向运动，不另造替身。真实玩家手动采购UI保持原样；可在玩家也在市场时查看员工真实状态，不重复结算。状态卡提供真实工作/外出时间可见性，呼应041自由时间。

最低验收矩阵（真实入口完成后，单元+真实Runtime+H5，不把单测数当可玩）：
1. 正常班次/体力/已有多品购物意向→原真实店内工作安全排空→实际跨店门/老街/市场→办理→返回仓→唯一purchase账本，整条路逐相位采样，货款/仓数量在回仓前逐分钟保持不变；到货仍需真实搬运，合法架商品另走原TransferStock；记录实际往返时间、路径长度/位置和相对041玩家57min比较，不套固定数字。
2. 直接派空闲/正在收银/正在装卸/正在真正休息（C2）/制作餐；只有真实释放后出发，到店时可调度下一真实岗位。室外员工任何分钟无店内柜台、咨询、厨台、补货或休息slot lease；另一员工或玩家可同时实际操作。
3. 同一采购单连点、同actor再派/另一actor抢占唯一lane拒绝，无额外配送；重复tick、保存刷新、恢复跨场景/跨日、返仓前后反复存档均只发生一次真实采购交易。务必分别录制外出、市场、返仓中、到货，旧正式save主备字节不变。
4. 初始预算不足、途中玩家购买/工资应付消耗钱包、到货仓位被手工购买填满、supplier_availability事件从可用变暂停、价格/条件无效：真实整体拒绝，原库存/钱包不被扣；不同类型货物不假称到架。并发手动采购、员工等待与到货两方向验证。含预算硬上限、预算尚未冻结清晰提示。
5. 在出发前取消、去程取消、市场取消、返仓验收前取消；已到账不可取消，取消后真实返店再做其他事务，不提前消失；班次不足/强制休息/临近下班或跨午夜的安全返回、暂停与读档时钟一致；关闭店门/玩家去小镇时员工计划仍按实际班次/采购规则，不生成假顾客/新工作；装修阻塞与真实路径失效拒绝，不瞬移/穿墙。工资照真实合同，活动类型与耐力记录匹配，不把采购中空闲当休息。
6. 实际H5桌面+手机横屏按正常UI下单、真实等待、返回、看到仓数量和真实账单、继续A0上架；对照手动玩家仍可到市场购买。根后续独立新入口、独立存档，不覆盖用户旧版本。录制或截图应如实区分实际活动与自动化脚本；未确认市场外景员工绘制时不可宣称已跑真实外景画面。

## 8. 当前设计边界与下一步确认
我建议首版采用到货付款而非钱包冻结，原因是能完整复用项目唯一结算原子边界；先让“员工真实承担出门和仓库到货”成立，软锁、预算超限、有界取消和并发无损均有明确规则。若产品一定要求市场成交先扣款且员工带货返店，需独立定义真实在途货物容器+经济状态版本/收货事务和退单规则，不应将 `purchaseStock` 先调用、UI隐藏仓数量或挪动同一笔库存当作替代。由于外出会触发班次/耐力、岗位唯一 claim、实际地域和保存跨域约束，A1较大且需使用强逻辑模型与根评审详细设计后再实现。044开店时间/预约准备任务及045招聘流程并行，不在本轮写入其共享源码。请根确认预算结算与阶段边界后再启动实现。

## 9. 首版实际核心实现补记（post-044 4e3cb24）
根已经确认实际路径/到货原子结算；实现独立 v20，构建参数 `GameRuntime.createNewFromConfig(...,"daily-operations-v1","employee-procurement-v1")` / getOrLoad 同样。新的 `withProcurementConfig` 复制 daily 父配置不重新打折或改价格，显式模式、内容指纹和 `town_shop.save.employee-procurement.main.v1`/backup严格独立。旧v19及之前保留。UI与外景渲染由根接线，此分支未改GameBootstrap/视图，未构建/覆盖已有入口。

文件：`application/procurement/ProcurementRoute.ts` 为真实6段地域路径和逐段扫掠移动（旧真实门目标spawn，未改玩家导航/位置）；`EmployeeProcurementService.ts` 实际任务状态、唯一请求/到货交易、返程取消和snapshot；WorkClaims/WorkScheduler/ManualWorkRuntime使用同一采购lane与指定员工，旧工作安全交接后领取采购，常规主备岗不新增自动进货；EmployeeAutomation实际采购专用step+店内位置/trace，EmployeePhysicalWork真实足位；外出期间员工task idle、采购唯一claim，不能同时收银/补货/咨询。EmployeeEndurance以新增真实activity kind procurement_walk/carry/process/receive，按14/24/16/24单位扣算但归已有 service 工时，采购订单另计真实阶段分钟；**根确认首版不改旧endurance快照roleMinutes形状**，不冒充店内补货/休息。未来日报可从已有订单计数单列采购。采购期间实际班次/体力不足则按安全返回路径取消、不空手消失。睡眠quote阻止待派/外出/返程采购，关门排空不被店外任务永久锁住。

### UI确切接口
`runtime.procurement.quote(employeeId,supplierId,lines,budgetCents)` => `{ok,reason,estimatedCents,quantity,estimatedMinutes,estimatedUnits,warehouseRemaining,walletCents}`，`request({requestId,employeeId,supplierId,lines:[{itemId,quantity}],budgetCents})`=> `{ok,reason?,order?}`，`cancel(orderId):boolean`，`getOrders()/getView(orderId)/activeFor(employeeId)`返回真实订单（journey.regionId/position/storePosition,累计阶段分钟、quoteCents,marketQuoteCents,actualCostCents,transactionId,reason,phase）；`presentationFor(employeeId)`与`EmployeeAutomation.getPresentationState().procurement`为真实统一只读面板{orderId,phase,regionId,position,statusLabel,remainingMinutes,progressBps}，last真实shop脚位同步 work.position/trace/实际速度。UI必须在非scene_shop时隐藏店员，回scene_shop真实脚位继续画，不能让员工外出时还站在店内。剩余分钟/百分比是当前速度、实际剩余路径衍生估计，不造成世界动作。marketProcessing和receiving实际倒数。采购预算/仓位不锁、到货扣款；失败reason映射供应暂停/资金不足/仓满/取消/班次体力、预算、物品不可购等。首版UI只需显示订单和实际出入店，不必渲染老街/市场全NPC。

### 已验证实际核心
专项2文件6/6（5 Runtime +1几何），TypeScript core通过，完整回归164文件1089通过、4显式opt-in审计跳过（27.16s）。使用4e3cb24/v19此时工资/商品价，根后来d685113内独立价格微调需在最终合并继续以真实当前配置验收，本测试不固定要求商品原货价。
- 实际默认v19地图真实门和32px扫掠路径六段约56+1142+591+591+1142+299=3819.8世界单位（从(480,150)起至实际库存(232,72)），以员工80px/game分沿每一真实子段走51分钟（并非玩家固定57）。
- 真实 v20 闭店初始员工、4辣条预算10元，初始旧平衡fixture预计2.60；实际任务58游戏分（走路24+携货27+市场办理5+验收入库2），真实跨 region 三种、市场办理中save→restore完全相等、每个到货前minute余额与原采购账本/仓保持；最后唯一purchase记录4件入仓、未自动上架，资产和金额一致，角色到真实库存区。体力实际service分钟非零，随后原claim释放。外出无原员工收银权限，状态从真实region供显示。
- 真并发失败：途中玩家通过真实采购事务把仓填200，归来warehouse_full/整单拒绝；实际世界supplier_availability停供事件于途中触发，supplier_closed/无支付；合法经营费用把钱包耗至1分，insufficient_funds/原单不结算；零假交易/并发原库存不受影响。
- 真实员工已有restock to_shelf批次，487分钟委派，先完成真实1件分配批次，500分钟才拿采购claim实际移动，不中断既有单、仓+架守恒、没有藏双工。
- 真走到老街中途取消，按实际已走prefix折返并到店仓，未扣钱加货；真实玩家关店仍可在员工外出时完成排空，睡眠quote含明确采购未完成原因；v20独立存档/旧v19互拒交叉slot、旧主槽原内容不改变。新slot主备不同，不覆盖实际用户存档。
- 尚待根做正式UI/H5桌面触屏、真实外出员工视觉消失/归来、最终合并新平衡配置及完整source检查。跨日异常返程、更多竞争/复杂地图变更、完整后场自由编辑未做真人验证，不虚构多个外出员工或预留资金；按已测合法旧地图路径，不宣称任意地图路线生成器。

追加专项（同基线）：实际外出中伪造阶段、非法脚位、重复序列、假交易ID均严格拒读；实际取消并安全返店后，19:45真实剩余班次不足拒派，20:00后允许完整正常睡眠 minute loop 到下一日，已取消订单仍正确保存/恢复，无假采购/库存。共采购专项7/7（2文件），core TS通过。未声称已允许跨夜正常采购（首版主动拒派无法在当前班次完成的订单）；安全跨日历史和睡眠已验。等待交接ETA按真实统一分钟缓存，不每帧重复整张路网。
