# TASK-048 · 外出采购员工可观察
## 事前记录 · 2026-12-30 22:39
授权：用户要求继续今日尚未完成的《小城有间店》开发。前一轮 046 已交付真实外出采购，明确未交付完整街道/市场员工表现。本任务独立 worktree feature/task-048-procurement-visual（基线 6693609），不碰主工作目录或已有个人试玩档，等待根协调合并与构建。不改既有 v20 入口。
- 现状：GameBootstrap 只在顾客店区创建 additional employee views；员工真实外部旅程在 ProcurementService 存档，EmployeePhysicalWork 仅保留实际店内脚位，不得用店内脚位画街上员工。
- 目标：街/市/店同一 ID、真实位置与逐分已走轨迹、等待办理静止、有效报价返程/收货抱箱，取消空手。场景切换、restore、旧档无假人无重播。仍不提前入仓付款。
- 文件：EmployeeProcurementService.ts（内存只读投影，保留原 step）、EmployeeWorldView.ts（既有动画/箱子）、GameBootstrap.ts（区域同步）、纯展示 adapter 与对应 meta/单测/真实采购集成验收。新增文件 meta 按工程现有 TypeScript 资产约定登记唯一 UUID，配置/场景/旧资产不改。
- 范围回退：独立源码提交可逆；不增 schema，存档、设备、交易、路线、世界时钟全不动；不另开 Creator 并行进程。录像不入 Git。
- 验收：真实运行的采购逐分钟轨迹与现有路段核验；市场停步；报价后 carry；取消/拒绝/归岗及 v20 快照复原；旧员工仅店区，切场景无跨区重复；桌面/横屏触控真实游戏截图（根协调后）。全量 TS、Vitest、OpenSpec。未执行不得标通过。
- OpenSpec: [proposal](../../openspec/changes/employee-procurement-world-visual/proposal.md) · [design](../../openspec/changes/employee-procurement-world-visual/design.md) · [delta](../../openspec/changes/employee-procurement-world-visual/specs/employee-procurement-world-visual/spec.md) · [tasks](../../openspec/changes/employee-procurement-world-visual/tasks.md)

## 追加事前记录 · 22:43
用户强调界面用图形与自然交互，避免大段文字/缩写。补充验收：真实行走方向、抱箱足以区别去返；市场办理与仓内验收的定时阶段在名牌上方显示小型票据/卸货图形 + 进度线，进度由现有 serviceRemaining 数值推导，不建第二个倒计时；短中文状态不遮挡场景交互。不增加提示弹窗。
