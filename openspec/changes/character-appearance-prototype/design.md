## Context
既有角色是原型生成像素图，体型、头身比例不完全统一；用户确认功能原型先、美术后。
## Decisions
共5类×3（15个稳定 ID），设头/身体尺寸及真实脚底锚点。高度与宽度明确表现单位，选择使用稳定NPC ID哈希和可选类别提示，不消耗经营 RNG、不改变行为。纯几何渲染可复用在真实Cocos与同目录预览，实际走动驱动方向/步态，正式图片模式保留，新增显式 ?appearance=prototype。员工的工序/箱子与029统一。详细模型与边界见 TASK-030-CHARACTER-APPEARANCE-PROTOTYPE.md。
