# TASK-005 — 货币、库存、账本、采购及销售结算系统

| 字段 | 内容 |
|---|---|
| 任务 ID | TASK-005 |
| 状态 | **DONE**（2026-12-18 项目架构师审查通过并接受；本次验收基于交付报告，尚未直接查看本地源码。会计口径确认、无需返工；随后正式下发/授权 TASK-006，暂不进入 TASK-007） |
| 日期 | 2026-12-18（Asia/Hong_Kong；最终检查 00:44–00:50） |
| 前置 | TASK-002/003/004 DONE；架构师 2026-12-18 接受 TASK-004 后正式下发并授权 TASK-005 |
| 授权来源 | “游戏开发入门建议”架构师对话；完整规范保存于本地 TASK-005 文本；完成后停止并回传，不进入 TASK-006 |

## 1. 目标、范围与实际模块

建立独立于 Cocos 的纯 TypeScript 经济核心：商品配置/供应商 → 采购 → 仓库 → 补货/下架 → 货架预留 → 收银结算 → 钱包/账本/经营快照。未实现顾客生成/移动/排队、现金找零/支付动画、收银服务时长、员工自动经营、完整商店 UI、真实支付、多门店管理、服务端/数据库、完整存档/平台文件存储或热重载；未改已验收核心设计规则。

```text
assets/scripts/
├── domain/economy/
│   ├── EconomyError.ts        # 带 code 的可预期失败
│   ├── Money.ts               # MoneyCents 整数分、合法性、BigInt 溢出检查、加减乘/合计
│   ├── Wallet.ts              # 非负余额、credit/debit、clone 用于临时状态
│   └── Ledger.ts              # 追加账本、唯一 entryId、只读副本
├── domain/inventory/
│   ├── InventoryRecord.ts     # quantity/reservedQuantity/totalCostCents + 整分分摊算法
│   └── InventoryContainer.ts  # 仓库/货架容器原语：入库、移出可用量、预留、释放、结算扣减、容量
├── domain/shop/
│   ├── SaleOrder.ts           # SaleOrder/Line/status + 深冻结复制
│   ├── ShopState.ts           # 快照 v1、账本/交易记录、命令与结果、日汇总类型
│   └── ShopEconomy.ts         # 单门店经营聚合：原子临时状态提交、全部用例、严格快照恢复
├── application/economy/
│   ├── PurchaseStock.ts       # execute(command, gameTime)
│   ├── TransferStock.ts       # execute(command)
│   ├── SetRetailPrice.ts      # execute(command)
│   ├── ReserveSaleOrder.ts    # execute(command)
│   ├── BeginServingOrder.ts   # execute(command)  reserved→serving
│   ├── CancelSaleOrder.ts     # execute(command)  释放预留
│   └── CheckoutOrder.ts       # execute(command, gameTime)  serving→completed
├── domain/config/{ConfigTypes,ConfigValidator,ConfigRegistry}.ts # 新增 shops 契约/校验/只读查询
├── bootstrap/GameRuntime.ts   # 新增 public readonly economy；与 config/session/navigation 同实例
└── presentation/debug/ClockDebugView.ts # 只读 HUD：经营：资金 ¥3000.00 · 库存 0 件
assets/resources/configs/
├── manifest.json              # 新增 shops 集合声明
└── shops.json + .meta         # shop_main 门店静态配置
tests/
├── fixtures/economy/EconomyFixture.ts
├── unit/economy/MoneyWallet.test.ts
├── unit/inventory/InventoryCost.test.ts
├── unit/shop/{ShopEconomy,ShopSnapshot}.test.ts
├── unit/config/ShopConfig.test.ts
└── integration/economy/RuntimeEconomy.test.ts
```

核心文件不 import cc/wx/DOM/Node，不用现实时间/随机；无新增 npm 依赖。`vitest.config.ts` 的 test:core include 增加 `tests/integration/**/*.test.ts`，使完整经营案例/运行时接入纳入统一 `npm.cmd run test:core`。

## 2. 配置扩展 shops.json

