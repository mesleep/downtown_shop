# TASK-029 · 员工真实行走、分批补货与到位收银
2026-12-30 CST，IN_PROGRESS/实施前。用户表示晚上验收028，白天继续剩余开发。基线 028 @60102e4，Cocos 3.8.8、920 tests，真实80px粗格、通路、自然遮挡。依据空间与员工设计阶段 C、经营优先原则。当前 EmployeeAutomation：cashier 赋岗立即占台、restock 每15游戏分钟全店批量转移、consultation 每分钟回应；EmployeeWorldView 一直固定在柜台后、idle。布局没有真实员工工作时间成本。
本轮先做既有单员工物理工作，作为 C2 招聘、多员工、技能、体力、工资与调度的基础；不假称完成 C2。不扩世界、不改玩家028移速、顾客逻辑、手动补货、商品价格基础、原美术、已有事件和真实交易。原员工ID不变。

## A 核心，先设计再改
1. EmployeePhysicalWork/WorkNavigation 纯TS，复用 StoreAccessibility.buildStoreAccessNavigation 的 committed 布局定义、16px通道格/32px clearance/reachableCells 与现有 report 服务位。四邻路径确定性，校验每段，不能穿角/架/墙。storageReachCell、shelves[].reachCell、checkoutReachCell 保底；收银优先柜台后侧邻接可达安全站位，无法到后侧用既有到达位；不硬编码旧位置。起点为合法脚位/可连最近格，无路明确 blocked、不交易。按实际布局、稳定次序，无随机。
2. 同一统一游戏分钟推进位置，80地面px/游戏分钟（约一大格/分钟，625ms对应真实128px/s），逐段消费路径预算，保存路线/目标/余量或等价可恢复状态。状态建议 idle/to_storage/loading/to_shelf/shelving/to_checkout/checkout_setup/cashier_ready/to_consultation/consultation_ready/blocked/off_duty。切岗取消旧意图、清路，下一分钟新任务；离岗/请假服从原规则，不瞬移/虚构交易；既有 checkout.leaveStation 处理换岗中的订单。布局成功提交后重验脚位与路径；若被新家具覆盖，仅在提交时确定性最近合法安全格复位并清旧任务，不改变账本。真实角色位置不由渲染控制。
3. 补货仅有仓库存货及架有空间时启动，按原 planAutomaticRestock 确定首个目标架。去仓，loading 2游戏分钟，再去可达架，shelving 2分钟。到位工作完才重算原计划，过滤该架并按原稳定序最多12件/趟；调用同一 ExecuteAutomaticRestock（保持玩家定价、原序号/TransferStock/账本/idempotency）。搬运中只保存意图、不预扣、不虚构额外库存，人工补货/顾客/调价后到位重算；空批不产交易。完成后回仓下一趟（原15分钟可用于闲时扫描，不得一次瞬补全店）。每趟量/取放耗时保留可调常量，后续员工能力另项。
4. 仅到实际收银服务点、准备1游戏分钟后调用原 CheckoutService.enterStation。玩家占台则等待，不抢单。未到位/离岗不占台，不新增成交逻辑。咨询先到合法公共服务位（如已有入口候位）再原 answerOldest，不搞个体追踪。保留员工剧情和原信任。
5. 所有逻辑仅统一游戏分钟；advanceTo(N) 与逐分钟等价，恢复不重做交易、取消活跃收银或清剧情。存储工作位置、路径/目标、阶段、计时等必要状态并严格校验。员工物理状态下 occupiedBy===employeeId 必须 cashier_ready/onDuty/合法服务位；原 lastRestockMinute 旧整15校验仅 legacy；序号必须大于实际已用交易序号，不重复。
6. 选择明确 opt-in：在 EmployeeAutomation 最后新增可选 physical context（实际 committed layout provider），在 GameRuntime.createNewFromConfig/getOrLoad 最后新增可选 employeeWorkMode "physical-v1"。生产029新粗格新局显式启用；旧 v6/v7 + employee v1 严格保持原逻辑，避免在途旧档丢状态。新模式 employee v2 / 外层 v8，要求 coarse v4 + 物理标记，旧版拒读 v8，损坏新档拒绝不默认清空。新 GameSaveService 恢复时按版本装配 context，GameRuntime.reconcileStoreLayoutAfterCommit 调用重规划。旧默认API/tests保留。同步 DATA_SCHEMA、严格 validator/roundtrip。新预览独立18030，用户的18029同源027b/028及历史档不触动；不自动升级真实档。
7. Presentation契约保留 getPresentationState().task/onDuty/stationedAtCheckout，新增可选 work: {phase:string,position:{x,y},motionRevision:number,walkTrace:readonly {x,y}[],walkSpeedPxPerMinute:number,targetShelfId:string|null,targetName:string|null,statusLabel:string}。position 权威脚点；walkTrace 为上次真实 advanceTo 经过的全折线（含转角、始末，未移动空/单点），revision 仅实际位移或明确 reset 增长；transient trace 不需保存，恢复从实际位置开始。若接口调整先通知表现模块。缺 work 保持 legacy 静态呈现。

