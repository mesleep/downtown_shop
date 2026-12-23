# TASK-009E 证据索引（八方向角色动画）

- 任务记录：[TASK-009E](../../tasks/TASK-009E.md)（规格、实现、AN01–AN14 状态、风险）
- 规范来源：Codex 架构师 2026-12-23 23:22 修订（P0），用户说明允许向架构师索取生图。
- 状态：**H5 连续帧/GIF 证据待补**（macOS 桌面于 2026-12-24 00:00 锁定；锁屏前实时 Preview 已验证真实键盘行走/转向/停步/碰撞的帧切换，见下）；其余素材/代码/自动化已完成。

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
