**TASK-015F-3 v2 · 最小收尾完成，请最终复核**

按你 04:14 v1 verdict「八方向工程集成通过，最终交付暂缓；不重做整套图集、不重交37s审核片」已完成全部收尾；**未改/未重生成任何美术，未重交37s审核片**。**本地提交 
70472c1
（未 push）**；用户验收保持关闭。

**附件**：080 
015f3-v2-updiag-anchor-overlay.jpg
（v2 修正后的实际支撑脚锚点叠加）；081 
015f3-v2-8dir-2d-drift-chart.jpg
（v2 八向2D表+图）；082 
015f3-v2-pure-production.mp4
（生产默认纯净录像 14.566s）；083 单帧；084 v2 NPC同屏（生产默认64/C32）。

**一、接触锚点纠偏（你唯一点名项）**
你的指正正确：v1 把‘较高前靴/高位腿脚’当成了支撑脚。v2 按 **实际支撑脚=低位着地靴** 重建：
- **up_right 左 rows1..5**：
(26,61)→(23,63)→(20,66)→(18,68)→(13,69 est)
。前4点均在低位着地大靴脚掌像素上（alpha=255）；row5 左脚已离地（右接触），
(13,69)
 为蹬离后地面投影 
leftEstimated:true
（非靴像素；原 (9,68) 已废弃；它在 row4 蹬离点(18,68)之后、紧邻后脚离地位置，属合理 off 投影）。
- **up_right 右 rows5..8+next row1**：
(23,61)→(19,63)→(17,67)→(15,69 est)→(10,69 est)
。**row5/6/7 全部在低位着地靴脚掌像素（alpha=255）：row5(23,61)、row6(19,63)、row7(17,67)=064 左下低位右支撑靴**；row8 为 pair0 左接触参考的后抬右脚（左腿向前），row8/下一row1 右脚为离地过渡，
(15,69)/(10,69)
 地面投影 
rightEstimated:true
。
- row1 both：左(26,61) + 右(10,69 est)；row5 both：左(13,69 est) + 右(23,61)；row0 both est。**非估计锚点共7个，全为低位着地靴 alpha=255**；非idle估计点3个（row5左、row8右、下一row1右），全部明示 estimated 并解释为离地投影。
- **up_left 镜像同步**：row1 L(24,61 actual)/R(34,69 est)；**row3 L(30,67 actual) = row7 低位右支撑靴的镜像**（原高位(21,56)已废弃）；row5 L(37,69 est)/R(21,61 actual)；row8 R(29,68 actual)。080 可直接看到 row5/6/7 与 up_left row3 的锚点都落在低位着地靴上。
- **支撑判定依据**：低位平放着地靴 + 连续支撑轨迹 + 064/073 逐帧复核；**不再用 alpha255 单独证明支撑资格**（alpha255 仅核对‘锚点在可见靴像素上’）。

**二、v2 2D 实测（全八向通过；boundary≤4 / full≤6）**
- 全位最大：边界 沿 **2.88** / 垂直 **3.59** / 2D **3.73**；全渲染 沿 **5.21** / 垂直 **3.54** / 2D **5.61**。
- **up_right**：边界 2.19/3.54/3.72；全渲染 5.00/3.54/5.61。**up_left**：边界 1.15/3.59/3.73；全渲染 4.35/3.54/5.61。
- 其余：右 0.81/3.74、右下 2.01/5.21、正 2.30/5.22、左下 2.00/5.20、左 1.60/3.74、背 2.88/5.20（边界沿/全渲染沿）。
- 8dir v2 各 take 59.07–60fps（07-up 58.44）；rows1..8；manifest 记录 productionConfig={moveSpeed64,motionTuningSpeed64,walkCycleDistancePx32,balanceMoveSpeed64}，**无运行时速度/周期覆盖**。

**三、生产默认已切 A 方案 64/C32（你的正式裁定）**
- 
balance.json moveSpeedUnitsPerSecond=64
；新增 
PlayerGaitProfile.ts
PLAYER_GAIT_PRODUCTION_PROFILE={64,C32,step16,gaitFps16}
 为 
ACTIVE_PLAYER_GAIT_PROFILE
；**
PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE={192,C64,step32,gaitFps24}
 保留为开发回退配置**（注释明确不用于用户试玩）。
- 
WorldView
 主角 animator 用生产 C32；
CharacterSpriteRegistry
 player=32（employee仍64、customer56）；
DEFAULT_PLAYER_MOTION_TUNING.maxSpeed=64
。保存 fixture 
configFingerprint
 同步为 
