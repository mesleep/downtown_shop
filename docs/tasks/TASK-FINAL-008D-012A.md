# TASK-FINAL-008D-012A — FINAL-01~07 交付前收尾检查

- **状态**：**IMPLEMENTED_PENDING_REVIEW**（FINAL-01~07 已实施；等待架构师/制作者验收与 V0.2 Alpha 人工试玩，不提前标 DONE）
- **日期**：2026-12-20
- **依据**：架构师对 3f9e81d 交付报告的《TASK-008D 与 TASK-012A 验收结论》第四节 FINAL-01~07；本轮不做大规模界面重构，不进入 TASK-009A。
- **范围**：修 FINAL-03 保存策略、补 D07 满货架控件禁用、补 V0.2 合法存档 fixture；用独立 localStorage origin（`http://127.0.0.1:7456`）做破坏性/计时测试；恢复 `http://localhost:7456` 为干净试玩入口。
- **上一轮**：[TASK-008D](TASK-008D.md)、[TASK-012A](TASK-012A.md)（基础实现与证据保持有效；其中“5分钟自动保存”口径已由本文件 FINAL-03 覆盖）。

## 1. FINAL 清单结果

| 编号 | 内容 | 结果与证据 |
|---|---|---|
| FINAL-01 | 实际点击回应一条有效顾客咨询 | **通过（H5 真实鼠标点击）**：春季2日 08:07，待回应 1 条“请问还有瓶装矿泉水吗？”（`consult_0031`，顾客 `customer_000031` 状态 `browsing`，`browseUntilMinute=1934`）。点击“咨询 1”→“回应最早一条”后：`answeredBy=player`、`answeredAtMinute=1927`；stats 从 `{total:31,pending:1,answered:1,expired:29}` → `{total:31,pending:0,answered:2,expired:29}`；同一顾客 `browseUntilMinute 1934→1940`（+6），HUD 的“咨询 1”消失。见 [05](../evidence/TASK-FINAL/05-consult-widget.png)、[06](../evidence/TASK-FINAL/06-consult-expanded.png)、[07](../evidence/TASK-FINAL/07-consult-answered.png)。另一次（092分钟档）`consult_0004` 同样由 H5 点击：`browseUntil 599→605`、answered 0→1。 |
| FINAL-02 | 顾客离店后咨询无法继续回应 | **通过（H5 状态+真实离店路径）**：`consult_0006`（顾客6）问于622、到期634，632 分钟时顾客已排队且持有 `orderId=store_order_shop_main_customer_000006_1`；走生产 `CustomerStoreSimulation.interruptQueuedCustomer`（TASK-007C 取消排队订单→顾客离店）后顾客 `status=leaving`、`leaveReason=service_interrupted`、`orderId=null`。推进到633分钟后该请求 `status=expired`、`closedAtMinute=632`（早于634），`answer('consult_0006',...)` 与 `answerOldest(...)` 均返回 `null`，`pending=0`，页面无“咨询”入口。另有自然超时样本 `consult_0005`（607→619）也正确过期不可答。 |
| FINAL-03 | 自动保存频率与合并保存请求 | **通过（代码+H5 计时观测）**：默认周期改为 **60 游戏分钟**（原 5 分钟）。H5 从上次保存分钟 692 起推进：10/20/30 分钟时 `lastAutoSaveMinute` 仍为692、`main.savedAt` 不变；到第 60 分钟（绝对分钟752）仅写一次：`main.savedAt 14:11:17.467Z→14:11:41.985Z`、`lastAutoSaveMinute=752`。另做 5 次连续保存请求并拦截 `Storage.setItem`：受 1.8s 冷却合并，5 次请求只产生 2 轮落盘（首轮立即写 main+backup 2 个 key；其余请求合并待冷却后一次性刷新），不是 5 次。升级成功也自动保存（见下）。 |
| FINAL-04 | 离开收银岗位后及时保存 | **通过（H5 Escape 离岗）**：玩家亲自在台、`active=null` 时开存档被阻止；保持约 3s 不写盘（`main.savedAt=14:02:50.053Z`，分钟576）。按 Escape 离岗后：`main.savedAt→14:08:43.428Z`、快照分钟633、`checkout.occupiedBy=null`、`active=false`、`operator=null`、`manualSaveBlockReason=null`。距上次保存仅 57 游戏分钟（<60），证明是离岗触发，不是等下一个长周期。 |
| FINAL-05 | 员工经营途中保存、退出及继续 | **通过（H5 完整关闭重开）**：09:00 重新开局，员工在途服务 `store_order_shop_main_customer_000001_1`（顾客1，现金 ¥1.00，`startedAtMinute=540/completesAtMinute=552`，员工 `employee_young_clerk`，`completedCount=0`）时手动保存（存档菜单已保存图见 [02](../evidence/TASK-FINAL/02-employee-active-save.png)）；关闭标签页再开，开始菜单显示“可继续上次经营 · 春季1日09:00”（[03](../evidence/TASK-FINAL/03-start-continue.png)）。继续后同一时间540、同一 active 订单/员工、completedCount=0（[04](../evidence/TASK-FINAL/04-continued-employee-active.png)），恢复后未重建/取消；推进后 `sale:store_order_shop_main_customer_000001_1` 在账本恰好1条（收入100分/成本60分），下一位 `...000002_1` 也恰好1条；没有重复结算。 |
| FINAL-06 | 合法 V0.2 存档 fixture | **通过**：新增 [v02-alpha-save.json](../../tests/fixtures/save/v02-alpha-save.json)（生产 runtime 导出、无私人数据、固定 `saveId=v02-alpha-save-fixture-001`、`savedAt=2026-12-20T12:34:56.789Z`、`configFingerprint=fnv1a64:6a3735a83a643d85`），含采购/上架、已完成销售1、员工在途收银1、活跃顾客/队列、3条过期咨询、费用账本、位置朝向、UI序号；[V02AlphaSaveFixture.test.ts](../../tests/integration/save/V02AlphaSaveFixture.test.ts) 验证严格校验与 `GameRuntime.restoreFromSave` 往返完整恢复（含在途员工收银）。 |
| FINAL-07 | 全量回归与最终 H5 启动 | **通过**：`typecheck:core` 0；`npx vitest run` **49 文件 250/250**；`validate:content` 3/3；最终在独立 origin 完成破坏性/计时测试后清空测试 origin，`http://localhost:7456` 回到干净“开始新游戏”入口；H5 仍可启动。 |

