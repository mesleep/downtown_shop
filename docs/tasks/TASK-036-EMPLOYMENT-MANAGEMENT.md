# TASK-036 · 招聘、员工管理、工资、积极性与关系事件
2026-12-30 16:06 CST，实施前。用户新增：员工有期望薪资，玩家招聘时看到，之后可多发少发；多发提升积极性/信任和良好关系、事件，少发影响积极性和工作效率、长时间可能离职；员工管理面板。现029单员工真实搬货，配工资经 OperatingFinance 固定费用，已有事件工坊员工请假、信任及休假；不能发明新的影子工资或用单一NPC名称硬编码。与035热食制作人力共用。
## 设计方向（TUNING）
- 招聘候选稳定ID、外观、技能（收银/补货/制作/服务速度）、体力/恢复、工作时段、期望薪资（分/营业日）。阵容记录合同实发金额、在岗/请假/休息状态、岗位、技能、体力、积极性0–100、信任/关系、低薪连续日、欠薪、离职风险与通知。玩家可查看候选，明确招聘费用和合同；单笔薪资调整在明确下个薪资周期生效，不能躲同日工资或无限刷信任，实付从真实资金、按稳定员工ID+日键幂等写费用；实付不足/欠薪可追溯并可后续补发，非侦测到少发就立刻离职。
- 每日结算以相对期望实发工资、体力/合理休息与负荷等有界、可解释调整积极性；高薪边际收益递减且不能瞬间刷满、低薪连续若干日产生预警和离职风险。给员工关怀/补薪/休息可修复关系；真实持续低积极性/高压力可触发离职，先有视觉警告/对话/事件；事件工坊条件可读取稳定员工ID、工资期望/实际、积极性/信任/在岗与离职风险，不硬编码特定剧情。
- 效率使用统一 speedBps（技能×体力×积极性，有界），影响真实物理路线/上架/收银/做餐时长而不是销售倍率；岗位单一占用、同一收银/库存/制作资源互斥，工资不等同于出勤或完成数量；多员工安全调度、休息/离岗释放预约。玩家不能静默解雇正在进行的已付款订单；退出须安全取消/移交。
- 员工管理面板卡片/条形图显示姓名外观、工资期望 vs 合同/最近实际、体力、积极性、信任、真实岗位/动作、技能及离职预警；招聘、调岗、排班、薪资修改确认、补发欠薪、休息，给出余额与每日工资总额；只显示真实状态。先在现有员工/财务系统可复用合同模型，后升级正式 roster 成多人，允许分阶段但最终不把单员工假称多人招聘。
- 保存严格版本，旧存档默认原工资和旧员工模式，新增合同不篡改已有账本。配置/核心/面板分离，无正式素材新增。若与035同时开发，先纯就业规则与经济事务接口，不并行修改共用 runtime/save。
## 验收
同一需求及员工基础能力的足额/低薪/高薪多日对照：真实账本扣薪，效率变化、积极性/风险可见；重复结算不再扣钱，欠薪与补发、低薪恢复与离职、事件条件测试；多员工无同时销售冲突、真实可操作招聘/工资管理与任务、存档中断后保持合同和待支付/事件。实际新版本浏览器检查并保留旧档。具体参数与正式剧情待调整，不伪造亲测。

## 16:15 实施前澄清
036A先真实单员工合同、工资、积极性、员工速度/状态与面板（未可调招聘容量应显示不可用）。036B再真实双员工：一个独占岗位一位员工起步，复用同一 ShopEconomy/CustomerStoreSimulation/CheckoutService/布局；稳定雇员ID的额外 automation 与真实渲染，工作状态逐分钟更新、收银/补货/咨询互斥，避免重复转移ID/订单/工资；阵容与合同/工作快照一起校验、归一。实体厨师需实际服务端口到站，不创建虚假的 worker count。

### A 实施细化（先于代码）
1. EmploymentService 单一合同/工资人事账：稳定候选配置 EmployeeDefinition + expectation/skills，已有员工 explicit hire(start)，新招聘仅由调度层有物理容量时调用（此服务不会隐式生成演员/顾客/销售）。工资合同 1..1000000 分；每次修改次日生效；发薪分钟依现有 FinanceRules，第一计费日沿用配置，招募当日已过发薪点则次日开始；每人每天同一 wage_<employeeId>_day_NNNN 账单及统一 PayOperatingExpense。欠薪整笔失败记 outstanding；日结只一次实际实付；补发不重算整日、只一次有界恢复。离职先预警再 pending，只有调度层确认安全释放岗位后才转 resigned，保留历史欠薪。
2. 积极性0..100、信任-100..100、体力0..10000；工资达到期望健康恢复、超额边际递减、低于70%连续日扣分/预警，5日且低积极性触发待离职。工作分钟消耗体力，休息恢复；唯一 lastActivityMinute 防重复。速度=技能×积极性×体力（4500..14500bps），实际用到 EmployeePhysicalWork 路径预算和装卸/到位准备时长（开始时 ceil 基础时长/倍率；原模式10000不变）。收银服务实际时长、热食岗位互斥和多员工调度依正式 Runtime/Save 接线后续，不为绕开严格旧收银快照而造影子交易。
3. OperatingFinance 可选 EmploymentService：关闭旧单人固定工资生成，仍走其原房租账单；展示 getBills/getTotals 合并人事账单，财务自身 snapshot 保持房租，employment 单独截面（旧模式不变）。严格 employment restore 验证字段、候选、工资账单 ID/日期/金额与同一个真实 economy ledger 对账，失配拒绝。存档整合由 root 对接，不并行修改共用 Runtime/Save。
4. 独立 Cocos EmployeeManagementView 接受真实 service，显示全部合同、候选、工资/实付/体力/积极性/信任/岗位、预警、调薪/补发/休息与真实调度回调；未接通招聘/调岗能力不得展示成功。并行工作树，先纯TS运行和可独立验收的管理组件，正式入口须完成 root 接线后再真实浏览器验证，明确未验证项。

