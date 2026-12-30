# TASK-039：玩家亲自工作、岗位优先级与强制休息（详细实施设计）
2026-12-30 17:02，基线5a7164d（038未合入）；先读 TASK-039 审计。设计为可执行建议/TUNING，不是已完成。依A0/A1/B/C1/C2实施，每阶段保留既有入口/存档/资产、Cocos3.8.8，不改顾客世界观、价格/采购/收入模型，不同时改038源文件。

## 1. 总体分层和不变量
- 只用 ShopEconomy 的 PurchaseStock/TransferStock/ExecuteAutomaticRestock/BeginServingOrder/CheckoutOrder/CancelSaleOrder/food preparation/cancel。Job不是新订单、库存、账本、工资或收益；工作对象真实存在。所有同分钟命令同步确定性执行，Cocos帧/UI回调不直接写业务状态。
- 新 opt-in 模式 task-priority-v1（最终外档版本号以038完成后最新版本下一号，本文称N）；旧模式原逻辑和schema继续使用，新档旧入口拒读。未知字段严拒，不默默清档。旧档升级只能明确的副本迁移，不动旧预览。
- 三层权威：Employment（合同/工资/技能/精力/负荷）；Scheduler（玩家与员工的配置策略/当前工作意图、有限租约/等待原因）；Executor（现有 EmployeeAutomation/EmployeePhysicalWork、CheckoutService、PreparedFoodService、038咨询、新PlayerWorkService）。Executor仍有真实状态机，Scheduler不记第二份 active sale/food成本，仅引用真实订单/请求/容器/设施。
- 工作只在真实门店地面位置/合法reachableCell；玩家手动走位，NPC复用实际16px网格/32px净空路网。旧028八向控制不动。一个actor同时只有一个工作/休息租约，不在两个位置服务；多人可以配置同角色但实际资源唯一。恢复交叉校验已有账本/工作状态，失败不产生修复交易。

## 2. A0：玩家现场搬运、收银、咨询、热食
### 2.1 新纯TS PlayerWorkService（application/work/PlayerWorkService.ts）
端口：权威navigation/region+committed layout access；真实 economy/config/checkout/consultation/food；shared claims（A0最小固定员工/玩家互斥，B正式统一调度）。UI只发请求和ID，位置由runtime读取，不能传伪坐标。执行前即时检查距离、模式、资源、路网、仓量/容量/商品合法性、是否忙碌。getView返回phase/target/剩余分钟/持箱/blockedReason/canCancel。
PlayerWorkSnapshot建议schema1：actor固定player；phase idle / loading / carrying / shelving / cashier_ready / cashier_draining / consulting / cook_setup / cook_ready / cook_draining（038回答若瞬时则不持久化consulting）；active {jobId,resourceKey,warehouseId?,shelfContainerId?,requestId?,stationId?,intentLines?}；remainingMinutes、lastProcessedMinute、nextRestockSequence、releaseAfterCurrent。movementAllowed仅 idle/carrying；实际装卸、服务、制作在地面锁移动，E/返回申请结束。UI overlay不是工作，暂停不推进；恢复用navigation+phase重建，不恢复旧弹窗草稿。

### 2.2 搬运时序和原子性
1. 玩家走仓库interaction/reach，storage E→“搬运货物”，选缺货架/商品，默认planAutomaticRestock(keep)，每趟限12件且单目标架；手选合并同商品再限量。与NPC共享同一全店 restock:shop_main 资源（第一版单lane防多个货架竞争同一源库存；未来如需并行需 per-shelf+逐项库存预约，当前不做）。若另一人已有搬运，显示忙/请求交接，不抢已提交工作。
2. 取得租约、loading基2分钟（不暂停），完成才进入 carrying 玩家实际走并见到几何箱。箱是运送意图，不是第二bag库存；不预扣仓，因此取消/休息/改布局不丢货。
3. 到目标架实际交互并重验合法性；shelving基2分钟。完成后从原planner重算目标+意图交集、实仓量/容量，再按min（计划量、可用量、容量、12）走ExecuteAutomaticRestock。使用持久化player_work_<n>:transfer:<index>，同一同步命令完成交易、更新序号/状态/释放，重复ID不加倍。默认keep，改价仍用既有接口；空批不生成账本、部分成功真实披露。
4. carrying可即取消，loading/shelving真正事务前可取消，提交后只显示已完成不撤交易。离店持箱需提示先取消；装修仅在闭店且无活跃工作/食物在制/收银或已安全释放后提交。新模式旧“一键补全店”改为“搬运计划/去仓取货”，旧档保留；定价/查看可暂停但不得在暂停中直接物理转移物资。

