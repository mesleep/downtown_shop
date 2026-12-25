## 00. 最终通过（2026-12-26 04:43）
> **架构师 TASK-015F-3 v2 最终验收：正式通过最终工程审核**（`architect-reply-015f3-v2-verdict.md`；验收基线 commit `70472c1`）。完整方向 **8/8**、测试 **867/867**、阻塞问题 **0**；边界2D最大 **3.73px** / 全渲染最大 **5.61px**，均满足阈值。最终复核全部通过：左上/右上接触锚点纠偏、八方向2D漂移、生产默认64/C32、180°反向瞬态回归、生产默认纯净录像、NPC同屏、015H及全量回归、旧存档兼容性。
> **生产参数正式冻结**：默认行走64px/s、周期距离32px、单步16px、步态16fps、4步/秒；图集384×648、8方向72帧；192/C64仅作为开发回退方案，不向用户开放。
> **TASK-015F 正式关闭；正式开放用户试玩验收**。最终施工指令：冻结当前成果、保留本地提交、停止主动迭代人物步态；不再进行v3审核，下一步以用户实际试玩反馈为准。真实高刷新率设备及微信真机验证留待正式发布前。未 push。
> 用户试玩重点：①行走是否自然/是否抽搐或弹簧腿；②八方向转向/起步/停止是否舒适；③主角与NPC移动是否协调；④当前行走速度（64px/s）是否过慢、是否影响经营与地图探索。

## 0. v2 最小收尾（2026-12-26 04:40；架构师 04:14 v1 verdict 后）
> **状态：TASK-015F-3 v2 收尾完成，送架构师最终复核**。v1 审核基 `e802bce`：**八方向工程集成通过，最终交付暂缓**；仅剩新斜向接触锚点复核 + 生产速度落地。本轮未重做/重生成美术、未重交37s审核片。
- **接触锚点纠偏**：实际支撑脚=低位着地靴（v1 错误用了较高摆动靴/row7 高位 (26,56)）。新 up_right 表：左 `(26,61)→(23,63)→(20,66)→(18,68)→(13,69 est)`；右 `(23,61)→(19,63)→(17,67)→(15,69 est)→(10,69 est)`（row5/6/7 全部低位着地靴；row7=064 左下方右支撑靴 (17,67)）；row5左(13,69)、row8右(15,69)、row1右(10,69) 为离地过渡地面投影 estimated。up_left 镜像同步：row1 L(24,61)/R(34,69 est)、**row3 L(30,67)**、row5 L(37,69 est)/R(21,61)。
- **v2 2D 全过**：边界最大 沿2.88/垂直3.59/2D3.73；全渲染最大 沿5.21/垂直3.54/2D5.61（阈值4/6）。up_right：边界2.19/3.54/3.72、全渲染5.00/3.54/5.61；up_left：边界1.15/3.59/3.73、全渲染4.35/3.54/5.61。证据 `attachments/015f3-v2-8dir-2d-drift-chart.jpg`、`015f3-v2-updiag-anchor-overlay.jpg`。
- **生产默认落地**：`balance.json moveSpeedUnitsPerSecond=64`；`PlayerGaitProfile.ts` = 生产 `A-64-C32`（64px/s、C32、步16、16fps）+ 旧 `legacy-192-C64` 开发回退配置；`WorldView` 主角走 C32、`CharacterSpriteRegistry` player=32（employee64/customer56）；`DEFAULT_PLAYER_MOTION_TUNING.maxSpeed=64`；保存 fixture `configFingerprint` 同步为 `fnv1a64:467f9dc0cffc2118`。
- **生产默认纯净录像**：`015f3-v2-pure-production.mp4` 14.566s/873帧/59.93fps；productionConfig={64,64,32,64}，**无运行时速度/周期覆盖**；无调试/PiP/覆盖层；正常HUD/镜头。
- **v2 控制**：9 takes全60fps（59.82–60）；8向转向/180°/起停/四斜向/贴墙/正常跟随 zeroIdle0、backjumps0、colFacing0；**180°本轮无 up_left 瞬态**（v1 的1样本瞬态未复现）。
- **v2 NPC/效率**：NPC同屏生产默认64/C32（60fps/4.95s/同顾客12.6s等待）；效率 64/C32→8.16s@x1400/4.00步秒；128/C64对照4.26s；192/C64旧默认仅回退对照3.00s。
- **测试**：全量 **120文件/867项全过**；tsc0；validate3/3；定向46/46（015H 13含120/144Hz模拟）；见 `h5/015f3-v2-*`。
- 限制：120/144Hz仍Node模拟+60fps H5；up_right/up_left各3个离地估计点；其余锚点为低位着地靴 alpha=255。详见 [evidence README §0](../evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)。