`manifest.json` collections 现为 8 项：balance、categories、items、suppliers、equipment、shop_levels、**shops**、locations（schemaVersion 1、contentVersion 0.1.0 保持）。新增真实 `assets/resources/configs/shops.json` 及 Creator 生成的 `.meta`：

```json
{
  "schemaVersion": 1,
  "shops": [{
    "id": "shop_main", "name": "小城杂货店", "regionId": "scene_shop", "level": 1,
    "initialEquipmentIds": ["equipment_basic_checkout"],
    "warehouseContainerId": "warehouse_main",
    "shelfContainerIds": ["shop_shelf_snacks", "shop_shelf_daily", "shop_shelf_stationery"],
    "warehouseCapacity": 200, "shelfCapacity": 40,
    "retailPriceMinCents": 1, "retailPriceMaxCents": 1000000
  }]
}
```

- `ShopDefinition`/`getShops()/getShop(id)/getPrimaryShop()` 纳入 `GameConfigRegistry` 深冻结只读查询；初始资金不重复配置，由 `balance.initialFundsCents` 读取（300000分=¥3000.00）。
- 三货架以区域内稳定交互点 ID 绑定（`shop_shelf_snacks/daily/stationery`，type 必须 shelf），不依赖显示名；仓库 `warehouse_main` 为独立容器 ID，不与货架 ID 重合。容量200/40来自配置，不硬编码在经营规则中。
- 校验：shops 为非空数组、id 唯一/ID格式、名称、区域存在、等级1..8且在 shop_levels 注册、初始设备均在 equipment 注册、货架 ID 非空唯一且均为该区域 type=shelf 交互点、仓库 ID 独立、容量正安全整数、价格边界正安全整数且 min≤max、每个商品参考售价在边界内；manifest 缺 shops/未知/重复/缺集合文件均拒绝。正式门店/全部引用/价格边界通过 `validate:content`。
- 配置扩展实验 E29：仅 fixture 新增铅笔商品并补供应商 itemIds，校验器通过、商品数11；经营系统无需改代码即可以新配置创建经济、默认采用参考售价100分、采购/上架/预留/结算/快照往返全部成功，正式10商品不变。

## 3. 状态模型与接口

### 3.1 Money/Wallet/Ledger

- `MoneyCents=number` 整数分；`isValidMoneyCents` 非负安全整数；`assertMoneyCents/assertPositivePriceCents/assertSignedCents`；`addCents/subtractCents/multiplyCents/sumCents/negateCents` 用 BigInt 中间值/安全检查，拒绝 NaN、Infinity、小数、超安全整数/溢出。负数只允许作为账本现金变化（如采购 `-1100`），钱包余额/售价/成本非负；正售价校验单独拒绝0/负/小数。核心不存 ¥/小数点字符串；`formatYuan` 只在 ClockDebugView 表现层。
- `Wallet { balanceCents }`：构造非负安全整数；`credit` 入账并检查溢出；`debit` 先检查余额，不足抛 `INSUFFICIENT_FUNDS`，失败原余额不变；`clone()` 用于事务草稿。
- `LedgerEntry`：`entryId,transactionId,shopId,gameTime,type:'purchase'|'sale',cashDeltaCents,revenueCents,costOfGoodsSoldCents,operatingExpenseCents`。采购：cashDelta=-采购总额、revenue/cogs/opex=0；销售：cashDelta=revenue=锁定售价×数量、cogs=实际售出成本、opex=0。`Ledger` 仅追加、entryId 唯一、返回冻结副本、固定字段顺序保证 JSON 稳定；库存转移/改价/预留/取消不写账本。

### 3.2 库存与移动加权平均

