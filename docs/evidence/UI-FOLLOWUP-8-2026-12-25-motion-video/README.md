# UI-FOLLOWUP-8 — 用户 19:57：暂停猜改，录当前 H5 真实移动 + 图集交 GPT 架构师定位

## 用户要求（2026-12-25 19:57，原样留档）
> “暂停其他开发任务，不要继续凭猜测修改人物移动。
> 请录制当前 H5 游戏的真实运行画面，交给 GPT 架构师分析：
> 1. 主角在空旷位置依次向八个方向移动，每个方向持续约 1 秒。
> 2. 连续展示起步、停止、反向和连续转弯。
> 3. 分别录制镜头固定和镜头跟随时的移动。
> 4. 单独录制主角固定在原地、循环播放八方向行走动画的画面，用于排除移动逻辑与镜头的干扰。
> 5. 录制 NPC 与主角同屏行走的对照画面。
> 6. 附上当前实际使用的主角完整 PNG 动画图集。
> 视频控制在 30–60 秒，尽量采用 60fps 原始录制。
> 暂时不要修改代码或重新生成素材。等待架构师定位问题后，再进行针对性修复。”

**本轮只录制/取证，没有改业务代码或素材。** 等待架构师定位后再做针对性修复。

## 交付物（`attachments/`）
| 文件 | 说明 | 大小 / sha256 |
|---|---|---|
| `current-h5-player-motion-diagnostic-720p60.mp4` | **主交付视频**：44.88s、1280×720、60fps、H.264（AVFoundation 编码）；各段原始抓帧 59.89–60.0 fps | 51,278,205 B；`8aae46e2086de21688a90702b1d513af815e5c5e930dd94f229b8b84d39572b6` |
| `player-sheet-coarse-current.png` | **当前实际使用的主角完整 PNG 动画图集原件**（默认 `pixelStyle=coarse`，2px 粗像素；384×360 RGBA，8 列×5 行，48×72/格；未改） | 63,540 B；`01c11a1925b190b0833eda8f451a7fa9c89f150b437e17f59eb07e337ded0fb9` |
| `player-sheet-coarse-annotated.png` | 同图加列/行/帧标注（列 0→7：下、左下、左、左上、上、右上、右、右下；行 0=idle，行 1–4=行走帧） | 97,772 B |
| `player-sheet-detailed-source.png` | `detailed` 原图对照（当前默认不是它；未改） | 148,738 B；`9ecb52487d0c63cfd1847678423f4b9c1b5c2ab85c7563040d9e9eaaedecb90e` |
| `contact-sheet-keyframes.jpg` | 成片 20 个关键帧速览（带时间/段落） | 1.16 MB |
| `../shots/architect-request-with-attachments-2046.webp`、`architect-request-sent-2046.webp` | 发给架构师前的 composer 截图（5 附件 + 正文 + 6.2 Sol 极高）/ 发送后正在处理 | 见文件 |
| `../architect-request-2046.md` | 实际发送给架构师的请求正文 | 5,560 字符 |

- 图集来源：`assets/resources/art/coarse/characters/player/sheet.png`（sha256 与上表一致）。`PixelArtLibrary` 默认 style=coarse；`?pixelStyle=detailed` 才读 detailed。图集 **没有重新生成/没有改像素**，附件为原文件逐字节复制。
- 主视频不含音轨（录屏仅画面）。原始 JPEG 抓帧在 `/tmp/motionvid/frames`（约 1.5GB，未入库）；由 `h5/record-*.mjs` 可重新生成。

