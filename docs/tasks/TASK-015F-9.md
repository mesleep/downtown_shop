# TASK-015F-9 — 斜向头身协同修复（GPT 6.2 Sol 极高裁定：完整撤回 015F-8 独立头摆）

状态（2026-12-26 18:40）：**GPT 6.2 Sol 极高阶段 A 正式审核通过；采用回退方案（不再做头摆），阶段 B 取消；TASK-015F-9 关闭，重新开放用户试玩。** 已完整撤回 015F-8 独立头摆、恢复 015F-3 v2 斜向原始素材；生产参数 F 不变。

## 0. 用户请求与 GPT 咨询
用户 17:31：“斜着走的时候，那个人物的头为什么是前后动的，而且和身子完全对不在一起啊，看起来就像头和身子在分开动一样。你去录一段视频，你就找 GPT 分析一下是怎么回事，然后在他的那个指导下再改。”
- 已录当前实机（TASK-015F-8 / F 150px/s·10fps·1.25Hz）：`docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/`（全屏 14s/60fps、四斜向 closeup 16.98s/60fps、卡丁参考、8帧联系表、manifest）；并发 GPT 6.2 Sol 极高（17:58 上传 000–008，18:13 完整回复 13,264 字）。
- 架构师回复全文：[architect-reply-015f9.md](../evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/architect-reply-015f9.md)。

## 1. GPT 诊断（摘录）
- 结论：用户的观察正确；**015F-8 的独立头部平移破坏了头、颈、肩与躯干之间的运动关系**；“不是头部摆动得不够多，而是头部和身体没有作为同一个整体运动。继续增加头部摆幅，反而会加重这种异常。”
- 根因排序：**P0** 头部独立平移、颈肩未同步；**P0** y=34 硬切边界破坏头颈衔接；**P1** 屏幕 X 轴摆动含行进方向分量（45°下±2px 产生约±1.41px 沿行进轴分量，峰峰2.83px，造成“前后动”）；**P1** 头部摆幅过大；**P2** 相位未依据实际躯干姿态。
- 最严重：右下 col7、左下 col1（镜像）、右上 col5、左上 col3；重点 row3/row7，其次 row2/4/6/8；row1/5 未平移可作基准。
- **正式裁定：015F-8 独立头部平移方案：不通过，撤回。TASK-015F-9 授权立即施工。优先采用阶段 A，确有必要时再实施阶段 B。本轮仅修表现层，不重新设计角色，不改变移动手感。**

## 2. 阶段 A（已执行）：完整撤回 015F-8 独立头摆
- 恢复 015F-8 之前（`8cf08f4`）的斜向原始素材：`col5 up_right` / `col7 down_right` detailed；按既有 `mirror + 偏移4行 + 交换L/R` 规则重建 `col3 up_left` / `col1 down_left`；重新生成 coarse。
- 同步文件（均 `git checkout 8cf08f4 --`）：
  `art-source/pixel-v2/015f3/player-015f3-8dir-384x648-{detailed,coarse}.png`
  `art-source/pixel-v2/coarse/characters/player/sheet.png`、`manifest.json`、`qa-report.json`
  `assets/resources/art/characters/player/sheet.png`、`assets/resources/art/coarse/characters/player/sheet.png`
  `tests/integration/art/CharacterAnimationSheets.test.ts`（撤回 TASK-015F-8 的头部摆幅测试——GPT明确“不再使用头部差异像素数量或质心摆幅增加量作为美术通过条件”）
- 废弃 `dx=[0,+1,+2,+1,0,−1,−2,−1]`（证据16脚本/README保留为历史记录，已标记 REJECTED，不再使用）。
- **完全未改**：四个正交方向（down/right/left/up）、移动/碰撞/转向/镜头、下半身、脚掌接触锚点、015H、所有 F 参数（150px/s、C120、8帧@10fps、1.25Hz、2.5步/秒、step60）。
- 恢复验证：详细/粗像素/资产与 `8cf08f4` 逐字节相同；全量 **120文件/867项**通过；tsc0、validate3/3（待最终重跑记录）。
- 回退后按要求重录实际行走（after-revert）：`015f9-after-diag-closeup.mp4`（14.017s/841帧/60.0fps/720×720，同 before 裁切倍率）、`015f9-before-after-diag-closeup.mp4`（6.4s/384帧/60fps/1440×764，四斜向各2完整周期，左 before/右 after，384/384 row/col 匹配）、`015f9-after-normal-pure.mp4`（13.867s/832帧/60fps/1280×720，纯净正常游戏：四斜向+正交↔斜向连续转向，0 blocked，cols0..7/rows1..8）、`015f9-after-diag-8frame-strip.jpg`（四斜向 row1..8）。
- 运行时贴图核对：回退后 live playerSprite texture 下载 sha256 = `89a77f02…` = 磁盘 coarse = `8cf08f4` blob（与 before a8474c5 coarse `15e3e6a3…` 有 89144 像素不同）→ 页面确实加载回退素材，非缓存旧图。
- **GPT 18:36 final reply**（[architect-reply-after-015f9-verdict.md](../evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/architect-reply-after-015f9-verdict.md)）：“审核通过；阶段 A 通过 / 采用回退方案（不再做头摆）。不启动阶段 B。” 四斜向美术复核全通过（row3/7、循环衔接均通过）；“回退后头部不再像一个独立移动的零件”；002 正常游戏视角协调程度足够接近正交；867/867、tsc、validate 报告接受；参数正式冻结150/120/8帧/10fps/1.25Hz/2.5步秒；**015F-8 独立头摆不通过、回退**；阶段B取消，授权本地提交并关闭TASK-015F-9，重新开放用户实际试玩；不需要补录/再迭代/重生成素材。

## 3. 阶段 B（条件性；GPT 最终裁定“不启动阶段 B”，未实施）
GPT 指示（原文见 architect-reply-015f9.md §三）：
- 不要再单独搬动头部，也不要整体平移上半身；逐帧依据实际肩颈姿态重绘连接部位。
- 重点检查原始格内 **y≈27–42** 的头颈肩过渡区；以真实颈根为支点；新增头部相对肩颈位移原则上 **≤1px**，优先局部轮廓重绘，不用整头平移。
- row1/5 自然对齐基准；row2/6 若承重下沉可 0–1px 微调；row3/7 重点修复颈根与肩部关系，允许极轻微自然倾斜；row4/8 平顺回下一接触相；row0 冻结。
- 禁止再次正弦平移、扩大摆幅或整帧位移掩盖接缝；保留发型/五官/头身比/3/4视角/腰部/腿脚/相位。
- **是否启动阶段B**：以 after-revert 实机录像为准。如回退后头身已协调自然，直接采用回退方案，不再制造头摆（GPT原话）。

## 4. 验收（GPT）
若做阶段B/回退复核，仅需三项：①修改前后特写对照（四斜向各≥2完整周期，同速度/同放大）；②10–15s纯净正常游戏录像（四斜向+正交↔斜向连续转向）；③斜向八帧对照图（头颈肩完整，重点row3/7及row8→row1）。
标准：头不再独立前后滑动；头颈肩运动自然连贯、无接缝跳变；无头身分离感；正常视角与正交方向协调程度接近；正交四向/移动参数/下半身/逻辑不变。
