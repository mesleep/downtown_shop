# TASK-008C — V0.2 Alpha 经营界面收尾、经营账单与完整经营验收

- **状态**：**IMPLEMENTED_PENDING_REVIEW**（实现、自动化、H5 实测和经济分析已完成；等待架构师/制作者人工验收，不提前标 DONE）
- **日期**：2026-12-20
- **依据**：ChatGPT 架构师在“微信小游戏开发路线”对话中的《致 DeepSeek：Mac 环境接管验收及 TASK-008C 开发指令》（`/tmp/reply_008c.txt` 为本次收到的原文留档）
- **前置**：TASK-MAC-001 已由架构师接受为 DONE；TASK-006B、007B、007C、007D、008、008A、008B 均已有实现但仍是 `IMPLEMENTED_PENDING_REVIEW`，本任务不替它们改 DONE
- **范围**：FIX-01 界面布局；FIX-02 经营账单页签；TEST-01~05 的真实运行、自动化和多日经济验证；V0.2 Alpha TUNING 与试玩文档。**不做**微信平台/真机最终验证，不 push，不发布，不加新账户、不强制破产、不改核心交易规则。

## 1. 交付结论

- **FIX-01**：采购标题/资金/余量/合计分区；咨询从遮挡货架标题的宽条改成右上 `咨询 N` 独立入口，点击展开三条具体问题；空/多商品购物车、选中数量编辑、1280×720 与 1400×600 宽矮屏均实图复核。多商品购物车改为单行 + 分页（1280×720 为 1/2 页，1400×600 为 1/3 页），不再叠行；收银活动态、升级成功反馈和矮屏布局的旧重叠也已修复。
- **FIX-02**：正式收银台增加“经营账单”页签。逐笔显示下一次工资/房租日期金额、已支付/即将到期/待支付/已逾期、宽限截止、手动补缴；补缴只调用现有 `OperatingFinance.payBill` 统一费用/账本事务，不新增账户、不直接改钱包、不重复扣款。
- **TEST-01/02/04**：在**新游戏**中通过真实 H5 预览跑通：采购 10 种 146 件 → 回店一键补货 120 件 → 员工待命时玩家亲自接待 9 笔 → 支付 3 笔真实成交后升级 → 谷歌扫码。另实际让玩家走到老街、员工在店自动收银并验证下班停止、暂停冻结。
- **TEST-03**：新增 14 营业日 × 12 确定性种子的生产类集成测试（41 测试文件 / **223 项全部通过**）。
- **TEST-05**：12 种子 14 日证据表明旧 TUNING 不可持续；按指令做小范围 TUNING 后支出可覆盖、无逾期，同时保留“缺货/排队仍会亏”的经营约束。完整依据见 [ECONOMY-BALANCE-V0.2-2026-12-20](../design/ECONOMY-BALANCE-V0.2-2026-12-20.md)。
- **未验证/保留**：微信构建、微信模拟器、真机、安全区、正式性能与最终美术均未做；006B~008C 都保持 `IMPLEMENTED_PENDING_REVIEW`。

## 2. FIX-01 布局修复

实际改动：`assets/scripts/presentation/shop/ShopView.ts`、`assets/scripts/presentation/customer/ConsultationControlView.ts`、`assets/scripts/bootstrap/GameBootstrap.ts`。

### 2.1 采购弹窗

- 旧版标题在 `h/2-42`，与 42px 下方的信息行/关闭按钮纵向重叠。现改为 `h/2-84` 单独信息行：左资金（20px 字号）、中仓库余量（18px）、右合计与预计剩余（18px，右对齐）；顶部留白增加，未缩小主标题/关闭按钮。
- 右侧采购清单原为“名称一行、按钮小计下一行”堆叠，10 种商品时行距 41px 导致互相覆盖。现改为**单行行布局**（左名、金额、−、+、移除），按可用高度计算每页行数并分页；不通过缩字硬塞：
  - 1280×720：每页 8 行，10 种显示 `1 / 2 页`（上一页/下一页）。
  - 1400×600（Canvas 1280×559.37）：每页 4 行，10 种显示 `1 / 3 页`；选中商品后左列数量编辑仍完整（−、滑条、+、数字输入、10/50/满/清）。
