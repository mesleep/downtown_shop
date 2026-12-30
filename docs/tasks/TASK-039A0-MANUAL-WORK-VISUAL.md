# TASK-039A0 · 真实玩家搬货/收银小切片表现层（实施前）
2026-12-30；基线717fdb3。遵循 TASK-039A0-INTEGRATION-AUDIT。此工作分支不修改共享 Runtime、Save、Bootstrap、ShopUi/ShopView、顾客/员工/收银核心，不改040，不引入伪库存或动画进度。
## 可执行方案与接口
1. 仅v12仓库库存页新增搬运入口，独立 ManualRestockPlanPanel 真实读取 PlayerWorkService.getAvailablePlans()；实际目标架最多三卡一页，货架缩略图、真实容量和每趟12件计划。点击目标展现合法商品计划，每行真实商品图/名称、数量±（上限不超真实计划），缺图真实名称，不生成无货项。“装箱 N/12”非零才调用 injected begin(target,lines)。core重新验位置、资源、货架、库存。pause释放、成功关闭与失败重新取得独立pause token由根controller负责，组件不直接改session、货仓或角色。
2. PlayerManualWorkWorldView(worldRoot,playerRoot) 与实际playerRoot同深度/运动；crate只在真实carrying/shelving出现，装箱时只显示进度，无假持箱。实际 PlayerWorkView.remainingMinutes/2 和phase画条，游戏时间暂停即冻结，不读frame dt扣时间。实际8向视觉列和phaseCycles决定箱位置，后向置人物背后；箱不是独立库存实体。目标架真实已提交rect/interactionPoint（根注入），薄金边落地菱形与实际目标名称，非固定40规格或伪路径。
3. buildManualWorkDisplay读取loading/carrying/shelving进度、目标、件数、取消、失败与实际lastResult（实际/预期/缺口）；不以未实际完成承诺成功。World view无touch监听。根在HUD空位加可触控取消搬运（仅active且canCancel非菜单）；真实command，不直接改对象。旧UI写入门禁以根A0审计为准。
4. 收银实际owner/form state与玩家模式，保留既有真实进度；关闭仅本人安全交接，完成本单再离岗；明确确认取消本单独立按钮，不让查看误取消。
## 验收
纯模型真实映射、数量上限、无空计划、实际结果、实际remaining与朝向层级；真实 Creator 生成meta，独立v12实际H5等core完成后验证仓库到架真实交易、取消、收银交接与旧040档保护。

## A0-2正式接线细化（代码前）
基线bc4836e（v12核心及真实WorkClaims/guard已合），明确只在 H5 pathname /town-shop-039a0/ 或显式 query manualWork=1 启用manual-work-v1（旧040/038默认v11），存档双key用核心导出 MANUAL_WORK_MAIN_KEY/BACKUP_KEY；本地验证使用18041独立同源，不复制旧档。Controller只在v12包装真实API，自己释放库存Modal pause后开始装箱，失败重新取得本Modal令牌。货架若正在携货通过Bootstrap实际E调用beginShelving；不对应拒绝。未携货可查看定价/库存但无直接上下架/一键补货。收银员工占台只读，玩家占台关闭/离开为requestCheckoutRelease；显式取消当前真实订单需二次确认，不能取消别人的单；收银状态和实际 owner 反馈。UI按钮不绕domain guard。实际world target取committed layout模块/interaction point，绑定真实player node和动画；HUD仅active显示取消/安全交接，实际结果由唯一planId显示一次。所有新行为仅runtime.manualWork存在时接线，旧行为保留。核心已强制禁移动及离店、装修提交；UI提前拒绝并说明。

## 真机H5首轮后的文案修正（实施前）
桌面及窄横屏截图显示 v12 遗留了“到货架旁一键补货”“查看库存区”（携箱时）以及本人占台仍叫“自动收银”的旧文案。仅在 manualWork 模式修正为仓库装箱→目标货架上架、实际工作阶段提示和本人/员工身份；旧 v11 保持原字串及行为。无存档或经营逻辑改动。

## 浏览器实测结果
独立真实 Creator H5 2bb5cf3 构建（18041）桌面11/11、横屏触控6/6通过，无 console page error 或 HTTP 失败。证据见 docs/evidence/TASK-039A0-browser。另行实际批发UI首测95件后预览进程中止，故搬运循环以真实采购服务36件起始，未伪造库存、位置或交易；完整搬运12件、存读档、取消、本人收银空台安全离岗均由正常UI/键盘触发。活动订单中安全离岗仅核心测试覆盖，未在该浏览器证据证明。修正文案8b7794b，正式构建待根复核。

## 活动订单收银按钮布局修正（实施前）
正式18037实际自然顾客完成¥3.00交易，14项全通过（docs/evidence/TASK-039A0-browser/official-18037）。但活动订单截图中取消本单按钮居中跨越左右两区，升级按钮遮住其右半边。只在v12且本人占台、真实有进行中订单且非draining时，把左侧原离岗的整区拆成左右两个不相交按钮，8px间隔；左为安全离岗、右为显式取消/再次确认；右侧升级区保持不变。窄横屏调整字号，确保汉字与点击区域完整。原v11、员工占台、空台、draining布局保持。复验实际同一订单安全交接及窄屏按钮边界/点击。

## 17:49 正式v12用户试玩与验收
http://127.0.0.1:18037/town-shop-039a0/ 显式启用manual-work-v1独立slot（040仍v11旧档，不清档）。独立桌面11/11、横屏触控6/6；正式候选实际真实自然顾客订单的桌面/触控各16/16，零页面/网络错误。采购合法库存准备fixture后，现场走仓库选真实装箱计划、携箱、存档刷新恢复同一任务/箱、实际到架E上架12件（36→24仓量）、取消不扣库存，现场收银本人身份与移动门禁。真实顾客000002辣条3件¥3，minute550在台，551点击离开同订单继续draining、移动/离场锁，562真实一次付费，wallet971.80→974.80并放行。取消第一次确认不改订单/账本。窄屏及桌面真实收银三按钮点击区不叠，已修旧教程瞬补措辞。证据 docs/evidence/TASK-039A0-browser/，不提交录像。实际早期市场采购另有真实95件UI截图；回店场景加载一次独立服务被回收，保留失败证据；正式工作验收使用真实采购服务合法fixture而非造库存。没有把此阶段称作零员工/员工多岗/强制休息完整。统一类型和核心1039通过、3长期实验默认skip，Creator实际构建成功。039A1另做v13。
