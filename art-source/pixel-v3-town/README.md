# TASK-012 · 老街街区底图与店面美术 — v2 FINAL 坐标交付

- 仓库：`/Users/a1-6/aiworkplace/downtown_shop`。状态：**v2 FINAL 坐标底图 + runtime 副本 + 21 sprites + 预览 + manifest/QA 已落盘**；最近构建 `2026-12-25T01:17:47+0800`（脚本单次 0.5s，可秒级重跑）。
- 写入范围：仅 `art-source/pixel-v3-town/**` 与 runtime `assets/resources/art/coarse/environment/scene_old_street.png`、`assets/resources/art/coarse/town/*.png`。**未改**任何 TS/config、`.meta`、旧 detailed 素材、其他 art-source、docs、测试；未 `git add/commit/push`。
- 运行时代码由 root/lead 负责：`TownPresentationView.ts` 按 `TownArtLayout.ts` 的 `TOWN_FACADE_SLOTS` / `TOWN_DEFAULT_FRONTAGE_MODULES` 叠加；本目录只交付美术与坐标清单。**H5 实机截图与 Creator 验证由 root/lead 执行，本子代理未运行 Creator/H5。**
- runtime `coarse/town/` 现有 21 个 `.png` 与 21 个 `.png.meta`、`coarse/town.meta`（meta 由 Creator/root 生成，非本脚本写入）；`scene_old_street.png.meta` 也已由 Creator 侧更新。旧 2048×1024 `scene_old_street.png` 已备份到 `backup/scene_old_street_coarse_2048x1024.png(.meta)`（旧 png sha256 `cf2ea927…`）。

---

## 1. v2 最终屏幕坐标（= 1536 - worldY；与 `locations.json` / `TownArtLayout.ts` 一致）

### 道路（全部铺石板 + 奶油路沿 + 加粗 3 条米白斑马线 + 井盖/排水格栅/修补）

| id | 名称 | 屏幕 rect `[x,y,w,h]` | 说明 |
|---|---|---|---|
| `main_ew` | 东西主街 | `[0,768,2048,128]` | y768..896，贯穿全宽 |
| `main_ns` | 南北主街 | `[960,0,128,1536]` | x960..1088，纵贯全高 |
| `north_lane` | 北侧横街 | `[256,320,1280,128]` | y320..448，x256..1536 |
| `south_lane` | 南侧横街 | `[256,1184,1536,128]` | y1184..1312，x256..1792 |
| `west_lane` | 西侧支路 | `[320,320,192,928]` | x320..512，y320..1248（纵贯北街→南街；南端在南街内 y1248 处 T 接） |

6 个交叉口均画斑马线：中央十字（NS×主街，四向）、NS×北街、NS×南街、西支路×北街、西支路×主街、西支路×南街（西支路南向无 approach）。**任何建筑/地块/摆件不压道路**（脚本几何自检通过）。

### 固定邻居建筑（沿用原 9 栋程序化立面；屏幕 rect 严格 = obstacles）

| # | 名称 | 屏幕 rect `[x,y,w,h]` | 备注 |
|---|---|---|---|
| 1 | 供销社 | `[72,480,224,224]` | 红砖+麦穗/星招牌、木窗、绿百叶、双门、灯笼 |
| 2 | 北街邮电所 | `[576,112,248,192]` | 邮电绿屋顶/门脸、信封+信号弧招牌、绿柱邮筒、包裹 |
| 3 | 老街理发店 | `[1120,496,248,240]` | 红白条纹雨棚、转灯柱、理发椅/镜子橱窗、蓝灰屋顶 |
| 4 | 早点铺 | `[72,928,216,168]` | 暖黄墙、蒸笼蒸汽、早点招牌、暖帘、红灯笼 |
| 5 | 老照相馆 | `[1180,1336,228,168]` | 复古相机招牌、三脚架相机、相框橱窗、青绿雨棚 |
| 6 | 五金杂货铺 | `[1680,512,250,224]` | 蓝灰高立面、工具招牌、开放工具台、蓝白棚、油漆桶 |
| 7 | 居民楼A | `[584,928,240,168]` | 三层小楼、阳台/晾衣、空调、绿门、信箱 |
| 8 | 裁缝铺 | `[1680,928,224,168]` | 玫瑰/米色、剪刀线轴招牌、人台连衣裙、布匹橱窗 |
| 9 | 居民楼B | `[1440,1336,220,168]` | 两层小楼、青绿院门、阳台晾衣、门廊瓦檐、灯笼 |

