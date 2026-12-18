# TASK-004 — 配置注册、内容加载与数据校验系统

| 字段 | 内容 |
|---|---|
| 任务 ID | TASK-004 |
| 状态 | **DONE**（2026-12-18 项目架构师审查通过并接受；本次验收基于交付报告，尚未直接查看本地源码。微信最终构建触摸全路线/后台/失焦的平台回归缺口不作为阻塞，转入 TASK-006 完整经营交互验收时统一补测） |
| 日期 | 2026-12-17～18（Asia/Hong_Kong；最终构建 2026-12-17 23:56:58，H5 回归跨至 12-18 00:xx） |
| 前置 | TASK-001A/B/C、TASK-002、TASK-003 DONE；架构师于 2026-12-17 验收 TASK-003 后正式下发/授权 TASK-004 |
| 授权来源 | “游戏开发入门建议”架构师对话；完成后回传审查，暂不进入 TASK-005 |

## 1. 目标与范围

建立数据驱动配置基础设施：manifest 统一入口、真实 JSON 配置、unknown→校验→只读注册表、跨配置引用、Cocos resources 适配、启动前加载/失败提示/安全重试、地图从生产 TS 硬编码迁移为 JSON、内容扩展实验、可运行内容校验命令及 H5/微信回归。未实现采购/资金扣减/库存/订单收银/NPC/剧情事件/天气生成/编辑器/在线更新/完整存档，不进入 TASK-005。

## 2. 实际配置文件及记录数量

目录 `assets/resources/configs/`，全部 JSON 由 Creator 3.8.8 导入并生成相邻 `.meta`：

| 文件 | 记录/内容 | 数量 |
|---|---|---:|
| manifest.json | schemaVersion 1、contentVersion 0.1.0、7 个 collections | 7 集合 |
| balance.json | 初始第1天08:00、日历1440/28/4/春夏秋冬、625ms/游戏分钟、初始资金300000分、移动128世界单位/秒、tile32、碰撞半宽14/半高10、初始区域scene_shop、出生点shop_start、初始随机种子2654435769 | 1 balance |
| categories.json | category_drinks 饮料、category_snacks 零食、category_food 食品、category_stationery 文具 | 4 |
| items.json | 十种商品，见下 | 10 |
| suppliers.json | supplier_market 农贸市场批发商，regionId scene_market、interactionPointId supplier_market、供应十种 | 1 |
| equipment.json | equipment_basic_checkout 基础收银台、equipment_qr_payment 扫码支付设备（仅静态定义） | 2 |
| shop_levels.json | level1 街边小卖部、level2 社区杂货店（校验支持1..8数据能力） | 2 |
| locations.json | scene_shop 杂货店、scene_old_street 老城街道、scene_market 农贸市场 | 3 |

十种商品（ID、名称、类别、进价/参考售价分）：`item_bottled_water` 瓶装矿泉水/饮料/110/150；`item_spicy_snack` 辣条/零食/65/100；`item_instant_noodle` 袋装方便面/食品/185/250；`item_potato_chips` 薯片/零食/300/400；`item_biscuit` 饼干/零食/210/300；`item_gel_pen` 中性笔/文具/90/150；`item_exercise_book` 作业本/文具/60/100；`item_boxed_milk` 盒装常温奶/饮料/210/300；`item_eraser` 橡皮/文具/60/100；`item_chewing_gum` 口香糖/零食/100/150。全部 `unlockShopLevel:1`、`requiredEquipmentIds:[]`、`supplierIds:["supplier_market"]`、`shelfType:"general"`、`shelfLifeDays:null`、季节/节日空数组、`assetKey:"placeholder_item"`。定义不保存库存/实际零售价。

## 3. 模块与加载/注册机制

