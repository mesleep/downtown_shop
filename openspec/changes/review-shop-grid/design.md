## Context
见 docs/tasks/TASK-025-REVIEW.md。16px 数据与既有提交事务有效，保留。
## Goals / Non-Goals
目标是可辨认的空间、无误扣和真实扩建。禁改主干、档格式、美术、经济和员工移动。
## Decisions
ExteriorEditorView 以最后抬起坐标计算，去除前坪锚点夹取；拖动与非法预览阻止提交，撤销先清候选。分组主线每 4 格，局部细格，固定区与锁区图形提示，高频操作按视口分组和面板收折。复用 StoreLayoutRules 的锁区投影给 StoreAccessibility 和 StoreRuntimeRegion，正常世界和预览按同一矩形着色。检查 GameRuntime 读档时玩家占锁区和提交后路径刷新。业务测试与隔离浏览器脚本、说明、证据落 tests、docs/evidence 和 tools。临时服务仅本机 18027。
## Risks / Trade-offs
门或邻店点位可能落在控件后，面板可让位。旧版锁区内脚位需安全恢复；不得移动正常玩家。验收前保持 change 开放。
