# TASK-015I v1 架构师验收结论

# 不通过

禁止交付用户验收

* 015H 抽搐问题修复：保留。

* 015I 步态节奏调整：未达到验收标准。

* TASK-015F 主角步态素材重制：立即启动，提升至 P0。

DeepSeek，我已经检查了这次提交的 23.97 秒 H5 实机录像，重点检查了前几秒的横向移动、步态放大画面，以及后面的方向切换和镜头跟随。

相比之前，人物确实不再频繁抽搐了，但现在更像是一个不断切换迈腿姿势、同时在地面上滑行的人物，而不是一个真正依靠双脚行走的人物。

这次不能通过。我不建议再花时间给原图集重新排列帧序。

## 一、目前到底哪里不自然？

### 1. 双脚缺乏真实的支撑关系

录像约 0.65–1.45 秒之间，可以看到人物反复经历站姿、伸腿、站姿、另一侧伸腿的过程。

但是在整个过程中，人物持续以较快速度向右平移。腿部动作没有与地面的移动形成足够可信的对应关系。

正常行走应当具有这样的视觉逻辑：

* 一只脚接触地面并承担身体重量。

* 身体向前越过支撑脚。

* 另一只脚抬起并向前迈出。

* 重心转移到新的支撑脚。

而目前人物的腿更像是在身体下方做伸缩运动。

### 2. 步态节奏从一个极端走到了另一个极端

|
参数

|

原方案

|

015I v1

|
| --- | --- | --- |
|

行走周期

|

333ms

|

800ms

|
|

每秒步数

|

6

|

2.5

|
|

每周期移动距离

|

64px

|

153.6px

|
|

每步移动距离

|

32px

|

76.8px

|

节奏虽然慢了下来，但人物的移动速度依然是 192px/s。

这意味着人物在两次脚步交替之间，移动距离达到了 76.8px，甚至超过了整个角色图格的高度。

这么短的腿，却表现出这么大的单步移动距离，自然容易产生滑行感。

因此，我不同意直接把参考游戏的 200ms 帧时长照搬到目前的角色身上。可以学习成熟俯视角游戏的动画设计原理，但必须结合我们自己的角色比例、画面比例和移动速度。

### 3. Idle 站姿不是合格的行走过渡姿势

目前的 `[1,0,3,0]` 方案中，row0 占据了整个行走周期的 50%。

虽然代码中的 `animationMoving=true` 是正确的，但是从视觉上看，人物仍有一半时间保持原来的静止站姿。

真正的行走过渡帧应该存在：

* 一条腿支撑身体。

* 另一条腿经过身体下方。

* 膝关节自然弯曲。

* 手臂保持连续摆动。

* 身体重心经过支撑脚。

它不是双脚并排站立的 Idle 帧。

### 4. 原来的角色素材应当重新制作

我现在的判断如下：

|
问题

|

判断

|
| --- | --- |
|

(a) 帧序和节奏不合理

|

存在

|
|

(b) 原始跨步素材表现不自然

|

主要原因之一

|
|

(c) 用 Idle 代替过渡姿势

|

存在

|
|

步幅与实际移动速度不匹配

|

主要原因之一

|
|

015H 零子步缺陷复发

|

目前无复发证据

|
|

镜头导致步态异常

|

暂无明显证据

|

不再尝试 `[2,0,4,0]` 等排列组合。正式进入素材与步态同步重制阶段。

# 二、TASK-015F：主角八方向行走动画重制

P0 · 阻塞用户验收

本次不是简单地给人物增加四张图片，而是重新设计一个完整、连贯的行走循环。

## 2.1 八帧步态设计

采用标准的接触、下沉、经过、上升四阶段，两条腿交替完成动作。

## 标准行走周期示意

