#!/usr/bin/env python3
"""TASK-015F-3 右上↗ 修正版 v2（中间审核后收尾）：
- 保留 v1 头(y<31)；row1/2=patch0身体；row5/6=**水平镜像patch0身体**（右前接触/承重 + 左臂前右臂后反向摆臂）；
- row3=v1 r5（左腿支撑/右腿经过）；row7=**pair1身体**（真正右腿支撑/左腿经过）；row8=pair0身体左摆，并将左腿下半(含靴)y>=57整体上提1px作轻微屈膝；
- row4=v1 r4（右向前）；row0=v1 idle。
输出 9帧 + 中间检查三项：row3/7支撑脚身份、row1/5摆臂、8帧循环GIF。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); ATT=os.path.join(EVID,'attachments'); AS=os.path.join(ROOT,'art-source/pixel-v2/015f3')
V1=os.path.join(ATT,'015f3-up_right-9frame-detailed.png'); OUT=os.path.join(AS,'player-015f3-up-right-redraw-v2-9frame-detailed.png'); OUT_ATT=os.path.join(ATT,'015f3-upright-redraw-v2-9frame-detailed.png')
FT='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def cell(im,r): return np.array(im.crop((r*48,0,(r+1)*48,72))).copy()
def ref(n): return np.array(Image.open(f'/tmp/{n}-48x72.png').convert('RGBA')).copy()
def shift_whole(c,dy):
 out=np.zeros_like(c)
 for y in range(72):
  sy=y-dy
  if 0<=sy<72: out[y]=c[sy]
 return out
def mirror(c): return c[:,::-1,:].copy()
def hb(head,body,dy=0,ycut=31):
 b=shift_whole(body,dy) if dy else body; out=head.copy(); out[ycut:]=b[ycut:]; return out
def lift_region(c,x0,x1,y0,dy=-1):
 out=c.copy(); sub=c[y0:72,x0:x1].copy(); out[y0:72,x0:x1]=0
 for y in range(y0,72):
  sy=y-dy
  if y0<=sy<72: out[y,x0:x1]=sub[sy-y0]
 return out
def clean(c,maxarea=8):
 out=c.copy(); m=out[:,:,3]>0; H,W=m.shape; seen=np.zeros_like(m,bool)
 for y in range(H):
  for x in range(W):
   if m[y,x] and not seen[y,x]:
    st=[(y,x)]; seen[y,x]=1; pts=[]
    while st:
     yy,xx=st.pop(); pts.append((yy,xx))
     for dy,dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
      ny,nx=yy+dy,xx+dx
      if 0<=ny<H and 0<=nx<W and m[ny,nx] and not seen[ny,nx]: seen[ny,nx]=1; st.append((ny,nx))
    if len(pts)<maxarea:
     for yy,xx in pts: out[yy,xx]=0
 return out
def build():
 v=Image.open(V1).convert('RGBA'); vc=[cell(v,r) for r in range(9)]; p0=ref('patch0'); q0=ref('pair0'); q1=ref('pair1')
 out=[None]*9; out[0]=vc[0]; out[1]=hb(vc[4],p0,dy=-1); out[2]=hb(vc[4],p0); out[3]=vc[5]; out[4]=vc[4]; out[5]=hb(vc[4],mirror(p0),dy=-1); out[6]=hb(vc[4],mirror(p0)); out[7]=hb(vc[4],q1); out[8]=lift_region(hb(vc[4],q0),20,36,57,-1)
 return [clean(c) for c in out]
def label(d,xy,text,font,fill=(255,220,120),bg=(15,23,32)):
 tw=d.textlength(text,font=font); d.rectangle((xy[0]-3,xy[1]-2,xy[0]+tw+6,xy[1]+font.size+5),fill=bg); d.text(xy,text,font=font,fill=fill)
def arrow(d,a,b,col,w=3): d.line((a[0],a[1],b[0],b[1]),fill=col,width=w); d.ellipse((b[0]-5,b[1]-5,b[0]+5,b[1]+5),fill=col)
def main():
 rows=build(); ims=[Image.fromarray(c,'RGBA') for c in rows]; strip=Image.new('RGBA',(432,72),(0,0,0,0))
 for i,c in enumerate(ims): strip.alpha_composite(c,(i*48,0))
 strip.save(OUT); strip.save(OUT_ATT)
 Z=5; big=Image.new('RGBA',(432*Z,72*Z+32),(20,26,34,255)); big.alpha_composite(strip.resize((432*Z,72*Z),Image.Resampling.NEAREST),(0,32)); d=ImageDraw.Draw(big); f=ImageFont.truetype(FB,15)
 for i,l in enumerate(['0 idle','1 左接触','2 左承重','3 右经过','4 右向前','5 右接触','6 右承重','7 左经过','8 左向前']): d.text((i*48*Z+5,8),l,font=f,fill=(255,220,120))
 big.convert('RGB').save(os.path.join(ATT,'015f3-upright-redraw-v2-preview-x5.jpg'),quality=94)
 # 1) row3 vs row7 support identity
 Z=10; W=2*(48*Z)+110; H=72*Z+150; cmp=Image.new('RGB',(W,H),(15,23,32)); d=ImageDraw.Draw(cmp); tf=ImageFont.truetype(FT,23); sf=ImageFont.truetype(FB,17)
 for i,(r,ttl,sup_side,sup_xy,sw_xy) in enumerate([(3,'row3 · 左脚支撑 / 右腿经过','L',(20,66),(29,55)),(7,'row7 · 右脚支撑 / 左腿经过','R',(16,66),(28,55))]):
  x0=30+i*(48*Z+50); y0=104; cellim=ims[r].resize((48*Z,72*Z),Image.Resampling.NEAREST); cmp.paste(cellim,(x0,y0),cellim); d.text((x0,y0-40),ttl,font=tf,fill=(255,220,120))
  # support arrow from hip-ish to boot; passing foot label dashed ring
  hipx=22 if sup_side=='L' else 27; hipy=50; col=(96,235,150) if sup_side=='L' else (255,155,112); arrow(d,(x0+hipx*Z,y0+hipy*Z),(x0+sup_xy[0]*Z,y0+sup_xy[1]*Z),col,4); d.ellipse((x0+sup_xy[0]*Z-14,y0+sup_xy[1]*Z-14,x0+sup_xy[0]*Z+14,y0+sup_xy[1]*Z+14),outline=col,width=4); label(d,(x0+sup_xy[0]*Z-30,y0+sup_xy[1]*Z+20),('左L支撑' if sup_side=='L' else '右R支撑'),sf,col)
  pcol=(255,155,112) if sup_side=='L' else (96,235,150); px,py=sw_xy; d.ellipse((x0+px*Z-12,y0+py*Z-12,x0+px*Z+12,y0+py*Z+12),outline=pcol,width=3); label(d,(x0+px*Z-8,y0+py*Z-42),('右R经过' if sup_side=='L' else '左L经过'),sf,pcol)
 d.text((30,12),'右上↗ 修正版 v2 · row3 vs row7 支撑脚身份对照（x10）',font=tf,fill=(245,247,250)); d.text((30,H-46),'row3：左腿(L,绿) 从髋至支撑靴连续；右腿(R,橙)经过（部分被身体/左腿遮挡）。',font=sf,fill=(174,188,203)); d.text((30,H-22),'row7：改为真正右腿(R,橙)支撑（pair1身体）；左腿(L,绿)抬起经过；与row3剪影/支撑脚均不同。',font=sf,fill=(174,188,203))
 cmp.save(os.path.join(ATT,'015f3-upright-v2-support-identity-row3-row7.jpg'),quality=95)
 # 2) row1 vs row5 arms
 W=2*(48*Z)+110; H=72*Z+150; arm=Image.new('RGB',(W,H),(15,23,32)); d=ImageDraw.Draw(arm)
 for i,(r,ttl) in enumerate([(1,'row1 · 左臂向后 / 右臂向前'),(5,'row5 · 左臂向前 / 右臂向后')]):
  x0=30+i*(48*Z+50); y0=104; cellim=ims[r].resize((48*Z,72*Z),Image.Resampling.NEAREST); arm.paste(cellim,(x0,y0),cellim); d.text((x0,y0-40),ttl,font=tf,fill=(255,220,120))
  if r==1: marks=[('L',13,42,'左臂·后/下',(96,235,150)),('R',31,38,'右臂·前/上',(255,155,112))]
  else: marks=[('L',16,38,'左臂·前/上',(96,235,150)),('R',32,42,'右臂·后/下',(255,155,112))]
  for side,px,py,lbl,col in marks:
   cx=x0+px*Z; cy=y0+py*Z; d.ellipse((cx-15,cy-15,cx+15,cy+15),outline=col,width=4); tx=cx-40 if side=='L' else cx+20; ty=cy-52; arrow(d,(cx,cy-15),(tx+15,ty+24),col,3); label(d,(tx-10,ty),lbl,sf,col)
 d.text((30,12),'右上↗ 修正版 v2 · row1 vs row5 摆臂对照（x10）',font=tf,fill=(245,247,250)); d.text((30,H-46),'row1/2：左臂后下、右臂前上（patch0）；row5/6：左臂前上、右臂后下（镜像patch0身体，未替换躯干）。',font=sf,fill=(174,188,203)); d.text((30,H-22),'row3/7：自然经过（随各自身体）；row8：pair0左摆、左腿下半上提1px轻微屈膝（与下一周期row1接触略有区别）。',font=sf,fill=(174,188,203))
 arm.save(os.path.join(ATT,'015f3-upright-v2-arms-row1-row5.jpg'),quality=95)
 # 3) loop GIF x4 63ms (~16fps) 3 cycles
 gif=[]
 for _ in range(3):
  for r in range(1,9):
   bg=Image.new('RGBA',(48,72),(20,26,34,255)); bg.alpha_composite(ims[r]); gif.append(bg.convert('RGB').resize((192,288),Image.Resampling.NEAREST))
 gif[0].save(os.path.join(ATT,'015f3-upright-redraw-v2-loop-x4.gif'),save_all=True,append_images=gif[1:],duration=63,loop=0,optimize=False)
 print('built redraw v2 + review assets')
if __name__=='__main__': main()
