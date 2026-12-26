# UI-FOLLOWUP-17 / TASK-015F-9A — 当前斜向行走“头部脱节”实机诊断录制

> 2026-12-26 17:57（Asia/Shanghai）｜仓库 `downtown_shop` @ `a8474c5`（TASK-015F-8，F-150-8f-10fps）｜本目录为**新增只读证据**，未改任何代码/美术/测试/配置。
> 目的：把当前真实 H5 里“斜着走时头前后动、和身子完全对不上、像头和身子分开动”的现象录成 60fps 诊断视频/特写/8帧联系表，供 GPT 分析。问题保持原样，未做修复。
>
> **2026-12-26 18:31 追加（TASK-015F-9 Stage A / task-14）**：GPT 6.2 Sol 极高已裁定 **TASK-015F-8 独立斜向头摆不通过、完整撤回**；lead 已 `git checkout 8cf08f4 --` 恢复原始斜向素材（staged、未提交），生产参数仍 F-150-8f-10fps。本目录已补 **after-revert 对照**：`015f9-after-diag-closeup.mp4`、`015f9-before-after-diag-closeup.mp4`（左 before / 右 after）、`015f9-after-normal-pure.mp4`（纯净正常游戏含正交↔斜向连续转向）、`015f9-after-diag-8frame-strip.jpg`、`frames-after/`、`h5/runtime-player-texture-after.png` 与 manifest `afterRevert`；详见 **§10**。上面 §0–§9 的“当前/现状”均指 **BEFORE = 已被撤回的缺陷版本**，全部保留作为对照。

## 0. 快速看什么

| 顺序 | 文件 | 内容 | 规格（`/tmp/vidtest/probe` 实测） |
|---|---|---|---|
| 000 | `015f9-current-diag-full.mp4` | 真实 H5 全屏：老街连续斜向行走（DR→UL 返回→DL 挪位→UR→DL 返回→DR→UL 返回），正常跟随镜头/正常 HUD | **14.000s** / 840 帧 / **60.0 fps** / **1280×720** / 15.66 MB |
| 001 | `015f9-current-diag-closeup.mp4` | 开头约 3s = right/down/left 正常头部摆动对照；随后硬切整段斜向段。固定 240×240 人物区域 **nearest ×3 → 720×720**，无文字/线/圈 | **16.983s** / 1019 帧 / **60.0 fps** / **720×720** / 12.42 MB |
| 002 | `015f9-cardinal-reference-closeup.mp4` | 仅 cardinal：right→down→left→up 连续方环，同裁切/放大，供对照“正常自然头部摆动” | **10.017s** / 601 帧 / **60.0 fps** / **720×720** / 5.91 MB |
| 003 | `015f9-diag-contact-strip.jpg` | 四斜向 × 8 个步态帧（`animationRow` 1..8，实际录制帧）：DR / UR / UL / DL 各一行，3× nearest，6122×3078；标签只在页边，帧内无叠加 | 4.59 MB |
| 004 | `015f9-manifest.json` | 生产配置、take/run 时间线、probe、crop 余量、关键帧映射、原始 trace 路径、已知限制 | 158 KB |
| 005 | `/tmp/codex-map-input-015f9/` | 送 GPT/Codex 上传包（**lead 已于 17:55 并行打包**；未覆盖/未改动；见 §6） | — |

![diag strip](015f9-diag-contact-strip.jpg)

## 1. 生产配置核对（`productionConfig`）

运行环境：Creator Preview `http://127.0.0.1:7456/`（pid 48431 未动）+ 本任务新启的独立 headless Chrome CDP **9521**（profile `/tmp/dsh-cdp-gaitf9`，未使用 9518/用户 Chrome 窗口）。录制脚本在真实页面内只读 `GameBootstrap.runtime.navigation` / `worldView.playerAnimator` 与 `getPlayerMotionDebugState()`，并对实际键盘输入做 4ms trace。

| 项 | 运行时/来源核对值 | 说明 |
|---|---:|---|
| profile | `F-150-8f-10fps` | `PlayerGaitProfile.ts` `PLAYER_GAIT_PRODUCTION_PROFILE`（`gaitFps: 10`、`walkRowIndices: [1..8]`、`walkCycleDistancePx: 120`、`moveSpeedPxPerSecond: 150`、`stepDistancePx: 60`） |
| moveSpeed（navigation） | **150** px/s | 运行时会话实测 |
| motionTuning.maxSpeedPxPerSecond | **150** px/s | 运行时实测 |
| balance.moveSpeedUnitsPerSecond | **150** | 运行时配置实测 |
| walkCycleDistancePx | **120** px/整周期 | 运行时 `playerAnimator.walkCycleDistancePx` |
| walkRows / framesPerCycle | **[1,2,3,4,5,6,7,8]** / **8** 帧 | 运行时 `playerAnimator.spec.walkRows` |
| 派生 gaitFps | **10 帧/秒** | 位移驱动：`150 ÷ 120 × 8 = 10`；每帧 **15px** |
| 派生 摆频 / 步频 | **1.25 次左右摆/秒**（0.8s/周期）/ **2.5 步/秒** | 单步 **60px** |
| 运行时覆盖 | **无** | 未改速度/周期/行序/图集；未冻结镜头（正常 follow）；仅隐藏预览 `.toolbar` |

