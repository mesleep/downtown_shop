# TASK-009I 证据：2px 粗像素美术变体（默认 coarse、detailed 可回退）

- 任务：[docs/tasks/TASK-009I.md](../../tasks/TASK-009I.md)；架构师规格：[architect-reply-2026-12-24.md](../UI-FOLLOWUP-2026-12-24/architect-reply-2026-12-24.md)。
- Staging（素材源/脚本/QA）：`art-source/pixel-v2/coarse/`（14 变体、build_coarse_art.py、manifest、qa-report、README、12 预览）；运行时副本：`assets/resources/art/coarse/`（14 png + 14 meta；原 `assets/resources/art/` 详细素材未改）。
- 变体（14）：6 角色 sheet（384×360，24×36 粗格→48×72 显示）、products（128×64，16×16→32×32）、4 季节 patch（128×64）、3 场景底图（shop 960×704、market 1344×832、old_street 2048×1024）；画布/格/锚点不变，像素块 2×2。
- Staging QA：164/164 检查通过、1,190,400/1,190,400 个 2×2 块一致、源文件 sha256 未变、重跑脚本 PNG 哈希稳定；角色/商品/patch 保留 2px 半透明粗边，无黑/白边。
- 预览（归档）：`characters-detailed-vs-coarse-x2.png`、`scene-shop-detailed-vs-coarse-x2.png`、`scene-old-street-detailed-vs-coarse-x2.png`。
- H5（最终构建，1280×720）：
  - `h5-coarse-customers-1280x720.png`：默认 URL，`b.customerWorldView.art.style="coarse"`（春1日18:23，继续同一存档）。
  - `h5-detailed-fallback-customers-1280x720.png`：`?pixelStyle=detailed`，`style="detailed"`（18:26）。
  - `style-state.json` / `style-h5-log.txt`：两次风格状态、顾客列表、marker、环境季节 patch sprites=4、错误0。
  - `coarse-h5-checkout-log.txt`：默认 coarse 下真实采购→回店补货→员工收银→进度条/收款特效 H5 记录（与 TASK-009H 共用最终构建；该记录确认世界美术 coarse 加载、`Runtime.exceptionThrown`=0）。
- 限制：状态图标 24×24 不粗化；HUD/中文/按钮/UI icons/portraits/天气粒子/光照不粗化；粗化损失细长商品/五官细节；compact 截图轮为 `detailed` 回退 URL（只验证 HUD 布局，非粗像素观感）；未做微信真机。
