# 《小城有间店》 town-shop

**2026-12-27 · TASK-018 · V0.2 Alpha 待试玩**

[项目现状与 13 项需求对照](docs/PROJECT-STATUS.md) · [试玩启动器](tools/试玩.command) · [采购截图](docs/evidence/TASK-018/purchase.png) · [经营截图](docs/evidence/TASK-018/checkout.png)

新档从店内开始。去市场一键进货，回店一键补货，再由自己或店员收银。采购默认显示全部，支持按分类各加 1 或 5 件，确认才扣款。主角保持 160 px/s，起步和转向沿用八方向步态。

<details>
<summary>历史交接与历次调参记录（截至 TASK-017）</summary>

> **2026-12-27 16:20 最新状态（TASK-017：采购 UI 再设计 — 精简行信息 + 右侧全库存进度条）**：用户要求左列按“图标→标签→采购价→已选”呈现、去掉无意义的缺货数量并改列“仅剩库存”，同时在“已选商品”位置列出当前所有库存条目、用进度条可视化当前库存与本次购买后的增长；并明确“先列文件”留历史。→ 已在 16:05 **先立 TASK-017 计划/文件清单并单独提交 `0eecca3`**，随后实施：①左列=图标｜名称｜采购价｜**仅剩库存 N{unit}**｜**已选 N**，采购页不再出现缺货/库存不足/库存充足字样，采购行无缺货珊瑚条/珊瑚字（选中木底金边保留）；②右列改为 **库存进度 · 已选 N种 M件**：列**全部10条库存**（不受分类筛选影响），每行 `现有 X → 购后 Y{unit}` + 进度条（**薄荷=当前库存，金色=本次购买增量**紧接向右增长；统一刻度**总容量320件**=仓库200+3×40）；normal 10条全显+图例，compact可滚动；点击任意库存行→底部抽屉编辑（原右侧 −/+/移除按钮被总览取代；抽屉10/50/满/清与清空清单仍实测可用）；③采购成功后现有库存/进度条即时刷新（如 水12/辣条4/面3 → 薄荷段16.35/5.45/4.09，购后=现有）。H5实测：缺货等字样=0、右列10条、图例/金条/购后/采购后状态/compact滚动均通过；全量 **120文件/872项**、tsc0、validate3/3。证据 [UI-FOLLOWUP-19](docs/evidence/UI-FOLLOWUP-19-2026-12-27-purchase-stock-bars/README.md)、任务 [TASK-017](docs/tasks/TASK-017.md)。未push。

> **2026-12-27 16:00 最新状态（TASK-015F-10 再提速 + TASK-016 采购“全部”列表修复）**：用户 15:30 要求“移动速度再稍微快一点”并反馈采购“全部”菜单滑动后上面空、全部条目未显示。→ **015F-10**：生产默认改 **G-160-8f-10fps**（150→**160px/s**，+6.67%；节奏不变 10fps×8帧=1.25次左右摆/秒、2.5步/秒；C=128、每帧16px、单步64px；起步0.1s；F150及E/D/C/B/A/legacy全部保留回退；`balance`/`maxSpeed`=160，fixture fingerprint=`fnv1a64:3dbda67532844d35`）；H5 实测 `getMoveSpeed()=160`。→ **TASK-016**：实测复现两个根因——①`ShopUiPrimitives.addShopScrollArea` 内容位置写成 `- offset`，滚轮/拖拽后内容向下移，顶部空36px、第10条“口香糖”永远进不来；②“全部”10项原42行高共420>无抽屉可视386，初始只显9条。修复：`+ offset` 方向；新增 `resolvePurchaseRowMetrics`，正常无抽屉时10行压缩为38px步进/36px行盒=386全显（抽屉/compact保持原行高内部滚动）；货架与采购车滚动一并验证。证据：[UI-FOLLOWUP-18](docs/evidence/UI-FOLLOWUP-18-2026-12-27-purchase-all-scroll/README.md)；任务：[TASK-015F-10](docs/tasks/TASK-015F-10.md)、[TASK-016](docs/tasks/TASK-016.md)。全量 **120文件/868项**通过、tsc0、validate3/3。未push。

> **2026-12-26 18:40 最新状态（TASK-015F-9：斜向头身协同修复；GPT 6.2 Sol 极高阶段 A 审核通过，任务关闭，重新开放试玩）**：用户反馈斜向行走“头前后动、和身子对不上、像头身分开动”，要求录视频找 GPT 分析并在其指导下改。→ 已录当前实机交 GPT（[证据17](docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/README.md)）；GPT 18:13 裁定 **TASK-015F-8 独立头部平移不通过、完整撤回**（根因：独立整头平移+颈肩不同步、y=34硬切破坏头颈衔接、屏幕X平移在45°朝向含行进轴分量造成“前后动”、摆幅过大）；**TASK-015F-9** 随即执行阶段A：恢复 `8cf08f4` 的015F-3 v2 斜向原始素材（col5/col7源列 + 按原规则镜像重建 col1/col3，coarse/manifest/QA同步；废弃 dx 并移除头摆测试）；**F 参数不变：150px/s、8帧@10fps、1.25次左右摆/秒、2.5步/秒、C120/step60**；正交四向/下半身/接触锚点/移动碰撞转向镜头/015H 全未动。回退后重录：after斜向特写14.017s/60fps、before/after同相位并排6.4s（四向各2周期、384/384匹配）、13.867s纯净正常游戏（含四斜向+正交↔斜向连续转向、0 blocked）、after 8帧联系表；运行时贴图sha=8cf08f4原素材（非缓存）。**GPT 18:36 阶段A正式审核通过：“阶段 A 通过 / 采用回退方案（不再做头摆）；不启动阶段 B”；四斜向/row3/7/循环衔接均通过，参数冻结，允许结束并重新开放试玩**。全量120文件/867项、tsc0、validate3/3。**Chrome 外观已按用户要求还原**：此前误将 Chrome 设置→外观→模式由“深色”改为“浅色”，用户明确要深色后已改回 **深色** 并关闭设置标签；系统外观保持深色未动，不再调整 Chrome/系统亮度或外观。详见 [TASK-015F-9](docs/tasks/TASK-015F-9.md)、[证据17](docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/README.md)、[GPT阶段A裁定](docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/architect-reply-after-015f9-verdict.md)。未push。

> **2026-12-26 11:15 最新状态（TASK-015F-8：斜向头部摆动修复 + 摆频1.25次/秒；直接改完，不录制）**：用户指出斜向移动“只有身子动、头部没有对应摆动”，并要求把一秒一次稍稍加快到1.2–1.3次。→ **斜向四列头部摆动修复**：仅对 up_right(col5)/down_right(col7) 的头部区域(y<34)按8帧 `dx=[0,+1,+2,+1,0,-1,-2,-1]` 横向摆动（身体/腿脚/靴/脚掌锚点/正左右背四列未动），按原规则重建镜像 down_left/up_left 并重生成 coarse/manifest/QA；修复后四斜向头部差异px/行 302–337（原113–252）、质心X摆幅3.42–4.35px（原约0.4–1.0），新增回归测试通过。**频率**：150px/s不变，8帧整周期@**10fps**→**1.25次左右摆/秒、2.5步/秒**，C=**120px**、每帧15px、单步**60px**（上版E 1Hz/C150/step75保留回退）。旧D/C/B/A/192均保留；balance仍150、fingerprint不变；未改转向/碰撞/镜头/015H；**按用户要求未录制新视频/证据**；全量 **120文件/868项**、tsc0、validate3/3。预览已切新构建：http://127.0.0.1:7456/ 。仍如实提示：现存美术步幅≈16–17px vs 单步60px，滑步仍存在（比75px略轻）。详见 [TASK-015F-8](docs/tasks/TASK-015F-8.md)、[evidence16](docs/evidence/UI-FOLLOWUP-16-2026-12-26-diag-head-sway/README.md)。未push。

> **2026-12-26 11:05 最新状态（TASK-015F-7：用户频率/速度再调 → 150px/s / 8fps / 8帧整周期 / 1次左右摆每秒 / 2步秒；直接改完，不录制）**：用户明确“不是摆动幅度，是摆动的频率：摆臂一秒摆动一次左右；移动速度再快一点，太慢了；不需要再录制，直接改完告诉我”。→ 生产默认 **E-150-8f-8fps**：速度132→**150px/s（+13.6%，比NPC快约46%）**；**回到8帧完整步态@8fps → 1个完整左右摆/秒（1Hz）、2步/秒**；C=**150px**、每帧18.75px、单步**75px**。幅度未另行调整；旧D132/C120/B84/A64/192回退保留；`balance`150；fingerprint=`fnv1a64:f915b3af5fda77fc`；未改美术/接触表/转向/碰撞/镜头/015H；**按用户要求未录制新视频/证据**；全量120文件/867项、tsc0、validate3/3。**如实提醒：现有美术每步仅≈16–17px，此参数单步需75px，滑步会非常明显**（低摆频+高移速的必然取舍）；若还要无滑步需放宽美术/帧率/速度之一。详见 [TASK-015F-7](docs/tasks/TASK-015F-7.md)。未push。

> **2026-12-26 11:00 最新状态（TASK-015F-6：用户再调 → 132px/s / 12fps / 6步秒 / 单步22px；实现+实机自测完成，直接交用户试玩）**：用户“速度再快一点，摆动频率和脚步频率再低一点”。在120版4帧步幅校准（[2,4,6,8]）基础上：**132px/s（+10%，比NPC快约29%）、12fps（−14.3%）、步频6步/秒（−14.3%）、单步22px、C44**；现有八向美术/转向/碰撞/镜头/015H不变；3个estimated锚点≤1px局部校准。实测in-page 3ms高采样、8 takes全60fps：边界2D max **6.30**（4/8方向≤4，另4方向4.09–6.30；旧通过版3.73、120版3.54）；全渲染max **12.81**；**按每帧位移归一化 边界0.57×、全渲染1.35×，仍优于旧通过版（0.93×/1.40×）**；但绝对边界未全≤4，如实说明（每帧11px+4帧切换抖动）。控制9项59.8–60fps、8/8方向、zeroIdle0、贴墙(900,798)/法线(0,-1)/跟随镜头正常；180°仍有2样本瞬态≈33ms旧非阻塞项。全量120文件/867项、tsc0、validate3/3；纯片015f6-pure-132-4frame.mp4 8.816s/59.89fps/无runtime覆盖。预览已切132/12/6可试玩：http://127.0.0.1:7456/ 。C120/B84/A64/192回退保留；未push。证据 [evidence15](docs/evidence/UI-FOLLOWUP-15-2026-12-26-gait132/README.md)、[TASK-015F-6](docs/tasks/TASK-015F-6.md)。

> **2026-12-26 09:35 最新状态（TASK-015F-5：120px/s / 14fps / 4帧步幅校准；实现+实机自测完成，直接交用户试玩）**：用户要求主角快于NPC（102.4→**120px/s**，+17%）、**14fps不随移速加快**、重新校准步幅避免滑步、**现有角色美术/转向/碰撞/镜头逻辑不变**。→ 现有美术每步约16–17px，120px/s@14fps若用8帧/周期会严重滑步（84试装已复现）；故生产默认切 `C-120-4f-14fps`：**现有八向图集播放行 `[2,4,6,8]`（4帧/周期，仍14fps）**，C=**34.2857px**、单步**17.14px**、**步频7步/秒**；B84/C48、A64/C32、192/C64保留开发回退；未改任何美术/接触表/转向/碰撞/镜头/015H。实测（in-page 3ms高采样，59–60fps）：**边界2D max 3.54≤旧阈值4（旧3.73）**；全渲染绝对11.16（每帧由4→8.57px；归一化1.30×<旧1.40×、边界0.41×<旧0.93×，相对滑移优于旧版）；控制9项全60fps、8/8方向覆盖、zeroIdle0、墙end(900,798)/normal(0,-1)、相机正常（180°仍有2样本瞬态≈33ms旧非阻塞项）。全量120文件/867项、tsc0、validate3/3。纯片 `015f5-pure-120-4frame.mp4` 9.683s/60fps/无runtime覆盖。**取舍：为匹配现有美术步幅，步频由3.5→7步/秒；若试玩觉得腿摆太快，需放宽美术/帧率/速度之一。** 预览已切C方案可试：http://127.0.0.1:7456/ 。证据 [evidence14](docs/evidence/UI-FOLLOWUP-14-2026-12-26-gait120/README.md)、[TASK-015F-5](docs/tasks/TASK-015F-5.md)。未 push。

> **2026-12-26 09:00 最新状态（TASK-015F-4 用户反馈：84px/s / 14fps / 3.5步秒 / 单步24px 参数试装；基线实机滑步复现，待用户反馈）**：用户反馈“腿摆动稍快、实际移动偏慢”，优先参数已落地：**速度84、步态14fps、3.5步/秒、单步24、C48（每帧6px）**；原64/C32保留为 `PLAYER_GAIT_PREVIOUS_A_DEV_FALLBACK_PROFILE`，192/C64仍legacy。**用现有八向素材/接触表实机测试：边界2D max11.20px、全渲染max15.57px（旧3.73/5.61）→ 滑步明显复现，未达到旧2D门槛**；根因是旧美术每步视觉步幅≈16px、新参数需24px。局部锚点重标定不足、下半身自动拉伸原型会破形（上下/斜向），已放弃且**未改任何美术/接触表**。全量120文件/867项、tsc0、validate3/3通过；控制回归9项全60fps、转身/墙/镜头逻辑通过（控制脚本旧时序下8向覆盖6向、180°2样本瞬态）。**当前为试装待反馈，不是验收通过**；预览已切新参数可试手感；可回退 `ac1dbf1` 的64/C32最终通过版。详见 [TASK-015F-4](docs/tasks/TASK-015F-4.md)、[evidence13](docs/evidence/UI-FOLLOWUP-13-2026-12-26-gait-tuning/README.md)。未 push。

> **2026-12-26 04:45 最新状态（TASK-015F-3 v2 正式通过最终工程审核；TASK-015F 关闭；正式开放用户试玩验收）**：架构师 04:43 **正式通过最终工程审核**（验收基线 `70472c1`；完整8/8方向、867/867测试、阻塞问题0；边界2D最大3.73px、全渲染最大5.61px）。最终复核全部通过：左上/右上接触锚点已按实际支撑脚（低位着地靴）纠偏；八向2D；**生产默认 64/C32**；180°回归；**生产默认无运行时覆盖的纯净录像** `015f3-v2-pure-production.mp4`（14.566s/59.93fps）；NPC同屏；015H及全量回归；旧档兼容。**生产参数正式冻结：64px/s、C=32、步16、16fps（4步/秒）；192/C64仅开发回退，不向用户开放。TASK-015F 正式关闭；开放用户试玩验收；停止主动迭代人物步态、不做v3审核；真实高刷/微信真机留待正式发布前；未 push。** 用户试玩重点：行走自然度（抽搐/弹簧腿）、八向转向/起步/停止、主角与NPC协调、64px/s 是否过慢影响经营探索。详见 [TASK-015F-3](docs/tasks/TASK-015F-3.md)、[015F-3证据](docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)、[verdict](docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/architect-reply-015f3-v2-verdict.md)。