> 注：运行时 `animatorSpec.framesPerSecond = 8` 是旧的**名义时间采样字段**，TASK-015F 的生产播放是**位移驱动**：`phase += 距离 / 120`，8 帧/整周期 → 每 15px 切一帧 → 150px/s 时 **10 帧/秒**。`gaitFps: 10` 是 profile 常量；trace 实测支持见 §4。
> 录制期间没有 `motionTuning` / `speed` / `cycle` / `art` 的 runtime override；两个 take 开始前只做静默置位 + `snapToPlayer`（与既有 8dir 证据一致），移动全部为真实键盘 `Input.dispatchKeyEvent`。

## 2. 录制 take 与时间线

所有时间相对 `take.firstFrameTs`（`Date.now()/1000` 与 screencast `metadata.timestamp` 同 epoch）；完整事件在 manifest `takes[].events`。

### 2.1 `diagonal`（全片/特写主体）— 老街起点 `(960,800)`，朝向 `down_right`

连续真实键盘往返，全程**只按对角键**（D/S/A/W 组合），无传送、无碰撞（trace `blocked` 0 次）；start/end 位置均由 trace 核验。

| 段 | 方向（列） | 按键 | keys down→up（相对首帧） | 按住 | 稳态速度 | 位移/轴 | 备注 |
|---|---|---|---:|---:|---:|---:|---|
| lead | idle（面向 down_right） | — | 0.000–0.822 | — | — | — | 0.27s 后已采样到 lead 标记，实际首帧前约 0.27s 的画面也保留 |
| DR | **down_right**（col 7） | D+S | 0.822 → 2.622 | 1800ms | 150.07 px/s（106.11/轴） | +160.87 / −160.87 | 主 DR |
| UL1 | **up_left**（col 3） | W+A | 2.623 → 4.444 | 1821ms | 152.6 px/s（107.9/轴） | −166.17 / +166.17 | 从 DR 终点反向 180° 返回 |
| DLshift | down_left（col 1） | S+A | 4.454 → 5.004 | 550ms | 139.93 px/s（98.94/轴） | −26.52 / −26.52 | 短挪位，避开公告栏/理发店夹缝（非关键帧来源） |
| pause | idle | — | 5.005 → 5.355 | 350ms | — | — | |
| UR | **up_right**（col 5） | W+D | 5.355 → 7.105 | 1750ms | 149.86 px/s（105.97/轴） | +155.56 / +155.56 | 主 UR |
| DL1 | **down_left**（col 1） | S+A | 7.105 → 8.956 | 1851ms | 149.87 px/s（105.98/轴） | −166.17 / −166.17 | 从 UR 终点反向 180° 返回；主 DL |
| pause | idle | — | 8.956 → 9.306 | 350ms | — | — | |
| DR2 | **down_right**（col 7） | D+S | 9.306 → 11.106 | 1800ms | 151.72 px/s（107.28/轴） | +162.63 / −162.63 | 第二轮 DR（往返） |
| UL2 | **up_left**（col 3） | W+A | 11.107 → 12.907 | 1800ms | 151.42 px/s（107.07/轴） | −162.63 / +162.63 | 第二轮 UL 返回 |
| tail | idle | — | 12.907 → 13.825 | — | — | — | 画面保留到 take 结束 |

- take 帧数 **840**，首末帧跨度 **13.983s**，实测 **60.001 fps**；编码常数 60fps → **14.000s**（整片无裁剪/无 cut 内部；只有开始/结束的短暂站立 idle）。
- trace：0 次 `blocked`；移动列覆盖 `[down_left(1), up_left(3), up_right(5), down_right(7)]`（另有若干毫秒级切键瞬态列如 col2/col6，不是主行走段）。
- 路线设计：绕开老街公告栏（x 892..936, y 808..864）、理发店（x 1120..1368, y 800..1040）、批发部（x 1184..1568, y 416..640）；trace 中 `blocked=0`，稳态速度接近 150（反向切入瞬间略高/略低，属于加减速切换）。

### 2.2 `cardinal`（对照）— 老街起点 `(900,700)`，朝向 `right`

right → down → left → up 连续真实键盘方环，每向 1.7s，中间 0.38s 停顿；位置回到约 `(900,700)`。

| 方向（列） | 按键 | keys down→up（相对首帧） | 按住 | 稳态速度 | 位移 |
|---|---|---|---:|---:|---:|
| **right**（col 6） | D | 0.775 → 2.488 | 1713ms | 150.45 px/s | +215.0 x |
| **down**（col 0） | S | 2.871 → 4.572 | 1701ms | 150.07 px/s | −212.5 y |
| **left**（col 2） | A | 4.954 → 6.655 | 1701ms | 149.75 px/s | −212.5 x |
| **up**（col 4） | W | 7.038 → 8.739 | 1701ms | 149.65 px/s | +212.5 y |

- take 帧数 **601**，首末帧跨度 **10.033s**，实测 **59.803 fps**；编码 60fps → **10.017s**。
- 备注：首次试录（未保留）cardinal 只有 53.6fps（Chrome 刚启动预热，前两向 45–48fps）；随即整轮重录为 `run2`，两 take 均 ≈60fps；**保留的只有 run2**。

## 3. 特写裁切 / 放大（无跟踪抖动）

