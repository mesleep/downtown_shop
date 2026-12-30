# TASK-026A 等距自然遮挡实测（2026-12-30）
- before-overlay.png：上一版整个人置顶的错误表现。
- player-middle.png：在两排货架中间，前架遮挡脚部，头部及上身可见；player-middle-edge.png：边缘没有像素交叠，不误挡。
- player-front.png / player-behind.png：人物在货架前/后时的真实画面。
- rotated-behind.png / rotated-front.png：实际旋转现有货架后走过两侧。
- worker-moving-2.png：员工移动样本。
- checks.json：12/12 浏览器实际操作、画面像素和渲染顺序检查；depth-results.json：原始采样；browser-results.json：30/30 桌面/模拟触控回归。14/14 核心测试另通过。
- 旧的 depth-test.cjs 要求整个人始终置顶，与用户最新要求冲突，已由 natural-depth-test.cjs 取代；旧历史及原证据保留。
- 本次独立 Canvas 原型，不是 Cocos 正式游戏迁移，也未涉及用户存档；复杂高物体、多层及罕见遮挡排序环仍须在实际资产接入时验收。
