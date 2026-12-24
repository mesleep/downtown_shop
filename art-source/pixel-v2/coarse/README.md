# TASK-009I · 2px 粗像素（coarse）美术变体 staging

- 仓库：`/Users/a1-6/aiworkplace/downtown_shop`（执行时 HEAD `b7f8150`）。任务：TASK-009I 粗像素美术变体（P1）；用户反馈“美术的像素太精细了，像素点大一点”，按 Codex 架构师确认的 2px 粗像素方案执行。
- **状态**：**staging 素材、预览、manifest、QA 完成**。**未接入运行时/registry，未改源码，未做 H5 截图与 Creator 导入验证**（由主代理后续决策/接入；本文不编造该部分结果）。
- **写入范围**：仅 `art-source/pixel-v2/coarse/`（本目录；另有 `/tmp` 临时调试，无仓库残留）。**未改动** `assets/resources/art/**` 原素材、`art-source/pixel-v1|v2` 其他文件、TS、测试、docs、settings；未 `git add/commit/push`。当前 `git status` 仅新增未跟踪目录 `art-source/pixel-v2/coarse/`。
- 原始 detailed 素材仍是默认/回退；本目录只是可整体丢弃的 staging 变体。运行时建议由 registry 通过 `pixelStyle: "detailed" | "coarse"` 选择（**尚未实现**）。

---

## 1. 输入 → 输出清单（14 个变体 PNG）

路径约定：**源**相对 `assets/resources/art/`；**变体**相对 `art-source/pixel-v2/coarse/`（目录结构与 `art/` 完全镜像，文件名不变；画布尺寸与源一致）。
`coarse` 列 = 降采样后的有效粗像素画布；变体 PNG 尺寸与源相同，每个粗像素以 2×2 块呈现。

| 资产 | 源（`assets/resources/art/…`） | 变体（`art-source/pixel-v2/coarse/…`） | 源/变体画布 | 粗像素画布 | 变体字节 | 变体 sha256（前 16 位；全量见 manifest） |
|---|---|---|---|---|---|---|
| `character:player` | `characters/player/sheet.png` | `characters/player/sheet.png` | 384×360 | 192×180 | 63,540 | `01c11a1925b190b0…` |
| `character:employee` | `characters/employee/sheet.png` | `characters/employee/sheet.png` | 384×360 | 192×180 | 72,040 | `de05dd7e3bcce2f7…` |
| `character:customer_student` | `characters/customer_student/sheet.png` | `characters/customer_student/sheet.png` | 384×360 | 192×180 | 72,098 | `57285156e6cd8dcb…` |
| `character:customer_resident` | `characters/customer_resident/sheet.png` | `characters/customer_resident/sheet.png` | 384×360 | 192×180 | 58,999 | `fd5442c1af62f049…` |
| `character:customer_office_worker` | `characters/customer_office_worker/sheet.png` | `characters/customer_office_worker/sheet.png` | 384×360 | 192×180 | 60,613 | `2093de9032511a62…` |
| `character:customer_frugal_resident` | `characters/customer_frugal_resident/sheet.png` | `characters/customer_frugal_resident/sheet.png` | 384×360 | 192×180 | 59,510 | `d1f89d97c98ddf79…` |
| `products` | `shop/products.png` | `shop/products.png` | 128×64 | 64×32 | 2,842 | `80dc46257e5925fb…` |
| `season:spring` | `environment/seasons/season_spring_patch.png` | `environment/seasons/season_spring_patch.png` | 128×64 | 64×32 | 4,021 | `540ec5e076329f4a…` |
| `season:summer` | `environment/seasons/season_summer_patch.png` | `environment/seasons/season_summer_patch.png` | 128×64 | 64×32 | 4,534 | `fd399ee1e0d55d00…` |
| `season:autumn` | `environment/seasons/season_autumn_patch.png` | `environment/seasons/season_autumn_patch.png` | 128×64 | 64×32 | 4,920 | `54bf7bb12b075647…` |
| `season:winter` | `environment/seasons/season_winter_patch.png` | `environment/seasons/season_winter_patch.png` | 128×64 | 64×32 | 3,598 | `a56186b74d4f4a08…` |
| `scene:scene_shop` | `environment/scene_shop.png` | `environment/scene_shop.png` | 960×704 | 480×352 | 99,307 | `f5431c2f1e29827c…` |
| `scene:scene_market` | `environment/scene_market.png` | `environment/scene_market.png` | 1344×832 | 672×416 | 174,220 | `589cd6f7f1920122…` |
| `scene:scene_old_street` | `environment/scene_old_street.png` | `environment/scene_old_street.png` | 2048×1024 | 1024×512 | 231,681 | `cf2ea927fad690ab…` |

