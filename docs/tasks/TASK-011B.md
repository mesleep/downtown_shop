# TASK-011B 店内装修模式（统一编辑器 · 店内）

- 状态：**IMPLEMENTED_PENDING_REVIEW**（代码/自动化/H5 实机完成；等待用户验收；未 push）
- 日期：2026-12-25；优先级 P1（按架构师 00:40 回复的下一批）；依赖：[TASK-011A](TASK-011A.md)、[TASK-012D](TASK-012D.md)
- 规格：[架构师回复 0040](../../evidence/UI-FOLLOWUP-3-2026-12-25/architect-reply-0040.md)（011B/011C/011D/012E/011E 拆分）；复用 012D 统一草稿/确认/取消。

## 目标
在既有 `StoreLayoutService` 草稿/校验/提交语义上，完成可玩的**店内模块化装修**：货架可拖/可旋转不可删；6 类室内装饰可添加/拖动/旋转/删除/撤销；非法落点红框保留且不可确认；确认原子提交并刷新经营/碰撞/交互/渲染。

## 实现
- **领域/服务**（`StoreLayoutService.ts` 增量 API）：`getInteriorCatalog/getInteriorDecorations/getInteriorDraftView/validateInteriorPlacement/addInteriorModule/previewAddInteriorModule/getInteriorEffectSummary`；`commitDraft()` 在几何提交后跑 `validateStoreLayoutAccessibility`，失败返回 `{ok:false,snapshot:null,issues}` 且 committed/draft 均不变；`getInteriorDraftView` 返回固定区+模块 rect/交互点/目录/装饰、`issues`、`accessibility`、`effects`。
- **统一编辑器**（`ExteriorEditorView.ts`，保留类名与外部节点名）：标题行新增 `EditorTabInterior`（店内）/ `EditorTabExterior`（店面），共用同一草稿与确认/取消；HUD「店面」打开默认店面 tab，点「店内」进入室内。
  - 室内面板：`InteriorEffectsTitle/Line1..3`、`InteriorPalette_<catalogId>`（绿植/暖灯/花架/招牌/地毯/饮料陈列）、`InteriorRotate/InteriorRemove/InteriorUndo`、`InteriorNotice`、`InteriorAccessibility`、`InteriorHint`、`InteriorConfirm/InteriorCancel`。
  - 真实鼠标/触摸：点已有模块选中并拖动移动；已选调色板点空地按中心吸附添加；R 旋转；Del 删除（货架拒绝删除并 `ui.blocked`）；撤销；越界/重叠/压固定区/非法的落点保留红框预览（`TownProp_<id>_preview` 红描边+红覆盖），`InteriorConfirm` 被阻止并提示“无法确认：当前红框位置非法…”；**撤销优先取消红框预览**并保留此前合法草稿。
  - 取消：清理预览 + `cancelDraft()`，恢复已提交布局；确认：`commitDraft()` → 回调 `closeShopExteriorEditor(true, mode)`。
- **应用/运行**（`GameRuntime/GameBootstrap`）：`reconcileStoreLayoutAfterCommit()` 重建有效区域+动态顾客路线、更新 `navigation.setRegionOverride`、`customerSimulation.updateRoute`、玩家被新模块占位时按 `(480,150),(480,128),(480,104),(480,64)` 找可行点回退；`closeShopExteriorEditor` 提交成功后重建顾客世界视图（刷新路径点缓存）、`snapToCurrentLocation`、释放暂停、`syncTownPresentation`、提示“店内装修已保存。”并自动保存（H5 `SAVE_OK`）。
- **渲染**（`ShopInteriorArtLayout.ts`/`TownPresentationView.ts`/`WorldView.ts`/`PixelArtLibrary.ts`）：读取已提交快照 + 可见预览；`TownBase_ShopInteriorBase` 干净底图覆盖旧烘焙三货架；每个室内模块按 `TownProp_<id>` 世界 y 排序；地毯落 `floor` 层；货架名牌动态跟随 `TownLabel_<id>_label`；`WorldView` 不再为 `scene_shop` 的 shelf 画静态标签；墙体不画“南侧左/右墙”标签。
- **美术**：见 [TASK-011E](TASK-011E.md)；`scene_shop_clean.png` 960×704 + 9 个模块 RGBA。

## 验证
- 单元/集成：`tests/unit/layout/StoreLayoutService.test.ts`（12）、`StoreLayout.test.ts`（21）、`StoreAccessibility.test.ts`（26）、`DynamicCustomerRoute.test.ts`（23）、`StoreLayoutEffects*.test.ts` 等；全量 **114 文件 / 809 项通过**；`tsc -p tsconfig.core.json --noEmit` 0。
- H5（`docs/evidence/UI-FOLLOWUP-5-2026-12-25-modular/h5/test-011-modular.mjs`，**43/43 检查、`h5Errors=[]`、12 步、19 张实图**）：真实点击 HUD/调色板/世界 + CDP 拖动；3 装饰添加后面板实时来源、非法压收银台红框与确认拦截、撤销不误删合法装饰、拖动零食货架、确认后 `effectivePrice=158`/交互点/动态路线/渲染更新、刷新继续布局一致且无墙标签、取消回滚。见 [证据 README](../../evidence/UI-FOLLOWUP-5-2026-12-25-modular/README.md)。

## 限制/未做
- 店内模式与店外模式共用编辑器，但**店内模块仅店内场景可见、前坪/立面仅老街场景可见**：请分别在杂货店/老街打开对应 tab 编辑（H5 按此实测）；在错误场景切换 tab 不报错但鼠标落点会映射到不可见坐标。
- 仅支持拖动移动/四向旋转/添加/删除/撤销；不支持撤销重做栈分支、多选、复制粘贴、键盘方向微调。
- 预览红框/确认门禁由 H5 覆盖几何非法；可达性失败（堵入口/掐断通道等）由 26 项单元测试覆盖，H5 未逐项真实点击验证。
- 未做微信真机/触屏功耗、多人协同、装修历史/方案保存；自动保存沿用既有 60 分钟/安全门禁与提交后强制安全保存，不新增手动装修槽。