## B 表现
EmployeeWorldView 对 work 模式按实际 trace 逐段消费，不用起终直线穿架或自己生成虚构移动；同 revision 不重复追加，真实dt和 config realMillisecondsPerGameMinute 控制（80/0.625=128），暂停0dt冻结，离岗/重置/重建安全复位。有约1游戏分钟呈现延迟，装卸/到位准备足以对齐。实际位移决定八向朝向步态、脚点、027自然遮挡；名牌和 HUD 真实短工序词（去仓、搬货·货架、上架、去收银台、在台、无货/无通路等），不新增长弹窗。原岗位选择仍用原入口，街道不浮员工。旧档原位置静态保留。不得动玩家028速度和素材。

## 验收
A：旧全量核心回归，新测试真通路/逐段净空、旋转移架导致路径距离/送货时长差异、切岗/离岗/无路/满架/人工补货重算；每趟≤12、库存守恒且只有工作完成才改变；真实到位才占收银、原订单和事件；v8中途存档恢复后续跑账本一致，v6/v7旧模式，损坏新档拒绝。真实经营模拟两套合法布局证明距离不是装饰。明确实现边界。
B：实际 Creator 3.8.8 Web Mobile 新独立18030 /town-shop-029/，桌面及模拟横屏触控：采购→分配补货→员工走仓/架/转向/停装卸→库存增加→分配收银→到位交易；切岗、保存刷新、装修后重规划，实际画面/截图/短录像仅本地，不提交视频。单测不能代替画面。旧入口和档未动，Git本地提交、OpenSpec strict、标明真实验证以及Android/微信真机未测。C2后续另立任务。

### B 实现前细化
表现由一个无 cc 依赖的 EmployeePresentationTrace 消费权威 trace：首帧/重建/离岗复位到权威脚位；每个 revision 只接收一次，只有轨迹起点接上最后排队点、终点等于权威脚位才追加，否则视为显式重定位，不画跨越障碍的直线。实际 dt 的地面路径距离推进步相，方向取最后实际段的投影；0dt 不消耗/不重置步相。员工标签随可见脚位更新，移动积压期间用“行走·目标”避免提前显示已在柜台，HUD 保留真实领域工序。新增纯测试覆盖折转、重复 revision、重定位、停走和暂停。

