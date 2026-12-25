#!/usr/bin/env python3
"""TASK-015F-2 v2 背面↑局部重绘（在 v2-front 4dir 基础上）：保留解剖学左脚=屏幕左；按放宽 12px 轨迹：
左：row1 56.5→row2 59.5→row3 62.5→row4 65.5→row5 68.5(off)；右：row5 56.5→row6 59.5→row7 62.5→row8 65.5→row1 68.5(off)。
只移动相应支撑腿/靴局部区域；不整帧平移；目标±3–4px。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); ATT=os.path.join(EVID,'attachments'); AS=os.path.join(ROOT,'art-source/pixel-v2/015f2')
BASE=os.path.join(AS,'player-015f2-v2-front-4dir-384x648-detailed.png'); OUTB=os.path.join(AS,'player-015f2-v2-front-back-4dir-384x648-detailed.png'); F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'
def move(c,x0,x1,y0,y1,dx,dy=0):
 out=c.copy(); sub=c[y0:y1,x0:x1].copy(); out[y0:y1,x0:x1]=0; ys,xs=np.where(sub[:,:,3]>0)
 for y,x in zip(ys,xs):
  yy=y+y0+dy; xx=x+x0+dx
  if 0<=yy<72 and 0<=xx<48: out[yy,xx]=sub[y,x]
 return out
def make():
 im=Image.open(BASE).convert('RGBA'); cs=[np.array(im.crop((4*48,r*72,5*48,(r+1)*72))).copy() for r in range(9)]; n=[c.copy() for c in cs]; log={}
 # left (screen-left):
 n[1]=move(cs[1],0,21,58,70,3,-9); log['row1']='left support (screen-left) +3x,-9y → ~19.5,56.5; right trailing +2x'
 n[1]=move(n[1],21,48,63,72,2,0)
 n[2]=move(cs[2],0,21,57,70,4,-7); log['row2']='left support +4x,-7y → ~19.5,59.5'
 n[3]=move(cs[3],0,22,57,70,0,-5); log['row3']='left support -5y → ~19.5,62.5'
 n[4]=move(cs[4],0,22,57,70,3,-3); log['row4']='left support +3x,-3y → ~19.5,65.5'
 n[5]=move(cs[5],0,22,57,70,4,0); log['row5']='left off +4x → ~19.5,68.5; right contact leg up12'
 n[5]=move(n[5],22,48,56,70,2,-12)
 # right (screen-right):
 n[6]=move(cs[6],20,48,56,72,1,-10); log['row6']='right support +1x,-10y → ~28.5,59.5'
 n[7]=move(cs[7],14,48,57,72,5,-7); log['row7']='right support +5x,-7y → ~28.5,62.5'
 n[8]=move(cs[8],22,48,59,72,1,-4); log['row8']='right support +1x,-4y → ~28.5,65.5'
 # keep left swing feet rows6-8 as-is; log
 full=im.copy()
 for r in range(9): full.paste(Image.fromarray(n[r],'RGBA'),(4*48,r*72))
 full.save(OUTB); return full,log

def coarse_from_detail(img):
 a=np.array(img).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2)
 small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((192,324),Image.Resampling.BOX)
 sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0)
 sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8)
 return Image.fromarray(sm,'RGBA').resize((384,648),Image.Resampling.NEAREST)

def previews(full,coarse):
 sh=Image.new('RGBA',(432,72),(0,0,0,0))
 for r in range(9): sh.alpha_composite(full.crop((4*48,r*72,5*48,(r+1)*72)),(r*48,0))
 sh.save(os.path.join(ATT,'015f2-v2-back-9frame-detailed.png')); sh.resize((432*4,72*4),Image.Resampling.NEAREST).convert('RGB').save(os.path.join(ATT,'015f2-v2-back-preview-x4.jpg'),quality=94)
 target={1:{'L':(19.5,56.5),'R':(28.5,68.5)},2:{'L':(19.5,59.5)},3:{'L':(19.5,62.5)},4:{'L':(19.5,65.5)},5:{'L':(19.5,68.5),'R':(28.5,56.5)},6:{'R':(28.5,59.5)},7:{'R':(28.5,62.5)},8:{'R':(28.5,65.5)},0:{}}
 Z=8; out=Image.new('RGB',(9*(48*Z+8)+8,72*Z+42),(20,26,34)); dr=ImageDraw.Draw(out); ff=ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',16)
 for r in range(9):
  cell=coarse.crop((4*48,r*72,5*48,(r+1)*72)).resize((48*Z,72*Z),Image.Resampling.NEAREST); out.paste(cell,(8+r*(48*Z+8),30)); dr.text((8+r*(48*Z+8),6),f'v2 back row{r}',font=ff,fill=(255,220,120))
  for foot,(x,y) in target[r].items():
   px=8+r*(48*Z+8)+x*Z; py=30+y*Z; col=(120,240,160) if foot=='L' else (255,160,130); dr.ellipse((px-6,py-6,px+6,py+6),outline=col,width=2); dr.text((px+8,py-10),foot,font=ff,fill=col)
 out.save(os.path.join(ATT,'015f2-v2-back-contact-targets.jpg'),quality=94)
 gif=[]; gd=[]; bg=(20,26,34)
 for _ in range(3):
  for r in range(1,9):
   b=Image.new('RGBA',(48,72),bg); b.alpha_composite(coarse.crop((4*48,r*72,5*48,(r+1)*72))); gif.append(b.convert('RGB').resize((192,288),Image.Resampling.NEAREST)); gd.append(60)
 gif[0].save(os.path.join(ATT,'015f2-v2-back-walk-loop-x3-coarse.gif'),save_all=True,append_images=gif[1:],duration=gd,loop=0,optimize=False)
if __name__=='__main__':
 full,log=make(); coarse=coarse_from_detail(full); coarse.save(os.path.join(AS,'player-015f2-v2-front-back-4dir-384x648-coarse.png')); previews(full,coarse); json.dump(log,open(os.path.join(HERE,'015f2-v2-back-edit.json'),'w'),ensure_ascii=False,indent=1); print(json.dumps(log,ensure_ascii=False,indent=1))
