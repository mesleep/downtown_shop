# 数据规范与内容扩展契约

版本：0.1.0-planning（2026-12-16）
状态：V0.1 初始契约；以下示例是设计/测试数据，不是可直接投放的完整配置包。实现时建立共享 TypeScript 类型 + 运行时校验，并将接口、JSON 示例、测试同步更新。已部署 ID/存档字段不得无迁移删除。禁止每个内容文件自行写代码表达条件。

## 1. 通用约定

- UTF-8 JSON（无注释、无尾逗号），文件名易读，ID 稳定唯一，建议 /^[a-z][a-z0-9_]*$/；不同类型可使用 item_、npc_、quest_、event_、scene_、loc_、supplier_、equipment_ 前缀。
- 关系、引用、解锁与存档使用 ID，不用显示名、数组序号或 Cocos UUID；显示文本可直接中文，未来预留 textKey；不提前实现多语言。
- 所有金额 integer cents（分），非负安全整数；余额是否允许负数由设计明确，首版不允许主动透支，不偷偷扣负余额。数量为整数个/包装单位，不以浮点重量作为数量；生鲜称重后续使用整数克。
- 所有天/季/时钟来自游戏时间：GameTime={dayIndex,minuteOfDay}；dayIndex 从0开始，minuteOfDay 0..1439；显示第1天=dayIndex+1。季节通过每季天数推导。秒级服务用统一逻辑刻度并记录精度，禁止将现实秒与游戏分钟混用。
- 概率范围0..1；价格倍数、需求倍率采用明确单位，示例 1000=1.0（千分比）；关系familiarity、trust等范围0..100。枚举/数值范围经校验。JSON 不允许 Infinity/NaN。
- 定义 (Definition) 与运行态 (State) 分离；例如商品默认价和玩家当前售价不同，商品配置不被运行过程写回。配置可带 schemaVersion/contentVersion。
- 引用不存在、重复 ID、错误枚举/版本、无效时间/范围、条件/效果未注册、任务/对话图无效路径等视为验证失败；提示文件与字段。任务/事件需可达、有终态，循环必须显式受限。
- 资源引用使用已验证的逻辑 assetKey 和映射，不把临时路径当运行状态。可以为空/指向占位资产，不能指向假造的引擎 UUID。

## 2. 建议配置分区

```text
assets/resources/configs/
  manifest.json
  balance.json
  items.json
  categories.json
  suppliers.json
  equipment.json
  shop_levels.json
  npc_profiles.json
  schedules.json
  relationships.json
  dialogue.json
  quests.json
  events.json
  locations.json
  weather.json
  calendar.json
  # transport.json：到载具/公交任务时再创建
```

首任务不必创建这些实际资源文件。到对应功能时创建所需定义、fixture与验证器；manifest 只列已存在资源。可进一步按目录拆分文件，稳定ID不变。

manifest 示例：
```json
{
  "schemaVersion": 1,
  "contentVersion": "0.1.0",
  "collections": ["balance", "items", "categories", "suppliers"]
}
```

## 3. 商品与供应商

```json
{
  "id": "item_bottled_water",
  "name": "瓶装矿泉水",
  "categoryId": "category_drinks",
  "tags": ["drink", "daily", "student"],
  "unit": "瓶（550ml）",
  "basePurchasePriceCents": 110,
  "referenceRetailPriceCents": 150,
  "unlockShopLevel": 1,
  "requiredEquipmentIds": [],
  "supplierIds": ["supplier_market"],
  "shelfType": "general",
  "shelfLifeDays": null,
  "seasonTags": [],
  "festivalIds": [],
  "assetKey": "placeholder_item"
}
```

basePurchasePriceCents 是基础测试成本，采购实际价可由供应商报价和规则形成；实际售价进入 ShopState，不改定义。未来增加春联、冰棍时，只需增加配置与对应设备/季节需求规则，不能在系统代码中按 item ID 编写特例。

### V0.1 10 种基础商品（策划估算，非批发实测）

| ID | 名称 | 进价(分) | 参考售价(分) | 分类 |
|---|---|---:|---:|---|
| item_bottled_water | 瓶装矿泉水 | 110 | 150 | drinks |
| item_spicy_snack | 辣条 | 65 | 100 | snacks |
| item_instant_noodle | 袋装方便面 | 185 | 250 | food |
| item_potato_chips | 薯片 | 300 | 400 | snacks |
| item_biscuit | 饼干 | 210 | 300 | snacks |
| item_gel_pen | 中性笔 | 90 | 150 | stationery |
| item_exercise_book | 作业本 | 60 | 100 | stationery |
| item_boxed_milk | 盒装常温奶 | 210 | 300 | drinks |
| item_eraser | 橡皮 | 60 | 100 | stationery |
| item_chewing_gum | 口香糖 | 100 | 150 | snacks |