# TASK-015F-3 — 主角完整八方向行走（P0；015F-2 v2B 通过后正式启动）

状态（2026-12-26 04:05）：**TASK-015F-3 v1 已整理最终送审材料，等待架构师最终审核**。用户验收保持关闭；未 push；生产默认 192px/s 未改；015H 保留；015F-2 四方向冻结。015F-2 v2B 已于 02:29 正式通过（审核基线 commit `8935335`）。
证据总入口：[UI-FOLLOWUP-12 README](../evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)；美术裁决：`architect-reply-015f3-upright-{delivery,intermediate,v2-approved}.md`；最终视频：`015f3-v1-h5-review.mp4`（37.03s/60fps）、`015f3-v1-pure-gameplay.mp4`（15.266s/59.87fps/无覆盖层）。

## 1. 架构师最终审核清单与结果
| 审核项 | 结果 | 证据 |
|---|---|---|
| 完整八向图集无占位（384×648/72帧） | **通过候选**：col0/4/6/7 冻结；col1/2 镜像+偏移4+换脚；col3 左上=右上v2镜像+偏移4+换脚；col5 右上=`up-right-redraw-v2`（03:38 美术通过）；无 TEMP | `attachments/015f3-8dir-contact-sheet-x4.jpg`；`build_015f3_art.py`；`PlayerFootContact.ts` |
| 八向比例/锚点/服装/相位一致 | 通过（架构师 v2 中间审核；row7 略遮挡、row5/6 镜像躯干轻微差异为非阻塞） | `architect-reply-015f3-upright-v2-approved.md`；`015f3-upright-*` |
| 八向 2D 接触漂移（边界≤4/全渲染≤6） | **全部通过**：全位最大 边界沿3.95/垂直3.54/2D3.95；全渲染沿5.21/垂直3.54/2D5.25 | `015f3-v1-8dir-2d-drift-chart.jpg`；`h5/015f3-8dir-final-2d-summary.json`；`015f3-v1-updiag-anchor-overlay.jpg` |
| 连续转向 / 180°反向 / 起步停止 | 通过：01-eight-turns col↔facing0/zeroIdle0/backjumps0/cols全8向；02-reverse180 0 idle/0 backjump（速度过零1 trace样本≈16ms up_left瞬态，已注明）；03-start-stop 停步=row0/相位清零，再起步row1≈0 | `h5/015f3-controls-final-controls-summary.json`；review 片 ②③④ |
| 斜向速度归一化 / 贴墙碰撞 | 通过：四斜向 vmax64、位移量级一致（±54.0–55.0）；08-wall end(900,798)、blocked2、正常(0,−1)、无穿墙、zeroIdle0 | 同上；review 片 ④⑤ |
| 正常镜头 + 高刷新无抽搐/idle闪回 | H5 正常跟随 09-normal-follow（follow354/free26首段，zeroIdle0/backjumps0/colFacing0）；60fps 各 take 58.68–60，无掉帧；120/144Hz 由 015H Node 模拟回归（13项） | controls summary；`015f3-v1-015h-and-anim-tests.txt`；review 片 ⑥ |
| 主角+NPC 同屏 | 通过：场景 scene_shop，顾客 `customer_000001` walking_to_browse→walking_to_shelf，真实等待12.6s；4.95s/296帧/59.8fps；cols[0,2,4,6] rows1..8；zeroIdle0；正常HUD/镜头 | `h5/015f3-npc-eff-final-summary.json`；`attachments/015f3-v1-npc-same-screen.jpg` |
| 实际地图长距离效率 | 已测：64/C32 到x1400 8.14s/均速61.41/4.00步秒；128/C64 4.29s/116.57/3.97步秒；192/C64当前默认 2.97s/168.14/5.92步秒；zeroIdle0；**未改生产速度，交架构师裁定** | `h5/015f3-npc-eff-final-summary.json`；README §5 |
| 真正纯净正常游戏录像 | `015f3-v1-pure-gameplay.mp4`：15.266s/914帧/59.87fps；原始 H5 帧直接编码；无调试标记/PiP/字幕/说明/进度条；仅隐藏预览 `.toolbar`；正常 HUD/跟随镜头；真实键盘八向绕行/停/反向/再起步 | 同文件；`attachments/015f3-v1-pure-frame.jpg`；`h5/015f3-pure-final-manifest.json` |
| 015H 完整回归 | 定向 32/32（PlayerAnimationClock 13 + PlayerFootContact 7 + CharacterAnimationSheets 12）；全量 **120文件/865项全过**；tsc0；validate 3/3 | `h5/015f3-v1-tests-full.txt` 等 |