## 2. FINAL-03 保存策略的具体落地

- **周期**：`AUTO_SAVE_PERIOD_MINUTES=60`；`lastAutoSaveMinute` 每次保存后刷新。若当前无弹窗/无玩家在台/无场景切换，`update` 推进分钟到60差值才请求周期保存。
- **重大经营操作**：`ShopView.onChanged` 在每次成功经营操作（采购/补货/改价/升级/收银完成等）后调用 `autoSaveIfSafe(true)`；不再让 IA 等待下一次60分钟。
- **升级成功**：点击“升级为社区杂货店 · ¥200.00”后，未关弹窗、未手动保存：`main.savedAt 14:15:21.841Z→14:15:54.768Z`，快照 `shopLevel=2、equipment=[basic_checkout,qr_payment]、money=61050分、time=1033、occupiedBy=player、active=null`；关闭重开继续后仍 `level=2 / QR已解锁 / money61050`，收银台可再次打开。见 [08](../evidence/TASK-FINAL/08-upgrade-before.png)、[09](../evidence/TASK-FINAL/09-upgrade-autosaved.png)、[10](../evidence/TASK-FINAL/10-upgrade-restored.png)。
  - 玩家在台**空闲**（`active=null`，无挂起试营业订单）时允许“操作触发”的自动保存，以保存升级成功；玩家在台进行服务时仍不捕获；手动保存仍按原规则在台即阻止。
- **场景切换完成后**：`initializeScene` 末尾（新场景/继续/新游戏统一初始化完成后）执行一次安全保存；这是“切换完成后”的落点（旧实现只在切换前尝试）。
- **切后台/卸载前**：`handleAppHide` / `handleBeforeUnload` 请求强制保存；有有效可存状态（含员工在途）即写。
- **合并**：`autoSaveRequested` 队列标志 + `autoSaveLastWallMs`；`flushAutoSave` 在 `update`（含暂停分支）检查，1.8s 冷却内请求合并，冷却后只写一次。手动保存 / 新游戏 / 继续后初始化也会刷新冷却基准。
- **失败**：自动保存失败只报一次并清除本轮队列，避免每帧重试刷错误；错误仍用现有存档错误提示。
- **仍不支持**：在途玩家收银与未结束试营业订单（挂起 `pendingOrderId`）不会被自动保存捕获；玩家继续按既有提示先完成/离开或取消。

