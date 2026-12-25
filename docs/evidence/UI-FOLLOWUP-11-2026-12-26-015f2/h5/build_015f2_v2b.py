#!/usr/bin/env python3
"""TASK-015F-2：v2B 背面↑ / 右下↘ 候选切帧。
按架构师 v2B 排版修正（原图1024×1536像素，缩放到48×72前）：
  north: col1 X −18, col2 0, col3 +18；无行偏移。
  southeast: col1 X −11, col2 0, col3 +10；row1 0, row2 +32, row3 +64。
修正只用于对齐生图网格，保留每格姿态自身起伏；随后沿用统一变换（idle bbox 高66→中心x24、全9帧max底69、共同向上2px、α112、2px粗化）。"""
import os,sys,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ROOT=os.path.abspath(os.path.join(HERE,'../../../..')); ATT=os.path.join(EVID,'attachments'); AS=os.path.join(ROOT,'art-source/pixel-v2/015f2'); CAND=os.path.join(EVID,'architect-art')
CUTX=[0,341,683,1024]; CUTY=[0,512,1024,1536]
CFG={'north':{'file':'015f2-north-candidate-v2B.png','col':4,'dx':[-18,0,18],'dy':[0,0,0]},'southeast':{'file':'015f2-southeast-candidate-v2B.png','col':7,'dx':[-11,0,10],'dy':[0,32,64]}}
def load_cells(name):
 c=CFG[name]; im=Image.open(os.path.join(CAND,c['file'])).convert('RGBA'); out=[]
 for r in range(3):
  for col in range(3):
   base=im.crop((CUTX[col],CUTY[r],CUTX[col+1],CUTY[r+1])); dx,dy=c['dx'][col],c['dy'][r]
   canvas=Image.new('RGBA',base.size,(0,0,0,0)); canvas.alpha_composite(base,(dx,dy)); out.append(canvas)
 return out
def bbox(cell,th=128):
 a=np.array(cell); m=a[:,:,3]>th; ys,xs=np.where(m); return int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())
def transform(name,th=112):
 cells=load_cells(name); idle=cells[0]; ix0,iy0,ix1,iy1=bbox(idle); iw=ix1-ix0+1; ih=iy1-iy0+1; icx=(ix0+ix1+1)/2.0; mb=max(bbox(c)[3] for c in cells); s=66.0/ih; hw=24.0/s; fh=72.0/s
 x0=icx-hw; x1=icx+hw; y1=mb+1.0; y0=y1-fh; y0+=2.0/s; y1+=2.0/s
 a=np.array(idle).astype(np.float32); al=a[:,:,3:4]/255.0; # note: premultiply each before resize below
 out=[]
 for c in cells:
  ar=np.array(c).astype(np.float32); al=ar[:,:,3:4]/255.0; ar[:,:,:3]*=al; pm=Image.fromarray(np.clip(ar+0.5,0,255).astype(np.uint8),'RGBA').resize((48,72),Image.Resampling.LANCZOS,box=(x0,y0,x1,y1))
  q=np.array(pm); keep=q[:,:,3]>=th; res=np.zeros_like(q); res[keep]=q[keep]; res[keep,3]=255; out.append(Image.fromarray(res,'RGBA'))
 meta={'name':name,'file':CFG[name]['file'],'col':CFG[name]['col'],'dx':CFG[name]['dx'],'dy':CFG[name]['dy'],'idle_bbox_src':[ix0,iy0,ix1,iy1],'idle_w':iw,'idle_h':ih,'idle_cx':round(icx,2),'max_bottom':mb,'scale':round(s,6),'crop_src':[round(x0,2),round(y0,2),round(x1,2),round(y1,2)],'cells':[]}
 for i,c in enumerate(out):
  b=bbox(c,0); a=np.array(c); m=a[:,:,3]>0; ys,xs=np.where(m); meta['cells'].append({'row':i,'bbox':[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())],'bottom':int(ys.max()),'center_x':round((xs.min()+xs.max()+1)/2,1),'top':int(ys.min()),'h':int(ys.max()-ys.min()+1)})
 return out,meta
def preview(name,cells,meta):
 sh=Image.new('RGBA',(432,72),(0,0,0,0))
 for i,c in enumerate(cells): sh.alpha_composite(c,(i*48,0))
 sh.save(os.path.join(ATT,f'015f2-v2b-{name}-9frame-detailed.png'))
 big=Image.new('RGBA',(432*4,72*4+30),(20,26,34,255)); big.alpha_composite(sh.resize((432*4,72*4),Image.Resampling.NEAREST),(0,30)); dr=ImageDraw.Draw(big); ff=ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',16)
 for i,l in enumerate(['0 Idle','1','2','3','4','5','6','7','8']): dr.text((i*48*4+4,4),l,font=ff,fill=(255,220,120))
 big.convert('RGB').save(os.path.join(ATT,f'015f2-v2b-{name}-preview-x4.jpg'),quality=94)
 # target overlays (relaxed 12px; SE diagonal 12px)
 if name=='north':
  T={1:{'L':(19.5,56.5),'R':(28.5,68.5)},2:{'L':(19.5,59.5)},3:{'L':(19.5,62.5)},4:{'L':(19.5,65.5)},5:{'L':(19.5,68.5),'R':(28.5,56.5)},6:{'R':(28.5,59.5)},7:{'R':(28.5,62.5)},8:{'R':(28.5,65.5)},0:{}}
 else:
  T={1:{'L':(31.5,63.5),'R':(18.02,60.02)},2:{'L':(29.38,61.38)},3:{'L':(27.26,59.26)},4:{'L':(25.14,57.14)},5:{'L':(23.02,55.02),'R':(26.5,68.5)},6:{'R':(24.38,66.38)},7:{'R':(22.26,64.26)},8:{'R':(20.14,62.14)},0:{}}
 Z=8; out=Image.new('RGB',(9*(48*Z+8)+8,72*Z+42),(20,26,34)); d=ImageDraw.Draw(out); ff=ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',16)
 for r in range(9):
  cell=cells[r].resize((48*Z,72*Z),Image.Resampling.NEAREST); bg=Image.new('RGBA',cell.size,(20,26,34,255)); bg.alpha_composite(cell); out.paste(bg.convert('RGB'),(8+r*(48*Z+8),30)); d.text((8+r*(48*Z+8),6),f'v2B {name} row{r}',font=ff,fill=(255,220,120))
  for foot,(x,y) in T[r].items():
   px=8+r*(48*Z+8)+x*Z; py=30+y*Z; col=(120,240,160) if foot=='L' else (255,160,130); d.ellipse((px-6,py-6,px+6,py+6),outline=col,width=2); d.text((px+8,py-10),foot,font=ff,fill=col)
 out.save(os.path.join(ATT,f'015f2-v2b-{name}-contact-targets.jpg'),quality=94)
if __name__=='__main__':
 metas={}; 
 for name in CFG:
  cells,meta=transform(name); metas[name]=meta; preview(name,cells,meta)
  print(name,'idle',meta['idle_bbox_src'],'h',meta['idle_h'],'maxbottom',meta['max_bottom'],'scale',meta['scale'])
  print(' tops',[c['top'] for c in meta['cells']],'bottoms',[c['bottom'] for c in meta['cells']],'cx',[c['center_x'] for c in meta['cells']])
 json.dump(metas,open(os.path.join(HERE,'015f2-v2b-transform.json'),'w'),ensure_ascii=False,indent=1)
