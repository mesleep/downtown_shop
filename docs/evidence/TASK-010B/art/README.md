# TASK-010B · 季节视觉素材包（pixel-v3 / 美术子任务）交付说明

> 任务：TASK-010B 视觉季节/昼夜（美术子任务）。仓库 `/Users/a1-6/aiworkplace/downtown_shop`，基线 HEAD `e4e6ba69`。
> 本次在桌面锁屏条件下完成：**未启动 Cocos Creator GUI / 桌面 UI / default Chrome**，全程离线、bundled Python + Pillow/numpy 程序化绘制，**未执行任何 git add/commit/push**。
> 状态：**美术资产 / 预览 / manifest / 元数据 / 自检 完成**；**运行时 TS 接入与 H5 实机截图未做**（不属本子任务已执行范围，由主代理后续接入与验收；本文不编造其结果）。

---

## 1. 交付总览

### 1.1 资产（`assets/resources/art/environment/seasons/`，11 张 RGBA PNG + 11 个 `.png.meta`；父目录 `seasons.meta`）

**四季地面/植被覆盖 patch（4 × `128×64`，RGBA 透明底，3px 全透明边框）**

| 文件 | 尺寸 | 字节 | 主要画面 | alpha>0 覆盖率 | bbox (alpha) |
|---|---|---|---|---|---|
| `season_spring_patch.png` | 128×64 | 3,783 | 新绿草丛/嫩芽、粉色五瓣花与花苞、散落花瓣、浅绿苔藓底晕 | 46.7% | [3,15,125,60] |
| `season_summer_patch.png` | 128×64 | 4,444 | 浓绿三叶草 + 中心幸运四叶草、暖阳金花、阔叶、叶影/光斑、小瓢虫、露珠 | 53.7% | [3,15,125,60] |
| `season_autumn_patch.png` | 128×64 | 5,168 | 金黄/橙/砖红枫叶、银杏、椭圆叶堆（三层叠加）、枯枝、橡子、小红果 | 48.1% | [3,13,125,60] |
| `season_winter_patch.png` | 128×64 | 4,052 | 奶白圆顶雪堆 + 冷青蓝影、薄雪/雪粉带、枯草秆、常绿小松枝、红果、雪晶亮点 | 44.4% | [3,17,125,60] |

**季节/天气环境粒子（7 × 小尺寸 RGBA 透明底，单帧）**

| 文件 | 尺寸 | 字节 | 季节 / 天气 | 用途 | 透明像素比 | 可选 |
|---|---|---|---|---|---|---|
| `particle_spring_petal.png` | 12×12 | 222 | spring | 飘落粉色花瓣 | 36.1% | 否（核心） |
| `particle_summer_pollen.png` | 16×16 | 401 | summer / sunny | 夏日阳光尘/花粉（四芒星 + 柔光 + 小光尘） | 37.5% | 否（核心） |
| `particle_summer_leaf.png` | 16×16 | 306 | summer | 偶发鲜绿落叶（补充） | 52.7% | 是 |
| `particle_autumn_leaf.png` | 16×16 | 357 | autumn | 金橙五裂枫叶 | 44.9% | 否（核心） |
| `particle_winter_snow.png` | 16×16 | 313 | winter / snow | 六角雪晶 | 14.5% | 否（核心） |
| `particle_rain_drop.png` | 4×12 | 137 | light_rain / heavy_rain | 细雨滴（4px 宽极简） | 25.0% | 是（已做） |
| `particle_heat_shimmer.png` | 16×16 | 624 | high_heat | 上升热浪（三条 S 形半透明亮波 + 暖芯） | 44.1% | 是（已做） |

- 全部资产路径：`assets/resources/art/environment/seasons/<name>.png`（完整 sha256、用途、放置建议、逐条校验见 `art-source/pixel-v3/manifest.json`）。
- `particle_heat_shimmer.png` 为半透明热浪：大部分像素 alpha 40–230，中心少量 alpha 255（保持"热气"观感同时满足 alpha 0–255 有效范围）。
- 所有 patch 透明底 + 边缘留白；alpha 已烘焙在贴图内（浅色晕染 30–70、地面阴影 40–72、叶片/花/雪 200–255），渲染时正常 alpha 混合即可，无需运行时透明度。

**Cocos `.meta`（手写，来自现有 image meta 模板；桌面锁屏无法让 Creator 生成）**

