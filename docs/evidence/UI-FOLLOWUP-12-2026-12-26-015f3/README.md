# UI-FOLLOWUP-12 — TASK-015F-3：主角完整八方向行走（015F-2 v2B 通过后）

> 状态（2026-12-26 02:55）：**进行中 / 未送 015F-3 最终审核 / 用户验收关闭**。015F-2 v2B 02:29 正式通过（基线 commit `8935335`），正式授权 015F-3。**当前为 WIP：col1/col2 镜像已装配；col3/col5 暂用 up v2B 镜像占位，仅用于 control/phase 工程验证，不当作最终美术**；架构师已交付 up-left/up-right 3/4候选，但切帧实测各只有单脚前伸半周期，已申请修正；架构师正在重做右上完整步态（若成立，以相位修正镜像用于左上）。
> 冻结：col0 正面 v2、col4 背面 v2B、col6 右向 v3、col7 右下 v2B；A方案64/32/16fps；015H；生产默认192px/s（待 015F-3 效率评估后架构师裁定）。

## 已做
### 1. 镜像方案（架构师 02:42 正式批准）
- col2 左向 = 右向 v3 水平镜像；col1 左下 = 右下 v2B 水平镜像。
- **循环偏移4行**（新 row1–4 = 原 row5–8；新 row5–8 = 原 row1–4）+ **解剖学 L/R 交换**（原像素索引；Y不变）；row0 idle 镜像；gaitPhase 运行时不重置。
- 代码：`mirrorFootContactTableWithPhaseSwap`、`LEFT_FOOT_CONTACT_FRAMES`、`DOWN_LEFT_FOOT_CONTACT_FRAMES`（`PlayerFootContact.ts`）；`WorldView` col0..7→八向显式表；`build_015f3_art.py` 镜像+偏移4装配。
- 单测：左向理论边界漂移 0；左下 沿/2D≈2px、横向≤0.71px（镜像后与右斜同量级）；八向锚点 alpha255 校验通过（非估计点）。H5 temp 实测：`05-downleft` 边界沿2.0–2.31/2D2.31、全渲染5.19–5.20；`04-downright` 2.0–2.6 / 6.27（采样波动，待最终重录）；列↔facing 0 mismatch。
### 2. 八向 temp 图集（384×648，72帧）
- `art-source/pixel-v2/015f3/player-015f3-8dir-384x648-{detailed,coarse}.png`；`attachments/015f3-8dir-contact-sheet-x4.jpg`、`015f3-{down_left,left,up_left_TEMP,up_right_TEMP}-preview-x4.jpg`。
- col0/4/6/7 原样取自 015F-2；col1/2 镜像+偏移4；col3/5 TEMP up镜像。
### 3. up-left / up-right 3/4 候选（架构师 02:41 交付；切帧后待修）
- `architect-art/015f2-up-{left,right}-candidate-v1.png`；切帧 X修正：左上 −4/+2/0，右上 −2/+1/0（Y不变）；`build_015f3_updiag.py` 已切48×72 → `attachments/015f3-up_{left,right}-{9frame-detailed.png,preview-x4.jpg}`；`015f3-updiag-transform.json`；`attachments/015f3-up_{left,right}-8poses.jpg`（row1..8放大）。
- **实测缺陷**（02:44 报架构师）：左上 row1/4/8 均屏幕左靴抬高、无右靴前伸（无右脚接触相）；右上 row1/4/8 均屏幕右靴抬高、无左靴前伸。各自只有单脚前伸半周期，不能靠换行/偏移得到左右交替。→ 架构师 02:47 回复：只重做一套右上完整步态，检查两次接触是否真正换脚；若成立再允许其相位修正镜像用于左上。**等待新 up-right 候选**。
### 4. 八向控制/相位 H5（temp；`015f3-controls-temp`，9 takes，全 ~60fps）
- `h5/record-015f3-controls.mjs` / `analyze_015f3_controls.py` / `015f3-controls-temp-{manifest,controls-summary,2d-summary}.json`。
- 01-eight-turns（右→右上→上→左上→左→左下→下→右下，每段0.55s）：moving列[facing] 0 mismatch；zeroIdle0；rows1..8；phase backjumps0；phaseAdv8.662 vs step281.8/32=8.81。
- 02-reverse180（右→左→上→下）：0 mismatch；zeroIdle0；backjumps0；左转row5→6（相位0.608→0.675跨行界）、上row3→3、下phase0.971→0.004（正常wrap,row8→1）；无idle闪回。
- 03-start-stop（右/右/下/下）：zeroIdle0；列/相位连续在moving段 backjumps0；真正idle停步时相位清零（015H H08设计），再起步从row1/phase≈0开始；停步期间row0/idle。
- 04..07 四斜向：列正确；dx/dy 归一化：右下(+54.98,−54.45)、左下(−54.02,−54.02)、右上(+54.45,+54.98)、左上(−54.45,+54.98)（0.5px级差）；vmax64；step一致量级。
- 08-wall：从(900,720)持续上推2.2s → 到(900,798)停止；blocked samples2、collisionNormal(0,−1)、无穿墙、无idle闪烁；zeroIdle0。
- 09-normal-follow（正常镜头八向绕行）：follow338/free22（重载初帧）；0 mismatch；zeroIdle0；backjumps0；phaseAdv8.809。
- 2D temp：`04-downright` 边界沿2.0–2.6/2D2.6、全渲染6.27（采样抖动）；`05-downleft` 2.0–2.31/5.20（达标）；`06/07 up temp` 漂移不合格（因 temp up 镜像表无正确斜向锚点；**不用于结论**）；`08 up` 2.0/6.28与已通过一致。
- 视觉QC：`/tmp/8dir-motion-qc.jpg`（非持久）确认运动内八向列画面正确；待真 up 3/4 后重录正式。

## 待办
- [ ] 收架构师修正版 up-right 完整步态 → 切帧/相位实测/2D锚点表；若成立，相位修正镜像用于 up-left。
- [ ] 替换 col3/col5，重装配 8dir final（384×648/72帧）；重装 assets/coarse/staging；更新锚点校验。
- [ ] 八向正式 H5：8方向固定镜头2D漂移（全八向 边界/全渲染 × 沿/垂直/2D）；连续转向、180°反向、起步停止、四斜向归一化、贴墙碰撞、正常镜头、高刷无抽搐、玩家+NPC同屏、015H回归。
- [ ] 真实地图长距离效率评估（64/192等；生产默认先不改）。
- [ ] 完全纯净正常游戏录像（无调试标记/无PiP/无说明覆盖层）。
- [ ] 文档/README/ROADMAP/任务更新、全量测试/validate、本地 commit、提交 **TASK-015F-3 v1** 审核。未获最终通过不交用户。
