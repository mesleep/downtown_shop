# TASK-035C 实际 Creator H5 环境装修验收

实际入口 `http://127.0.0.1:18036/town-shop-036/`，使用独立临时 headless Chrome/Playwright，未读取用户 Chrome profile/存档。2026-12-30 16:24–16:27（北京时间）。

- Desktop 1280×720 mouse 与 landscape touch 844×390（hasTouch+isMobile+真实 touchscreen.tap）均 9/9 检查成功、0 page/network error。新游戏 8×7、打开真实营业管理→环境装修且时间暂停，暖米墙纸与浅木纹同时生效、舒适4、钱包不扣钱。Lv1挂件锁定；合法南墙slot0挂画；slot1高级音响原创游戏主题60%安装，切换缺音源轻爵士、恢复主题并关闭；保存后刷新继续游戏恢复配置。
- 音频状态：触控脚本实际读到播放器位置(480,150)、音响位置(280,32)、半径320，storeMusicFactor=0.6，BGM true/实际播放、9 clip无缺失；切缺音源/关音响 factor=null，恢复全局BGM控制，非播放不存在的曲目。不声称耳闻。证据 touch/browser.log.txt。
- Lv2升级验证通过真实领域命令构造隔离 fixture（20瓶水采购、10瓶上架、3次reserve→beginServing→checkout及合规升级交易¥200，不是自然顾客流游戏实测）；真实UI挂件按钮安装日用品货架陈列招牌，钱包不变，架容量与宿主列表不变。最高实际等级2，Lv3挂件未验证自然解锁。
- 图、脚本及JSON均为自动化实际浏览器输出。未触碰既有18020–18035入口和个人存档；无录像提交。脚本 Playwright/Chrome 路径为该Mac的本地测试路径。

Legacy 实际浏览器验证：在真实18030/town-shop-030/隔离新档自然使用保存菜单生成旧v8，再仅将独立浏览器fixture main slot复制到18036同源测试context，刷新点继续游戏。3/3、0错误：真实 v8 经济快照、layout 快照逐字段一致，余额 100000分，coarse80 保留，管理环境未被擅自激活，未触碰用户实际存档。legacy/ 截图与JSON；iso036env-legacy.cjs 复现。
