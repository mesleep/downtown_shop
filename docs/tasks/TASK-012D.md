# TASK-012D 店外基础自定义、外立面槽位与门前前坪（存档 v5 / layout v2）

- 状态：**IMPLEMENTED_PENDING_REVIEW**（领域/存档/UI/H5 实机完成；待用户验收）
- 日期：2026-12-25；优先级 P0；依赖：[TASK-011A](TASK-011A.md)、[TASK-012C](TASK-012C.md)

## 背景与目标
用户要求店外的东西也可以自定义。本任务在统一 StoreLayout 框架下加入 **exterior** 区域：自店 6 个固定立面槽位可替换/置空，门前前坪 384×128（16px 网格 24×8）可自由摆放/拖动/旋转/移除 6 类外部装饰；草稿实时预览、非法堵门/越界/重叠拒绝并红显；确认原子提交并保存；取消全回滚；存档升 v5。

## 数据与几何（与美术/core 完全一致）
- 存档：`GAME_SAVE_SCHEMA_VERSION = 5`；`StoreLayoutSnapshot schemaVersion = 2`，实例字段 `id,catalogId,kind,area,spaceId,slotId,gridX,gridY,rotation(0|90|180|270),level`。`area:"exterior"` 时 `spaceId ∈ {shop_facade, shop_frontage}`。
- 自店外立面 rect `(544,896,320,192)`，门锚点 `(704,880)`。
- facade 槽位（world x,y,w,h）：
  | slot | rect | 可选 | 默认 |
  |---|---|---|---|
  | signboard 招牌 | (640,1024,128,32) | ext_sign_warm / ext_sign_lightbox / ext_sign_cloth | ext_sign_warm |
  | awning 雨棚 | (624,936,160,64) | ext_awning_red / ext_awning_cream | ext_awning_red |
  | doorlamp 门灯 | (648,936,32,32) | ext_lamp_lantern / ext_lamp_sconce | ext_lamp_lantern |
  | window_left 左橱窗 | (560,936,64,64) | ext_window_goods / ext_window_flowers | ext_window_goods |
  | window_right 右橱窗 | (784,936,64,64) | 同上 | ext_window_goods |
  | door_mat 门垫 | (680,880,48,16) | ext_door_mat（可空） | ext_door_mat |
- 前坪 rect `(512,768,384,128)`，origin (512,768)，每格 16px（24×8）；门净空 **x656..752, y768..896** 禁止任何前坪模块占用；默认 3 件：`ext_default_plant`(ext_pot_plant,1,3)、`ext_default_bench`(ext_bench,1,0)、`ext_default_bike`(ext_bike,20,2)。
- 前坪目录：`ext_pot_plant`/`ext_pot_flower` 2×3 格、`ext_bench` 4×2、`ext_bike` 4×3、`ext_menu_board` 2×3、`ext_drink_barrel` 2×3；允许四向旋转（90/270 交换占格）；不可越界、重叠、侵入净空/门锚点；facade 实例不可移动/旋转。
- 默认总实例 12（3 室内货架 + 6 外立面槽位 + 3 前坪）；旧 v4 layout v1 仅含 3 室内，迁移补齐 area/spaceId/slotId 并追加默认 exterior；v1/v2/v3→v5 链迁移。
- 分区回退/诊断：v4 layout→保留 interior + 默认 exterior + `LAYOUT_MIGRATED_DEFAULT_APPLIED`；v5 缺/非法 exterior→仅默认 exterior + `LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED`/`LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED`；interior 缺失/非法→整套默认 + 诊断；`getStoreLayoutDiagnostics()`/`SaveSlotStore.layoutDiagnostics` 贯通。
- 约定：ext 实例全空视为缺 exterior 回退默认；严格 commit 拒绝 `LAYOUT_MISSING_EXTERIOR`（至少保留一个 facade/frontage 实例；frontage 可清空、facade 单槽可空）。
- 配置指纹因 locations/exits→doors 变化为 `fnv1a64:02f77c8c5dc976d6`；v02-alpha-save 夹具同步为 v5/新指纹；**真实旧 v4 存档若来自旧 locations 配置仍按既有规则拒绝**（未放宽/绕过）。

## 服务/API（`StoreLayoutService`）
- 草稿不变：`startDraft/getDraft/isDraftDirty/commitDraft/cancelDraft/undoDraftOperation`；新增 `setFacadeSlot(slotId,catalogId|null)`、`addFrontageModule(catalogId,gx,gy,rotation=0)`；既有 `addDraftModule/moveDraftModule/rotateDraftModule/deleteDraftModule` 统一适用 exterior（facade move/rotate → `LAYOUT_FACADE_SLOT_IMMOVABLE`）。
- 预览：`previewDraftOperation/previewAddFrontageModule/previewMoveDraftModule/previewRotateDraftModule/previewSetFacadeSlot/clearDraftPreview/getDraftPreview/hasDraftPreview`；`getRenderableSnapshot()`=preview/草稿/已提交规范化快照；`getRenderableIssues()` 带 `instanceId` 供红显；`exportPreviewSnapshot()` 别名。
- 只读：`getExteriorDraftView()/getExteriorCatalog()/getFrontageCatalog()/getFacadeSlotDefinitions()/getDefinition()/validateFrontagePlacement/validateFacadeSelection`。
- UI 实际只用上述公开 API；渲染层只读 `getRenderableSnapshot()/getRenderableIssues()` 与 `exportSnapshot()`，不写服务状态。

