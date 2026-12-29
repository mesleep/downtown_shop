# TASK-025 店铺网格与家具经营 · 验收证据

日期：2026-12-29（CST）。分支 `feature/task-025-shop-grid-layout`，基线 `3816804c586f483bcb901acd5a8d9b82ecef5fad`。
独立试玩：<http://127.0.0.1:18026/town-shop-025/>（仅本机；旧 024 仍在 <http://127.0.0.1:18024/town-shop-024/>）。

## 构建与复现
- 使用 Cocos Creator 3.8.8 的 CLI（`--project <025 worktree> --build configPath=tools/build-web-mobile.json`）；日志显示 `build Task (web-mobile) Finished`，进程退出码 36（Creator 正常构建退出码），产物 `build/web-mobile` 复制为独立 `build/town-shop-025`。`build/` 已忽略。
- 新增脚本的 `.meta` 由实际 Cocos 3.8.8 导入生成并已随源码提交。构建后 Creator 写回的 `settings/v2/packages/information.json` 已回退，不进入提交。
- 浏览器：本机 Google Chrome + 已安装的 Playwright Core；每个脚本用全新临时上下文，不读取人类玩家 localStorage / 旧档。
- 运行：
  - `node docs/evidence/TASK-025/verify-025.cjs desktop --record`
  - `node docs/evidence/TASK-025/verify-025.cjs mobile`
  - `node docs/evidence/TASK-025/verify-exterior-025.cjs`
  - 这些脚本默认读取 <http://127.0.0.1:18026/town-shop-025/>，可用 `TOWN025_URL` 覆盖；`PLAYWRIGHT_CORE` 默认本机 `.roottools/playwright-core`。

## H5 实走结果（非仅测试数）
- 桌面 1280×720：19/19 项通过，`errors=0`；`desktop-result.json`。
  - HUD「店面」→「打烊后装修」→「店内」；真实网格覆盖 60×44（16px），行列刻度每 4 格显示（列/行 1 基）；面板显示列行、占格、旋转、货架容量/品类/换型费、扩建按钮。
  - 绿色勾选/红色斜纹叉：`deco_signboard` 放在 (5,37) 合法；点收银台区域预览变红，原因短句「压到固定设施」；拖拽结束后的非法预览从 preview 还原候选格（截图 `desktop-06-invalid-preview.png`）。
  - 旋转 4 次经 90/180/270 回到 0；撤销先取消预览，再回退最近一次草稿操作（revision 变化）。取消不扣费。
  - 选日用品货架，规格按钮显示 原40/小24元/大60元/专40元；换 `shop_shelf_daily → shelf_daily_small` 后确认前钱包仍 100000 分、容量仍 40；解锁 `north_bay` 后确认前也未扣费。
  - 确认：一把扣 3000（小架）+12000（北侧扩建）=15000 分；钱包 85000，日用品架真实容量 24；`unlockedRegions=["north_bay"]`；账本仅 1 条 `layout` 费用记录；再次确认不再扣费（无草稿）。
  - 手动保存→刷新→继续游戏：布局、钱包、容量、解锁区保持一致；暂停=false。之后重新进编辑、放暖灯、点取消：钱包/布局回滚。
  - 真实操作录像：本机 `grid-edit-desktop.webm`（已确认被 `.gitignore` 的视频规则忽略，不入库）。
- 触屏 844×390：同一真实操作流程 19/19 通过、`errors=0`；`mobile-result.json` 与 `mobile-*.png`。触屏用 `touchscreen.tap`，结果与桌面同格：放置 (5,37)、换小架、扩建、确认扣 15000、刷新恢复、取消回滚。触屏无穿透经营层（未出现误触收银/移动）；引擎日志里的 `Ignored attempt to cancel a touchstart` 为浏览器 cancelable 警告，不属页面错误。
- 老街店外 1280×720：9/9 通过、`errors=0`；`exterior-result.json`、`exterior-*.png`。实际按 E 从店到 `scene_old_street`，HUD「店面」进入老街编辑器：世界网格覆盖前坪 24×8 / origin(512,768)；立面槽 `ExteriorFacadeNext_signboard` 由暖色木招牌切到灯箱（草稿）；前坪最左空闲格放花盆（`ext_pot_flower_1`，(3,4)）；门净空处被拒并提示「挡住门前净空」；撤销清预览；确认时招牌与前坪一起提交且无费用；再按 E 回店，证明门口与主路仍可通行。