- 固定屏幕区域 `(x=520, y=208, w=240, h=240)`，从实际 60fps screencast 帧裁切后 **nearest ×3 → 720×720**；人物原生 48×72 → 放大后约 **144×216 px**，周边保留约 1 格多场景。
- 正常 follow 镜头（死区 96×64 + 80ms 半衰期平滑）把人物屏幕偏移限制在 trace 实测 **x −59.81..+59.38、y −43.38..+43.38 px**（cardinal：x −64.09..+63.86、y −48.01..+48.09）；固定裁切无需逐帧跟踪，避免亚像素抖动干扰“头-身相对位移”的观察。
- 以人物 bbox（48×72 + 斜向头摆 ±2px + 2px 阴影余量）对全部 trace 样本核对，最小余量：**左 29.91 / 右 29.90 / 上 33.91 / 下 33.90 px**（manifest `crop.minMarginPx`）。
- 画面内出现原始游戏名牌“你”、场景名和背景是正常 H5 元素；**没有任何新增文字/线/圈/标记/字幕/PiP/进度条**。全片保留正常 HUD（含底部“尚未采购商品…”提示）。

### 001 特写的开头 cardinal 对照（179 帧 ≈ 2.98s，右上/下/左）

取 `cardinal` take 稳态段（keysdown +0.28s 起各 1.0s）：

| 段 | 帧数 | 约时长 | 来源窗口（相对 cardinal 首帧） |
|---|---:|---:|---|
| right | 60 | 1.000s | keysdown 0.775 → +0.28 = 1.055s 起 1.0s |
| down | 59 | 0.983s | 3.151s 起 1.0s |
| left | 60 | 1.000s | 5.234s 起 1.0s |
| 随后 | 840 | 14.000s | `diagonal` take 全部帧（同裁切/放大） |

> 因此 001 的实际顺序：`right(1s) → down(0.98s) → left(1s) → [硬切] down_right 1.8s → up_left 1.8s → down_left 0.55s 挪位 → 短暂停 → up_right 1.75s → down_left 1.85s → 停止 → down_right 1.8s → up_left 1.8s → 收尾`。

## 4. 运行时 trace 核对

原始 trace：`h5/traces/015f9-run2-diagonal-trace.json`（3588 采样）、`h5/traces/015f9-run2-cardinal-trace.json`；页内 4ms 只读采样 `getPlayerMotionDebugState()` + `cameraController.getDebugState()`。

| 项 | diagonal | cardinal | 说明 |
|---|---:|---:|---|
| 帧数 / 跨度 / 实测 fps | 840 / 13.983s / **60.001** | 601 / 10.033s / **59.803** | 输出 mp4 均 60.0fps（probe） |
| blocked 采样 | **0** | **0** | 无碰撞/滑停 |
| 行切换间隔（主行走段） | n=99，mean **100.7ms**，median 100ms，min 80 / max 135ms | n=64，mean 102.08ms，median 100ms，min 80 / max 137ms | 行切换由 60fps 帧 + 4ms 采样观测，±1 帧量化；median 100ms → 10 行/秒 |
| 实测步态行频率 | **9.930 fps** | 9.796 fps | 理论 10fps；偏差来自 4ms 采样与 60Hz 帧量化（约 ±1 帧） |
| 完整周期（row1→row1） | n=9，mean **0.814s**，median 0.801s | n=8，mean 0.817s，median 0.833s | 理论 0.800s（1.25Hz） |
| 实测左右摆频 / 步频 | **1.229 次/s** / 2.458 步/s | 1.225 次/s / 2.449 步/s | 理论 1.25 / 2.5 |
| 镜头屏幕偏移 | x −59.81..+59.38；y −43.38..+43.38 | x −64.09..+63.86；y −48.01..+48.09 | 见 §3 |
| 行覆盖 | 1..8 | 1..8 | 全部出现 |
| 列覆盖（moving） | 1,2,3,5,6,7（主：1/3/5/7） | 0,2,4,6 | 主斜向四列全部实测到；cardinal 四列全部实测到 |

## 5. 8 帧关键帧 / 联系表 / attachments

关键帧选取：每个方向取主 run（`DR`/`UR`/`UL1`/`DL1`；cardinal 各自 run），在 4ms trace 中找完整 `rows 1..8` 周期，取每行区间中心附近的实际 60fps 录制帧（距行边界 ≥30ms；最近 trace 样本校验 `row/col/moving` 一致）。完整映射在 manifest `keyframes`。

- `frames/<direction>/gait-01..08-orig.jpg`：实际 1280×720 原始录制帧（8 方向 × 8 帧 = 64 张）。
- `frames/<direction>/gait-01..08-x3.jpg`：240×240 裁切 nearest ×3 → 720×720（64 张）。
- 方向：斜向 `down_right`(col7)、`up_right`(col5)、`up_left`(col3)、`down_left`(col1)；cardinal `right`(col6)、`down`(col0)、`left`(col2)、`up`(col4)。
- 斜向关键帧来源（已核验 `centerMarginMs` ≥29.6ms）：  
  - down_right：`f-00055/62/68/74/80/87/93/98.jpg`（DR，row1..8）  
  - up_right：`f-00376/382/388/394/400/406/412/418.jpg`（UR）  
  - up_left：`f-00204/210/216/222/228/234/240/247.jpg`（UL1）  
  - down_left：`f-00476/482/488/494/500/506/512/519.jpg`（DL1）
