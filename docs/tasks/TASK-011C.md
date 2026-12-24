# TASK-011C 店内容器可达性与动态顾客路线

- 状态：**IMPLEMENTED_PENDING_REVIEW**（代码/自动化/H5 实机完成；等待用户验收；未 push）
- 日期：2026-12-25；优先级 P1；依赖：011A/011B。
- 规格：[架构师回复 0040](../../evidence/UI-FOLLOWUP-3-2026-12-25/architect-reply-0040.md)；用户反馈“货架/装饰摆完顾客还能走到吗、路线要跟着布局变”。

## 实现
- **`domain/layout/StoreAccessibility.ts`（纯函数）**
  - 常量：`STORE_ACCESS_GRID_SIZE=16`、`STORE_ACCESS_MIN_CORRIDOR_PX=64`、`STORE_ACCESS_CORRIDOR_CLEARANCE_PX=32`、`STORE_ACCESS_ROUTE_CLEARANCE_PX=8`、入口可达 24、入口 staging 净空 14、默认入口 `(480,64)`、默认队列容量 3、入口 staging 点 `(480,64)/(480,104)/(480,128)/(480,150)`。
  - `buildStoreAccessNavigation`：16px 网格；墙/收银台/库存区/室内模块按 32px 净空膨胀为 blocker；BFS 4 邻（顺序确定）得可达格；解析入口/出口、货架交互点 `(rect 边缘上方 26px)`、收银队列 3 候位点（间距≥32）、库存/收银 accessPoint 半径。
  - `validateStoreLayoutAccessibility(snapshot, definition, options?)` → `{ok, issues, entranceReachCell, shelves, queueCells, storageReachCell, checkoutReachCell, reachableCellCount}`；稳定 issue 码：`ACCESS_ENTRANCE_BLOCKED`（含“无法放置：挡住入口（入口或进店出生点被占用）”；4 个 staging 点任一被 blocker 进入 14px 即拒绝）、`ACCESS_EXIT_BLOCKED`、`ACCESS_SHELF_MISSING`、`ACCESS_SHELF_INTERACTION_BLOCKED`、`ACCESS_SHELF_UNREACHABLE`、`ACCESS_QUEUE_BLOCKED`、`ACCESS_CHECKOUT_UNREACHABLE`、`ACCESS_STORAGE_UNREACHABLE`、`ACCESS_DOOR_CLEARANCE_BLOCKED`、`ACCESS_PATH_TOO_NARROW`；`ok = issues.length===0`。
  - 默认布局：`ok=true`、可达 1391 格、入口 `(472,56)`、队列 `(728,72)/(760,72)/(792,72)`、库存 `(216,88)`、收银 `(760,72)`、货架 `(584,376)/(248,376)/(824,376)`。
- **`domain/layout/DynamicCustomerRoute.ts`（纯函数）**
  - `buildDynamicCustomerRoute(snapshot, definition, options?)` → `CustomerRouteDefinition`；`options {shopId?,regionId?,entrancePoint?,exitPoint?,queueCapacity?}`。
  - 节点：`nav_<gx>_<gy>` 可达格；canonical `customer_entrance/customer_exit/customer_center/customer_west/customer_east/customer_queue_01..` + `shelf_access_*`（默认可售货架沿用旧 id；其他按容器 id 去 `shop_` 前缀）；4 邻固定顺序、模块按 id 排序；旧静态 canonical 边在净空≥8px 时保留直连，保证旧存档行程仍可验证；默认 1396 点 / 2598 边；不可达抛 `DYNAMIC_ROUTE_SHELF_UNREACHABLE:<id>` / `DYNAMIC_ROUTE_DISCONNECTED:<id>`。
- **运行接线**
  - `application/layout/StoreRuntimeRegion.ts`：`buildShopRuntimeRegion(baseRegion,snapshot,definition)` 生成 `scene_shop` 有效区域：固定墙/收银台/库存区+当前室内模块障碍、动态货架交互点（`shop_shelf_*`），保留非货架交互；墙不显示标签。
  - `application/layout/StoreLayoutRuntimeFactory.ts`：统一构建 effects/有效价/动态路线/区域。
  - `WorldNavigation.ts`：`setRegionOverride/getRegionOverride/getCurrentRegion` 支持有效区域覆写；`ensurePlayerWalkable(fallback)`。
  - `GameRuntime.ts`：新局与 `restoreFromSave` 均 `attachInitialStoreLayoutRuntime()`；`reconcileStoreLayoutAfterCommit()` 重建有效区域+路线；`CustomerStoreSimulation.updateRoute(nextRoute)` 保留顾客/订单/队列/统计、按当前状态把旅程重定到新路线可达点，`walking_to_browse` 从入口重新出发满足快照不变量。
  - `CustomerStoreSimulation.restoreSnapshot` 修复：订单队列校验改用 `tempQueue`（此前用 `this.queue`，新运行时恢复带预留订单会误报 `orderNotQueued`）。
  - `CustomerPresentationRouteBuffer` 按路线引用缓存 `pointsById`，避免动态路线每帧重建 Map。
- **存档**：仍 v5 / layout v2，不新增字段；路线/有效区域由已提交布局派生，读档重建后与旧 static journey 兼容。

## 验证
- `tests/unit/layout/StoreAccessibility.test.ts` 26 项、`DynamicCustomerRoute.test.ts` 23 项（默认/移动/旋转/自定义容器/入口出口/队列容量、每类 issue、staging 4 点、块级不可达、旧 canonical 边与 121 对旧静态 BFS 等价、确定性/纯函数/输入不变）；`tests/integration/customer/CustomerLayoutPolicyAndRoute.test.ts` 覆盖 `updateRoute` 保状态/续跑/快照恢复。
- 全量 114 文件 / 809 项；`tsc core` 0。
- H5：提交后 `shelfInteractions`/`route.shelfAccessPoints`/canonical 点同步到新坐标（零食 y336→交互 310、日用品 y432→交互 406）；随后 12 分钟时间推进产生真实顾客 `customer_000001`（walking_to_shelf）；提交第二次日用品移动（gridY27→交互 y406）后原顾客仍保留且 `journeyPoints 3→9` 重规划、新顾客 `customer_000002` 到店；再推进 4 分钟 `customer_000001` 进入 `walking_to_queue` 并生成预留订单 `store_order_shop_main_customer_000001_1`，`customer_000002` browsing，`out_of_stock=0`、`h5Errors=[]`。见 [证据 README](../../evidence/UI-FOLLOWUP-5-2026-12-25-modular/README.md)。

## 限制/未做
- H5 时间为调试/测试用 `GameSession.advanceGameMinutes()` 推进（12+4 分钟）；窗口内 `served=0`，未等待完整收银成交；预留/锁价/结算由 Node 集成测试覆盖。
- 通道规则是保守的 32px 净空+可达格 BFS（保证 64px 主通道）；不是连续几何最短路径/窄缝贴边行走；导航为 16px 网格四向（无对角/无平滑流场）。
- 收银 0 候位格且容量>0 时同时报 `ACCESS_CHECKOUT_UNREACHABLE` 与 `ACCESS_QUEUE_BLOCKED`（独立条件）；`updateRoute` 不重排已有队列顺序、不瞬移传送玩家（玩家被占位才 fallback）。
- 未做 NPC 寻路避让/动态障碍滑动、微信真机性能。
