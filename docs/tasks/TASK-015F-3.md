# TASK-015F-3 — 主角完整八方向行走（P0；015F-2 v2B 已通过后正式启动）

状态（2026-12-26 02:45）：**进行中**。015F-2 v2B 已由架构师正式通过（审核基线 commit `8935335`），并正式授权 TASK-015F-3。**未获最终通过前不开放用户验收**；生产默认速度暂不改（192px/s）；015H、A方案（64px/s/C32/16fps）、已通过的右向 v3 与 015F-2 四方向冻结保留。

## 1. 架构师最终审核清单（[verdict](../evidence/UI-FOLLOWUP-11-2026-12-26-015f2/architect-reply-015f2-verdict.md)）
- 完整八方向图集，无占位方向：384×648px，72帧，8列×9行。
  - col0 保留正面 v2；col1 新增（左下）；col2 正式左向；col3 新增（左上）；col4 保留背面 v2B；col5 新增（右上）；col6 冻结右向 v3；col7 保留右下 v2B。
  - 左向/左下可用对应镜像为基础，但须检查发型/服装/解剖学生理左右脚一致性。**镜像若导致解剖左右脚互换：八帧循环偏移四帧 + 同步转换接触表，不沿用原行号**。
  - **右上/左上必须真正背面三分之四透视**（不可用正背面镜像冒充）。
- 保持 A 方案：64px/s、周期32px、单步16px、16fps、4px/帧；生产默认速度暂不改；最终生产速度在 015F-3 综合评估移动效率后由架构师裁定；不得直接把新步态与192px/s组合上线。
- 最终审核项：完整八向图集无占位；八向比例/锚点/服装/相位一致；八向2D接触漂移达阈值；连续转向/180°反向/起步/停止无异常；斜向速度归一化、贴墙碰撞正常；正常镜头跟随+高刷新率无抽搐/无idle闪回；主角与NPC同屏行走协调；015H完整回归；实际地图长距离移动效率评估；**完全无调试标记/PiP/说明覆盖层的正常游戏录像**。
- 脚掌滚动锚点约束（015F-2 verdict）：允许作为工程测量口径；锚点始终属同一解剖支撑脚；变化符合脚跟着地→脚掌承重→脚尖蹬离；遮挡估计标 `estimated`；不得为压低漂移任意选靴内像素；alpha255单测≠真实地面接触点证明；最终仍以正常画面自然度优先。
- 流程：完成八向整合及校准后提交 **TASK-015F-3 v1** 审核；未最终通过不交用户。

## 2. 素材与进度
- 02:41 架构师交付 **左上 col3 / 右上 col5 背面3/4 九帧候选**（`art-source/.../architect-art/015f2-up-{left,right}-candidate-v1.png`，1024×1536 RGBA，alpha max254）。切帧修正（原图像素）：左上 col1 −4 / col2 +2 / col3 0；右上 col1 −2 / col2 +1 / col3 0；Y 0。见 [015F-3 art reply](../evidence/UI-FOLLOWUP-12-2026-12-26-015f3/architect-reply-015f3-art.md)。
- 02:44 切帧后实测：两张候选 **各只有单脚前伸的半周期**——左上 row1/4/8 均为屏幕左靴抬高、无右靴前伸相；右上 row1/4/8 均为屏幕右靴抬高、无左靴前伸相；row2/3/5/6/7 多为单低位靴。已向架构师报实测并申请裁定/修正（附件050/051）。在裁定前，up_left/up_right 仅用 up v2B 镜像占位做 control/phase 工程验证，**不当作最终美术**。
- 镜像方案已获架构师 02:42 **正式批准**：col1 左下、col2 左向 = 水平镜像 + 8帧偏移4（新row1–4=原row5–8，新row5–8=原row1–4）+ 解剖L/R交换（原像素索引；Y不变），gaitPhase 不重置。→ 已实现 `mirrorFootContactTableWithPhaseSwap`：`LEFT_FOOT_CONTACT_FRAMES`、`DOWN_LEFT_FOOT_CONTACT_FRAMES`；`build_015f3_art.py` 镜像+偏移4装配；`WorldView` 八向 col→方向表（不再用 mirrored 参数）。
- 八向图集（temp 版）：`art-source/pixel-v2/015f3/player-015f3-8dir-384x648-{detailed,coarse}.png`；已装配到 assets/reviewed temp（待 up_left/up_right 真图替换后重装/重测）；`015f3-8dir-contact-sheet-x4.jpg`。col0/4/6/7 取自 015F-2 v2B 冻结版；col1/2 镜像+偏移4；col3/5 TEMP up镜像。
- 测试：`PlayerFootContact` 新增左向/左下镜像相位测试（理论漂移：左 0、左下 沿/2D≈2、垂直≤0.71）；`CharacterAnimationSheets` 八向锚点 alpha255 校验（含镜像方向）通过；tsc0。
- 待做：up_left/up_right 真实3/4相位/锚点/漂移；八向完整H5（8向固定镜头2D、连续转向、180°反向、起步停止、斜向归一化、贴墙、正常镜头、高刷、NPC同屏）；015H回归；真实地图长距离效率；纯净正常游戏录像；最终提交。

## 3. 关键文件
- [015F-3 evidence README](../evidence/UI-FOLLOWUP-12-2026-12-26-015f3/README.md)（待写完整）
- 证据：`docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/`
- 前置：`docs/tasks/TASK-015F-2.md`、`docs/evidence/UI-FOLLOWUP-11-2026-12-26-015f2/architect-reply-015f2-verdict.md`。