## 3. D07 满货架控件禁用（验收备注回应）

- `ModalController` 的按钮/滑条支持真正的 `disabled`：禁用态变灰、不绑定触摸；`ShopView` 在 `detail.maxRestockQuantity=0` 时禁用减/加、10/20件、填满草稿、一键补满、输入数量、补货上架与补货滑条；`ShopUiController.openRestockQuantityEditor` 同样在 max=0 时返回 false。
- H5 实测：满货架 `used=40/40、warehouse=66、visible(可补货)=0、maxRestockQuantity=0`；通过真实 mouse 点击已禁用的“一键补满”，资金79050分/货架120/仓库66/草稿0/数字编辑器未打开均未变；见 [01](../evidence/TASK-FINAL/01-restock-disabled.png)。仅做禁用，不重构界面。
- 自动化：`ShelfTabs.test.ts` 增加满货架直接调用 `fillShelfToCapacity/restockSelected/openRestockQuantityEditor` 都拒绝、草稿仍0、库存不变。

## 4. FINAL-06 fixture 字段摘要

- 根：schemaVersion=1, saveId=`v02-alpha-save-fixture-001`, contentVersion=0.1.0, savedAt 固定。
- session时间 `{dayIndex:0,minuteOfDay:579}`；钱包87000分；门店等级1、基础收银设备。
- 3张订单：1 cancelled、1 completed、1 serving（员工 `employee_young_clerk` 在途）；账本含1采购、1销售（sale收入900/成本630）；活跃顾客2（leaving/queued）；咨询3条（均expired）；UI序号 `{purchaseRequest:1,transfer:10,autoRestock:0,trial:0}`；nextRestockSequence=1。
- 这份 fixture 是未来迁移的旧档回归起点；本轮**不实现迁移**，配置 fingerprint/内容版本变化时该测试会失败提醒更新/迁移策略。

## 5. 实测命令与最终 H5

```
npm run typecheck:core    # exit 0
npx vitest run            # 49 files, 250/250 passed
npm run validate:content  # 3/3
git diff --check          # exit 0
```

- H5：Cocos Creator 3.8.8 Browser Preview，`http://localhost:7456`（1280×720，Chrome；`http://127.0.0.1:7456` 是隔离测试存储；两 origin 的 localStorage 互不影响）。
- 测试期间曾因系统锁屏导致 Chrome 页面 hidden，Cocos 停止 rAF；H5 日志中的计时与视觉证据都在重新前台/可见页取得，或通过同一 `update(0.625s)` 帧推进（不改变625ms/游戏分钟）。最终清理测试 origin 后只保留 `localhost` 的干净开始菜单。
- 真实 H5 启动入口截图见 [03-start-continue.png](../evidence/TASK-FINAL/03-start-continue.png)（该图为本轮 continue 验证时截取）；最终清理测试存储后 `localhost` 显示“尚无存档 · 开始新游戏”，见 [11-final-clean-start.png](../evidence/TASK-FINAL/11-final-clean-start.png)。

## 6. 未做 / 风险 / 下一步

- 未做微信构建/模拟器/真机，未 push；未做完整迁移系统（本轮明确不做）；未做真实磁盘满实测（已有写失败注入自动化）。
- 未在本轮重新做一次全量制作者手工试玩：这是下一步 **V0.2 Alpha 人工试玩** 的任务（制作者按 PLAYTEST-GUIDE 的10项清单；本轮只做 FINAL-01~07 技术收尾）。
- 场景切换后的自动保存和“切后台/卸载前”采用代码路径+既有验证；H5 本轮重点实测了升级成功、离岗、员工在途、60分钟周期、合并、咨询点击/离店；如人工试玩发现场景切换存档异常，回传具体路径。
- 建议：不进入 TASK-009A；保留 006B–008D 与 FINAL 为 IMPLEMENTED_PENDING_REVIEW，等待人工试玩反馈后决定下一步。
