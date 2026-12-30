# TASK-035B · 热食设施与真实用餐空间（实施前）
2026-12-30，根合并基线025d785。035A crowd-v1 的粗格/16px路网、035B经济核心和服务已接入开发分支；本阶段新增真实设施规格与座位/热食工位派生、编辑器和几何视觉。尚不负责 GameRuntime/GameSave/GameBootstrap/CustomerStoreSimulation/DynamicCustomerRoute 接线，由根与035A接入；不改旧档、旧模式和原型。
- 显式 `withPreparedFoodConfig` 的 StoreLayoutDefinition 标记 preparedFoodMode:food-v1，且只有 deriveCrowdShopDefinition 在该模式下增加热食设施目录。旧config/legacy/coarse v8/crowd v9不变。每个既有 stable shelfContainerId 有热食柜 variant，2×1 粗格（160×80），8份柜台基础容量、真实换型费用 ¥80 TUNING，品类限制 category_prepared_food；现有结算/库存检查保留。加工中的柜不得换成普通架由经济守卫；玩家入口通过正式编辑器。餐桌2×1、吧台3×1 真实占格，使用 kind:decoration + data tags：food_table/food_bar，保留原布局schema，不设影子仓库。座位服务邻格不占静态布局（由顾客/工人真实站位和占用独占），不可与柜台等角色共享同一点。餐桌可四周配置4个座位候选，吧台沿同一面3个，按实际可达性过滤，明确少于理想席位不伪造可用席。
- `resolvePreparedFoodSpace(snapshot,definition,route?)` 从 committed snapshot 通过共享 StoreAccessibility 16px 可达 cells/32px clearance，按实体实际 footprint 与朝向（南/西/北/东 front）、点单与取餐在正面不同1/4与3/4、员工背面中心；在邻边候选中枢轴≤80px、分隔≥32px，排除固定入口/仓库/收银队列、其它已选服务点；真实 route point ID 依实际坐标解析，不建立第二路网。座位 ID 以实例+局部座位槽稳定，pointId 映射真实 nav。热食柜只有三个端口齐全才可运营，桌/吧台至少一个可达座位才合法；装修可达性验证与该几何一致，失败不落草稿/提交。输出 getStations、getSeats、getAddonAccessPoints(containerId)、station/seat实际路网ID、issues；不持有状态或自己创建订单/员工。root/035A真实路由使用这些端口、036真实员工物理入站。
- Cocos 等距几何：柜台热食展示盘、桌/吧台低台面/座位标识，沿真实占地/排序；不生成图片。通用装修面板分页（室内装饰每页6/货架每页4，固定旋转/撤销行不覆盖；保持旧首屏按钮和可操作性）。热食柜名称注明 热食、容量/费用/占格；餐桌/吧台可选放置。点餐/取餐/员工作业/座位真实点可供根和角色视图显示。
- 原型参数 TUNING；不改现有服务/存档入口；无正式音频/美术。验证：真实布局换型结算与未解锁/重叠/不可达拒绝、旋转端口和真实路网ID、餐桌/吧台实际占格和容量/临近阻塞、无重复服务位、旧模式无目录增量、全部核心、真实Creator生成.meta及独立浏览器/构建证据（能运行方另记）。如实际空间无法摆放，报告并验证可实现几何；不能伪造通道或绕过真实布局。

## 实际结果（NEEDS_REVIEW，16:27）
- `PreparedFoodFacilityCatalog.ts`/显式 config layout 标记只对 food-v1 + crowd-v1 +80粗格追加热食柜三项及餐桌/吧台，热食柜真实同容器换型、8件基础容量、¥80换型、严格品类；旧模式不添目录。不更换任何原外档/老资产。
- `PreparedFoodSpace.ts` 由真实已提交布局+实际16px route derivation 提供点餐/取餐正面与员工背面三点、座位及连带购买实际访问点；剔除固定资源和普通架端口，使用唯一可达nav节点、32px分隔，墙边/不可达明确错误。实际 StoreLayoutService 草稿预览、确认及严格恢复沿同一 gate。
- 真实测试例：保持其它默认设施，`shelf_daily_main`→`shelf_daily_hot_food` canonical gridX30/gridY12/rotation0（世界480,192）；旋转90°合法gridX35/gridY12；`deco_dining_table` gridX40/gridY17/rotation0 可实际容纳两席(nav_42_24,nav_47_24)，`deco_dining_bar` 相同锚点 rotation90可实际三席。柜台背面被堵但旧普通架可达的案例已明确拒绝。
- 真实 Cocos 几何 props（热柜托盘、冷柜玻璃、桌面/吧台、实际座位与三色端口地标），正式装修面板新增分页与短提示，原旋转/撤销/确认行不被多选项覆盖。未生成贴图。
- `PreparedFoodService.interruptWorker` 支持真实厨师调岗离职时取消在制工作且损耗一次，无退回金钱。
- 5/5空间核心、员工/订单原专项与全量 `npm run test:core`138文件967测试通过；`npm run typecheck:core`通过；Cocos3.8.8真实日志 `build Task (web-mobile) Finished in (7 s)`、CLI退出36（已有工具链行为，不宣称退出码0），build/web-mobile生成；真实Creator生成并提交6项元数据。隔离临时本地HTTP与真实Chrome加载生成版，游戏标题实际绘制、canvas存在、pageerror=0/requestfailed=0，未访问旧端口与存档。当前分支 Runtime 尚未显式启用新餐饮模式，**仅 H5 启动验证，不称餐饮UI/正式旅程实测**，完整B实机接线及截图由根合并后的新版本验收。
