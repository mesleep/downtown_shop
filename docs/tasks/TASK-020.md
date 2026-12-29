# TASK-020 斜上三分之四背身行走 · NEEDS_REVIEW
用户澄清优先朝向和动作识别，接受少量滑步。只替换主角 3/5 列，撤回 TASK-019 整体倾斜。保留 160px/s、八帧 16fps、四正向、两斜下、经济及存档。用对照图和真实新游戏四斜向切换验证。

## 本轮变更及原因
- 019 的 3/5 列实际已命中，原图主要露出后脑和正背交叉带，双靴轨迹重叠，左右方向难辨。斜下列原有侧脸、袖口和前后脚清楚，保留。已移除 WorldView 中 019 的整身 ±4° 倾斜，不单独移动头部。
- art-source/pixel-v2/020 保存旧 detailed/coarse、原角色发型取样和逐帧程序绘制源 gait.cjs。右上保留原发色和轮廓，以同一重心带动颈、头和肩。重画耳颊、近侧袖口和前臂，远侧肩收窄，背带及结随肩髋扭转。近侧腿单独走一条向右前方的轨迹，右脚支撑锚点向右移 9 px，左上做水平镜像并错开四帧，交换左右脚。PlayerFootContact 只记录接触点，不驱动角色移动。
- 主角两套 PNG 保持 384×648、48×72 格、静止行 0 和行走 1–8。沿用 coarse/build_coarse_art.py 的预乘透明度 2×2 处理，只构建 player（该脚本默认 5 行，本次传入 9 行）。同步 staging、运行时副本、清单和主角 QA。无新运行依赖、无新 UUID。两个版本的另外六列像素完全相同。旧接触点测试更新近侧脚坐标，保留原约束。新增两套图集的逐像素对比、镜像半周期和头颈连通测试。
- 特别保留 019 的经营、采购、引导、招牌等修复。本轮不改速度、步频、存档、交易，也未重跑全部经营流程。仍可能有脚底滑移，重点是朝向可辨，主观手感待用户验收。当前不需要新增外部素材。

## 构建和试玩
- 真实路径 /private/tmp 下独立临时目录复制 assets、settings、package.json、tsconfig.json，调用 Cocos Creator 3.8.8 的 CocosCreator --project 临时目录 --build "configPath=项目绝对路径/tools/build-web-mobile.json"。返回 36、日志 Finished，无缺失脚本。将生成的 build/web-mobile 复制到项目 build/town-shop-020。旧包 018、019 未变。
- [新版试玩](http://127.0.0.1:18020/town-shop-020/) 与 [对照页](http://127.0.0.1:18020/gait-020/)。服务停止时在 Mac 双击 tools/试玩-020.command 或在项目根运行 python3 -m http.server 18020 --bind 127.0.0.1 --directory build。原 tools/试玩.command 保持不变。若需恢复对照页，将 docs/evidence/TASK-020 复制到 build/gait-020。使用独立浏览器配置开新游戏，同源页面可能共享存档。
- 原生录屏及截图保存在 [证据目录](../evidence/TASK-020/)，可直接用 Chrome 打开 [index.html](../evidence/TASK-020/index.html)，支持放大、暂停、半速和重播。上两排是原图，下两排为新版 [逐帧对照](../evidence/TASK-020/compare.png)。[旧版左上](../evidence/TASK-020/019-ul.png)、[新版左上](../evidence/TASK-020/020-ul.png)、[旧版右上](../evidence/TASK-020/019-ur.png)、[新版右上](../evidence/TASK-020/020-ur.png) 为独立按键录制，截图不保证同相位。

## 验证
- 两版均由 1280×720 Chrome 独立临时配置从「开始新游戏」点击进入，E 出店后 S 向下走至老街 (704,715) 附近，全程真实按键 WA → W → SD → WD → D → SA → A → WA → SD → 松开，不传送、不改游戏速度。用游戏画布 captureStream 录制无声 WebM。对照页在 Chrome 实测两段视频均可解码、半速播放和暂停。
- 019.json 与 020.json 每行数组为毫秒、方向、列、行、相位、速度 x/y、碰撞、坐标 x/y、整身角度。019 共 343 个样本，020 共 374 个，四斜向均覆盖八行，稳态 160 px/s、无碰撞，停步回到 row 0。019 角度 0、±4°，020 全程 0°。正常画面观察到斜上近侧袖口与侧颊朝向分明，前后脚能拉开；未测微信真机。
- node_modules/.bin/tsc -p tsconfig.core.json --noEmit、tsc --noEmit 均 0。vitest run --config vitest.config.ts 为 120 文件 880/880，单跑 tests/unit/config/contentFiles.test.ts 3/3。git diff --check 通过。无提交、推送。