## 视频时间线（总 44.88s；H.264 / 1280×720 / 60.0fps）
| 时间 | 段 | 内容 | 镜头 |
|---|---|---|---|
| 00:00–00:02.3 | 片头 | 目的、五段目录、录制/标注说明、图集缩略 | — |
| 00:02.3–00:16.6 | 1/5 八方向移动 | 空旷老街点 (1536,1264)，依次 **右→右上→上→左上→左→左下→下→右下**；每方向按住约 1.0s → 松开自然减速；每方向都回同一起点；真实键盘 WASD | 固定（诊断冻结） |
| 00:16.6–00:22.3 | 2/5 起步/停止/反向/连续转弯 | 一次连续输入：右 0.65s 起步→松开停止→再起步右 0.55s→立即反向按左（无停顿）→停→八方向连续转弯（右→右上→上→左上→左→左下→下→右下→右，每段 180ms，不松手） | 固定（诊断冻结） |
| 00:22.3–00:25.2 | 3/5 镜头跟随 follow | 老街 (1200,720)：右 0.75s → 停 0.35s → 左 0.85s → 停 0.40s；相机中心 1200→1232.8（死区+平滑） | follow |
| 00:25.2–00:28.2 | 3/5 镜头固定 | 同一位置、同一段输入；相机中心全程 1200（诊断冻结） | fixed（诊断冻结） |
| 00:28.2–00:36.8 | 4/5 原地八方向行走动画 | 主角固定 (480,260)、镜头固定 (480,336.5)、**无移动输入**；只逐帧切换真实图集帧：右→右上→上→左上→左→左下→下→右下；每方向 1.0s；4 帧循环 @12fps（64px/周期 = 满速 192px/s 对应频率）；右侧 ×2.0 同帧放大 | 固定 |
| 00:36.8–00:42.1 | 5/5 主角 vs 顾客同屏 | 店内真实备货 10 商品×10 件 → 真实等待 16.8s 顾客到店 → 主角真实键盘移动；蓝发顾客 NPC 与主角同屏；收银台后为店员 | follow（地图小于视口，视觉居中） |
| 00:42.1–00:44.9 | 片尾 | 当前实际使用主角图集原件/标注/来源/hash | — |

## 诚实标注（重要，避免误读）
1. **画面来源**：Cocos Creator 3.8.8 H5 预览 `http://127.0.0.1:7456`，Chrome headless + CDP `Page.startScreencast` 抓真实页面帧（JPEG q92，1280×720 页面）。录到的完整游戏 canvas 是 **1280×672**；页顶约 47px 的 Cocos 预览调试条被裁去，替换为 48px 标题条。**顶部标题条、时间、§4 局部放大为后期标注，不重绘游戏内容。**
2. **固定镜头段**（§1、§2、§3-fixed）为了满足“镜头固定时移动”的对照，录制期间临时把 `cameraController.update` 置空（仅运行时诊断覆盖，不改源码/存档）。**正常玩法里玩家移动会自动回 follow**。§4 没有移动输入，位置/镜头本来就不动。
3. **位置传送**只用于把各段摆到同一空旷起点（空旷点由地图障碍净空校验：半径 186px 内八方向无碰撞）。§1/§2/§3/§5 的移动全部由真实 `Input.dispatchKeyEvent`（WASD）驱动；没有直接改位置/速度。
4. **§4 不是正常移动**：录制时临时拦截 `WorldView.updatePlayer` 并逐帧设置 `playerSprite.spriteFrame = art.getCharacterCell('player', col, row)`（行 1..4，列按八方向）；主角 root 始终 (480,260)、相机中心始终 (480,336.5)。这是按要求单独展示图集 4 帧循环，排除移动逻辑/镜头。
5. **§5**：备货走 `ShopUiController` 的真实采购/补货控制器入口；顾客由真实模拟等待到店（16.8s，无跳时）；主角移动是真实键盘。
6. **§3-fixed 的 `camera` 字段**：manifest 里 before/after 的 `mode` 是 `free`（因冻结前 `panByScreen(0,0)` 进入 free）；`cameraController.update` 在片段期间被置空，故相机完全不动。normal follow 段为 `follow`。
7. **录制时发现的既有画面残留**（非本轮引入，旧截图已可见）：老街画面仍显示“店员：收银·收银台”“交互 E”等店内/HUD 文案残留；与本次移动无关，未改。
8. **§1 部分镜头取景在相机边界**（(1408,1199.5) 为老街 clamp 后的中心），因此画面不会跟随（固定镜头段也本来就是固定）；不影响八方向位移观测。
9. 成片帧率 60fps；各 take 原始抓帧平均 59.89–60.0 fps。曾有一次 §5 抓帧掉到 49.3fps，已用 fresh Chrome 单段补录到 60.0fps 后替换（见 `h5/record-npc-take.mjs`、`npc-take.json`）；§1 首轮也因抓帧预热只有 48–58fps，加 1s 预热后重录为 60fps（当前 manifest 是重录后的）。

