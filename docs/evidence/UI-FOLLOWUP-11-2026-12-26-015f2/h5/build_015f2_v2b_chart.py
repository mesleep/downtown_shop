#!/usr/bin/env python3
"""015F-2 v2B：4方向接触表总览 + 2D漂移图表。"""
import json,os
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ATT=os.path.join(EVID,'attachments'); SHEET=os.path.abspath(os.path.join(HERE,'../../../../assets/resources/art/characters/player/sheet.png'))
FT='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def f(p,s): return ImageFont.truetype(p,s)
def contact_sheet():
 im=Image.open(SHEET).convert('RGBA'); cols=[('正面 ↓ v2',0),('背面 ↑ v2B',4),('右向 → v3（通过）',6),('右下 ↘ v2B',7)]; Z=5; CW,CH=48*Z,72*Z; W=4*CW+5*10; H=9*CH+58
 out=Image.new('RGBA',(W,H),(20,26,34,255)); d=ImageDraw.Draw(out)
 for ci,(lab,col) in enumerate(cols):
  x=10+ci*(CW+10); d.text((x+4,10),lab,font=f(FT,18),fill=(255,220,120))
  for r in range(9):
   cell=im.crop((col*48,r*72,(col+1)*48,(r+1)*72)).resize((CW,CH),Image.Resampling.NEAREST); out.alpha_composite(cell,(x,44+r*CH))
 out.convert('RGB').save(os.path.join(ATT,'015f2-v2b-4dir-contact-sheet-x5.jpg'),quality=93)
def chart():
 D=json.load(open(os.path.join(HERE,'015f2-review-v2b-2d-summary.json'),encoding='utf-8')); rows={t['direction']:t for t in D['takes']}
 W,H=1640,980; im=Image.new('RGB',(W,H),(15,23,32)); d=ImageDraw.Draw(im)
 d.text((44,30),'TASK-015F-2 · v2B 4方向 2D 接触漂移（H5 trace，64px/s，C=32px）',font=f(FT,32),fill=(245,247,250))
 d.text((44,76),'边界 = 姿态切换点首采样（每周期首帧）；全渲染 = 整个支撑阶段全部 trace 采样；沿 = 移动方向投影，垂直 = 垂直移动方向投影，2D = 最大点对距离（px）',font=f(FB,15),fill=(174,188,203))
 order=[('right','右向 → v3'),('down','正面 ↓ v2'),('up','背面 ↑ v2B'),('down_right','右下 ↘ v2B')]
 # table
 x0,y0=44,128; cw=[210,130,130,130,130,130,130,160]; heads=['方向','边界·沿','边界·垂直','边界·2D','全渲染·沿','全渲染·垂直','全渲染·2D','目标判定']
 for i,h in enumerate(heads): d.rectangle((x0+sum(cw[:i]),y0,x0+sum(cw[:i+1])-2,y0+36),fill=(32,48,64)); d.text((x0+sum(cw[:i])+8,y0+8),h,font=f(FT,15),fill=(246,205,122))
 for ri,(k,label) in enumerate(order):
  t=rows[k]; b=t['boundary']; ff=t['fullRender']; y=y0+40+ri*46
  vals=[round(max(b['left']['max'],b['right']['max']),2),round(max(b['perp']['left']['max'],b['perp']['right']['max']),2),round(max(b['full2d']['left']['max'],b['full2d']['right']['max']),2),round(max(ff['left']['max'],ff['right']['max']),2),round(max(ff['perp']['left']['max'],ff['perp']['right']['max']),2),round(max(ff['full2d']['left']['max'],ff['full2d']['right']['max']),2)]
  d.rectangle((x0,y,x0+sum(cw)-2,y+42),fill=(22,32,44) if ri%2==0 else (19,28,39)); d.text((x0+8,y+11),label,font=f(FT,17),fill=(245,247,250))
  for i,v in enumerate(vals):
   col=(120,235,160) if v<=6 else (255,160,130); d.text((x0+sum(cw[:i+1])+8,y+11),f'{v:.2f}',font=f(FB,17),fill=col)
  ok='通过(≤4/≤6)' if vals[2]<=4.0 and vals[5]<=6.0 else '复核'; d.text((x0+sum(cw[:7])+8,y+12),ok,font=f(FT,15),fill=(120,235,160) if ok.startswith('通过') else (255,160,130))
 # bar chart boundary + full
 d.text((44,350),'漂移 vs 阈值（px）',font=f(FT,20),fill=(246,205,122))
 bx,by=64,400; bw,bh=1360,300; d.rectangle((bx,by,bx+bw,by+bh),outline=(45,62,78)); maxv=7.0
 for value,lab in [(4.0,'边界阈值 4'),(6.0,'全渲染阈值 6')]:
  yy=by+bh-int(value/maxv*bh); d.line((bx,yy,bx+bw,yy),fill=(255,220,120),width=1)
  d.text((bx+bw-150,yy-18),lab,font=f(FB,13),fill=(255,220,120))
 group_w=bw/4.0
 for gi,(k,label) in enumerate(order):
  t=rows[k]; b=t['boundary']; ff=t['fullRender']; vals=[max(b['left']['max'],b['right']['max']),max(b['full2d']['left']['max'],b['full2d']['right']['max']),max(ff['left']['max'],ff['right']['max']),max(ff['full2d']['left']['max'],ff['full2d']['right']['max'])]
  for j,(v,col,lab) in enumerate(zip(vals,[(96,176,214),(96,176,214),(96,235,150),(96,235,150)],['边界·沿','边界·2D','全渲染·沿','全渲染·2D'])):
   hh=int(v/maxv*bh); x=int(bx+gi*group_w+30+j*60); d.rectangle((x,by+bh-hh,x+42,by+bh),fill=col); d.text((x-4,by+bh-hh-20),f'{v:.2f}',font=f(FB,12),fill=(245,247,250))
  d.text((int(bx+gi*group_w+20),by+bh+8),label,font=f(FT,17),fill=(245,247,250))
 # legend
 lx,ly=64,760
 for j,(col,lab) in enumerate([((96,176,214),'边界（切换点）· 蓝'),((96,235,150),'全渲染（支撑全程）· 绿'),((255,220,120),'阈值线')]):
  d.rectangle((lx+j*270,ly,lx+j*270+20,ly+20),fill=col); d.text((lx+j*270+28,ly),lab,font=f(FB,14),fill=(245,247,250))
 notes=['· 方向：右 v3（边界0.81 / 全渲染3.74）；正面 v2（2.31 / 5.22）；背面 v2B（2.00 / 5.19）；右下 v2B（2.01 / 5.20）；横向（垂直）最大0.71px。',
        '· 转向保相位 / 正常跟随镜头为混向片段，不计入单方向2D统计（控制逻辑见 015f2-review-v2b-summary.json：rows1..8、zeroIdle0、phase backjumps0）。',
        '· 背/右下接触锚点为脚掌沿支撑靴前缘→蹬离缘的滚动点（均落在靴像素上；遮挡/边缘标注 estimated），与放宽12px目标偏离≤2px。',
        '· 取样：H5 60fps（59.28–60.00）；trace≈80Hz；边界每周期首采样；完整渲染含帧内root位移与采样抖动。']
 for i,n in enumerate(notes): d.text((64,820+i*32),n,font=f(FB,14),fill=(174,188,203))
 im.save(os.path.join(ATT,'015f2-v2b-2d-drift-chart.jpg'),quality=94)
if __name__=='__main__':
 contact_sheet(); chart(); print('charts ok')
