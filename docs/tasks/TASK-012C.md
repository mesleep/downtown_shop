# TASK-012C 自店与批发部外立面、室内外门视觉统一

- 状态：**IMPLEMENTED_PENDING_REVIEW**（美术/渲染/H5 实机完成；待用户验收）
- 日期：2026-12-25；优先级 P0；依赖：[TASK-012A](TASK-012A-TOWN.md)、[TASK-012B](TASK-012B.md)

## 背景与目标
用户反馈：“自己的店也要有门外东西，或者建模，店外边的东西还要可以自定义。” 本任务把自店和批发部从“烘焙在底图里的平面建筑”升级为运行时真实外立面：底图保留地面/道路/邻居/留空地块；运行时叠加自店/批发部立面、门、招牌、雨棚、灯、橱窗、门垫与门前前坪装饰；室内加回街门视觉。

## 美术交付（pixel-artist，`art-source/pixel-v3-town/`）
- 新底图 `assets/resources/art/coarse/environment/scene_old_street.png` **2048×1536**（2px 粗像素、全不透明）：最终道路/6 路口斑马线/9 栋固定邻居/公告栏/树灯花坛；**自店地块(544,448,320,192)、批发部(1184,896,384,224)留空**；自店前坪(512,640,384,128)干净铺地。
- 21 个运行时 sprites（`assets/resources/art/coarse/town/*.png`，均由 Creator 生成 meta）：`shop_base/shop_door/wholesale_storefront/door_return_shop/door_return_market` + 3 招牌 + 2 雨棚 + 2 门灯 + 2 橱窗 + 门垫 + 6 前坪装饰（盆栽绿植/鲜花、长椅、自行车、菜单牌、饮料桶）。均为透明 RGBA、二值 alpha、无黑/白边。
- `shop_base` 空白工位（招牌框/橱窗井/门洞）与 `TownArtLayout` 的槽位精确对齐；`shop_sign_warm` 等带手绘像素字“小城杂货/小城杂货店/小城批发部”；旧 2048×1024 老街底图备份在 `art-source/pixel-v3-town/backup/`。
- QA：`art-source/pixel-v3-town/qa-report.json` **152/152** checks、0 失败；840,576 个 2×2 块全一致；预览 `preview/{base_map_overview_1024x768,shop_composite_red,shop_composite_green,wholesale_composite,deco_contact_sheet,...}.png`。

## 渲染交付（root）
- `assets/scripts/presentation/world/TownArtLayout.ts`（纯常量/几何/默认值）与 `TownPresentationView.ts`（挂在 `WorldView.root`）：
  - **老街**：`TownBase_*` 背景层（自店立面/橱窗/门垫/批发部整立面）；`TownProp_*` 前坪装饰按 y 与角色互遮挡（`WorldDepthOrder` 作为 character 层）；`TownUpper_*` 后画层（自店门、招牌、雨棚、门灯、门高亮/小提示）。
  - **杂货店/市场室内**：`door_return_shop`/`door_return_market` 贴在真实出口位置，替代旧“门+箭头文字”。
  - 缺图时全套程序化 Graphics/Label 回退，不阻塞游戏逻辑。
  - `WorldView.createLabels`：门派生 exit 不再生成屏幕边缘“→目的地”；自店/批发部建筑障碍不再生成悬空建筑名标签（由门脸招牌/门提示表达）；公告栏只保留障碍上的“老街公告栏”一块标签（修复最初同屏两块重复）。
- `PixelArtLibrary` 新增 `PIXEL_ART_TOWN_KEYS`/`getTownSprite(key)`；`WorldDepthOrder` 新增 `TownBase_/TownProp_/TownUpper_` 分类（更新单测）。
- 代码/配置未改变室内所售/经济/顾客模拟；店铺外观与外部装饰不在事件/经济状态内（012D 布局除外）。

## H5 实机证据（`docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/`）
- `shots/town-02-street-spawn-near-shop-door.png`：自店外立面与底图留空精准贴合；门框/玻璃门/招牌/雨棚/暖灯/橱窗/门垫/前坪盆栽长椅自行车清晰。
- `shots/town-04-central-crossroads.png`：中央十字路口+周边供销社/理发店/居民楼/批发部。
- `shots/town-05-wholesale-door-approach.png`：批发部砖墙/卷帘门/货箱/价目板/批发部招牌与底图贴合，门前高亮+小提示。
- `shots/town-01-shop-interior-return-door.png`、`town-06-market-interior-return-door.png`：室内回街门视觉统一。
- 运行时无报错（`town-run.json` errs=[]）。

## 已知边界 / 未做
- 室内原烘焙货架/收银台/陈列尚未拆成 011E 可移动模块美术（011C/011D/011E 仍 P1 pending）。
- 批发部外立面是完整烘焙 sprite（012D 自定义槽位仅自店外立面与前坪；批发部不参与外部自定义）。
- 像素招牌中文采用手绘 11×11 像素字，字体风格明显但不是标准可读字体；如验收要求更清晰招牌可替换。
- 门前灯/雨棚仅自店可替换；批发部无自定义槽位。
