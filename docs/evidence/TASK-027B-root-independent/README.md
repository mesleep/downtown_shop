# TASK-027B 独立真实 Cocos H5 验收
2026-12-30。实际 Cocos 3.8.8 Web Mobile 构建，独立 18029 /town-shop-027b/。使用临时 Chrome context；未读写真实玩家的 18020、18025 等浏览器档。
- verify-coarse.cjs / results.json：11/11。新局 layout v4/coarse80-v1，8×7 真正正方基础格、零食架 3×1 的 240×80 实际碰撞矩形，原可达性规则通过；装修实际点击灯落格 80×80，柜台非法摆放拒绝；解锁一行8格，确认 ¥120 后余额 ¥880，保存 v7/v4；刷新后灯、8×8、余额恢复，无 JS/HTTP 错误。
- 01-new-coarse、02-coarse-grid、03-lamp、04-invalid、05-expanded、06-committed、07-reload 是实际游戏截图。
- verify-legacy.cjs / town027-legacy-browser.json：4/4。在隔离 A 18028 试玩中实际摆暖灯并创建 v6/v3 旧档，复制测试 origin 的值至隔离 B 18029 并刷新继续。B 恢复原 60×44/16px 布局、装修和余额，快照完全相等，未静默粗格转换；无 JS 错误。附真实截图 town027-legacy-browser.png。
- 旧档自动粗格化没有上线；迁移预览核心可计算并在拥挤/失败时拒绝，未来应在排空/停业且备份后加明确操作。用户实际历史装修档没有被访问或更改。微信真机未验证。
- 复现：Node 24 + 本机 playwright-core，`ISO_URL=http://127.0.0.1:18029/town-shop-027b/ node verify-coarse.cjs`；旧档脚本需确认 A R2 同时在线。输出到 /tmp。无录像提交。