- `InventoryRecord {itemId,containerId,quantity,reservedQuantity,totalCostCents}`；可用量 `quantity-reservedQuantity`；实际数量/成本与预留分开。`InventoryContainer {containerId,kind:'warehouse'|'shelf',capacity,records:Map<itemId,InventoryRecord>}`；`addStock(itemId,qty,cost)` 检查容量/安全整数并累加数量与总成本；`removeAvailable` 只动未预留量并返回随货成本；`reserve/releaseReservation/consumeReserved`；`consumeReserved` 同时扣实际数量与预留并返回售出成本；`getAvailableQuantity/getTotalQuantity/getTotalCostCents/getRemainingCapacity/clone`。
- 每个容器每种商品保存实际总成本，不把配置进价直接当作库存成本；同商品多次不同价格采购按总成本/总数自然形成移动加权平均。仓库与货架成本独立保存，转移时按来源当前加权平均分摊并把该成本原样计入目标，不产生新采购费用/收入。
- **整分分摊**：`calculateCostOutCents(totalCost,qty,take)`：取尽 `take===qty` 返回全部剩余成本；否则 `floor(totalCost×take/qty)`（BigInt 乘法避免中间溢出），余分留在剩余库存。最后一件售出必然结清剩余成本，记录删除且成本归零。测试 301分/3件逐件成本100、100、101，售尽后0；部分转移6/20件分摊720分，余1680分。
- 仓库容量200件、单货架容量40件均按该容器全部商品件数合计；采购入库/转移前检查，超容量整笔拒绝。

### 3.3 订单状态

- `SaleOrder {orderId,shopId,customerId,lines:[{itemId,containerId,quantity,unitPriceCents}],status:'reserved'|'serving'|'completed'|'cancelled'}`。状态机：`reserved --BeginServingOrder--> serving --CheckoutOrder--> completed`；`reserved` 或 `serving` 可取消为 `cancelled`；`completed` 不可取消/重新开始，`cancelled` 不可结算；重复 beginServing(serving)/cancel(cancelled) 幂等返回，checkout(completed) 走交易幂等。只有货架容器能预留/销售，订单引用门店与库存容器明确；重复订单行（同 itemId+containerId）明确**拒绝** `DUPLICATE_ORDER_LINE`（不合并），避免歧义。
- 预留检查每行可用量，全部足够才逐行 `reserve`；锁定当刻门店实际零售价到订单行；不确认收入、不扣实际库存。取消逐行释放；完成销售只接受 serving，校验并扣减实际预留库存。

### 3.4 经营快照 v1

`EconomySnapshot {schemaVersion:1,shopId,shopLevel,equipmentIds,walletBalanceCents,retailPrices:[{itemId,priceCents}],containers:[{containerId,kind,records}],orders,ledger,transactions}`；`ShopEconomy.exportSnapshot()` 返回纯 JSON 数据副本（不共享内部可变引用），`ShopEconomy.restore(raw, config)` 严格校验后恢复，不接文件/微信本地存储。`transactions` 是幂等记录联合：purchase `{transactionId,type,fingerprint,totalCostCents}`、sale `{transactionId,type,fingerprint,orderId,revenueCents,costOfGoodsSoldCents}`、transfer `{transactionId,type,fingerprint,itemId,fromContainerId,toContainerId,quantity,costCents}`。

恢复拒绝：非对象/错误版本、未知门店/等级/设备/商品、负/非整数/超安全整数钱包、缺失/重复/越界/未知商品实际售价（必须完整覆盖当前配置全部商品，不静默补默认值）、缺失/重复/未知/超容量容器、负库存/预留超实际/零库存带成本/记录containerId不符、重复/未知/非法订单行/状态/货架、重复订单、在途订单预留合计与库存记录 reservedQuantity 不一致、账本 entryId/transactionId 重复/坏时间/坏类型/字段关系不符、钱包≠balance.initialFundsCents+账本cashDelta合计、重复交易记录、账本与幂等记录不匹配、已完成订单缺销售交易。旧 `SessionSnapshot v1` 完全未改；经营快照独立，TASK-012再统一。

## 4. 原子性与幂等实现

