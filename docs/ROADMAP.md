> **TASK-049 · 待试玩** [一架开店和场景派工](tasks/TASK-049.md) · 独立新档，保留原版。

> **2026-12-28 TASK-020 · NEEDS_REVIEW** [斜上步态重绘与新旧实录](tasks/TASK-020.md)，保留 160 px/s 和 16 fps。

> **2026-12-28 TASK-019 · NEEDS_REVIEW** [试玩反馈复核](tasks/TASK-019.md) · 动作表现、柜体交互、采购与经营反馈。

> **2026-12-27 TASK-018 · NEEDS_REVIEW** 已完成一键进货、经营界面、主角步态与构建和扩容修复。[项目现状](PROJECT-STATUS.md) 汇总各系统边界与验证结果。下方为历史记录。

> **2026-12-27 16:20 TASK-017：采购 UI 再设计 — 精简行信息 + 右侧全库存进度条**：按用户“先列文件”要求，16:05 先建计划/文件清单并提交 `0eecca3`，后实施。→ 左列=图标｜名称｜采购价｜**仅剩库存 N{unit}**｜**已选 N**；采购页缺货/库存不足/库存充足字样=0、采购行无缺货珊瑚条/字。→ 右列“已选商品”位置改为 **库存进度 · 已选 N种 M件**，列全部10条库存；每行 `现有X→购后Y{unit}` + 进度条：**薄荷=当前库存，金色=本次购买**（统一320件总容量刻度，normal图例）；normal 10条全显，compact滚动；点行开底部抽屉（10/50/满/清实测；旧右侧−/+/移除按钮由总览取代）；采购后现有/购后立即刷新（水12/辣条4/面3→薄荷16.35/5.45/4.09px，无金段）。H5实测通过（evidence19），全量120文件/**872**项、tsc0、validate3/3。详见 [TASK-017](tasks/TASK-017.md)、[证据19](evidence/UI-FOLLOWUP-19-2026-12-27-purchase-stock-bars/README.md)。未push。

> **2026-12-27 16:00 TASK-015F-10 再提速 + TASK-016 采购“全部”列表修复**：用户要求移速“再稍微快一点”并反馈采购“全部”滑动后顶部空、全部条目未显示。→ **015F-10**：生产 **G-160-8f-10fps**，150→**160px/s**（+6.67%）；10fps×8帧不变=1.25次左右摆/秒、2.5步/秒；**C128/每帧16px/单步64px**；F150/E150/D132/C120/B84/A64/legacy192保留回退；`balance`/`maxSpeed`=160，fixture fingerprint=`fnv1a64:3dbda67532844d35`；H5 实测速度160。→ **TASK-016** 两个根因：滚动内容位置 `- offset` 方向写反（滑后顶部空36px、末条口香糖永不可见）；“全部”10项42px×10=420>386只显9条。修复：`+ offset`；`resolvePurchaseRowMetrics` 无抽屉时压缩为38px步进/36px行盒=386全显（抽屉330/compact维持原行高内部滚动）；货架/采购车同原语已回归。证据 [UI-FOLLOWUP-18](evidence/UI-FOLLOWUP-18-2026-12-27-purchase-all-scroll/README.md)；任务 [TASK-015F-10](tasks/TASK-015F-10.md)、[TASK-016](tasks/TASK-016.md)。全量 **120文件/868项**通过、tsc0、validate3/3。未push。

> **2026-12-26 18:40 TASK-015F-9：斜向头身协同修复；GPT 6.2 Sol 极高阶段 A 审核通过，任务关闭，重新开放试玩**：用户反馈斜向头“前后动/头身分离”。录当前实机+特写交 GPT（[证据17](evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/README.md)）；GPT 18:13 裁定 **015F-8 独立头摆不通过、完整撤回**（独立整头平移/颈肩不同步、y34硬切、屏幕X含行进轴分量、摆幅过大）。TASK-015F-9 执行阶段A：恢复 `8cf08f4` 的015F-3 v2 斜向原始素材（col5/col7+镜像col3/col1重建，coarse/manifest/QA同步；废弃dx、移除头摆测试）；**F参数不变150/8帧@10fps/1.25Hz/2.5步秒/C120/step60**；正交/下半身/锚点/逻辑/015H未动。回退后重录 after斜向特写14.017s、before/after并排6.4s（四向各2周期、384/384匹配）、13.867s纯净正常游戏（斜向+正交↔斜向连续转向、0 blocked）、after 8帧表；运行时贴图sha=8cf08f4。**GPT 18:36 阶段A通过：“采用回退方案（不再做头摆），不启动阶段B”；四斜向/row3/7/循环通过，参数冻结，关闭任务**；全量120文件/867项、tsc0、validate3/3；**Chrome 外观已按用户要求从浅色还原为原来的深色**（不再调整亮度/外观；系统仍深色）。详见 [TASK-015F-9](tasks/TASK-015F-9.md)、[GPT阶段A裁定](evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/architect-reply-after-015f9-verdict.md)。未push。

> **2026-12-26 11:15 TASK-015F-8：斜向头部摆动修复 + 摆频1.25次/秒（直接改完，不录制）**：用户“斜向移动只有身子动、头部没有对应摆动”+“频率1秒一次再稍快→1.2–1.3”。→ 仅改斜向四列头部（up_right/down_right 源列 y<34 头部按 `dx=[0,+1,+2,+1,0,-1,-2,-1]` 8帧横摆，身体/腿/靴/接触锚点/正左右背不动；镜像 down_left/up_left 重建，coarse/manifest/QA同步）；修复后四斜向头部差异px/行302–337、质心X摆幅3.42–4.35px；新增回归测试通过。**150px/s不变，8帧@10fps→1.25次左右摆/秒、2.5步/秒，C120、每帧15px、单步60px**；E1Hz/C150/step75保留回退；balance仍150、fingerprint不变；未录新证据；全量120文件/868项、tsc0、validate3/3；滑步仍存（美术步幅≈16–17 vs 单步60）。详见 [TASK-015F-8](tasks/TASK-015F-8.md)、[evidence16](evidence/UI-FOLLOWUP-16-2026-12-26-diag-head-sway/README.md)。未push。

> **2026-12-26 11:05 TASK-015F-7：用户频率/速度再调 → 150px/s / 8fps / 8帧整周期 / 1次左右摆每秒 / 2步秒（直接改完，不录制）**：用户“不是摆动幅度，是摆动的频率；摆臂一秒一次左右；移动速度再快一点；不需要再录制”。生产 E-150-8f-8fps：**150px/s（132→+13.6%，比NPC+46%）**、**8帧完整步态@8fps=1Hz左右摆、2步/秒**、C150、每帧18.75px、单步75px；幅度未另行调整；D132/C120/B84/A64/192回退保留；balance150；fingerprint=`fnv1a64:f915b3af5fda77fc`；未改美术/接触表/转向/碰撞/镜头/015H；**按用户要求未录制新证据**；全量120文件/867项、tsc0、validate3/3。**滑步风险如实提示：现有美术每步仅≈16–17px，新参数单步需75px，滑步将非常明显**。证据/说明 [TASK-015F-7](tasks/TASK-015F-7.md)。未push。

> **2026-12-26 11:00 TASK-015F-6：132px/s / 12fps / 6步秒 / 单步22px（现有美术/转向/碰撞/镜头不变；实现+实测完成，交用户试玩）**：在120版4帧步幅校准[2,4,6,8]基础上，速度120→**132**、帧率14→**12**、步频7→**6**、单步17.14→**22**、C34.29→**44**（每帧11px）；3个estimated锚点≤1px局部校准；C120/B84/A64/192回退保留。实测in-page 3ms高采样、8 takes全60fps：边界2D max**6.30**（4/8≤4，另4方向4.09–6.30；旧3.73、120版3.54）；全渲染max**12.81**；按每帧归一化边界**0.57×**、全渲染**1.35×**仍优于旧通过版（0.93×/1.40×），但绝对边界未全≤4（每帧11px+60fps相位抖动）。控制9项59.8–60fps、8/8方向、zeroIdle0、贴墙(900,798)/法线(0,-1)、正常跟随；180°2样本瞬态旧非阻塞项。全量120文件/867项、tsc0、validate3/3；纯片015f6-pure-132-4frame.mp4 8.816s/59.89fps/无runtime覆盖；预览已切132可试。证据 [evidence15](evidence/UI-FOLLOWUP-15-2026-12-26-gait132/README.md)、[TASK-015F-6](tasks/TASK-015F-6.md)。未push。

> **2026-12-26 09:35 TASK-015F-5：120px/s / 14fps / 现有美术不变 / 4帧步幅校准（实现+实机自测完成，交用户试玩）**：用户要求主角快于NPC→**120px/s（+17%）**、**14fps不随移速加快**、重新校准步幅避免滑步、**现有美术/转向/碰撞/镜头逻辑不变**。现有美术每步≈16–17px，120@8帧严重滑步（84基线滑步11.20/15.57）；故生产切 **C-120-4f-14fps**：现有八向图集行 **`[2,4,6,8]` 4帧/周期@14fps**，C=34.2857px，单步17.14px，**步频7步/秒**；B84/C48、A64/C32、192/C64回退保留；未改美术/接触表/转向/碰撞/镜头/015H。实测in-page 3ms高采样：**边界2D max 3.54≤4（旧3.73）**，全渲染max11.16（每帧8.57；归一化1.30×<旧1.40×；边界0.41×<旧0.93×）；控制9项全60fps、8/8向、zeroIdle0、贴墙(900,798)/法线(0,-1)、镜头正常（180°2样本瞬态旧非阻塞项）；全量120文件/867项、tsc0、validate3/3；纯片015f5-pure-120-4frame.mp4 9.683s/60fps/无runtime覆盖。**取舍：步频3.5→7步/秒；若腿摆太快需放宽美术/帧率/速度之一**。预览已切C方案。证据 [evidence14](evidence/UI-FOLLOWUP-14-2026-12-26-gait120/README.md)、[TASK-015F-5](tasks/TASK-015F-5.md)。未push。

> **2026-12-26 09:00 TASK-015F-4（用户试玩反馈试装；不是通过）**：用户要求降步频/加步幅：**84px/s、14fps、3.5步/秒、单步24px、C48、每帧6px** 已落地；原64/C32保留A回退，192/C64保留legacy。**现有八向素材基线实机：边界2D max 11.20px / 全渲染15.57px（旧64/C32为3.73/5.61）——滑步明显复现，未过旧2D门槛**；根因旧美术每步≈16px视觉步幅 vs 新需24px；锚点重标定不改变渲染，下半身自动拉伸1.45–1.75×原型上下/斜向破形，均未采用；**未改美术/接触表**。全量120文件/867项、tsc0、validate3/3；控制9项全60fps、贴墙/镜头正常（旧时序下8向覆盖6向、180°2样本瞬态）。**试装待用户反馈；不作为验收通过；可回退 ac1dbf1（64/C32）**。证据 [evidence13](evidence/UI-FOLLOWUP-13-2026-12-26-gait-tuning/README.md)、[TASK-015F-4](tasks/TASK-015F-4.md)。未 push。

> **2026-12-26 04:45 TASK-015F-3 v2 正式通过最终工程审核；TASK-015F 关闭；开放用户试玩验收**：验收基线 `70472c1`；完整方向 8/8、测试 867/867、阻塞问题 0；最终八向最大2D漂移 边界3.73px / 全渲染5.61px（阈值4/6）。最终复核通过：左上/右上接触锚点纠偏（实际支撑=低位着地靴；row7=左下方低位支撑靴(17,67)；up_left row3=(30,67)）、八向2D、生产默认64/C32、180°回归、生产默认纯净录像14.566s/59.93fps（无runtime覆盖）、NPC同屏、015H及全量回归、旧档兼容。**生产参数正式冻结：64px/s、C=32px、单步16px、16fps、4步/秒；图集384×648/8方向72帧；192/C64仅开发回退不向用户开放。** **正式关闭TASK-015F、冻结成果、保留本地提交、停止主动迭代人物步态、不做v3审核；用户主观体验验收正式开始**（行走自然度、八方向转向/起步停止、主角与NPC协调、64px/s是否过慢影响经营探索）；真实高刷/微信真机留待正式发布前。未 push。证据 [UI-FOLLOWUP-12](evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)、[TASK-015F-3](tasks/TASK-015F-3.md)、[verdict](evidence/UI-FOLLOWUP-12-2026-12-26-015f3/architect-reply-015f3-v2-verdict.md)。

> **2026-12-26 04:40 TASK-015F-3 v2 收尾完成送最终复核（P0；用户验收未开放）**：架构师 04:14 v1 verdict `八方向工程集成通过，最终交付暂缓`（审核基线 e802bce；仅剩锚点复核+生产速度落地）。v2：**接触锚点按实际支撑脚=低位着地靴纠偏**（up_right 左(26,61)→(23,63)→(20,66)→(18,68)→est(13,69)；右(23,61)→(19,63)→(17,67)→est(15,69)→est(10,69)；row7=064左下方低位右支撑靴；up_left row3=(30,67)镜像同步；其余低位靴像素alpha255）；**八向2D全过**：边界 along≤2.88/perp≤3.59/2D≤3.73；全渲染 along≤5.21/perp≤3.54/2D≤5.61（阈值4/6）。**生产默认切 A 方案64/C32**（balance 64；`PlayerGaitProfile` 生产64/32/16fps；旧192/C64保留开发回退）；`015f3-v2-pure-production.mp4` 14.566s/59.93fps/生产默认无runtime覆盖/无覆盖层；v2控制9 takes全60fps、180°无瞬态；NPC同屏生产默认60fps/12.6s等待；效率64/C32→8.16s@x1400/4.00步秒；120/144Hz仍Node模拟；全量120文件/867项、tsc0、validate3/3。证据 [UI-FOLLOWUP-12](evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)、[TASK-015F-3](tasks/TASK-015F-3.md)。**送最终复核；不交用户、不push、015F-2/其余六向冻结、015H保留。**

> **2026-12-26 04:05 TASK-015F-3 v1 完整八向送审中（P0；等待架构师最终审核；用户验收未开放）**：架构师 02:29 通过 015F-2 v2B 并授权 015F-3；up-left/up-right 候选实测缺半周期 → 架构师给参考、批准局部重绘；**03:38 up-right-redraw-v2 通过**，左上=右上水平镜像+偏移4+换脚；八向384×648/72帧无TEMP（col0/4/6/7冻结，col1/2镜像，col3/5 3/4）；`UP_RIGHT/UP_LEFT_FOOT_CONTACT_FRAMES` 正式表（前靴上缘→落低→后拖；每表仅1处off estimated；不用bbox y68当前脚Y）。**八向2D全过**：边界 along≤3.95/perp≤3.54/2D≤3.95；全渲染 along≤5.21/perp≤3.54/2D≤5.25（阈值4/6）。H5 final：8向固定镜头、连续切换/180°/起步停止/四斜向/贴墙/正常镜头、NPC同屏（12.6s真实等待）、015H回归；效率64/C32→8.14s@x1400、128/C64→4.29s、192/C64默认→2.97s（生产默认未改，交架构师裁定）；`015f3-v1-h5-review.mp4` 37.03s/60fps、`015f3-v1-pure-gameplay.mp4` 15.266s/纯正常无覆盖层；全量 **120文件/865项**、tsc0、validate3/3。证据 [UI-FOLLOWUP-12](evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)、[TASK-015F-3](tasks/TASK-015F-3.md)。**v1 已送审待最终通过；不交用户、不 push、015F-2四方向/其余六向冻结、生产默认192未改。**

# 开发路线、任务顺序与记录

> **2026-12-26 02:45 TASK-015F-2 v2B 通过；TASK-015F-3 八方向进行中（P0；未最终审核；用户验收未开放）**：架构师 02:29 通过 015F-2 v2B（基线 `8935335`；2D 边界 右0.81/下2.31/上2.00/右下2.01px、全渲染 右3.74/下5.22/上5.19/右下5.20px；脚掌滚动锚点获准为工程口径+约束；右v3冻结）并授权 TASK-015F-3：完整八向384×648/72帧，col1左下/col2正式左/col3左上/col5右上；镜像须偏移4行+换脚；右上/左上须真正背面3/4；A64/32不变、生产速度待效率评估后裁定；完整审核清单见 [TASK-015F-3](tasks/TASK-015F-3.md)/[evidence12](evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)。up-left/up-right 候选已交付并切帧，实测各缺另侧前伸相→已报架构师请修正；col1/col2 镜像+偏移4已装配 temp 八向并过单测；待真实 up 3/4 相位后完成八向2D/H5/回归/效率/纯净录像并送 015F-3 v1 审核。**未完成、未最终通过、不交用户；生产默认192/015H/A64未改；未 push。**

> **2026-12-26 02:24 TASK-015F-2 v2B 四方向送审中（P0；未获架构师正式审核；用户验收未开放）**：正面↓ v2（局部重绘）+ 背面↑ v2B + 右下↘ v2B（独立重绘；按架构师 v2B 网格 X/Y 偏移修正切帧；背 row1/6 微抬）+ 右向→ v3 冻结。2D 接触锚点采用支撑靴前缘→蹬离缘滚动（在靴像素上；遮挡/边缘估计已标）；四方向 `PlayerFootContact`/`WorldView`/`GameBootstrap.animationColumn` 已接入；`analyze_015f2_2d.py` 报沿/垂直/完整2D。H5 `015f2-review-v2b`（6 takes，59.28–60fps；rows1..8、zeroIdle0、phase backjumps0）2D 实测：边界 沿/2D **右0.81 / 下2.31 / 上2.00 / 右下2.01px**；全渲染 **右3.74 / 下5.22 / 上5.19 / 右下5.20px**；横向≤0.71px → 在放宽目标内。证据：[UI-FOLLOWUP-11](evidence/UI-FOLLOWUP-11-2026-12-26-015f2/README.md)、[TASK-015F-2](tasks/TASK-015F-2.md)。**待架构师 015F-2 正式审核；015F-3 未启动；用户验收未开放；不 push；生产默认/015H 不变。**

> **2026-12-26 01:02 TASK-015F-1 v3 通过；TASK-015F-2 已授权进行中（P0；用户验收未开放）**：015H 后用户确认“不抽搐了”但步态仍不自然 → 架构师 23:27 判 015I 不通过，启动 TASK-015F（[TASK-015F](tasks/TASK-015F.md)、[UI-FOLLOWUP-10](evidence/UI-FOLLOWUP-10-2026-12-25-gait/README.md)）。015F-1 v1 暂不通过 → v2 同频4步/秒校准/接触点数据 → 确认 **A=64px/s+C32**（3.51px≤4；B6.11/C9.60 超标，不再试）→ v3 局部九帧修正（row0不动；row1后腿−2；row2+1；row3−1+抬摆腿；row4降抬脚；row5后腿−1；row6上身下移2px；row7+1+抬摆腿；row8支撑脚+3）+ 对称重测：左右接触点全中 **29.5/25.5/21.5/17.5/13.5**；边界旧A 2.33/4.26→v3 **1.31/1.72px（理论0）**，全渲染旧5.51/7.46→v3 **3.85–4.65px**；12.8s review + 4.4s纯正常画面；**120文件/853项**、tsc0、validate3/3、H01–H12 + A@144Hz；H5 60fps、rows1..8、zeroIdle0、反向连续。→ **架构师 01:02 最终验收 `015F-1 v3 通过`（F01–F12右向原型；F10待后续；F08 A方案；接受4.65px≈一帧4px漂移）**，**正式授权 TASK-015F-2**：正面↓/背面↑/右下斜向↘（27新姿态+右9=36；不重设右向；64/32；转向保相位；二维脚部防漂移/透视/遮挡/重心）。**015F-2 进行中；015F-3 未启动；用户最终验收等待完整八方向集成、暂不打扰用户；生产默认仍192；未commit/push。**

>

> **2026-12-25 21:20 TASK-015H（架构师 20:52 定位/授权；IMPLEMENTED_PENDING_REVIEW）**：用户 19:57 暂停猜改，录 44.9s 60fps H5 诊断片 + 图集交架构师 → 逐帧确认“零运动子步渲染帧误判停止并重置步态/相位”（3.43–3.57s 两次切站立帧）；**不换素材、不改速度**。修复动画时钟与运动子步解耦（显式 locomotion/stepDistance/逐子步路径累计/撞墙 2 子步确认/反向不重置）、固定步渲染插值（renderPosition prev/curr/alpha）与镜头同源、传送/暂停显式重置；新增 H01–H12 共 13 项测试（全量 118 文件/841 项，tsc 0，validate 3/3）；H5 同脚本 before/after 对照 24.7s×2 + trace（零子步+速度状态误判 idle 0）。详见 [TASK-015H](tasks/TASK-015H.md)、[UI-FOLLOWUP-9](evidence/UI-FOLLOWUP-9-2026-12-25-015h/README.md)、[UI-FOLLOWUP-8](evidence/UI-FOLLOWUP-8-2026-12-25-motion-video/README.md)。**待用户亲自试玩确认**；未 push。
>
> **2026-12-25 19:36 最新状态（用户反馈，未解决）**：用户：“**人物移动还是有问题**”，并要求把当前文档/进度/开发方式/需求完整记录给别的 AI。本轮只记录、未改代码。先读 **[交接文档](HANDOFF-2026-12-25-1936.md)** 与 [UI-FOLLOWUP-7 反馈留档](evidence/UI-FOLLOWUP-7-2026-12-25-move-rework/README.md)。**015A/B 与 015E 移动验收 = 未通过/需返工**；下方“015A–E 已完成/H5 已补录”是开发记录，不是验收结论。已发现“0 子步帧把步态重置 idle”的数据异常（未修，待验证是否主因）。
>
> **2026-12-25 14:30 TASK-015A/B/C/D 已实现 + 015E 部分实机 — 等待用户验收；未 push**
> - 015A 固定 60Hz 子步/模拟输入/swept AABB 滑动；015B 实际位移步态/朝向迟滞/只读 trace；015C CameraRig follow/free/layout、空白拖拽/IJKL/F/手形镜头、小图与装修观察余量；015D open/closing/closed、停新客且订单/预留/收银继续、排空才 closed、**非暂停装修**（移除 editor 暂停令牌，interactionMode 屏蔽玩家而非世界）、HUD 营业管理与 OPEN 装修二选一、**存档 v6**（layout v2，旧档补 open，closed 未排空拒绝）。详见 [TASK-015A](tasks/TASK-015A.md)、[TASK-015B](tasks/TASK-015B.md)、[TASK-015C](tasks/TASK-015C.md)、[TASK-015D](tasks/TASK-015D.md)、[TASK-015E](tasks/TASK-015E.md)。
> - **检查**：`vitest` **117 文件 / 828 项全过**；`tsc -p tsconfig.core.json --noEmit` 0；H5 真实键盘 trace+GIF、镜头拖拽/IJKL/F、营业管理→打烊→真实等待排空→装修中真实等待 10 游戏分钟（paused=false）→取消/开门/取消打烊、真实备货→员工收银 served 0→1、在途 reserved 订单打烊后仍完成收银 served 2→3 再 closed（wallet 86700→87150）；`errors=[]`。证据 [UI-FOLLOWUP-6](evidence/UI-FOLLOWUP-6-2026-12-25-move-camera/README.md)。
> - **015E 补录（自动轮）**：旧版 a9204fc 同输入重录并排 GIF（before/after）；真实摇杆三档/连续角/贴墙滑动；主角 vs 顾客同屏 GIF；三场景+1280×559 镜头；完整闭环 closed→加灯+拖零食货架→确认（价 150→158、`SAVE_OK`）→刷新继续→开门→真实等待 served 0→1、钱包 86100→87000、库存 100→97，首笔成交为移动后零食货架 item_biscuit×3（access 248,310）。
> - **未做/限制**：跨日真实等待工资/房租未做；四向撞角/窄通道 H5 未单录（单测覆盖）；1280×559 未重放整条经营闭环；015F/015G P1 pending；无微信真机。**未 push**。


> **2026-12-25 03:45 TASK-011B/C/D/E + 012E — 已实现；H5 实测完成；等待用户验收；未 push**
> - 011B 店内装修（统一编辑器“店内”tab/添加拖动旋转删除撤销/红框阻止确认/撤销不误删/确认自动保存/取消回滚）；011E 干净底图+9 模块美术（QA 184/184）；011C `StoreAccessibility`（10 类可达性 issue）+ `DynamicCustomerRoute`（默认 1396 点/2598 边、旧 canonical 边保留）+ 提交/读档派生有效区域/路线 + `updateRoute` 在途重规划 + 恢复队列校验修复；011D 暖灯/花架/绿植局部增益→报价/咨询/锁价/收银/UI 全链（¥1.50→¥1.58）；012E 外摆吸引力/首购意愿 → 生成/首购策略（默认 +13%，封顶 +15%/+5%）。详见各任务文档与 [证据 README](evidence/UI-FOLLOWUP-5-2026-12-25-modular/README.md)。
> - **检查**：`vitest` **114 文件 / 809 项全过**；`tsc -p tsconfig.core.json --noEmit` 0；`validate:content` 3/3；H5 43/43 检查、`errors=[]`、19 张截图（真实鼠标拖动/红框拦截/刷新继续/外摆/顾客在途重规划/取消回滚）。存档仍 v5 / layout v2。
> - **未做**：H5 顾客结算窗口 `served=0`（由 Node 集成锁价/结算测试覆盖）；1280×559 本轮编辑器重拍；无微信真机；价格页拟设零售价/毛利与部分装饰纯外观为已知限制。**仍为 IMPLEMENTED_PENDING_REVIEW；未 push**。


> **2026-12-24 TASK-009E / 009F / 010A / 010B / 010C / 009G — 已实现；H5 实测已补（解锁后），仍余项待补；架构师 20:39 确认 TASK-009G 可交付；未 push**
>
> 架构师 2026-12-23 深夜修订/授权：用户反馈“人物移动动画完全没有”→ **TASK-009E（P0）**；随后按序执行 **TASK-009F**（美术一致性与可读性收尾）→ **TASK-010A**（世界天气系统）→ **TASK-010B**（四季与昼夜视觉）→ **TASK-010C**（天气/季节经营联动 + 事件合法影响天气 + TUNING）。2026-12-24 08:20 用户反馈“购买和上架商品的 UI 也不好”→ 实机 7 张现状图发 Codex → 19:26 架构师回复 **TASK-009G 商店采购与货架管理 UI 收尾**规格 → art-polish 实现 + 12 张 after H5 截图/真实点击复核。桌面解锁后 19:30 起补齐 009E 连续帧 GIF/顾客步态、009F/010A/010B/010C H5 实机证据。不中途要求用户验收、允许本地提交、不 push。
>
> | ID | 任务 | 状态（截至 2026-12-24 晚间文档口径） | 记录/证据 |
> |---|---|---|---|
> | TASK-009E | 八方向角色动画（P0）：六套 384×360（8×5）动画图集、位移/时间驱动控制器、顾客 glide/独立相位、暂停冻结 | **已实现；H5 玩家真实键盘/连续帧已实测**：锁屏前 + 解锁后 19:30 303 帧/5.088s 录屏→76 帧 GIF，覆盖玩家 D/D+S/停/A/W 与顾客自主步态/独立相位（AN07/08/14 补证）；仍余微信真机/性能、`up_right` 镜像取舍待确认 | [TASK-009E](tasks/TASK-009E.md)、[证据](evidence/TASK-009E/README.md)；提交 `e4e6ba69` |
> | TASK-009F | 像素美术一致性与可读性：商品图标接入采购/货架/库存、暖木金像素摇杆/交互按钮、`WorldDepthOrder`；HUD 只读复核未改 | **已实现；H5 补证**：库存 10 商品真实 32×32 图标无重叠、像素摇杆/键帽在新游戏实图可见（与 009E/010B 共存）；采购/货架图标在 009G after 图复验；仍余触摸拖拽、窄屏回退、HUD 小屏、层序实机目检 | [TASK-009F](tasks/TASK-009F.md)、[证据](evidence/TASK-009F/README.md)；提交 `1196b134` |
> | TASK-010A | 世界天气系统：6 天气、独立 xorshift32-v1 天气流、精确 2 日预报、合法影响 API/适配器、规则资源+回退、统一存档 v3 与 v1/v2 迁移 | **已实现；H5 补证**：Creator 导入 `weather_rules.json`/手写 meta，H5 读取规则无回退；冬季 day84 当前 `cloudy`、预报 `light_rain → snow → cloudy`；自然推进 85 日；六天气均驱动 010B 视觉；仍余手动 UI 存档→刷新专项、旧 v1/v2 H5 夹具迁移、暂停/后台冻结页面级专项 | [TASK-010A](tasks/TASK-010A.md)、[证据](evidence/TASK-010A/README.md)；提交 `1196b134` |
> | TASK-010B | 四季与昼夜视觉（纯表现层）：pixel-v3 11 PNG、`WorldEnvironment` 纯解析、`EnvironmentVisualView` 季节 patch/色罩/粒子、缺图回退 | **已实现；H5 补证**：11 张 1280×720 覆盖四季×三场景、四时刻、六天气；冬季 day84 自然 `snow` 自动保存（`lastProcessedMinute 122163`、`windowSequence 387`）→`tryLoad` 成功→刷新继续显示冬季雪景；仍余手动 UI 存档、旧 v1/v2 迁移、高楼/移动端、真机；`heat_shimmer`/`snow` 稀疏为已知视觉限制 | [TASK-010B](tasks/TASK-010B.md)、[证据](evidence/TASK-010B/README.md)；提交 `1196b134`/`51ee5d33` |
> | TASK-010C | 天气/季节经营联动 + 事件合法影响天气：`weather_business_rules.json` TUNING、唯一复合策略 `WeatherSeasonCustomerDemandPolicy`、`weather_override`（第 7 效果）+ `EventWeatherInfluenceAdapter` 对账；存档仍 v3 | **已实现；Node 自动化 24 项新增（天气专项 13 文件 119 项）**；**H5 仅验证 v3 天气默认推进/恢复；未实机验证 `weather_override` 起止的环境/经营可见变化、14 日经济/费用覆盖与 TUNING 平衡**（既有 `MultiDayBusinessSimulation` 不经新策略）；`weather_business_rules.json` 随默认推进加载正常 | [TASK-010C](tasks/TASK-010C.md)、[证据](evidence/TASK-010C/README.md)、[DATA_SCHEMA](DATA_SCHEMA.md) 末节、[ARCHITECTURE](ARCHITECTURE.md) §18.5；提交 `d197df3`/`83a24e4`；ADR-038 |
> | TASK-009G | 商店采购/补货/定价 UI 收尾（架构师 19:26 续审规格）：暖木深青/金/薄荷/珊瑚 token、统一滑块、单行摘要、7 分类一行、42/36px 行、固定编辑抽屉、独立购物车、空/满态分层、定价信息卡+操作分层、compact 1280×559 | **已实现；H5 12 张 after + 真实点击实测完成（`errors=[]`、`rowShift=0`、`summaryOverlapsCart=false`）**；修复 `ShopFilterBar` chip 缺 `UITransform` 致真实点击 TypeError、摘要被购物车遮挡；40 新增测试（3 文件）；**P1/未做**：改前改后并排图、滚动/拖拽 H5 断言、库存/收银逐状态重拍、微信真机；009G 提交 `948710dd`；20:39 架构师确认可交付（非阻塞 P1：列表 clipRect、compact 滚动断言、其他页补拍） | [TASK-009G](tasks/TASK-009G.md)、[证据](evidence/TASK-009G/README.md)（12 张 after + `capture-measure.json`）、改前图 `evidence/UI-PURCHASE-SHELF-2026-12-24/`、ADR-039（[DECISIONS](DECISIONS.md)）、[ARCHITECTURE](ARCHITECTURE.md) §18.7 |
>
> - **TASK-008E-FOLLOWUP（2026-12-24 21:20–21:30，用户新反馈保存失败提示）**：场景切换后 `ShopUiController` 重建而 runtime 账本仍含 UI 发出 ID → 新 controller 序号归零 → 自动保存 `INVALID_UI_SEQUENCES` 并显示“保存失败”。已修：runtime 跨场景 UI 序号高水位（remember 逐字段 max / resolve live→restored），场景初始化、onChanged、scene_exit、saveNow 同步；H5 采购→回店→补货→收银台复验全 saved、无失败文案、errors=0；新增 `SceneTransitionUiSequences.test.ts` 4 项；全量 **87 文件 550 项**。详见 [TASK-008E-FOLLOWUP](tasks/TASK-008E-FOLLOWUP.md)、[证据](evidence/TASK-008E-FOLLOWUP/README.md)。
> - **TASK-009H（2026-12-24 21:40–22:47，P0，用户反馈）**：匀速 glide 102.4px/s 消除顾客冲刺；脚底文字→8状态头顶24×24图标；世界-space 收银进度条（收银台前沿 y=160，金条≥80%，完成闪光180ms）；HUD 金额处 +¥ 收款反馈（completedCount/getLastResult 一次性，700ms）；H5 实机验证并修复 lastResult 接线/进度条压字。证据 [TASK-009H](tasks/TASK-009H.md)。
> - **TASK-009I（2026-12-24 21:43–22:47，P1，用户反馈）**：14张 2px 粗像素世界美术默认启用（角色/商品/季节patch/场景），原素材保留；`?pixelStyle=detailed` 可回退；H5 同存档对比验证。证据 [TASK-009I](tasks/TASK-009I.md)。
> - **检查口径**：全量 `vitest` **94 文件 588 项全部通过**（009H/009I +7 文件/38 项；008E-FOLLOWUP +1 文件/4 项；此前 86/546；009G：+3 文件 +40 项；历史 009E 合并 62/325、009F+010A+010B 合并 80/480、010C 完成 83/506 保留）；`typecheck:core` exit 0；`validate:content` 3/3。H5 证据提交 `c80efba0`；010C 提交 `d197df3`/`83a24e4`；009G 提交 `948710dd`。
> - **H5 已实测（解锁后补证）**：009E 连续帧 GIF/顾客步态/独立相位；009F 库存 10 商品图标 + 像素摇杆键帽（新游戏实图）；010A/B 六天气×四季×昼夜 + 85 游戏日推进 + 冬季 `snow` v3 自动存档→刷新继续；010C 仅默认推进（不含 14 日平衡/事件 override 实机）；009G 12 张 after + 真实点击复核。
> - **仍待补/未做**：微信小游戏/真机；旧 v1/v2 档 H5 夹具迁移专项；手动 UI“存档→立即保存→确认覆盖→刷新继续”H5 专项；010C `weather_override`/TUNING 经济效果实机与 14 日平衡；009F 触控拖拽/窄屏回退/HUD 小屏/层序目检；009G 改前改后并排图、滚动拖拽 H5 断言、库存/收银逐状态重拍；Event Studio 仍未支持 `weather_override`。**未 push；用户最终验收未进行**。
> - **状态口径**：代码/自动化与已列 H5 实测完成；**不再笼统写“全部 H5 待补”**，也**不宣称全部 H5/真机通过或用户验收**；009G 提交 `948710dd`；Codex 20:39 回传已确认 TASK-009G 可交付（见 [TASK-009G 证据](evidence/TASK-009G/architect-confirmation-2026-12-24.md)）。详见 [Codex 评审 2026-12-24](reviews/CODEX-REVIEW-2026-12-24.md)、[ARCHITECTURE](ARCHITECTURE.md) §18。

> **2026-12-23 TASK-008E + TASK-009A–D（IMPLEMENTED_PENDING_REVIEW：代码/自动化/H5 实测/Codex 阶段评审完成；等待用户统一验收，未 push）**
>
> 用户 2026-12-23 授权批次：① 修 H5 存档“一直显示保存错误”；② 真实原创像素风美术替换灰盒并实际接入 Cocos；③ 新增独立事件生成器 Event Studio 与游戏内事件系统，先给 Codex 架构师看阶段成果并吸收建议，全部完成后统一验收；不 push；允许本地提交/原创素材/新增事件工具与运行时；禁止微信/模拟器/真机/任意脚本事件；原有 250 测试保留。
>
> | ID | 任务 | 状态（截至 2026-12-23 文档编写） | 记录/证据 |
> |---|---|---|---|
> | TASK-008E | 存档保存错误修复：安全门禁精细化、7 阶段诊断、经营弹窗叠加存档 | **IMPLEMENTED_PENDING_REVIEW**（自动化 45 项 + H5 实测：手动/覆盖/弹窗内/玩家在台空闲/旧档恢复保存均通过；用户现场根因见证据） | [TASK-008E](tasks/TASK-008E.md)；证据 `docs/evidence/TASK-009/` |
> | TASK-009A | 原创像素美术包 pixel-v1（3 场景、6 角色 8×2 帧、6 头像、13 图标、7 UI、商品图集） | **IMPLEMENTED_PENDING_REVIEW**（36 PNG / 258 校验 0 失败；H5 实图已产出） | [TASK-009A](tasks/TASK-009A.md)、[ART-STYLE-GUIDE](art/ART-STYLE-GUIDE.md)、[ASSET-CATALOG](art/ASSET-CATALOG.md) |
> | TASK-009B | 独立纯静态 Event Studio（编辑/校验/预览/导入导出/隔离试跑） | **IMPLEMENTED_PENDING_REVIEW**（56 schema + 27 浏览器检查；3 截图；Codex P0 验收点已核） | [TASK-009B](tasks/TASK-009B.md)、[tools/event-studio/README.md](../tools/event-studio/README.md) |
> | TASK-009C | 世界事件运行时：白名单契约、确定性调度、六效果真实读取、统一存档 v2 | **IMPLEMENTED_PENDING_REVIEW**（H5 三示例触发/到期/恢复/跨存档；独立迁移函数 + 重叠到期测试；随机流独立性登记为限制） | [TASK-009C](tasks/TASK-009C.md)、[EVENT-SYSTEM-DESIGN](events/EVENT-SYSTEM-DESIGN.md)、[制作指南](events/EVENT-AUTHORING-GUIDE.md) |
> | TASK-009D | 像素美术实际接入 Cocos + 事件表现整合 + 逐项回退 | **IMPLEMENTED_PENDING_REVIEW**（H5 场景/角色/HUD/弹窗/标题/事件横幅实图；缺图回退代码保留但未做删资源回归） | [TASK-009D](tasks/TASK-009D.md)、`docs/evidence/TASK-009/` |
>
> - **编号说明**：本轮 009A–D 按 2026-12-23 用户授权/主代理拆分使用（009A 美术包、009B Event Studio、009C 事件运行时、009D 接入与整合）；2026-12-18 长期路线中“009A 世界事件基础引擎 / 009B 动态市场 / 009C 天气 / 009D 商品生命周期”的早期占位**不再按原细项实施**；长期 010–012（生活/关系剧情/存档迁移）仍为后续规划，不自动授权。下方旧编号表/历史状态句保留为历史记录。
> - **最终检查**：主代理 2026-12-23 23:12 实测 `typecheck:core` 0、`test:core` **58 文件 310/310**（原 250 项全部保留）、`validate:content` 3/3；Event Studio `node --test tests/schema.test.js` 56/56、浏览器冒烟 27 项 PASS（工具实测）；美术 manifest 36 PNG / 258 校验 0 失败；H5 实测证据 12 张 + Event Studio 3 张见 [docs/evidence/TASK-009/README.md](evidence/TASK-009/README.md)。
> - **Codex 阶段评审**：已发阶段报告+截图，回复“方向正确、允许最终收尾，不需要推翻现有实现”；按建议补独立迁移函数/重叠到期测试/HUD 字号/资产目录+制作指南+完整示例文档；未采纳随机流独立（登记技术债）、未单独 1400×600 截图。详见 [Codex 评审记录](reviews/CODEX-REVIEW-2026-12-23.md)。
> - **未做/限制**：微信小游戏/模拟器/真机、push；Event Studio 与运行时边界校验差异保留（运行时最终关卡）；按钮4/图标8/头像/商品图集加载未消费；缺图回退未做删资源 H5 破坏性回归。证据见 [docs/evidence/TASK-009/README.md](evidence/TASK-009/README.md)。等待用户统一验收，不标 DONE。

> **2026-12-20 FINAL-01–07 收尾（最新口径）**：按架构师验收结论完成 V0.2 Alpha 交付前最后检查：**FINAL-01** H5 实点“回应最早一条”（pending 1→0、answered 1→2、目标顾客 browseUntil +6）；**FINAL-02** 顾客排队后取消订单离店，咨询在 closedAt=632（未到 expires=634）即 expired，answer/answerOldest 均 null；**FINAL-03** 自动保存改 **60 游戏分钟**、`ShopView` 操作/升级成功/场景初始化完成/离台/后台/卸载前请求、1.8s 冷却合并（H5：59 分钟不写、60 分钟写；5 次连续请求仅 2 轮落盘）；**FINAL-04** 玩家在台阻止手动保存，Escape 离岗后 57 分钟即写盘（不等待 60）；**FINAL-05** 员工在途收银存档→关页重开继续同一订单/计时，只结算一次；**FINAL-06** 新增 [v02-alpha-save.json](../tests/fixtures/save/v02-alpha-save.json) + 校验/恢复测试；**FINAL-07** typecheck 0、**49 文件 250/250**、validate 3/3。D07 满货架补货按钮/滑条已真正禁用。证据 `docs/evidence/TASK-FINAL/`，详见 [TASK-FINAL-008D-012A](tasks/TASK-FINAL-008D-012A.md)。仍 **IMPLEMENTED_PENDING_REVIEW**，等待制作者 V0.2 Alpha 人工试玩；不进入 TASK-009A，未 push。
> **2026-12-20 TASK-008D + TASK-012A（上一轮实现记录）**：连续完成 D01–D09 经营体验收尾与最小统一存档，均 **IMPLEMENTED_PENDING_REVIEW**。008D：咨询绑定真实在店顾客、每位最多一条、12分钟过期、离店即失效、回答延长浏览/耐心；调试入口收进“调试”菜单；引导首次成交后消失；货架“补货/定价”独立页签与满货架提示；新增120%/100%/80%价格对照。012A：单存档位+上一份有效备份，开始/继续、手动保存+覆盖确认、初版5分钟→FINAL-03改60分钟自动保存（1.8s合并）、损坏/不兼容提示与备份回退、完整 GameSession/导航/经营/顾客/收银/员工/费用/咨询快照及 UI ID 序号。自动：typecheck 0、**49 文件 250/250**、validate:content 3/3；H5 实图见 `docs/evidence/TASK-008D/`、`docs/evidence/TASK-012A/`。详见 [TASK-008D](tasks/TASK-008D.md)、[TASK-012A](tasks/TASK-012A.md)。006B–008D 仍待人工验收，不提前改 DONE；微信/真机未验证，未 push。

> **2026-12-20 TASK-008C（上一轮口径）**：V0.2 Alpha 经营界面收尾/经营账单/完整经营验证已实施并回传报告，**IMPLEMENTED_PENDING_REVIEW**。FIX-01 已修采购标题重叠、多商品购物车叠行、咨询条遮挡与收银活动/矮屏重叠；FIX-02 在正式收银台增加“经营账单”页签（下一次工资/房租、状态、宽限、手动补缴复用统一费用事务）；新增14营业日×12种子模拟测试。按指令只做小范围 TUNING（工资/房租各¥10/日，学生/普通居民/节俭型价格容忍度下限修正），调参后12种子14日均成交27.5、净收益+13.6元/日、期末钱包¥1044.1、无逾期/0负余额（12/12结清）；旧TUNING 12/12 D6逾期。详见 [TASK-008C](tasks/TASK-008C.md)、[PLAYTEST-003](playtests/PLAYTEST-003-V0.2-ALPHA-GUIDE.md)、[经济分析](design/ECONOMY-BALANCE-V0.2-2026-12-20.md)；证据图在 `docs/evidence/TASK-008C/`。**006B–008C 全部仍待人工验收，不提前改 DONE**；微信平台/真机/正式性能仍暂缓未验证。此注覆盖下面历史状态句。

版本：0.2.0-planning（2026-12-18 试玩复盘修订）
状态：M0/M1 TASK-001A/B/C、002/003/004/005/006/006A/007A 已验收 **DONE**。TASK-007B 已授权但未实施，现按2026-12-19第二轮试玩复盘**暂缓**；当前优先 **TASK-006B 基础体验重构（IN_PROGRESS）**，完成后回 TASK-007B，007C/D/后续不提前授权。Git已明确授权合理本地阶段提交，禁止推送/发布。

> **2026-12-20 macOS 接管（最新口径）**：TASK-MAC-001 环境接管检查已由架构师接受为 **DONE**，详见 [TASK-MAC-001](tasks/TASK-MAC-001.md)。历史授权连续实现的 TASK-006B、007B、007C、007D、008、008A、008B 与后续 TASK-008C 在当前任务表中均为 `IMPLEMENTED_PENDING_REVIEW`（不是 DONE）；其余长期规划仍不自动授权。上面的旧状态句与下方旧编号表为历史文本，以本注与任务表的最新记录为准。

## 1. 里程碑

| 里程碑 | 交付 | 出口标准 |
|---|---|---|
| M0 | 规范、目录、真实工程、独立测试与平台冒烟 | 工程由实际 Cocos 生成并可运行；基础脚本/测试；空项目H5及微信构建测试（工具未齐标BLOCKED） |
| M1 | V0.1灰盒可玩原型 | MVP.md 的闭环；单元/集成/人工验证，保存恢复 |
| M2 | 生活体验垂直切片 | 开场完整叙事、七章引导中的可玩内容、一条街区的统一像素美术、少量动态事件 |
| M3 | 小县城世界 | 更多街区/NPC、社会关系、完整天气四季、基础载具、店铺扩建和时令商品 |
| M4 | 发布候选/后续内容 | 公交、多员工/更高店铺等级、更多剧情、性能/平台兼容与真实审核准备 |
| 未来 | 大型商超及连锁、编辑器、其他平台 | 按运营需求逐项评审，不保证首发包含所有长期功能 |

不要以期望交付时间代替验收。微信正式审核及主体、备案、资质、商业化要求需发布阶段按最新官方规则确认；程序不能自动申请资质、使用假AppID或代用户发布。

## 2. M0 已完成任务（TASK-001A；工具齐备后完成 B/C）

| ID | 任务 | 依赖 | 状态 |
|---|---|---|---|
| TASK-001A | 读取七个输入文件、确认工作区、建立仓库和文档布局、记录环境、建立基础检查（可运行则验证） | 用户工作区 | DONE |
| TASK-001B | 通过实际 Cocos Creator 创建2D项目、锁定实际版本、导入/合并并验证资源和元数据 | A + Cocos 安装 | DONE（架构师已验收真实工程接入、Editor、H5 与独立检查） |
| TASK-001C | H5预览/微信小游戏空场景构建，记录安装和真机操作步骤 | B + 微信开发者工具 | DONE（架构师已验收 Cocos 构建与开发者工具编译/模拟器显示；真机未验证，留作后续待办） |

A 的验收：源文档无丢失；目标目录与Git（如果已有则复用）清楚；README、DECISIONS、任务记录、ignore；检测环境及清晰阻塞，没有伪造场景或工具；独立验证路径可运行则提供真实输出。默认停在 A/M0 初始化报告，不擅自进入业务开发。B/C 在用户安装工具后执行；如环境已齐、且用户明确授权可连贯验证，但仍不能实施后续业务任务。

## 3. M1 按依赖推进（当前已授权至 TASK-003，完成后等待架构师审查）

| ID | 任务 | 依赖 | 核心交付 |
|---|---|---|---|
| TASK-002 | 统一逻辑时钟与会话、确定性随机、基础端口 | M0 | DONE（架构师 2026-12-17 审查通过；统一时钟、日历、暂停、会话快照、确定性随机、Cocos 接入与调试 HUD） |
| TASK-003 | 灰盒移动、输入、碰撞、镜头、交互与三场景切换 | 002 | DONE（架构师 2026-12-17 审查通过；三真实场景、统一输入、扫掠矩形碰撞、镜头/HUD 响应式适配、类型分发交互、会话保持切换；65 测试与 H5/微信模拟器实测。两项回归要求纳入 TASK-004：最终构建后台/失焦/输入清理测试、切换未完成时位置不可存档） |
| TASK-004 | 配置注册、内容加载与数据校验系统 | 002 | DONE（架构师 2026-12-18 审查通过；manifest+7 集合真实 JSON、纯 TS 校验/只读注册表、Cocos resources 适配与加载失败界面；地图迁移；10 商品/4 类别/1 供应商/2 设备/2 等级；83 测试、validate:content、H5 全路线/后台/失焦通过；微信启动/内容版本通过，最终构建触摸全路线平台回归转入 TASK-006 统一补测） |
| TASK-005 | 货币、库存、账本、采购及销售结算系统 | 004 | DONE（架构师 2026-12-18 审查通过，会计口径确认无需返工；纯 TS Money/Wallet/Ledger/InventoryContainer/ShopEconomy + 7应用用例、shops.json、采购/转移/改价/预留/取消/beginServing/结算、BigInt/整分成本分摊、草稿事务/幂等、独立快照v1、GameRuntime同实例+只读HUD；E01–E30、123/123测试、H5实际启动/切场景、微信最终构建00:50:15 success；微信实际交易/BigInt运行验证转TASK-006统一补测） |
| TASK-006 | 商店经营交互与首个可玩原型 | 003,005 | DONE（技术审查通过且完成首次人工试玩；原138测试/H5/微信BigInt完整闭环；反馈转TASK-006A；见TASK-006.md） |
| TASK-006A | Alpha 试玩反馈修复与经营体验优化 | 006 | DONE（架构师2026-12-18正式验收；长期归档/实时反馈/统一数字编辑/混合库存语义/核心回归/159自动化/H5通过；制作者人工复测“基本上没问题”接受，不再重复短时试玩；微信逐项自动触摸注入仍技术债，不记全部微信通过；见TASK-006A.md） |
| TASK-007A | 顾客核心模型与自主购物决策 | 005,006A | DONE（架构师2026-12-18正式验收；171/171、H5实际运行；微信动态展开缺口保留；见TASK-007A.md） |
| TASK-006B | 第二轮试玩基础体验重构：八方向/路程/两级分类/库存视觉/双栏采购/补货定价/一键补货/紧凑HUD | 007A | IMPLEMENTED_PENDING_REVIEW（核心实现/191测试/H5实测；部分UI打磨与微信触摸验证待审，见TASK-006B.md） |
| TASK-007B | 顾客进店、移动、真实预留、FIFO排队 | 007A/006B | IMPLEMENTED_PENDING_REVIEW（连续授权实现/测试；灰盒表现与微信接待实测未齐，详见TASK-007B.md） |
| TASK-007C | 真实收银、支付方式、服务计时 | 007B | IMPLEMENTED_PENDING_REVIEW（真实收银/连续服务/扫码回落已实现并经测试与H5入口实测；完整人工试玩待审，详见TASK-007C.md） |
| TASK-007D | 咨询、经营反馈与需求平衡 | 007C | IMPLEMENTED_PENDING_REVIEW（动态需求/类别倍率/经营统计/玩家与员工咨询已实现；多日平衡实验与完整试玩待补，详见TASK-007D.md） |
| TASK-008 | 员工任务、离屏营业、基础经营 | 007,002 | IMPLEMENTED_PENDING_REVIEW（年轻店员/统一收银互斥/自动补货/咨询/留店占位/独立快照已实现；玩家外出留店持续经营实测待补，详见TASK-008.md） |
| TASK-008A | 工资、房租、宽限、费用与净收益 | 008 | IMPLEMENTED_PENDING_REVIEW（费用账本事务、周期账单、自动支付/宽限/逾期保留/净收益与报告已实现；独立提醒/手动支付及完整多日试玩待补，详见TASK-008A.md） |
| TASK-008B | 街边小卖部→社区杂货店成长与扫码解锁 | 008A | IMPLEMENTED_PENDING_REVIEW（原子升级、条件/资金/账本/幂等/解锁扫码/扩容/报告按钮已实现；升级后真实接待与完整试玩待补，详见TASK-008B.md） |
| TASK-008C | V0.2 Alpha 界面收尾、经营账单、完整经营与平衡验证 | 008B/MAC-001 | **IMPLEMENTED_PENDING_REVIEW**（FIX-01/FIX-02、TEST-01~05、12种子×14日模拟、H5实图与试玩指南完成；006B–008C 待人工验收；详见TASK-008C.md） |
| TASK-008D | 经营体验收尾：咨询生命周期、调试收纳、HUD、货架分页与价格对照 | 008C | **IMPLEMENTED_PENDING_REVIEW**（D01–D09 实现；FINAL-01/02/03/04/07 收尾；49文件250/250、H5实图；待人工验收） |
| TASK-012A | 最小统一存档：单档+上一份有效备份、手动/自动保存、恢复校验 | 008C/008D | **IMPLEMENTED_PENDING_REVIEW**（统一快照、槽位/备份回退、开始菜单与存档UI、16项保存测试、FINAL-03/04/05/06 收尾、H5实测；待人工验收） |
| TASK-009 | NPC 日程、基础对话与双向关系 | 004,003,008 | 四角色与确定性日程 |
| TASK-010 | 通用条件、效果、任务和事件解释器 | 009,005 | 分支、安全校验、幂等效果 |
| TASK-011 | 首批任务链与动态遭遇（晴雨、季节） | 010,002 | 五个教学目标、一事件有后果 |
| TASK-012 | 存档快照、恢复、校验迁移、备份 | 002–011 | 最小统一存档 TASK-012A 已实施（IMPLEMENTED_PENDING_REVIEW）；后续版本迁移/多档等仍按规划后置 |
| TASK-013 | 端到端分辨率、H5/微信、试玩与平衡 | 012 | MVP验收表、真实运行记录 |

任务编号是追踪机制，不表示每项只需一次提交。需要拆分可新增后缀，如 007A/007B，记录依赖变更与理由。TASK-001A/B/C 的实测与验收记录见 docs/tasks/；尚无真机通过记录。

### 2026-12-18 长期路线修订（CONFIRMED方向，尚未实施）

旧编号保留历史记录；本次修订以扩展编号和明确优先级覆盖后续规划：TASK-006A（当前体验优化）→ TASK-007 真实顾客（自主进店/意愿/偏好/预算/价格敏感/咨询/排队/耐心/支付偏好/放弃离店；不得只是定时销售按钮；仍不要求玩家算找零；预留市场/天气/节日/偏好入口；无员工且玩家不服务不得凭空成交；未来收银计时不能套用全局暂停）→ TASK-008 员工协助 → TASK-008A 经营费用/经济平衡 → TASK-008B 店铺成长 → TASK-009A 世界事件基础引擎 → 009B 动态市场 → 009C 天气 → 009D 商品生命周期/保质/储存/损耗 → TASK-010A 住所与基础生活（睡眠/饱腹/精力）→ 010B 小镇消费 → 010C 服饰与成长 → TASK-011A NPC/日程 → 011B 对话/社会关系 → 011C 任务/剧情 → 011D 随机遭遇 → TASK-012 系列完整存档/版本迁移（每个正式领域先定义可序列化/恢复契约；较长试玩前可做最小统一存档检查点）→ 后续交通/地图/美术/发布优化。原旧 TASK-009/010/011 等不再按旧定义解释，以新基线为准。长期示例只有 CONFIRMED/PROPOSED/TUNING 状态，本阶段 DEFERRED；详见 docs/design/。

## 4. 每项任务模板

在 docs/tasks/TASK-xxx.md 维护：
- ID、标题、当前状态（TODO/IN_PROGRESS/BLOCKED/DONE/IMPLEMENTED_PENDING_REVIEW）、日期。
- 背景/目标/前置任务与所依据文档章节。
- 明确范围与禁止事项；计划变更文件（实施完成后更新实际清单）。
- 输入输出/接口契约、新增配置/存档字段（如有）。
- 自动化验收与人工验收步骤、真实执行命令和结果。
- 已知问题、未验证与阻塞、违背假设的地方、需用户决定的问题。
- Git commit（只有实际创建才填），下一步建议。

DONE 需要达到验收，单纯生成代码不等于完成。测试通过与真机未验收要分别记录。不得将工作目录中的用户既有变更覆盖或删除。

## 5. 初始化后的工作节奏

1. 用户/策划明确一个任务，给验收标准。
2. DeepSeek 先读根 AGENTS、六文档与当前任务；查看 Git 状态和已有代码；写计划。
3. 改最小范围实现并补测试、运行实际可用检查，不为未来空造框架。
4. 汇报差异、失败和阻塞、人工操作步骤；更新任务记录/ROADMAP，必要时 DECISIONS。
5. 用户与 ChatGPT 审核代码及试玩；明确接受后进入下个任务。Git 提交按用户工作方式或授权执行，不擅自推送远程。

### 2026-12-25 街区与店面系列（架构师 6.2 Sol 极高；TASK-012A–D，IMPLEMENTED_PENDING_REVIEW）

- 编号说明：本轮按最新架构师回复使用 TASK-012A/B/C/D 表示“老城街区/真实门/店面建模/店外自定义”；与上表历史 `TASK-012A 最小统一存档` 同号不同批，历史记录保留不改。011B–011E 与 012E 仍为 P1 pending。
- **TASK-012A 老城街区地图**：IMPLEMENTED_PENDING_REVIEW（2048×1536、5 路 6 路口、固定邻居/地块、多路径 BFS、H5 实走；详见 [TASK-012A-TOWN](tasks/TASK-012A-TOWN.md)）。
- **TASK-012B 真实门/传送/批发柜台**：IMPLEMENTED_PENDING_REVIEW（4 互指门、点击/E/触摸、小上下文提示、柜台点击采购；详见 [TASK-012B](tasks/TASK-012B.md)）。
- **TASK-012C 自店/批发部外立面与内外门视觉**：IMPLEMENTED_PENDING_REVIEW（新底图+21 sprites、运行时立面/门/前坪装饰、室内回街门、QA 152/152；详见 [TASK-012C](tasks/TASK-012C.md)）。
- **TASK-012D 店外自定义 + 存档 v5**：IMPLEMENTED_PENDING_REVIEW（6 立面槽位+前坪自由模块/拖拽/旋转/红预览/取消回滚/确认保存；layout v2、存档 v5 迁移与诊断；详见 [TASK-012D](tasks/TASK-012D.md)）。
- 验证：全量 105 文件/706 项、typecheck 0、validate 3/3、H5 `town/ext/touch` errs=[]；证据 [UI-FOLLOWUP-3](evidence/UI-FOLLOWUP-3-2026-12-25/README.md)。未 push。

### 2026-12-25 音频系列（架构师 ChatGPT 6.2 Sol 极高；TASK-014A–E，IMPLEMENTED_PENDING_REVIEW / P1 pending）

- 背景：用户 01:39“告诉 gpt，让 gpt 帮你适当做一些简单的音效，还有音乐。”；已向架构师发送两轮请求，GPT 实际生成并交付源 WAV；详见 [UI-FOLLOWUP-4](evidence/UI-FOLLOWUP-4-2026-12-25-audio/README.md)。
- **TASK-014A 音频基础设施**：IMPLEMENTED_PENDING_REVIEW（Manifest/Settings/SfxVoicePolicy/AudioManager；常驻根节点、首次手势解锁、8 槽 SFX 池最多 6 并发、冷却/抢占、localStorage 设置不进存档、资源失败静默；详见 [TASK-014A](tasks/TASK-014A.md)）。
- **TASK-014B 主 BGM 与核心 SFX**：IMPLEMENTED_PENDING_REVIEW（GPT 生成 1 BGM + 8 SFX；48k stereo→22.05k mono 16-bit 离线规范化、BGM 0.30s 交叉淡化循环、峰值/RMS/接缝 QA，runtime 总 1.48MB；详见 [TASK-014B](tasks/TASK-014B.md)）。
- **TASK-014C 游戏事件接入**：IMPLEMENTED_PENDING_REVIEW（HUD 声音开关 `♪ 开/♪ 关`；门/收银/采购/补货/阻止/确认/取消/点击/存档/编辑器/暂停/后台；音频纯表现层；详见 [TASK-014C](tasks/TASK-014C.md)）。
- **TASK-014D 场景变体与环境声**：P1 PENDING（未实现；详见 [TASK-014D](tasks/TASK-014D.md)）。
- **TASK-014E 音频 QA 与平台回归**：P1 PENDING（微信真机/真耳听感/细调音量 UI 等未做；详见 [TASK-014E](tasks/TASK-014E.md)）。
- 验证（2026-12-25 02:24）：全量 `vitest` **109 文件 / 725 项**、typecheck 0、`validate:content` 3/3；H5 `audio-run.json` ok:true/errors:[]/22 步，8 事件覆盖、切场景 BGM 不重启、静音持久化、暂停/隐藏冻结恢复、compact HUD 不遮挡；证据 [UI-FOLLOWUP-4](evidence/UI-FOLLOWUP-4-2026-12-25-audio/README.md)。未 push。

- [TASK-021](tasks/TASK-021.md) 全员八向行走、经营日报、店面预览与隔离验收，待试玩评审。

- [TASK-022](tasks/TASK-022.md) 用户批准姿态图适配主角左右斜上行走。

- [TASK-023](tasks/TASK-023.md) 主角斜上头部尺寸与发型对齐。

- [TASK-024](tasks/TASK-024.md) 人物剧情编辑、请假与回访。

- [TASK-025](tasks/TASK-025.md) 店铺网格与家具经营，OpenSpec 已接入并实施，独立分支待验收（2026-12-29）。

2026-12-29 · TASK-025 · NEEDS_REVIEW：店铺网格与家具经营已在独立分支 / 18026 试玩。室内可配置网格、行列/占格/旋转/撤销/取消/确认、货架容量/品类/费用规格、付费 north_bay 扩建、前坪/立面网格、存档 layout v3 迁移与可达性前置保护已落地；全量 125 文件 / 895 项 vitest、两项 tsc 0、内容校验 3/3、工坊 56/56，真实 H5 桌面/触屏/店外 19+19+9 项通过。证据 [TASK-025 证据](evidence/TASK-025/README.md)。未微信真机；视频仅本地，未提交。

## 2026-12-30 · TASK-026A（原型）
- [等距视角与粗格空间验证](tasks/TASK-026-ISO.md)；长期员工方案见 [空间与员工设计](design/SPACE-AND-EMPLOYEE-DESIGN.md)。仅独立原型，后续 Cocos 迁移等待视觉验收。

阶段优先级（用户确认）：先完成有策略、有反馈的模拟经营，真实开放小城世界构建后置，保留长期愿景。

### 2026-12-30 · TASK-027（实施中）
用户已接受 026A 的等距视觉及自然遮挡，确认继续 Cocos Creator 3.8.8。正式迁移分 027A（真实店内表现、坐标与经营回归）及 027B（真实基础粗格、扩建与兼容迁移），先验证后合入。[TASK-027](tasks/TASK-027-ISO-PRODUCTION.md) · [粗格迁移设计](design/COARSE-SHOP-SPACE-MIGRATION.md)。保留历史入口及原存档，不提前标为 DONE。

### 2026-12-30 · TASK-028—031（已交付，NEEDS_REVIEW）
- [028 八向等距移速](tasks/TASK-028-ISO-MOVEMENT.md)：8方向实测一致86.4，触控18/18，旧档与经营8/8，核心920/920，18029/town-shop-028/ 保留。
- [029 员工真实工作](tasks/TASK-029-EMPLOYEE-PHYSICAL-WORK.md)：单员工实际去仓抱箱分批、到架才转移12件以内、到位收银；相同任务距离12→19分钟，930核心、真实桌面14/14、触控9/9、独立8/8。新粗格显式v8工作模式，18030/town-shop-029/，旧v6/v7保持原模式/入口。
- [030 几何角色原型](tasks/TASK-030-CHARACTER-APPEARANCE-PROTOTYPE.md)：5类×3稳定外观，同一绘制框架，主角/店员/NPC可选择原型；合并935核心、实际几何工作9/9、同源v8恢复/切换5/5，18030/town-shop-030/?appearance=prototype；普通路径沿用旧像素。不生成正式素材。
- [031 分类设施](tasks/TASK-031-FACILITY-CATEGORY-PROTOTYPE.md)：5类17款真实/规划区分，独立可下载HTML，3组核心及桌面/触控38/38，原正式业务未改；规划设施尚未实现相应经营效果。
- 后续优先：C2 招聘、多员工工作协作、体力与技能、经营日报与成长/平衡；新设施实际能力与可替换柜台/仓库按原型验收逐步接入；旧档主动迁移UI、店外粗格、正式素材、微信/安卓真机仍待。真实开放世界后置，先功能原型再美术。主观验收未进行，不提前DONE/归档，历史内容保留。

- [032 顾客选购/拥堵原型](tasks/TASK-032-CUSTOMER-SHOPPING-FLOW-PROTOTYPE.md) · NEEDS_REVIEW：四面岛台、普通双面货架、单双面冷柜、实际预约与选购耗时、格点独占碰撞、拥堵放弃与满意度通过独立沙盒验证；同序列宽松21完成/窄道13完成，评分49.9/46.5。9核心测试、实际桌面/窄屏触控离线验证通过，正式经营/存档不改，尚待用户验收与正式细网格多人通行设计。

- [034 装饰与局部吸引力](tasks/TASK-034-DECORATION-ATTRACTION-PROTOTYPE.md) · NEEDS_REVIEW：落地占格/附近吸引、升级零占格挂件、可换墙纸地砖、墙挂以及三个品质的音响无声覆盖与真实触达体验数据。独立原型7/7、原032回归9/9、桌面和窄屏浏览器验证；真实音源及正式经营、收费、升级/装饰资产等待后续集成。
- [033 热食/堂食/连带消费](tasks/TASK-033-PREPARED-FOOD-SATISFACTION-PROTOTYPE.md) · NEEDS_REVIEW：固定24客的独立工位、订单/原料/损耗、有限座位及真实入座连带购买；3员工0座正餐6、客单¥8.29、评分67；5座正餐15、客单¥13.67、评分95；人力不足增加堂食反亏。5组核心、桌面/触屏26/26，最近20离店统一口径。未接正式空间、真实员工/交易或存档。
- 032—034后续合并方向：先设计统一服务位、顾客旅程与预约释放、细网格人流防重叠、真实多员工调度（含制作/取餐和收银/补货）、单一库存/订单/账本，按每次完整离店统一满意度，再逐步接入冷链、堂食、装修成长和原创/授权曲目；先验收各原型，再实现正式版本。现生产仍延续029/030，旧入口/用户存档保留。

### 2026-12-30 · TASK-035—036 正式经营接入（NEEDS_REVIEW）
- [035](tasks/TASK-035-PRODUCTION-SHOP-INTEGRATION.md)：v9顾客独占路径、选购耗时/真实收银/满意度，v10装修、音响、员工 roster，v11热食真实库存/制作/标准销售订单、有限餐位与第二单连带消费，实际界面与存档；默认700分钟26到店、4成交含2热食、1真实堂食。低峰fixture完整连带4笔，默认拥堵仍导致真实失败。独立18035/18036/18037、18038剧情预览，旧入口不变。
- [036](tasks/TASK-036-EMPLOYMENT-MANAGEMENT.md)：双真实员工、可招聘和管理工资/岗位/休息、实际薪资账本、积极性/信任/体力/效率/风险、工资人物事件及独立工坊，真实双端及故事恢复取证；当前候选和人数有限，完整排班编辑待续。
- 143文件989核心通过，完整TS与14 OpenSpec strict通过，真实Creator H5构建；040之后优先真实经营平衡、路径策略/设施扩容、进一步员工与事件扩展、冷链/电费和授权或原创音乐曲目、美术统一，世界构建后置。

- [047](tasks/TASK-047-FLEXIBLE-BACKROOM.md) · NEEDS_REVIEW：正式 v21 可调后仓，真实前后场通道/顾客隔离、付费仓架/库存容量、员工实际休息位接入现有采购经营；独立新试玩而保留旧档。后续扩展至高级休息设施、逐架仓储和可选店型。
