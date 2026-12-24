# 《小城有间店》原创像素美术风格指南（ART-STYLE-GUIDE · pixel-v1 / pixel-v2 / pixel-v3）

> **适用范围（2026-12-24 当前）**：`assets/resources/art/` 下全部像素资产 = **pixel-v1 基础包**（3 场景、6 头像、7 UI、13 图标、1 商品图集）+ **pixel-v2 六套动画角色图集**（`384×360`、8 列×5 行，替换 pixel-v1 的 `384×144` 旧角色表；旧版为 legacy）+ **pixel-v3 季节视觉**（4 patch + 7 粒子，11 PNG）。
> 生成源码/清单：`art-source/pixel-v1/`、`art-source/pixel-v2/`、`art-source/pixel-v3/`；机器可读清单为各目录 `manifest.json`；pixel-v1 总览 `art-source/pixel-v1/preview/contact-sheet.png`。
> 本文描述美术规范与资源映射，不改动代码/主文档；接入以实际代码与 [ARCHITECTURE](../ARCHITECTURE.md) §18 为准。**§1–§13 为 pixel-v1 基础规范（角色 2 行规格保留为 legacy）；§14 为 2026-12-24 pixel-v2/pixel-v3 增补与当前线上口径**。资产索引见 [ASSET-CATALOG](ASSET-CATALOG.md)。

---

## 1. 风格定位

- **主题**：温暖、生活化的中国县城日常。傍晚暖光、街坊气、老供销社、青石板老街、农贸市场、杂货铺。
- **视觉关键词**：奶油米黄墙面 · 蜂蜜色木材 · 深青灰轮廓 · 柔和草木绿 · 砖红/灯笼橙强调 · 淡蓝玻璃与水 · 中低饱和（无霓虹色）。
- **视角**：俯视 + 轻微 3/4 视角（地图地面为俯视，建筑为完整像素立面，门面朝街）。
- **光照**：统一光从**左上**来；物体左上受光、右下暗；暖色灯光/光晕用有序抖动或半透明椭圆叠加（硬边、无模糊）。
- **轮廓**：统一深青灰 `#263638` 描边。角色与图标 2px；场景大件 2px、小物/内部结构 1–2px；全部硬边，无抗锯齿。
- **材质明暗**：每种材质 3–4 阶（高光 / 基色 / 暗部 / 深影）。角色与图标带 1px 高光；场景靠色阶 + 细颗粒 + 接缝 + 投影表达体积。
- **禁止项**：商业/参考游戏素材下载或临摹、AI 生图内容、外部字体文件、任何中文/英文/数字文字烧录进 PNG（招牌、价签、菜单、公告栏等一律用图形/色块/抽象横线代替，文字由 Cocos Label 叠加）。

---

## 2. 网格、尺寸与通用约定

| 项目 | 规格 |
|---|---|
| 世界单位 | 1 世界单位 = 1 设计像素 = 1 PNG 像素（`tileSize=1`，`1280×720` 设计画布） |
| 环境场景 | 按 `locations.json` 区域尺寸 1:1 输出：`960×704` / `1344×832` / `2048×1024`，完全不透明 RGBA |
| 图标网格 | `32×32`（2px 深青描边 + 2px 彩边 + 奶油内底；内区 4..27 绘制） |
| 角色格 | 当前（2026-12-24，pixel-v2 动画图集，见 §14.1）：`48×72`，`8 列 × 5 行`，整表 `384×360`；旧 pixel-v1（legacy）：`8 列 × 2 行`、`384×144` |
| 头像 | `32×32`（圆角徽章底 + 正面头部） |
| 商品图集 | 单格 `32×32`，`4 列 × 2 行`，整表 `128×64` |
| 九宫格 | `panel_bg.png` 128×128，`slice=24`；按钮 96×40，`slice=左/右 18，上/下 16` |
| PNG 色彩 | RGBA 32-bit；角色/图标/头像/商品/按钮/面板为透明底（alpha 外缘干净，透明像素 RGB 归零）；场景为全不透明 |
| 预览缩放 | 只用 Nearest Neighbor（整数倍）看像素；contact sheet 中环境/标题为排版用 LANCZOS 缩放，**非游戏资源** |

### 2.1 世界坐标 → 图像坐标

Cocos 世界 y 向上，PNG 行从上到下：

```
image_x = world_x
image_y = regionHeight - (world_y + height)
```

`locations.json` 中每个障碍/摊位/采购点/建筑的 `x, y, width, height` 都精确换算为图像矩形，详见 `manifest.json → environments[regionId].landmarks[].imageRect` 与 §4 各表。

**对齐原则**：主体的落脚/占地矩形严格落在给定盒内；仅屋顶瓦檐（≤5px）、吊灯灯罩、灯光/阴影/地垫/绿植等非碰撞装饰允许出挑。所有场景对齐均由 `generate_art.py` 的自动校验（区域颜色多样性、尺寸、透明度）与人工对照 `locations.json` 确认。

---

## 3. 调色板（核心色，完整 100+ 色见 `palette.py` / `manifest.json → style.paletteHex`）

### 3.1 轮廓与中性
| 名称 | Hex | 用途 |
|---|---|---|
| ink | `#263638` | 主描边（角色/图标/场景大件 2px） |
| ink_soft | `#34494A` | 次级描边、镜框、内部线 |
| ink_light / ink_ghost | `#4C6461` / `#6B807A` | 阴影内线、远端/弱化结构 |
| white / cream / cream_mid | `#FFF9EC` / `#FFF1D6` / `#F6E3BE` | 高光、奶油底、纸面 |
| cream_dark / cream_shadow / parchment | `#E8CFA3` / `#D3B482` / `#F9EBCF` | 纸面暗部、布面、羊皮纸 |

### 3.2 暖木
`wood_hi #E4B57E` · `wood_light #CF9A64` · `wood #B57F4F` · `wood_mid #96653E` · `wood_dark #754D31` · `wood_deep #533727` · `wood_shadow #3E2B22`
用于地板、货架、柜台、门窗框、木牌、长椅、木箱、梁柱。

### 3.3 砖红 / 灯笼
`brick_hi #E79676` · `brick_light #D67D61` · `brick #BE634C` · `brick_mid #A24E3D` · `brick_dark #833D33` · `brick_deep #622E2A` · `lantern #E96D40` · `lantern_hi #FFAE63` · `lantern_dark #B7472E`
用于遮阳篷、灯笼、招牌、砖墙、地毯、主按钮。

### 3.4 暖金 / 麦色
`gold_hi #FFEFB5` · `gold_light #FAD986` · `gold #EFBF60` · `gold_mid #D49E44` · `gold_dark #A97A36` · `amber #E3913E` · `amber_dark #B86D2D`
用于铜钱、招牌字框/铆钉、采购点台布、粮食、灯光、警示按钮。

### 3.5 草木绿 / 青绿
`leaf_hi #D5E6A8` · `leaf_light #B2CF8C` · `leaf #8DB070` · `leaf_mid #6D925D` · `leaf_dark #50744E` · `leaf_deep #375541` · `sage #A8BBA0` · `sage_mid #839C82` · `sage_dark #617C68`
`teal_hi #9FD9CE` · `teal_light #72C4B8` · `teal #4FA79C` · `teal_mid #3A8782` · `teal_dark #2D6B6C` · `teal_deep #225157` · `teal_ink #1B4049`
用于蔬菜/绿植、店员围裙与帽、招牌/门框、普通按钮、碗碟、茶水。

### 3.6 蓝 / 玻璃 / 水
`sky_hi #E6F3F3` · `sky_light #C9E7E9` · `sky #A8D7DC` · `sky_mid #80BEC9` · `sky_dark #5E9DAC` · `blue #45869E` · `blue_dark #32667F` · `indigo #4E5683` · `indigo_light #737BA8` · `indigo_dark #383F63` · `water #74BBD1` · `water_hi #B6E5EC` · `water_dark #4D8FA8`
用于玻璃、水洼、学生帽/书包、上班族西装、雨云/雨滴、五金店遮阳篷。

### 3.7 石 / 土 / 铺地 / 瓦
`slate` 系：`#E0E4D6` `#C4CDC1` `#A6B2A9` `#879791` `#687A76` `#4B5E5C`（青石板、瓦顶、铁器）
`stone` 系：`#E5DBC7` `#D0C5AE` `#B8AD97` `#9C9280` `#7E786D` `#5F615B`
`brickstone` 系：`#E0BC9E` `#C59B7C` `#A47C60` `#83634F`（老砖人行道/砖墙）
`mud_hi #DBC196` · `mud #C2A67B` · `mud_mid #A68A64` · `mud_dark #866D51` · `moss #7F9865`

### 3.8 肤色 / 头发 / 服饰点缀
- 肤色：`skin_hi #FFE9C6` · `skin_light #FCD9B0` · `skin #F2C69A` · `skin_mid #DFA97C` · `skin_shade #C58C66` · `skin_deep #9E6B51` · `blush #EE9A80` · `lip #B86256`
- 头发：`hair_dark #332C30` · `hair_brown #483430` · `hair_mid #664838` · `hair_light #896246` · `hair_hi #AD7F58` · `hair_grey #8B8C85` · `hair_grey_hi #BAB8AC`
- 点缀：`plum #7E5A74` · `mauve #BA828B` · `pink #E8ACA3` · `pink_hi #F8D3C8` · `rose #D98285` · `lilac #B8A8CB` · `lilac_dark #897BA3` · `orange #EB9350` · `orange_hi #FABB7A` · `orange_dark #C8703A` · `towel_blue #82B9CC` · `denim #5D7F9E` · `denim_dark #43617C`

> 具体场景/角色内还使用了少量同色系派生色（由上述基色线性混合得到，见 `scene_*.py`、`characters.py`）；全部保持同一色相/明度体系。

---

## 4. 环境场景（`assets/resources/art/environment/`）

所有场景为 2048 等宽体系内的完整像素画；无透明像素、无文字。**地垫、地雕、公告栏、摊位招牌均为图形符号**。