- 金额列宽 100px；按钮坐标压缩到右框内并保留外间距，避免之前超过边框。实图见 [01](../evidence/TASK-008C/01-purchase-cart-1280x720.png)、[02](../evidence/TASK-008C/02-purchase-1400x600.png)、[03](../evidence/TASK-008C/03-purchase-editor-1400x600.png)。

### 2.2 顾客咨询入口

- 原先横长条会盖住右侧货架标题和员工条。现为右上独立小按钮 `咨询 N`，与“顾客调试 (C)”同排：**N=0 时整块隐藏**，不占地图；点击后才在下方展开 500×244 面板，最多列 3 条原始问题，提示“另有 N 条，可逐条回应。”；`回应最早一条` 调原 `answerOldest` 同一接口。
- 实机：待回应 33 条时按钮可见；点击展开显示 3 条具体问题，回答后待答 33→32、反馈“已答：还有瓶装矿泉水，货架可售9件，¥1.50。”，货架标题/员工控制未被遮挡。见 [04](../evidence/TASK-008C/04-consultation-expanded-1280x720.png)。

### 2.3 收银/统计与升级反馈

- 正式收银页原有活动态 `OfficialCheckoutRule` 与底部成长报告、反馈与自动提示文字会在 1280×720 重叠；因新增页签后上移区域，重新按高度排版：
  - 活动明细最多显示 3 条（1400×600 显示 2 条，并显示“共 N 种商品”），总价仍取完整订单；
  - 1280×720 保留进度条；1400×600 改用文字进度，不给矮屏强塞进度条；
  - 有反馈时隐藏底部自动提示；账单页有反馈时隐藏底部规则提示，避免重叠；
  - 1400×600 隐藏成长文字行（`升级为…¥200.00` / `已达最高等级` 按钮和经营统计仍在），避免挤占内容。
- 实图：[05 正式收银活动态](../evidence/TASK-008C/05-checkout-active-1280x720.png)、[06 升级后](../evidence/TASK-008C/06-checkout-upgraded-1280x720.png)、[07 1400×600 活动态](../evidence/TASK-008C/07-checkout-active-1400x600.png)、[08 1400×600 升级后](../evidence/TASK-008C/08-checkout-upgraded-1400x600.png)。

## 3. FIX-02 经营账单页签

改动：`ShopUiController.ts`（`CheckoutReportTab = "checkout" | "bills"`、`getOperatingFinanceView`、`payOperatingBill`、`setCheckoutReportTab`）与 `ShopView.ts`。仅在**正式收银台**出现两张页签：`收银与统计` / `经营账单[ · 待付 ¥x]`；不占主 HUD，不新增第三条账本/第二个钱包或第二套费用逻辑。

- **下一次费用**：`nextWage`/`nextRent` 展示工资/房租、金额、日期 `第 N 日 HH:MM`、状态。优先取最早的未付账单；若还未生成（例如第1日早期），由 FinanceRules 推导下一次到期，并跳过已提前付清的当日账单日期，避免显示“下一次”实际已付清。
- **账单列表**：最多 4 条未付 + 2 条已付；每条有类别、到期、金额、状态、可支付的“补缴”按钮。
  - `upcoming` 即将到期（未到期）；`pending` 待支付（到期、宽限内）；`overdue` 已逾期（超过宽限）；`paid` 已支付（含支付时间）。
  - 待支付/逾期行显示宽限至；逾期行橙色描边；已支付只读。
- **补缴**：点击调用 `payOperatingBill(billId)` → 仅 `OperatingFinance.payBill(billId, nowAbs)`，复用 `PayOperatingExpense` 事务与账单幂等。成功只更新钱包/账本/账单；资金不足显示原因不改任何状态；已付/重复调用返回成功信息但不扣款；不强制破产、不新账户。
- 已实测：日终跨日自动生成房租、到期自动支付；提前手动支付工资后 `nextWage` 跳到下一日、`nextRent` 保持；余额不足时进入 pending → grace 结束后 overdue；`ui-drain` 把钱包从 ¥1000 扣到 ¥5 后，两次补缴均失败且快照完全不变（见 `tests/unit/shop/OperatingFinanceUi.test.ts`）。H5 实图：已有账单状态 [09](../evidence/TASK-008C/09-operating-bills-1280x720.png)，账单生成前的“即将到期 / 暂无已生成账单”状态 [10](../evidence/TASK-008C/10-bills-empty-before-generation-1280x720.png)。

