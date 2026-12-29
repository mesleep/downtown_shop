# TASK-022 · 斜上关键姿势
仅替换玩家第 3、5 列，按已批准的六姿势原图派生。保留 021 其余角色和规则。独立 18022，隔离档验证。

## NEEDS_REVIEW · 2026-12-29
- 试玩 http://127.0.0.1:18022/town-shop-022/ ，对照 http://127.0.0.1:18022/gait-022/ 。launchctl 用户会话服务 local.downtown.task022.preview，仅监听回环。退出登录后如不可用，双击 tools/试玩-022.command 并保持终端打开。旧 020/021 和 7459 未操作。新端口不共享旧存档。
- 原图 art-source/pixel-v2/022/小城有间店-斜向姿态参考.png，Library file_00000000e31491f8b939acaa390feb72，1536×1024。021.png 与 021-coarse.png 是改前两版图集。根目录运行 node art-source/pixel-v2/022/build.cjs（pngjs），查看 keys.png 与 poses.png，核准后复制 candidate.png 至 assets/resources/art/characters/player/sheet.png。用带项目美术依赖的 Python 运行 art-source/pixel-v2/022/coarse.py，仅更新 player 粗像素副本、清单及 QA。
- 6×6 采样排除米色背景并合并覆盖率，二值透明。两排分开取样，保留原头颈到围裙的连接及侧脸。原图两张步姿均为画面同侧鞋领先，按远近腿和对侧臂重新安排，沿脚底轨迹重绘膝踝与插入经过、下沉、提脚，右上换半周期。未改鼠标键盘、手柄、移动速度、其他方向、NPC、经营、存档。PlayerFootContact 仅同步主角两方向估计点，非驱动或实测脚底锁定。静止保留单帧，未加呼吸动画。
- Cocos Creator 3.8.8 将 assets、settings、package.json、tsconfig.json 复制到独立 /private/tmp/town022.* 项目，用仓库 tools/build-web-mobile.json 构建一次（退出 36，日志 web-mobile Finished）。复制 web-mobile 到 build/town-shop-022。对照页由 docs/evidence/TASK-022 的 HTML、PNG、WebM 复制到 build/gait-022。
- 从独立 Chrome 新档点击开始，键盘 E 出门，老街直向、两斜上、停车、再起步、转向。证据目录中用 node walk.cjs 021 或 022 复录（需 Playwright、Chrome，写同名文件，建议先复制脚本到空目录）。初次 021 遇墙保留在 corner，主对照改用无遮挡路线。022 左上 126、右上 123 个采样，各含 33 个站立采样，行走均见 1–8 帧，峰值 160px/s，阻挡 0，精灵角度 0。两版均有独立录像、原尺寸截图、时间序列，录制时钟不完全同步。核对页面两段视频就绪并播放，核对原尺寸、放大、粗像素和细节版。肩颈挺直，背带与脸侧同时可辨。经过帧靴子会短时叠合，斜上比正向稍修长，仍有滑步。自然程度待用户确认，未做微信真机或本轮触控验证。
- 两种图集逐格测试均只变动第 3/5 列（从 0 计），每列 9 个不同姿势。tsc -p tsconfig.core.json --noEmit、tsc --noEmit、contentFiles 3 项、vitest run --config vitest.config.ts 122 文件 874 项均通过。未提交或推送。