> **2026-12-26 04:40 最新状态（TASK-015F-3 v2 收尾完成，送架构师最终复核；用户验收关闭）**：架构师 04:14 v1 verdict：**八方向工程集成通过，最终交付暂缓**（仅剩锚点复核+生产速度落地）。→ v2：**接触锚点按实际支撑脚=低位着地靴重建**（row5/6/7 右锚点=低位靴；row7=左下方右支撑靴(17,67)；up_left row3=(30,67) 镜像同步；row5左/row8右/row1右为离地过渡估计）；**八向2D全过**（边界 along≤2.88/perp≤3.59/2D≤3.73；全渲染 along≤5.21/perp≤3.54/2D≤5.61）。**生产默认正式切换至 A 方案 64/C32**（`balance.json` 64；`PlayerGaitProfile` 生产64/32/16fps；旧192/C64保留为开发回退配置）；**生产默认无运行时覆盖的纯净录像** `015f3-v2-pure-production.mp4` 14.566s/59.93fps/无标记无覆盖层；v2 控制全60fps、180°无瞬态；NPC同屏/效率重录（64/C32→x1400 8.16s/4.00步秒）；全量 **120文件/867项**、tsc0、validate3/3、015H 13项。**v2 已送架构师最终复核；通过前不交用户、不 push；美术未重做、其余六向与015F-2冻结；015H保留。** 详见 [TASK-015F-3](docs/tasks/TASK-015F-3.md)、[015F-3证据](docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)。

> **2026-12-26 04:05 最新状态（TASK-015F-3 v1 完整八方向送审中；等待架构师最终审核；用户验收关闭）**：up-right 候选 v1 半周期缺陷→架构师给参考+批准局部重绘→v1/v2 中间审核→**03:38 up-right-redraw-v2 通过（不再美术迭代）**；左上=右上水平镜像+偏移4行+换脚；正式 384×648/72帧八向图集无 TEMP（col0/4/6/7 冻结；col1/2 镜像；col3/5 新3/4）。**八向 2D 全过**（边界 along≤3.95 / perp≤3.54 / 2D≤3.95；全渲染 along≤5.21 / perp≤3.54 / 2D≤5.25；阈值边界≤4、全渲染≤6）；八向固定镜头、8向连续切换、180°反向、起步停止、四斜向归一化、贴墙、正常跟随镜头、NPC同屏（真实等待12.6s）、015H回归（13项+全量 **120文件/865项**、tsc0、validate3/3）均有 final H5 证据；长距离效率已测（64/C32 到x1400 8.14s/4步秒；128/C64 4.29s；192/C64当前默认 2.97s/5.92步秒）；**`015f3-v1-h5-review.mp4`（37.03s/60fps）+ `015f3-v1-pure-gameplay.mp4`（15.266s/59.87fps，纯正常游戏无调试覆盖层）**。→ **TASK-015F-3 v1 已提交架构师最终审核；通过前不交用户、不 push；015F-2 四方向与其余六向冻结；生产默认192/015H未改。** 详见 [TASK-015F-3](docs/tasks/TASK-015F-3.md)、[015F-3证据](docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)。


> **2026-12-26 02:45 最新状态（015F-2 v2B 通过；TASK-015F-3 八方向进行中；用户验收未开放）**：架构师 02:29 **015F-2 v2B 正式通过**（审核基线 commit `8935335`；边界2D 右0.81/下2.31/上2.00/右下2.01px，全渲染 右3.74/下5.22/上5.19/右下5.20px；脚掌滚动锚点获准作为工程口径并附约束），并**正式授权 TASK-015F-3**：完整八方向384×648/72帧、真正背面3/4的左上/右上、连续转向/180°/起步停止/斜向归一化/碰撞/正常镜头/高刷/玩家+NPC同屏/015H回归/长距离移动效率/纯净录像。→ 架构师已交付 up-left/up-right 3/4候选；切帧发现**各只有单脚前伸半周期**，已报实测申请修正；col1左下/col2左向镜像+偏移4+换脚方案获架构师正式批准并已实现；八向 temp 图集/接触表/测试进行中。**015F-3 未完成、未送最终审核、不交用户；015F-2 成果冻结；生产默认192/A64/015H未改；未 push。** 详见 [TASK-015F-3](docs/tasks/TASK-015F-3.md)、[015F-3证据](docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)、[015F-2 verdict](docs/evidence/UI-FOLLOWUP-11-2026-12-26-015f2/architect-reply-015f2-verdict.md)。

> **2026-12-26 02:24 最新状态（TASK-015F-2 v2B 四方向送审中；用户验收未开放）**：015F-1 v3 已通过；015F-2 已按架构师裁定完成**正面↓ v2 局部重绘 + 背面↑/右下↘ v2B 独立重绘（按其 X/Y 网格偏移修正切帧；背 row1/6 微抬） + 右向 v3 冻结**。2D 接触采用“脚掌沿支撑靴前缘→蹬离缘滚动锚点”（实测在靴像素上；遮挡/边缘标 estimated）；`PlayerFootContact` 四方向表 + `WorldView` 2D 接触调试已接入。H5 `015f2-review-v2b`（六段 59.28–60fps，rows1..8、zeroIdle0、转向保相位无 backjump）实测 2D：边界（切换点）沿/2D **右0.81 / 下2.31 / 上2.00 / 右下2.01 px**，全渲染 **右3.74 / 下5.22 / 上5.19 / 右下5.20 px**，横向最大 0.71px；均在放宽目标内（边界≤4争2内、全渲染4–6）。证据：[UI-FOLLOWUP-11](docs/evidence/UI-FOLLOWUP-11-2026-12-26-015f2/README.md)、[015F-2任务](docs/tasks/TASK-015F-2.md)、review 视频 `015f2-v2b-h5-review.mp4`。**等待架构师 015F-2 正式审核；通过前不交用户；015F-3 未启动；生产默认192/015H/A64不变；未 push。**

> **2026-12-26 01:02 最新状态（015F-1 v3 架构师最终验收通过；TASK-015F-2 已授权，进行中；用户验收未开放）**：015H 后用户确认“不抽搐了”，但步态仍像面条/弹簧腿；要求先调研星露谷式 2D 步态并交 GPT 架构师审核，**架构师通过前不交用户验收**。→ 架构师 23:27 判 015I v1 不通过 → 启动 **TASK-015F（P0）**（只重做主角；先向右 9 帧；[015F 任务](docs/tasks/TASK-015F.md)、[证据 README](docs/evidence/UI-FOLLOWUP-10-2026-12-25-gait/README.md)）。**015F-1 v1 暂不通过**（支撑脚滑移）→ v2 步幅校准 + `PlayerFootContact` 接触点数据 → 确认 **A=64px/s+C32**（实测3.51px≤4；不再试B/C）→ **v3 局部九帧修正**（row0不动；row1后腿−2；row2+1；row3−1+抬摆腿；row4降抬脚；row5后腿−1；row6上身下移2px；row7+1+抬摆腿；row8支撑脚+3），左右接触点全中 **29.5/25.5/21.5/17.5/13.5**；边界旧A 2.33/4.26→v3 **1.31/1.72px（理论0）**，全渲染旧5.51/7.46→v3 **3.85–4.65px**；`015f1-v3-review.mp4` 12.8s + 纯正常游戏4.4s；全量 **120文件/853项**、tsc0、validate3/3、H01–H12 + A@144Hz。→ **架构师 01:02 最终验收 `015F-1 v3 通过`**（F01–F12 右向原型通过：F10待后续；F08 A方案；接受4.65px完整渲染漂移≈一帧4px）；**正式授权 TASK-015F-2**（正面↓/背面↑/右下斜向↘；27新姿态+右9=36；不重设右向；64/32；转向保相位）。**015F-2 进行中；015F-3 未启动；用户最终验收等待完整八方向集成、暂不打扰用户；不扩八向交付、生产默认仍192、未 commit/push。**

>

> **2026-12-25 21:20 TASK-015H（架构师 20:52 定位/授权；本地提交，未 push）**：用户 19:57 要求先暂停猜改、录当前 H5 给 GPT 架构师 → 已录 44.9s 60fps 五段诊断片 + 图集（[UI-FOLLOWUP-8](docs/evidence/UI-FOLLOWUP-8-2026-12-25-motion-video/README.md)）→ 架构师逐帧确认根因（3.43–3.57s 主角移动中两次切站立帧）：**零运动子步的渲染帧被动画控制器误判为停止并重置步态**；明确 **不换素材/不改速度**，授权 [TASK-015H](docs/tasks/TASK-015H.md)。→ 修复：`PlayerMotionController/PlayerCollision/WorldNavigation` 输出显式 `locomotion/stepDistance/interpolationAlpha`；`CharacterAnimationController.updateMotion` 零子步保持步态、仅按实际子步路径推进相位、转向只换列；固定子步渲染插值 `renderPosition=prev+(curr-prev)*alpha` 与相机同源；传送/暂停显式重置。新增 13 项 H01–H12 测试；全量 **118 文件 / 841 项**、tsc core 0、validate 3/3。H5 新旧对照（同脚本/同输入，各 24.7s/60fps）：[UI-FOLLOWUP-9](docs/evidence/UI-FOLLOWUP-9-2026-12-25-015h/README.md)（并排视频/联系表/after trace：零子步+速度状态误判 idle **0**）。**待用户亲自试玩确认**；不换素材、不改速度、未 push。
>
> **2026-12-25 19:36 最新状态（用户反馈，未解决；给下一位 AI）**：用户最新原话：**“人物移动还是有问题。”** 并要求先把当前文档情况、进度、开发方式和需求完整记下来给别的 AI 看。→ 本轮只做文档记录，未改游戏代码；完整交接见 **[docs/HANDOFF-2026-12-25-1936.md](docs/HANDOFF-2026-12-25-1936.md)**、原始反馈 [UI-FOLLOWUP-7](docs/evidence/UI-FOLLOWUP-7-2026-12-25-move-rework/README.md)。**TASK-015A/B 与 015E 的移动手感验收按“未通过/需返工”处理**；此前 14:30 的“完成/H5 已验”仅为开发侧提交记录，不能当作用户验收。已发现未修的 0 子步帧动画重置异常线索（交接 §5.4）待验证；不要无诊断地调参或直接启动 015F。tests 仍全绿（117/828）不代表手感通过。

> **2026-12-25 14:30 本轮交付（架构师 6.2 Sol 极高；TASK-015A/B/C/D 完成 + 015E 部分实机；本地提交，未 push）**：按用户 12:16 反馈（移动僵硬、装修暂停游戏、镜头不能挪）与[架构师 12:52 规格](docs/evidence/UI-FOLLOWUP-6-2026-12-25-move-camera/architect-reply-1252.md)推进。
> - **[TASK-015A 模拟移动/扫掠碰撞（P0）](docs/tasks/TASK-015A.md)**：废除八方向瞬时位移；键盘八方向归一、摇杆 360° 模拟幅度+径向迟滞；60Hz 固定子步（≤6/帧、dt≤100ms）；最大 192、加 1600/减 2400/转 2400；swept AABB 扩张 footprint + 最早 t + 法线移除保留切线 + ≤3 滑 + 稳定 id 排序。新增 `PlayerMotionTuning/PlayerCollision/PlayerMotionController`。
> - **[TASK-015B 实际位移步态（P0）](docs/tasks/TASK-015B.md)**：步态只由碰撞后实际位移驱动（64px/循环、4 帧、停步归零、撞墙不踏步、转向保相位）；朝向 8 方向约 8° 迟滞；只读运动 trace（timestamp/input/目标/实际速度/位移/法线/朝向/动画帧/镜头中心），不入存档。
> - **[TASK-015C 可拖镜头（P0）](docs/tasks/TASK-015C.md)**：`CameraRig` follow/free/layout；死区 96×64 + 80ms 半衰期；空白拖拽 8px（点击/拖拽二选一）、IJKL 480px/s、F 回主角；小图 free ±96px、装修 96px 余量；进装修/退出恢复；编辑器新增「移动视角/视角 ✓」手形工具；`screenToWorld` 统一走 worldRoot 当前偏移。
> - **[TASK-015D 营业状态 + 非暂停装修 + 存档 v6（P0）](docs/tasks/TASK-015D.md)**：`open→closing→closed→open`；打烊停新客/新咨询，无订单顾客走 leaving（`store_closing`），预订/收银/耐心继续；排空条件全满足才 closed，绝不直接清表；**删除 `store-exterior-editor` 暂停令牌**，`interactionMode` 只屏蔽玩家/门/交互，世界时间/顾客/员工/收银/财务照常；HUD「营业中 ▾」营业管理入口+OPEN 装修「打烊后装修/继续营业」二选一；存档 **v6**（`shopOperation`，layout 仍 v2，旧档补 open，closed 未排空拒绝读取）。
> - **检查（2026-12-25 14:30）**：全量 `vitest` **117 文件 / 828 项全过**；`tsc -p tsconfig.core.json --noEmit` 0；H5（1280×720，Creator 3.8.8 预览）真实键盘 trace/GIF、镜头拖拽/IJKL/F、真实等待**装修中 10 游戏分钟**（paused=false）、营业管理/打烊后自动装修/取消/开门/取消打烊、真实补货→员工自动收银 `served 0→1`、在途 reserved 订单下打烊仍完成收银 `served 2→3` 后 closed（wallet 86700→87150）——`errors=[]`。证据 [UI-FOLLOWUP-6](docs/evidence/UI-FOLLOWUP-6-2026-12-25-move-camera/README.md)。
> - **015E 补录（同日自动轮）**：git worktree `a9204fc` 旧版同输入重录 → `shots/015e-motion-before-after.gif`（左 before/右 after）；真实摇杆轻/半/满推（23.6/87.4/192px/s）+连续 −15° +储物架贴墙滑动；主角 vs 顾客同屏 GIF；三场景（店/老街/市场）follow/free/F 实拍；1280×559 HUD/装修/手形；完整闭环：closed→加暖灯+拖零食货架→确认（有效价 150→158，`SAVE_OK`）→刷新继续（布局/价/closed 保留，access 点 248,310）→开门→真实等待 45s→`served 0→1`、completed 0→1、钱包 86100→87000、库存 100→97，首笔 completed 为被移动零食货架的 item_biscuit×3。证据 [TASK-015E](docs/tasks/TASK-015E.md)、[README](docs/evidence/UI-FOLLOWUP-6-2026-12-25-move-camera/README.md)。
> - **未做/限制**：跨日真实等待工资/房租（需约 15 分钟真实时间）未做；四向撞角/窄通道 H5 未单录（单测覆盖）；1280×559 未重放整条经营闭环；015F/015G（P1）未做；无微信真机；**未 push**。