### 2.3 收银（唯一 CheckoutService）
openCheckout目前忽略enterStation false；改成实际占台成功才进入操作，别人占台只读报表、明确“正在服务”，关闭读表不释放他人。增加 requestReleaseAfterCurrent(operatorId)/getReleaseState：无active立即释放，有active标draining，禁止tryStartNext，当前锁定时长完成后正常入账/释放客人，清占用才能其他owner下一分钟接单。关闭服务/离店/改职/休息都先请求安全释放，UI显示剩余时间、“完成后离开”。显式主动取消需确认走旧leaveStation→取消订单→顾客离店，零收入、其他队员不丢；不要把关闭面板当取消。
既有lockedSpeed/duration保留，player=10000bps；employee使用真实技能+体力+积极性，启动时锁定、改薪不重算途中。普通切岗/休息用drain；强退/剧情请假若不可延期需明确取消反馈。SaveSafetyPolicy第一步仍保留玩家在途禁止保存；空闲站台可保存，restore重建实际站台或安全释放。要放开在途保存，必须先持久化playerWork+drain/active并交叉验证。
### 2.4 现场咨询（038合入后）
复用038权威requestId+customerId、实际发问位置和有效期；玩家E选择附近真实气泡，检查距离及pending，tryClaim(consult:requestId)再复核；不可全店answerOldest或同一顾客重复回答。若038回答瞬时，原atomic完成；若有实际时长，玩家留在原地推进同一service，过期/客离立即释放，失败不加耐心。NPC仍须走实际顾客邻点。正在cook/cashier/装卸不能同时咨询。
### 2.5 热食
Food bridge增加player offer（固定id player）：仅实际 committed station.workerPoint可交互距离、玩家明确E制作工位、phase cook_ready、在本店且无其他job；准备1分钟。没有真实station或lease拒绝。Offer只由实际状态输出，available=没有真实在制且不draining，player效率10000；制作由PreparedFoodService扣材料、在制、备餐、预留标准订单，无新收益。完成后“当前餐完成后离开”，available=false、在制仍atWorkPoint=true，不接新单，ready后释放。玩家可去真实收银台付费；单人不能同时做餐和收银，展示等待取舍。取消须提示实际原料损耗，经现有interruptWorker(player,m)一次；已付不退款。新版本preparedFood validator允许player workerId且必须与playerWork/position/offer一致；旧档不得误启用。

## 3. A1：零员工真正开局及保存
当前employeeAutomation必填、managementMode自动hire primary，roster以primary.lastMinute推进；不能假primary或“待命但付工资”冒充零员工。新GameRuntime opt-in选employmentStart:solo/starter-clerk（建议默认solo，教程可选先雇）。WorkRoster构造共享services、startMinute与候选工厂，内部map空合法；primary getter 改nullable/仅旧API，统一lastProcessedMinute=roster clock。新HUD/故事/world views/重规划/咨询/food/checkoutResolver从getAutomations读真实集合；staff=[]显示招聘入口，工资零。现有候选保留但不自动hire；新招募走036合同/实际演员/起始工资/持久身份。新 schema N 采用employees:[]或roster v2 automations列表替代必填employee+additional；旧v10/v11按真实员工（含已离职历史）合并，原合同/工资/序号不重造，只在用户升级副本时迁移。

