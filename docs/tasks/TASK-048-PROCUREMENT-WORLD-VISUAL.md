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

## 实现与已验证结果
- 复用既有 EmployeePresentationTrace 放置纯展示 selector（不新增 Cocos 脚本资产，故无新增 meta）。ProcurementService 的只读展示字段与内存中的真实逐分轨迹不参与存档；区域切换只同步同一员工一次。市场办理/验收图标取真实处理进度，返回有效订单才抱箱；取消空手。
- 两项真实 Runtime 集成验收覆盖连续六段真实路线、区域唯一性、地理位置、动画轨迹、停步、取消、跨区域存档复原、一次性经济事务；无额外存档字段。无用户实际存档读写。
- 最终代码（含进度图标）的 core TypeScript 和完整 TypeScript 均通过；Vitest 165 suites / 1097 tests 通过，4 opt-in tests 跳过，26.54 s；OpenSpec strict 24/24 通过。
- **尚未验证：** Cocos H5 桌面与横屏触控视觉、截图和实际场景切换画面。待根工作树合并 047/048 后进行，不能以 Runtime 自动测试替代视觉验收。未在本工作树启动 Creator、未修改试玩入口。

## 合并版 H5 实际验收 · 2026-12-31
- 验收基准：047/048 合并版 v21，提交 `4af1c15`，`http://127.0.0.1:18037/town-shop-048/`。真实 Cocos H5 Chrome 桌面（1280×720）10/10，模拟横屏触控（844×390）10/10；均无浏览器或网络错误。以上覆盖前节待验收项，非用户本人试玩。
- 从空库存打烊的新游戏实际 UI 委派员工采购 5 瓶水；去程空手，离店后店中不存在重复员工；同一员工在老街实际位置出现并行走，市场办理显示真实票据和进度线。办理期间实际保存并刷新网页，同一员工、订单、区域恢复；返程市场和老街显示实际抱箱，最终后仓验收显示卸货图标，完成后移除箱子/图标。两端均仅完成一次采购交易，实付 ¥4.70，最终入仓 5 件。
- 浏览器用真实注册的门切换场景（测试夹具跳过玩家走路，未跳过或改写员工路线），按统一游戏时钟推进，镜头仅用于画面取景。独立浏览器上下文，未读写用户正式存档。截图为实际画面，不是渲染样机；未提交录像。
- 观察局限：市场票据图标与批发采购柜台文字短暂接近/轻微重叠；后仓员工状态与附近货架容量文字轻微重叠。横屏仍能识别员工和相关图标，未阻断交互；复杂世界标签避让留为后续可选优化。未在原生手机或微信真机运行。
- 复现：通过 `ISO_URL` 指向已启动的合并版，运行 [run.cjs](../evidence/TASK-048-world-visual-browser/run.cjs)，并设置 `TEST_OUT` 为独立目录；横屏触控追加 `TOUCH=1`。证据：[桌面完整结果 JSON](../evidence/TASK-048-world-visual-browser/desktop-result.json)、[横屏触控完整结果 JSON](../evidence/TASK-048-world-visual-browser/touch-result.json)；[街道去程](../evidence/TASK-048-world-visual-browser/desktop-01-street-outbound.png)、[市场办理](../evidence/TASK-048-world-visual-browser/desktop-02-market-processing.png)、[市场抱箱](../evidence/TASK-048-world-visual-browser/desktop-03-market-return.png)、[后仓验收](../evidence/TASK-048-world-visual-browser/desktop-05-shop-receive.png)、[触控市场](../evidence/TASK-048-world-visual-browser/touch-02-market-processing.png)、[触控街道返程](../evidence/TASK-048-world-visual-browser/touch-04-street-return.png)。