### 3.1 真实 H5 账单观察（2026-12-20 18:27 左右）

- 第 2 日 10:35 状态：资金 ¥724.00；已付 ¥10.00、待付 ¥10.00；房租第2日10:00到期 **已支付 · 第2日10:00**（自动扣 ¥10）；工资第2日19:00 即将到期，可“补缴”；下一次工资显示第2日19:00，下一次房租显示第3日10:00。
- 在 `tests/unit/shop/OperatingFinanceUi.test.ts` 中覆盖：提前补缴后下一次跳到第3日；重复支付快照不变；¥500 资金时到期房租待支付、宽限后逾期、补缴失败钱包/账本不变。
- **调试加速说明**：此次账单截图在 1280×720 H5 中通过统一游戏分钟循环（`GameSession.advanceGameMinutes` + 同一 `customerSimulation/consultationService/employeeAutomation/checkoutService/operatingFinance.advanceTo`）推进到第 2 日 10:35，未修改正式 `realMillisecondsPerGameMinute=625ms`。截图是调试时间加速，不是正常等待 12 小时。

## 4. TEST-01 新局真实完整经营闭环（H5 实际）

时间：2026-12-20 18:13–18:22（Asia/Shanghai），Chrome 可见窗口 1280×720，`http://localhost:7456`，Cocos Creator 3.8.8 H5 预览。**未通过改配置/写钱包制造交易**；配置是本次另行发布的 TUNING（第 6 节）。

| 步骤 | 实测数据（来自 `runtime` 只读快照/账本） |
|---|---|
| 新局 | 春季1日08:01，资金 ¥1000.00，货架0、仓库0 |
| 农贸市场采购（跨类别） | 采购 10 种 146 件：食品饮料/零食/文具等；支出 ¥165.50；钱包 100000→83450 分；仓库 146 |
| 回店一键补货 | 10 种 120 件，仓库 146→26，货架 0→120；反馈“已用参考售价”，资金仍 83450 |
| 员工待命、玩家亲自收银 | 在店把员工任务设待命；走到收银台 E 打开“收银台 · 正式营业”；等待真实顾客到达、真实下单、真实预留/排队，玩家自动按游戏时间现金12分钟接待 |
| 连续成交 4 笔 | 11:48（分钟708）`completed=4`，资金 84800；销售账本 4 笔：收入 1350、销售成本 920、毛利润 430；日汇总 `salesRevenueCents=1350, costOfGoodsSoldCents=920, grossProfitCents=430` 与账本逐分一致；货架 111 |
| 连续成交 6 笔 | 12:37（minute757）`completed=6`，资金 85200；日汇总收入 1750、成本 1195、毛利润 555；到访11、成交6、缺货2、价格过高0、等待过久0 |
| 连续成交 9 笔 | 13:37（minute817），资金 86950；随后升级（见 TEST-04） |
| 无重复结算 | 每个 `completedAtMinute` 唯一；`completedOrders` 数 = 仿真 `served` 数；销售/成本/费用额与账本、日汇总相等 |

> 规则未变：新顾客只能从真实浏览/预留/候队/到收银位置进入服务；现金12分钟，无点击直接结算，无人为改价格/库存。

截图：[11 货架自动补货](../evidence/TASK-008C/11-shelf-autorestock-1280x720.png)、[12 顾客排队](../evidence/TASK-008C/12-customer-queue-1280x720.png)、[05 正式收银](../evidence/TASK-008C/05-checkout-active-1280x720.png)。

## 5. TEST-02 员工离店自动经营与 TEST-04 升级/扫码

### 5.1 员工离店（H5 实际；员工 `cashier`）

