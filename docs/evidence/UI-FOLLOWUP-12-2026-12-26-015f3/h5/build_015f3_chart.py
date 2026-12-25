#!/usr/bin/env python3
"""TASK-015F-3 v1：八方向 2D 接触漂移总表/图表 + 右上/左上下一步锚点叠加图。"""
import json,os,math
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ATT=os.path.join(EVID,'attachments'); SHEET=os.path.abspath(os.path.join(HERE,'../../../../assets/resources/art/characters/player/sheet.png'))
FT='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def f(p,s): return ImageFont.truetype(p,s)
def chart():
 D=json.load(open(os.path.join(HERE,'015f3-8dir-final-2d-summary.json'),encoding='utf-8')); rows={t['direction']:t for t in D['takes']}
 order=[('right','右 → v3 冻结'),('down_right','右下 ↘ v2B 冻结'),('down','正面 ↓ v2 冻结'),('down_left','左下 ↙ 右下镜像'),('left','左 ← 右向镜像'),('up_left','左上 ↖ 右上v2镜像'),('up','背面 ↑ v2B 冻结'),('up_right','右上 ↗ redraw-v2')]
 W,H=1760,1160; im=Image.new('RGB',(W,H),(15,23,32)); d=ImageDraw.Draw(im)
 d.text((44,28),'TASK-015F-3 · 八方向 2D 接触漂移（最终 H5 trace，64px/s，C=32px，16fps 逻辑）',font=f(FT,32),fill=(245,247,250))
 d.text((44,74),'边界 = 姿态切换点首采样（每周期首帧）；全渲染 = 整个支撑阶段全部 trace 采样；沿 = 移动方向投影，垂直 = 垂直移动方向投影，2D = 最大点对距离（px）',font=f(FB,15),fill=(174,188,203))
 x0,y0=44,122; cw=[250,116,116,116,126,126,126,150]; heads=['方向','边界·沿','边界·垂直','边界·2D','全渲染·沿','全渲染·垂直','全渲染·2D','判定']
 for i,h in enumerate(heads): d.rectangle((x0+sum(cw[:i]),y0,x0+sum(cw[:i+1])-2,y0+36),fill=(32,48,64)); d.text((x0+sum(cw[:i])+7,y0+8),h,font=f(FT,14),fill=(246,205,122))
 allv=[]
 for ri,(k,label) in enumerate(order):
  t=rows[k]; b=t['boundary']; ff=t['fullRender']; y=y0+40+ri*42
  vals=[max(b['left']['max'],b['right']['max']),max(b['perp']['left']['max'],b['perp']['right']['max']),max(b['full2d']['left']['max'],b['full2d']['right']['max']),max(ff['left']['max'],ff['right']['max']),max(ff['perp']['left']['max'],ff['perp']['right']['max']),max(ff['full2d']['left']['max'],ff['full2d']['right']['max'])]
  allv.append(vals)
  ok=vals[0]<=4.0 and vals[1]<=4.0 and vals[2]<=6.0 and vals[3]<=6.0 and vals[4]<=4.0 and vals[5]<=6.0
  d.rectangle((x0,y,x0+sum(cw)-2,y+38),fill=(22,32,44) if ri%2==0 else (19,28,39)); d.text((x0+8,y+9),label,font=f(FT,16),fill=(245,247,250))
  for i,v in enumerate(vals): d.text((x0+sum(cw[:i+1])+7,y+9),f'{v:.2f}',font=f(FB,16),fill=(120,235,160) if (v<= (6 if i>=3 else 4) or (i in (2,5) and v<=6)) else (255,160,130))
  d.text((x0+sum(cw[:7])+8,y+10),'通过' if ok else '复核',font=f(FT,15),fill=(120,235,160) if ok else (255,160,130))
 # bar chart: boundary along / fullRender along / fullRender 2D
 d.text((44,510),'各方向漂移 vs 阈值（px）',font=f(FT,20),fill=(246,205,122))
 bx,by,bw,bh=64,570,1620,330; d.rectangle((bx,by,bx+bw,by+bh),outline=(45,62,78)); maxv=7.0
 for value,lab in [(4.0,'边界阈值 4'),(6.0,'全渲染阈值 6')]:
  yy=by+bh-int(value/maxv*bh); d.line((bx,yy,bx+bw,yy),fill=(255,220,120),width=1); d.text((bx+bw-150,yy-18),lab,font=f(FB,13),fill=(255,220,120))
 gw=bw/8.0
 for gi,(k,label) in enumerate(order):
  t=rows[k]; b=t['boundary']; ff=t['fullRender']; vals=[max(b['left']['max'],b['right']['max']),max(ff['left']['max'],ff['right']['max']),max(ff['full2d']['left']['max'],ff['full2d']['right']['max'])]
  for j,(v,col) in enumerate(zip(vals,[(96,176,214),(96,235,150),(246,205,122)])):
   hh=int(v/maxv*bh); x=int(bx+gi*gw+24+j*52); d.rectangle((x,by+bh-hh,x+38,by+bh),fill=col); d.text((x-4,by+bh-hh-20),f'{v:.2f}',font=f(FB,11),fill=(245,247,250))
  d.text((int(bx+gi*gw+16),by+bh+8),label.split(' ')[0],font=f(FT,16),fill=(245,247,250))
 for j,(col,lab) in enumerate([((96,176,214),'边界·沿（切换点）'),((96,235,150),'全渲染·沿（支撑全程）'),((246,205,122),'全渲染·2D 最大点对')]):
  lx=64+j*330; ly=940; d.rectangle((lx,ly,lx+20,ly+20),fill=col); d.text((lx+28,ly),lab,font=f(FB,14),fill=(245,247,250))
 notes=['· 全位最大：边界 沿3.95 / 垂直3.54 / 2D3.95；全渲染 沿5.21 / 垂直3.54 / 2D5.25 → 全部达“边界≤4、全渲染≤6”。',
        '· 右上/左上为最终真实美术：up-right-redraw-v2 美术 03:38 通过；左上=右上水平镜像+偏移4行+换脚；两者接触表由同一规则派生。',
        '· 上肢/下肢锚点：row1/5 前靴上缘（y52–57）→落低→后拖；不使用 bbox 底边 y68 当作前脚 Y；wall/转向等混向片段不计入单方向2D。',
        '· 唯一估计点：up_right row5 左（离地过渡，地面投影 9,68）；up_left 对应 row1 右（38,68）；idle 双脚估计；其余接触锚点均由 art 测试核对 alpha=255。',
        '· 取样：H5 60fps（本组各 take 58.9–59.9fps，无掉帧）；trace≈65–80Hz；完整渲染含帧内 root 位移与采样抖动。']
 for i,n in enumerate(notes): d.text((64,1000+i*28),n,font=f(FB,13),fill=(174,188,203))
 im.save(os.path.join(ATT,'015f3-v1-8dir-2d-drift-chart.jpg'),quality=94)