> **2026-12-25 03:45 本轮交付（TASK-011B/C/D/E + TASK-012E 室内模块化装修、可达性/动态导航、店内/店外装饰增益；本地提交；未 push）**：按用户综合反馈与[架构师 00:40 规格](docs/evidence/UI-FOLLOWUP-3-2026-12-25/architect-reply-0040.md)补齐商店模块化。
> - **[TASK-011B 店内装修模式](docs/tasks/TASK-011B.md)**：HUD「店面」统一编辑器新增「店内」tab（店内/店面共用草稿/确认/取消）；货架可真实拖动/旋转、6 类装饰可点放/拖动/旋转/删除/撤销；非法落点保留红框预览且确认被阻止，撤销先清红框不误删合法装饰；确认原子提交→释放暂停→重建区域/顾客路线/视图→提示“店内装修已保存。”并自动保存（H5 `SAVE_OK`）；取消回滚。`WorldView` 跳过旧静态货架标签，墙不画标签。
> - **[TASK-011E 室内模块化美术](docs/tasks/TASK-011E.md)**：`scene_shop_clean.png`（960×704 无货架干净底图）+ 9 个 RGBA 模块精灵（3 货架保留原烘焙像素、6 装饰）；`art-source/interior-modular` 可复现管线、**QA 184/184**、7 张预览；Creator 导入生成 10 个 `.meta`；默认画面与旧烘焙一致、移动后无旧货架残留。
> - **[TASK-011C 可达性/动态导航](docs/tasks/TASK-011C.md)**：`StoreAccessibility`（16px 网格/32px 净空/64px 主通道/入口 4 staging 点 14px/货架交互/队列/收银/库存/门净空，10 类 `ACCESS_*` issue）；`DynamicCustomerRoute`（默认 1396 点/2598 边，保留旧 canonical 边与货架 access id）；提交/读档派生有效 `scene_shop` 区域与动态路线；`updateRoute` 重规划在途顾客并保持订单/队列/统计；玩家被占位回退到安全点；修复恢复预留订单 `orderNotQueued` 误报；顾客路线缓冲缓存 Map。
> - **[TASK-011D 店内装饰增益](docs/tasks/TASK-011D.md)**：暖灯（近饮品货架售价 +5%）、花架（近饮品/零食购买权重 +10%）、绿植（近零食/饮品耐心 +10%）；同 catalog 去重/跨 catalog 叠加/封顶（售价1500/权重2000/耐心2000）；有效价贯通顾客报价、价格咨询、预留订单锁价（`reserveSaleOrder` 可选 `unitPriceCents`）、收银与货架定价/补货 UI（如 ¥1.50→¥1.58）；草稿不参与经营。
> - **[TASK-012E 店外吸引力/首购意愿](docs/tasks/TASK-012E.md)**：外摆/立面 effects 接入 `StoreLayoutDemandPolicy`（到店生成概率、首购意愿），默认 raw 1300（+13%）、全摆封顶 1500（+15%）/首购 500（+5%）；TUNING `ext_bench 200 / ext_menu_board 400 / ext_drink_barrel 400`；天气/季节/事件基础层与 V02 回归基准同步。
> - **检查（2026-12-25 03:45）**：全量 `vitest` **114 文件 / 809 项全过**；`tsc -p tsconfig.core.json --noEmit` 0；`validate:content` 3/3；H5 `test-011-modular.mjs` **43/43 检查、errors=[]、19 张截图**：真实鼠标拖货架/放装饰/红框拦截/撤销/确认/刷新继续、定价/补货弹窗装饰后价、老街外摆 15%/5% 草稿→提交→刷新、顾客到店后移动货架在途重规划（journey 3→9 点）→候队/预留订单、取消回滚。证据 [UI-FOLLOWUP-5](docs/evidence/UI-FOLLOWUP-5-2026-12-25-modular/README.md)；[DATA_SCHEMA](docs/DATA_SCHEMA.md) §F（存档仍 v5 / layout v2，无新增持久字段）。
> - **未做/限制**：H5 顾客窗口 `served=0`（到店/选购/候队/预留已验，结算锁价由 Node 集成测试覆盖）；未做 1280×559 本轮编辑器重拍；错误场景切 tab 不报错但落点不可见（需在店内编辑店内/老街编辑店面）；其余装饰纯外观、价格页拟设毛利按基础价、天气×外摆 14 日平衡未做；无微信真机。**未 push**（环境无凭据）。


> **事件工坊入口（TASK-009M，2026-12-24）**：在项目根目录运行 `npm run event-studio`（或 `cd tools/event-studio && python3 -m http.server 7459`），浏览器打开 **http://127.0.0.1:7459/**。H5 开发预览（`http://127.0.0.1:7456/`）的**开始菜单**和 HUD **「调试 ▾」面板**里都新增了「事件工坊」按钮，点击在新标签打开；若浏览器拦截弹窗，会出现可复制地址面板。微信小游戏 / 非 H5 构建自动隐藏入口，不访问 localhost。Event Studio 是独立 H5 工具，不读写游戏存档/素材，不暂停经营；效果契约同步（TASK-010D）尚未做。
>
> **2026-12-25 02:24 本轮交付（架构师 ChatGPT 6.2 Sol 极高；TASK-014A/B/C 音频基础设施·主 BGM/核心 SFX·事件接入，本地提交；未 push）**：用户 01:39“告诉 gpt，让 gpt 帮你适当做一些简单的音效，还有音乐。”→ 已实际请 GPT 生成并下载 **1 首共用主 BGM + 8 个核心 SFX**（首轮 5 个 v1 草稿；第二轮补齐 4 个并重出 BGM/金币 v2 统一响度 48kHz/stereo/16-bit WAV），原文/截图/源文件全留证 [UI-FOLLOWUP-4](docs/evidence/UI-FOLLOWUP-4-2026-12-25-audio/README.md)。
> - **[TASK-014A 音频基础设施（P0）](docs/tasks/TASK-014A.md)**：新增 `assets/scripts/audio/{AudioManifest,AudioSettings,SfxVoicePolicy,AudioManager}.ts`；`PersistentAudioRoot` 用 `director.addPersistRootNode` 常驻跨场景；1 BGM AudioSource + 8 槽 SFX 池（同时最多 6、每 SFX 冷却、关键事件高优先级抢占）；首次手势解锁+H5/微信事件暂停；缺资源/播放失败静默不阻塞；设置仅写 `localStorage["xiaocheng_audio_settings_v1"]`（默认 `enabled:true, musicVolume:0.40, sfxVolume:0.70`），**不进存档/随机/经济**（schema 仍 v5）。
> - **[TASK-014B 主 BGM 与核心 SFX（P0）](docs/tasks/TASK-014B.md)**：GPT 生成的 11 个源文件保留于 `art-source/audio-v1/gpt-downloads/`；可复现离线管线 `build_runtime_audio.py` 规范化为 22050Hz/mono/16-bit 9 个 runtime WAV（总 **1.48MB <2MB**）：BGM 31.70s loop（+4dB、0.30s 交叉淡化，实测 peak −2.63dBFS/RMS −17.24、接缝 0.00366 < 典型步长 0.00708）；8 SFX peak 统一 −7.0dBFS（ui_click/ui_confirm/ui_cancel/door_enter/cash_coin/purchase_done/restock_done/ui_error），QA 全通过。
> - **[TASK-014C 游戏事件接入（P0）](docs/tasks/TASK-014C.md)**：HUD 右上新增 `HudSoundToggle`（`♪ 开`/`♪ 关`，静音暂停 BGM+禁 SFX、刷新保持）；真实门/传送→door_enter；收银完成（既有 completion 去重条件）→cash_coin；采购/补货成功→purchase_done/restock_done；阻止/非法→ui_error；确认/取消/点击、编辑器、存档菜单、暂停/后台统一接入；8 个音频事件全部映射。
> - **检查（2026-12-25 02:24）**：全量 `vitest` **109 文件 / 725 项全过**（+4 文件/19 项）；`tsc -p tsconfig.core.json --noEmit` 0；`validate:content` 3/3；H5（Creator 3.8.8 预览，1280×720/1280×559）`test-014-audio.mjs` **ok:true / errors:[] / 22 步**：标题无自动播放→开始解锁 BGM 实际播放且 currentTime 递增；HUD 店面/编辑器移除/取消触发 click/blocked/cancel；真实门 E/点击→door.enter；采购/补货真实成功→对应 SFX；空格暂停 BGM 冻结恢复不重启；document 隐藏暂停恢复；HUD 静音→刷新继续仍静音→再点恢复且 BGM 重新播放；切店内→老街→农贸市场 `bgmStartCount` 恒 1、时间连续、常驻根节点仍 9 子节点；compact 559 HUD 声音按钮在画面内不压暂停。证据 [UI-FOLLOWUP-4](docs/evidence/UI-FOLLOWUP-4-2026-12-25-audio/README.md)（11 张截图、run JSON/日志/脚本）。
> - **未做/限制**：TASK-014D 场景变体与环境声、014E 真机/真耳 QA（微信真机、iOS/Android 自动播放、真人听感、细调音量滑条 UI）仍 P1 pending；H5 的 checkout.complete 为通过 `GameBootstrap.emitSpecialAudio` 的 SFX 路径烟测（未重跑完整收银排队流程，静态接线测试已锁定同分支）；无 ffmpeg/lame 依赖。**未 push**（环境无 GitHub 凭据）。

> **2026-12-25 01:35 本轮交付（架构师 6.2 Sol 极高；TASK-012A/B/C/D 街区·真实门·店面·店外自定义，本地提交；未 push）**：用户反馈“地图像一条直线、进货只是按钮、自己的店外也要建模/可自定义”→ 架构师 00:40 完整规格见 [证据 UI-FOLLOWUP-3](docs/evidence/UI-FOLLOWUP-3-2026-12-25/README.md)（请求/回复/模型截图）。
> - **[TASK-012A 老城街区（P0）](docs/tasks/TASK-012A-TOWN.md)**：`scene_old_street` 从 64×32 直线街扩为 **64×48×32 = 2048×1536**；5 条道路、**6 个交叉口**（中央十字 + 南北主街/西支路各接北/南横街）；9 栋固定邻居+公告栏+自店/批发部地块；自店↔批发部至少两条路线（测试 BFS）；不新增场景，shop/market 保留。
> - **[TASK-012B 真实门/门传送/批发柜台（P0）](docs/tasks/TASK-012B.md)**：4 扇互指真实门（外门点击/E/触摸 + 室内回街门），点击热区由 `DoorPortal` 统一（≥64×72 并含接近区）；门附近金色高亮+小胶囊 `E 进入小城杂货店/进入农贸批发部/回到老街`，取消边缘箭头与中央大号“前往…”；点击需走近，传送校验目标 region/spawn 安全并回滚；市场“批发采购柜台”点击/E 打开既有采购 UI（economic/procurement 逻辑未改）。
> - **[TASK-012C 店面建模与室内外门视觉（P0）](docs/tasks/TASK-012C.md)**：`pixel-artist` 重绘 2048×1536 街景底图（自店/批发部留空）+ 21 张 2px 粗像素 sprites（自店立面/门/招牌×3/雨棚×2/门灯×2/橱窗×2/门垫、批发部整立面、室内回街门×2、前坪装饰×6；QA 152/152、0 失败）；`TownPresentationView`/`TownArtLayout`/`WorldDepthOrder` 分流 background/prop/upper 层并缺图回退；室内店/市场加真实回街门 overlay；公告栏重复标签已去重。
> - **[TASK-012D 店外自定义 + 存档 v5（P0）](docs/tasks/TASK-012D.md)**：StoreLayout 增 exterior（6 立面槽位替换/置空 + 门净空 x656..752,y768..896 + 384×128 前坪自由模块）；HUD「店面」面板：立面 ◀▶、前坪点放/鼠标拖动/旋转/移除/撤销、实时草稿预览、非法堵门/越界/重叠红色预览与拒绝、取消全回滚、确认原子提交并自动保存；**统一存档 v5 / layout v2**、v4→v5 与 v1–v3→v5 迁移、分区回退诊断（layout 45 + SaveV5 17 项）。刷新继续布局一致（H5 `same:true`）。
> - **检查（2026-12-25 01:35）**：全量 `vitest` **105 文件 / 706 项全过**；`tsc -p tsconfig.core.json --noEmit` 0；`validate:content` 3/3；美术 QA 152/152；H5 三轮（`town`/`ext`/`touch`）`errs=[]`，真实键盘走街区/十字/批发部、门点击/E/触摸、柜台点击采购、立面替换、前坪添加/拖动/旋转/堵门红预览拒绝/取消回滚/确认保存/刷新继续、1280×720 与 1280×559 设备视口；证据 [UI-FOLLOWUP-3](docs/evidence/UI-FOLLOWUP-3-2026-12-25/README.md)。
> - **未做（P1 pending）**：011B 室内装修 UI、011C 可达性/动态导航、011D 室内装饰增益、011E 室内模块化美术、012E 外设吸引力/客流增益（外部装饰暂纯外观）；真实旧 v4 档因配置指纹变化仍按既有规则拒绝（迁移/回退仅 Node 夹具验证）；无微信真机。**未 push**（环境无 GitHub 凭据）。

> **2026-12-25 00:20 本轮交付（TASK-009J/K/L/M + TASK-011A，本地提交；未 push）**：架构师回复见 [evidence/UI-FOLLOWUP-2](docs/evidence/UI-FOLLOWUP-2-2026-12-24/README.md)（GPT-6.2 Sol 极高）。
> - **009J 顾客连续移动/步态同步（P0）**：新增 `CustomerPresentationRouteBuffer` 沿领域剩余路线连续消费（拐角不等 625ms tick；仅 >140px snap；catch-up 1.35×；终点停稳不回头）；步态改位移驱动（玩家64px/圈≈12fps、顾客56px/圈≈7.3fps；停步 idle、转向保留相位）。H5 60fps：顾客 3.48s 0 静止帧、拐角连续、均速102.4px/s；玩家192px/s、步态中位83ms、转向保持 row3。旧“拐角83ms完全静止”已消除。
> - **009K 顾客意图点击（P0）**：点顾客或头顶图标打开同一张意图卡（8状态文案/订单想买+预计金额/196×72–96，compact 180），同点关、点别客切换、空白/Esc 关、不暂停不触发交互；48×114 热区（≥44×44）；首次轻提示一次；H5 实测含订单卡（辣条×3/¥3.00）与两顾客切换。
> - **009L 连续收银进度（P0）**：只读 `GameSession.getAccumulatedMilliseconds` + `PresentationClock` 计算连续进度，不改 CheckoutService/存档；H5 去重后 369 busy 状态 368/368 持续增长、0 静止平台（旧版每 tick 后 ~0.3s 完全停滞）；金条≥80%、完成满条金闪180ms、+¥3.00 收款反馈与清理正常。
> - **009M 事件工坊入口（P0）**：`npm run event-studio`（零依赖静态服务器 7459）；H5 开发预览开始菜单与 HUD「调试 ▾」新增“事件工坊”，弹窗拦截时显示可复制地址面板；微信小游戏/非 H5 自动隐藏。Event Studio 56/56。
> - **011A StoreLayout Core + 存档 v4（P0）**：16px 网格布局/3货架+6装饰目录/默认布局 JSON/草稿增删移转撤销确认取消/合法性校验/存档 v4 与 v1-v3 迁移+非法回退诊断；`runtime.storeLayout` API 就绪。**未做**：011B 装修 UI、011C 动态导航与可达性、011D 装饰区域增益实装、011E 干净底图与模块化美术（游戏画面仍为既有烘焙场景）；架构师规划的 010D 事件契约同步未做。
> - **检查（2026-12-25 00:17）**：`vitest` **102 文件 / 658 项全过**；`tsc -p tsconfig.core.json` exit0；`validate:content` 3/3；Event Studio 56/56；H5 默认 coarse 实机 errs=[]（证据 [UI-FOLLOWUP-2](docs/evidence/UI-FOLLOWUP-2-2026-12-24/README.md)）。**未 push**（无 GitHub 凭据）。

