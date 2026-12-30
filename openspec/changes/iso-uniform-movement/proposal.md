## Why
用户实际试玩 027 后发现等距视角八向视觉速度不一致，期望保留连续摇杆手感。
## What Changes
- 等距房间将主角输入、加减速与步态置于统一视觉度量；真实碰撞仍在地面坐标。
- 保留八向键盘与连续摇杆，店外旧速度和存档不变。
## Capabilities
### New Capabilities
- `iso-uniform-movement`: 等距店内同屏速度及连续操控。
## Impact
纯运动适配、WorldNavigation、PlayerController、诊断、测试与证据；独立版本入口。
