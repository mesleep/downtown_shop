# TASK-039B1 · 实际主岗与备用岗位核心接线（实施前）
基线 4dba339，采用 A1 zero-roster v13 作为前置；新增 scheduled-work-v1/v14，独立新档，不操作旧用户存档。此小步只支持实际 cashier/restock/consultation，暂不开放 cook 调度（v11–13旧厨师仍正常），不接C1、A1 UI或042。详见 TASK-039B1-C1-INTEGRATION-DESIGN.md。
- WorkScheduler 注入 ManualWorkRuntime 单表，恢复原地；scheduler snapshot 唯一内嵌 claims。主岗无真实可做任务满3游戏分钟再备用，玩家明确在现场收银争用可发出 drain、返回未占用提示并重新申请，不能抢活跃订单。玩家补货仍单lane；咨询回答同一实际请求锁。
- Roster政策配置独立于 EmployeeAutomation 的实际执行任务；雇佣注册scheduler；停班/换岗/休息有活动时先安全drain（暂拒绝旧直接手动休息/请假或离职时正在执行，不虚构休息）。调度使用上一拍真实需求（新顾客下一分钟可发现），实际现有业务服务计时仍统一分钟；补货一批或咨询一条完成后明确idle待释放，结账活跃完成后释放，不能重启新单。既有路径、存量、费用和订单规则不改变。
- 新 v14 保存以 v13 空roster结构+workScheduler代替workClaims，恢复严格实体验证；旧v11/12/13精确行为不改。测试真实采购/员工路径搬货/队列销售、主备切回、玩家争用、同岗两员工不重复、在途/排空恢复。暂不交付H5 UI（后续根接API）；实际真实 runtime核心测试而非纯scheduler假任务；Creator编译能做则做，未验证用户操作明确报告。

## 实际核心验收（17:55）
- 实际生产配置 GameRuntime 新模式，无默认员工，真实采购54件、雇员主收银+备用补货/咨询。在无主岗需求后走仓库/装货/上架；真实顾客进入队列时出现 restock:to_storage/loading/to_shelf/shelving:draining，完成批次后清至idle:draining，随后实际走收银台、准备、到岗、真实一笔账本sale。装货途中、draining持货途中、真实active收银均完整保存恢复逐字段一致。
- 两真实雇员同主岗/同备岗，actual claims actor/jobKey均唯一；玩家走到真实仓库时员工持lane，真实 beginRestock 拒绝。玩家走到实际收银点明确请求接班，保存 pending、刷新，员工原订单账本恰一次完成，玩家真实接班取得唯一cashier claim；主动排空后释放。v14新主备可存读，旧v13 slot拒绝v14，重复workClaims section拒绝。
- 实际咨询员工认领具体实际request，追顾客路途中保存恢复，实际回复唯一请求；玩家同步答复经共享lease门禁。员工真实工作仍同现有物理/经济服务，未更改价格、路线资产或体力公式。
- 完整套件 1046 passed, 3 opt-in audit skipped（154 test files passed），旧 v12/v13+纯scheduler联合回归18/18，新集成3/3；后续强化 save validation 和 drain assertion 后新集成仍3/3。core tsc通过；content 3/3；OpenSpec targeted strict valid。
- 调度入口：GameRuntime.getOrLoad/createNewFromConfig(...,"solo-start-v1","scheduled-work-v1")；employeeRoster.setPolicy(id, roles) / getPolicy(id)；worker.getPresentationState().task 实际岗；manualWork.scheduler.getClaims/exportSnapshot；scheduled mode keys SCHEDULED_WORK_MAIN_KEY/BACKUP_KEY。B1不开放cook（从 UI 不能显示可选）。玩家争用收银返回false并保存pending，现场等待真实分钟自动安全交接；离开待岗点自动取消，UI不可暂停等完成。真实新 profile 是 v14，而 v13/以前路径丝毫未迁移。A1 UI、B1 UI实际新入口与物理安卓未验证，本核心未发布。C1和042、cook排空及完整UI需后续。 
