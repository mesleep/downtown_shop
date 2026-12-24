# TASK-011E 室内模块化美术（无货架干净底图 + 9 个可移动模块精灵）

- 状态：**IMPLEMENTED_PENDING_REVIEW**（美术/QA/接入/H5 完成；等待用户验收；未 push）
- 日期：2026-12-25；优先级 P1；依赖/配套：011B/011D。
- 来源：架构师 00:40 规格（011E）；由 `art-agent` 产出，Lead 复核并验收（发现并修复“货架提取采样坐标错位，初始输出只有地板”的回归后重出）。

## 交付
- **干净底图** `assets/resources/art/coarse/environment/scene_shop_clean.png`：960×704 RGBA 不透明，88,894 B，sha256 `e7a654d829cf29d8…`；从 `art-source/pixel-v1` 确定性重放无货架场景（seed 706），按三个烘焙货架 removalRect（各 238×76 / 238×76 / 168×76）填补干净木地板；原 `assets/resources/art/coarse/environment/scene_shop.png` **未改**（sha `f5431c2f…`）；细节版 `art/environment/scene_shop.png` 未改。
- **模块精灵** `assets/resources/art/coarse/shop_modules/`（Creator 导入生成 10 个 .meta：目录 + 9 PNG）：
  - 货架（保留原烘焙货架像素 + 圆角 alpha + 2 行暖色接触阴影）：`shelf_snacks.png` 208×64、`shelf_daily.png` 224×64、`shelf_stationery.png` 160×64；
  - 装饰：`deco_plant.png` 32×32、`deco_warm_lamp.png` 16×16、`deco_flower_stand.png` 32×32、`deco_signboard.png` 64×16、`deco_rug.png` 64×48、`deco_drink_display.png` 32×48；
  - 全部 RGBA、直通 alpha（alpha=0 时 RGB=0）、2×2 粗像素块一致、按 16px 网格对齐；默认位置与底图/旧烘焙场景重合，屏幕默认画面与旧版一致。
- **可复现管线** `art-source/interior-modular/`：`build_interior_assets.py`（纯本地 Pillow+numpy，无网络/无外部素材/无随机/无时钟，输入只读）、`manifest.json`、`qa-report.json`（**184/184 checks passed，0 failed**；两次运行 19 个非 meta 输出逐字节一致）、`README.md`；`preview/` 7 张：`contact-sheet.png`、`clean-base.png`、`clean-base-comparison.png`、`default-layout-composite.png`、`sample-decorated-shop.png`、`deco-on-floor-4x.png`。

## 渲染接入
- `PixelArtLibrary`：新增 9 个模块 key、`PIXEL_ART_SHOP_MODULE_PATH_PREFIX`、`PIXEL_ART_SHOP_CLEAN_BASE_PATH`，统一随其它像素资源预加载；缺图保留 Pixel/Graphics fallback 路径。
- `ShopInteriorArtLayout`（纯映射）+ `TownPresentationView`：`scene_shop` 内 `TownBase_ShopInteriorBase` 覆盖干净底图；`floor` 层地毯、`prop` 层装饰/货架按世界 y 排序；货架名牌随实例 rect 动态定位；被替换的旧烘焙货架不再出现；室内门 overlay 保留。`WorldView` 的静态 shelf 标签跳过，由 `TownPresentationView` 统一绘制。
- 证据：`docs/evidence/UI-FOLLOWUP-5-2026-12-25-modular/h5/shots/` 中 01/03/04/06/07/09/15/16 可见干净底图、3 个货架模块、装饰精灵与移动后的位置；默认无装修时 `07` 与旧场景构图一致且无残留旧货架重影。

## 验证与限制
- 自动化：`StoreLayoutDefaults`/`StoreLayout`/`StoreLayoutEffects*`/`StoreAccessibility` 等 **114 文件 / 809 项全绿**；`tsc core` 0；H5 **43/43**、`h5Errors=[]`。
- 限制：货架精灵为“原烘焙像素+透明遮罩/接触阴影”的三角形/地板背景提取；移动货架后原位置由干净底图补洞，补洞木纹与周围地板有轻微接缝/色块（美术 QA 比率 0.74~1.48，默认位置被货架遮住不可见）；未生成独立 2×2 像素块的高分辨率细节版，既有 `?pixelStyle=detailed` 仍为旧美术。
- 不涉及配置文件/存档 schema 变动；`.meta` 由 Creator 3.8.8 实际生成并随资源提交。
