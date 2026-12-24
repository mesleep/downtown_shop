# TASK-014B — 主 BGM 与核心 SFX（P0，IMPLEMENTED_PENDING_REVIEW）

> 架构师 ChatGPT 6.2 Sol 极高立项并**实际通过音频生成工具产出源 WAV**；首轮 5 个 v1 草稿（BGM、ui_click、ui_cancel、cash_coin、restock_done），第二轮补齐 4 个 SFX 并将 BGM/金币提升至 v2 统一响度（答复与截图见证据目录）。

## 源素材（`art-source/audio-v1/gpt-downloads/`，保留 GPT 原件）
| 源文件 | 采用 | 规格（实测） |
|---|---|---|
| `bgm_town_shop_v2.wav` | runtime BGM | 48kHz stereo 16-bit，32.000s，peak −5.7dBFS，RMS −20.8dBFS，无削波 |
| `sfx_ui_confirm_v1.wav` | runtime | 0.30s，peak −7.0dBFS |
| `sfx_door_enter_v1.wav` | runtime | 0.62s，peak −8.2dBFS |
| `sfx_purchase_done_v1.wav` | runtime | 0.45s，peak −7.1dBFS |
| `sfx_ui_error_v1.wav` | runtime | 0.30s，peak −7.0dBFS |
| `sfx_cash_coin_v2.wav` | runtime | 0.80s，peak −7.6dBFS（v1 仅 −29.6dBFS 已弃用；v2 提升约 22dB） |
| `sfx_ui_click_v1.wav` / `sfx_ui_cancel_v1.wav` / `sfx_restock_done_v1.wav` | runtime | 0.20 / 0.30 / 0.50s，peak −8.5 / −6.8 / −7.3dBFS |
| `bgm_town_shop_v1.wav`、`sfx_cash_coin_v1.wav` | 仅留存对照 | v1 草稿（BGM −12.3dBFS；coin −29.6dBFS） |

## 离线规范化（`art-source/audio-v1/build_runtime_audio.py`，可复现）
- 统一输出 **22050Hz / mono / 16-bit PCM WAV**，runtime 路径 `assets/resources/audio/bgm/bgm_town_shop_v1.wav`（源用 GPT v2）与 `assets/resources/audio/sfx/sfx_*_v1.wav`（coin 源用 v2）。
- BGM：`+4.0dB` → 线性重采样 → 0.30s raised-cosine 交叉淡化循环（32.0s→31.70s，首尾样本接缝从 0.0270（原始跳变）降至 0.00366，低于该处典型相邻步长 0.00708），峰值按 ≤−1dBFS 上限保护；实际输出 **peak −2.63dBFS / RMS −17.24dBFS**，1,397,970+字节。
- SFX：去立体声→重采样→0.8ms 淡入/4ms 淡出移除边缘 click→逐文件峰值归一到 **−7.0dBFS**（保持相对包络）；时长 0.20–0.80s。
- 产物：`qa-report.json` 记录每项源/运行 SHA-256、WAV 头、帧数/时长、peak/RMS、增益、循环接缝判定；runtime 总计 **1.48MB < 2MB**（BGM≈1.33MB，8 SFX 合计≈0.15MB）。
- 源文件全量保留（staging 约 12.6MB）：满足可审计/可重跑；运行时不读取 staging。

## 验收
- `tests/integration/audio/AudioAssetQa.test.ts`：9 个 runtime 文件存在、RIFF/PCM、22050Hz/mono/16bit、时长/峰值范围、总大小 ≤2MB、BGM 接缝 ≤ max(典型步长×4, 0.002)、QA `allOk`、源文件存在、SHA 字段、无削波。
- 静态/单测见 TASK-014A。
- 美术/声音说明：GPT 生成，非人工录音；用户及架构师要求下的原创素材；本仓库未使用任何第三方曲库。