```text
assets/scripts/
├── domain/config/
│   ├── ConfigTypes.ts       # manifest/balance/item/category/supplier/equipment/shop level 契约与集合名
│   ├── ConfigValidator.ts   # 结构化 issues、manifest/各集合/跨引用校验、原子构建
│   └── ConfigRegistry.ts    # GameConfigRegistry 只读深冻结查询
├── application/config/
│   ├── ConfigSource.ts      # loadCollection(name):Promise<unknown>
│   └── LoadGameConfig.ts    # manifest→仅列出的集合→buildGameConfigRegistry
├── infrastructure/config/CocosConfigSource.ts # resources.load('configs/<name>',JsonAsset)
├── presentation/config/ConfigStatusView.ts    # 加载/错误/安全重试界面
├── bootstrap/{GameRuntime,GameBootstrap}.ts   # 只加载一次配置、配置就绪才启动世界/时钟
├── application/session/GameSession.ts         # createNew 显式要求 balance 派生的全部参数
├── application/world/WorldNavigation.ts       # 显式要求速度与初始位置
└── domain/world/RegionDefinition.ts           # 原区域注册/校验继续复用（DefaultRegions.ts 已删除）
tests/fixtures/config/ProductionConfigFixture.ts # 测试/工具从真实 JSON 读取并构建，显式提供默认测试参数
tests/unit/config/{contentFiles,ConfigValidation,RuntimeConfig}.test.ts
```

- `LoadGameConfig.execute()` 先 `loadCollection("manifest")`，`validateConfigManifest` 校验版本/语义版本/已知集合/无重复/必要集合齐全，再仅读取清单集合。读取失败为 `COLLECTION_LOAD_FAILED`（collection/文件、原因），manifest 失败为 `MANIFEST_LOAD_FAILED`；任何错误抛 `ConfigValidationError`，不返回部分注册表。
- `buildGameConfigRegistry(manifestRaw, rawCollections)` 是纯同步校验入口（测试/工具可复用）：解析/校验 balance→categories/items/suppliers/equipment/shop_levels→locations（tileSize/collision 从 balance 注入后复用 RegionRegistry）→跨引用；全部通过后 `new GameConfigRegistry` 复制/深冻结并建立 Map 索引。未知输入不被 `as` 假定合法。
- `GameConfigRegistry` 查询：getManifest/getContentVersion/getBalance/getCategories/getCategory/getItems/getItem/getItemCount/getSuppliers/getSupplier/getEquipment/getEquipmentById/getShopLevels/getShopLevel/getRegions/getRegion/getRegionRegistry；返回对象/数组深冻结，修改尝试抛错，查询不改变内部状态。
- `GameRuntime.getOrLoad(source)`：若已有 current 直接返回；并发共享同一次 loading；失败不缓存 current，可重试；成功用 `config.getBalance()` 显式构造 `GameSession.createNew({calendarConfig,timeSpeed,initialTime,randomSeed})` 与 `WorldNavigation(session, config.getRegionRegistry(), {moveSpeedUnitsPerSecond, initialLocation})`，配置注册表/会话/导航跨场景同实例。生产运行不使用 Node fs。
- `GameBootstrap` 异步加载配置期间仅创建 `ConfigStatusView` 显示“正在加载配置…”，runtime 未就绪时 update 直接返回，不启动时钟/世界；失败显示 `配置加载失败` + 结构化 issues 文本 + “重试加载配置”按钮，仅 runtime 尚未创建时可重试；成功后销毁状态视图才装配 WorldView/输入/HUD。HUD 读取 session/config，显示 `内容 v0.1.0 · 商品 10`。无运行中热重载。

## 4. 校验规则与错误示例

`ConfigIssue {collection, recordId?, fieldPath, code, message}`；`ConfigValidationError.message` 每行包含集合/记录/字段/code/原因。覆盖：

