# 原创像素美术资产目录（pixel-v1 / pixel-v2 / pixel-v3，2026-12-24 更新）

> 配套规范：[ART-STYLE-GUIDE](ART-STYLE-GUIDE.md)（§1–§13 pixel-v1 基础规范 + §14 动画/季节增补）；机器清单：pixel-v1 [manifest.json](../../art-source/pixel-v1/manifest.json)（36 PNG、258 项校验 0 失败）、pixel-v2 [manifest.json](../../art-source/pixel-v2/manifest.json)（六套动画图集/候选/修复记录）、pixel-v3 [manifest.json](../../art-source/pixel-v3/manifest.json)（11 PNG、417 项校验 0 失败）；素材说明：`docs/evidence/TASK-010B/art/README.md`、[TASK-009E 证据](../evidence/TASK-009E/README.md)、[TASK-009F 证据](../evidence/TASK-009F/README.md)。
> 来源：**pixel-v1 基础包与 pixel-v3 季节包**为本地 Python 脚本 + bundled Pillow/numpy 程序化原创绘制（不下载、不临摹、不使用 AI 生成器、无外部字体、无文字烧录）；**pixel-v2 动画角色图集**来自架构师按用户授权生成的候选图（`art-source/pixel-v2/architect-candidates/` 保留原件），经本地可复现管线 `build_animated_sheets.py` 处理输出。`assets/resources/art/` 当前共 **47 PNG** = pixel-v1 路径 36（其中 6 张角色表已升级为 pixel-v2 384×360）+ pixel-v3 季节 11。
> 运行时接入与限制见 [ARCHITECTURE](../ARCHITECTURE.md) §18、[TASK-009D](../tasks/TASK-009D.md)、[TASK-009F](../tasks/TASK-009F.md)、[TASK-010B](../tasks/TASK-010B.md)。

## 1. 场景环境 `assets/resources/art/environment/`

| 资源 ID / 路径 | 尺寸(px) | 世界范围/对齐 | 主要用途与内容 |
|---|---|---|---|
| `scene_shop` `scene_shop.png` | 960×704 | scene_shop 0..960×0..704；y_img=704−(wy+h) | 暖木杂货店：三组货架(140,420,220×60)/(480,420,220×60)/(760,420,150×60) 与商品、收银台(640,110,230×70)、库存区(120,120,180×130)、门窗/吊灯/盆栽/地垫/出口地板 |
| `scene_market` `scene_market.png` | 1344×832 | scene_market 0..1344×0..832；y_img=832−(wy+h) | 农贸市场：8 个摊位（早点/调料/肉/日杂/蔬菜/水果/干货/粮油，棚布与商品各异）、采购点桌(590,370,160×60)、石/砖地、水渍、竹筐、灯笼、出口 |
| `scene_old_street` `scene_old_street.png` | 2048×1024 | scene_old_street 0..2048×0..1024；y_img=1024−(wy+h) | 老城街道：北排供销社旧址/老街理发店/早点铺/五金杂货(y760..1000)、南排居民楼/邮电所/裁缝铺/老照相馆(y0..240)、公告栏(1024,300)、路灯、树、长椅、自行车、猫、摊位/晾衣/邮筒/布卷/相框等；脚本 `scene_old_street_lead.py`（主代理补全，manifest 登记） |

- 三张底图 SHA-256 未变（pixel-v3 的季节视觉为运行时叠加 patch/tint/粒子，不重画/不改写底图文件；TASK-010B 417 项校验确认）。
- 场景为单张烘焙底图，**无前景遮挡层**：角色/建筑不做前后遮挡；009F 只做角色 y 排序与标签置顶（见 §8）。

## 2. 角色 / 头像 `assets/resources/art/characters/`

