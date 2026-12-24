# UI-FOLLOWUP-5（2026-12-25）店内模块化装修、可达性/动态导航、店内/店外装饰增益 — 证据与交付说明

## 1. 来源与范围
- **用户综合反馈**：继续推进商店模块化——店内可装修、顾客可达/路线随布局、装饰产生真实收益，店外吸引力/客流生效（上一轮 012A–D 只完成基础/外摆；011B/011C/011D/012E/011E 为预留 P1）。
- **规格**：[架构师 00:40 回复](../UI-FOLLOWUP-3-2026-12-25/architect-reply-0040.md)（011B/011C/011D/012E/011E 拆分）；[架构师 23:30 回复](../UI-FOLLOWUP-2-2026-12-24/architect-reply-2330.md)（StoreLayout/增益/导航方向）；外摆基础见 [012D](../UI-FOLLOWUP-3-2026-12-25/README.md)。
- **模型**：沿用 ChatGPT 网页 6.2 Sol 极高（确认截图 [UI-FOLLOWUP-3/architect-model-confirmation.png](../UI-FOLLOWUP-3-2026-12-25/architect-model-confirmation.png)）。本轮未再发起新的外网请求；按既定规格实现。未 push；等待用户验收。

## 2. 交付摘要
| 任务 | 实际内容 | 任务记录 |
|---|---|---|
| **011B 店内装修** | 统一编辑器增加「店内」tab（与「店面」共用草稿/确认/取消）：拖货架、旋转、6 装饰添加/拖动/旋转/删除/撤销；非法落点红框预览保留、确认阻止；撤销先取消红框不误删；确认原子提交→释放暂停→重建世界视图/区域/路线→提示“店内装修已保存。”→自动保存 SAVE_OK；取消回滚。干净底图+模块化精灵+动态名牌+无墙标签。 | [TASK-011B](../../tasks/TASK-011B.md) |
| **011C 可达性/动态导航** | 新 `StoreAccessibility`（16px 网格、32px 净空、64px 主通道、入口 4 个 staging 点 14px、队列/收银/库存/门净空/货架交互点；默认 ok=true）与 `DynamicCustomerRoute`（1396 点/2598 边，保留旧 canonical 边，旧存档 journey 可验证）；提交/读档派生有效 `scene_shop` region 与动态路线；`updateRoute` 重规划在途顾客并保留订单/队列；`ensurePlayerWalkable` 回退；修复恢复时预留订单误报 `orderNotQueued`。 | [TASK-011C](../../tasks/TASK-011C.md) |
| **011D 店内增益** | 暖灯→附近货架饮品售价+5%、花架→附近饮品/零食购买权重+10%、绿植→附近零食/饮品耐心+10%；同 catalog 去重/跨 catalog 叠加/封顶；有效价进入顾客报价、价格咨询、订单预留锁价、收银与 UI（定价/补货页）；草稿不参与经营。 | [TASK-011D](../../tasks/TASK-011D.md) |
| **012E 店外增益** | 12 个生效外摆/立面 effects（TUNING：长椅200、菜单牌400、饮料桶400 等）；默认 raw 1300（到店+13%）、全摆封顶 1500/500；`StoreLayoutDemandPolicy` 乘入生成概率/首购意愿并与天气季节事件基础层组合；天气/V02 既有回归基准同步；草稿不生效。 | [TASK-012E](../../tasks/TASK-012E.md) |
| **011E 室内美术** | `scene_shop_clean.png` 960×704 无货架干净底图 + 9 个 RGBA 模块（3 货架保留原画、6 装饰）；`art-source/interior-modular` 可复现管线 + QA **184/184** + 7 张预览；Creator 导入生成 10 个 .meta；默认画面与旧烘焙一致。 | [TASK-011E](../../tasks/TASK-011E.md) |