### 036A 实际验证与整合契约（2026-12-30）
- EmploymentService(economy,financeRules,candidates,startMinute) 支持 hire(id,cents,canActivate)、scheduleWage(id,cents)、payArrears(billId)、setResting、confirmDeparture、advanceTo、getEmployeeFacts、getContracts/getBills/getCandidates、speedBps、canWork/recordActivity、exportSnapshot/restoreSnapshot。恢复先装配 employment（同一 economy 已恢复）再 EmployeeAutomation/Finance；快照必须与真实工资账本交叉验证，finance 自身只存 rent；新构造前为首任员工创建合同，旧档不自动启用。唯一时钟由 OperatingFinance.advanceTo 驱动 employment，勿重复另推进；真实出勤/剧情可用性仍由 EmployeeAutomation 结合，事实字段 contractDutyAvailable 不冒称实际在岗。
- OperatingFinance 第四参数传 employment，旧单人固定工资停止生成；getBills/getTotals 合并同一本工资账，手动 payBill 走欠薪补发。EmployeeAutomation 可选最后参数 employment（physicalContext 后）实际修改物理路径速度与工作开始时装卸/准备耗时。reconcileEmploymentDuty 在经过安全任务交接后同步休息/离职；切岗及交易仍走原流程。收银订单服务时长与制作到站尚待专门正式快照整合。
- Cocos EmployeeManagementView(parent,viewport,service,actions,onClose) 读取真实合同/账单/技能/状态，工资草稿选择和明确确认次日生效、可支付逾期待付工资及实际岗位回调；未提供真实调度/capacity 的按钮禁用，非假招聘成功。根接线后验证实际面板/保存/角色。
- 6 新集成 tests：同一期望工资6000分，实际5日低/常/高分别扣10000/30000/45000分，低薪预警及待离职，仅安全确认才离职；单日重复和次日改薪无双扣、欠薪失败不负账，真实成交增加资金后补发并仅一次恢复信任/积极性，严格恢复/破坏拒绝；两个稳定ID独立工资且招聘容量门禁；同商品同路径同员工，低薪3日后实际首次到货15游戏分，高薪11分，工作体力消耗、休息恢复、同分钟不重复。全量941/941，核心类型通过，Cocos 3.8.8 build Task Finished（CLI exit36），新 .meta 真实生成。标准全类型检查因既有 facility-prototype JSON import 未启用 resolveJsonModule 报两项错误，补该命令选项后成功；内容3/3，OpenSpec13/13。独立工作树尚未接入 GameBootstrap/Runtime/Save，不声称实际玩家入口可操作。

### 036B 实施前（用户要求实际招聘）
根批准最小真实双员工模式：招聘候选稳定ID，需实际可达岗位与容量；槽位初期最多两人、cashier/restock/consultation 每岗最多一人，idle 可多人。独立 EmployeeWorkRoster 包装已存在主员工与新增真实 EmployeeAutomation（同一 economy、CheckoutService、CustomerSimulation、ConsultationService、CommittedLayout，员工各自ID交易序号和状态），确定性逐分钟 ID 顺序推进，不跑两份全局顾客/收银/费用时钟；在 active checkout 未完成时禁止换岗/休息/离职。招聘如果没有当前开放岗位（指定的物理服务点可达）就不能确认，不创建工资合同。新增员工默认选空闲 restock 或 cashier 或 consultation，真实从入口走起。任务快照独立追加额外员工，恢复严格对应人事合同及角色互斥；根保存校验还须核对新增员工 transfer ID 序号、checkout operator 有效到位、工资事实、同分钟。View 节点/名牌稳定ID区分，现阶段不新增正式画像，沿用几何人物或原员工精灵。制作/服务站、员工互相避让排队和更多员工不假称已完成。首个额外候选作为声明式原型数据（显式独立ID、名称及技能/期望），后续可移外部配置。

