# TASK-009E 证据索引（八方向角色动画）

- 任务记录：[TASK-009E](../../tasks/TASK-009E.md)（规格、实现、AN01–AN14 状态、风险）
- 规范来源：Codex 架构师 2026-12-23 23:22 修订（P0），用户说明允许向架构师索取生图。
- 状态：**H5 连续帧/GIF 已补（2026-12-24 19:30 解锁后，Creator 3.8.8 Preview 实机）**；锁屏前实时 Preview 已验证真实键盘行走/转向/停步/碰撞的帧切换（见下）；素材/代码/自动化完成。

## 1. 已落盘

| 文件 | 内容 |
|---|---|
| [h5-newgame-animated-sprites.png](h5-newgame-animated-sprites.png) | 锁屏前健康 Preview 实图：新游戏 08:04，玩家新 5 行图集 idle 正面、员工新版青绿围裙 idle、像素店铺；1280×720，真实点击开始新游戏后的画面 |
| [player-frame-poll.txt](player-frame-poll.txt) | 真实 CDP 键盘 + 轮询 `SpriteFrame.rect` 的原始输出：D 右/ S 下/ D→S+D 转向/ W 撞墙后 idle；完整列/行序列（frame 轮询每 ~45ms） |
| `sheet-*-x3.png`（6 张） | 六套最终 384×360 图集 3× 最近邻预览（由 `build_animated_sheets.py --preview` 生成） |
| 原始候选 `art-source/pixel-v2/architect-candidates/` | 架构师生成的 5 张原图（3 独立 + combined 两版本），未修改；manifest 含 SHA-256 |
| `art-source/pixel-v2/preview/{role}_animated_x3.png` | 原地预览（与上表同源，证据目录为副本） |

## 2. 已验证（锁屏前，健康 Preview 最终素材+玩家动画代码）

- 新游戏：1280×720，真实菜单点击；玩家与员工显示新版 5 行图集 idle。
- 玩家 D 向右移动：row 1→2→3→4 循环，列 6（right）；停步 col6 row0。
- 玩家 S 向下：row1..4，列 0；停步 col0 row0。
- 移动中由右转右下（D+S）：列 6→7，步态帧继续（7:1→7:4），停步 col7 row0（无方向重置闪回）。
- 按 W 到阻挡后保持 `col4 row0`（idle）稳定，无原地踏步；位置停止。
- 画面、HUD、标签未回归（见实图）。
- 自动化：`tests/integration/art/CharacterAnimationSheets.test.ts` 3 项 + animation 单测 12 项通过（全量见最终报告）。

## 3. 未完成/待补（诚实记录）

- **H5 连续帧录屏/GIF（2–5 秒，含玩家移动、转向、停止 + 顾客自主行走）**：桌面锁屏 + Creator 预览进程损坏；已尝试 headless CLI 构建（见任务记录 §6），若静态构建成功则用其录制，否则等待桌面解锁重启 Creator。
- **AN07/AN08 顾客动画实测**：`CustomerVisualGlide` + 独立相位已实现并单测；H5 实际连续帧待补。
- **AN14 最终录帧**与完整 H5 保存/事件回归待补；代码/自动化不回退。
- 合并三套角色的 `up_right` 列为镜像重建（候选生成仅 7 列），脚本/manifest 透明记录；如架构师/制作者不接受，可要求补发 8 列图或替换该列，不改变管线。
- 截图/录帧完成后补写文件名与 SHA；在此之前不宣称 H5 连续动画验收通过。


## 6. H5 连续帧 / 顾客动画补证（2026-12-24 19:30，解锁后）

环境：Creator 3.8.8 Preview（`http://127.0.0.1:7456`，当前工作区全部 009E/009F/010A/010B/010C 代码）+ 隔离 headless Chrome CDP 9223；`Page.startScreencast`（everyNthFrame=1）+ 真实 CDP 键盘事件（D → D+S → 停 → A → 停 → W）+ 当前运行态 130ms 轮询。脚本/原始日志：[h5-continuous/capture-script.mjs](h5-continuous/capture-script.mjs)、[capture-log.txt](h5-continuous/capture-log.txt)、[tape.json](h5-continuous/tape.json)、[samples.json](h5-continuous/samples.json)。共 303 帧 / 5.088s；新游戏（随后自然触发 2 名顾客到店）在 08:45–08:49。

| 证据 | 内容 |
|---|---|
| [h5-continuous-player-customer-walk.gif](h5-continuous/h5-continuous-player-customer-walk.gif) | **连续实机 GIF**：从 303 帧每 4 帧取 1（≈15fps，76 帧，67ms，800×465 等比压缩）；包含玩家 D 右移、D+S 斜向、停步、A 左移、W 上移、再停，以及顾客自主进店/离店步态 |
| [h5-player-walk-contact-sheet.png](h5-continuous/h5-player-walk-contact-sheet.png) | 6 个关键时刻 3×2 联系表（idle-before / D-right / D+S-diagonal / A-left / W-up / stopped-idle）；原尺寸 1240×720 单帧见 `h5-frame-*.png` |
| `h5-frame-*.png`（7 张） | idle-before、D-right、D+S-diagonal、S-down、stopped-idle、A-left、W-up 实际帧（1240×720，含顶部 Creator 调试条） |

**实际观测（样本原始值）**：
- 玩家采样 38 次，行集合 **{0,1,2,3,4}**；列随输入切换：D→6、S+D→7、S→0、A→2、W→4；停步后分别 `col6 row0`、`col0 row0`、`col2 row0`、`col4 row0`（tape 记录）。
- 顾客 `customer_000001`（leaving）采样行 **{1,2,3,4}**；`customer_000002`（walking_to_browse）行 **{0,1,2,3,4}**；两人同时可见的 13 个采样点中 **13 次行号不同** → 独立相位真实生效，非同步摆动。
- 连续帧中顾客在自主进店/离店期间切到 walk 行，证明 TASK-009E 的 `CustomerVisualGlide` 修正已生效（旧问题：逻辑 64px/分钟跳变导致中间帧恒 idle）。
- 对照亮屏前玩家键盘 poll 证据见 §2 / `player-frame-poll.txt`；本 GIF 与房间实图都在新 5 行图集/最终代码上取得。

**边界**：GIF 为 800px 等比压缩（原帧 1240×720 未全量入库，只保留代表性 still 与 tape/samples）；微信真机/性能仍未测；角色背向 `up_right` 镜像取舍见任务文档。
