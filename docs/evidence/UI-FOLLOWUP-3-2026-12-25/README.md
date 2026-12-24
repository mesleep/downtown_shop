# UI-FOLLOWUP-3（2026-12-25）老城街区、真实门、店面建模与店外自定义 — 证据与交付说明

## 1. 用户反馈 → 架构师规格
- 用户 00:25（紧接 UI-FOLLOWUP-2）：
  1. 地图不要像一条直线，要像真实街区，有十字路口或各种交叉路口分布；
  2. 进货的地方不要只是一个按钮，要有“门”之类的传送入口，直接交互；
  3. 自己的店也要有门外东西/建模，店外边的东西也要可以自定义。
- **模型确认**：ChatGPT 页面输入栏 **6.2 Sol 极高**（见 `architect-model-confirmation.png`；`architect-request-sent.png`）。
- 已发送请求：`architect-request-0030-map.md`（含旧街截图与代码事实）。
- 架构师 00:40 回复：`architect-reply-0040.md`（完整原文；`architect-reply-0040-full.txt`；流式预览 `architect-reply-streaming.png` / `architect-reply-0040-full-preview.png`）。
  - 总体取舍：不新增第 4 个场景；把 `scene_old_street` 改为真正街区；室内保留 shop/market；真实门替代“前往…”；首版只允许移动货架和装饰；室内外共用 StoreLayout 草稿/确认/取消；户外增益首版仅吸引力/客流权重；户外不做 AI 顾客/物流。
  - 任务拆分：**TASK-012A 地图/P0 → 012B 真实门/门传送/批发柜台/P0 → 012C 外立面与内外门视觉/P0 → 012D 店外基础自定义/P0**；011B/011C/011D/012E/011E 为 P1 后续。本轮交付 012A–D P0。

## 2. 实际交付摘要
- **012A 街区**：`scene_old_street` 2048×1536（64×48×32）；5 条道路、6 个交叉口（中央十字 + 南北主街/西支路 各接北/南横街）；9 栋固定邻居 + 公告栏 + 自店/批发部地块；自店与批发部多路径可达（BFS 测试）；3 场景不变。
- **012B 真实门/柜台**：4 扇互指真实门（外门点击/E/触摸 + 室内回街门）；小胶囊门提示 + 金色门框/站位高亮，不再用屏幕边缘箭头或中央大号 `[E] 前往…`；门点击需走近（失败不瞬移）；禁用门/缺失或不安全出生点拒绝传送且保留回滚；市场“批发采购柜台”点击/E 打开既有采购 UI（逻辑不变）。
- **012C 外立面/门视觉**：新 2048×1536 底图 + 21 个 2px 粗像素 sprites（自店立面/玻璃门/招牌×3/雨棚×2/门灯×2/橱窗陈列×2/门垫、批发部完整立面、室内回街门×2、前坪装饰×6）；运行时立面/门/装饰与底图留空精准贴合；室内回街门 overlay；缺图回退。
- **012D 店外自定义**：统一 StoreLayout 增加 exterior（6 立面槽位可替换/置空 + 384×128 前坪自由模块）；16px 网格、吸附/拖动/旋转/删除/撤销、门净空/越界/重叠校验、非法红预览；实时草稿预览；取消全回滚；确认原子提交 + 自动保存；存档 **v5 / layout v2**，v4→v5 与 v1–v3→v5 迁移、分区回退诊断、状态核对；刷新继续布局一致。

## 3. H5 实机证据（Creator 3.8.8 Preview，`http://127.0.0.1:7456/`，默认 coarse）
- 脚本与原始日志：`h5/test-012-town.mjs`、`h5/test-012-ext.mjs`、`h5/test-012-touch.mjs`、`h5/lib-town.mjs`；结果 `h5/town-run.json`、`h5/ext-run.json`、`h5/touch-run.json`（三轮全部 `ok:true`、`errs:[]`）。
- 截图目录：`h5/shots/`（`Page.captureScreenshot` 裁到 canvas；Creator 预览工具栏占高：设备视口 1280×720 → canvas 1280×673；1280×559 → canvas 1280×521；均真实运行，无合成）。
- 关键实图：
  - `town-01-shop-interior-return-door.png` 店内真实回街门/门垫/小提示；
  - `town-02-street-spawn-near-shop-door.png` 老街自店立面、门、高亮、小提示“E 进入小城杂货店”；
  - `town-03-shop-entered-by-clicking-door.png` 点击门进入店内；
  - `town-04-central-crossroads.png` 中央十字路口与街区；
  - `town-05-wholesale-door-approach.png` 批发部立面/卷帘门/门前小提示；
  - `town-06-market-interior-return-door.png` 市场内回街门；`town-07-wholesale-counter-near.png` 批发柜台；`town-08-procurement-ui-opened-by-counter-click.png` 点击柜台打开采购 UI；
  - `town-09-street-returned-outside-wholesale.png` 从市场室内门点击返回老街门外；
  - `town-10-shop-front-before-editor.png`、`town-11-touch-door-entered-shop.png`（CDP 触摸事件点门进入自店）；
  - `ext-02-editor-opened.png` 店面面板；`ext-03-facade-live-preview.png` 立面实时替换；`ext-04-frontage-flower-added.png` 添加鲜花；`ext-05-frontage-bench-dragged.png` 拖动长椅；`ext-06a-invalid-door-clearance-red-preview.png` 堵门红预览；`ext-06b-invalid-door-clearance-rejected.png` 释放后拒绝；`ext-07-after-cancel-rollback.png` 取消回滚；`ext-08-editor-before-confirm.png`、`ext-09-after-confirm-saved-preview.png`；`ext-10-after-reload-continued.png` 刷新继续保持；`ext-11-compact-559-street.png`、`ext-12-compact-559-editor.png` 紧凑视口。
