#!/usr/bin/env python3
"""TASK-015F-3 右上↗ v1 局部像素重绘 v1（交中间检查）：
- 保留 v1 头部（y<31）+ 角色比例/位置；身体以下用架构师参考（patch0=左脚前伸接触；patch1=右脚前伸接触；pair0=左摆）重绘：
  这样髋/膝/小腿/靴为参考图连续结构、手臂随参考摆动；v1 旧下半身不再残留。
- row1 左脚前伸接触（body=patch0，整体上移1px 使接触脚略高于承重）；row2 左脚承重（body=patch0 原位）。
- row3 右腿经过（v1 r5 低位过渡）；row4 右脚向前摆动（v1 r4 右脚抬高）；row5 右脚前伸接触（body=patch1，整体上移1px）；row6 右脚承重（body=patch1 原位）。
- row7 左腿经过（v1 r6 低位过渡）；row8 左摆向前（body=pair0）。
- 输出 9帧 detailed 源 + 中间检查图（row1/row5 并列、8帧循环GIF、左右脚身份标注、x5预览）。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); ATT=os.path.join(EVID,'attachments'); AS=os.path.join(ROOT,'art-source/pixel-v2/015f3')
V1=os.path.join(ATT,'015f3-up_right-9frame-detailed.png'); OUT=os.path.join(AS,'player-015f3-up-right-redraw-v1-9frame-detailed.png'); OUT_ATT=os.path.join(ATT,'015f3-upright-redraw-v1-9frame-detailed.png')
FT='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def cell(im,r): return np.array(im.crop((r*48,0,(r+1)*48,72))).copy()
def ref(n): return np.array(Image.open(f'/tmp/{n}-48x72.png').convert('RGBA')).copy()
def shift_whole(c,dy):
 out=np.zeros_like(c)
 for y in range(72):
  sy=y-dy
  if 0<=sy<72: out[y]=c[sy]
 return out
def hb(head,body,dy=0,ycut=31):
 b=shift_whole(body,dy) if dy else body; out=head.copy(); out[ycut:]=b[ycut:]; return out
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
 v=Image.open(V1).convert('RGBA'); vc=[cell(v,r) for r in range(9)]; p0=ref('patch0'); p1=ref('patch1'); q0=ref('pair0')
 out=[None]*9; out[0]=vc[0]; out[1]=hb(vc[4],p0,dy=-1); out[2]=hb(vc[4],p0); out[3]=vc[5]; out[4]=vc[4]; out[5]=hb(vc[4],p1,dy=-1); out[6]=hb(vc[4],p1); out[7]=vc[6]; out[8]=hb(vc[4],q0)
 return [clean(c) for c in out]
def label(d,xy,text,font,fill=(255,220,120),bg=(15,23,32)):
 tw=d.textlength(text,font=font); d.rectangle((xy[0]-3,xy[1]-2,xy[0]+tw+6,xy[1]+font.size+4),fill=bg); d.text(xy,text,font=font,fill=fill)
def main():
 rows=build(); ims=[Image.fromarray(c,'RGBA') for c in rows]; strip=Image.new('RGBA',(432,72),(0,0,0,0))
 for i,c in enumerate(ims): strip.alpha_composite(c,(i*48,0))
 strip.save(OUT); strip.save(OUT_ATT)
 Z=5; big=Image.new('RGBA',(432*Z,72*Z+32),(20,26,34,255)); big.alpha_composite(strip.resize((432*Z,72*Z),Image.Resampling.NEAREST),(0,32)); d=ImageDraw.Draw(big); f=ImageFont.truetype(FB,15)
 for i,l in enumerate(['0 idle','1 左接触','2 左承重','3 右经过','4 右向前','5 右接触','6 右承重','7 左经过','8 左向前']): d.text((i*48*Z+5,8),l,font=f,fill=(255,220,120))
 big.convert('RGB').save(os.path.join(ATT,'015f3-upright-redraw-v1-preview-x5.jpg'),quality=94)
 # row1 vs row5 side-by-side x10 with identity arrows
 Z=10; W=2*(48*Z)+90; H=72*Z+140; cmp=Image.new('RGB',(W,H),(15,23,32)); d=ImageDraw.Draw(cmp); tf=ImageFont.truetype(FT,24); sf=ImageFont.truetype(FB,17)
 for i,(r,ttl) in enumerate([(1,'row1 · 左脚前伸接触 / 右脚在后'),(5,'row5 · 右脚前伸接触 / 左脚在后')]):
  x0=30+i*(48*Z+40); y0=102; cellim=ims[r].resize((48*Z,72*Z),Image.Resampling.NEAREST); cmp.paste(cellim,(x0,y0),cellim); d.text((x0,y0-40),ttl,font=tf,fill=(255,220,120))
  # arrows to boots: row1 L(14,58) R(22,64); row5 L(23,64) R(31,58)
  marks=[('L',14,58,(96,235,150)),('R',22,64,(255,155,112))] if r==1 else [('L',23,64,(96,235,150)),('R',31,58,(255,155,112))]
  for side,px,py,col in marks:
   cx=x0+px*Z; cy=y0+py*Z; d.ellipse((cx-14,cy-14,cx+14,cy+14),outline=col,width=4); tx=cx-30 if side=='L' else cx+18; ty=cy-52; d.line((cx,cy-14,tx+8,ty+22),fill=col,width=3); label(d,(tx-4,ty),side+' 脚',sf,col); label(d,(tx+28,ty),'左脚' if side=='L' else '右脚',sf,col)
 d.text((30,12),'右上↗ 修正版 v1 · 接触帧左右脚身份标注（x10）',font=tf,fill=(245,247,250)); d.text((30,H-48),'左L=绿 · 右R=橙；row1 左脚抬起前伸/右脚在后低；row5 右脚前伸/左脚在后低（左右脚身份交换）。',font=sf,fill=(174,188,203)); d.text((30,H-24),'下半身来自架构师参考 patch0/patch1（保留髋-膝-小腿-靴连续结构与摆臂）；上身为 v1 头部；v1 旧下半身不残留。',font=sf,fill=(174,188,203))
 cmp.save(os.path.join(ATT,'015f3-upright-row1-row5-foot-identity.jpg'),quality=95)
 # loop GIF: rows1..8 at x4, 75ms, 3 cycles
 gif=[]
 for _ in range(3):
  for r in range(1,9):
   bg=Image.new('RGBA',(48,72),(20,26,34,255)); bg.alpha_composite(ims[r]); gif.append(bg.convert('RGB').resize((192,288),Image.Resampling.NEAREST))
 gif[0].save(os.path.join(ATT,'015f3-upright-redraw-v1-loop-x4.gif'),save_all=True,append_images=gif[1:],duration=75,loop=0,optimize=False)
 print('built redraw + intermediates')
if __name__=='__main__': main()