## 客观数据（来自 `recording-manifest.json`，供核对）
- §1 起终点/朝向（全部 `blocked:false`，相机中心全程 (1408,1199.5)）：
  - 右 (1536,1264)→(1724.18,1264)，facing right
  - 右上 →(1672.06,1401.30)，up_right；上 →(1536,1452.18)，up；左上 →(1402.94,1397.06)，up_left
  - 左 →(1347.82,1264)，left；左下 →(1397.14,1130.80)，down_left；下 →(1536,1075.82)，down；右下 →(1671.73,1130.69)，down_right
  - 每段 hold 事件约 1.0s（`events[0].t` 按下 → `events[1].t` 松开，差 1.004–1.009s）
- §2：start (1536,1264) → end (1658.53,1264)，camera (1408,1199.5) 未动；全程无 blocked。
- §3：follow 相机 1200→1232.82；fixed 相机 1200→1200；两段主角均 (1200,720)→(1184,720)。
- §4：root before/after 均 (480,260)；camera 均 (480,336.5)；atlasStartT=0.204s；末态 label 右下；像素差确认 4 帧循环（同方向连续帧不同，周期 4）。
- §5：玩家 (480,229.38)→(460.80,226.18)；顾客 customer_000001 从 walking_to_browse（约 476,192）→ walking_to_shelf (600,328)，plan=item_eraser；真实等待 16800ms；备货后 wallet=86100、stock=100、paused=false。
- 抓帧：13 个 take，总成片 2693 帧；`build_video.py` 把每个 take 的原始帧按 `metadata.timestamp` 重采样为恒定 60fps（不改变真实时间），片头/片尾为生成的静态卡。

## 录制脚本与复现
1. 环境：仓库 `/Users/a1-6/aiworkplace/downtown_shop`，Cocos Creator 3.8.8 运行本工程（H5 预览 7456 返回 200）；Node `/Users/a1-6/aiworkplace/.tools/node-v24.22.3-darwin-arm64/bin`；Pillow Python `/Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3`；Chrome `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`。
2. 启动 fresh headless Chrome（**每次重录用新的 `--user-data-dir`**）：
   `--headless=new --remote-debugging-port=9500 --user-data-dir=/tmp/dsh-cdp-motionvid --window-size=1400,900 --no-first-run --disable-background-timer-throttling --disable-renderer-backgrounding ... http://127.0.0.1:7456/`
3. 主录制：`CDP_PORT=9500 node h5/record-motion-video.mjs` → 写 `/tmp/motionvid/frames/*` 与 `recording-manifest.json`（§1–5）。注意：该脚本 §5 在连续多次录制后曾掉帧，本次成片 §5 由 `h5/record-npc-take.mjs`（fresh Chrome 9501）补录；`h5/record-atlas-take.mjs`（9500）重录了 §4 到无遮挡位置 (480,260)。三个脚本按当前 manifest 的结果已合并。
4. 合成：`python h5/build_video.py`（读 manifest + 原始帧 → `/tmp/motionvid/final_frames`，2693 帧）；`h5/encode_video.swift` 是 H.264 60fps 编码器（编译：`swiftc -O h5/encode_video.swift -o /tmp/encode_video`），运行 `/tmp/encode_video /tmp/motionvid/final_frames 60 <out.mp4>`。本次编码 2693 帧 1280×720@60 → 49MB，时长 44.88s。
5. 图集附件：`attachments/player-sheet-coarse-current.png` 与 `player-sheet-detailed-source.png` 是原文件拷贝；`player-sheet-coarse-annotated.png` 为标注版（不改原件）；`contact-sheet-keyframes.jpg` 由 `build_video.py` 成片抽帧生成（本目录未单列脚本，命令可补）。
6. 无代码/素材改动核对：`git status --short -- assets` 为空（录制时）；本轮新增仅在 `docs/evidence/UI-FOLLOWUP-8-.../`。`settings/v2/packages/{cocos-service,information}.json` 两处脏文件为 Creator 运行态，未提交。