### 4.1 `scene_shop.png` — 杂货店内景 · 960×704（世界 0..960 × 0..704）

| 元素 | locations.json 世界矩形 | 图像矩形 `[x, y, w, h]` | 画面实现 |
|---|---|---|---|
| 顶墙 / 左右墙 / 底墙 | wall_top (0,680,960,24) 等 | 顶 0..24；左 0..24；右 936..960；底 680..704（x400..560 为出口缺口） | 奶油灰泥 + 深木梁柱、两扇横窗（暖色玻璃+小窗帘）、中央木招牌（小铺+菜篮+叶子图形）、彩旗串、踢脚；左右墙为木护墙板；底墙木台基 |
| 零食货架 | (140,420,220,60) | **224, 140, 220, 60** | 3/4 木货架：顶楣招牌（薯片袋+棒棒糖图形）、两层商品（薯片袋/糖果罐/饼干盒/饮料瓶/方便面杯/棒棒糖罐）、层板、奶油价签、踢脚 |
| 日用品货架 | (480,420,220,60) | **224, 480, 220, 60** | 顶楣（洗护瓶+卷纸图形）、两层日用品（按压瓶/卷纸/香皂盒/牙膏+牙刷杯/毛巾/喷雾/收纳罐/小桶） |
| 文具货架 | (760,420,150,60) | **224, 760, 150, 60** | 顶楣（铅笔+作业本图形）、两层文具（笔记本叠/笔筒彩笔/橡皮/直尺/笔袋/蜡笔） |
| 收银台 | (640,110,230,70) | **524, 640, 230, 70** | 暖木台面 + 竖板/青绿嵌板/铜钱圆牌正面；台面道具（底座在盒内、向上略出挑）：复古收银机（显示条+键帽+小票）、扫码枪+底座+红灯、棒棒糖玻璃罐、纸袋堆、笔筒、小多肉；台前青绿小毯；投影在盒底 |
| 库存区 | (120,120,180,130) | **454, 120, 180, 130** | 防滑地垫 + 金色角标；后排三层木货架（纸箱/收纳筐/瓶罐/记录夹板）、前景纸箱堆（胶带/面单图形：星/苹果/叶子/箱子）、打勾清单牌、胶带卷、扫把、库存图标立牌 |
| 底部出口 | x 400..560（world y≈0..24 缺口） | 图像 x 400..560, y 676..704 门槛 + 砖铺门外地面 | 木门槛、铜护角、暖色老砖街面、门侧小地灯、两盆绿植、嵌入式地垫（砖红/奶油菱形纹 + 流苏）、地面双箭头与暖光光池 |
| 生活感装饰 | —（非障碍装饰） | 顶墙下 3 盏搪瓷吊灯（x≈118/482/836）、左上角/右下角/左下角盆栽、收银台旁小木凳+小竹篮、地面落叶/金币、斜射暖光 | 不影响碰撞；装饰物均贴墙/贴边摆放 |

- 木地板：`wood_floor`（19px 横板、错缝、木纹、钉点、暖蜂蜜色），墙边与四角轻微压暗。
- 灯光：吊灯光晕、收银台/招牌暖光、地面暖色光池（有序抖动）——**光晕在最终 PNG 中已合成到不透明底**。

### 4.2 `scene_market.png` — 农贸市场 · 1344×832（世界 0..1344 × 0..832）

| 元素 | 世界矩形 | 图像矩形 `[x, y, w, h]` | 棚布 / 识别图形 |
|---|---|---|---|
| 蔬菜摊 | (220,220,160,70) | **542, 220, 160, 70** | 草木绿+奶油条纹；青菜/番茄/胡萝卜竹筐；叶菜徽 |
| 水果摊 | (500,220,160,70) | **542, 500, 160, 70** | 暖橙+奶油条纹；苹果/橘子/香蕉/葡萄；苹果徽 |
| 干货摊 | (780,220,160,70) | **542, 780, 160, 70** | 棕褐+奶油条纹；蘑菇/红枣/花生/枸杞/木耳串；蘑菇徽 |
| 粮油摊 | (1060,220,160,70) | **542, 1060, 160, 70** | 金黄+奶油条纹；大米/小米/黄豆/红豆麻袋 + 油壶 + 玉米；麦穗徽 |
| 早点摊 | (220,540,160,70) | **222, 220, 160, 70** | 砖红+奶油条纹；蒸笼三叠/油条竹匾/豆浆锅/小碗 + 半透明蒸汽/热气；包子徽 |
| 调料摊 | (500,540,160,70) | **222, 500, 160, 70** | 灰紫+奶油条纹；酱/油/醋瓶、辣椒串、蒜辫、香料；辣椒蒜头徽 |
| 肉摊 | (780,540,160,70) | **222, 780, 160, 70** | 青灰蓝+奶油条纹；挂香肠/腊肉、案板鲜肉、老秤；肉块+刀徽 |
| 日杂摊 | (1060,540,160,70) | **222, 1060, 160, 70** | 靛蓝+奶油条纹；搪瓷盆/暖水瓶/扫把/搪瓷杯/小桶；桶+扫把徽 |
| 采购点 | (590,370,160,60) | **402, 590, 160, 60** | 金色台布 + 木桌 + 天平招牌（金币点缀）；台面：账本+铅笔、算盘、立式铜天平、钱箱+钞票、印章印泥；台布中央菜篮+铜钱圆牌；两侧木柱 |

- 默认摊位装饰：后帘布、木台面、格纹前裙（菱形纹）、挂绳图形木牌、棚顶小三角旗、小灯笼、价签、摊前小凳/竹筐。
- 地面分层：中央主路青石板（72×42 大板、苔藓、裂纹、补丁）；上下外圈老红砖；两排摊位周围砂土区（抖动边过渡）；两条排水格栅沟（图像 y≈314–324、514–524）；水洼 6 处；散落菜叶/豆粒/纸屑；入口暖光带。
- 顶部围墙（图像 0..32）：瓦压顶 + 红砖墙 + 砖垛 + 中央木匾（太阳/菜篮/蔬果/铜钱徽）+ 红灯笼串 + 三角彩旗；左右边墙与底墙为青条石，墙根野花/青苔。
- 左侧出口（世界 y 360..480 缺口 → 图像 y 352..472，x 0..24）：暖色石砖街面、木门柱、门灯、盆栽、嵌入地面的**左向箭头徽**（x≈58, y≈412）；入口内侧另有小盆栽/落叶。
- 环境：右上角大树（石树池）+ 空筐木箱；左上角空筐堆/纸箱/扫把/盆栽；左下角大树与野花；右下角板车（竹筐/麻袋/木箱）、洒水壶、靠墙长凳/水桶；顶部左侧「菜篮」图形木牌。
- 采购点/摊位矩形均严格对齐；树冠、灯笼、蒸汽、蒸汽光晕为场景装饰层（无碰撞）。

### 4.3 `scene_old_street.png` — 老城街道 · 2048×1024（世界 0..2048 × 0..1024）

> **来源说明**：该 PNG 由主代理在接入阶段按同一 `scene_common` 风格与对齐坐标补齐（生成脚本 `art-source/pixel-v1/scene_old_street_lead.py`，预览 `preview/_scene_old_street.png`）。`generate_art.py` **不生成、不覆盖**它，只校验尺寸（2048×1024）并登记进 `manifest.json`、`contact-sheet.png` 与 `preview/scene_old_street.png`。

| 元素 | 世界矩形 | 图像矩形 `[x, y, w, h]` | 画面 |
|---|---|---|---|
| 供销社旧址 | (200,760,300,240) | **24, 200, 300, 240** | 红瓦顶、暖米黄墙、红砖墙裙、褪色红星浮雕+爬山虎、砖红金边招牌（星徽+麦穗+小铺）、墨绿木门窗（暖光橱窗+双开门）、小瓦檐、灯笼、绿长凳、盆栽 |
| 老街理发店 | (620,760,280,240) | **24, 620, 280, 240** | 青灰瓦顶、暖杏墙、青绿墙裙、木窗花箱、圆镜/剪刀徽、奶油招牌（剪刀+梳子）、青绿奶油遮阳篷、理发椅/圆镜橱窗、青绿玻璃门、红白蓝旋转灯柱、小黑板 |
| 早点铺 | (1040,760,280,240) | **24, 1040, 280, 240** | 红棕瓦顶、暖黄墙+木梁、奶油招牌（大包子+蒸笼+热气+小碗）、三扇木格亮窗、开放售卖窗（蒸笼/油条/豆浆锅+热气）、红白小遮阳篷、玻璃门+格子门帘、灯笼、门口小桌凳 |
| 五金杂货 | (1460,760,320,240) | **24, 1460, 320, 240** | 灰蓝瓦顶、灰米水泥墙、带铁栏窗+空调外机、蓝漆手绘徽（齿轮+扳手）、深青招牌（扳手+锤子+螺母）、蓝白遮阳篷、开放铺面（挂板工具墙+油漆桶+灯泡+柜台）、青绿玻璃门、竖窗、水桶扫把、小黑板 |
| 居民楼 | (200,0,280,240) | **784, 200, 280, 240** | 灰红瓦顶、旧棕砖+水泥腰线、三层窗（防盗栏/花盆/空调外机/亮灯）、三层晾衣绳（衬衫/裤/裙/毛巾/袜）、绿漆楼道门+雨棚+层号星牌+信箱、红花斗方、盆栽扫把 |
| 邮电所 | (600,0,300,240) | **784, 600, 300, 240** | 墨绿瓦顶、奶油墙+绿瓷砖墙裙、墨绿金边招牌（信封+邮票+邮戳+电波）、三窗+圆形挂钟、绿色双开门、两侧服务窗（邮票/包裹/秤图形）、墨绿邮筒+邮袋、小瓦檐、壁灯 |
| 裁缝铺 | (1040,0,300,240) | **784, 1040, 300, 240** | 暖棕瓦顶、豆沙粉/奶油墙、二层花箱窗+刺绣绷子/线轴圆徽、砖红奶油招牌（剪刀+线轴+纽扣+针）、砖红遮阳篷、橱窗（旗袍人台+布卷+缝纫机）、玻璃门+布帘、布卷木架、折叠布匹窗、小黑板、睡猫 |
| 老照相馆 | (1460,0,300,240) | **784, 1460, 300, 240** | 青灰瓦顶、薄荷绿/奶油墙、拱窗+相机圆徽（青绿底+奶油相机+闪光）、深青金边招牌（胶片孔+相机+胶片盘）、青绿遮阳篷、相框橱窗（人像/合影/风景）、门、三脚架相机橱窗、复古三脚架相机立牌、壁灯、盆栽 |
| 老街公告栏 | 交互点 world (1024,300) | 底座约 **(1024, 724)**，板体 x 986..1062, y 664..730 | 木柱+软木板+小瓦檐+灯笼；公告纸 4 张（图钉、星徽、叶子、照片、红章）；两侧小盆栽、小灯 |
| 出口·杂货店 | exit world (330,520) | 图像 **(330, 504)** | 地面嵌入圆形石雕：砖红环 + 小店铺/遮阳棚图形 + 指向左上箭头；北侧建筑缺口有树/路灯/自行车/长椅，构成可达街景 |
| 出口·农贸市场 | exit world (1414,520) | 图像 **(1414, 504)** | 地面嵌入圆形石雕：砖红环 + 菜篮蔬果图形 + 右向箭头；右侧街景延伸至市场方向 |

