# TASK-011D 店内装饰区域增益

- 状态：**IMPLEMENTED_PENDING_REVIEW**（代码/自动化/H5 实机完成；等待用户验收；未 push）
- 日期：2026-12-25；优先级 P1；依赖：011A/011B。
- 规格：[架构师回复 0040](../../evidence/UI-FOLLOWUP-3-2026-12-25/architect-reply-0040.md)；用户反馈“装修要有实际经营作用，像 QQ 餐厅那样放在附近产生加成”。

## 规则（唯一事实来源：`default-store-layout.json` 的模块 `effects`）
- 室内装饰共 3 种效果 kind：
  - `local_price_multiplier`：暖灯（`deco_warm_lamp`，标签 light/warm，半径 4 格=64px，对 drink）→ 目标货架有效售价 **+5%（500 bps）**；
  - `local_purchase_weight`：花架（`deco_flower_stand`，半径 3 格=48px，标签 drink/snack）→ 目标货架商品需求/购买权重 **+10%（1000 bps）**；
  - `local_patience_bonus`：绿植（`deco_plant`，半径 3 格=48px，标签 snack/drink）→ 目标货架商品耐心 **+10%（1000 bps）**。
  - 招牌/地毯/饮料陈列等目前为纯装饰效果 `[]`（可摆放/旋转/影响可达性，不产生增益；避免未定义的经营效果）。
- 聚合：装饰 rect 边缘到货架 rect 边缘欧氏距离 ≤ `radiusCells*16`；targetTags 与商品 tags 相交；**同 catalogId 取最高值一次**、不同 catalog 相加；按 kind 目录 `capBps` 封顶：售价 1500、购买权重 2000、耐心 2000。`StoreLayoutEffects.resolveInteriorForOffer(snapshot,{containerId,itemTags})` 返回 `{priceBonusBps,purchaseWeightBonusBps,patienceBonusBps,contributions}`；`describeInterior(snapshot)` 返回每个装饰来源/范围供 UI。
- 装饰草稿/预览**永不参与经营**；`StoreLayoutEffectsService` 只读 `getSnapshot()`（已提交布局）。H5 已验证草稿期间 `effectivePrices` 仍为基础价，确认后立即 158。

## 应用接线
- **有效售价**（`application/layout/StoreEffectsService.ts`）：`effectivePriceCents(containerId,itemId,base,bounds) = clamp(round(base*(10000+priceBonusBps)/10000))`；无加成严格等于基础价；不改 `ShopEconomy.retailPrices`。生效点：
  - `ShopUiController` 货架详情/试营业订单/有效价注入；
  - `ShopShelfDetailPanel`：定价页 `当前售价 ¥1.50 · 装饰后 ¥1.58（+5%：暖灯）…`；补货页 `参考价 ¥1.50 · 装饰后 ¥1.58`（金色，宽度 184 右对齐，H5 无溢出）；
  - 顾客报价/价格咨询：`CustomerShopOffers.readCustomerShelfOffers(...,effectivePrice)`、`CustomerConsultationService` 第 6 参；
  - **订单预留锁价**：`ReserveSaleOrderLineCommand` 新增可选 `unitPriceCents`（正安全整数，非法拒绝且不写半成品订单）；`ShopEconomy.reserveSaleOrder` 优先用有效价锁价，`ShopEconomyCustomerGateway` 注入 resolver；收银/账本沿用既有 `totalCents/unitPriceCents` 结算；缺省仍用基础零售价（旧调用不变）。
- **需求/耐心策略**：`CustomerDemandPolicy` 新增可选 `firstPurchaseIntentMultiplierBps`、`patienceMultiplierBps`；`CustomerStoreSimulation` 首次选购权重乘 `firstPurchaseIntentMultiplierBps`（逐候选商品，不消费额外随机）；决定购买后按 `patienceMultiplierBps` 延长 `patienceDeadlineMinute`（额外分钟 `ceil(patienceMinutes*(bps-10000)/10000)`，最多 60）。
- `StoreLayoutDemandPolicy` 包装既有 `WeatherSeasonCustomerDemandPolicy`（保留天气/季节/事件基础层，各乘一次）：`assess.demandMultiplierBps × (10000+local_purchase_weight)/10000`；`spawnProbabilityMultiplierBps × (10000+exterior_attraction)/10000`；`firstPurchaseIntentMultiplierBps = 10000+exterior_first_intent`；`patienceMultiplierBps = 10000+local_patience`；类别/原型倍率透传；`getBasePolicy()` 只读诊断。

## 验证
- `tests/unit/layout/StoreLayoutEffects.test.ts` 26 项、`StoreLayoutEffectsApplication.test.ts` 5 项（精确半径/标签/同 catalog 去重/跨 catalog 叠加/cap/bounds/策略乘区/订单锁价 158×2=316、非法价拒绝）；`tests/integration/customer/CustomerLayoutPolicyAndRoute.test.ts` 覆盖首次选购权重、耐心截止 +8 分钟（+20%）、到店倍率、`updateRoute`；`tests/unit/weather/WeatherSeasonCustomerDemandPolicy.test.ts` 与 `WeatherEventLinkage.test.ts` 更新为“天气/事件基础 × 已提交室外吸引力”；全量 114/809、`tsc core` 0。
- H5：暖灯 (39,23)+花架 (34,23)+绿植 (6,23) 草稿面板实时显示 `售价 +5% ← 暖灯` / `购买权重 +10% ← 花架` / `耐心 +10% ← 绿植`；确认后 `effectivePrices` 中 `item_bottled_water@shop_shelf_daily` base150→effective158、bonus 500，辣条仍 100；定价/补货弹窗真实显示装饰后价且无溢出；刷新继续仍为 158 与相同来源。见 [证据 README](../../evidence/UI-FOLLOWUP-5-2026-12-25-modular/README.md)。

## 限制/未做
- 仅 3 个室内装饰有增益（暖灯/花架/绿植）；其余装饰纯外观，未做“全装饰都有效果”的数值表。
- 价格增益只影响货架内售价与订单锁价，不改采购成本/拟设零售价草稿/毛利预览（价格页“拟设零售价/预计单件毛利”仍按基础价计算；实际收款与展示用装饰后价）。
- 购买权重是“需求/选购权重放大”，不是概率硬保底；耐心延长上限 60 分钟；无叠加动画/特效提示；未做多语言/数值导出。
- H5 未等待顾客完成结算；锁价/收银金额由 Node 集成测试 `ShopEconomy.reserveSaleOrder`/`checkout` 覆盖；未做微信真机。