- 关键断言（摘自日志）：
  - 路线：new game 店内 → E 出街(spawn 704,856) → 点击自店门入店 → E 回街 → 键盘走 `(704,720)→(1024,720)` 中央十字 → `(1024,300)→(1344,300)→(1344,392)` 批发部门前 → 点击门进市场(spawn 136,416) → 走 `(550,416)→(550,345)→(660,345)` 柜台前 → 点击柜台 `shopOpen:true, modal:"purchase"` → Esc → 走回门旁 `(152,416)` → 点击门返回老街(spawn 1344,372) → 走回自店前 `(704,840)`。
  - 店面：立面无风/雨棚/门灯/左橱窗/右橱窗逐项替换；添加 `ext_pot_flower_1` 于 (16,2)；拖动 `ext_default_bench` (1,0)→(5,2)；R 旋转 90°；堵门 preview `LAYOUT_FRONTAGE_DOOR_CLEARANCE`（`instanceId:ext_pot_plant_preview`，在 TownProp 中红显）→ 释放后拒绝且草稿 4 件不变；取消后 snapshot 恢复 12 件默认、暂停解除；确认后 `saved/SAVE_OK`、`diag:[]`，刷新继续 `same:true`、位置仍在老街、`saved/SAVE_OK`、`diag:[]`。
  - 1280×559 设备视口：`viewport 1280×521`，面板 `{x:898,y:8,w:372,h:439}` 完整显示，所有按钮可用。
  - 触摸：`touchStart→touchEnd` 在自店门 client(640,294) → `scene_shop`(spawn 480,128)、`errCount:0`。

## 4. 自动化与检查
- 美术：`art-source/pixel-v3-town/`（`README.md`、`manifest.json`、`qa-report.json`、`build_town_art.py` 及模块、`preview/`、`backup/` 旧 2048×1024 底图）；runtime 副本 `assets/resources/art/coarse/environment/scene_old_street.png`（2048×1536 sha `0443acb1…`）+ `assets/resources/art/coarse/town/` 21 张 PNG（Creator 生成 meta）；QA **152/152**、0 失败、840,576 个 2×2 块一致。相对初版仅 `shop_base.png` 按最终槽位重排空工位（其余 20 张字节不变），随后按最终几何重新生成底图 v2。
- 单元/集成：**105 文件 / 706 项全过**；`tsc -p tsconfig.core.json --noEmit` 0；`validate:content` 3/3；Event Studio 56/56（未改 tools，回归保留）。
- 测试日志：`vitest-final.log`、`typecheck-core-final.log`、`validate-content-final.log`（提交在仓库外 `/tmp` 的命令输出同步存此目录）。
- 文档：[TASK-012A-TOWN](../../tasks/TASK-012A-TOWN.md)、[TASK-012B](../../tasks/TASK-012B.md)、[TASK-012C](../../tasks/TASK-012C.md)、[TASK-012D](../../tasks/TASK-012D.md)、[DATA_SCHEMA](../../DATA_SCHEMA.md) 末节（v5/布局 v2/迁移/限制）、`README.md` 顶部交付块；初始化清单 `tests/fixtures/initialization-manifest.json` 已同步 `DATA_SCHEMA.md` 新哈希。

## 5. 限制 / 未做（如实）
- 本轮只做 012A–D P0；**011B 室内装修 UI、011C 动态导航/可达性/顾客绕行、011D 室内区域增益、011E 室内模块化美术、012E 外设吸引力/客流增益均 P1 pending**。外设暂为纯外观，`exteriorEffect` 仅建议文案，不进入经济/顾客乘区。
- 面板未做多选/框选/自由缩放/配色材质；仅槽位替换+前坪模块布置；前坪支持四向旋转、拖动、删除、撤销；触摸拖拽未单独 H5 录制（CDP 鼠标拖动已验证，门触摸已验证；同一 TOUCH 链）。
- 旧真实 v4 存档：locations 配置变化导致 `configFingerprint` 变为 `fnv1a64:02f77c8c5dc976d6`；既有安全策略拒绝指纹不符的旧档（H5 旧 profile 实测提示指纹不兼容）；v4→v5 迁移/回退在 Node 夹具测试覆盖，未在 H5 真机导入旧 v4；未放宽/绕过指纹。
- 地块立面/门/装饰贴合为运行时叠加；角色站到高招牌/雨棚后不会按高 y 避让（TownUpper 固定后画；门/立面/前坪装饰与角色排序符合预期；011E 前景遮挡层仍 P1）。
- 无微信小游戏真机/性能验证；H5 为 Creator 3.8.8 桌面预览。
- push 仍失败（无 GitHub 凭据，不绕过）；仅本地提交。
