# TASK-015F-2 — 四个代表方向（右向已通过 + 正面↓ / 背面↑ / 右下斜向↘；P0）

状态（2026-12-26 02:26）：**v2B 四方向已送审；等待架构师 015F-2 正式审核；未通过前不交用户**。三方向候选 v1 已切帧；诊断 H5 初版已录（方向/转向保相位通过）；正面↓ v2 局部重绘完成并测 2D 漂移（边界 max3.37/右2.03；全渲染 5.61–6.30）；背面 v2 局部失败→架构师批准重生成背面+右下（等新九帧）；2D接触模块/漂移统计已实现。用户最终验收等待完整八方向集成，**暂不打扰用户**；生产默认速度仍 192px/s；A 方案（64px/s、周期32px）为自然行走原型基准；未 push。

## 授权与范围（架构师 01:02，[回复](../evidence/UI-FOLLOWUP-10-2026-12-25-gait/architect-reply-015f1-v3.md)）
- **015F-1 v3 通过**（右向美术原型/支撑脚运动距离/A方案/015H 保留）；F01–F12 右向阶段通过（F10待后续、F08 A方案；接受固定镜头完整渲染漂移4.65px≈一帧4px）；**停止继续修改右向原型**。
- **TASK-015F-2（P0）**：以 v3 右向为美术基准，扩展三个新方向：**正面↓、背面↑、右下斜向↘**；与已通过右向合计 4 代表方向，新增 27 姿态 + 右向9 = 36 有效姿态。
- 统一规格：48×72/格；Idle + 8 Walk；v3 主角外观、2px 粗像素；**八方向采用同一左右脚交替顺序**；原型速度64px/s；周期32px；满速16fps；锚点沿用。
- 新方向关键要求：不能机械照搬右向鞋底X；按实际行走方向检查二维 `Pfoot=Prender+Plocal` 与脚部漂移，兼顾透视缩短、双腿遮挡、重心；正面避免两鞋上下伸缩；背面注意后脑/围裙系带/肩线一致；斜向必须真正斜向身体透视（不能只旋转侧面素材）；**转向保留同一相位，不从 Row1 重新开始**。
- 非阻塞：v3 summary 反向统计 NoneType → take02 明确 skip 不完整周期，已修。
- 后续：015F-2 通过后 015F-3 完整八方向（384×648、连续转向、碰撞、镜头、地图通行效率）→ 架构师最终审核 → 用户正式试玩验收。

## 计划
1. 架构师生图：正面/背面/右下斜向各 1024×1536、3×3、透明底、九帧（行序同 v1/v3）。
2. 切帧/共同锚点/2px 粗化；装 4 方向原型图集（col0=↓、col4=↑、col6=→、col7=↘；col2=→镜像临时；其余列占位，不作正式八向）。
3. 每方向 2D 脚部接触表（局部 (x,y) → 世界 Pfoot=render+local；沿实际移动方向投影漂移；支撑相 left row1..5 / right row5..8+next row1；row1/5 both）。
4. 漂移测量与必要局部美术校准；F06/F08 按方向阈值；转向保相位验证（同相位仅换列）。
5. H5 证据：四方向正常比例+局部特写；转向（右→下→右下→上等）相位不重置；无调试标记正常游戏画面；碰撞/镜头/015H 回归。
6. 送架构师 015F-2 验收；不交用户。