## 4. B：共同工作认领、优先级和安全调度
### 4.1 数据/接口（application/work/WorkScheduler.ts + WorkClaims.ts）
Policy每员工 {employeeId,orderedRoles:[primary,...fallback]（1..4、unique；idle仅独立无任务）}；手动休息/离岗为标记而非岗位偏好。实际 activeTask（现EmployeeAutomation.task）、targetId/claimKey/travelPhase 独立。配置更新只影响下个安全检查点，不立刻抹工作实体。
Claim schema1 {jobKey,actorId,role,claimedAtMinute,phase:"claimed"|"in_progress"|"draining",targetId}；jobKey枚举：
- checkout:shopId（单台）；路上预认领并不占台，不等同交易。
- restock:shopId（第一版全店lane、意图单目标架/批量、仓源未预扣）。
- consult:requestId（038实际请求ID），过期/客离店立即清租约。
- cook:stationId（实际工位，一工位一个实际厨师；初期若限制一厨师明确UI，未来多台各自唯一）。
- rest:<facilityId>:<slotId>（C2真实槽位）；基础工位休息只用该actor本身的休息状态，不能锁原工作资源。
任一actor最多一个lease（含player/rest）。TryClaim(actorId,job,minute)→{ok,reason,claim}，release(actorId,jobKey,cause,minute)严格校验owner，markEngaged/requestDrain/activeClaim(actor)；不是库存或订单。失败零副作用；清理幂等，不把临时计划或 UI 草稿保存成已认领。只有scheduler synchronous atomic入口创建/释放，UI不直接set owner或任意task。
### 4.2 真实需求发现
- cashier：真实可服务queue head或已reserved正在向队列行走的客人，非到店人数/虚拟预测；已有owner/玩家服务不可抢。主岗收银可提前走真实队列目的点，但实际进入台必须合法到位且有真实服务对象。
- restock：原planner存在仓可转量、真实合法可达目标和容量；优先售罄/实际缺货请求、再stable containerId；无货/满架不做，不生成假忙。
- consultation：038实际pending未过期、顾客活跃且可达，deadline earliest then requestId，已玩家claim不抢。
- cook：实际preparedFood queued、有效工位/材料/价格、未过deadline，已有cooking owner继续；顾客仅意图尚未点餐不算job。主岗厨师无单允许安全释放idle station再备岗，不远程占台。
- 没有job→空闲等待；不把安装备岗、坐着等待、无货站仓、老板开菜单算实际负担，也不把普通等待瞬间当全面休息。
### 4.3 仲裁和优先级切回
每游戏分钟读取真实服务：先过滤无效claim→shift/强制休息→已在途服务续行/标记drain→玩家明确申请（仅资源可安全释放）→对实际空闲actor按rank升序派发（primary先于fallback），同rank按真实deadline、等待min、stable actorId/jobKey，成功后双方从候选集移除。不要每个员工各自遍历并同时抢一个角色。原canUseRole的“配置岗位唯一”移除，改“活跃租约唯一”：两个员工都可设收银优先，但只一个实际占台，另一个按备岗/等待。
- 主岗有需求而人正在备岗，标记returnPending（不是第二lease）直到安全检查点；途中未loading可重规划，loading/carrying未提交可取消意图不丢货或让当前短批完成，shelving提交只一次；收银drain完当前单，厨师drain完当前餐，咨询按038瞬时/失效。释放原资源再认领主岗；若别人已经合法接管，重新评估而不抢。
- Hysteresis TUNING：主岗真实无需求连续3分钟才能转备岗；返主岗要求真实出现工作；至少保持一个安全执行片段。Idle lease超时3分钟（仅无服务、无实际移动/装卸/制作），可让别人及时接手；不可无限持资源。UI明示实际当前岗位/待返回主岗/为什么不能切，用户可选择明确安全取消，而非强制抢单。
- 新模式不要直接调用旧 roster.assign→interruptCooking；改内部switchRoleAtSafePoint（仅safeRelease后重置physical且保留当前位置），公开assign作为单主岗政策兼容别名；旧模式仍原行为。切岗事件日志记录实际完成/取消原因，不能导出自造商品、顾客或支付。
- 交叉陈旧：layout提交前必须确保无不安全work，优先阻止未释放的在制/收银/手工承诺；未提交搬运可取消，食物实际中断只按现有损耗，checkout已付订单不重新收费，不传送角色。
### 4.4 统一分钟次序
目前v11 food→customers→consultation→roster→checkout→finance。038最终合入后复核依赖，目标：
1. clock/events/weather；首先更新shift/休息阈值、禁接新任务及drain，保证离岗时食物offer不继续。
2. 顾客/038咨询真实请求更新和food到期条件（不得推进服务两次），读取需求；进行一次仲裁，按stable actorId推进真实路径/到位、装卸提交或安全释放。路径方须聚合整个advance的真实trace，不只最后一分钟。
3. 真实到位才进入台/food ready/038回答；checkout与food各一次真实推进，完成后释放drain，顾客对ready/paid仍使用官方状态。若原food需要先advance、customer再观察，保持现有顺序但确保用当前分钟真实shift/休息gate过滤offer；新订单可下分钟出发，和旧约定明确。
4. record actual activity一次/actor/minute，finance/payroll/负荷结算与自动保存统一安全点。advanceTo(N)必须等价逐分钟推进；避免跨多分钟跳过真实疲劳/服务/路径。
实施时第一步记录038后的真实调用顺序与哪条必须保留，不在缺接口时猜事务。

