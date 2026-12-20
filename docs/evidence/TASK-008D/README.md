# TASK-008D H5 实图（2026-12-20）

环境：Cocos Creator 3.8.8 Browser Preview `http://localhost:7456`，1280×720 设计画布，Chrome 截图 2560×1440。采用统一服务 `advanceTo` 做时间加速，未改正式 625ms/游戏分钟。

| 文件 | 内容 |
|---|---|
| 01-restock-tab-full.png | D06/D07：货架“补货”页，满货架 40/40、仓库 66 件；“可补货”0 项并显示明确提示；右侧保留商品详情与“不能再补入”。 |
| 02-price-tab.png | D06：同一货架“定价”页；当前实际 ¥1.80、参考 ¥1.50、单件毛利 ¥0.70（38.9%）。 |
| 03-consult-widget.png | D01/D02：地图右上“咨询 1”，无 33/35/38 堆积。 |
| 04-consult-expanded.png | D01：待回应咨询 1 条：橡皮在哪里？仅显示当前有效 pending。 |
| 05-debug-menu.png | D04：“调试 ▾”展开（区域/RNG/倍率/版本等），菜单内有“顾客调试面板”入口，原独立按钮不存在。 |
| 06-customer-debug.png | D04：顾客调试面板从调试菜单打开；显示当前顾客 3/6、状态分布与顾客计划，可点“关闭”。 |
| 07-shop-hud-guidance-cleared.png | D05：发生真实销售后 HUD 底部不再显示引导；顶部仅日期/时间/资金/状态/存档/调试/暂停。 |
| 08-shop-hud-initial-guidance.png | D05：新局仅显示一句当前阶段引导“尚未采购商品：去农贸市场采购。” |

详见 [TASK-008D](../../tasks/TASK-008D.md)。
