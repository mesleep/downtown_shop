## Context

以下依据 024 仓库源码，未在 025 实施。资源路径相对 assets/resources/configs，脚本路径相对 assets/scripts。

| 已有事实 | 源与复用点 |
|---|---|
| default-store-layout.json 布局 v2、16px，室内 960×704，固定墙厚 24，南门 x400..560，入口 y0..96，收银台 (640,110,230,70)，仓库 (120,120,180,130) | domain/layout/DefaultStoreLayout.ts 同步回退镜像，StoreLayoutTypes.ts、StoreLayoutRules.ts 与 tests/unit/layout/StoreLayoutDefaults.test.ts。locations.json 同时有世界定义，不能叠加旧货架阻挡 |
| 默认零食、日用、文具实例分别在 (9,26)、(30,26)、(47,26)，占 13×4、14×4、10×4 | shops.json 中 warehouse_main 容量 200，shop_shelf_snacks、shop_shelf_daily、shop_shelf_stationery 各 40。布局实例不是库存容器本身 |
| balance.json collisionHalfWidth=14、collisionHalfHeight=10 | domain/config/ConfigValidator.ts 构造 region.collision；application/world/PlayerCollision.ts 使用扫掠 AABB，不是圆形角色半径 |
| StoreAccessibility.ts 现有 64px 走廊、32px 走廊净空、8px 路段净空、入口暂驻净空 14，默认入口 (480,64)，3 队位 | domain/layout/DynamicCustomerRoute.ts 的 buildDynamicCustomerRoute，customer_routes.json 的入口、出口、队位、候位和货架服务点，domain/customer/CustomerStoreSimulation.ts |
| 现有 startDraft、previewDraftOperation、moveDraftModule、rotateDraftModule、undoDraftOperation、commitDraft、cancelDraft、setFacadeSlot、addFrontageModule | application/layout/StoreLayoutService.ts、StoreLayoutRuntimeFactory.ts，bootstrap/GameRuntime.ts 的 attachInitialStoreLayoutRuntime、reconcileStoreLayoutAfterCommit，bootstrap/GameBootstrap.ts、presentation/tools/ExteriorEditorView.ts |
| 老街 2048×1536，自店外立面 (544,896,320,192)，前坪 (512,768,384,128)，门位 (704,880)，门净空 (656,768,96,128) | shop_frontage 用局部格，shop_facade 保留槽位。公共道路 y640..768，其他街面无编辑权限。员工排班 employees.json 480–1200，原岗位和请假逻辑不得重置 |

## Goals / Non-Goals

以默认店为完整验收场所。室内先复用固定收银、库存、墙和入口，提供货架移动与换型、装饰增删、前坪与墙面编辑。旧容器数量与 ID 保持不变。新开任意容器、自由造墙、扩整张地图、全城网格、通用作者编辑器、重绘人物均不做。

## Decisions

### 1. 共享几何

拟在 domain/layout 增纯函数 GridSpace.ts。空间定义含 spaceId、origin、cellSize、cols、rows、可摆区与保护区、层级。初始 shop_floor 原点 (0,0)，60 列 44 行。shop_frontage 原点 (512,768)，24 列 8 行。配置化尺寸、区域与格距，默认仍为 16；先审计硬编码 GRID 及现有验证，禁止新旧格距混算。6×7 只可作局部测试。屏幕先经相机和 UITransform 逆变换到世界坐标，减抓取偏移后 floor((world-origin)/cellSize)，不把越界位置夹回有效区。逻辑从左下零基，列向右行向上，界面显示列、行从 1 开始。格中心为 origin+(index+0.5)×cellSize，外接矩形取左下角，右上半开。墙跨半格要按真实矩形相交，边缘接触和正面积重叠分开。

实例保留 id、catalogId、kind、area、spaceId、slotId、gridX/Y、rotation、level。定义持有 footprint、spriteAssetId、可旋转性、局部交互面/站位、阻挡语义和有效层。stable ID 不从位置或显示名生成。0/90/180/270 顺时针，90/270 交换宽高，交互点绕原中心旋转，90° 用 (dy,−dx)，再加新中心，法线同步转。例零食架左下 (144,416)，中心 (248,448)，局部交互 (104,−26) 得世界 (248,390)；同锚旋转 90° 后占 4×13，交互 (118,520)。这是几何测试，不保证该点一定可放。拖动保持抓取格，旋转预览先算新锚与冲突，禁止暗中跳格。

地垫等非阻挡底层、实体占格层、角色脚底深度与墙面层分离。只有定义明确允许时跨层共存。绘制复用 presentation/world/ShopInteriorArtLayout.ts、WorldView.ts、TownPresentationView.ts，静态背景不得残留已移动货架。原创素材登记资源键、像素尺寸、脚底锚点、朝向帧、占格、碰撞、交互面、层和适用区域；校验缺资源、重 ID、越界与缺朝向。未来布景以 (spaceId,col,row,rotation,catalogId) 导入同一校验入口，不执行脚本。