## UI（root，[ExteriorEditorView.ts](../../assets/scripts/presentation/tools/ExteriorEditorView.ts)）
- HUD 顶部新增“店面”按钮（存档左侧；`HudShopExteriorToggle`）；打开面板时自动暂停（独立 `store-exterior-editor` 令牌）、隐藏虚拟摇杆/交互键、禁止手动/自动存档叠加；关闭恢复。
- 面板（右侧 372px，1280×673 与 1280×521 可见尺寸均完整显示）：6 个立面槽位 ◀ ▶ 循环候选（含“不摆放”）；6 个前坪装饰调色板；点击前坪空地添加（16px 吸附）、拖动已有装饰移动、R 旋转、Del/移除删除、撤销；底部确认摆放/取消。
- 实时预览：`TownPresentationView` 每帧读 `getRenderableSnapshot()`（含草稿/拖拽预览）重绘立面与装饰；`getRenderableIssues()` 中带 `instanceId` 的非法预览模块在场景中以**红色半透明覆盖+红描边+X**显示。
- 非法（堵门净空/越界/重叠/占已放位置）操作不改变草稿，面板红字提示具体原因；取消清草稿并恢复正式布局；确认 `commitDraft()` 原子提交 → 释放暂停 → `autoSaveIfSafe(true)` 写 v5。

## H5 实机（`h5/ext-run.json`，errs=[]）
1. 新游戏→E 出店→走到自店前→HUD「店面」：`ext-02-editor-opened.png`（面板；虚拟控件已收起）。
2. 立面实时替换：sign→lightbox、awning→cream、lamp→sconce、window_left→flowers：`ext-03-facade-live-preview.png`。
3. 点位添加鲜花（`ext_pot_flower` gx16,gy2）：`ext-04-frontage-flower-added.png`。
4. 鼠标拖动默认长椅 (560,784)→(624,816)，落点 gx5,gy2：`ext-05-frontage-bench-dragged.png`；R 旋转 90 成功。
5. 在门净空 (730,860) 按住/释放：按住时 preview 模块 ext_pot_plant_preview 出现在净空内并由红色描边/叉覆盖提示，面板 issues 含 `LAYOUT_FRONTAGE_DOOR_CLEARANCE`；释放后拒绝，草稿模块数不变，提示“侵入门前净空…禁止堵门”：`ext-06a-invalid-door-clearance-red-preview.png`、`ext-06b-invalid-door-clearance-rejected.png`。
6. 取消：`ext-07-after-cancel-rollback.png` 与 `cancel-rollback` 步骤确认 snapshot 恢复默认（招牌 warm、雨棚 red、无新增花盆、长椅回 gx1,gy0）、暂停解除。
7. 重新修改并「确认摆放」：snapshot 含 lightbox/cream/flowers/flower(gx16,gy2)/bench(gx5,gy2)；`getLastSaveDiagnostic()` = `saved/SAVE_OK`、`restartAutoSave` 不报错；`ext-08/09`。
8. 刷新页面→继续游戏：位置/平面仍在老街；`exportSnapshot` 与提交前逐项一致（`reload-continue-persisted.same=true`）；`ext-10-after-reload-continued.png`；layout 诊断 `[]`。
9. 1280×559 设备视口（Creator 预览实际可见 1280×521）：继续后老街与店面面板均完整可用，`panelRect={x:898,y:8,w:372,h:439}`：`ext-11-compact-559-street.png`、`ext-12-compact-559-editor.png`。

## 自动化
- `tests/unit/layout/{StoreLayout,StoreLayoutDefaults,StoreLayoutService}.test.ts`（45）；`tests/integration/save/StoreLayoutSaveV5.test.ts`（17，替换旧 V4 测试）；`V02AlphaSaveFixture`、validator/SaveSlotStore/天气/事件迁移更新；`tests/unit/art/TownExteriorLayout.test.ts`（6）与 `WorldDepthOrder.test.ts`（+1）。
- 全量测试结果见 [证据 README](../evidence/UI-FOLLOWUP-3-2026-12-25/README.md)（105 文件 / 706 项）。

## 已知边界 / 未做
- **011B 室内装修 UI、011C 动态导航/可达性/顾客绕行、011D 室内区域增益、011E 干净模块化室内美术仍为 P1 pending**；本轮只做 012A–D P0，不把外部自定义冒充室内全定制。
- **012E（外部吸引力/客流增益）P1 未做**：外部装饰与外立面暂为纯外观；`TownFrontageCatalogDef/TOWN_FACADE_SLOTS` 中保留了建议性 `exteriorEffect` 说明，但**未接入经济/顾客/耐心乘区**，无新玩法数值改动。
- 面板只支持单个已选装饰 R 旋转、Del 删除；未做多选/框选/缩放/吸附旋转手柄（非 P0）；触屏拖动/点击与 CDP 鼠标拖动走同一 TOUCH 事件链，H5 验证了点击放置与鼠标拖动；CDP 真触摸仅专项验证了门点击（`touch-run.json`），未单独录制触摸拖拽。
- 未实现自定义配色/材质/自由缩放，只做槽位选择+前坪模块布置。