- 19:07（minute1147）开始：`task=idle`、有 1 人等待。**员工管理按钮实际点击**一循环后显示 `店员：收银 · 收银台`、`stationedAtCheckout=true`（见 [13](../evidence/TASK-008C/13-employee-control-1280x720.png)）。
- 玩家关闭收银、走到门口按 E 离开杂货店到老城街道（`regionId=scene_old_street`，位置(370,520)；19:14 / minute1154）；店里的员工继续收银：
  - 19:14 离开后到 19:27（minute1167）：`completed 18→19`，资金 71650→71800（+¥1.50），货架 80→79（1 袋辣条），`arrivals 27→28`，员工 `onDuty=true, stationedAtCheckout=true`。
  - 19:14 玩家在街上时发生 `customer_000026` 的现金单 `startedAtMinute`→`completesAtMinute=1167` 结算；`served 18→19`；未重复收银。
- **统一暂停**：在 oldstreet 按空格后 `paused=true`、`pausedCount=1`，等待 1.3 秒后时间仍为 1154、completed 仍 18；再次空格后时间 1155 继续、随后员工完成该单。证明暂停冻结员工、顾客、收银与费用。
- **下班**：到 20:00（minute1200）`onDuty=false, stationedAtCheckout=false`，从此停止收银；未新增成交。
- 自动补货保持手动价、容量约束、玩家/员工不能同时服务：既有 `tests/integration/customer/CheckoutService.test.ts` 的 TASK-008 用例继续通过（默认自动补货复用规划器/`keep` 售价/不超容量；员工任务切换立刻离岗取消；玩家与员工共用 CheckoutService 单一站台），本次没有改其断言或生产规则。
- 截图：[14 玩家在老街、员工在店自动收银到 20:00 下班](../evidence/TASK-008C/14-employee-offsite-oldstreet-1280x720.png)。

### 5.2 3 笔成交后真实升级 → 解锁扫码（H5 实际）

- 升级前：level1、真实成交9笔（≥3）、资金 ¥869.50、升级报价 ¥200.00、`eligible=true`；活动订单 `store_order_shop_main_customer_000012_1`（现金）正在进行。
- 点击（控制器同一 `upgradeShop`）升级后：level2、资金 **¥869.50 → ¥669.50**（单次扣 ¥200）、设备 `equipment_basic_checkout` → 加 `equipment_qr_payment`、仓库容量 200→260、货架容量 [40,40,40]→[50,50,50]、升级账本 1 条；**原活动订单 id/顾客/订单仍在**，未取消/重建。再次调用返回“已达当前版本最高门店等级，无需升级”，资金仍 ¥669.50（无重复扣款）。
- 升级后继续真实收银：`completed 9→12`，资金 66950→68400；观察到 `paymentMethod=scan` 的 `customer_000013`，进度 `861→867 游戏分钟`（**6 分钟**；现金曾显示 `815→827` = **12 分钟**），随后 `lastResult.paymentMethod=scan, revenueCents=450, completedAtMinute=881`。说明设备解锁后偏好扫码顾客真实走扫码；未解锁时配置回落现金12分钟由 `CheckoutService.test` 覆盖。
- 原子扣款（资金不足拒绝、成功唯一扣款）、快照恢复、扩容/解锁：`tests/unit/shop/ShopGrowth.test.ts` 2 项及快照测试通过。H5 升级后画面见 [06](../evidence/TASK-008C/06-checkout-upgraded-1280x720.png)、[08](../evidence/TASK-008C/08-checkout-upgraded-1400x600.png)。
- 另注：升级场景截图中的现金服务进度在点击后仍保留（活动单未被破坏），不是构造出来的静态图。

## 6. TEST-05 多种子经济模拟与 V0.2 Alpha TUNING

**分析文档**：[ECONOMY-BALANCE-V0.2-2026-12-20](../design/ECONOMY-BALANCE-V0.2-2026-12-20.md)。12 个种子 `[11,29,47,101,202,303,404,505,606,707,808,909]`，14 个营业日，08:00–20:00，全部生产类逐分钟驱动。**TUNING 只改**：

