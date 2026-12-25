# UI-FOLLOWUP-11 — TASK-015F-2：四代表方向（右已通过 + 正面↓ / 背面↑ / 右下斜向↘）

> 状态（2026-12-26 02:26）：**v2B 送审中 / 等待架构师 015F-2 正式审核**。**未通过前不交用户验收**；015F-3 未启动；生产默认 192px/s、015H、A方案 64/32、右向 v3 均不改；**未 push**。
> 架构师 01:02 通过 015F-1 v3 并正式授权 015F-2；01:43 批准正面 v2 保留、背面+右下重生成（优先 v2B）；02:02 正式施工指令：**正面 v2 / 背面 v2B / 右下 v2B / 右 v3**，保持 A 与 015H、完成四方向实机审核。

## 0. 当前产物（一页）
- 图集：`assets/resources/art/characters/player/sheet.png`（detailed 384×648；9行：row0 idle + row1..8）；粗化 `assets/resources/art/coarse/...`；源 `art-source/pixel-v2/015f2/player-015f2-v2b-4dir-384x648-{detailed,coarse}.png`。col0=正面↓v2、col4=背面↑v2B、col6=右向→v3(冻结)、col7=右下↘v2B；col2=右向镜像；col1/3/5 占位（未扩八向）。
- 送审片：`attachments/015f2-v2b-h5-review.mp4`（12.48s / 1280×720@60：1.8s信息卡 → 右1.5s → 下1.5s → 上1.1s → 右下1.5s（固定镜头+×2.7特写+2D接触锚点）→ 转向保相位3.08s（右→下→右下→上→右→下）→ 正常跟随镜头2.0s（无标记））。
- 4方向图：`attachments/015f2-v2b-4dir-contact-sheet-x5.jpg`；2D漂移图表：`attachments/015f2-v2b-2d-drift-chart.jpg`；各向细节预览 `015f2-v2b-{north,southeast}-final-preview-x4.jpg`、正面 `015f2-v2-front-preview-x4.jpg`。
- 数据：`h5/015f2-review-v2b-manifest.json`、`015f2-review-v2b-summary.json`（控制/转向）、`015f2-review-v2b-2d-summary.json`（2D漂移）、`015f2-v2b-transform.json`、`015f2-art-transform.json`、`015f2-v2-front-edit.json`、`015f2-v2-back-edit.json`（失败轮留档）、`015f2-v2b-edit.json`（nudge 说明）。
- 代码：`assets/scripts/presentation/animation/PlayerFootContact.ts`（四方向表 + `resolveDirectionalFootContactFrame`）、`WorldView.ts`（col→方向调试，col2镜像）、`GameBootstrap.ts`（`animationColumn`）。测试：`tests/unit/animation/PlayerFootContact.test.ts`、`tests/integration/art/CharacterAnimationSheets.test.ts`。

## 1. 授权与裁定链
- 01:02 **015F-1 v3 通过**：右向九帧原型/F01–F12通过（F10后续）；授权 015F-2：正面↓、背面↑、右下斜向↘（+右向），新增27+9=36；48×72；idle+8walk；2px粗；同解剖左右；64px/s/C32/16fps；转向保相位；不重设右向；不扩其余四向；不交用户。
- 01:10 三方向候选 v1；01:20 切帧裁定：背面最低鞋不是支撑脚，**保留解剖学左右（背面左脚=屏幕左），不换 row/名字**；按每帧姿势2D标注；遮挡可估计注明；只局部改，不整帧平移。
- 01:36 放宽：2D 参考12px（正面 68.5→65.5→62.5→59.5→56.5；背面反向 56.5→59.5→62.5→65.5→68.5；斜向同理）；**单点±3–4px**；人体结构优先；遮挡可估计注明；禁止整帧平移；验收：边界≤4（争2内）、全渲染4–6、沿/垂直/完整2D都报、同解剖左右、斜向归一化、转向保相位无idle。见 `architect-reply-015f2-redraw.md`。
- 01:43 批准重生成背+右下；正面 v2 保留（Row1/7孤立像素清理、Row3/7膝弯、Row4/8遮挡须实机验证）。
- 02:02 v2B 交付：**正面 v2 / 背面 v2B / 右下 v2B / 右 v3**；v2B 网格修正（原图像素）：背 col1 X−18、col2 0、col3 +18；右下 col1 X−11、col2 0、col3 +10；行 Y：row1 0、row2 +32、row3 +64。见 `architect-reply-015f2-v2b.md`。已知限制：背面围裙系带稍长、斜向左右脚接触相位需切帧确认。

