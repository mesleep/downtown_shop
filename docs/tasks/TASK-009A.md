# TASK-009A 原创像素风美术包（pixel-v1）：规范、生成来源、资源清单与样张

- **任务 ID**：TASK-009A（2026-12-23，用户授权批次 ②：真实原创像素风美术替换灰盒，可生成素材，必须统一并实际接入 Cocos）
- **状态**：**IMPLEMENTED_PENDING_REVIEW**（36 PNG / 258 校验 0 失败；H5 实图已产出，见证据 README；等待用户统一验收，未 push；代码接入见 [TASK-009D](TASK-009D.md)）
- **规范权威**：[docs/art/ART-STYLE-GUIDE.md](../art/ART-STYLE-GUIDE.md)（美术子代理 pixel-artist 维护，约 365 行；本文只做摘要与索引，**不修改该指南**）
- **机器可读清单**：[art-source/pixel-v1/manifest.json](../../art-source/pixel-v1/manifest.json)
- **相关**：[TASK-009D](TASK-009D.md)（Cocos 运行时加载/场景/角色/UI/事件整合/回退）、[TASK-009C](TASK-009C.md)（事件图标）、[DECISIONS](../DECISIONS.md) ADR-032、证据 [docs/evidence/TASK-009/README.md](../evidence/TASK-009/README.md)

## 1. 目标与边界

- 用**原创、统一风格**的像素美术替换早期灰盒占位：3 张场景、6 套角色（8 方向 × 2 帧）+ 6 头像、13 个 32×32 图标、7 件 UI（面板/4 按钮/HUD 条/标题插画）、1 张 4×2 商品图集。
- 允许并实际采用**程序化生成素材**（本地 Python 脚本逐像素/矢量绘制）；不下载/不临摹商业素材、不使用 AI 生图、不引用外部字体、不联网；游戏 PNG 内不烧录任何文字。
- 必须**真实接入 Cocos 3.8.8 工程**（`assets/resources/art/`，由 Creator 导入生成 `.meta`），缺资源时表现层回退旧灰盒，玩法/存档不因美术失败而失败；详细接入与回退见 [TASK-009D](TASK-009D.md)。
- 不改既有碰撞/地图/经济/收银/员工/存档规则；场景按 `locations.json` 世界坐标 1:1 对齐，不修改地图数据。
- **未做**：音频、动态粒子/特效、字体、额外动画帧（跑步/呼吸/使用道具）、NPC 全身像之外的立绘、多语言贴图；微信/真机实际显示未验证。

## 2. 风格规范摘要（完整见 ART-STYLE-GUIDE）

| 维度 | 约定 |
|---|---|
| 主题 | 温暖、生活化的中国县城日常：傍晚暖光、街坊气、老供销社、青石板老街、农贸市场、杂货铺 |
| 关键词 | 奶油米黄墙面 · 蜂蜜色木材 · 深青灰轮廓 · 柔和草木绿 · 砖红/灯笼橙强调 · 淡蓝玻璃与水 · 中低饱和（无霓虹色） |
| 视角 | 俯视 + 轻微 3/4 视角（地面俯视、建筑完整立面/门面朝街）；角色 3/4 chibi，头身比约 2.4（与早期“2.2–2.5 头身”约定一致） |
| 光照 | 统一**左上**来光：左上受光、右下暗；暖灯光晕用有序抖动/半透明椭圆（硬边、无模糊） |
| 轮廓 | 统一深青灰 `#263638`；角色/图标 2px；场景大件 2px、小物/内部线 1–2px；全部硬边、无抗锯齿 |
| 明暗 | 每种材质 3–4 阶（高光/基色/暗部/深影）；角色/图标 1px 高光；场景靠色阶+颗粒+接缝+投影 |
| 原创红线 | 不下载/临摹商业或参考游戏素材、不使用 AI 生图、不使用外部字体文件、PNG 内无中英文/数字文字（招牌/价签/菜单/公告栏用图形/色块/抽象横线，文字由 Cocos Label 叠加） |

**核心色（完整 100+ 色见指南 §3 / `palette.py` / `manifest.style.paletteHex`）**：
`ink #263638` · `cream #FFF1D6` / `cream_mid #F6E3BE` · `wood #B57F4F` / `wood_light #CF9A64` / `wood_dark #754D31` · `brick #BE634C` · `gold #EFBF60` · `leaf #8DB070` · `teal #4FA79C` · `sky #A8D7DC` · `orange #EB9350`。