- `ShopEconomy` 私有持有 `wallet/ledger/containers/orders/retailPrices/transactions`。每个修改型命令先 `cloneDraft()` 深复制为临时状态；所有预校验/扣款/库存/预留/成本/订单/账本/幂等记录只在草稿上执行；只有 mutator 完整返回才 `transact()` 一次性把六个成员替换为草稿。任何校验、余额、容量、预留、溢出错误抛 `EconomyError`，原成员完全未动，无需捕获回滚。订单/账本/注册表查询返回冻结副本；静态配置始终冻结且售价只写 `retailPrices` Map。
- 稳定交易 ID：采购 `purchase:<purchaseId>`，销售 `sale:<orderId>`，转移 `transfer:<transferId>`。每条命令先验证基本结构并计算规范参数指纹（采购按 itemId 排序归一化、拒绝重复行；转移含方向/数量/商品/容器；销售为订单ID）；若交易ID已存在：类型/指纹一致则直接返回原交易稳定结果且 `idempotent:true`，不重复扣款/入库/移动/预留/结算/写账本；不同参数/类型抛 `IDEMPOTENCY_CONFLICT`，原记录不覆盖。幂等重放先于余额/状态检查，因此原交易成功后余额变少仍能安全重试；返回原交易收入/成本等稳定结果，不伪造当前余额。转移/采购/销售都覆盖。
- 订单ID全局在本经营状态唯一，重复 Reserve 用 `ORDER_ID_ALREADY_EXISTS` 拒绝；销售幂等记录与订单状态共同阻止玩家/员工重复结算；已完成订单即使重放 checkout 也不会再次入账。
- 正常成功/失败都不产生部分提交；非法操作包括未知店铺/供应商/商品/容器、空行/重复行、非正/非安全数量、错误类型、超容量、资金不足、预留不足、改价越界、未 serving、非法 gameTime、取消/完成后再结算等。

## 5. 应用用例与 GameRuntime/HUD 接入

- 应用类构造注入 `ShopEconomy`：`PurchaseStock.execute(command,gameTime)`、`CheckoutOrder.execute(command,gameTime)` 使用调用者传入的统一游戏时钟；`TransferStock/SetRetailPrice/ReserveSaleOrder/BeginServingOrder/CancelSaleOrder.execute(command)`。采购命令只有 purchaseId/shopId/supplierId/lines(itemId,quantity)，不接受任何调用者价格/成本；售价命令只改经营价格且不直接改 ItemDefinition。`ShopEconomy.getDailySummary(dayIndex)` 提供当日采购支出、销售额、销售商品成本、毛利润、当日现金净变化、查询时点剩余库存价值；`getInventoryValueCents/getRetailPrices/getInventoryRecord/getOrder/getLedgerEntries` 只读查询供表现/测试。
- `GameRuntime.getOrLoad` 配置/会话/导航成功后 `ShopEconomy.createNew(config)`（初始资金取 balance，初始价格取每商品参考售价，容器/容量/初始设备/等级取 shops），构造 `new GameRuntime(config,session,navigation,economy)`；`public readonly economy` 与其余三个对象同生命周期，跨场景/重复 getOrLoad 返回同一实例，不重新初始化资金或库存。配置失败时仍不创建 runtime/economy。
- `ClockDebugView.bindEconomy(runtime.economy)`，`GameBootstrap.initializeScene` 调用；HUD 增加一行 `经营：资金 ¥3000.00 · 库存 0 件`（只读，`formatYuan` 用 BigInt 把整数分格式化到表现层）；面板高度由310调为336、各行间距相应调整，保留内容版本/商品数/RNG/速度/暂停/摇杆/交互按钮。未增加采购/货架/收银 UI。

## 6. 完整经营交易案例实际结果

自动化集成测试 `tests/integration/economy/RuntimeEconomy.test.ts` 从真实 `GameRuntime` + 正式配置执行：

