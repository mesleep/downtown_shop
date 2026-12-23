# 世界事件示例（内置三例）

> 机器可执行源：[assets/resources/events/world_events.json](../../assets/resources/events/world_events.json) 与 [DefaultWorldEventPack.ts](../../assets/scripts/application/events/DefaultWorldEventPack.ts)（两者内容必须一致，测试 `WorldEventValidator.test.ts` 校验 JSON 与内置包相等）；Event Studio 初始 3 示例与运行时同步。完整语义见 [EVENT-SYSTEM-DESIGN](EVENT-SYSTEM-DESIGN.md) / [EVENT-AUTHORING-GUIDE](EVENT-AUTHORING-GUIDE.md)。

包：`{ "schemaVersion": 1, "packVersion": "1.0.0", "events": [ ... ] }`

## 1. `event_summer_heat_001` 持续高温（weather，priority 60）

- 触发：scheduled，`summer`，`dayRange:[1,3]`，`startMinuteOfDay:480`，无附加条件 → **夏季第1日08:00**（绝对分钟 40800；夏季从 dayIndex28 起）。
- 持续：`durationMinutes:4320`（72 小时/3 天）→ **夏季第4日08:00**（45120）结束；`cooldownDays:7` → 冷却至 55200。
- 效果：`category_demand_multiplier` `category_drinks` `1.3` → 顾客类别选择权重饮料 ×1.30，到期恢复 ×1.00。
- tags：`summer, weather, market`；visuals：`icon_event_heat` / `event_summer_heat`。

```json
{
  "schemaVersion": 1,
  "eventId": "event_summer_heat_001",
  "name": "持续高温",
  "category": "weather",
  "description": "连续高温让镇上居民更想喝冷饮，饮料类需求上升；三天后天气恢复。",
  "priority": 60,
  "durationMinutes": 4320,
  "trigger": { "type": "scheduled", "season": "summer", "dayRange": [1, 3], "startMinuteOfDay": 480, "conditions": [] },
  "effects": [ { "type": "category_demand_multiplier", "targetId": "category_drinks", "value": 1.3 } ],
  "tags": ["summer", "weather", "market"],
  "cooldownDays": 7,
  "visuals": { "icon": "icon_event_heat", "background": "event_summer_heat" }
}
```

## 2. `event_spring_rain_001` 连续阴雨（weather，priority 40）

- 触发：scheduled，`spring`，`dayRange:[8,10]`，`startMinuteOfDay:480` → **春季第8日08:00**（10560）。
- 持续：`durationMinutes:2880`（48 小时/2 天）→ **春季第10日08:00**（13440）；冷却 3 天至 17760。
- 效果：`shop_footfall_multiplier` `shop_main` `0.65` → 到店生成概率 ×0.65，雨停恢复 ×1.00（员工/已有顾客不因此被冻结或清空）。
- tags：`spring, rain, footfall`；visuals.icon：`icon_event_rain`。

```json
{
  "schemaVersion": 1,
  "eventId": "event_spring_rain_001",
  "name": "连续阴雨",
  "category": "weather",
  "description": "连着两天阴雨，街上行人变少，来店客流下降；雨停后客流恢复。",
  "priority": 40,
  "durationMinutes": 2880,
  "trigger": { "type": "scheduled", "season": "spring", "dayRange": [8, 10], "startMinuteOfDay": 480, "conditions": [] },
  "effects": [ { "type": "shop_footfall_multiplier", "targetId": "shop_main", "value": 0.65 } ],
  "tags": ["spring", "rain", "footfall"],
  "cooldownDays": 3,
  "visuals": { "icon": "icon_event_rain", "background": "event_spring_rain" }
}
```

## 3. `event_school_sports_001` 学校运动会（town，priority 55）

- 触发：scheduled，`spring`，`dayRange:[5,5]`，`startMinuteOfDay:480` → **春季第5日08:00**（6240）。
- 持续：`durationMinutes:720`（12 小时）→ **春季第5日20:00**（6960）；冷却 5 天至 14160。
- 效果：`customer_spawn_multiplier` `shop_main` `1.5` `archetypeId:"customer_student"`（仅学生原型生成权重×1.5；整体概率不变）＋ `category_demand_multiplier` `category_drinks` `1.25` ＋ `category_demand_multiplier` `category_snacks` `1.15`。结束全部恢复；与实际分类对应，未伪造“运动用品”。
- tags：`spring, school, sports`；visuals.icon：`icon_event_sports`。

```json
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
```

## 4. 预期时刻/倍率与验证证据

| 事件 | 生效窗口中点已验证倍率 | 到期后 | H5 实测（预览 1280×720，统一服务推进时间） |
|---|---|---|---|
| 运动会 | 饮料 12500 bps；零食 11500；学生权重 15000；整体生成 10000 | 全 10000 | 春5日08:00 横幅“学校运动会 · 剩11时58分”→20:00 消失；history endedAtMinute 6960；冷却至14160；存档/重开恢复后剩 673 分钟继续到期 |
| 阴雨 | 到店生成 6500 bps | 10000 | 春8日08:00 横幅“连续阴雨 · 剩1天23时”→春10日08:00 恢复；endedAtMinute 13440；冷却至17760 |
| 高温 | 饮料类别 13000 bps | 10000 | 夏1日08:00 横幅“持续高温 · 剩2天23时”→夏4日08:00 恢复；endedAtMinute 45120；冷却至55200 |

H5 实测截图：[h5-06 运动会](../evidence/TASK-009/h5-06-event-school-sports.png)、[h5-07 高温](../evidence/TASK-009/h5-07-event-summer-heat.png)、[h5-08 阴雨](../evidence/TASK-009/h5-08-event-rain.png)。隔离试跑：Event Studio 三示例时间线 97/73/37 行；测试 `tests/integration/events/WorldEventRuntime.test.ts`（5 项，含重叠不同到期/随机确定性/统一存档恢复）。