适配方式：9 栋设计沿用旧逻辑画布（每栋在自身小图层重绘），按新 rect 在**逻辑分辨率**做最近邻适配后贴入底图（2×2 块仍全一致）；供销社尺寸不变；五金变高（250×224）、邮电变矮（248×192）、居民B 220×168，其余仅数像素级高度拉伸。

### 留空/净空（底图不画立面/门/招牌/装饰，可走可拖放）

| 区域 | 屏幕 rect | 底图内容 | 运行期 |
|---|---|---|---|
| 自店地块 | `[544,448,320,192]` | 浅色铺地 + 低屋基/阴影（无立面/门/招牌/雨棚/灯/货） | 贴 `shop_base` 等；门锚点 screen (704,656) |
| 自店前坪 | `[512,640,384,128]` | 干净浅色菱形铺花 + 金/青边线 + 角花；**无固定桌椅/盆栽/单车/灯** | 可拖放装饰；中央门列净空 `[656,640,96,128]` |
| 批发部地块 | `[1184,896,384,224]` | 暗色混凝土地台：板缝/细斜纹/黄黑警示边，无立面/卷帘/招牌/货箱 | 贴 `wholesale_storefront`；门锚点 screen (1344,1136)；门前 `y1120..1184` 干净 |
| 公告栏（唯一可碰撞小物） | `[892,672,44,56]` | 木框+瓦顶+软木纸+图钉+双红灯笼，**严格画在 rect 内**；不侵入 NS x960..1088 | 运行时 obstacle/interaction 以此 rect / `street_notice` 为准 |

其余装饰（乔木、花坛、低石墙/绿篱、长椅、静态老自行车、路灯、电线杆、垃圾箱、木箱/木桶、两只睡猫）全部靠路沿/街角/公园/草地布置，均在 9 栋、留空地块、前坪、批发部门前、96×96 门口净空之外；**均为装饰不参与碰撞**（除公告栏）。底图不含任何 AI 顾客/玩家/车辆动态。

---

## 2. 交付文件清单

### runtime（`assets/resources/art/coarse/`）
- 底图：`environment/scene_old_street.png` — **2048×1536 RGBA 全不透明，330,929 B，sha256 `0443acb18cbe6204…`**（staging 同名文件 sha 完全一致）。旧的 2048×1024 版本已被覆盖，备份在 `backup/`。
- sprites：`town/<key>.png` ×21，尺寸/字节/sha 与 staging `sprites/<key>.png` 逐一相等（QA 校验）：

| key | 尺寸 | 字节 | 说明 / 锚点 |
|---|---|---|---|
| `shop_base` | 320×192 | 4,500 | 自店立面（空招牌框/空橱窗井/暗门洞）；top-left [544,448] |
| `shop_door` | 48×80 | 719 | 木/玻璃门；[680,560]，底边 640 |
| `shop_sign_warm` | 128×32 | 727 | 暖木底金字 **小城杂货** [640,480] |
| `shop_sign_lightbox` | 128×32 | 644 | 深青灯箱金字 **小城有间店** [640,480] |
| `shop_sign_cloth` | 128×32 | 756 | 米色布招 + 红印章 **杂货小店** [640,480] |
| `shop_awning_red` | 160×64 | 684 | 砖红/奶油条纹扇贝雨棚 [624,536] |
| `shop_awning_cream` | 160×64 | 663 | 墨绿/奶油条纹扇贝雨棚 [624,536] |
| `shop_lamp_lantern` | 32×32 | 321 | 暖红/金挂灯笼 [648,568]（透明底） |
| `shop_lamp_sconce` | 32×32 | 339 | 黄铜壁灯/暖玻璃 [648,568]（透明底） |
| `shop_window_goods` | 64×64 | 1,284 | 瓶罐杂货橱窗 [560,536] |
| `shop_window_flowers` | 64×64 | 1,659 | 花束/盆栽橱窗 [784,536]（可与 goods 互换） |
| `shop_door_mat` | 48×16 | 296 | 深青+金几何门垫 [680,640] |
| `wholesale_storefront` | 384×224 | 8,580 | 批发部立面：红砖/钢梁、绿底金字 **小城批发部**、卷帘门（内建 rel x128..192 → abs x1312..1376，底边 y1120）、仓门灯、价目板、货箱/油桶/手推车；top-left [1184,896] |
| `door_return_shop` | 64×80 | 1,074 | 室内回街门：木/玻璃门（可见街景/遮阳棚/红招牌），bottom-center |
| `door_return_market` | 64×80 | 1,197 | 室内回街门：钢卷帘/铁门 + 门缝日光 + 出口指示，bottom-center |
| `deco_pot_plant` | 32×48 | 662 | 大叶盆栽，bottom-center，16px 网格 |
| `deco_pot_flower` | 32×48 | 757 | 开花盆栽，bottom-center |
| `deco_bench` | 64×32 | 470 | 木长椅，bottom-center |
| `deco_bike` | 64×48 | 976 | 老自行车（带车篮），bottom-center |
| `deco_menu_board` | 32×48 | 599 | A 字菜单/黑板（粉笔包子+菜单），bottom-center |
| `deco_drink_barrel` | 32×48 | 591 | 汽水桶+木箱+橙味汽水瓶，bottom-center |