## 3. 进展记录（2026-12-26 01:10–01:54）
- 候选 v1：`architect-art/015f2-{south,north,southeast}-candidate-v1.png`；切帧 `/h5/build_015f2_art.py` → 48×72（idle66/center24/max底69；修正后 vertical extent 72/s）；4方向原型 col0↓/col4↑/col6→/col7↘（col2→镜像，其余占位）。
- 架构师裁定：背面最低鞋非支撑脚；保留解剖左右（背面左脚=屏幕左）、不换row；局部重绘；2D目标按放宽12px（正面68.5→65.5→62.5→59.5→56.5；背面反向）；单点±3–4、结构优先、遮挡可估计注明；不整帧平移；验收边界≤4（争2内）、全渲染4–6、沿/垂直/完整2D并报、转向保相位、斜向归一化。
- 诊断 H5：`attachments/015f2-diag-v1-review.mp4`（12.18s）；6 takes 60fps；rows1..8/zeroIdle0；转向 R→D→DR→U→R→D 每次 rowBefore=rowAfter、相位连续无reset；斜向右下 dx=67.6,dy=-67.6（归一化）；镜头 follow 正常。分析 `015f2-diag-v1-summary.json`。
- 正面↓ v2：局部重绘成功（约14px轨迹）；安装并录制 `015f2-front-v2`（59.65fps）：边界左max3.37/mean2.71、右max2.03/mean1.91；全渲染左max5.61、右max6.30；perp0.5。最新版已清 row7 孤立列 & row1 后腿抬起；架构师要求 Row3/7 膝弯、Row4/8 遮挡须实机验证。
- 背面↑ v2：块平移失败（靴/腿叠围裙/手臂）；架构师 01:43 批准重生成背面+右下；等图中。
- 代码：`PlayerFootContact` 四方向表 + `resolveDirectionalFootContactFrame`；WorldView col映射（0↓/4↑/6→/7↘/2镜像）；GameBootstrap `animationColumn`；`analyze_015f2_2d.py`（沿/垂直/完整2D、边界/全渲染）。全量 **120文件/854项**、tsc0。


## 4. v2B 四方向送审（2026-12-26 02:26）
- 架构师 02:02 正式施工指令：正面用 v2；背面/右下优先用本轮 v2B；右向 v3；保持A/015H；完成四方向实机审核。v2B 切帧网格修正：背 col1 X−18/col3 +18；右下 col1 X−11/col3 +10、row2 +32/row3 +64（原图像素，缩放前）；并以头部共同位置复核。见 `architect-reply-015f2-v2b.md`。
- 装配：`h5/build_015f2_v2b.py`（网格修正+统一变换）、`build_015f2_v2b_final.py`（背 row1 左腿 −4y、row6 右腿 −2y；拼正面v2/背面v2B/右v3/右下v2B 4dir sheet）、`build_015f2_v2b_chart.py`（4dir contact sheet + 2D chart）、`build_015f2_v2b_review.py`（12.48s送审片，含2D接触锚点/遮挡空心环、PiP×2.7、转向、正常镜头）。
- 2D 接触：**脚掌沿支撑靴前缘→蹬离缘滚动锚点**（同一支撑脚；非估计锚点单测校验落在 alpha255 靴像素上；遮挡/边缘标 estimated）；`PlayerFootContact` 四方向表；`WorldView`/`GameBootstrap.animationColumn`；`analyze_015f2_2d.py` 报边界/全渲染 × 沿/垂直/2D（混向 take 跳过）。
- H5 `015f2-review-v2b` 6 takes（59.28–60fps，重录稳定；rows1..8、zeroIdle0、phaseBackwardJumps0；右→下→右下→上→右→下 相位连续；正常跟随镜头）：2D 边界沿/2D = 右0.81 / 下2.31 / 上2.00 / 右下2.01 px；全渲染 = 右3.74 / 下5.22 / 上5.19 / 右下5.20 px；垂直≤0.71px → 全部在放宽目标内（边界≤4争2内、全渲染4–6）。
- 证据：`attachments/015f2-v2b-h5-review.mp4`、`015f2-v2b-2d-drift-chart.jpg`、`015f2-v2b-4dir-contact-sheet-x5.jpg`、`015f2-v2b-{north,southeast}-final-{preview-x4.jpg,9frame-detailed.png}`；数据 `015f2-review-v2b-{manifest,summary,2d-summary}.json`、`015f2-v2b-transform.json`、`015f2-v2b-edit.json`；README。
- 测试：新增 `PlayerFootContact` up/down_right 2D 边界/横向/2D 理论值测试、`CharacterAnimationSheets` 四方向非估计锚点 alpha255 校验；全量通过；tsc0。生产默认192/015H/A64 未改；未扩其余四向；未 push。
- 下一步：等架构师 015F-2 正式审核意见（若通过→TASK-015F-3 完整八方向；不通过按意见修）。用户验收保持关闭。