**网格与坐标**：
- 1 世界单位 = 1 设计像素 = 1 PNG 像素；环境场景按区域尺寸 1:1 输出，完全不透明。
- 世界 y 向上，PNG y 向下：`image_x = world_x`；`image_y = regionHeight - (world_y + height)`；`regionHeight` 为 704（shop）/ 832（market）/ 1024（old_street）。`locations.json` 中每个障碍/摊位/采购点/建筑矩形精确换算，见指南 §4 与 `manifest.environments[].landmarks[].imageRect`；仅屋檐/灯罩/光晕/地垫/绿植等非碰撞装饰允许出挑。
- 角色格 `48×72`，8 列 × 2 行，整表 `384×144`；列顺序固定 `down, down_left, left, up_left, up, up_right, right, down_right`；行 `0=idle`、`1=walk`；脚底锚点约 `(24, 68)`，建议 `anchor=(0.5, 0)`，底部保留透明边；右半侧由左半侧镜像。
- 九宫格：`panel_bg` 128×128，建议 slice 24/24/24/24；按钮 96×40，slice 左右 18 / 上下 16。
- 图集/图标/头像：32×32；图标统一 2px 深青描边圆角徽章；头像为圆角徽章底 + 正面头部 1:1 裁切；商品 4×2 透明底小物。

## 3. 生成来源与可重复性