## 3. 关键实现位置
- domain：`domain/layout/{StoreLayoutEffects,StoreAccessibility,DynamicCustomerRoute}.ts`，`StoreLayoutTypes.ts`（新效果/问题码）、`DefaultStoreLayout.ts`（镜像）。
- application：`application/layout/{StoreEffectsService,StoreLayoutDemandPolicy,StoreRuntimeRegion,StoreLayoutRuntimeFactory,StoreLayoutService}.ts`、`ShopEconomyCustomerGateway.ts`、`CustomerShopOffers.ts`、`CustomerConsultationService.ts`、`GameSaveService.ts`、`WorldNavigation.ts`。
- customer：`CustomerSimulation.ts`（可选策略钩子）、`CustomerStoreSimulation.ts`（首购权重/耐心延长/`updateRoute`/恢复队列修复）。
- economy：`ShopEconomy.ts`/`ShopState.ts`（`reserveSaleOrder` 可选 `unitPriceCents` 优先锁有效价）。
- runtime/ui：`GameRuntime.ts`（attach/reconcile/工厂）、`GameBootstrap.ts`（提交后协调/视图重建/调试口径/编辑器门禁）、`ExteriorEditorView.ts`（双模式）、`ShopInteriorArtLayout.ts`、`TownPresentationView.ts`、`WorldView.ts`、`PixelArtLibrary.ts`、`ShopUiController.ts`、`ShopShelfDetailPanel.ts`、`CustomerPresentationRouteBuffer.ts`。
- 配置：`assets/resources/configs/default-store-layout.json`（室内/外部 effects；TUNING 调整 `ext_bench 200 / ext_menu_board 400 / ext_drink_barrel 400`）。
- 美术：`assets/resources/art/coarse/environment/scene_shop_clean.png`、`assets/resources/art/coarse/shop_modules/*.png`（+Creator .meta）、`art-source/interior-modular/`。
- 存档兼容：**仍 v5 / layout v2，无新增持久字段**；`effectivePrices/route/region/effects` 均由已提交布局派生；旧静态 journey 点 id 保留 canonical 边与货架 access id；旧 v5 档可读。

## 4. 自动化验证（本轮最终）
- `npx tsc -p tsconfig.core.json --noEmit` → **exit 0**。
- `npx vitest run` → **114 文件 / 809 项全部通过**（新增/更新：`StoreLayoutEffects` 26、`StoreAccessibility` 26、`DynamicCustomerRoute` 23、`StoreLayoutEffectsApplication` 5、`CustomerLayoutPolicyAndRoute` 4；更新 `StoreLayoutDefaults` 12、`WeatherSeasonCustomerDemandPolicy`、`WeatherEventLinkage`、`V02AlphaMultiDay`；旧 725 项语义保留或按新默认增益基准有注释更新）。
- `npm run validate:content` → **3/3 通过**（含文档哈希清单同步）。
- 美术：`art-source/interior-modular/build_interior_assets.py` → QA **184/184 allPassed=true**，19 个输出两次运行字节一致。
- 日志：`h5/test-011-modular.log`、`h5/modular-run.json`（结果）；`art-source/interior-modular/qa-report.json`、`manifest.json`。

## 5. H5 实机（Creator 3.8.8 Preview，`http://127.0.0.1:7456/`，默认 coarse，1280×720 设备视口 → canvas 1280×673）
- 脚本：`h5/test-011-modular.mjs`（复用 `h5/lib-town.mjs` + `/tmp/cdp-lib.mjs`）；**结果 `h5/modular-run.json`：passed=true、43/43 checks、h5Errors=[]、12 steps**；19 张截图 `h5/shots/`。
- 真实操作路径（鼠标点击/拖动/CDP 原语，无合成截图）：
  1. 标题→开始新游戏；用 `ShopUiController` 同一 UI 路径采购/补货瓶装水、辣条、中性笔、方便面（库存/资金真实变动 `00`）。
  2. HUD「店面」→统一编辑器 `EditorTabInterior`；点调色板+世界点放暖灯(39,23)、花架(34,23)、绿植(6,23)，面板实时三行增益；非法拖放植物到收银台 → 红框 `TownProp_deco_plant_preview` + `issues`；确认被阻止“无法确认：当前红框位置非法…”且 committed 不变；撤销取消红框并保留合法装饰；真实鼠标拖动零食货架 (248,440)→(248,360)（gridY 21、rect y336、交互点 y310）；确认提交（`03`–`07`）。
  3. 提交后 `effectivePrices` 水 150→**158**（暖灯+5%）、辣条 100；真实打开货架弹窗：补货页 `参考价 ¥1.50 · 装饰后 ¥1.58`，定价页 `当前售价 ¥1.50 · 装饰后 ¥1.58（+5%：暖灯） · 货架 4/40 · 可售 4`（`08`）；调试状态记录 `saveDiag.outcome=saved/SAVE_OK`。
  4. 刷新→继续：回到店内，6 个室内实例/零食货架新位置/有效价/装饰来源全部恢复，无墙标签（`09`）；`layout` 未丢。
  5. 真实 E 键回老街 → HUD「店面」→ 添加花箱(7,0)、菜单牌(15,0)、饮料桶(7,3)；草稿面板显示 `到店 +15% ← …菜单牌…`、`首购意愿 +5% ← 饮料桶、盆栽鲜花`，而 runtime 仍读 committed 1300/0；确认后 `exteriorEffects {1500, footfall 600, shopAttraction 1100, FPI 500}`（`10`–`12`）；刷新继续在老街，前坪三件与 1500/500 保持（`13`）。
  6. E 键回店；`session.advanceGameMinutes(12)` 调试推进时间 → 真实顾客 `customer_000001` walking_to_shelf；再次进店内编辑，拖日用品货架到 grid(30,27)（交互 y406）；提交后原顾客仍在且 journey 3→**9** 点重规划、动态路线/交互点同步；新顾客 `customer_000002` 到店；再推进 4 分钟：`customer_000001` → `walking_to_queue`、产生预留订单 `store_order_shop_main_customer_000001_1`，`customer_000002` browsing，`stats.arrivals=2/out_of_stock=0`（`14`–`17`）；最后再次移动后「取消」→ committed 不变、关闭解除暂停（`18`）。
  7. `h5Errors=[]`（`Log.entryAdded` error/warning 过滤后仅初始 WebGL sampler 提示不计为错误；脚本 `errs` 记录真实异常为空）；所有 43 项检查名称与结果见 `modular-run.json`。