## 5. C1：体力是可比较能力，达到阈值必须实际休息（用户17:00–17:02确认）
### 5.1 能力/精力状态（prototype可调默认）
- 候选EmploymentCandidate添加稳定 enduranceCapacityUnits、restRecoveryMultiplierBps（原技能保留）；示例原店员10000最高体力，耐力候选12000，或擅长短工但8500；实际属性须展示、价格/期望工资策略可后调，不按人物名硬编码规则。
- 新 employment v2 contract 保存 staminaUnits（整数0..enduranceCapacityUnits），能力由版本化候选配置解析。如需冻结候选旧能力，存profileRevision+capacity，不能写双可变相同变量。旧staminaBps 0..10000迁移为 round(capacity*旧bps/10000)；view/getEmployeeFacts仍输出基于真实units派生的staminaBps，旧薪资故事正常；原speedBps技能×积极性×体力不代替“休息必须”。
- 每分钟可解释的 effort TUNING（units/min）：物理走路14、搬箱/装卸24、实际cashier active18、实际cooking26、实际038咨询16；站岗等待/无真实请求/不可工作空闲0消耗且**不自动恢复**；只有真实休息或班外恢复。若同一分钟跨路径/操作，选该分钟执行的最重实际活动且仅一次，不累加所有岗位；基于真实位移/实际activeService/装卸计时/咨询执行，不读UI、配置优先级或目标存在。现 recordActivity(id,minute,bool)保留legacy，新改 recordActivity(id,minute,activityKind) 或新的recordActualActivity(profile)；lastActivityMinute必须连续，重复推进不重复扣。
- 低体力预警35%；强制休息阈值25%，不得接新任务，标 restRequired。高容量者同强度能工作更久；技能快可更早完成，实际能量分钟更少。不仅速度下滑，禁止玩家点按钮绕过休息。保留10%安全储备，接新不可分段操作前用最慢锁定时长估算剩余消耗，若会跌入10%则提前休息。例cash 12分钟基准、speed4500→27分钟、18/min=486，25%=2500足够完成通常在途；配置变动测试超限。紧急极端不能既无体力又无限续单：drain一单，不接下一单；若超过明确最大安全段且无能力继续，则用原显式取消/损耗，不假造收入。
### 5.2 休息状态机及无设施兜底（用户明确原地摸鱼）
新状态休息请求/待接班 → draining → to_rest（仅有已合法认领设施）或 resting_here → resting_facility → recovered→新一次调度。用户点击安排休息/系统强制休息走同一安全路径；manual resume只允许满足最低休息时长和恢复阈值，无权绕过forced。低体力进入休息须停止新工作，保留当前短安全片段并明确结束。
- 此时无任何可用设施（无装设施、全占用、不可达、被拆/改布局）时：就在工位**原地摸鱼休息**，不用走入口/新空间/买椅子。先完成或安全取消当前操作、释放实际服务对象/资源lease；身体保持当前位置（如柜台后可见站着摸鱼），标记 resting_here/noFacility，恢复基础速率，crates/制作/服务均关闭，FoodWorkerOffer/checkout operator/consult claim清空，不能边摸鱼边生产。角色位置不跳变。若有人接班，服务点可被接班者认领；休息者仅是可见非服务actor，避免把其原地休息声明为服务占位。若未来NPC动态碰撞角色阻挡实际接班，优先让接班者用同站位邻接合法点或休息者短安全避让后仍不增加恢复；任何情况不以“没有空位”阻止基础恢复，不造瞬移。
- 有可用设施：从当前实际脚位确定性选真实可达且可认领的独立休息槽，走真实路径到设施，途中不恢复、速度按低体力保守倍率但不低于可行值（TUNING0.65正常步速），仅到真实slot才resting_facility。途中失效/无人可达立即释放slot并原地基础摸鱼（不是反复寻路耗尽）。若去设施需要时间过长，选择预计到目标恢复所需总时间（路程+恢复），不强制绕很远；同时间优先高效率再stable id。
- 最短休息15游戏分钟并恢复到>=70%（maxCapacity比率）才允许resume；强制/手动恢复都用真实时间，不靠工资事件即时加满、无设施慢速依然能恢复。TUNING原地每分钟+80units（5000 deficit≈63min），普通椅+120、员工休息区+180、高级+220，乘候选restRecoveryMultiplierBps，整数clamp到cap；班外真实game time恢复+32/min，不离线/暂停恢复。手动提前休息也满足最短15和最少恢复，未触发强制时允许在完成最短后本人主动结束但若<25%必须继续；forced必须>=70%才释放。
- 将“onShift”和“availableForWork”分开：现 onDuty=false 会隐藏演员，休息不应隐身；视图新getPresentationState增加onShift/availability/restPhase/reason，物理 onDuty旧路径兼容；休息/走向设施保持店内可见但没有工作offer，班外/剧情请假按原规则可隐藏。已辞职不参加休息/岗位。真实技能体力恢复值在管理面板用图形显示。
### 5.3 过载和频繁切岗（只罚真实负担）
新contract counters: activityMinutesByRole、actualLoadUnits、actualSwitches（只计前一工作完成/安全中断后新工作真实开始，不计改变下拉/等待无工/同角色继续）、restMinutes、workShiftDay、consecutiveOverloadDays、lastSettledLoadDay。真实每天或shift-end一次结算，不能靠改班/重进UI重复扣。建议按日工资时间已存在，则 workload独立day key 防止未发工资首日漏结算；记录lastSettledLoadDay、日终再清counters。阈值TUNING：实际active>=240min且actualLoadUnits>=maxCapacity*1.2或实际切岗>=8且active>=180min为overload；只有配置多个备岗但从未实际工作不罚。正常休息分钟>=15、没触发超负或当天只做轻量工作可重置连日负担。daily负担处罚一次，不摞原stamina<2500额外-3（新版替换，legacy保留）。建议连续过载1日无或-1，2+日动机-3..-6、薪资信任不混同（单独负担/留任风险字段；工资信任仍真实发薪）；连续3+且motivation<=35触发独立待离职原因workload，保留原低薪导致的pending规则，原因可并列显示，离职仍安全交接。好的薪资、休息/合理负担可缓慢恢复，不能靠反复切岗刷信任。
岗位效率=原公式（实际源代码 EmploymentService.speedBps，技能bps×motivation factor×staminaRatio factor，clamp4500..14500）；新工作以实际有效档锁定收银/装卸时长，cook逐分钟真实速度，路径每分钟实际步幅，体力低到阈值不是继续无限低速工作。