sprites 合计 27,498 B；其中 11 个带透明底（2 雨棚、2 门灯、门垫、6 个装饰，alpha 含 0），10 个满幅不透明（shop_base、shop_door、三招牌、两橱窗、wholesale、两回街门）。**全部 21 个 PNG 均为 RGBA，alpha 仅 0/255，无任何半透明像素；alpha=0 处 RGB 全 0；边界无纯黑/纯白像素、黑/白底合成无 fringe（明细见 `qa-report.json`）。**

### staging（`art-source/pixel-v3-town/`）
- `build_town_art.py`（入口；只读源/素材，重绘底图+sprites，写 staging、preview、manifest/qa 与 runtime 副本）；`town_common.py`（调色板/绘图工具/手绘 11×11 像素汉字）、`town_ground.py`（地面/道路/路沿/斑马线/草地/地块/公告栏/街道道具）、`town_buildings.py`（9 栋邻居立面）、`town_sprites.py`（21 个 sprites）。
- `scene_old_street.png`（底图 staging 副本）；`sprites/*.png` ×21；`preview/` ×8；`manifest.json`（47,616 B；`files` 22 项含 runtimePath/stagingPath/尺寸/字节/sha/alpha/boundary；`baseMap` 道路/人行道/路口/9 建筑/公告栏/留空地块/门锚点；`placementGuide` 逐槽位坐标；`previews`；`qa`；`backup`）；`qa-report.json`（24,587 B，152 项明细+汇总）；`backup/`。
- 全部原始绘制（Pillow+numpy，无外部图片/无下载素材/无 CJK 字体文件；汉字为 `town_common.GLYPH_ROWS` 手绘 11×11 位图，供 `小城杂货`/`小城有间店`/`杂货小店`/`小城批发部`；预览说明文字仅用 Pillow 默认位图字体，不进入资产）。目录约 1.7 MB。

---

## 3. 自店对齐（唯一动过的 sprite：`shop_base`）

其余 20 个 sprite 与上一版交付**字节级相同**（函数未改）。`shop_base` 重排了空白工位，使其与 runtime `TOWN_FACADE_SLOTS` 完全对齐（旧 v1 相对偏移会让 base 旧招牌板/旧窗井露出来）：

| 槽位 | runtime 屏幕 top-left / 尺寸 | 在 `shop_base`（320×192）内的相对位置 |
|---|---|---|
| 立面 | [544,448] 320×192 | 整幅；檐口/深青木柱/金饰/石基保留 |
| 空招牌板 | [640,480] 128×32 | rel (96,32) 128×32；base 木/金框在 (634..774, 474..518)，覆盖后四边露 6px 框 |
| 左橱窗井 | [560,536] 64×64 | rel (16,88)；base 井框 (558..626, 534..602) |
| 右橱窗井 | [784,536] 64×64 | rel (240,88)；base 井框 (782..850, 534..602) |
| 门洞 | [680,560] 48×80 | rel (136,112)；base 门框 (672..736, 552..640)，门扇叠满洞 |
| 门垫 | [680,640] 48×16 | base 门槛/前坪处，叠加在 y640..656 |
| 雨棚 | [624,536] 160×64 | base 在 y532..536 有挂梁/挂钩；雨棚覆盖 x624..784、y536..600（压在门洞上半与橱窗之间） |
| 门灯 | [648,568] 32×32 | base 在 x648..680 间留墙/铜钩，不画灯；lantern 或 sconce 叠在雨棚左前 |

