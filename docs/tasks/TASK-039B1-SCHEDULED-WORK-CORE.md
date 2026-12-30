# TASK-039B1 · 实际主岗与备用岗位核心接线（实施前）
基线 4dba339，采用 A1 zero-roster v13 作为前置；新增 scheduled-work-v1/v14，独立新档，不操作旧用户存档。此小步只支持实际 cashier/restock/consultation，暂不开放 cook 调度（v11–13旧厨师仍正常），不接C1、A1 UI或042。详见 TASK-039B1-C1-INTEGRATION-DESIGN.md。
- WorkScheduler 注入 ManualWorkRuntime 单表，恢复原地；scheduler snapshot 唯一内嵌 claims。主岗无真实可做任务满3游戏分钟再备用，玩家明确在现场收银争用可发出 drain、返回未占用提示并重新申请，不能抢活跃订单。玩家补货仍单lane；咨询回答同一实际请求锁。
- Roster政策配置独立于 EmployeeAutomation 的实际执行任务；雇佣注册scheduler；停班/换岗/休息有活动时先安全drain（暂拒绝旧直接手动休息/请假或离职时正在执行，不虚构休息）。调度使用上一拍真实需求（新顾客下一分钟可发现），实际现有业务服务计时仍统一分钟；补货一批或咨询一条完成后明确idle待释放，结账活跃完成后释放，不能重启新单。既有路径、存量、费用和订单规则不改变。
- 新 v14 保存以 v13 空roster结构+workScheduler代替workClaims，恢复严格实体验证；旧v11/12/13精确行为不改。测试真实采购/员工路径搬货/队列销售、主备切回、玩家争用、同岗两员工不重复、在途/排空恢复。暂不交付H5 UI（后续根接API）；实际真实 runtime核心测试而非纯scheduler假任务；Creator编译能做则做，未验证用户操作明确报告。