- 地面：北侧人行道 y 264..310（老砖顺砌）、路缘石 310..318、车行道青石板 y 318..714（76×42 大板、苔藓/裂纹/补丁、中央排水沟 + 格栅盖）、南侧路缘 712..721、南侧人行道 y 721..784（老砖）。
- 氛围：顶部 0..24 傍晚暖空 + 远屋顶/树影（溢出到建筑缺口）；建筑间缺口布置树、暖色路灯、电线杆、长椅、自行车、花箱、粉笔跳房子；路面落叶/水洼/井盖；出口暖光与建筑窗光漫反射。
- 若后续调整 `scene_old_street.png`，请以 `locations.json` 的坐标表为准重生成并重跑 `generate_art.py` 更新 manifest/contact sheet（脚本不覆盖该 PNG）。

---

## 5. 角色精灵表（`assets/resources/art/characters/<id>/sheet.png`）

> **2026-12-24 更新**：线上 6 张角色表已升级为 **pixel-v2 动画图集**（`384×360`、8 列×5 行、row0 idle + row1..4 四步态、8 FPS/0.5s、脚底 y=69）；素材来源、可复现管线、`up_right` 镜像取舍与运行时接入见 **§14.1**。下方 §5 的设计/配色描述仍适用于 pixel-v1 2 行 legacy 图集（已被覆盖，仅 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1` 可重建；新图集沿用角色身份，但像素细节以新素材为准）。

- **文件**：`player`、`employee`、`customer_student`、`customer_resident`、`customer_office_worker`、`customer_frugal_resident`（与 `customer_archetypes.json` 的 4 个顾客 id 完全同名；`player`/`employee` 对应玩家与店员）。
- **整表尺寸**：当前 `384×360`（8 列×5 行，pixel-v2，见 §14.1）；legacy pixel-v1 为 `384×144`、8 列×2 行。每格均为 `48×72`。
- **列 = 方向**（左→右，统一固定顺序）：
  `0 down` → `1 down_left` → `2 left` → `3 up_left` → `4 up` → `5 up_right` → `6 right` → `7 down_right`
  - 语义与输入朝向对应：`down` 面向镜头；`left` 侧面朝左；`up` 背向镜头；`down_left` 左前 3/4；`up_left` 左后 3/4；右半侧由左半侧镜像得到，保证对称一致。
  - 列索引：`col = directionIndex`。
- **行 = 帧**：当前 pixel-v2 为 `row0 = idle`、`row1 = 左脚接触`、`row2 = 支撑脚过渡`、`row3 = 右脚接触`、`row4 = 反向过渡`（4 帧 walk 循环，8 FPS / 0.5s）；legacy pixel-v1 为 `row0 = idle`、`row1 = 单一 walk 姿势`（运行时兼容但不伪造四帧循环）。
- **锚点**：当前动画图集脚底基线 y=69、水平锚点 x=24（legacy pixel-v1 约 y=68）；建议 `anchor=(0.5, 0)` 并以**角色脚底世界坐标**作为节点位置。鞋底/投影在格内，底部保留透明边距。
- **像素密度**：以 48×72 实际像素直接绘制（相对环境，细节更密：1px 五官高光/发丝 + 2px 粗轮廓 + 2–3px 色块），无抗锯齿、无缩放。
- **比例**：全部角色共用同一骨架：头身比约 2.4（头含发 ≈24px，总高 ≈60px），同肩宽/手脚位置；仅靠发型、帽子、服饰、包袋与配色区分身份与轮廓。
- **五官**：正面 3×4 豆豆眼（深色 + 左上白高光 + 暖色反光 + 圆底）、柔和 1–2px 眉、1px 鼻影、三像素微笑、腮红；侧面为单眼+小鼻尖；背面不画五官，以耳朵/发旋/帽子/背包识别。
- **服装与道具一览**：

| id | 中文名 | 发型/头饰 | 上衣/围裙 | 下装/鞋 | 包袋/配件 | 主色识别 |
|---|---|---|---|---|---|---|
| `player` | 主角·年轻店主 | 深棕黑蓬松短发 + 两撮呆毛 + 左分参差刘海 | 奶油卷袖衬衫 + 暖棕围裙（胸前店铺爱心、口袋插砖红小笔、腰后蝴蝶结、交叉背带） | 深青灰长裤 + 棕皮鞋 | — | 奶油 + 暖棕 + 深青 |
| `employee` | 年轻店员 | 栗色波波头 + 低马尾；青绿工作帽（金徽+奶油帽带） | 奶油短袖衬衫 + 青绿围裙（奶油口袋、金胸牌、腰后大蝴蝶结） | 深青灰裤 + 棕鞋 | 金胸牌 | 青绿 + 奶油 + 金 |
| `customer_student` | 学生顾客 | 黑短发 + 亮蓝学生帽（金五角星+奶油帽带+后调节带） | 亮蓝运动外套（奶油拉链/胸条/袖条）+ **红领巾**（绕颈+结+三角巾尾） | 靛蓝裤 + 白球鞋（蓝侧条） | 橙棕大书包（双肩带+搭扣；背面：翻盖/双搭扣/奶油前袋/侧网兜） | 亮蓝 + 红领巾 + 橙棕 |
| `customer_resident` | 普通居民 | 暖棕低发髻（砖红发绳）+ 斜分柔顺刘海 + 金耳钉 | 暖橙开衫（奶油内搭、金扣、口袋）+ 奶油 V 领 | 暖棕裤 + 深棕鞋 | 米色斜挎小包（金扣+流苏） | 暖橙 + 米色 + 棕 |
| `customer_office_worker` | 上班族顾客 | 利落侧分短发 + 细框眼镜（镜片高光） | 白衬衫 + 青绿领带 + 靛蓝西装（翻领/口袋巾/金扣） | 深灰西裤 + 棕皮鞋 | 棕色公文包（金锁扣/铆钉，左手提） | 靛蓝 + 白 + 青绿领带 + 棕包 |
| `customer_frugal_resident` | 节俭型居民 | 灰白鬓发 + 灰胡须 + 橄榄棕鸭舌帽（顶扣/帽檐） | 灰绿拉链外套（立领/拉链/胸袋/补丁） | 灰棕裤 + 深棕鞋 | 米色布包（砖红横条 + 绿补丁 + 布提手，左手提） | 灰绿 + 橄榄棕 + 米色 |

- **背面细节**：主角/店员为围裙交叉背带+蝴蝶结；学生为书包大翻盖/前袋/搭扣/提手；居民为发髻+斜挎带+侧包；上班族为西装后中缝/开衩+左手公文包；节俭居民为外套育克/补丁+左手布包。
- **3/4 方向**：`down_left/down_right` 脸与发/帽整体朝行进方向偏移，鼻尖凸起、近眼完整/远眼略窄，背包/侧包在对应侧露出更多；`up_left/up_right` 露出左/右脸颊、耳垂、睫毛与帽檐尖，包袋与帽/发相应偏移。
- **建议帧率**：walk 两帧循环约 **7–9 fps**（0.11–0.14s/帧，视移速 192 u/s 可调）；idle 可静态或 2 fps 轻呼吸（本表 idle 为单帧站姿，无呼吸帧）。方向切换直接换列；停下回 `idle`，移动用 `walk`；无需交叉淡入。
- **接入补充**：当前精灵表为整张 `384×360`（legacy `384×144`）；可在 Cocos 里按 `rect = (col*48, row*72, 48, 72)` 切帧（注意 Cocos 纹理坐标 y 向下 / 框架 rect 原点左上），运行时由 `PixelArtLibrary` 按实际图集尺寸推导行列切帧并缓存，交由 `presentation/animation` 控制器决定 `(列, 行)`（见 §14.1 与 [ARCHITECTURE](../ARCHITECTURE.md) §18.1）。建议 `Sprite.trim=false`、`Sprite.sizeMode=CUSTOM`、节点缩放保持 1（或整屏等比缩放），滤镜 Nearest、关闭 Mipmap。

### 5.1 头像（`assets/resources/art/characters/portraits/<id>.png`，32×32）

- 6 张：`player`、`employee`、`customer_student`、`customer_resident`、`customer_office_worker`、`customer_frugal_resident`。
- 结构：圆角徽章底（2px 墨线 + 分类色边 + 顶部高光 + 底部小圆点）+ 角色正面头部 1:1 像素裁切（不缩放）。
- 用途：HUD 顾客头像、对话框、员工/角色卡片、订单/排队条目；透明圆角外缘。
- 徽章配色：主角 奶油/暖木、店员 青绿/金、学生 天蓝/金、居民 暖橙/砖红、上班族 靛蓝/丁香/金、节俭居民 灰绿/砖红。

---

## 6. UI 资产（`assets/resources/art/ui/`）

| 文件 | 尺寸 | 类型 / 九宫格 | 说明与文字配色建议 |
|---|---|---|---|
| `panel_bg.png` | 128×128 | 九宫格 `slice L/R/T/B = 24`（角饰在 24px 内） | 深青墨线 + 暖木框（左上受光/右下暗）+ 金线凹槽 + 砖红木角饰 + 黄铜钉 + 奶油/羊皮纸亚麻布面（细格纹）。中心 24..104 为低对比布面，可拉伸/平铺。**文字建议深墨 `#263638` 或暖棕 `#5A3A26`**（奶油底对比充足）；标题可配砖红 `#A24E3D`。 |
| `button_normal.png` | 96×40 | 九宫格 `slice L/R=18, T/B=16`；深青蓝底（`#4B7C7E → #30595D`），上缘高光、下缘厚底投影、黄铜小钉 | 次要/普通操作。**文字建议奶油 `#FFF4DC`**（约 5.5:1）。 |
| `button_primary.png` | 96×40 | 同上；砖红底（`#D06A51 → #9C4436`），金色亮边与铆钉 | 主操作：开始营业 / 确认 / 结算 / 进入游戏。**文字建议奶油 `#FFF4DC`**（约 5:1）。 |
| `button_warn.png` | 96×40 | 同上；琥珀金底（`#C9892F → #945B1D`），底部斜纹警示带 + 左上小警示三角（图形，非文字） | 需谨慎操作：结束营业 / 丢弃 / 覆盖存档。**文字建议奶油 `#FFF6E0`**（约 4.5:1；若改深棕字请加粗）。 |
| `button_disabled.png` | 96×40 | 同上；灰绿低饱和（`#7E8A85 → #5F6B66`），无高光、低对比 | 禁用态。**文字建议 `#D9DCD0` 或 `#E6E4D8`**（降低存在感）。 |
| `hud_bg.png` | 1280×64 | 顶部条幅（非九宫格，整宽 1280） | 深青漆面木条 + 顶部瓦檐/瓦当 + 金线木边 + 两端小灯笼与木端柱。**中间 x≈76..1204、y≈10..52 为低对比信息区**；两端 x<64 / x>1216 仅装饰。建议奶油/暖白/金/青绿文字直接叠加（需保证 64px 高度内垂直居中；如沿用现有 HUD 布局，可将 bar 置顶并让标签压在 y 12..52）。 |
| `title_bg.png` | 1280×720 | 标题/开始菜单整幅插画 | 傍晚暖光小城街角：右侧亮灯小杂货店（瓦顶、招牌图形、条纹遮阳篷、暖光橱窗货架、敞开店门、红灯笼、花箱、黑板、长凳、木箱蔬果、门口橘猫）、右侧老槐树、右下路边小摊（条纹棚、暖灯、橘筐、烤红薯、摊主剪影）、左侧暗部（树冠、暗屋、暖窗、复古路灯）；顶星空、云、落日、远山与电线杆。**左侧 x 0..560 为 UI 安全暗区**，适合标题/副标题/菜单按钮；右侧 640..1280 为主体插画，尽量不放大按钮群。无任何文字。全图不透明（已合成不透明底）。 |