### 2. 预览与事务

只有安全编辑时段允许确认。建议先闭店、清客，未结订单、排队、预留或在途顾客须等自然完成，不清空队列。打开草稿复用暂停令牌。鼠标和触控用同一操作序列，点选→拖放或方向键微调→旋转→放入草稿→确认整店；区分取消当前抓取、撤销上一步、放弃整稿。有效格用边框勾号，冲突格用斜纹叉号，选中显示行列、尺寸、入口箭头和第一条具体原因。确认禁用时仍可改位或撤销。窄屏底部常驻确认、取消、旋转、撤销，命中区建议最小 44 CSS px，支持平移和放大，点击不得穿透经营层。

每次操作生成候选快照，先查空间、权限、角度、越界、占格、保护区及库存，再复用 StoreAccessibility 和运行时工厂生成候选 region 与顾客路线。对玩家从门、当前脚位到仓库、收银、每个货架交互侧执行膨胀障碍和连续扫掠验证；顾客验证入口→每个服务面→队尾→三个队位→收银→出口，包含候位、入口暂驻、转角不可斜穿。检查员工收银与工作位及其接近路径，禁止用请假暂时空位来绕过保护。64px 通路按原规则验，不能只测中心点。额外原因码建议 OUTSIDE、OCCUPIED、DOOR_CLEARANCE、NO_SERVICE_FACE、QUEUE_BLOCKED、STAFF_BLOCKED、STOCK_OVERFLOW，映射冲突格、对象 ID 和短提示，优先复用既有 issue。

提交时重新检查布局版本、钱包、库存和经营状态。先构造可成功装配的完整候选，再一次性提交布局、容器容量、费用、扩建标志和版本，调用 reconcileStoreLayoutAfterCommit，更新玩家 region、顾客路由、交互索引、深度与外观、编辑器和存档。失败恢复全部前态并保留草稿，重试不得重复扣费。禁止用传送玩家兜底来让非法摆放通过。加载/切场按正式快照重建，预览、取消不动正式对象；缓存按布局版本失效，不逐帧重建全图。

### 3. 货架与扩建（以下数值仅 TUNING）

优先给现有三容器提供规格替换，不靠新建同 ID 容器。示例小架 8×4、24 件、¥30，大架 14×5、60 件、¥85，专架 10×4、40 件、¥60 且只收配置品类。分别约 0.75、0.86、1 件/格。保留原 40 件旧架和原陈列权限，不追收费用。费用以整数分走原账本。价签同时展示占地、容量变化、品类、确认费用。查 domain/inventory/InventoryContainer.ts、application/shop/AutomaticRestockPlanner.ts、ExecuteAutomaticRestock.ts、presentation/shop/ShopUiController.ts 与各 getContainerCapacity 调用；上架、自动补货、调价、销售、存档还原都读同一有效容量和品类。移位保留预留、成本、数量和价格。缩容超量、品类不符、非空删除均阻止并引导先下架；仓满不强转、不丢弃。首版固定绑定架可换型不可删除，装饰可删。确认前不扣费。

首个扩建候选 north_bay 为现有世界内新增可摆权限，不移动墙体。新档锁定列 [24,36)、行 [36,42)，世界 [384,576)×[576,672)，允许通行。一次性解锁示例 ¥120，需先验证放小架后入口、主通道、服务面仍可达。若默认图不通过，先记录调整候选区域再调参，绝不弱化通行检查。旧档原有可摆权不缩水，迁移默认获此权限且不扣钱。扩建不得改 shop_levels 原等级门槛。

### 4. 店外与兼容

前坪门净空局部列 [9,15) 全八行禁摆。局部 (1,0) 对应 (528,768)。路面、非自店外墙、门位和街到店双向路径受保护，验证街道连续碰撞与门触发；招牌仅 shop_facade 的 signboard 槽，按槽 rect 和现有世界坐标锚，不用前坪原点。保持原长椅、盆栽、车、招牌和装饰效果。选择外墙时显示真实外观预览。

application/save/GameSaveSnapshot.ts、GameSaveSnapshotValidator.ts 与 StoreLayoutService.restore 做显式版本判断。现有全局 v6、布局 v2。新增持久字段时建议布局 v3，若全局契约变更按现有链升版；先复制验证旧档，用原实例和容器 ID 映射现有规格、扩建权限，先解析容量再校验库存。保留时钟、随机、事件、员工 memories、装修和订单，不序列化草稿、寻路缓存或节点。拒绝未知未来版本、无映射库存、非法重叠；不得静默 fallback 覆盖原档。迁移幂等，只有显式保存写入独立新槽。异常返回可恢复诊断。回退直接使用原端口与旧档，不以新档反向覆盖。

