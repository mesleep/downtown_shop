## Context
048 的后仓配置在 FlexibleBackroomConfig，业务角色队列由 EmployeeWorkRoster.setPolicy 提交 WorkScheduler，现有采购需预算及货品。
## Goals / Non-Goals
保持 048 店内场景、角色、时钟、经济和合同。不改真实存档或旧入口，不增加扩张系统。
## Decisions
- 在 tests/integration/simulation 同种子同资金、相同开门时段、首批相同备货，实跑真实顾客、收银和财务。记录到店、峰值、等待、单数和库存；对比后决定 TUNING。
- GameBootstrap 识别 049，GameRuntime 和 FlexibleBackroomConfig 构造独立带版本的单架店铺，容器、目录、路径和画面同源。GameSaveSnapshotValidator 保持版本与指纹强校验，以配置标记区分旧档。仅调整早期顾客生成，保留成长可能。
- EmployeeWorldView 与 GameBootstrap 处理员工点按，场景内小浮层按当前人员锚定，第一次选工作仅改本地草稿，第二次选择再调用现有 roster，显示实际结果，可取消。EmployeeManagementView 去掉新版岗位页入口，薪资合同等保留。采购转交现有明确数量预算的操作，禁止伪成功。
- 独立 Web Mobile 包和回环服务，文档和证据在 docs，录屏本机，推送仅新分支。
## Risks / Trade-offs
旧档配置若不匹配不得套用或静默清档。员工当前忙碌需区分意向与已执行。过稀客流影响工资与租金，验证后只调前期，不擅改全局。
