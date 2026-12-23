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

> 本节为**增补**：以上 TASK-012A 的 v1 历史契约、字段语义与既有 section 校验保持不变；自 2026-12-23 起当前统一存档为 **schemaVersion 2**（加法升级），v1（V0.2 Alpha）仍可读并在内存中升级。事件系统契约（共享给 Event Studio 与运行时）首次正式化。完整设计语义/限制见 [EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md)；任务记录见 [TASK-008E](tasks/TASK-008E.md)、[TASK-009C](tasks/TASK-009C.md)。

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

### D. 版本规则（2026-12-23 口径）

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