- manifest/集合 schemaVersion 必须1（`UNSUPPORTED_SCHEMA_VERSION`）、contentVersion 语义版本（`INVALID_CONTENT_VERSION`）、未知/重复/缺失集合（`UNKNOWN_COLLECTION`/`DUPLICATE_COLLECTION`/`MISSING_COLLECTION`）、集合加载失败。
- 基础对象/数组、必填字符串/ID格式 `/^[a-z][a-z0-9_]*$/`、同类型唯一 ID、金额非负安全整数（`INVALID_MONEY`）、正整数数量/天数、枚举（季节/kind/type/shelfType 等）、数组无重复。
- 平衡：初始时间合法（dayIndex非负、minuteOfDay在日历范围）、日历 parseCalendarConfig、时间速度正安全整数且≤3600000、资金非负安全整数、速度正有限≤10000、tile正且8..1024、碰撞半宽高正整数且不超tile、初始区域/出生点 ID、种子1..0xffffffff。
- 跨引用：商品 categoryId 存在（`UNKNOWN_CATEGORY_REFERENCE`）、supplierIds 存在（`UNKNOWN_SUPPLIER_REFERENCE`）、requiredEquipmentIds 存在（`UNKNOWN_EQUIPMENT_REFERENCE`）、unlockShopLevel 存在（`UNKNOWN_SHOP_LEVEL_REFERENCE`）；供应商 regionId 存在、interactionPointId 存在于该区域且 type=supplier、itemIds 存在且与商品 supplierIds 双向一致；balance 初始区域/出生点存在。
- locations 结构校验后交 `RegionRegistry`：重复 region id/sceneName、障碍越界、出生点越界或碰撞障碍、出口未知区域/出生点、重复出口/交互 id、半径/坐标非法等统一 `INVALID_REGION_REGISTRY`，message 保留具体原因。
- 错误示例（测试断言）：`items[item_bottled_water].basePurchasePriceCents INVALID_MONEY`；`items[item_bottled_water].categoryId UNKNOWN_CATEGORY_REFERENCE`；`items[...].supplierIds UNKNOWN_SUPPLIER_REFERENCE`；`locations INVALID_REGION_REGISTRY` 含 `scene_missing`/inside obstacle。

## 5. 地图数据迁移结果

- 删除生产 `assets/scripts/domain/world/DefaultRegions.ts` 与 `.meta`，将三张已验收地图完整迁移至 `locations.json`：区域 ID/名称、场景名、宽高、所有墙/建筑/货架/摊位/采购点矩形、出生点、出口目标/出生点/半径、交互 ID/type/位置/半径、显示名等；`tileSize`/碰撞半宽高只在 balance，由校验器注入 RegionDefinition。
- 正式布局与 TASK-003 第3节完全相同（shop 960×704、OldStreet 2048×1024、Market 1344×832；出生点、出口、交互坐标/半径不变）。`RegionRegistry` 原校验逻辑继续使用，TASK-003 全部移动/交互/镜头测试改为从真实 JSON fixture 显式初始化并继续通过。
- C14 fixture 实验：仅深拷贝修改 shop `shelf_snacks` 障碍 x 140→160、`shop_shelf_snacks` 交互点 (250,390)→(250,300)，通用碰撞在相同输入下由被挡(停410)变为可走到 y454，新交互点在(250,300)命中旧配置不命中；生产地图未改。证明未来改货架/交互位置只改配置，不修改移动/镜头/交互算法。

## 6. 内容扩展实验与自动化结果

- C13 实验 A：仅测试 fixture 深拷贝新增 `item_pencil`（铅笔、category_stationery、进价50、参考售价100、解锁1、supplier_market）并同步供应商 itemIds；无需改商品系统代码，校验通过、`getItem("item_pencil")` 可查询、itemCount 10→11、供应商包含；正式数据仍10、正式注册表无 pencil。
- 最终实际命令（项目根）：
  - `npm.cmd run typecheck:core` → 退出码 **0**。
  - `npm.cmd run test:core` → 退出码 **0**，**12 个测试文件、83/83 通过**（原65项全部保留，新增 config 18项：contentFiles3 + ConfigValidation13 + RuntimeConfig2）。
  - `npm.cmd run validate:content` → 退出码 **0**，读取实际 resources/configs JSON，**3/3 通过**（通过 Vitest 工具链实现，无新依赖）。