def overlay():
 im=Image.open(SHEET).convert('RGBA'); M=json.load(open(os.path.join(HERE,'015f3-8dir-final-manifest.json'),encoding='utf-8')); T={t['id']:t for t in M['takes']}
 cols=[('up_left',3,'06-up_left','左上 ↖（右上v2镜像+偏移4行）'),('up_right',5,'08-up_right','右上 ↗（up-right-redraw-v2）')]
 Z=6; CW,CH=48*Z,72*Z; W=2*(CW+50)+120; H=8*CH+200; out=Image.new('RGB',(W,H),(15,23,32)); d=ImageDraw.Draw(out)
 d.text((40,20),'TASK-015F-3 · 左上/右上 2D 接触锚点（trace；绿L/橙R；实心=可见，空心=估计）',font=f(FT,22),fill=(245,247,250))
 for ci,(name,col,tid,title) in enumerate(cols):
  x0=60+ci*(CW+90); d.text((x0,68),title,font=f(FT,18),fill=(255,220,120))
  tr=[s for s in T[tid]['trace'] if s['animationMoving'] and s.get('animationColumn')==col]
  byrow={}
  for s in tr: byrow.setdefault(s['animationRow'],s)
  for r in range(1,9):
   y0=104+(r-1)*CH; cell=im.crop((col*48,r*72,(col+1)*48,(r+1)*72)).resize((CW,CH),Image.Resampling.NEAREST); out.paste(cell,(x0,y0),cell)
   d.rectangle((x0-2,y0-2,x0+CW+1,y0+CH+1),outline=(45,62,78)); d.text((x0-36,y0+6),f'r{r}',font=f(FT,16),fill=(255,220,120))
   s=byrow.get(r); fc=s.get('footContact') if s else None
   if not fc: continue
   for side,lk,ek,colr in [('L','leftContact','leftEstimated',(96,235,150)),('R','rightContact','rightEstimated',(255,155,112))]:
    pt=fc.get(lk)
    if not pt: continue
    px=x0+int(round((pt['x']+0.5)*Z)); py=y0+int(round((pt['y']+0.5)*Z)); est=bool(fc.get(ek)); rr=12
    if est: d.ellipse((px-rr-1,py-rr-1,px+rr+1,py+rr+1),outline=colr,width=3)
    else: d.ellipse((px-rr,py-rr,px+rr,py+rr),fill=colr,outline=(18,26,34),width=2)
    lab=f"{side} {pt['x']:g},{pt['y']:g}"+(' est' if est else ''); lf=f(FB,12); tw=d.textlength(lab,font=lf); tx=px+16 if side=='R' else px-16-tw-8; ty=py-9
    d.rectangle((tx-2,ty-1,tx+tw+3,ty+17),fill=(12,21,31)); d.text((tx,ty),lab,font=lf,fill=colr)
  d.text((x0,104+8*CH+10),'支撑：左 row1..5；右 row5..8 + 下一周期 row1',font=f(FB,14),fill=(174,188,203))
 d.text((40,H-38),'锚点读取自最终 H5 trace（footContact + estimated）；可见锚点与 art 测试 alpha=255 一致；up_right/up_left 各仅 1 个 off 过渡估计点。',font=f(FB,13),fill=(174,188,203))
 out.save(os.path.join(ATT,'015f3-v1-updiag-anchor-overlay.jpg'),quality=94)
if __name__=='__main__': chart(); overlay(); print('charts + overlay ok')
