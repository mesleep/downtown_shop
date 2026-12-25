# TASK-015D — 营业状态与**非暂停装修**（P0，依赖 015C；架构师选方案 A）

状态：**IMPLEMENTED_PENDING_REVIEW**。

## 营业状态
- 新增 `domain/shop/ShopOperation.ts`：`open | closing | closed` 轻量状态机 + `canCompleteClosingDrain`。
  - open→closing（打烊）；closing→open（取消打烊）；closing→closed（仅排空条件全满足）；closed→open（玩家主动开门）。不自动开门、无打烊费/时长/排班。
  - 排空条件：活动顾客 0、队列 0、无活跃收银、无 reserved/serving 订单、无待处理咨询。**空闲在岗**（stationOccupied）不算活跃收银，不阻塞打烊。
- `GameRuntime` 持有 `shopOperation`；`requestShopClosing/cancelShopClosing/reopenShop/tryFinishShopClosing/getShopDrainState`。进入 closing 立即 `CustomerStoreSimulation.setSpawningEnabled(false)`，**停止新顾客（不消费随机）与新咨询**；未产生订单的顾客在下一分钟走既有 leaving 生命周期（新增离店原因 `store_closing`，统计可追溯）；已有订单/预留/已入队/已开始收银的顾客继续既有排队/收银/耐心超时/取消逻辑；绝不直接清空顾客/订单/预留/队列/收银或重置 CheckoutService。
- **不暂停游戏**：进入/退出装修删除 `session.acquirePause("store-exterior-editor")`；`interactionMode=gameplay|layoutEditor` 独立屏蔽主角移动/门传送/普通交互（每帧清输入、`updateMovement(0)`、跳过 `handleInteract`），但 `session.advanceRealTime`、世界事件、天气、顾客、咨询、员工、收银、财务、自动保存照常推进。进入/退出装修不改手动暂停令牌；仅营业管理弹窗（选择打烊/开门/装修）短暂暂停，关闭即恢复原暂停状态。BGM 不因装修暂停（无 pause token）。
- 时钟、日期季节、天气、世界事件、员工排班/工资、房租费用、已有补货任务照常；批发市场不受影响；打烊后店门仍可进出（未动 navigation/doors）。
- HUD：`Status` 标签变为可点击入口（`营业中 ▾ / 打烊中… ▾ / 已打烊 ▾`，`ClockDebugView.bindShopOperation`）→ 模态「营业管理」提供打烊/取消打烊/开门营业/店内或店面装修。**OPEN 点「店面」** 或点营业入口再选装修 → 明确选择「打烊后装修 / 继续营业」，不进入冻结世界；选「打烊后装修」在排空完成自动进入装修（`pendingOpenEditorAfterClose`）。closed 时点店面/装修进入编辑器；open/closing 拦截并提示。
- **存档 v6**：`GameSaveSnapshot` 增加 `shopOperation:{schemaVersion:1,state}`；仍 layout v2；v5 及更早经统一校验补 `open` 升 v6（`GameSaveMigrations` 的 v*→v5 直接函数仍输出 schema v5，可由 validator 继续升 v6）。strict validator 校验 closed 必须已排空（active/queue/checkout/reserved/serving/consultation 全 0；否则 `SAVE_CROSS_DOMAIN_INCONSISTENT`，不静默删数据）；旧 customerSimulation 统计缺 `store_closing` 键按 0 兼容（导出 0 时省略键以严格 round-trip）。
- 装修草稿/布局提交/校验沿用既有 StoreLayout 草稿与 `reconcileStoreLayoutAfterCommit`：草稿仅预览、确认时校验并一次提交；取消只回滚草稿，不回滚已流逝游戏时间/工资/房租/事件/库存。

## 验收与证据
- `tests/integration/shop/ShopOperationNonPaused.test.ts`（4 项）：状态机与排空纯函数；真实运行时打烊→停新客→无订单顾客 leaving→closed→≥10 分钟时钟继续→开门；v6 closed 往返/v5→v6 补 open/伪造 closed 带客拒绝；**在途收银 closing**：预留/订单不被取消，收银完成 `served`/`completedCount` +1，订单 completed，排空后 closed，快照恢复保留。
- 既有保存/迁移/validator/SaveSlotStore/天气/事件测试按新版本更新（828 全绿）；`tsc` 0。
- H5 `operation-015d.json`：真实等待新客（16s）→ HUD 营业管理 → 打烊后装修 → 真实等待 5.5s 排空→自动进装修；`paused:false, pauseReasons:0`；**编辑器打开真实等待 6.0s = 10 游戏分钟**，HUD 时钟 08:41→08:51（closed 不变）；手形镜头拖动玩家不动；Esc 取消→gameplay、仍 closed；HUD 开门→open；再次等新客→打烊（仅停止营业）→取消打烊→open。截图 015d-01..12；另 `015d-13-open-edit-choice.png` 验证营业中点店面出现「打烊后装修 / 继续营业」且点继续后未暂停。`checkout-015e.json`/`closing-inflight-015e.json` 验证真实收银者 `served` 2→3、wallet 86700→87150、进 closing 时 reserved 订单保留并完成、排空 21s 后 closed、arrivals 不变、paused 恒 false。
- **未做/限制**：跨日真实等待工资/房租/自动补货任务未做（Node 既有财务/员工测试通过，时钟/服务在同一 update 顺序推进）；`closing→closed` 的“无绑定离店顾客的待处理咨询”由 `consultationService.getPendingCount()` 检查，真实 H5 路径中咨询已随离店过期；撤单/取消后的打烊行为由状态测试覆盖，未单独做 H5 失败分支；营业管理弹窗临时暂停属于菜单选择，非装修暂停。