**运行时消费现状（2026-12-24）**：`panel_bg` 由 `ModalController` 作 9-slice 底板（运行时把共享帧 inset 设为 28，并着色 `rgb(104,96,84)` 压成深暖木纸面，配奶油/金文字）；`hud_bg` 由 `ClockDebugView` 按视口宽高拉伸；`title_bg` 由 `SaveMenuView` 在标题/开始菜单状态（视口 ≥920×480）作全屏背景 + 右侧品牌字，游戏内存档不显示；4 张 `button_*` 贴图已加载、**当前按钮仍为暖色 Graphics、未消费贴图**。TASK-009F 只读复核 HUD 后未改其字号/布局；按钮贴图替换与 HUD 调整留待后续验收。

**九宫格接入注意事项（Cocos 3.8）**
- 把 PNG 导入为 `SpriteFrame` 后，在 SpriteFrame 检查器里设置 `Border`：面板 `Left=24, Right=24, Top=24, Bottom=24`（设计建议；当前运行时把共享帧设为 28，以 H5 实图为准）；按钮 `Left=18, Right=18, Top=16, Bottom=16`。`Sprite.type = SLICED`，`sizeMode = CUSTOM`，宽高按 8 的倍数取整较稳（建议按钮高 ≥40，面板 ≥96×96）。
- `hud_bg` 可按宽度 1280 直接铺满（`sizeMode=CUSTOM`、高 64 或 64×屏幕宽/1280）；`title_bg` 按 1280×720 或 16:9 等比铺满。
- 不要开启 `Trim`、`Packable` 压缩或双线性过滤，避免 1px 金线/描边发糊。
- 现有 `presentation/art` 若用 `Graphics` 圆角/描边绘制底板，切换为 Sprite 底图后可保留 Label 子节点（置顶层），并参考上表调整字色/字号；本指南不修改代码。

---

## 7. 图标（`assets/resources/art/icons/`，32×32，13 枚）

统一结构：2px 深青描边圆角徽章（r=9）+ 2px 分类色边（带左上受光/右下暗部）+ 奶油内底（r=6，顶部受光、底部压暗）+ 右上小高光；图形 1–2px 墨线、3–4 阶色、左上高光；无文字/字母/数字。建议 1:1 使用；卡片标题处可整数 2×（64px），不要非整数缩放。

| 文件 | 主题 / 图形 | 分类色 | 建议映射与用途 |
|---|---|---|---|
| `icon_clock.png` | 青绿双铃闹钟、奶油表盘、砖红时针+墨分针、金色小脚 | 青绿 | 日期/时间 HUD、营业时段、暂停/日历 |
| `icon_money.png` | 金边青绿钞票（叶纹）+ 前方金铜钱（方孔、高光） | 暖金 | 资金/现金/收入/预算 |
| `icon_stock.png` | 牛皮纸箱（开口小箱+大箱、胶带、易碎星标、面单） | 暖木/牛皮纸 | 库存/仓库/备货 |
| `icon_shelf_restock.png` | 三层木货架（彩色商品）+ 右下绿色圆形白向上箭头徽 | 草木绿 | 补货/上架/一键补满/货架状态 |
| `icon_price_tag.png` | 金边奶油吊牌（红绳、铜钱印）+ 右下小金币 | 砖红/暖金 | 定价/改价/促销/商品价格 |
| `icon_cart.png` | 青绿购物车（车篮格孔、推杆红握把、果品面包牛奶、双轮） | 青绿 | 采购车/购物车/采购点/订单 |
| `icon_cashier.png` | 复古青绿收银机（琥珀显示段、键帽、小票、木钱箱） | 青绿/暖木 | 收银/结算/收银台入口 |
| `icon_employee.png` | 青绿帽栗发店员头像（金帽徽、青绿围裙、奶油胸牌） | 青绿 | 员工/在岗/雇佣/排班 |
| `icon_consult.png` | 奶油大气泡（三青绿点）+ 暖橙小气泡（砖红爱心） | 暖橙 | 咨询/对话/顾客咨询入口 |
| `icon_bill.png` | 奶油账单（砖红抬头、抽象横线、锯齿底）+ 红印章 + 金铜钱 | 砖红 | 账单/经营费用/经营报告 |
| `icon_event_heat.png` | 金色太阳（橙光芒）+ 右侧温度计（红柱、刻度） | 砖红/橙 | 事件：高温/酷暑/炎热天气 |
| `icon_event_rain.png` | 蓝灰雨云（奶油/天空蓝受光）+ 三颗水滴 | 蓝/水色 | 事件：下雨/雨天/雨天客流 |
| `icon_event_sports.png` | 砖红三角旗（金星）+ 金双耳奖杯 + 底部跑道弧线 | 砖红/金 | 事件：运动会/赛事/集会活动 |

**运行时消费（2026-12-24）**：`icon_clock`/`icon_money`（HUD 时钟/资金）与 `icon_event_heat`/`icon_event_rain`/`icon_event_sports`（活动事件横幅）已上屏；其余 8 个（`icon_stock`/`icon_shelf_restock`/`icon_price_tag`/`icon_cart`/`icon_cashier`/`icon_employee`/`icon_consult`/`icon_bill`）已加载、当前 UI 未消费，保留后续页签/按钮/反馈使用。

**语义映射建议**：HUD 时间→`icon_clock`；资金→`icon_money`；库存→`icon_stock`；补货页签/按钮→`icon_shelf_restock`；定价页签→`icon_price_tag`；采购/购物车→`icon_cart`；收银台交互/结算→`icon_cashier`；员工控制→`icon_employee`；咨询→`icon_consult`；账单/费用→`icon_bill`；动态事件类型 `heat/rain/sports` → `icon_event_heat/rain/sports`（图标内已含 `event_`，配置里事件 id 若不同可自行映射，见 manifest `icons[].suggestedMapping`）。

---

## 8. 商品图集（`assets/resources/art/shop/products.png`，128×64，4×2）

- 透明底小物（无徽章底、2px 墨线、左上高光），单格 32×32；顺序（行优先）：
  `[0] 瓶装水` · `[1] 辣条` · `[2] 袋装方便面` · `[3] 薯片` · `[4] 饼干` · `[5] 中性笔` · `[6] 作业本` · `[7] 盒装常温奶`
- 读取：`sx = col*32, sy = row*32`，宽高 32×32。