## 6. C2：装修休息设施（原型但真实容量/成本/到点）
独立 catalog声明式 stable tag/id：deco_staff_chair 1×1（1槽，120units/min，¥30）；deco_staff_rest_area 2×1（2槽，180/min，¥100）；deco_staff_premium_rest 2×2（2槽，220/min，¥220）。均 TUNING，使用原图形矩形/椅休息图标、可旋转，真实碰撞 footprint/格子，不先做美术。候选耐力与设施恢复倍率独立。现普通顾客餐桌/座位不等于休息设施，员工不可占其真实 dining slot。
- ResolveStaffRestSpace(committedSnapshot,definition,actualNav)→每设施合法可达的邻接槽（16px reachableCells, clearance32, point与facilityId/slotId稳定、按旋转映射）；实际 capacity=可达槽数而非宣传标称，两个演员不能用同一slot，slot间保留合理脚点间距，不能与食物工作点/客座/收银等实际服务重叠。标称2实际1要UI明确1/2；完全不可达时禁止提交或明确“0可用”并保留基础摸鱼兜底（建议禁止生效）。装修后重规划，不可删除实际被占用设施除非先撤离/安全释放；不要瞬移到新椅子。
- 装修UI显示占用格子、恢复速度、可用/标称容量、费用与“较原地快多少”；真实摆放点/旋转/撤销。当前布局settleStoreLayout已有一致fees原子检查，普通decor无真实购买费用这一审计事实；新增休息设施费用必须用现有统一布局经济结算/ledger，不在UI直接扣钱包。首次新instance稳定购置ID和金额，仅确认提交后计费、余额不足拒绝、移动/旋转不重复收费、撤销/非法不扣；拆除再买新实例才新费用，不凭空退款。若现有settle仅保存shelf规格，扩展fee类型并严格校验，不另造费用钱包。所有fee记录及其永久ID用于存档重复提交检查。
- 选址有策略：近主岗位/仓库减少往返，容量决定多人可同时高效休息，空间挤占货架/通道；基础原地休息永远可用，因此玩家不购设施不会软锁。实际动态占槽，无设施/全占/失效皆原地基础慢恢复；不要让员工站在入口排椅子但无恢复。

