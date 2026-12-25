#!/usr/bin/env python3
"""TASK-015F-3 八方向正式装配（final）：
冻结：col0 正面v2 / col4 背面v2B / col6 右向v3 / col7 右斜v2B；
镜像：col2 左=右v3 水平镜像+4行相位偏移；col1 左下=右斜v2B 镜像+偏移4行；
新美术：col5 右上=up-right-redraw-v2（架构师 03:38 通过）；col3 左上=col5 水平镜像+偏移4行+左右脚互换（架构师批准）。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); AS=os.path.join(ROOT,'art-source/pixel-v2/015f3'); ATT=os.path.join(EVID,'attachments'); os.makedirs(AS,exist_ok=True); os.makedirs(ATT,exist_ok=True)
BASE=os.path.join(ROOT,'art-source/pixel-v2/015f2/player-015f2-v2b-4dir-384x648-detailed.png'); OUT=os.path.join(AS,'player-015f3-8dir-384x648-detailed.png')
UP_REDRAW=os.path.join(AS,'player-015f3-up-right-redraw-v2-9frame-detailed.png')
FT='/System/Library/Fonts/STHeiti Medium.ttc'; FB='/System/Library/Fonts/Hiragino Sans GB.ttc'
def cells(im,col): return [im.crop((col*48,r*72,(col+1)*48,(r+1)*72)).convert('RGBA') for r in range(9)]
def shift_mirror(src):
 order=[5,6,7,8,1,2,3,4]; out=[src[0].transpose(Image.Transpose.FLIP_LEFT_RIGHT)]
 for r in order: out.append(src[r].transpose(Image.Transpose.FLIP_LEFT_RIGHT))
 return out
def coarse_from_detail(img):
 a=np.array(img).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2); small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((192,324),Image.Resampling.BOX); sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0); sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8); return Image.fromarray(sm,'RGBA').resize((384,648),Image.Resampling.NEAREST)
def build():
 base=Image.open(BASE).convert('RGBA'); right=cells(base,6); up=cells(base,4); se=cells(base,7); down=cells(base,0)
 raw=Image.open(UP_REDRAW).convert('RGBA'); up_right=[raw.crop((r*48,0,(r+1)*48,72)).convert('RGBA') for r in range(9)]
 cols={0:down,1:shift_mirror(se),2:shift_mirror(right),3:shift_mirror(up_right),4:up,5:up_right,6:right,7:se}
 full=Image.new('RGBA',(384,648),(0,0,0,0))
 for c,cs in cols.items():
  for r,cell in enumerate(cs): full.alpha_composite(cell,(c*48,r*72))
 full.save(OUT); coarse=coarse_from_detail(full); coarse.save(os.path.join(AS,'player-015f3-8dir-384x648-coarse.png'))
 return full,coarse,cols
def previews(full,coarse):
 labels=['↓ 正面 v2','↙ 左下（右斜镜像+偏移4）','← 左（右向镜像+偏移4）','↖ 左上（右上v2镜像+偏移4）','↑ 背面 v2B','↗ 右上 v2（重绘）','→ 右 v3','↘ 右下 v2B']
 Z=4; CW,CH=48*Z,72*Z; W=8*(CW+8)+8; H=9*CH+54; out=Image.new('RGBA',(W,H),(20,26,34,255)); d=ImageDraw.Draw(out); ff=ImageFont.truetype(FB,14)
 for c,lab in enumerate(labels):
  x=8+c*(CW+8); d.text((x+2,8),lab,font=ff,fill=(255,220,120))
  for r in range(9):
   cell=full.crop((c*48,r*72,(c+1)*48,(r+1)*72)).resize((CW,CH),Image.Resampling.NEAREST); out.alpha_composite(cell,(x,44+r*CH))
 out.convert('RGB').save(os.path.join(ATT,'015f3-8dir-contact-sheet-x4.jpg'),quality=93)
 # small preview per new mirror dir (x4 strip)
 for c,key in [(1,'down_left'),(2,'left'),(3,'up_left'),(5,'up_right')]:
  sh=Image.new('RGBA',(432,72),(0,0,0,0))
  for r in range(9): sh.alpha_composite(full.crop((c*48,r*72,(c+1)*48,(r+1)*72)),(r*48,0))
  sh.resize((1728,288),Image.Resampling.NEAREST).convert('RGB').save(os.path.join(ATT,f'015f3-{key}-preview-x4.jpg'),quality=94)
if __name__=='__main__':
 full,coarse,cols=build(); previews(full,coarse); print('built 8dir FINAL sheet',full.size)
