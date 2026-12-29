## Why

024 已有格坐标和草稿，但不能只凭家具贴图判断一格能否摆、谁能绕过、哪个收银位仍能服务。希望玩家能按行列精准摆店、看见失败原因，并在真实顾客购物中验证空间与容量的取舍。

## What Changes

- 把既有室内、前坪和墙面坐标约束统一为可查询的空间定义、占用与服务面。增加冲突格、吸附、可达性反馈和事务式确认。
- 让货架规格决定有效容量、占地与品类限制。以一个可解锁的室内区域演示扩建。保留旧货架和旧库存。
- 在玩家自店范围复用同一几何与校验器。为原创素材预留注册、预览和精确布景契约。

## Capabilities

### New Capabilities
- `shop-grid-layout`: 可验证的跨空间摆放、服务与经营一致性。

### Modified Capabilities
无已初始化的 OpenSpec 基线，接入时复核。

## Impact

涉及布局配置、编辑视图、导航、顾客路线、库存和存档验证。默认布局、新旧档兼容、收银和事件为回归门槛。不得改造整体老街、改人物动作、引入第二套模拟、付费工具、完整地图编辑器或无关经济改动。本轮仅设计，所有新数值为 TUNING。


## Implementation Result (2026-12-29)

- Status: **NEEDS_REVIEW** — implementation and local H5 verification done on independent branch `feature/task-025-shop-grid-layout` (base `3816804c`), not merged/pushed to main.
- Delivered within scope: shared `GridSpace`; layout definition v3 + shelf spec variants; layout snapshot v3 (`unlockedRegions`); `north_bay` paid unlock (¥120 TUNING) with legacy grant; grid/row-column/valid-invalid-cell preview in the existing editor; player/waiting/shelf reachability precheck; same-layout shelf capacity/category derivation for the economy/restock/save chain; einvoice `layout` ledger transaction; v2→v3 migration and v3→v4/v5/v6-containing save compatibility; H5 verification at `http://127.0.0.1:18026/town-shop-025/`.
- Still out of scope (unchanged): whole-town grid, arbitrary cell-size UI, free wall building, new NPC behavior, character art redraw, WeChat device verification, real payments. All new numeric values are TUNING pending user acceptance.
- Evidence: `docs/tasks/TASK-025.md` “实施后追记” and `docs/evidence/TASK-025/README.md`; stabilization result 125 test files / 895 tests, typecheck 0, content 3/3, event-studio 56/56; local Chrome H5 19/19 desktop, 19/19 touch, 9/9 street. Videos are local only.