## 2. 美术 / 接触表结论
- up-right v1 候选只有单脚前伸半周期→架构师给参考并批准局部重绘：v1 中间审核→v2 收尾（row7=pair1 右支撑；row5/6 patch0 镜像反向摆臂；row8微屈）→**03:38 通过，不再美术迭代**。
- 正式 up_left = 右上水平镜像+偏移4行+换脚；正式 up_right = redraw-v2；其余六向冻结。八向 final 安装至 detailed asset 与 coarse staging（QA 164/164）。
- `UP_RIGHT_FOOT_CONTACT_FRAMES` / `UP_LEFT_FOOT_CONTACT_FRAMES`：真实脚掌/前靴滚动锚点；front 靴上缘→落低→后拖；**不用 bbox y68 当前脚 Y**；每表仅 row1/5 off 过渡 1 个 estimated（up_right row5 左 (9,68)；up_left row1 右 (38,68)）；其余锚点 alpha=255。左/左下/左向均按镜像+偏移4+换脚，表同步派生。
- 2D 全八向最大：边界 along3.95/perp3.54/2D3.95；全渲染 along5.21/perp3.54/2D5.25（阈值边界≤4、全渲染≤6）。

## 3. 关键文件
- 代码：`assets/scripts/presentation/animation/PlayerFootContact.ts`（八向显式表 + 镜像相位偏移 + up_right/up_left 正式表）；`assets/scripts/presentation/world/WorldView.ts`、`assets/scripts/bootstrap/GameBootstrap.ts`（八向 col→表/调试 trace，WIP commit 8a9531d 已接入）；测试 `tests/unit/animation/PlayerFootContact.test.ts`（7）、`tests/integration/art/CharacterAnimationSheets.test.ts`（12）。
- 美术：`art-source/pixel-v2/015f3/player-015f3-up-right-redraw-v2-9frame-detailed.png`、`player-015f3-8dir-384x648-{detailed,coarse}.png`；`build_015f3_upright_redraw_v2.py`、`build_015f3_art.py`、`build_015f3_chart.py`。
- H5 证据：`docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/h5/record-015f3-{8dir,controls,npc-eff,pure}.mjs`；`analyze_015f3_{controls,npc_eff}.py`；`analyze_015f2_2d.py`（8向）；最终 `015f3-*-final-*` manifest/summary；`build_015f3_review.py`。
- 视频/图表：`015f3-v1-h5-review.mp4`、`015f3-v1-pure-gameplay.mp4`、`attachments/015f3-v1-8dir-2d-drift-chart.jpg`、`015f3-v1-updiag-anchor-overlay.jpg`、`015f3-v1-npc-same-screen.jpg`。

## 4. 已知限制 / 待架构师最终裁定
1. 未在真实 120/144Hz 手机/微信真机录；120/144Hz 为 Node 模拟（015H H02/H03/H04）+ 60fps H5。
2. 180° 反向速度过零处 1 个 trace 样本（≈16ms）facing=up_left 瞬态（col 同步/0 mismatch/无 idle/无相位回跳）。
3. up_right row5 左 / up_left row1 右为离地过渡估计（estimated，非靴像素）；其余接触锚点均为可见靴像素 alpha=255。
4. row7 支撑脚略遮挡、row5/6 镜像躯干轻微差异（架构师 03:38 接受，非阻塞）。
5. 生产默认 192 未改；A 方案 64/C32 为校准；128/C64 若采用需另校准步幅/表。
6. **TASK-015F-3 v1 等待架构师最终审核；未最终通过前不交用户、不 push、不结束。**

## 5. 复现 / 后续
- 详见 [evidence README §8](../evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)。
- 下一步：将 `015f3-v1-h5-review.mp4`、`015f3-v1-pure-gameplay.mp4`、图表、traces/测试结果提交架构师最终审核；如需修改，按审核意见局部处理后再提交 v2；通过后才开放用户验收。