| 阶段 | 钱包余额(分) | 仓库/货架实际数量 | 货架预留 | 销售额 | 销售成本 | 剩余库存价值 | 毛利润 | 当日现金净变化 |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| 初始 | 300000（¥3000.00） | 仓0 / 架0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 采购10瓶×110分（-1100） | 298900（¥2989.00） | 仓10 / 架0 | 0 | 0 | 0 | 1100（¥11.00） | 0 | -1100 |
| 上架6瓶（仓库4/货架6，成本440/660） | 298900 | 仓4 / 架6 | 0 | 0 | 0 | 1100 | 0 | -1100 |
| 顾客预留4瓶@150分 | 298900 | 仓4 / 架6 | 4 | 0 | 0 | 1100 | 0 | -1100 |
| 预留后改价200分；原订单锁150分；BeginServing；以游戏时间第1天+481分钟结算 | 299500（¥2995.00） | 仓4 / 架2 | 0 | 600（¥6.00） | 440（¥4.40） | 660（¥6.60） | 160（¥1.60） | -500（¥-5.00） |

核对：采购支出1100分仅在采购时使钱包流出；销售仅按锁定售价收款600分，销售成本440分列为费用/毛利抵减而不再扣钱包；钱包=300000+全部账本cashDelta=299500；剩余库存价值660+已售成本440=采购成本1100；毛利润160=600-440（未称最终净利润）；总资产钱包299500+库存660=300160=初始300000+毛利160。测试还确认重复结算幂等、新订单采用200分新价、三图切换前后快照/余额/价格/库存/账本完全一致且返回门店后可继续采购。

**规范表格口径（架构师已确认）**：本地保存的架构师文本中“完成销售：4×¥1.50”之后列出的钱包¥2989.00/销售额¥0.00/剩余库存价值¥11.00/毛利润¥0.00，与同一规范的钱包入账、销售收入、销售成本、最后结清规则不一致；这些数值恰好是结算前（预留后）状态。实现按明确规则给出结算后钱包¥2995.00、销售额¥6.00、剩余库存价值¥6.60、毛利润¥1.60，并在测试中同时断言结算前状态等于表中数值。2026-12-18 架构师明确回复“你的解释完全正确。此前交互示例区分了结算前和结算后两种状态，你的计算符合设计要求”，并列出结算前/后对照：钱包2989/2995、销售额0/6、库存价值11/6.60、毛利0/1.60；确认无需返工。

## 7. E01–E30 验收映射与自动化结果

最终实际执行（项目根，退出码均为0）：

- `npm.cmd run typecheck:core` → **0**。
- `npm.cmd run test:core` → **0，18 个测试文件、123/123 通过**（TASK-004 原83项全部保留通过；新增40项：MoneyWallet4、InventoryCost6、ShopEconomy19、ShopSnapshot6、ShopConfig4、RuntimeEconomy1）。
- `npm.cmd run validate:content` → **0，读取实际 resources/configs（含 shops.json），3/3 通过**。