- 角色：`384×360`、8 列 × 5 行、格 `48×72`；降采样后每格 `24×36` 粗像素，再按 2×2 还原到 `48×72` 格坐标（整表 192×180→384×360）。
- 商品：`128×64`、4×2 格、每格 `32×32` → 粗像素 `16×16`；图集格位/UV 槽位不变。
- 季节 patch：`128×64` → `64×32` → `128×64`；透明底与半透明晕染保留。
- 场景：lead 指定 shop `960×704→480×352→960×704`；market / old_street 按实际尺寸同比 2×：`1344×832→672×416→1344×832`、`2048×1024→1024×512→2048×1024`。
- 每个变体 PNG 为 RGBA；`manifest.json → assets[]` 记录源/变体路径、宽高、字节、sha256、粗像素尺寸、`pixelBlock: 2`、每资产校验与放置/规格说明。
- **未生成 `.meta`**：本目录是 staging，不直接作为 `assets` 资源加载；如后续采用，由主代理按既有流程导入/生成 meta（保持 Point/Nearest、关 mipmap/预乘），不要直接覆盖原素材。

其他交付文件：

| 文件 | 说明 |
|---|---|
| `build_coarse_art.py` | 唯一生成入口：读源（只读）→ 生成 14 个变体 → 12 张预览 → 164 项校验 → `manifest.json` + `qa-report.json`。 |
| `manifest.json` | 机器可读清单：`pixelBlock: 2`、源/变体路径/尺寸/sha256、分组、透明/覆盖统计、预乘对比、预览索引、校验汇总、未包含项与接入提示。 |
| `qa-report.json` | 164 项校验逐条明细 + 汇总 + 源文件运行前后哈希。 |
| `preview/` | 12 张最近邻放大对照预览（仅 staging；ASCII 标签，Pillow 内置默认字体，**不进入任何变体 PNG**）。 |
| `README.md` | 本说明。 |

---

## 2. 生成方法（严格按 2px 块规格）

1. **读源**：`assets/resources/art/` 当前 14 张 RGBA PNG（只读；运行前后逐张 sha256 比对）。画布偶数尺寸均满足 2×2 块对齐。
2. **预乘 alpha**：颜色按 `rgb * (alpha/255)` 加权（0..255 单位）；完全透明源像素（含 `alpha=0` 但 RGB 非零的旧数据）不贡献颜色。
3. **BOX / area 2× 降采样**：每个 2×2 源块取预乘颜色之和 `Σ(rgb·a/255)` 与 alpha 之和 `Σa`；输出 alpha = 均值四舍五入（half-up）；输出颜色 = 反预乘 `Σ(rgb·a/255) × 255 / Σa` 后四舍五入并 clamp；输出 alpha 舍入为 0 的块 RGB 强制 `(0,0,0)`。**不使用 Lanczos/bilinear/bicubic**。
4. **NEAREST 2× 还原**：每个粗像素整数复制为 2×2 输出块，得到与源同画布尺寸的 PNG。
5. 预览只用整数倍 **NEAREST** 放大；无整帧截图式缩放（每个资产独立处理，非把最终画面整体缩小再放大）。

- 所有变体确定性生成（固定纯函数流程；脚本内二次内存重建逐字节一致）；重复运行输出相同像素/预览（仅 `manifest.json` 与 `qa-report.json` 的 `generatedAt` 时间字段变化）。
- 依赖：bundled Python 3.12 + Pillow 12.3.0 + numpy 2.3.5（离线、无网络、无新增包）。脚本顶部 `sys.dont_write_bytecode = True`，不在 `art-source/pixel-v2/` 产生 `__pycache__`。

---

## 3. 校验结果（实际运行，164 / 164 通过，0 失败）

运行：`PYTHONDONTWRITEBYTECODE=1 <bundled python> art-source/pixel-v2/coarse/build_coarse_art.py` → 退出码 0，约 **1.2s**。

- **资产/画布**：14/14 变体存在、RGBA、尺寸与源完全一致；重载写入的 PNG 与期望数组逐像素相等；二次运算逐字节确定。
- **2×2 块一致性**：全量 **1,190,400 个 2×2 块全部一致**（`nonUniformBlocks = 0`）；测试对已写入 PNG 逐块比较 4 个像素是否都等于该块粗像素（并检查 4 个相位），不是只信生成代码。
  - 分项块数：6 角色 × 34,560 + 商品 2,048 + 4 patch × 2,048 + 场景 (168,960 + 279,552 + 524,288) = 1,190,400。