| 配置 `itemId` | 名称 | 图集格 | 精确/复用 |
|---|---|---|---|
| `item_bottled_water` | 瓶装矿泉水 | 0（第1行第1列） | 精确（蓝标水瓶） |
| `item_spicy_snack` | 辣条 | 1 | 精确（砖红辣味袋+辣椒图形） |
| `item_instant_noodle` | 袋装方便面 | 2 | 精确（橙袋+面碗图形） |
| `item_potato_chips` | 薯片 | 3 | 精确（金黄袋+薯片堆） |
| `item_biscuit` | 饼干 | 4 | 精确（蓝罐+圆饼干） |
| `item_gel_pen` | 中性笔 | 5 | 精确（靛蓝笔+笔帽金夹） |
| `item_exercise_book` | 作业本 | 6 | 精确（青绿本+铅笔） |
| `item_boxed_milk` | 盒装常温奶 | 7 | 精确（蓝白屋顶盒+奶牛纹） |
| `item_eraser` | 橡皮 | 6 | **复用**（作业本；语义最接近的文具格） |
| `item_chewing_gum` | 口香糖 | 4 | **复用**（饼干；零食格） |

- 可选扩展：后续在右侧/新增行补 2 格橡皮与口香糖，整表扩为 5×2 或 4×3；`manifest.json → products.itemAssetMap` 已给出每项映射与 `exact` 标记，接入方可直接按表取格，无需改现有坐标（0–7 格）。
- 场景货架/摊位上的商品是**独立绘制的像素小物**（不是这张图集的切片），图集用于 UI 卡片/列表/订单/采购条目；两套风格一致。
- **运行时接入（TASK-009F，2026-12-24）**：`ProductIconRegistry`（8 专属格 + 2 复用 `exact:false`）+ `PixelArtLibrary.getProductIcon` 切 32×32/Nearest；已真实显示在**采购列表行、货架（补货/定价）列表行、库存两列行**；缺图 / 窄按钮（宽<420 或高<32）/ 矮行回退纯文字；`products.png` 与 `.meta` 未修改。

---

## 9. 原创性与生成说明

