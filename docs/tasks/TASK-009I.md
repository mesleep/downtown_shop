# TASK-009I 粗像素美术变体（P1；默认启用 + detailed 可回退；H5 已验证；IMPLEMENTED_PENDING_REVIEW）

- **日期**：2026-12-24 21:43–22:47。**状态**：代码/素材/H5/自动化完成，待用户统一验收；本地已提交；**未 push**（无 GitHub 凭据）。
- **来源**：用户 21:32 反馈“美术的像素太精细了，像素点大一点”；Codex 架构师 21:46 TASK-009I 规格：不做 24×36 改契约，采用可回退 2px 粗像素变体；原素材不覆盖，独立目录，通过 registry 选 `pixelStyle: detailed | coarse`；先做角色/商品/状态图标，场景可第二批；HUD/中文/按钮/粒子/光照保持原分辨率。规格全文见 `docs/evidence/UI-FOLLOWUP-2026-12-24/architect-reply-2026-12-24.md`。
- **实际范围**：本批共 **14 张世界美术**全部粗化：6 角色 sheet、products 商品图集、4 季节 patch、3 场景底图；状态图标（24×24）**保持 detailed**（架构师答复：切到12×12会损失辨识）；HUD/UI icons/portraits/中文文字/天气粒子/光照不粗化（粒子与光照仍细像素，如后续要求可单独排期）。

## 1. 素材生产（subagent `pixel-artist`；staging 归档）

- `art-source/pixel-v2/coarse/`（30 文件，约 4.2MB）：14 变体 PNG + `build_coarse_art.py`（可重跑，约1.2s）+ `manifest.json`（每资产 source/variant 路径、尺寸、sha256、pixelBlock=2）+ `qa-report.json`（164 项全通过）+ `README.md` + 12 预览。
- 方法：预乘 alpha → 每资产独立 2×2 BOX/area 平均（按原始像素块降半分辨率）→ 反预乘/舍入 → Nearest 2× 还原；不整体缩放最终画面；原素材逐字节未改（源 sha256 14/14 一致）。1,190,400 个 2×2 块全部一致；248/248 格非空；checker/预览确认无黑边/白边；角色/商品/季节 patch 保留 2px 半透明粗边（轮廓略软），场景 shop/market 全不透明、old_street 保留 alpha。
- 预览：`characters-detailed-vs-coarse-x2.png`、`scene-shop-detailed-vs-coarse-x2.png`、`scene-old-street-detailed-vs-coarse-x2.png`（证据目录）；全部 staging 预览在 `art-source/pixel-v2/coarse/preview/`。

## 2. 运行时接入（可回退）

- 复制 14 张变体到 `assets/resources/art/coarse/`（镜像路径：`characters/<key>/sheet.png`、`shop/products.png`、`environment/scene_*.png`、`environment/seasons/season_*_patch.png`），Creator 3.8.8 导入生成 14 个 `.meta`（importer=image，非 `*`）；原 `assets/resources/art/...` 详细素材保持不动。
- 新增纯模块 `presentation/art/PixelStyleRegistry.ts`：`PixelArtStyle = "detailed"|"coarse"`；`DEFAULT_PIXEL_ART_STYLE="coarse"`；`resolvePixelArtStyle(search)`（默认 coarse；`?pixelStyle=detailed` 可回退；非法/缺省回退默认）；`toCoarseArtPath`/`resolveArtPathForStyle`/`resolveSeasonPatchPath`。
- `PixelArtLibrary`：`ensureLoaded(style = DEFAULT_PIXEL_ART_STYLE)`；按风格加载对应路径集合（世界美术 detailed→coarse；UI/icons/portraits/状态图标保持原路径）；`getScene`/`getCharacterSheet`/`getCharacterSheetLayout`/`getCharacterCell`/`getProductIcon` 均走 `worldPath()`；商品缓存键含 style 防串缓存；角色/商品切片尺寸仍是 48×72 / 32×32，画布尺寸不变，锚点/格/脚底逻辑保持。
- `EnvironmentVisualView`：季节 patch 通过 `resolveArtPathForStyle(detailedPath, this.pixelStyle)` 读取（coarse 走 `art/coarse/environment/seasons/season_*_patch`）；`pixelStyle = PixelArtLibrary.getCurrent()?.style ?? default`；缺失仍走 Graphics 回退；粒子路径不动。
- `GameBootstrap`：`PixelArtLibrary.ensureLoaded(resolvePixelArtStyle(window.location.search))`，H5 默认 coarse，`?pixelStyle=detailed` 对照；加载失败仍灰盒回退。
- 未改 `ShopUiController`/经营/存档/逻辑坐标/碰撞；存档不为 pixelStyle 增加字段（纯表现选择，可随时切换）。

## 3. 验证

- 自动化：**94 文件 / 588 项全过**；`typecheck:core` 0；`validate:content` 3/3。新增 `tests/unit/art/PixelStyleRegistry.test.ts`（路径/查询解析）与 `tests/integration/art/Task009ICoarseAssets.test.ts`（14 对尺寸/2×2 块一致性/半透明/原图不同/runtime=staging 哈希/14 meta/默认风格/回退接线/原素材保留）；更新 `Task009FArtWiring`（style-aware 图集路径/ensureLoaded 签名）与 `EnvironmentWiring`（季节 patch 风格路径）。
- H5 实机：`style-state.json` + `style-h5-log.txt`：`http://127.0.0.1:7456/` 继续游戏后 `b.customerWorldView.art.style === "coarse"`；`?pixelStyle=detailed` 重载后 `style === "detailed"`；两者同一存档（春1日18:23/18:26，资金¥986.90、库存35；顾客 4 人）；`Runtime.exceptionThrown`=0。
- 截图：`h5-coarse-customers-1280x720.png` vs `h5-detailed-fallback-customers-1280x720.png`（同存档近似时间；coarse 木纹/货架/角色块明显更粗、细节合并；detailed 更细腻）；粗像素下顾客头顶图标/状态文字移除仍正常。`coarse-h5-checkout-log.txt` 为在默认 coarse 构建下的真实采购→回店→员工收银→收款反馈 H5 记录（与 TASK-009H 同一最终构建；该轮采集使用默认 root URL coarse；compact 截图轮为 detailed 回退风格，仅验证 HUD 布局）。
- 原详细素材/商品图集/角色格测试仍全部通过（ProductIconAtlas/CharacterAnimationSheets 等未改）。

## 4. 风险/边界

- 粗化本质是降采样：角色五官/配饰、细长商品（笔）辨识度下降；若个别图标需保 detailed，可在 registry 按资产 key 白名单细化（当前全部世界美术统一 coarse）。
- 2px 半透明粗边为方法固有；预览未发现黑/白边；真实 H5 粗像素截图观感已检查（1280×720）；未做微信真机性能/观感验证。
- 场景底图已在第一批一并粗化（架构师原建议可第二批）；如觉得场景过硬/过糊，可通过 `?pixelStyle=detailed` 立即回退，或将场景从 coarse 集合排除再发版。
- 状态图标不粗化（24×24）。天气粒子/光照/UI 不粗化。