category ID 统一为 category_ 加表内分类值。V0.1 仅1个基础采购点，supplier_market；报价示例、最低数量、交付时长、库存/标签等放供应商定义中。初始可默认自提即到货；员工采购为耗时任务，提交采购订单后是否预约库存与收款时刻应明确定义，防止重复扣款/到货。首版建议下单扣款并记录 pending，交付一次到库存；若取消，按明确规则退款一次。

## 4. 店铺及营业运行态

- ShopDefinition：shopId、level、regionId、入口与收银/货架交互点、营业时间、货架与库存容量、允许的设备配置。
- ShopState：余额/钱包引用、当前级别、营业状态、实际售价字典、库存/货架、已解锁设备、员工任务、顾客/队列/订单、账本、最近结算日。
- InventoryRecord：itemId、location（storage/shelf 或稳定容器ID）、quantity、reservedQuantity、totalCostCents。0<=reserved<=quantity；移动库存/预留/出售/取消都需要保持数量和成本一致；按商品/容器正确分摊余数，测试覆盖。
- CustomerOrder：orderId、customerId、shopId、行（itemId、quantity、unitPriceCents，价格已锁定）、status（created/reserved/queued/serving/completed/cancelled）、paymentMethod、createdAt、deadline、serviceRemainingTicks、assignedCashierId。结算只能由 serving 到 completed，重复完成不得重复收入，取消释放预留。
- EmployeeTask：taskId、employeeId、shopId、type（cashier/purchase/rest/restock）、status、priority、startedAt、remainingTicks、必要payload（如采购订单ID）；每个员工同时仅一个占用任务。
- LedgerEntry：entryId、transactionId、gameTime、type（purchase/sale/wage/rent/utility/loss/adjustment）、cashDeltaCents、revenueCents、costOfGoodsSoldCents、operatingExpenseCents、references。不要把进货支出再计毛利成本造成双重扣减；补货是内部转移而非现金支出。日结算需保留 finalized day ID。
- PaymentMethod：cash / qr；系统自动计算，不做真实付款/找零手动输入。设备解锁和技能参数只影响可用方式/耗时。示例服务时间来自 balance 配置。

余额、总库存、账本只能由正式交易规则修改，不允许把金额直接写在 UI 事件回调。

## 5. NPC / 关系 / 日程

```json
{
  "id": "npc_employee",
  "name": "小周",
  "role": "employee",
  "traits": ["reserved", "responsible"],
  "homeLocationId": "loc_shop",
  "workLocationId": "loc_shop",
  "scheduleId": "schedule_employee",
  "preferredPaymentMethods": ["cash", "qr"],
  "shoppingTags": ["daily"],
  "portraitKey": "placeholder_npc",
  "dialogueId": "dialogue_employee_intro"
}
```

姓名和住宅位置为灰盒临时值，正式故事不应使用 loc_shop 作为住宅设定。运行态按ID保存逻辑 location、活动、日程覆盖、任务占用、必要记忆。普通顾客模板统一定义预算/购买标签/耐心/支付偏好，实际随机实例在存档或事件流水中记录必要状态。不要按居民年龄硬编码现金比例。

关系边为有向，可独立表示 A→B 和 B→A。示例：
```json
{
  "fromId": "npc_employee",
  "toId": "player",
  "dimensions": {"familiarity": 10, "trust": 20},
  "tags": ["employee_of"]
}
```

player 是保留ID，不强制属于NPC定义。另一个方向需独立数据。不同角色类型可选择支持的维度，V0.1 支持 familiarity/trust 并保留维度注册能力，后续可增加 respect/closeness 等。日程规则包括时间范围、目的地、activity、优先级、条件；冲突按确定顺序解决（员工工作任务等显式覆盖高于默认日程）。跨午夜时间段需明确定义，如拆为两段。

## 6. 任务、对话与事件引擎

采用统一条件表达式：all/any/not + 注册的原子条件，未知类型拒绝加载。效果通过受控白名单执行，不允许脚本代码、任意JS、任意文件/网络调用。

初期条件至少支持：time_range、region_is、npc_present、weather_is、flag_equals、quest_status、relationship_compare、inventory_at_least；必要时扩展 season_is、shop_level。比较符/时间与逻辑含义必须在代码及验证器明确，不存储代码字符串。

初期效果至少支持：set_flag、relationship_delta、start_quest、advance_quest、complete_quest、grant_item/grant_money（如任务奖励需要）、unlock_equipment。实际涉及资金/库存经经济用例。所有效果先验证，再一次性提交，失败不部分执行；choiceResolutionId 防重。