- **原创来源（2026-12-24 更新）**：**pixel-v1 基础包与 pixel-v3 季节包为 100% 代码原创绘制**——由本地 Python 脚本用 bundled Pillow 12.3.0 + numpy 逐像素/矢量多边形/硬边椭圆/抖动/色阶绘制；未下载、未临摹、未引用任何商业游戏/素材包/图片/字体/音频；未使用 AI 图像生成器；不联网。**pixel-v2 动画角色图集**来自**架构师按用户授权生成的候选图**（`art-source/pixel-v2/architect-candidates/` 保留原件不改），由本地可复现管线 `build_animated_sheets.py` 处理输出（非下载/临摹素材）；三套素材均可由仓库内脚本与 manifest 追溯，无外部字体、无文字烧录。
- **无外部字体**：所有游戏 PNG 内**没有文字**（招牌/价签/菜单/公告栏/黑板/账单/收据均为图形、符号或抽象横线）；`title_bg`、`hud_bg` 亦无文字。contact sheet/预览里的标签使用 Pillow 自带默认字体，仅存在于 `art-source/.../preview/`，不会进入 `assets/`。
- **参考边界**：只参考本项目 `locations.json` 的世界坐标与设计文档描述（杂货店/农贸市场/老街/角色原型）；造型、配色、构图、图形符号均为原创设计。
- **可重复生成**（在仓库根或本目录执行，使用 bundled Python）：

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 art-source/pixel-v1/generate_art.py
```

  执行后：重写 `assets/resources/art/{characters,characters/portraits,icons,shop,ui,environment/scene_shop.png,environment/scene_market.png}`、`art-source/pixel-v1/preview/*`、`manifest.json`；**不会**删除/修改任何 `.meta`、`temp/`、`library/`、`build/`、代码或主文档；**不会覆盖** `environment/scene_old_street.png`（只校验并登记）。**2026-12-24 起**：检测到线上角色表已是 384×360 动画图集时默认**拒绝覆盖角色表**；仅设置环境变量 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1` 才重建 legacy 384×144 旧角色表。
- **pixel-v2 动画图集（2026-12-24）**：管线 `art-source/pixel-v2/build_animated_sheets.py`；候选原件 `art-source/pixel-v2/architect-candidates/`；输出六张 `characters/<role>/sheet.png`（384×360）、`preview/*_animated_x3.png` 与 `manifest.json`；详见 §14.1。
- **pixel-v3 季节包（2026-12-24）**：

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 art-source/pixel-v3/generate_seasons.py
```

  约 0.8s；重写 `assets/resources/art/environment/seasons/*.png` 与手写 `*.meta`、`seasons.meta`（已存在 meta 不覆盖）、`art-source/pixel-v3/{preview,manifest.json}`；417 项校验；不动场景底图/其它 `.meta`/TS/配置；详见 §14.2。
- **脚本模块**：
  - `palette.py`：统一调色板（基础色 + RGBA 常量 + hex 分组）。
  - `pixelkit.py`：硬边绘制原语（圆角矩形/椭圆/多边形/Bresenham 线、外描边膨胀、抖动/光晕、纹理、Nearest 预览、PNG 保存）。
  - `characters.py`：**legacy pixel-v1** 6 角色 × 5 个基础视角（down / down_left / left / up_left / up，右半侧镜像）× idle/walk + 32 头像（2026-12-24 起默认不覆盖线上动画角色表）。
  - `icons.py`：13 个图标 + 4×2 商品图集。
  - `ui.py`：面板/按钮×4/HUD/标题插画。
  - `scene_common.py`：地面/墙/瓦顶/门窗/遮阳篷/灯笼/树/绿植/竹筐/农产品等场景部件（`scene_old_street_lead.py` 亦复用此模块）。
  - `scene_shop.py` / `scene_market.py`：杂货店、农贸市场场景（各自可按 `python3 scene_*.py` 单独渲染预览）。
  - `generate_art.py`：总入口（生成、预览、contact sheet、manifest、258 项自动校验）。
  - `scene_old_street_lead.py`：**主代理补全的老街场景生成脚本**（不在本套自动生成范围；本指南登记其产出）。
  - `art-source/pixel-v2/build_animated_sheets.py`（架构师候选 → 六张 384×360 动画图集，§14.1）与 `art-source/pixel-v3/{season_art,generate_seasons}.py`（季节 patch/粒子，§14.2）：独立于 pixel-v1 的后续素材包。
- **校验**：`generate_art.py` 内置 258 项检查（全部尺寸、透明/空白、角色每格留白、idle≠walk、场景不透明、货架/收银台/库存区/摊位/采购点区域颜色多样性、场景输出不透明等），当前 **258 passed / 0 failed**；结果写入 `manifest.json → validation` 与 `preview/qa-report.json`（已生成）。另可运行：

```bash
python3 - <<'PY'
import json
m = json.load(open('art-source/pixel-v1/manifest.json'))
print(m['validation']['totalChecks'], m['validation']['failed'])
print([f['path'] for f in m['files']][:5])
PY
```

---

## 10. 资源清单（`assets/resources/art/`，2026-12-24 当前 47 个 PNG）

| 类别 | 路径 | 尺寸 | 数量 |
|---|---|---|---|
| 环境 | `environment/scene_shop.png` | 960×704 | 1 |
| 环境 | `environment/scene_market.png` | 1344×832 | 1 |
| 环境 | `environment/scene_old_street.png`（lead 补全，脚本只校验/登记） | 2048×1024 | 1 |
| 角色 | `characters/{player,employee,customer_student,customer_resident,customer_office_worker,customer_frugal_resident}/sheet.png` | **384×360**（pixel-v2 动画图集；pixel-v1 legacy 384×144） | 6 |
| 头像 | `characters/portraits/{同上 6 id}.png` | 32×32 | 6 |
| UI | `ui/panel_bg.png` · `ui/button_{normal,primary,warn,disabled}.png` · `ui/hud_bg.png` · `ui/title_bg.png` | 128×128 / 96×40×4 / 1280×64 / 1280×720 | 7 |
| 图标 | `icons/icon_{clock,money,stock,shelf_restock,price_tag,cart,cashier,employee,consult,bill,event_heat,event_rain,event_sports}.png` | 32×32 | 13 |
| 商品 | `shop/products.png` | 128×64 | 1 |
| 季节 | `environment/seasons/season_{spring,summer,autumn,winter}_patch.png`（4）+ `environment/seasons/particle_{spring_petal,summer_pollen,summer_leaf,autumn_leaf,winter_snow,rain_drop,heat_shimmer}.png`（7） | 128×64 / 12×12、16×16、4×12 | 11 |
| **合计** | | | **47**（pixel-v1 基础 36 + pixel-v3 季节 11；角色表沿用 pixel-v1 的 6 个路径但内容已是 384×360 pixel-v2） |

**源码与预览（`art-source/pixel-v1/`）**：`generate_art.py`、`palette.py`、`pixelkit.py`、`characters.py`、`icons.py`、`ui.py`、`scene_common.py`、`scene_shop.py`、`scene_market.py`、`scene_old_street_lead.py`（lead）、`manifest.json`、`preview/contact-sheet.png`（2400×5094）、`preview/scene_shop.png`、`preview/scene_market.png`、`preview/scene_old_street.png`、`preview/title_bg.png`、`preview/ui_kit.png`、`preview/icons_x4.png`、`preview/products_x6.png`、`preview/portraits_x4.png`、`preview/characters/<id>_sheet_x3.png`。

> `.meta`：pixel-v1/角色表 meta 由 Cocos Creator 自动导入生成（pixel-v1 资产脚本不创建/不修改/不删除任何 `.meta`）；pixel-v2 角色表沿用原 `.meta` 路径；**pixel-v3 的 11 个 `.png.meta` + `seasons.meta` 为美术脚本手写（UUID5、Nearest），尚未经 Creator 实际导入验证**。请保留 Creator 生成的 `.meta` 与 PNG 一同管理，pixel-v3 重导入后以磁盘为准。
>
> 后续素材包源码：`art-source/pixel-v2/`（候选、管线、预览、manifest、build-report）、`art-source/pixel-v3/`（`season_art.py`、`generate_seasons.py`、README、manifest、preview、qa-report）；素材说明另见 `docs/evidence/TASK-010B/art/README.md`。

---

## 11. Cocos Creator 3.8 导入与接入建议

1. **导入**：将 PNG 放到 `assets/resources/art/...` 后由 Creator 自动导入（当前已采用这条路径）。若手动配置：
   - 资源图（场景/UI/HUD/标题/角色/图标）`Type = sprite-frame`（或 `texture` + 运行时 `SpriteFrame` 切帧）；**Filter Mode = Point / Nearest**（Cocos 3.x Texture 的 `Filter Mode` 选 `Point` 或 `Nearest`），**Mip Maps = 关**，`Wrap = Clamp`，`Premultiply Alpha = 关`（PNG 已直通 alpha），关闭有损压缩/自动图集压缩以免 1px 金线/描边发糊。
   - 九宫格 PNG 在 SpriteFrame 上设置 Border（见 §6）；Sprite 节点 `Type = SLICED`。
   - 角色表/商品图集不开启 `Trim`，以免帧矩形漂移；若拆成多张 SpriteFrame，按 `(col*48, row*72, 48, 72)` 与 `(col*32, row*32, 32, 32)` 取子矩形（Cocos `SpriteFrame.rect` 原点为左上、y 向下）。
2. **场景接入**：
   - 背景 Sprite 放在世界根节点 `WorldView.root` 下、`anchor=(0,0)`，`size=(regionWidth, regionHeight)`，位置 `(0,0)`；世界根整体由 `CameraController` 平移。`scene_shop` 960×704 在 1280×720 画布中居中时左右留 ~160px 画布边（可自行铺深青/暖木色画布底或等比放大场景；当前地图尺寸按 `locations.json` 1:1 输出）。
   - 原 `MapGraphics` 灰盒底/障碍矩形、玩家圆点、顾客圆点、员工占位与文字标签可替换/隐藏：角色表按脚底锚点放到实体位置（建议 `sprite.node.setPosition(pos.x, pos.y + 0)`，`anchor=(0.5,0)`；如需微调脚底 1–2px 可用 manifest 的 anchor 说明）；顾客/员工/主角 z 序建议按脚底 `-y` 排序，避免相互遮挡错乱。
   - 场景中的出口地雕（shop 底部双箭头、old_street 的 330/504 与 1414/504 圆雕）不替代逻辑出口/交互点；仍以 `locations.json` 的 exit/interaction 数据驱动，原有提示/Label 可继续叠加显示（建议使用奶油/暖白+深色描边或木质小底板保证可读）。
   - 摊位/货架/收银台/采购点/建筑与碰撞矩形严格对齐，无需改碰撞数据。原 `WorldView` 会在这些位置绘制文字标签——可改为暖色圆角小标签（cream 底、ink 字或深色半透明底+cream 字）或移出画面避免挡住美术。
3. **角色动画**：`walk = [col*48, 72, 48, 72]`，`idle = [col*48, 0, 48, 72]`；列由朝向映射（`down/down_left/left/up_left/up/up_right/right/down_right`，或把现有 `Direction` 枚举 `down/up/left/right/...` 映射到对应列）。方向切换时换列并保持帧相位；建议 walk 每 0.12s 切帧（8 fps），移动/静止切换时切 `idle` 行。角色精灵背景透明，直接叠在场景上；投影已画进格内（y≈64–69，半透明），不必再在节点下画圆。
4. **UI 接入**：标题用 `title_bg` 作全屏背景、左侧放标题与按钮（或加深色渐变 scrim 保证对比）；HUD 用 `hud_bg` 做底图（若现有 HUD 采用 64px 高度，直接置顶；如原有 HUD 高度不同，可在 64 内压缩/拉伸或保留旧布局并仅用 `panel_bg`/按钮/图标逐步替换）。面板/按钮优先替换 `ModalController` 等自绘 Graphics 底，保留 Label 与点击逻辑；`button_warn` 建议用于警示型操作；`button_disabled` 用于禁用态。图标 32×32 直接用于按钮/页签/条目/事件提示（1:1 或 2× 整数缩放）。
5. **事件/商品映射**：见 §7、§8 与 manifest 的 `suggestedMapping` / `itemAssetMap`；`icon_event_*` 为通用天气/活动提示，不强制绑定业务逻辑，接入方按事件 `type/id` 映射即可。
6. **不要**：不要用 `ImageAsset` 的九宫格压缩/有损格式；不要对角色/图标用双线性缩放或分数倍缩放（会破坏像素清晰度）；不要把透明 PNG 转成 JPEG；不要删改 `.meta`。

---

## 12. 未完成项 / 已知限制 / 备注

- **`scene_old_street.png`**：由主代理在接入阶段生成并落盘（`scene_old_street_lead.py`）；本套脚本只校验其为 2048×1024、不透明（实际 alpha 极值 255）并纳入 manifest/contact sheet；未对其像素内容做进一步打磨或自动重生成。若后续要把它纳入 `generate_art.py` 自动生成，可让 `scene_street.py` 入口接管并保持同一对齐表（§4.3）。
- **商品图集**：4×2 共 8 格，覆盖 `items.json` 10 个商品中的 8 个；`item_eraser`、`item_chewing_gum` 分别复用作业本格/饼干格（见 §8），未单独绘制。**运行时已由 TASK-009F 接入采购/货架/库存**（`ProductIconRegistry` + `getProductIcon`）；仍未消费的贴图类资产为按钮 4 张、8 个非事件图标、6 头像。
- **角色帧数**：2026-12-24 起线上为 5 行（idle + 4 步态，8 FPS/0.5s，pixel-v2，§14.1）；pixel-v1 旧 2 行（idle + 单 walk）为 legacy。仍无跑步/呼吸/攻击/道具动画；固定 8 FPS 不随移速自适应；合并三套 `up_right` 为镜像重建；3/4 方向为简化 chibi 处理。
- **无音频、无字体文件**：pixel-v3 有 7 枚单帧粒子 PNG（美术/预览参考，**运行时粒子为 Graphics 近似、未消费这些 PNG**）；雨/热/运动等事件图标为静态 32px；蒸汽/光晕/灯笼光为场景静帧；**无建筑前景遮挡层**（角色走到货架/柜台后不被遮挡，009F 只保证角色 y 排序与标签置顶）。
- **UI 适配**：`panel_bg`/按钮为 96×40、128×128 基准；极端小尺寸（<40px 高）或超宽拉伸时九宫格中心会变宽/变高，属预期；`hud_bg` 按 1280 宽设计，若上更高分辨率屏按整屏宽等比缩放或横向平铺两端即可。
- **文字**：所有 PNG 不含文字；`title_bg` 未烧录标题/副标题/菜单文字，需由 Cocos Label/UI 叠加；`contact-sheet.png` 与预览中的英文/中文标签仅用于内部查看（默认字体），不属于交付游戏资产。
- **预览说明**：`contact-sheet.png` 为 2400×5094 总览；为排版，环境/标题/UI 长图使用 LANCZOS 缩放；角色/图标/头像/商品以整数倍 Nearest 展示。游戏内实际 PNG 均为 1:1 硬边像素。
- **验证范围**：pixel-v1 已执行尺寸、alpha/非空、角色格边距与 idle≠walk、场景不透明、对齐区域颜色多样性等 258 项自动校验（全部通过）；pixel-v2 六套动画图集有自动图集契约测试（40 格/二值 alpha/脚底 y=69/每向 5 帧互异）与候选/产物 SHA 记录；pixel-v3 417 项校验 0 失败（尺寸/透明/覆盖率/手写 meta 结构/场景未改等）。**未在 Cocos Creator 编辑器内运行截图/H5 实机**（桌面锁屏；遵循分工由主代理解锁后验收）；pixel-v3 手写 meta 未实际导入；本指南不声称 H5 通过。

---

## 13. 方便引用的速查

- **生成命令**：pixel-v1 `/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 art-source/pixel-v1/generate_art.py`（角色表默认保护；legacy 384×144 需 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1`）；pixel-v2 管线 `art-source/pixel-v2/build_animated_sheets.py`（§14.1）；pixel-v3 `PYTHONDONTWRITEBYTECODE=1 <bundled python> art-source/pixel-v3/generate_seasons.py`（§14.2）。
- **清单**：pixel-v1 `manifest.json`（files 36、checks 258、failed 0）；pixel-v2 `manifest.json`（六套动画图集/候选 SHA/修复记录）；pixel-v3 `manifest.json`（11 PNG、checks 417、failed 0）。
- **总览/预览**：pixel-v1 `preview/contact-sheet.png`（2400×5094）；pixel-v2 `preview/*_animated_x3.png`；pixel-v3 `preview/`（9 张，`docs/evidence/TASK-010B/previews/` 有副本）。
- **角色（当前 2026-12-24）**：6 张 `384×360`（8 列×5 行，48×72/格，40 帧/角色）；列 `down, down_left, left, up_left, up, up_right, right, down_right`；行 `idle, contact-L, passing, contact-R, passing-opposite`；8 FPS、0.5s；脚底 y=69、x=24；旧 `384×144`（8×2）为 legacy。
- **季节素材（pixel-v3）**：4 patch 128×64 + 7 粒子（12×12 / 16×16 / 4×12）；4 patch 已加载消费，7 粒子 PNG 未消费（运行时 Graphics 近似）；素材 417 项校验 0 失败。
- **九宫格**：设计建议 panel `24/24/24/24`（运行时 inset 28 + 着色 `rgb(104,96,84)`）；按钮 `18/18/16/16`（4 张贴图未消费）。
- **场景坐标**：`image_x = world_x`；`image_y = regionHeight - (world_y + height)`；`regionHeight`：shop 704 / market 832 / old_street 1024。
- **图标 13**：clock, money, stock, shelf_restock, price_tag, cart, cashier, employee, consult, bill, event_heat, event_rain, event_sports（已消费：clock/money + event_heat/rain/sports；其余 8 个加载未消费）。
- **商品 4×2**：water, spicy_snack, instant_noodle, potato_chips, biscuit, gel_pen, exercise_book, boxed_milk（已消费：采购/货架/库存；eraser→6、chewing_gum→4 复用）。
- **原创声明**：pixel-v1/pixel-v3 为本地脚本 + bundled Pillow/numpy 程序化原创绘制（不下载、不临摹、不使用 AI 生成器、不使用外部字体、无文字烧录）；pixel-v2 为架构师按用户授权生成的候选图经本地可复现管线处理（原图保留在 `art-source/pixel-v2/architect-candidates/`，无外部字体/文字烧录）。

## 14. 2026-12-24 增补：动画角色图集（pixel-v2）与季节视觉素材（pixel-v3）

> 本节为当前线上口径；与 §1–§13 冲突处以本节为准（§1–§13 的 pixel-v1 角色 2 行描述保留为 legacy 规范）。本节随 [TASK-009E](../tasks/TASK-009E.md)、[TASK-010B](../tasks/TASK-010B.md) 更新；资产索引见 [ASSET-CATALOG](ASSET-CATALOG.md)。

### 14.1 动画角色图集（TASK-009E，pixel-v2）

- **素材来源**：架构师按用户授权生成的候选图（2026-12-23 深夜）：`art-source/pixel-v2/architect-candidates/` 保留原图不改——`candidate-01.png`（player）、`candidate-02.png`（employee）、`candidate-03.png`（customer_student）各 1295×1214，8 列×5 行独立角色；`combined-01.png`（2172×724，resident/office_worker/frugal_resident 三组合并宽幅，每组实际 7 列×5 行）；`combined-02.png` 带标题/说明仅参考，不切帧。
- **可复现管线**：`art-source/pixel-v2/build_animated_sheets.py`（本地 Pillow+numpy、离线、确定性）：alpha>128 阈值 → 每格最大连通域（去软 alpha 红晕/杂色）→ 自动检测行列 → 上部 35% 质心水平锚点 + 最底不透明行归一到 y=69 → 最近邻统一缩放（高约 66px）→ 输出 48×72 格、二值 alpha、四边透明裕量；同时产出 3× 预览与 `manifest.json`（候选/产物 SHA-256、`pipeline`/`spec`/`repairs`/`buildReport`）。参考输出：`art-source/pixel-v2/preview/{role}_animated_x3.png`；证据副本见 `docs/evidence/TASK-009E/`。
- **规格**：6 张 `assets/resources/art/characters/<role>/sheet.png` = **384×360**，8 列×5 行，48×72/格，40 帧/角色；列顺序 `down, down_left, left, up_left, up, up_right, right, down_right`；行 `row0 idle`、`row1 左脚接触`、`row2 支撑脚过渡`、`row3 右脚接触`、`row4 反向过渡`；8 FPS、4 帧循环 0.5s；脚底基线 y=69、水平锚点 x=24；透明底、二值 alpha、Nearest、无文字。walk 四帧互异且与 idle 差异像素≥阈值（自动图集契约测试）；禁止上下浮动/旋转/交替站姿假动画。
- **已知取舍（公开记录）**：合并宽幅三组候选实际只有 7 列（缺 `up_right` 背向偏右）；为满足 8 方向契约，`up_right`（列 5）由既有 `up_left` 背向列水平镜像重建——四帧步态保留且互不相同，背向时包/箱被身体遮挡，不产生“物品换手/消失”；manifest `repairs.combinedRoles` 记录；未用复制帧凑数。若架构师/制作者不接受，可补发完整 8 列素材替换该列（管线不变）。
- **运行时**：`presentation/animation/{WalkCycle,CharacterSpriteRegistry,CharacterAnimationController,CustomerVisualGlide}.ts`（详见 [ARCHITECTURE](../ARCHITECTURE.md) §18.1）：玩家/顾客/员工按实际位移驱动 8 方向/4 帧；玩家停步/撞墙/传送→正确方向 idle，转向保留相位只换列；顾客逻辑每分钟跳 64px，由 glide 缓动并驱动步态、独立相位（id 哈希，非游戏随机）；员工复用控制器但无位移只 idle；暂停冻结/不补算；不写存档/随机/订单。`PixelArtLibrary` 按实际图集尺寸推导行列切帧并设 Nearest/缓存。
- **legacy**：pixel-v1 旧 6 张 384×144（8×2）图集已被覆盖，仅可由 `art-source/pixel-v1/generate_art.py` 在环境变量 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1` 下重建；默认检测到线上 384×360 动画图集时拒绝覆盖。旧 2 行图集运行时仍兼容（`walkRows=[1]`，不伪造四帧）。
- **限制**：固定 8 FPS 不随移速自适应（玩家步幅表现近似、顾客可见速度由缓动决定）；无脚步声/骨骼/攻击/道具动画；`up_right` 镜像是已知近似；员工无移动；H5 连续帧 GIF/顾客自主行走（AN07/08/14）待补。素材已在锁屏前健康 Preview 被实际加载显示（新游戏实图、玩家真实键盘帧循环），完整回归待解锁。

### 14.2 季节视觉素材（TASK-010B，pixel-v3）

- **来源**：`art-source/pixel-v3/`（`season_art.py` + `generate_seasons.py`、`manifest.json`、`preview/` 9 张 + `qa-report.json`、`README.md`）；100% 代码原创程序化绘制（bundled Pillow/numpy，复用 pixel-v1 `palette.py`/`pixelkit.outlined`；固定种子、确定性、离线、无外链/无 AI/无文字）；约 0.8s 可重复生成；**417 项自动校验 0 失败**；三张场景底图 PNG SHA-256 未变（不重画地图）。
- **正式资源** `assets/resources/art/environment/seasons/`：11 PNG（无文字）：
  - 4 张季节地面/植被 patch（128×64，透明底 3px 边框、alpha 烘焙、可 `flipX`/散点）：`season_spring_patch`（新绿草丛/嫩芽/粉花/落瓣）、`season_summer_patch`（浓绿三叶/四叶草/金花/叶影/光斑）、`season_autumn_patch`（金橙红枫叶/银杏/枯枝/橡果/红果）、`season_winter_patch`（雪堆/薄雪/枯草/松枝/红果/雪晶）。
  - 7 枚粒子（透明底单帧）：`particle_spring_petal`(12×12)、`particle_summer_pollen`(16×16)、`particle_summer_leaf`(16×16)、`particle_autumn_leaf`(16×16)、`particle_winter_snow`(16×16)、`particle_rain_drop`(4×12)、`particle_heat_shimmer`(16×16，半透明热浪)。
  - 元数据：11 个 `*.png.meta`（手写健康 image/texture/sprite-frame；Nearest、mip none、clamp；UUID5 确定性）+ `seasons.meta`；**未经 Creator 实际导入验证**（锁屏），运行时按 `art/environment/seasons/<name>/spriteFrame` 路径加载、不硬编码 UUID；Creator 重导入后以磁盘 meta 为准。
- **映射（建议→运行时）**：季节 `spring→spring_patch(+petal)`、`summer→summer_patch(+pollen/leaf)`、`autumn→autumn_patch(+autumn_leaf)`、`winter→winter_patch(+snow)`；天气叠加 `light_rain/heavy_rain→rain_drop`（暴雨加密）、`high_heat→heat_shimmer`、`sunny→pollen`、`snow→winter_snow`、`cloudy→无强制天气粒子`。运行时的季节 tint/昼夜色罩/粒子数量/速度/同 kind 合并由 `WorldEnvironment` 纯解析 + `EnvironmentVisualView` Graphics 绘制（近似像素粒子，与单帧 PNG 同调色板/概念，**不逐像素复用粒子 PNG**）。
- **当前消费情况**：4 张季节 patch 已由 `EnvironmentVisualView` 加载消费（`resources.load("art/environment/seasons/<name>/spriteFrame")`；按区域预算 shop4/market6/old_street8 放置；缺失/失败回退 Graphics 手绘小簇）；**7 枚粒子 PNG 已生产/校验/入 manifest，但运行时暂未加载消费**（美术/预览参考；后续可选切换为粒子 Sprite 池）。运行时另对 `PixelSceneBackground` 施加温和季节 tint；不改底图 PNG/碰撞/交互。
- **限制**：每季仅 1 张 patch 变体（靠 flipX/密度/粒子变化）；粒子单帧；`scene_shop` 室内以木地板为主，春/夏 patch 只建议少量靠边（预算 4），H5 观感/密度/透明度/色罩强度/性能待实机调；无前景遮挡层；预览（`docs/evidence/TASK-010B/previews/`、`art-source/pixel-v3/preview/`）中的 overlay 为只读合成，不是 H5 截图；H5/Creator 实图待补。

### 14.3 当前资源总览与消费矩阵（2026-12-24）

`assets/resources/art/` 共 **47 PNG** = pixel-v1 基础 36（3 场景 + 6 角色表[已升级为 384×360 pixel-v2] + 6 头像 + 7 UI + 13 图标 + 1 商品图集）+ pixel-v3 季节 11（4 patch + 7 粒子）。

| 资产 | 加载/接入 | 当前消费 |
|---|---|---|
| 3 场景底图 | `PixelArtLibrary.ensureLoaded` → `WorldView` | 已上屏（1:1 底图） |
| 6 角色动画表 384×360 | `PixelArtLibrary` 切帧 → `WorldView`/`CustomerWorldView`/`EmployeeWorldView` + animation 控制器 | 已上屏；玩家/顾客步态 8 方向 4 帧（H5 连续帧待补）、员工 idle |
| 6 头像 32×32 | `PixelArtLibrary` 预加载 | **已加载未消费**（无头像 UI） |
| `panel_bg` | `PixelArtLibrary.getUi` → `ModalController` | 已上屏（9-slice 运行时 inset 28 + `rgb(104,96,84)` 着色） |
| `button_normal/primary/warn/disabled` 4 张 | 预加载 | **已加载未消费**（Modal 按钮仍暖色 Graphics；009F 未改按钮贴图） |
| `hud_bg` | 预加载 → `ClockDebugView` | 已上屏（按视口宽高拉伸） |
| `title_bg` | 预加载 → `SaveMenuView` | 已上屏（标题/开始状态且视口 ≥920×480；游戏内存档不显） |
| 13 图标 | 预加载 → `getIcon` | `icon_clock`/`icon_money`（HUD）、`icon_event_heat/rain/sports`（事件横幅）已上屏；其余 8 个 **已加载未消费** |
| `shop/products.png` | `ProductIconRegistry` + `PixelArtLibrary.getProductIcon` → `ModalController`/`ShopView` | **已消费（TASK-009F）**：采购列表行、货架补货/定价行、库存两列行；缺图回退纯文字 |
| pixel-v3 4 季节 patch | `EnvironmentVisualView` 独立 `resources.load` | 已加载消费（缺图回退 Graphics 小簇；H5 待补） |
| pixel-v3 7 粒子 PNG | `art-source` 产物（未接入加载） | **未消费**（运行时 Graphics 近似绘制） |

- **回退**：pixel-v1 基础资源经 `PixelArtLibrary` 逐项判空回退旧灰盒/旧布局（详见 [ASSET-CATALOG](ASSET-CATALOG.md) §7 与 [TASK-009D](../tasks/TASK-009D.md)）；pixel-v3 patch 缺失回退 Graphics 季节小簇；粒子/色罩不依赖 PNG。玩法/存档不依赖美术。
- **TASK-010C（已完成，H5/Creator 待补）不新增/不修改任何美术素材**：天气/季节经营 TUNING 与事件 `weather_override` 只改经营倍率与唯一权威天气 kind；`EnvironmentVisualView` 按既有六天气映射（高温→暖橙热浪带、降雨→雨丝、降雪→雪/冷白、晴/多云等）与四季 tint/预算呈现，素材清单与消费矩阵（§14.3）不变；事件强制天气在 H5 的观感待补。
- **验收边界**：H5 实机画面、Creator 实际导入（pixel-v3 手写 meta）、新角色表完整回归、连续帧 GIF、微信/真机均待补；本指南不把离线预览/离线示意图当作 H5 证据。

## 15. 2026-12-24 晚 TASK-009G：商店采购 / 补货 / 定价 UI 规范（暖木深青 + 金/薄荷/珊瑚）

> 依据架构师 19:26 续审规格（`docs/evidence/UI-PURCHASE-SHELF-2026-12-24/architect-reply-TASK-009G.md`）；**无新增/修改 PNG 素材、无新依赖**（`assets/resources/art/` 仍 47 PNG）；`panel_bg` 深暖木 9-slice 底板保留；`button_*` 4 张贴图**仍未消费**（按钮由 `ShopView`/`ModalController` 自绘 token 化 Graphics）；商品图标仍取 `PixelArtLibrary.getProductIcon`（32×32 图集）。详见 [ARCHITECTURE](../ARCHITECTURE.md) §18.7、[TASK-009G](../tasks/TASK-009G.md)、[证据](../evidence/TASK-009G/README.md)。

### 15.1 主题 token（`presentation/shop/ShopThemeTokens.ts`）

| Token | 色值 | 用途 |
|---|---|---|
| `INK_PANEL` | `#173044` | 深色信息面板/滑条轨道/购物车底 |
| `INK_ROW` | `#203D4B` | 普通商品行/列表底 |
| `WOOD_BUTTON` | `#704725` | 次级/暖木按钮（清空清单、填满草稿/10件/20件、下架未预留等） |
| `WOOD_STROKE` | `#D7A866` | 边框、焦点、金线 |
| `GOLD_TEXT` | `#F1C96D` | 价格、数量、标题、已选轨/金滑条 |
| `MINT_ACTION` | `#2B9278` | 确认/补货上架/补货上架主按钮/定价确认/砍价主操作（文字带 2px 深墨描边） |
| `CORAL_STATUS` | `#E98C78` | 缺货/错误状态字、4px 缺货左条 |
| `MUTED_TEXT` | `#B9C8C6` | 说明文字、禁用态/次要信息 |
| 选中行/深木底 | `#5C4B2D` | 选中/编辑中的行底（缺货选中仍用此底，文字提亮 `#FFC0AC` ≥4.5:1） |
| 滑块暖白 | `#F4E7C7` | 滑条旋钮（28px，带 2px 金边） |
| 禁用滑块 | `#778187`（55% alpha） | 不可操作滑条 |

- **缺货行规则**：禁止整行珊瑚/酒红/旧海军蓝；普通行 `INK_ROW`、选中 `#5C4B2D`，缺货仅左侧 4px `CORAL_STATUS` 内条 + 名称后 `[缺货]` 标签 + 珊瑚状态字；缺货/库存不足标签在深青小底上加对比。`ShopView` 旧 navy/cyan/酒红字面量已清除（接线测试断言），库存/试营业/正式收银/账单/数字键盘同步换 token。
- **滑条规范（`ShopSliderControl`，`ModalController.addSlider` 委托）**：轨道 `INK_PANEL` 高 12px、圆角/像素化按 CSS 近似；已选轨 `GOLD_TEXT`（金）或 `MINT_ACTION`（薄荷，补货/定价等主操作）；knob 暖白 `#F4E7C7` 直径 28px + 2px `WOOD_STROKE` 金边；禁用 knob `#778187` 55%；辅助细滑条高 10px；`onInput/onCommit` 统一回调，旧库存/收银进度条调用面兼容。
- **按钮层级**：主操作薄荷（`确认采购 · ¥X` 300×52、`补货上架` 160×48、`确认定价` 等）；次操作暖木（`填满草稿/10件/20件`、`下架未预留`、清空清单 132×46）；辅助深青（`−`/`输入数量`/`+`/`一键补满`）；`去定价页`/全店策略为右上主按钮 + 轻量金色 link（`改：保持售价/参考售价`）。

### 15.2 布局与组件要点（纯 TS 几何 + cc 组件）

- **安全区（`ShopLayout`）**：1280×720 → modal `1244×648`（x=18,y=16）、header 26..104、body 112..574（462）、footer 584..646（62）；采购左 700（x=36）+ gap 20 + 右 488（x=756）；compact（frame/视口高 <640，1280×559）→ modal `1244×487`、body 311、footer 52，采购行 36/分类 30/抽屉 56/购物车行 44、补货行 38、详情卡 271；数字键盘 12 键全部在 487 内；所有区间/不重叠由 `ShopLayout.test.ts` 锁定。
- **预览压扁判定**：`ShopView.resolveLayout()` 用 `view.getFrameSize()` 真实 frame 高判断 compact；Creator 预览用 720 设计视口压成 559 CSS 高时，以 compact 尺寸铺满 720 设计高；真实 559 视口走 559 布局（不改引擎/Canvas/GameBootstrap）。
- **采购**：顶部唯一摘要（可用资金/仓库余量/合计+预计剩余；compact 隐藏预计剩余）；7 分类 chip 单行（全部/食品饮料/饮料/零食/食品/文教办公/文具；默认“食品饮料”沿用 controller `openPurchase` 语义）；42/36px 商品行（图标 x+10 32×32、名称 x+54、右侧固定列采购价/状态/已选）；**固定底部编辑抽屉**（−/数量/+/10/50/满/清 + 细滑条，不插列表）；**独立购物车面板**（normal 可视 6 行/compact 5 行，超出内部滚动；空态篮子图标+暖文）。
- **补货**：Tab + 右上单一全店策略按钮 + 轻量 link；两行筛选（4 状态 + 7 类别，34/30h）；48/38px 行（左 32×32 图标、名称/`[缺货]`、右对齐 `仓x · 架y · 预留z`）；右栏详情卡（压缩两行数字 + 拟补草稿 + 薄荷滑条 + 次操作 + 操作行 + 主操作 `补货上架`）；**空态**（无可见商品且非满）隐藏滑条/全部数量控件，仅显示空态卡；**满态**（`isFull`）显示 `货架已满/当前没有可补货空间` + 主按钮 `去定价页`（`setShelfTab("price")`）。
- **定价**：独立“拟设零售价”信息卡（预计单件毛利/毛利率/dirty/低于成本提示）+ 当前售价/货架/可售 + 金滑条 + 5 快捷价（进货价/参考价/参考价+20%/−¥0.01/+¥0.01）+ 输入数量 + `下架未预留`（暖木警告）/`确认定价`（薄荷主操作）分层 + 14px note。
- **真实点击回归**：`ShopFilterBar` chip 补 `UITransform`（修复 `PointerEventDispatcher` `cameraPriority null` TypeError 导致全部后续点击失效）；两栏起点下移到摘要下方（修复摘要被购物车遮挡，`summaryOverlapsCart=false`）；`after/capture-measure.json` 实测 `rowShift=0`、空态无禁用控件、满态点击 `去定价页` 生效、真实鼠标点击 `全部`/`辣条`/`定价`/compact 切页全部成功、`errors=[]`。

### 15.3 证据与边界（2026-12-24 晚）

- 改前实机 7+2 图：`docs/evidence/UI-PURCHASE-SHELF-2026-12-24/`（01–09）。改后 12 张：`docs/evidence/TASK-009G/after/`（`01`/`01b`/`02`/`03`/`03b`/`04`/`05`/`06`/`07`/`07b`/`08`/`09`，含 1280×720 与 compact 1280×559；`capture-measure.json` 原始测量）。
- 自动：`ShopThemeTokens` 8 + `ShopLayout` 24 + `ShopViewWiring` 8 = 40 项新增；全量 **86 文件 546 项全部通过**、typecheck 0、validate 3/3。
- 未做/限制：无并排合成图（仅表格式 before/after 对照）；无滚动/拖拽 H5 专项断言；库存/试营业/正式收银/账单只做 token/compact 适配与 smoke，未逐状态重拍；采购默认“食品饮料”待确认是否改“全部”；compact 购物车 5 行可视；无微信真机/iOS 惯性滚动；仍无新 PNG；`button_*` 4 贴图未消费。