## 7. 版本、迁移与一致性验收
- N模式新sections: playerWork v1; roster v2（lastProcessedMinute, automations[], policy per employee）；employment v2（能量单位/负荷计数/休息阈值或stage）；claims v1（pending/drain、实际work refs及restslot），checkout snapshot增加drain optional only new version；PreparedFood/038咨询按新actor/lease reference。统一schema validator明确 N required keys及限制。若038已改变schema，研发者据实际更新号，不把本文N当硬编码12。
- 迁移 v11/038→N：用户明确复制迁移；旧employee/task=主岗、空备岗，保留所有现地点/工资/历史/耐心/交易与序号，不自动招募/解雇。真实旧active employee收银、搬运、cook及咨询生成对应唯一already-in-progress lease，保持原锁定时长和目标，不能重执行其已付材料/商品。旧player active checkout若旧安全门禁不支持则在新版本加载严格拒绝，不静默取消；无active站台可按实际position恢复或标idle并明确不改交易。old staminaBps按绝对cap转换；从该时刻开始新负荷，无倒填历史负荷 or retroactive wage penalty。新档严格匹配 actor roster/contract/lease/stationID/requestID/role及持久UUID，位置在真实reachable/交互范围，phase与服务引用兼容；所有域lastProcessedMinute==session minute；duplicate claims/未知角色/不存在actor/已辞职 active/休息同时active/job未完成/序号倒退/恶意工时/缺成本/空员工却有工资均拒绝。
- Restore先session、layout/economy/客户/咨询/checkout/food真实快照；再employment/roster/physical/claims/playerwork按同源context（构造关闭自动服务 side-effects）；校验跨域后一次性替换runtime—不能调用会结算、leaveStation或补工资的默认同步。必要provider closure先建立，实例restore期间不触发advance。重新进场构造可见actor、当前位置、持箱/工位/休息图形真实显示，不持久化UI pause token/路由缓存。计划中断与恢复后的下一分钟等价未保存连续运行；旧档保持原服务。保存菜单仍有明确暂停和工作安全反馈。