| 验收 | 实际覆盖/结果 |
|---|---|
| C01 | 正式 manifest + 实际 resources/configs 全部集合 build 成功，contentVersion 0.1.0，通过 |
| C02 | 7 集合加载/解析/注册：4类别、10商品、1供应商、2设备、2等级、3地图，通过 |
| C03 | 内存 ConfigSource 缺 items 文件 → ConfigValidationError issues 含 collection items/COLLECTION_LOAD_FAILED，不返回残缺注册表，通过 |
| C04 | manifest schemaVersion=2 与集合 schemaVersion=2 均 UNSUPPORTED_SCHEMA_VERSION，通过 |
| C05 | 复制 item_bottled_water 记录 → DUPLICATE_ID，通过 |
| C06 | categoryId=category_missing → UNKNOWN_CATEGORY_REFERENCE，通过 |
| C07 | supplierIds=[supplier_missing] → UNKNOWN_SUPPLIER_REFERENCE，通过 |
| C08 | 金额 -1/1.5/"110"/null → INVALID_MONEY，通过 |
| C09 | requiredEquipmentIds equipment_missing → UNKNOWN_EQUIPMENT_REFERENCE；unlockShopLevel 99 → UNKNOWN_SHOP_LEVEL_REFERENCE，通过 |
| C10 | 出口 targetRegionId=scene_missing → 复用 RegionRegistry 的 INVALID_REGION_REGISTRY（locations），通过 |
| C11 | 出生点放到货架内/边界外 → INVALID_REGION_REGISTRY，通过 |
| C12 | 注册表返回数组/对象/嵌套数组冻结，push/改名抛错且原值不变，通过 |
| C13 | fixture 新增铅笔无需改业务代码，商品数10→11、可查询、正式不变，通过 |
| C14 | fixture 改货架/交互点后通用碰撞/交互用新位置、正式不变，通过 |
| C15 | 修改 fixture balance 时间500ms/速度200 → 新 session 读取500ms、导航读取200，500ms推进1游戏分钟，通过 |
| C16 | 第二次/场景切换 getOrLoad 使用会抛错的 source 仍返回同一 runtime/config/session/navigation，不重新加载，通过 |
| C17 | 配置金额非法导致 getOrLoad reject ConfigValidationError，GameRuntime.peek() 仍 null（不创建不完整世界），通过 |
| C18 | 原 TASK-002/TASK-003 全部有效测试保留并通过（48+17旧+18新=83），通过 |

## 7. H5 与微信模拟器回归

### 7.1 H5（Chrome，最终代码真实 JSON，16:9 全屏）

- 启动成功：先加载配置后出现世界/HUD，`内容 v0.1.0 · 商品 10`，日期第1年春季第1天、08:51、Running、RNG xorshift32-v1、625ms/分钟、暂停按钮；真实 JSON 三图布局显示正常。时钟正常推进。
- **真实 JSON 全路线**：08:51 从杂货店出生→S 到门口→E 进老城街道09:32（内容版本/商品数仍10）→D 沿街到东口→E 进农贸市场10:30→S/D 到中央采购点→E 显示「市场采购点」占位11:04→A/W/A 到西口→E 回老城街道→A 到西口→E 回杂货店12:23。三图往返、碰撞/镜头/交互保持；HUD 内容版本/商品数在场景切换后不变，时间连续未重置（未重新加载配置/重建会话）。
- **后台恢复**：控制在一个不间断截图窗口内，Chrome 最小化10s再恢复；HUD 14:19→14:27，仅+8游戏分钟；正常前台10s按625ms/分钟约+16分钟，最小化期间不补算（只计算前台可见时段）。TASK-002/003 的后台路径保留并已补齐最终构建回归。
- **窗口失焦输入清理**：Canvas 聚焦后按住 D650ms（角色向右移动，HUD 15:00），用 CUA 激活 Creator 使 Chrome 真实失焦1.2s，再释放D；恢复 Chrome 后等待2.2s，角色位置与失焦后一致，无残留移动；时间继续（15:14）。证明 blur 清空 held 输入且恢复不继续。
- H5 暂停/摇杆等 TASK-003 已验证路径未改输入/移动逻辑；本次回归未重复做桌面摇杆触摸/暂停按钮点击，但自动/微信启动显示暂停按钮正常。

### 7.2 微信最终构建与模拟器