- **格/布局**：6 角色 × 40 格 + 商品 8 格 = **248/248 格非空**；`48×72` / `32×32` 均为偶数、格原点为偶数 → 2×2 块不跨格、不破坏帧对齐；**画布/格/脚底锚点/碰撞坐标语义完全不变**（尺寸与布局未变，变的只是像素块粗细）。
- **透明/alpha**：
  - 全部变体：alpha 范围 0–255；`alpha == 0` 的像素 RGB 全为 0（无透明区残色）。
  - alpha 质量守恒：`meanAlpha` 源 vs 变体差值均 ≤ 0.04（half-up 舍入误差），如 player 108.808→108.822；shop/market 保持全不透明（alpha 255）。
  - 可见像素比（alpha>0）略升：这是 2×2 区域平均的固有结果——轮廓块变成 2px 半透明边缘块（详见 §4）。角色 42.67→45.87%（player）、商品 39.34→44.73%、patch 44.4–53.7% → 47.8–56.5%、old_street 99.90→100.0%。
  - 半透明像素比：角色 0→5.73–6.53%、商品 0→10.69%、patch 4.83–15.87%→12.06–24.71%、old_street 4.83→5.01%。
- **季节 patch**：四张均保留 **2px 全透明边框**（2px 高/下/左/右边缘 alpha 最大值均为 0；源为 3px 清边，经 2×2 平均后剩 2px），仍可安全散点叠加；半透明晕染/雪影保持 alpha 加权一致。
- **场景**：shop / market 全不透明保持（alpha 255）；old_street 的原有半透明/散点 alpha 被保留而非压平（alphaMin=1、alphaMax=255、半透明比 4.83%→5.01%、meanAlpha 243.267→243.283；散落的 0.10% 全透明像素被平均进半透明块，故 coarse 无全透明像素）。
- **预乘处理有效性（对比“未预乘的普通 RGBA BOX”假设）**：全量有 **40,471** 个半透明混合块；若忽略预乘直接平均 RGBA，其中 **14,881** 块颜色会偏：**14,486 块明显偏暗（黑边方向）、288 块明显偏亮（白边方向）**，另有 107 块仅小幅/色度级偏差；最大亮度偏差达 **191.0 / 86.5**（0–255 亮度）。本包变体采用预乘平均，不存在这些暗/亮边（`alpha=0` RGB 也已清零）。
- **源文件不变**：14 个源 PNG 运行前后 sha256 完全一致（明细见 `qa-report.json → sources` / `manifest.json → assets[].source.sha256`）。变体集合严格 = 14 个，无多余 PNG；预乘/尺寸/预览等检查合计 164 项全部通过。
- **预览**：12/12 存在、尺寸与登记一致、RGB 不透明（`preview` 12 项 + `preview-exists` 12 项）。

校验分类（164 项）：14 资产 × 8 基础项（尺寸、重载、块一致、确定性、透明残色、alpha 有效、alpha 质量守恒、边缘扩展边界）= 112；格 7；patch 8；场景 3；预览 24；全局 9；manifest 自检 1。

---

## 4. 边缘 / 透明质量说明（是否有边缘瑕疵）

**结论：未发现黑边/白边瑕疵；有一项由 BOX 面积平均带来的预期视觉特性需评审确认（半透明轮廓边缘块），不是渲染错误。**