前坪默认模块（`TOWN_DEFAULT_FRONTAGE_MODULES`）：`deco_pot_plant` [528,672,32,48]（grid 1,3）、`deco_bench` [528,736,64,32]（grid 1,0）、`deco_bike` [832,688,64,48]（grid 20,2）；全部在净空列 x656..752 之外。其余 3 个 deco 可放网格其它空位（目录尺寸 2×3 / 4×2 / 4×3 / 4×3 / 2×3 / 2×3，16px 格）。

批发部：`wholesale_storefront` 整幅 384×224 贴 [1184,896]，卷帘门 rel x128..192 / 底边 y1120；base 该地块留暗色地台，门前 y1120..1184 干净。回街门 `door_return_shop/market` 64×80 用于室内（`buildInteriorDoor`，底边对齐门洞、水平居中；非街道底图元素）。

---

## 4. 预览（`art-source/pixel-v3-town/preview/`，8 张，全部 opaque RGBA；坐标见 manifest.previews）

| 文件 | 尺寸 | 内容 / 坐标 |
|---|---|---|
| `base_map_overview_1024x768.png` | 1024×768 | 底图 0.5× 最近邻总览（仅便于快速看全局；真实底图看 full） |
| `base_map_2048x1536.png` | 2048×1536 | 底图完整 1:1 副本，100% 不透明 |
| `shop_composite_red.png` | 992×736 | 自店 RED 组合：runtime 1:1 crop `[464,420,496,348]` 后整体 2× 最近邻（正文 992×696 + 40px 双行说明条）。叠加：shop_base(544,448)、shop_door(680,560)、shop_sign_warm(640,480)、shop_awning_red(624,536)、shop_lamp_lantern(648,568)、shop_window_goods(560,536)、shop_window_flowers(784,536)、shop_door_mat(680,640)、deco_pot_plant(528,672)、deco_bench(528,736)、deco_bike(832,688) |
| `shop_composite_green.png` | 992×736 | 自店 CREAM/GREEN 组合：同一 crop/坐标；改 sign_lightbox(640,480)、awning_cream(624,536)、sconce(648,568)、左 flowers(560,536)/右 goods(784,536)；默认前坪三项同上 |
| `wholesale_composite.png` | 1040×712 | 批发部组合：crop `[1120,848,520,336]` → 2×（正文 1040×672 + 40px 双行说明条）；仅叠加 wholesale_storefront(1184,896)；门底 1120、橱窗/卷帘/门灯/货箱/价目板均内建；门前 y1120..1184 干净 |
| `deco_contact_sheet.png` | 940×600 | 6 个外部装饰 4× 最近邻接触表（透明 checker + 铺地色块），标 runtime 尺寸；仅预览 |
| `door_returns_contact.png` | 750×546 | 2 个室内回街门 4× 对照（模拟室内墙/木地板背景）；仅预览 |
| `shop_parts_contact.png` | 1732×838 | 3 招牌 / 2 雨棚 / 门 / 门垫 / 2 灯 / 2 橱窗 3× 接触表；仅预览 |

- 合成预览均为“底图 + 真实 runtime PNG”按 1:1 合成后再整体 2× 最近邻放大；说明条用 Pillow 默认位图字体（仅预览，不进资产）。实际游戏 1:1 时 2px 块显示为 2px；预览中为 4px。
- 预览背景/合成均完全不透明（alpha=255）；透明底 sprite 的透明区由 checker 预览呈现；无黑边/白边（见 §5）。

---

## 5. 校验结果（实际运行：152 / 152 通过，0 失败）

- **2px 粗像素块**：底图 `786,432/786,432` 个 2×2 块一致（`nonUniform=0`；逻辑 1024×768 → 2×）；21 sprites 合计 `54,144/54,144` 块一致；全包合计 **840,576 块全一致**。所有变体/像素均为整数逻辑 → 2×2。
- **底图**：2048×1536、RGBA、alpha 全 255（`fullyOpaque=true`）、无透明/半透明区；staging 与 runtime sha 相同（`0443acb18cbe…`）。
- **几何**：9 栋建筑 rect 与 lead v2 逐一相等且不压道路；自店/前坪/批发部地块 rect 与 lead v2 相等，且与道路、与 9 栋均无重叠；公告栏 rect `[892,672,44,56]` 且右缘 < 960（不侵 NS 路）；`previews:runtime-overlay-coords` 与 `TOWN_FACADE_SLOTS` / 默认前坪一致；前坪净空列 x656..752 底图仅铺地。
- **sprites（21/21）**：尺寸逐一匹配规格；2×2 块全一致；alpha 仅 0/255（无半透明）；alpha=0 处 RGB 非零像素数 0；边界纯黑=0、纯白=0；黑底/白底合成 fringe=0/0；runtime=staging sha。
- **备份**：旧 coarse old street 2048×1024 png sha `cf2ea927…`、meta 均在 `backup/`；旧 detailed `assets/resources/art/environment/scene_old_street.png` 未触碰。
- **预览**：8/8 存在、尺寸/opaque 与 manifest 登记一致。
- 明细：`qa-report.json`（152 条 checks + totals）；机器清单：`manifest.json`（`files` / `baseMap` / `placementGuide` / `previews` / `qa` / `backup`）。

