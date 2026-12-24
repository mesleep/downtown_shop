# TASK-012E 店外装饰吸引力、客流权重与首购意愿增益

- 状态：**IMPLEMENTED_PENDING_REVIEW**（代码/自动化/H5 实机完成；等待用户验收；未 push）
- 日期：2026-12-25；优先级 P1；依赖：011D 的应用层策略与 012D 外摆/立面。
- 规格：[架构师回复 0040](../../evidence/UI-FOLLOWUP-3-2026-12-25/architect-reply-0040.md)（012E）；用户反馈“店外装饰要影响客流/首购，不是纯摆设”。

## 规则（`default-store-layout.json` 外摆/立面 `effects`，`StoreLayoutEffects.resolveExterior`）
- 3 个外部效果 kind：`footfall_weight`（到店客流权重）、`shop_attraction`（到店吸引力）、`first_purchase_intent`（首次购买意愿），均 tag 目标 shop/customer，`radiusCells:8`（前坪/立面整体生效）；**同 catalogId 取最高一次、不同 catalog 相加**；到店吸引力 = `footfall_weight + shop_attraction` 原始相加，按所有参与 catalog 的最小 `capBps` 封顶 **1500 bps（+15%）**；首购意愿封顶 **500 bps（+5%）**。
- TUNING（本轮调整至上限可达）：`ext_bench=200 shop_attraction`、`ext_menu_board=400 shop_attraction`、`ext_drink_barrel=400 first_purchase_intent`；其余：招牌三款各 500 footfall；门灯两款各 300 attraction；门垫 100 attraction；盆栽 100 attraction；自行车 100 footfall；花箱 200 first_purchase_intent；雨棚/橱窗 `effects:[]`。共 16 个外部目录。
- 默认布局：footfall 600（招牌500+自行车100）+ shop_attraction 700（长椅200+门垫100+门灯300+盆栽100）= **raw 1300（+13% 到店吸引力）**，FPI 0；全目录摆满 raw 3000→**1500**，FPI 600→**500**。
- `resolveExterior(snapshot)` 返回 `{attractionBonusBps(封顶), footfallWeightBonusBps(原始), shopAttractionBonusBps(原始), firstPurchaseIntentBonusBps(封顶), contributions}`；`describe` 原始/封顶值供面板“室外增益：到店 +15% ← 木长椅、… · 首购意愿 +5% ← 饮料桶、盆栽鲜花”。

## 应用接线
- `StoreLayoutDemandPolicy`（包装天气/季节/事件基础策略，各项只乘一次）：`spawnProbabilityMultiplierBps = base × (10000 + exterior.attractionBonusBps)/10000`；`firstPurchaseIntentMultiplierBps = 10000 + exterior.firstPurchaseIntentBonusBps`；类别/原型/评估透传（店内购买权重在 `assess.demand` 叠乘，不影响价格接受度）。
- 新局/读档均通过 `StoreLayoutRuntimeFactory` 注入；`GameRuntime.storeLayoutEffects` 只读 committed；草稿/预览不影响经营（H5 已验证外摆草稿期间 runtime 仍 1300/0，确认后 1500/500）。
- 存档仍 **v5 / layout v2**，无新字段；室外效果由已提交布局 + 目录确定派生。
- 既有测试口径同步：`WeatherSeasonCustomerDemandPolicy.test.ts` 与 `WeatherEventLinkage.test.ts` 改为“天气/季节/事件基础 × 已提交外部吸引力（默认 ×1.13）”；`V02AlphaMultiDay.test.ts` 对照基准因默认吸引力 +13% 更新为 1.5/28.3/28.3/11.2（相对关系断言不变，详见测试注释）。

## 验证
- 自动化：`tests/unit/layout/StoreLayoutEffects.test.ts` 26 项（含默认/全目录/上限/去重/标签/半径）、`StoreLayoutEffectsApplication.test.ts` 5 项（默认 1300、全摆 cap、策略乘区、订单锁价）、`WeatherSeasonCustomerDemandPolicy`/`WeatherEventLinkage`/`V02AlphaMultiDay` 回归；全量 **114 文件 / 809 项全绿**；`tsc core` 0。
- H5（真实老街视图，`HudShopExteriorToggle` → 店面 tab）：默认面板 `到店 +13% ← 木长椅、欢迎门垫、灯笼门灯、盆栽绿植、自行车、暖色木招牌`；点放 `ext_pot_flower`(7,0)、`ext_menu_board`(15,0)、`ext_drink_barrel`(7,3) 后面板实时 `到店 +15% ← …菜单牌…`、`首购意愿 +5% ← 饮料桶、盆栽鲜花`；确认后 `exteriorEffects {attraction 1500, footfall 600, shopAttraction 1100, FPI 500, contributions≥9}`；刷新继续仍为 1500/500 且前坪三件保留。见 [证据 README](../../evidence/UI-FOLLOWUP-5-2026-12-25-modular/README.md)。

## 限制/未做
- 到店/首购效果通过顾客生成概率与首次选购权重乘区生效，非“额外刷顾客”/硬保底；H5 未做 14 日经济平衡 A/B（默认基线变更已由 `V02AlphaMultiDay` 回归覆盖，方向性关系保持）；`weather_override` 事件与外部增益组合仍由 Node 组合测试覆盖。
- 立面替换（招牌/门灯/雨棚/橱窗/门垫）继承旧 `effects:[]` 的候选未加新数值（仅默认外观里已有属性按目录生效）；雨棚/橱窗纯外观。
- 面板室外增益摘要在来源多时缩小为单行小字（默认/3 件时清晰），未做分行列表/效果预览动画；未做微信真机。