- `finance_rules.json`: `employeeDailyWageCents 6000→1000`、`dailyRentCents 12000→1000`（合计 ¥20/日）。
- `customer_archetypes.json`: 学生/普通居民 `priceToleranceMinBps→10000`；节俭型 `[7500,9500]→[10000,11000]`；其余不变。
- 不改初始资金 1000 元、时长 625ms/游戏分钟、客流规则、参考售价、收银12/6分钟、升级费、核心交易规则。

| 12种子14日均值 | 调整前（员工收银） | **调整后（员工收银）** | 调整后（玩家手动） | 调整后（无人收银） |
|---|---:|---:|---:|---:|
| 到访/日 | 33.3 | 33.7 | 33.7 | 33.9 |
| 成交/日 | 13.7 | **27.5** | 27.7 | 0 |
| 转化率 | ~41.2% | **81.7%** | 82.2% | 0 |
| 销售/日 | ¥53.47 | **¥109.70** | ¥109.70 | ¥0 |
| 毛利/日 | ¥15.90 | **¥32.16** | ¥32.17 | ¥0 |
| 已付经营费用/日 | ¥84.29 | **¥18.57**（13天共¥260） | ¥18.57 | ¥18.57 |
| 净收益/日* | −¥68.39 | **+¥13.60** | +¥13.60 | −¥18.57 |
| 缺货离店 | 25.5% | **2.4%** | 2.6% | 0（不进店消费） |
| 价格过高离店 | ~35.1%（D1–5） | **0%** | 0% | 0% |
| 排队超时 | 7.1% | 14.4% | 13.9% | 99.8% |
| 期末钱包均价 | ¥40.71 | **¥1044.1** | ¥1047.7 | ¥517.6 |
| 期末逾期 | ¥1105 | **¥0** | ¥0 | ¥0 |
| 账单结清种子 | 0/12 | **12/12** | 12/12 | 12/12 |

\* 净收益 = 销售额 − 销货成本 − 已付经营费用（不含采购/存货变化）；不抹去采购形成的库存资产。调参后 14日资产约 ¥1044.1 钱包 + ¥146.1 库存，无负余额。员工效率由 13.74 单/日（1.15 单/在岗小时、占用 22.9%、毛利覆盖工资 26.5%）提升到 **27.5 单/日、2.29 单/在岗小时、占用 45.9%、毛利覆盖工资约 3.2 倍**。员工实现本身不改变客源上限；它主要让玩家在离店时仍可交易。

**为什么改**：旧规则下按当前参考价，日均毛利润 ¥15.9，工资¥60+房租¥120=¥180/日，是毛利的 8.4 倍；12/12 种子都在第6日10:00 首次房租逾期，14日累计应付 ¥2340，付不起/逾期 ¥1105，不能作为“正常经营可生存”的 Alpha 基线。容忍度下限低于参考价导致参考价下 64.4% 接受、D1–5 价格过高离店 35.1%；改后参考价可接受、顾客更常成交。**不通过**加初始资金、推迟首账单、提高客流、延长收银/降价、改升级费来粉饰：单改初始3000仍日均亏;只改客流/时长等对照见分析文档。

**仍保留风险**：缺货离店2.4%、排队超时14.4%（比旧7.1%上升，因为成交翻倍而收银仍是12分钟/单、占用 45.9%）；说明扩大客流或升级扫码仍是下一阶段可体验的成长决策，但当前不通过改核心规则掩盖。TUNING 是 Alpha 暂定值，不是最终经济结论。

## 7. TEST-03 14日集成测试（自动化）

新增：
- [tests/unit/shop/OperatingFinanceUi.test.ts](../../tests/unit/shop/OperatingFinanceUi.test.ts)：经营账单状态/下一次推导/补缴/重复/余额不足/宽限/逾期。
- [tests/integration/simulation/V02AlphaMultiDay.test.ts](../../tests/integration/simulation/V02AlphaMultiDay.test.ts)：12 个种子 × 14 游戏日，逐分钟推进生产 `CustomerStoreSimulation`、`CheckoutService`、`EmployeeAutomation`、`OperatingFinance`、`ExecuteAutomaticRestock`、`PurchaseStock`；真实顾客/预留/收银/自动补货；**不断言为解释**，断言：
  - 每日 08:00 员工在岗且 stationed、20:00 在岗 false；
  - 14 日真实成交>150/种子（实际约 385/14日/种子）、`served` 与已成交订单数相等、每个 `completedAtMinute` 唯一；
  - 无负钱包；所有工资/房租账单 `paid`，`overdueCents=0`,`pendingBills=0`,`totalPaidCents>0`；调参后能覆盖费用；
  - 钱包 = 初始 100000 + 全部账本 `cashDeltaCents`；日汇总收入/销售成本/经营费用与账本逐项相等；`netProfit=收入−成本−经营费用`；`netCashChange=收入−采购−经营费用`；库存价值≥0；
  - 12种子平均钱包>¥900、平均成交>300/14日、转化率>75% —— 验证 14日没有靠偶然单个种子撑住。
