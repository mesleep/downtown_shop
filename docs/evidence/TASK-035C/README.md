# TASK-035C 独立正式环境模块验收
2026-12-30 16:16 CST · feature/task-035c-store-environment

- 新 StoreEnvironment 正式领域/应用、真实Cocos管理视图、世界渲染、现有音频适配。Core tsc exit0；全量 vitest 133文件、941/941项（935基线+6）；实际 Creator 3.8.8 Web Mobile build success；全 tsconfig 使用 --resolveJsonModule exit0（旧031工具JSON导入要求此参数）。
- 六个测试使用真实生产配置、StoreLayoutService/ShopEconomy；采购、上架、真实成交3笔及Lv2升级、锁定Lv3、稳定宿主旋转移动及已提交/草稿隔离；零占格、容量、实际runtime障碍和可达报告、库存/价格/钱包/账本严格不变；实际可供货报价增加权重及全预留不给增益；严格section结构与恢复；实际粗格墙宿主、重复槽位/入口阻挡；实际有效店内位置才观测舒适，已完成者离店才加分、失败不加、最高100。
- 音频清单中只有小镇商店主题原始项目合法原创素材 audio/bgm/bgm_town_shop_v1；四个额外曲目缺素材，明确不可播放且不贡献舒适。通过唯一现有BGM通道临时场景音量乘数，保持全局音量、静音、不持久化，不生成新音频。未实测新入口听感。
- 根接线：StoreEnvironmentService.createNew(layout,economy,effects) 或 restore(raw,layout,economy,effects)；StoreLayoutDemandPolicy 第三参 (containerId,itemId)=>env.additionalOfferAttractionBonusBps(containerId,itemId)，新模式才启用。保存 env.exportSnapshot；实际布局提交成功后 reconcileCommittedLayout。
- 顾客实际合法位置 sample observeComfortAt(position)，A持久记录整次来店的最大0..7；真实离场一次 applyExperienceScore(base,observed,completed)，不另记评分。
- StoreEnvironmentPanel(parent,viewport,env,onClose,onChanged)；调用者拥有眷态pause/input/close/destroy。StoreEnvironmentWorldView(worldView.root).sync(region,layout.getDefinition(),env.getView(),showCoverage) 在现有TownPresentationView生成实际TownProp_货架节点之后及更新布局/装修后调用，场景离开 destroy。syncStoreEnvironmentAudio(manager,env.getView(),playerPosition,true) 店内，店外(null,null,false)。
- 本分支不改正式GameBootstrap/GameRuntime/GameSave/CustomerStoreSimulation，隔离构建未暴露新按钮。正式入口、真实读档和新面板/音效的浏览器验收由根在A接好后执行；不可冒充已验收，未真机、未push、未改旧档。
