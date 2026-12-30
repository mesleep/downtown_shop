## Why
DSH 版越界可误放、红框可被跳过。细网格和浮层使触屏选架困难，扩建未产生可走面积。
## What Changes
修复真实落点及候选状态，分组网格与可收起控件，锁区纳入碰撞和导航。
## Capabilities
### New Capabilities
无。
### Modified Capabilities
- `shop-grid-layout`: 校正外摆和触屏确认，北区扩建具有物理边界。
## Impact
仅独立 review 分支，兼容布局 v2/v3。旧服务不变。