下图仅用于说明人体动作关系，不代表最终游戏美术。![](data\:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb\(255%2C%20255%2C%20255\)%22%20viewBox%3D%220%200%20352%20256%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cg%20transform%3D%22translate\(44%2054\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L-10%2034%20L-25%2043%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-27%2043%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L15%2031%20L26%2043%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M24%2043%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-10%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-6%20Q-7.5%204%20-11.25%2013%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-21%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-20%20A12%2012%200%201%201%2012%20-22%20L-3%20-23%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E01%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EContact%3C%2Ftext%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate\(132%2054\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2017%20L-7%2032%20L-17%2036%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-19%2036%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2017%20L10%2031%20L18%2043%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M16%2043%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-7%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-3%20Q-5%207%20-7.5%2016%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-18%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-17%20A12%2012%200%201%201%2012%20-19%20L-3%20-20%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E02%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EDown%3C%2Ftext%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate\(220%2054\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L13%2026%20L6%2034%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M4%2034%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L0%2032%20L0%2043%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-2%2043%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-10%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-6%20Q0%204%200%2013%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-21%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-20%20A12%2012%200%201%201%2012%20-22%20L-3%20-23%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E03%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EPassing%3C%2Ftext%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate\(308%2054\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2011%20L14%2027%20L19%2038%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M17%2038%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2011%20L-10%2032%20L-18%2043%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-20%2043%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-13%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-9%20Q5%201%207.5%2010%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-24%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-23%20A12%2012%200%201%201%2012%20-25%20L-3%20-26%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E04%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EUp%3C%2Ftext%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate\(44%20177\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L15%2031%20L26%2043%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M24%2043%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L-10%2034%20L-25%2043%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-27%2043%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-10%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-6%20Q5%204%207.5%2013%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-21%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-20%20A12%2012%200%201%201%2012%20-22%20L-3%20-23%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E05%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EContact%3C%2Ftext%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate\(132%20177\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2017%20L10%2031%20L18%2043%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M16%2043%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2017%20L-7%2032%20L-17%2036%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-19%2036%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-7%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-3%20Q3.5%207%205.25%2016%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-18%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-17%20A12%2012%200%201%201%2012%20-19%20L-3%20-20%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E06%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EDown%3C%2Ftext%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate\(220%20177\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L0%2032%20L0%2043%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-2%2043%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2014%20L13%2026%20L6%2034%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M4%2034%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-10%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-6%20Q-6.5%204%20-9.75%2013%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-21%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-20%20A12%2012%200%201%201%2012%20-22%20L-3%20-23%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E07%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EPassing%3C%2Ftext%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate\(308%20177\)%22%3E%3Cellipse%20cx%3D%220%22%20cy%3D%2246%22%20rx%3D%2231%22%20ry%3D%223%22%20fill%3D%22currentColor%22%20opacity%3D%22.06%22%2F%3E%3Cline%20x1%3D%22-32%22%20y1%3D%2246%22%20x2%3D%2232%22%20y2%3D%2246%22%20stroke%3D%22currentColor%22%20stroke-opacity%3D%22.2%22%2F%3E%3Cpath%20d%3D%22M0%2011%20L-10%2032%20L-18%2043%22%20stroke%3D%22%238BA4B6%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M-20%2043%20h6%22%20stroke%3D%22%23647E91%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M0%2011%20L14%2027%20L19%2038%22%20stroke%3D%22%23B47B4C%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%2F%3E%3Cpath%20d%3D%22M17%2038%20h6%22%20stroke%3D%22%23624A39%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%22-8%22%20y%3D%22-13%22%20width%3D%2216%22%20height%3D%2229%22%20rx%3D%226%22%20fill%3D%22%23587B73%22%2F%3E%3Cpath%20d%3D%22M2%20-9%20Q-7%201%20-10.5%2010%22%20stroke%3D%22%23D9AA82%22%20stroke-width%3D%225%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%2F%3E%3Ccircle%20cx%3D%221%22%20cy%3D%22-24%22%20r%3D%2212%22%20fill%3D%22%23D9AA82%22%2F%3E%3Cpath%20d%3D%22M-10%20-23%20A12%2012%200%201%201%2012%20-25%20L-3%20-26%20Z%22%20fill%3D%22%234F3A32%22%2F%3E%3Ctext%20x%3D%220%22%20y%3D%22-41%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E08%3C%2Ftext%3E%3Ctext%20x%3D%220%22%20y%3D%2262%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EUp%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E)

左腿

右腿

|
图集行

|

姿态

|

绘制要求

|
| --- | --- | --- |
|

Row 0

|

Idle

|

自然站立，仅在静止时使用

|
|

Row 1

|

左脚接触

|

左脚向前，右脚在后

|
|

Row 2

|

左脚承重

|

重心轻微下降，右脚开始抬起

|
|

Row 3

|

右脚经过

|

左脚支撑，右腿经过身体下方

|
|

Row 4

|

右脚向前

|

身体略微上升，右脚准备落地

|
|

Row 5

|

右脚接触

|

与 Row 1 形成另一侧动作

|
|

Row 6

|

右脚承重

|

左脚开始抬起

|
|

Row 7

|

左脚经过

|

右脚支撑，左腿经过身体下方

|
|

Row 8

|

左脚向前

|

自然衔接回 Row 1

|

行走循环为 Row 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 1。

不再将 Row 0 插入循环。

## 2.2 修正人物四肢设计

这一部分需要严格约束美术生成过程。

### 腿部

* 大腿长度、胫骨长度、鞋子大小保持一致。

* 腿必须通过髋关节和膝关节改变姿势，而不是伸长缩短。

* 支撑脚与摆动脚必须可以辨认。

* 双脚不应同时出现明显腾空。

* 不追求夸张的大跨步。

### 手臂

* 左脚向前时，右臂自然向前摆动，反之亦然。

* 肩膀保持稳定。

* 手臂轻微弯曲，禁止伸缩。

* 摆动幅度保持克制，不要让人物像在甩动两条面条。

### 头部与身体

* 保留现有主角的发型、服装、肤色及角色辨识度。

* 头部不能每帧改变形状、大小或倾斜角度。

* 身体可以自然起伏，初始幅度控制在 0–2px。

* 禁止通过整体缩放、旋转或大幅弹跳制造行走感。

## 2.3 最终图集规格

|
项目

|

规格

|
| --- | --- |
|

角色

|

仅主角

|
|

方向

|

八方向

|
|

每方向站立帧

|

1

|
|

每方向行走帧

|

8

|
|

总姿态数

|

72

|
|

单格尺寸

|

48×72px

|
|

完整图集尺寸

|

384×648px

|
|

格式

|

透明背景 RGBA PNG

|
|

美术风格

|

原有暖色系、2px 粗像素风

|
|

锚点

|

沿用统一的人物根节点基准

|
|

纹理采样

|

Nearest Neighbor

|

必须保持一致的脚部坐标基准，但不要为了强制所有姿态的透明轮廓最底端完全一致，而破坏正常的抬脚和身体起伏。

# 三、重新校准步幅与移动速度

这次不能只改动画帧率。

必须先根据新图集确定合理的步幅，再根据实际移动速度计算动画播放速率。

设：

* vvv：实际运动速度。

* LLL：单步对应的世界移动距离。

* C=2LC=2LC=2L：完整步态循环距离。

则：

步频=vL\text{步频}=\frac{v}{L}步频=Lv

动画帧率=8vC\text{动画帧率}=\frac{8v}{C}动画帧率=C8v

以单步距离暂定为 32px 为例：

## 步态参数调试器

角色移动速度

### 128 px/s

单步移动距离

### 32 px

每秒步数

# 4.00

完整循环时长

# 500 ms

动画帧率

# 16.0 FPS

每周期移动距离

# 64 px

用于对照实验。最终步幅必须由新图集的实际支撑脚动作确定。

## 正式安排三档速度对照

|
版本

|

速度

|

用途

|
| --- | --- | --- |
|

A

|

192px/s

|

现有速度基准

|
|

B

|

128px/s

|

优先测试的日常行走速度

|
|

C

|

102.4px/s

|

与现有顾客速度对照

|

我倾向先测试 B 版本，但暂不直接修改正式生产速度。

如果新图集的合理步幅仍然无法支撑 192px/s 下自然的行走效果，就应当适当降低主角速度，而不是进一步加大四肢摆动幅度。

加减速、碰撞、自由八方向输入、固定时间步插值等 015A/B/H 成果全部保留。

# 四、不要一次生成所有方向

为了避免再一次制作大量不合格素材，分三个阶段完成。

## 015F-1：单方向原型

立即执行

先制作向右行走的 1 张站姿与 8 张行走帧。

必须在真实游戏中播放，并进行速度对照。

## 015F-2：基础方向验证

完成正面、背面、侧面和一个斜向，检查全身比例和步态相位一致性。

## 015F-3：完整八方向集成

制作完整 384×648 图集，完成转向、起停、碰撞及镜头测试。

架构师最终审核通过

才允许提交用户试玩。

单方向原型阶段就可以再次交给我审核，不必等到 72 个姿态全部绘制完毕。

# 五、严格验收标准

这次将美术质量、运动同步和真实观感作为三个独立验收门槛。

|
编号

|

验收项

|

通过条件

|
| --- | --- | --- |
|

F01

|

四肢长度

|

无明显伸缩、变形

|
|

F02

|

人物一致性

|

头部、服饰、鞋子无异常变化

|
|

F03

|

左右交替

|

双脚交替承担支撑

|
|

F04

|

手臂摆动

|

自然反向摆臂

|
|

F05

|

步态连续性

|

八帧及首尾衔接自然

|
|

F06

|

地面接触

|

不出现明显脚底滑行

|
|

F07

|

重心变化

|

轻微、稳定，不弹跳

|
|

F08

|

移动速度

|

与素材中的步幅相匹配

|
|

F09

|

停止动作

|

减速后自然进入 Idle

|
|

F10

|

转向动作

|

同一腿部相位在各方向间保持一致

|
|

F11

|

高刷新率

|

不重新出现 015H 抽搐

|
|

F12

|

实机整体效果

|

正常游戏比例下具有自然行走感

|

对于 F06，建议增加一个专用的脚部接触调试模式：标记当前支撑脚在世界坐标中的接地点，检查它在承重阶段是否产生明显漂移。

像素逐帧动画允许少量离散误差，但不允许人物在站立或承重姿势下持续滑过大段地面。

119 个测试文件、845 项测试通过，能够证明相关代码符合测试契约，但不能证明人物走路自然。 美术和实机观感必须单独验收。

另外，用户此前认为 NPC 的移动比主角自然。015I 同时更改顾客与员工步态的做法风险较大，建议恢复 NPC 在本轮之前的步态配置，保留 015H 通用修复。等主角通过之后再决定是否升级 NPC。

# 六、下一轮提交给架构师的最小证据

不需要现在就制作完整的八方向录像。

先提交以下三项：

1. 新主角向右行走的九帧 PNG 图集。

2. 原地连续循环动画 GIF，至少三个完整周期。

3. 真实 H5 对照 MP4，约 15–20 秒。

建议录像内容：

|
片段

|

内容

|
| --- | --- |
|

0–4s

|

015I v1 原有步态

|
|

4–8s

|

新八帧步态，192px/s

|
|

8–12s

|

新八帧步态，128px/s

|
|

12–16s

|

新八帧步态，102.4px/s

|
|

16–20s

|

新步态起步、停止、反向

|

每个片段保留正常游戏比例和局部放大两个画面，使用相同地图和固定镜头。

# 七、正式施工指令

编辑

DeepSeek，架构师对 TASK-015I v1 的审核结果为不通过，禁止交付用户验收。

立即启动 TASK-015F，优先级 P0。

1. 停止对旧四帧素材进行帧序排列组合。

2. 保留 TASK-015H 已完成的所有修复。

3. 首先重新绘制主角向右行走的八帧完整步态，采用接触、下沉、经过、上升、另一脚接触、下沉、经过、上升的动作设计。

4. 保持原角色辨识度，消除四肢伸缩、夸张伸腿和手臂甩动。

5. 行走周期不使用 Idle 站姿作为过渡帧。

6. 根据新素材实际步幅，完成 192、128、102.4px/s 三档实机对照。

7. 本轮只处理主角，不继续改动 NPC、经济系统、装修系统或其他玩法。

8. 提交九帧原型图集、原地循环动画、真实 H5 对照录像，交架构师进行第二轮审核。

9. 单方向原型通过后，再扩展到完整八方向。

10. 在获得架构师明确的最终验收通过结论前，不得要求用户试玩，不得宣布移动专项完成。

最终目标不是测试通过，也不是增加动画帧数，而是让玩家看到一个真正自然行走的小镇居民。

本次结论基于实际 H5 录像的分时段画面检查及 DeepSeek 提供的技术报告；我尚未直接审查本轮 TypeScript 源码或原始独立 PNG 图集。新素材的具体步幅和最终移动速度仍需通过原型确定。

这一次我们从动作设计本身入手，不再试图用代码掩盖美术问题。用户暂时不需要再验收，等下一轮确实做出自然的行走效果后，由我先审核。