- **角色动画图集（当前 2026-12-24，pixel-v2）**：`characters/<id>/sheet.png`：**384×360**，8 列×5 行，48×72/格，40 帧/角色；列顺序 **`down, down_left, left, up_left, up, up_right, right, down_right`**；行 **row0 idle、row1 左脚接触、row2 支撑脚过渡、row3 右脚接触、row4 反向过渡**（4 帧 walk 循环，8 FPS / 0.5s）；脚底基线 y=69、水平锚点 x=24；透明底、二值 alpha、深青墨描边、暖左上光。详见 §3。
- **legacy（pixel-v1）**：旧 6 张 `384×144`（8×2，idle + 单一 walk）已被覆盖，仅 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1` 下由 `art-source/pixel-v1/generate_art.py` 可重建；运行时仍兼容 2 行表（`walkRows=[1]`，不伪造四帧）。
- **头像** `characters/portraits/<id>.png`：32×32（圆角徽章底 + 正面头部 1:1 裁切）；6 张；运行时已加载，**当前 UI 尚未消费**（无头像 UI）。
- **6 个角色 ID**（与 `customer_archetypes` / `customer_archetypes.json` 对应）：`player`（年轻店主：奶油衬衫+暖棕围裙）、`employee`（店员：青绿帽/围裙+金胸牌）、`customer_student`（学生：亮蓝外套+红领巾+橙棕书包）、`customer_resident`（普通居民：暖橙开衫/发髻/斜挎包）、`customer_office_worker`（上班族：靛蓝西装+青绿领带+公文包）、`customer_frugal_resident`（节俭型居民：灰绿外套+鸭舌帽+布包）。新图集沿用同一角色身份/配色概念，像素细节以新素材为准（见 [ART-STYLE-GUIDE](ART-STYLE-GUIDE.md) §14.1）。

## 3. 动画角色图集（pixel-v2，TASK-009E）

| 项 | 内容 |
|---|---|
| 候选原件（未改） | `art-source/pixel-v2/architect-candidates/`：`candidate-01/02/03.png`（player / employee / customer_student，1295×1214，8 列×5 行）；`combined-01.png`（resident / office_worker / frugal_resident 合并宽幅 2172×724，每组实际 7 列×5 行）；`combined-02.png` 带标题/说明仅参考不切帧 |
| 管线 | `art-source/pixel-v2/build_animated_sheets.py`（Pillow+numpy、离线、确定性）：alpha>128 阈值 + 逐格最大连通域去噪 → 自动检测行列 → 上部 35% 质心水平锚点 + 最底不透明行归一到 y=69 → 最近邻统一缩放（高约 66px）→ 48×72 输出、二值 alpha、四边透明裕量 |
| 产物 | 6 张 `characters/<role>/sheet.png`（384×360，沿用原路径/meta 路径）+ `art-source/pixel-v2/preview/{role}_animated_x3.png` + `manifest.json`（候选/产物 SHA-256、spec、repairs、buildReport）；证据副本 `docs/evidence/TASK-009E/`（3× 预览 6 张、`h5-newgame-animated-sprites.png`、`player-frame-poll.txt`） |
| 已知取舍 | 合并宽幅三组候选只有 7 列（缺 `up_right` 背向偏右）；`up_right`（列 5）由 `up_left` 背向列水平镜像重建；四帧步态互异、背向包/箱被遮挡、不复制帧凑数；manifest `repairs.combinedRoles` 公开记录；如不接受可补发完整 8 列替换（管线不变） |
| 运行时 | `presentation/animation/{WalkCycle,CharacterSpriteRegistry,CharacterAnimationController,CustomerVisualGlide}.ts`；玩家/顾客/员工位移驱动 8 方向/4 帧；停步/撞墙/传送→idle；转向保留相位只换列；顾客逻辑每分钟跳 64px，用 glide（6/s）缓动驱动步态；相位按顾客 id 稳定哈希（非游戏随机）；员工复用控制器但无位移只 idle；暂停冻结、不补算；不写存档/随机/订单 |
| 限制 | 固定 8 FPS 不随移速自适应；无脚步声/骨骼；`up_right` 镜像近似；员工不移动；H5 连续帧 GIF/顾客自主行走（AN07/08/14）与 glide 修正后复测待补；角色设计/配色细节见 [ART-STYLE-GUIDE](ART-STYLE-GUIDE.md) §14.1 |

## 4. UI `assets/resources/art/ui/`

| ID / 文件 | 尺寸 | 九宫格/用途（2026-12-24 核对） |
|---|---|---|
| `panel_bg` | 128×128 | 奶油纸面+木/砖边框+点阵纹理；运行时 `SLICED` inset 28×4（设计建议 24），并着色 `rgb(104,96,84)` 成深暖木纸面，保证奶油/金色文字对比（`ModalController`；H5 观感待验） |
| `button_normal` `button_primary` `button_warn` `button_disabled` | 96×40 | L/R slice18、T/B slice16；已导入加载，**当前按钮仍用暖色 Graphics 描边/填充（未消费贴图）**；TASK-009F 未替换按钮贴图 |
| `hud_bg` | 1280×64 | 顶部像素 HUD 条：青灰木框/米金纹/铃铛与暖色点缀；`ClockDebugView` 拉伸到 `viewport.width−20 × barHeight+10`；HUD 字号/布局 009F 只读复核未改 |
| `title_bg` | 1280×720 | 暮色县城小店像素街景（右侧店铺/树/摊车，左侧暗区）；`SaveMenuView` 标题/开始状态（视口≥920×480）全屏背景 + 右侧品牌字；游戏内存档不显示 |

## 5. 图标 `assets/resources/art/icons/`（均 32×32，透明底描边）

| 图标 | 映射/用途 | 图标 | 映射/用途 |
|---|---|---|---|
| `icon_clock` | 日期/时间（HUD 已消费） | `icon_money` | 资金（HUD 已消费） |
| `icon_stock` | 库存（加载未消费） | `icon_shelf_restock` | 补货/上架（加载未消费） |
| `icon_price_tag` | 定价/改价（加载未消费） | `icon_cart` | 采购/购物车（加载未消费） |
| `icon_cashier` | 收银/结算（加载未消费） | `icon_employee` | 员工（加载未消费） |
| `icon_consult` | 咨询（加载未消费） | `icon_bill` | 经营账单/费用（加载未消费） |
| `icon_event_heat` | 持续高温事件（事件横幅已消费） | `icon_event_rain` | 连续阴雨事件（横幅已消费） |
| `icon_event_sports` | 学校运动会事件（横幅已消费） | — | 其余 8 个图标已加载、当前 UI 未消费 |

## 6. 商品图集 `assets/resources/art/shop/products.png`

128×64，4×2 格，32×32；顺序：`item_bottled_water`, `item_spicy_snack`, `item_instant_noodle`, `item_potato_chips`, `item_biscuit`, `item_gel_pen`, `item_exercise_book`, `item_boxed_milk`；`item_eraser` 复用格 6（作业本）、`item_chewing_gum` 复用格 4（饼干），manifest `products.itemAssetMap` 的 `exact:false` 与 `ProductIconRegistry` 逐项对应。

- **消费现状（TASK-009F，2026-12-24）**：`PixelArtLibrary.getProductIcon(itemId)` 切 32×32 + Nearest（共用 `sliceCell`/`applyNearestFilter`）；`ModalController`（`productItemId`/`addProductIcon`）+ `ShopView` 已真实显示在**采购列表行、货架补货/定价列表行、库存两列 10 行**；全部 10 商品（8 专属 + 2 复用格）覆盖；缺图集、窄按钮（宽<420 或高<32）或矮行（rowH<32）回退纯文字；无 emoji/文字假图标；`products.png` 与 `.meta` 未修改。
- 场景货架/摊位上的商品是独立的场景绘制小物，不是图集切片；图集用于 UI 列表/按钮/库存行。可选扩展：补 2 格橡皮/口香糖扩为 5×2 或 4×3（`manifest.itemAssetMap` 已标映射与 `exact`）。

## 7. 季节视觉素材（pixel-v3，TASK-010B）

| 类别 | 文件（`assets/resources/art/environment/seasons/`） | 尺寸 | 数量 |
|---|---|---|---:|
| 季节 patch（已消费） | `season_spring_patch`（新绿草丛/嫩芽/粉花/落瓣）、`season_summer_patch`（浓绿三叶/四叶草/金花/叶影/光斑）、`season_autumn_patch`（金橙红枫叶/银杏/枯枝/橡果/红果）、`season_winter_patch`（雪堆/薄雪/枯草/松枝/红果/雪晶） | 128×64（透明底 3px 边框、alpha 烘焙、可 flipX） | 4 |
| 粒子（未消费） | `particle_spring_petal`(12×12)、`particle_summer_pollen`(16×16)、`particle_summer_leaf`(16×16)、`particle_autumn_leaf`(16×16)、`particle_winter_snow`(16×16)、`particle_rain_drop`(4×12)、`particle_heat_shimmer`(16×16，半透明热浪) | 见左 | 7 |

- **来源/校验**：`art-source/pixel-v3/`（`season_art.py`、`generate_seasons.py`、`README.md`、`manifest.json`、`preview/` 9 张、`qa-report.json`）；固定种子程序化原创（复用 pixel-v1 调色板），约 0.8s 可重复生成；**417 项校验 0 失败**；三张场景底图 SHA 未变。预览/叠图见 `docs/evidence/TASK-010B/previews/`（只读合成，非 H5 截图）与 `docs/evidence/TASK-010B/art/README.md`。
- **元数据**：11 个手写 `.png.meta`（image/texture/sprite-frame、Nearest、mip none、clamp、UUID5）+ `seasons.meta`；**未经 Creator 实际导入验证**（锁屏）；运行时按 `art/environment/seasons/<name>/spriteFrame` 路径加载，不硬编码 UUID。
- **运行时消费（2026-12-24）**：4 张 patch 由 `EnvironmentVisualView` 加载并放入 `WorldView.root` 的 `SeasonDecorationLayer`（背景之后、角色之前；`WorldDepthOrder` 归 background 层；区域预算 shop4 / market6 / old_street8）；缺图/加载失败回退 Graphics 手绘季节小簇。对 `PixelSceneBackground` 施加温和季节 tint（不改底图文件）。**7 枚粒子 PNG 当前未被运行时加载**——粒子由 `EnvironmentVisualView` 用 Graphics 近似绘制（同调色板/概念，单帧）；后续可选切换为粒子 Sprite 池。
- **映射（建议→运行时）**：季节 `spring→spring_patch(+petal)`、`summer→summer_patch(+pollen/leaf)`、`autumn→autumn_patch(+autumn_leaf)`、`winter→winter_patch(+snow)`；天气叠加 `light_rain/heavy_rain→rain_drop`、`high_heat→heat_shimmer`、`sunny→pollen`、`snow→winter_snow`、`cloudy→无强制天气粒子`。昼夜色罩/季节 tint/粒子数量/速度由 `WorldEnvironment` 纯解析 + `EnvironmentVisualView` 绘制；只读权威日历与 `runtime.getCurrentWeather().kind`，不建第二份季节/天气状态。
- **限制**：每季仅 1 张 patch 变体；粒子单帧/近似；`scene_shop` 室内春/夏 patch 仅少量靠边（预算 4）；无前景遮挡；H5/Creator 实际导入、季节×三场景×昼夜四相位×六天气观感、密度/透明度/性能待补验。
- **TASK-010C（已完成，H5/Creator 待补）**：不新增/不修改任何美术素材。事件 `weather_override` 与天气/季节经营 TUNING 只改变权威天气 kind 与经营倍率；`EnvironmentVisualView` 继续按既有六天气映射（暖橙热浪/雨丝/雪/冷白等）与四季 tint 呈现，素材清单/消费矩阵不变；事件强制天气的 H5 观感与 TUNING 实玩待补。

## 8. 实际消费清单（2026-12-24 核对）

- **已上屏/已消费**：3 场景底图（`WorldView` 1:1）；6 角色动画图集（玩家 8 向 4 帧/顾客/员工，`WorldView`/`CustomerWorldView`/`EmployeeWorldView` + animation 控制器；H5 连续帧待补）；HUD `hud_bg` + `icon_clock`/`icon_money`（`ClockDebugView`）；弹窗 `panel_bg` 9-slice + `rgb(104,96,84)` 着色（`ModalController`）；标题页 `title_bg` + 品牌字（`SaveMenuView`）；活动事件横幅图标 `icon_event_heat`/`icon_event_rain`/`icon_event_sports`（`WorldEventBannerView`）；商品图集（`ProductIconRegistry` + `getProductIcon` → 采购/货架/库存行，009F）；pixel-v3 4 季节 patch（`EnvironmentVisualView`，010B，H5 待补）。
- **已加载未消费**：`button_normal`/`button_primary`/`button_warn`/`button_disabled` 4 张贴图（Modal 按钮仍暖色 Graphics）；其余 8 个非事件图标（stock/shelf_restock/price_tag/cart/cashier/employee/consult/bill）；6 头像（portraits）；pixel-v3 7 枚粒子 PNG（运行时 Graphics 近似）。
- **新增像素输入控件（非图片素材，TASK-009F）**：`PixelControlArt`（纯几何/调色）+ `PixelControlPainter`（Graphics 逐层 rect 绘制）驱动 `VirtualJoystick`/`VirtualInteractButton`，不使用 `art/ui/button_*.png`；触摸几何/事件/API 不变（摇杆 190×190、半径 68、旋钮 56、行程 68；交互 190×76）。

## 9. 回退行为

- **pixel-v1 基础资源**：`PixelArtLibrary.ensureLoaded()` 逐项 `resources.load`，失败/缺图仅 warn/null（有限重试；正确区分成功回调 `error===undefined`）；`getCurrent()` 可为空或部分帧缺失；`WorldView` 缺场景→旧 `MapGraphics` 灰盒、缺角色表→圆点/朝向三角；`CustomerWorldView` 该原型无 sheet→彩色圆点；`EmployeeWorldView` 无 sheet→橙色圆点；`ModalController` 缺 `panel_bg`→旧暖色 Graphics 面板；`ClockDebugView` 缺 `hud_bg`/图标→旧底板/无图标；`SaveMenuView` 缺 `title_bg` 或视口<920×480→旧居中布局。玩法/存档不依赖美术。
- **商品图标**：`getProductIcon` 未知/缺图/尺寸异常→null；`ProductIconLayout` 窄（宽<420 或高<32）/矮行→旧纯文字布局；`addProductIcon` 缺图→null，名称退回旧位置。
- **pixel-v3 季节/粒子**：patch `resources.load` 失败/缺图→`SeasonDecorationLayer` 的 Graphics 手绘季节小簇；粒子/色罩为纯 Graphics/纯数据，不依赖 PNG；`refreshWorldEnvironment` 对天气只读异常兜底 `null`（不改天气校验）；缺图/失败不抛错、不阻断玩法/存档/随机。
- **未验证**：H5 实图（009E 仅锁屏前玩家键盘实测+新游戏实图；009F/010A/010B/010C 与顾客动画/GIF、事件天气可见变化、TUNING 实玩待补）、Creator 对 pixel-v3 手写 meta 与 `weather_business_rules.json` 等的实际导入、微信/真机、性能；离线预览图（`docs/evidence/TASK-009F/`、`docs/evidence/TASK-010B/previews/`、`art-source/.../preview/`）不是 H5 截图。详见 [ART-STYLE-GUIDE](ART-STYLE-GUIDE.md) §14.3 与 [ARCHITECTURE](../ARCHITECTURE.md) §18.6。

## 10. TASK-009G 商店采购 / 补货 / 定价 UI（2026-12-24 晚，无新增/修改 PNG）

- **素材结论**：`assets/resources/art/` 仍 **47 PNG**；TASK-009G **未新增、未修改任何素材/`.meta`、未引入新依赖**。`panel_bg` 深暖木 9-slice 底板保留；`button_*` 4 张贴图**仍未消费**（改由 `ShopView`/`ModalController` 以 token 化 Graphics 自绘按钮/行/滑条）；商品图标仍来自 `PixelArtLibrary.getProductIcon`（32×32 图集；缺图回退纯文字）。
- **统一 token（`ShopThemeTokens`）**：`INK_PANEL #173044`、`INK_ROW #203D4B`、`WOOD_BUTTON #704725`、`WOOD_STROKE #D7A866`、`GOLD_TEXT #F1C96D`、`MINT_ACTION #2B9278`、`CORAL_STATUS #E98C78`、`MUTED_TEXT #B9C8C6`；选中行 `#5C4B2D`、滑块暖白 `#F4E7C7`、禁用 `#778187`（55%）；缺货仅 4px 左条+`[缺货]` 标签+珊瑚状态字，不整行珊瑚/酒红。
- **规范/实现**：详见 [ART-STYLE-GUIDE](ART-STYLE-GUIDE.md) §15、[ARCHITECTURE](../ARCHITECTURE.md) §18.7、[TASK-009G](../tasks/TASK-009G.md)、[证据](../evidence/TASK-009G/README.md)。改后 12 张 after 在 `docs/evidence/TASK-009G/after/`（+`capture-measure.json`）；改前 7+2 张在 `docs/evidence/UI-PURCHASE-SHELF-2026-12-24/`。auto 测试 86 文件 546 项全通过；无并排合成图/滚动拖拽 H5 专项断言/库存·收银逐状态重拍；无微信真机。