- 11 个 `*.png.meta` + 文件夹 `assets/resources/art/environment/seasons.meta`（`importer: "directory"`, `ver 1.2.0`）。
- 每个图片 meta：`importer: "image"`、`imported: true`、`files: [".json", ".png"]`；`subMetas` 含 `6c48a`（`importer: "texture"`，`minfilter/magfilter: "nearest"`，`mipfilter: "none"`，`wrapMode: clamp-to-edge`）与 `f9941`（`importer: "sprite-frame"`，尺寸/raw 尺寸与 PNG 一致、顶点/UV 正确、pivot 0.5/0.5、pixelsToUnit 100、border 0）；顶层 `userData.type: "sprite-frame"`、`hasAlpha: true`、`redirect` 指向 texture。
- UUID 为确定性 uuid5（可复现；例：`season_spring_patch.png` = `0067acf0-c2ec-5815-a31e-37dcdee918fd`；完整表见 manifest `metas.images`）。**未使用 `importer: "*"`**。
- 再次运行脚本时若 meta 已存在则保留不覆盖；若后续 Creator 导入刷新了 meta，以磁盘为准（manifest 中的 `metaUuid` 为本次写入值；运行时请按资源路径加载，不要硬编码 UUID）。

### 1.2 预览（`art-source/pixel-v3/preview/`，全部为预览产物，不影响正式资产）

| 文件 | 尺寸 | 内容 |
|---|---|---|
| `season_patches_x4.png` | 1100×770 | 4 张 patch 在深青 checker 上 4× 最近邻放大 + 标题/风格/alpha 说明；逐张检查用。 |
| `season_patches_on_floors.png` | 1328×860 | 兼容性矩阵：4 季 patch 1× 分别叠在真实场景地板裁片（shop 木地板 / market 石地 / old_street 旧石板，裁片 176×80 后 2× 放大），上/下/左/右留白；每格附 1 枚对应粒子。 |
| `particles_x4.png` | 784×446 | 7 枚粒子 4× 展示 × 3 条底：深青透明检查 / shop 木地板 / old_street 石板；含季节、天气映射与尺寸说明。 |
| `particles_x6.png` | 556×350 | 4 枚核心季节粒子（petal / pollen / autumn leaf / snow）6× 展示（深色 + 木地板 2 行）。 |
| `overlay_shop_spring.png` | 664×392 | `scene_shop.png` 裁片 (40,356,640,334) + 6 × 春 patch（1×，部分 flipX）+ 18 枚 petal（1×/2×）。 |
| `overlay_market_summer.png` | 804×458 | `scene_market.png` 裁片 (120,300,780,400) + 7 × 夏 patch + pollen/leaf 粒子 19 枚。 |
| `overlay_old_street_autumn.png` | 934×478 | `scene_old_street.png` 裁片 (640,300,910,420) + 10 × 秋 patch + 22 枚落叶粒子。 |
| `overlay_shop_winter.png` | 664×392 | `scene_shop.png` 同裁片 + 6 × 冬 patch + 15 枚雪花粒子。 |
| `overlay_scenes_seasons.png` | 1404×916 | 4 季 × 3 场景（shop / market / old_street 各 400×180 裁片）总览矩阵：每格 4–5 patch + 1× 粒子；用于整体观感对照。 |
| `qa-report.json` | — | 417 条校验的逐条明细、资产 sha256、场景前后哈希、未通过项（0）。 |

- 所有 overlay **只读裁切**现有场景 PNG 并在内存中叠加 patch/粒子后输出到 preview，**未写回、未修改任何场景底图**；场景前后 sha256 相同（见 §4）。
- 裁片/放置坐标（含 flipX、粒子坐标/缩放）逐项记录在 `manifest.json → overlayCompositions`、`overlayMatrix`，可复现。
- 预览中的文字为 ASCII 标签，仅存在于 `art-source/pixel-v3/preview/`，用 Pillow 内置默认字体；**游戏资产 PNG 内无任何文字/字体**。
- 预览中 patch 以 1× 使用（在放大图中为 2×/4×/6× 整数最近邻）；`overlay_*` 为 1:1 像素（仅矩阵/合成图整体 1× 输出），无抗锯齿缩放。

### 1.3 源码 / 清单 / 复现

