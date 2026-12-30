# TASK-027B 粗格生产迁移详细设计（事前候选，待核心可达性验证）

用户已确认等距 026A。目标仍是模拟经营优先，并让铺面布局成为策略；不把“80px 画线覆盖旧家具”当粗格完成。与 027A 表现迁移分离，核心先行验证、等 A 合格后合并并打包。现有细格 16px 很多逻辑/快照依赖，原档备份和旧入口不得清除。具体候选可依据实测可达性小幅调整，按约定先补文档。

## 坐标、几何与模板
- 世界原有 960×704、底层 16px 物理单位不变，旧街/市场/立面/前坪仍使用 16px；店内新增显式 room profile，`coarse80-v1`，正方基础格 80×80px = 5×5 细格。粗格原点 (160,32) = 细格 (10,2)，初始 8×7；扩建 north_bay 后 8×8。粗格逻辑 col/row 为 0–7，界面 1 基；转换 baseGridX=10+5*col, baseGridY=2+5*row；鼠标反投影后 floor((world-origin)/80)。底层 16px 坐标仍可用于细粒度物理寻路，但放置→存档→恢复全部必须对齐粗格、footprint phys=整格数×80；不是仅画网格。
- 最大实际房间 x160..800,y32..672，默认可走 y32..592；扩建解锁 y592..672 全宽 640，恰好新增8格真实可走/可摆面积；保留 north_bay 付费 ID 与费用。两侧/上方实际障碍填满房间外的旧地面，底部保留 x400..560 原门洞连接旧门与出生点；门区 x400..560,y0..192 不允许摆放，仍允许走。保持旧门户坐标、场景世界大小、顾客入口 (480,64) 和全部进门 staging 点不变。房间外不是可行走空白。
- 固定库区 2×1（col0,row1 => x160..320,y112..192），固定收银台先 2×2（col6,row1 => x640..800,y112..272）。建议服务点分别 (240,86,r70)、(720,86,r70)，既有交互/员工位置要读固定区域新 accessPoint，不保留未经适配的静态偏移；队列至少3个候位，根据既有 StoreAccessibility 真实验证。因门洞与队列真实净宽约束，若候位不足可适当移动 accessPoint/扩宽服务半径，而不缩小真实净宽。
- 货架规格：现有默认零食、日用品、文具分别 3×1 / 2×1 / 2×1；小型 2×1、大型 3×1、专用 2×1。仍使用同 catalogId、containerId、原容量/售价/类别规则（不改业务平衡）；不改商品/库存 ID。默认对应 col1,row3、col5,row3、col2,row5。原交互点按货架局部中心 x=width/2,y=-26,r70，旋转按现有规则。装饰：绿植/灯/花台/招牌/饮料展示 1×1，地毯 2×1（保留 025 的碰撞语义，软地毯无碰撞属另项）。旋转 90/270 交换占格，任何候选必须完整在解锁房间内、对齐且不覆盖固定设施/门/家具。真实通道净宽现为64px，80px 单格走道可满足；继续通过原可达性/顾客路线验证。
- 店外/立面候选完全保留原定义、坐标、ID、扩建无关状态；本阶段不改全城视角或外部大格。