## 交给 GPT 架构师
- 已发送：**2026-12-25 20:46**（会话：微信小游戏开发路线，模型栏确认 **6.2 Sol 极高**）。
- 附件 5 个：视频、当前图集原件、标注图、detailed 对照、关键帧联系表；正文 `architect-request-2046.md`（含时间线、标注说明、manifest 数据、既有 0 子步帧线索、请其分层定位的问题）。
- 发送前/发送后截图：`shots/architect-request-with-attachments-2046.webp`（附件+正文+模型）、`shots/architect-request-sent-2046.webp`（正在处理图片）。
- **后续**：已按回复实施 [TASK-015H](../../tasks/TASK-015H.md) 并完成同脚本 before/after H5 对照与 after trace：[UI-FOLLOWUP-9](../UI-FOLLOWUP-9-2026-12-25-015h/README.md)。
- **架构师回复（已收到，20:52）**：完整原文 `architect-reply-2052.md`（20KB，含 ChatGPT 生成的两张 SVG 图 data URI）、去 data URI 易读版 `architect-reply-2052-condensed.md`、截图 `shots/architect-reply-2052-top.webp` / `-bottom.webp`。**已明确授权 TASK-015H**（P0）；按回复进行针对性修复，不再盲调。

## 架构师定位结论（20:52，原文为准）
- **根因已由视频逐帧确认**：约 3.43–3.57s（第一段向右移动）主角仍在向右移动，却两次从行走帧切回站立帧（3.467s、3.517s 为 idle），相邻帧出现 +6px 前进、下一帧 0px；与既有 trace 的 `substeps=0 → animationFrame=-1` 完全吻合。**“没有执行运动子步的渲染帧，被动画控制器错误地判断成了人物停止。”**
- 分层定案：
  - **动画控制器：P0 首修** — 已确认错误重置 idle 与步态相位。
  - **动画图集：P1，不重画** — 40 个姿态脚底外轮廓全部对齐 y=69、同方向轮廓稳定；§4 原地动画 8 方向 4 帧循环正常、无异常 idle；粗像素有 8712 个部分透明像素（13.7%）等次要问题，等代码修复后再评估；若仍机械再启动 015F（8 帧/方向，384×648，只升级主角）。
  - **移动逻辑：保留** — 八方向位移/斜向归一/朝向基本正常；参数 192/1600/2400/2400/60Hz/64px/滑墙/摇杆都不改。
  - **镜头：专项复查** — 固定镜头下也会发生重置，镜头不是首要根因；但需与人物使用同一插值后渲染位置。
- **授权 TASK-015H**（不换素材、不改速度、不加新玩法、不 push）：
  1. 动画时钟与运动子步解耦：`substeps===0` 保持上一有效运动状态、禁止重置步态；真正停止才 idle；撞墙按实际子步/碰撞确认（约 2 个有效子步）才停步，不原地踏步；反向经过零速度保留相位/朝向；步态累计用**每子步实际路径长度之和**（不是净位移），转向只换列；传送/读档显式重置。
  2. 固定子步渲染插值：`P_render=P_prev+(P_curr-P_prev)*alpha`，`alpha=accumulator/fixedStep`；无子步帧不覆盖 prev；传送/读档/布局重定位重置前后位置；碰撞/门/存档仍用权威模拟位置；相机跟随同一渲染位置；`≤1` 步（16.7ms）表现延迟。可选同源相位插值。
  3. 验收 H01–H12 + 核心回归（input=1, v=192, substeps=0 ⇒ moving=true、frame≠-1、相位不重置；交替 1,0,1,0,2,0 不闪 idle）+ 新旧 H5 对照（同图集/地图/速度/输入；固定镜头右移 3s、八方向、反向转弯、老街长距离跟随、主角+NPC 同屏；约 15–25s 即可）。
- 完整 015H 规格见 [TASK-015H](../../tasks/TASK-015H.md)（施工中；实现与验收随后更新）。

## 已知未做/边界
- 本轮没有修复任何移动问题；没有重新生成图集/代码；没有 push。
- 仅主角与 1 名顾客同屏；未录制 6 个角色的全部行走动画。
- 视频中 §4 的 ×2.0 局部放大会遮住右侧部分场景/HUD；主角本体仍完整可见。
- 本轮没有动 015A–E 的既有实现/测试（此前 117 文件/828 项、tsc 0、validate 3/3 保持不变）。