| 编号 | 实际测试/结果 |
|---|---|
| E01 | 初始资金=balance 300000分、库存0、默认价格参考价、初始设备/等级/容器来自 shops，通过 |
| E02 | NaN/Infinity/小数/负数/字符串/超安全整数金额拒绝；加减乘溢出 MONEY_OVERFLOW；钱包不得负、透支/非法入账失败原余额不变，通过 |
| E03 | 采购10水扣1100、仓库数量/成本1100、采购账本/日汇总正确，通过 |
| E04 | 初始资金1000分采购1100分→INSUFFICIENT_FUNDS，整份快照字节不变，通过 |
| E05 | 未知供应商/未知商品/空行/重复行/零数量拒绝且无变更，通过 |
| E06 | 商品解锁等级2或必需扫码设备缺失分别 ITEM_LOCKED_BY_SHOP_LEVEL/EQUIPMENT_REQUIRED；同配置其他商品仍可采购，通过 |
| E07 | 水2+辣条3总415分全部入库；资金150分时水1+辣条1整笔失败无部分变更；混合非法商品整笔失败，通过 |
| E08 | 仓库容量3件：2件成功、再2件超限失败、补1件填满、再1件拒绝；余额正确，通过 |
| E09 | 仓库→货架6件成本660，仓库4/440、货架6/660；钱包/账本不变，下架成本数量守恒，通过 |
| E10 | 货架容量40：转41拒绝原快照不变；转40成功；再转1拒绝；纯容器容量3件同样验证，通过 |
| E11 | 转移前后总数量20/总成本2400；6件分摊720后14/1680+6/720；下架回仓恢复20/2400，通过 |
| E12 | 110分×10 +130分×10 =20件2400分平均120；301分/3件逐件100/100/101余分保留，通过 |
| E13 | 改价200/50只改实际价格，ItemDefinition冻结且参考价仍150/进价110；0/负/小数/NaN/Infinity/越界/未知商品拒绝，通过 |
| E14 | 预留4只增reserved=4，实际数量6/成本660不变，钱包/账本不变，订单行锁价150；重复订单ID拒绝；只读副本冻结，通过 |
| E15 | 可用6预留7拒绝；多行水2+辣条7整单失败水预留仍0；同商品重复行拒绝；仓库容器不可作为销售来源，通过 |
| E16 | 货架6先预留4再预留3拒绝，预留仍4、第二订单不存在、无超卖，通过 |
| E17 | 取消reserved与serving均释放全部预留，实际库存不变、无账本/收入；重复取消幂等，通过 |
| E18 | 预留4时移走3拒绝；只可移未预留2件成本220，货架余4/440且预留4；仓库另向空货架转2成功，通过 |
| E19 | serving结算4水@150：收入600、成本440、钱包+600、货架2/220、仓库4/440、订单completed、销售账本/日汇总正确，通过 |
| E20 | reserved直接checkout→ORDER_NOT_SERVING；非法时间→INVALID_GAME_TIME；取消/完成后再结算拒绝；所有失败前后快照完全一致，通过 |
| E21 | 重复采购/转移/销售同参数均返回idempotent:true且不重复扣款/入库/移动/入账/账本；重放原结果不随后续交易改变，通过 |
| E22 | 同purchaseId不同数量/商品/供应商、同transferId不同数量/方向均IDEMPOTENCY_CONFLICT且原状态不变；采购行顺序不同视同参数幂等，通过 |
| E23 | 预留4@150后改价200，原订单仍收600；新订单@200收200；销售账本[600,200]，通过 |
| E24 | 301分/3件售尽后库存记录删除/成本0/库存价值0；成本合计301等于采购成本，通过 |
| E25 | 采购现金支出1100只在采购扣；销售现金+600不扣销售成本；日汇总采购支出1100/销售成本440/毛利160/现金净-500/库存660，通过 |
| E26 | 含完成/serving/reserved/cancelled订单、预留、转仓、改价、幂等记录、账本的快照JSON往返导出完全一致；恢复后已完成订单不重结、serving可继续结算，通过 |
| E27 | 非法版本/门店/等级/设备/价格/钱包、负库存/超额预留/超容量/缺容器/未知商品、订单预留不匹配/重复/坏状态/坏行、账本/幂等/钱包不一致等数十种变异全部INVALID_ECONOMY_SNAPSHOT，通过 |
| E28 | GameRuntime初始经济300000；真实运行时采购→上架→预留→改价→结算后经导航 shop→street→market→street→shop 四段切换，economy/config/session/navigation同引用、快照完全一致、不暂停残留、返回后可继续采购；重复getOrLoad不重载，通过 |
| E29 | fixture新增item_pencil配置校验通过商品11，通用经济采购/上架/预留/结算/快照恢复成功，正式配置仍10种，通过 |
| E30 | 原83项（TASK-002/003/004配置/会话/时钟/移动/输入/架构等）全部保留通过；现总计123项，通过 |

## 8. 实际运行验证（如实区分）