- **100% 代码原创绘制**：全部 PNG 由 `art-source/pixel-v1/` 下 Python 脚本用 bundled Pillow 12.3.0 + numpy 逐像素/矢量多边形/硬边椭圆/抖动/色阶绘制；本地离线，不下载、不临摹、不引用任何商业游戏/素材包/图片/字体/音频，不使用 AI 图像生成器。
- **无外部字体/无文字**：游戏 PNG 无任何文字；`contact-sheet.png` 与预览中的标签使用 Pillow 自带默认字体，仅存在于 `art-source/pixel-v1/preview/`，不进入 `assets/`。
- **生成入口**：

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 art-source/pixel-v1/generate_art.py
```

  约 3 秒；重写 `assets/resources/art/{characters,characters/portraits,icons,shop,ui,environment/scene_shop.png,environment/scene_market.png}`、`art-source/pixel-v1/preview/*`、`manifest.json`；**不删除/不修改**任何 `.meta`、`temp/`、`library/`、`build/`、代码或主文档；**不覆盖** `environment/scene_old_street.png`（只校验并登记）。`art-source/pixel-v1/__pycache__/` 为本机缓存（不属于交付资源）。

| 脚本 | 职责 |
|---|---|
| `palette.py` | 统一调色板（基础色、RGBA 常量、hex 分组；`paletteHex` 供 manifest/指南引用） |
| `pixelkit.py` | 硬边绘制原语（圆角矩形/椭圆/多边形/Bresenham 线、外描边、抖动/光晕、纹理、Nearest 预览、PNG 保存） |
| `characters.py` | 6 角色 × 5 基础视角（down / down_left / left / up_left / up，右半镜像）× idle/walk + 32×32 头像 |
| `icons.py` | 13 个图标 + 4×2 商品图集 |
| `ui.py` | 面板九宫格、按钮 ×4、`hud_bg`、`title_bg` 标题/菜单插画 |
| `scene_common.py` | 地面/墙/瓦顶/门窗/遮阳篷/灯笼/树/绿植/竹筐/农产品等场景部件 |
| `scene_shop.py` / `scene_market.py` | 杂货店内景（960×704）、农贸市场（1344×832） |
| `generate_art.py` | 总入口：生成、预览、contact sheet（2400×5094）、manifest、**258 项自动校验** |
| `scene_old_street_lead.py` | **主代理补全的老街场景生成脚本**（不在自动生成范围；美术脚本只校验/登记） |

> 说明：`art-source/pixel-v1/` 当前交付脚本为 `generate_art.py`、`palette.py`、`pixelkit.py`、`characters.py`、`icons.py`、`ui.py`、`scene_common.py`、`scene_shop.py`、`scene_market.py`、`scene_old_street_lead.py`（以及 `__pycache__/` 本机缓存，不属于交付资源）；指南 §12 提到的 `scene_street.py` 接管入口当前不在交付目录中。

- **校验结果（manifest 实测）**：`validation.totalChecks=258`、`failed=0`、`issues=[]`；`files` 36 项（路径/尺寸/字节/sha256）；`previews`、`qa-report.json` 已生成。检查项含全部尺寸、透明/非空、角色每格边距、idle≠walk、场景不透明、货架/收银台/库存区/摊位/采购点区域颜色多样性等；`manifest.oldStreet.sha256 = c0c2432132070b60660e4ed6818f8c9cde1ed88b588df329d6773a30470aa13a`。

## 4. 资源清单（`assets/resources/art/`，36 PNG）

| 类别 | 路径 | 尺寸 | 数量 |
|---|---|---|---:|
| 环境 | `environment/scene_shop.png` | 960×704 | 1 |
| 环境 | `environment/scene_market.png` | 1344×832 | 1 |
| 环境 | `environment/scene_old_street.png`（主代理补全，美术脚本只校验/登记） | 2048×1024 | 1 |
| 角色 | `characters/{player,employee,customer_student,customer_resident,customer_office_worker,customer_frugal_resident}/sheet.png` | 384×144（8 列×2 行，48×72/格） | 6 |
| 头像 | `characters/portraits/{同上 6 id}.png` | 32×32 | 6 |
| UI | `ui/panel_bg.png`（128×128，九宫格）、`ui/button_{normal,primary,warn,disabled}.png`（96×40）、`ui/hud_bg.png`（1280×64）、`ui/title_bg.png`（1280×720） | 见左 | 7 |
| 图标 | `icons/icon_{clock,money,stock,shelf_restock,price_tag,cart,cashier,employee,consult,bill,event_heat,event_rain,event_sports}.png` | 32×32 | 13 |
| 商品 | `shop/products.png`（4×2，32×32/格） | 128×64 | 1 |
| **合计** | | | **36** |

- 所有 PNG 由 Creator 3.8.8 导入，相邻 `.meta` 由 Editor 生成并随资源保留；美术脚本不创建/不修改 `.meta`。`.meta` 的具体过滤/采样设置在导入时由 Creator 管理；运行时 `PixelArtLibrary` 另对加载到的 SpriteFrame 尽力设置 Nearest/无 mipmap/Clamp。
- 角色设定（详见指南 §5）：`player` 年轻店主（奶油衬衫+暖棕围裙）；`employee` 年轻店员（青绿帽/围裙+金胸牌）；`customer_student` 学生（亮蓝运动外套+红领巾+橙棕书包）；`customer_resident` 普通居民（暖橙开衫+米色斜挎包）；`customer_office_worker` 上班族（靛蓝西装+青绿领带+公文包）；`customer_frugal_resident` 节俭型居民（灰绿外套+鸭舌帽+布包）。所有角色共用骨架比例，靠发型/帽饰/服饰/包袋/配色区分。
- 图标语义映射（指南 §7）：`icon_clock` 时间、`icon_money` 资金、`icon_stock` 库存、`icon_shelf_restock` 补货、`icon_price_tag` 定价、`icon_cart` 采购车、`icon_cashier` 收银、`icon_employee` 员工、`icon_consult` 咨询、`icon_bill` 账单、`icon_event_heat/rain/sports` 事件（高温/阴雨/运动会）。
- 商品图集格序：0 瓶装水、1 辣条、2 方便面、3 薯片、4 饼干、5 中性笔、6 作业本、7 盒装常温奶；`item_eraser` 复用 6（作业本）、`item_chewing_gum` 复用 4（饼干），`manifest.products.itemAssetMap` 给出每项 `cell/exact`。
- 资产映射（`PixelArtLibrary.ts`）：`PIXEL_ART_ENVIRONMENT_PATHS`（3）、`PIXEL_ART_CHARACTER_PATHS`（6）、`PIXEL_ART_UI_NAMES`（7）、`PIXEL_ART_ICON_NAMES`（13）、头像 6、商品 1；加载路径为 `resources.load("art/.../spriteFrame", SpriteFrame)`。

## 5. 样张与预览

| 样张 | 位置 | 说明 |
|---|---|---|
| 总览 contact sheet | `art-source/pixel-v1/preview/contact-sheet.png`（2400×5094） | 全部资产总览（排版预览用 LANCZOS 缩放环境/标题/UI 长图；角色/图标/头像/商品按整数倍 Nearest 展示；非游戏资源） |
| 场景预览 | `art-source/pixel-v1/preview/scene_shop.png`、`scene_market.png`、`scene_old_street.png` | 三张环境全图 1:1 |
| 标题/UI/图标/商品/头像/角色表预览 | `preview/title_bg.png`、`ui_kit.png`、`icons_x4.png`、`products_x6.png`、`portraits_x4.png`、`characters/<id>_sheet_x3.png` | 供审阅；实际游戏内以 `assets/resources/art/` 原图为准 |
| 自动校验报告 | `art-source/pixel-v1/preview/qa-report.json`、`manifest.validation` | 258 项 / 0 失败 |
| **H5 实机截图** | **已完成**（`docs/evidence/TASK-009/h5-*.png` 12 张） | 标题页、像素杂货店、玩家/顾客/员工精灵、HUD、收银弹窗、事件横幅、农贸市场、老街；见 [证据 README](../evidence/TASK-009/README.md) §3 |

> 本文档编写时尚未由主代理回填 H5 截图；Event Studio 的 3 张截图不属美术资源实机图。美术资源未在 Creator 编辑器内截图验证（遵循分工：美术不运行/重启 Creator），实际显示以主代理 H5 实图为准。

## 6. 已知限制与未完成项（与指南 §12 一致）

1. **`scene_old_street.png`**：由主代理在接入阶段生成并落盘（`scene_old_street_lead.py`）；美术包的 `generate_art.py` 只校验其 2048×1024、不透明（alpha 极值 255）并纳入 manifest/contact sheet，不自动重生成、不覆盖；未对其像素内容做进一步打磨。指南提到的 `scene_street.py` 接管入口当前不在交付目录（未接管/未替换主代理版本）。
2. **角色仅 2 帧（idle/walk）**：无 4 帧跑步/呼吸/使用道具动画；3/4 方向为简化 chibi 处理（非完整 8 向逐帧手绘），右半侧镜像；当前运行时接入只做“移动显示 walk 行、静止显示 idle 行”，**未做两帧交替播放**（见 TASK-009D）。
3. **商品图集 4×2 共 8 格**：覆盖 10 个商品中的 8 个；`item_eraser`、`item_chewing_gum` 分别复用作业本格/饼干格；当前运行时未在 UI 中消费 `products.png`（已加载待用，见 TASK-009D）。
4. **无音频、无动态粒子/特效、无字体、无立绘/半身像**；雨/热/运动仅静态 32px 图标；蒸汽/光晕/灯笼光为场景静帧。
5. **预览缩放**：`contact-sheet.png` 中环境/标题/UI 为排版使用 LANCZOS 缩放，非游戏内表现；游戏内 PNG 全为 1:1 硬边像素。若用非整数倍缩放会破坏像素清晰度。
6. **九宫格接入差异**：指南建议 `panel_bg` slice 24；当前 `ModalController` 运行时设 inset 28（见 TASK-009D），以实际代码为准，是否回调 24 待 H5 实图评估。按钮九宫格 PNG 已加载但当前 Modal 按钮仍为暖色 Graphics 绘制（未切换为像素按钮贴图），见 TASK-009D。
7. **HUD 宽高**：`hud_bg` 为 1280×64 设计；当前代码将 HUD 底图设为 `viewport.width-20 × (barHeight+10)` 拉伸，超宽/长屏效果待 H5 截图确认。
8. **未验证**：Creator 中导入设置（Filter/Compress/Trim/九宫格 Border）需主代理在实机确认；H5 实图、微信小游戏/真机显示未验证；无真机性能数据。
9. 美术指南/资源由美术子代理 pixel-artist 交付；后续改图请同步重跑 `generate_art.py`、更新 `manifest.json` 并保持 258 项校验通过（或说明变更），同时复核 `PixelArtLibrary.ts` 的路径/尺寸常量。

## 7. 验收与证据

- **自动化/校验**：`art-source/pixel-v1/manifest.json` → 36 files、258 checks / 0 failed；`assets/resources/art/` 实际 36 个 PNG 与清单一致（本文编写时实测清点 36；`generate_art.py` 由美术实测约 3 秒）。
- **接入**：代码层见 [TASK-009D](TASK-009D.md)；`typecheck:core` 0（主代理实测）。
- **H5/实图**：已完成，见 `docs/evidence/TASK-009/README.md` §3；缺资源回退代码保留但未做删除资源的 H5 破坏性验证。
- **验收口径**：视觉风格统一、原创来源可追溯、真实接入且可回退；最终审美与清晰度由主代理/用户人工复核。