| 文件 | 说明 |
|---|---|
| `art-source/pixel-v3/generate_seasons.py` | 总入口：生成 11 PNG → 9 预览 → 写/保留 meta → 417 项校验 → `manifest.json` + `qa-report.json`。 |
| `art-source/pixel-v3/season_art.py` | 纯绘制模块：4 patch + 7 粒子（固定种子；复用 `pixel-v1/palette.py` 与 `pixelkit.outlined`）。 |
| `art-source/pixel-v3/manifest.json` | 机器可读清单：尺寸/sha256/用途/放置建议/颜色/季节与天气映射/预览与 overlay 坐标/meta UUID/校验结果/未完成项。 |
| `art-source/pixel-v3/preview/qa-report.json` | 校验明细。 |
| `art-source/pixel-v3/README.md` | 源码目录速查。 |

复现命令（在仓库根目录执行；约 0.8 秒；确定性）：

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
  art-source/pixel-v3/generate_seasons.py
```

- 期望输出：`assets: 11 PNG`、`previews: 9`、`metas: 11 image .meta + seasons.meta`、`checks: 417 passed=417 failed=0`。
- 脚本只写：`assets/resources/art/environment/seasons/*.png(.meta)`、`assets/resources/art/environment/seasons.meta`、`art-source/pixel-v3/`（脚本自带 `sys.dont_write_bytecode`，不产生 `__pycache__`）。不触碰场景 PNG、其他 `.meta`、TS、settings、library。
- 依赖：bundled Python 3.12 + Pillow 12.3 + numpy；无联网、无安装包；不引用外部字体/图片/AI 生成素材。

---

## 2. 风格与调色板（延续 pixel-v1）

- **风格**：暖色县城日常、硬边像素、1px 深青墨描边、2–4 阶明暗、左上受光；无抗锯齿、无模糊、无渐变平滑；无文字。
- **直接复用** `art-source/pixel-v1/palette.py`（整套调色板与 RGBA 常量）并沿用 `pixelkit.outlined` 的 1px 外描边逻辑；主轮廓仍为 `#263638`，植物/暖物/雪分别略偏色以融入地面：
  - ink `#263638`；植物 outline `#2A4536`；暖褐 outline `#3E2B22`；玫褐 outline `#5E3D46`；雪/冷 outline `#4B6B74`。
- **关键色**（完整调色板见 manifest `style.paletteHexGroups`，即 pixel-v1 原表）：
  - 叶：`#D5E6A8` `#B2CF8C` `#8DB070` `#6D925D` `#50744E` `#375541`
  - 粉花：`#FFF3EE` `#F8D3C8` `#E8ACA3` `#D98285`
  - 金橙：`#FFEFB5` `#FAD986` `#EFBF60` `#E3913E` `#EB9350` `#FABB7A`
  - 砖红/浆果：`#BE634C` `#D67D61` `#A24E3D`
  - 雪：`#FFF9EC` `#FFFBEF` `#FFFFFF` `#DCEBE7` `#B4DADF` `#8CBFCA`（雪最亮；蓝青仅用于阴影与描边）
  - 雨：`#EAF8FA` `#9AD8E2` `#5AA6BF` `#32667F`
- **与现有场景的兼容**：四张 patch 已在 shop 木地板、market 石地/砂土、old_street 灰石板三种底色上做 1× 叠合预览（`season_patches_on_floors.png`、`overlay_scenes_seasons.png`）。patch 静置时呈"自然覆盖物"而非贴纸：有不规则留白、边缘留 3px 透明、叶/花/雪带深色或冷色描边，低 alpha 草影/雪影负责融合。
- **尺寸/像素规则**：1 设计像素 = 1 PNG 像素；patch 128×64；粒子 12×12 / 16×16 / 4×12（原始尺寸即最终运行时 1× 尺寸；可整数 2× 放大）。禁止非整数缩放、旋转、双线性过滤；可水平翻转（flipX）。
- **原创声明**：100% 由本地代码程序化绘制（几何多边形/椭圆、Bresenham 线、抖动微粒、固定随机种子）；无下载、无临摹、无 AI 生图、无外部字体；与 pixel-v1 共用原创调色板与风格，不复制其他作品。

---

## 3. 运行时接入建议（**尚未实现**，供主代理后续接入）

> 以下均为建议；本子任务没有改动任何 TS / 场景 / 配置。天气/季节运行时名称以实际代码与数据为准（下文的 season id `spring/summer/autumn/winter` 与现有日历一致；天气 id 依据任务说明 `sunny/cloudy/light_rain/heavy_rain/high_heat/snow`，接入前请核对）。

### 3.1 资源加载

- 正式资源路径（`resources` 相对路径，无扩展名）：`art/environment/seasons/<name>/spriteFrame`（Cocos 3.x SpriteFrame 子资源，meta 中 id `f9941`）；也可按需加载 texture。
- 若运行时按文件名直接用 `resources.load("art/environment/seasons/season_spring_patch/spriteFrame", SpriteFrame, ...)`；Sprite 设 `sizeMode = CUSTOM`、保持原始 128×64 / 12×12 / 16×16 / 4×12；Filter 保持 Nearest（meta 已设 nearest，仍建议项目级纹理设置一致）、关 mipmap、关 premultiply。
- 不硬编码 UUID（Creator 后续导入可能刷新 meta）；按路径加载。

### 3.2 季节叠加（环境层）

- 在场景 Sprite 之上、角色/交互高亮/HUD 之下增加一个"季节覆盖层"节点；建议按季节创建/切换 4 个预置节点或运行时 `resources.load`（验证通过后缓存）。
- **推荐位置**：依赖 seeded 布点表写在接入代码/数据中；同一场景每次进入用同一 seed，换季时复用同一组位置与 flipX（只换 patch 资源）；每个 patch 保持 1×、可 flipX，不旋转。
- **数量建议**（预览为展示 alpha/兼容性使用了更密的摆放，并非最终密度）：
  - `scene_shop`（室内木地板）：2–4 张，靠墙脚/窗下/入口/盆栽旁，**避让中央通道、货架/收银台/库存区等交互体**；室内更推荐只用花瓣/粒子，或仅摆放少量 patch 做季节氛围。
  - `scene_market`（室外）：4–6 张，主路边缘、摊位旁、砂土/砖边；避让采购点桌与摊位台面。
  - `scene_old_street`（室外）：5–8 张，人行道边、树池旁、路面靠边、公告栏周边；避让公告栏正前方交互区与出口徽记。
- **绘制顺序**：场景底图 → 季节 patch（同层或单独一层）→ 角色/动画 → 交互高亮/标签 → HUD。patch 为静态贴图，不需要碰撞/物理；不与 `locations.json` 的障碍/交互矩形重排。
- 不透明度：alpha 已烘焙；不要再整体乘额外 alpha 或改用加色混合，以免偏色；如个别场景过亮可对**整层**乘 0.85–0.95 的 Node opacity 作为可调项（不建议改资源）。
- **switching**：随 `date.seasonId`（现有日历返回 `spring/summer/autumn/winter`）切换；如果同时存在天气/事件（010A）请由主代理统一决定"季节 layer + 天气粒子"的取舍与优先级，本包只提供素材与映射。

### 3.3 粒子（单帧，由运行时做缓动）

| 粒子 | 建议季节/天气 | 建议运动（示意） | 尺寸 |
|---|---|---|---|
| `particle_spring_petal` | 春；也可用于 `scene_shop` 室内微飘 | 0–20 px/s 向左下漂 + sin 横摆；可 3 段翻转/缓慢 scaleX 穿 0 模拟翻面；少量缓缓飘过，不密集 | 1×（12px），可 2× |
| `particle_summer_pollen` | 夏 / sunny | 缓慢上浮/漂移 + alpha 0.55–1.0 呼吸 + 轻微横摆；像阳光尘；稀疏（6–12 个） | 1×（16px）或 2× |
| `particle_summer_leaf` | 夏（偶发） | 阵风带过：横向飘 + 下坠 + 摆动；低概率生成 | 1× / 2× |
| `particle_autumn_leaf` | 秋 | 下落 20–40 px/s + 横向 sin 摆 20–40 px；scaleX ±1 模拟翻面（或 2–3 帧相位翻转）；落地后淡出 | 1×，近景 2× |
| `particle_winter_snow` | 冬 / snow | 下落 15–30 px/s + 横向轻摆；大量小雪花可 1×，少量 2×；可循环出屏 | 1×（可少量 2×） |
| `particle_rain_drop` | light_rain / heavy_rain | 高速下落（300–520 px/s），8–12° 倾斜；`heavy_rain` 增大密度与长度感（可 2× 高度或叠 2 条），`light_rain` 稀疏 | 1×（4×12），可 2× |
| `particle_heat_shimmer` | high_heat | 在热地面/灶台/路面附近循环上浮 + 横向慢摆 + alpha 渐隐；中低透明度；可 1×/2× | 1× / 2× |

- 全部粒子为单帧 PNG（无 spritesheet）；运行时用少量对象池 Sprite 做位置/alpha/scaleX 缓动即可；建议随机种子/确定性（与 010A 的独立天气 RNG 对齐）。
- 粒子应位于场景与季节 patch 之上、HUD/文字之下；不要遮挡交互提示与角色脸部。
- 映射仅为素材层建议：**未接入**任何 `SeasonVisual`/`WeatherRuntime`/配置或存档；H5 实机效果待主代理验证。

### 3.4 季节/天气 → 素材速查

| seasonId | patch | 主粒子 | 备用/补充粒子 |
|---|---|---|---|
| `spring` | `season_spring_patch.png` | `particle_spring_petal.png` | — |
| `summer` | `season_summer_patch.png` | `particle_summer_pollen.png` | `particle_summer_leaf.png` |
| `autumn` | `season_autumn_patch.png` | `particle_autumn_leaf.png` | — |
| `winter` | `season_winter_patch.png` | `particle_winter_snow.png` | — |

| weatherId（010A 命名，接入前核对） | 建议素材 |
|---|---|
| `sunny` | `particle_summer_pollen.png` |
| `cloudy` | （无强制粒子；可沿用季节粒子） |
| `light_rain` / `heavy_rain` | `particle_rain_drop.png`（`heavy_rain` 加密；可搭配同季 patch） |
| `high_heat` | `particle_heat_shimmer.png`（可搭配夏季 patch） |
| `snow` | `particle_winter_snow.png`（+ `season_winter_patch.png`） |

> 天气/季节组合、覆盖顺序、数量与生命周期由主代理统一设计；本包只给素材与建议。

---

## 4. 校验与复现结果（本次实际执行）

- 运行：`PYTHONDONTWRITEBYTECODE=1 <bundled python> art-source/pixel-v3/generate_seasons.py`，退出码 **0**，耗时 ~0.8s。
- 自检：**417 项校验全部通过（failed=0）**，同时写入 `manifest.json → validation` 与 `preview/qa-report.json`。
  覆盖内容（按类别）：
  - 88 项资产基础校验：存在、RGBA、尺寸与 `EXPECTED_SIZE` 一致、alpha 0–255 范围、非空 bbox、透明/颜色多样性、内存重建字节一致（确定性）；
  - 255 项 `.meta` 校验：11 个图片 meta 的 `importer=image`、uuid 形状、`.json/.png` 文件表、`texture` / `sprite-frame` subMeta 的 importer/uuid/尺寸/边框/pivot/顶点/UV、nearest 过滤、mipmap none、clamp、redirect、`hasAlpha`；`seasons.meta` 的 directory importer；无 `importer: "*"`；
  - 28 项 patch 专项：3px 周边 alpha 全 0、bbox 在留白内、alpha>0 覆盖率 44.4%–53.7%、实色比例 30.9%–46.9%、存在半透明晕染层、高度/宽度足够；
  - 14 项粒子专项 + 7 项粒子尺寸：透明底比例 ≥10%（14.5%–52.7%）、四角透明、尺寸 ≤16px；
  - 场景未改动：`scene_shop` / `scene_market` / `scene_old_street` 运行前后 sha256 一致（值见 `qa-report.json → scenesUntouched`）：
    - `scene_shop.png` `42584aeb…`；`scene_market.png` `de1bbdf5…`；`scene_old_street.png` `385b93ac…`；
  - 18 项预览存在/尺寸校验 + 1 项预览清单完整性；3 项资产/meta 数量校验（11 PNG、11 meta、folder meta）。
- 产物：11 PNG（共 19,807 B）、11 `.png.meta`、`seasons.meta`、9 张预览图、`manifest.json`（约 111 KB）、`qa-report.json`。
- 已人工目检（本地 read 图像）：`season_patches_x4.png`、`season_patches_on_floors.png`、`particles_x4.png`、`particles_x6.png`、`overlay_shop_spring.png`、`overlay_market_summer.png`、`overlay_old_street_autumn.png`、`overlay_shop_winter.png`、`overlay_scenes_seasons.png`。预览均为深底/真实场景裁片上的可见成图。
- 未执行/不能声称：Cocos Creator 编辑器导入实拍、运行时 TS 接入、H5 页面截图、真机性能/透明度混合/图集打包验证。**这些均未验证**，不要视为已通过。

---

## 5. 风险、已知限制与未完成项

1. **未接入运行时、未跑 H5**：当前只有资源、meta、预览与 manifest；`SeasonVisual`/天气接线/场景叠加、粒子运行时与最终密度、Cocos 内真实观感/性能由主代理后续完成并验收。未提供任何 H5 截图或帧率数据。
2. **`.meta` 为手写（模板复制 + uuid5）**：桌面锁屏，未让 Creator 导入。结构按现有 image meta（Cocos 3.8 资源格式）校验通过，`importer=image`、texture/sprite-frame 子资源、nearest 过滤均已写；但**未经 Creator 实际导入验证**。若 Creator 重导入时刷新 meta，以磁盘为准；不要硬编码 manifest 中的 UUID。`seasons.meta` 为 directory 类型。
3. **单一 patch 变体**：每季仅 1 张 128×64 patch（非多 variant）；依赖位置/翻转/密度与粒子营造变化；同一场景重复摆放仍可能看出同一花型/叶堆轮廓。需要更多变化时可后续增补变体（不影响现有接口）。
4. **粒子均为单帧**：没有动画序列帧；运动需运行时驱动（位置/摆动/scaleX/alpha）。`heat_shimmer` 大部分像素为半透明（中心少量 255），叠加到很亮的场景上会偏淡，建议用于灶台/热地面/路面或 `high_heat` 时叠加；`rain_drop` 只有 4px 宽，是"细雨丝"而非写实雨滴。
5. **室内摆放**：`scene_shop` 是木地板室内，春/夏的草地 patch 在预览中虽融合良好，但语义上更适合窗边/门口/盆栽旁或仅撒花瓣；预览的 6 张铺放是兼容性测试强度，**不建议照搬到正式场景**。`overlay_scenes_seasons.png` 中每格 4–5 张也偏密。
6. **色调一致性的验证边界**：复用了 pixel-v1 的 palette 模块与描边方式、并在真实裁片上人工目检；没有自动化"调色板一致性"对比指标；实际进入 Cocos 后受相机色彩管理/背景/屏幕亮度影响，尚未在 H5 验证。
7. **`scene_old_street.png` 自身带少量半透明像素**（现有底图 alpha 0–255，不属本任务修改范围）：预览裁片为了不透明显示在深色底上压平；运行时它应按原接入方式叠放，季节 overlay 只叠在其上，不改底图、不覆盖其 alpha。若主代理统一处理底图透明度，与本包无冲突。
8. **天气/季节 id 对应是建议**：season id 与现有日历一致；weather id 按任务描述列名（`sunny/cloudy/light_rain/heavy_rain/high_heat/snow`）；接线时请核对 010A 实际 id/事件命名，本包未消费任何天气状态。
9. **未修改范围**：未改任何现有场景 PNG / 已有 `.meta` / `art-source/pixel-v1` / `art-source/pixel-v2` / TS / 配置 / README / ROADMAP；未 `git add/commit/push`。所有新增写入限于：`art-source/pixel-v3/`、`assets/resources/art/environment/seasons/` 与其 `.meta`（`assets/resources/art/environment/seasons.meta`）、`docs/evidence/TASK-010B/art/`。

---

## 6. 人工查看与验收建议

1. 打开 `art-source/pixel-v3/preview/season_patches_x4.png` 看 4 张 patch 细节与调色板是否合意（4× 最近邻）。
2. 打开 `season_patches_on_floors.png` 看三种地板上的 alpha 融合与边缘留白；打开 `particles_x4.png` / `particles_x6.png` 看粒子可读性。
3. 打开 `overlay_scenes_seasons.png` 看 4 季 × 3 场景的整体氛围；再按需看 4 张 1:1 `overlay_*.png`。
4. 复现：执行 §1.3 命令，应看到 `checks: 417 passed=417 failed=0`，并核对 `manifest.json` / `qa-report.json`。
5. 后续（主代理）：TS 接入季节 overlay/粒子 → Creator 导入（或刷新 meta）→ H5 截图验收；接线前核对天气 id 与 010A 的实际命名，再决定季节/天气叠加优先级与密度。
