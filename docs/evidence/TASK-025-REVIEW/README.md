# TASK-025 REVIEW · 2026-12-30 v2 独立 H5 复测
Cocos Creator 3.8.8 Web Mobile，Mac 本机 http://127.0.0.1:18027/town-shop-025-review-v2/ 。旧 18024/18026 原始包保留。浏览器通过 Playwright 启动临时无历史 Chrome，测试的所有存档均为合成档；真实经营操作使用测试档，不读取玩家浏览器。测试截图为实际 Cocos 画面。无录像纳入 Git。

## 结果
- desktop-result / mobile-result：各 19/19，桌面 1280×720、触屏模拟 844×390。
- exterior-result：15/15，越界四边、原误放位置、红候选拦确认、合法操作撤销、门净空等。
- north-result：7/7，锁区碰撞 y=566，扩建草稿不改正式余额和碰撞，确认支付 ¥120，画面屏障消失，玩家进入 y≈638；实际可达格统计 1281→1391（基于游戏可达性网格统计，不等同于扩建占地 72 个 16px 编辑格）。
- legacy-result：旧 024 layout v2 合成存档保留暖灯、7 件仓库库存和 ¥992.30，迁移至 v3 免费解锁北区。
- legacy-v3-result：旧 025 layout v3 合成存档，锁定北区内玩家旧脚位 y=634，恢复到 y=560；¥930.50、50 件货架库存、正在活动的 customer_000001 及布局保留。只覆盖一个典型活跃路线，不宣称任意历史布局都验证过。
- review-live：6/6，实拖零食架 6 格，旧位置可走、新位置 y=502 碰撞，183 个顾客位置样本无穿架、真实完成一笔交易、50→49 件。
- 全部实际 UI / 浏览器检查合计 69/69。125 个 Vitest 文件、897 项通过；事件工坊 56/56；TS core/full 检查通过。
- 回归第一轮明确复现扩建后挡板画面残留。在修复签名后新构建中重新实际检查，不隐去该缺陷。真实 iOS/Android 触摸设备、长期不同布局经营平衡和玩家主观满意度未验收。

## 复现
在 Mac 使用已安装的 Node 24 / playwright-core 与 Chrome（PLAYWRIGHT_CORE 可覆盖）。每次脚本独立临时上下文，旧包端口先确保可访问。环境变量：TOWN025_URL=http://127.0.0.1:18027/town-shop-025-review-v2/ 。分别运行 node verify-025.cjs desktop、node verify-025.cjs mobile、node review-exterior2.cjs、node review-north.cjs、node review-legacy2.cjs、node review-legacy-v3.cjs、node review-live2.cjs。建议顺序运行以免 CPU 竞争和暂停故事干扰。