## 自动化
- `vitest --config vitest.config.ts`：125 文件 / 895 项全部通过（基线 123/878，新增 `GridSpace.test.ts` 5 项与 `ShopGridLayout025.test.ts` 12 项；旧测试按 v3/layout 迁移语义更新，未减少原覆盖）。其中 024 的工坊 56 项另有 `node --test tools/event-studio/tests/schema.test.js` 56/56。
- `tsc -p tsconfig.core.json --noEmit` 与 `tsc -p tsconfig.json --noEmit`：退出 0；`tests/unit/config/contentFiles.test.ts`（正式配置校验）3/3。
- 新逻辑覆盖：GridSpace 世界↔格/边界/旋转/交互点/半格墙/扩建区格；v3 快照 unlockedRegions 严格校验；v2 旧档迁移（免费获 north_bay、原文不变、幂等）；余额不足/取消/重复确认不扣费；换小架保留实例与库存、真实容量 24 且在存档/恢复后仍 24；库存>小架容量拒绝并保留草稿、下架后同草稿成功；专架品类不符拒绝、成功后转仓/自动补货受同一限制；玩家当前脚位重叠/不可达会报 `ACCESS_PLAYER_BLOCKED`。既有 024 布局默认（3 室内货架 + 6 facade + 3 前坪，12 实例）与默认 40 容量不变。
- 存档：全局仍 schemaVersion 6，layout 由 2 升 3（新增规范化 `unlockedRegions`）。valid v2 layout 读档时迁移为 v3 并免费授予 legacyGranted 的 `north_bay`；旧全局 v4/v5 迁移诊断 `LAYOUT_MIGRATED_DEFAULT_APPLIED` 仍保留，并追加 `LAYOUT_V2_TO_V3_MIGRATED`。默认新局仍 `unlockedRegions:[]`。经济依赖同一布局派生容量/品类（capacity 存在容器、老存档记录不需要新增字段）。

## 未验证 / 已知限制
- 未构建微信开发者工具/真机版本，未测真机性能、触摸延迟/手势冲突、真机竖屏；只验证 Chrome 桌面 1280×720 与 844×390 横屏。
- 只开放固定 16px 网格；`GridSpace` 支持参数化与 6×7 纯测试，未开放任意格距输入（旧常量/通道仍是 16px 语义，未做多格距可达性验证）。
- 网格预览没有做对角斜穿独立采样；沿用 4 邻域 16px 通道 BFS 与 64px 净空规则（保守可行）。员工没有物理寻路，本轮复用收银台 accessPoint/队列可达性作为员工收银/站位门禁，未新增员工行走。
- 未实现任意免费 2D 编辑器、自由造墙、全城网格/公共道路编辑、新 NPC 行为或新美术（变体复用基础货架贴图，按新 footprint 拉伸）。
- 本地视频 `docs/evidence/TASK-025/grid-edit-desktop.webm` 按任务要求仅留在本机，不随 Git 分发。截图与 JSON/脚本在提交中。


## 归档状态
实施后按官方 OpenSpec 流程验证并归档：主规格 [openspec/specs/shop-grid-layout/spec.md](../../openspec/specs/shop-grid-layout/spec.md)，归档副本 [2026-12-29-shop-grid-layout](../../openspec/changes/archive/2026-12-29-shop-grid-layout/proposal.md)。归档后 `openspec validate --all --strict` 通过。状态仍为 NEEDS_REVIEW（等待用户验收），未推 main。
