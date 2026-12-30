# TASK-039C1 · 实际体力和原地休息表现（实施前）
基线eb3d2d4，衔接 TASK-039C1-LIVE-ENDURANCE 及039 OpenSpec。现v15核心已实际验收，旧UI仅显示百分比与legacy contract.resting；新模式该字段恒false，不能借此判断。新增独立v15 Cocos入口，不修改core、价格、地图、旧模式或档案。
- /town-shop-039c1/（或明确 endurance=1）依次叠 manual-work-v1/solo-start-v1/scheduled-work-v1/endurance-v1；独立 ENDURANCE_MAIN_KEY/BACKUP_KEY，旧v14、v13、v12、v11沿原各自key和功能。独立18044。
- 员工管理候选页显示真实capacity 10000/12000及恢复倍率，工资/技能和候选选择不变。已聘员工读真实 roster.getEndurance/getEnduranceProfile；原体力条在v15改为实际 current/capacity、低体力颜色/35%警示。真实phase: available、draining、resting_here，根据 forcedRest 区分快耗尽与玩家主动休息；显示真实已休分钟、最少15游戏分钟且≥70%自动回岗，并明确无设施情况下原地；不提供假设施收益。实际手动休息调用setResting(id,true)，已在交接或休息时按钮不可反复提交；只有核心 canResume=true 才允许恢复，不假称按键可强制。新模式不读取旧 c.resting 控钮，旧模式分支保持。
- 岗位策略页读实际休息/等待状态优先于一般调度提示，保留独立应用策略。场景快捷卡显示真实主岗+当前休息状态。员工角色仍实际onDuty、位置来自真实物理work；marker在原有标签层增加几何暂停/安全交接图标和实际体力短条，仅有endurance且处于休息/交接时显示；原地休息清掉视觉上尚未消费的旧路迹，使用实际脚位，不修改物理位置，不伪造坐姿/恢复或库存。旧模式不出现新图标。 
- v15玩家等待收银接班、故事弹窗与真实休息状态互斥：原有B1 idle故事仍可触发，但仅endurance.phase=available，绝不在真实休息期间让剧情暂停/中断。 
- 真实H5桌面、横屏：两候选容量、招聘、实际工作消耗、实点手动休息、交接/原地角色可见、冻结真实工作产出、连续恢复与不能提前恢复、另一人接班、v15保存恢复。长班使用正常真实统一时钟与合法采购服务补货fixture，不直接设置体力、不造订单；若自然强制耗时/未触发如实区分核心已验证和浏览器结果。真实Creator构建/TS/core回归；无录像、未push、未动用户个人档/旧入口。

## 真实浏览器验收结果
744c388 Creator 3.8.8 Web Mobile实建7秒，full TS clean、weather+EnduranceRuntime 13/13。独立18044桌面20/20、横屏触控20/20、正常参数长班强制休息13/13；官方18037 f99f5f4复验21/21（额外实际点击禁用恢复，能量/休息状态不变）。全部无page/HTTP错误。实际4分钟工作9944/10000，主动休息先drain，实际原地foot不变且无claim/收银/转移，招小林真12000且接到实际工作；至少15分钟+70%后自动恢复；v15独立实际存读档。另真实普通配置长班持续工作411分，15:55 2496强制drain→16:08 2208原地休息→17:08 7008自动恢复，60真实休息分钟，真实货物/订单/时钟，无设置体力，无虚构设施。实测证据及限制见 docs/evidence/TASK-039C1-endurance-browser。市场往返未重测，实际采购服务fixture，触控浏览器非真机。