- 既有 `CheckoutService.test.ts` 继续覆盖现金12/扫码6、连续两单、玩家/员工互斥、自动补货保价、上下班；`ShopGrowth.test.ts` 覆盖资金不足拒绝、原子唯一扣款、扩容、设备解锁和快照；`OperatingFinance.test.ts` 覆盖自动到期/宽限/逾期；`ShopSnapshot.test.ts` 覆盖快照恢复。本轮未改这些断言。

### 本轮实际全量命令与结果（最终提交前）

```bash
export PATH="/Users/a1-6/aiworkplace/.tools/node-v24.22.3-darwin-arm64/bin:$PATH"
npm run typecheck:core     # exit 0
npm run test:core          # 41 test files, 223/223 passed
npm run validate:content   # 3/3 passed
git diff --check
```

> H5 没有做正式 build 产物：按架构师“H5预览地址/启动方式、暂缓微信平台验证”只需实时预览；本机 `http://localhost:7456` 由 Cocos Creator 3.8.8 的 Browser Preview 提供。

## 8. 实际 H5 预览与人工试玩指南

完整指南：[PLAYTEST-003-V0.2-ALPHA-GUIDE](../playtests/PLAYTEST-003-V0.2-ALPHA-GUIDE.md)。

- 地址：`http://localhost:7456`
- 启动：Cocos Dashboard 2.2.2 → 项目 `downtown_shop` → Cocos Creator 3.8.8 → 打开 `assets/scene.scene` → 点顶部 Browser Preview（预览三角）。本次已保持运行。
- 若改了 TS 后页内没刷新到新代码：在 Cocos Creator 内重新触发预览或通过 Dashboard 重新打开工程再点预览；本次源码更新后确实需要重开creator才能让预览加载新脚本。（此前点击 Preview 三角后曾看到一次 `current_scene` 警告，等待资源导入完成后重试即可。）
- 自动化跑法：见上命令；不需要 H5 窗口即可跑 12 种子 × 14 日。
- H5 预览为调试环境：`Debug Mode: Info`，FPS 显示 60；上述 TEST-01/02/04 的画面是真实可见 Chrome + Cocos 预览，跳时仅用于 TEST-05 的 H5 账单观察（已标）。

## 9. 证据截图

`docs/evidence/TASK-008C/`：

