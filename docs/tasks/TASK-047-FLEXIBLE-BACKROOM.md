# TASK-047 · 正式经营后场可调布局（实施前，2026-12-30 22:39）
基线 6693609 / feature/task-027-iso-production，tracked clean（已有 node_modules symlink 未跟踪）。用户要求继续当天未完开发、完成后提交远端。继承 v20 的打烊准备、初始员工、招聘、代理采购、独立扫码、工资租金与手工经营，保留 v17/v18 固定后场实验、v20 及所有旧入口和档位。开新显式 v21 /town-shop-047/ 独立主备 key，不静默迁移旧档。另一个任务可独立实现外出采购动画，不抢改核心文件。

## 实施方案与分期
见 openspec/changes/flexible-backroom。复用 042 双导航几何 proof、039C2 真实休息槽、既有布局结算/库存/采购。先提供 8×7 的 4/3、5/2 前后行，扩建后实际 8×8 的各合法行；门列可选，并用后仓预览选择粗格中的架/椅、旋转、删除、新添。前场依旧使用现有装修编辑器；候选前/后场、门口、货架服务、热食/餐区、员工/玩家路径全部通过方可确认。新增架/椅使用整数分费用（可调：小架¥10、大架¥20、椅¥15），默认已装真实40+40+80仓架给160容量；移位/旋转不重复收费，撤除无返现，同一未购买架不能凭空出现；使用单一经济仓库容器，容量随实际架合法占地更新。仓架为整体容量分配，非逐架库存。无座位仍可原地休息。完整空店模板、逐类仓架槽位管理、高级休息设施UI以后另做（目录可扩展）。
- StoreLayoutTypes/新 FlexibleBackroomProfile/Config overlay：显式独立模式，存档 outer v21 新 marker 保存行列、设施实例/序号、付费依据。旧 v4 室内布局快照不改写：marker 与现有 committed layout 一起严格解析和派生；不持久化墙、比例、容量或路线副本。
- StoreLayoutService/StoreLayoutRuntimeFactory、PreparedFoodSpace：以 proof 生成真实隔断/门、仓架/椅、双角色路线；普通装修候选另过 proof/食品门；顾客节点不能进后场，员工/主角可经实际门到仓点或椅；拒绝不合法候选，不重定位演员。员工去椅/RestSlot 继续共享 claim/体力。
- GameRuntime/ShopEconomy 与恢复/验证/SaveSlotStore：候选必须闭店排空、无任务/采购、位置安全、库存与余额足。安装一次 layout fee 与 warehouse capacity 同一事务；旧增长仓加成归零只在新模式；先构造验证全部候选再结算/提交并同步路线/交互。运行时新模式须拒绝非权威 caller 的仓容量修改，存档恢复从 geometry 重建库存容量、检查新增设施的收费凭证。
- GameBootstrap/TownPresentationView/ShopIsoArt：后仓独立管理入口、2D 格预览显示边界/门/rack/seat/营业家具、实际容量 & 费用、候选非法提示、撤销/确认；同一真实实体渲染低墙，真实门与玩家/员工路线。继续正常前场装修、设备/进货、餐区。所有旧模式 UI 不变。
## 验收计划
专项实际 Runtime 测试初始 v21、两个合法比例、门换列、架购/摆/缩容量/成本拒绝、员工/玩家路径及客户不进仓、椅真实 claim、采购依旧完成、v20/v21 严格存档槽，非法 marker/锚/容量/凭证拒绝；全量 core/TS/strict OpenSpec。实际 Creator build 只协调一次，单独 /town-shop-047/ H5 Chrome 桌面/触控走路径、确认分区/采购/保存刷新，旧入口 HTTP/旧档保持。截图/JSON 可提交、录像不提交。实际结果、未测范围另记；若不足不称最终交付。