复现：
```bash
cd /Users/a1-6/aiworkplace/downtown_shop
PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
  art-source/pixel-v3-town/build_town_art.py
```
→ `checks: 152/152 passed, failed=0`（约 0.5–1s）。注意：该命令会同时重写 staging 与 runtime 的底图及 `coarse/town/*.png`（不写 meta）；`sys.dont_write_bytecode=True`，不产生 `__pycache__`。

---

## 6. 已知限制 / 待确认

1. **H5/Creator 实机未由本子代理验证**：root/lead 已生成 `coarse/town/*.meta` 并在 H5 重载；如实际观感/层级/叠加有偏差，请回传截图，我可按 `TownPresentationView` 真实行为再调。
2. **`shop_base` 对齐假设**：其空招牌框/窗井/门洞严格按 `TOWN_FACADE_SLOTS` 的 `[640,480]`、`[560/784,536]`、`[680,560]`、`[624,536]`、`[648,568]`、`[680,640]` 制作；如 runtime 改为其它坐标/缩放，需要同步微调 `shop_base`（其它 20 sprites 不受影响）。
3. **邻居中文/图标**：邻居招牌以清晰图标+配色为主（星/麦穗、信封、剪刀/梳、蒸笼、相机、工具、服装人台等），未强行写全中文；中文像素字只用于自店三招牌与批发部（`小城杂货` / `小城有间店` / `杂货小店` / `小城批发部`），为手绘 11×11 点阵，笔画较粗，建议在 H5 1:1 放大确认可读性；如需更清晰可再迭代字形（本轮未改，避免动已验收 sprites）。
4. **邻居立面适配**：由旧 9 栋设计按新 rect 逻辑最近邻适配；五金 250×224 较原设计拉高 ~22%（门窗/招牌更高瘦）、邮电 248×192 稍压扁、居民B 微调宽高，其余变化很小；若希望某栋完全重画至精确比例可另开小迭代。
5. **斑马线风格**：3 条 8px 高米白横/竖条带（间隙 2px）+ 轻微磨损；6 路口均有。如希望更宽/更亮或加停止线，可快速调参重跑。
6. **底图暗色批发部地台**：只为无立面时的兜底/阴影；正常运行时被 `wholesale_storefront` 完全覆盖；不要把该暗块误认为缺图。
7. **固定装饰不参与碰撞**：树/灯/长椅/花坛/单车/木箱/猫仅装饰；如核心想给个别物件加碰撞，需要另行约定 rect（当前仅公告栏作为可碰撞对象，且美术严格落在其 rect 内）。
8. **回街门**：`door_return_shop/market` 为 64×80 室内 overlay；未参与街道底图合成（预览另给 `door_returns_contact.png`）；其最终在室内的位置由 `buildInteriorDoor`/门 rect 决定。
9. **未改**：TS/config/locations/default layout/`.meta`/docs/测试/旧素材；未提交 git。runtime 目前 `git status`：`M coarse/environment/scene_old_street.png`、`M scene_old_street.png.meta`（Creator 更新）、`?? coarse/town/`、`?? coarse/town.meta`、`?? art-source/pixel-v3-town/`；由 root 统一提交。
10. **旧 v1 底图/预览** 已被 v2 覆盖（v1 只有 `backup/` 中 old_street 2048×1024；如需旧 v1 2048×1536 草稿可再生成或从 git/备份恢复；v1 不再适用于最终坐标）。

**建议下一步**：root 重载 H5 检查中央十字/自店/批发部/公告栏/贴边树木与遮挡层级，回传 1–2 张截图；如需调整只改 `art-source/pixel-v3-town` 的参数重跑（0.5s），runtime 与 preview/manifest 同步刷新即可。