> **2026-12-24 TASK-009E / 009F / 010A / 010B / 010C / 009G — 已实现；H5 实测已补（解锁后），仍余项待补；**架构师 20:39 确认 TASK-009G 可交付**；未 push（用户最终验收未进行、用户明确无需验收）**
> - **TASK-009E 八方向角色动画（Codex 新增 P0，优先于天气）**：用户反馈“移动动画完全没有”；架构师确认旧 6 角色 8×2 图集只有一个 walk 姿势、不是真动画，立 P0。六张 **384×360（8 列×5 行、48×72/格、40 帧/角色）**动画图集：row0 idle、row1 左脚接触、row2 过渡、row3 右脚接触、row4 反向过渡；列 `down, down_left, left, up_left, up, up_right, right, down_right`；8 FPS、0.5s；脚底锚点 y=69/x=24。素材来自架构师按用户授权生成的候选（3 独立 player/employee/student + 3 合并宽幅 resident/office_worker/frugal_resident；原件保留 `art-source/pixel-v2/architect-candidates/`），经可复现管线 `build_animated_sheets.py`（阈值/连通域去噪/头-脚锚点/最近邻/二值 alpha）输出；合并三组候选仅 7 列，`up_right` 由 `up_left` 背向列镜像重建（manifest 公开记录、四帧互异；如不接受可补发 8 列）。运行时 `presentation/animation/{WalkCycle,CharacterSpriteRegistry,CharacterAnimationController,CustomerVisualGlide}.ts`：按实际位移驱动 8 向 4 帧、停步/撞墙/传送→idle、转向保留相位只换列、顾客逻辑每分钟跳 64px 由 glide 6/s 缓动驱动步态、按 id 哈希独立相位（非游戏随机）；员工复用控制器但无位移只 idle；暂停冻结不补算；不写玩法/存档/随机/订单。**H5 实测**：锁屏前真实键盘玩家 D/S/转向/撞墙帧序列；**解锁后 19:30 连续复验**——303 帧 / 5.088s screencast（真实键盘 D→D+S→停→A→停→W + 130ms 轮询）产出 **连续帧 GIF（76 帧 ≈15fps）**与 samples/日志，顾客自主进店/离店步态与独立相位同帧验证；证据 `docs/evidence/TASK-009E/h5-continuous/`、[证据 README](docs/evidence/TASK-009E/README.md)。仍余：微信真机/性能；`up_right` 镜像取舍待架构师/用户确认。详见 [TASK-009E](docs/tasks/TASK-009E.md)。
> - **TASK-009F 像素美术一致性与可读性收尾**：商品图标真实接入（`ProductIconRegistry` 10 商品→4×2 图集、8 专属+橡皮→6/口香糖→4 复用；`ProductIconLayout`；`PixelArtLibrary.getProductIcon` 切 32×32+Nearest）——采购列表行、货架补货/定价行、库存两列行显示真实图标，缺图/窄按钮（宽<420 或高<32）/矮行回退纯文字；`ShopUiController` 未改。`PixelControlArt`（纯几何/调色）+`PixelControlPainter`（rect+fill 分层）重绘暖木/金/墨像素摇杆与“交互 E”切角键帽，触摸几何/事件/API 不变（190×190、半径 68、旋钮 56/行程 68、190×76）。`WorldDepthOrder`：背景→季节装饰→角色（y 降序）→全部标签→其它，名牌提升 root 标签层；**限制**：单张底图无前景遮挡，角色走到货架/柜台后不被遮挡。HUD 只读复核未改。**H5 补证**：库存管理 10 商品全部 32×32 真实图标无重叠（`docs/evidence/TASK-009F/h5/02-inventory-product-icons.png`）；新游戏实图（`docs/evidence/TASK-010B/h5/01-spring-morning-game.png`）同时显示像素摇杆/键帽，与 009E 动画、010B 季节环境共存；采购/货架图标在 009G 改版后 after 截图复验。仍余：触摸拖动摇杆专项、窄屏按钮回退、HUD 小屏/刘海、层序实机目检。详见 [TASK-009F](docs/tasks/TASK-009F.md)。
> - **TASK-010A 世界天气系统（独立随机流 / 精确预报 / 合法影响 / 统一存档 v3）**：6 种天气 `sunny/cloudy/light_rain/heavy_rain/high_heat/snow`；天气为唯一权威，只读 `GameSession` 绝对分钟与 `balance.calendar` 季节。**独立 xorshift32-v1 天气流**（`weather.rng`，不消费/改写 Session 随机；仅迁移只读旧 RNG 状态派生种子一次）；每自然窗口 2 次抽取、窗口内不抽；**精确 2 日（2880 分钟）预报** `accuracy:"exact"`；合法影响 `WeatherInfluence`（priority 大者胜/同 priority 字典序、自然兜底、到期移除、幂等/64 上限）；规则资源 `weather_rules.json`+内置镜像（读取失败回退、非法 fail-fast；不进 `configs/manifest.json`/`configFingerprint`）。**统一存档 v3** 新增 `weather` section；v1/v2 内存加法升级 v3（v1 fixture 原件仍 v1；不重放/不重抽）；旧 Alpha/其它版本拒绝。`GameRuntime.getWeatherSnapshot()/getCurrentWeather()/getWeatherForecast()`；推进 `worldEvents → weather → …`，暂停不推进。**H5 实测**：Creator 正常导入 `weather_rules.json` 与手写 meta；H5 从 resources 读取规则（无回退日志）；冬季 day84 10:01 当前 `cloudy`、预报 `light_rain → snow → cloudy`（`generatedAt 121561`）；自然推进 85 游戏日无异常；六种天气均被权威读取并驱动 010B 视觉。仍余：手动 UI 存档→刷新/读档专项、旧 v1/v2 H5 夹具迁移、暂停/后台冻结页面级专项（Node 已覆盖）。详见 [TASK-010A](docs/tasks/TASK-010A.md)、[DATA_SCHEMA](docs/DATA_SCHEMA.md) 末节。
> - **TASK-010B 四季与昼夜视觉变化（纯表现层）**：pixel-v3 11 PNG（4×128×64 季节 patch：春绿花/夏浓绿叶影/秋金橙落叶/冬雪枯枝；7 粒子 PNG 已生产/校验但**运行时为 Graphics 近似、未消费 PNG**）；`WorldEnvironment` 纯解析 + `EnvironmentVisualView`（Canvas 色罩/粒子 + `SeasonDecorationLayer` patch，缺图回退）+ `WorldDepthOrder` 兼容；只读日历/天气权威，不建第二状态、不写存档/随机。**H5 实测（19:30–19:33）**：11 张 1280×720 截图覆盖四季×三场景、四时刻（dawn/day/dusk/night）、六天气（sunny/cloudy/light_rain/heavy_rain/high_heat/snow）；冬季 day84 自然 `snow` 时经 `autoSaveIfSafe(true)` 真实 `SaveSlotStore` 保存 → `tryLoad()` 成功（`weather` section：`lastProcessedMinute 122163`、`windowSequence 387`）→ 刷新后继续并显示冬季雪景（`h5/13-save-reload-continue-winter.png`、`save-reload-continue-log.txt`）。仍余：手动 UI 存档→刷新专项、旧 v1/v2 迁移、高楼/移动端分辨率、微信真机；`heat_shimmer` 在亮木底较淡、`snow` 雪粒较稀（已登记）。详见 [TASK-010B](docs/tasks/TASK-010B.md)、[证据](docs/evidence/TASK-010B/README.md)。
> - **TASK-010C 天气/季节经营联动 + 事件合法影响天气（TUNING）**：`weather_business_rules.json`（+内置镜像；bps 100..50000；不进指纹/存档；改 TUNING 不使旧 v3 档失效）；唯一复合策略 `WeatherSeasonCustomerDemandPolicy`（类别需求=事件×天气×季节各一次，例 13000×12500×11000→17875；整体生成=事件×天气，15000×9700→14550；`assess`/价格/原型仅事件层）；事件效果白名单第 7 项 `weather_override`（`targetId` 六天气、`value` 整数优先级 0..1_000_000、无 archetypeId）→ `WorldEventRuntime.getActiveWeatherEffects()` → `EventWeatherInfluenceAdapter.sync`；驱动顺序 `worldEvents → weather → syncEventWeatherInfluences → customerSimulation → …`（暂停前 return；新局/读档对账）；**存档仍 v3、无新字段/迁移**；默认三示例与 Event Studio 未改（Studio 仍只支持旧六效果，含 override 的包需手工编辑，运行时校验为最终关卡）。**验证现状**：Node 自动化 24 项新增（规则 9+策略 8+事件联动 7）、天气专项 13 文件 119 项；**H5 仅验证 v3 天气在默认推进中工作（冬季/六天气/85 日/自动存档恢复），未实机验证 `weather_override` 事件开始/结束的环境/经营可见变化、14 日经济/费用覆盖与 TUNING 平衡**（既有 `MultiDayBusinessSimulation` 不经新策略）；`weather_business_rules.json` 运行时加载已随 H5 默认推进工作，但 override/经营效果专项仍待补。详见 [TASK-010C](docs/tasks/TASK-010C.md)、[ARCHITECTURE](docs/ARCHITECTURE.md) §18.5。
> - **TASK-009G 商店采购与货架管理 UI 收尾（2026-12-24 晚，架构师续审规格）**：用户反馈“购买/上架商品 UI 也不好”→ 主代理实机截 7 张当前购买/上架 UI（`docs/evidence/UI-PURCHASE-SHELF-2026-12-24/`）→ Codex 19:26 回复 TASK-009G 完整规格（只改表现层；统一暖木深青/金/薄荷/珊瑚 token；统一 12px 轨/28px 暖白旋钮滑条；采购单行摘要、7 分类一行、42/36px 商品行、**固定编辑抽屉不插列表**、独立购物车面板；补货左列表/右详情、空态隐藏禁用控件、满态“去定价页”；定价信息卡与操作分层；compact 1280×559 安全布局）。**实现**：新增 10 模块（`ShopThemeTokens`/`ShopLayout`/`ShopUiPrimitives`/`ShopFilterBar`/`ShopProductRow`/`ShopEmptyState`/`ShopQuantityEditor`/`ShopCartPanel`/`ShopShelfDetailPanel`/`ShopSliderControl`）+ 重写 `ShopView` + `ModalController`（`bodyRoot`/`addShopSlider`）；`ShopUiController`/domain/application/存档零改动。新增 40 测试（`ShopThemeTokens` 8、`ShopLayout` 24、`ShopViewWiring` 8；`Task009FArtWiring` 12 项语义保留）。**H5 实测**：`docs/evidence/TASK-009G/after/` 12 张 after 截图 + `after/capture-measure.json`；真实鼠标点击开始新游戏/“全部”→`cat=null, visible=10`/点“辣条”行选中/切“定价”/满态点“去定价页”/compact 切页全部生效；`errors=[]`；实测 `rowShift=0`、`summaryOverlapsCart=false`、空态无 disabled 控件、满态“去定价页”生效。**修复**：`ShopFilterBar` chip 节点缺 `UITransform` 导致真实点击时引擎 `PointerEventDispatcher` 抛 TypeError（`cameraPriority null`）使全部点击失效；摘要右侧被购物车面板遮挡（两栏起点下移到摘要下方）。**P1/未做**：改前/改后并排合成图、滚动/拖拽 H5 专项断言未做；库存/试营业/正式收银/账单只做 token/compact 适配与回归 smoke，未逐状态重拍；无微信真机；009G 提交 `948710dd`；架构师 20:39 已确认可交付。详见 [TASK-009G](docs/tasks/TASK-009G.md)、[证据](docs/evidence/TASK-009G/README.md)。
> - **TASK-008E-FOLLOWUP 保存失败提示修复（2026-12-24 21:20–21:30，用户新反馈）**：用户反馈“采购完东西回到自己的商店然后补货 / 在收银台附近会莫名出现保存失败”。H5 实机复现：新游戏 → 老街 → 农贸市场采购 76 件 → 回老街时起自动保存报 `保存失败 [snapshot_validation] INVALID_UI_SEQUENCES：purchaseRequestSequence is 0 but the economy already uses UI-issued ID ordinal 1`；根因是 `ShopUiController` 随场景切换重建但同一 runtime 的经济账本保留 UI 发出 ID（`ui_purchase_N`/`ui_transfer_N`/`trial_order_N`…），新 controller 序号归零后快照被正确拒绝并持续报错。**修复**：`GameRuntime` 新增跨场景 UI 序号高水位（`liveUiSequences`、`rememberUiSequences` 逐字段取 max、`resolveUiSequenceBaseline` 优先 live/其次读档）；`GameBootstrap` 在初始化场景、`ShopView.onChanged`、`scene_exit` 前、`saveNow` 前同步，保存快照写 runtime 高水位；未改 `ShopUiController`/经济/存档结构。**验证**：H5 同路径 `backStreet/backShop/afterRestock/checkoutOpen` 全部 `saved/SAVE_OK`、`messageLabel` 空、`errors=0`；新增 `SceneTransitionUiSequences.test.ts` 4 项（含旧 bug 复现）；全量 **87 文件 550 项通过**、typecheck 0、validate 3/3。证据：[TASK-008E-FOLLOWUP](docs/tasks/TASK-008E-FOLLOWUP.md)、[证据](docs/evidence/TASK-008E-FOLLOWUP/README.md)。
> - **TASK-009H 顾客/收银表现层修复（2026-12-24 21:40–22:47，用户反馈；架构师 21:46 规格；P0）**：①走路从指数 6/s 追逐改为 **102.4px/s 匀速连续**（64px/625ms；消除每 tick 冲刺）；H5 40ms 采样最大步长从 12–16.6px 降至 **5.26–5.31px**。②顾客状态文字（脚底“逛/选购/候账/排队/离店”）全删，改 **8 状态 8 枚头顶 24×24 美术图标**（架构师交付 192×24 sheet；脚底+86px；120ms 淡入+2px 上浮；离店3px右上漂移；label 层永不遮角色；按画面语义把 queued/leaving/walking_to_queue 映射到 5/6/7 格）。③新增世界-space **收银进度条**（`CheckoutProgressView`，挂在收银台前沿顶部世界 (755,160)，124×16/深墨外框/内轨112×10、#42B99A、≥80%金 #F1C96D、完成金色 flash 保持180ms；初版 y=198 压员工名牌已在 H5 发现并下移）。④新增 **收款反馈**（`CheckoutPresentationTracker` 只按 completedCount 增加+active结束+未处理触发，读 `CheckoutService.getLastResult().revenueCents`，不比较钱包差；修复 `CheckoutServiceView` 无 lastResult 导致自动反馈不触发的接线 bug；`CheckoutCashFeedbackView` 在 HUD 资金额下方显示 +¥金额上浮28px/700ms、标签1.12×轻弹、资金图标光晕、4枚金币、文字不被金币压字；不重复/读档不重播）。H5 真实员工收银 ¥1.00 验证进度条金条/900ms 清理/读档不重播；compact 1280×559 HUD/FX 布局验证；94 文件/588 项测试、typecheck 0。证据：[TASK-009H](docs/tasks/TASK-009H.md)、[证据](docs/evidence/TASK-009H/README.md)。
> - **TASK-009I 粗像素美术变体（2026-12-24 21:43–22:47；P1；默认启用 + 可回退）**：`pixel-artist` 生成 14 张 2px 粗像素 staging（6角色/商品图集/4季节patch/3场景；画布/格/锚点不变，BOX 2×2→Nearest，预乘alpha无黑边，164项QA），复制到 `art-source/pixel-v2/coarse/`+`assets/resources/art/coarse/`（14 png+meta）；`PixelStyleRegistry` 默认 `coarse`，`?pixelStyle=detailed` 立即回退，`PixelArtLibrary`/`EnvironmentVisualView`/`GameBootstrap` 按风格读取；原详细素材未覆盖；H5 同存档对比 coarse/detailed 均实测；状态图标24×24/UI/HUD/文字/粒子保持 detailed。证据：[TASK-009I](docs/tasks/TASK-009I.md)、[证据](docs/evidence/TASK-009I/README.md)。
> - **检查（2026-12-24 晚间口径）**：全量 `vitest` **94 文件 588 项全部通过**（009H/009I +7 文件/38 项；008E-FOLLOWUP +1 文件/4 项；此前 86 文件 546 项；截至 009G/解锁后 H5 补证；历史：009E 合并 62/325、009F+010A+010B 合并 80/480、010C 完成 83/506；009G +3 文件 +40 项）、`typecheck:core` exit 0、`validate:content` 3/3。H5 证据提交 `c80efba0`；010C 提交 `d197df3`/`83a24e4`；009G 提交 `948710dd`；20:39 架构师确认 TASK-009G 可交付（非阻塞 P1 保留）。**H5 已实测**：009E 连续帧 GIF/顾客步态；009F 库存图标+摇杆键帽；010A/B 六天气/四季/昼夜+85 日推进+冬季 snow v3 自动存档→刷新继续；009G 12 张 after + 真实点击。**仍待补/未做**：微信小游戏/真机；旧 v1/v2 档 H5 迁移专项；手动 UI“存档→立即保存→覆盖→刷新继续”H5 专项；010C `weather_override`/TUNING 经济效果实机与 14 日平衡；009F 触控拖拽/窄屏回退/HUD 小屏；009G 改前改后并排图、滚动拖拽 H5 断言、库存/收银逐状态重拍；**未 push；用户最终验收未进行**。证据索引：[009E](docs/evidence/TASK-009E/README.md) · [009F](docs/evidence/TASK-009F/README.md) · [010A](docs/evidence/TASK-010A/README.md) · [010B](docs/evidence/TASK-010B/README.md) · [010C](docs/evidence/TASK-010C/README.md) · [009G](docs/evidence/TASK-009G/README.md) · [Codex 评审 2026-12-24](docs/reviews/CODEX-REVIEW-2026-12-24.md)（含 009G 续审与 20:39 确认）。
> - **入口**：[Event Studio](tools/event-studio/README.md) · [事件系统设计](docs/events/EVENT-SYSTEM-DESIGN.md) · [事件制作指南](docs/events/EVENT-AUTHORING-GUIDE.md) · [事件示例](docs/events/EVENT-EXAMPLES.md) · [美术风格指南](docs/art/ART-STYLE-GUIDE.md) · [资产目录](docs/art/ASSET-CATALOG.md) · 任务 [TASK-009E](docs/tasks/TASK-009E.md) / [009F](docs/tasks/TASK-009F.md) / [010A](docs/tasks/TASK-010A.md) / [010B](docs/tasks/TASK-010B.md) / [010C](docs/tasks/TASK-010C.md) / [009G](docs/tasks/TASK-009G.md) · [ROADMAP](docs/ROADMAP.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [DATA_SCHEMA](docs/DATA_SCHEMA.md) · [DECISIONS](docs/DECISIONS.md)。

> **2026-12-23 TASK-008E + TASK-009A–D — 存档修复、原创像素美术接入、Event Studio 与世界事件系统（IMPLEMENTED_PENDING_REVIEW：代码/自动化/H5 实测/Codex 阶段评审均已完成，等待用户统一验收；未 push）**
> - **TASK-008E 存档修复**：新增纯函数安全门禁 `SaveSafetyPolicy`（玩家在台空闲 `occupiedBy=player, active=null`、员工在途、普通经营弹窗内均可保存；玩家**正在收银**、未结束试营业订单、场景切换中仍阻止；菜单打开时不自动保存）与 7 阶段诊断 `SaveDiagnostics`；`SaveSlotStore` 失败带 `stage / originalErrorCode / rollbackFailure` 且保留原 `code/message`、备份/回滚顺序与全部既有校验；失败提示 `保存失败 [stage] code：message`、安全阻止 `未保存 [safety_guard] code：message`；经营弹窗头部新增紧凑「存档」按钮（相对旧截图的刻意 UX 改动），存档菜单可叠加在经营弹窗上、独立 `save-menu` 令牌、关闭不破坏原弹窗；覆盖确认过期/重复不直接落盘；`getLastSaveDiagnostic()` 可查。**H5 实测（Creator 3.8.8 Preview，1280×720，独立测试 profile）**：手动保存/覆盖成功；收银台弹窗头部「存档」保存成功且关菜单原弹窗仍在；玩家在台空闲保存→刷新→继续→再次手动保存成功（不再报错）；玩家「正在收银/试营业/切换中」由 12 场景策略测试与既有阻止逻辑保留；V0.2 v1 fixture 载入后内存升级 v2、员工在途继续并成功保存。未放宽一致性校验、未清用户 localStorage；用户现场未取得控制台，已证实“普通经营态误判/提示笼统 + 空闲在台被拦”这一类根因（见 [TASK-008E](docs/tasks/TASK-008E.md) 与 [证据](docs/evidence/TASK-009/README.md)）。
> - **TASK-009A/D 原创像素美术**：`art-source/pixel-v1/` 纯本地 Python（Pillow+numpy）程序化原创绘制，无下载/无临摹/无 AI 生图/无外部字体/无文字烧录；`assets/resources/art/` 共 **36 PNG**：3 场景（960×704 / 1344×832 / 2048×1024 老街由主代理补全）、6 角色 8 方向×2 帧 384×144 + 6 头像 32×32、13 图标 32×32、7 UI（panel 9-slice / 按钮×4 / hud_bg / title_bg）、商品 4×2；规范/清单/样张见 [ART-STYLE-GUIDE](docs/art/ART-STYLE-GUIDE.md)、`art-source/pixel-v1/manifest.json`（36 files、258 项校验 0 失败）、`art-source/pixel-v1/preview/contact-sheet.png`。`PixelArtLibrary` 运行时加载/切帧/Nearest，逐项缺图回退旧灰盒；`WorldView` 场景 1:1 底图 + 玩家 8 向 idle/walk 精灵，`CustomerWorldView` 按原型角色表，`EmployeeWorldView` 店员，`WorldEventBannerView` 事件横幅图标，`ClockDebugView` HUD 底图+时钟/资金图标，`ModalController` `panel_bg` 9-slice + 暖色皮肤，`SaveMenuView` 标题/开始状态（视口 ≥920×480）使用 `title_bg` 全屏像素背景+右侧品牌字，游戏内存档不显标题背景。**按钮 4 贴图/其余 8 图标/6 头像/商品图集已加载暂未消费**；H5 实图见证据（标题页、杂货店、农贸市场、老街、事件横幅、弹窗）；缺图回退由代码路径与旧灰盒保留，未单独做删除资源的 H5 破坏性回归（见 [TASK-009A](docs/tasks/TASK-009A.md)、[TASK-009D](docs/tasks/TASK-009D.md)、[资产目录](docs/art/ASSET-CATALOG.md)）。
> - **TASK-009B Event Studio**：独立纯静态 H5 创作工具 `tools/event-studio/`（原生 HTML/CSS/JS，零依赖/零外网/零 `eval`，不读写游戏存档与 `assets/`）：三示例、搜索/7 分类筛选、新建/复制/删除、完整表单、严格 JSON 校验、单事件/整包导出与复制/下载、导入（单事件/数组/包；冲突副本/覆盖/跳过）、叠加/冲突预览、固定种子隔离试跑台（60 分钟步进、基线 vs 生效后、不读写正式存档）、草稿只写 `localStorage` key `town_shop.event_studio.draft.v1`、390×844 适配。**56 项 Node schema 测试 + 27 项无头 Chrome 浏览器冒烟通过（3 张截图）**；打开：`cd tools/event-studio && python3 -m http.server 7459`（或双击 `index.html`）；详见 [TASK-009B](docs/tasks/TASK-009B.md)、[tools/event-studio/README.md](tools/event-studio/README.md)。与运行时两套校验已登记的边界差异（如 Studio 条件 >8 条/条件值无上限会被运行时拒绝）见 [EVENT-SYSTEM-DESIGN](docs/events/EVENT-SYSTEM-DESIGN.md) §12。
> - **TASK-009C 事件运行时 + 统一存档 v2**：`domain/events/*` 纯 JSON-only 契约/校验（7 分类、scheduled/random 触发、4 条件、6 效果白名单、精确键/范围/引用/脚本标记拒绝）；`application/events/WorldEventRuntime` 统一游戏分钟推进、定时/随机调度、乘法叠加、冷却、历史（≤100）、occurrence（≤400）、严格快照；随机只用 `GameSession` xorshift32-v1、恢复不重抽；`EventAwareCustomerDemandPolicy` 接入顾客类别需求/商品需求/类别价格接受/生成概率/原型权重/客流（`CustomerStoreSimulation` 及旧 `CustomerSimulation` 真实读取）；`supplier_availability=0` 在 `ShopUiController.openPurchase/submitPurchase` 真实阻断采购；内置三示例（持续高温、连续阴雨、学校运动会；起始日避开 V0.2 首两日）；HUD 像素风活动事件横幅（最多 3 条+`+N`）。统一存档升 **schemaVersion 2**，新增 `worldEvents` section；**v1（V0.2 Alpha）读取时内存加法升级为空事件状态（不重放/不重抽/不改写 v1 section、原 fixture 保持 v1）**；旧 Alpha/其它版本仍拒绝；事件包优先 `assets/resources/events/world_events.json`（Cocos JsonAsset），失败回退内置包；详见 [TASK-009C](docs/tasks/TASK-009C.md)、[EVENT-SYSTEM-DESIGN](docs/events/EVENT-SYSTEM-DESIGN.md)、[DATA_SCHEMA](docs/DATA_SCHEMA.md) 末节。
> - **最终检查（2026-12-23 23:12 Asia/Shanghai）**：`typecheck:core` 退出 0；`test:core` **58 文件 310/310**（原有 250 项全部保留）；`validate:content` 3/3；Event Studio `node --test tests/schema.test.js` **56/56**、浏览器冒烟 **27 项 PASS**；美术 manifest **36 PNG / 258 项校验 0 失败**。**H5 实测**：Creator 3.8.8 Browser Preview `http://localhost:7456`，1280×720，独立 headless Chrome profile `127.0.0.1:7456` 完成新局/保存/覆盖/继续/玩家在台空闲/V0.2 v1 旧档升级/三示例事件（真实效果观察 + 横幅 + 跨恢复 + 到期恢复）/场景旅行（杂货店→老街→农贸市场→老街）；证据图 12 张 + Event Studio 3 张见 [docs/evidence/TASK-009/README.md](docs/evidence/TASK-009/README.md)。**Codex 阶段评审**已发截图并收到完整回复：方向正确、允许最终收尾；已补独立迁移函数、重叠到期测试、HUD 字号与资产/制作/示例文档；随机流独立性与 1400×600 列为未做项（见 [Codex 评审记录](docs/reviews/CODEX-REVIEW-2026-12-23.md)）。**未做**：微信小游戏/模拟器/真机、push；等待用户统一验收。
> - **入口**：[Event Studio](tools/event-studio/README.md) · [事件系统设计](docs/events/EVENT-SYSTEM-DESIGN.md) · [事件制作指南](docs/events/EVENT-AUTHORING-GUIDE.md) · [事件示例](docs/events/EVENT-EXAMPLES.md) · [美术风格指南](docs/art/ART-STYLE-GUIDE.md) · [资产目录](docs/art/ASSET-CATALOG.md) · [Codex 评审记录](docs/reviews/CODEX-REVIEW-2026-12-23.md) · [TASK-008E](docs/tasks/TASK-008E.md) · [TASK-009A](docs/tasks/TASK-009A.md) · [TASK-009B](docs/tasks/TASK-009B.md) · [TASK-009C](docs/tasks/TASK-009C.md) · [TASK-009D](docs/tasks/TASK-009D.md) · [TASK-009 证据索引](docs/evidence/TASK-009/README.md) · [ROADMAP](docs/ROADMAP.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [DATA_SCHEMA](docs/DATA_SCHEMA.md) · [DECISIONS](docs/DECISIONS.md) ADR-029~033。编号说明：本轮 009A–D 为 2026-12-23 授权的新拆分（美术 / Event Studio / 事件运行时 / 接入整合），不复用 2026-12-18 长期路线里的早期 009A–D 占位含义。

> **2026-12-20 TASK-008D + TASK-012A — 经营体验收尾 & 最小统一存档（IMPLEMENTED_PENDING_REVIEW）**
> - **008D**：咨询绑定真实在店顾客、每位最多一条（初期）、12 游戏分钟过期、离店即失效；回答延长浏览/耐心并覆盖原本会超时的购买。顾客调试收进“调试 ▾ → 顾客调试面板”并移除原 C 键；阶段短引导首次真实成交后消失；货架拆“补货 / 定价”两页，满货架时“可补货”不再列商品，显示“当前货架已满（40/40），仓库仍有 N 件待上架…”。新增 12 种子×14 日 120%/100%/80% 价格对照（1.4 / 27.5 / 27.4 单每日；参考价净 +¥13.6/日）。详见 [TASK-008D](docs/tasks/TASK-008D.md)。
> - **012A**：本地单存档位 + 上一份有效备份；开始菜单“继续游戏/开始新游戏”、顶部“存档 → 立即保存/确认覆盖旧存档（保留备份）”；自动保存默认 60 游戏分钟（FINAL-03 由初版 5 分钟调整；1.8s 冷却合并经营操作/升级成功/场景完成/离台/后台/卸载前请求）；玩家亲自在收银台/试营业订单未结时阻止手动保存并提示。完整保存 GameSession、导航、ShopEconomy（含等级/设备）、顾客/队列、在途收银、员工、费用账单、咨询与 UI ID 序号；恢复走全量校验后才替换当前 runtime。坏主档显示可读错误并回退备份，schema/内容/指纹不兼容明确拒绝。详见 [TASK-012A](docs/tasks/TASK-012A.md)。
> - **检查（提交前）**：`typecheck:core` 0；`test:core` **49 文件 250/250**；`validate:content` 3/3；`git diff --check` 0。H5 实图：`docs/evidence/TASK-008D/`（8 张）、`docs/evidence/TASK-012A/`（13 张）。
> - **H5 实测**：Cocos Creator 3.8.8 Browser Preview `http://localhost:7456`，1280×720；新局→采购10种186件¥209.50→上架/改价¥1.80→真实顾客+员工营业；连续32分钟 pending 0–1（total 7/expired 7，无堆积）；调试菜单打开顾客调试面板并关闭；主档破坏→备份继续并提示；schema 999→明确不兼容；开始新游戏确认→回到08:01/¥1000/库存0。**未做微信/真机，未 push；本轮为调试时间加速，未改625ms/游戏分钟。** 006B–008D 继续待人工验收。
> - **FINAL-01–07 收尾**：按架构师验收结论完成 7 项收尾（H5 实点回应/离店不可答、60 分钟自动保存+1.8s 合并、升级成功自动保存、离岗及时保存、员工在途收银存读只结算一次、V0.2 合法存档 fixture、D07 满货架控件真实禁用）。自动：**49 文件 250/250**；详见 [TASK-FINAL-008D-012A](docs/tasks/TASK-FINAL-008D-012A.md)、证据 `docs/evidence/TASK-FINAL/`。006B–008D 与 FINAL 仍为 IMPLEMENTED_PENDING_REVIEW，等待人工试玩；未 push。
> - 下一个待办：按 [TASK-008D](docs/tasks/TASK-008D.md)、[TASK-012A](docs/tasks/TASK-012A.md) 的“手工验收建议”做人工复核，并将问题回传架构师。

> **2026-12-20 上一轮 TASK-008C — V0.2 Alpha 界面收尾、经营账单与完整经营验证（IMPLEMENTED_PENDING_REVIEW）**
> - **FIX-01**：采购信息行独立、多商品购物车改单行分页（1280×720 1/2页、1400×600 1/3页）；顾客咨询变右上 `咨询 N` 可展开小面板（0条隐藏）；正式收银活动态/升级反馈/1400×600 矮屏重叠已修。**FIX-02**：正式收银页新增“经营账单”页签，展示下一次工资/房租、已付/待付/逾期、宽限、手动补缴（只调现有 `OperatingFinance.payBill`）。见 [TASK-008C](docs/tasks/TASK-008C.md) 与 [PLAYTEST-003](docs/playtests/PLAYTEST-003-V0.2-ALPHA-GUIDE.md)。
> - **真实 H5 新局闭环**：采购10种146件¥165.50 → 回店一键补货10种120件 → 玩家亲自收银并连续成交（11:48 completed4、销售1350/成本920/毛利430，与账本日汇总一致）→ 9笔后升级扣¥200、解锁扫码、扩容 → 扫码单861→867（6分；现金815→827为12分）；员工离店到老城街道仍自动收银18→19，暂停冻结，20:00下班；经营账单第2日自动付房租¥10；证据图见 `docs/evidence/TASK-008C/`。
> - **TEST-03/05**：新 14营业日×12种子生产类集成测试通过；旧TUNING 12/12 D6逾期 → 小范围 TUNING（工资/房租各¥10/日，学生/普通居民/节俭型价格容忍度下限修正）后成交27.5/日、毛利32.16、净+13.60/日、期末钱包¥1044.1、逾期0、12/12结清。这是Alpha暂定值，不是最终平衡。详见 [ECONOMY-BALANCE-V0.2-2026-12-20](docs/design/ECONOMY-BALANCE-V0.2-2026-12-20.md)。
> - **检查**：`typecheck:core` 0；`test:core` **41 文件 223/223**；`validate:content` 3/3（提交前最终实测）。**H5预览**：`http://localhost:7456`，在 Cocos Dashboard 打开 `downtown_shop` → Cocos Creator 3.8.8 → `assets/scene.scene` → Browser Preview。源码更新后预览若未跟上，重开 Creator 再点预览。**006B–008C 仍为 IMPLEMENTED_PENDING_REVIEW**，未做微信/真机；未 push。
> - 下一个待办/试玩：按 [PLAYTEST-003](docs/playtests/PLAYTEST-003-V0.2-ALPHA-GUIDE.md) 从新局走采购→补货定价→排队→玩家收银→升级扫码→经营账单→员工离店；把剩余问题回传架构师。

> **2026-12-20 macOS 接管（TASK-MAC-001，已由架构师接受 DONE）**
> - 制作者迁至 MacBook Pro（Apple M5 / arm64），正式仓库已克隆到 `/Users/a1-6/aiworkplace/downtown_shop`；完整接管证据和报告见 [TASK-MAC-001](docs/tasks/TASK-MAC-001.md)。
> - 本机用官方 Node.js v24.22.3 / npm 11.19.1（放在工作区外层 `.tools/`，未改全局 PATH）完成 `npm ci`。`typecheck:core` 退出 0，`test:core` **39 文件 220/220**，`validate:content` **3/3**。真实 Cocos Creator 3.8.8 已打开既有 `assets/scene.scene`，H5 预览 `http://localhost:7456` 正常；实际用键盘跨三场景，完成一次采购、一次上架、虚拟摇杆输入并打开正式收银台。
> - 干净克隆的迁移修复：补提交 `assets/scenes/.gitkeep` 以保留被 `assets/scenes.meta` 引用的空目录（Git 原不保留空目录，首次测试 219/220）；未改业务逻辑或资源 UUID。macOS 命令见本文第 12 节。
> - 当前 006B–008B 仍是“已实现待人工复核”，本次没有声称完成真实成交/连续收银/多日账单/微信真机。以下 Windows 阶段记录保留为历史证据。

> **最新状态（2026-12-19 连续开发授权，尚非最终交付）**
> - 已按顺序实现并提交：TASK-007B 顾客进店/路线/真实预留/FIFO排队；TASK-007C 真实收银/现金与扫码计时/连续服务；TASK-007D 动态商品与类别需求/价格接受度/经营统计/极简咨询；TASK-008 年轻店员自动收银/补货/咨询/任务切换/留店占位；TASK-008A 费用交易/工资房租/宽限/净收益；TASK-008B 两级门店成长/扩容/扫码设备解锁。
> - 当前自动化：39 测试文件、220 项通过；H5 与微信小游戏均已最终构建（2026-12-19 22:22/22:23；后续留店视觉需重建），只有 H5/微信入口级实测，不等于完整经营流程实机验收。
> - 仍未收口：扩大样本的价格/每日补货平衡对照（已有3日探索模拟与缺陷修复，见 docs/design/BUSINESS-BALANCE-SIM-2026-12-19.md）；费用独立提醒/手动补缴；真实3笔成交→升级→扫码6分钟及多日扣款的完整实机流程；员工离屏经营长时实测；正式美术/完整存档。详见 [试玩指南](docs/PLAYTEST-GUIDE.md) 与各任务文档。此前阶段记录保留如下。

> **当前状态（2026-12-19 TASK-007A 正式验收 DONE；TASK-007B 暂缓；第二轮试玩复盘后执行 TASK-006B 基础体验重构，IMPLEMENTED_PENDING_REVIEW（191/191、H5构建实测；微信/部分细节待审））**
> - **TASK-001A：DONE**，基线提交 `926a2e1`。
> - **TASK-001B/C：DONE**，项目架构师已正式验收真实 Cocos 工程接入、H5 预览、微信构建/开发者工具编译与模拟器显示；真机测试留作后续待办。
> - **TASK-002：DONE**。架构师于 2026-12-17 审查通过统一时钟、日历、多令牌暂停、确定性随机、GameSession/基础快照、Cocos 接入与调试 HUD；TASK-002 的 48 个测试继续保留。
> - **TASK-003：DONE**。架构师于 2026-12-17 审查通过并接受（基于交付报告，尚未直接查看本地源码）；三张真实 Cocos 灰盒场景、统一输入、扫掠矩形碰撞、镜头/HUD 响应式适配、通用交互与保持会话的三场景切换；65 个测试、H5 与微信模拟器完整路线/触摸/暂停通过。两项回归（最终构建后台/失焦/输入清理、切换未完成位置不得存档）转入 TASK-004/后续存档约束。
> - **TASK-004：DONE**。架构师于 2026-12-18 审查通过并接受（基于交付报告，尚未直接查看本地源码）：真实 `assets/resources/configs` 的 manifest + 7 个集合、纯 TS 类型/结构化校验/只读注册表、Cocos `resources.load(JsonAsset)` 适配、地图迁移 `locations.json`、启动前加载/失败可读提示/安全重试、HUD 内容版本与商品数量。83/83 自动化测试与 `validate:content` 通过；H5 真实 JSON 三场景全路线、后台恢复不补算、真实失焦清输入通过；微信最终构建启动/版本/商品数/时间推进通过。微信最终构建触摸全路线/后台/失焦平台回归缺口不作为阻塞，转入 TASK-006 完整经营交互验收统一补测。真机仍未验证。
> - **TASK-005：DONE**。架构师于 2026-12-18 审查通过并接受（基于交付报告，尚未直接查看本地源码），确认完整案例结算前/后会计口径正确、无需返工；纯 TS 货币/钱包/账本/库存/门店经营聚合与采购、转移、改价、预留、取消、serving、结算用例，shops.json 配置扩展、独立经营快照 v1、GameRuntime 跨场景同实例、只读经营 HUD。E01–E30，18 文件 **123/123** 测试、typecheck、validate:content 通过；H5 实际编译/启动/进入老街仍保持经营摘要；微信最终构建 2026-12-18 00:50:15 success（仅编译/产物）。架构师特别要求 BigInt 中间值运算需在微信小游戏实际执行完整交易，不能仅凭构建成功判断兼容；该微信实际交易/平台交互/真机验证转 TASK-006 完整经营交互验收统一补测，不将本任务构建通过夸大为微信运行已验证。未进入 TASK-006 实施前仅完成验收记录。
> - **TASK-006：DONE（技术验收通过并完成首轮人工试玩）**。四类真实经营弹窗、统一弹窗/暂停/输入/关闭、试营业闭环、138项测试及 H5/微信 BigInt 实测均已验收；试玩发现的问题转入 TASK-006A，历史实施见 [TASK-006.md](docs/tasks/TASK-006.md)。
> - **TASK-006A：DONE**。架构师正式验收长期归档、滑条实时Label、统一数字键盘、库存整架/商品/可售语义、经济核心回归、159/159自动化与H5；接受项目制作者人工复测“基本上没问题”，不再重复短时试玩。微信逐项自动触摸注入仍为技术债，不记为全部微信通过。详见 [TASK-006A.md](docs/tasks/TASK-006A.md)。
> - **2026-12-18 设计基线修订已落档**：统一资金账户、体验减负原则、长期路线与未来系统完整归档于 [PLAYTEST-001](docs/playtests/PLAYTEST-001-V0.1-ALPHA.md) 与 [docs/design/](docs/design/V0.2-DESIGN-PLAN.md)；长期系统均为规划、本阶段不提前实现。正式契约与未来示例区分见 DATA_SCHEMA。
> - **TASK-007A：DONE**（架构师正式验收；171/171、H5实际运行；微信动态展开缺口保留）。详见 [TASK-007A.md](docs/tasks/TASK-007A.md)。
> - **TASK-007B：暂缓**（已完成授权但未实施，不进入）。当前 **TASK-006B**：IMPLEMENTED_PENDING_REVIEW，已完成八方向、地图缩短、两级分类、库存视觉基础、双栏采购、补货筛选/一键补货、多级定价滑条沿用与紧凑HUD；191/191测试、H5构建与关键界面实测，微信最终启动核对，细节缺口详见TASK-006B。
> - 当前仍是灰盒经营原型；真实顾客表现/排队/员工/费用/动态市场/天气/损耗/生活/关系/正式美术/完整存档未实现。Git 尚无新提交授权，继续暂存不提交/不推送。

- **唯一 Git 根 / 项目根**：`D:\aiworkplace\gamedev\town-shop`
- 临时引擎来源（保留，不再作为第二工程根）：`D:\aiworkplace\gamedev\town-shop-engine-temp`
- 源资料（只读）：`D:\aiworkplace\gamedev\townshop\TownShopDesign`；原始 ZIP 保持原位，未修改。
- 根规范：[AGENTS.md](AGENTS.md)；文档：[GDD](docs/GDD.md)、[MVP](docs/MVP.md)、[ARCHITECTURE](docs/ARCHITECTURE.md)、[DATA_SCHEMA](docs/DATA_SCHEMA.md)、[ROADMAP](docs/ROADMAP.md)、[DECISIONS](docs/DECISIONS.md)、[TASK-002](docs/tasks/TASK-002.md)、[TASK-003](docs/tasks/TASK-003.md)。
- 说明：`AGENTS.md` 的“当前开发边界”是初始化阶段文字；用户已要求工程代理与项目架构师协作，架构师在“游戏开发入门建议”对话中依次验收 B/C、TASK-002/003/004 并下发/授权后续任务。当前 TASK-005 已实施待审查，不自动进入 TASK-006。

</details>

## 2. 环境（2026-12-17 实测）

| 工具 | 结果 |
|---|---|
| Node.js / npm | v24.22.1 / 11.19.1；本机 PowerShell 禁用 `npm.ps1`，使用 `npm.cmd` |
| Git | 2.56.0.windows.3；提交身份仅本仓库本地配置，全局未改 |
| Cocos Creator | **3.8.8**，`D:\app\cocos\editors\Creator\3.8.8\CocosCreator.exe`；实际 Editor 保存场景、H5 预览与微信构建 |
| Cocos Dashboard | 2.2.2.1515 |
| 微信开发者工具 | Stable **2.02.2612010**，`D:\app\微信web开发者工具\微信开发者工具.exe`；实际导入、编译、模拟器运行 |
| 微信测试身份 | Creator 默认测试 AppID `wx6ac3f5090a6b99c5`；工具官方“使用测试号”分配 `wx7cd3c41341aab1e9`。无真实 AppID、无上传/审核/发布 |

当前代理环境继承 `ELECTRON_RUN_AS_NODE=1`，启动微信开发者工具时仅为子进程移除该变量；未修改系统环境。微信开发者工具登录态由工具自身维护，本仓库不记录凭据。

## 3. 当前结构

```text
town-shop/
├── AGENTS.md / README.md / package.json / package-lock.json
├── tsconfig.json / tsconfig.core.json / vitest.config.ts
├── .creator/default-meta.json
├── assets/
│   ├── scene.scene / OldStreet.scene / Market.scene（及 Editor 生成的 .meta）
│   └── scripts/
│       ├── domain/time/{GameTime,GameCalendar,PauseTokens,WorldClock}.ts
│       ├── domain/random/DeterministicRandom.ts
│       ├── domain/world/{WorldPosition,RegionDefinition,DefaultRegions}.ts
│       ├── application/session/{SessionSnapshot,GameSession}.ts
│       ├── application/world/{PlayerInput,PlayerLocationState,InteractionTarget,WorldNavigation}.ts
│       ├── presentation/debug/ClockDebugView.ts
│       ├── presentation/input/{KeyboardInput,VirtualJoystick,VirtualInteractButton}.ts
│       ├── presentation/world/{WorldView,CameraController,PlayerController,SceneTransitionController}.ts
│       └── bootstrap/{GameRuntime,GameBootstrap}.ts
│   # 每个脚本/目录有 Editor 生成的 .meta（未手写）
├── docs/（GDD、MVP、ARCHITECTURE、DATA_SCHEMA、ROADMAP、DECISIONS、tasks/）
├── tests/
│   ├── unit/initialization.test.ts
│   ├── unit/time/{GameCalendar,WorldClock}.test.ts
│   ├── unit/random/DeterministicRandom.test.ts
│   ├── unit/session/GameSession.test.ts
│   ├── unit/world/{PlayerInput,RegionRegistry,WorldNavigation}.test.ts
│   ├── unit/architecture/coreIndependence.test.ts
│   └── fixtures/initialization-manifest.json
├── settings/v2/packages/（7 个真实 Editor 设置）
├── library/、temp/、profiles/、build/、node_modules/（忽略）
└── tools/package-private-keys/*.key（构建生成私钥，忽略，未暂存）
```

- `domain` 与 `application` 是纯 TypeScript，不 import `cc`/`wx`/DOM/Node API，不读取系统日期或 `Math.random()`；`presentation`/`bootstrap` 才依赖 Cocos。
- `GameRuntime` 是跨场景的唯一会话所有者（GameSession + WorldNavigation + 手动暂停令牌）；每个场景的 `GameBootstrap` 挂在 Canvas 上，装配本场景世界/输入/HUD 并唯一驱动时钟。`ClockDebugView` 在运行时创建 `DebugHud` 子节点，只读刷新并转发暂停/交互按钮；虚拟摇杆/交互按钮也由运行时创建，不写回 Editor 场景。
- 三个场景均由 Cocos Creator 3.8.8 Editor 复制/重命名并保存，具有真实 `.meta`；`assets/scene.scene` 复用为杂货店（registry sceneName `scene`），`OldStreet.scene`/`Market.scene` 为 Editor 生成的真实场景。所有游戏内容由运行时 `WorldView` 根据 `RegionDefinition` 绘制为灰盒占位，不把运行时节点序列化进场景。
- Editor 中 `TitleLabel` 是独立子节点；Canvas 不再有 `cc.Label`。Editor 序列化的 Canvas UITransform 仍保留历史缩小的 597.97×50.4（Inspector 锁定），TASK-003 已改为运行时读取 `view.getVisibleSize()` 对齐真实可见尺寸，并据此布局镜头、标题、HUD、摇杆与交互按钮（含长屏手机可见高度较小的缩放策略）；详见 DECISIONS ADR-014。

## 4. TASK-002 功能与已验证结果

### 4.1 实际功能

- `WorldClock`：默认新档第 1 天 08:00；默认 625 现实毫秒 = 1 游戏分钟；整数毫秒余量累积；`advanceRealTime` / `advanceGameMinutes` 返回 from/to、推进分钟、跨日/跨季计数；非法输入抛带错误码异常且不改状态。
- `GameCalendar`：默认 1440 分/日、28 日/季、4 季/年、春夏秋冬；年/季/日/时分从统一时间推导；支持经校验的自定义速度/日历。
- 暂停：多令牌；暂停时现实时间不推进/不累积，保留游戏分钟余量；暂停时显式 `advanceGameMinutes` 拒绝；释放已释放/未知令牌不影响其他暂停。
- 生命周期：使用 Cocos 3.8.8 `Game.EVENT_HIDE/EVENT_SHOW`，后台挂起令牌并在恢复时丢弃首帧 delta；6 秒最小化 H5 实测不补算。
- `xorshift32-v1`：可播种、导出/恢复状态、固定输出向量；拒绝零种子/零状态/未知算法；查询与 HUD 不消耗随机序列。
- `GameSession`：创建/恢复、时间/日期/配置查询、RNG、暂停与快照；快照 v1 JSON 往返一致，配置自描述，外部修改快照/查询结果不影响内部；不是完整游戏存档。
- 调试 HUD：标题 `小城有间店 — Development Build`；`第 1 年 · 春季第 1 天`；时间；`Running/Paused`；`RNG: xorshift32-v1`；`1 min = 625 ms`；空格/按钮暂停恢复。

### 4.2 实际检查结果

| 检查 | 实际结果 |
|---|---|
| `npm.cmd run typecheck:core` | 退出码 **0** |
| `npm.cmd run test:core` | 退出码 **0**，**6 个测试文件、48/48 用例通过** |
| Cocos Creator 3.8.8 打开/保存 | 通过；Canvas→Camera、TitleLabel；Canvas 上挂 GameBootstrap；Editor 无 `*` |
| H5 预览 | 通过；`http://localhost:7456` 显示 HUD，时间持续推进；点击暂停后 09:31 保持 Paused 2.5s，恢复后 09:36 Running；HUD 60 FPS |
| H5 后台 | 通过；实际 7621ms 窗口最小化期间 HUD 12:57→12:59，只增加约2游戏分钟（正常约12分钟），不补算 |
| 微信构建 | Creator Build **20:15:08 success**；`build/wechatgame/game.json` `deviceOrientation=landscapeRight`；约 3.08 MB、31 文件 |
| 微信开发者工具模拟器 | 通过；清理旧项目编译缓存后横屏 HUD 正常：08:32→09:03 推进；点击后 10:05 Paused 冻结≥2.5s；恢复后 10:08 Running；0 个红色 error，1 条非阻塞 warning（已知 `gamecaches/checklist.json` 提示） |
| 真机 / 微信真机性能 | **未验证**；未上传/审核/发布；H5 60 FPS 不代表微信/真机 |

## 5. TASK-003 灰盒移动、地图、镜头与交互（DONE）

### 5.1 已实现

- **三张原创灰盒地图**：`scene_shop` 杂货店 30×22（960×704 世界单位，货架/收银台/库存区/底部门口）；`scene_old_street` 老城街道 64×32（2048×1024，南北两排建筑、中间可行走街道、西/东连接出口与公告栏）；`scene_market` 农贸市场 42×26（1344×832，上下两排共 8 个摊位、中央采购点、左侧入口/出口与通行过道）。完整布局/出生点/出口/交互半径见 `assets/scripts/domain/world/DefaultRegions.ts` 与 `docs/tasks/TASK-003.md`。
- **输入与移动**：键盘 W/A/S/D 与方向键、E 交互、空格调试暂停；手机左下虚拟摇杆、右下交互按钮。两者经 `PlayerInput`/`MoveIntent` 统一状态进入同一 `WorldNavigation.movePlayer`；同轴反向抵消，跨轴 `|x|>=|y|` 水平优先，摇杆归一化；松开/取消停止；失焦/隐藏/暂停/切图清理输入。默认 128 世界单位/现实秒，可配置；移动使用现实秒，不随游戏时间倍率改变；暂停时不动。
- **碰撞与镜头**：轴对齐矩形扫掠（x/y 顺序、最近障碍/边界），大帧时间不穿透、可贴墙滑动；地图边界/出生点/障碍由注册表校验。镜头跟随玩家、接近地图边缘夹边、小地图居中；切换后立即按目标出生点重算。HUD 独立于 WorldView，Canvas 使用真实可见尺寸响应式适配长屏横屏手机。
- **通用交互与切换**：最近目标（距离优先，同距按稳定 ID 字典序）；按 `type` 显示提示/占位反馈（`scene_exit`/`shelf`/`checkout`/`storage`/`supplier`/`notice_board`），不按具体商品名硬编码；E 或触摸按钮仅在边沿消费一次。`WorldNavigation.transitionToExit` 校验出口→暂停自身令牌→更新逻辑位置→加载场景；失败回滚位置并释放自身令牌，不破坏其他暂停令牌。`GameRuntime` 跨场景保持同一 `GameSession`/`WorldNavigation`，HUD 时钟连续、RNG 状态未重置、无重复驱动器。

### 5.2 实际检查结果（2026-12-17）

| 检查 | 实际结果 |
|---|---|
| `npm.cmd run typecheck:core` | 退出码 **0** |
| `npm.cmd run test:core` | 退出码 **0**，**9 个测试文件、65/65 用例通过**（TASK-002 的 48 项全部保留，新增输入 4、区域 2、移动/交互/切换 11，其中 M04–M06/M09–M15 与镜头动态视口覆盖） |
| Cocos Creator 3.8.8 | 通过；Editor 实际复制/重命名/保存 `OldStreet.scene`、`Market.scene`（各带真实 `.meta`），与 `scene.scene` 共三个场景；脚本 0 error |
| H5（Chrome `http://localhost:7456`） | **最终代码通过**；16:9 全屏重载后从第3天07:37杂货店开始，键盘 S 到门口→E 进 OldStreet（09:24）→D 到东口→E 进 Market（10:57）→S/D 到采购点显示 `[E] 查看采购点`→E 显示「市场采购点」占位（12:21）→A/W/A 到西口→E 回 OldStreet（13:48）→A 到杂货店西口→E 回 Shop（15:20）；区域名/时钟连续无重置，标题/HUD/摇杆/交互按钮/地图完整可见。初版另实测键盘碰撞收银台左缘、边界、收银台占位、鼠标拖摇杆、触摸交互按钮、空格/HUD 暂停冻结/恢复；最终构建未再单独重测后台恢复。 |
| 微信构建 | Creator Build 最终 **2026-12-17 22:26:09 success**（28 s）；`build/wechatgame/assets/main/config.json` 含 3 个场景（`scene.scene`、`OldStreet.scene`、`Market.scene`）；`game.json` `deviceOrientation=landscapeRight`；`project.config.json` 本地仅重设 `libVersion=3.15.3`、官方测试号 `wx7cd3c41341aab1e9` |
| 微信 DevTools 2.02.2612010 模拟器（iPhone 12/13 横屏） | **最终构建通过**：清理项目专属编译缓存并重启后，0 个红色 error（1 条已知非阻塞 warning）；触摸摇杆从杂货店出生点向下到门口→触摸交互进老城街道→摇杆向东到出口→进农贸市场→摇杆下/右到采购点→触摸交互显示「市场采购点」占位→原路返回老城街道→向西回杂货店；HUD 区域名/时间连续（08:31→…→18:27→20:33），LoadScene 日志 `scene→OldStreet→Market→OldStreet→scene`，无重置/重复驱动。触摸暂停按钮后时间冻结在 20:33、摇杆输入被清空；恢复后 20:36 且无残留移动；新摇杆触摸可继续移动。HUD 标题/区域/时间/暂停按钮、摇杆、交互按钮和 OldStreet 出生点均完整可见。 |
| 真机 / 微信真机 | **未验证**；安全区刘海/底部手势、性能/FPS/内存与横竖屏切换仍留后续；未上传/审核/发布 |

### 5.3 复现 TASK-003 人工验收

1. Cocos Creator 3.8.8 打开工程，确认 Assets 有 `scene`、`OldStreet`、`Market` 三个真实场景（各带 `.meta`），打开 `scene.scene` 点 Browser 预览。
2. 按住 D 撞收银台、S 到下边界；按住/松开键确认立即停。走到收银台下方/右侧显示 `[E] 查看收银台`，按 E 查看占位提示。走到门口按 E 进老城街道；沿街按住 D 到右侧出口，按 E 进农贸市场；走到中央采购点按 E 看占位；原路返回确认区域名切换而时间不回退。
3. H5 拖左下摇杆、点右下交互按钮；空格/HUD 暂停时移动与时钟停止，恢复后继续。后台最小化恢复不应补算。
4. 微信构建：Build 配置的 Scenes 列表必须勾选全部三个场景，不能只勾起始 `scene.scene`；Rebuild 后按第 6.3 节重设本地基础库/测试号，清项目缓存并重启 DevTools，再做第 2–3 步触摸路线（本机模拟器需用按住约 0.18s 的触摸点击触发交互按钮）。

## 6. 运行、测试与构建复现

### 6.1 独立检查

```powershell
Set-Location 'D:\aiworkplace\gamedev\town-shop'
npm.cmd ci --ignore-scripts --no-fund --no-audit
npm.cmd run typecheck:core
npm.cmd run test:core
```

### 6.2 Cocos H5 调试

1. 用 Cocos Creator 3.8.8 打开 `town-shop`，打开 `assets/scene.scene`，确认 Canvas 下有 TitleLabel 且 Canvas 上挂 GameBootstrap。
2. 点击工具栏 Browser 预览，在 Chrome `http://localhost:7456` 查看调试 HUD。
3. 等待时间递增；点击“暂停（空格）”或按空格，应显示 `Paused` 且时间冻结；再点击/按空格显示 `Running` 并继续。
4. 切换到后台/最小化再恢复，不应补算后台时间。

### 6.3 微信小游戏

1. Creator Build 面板选择 **WeChat Mini Game**，起始场景 `db://assets/scene.scene`，Orientation **Landscape**；在 Configuration 的 Scenes 列表勾选 `scene.scene`、`OldStreet.scene`、`Market.scene` 三个场景（只勾起始场景会导致运行时找不到 OldStreet/Market），Rebuild，等待 `build/wechatgame` success。检查 `build/wechatgame/assets/main/config.json` 的 `scenes` 含三项。
2. Creator 会重置已忽略的 `build/wechatgame/project.config.json` 为默认 `wx6ac3f5090a6b99c5` / `widelyUsed`。本机 DevTools 2.02.2612010 需在“本地设置/调试基础库”选择 **3.15.3**，并使用工具分配的官方测试号（本次 `wx7cd3c41341aab1e9`）；也可只对忽略的构建副本设置 `appid` 与 `libVersion`。本机兼容配置未写入跟踪源码。
3. 用微信开发者工具导入/打开 `build/wechatgame`，编译并信任运行。预期横屏黑底显示完整 HUD，按钮/空格可暂停恢复；仍不上传/发布。
4. **编译缓存注意**：TASK-002 第一次重编译曾出现 `Error 3817 ... Canvas, 3`（旧编译缓存导致脚本组件被移除，HUD 不显示）。清除该项目专属的 `WeappCache/WeappCompileCache/<项目哈希>` 缓存目录并重启 DevTools 后，同一构建无需修改代码即正常显示。若再次出现 3817，先确认构建场景/脚本类型 ID 一致，再清理项目编译缓存；不要手改 `.scene`。
5. 真机运行、FPS/内存、安全区、横竖屏切换未验证。

## 7. 已知问题、技术债与边界

- **Canvas 序列化尺寸历史值**：Editor 中 Canvas UITransform 仍为 597.96875×50.4（锁定的历史值，不手改场景）；TASK-003 运行时用 `view.getVisibleSize()` 对齐真实可见尺寸并响应式布局镜头/HUD，H5 16:9 与微信长屏模拟器均完整显示。后续若重设 Canvas 模板应复核；不要通过 Label 直接挂 Canvas 再改其尺寸。详见 ADR-014。
- **DevTools 编译缓存**：属于工具生成的忽略缓存；本次只清项目专属目录，不提交、不把它当游戏代码。
- **微信构建配置**：Landscape 任务配置在忽略的 `profiles/`；测试 AppID/基础库在忽略的 `build/.../project.config.json`；新环境需按第 5.3 节重设。`*.key` 私钥绝不提交。
- **快照范围**：会话级基础快照 v1（时钟/余量/RNG/配置），不是完整游戏存档；TASK-012 再做完整存档与迁移。
- **性能/真机**：未验证微信真机、微信模拟器帧率/内存、安全区/横竖屏；H5 60 FPS 仅本次桌面浏览器 HUD 读数。
- **未提交**：TASK-001A 是唯一提交 `926a2e1ba2c4a50e16f309fc2561a0bca95b47c1`；B/C 已验收，TASK-002 已验收 DONE，TASK-003 当前待审查；均无 commit 授权。无自动 commit/push。
- **交互/移动边界**：仅轴对齐静态矩形灰盒，不含斜坡/圆形/动态障碍/NPC 寻路；占位反馈尚未接入库存/采购真实界面；真机安全区/性能/横竖屏切换未验证。窗口失焦/后台恢复在 TASK-002 验证过，TASK-003 最终构建未再单独复验。

## 8. 记录与验收

- TASK-001A 记录：[docs/tasks/TASK-001A.md](docs/tasks/TASK-001A.md)
- TASK-001B/C 实测与架构师验收：[TASK-001B.md](docs/tasks/TASK-001B.md)、[TASK-001C.md](docs/tasks/TASK-001C.md)
- TASK-002 实施与验收报告：[TASK-002.md](docs/tasks/TASK-002.md)
- TASK-003 实施报告（模块树、三图布局、M01–M15、H5/微信证据、技术债与 Git）：[TASK-003.md](docs/tasks/TASK-003.md)
- 决策：[DECISIONS.md](docs/DECISIONS.md) ADR-008～015；数据契约：[DATA_SCHEMA.md](docs/DATA_SCHEMA.md) 8.1–8.2；架构实现说明：[ARCHITECTURE.md](docs/ARCHITECTURE.md) 第9节。
- 下一步：执行架构师已授权的 TASK-006（商店经营交互与首个可玩原型）；不自动进入 TASK-007。
- TASK-004 完整记录：[TASK-004.md](docs/tasks/TASK-004.md)；TASK-005 完整记录：[TASK-005.md](docs/tasks/TASK-005.md)。

## 9. TASK-004 配置注册、内容加载与数据校验（DONE）

- **真实配置**：`assets/resources/configs/manifest.json`（schemaVersion 1、contentVersion 0.1.0、7 集合）；`balance.json`（初始时间/日历/625ms/初始资金300000分/移动速度128/网格32/碰撞14×10/初始区域与出生点/初始随机种子）；`categories.json` 4 类；`items.json` 10 商品（ID/名称/类别/进价/参考售价与 DATA_SCHEMA 表一致）；`suppliers.json` 1 个农贸市场批发商（区域 scene_market、采购交互点 supplier_market、供应10商品）；`equipment.json` 2 个（基础收银台/扫码支付设备）；`shop_levels.json` 2 个（LV1 街边小卖部、LV2 社区杂货店）；`locations.json` 3 张地图（完整迁移障碍/出生点/出口/交互/尺寸，tile 与碰撞来自 balance，无生产 TS 硬编码地图）。
- **模块**：纯 domain `domain/config/{ConfigTypes,ConfigValidator,ConfigRegistry}.ts`；纯 application `application/config/{ConfigSource,LoadGameConfig}.ts`；Cocos 适配 `infrastructure/config/CocosConfigSource.ts`；启动状态界面 `presentation/config/ConfigStatusView.ts`。`GameRuntime.getOrLoad(ConfigSource)` 只加载一次并跨场景持有配置注册表/会话/导航；`GameBootstrap` 在配置成功前不推进时钟，失败显示结构化错误且可安全重试；`GameSession.createNew`/`WorldNavigation` 不再保留独立默认参数，新游戏由校验后的 balance 显式初始化。
- **校验**：结构化 `ConfigValidationError.issues`（collection/recordId/fieldPath/code/message）；拒绝不支持 schemaVersion、非法 contentVersion、未知/重复/缺失集合、重复 ID、非法金额/数量、坏类别/供应商/设备/等级引用、地图坏出口/出生点、供应商采购交互点/商品引用不一致等；查询结果深冻结。
- **自动化**：`npm.cmd run typecheck:core` →0；`npm.cmd run test:core` → **12 文件、83/83 通过**；`npm.cmd run validate:content` → **退出0、3/3 通过（读取实际 resources/configs JSON）**。C01–C18 覆盖见 `docs/tasks/TASK-004.md`。
- **H5 回归**：真实 JSON 启动，HUD 显示 `内容 v0.1.0 · 商品 10`；第1天08:51→12:23 完成 杂货店→老城街道→农贸市场→采购点占位→老城街道→杂货店，区域/时间连续，无配置重载/会话重建；10s 最小化前后 14:19→14:27（+8游戏分钟，正常10s应约+16分钟以上）不补算；真实失焦（Creator 获焦）清空按住 D，恢复后角色位置不再变化。
- **微信回归**：最终 Build **2026-12-17 23:56:58 success**；3 场景；resources bundle 含真实配置 JSON；模拟器启动成功，HUD 显示内容 v0.1.0/商品10，08:42→推进、0红error/1已知warning。TASK-004 最终构建的触摸全路线未完成：本次会话 CUA 的窗口级鼠标注入对重启后的微信 DevTools 模拟器不再送达（键盘 Ctrl+R 可触发重编译，但触摸摇杆/按钮与 Space 均未进入游戏；TASK-003 最终构建同法触摸全路线已通过），故只报告启动/内容读取/时间推进通过，不声称 TASK-004 微信全路线/暂停/后台已复验。真机仍未验证。
- **遗留**：微信 TASK-004 最终构建全路线待人工/可用的系统输入复验；H5 当前证据仅桌面 Chrome；`GameSession` 新参数契约变更仅影响测试/运行时装配，旧会话快照 v1 恢复测试仍通过且运行中会话不会因加载新配置改速；完整存档/热重载不在范围。

## 10. TASK-005 货币、库存、账本、采购及销售结算系统（DONE）

- **实际新增**：`domain/economy/{EconomyError,Money,Wallet,Ledger}.ts`、`domain/inventory/{InventoryRecord,InventoryContainer}.ts`、`domain/shop/{SaleOrder,ShopState,ShopEconomy}.ts`；`application/economy/{PurchaseStock,TransferStock,SetRetailPrice,ReserveSaleOrder,BeginServingOrder,CancelSaleOrder,CheckoutOrder}.ts`；真实 `assets/resources/configs/shops.json`（shop_main，scene_shop，等级1，基础收银台，仓库 warehouse_main 容量200，货架 shop_shelf_snacks/daily/stationery 各40，价格边界1..1000000分）；manifest 现声明8集合；ConfigTypes/Validator/Registry 扩展 shops 引用校验/只读查询。
- **经营规则**：全部金额整数分，BigInt 中间值防溢出；钱包非负；仓库/货架分离；移动加权平均实际总成本，`floor(totalCost×take/qty)` 整分分摊、余分留剩余、取尽结清；采购只按配置进价、即时到账、整单原子；转移/下架只动未预留量、成本随货、不写账本；实际售价独立于冻结配置、默认参考售价、可低于成本；订单 reserved→serving→completed 或取消，预留锁价不扣库存/不入账；checkout 原子扣库存/释放预留/计成本/入钱包/写账本/置完成；工资/租金/水电/损耗未实现，只报告毛利润。
- **原子与幂等**：每个修改命令在克隆草稿上完成，成功才一次性替换钱包/账本/容器/订单/价格/幂等记录；失败原状态完全不变。稳定ID `purchase:<id>`/`sale:<orderId>`/`transfer:<id>`；同ID同参数返回原稳定结果 `idempotent:true`，不同参数 `IDEMPOTENCY_CONFLICT` 不覆盖；重复采购/转移/销售均不会二次扣款/入库/移动/入账/写账本。订单重复行拒绝；已完成订单不重结；取消 reserved/serving 释放全部预留。
- **快照 v1**：导出纯 JSON（shopId/level/equipment/wallet/实际零售价/各容器记录含成本与预留/订单/账本/幂等记录），`ShopEconomy.restore(raw, config)` 严格校验类型、配置引用、容量、预留与在途订单、钱包与账本、幂等记录与账本/已完成订单一致等；旧 SessionSnapshot v1 未改，未接平台存储。
- **运行时**：`GameRuntime.economy` 与 config/session/navigation 同实例，场景切换不重置；HUD 只读显示 `经营：资金 ¥3000.00 · 库存 0 件`（金额格式化只在表现层）。无经营 UI，不实现 TASK-006。
- **自动化**：`typecheck:core` 退出0；`test:core` **18文件123/123通过**（原83全部保留+新增40：Money4/Inventory6/ShopEconomy19/Snapshot6/ShopConfig4/RuntimeEconomy1）；`validate:content` 退出0、3/3。E01–E30映射与完整采购/销售案例数值见 [TASK-005.md](docs/tasks/TASK-005.md)。
- **实际运行**：H5/Creator 3.8.8 最终代码实际启动显示经营摘要，实际从杂货店进入老街摘要保持、时间继续；四段往返/业务状态保持由 RuntimeEconomy 集成测试验证。微信最终构建 2026-12-18 00:50:15 success，三场景、resources 含 shops、landscapeRight；仅生产编译/产物验证，不声称微信模拟器经营交互或真机通过（已知 CUA 输入注入缺口仍如实保留）。
- **验收/遗留**：架构师确认完整案例表是结算前/后两组状态：钱包2989/2995、销售额0/6、库存价值11/6.60、毛利0/1.60，实现正确、无需返工；认可123项测试、守恒、原子/幂等/预留机制。日汇总剩余库存价值是查询时点非历史回溯；幂等记录增长、后续多端并发/存档迁移留技术债；BigInt 实际微信小游戏交易验证与平台回归转 TASK-006。Git 无新 commit/push。

## 11. TASK-006 商店经营交互与首个可玩原型（IMPLEMENTED_PENDING_REVIEW）

- **界面/模块**：`presentation/shop/ShopUiController.ts` 纯逻辑视图控制器（不依赖 Cocos），`ShopView.ts` 灰盒渲染并只转发触摸；`presentation/ui/ModalController.ts` 统一遮罩/面板/按钮/常驻关闭；`OperatingSummaryView.ts`、`EconomyFeedback.ts`、`MoneyFormat.ts` 纯展示；`GameBootstrap` 将 supplier→采购、storage→库存、shelf→货架、checkout→试营业收银，Escape/触摸关闭、输入清理；`ClockDebugView` 增加经营摘要与临时引导。所有写操作只调用 TASK-005 应用用例。
- **实际操作**：采购显示10商品配置进价/参考价/持有库存/选购数量/合计/预计资金/仓库容量，−/+与提交；库存显示仓库占用/价值与各商品仓/架/预留/成本；货架选择商品、补货数量、补货上架、下架未预留库存、整数分价格步进/恢复参考价、参考/实际单件毛利；收银显示试营业顾客独立订单、锁定售价、应收、reserved→serving→现金模拟→真实小票、8项经营报告；缺货/资金不足/容量/预留/价格边界等中文反馈，失败不变。关闭收银取消未完成订单释放预留不增收入。
- **试营业规则**：仅控制器内独立测试场景规则按配置顺序选首个可用货架商品，最多4件且不超过可用量；不写经济核心、不按名称分支；订单/顾客ID独立；TASK-007 可替换顾客来源/排队。
- **暂停/输入**：打开取得唯一 `shop-ui-modal` 令牌并清输入/帧累积；关闭只释放自身令牌，不破坏手动/后台暂停；Escape/右上常驻关闭均可；微信胶囊避让后关闭按钮仍可触摸。
- **自动化**：`typecheck:core` 0；`test:core` **19文件138/138通过**（原123+ShopUiController15项 U01–U14/引导）；`validate:content` 0、3/3。详见 [TASK-006.md](docs/tasks/TASK-006.md)。
- **真实完整流程**：H5（Chrome/Creator3.8.8）实际采购10水→资金¥2989→回店仓库10→上架6→价格±0.10回¥1.50→试营业预留4→serving→结算，报告最终资金¥2995.00、仓库4、货架2、采购支出¥11.00、营业额¥6.00、销售成本¥4.40、毛利润¥1.60、库存价值¥6.60。微信最终构建 **2026-12-18 15:44:13 success** 在清缓存重启后的 DevTools 模拟器用真实触摸完整重复同一流程并通过，BigInt 采购/转移/结算实际运行成功；同时修复 Babel Map spread clone 崩溃、遮罩祖先吞按钮、系统胶囊盖关闭按钮。真机/全机型安全区未验证；微信紧凑 HUD 信息较密，待制作者试玩反馈。
- **Git/下一步**：TASK-006起始staged tree `428bfefae87c9c8420d9dd8be1cfed3b2df2ff5f`；交付最终staged tree见报告。无新commit/push。等待架构师审查及项目制作者试玩；不自动进入 TASK-007。

## 12. macOS 运行命令（TASK-MAC-001 实测，2026-12-20）

本次实际使用的项目本地工具链：

```bash
export PATH="/Users/a1-6/aiworkplace/.tools/node-v24.22.3-darwin-arm64/bin:$PATH"
cd /Users/a1-6/aiworkplace/downtown_shop
node --version        # v24.22.3
npm --version         # 11.19.1
npm ci --no-fund --no-audit
npm run typecheck:core
npm run test:core
npm run validate:content
```

- 这台 Mac 初始 PATH 没有 `node`/`npm`；官方 Node 发行包解压在工作区外层 `.tools/`，未改全局 PATH、未提交 `node_modules`。换新机时安装 Node ≥24、npm 11.19.1（或项目锁定的等价版本）后，在仓库根执行同样的 npm 命令即可。
- Cocos Creator 实际安装：`/Applications/Cocos/Creator/3.8.8/CocosCreator.app`（Dashboard 2.2.2）。本次成功路径：打开 Cocos Dashboard → 导入 `/Users/a1-6/aiworkplace/downtown_shop` → 在项目条目菜单点“打开” → 编辑器内双击 `assets/scene.scene` → 点顶部预览三角 → Chrome 打开 `http://localhost:7456`。
- 本环境的自动化 shell 继承 `ELECTRON_RUN_AS_NODE=1`，直接启动 Creator 二进制会报 `bad option: --project`；若必须从该 shell 调 CLI，先移除该变量并保证 Creator 登录态有效。实际验证使用已登录的 Dashboard 打开，未手改或重新生成 `.scene`/`.meta`。
- 打开 Editor 会自动生成被忽略的 `library/`、`temp/`、`profiles/`；它们是本机缓存，不提交。完整验证结果、截图、未验证边界与迁移发现见 [TASK-MAC-001](docs/tasks/TASK-MAC-001.md)。