## 2. 素材处理（v2B 终版）
### 2.1 正面↓ v2（局部像素重绘；非整帧平移）
脚本 `h5/build_015f2_v2_front.py`：只移动支撑腿/下腿/靴局部；row1 后腿 +3,−10 → off；row1 支撑 +2；row2 +3,−4；row3 下肢 +2,−7；row4 保持（左撑被遮挡，估计点）；row5 右撑 +2；row6 −4；row7 −2,−7 +清理 x≥26,y57–62 孤立列；row8 右撑 +3,−6。约14px轨迹（前两步4px、后3–3.5px），实测鞋底中心与放宽目标偏差≤1px（被遮挡/边缘点标 `leftEstimated/rightEstimated`）。Row4/8 遮挡估计在实机录像（带标记）与全渲染漂移中复核。
### 2.2 背面↑ v2B（独立重绘，网格X修正+2处微抬）
`h5/build_015f2_v2b.py` 按 col1 −18/col3 +18 对齐（保留姿态起伏）→统一变换（idle bbox高66/中心x24/全9帧max底69/共同上移2px/α112/2px粗）；`build_015f2_v2b_final.py` 再对 row1 左腿/靴 −4y、row6 右腿/靴 −2y 微抬。**接触锚点=沿同一支撑靴前缘→蹬离缘滚动的脚掌点**（左 row1..5、右 row5..8+下一 row1），全部落在靴 alpha255 像素（非估计点），与12px目标偏差≤2px；遮挡/边缘（idle、row1左、row5右）标 estimated。
### 2.3 右下↘ v2B（独立重绘，X/Y网格修正）
col1 X−11 / col2 0 / col3 +10；row1 0 / row2 +32 / row3 +64 → 统一变换；无额外像素改。接触锚点同样为脚掌滚动点（左 row1..5、右 row5..8+下一 row1）；除 idle 与左 row5 离地（遮挡估计）、右 row8（边缘估计）外均落在靴 alpha255 像素；与放宽12px目标偏差≤2px。
### 2.4 右向→ v3（冻结，未改）
表与原型均沿用 015F-1 v3；全渲染漂移 3.74px（H5 本次重测）。

## 3. 2D 接触模型（四方向）
- 世界换算（不变）：`worldX = render.x + (localX + 0.5 − 24)`，`worldY = render.y + 67 − localY`。
- 表：`FOOT_CONTACT_BY_DIRECTION`；`resolveDirectionalFootContactFrame(direction, frame, renderPosition, mirrored)`；`WorldView.getPlayerFootContactDebugState()`：col0↓ / col4↑ / col6→（col2→镜像）/ col7↘；其它返回 null。调试 trace 每帧含 `footContact`（局部 left/right、world leftWorld/rightWorld、supportFoot、leftEstimated/rightEstimated）、`animationColumn`、`facing`。
- 支撑相：左 row1..5；右 row5..8 + 下一周期 row1；row1/row5 为 `both` 过渡，row2..4 仅左、row6..8 仅右。
- 测量 `h5/analyze_015f2_2d.py`：边界=姿态切换点首采样（每周期首帧）；全渲染=支撑阶段全部 trace 采样（含帧内 root 移动与采样抖动）；沿=移动向量投影，垂直=垂直移动向量投影，2D=最大点对距离。**转向/正常镜头为混向片段，不计入单方向2D统计**。
- 单位/速度：right(1,0); down(0,−1); up(0,1); down_right(1,−1)/√2；64px/s × C=32 → 4px/帧沿路径；右下实测 delta(+68.55,−68.03)/2.33s≈45°，总位移96.58≈正向96.67。

