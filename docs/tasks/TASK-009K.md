# TASK-009K 顾客意图点击查看（P0，架构师 23:30 任务）

- **来源/规格**：`docs/evidence/UI-FOLLOWUP-2-2026-12-24/architect-reply-2330.md`；用户 23:07“顾客的意图要能点击然后显示，这样玩家不至于第一次看到不知道什么意思”。
- **行为**：点击顾客身体或头顶状态图标都打开同一张意图卡；至少 44×44 命中热区；再次点同一顾客关闭；点另一顾客切换；点空白/Esc 关闭；不暂停模拟、不触发收银/货架/场景交互；顾客点击优先于底层世界交互；首次轻提示“点击顾客查看当前意图”。
- **文案**（状态→标题/说明）：
  - walking_to_browse 正在去逛逛 / 下一步：看看附近货架
  - browsing 正在浏览商品 / 下一步：挑选想买的东西
  - walking_to_shelf 正在去选购 / 下一步：到货架前挑选
  - selecting 正在挑选商品 / 下一步：确认购买并去结账
  - waiting_for_queue 正在等候收银 / 下一步：等待轮到自己结账
  - walking_to_queue 正在去排队 / 下一步：前往收银队伍
  - queued 排队等待收银 / 下一步：完成付款后离店
  - leaving 购物完成 / 下一步：走出商店
  - 有订单追加“想买：<商品名> ×数量 / 预计金额：¥X.XX”；无订单不显示空行。
- **卡片规格**：世界锚点顾客头顶右上方；宽196px、高72–96自适应；标题18px、说明14px；INK_PANEL + GOLD_STROKE；保留24×24图标；越界自动翻转/clamp；compact 约180×76。建议 `CustomerIntentCard.ts`、`CustomerIntentView.ts`、`CustomerHitTarget.ts`。
- **状态**：IMPLEMENTED（2026-12-24 23:43–23:57；H5 00:02–00:07 实测通过）。
- **实现**：`CustomerIntentCard.ts`（8 状态文案/订单格式化/定位 clamp/翻转；`CUSTOMER_INTENT_COPY`）；`CustomerHitTarget.ts`（身体+图标 48×114 合并热区、最近/字典序）；`CustomerIntentView.ts`（Canvas 叠层：INK 面板+金边、24px 图标、标题18/说明14/订单13、宽196/compact180、高72–96、跟随顾客、首次提示3.2s）；`GameBootstrap` 仅监听 `TOUCH_END`（实测 web 鼠标模拟 touch，避免 MOUSE_UP 双触发），命中/切换/关闭/Esc/空白/卡片点击保持；弹窗/存档/切场景自动收起；不改模拟/存档/RNG。
- **测试**：`tests/unit/customer/CustomerIntentCard.test.ts` 7 项。
- **H5**：提示→点身体开卡（selected=customer_000002，文案正确）→跟随移动→同点关闭→点头顶图标开卡→browsing 自动更新文案→空白/Esc 关闭→热区 +23/+107 开、+25/+109 关→两顾客切换（customer001→customer002）→订单卡（辣条×3/¥3.00，196×96）。证据 `after/009k-*.png`、`after/logs/test-009k.log`、`test-009lm.log`（订单/切换）。