### 4.5 B0 独立纯核心（实施前，e3d9247）
先实现 WorkClaims 与 WorkScheduler，未接正式运行。WorkClaims 由明确注册的稳定 actorId（player/employee_*）装配，租约 key/target/role 同时校验，actor和资源均唯一。claimed→in_progress→draining；实际 executor 进展反馈更新 lastProgressMinute；release 需要真实安全边界确认，不能凭岗位变更、缺 observation、作业失效而删除 in_progress/draining。资源 invalid/临期/休息/主岗返岗→请求 drain；实际 safeToRelease 后清 lease，若本分钟未能安全交接继续占用，不新增收银/制作结果。
Scheduler 每次仅推进一个统一游戏分钟（同分钟重复无动作，跳过分钟拒绝，调用者逐分钟输入真实观察）；输入真实 opportunities {role,jobKey,targetId,availableSinceMinute,deadlineMinute}; actor flags available、eligibility；observation {actorId,jobKey,targetId,valid,engaged,progressed,safeToRelease,completed}。输出 assign/drain/release 纯命令，root接到现有executor后再回报观察。不直接调经济、工位或演员。未观察不等于安全；同资源候选多个目标（第一版同一lane）只成功一个。政策 orderedRoles（1–4 unique或[ idle ]）+ primaryUnavailableSince (含已被别人安全占用而本演员不可认领的真实需求)/returnPending状态，persist严格类型。主岗不可用连续3分钟才备岗；更高优先级变得可认领时请求返岗，安全释放后重新仲裁而非先锁两个资源。玩家明确请求优先合法空资源；实际占用不抢，可请求安全释放。rank→deadline→真实等待→actor/key/target稳定排序。idle claimed且执行者明确无进展、safeToRelease连续3分钟可超时释放，draining从不由超时抢。Snapshot严格未知字段、重复角色/actor/key、分钟/策略/claim状态与注册表匹配。实际服务一致性由root整合交叉校验。独立纯测试先覆盖并发、优先级/回转/过期/暂停/玩家抢岗、进展保护、强休/移除、确定性及恢复。无新玩法UI、不更改既有交互。

B0已实际实现（独立纯核心）：WorkClaims 的成功返回含 acquired 区分首认领与幂等同租约，draining 同actor也拒新认领；持久化第一 drainReason，工作完成/失效的同minute陈旧机会统一屏蔽。WorkScheduler持久化fallbackDelay/idleTimeout，strict restore按真实actor表验证。实际接口、adapter注意、10专项/1011全量测试见 docs/tasks/TASK-039B0-WORK-SCHEDULER-CORE.md。没有正式Runtime/Save/UI接线，仍需实际工作观察、所有权交叉检查。

### B1/C1 正式接线审计（2026-12-30，f893829，实施前）
以 [TASK-039B1-C1-INTEGRATION-DESIGN](../../../docs/tasks/TASK-039B1-C1-INTEGRATION-DESIGN.md) 为详细实施顺序；保留 v12 manual-work 行为与历史入口，新 v13 opt-in、独立主备。WorkScheduler 注入 ManualWorkRuntime 同一个 WorkClaims，单表恢复；真实 activeRole 独立于配置，现有 executor 仍持唯一业务状态。业务启动入口加入 ownership/实际预留 gate，按真实 safe-boundary observation drain，不重复 claim/order。先 B1 再 C1，无设施原地休息可见、同岗不能同时提供订单服务，疲劳只用实际一分钟活动；恢复必须交叉核验所有真实 owner，旧档复制升级另验收，不默默迁移。C2、A1 和玩家烹饪不在本次接线范围。此为审计设计，非完成证明。

根追加：A1 真实空 roster 为 B1/C1 前置，详细设计见上述独立文档末节0A。建议 solo-start-v1/v13 先验收、scheduled-work-v1/v14再接；如 A1 尚未独立发布可同一新版本分提交一次发布。现有 v12 真实员工、存档及入口保持。不自动雇佣、无假员工、无工资账；招聘和经营真实生效。C2与玩家热食另做。

B1 implementation boundary (4dba339): explicit scheduled-work-v1 v14 after v13 zero-roster; single shared table, real cashier/restock/consultation policies and safe handoff. Cook and C1 remain separate, legacy modes unchanged; see TASK-039B1-SCHEDULED-WORK-CORE.md before editing.

C1 implementation (05040ca): opt-in endurance-v1/v15, actual executor-minute samples and single EmployeeEndurance per real contract, safe release before visible in-place recovery, reserve-aware starts, no duplicate payroll penalty, old v14/13 unchanged. See TASK-039C1-LIVE-ENDURANCE.md. No C2 facilities or UI are implemented in this core task.

C2A live integration audit (f65e8ba): [TASK-039C2-FIXED-REST-INSTALLATION-DESIGN](../../../docs/tasks/TASK-039C2-FIXED-REST-INSTALLATION-DESIGN.md). Recommend an explicitly purchased one-chair fixed bay in new v18; exact real v17 room geometry probe passes, no free furniture, no changes to production code in the audit. Reuse actual layout capital transaction with reserved validated install target, one shared WorkClaims, route to actual rest feet before recovery, strict receipt/placement/claim/route save cross-validation; free zoning remains subsequent work.
