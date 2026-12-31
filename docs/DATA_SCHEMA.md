## TASK-006B 配置/视图扩展（2026-12-19）

- `categories.json`：6条正式记录，一级 `category_food_and_drinks`、`category_education_and_office`；二级原四ID保留，字段 id/name/displayName/parentId/sortOrder。商品只引用二级；最多两级；父存在、无自环/循环、非负排序校验。
- 采购视图：lines(全部trims)/visibleLines(分类过滤)/cartLines(跨分类已选)/selectedCategoryId/selectedItemId/categories；控制器 purchaseDraft 为唯一数量源。
- 货架视图：items(全部)/visibleItems(可补货/已上架/库存不足/全部 + 两级分类组合)；stockStatus 使用货架可售量(quantity-reserved)统一可用性；容量已满独立。
- 自动补货计划/结果仅在 application 内存；不扩业务快照。配置/经济快照版本未变。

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
    "clock": {
      "time": {"dayIndex": 0, "minuteOfDay": 480},
      "accumulatedMilliseconds": 0
    },
    "player": {"id": "player", "name": "", "regionId": "scene_shop"},
    "world": {"seasonId": "spring", "weatherId": "clear"},
    "flags": {},
    "shop": {},
    "npcs": {},
    "relationships": [],
    "quests": {},
    "events": {}
  },
  "rngState": {"algorithm": "xorshift32-v1", "state": 2654435769}
}
```

这是结构说明，不是可加载存档；shop/rng等空对象必须在对应实现任务定义必填字段。完整存档还需订单/在途任务、账本、价格、库存、历史交易ID、关系记忆、事件去重、任务奖励、玩家位置、外观等。同一 schemaVersion 的存档应经过完整结构校验；迁移有显式函数和回归测试。加载内容版本不匹配时，按照已验证兼容策略迁移/回退/提示，不静默丢失。让系统从业务快照重建画面，不序列化引擎场景节点。

### 8.1 TASK-002 已实现的会话级基础快照（sessionFormatVersion 1）

`GameSession.getSnapshot()` 返回的 `SessionSnapshot` 是纯 JSON 数据，**不是完整游戏存档**；当前只包含时钟、毫秒余量、确定性随机状态和自描述配置。`gameVersion`、`contentVersion`、经营/人物等状态与完整存档迁移留到 TASK-012。

```json
{
  "sessionFormatVersion": 1,
  "config": {
    "calendar": {
      "minutesPerDay": 1440,
      "daysPerSeason": 28,
      "seasonsPerYear": 4,
      "seasonOrder": ["spring", "summer", "autumn", "winter"]
    },
    "timeSpeed": {"realMillisecondsPerGameMinute": 625}
  },
  "clock": {
    "time": {"dayIndex": 0, "minuteOfDay": 480},
    "accumulatedMilliseconds": 0
  },
  "random": {"algorithm": "xorshift32-v1", "state": 2654435769}
}
```

约定：

- `sessionFormatVersion` 目前只接受 `1`；未知版本明确拒绝（`UNSUPPORTED_SESSION_FORMAT_VERSION`），不猜测迁移。
- `dayIndex` 从 0 开始且为非负安全整数；`minuteOfDay` 为 `0..calendar.minutesPerDay-1` 的整数；默认日历为 1440 分/日、28 日/季、4 季/年（春、夏、秋、冬）。
- `accumulatedMilliseconds` 是小于 `timeSpeed.realMillisecondsPerGameMinute` 的非负安全整数；默认 625ms = 1 游戏分钟，不足一分钟的余量使用整数毫秒保存。
- `config` 随快照保存，恢复时按快照配置重建并校验，不依赖当前默认值；外部修改快照或查询结果不得影响会话内部状态。
- `random.algorithm` 固定为 `xorshift32-v1`，`state` 为 `1..4294967295` 的 32 位无符号整数；零状态、非法种子或未知算法明确拒绝。恢复不重新播种；查询/调试渲染不消耗随机序列。
- 暂停令牌、Cocos `Node`/`Component` 和平台对象**不进入快照**；恢复会话默认未暂停。后台挂起只存在于运行期，不产生离线经营收益。
- 当前恢复入口只做 v1 结构/范围校验并返回新 `GameSession`，不读写文件、平台存储或网络。

### 8.2 TASK-003 玩家逻辑位置快照（独立于 SessionSnapshot v1）

`PlayerLocationState.toSnapshot()` / `fromSnapshot()` 使用下面的纯 JSON 结构。它属于运行时玩家逻辑状态，**没有**并入 `SessionSnapshot` v1，因此旧 v1 会话快照结构、版本号与恢复入口均保持兼容不变；完整存档如何把会话与玩家位置组合、迁移留到 TASK-012。

```json
{
  "regionId": "scene_shop",
  "position": {"x": 480, "y": 90},
  "facing": "left"
}
```

约定：

- `regionId` 为非空稳定区域 ID；当前有效值来自 `DefaultRegions.ts` 的 `RegionRegistry`（`scene_shop`、`scene_old_street`、`scene_market`），场景资源名只通过注册表映射，不把 Cocos 节点名当业务 ID。
- `position` 为有限数值的 `{x, y}` 世界坐标（世界单位，原点地图左下）；不保存 Cocos `Node`/`Component`/Vec 对象。
- `facing` 仅允许 `up`、`down`、`left`、`right`；只有最近一次有效移动才更新朝向，被阻挡且无位移时不改朝向。
- `PlayerLocationState.fromSnapshot` 当前只校验对象形状、非空区域字符串、有限坐标和朝向枚举；它不单独证明区域存在或位置不落在障碍/边界外。运行时 `WorldNavigation` 通过已校验的 `RegionDefinition`、出生点和碰撞规则保持有效位置；完整存档恢复时的跨注册表语义校验应在 TASK-012 加入。
- 切换区域时 `WorldNavigation` 将位置更新为目标出生点并保留既有朝向；加载失败回滚到原区域与位置。逻辑位置快照可独立往返序列化，但当前不是自动存档/备份格式。

## 9. 内容扩充流程

作者/AI新增内容 → 配置及资源映射 → 校验唯一ID和引用 → 运行配置/剧情冒烟测试 → 编辑器验证 → 试玩并新增回归用例 → 更新contentVersion。优先复用现有条件和效果；只有真正出现新的通用行为才改核心系统、补类型/验证/测试、记录ADR。将来可据此做内容编辑器，V0.1 不实施。

## 10. TASK-004 已实现的配置文件契约

实际文件位于 `assets/resources/configs/`，全部 UTF-8 JSON 并由 Cocos 导入（相邻 `.meta` 由 Editor 生成）。`manifest.json` 是唯一入口：

```json
{"schemaVersion": 1, "contentVersion": "0.1.0", "collections": ["balance", "categories", "items", "suppliers", "equipment", "shop_levels", "shops", "locations"]}
```

- 只支持 `schemaVersion:1`；`contentVersion` 为语义版本；collections 不得重复/未知/缺失必要项。除 manifest 外每个集合文件是 `{ "schemaVersion": 1, "<collectionName>": ... }` 包装，集合名与实际键一致：balance→`balance` 对象；categories/items/suppliers/equipment/shops/locations→数组；shop_levels→`shop_levels` 数组。TASK-005 正式新增 `shops` 集合（见第11节），必要集合由 TASK-004 的7项扩为8项。
- **balance.balance**：`initialTime{dayIndex,minuteOfDay}`、`calendar{minutesPerDay,daysPerSeason,seasonsPerYear,seasonOrder}`、`realMillisecondsPerGameMinute`、`initialFundsCents`、`moveSpeedUnitsPerSecond`、`tileSize`、`collisionHalfWidth`、`collisionHalfHeight`、`initialRegionId`、`initialSpawnId`、`initialRandomSeed`。正式值：第1天08:00、625ms/分钟、300000分、128单位/秒、32、14、10、`scene_shop`/`shop_start`、`2654435769`。所有新会话参数由这里显式提供，不在 GameSession/WorldNavigation 保留独立默认值。
- **categories**：`{id,name}`；正式 `category_drinks`饮料、`category_snacks`零食、`category_food`食品、`category_stationery`文具。
- **items**：`ItemDefinition` 字段：id/name/categoryId/tags/unit/basePurchasePriceCents/referenceRetailPriceCents/unlockShopLevel/requiredEquipmentIds/supplierIds/shelfType/shelfLifeDays/seasonTags/festivalIds/可选 assetKey。ID/金额/数量/枚举校验；金额为非负安全整数分；`shelfLifeDays` 为 null 或正整数；seasonTags 只允许 spring/summer/autumn/winter；引用必须存在。正式 10 商品 ID 与 DATA_SCHEMA 第3节表一致（瓶装矿泉水110/150、辣条65/100、袋装方便面185/250、薯片300/400、饼干210/300、中性笔90/150、作业本60/100、盒装常温奶210/300、橡皮60/100、口香糖100/150）；定义是静态配置，不是库存/实际零售价。
- **suppliers**：`{id,name,regionId,interactionPointId,itemIds}`。正式 `supplier_market` 农贸市场批发商，regionId=`scene_market`、interactionPointId=`supplier_market`（该区域 type 必须 supplier）、itemIds 十种且与商品 supplierIds 双向一致。供应商与地图交互对象是不同类型，可有同名稳定 ID，但引用语义分开。
- **equipment**：`{id,name,description}`；正式 `equipment_basic_checkout` 基础收银台、`equipment_qr_payment` 扫码支付设备（仅静态定义，无购买/升级/支付逻辑）。
- **shop_levels**：`{level,name}`；正式 level1 街边小卖部、level2 社区杂货店；校验允许 1..8 的扩展数据能力。
- **locations**：完整迁移 TASK-003 三张地图；每项含 id/displayName/sceneName/gridWidth/gridHeight/obstacles/spawns/exits/interactions。障碍 `{id,x,y,width,height,kind,可选 displayName}`；出生点 `{id,position}`；出口 `{id,position,interactionRadius,displayName,targetRegionId,targetSpawnId}`；交互 `{id,type,position,interactionRadius,displayName}`。tileSize 与 collision 由 balance 注入，避免重复配置漂移；原有 RegionRegistry 继续校验唯一 ID/场景名、边界、出生点不在障碍/界外、出口目标/出生点引用。地图坐标原点左下，tile=32、碰撞半宽14/半高10；三图布局与 TASK-003 第3节一致。
- **校验与错误**：`ConfigIssue {collection, recordId?, fieldPath, code, message}`；错误聚合为 `ConfigValidationError.issues`，覆盖 schemaVersion/contentVersion、集合重复/未知/缺失、重复 ID、非法金额/数量、坏类别/供应商/设备/等级/区域/交互点引用、地图出口/出生点与供应商引用不一致。任何错误阻止构建注册表，不静默修正或跳过记录。注册表查询结果深冻结；查询不修改内部状态。
- **扩展实验（仅测试 fixture 深拷贝）**：新增 `item_pencil`（类别文具、供应商农贸市场、进价50/参考售价100）后验证通过、查询成功、商品数10→11；修改 `shelf_snacks` x 140→160 与交互点 `shop_shelf_snacks` 到(250,300)后，碰撞/交互检测使用新位置而通用算法不改。正式数据保持十种与已验收地图布局。
- **内容校验命令**：`npm.cmd run validate:content` 通过 Vitest 入口读取真实 `assets/resources/configs/*.json` 并校验，成功退出0、错误退出非0；`npm.cmd run typecheck:core` 与 `npm.cmd run test:core` 为独立检查。

## 11. TASK-005 门店配置与经营快照契约

### 11.1 shops.json（静态配置，schemaVersion 1）

`{ "schemaVersion": 1, "shops": [ShopDefinition...] }`；每店字段：

| 字段 | 含义/约束 |
|---|---|
| id/name | 稳定门店ID/非空显示名；ID 唯一 |
| regionId | 必须存在于 locations 注册区域 |
| level | 1..8 且必须在 shop_levels 注册 |
| initialEquipmentIds | 唯一设备ID数组，全部在 equipment 注册 |
| warehouseContainerId | 独立仓库容器稳定ID，不与货架ID重合 |
| shelfContainerIds | 非空唯一货架ID数组；每个必须是该门店 regionId 中 type=shelf 的稳定交互点ID，不按显示名 |
| warehouseCapacity/shelfCapacity | 仓库/单个货架按件数容量，正安全整数 |
| retailPriceMinCents/retailPriceMaxCents | 实际零售价允许边界，正安全整数分，min≤max；所有商品参考售价须在范围内 |

正式 `shop_main`：名称小城杂货店、scene_shop、level1、equipment_basic_checkout、warehouse_main、shop_shelf_snacks/daily/stationery、容量200/40、价格1..1000000分。初始资金不在 shops 重复，唯一来自 `balance.initialFundsCents`（300000分）；门店等级/初始设备为经营状态起点（可独立快照），实际库存/售价/现金等运行状态不进静态配置。配置引用错误分别报 UNKNOWN_SHOP_LEVEL_REFERENCE/UNKNOWN_EQUIPMENT_REFERENCE/UNKNOWN_REGION_REFERENCE/UNKNOWN_INTERACTION_REFERENCE/INVALID_INTERACTION_TYPE/DUPLICATE_CONTAINER_ID/INVALID_CAPACITY/INVALID_RETAIL_PRICE_BOUNDS 等。

### 11.2 经营状态模型（纯 TS，独立于静态配置）

- `MoneyCents=number`：所有金额整数分；钱包/售价/成本非负；NaN/Infinity/小数/超安全整数拒绝，乘加用 BigInt 中间值检查溢出。负数只允许账本 cashDelta。展示层才格式化为 ¥ 字符串。
- `InventoryRecord { itemId, containerId, quantity, reservedQuantity, totalCostCents }`；`InventoryContainer { containerId, kind:'warehouse'|'shelf', capacity, records }`。可用量=quantity−reservedQuantity；quantity/reserved/totalCost 非负安全整数，reserved≤quantity，容器总件数≤容量。仓库与货架分离；采购只入仓库；转移只仓库↔货架且不动预留；销售只从货架扣减。
- **实际库存成本**：每个容器每商品保存总进货成本；采购按配置进价×数量累加；多次不同进价移动加权平均；转移/销售按 `floor(totalCostCents × takeQuantity / quantity)` 分摊整分，取尽结转全部剩余成本，余分保留在剩余库存，最后一件后成本0。不使用配置进价替代实际库存成本，不实现批次/FIFO/保质期。
- **SaleOrder**：`{orderId,shopId,customerId,lines:[{itemId,containerId,quantity,unitPriceCents}],status}`；状态 reserved/serving/completed/cancelled。行数量正安全整数、unitPrice 为正安全整数分（预留时锁定的门店实际售价）、containerId 必须本店货架；同订单同 itemId+containerId 重复行拒绝。reserved 只增预留/锁价，不增收入/不扣实际库存；serving 才可 checkout；completed/cancelled 不再结算；取消 reserved/serving 释放全部预留。
- **Wallet**：仅 `balanceCents` 非负安全整数；credit/debit 检查溢出/余额。**LedgerEntry**：`entryId,transactionId,shopId,gameTime{dayIndex,minuteOfDay},type:'purchase'|'sale',cashDeltaCents,revenueCents,costOfGoodsSoldCents,operatingExpenseCents`。采购 cashDelta=−totalCost，revenue/cogs/opex=0；销售 cashDelta=revenue=Σ锁定unitPrice×qty，cogs=Σ实际售出成本，opex=0。销售成本是费用/毛利抵减，不是第二笔钱包现金流出；转移/改价/预留/取消无账本。`operatingExpenseCents` 目前恒0，工资租金水电等后续接入。
- **幂等记录**（快照 transactions）：purchase `{transactionId:"purchase:<purchaseId>",type,fingerprint,totalCostCents}`；sale `{transactionId:"sale:<orderId>",type,fingerprint,orderId,revenueCents,costOfGoodsSoldCents}`；transfer `{transactionId:"transfer:<transferId>",type,fingerprint,itemId,fromContainerId,toContainerId,quantity,costCents}`。fingerprint 是规范参数 JSON 字符串（采购行按 itemId 排序归一）；相同ID同指纹返回原稳定结果，不同参数抛 IDEMPOTENCY_CONFLICT。命令结果含 `idempotent:boolean`。
- **经营命令结果**：PurchaseStockResult `{transactionId,totalCostCents,idempotent}`；TransferStockResult `{transactionId,itemId,fromContainerId,toContainerId,quantity,costCents,idempotent}`；SetRetailPriceResult `{shopId,itemId,previousPriceCents,priceCents}`；ReserveSaleOrderResult `{orderId,status:"reserved",totalCents}`；BeginServingOrderResult `{orderId,status:"serving",idempotent}`；CancelSaleOrderResult `{orderId,status:"cancelled",idempotent}`；CheckoutOrderResult `{transactionId,orderId,revenueCents,costOfGoodsSoldCents,idempotent}`。业务失败 `EconomyError.code` 例如 INVALID_MONEY/MONEY_OVERFLOW/INSUFFICIENT_FUNDS/CAPACITY_EXCEEDED/UNKNOWN_ITEM/UNKNOWN_SUPPLIER/ITEM_NOT_SUPPLIED/ITEM_LOCKED_BY_SHOP_LEVEL/EQUIPMENT_REQUIRED/INSUFFICIENT_AVAILABLE_STOCK/INVALID_RETAIL_PRICE/DUPLICATE_ORDER_LINE/ORDER_NOT_SERVING/ORDER_CANCELLED/IDEMPOTENCY_CONFLICT 等，失败不改任何状态。
- **日经营汇总**：`DailyOperatingSummary {shopId,dayIndex,purchaseSpendingCents,salesRevenueCents,costOfGoodsSoldCents,grossProfitCents,netCashChangeCents,remainingInventoryValueCents}`。按账本 gameTime.dayIndex 查当日采购支出（采购cashDelta绝对值）、销售额、销售成本、毛利润=销售额−销售成本、现金净变化=Σ账本cashDelta=销售收款−采购支出；剩余库存价值为查询时点仓库+货架全部总成本（非历史回溯）。毛利润不称最终净利润。

### 11.3 EconomySnapshot v1（独立经营状态，不含 Cocos/平台）

```text
{
  schemaVersion: 1,
  shopId, shopLevel, equipmentIds: string[],
  walletBalanceCents,
  retailPrices: [{ itemId, priceCents }],
  containers: [{ containerId, kind: "warehouse"|"shelf", records: [InventoryRecord...] }],
  orders: [SaleOrder...],
  ledger: [LedgerEntry...],
  transactions: [Purchase/Sale/TransferTransactionRecord...]
}
```

- 导出纯 JSON 副本，包含全部实际零售价（按配置商品顺序）、仓库与每个货架的记录/实际成本/预留、所有订单含已完成/取消、账本、幂等交易记录、门店等级/设备。零数量记录不导出；恢复时实际零售价必须完整覆盖当前配置全部商品且无重复/未知商品，缺失或越界均拒绝，不静默补默认值。
- 恢复 `ShopEconomy.restore(raw, config)` 全量校验，错误统一 `INVALID_ECONOMY_SNAPSHOT`（message 指明原因）：对象/schemaVersion=1/合法门店、等级/设备/商品引用；钱包非负安全整数；实际价唯一、商品存在、正安全整数且在门店边界；容器集合完整且无重复、kind正确、记录containerId正确、数量/成本/预留合法、零库存无预留/成本、容器总件数≤容量；订单唯一、shopId匹配、状态合法、行非空/不重复/引用合法、数量与锁价合法；所有 reserved/serving 订单行按货架+商品合计的预留量必须逐项等于库存 reservedQuantity（包括0）；账本entryId/transactionId唯一、shopId/time合法、type合法、字段关系（采购cashDelta≤0且收入/成本/费用0；销售cashDelta=revenue、opex0）；钱包余额必须等于 balance.initialFundsCents + Σ账本cashDelta；交易幂等记录唯一/类型字段合法/商品容器存在；每笔采购/销售账本必须有匹配幂等记录且金额一致，每条采购/销售记录必须有账本；每个 completed 订单必须有对应 sale交易，sales交易必须有completed订单。
- 恢复后 completed 交易重放仍幂等不再次结算，serving/reserved可继续；独立 v1 与 `SessionSnapshot v1` 互不嵌套/不破坏旧格式，未写本地/微信文件；TASK-012 统一完整存档。
## 当前正式契约与长期规划契约的边界（2026-12-18）

- **当前生效（IMPLEMENTED）**：正式 `balance.json` 的 `initialFundsCents=100000`（1000元 TUNING）、`moveSpeedUnitsPerSecond=192`（TUNING）；其余时钟/地图/碰撞/随机种子保持。经营快照独立 v1 结构不变，仍按实际 balance 校验钱包；不升版本、不增字段。库存视觉状态、采购/补货/定价草稿、滑条比例、预计毛利与首次销售标记均为运行时 UI 派生/会话状态，不持久化，不属存档契约。
- **长期规划（PROPOSED/TUNING，本阶段 DEFERRED）**：未来统一资金用途分类账本、动态市场需求/事件/时间轴、天气四季、保质期与损耗、经营费用、生活属性/服饰、NPC/关系/剧情等示例 JSON/类型仅在 docs/design/ 讨论中，不能作为当前已支持配置/存档/校验依据。未来实施需先补正式 Schema/校验/迁移测试。完整存档仍 TASK-012。
## TASK-007A 顾客配置与独立快照 v1（进行中）

- 正式配置新增 manifest 集合 `customer_archetypes` 与 `customer_spawn_rules`。`customer_archetypes.json`：schemaVersion=1、archetypes[]，每项 id/displayName/spawnWeight、budgetMin/MaxCents、preferredCategoryWeights(category ID→正整数权重，不要求合计100)、purchaseQuantityMin/Max、priceToleranceMin/MaxBps、browsingMinutesMin/Max、patienceMinutesMin/Max；校验唯一ID、正值/范围/下限≤上限、类别引用存在、至少一原型。`customer_spawn_rules.json`：schemaVersion=1、shopId、checkIntervalMinutes、spawnProbabilityBps(0..10000)、maxActiveCustomers、visitStart/EndMinuteOfDay(0..1439/1440)、maxSpawnPerCheck；校验门店引用。初始四原型/间隔15/70%/6人/08:00–20:00/每次1为 TUNING。未新增商品、经济或存档字段；用户原商品/经济快照契约不变。
- `CustomerSnapshot` 为独立纯JSON、schemaVersion=1：shopId、lastProcessedMinute（绝对游戏分钟=dayIndex*1440+minuteOfDay）、nextCustomerSequence、active 顾客记录数组（id/archetypeId/shopId/arrivedAtMinute/status/statusSinceMinute/browseUntilMinute/patienceDeadlineMinute/budgetCents/priceToleranceBps/leavingUntilMinute/intent/plan/leaveReason）、lastLeaveReason。状态仅 entering/browsing/ready_to_order/leaving；离开原因结构化枚举。活跃仅保留未移除记录；随机状态不属于顾客快照，仍由 SessionSnapshot.random 负责；无本地存储/正式存档UI。恢复校验当前为阶段实现，待补强计划商品/容器引用与完整枚举检查。
- 购买计划不是 SaleOrder：lines[{itemId,containerId,quantity,quotedUnitPriceCents}]、estimatedTotalCents；不预留、不锁价、不写经济快照。

## TASK-008D 顾客咨询 v2、会话行为联动与 TUNING（2026-12-20）

- `customer_spawn_rules.json` 新增 TUNING 字段 `consultationPatienceMinutes=12`、`consultationAnswerBonusMinutes=6`。旧内容文件缺省时由 ConfigValidator/Registry 回退默认值 12/6；显式值必须为安全整数，耐心 1..60、回答加成 0..60，否则 `ConfigValidationError`。configFingerprint 已覆盖这两个字段。
- `CustomerConsultationRequest` v2：`requestId, customerId, itemId, kind(availability|price|location), questionText, askedAtMinute, status(pending|answered|expired), answerText, answeredBy, answeredAtMinute, expiresAtMinute, closedAtMinute`。`expiresAtMinute = askedAtMinute + consultationPatienceMinutes`；pending 时 `closedAtMinute=null`，answered 时等于 answeredAtMinute，expired 时等于到期分钟/顾客离店被发现分钟。
- `CustomerConsultationSnapshot` **schemaVersion=2**：`{lastProcessedMinute,nextRequestSequence,requests[]}`。恢复严格校验：v1 拒绝；requests≤200；ID 为规范 `consult_0001` 连续序号且 `nextRequestSequence=maxSeq+1`；每名顾客最多一条且生成时在店可咨询（`browsing|walking_to_shelf|selecting`）；expires=askedAt+1..+60；pending 不可有回答字段且 expires>lastProcessed；answered 字段齐全且 answeredAt<expires；expired 无回答字段、closedAt≤expires；未知商品/kind 拒绝；失败不污染当前。`getPending/getPendingCount/answerOldest` 只使用当前有效 pending；`getRequests()` 返回有界历史；`getRequestStats()` 返回 total/pending/answered/expired。
- 行为联动：回答成功必须是 live pending，且 `askedAt <= answerMinute <= service.lastMinute < expiresAt`；随后 `CustomerStoreSimulation.applyConsultationHelp(customerId, atMinute, consultationAnswerBonusMinutes)`：browsing 顾客 `browseUntilMinute += bonus`（上界 arrivedAt+browsingMinutesMax+60）；已选购/候队状态 `patienceDeadlineMinute += bonus`（上界 statusSince+patienceMinutesMax+60）。不改价格/需求/预算/订单。`CustomerStoreSimulation.restoreSnapshot` 的时长上界相应允许 +60；原有 v2 快照版本不升。
- UI 行为：地图只显示 `咨询 N`（N 为当前有效 pending，0隐藏）；展开最多列 3 条。玩家仅在杂货店所在区域显示并可回应；员工仅在岗且任务为 `consultation` 时 `answerOldest`；两者共用同一服务入口，同一请求不会重复回应。
- 货架 D07：`restockable` 仅在 `warehouse>0 && remainingCapacity>0` 时成立；满货架且仓库有货时显示“当前货架已满（used/cap），仓库仍有 N 件待上架”，不再列入可补货（data 的 `isFull/usedQuantity/remainingCapacity` 保持不变）。D08 价格对照为独立模拟测试，不新增配置字段、不改规则。
- 这些字段与快照由 TASK-012A 统一保存；v2 咨询快照是当前唯一可恢复版本。

## TASK-012A 最小统一存档契约（2026-12-20）

`application/save/GameSaveSnapshot.ts` 外层（纯 JSON，无 Cocos 节点/监听/函数）：

```text
{
  schemaVersion: 1,
  saveId: string,
  contentVersion: string,
  configFingerprint: "fnv1a64:<16hex>",
  savedAt: "YYYY-MM-DDTHH:mm:ss(.sss)Z",   // 仅现实时间展示；不参与游戏逻辑
  session: SessionSnapshot,
  navigation: PlayerLocationSnapshot,
  economy: EconomySnapshot,
  customerSimulation: StoreCustomerSnapshot,
  checkout: CheckoutServiceSnapshot,
  employee: EmployeeSnapshot,
  finance: OperatingFinanceSnapshot,
  consultation: CustomerConsultationSnapshot,   // v2
  uiSequences?: { purchaseRequestSequence, autoRestockSequence, transferSequence, trialOrderSequence }
}
```

- **各 section 权威来源**：session 为 GameSession 时钟/配置/RNG；navigation 为区域/逻辑坐标/朝向；economy 已含钱包、库存/实际成本/预留、实际售价、订单、账本、幂等交易、等级/设备（不再建第二份等级/设备权威）；customerSimulation 活跃顾客/状态机/计划/队列/关联订单；checkout 为 occupied/occupiedBy/active/completedCount/lastResult/firstSale/currentMinute；employee 为任务/在岗移动/工作进度/在途收银/nextRestockSequence；finance 为账单/已付；consultation 为 v2 请求/序号/已见顾客；uiSequences 为 ShopUiController 发出的 4 个 ID 最后序号（0 表示未发出；缺省或与已有 UI ID 不符会拒绝，避免恢复后重新发出同 ID）。
- **不保存**：Cocos Node/Component/事件、暂停令牌、弹窗阶段/筛选/标签页、采购/补货/价格草稿、数字编辑器、滑条比例、最近回执、反馈文案、自动补货策略、临时输入等；恢复后均为干净新 UI 状态。`saveId` 默认由 `savedAt` 生成。
- **统一校验**：`validateGameSaveSnapshot(raw, config)` 返回纯 JSON 副本；根字段不得未知/缺失；校验 schemaVersion=1（旧 Alpha `state/rngState/gameVersion` 等明确拒绝 `UNSUPPORTED_SAVE_SCHEMA_VERSION`）、contentVersion、configFingerprint、savedAt 格式、uiSequences、每个 section 严格往返（不得归一化/丢未知数据）；并检查时间对齐（全部服务分钟=session 当前分钟）、顾客/队列/预留/`serving` 订单↔active checkout、员工在岗/操作员、completedCount/firstSale/lastResult↔销售账本、财务已付/未付↔费用交易/账本、UI 序号↔已有 UI ID、员工补货序号↔现有交易、导航区域存在/边界/障碍。错误码：`INVALID_SAVE_ROOT / UNSUPPORTED_SAVE_SCHEMA_VERSION / SAVE_CONTENT_VERSION_MISMATCH / SAVE_CONFIG_FINGERPRINT_MISMATCH / INVALID_SAVE_TIMESTAMP / INVALID_UI_SEQUENCES / INVALID_SAVE_SECTION / SAVE_CROSS_DOMAIN_INCONSISTENT / SAVE_RESTORE_INVARIANT_FAILED`；`GameSaveValidationError {code,path,detail}`。
- **configFingerprint**：`fnv1a64:` + 16 位 hex，纯 TS/BigInt/UTF-8 规范化 JSON；覆盖 manifest/balance/categories/items/suppliers/equipment/shop_levels/shops/regions/customer archetypes/spawn rules/routes/checkout/employees/finance/growth 及 registry 其余零参 getter。无迁移：内容/指纹/版本不符直接拒绝，不静默补默认。
- **存储**：`SaveStoragePort {read,write,remove}`；`CocosSaveStorage` 是唯一 import `sys.localStorage` 的适配器；默认 key `town_shop.save.main.v1`（正式位）与 `town_shop.save.backup.v1`（上一份有效备份）。`SaveSlotStore.save` 顺序：校验新快照 → 读验旧 main → 仅当旧 main 有效才写 backup → 写 main；备份写失败中止且不动 main；main 写失败尝试回滚旧 main 并报 `SAVE_WRITE_FAILED`，回滚也失败时旧备份仍可读。`load/tryLoad` 优先 main，main 无效回退 backup；两者都无效 `load` 抛 `SaveSlotError`（含 main/backup 错误）；`inspect` 不抛异常。无云/账号/跨设备。
- **恢复**：`GameRuntime.restoreFromSave(raw, config)` 先全部校验并构建**新** runtime（使用 `SaveCompatibleCustomerStoreSimulation` 适配基础顾客恢复的 leaving/排队缺口），再把各 section export 与原快照比对并断言 pauseCount=0；全部成功才替换 current；失败不部分恢复、不影响旧 current。`CheckoutService.restoreSnapshot`/`EmployeeAutomation.restoreSnapshot(raw, false)` 保留在途员工服务，结算只发生一次；`nextRestockSequence` 保留。恢复后按导航 regionId 载入场景并从业务快照重建表现；不补算离线时间；会话恢复默认未暂停，旧输入/草稿/暂停令牌不保留。
- **保存时机（FINAL-03 现行口径）**：只在统一分钟推进后的安全点捕获（Bootstrap update 已按 session→customerSimulation→consultation→employeeAutomation→checkoutService→operatingFinance 推进）。默认周期 **60 游戏分钟**（初版 5 分钟已废弃）；`ShopView` 经营操作成功（采购/补货/改价/收银完成/店铺升级成功等）、`initializeScene` 场景切换/初始化完成后、关闭经营弹窗后、切后台/`beforeunload` 前请求保存；请求以 1.8s 墙钟冷却合并（`autoSaveRequested` 队列），由 `update`（含暂停分支）统一 `flushAutoSave`。自动保存不得捕获：存档菜单打开、场景切换中、玩家在途收银（`operator=player & active!=null`）、未结束试营业 `pendingOrderId`；员工在途收银可保存；玩家在台空闲（active=null，含升级成功场景）允许自动保存并在恢复后保持 `occupiedBy=player`，手动保存仍按原规则在玩家在台时阻止并提示。开始新游戏确认后、初始化完成后写初始存档；已有有效存档的新游戏需二次确认覆盖（旧有效档进备份）。新游戏使用新 runtime，不继承旧状态。
- **FINAL-06 回归 fixture**：`tests/fixtures/save/v02-alpha-save.json`（`saveId=v02-alpha-save-fixture-001`、固定 `savedAt=2026-12-20T12:34:56.789Z`、无私人数据）为合法的 V0.2 Alpha schema v1 旧档：包含采购/上架/1笔已完成销售/1笔员工 serving 在途/2活跃顾客/3条过期咨询/工资房租账本；配套 `V02AlphaSaveFixture.test.ts` 验证严格校验与完整恢复。未来做迁移时以它为旧档基线；当前无迁移，`configFingerprint`/contentVersion 变更会拒绝并提醒更新 fixture。
- **错误展示**：开始菜单/存档菜单显示中文错误标签 + 稳定 code（如“主存档损坏：存档不是合法 JSON（SAVE_JSON_INVALID）”“主存档损坏：存档版本不兼容（UNSUPPORTED_SAVE_SCHEMA_VERSION）”）；主档坏但备份有效时按钮变“读取备份继续”，恢复后提示“主存档损坏，已读取上一份有效备份并恢复。”。
- **未持久化/后续**：无版本迁移函数（后续 schema 变化需显式迁移）；无压缩/加密/云/多档；微信 `sys.localStorage` 未在真机重测；`SaveCompatibleCustomerStoreSimulation` 是保存域适配，后续基础核心 owner 可把两处恢复缺口并入。

## TASK-008E / TASK-009C 统一存档 schema v2、v1 加法升级与事件内容契约（2026-12-23）

> 本节为**增补**：以上 TASK-012A 的 v1 历史契约、字段语义与既有 section 校验保持不变；自 2026-12-23 起统一存档为 **schemaVersion 2**（加法升级），v1（V0.2 Alpha）仍可读并在内存中升级。**2026-12-24 起当前版本为 schemaVersion 3（由本文件末节接替；本节保留为 2026-12-23 历史口径，除存档版本/迁移链外语义仍适用）。**事件系统契约（共享给 Event Studio 与运行时）首次正式化。完整设计语义/限制见 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md)；任务记录见 [TASK-008E](tasks/TASK-008E.md)、[TASK-009C](tasks/TASK-009C.md)。

### A. 统一存档 `GameSaveSnapshot` schemaVersion 2

根结构（纯 JSON；精确键校验，`ROOT_REQUIRED_KEYS` + 可选 `uiSequences`）：

```json
{
  "schemaVersion": 2,
  "saveId": "save-2026-12-23T12:00:00.000Z",
  "contentVersion": "0.1.0",
  "configFingerprint": "fnv1a64:<16hex>",
  "savedAt": "2026-12-23T12:00:00.000Z",
  "session": { "sessionFormatVersion": 1, "config": {}, "clock": {}, "random": {} },
  "navigation": { "regionId": "scene_shop", "position": { "x": 480, "y": 90 }, "facing": "down" },
  "economy": { "schemaVersion": 1 },
  "customerSimulation": { "schemaVersion": 2 },
  "checkout": { "schemaVersion": 1 },
  "employee": { "schemaVersion": 1 },
  "finance": { "schemaVersion": 1 },
  "consultation": { "schemaVersion": 2 },
  "uiSequences": { "purchaseRequestSequence": 0, "autoRestockSequence": 0, "transferSequence": 0, "trialOrderSequence": 0 },
  "worldEvents": {
    "schemaVersion": 1,
    "lastProcessedMinute": 480,
    "eventSequence": 0,
    "activeEvents": [],
    "firedOccurrences": [],
    "cooldowns": [],
    "history": []
  }
}
```

- 上例只示意根结构；`session/economy/customerSimulation/checkout/employee/finance/consultation` 字段以本文既有章节为准，**本次未改**其结构与版本；`worldEvents` 为 v2 新增**必填** section。
- **不保存**（保持 TASK-012A/008E 语义）：Cocos Node/Component/事件、暂停令牌、弹窗阶段/筛选/页签、采购/补货/价格草稿、数字编辑器、滑条比例、最近回执、反馈文案、自动补货策略、临时输入等；`worldEvents` 也不含 RNG/事件定义/闭包。
- **`worldEvents`（`WorldEventRuntimeSnapshot`，schemaVersion 1）字段与校验**：

| 字段 | 类型 | 约束/语义 |
|---|---|---|
| `schemaVersion` | 整数 | 固定 `1` |
| `lastProcessedMinute` | 非负安全整数 | 已处理到的绝对游戏分钟；统一存档要求 **等于 `session` 当前绝对分钟**（`dayIndex*1440+minuteOfDay`） |
| `eventSequence` | 非负安全整数 | 已开始事件实例累计序号；`instanceId = world_event_<序号，至少 6 位>` |
| `activeEvents[]` | 数组 ≤200 | `{instanceId,eventId,startedAtMinute,endsAtMinute,triggerKey}` 精确键；`startedAtMinute ≤ lastProcessedMinute < endsAtMinute`；同 instanceId/同 eventId 不得重复活动；`eventId` 匹配 `^[a-z][a-z0-9_]{2,63}$`；`instanceId` 序号 1..eventSequence；`triggerKey` 非空单行 ≤180 字符 |
| `firedOccurrences[]` | 字符串数组 ≤400 | 去重；形如 `<eventId>::sched:<yearCycle>:<season>:<start>-<end>` 或 `<eventId>::random:<minute>` |
| `cooldowns[]` | 数组 ≤200 | `{eventId,untilMinute}` 精确键；eventId 唯一；`untilMinute > lastProcessedMinute`（过期条目应已清理，否则 `INVALID_WORLD_EVENTS_TIME`） |
| `history[]` | 数组 ≤100 | `{instanceId,eventId,startedAtMinute,endsAtMinute,endedAtMinute,triggerKey,outcome}` 精确键；`outcome ∈ {"completed","expired"}`（运行时当前只写 `"completed"`）；`endsAtMinute > startedAtMinute`；`endedAtMinute ≥ endsAtMinute` 且 `≤ lastProcessedMinute`；按 `endedAtMinute` 非降序；instanceId 与 active/history 全局不重复；序号 ≤ `eventSequence` |
| 未知字段/缺失字段 | — | 拒绝（`INVALID_WORLD_EVENTS_SNAPSHOT`）；时间/序号不自洽分别为 `INVALID_WORLD_EVENTS_TIME` / `INVALID_WORLD_EVENTS_SEQUENCE` |

- `worldEvents` 快照**不要求 eventId 仍在当前事件包中**：被删除/修改的事件记录保留，效果/HUD 忽略，不使旧档失效；`eventSequence`/`instanceId` 保持连续。事件定义、RNG 状态（在 `session.random`）、种子均不在本 section。
- 统一存档错误码沿用既有 `INVALID_SAVE_ROOT / UNSUPPORTED_SAVE_SCHEMA_VERSION / SAVE_CONTENT_VERSION_MISMATCH / SAVE_CONFIG_FINGERPRINT_MISMATCH / INVALID_SAVE_TIMESTAMP / INVALID_UI_SEQUENCES / INVALID_SAVE_SECTION / SAVE_CROSS_DOMAIN_INCONSISTENT / SAVE_RESTORE_INVARIANT_FAILED`，新增 `worldEvents` 校验码（由事件快照校验器抛出/包裹：`INVALID_WORLD_EVENTS_SNAPSHOT / INVALID_WORLD_EVENTS_TIME / INVALID_WORLD_EVENTS_SEQUENCE`）。
- 跨域新增：`worldEvents.lastProcessedMinute === session 当前绝对分钟`；恢复时 `restoreFromSave` 用同一事件包重建 `WorldEventRuntime` 并逐 section canonical round-trip 校验通过后才替换 `current`。
- **`savedAt`** 仍是展示用 UTC ISO-8601，不参与游戏逻辑；`saveId` 非空 ≤200 字符。
- **未改**：`configFingerprint` 覆盖范围仍为 `configs/*` 注册表与 `manifest`（`getManifest…getGrowthRules` 等）；`assets/resources/events/world_events.json` **不进** `configFingerprint`，也不在 `configs/manifest.json` 的 `collections` 中（它由 `resources.load("events/world_events", JsonAsset)` 单独读取）。

### B. v1（V0.2 Alpha）→ v2 加法升级与保护 fixture

- **原始 `tests/fixtures/save/v02-alpha-save.json` 保持 v1，不修改**（`schemaVersion:1`、`saveId:"v02-alpha-save-fixture-001"`、`savedAt:"2026-12-20T12:34:56.789Z"`、无 `worldEvents`）。`V02AlphaSaveFixture.test.ts` 断言原始文件 `schemaVersion===1`；`validateGameSaveSnapshot` 返回 `schemaVersion===2`、`worldEvents.lastProcessedMinute===579`（`session.clock.time={dayIndex:0,minuteOfDay:579}`）、空活动/历史/冷却/occurrence，且其余 section（钱包 87000、在途员工收银、订单/账本/咨询/UI 序号/位置）原样保留；`GameRuntime.restoreFromSave` 可完整恢复。
- **升级规则**（仅 `validateGameSaveSnapshot` 读路径，内存中）：当输入为普通对象且 `schemaVersion===1`：
  1. 根字段只允许 v1 的必填集合（`schemaVersion,saveId,contentVersion,configFingerprint,savedAt,session,navigation,economy,customerSimulation,checkout,employee,finance,consultation`）+ 可选 `uiSequences`；出现 `worldEvents` 或任何未知字段 → `INVALID_SAVE_ROOT`。
  2. 从 `session.clock.time` 计算 `migratedMinute = dayIndex*1440 + minuteOfDay`（若结构/范围不合法则回退 0，随后由既有 section 校验正常报错）。
  3. 构造 `{...raw, schemaVersion:2, worldEvents:createEmptyWorldEventRuntimeSnapshot(migratedMinute)}`，其中 `createEmptyWorldEventRuntimeSnapshot` 返回 `{schemaVersion:1,lastProcessedMinute:migratedMinute,eventSequence:0,activeEvents:[],firedOccurrences:[],cooldowns:[],history:[]}`。
  4. **不重放**旧时段内本应发生的定时/随机事件、**不重抽**随机、**不改写**任何 v1 section（值与数组顺序原样）；后续与 v2 走同一严格校验/跨域校验/恢复。
- **拒绝**：`schemaVersion` 缺失且含 `state/rngState/gameVersion` 等旧 Alpha 形态 → `UNSUPPORTED_SAVE_SCHEMA_VERSION`（不猜测迁移）；`schemaVersion` 非 1/2（含 999、0、字符串等）→ `UNSUPPORTED_SAVE_SCHEMA_VERSION`；v2 缺 `worldEvents` / 未知根字段 → `INVALID_SAVE_ROOT`；`worldEvents` 内部非法按上表；`contentVersion`/`configFingerprint` 不符仍拒绝；无内容迁移器。
- **回退兼容性**：v1 存档继续后再次保存会写出 v2；旧版程序（只接受 v1）**不能**读取 v2（`UNSUPPORTED_SAVE_SCHEMA_VERSION`），属单向升级；`SaveSlotStore` 覆盖时旧有效主档进备份（`town_shop.save.backup.v1`），需要回退时应使用升级前备份/副本，不能依赖旧版程序直接读 v2。

### C. 事件内容包契约（`schemaVersion: 1`，运行时与 Event Studio 共享）

> **2026-12-24 TASK-010C 增补**：效果白名单由 6 项扩为 **7 项**，新增 `weather_override`（`{type:"weather_override", targetId:<六天气之一>, value:<整数优先级 0..1_000_000>}`，详见本节 **H.2**）；下表六项、其它字段/校验/示例与三示例均未变。

- **文件位置**：正式包 `assets/resources/events/world_events.json`（由 Creator 导入为 JsonAsset，相邻 `.meta` 由 Editor 生成）；内置回退 `application/events/DefaultWorldEventPack.ts` 与之逐字段相等（`WorldEventValidator.test.ts` 断言）。
- **完整示例（与正式文件一致；三示例 `packVersion: "1.0.0"`）**：

```json
{
  "schemaVersion": 1,
  "packVersion": "1.0.0",
  "events": [
    {
      "schemaVersion": 1,
      "eventId": "event_summer_heat_001",
      "name": "持续高温",
      "category": "weather",
      "description": "连续高温让镇上居民更想喝冷饮，饮料类需求上升；三天后天气恢复。",
      "priority": 60,
      "durationMinutes": 4320,
      "trigger": { "type": "scheduled", "season": "summer", "dayRange": [1, 3], "startMinuteOfDay": 480, "conditions": [] },
      "effects": [
        { "type": "category_demand_multiplier", "targetId": "category_drinks", "value": 1.3 }
      ],
      "tags": ["summer", "weather", "market"],
      "cooldownDays": 7,
      "visuals": { "icon": "icon_event_heat", "background": "event_summer_heat" }
    },
    {
      "schemaVersion": 1,
      "eventId": "event_spring_rain_001",
      "name": "连续阴雨",
      "category": "weather",
      "description": "连着两天阴雨，街上行人变少，来店客流下降；雨停后客流恢复。",
      "priority": 40,
      "durationMinutes": 2880,
      "trigger": { "type": "scheduled", "season": "spring", "dayRange": [8, 10], "startMinuteOfDay": 480, "conditions": [] },
      "effects": [
        { "type": "shop_footfall_multiplier", "targetId": "shop_main", "value": 0.65 }
      ],
      "tags": ["spring", "rain", "footfall"],
      "cooldownDays": 3,
      "visuals": { "icon": "icon_event_rain", "background": "event_spring_rain" }
    },
    {
      "schemaVersion": 1,
      "eventId": "event_school_sports_001",
      "name": "学校运动会",
      "category": "town",
      "description": "学校开运动会，来店里逛的学生变多，饮料和零食都更受欢迎；运动会结束后恢复。",
      "priority": 55,
      "durationMinutes": 720,
      "trigger": { "type": "scheduled", "season": "spring", "dayRange": [5, 5], "startMinuteOfDay": 480, "conditions": [] },
      "effects": [
        { "type": "customer_spawn_multiplier", "targetId": "shop_main", "value": 1.5, "archetypeId": "customer_student" },
        { "type": "category_demand_multiplier", "targetId": "category_drinks", "value": 1.25 },
        { "type": "category_demand_multiplier", "targetId": "category_snacks", "value": 1.15 }
      ],
      "tags": ["spring", "school", "sports"],
      "cooldownDays": 5,
      "visuals": { "icon": "icon_event_sports", "background": "event_school_sports" }
    }
  ]
}
```

- **包字段**：`schemaVersion`（必须 1）、`packVersion`（`^\d+\.\d+\.\d+$`）、`events`（数组，1..200；`eventId` 唯一）；只允许这三个键。`packVersion` 仅内容版本/展示，不进 `configFingerprint` 与事件快照；运行时当前不比较存档与事件包版本（按 `eventId` 兼容）。
- **事件字段**：

| 字段 | 必填 | 类型/范围 | 说明 |
|---|---|---|---|
| `schemaVersion` | 是 | 整数 `1` | 单事件版本 |
| `eventId` | 是 | `^[a-z][a-z0-9_]{2,63}$`；包内唯一 | 稳定业务键；删除/改名=旧事件变未知、新事件从零开始 |
| `name` | 是 | 1–40 字符、非空白 | 展示名（HUD/预览） |
| `category` | 是 | `market` / `festival` / `weather` / `town` / `npc` / `shop` / `random` | 仅分类/筛选/展示，不决定调度 |
| `description` | 是 | 0–500 字符 | 展示文本；可为空串 |
| `priority` | 是 | 整数 0–1000 | HUD 排序、随机检查顺序、同刻历史顺序；不改变倍率 |
| `durationMinutes` | 是 | 整数 1–525600 | 生效时长；`endsAtMinute = startedAtMinute + durationMinutes` |
| `cooldownDays` | 是 | 整数 0–365 | 从结束时刻起算的冷却（×1440 分钟）；0=无冷却 |
| `trigger` | 是 | `scheduled` 或 `random`（字段不得混用） | 见下 |
| `effects` | 是 | 数组 1–8 条 | 见下；不可为空，未知 type 拒绝 |
| `tags` | 是 | 字符串数组 0–10 个；每个 `^[a-z0-9_]{1,24}$`；不重复 | 仅检索/展示 |
| `visuals` | 否 | `{icon?, background?}`，各为非空资产 ID（运行时 `^[a-z][a-z0-9_]{1,63}$`；Event Studio `^[a-z][a-z0-9_]{2,63}$`） | `icon` 映射 `art/icons/<icon>.png`；`background` 仅登记 ID，当前不加载；`{}`/空串拒绝 |

- **`trigger`**：
  - `scheduled`：`{type:"scheduled", season, dayRange:[start,end], startMinuteOfDay, conditions}`；`season∈{spring,summer,autumn,winter}`；`1 ≤ start ≤ end ≤ daysPerSeason`（正式 28）；`startMinuteOfDay 0..1439`；`conditions` 0–8 条。**运行时仅在 `dayRange[0]` 当日 `startMinuteOfDay` 触发（每游戏年一次）**，`end` 只作合法上界/展示/`triggerKey`；见设计文档 §5.2。
  - `random`：`{type:"random", chanceBps, checkIntervalMinutes, conditions}`；`chanceBps 1..10000`；`checkIntervalMinutes` 运行时 `1..1440`（Event Studio 为 `5..1440`）；`conditions` 0–8 条。在绝对分钟 `minute % checkIntervalMinutes === 0` 时按优先级降序/eventId 升序检查；条件不满足/活动占用/冷却中不掷骰；否则 `roll=floor(nextUint32()%10000)`，`roll < chanceBps` 触发；随机源唯一为 `GameSession` 的 xorshift32-v1。
- **`conditions[]`**（`{type, value}` 精确键；全部满足=AND；运行时值上限 100000000000，`min_shop_level` 上限 999）：

| type | value 约束 | 语义（只读 `ShopEconomy`） |
|---|---|---|
| `min_completed_orders` | 整数 ≥0、≤100000000000 | `completed` 订单数 ≥ value |
| `min_shop_level` | 整数 1..999 | 门店等级 ≥ value |
| `min_wallet_cents` | 整数 ≥0、≤100000000000 | 钱包余额（分）≥ value |
| `max_wallet_cents` | 整数 ≥0、≤100000000000 | 钱包余额（分）≤ value |

- **`effects[]`**（`{type, targetId, value, archetypeId?}` 精确键；targetId 必须存在于当前注册表）：

| type | targetId 白名单（当前正式配置） | value | archetypeId | 读取语义（详见设计文档 §7） |
|---|---|---|---|---|
| `category_demand_multiplier` | 6 个分类 ID（含 2 父分类） | 0.01–5，最多 4 位小数 | 不允许 | 类别选择权重 × value；只精确匹配，不聚合父分类 |
| `item_demand_multiplier` | 10 个商品 ID | 同上 | 不允许 | 已选类别内该商品权重 × value（`max(1, …)`） |
| `category_price_acceptance_multiplier` | 6 个分类 ID | 同上 | 不允许 | 类别价格接受上限 × value；不改售价 |
| `customer_spawn_multiplier` | 门店 ID（`shop_main`） | 同上 | 可选，已注册原型 ID（4 个） | 无 archetype：整体生成概率 × value；有 archetype：仅该原型 `spawnWeight` × value |
| `shop_footfall_multiplier` | 门店 ID（`shop_main`） | 同上 | 不允许 | 与无原型 spawn 相乘后作用于整体生成概率 |
| `supplier_availability` | 供应商 ID（`supplier_market`） | **仅 0 或 1** | 不允许 | 0=停供（任一活动事件为 0 即停供）；1=不停供/不能覆盖 0；采购入口读取 |

- **校验错误**（`WorldEventValidationError {code, path, message}`）：`EVENT_ROOT_INVALID`（声明）、`EVENT_PACK_INVALID`、`EVENT_FIELD_INVALID`、`EVENT_ID_DUPLICATE`、`EVENT_EFFECT_TARGET_UNKNOWN`、`EVENT_SCRIPT_FORBIDDEN`。
- **文本/脚本红线**：包内不允许任何函数/脚本/表达式；`name`/`description` 命中 `eval(`、`new Function`、`javascript:`、`<script`、`import(` 等标记 → `EVENT_SCRIPT_FORBIDDEN`；未知字段拒绝。事件只按白名单解释，从不执行内容。
- **叠加/倍率/舍入**：同 `(type,targetId[,archetypeId 匹配])` 倍率相乘；每步四舍五入到整数 bps、范围 `0..100000000`（=×10000）；`supplier_availability` 任一 0 停供；`customer_spawn` 整体与分原型独立；`footfall × 无原型 spawn` 合成整体生成概率。完整语义见 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md) §6。
- **Event Studio 草稿不是契约**：`localStorage["town_shop.event_studio.draft.v1"]` 为工具内部格式 `{kind:"town_shop_event_studio_draft",version:1,savedAt,packVersion,selectedIndex,events:[…]}`；只有导出的单事件 JSON 或整包才保证符合本契约。Event Studio 与运行时校验的边界差异（条件 >8 条、条件值上限、interval 5–1440、visuals 长度、Unicode 计数）见 [TASK-009B](tasks/TASK-009B.md) §8 与 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md) §12；**运行时校验为最终关卡**。

### D. 版本规则（2026-12-23 历史口径；2026-12-24 起当前为 schemaVersion 3，见本文件末节）

| 版本标识 | 当前值 | 规则 |
|---|---|---|
| 统一存档 `schemaVersion` | **2** | v2 当前；v1（V0.2 Alpha）读取时内存加法升级；其它版本、旧 Alpha 形态拒绝；v2 档旧版程序不可读（单向） |
| `worldEvents.schemaVersion` | 1 | 事件运行态快照版本；仅接受 1 |
| 事件包 `schemaVersion` / 单事件 `schemaVersion` | 1 | 仅接受 1；与存档版本无关 |
| 事件包 `packVersion` | 1.0.0（正式） | 语义化 `x.y.z`，手工/补丁 +1；仅内容追溯/展示，不参与指纹/快照/当前运行时比较 |
| `contentVersion`（manifest） | 0.1.0 | 未变；与存档不符仍拒绝；本次未新增 configs 集合/文件（事件包独立于 configs） |
| `configFingerprint` | `fnv1a64:<16hex>` | 覆盖范围未变（configs 注册表 + manifest）；不含事件包；配置变化导致不符仍拒绝（无内容迁移） |
| Event Studio 草稿 `version` | 1 | 工具内部格式，不保证与未来版本兼容 |

- **内容/版本不匹配处理**：存档 `contentVersion`/`configFingerprint` 不符 → 拒绝（不变）；事件包版本/内容变化不使存档失效（按 eventId 语义，未知事件保留记录不执行效果）；v1 档升级只发生一次（首次读取/继续时内存升级，下次保存写 v2）。
- **未做/后置**：`world_events.json` 热重载、事件包迁移器、v2→v1 降级、事件包自动导入 Creator、多存档位/云存档、配置迁移器；`validate:content` 暂未纳入事件包（事件校验由 `tests/unit/events/WorldEventValidator.test.ts` 读取真实资源断言）。
- **证据/限制**：v2/v1 迁移与事件测试结果见 [TASK-009C](tasks/TASK-009C.md) §9、[TASK-008E](tasks/TASK-008E.md) §7；H5 实测与最终验收待主代理回填（[docs/evidence/TASK-009/README.md](evidence/TASK-009/README.md)）。

## TASK-009E / 009F / 010A / 010B 统一存档 schema v3（`weather` section）、v1/v2→v3 迁移链与天气规则契约（2026-12-24）

> **口径更新**：自 2026-12-24（TASK-010A，提交 `1196b134`）起统一存档当前为 **schemaVersion 3**；上一节（2026-12-23 的 v2 口径、`worldEvents` 契约与 v1→v2 加法升级）保留为历史，除版本与迁移链外其余语义继续适用。**v3 新增 `weather` section**，`session/navigation/economy/customerSimulation/checkout/employee/finance/consultation/worldEvents` 均**不变**。TASK-009E（角色动画/glide/相位）、TASK-009F（商品图标/像素控件/世界层排序）、TASK-010B（季节/昼夜/天气视觉）均为**纯表现层**：不新增/修改任何存档字段、不进入 `configFingerprint`、不消费游戏随机，本节的 v3 契约由 TASK-010A 引入（010B 只读取权威日历/天气）。**TASK-010C（天气/季节经营联动 + 事件合法影响天气 + TUNING）已完成（H5/Creator 待补）**：见本节 **H**（`weather_business_rules.json`、事件 `weather_override` 第 7 效果、唯一复合策略、存档仍 v3）。**TASK-009G（2026-12-24 晚，商店采购/补货/定价 UI 收尾）为纯表现层**：不改统一存档 schema（仍 v3）、`weather`/`worldEvents` 快照、事件/天气/经营规则契约、配置/manifest/`configFingerprint` 或迁移；`ShopUiController` 未改，无新增规则资源/字段（见 [ARCHITECTURE](ARCHITECTURE.md) §18.7、[DECISIONS](DECISIONS.md) ADR-039）。
> 完整实现语义/限制/证据见 [TASK-010A](tasks/TASK-010A.md)、[TASK-010B](tasks/TASK-010B.md)、[TASK-010C](tasks/TASK-010C.md)、[ARCHITECTURE](ARCHITECTURE.md) §18.3–18.6、证据 `docs/evidence/TASK-010A|010B|010C/`。

### A. 根结构（schemaVersion 3）

```json
{
  "schemaVersion": 3,
  "saveId": "save-2026-12-24T00:30:00.000Z",
  "contentVersion": "0.1.0",
  "configFingerprint": "fnv1a64:<16hex>",
  "savedAt": "2026-12-24T00:30:00.000Z",
  "session": { "sessionFormatVersion": 1, "config": {}, "clock": {}, "random": {} },
  "navigation": { "regionId": "scene_shop", "position": { "x": 480, "y": 90 }, "facing": "down" },
  "economy": { "schemaVersion": 1 },
  "customerSimulation": { "schemaVersion": 2 },
  "checkout": { "schemaVersion": 1 },
  "employee": { "schemaVersion": 1 },
  "finance": { "schemaVersion": 1 },
  "consultation": { "schemaVersion": 2 },
  "uiSequences": { "purchaseRequestSequence": 0, "autoRestockSequence": 0, "transferSequence": 0, "trialOrderSequence": 0 },
  "worldEvents": {
    "schemaVersion": 1,
    "lastProcessedMinute": 480,
    "eventSequence": 0,
    "activeEvents": [],
    "firedOccurrences": [],
    "cooldowns": [],
    "history": []
  },
  "weather": {
    "schemaVersion": 1,
    "lastProcessedMinute": 480,
    "windowSequence": 1,
    "current": { "kind": "sunny", "startsAtMinute": 480, "endsAtMinute": 840 },
    "naturalWindow": { "kind": "sunny", "startsAtMinute": 480, "endsAtMinute": 840 },
    "rng": { "algorithm": "xorshift32-v1", "state": 123456789 },
    "influences": [],
    "forecast": [
      { "kind": "cloudy", "startsAtMinute": 840, "endsAtMinute": 1140 }
    ]
  }
}
```

- 上例只示意根结构与 `weather` 形状；`weather` 实际内容由规则/种子/推进决定（示例数值非固定向量）；其余 section 以既有章节为准。根必填字段新增 `weather`；`uiSequences` 仍可选；根/嵌套未知字段拒绝。
- `worldEvents` 与 v2 完全一致（见上一节 A）；`weather` 不含 RNG 之外的 Session 状态、不含规则/定义/函数、不含 UI/暂停令牌；季节/年份/季进度**不保存**（只由 `session.clock.time` + `balance.calendar` 推导）。

### B. `weather`（`WeatherRuntimeSnapshot`，schemaVersion 1）

| 字段 | 类型/约束 | 语义与校验 |
|---|---|---|
| `schemaVersion` | 固定 `1` | 仅接受 1（否则 `WEATHER_SNAPSHOT_VERSION_UNSUPPORTED`） |
| `lastProcessedMinute` | 非负安全整数 | 天气已推进到的绝对游戏分钟；统一存档跨域要求等于 `session.clock` 当前绝对分钟（否则 `SAVE_CROSS_DOMAIN_INCONSISTENT at $.weather.lastProcessedMinute`） |
| `windowSequence` | 安全整数 ≥1（实际正整数） | 自天气流起点已生成的自然窗口数（诊断/测试；不参与随机；无法从 RNG 反推其是否被改写） |
| `current` | `{kind, startsAtMinute, endsAtMinute}` 精确键 | 当前**生效**窗口：`startsAtMinute <= lastProcessedMinute < endsAtMinute`；必须位于 `naturalWindow` 内（可被影响边界截断；自然窗口/影响都不存在时等于自然窗口）；由 `(naturalWindow,rng,influences,rules,calendar)` 重算比对 |
| `naturalWindow` | 同上 | 当前**自然基线**窗口（纯天气 RNG 滚出、不受影响改写）：包含 `lastProcessedMinute`；`endsAtMinute > startsAtMinute`；时长在规则该 kind 的 `minDurationMinutes..maxDurationMinutes` 内；`kind` 在 `startsAtMinute` 所在季节权重 >0（`start` 决定季节；跨季不重抽/不截断） |
| `rng` | `{algorithm:"xorshift32-v1", state}` 精确键 | 独立天气随机流状态；`state` 为 `1..4294967295` 的 32 位无符号整数（当前自然窗口已抽取完毕后的状态）；**与 `session.random` 完全独立** |
| `influences[]` | `{influenceId,sourceId,kind,startsAtMinute,endsAtMinute,priority}` 精确键；≤64；按 `influenceId` 升序唯一；全部 `endsAtMinute > lastProcessedMinute` | 合法影响（见 §C）；ID/来源正则：`influenceId ^[a-z][a-z0-9_.:-]{2,79}$`、`sourceId ^[a-z][a-z0-9_.-]{2,63}$`；`endsAtMinute - startsAtMinute ≤ 43200`（30 日）；`priority 0..1_000_000`；`kind` 为六种之一（合法影响可强制任何 kind，不受季节权重限制）；过期影响应已移除，残留 → 拒绝 |
| `forecast[]` | `{kind, startsAtMinute, endsAtMinute}` 精确键；≤ `rules.forecast.maxEntries`（默认 64，硬上限 200） | 精确预报（`accuracy:"exact"` 为查询视图字段，不存快照）：从 `current.endsAtMinute` 起首尾相接的未来生效窗口；`startsAtMinute <= lastProcessedMinute + horizonMinutes`（最后一段可越 horizon）；连续性/边界/条数校验后按 `(naturalWindow,rng,influences,rules,calendar)` 重算逐字段相等，否则 `WEATHER_SNAPSHOT_INCONSISTENT` |

- **错误码**：`WeatherSnapshotValidationError {code,path,detail}`：`WEATHER_SNAPSHOT_ROOT_INVALID`、`WEATHER_SNAPSHOT_VERSION_UNSUPPORTED`、`WEATHER_SNAPSHOT_FIELD_INVALID`、`WEATHER_SNAPSHOT_UNKNOWN_FIELD`、`WEATHER_SNAPSHOT_INCONSISTENT`。统一存档层把 `weather` 恢复/校验失败映射为 `INVALID_SAVE_SECTION at $.weather`（原错误详情保留在 message）。
- **无天气历史/分钟回放**：快照只保存当前窗口/自然基线/影响/预报/RNG；不保存历史天气窗口；旧档升级/迁移不追溯 `0..savedMinute` 的天气。
- **不变量**：`current` 可被影响切分/覆盖，但 `naturalWindow` 不受影响；`forecast` 是当前状态+规则的确定性投影，不是独立权威；真实推进只消费 `weather.rng`。

### C. 合法影响 `WeatherInfluence` 与预报语义

- **唯一写入口**：`WeatherRuntime.applyInfluence / removeInfluence / removeInfluencesBySource`（事件/任务适配器不得另存天气或直改 `current`/自然窗口）。`applyInfluence` 先校验（`WeatherInfluenceValidationError`：`WEATHER_INFLUENCE_INVALID` / `WEATHER_INFLUENCE_EXPIRED`），失败不改状态；同 `influenceId` 同字段 → 幂等 `"unchanged"`；同 ID 不同字段 → `WEATHER_INFLUENCE_CONFLICT`；超过 64 条 → `WEATHER_INFLUENCE_LIMIT`。
- **解析**：分钟 `t` 上 `startsAtMinute <= t < endsAtMinute`（左闭右开）为活动；多活动按 **`priority` 大者胜**，同 priority 按 **`influenceId` 字典序小者胜**；无活动影响用自然窗口 kind（自然窗口不参与 priority 比较）。当前自然窗口按所有落在其内部的影响起止边界切分为生效段，包含 `t` 的段为 `current`；相邻段可同 kind（保留决策边界）；影响到 `endsAtMinute` 时推进自动移除并恢复自然天气。
- **预报**：`forecast` 从 `current.endsAtMinute` 起逐段列出未来生效窗口（含已登记影响的边界），只纳入 `startsAtMinute <= now + horizonMinutes` 的段，达到 `maxEntries` 截断；无未来段可为空数组。若之后新增/移除影响，旧预报不再保证成立（`applyInfluence/removeInfluence` 立即重算 current/forecast）。消费方要“下一次天气变化”时取预报中首个 `kind !== 当前 kind` 的条目（预报不跨自然窗口合并同 kind）。
- **查询视图**（不存快照）：`getCurrentWeather(): CurrentWeatherView`（`atMinute, kind, label, startsAtMinute, endsAtMinute, remainingMinutes, naturalKind, source:"natural"|"influence", influenceId`）；`getWeatherForecast(): WeatherForecastView`（`generatedAtMinute, horizonMinutes, horizonEndsAtMinute, accuracy:"exact", entries:[{kind,label,startsAtMinute,endsAtMinute}]`）；两者返回副本、不消费 RNG。

### D. 天气规则包契约（`assets/resources/weather/weather_rules.json`，schemaVersion 1）

- 资源位置：`assets/resources/weather/weather_rules.json`（+ Creator `.meta`）；**不是** `configs/manifest.json` 的集合，**不进 `configFingerprint`**；内置镜像 `DEFAULT_WEATHER_RULES`（`application/weather/DefaultWeatherRules.ts`）与资源逐字段一致（测试断言）。加载：`resources.load("weather/weather_rules", JsonAsset)` → 失败有限重试后 `undefined` → 回退内置镜像；资源成功读到但校验失败 → fail-fast（不静默回退）。规则包本身**不写入统一存档**；存档只保存由其推导/推进的 `weather` 状态与 `forecast`。

```json
{
  "schemaVersion": 1,
  "rulesVersion": "1.0.0",
  "rng": { "algorithm": "xorshift32-v1", "defaultSeed": 20261224 },
  "forecast": { "horizonMinutes": 2880, "maxEntries": 64 },
  "kinds": {
    "sunny":      { "label": "晴",  "minDurationMinutes": 240, "maxDurationMinutes": 540 },
    "cloudy":     { "label": "多云", "minDurationMinutes": 180, "maxDurationMinutes": 480 },
    "light_rain": { "label": "小雨", "minDurationMinutes": 120, "maxDurationMinutes": 300 },
    "heavy_rain": { "label": "暴雨", "minDurationMinutes": 60,  "maxDurationMinutes": 180 },
    "high_heat":  { "label": "高温", "minDurationMinutes": 300, "maxDurationMinutes": 600 },
    "snow":       { "label": "降雪", "minDurationMinutes": 180, "maxDurationMinutes": 480 }
  },
  "seasons": {
    "spring": { "weights": { "sunny": 40, "cloudy": 28, "light_rain": 22, "heavy_rain": 10, "high_heat": 0, "snow": 0 } },
    "summer": { "weights": { "sunny": 30, "cloudy": 16, "light_rain": 20, "heavy_rain": 16, "high_heat": 18, "snow": 0 } },
    "autumn": { "weights": { "sunny": 38, "cloudy": 26, "light_rain": 18, "heavy_rain": 10, "high_heat": 8, "snow": 0 } },
    "winter": { "weights": { "sunny": 28, "cloudy": 30, "light_rain": 8, "heavy_rain": 4, "high_heat": 0, "snow": 30 } }
  }
}
```

- **键集合精确**（根/`rng`/`forecast`/各 kind/各 season/各 weights）：缺失/未知字段拒绝（`WEATHER_RULES_ROOT_INVALID` / `WEATHER_RULES_UNKNOWN_FIELD` / `WEATHER_RULES_FIELD_INVALID` / `WEATHER_RULES_KIND_INVALID` / `WEATHER_RULES_SEASON_INVALID`）。`schemaVersion` 必须 1；`rulesVersion` 匹配 `^\d+\.\d+\.\d+$`；`rng.algorithm` 固定 `xorshift32-v1`；`defaultSeed` 整数 `1..4294967295`。
- `kinds` 恰好 6 个已知 kind；`label` 非空 ≤8 字符；`minDurationMinutes/maxDurationMinutes` 整数 `1..10080`（7 天）且 `min<=max`。
- `seasons` 恰好 4 季（`spring/summer/autumn/winter`）；每季 `weights` 恰好 6 个 kind；权重整数 `0..1_000_000`；**每季合计 >0**；**每种 kind 至少在一个季节权重 >0**（不可达 → `WEATHER_RULES_WEIGHTS_INVALID`）。
- `forecast.horizonMinutes` 60..10080；`maxEntries` 1..200。
- 返回深拷贝；入参不变。默认表为 **TUNING**（非最终平衡承诺）：春温和多晴、无高温/雪；夏高温+暴雨概率最高；秋有 8 点“秋老虎”；雪仅冬可达；高温夏/秋可达。
- **规则变更兼容性（重要）**：`forecast` 与自然窗口校验依赖当前规则；修改权重/时长/horizon/种子会使旧 v3 档 `INVALID_SAVE_SECTION`（不静默改写）；仅改 `label` 安全。规则资源需冻结，或未来增加规则版本/天气迁移；自定义规则生成的存档须以同一 `weatherRulesRaw` 校验/恢复（`validateGameSaveSnapshot(..., weatherRulesRaw?)`、`GameRuntime.restoreFromSave(..., weatherRulesRaw?)`、`SaveSlotStoreOptions.weatherRulesRaw`、`GameRuntime.getOrLoad(..., weatherRulesRaw?)`），否则显式拒绝。

### E. 独立随机、播种与恢复（持久化契约，改动须升版本并保留向量）

- 随机源：`XorShift32Random`（`xorshift32-v1`），状态存 `weather.rng`；**不读取/消费/改写 `GameSession.random`**；Session 只读参与种子派生：新游戏 `deriveWeatherSeed(rules.rng.defaultSeed, balance.initialRandomSeed, startMinute)`；v2→v3 迁移 `deriveWeatherSeed(rules.rng.defaultSeed, savedMinute, oldSession.random.state)`。
- 每个自然窗口固定两次 `nextUint32()`：**先 kind，后 duration**（即使 `min==max` 也消耗）。kind：`roll = u % totalWeight`，按 `sunny, cloudy, light_rain, heavy_rain, high_heat, snow` 固定顺序累减命中；duration：`min + u % (max - min + 1)`（闭区间）。季节取窗口**开始分钟**所在季。
- 推进：`advanceTo(absMinute)` 仅在到达/越过 `naturalWindow.endsAtMinute` 时生成下一窗口（`windowSequence+1`）并消费 2 次；窗口内不消费；大步 = 逐分钟；禁止回退（`WEATHER_RUNTIME_TIME_REWIND`）；非法起点/种子/目标分别 `WEATHER_RUNTIME_INVALID_START_MINUTE` / `INVALID_SEED` / `INVALID_ADVANCE`。
- 恢复：`restoreFromSnapshot` 只严格校验并复制 `naturalWindow/rng/influences/current/forecast`，**不调用 roll**；恢复后与未中断 runtime 继续推进相同分钟得到逐字段一致快照（测试覆盖 900 分钟保存→恢复→700 分钟与未中断对照）。
- `influences` 是唯一权威影响列表；`WeatherInfluenceAdapter.sync(activeEffects)` 按 `weather_event:<instanceId>:<effectIndex>` 幂等投影活动事件天气效果，只管理该前缀自有影响，不触碰手工/其它来源；恢复后无需适配器状态，再次 sync 幂等（010A 已实现并测试，适配事件 pack 由 010C 接线）。

### F. 迁移链 v1/v2 → v3 与保护 fixture

| 输入版本 | 处理 | 结果 | 旧状态处理 |
|---|---|---|---|
| v1（V0.2 Alpha；无 `worldEvents`/`weather`） | `migrateGameSaveV1ToV2`（既有）→ `migrateGameSaveV2ToV3`；`migrateGameSaveV1ToV3` 串联 | v3：空 `worldEvents`（`lastProcessedMinute=存档分钟`）+ 存档分钟引导的 `weather` | 不重放旧事件/不抽事件随机；不追溯过去天气；其余 v1 section 原样 |
| v2（TASK-009C；有 `worldEvents`、无 `weather`） | `migrateGameSaveV2ToV3(raw, weatherRulesRaw?)` | v3：仅加 `weather`；`worldEvents` 与其它 section 逐字段原样保留 | 不重抽事件；天气仅在 `savedMinute` 引导（`windowSequence=1`） |
| v3（当前） | 无需迁移 | 严格校验 | — |
| 其它（旧 Alpha `state/rngState/gameVersion` 形态、v4+、缺失/非数字版本） | 显式拒绝：`UNSUPPORTED_SAVE_SCHEMA_VERSION` / `INVALID_SAVE_ROOT` | — | 不猜测、不降级 |

- **迁移函数位置**：`application/save/GameSaveMigrations.ts`：`migrateGameSaveV1ToV2`、`migrateGameSaveV2ToV3`、`migrateGameSaveV1ToV3`（ID 常量 `v1-to-v2-world-events-additive` / `v2-to-v3-weather-additive` / `v1-to-v3-world-events-weather-additive`）。确定性、可重复、幂等（对已是目标版本输入浅拷贝）；不修改入参。
- **v2→v3 引导细节**：`savedMinute = dayIndex*1440+minuteOfDay`（旧 `session.clock.time`）；日历取旧档 `session.config.calendar`（损坏则回退内置默认，随后 session/跨域校验拒绝）；`seed = deriveWeatherSeed(rules.rng.defaultSeed, savedMinute, oldSession.random.state)`（只读）；`WeatherRuntime.createNew({rules, seasonAt, startMinute: savedMinute, initialSeed})` → 首个自然窗口 `[savedMinute, +duration)`；不循环 `0..savedMinute`；不改写 `session.random`/`worldEvents`。
- **输入根校验**：v1/v2 分支先按各自精确根字段校验（未知根字段拒绝；v2 不得偷带 `weather`、v1 不得带 `worldEvents`/`weather`），迁移后按 v3 完整根再校验。
- **v1 fixture**：`tests/fixtures/save/v02-alpha-save.json` 原件保持 v1 不修改；加载时内存升级到 **v3**（`V02AlphaSaveFixture.test.ts` 断言：v1→v2→v3，`weather.lastProcessedMinute=579`、`windowSequence=1`、事件空状态、其余原样，并可完整恢复继续推进）；再保存写出 v3（单向；旧程序不能读 v3，回退依赖升级前备份/副本）。
- **校验链**：`validateGameSaveSnapshot(raw, config, weatherRulesRaw?)`（v3/v2/v1 分支、weather 严格校验/重算、`$.weather.lastProcessedMinute === session 分钟` 跨域对齐、逐 section canonical round-trip）→ `GameRuntime.restoreFromSave(..., weatherRulesRaw?)` 经 `createRestoredSaveComponents` 恢复 `weather` 后复验全部 section；全部通过才替换 `current`。
- **证据**：`WeatherSaveMigration.test.ts`（8）、`V02AlphaSaveFixture.test.ts`（更新）、`GameSaveMigrations.test.ts`（3→9）、`GameSaveSnapshotValidator.test.ts`（5→6）等；全量截至 010A 合并 79 文件 477 项、截至 009F/010A/010B 合并 80 文件 480 项（详见 [TASK-010A](tasks/TASK-010A.md) §10）。

### G. 版本规则（2026-12-24 口径）

| 版本标识 | 当前值 | 规则 |
|---|---|---|
| 统一存档 `schemaVersion` | **3** | v3 当前；v2（009C）与 v1（V0.2 Alpha）读取时内存加法升级 v3；其它版本/旧 Alpha 形态拒绝；v3 单向（v2 及更早程序不能读） |
| `weather.schemaVersion` | 1 | 天气运行态快照版本；仅接受 1 |
| 天气规则 `schemaVersion` / `rulesVersion` | 1 / 1.0.0 | 规则包版本；`rulesVersion` 为 `x.y.z`；规则变更需考虑旧 v3 档 forecast 兼容（§D） |
| `worldEvents.schemaVersion` / 事件包 `schemaVersion` | 1 / 1 | 同 2026-12-23 口径，未变 |
| 事件包 `packVersion` / 效果白名单 | 1.0.0 / **7 项**（旧六项 + `weather_override`） | 默认三示例未改（仍只含旧六效果）；含 `weather_override` 的包需手工编辑/后续 Event Studio 升级；不影响旧包 |
| 经营 TUNING 规则 `schemaVersion` / `rulesVersion` | 1 / 1.0.0（`weather_business_rules.json`） | 新独立规则资源；bps 100..50000；不进 `configFingerprint`/存档；改 TUNING 不使旧 v3 档失效、无需迁移（见 H） |
| `contentVersion`（manifest） | 0.1.0 | 未变；存档不符仍拒绝；本次未新增 `configs/` 集合（天气规则在 `resources/weather/`，独立于 configs） |
| `configFingerprint` | `fnv1a64:<16hex>` | 覆盖范围未变（configs 注册表 + manifest）；**不含事件包、天气规则、天气经营 TUNING（`weather_business_rules.json`）等独立内容资源**；配置变化导致不符仍拒绝（无内容迁移） |
| Event Studio 草稿 `version` | 1 | 未变 |

- **规则资源不进存档/指纹**：`world_events.json`、`weather_rules.json`、`weather_business_rules.json` 为独立内容资源；存档保存其推进/派生的权威状态（`worldEvents`、`weather`；`weather.influences` 已含事件天气覆盖；经营 TUNING 不存快照）；不把规则原文写入统一快照。
- **未做/后置**：规则迁移器、天气历史、云/多档、配置迁移器、Event Studio 的 `weather_override` 支持、14 日经济在 010C TUNING 下的回归（见 H.5）。
- **TASK-009G（2026-12-24 晚，纯表现层）**：商店采购/补货/定价 UI 重做（token/布局/组件/真实点击修复）不涉及任何存档/事件/配置/规则版本项；无需新表项或迁移；H5 after 截图与 009G 提交 hash 见 [TASK-009G](tasks/TASK-009G.md)、[ARCHITECTURE](ARCHITECTURE.md) §18.7；截至 009G 测试口径 86 文件 546 项全部通过。

### H. TASK-010C 天气/季节经营联动、事件 `weather_override` 与经营 TUNING（2026-12-24，已完成；H5/Creator 待补）

> 状态：IMPLEMENTED_PENDING_H5_REVIEW（代码/自动化完成；H5/Creator 导入、事件天气可见变化与 14 日平衡复核待解锁；未 DONE、未 push）。**存档仍 schemaVersion 3：无新 section、无新字段、无迁移**；`worldEvents` 快照不变；经营 TUNING 与 `weather_override` 定义/状态不写入快照（`weather.influences` 仍由 010A 的 v3 快照持久化/恢复）。实现/公式/证据见 [ARCHITECTURE](ARCHITECTURE.md) §18.5、[TASK-010C](tasks/TASK-010C.md)、[证据 TASK-010C](evidence/TASK-010C/README.md)。

#### H.1 经营 TUNING 规则包 `assets/resources/weather/weather_business_rules.json`

```json
{
  "schemaVersion": 1,
  "rulesVersion": "1.0.0",
  "weather": {
    "sunny":      { "spawnProbabilityMultiplierBps": 10400, "categoryDemandMultiplierBps": { "category_drinks": 10400 } },
    "cloudy":     { "spawnProbabilityMultiplierBps": 9900,  "categoryDemandMultiplierBps": {} },
    "light_rain": { "spawnProbabilityMultiplierBps": 9300,  "categoryDemandMultiplierBps": {} },
    "heavy_rain": { "spawnProbabilityMultiplierBps": 7500,  "categoryDemandMultiplierBps": { "category_food": 10300 } },
    "high_heat":  { "spawnProbabilityMultiplierBps": 9700,  "categoryDemandMultiplierBps": { "category_drinks": 12500 } },
    "snow":       { "spawnProbabilityMultiplierBps": 8000,  "categoryDemandMultiplierBps": { "category_food": 12000, "category_drinks": 9000 } }
  },
  "seasons": {
    "spring": { "categoryDemandMultiplierBps": {} },
    "summer": { "categoryDemandMultiplierBps": { "category_drinks": 11000 } },
    "autumn": { "categoryDemandMultiplierBps": { "category_snacks": 10300 } },
    "winter": { "categoryDemandMultiplierBps": { "category_food": 11200 } }
  }
}
```

- **字段/校验**（`WeatherBusinessRulesValidationError`）：根精确键 `schemaVersion`(=1)、`rulesVersion`（`^\d+\.\d+\.\d+$`，当前 `1.0.0`）、`weather`、`seasons`；`weather` 必须含六种 kind（`sunny/cloudy/light_rain/heavy_rain/high_heat/snow`）各精确键 `spawnProbabilityMultiplierBps?`（可省）与 `categoryDemandMultiplierBps?`（对象，可 `{}`）；`seasons` 必须含四季（`spring/summer/autumn/winter`）各精确键 `categoryDemandMultiplierBps?`；类别的键必须是当前配置 `getCategories()` 的 ID（精确匹配，不聚合父分类）。任何倍率必须是 **`100..50000` 的整数 bps**（10000 = ×1.0；未列出的项/类别 = 10000）；未知字段/未知天气/未知季节/未知类别/非法值（0/负数/99/50001/小数/字符串/NaN）全部拒绝。`categoryIds` 缺省取内置正式配置。
- **加载/回退/边界**：`loadCocosWeatherBusinessRules()`（`resources.load("weather/weather_business_rules", JsonAsset)`）失败有限重试后返回 `undefined` → 内置镜像 `DefaultWeatherBusinessRules`（资源 ≡ 镜像由测试断言）；文件存在但非法 → fail-fast（不静默回退）。规则包独立于 `weather_rules.json`、`configs/manifest.json`、`configFingerprint` 与统一存档快照；**修改 TUNING 不会使旧 v3 存档失效、无需迁移**（`rulesVersion` 仅追溯；改 `weather_rules.json` 的权重/时长/horizon/种子才会使旧 v3 档 forecast 校验失败，见 §D）。若配置移除规则引用的类别 → 规则校验/运行时 fail-fast。若删除某可选字段/空对象，按缺省 10000 处理。
- **默认值（Alpha TUNING，非最终平衡承诺）**：高温→饮料类需求 12500；小雨→整体生成 9300；暴雨→生成 7500、热食 10300；降雪→生成 8000、热食 12000、冷饮 9000；夏季→冷饮 11000；冬季→热食 11200；秋季→零食 10300；晴天→生成 10400、冷饮 10400；多云→生成 9900；春季与其余未列出项 = 中性 10000。规则只配置天气/季节对**类别需求（类别选择权重）**与**整体生成概率**的影响；商品需求、价格接受度、原型生成权重不接天气/季节（避免重复归因）。

#### H.2 事件效果第 7 项 `weather_override`

| 字段 | 约束 | 语义 |
|---|---|---|
| `type` | `"weather_override"`（效果白名单第 7 项；旧六项不变） | 活动事件期间把当前生效天气强制为 `targetId` 的 kind（经合法影响写入唯一天气权威） |
| `targetId` | 六种天气 kind 之一（`sunny/cloudy/light_rain/heavy_rain/high_heat/snow`）；否则 `EVENT_EFFECT_TARGET_UNKNOWN` | 目标天气；不要求季节权重可达（合法影响可强制任何 kind） |
| `value` | **整数优先级 `0..1_000_000`**（`WEATHER_INFLUENCE_MAX_PRIORITY`）；小数/负数/越界/字符串 → `EVENT_FIELD_INVALID` | 写入 `WeatherInfluence.priority`；**不是**事件自身 `priority`（后者仍只用于 HUD 排序/随机检查顺序/历史顺序，两者独立） |
| `archetypeId` | 不允许（仍仅 `customer_spawn_multiplier` 可用） | — |

- 示例：`{ "type": "weather_override", "targetId": "high_heat", "value": 500 }`。每事件仍必须 1..8 条效果，可与旧六效果混用；同事件可含多个 `weather_override`（不同 `targetId`/优先级各自投影）。默认三示例/`assets/resources/events/world_events.json` **未改**（仍只有旧六效果）；Event Studio 仍只支持旧六效果（含 `weather_override` 的包需手工编辑，**运行时校验为最终关卡**）；旧事件包/旧 Studio 草稿不受影响。
- **投影**：`WorldEventRuntime.getActiveWeatherEffects()` → `{eventInstanceId, effectIndex, kind, startsAtMinute, endsAtMinute, priority}`（`effectIndex` 为该效果在 `effects[]` 中的下标；窗口=活动事件窗口；未知 eventId 跳过；只读、不改状态/不消费随机）。
- **写入**：`EventWeatherInfluenceAdapter.sync(desired)`（010A 既有）幂等写入 `weather.influences`：`influenceId = "weather_event:<eventInstanceId>:<effectIndex>"`、`sourceId = eventInstanceId`、`kind = targetId`、`startsAtMinute/endsAtMinute = 活动事件窗口`、`priority = value`；只管理 `weather_event:` 前缀，不触碰手工/其它来源；事件结束/到期或效果消失 → 对应影响移除并回退自然天气。多事件/多效果同一分钟：`priority` 大者胜；同 priority 按 `influenceId` 字典序小者胜；自然窗口兜底。`weather_override` 本身不改事件倍率——它改当前天气 kind，经营倍率再由复合策略按天气 TUNING 各乘一次。

#### H.3 组合公式（与 `weather` 快照的关系）

- 唯一策略 `WeatherSeasonCustomerDemandPolicy` 经既有 `CustomerDemandPolicy` 钩子接入真实 `CustomerStoreSimulation`；`domain/customer/**` 公式未改。`E`=事件层（`EventAwareCustomerDemandPolicy`）、`W`=当前天气 kind 经营 TUNING（当前 kind 为 `WeatherRuntime.getCurrentWeather().kind`，含 `weather_override`）、`S`=当前季节 TUNING（由既有 `GameCalendar` 从当前分钟推导，不另存季节）。
- `categoryDemandMultiplierBps(shopId, categoryId) = combine(E.category, W.category(kind,cat), S.category(season,cat))`（**事件×天气×季节各一次**，固定顺序逐步 `Math.round(v/10000)` 并 clamp `0..100_000_000`；非正/非有限 → 0）。例：事件 1.3 + 高温 12500 + 夏季 11000 → `13000×12500/10000=16250` → `×11000/10000=17875`。
- `spawnProbabilityMultiplierBps(shopId) = combine(E.spawnProbability, W.spawnProbability(kind))`（**事件×天气**；例 footfall 0.9 = 9000 + 高温 9700 → `8730`）；有效生成概率 `clamp(round(spawnProbabilityBps × 倍率 / 10000), 0..10000)`，≤0 不生成且不消耗随机。
- `archetypeSpawnWeightMultiplierBps`、`assess().demandMultiplierBps`、`assess().priceAcceptanceMultiplierBps` **仅事件层**（不乘 W/S，避免重复叠加）；`assess` 的类别倍率不重复乘入商品权重。
- 上述组合结果不写入存档/快照；由 `(worldEvents, weather, session 时间/日历, 事件/天气/经营规则资源)` 确定性推导；读档恢复后同一策略重新构造并读取恢复后的权威状态。

#### H.4 驱动顺序与读档对账（对存档语义的影响）

- 推进顺序（源码断言）：`worldEvents.advanceTo(absMinute)` → `weather.advanceTo(absMinute)` → `runtime.syncEventWeatherInfluences()`（`EventWeatherInfluenceAdapter.sync(worldEvents.getActiveWeatherEffects())`）→ `customerSimulation.advanceTo(absMinute)` → 咨询/员工/收银/财务 → 保存；`refreshWorldEnvironment` 随后读取当前 kind（事件强制天气当帧进入环境层）。新局：runtime 构造后立即 `syncEventWeatherInfluences()`；读档：恢复校验与重建后、采用前对账；暂停分支在推进前 return（不推进/不对账）。
- **同一事件包读档**：`sync` 幂等 `unchanged`，恢复后 `weather` 与存档逐字段一致（`influences` 随 v3 恢复）；`worldEvents` 快照不变。**事件包已变化**（事件被移除/未知）：记录保留（009C 语义），其自有影响被移除、天气回自然；同 eventId 效果升级：旧影响替换为新影响，采用后的天气投影可与旧 v3 快照记录不同（预期内容升级），下一次保存写出修正后的 v3 快照。投影非法/对账失败 → `SAVE_RESTORE_INVARIANT_FAILED at $.weather`，不采用半恢复状态。
- **线程化（兼容旧调用）**：`GameRuntime.getOrLoad(source, eventPackInput?, weatherRulesInput?, weatherBusinessRulesInput?)`；`createNewFromConfig(config, eventPackRaw?, weatherRulesRaw?, weatherBusinessRulesRaw?)`；`restoreFromSave(raw, config, eventPackRaw?, weatherRulesRaw?, weatherBusinessRulesRaw?)`；`createRestoredSaveComponents(snapshot, config, eventPackRaw?, weatherRulesRaw?, weatherBusinessRulesRaw?)`；`GameRuntime.weatherBusinessRules` 只读、`syncEventWeatherInfluences(): {applied, removed, unchanged}`；`GameBootstrap` 新增 `loadCocosWeatherBusinessRules()` 线程化与每帧 sync，保留全部 010B 环境接线。`SaveSlotStore` 校验不需要经营规则（不进快照），未改。

#### H.5 版本/审计与测试

- 版本：统一存档 `schemaVersion` 仍 **3**；`weather` 快照仍 schemaVersion 1；`worldEvents` 仍 schemaVersion 1；事件 schemaVersion 仍 1（效果白名单扩为 7 项）；`weather_business_rules.json` 新增 `schemaVersion:1` + `rulesVersion:"1.0.0"`；`weather_rules.json`/`contentVersion`/`configFingerprint` 范围未变（**不含**任何天气/事件/经营规则资源，也不含 TUNING）；Event Studio 草稿 version 仍 1。
- 回归/测试：010C 新增 `WeatherBusinessRules.test.ts`(9)（资源≡镜像/校验/TUNING 映射/合成/非法/类别白名单）、`WeatherSeasonCustomerDemandPolicy.test.ts`(8)（六天气/四季精确 bps、事件×天气×季节 17875/14550、`assess`/价格/原型不重复、动态天气、真实 `CustomerStoreSimulation` 固定种子 900 分钟晴>小雨>暴雨、GameRuntime 接线）、`WeatherEventLinkage.test.ts`(7)（投影、新局覆盖+持久化+策略、双事件优先级竞争/接管/回自然、中途降雪、进行中存读恢复与继续一致、事件包移除/升级、旧六效果不受影响）；更新 `WeatherLoaderIntegration`(+1)、`WorldEventValidator.test`(+1)、`WeatherAssets`（meta 21）、`WorldEventRuntime.test`、`WeatherRuntimeIntegration`、`SaveRuntimeFixture`。天气专项（010A+010C）**13 文件 119 项**；010C 执行时全量 **83 文件 506 项**（505 通过 + 唯一 initialization 文档哈希待 root 同步清单）、`typecheck:core` 0、`validate:content` 3/3。
- **未验证/限制**：H5/Creator 未验证（`weather_business_rules.json` + 4 个手写 meta 未实际导入；事件天气覆盖在环境/经营层的可见变化、暂停/读档/刷新无实机）；默认 TUNING 仅按方向/量级设定，未做 H5 长时试玩与 14 日经济/费用覆盖复核（既有 `MultiDayBusinessSimulation` 直接构造顾客模拟，不经新策略；平衡调整只改 `weather_business_rules.json`，不动存档）；类别精确匹配不聚合父分类；同 priority 依赖 `influenceId` 字典序；`weather_override` 与事件 `priority` 是两套字段。

## TASK-011A 统一存档 v4（2026-12-25）

- `GAME_SAVE_SCHEMA_VERSION = 4`；`GameSaveSections` 增加 **`layout: StoreLayoutSnapshot`**（`{ schemaVersion: 1, instances: StoreModuleInstance[] }`）。实例仅含 7 个整数/枚举字段：`id, catalogId, kind("shelf"|"decoration"), gridX, gridY, rotation(0|90|180|270), level(≥1)`；规范化按 id 升序；**不保存草稿、撤销历史、像素浮点或 UI 状态**。
- 旧档迁移：v1→v2→v3→v4 链。v3→v4 只写入当前配置的 `default-store-layout.json.defaultLayout`（固定 ID/坐标/level，无随机），幂等；旧 v1/v2/v3 全部业务 section 保留。v4 中 `layout` 缺失/非法**不拒绝整份存档**：回退默认布局并产生 `StoreLayoutDiagnostic`（`LAYOUT_MISSING_DEFAULT_APPLIED`/`LAYOUT_INVALID_DEFAULT_APPLIED`，旧档迁移 `LAYOUT_MIGRATED_DEFAULT_APPLIED`）；其它 section 仍严格校验。
- 布局定义/目录来自 `assets/resources/configs/default-store-layout.json`（`LoadGameConfig` 额外读取；不在 manifest collections；Cocos 读取失败回退内置 TS 镜像并记录 `LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK`）。`getStoreLayout`/`getStoreLayoutDiagnostics` 与天气规则资源同理**不参与 configFingerprint**：旧 v3 指纹仍匹配，布局/目录变化通过校验回退默认 + 诊断处理，而不是使旧档失效。
- 诊断出口：`GameRuntime.getStoreLayoutDiagnostics()` / `runtime.storeLayout.getDiagnostics()`；`SaveSlotStore.load()/tryLoad()` 成功结果带 `layoutDiagnostics`；`validateGameSaveSnapshot(..., {onLayoutDiagnostic})`。
- 当前边界：011B 装修 UI、011C 动态导航/可达性、011D 装饰增益应用、011E 模块化美术尚未实现；`runtime.storeLayout` 已持久化但 GameBootstrap 玩法/呈现仍使用原有烘焙场景与既有 `locations.json` 障碍，不改变经营状态。

## TASK-012A/B/C/D 老城街区、真实门、店面与店外自定义（2026-12-25，统一存档 v5）

> 口径：自本轮起统一存档当前为 **schemaVersion 5**、`StoreLayoutSnapshot` 为 **schemaVersion 2**；v4/v3 说明保留为历史。本段覆盖 TASK-012A（街区地图，[任务记录](tasks/TASK-012A-TOWN.md)）、012B（真实门/传送/批发柜台）、012C（自店/批发部外立面与室内外门视觉）、012D（外设槽位/前坪自定义）。011B–011E、012E 仍为 P1 未做。

### A. 配置：地图 roads/doors 与旧 exits 兼容

- `locations.json` 根仍 `{schemaVersion:1, locations:[...]}`；`scene_old_street` 扩为 **64×48×32 = 2048×1536**，`sceneName:"OldStreet"`、`displayName:"老城街区"`；`scene_shop`（30×22）与 `scene_market`（42×26）尺寸/既有交互/摊位不变。
- `locations[].roads?`：`{id, displayName, x, y, width, height}`（world y-up 整数 px；仅作拓扑/表现/测试数据，不参与碰撞；全部在 `[0,2048]×[0,1536]` 内；id 唯一）。街区块 5 条、6 个交叉口（值见 `assets/resources/configs/locations.json` 与 TASK-012A）。
- `locations[].doors`（新真实门）严格键：`id,x,y,width,height,facing("up"|"down"|"left"|"right"),artId,prompt,targetRegionId,targetSpawnId,targetDoorId,interactionRadius,enabled(boolean)`。
  - `(x,y)` 是**门前站位/交互锚点**（世界 y-up），不是贴图中心；`width/height` 为门可视/点击基础尺寸；门可视矩形按 `facing` 由锚点向门所在方向偏移 `DOOR_APPROACH_GAP_PX=16`；点击热区至少 64×72 且包含锚点附近 64×40 接近区（`DoorPortal.ts`）。
  - 四扇门：`street_to_shop`(704,880,64×80,up→scene_shop/shop_from_street/shop_to_street,r52)；`street_to_market`(1344,400,64×80,up→scene_market/market_from_street/market_to_street,r52)；`shop_to_street`(480,104,64×64,down→scene_old_street/street_from_shop/street_to_shop,r56)；`market_to_street`(104,416,64×64,left→scene_old_street/street_from_market/street_to_market,r56)。全为 enabled=true，目标门 id 双向互指。
  - 跨引用：目标 region 存在、目标 spawn 存在且安全；`targetDoorId` 存在且其 `targetDoorId` 回指本门；门 id 全局/区域内唯一；锚点/门尺寸在 world 内；禁用门不进交互候选且 `WorldNavigation` 抛 `DOOR_DISABLED`。
- **旧 `exits` 兼容**：配置解析允许 `doors` 或旧 `exits` 互斥提供（同时出现报 `CONFLICTING_PORTAL_SOURCE`；均缺 `INVALID_COLLECTION`）。仅旧 `exits` 时由 `normalizeLegacyRegionDoors` 推断/规范化成 doors（缺省 64×64/up/`door.legacy.outside`/enabled=true；不互指/缺反向报 `INVALID_LEGACY_EXIT_PAIRING`）；`RegionDefinition.exits` 始终由 doors 派生，`position=锚点`、`displayName=目标区域 displayName`、`prompt=门短提示`，保留旧 exit id 供 `WorldNavigation.transitionToExit(doorId|exitId)` 使用；表现层优先 `doors`。
- 市场：`procurement_desk` 障碍与 `supplier_market`（supplier, (670,345), r75）展示名改“批发采购柜台”；供应商配置/采购领域/`ShopUiController` 未改。
- 校验新增错误（`ConfigValidator`/`RegionRegistry`）：`UNKNOWN_FIELD`、`CONFLICTING_PORTAL_SOURCE`、`INVALID_COLLECTION`、`INVALID_ENUM`(facing)、`INVALID_SIZE`、`INVALID_RADIUS`、`INVALID_TYPE`(enabled 非 bool)、`DOOR_OUT_OF_BOUNDS`、`ROAD_OUT_OF_BOUNDS`、`INVALID_LEGACY_EXIT_PAIRING`、`INVALID_REGION_REGISTRY`。出生点/障碍/道路/门锚点关系由配置校验与 `TownDistrictMap.test.ts` 断言（所有 spawn/门锚点不压障碍且不越界）。

### B. 布局：StoreLayout v2（interior + exterior）

- `GAME_SAVE_SCHEMA_VERSION = 5`；`GameSaveSections.layout: StoreLayoutSnapshot` 为 `{schemaVersion:2, instances: StoreModuleInstance[]}`（按 id 升序规范化）。
- `StoreModuleInstance`：`id, catalogId, kind("shelf"|"decoration"), area("interior"|"exterior"), spaceId("shop_floor"|"shop_facade"|"shop_frontage"), slotId(string|null), gridX, gridY, rotation(0|90|180|270), level(≥1)`（全部整数/枚举）。
- `assets/resources/configs/default-store-layout.json`：`schemaVersion:2`；`world:{width:960,height:704}`（室内）；`exterior:{world:{2048,1536}, storefront:(544,896,320,192), frontage:(512,768,384,128), doorApproach:(704,880), doorClearance:(656,768,96,128), facadeSlots[6]}`；`modules` 共 25 项（3 室内货架 + 6 室内装饰 + 10 外立面候选 + 6 前坪装饰）；`defaultLayout` 共 12 实例=3 室内货架 + 6 facade 选择 + 3 前坪。
  - facade 槽位与候选：`signboard`(640,1024,128,32)←ext_sign_warm/lightbox/cloth；`awning`(624,936,160,64)←ext_awning_red/cream；`doorlamp`(648,936,32,32)←ext_lamp_lantern/sconce；`window_left`(560,936,64,64)/`window_right`(784,936,64,64)←ext_window_goods/flowers；`door_mat`(680,880,48,16)←ext_door_mat（可空）。facade 实例 id=`facade_<slot>`，其 `gridX/gridY` 为槽位锚点 floor(rect.x/16),floor(rect.y/16)，不可移动/旋转；空槽=无该实例。
  - 前坪：`gridX/gridY` 相对 origin(512,768)，24×8 格；模块 footprint（16px 格）：ext_pot_plant/ext_pot_flower 2×3、ext_bench 4×2、ext_bike 4×3、ext_menu_board 2×3、ext_drink_barrel 2×3；支持四向旋转（90/270 交换占格）；必须在前坪内、互不重叠、不侵入门净空 x656..752/y768..896；默认实例 `ext_default_plant`(ext_pot_plant,1,3)、`ext_default_bench`(ext_bench,1,0)、`ext_default_bike`(ext_bike,20,2)。
  - 内置 TS 镜像与 JSON 保持逐字段等价（测试断言）；`definition.exterior.facadeSlots` 为 rect/allowed 的唯一来源（catalog 条目通过 `slotIds: string[]` 关联槽位）。
- **草稿/预览/提交语义**：`startDraft()` 复制 committed 到草稿；所有编辑只改草稿或内存 preview；`preview*` 不进 draft/存档；成功操作/撤销/取消/提交清 preview；仅 `commitDraft()` 原子替换 committed（interior+exterior 一起），失败保留草稿与 committed；`cancelDraft()` 丢弃全部未提交改动。`getRenderableSnapshot()`=preview?.snapshot ?? draft working ?? committed；`getRenderableIssues()` 返回带 `instanceId` 的问题供表现层红显。
- **稳定问题码（布局）**：`LAYOUT_FRONTAGE_OUT_OF_BOUNDS`、`LAYOUT_FRONTAGE_DOOR_CLEARANCE`、`LAYOUT_FRONTAGE_OVERLAP`、`LAYOUT_FACADE_SLOT_IMMOVABLE`、`LAYOUT_FACADE_SLOT_INVALID`、`LAYOUT_MISSING_EXTERIOR` 等（完整联合类型见 `StoreLayoutTypes.ts`）；问题含 `code/path/message`（可选 `instanceId`）。
- **室内校验**：沿用 011A 的 fixedRegions/entrance/货架/装饰占用规则，默认 3 货架坐标/ID 不变；本任务不新增 011C 可达性确认。

### C. 统一存档 v5 与迁移/回退/诊断

- v5 新增/变化：`schemaVersion:5`；`layout` 为 layout v2；其余 section（`session/navigation/economy/customerSimulation/checkout/employee/finance/consultation/worldEvents/weather`）契约不变；指纹/配置范围沿用（layout 不进 `configFingerprint`，但 locations/manifest 变化会使 `configFingerprint` 变化）。
- 迁移链：v1→v2→v3→v4→v5。
  - **v4→v5**：保留 v4 `layout` 的 interior 实例并补 `area:"interior", spaceId:"shop_floor", slotId:null`，`schemaVersion` 升 2；若无 exterior 或旧 layout 为 v1，则追加当前默认 exterior（6 facade+3 frontage）；诊断 `LAYOUT_MIGRATED_DEFAULT_APPLIED`；幂等（重复迁移/已 v5 不再改）。v4 存档其它业务 section 保留；v1/v2/v3 经既有链到 v4 后同上到 v5。
  - 旧 `migrate*ToV4` 等函数仍产出历史 schema4/layout v1 供测试链使用；对外当前统一 v5。
- 读档分区回退（v5）：
  - layout 缺失 → 默认整套 + `LAYOUT_MISSING_DEFAULT_APPLIED`；
  - layout 结构/interior 非法 → 整套默认 + `LAYOUT_INVALID_DEFAULT_APPLIED`；
  - exterior 缺失/实例为空 → 保留合法 interior，仅回退默认 exterior + `LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED`；
  - exterior 非法（槽位/越界/净空/重叠/错误 catalog 等） → 保留合法 interior，仅回退默认 exterior + `LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED`；
  - 回退不拒绝整档（其它 section 照常严格校验）；诊断经 `onLayoutDiagnostic` → `SaveSlotStore.layoutDiagnostics` → `runtime.getStoreLayoutDiagnostics()` 可读。
- 严格保存/commit 校验：ext 实例全空视为缺 exterior；commit 拒绝 `LAYOUT_MISSING_EXTERIOR`（因此 UI 初始/取消回到 12 实例默认，不允许把外立面/前坪全部删除后提交；但可清空前坪/置空单个 facade 槽位且仍保留其它 exterior 实例）。
- **旧真实档注意事项**：`configFingerprint` 因 locations（尺寸/doors/exits）变更由旧值变为当前 `fnv1a64:02f77c8c5dc976d6`；既有 011A 存档安全策略仍拒绝指纹不符的真实旧档（H5 中旧 profile 会提示 `SAVE_CONFIG_FINGERPRINT_MISMATCH` 并要求新游戏）。迁移/回退在 Node 夹具（含 `v02-alpha-save.json` 同步到新指纹/v5）测试；未放宽/绕过指纹校验。若需兼容真实旧 v4 档须另行决定（不在本轮 P0 自动放宽）。

### D. 表现层约定（非存档 schema，但接口契约）

- 门 hit-test：门点击用 `DoorPortal.getDoorClickRect`（`TownArtLayout.doorClickRect` 直接代理），鼠标/触摸 `TOUCH_END` 与 E 键统一 `triggerDoorTransition(doorId)`；点击需在门前 `interactionRadius+12` 内。
- 外立面/前坪渲染：`TownPresentationView.sync(region, nearbyDoorId, layoutSnapshot, invalidInstanceIds)` 只读；节点前缀 `TownBase_`（背景层）、`TownProp_`（按世界 y 与角色排序）、`TownUpper_`（门/招牌/雨棚/灯/高亮/小提示，角色/标签之上）；缺 sprite 回退 Graphics/Label。门小提示仅在门附近且未暂停时显示，不再画全屏边缘箭头或中央大号“前往…”。
- 室内外门 artId：`door.shop.outside`/`door.wholesale.outside`/`door.shop.inside`/`door.wholesale.inside`；街景运行时 sprite 路径 `assets/resources/art/coarse/town/<key>.png`（21 张，见 TASK-012C/证据）；`WorldDepthOrder` 新增 `TownBase_/TownProp_/TownUpper_` 分类。

### E. 验证与限制（截至 2026-12-25）

- 自动化：105 测试文件 / 706 项（705→本轮 docs 哈希同步后 706 全绿）；布局/存档 v5（layout 45 + SaveV5 17 + 相关迁移/validator/SaveSlotStore/天气/事件）、街区/门（TownDistrictMap 8 + DoorPortal 14 + 更新 world/config）、表现几何/排序；typecheck 0；`validate:content` 3/3。
- H5（Creator 3.8.8 预览，1280×720/1280×559 设备视口；实际 canvas 1280×673 / 1280×521 含预览工具条裁切）：街区行走、十字路口、两扇外门点击/E/触摸、室内回街门点击/E、市场柜台点击打开采购、立面槽位替换、前坪添加/拖动/旋转/非法净空拒绝(红预览)/取消回滚/确认保存/刷新继续、compact 面板；`errs=[]`；详见 [证据 README](evidence/UI-FOLLOWUP-3-2026-12-25/README.md)。
- 未做（P1）：011B 室内装修 UI、011C 可达性/动态导航、011D 室内装饰增益、011E 室内模块化美术/分层、012E 外设吸引力/客流增益。外设数值 `exteriorEffect` 仅展示文案，未进入经济/顾客乘区。无微信真机；无跨真实旧 v4 指纹迁移。

### 2026-12-25 TASK-014A/B/C — 音频设置（非存档，仅 localStorage）

- **统一存档 schema 不变：仍为 v5 / layout v2**；`assets/scripts/application/save/GameSaveSnapshot.ts` 无音频字段；音频不修改经济、顾客、事件、随机或配置指纹。
- 运行时音频（`assets/resources/audio/`）：`bgm/bgm_town_shop_v1.wav`（22050Hz/mono/16-bit，31.70s 循环）与 `sfx/sfx_{ui_click,ui_confirm,ui_cancel,door_enter,cash_coin,purchase_done,restock_done,ui_error}_v1.wav`（22050Hz/mono/16-bit）；总 1.48MB；源文件与转换脚本/QA 在 `art-source/audio-v1/`（不参与游戏加载）。
- **音频设置**（`assets/scripts/audio/AudioSettings.ts`）：`AudioSettings { enabled: boolean; musicVolume: 0..1; sfxVolume: 0..1 }`；localStorage key **`xiaocheng_audio_settings_v1`**；默认 `{"enabled":true,"musicVolume":0.4,"sfxVolume":0.7}`。损坏 JSON/非对象/缺字段回退默认；音量裁剪 0..1；`enabled` 非布尔回退默认；写失败静默（不影响玩法）。HUD `HudSoundToggle` 只切 `enabled`（总开关）；`musicVolume/sfxVolume` 暂时保留 API/常量默认，无细调 UI。
- 表现层事件契约（不持久化）：`ui.click, ui.confirm, ui.cancel, door.enter, checkout.complete, purchase.complete, restock.complete, ui.blocked` → 8 SFX；SFX 池 8 槽/最多 6 并发，冷却与优先级见 `AudioManifest.ts`。`AudioManager.getDebugState()` 为只读调试口径。
- 限制：微信真机/真耳听感/完整收银 H5 音效实机/环境声变体（TASK-014D/E P1）未做。

### F. 2026-12-25 TASK-011B/C/D/E + 012E — 店内模块化/可达性/增益（非存档扩展）

- **统一存档 schema 不变：仍 `GAME_SAVE_SCHEMA_VERSION = 5` / `layout schemaVersion = 2`**；不新增持久字段、不新增迁移；新局与读档均由已提交 `layout` 派生有效店内区域、动态顾客路线、有效售价与装饰增益，草稿/预览不进存档、不参与经营。
- **布局数据目录** `default-store-layout.json`（及 `DefaultStoreLayout.ts` 镜像）：25 个模块 `effects` 补充——室内 `deco_warm_lamp: local_price_multiplier 500bps/radius4/targetTags drink`、`deco_flower_stand: local_purchase_weight 1000bps/radius3/drink, snack`、`deco_plant: local_patience_bonus 1000bps/radius3/snack, drink`；其余室内装饰 `[]`。室外 12 个生效：招牌三款 `footfall_weight 500`、`ext_lamp_lantern/sconce` 各 `shop_attraction 300`、`ext_door_mat 100`、`ext_pot_plant 100`、`ext_bench 200`、`ext_bike 100 footfall_weight`、`ext_menu_board 400`、`ext_pot_flower 200 first_purchase_intent`、`ext_drink_barrel 400`；`ext_awning_*`/`ext_window_*` `[]`。`effects` 仅由目录驱动，运行时校验枚举/数值/上限/半径/标签（未知/非法忽略不崩）。
- **聚合规则**：室内按“装饰 rect 边缘到货架 rect 边缘欧氏距离 ≤ radiusCells×16px + 商品 tags 与 targetTags 相交”；同 catalogId 取最高、跨 catalog 相加、按 kind cap（售价 1500/购买权重 2000/耐心 2000）封顶；`priceBonusBps/purchaseWeightBonusBps/patienceBonusBps` 返回封顶后值及 contributions。室外按 catalogId 去重后加总：吸引力 = footfall_weight+shop_attraction，封顶 1500；首购意愿封顶 500；原始分量 `footfallWeightBonusBps/shopAttractionBonusBps` 供面板。
- **有效售价**：`effectivePriceCents = clamp(round(basePriceCents × (10000+priceBonusBps)/10000), shop.retailPriceMinCents, retailPriceMaxCents)`；无加成严格等于基础价；不改 `ShopEconomy.retailPrices`。持久化仍通过既有 `store_order_*`/账本：`ReserveSaleOrderLineCommand.unitPriceCents?` 为可选正整数覆盖（仅用于把有效价写入订单 `lines[].unitPriceCents` 锁价）；缺省按零售价，保持旧调用/旧档兼容；`effectivePrices/describeInterior` 为只读派生调试口径。
- **需求策略选项**（不持久化）：`CustomerDemandPolicy.firstPurchaseIntentMultiplierBps(shopId,offer)`、`patienceMultiplierBps(shopId,offer)` 为可选钩子；`StoreLayoutDemandPolicy` 在 `WeatherSeasonCustomerDemandPolicy` 外层组合：`assess.demandMultiplierBps` 乘 `(10000+购买权重)/10000`；`spawnProbabilityMultiplierBps` 乘 `(10000+吸引力)/10000`；`firstPurchaseIntentMultiplierBps=10000+首购`；`patienceMultiplierBps=10000+局部耐心`；其它透传；暂停/读档/事件天气语义不变。
- **可达性/动态路线**（纯派生，不持久化）：`validateStoreLayoutAccessibility(snapshot,definition,options?)` 网格 16px、BFS 4 邻；净宽阈值：货架/收银/库存/门净空 32px、主通道 64px、路线净空 8px、入口 staging 净空 14px、入口可达 24px、队列间距 ≥32px；新 issue 码 `ACCESS_ENTRANCE_BLOCKED/ACCESS_EXIT_BLOCKED/ACCESS_SHELF_MISSING/ACCESS_SHELF_INTERACTION_BLOCKED/ACCESS_SHELF_UNREACHABLE/ACCESS_QUEUE_BLOCKED/ACCESS_CHECKOUT_UNREACHABLE/ACCESS_STORAGE_UNREACHABLE/ACCESS_DOOR_CLEARANCE_BLOCKED/ACCESS_PATH_TOO_NARROW`；`commitDraft()` 在几何提交后再作可达性门禁（失败不更新 committed/draft）。`buildDynamicCustomerRoute` 输出 `CustomerRouteDefinition`：`nav_<gx>_<gy>` + canonical `customer_entrance/exit/center/west/east/queue_01..` + `shelf_access_*`，默认 1396 点/2598 边；旧静态 canonical 点/边（头/出口/等候/三货架/入口→queue_01）在净空满足时保留，旧存档 `customerSimulation` journey 路径 id 仍可验证；新增 `CustomerStoreSimulation.updateRoute(nextRoute)`（不持久化路径本身；顾客状态/订单/队列保留；存档仍写既有 customerSimulation 字段）。
- **渲染资源约定**：`art/coarse/environment/scene_shop_clean.png`（960×704 RGBA 不透明）；`art/coarse/shop_modules/<catalogId>.png`（9 个 RGBA：3 货架 + 6 装饰）；由 `PixelArtLibrary` 预加载；缺图回退保留；不写存档、不改商品/配置指纹。
- **验证口径**：114 文件 / 809 项自动化；H5 43/43、`errors=[]`；详见 [证据 README](evidence/UI-FOLLOWUP-5-2026-12-25-modular/README.md) 与各任务文档。


---

## TASK-015A/B/C/D 移动/步态/镜头 + 营业状态与非暂停装修（2026-12-25，统一存档 v6 / layout v2）

### A. 统一存档 v6
- `schemaVersion: 6`；新增顶层 `shopOperation: { schemaVersion: 1, state: "open" | "closing" | "closed" }`，严格两字段、未知字段拒绝；无计时器/自动打烊配置/UI 状态。
- `layout` 仍 v2；其余 section 契约不变。新增 `GameSaveSections.shopOperation`、`GameSaveComponentName`、validator cross-domain、restore/re-export 不变式。
- **v5→v6 迁移**：`validateGameSaveSnapshot` 接受 v5 及更早（v1→v2→v3→v4→v5 既有链）；旧档补 `{schemaVersion:1,state:"open"}` 并升 v6；直接 `migrate*ToV5` 函数仍输出 schema v5（供链式/测试），统一校验再升 v6。v5 之前旧档若已带 `shopOperation` 会被严格校验（默认补 open）。
- **closed 一致性**：validator 的 cross-domain 要求 closed 时 `activeCustomers=0, queueLength=0, checkoutActive=false, reservedOrders=0, servingOrders=0, pendingConsultations=0`；否则 `SAVE_CROSS_DOMAIN_INCONSISTENT` 拒绝读取（不静默删顾客/订单/预留）。`stationOccupied`（员工在岗）不算活跃收银，不入此门禁。closing 可带活动顾客/订单读档，运行时继续排空。
- **旧统计兼容**：`customerSimulation.statistics.leftByReason.store_closing` 为 0 时导出省略该键，旧 v1–v5 fixture 严格 round-trip 不受影响；非 0 时写入，旧快照缺键按 0 读取。`lastLeaveReason` 可新增 `store_closing`。
- **仍不存**：暂停令牌、装修草稿/预览/拖拽指针、镜头位置/速度/模式、主角实时速度/加速度/动画相位、编辑令牌；自动保存不写草稿。读档不恢复暂停；新局/读档/切场景镜头跟随主角；装修中固定 layout 视角只在运行态，不入档。

### B. 营业状态与非暂停装修
- `domain/shop/ShopOperation.ts`：状态机与排空纯函数；`GameRuntime` 持有并暴露 `requestShopClosing/cancelShopClosing/reopenShop/tryFinishShopClosing/getShopDrainState`。进入 closing 调 `CustomerStoreSimulation.setSpawningEnabled(false)`，不消费随机；无订单顾客下一分钟走既有 leaving 并记 `store_closing`；有订单/预留/队列继续既有收银/耐心/超时/取消；`CheckoutService` 不重置。
- `interactionMode = gameplay | layoutEditor` 只屏蔽玩家输入/门/交互，不暂停世界；删除 `store-exterior-editor` pause token；手动暂停/后台/切场景暂停语义保持。营业管理弹窗（打烊/开门/装修选择）临时占用 `shop-operation-menu` pause token，关闭即释放；不改变进入/退出装修的手动暂停状态。
- 装修事务沿用 StoreLayout 草稿/确认/取消；取消只回滚草稿，不回滚已流逝时间/工资/房租/事件/库存。

### C. 表现/诊断（不入存档）
- 玩家移动诊断 `GameBootstrap.getPlayerMotionDebugState()`：`timestamp,inputX,inputY,inputMagnitude,targetVelocity,actualVelocity,playerPosition,movedX,movedY,actualDisplacement,blocked,collisionNormal,substeps,animationState,animationFrame,animationRow,animationMoving,cameraCenter,cameraMode,regionId`；`timestamp` 仅诊断用 `Date.now()`，不进入随机/领域/存档。
- `getCameraDebugState()`：mode/center/target/viewport/world/worldRootPosition/deadZonePx；`getShopOperationDebugState()`：state/drain/interactionMode/editorOpen/editorMode/paused/pauseReasons/pendingOpenEditorAfterClose/operationModalOpen。
- 索引/清单：初始化 manifest 中 ROADMAP / DATA_SCHEMA 的哈希随本文档更新；不新增持久配置键，`configFingerprint` 范围不变（manifest 内容变化会按原规则改变指纹）。

### D. 验证
- 全量 117 文件/828 项；`ShopOperationNonPaused.test.ts` 4 项（状态机/排空、真实运行时不暂停与 ≥10 分钟时钟、v6/v5/伪造 closed 拒绝、在途收银 closing 完成 served/金额/快照）；`PlayerMotion.test.ts` 10 项；`CameraRig.test.ts` 5 项。
- H5 见 [UI-FOLLOWUP-6 README](evidence/UI-FOLLOWUP-6-2026-12-25-move-camera/README.md)：真实 10 游戏分钟装修、营业管理/取消/开门、真实备货收银 served 0→1、在途 reserved 打烊后 served 2→3 再 closed；补录旧版 a9204fc 同输入 before/after 并排 GIF、摇杆三档/连续角/贴墙滑动、主角 vs 顾客同屏、三场景+1280×559 镜头，以及完整闭环（closed→加暖灯+拖零食货架→确认价 150→158+SAVE_OK→刷新继续→开门→真实等待 served 0→1、completed 0→1、钱包 86100→87000、库存 100→97，首笔 completed 为移动后零食货架 item_biscuit×3，snack access point 248,310）。未完成项如实列于 TASK-015E/README。

## TASK-024 人物剧情与员工记忆

人物包独立于经营事件 JSON。版本 1 的示例在 assets/resources/events/character_stories.json。CharacterStory.validateStories 要求精确字段且仅接受 1–24 幕。每幕含唯一 id、actor（employee_young_clerk）、place（scene_shop）、minute（当日最早分钟 480–1199）、minTrust 和 maxTrust（−240 至 240）、after（空串或前序幕 ID.选项 ID）、delay（前置后 0–10080 分钟）、text（最多 58 个 UTF-16 单位）、options（1–3 条）。每项有幕内唯一 id、label（最多 10 单位）、trust（−10 至 10）与 leave（0–480 分钟）。ID 为小写英文起始，限小写英文、数字及下划线，总长 1–32。数值均为整数。拒绝未知字段、循环和无效引用。

统一存档 v6 的员工 v1 段增可选 memories。缺失视为 []，空历史省略。最多 256 条 {scene,reply,at,trust,leave}，按绝对游戏分钟排序，场景不重复，不可来自未来。信任由增量求和，返岗取 at + leave 最大值再检查排班。历史保留选择时数值，修改剧情不会重算旧效果。保留已发布 ID。旧构建使用原端口，未承诺反向读入新档。


## TASK-025 店铺网格、货架规格与 north_bay（2026-12-29，全局存档 v6 / layout v3）

### A. 布局快照 v3

- `StoreLayoutSnapshot` 自本轮为 `{schemaVersion:3, unlockedRegions:string[], instances:StoreModuleInstance[]}`；`unlockedRegions` 是已付费扩建区稳定 id 的排序去重数组。新局/`defaultLayout` 为空数组；未知/重复/非字符串 id 拒绝（`LAYOUT_UNKNOWN_EXTENSION`/`LAYOUT_INVALID_EXTENSIONS`）。`StoreModuleInstance` 10 个字段与 v2 相同。
- 稳定 id 的扩建区来自 `default-store-layout.json.extensions`：本轮仅 `north_bay`，`{id,displayName,rect:{x:384,y:576,width:192,height:96},costCents:12000,legacyGranted:true}`（室内零基格列 24..35 / 行 36..41）；`world` 仍 960×704，不开新世界、不移动墙。未解锁时与该 rect 正面积相交的室内模块触发 `LAYOUT_AREA_LOCKED`；该区通行仍按普通地板，不新增固定障碍。
- `default-store-layout.json` 定义 schemaVersion 升 **3**（内置 TS 镜像逐字段同步）；新增 `extensions`；目录音频/前坪/立面/固定区与默认 12 实例不变。`StoreLayoutDefinitions.extensions` 为本轮唯一数据源。
- 稳定问题码新增：`LAYOUT_AREA_LOCKED`、`LAYOUT_UNKNOWN_EXTENSION`、`LAYOUT_INVALID_EXTENSIONS`、`LAYOUT_SHELF_VARIANT_MISMATCH`、`LAYOUT_STOCK_OVERFLOW`、`LAYOUT_STOCK_CATEGORY_MISMATCH`、`LAYOUT_INSUFFICIENT_FUNDS`、`LAYOUT_SETTLEMENT_FAILED`；可达性新增 `ACCESS_WAITING_BLOCKED`、`ACCESS_PLAYER_BLOCKED`；定义校验新增 `LAYOUT_DEFINITION_INVALID_EXTENSION`、`LAYOUT_DEFINITION_DUPLICATE_EXTENSION_ID`；诊断新增 `LAYOUT_V2_TO_V3_MIGRATED`。旧码保留。
- 共享纯几何 `domain/layout/GridSpace.ts` 统一 origin/cellSize/cols/rows、世界↔格（floor，不夹回）、格中心/外接矩形、旋转后占格外接矩形、半格矩形按正面积覆盖格；界面列/行从 1 起。格距仍固定 16（定义校验拒绝其它值），`GridSpace` 支持参数化与局部 6×7 测试，不开放任意格距。

### B. 货架规格与费用（TUNING）

- `StoreModuleCatalogEntry` 新增（货架）：`shelfCapacity`（基础容量，不含等级加成，正整数）、`shelfSpecCostCents`（换型费分，非负整数）、`shelfEnforceCategories`（是否严格按 `productCategories` 限类）、`artKey`（室内美术 key；变体复用基础架）；所有模块新增/统一 `artKey`，默认取 id。原有 3 个默认货架：40 件、0 换型费、`shelfEnforceCategories=false`（保留 024 宽松品类权限），productCategories 照旧。
- 9 个变体目录项（3 容器 × 小/大/专）：小 8×4/24 件/¥30，大 14×5/60 件/¥85，专 10×4/40 件/¥60；每个变体 `shelfContainerId` 同对应原容器、`shelfContainerId` 不新建容器；变体严格按该基础 `productCategories` 限类。占地/交互点/容量见 `default-store-layout.json`；实例换型仅改 `catalogId` 并保留 id、库存、售价、成本与预留。
- `resolveStoreShelfSpecs(snapshot, definition)`（`domain/layout/StoreShelfSpecs.ts`）由布局唯一派生三个容器有效规格：基础容量 + 店铺等级 `shelfCapacityBonus`；默认宽类为 null，变体为配置 categories。`ShopEconomy.createNew` 与 `restore(raw, config, shelfSpecs?)` 都按它创建/校验容器；安装/转移/自动补货/存档还原读同一 `getContainerCapacity`、`isShelfItemAllowed`。
- `StoreEconomy.settleStoreLayout(command, gameTime)`（命令 `{shopId, fees:[{targetId,amountCents}], shelfSpecs:[{containerId,baseCapacity,allowedCategoryIds}]}`）：一个 transact 中校验容量/品类/余额，替换容器容量/品类，写一条 `layout` 账本（`cashDeltaCents=-feeCents`，其它为 0）与 `layout` 交易幂等记录；失败不改任何状态。`StoreLayoutService` 层额外校验；`GameRuntime.commitStoreLayoutDraft` 先纯预检、再提交布局、再结算，异常可 `rollbackCommittedSnapshot`。
- 费用（仅确认时计）：扩建 `north_bay` 12000 分（一次性，成功后持久于 unlockedRegions）；货架换型取目标规格 `shelfSpecCostCents`（小架 3000/大架 8500/专架 6000；换回原架 0）。重复确认无草稿时不扣费；取消/余额不足/容量或品类预检失败不扣费。仓库满不自动转仓/丢弃。

### C. 迁移、存档与兼容

- 全局 `GAME_SAVE_SCHEMA_VERSION` 仍 **6**；`layout` 由 v2 升 v3。`resolveStoreLayoutSectionForSave` / `validateGameSaveSnapshot` 接受合法 v2 布局：`migrateStoreLayoutSnapshotV2ToV3` 保留实例与旧布局所有可摆权，无条件把 `legacyGranted` 扩建区（north_bay）加入 unlockedRegions，不扣费、不改旧档原对象；诊断 `LAYOUT_V2_TO_V3_MIGRATED`（旧全局 v4/v5 时在 `LAYOUT_MIGRATED_DEFAULT_APPLIED` 后再加一条）。旧 v2 原文、旧 v3/v4/v5 读档链与分区回退（exterior 单独回退）保留；未知字段、未知扩建区、重复 id 仍拒绝。
- `validateGameSaveSnapshot` 恢复顺序：验证布局 → `resolveStoreShelfSpecs` → `ShopEconomy.restore(..., shelfSpecs)` → 布局效果/售价/动态路线/区域；因此旧档的库存快照无需新增字段即可用“该档布局的容量/品类”重建与校验（库存超出新规格/不符品类会在读档时拒绝）。`ShopEconomy` 快照 schema 仍 1，容器仍 `{containerId,kind,records}`；容量/品类不持久化为第二份真源。
- 存档不保存草稿/preview/网格选择/撤销栈；网格 overlay 为编辑期表现节点，关闭即销毁。`GameRuntime.commitStoreLayoutDraft` 为编辑器确认统一入口（`commitDraft` 代理）；提交后统一 `reconcileStoreLayoutAfterCommit`（碰撞/交互/动态顾客路线/玩家安全站位回退），并沿用 autosave。玩家当前脚位由可达性预检（AABB 与入口通道）保护；员工工作位沿用收银台 accessPoint/队列的 64px 通道保护，不读排班请假。
- 兼容边界：新档（v3）不被旧构建反向读取；旧 v2 档可读并升级，原文不变；默认 3 架与 12 默认实例、默认 40 容量/宽类与原 024 行为一致。`configFingerprint` 范围未改（layout 仍不参与指纹）；正式布局直达 34 目录项但默认布局不变。

### D. 验证（2026-12-29）

- `vitest` 125 文件 / 895 项（新增 GridSpace 5 + ShopGridLayout025 12；旧测试按 v3 迁移语义更新）；`tsc tsconfig.core.json` / `tsconfig.json` 均 0；内容 3/3；event-studio schema 56/56；Cocos Creator 3.8.8 `build Task (web-mobile) Finished`。H5 桌面 19/19、844×390 触屏 19/19、老街店外 9/9；步骤/截图/错误与限制见 [证据 README](evidence/TASK-025/README.md)。证据视频仅本地、未入库。

## TASK-027B · 显式粗格新局存档（核心可选接口）
- 旧布局 section v1/v2/v3 和外层统一存档 v1–v6 继续按旧定义/既有迁移规则读取，既有 v3 不自动改几何。
- 新局明确选取 `roomProfile: "coarse80-v1"` 时写布局 section v4，外层统一存档 v7；字段为 `{ "schemaVersion": 4, "roomProfile": "coarse80-v1", "instances": [...], "unlockedRegions": [] }`。其它业务 sections、商品/容器/实例稳定 ID、金额及配置指纹契约不变。外层不同版本阻止旧 v6 读档器吞掉未知 layout v4 再回退默认布局。
- v7 必须有明确 layout v4/profile，v1–v6 拒绝粗格 marker；任何 v4/profile 无效形状、未知位置/重叠、布局不可达均拒绝，不使用旧分区恢复策略。实际 room profile 由同一旧 catalog 派生；几何布置数据严格匹配 80px 基础格，而存档 gridX/Y 保持 canonical 16px 整数：col,row = (gridX-10)/5,(gridY-2)/5。室内 8×7，north_bay 解锁至 8×8；外部不变。
- 新局通过显式 opt-in 创建，历史游戏和旧用户存档不被修改。旧布局转换接口仅为纯预览，需另行审核旧局在途状态，成功前不得写入。UI 使用 placementGrid / placement footprint 和 canonical 放置转换，不猜坐标版本。

## TASK-029A · 物理员工新局存档（单员工）
- 明确选择 coarse80-v1 + physical-v1 的新局使用统一存档外层 v8；layout 仍为 v4，employee section v2，原稳定 employeeId、task、shift、lastProcessedMinute、lastRestockMinute、nextRestockSequence、memories 保留。
- v2 新增 work: `{ mode:"physical-v1", phase, position:{x,y}, route:[{x,y},...], targetShelfId:string|null, remainingMinutes:number }`。position 与 route 均为真实地面世界坐标（非屏幕投影）；route 为尚未走完的路径，服务阶段正好位于实际目标，取放2分钟、收银准备1分钟、移动80px/游戏分钟。走动轨迹、动画相位与 motionRevision 为瞬态呈现，不写存档。
- v8 必须使用 coarse v4 布局及 physical v2 员工；旧 v1–v7 + employee v1 不自动迁移。v8 路线、脚点、岗职、阶段、目标、计时、存档时收银占用和补货序号一致性严格校验，不默认清空、不重放历史交易。恢复阶段不执行收银 leave/enter 或自动补货。

## TASK-047 可调后仓（显式 v21，2026-12-31）
继承 v20 采购、日常经营、员工、装备及设施各 section，新增 `flexibleBackroom` 计划 schemaVersion:1，mode: flexible-backroom-v1，zoning:{boundaryRow,doorCol,publicUses}，racks/rest 各记录唯一稳定标识、kind、col、row、rotation，nextSerial 单调递增。外层 schemaVersion 必须为21；主备槽 town_shop.save.flexible-backroom.main.v1 / town_shop.save.flexible-backroom.backup.v1。真实仓容由合法架 proof 导出；已购设施与唯一经济收据一致、验证库存不超过容量及实体路径。旧 v17/18/20 未迁移。