### 036B 独立核心/表现适配验证
EmployeeWorkRoster(primary, employment, economy, config, customers, checkout, consultation, storeLayout, capacity=2) 提供 getAutomations/getAutomation/getWork、canRecruit/hire、canAssign/assign、canSetResting/setResting、canConfirmDeparture/confirmDeparture、advanceTo、reconcilePhysicalWork、exportSnapshot/restoreSnapshot。CandidateCatalog.createEmploymentCandidates(config) 首员工沿原 config，新增 prototype 候选 employee_market_helper（小林、期望原日薪95%、补货技能115%），不改变旧配置 fingerprint。新增真实员工从已有合法入口，独占真实角色，沿共同物理网工作；新增真实名牌/深度排序节点 Employee_<id>/EmployeeLabel_<id>，EmployeeWorldView optional 4th identity. 一个共享 CheckoutService，工资和库存不重复，active checkout 不允许手动抢岗/离职。额外员工 snapshot 检查 transfer:employee_<id>_<sequence>:transfer:<index> 序号小于 nextRestockSequence、实际 operator 对应在岗到位收银；根 unified validator 仍须对照 primary+additional 和工资帐。
第7项集成测试：实际招聘、两独立 EmployeeAutomation、拒绝重复岗位与重复招聘；主员工真实到位占收银台，第二员工沿逐段净空32的实际路网真正补货，库存事务只归其独立ID；附加状态平等恢复、非法角色冲突拒绝、节点分类正确。表现新增身份节点沿用原层级；根正式UI/存档与真实玩家入口待接通，不能将独立测试当作浏览器验收。

### 036C 人物事件增量（实施前）
保留现有故事包 v1，Scene 可选 employmentConditions 仅 AND 比较：motivation、wageTrust（独立劳动薪资信任）、lowWageDays、实际/合同/期望工资分、staminaBps、status。数值限定有界整数、gte/lte/eq；status 仅 eq 三状态。facts 必须属于 actor 稳定员工ID，缺字段/未实际发薪/legacy无employment条件不触发。剧情 minTrust/maxTrust 和回答 trust 仍独立剧情关系，工资只经正式工资事务决定；事件不造薪资交易。默认增加年轻店员真实低薪2日预警、真实高积极性/薪资信任回访和待离职劝谈；招聘小林也可经稳定ID编写/配置。
WorldEventRuntime.nextConversation(..., facts?) 接入共享 eligible；根真实逐员工扫描，传 employment.getEmployeeFacts(actor)，非实际在岗/有未完成工作照旧禁止或安全交接，不直接改共用 Bootstrap/Runtime/Save。工坊场景增删条件、下拉白名单字段及运算、数值范围、模拟事实面板，标明只是隔离输入，导出/导入同一规则；带新条件不自动打开旧024游戏试玩入口（新版隔离入口由根提供）；保留旧故事规则。

### 036C 人物事件核心/工坊验收（2026-12-30）
真实工资测试使用同一 ShopEconomy 与 EmploymentService 发放2日低薪/3日高薪，WorldEventRuntime.nextConversation(...,facts?) 实际匹配警告与高积极性感谢；5日低薪真实待离职才匹配离职谈话。旧档/缺真实工资/错误员工ID不命中，非法条件拒绝。回答只改已有剧情信任，工资信任与ledger不变。5项人物集成测试含旧剧情两分支存档正常。
独立工坊 7461/#story，stage-036-employee-stories.mjs 从生产同一 TS 转译 rules.js；真实浏览器11/11，实际选择场景、模拟积极性/薪资信任/实付/状态、改阈值80→95阻止触发再恢复、低薪/离职条件、导出6幕并重导、恶意字段拒绝保留草稿、390px无横溢、零错误。证据 docs/evidence/TASK-036C-story-employment。旧工坊与试玩服务保留，带就业条件的包仅允许显式新版独立本地试玩入口（或导出），不向旧024送新包。
根读取 rt.employment?.getEmployeeFacts(actorId) 传 nextConversation 最后参数，按实际员工 onDuty 和当前真实忙碌服务安全选择；原剧情信任明确标记，不与工资信任混淆。实际游戏挂接、事件真实出现及保存回访等待根最终验证。

## 正式整合验收
v10/18036有实际员工管理入口，真实招聘员工小林、工资期望/实际调整、互斥岗位、真实多员工工作，桌面12/12与模拟触摸7/7、保存重载。实际初始日薪¥10调为次日¥15，另员工¥9.50招聘成功。正式两人 roster 上限当前2。多日真实工资账本验证不足/足额/高薪差异、积极性和实际工作效率、欠薪补发幂等；真实低薪离职风险及安全交接，未设置劳动关系现实含义。v11/18037实际从日薪¥10改为¥20，公共时钟推进真实两次发薪，积极性84/薪资信任6触发人物对话，真实选择后剧情关系信任单独+2不重复修改工资账本，保存刷新恢复6/6。收银锁定真实速度专项17/17，实际结算仅一次；旧档恢复保留原时长。进一步员工可自定义具体工作时段/正式排班编辑、更多候选、更多柜台工位与服务岗位仍待；美术与真机未验。
