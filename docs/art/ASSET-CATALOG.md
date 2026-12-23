# 原创像素美术资产目录（pixel-v1，2026-12-23）

> 配套规范：[ART-STYLE-GUIDE](ART-STYLE-GUIDE.md)；机器清单/校验：[manifest.json](../../art-source/pixel-v1/manifest.json)（36 PNG、258 项校验 0 失败）；源码与预览：[art-source/pixel-v1](../../art-source/pixel-v1/)；Codex 建议的资产/ID/尺寸/用途索引即本文件。全部为 Pillow 程序化原创，无下载/无 AI 生图/无外部字体；不含文字；`.meta` 由 Cocos Creator 3.8.8 生成。

## 1. 场景环境 `assets/resources/art/environment/`

| 资源 ID / 路径 | 尺寸(px) | 世界范围/对齐 | 主要用途与内容 |
|---|---|---|---|
| `scene_shop` `scene_shop.png` | 960×704 | scene_shop 0..960×0..704；y_img=704−(wy+h) | 暖木杂货店：三组货架(140,420,220×60)/(480,420,220×60)/(760,420,150×60) 与商品、收银台(640,110,230×70)、库存区(120,120,180×130)、门/窗/吊灯/盆栽/地垫/出口地板 |
| `scene_market` `scene_market.png` | 1344×832 | scene_market 0..1344×0..832；y_img=832−(wy+h) | 农贸市场：8 个摊位（早点/调料/肉/日杂/蔬菜/水果/干货/粮油，棚布与商品各异）、采购点桌(590,370,160×60)、石/砖地、水渍、竹筐、灯笼、出口 |
| `scene_old_street` `scene_old_street.png` | 2048×1024 | scene_old_street 0..2048×0..1024；y_img=1024−(wy+h) | 老城街道：北排供销社旧址/老街理发店/早点铺/五金杂货(y760..1000)、南排居民楼/邮电所/裁缝铺/老照相馆(y0..240)、公告栏(1024,300)、路灯、树、长椅、自行车、猫、摊位/晾衣/邮筒/布卷/相框等；脚本 `scene_old_street_lead.py`（主代理基于 scene_common 补全，在 manifest 登记） |

## 2. 角色 / 头像 `assets/resources/art/characters/`

- 角色图集 `characters/<id>/sheet.png`：**384×144**，8 列×2 行，48×72/格；列顺序 **`down, down_left, left, up_left, up, up_right, right, down_right`**；行 **0=idle，1=walk**。脚底锚点 `(24,68)`（世界节点=脚底，sprite 子节点中心在 y=+32 左右）；walk 约 7–9 fps（本次运行时按移动切换到 walk 行，静止回 idle 行，未做多帧循环）。全部透明 RGBA、深青墨描边、暖左上光。
- 头像 `characters/portraits/<id>.png`：32×32（运行时已加载，当前 UI 尚未消费；可用于后续对话/关系）。
- 6 个角色 ID（与 `customer_archetypes` 对应）：`player`（米色/暖棕围裙店主）、`employee`（青绿帽/围裙店员）、`customer_student`（学生帽/书包/红领巾）、`customer_resident`（暖橙居民）、`customer_office_worker`（白衬衫/淡紫外套/公文包）、`customer_frugal_resident`（灰绿节俭居民）。

## 3. UI `assets/resources/art/ui/`

| ID / 文件 | 尺寸 | 九宫格/用途 |
|---|---|---|
| `panel_bg` | 128×128 | 奶油纸面+木/砖边框+点阵纹理；运行时 `SLICED` inset 28×4，并着色 `rgb(104,96,84)` 成深暖木纸面，保证奶油/金色文字对比（`ModalController`） |
| `button_normal` `button_primary` `button_warn` `button_disabled` | 96×40 | L/R slice18、T/B slice16；已导入加载，当前按钮仍用暖色 Graphics 描边/填充（未消费贴图，待统一替换） |
| `hud_bg` | 1280×64 | 顶部像素 HUD 条：青灰木框/米金纹/铃铛与暖色点缀；`ClockDebugView` 拉伸到 viewport.width−20×barHeight+10 |
| `title_bg` | 1280×720 | 暮色县城小店像素街景（右侧店铺/树/摊车，左侧暗区）；开始/标题状态（视口≥920×480）全屏背景，左侧 `panel_bg` 菜单 + 右侧品牌字。游戏内存档不显示 |

## 4. 图标 `assets/resources/art/icons/`（均 32×32，透明底描边）

| 图标 | 映射/用途 | 图标 | 映射/用途 |
|---|---|---|---|
| `icon_clock` | 日期/时间 | `icon_money` | 资金（HUD 已消费 clock/money） |
| `icon_stock` | 库存 | `icon_shelf_restock` | 补货/上架 |
| `icon_price_tag` | 定价/改价 | `icon_cart` | 采购/购物车 |
| `icon_cashier` | 收银/结算 | `icon_employee` | 员工 |
| `icon_consult` | 咨询 | `icon_bill` | 经营账单/费用 |
| `icon_event_heat` | 持续高温事件（HUD 横幅已消费） | `icon_event_rain` | 连续阴雨事件 |
| `icon_event_sports` | 学校运动会事件 | — | 其余 8 图标已加载，UI 当前未全部消费 |

## 5. 商品图集 `assets/resources/art/shop/products.png`

128×64，4×2 格，32×32；顺序：`item_bottled_water`, `item_spicy_snack`, `item_instant_noodle`, `item_potato_chips`, `item_biscuit`, `item_gel_pen`, `item_exercise_book`, `item_boxed_milk`；`item_eraser` 复用格 6、`item_chewing_gum` 复用格 4（manifest `products.itemAssetMap` 有映射；本次运行时加载但尚未在货架/采购 UI 逐项消费，货架商品由场景图绘制）。

## 6. 实际消费清单（TASK-009D）

- **已上屏**：3 场景；6 角色 idle/walk（玩家 8 方向、顾客/员工按移动方向）；HUD 底板+时钟/资金图标；面板九宫格；标题页背景+品牌字；事件横幅图标（高温/阴雨/运动会）。
- **已加载未消费**：4 按钮贴图、8 个非事件图标、6 头像、商品图集（保留供下一迭代）。
- **回退**：`PixelArtLibrary.ensureLoaded()` 失败时 `PixelArtLibrary.getCurrent()=null`，`WorldView` 回退旧 Graphics 灰盒、`EmployeeWorldView`/`CustomerWorldView` 回退几何占位、`ModalController` 回退暖色 Graphics 面板、`ClockDebugView` 回退暖色 Graphics 顶栏、`SaveMenuView` 回退全幅弹窗；玩法/存档不依赖美术。加载器对 `resources` bundle 冷启动就绪竞态做有限重试，并正确区分成功回调 `error===undefined`。
