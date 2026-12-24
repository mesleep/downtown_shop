# TASK-012B 真实门、门传送、门点击/E 交互与批发柜台

- 状态：**IMPLEMENTED_PENDING_REVIEW**（自动化 + H5 实机完成；待用户验收）
- 日期：2026-12-25；优先级 P0；依赖：[TASK-012A](TASK-012A-TOWN.md)

## 背景与目标
用户反馈：进货的地方不要只是一个按钮，要有“门”之类的传送入口；自店/外部也要真实建模与直接交互。旧版旧街用屏幕边缘“[E] 前往…”作为主入口，没有门对象与点击/触摸。本任务将 exits 升级为真实门对象，门成为室外/室内主要入口；批发采购由室内真实柜台触发。

## 数据与契约
- 新纯领域模块 [DoorPortal.ts](../../assets/scripts/domain/world/DoorPortal.ts)：
  - `DOOR_APPROACH_GAP_PX=16`、`DOOR_MIN_CLICK_WIDTH=64`、`DOOR_MIN_CLICK_HEIGHT=72`、`DOOR_CLICK_APPROACH_WIDTH=64`、`DOOR_CLICK_APPROACH_HEIGHT=40`。
  - `getDoorVisualRect(door)`：按 `facing` 从站位锚点偏移 16px；`getDoorClickRect(door)`：至少 64×72 并包含锚点附近 64×40 接近区；`pointHitsDoor`、`isPointInWorldRect`、`normalizeLegacyExit/normalizeLegacyRegionDoors`（旧 exits→doors 兼容）。
- `DoorDefinition`：`{id,x,y,width,height,facing:"up"|"down"|"left"|"right",artId,prompt,targetRegionId,targetSpawnId,targetDoorId,interactionRadius,enabled}`。`x,y` 为门前站位/交互锚点（world y-up），`width,height` 为门可视/点击尺寸。
- 四扇真实门（world）：
  | id | 区域 | 锚点 | 尺寸/朝向 | prompt | 目标 |
  |---|---|---|---|---|---|
  | `street_to_shop` | 老街 | (704,880) | 64×80 up | 进入小城杂货店 | scene_shop / shop_from_street / shop_to_street |
  | `street_to_market` | 老街 | (1344,400) | 64×80 up | 进入农贸批发部 | scene_market / market_from_street / market_to_street |
  | `shop_to_street` | 杂货店 | (480,104) | 64×64 down | 回到老街 | scene_old_street / street_from_shop / street_to_shop |
  | `market_to_street` | 农贸市场 | (104,416) | 64×64 left | 回到老街 | scene_old_street / street_from_market / street_to_market |
  均为 `enabled:true`，目标门互指；`street_to_*` 交互半径 52，室内 56。
- `RegionDefinition.exits` 由 doors 派生（`exit.position=门锚点`，`displayName=目标区域展示名`，`prompt=门短提示`），旧 exit id 与 `WorldNavigation.transitionToExit` 继续可用。
- `WorldNavigation`：按 door/exit id 切场景；禁用门 `DOOR_DISABLED`；目标区域未知、出生点缺失/越界/压障碍 `INVALID_TRANSITION_TARGET`（移动前校验，位置不变，无暂停泄漏）；加载失败 `SCENE_LOAD_FAILED` 回滚。
- `InteractionTarget`：门候选带 `prompt/doorId`；`getInteractionPrompt(scene_exit)=prompt`；supplier prompt 改为“在批发柜台采购”；notice 保持“查看公告栏”。
- **表现层**（root）：
  - 不再绘制屏幕边缘`→ 地名`或中央大号`[E] 前往…`门提示；门附近显示金色门框高亮 + 门边小胶囊 `E  进入小城杂货店` / `E  进入农贸批发部` / `E  回到老街`；离开范围自动消失。
  - 点击/触摸门（鼠标、触摸共用 `TOUCH_END`/`handleDoorPointer`）需在门前交互半径内（r+12 容差）；走远点门会提示“走近门口再交互：…”，不瞬移。
  - `E` 键/虚拟交互按钮和门点击走同一门 action；内外门对互指，返回落在对应门外出生点。
- **批发柜台**：`scene_market` 中央 `procurement_desk` 与 `supplier_market` 显示名改为“批发采购柜台”；玩家走到柜台前点击柜台或按 E 打开现有采购 UI；供应商/采购逻辑未改；`ShopUiController`/经济/存档业务未改。柜台点击由 `handleWholesaleCounterPointer` 处理（世界交互点周围 200×118 热区，需在附近）。
- **测试**：`DoorPortal.test.ts`（14）、`TownDistrictMap.test.ts` 部分、更新 `WorldNavigation/RegionRegistry/config` 测试；全量通过数见证据 README。

## H5 实机（1280×720 设备视口；Creator 预览 canvas 1280×673，见证据说明）
- `town-01-shop-interior-return-door.png`：店内真实回街门+门垫+小提示“E 回到老街”；按 E → 老街 `street_from_shop`。
- `town-02-street-spawn-near-shop-door.png`：老街 `street_from_shop`，真实自店立面/门/高亮/小提示“E 进入小城杂货店”；中央大号提示为空。
- `town-03`：点击门（鼠标）→ 进入自店；`town-04/05`：真实键盘走到中央十字与批发部门前；点击批发部门 → 市场。
- `town-06/07/08`：市场回街门、走到批发柜台、**点击柜台**打开现有“农贸市场·批发采购”UI。
- `town-09`：从市场室内门点击返回老街 `street_from_market`。
- `town-11-touch-door-entered-shop.png`：CDP 真实触摸事件 `touchStart/touchEnd` 点自店门 → 进入店内（`h5/touch-run.json`）。

## 已知边界
- 旧版 `exits` 仅用于兼容数据/旧测试夹具；新 locations 仅写 `doors`。
- 未实现场景切换淡入淡出动画（门点击/传送立即可用，无黑屏/无位置回原点；加载失败保持原场景回滚）。
- 真实旧 v4 存档因本轮 locations/配置变化产生新 `configFingerprint`，按既有 011A 规则会被拒绝（不绕过指纹）；v4→v5 迁移在 Node 夹具测试覆盖，见 TASK-012D/DATA_SCHEMA。
