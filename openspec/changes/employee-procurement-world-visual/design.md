# Design
- EmployeeProcurementService 一次实际 step 成功后保留本分钟、本订单、本区域的行走轨迹和执行速度。新分钟没有相应执行或恢复时不回播；跨 portal 轨迹为空。朝向由当前真实 leg 的 nextPoint 或已到达端点的上一段推导。取消所用 abort leg 由现有服务计算；不另造路线。
- 只读 ProcurementPresentation 加 motionRevision/walkTrace/walkSpeedPxPerMinute/heading/carrying，全部由现有订单旅程和本分钟内存样本推导；pending_dispatch 不覆盖原岗位动作。carrying 严格共用 step 现行有效货物返回条件（marketQuoteCents 非空、未取消、无拒绝原因，返程/向仓/收货），不是额外库存或提前付款。
- 纯 EmployeeWorldPresentation adapter 按区域过滤/投影：普通员工仅店内；有 journey 的采购员工仅在该区域；外出过班安全返回仍展示，门口切换无重影。Bootstrap 每场景初始及非暂停帧同步 roster，复用 EmployeeWorldView 与原 ID 生命周期；legacy 独立店员保持现有行为。
- EmployeeWorldView 在角色常规/采购 motion source 切换时重置 EmployeePresentationTrace，插值只消耗核心真正踏过的路径角点；断点 snap 到当前权威位置，现有朝向/等距投影/深度层级。办理停步，返程抱箱；状态名牌只显示真实阶段。暂停不推进；0dt 初次/读档/跳跃不制造位移。
- 旧档结构、SKU 与经济事务完全不改。047 合并时可复用相同外部表现接口。新增数据与源码测试；H5 独立上下文按真实玩家门口操作/采购流程验收桌面和横屏触控。
- 办理/收货用小型图形与真实剩余分钟进度线提示，去程/返程用真实行走及箱子区分；短中文标签，不新增大段文字或步骤弹窗。
