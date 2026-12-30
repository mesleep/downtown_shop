# TASK-027A 真正 Cocos 等距店内 · R2 试玩证据
- 独立构建入口：`http://127.0.0.1:18028/town-shop-027a-r2/`。Cocos Creator 3.8.8，Web Mobile，CLI 输出 build Task Finished（退出码 36，为该 CLI 的实测退出；已检查实际产物并通过 Chrome）。
- 完整 Cocos TypeScript 和 core strict 类型检查通过，配置 3/3，全量核心 902/902。
- `verify-a.cjs` 真实浏览器桌面 1280×720 / 模拟触摸横屏 844×390：19/19 + 19/19，分别写入 desktop-result.json / mobile-result.json，零 page/network errors。测试的是用户批准姿态之后的实际生产游戏，不是独立原型。
- 截图显示真实 HUD、原角色/员工和重新绘制的程序化等距店内；背景是深绿，真实家具/门/锁区/细格编辑均在投影中。合法摆放、旋转 90/180/270/0、非法柜台拒绝、撤销、货架换型（原价/草稿）、付费扩建（30+120 元）、容量24、保存/刷新、取消不扣钱。
- 独立 root 验收见 [TASK-027A-root-independent](../TASK-027A-root-independent/)（方向、投影编辑及非法柜台）。
- 此版原有 16px 数据网格、业务和存档未更改，是生产表现迁移第一步。真正粗格、新局启用与安全迁移是 027B。员工现有业务仍为站柜台，没有虚构走路。实际独立 18028 浏览器的新档不会接触 020–025 档；录屏不入 Git。