## 6. 关键截图索引
- `01-new-game-default.png` 默认干净室内+三货架。
- `02-editor-exterior-default.png` 统一编辑器店面 tab（默认 13% 摘要）。
- `03-interior-draft-decorations-effects.png` 三装饰草稿+三行增益/可达性通过。
- `04-interior-invalid-red-preview.png` 压收银台红框预览+确认门禁。
- `05-interior-confirm-blocked.png` 确认被阻止提示。
- `06-interior-shelf-dragged-draft.png` 真实鼠标拖动货架草稿。
- `07-interior-committed.png` 提交后（已存提示/新位置/无残留旧货架/无墙标签）。
- `08-shelf-price-modal-decorated.png` 定价页装饰后 1.58。
- `09-reload-continue-layout-persisted.png` 刷新继续布局/价格恢复。
- `10a-street-before-exterior-edit.png`、`10-exterior-editor-default-effects.png`、`11-exterior-draft-capped-effects.png`、`12-exterior-committed.png`、`13-reload-exterior-persisted.png` 老街外摆 15%/5% 草稿→提交→刷新。
- `14`–`17` 顾客到店→移动货架→在途重规划→候队/预留订单；`18-cancel-rollback.png` 取消回滚。

## 7. 未做/限制（如实）
- H5 未做微信真机/触屏双指/超长会话性能；未做 1280×559 本轮编辑器重拍（012D 已证 559 布局；本轮面板同宽 372、室内换行摘要可控，但仍为 P1 补证项）。
- H5 顾客窗口 16 游戏分钟（12+4 调试推进）内 `served=0`：仅验证到店、选购路径重规划、候队与预留订单；结算/锁价/退款/价格咨询等由 Node 集成测试覆盖（`ShopEconomy.reserveSaleOrder` 传 `unitPriceCents=158` 两瓶=316、`beginServing/checkout` 316；`CustomerLayoutPolicyAndRoute` 覆盖首购权重/耐心/生成倍率/updateRoute→存档恢复）。H5 有效价与 UI 展示已验证。
- H5 可达性门禁：几何红框/重叠阻止、撤销、取消由真实点击覆盖；堵入口 staging/断通道/队列不足/库存不可达等 10 类 issue 由 26 项纯函数测试覆盖，未逐项在 H5 造景点击。
- 店内/店面编辑需在对应场景（店内/老街）操作；`TownPresentationView` 不跨场景同时渲染两者；H5 按真实动线切换场景完成。
- 货架移动后干净底图修补处有轻微木纹接缝（默认位置不可见）；无新 `?pixelStyle=detailed` 变体。
- 价格页拟设零售价/预计毛利按基础价，实际展示售价/收款按装饰后有效价；`ext_awning_*`/`ext_window_*`/`deco_signboard`/`deco_rug`/`deco_drink_display` 目前纯外观；天气×外摆 14 日平衡 A/B 未做。
- 文档：任务记录为 IMPLEMENTED_PENDING_REVIEW；未 push（环境无 GitHub 凭据）。本轮本地提交后的 hash 见最终交付报告。