- `015f9-diag-contact-strip.jpg`：4 行（DR/UR/UL/DL）×8 列（row1..8），每格 720×720（240² 裁切 ×3 nearest），标签仅在页边；**帧内无任何叠加**。
- `attachments/`：
  - `015f9-diag-8frame-sheet-original-1x.jpg`：同 4×8 拼图，原始 240×240 录制像素尺度（人物 48×72）→ 看原始像素级头-身接缝；
  - `015f9-diag-8frame-sheet-x3.jpg`：与根联系表相同的放大 3× 版本；
  - `015f9-diag-{down_right,up_right,up_left,down_left}-8frame-x3-2x4.jpg`：每方向单独一张 2 行×4 列（每格 720×720，3×），便于 GPT/人眼逐帧放大看头与躯干相对位置；
  - `015f9-diag-8frame-native-48x72-x4.jpg`：从实际录制帧按人物锚点取 **48×72 原尺寸框** nearest ×4（192×288/格），4×8 行，带真实场景背景（非孤立 sprite），最接近逐帧看动画本体；
  - `015f9-cardinal-8frame-sheet-x3.jpg`：right/down/left/up 各 8 帧 ×3，作为“正常自然头部摆动”的 8 帧对照。
- 联系表/attachments 的标题、方向、row 标签只画在外侧页边；不遮挡人物帧。

## 6. 送 GPT 上传包（`/tmp/codex-map-input-015f9/`）

> 说明：本任务开始打包时发现该目录已由 **lead 于 17:55 并行创建**（含 `-ds-` 前缀与 lead 自己写的给 Codex 架构师的请求 `008-ds-015f9-request.md`，另有 before/after 对照与图集 PNG 作 004–007）。为避免覆盖 lead 工作，本任务**未修改该目录**；核对 000–003 与证据目录最终文件 sha256 **逐字节一致**。本任务另写的通用版请求保存在 `h5/request-015f9.md`（备用，未放入上传包）。

已核对的上传包内容（17:55 状态）：

| 编号 | 上传文件名 | 与证据目录最终文件 |
|---|---|---|
| 000 | `000-ds-015f9-current-diag-full.mp4` | sha256 `084a6757…` ✓ 一致 |
| 001 | `001-ds-015f9-current-diag-closeup.mp4` | sha256 `a0793346…` ✓ 一致 |
| 002 | `002-ds-015f9-cardinal-reference-closeup.mp4` | sha256 `6630f9ba…` ✓ 一致 |
| 003 | `003-ds-015f9-diag-contact-strip.jpg` | sha256 `0fb8255b…` ✓ 一致 |
| 004–007 | lead 附的 before/after 头摆对照、8向图集与当前 384×648 图集 PNG | 来自 UI-FOLLOWUP-16 等既有证据，非本录制产出 |
| 008 | `008-ds-015f9-request.md` | lead 给 Codex 架构师的说明/问题（本任务 `h5/request-015f9.md` 为另一份可选用说明） |

旧 `/tmp/codex-map-input/`（04:39 创建，属于既有任务）未触碰。

## 7. 复现命令（bundled node/python 路径）

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
# 0) Creator Preview 7456 已由 GUI 运行（本任务不启停/不杀）。独立 headless CDP 9521（profile /tmp/dsh-cdp-gaitf9）：
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio --remote-debugging-port=9521 \
  --user-data-dir=/tmp/dsh-cdp-gaitf9 --no-first-run --no-default-browser-check --disable-background-networking \
  --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
  --window-size=1400,900 about:blank &
