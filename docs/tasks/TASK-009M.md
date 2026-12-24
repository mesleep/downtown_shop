# TASK-009M 找回事件生成器（P0，架构师 23:30 任务）

- **来源/规格**：`docs/evidence/UI-FOLLOWUP-2-2026-12-24/architect-reply-2330.md`；用户 23:07“我的事件生成器呢？”。
- **现状**：独立 H5 工具 `tools/event-studio/` 已存在（TASK-009B；56/56 schema tests 通过）；已启动本地静态服务 `http://127.0.0.1:7459/`（HTTP200）；游戏内无入口。
- **要求（只解决“找不到”，不混入事件效果升级/装修）**：开发模式开始菜单增加“事件工坊”按钮；HUD“调试”菜单增加入口；点击打开 `http://127.0.0.1:7459/`；若浏览器拦截新窗口则显示可复制 URL；README 顶部加启动命令/入口；加一键脚本 `npm run event-studio`（启动 7459）；微信小游戏/非 H5 构建隐藏入口、不尝试 localhost。
- **状态**：IMPLEMENTED（2026-12-24 23:52–00:00；H5 23:58–00:00 实测通过）。
- **实现**：`presentation/tools/EventStudioEntry.ts`（H5+非微信+loopback 才可用；`?eventStudio=0/1`；打开计划）；`EventStudioFallbackView.ts`（拦截弹窗时显示可复制 URL + 复制地址/关闭）；`ClockDebugView.bindEventStudio`（调试面板内按钮）；`GameBootstrap` 开始菜单 `event-studio` 按钮 + 调试入口 + fallback/Esc；`tools/event-studio/serve.mjs` 零依赖静态服务器；`package.json` `event-studio` 脚本；README 顶部入口。
- **测试**：`tests/unit/tools/EventStudioEntry.test.ts` 5 项；`tests/unit/initialization.test.ts` scripts 白名单同步；Event Studio 56/56。
- **H5**：开始菜单“事件工坊”点击 `window.open` 收到 `http://127.0.0.1:7459/`；弹窗被拦截时 fallback 显示地址、复制成功、关闭；调试面板展开“事件工坊”可见并打开同 URL。截图 `after/009m-*.png`；服务 HTTP200/标题正确。
- **未做**：事件效果契约同步（TASK-010D，P1）。