### 用户补充（实施前）
员工从仓库去货架应有抱货箱可见反馈；本阶段原型优先，使用简单几何箱，不制作正式图片。箱子仅 to_shelf/shelving 时显示，位置在腰胸而非头部，随真实朝向和步相略微起伏，向后走时放在身体后层。它表示正在搬运的工序意图，并非预扣/预留库存；账本仍在真实上架完成后更新。验收实拍搬货箱/非搬货隐藏。
### 029A 真实核心验收（分支独立运行）
实现 EmployeePhysicalWork 与真实 16px 可达格/32px clearance 的四邻 BFS；从真实脚位移动、按 80px/游戏分钟走折线路径，服务位置取实际 committed definition；收银优先后侧可达格。新 employee work state、统一存档 v8、legacy v6/v7 不变；未到位不占台，补货仅在 shelving 完成后重算真实计划并限12，空批无交易；切岗/离岗、布局提交清旧意图并复核脚位，统一现有结算。保留 original cost 与售价（physical 默认 keep）。
实际比较同一商品、同一仓库、同一新局配置：默认零食架 first delivery 12游戏分钟；将同一架移至粗格 (col5,row6) 仍通过完整布局/顾客可达性验证，实际 first delivery 19分钟，折线路程更长。测试逐段确认与所有真实障碍净空32，只有 shelving 完成才减仓且每趟<=12。
实际 7 项专门测试通过（包含 deterministic multi-minute、mid-walk exact save/restore、active checkout exact replay、角色切换、空仓/离岗、错误 v8 marker/路线拒绝、legacy v7 不变）；此前 6 项时全量 926/926，通过核心类型检查及内容3/3。最终全量另记。未运行 Creator UI，不伪造 Cocos meta；由合并分支真实 Editor 导入生成 EmployeePhysicalWork.ts.meta。单员工物理模式，不宣称多员工/技能/体力。
最终全量实测：130文件、927/927通过（7.25s）；TypeScript核心检查成功、内容校验3/3。独立核心无浏览器/Cocos构建，合并视觉验收仍待父任务。

### B 最终整合与真实试玩（NEEDS_REVIEW，2026-12-30）
- 新局显式 coarse80-v1 + physical-v1；旧档按自身 schema 恢复并保持原模式，独立 18030，不触及现存 18029/更早浏览器存档。实际 Cocos Creator 3.8.8 Web Mobile 日志 build Task Finished（CLI exit36 的既有行为），实际 HTTP200 与 H5 场景/资源加载通过；18029/town-shop-028/ 仍返回200。直接从新入口开始新游戏： http://127.0.0.1:18030/town-shop-029/
- 集成全量 131 文件、930/930 tests；core/full TypeScript 成功；内容校验3/3；OpenSpec strict8/8（含并行新设计）。实际 Editor 生成 employee physical work、presentation trace 两个 .meta。原天气/美术 source-wiring 断言仅更新为显式新模式及实际步态调用，旧行为其余断言保留。
- 桌面真实 H5 14/14：从店→老街→批发市场购买10种50件¥69.50→回店；真实分配补货后77移动样本、五阶段、多个方向与帧；98采样中36搬箱/62不搬箱严格符合阶段。首次完成上架12件（仓38架12），搬运中无预扣。游戏分钟552在途存档/刷新继续，实际工作阶段、逻辑脚点(360,152)、时间、库存完全一致。分钟554切换收银不远程占台，564真实到位(712,312)，583真实成交¥3（仓38架11，总49），无页面/网络错误。真实截图已检查。
- 844×390 模拟触控 9/9：岗位选择、3×1货架旋转为1×3、提交新碰撞、员工位置合法且核心重规划 revision增加、取消、存档刷新和零故障。Root额外独立 H5 8/8（通过正常经济接口装入测试库存，不假称实际采购），60个真实逻辑/可见位置样本零穿占地。详见 docs/evidence/TASK-029-physical-work 与 TASK-029-root-independent。
- 相较单纯站柜/秒补，核心测试同一商品同一布局移动货架前后首次到货12→19分钟；后续可在经营内用距离、速度、搬量衡量真实岗位效率。本次不包含招聘、技能、体力、多员工、事件扩展；正式抱箱素材未制作，仅几何示意箱。实际物理Android/微信未测，用户观感尚待验收。