## 4. H5 `015f2-review-v2b` 实测（重录后；6 takes；59.28–60.00fps；trace≈80Hz）
| take | fps | frames | 距离/位移 | rows | zeroIdle | 方向列（moving） |
|---|---|---|---|---|---|---|
| 01-right | 59.43 | 140 | 96.67 | 1..8 | 0 | [6] |
| 02-down | 59.86 | 141 | 96.67 | 1..8 | 0 | [0] |
| 03-up | 59.28 | 110 | 64.67 | 1..8 | 0 | [4] |
| 04-downright | 60.00 | 140 | 96.58 dx+68.55 dy−68.03 | 1..8 | 0 | [7] |
| 05-turns | 60.00 | 185 | — | 1..8 | 0 | [6,0,7,4]（切向过渡1采样col5） |
| 06-normal-camera | 60.00 | 218 | 127.19 | 1..8 | 0 | [0,6]（右→下） |
- 转向（右→下→右下→上→右→下）：每次切换前后均 moving；phaseBefore→After 连续推进（0.641→0.674,0.374→0.406,0.072→0.106,0.756→0.790,0.456→0.489）；**phaseBackwardJumps=0**；无 idle 闪回；row 只在相位跨行界时正常+1（如0.374→0.406 跨0.375）。首段 idle→right 起步 phase0.014, row0→row1 正常进入。
- 06 normal：cameraModes follow+free；画面无调试标记；`015f2-v2b-h5-review.mp4` 末段即正常镜头。

### 4.1 2D 漂移（px；左右脚取最大）
| 方向 | 边界·沿 | 边界·垂直 | 边界·2D | 全渲染·沿 | 全渲染·垂直 | 全渲染·2D |
|---|---|---|---|---|---|---|
| 右→ v3 | 0.81 | 0.00 | 0.81 | 3.74 | 0.00 | 3.74 |
| 正面↓ v2 | 2.31 | 0.50 | 2.31 | 5.21 | 0.50 | 5.22 |
| 背面↑ v2B | 2.00 | 0.00 | 2.00 | 5.19 | 0.00 | 5.19 |
| 右下↘ v2B | 2.01 | 0.71 | 2.01 | 5.20 | 0.71 | 5.20 |
- 全部在放宽目标内：边界≤4（争取2内；仅正面左2.31略>2）、全渲染4–6、垂直≤0.71；沿/垂直/2D 均已报。图表 `attachments/015f2-v2b-2d-drift-chart.jpg`。
- 复现前版：`015f2-front-v2` 单独验证（59.65fps，边界左max3.37/右2.03，全渲染5.61/6.30）→ 最终四向重复测为2.31/5.21，数值差异来自采样相位/帧时刻；两次均在门槛内。
- 说明：接触锚点为“脚掌沿靴滚动”点（非每帧靴底几何中心）；若改用靴底中心，v2B 背/右下的支撑弧幅度更小、边界漂移会显著变大（局部重绘实测不可行，故采用脚掌滚动接触锚点并经架构师允许的估计标注）。所有非估计锚点已由单测校验 alpha=255（`CharacterAnimationSheets.test.ts` 的 TASK-015F-2 describe）。

## 5. 局限 / 待架构师判定
- **尚未正式通过 015F-2**；不交用户；015F-3 未启动。
- v2B 背面围裙系带稍长（架构师已知）；背面 row1/6 微抬2–4px 后腿与围裙边界需审阅；正面 Row3/7 膝弯、Row4/8 遮挡估计须结合本片实机看是否自然。
- 接触锚点模型是投影脚掌滚动，非物理simulate；左右脚同一解剖定义；idle/遮挡点估计已在表标 estimated。
- 转向片段含过渡列5一采样帧（源自方向过渡，不影响相位/无idle）；正常镜头fps 60。
- 测试：全量 **120文件/859项**（含四方向锚点 alpha 像素校验4项）；tsc0；未动生产速度默认/015H；未 push。
