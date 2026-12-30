# TASK-039A1 · 真零员工开局核心（实施前）
基线 f30cbff，依 TASK-039B1-C1-INTEGRATION-DESIGN §0A。用户希望开局自己经营或自主早招工，不假造初始店员。此段只接纯Runtime、Roster、统一存档与真实经济/咨询门禁，不改Bootstrap/UI、原040/041入口、商品价格与现合法布局；空白商业空间另阶段。
- 显式 solo-start-v1 末尾参数，必须叠 manual-work-v1 + v11模式，outer v13。真实初始 employment.contracts=[], EmployeeRoster.workers=[], WorkClaims actors只player；不建EmployeeAutomation实例、不建1分工资、无员工food offer/剧情宿主。保留现规则/候选与启动资金。新增 runtime.getEmployeeAutomations()、getOperatingMinute()、legacyEmployeeAutomation nullable；旧 employeeAutomation getter只给v1–12，v13明确拒绝，不隐藏假实体。新UI另接真实列表。Roster以startMinute拥有自己的lastProcessedMinute，即使空阵容逐分钟推进；first hire任一合法候选、真实合同+Actor登记+真实物理路径，工资日按实际聘期、固定容量2。旧v10–12构造/快照/行为兼容。
- v13保存无outer employee，仅employeeRoster v2={schemaVersion:2,lastProcessedMinute,workers:[真实在职及离职历史EmployeeSnapshot]}，与Employment contract双向匹配、稳定ID和时间一致、checkout owner/consultation answeredBy/food cooking worker必须对应实际历史或现职；player可合法收银和答疑。原房租等费用继续，nonnull空EmploymentService抑制旧固定工资生成。旧v11/v12不写新字段；v13独立town_shop.save.solo-start.main.v1 / backup.v1，默认旧key拒绝v12/v13，相互拒绝写入。旧档保留、升级复制不在此段实施。
- 恢复严格区分v13，先同配置overlay、真实布局/economy/顾客/Employment/claims，再空roster构造/实际restore workers、manualWork cross check并复核整图快照，不自动hire或触发事件。现员工故事角色只由真实Roster提供；旧UI调用legacy getter不可在发布之前绕过。玩家答疑通过现场实际request/position、pause/工作互斥门禁；无员工不能制造热食。旧模式服务不变。
- 验收空员工无工资/offer、真实采购→实际导航搬运→收银真实成交/答疑、七日实际统一分钟运行无工资重复、不凭空收入；空档和首招后保存恢复、候选两种首雇、路径/实际工资日期/唯一扣款、容量2与非法employee/clock/wage/owner/未知旧字段/存档槽拒绝。当前任务不假称新UI或B/C已完成。

## 实际核心结果
- Runtime新末参数solo-start-v1、真实空roster与独立时钟；getEmployeeAutomations/getOperatingMinute、legacyEmployeeAutomation nullable（旧getter明确拒绝v13）、Roster.isSoloRoster/getLastProcessedMinute。既有非空 EmploymentService 已天然支持零合同并关闭 legacy固定工资，无需改变财务规则。招聘候选可首次原店员/小林，真实合同、物理演员与WorkClaims actor登记。无员工Food offer为空；新player现场答疑API和真实位置/员工身份/工作互斥检查，拒绝不在场或冒充员工；人物故事仍按真实Roster交给后续UI接线。v13独立键、roster v2唯一演员集合，v11/v12原结构原字节均保留。
- 专项4/4：真空员工/合同、actor仅player、空档恢复；采购后真实导航搬12件、实际顾客咨询一次、自己真实收银成交一次；按统一真实分钟推进完整7日，从480→10560，起始100000分、余额89440分，租金6000分、工资0、1笔真实sale、1次玩家回答，钱包与账本守恒，结束恢复一致。该试验只证明时间/工资/账本稳定，未持续7日手工经营，不能推论041平衡。另两种候选分别先招、实际物理上架、标准合同日薪按到期真实扣一次、重复分钟无双扣、再招第二人并恢复；空假员工、坏clock、未知operator、旧section和错误slot均拒绝。旧v11与v12的storage字节未变。
- typecheck:core通过；全量153文件1043/1043通过、3个既有Growth041长审计用例默认skip（未在本任务开启）。旧fixture仅增加类型收窄以匹配employee可选及roster union，不改断言语义。尚未新UI、触屏或真实浏览器验收，不宣称用户可玩；041资金/空店布局/多业态与B/C未做，v13用独立入口和新档，既有040不动。未增加新Cocos脚本资源，无需新的.meta。

- 实际 Cocos Creator 3.8.8 Web Mobile 构建日志 Finished in 7s（既有 CLI exit36），此独立分支仍默认旧入口；无新资源.meta，无新模式浏览器验收。