- Creator 3.8.8 Build 最终 **2026-12-17 23:56:58 success**；`assets/main/config.json` 含 `Market.scene`、`OldStreet.scene`、`scene.scene` 三项；`assets/resources` bundle 已生成并含真实配置 JSON（balance/items/suppliers/locations 等 import 资源；`manifest` 等）。`game.json` `deviceOrientation:landscapeRight`。本机忽略的 `build/wechatgame/project.config.json` 重设 `libVersion:"3.15.3"`、官方测试号 `wx7cd3c41341aab1e9`。
- 清除项目专属 `WeappCompileCache/d42666d1...` 并重启 DevTools 2.02.2612010（iPhone12/13横屏）后：游戏启动成功，HUD 显示 `内容 v0.1.0 · 商品 10`、Running、08:42 起推进到09:xx/10:xx；真实 JSON 地图/玩家/摇杆/交互按钮正常；Console 0红error、1已知非阻塞warning。证明微信生产包真实读取 resources JSON，不只是 H5。
- **未完成项**：TASK-004 最终构建的微信触摸全路线/暂停/后台/失焦未完成复验。本次会话中 CUA 窗口级鼠标输入对多次重启后的微信 DevTools 模拟器不再送达（`mouseMove` 返回 window-message/systemPointerMoved:false；摇杆/交互按钮/暂停按钮及 Space 均未进入游戏；Ctrl+R 可触发重编译、游戏时间正常推进，说明是输入注入路径而非游戏启动失败）。TASK-003 最终构建曾用同法完成触摸全路线，但架构师要求 TASK-004 再回归，故不把旧结果当作本任务已通过。需要可用鼠标/触摸输入的桌面会话补测或人工补验；真机仍未验证。

## 8. 遗留、Git 与待确认

- **架构师验收**：2026-12-18 架构师在“游戏开发入门建议”对话中回复 TASK-004 审查通过并接受为 **DONE**，认可配置系统实现商品/地图通过修改 JSON 扩展而无需修改通用业务算法、83 项测试通过、配置资源在微信小游戏中的实际加载已验证；验收基于交付报告，尚未直接查看本地源码。架构师明确微信模拟器输入注入失败属于尚未完成的平台回归验证、目前不作为阻塞项，加入待办并在 TASK-006 完整经营交互验收时统一补测；随后正式下发并授权 TASK-005，暂不进入 TASK-006。
- 遗留：微信 TASK-004 最终构建触摸全路线/暂停/后台/失焦待 TASK-006 完整经营交互验收统一补测；真机安全区/性能未验证；H5 桌面60FPS不外推；没有完整存档/热重载。`GameSession.createNew` 新签名只影响装配/测试；旧 SessionSnapshot v1 恢复测试继续通过且运行中会话不会因新配置改变速度。
- Git：唯一提交仍为 A 基线 `926a2e1ba2c4a50e16f309fc2561a0bca95b47c1`，无新 commit/push。TASK-003 验收后、TASK-004 开始前已记录 staged tree **`91f5649ee9faeb35583cc81263182e977dda9f07`**（100 staged、无 unstaged/untracked；TASK-003 报告提交时 tree c4bc78...，之后仅补写 DONE 验收状态形成该树）。TASK-004 修改在工作区，完成后统一暂存供审阅；未 reset/clean/覆盖旧暂存，未改全局 Git 身份，不 push。
- **待架构师确认**：TASK-004 已验收 DONE；TASK-005 已获正式授权。Git 提交及提交信息仍待用户明确。

## 9. 人工验收步骤

1. 运行 `npm.cmd run validate:content`、`npm.cmd run typecheck:core`、`npm.cmd run test:core`，预期退出0、内容3/3、83/83。
2. Cocos Creator 3.8.8 打开工程确认 resources/configs 8 JSON 与 metas；Browser 预览应显示内容v0.1.0·商品10，时间推进；按 TASK-003 路线完成三场景，确认配置不重载/会话连续；最小化/失焦恢复按第7.1节。
3. 微信 Creator Rebuild（确认三场景）后按 README 重设本地基础库/测试号，清项目缓存重启 DevTools，确认 HUD 内容版本/商品10与时间推进；有可用鼠标/触摸时按 TASK-003 路线复验摇杆/按钮/暂停/后台，并反馈结果。
4. 审阅 `docs/tasks/TASK-004.md`、ADR-016/017、ARCHITECTURE第10节、DATA_SCHEMA第10节及 staged 差异，由架构师审查。不自动进入 TASK-005。