- **H5 / Cocos Creator 3.8.8 预览**：Creator 刷新资源库后为全部新脚本/目录生成 `.meta`（无缺失）。最终代码在 Chrome `localhost:7456` 实际编译并加载，HUD显示 `经营：资金 ¥3000.00 · 库存 0 件`、内容v0.1.0·商品10、Running、时间推进；实际用键盘从杂货店进入老城街道，HUD仍显示相同经营摘要且时间继续（08:38→09:46→10:38），无红错/脚本异常。此验证只证明运行时初始化/只读HUD/场景切换不崩不重置；未通过 UI 进行采购/结算（本任务无经营UI，业务由自动化验证）。尝试继续返回时停在老街西侧未到出口，未把它计为完整往返；四段往返由 RuntimeEconomy 集成测试验证。
- **微信小游戏最终构建**：Creator 3.8.8 Build 于 **2026-12-18 00:50:15 success**，三场景 `Market.scene/OldStreet.scene/scene.scene`，`assets/resources` bundle 已含 shops 等真实配置；`deviceOrientation=landscapeRight`。重设本机忽略的 `build/wechatgame/project.config.json` libVersion3.15.3、测试号wx7cd3c41341aab1e9。只确认生产编译/产物，不声称微信模拟器经营交互通过；TASK-004 已记录的 CUA 鼠标注入未送达模拟器问题仍存在，TASK-005 没有新增真实经营UI，故未重新尝试模拟器触摸全路线。真机仍未验证。

## 9. 遗留问题、技术债与待确认

- 本任务不包含顾客/员工、UI、支付/找零、服务时长、真实持久化；经营快照独立于 SessionSnapshot v1，完整存档/平台存储/统一版本迁移留 TASK-012。`getDailySummary.remainingInventoryValueCents` 是**查询时点**当前库存价值，不是历史日末回溯估值；历史估值/完整财务报表后续需要库存流水或日结快照。账本 `operatingExpenseCents` 当前恒0，工资/租金/水电/损耗后续任务接入；毛利润不等于净利润。
- 幂等记录无限追加、快照随交易增长；原型规模可接受，长期需归档/压缩/分页；恢复采用全量严格校验，数据大时需增量/索引优化。单进程同步纯 TS 事务足够当前单机单店；未来多线程/服务端/多店并发需持久化事务或锁，不在本任务范围。预留/取消/beginServing 无独立操作ID，但订单状态机/唯一ID/幂等重放保护当前行为；若未来员工/多终端并发需为这些命令加操作记录。
- 规范中的“完成销售后钱包/销售/库存/毛利”示例数值与规则不一致，已按第6节实现并请架构师确认；若架构师有不同会计口径需先澄清。
- 微信模拟器输入注入/真机仍为已知平台验证缺口，不标记通过；H5只验证启动/HUD/切场景，不外推手机性能/安全区/长时间运行。
- 架构师验收意见：认可123项测试、资金/库存守恒、原子交易、幂等与订单预留机制；特别提醒 BigInt 中间值运算需要在微信小游戏中实际执行一次完整交易，不能仅凭构建成功判断运行兼容性——该项作为 TASK-006 完整经营交互验收待办，不将本任务构建通过夸大为微信运行已验证。
- **Git**：TASK-004 验收后已暂存文档形成起始 staged tree **`42cb5a347461a37a378c90fe9d8a2f020afdb94c`**（140 files，无 unstaged/untracked）；TASK-005 修改当前在工作区待统一暂存；唯一 commit 仍 A 基线 `926a2e1ba2c4a50e16f309fc2561a0bca95b47c1`，不 commit/push/reset/clean。最终 TASK-005 staged tree hash 在交付报告记录。
- **验收后的 Git 记录**：TASK-005 交付时最终 staged tree **`d77aa807ac4b79c9f553e64b4ff570e319546c8a`**（186 staged、0 unstaged/untracked）；架构师接受 DONE 后仅补写验收文档/状态形成 TASK-006 起始 staged tree，待记录于 TASK-006 报告。仍无新 commit/push。

## 10. 人工验收步骤

1. 项目根依次执行 `npm.cmd run validate:content`、`npm.cmd run typecheck:core`、`npm.cmd run test:core`，预期退出0、内容3/3、18文件123/123。
2. 审阅新 `domain/economy|inventory|shop`、`application/economy` 与 shops 配置；按 E01–E30 表定位测试；确认完整案例会计口径。
3. Creator 预览应显示 `经营：资金 ¥3000.00 · 库存 0 件`，进入老街/回店不重置（无经营UI，业务验收以自动化/快照为准）。
4. 架构师审查报告/文档后决定 TASK-005 DONE 或返工；不自动进入 TASK-006。
