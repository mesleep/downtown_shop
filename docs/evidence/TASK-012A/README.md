# TASK-012A H5 实图（2026-12-20）

环境同 TASK-008D。所有 UI 入口经真实鼠标点击；中间采购/上架/改价通过 ShopUiController 操作；时间加速用统一 `advanceTo`。坏档测试前暂停 runtime 以避免关页自动保存覆写测试数据。

| 文件 | 内容 |
|---|---|
| 01-start-no-save.png | 无存档开始菜单：只有“开始新游戏”和说明。 |
| 02-new-game-shop.png | 新局 08:01、资金 ¥1000、库存 0；顶部“存档”入口。 |
| 03-save-menu.png | 游戏内“存档与菜单”：当前游戏日期/资金/库存 + 最近存档日期/现实保存时间；立即保存/返回游戏。 |
| 04-save-confirm-overwrite.png | 已有存档时点立即保存 → “确认覆盖存档”，提示旧有效档会保留为备份。 |
| 05-saved.png | 确认后显示“已保存：…”和新的最近存档；主档/备份时间轮换。 |
| 06-start-continue.png | 关闭重开后的开始菜单：“可继续上次经营 + 春季1日 + 现实保存时间 + 继续游戏/开始新游戏”。 |
| 07-continued.png | 点击继续后状态恢复：时间、资金 ¥857.50、库存157、¥1.80、区域/位置/朝向、咨询。 |
| 08-player-save-block.png | 玩家在收银台在岗时打开存档：明确提示先结束服务/离岗，且无“立即保存”按钮。 |
| 09-corrupt-main-fallback.png | 主档改坏后重开：中文错误 + SAVE_JSON_INVALID，提示读取上一份有效备份，按钮“读取备份继续”。 |
| 10-backup-restored.png | 点读取备份继续：恢复成功并显示“主存档损坏，已读取上一份有效备份并恢复。” |
| 11-incompatible-main.png | 主档 schemaVersion=999：提示“存档版本不兼容（UNSUPPORTED_SAVE_SCHEMA_VERSION）”。 |
| 12-confirm-new-game.png | 存在存档时开始新游戏：明确的二次确认，不立即删除旧档。 |
| 13-new-game-reset.png | 确认新游戏后：08:01、¥1000、库存 0、咨询 0、无旧状态；旧有效备份仍保留。 |

详见 [TASK-012A](../../tasks/TASK-012A.md)。
