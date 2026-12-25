#!/usr/bin/env python3
"""TASK-015F-2 v2 正面↓局部重绘：按架构师放宽的 12px 支撑轨迹（接触68.5→65.5→62.5→59.5→56.5）
只移动支撑腿/靴的局部区域（不做整帧平移）；目标 ±3–4px；同时修 Row3 经过摆腿。
输入 v1 4dir detailed；输出 front v2 4dir detailed/coarse + 预览 + 目标标记对照。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); ATT=os.path.join(EVID,'attachments'); AS=os.path.join(ROOT,'art-source/pixel-v2/015f2')
BASE=os.path.join(AS,'player-015f2-4dir-384x648-detailed.png'); F_TITLE='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def cells():
 im=Image.open(BASE).convert('RGBA'); return [np.array(im.crop((0,r*72,48,(r+1)*72))).copy() for r in range(9)],im
def move(c,x0,x1,y0,y1,dx,dy=0):
 out=c.copy(); sub=c[y0:y1,x0:x1].copy(); out[y0:y1,x0:x1]=0
 ys,xs=np.where(sub[:,:,3]>0)
 for y,x in zip(ys,xs):
  yy=y+y0+dy; xx=x+x0+dx
  if 0<=yy<72 and 0<=xx<48: out[yy,xx]=sub[y,x]
 return out
def shift_all(c,dx,dy):
 out=np.zeros_like(c)
 ys,xs=np.where(c[:,:,3]>0)
 for y,x in zip(ys,xs):
  yy=y+dy; xx=x+dx
  if 0<=yy<72 and 0<=xx<48: out[yy,xx]=c[y,x]
 return out
def paste(c,src,x0,x1,y0,y1,dx,dy=0):
 out=c.copy(); sub=src[y0:y1,x0:x1]; ys,xs=np.where(sub[:,:,3]>0)
 for y,x in zip(ys,xs):
  yy=y+y0+dy; xx=x+x0+dx
  if 0<=yy<72 and 0<=xx<48: out[yy,xx]=sub[y,x]
 return out
def make():
 cs,_=cells(); n=[c.copy() for c in cs]; log={}
 # row1: 后脚(屏幕左,右)蹬离脚抬起接近目标离地(19.5,56.5)；前脚接触保持。只动屏幕左腿/靴
 n[1]=move(cs[1],0,22,58,70,3,-10); n[1]=move(n[1],22,48,58,72,2,0); log['row1']='trail leg/boot screen-left: +3x,-10y → off ~19.5,56.5; left contact leg/boot +2x → ~28.5,68.5'
 # row2: 左支撑(屏幕右)靴+下腿: 目标(28.5,65.5)，上3 右1
 n[2]=move(cs[2],21,48,57,72,3,-4); log['row2']='left support leg/boot (screen-right): +3x,-4y → sole ~28.5,64.5'
 # row3: 经过：整体下肢(两腿)向上5、右2（支撑脚目标28.5,62.5；摆动脚同时抬高，读作经过）
 n[3]=move(cs[3],13,48,57,72,2,-7); log['row3']='both lower legs/boots +2x,-7y → support ~28.5,61.5; swing foot raised (passing)'
 # row4: 支撑左脚(屏幕右)高且被遮挡 → 不改（估计点）；右摆脚已前伸；只轻微将前摆靴下移1? keep
 log['row4']='unchanged; left support estimated occluded at ~28.5,59.5; right swing forward boot kept'
 # row5: 右接触(屏幕左)靴：目标(19.5,68.5)，右2
 n[5]=move(cs[5],0,22,60,72,2,0); log['row5']='right contact leg/boot (screen-left): +2x → ~19.5,68.5'
 # row6: 右承重(屏幕左)靴：目标(19.5,65.5)，上3
 n[6]=move(cs[6],0,26,59,72,0,-4); log['row6']='right support leg/boot (screen-left): -4y → ~19.5,64.5'
 # row7: 右上升(屏幕左)靴：目标(19.5,62.5)，上6 左2；同时把屏幕右摆动脚(左)保留可见? keep
 n[7]=move(cs[7],0,28,57,72,-2,-7); n[7][57:63,26:]=0; log['row7']='right support leg/boot (screen-left): -2x,-7y → ~19.5,61.5; clean detached x>=26,y57-62 slivers'
 # row8: 右支撑(屏幕左高靴)目标(19.5,59.5)：原约(18,60)，上1右1；左摆脚(屏幕右)保留前伸
 n[8]=move(cs[8],0,25,57,72,3,-6); log['row8']='right support boot (screen-left, occluded-ish high): +3x,-6y → ~19.5,57.5; left swing foot forward kept'
 # 其它方向列不动（取原4dir的north/SE）
 im=Image.open(BASE).convert('RGBA'); full=im.copy()
 for r in range(9): full.paste(Image.fromarray(n[r],'RGBA'),(0,r*72))
 full.save(os.path.join(AS,'player-015f2-v2-front-4dir-384x648-detailed.png'))
 return full,n,log

def coarse_from_detail(img):
 a=np.array(img).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2)
 small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((192,324),Image.Resampling.BOX)
 sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0)
 sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8)
 return Image.fromarray(sm,'RGBA').resize((384,648),Image.Resampling.NEAREST)

def previews(full,coarse):
 # south 9 frames x4
 sh=Image.new('RGBA',(432,72),(0,0,0,0))
 for r in range(9): sh.alpha_composite(full.crop((0,r*72,48,(r+1)*72)),(r*48,0))
 sh.save(os.path.join(ATT,'015f2-v2-front-9frame-detailed.png')); sh.resize((432*4,72*4),Image.Resampling.NEAREST).convert('RGB').save(os.path.join(ATT,'015f2-v2-front-preview-x4.jpg'),quality=94)
 # target overlay: coarse south row, draw target markers for support feet relaxed trajectory
 target={1:{'L':(28.5,68.5)},2:{'L':(28.5,65.0)},3:{'L':(28.5,61.5)},4:{'L':(28.5,58.0)},5:{'L':(28.5,54.5),'R':(19.5,68.5)},6:{'R':(19.5,65.0)},7:{'R':(19.5,61.5)},8:{'R':(19.5,58.0)},0:{}}
 Z=8; out=Image.new('RGB',(9*(48*Z+8)+8,72*Z+42),(20,26,34)); dr=ImageDraw.Draw(out); ff=ImageFont.truetype(FB,16)
 for r in range(9):
  cell=coarse.crop((0,r*72,48,(r+1)*72)).resize((48*Z,72*Z),Image.Resampling.NEAREST); out.paste(cell,(8+r*(48*Z+8),30))
  dr.text((8+r*(48*Z+8),6),f'v2 front row{r}',font=ff,fill=(255,220,120))
  for foot,(x,y) in target[r].items():
   px=8+r*(48*Z+8)+x*Z; py=30+y*Z; col=(120,240,160) if foot=='L' else (255,160,130)
   dr.ellipse((px-6,py-6,px+6,py+6),outline=col,width=2); dr.text((px+8,py-10),foot,font=ff,fill=col)
 out.save(os.path.join(ATT,'015f2-v2-front-contact-targets.jpg'),quality=94)
 # coarse GIF
 gif=[]; gd=[]; bg=(20,26,34)
 for _ in range(3):
  for r in range(1,9):
   b=Image.new('RGBA',(48,72),bg); b.alpha_composite(coarse.crop((0,r*72,48,(r+1)*72))); gif.append(b.convert('RGB').resize((192,288),Image.Resampling.NEAREST)); gd.append(60)
 gif[0].save(os.path.join(ATT,'015f2-v2-front-walk-loop-x3-coarse.gif'),save_all=True,append_images=gif[1:],duration=gd,loop=0,optimize=False)

if __name__=='__main__':
 full,n,log=make(); coarse=coarse_from_detail(full); coarse.save(os.path.join(AS,'player-015f2-v2-front-4dir-384x648-coarse.png'))
 previews(full,coarse); json.dump({'log':log,'frontTargets14px':{'left':[(28.5,68.5),(28.5,65.0),(28.5,61.5),(28.5,58.0),(28.5,54.5)],'right':[(19.5,68.5),(19.5,65.0),(19.5,61.5),(19.5,58.0),(19.5,54.5)]}},open(os.path.join(HERE,'015f2-v2-front-edit.json'),'w'),ensure_ascii=False,indent=1)
 print(json.dumps(log,ensure_ascii=False,indent=1))
