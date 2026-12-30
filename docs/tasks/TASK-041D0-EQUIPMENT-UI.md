# TASK-041D0 · 独立扫码设备实际Cocos界面（实施前）
基线2e9af41，Creator真实meta复用87c417d。依据 TASK-041-INDEPENDENT-CHECKOUT-DEVICES-DESIGN / TASK-041D0-EQUIPMENT-CORE：v16真实核心已接，不修改core/config/价格、042原型或其它设备、酒吧、旧入口旧档。
- /town-shop-041d0/（明确 equipmentGrowth=1）叠完整manual→solo→scheduled→endurance→equipment-growth-v1，独立 EQUIPMENT_GROWTH_MAIN_KEY/BACKUP_KEY，v15–11原路径和档键原样；新游戏初120元。
- 收银现有面板增独立“设备采购”页（v16才有，四个不重叠tabs）；营业管理在店内也给此入口，先关闭原菜单释放自身pause，不调用enterCheckout，直接打开现非暂停checkout报表。报价只读真实 CheckoutDeviceService.quote，显示价格50、现钱包及买后余额、建议50周转金警示不是硬门槛、已安装/未安装、真实阻因；现金基础12分，扫码偏好未装现金fallback12、已装扫码6，现金顾客仍12，实际需人员收银，不等于自动。明确确认按钮仅真实quote eligible时调用purchase(stable unique one-slot ID)，重读失败不扣/成功实际钱包、标记、账本；若玩家已占台，在本页可主动“本单完成后安全离台”，走真实 requestCheckoutRelease，保持非暂停等安全边界，绝不取消原单或自动花钱。员工占台/外地/工作中真实拒绝并说明。
- 当前等级扩容按钮v16说明“扩大规模”，独立于设备，实际upgrade核心不赠扫码；老文本不动。每日经营报表加入实际设备资本支出与现金余额，净利不混入资本设备/商品成本。实际收银本单显示真实paymentMethod和锁时长，已安装后显示实际能力状态，不编造每单/累计节省。
- 真实已安装record驱动TownPresentationView签名与原收银柜台绘制：在同一prop表面增加可区分几何QR立式终端（非真实支付码），未安装不显示、不扩碰撞或第二服务位，不盖人，不新增素材。旧柜台保持原art，重载从实际安装读取。
- 验收真实Creator、full TS/core；独立18045实际桌面/横屏初120、远离/忙态设备报价拒绝，物理到合法柜台→真实安全离台→确认50扣一次、余额70、等级/仓架容量不变、设备实际可见、刷新及日报真实资本；再实际自然扫码/现金两类订单锁时长6/12（真实物资采购与步行/上架，允许真实采购服务fixture并清楚区别，若自然样本不足如实说明）。旧v15及各key不变，不push/清档、无录像提交。
