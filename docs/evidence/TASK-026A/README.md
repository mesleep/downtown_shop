# TASK-026A 独立等距空间原型 · 2026-12-30
文件：构建产物 build/iso-space-prototype/index.html（Git 忽略，从源可重建），Mac 或 Windows 浏览器直接打开，不需服务器或账号。原 Cocos 025 入口不变。不会读写正式存档、经营账本和 NPC。
- 9 项 Node 核心测试通过。命令：node --test tools/iso-space-prototype/core.test.cjs
- 浏览器真操作：1280×760 桌面、844×390 横屏触屏模拟各 15/15，共30项；包括实摆 1×1、拒门/红框撤销、旋转3×1→1×3、旧架拖放/触控移动到精确格并撤销、8×7→8×8、角色走入新增格、员工工作路线从真实脚位开始且实际走路、不穿家具、无 JS 异常。详细结果 browser-results.json。核心 test 中另覆盖越界、重叠、无服务通道、反投影等。
- Cocos 正式代码和数据未改，未验证正式 Cocos 资产、实际微信真机、正式经营/体力、长期经营平衡；此处不是正式画面，角色为原创几何示意，等待主观验收。
复现：Node24，node tools/iso-space-prototype/build.mjs；在已有 Playwright core/Chrome 的 Mac 运行 node tools/iso-space-prototype/browser-test.cjs，可用 PLAYWRIGHT_CORE/ISO_URL/ISO_EVIDENCE 覆盖路径。所有截图是真实浏览器画面，未提交任何视频。