## 数据兼容与迁移
- 建议独立从现有已校验 StoreLayoutDefinition 派生 coarse profile（保留 `gridSize=16` 底层物理、外部资源，新增明确的室内格配置），不可把 `STORE_LAYOUT_GRID_SIZE` 改为80。真实逻辑需要 profile-aware 的 `createStoreFloorGridSpace`、候选/快照校验、几何、编辑器/预览 API；保留 canonical 16px gridX/Y 便于旧读写并清楚区分 coarseGridX/Y。粗格位置显示与提交必须转换一致，不能让旧细格的移动步进继续生效。任何对齐违规必须拒绝。粗格渲染直接从 actual runtime definitions/fixed rect，不依赖旧内置 fallback 几何。
- 新存档必须明确室内 profile；优先新增布局快照 schema v4 / roomProfile（v3继续表示旧细格，外层 GameSave v6 可保留如兼容机制充分），不要仅根据坐标猜版本。需同步严格 validator、clone/draft、migration、默认 layout、数据文档、config fingerprint。配置指纹现排除了 layout；禁止通过关掉全部指纹校验取巧。
- 对旧档首先使用原定义做完整验证，再尝试布局转换：按货架优先、装饰其次、稳定 id 排序；保留实例 id、catalogId、containerId、rotation、level、外部实例、已解锁区和所有经营 section；最近粗格候选按距离及 row/col 稳定排序。每天同一档确定性选择，不抽随机，不增扣钱。每次候选满足占地；最终必须验证完整可达性以及动态路线。保留原营业/订单数据：在途顾客的点位和脚位需用现有 SaveCompatibleCustomerStoreSimulation 策略安全归位或只在无顾客/未开始营业的安全切换点迁移；不得重复成交/扣款、清理顾客订单或静默移动到碰撞区。玩家在被占用位置选确定性最近可行站位并记录诊断，优先保留场景/合法原位置。可选迁移尝试限制与明确失败。
- 若任何旧家具放不下、服务路线失败、在途状态无法安全重建，保持整个旧档和原几何 profile 并可继续使用旧入口，显示明确需要调整布局再迁移；不能静默回退 default 丢已购装饰/货架/库存。转换前备份原始字节；验证成功后另存新槽/独立预览 origin（不要操作真实用户 profile）；迁移失败不提交任何数据。不要自动将历史端口前进版本。
- 所有运行时 consumers 使用同一实际 definition：StoreLayoutService、StoreLayoutRuntimeFactory、ShopEconomy shelf specs、GameSaveSnapshotValidator/Service、ShopInteriorArtLayout、员工/顾客路线/收银交互与布局编辑。外部仍由旧定义。代码存储与 UI profile 区分须明确；新局启用 coarse，旧局默认保留 legacy，提供可读迁移结果，不允许未经验证直接改变旧布局。
- 若 v4 schema/双 profile 一次实现过大，先交付纯核心 coarse profile 与确定性验证迁移、以独立 worktree 和单测证据展示；未接入运行时/编辑器/存档时禁止标记 B 已完成。

## 独立核心验收
1. 每个货架及装饰 footprint 是整80px；90度旋转交换、1×3精确覆盖三个格；离格和门/边界/重叠/锁定区拒绝。
2. 新布局真实 StoreLayoutRules 及 StoreAccessibility 均通过、动态路径门/三架/仓库/收银队列均可达；逐格碰撞验证，扩建前后同一北排真实不可走→可走。
3. 旧合法布局转换尽量保持位置、逐项实例及外部数据、已解锁 ID、业务快照不丢失；拥挤失败必须返回 typed result，原对象未变，测试故意放不下的旧布局。保存/读取重复转换确定性。
4. 现有全量核心/资源测试和 TypeScript；A 合并后真 Cocos 逐格摆放、走动、顾客采购/补货/收银及安全档刷新；无自动推送。

### 027B 核心候选验证补记（实施中）
首次真实 `StoreAccessibility` 验证返回 `ACCESS_SHELF_INTERACTION_BLOCKED`：日用品架按原候选 col5,row3 的南向交互点 y246，落入/贴近收银台 x640..800,y112..272。保留 80px、8×7 室内和收银台 2×2，占地/服务半径不缩减；日用品架改候选 col5,row4，南向交互点 y326，收银台与货架之间恰有一个完整格通道。随后复跑全部真实规则与路径。
第二轮正常迁移通过；新增“旧零食架已旋转 90°、绿灯饰等级3”样例后，发现逐层只查几何，2000 步会在已堵塞的货架服务位后反复穷举装饰坐标。改为枚举每步后复用现有 `validateStoreLayoutAccessibility` 预检已放家具（仅忽略尚未放入的货架缺失问题），其余已出现的服务位/入口/队列错误立即拒绝；最后仍严格验证全量快照及真实路线。此策略仅是保留原档的有界确定性迁移预览，不保证全局最优或找到任意可行排布。