1. **无黑边/白边**：透明像素不参与颜色平均；`alpha=0` 输出 RGB=0；半透明块颜色是可见源像素的 alpha 加权均值。§3 的 naive 对比量化了“如果不预乘会出现的黑边/白边”（14,881 块颜色会偏离，其中 14,486 偏暗、288 偏亮），本变体没有该问题。预览在深青 checker 上可见轮廓块略带透明度（正确表现），无发黑描边或白晕。
2. **半透明轮廓边缘（预期）**：源角色/商品为二值 alpha（0/255），2×2 面积平均后，压在轮廓上的块 alpha 变为 64/128/191 等（如角色约 5.7–6.5% 像素成为半透明），因此边缘是“半透明 2px 块渐变”而非硬切阶梯；这也是 `visibleRatio` 上升约 3–4 个百分点的原因，alpha 总量守恒。在 1:1 游戏尺寸下通常自然；若主代理更想要“硬切粗像素轮廓”，可另做可选的 alpha 阈值/掌形处理（本任务未做，避免擅自改变 alpha 质量与细节）。
3. **细节损失（方法固有，已目检）**：
   - 角色：五官/发丝/围裙小饰物变为 2px 块后明显简化，但 8 方向 × 5 行全部仍可辨识，脸/帽/发型/服装主色区分保留；边缘无脏色。
   - 商品 8 图标：瓶/罐/书/奶盒等大形保持；细长物件（笔/吸管类）与高光变粗、辨识度下降最明显（见 `products_compare_x6.png`）；若正式启用可考虑保持图标 detailed 或单独重绘 16×16 版（本包未重绘，只做规格变体）。
   - 季节 patch：草叶/花瓣/落叶边缘柔化并聚成块，雪堆/花色仍可读；半透明晕染更宽（预期）。透明安全边由 3px 变 2px，仍可散点。
   - 场景：地板木纹/石缝、落叶、小碎屑、部分 1px 高光被平均，整体变“大粒像素”；货架商品、招牌图形、摊位/公告栏结构仍清楚（见 `preview/scenes/*_compare_x2.png`）。
4. **old_street 半透明**：见 §3；不是瑕疵。预览中 coarse 场景下方是 checker/dark，实际运行时仍按原场景方式叠在游戏底上；我们保留其 alpha 而不强制铺平。
5. **未覆盖/不适用**：HUD、中文文本、按钮文字、状态图标（见 §7）未粗像素化；本包未在 Creator/H5 中实机渲染，所以“最终屏幕上是否仍有边缘问题”仍需主代理接入后目检确认。

---

## 5. 预览索引（`art-source/pixel-v2/coarse/preview/`，12 张，仅 staging）

全部为深青 checker 背景 + ASCII 标签的 **NEAREST 整数倍**对照图（左 detailed / 右 coarse），透明区域由 checker 显示；**不进入游戏资产**。建议先看 ①、④、⑤、⑥。

| # | 预览文件（相对 `art-source/pixel-v2/coarse/`） | 尺寸 | 内容 |
|---|---|---|---|
| ① | `preview/characters_contact_x2.png` | 1624×1076 | 6 角色总览：每角色取 cols 0–3（down / down_left / left / up_left）× rows 0–1（idle / walk）裁片 192×144 → 2× 最近邻（384×288），左 detailed / 右 coarse 并排。 |
| ② | `preview/characters/<key>_compare_x2.png` ×6 | 1604×852 | 每个角色**整张** 384×360 sheet 的 detailed vs coarse，2× 最近邻（768×720 每侧）+ 路径/格规格说明。key = player / employee / customer_student / customer_resident / customer_office_worker / customer_frugal_resident。 |
| ③ | `preview/scenes/scene_shop_compare_x2.png` | 1504×530 | `scene_shop.png` 裁片 x520..880, y180..380（360×200：货架墙 + 商品）→ 2× 最近邻对照。 |
| ④ | `preview/scenes/scene_market_compare_x2.png` | 1504×530 | `scene_market.png` 裁片 x520..880, y400..600（360×200：采购点桌 + 下排摊位）→ 2× 对照。 |
| ⑤ | `preview/scenes/scene_old_street_compare_x2.png` | 1504×530 | `scene_old_street.png` 裁片 x880..1240, y500..700（360×200：公告栏 + 路灯 + 树 + 石板路）→ 2× 对照。 |
| ⑥ | `preview/products_compare_x6.png` | 816×922 | `shop/products.png` 整图 128×64 的 detailed / coarse 上下排列，6× 最近邻（768×384 每幅）；8 个图标 cell 对照。 |
| ⑦ | `preview/seasons_compare_x4.png` | 1086×1256 | 4 张季节 patch 的 detailed / coarse 左右对照，4× 最近邻（512×256 每幅）；半透明晕染/雪影在 checker 上的表现。 |

- 预览里的裁剪坐标/放大倍数均记录在 `manifest.json → previews` 与 `previewsNote`；完整变体文件本身位于 `characters/`、`shop/`、`environment/`（不在 `preview/`）。
- 预览只用 ASCII 标签（Pillow 自带默认字体）以便离线环境稳定渲染；不向游戏资产 PNG 写入任何文字/字体。
- 人工查看顺序：① 看角色整体 → ② 逐角色细节 → ③④⑤ 看场景细节损失（特别注意 ⑤ 旧街公告栏/路灯）→ ⑥ 看商品图标可读性 → ⑦ 看半透明与 patch 边缘。查看 coarse 的真实 2px 颗粒请直接以 1:1 打开 `characters/*/sheet.png` 或 `environment/*.png`；预览是 2×/4×/6× 的便于对照版本。

