# TASK-039A0 收银安全交接核心（实施前）
基线 e3d9247；依据 OpenSpec 2.3/7。现 CheckoutService 在服务完当前交易后立即开始下一位；离岗只能显式取消订单。玩家关闭操作、员工换岗/休息需要可选择「本单完成后离开」，不可误取消。仅改收银核心和独立测试；玩家工作、员工调度、Runtime/Save/入口由根协调，旧模式不变。
- 构造第7参数 enableSafeRelease=false（独立于第6效率 resolver）。新模式 requestReleaseAfterCurrent(owner) 要求当前真实owner；无active立即释放，有active设置draining且重复同owner幂等；不取消、不改报价/时长/库存，错误owner无副作用。getReleaseState() 返回 unoccupied / occupied / draining；draining仍由同一真实owner持续计时，enterStation同owner保持原服务，tryStartNext双重禁止。完成时仍通过原 CheckoutOrder、账本、顾客释放；清台后不再接新单。仅完成同一分钟禁止另一owner开始，下一分钟可接；没有active时立即释放不设等待。显式 leaveStation 保留原中断、取消、消耗/损失语义，并清draining。
- v1 子快照加可选 releaseAfterCurrent:true（仅实际active且对应owner存在）、handoffAvailableAtMinute（仅drain完成当分钟确有真实完成订单，值=当前完成分钟+1，且未占用；下一分钟清除）；两者互斥。只有新 opt-in 接受它们、缺字段保持旧快照合法，不写false/空值。严格校验后整体采用，拒绝非法值/关系及旧模式新字段，不重新结算或推算工资。若统一时钟跨分钟直接推进，逻辑完成点早于当前则无需再挡，由现有逐分钟runtime保持一致。
- 测试真实两位客人、锁定倍率的当前交易在到点前不收入，draining完成仅一次账本，另一人下一分钟真实接手第二单；错误owner、空台即释、旧取消语义、恢复draining/交接边界、坏快照与旧模式拒绝均覆盖。不得以本单独核心完成称039玩家任务/强制休息已完成。

## 实际验证
核心类型检查通过；收银专项20/20（新增3项），全量146文件1004/1004。真实两单扫码：第一单锁定14500bps、5分钟，期间变倍率4500仍在原第517分钟结算300分一次，释放；517抢占拒绝，518玩家开始真实第二单6分钟，524累计两笔600分。活跃交接保存恢复、完成同分钟交接门禁保存恢复、非法owner及字段拒绝不改状态、显式取消无收入、旧模式关闭及旧快照兼容全部通过。仅独立核心；尚未连接新模式 Runtime/Save/玩家UI或员工排班，不声称039实际游戏入口完成。