## Risks / Open Questions

自定义格距会触及旧版常量和路径采样，先验证默认 16px 的等价性；未完成多格距验证不得开放任意输入。新增成本与解锁条件未定案，先做隔离样例和确定性对照。员工现状不等于完整 NPC 日程，不在本任务添加新行为。手写草案需由接手者按官方版本验证。


## Implemented Decisions (2026-12-29)

### Data model actually shipped
- `default-store-layout.json` schema **3**; definition adds `extensions` (`north_bay` rect 384,576,192,96 = zero-based cols 24..35 / rows 36..41, `costCents:12000`, `legacyGranted:true`) and shelf catalog fields `shelfCapacity`, `shelfSpecCostCents`, `shelfEnforceCategories`, `artKey`. Three original shelves remain 13×4/14×4/10×4, 40 units, zero spec fee, loose categories (024 behavior). Nine variants (8×4/24/¥30, 14×5/60/¥85, 10×4/40/¥60 per family) reuse the base art key and the same `shelfContainerId`.
- Layout snapshot is **v3**: `{schemaVersion:3, unlockedRegions:string[], instances}`. New game default = `unlockedRegions:[]`; `north_bay` placement without unlock is `LAYOUT_AREA_LOCKED`. Old valid v2 snapshots become v3 with `legacyGranted` ids (no fee/no content mutation), diagnostic `LAYOUT_V2_TO_V3_MIGRATED`. Global save schema stays **6**. `StoreLayoutDiagnosticCode` and issue codes added in `StoreLayoutTypes.ts`.
- `domain/layout/GridSpace.ts`: floor-based left-bottom closed/top-right open, no clamp on out-of-range, parameterised space (origin/cell/cols/rows), 6×7 pure test only. UI is 1-based rows/columns. Actual default: 60×44 interior, 24×8 frontage, 16px; arbitrary grid size still not exposed.
- `domain/layout/StoreShelfSpecs.ts` is the unique layout→economy spec projection. `ShopEconomy.createNew/restore(raw, config, shelfSpecs?)` derive effective capacity (`base + level bonus`) and category filter there. Restore order in `GameSaveService` is layout → specs → economy. Stock overflow / category mismatch are prechecked before mutation (`LAYOUT_STOCK_OVERFLOW` / `LAYOUT_STOCK_CATEGORY_MISMATCH`), default behavior unchanged. `ShopEconomy.settleStoreLayout` mutates capacity/category and charges `layout` ledger+idempotent record in one `transact`; fees come from target shelf spec cost and newly unlocked extensions. `GameRuntime.commitStoreLayoutDraft` is the editor's only confirm path: pure candidate validation (geometry + accessibility with current player position + stock/category + balance) → commit layout → settle economy; `rollbackCommittedSnapshot` covers unexpected settlement failure. Cancelling or a rejected precheck never changes committed layout/wallet/capacity.
- Accessibility additions: required shelves are checked by the 3 container ids (not every catalog variant); `ACCESS_WAITING_BLOCKED` when fewer than 3 reachable cells; `ACCESS_PLAYER_BLOCKED` when the supplied player position overlaps an obstacle or cannot connect to the entrance corridor. Staff cashier protection continues to use the checkout access point + queue; no fake schedule edits.
- Editor (`ExteriorEditorView`): world-root `LayoutGridOverlay` (destroyed on close), 1-based ticks every 4 cells, gold entrance arrow, amber locked-extension shading, green mark for valid candidate / red diagonal-cross cells for invalid preview (persists after invalid drop via preview), short issue labels (e.g. 压到固定设施 / 挡住门前净空 / 扩建区未解锁), selected module row/col/footprint/rotation, shelf variant row with capacity/cost/category, expand button, unified undo (clears preview first) and confirm preview guard in both interior and exterior modes. `GameRuntime.reconcileStoreLayoutAfterCommit` is invoked after every commit (even if last tab is exterior). Autosave/save chain unchanged.
- Verification uses the real Cocos 3.8.8 H5 build (not just Node tests): 125 test files / 895 tests, both tsc configs 0, content 3/3, event-studio schema 56/56; Chrome desktop 1280×720 19/19, 844×390 touch 19/19, street 9/9; evidence in `docs/evidence/TASK-025`; the only recorded webm stays local and is git-ignored.
- Not verified / limits: WeChat DevTools/device, arbitrary grid size, employee physical pathing, diagonal/no-corner-cut route improvements, cross-spec automatic transfer; video not committed by task rule. All new numbers remain TUNING awaiting user acceptance.