---

## 6. 复现与自检

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
  art-source/pixel-v2/coarse/build_coarse_art.py
```

- 期望输出：`variants: 14 PNGs`、`previews: 12 PNGs`、`blocks: 1190400/1190400 uniform, nonUniform=0; cells: 248/248 non-empty`、`checks: 164/164 passed, failed=0`；退出码 0。
- 脚本只创建/覆盖 `art-source/pixel-v2/coarse/` 内：14 个变体 PNG、12 个预览 PNG、`manifest.json`、`qa-report.json`；不写其他目录（不含 `.meta`、不改 README/源码）；源 PNG 只读，运行前后哈希校验。
- 产物大小：目录约 4.2 MB（其中预览占大部分）；manifest 约 69 KB、qa-report 约 28 KB。完整 sha256 以 `manifest.json` / `qa-report.json` 为准。
- 最新运行时间见 `manifest.json → generatedAt`；本说明中的尺寸/哈希/校验数字取自该次运行，重复运行除 `generatedAt` 时间字段外内容一致。

---

## 7. 未包含项 / 风险 / 接入建议（均未实施）

**未包含（按任务/架构师约束）**
- `assets/resources/art/ui/customer_status_icons.png`（192×24 状态图标条）**未纳入**本批：lead 的清单未列；且架构师建议 HUD/中文/按钮文字保持现有分辨率，状态图标是否需要 2px 变体（24×24→12×12 会显著损失表情辨识）建议单列决策；如需要可复用本脚本方法补做（不改变本包）。
- 天气粒子、光照/雨雪层、HUD、UI 按钮/面板、任何文字/数字：**保持现状**，未粗像素化。
- 未生成 `.meta`、未把变体复制进 `assets/`、未改 `pixel-v1`/`pixel-v2` 既有文件、未写 TS/注册表/配置、未跑 H5 截图/性能/内存测试。

**风险与待确认**
1. **实际运行时观感未验证**：预览是离线 checker 图；需主代理在 1280×720 与 1280×559 的 H5 中实际以 1:1 加载对比（尤其角色头部/商品笔类图标/旧街公告栏等细节密集区域）。本包只证明规格、像素块一致性、透明处理与离线观感。
2. **边界半透明**：见 §4.2；是否接受“2px 半透明轮廓块”或要求更硬边/更粗（3px/4px）需产品/主代理确认；本包只做指定 2px 方案。
3. **场景细节损失最大**（架构师也提示可第二批）：若采用，建议保留 detailed 作为默认或高画质档，coarse 作为可切换风格；场景先按本 staging 对比后再定是否启用。
4. **商品图标**：16×16 粗像素对细长物件（笔）辨识不利；可能只对角色/场景/季节启用粗像素而保持图标 detailed，或后续重绘 16×16 专用商品图（本包未重绘）。
5. **old_street alpha**：coarse 后无全透明像素（散点 alpha0 被平均），alphaMin=1；若运行时依赖其透明像素做特殊合成/抠图（可能性低；它主要是带半透明暗角的全幅场景），需改回/保留 detailed 或单独处理；预览只读展示，不改底图。
6. **当前 staging 不可运行时直接使用**：变体在 `art-source/`，不在 `assets/resources`，没有 `.meta`；lead 评审通过后若接入，需把选定目录复制/映射进正式资源区并由 Creator 生成健康 meta（Nearest、无 mipmap、无 premultiply），registry 增加 `pixelStyle` 分支并保持回退到 detailed。整个过程可回退：不覆盖原素材即可切回。
7. **未改源码，无运行时切换实现**：`pixelStyle: "detailed" | "coarse"` 仅是架构建议；本子任务未创建/修改 registry、场景加载、角色动画或粒子代码，也未提交。

**建议下一步（供主代理）**
1. 人工查看 `preview/characters_contact_x2.png`、`preview/scenes/*_compare_x2.png`、`preview/products_compare_x6.png`、`preview/seasons_compare_x4.png`。
2. 决定粗像素范围（全部 14 项或仅角色+场景+季节；商品/状态图标保持 detailed 或单独处理）。
3. 若采纳：复制对应 `coarse/` 文件到正式资源并在 Creator/构建链生成 meta；实现 `pixelStyle` 开关与回退；在 H5 1280×720 / 1280×559 回归截图；不要覆盖 detailed 源。
