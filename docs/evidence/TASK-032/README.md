# TASK-032 独立原型真实验收
2026-12-30 15:42 CST · 独立 checkout/branch feature/task-032-customer-shopping-flow。正式游戏、存档、031入口均未修改。

## 可复现
Node24（现有项目依赖）：
```sh
node tools/customer-shopping-prototype/build.mjs
node --test tools/customer-shopping-prototype/core.test.cjs
node tools/customer-shopping-prototype/browser-test.cjs
openspec validate customer-shopping-flow --strict
```
浏览器脚本使用 PLAYWRIGHT_CORE/CHROME_PATH 可指定已安装 Playwright Core 和 Chrome，开启无用户配置的隔离 context，直接读取 file:// 生成 HTML，不依赖网络或本地服务。“开始/暂停”使用实际按钮；桌面点击、缩窄横屏触控点击格子放置冷柜；无模拟业务数据注入。截图与打包输出仅留 build/customer-shopping-prototype（忽略、不提交），不推送。

## 核心 9/9
- 普通小/大/专用架双面和旋转，中央岛四面八个位；墙、被挡面、不可达、入口排除；相邻货架共享位去重。
- 单面/双面冷柜与冷藏、冷冻选择，普通需求不误入冷柜，无兼容陈列位离场。
- 多顾客同时在岛台不同面连续购物，满选购时长才完成；多顾客预约独占、释放复用。
- 两布局每个真实步检查格点不相撞、不穿家具、4邻格运动、无对向交换；等待/离开、重现相同结果；编辑重新开始。
- 真实离开才产生一次满意度记录；完成后的出口等待不会取消完成；滚动20个样本，超时/无兼容原因，无样本为空。

## 真实浏览器
1440×950 Chrome 与 844×390 Chrome hasTouch 窄横屏均实际读取成品 HTML，完成初始加载、开始、暂停持续650ms无推进、单步、重置、对照、切布局、跑到180步、岛台选购中、旋转、温层修改、删除、实际 mouse/touch 放置冷柜、重新跑完。两页 pageerror=[]、requestfailed=[]。
- 窄过道第17步：场内5人、2人正在选购（冷柜和中央岛）、1拥堵人步、已完成2、离场1、满意度95（1样本）；截图 desktop-live-tight.png / narrow-live-tight.png。
- 宽松布局第93步：真实 C20 在中央岛 S 面、C21 在 W 面同时选购，位置独占；截图 desktop-island-different-faces.png / narrow-island-different-faces.png。
- 对照截图 desktop-compare.png / narrow-compare.png；初始截图 desktop-initial.png / narrow-initial.png。生成 index.html 作为跨电脑离线入口；未在 Windows 原生机或手机真机执行。

## 固定需求实验
相同30顾客（普通/冷藏/冷冻序列）、同样5种设施数量与43空格；3步到达间隔、6步选购、32选购前等待耐心、180步。统计由核心真实逐步演算，不调用预置比较数字。

| 布局 | 可达选购位 | 完成 | 放弃 | 实际离场 | 平均总等待 | 选购前 | 离场等待 | 拥堵人·步 | 近20人满意度 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 宽松 | 18 | 21 | 9 | 30 | 28.9 | 12.5 | 16.4 | 866 | 49.9 |
| 窄道 | 20 | 13 | 17 | 30 | 50.1 | 24.7 | 25.5 | 1504 | 46.5 |

两组放弃均为最终触发选购位等待超时；每组30个真实体验记录，近20个用于滚动评分。总等待包括离场等待，故可超过选购前的32步耐心。各顾客分别计算平均，显示值四舍五入到0.1，因此分项和可能差0.1。
窄道尽管多2个可达选购位，完成少8、放弃多8，拥堵多638人·步，满意度低3.4分。以上数值只证明此粗格实验输入下的因果，不是正式难度、商品收入、经济收益或生产性能评价；正式细网格的多人错身仍需后续验证。

## 局限
原型时间离散，格子粒度偏粗；无正式商品订单、收银或成本结算；冷柜容量/电耗为 TUNING/规划，不是实际经营效果。未测正式 Cocos 接线、正式档迁移、微信真机，未获主观验收。
