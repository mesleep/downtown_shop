#!/usr/bin/env python3
"""TASK-015F-2 v2B 最终装配：
- 背面↑：v2B（网格X修正后）+ 微小局部抬腿（row1 左腿/靴 −4y；row6 右腿/靴 −2y；为接触点滚转留出~14px纵向余量，仍符合±3–4容差）。
- 右下↘：v2B（X/Y网格修正后）原姿态（接触锚点用靴前缘→后缘滚转覆盖14px沿对角步幅）。
- 正面↓：v2 front（已由架构师保留）；右向：v3（冻结）；col2=镜像；其余占位。
输出 4dir detailed/coarse 到 art-source/015f2；并生成各向预览+目标叠图。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); ATT=os.path.join(EVID,'attachments'); AS=os.path.join(ROOT,'art-source/pixel-v2/015f2'); SRC=os.path.join(EVID,'attachments')
# reuse transform helpers from v2b
sys.path.insert(0,os.path.join(HERE)); import build_015f2_v2b as V
FRONT=os.path.join(AS,'player-015f2-v2-front-4dir-384x648-detailed.png'); RIGHT=os.path.join(ROOT,'art-source/pixel-v2/015f1/player-015f1-v3-384x648-detailed.png')
def move(c,x0,x1,y0,y1,dx,dy=0):
 out=c.copy(); sub=c[y0:y1,x0:x1].copy(); out[y0:y1,x0:x1]=0; ys,xs=np.where(sub[:,:,3]>0)
 for y,x in zip(ys,xs):
  yy=y+y0+dy; xx=x+x0+dx
  if 0<=yy<72 and 0<=xx<48: out[yy,xx]=sub[y,x]
 return out
def build():
 fr=np.array(Image.open(FRONT).convert('RGBA')); rt=np.array(Image.open(RIGHT).convert('RGBA'))
 north,rmeta=V.transform('north'); se,smeta=V.transform('southeast')
 # north small local leg nudges
 n0=np.array(north[1]); n0=move(n0,0,24,57,72,0,-4); north[1]=Image.fromarray(n0,'RGBA')
 n0=np.array(north[6]); n0=move(n0,24,48,58,72,0,-2); north[6]=Image.fromarray(n0,'RGBA')
 full=Image.fromarray(rt,'RGBA').copy()
 for r in range(9):
  full.paste(Image.fromarray(fr[r*72:(r+1)*72,0:48],'RGBA'),(0,r*72))          # front v2 col0
  full.paste(north[r],(4*48,r*72))                                             # north v2B col4
  full.paste(se[r],(7*48,r*72))                                               # SE v2B col7
  full.paste(Image.fromarray(fr[r*72:(r+1)*72,0:48],'RGBA').transpose(Image.Transpose.FLIP_LEFT_RIGHT),(2*48,r*72)) # mirror of front for col2? keep right mirror expectation: col2=right mirror
 # col2 should be mirror of right v3 (consistent with previous prototype): overwrite from rt
 for r in range(9):
  full.paste(Image.fromarray(rt[r*72:(r+1)*72,6*48:7*48],'RGBA').transpose(Image.Transpose.FLIP_LEFT_RIGHT),(2*48,r*72))
 out=os.path.join(AS,'player-015f2-v2b-4dir-384x648-detailed.png'); full.save(out)
 # coarse: same algorithm as build_015f2_art.coarse_from_detail
 a=np.array(full).astype(np.float32); al=a[:,:,3:4]/255.0; pm=np.concatenate([a[:,:,:3]*al,a[:,:,3:4]],2); small=Image.fromarray(np.clip(pm+0.5,0,255).astype(np.uint8),'RGBA').resize((192,324),Image.Resampling.BOX); sm=np.array(small).astype(np.float32); sa=sm[:,:,3:4]/255.0; srgb=np.where(sa>1e-6,sm[:,:,:3]/np.maximum(sa,1e-6),0); sm=np.concatenate([np.clip(srgb,0,255),sm[:,:,3:4]],2).astype(np.uint8); coarse=Image.fromarray(sm,'RGBA').resize((384,648),Image.Resampling.NEAREST); coarse.save(os.path.join(AS,'player-015f2-v2b-4dir-384x648-coarse.png'))
 return full,coarse,north,se
if __name__=='__main__':
 full,coarse,north,se=build(); print('built full v2b sheet')
 # print north bboxes after nudges
 for r in [1,6]:
  a=np.array(north[r]); ys,xs=np.where(a[:,:,3]>0); print('north',r,'bbox',xs.min(),ys.min(),xs.max(),ys.max())
 # save north/se new strips
 for name,cells in [('north',north),('southeast',se)]:
  sh=Image.new('RGBA',(432,72),(0,0,0,0))
  for i,c in enumerate(cells): sh.alpha_composite(c,(i*48,0))
  sh.save(os.path.join(ATT,f'015f2-v2b-{name}-final-9frame-detailed.png'))
  b=Image.new('RGBA',(432*4,72*4+28),(20,26,34,255)); b.alpha_composite(sh.resize((432*4,72*4),Image.Resampling.NEAREST),(0,28)); b.convert('RGB').save(os.path.join(ATT,f'015f2-v2b-{name}-final-preview-x4.jpg'),quality=94)