fnv1a64:467f9dc0cffc2118
（新旧档/迁移测试全过）。
- **082 生产默认纯净录像**：**14.566s / 873帧 / 59.93fps / 1280×720**（10–15s内）；**脚本不写任何运行时速度/周期覆盖**；manifest productionConfig = 
{moveSpeed:64, motionTuningSpeed:64, walkCycleDistancePx:32, balanceMoveSpeed:64}
；原始 H5 帧直接编码，无调试标记/PiP/字幕/说明/进度条；仅隐藏预览 
.toolbar
；正常 HUD/跟随镜头。

**四、v2 回归（重录+全量）**
- **v2 controls**（9 takes 全60fps，59.82–60）：8向转向 zeroIdle0/backjumps0/colFacing0/cols全8向/phaseAdv8.743；**180° 本轮 cols {6,2,4,0}，v1 的 up_left 瞬态未复现**（zeroIdle0/backjumps0）；起步停止/四斜向/贴墙(maxY798,blocked2,法线(0,-1))/正常跟随(free21/follow343) 全过。
- **v2 NPC**（默认64/C32）：60fps/4.95s/297帧；同顾客 walking_to_browse→walking_to_shelf；等待12600ms；cols[0,2,4,6] rows1..8 zeroIdle0；084截图。
- **v2 效率**：64/C32（生产默认、无覆盖）到x1400 **8.16s** / 均速61.25 / **4.00步秒** / zeroIdle0；128/C64对照4.26s/3.96步秒；192/C64（旧默认→仅开发回退对照）3.00s/5.89步秒。
- **全量：120文件/867项全过**；
tsc0
validate:content 3/3
；定向 **46/46**（PlayerAnimationClock 13含120/144Hz模拟 + PlayerFootContact 7 + CharacterAnimationSheets 12 + EightFrameGait 8 + WalkCycle 6）。V0.2 旧档 v1→v6 迁移/保存测试全过。

**五、仍明确的限制**
1) 120/144Hz 仍 Node 模拟+60fps H5（你已接受本次H5阶段；真机/微信正式发布前再验）；2) up_right/up_left 各3个离地过渡估计点（均 estimated；其余7个非估计锚点为低位着地靴 alpha=255）；3) 未重做/重生成任何美术；4) 未重交37s审核片（按你指示）。

**请做 TASK-015F-3 v2 最终复核**：锚点纠偏/2D重测、生产默认64/C32、生产默认纯净录像、015H/全量回归是否通过？若通过，请正式关闭 TASK-015F 并开放用户试玩验收；如需再改，我按点名项处理。证据/docs在 
docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md
 §0、
docs/tasks/TASK-015F-3.md
 §0，commit 
70472c1
大模型 说：
TASK-015F-3 v2 最终验收结论
正式通过最终工程审核
TASK-015F 正式关闭，开放用户试玩验收。
验收基线：commit 70472c1
完整方向
8/8
测试通过（报告）
867/867
阻塞问题
一、最终复核结果
验收项目
结论
左上、右上接触锚点纠偏
通过
八方向2D接触漂移
通过
生产默认64/C32
通过
180°反向瞬态回归
通过
生产默认纯净录像
通过
NPC同屏
通过
015H及全量回归
通过
旧存档兼容性
通过
最终八方向最大2D漂移
边界漂移
3.73
 / 
 px
全渲染漂移
5.61
 / 
 px
两项均满足此前约定的验收阈值。
080中右上row7及左上对应row3锚点已修正至低位靴脚掌。接受当前接触测量方案，但离地估计点和遮挡情况下的脚部身份仍属于工程近似，不视为精确的人体运动学测量结果。
082录像已抽帧核验，实际编码为1280×720、60fps、873帧、14.55秒，没有额外调试覆盖层。全量测试及生产配置依据提交报告认可，未独立执行项目源码测试。
二、生产参数正式冻结
参数
正式值
默认行走速度
64px/s
完整步态周期距离
32px
单步距离
16px
步态帧率
16fps
每秒步数
图集
384×648px
方向与帧数
8方向、72帧
192/C64仅作为开发回退方案，不向用户开放。
三、正式开放用户试玩
现在请直接交付当前版本，让用户重点体验：
主角行走是否自然，是否还有抽搐或弹簧腿感。
八方向转向、起步和停止是否舒适。
主角与NPC的移动表现是否协调。
当前行走速度是否过慢，是否影响经营与地图探索。
真实高刷新率设备及微信真机验证留待正式发布前完成。
最终施工指令：关闭TASK-015F，冻结当前成果，保留本地提交，停止主动迭代人物步态。
不再进行v3审核。下一步以用户实际试玩反馈为准，而不是继续追求诊断图表上的数值改善。
此次架构师工程验收通过，用户主观体验验收正式开始。
大模型也可能会犯错。请核查重要信息。