NODE=/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node
PY=/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3
# 1) 真实 H5 录制（约 55s；run1 因 cardinal 预热低帧率弃用，最终保留 run2）
TAG=015f9-run2 CDP_PORT=9521 "$NODE" docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/h5/record-015f9.mjs
# 2) 分析 trace、裁切×3、编码 mp4、生成联系表/关键帧/清单（首次完整运行；REUSE=1 可复用已有裁切帧/已编码 mp4）
"$PY" docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/h5/build_015f9_evidence.py --tag run2
# 3) 独立验证（写入 h5/probe-and-hashes.txt）
for f in 015f9-current-diag-full.mp4 015f9-current-diag-closeup.mp4 015f9-cardinal-reference-closeup.mp4; do /tmp/vidtest/probe "$f"; done
# 4) 上传包：把 000/001/002/003 复制为 /tmp/codex-map-input-015f9/ 中对应前缀文件，004 写 request
```

- 录制脚本：`h5/record-015f9.mjs`（两 take：cardinal 方环、diagonal 往返；真实键盘；页内 4ms trace；`Page.startScreencast` JPEG quality 96, everyNthFrame 1, 1280×720）。
- 构建脚本：`h5/build_015f9_evidence.py`（读取 `h5/015f9-run2-manifest.json` + `h5/traces/` + `/tmp/diag17/run-015f9-run2/takes/*/frames/*.jpg`；裁切/编码/联系表/manifest）。
- 原始全量帧仅在 `/tmp/diag17/run-015f9-run2/`（约 635MB，未入库）；证据目录保留 64 张原尺寸关键帧 + 全部 mp4/联系表/trace。
- 最终编码命令：`/tmp/vidtest/encode <framesDir> 60 <out.mp4> <bitrate>`（H.264 High，AVAssetWriter）；full 9 Mbps、diag closeup 6 Mbps、cardinal 5 Mbps。
- 校验和/探针：`h5/probe-and-hashes.txt`。

## 8. 已知限制 / 诚实说明

1. **仅 H5/headless Chrome 60Hz**：非微信真机，未测真实 120/144Hz 设备；输出视频为 60fps 常数帧率（录到 60.001/59.803fps，按帧序编码，时长误差 <0.02s）。
2. **特写来源为 screencast JPEG q96**：裁切 240×240 后 nearest ×3 会放大 JPEG 振铃；首帧/关键细节仍可辨，但若需像素级法证应以 `frames/*-orig.jpg` 原始 1280×720 帧与原始图集为准（本次仅录视频，未改/未重绘美术）。
3. **固定裁切依赖正常 follow 镜头**：trace 实测偏移在余量内（最小 29.9px）；人物初始在屏幕中心，起步 0.3–0.5s 内会随死区/滞后在裁切内微移（原始行为，未加跟踪/锁定）。若镜头或 follow 参数中途被改，本裁切假设失效。
4. **001 开头为硬切**：right 1s、down 0.98s、left 1s 来自 cardinal take，随后直接切到 diagonal take；两段之间无转场。cardinal 段 down 为 59 帧（0.983s@60fps）。
5. **diagonal 中 DLshift（0.55s）是短挪位**，不是主步态段；主 `down_left` 8 帧取自 DL1（1.85s）。切键瞬间（如 UL→UR 经过短暂左向）trace 偶见转瞬列，不是持续行走方向。
6. **全片从 screencast 起始到停止全部保留**：包含约 0.8s 起步 idle 与结尾约 0.9s idle；没有内部剪辑。人物屏幕位置随镜头跟随会有小幅移动（范围见 §4），非固定居中。
7. **正常 HUD 保留**：顶部状态条、店员提示、“你”名牌、底部“尚未采购商品…”提示都在全片；特写里“你”名牌与场景背景也会随人物出现。仅隐藏了预览 `.toolbar`。没有调试标记、坐标、文字讲解、线框、圈注。
8. **未运行/未修改**：不杀 Creator；不动 9518 与用户 Chrome；不写代码/美术/测试；未 git add/commit。`git status` 中只新增本证据目录（其余已有修改为任务开始前工作区状态）。
9. **run1 弃用**：见 §2.2；目录只保留 run2 的 manifest/trace。
10. **本录制的用途是诊断“当前问题”**：未验证修复后表现；未对微信真机/触控/高刷作任何结论。

## 9. 结论（录制侧）

- 生产配置核对通过：**150px/s · C=120 · 8帧整周期 · gaitFps=10（位移驱动）· rows[1..8] · 每帧15px · 单步60px · 1.25 摆/秒**；运行时无覆盖。
- 录制质量通过：两个 take 实测 **60.001 / 59.803 fps**；输出 mp4 probe **60.0 fps**、时长 **14.000s / 16.983s / 10.017s**、尺寸 **1280×720 / 720×720 / 720×720**；0 碰撞；裁切余量 ≥29.9px；8 帧关键帧各自取自主 run 的完整 rows1..8 周期并逐帧核对 row/col。
- 没有阻塞性录屏问题；唯一已知瑕疵是 trace 实测步态行频率 9.93/9.80 fps（相对理论 10fps，4ms 采样与 60fps 帧量化所致；median 100ms）以及特写 JPEG q96 源放大后的压缩痕迹。诊断结论（头为何前后动/脱节及如何修）留给 GPT/架构师，不在本文件内编造。


---

# 10. 追加：回退后 AFTER-REVERT 实机对照（TASK-015F-9 Stage A / task-14，2026-12-26 18:31）

> 裁定：GPT 6.2 Sol 极高 **TASK-015F-8 独立斜向头摆不通过、完整撤回；授权 TASK-015F-9 施工（先阶段 A 回退，重录确认自然即采用）**。
> 本目录 §1–§9 的 BEFORE 素材（`015f9-current-diag-full.mp4`、`015f9-current-diag-closeup.mp4`、`015f9-cardinal-reference-closeup.mp4`、`015f9-diag-contact-strip.jpg`、`frames/`、`attachments/`）**原样保留作 before 对照**；下列为回退后新录/新生成文件，全部仍只新增于本证据目录与 `/tmp`，未改代码/测试/配置（回退动作由 lead 完成，`git checkout 8cf08f4 --`，staged 未提交，HEAD 仍 `a8474c5`）。

## 10.1 after 快速索引

| 文件 | 规格（`/tmp/vidtest/probe` 实测） | 内容 |
|---|---|---|
| `015f9-after-diag-closeup.mp4` | **14.017s / 841帧 / 60.0fps / 720×720 / 10.26MB** | 回退后整段 diagonal take 特写：与 before **同一固定 240×240（520,208）crop → nearest ×3**；DR→UL 返回→DL 短挪位→UR→DL 返回→DR→UL 返回；每方向 ≥2 完整周期（DR/UL 各 2 段，UR 1.75s，DL1 1.85s）；真实键盘/正常跟随；无叠加 |
| `015f9-before-after-diag-closeup.mp4` | **6.400s / 384帧 / 60.0fps / 1440×764 / 6.51MB** | **左 BEFORE（015F-8 头摆，bad）｜右 AFTER（回退后 8cf08f4 原始头身）**，同为 240×240×3 裁切。方向顺序 DR→UR→UL→DL；每方向 **2 完整周期**（16 gait row × 6 实际录制帧 = 96 帧，共 384 帧）；逐帧按 `animationRow`/列对齐（384/384 最近 trace 采样一致）。仅在底部 44px 页脚有小字（左/右/方向/相位/帧号），两幅 720×720 画面内无文字/线，仅中缝 2px 金线 |
| `015f9-after-normal-pure.mp4` | **13.867s / 832帧 / 60.0fps / 1280×720 / 15.46MB** | **纯净正常游戏**（全屏真实 H5；仅隐藏预览 `.toolbar`；正常 HUD/跟随镜头；无字幕/标记/PiP/覆盖层）：真实键盘连续两圈闭合八边 **right → up_right → up → up_left → left → down_left → down → down_right → right → …**（每段约 0.76s，正交↔斜向连续转向，每次只增/减一个键）；起点 (960,470)，实测范围 x 873.5..1152.9 / y 467.5..747.6，0 碰撞；cols 0..7、rows 1..8 全部出现 |
| `015f9-after-diag-8frame-strip.jpg` | **6122×3078** | 回退后四斜向×8 步态帧联系表，**与 before strip 同格式/同布局**（DR/UR/UL/DL 各一行，gait row 1..8；240×240→3× nearest；标签仅页边） |
| `frames-after/<dir>/gait-01..08-{orig,x3}.jpg` | 4 斜向 × 8 帧 × 2 = 64 张 | after 关键帧：orig 为原始 1280×720 录制帧；x3 为裁切放大。全部主 run + 完整 rows1..8 周期，帧距行边界 ≥30.0ms；来源：DR f-00055/62/69/74/80/87/93/99；UR f-00328/336/341/348/353/359/365/372；UL f-00204/210/215/221/228/234/239/245；DL f-00477/484/490/496/501/507/513/519 |
| `h5/runtime-player-texture-after.png` | 384×648，112KB | 回退后 live 页面实际加载的主角纹理（从 7456 的 `texture.image` URL 下载），用于证明运行时美术已切换 |
| `h5/015f9-after-manifest.json` · `h5/015f9-after-run1-manifest.json` · `h5/015f9-after-pure-manifest.json` | — | after 独立清单 / 录制原始清单 / 纯净录像原始清单 |
| `h5/traces/015f9-after-*-trace.json` | 4ms trace | after cardinal+diagonal 与 pure 的原始 trace（`015f9-after-run1-cardinal/diagonal`、`015f9-after-pure`） |
| `015f9-manifest.json` | 更新 | 保留全部 before 字段，新增 `afterRevert`（after take、pure、videos+probe、strip、keyframes、art/runtime 校验、alignment、limitations）与 `status` |
| `h5/after-probe-and-hashes.txt` | — | after 新视频/拼图 probe 与 sha256 |

## 10.2 回退与“运行时确实加载了回退素材”核对

1. **磁盘 = 8cf08f4**：lead `git checkout 8cf08f4 --` 后的 8 个 staged 文件逐个与 `git show 8cf08f4:<path>` 做 sha256 比对，**全部一致**（`artVerification.allMatch=true`）：
   - `assets/resources/art/characters/player/sheet.png` = `8b9e1429…ab11`；`assets/resources/art/coarse/characters/player/sheet.png` = `89a77f02…99b6`；
   - `art-source/pixel-v2/015f3/player-015f3-8dir-384x648-detailed.png` = `8b9e1429…ab11`；`…-coarse.png`、`art-source/pixel-v2/coarse/characters/player/sheet.png`、coarse `manifest.json`、`qa-report.json`、`tests/integration/art/CharacterAnimationSheets.test.ts` 全部 = 8cf08f4。
2. **运行时实际纹理 = 回退 coarse 图集**：回退后新起独立 headless（9521 / 新 profile `/tmp/dsh-cdp-gaitf9b`）重新加载 Creator 7456；CDP 读取 live `GameBootstrap.worldView.playerSprite.spriteFrame.texture`：UUID `8df13c1a-4dac-4ae3-a426-9cce90f57947@6c48a`、384×648、`texture.image = assets/resources/native/8d/8df13c1a-4dac-4ae3-a426-9cce90f57947.png`；从 `http://127.0.0.1:7456/assets/resources/native/8d/…png` 实际取回：
   - runtime sha256 = **`89a77f02…99b6`** = 当前磁盘 `art/coarse/characters/player/sheet.png` = `8cf08f4` coarse blob（**逐字节一致**；248,832/248,832 像素相等）；
   - 与 BEFORE `a8474c5` coarse sheet（`15e3e6a3…`）**不同**：89,144 像素不同、均差 3.88/255。
   - 结论：after 录到的是回退后的真实原始斜向美术，不是缓存旧图。
3. 回退仅动美术/测试；**参数仍 F-150-8f-10fps**：after 运行时会话读取 `moveSpeed=150、motionTuning.maxSpeed=150、balance=150、walkCycleDistancePx=120、walkSpec.walkRows=[1..8] → 派生 gaitFps=10、每帧15px、step=60、1.25次/s、2.5步/s`；无运行覆盖、无镜头冻结。

## 10.3 after 录制明细

- **after diagonal take**（`015f9-after-run1`，同一 `h5/record-015f9.mjs`、同一路线/时序/起点 (960,800)/朝向 down_right）：**841 帧 / 13.999s / 60.004fps**，0 blocked；事件：DR 0.825–2.627、UL1 2.638–4.459、DLshift 4.471–5.022、UR 5.373–7.123、DL1 7.124–8.973、DR2 9.325–11.125、UL2 11.137–12.936（相对首帧，秒）；稳态速度：DR 151.32（轴向 ±107.0）、UL1 152.5（∓107.83）、UR 149.76（±105.90）、DL1 150.16（∓106.18）、DR2 150.07、UL2 150.17 px/s；与 before run2（840帧/13.983s/60.001fps）在同速/同路线下几乎逐帧同长（±1 帧）。
- **after pure take**（`015f9-after-pure`，`h5/record-015f9-after-pure.mjs`，新录）：**832 帧 / 13.866s / 59.93fps**；编码 13.867s；0 blocked。路线：起点 (960,470) 朝 right，`right→up_right→up→up_left→left→down_left→down→down_right` ×2 闭合八边（每段 760ms，计入首尾 idle 后 `walk-start` 0.684s → `walk-end` 13.531s）；实测位置 x 873.47..1152.87 / y 467.45..747.63（玩家半宽 14/半高 10，避开居民楼A、批发部、公告栏、理发店）；镜头屏幕偏移 x −64.04..+64.03 / y −48.08..+48.08；移动列覆盖 0..7、行覆盖 1..8；全部真实键盘，键位切换只增/减一个键（正交↔斜向无瞬态错向）。画面：正常 HUD/正常跟随镜头；只有预览 `.toolbar` 被隐藏。
- **after cardinal take**：583 帧/10.033s/**58.009fps**（Chrome 刚加载后轻微预热掉帧），**未用于任何交付/未入包**；如实记录于 `h5/015f9-after-run1-manifest.json`。

## 10.4 before/after 并排对照细节与限制

- 取 before `run2` diagonal take（840帧）与 after diagonal take（841帧）的 raw 60fps 帧；对每方向在 4ms trace 中取**连续 2 个完整周期**（16 个 gait row 循环）：DR startRow=1、UR startRow=1、UL startRow=4、DL startRow=2（before/after 取相同 startRow；因此包含 2× rows1..8，不是只取从 row1 起的 1.9 个周期）。每 row 取 6 个实际录制帧（row 区间内等距相对位置，距行边界 ≥18ms）→ 96 帧/方向 → 384 帧 = 6.400s。
- 对齐核验：384/384 帧的 before/after 最近 trace 采样 `row` 与 `col` 一致、且等于所选帧目标行；`traceRowColMatchBad=0`。每方向周期跨度：DR before 1629ms / after 1664ms；UR 1649/1646；UL 1596/1597；DL 1616/1628；最短 row 75–95ms。
- 这是**等速、逐 row/同相位分段的并排对照**（消除两次独立 take 的起止加减速/键事件亚帧差）；不是把两条绝对时间轴直接硬叠。每帧左/右像素内容均为原始 240×240 crop nearest ×3（720×720）；无额外锐化/重采样。
- 页脚小字：`LEFT · BEFORE (015F-8 head dx — rejected)`、`RIGHT · AFTER (revert 8cf08f4)`、右侧 `direction · rows ×2 · same phase · NN/96`；仅在 44px 底色条上，不遮挡两幅画面。
- **不作为证据的探索性统计**：`beforeVsAfterNativeDiff` 用 48×72 原生框做 before/after 像素差（DR head 18.83 vs body 17.97；UR 30.66/29.85；UL 22.28/20.88；DL 25.31/24.83）。因框内含背景且两次 take 的镜头子像素/背景采样不同，head 与 body 差异几乎同级，**不能单独证明“只有头部变了”**；已在 manifest 标 `isolationValid:false`。有效证据是 §10.2 运行时贴图 sha 一致 + §10.1 并排图/strip。

## 10.5 上传包 `/tmp/codex-map-input-015f9-after/`

> 说明：打包时发现该目录已由 **lead 于 18:30 并行创建**（`-ds-` 前缀，含 before 原片与 lead 自己写给 Codex 架构师的 `006-ds-015f9-after-request.md`）。我未覆盖 lead 的 request/命名，只做了一次必要刷新：lead 先拷入的 `001-ds-015f9-before-after-diag-closeup.mp4` 来自我中途构建（页脚右侧文字重叠版，sha `e578acbe…`，6,509,768B）；已用最终页脚修正版（sha `0339d089…`，6,514,979B）**原地刷新**，并通知 lead。其它 000/002/003 与最终证据逐字节一致。

已核对的 18:32 状态：

| 上传文件 | 与证据目录最终文件 | sha256 前缀 |
|---|---|---|
| `000-ds-015f9-after-diag-closeup.mp4` | = `015f9-after-diag-closeup.mp4`（逐字节一致） | `d499a9f4…` |
| `001-ds-015f9-before-after-diag-closeup.mp4` | = `015f9-before-after-diag-closeup.mp4`（最终页脚修正版；已刷新） | `0339d089…` |
| `002-ds-015f9-after-normal-pure.mp4` | = `015f9-after-normal-pure.mp4`（逐字节一致） | `44754036…` |
| `003-ds-015f9-after-diag-8frame-strip.jpg` | = `015f9-after-diag-8frame-strip.jpg`（逐字节一致） | `7c0f9610…` |
| `004-ds-015f9-before-015f8-closeup.mp4` | lead 附 BEFORE（`015f9-current-diag-closeup.mp4`，sha `a0793346…`） | — |
| `005-ds-015f9-before-015f8-8frame-strip.jpg` | lead 附 BEFORE（`015f9-diag-contact-strip.jpg`，sha `0fb8255b…`） | — |
| `006-ds-015f9-after-request.md` | lead 给 Codex 架构师的说明/问题（本任务另写的通用版请求在 `h5/request-after-015f9.md`，可备用/追加；未覆盖 006） | — |

另：`015f9-after-diag-8frame-strip.jpg` 在 evidence 中为 4,622,861B（sha `7c0f9610…`）；旧 before 文件与旧 `/tmp/codex-map-input-015f9/`、`/tmp/codex-map-input/` 未触碰。完整 sha/probe 见 `h5/after-probe-and-hashes.txt`。

## 10.6 复现命令（after）

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
NODE=/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node
PY=/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3
E=docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach
# 0) 独立 headless 9521（新 profile；不动 9518/用户 Chrome/Creator）
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9521 --user-data-dir=/tmp/dsh-cdp-gaitf9b --no-first-run --no-default-browser-check --disable-background-networking --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --window-size=1400,900 about:blank &
# 1) after diagonal（同 before 路线/时序）
TAG=015f9-after-run1 CDP_PORT=9521 "$NODE" "$E/h5/record-015f9.mjs"
# 2) after pure normal（闭合八边×2）
TAG=015f9-after-pure CDP_PORT=9521 "$NODE" "$E/h5/record-015f9-after-pure.mjs"
# 3) 运行时贴图抓取（页面保持 loaded 时）：CDP 读 texture.image → 从 7456 下载 /assets/resources/native/8d/8df13c1a-…png 到 /tmp/diag17/runtime-player-texture.png
curl -s -o /tmp/diag17/runtime-player-texture.png "http://127.0.0.1:7456/assets/resources/native/8d/8df13c1a-4dac-4ae3-a426-9cce90f57947.png"
# 4) 构建 after 素材/并排对照/strip/manifest（约 26s）
"$PY" "$E/h5/build_015f9_after.py"
# 5) 独立 probe（详见 h5/after-probe-and-hashes.txt）
for f in 015f9-after-diag-closeup.mp4 015f9-before-after-diag-closeup.mp4 015f9-after-normal-pure.mp4; do /tmp/vidtest/probe "$f"; done
```

## 10.7 after 结论（录制侧，非验收）

- 回退与重录有效：运行时贴图与 8cf08f4 coarse 逐字节一致；after diagonal 841 帧/60.004fps、0 blocked；pure 832 帧/59.93fps、0 blocked；三支新视频 probe 均 60.0fps（720×720 / 1440×764 / 1280×720）；贴合 lead 要求的“after closeup、before-after、pure、strip、manifest/README/上传包”均已产出。
- before/after 对照中左右同方向/同 gait row/同相位，逐帧 384/384 核对一致；视觉上左（BEFORE 015F-8 头摆）与右（AFTER 8cf08f4 原始）可直接并排判读。是否“回退后自然、可采纳 Stage A”由 GPT/架构师复核判定，本文件不代替验收结论。


## 11. GPT 6.2 Sol 极高最终审核（2026-12-26 18:36）— 阶段 A 通过，任务关闭

- GPT 回复全文：`architect-reply-after-015f9-verdict.md`（原始诊断为 `architect-reply-015f9.md`）。
- 结论：**审核通过；阶段 A 通过 / 采用回退方案（不再做头摆）；不启动阶段 B；允许结束任务，关闭 TASK-015F-9，重新开放用户实际试玩。**
- GPT 对四斜向美术（右下/左下/右上/左上、row3/7、循环衔接）全部判“通过”；认为 001 同相位对照已明确显示回退后头不再像独立移动零件；002 正常游戏视角下斜向与正交协调程度足够接近。头部相对稳定、摆动比身体小是可接受的（自然行走头部本就稳定），继续重绘颈肩收益有限；不需要补录、再迭代或重生成素材。
- 参数正式冻结：150px/s、8帧、10fps、1.25Hz、2.5步/秒、C120；八方向美术恢复至 `8cf08f4`；015H/控制逻辑保留；867/867、tsc、validate 报告被接受。
- 最终本地提交见根 README/ROADMAP 与 `git log`；未 push。


## 12. 录制期间系统 BGM 说明（2026-12-26 18:24:56–18:33:31）

- 18:46 用户反馈“游戏关掉了仍一直有 BGM”。排查：`coreaudiod` 日志显示 18:24:56–18:33:31 有 `BuiltInSpeakerDevice` IO，on behalf of **pid 56203 = Google Chrome Helper (Aperitif)**，TCC 归属 `com.deepseek.dsh`——即本任务 after-revert 录制使用的 **headless Chrome 9521（profile /tmp/dsh-cdp-gaitf9b）** 在录完 after-run1/after-pure 后仍停留在游戏页面；该实例启动时**未加 `--mute-audio`**，H5 BGM 经系统扬声器放出了约 8.5 分钟。时间与 after diagonal 18:24:22–18:24:36、after pure 18:25:06–18:25:20 吻合。
- 18:33:31 该 headless 实例被停止后，coreaudiod 显示 Speaker IO 已停；18:44/18:46 复查：无 headless Chrome 进程、Chrome 无游戏标签（仅 Aizex/Requests/下载记录/GPT 对话）、`pmset` 无 audio-out 断言、coreaudiod 无 Speaker start；当前 BGM 已无输出。
- **以后所有 H5 自动录制 headless Chrome 启动参数加 `--mute-audio`，并在录完立即关闭实例**（上方复现命令已补 `--mute-audio`）。Creator 7456 预览服务器只是 HTTP 服务，本身不播放 BGM/不持有音频输出。