### 027B 运行时兼容接线（实施前补记）
本阶段经父任务确认只给新局显式 opt-in；现有 v3 存档按 legacy definition 原样恢复，不自动触碰旧局或在途顾客。保留 GameSave 外层 v6 的旧 API；新增布局部分 v4（`schemaVersion:4, roomProfile:"coarse80-v1"`），内部 canonical 16px 锚点不变。Root marker 进入 clone/draft/validate/export；v4 或持有 roomProfile 的输入都走 strict 路径，未知 profile、版本不配、非法共享/室内外数据均抛拒绝，禁止旧 fallback。新局 API 最后一个可选参数 roomProfile，旧调用不变。运行时效果、路线、碰撞区域、货架规格使用 StoreLayoutService 实际 definition；新 v4 读档导航位置用实际区域校验（非旧烘焙障碍），原 legacy 校验路径保持不动。已有 store editor 的 canonical API 不变，通过 placementGrid、placementFootprint 和 world→canonical helper 明确粗坐标；表现层应主动适配。旧客户端不理解 v4，因此新局仅于独立试玩入口创建；不允许将该档导入旧客户端。单测验证创建、保存、重读及损坏拒绝，旧 v3 完全不受影响；未自动接入现有 GameBootstrap 新局按钮。
实际新局 v4 + 外层 v6 正常保存恢复通过后，复查发现旧 025 v6 loader 可能把未知 layout v4 当坏布局回退，误导玩家将粗格存档导入旧试玩。为建立兼容边界，把**仅粗格新局**的外层 GameSave 标识提升到 v7（同样 sections、必须明确 layout v4/profile），旧 v1–v6 可继续原策略迁移/读取并保存成 v6。旧客户端将按未知外层版本拒绝而非默认布局覆盖；新客户端 v7 缺少明确粗格 layout、或 v1–v6 带粗格 marker，均拒绝而不是修复/降级。不改变既有 v6 常量和旧测试契约。
新局经营容器初始化也从实际 profile 的 defaultLayout / shelf specs 派生（传入 ShopEconomy.createNew 的可选参数）；现有规格数值相同，但消除未来配置改变后读取 legacy definition 的潜在错误。既有调用不传参数时照旧。
全量回归发现旧 v6 损坏档基准明确要求「layout schemaVersion 4 但没有 roomProfile」视为未知未来版本并按旧法诊断回退。外层 v7 已是强区分，因此仅旧外层 v1–v6 且无 roomProfile 时保留这个历史契约；有 roomProfile 的旧外层拒绝；外层 v7 无论 layout v4 标记缺失/损坏都拒绝。直接 coarse layout API 仍严格 v4，不静默回退。

### 独立核心/运行时实际验证
- `tests/unit/layout/CoarseShopSpace.test.ts` 6 项：真实 80px 方格与 canonical 16px 互转、8×7/8×8、排队三候位和三架真实路线、离格/门/碰撞/锁区拒绝、旋转 1×3 的三个格逐格 swept collision、北排实际走通、库存规格一致、已旋转旧货架+有等级装饰+全部 exterior 与解锁状态保留、旧档多于45个合法细格灯饰因粗格空间不足明确拒绝且输入原样。日用品架真实服务位修正已记录。
- `tests/integration/save/CoarseShopRuntimeSave.test.ts` 6 项：实际 Cocos-independent GameRuntime opt-in 产生真实 region 和路线；新装饰事务/对账/同档恢复；真实扩建只收费一次，保存后北排开启；真实进货转架后，在员工正在收银过程中捕获 v7，恢复后两路推进120分钟，全量快照/订单/账本相同，真实已成交；旧 v3/v6 精确恢复；损坏 v4/v7 拒绝、运行时不替换；导航用真实新区域校验而不使用旧烘焙障碍。
- Node 24.22.3 下 targeted 12/12，`typecheck:core` 成功，资源校验 3/3；旧版本专门校验 25/25（含前四个核心/集成文件的较早运行）。全量回归在加入第12个针对真实营业存档测试以前 908/908 通过；最后一次全量结果另记。
- 对照 025 的 GameSaveSnapshotValidator 在旧代码仅支持外层 v1–v6，v7 走 UNSUPPORTED_SAVE_SCHEMA_VERSION，故不应出现旧 loader 把新粗格误作 v6 后回退布局。未实际在用户旧浏览器里导入新档，保持用户存档及预览入口无触碰。
- **还未通过视觉验收**：由 A 及合并任务负责 Cocos 导入/新 TS 的 Editor 生成 meta、实际显示 profile-aware definition/occupancy、店内编辑器使用 placementGrid、placement footprint、world→canonical adapter、正式入口明确新局 opt-in、旧游戏继续 legacy，并实际打包、操控与测试。此次 worktree 不运行 Cocos/浏览器，不伪造 .meta 或实测截图。历史粗格转换预览尚没有旧存档业务迁移 UI，不自动调用。
- 最终独立全量复验：127 文件、909/909 通过（含旧存档/初始化哈希契约），真实 elapsed 14.20s；核心类型检查成功、资源 3/3。未包含合并后 Cocos 画面检查。
