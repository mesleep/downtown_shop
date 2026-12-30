# TASK-039A1 · 真零员工开局表现层（实施前）
基线 4dba339；衔接 TASK-039A1-SOLO-CORE、TASK-039B1-C1-INTEGRATION-DESIGN 与 OpenSpec 039。当前 v13 核心已实际可恢复零员工，旧 Cocos UI 仍向必定存在的 legacy primary 直接取值，导致空阵容异常、假员工绘制及错误提示。目标：完整保留 A0 v12、040 v11 与各自存档，新增 039a1 独立真实 v13 入口。
- H5 仅 /town-shop-039a1/（或明确 soloStart=1）打开 solo-start-v1，必叠 manual-work-v1。双 slot 分别 SOLO_START_MAIN_KEY/BACKUP_KEY，A0 和老入口路径/存档隔离。同一官方预览旧端口与个人存档不操作，独立18042。
- 审计全部 Bootstrap legacy getter：逐帧、初始化、布局状态、故事时钟、员工控制、额外演员等。旧主员工只读 nullable legacyEmployeeAutomation；solo 没有 legacy，因此将全部真实非离职 roster workers 走已存在额外演员映射及稳定ID，初始0，不生成替身、不显示假岗位/工资/故事。首员工招聘立刻由真实雇用生成演员；保存和恢复同样。旧模式路径保持。
- 空阵容简洁 HUD「当前0员工 · 招聘」进入现有员工管理；候选默认页、真实期望日薪/能力与两候选；只从合法 roster.hire 发起，原管理入口仍在，可实际选择。已招员工显示真实岗位，快捷选择只针对实际现职人。空薪资显示0，不写虚构费用。
- 统一 Runtime 实际 getOperatingMinute()/getEmployeeAutomations() 读故事候选，初始空则不执行剧情。v13 玩家咨询调用 answerPlayerConsultation(requestId)，严格真实位置/工作互斥；旧040/038原接口保持。沿用真实玩家采购/上架/收银，当前合法货架布局，不宣称已经做白地开店。无商品价格、核心、地图规则修改。
- 验收完整类型及核心回归；Creator 实构；18042 独立 Chrome 桌面、触控验证初始0员工、无隐藏 primary、真实玩家工作成交/可答疑、招聘第一候选或第二候选（独立档）、刷新仍只出现真实演员，v13 key与无旧 key。不能验证项如实注明。不提交录像，不push。回退独立分支，不动旧 preview/存档。

## 招聘说明修正（实测后、实施前）
独立真实桌面和横屏24/24均通过，首聘时真实Roster.hire自动选择当前合法可用岗位（本次先补货），候选说明原写「实际岗位需另分配」并不准确。仅soloStart v13将说明改为「招聘后会安排可用岗位，可在员工管理调整」；不提前承诺固定岗位，不改真实招聘规则、价格、旧v11/12文案。

## 真实验收结果
Creator Web Mobile实际构建完成7秒（CLI惯例退出36，构建文件及HTTP200验证），完整TS通过，weather+solo核心12/12通过。独立18042真实H5桌面24/24、844×390触控24/24，官方18037快速空档/自然咨询/首招10/10，均无page/network错误。详情与实际截图、读模型、脚本见 docs/evidence/TASK-039A1-solo-browser。真钱包¥971.80→974.80、仓36→24、真实 12件上架、零员工实际成交、安全离岗、v13保存恢复、两种首聘独立档、实景回答真实问题均已验证。仅实际合法采购服务fixture起始，未重做市场往返；真机摇杆未验。文案ec11b21独立TS通过，正式新文案待根复建核实。