QuestDefinition 包含 id、title、description、prerequisite、steps（stable step IDs）、objective（领域事件或计数/条件）、reward、后续/失败策略。QuestState 包含 status（locked/available/active/completed/failed）、stepProgress、rewardClaimed、timestamps。教学目标应能恢复，避免一次错过导致永久阻塞。进度来源于经过验证的领域事件/查询，而非按钮点击本身。

DialogueDefinition 包含 id、startNodeId、nodes；每节点 id、speakerId、text、next/choices、条件和效果引用、终止标志；引用节点必须存在，分支必须能结束。对话文本只是数据，不执行任意脚本。

EventDefinition 示例（对应一个教学/随机遭遇；三个条件/效果名均为设计契约，必须实现后才启用）：
```json
{
  "id": "event_rain_rider_001",
  "name": "雨中的配送员",
  "trigger": {
    "type": "player_enter_region",
    "regionId": "scene_old_street",
    "probability": 0.25,
    "priority": 5,
    "cooldownDays": 1,
    "maxOccurrences": 1
  },
  "conditions": {
    "all": [
      {"type": "weather_is", "weatherIds": ["rain"]},
      {"type": "time_range", "startMinute": 660, "endMinute": 1200},
      {"type": "npc_present", "npcId": "npc_delivery_rider"}
    ]
  },
  "dialogueId": "dialogue_rain_rider",
  "choices": [
    {
      "id": "help",
      "text": "过去帮忙",
      "effects": [
        {"type": "relationship_delta", "fromId": "npc_delivery_rider", "toId": "player", "dimension": "trust", "delta": 10},
        {"type": "set_flag", "key": "helped_rider_in_rain", "value": true}
      ]
    },
    {
      "id": "leave",
      "text": "继续自己的事情",
      "effects": [
        {"type": "set_flag", "key": "rider_event_skipped", "value": true}
      ]
    }
  ]
}
```

事件定义可另增 exclusivityGroup、expiry、followup、参与者、必要的任务/状态。运行 EventState 保存 occurrenceId、eventId、status（eligible/in_progress/resolved/expired）、发生与结束时间、choices及去重记录、冷却抽样窗口。单次事件不因存读档或跨场景重复领奖。条件不满足不能触发，概率在合格区域进入/冷却窗口抽样，不每帧抽。教程可配置为 probability=1 并保证条件可达。不同选择后续可通过 flag_equals 或任务/关系条件开启其他事件，必须校验实际引用。

## 7. 地图、天气、交通

RegionDefinition：regionId（本项目早期直接以 scene_* 为 region ID）、显示名、资源 key、spawnPoints、通行/交互标签、出口及目标 region/spawnId。交互点拥有稳定 ID 与关联目标；场景资源引用映射由表现层维护。所有出口必须有合法目标与出生点。
WeatherDefinition：id（clear/rain，未来hot/snow等）、出现权重/季节、需求/日程/通行倍率条件、视觉key。WorldEnvironmentState：seasonId、weatherId、weatherUntil/forecastState。配置的需求规则匹配商品类别/标签/节日，禁止按商品名称判断。
后续 TransportDefinition：mode、速度倍率、容量、费用、通行标签、解锁条件；公交 routeId、stopIds、timetable、travelMinutes。初版不创建完整内容。

## 8. 存档结构

```json
{
  "schemaVersion": 1,
  "contentVersion": "0.1.0",
  "gameVersion": "0.1.0-dev",
  "state": {
    "clock": {"dayIndex": 0, "minuteOfDay": 480},
    "player": {"id": "player", "name": "", "regionId": "scene_shop"},
    "world": {"seasonId": "spring", "weatherId": "clear"},
    "flags": {},
    "shop": {},
    "npcs": {},
    "relationships": [],
    "quests": {},
    "events": {}
  },
  "rngState": {"algorithm": "to_be_selected_in_task", "state": null}
}
```

这是结构说明，不是可加载存档；shop/rng等空对象必须在对应实现任务定义必填字段。完整存档还需订单/在途任务、账本、价格、库存、历史交易ID、关系记忆、事件去重、任务奖励、玩家位置、外观等。同一 schemaVersion 的存档应经过完整结构校验；迁移有显式函数和回归测试。加载内容版本不匹配时，按照已验证兼容策略迁移/回退/提示，不静默丢失。让系统从业务快照重建画面，不序列化引擎场景节点。

## 9. 内容扩充流程

作者/AI新增内容 → 配置及资源映射 → 校验唯一ID和引用 → 运行配置/剧情冒烟测试 → 编辑器验证 → 试玩并新增回归用例 → 更新contentVersion。优先复用现有条件和效果；只有真正出现新的通用行为才改核心系统、补类型/验证/测试、记录ADR。将来可据此做内容编辑器，V0.1 不实施。
