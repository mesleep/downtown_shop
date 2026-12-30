# TASK-039C1 · 实际体力与原地休息核心（实施前）
基线05040ca，B1 v14调度已真实核心验收，C1只新增 explicit endurance-v1/v15，独立save key，不改v14/13/旧模式及UI、不扩cook/042/C2设施。独立工作树，原用户项目/入口不动。
- EmploymentService拥有每合同唯一 EmployeeEndurance（旧 staminaBps 仅同步兼容投影、旧recordActivity新模式不再扣加），候选稳定profile两种体力容量 prototype 2400/3200，恢复倍率10000/9500；实际TUNING待游戏验证，旧配置fingerprint不变。实际minute工作由物理前后坐标/phase/剩余及真实订单起止采样；after checkout统一记一次，最后一分钟不能漏，idle在班不恢复，offshift32，原地休息80×倍率。工资计算仍原唯一ledger，新模式移除低体力额外工资积极性惩罚，使用日实际负荷结算一次。
- 采用纯Endurance现有预留10%、警35%、强制<25%、休息至少15且>=70%再自动回岗。休息前先安全drain当前租约，无新工作：收银在真实锁定时长启动门内预估18×duration（含同拍已经做的服务上限），不足请求休息；已开始订单自然完成；补货在领新claim前用实际4邻域可达路线到仓→目标架、最低速度36px/min、加载及上架各最多5分钟计最坏消耗（含携货24/走路14系列），完成真实意向批次或在无预扣情况下安全撤销。不因阈值跨过就中止交易。咨询实际route/服务可安全停止，保留最大每分钟预留。新工作不足预留时早休息（若能力上限不足整个路径则标不可做，不反复休息）。保持员工实际在班可见，原地静止，释放原岗位后另一员工/玩家可接手。无设施模式禁止虚假slot；C2以后接现有port。
- 统一时钟 m：B1调度前读取耐力phase进 actor.available和eligibleJobs；按实际真实工作推进，收银前采 active订单，checkout后采实际服务分钟，统一record once；安全无claim且无实际服务时进入原地休息，下一minute真恢复。手动休息请求同样走drain，不能跳过最短时长/强制；自动恢复不改岗位配置。列表可读 getEndurance(id)/worker view，聘任候选capacity可见，离职真实释放后冻结耐力。
- v15 snapshot新增employeeEndurance(真实全部合同ID含离职历史)，每ID profile/clock/投影严格核对，旧employment shape不变；无员工=[]合法。保存恢复实际正在工作、drain、休息/恢复中严格一致，无设施时不得有facility phase。只使用真实新档/隔离测试；无旧档迁移。测试连续真实收银/搬运到低/休息/恢复，另一人真实接班、工资唯一、岗位配置持久化、无设施休息不移动不产出；禁止直接修改stamina伪造实测。H5 UI不在当前核心交付。

## 18:02 根确认属性与实际验收（非早期缩容量原型）
正式候选属性取10000（年轻店员）/12000（小林），恢复倍率10000/9500，数据在 EmploymentCandidateCatalog，只有显式 endurance-v1 暴露和使用。2400/3200只是审计初稿的试验数，**没有进入正式提交**。旧模式候选和配置fingerprint不变。测试采用正常正式供需参数与明确配置替换的高负荷测试场景，不直设体力或伪造订单；后者仅将真实顾客检查15→1分钟、产生概率100%、真实现金收银25分钟和耐心90–120，未改生产配置。
- 普通正式配置，300分钟实际雇员工作+安全停岗：251实际工作分钟（收银88、补货163），最低5176/10000，最后退到5152 后在班待命10分钟保持5152，不假回血。
- 普通正式配置的710分钟长班，按实际采购库存每80分钟续可用货物、真实顾客路径/收银/搬运，累计554实际工作分钟，最低2208/10000，forcedRest=true（正常默认参数即能实际触发，无需跨日或缩体力）。
- 高负荷真实单员工：t484工作开始耗体力、t1114真实当前活跃收银排空完成后 rest_here，原地位置不变且在岗可见，剩2340/10000，休息时无原岗位claim、无补货交易/收银operator、不可手动提前恢复。t1173满足至少15分钟且达到70%，原地休息59分钟后真实重新分配岗位。draining、resting均完整逐字段保存恢复；这轮新雇小林接到工作但在同一休息窗口未成交，不宣称其成交。
- 另一轮双真实员工高负荷：t1136年轻店员处于强制原地休息，小林实际完成订单 store_order_shop_main_customer_000031_1，账本恰一次；观察至该刻15笔真实sale。跨实际薪资日两人各一笔实际工资，无重复，并完整保存恢复。无设施时只有原地恢复；没有任何仓库/休息座位附加收益。
- 新v15空roster/严格独立save key正测，伪造合同体力投影无法恢复，旧v14/v13仍严格旧形状。新UI可读 getEndurance(id)/getEnduranceProfile(id)，EmployeeAutomation.getPresentationState().endurance 和 work.statusLabel；员工管理手动休息用原setResting，必须在真实交接后自动进入或恢复；旧 contract.resting 字段在新模式始终false（不触发旧隐藏），应读 endurance.phase。新档 GameRuntime getOrLoad/createNew(...,"scheduled-work-v1","endurance-v1")；键 ENDURANCE_MAIN_KEY/BACKUP_KEY in EmploymentService。
- 实际 Creator 3.8.8 Web Mobile build Task Finished（CLI36），core/full TSC（resolveJsonModule）、content3/3、OpenSpec strict通过。全量上一轮1050通过/3 opted experiment skipped；新增普通长班实际用例另1/1通过，最终全量结果另记录。H5 v15正式UI/物理Android未验，未发布、未迁移用户存档，C2实际设施、cook调度及042仍另任务。原地休息在同一合法脚位，不占服务资源；现有员工互相非实体阻挡，若视觉重叠后续按真实服务点与美术处理，不为避免重叠私自移动休息员工。