1. [01-purchase-cart-1280x720.png](../evidence/TASK-008C/01-purchase-cart-1280x720.png) — 10种146件采购购物车，分页、一行一项
2. [02-purchase-1400x600.png](../evidence/TASK-008C/02-purchase-1400x600.png) — 宽矮屏多商品页
3. [03-purchase-editor-1400x600.png](../evidence/TASK-008C/03-purchase-editor-1400x600.png) — 宽矮屏选中数量编辑
4. [04-consultation-expanded-1280x720.png](../evidence/TASK-008C/04-consultation-expanded-1280x720.png) — 右上咨询入口展开
5. [05-checkout-active-1280x720.png](../evidence/TASK-008C/05-checkout-active-1280x720.png) — 玩家亲自收银11%等真实顾客
6. [06-checkout-upgraded-1280x720.png](../evidence/TASK-008C/06-checkout-upgraded-1280x720.png) — 升级成功反馈、原单不丢
7. [07-checkout-active-1400x600.png](../evidence/TASK-008C/07-checkout-active-1400x600.png) — 宽矮屏活动收银
8. [08-checkout-upgraded-1400x600.png](../evidence/TASK-008C/08-checkout-upgraded-1400x600.png) — 宽矮屏升级后
9. [09-operating-bills-1280x720.png](../evidence/TASK-008C/09-operating-bills-1280x720.png) — 经营账单：房租已支付、下一次工资/房租、待付
10. [10-bills-empty-before-generation-1280x720.png](../evidence/TASK-008C/10-bills-empty-before-generation-1280x720.png) — 账单尚未生成时：下一次工资/房租日期金额与“即将到期”，列表显示“暂无已生成账单”
11. [11-shelf-autorestock-1280x720.png](../evidence/TASK-008C/11-shelf-autorestock-1280x720.png) — 10种120件一键补货完成
12. [12-customer-queue-1280x720.png](../evidence/TASK-008C/12-customer-queue-1280x720.png) — 两名真实顾客在收银台前等待（玩家未在岗）
13. [13-employee-control-1280x720.png](../evidence/TASK-008C/13-employee-control-1280x720.png) — 点击员工管理按钮后“店员：收银·收银台”、世界标记在台
14. [14-employee-offsite-oldstreet-1280x720.png](../evidence/TASK-008C/14-employee-offsite-oldstreet-1280x720.png) — 玩家离店到老街，员工20:00下班
15. [15-checkout-queue-awaiting-1280x720.png](../evidence/TASK-008C/15-checkout-queue-awaiting-1280x720.png) — 员工待命时收银界面“等待顾客 1 人·已完成 0 笔”
16. [16-economy-balance-v02.png](../evidence/TASK-008C/16-economy-balance-v02.png) — 14日12种子调参前/后对照（由本轮实测数据绘制）

## 10. 变更文件

- `assets/scripts/presentation/shop/ShopUiController.ts` — 账单页签、财务视图、`payOperatingBill`（只调 `OperatingFinance.payBill`）。
- `assets/scripts/presentation/shop/ShopView.ts` — 采购头部/清单分页、咨询换入口后只读、正式收银页签/账单位置、活动/矮屏/反馈重叠修复。
- `assets/scripts/presentation/customer/ConsultationControlView.ts` — 紧凑入口+可展开面板，兼容旧构造参数。
- `assets/scripts/bootstrap/GameBootstrap.ts` — 注入 `getPending()` 供咨询面板读取具体问题。
- `assets/resources/configs/finance_rules.json`、`customer_archetypes.json` — 上述 V0.2 Alpha TUNING。
- `tests/unit/shop/OperatingFinanceUi.test.ts`、`tests/integration/simulation/V02AlphaMultiDay.test.ts` — 新增测试。
- 文档：本任务、[PLAYTEST-003](../playtests/PLAYTEST-003-V0.2-ALPHA-GUIDE.md)、[经济分析](../design/ECONOMY-BALANCE-V0.2-2026-12-20.md)、README、ROADMAP、DECISIONS、相关设计文档与 TASK-006B~008B 实测补记、`tests/fixtures/initialization-manifest.json` 的 ROADMAP 哈希。
- 未改核心领域规则、订单/库存/账本/费用事务、初始资金、时间倍率、存档格式。未 push。

## 11. 未验证与待审

- 微信小游戏构建/微信模拟器/真机未验证（按指令暂缓）；H5 仅 Chrome 桌面 1280×720、1400×600 桌面 CSS 视口人工检查，不是手机/长屏/刘海安全区结论。
- 1440/320等其它宽高比未做系统性截图矩阵；本轮验证了 1280×720 与 1400×600 以及之前 1400×600 新局主界面。
- 长商品名/大金额只做了列宽与字号推导（金额列100px、名称240px+、总额/页脚360–560px）；未注入任意超长文本跑截图矩阵，作为待审限制记录。
- 员工自动补货/保价/容量与玩家-员工互斥主要由既有自动化覆盖，H5 此轮主测员工离店收银；未再重做自动补货的最新 H5 实图。
- 人工验收：请按 GUIDE 从新局走一次（重点采购→补货→顾客排队→玩家收银→升级→扫码→账单补缴→员工离店）。架构师验收前 006B~008C 都保持 **IMPLEMENTED_PENDING_REVIEW**。
